import SwiftUI

struct AuthView: View {
    @State private var showRegister = false

    var body: some View {
        NavigationStack {
            LoginView(showRegister: $showRegister)
                .navigationDestination(isPresented: $showRegister) { RegisterView() }
        }
    }
}

struct LoginView: View {
    @Environment(Session.self) private var session
    @Binding var showRegister: Bool

    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var isSubmitting = false

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text("TaalimX").displayTitle().foregroundStyle(Theme.primary)
                    Text("Vetted Islamic teachers, online classes for your children.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                .listRowBackground(Color.clear)
                .accessibilityElement(children: .combine)
            }

            if let error { Section { Banner(text: error) } }
            else if let notice = session.signedOutMessage { Section { Banner(text: notice, kind: .info) } }

            Section("Sign in") {
                TextField("Email", text: $email)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password", text: $password)
                    .textContentType(.password)
            }

            Section {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView().primaryButton() } else { Text("Sign in").bold().primaryButton() }
                }
                .disabled(isSubmitting || email.isEmpty || password.isEmpty)

                Button("New to TaalimX? Create an account") { showRegister = true }
                NavigationLink("Forgot password?") { ForgotPasswordView(initialEmail: email) }
            }
        }
        .navigationTitle("Welcome")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func submit() async {
        isSubmitting = true
        error = nil
        defer { isSubmitting = false }
        do {
            try await session.login(email: email.trimmingCharacters(in: .whitespaces), password: password)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct RegisterView: View {
    @Environment(Session.self) private var session

    @State private var role: Role = .parent
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var isSubmitting = false

    private var isValid: Bool {
        !firstName.isEmpty && !lastName.isEmpty && !phone.isEmpty && email.contains("@") && password.count >= 8
    }

    var body: some View {
        Form {
            if let error { Section { Banner(text: error) } }

            Section("I am a") {
                Picker("Account type", selection: $role) {
                    Text("Parent").tag(Role.parent)
                    Text("Teacher").tag(Role.teacher)
                }
                .pickerStyle(.segmented)
                Text(role == .parent
                     ? "Book classes for your children and pay after each lesson."
                     : "Apply to teach. You'll upload documents and be interviewed before approval.")
                    .font(.footnote).foregroundStyle(.secondary)
            }

            Section("Your details") {
                TextField("First name", text: $firstName).textContentType(.givenName)
                TextField("Last name", text: $lastName).textContentType(.familyName)
                TextField("Phone number", text: $phone).textContentType(.telephoneNumber).keyboardType(.phonePad)
            }

            Section {
                TextField("Email", text: $email)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password (at least 8 characters)", text: $password).textContentType(.newPassword)
            } header: {
                Text("Sign-in")
            }

            Section {
                Button {
                    Task { await submit() }
                } label: {
                    if isSubmitting { ProgressView().primaryButton() } else { Text("Create account").bold().primaryButton() }
                }
                .disabled(!isValid || isSubmitting)
            }
        }
        .navigationTitle("Create account")
    }

    private func submit() async {
        isSubmitting = true
        error = nil
        defer { isSubmitting = false }
        do {
            try await session.register(
                email: email.trimmingCharacters(in: .whitespaces), password: password, role: role,
                firstName: firstName, lastName: lastName, phoneNumber: phone
            )
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct ForgotPasswordView: View {
    @Environment(Session.self) private var session
    var initialEmail = ""

    @State private var email = ""
    @State private var sentMessage: String?
    @State private var error: String?
    @State private var isSubmitting = false

    var body: some View {
        Form {
            if let sentMessage {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        Image(systemName: "envelope.badge")
                            .font(.largeTitle).foregroundStyle(Color.accentColor)
                            .symbolEffect(.bounce, value: sentMessage)
                        Text("Check your email").displayTitle(.title3)
                        Text(sentMessage).foregroundStyle(.secondary)
                        Text("Open the link on this phone or any browser to choose a new password, then sign in here.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 8)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            } else {
                if let error { Section { Banner(text: error) } }
                Section {
                    TextField("Email", text: $email)
                        .textContentType(.username)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } footer: {
                    Text("We'll email you a link to reset your password. It's valid for 1 hour.")
                }
                Section {
                    Button { Task { await submit() } } label: {
                        if isSubmitting { ProgressView().primaryButton() } else { Text("Send reset link").bold().primaryButton() }
                    }
                    .disabled(isSubmitting || !email.contains("@"))
                }
            }
        }
        .springy(sentMessage, Motion.gentle)
        .sensoryFeedback(.success, trigger: sentMessage)
        .navigationTitle("Reset password")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { if email.isEmpty { email = initialEmail } }
    }

    private func submit() async {
        isSubmitting = true
        error = nil
        defer { isSubmitting = false }
        do {
            sentMessage = try await session.forgotPassword(email: email.trimmingCharacters(in: .whitespaces))
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Soft prompt for unverified accounts. The app stays usable either way.
struct VerifyEmailBanner: View {
    @Environment(Session.self) private var session
    @State private var state: SendState = .idle
    @State private var dismissed = false

    private enum SendState: Equatable { case idle, sending, sent, failed(String) }

    var body: some View {
        if let user = session.user, user.emailVerified == false, !dismissed {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: state == .sent ? "checkmark.circle.fill" : "envelope.open")
                    .foregroundStyle(Color.accentColor)
                    .contentTransition(.symbolEffect(.replace))
                VStack(alignment: .leading, spacing: 4) {
                    Text("Confirm your email").font(.subheadline.weight(.semibold))
                    Text(subtitle(for: user.email)).font(.caption).foregroundStyle(.secondary)
                    HStack(spacing: 16) {
                        Button(state == .sending ? "Sending…" : "Resend link") { Task { await resend() } }
                            .disabled(state == .sending || state == .sent)
                        Button("I've confirmed") { Task { await session.refresh() } }
                    }
                    .font(.caption.weight(.semibold))
                }
                Spacer(minLength: 0)
                Button { dismissed = true } label: { Image(systemName: "xmark").font(.caption) }
                    .buttonStyle(.plain).foregroundStyle(.secondary)
                    .accessibilityLabel("Dismiss")
            }
            .padding(12)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal)
            .padding(.top, 4)
            .transition(.move(edge: .top).combined(with: .opacity))
            .springy(state)
        }
    }

    private func subtitle(for email: String) -> String {
        switch state {
        case .sent: "Sent! Check \(email) for the link."
        case .failed(let message): message
        default: "So we can send lesson reminders and receipts to \(email)."
        }
    }

    private func resend() async {
        state = .sending
        do {
            try await session.resendVerification()
            state = .sent
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}
