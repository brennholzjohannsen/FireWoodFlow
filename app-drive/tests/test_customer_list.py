#!/usr/bin/env python3
"""Mobile customer list tests against the reservation test server."""
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, make_seed, nav, open_page


def run(browser, width):
    phone = '+49 431 123456'
    email = 'k' * 48 + '@example.test'
    main = dict(CUSTOMER, name='Kunde A', phone=phone, email=email)
    others = [dict(id=f'customer-{i}', name=f'Kunde {i}', address='Zweiter Weg 2', phone='', email='')
              for i in range(1, 6)]
    ctx, page, _, errors = open_page(browser, make_seed([], [main, *others]),
                                     viewport={'width': width, 'height': 844}, mobile=True)
    try:
        nav(page, 'Kunden')
        cards = page.locator('.customer-card')
        card = cards.filter(has_text=main['name'])
        action = card.get_by_role('button', name='Aktion', exact=True)
        expect(action).to_have_attribute('aria-expanded', 'false')
        expect(card.get_by_text('Seit')).to_have_count(0)
        expect(card.get_by_text(main['address'])).to_have_count(0)
        expect(card.get_by_role('button', name='Bearbeiten')).to_have_count(0)
        visible = cards.evaluate_all('cards => cards.filter(c => c.getBoundingClientRect().bottom <= innerHeight - 60).length')
        assert visible >= 5, visible
        action.tap()
        expect(action).to_have_attribute('aria-expanded', 'true')
        expect(card.get_by_role('button')).to_have_count(4)
        expect(card.get_by_text(main['address'])).to_have_count(0)
        contact = card.get_by_role('button', name='Kontakt')
        contact.tap()
        expect(contact).to_have_attribute('aria-expanded', 'true')
        expect(card.get_by_text(main['address'])).to_be_visible()
        maps = card.get_by_role('link', name='Maps')
        assert parse_qs(urlparse(maps.get_attribute('href')).query)['query'] == [main['address']]
        expect(card.get_by_role('link', name=phone)).to_have_attribute('href', 'tel:' + phone)
        expect(card.get_by_role('link', name=email)).to_have_attribute('href', 'mailto:' + email)
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
        card.get_by_role('button', name='Details').tap()
        modal = page.locator('.modal-overlay:visible')
        expect(modal.get_by_text('Gesamtumsatz')).to_be_visible()
        modal.click(position={'x': 8, 'y': 8})
        card.get_by_role('button', name='Bearbeiten').tap()
        modal.get_by_role('button', name='Lieferkosten berechnen').click()
        expect(page.get_by_text('Bitte tragen Sie sowohl Startadresse')).to_be_visible()
        page.locator('.modal-overlay:visible').last.click(position={'x': 8, 'y': 8})
        modal.get_by_label('Lieferkosten (€)').fill('17.50')
        modal.get_by_role('button', name='Änderungen speichern').click()
        expect(modal).to_have_count(0)
        page.reload()
        nav(page, 'Kunden')
        action.tap()
        card.get_by_role('button', name='Bearbeiten').tap()
        expect(modal.get_by_label('Lieferkosten (€)')).to_have_value('17.5')
        modal.get_by_role('button', name='Kunde löschen').click()
        expect(modal).to_have_count(0)
        expect(card).to_have_count(0)
        page.reload()
        nav(page, 'Kunden')
        expect(cards).to_have_count(5)
        expect(card).to_have_count(0)
        first = cards.first
        first.get_by_role('button', name='Aktion').tap()
        first.get_by_role('button', name='Kontakt').tap()
        expect(first.get_by_role('link', name='Maps')).to_be_visible()
        expect(first.locator('a[href^="mailto:"]')).to_have_count(0)
        first.get_by_role('button', name='Aktion').tap()
        expect(first.get_by_role('button', name='Kontakt')).to_have_count(0)
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            for width in (320, 390):
                run(browser, width)
                print(f'PASS: Kundenliste bei {width}px')
        finally:
            browser.close()
