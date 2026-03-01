import AppKit
import Bonsplit
import Combine
import Foundation
import WebKit

/// A panel that displays a file tree in a WKWebView, communicating via the
/// webkit message handler bridge.
@MainActor
final class FileExplorerPanel: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    let id = UUID()

    /// The web view rendering the file tree.
    let webView: CmuxWebView

    @Published private(set) var rootDirectory: String = ""
    @Published var selectedFilePath: String?
    @Published private(set) var focusFlashToken: Int = 0

    private let directoryMonitor = FileExplorerDirectoryMonitor()
    private static let sharedProcessPool = WKProcessPool()
    private var isPageLoaded = false
    private var pendingTheme: [String: String]?
    private var pendingRootDirectory: String?

    /// Callback invoked when the user requests to open a file in $EDITOR.
    /// The parent (ContentView / Workspace) wires this to the focused terminal.
    var onOpenFile: ((String) -> Void)?

    /// Callback invoked when the user requests to cd into a directory.
    var onOpenInTerminal: ((String) -> Void)?

    override init() {
        let config = WKWebViewConfiguration()
        config.processPool = Self.sharedProcessPool
        config.websiteDataStore = .nonPersistent()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let webView = CmuxWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = false
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }
        self.webView = webView

        super.init()

        webView.navigationDelegate = self
        config.userContentController.add(self, name: "fileExplorer")
        loadBundledApp()
        setupDirectoryMonitor()
    }

    // MARK: - WKNavigationDelegate

    nonisolated func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            #if DEBUG
            dlog("fileExplorer.didFinish pendingTheme=\(pendingTheme != nil) pendingRoot=\(pendingRootDirectory ?? "nil")")
            #endif
            isPageLoaded = true
            // Flush anything that was queued before the page was ready
            if let theme = pendingTheme {
                pendingTheme = nil
                setTheme(colors: theme)
            }
            if let dir = pendingRootDirectory {
                pendingRootDirectory = nil
                setRootDirectory(dir)
            }
        }
    }

    // MARK: - Loading

    private func loadBundledApp() {
        guard let htmlURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "file-explorer") else {
            #if DEBUG
            dlog("fileExplorer.loadBundledApp: index.html not found in bundle")
            #endif
            return
        }
        let dirURL = htmlURL.deletingLastPathComponent()
        webView.loadFileURL(htmlURL, allowingReadAccessTo: dirURL)
    }

    // MARK: - Directory Management

    func setRootDirectory(_ path: String) {
        guard !path.isEmpty else { return }
        let normalized = (path as NSString).standardizingPath
        rootDirectory = normalized
        guard isPageLoaded else {
            pendingRootDirectory = normalized
            directoryMonitor.startWatching(path: normalized)
            return
        }
        loadDirectoryContents(normalized, isRoot: true)
        directoryMonitor.startWatching(path: normalized)
    }

    private func setupDirectoryMonitor() {
        directoryMonitor.onDirectoryChanged = { [weak self] changedPath in
            guard let self else { return }
            // Reload the root when any change is detected
            self.loadDirectoryContents(self.rootDirectory, isRoot: false)
            // Also reload any expanded subdirectories
            // The web app will request children lazily as needed
        }
    }

    private func loadDirectoryContents(_ dirPath: String, isRoot: Bool) {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let entries = Self.readDirectory(dirPath)
            DispatchQueue.main.async {
                guard let self else { return }
                let action = isRoot ? "setRootDirectory" : "updateDirectory"
                self.sendToWebView(action: action, path: dirPath, entries: entries)
            }
        }
    }

    private static func readDirectory(_ path: String) -> [[String: Any]] {
        let fm = FileManager.default
        guard let contents = try? fm.contentsOfDirectory(atPath: path) else { return [] }

        return contents.compactMap { name -> [String: Any]? in
            // Skip hidden system files, but allow user dotfiles
            if name == ".DS_Store" || name == ".Trash" { return nil }

            let fullPath = (path as NSString).appendingPathComponent(name)
            var isDir: ObjCBool = false
            guard fm.fileExists(atPath: fullPath, isDirectory: &isDir) else { return nil }

            return [
                "name": name,
                "isDir": isDir.boolValue,
            ]
        }
    }

    // MARK: - Swift → JS Communication

    private func sendToWebView(action: String, path: String, entries: [[String: Any]]) {
        guard let entriesData = try? JSONSerialization.data(withJSONObject: entries),
              let entriesJSON = String(data: entriesData, encoding: .utf8) else { return }

        let escapedPath = path.replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")

        let js = "window.fileExplorer.handleMessage({action:'\(action)',path:'\(escapedPath)',entries:\(entriesJSON)})"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func setTheme(colors: [String: String]) {
        #if DEBUG
        dlog("fileExplorer.setTheme isPageLoaded=\(isPageLoaded) bg=\(colors["bg"] ?? "nil")")
        #endif
        guard isPageLoaded else {
            pendingTheme = colors
            return
        }
        guard let data = try? JSONSerialization.data(withJSONObject: colors),
              let json = String(data: data, encoding: .utf8) else { return }
        let js = "window.fileExplorer.handleMessage({action:'setTheme',colors:\(json)})"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func revealInTree(path: String) {
        let escaped = path.replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        let js = "window.fileExplorer.handleMessage({action:'setSelection',path:'\(escaped)'})"
        webView.evaluateJavaScript(js, completionHandler: nil)
        selectedFilePath = path
    }

    // MARK: - WKScriptMessageHandler

    nonisolated func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        Task { @MainActor in
            handleScriptMessage(message)
        }
    }

    private func handleScriptMessage(_ message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String,
              let payload = body["payload"] as? [String: Any] else { return }

        switch action {
        case "openFile":
            if let path = payload["path"] as? String {
                #if DEBUG
                dlog("fileExplorer.openFile path=\(path)")
                #endif
                onOpenFile?(path)
            }

        case "openInTerminal":
            if let path = payload["path"] as? String {
                #if DEBUG
                dlog("fileExplorer.openInTerminal path=\(path)")
                #endif
                onOpenInTerminal?(path)
            }

        case "revealInFinder":
            if let path = payload["path"] as? String {
                let url = URL(fileURLWithPath: path)
                NSWorkspace.shared.activateFileViewerSelecting([url])
            }

        case "copyPath":
            if let path = payload["path"] as? String {
                let pasteboard = NSPasteboard.general
                pasteboard.clearContents()
                pasteboard.setString(path, forType: .string)
            }

        case "requestChildren":
            if let path = payload["path"] as? String {
                loadDirectoryContents(path, isRoot: false)
            }

        case "rename":
            if let oldPath = payload["oldPath"] as? String,
               let newPath = payload["newPath"] as? String {
                performRename(oldPath: oldPath, newPath: newPath)
            }

        case "delete":
            if let path = payload["path"] as? String {
                performDelete(path: path)
            }

        case "createFile":
            if let dirPath = payload["path"] as? String {
                performCreateFile(inDirectory: dirPath)
            }

        case "createDirectory":
            if let dirPath = payload["path"] as? String {
                performCreateDirectory(inDirectory: dirPath)
            }

        default:
            #if DEBUG
            dlog("fileExplorer.unknownAction action=\(action)")
            #endif
            break
        }
    }

    // MARK: - File Operations

    private func performRename(oldPath: String, newPath: String) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try FileManager.default.moveItem(atPath: oldPath, toPath: newPath)
            } catch {
                #if DEBUG
                DispatchQueue.main.async {
                    dlog("fileExplorer.rename.error: \(error.localizedDescription)")
                }
                #endif
            }
        }
    }

    private func performDelete(path: String) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try FileManager.default.trashItem(at: URL(fileURLWithPath: path), resultingItemURL: nil)
            } catch {
                #if DEBUG
                DispatchQueue.main.async {
                    dlog("fileExplorer.delete.error: \(error.localizedDescription)")
                }
                #endif
            }
        }
    }

    private func performCreateFile(inDirectory dirPath: String) {
        let newPath = (dirPath as NSString).appendingPathComponent("untitled")
        DispatchQueue.global(qos: .userInitiated).async {
            FileManager.default.createFile(atPath: newPath, contents: nil, attributes: nil)
        }
    }

    private func performCreateDirectory(inDirectory dirPath: String) {
        let newPath = (dirPath as NSString).appendingPathComponent("untitled-folder")
        DispatchQueue.global(qos: .userInitiated).async {
            try? FileManager.default.createDirectory(atPath: newPath, withIntermediateDirectories: false, attributes: nil)
        }
    }

    // MARK: - Cleanup

    func close() {
        directoryMonitor.stopWatching()
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "fileExplorer")
        webView.stopLoading()
    }

    func triggerFlash() {
        focusFlashToken += 1
    }
}
