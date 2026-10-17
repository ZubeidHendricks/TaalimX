import Foundation

/// Build-time configuration, injected into Info.plist from project.yml build settings.
enum Config {
    static let apiURL: URL = url(forKey: "TaalimXAPIURL", fallback: "http://localhost:4000")

    /// The web frontend origin. Payment providers redirect back to paths on this host;
    /// the in-app web view intercepts those paths (on any host) to finish the flow.
    static let webURL: URL = url(forKey: "TaalimXWebURL", fallback: "http://localhost:3001")

    private static func url(forKey key: String, fallback: String) -> URL {
        let raw = (Bundle.main.object(forInfoDictionaryKey: key) as? String)?
            .trimmingCharacters(in: .whitespaces)
        return URL(string: (raw?.isEmpty == false ? raw : nil) ?? fallback)!
    }
}
