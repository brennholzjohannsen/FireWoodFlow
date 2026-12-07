//
//  ProduktView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI
import SwiftData

enum Lagereinheit: String, CaseIterable, Identifiable {
    case fm = "FM"
    case rm = "RM"
    case srm = "SRM"

    var id: String { rawValue }
}

extension Double {
    func formattedAmount() -> String {
        if self.rounded() == self { return String(Int(self)) }
        // Deutsche Schreibweise (Komma) — die App ist durchgängig deutsch
        return String(format: "%.2f", self).replacingOccurrences(of: ".", with: ",")
    }
}

struct ProduktView: View {
    @State private var searchText: String = ""
    @AppStorage("preferredUnit") private var einheitRaw: String = Lagereinheit.fm.rawValue
    @AppStorage("lastCategoryId") private var lastCategoryId: String = ""
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \Produkt.name) private var produkte: [Produkt]
    @Query(sort: \Kategorie.name) private var alleKategorien: [Kategorie]
    @State private var isShowingForm: Bool = false
    @State private var isShowingCategoryForm: Bool = false
    @State private var newCategoryName: String = ""
    @State private var newCategoryYear: String = ""
    @State private var editingCategory: Kategorie? = nil
    @State private var editingCategoryName: String = ""
    @State private var editingCategoryYear: String = ""
    @State private var editingProdukt: Produkt? = nil
    @State private var formData: ProduktFormData = .empty

    private var topLevelKategorien: [Kategorie] {
        alleKategorien.filter { $0.parent == nil }
    }

    private func convertFM(_ valueFM: Double, to unit: Lagereinheit) -> Double {
        switch unit {
        case .fm: return valueFM
        case .rm: return valueFM * 1.42
        case .srm: return valueFM * 2.0
        }
    }

    var filteredProdukte: [Produkt] {
        guard !searchText.isEmpty else { return produkte }
        return produkte.filter { $0.name.localizedCaseInsensitiveContains(searchText) }
    }

    var body: some View {
        NavigationStack {
            List {
                if !topLevelKategorien.isEmpty {
                    Section("Unterkategorien") {
                        ForEach(topLevelKategorien) { kat in
                            let displayName = (kat.jahr?.isEmpty == false ? kat.jahr! + " - " : "") + kat.name
                            NavigationLink(displayName) { KategorieDetail(kategorie: kat) }
                                .swipeActions {
                                    Button("Bearbeiten") { startEditingCategory(kat) }.tint(.blue)
                                    Button(role: .destructive) { deleteCategory(kat) } label: { Label("Löschen", systemImage: "trash") }
                                }
                                .contextMenu {
                                    Button("Umbenennen") { startEditingCategory(kat) }
                                    Button(role: .destructive) { deleteCategory(kat) } label: { Text("Löschen") }
                                }
                        }
                    }
                }
                Section {
                    ForEach(filteredProdukte) { produkt in
                        NavigationLink(value: produkt) {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack(spacing: 8) {
                                    Text(produkt.name)
                                        .font(.headline)
                                }
                                let wert = convertFM(produkt.bestandFM, to: einheit)
                                Text("Bestand: \(wert.formattedAmount()) \(einheit.rawValue)")
                                    .font(.subheadline)
                                    .foregroundStyle(.primary)
                            }
                        }
                        .swipeActions {
                            Button("Bearbeiten") {
                                startEditing(produkt)
                            }
                            .tint(.blue)
                            Button(role: .destructive) {
                                deleteProdukt(produkt)
                            } label: {
                                Label("Löschen", systemImage: "trash")
                            }
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.ffBackground)
            .navigationTitle("Produkt")
            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Suche nach Name")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Picker("Einheit", selection: einheitBinding) {
                        ForEach(Lagereinheit.allCases) { unit in
                            Text(unit.rawValue).tag(unit)
                        }
                    }
                    .pickerStyle(.segmented)
                    .frame(maxWidth: 220)
                    .accessibilityLabel("Lagereinheit wählen")
                }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        startCreateSubcategory()
                    } label: {
                        Image(systemName: "folder.badge.plus")
                    }
                    .accessibilityLabel("Neue Unterkategorie hinzufügen")
                }
            }
            .navigationDestination(for: Produkt.self) { produkt in
                ProduktDetailView(produkt: produkt)
            }
            .sheet(isPresented: $isShowingForm) {
                NavigationStack {
                    ProduktFormView(form: $formData)
                        .navigationTitle(editingProdukt == nil ? "Produkt erstellen" : "Produkt bearbeiten")
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Abbrechen") { cancelForm() }
                            }
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Sichern") { submitForm() }
                                    .disabled(!formData.isValid)
                            }
                        }
                }
            }
            .sheet(isPresented: $isShowingCategoryForm) {
                NavigationStack {
                    Form {
                        Section("Unterkategorie") {
                            TextField("Name", text: $newCategoryName)
                                .textInputAutocapitalization(.words)
                            TextField("Jahr (optional)", text: $newCategoryYear)
                                .keyboardType(.numberPad)
                        }
                    }
                    .navigationTitle("Unterkategorie erstellen")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Abbrechen") { isShowingCategoryForm = false }
                        }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Sichern") { submitCategoryForm() }
                                .disabled(newCategoryName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                }
            }
            .sheet(item: $editingCategory) { kat in
                NavigationStack {
                    Form {
                        TextField("Name", text: $editingCategoryName)
                        TextField("Jahr (optional)", text: $editingCategoryYear)
                            .keyboardType(.numberPad)
                    }
                    .navigationTitle("Unterkategorie bearbeiten")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { cancelEditingCategory() } }
                        ToolbarItem(placement: .confirmationAction) { Button("Sichern") { submitEditingCategory() }.disabled(editingCategoryName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
                    }
                }
            }
            .task { await seedIfNeeded() }
        }
    }

    private var einheit: Lagereinheit { Lagereinheit(rawValue: einheitRaw) ?? .fm }

    private var einheitBinding: Binding<Lagereinheit> {
        Binding(
            get: { Lagereinheit(rawValue: einheitRaw) ?? .fm },
            set: { einheitRaw = $0.rawValue }
        )
    }

    private func startCreating() {
        editingProdukt = nil
        if let vorwahl = alleKategorien.first(where: { $0.id.uuidString == lastCategoryId }) {
            formData = ProduktFormData(name: "", bestandFM: 0, kategorie: vorwahl)
        } else {
            formData = .empty
        }
        isShowingForm = true
    }

    private func startEditing(_ produkt: Produkt) {
        editingProdukt = produkt
        formData = ProduktFormData(from: produkt)
        isShowingForm = true
    }

    private func cancelForm() {
        isShowingForm = false
    }

    private func submitForm() {
        if let existing = editingProdukt {
            existing.name = formData.name.trimmingCharacters(in: .whitespacesAndNewlines)
            existing.bestandFM = formData.bestandFM
            existing.kategorie = formData.kategorie
        } else {
            let newItem = Produkt(
                name: formData.name.trimmingCharacters(in: .whitespacesAndNewlines),
                bestandFM: formData.bestandFM,
                kategorie: formData.kategorie
            )
            modelContext.insert(newItem)
        }
        if let kat = formData.kategorie {
            lastCategoryId = kat.id.uuidString
        }
        isShowingForm = false
    }

    private func deleteProdukt(_ produkt: Produkt) {
        modelContext.delete(produkt)
    }

    private func binding(for produkt: Produkt) -> Binding<Produkt>? { nil }

    private func seedIfNeeded() async {
        guard produkte.isEmpty else { return }
        let presets = [
            Produkt(name: "Brennholz Buche 25cm", bestandFM: 120),
            Produkt(name: "Brennholz Eiche 33cm", bestandFM: 40),
            Produkt(name: "Anzündholz", bestandFM: 300)
        ]
        for p in presets { modelContext.insert(p) }
    }

    private func startCreateSubcategory() {
        newCategoryName = ""
        newCategoryYear = ""
        isShowingCategoryForm = true
    }

    private func submitCategoryForm() {
        let trimmed = newCategoryName.trimmingCharacters(in: .whitespacesAndNewlines)
        let year = newCategoryYear.trimmingCharacters(in: .whitespacesAndNewlines)
        let kat = Kategorie(name: trimmed, jahr: year.isEmpty ? nil : year, parent: nil)
        modelContext.insert(kat)
        isShowingCategoryForm = false
    }

    private func startEditingCategory(_ kat: Kategorie) {
        editingCategory = kat
        editingCategoryName = kat.name
        editingCategoryYear = kat.jahr ?? ""
    }

    private func cancelEditingCategory() {
        editingCategory = nil
        editingCategoryName = ""
        editingCategoryYear = ""
    }

    private func submitEditingCategory() {
        guard let kat = editingCategory else { return }
        kat.name = editingCategoryName.trimmingCharacters(in: .whitespacesAndNewlines)
        let y = editingCategoryYear.trimmingCharacters(in: .whitespacesAndNewlines)
        kat.jahr = y.isEmpty ? nil : y
        cancelEditingCategory()
    }

    private func deleteCategory(_ kat: Kategorie) {
        modelContext.delete(kat)
    }
}

