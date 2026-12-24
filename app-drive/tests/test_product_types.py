#!/usr/bin/env python3
# E2E-Tests: Produktarten-Verwaltung in den Einstellungen (Drive Edition)
# Läuft mit: ~/tools/pool-scraper-venv/bin/python3 tests/test_product_types.py
# Server: python3 -m http.server 8931 --bind 127.0.0.1  (aus Repo-Root)
import sys
import urllib.request
from collections import deque

from playwright.sync_api import sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed

BASE = 'http://127.0.0.1:8931/app-drive/dashboard.html'

results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL') + f'  {name}' + (f'  — {detail}' if detail and not cond else ''))


class Harness:
    def __init__(self, browser, seed):
        self.ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        self.page = self.ctx.new_page()
        self.dialogs = []
        self.answers = deque()
        self.errors = []
        self.page.on('dialog', self._on_dialog)
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.add_init_script(seed)

    def _on_dialog(self, d):
        if d.type == 'prompt':
            d.accept(self.answers.popleft() if self.answers else '')
        else:
            self.dialogs.append(d.message)
            d.accept()

    def open(self):
        self.page.goto(BASE, wait_until='networkidle')
        self.page.wait_for_selector('.main-content', timeout=15000)

    def reload(self):
        self.page.reload(wait_until='networkidle')
        self.page.wait_for_selector('.main-content', timeout=15000)

    def goto_settings(self):
        self.page.locator('.nav-menu a:has-text("Einstellungen")').first.click()
        self.page.wait_for_timeout(400)

    def type_group(self):
        # Form-Group "Produktarten verwalten" (nicht die Holzsorten/Trocknungsgrade)
        return self.page.locator('.form-group').filter(
            has=self.page.locator('label', has_text='Produktarten verwalten')
        ).first

    def saved_types(self):
        return self.page.evaluate(
            "() => JSON.parse(localStorage.getItem('firewoodflow_inventory_settings') || '{}').productTypes"
        )


