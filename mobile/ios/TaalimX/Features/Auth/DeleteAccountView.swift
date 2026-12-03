import SwiftUI

/// Lets a parent or teacher permanently delete their account from inside the app.
struct DeleteAccountView: View {
    @Environment(Session.self) private var session
    @State private var check: DeletionCheck?
    @State private var loadError: String?
    @State private var password = ""
    @State private var confirming = false
    @State private var deleting = false
    @State private var error: String?

    var body: some View {
        Form {
            Section {
                Text("Deleting your account removes your name, contact details and saved cards, and any children’s profiles. You won’t be able to sign in again.")
                Text("Records of past classes and payments are kept without your personal details, because the law requires it.")
                    .foregroundStyle(.secondary)
            }
            .font(.subheadline)

            if let check, !check.canDelete {
                Section {
                    Label(check.reason ?? "Your account can’t be deleted right now.", systemImage: "exclamationmark.circle")
                        .foregroundStyle(.orange)
                }
            } else if let loadError {
                Section {
                    Text(loadError).foregroundStyle(.red)
                    Button("Try again") { Task { await load() } }
                }
            } else if check != nil {
                Section("Enter your password to confirm") {
                    PasswordField(title: "Password", text: $password)
                }
                if let error {
                    Section { Text(error).foregroundStyle(.red) }
                }
                Section {
                    Button(role: .destructive) {
                        confirming = true
                    } label: {
                        HStack {
                            Text("Delete my account")
                            if deleting { Spacer(); ProgressView() }
                        }
                    }
                    .disabled(password.isEmpty || deleting)
                }
            } else {
                Section { ProgressView().frame(maxWidth: .infinity) }
            }
        }
        .navigationTitle("Delete account")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .confirmationDialog("Delete your account?", isPresented: $confirming, titleVisibility: .visible) {
            Button("Delete my account", role: .destructive) { Task { await delete() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This can’t be undone.")
        }
    }

    private func load() async {
        loadError = nil
        do {
            check = try await session.deletionCheck()
        } catch {
            loadError = error.localizedDescription
        }
    }

    private func delete() async {
        deleting = true
        error = nil
        defer { deleting = false }
        do {
            try await session.deleteAccount(password: password)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
