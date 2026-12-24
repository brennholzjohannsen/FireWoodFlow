# FireWoodFlow 🔥

**Die Web-App für Brennholzhändler**

Eine mobile-first Progressive Web App (PWA) zur Verwaltung von Inventar, Kunden und Aufträgen für Brennholzhandel.

## ✨ Features

**Drive Edition (`app-drive/`) – die aktiv genutzte App**
- **Inventar:** Produkte mit Holzsorte, Produktart, Scheitlänge, Trocknungsgrad, Einheiten FM/RM/SRM, Einkaufs- und Verkaufspreisen je Scheitlänge, Lagerplätzen und Reservierungen
- **Kunden:** Stammdaten, Karte (OpenStreetMap), Lieferkosten, Bestellhistorie, Kunden-Insights und Erinnerungen (In-App + WhatsApp)
- **Bestellungen:** Lieferung oder Selbstabholung, WhatsApp-Bestätigungstext mit Platzhaltern, iCal-Export für Google/Apple/Outlook
- **Lieferplanung:** Wochenkalender mit Karte und Tagesliste
- **Umsatz & Finanzen:** Ausgabenverwaltung (optional je Lagerplatz), Umsatzverlauf, Top-Kunden/-Produkte, Saison-Statistiken
- **Berichte:** Bestände (RM/FM/SRM, Zwischensummen), Verkauf pro Monat, Umschlag (verkauft ÷ Bestand), Nachbestell-Vorschläge zur Warnschwelle
- **Speicherung:** lokal im Browser (localStorage), automatischer Sync in den Ordner „FireWoodFlow" im Google Drive, kein Login nötig

**Supabase-Edition (`app/`)** – gleiche Oberfläche, aber Login per E-Mail/Passwort und Daten in Supabase (siehe Setup unten).

**Native iOS-App (`ios/`)** – SwiftUI + SwiftData, siehe Abschnitt „Native iOS-App".

## 🛠️ Tech Stack

| Komponente | Technologie |
|------------|-------------|
| Frontend | Vue.js 3 (CDN) |
| Styling | Custom CSS |
| Auth & DB | Supabase |
| Hosting | GitHub Pages |
| PWA | Web App Manifest |

## 📱 Installation als App

### Auf dem Smartphone (iOS/Android):

1. Öffne die Website in Safari (iOS) oder Chrome (Android)
2. Tippe auf "Teilen" (iOS) oder Menü (Android)
3. Wähle "Zum Home-Bildschirm"
4. Die App erscheint wie eine native App!

## 🚀 Setup

### 1. Supabase Projekt erstellen

1. Gehe zu https://supabase.com
2. Kostenlosen Account erstellen (mit Google oder Email)
3. "New Project" klicken
4. Project Name: `FireWoodFlow`
5. Database Password: sicheres Passwort wählen
6. Region: nächstgelegene wählen (z.B. Frankfurt)
7. Warten bis das Projekt bereit ist (~2 Min)

### 2. API Keys kopieren

In deinem Supabase Projekt:
1. Links auf **Settings** (Zahnrad)
2. Dann **API**
3. Kopiere diese Werte:
   - **Project URL** → `SUPABASE_URL`
   - **anon/public key** → `SUPABASE_ANON_KEY`

### 3. Keys in der App eintragen

Ersetze in folgenden Dateien die Platzhalter:

**app/js/login.js** (Zeilen 9-10):
```javascript
const SUPABASE_URL = 'https://xxxxx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbG...';
```

**app/js/dashboard.js** (Zeilen 9-10):
```javascript
const SUPABASE_URL = 'https://xxxxx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbG...';
```

### 4. Datenbank Tabellen erstellen

In Supabase links auf **SQL Editor** → **New Query**:

**Option A: Komplettes Schema (empfohlen)**

Kopiere den Inhalt der Datei `database-setup.sql` und führe ihn aus.

**Option B: Manuell**

