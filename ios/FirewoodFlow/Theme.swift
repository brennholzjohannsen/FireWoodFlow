//
//  Theme.swift
//  FirewoodFlow
//
//  Apple-Design-Restyle (Mockup vom 07.12.26): warmes Beige, Holz-Akzent,
//  weiße Karten mit 16pt-Radius, Uppercase-Sektionstitel, Glass-Tab-Bar
//  liefert iOS durch den Scroll-Edge-Effekt von selbst.
//

import SwiftUI
import UIKit

extension Color {
    /// Farbwert je Light/Dark-Mode.
    init(light: UIColor, dark: UIColor) {
        self.init(uiColor: UIColor { trait in
            trait.userInterfaceStyle == .dark ? dark : light
        })
    }

    // MARK: FirewoodFlow-Palette

    /// Warmes Beige als Screen-Hintergrund (light) / warmes Anthrazit (dark).
    static let ffBackground = Color(
        light: UIColor(red: 0.957, green: 0.949, blue: 0.937, alpha: 1),   // #F4F2EF
        dark: UIColor(red: 0.106, green: 0.102, blue: 0.094, alpha: 1)     // #1B1A18
    )

    /// Kartenfläche: Weiß (light) / erhoben warmes Grau (dark).
    static let ffCard = Color(
        light: .white,
        dark: UIColor(red: 0.173, green: 0.165, blue: 0.153, alpha: 1)     // #2C2A27
    )

    /// Holz-Akzent (Tint, Charts, Chips).
    static let ffAccent = Color(
        light: UIColor(red: 0.545, green: 0.369, blue: 0.204, alpha: 1),   // #8B5E34
        dark: UIColor(red: 0.827, green: 0.659, blue: 0.471, alpha: 1)     // #D3A878
    )

    /// Weiche Akzentfläche (Chip-/Balken-Hintergrund).
    static var ffAccentSoft: Color { Color.ffAccent.opacity(0.14) }

    /// Statusgrün (Text) — „Heute“/„Bestätigt“.
    static let ffGreen = Color(red: 0.141, green: 0.541, blue: 0.239)      // #248A3D

    /// Statusbernstein (Text) — „Morgen“/„Neu“.
    static let ffAmber = Color(red: 0.698, green: 0.314, blue: 0.0)         // #B25000

    /// Weiche Warnfläche (Banner-Hintergrund).
    static let ffAmberBg = Color(red: 1.0, green: 0.624, blue: 0.039).opacity(0.14)
}

// MARK: - Karten-Stil

private struct FFCardStyle: ViewModifier {
    var padding: CGFloat

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(Color.ffCard, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .shadow(color: .black.opacity(0.05), radius: 2, y: 1)
    }
}

extension View {
    /// Weiße Karte mit 16pt-Radius und dezentem Schatten (Mockup-Stil).
    func ffCardStyle(padding: CGFloat = 16) -> some View {
        modifier(FFCardStyle(padding: padding))
    }

    /// Beiger Screen-Hintergrund für List/Form (iOS 16+).
    func ffScreenBackground() -> some View {
        scrollContentBackground(.hidden)
            .background(Color.ffBackground)
    }
}

extension FormatStyle where Self == Date.FormatStyle {
    /// Deutsche Datumsformate — die App ist durchgängig deutsch beschriftet,
    /// unabhängig von der Geräte-Sprache.
    static var ffDe: Date.FormatStyle {
        .init(locale: Locale(identifier: "de_DE"))
    }
}

extension Date {
    /// „Fr., 11. Dez.“ — Wochentag mit Punkt+Komma (ICU liefert „Fr“ ohne Punkt,
    /// FormatStyle setzt kein Komma).
    var ffWochentagKomma: String {
        let wt = formatted(.ffDe.weekday(.abbreviated))
        let wtMitPunkt = wt.hasSuffix(".") ? wt : wt + "."
        return "\(wtMitPunkt), \(formatted(.ffDe.day().month(.abbreviated)))"
    }
}

/// Uppercase-Sektionstitel wie im Mockup („NÄCHSTE LIEFERUNGEN“).
struct FFSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.caption)
            .fontWeight(.semibold)
            .kerning(0.6)
            .foregroundStyle(.secondary)
            .padding(.horizontal, 4)
    }
}
