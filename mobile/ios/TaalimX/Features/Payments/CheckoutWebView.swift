import SwiftUI
import WebKit

/// How a hosted payment page finished.
enum CheckoutOutcome: Equatable {
    /// The provider sent the user back to one of our return paths.
    case returned(path: String, query: [String: String])
    /// The user closed the sheet.
    case dismissed
}

/// Paths the providers redirect back to (see docs/api-contract.md). Matched on any host,
/// because the providers redirect to the web frontend's origin.
enum CheckoutReturnPath {
    static let success = "/parent/payment-success"
    static let cancelled = "/parent/payment-cancelled"
    static let paymentMethods = "/parent/payment-methods"
    static let onboarding = "/parent/onboarding"
    static let all = [success, cancelled, paymentMethods, onboarding]
}

/// Sheet hosting a provider's checkout (PayFast / Stripe / PayPal) in a WKWebView.
struct CheckoutSheet: View {
    let descriptor: CheckoutDescriptor
    let title: String
    let onFinish: (CheckoutOutcome) -> Void

    @State private var isLoading = true

    var body: some View {
        NavigationStack {
            CheckoutWebView(descriptor: descriptor, isLoading: $isLoading, onReturn: onFinish)
                .overlay { if isLoading { ProgressView("Opening secure payment…") } }
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Close") { onFinish(.dismissed) }
                    }
                    ToolbarItem(placement: .principal) {
                        Label("Secure payment", systemImage: "lock.fill")
                            .labelStyle(.titleAndIcon)
                            .font(.footnote.weight(.semibold))
                    }
                }
        }
        .interactiveDismissDisabled()
    }
}

struct CheckoutWebView: UIViewRepresentable {
    let descriptor: CheckoutDescriptor
    @Binding var isLoading: Bool
    let onReturn: (CheckoutOutcome) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true

        switch descriptor.type {
        case "form":
            if let action = descriptor.action {
                webView.loadHTMLString(Self.autoSubmitForm(action: action, fields: descriptor.fields ?? [:]), baseURL: nil)
            }
        default:
            if let raw = descriptor.url, let url = URL(string: raw) {
                webView.load(URLRequest(url: url))
            }
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    /// PayFast requires a browser POST of signed fields; this page submits itself immediately.
    static func autoSubmitForm(action: String, fields: [String: String]) -> String {
        let inputs = fields.sorted { $0.key < $1.key }.map {
            "<input type=\"hidden\" name=\"\(escape($0.key))\" value=\"\(escape($0.value))\">"
        }.joined(separator: "\n")
        return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
        <body style="font-family:-apple-system;text-align:center;padding-top:40%;color:#555">
        <p>Redirecting to secure payment…</p>
        <form id="pay" method="POST" action="\(escape(action))">\(inputs)</form>
        <script>document.getElementById('pay').submit();</script>
        </body></html>
        """
    }

    private static func escape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let parent: CheckoutWebView
        private var finished = false

        init(_ parent: CheckoutWebView) { self.parent = parent }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url,
                  let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                  ["http", "https"].contains(url.scheme ?? ""),
                  CheckoutReturnPath.all.contains(components.path) else {
                decisionHandler(.allow)
                return
            }
            decisionHandler(.cancel)
            guard !finished else { return }
            finished = true
            let query = Dictionary(
                (components.queryItems ?? []).map { ($0.name, $0.value ?? "") },
                uniquingKeysWith: { first, _ in first }
            )
            parent.onReturn(.returned(path: components.path, query: query))
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            parent.isLoading = false
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            parent.isLoading = false
        }
    }
}