def run(browser):
    h = Harness(browser, make_seed([PRODUCT], [CUSTOMER]))
    page = h.page
    try:
        h.open()
        h.goto_settings()
        group = h.type_group()
        tags = group.locator('.tag')
        add_btn = group.locator('button.btn-add-tag')

        # --- Ausgangszustand: Defaults sichtbar ---
        check('Produktarten-Liste rendert Defaults', tags.count() == 2, str(tags.all_inner_texts()))
        texts = ' '.join(tags.all_inner_texts())
        check('Defaults enthalten Brennholz + Anzündholz', 'Brennholz' in texts and 'Anzündholz' in texts)
        check('Vue lädt als Prod-Build',
              'vue.global.prod.js' in page.evaluate(
                  "() => [...document.querySelectorAll('script')].map(s => s.src).join(' ')"))

        # --- Hinzufügen ---
        h.answers.append('Kaminholz')
        add_btn.click()
        page.wait_for_timeout(300)
        check('Klick auf + Produktart hinzufügen wirft keinen Fehler',
              not any('addProductType' in e for e in h.errors), '; '.join(h.errors))
        check('Neue Produktart erscheint in der Liste', tags.count() == 3, str(tags.all_inner_texts()))
        check('Neue Produktart steht in der Liste', 'Kaminholz' in ' '.join(tags.all_inner_texts()))
        check('Bestätigungs-Alert für Kaminholz',
              any('Produktart "Kaminholz" hinzugefügt' in d for d in h.dialogs), str(h.dialogs[-1:]))
        check('localStorage enthält Kaminholz', 'Kaminholz' in (h.saved_types() or []), str(h.saved_types()))

        # --- Doppelt anlegen ---
        h.answers.append('Kaminholz')
        add_btn.click()
        page.wait_for_timeout(300)
        check('Doppelte Produktart wird abgelehnt',
              'Diese Produktart existiert bereits.' in h.dialogs, str(h.dialogs[-1:]))
        check('Kein Duplikat in der Liste', tags.count() == 3, str(tags.all_inner_texts()))

        # --- Leere Eingabe / Abbrechen ---
        before = len(h.dialogs)
        h.answers.append('   ')
        add_btn.click()
        page.wait_for_timeout(300)
        check('Leere Eingabe ändert nichts', tags.count() == 3 and len(h.dialogs) == before)
        h.answers.append(None)  # Prompt abbrechen (null)
        add_btn.click()
        page.wait_for_timeout(300)
        check('Abgebrochener Prompt ändert nichts', tags.count() == 3 and len(h.dialogs) == before)

        # --- Persistenz über Reload ---
        h.reload()
        h.goto_settings()
        group = h.type_group()
        tags = group.locator('.tag')
        check('Kaminholz übersteht Reload', tags.count() == 3 and 'Kaminholz' in ' '.join(tags.all_inner_texts()),
              str(tags.all_inner_texts()))

        # --- Neue Produktart im Produktformular auswählbar ---
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        page.locator('.nav-tile:has-text("Inventar")').first.click()
        page.wait_for_timeout(400)
        page.get_by_role('button', name='Neues Produkt').first.click()
        page.wait_for_timeout(400)
        modal = page.locator('.modal-overlay:visible')
        options = modal.locator('select').first.locator('option').all_inner_texts()
        check('Kaminholz im Produktformular wählbar', 'Kaminholz' in options, str(options))
        modal.locator('.modal-close').click()
        page.wait_for_timeout(300)
        check('Produktart-Select rendert ohne Vue-Fehler', len(h.errors) == 0, '; '.join(h.errors))

        # --- Entfernen ---
        h.goto_settings()
        group = h.type_group()
        tags = group.locator('.tag')
        group.locator('.tag', has_text='Kaminholz').locator('button.btn-remove-tag').click()
        page.wait_for_timeout(300)
        check('Entfernen funktioniert', tags.count() == 2 and 'Kaminholz' not in ' '.join(tags.all_inner_texts()),
              str(tags.all_inner_texts()))
        check('localStorage nach Entfernen sauber', 'Kaminholz' not in (h.saved_types() or []), str(h.saved_types()))
        h.reload()
        h.goto_settings()
        group = h.type_group()
        check('Entfernen bleibt nach Reload bestehen', group.locator('.tag').count() == 2,
              str(group.locator('.tag').all_inner_texts()))

        # --- E-Mail-Platzhalter ist weg (Kunden-Detail -> Erinnerungen) ---
        page.locator('.nav-menu a:has-text("Übersicht")').first.click()
        page.wait_for_timeout(300)
        page.locator('.nav-tile:has-text("Kunden")').first.click()
        page.wait_for_timeout(400)
        card = page.locator('.customer-card').filter(has_text=CUSTOMER['name']).first
        if card.get_by_role('button', name='Aktion').count():
            card.get_by_role('button', name='Aktion').first.click()
            page.wait_for_timeout(200)
        card.get_by_role('button', name='Details').first.click()
        page.wait_for_timeout(500)
        modal = page.locator('.modal-overlay:visible')
        section = modal.locator('.reminder-settings-section')
        toggle = section.locator('input.toggle-checkbox')
        if not toggle.is_checked():
            toggle.click()
            page.wait_for_timeout(300)
        channels = section.locator('.channel-option')
        check('Erinnerungskanal-Liste rendert', channels.count() >= 1)
        check('Kein E-Mail-Platzhalter mehr', 'E-Mail' not in modal.inner_text() and '(bald)' not in modal.inner_text(),
              section.inner_text()[:200])
        check('Genau ein Kanal (WhatsApp)', channels.count() == 1 and 'WhatsApp' in channels.first.inner_text(),
              str(channels.all_inner_texts()))
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)

        check('Keine JS-Fehler', len(h.errors) == 0, '; '.join(h.errors[:3]))
    finally:
        h.ctx.close()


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
            run(browser)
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