```sql
-- Tabelle für Produkte/Inventar
CREATE TABLE IF NOT EXISTS products (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users NOT NULL,
    name TEXT NOT NULL,
    wood_type TEXT NOT NULL,
    log_length INTEGER NOT NULL,
    dryness TEXT NOT NULL,
    quantity NUMERIC NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'RM',
    price_lengths JSONB, -- { "25": { "srm": 100, "rm": 142 }, "33": { "srm": 110, "rm": 156 } }
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabelle für Kunden
CREATE TABLE IF NOT EXISTS customers (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users NOT NULL,
    name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    email TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabelle für Bestellungen/Aufträge
CREATE TABLE IF NOT EXISTS orders (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users NOT NULL,
    customer_id UUID REFERENCES customers(id),
    customer_name TEXT NOT NULL,
    customer_address TEXT,
    delivery_address TEXT,
    items JSONB NOT NULL, -- [{ product_id, quantity, unit, log_length, price }]
    subtotal NUMERIC DEFAULT 0,
    delivery_costs NUMERIC DEFAULT 0,
    total NUMERIC DEFAULT 0,
    payment_method TEXT DEFAULT 'bar',
    payment_status TEXT DEFAULT 'offen',
    delivery_date DATE,
    delivery_time TIME,
    status TEXT DEFAULT 'neu', -- neu, bestätigt, geliefert, erledigt, storniert
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabelle für Firmeneinstellungen
CREATE TABLE IF NOT EXISTS company_settings (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users UNIQUE NOT NULL,
    company_name TEXT DEFAULT 'FireWoodFlow',
    company_logo TEXT, -- Base64 encoded image
    company_address TEXT,
    storage_location TEXT,
    cost_per_km NUMERIC DEFAULT 0,
    rounding_mode TEXT DEFAULT 'exact', -- exact, 10cent, 50cent, 1euro
    inventory_settings JSONB, -- { woodTypes, drynessLevels, logLengths }
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Row Level Security aktivieren
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;

-- Policies für alle Tabellen (Users sehen nur eigene Daten)
CREATE POLICY "Users can view own products" ON products FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own products" ON products FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own products" ON products FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own products" ON products FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own customers" ON customers FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own customers" ON customers FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own customers" ON customers FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own customers" ON customers FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own orders" ON orders FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own orders" ON orders FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own orders" ON orders FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own orders" ON orders FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own settings" ON company_settings FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own settings" ON company_settings FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own settings" ON company_settings FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own settings" ON company_settings FOR DELETE USING (auth.uid() = user_id);

-- Indexes für bessere Performance
CREATE INDEX IF NOT EXISTS idx_products_user_id ON products(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_user_id ON customers(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_date ON orders(delivery_date);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_company_settings_user_id ON company_settings(user_id);
```

Query ausführen (grüner Play-Button).

### 5. GitHub Pages aktualisieren

Die Dateien sind bereits im Repo. Nach dem Push ist die App live unter:

**https://brennholzjohannsen.github.io/FireWoodFlow/app/index.html**

### 6. Ersten User registrieren

1. Öffne die Login-Seite
2. Klicke auf "Jetzt registrieren"
3. Gib deine Email ein (`brennholzjohannsen@gmail.com`)
4. Wähle ein sicheres Passwort
5. Bestätige die Email (falls in Supabase aktiviert)

Fertig! 🎉

---

## 📁 Projektstruktur

```
FireWoodFlow/
├── app-drive/              # Drive Edition (aktiv genutzt, kein Login, localStorage + Drive-Sync)
│   ├── dashboard.html      # Haupt-App (Vue-Template)
│   ├── css/                # Dashboard- und Feature-Styles
│   ├── js/
│   │   ├── dashboard.js    # App-Logik
│   │   └── drive-sync.js   # Google-Drive-Sync
│   └── tests/              # E2E-Tests (Playwright/Camoufox)
├── app/                    # Supabase-Edition (Login + Supabase-Daten)
│   ├── index.html          # Login-Seite
│   ├── dashboard.html      # Haupt-Dashboard
│   ├── css/, js/
├── ios/                    # Native SwiftUI-App
├── docs/                   # Setup-Doku (Drive)
├── manifest.json           # PWA Manifest
├── index.html              # Landing Page
└── README.md               # Diese Datei
```

## 🔐 Sicherheit

- Alle Daten sind durch Row Level Security geschützt
- Jeder User sieht nur seine eigenen Daten
- Passwörter werden gehasht gespeichert (durch Supabase)
- HTTPS ist durch GitHub Pages aktiviert

## 📝 Lizenz

