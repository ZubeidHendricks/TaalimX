import Foundation
import Observation

/// In-app navigation targets, so notification links can open the right tab or screen.
@MainActor
@Observable
final class Router {
    enum Tab: Hashable { case teachers, classes, payments, account, earnings }

    var tab: Tab = .teachers
    var classroom: ClassroomTarget?

    struct ClassroomTarget: Identifiable, Hashable {
        let id: Int
        let title: String
    }

    func reset(for role: Role) {
        tab = role == .teacher ? .classes : .teachers
        classroom = nil
    }

    /// Maps a web path from a notification (`/parent/classes`, `/classroom/12`, …) to a screen.
    /// Returns false when there's no in-app equivalent.
    @discardableResult
    func open(link: String?, role: Role) -> Bool {
        guard let link, let path = URLComponents(string: link)?.path else { return false }
        if path.hasPrefix("/classroom/"), let id = Int(path.dropFirst("/classroom/".count)) {
            tab = .classes
            classroom = ClassroomTarget(id: id, title: "Class")
            return true
        }
        switch path {
        case "/parent/classes", "/teacher/classes", "/teacher/dashboard": tab = .classes
        case "/parent/payment-methods": tab = role == .parent ? .payments : tab
        case "/teacher/payouts": tab = .earnings
        default: return false
        }
        return true
    }
}
