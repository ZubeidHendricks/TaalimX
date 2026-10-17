import SwiftUI

@main
struct TaalimXApp: App {
    @State private var session = Session()
    @State private var router = Router()
    @State private var notifications = NotificationStore()

    init() { Theme.applyAppearance() }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .environment(router)
                .environment(notifications)
                .tint(Theme.primary)
                .buttonBorderShape(.capsule)
                .task { await session.restore() }
        }
    }
}

/// Routes to the right experience for the signed-in role.
struct RootView: View {
    @Environment(Session.self) private var session
    @Environment(Router.self) private var router
    @Environment(NotificationStore.self) private var notifications
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        @Bindable var router = router
        Group {
            if session.isRestoring {
                LoadingView(label: "Starting TaalimX…")
            } else if let user = session.user {
                Group {
                    switch user.role {
                    case .parent: ParentRootView()
                    case .teacher: TeacherRootView()
                    case .admin: AdminNoticeView()
                    }
                }
                .safeAreaInset(edge: .top, spacing: 0) { VerifyEmailBanner() }
                .fullScreenCover(item: $router.classroom) { target in
                    ClassroomView(classId: target.id, title: target.title)
                }
            } else {
                AuthView()
            }
        }
        .springy(session.user, Motion.gentle)
        .onChange(of: session.user?.id) { _, _ in
            notifications.clear()
            if let role = session.user?.role { router.reset(for: role) }
        }
        // Poll the unread badge only while the app is in the foreground and signed in
        .task(id: PollKey(active: scenePhase == .active, userId: session.user?.id)) {
            guard scenePhase == .active, session.user != nil, session.user?.role != .admin else { return }
            await session.refresh()
            await session.syncTimezone()
            await notifications.poll()
        }
    }

    private struct PollKey: Equatable { let active: Bool; let userId: Int? }
}

struct AdminNoticeView: View {
    @Environment(Session.self) private var session

    var body: some View {
        ContentUnavailableView {
            Label("Use the web dashboard", systemImage: "desktopcomputer")
        } description: {
            Text("Platform administration (teacher vetting, payouts, refunds and settings) is available on the TaalimX web dashboard.")
        } actions: {
            Link("Open dashboard", destination: Config.webURL.appendingPathComponent("admin/dashboard"))
                .buttonStyle(.borderedProminent)
            Button("Sign out", role: .destructive) { session.signOut() }
        }
    }
}
