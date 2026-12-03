import Foundation
import Observation

/// App-wide authentication state.
@MainActor
@Observable
final class Session {
    private(set) var user: User?
    private(set) var isRestoring = true
    /// Shown on the sign-in screen after the server ended the session (e.g. password changed).
    var signedOutMessage: String?

    private let api: APIClient
    private static let tokenKey = "auth_token"

    init(api: APIClient = .shared) {
        self.api = api
        api.onUnauthorized = { [weak self] in
            guard let self, self.user != nil else { return }
            self.signOut()
            self.signedOutMessage = "Your session ended. Please sign in again."
        }
    }

    /// Restores a saved session from the Keychain on launch.
    func restore() async {
        defer { isRestoring = false }
        guard let token = Keychain.get(Self.tokenKey) else { return }
        api.token = token
        do {
            let me: MeResponse = try await api.get("/api/auth/me")
            user = me.user
        } catch {
            signOut()
            return
        }
        await syncTimezone()
    }

    /// Tells the server the device's timezone when it differs (for emails and WhatsApp times).
    func syncTimezone() async {
        let zone = TimeZone.current.identifier
        guard let current = user, current.timezone != zone else { return }
        if let _: MessageResponse = try? await api.put("/api/auth/timezone", body: TimezoneUpdate(timezone: zone)) {
            user?.timezone = zone
        }
    }

    func login(email: String, password: String) async throws {
        struct Body: Encodable { let email: String; let password: String; let timezone: String }
        let response: AuthResponse = try await api.post("/api/auth/login", body: Body(
            email: email, password: password, timezone: TimeZone.current.identifier
        ))
        store(response)
    }

    func register(
        email: String, password: String, role: Role, firstName: String, lastName: String, phoneNumber: String
    ) async throws {
        struct Body: Encodable {
            let email, password, role, firstName, lastName, phoneNumber, timezone: String
        }
        let response: AuthResponse = try await api.post("/api/auth/register", body: Body(
            email: email, password: password, role: role.rawValue,
            firstName: firstName, lastName: lastName, phoneNumber: phoneNumber,
            timezone: TimeZone.current.identifier
        ))
        store(response)
    }

    func signOut() {
        Keychain.delete(Self.tokenKey)
        api.token = nil
        user = nil
        signedOutMessage = nil
    }

    /// Re-reads the user (e.g. after they confirm their email in the browser).
    func refresh() async {
        guard user != nil, let me: MeResponse = try? await api.get("/api/auth/me") else { return }
        user = me.user
    }

    func resendVerification() async throws {
        let _: EmptyResponse = try await api.post("/api/auth/resend-verification")
    }

    func forgotPassword(email: String) async throws -> String {
        let response: MessageResponse = try await api.post("/api/auth/forgot-password", body: EmailRequest(email: email))
        return response.message ?? "If an account exists for that email, we sent a link to reset the password."
    }

    /// Whether the account can be deleted now; `reason` explains why not.
    func deletionCheck() async throws -> DeletionCheck {
        try await api.get("/api/auth/delete-account")
    }

    /// Permanently deletes the account, then signs out.
    func deleteAccount(password: String) async throws {
        let _: MessageResponse = try await api.post("/api/auth/delete-account", body: PasswordRequest(password: password))
        signOut()
        signedOutMessage = "Your account has been deleted."
    }

    private func store(_ response: AuthResponse) {
        signedOutMessage = nil
        Keychain.set(response.token, for: Self.tokenKey)
        api.token = response.token
        user = response.user
    }
}
