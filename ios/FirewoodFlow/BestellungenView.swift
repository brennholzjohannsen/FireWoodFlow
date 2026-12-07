//
//  BestellungenView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI
import SwiftData

@Model
final class Bestellung: Identifiable {
    @Attribute(.unique) var id: UUID
    var datum: Date
    @Relationship(deleteRule: .nullify) var kunde: Kunde?
    var notizen: String
    var lieferzeit: Date?
    @Relationship(deleteRule: .cascade) var positionen: [BestellungPosition] = []

    init(id: UUID = UUID(), datum: Date = .now, kunde: Kunde? = nil, notizen: String = "", lieferzeit: Date? = nil, positionen: [BestellungPosition] = []) {
        self.id = id
        self.datum = datum
        self.kunde = kunde
        self.notizen = notizen
        self.lieferzeit = lieferzeit
        self.positionen = positionen
    }
}

@Model
final class Kunde: Identifiable {
    @Attribute(.unique) var id: UUID
    var name: String
    var strasse: String
    var plz: String
    var ort: String
    var telefon: String
    var email: String

    init(id: UUID = UUID(), name: String, strasse: String, plz: String, ort: String, telefon: String, email: String) {
        self.id = id
        self.name = name
        self.strasse = strasse
        self.plz = plz
        self.ort = ort
        self.telefon = telefon
        self.email = email
    }
}

enum PositionsEinheit: String, CaseIterable, Identifiable { case srm = "SRM", rm = "RM"; var id: String { rawValue } }

@Model
final class BestellungPosition: Identifiable {
    @Attribute(.unique) var id: UUID
    @Relationship(deleteRule: .nullify) var kategorie: Kategorie?
    var mengeInSRM: Double

    init(id: UUID = UUID(), kategorie: Kategorie? = nil, mengeInSRM: Double) {
        self.id = id
        self.kategorie = kategorie
        self.mengeInSRM = mengeInSRM
    }
}

struct BestellungenView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \Bestellung.datum) private var bestellungen: [Bestellung]
    @Query(sort: \Produkt.name) private var allProducts: [Produkt]

    @State private var isShowingForm = false
    @State private var editing: Bestellung? = nil
    @State private var form = BestellungFormData.empty

    var body: some View {
        NavigationStack {
            List {
                if bestellungen.isEmpty {
                    Section("Bestellungen") {
                        Text("Noch keine Bestellungen")
                            .foregroundStyle(.secondary)
                    }
                } else {
                    Section("Bestellungen") {
                        ForEach(bestellungen) { order in
                            NavigationLink(value: order) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(order.kunde?.name ?? "Ohne Kunde").font(.headline)
                                    HStack(spacing: 8) {
                                        Text(order.datum, style: .date)
                                        if let time = order.lieferzeit {
                                            Text("• \(time.formatted(date: .omitted, time: .shortened))")
                                        }
                                        if !order.positionen.isEmpty {
                                            Text("• \(order.positionen.count) Position(en)")
                                        }
                                    }
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                }
                            }
                            .swipeActions {
                                Button("Bearbeiten") { startEditing(order) }.tint(.blue)
                                Button(role: .destructive) { deleteOrder(order) } label: { Label("Löschen", systemImage: "trash") }
                            }
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.ffBackground)
            .navigationTitle("Bestellungen")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button { startCreating() } label: { Image(systemName: "plus") }
                }
            }
            .navigationDestination(for: Bestellung.self) { order in
                BestellungDetailView(order: order)
            }
            .sheet(isPresented: $isShowingForm) {
                NavigationStack {
                    BestellungFormView(form: $form)
                        .navigationTitle(editing == nil ? "Bestellung erstellen" : "Bestellung bearbeiten")
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { cancelForm() } }
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Sichern") { submitForm() }.disabled(!form.isValid)
                            }
                        }
                }
            }
        }
    }

    private func startCreating() {
        editing = nil
        form = .empty
        isShowingForm = true
    }

    private func startEditing(_ order: Bestellung) {
        editing = order
        form = BestellungFormData(from: order)
        isShowingForm = true
    }

    private func cancelForm() { isShowingForm = false }

    private func submitForm() {
        // Build or find customer
        let kunde = form.selectedKunde ?? Kunde(name: form.kundeName, strasse: form.kundeStrasse, plz: form.kundePLZ, ort: form.kundeOrt, telefon: form.kundeTelefon, email: form.kundeEmail)
        if form.selectedKunde == nil { modelContext.insert(kunde) }
        // Build positions
        let posList: [BestellungPosition] = form.positionen.map { item in
            let mengeInSRM: Double = item.einheit == .srm ? item.menge : item.menge * 0.5 // 1 RM = 0.5 SRM
            return BestellungPosition(kategorie: item.kategorie, mengeInSRM: mengeInSRM)
        }
        if let editing {
            editing.kunde = kunde
            editing.datum = form.datum
            editing.lieferzeit = form.lieferzeit
            editing.notizen = form.notizen
            editing.positionen = posList
        } else {
            let neu = Bestellung(datum: form.datum, kunde: kunde, notizen: form.notizen, lieferzeit: form.lieferzeit, positionen: posList)
            modelContext.insert(neu)
        }
        isShowingForm = false
    }

    private func deleteOrder(_ order: Bestellung) {
        modelContext.delete(order)
    }
}

