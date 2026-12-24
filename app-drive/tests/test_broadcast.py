#!/usr/bin/env python3
# E2E-Tests: Rundruf (WhatsApp-Werbung nur mit Einwilligung) – Drive Edition
# Läuft mit: ~/tools/pool-scraper-venv/bin/python3 tests/test_broadcast.py
# Server: python3 -m http.server 8931 --bind 127.0.0.1  (aus Repo-Root)
import sys
import urllib.parse
import urllib.request

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed

BASE = 'http://127.0.0.1:8931/app-drive/dashboard.html'
COMPANY = 'Brennholz Johannsen'

CUST_OK = dict(CUSTOMER, id='cust-1', name='Anna Ja', phone='0431 987654',
               broadcastConsent=True, broadcastConsentAt='2026-12-10', broadcastConsentMethod='whatsapp')
CUST_OK2 = dict(CUSTOMER, id='cust-2', name='Erik Auchja', phone='0170 4445556',
                broadcastConsent=True, broadcastConsentAt='2026-12-11', broadcastConsentMethod='email')
CUST_NO_CONSENT = dict(CUSTOMER, id='cust-3', name='Bernd Nein', phone='0170 1112223')
CUST_NO_PHONE = dict(CUSTOMER, id='cust-4', name='Clara OhneTelefon', phone='',
                     broadcastConsent=True, broadcastConsentAt='2026-12-11')
CUST_REVOKED = dict(CUSTOMER, id='cust-5', name='Dieter Widerrufen', phone='0170 3334445',
                    broadcastConsent=False, broadcastConsentRevokedAt='2026-11-01T10:00:00Z')

results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail and not cond else ''))


def seed_script():
    return (make_seed([PRODUCT], [CUST_OK, CUST_OK2, CUST_NO_CONSENT, CUST_NO_PHONE, CUST_REVOKED])
            + f"seedSet('firewoodflow_company', JSON.stringify({{name: '{COMPANY}'}}));")


