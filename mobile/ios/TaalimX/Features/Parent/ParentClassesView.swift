import SwiftUI

struct ParentClassesView: View {
    @State private var state: Loadable<[ClassItem]> = .idle
    @State private var prepayClassId: Int?
    @State private var prepayCurrency: String?
    @State private var classroomClass: ClassItem?
    @State private var cancelTarget: ClassItem?
    @State private var message: (text: String, kind: Banner.Kind)?

    var body: some View {
        content
            .navigationTitle("My classes")
            .task { if case .idle = state { await load() } }
            .refreshable { await load() }
            .prepayFlow(classId: $prepayClassId, currency: prepayCurrency) { result in
                message = (result.message, result == .paid ? .success : .info)
                Task { await load() }
            }
            .fullScreenCover(item: $classroomClass) { item in
                ClassroomView(classId: item.id, title: item.subject)
            }
            .confirmationDialog(
                "Cancel this class?", isPresented: Binding(get: { cancelTarget != nil }, set: { if !$0 { cancelTarget = nil } }),
                titleVisibility: .visible, presenting: cancelTarget
            ) { item in
                Button("Cancel class", role: .destructive) { Task { await cancel(item) } }
            } message: { item in
                Text(item.status == .confirmed && !item.isPayAfter
                     ? "This class is paid. TaalimX will refund you."
                     : "You won't be charged for this class.")
            }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading: LoadingView()
        case .failed(let error): ErrorStateView(message: error) { Task { await load() } }
        case .loaded(let classes) where classes.isEmpty:
            ContentUnavailableView("No classes yet", systemImage: "calendar.badge.plus",
                                   description: Text("Find a teacher and book your child's first lesson."))
        case .loaded(let classes):
            List {
                if let message { Section { Banner(text: message.text, kind: message.kind) } }
                let upcoming = classes.filter { $0.status == .scheduled || $0.status == .confirmed }.sorted { $0.startTime < $1.startTime }
                let past = classes.filter { $0.status == .completed || $0.status == .cancelled }
                if !upcoming.isEmpty {
                    Section("Upcoming") { ForEach(upcoming) { row($0) } }
                }
                if !past.isEmpty {
                    Section("Past") { ForEach(past) { row($0) } }
                }
            }
        }
    }

    private func row(_ item: ClassItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(item.subject).font(.headline)
                Spacer()
                StatusBadge.forClass(item)
            }
            Text("\(item.studentName) with \(item.teacherName)").font(.subheadline)
            HStack {
                Label(Format.dateTime(item.startTime), systemImage: "clock")
                Spacer()
                Text(Format.money(item.pricePerLesson, item.currency)).fontWeight(.medium)
            }
            .font(.caption).foregroundStyle(.secondary)

            HStack {
                if item.status == .scheduled {
                    Button("Pay now") { prepayCurrency = item.currency; prepayClassId = item.id }.buttonStyle(.borderedProminent)
                }
                if item.status == .confirmed && item.isOnline && item.joinWindowOpen {
                    Button { classroomClass = item } label: { Label("Join class", systemImage: "video.fill") }
                        .buttonStyle(.borderedProminent)
                }
                if item.status == .scheduled || (item.status == .confirmed && item.startTime > Date()) {
                    Button("Cancel", role: .destructive) { cancelTarget = item }.buttonStyle(.bordered)
                }
            }
            .controlSize(.small)
        }
        .padding(.vertical, 4)
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            state = .loaded(try await APIClient.shared.get("/api/classes"))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private func cancel(_ item: ClassItem) async {
        do {
            let response: CancelResponse = try await APIClient.shared.post("/api/classes/\(item.id)/cancel", body: CancelRequest(reason: nil))
            message = (response.refundDue == true ? "Class cancelled. Your refund is being processed." : "Class cancelled.", .success)
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}