struct BestellungDetailView: View {
    @Bindable var order: Bestellung

    var body: some View {
        Form {
            Section("Kunde") {
                VStack(alignment: .leading) {
                    Text(order.kunde?.name ?? "–")
                    if let k = order.kunde {
                        Text("\(k.strasse), \(k.plz) \(k.ort)").font(.caption).foregroundStyle(.secondary)
                        if !k.telefon.isEmpty { Text(k.telefon).font(.caption).foregroundStyle(.secondary) }
                        if !k.email.isEmpty { Text(k.email).font(.caption).foregroundStyle(.secondary) }
                    }
                }
            }
            Section("Datum") {
                Text(order.datum, style: .date)
            }
            Section("Lieferzeit") {
                Text(order.lieferzeit?.formatted(date: .omitted, time: .shortened) ?? "–")
            }
            Section("Produkte") {
                if order.positionen.isEmpty {
                    Text("Keine Produkte").foregroundStyle(.secondary)
                } else {
                    ForEach(order.positionen) { pos in
                        let einheit = "SRM"
                        let menge = pos.mengeInSRM
                        Text("\(pos.kategorie?.name ?? "Kategorie") – \(menge, specifier: "%.2f") \(einheit)")
                    }
                }
            }
            Section("Notizen") {
                Text(order.notizen.isEmpty ? "–" : order.notizen)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle("Bestellung")
    }
}

private struct BestellungFormView: View {
    @Binding var form: BestellungFormData
    @Query(sort: \Kunde.name) private var kunden: [Kunde]
    @Query(sort: \Kategorie.name) private var kategorien: [Kategorie]

    var body: some View {
        Form {
            Section("Kunde") {
                Picker("Vorhanden", selection: $form.selectedKunde) {
                    Text("Neuer Kunde").tag(Optional<Kunde>.none)
                    ForEach(kunden) { k in Text(k.name).tag(Optional(k)) }
                }
                if form.selectedKunde == nil {
                    TextField("Name", text: $form.kundeName)
                    TextField("Straße", text: $form.kundeStrasse)
                    TextField("PLZ", text: $form.kundePLZ)
                    TextField("Ort", text: $form.kundeOrt)
                    TextField("Telefon", text: $form.kundeTelefon)
                    TextField("Email", text: $form.kundeEmail)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }
            }
            Section("Datum") {
                DatePicker("", selection: $form.datum, displayedComponents: .date).labelsHidden()
            }
            Section("Lieferzeit (Uhrzeit)") {
                DatePicker("", selection: Binding<Date>(
                    get: { form.lieferzeit ?? Date() },
                    set: { form.lieferzeit = $0 }
                ), displayedComponents: .hourAndMinute)
                .labelsHidden()
            }
            Section("Positionen") {
                if kategorien.isEmpty {
                    Text("Keine Unterkategorien verfügbar").foregroundStyle(.secondary)
                } else {
                    ForEach($form.positionen) { $pos in
                        VStack(alignment: .leading) {
                            Picker("Unterkategorie", selection: $pos.kategorie) {
                                Text("Bitte wählen").tag(Optional<Kategorie>.none)
                                ForEach(kategorien) { k in Text(k.name).tag(Optional(k)) }
                            }
                            HStack {
                                TextField("Menge", value: $pos.menge, format: .number)
                                    .keyboardType(.decimalPad)
                                Spacer()
                                Picker("Einheit", selection: $pos.einheit) {
                                    ForEach(PositionsEinheit.allCases) { e in Text(e.rawValue).tag(e) }
                                }
                                .pickerStyle(.segmented)
                                .frame(width: 140)
                            }
                        }
                    }
                    Button("Position hinzufügen") { form.positionen.append(BestellungPositionFormData()) }
                }
            }
            Section("Notizen") {
                TextField("Optional", text: $form.notizen, axis: .vertical)
            }
        }
    }
}

private struct BestellungFormData: Equatable {
    var selectedKunde: Kunde?
    var kundeName: String
    var kundeStrasse: String
    var kundePLZ: String
    var kundeOrt: String
    var kundeTelefon: String
    var kundeEmail: String
    var datum: Date
    var notizen: String
    var lieferzeit: Date?
    var positionen: [BestellungPositionFormData]

    var isValid: Bool {
        if let _ = selectedKunde { return true }
        return !kundeName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static let empty = BestellungFormData(selectedKunde: nil, kundeName: "", kundeStrasse: "", kundePLZ: "", kundeOrt: "", kundeTelefon: "", kundeEmail: "", datum: .now, notizen: "", lieferzeit: nil, positionen: [])

    init(selectedKunde: Kunde?, kundeName: String, kundeStrasse: String, kundePLZ: String, kundeOrt: String, kundeTelefon: String, kundeEmail: String, datum: Date, notizen: String, lieferzeit: Date?, positionen: [BestellungPositionFormData]) {
        self.selectedKunde = selectedKunde
        self.kundeName = kundeName
        self.kundeStrasse = kundeStrasse
        self.kundePLZ = kundePLZ
        self.kundeOrt = kundeOrt
        self.kundeTelefon = kundeTelefon
        self.kundeEmail = kundeEmail
        self.datum = datum
        self.notizen = notizen
        self.lieferzeit = lieferzeit
        self.positionen = positionen
    }

    init(from order: Bestellung) {
        self.init(selectedKunde: order.kunde, kundeName: "", kundeStrasse: "", kundePLZ: "", kundeOrt: "", kundeTelefon: "", kundeEmail: "", datum: order.datum, notizen: order.notizen, lieferzeit: order.lieferzeit, positionen: order.positionen.map { .init(from: $0) })
    }
}

private struct BestellungPositionFormData: Identifiable, Equatable {
    var id: UUID = UUID()
    var kategorie: Kategorie?
    var menge: Double = 0
    var einheit: PositionsEinheit = .srm

    init() {}
    init(from position: BestellungPosition) {
        self.kategorie = position.kategorie
        self.menge = position.mengeInSRM
        self.einheit = .srm
    }
}

private extension Binding where Value == Date? {
    init(_ source: Binding<Date?>, replacingNilWith defaultValue: Date) {
        self.init(get: { source.wrappedValue ?? defaultValue }, set: { newValue in source.wrappedValue = newValue })
    }
}

#Preview {
    BestellungenView()
}


