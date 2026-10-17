import SwiftUI

struct BookClassView: View {
    let teacher: TeacherSummary
    let onDone: () -> Void

    private enum Phase: Equatable {
        case form
        case submitting(String)
        case success(title: String, message: String, detail: String?)
    }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var selection

    @State private var students: [Student] = []
    @State private var cards: [PaymentMethod] = []
    @State private var studentId: Int?
    @State private var subject = ""
    @State private var day = LocalTime.upcomingDays(1)[0]
    @State private var slots: Loadable<SlotsResponse> = .idle
    @State private var slot: Slot?
    @State private var payWithCard = true
    @State private var online = true
    @State private var repeatWeekly = false
    @State private var weeks: Int? = nil
    @State private var error: String?
    @State private var outstanding = false
    @State private var isLoading = true
    @State private var phase: Phase = .form
    @State private var prepayClassId: Int?
    @State private var bookedSlot: Slot?
    @State private var errorCount = 0
    @State private var info: String?

    private let days = LocalTime.upcomingDays(21)
    private var defaultCard: PaymentMethod? { cards.first(where: \.isDefault) ?? cards.first }
    private var usesCard: Bool { defaultCard != nil && payWithCard }
    private var subjects: [String] { (teacher.subjects?.isEmpty == false ? teacher.subjects! : ["Quran Recitation"]) }
    private var stepsDone: Int { [studentId != nil, slot != nil, true].filter { $0 }.count }

