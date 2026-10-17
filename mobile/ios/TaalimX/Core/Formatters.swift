import Foundation

enum Format {
    /// Formats an amount in its own currency with the device locale ("$25.00", "E£400.00", "R 150,00").
    static func money(_ amount: Double?, _ currency: String?) -> String {
        guard let amount else { return "—" }
        let code = (currency.flatMap { $0.isEmpty ? nil : $0 } ?? "USD").uppercased()
        return amount.formatted(.currency(code: code))
    }

    static func money(_ amount: FlexDouble?, _ currency: String?) -> String { money(amount?.value, currency) }

    // Times are shown in the device's timezone.
    static func dateTime(_ date: Date) -> String { LocalTime.dateTime(date) }

    static func time(_ date: Date) -> String { LocalTime.time(date) }

    static func day(_ date: Date) -> String {
        date.formatted(Date.FormatStyle(date: .abbreviated, time: .omitted))
    }
}
