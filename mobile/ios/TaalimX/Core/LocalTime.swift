import Foundation

/// Times are shown in the device's timezone, so a parent in Sydney and a teacher in Cairo
/// each see a lesson at their own local time. The API sends UTC instants.
enum LocalTime {
    static var zone: TimeZone { .autoupdatingCurrent }
    /// "AEDT", "GMT+2" — shown next to times the user picks.
    static var zoneAbbreviation: String { abbreviation(for: zone) }
    static let weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    /// Monday-first order for editors (values are 0 = Sunday … 6 = Saturday).
    static let mondayFirst = [1, 2, 3, 4, 5, 6, 0]

    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        c.locale = .autoupdatingCurrent
        return c
    }

    private static func formatter(_ template: String, fixed: Bool = false) -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = .autoupdatingCurrent
        if fixed {
            f.locale = Locale(identifier: "en_US_POSIX")
            f.dateFormat = template
        } else {
            f.locale = .autoupdatingCurrent
            f.setLocalizedDateFormatFromTemplate(template)
        }
        return f
    }

    private static let dayKey = formatter("yyyy-MM-dd", fixed: true)
    private static let timeF = formatter("HH:mm", fixed: true)
    private static let dateTimeF = formatter("EEE d MMM HH:mm")
    private static let weekdayShortF = formatter("EEE")
    private static let dayNumberF = formatter("d")
    private static let monthF = formatter("MMM")
    private static let longDayF = formatter("EEEE d MMMM")

    /// "2026-10-19" for the local calendar day containing `date`.
    static func dayString(_ date: Date) -> String { dayKey.string(from: date) }
    static func time(_ date: Date) -> String { timeF.string(from: date) }
    static func dateTime(_ date: Date) -> String { dateTimeF.string(from: date) }
    static func weekdayShort(_ date: Date) -> String { weekdayShortF.string(from: date) }
    static func dayNumber(_ date: Date) -> String { dayNumberF.string(from: date) }
    static func month(_ date: Date) -> String { monthF.string(from: date) }
    static func longDay(_ date: Date) -> String { longDayF.string(from: date) }
    static func weekdayName(_ date: Date) -> String { weekdayNames[calendar.component(.weekday, from: date) - 1] }

    static func abbreviation(for zone: TimeZone, at date: Date = Date()) -> String {
        zone.abbreviation(for: date) ?? zone.identifier
    }

    /// "Cairo (GMT+3)" style label for an IANA identifier.
    static func zoneLabel(_ identifier: String) -> String {
        guard let tz = TimeZone(identifier: identifier) else { return identifier }
        let city = identifier.split(separator: "/").last.map { $0.replacingOccurrences(of: "_", with: " ") } ?? identifier
        return "\(city) (\(abbreviation(for: tz)))"
    }

    /// The next `count` local calendar days starting today (noon, to stay clear of midnight edges).
    static func upcomingDays(_ count: Int) -> [Date] {
        let cal = calendar
        let today = cal.startOfDay(for: Date())
        return (0..<count).compactMap { cal.date(byAdding: .day, value: $0, to: today) }
            .compactMap { cal.date(bySettingHour: 12, minute: 0, second: 0, of: $0) }
    }

    /// "HH:mm" → minutes since midnight.
    static func minutes(_ hhmm: String) -> Int {
        let parts = hhmm.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return 0 }
        return parts[0] * 60 + parts[1]
    }

    static func hhmm(_ minutes: Int) -> String { String(format: "%02d:%02d", minutes / 60, minutes % 60) }

    /// A Date on a fixed reference day whose local wall time is `minutes` (for hour/minute pickers).
    static func referenceDate(minutes: Int) -> Date {
        let cal = calendar
        let base = cal.date(from: DateComponents(year: 2026, month: 1, day: 5))!
        return cal.date(byAdding: .minute, value: min(minutes, 23 * 60 + 59), to: base)!
    }

    static func minutes(of date: Date) -> Int {
        let c = calendar.dateComponents([.hour, .minute], from: date)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }

    /// Morning / Afternoon / Evening bucket for a "HH:mm" slot label.
    static func partOfDay(_ label: String) -> String {
        let h = minutes(label) / 60
        return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening"
    }
}
