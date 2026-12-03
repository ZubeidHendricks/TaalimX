import SwiftUI

struct ParentRootView: View {
    @Environment(Router.self) private var router
    @State private var onboarding: Loadable<OnboardingStatus> = .idle

    var body: some View {
        Group {
            switch onboarding {
            case .idle, .loading:
                LoadingView()
            case .failed(let message):
                ErrorStateView(message: message) { Task { await load() } }
            case .loaded(let status):
                if status.completed {
                    tabs
                } else {
                    OnboardingView { Task { await load() } }
                }
            }
        }
        .task { if case .idle = onboarding { await load() } }
    }

    private var tabs: some View {
        @Bindable var router = router
        return TabView(selection: $router.tab) {
            NavigationStack { TeacherListView().withNotificationBell() }
                .tabItem { Label("Teachers", systemImage: "person.2") }
                .tag(Router.Tab.teachers)
            NavigationStack { ParentClassesView().withNotificationBell() }
                .tabItem { Label("My classes", systemImage: "calendar") }
                .tag(Router.Tab.classes)
            NavigationStack { PaymentMethodsView().withNotificationBell() }
                .tabItem { Label("Payments", systemImage: "creditcard") }
                .tag(Router.Tab.payments)
            NavigationStack { ParentAccountView().withNotificationBell() }
                .tabItem { Label("Account", systemImage: "person.crop.circle") }
                .tag(Router.Tab.account)
        }
        .sensoryFeedback(.selection, trigger: router.tab)
    }

    private func load() async {
        onboarding = .loading
        do {
            onboarding = .loaded(try await APIClient.shared.get("/api/parents/onboarding"))
        } catch {
            onboarding = .failed(error.localizedDescription)
        }
    }
}

struct ParentAccountView: View {
    @Environment(Session.self) private var session
    @State private var students: [Student] = []
    @State private var showAddChild = false

    var body: some View {
        List {
            if let user = session.user {
                Section("Signed in as") { Text(user.email) }
            }
            Section {
                NavigationLink { WeeklyLessonsView(role: .parent) } label: { Label("Weekly lessons", systemImage: "repeat") }
                NavigationLink { NotificationPreferencesView() } label: { Label("Notifications", systemImage: "bell.badge") }
            }
            Section("Children") {
                ForEach(students) { student in
                    VStack(alignment: .leading) {
                        Text(student.fullName).font(.body.weight(.medium))
                        Text([student.grade, student.arabicRecitationLevel?.capitalized].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                Button { showAddChild = true } label: { Label("Add a child", systemImage: "plus") }
            }
            Section {
                Button("Sign out", role: .destructive) { session.signOut() }
            }
            Section {
                NavigationLink { DeleteAccountView() } label: {
                    Text("Delete account").foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Account")
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showAddChild) {
            NavigationStack {
                AddChildForm { _ in
                    showAddChild = false
                    Task { await load() }
                }
                .navigationTitle("Add a child")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showAddChild = false } } }
            }
        }
    }

    private func load() async {
        students = (try? await APIClient.shared.get("/api/students")) ?? students
    }
}
