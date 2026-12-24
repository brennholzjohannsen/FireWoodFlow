#!/usr/bin/env python3
# E2E-Tests: Firmenname im WhatsApp-Bestätigungstext (Drive Edition)
# Läuft mit: ~/tools/pool-scraper-venv/bin/python3 tests/test_whatsapp_text.py
# Server: python3 -m http.server 8931 --bind 127.0.0.1  (aus Repo-Root)
import json
import os
import sys
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8931/app-drive/dashboard.html'
EXE = '/home/hermes/.cache/camoufox/browsers/official/156.0.1-beta.36-72637885/camoufox'
ENV = {'LD_LIBRARY_PATH': os.path.expanduser('~/tools/gtk-debs/root/usr/lib/x86_64-linux-gnu')}

results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail and not cond else ''))


def lit(v):
    return "'" + json.dumps(v, ensure_ascii=False).replace('\\', '\\\\').replace("'", "\\'") + "'"


PRODUCT = {
    'id': 'p1', 'name': 'Buche kammergetrocknet', 'woodType': 'Buche', 'logLength': 33,
    'productType': 'Brennholz', 'dryness': 'ofentrocken', 'quantity': 10, 'unit': 'RM',
    'price': 80, 'priceUnit': 'RM', 'quantity_splits': {'33': {'quantity': 10}},
    'storage_location_index': None,
}
CUSTOMER = {
    'id': 'c1', 'name': 'Max Mustermann', 'address': 'Musterweg 1, 24103 Kiel',
    'phone': '+49 171 1234567', 'deliveryCosts': 5,
}
ORDER = {
    'id': 'o1', 'customerId': 'c1', 'customerName': 'Max Mustermann',
    'items': [{'quantity': 2, 'unit': 'RM', 'productName': 'Buche kammergetrocknet',
               'logLength': 33, 'pricePerUnit': 80, 'woodType': 'Buche'}],
    'total': 165.0, 'deliveryCosts': 5.0, 'deliveryDate': '2026-12-30', 'deliveryTime': '10:00',
    'deliveryAddress': 'Musterweg 1, 24103 Kiel', 'fulfillmentMethod': 'delivery',
    'status': 'offen', 'createdAt': '2026-12-24T10:00:00Z',
}
DEFAULT_TPL = ('Hallo {customer_name},\n\nvielen Dank für Ihre Bestellung bei FireWoodFlow!\n\n'
               '📦 **Bestellübersicht**:\n{items}\n\n💰 **Gesamtsumme**: {total} (inkl. {delivery_costs} Lieferkosten)\n\n'
               '📅 **Lieferdatum**: {delivery_date}\n📍 **Lieferadresse**: {delivery_address}\n\n'
               'Bei Fragen antworten Sie einfach auf diese Nachricht.\n\nMit freundlichen Grüßen,\nIhr FireWoodFlow Team')

NAV = """() => {
    document.querySelector('.nav-menu a').click();
}"""


def make_seed(company):
    return (
        "const seedSet = (k, v) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); };"
        f"seedSet('firewoodflow_products', {lit([PRODUCT])});"
        f"seedSet('firewoodflow_customers', {lit([CUSTOMER])});"
        f"seedSet('firewoodflow_orders', {lit([ORDER])});"
        "seedSet('firewoodflow_inventory_settings', JSON.stringify({warnschwelleRM: 10}));"
        f"seedSet('firewoodflow_company', {lit(company)});"
    )


def open_page(browser, company):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
    page = ctx.new_page()
    dialogs = []
    errors = []
    page.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(make_seed(company))
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_selector('.main-content', timeout=20000)
    page.wait_for_timeout(400)
    return ctx, page, dialogs, errors


def goto_view(page, view):
    page.locator('.nav-menu a:has-text("Übersicht")').first.click()
    page.wait_for_timeout(300)
    if view == 'Übersicht':
        return
    tile = page.locator(f'.nav-tile:has-text("{view}")')
    if tile.count() > 0:
        tile.first.click()
    else:
        page.locator(f'.nav-menu a:has-text("{view}")').first.click()
    page.wait_for_timeout(500)


def whatsapp_text(ctx, page):
    """Klick auf 'WhatsApp Bestätigung' → Text aus der geöffneten wa.me-URL."""
    pages = []
    on_page = lambda p: pages.append(p)
    ctx.on('page', on_page)
    goto_view(page, 'Bestellungen')
    page.locator('.btn-whatsapp').first.click()
    page.wait_for_timeout(700)
    ctx.remove_listener('page', on_page)
    if not pages:
        return None
    url = pages[0].url
    pages[0].close()
    if 'text=' not in url:
        return None
    return urllib.parse.unquote_plus(url.split('text=')[1].split('&type=')[0])


