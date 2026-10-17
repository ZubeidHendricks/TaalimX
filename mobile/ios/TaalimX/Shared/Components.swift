import SwiftUI

/// Generic async loading state for screens.
enum Loadable<Value> {
    case idle
    case loading
    case loaded(Value)
    case failed(String)

    var value: Value? {
        if case .loaded(let v) = self { return v }
        return nil
    }
}

struct LoadingView: View {
    var label = "Loading…"
    var body: some View {
        ProgressView(label)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct ErrorStateView: View {
    let message: String
    var retry: (() -> Void)?

    var body: some View {
        ContentUnavailableView {
            Label("Something went wrong", systemImage: "exclamationmark.triangle")
        } description: {
            Text(message)
        } actions: {
            if let retry {
                Button("Try again", action: retry).buttonStyle(.borderedProminent)
            }
        }
    }
}

/// Inline error/success message shown above forms.
struct Banner: View {
    enum Kind { case error, success, info }
    let text: String
    var kind: Kind = .error

    var body: some View {
        Label(text, systemImage: icon)
            .font(.callout)
            .foregroundStyle(foreground)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(foreground.opacity(0.10), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(foreground.opacity(0.25), lineWidth: 0.5))
            .accessibilityElement(children: .combine)
    }

    private var icon: String {
        switch kind {
        case .error: "exclamationmark.circle.fill"
        case .success: "checkmark.circle.fill"
        case .info: "info.circle.fill"
        }
    }

    private var foreground: Color {
        switch kind {
        case .error: Theme.destructive
        case .success: Theme.success
        case .info: Theme.primary
        }
    }
}

struct StatusBadge: View {
    let text: String
    let color: Color

    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .foregroundStyle(color)
            .background(color.opacity(0.14), in: Capsule())
            .accessibilityLabel("Status: \(text)")
    }

    static func forClass(_ item: ClassItem) -> StatusBadge {
        switch item.status {
        case .scheduled: StatusBadge(text: "Awaiting payment", color: Theme.warning)
        case .confirmed:
            item.endTime < Date()
                ? StatusBadge(text: "Awaiting completion", color: Theme.accent)
                : StatusBadge(text: item.isPayAfter ? "Booked · card on file" : "Paid · upcoming", color: Theme.primary)
        case .completed: StatusBadge(text: "Completed", color: Theme.success)
        case .cancelled: StatusBadge(text: "Cancelled", color: .gray)
        }
    }
}

/// A labelled money figure for summary tiles.
struct StatTile: View {
    let title: String
    let value: String
    var caption: String?
    var tint: Color = Theme.primary

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.title3.weight(.semibold)).foregroundStyle(tint).minimumScaleFactor(0.7).lineLimit(1)
            if let caption { Text(caption).font(.caption2).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
        .accessibilityElement(children: .combine)
    }
}

extension View {
    /// Primary full-width button style used across forms.
    func primaryButton() -> some View {
        self.frame(maxWidth: .infinity).padding(.vertical, 4)
    }
}
