//
//  DemoDaten.swift
//  FirewoodFlow
//
//  Demo-Bestand für Design-Checks und Screenshots: Start mit
//  `--demo-daten` (z. B. über Xcode-Scheme-Argument). Macht nichts kaputt:
//  Wird nur eingefügt, wenn die App leer ist.
//

import SwiftData
import Foundation

enum DemoDaten {
    @MainActor
    static func laden(in container: ModelContainer) {
        let context = container.mainContext
        // Nur seeden, wenn noch keine Produkte existieren
        let vorhanden = (try? context.fetch(FetchDescriptor<Produkt>())) ?? []
        guard vorhanden.isEmpty else { return }

        let kalender = Calendar.current

        let buche = Kategorie(name: "Buche")
        let eiche = Kategorie(name: "Eiche")
        context.insert(buche)
        context.insert(eiche)

        context.insert(Produkt(name: "2025_Buche", bestandFM: 8.0, kategorie: buche))
        context.insert(Produkt(name: "2024_Eiche", bestandFM: 6.5, kategorie: eiche))
        context.insert(Produkt(name: "2023_Kirschbaum", bestandFM: 1.5, kategorie: eiche))

        let andrea = Kunde(name: "Andrea Köhler", strasse: "Lindenweg 4", plz: "76646", ort: "Bruchsal", telefon: "0171 2345678", email: "andrea@example.de")
        let schmidt = Kunde(name: "Familie Schmidt", strasse: "Ahornstraße 12", plz: "76646", ort: "Bruchsal", telefon: "0172 8765432", email: "schmidt@example.de")
        context.insert(andrea)
        context.insert(schmidt)

        func bestellung(datum: Date, kunde: Kunde, srm: Double, kategorie: Kategorie, lieferzeit: Date? = nil) {
            let pos = BestellungPosition(kategorie: kategorie, mengeInSRM: srm)
            let order = Bestellung(datum: datum, kunde: kunde, notizen: "", lieferzeit: lieferzeit, positionen: [pos])
            context.insert(order)
        }

        // Vergangenheit: Verkauf über 3 Monate
        bestellung(datum: kalender.date(byAdding: .month, value: -3, to: .now)!,
                   kunde: andrea, srm: 2.0, kategorie: buche)
        bestellung(datum: kalender.date(byAdding: .month, value: -2, to: .now)!,
                   kunde: schmidt, srm: 0.5, kategorie: eiche)
        bestellung(datum: .now,
                   kunde: andrea, srm: 1.5, kategorie: buche)

        // Zukunft: offene Lieferungen
        bestellung(datum: .now, kunde: andrea, srm: 3.0, kategorie: buche,
                   lieferzeit: kalender.date(byAdding: .day, value: 4, to: .now)!)
        bestellung(datum: .now, kunde: schmidt, srm: 2.0, kategorie: eiche,
                   lieferzeit: kalender.date(byAdding: .day, value: 9, to: .now)!)

        try? context.save()
    }
}
