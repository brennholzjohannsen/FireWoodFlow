#!/usr/bin/env python3
# E2E-Tests: Produkt-Reservierungen (Drive Edition)
# Läuft mit: ~/tools/pool-scraper-venv/bin/python3 tests/test_reservations.py
# Server: python3 -m http.server 8931 --bind 127.0.0.1  (aus Repo-Root)
import json
import os
import sys
import urllib.request

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8931/app-drive/dashboard.html'
EXE = '/home/hermes/.cache/camoufox/browsers/official/156.0.1-beta.36-72637885/camoufox'
ENV = {'LD_LIBRARY_PATH': os.path.expanduser('~/tools/gtk-debs/root/usr/lib/x86_64-linux-gnu')}

results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail and not cond else ''))


def make_seed(products, customers, reservations=None):
    def lit(v):
        # JSON als String-Literal einbetten (Quotes escapen), nicht als JS-Objekt
        return "'" + json.dumps(v, ensure_ascii=False).replace('\\', '\\\\').replace("'", "\\'") + "'"
    # Wichtig: Keys nur setzen, wenn sie noch nicht existieren — das Init-Script läuft
    # bei JEDER Navigation (auch page.reload) und würde sonst lokale Änderungen auslöschen.
    return (
        "const seedSet = (k, v) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); };"
        f"seedSet('firewoodflow_products', {lit(products)});"
        f"seedSet('firewoodflow_customers', {lit(customers)});"
        f"seedSet('firewoodflow_orders', {lit([])});"
        f"seedSet('firewoodflow_reservations', {lit(reservations or [])});"
        "seedSet('firewoodflow_inventory_settings', JSON.stringify({warnschwelleRM: 10}));"
    )


PRODUCT = {
    'id': 'prod-1', 'name': 'Buche kammergetrocknet', 'woodType': 'Buche', 'wood_type': 'Buche',
    'logLength': 33, 'dryness': 'ofentrocken', 'productType': 'Brennholz',
    'quantity': 10, 'initial_quantity': 10, 'unit': 'RM', 'price': 80, 'priceUnit': 'RM',
    'quantity_splits': {'33': {'quantity': 10}}, 'storage_location_index': None,
    'purchaseDate': '2026-12-01', 'notes': ''
}
CUSTOMER = {
    'id': 'cust-1', 'name': 'Kunde Test', 'address': 'Musterweg 12, 24103 Kiel',
    'phone': '', 'email': '', 'notes': '', 'deliveryCosts': 5, 'createdAt': '2026-12-01T10:00:00Z'
}


def open_page(browser, seed, viewport=None, mobile=False):
    ctx = browser.new_context(viewport=viewport or {'width': 1280, 'height': 900}, is_mobile=mobile, has_touch=mobile)
    page = ctx.new_page()
    dialogs = []
    page.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    page_errors = []
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    page.add_init_script(seed)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.main-content', timeout=15000)
    return ctx, page, dialogs, page_errors


def nav(page, text):
    # Inventar/Bestellungen/Kunden sind nur als Quick-Navigation-Kacheln im
    # Dashboard-View erreichbar: erst zurück zur Übersicht, dann Kachel klicken.
    page.locator('.nav-menu a:has-text("Übersicht")').first.click()
    page.wait_for_timeout(300)
    if text != 'Übersicht':
        page.locator(f'.nav-tile:has-text("{text}")').first.click()
        page.wait_for_timeout(400)


