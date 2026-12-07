//
//  EinstellungenView.swift
//  FirewoodFlow
//
//  Created by Assistant on 15.09.25.
//

import SwiftUI

struct EinstellungenView: View {
    @AppStorage("firmaName") private var firmaName: String = ""
    @AppStorage("warnschwelle") private var warnschwelle: Int = 10
    @AppStorage("benachrichtigungenAktiv") private var benachrichtigungenAktiv: Bool = true

    var body: some View {
        NavigationStack {
            Form {
                Section("Unternehmen") {
                    TextField("Firmenname", text: $firmaName)
                        .textInputAutocapitalization(.words)
                }

                Section("Inventar") {
                    Stepper(value: $warnschwelle, in: 1...100) {
                        LabeledContent("Warnschwelle (Stück)", value: "\(warnschwelle)")
                    }
                }

                Section("Benachrichtigungen") {
                    Toggle("Aktivieren", isOn: $benachrichtigungenAktiv)
                }

                Section {
                    Button(role: .destructive) {
                        // Placeholder Aktion: Daten zurücksetzen
                    } label: {
                        Text("Zurücksetzen")
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.ffBackground)
            .navigationTitle("Einstellungen")
        }
    }
}

#Preview {
    EinstellungenView()
}