struct ProduktDetailView: View {
    @Bindable var produkt: Produkt
    @State private var einheit: Lagereinheit = .fm

    private func convertFM(_ valueFM: Double, to unit: Lagereinheit) -> Double {
        switch unit {
        case .fm: return valueFM
        case .rm: return valueFM * 1.42
        case .srm: return valueFM * 2.0
        }
    }

    var body: some View {
        Form {
            Section("Allgemein") {
                LabeledContent("Name", value: produkt.name)
                if let kat = produkt.kategorie {
                    LabeledContent("Kategorie", value: kat.name)
                }
            }
            Section("Bestand") {
                Picker("Einheit", selection: $einheit) {
                    ForEach(Lagereinheit.allCases) { unit in
                        Text(unit.rawValue).tag(unit)
                    }
                }
                let wert = convertFM(produkt.bestandFM, to: einheit)
                LabeledContent("Aktuell", value: "\(wert.formattedAmount()) \(einheit.rawValue)")
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle(produkt.name)
        .toolbar {}
    }
}

@Model
final class Produkt: Hashable {
    @Attribute(.unique) var id: UUID
    var name: String
    var bestandFM: Double
    @Relationship(deleteRule: .nullify) var kategorie: Kategorie?

    init(id: UUID = UUID(), name: String, bestandFM: Double, kategorie: Kategorie? = nil) {
        self.id = id
        self.name = name
        self.bestandFM = bestandFM
        self.kategorie = kategorie
    }
}

#Preview {
    ProduktView()
}

// MARK: - Form Models & Views

struct ProduktFormData: Equatable {
    var name: String
    var bestandFM: Double
    var kategorie: Kategorie?

