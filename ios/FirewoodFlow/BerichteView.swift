//
//  BerichteView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI
import SwiftData
import Charts

struct BerichteView: View {
    var body: some View {
        NavigationStack {
            List {
                Section("Auswertungen") {
                    NavigationLink("Bestandsübersicht") { BestandsUebersichtView() }
                    NavigationLink("Verkauf nach Monat") { VerkaufMonatsView() }
                    NavigationLink("Umschlagshäufigkeit") { UmschlagBerichtView() }
                    NavigationLink("Nachbestellvorschläge") { NachbestellBerichtView() }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.ffBackground)
            .navigationTitle("Berichte")
        }
    }
}

// MARK: - Bestandsübersicht

struct BestandsUebersichtView: View {
    @AppStorage("preferredUnit") private var einheitRaw: String = Lagereinheit.fm.rawValue
    @Query(sort: \Produkt.name) private var produkte: [Produkt]
    @Query(sort: \Kategorie.name) private var kategorien: [Kategorie]

    private var einheit: Lagereinheit { Lagereinheit(rawValue: einheitRaw) ?? .fm }

    private var gruppen: [(name: String, produkte: [Produkt], summeFM: Double)] {
        var ergebnis: [(name: String, produkte: [Produkt], summeFM: Double)] = []
        for kat in kategorien {
            let liste = produkte.filter { $0.kategorie === kat }
            if !liste.isEmpty {
                ergebnis.append((kat.name, liste, liste.reduce(0) { $0 + $1.bestandFM }))
            }
        }
        let ohne = produkte.filter { $0.kategorie == nil }
        if !ohne.isEmpty {
            ergebnis.append(("Ohne Kategorie", ohne, ohne.reduce(0) { $0 + $1.bestandFM }))
        }
        return ergebnis
    }

    private var gesamtFM: Double {
        produkte.reduce(0) { $0 + $1.bestandFM }
    }

