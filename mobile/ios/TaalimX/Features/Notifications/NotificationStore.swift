import Foundation
import Observation

/// Unread badge + inbox. Polls the unread count while the app is active.
@MainActor
@Observable
final class NotificationStore {
    private(set) var unread = 0
    private(set) var items: [AppNotification] = []
    private(set) var isLoading = false
    private(set) var nextBefore: Int?
    var error: String?

    func refreshCount() async {
        if let count: UnreadCount = try? await APIClient.shared.get("/api/notifications/unread-count") {
            unread = count.unread
        }
    }

    func load() async {
        isLoading = items.isEmpty
        defer { isLoading = false }
        do {
            let page: NotificationPage = try await APIClient.shared.get("/api/notifications", query: ["limit": "30"])
            items = page.items
            unread = page.unread
            nextBefore = page.nextBefore
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func loadMore() async {
        guard let before = nextBefore else { return }
        guard let page: NotificationPage = try? await APIClient.shared.get(
            "/api/notifications", query: ["limit": "30", "before": String(before)]
        ) else { return }
        items.append(contentsOf: page.items.filter { new in !items.contains { $0.id == new.id } })
        nextBefore = page.nextBefore
    }

    func markRead(_ item: AppNotification) async {
        guard item.isUnread, let index = items.firstIndex(where: { $0.id == item.id }) else { return }
        items[index].readAt = Date()
        unread = max(0, unread - 1)
        _ = try? await APIClient.shared.post("/api/notifications/\(item.id)/read") as EmptyResponse
    }

    func markAllRead() async {
        let now = Date()
        for i in items.indices where items[i].readAt == nil { items[i].readAt = now }
        unread = 0
        _ = try? await APIClient.shared.post("/api/notifications/read-all") as EmptyResponse
    }

    /// Runs until cancelled (tie it to `.task(id: scenePhase)`).
    func poll(every seconds: Double = 60) async {
        while !Task.isCancelled {
            await refreshCount()
            try? await Task.sleep(for: .seconds(seconds))
        }
    }

    func clear() {
        unread = 0
        items = []
        nextBefore = nil
    }
}
