import Foundation

// Keys are decoded with .convertFromSnakeCase, so `start_time` → `startTime`.

enum Role: String, Codable {
    case parent, teacher, admin
}

struct User: Codable, Hashable {
    let id: Int
    let email: String
    let role: Role
    /// Missing on very old servers; treat as verified then.
    var emailVerified: Bool?
    /// IANA zone the server uses for this person's emails and messages.
    var timezone: String?
}

struct AuthResponse: Decodable {
    let user: User
    let token: String
}

struct Profile: Decodable {
    let firstName: String?
    let lastName: String?
    let phoneNumber: String?
    let address: String?
}

struct MeResponse: Decodable {
    let user: User
    let profile: Profile?
}

// MARK: - Students

enum RecitationLevel: String, Codable, CaseIterable, Identifiable {
    case beginner, intermediate, advanced, expert
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
}

struct Student: Decodable, Identifiable, Hashable {
    let id: Int
    let firstName: String
    let lastName: String
    let dateOfBirth: Date?
    let schoolName: String?
    let grade: String?
    let arabicRecitationLevel: String?

    var fullName: String { "\(firstName) \(lastName)" }
}

struct NewStudent: Encodable {
    let firstName: String
    let lastName: String
    let dateOfBirth: String
    let schoolName: String
    let grade: String
    let arabicRecitationLevel: String
}

// MARK: - Teachers

struct Qualification: Decodable, Hashable {
    let institution: String?
    let qualification: String?
    let yearCompleted: FlexInt?
}

struct TeacherSummary: Decodable, Identifiable, Hashable {
    let id: Int
    let firstName: String
    let lastName: String
    let subjects: [String]?
    let bio: String?
    let hourlyRate: FlexDouble?
    let lessonPrice: FlexDouble?
    let lessonDurationMinutes: FlexInt?
    let rating: FlexDouble?
    let averageRating: FlexDouble?
    let totalClasses: FlexInt?
    let qualifications: [Qualification]?
    let currency: String?
    let timezone: String?

    var fullName: String { "\(firstName) \(lastName)" }
    var price: Double? { (lessonPrice ?? hourlyRate)?.value }
    var displayRating: Double? { (averageRating ?? rating)?.value }
    var durationMinutes: Int { lessonDurationMinutes?.value ?? 60 }
}

struct TeacherSearchResponse: Decodable {
    let teachers: [TeacherSummary]
}

// MARK: - Classes

enum ClassStatus: String, Codable {
    case scheduled, confirmed, completed, cancelled
}

struct ClassItem: Decodable, Identifiable, Hashable {
    let id: Int
    let subject: String
    let startTime: Date
    let endTime: Date
    let status: ClassStatus
    let pricePerLesson: FlexDouble?
    let billingMode: String?
    let deliveryMode: String?
    let teacherFirstName: String?
    let teacherLastName: String?
    let studentFirstName: String?
    let studentLastName: String?
    let parentFirstName: String?
    let parentLastName: String?
    let currency: String?

    var teacherName: String { [teacherFirstName, teacherLastName].compactMap { $0 }.joined(separator: " ") }
    var studentName: String { [studentFirstName, studentLastName].compactMap { $0 }.joined(separator: " ") }
    var isOnline: Bool { (deliveryMode ?? "online") == "online" }
    var isPayAfter: Bool { billingMode == "pay_after" }

    /// The classroom opens 15 minutes before and closes 30 minutes after the class.
    var joinWindowOpen: Bool {
        let now = Date()
        return now >= startTime.addingTimeInterval(-15 * 60) && now <= endTime.addingTimeInterval(30 * 60)
    }
}

struct SavedCardSummary: Decodable, Hashable {
    let brand: String?
    let last4: String?
}

struct BookingResponse: Decodable {
    let id: Int
    let status: ClassStatus
    let pricePerLesson: FlexDouble?
    let currency: String?
    let paymentRequired: Bool?
    let savedCard: SavedCardSummary?
}

struct NewBooking: Encodable {
    let teacherId: Int
    let studentId: Int
    let subject: String
    let startTime: Date
    let endTime: Date
    let payment: String       // "card" | "prepay"
    let deliveryMode: String  // "online" | "in_person"
}

struct CancelRequest: Encodable { let reason: String? }

struct CancelResponse: Decodable {
    let id: Int
    let refundDue: Bool?
}

// MARK: - Checkout

struct PaymentProvider: Decodable, Identifiable, Hashable {
    let id: String
    let label: String
}

struct CheckoutDescriptor: Decodable, Hashable {
    let type: String          // "redirect" | "form"
    let url: String?
    let action: String?
    let fields: [String: String]?
}

struct CheckoutRequest: Encodable {
    let classId: Int
    let provider: String
}

struct CheckoutResponse: Decodable {
    let paymentId: Int?
    let amount: FlexDouble?
    let provider: String?
    let checkout: CheckoutDescriptor
}

