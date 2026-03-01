import AppKit
import SwiftUI
import Combine

final class SidebarGhosttyTheme: ObservableObject {
    @Published private(set) var isActive = UserDefaults.standard.object(forKey: "sidebarUseGhosttyTheme") == nil || UserDefaults.standard.bool(forKey: "sidebarUseGhosttyTheme")
    @Published private(set) var backgroundColor: NSColor = .windowBackgroundColor
    /// Sidebar background: slightly darker (dark themes) or lighter (light themes)
    /// variant of the terminal background for subtle contrast against the main area.
    @Published private(set) var sidebarBackgroundColor: NSColor = .windowBackgroundColor
    @Published private(set) var foregroundColor: NSColor = .white
    @Published private(set) var accentColor: NSColor = .controlAccentColor
    @Published private(set) var activeTabForeground: NSColor = .white
    @Published private(set) var secondaryTextColor: NSColor = .secondaryLabelColor

    private var cancellables = Set<AnyCancellable>()
    private var defaultsObservation: NSKeyValueObservation?

    init() {
        defaultsObservation = UserDefaults.standard.observe(\.sidebarUseGhosttyTheme, options: [.new]) { [weak self] defaults, change in
            DispatchQueue.main.async {
                // Default to true when user has never explicitly set the preference
                let explicitlySet = defaults.object(forKey: "sidebarUseGhosttyTheme") != nil
                self?.isActive = explicitlySet ? (change.newValue ?? true) : true
                self?.refresh()
            }
        }

        NotificationCenter.default.publisher(for: .ghosttyConfigDidReload)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.refresh() }
            .store(in: &cancellables)

        NotificationCenter.default.publisher(for: .ghosttyDefaultBackgroundDidChange)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.refresh() }
            .store(in: &cancellables)

        refresh()
    }

    func refresh() {
        guard isActive else { return }

        let config = GhosttyConfig.load()
        let bg = GhosttyApp.shared.defaultBackgroundColor
        let fg = config.foregroundColor

        // Pick accent from selectionBackground; fall back to cursorColor
        var accent = config.selectionBackground
        // If accent is too close to background, try cursorColor
        if abs(accent.luminance - bg.luminance) < 0.15 {
            accent = config.cursorColor
        }
        // If still too close, brighten/darken based on background lightness
        if abs(accent.luminance - bg.luminance) < 0.1 {
            accent = bg.isLightColor
                ? bg.darken(by: 0.3)
                : NSColor(calibratedHue: 0.58, saturation: 0.6, brightness: 0.85, alpha: 1.0)
        }

        // Active tab foreground: ensure readable text on accent
        let tabFg: NSColor = accent.isLightColor ? .black : .white

        let sidebarBg = bg

        backgroundColor = bg
        sidebarBackgroundColor = sidebarBg
        foregroundColor = fg
        accentColor = accent
        activeTabForeground = tabFg
        secondaryTextColor = fg.withAlphaComponent(0.6)
    }
}

private extension UserDefaults {
    @objc dynamic var sidebarUseGhosttyTheme: Bool {
        bool(forKey: "sidebarUseGhosttyTheme")
    }
}
