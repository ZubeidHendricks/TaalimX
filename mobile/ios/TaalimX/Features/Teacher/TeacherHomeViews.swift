import SwiftUI

struct TeacherRootView: View {
    @Environment(Router.self) private var router

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.tab) {
            NavigationStack { TeacherClassesView().withNotificationBell() }
                .tabItem { Label("Classes", systemImage: "calendar") }
                .tag(Router.Tab.classes)
            NavigationStack { WalletView().withNotificationBell() }
                .tabItem { Label("Earnings", systemImage: "banknote") }
                .tag(Router.Tab.earnings)
            NavigationStack { TeacherAccountView().withNotificationBell() }
                .tabItem { Label("Account", systemImage: "person.crop.circle") }
                .tag(Router.Tab.account)
        }
        .sensoryFeedback(.selection, trigger: router.tab)
    }
}

struct TeacherClassesView: View {
    @State private var state: Loadable<[ClassItem]> = .idle
    @State private var completing: Int?
    @State private var classroomClass: ClassItem?
    @State private var message: (text: String, kind: Banner.Kind)?

    var body: some View {
        content
            .navigationTitle("My classes")
            .task { if case .idle = state { await load() } }
            .refreshable { await load() }
            .fullScreenCover(item: $classroomClass, onDismiss: { Task { await load() } }) { item in
                ClassroomView(classId: item.id, title: item.subject)
            }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading: LoadingView()
        case .failed(let error): ErrorStateView(message: error) { Task { await load() } }
        case .loaded(let classes):
            let now = Date()
            let awaiting = classes.filter { $0.status == .confirmed && $0.startTime <= now }.sorted { $0.startTime < $1.startTime }
            let upcoming = classes.filter { ($0.status == .confirmed || $0.status == .scheduled) && $0.startTime > now }
                .sorted { $0.startTime < $1.startTime }
            let done = classes.filter { $0.status == .completed || $0.status == .cancelled }
            List {
                if let message { Section { Banner(text: message.text, kind: message.kind) } }
                if classes.isEmpty {
                    ContentUnavailableView("No classes yet", systemImage: "calendar",
                                           description: Text("When parents book you, classes appear here."))
                }
                if !awaiting.isEmpty {
                    Section {
                        ForEach(awaiting) { row($0) }
                    } header: {
                        Text("Awaiting completion")
                    } footer: {
                        Text("Mark a lesson complete once it's done to release your earnings.")
                    }
                }
                if !upcoming.isEmpty { Section("Upcoming") { ForEach(upcoming) { row($0) } } }
                if !done.isEmpty { Section("Completed & cancelled") { ForEach(done) { row($0) } } }
            }
        }
    }

    private func row(_ item: ClassItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(item.subject).font(.headline)
                Spacer()
                StatusBadge.forClass(item)
            }
            Text(item.studentName).font(.subheadline)
            HStack {
                Label(Format.dateTime(item.startTime), systemImage: "clock")
                Spacer()
                if item.status == .scheduled {
                    Text("Awaiting parent's payment")
                } else {
                    Text(Format.money(item.pricePerLesson, item.currency))
                }
            }
            .font(.caption).foregroundStyle(.secondary)

            HStack {
                if item.status == .confirmed && item.isOnline && item.joinWindowOpen {
                    Button { classroomClass = item } label: { Label("Start class", systemImage: "video.fill") }
                        .buttonStyle(.borderedProminent)
                }
                if item.status == .confirmed && item.startTime <= Date() {
                    Button {
                        Task { await complete(item) }
                    } label: {
                        if completing == item.id { ProgressView() } else { Label("Mark complete", systemImage: "checkmark.circle") }
                    }
                    .buttonStyle(.bordered)
                    .disabled(completing != nil)
                }
            }
            .controlSize(.small)
        }
        .padding(.vertical, 4)
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            state = .loaded(try await APIClient.shared.get("/api/teachers/classes"))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    private func complete(_ item: ClassItem) async {
        completing = item.id
        defer { completing = nil }
        do {
            let response: CompleteResponse = try await APIClient.shared.post("/api/classes/\(item.id)/complete")
            if let charge = response.charge, charge.status == "failed" {
                message = ("Class completed. The parent's card was declined — you'll be paid as soon as they settle it.", .info)
            } else if let payout = response.payout, payout.status == "paid" {
                message = ("Class completed. \(Format.money(payout.amount, payout.currency ?? item.currency)) sent to your Stripe account.", .success)
            } else if let earning = response.earning {
                message = ("Class completed. \(Format.money(earning.netAmount, earning.currency ?? item.currency)) released to your balance.", .success)
            } else {
                message = ("Class completed.", .success)
            }
            await load()
        } catch let error as APIError where error.code == "ATTENDANCE_REQUIRED" {
            message = (error.message, .error)
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}

struct WalletView: View {
    @State private var state: Loadable<Wallet> = .idle

    var body: some View {
        Group {
            switch state {
            case .idle, .loading: LoadingView()
            case .failed(let error): ErrorStateView(message: error) { Task { await load() } }
            case .loaded(let wallet): content(wallet)
            }
        }
        .navigationTitle("Earnings")
        .task { if case .idle = state { await load() } }
        .refreshable { await load() }
    }

    private func content(_ wallet: Wallet) -> some View {
        List {
            Section {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    StatTile(title: "Available", value: Format.money(wallet.totals.available, wallet.currency), caption: "Ready for payout", tint: Theme.success)
                    StatTile(title: "Awaiting class", value: Format.money(wallet.totals.held, wallet.currency), caption: "Paid, class not done")
                    StatTile(title: "In payout", value: Format.money(wallet.totals.inPayout, wallet.currency), caption: "Being paid to you", tint: Theme.accent)
                    StatTile(title: "Paid out", value: Format.money(wallet.totals.paidOut, wallet.currency), caption: "All time", tint: .secondary)
                }
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }

            if let others = wallet.otherCurrencies, !others.isEmpty {
                Section {
                    ForEach(others, id: \.currency) { other in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(other.currency).font(.body.weight(.semibold))
                            Text("Available \(Format.money(other.available, other.currency)) · Awaiting \(Format.money(other.held, other.currency))")
                                .font(.caption).foregroundStyle(.secondary)
                            Text("In payout \(Format.money(other.inPayout, other.currency)) · Paid out \(Format.money(other.paidOut, other.currency))")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        .accessibilityElement(children: .combine)
                    }
                } header: {
                    Text("Other currencies")
                } footer: {
                    Text("Earnings from lessons booked before you changed your price currency.")
                }
            }

            if wallet.hasBankDetails == false && wallet.payoutMethod != "stripe" {
                Section {
                    NavigationLink { BankDetailsView() } label: {
                        Banner(text: "Add your bank details so we can pay you.", kind: .info)
                    }
                }
            }

            Section("Lessons") {
                if wallet.earnings.isEmpty {
                    Text("No earnings yet.").foregroundStyle(.secondary)
                }
                ForEach(wallet.earnings) { e in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(e.subject ?? "Lesson").font(.body.weight(.medium))
                            Text([e.studentName, e.startTime.map(Format.day)].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        VStack(alignment: .trailing) {
                            Text(Format.money(e.netAmount, e.currency ?? wallet.currency)).font(.body.weight(.semibold))
                            Text(earningLabel(e.status)).font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }

            Section("Payouts") {
                if wallet.payouts.isEmpty {
                    Text("No payouts yet.").foregroundStyle(.secondary)
                }
                ForEach(wallet.payouts) { p in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(p.method == "stripe" ? "Stripe transfer" : "Bank transfer")
                            Text([p.processedAt ?? p.createdAt].compactMap { $0 }.map(Format.day).first ?? "")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        VStack(alignment: .trailing) {
                            Text(Format.money(p.amount, p.currency ?? wallet.currency)).font(.body.weight(.semibold))
                            Text((p.status ?? "").capitalized).font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func earningLabel(_ status: String) -> String {
        switch status {
        case "held": "Awaiting class"
        case "available": "Available"
        case "paid_out": "Paid out"
        case "reversed": "Refunded"
        default: status.capitalized
        }
    }

    private func load() async {
        if state.value == nil { state = .loading }
        do {
            state = .loaded(try await APIClient.shared.get("/api/teachers/wallet"))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}

struct BankDetailsView: View {
    @State private var country = Locale.current.region?.identifier ?? "ZA"
    @State private var swift = ""
    @State private var bankName = ""
    @State private var holder = ""
    @State private var accountNumber = ""
    @State private var branchCode = ""
    @State private var accountType: BankAccountType = .cheque
    @State private var masked: String?
    @State private var message: (text: String, kind: Banner.Kind)?
    @State private var isSaving = false

    private var isSouthAfrica: Bool { country == "ZA" }
    private var cleanAccount: String { accountNumber.filter { !$0.isWhitespace }.uppercased() }
    private var cleanSwift: String { swift.filter { !$0.isWhitespace }.uppercased() }

    /// Bank countries, sorted by name in the device language.
    private static let countries: [(code: String, name: String)] = Locale.Region.isoRegions
        .filter { $0.identifier.count == 2 && $0.identifier.allSatisfy(\.isLetter) }
        .map { ($0.identifier, Locale.current.localizedString(forRegionCode: $0.identifier) ?? $0.identifier) }
        .sorted { $0.name < $1.name }

    private var isValid: Bool {
        !bankName.isEmpty && !holder.isEmpty
            && (6...34).contains(cleanAccount.count) && cleanAccount.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) }
            && (!isSouthAfrica || (branchCode.count >= 4 && branchCode.allSatisfy(\.isNumber)))
            && (cleanSwift.isEmpty || cleanSwift.count == 8 || cleanSwift.count == 11)
    }

    var body: some View {
        Form {
            if let message { Section { Banner(text: message.text, kind: message.kind) } }
            if let masked {
                Section("On file") { LabeledContent("Account", value: masked) }
            }
            Section {
                Picker("Bank country", selection: $country) {
                    ForEach(Self.countries, id: \.code) { Text($0.name).tag($0.code) }
                }
                .pickerStyle(.navigationLink)
                TextField("Bank name", text: $bankName)
                TextField("Account holder", text: $holder).textContentType(.name)
                TextField("Account number or IBAN", text: $accountNumber)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled()
                if isSouthAfrica {
                    TextField("Branch code", text: $branchCode).keyboardType(.numberPad)
                    Picker("Account type", selection: $accountType) {
                        ForEach(BankAccountType.allCases) { Text($0.rawValue.capitalized).tag($0) }
                    }
                } else {
                    TextField("SWIFT / BIC", text: $swift)
                        .textInputAutocapitalization(.characters).autocorrectionDisabled()
                }
            } header: {
                Text(masked == nil ? "Bank account" : "Update bank account")
            } footer: {
                Text("Payouts are sent by bank transfer to this account after your classes are completed.")
            }
            Section {
                Button { Task { await save() } } label: {
                    if isSaving { ProgressView().primaryButton() } else { Text("Save").bold().primaryButton() }
                }
                .disabled(!isValid || isSaving)
            }
        }
        .navigationTitle("Bank details")
        .task { await load() }
    }

    private func load() async {
        guard let details: PayoutDetails = try? await APIClient.shared.get("/api/teachers/payout-details") else { return }
        country = details.bankCountry ?? country
        swift = details.swift ?? ""
        bankName = details.bankName ?? ""
        holder = details.accountHolder ?? ""
        branchCode = details.branchCode ?? ""
        masked = details.accountNumberMasked
        accountType = details.accountType.flatMap(BankAccountType.init(rawValue:)) ?? .cheque
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let _: MessageResponse = try await APIClient.shared.put("/api/teachers/payout-details", body: PayoutDetailsUpdate(
                bankCountry: country, bankName: bankName, accountHolder: holder, accountNumber: cleanAccount,
                branchCode: isSouthAfrica ? branchCode : nil, swift: isSouthAfrica || cleanSwift.isEmpty ? nil : cleanSwift,
                accountType: isSouthAfrica ? accountType.rawValue : nil
            ))
            accountNumber = ""
            message = ("Bank details saved.", .success)
            await load()
        } catch {
            message = (error.localizedDescription, .error)
        }
    }
}

struct TeacherAccountView: View {
    @Environment(Session.self) private var session

    var body: some View {
        List {
            if let user = session.user {
                Section("Signed in as") { Text(user.email) }
            }
            Section {
                NavigationLink { AvailabilityView() } label: { Label("Teaching hours & time off", systemImage: "clock.badge.checkmark") }
                NavigationLink { WeeklyLessonsView(role: .teacher) } label: { Label("Weekly students", systemImage: "repeat") }
                NavigationLink { BankDetailsView() } label: { Label("Bank details", systemImage: "building.columns") }
                NavigationLink { NotificationPreferencesView() } label: { Label("Notifications", systemImage: "bell.badge") }
                Link(destination: Config.webURL.appendingPathComponent("teacher/payouts")) {
                    Label("Pricing, profile & Stripe (web)", systemImage: "safari")
                }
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
    }
}
