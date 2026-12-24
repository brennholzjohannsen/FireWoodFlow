#!/usr/bin/env python3
# E2E-Tests: Warteliste (Drive Edition)
# Läuft mit: ~/tools/pool-scraper-venv/bin/python3 tests/test_waitlist.py
# Server: python3 -m http.server 8931 --bind 127.0.0.1  (aus Repo-Root)
import sys
import urllib.parse
import urllib.request

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed

BASE = 'http://127.0.0.1:8931/app-drive/dashboard.html'
CUST = dict(CUSTOMER, name='Anna Warteliste', phone='0431 987654')

results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail and not cond else ''))


def stored(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_waitlist') || '[]')")


def open_app(browser, width=1280, mobile=False):
    ctx = browser.new_context(viewport={'width': width, 'height': 900}, is_mobile=mobile, has_touch=mobile)
    page = ctx.new_page()
    dialogs, errors, extra_pages = [], [], []
    page.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    page.on('pageerror', lambda e: errors.append(str(e)))
    ctx.on('page', lambda p: extra_pages.append(p))
    page.add_init_script(make_seed([PRODUCT], [CUST]))
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.main-content', timeout=15000)
    return ctx, page, dialogs, errors, extra_pages


def open_waitlist(page):
    page.locator('.nav-tile:has-text("Warteliste")').first.click()
    page.wait_for_timeout(400)


def rows(page):
    return page.locator('.waitlist-rows .waitlist-row')


def row(page, name):
    return rows(page).filter(has_text=name)


def add_entry(page, name, phone, product, qty=1, unit='RM', note='', customer=None, product_id=None):
    page.get_by_role('button', name='Neuer Eintrag').click()
    page.wait_for_timeout(300)
    modal = page.locator('.modal-overlay:visible')
    if customer:
        modal.locator('#waitlistCustomer').select_option(label=customer)
        page.wait_for_timeout(200)
    if product_id:
        modal.locator('#waitlistProduct').select_option(value=product_id)
        page.wait_for_timeout(200)
        modal.locator('#waitlistProductName').fill(product)
    else:
        modal.locator('#waitlistProductName').fill(product)
    modal.locator('#waitlistName').fill(name)
    modal.locator('#waitlistPhone').fill(phone)
    modal.locator('#waitlistQuantity').fill(str(qty))
    modal.locator('#waitlistUnit').select_option(unit)
    if note:
        modal.locator('#waitlistNote').fill(note)
    modal.get_by_role('button', name='Eintrag speichern').click()
    page.wait_for_timeout(400)


def run_desktop(browser):
    ctx, page, dialogs, errors, extra_pages = open_app(browser)
    try:
        tile = page.locator('.nav-tile:has-text("Warteliste")')
        check('Warteliste-Kachel auf der Übersicht', tile.count() == 1)
        check('Kein Badge ohne Einträge', page.locator('.nav-tile .tile-badge').count() == 0)

        open_waitlist(page)
        expect(page.locator('.page-header h1')).to_contain_text('Warteliste')
        check('Leerer Zustand wird angezeigt',
              'Niemand wartet gerade auf Ware.' in page.locator('.empty-state').inner_text())

        # --- Eintrag mit bestehendem Kunden + Produktbezug ---
        page.get_by_role('button', name='Neuer Eintrag').click()
        page.wait_for_timeout(300)
        modal = page.locator('.modal-overlay:visible')
        modal.locator('#waitlistCustomer').select_option(label=CUST['name'])
        page.wait_for_timeout(200)
        check('Kundenauswahl übernimmt Name', modal.locator('#waitlistName').input_value() == CUST['name'])
        check('Kundenauswahl übernimmt Telefon', modal.locator('#waitlistPhone').input_value() == CUST['phone'])
        modal.locator('#waitlistProduct').select_option(value=PRODUCT['id'])
        page.wait_for_timeout(200)
        check('Produktauswahl übernimmt Produktname', modal.locator('#waitlistProductName').input_value() == PRODUCT['name'])
        check('Produktauswahl übernimmt Einheit', modal.locator('#waitlistUnit').input_value() == PRODUCT['unit'])
        modal.locator('#waitlistQuantity').fill('2.5')
        modal.locator('#waitlistNote').fill('Bitte anrufen')
        modal.get_by_role('button', name='Eintrag speichern').click()
        page.wait_for_timeout(400)

        check('Modal schließt nach Speichern', page.locator('.modal-overlay:visible').count() == 0)
        check('Eintrag wird gelistet', rows(page).count() == 1, str(rows(page).all_inner_texts()))
        text = row(page, CUST['name']).inner_text()
        check('Zeile zeigt Menge + Produkt', '2.5 RM' in text and PRODUCT['name'] in text, text)
        check('Zeile zeigt Notiz + Status Offen', 'Bitte anrufen' in text and 'Offen' in text, text)
        check('Telefonnummer sichtbar', CUST['phone'] in text, text)
        data = stored(page)
        check('localStorage: ein Eintrag', len(data) == 1, str(data))
        entry = data[0] if data else {}
        check('localStorage: Felder korrekt',
              entry.get('status') == 'offen' and entry.get('productId') == PRODUCT['id']
              and entry.get('quantity') == 2.5 and entry.get('customerId') == CUST['id'], str(entry))

        # --- Eintrag als Freitext ---
        add_entry(page, 'Bernd Frei', '0170 5551234', 'Kiefer 25 cm', qty=5, unit='FM', note='Abholung Samstag')
        check('Zweiter Eintrag (Freitext) gelistet', rows(page).count() == 2, str(rows(page).all_inner_texts()))
        check('Freitext-Eintrag ohne Produktbezug',
              stored(page)[1].get('productId') == '' and stored(page)[1].get('productName') == 'Kiefer 25 cm',
              str(stored(page)[1]))

        # --- Sortierung: ältester Wunsch zuerst ---
        texts = rows(page).all_inner_texts()
        check('Ältester Eintrag steht oben', CUST['name'] in texts[0] and 'Bernd Frei' in texts[1], str(texts))

        # --- WhatsApp-Link ---
        wa = row(page, 'Bernd Frei').locator('a.btn-waitlist-wa')
        href = wa.get_attribute('href') or ''
        check('WhatsApp-Link nutzt wa.me mit +49', href.startswith('https://wa.me/491705551234?text='), href[:80])
        msg = urllib.parse.unquote_plus(href.split('text=')[1]) if 'text=' in href else ''
        check('WhatsApp-Text enthält Produkt + Menge', 'Kiefer 25 cm' in msg and '5 FM' in msg, msg[:120])
        call = row(page, 'Bernd Frei').locator('a.btn-waitlist-call')
        check('Anruf-Link nutzt tel: mit +49', (call.get_attribute('href') or '') == 'tel:+491705551234',
              call.get_attribute('href') or '')

        wa.click()
        page.wait_for_timeout(700)
        check('WhatsApp-Klick markiert als kontaktiert', 'Kontaktiert' in row(page, 'Bernd Frei').inner_text(),
              row(page, 'Bernd Frei').inner_text())
        check('Kontaktiert-Zeitstempel gesetzt', bool(stored(page)[1].get('contactedAt')))
        for p in extra_pages:
            try:
                p.close()
            except Exception:
                pass

        # --- Persistenz + Badge ---
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.main-content', timeout=15000)
        badge = page.locator('.nav-tile .tile-badge')
        check('Badge zeigt offene Einträge', badge.count() == 1 and badge.inner_text().strip() == '2',
              badge.inner_text() if badge.count() else 'kein Badge')
        open_waitlist(page)
        check('Einträge überstehen Reload', rows(page).count() == 2, str(rows(page).all_inner_texts()))
        check('Kontaktiert-Status übersteht Reload', 'Kontaktiert' in row(page, 'Bernd Frei').inner_text())

        # --- Filter ---
        page.locator('.view-waitlist select.filter-select').select_option('erledigt')
        page.wait_for_timeout(300)
        check('Filter Erledigt: leer', rows(page).count() == 0 and 'Keine Einträge vorhanden.' in page.inner_text('.view-waitlist'))
        page.locator('.view-waitlist select.filter-select').select_option('alle')
        page.wait_for_timeout(300)
        check('Filter Alle: zwei Einträge', rows(page).count() == 2)
        page.locator('.view-waitlist select.filter-select').select_option('offen')
        page.wait_for_timeout(300)

        # --- Erledigt / Wieder öffnen ---
        row(page, CUST['name']).get_by_role('button', name='✓ Erledigt').click()
        page.wait_for_timeout(300)
        check('Erledigter Eintrag verschwindet aus Offen', rows(page).count() == 1, str(rows(page).all_inner_texts()))
        check('Erledigt in localStorage vermerkt', stored(page)[0].get('status') == 'erledigt', str(stored(page)[0]))
        page.locator('.view-waitlist select.filter-select').select_option('erledigt')
        page.wait_for_timeout(300)
        done_row = row(page, CUST['name'])
        check('Filter Erledigt zeigt den Eintrag', done_row.count() == 1, str(rows(page).all_inner_texts()))
        check('Erledigt-Chip sichtbar', 'Erledigt' in done_row.inner_text(), done_row.inner_text())
        done_row.get_by_role('button', name='↺ Öffnen').click()
        page.wait_for_timeout(300)
        check('Wieder öffnen entfernt aus Erledigt', rows(page).count() == 0)
        page.locator('.view-waitlist select.filter-select').select_option('offen')
        page.wait_for_timeout(300)
        check('Nach Wieder-Öffnen wieder in Offen', rows(page).count() == 2, str(rows(page).all_inner_texts()))

        # --- Bearbeiten ---
        row(page, 'Bernd Frei').locator('button.btn-reserve-edit').click()
        page.wait_for_timeout(300)
        modal = page.locator('.modal-overlay:visible')
        check('Bearbeiten füllt Formular vor', modal.locator('#waitlistName').input_value() == 'Bernd Frei'
              and modal.locator('#waitlistQuantity').input_value() == '5', modal.locator('#waitlistQuantity').input_value())
        modal.locator('#waitlistQuantity').fill('7')
        modal.locator('#waitlistNote').fill('Abholung Samstag 10 Uhr')
        modal.get_by_role('button', name='Änderungen speichern').click()
        page.wait_for_timeout(400)
        text = row(page, 'Bernd Frei').inner_text()
        check('Änderung sichtbar', '7 FM' in text and 'Abholung Samstag 10 Uhr' in text, text)
        check('Änderung in localStorage', any(w.get('quantity') == 7 for w in stored(page)), str(stored(page)))
        check('Bearbeiten legt keinen zweiten Eintrag an', len(stored(page)) == 2, str(len(stored(page))))

        # --- Warteliste im Produktdetail ---
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        page.locator('.nav-tile:has-text("Inventar")').first.click()
        page.wait_for_timeout(400)
        page.locator('.product-card').first.click()
        page.wait_for_timeout(500)
        pm = page.locator('.modal-overlay:visible').last
        check('Produktdetail zeigt Warteliste', 'Warteliste (1)' in pm.inner_text(), pm.inner_text()[:200])
        check('Produktdetail nennt wartenden Kunden', CUST['name'] in pm.inner_text())
        pm.locator('.modal-close').first.click()
        page.wait_for_timeout(300)

        # --- Löschen ---
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        open_waitlist(page)
        row(page, 'Bernd Frei').locator('button.btn-reserve-release').click()
        page.wait_for_timeout(400)
        check('Löschen entfernt Zeile', rows(page).count() == 1, str(rows(page).all_inner_texts()))
        check('Löschen entfernt aus localStorage', len(stored(page)) == 1, str(stored(page)))
        check('Lösch-Rückfrage gestellt', any('wirklich löschen' in d for d in dialogs), str(dialogs[-3:]))

        check('Keine JS-Fehler', len(errors) == 0, '; '.join(errors[:3]))
    finally:
        ctx.close()


def run_mobile(browser, width):
    ctx, page, dialogs, errors, _ = open_app(browser, width=width, mobile=True)
    try:
        tiles = page.locator('.nav-tile')
        boxes = [tiles.nth(i).bounding_box() for i in range(tiles.count())]
        check(f'{width}px: fünf Kacheln', tiles.count() == 5, str(tiles.count()))
        check(f'{width}px: Kachelraster 2 Spalten',
              len(boxes) == 5 and abs(boxes[0]['y'] - boxes[1]['y']) < 2 and abs(boxes[2]['y'] - boxes[3]['y']) < 2
              and boxes[2]['y'] > boxes[0]['y'], str(boxes))
        open_waitlist(page)
        add_entry(page, 'Mobile Kundin', '0170 1112223', 'Buche 33 cm', qty=1.5, unit='RM', note='Mobil angelegt')
        check(f'{width}px: Eintrag auf Mobile angelegt', rows(page).count() == 1, str(rows(page).all_inner_texts()))
        check(f'{width}px: kein horizontales Überlaufen',
              page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        btn = row(page, 'Mobile Kundin').locator('a.btn-waitlist-call')
        box = btn.bounding_box()
        check(f'{width}px: Aktions-Buttons mind. 44px hoch', box is not None and box['height'] >= 44 - 1,
              str(box))
        check(f'{width}px: keine JS-Fehler', len(errors) == 0, '; '.join(errors[:3]))
    finally:
        ctx.close()


def main():
    try:
        code = urllib.request.urlopen(BASE, timeout=5).status
        assert code == 200
    except Exception as e:
        print('Server nicht erreichbar:', e)
        sys.exit(2)

    with sync_playwright() as p:
        browser = p.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            run_desktop(browser)
            for width in (390, 320):
                run_mobile(browser, width)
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