def reservation_storage(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_reservations') || '[]')")


def run_flow_tests(browser):
    seed = make_seed([PRODUCT], [CUSTOMER])
    ctx, page, dialogs, page_errors = open_page(browser, seed)
    last_dialog = lambda: dialogs[-1] if dialogs else ''

    def dialog_any(substr):
        return any(substr in d for d in dialogs)

    # --- A: Reservierung über Inventar-Karte anlegen ---
    nav(page, 'Inventar')
    stock_before = page.locator('.product-stock').first.inner_text()
    check('A0 Inventar zeigt Lagerbestand', '10.0 RM' in stock_before, stock_before)

    page.locator('.btn-reserve-mini').first.click()
    page.wait_for_selector('.modal-overlay:visible', timeout=5000)
    sel = page.locator('#reservationProductSelect')
    sel.select_option(label='Buche kammergetrocknet | Buche | 33 cm — verfügbar: 10.0 RM')
    page.wait_for_timeout(200)
    page.locator('#reservationProductQuantity').fill('3')
    page.locator('.modal-overlay:visible input[type="text"]').first.fill('Nebenhof')
    page.locator('.modal-overlay:visible button', has_text='Hinzufügen').click()
    page.wait_for_timeout(200)
    page.locator('.modal-overlay:visible button[type="submit"]').click()
    page.wait_for_timeout(500)
    check('A1 Reservierung angelegt (Alert)', dialog_any('Reservierung angelegt'), str(dialogs))

    badge = page.locator('.reservation-badge').first.inner_text()
    stock_after = page.locator('.product-stock').first.inner_text()
    check('A2 Karte zeigt Reserviert-Badge', '3.0 RM reserviert' in badge, badge)
    check('A3 Karte zeigt verfügbaren Bestand', '7.0 RM verfügbar' in stock_after, stock_after)

    # --- Dashboard-Darstellung ---
    nav(page, 'Übersicht')
    kpi = page.locator('.kpi-row .stat-card', has_text='Reserviert').first.inner_text()
    check('A4 KPI-Karte zeigt 3 RM', '3 RM' in kpi, kpi)
    check('A5 KPI-Karte zeigt 1 offene Reservierung', '1 offene Reservierung' in kpi, kpi)
    dash_row = page.locator('.reservation-dashboard-card .reservation-row').first.inner_text()
    check('A6 Dashboard listet Reservierung', 'Nebenhof' in dash_row and '3 RM' in dash_row, dash_row)

    # --- B: Bestellung über verfügbaren Bestand blockiert ---
    nav(page, 'Bestellungen')
    check('B0 Reservierungs-Panel sichtbar', page.locator('.reservations-panel').count() == 1)
    page.locator('.toolbar .btn-add', has_text='Neue Bestellung').click()
    page.wait_for_selector('.modal-overlay:visible', timeout=5000)
    page.locator('#orderProductSelect').select_option(label='Buche kammergetrocknet | Buche | 33 cm (Lager: 10.0 RM, verfügbar: 7.0 RM)')
    page.locator('#orderProductQuantity').fill('8')
    page.get_by_label('Mengeneinheit').select_option('RM')
    page.locator('.btn-add-product-full').click()
    page.wait_for_timeout(400)
    check('B1 Bestellung blockiert (Alert)', dialog_any('Nicht genügend verfügbarer Bestand') and dialog_any('Verfügbar: 7.0'), str(dialogs))
    # Modal schließen (Overlay-Klick)
    page.locator('.modal-overlay:visible').first.click(position={'x': 8, 'y': 8})
    page.wait_for_timeout(300)

    # --- C: Reservierung in Bestellung umwandeln ---
    nav(page, 'Übersicht')
    page.locator('.btn-reserve-convert').first.click()
    page.wait_for_timeout(500)
    banner = page.locator('.convert-banner').inner_text()
    check('C1 Umwandlungs-Banner im Bestell-Modal', 'löst die Reservierung' in banner and '3 RM' in banner, banner)
    item = page.locator('.order-items-editor .order-item-row').first.inner_text()
    check('C2 Position vorausgefüllt', 'Buche' in item and '3' in item, item)
    # Reservierung ohne Kundenkontext → Pflichtfelder im Bestell-Modal nachtragen
    page.locator('.modal-overlay:visible select').first.select_option(label='Kunde Test')
    page.wait_for_timeout(200)
    page.locator('.modal-overlay:visible textarea').first.fill('Musterweg 12, 24103 Kiel')
    page.locator('.modal-overlay:visible button[type="submit"]').click()
    page.wait_for_timeout(700)
    check('C3 Bestellung erstellt (Alert)', dialog_any('Bestellung erfolgreich erstellt'), str(dialogs))

    nav(page, 'Übersicht')
    kpi = page.locator('.kpi-row .stat-card', has_text='Reserviert').first.inner_text()
    check('C4 KPI zurück auf 0 RM', '0 RM' in kpi, kpi)
    check('C5 Reservierungs-Sektion ausgeblendet', page.locator('.reservation-dashboard-card').count() == 0)
    nav(page, 'Inventar')
    stock = page.locator('.product-stock').first.inner_text()
    check('C6 Bestand um 3 reduziert', '7.0 RM' in stock and 'reserviert' not in stock, stock)
    nav(page, 'Bestellungen')
    check('C7 Bestellung sichtbar', page.locator('.order-card').count() == 1)
    res = reservation_storage(page)
    check('C8 Reservierung status=umgewandelt', len(res) == 1 and res[0]['status'] == 'umgewandelt', json.dumps(res))

    # --- D: Freigeben (Stornieren) ---
    nav(page, 'Inventar')
    page.locator('.btn-reserve-mini').first.click()
    page.wait_for_selector('.modal-overlay:visible', timeout=5000)
    page.locator('#reservationProductSelect').select_option(label='Buche kammergetrocknet | Buche | 33 cm — verfügbar: 7.0 RM')
    page.wait_for_timeout(200)
    page.locator('#reservationProductQuantity').fill('2')
    page.locator('.modal-overlay:visible button', has_text='Hinzufügen').click()
    page.wait_for_timeout(200)
    page.locator('.modal-overlay:visible button[type="submit"]').click()
    page.wait_for_timeout(500)
    check('D1 Zweite Reservierung angelegt', dialog_any('Reservierung angelegt'), str(dialogs))
    nav(page, 'Bestellungen')
    page.locator('.btn-reserve-release').first.click()
    page.wait_for_timeout(500)
    check('D2 Freigabe bestätigt (Alert)', dialog_any('Reservierung freigegeben'), str(dialogs))
    check('D3 Panel leer nach Freigabe', page.locator('.reservations-panel').count() == 0)
    nav(page, 'Inventar')
    stock = page.locator('.product-stock').first.inner_text()
    check('D4 Bestand unverändert, keine Sperre', '7.0 RM' in stock and 'reserviert' not in stock, stock)
    res = reservation_storage(page)
    check('D5 Reservierung status=storniert', len(res) == 2 and res[1]['status'] == 'storniert', json.dumps(res))

    # --- E: Persistenz nach Reload ---
    page.reload(wait_until='networkidle')
    page.wait_for_selector('.main-content', timeout=15000)
    res = reservation_storage(page)
    check('E1 Reservierungen nach Reload erhalten', len(res) == 2, json.dumps(res))
    check('E2 Keine JS-Fehler im Ablauf', len(page_errors) == 0, '; '.join(page_errors[:3]))

    ctx.close()


def run_overflow_tests(browser):
    long_name = 'Buche Scheitholz-XL-SondereditionfuerdenWinterverkaufGmbH'
    long_customer = 'Landwirtschaftlicher BetriebNebenhofUndTochterKGaufTeileGmbH'
    p1 = dict(PRODUCT, name=long_name)
    p2 = dict(PRODUCT, id='prod-2', name='Anzündholz Kiefer klein', woodType='Kiefer', wood_type='Kiefer',
              logLength=25, quantity=4, initial_quantity=4, unit='RM', price=60)
    cust = dict(CUSTOMER, name=long_customer)
    res = [{
        'id': 'res-1', 'productId': 'prod-1', 'productName': long_name, 'woodType': 'Buche', 'logLength': 33,
        'productUnit': 'RM', 'customerId': '', 'customerName': long_customer,
        'quantity': 5.5, 'unit': 'RM', 'note': 'Abholung im Fruehjahr, Anzahlung zugesagt ueber WhatsApp vereinbart',
        'status': 'offen', 'createdAt': '2026-12-09T10:00:00Z', 'updatedAt': '2026-12-09T10:00:00Z'
    }]
    seed = make_seed([p1, p2], [cust], res)

    for width, height, mobile in [(320, 700, True), (390, 844, True), (768, 900, False), (1280, 900, False)]:
        ctx, page, dialogs, page_errors = open_page(browser, seed, viewport={'width': width, 'height': height}, mobile=mobile)

        def scan(label):
            # .navbar ausgenommen: Die Desktop-Navbar läuft bei 320px auch auf dem
            # Baseline-Stand (git HEAD) über — Altlast, kein Teil dieses Features.
            r = page.evaluate("""
                () => {
                  const W = document.documentElement.clientWidth;
                  const doc = document.documentElement;
                  const over = [];
                  for (const el of document.querySelectorAll('*')) {
                    if (el.closest('.navbar')) continue;
                    const b = el.getBoundingClientRect();
                    if (b.width > 0 && b.right > W + 1)
                      over.push(el.tagName + '.' + el.className + ' right=' + Math.round(b.right));
                  }
                  return {vw: W, scrollW: Math.max(doc.scrollWidth, document.body.scrollWidth), over: over.slice(0, 6)};
                }
            """)
            ok = r['scrollW'] <= r['vw'] + 1 and not r['over']
            check(f'Overflow {label} @{width}px', ok, f"scrollW={r['scrollW']} vw={r['vw']} over={r['over']}")

        nav(page, 'Übersicht')
        scan('Dashboard')
        nav(page, 'Inventar')
        scan('Inventar')
        nav(page, 'Bestellungen')
        scan('Bestellungen')

        # Reservierungs-Modal
        page.locator('.toolbar .btn-add-reserve').click()
        page.wait_for_timeout(400)
        scan('Reservierungs-Modal')
        page.locator('.modal-overlay:visible').first.click(position={'x': 8, 'y': 8})
        page.wait_for_timeout(200)

        # Produkt-Detail-Modal
        nav(page, 'Inventar')
        page.locator('.product-card').first.click()
        page.wait_for_timeout(400)
        scan('Produkt-Detail')
        page.locator('.modal-overlay:visible').first.click(position={'x': 8, 'y': 8})
        page.wait_for_timeout(200)

        # Bestell-Modal mit Reservierungs-Umwandlung
        nav(page, 'Bestellungen')
        page.locator('.btn-reserve-convert').first.click()
        page.wait_for_timeout(500)
        scan('Bestell-Modal (Umwandlung)')
        page.locator('.modal-overlay:visible').first.click(position={'x': 8, 'y': 8})

        check(f'Keine JS-Fehler @{width}px', len(page_errors) == 0, '; '.join(page_errors[:3]))
        ctx.close()


def main():
    # Server erreichbar?
    try:
        code = urllib.request.urlopen('http://127.0.0.1:8931/app-drive/dashboard.html', timeout=5).status
        assert code == 200
    except Exception as e:
        print('Server nicht erreichbar:', e)
        sys.exit(2)

    with sync_playwright() as p:
        browser = p.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            run_flow_tests(browser)
            run_overflow_tests(browser)
        finally:
            browser.close()

    failed = [r for r in results if not r[1]]
    print(f"\n=== {len(results) - len(failed)}/{len(results)} Tests bestanden ===")
    if failed:
        print('FEHLGESCHLAGEN:')
        for name, _, detail in failed:
            print(' -', name, ('— ' + detail if detail else ''))
        sys.exit(1)


if __name__ == '__main__':
    main()
