//
//  DashboardView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI
import SwiftData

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

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                        SummaryCard(
                            title: "Gesamtbestand",
                            value: "\(convertFM(gesamtbestandFM, to: einheit).formattedAmount()) \(einheit.rawValue)",
                            systemImage: "cube.box"
                        )
                        SummaryCard(title: "Offene Lieferungen", value: "\(anstehendeLieferungen.count)", systemImage: "paperplane")
                        SummaryCard(title: "Bestellungen", value: "\(bestellungen.count)", systemImage: "cart")
                        SummaryCard(title: "Kunden", value: "\(kunden.count)", systemImage: "person.2")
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
                            .padding()
                            .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }

                    if bestellungen.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "cart")
                                .font(.title2)
                                .foregroundStyle(.secondary)
                            Text("Noch keine Bestellungen erfasst.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 24)
                        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }

                    if !anstehendeLieferungen.isEmpty {
                        DashboardSection(title: "Nächste Lieferungen") {
                            ForEach(anstehendeLieferungen.prefix(5)) { order in
                                NavigationLink(value: order) {
                                    BestellungsRow(
                                        titel: order.kunde?.name ?? "Ohne Kunde",
                                        datum: order.lieferzeit ?? order.datum,
                                        positionsanzahl: order.positionen.count,
                                        mengeSRM: gesamtSRM(order),
                                        zeigtUhrzeit: true
                                    )
                                }
                            }
                        }
                    }

                    if !letzteBestellungen.isEmpty {
                        DashboardSection(title: "Letzte Bestellungen") {
                            ForEach(letzteBestellungen) { order in
                                NavigationLink(value: order) {
                                    BestellungsRow(
                                        titel: order.kunde?.name ?? "Ohne Kunde",
                                        datum: order.datum,
                                        positionsanzahl: order.positionen.count,
                                        mengeSRM: gesamtSRM(order),
                                        zeigtUhrzeit: false
                                    )
                                }
                            }
                        }
                    }
                }
                .padding()
            }
            .navigationTitle("Übersicht")
            .navigationDestination(for: Bestellung.self) { order in
                BestellungDetailView(order: order)
            }
        }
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

private struct DashboardSection<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.headline)
                .padding(.horizontal, 4)
            VStack(spacing: 0) {
                content
            }
            .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }
}

private struct BestellungsRow: View {
    let titel: String
    let datum: Date
    let positionsanzahl: Int
    let mengeSRM: Double
    let zeigtUhrzeit: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(titel)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                HStack(spacing: 6) {
                    Text(datum, style: .date)
                    if zeigtUhrzeit {
                        Text("• \(datum.formatted(date: .omitted, time: .shortened))")
                    }
                    if positionsanzahl > 0 {
                        Text("• \(positionsanzahl) Position\(positionsanzahl == 1 ? "" : "en")")
                    }
                    if mengeSRM > 0 {
                        Text("• \(mengeSRM.formattedAmount()) SRM")
                    }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer()
            Image(systemName: "chevron.right")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal)
        .padding(.vertical, 10)
    }
}

private struct SummaryCard: View {
    let title: String
    let value: String
    let systemImage: String

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: systemImage)
                .font(.title2)
                .foregroundStyle(.tint)

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(value)
                    .font(.title3.bold())
                    .foregroundStyle(.primary)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }

            Spacer(minLength: 0)
        }
        .padding()
        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

#Preview {
    DashboardView()
        .modelContainer(for: [Produkt.self, Kategorie.self, Kunde.self, BestellungPosition.self, Bestellung.self])
}
