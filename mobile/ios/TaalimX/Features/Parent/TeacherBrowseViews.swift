import SwiftUI

struct TeacherListView: View {
    @State private var state: Loadable<[TeacherSummary]> = .idle
    @State private var search = ""
    @State private var sort = "rating"

    var body: some View {
        content
            .navigationTitle("Find a teacher")
            .searchable(text: $search, prompt: "Search by name")
            .onSubmit(of: .search) { Task { await load() } }
            .onChange(of: search) { _, value in if value.isEmpty { Task { await load() } } }
            .toolbar {
                Menu {
                    Picker("Sort by", selection: $sort) {
                        Text("Top rated").tag("rating")
                        Text("Price: low to high").tag("price_low")
                        Text("Price: high to low").tag("price_high")
                        Text("Most experienced").tag("experience")
                    }
                } label: {
                    Label("Sort", systemImage: "arrow.up.arrow.down")
                }
            }
            .onChange(of: sort) { _, _ in Task { await load() } }
            .task { if case .idle = state { await load() } }
            .refreshable { await load() }
            .navigationDestination(for: TeacherSummary.self) { TeacherProfileView(teacherId: $0.id) }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading:
            LoadingView()
        case .failed(let message):
            ErrorStateView(message: message) { Task { await load() } }
        case .loaded(let teachers) where teachers.isEmpty:
            ContentUnavailableView.search(text: search)
        case .loaded(let teachers):
            List(teachers) { teacher in
                NavigationLink(value: teacher) { TeacherRow(teacher: teacher) }
            }
            .listStyle(.plain)
        }
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            let response: TeacherSearchResponse = try await APIClient.shared.get(
                "/api/search/teachers", query: ["search": search.isEmpty ? nil : search, "sortBy": sort, "limit": "50"]
            )
            state = .loaded(response.teachers)
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}

struct TeacherRow: View {
    let teacher: TeacherSummary

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Avatar(name: teacher.fullName)
            VStack(alignment: .leading, spacing: 4) {
                Text(teacher.fullName).font(.headline)
                if let subjects = teacher.subjects, !subjects.isEmpty {
                    Text(subjects.joined(separator: " · ")).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
                }
                HStack(spacing: 12) {
                    if let rating = teacher.displayRating {
                        Label(String(format: "%.1f", rating), systemImage: "star.fill").foregroundStyle(Theme.accent)
                    }
                    if let classes = teacher.totalClasses?.value, classes > 0 {
                        Text("\(classes) lessons").foregroundStyle(.secondary)
                    }
                }
                .font(.caption)
            }
            Spacer()
            VStack(alignment: .trailing) {
                Text(Format.money(teacher.price, teacher.currency)).font(.subheadline.weight(.semibold))
                Text("per \(teacher.durationMinutes) min").font(.caption2).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct Avatar: View {
    let name: String
    var size: CGFloat = 44

    var body: some View {
        Text(name.split(separator: " ").prefix(2).compactMap(\.first).map(String.init).joined())
            .font(.system(size: size * 0.38, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Color.accentColor.gradient, in: Circle())
            .accessibilityHidden(true)
    }
}

struct TeacherProfileView: View {
    let teacherId: Int
    @State private var state: Loadable<TeacherSummary> = .idle
    @State private var showBooking = false

    var body: some View {
        Group {
            switch state {
            case .idle, .loading: LoadingView()
            case .failed(let message): ErrorStateView(message: message) { Task { await load() } }
            case .loaded(let teacher): profile(teacher)
            }
        }
        .navigationTitle(state.value?.fullName ?? "Teacher")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func profile(_ teacher: TeacherSummary) -> some View {
        List {
            Section {
                HStack(spacing: 16) {
                    Avatar(name: teacher.fullName, size: 64)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(teacher.fullName).displayTitle(.title2)
                        Text("\(Format.money(teacher.price, teacher.currency)) per \(teacher.durationMinutes)-minute lesson")
                            .font(.subheadline).foregroundStyle(.secondary)
                        if let rating = teacher.displayRating {
                            Label(String(format: "%.1f vetting rating", rating), systemImage: "checkmark.seal.fill")
                                .font(.caption).foregroundStyle(Color.accentColor)
                        }
                    }
                }
                .accessibilityElement(children: .combine)
            }
            if let bio = teacher.bio, !bio.isEmpty {
                Section("About") { Text(bio) }
            }
            if let subjects = teacher.subjects, !subjects.isEmpty {
                Section("Teaches") {
                    ForEach(subjects, id: \.self) { Text($0) }
                }
            }
            if let qualifications = teacher.qualifications, !qualifications.isEmpty {
                Section("Qualifications") {
                    ForEach(Array(qualifications.enumerated()), id: \.offset) { _, q in
                        VStack(alignment: .leading) {
                            Text(q.qualification ?? "Qualification").font(.body.weight(.medium))
                            Text([q.institution, q.yearCompleted.map { String($0.value) }].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section {
                Label("Background-checked: ID, police clearance and interview", systemImage: "shield.lefthalf.filled")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button { showBooking = true } label: { Text("Book a class").bold().primaryButton() }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .padding()
                .background(.bar)
        }
        .sheet(isPresented: $showBooking) {
            NavigationStack { BookClassView(teacher: teacher) { showBooking = false } }
        }
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            state = .loaded(try await APIClient.shared.get("/api/search/teachers/\(teacherId)"))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}