MIT License - © 2026 BrennholzJohannsen

---

## Native iOS-App (`ios/`)

Neben der Web-App liegt hier die native SwiftUI-App für iPhone/iPad (Xcode 16, SwiftData, iOS 18.5+):

```bash
open ios/FirewoodFlow.xcodeproj
```

- **Tabs:** Übersicht (Dashboard mit Bestand/Lieferungen/Kunden), Produkt, Berichte (Bestandsübersicht, Verkauf nach Monat, Umschlagshäufigkeit, Nachbestellvorschläge), Bestellungen, Einstellungen
- **Design (Apple-Restyle, 07.12.26):** warmes Beige + Holz-Akzent, weiße Karten, Status-Chips — Tokens in `FirewoodFlow/Theme.swift` (Light/Dark-adaptiv), deutsche Datums-/Zahlformate inklusive
- **Demo-Daten:** App mit Launch-Argument `--demo-daten` starten (seedet nur bei leerem Store)
- **UI-Tests:** `FirewoodFlowUITests` (Dashboard-Karten, Berichte-Navigation)
- Build/Test per CLI: `xcodebuild test -scheme FirewoodFlow -destination 'platform=iOS Simulator,name=iPhone 16 Pro'`

---

## Produkt-Reservierungen (Drive Edition, 10.12.26)

Produkte lassen sich **reservieren**, bevor die Bestellung erfolgt — die reservierte Menge bleibt im Lager, ist aber für neue Bestellungen **gesperrt**:

- **Anlegen:** Über die Schnellaktion „Reservieren" im Dashboard, den „🔒 Reservieren"-Button an jeder Produktkarte (Inventar) bzw. im Produktdetail-Modal. Pflichtfelder: Produkt + Menge; Kunde (bestehend oder Freitext), Scheitlänge und Notiz sind optional. Einheiten (FM/RM/SRM) werden automatisch umgerechnet.
- **Dashboard:** Neue KPI-Karte „🔒 Reserviert" (Gesamtmenge in RM + Anzahl offener Reservierungen) und eine Liste „Reservierte Mengen" mit Direktaktionen.
- **Inventar:** Produktkarten zeigen bei Reservierung den **verfügbaren** Bestand statt des Lagerbestands plus Reserviert-Badge; im Produktdetail gibt es Reserviert-/Verfügbar-Zeilen und die offenen Reservierungen des Produkts.
- **Bestellungen:** Reservierungs-Panel mit den Aktionen **→ Bestellung** (öffnet das Bestell-Modal vorausgefüllt und löst beim Speichern die Reservierung auf) und **Freigeben** (Menge wieder verfügbar).
- **Bestandsschutz:** Bei Neuer/Bearbeiteter/Schnellbestellung und beim Hinzufügen von Positionen wird geprüft: **verfügbar = Lagerbestand − offene Reservierungen** (in der Produkteinheit umgerechnet). Produkt-Selects zeigen „verfügbar" zusätzlich zum Lagerbestand.
- **Persistenz/Sync:** Eigene Datendatei `firewoodflow_reservations` (localStorage), Teil des Google-Drive-Snapshots.
- **E2E-Tests:** `app-drive/tests/test_reservations.py` (Camoufox/Playwright, 52 Checks: Anlegen, Sperrung, Umwandeln, Freigeben, Persistenz, Mobile-Overflow-Sweep). Ausführen: `~/tools/pool-scraper-venv/bin/python3 tests/test_reservations.py` (lokalen Webserver auf Port 8931 aus Repo-Root starten).


---

## Firmenname im WhatsApp-Bestätigungstext (24.12.26)

Der Firmenname aus den Einstellungen landet über den Platzhalter `{company_name}` im WhatsApp-Bestätigungstext:

- **Platzhalter:** `{company_name}` wird beim Erzeugen der Nachricht durch den Firmennamen ersetzt (zusätzlich zu `{customer_name}`, `{items}`, `{total}`, …). Die Standardvorlage nutzt ihn an beiden Stellen („Bestellung bei {company_name}" / „Ihr {company_name} Team").
- **Migration alter Vorlagen:** Wurde der Firmenname früher fest in den Text geschrieben (weil es den Platzhalter noch nicht gab), wird er beim Laden bzw. beim Ändern des Firmennamens automatisch durch `{company_name}` ersetzt. Die Vorlage wird dabei lokal zurückgeschrieben.
- **Zurücksetzen:** Neuer Button „↺ Vorlage auf Standard zurücksetzen" in den Einstellungen stellt die Standardvorlage (mit `{company_name}`) wieder her.
- **E2E-Tests:** `app-drive/tests/test_whatsapp_text.py` (9 Checks: Standardvorlage, Migration alter Namen, Namensänderung in den Einstellungen, Reset).


---

## Aufräumen: Produktarten, Erinnerungskanäle, Altlasten (24.12.26)

- **Produktarten verwalten:** Die Buttons „+ Produktart hinzufügen" / „×" in den Einstellungen riefen Methoden auf, die es nicht gab (`addProductType`/`removeProductType` fehlten) — Klick warf einen TypeError. Beide Methoden sind jetzt in Drive- und Supabase-Edition ergänzt (Prompt → Trim → Duplikatprüfung → `saveInventorySettings()`), die Produktart ist damit auch im Produktformular auswählbar.
- **E-Mail-Erinnerungen entfernt:** Der Kanal „✉️ E-Mail (bald)" war eine `disabled`-Checkbox ohne Funktion und ist raus (samt `reminderSettings.viaEmail` und der ungenutzten `.channel-option.disabled`-Regel). Genutzt wird WhatsApp plus die In-App-Erinnerungen.
- **Google-OAuth-Reste gelöscht:** `app/oauth-callback.html` (Demo-Token-Tausch mit `setTimeout`), `docs/GOOGLE_OAUTH_SETUP.md` und `docs/OAUTH_BACKEND_TODO.md` sind entfernt; die toten Felder `googleCalendarConnected`/`googleCalendarId` werden nicht mehr in `firewoodflow_company` geschrieben. Kalender läuft über iCal-Export.
- **Vue als Prod-Build:** `vue.global.js` → `vue.global.prod.js` (Drive Edition, Supabase-Edition, Login-Seite) — keine Dev-Konsolenwarnung mehr, kleineres Bundle auf dem Handy.
- **Kleinigkeiten:** Titel-Tippfehler „FireWoddFlow" auf der Landing Page korrigiert, README-Featureliste auf den aktuellen Stand gebracht.
- **E2E-Tests:** `app-drive/tests/test_product_types.py` (22 Checks: Defaults, Hinzufügen, Duplikat, leere Eingabe, Abbrechen, Reload-Persistenz, Auswahl im Produktformular, Entfernen, kein E-Mail-Platzhalter mehr, Produkt-Build, keine JS-Fehler). Ausführen: `~/tools/pool-scraper-venv/bin/python3 tests/test_product_types.py` (Server auf Port 8931 aus Repo-Root).


---

## Warteliste (24.12.26)

Kundenwünsche für nicht vorrätige Ware lassen sich jetzt festhalten, statt sie auf einem Zettel zu sammeln:

- **Eigener Bereich:** Kachel „⏳ Warteliste" auf der Übersicht (mit Zähler-Badge für offene Einträge); das Kachelraster „Bereiche" ist dafür auf 2×2 (mobil) bzw. 4 Spalten (Desktop) umgestellt.
- **Eintrag:** Kunde (bestehend auswählen oder frei eintragen) mit Telefon, gewünschte Ware (Freitext oder Verknüpfung mit einem Produkt), Menge + Einheit (RM/FM/SRM), Notiz. Ältester Wunsch steht oben.
- **Arbeiten mit der Liste:** Direktaktionen je Eintrag — 📞 Anrufen (`tel:`) und 📱 WhatsApp (`wa.me` mit vorformulierter Nachricht) setzen den Status automatisch auf „Kontaktiert", ✓ Erledigt / ↺ Öffnen, ✏️ Bearbeiten, ✕ Löschen (mit Rückfrage). Filter Offen / Erledigt / Alle.
- **Produktdetail:** Ist ein Eintrag mit einem Produkt verknüpft, zeigt das Produktdetail den Abschnitt „⏳ Warteliste (n)" mit den wartenden Kunden und denselben Direktaktionen.
- **Persistenz/Sync:** Eigene Datendatei `firewoodflow_waitlist` (localStorage), Teil des Google-Drive-Snapshots (`drive-sync.js`).
- **E2E-Tests:** `app-drive/tests/test_waitlist.py` (55 Checks: Anlegen mit Kunden-/Produktvorbelegung, Freitext, Sortierung, tel:/wa.me-Links, Kontaktiert-Status, Badge, Reload-Persistenz, Filter, Erledigt/Öffnen, Bearbeiten, Produktdetail, Löschen, Mobil-Overflow bei 390/320 px). Ausführen: `~/tools/pool-scraper-venv/bin/python3 tests/test_waitlist.py`.