    var isValid: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && bestandFM >= 0
    }

    static let empty = ProduktFormData(name: "", bestandFM: 0, kategorie: nil)

    init(name: String, bestandFM: Double, kategorie: Kategorie?) {
        self.name = name
        self.bestandFM = bestandFM
        self.kategorie = kategorie
    }

    init(from produkt: Produkt) {
        self.init(name: produkt.name, bestandFM: produkt.bestandFM, kategorie: produkt.kategorie)
    }
}

struct ProduktFormView: View {
    @Binding var form: ProduktFormData

    var body: some View {
        Form {
            Section("Allgemein") {
                TextField("Name", text: $form.name)
                    .textInputAutocapitalization(.words)
            }
            Section("Bestand in FM") {
                HStack {
                    Text("Aktuell")
                    Spacer()
                    TextField("0", value: $form.bestandFM, format: .number)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                        .frame(minWidth: 80)
                }
            }
            Section("Kategorie") {
                KategoriePicker(selected: $form.kategorie)
            }
        }
    }
}

struct KategoriePicker: View {
    @Binding var selected: Kategorie?
    @Query(sort: \Kategorie.name) private var kategorien: [Kategorie]

    var body: some View {
        Picker("Kategorie", selection: $selected) {
            Text("Keine").tag(Optional<Kategorie>.none)
            ForEach(kategorien) { kat in
                Text(kat.name).tag(Optional(kat))
            }
        }
    }
}

// Removed separate edit screen; direct edits are supported via SwiftData binding if needed.


