//
//  ContentView.swift
//  FirewoodFlow
//
//  Created by Torsten Johannsen on 15.09.25.
//

import SwiftUI

struct ContentView: View {
    var body: some View {
        TabView {
            DashboardView()
                .tabItem {
                    Label("Übersicht", systemImage: "rectangle.grid.2x2")
                }

            ProduktView()
                .tabItem {
                    Label("Produkt", systemImage: "shippingbox")
                }

            BerichteView()
                .tabItem {
                    Label("Berichte", systemImage: "chart.bar")
                }

            BestellungenView()
                .tabItem {
                    Label("Bestellungen", systemImage: "cart")
                }

            EinstellungenView()
                .tabItem {
                    Label("Einstellungen", systemImage: "gearshape")
                }
        }
    }
}

#Preview {
    ContentView()
}