---

## Rundruf per WhatsApp (nur mit Einwilligung) (24.12.26)

Saison-Start- oder Angebots-Nachrichten lassen sich jetzt als geführter Rundruf an Kunden mit Einwilligung schicken:

- **Einwilligung in der Kundenkartei:** Im Kundenformular (Bearbeiten) der Block „Rundruf-Einwilligung (WhatsApp)“ mit Haken, Datum (wird automatisch gesetzt), Art der Erteilung (WhatsApp/E-Mail/Schriftlich/Telefonisch/Vor Ort) und Notiz als Nachweis. Haken entfernen = Widerruf, das Widerrufsdatum wird automatisch vermerkt. Die Kundenkarte zeigt 📣 (Einwilligung liegt vor) bzw. 🚫 (widerrufen / STOP).
- **Einwilligung anfragen:** In der Kundenliste unter „Aktion“ öffnet „📣 Einwilligung anfragen“ WhatsApp mit der Einwilligungs-Nachricht (Platzhalter `{customer_name}`, `{company_name}`). Anfrage-Zeitpunkt und Wortlaut werden am Kunden als Nachweis gespeichert. Die Vorlage ist im Rundruf-Bereich unter „Einwilligungs-Nachricht“ anpassbar (Standardtext per Knopf wiederherstellbar).
- **Rundruf-Bereich:** Kachel „📣 Rundruf“ auf der Übersicht (Kachelraster „Bereiche“ jetzt 5 Spalten Desktop / 2 Spalten mobil). Nachricht schreiben (Platzhalter `{customer_name}`, `{company_name}`; Knopf für die Vorlage „Saisonstart“; Warnhinweis + Knopf „Abmeldehinweis anhängen“, wenn kein STOP-Hinweis im Text steht), Empfänger aus der Liste der Kunden mit Einwilligung und Telefonnummer per Checkbox auswählen („Alle auswählen“ / „Auswahl aufheben“), dann „📣 Rundruf starten“.
- **Geführtes Senden:** Der Rundruf zeigt immer einen Kunden („1 von 2“) mit fertiger Nachricht; „📱 WhatsApp öffnen & weiter“ öffnet `wa.me` in einem neuen Tab und vermerkt `broadcastLastSentAt` am Kunden, „⏭️ Überspringen (heute nicht)“ geht ohne Vermerk weiter, „Abbrechen“ beendet die Runde. Kein automatischer Massenversand; Kunden ohne Einwilligung erscheinen nicht in der Liste.
- **Persistenz/Sync:** Einwilligungsfelder liegen am Kunden (`firewoodflow_customers`), Vorlage + Nachrichtenentwurf in `firewoodflow_company` – beides Teil des Drive-Syncs.
- **E2E-Tests:** `app-drive/tests/test_broadcast.py` (93 Checks: Empfängerfilter, Auswahl, Vorlage/Vorschau, Warnung bei fehlendem STOP-Hinweis, wa.me-Text, Sende-Stempel, Überspringen/Abbrechen, Entwurf + Vorlage über Reload, Einwilligung anfragen/vermerken/widerrufen, Mobil-Overflow 390/320 px). Ausführen: `~/tools/pool-scraper-venv/bin/python3 tests/test_broadcast.py`.

Hinweis: Die Texte (Einwilligungs-Anfrage, Abmeldehinweis, Warnung bei fehlendem STOP-Hinweis) sind auf die Anforderungen von § 7 UWG und Art. 6/7 DSGVO ausgelegt (ausdrückliche Einwilligung, Widerrufshinweis, Nachweis mit Datum). Das ersetzt keine Rechtsberatung.
