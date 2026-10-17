import Foundation

/// Payment API calls shared by booking, class lists, onboarding and saved cards.
enum PaymentService {
    private static var api: APIClient { .shared }

    /// Providers that can charge `currency` (all of them when it's unknown).
    static func checkoutProviders(currency: String? = nil) async throws -> [PaymentProvider] {
        if let currency, !currency.isEmpty {
            return try await api.get("/api/checkout/providers", query: ["currency": currency])
        }
        return try await api.get("/api/checkout/providers")
    }

    static func cardProviders() async throws -> [PaymentProvider] {
        try await api.get("/api/payment-methods/providers")
    }

    static func startCheckout(classId: Int, provider: String) async throws -> CheckoutResponse {
        try await api.post("/api/checkout", body: CheckoutRequest(classId: classId, provider: provider))
    }

    static func startSavingCard(provider: String, returnPath: String) async throws -> AddCardResponse {
        try await api.post("/api/payment-methods", body: AddCardRequest(provider: provider, returnPath: returnPath))
    }

    static func savedCards() async throws -> [PaymentMethod] {
        try await api.get("/api/payment-methods")
    }

    enum PrepayResult: Equatable {
        case paid
        case pending   // provider hasn't confirmed yet (webhook still in flight)
        case cancelled
        case failed(String)
    }

    /// Finishes a prepay after the checkout sheet returns: captures PayPal, then polls
    /// /api/checkout/status until the provider's webhook has confirmed the payment.
    static func finishPrepay(classId: Int, outcome: CheckoutOutcome) async -> PrepayResult {
        guard case .returned(let path, let query) = outcome else { return .cancelled }
        if path == CheckoutReturnPath.cancelled { return .cancelled }

        do {
            if query["provider"] == "paypal", let token = query["token"], !token.isEmpty {
                let _: StatusResponse = try await api.post("/api/checkout/paypal/capture", body: PayPalCaptureRequest(orderId: token))
            }
        } catch {
            return .failed(error.localizedDescription)
        }

        for _ in 0..<15 {
            do {
                let status: PaymentStatusResponse = try await api.get("/api/checkout/status/\(classId)")
                switch status.status {
                case "completed": return .paid
                case "failed": return .failed("The payment was declined.")
                case "cancelled": return .cancelled
                default: break
                }
            } catch let error as APIError where error.status == 404 {
                // Payment row not visible yet — keep polling
            } catch {
                return .failed(error.localizedDescription)
            }
            try? await Task.sleep(for: .seconds(2))
        }
        return .pending
    }

    /// After the save-card sheet returns, waits for the provider to confirm the new card.
    static func waitForNewCard(previousIds: Set<Int>, outcome: CheckoutOutcome) async -> PaymentMethod? {
        guard case .returned(_, let query) = outcome, query["cancelled"] == nil else { return nil }
        for _ in 0..<10 {
            if let cards = try? await savedCards(), let new = cards.first(where: { !previousIds.contains($0.id) }) {
                return new
            }
            try? await Task.sleep(for: .seconds(2))
        }
        return nil
    }
}
