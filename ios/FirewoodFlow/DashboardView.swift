//
//  DashboardView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//  Apple-Design-Restyle 07.12.26: KPI-Karten 2×2, Verkauf-Chart,
//  Lieferungen mit Status-Chips — nach Mockup (Apple-Design-Richtlinie).
//

import SwiftUI
import SwiftData
import Charts

struct DashboardView: View {
    @AppStorage("preferredUnit") private var einheitRaw: String = Lagereinheit.fm.rawValue
    @AppStorage("warnschwelle") private var warnschwelle: Int = 10

    @Query(sort: \Produkt.name) private var produkte: [Produkt]
    @Query(sort: \Bestellung.datum, order: .reverse) private var bestellungen: [Bestellung]
    @Query(sort: \Kunde.name) private var kunden: [Kunde]

    private var einheit: Lagereinheit { Lagereinheit(rawValue: einheitRaw) ?? .fm }

    private var gesamtbestandFM: Double {
        produkte.reduce(0) { $0 + $1.bestandFM }
    }

    private var startOfToday: Date {
        Calendar.current.startOfDay(for: .now)
    }

    private var anstehendeLieferungen: [Bestellung] {
        bestellungen
            .filter { order in
                guard let zeit = order.lieferzeit else { return false }
                return zeit >= startOfToday
            }
            .sorted { ($0.lieferzeit ?? .distantFuture) < ($1.lieferzeit ?? .distantFuture) }
    }

    private var letzteBestellungen: [Bestellung] {
        Array(bestellungen.prefix(5))
    }

    private var produkteUnterWarnschwelle: [Produkt] {
        produkte.filter { $0.bestandFM < Double(warnschwelle) }
    }

    // MARK: Verkauf der letzten 6 Monate (SRM)

    private struct Monatspunkt: Identifiable {
        let id: Date
        let srm: Double
    }

    private var verkaufSechsMonate: [Monatspunkt] {
        let kalender = Calendar.current
        let jetzt = Date.now
        var punkte: [Monatspunkt] = []
        for offset in -5...0 {
            guard let monat = kalender.date(byAdding: .month, value: offset,
                                            to: monatsanfang(jetzt, kalender: kalender)) else { continue }
            let srm = bestellungen
                .filter { monatsanfang($0.datum, kalender: kalender) == monat }
                .reduce(0.0) { $0 + $1.positionen.reduce(0) { $0 + $1.mengeInSRM } }
            punkte.append(Monatspunkt(id: monat, srm: srm))
        }
        return punkte
    }

    private var verkaufGesamtSRM: Double {
        verkaufSechsMonate.reduce(0) { $0 + $1.srm }
    }

    private func monatsanfang(_ datum: Date, kalender: Calendar) -> Date {
        let komponenten = kalender.dateComponents([.year, .month], from: datum)
        return kalender.date(from: komponenten) ?? kalender.startOfDay(for: datum)
    }

    private func istAktuellerMonat(_ datum: Date) -> Bool {
        Calendar.current.isDate(datum, equalTo: .now, toGranularity: .month)
    }

    // MARK: Status-Chip für Lieferungen

