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
        }
        .modelContainer(for: [Produkt.self, Kategorie.self, Kunde.self, BestellungPosition.self, Bestellung.self])
    }
}
