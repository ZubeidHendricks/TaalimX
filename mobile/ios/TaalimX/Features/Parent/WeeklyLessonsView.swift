import SwiftUI

/// Weekly recurring lessons. Parents can pause, resume or stop; teachers see their weekly students.
struct WeeklyLessonsView: View {
    let role: Role

    @State private var state: Loadable<[ClassSeries]> = .idle
    @State private var busy: Int?
    @State private var stopTarget: ClassSeries?
    @State private var message: (text: String, kind: Banner.Kind)?
    @State private var changed = 0

    var body: some View {
        content
            .navigationTitle(role == .teacher ? "Weekly students" : "Weekly lessons")
            .task { if case .idle = state { await load() } }
            .refreshable { await load() }
            .sensoryFeedback(.success, trigger: changed)
            .confirmationDialog(
                "Stop these weekly lessons?",
                isPresented: Binding(get: { stopTarget != nil }, set: { if !$0 { stopTarget = nil } }),
                titleVisibility: .visible, presenting: stopTarget
            ) { series in
                Button("Stop weekly lessons", role: .destructive) { Task { await stop(series) } }
            } message: { series in
                Text("\(series.upcomingCount?.value ?? 0) upcoming lesson(s) will be cancelled and you won't be charged for them.")
            }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading:
            SkeletonList(rows: 3)
        case .failed(let error):
            ErrorStateView(message: error) { Task { await load() } }
        case .loaded(let list) where list.isEmpty:
            ContentUnavailableView(
                role == .teacher ? "No weekly students yet" : "No weekly lessons",
                systemImage: "repeat",
                description: Text(role == .teacher
                                  ? "When a parent books you every week, it shows here."
                                  : "Book a class with a saved card and turn on “Repeat weekly”.")
            )
        case .loaded(let list):
            List {
                if let message { Section { Banner(text: message.text, kind: message.kind) } }
                let active = list.filter { $0.status != "cancelled" }
                let stopped = list.filter { $0.status == "cancelled" }
                if !active.isEmpty { Section("Current") { ForEach(active) { row($0) } } }
                if !stopped.isEmpty { Section("Stopped") { ForEach(stopped) { row($0) } } }
            }
            .springy(list, Motion.gentle)
        }
    }

    private func row(_ series: ClassSeries) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(series.subject).font(.headline)
                Spacer()
                badge(series)
            }
            Text(role == .teacher ? (series.studentName ?? "") : "\(series.studentName ?? "") with \(series.teacherName ?? "")")
                .font(.subheadline)
            Label("Every \(series.dayName) at \(series.localStartTime)", systemImage: "repeat")
                .font(.caption).foregroundStyle(.secondary)
            if series.status != "cancelled", let next = series.nextClassAt {
                Label("Next: \(LocalTime.dateTime(next)) · \(series.upcomingCount?.value ?? 0) booked", systemImage: "calendar")
                    .font(.caption).foregroundStyle(.secondary)
            }
            if let ends = series.endsOn, series.status != "cancelled" {
                Text("Ends after \(ends)").font(.caption2).foregroundStyle(.secondary)
            }
            if role == .parent && series.status != "cancelled" {
                HStack {
                    if series.status == "active" {
                        Button("Pause") { Task { await setStatus(series, "pause") } }
                    } else {
                        Button("Resume") { Task { await setStatus(series, "resume") } }.buttonStyle(.borderedProminent)
                    }
                    Button("Stop", role: .destructive) { stopTarget = series }
                    if busy == series.id { ProgressView().padding(.leading, 4) }
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
                .disabled(busy != nil)
            }
        }
        .padding(.vertical, 4)
    }

    private func badge(_ series: ClassSeries) -> StatusBadge {
        switch series.status {
        case "active": StatusBadge(text: "Active", color: Theme.success)
        case "paused": StatusBadge(text: "Paused", color: Theme.warning)
        default: StatusBadge(text: "Stopped", color: .gray)
        }
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            state = .loaded(try await APIClient.shared.get("/api/classes/recurring"))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private func setStatus(_ series: ClassSeries, _ action: String) async {
        busy = series.id
        defer { busy = nil }
        do {
            let _: SeriesStatusResponse = try await APIClient.shared.post("/api/classes/recurring/\(series.id)/\(action)")
            message = (action == "pause"
                       ? "Paused. Lessons already booked still go ahead; no new ones are added."
                       : "Resumed. Upcoming weeks are being booked.", .success)
            changed += 1
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }

    private func stop(_ series: ClassSeries) async {
        busy = series.id
        defer { busy = nil }
        do {
            let response: SeriesCancelResponse = try await APIClient.shared.post(
                "/api/classes/recurring/\(series.id)/cancel", body: CancelRequest(reason: nil)
            )
            message = ("Weekly lessons stopped. \(response.cancelledClasses.value) upcoming lesson(s) cancelled.", .success)
            changed += 1
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}
