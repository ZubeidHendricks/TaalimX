import SwiftUI

/// Parent onboarding: profile → children → optional saved card → finish.
struct OnboardingView: View {
    let onFinished: () -> Void

    @State private var step = 0
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var address = ""
    @State private var students: [Student] = []
    @State private var cards: [PaymentMethod] = []
    @State private var showAddCard = false
    @State private var error: String?
    @State private var isSaving = false

    private let titles = ["Your profile", "Your children", "Pay after each class", "All set"]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ProgressView(value: Double(step + 1), total: Double(titles.count))
                    .padding(.horizontal)
                    .accessibilityLabel("Step \(step + 1) of \(titles.count)")
                Form {
                    if let error { Section { Banner(text: error) } }
                    switch step {
                    case 0: profileStep
                    case 1: childrenStep
                    case 2: cardStep
                    default: finishStep
                    }
                }
            }
            .navigationTitle(titles[step])
            .toolbar {
                if step > 0 {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Back") { step -= 1 }
                    }
                }
            }
            .task { await loadInitial() }
            .addCardFlow(isPresented: $showAddCard, returnPath: CheckoutReturnPath.onboarding,
                         existingIds: Set(cards.map(\.id))) { card in
                if let card { cards.append(card) }
            }
        }
    }

    // MARK: Steps

    private var profileStep: some View {
        Group {
            Section {
                TextField("First name", text: $firstName).textContentType(.givenName)
                TextField("Last name", text: $lastName).textContentType(.familyName)
                TextField("Phone number", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber)
                TextField("Address (optional)", text: $address).textContentType(.fullStreetAddress)
            } footer: {
                Text("Teachers see your first name only.")
            }
            Section {
                Button { Task { await saveProfile() } } label: {
                    if isSaving { ProgressView().primaryButton() } else { Text("Continue").bold().primaryButton() }
                }
                .disabled(firstName.isEmpty || lastName.isEmpty || phone.isEmpty || isSaving)
            }
        }
    }

    private var childrenStep: some View {
        Group {
            if !students.isEmpty {
                Section("Added") {
                    ForEach(students) { s in
                        Label(s.fullName, systemImage: "person.fill.checkmark")
                    }
                }
            }
            Section(students.isEmpty ? "Add your first child" : "Add another child") {
                AddChildForm(embedded: true) { student in
                    students.append(student)
                }
            }
            Section {
                Button { step = 2 } label: { Text("Continue").bold().primaryButton() }
                    .disabled(students.isEmpty)
            } footer: {
                if students.isEmpty { Text("Add at least one child to continue.") }
            }
        }
    }

    private var cardStep: some View {
        Group {
            Section {
                Text("Save a card and you'll be charged automatically after each lesson — like Uber. No paying upfront, and the teacher is paid once the class is done.")
                    .font(.callout)
                ForEach(cards) { card in
                    Label(card.title, systemImage: "creditcard.fill")
                }
                Button { showAddCard = true } label: {
                    Label(cards.isEmpty ? "Save a card" : "Save another card", systemImage: "plus.circle.fill")
                }
            }
            Section {
                Button { step = 3 } label: {
                    Text(cards.isEmpty ? "Skip — I'll pay for each class upfront" : "Continue").bold().primaryButton()
                }
            }
        }
    }

    private var finishStep: some View {
        Group {
            Section {
                Label("\(students.count) \(students.count == 1 ? "child" : "children") added", systemImage: "checkmark.circle.fill")
                Label(cards.isEmpty ? "Pay upfront for each class" : "Card saved — charged after each class",
                      systemImage: cards.isEmpty ? "banknote" : "creditcard.fill")
            }
            Section {
                Button { Task { await finish() } } label: {
                    if isSaving { ProgressView().primaryButton() } else { Text("Find a teacher").bold().primaryButton() }
                }
                .disabled(isSaving)
            }
        }
    }

    // MARK: Actions

    private func loadInitial() async {
        if let me: MeResponse = try? await APIClient.shared.get("/api/auth/me"), let p = me.profile {
            firstName = p.firstName ?? firstName
            lastName = p.lastName ?? lastName
            phone = p.phoneNumber ?? phone
            address = p.address ?? address
        }
        students = (try? await APIClient.shared.get("/api/students")) ?? []
        cards = (try? await PaymentService.savedCards()) ?? []
    }

    private func saveProfile() async {
        isSaving = true
        error = nil
        defer { isSaving = false }
        do {
            let _: EmptyResponse = try await APIClient.shared.put(
                "/api/parents/profile",
                body: ParentProfileUpdate(firstName: firstName, lastName: lastName, phoneNumber: phone, address: address)
            )
            step = 1
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func finish() async {
        isSaving = true
        error = nil
        defer { isSaving = false }
        do {
            let _: EmptyResponse = try await APIClient.shared.post("/api/parents/onboarding/complete")
            onFinished()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Form for adding a child (used in onboarding and account).
struct AddChildForm: View {
    var embedded = false
    let onAdded: (Student) -> Void

    @State private var firstName = ""
    @State private var lastName = ""
    @State private var dateOfBirth = Calendar.current.date(byAdding: .year, value: -8, to: Date()) ?? Date()
    @State private var school = ""
    @State private var grade = ""
    @State private var level: RecitationLevel = .beginner
    @State private var error: String?
    @State private var isSaving = false

    var body: some View {
        if embedded {
            fields
        } else {
            Form { fields }
        }
    }

    @ViewBuilder
    private var fields: some View {
        if let error { Banner(text: error) }
        TextField("First name", text: $firstName)
        TextField("Last name", text: $lastName)
        DatePicker("Date of birth", selection: $dateOfBirth, in: ...Date(), displayedComponents: .date)
        TextField("School (optional)", text: $school)
        TextField("Grade (optional)", text: $grade)
        Picker("Quran recitation level", selection: $level) {
            ForEach(RecitationLevel.allCases) { Text($0.label).tag($0) }
        }
        Button { Task { await save() } } label: {
            if isSaving { ProgressView() } else { Label("Add child", systemImage: "person.badge.plus") }
        }
        .disabled(firstName.isEmpty || lastName.isEmpty || isSaving)
    }

    private func save() async {
        isSaving = true
        error = nil
        defer { isSaving = false }
        do {
            let student: Student = try await APIClient.shared.post("/api/students", body: NewStudent(
                firstName: firstName, lastName: lastName, dateOfBirth: JSON.dayString(dateOfBirth),
                schoolName: school, grade: grade, arabicRecitationLevel: level.rawValue
            ))
            onAdded(student)
            firstName = ""
            school = ""
            grade = ""
        } catch {
            self.error = error.localizedDescription
        }
    }
}
