import SwiftUI
import WebKit

/// SwiftUI view that wraps the FileExplorerPanel's WKWebView.
struct FileExplorerPanelView: View {
    @ObservedObject var panel: FileExplorerPanel

    var body: some View {
        VStack(spacing: 0) {
            FileExplorerWebViewRepresentable(webView: panel.webView)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// NSViewRepresentable wrapper that embeds the file explorer WKWebView.
private struct FileExplorerWebViewRepresentable: NSViewRepresentable {
    let webView: WKWebView

    func makeNSView(context: Context) -> NSView {
        let container = NSView()
        container.autoresizesSubviews = true
        webView.translatesAutoresizingMaskIntoConstraints = false

        // Remove from previous parent if needed (view reuse across SwiftUI updates)
        if webView.superview != nil {
            webView.removeFromSuperview()
        }

        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
        return container
    }

    func updateNSView(_ nsView: NSView, context: Context) {
        // Re-attach if the web view was removed during a layout cycle
        if webView.superview !== nsView {
            webView.removeFromSuperview()
            nsView.addSubview(webView)
            webView.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                webView.leadingAnchor.constraint(equalTo: nsView.leadingAnchor),
                webView.trailingAnchor.constraint(equalTo: nsView.trailingAnchor),
                webView.topAnchor.constraint(equalTo: nsView.topAnchor),
                webView.bottomAnchor.constraint(equalTo: nsView.bottomAnchor),
            ])
        }
    }
}
