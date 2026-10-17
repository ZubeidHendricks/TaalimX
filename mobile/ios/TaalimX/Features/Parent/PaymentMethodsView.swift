import SwiftUI

/// Saved cards (charged after each class) and any unpaid lessons to settle.
struct PaymentMethodsView: View {
    @State private var cards: [PaymentMethod] = []
    @State private var outstanding: OutstandingResponse?
    @State private var isLoading = true
    @State private var showAddCard = false
    @State private var payingItem: OutstandingItem?
    @State private var prepayClassId: Int?
    @State private var prepayCurrency: String?
    @State private var message: (text: String, kind: Banner.Kind)?

    var body: some View {
        List {
            if let message { Section { Banner(text: message.text, kind: message.kind) } }

            if let outstanding, !outstanding.items.isEmpty {
                Section {
                    ForEach(outstanding.items) { item in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(item.subject).font(.headline)
                                Spacer()
                                Text(Format.money(item.amount, item.currency ?? outstanding.currency)).font(.headline).foregroundStyle(Theme.destructive)
                            }
                            Text("\(Format.day(item.startTime)) with \(item.teacherName ?? "your teacher")")
                                .font(.subheadline).foregroundStyle(.secondary)
                            if let reason = item.lastChargeError {
                                Text(reason).font(.caption).foregroundStyle(Theme.destructive)
                            }
                            HStack {
                                Button("Retry saved card") { Task { await retry(item) } }
                                    .buttonStyle(.borderedProminent)
                                    .disabled(cards.isEmpty || payingItem != nil)
                                Button("Pay another way") { prepayCurrency = item.currency; prepayClassId = item.classId }
                                    .buttonStyle(.bordered)
                            }
                            .controlSize(.small)
                        }
                        .padding(.vertical, 4)
                    }
                } header: {
                    Text("Unpaid lessons · \(outstanding.totalLabel)")
                } footer: {
                    Text("Your teacher is paid once this is settled. New bookings are paused until then.")
                }
            }

            Section {
                if cards.isEmpty && !isLoading {
                    Text("No saved cards. Save one to be charged automatically after each lesson instead of paying upfront.")
                        .foregroundStyle(.secondary)
                }
                ForEach(cards) { card in
                    HStack {
                        Image(systemName: "creditcard.fill").foregroundStyle(Color.accentColor)
                        VStack(alignment: .leading) {
                            Text(card.title).font(.body.weight(.medium))
                            Text([card.expiry.map { "Expires \($0)" }, card.provider == "payfast" ? "PayFast" : "Stripe"]
                                .compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if card.isDefault { StatusBadge(text: "Default", color: .accentColor) }
                    }
                    .accessibilityElement(children: .combine)
                    .swipeActions {
                        Button("Remove", role: .destructive) { Task { await remove(card) } }
                        if !card.isDefault {
                            Button("Make default") { Task { await makeDefault(card) } }.tint(.accentColor)
                        }
                    }
                    .contextMenu {
                        if !card.isDefault { Button("Make default") { Task { await makeDefault(card) } } }
                        Button("Remove", role: .destructive) { Task { await remove(card) } }
                    }
                }
                Button { showAddCard = true } label: { Label("Save a card", systemImage: "plus") }
            } header: {
                Text("Saved cards")
            } footer: {
                Text("Cards are stored by PayFast or Stripe. TaalimX never sees your full card number.")
            }
        }
        .navigationTitle("Payments")
        .overlay { if isLoading && cards.isEmpty { ProgressView() } }
        .task { await load() }
        .refreshable { await load() }
        .addCardFlow(isPresented: $showAddCard, existingIds: Set(cards.map(\.id))) { card in
            if let card { message = ("\(card.title) saved.", .success) }
            Task { await load() }
        }
        .prepayFlow(classId: $prepayClassId, currency: prepayCurrency) { result in
            message = (result == .paid ? "Thank you — the lesson is paid." : result.message, result == .paid ? .success : .info)
            Task { await load() }
        }
    }

    private func load() async {
        defer { isLoading = false }
        async let cardsCall = PaymentService.savedCards()
        async let owedCall: OutstandingResponse = APIClient.shared.get("/api/payment-methods/outstanding")
        cards = (try? await cardsCall) ?? cards
        outstanding = try? await owedCall
    }

    private func retry(_ item: OutstandingItem) async {
        payingItem = item
        defer { payingItem = nil }
        do {
            let _: StatusResponse = try await APIClient.shared.post("/api/payment-methods/outstanding/\(item.paymentId)/retry")
            message = ("Payment successful. Thank you!", .success)
        } catch {
            message = (error.localizedDescription, .error)
        }
        await load()
    }

    private func makeDefault(_ card: PaymentMethod) async {
        do {
            let _: PaymentMethod = try await APIClient.shared.post("/api/payment-methods/\(card.id)/default")
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }

    private func remove(_ card: PaymentMethod) async {
        do {
            let _: EmptyResponse = try await APIClient.shared.delete("/api/payment-methods/\(card.id)")
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}