    private func lieferStatus(_ zeit: Date) -> (text: String, farbe: Color) {
        let kalender = Calendar.current
        if kalender.isDateInToday(zeit) { return ("Heute", .ffGreen) }
        if kalender.isDateInTomorrow(zeit) { return ("Morgen", .ffAmber) }
        return ("Geplant", .secondary)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(Date.now.formatted(.ffDe.weekday(.wide).day().month(.wide)).uppercased())
                        .font(.caption)
                        .fontWeight(.semibold)
                        .kerning(0.6)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 4)

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                        SummaryCard(
                            title: "Gesamtbestand",
                            value: "\(convertFM(gesamtbestandFM, to: einheit).formattedAmount()) \(einheit.rawValue)",
                            note: bestandNote
                        )
                        SummaryCard(
                            title: "Offene Lieferungen",
                            value: "\(anstehendeLieferungen.count)",
                            note: naechsteLieferungNote
                        )
                        SummaryCard(
                            title: "Bestellungen",
                            value: "\(bestellungen.count)",
                            note: "insgesamt"
                        )
                        SummaryCard(
                            title: "Kunden",
                            value: "\(kunden.count)",
                            note: "gespeichert"
                        )
                    }

                    if !produkteUnterWarnschwelle.isEmpty {
                        NavigationLink {
                            NachbestellBerichtView()
                        } label: {
                            HStack(spacing: 10) {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .foregroundStyle(.orange)
                                Text("\(produkteUnterWarnschwelle.count) Produkt\(produkteUnterWarnschwelle.count == 1 ? "" : "e") unter der Warnschwelle")
                                    .font(.subheadline)
                                    .foregroundStyle(.primary)
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(14)
                            .background(Color.ffAmberBg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .shadow(color: .black.opacity(0.05), radius: 2, y: 1)
                        }
                        .buttonStyle(.plain)
                    }

                    if !bestellungen.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            FFSectionHeader(title: "Verkauf")
                            verkaufKarte
                        }
                    }

                    if !anstehendeLieferungen.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            FFSectionHeader(title: "Nächste Lieferungen")
                            bestellungsKarte(anstehendeLieferungen.prefix(5).map { $0 },
                                             systemImage: "truck.box",
                                             zeigtUhrzeit: true,
                                             mitStatus: true)
                        }
                    }

                    if !letzteBestellungen.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            FFSectionHeader(title: "Letzte Bestellungen")
                            bestellungsKarte(letzteBestellungen,
                                             systemImage: "shippingbox",
                                             zeigtUhrzeit: false,
                                             mitStatus: false)
                        }
                    }
                }
                .padding()
            }
            .background(Color.ffBackground)
            .navigationTitle("Übersicht")
            .navigationDestination(for: Bestellung.self) { order in
                BestellungDetailView(order: order)
            }
        }
    }

    private var naechsteLieferungNote: String {
        guard let zeit = anstehendeLieferungen.first?.lieferzeit else { return "keine offen" }
        return "nächste: \(zeit.ffWochentagKomma)"
    }

    /// Zeigt die beiden ANDEREN Einheiten — die KPI-Zahl selbst steht ja schon in der gewählten Einheit.
    private var bestandNote: String {
        let fm = gesamtbestandFM
        switch einheit {
        case .fm: return "≈ \((fm * 1.42).formattedAmount()) RM · \((fm * 2).formattedAmount()) SRM"
        case .rm: return "≈ \(fm.formattedAmount()) FM · \((fm * 2).formattedAmount()) SRM"
        case .srm: return "≈ \(fm.formattedAmount()) FM · \((fm * 1.42).formattedAmount()) RM"
        }
    }

    // MARK: Verkauf-Chart-Karte

    private var verkaufKarte: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Letzte 6 Monate")
                    .font(.subheadline.weight(.semibold))
                Spacer()
                Text("Gesamt \(verkaufGesamtSRM.formattedAmount()) SRM")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
            }

            Chart(verkaufSechsMonate) { punkt in
                BarMark(
                    x: .value("Monat", punkt.id, unit: .month),
                    y: .value("Verkauft (SRM)", punkt.srm)
                )
                .foregroundStyle(istAktuellerMonat(punkt.id) ? Color.ffAccent : Color.ffAccent.opacity(0.22))
                .cornerRadius(4)
            }
            .chartYAxis(.hidden)
            .chartXAxis {
                AxisMarks(values: .stride(by: .month)) { _ in
                    AxisValueLabel(format: .dateTime.month(.abbreviated).locale(Locale(identifier: "de_DE")))
                }
            }
            .frame(height: 120)
        }
        .ffCardStyle()
    }

    // MARK: Bestellungs-Karte (Liste im Kartenstil)

    private func bestellungsKarte(_ orders: [Bestellung],
                                  systemImage: String,
                                  zeigtUhrzeit: Bool,
                                  mitStatus: Bool) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(orders.enumerated()), id: \.element.id) { index, order in
                NavigationLink(value: order) {
                    BestellungsRow(
                        titel: order.kunde?.name ?? "Ohne Kunde",
                        datum: mitStatus ? (order.lieferzeit ?? order.datum) : order.datum,
                        positionsanzahl: order.positionen.count,
                        mengeSRM: gesamtSRM(order),
                        zeigtUhrzeit: zeigtUhrzeit,
                        systemImage: systemImage,
                        status: mitStatus ? lieferStatus(order.lieferzeit ?? order.datum) : nil
                    )
                }
                .buttonStyle(.plain)

                if index < orders.count - 1 {
                    Divider()
                        .padding(.leading, 62)
                }
            }
        }
        .ffCardStyle(padding: 0)
    }

    private func gesamtSRM(_ order: Bestellung) -> Double {
        order.positionen.reduce(0) { $0 + $1.mengeInSRM }
    }

    private func convertFM(_ valueFM: Double, to unit: Lagereinheit) -> Double {
        switch unit {
        case .fm: return valueFM
        case .rm: return valueFM * 1.42
        case .srm: return valueFM * 2.0
        }
    }
}

private struct BestellungsRow: View {
    let titel: String
    let datum: Date
    let positionsanzahl: Int
    let mengeSRM: Double
    let zeigtUhrzeit: Bool
    let systemImage: String
    var status: (text: String, farbe: Color)? = nil

    /// Eine Zeile Meta: „Fr., 11. Dez. · 14:00 · 3 SRM“
    private var metaText: String {
        var teile: [String] = [datum.ffWochentagKomma]
        if zeigtUhrzeit {
            teile.append(datum.formatted(.ffDe.hour().minute()))
        }
        if mengeSRM > 0 {
            teile.append("\(mengeSRM.formattedAmount()) SRM")
        }
        return teile.joined(separator: " · ")
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(Color.ffAccent)
                .frame(width: 36, height: 36)
                .background(Color.ffAccentSoft, in: RoundedRectangle(cornerRadius: 9, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                Text(titel)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                Text(metaText)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            Spacer()

            if let status {
                Text(status.text)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(status.farbe)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(status.farbe.opacity(0.14), in: Capsule())
            }

            Image(systemName: "chevron.right")
                .font(.caption)
                .foregroundStyle(.tertiary)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
    }
}

private struct SummaryCard: View {
    let title: String
    let value: String
    var note: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.caption)
                .fontWeight(.medium)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.title2.bold())
                .monospacedDigit()
                .foregroundStyle(.primary)
                .minimumScaleFactor(0.6)
                .lineLimit(1)
            if let note, !note.isEmpty {
                Text(note)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .ffCardStyle(padding: 14)
    }
}

#Preview {
    DashboardView()
        .modelContainer(for: [Produkt.self, Kategorie.self, Kunde.self, BestellungPosition.self, Bestellung.self])
}
