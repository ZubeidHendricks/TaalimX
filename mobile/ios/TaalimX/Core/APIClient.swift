import Foundation

struct APIError: LocalizedError, Equatable {
    let status: Int
    let message: String
    let code: String?
    /// Raw error body, for endpoints that return extra detail (e.g. attendance, opensAt).
    let body: Data?

    var errorDescription: String? { message }

    static func == (lhs: APIError, rhs: APIError) -> Bool {
        lhs.status == rhs.status && lhs.message == rhs.message && lhs.code == rhs.code
    }
}

private struct ErrorBody: Decodable {
    let error: String?
    let code: String?
}

struct EmptyBody: Encodable {}

/// Thin async/await client for the TaalimX REST API (see docs/api-contract.md).
final class APIClient {
    static let shared = APIClient()

    var token: String?
    /// Called when the server rejects the token so the session can sign out.
    var onUnauthorized: (() -> Void)?

    private let session: URLSession

    init(session: URLSession = .shared) {
        self.session = session
    }

    func get<T: Decodable>(_ path: String, query: [String: String?] = [:]) async throws -> T {
        try await send("GET", path, query: query, body: Optional<EmptyBody>.none)
    }

    func post<T: Decodable, B: Encodable>(_ path: String, body: B) async throws -> T {
        try await send("POST", path, body: body)
    }

    func post<T: Decodable>(_ path: String) async throws -> T {
        try await send("POST", path, body: EmptyBody())
    }

    func put<T: Decodable, B: Encodable>(_ path: String, body: B) async throws -> T {
        try await send("PUT", path, body: body)
    }

    func delete<T: Decodable>(_ path: String) async throws -> T {
        try await send("DELETE", path, body: Optional<EmptyBody>.none)
    }

    private func send<T: Decodable, B: Encodable>(
        _ method: String, _ path: String, query: [String: String?] = [:], body: B?
    ) async throws -> T {
        var components = URLComponents(url: Config.apiURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        let items = query.compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
        if !items.isEmpty { components.queryItems = items }

        var request = URLRequest(url: components.url!)
        request.httpMethod = method
        request.timeoutInterval = 30
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSON.encoder.encode(body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw APIError(status: 0, message: "Can't reach TaalimX. Check your connection and try again.", code: nil, body: nil)
        }

        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let parsed = try? JSON.decoder.decode(ErrorBody.self, from: data)
            if status == 401, token != nil, !path.hasPrefix("/api/auth/login") {
                await MainActor.run { onUnauthorized?() }
            }
            throw APIError(
                status: status,
                message: parsed?.error ?? HTTPURLResponse.localizedString(forStatusCode: status).capitalized,
                code: parsed?.code,
                body: data
            )
        }

        if T.self == EmptyResponse.self { return EmptyResponse() as! T }
        do {
            return try JSON.decoder.decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("Decoding \(T.self) from \(path) failed:", error)
            #endif
            throw APIError(status: status, message: "Unexpected response from the server.", code: nil, body: data)
        }
    }
}

/// For endpoints whose response body we don't need.
struct EmptyResponse: Decodable {}
