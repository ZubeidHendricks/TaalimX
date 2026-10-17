import SwiftUI
import UIKit

/// Brand palette shared with the web: warm paper, ink green, a little saffron gold.
enum Theme {
    static let primary = Color(light: rgb(0.008, 0.392, 0.283), dark: rgb(0.348, 0.753, 0.618))
    /// Saffron gold — use sparingly (highlights, ratings, "awaiting" states).
    static let accent = Color(light: rgb(0.860, 0.596, 0.140), dark: rgb(0.910, 0.680, 0.290))
    static let background = Color(uiColor: backgroundUI)
    static let card = Color(uiColor: cardUI)
    static let ink = Color(light: rgb(0.112, 0.100, 0.088), dark: rgb(0.955, 0.940, 0.915))
    static let border = Color(uiColor: borderUI)
    static let success = Color(light: rgb(0.144, 0.496, 0.332), dark: rgb(0.400, 0.760, 0.580))
    static let warning = Color(light: rgb(0.720, 0.470, 0.060), dark: rgb(0.930, 0.700, 0.330))
    static let destructive = Color(light: rgb(0.792, 0.210, 0.168), dark: rgb(0.940, 0.450, 0.400))

    static let cardRadius: CGFloat = 16

    static let backgroundUI = UIColor.dynamic(light: rgb(0.980, 0.973, 0.960), dark: rgb(0.088, 0.080, 0.072))
    static let cardUI = UIColor.dynamic(light: rgb(1.000, 0.998, 0.993), dark: rgb(0.130, 0.120, 0.110))
    static let borderUI = UIColor.dynamic(light: rgb(0.896, 0.875, 0.844), dark: rgb(0.216, 0.200, 0.184))

    private static func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> UIColor {
        UIColor(red: r, green: g, blue: b, alpha: 1)
    }

    /// Paper backgrounds behind lists and forms, serif navigation titles. Call once at launch.
    static func applyAppearance() {
        let ink = UIColor.dynamic(light: rgb(0.112, 0.100, 0.088), dark: rgb(0.955, 0.940, 0.915))
        let nav = UINavigationBarAppearance()
        nav.configureWithDefaultBackground()
        nav.largeTitleTextAttributes = [.font: serif(.largeTitle, weight: .semibold), .foregroundColor: ink]
        nav.titleTextAttributes = [.font: serif(.headline, weight: .semibold), .foregroundColor: ink]
        let scrollEdge = UINavigationBarAppearance()
        scrollEdge.configureWithTransparentBackground()
        scrollEdge.largeTitleTextAttributes = nav.largeTitleTextAttributes
        scrollEdge.titleTextAttributes = nav.titleTextAttributes
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().compactAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = scrollEdge

        // SwiftUI List/Form are collection views; give them the paper background
        UICollectionView.appearance().backgroundColor = backgroundUI
        UITableView.appearance().backgroundColor = backgroundUI
    }

    private static func serif(_ style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
        let base = UIFont.preferredFont(forTextStyle: style)
        let weighted = base.fontDescriptor.addingAttributes([.traits: [UIFontDescriptor.TraitKey.weight: weight]])
        let descriptor = weighted.withDesign(.serif) ?? weighted
        return UIFont(descriptor: descriptor, size: base.pointSize)
    }
}

extension UIColor {
    static func dynamic(light: UIColor, dark: UIColor) -> UIColor {
        UIColor { $0.userInterfaceStyle == .dark ? dark : light }
    }
}

extension Color {
    init(light: UIColor, dark: UIColor) {
        self.init(uiColor: .dynamic(light: light, dark: dark))
    }
}

extension View {
    /// 16pt card with a hairline border instead of a heavy shadow.
    func card(padding: CGFloat = 12) -> some View {
        self.padding(padding)
            .background(Theme.card, in: RoundedRectangle(cornerRadius: Theme.cardRadius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.cardRadius, style: .continuous).strokeBorder(Theme.border, lineWidth: 0.5))
    }

    /// Serif display type for large titles.
    func displayTitle(_ style: Font.TextStyle = .largeTitle) -> some View {
        self.font(.system(style, design: .serif).weight(.semibold))
    }
}
