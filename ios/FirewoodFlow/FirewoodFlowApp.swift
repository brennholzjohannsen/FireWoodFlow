//
//  FirewoodFlowApp.swift
//  FirewoodFlow
//
//  Created by Torsten Johannsen on 15.09.25.
//

import SwiftUI
import SwiftData

@main
struct FirewoodFlowApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(\.locale, .init(identifier: "de_DE"))
        }
        .modelContainer(for: [Produkt.self, Kategorie.self, Kunde.self, BestellungPosition.self, Bestellung.self]) { ergebnis in
            if ProcessInfo.processInfo.arguments.contains("--demo-daten"),
               let container = try? ergebnis.get() {
                DemoDaten.laden(in: container)
            }
        }
    }
}