def stored_customers(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_customers') || '[]')")


def stored_customer(page, customer_id):
    return next((c for c in stored_customers(page) if c.get('id') == customer_id), {})


def open_app(browser, width=1280, mobile=False):
    ctx = browser.new_context(viewport={'width': width, 'height': 900}, is_mobile=mobile, has_touch=mobile)
    page = ctx.new_page()
    dialogs, errors, extra_pages = [], [], []
    # Bestätigung ohne Abmelde-Hinweis ablehnen, alles andere annehmen
    page.on('dialog', lambda d: (dialogs.append(d.message),
                                 d.dismiss() if 'Abmelde-Hinweis' in d.message else d.accept()))
    page.on('pageerror', lambda e: errors.append(str(e)))
    ctx.on('page', lambda p: extra_pages.append(p))
    page.add_init_script(seed_script())
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.main-content', timeout=15000)
    return ctx, page, dialogs, errors, extra_pages


def open_broadcast(page):
    page.locator('.nav-tile:has-text("Rundruf")').first.click()
    page.wait_for_timeout(400)


def recipient(page, name):
    return page.locator('.broadcast-recipient').filter(has_text=name)


def last_page_url(extra_pages):
    for p in reversed(extra_pages):
        try:
            return p.url
        except Exception:
            continue
    return ''


def wa_parts(url):
    # wa.me/<nummer>?text=… oder Redirect auf api.whatsapp.com/send/?phone=…&text=…
    parsed = urllib.parse.urlparse(url or '')
    qs = urllib.parse.parse_qs(parsed.query)
    phone = (qs.get('phone') or [''])[0]
    if not phone and parsed.netloc.endswith('wa.me'):
        phone = parsed.path.lstrip('/')
    return phone, (qs.get('text') or [''])[0]


def close_extra_pages(extra_pages):
    for p in extra_pages:
        try:
            p.close()
        except Exception:
            pass
    extra_pages.clear()


def run_desktop(browser):
    ctx, page, dialogs, errors, extra_pages = open_app(browser)
    try:
        # ---------- Kachel + leerer Zustand ----------
        check('Fünf Kacheln auf der Übersicht', page.locator('.nav-tile').count() == 5)
        tile = page.locator('.nav-tile:has-text("Rundruf")')
        check('Rundruf-Kachel auf der Übersicht', tile.count() == 1)

        open_broadcast(page)
        expect(page.locator('.page-header h1')).to_contain_text('Rundruf')
        check('Hinweis auf Einwilligungspflicht sichtbar',
              'Einwilligung' in page.locator('.broadcast-notice').inner_text())

        # ---------- Empfängerliste: nur Kunden mit Einwilligung + Telefon ----------
        names = page.locator('.broadcast-recipient-name').all_inner_texts()
        check('Nur Kunden mit Einwilligung gelistet (2)',
              sorted(names) == ['Anna Ja', 'Erik Auchja'], str(names))
        check('Kunde ohne Einwilligung fehlt', 'Bernd Nein' not in names, str(names))
        check('Widerrufener Kunde fehlt', 'Dieter Widerrufen' not in names, str(names))
        check('Kunde ohne Telefon fehlt in Liste', 'Clara OhneTelefon' not in names, str(names))
        check('Hinweis auf Kunden ohne Telefon',
              '1 Kunde(n) mit Einwilligung haben keine Telefonnummer' in page.locator('.view-broadcast').inner_text())
        check('Metadaten zeigen Einwilligungsdatum',
              'Einwilligung seit 10.12.2026' in recipient(page, 'Anna Ja').inner_text(),
              recipient(page, 'Anna Ja').inner_text())
        check('Start-Zähler: 0 von 2 ausgewählt',
              page.locator('.broadcast-selected-count').inner_text().strip() == '0 von 2 ausgewählt',
              page.locator('.broadcast-selected-count').inner_text())
        check('Start-Button ohne Auswahl deaktiviert', page.locator('.broadcast-start').is_disabled())
        check('Auswahl-aufheben initial deaktiviert', page.locator('.btn-clear-selection').is_disabled())

        # ---------- Nachricht + Vorlage ----------
        page.locator('.btn-insert-template').click()
        page.wait_for_timeout(300)
        msg = page.locator('#broadcastMessage').input_value()
        check('Vorlage eingesetzt mit Platzhaltern', '{customer_name}' in msg and 'STOP' in msg, msg[:120])
        check('Kein Warnhinweis bei Vorlage mit STOP', page.locator('.broadcast-warning').count() == 0)
        preview = page.locator('.broadcast-preview-text').first.inner_text()
        check('Vorschau ersetzt Kundenname', 'Hallo Anna Ja,' in preview, preview[:120])
        check('Vorschau ersetzt Firmenname', COMPANY in preview, preview[:200])
        check('Vorschau enthält keinen Platzhalter mehr',
              '{customer_name}' not in preview and '{company_name}' not in preview, preview[:200])

        # ---------- Auswahl ----------
        recipient(page, 'Anna Ja').locator('input.broadcast-recipient-check').check()
        page.wait_for_timeout(200)
        check('Einzelauswahl zählt 1 von 2',
              page.locator('.broadcast-selected-count').inner_text().strip() == '1 von 2 ausgewählt')
        check('Ausgewählte Zeile markiert',
              'broadcast-recipient-selected' in (recipient(page, 'Anna Ja').get_attribute('class') or ''))
        check('Start-Button mit Auswahl aktiv', not page.locator('.broadcast-start').is_disabled())

        page.locator('.btn-select-all').click()
        page.wait_for_timeout(200)
        check('Alle auswählen setzt 2 von 2',
              page.locator('.broadcast-selected-count').inner_text().strip() == '2 von 2 ausgewählt')
        page.locator('.btn-clear-selection').click()
        page.wait_for_timeout(200)
        check('Auswahl aufheben setzt 0 von 2',
              page.locator('.broadcast-selected-count').inner_text().strip() == '0 von 2 ausgewählt')
        recipient(page, 'Anna Ja').locator('input.broadcast-recipient-check').check()
        page.wait_for_timeout(200)

        # ---------- Fehlender Abmelde-Hinweis ----------
        page.locator('#broadcastMessage').fill('Hallo {customer_name},\n\n{company_name}: frische Ware da!')
        page.locator('#broadcastMessage').blur()
        page.wait_for_timeout(300)
        check('Warnung bei fehlendem Abmelde-Hinweis', page.locator('.broadcast-warning').count() == 1)
        page.locator('.broadcast-start').click()
        page.wait_for_timeout(400)
        check('Rückfrage bei fehlendem Abmelde-Hinweis gestellt',
              any('Abmelde-Hinweis' in d for d in dialogs), str(dialogs[-3:]))
        check('Ohne Bestätigung startet der Rundruf nicht', page.locator('.broadcast-run').count() == 0)

        page.locator('.btn-append-optout').click()
        page.wait_for_timeout(300)
        msg = page.locator('#broadcastMessage').input_value()
        check('Abmeldehinweis angehängt', 'STOP' in msg and msg.startswith('Hallo {customer_name},'), msg[-120:])
        check('Warnung verschwindet nach Anhängen', page.locator('.broadcast-warning').count() == 0)

        # ---------- Rundruf starten: Anna ----------
        page.locator('.broadcast-start').click()
        page.wait_for_timeout(400)
        check('Rundruf-Ansicht läuft', page.locator('.broadcast-run').count() == 1)
        run_text = page.locator('.broadcast-run').inner_text()
        check('Fortschritt 1 von 1', '1 von 1' in run_text, run_text[:120])
        check('Aktueller Kunde wird angezeigt', 'Anna Ja' in run_text and '0431 987654' in run_text, run_text[:200])
        check('Laufende Vorschau ersetzt Platzhalter',
              'Hallo Anna Ja,' in page.locator('.broadcast-run .broadcast-preview-text').inner_text())

        page.locator('.broadcast-run-send').click()
        page.wait_for_timeout(900)
        phone, wa_text = wa_parts(last_page_url(extra_pages))
        check('WhatsApp-Link mit Nummer (+49) geöffnet', phone == '49431987654', phone)
        check('WhatsApp-Text personalisiert', 'Hallo Anna Ja,' in wa_text and '{customer_name}' not in wa_text, wa_text[:120])
        check('WhatsApp-Text nennt Firma', COMPANY in wa_text, wa_text[-160:])
        check('WhatsApp-Text enthält Abmeldehinweis', 'STOP' in wa_text, wa_text[-120:])
        check('Gesendet-Zeitstempel in localStorage', bool(stored_customer(page, 'cust-1').get('broadcastLastSentAt')),
              str(stored_customer(page, 'cust-1')))
        check('Abschluss-Ansicht sichtbar', page.locator('.broadcast-finished').count() == 1)
        check('Abschluss nennt bearbeitete Kunden', '1 Kunden bearbeitet' in page.locator('.broadcast-finished').inner_text())
        close_extra_pages(extra_pages)

        page.locator('.broadcast-finished .btn-submit').click()
        page.wait_for_timeout(300)
        check('Neuer Rundruf zeigt wieder Formular', page.locator('#broadcastMessage').count() == 1
              and page.locator('.broadcast-run').count() == 0)
        check('Zuletzt-gesendet in Empfängerzeile',
              'zuletzt' in recipient(page, 'Anna Ja').inner_text(), recipient(page, 'Anna Ja').inner_text())

        # ---------- Zwei Empfänger: Überspringen + Abbrechen ----------
        page.locator('.btn-select-all').click()
        page.wait_for_timeout(200)
        page.locator('.broadcast-start').click()
        page.wait_for_timeout(400)
        check('Queue 1 von 2', '1 von 2' in page.locator('.broadcast-run').inner_text())
        page.locator('.broadcast-run-send').click()
        page.wait_for_timeout(700)
        check('Queue springt auf 2 von 2', '2 von 2' in page.locator('.broadcast-run').inner_text(),
              page.locator('.broadcast-run').inner_text()[:120])
        check('Zweiter Kunde ist Erik', 'Erik Auchja' in page.locator('.broadcast-run').inner_text())
        close_extra_pages(extra_pages)
        page.locator('.broadcast-run-actions .btn-edit').click()
        page.wait_for_timeout(400)
        check('Überspringen beendet den Rundruf', page.locator('.broadcast-finished').count() == 1)
        check('Übersprungener Kunde bleibt ohne Sende-Stempel',
              not stored_customer(page, 'cust-2').get('broadcastLastSentAt'), str(stored_customer(page, 'cust-2')))
        check('Abgeschlossene Queue zählt 2 Kunden',
              '2 Kunden bearbeitet' in page.locator('.broadcast-finished').inner_text())
        page.locator('.broadcast-finished .btn-submit').click()
        page.wait_for_timeout(300)

        page.locator('.btn-select-all').click()
        page.wait_for_timeout(200)
        page.locator('.broadcast-start').click()
        page.wait_for_timeout(400)
        page.locator('.broadcast-run-actions .btn-delete').click()
        page.wait_for_timeout(400)
        check('Abbrechen beendet den Rundruf', page.locator('.broadcast-run').count() == 0
              and page.locator('.broadcast-finished').count() == 0)
        check('Abbrechen stellt Formular wieder her', page.locator('#broadcastMessage').count() == 1)

        # ---------- Entwurf übersteht Reload ----------
        page.locator('#broadcastMessage').fill('Hallo {customer_name},\n\nEntwurf mit STOP.')
        page.locator('#broadcastMessage').blur()
        page.wait_for_timeout(400)
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.main-content', timeout=15000)
        open_broadcast(page)
        check('Nachricht-Entwurf übersteht Reload',
              'Entwurf mit STOP.' in page.locator('#broadcastMessage').input_value(),
              page.locator('#broadcastMessage').input_value()[:80])

        # ---------- Einwilligungs-Vorlage anpassen + zurücksetzen ----------
        page.locator('.broadcast-consent-details summary').click()
        page.wait_for_timeout(300)
        tpl = page.locator('#broadcastConsentTemplate')
        check('Einwilligungs-Vorlage zeigt Standardtext',
              'antworten Sie bitte einfach mit „JA“' in tpl.input_value(), tpl.input_value()[:120])
        tpl.fill('Eigene Vorlage für {customer_name} – STOP zum Abbestellen.')
        tpl.blur()
        page.wait_for_timeout(400)
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.main-content', timeout=15000)
        page.locator('.nav-tile:has-text("Kunden")').first.click()
        page.wait_for_timeout(400)
        card = page.locator('.customer-card').filter(has_text='Bernd Nein')
        card.locator('.customer-action-toggle').click()
        page.wait_for_timeout(300)
        link = card.locator('a.btn-consent-request')
        check('Kunde ohne Einwilligung hat Anfrage-Button', link.count() == 1)
        href = link.get_attribute('href') or ''
        check('Anfrage-Link nutzt wa.me mit Nummer', href.startswith('https://wa.me/491701112223?text='), href[:80])
        consent_msg = urllib.parse.unquote_plus(href.split('text=')[1]) if 'text=' in href else ''
        check('Anfrage-Text nutzt angepasste Vorlage',
              consent_msg.startswith('Eigene Vorlage für Bernd Nein') and 'STOP' in consent_msg, consent_msg[:120])

        link.click()
        page.wait_for_timeout(700)
        req_phone, req_text = wa_parts(last_page_url(extra_pages))
        check('Einwilligungs-Anfrage öffnet WhatsApp', req_phone == '491701112223' and 'Eigene Vorlage' in req_text,
              str(req_phone) + ' / ' + req_text[:60])
        close_extra_pages(extra_pages)
        bernd = stored_customer(page, 'cust-3')
        check('Anfrage-Zeitpunkt am Kunden gespeichert', bool(bernd.get('broadcastConsentRequestedAt')), str(bernd))
        check('Anfrage-Wortlaut als Nachweis gespeichert',
              'Eigene Vorlage für Bernd Nein' in (bernd.get('broadcastConsentRequestText') or ''),
              (bernd.get('broadcastConsentRequestText') or '')[:80])

        card = page.locator('.customer-card').filter(has_text='Anna Ja')
        card.locator('.customer-action-toggle').click()
        page.wait_for_timeout(300)
        check('Kunde mit Einwilligung hat keinen Anfrage-Button',
              card.locator('a.btn-consent-request').count() == 0)
        check('Einwilligungs-Chip auf Kundenkarte', card.locator('.customer-broadcast-chip').count() == 1)

        # Vorlage zurücksetzen
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        open_broadcast(page)
        page.locator('.broadcast-consent-details summary').click()
        page.wait_for_timeout(200)
        page.locator('.btn-reset-consent-template').click()
        page.wait_for_timeout(400)
        check('Standardtext wiederhergestellt',
              'antworten Sie bitte einfach mit „JA“' in page.locator('#broadcastConsentTemplate').input_value())

        # ---------- Einwilligung in der Kundenkartei vermerken (Bernd) ----------
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        page.locator('.nav-tile:has-text("Kunden")').first.click()
        page.wait_for_timeout(400)
        card = page.locator('.customer-card').filter(has_text='Bernd Nein')
        card.locator('.customer-action-toggle').click()
        page.wait_for_timeout(300)
        card.get_by_role('button', name='Bearbeiten').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal-overlay:visible').last
        check('Bearbeiten-Modal öffnet', modal.locator('#editBroadcastConsent').count() == 1)
        check('Einwilligung initial nicht gesetzt', not modal.locator('#editBroadcastConsent').is_checked())
        check('Hinweis ohne Einwilligung sichtbar',
              'erscheint der Kunde nicht im Rundruf' in modal.inner_text())
        modal.locator('#editBroadcastConsent').check()
        page.wait_for_timeout(300)
        check('Datum wird automatisch gesetzt',
              modal.locator('#editBroadcastConsentAt').input_value() != '',
              modal.locator('#editBroadcastConsentAt').input_value())
        check('Methode default WhatsApp',
              modal.locator('#editBroadcastConsentMethod').input_value() == 'whatsapp',
              modal.locator('#editBroadcastConsentMethod').input_value())
        modal.locator('#editBroadcastConsentNote').fill('Kunde hat am 24.12. mit „JA“ geantwortet')
        modal.get_by_role('button', name='Änderungen speichern').click()
        page.wait_for_timeout(600)
        bernd = stored_customer(page, 'cust-3')
        check('Einwilligung gespeichert', bernd.get('broadcastConsent') is True, str(bernd))
        check('Einwilligungsdatum gespeichert', bool(bernd.get('broadcastConsentAt')), str(bernd.get('broadcastConsentAt')))
        check('Nachweis-Notiz gespeichert',
              bernd.get('broadcastConsentNote') == 'Kunde hat am 24.12. mit „JA“ geantwortet', str(bernd.get('broadcastConsentNote')))

        # ---------- Widerruf (Anna) ----------
        card = page.locator('.customer-card').filter(has_text='Anna Ja')
        card.locator('.customer-action-toggle').click()
        page.wait_for_timeout(300)
        card.get_by_role('button', name='Bearbeiten').click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal-overlay:visible').last
        check('Einwilligung bei Anna gesetzt', modal.locator('#editBroadcastConsent').is_checked())
        modal.locator('#editBroadcastConsent').uncheck()
        page.wait_for_timeout(200)
        modal.get_by_role('button', name='Änderungen speichern').click()
        page.wait_for_timeout(600)
        anna = stored_customer(page, 'cust-1')
        check('Widerruf: Einwilligung aus', anna.get('broadcastConsent') is False, str(anna.get('broadcastConsent')))
        check('Widerruf: Widerrufsdatum gesetzt', bool(anna.get('broadcastConsentRevokedAt')), str(anna.get('broadcastConsentRevokedAt')))
        anna_card = page.locator('.customer-card').filter(has_text='Anna Ja')
        check('Ablehnungs-Chip auf Kundenkarte',
              anna_card.locator('.customer-broadcast-chip-off').count() == 1)
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        open_broadcast(page)
        names = page.locator('.broadcast-recipient-name').all_inner_texts()
        check('Widerrufener Kunde verschwindet aus Rundruf',
              'Anna Ja' not in names and sorted(names) == ['Bernd Nein', 'Erik Auchja'], str(names))

        check('Keine JS-Fehler', len(errors) == 0, '; '.join(errors[:3]))
    finally:
        ctx.close()


def run_mobile(browser, width):
    ctx, page, dialogs, errors, extra_pages = open_app(browser, width=width, mobile=True)
    try:
        tiles = page.locator('.nav-tile')
        check(f'{width}px: fünf Kacheln', tiles.count() == 5, str(tiles.count()))
        open_broadcast(page)
        check(f'{width}px: kein horizontales Überlaufen',
              page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        page.locator('.btn-insert-template').click()
        page.wait_for_timeout(300)
        check(f'{width}px: Vorlage eingesetzt', '{customer_name}' in page.locator('#broadcastMessage').input_value())
        row = recipient(page, 'Anna Ja')
        box = row.bounding_box()
        check(f'{width}px: Empfängerzeile mind. 44px hoch', box is not None and box['height'] >= 44 - 1, str(box))
        cbx = row.locator('input.broadcast-recipient-check').bounding_box()
        check(f'{width}px: Checkbox gut antippbar (>= 21px)', cbx is not None and cbx['width'] >= 21 and cbx['height'] >= 22 - 1,
              str(cbx))
        row.locator('input.broadcast-recipient-check').check()
        page.wait_for_timeout(200)
        start = page.locator('.broadcast-start')
        sbox = start.bounding_box()
        check(f'{width}px: Start-Button mind. 44px hoch', sbox is not None and sbox['height'] >= 44 - 1, str(sbox))
        start.click()
        page.wait_for_timeout(500)
        check(f'{width}px: Rundruf-Ansicht läuft', page.locator('.broadcast-run').count() == 1)
        check(f'{width}px: Laufende Ansicht ohne Überlauf',
              page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'))
        send = page.locator('.broadcast-run-send')
        sbox = send.bounding_box()
        check(f'{width}px: Senden-Button mind. 44px hoch', sbox is not None and sbox['height'] >= 44 - 1, str(sbox))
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
