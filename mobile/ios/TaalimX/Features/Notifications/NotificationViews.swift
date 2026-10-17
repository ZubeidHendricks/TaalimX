import SwiftUI

/// Toolbar bell with an unread badge; opens the inbox.
struct NotificationBell: View {
    @Environment(NotificationStore.self) private var store
    @State private var showInbox = false

    var body: some View {
        Button { showInbox = true } label: {
            Image(systemName: store.unread > 0 ? "bell.badge" : "bell")
                .symbolRenderingMode(store.unread > 0 ? .multicolor : .monochrome)
                .symbolEffect(.bounce, value: store.unread)
                .overlay(alignment: .topTrailing) {
                    if store.unread > 0 {
                        Text(store.unread > 9 ? "9+" : "\(store.unread)")
                            .font(.caption2.weight(.bold)).monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 4).frame(minWidth: 16, minHeight: 16)
                            .background(.red, in: Capsule())
                            .offset(x: 10, y: -8)
                            .transition(.scale.combined(with: .opacity))
                    }
                }
                .springy(store.unread, Motion.bouncy)
        }
        .accessibilityLabel(store.unread > 0 ? "Notifications, \(store.unread) unread" : "Notifications")
        .sheet(isPresented: $showInbox) { NavigationStack { InboxView() } }
    }
}

extension View {
    /// Adds the notifications bell to a tab's root navigation bar.
    func withNotificationBell() -> some View {
        toolbar { ToolbarItem(placement: .topBarTrailing) { NotificationBell() } }
    }
}

struct InboxView: View {
    @Environment(NotificationStore.self) private var store
    @Environment(Router.self) private var router
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Group {
            if store.isLoading {
                SkeletonList(rows: 5)
            } else if let error = store.error, store.items.isEmpty {
                ErrorStateView(message: error) { Task { await store.load() } }
            } else if store.items.isEmpty {
                ContentUnavailableView("You're all caught up", systemImage: "bell.slash",
                                       description: Text("Bookings, reminders and payments will show up here."))
            } else {
                List {
                    ForEach(store.items) { item in
                        Button { open(item) } label: { row(item) }
                            .buttonStyle(.plain)
                            .swipeActions {
                                if item.isUnread {
                                    Button("Read") { Task { await store.markRead(item) } }.tint(.accentColor)
                                }
                            }
                            .task { if item.id == store.items.last?.id { await store.loadMore() } }
                    }
                }
                .listStyle(.plain)
                .springy(store.items, Motion.gentle)
            }
        }
        .navigationTitle("Notifications")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            ToolbarItem(placement: .primaryAction) {
                Button("Mark all read") { Task { await store.markAllRead() } }
                    .disabled(store.unread == 0)
            }
        }
        .task { await store.load() }
        .refreshable { await store.load() }
        .sensoryFeedback(.selection, trigger: store.unread)
    }

    private func row(_ item: AppNotification) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: item.icon)
                .font(.title3)
                .foregroundStyle(item.isUnread ? Color.accentColor : .secondary)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(item.title).font(.subheadline.weight(item.isUnread ? .semibold : .regular))
                    Spacer()
                    Text(item.createdAt, format: .relative(presentation: .named))
                        .font(.caption2).foregroundStyle(.secondary)
                }
                Text(item.body).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            if item.isUnread {
                Circle().fill(Color.accentColor).frame(width: 8, height: 8).padding(.top, 6)
                    .transition(.scale)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(item.link == nil ? "" : "Opens the related screen")
    }

    private func open(_ item: AppNotification) {
        Task { await store.markRead(item) }
        guard let role = session.user?.role, router.open(link: item.link, role: role) else { return }
        dismiss()
    }
}

struct NotificationPreferencesView: View {
    @State private var prefs: NotificationPreferences?
    @State private var number = ""
    @State private var message: (text: String, kind: Banner.Kind)?
    @State private var isSaving = false
    @State private var saved = 0

    var body: some View {
        Form {
            if let message { Section { Banner(text: message.text, kind: message.kind) } }
            if let binding = Binding($prefs) {
                Section {
                    Toggle("Email", isOn: binding.emailEnabled)
                    Toggle("Lesson reminders", isOn: binding.remindersEnabled)
                } footer: {
                    Text("Reminders arrive the day before and an hour before each lesson. Password and account emails are always sent.")
                }
                Section {
                    Toggle("WhatsApp messages", isOn: binding.whatsappEnabled)
                        .disabled(binding.wrappedValue.whatsappAvailable == false)
                    if binding.wrappedValue.whatsappEnabled {
                        TextField("WhatsApp number with country code, e.g. +61 412 345 678", text: $number)
                            .keyboardType(.phonePad).textContentType(.telephoneNumber)
                            .transition(.move(edge: .top).combined(with: .opacity))
                    }
                } header: {
                    Text("WhatsApp")
                } footer: {
                    if binding.wrappedValue.whatsappAvailable == false {
                        Text("WhatsApp messages aren't switched on for TaalimX yet. You can still save your number.")
                    } else {
                        Text("Include your country code, starting with +.")
                    }
                }
                .springy(binding.wrappedValue.whatsappEnabled)
                Section {
                    Button { Task { await save() } } label: {
                        if isSaving { ProgressView().primaryButton() } else { Text("Save").bold().primaryButton() }
                    }
                    .disabled(isSaving || (binding.wrappedValue.whatsappEnabled && number.trimmingCharacters(in: .whitespaces).isEmpty))
                }
            } else {
                Section { Text("Email").redacted(reason: .placeholder); Text("Lesson reminders").redacted(reason: .placeholder) }
            }
        }
        .navigationTitle("Notifications")
        .sensoryFeedback(.success, trigger: saved)
        .task { await load() }
    }

    private func load() async {
        do {
            let loaded: NotificationPreferences = try await APIClient.shared.get("/api/notifications/preferences")
            prefs = loaded
            number = loaded.whatsappNumber ?? ""
        } catch {
            message = (error.localizedDescription, .error)
        }
    }

    private func save() async {
        guard let prefs else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            let updated: NotificationPreferences = try await APIClient.shared.put("/api/notifications/preferences", body: PreferencesUpdate(
                emailEnabled: prefs.emailEnabled, whatsappEnabled: prefs.whatsappEnabled,
                whatsappNumber: number.trimmingCharacters(in: .whitespaces), remindersEnabled: prefs.remindersEnabled
            ))
            self.prefs = updated
            number = updated.whatsappNumber ?? ""
            message = ("Saved.", .success)
            saved += 1
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}