struct PaymentStatusResponse: Decodable {
    let status: String
    let classStatus: String?
    let amount: FlexDouble?
}

struct PayPalCaptureRequest: Encodable { let orderId: String }

struct StatusResponse: Decodable {
    let status: String
    let error: String?
}

// MARK: - Saved cards

struct PaymentMethod: Decodable, Identifiable, Hashable {
    let id: Int
    let provider: String
    let brand: String?
    let last4: String?
    let expMonth: FlexInt?
    let expYear: FlexInt?
    let isDefault: Bool
    let status: String

    var title: String { "\(brand ?? "Card")\(last4.map { " •••• \($0)" } ?? "")" }
    var expiry: String? {
        guard let m = expMonth?.value, let y = expYear?.value else { return nil }
        return String(format: "%02d/%02d", m, y % 100)
    }
}

struct AddCardRequest: Encodable {
    let provider: String
    let returnPath: String
}

struct AddCardResponse: Decodable {
    let paymentMethodId: Int
    let checkout: CheckoutDescriptor
}

struct OutstandingItem: Decodable, Identifiable, Hashable {
    let paymentId: Int
    let amount: FlexDouble
    let classId: Int
    let subject: String
    let startTime: Date
    let teacherName: String?
    let lastChargeError: String?
    let currency: String?
    var id: Int { paymentId }
}

struct OutstandingResponse: Decodable {
    let items: [OutstandingItem]
    let total: FlexDouble
    let currency: String?
    let totals: [CurrencyTotal]?

    /// "$25.00 + R 150.00" when lessons are owed in more than one currency.
    var totalLabel: String {
        guard let totals, !totals.isEmpty else { return Format.money(total, currency) }
        return totals.map { Format.money($0.total, $0.currency) }.joined(separator: " + ")
    }
}

struct CurrencyTotal: Decodable, Hashable {
    let currency: String
    let total: FlexDouble
}

struct CurrencyOption: Decodable, Identifiable, Hashable {
    let code: String
    let name: String
    var id: String { code }
}

struct TimezoneUpdate: Encodable { let timezone: String }

// MARK: - Onboarding

struct OnboardingSteps: Decodable {
    let profile: Bool
    let children: Bool
    let paymentMethod: Bool?
}

struct OnboardingStatus: Decodable {
    let completed: Bool
    let steps: OnboardingSteps
    let studentCount: FlexInt?
}

struct ParentProfileUpdate: Encodable {
    let firstName: String
    let lastName: String
    let phoneNumber: String
    let address: String
}

// MARK: - Classroom

struct JoinClassInfo: Decodable {
    let id: Int
    let subject: String
    let startTime: Date
    let endTime: Date
    let teacherName: String
    let studentName: String
}

struct JoinResponse: Decodable {
    let url: String
    let token: String
    let room: String
    let role: String
    let displayName: String
    let `class`: JoinClassInfo
    let closesAt: Date?
}

struct JoinWindowError: Decodable {
    let opensAt: Date?
    let closesAt: Date?
}

// MARK: - Teacher

struct Earning: Decodable, Identifiable, Hashable {
    let id: Int
    let classId: Int?
    let grossAmount: FlexDouble?
    let commissionAmount: FlexDouble?
    let netAmount: FlexDouble
    let status: String
    let subject: String?
    let startTime: Date?
    let studentName: String?
    let currency: String?
}

struct Payout: Decodable, Identifiable, Hashable {
    let id: Int
    let amount: FlexDouble
    let method: String?
    let status: String?
    let reference: String?
    let processedAt: Date?
    let createdAt: Date?
    let currency: String?
}

struct ChargeResult: Decodable, Hashable {
    let status: String
    let error: String?
}

struct CompleteResponse: Decodable {
    let id: Int
    let status: ClassStatus
    let earning: Earning?
    let charge: ChargeResult?
    let payout: Payout?
}

struct WalletTotals: Decodable {
    let held: FlexDouble
    let available: FlexDouble
    let inPayout: FlexDouble
    let paidOut: FlexDouble
}

/// Balances in a currency other than the teacher's current one.
struct CurrencyBalance: Decodable, Hashable {
    let currency: String
    let held: FlexDouble
    let available: FlexDouble
    let inPayout: FlexDouble
    let paidOut: FlexDouble
}

struct Wallet: Decodable {
    let currency: String?
    let totals: WalletTotals
    let otherCurrencies: [CurrencyBalance]?
    let earnings: [Earning]
    let payouts: [Payout]
    let payoutMethod: String?
    let hasBankDetails: Bool?
}

enum BankAccountType: String, CaseIterable, Identifiable {
    case cheque, savings, transmission
    var id: String { rawValue }
}

struct PayoutDetails: Decodable {
    let bankCountry: String?
    let swift: String?
    let bankName: String?
    let accountHolder: String?
    let accountNumberMasked: String?
    let branchCode: String?
    let accountType: String?
    let stripeConnected: Bool?
    let stripePayoutsEnabled: Bool?
}