    var body: some View {
        List {
            if produkte.isEmpty {
                Section {
                    Text("Keine Produkte angelegt.")
                        .foregroundStyle(.secondary)
                }
            } else {
                ForEach(gruppen, id: \.name) { gruppe in
                    Section {
                        ForEach(gruppe.produkte) { produkt in
                            HStack {
                                Text(produkt.name)
                                Spacer()
                                Text("\(convertFM(produkt.bestandFM, to: einheit).formattedAmount()) \(einheit.rawValue)")
                                    .foregroundStyle(.secondary)
                                    .monospacedDigit()
                            }
                        }
                    } header: {
                        Text(gruppe.name)
                    } footer: {
                        Text("Zwischensumme: \(convertFM(gruppe.summeFM, to: einheit).formattedAmount()) \(einheit.rawValue)")
                    }
                }

                Section {
                    HStack {
                        Text("Gesamtbestand")
                            .font(.headline)
                        Spacer()
                        Text("\(convertFM(gesamtFM, to: einheit).formattedAmount()) \(einheit.rawValue)")
                            .font(.headline)
                            .monospacedDigit()
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle("Bestandsübersicht")
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Picker("Einheit", selection: einheitBinding) {
                    ForEach(Lagereinheit.allCases) { unit in
                        Text(unit.rawValue).tag(unit)
                    }
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 180)
            }
        }
    }

    private var einheitBinding: Binding<Lagereinheit> {
        Binding(
            get: { Lagereinheit(rawValue: einheitRaw) ?? .fm },
            set: { einheitRaw = $0.rawValue }
        )
    }

    private func convertFM(_ valueFM: Double, to unit: Lagereinheit) -> Double {
        switch unit {
        case .fm: return valueFM
        case .rm: return valueFM * 1.42
        case .srm: return valueFM * 2.0
        }
    }
}

// MARK: - Verkauf nach Monat

struct VerkaufMonatsView: View {
    @Query(sort: \Bestellung.datum) private var bestellungen: [Bestellung]

    private struct Monatspunkt: Identifiable {
        let id: Date
        let srm: Double
        let anzahl: Int
    }

    private var monatspunkte: [Monatspunkt] {
        let kalender = Calendar.current
        let jetzt = Date.now
        guard let start = kalender.date(byAdding: .month, value: -11, to: jetzt) else { return [] }
        let ersterMonat = monatsanfang(start, kalender: kalender)
        let letzterMonat = monatsanfang(jetzt, kalender: kalender)

        var srm: [Date: Double] = [:]
        var anzahl: [Date: Int] = [:]
        var cursor = ersterMonat
        while cursor <= letzterMonat {
            srm[cursor] = 0
            anzahl[cursor] = 0
            guard let next = kalender.date(byAdding: .month, value: 1, to: cursor) else { break }
            cursor = next
        }

        for order in bestellungen {
            let monat = monatsanfang(order.datum, kalender: kalender)
            guard srm[monat] != nil else { continue }
            srm[monat]! += order.positionen.reduce(0) { $0 + $1.mengeInSRM }
            anzahl[monat]! += 1
        }

        return srm.keys.sorted().map { Monatspunkt(id: $0, srm: srm[$0] ?? 0, anzahl: anzahl[$0] ?? 0) }
    }

    private var gesamtSRM: Double {
        monatspunkte.reduce(0) { $0 + $1.srm }
    }

    private var gesamtAnzahl: Int {
        monatspunkte.reduce(0) { $0 + $1.anzahl }
    }

    private func monatsanfang(_ datum: Date, kalender: Calendar) -> Date {
        let komponenten = kalender.dateComponents([.year, .month], from: datum)
        return kalender.date(from: komponenten) ?? kalender.startOfDay(for: datum)
    }

    var body: some View {
        List {
            if bestellungen.isEmpty {
                Section {
                    Text("Keine Bestellungen erfasst.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section("Letzte 12 Monate") {
                    Chart(monatspunkte) { punkt in
                        BarMark(
                            x: .value("Monat", punkt.id, unit: .month),
                            y: .value("Verkauft (SRM)", punkt.srm)
                        )
                        .foregroundStyle(Color.accentColor)
                        .cornerRadius(3)
                    }
                    .chartXAxis {
                        AxisMarks(values: .stride(by: .month)) { _ in
                            AxisGridLine()
                            AxisValueLabel(format: .dateTime.month(.abbreviated).locale(Locale(identifier: "de_DE")))
                        }
                    }
                    .frame(height: 220)
                    .listRowInsets(EdgeInsets())
                    .padding(.vertical, 8)
                }

                Section {
                    LabeledContent("Verkauft (12 Monate)", value: "\(gesamtSRM.formattedAmount()) SRM")
                    LabeledContent("Bestellungen (12 Monate)", value: "\(gesamtAnzahl)")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle("Verkauf nach Monat")
    }
}

// MARK: - Umschlagshäufigkeit

struct UmschlagBerichtView: View {
    @Query(sort: \Kategorie.name) private var kategorien: [Kategorie]
    @Query(sort: \Produkt.name) private var produkte: [Produkt]
    @Query(sort: \Bestellung.datum) private var bestellungen: [Bestellung]

    private struct UmschlagZeile: Identifiable {
        let id: UUID
        let name: String
        let verkauftSRM: Double
        let bestandSRM: Double

        var quote: Double {
            bestandSRM > 0 ? verkauftSRM / bestandSRM : 0
        }
    }

    private var zeilen: [UmschlagZeile] {
        var verkauft: [UUID: (name: String, menge: Double)] = [:]
        for order in bestellungen {
            for position in order.positionen {
                guard let kat = position.kategorie else { continue }
                let eintrag = verkauft[kat.id] ?? (kat.name, 0)
                verkauft[kat.id] = (kat.name, eintrag.menge + position.mengeInSRM)
            }
        }

        var zeilen: [UmschlagZeile] = []
        for kat in kategorien {
            let verkaufteSRM = verkauft[kat.id]?.menge ?? 0
            let bestandSRM = produkte
                .filter { $0.kategorie === kat }
                .reduce(0.0) { $0 + $1.bestandFM } * 2.0 // 1 FM = 2 SRM
            if verkaufteSRM > 0 || bestandSRM > 0 {
                zeilen.append(UmschlagZeile(id: kat.id, name: kat.name, verkauftSRM: verkaufteSRM, bestandSRM: bestandSRM))
            }
        }
        return zeilen.sorted {
            if $0.verkauftSRM != $1.verkauftSRM { return $0.verkauftSRM > $1.verkauftSRM }
            return $0.name < $1.name
        }
    }

    var body: some View {
        List {
            if zeilen.isEmpty {
                Section {
                    Text("Noch keine Kategorien mit Bestand oder Verkauf.")
                        .foregroundStyle(.secondary)
                }
            } else {
                Section {
                    ForEach(zeilen) { zeile in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(zeile.name)
                                    .font(.subheadline.weight(.semibold))
                                Spacer()
                                Text(String(format: "%.1f×", zeile.quote))
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(zeile.quote > 1 ? .orange : .primary)
                                    .monospacedDigit()
                            }
                            HStack(spacing: 12) {
                                Label("\(zeile.verkauftSRM.formattedAmount()) SRM", systemImage: "cart")
                                Label("\(zeile.bestandSRM.formattedAmount()) SRM", systemImage: "cube.box")
                            }
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 2)
                    }
                } footer: {
                    Text("Umschlag = verkaufte Menge ÷ aktueller Bestand (je in SRM). Über 1× bedeutet: mehr verkauft als aktuell lagert.")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle("Umschlagshäufigkeit")
    }
}

// MARK: - Nachbestellvorschläge

struct NachbestellBerichtView: View {
    @AppStorage("warnschwelle") private var warnschwelle: Int = 10
    @Query(sort: \Produkt.name) private var produkte: [Produkt]

    private var knappProdukte: [Produkt] {
        produkte
            .filter { $0.bestandFM < Double(warnschwelle) }
            .sorted { $0.bestandFM < $1.bestandFM }
    }

    var body: some View {
        List {
            Section {
                LabeledContent("Warnschwelle", value: "\(warnschwelle) FM")
            } footer: {
                Text("Schwelle aus den Einstellungen. Produkte darunter werden zum Nachbestellen vorgeschlagen.")
            }

            if knappProdukte.isEmpty {
                Section {
                    HStack(spacing: 10) {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                        Text("Alle Bestände liegen oberhalb der Warnschwelle.")
                            .foregroundStyle(.secondary)
                    }
                }
            } else {
                Section {
                    ForEach(knappProdukte) { produkt in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(produkt.name)
                                    .font(.subheadline.weight(.semibold))
                                Spacer()
                                Text("−\((Double(warnschwelle) - produkt.bestandFM).formattedAmount()) FM")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(.red)
                                    .monospacedDigit()
                            }
                            HStack(spacing: 12) {
                                Label("\(produkt.bestandFM.formattedAmount()) FM", systemImage: "cube.box")
                                if let kat = produkt.kategorie {
                                    Label(kat.name, systemImage: "folder")
                                }
                            }
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 2)
                    }
                } header: {
                    Text("Nachbestellen")
                } footer: {
                    Text("Fehlmenge = Warnschwelle − aktueller Bestand.")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle("Nachbestellvorschläge")
    }
}

#Preview {
    BerichteView()
        .modelContainer(for: [Produkt.self, Kategorie.self, Kunde.self, BestellungPosition.self, Bestellung.self])
}
