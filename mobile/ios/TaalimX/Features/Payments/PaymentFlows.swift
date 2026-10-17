import SwiftUI

/// Prepay for one class: pick a provider → hosted checkout → wait for confirmation.
/// Set `classId` to start; it is reset to nil when the flow ends.
struct PrepayFlowModifier: ViewModifier {
    @Binding var classId: Int?
    var currency: String?
    let onResult: (PaymentService.PrepayResult) -> Void

    @State private var providers: [PaymentProvider] = []
    @State private var showPicker = false
    @State private var checkout: CheckoutDescriptor?
    @State private var activeClassId: Int?
    @State private var isWorking = false
    @State private var error: String?

    func body(content: Content) -> some View {
        content
            .onChange(of: classId) { _, newValue in
                guard let newValue else { return }
                activeClassId = newValue
                Task { await loadProviders() }
            }
            .confirmationDialog("How would you like to pay?", isPresented: $showPicker, titleVisibility: .visible) {
                ForEach(providers) { provider in
                    Button(provider.label) { Task { await start(provider.id) } }
                }
                Button("Cancel", role: .cancel) { reset() }
            }
            .sheet(item: Binding(get: { checkout.map(IdentifiedCheckout.init) }, set: { if $0 == nil { checkout = nil } })) { item in
                CheckoutSheet(descriptor: item.descriptor, title: "Pay for class") { outcome in
                    checkout = nil
                    Task { await finish(outcome) }
                }
            }
            .overlay {
                if isWorking {
                    ProgressView("Confirming payment…")
                        .padding(24)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                }
            }
            .alert("Payment", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(error ?? "")
            }
    }

    private func loadProviders() async {
        do {
            providers = try await PaymentService.checkoutProviders(currency: currency)
            if providers.isEmpty {
                error = "Online payments aren't available right now."
                reset()
            } else {
                showPicker = true
            }
        } catch {
            self.error = error.localizedDescription
            reset()
        }
    }

    private func start(_ provider: String) async {
        guard let id = activeClassId else { return }
        do {
            checkout = try await PaymentService.startCheckout(classId: id, provider: provider).checkout
        } catch {
            self.error = error.localizedDescription
            reset()
        }
    }

    private func finish(_ outcome: CheckoutOutcome) async {
        guard let id = activeClassId else { return }
        isWorking = true
        let result = await PaymentService.finishPrepay(classId: id, outcome: outcome)
        isWorking = false
        reset()
        onResult(result)
    }

    private func reset() {
        classId = nil
    }
}

/// Save a card on file: pick a provider → hosted card form → wait for the card to appear.
struct AddCardFlowModifier: ViewModifier {
    @Binding var isPresented: Bool
    let returnPath: String
    let existingIds: Set<Int>
    let onResult: (PaymentMethod?) -> Void

    @State private var providers: [PaymentProvider] = []
    @State private var showPicker = false
    @State private var checkout: CheckoutDescriptor?
    @State private var isWorking = false
    @State private var error: String?

    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, show in
                if show { Task { await loadProviders() } }
            }
            .confirmationDialog("Save a card", isPresented: $showPicker, titleVisibility: .visible) {
                ForEach(providers) { provider in
                    Button(provider.label) { Task { await start(provider.id) } }
                }
                Button("Cancel", role: .cancel) { isPresented = false }
            } message: {
                Text("Your card is stored securely by the payment provider. TaalimX only sees the last 4 digits.")
            }
            .sheet(item: Binding(get: { checkout.map(IdentifiedCheckout.init) }, set: { if $0 == nil { checkout = nil } })) { item in
                CheckoutSheet(descriptor: item.descriptor, title: "Save a card") { outcome in
                    checkout = nil
                    Task { await finish(outcome) }
                }
            }
            .overlay {
                if isWorking {
                    ProgressView("Saving your card…")
                        .padding(24)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                }
            }
            .alert("Saved cards", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(error ?? "")
            }
    }

    private func loadProviders() async {
        do {
            providers = try await PaymentService.cardProviders()
            if providers.isEmpty {
                error = "Saving cards isn't available right now."
                isPresented = false
            } else {
                showPicker = true
            }
        } catch {
            self.error = error.localizedDescription
            isPresented = false
        }
    }

    private func start(_ provider: String) async {
        do {
            checkout = try await PaymentService.startSavingCard(provider: provider, returnPath: returnPath).checkout
        } catch {
            self.error = error.localizedDescription
            isPresented = false
        }
    }

    private func finish(_ outcome: CheckoutOutcome) async {
        isWorking = true
        let card = await PaymentService.waitForNewCard(previousIds: existingIds, outcome: outcome)
        isWorking = false
        isPresented = false
        if card == nil, case .returned(_, let query) = outcome, query["cancelled"] == nil {
            error = "We haven't received confirmation from the provider yet. Your card will appear here once it's confirmed."
        }
        onResult(card)
    }
}

private struct IdentifiedCheckout: Identifiable {
    let descriptor: CheckoutDescriptor
    var id: String { descriptor.url ?? descriptor.action ?? descriptor.type }
}

extension View {
    func prepayFlow(
        classId: Binding<Int?>, currency: String? = nil, onResult: @escaping (PaymentService.PrepayResult) -> Void
    ) -> some View {
        modifier(PrepayFlowModifier(classId: classId, currency: currency, onResult: onResult))
    }

    func addCardFlow(
        isPresented: Binding<Bool>, returnPath: String = CheckoutReturnPath.paymentMethods,
        existingIds: Set<Int>, onResult: @escaping (PaymentMethod?) -> Void
    ) -> some View {
        modifier(AddCardFlowModifier(isPresented: isPresented, returnPath: returnPath, existingIds: existingIds, onResult: onResult))
    }
}

extension PaymentService.PrepayResult {
    var message: String {
        switch self {
        case .paid: "Payment received. Your class is confirmed."
        case .pending: "We're waiting for the provider to confirm your payment. Check back in a minute."
        case .cancelled: "Payment cancelled. Your class is booked but not paid yet."
        case .failed(let reason): reason
        }
    }
}
