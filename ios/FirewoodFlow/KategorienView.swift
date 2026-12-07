//
//  KategorienView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI
import SwiftData

@Model
final class Kategorie: Identifiable {
    @Attribute(.unique) var id: UUID
    var name: String
    var jahr: String?
    var parent: Kategorie?
    @Relationship(deleteRule: .cascade, inverse: \Kategorie.parent) var children: [Kategorie] = []

    init(id: UUID = UUID(), name: String, jahr: String? = nil, parent: Kategorie? = nil) {
        self.id = id
        self.name = name
        self.jahr = jahr
        self.parent = parent
    }
}

struct KategorienView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \Kategorie.name) private var alleKategorien: [Kategorie]

    @State private var isShowingForm = false
    @State private var editing: Kategorie? = nil
    @State private var name: String = ""

    var body: some View {
        NavigationStack {
            List {
                Section("Kategorien") {
                    ForEach(alleKategorien.filter { $0.parent == nil }) { kat in
                        NavigationLink(kat.name) {
                            KategorieDetail(kategorie: kat)
                        }
                        .contextMenu {
                            Button("Umbenennen") { startEditing(kat) }
                            Button(role: .destructive) { modelContext.delete(kat) } label: { Text("Löschen") }
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.ffBackground)
            .navigationTitle("Kategorien")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button { startCreating() } label: { Image(systemName: "plus") }
                }
            }
            .sheet(isPresented: $isShowingForm) {
                NavigationStack {
                    Form {
                        TextField("Name", text: $name)
                    }
                    .navigationTitle(editing == nil ? "Kategorie erstellen" : "Kategorie umbenennen")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { isShowingForm = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Sichern") { submit() }.disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                }
            }
            .task { await seedIfNeeded() }
        }
    }

    private func startCreating() {
        editing = nil
        name = ""
        isShowingForm = true
    }

    private func startEditing(_ kat: Kategorie) {
        editing = kat
        name = kat.name
        isShowingForm = true
    }

    private func submit() {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if let editing {
            editing.name = trimmed
        } else {
            let neu = Kategorie(name: trimmed)
            modelContext.insert(neu)
        }
        isShowingForm = false
    }

    private func seedIfNeeded() async {
        guard alleKategorien.isEmpty else { return }
        let holz = Kategorie(name: "Holz")
        let buche = Kategorie(name: "Buche", parent: holz)
        let eiche = Kategorie(name: "Eiche", parent: holz)
        holz.children.append(contentsOf: [buche, eiche])
        modelContext.insert(holz)
    }
}

struct KategorieDetail: View {
    @Environment(\.modelContext) private var modelContext
    let kategorie: Kategorie
    @Query(sort: \Kategorie.name) private var alleKategorien: [Kategorie]
    @Query(sort: \Produkt.name) private var alleProdukte: [Produkt]

    @State private var isShowingProductForm = false
    @State private var formData: ProduktFormData = .empty

    init(kategorie: Kategorie) {
        self.kategorie = kategorie
    }

    var body: some View {
        let children = alleKategorien.filter { $0.parent === kategorie }
        let produkte = alleProdukte.filter { $0.kategorie === kategorie }
        List {
            if !children.isEmpty {
                Section("Unterkategorien") {
                    ForEach(children) { child in
                        let displayName = (child.jahr?.isEmpty == false ? child.jahr! + " - " : "") + child.name
                        NavigationLink(displayName) { KategorieDetail(kategorie: child) }
                            .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                                Button("Bearbeiten") { startEditing(child) }.tint(.blue)
                                Button(role: .destructive) { deleteCategory(child) } label: { Label("Löschen", systemImage: "trash") }
                            }
                            .contextMenu {
                                Button("Umbenennen") { startEditing(child) }
                                Button(role: .destructive) { deleteCategory(child) } label: { Text("Löschen") }
                            }
                    }
                }
            }

            Section("Produkte in \(kategorie.name)") {
                if produkte.isEmpty {
                    Text("Keine Produkte").foregroundStyle(.secondary)
                } else {
                    ForEach(produkte) { produkt in
                        NavigationLink(produkt.name) { ProduktDetailView(produkt: produkt) }
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.ffBackground)
        .navigationTitle(kategorie.name)
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button { addSubcategory() } label: { Image(systemName: "folder.badge.plus") }
                Button { startCreateProduct() } label: { Image(systemName: "plus") }
            }
        }
        .sheet(isPresented: $isShowingProductForm) {
            NavigationStack {
                ProduktFormView(form: $formData)
                    .navigationTitle("Produkt erstellen")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { isShowingProductForm = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Sichern") { submitProduct() }.disabled(!formData.isValid)
                        }
                    }
            }
        }
        .sheet(item: $editingCategory) { kat in
            NavigationStack {
                Form {
                    TextField("Name", text: $editingName)
                    TextField("Jahr (optional)", text: $editingYear)
                        .keyboardType(.numberPad)
                }
                .navigationTitle("Unterkategorie bearbeiten")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { cancelEditing() } }
                    ToolbarItem(placement: .confirmationAction) { Button("Sichern") { submitEditing() }.disabled(editingName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
                }
            }
        }
    }

    private func addSubcategory() {
        let neu = Kategorie(name: "Neu", parent: kategorie)
        modelContext.insert(neu)
    }

    private func startCreateProduct() {
        formData = ProduktFormData(name: "", bestandFM: 0, kategorie: kategorie)
        isShowingProductForm = true
    }

    private func submitProduct() {
        let newItem = Produkt(
            name: formData.name.trimmingCharacters(in: .whitespacesAndNewlines),
            bestandFM: formData.bestandFM,
            kategorie: formData.kategorie
        )
        modelContext.insert(newItem)
        isShowingProductForm = false
    }

    // MARK: Edit/Delete Unterkategorie
    @State private var editingCategory: Kategorie?
    @State private var editingName: String = ""
    @State private var editingYear: String = ""

    private func startEditing(_ kat: Kategorie) {
        editingCategory = kat
        editingName = kat.name
        editingYear = kat.jahr ?? ""
    }

    private func cancelEditing() {
        editingCategory = nil
        editingName = ""
        editingYear = ""
    }

    private func submitEditing() {
        guard let kat = editingCategory else { return }
        kat.name = editingName.trimmingCharacters(in: .whitespacesAndNewlines)
        let y = editingYear.trimmingCharacters(in: .whitespacesAndNewlines)
        kat.jahr = y.isEmpty ? nil : y
        cancelEditing()
    }

    private func deleteCategory(_ kat: Kategorie) {
        modelContext.delete(kat)
    }
}