def test_default_template_uses_company_name(browser):
    ctx, page, dialogs, errors = open_page(
        browser, {'name': 'Brennholz Johannsen', 'whatsappConfirmationTemplate': DEFAULT_TPL})
    try:
        msg = whatsapp_text(ctx, page) or ''
        check('A1 Standardvorlage nutzt neuen Firmennamen',
              'bei Brennholz Johannsen!' in msg and 'Ihr Brennholz Johannsen Team' in msg, msg[:200])
        check('A2 Kein "FireWoodFlow" mehr im Text', 'FireWoodFlow' not in msg, msg[:200])
    finally:
        ctx.close()


def test_old_name_in_template_is_migrated(browser):
    old_tpl = DEFAULT_TPL.replace('FireWoodFlow', 'Alter Firmenname')
    ctx, page, dialogs, errors = open_page(
        browser, {'name': 'Brennholz Johannsen', 'whatsappConfirmationTemplate': old_tpl})
    try:
        stored = json.loads(page.evaluate("() => localStorage.getItem('firewoodflow_company')") or '{}')
        msg = whatsapp_text(ctx, page) or ''
        check('B1 Vorlage mit fest eingetragenem Firmennamen wird migriert',
              'bei Brennholz Johannsen!' in msg and 'Ihr Brennholz Johannsen Team' in msg, msg[:200])
        check('B2 Platzhalter {company_name} in der Vorlage', '{company_name}' in (stored.get('whatsappConfirmationTemplate') or ''),
              str(stored.get('whatsappConfirmationTemplate'))[:120])
    finally:
        ctx.close()


def test_change_company_name_in_settings(browser):
    old_tpl = DEFAULT_TPL.replace('FireWoodFlow', 'Brennholz Johannsen')
    ctx, page, dialogs, errors = open_page(
        browser, {'name': 'Brennholz Johannsen', 'whatsappConfirmationTemplate': old_tpl})
    try:
        goto_view(page, 'Einstellungen')
        field = page.locator('#companyName')
        field.fill('Brennholz Muster GmbH')
        field.press('Tab')
        page.wait_for_timeout(400)
        stored = json.loads(page.evaluate("() => localStorage.getItem('firewoodflow_company')") or '{}')
        check('C1 Firmenname gespeichert', stored.get('name') == 'Brennholz Muster GmbH', str(stored.get('name')))
        msg = whatsapp_text(ctx, page) or ''
        check('C2 Text nutzt den geänderten Firmennamen',
              'bei Brennholz Muster GmbH!' in msg and 'Ihr Brennholz Muster GmbH Team' in msg, msg[:200])
        check('C3 Kein alter Firmenname mehr im Text', 'Brennholz Johannsen' not in msg, msg[:200])
    finally:
        ctx.close()


def test_reset_template(browser):
    ctx, page, dialogs, errors = open_page(
        browser, {'name': 'Brennholz Johannsen', 'whatsappConfirmationTemplate': 'Kaputte Vorlage'})
    try:
        goto_view(page, 'Einstellungen')
        page.locator('.btn-reset-whatsapp-template').click()
        page.wait_for_timeout(400)
        stored = json.loads(page.evaluate("() => localStorage.getItem('firewoodflow_company')") or '{}')
        tpl = stored.get('whatsappConfirmationTemplate') or ''
        check('D1 Reset stellt Standardvorlage mit {company_name} her',
              '{company_name}' in tpl and tpl.startswith('Hallo {customer_name}'), tpl[:80])
        msg = whatsapp_text(ctx, page) or ''
        check('D2 Text enthält Firmennamen', 'bei Brennholz Johannsen!' in msg, msg[:200])
    finally:
        ctx.close()


def main():
    try:
        code = urllib.request.urlopen('http://127.0.0.1:8931/app-drive/dashboard.html', timeout=5).status
        assert code == 200
    except Exception as e:
        print('Server nicht erreichbar:', e)
        sys.exit(2)

    with sync_playwright() as p:
        browser = p.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            test_default_template_uses_company_name(browser)
            test_old_name_in_template_is_migrated(browser)
            test_change_company_name_in_settings(browser)
            test_reset_template(browser)
        finally:
            browser.close()

    failed = [r for r in results if not r[1]]
    print(f'\n=== {len(results) - len(failed)}/{len(results)} Tests bestanden ===')
    if failed:
        print('FEHLGESCHLAGEN:')
        for name, _, detail in failed:
            print(' -', name, ('— ' + detail if detail else ''))
        sys.exit(1)


if __name__ == '__main__':
    main()