struct PayoutDetailsUpdate: Encodable {
    let bankCountry: String
    let bankName: String
    let accountHolder: String
    let accountNumber: String
    let branchCode: String?
    let swift: String?
    let accountType: String?
}

struct MessageResponse: Decodable {
    let message: String?
}

// MARK: - Availability

struct Slot: Decodable, Hashable, Identifiable {
    let start: Date
    let end: Date
    /// Viewer's local "HH:mm".
    let label: String
    /// Same time in the teacher's zone.
    let teacherLabel: String?
    var id: Date { start }
}

struct TimeWindowLabel: Decodable, Hashable {
    let start: String
    let end: String
}

struct SlotsResponse: Decodable {
    let date: String
    let timezone: String?
    let viewerTimezone: String?
    let durationMinutes: FlexInt?
    let usingDefault: Bool?
    let windows: [TimeWindowLabel]?
    let slots: [Slot]
}

struct WeeklyWindow: Codable, Hashable {
    var weekday: Int
    var start: String
    var end: String
}

struct TimeOff: Decodable, Identifiable, Hashable {
    let id: Int
    let startsAt: Date
    let endsAt: Date
    let reason: String?
}

struct TeacherAvailability: Decodable {
    let timezone: String?
    let usingDefault: Bool
    let windows: [WeeklyWindow]
    let timeOff: [TimeOff]?
}

struct WeeklyAvailabilityUpdate: Encodable { let windows: [WeeklyWindow]; let timezone: String }

struct TimeOffRequest: Encodable {
    let startsAt: Date
    let endsAt: Date
    let reason: String?
}

struct BookedClassClash: Decodable, Hashable {
    let id: Int
    let subject: String?
    let startTime: Date
}

struct ClassesBookedError: Decodable {
    let classes: [BookedClassClash]?
}

// MARK: - Weekly lessons

struct NewSeries: Encodable {
    let teacherId: Int
    let studentId: Int
    let subject: String
    let startTime: Date
    let weeks: Int?
    let deliveryMode: String
}

struct SkippedOccurrence: Decodable, Hashable {
    let date: String
    let reason: String
}

struct SeriesCreated: Decodable {
    let created: FlexInt
    let skipped: [SkippedOccurrence]?
    let savedCard: SavedCardSummary?
}

struct ClassSeries: Decodable, Identifiable, Hashable {
    let id: Int
    let subject: String
    let deliveryMode: String?
    let weekday: Int
    let startTimeLocal: String
    let durationMinutes: FlexInt?
    let startsOn: String?
    let endsOn: String?
    let status: String
    let teacherName: String?
    let studentName: String?
    let nextClassAt: Date?
    let anchorStart: Date?
    let timezone: String?
    let upcomingCount: FlexInt?

    /// "Wednesday" / "03:00" in the viewer's zone (the stored weekday is the teacher's).
    var referenceStart: Date? { nextClassAt ?? anchorStart }
    var dayName: String { referenceStart.map(LocalTime.weekdayName) ?? LocalTime.weekdayNames[weekday % 7] }
    var localStartTime: String { referenceStart.map(LocalTime.time) ?? startTimeLocal }
}

struct SeriesCancelResponse: Decodable { let cancelledClasses: FlexInt }
struct SeriesStatusResponse: Decodable { let id: Int; let status: String }

// MARK: - Notifications

struct AppNotification: Decodable, Identifiable, Hashable {
    let id: Int
    let type: String
    let title: String
    let body: String
    let link: String?
    let createdAt: Date
    var readAt: Date?

    var isUnread: Bool { readAt == nil }
    var icon: String {
        switch type {
        case "class_booked", "series_booked": "calendar.badge.plus"
        case "class_cancelled", "series_cancelled", "series_skipped": "calendar.badge.minus"
        case "series_paused": "pause.circle"
        case "class_completed": "checkmark.seal"
        case "class_reminder": "bell"
        case "charge_failed": "creditcard.trianglebadge.exclamationmark"
        case "payout_paid": "banknote"
        case "teacher_approved": "rosette"
        default: "envelope"
        }
    }
}

struct NotificationPage: Decodable {
    let items: [AppNotification]
    let unread: Int
    let nextBefore: Int?
}

struct UnreadCount: Decodable { let unread: Int }

struct NotificationPreferences: Codable, Equatable {
    var emailEnabled: Bool
    var whatsappEnabled: Bool
    var whatsappNumber: String?
    var remindersEnabled: Bool
    var whatsappAvailable: Bool?
}

struct PreferencesUpdate: Encodable {
    let emailEnabled: Bool
    let whatsappEnabled: Bool
    let whatsappNumber: String
    let remindersEnabled: Bool
}

struct EmailRequest: Encodable { let email: String }

// MARK: - Account deletion

struct DeletionCheck: Decodable {
    let canDelete: Bool
    let reason: String?
}

struct PasswordRequest: Encodable { let password: String }