    var body: some View {
        Group {
            switch phase {
            case .success(let title, let message, let detail):
                SuccessView(title: title, message: message, detail: detail, actionTitle: "Done", action: onDone)
                    .transition(.scale(scale: 0.9).combined(with: .opacity))
            case .submitting(let stage):
                VStack(spacing: 16) {
                    ProgressView().controlSize(.large)
                    Text(stage).font(.headline).contentTransition(.opacity)
                    Text("Please don't close this screen.").font(.footnote).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .transition(.opacity)
            case .form:
                Form {
                    if isLoading {
                        Section { Text("Loading your children and cards").redacted(reason: .placeholder) }
                    } else {
                        form
                    }
                }
                .safeAreaInset(edge: .bottom) { if !isLoading { primaryButton } }
            }
        }
        .springy(phase, Motion.gentle)
        .navigationTitle("Book \(teacher.firstName)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if phase == .form { ToolbarItem(placement: .cancellationAction) { Button("Close") { onDone() } } }
        }
        .task { await load() }
        .task(id: LocalTime.dayString(day)) { await loadSlots() }
        .sensoryFeedback(.selection, trigger: slot)
        .sensoryFeedback(.error, trigger: errorCount)
        .prepayFlow(classId: $prepayClassId, currency: teacher.currency) { outcome in
            if outcome == .paid, let bookedSlot {
                phase = .success(title: "Booked and paid!", message: lessonSummary(bookedSlot), detail: "See you in class.")
            } else {
                phase = .form
                error = nil
                slot = nil
                Task { await loadSlots() }
                info = "Your class is reserved. \(outcome.message) You can pay from My classes."
            }
        }
    }

    // MARK: Form

    @ViewBuilder
    private var form: some View {
        Section { StepProgress(done: stepsDone, total: 3) }
            .listRowBackground(Color.clear)

        if outstanding {
            Section { Banner(text: "You have an unpaid lesson. Please settle it in Payments before booking a new class.") }
        }
        if let info { Section { Banner(text: info, kind: .info) } }
        if let error { Section { Banner(text: error) }.transition(.move(edge: .top).combined(with: .opacity)) }

        Section("Who's learning") {
            if students.isEmpty {
                Text("Add a child in Account first.").foregroundStyle(.secondary)
            } else {
                Picker("Student", selection: $studentId) {
                    ForEach(students) { Text($0.fullName).tag(Optional($0.id)) }
                }
            }
            Picker("Subject", selection: $subject) {
                ForEach(subjects, id: \.self) { Text($0).tag($0) }
            }
        }

        Section {
            dayStrip
            slotGrid
        } header: {
            Text("Pick a time")
        } footer: {
            Text("Times are in your timezone (\(LocalTime.zoneAbbreviation)). \(teacher.durationMinutes)-minute lesson.")
        }

        Section("Where") {
            Picker("Where", selection: $online) {
                Text("Online classroom").tag(true)
                Text("In person").tag(false)
            }
            .pickerStyle(.segmented)
        }

        Section {
            if let card = defaultCard {
                Picker("Payment", selection: $payWithCard) {
                    Text("Charge \(card.title) after the class").tag(true)
                    Text("Pay now").tag(false)
                }
                .pickerStyle(.inline)
                .labelsHidden()
                if payWithCard {
                    Toggle(isOn: $repeatWeekly) {
                        Label("Repeat weekly", systemImage: "repeat")
                    }
                    if repeatWeekly {
                        Picker("For", selection: $weeks) {
                            Text("Until I stop").tag(Int?.none)
                            Text("4 weeks").tag(Int?.some(4))
                            Text("8 weeks").tag(Int?.some(8))
                            Text("12 weeks").tag(Int?.some(12))
                        }
                        .transition(.move(edge: .top).combined(with: .opacity))
                    }
                }
            } else {
                Text("You'll pay now at checkout. Save a card in Payments to pay after each class and book weekly lessons.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            LabeledContent("Price", value: "\(Format.money(teacher.price, teacher.currency))\(repeatWeekly && usesCard ? " / lesson" : "")")
        } header: {
            Text("Payment")
        } footer: {
            if usesCard {
                Text(repeatWeekly
                     ? "Same time every week. Each lesson is charged only after the teacher marks it complete. Stop anytime in Account › Weekly lessons."
                     : "Your card is only charged once the teacher marks the lesson as completed.")
            }
        }
        .springy(repeatWeekly)
    }

    private var dayStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(days, id: \.self) { d in
                    let selected = LocalTime.dayString(d) == LocalTime.dayString(day)
                    Button { day = d; slot = nil } label: {
                        VStack(spacing: 2) {
                            Text(LocalTime.weekdayShort(d)).font(.caption2.weight(.semibold))
                            Text(LocalTime.dayNumber(d)).font(.title3.weight(.bold)).monospacedDigit()
                            Text(LocalTime.month(d)).font(.caption2)
                        }
                        .foregroundStyle(selected ? .white : .primary)
                        .frame(width: 54, height: 68)
                        .background {
                            if selected {
                                RoundedRectangle(cornerRadius: 14).fill(Color.accentColor)
                                    .matchedGeometryEffect(id: "day", in: selection)
                            } else {
                                RoundedRectangle(cornerRadius: 14).fill(Theme.background).overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.border, lineWidth: 0.5))
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(LocalTime.longDay(d))
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.vertical, 4)
        }
        .springy(LocalTime.dayString(day), Motion.snappy)
        .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
    }

    @ViewBuilder
    private var slotGrid: some View {
        switch slots {
        case .idle, .loading:
            slotButtons(["09:00", "09:30", "10:00", "15:00", "15:30", "16:00"].map { label in
                Slot(start: Date(), end: Date(), label: label, teacherLabel: nil)
            }, interactive: false)
            .redacted(reason: .placeholder)
        case .failed(let message):
            Button("Couldn't load times. \(message) Tap to retry.") { Task { await loadSlots() } }
                .font(.footnote)
        case .loaded(let response) where response.slots.isEmpty:
            Label("No free times on \(LocalTime.longDay(day)). Try another day.", systemImage: "calendar.badge.exclamationmark")
                .font(.footnote).foregroundStyle(.secondary)
        case .loaded(let response):
            let groups = Dictionary(grouping: response.slots) { LocalTime.partOfDay($0.label) }
            ForEach(["Morning", "Afternoon", "Evening"], id: \.self) { part in
                if let items = groups[part] {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(part).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        slotButtons(items, interactive: true)
                    }
                    .padding(.vertical, 2)
                }
            }
        }
    }

    private func slotButtons(_ items: [Slot], interactive: Bool) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 76), spacing: 8)], spacing: 8) {
            ForEach(items, id: \.label) { item in
                let selected = slot?.start == item.start && interactive
                Button { if interactive { slot = item } } label: {
                    Text(item.label)
                        .font(.subheadline.weight(.semibold)).monospacedDigit()
                        .foregroundStyle(selected ? .white : Color.accentColor)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background {
                            if selected {
                                Capsule().fill(Color.accentColor).matchedGeometryEffect(id: "slot", in: selection)
                            } else {
                                Capsule().stroke(Color.accentColor.opacity(0.4))
                            }
                        }
                }
                .buttonStyle(.plain)
                .scaleEffect(selected && !reduceMotion ? 1.05 : 1)
                .accessibilityLabel("\(item.label), your time")
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .springy(slot, Motion.bouncy)
    }

    private var primaryButton: some View {
        Button { Task { await book() } } label: {
            VStack(spacing: 2) {
                Text(buttonTitle).bold()
                if let slot {
                    Text("\(LocalTime.weekdayShort(slot.start)) \(LocalTime.dayNumber(slot.start)) \(LocalTime.month(slot.start)) · \(slot.label) \(LocalTime.zoneAbbreviation)")
                        .font(.caption)
                    if let teacherTime = teacherTime(slot) {
                        Text(teacherTime).font(.caption2).opacity(0.8)
                    }
                }
            }
            .primaryButton()
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .disabled(studentId == nil || slot == nil || outstanding)
        .padding()
        .background(.bar)
    }

    private var buttonTitle: String {
        if slot == nil { return "Pick a time" }
        if usesCard { return repeatWeekly ? "Book weekly lessons" : "Book class" }
        return "Book and pay"
    }

    // MARK: Data

    private func load() async {
        defer { isLoading = false }
        async let studentsCall: [Student] = APIClient.shared.get("/api/students")
        async let cardsCall = PaymentService.savedCards()
        async let owedCall: OutstandingResponse = APIClient.shared.get("/api/payment-methods/outstanding")
        students = (try? await studentsCall) ?? []
        cards = (try? await cardsCall) ?? []
        outstanding = ((try? await owedCall)?.items.isEmpty == false)
        studentId = students.first?.id
        subject = subjects.first ?? ""
        payWithCard = defaultCard != nil
    }

    private func loadSlots() async {
        slots = .loading
        do {
            slots = .loaded(try await APIClient.shared.get(
                "/api/search/teachers/\(teacher.id)/availability", query: ["date": LocalTime.dayString(day), "tz": TimeZone.current.identifier]
            ))
        } catch {
            slots = .failed(error.localizedDescription)
        }
    }

    private func lessonSummary(_ slot: Slot) -> String {
        "\(subject) with \(teacher.firstName) on \(LocalTime.longDay(slot.start)) at \(slot.label) (\(LocalTime.zoneAbbreviation))."
    }

    /// "Teacher's time: 16:00" when the teacher is in another timezone.
    private func teacherTime(_ slot: Slot) -> String? {
        guard let label = slot.teacherLabel, label != slot.label else { return nil }
        return "\(teacher.firstName)'s time: \(label)"
    }

    /// Runs the request with short staged messages so the wait feels like progress, not a freeze.
    private func staged<T>(_ work: @escaping () async throws -> T) async throws -> T {
        phase = .submitting("Reserving your slot…")
        let task = Task { try await work() }
        try? await Task.sleep(for: .milliseconds(600))
        phase = .submitting(usesCard ? "Confirming with \(teacher.firstName)…" : "Preparing payment…")
        try? await Task.sleep(for: .milliseconds(500))
        return try await task.value
    }

    private func book() async {
        guard let studentId, let slot else { return }
        error = nil
        info = nil
        let mode = online ? "online" : "in_person"
        do {
            if usesCard && repeatWeekly {
                let created: SeriesCreated = try await staged {
                    try await APIClient.shared.post("/api/classes/recurring", body: NewSeries(
                        teacherId: teacher.id, studentId: studentId, subject: subject, startTime: slot.start,
                        weeks: weeks, deliveryMode: mode
                    ))
                }
                let card = created.savedCard.map { "\($0.brand ?? "Your card") •••• \($0.last4 ?? "")" } ?? "Your saved card"
                var detail = "\(card) is charged \(Format.money(teacher.price, teacher.currency)) after each lesson. \(created.created.value) lessons are in your calendar; more are added each week."
                if let skipped = created.skipped, !skipped.isEmpty {
                    detail += " \(teacher.firstName) isn't available on \(skipped.map(\.date).joined(separator: ", ")), so those weeks were skipped."
                }
                phase = .success(
                    title: "Weekly lessons booked!",
                    message: "\(subject) every \(LocalTime.weekdayName(slot.start)) at \(slot.label) (\(LocalTime.zoneAbbreviation)).",
                    detail: detail
                )
            } else {
                let booking: BookingResponse = try await staged {
                    try await APIClient.shared.post("/api/classes", body: NewBooking(
                        teacherId: teacher.id, studentId: studentId, subject: subject, startTime: slot.start, endTime: slot.end,
                        payment: usesCard ? "card" : "prepay", deliveryMode: mode
                    ))
                }
                if booking.paymentRequired == true {
                    bookedSlot = slot
                    phase = .submitting("Opening payment…")
                    prepayClassId = booking.id
                } else {
                    let card = booking.savedCard.map { "\($0.brand ?? "Your card") •••• \($0.last4 ?? "")" } ?? "Your saved card"
                    phase = .success(
                        title: "You're booked!",
                        message: lessonSummary(slot),
                        detail: "\(card) will be charged \(Format.money(booking.pricePerLesson, booking.currency ?? teacher.currency)) after the lesson."
                    )
                }
            }
        } catch let apiError as APIError where apiError.code == "OUTSTANDING_BALANCE" {
            phase = .form
            outstanding = true
            errorCount += 1
        } catch let apiError as APIError where apiError.code == "SLOT_TAKEN" || apiError.code == "OUTSIDE_AVAILABILITY" {
            phase = .form
            self.slot = nil
            error = apiError.code == "SLOT_TAKEN"
                ? "Someone just booked that time. Please pick another."
                : "\(teacher.firstName) isn't available then any more. Please pick another time."
            errorCount += 1
            await loadSlots()
        } catch {
            phase = .form
            self.error = error.localizedDescription
            errorCount += 1
        }
    }
}
