#!/usr/bin/env python3
"""Browser checks against the local server used by test_reservations.py."""
from datetime import date
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from test_order_defaults import open_order, seed_with_locations
from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, nav, open_page


def run(browser):
    ctx, page, _, errors = open_page(browser, seed_with_locations('Hauptlager'),
                                     viewport={'width': 390, 'height': 844}, mobile=True)
    try:
        modal = open_order(page)
        method = modal.get_by_label('Bestellart')
        expect(method.locator('option:checked')).to_have_text('Lieferung')
        modal.locator('.customer-select-with-add select').select_option(CUSTOMER['id'])
        address = modal.locator('textarea[required]')
        expect(address).to_have_value(CUSTOMER['address'])
        modal.locator('#orderProductSelect').select_option(PRODUCT['id'])
        modal.locator('.btn-add-product-full').click()
        total = modal.locator('.grand-total span').last
        expect(total).to_have_text('85,00 €')
        method.select_option(label='Selbstabholung')
        expect(address).to_have_count(0)
        expect(total).to_have_text('80,00 €')
        method.select_option(label='Lieferung')
        expect(address).to_have_value(CUSTOMER['address'])
        expect(total).to_have_text('85,00 €')
        method.select_option(label='Selbstabholung')
        modal.locator('input[type="date"]').fill(date.today().isoformat())
        # Capture the generated URL without sending test customer data to Google.
        page.add_script_tag(content="window.open = url => document.body.dataset.calendarUrl = url;")
        modal.get_by_role('button', name='📅 Kalender', exact=True).click()
        calendar_url = page.locator('body').get_attribute('data-calendar-url')
        calendar = parse_qs(urlparse(calendar_url).query)
        assert 'Selbstabholung' in calendar['text'][0] and calendar['location'] == ['Testadresse'], calendar
        modal.get_by_role('button', name='Bestellung speichern').click()
        expect(modal).to_have_count(0)
        page.reload()
        nav(page, 'Bestellungen')
        card = page.locator('.order-card')
        expect(card).to_contain_text('Selbstabholung')
        expect(card.get_by_role('button', name='Route mit Google Maps')).to_have_count(0)
        saved = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_orders'))[0]")
        assert saved['fulfillmentMethod'] == 'pickup' and saved['deliveryCosts'] == 0 and not saved['deliveryAddress'], saved
        page.locator('.nav-menu a', has_text='Lieferplanung').click()
        expect(page.locator('.day-card.has-orders')).to_have_count(0)
        nav(page, 'Bestellungen')
        card.get_by_role('button', name='Bearbeiten', exact=True).click()
        expect(method.locator('option:checked')).to_have_text('Selbstabholung')
        method.select_option(label='Lieferung')
        expect(address).to_have_value(CUSTOMER['address'])
        expect(total).to_have_text('85,00 €')
        modal.get_by_role('button', name='Änderungen speichern').click()
        expect(modal).to_have_count(0)
        expect(card.get_by_role('button', name='Route mit Google Maps')).to_be_visible()

        page.get_by_role('button', name='Schnellbestellung').click()
        modal.locator('select').select_option(label=modal.locator('option').filter(has_text=CUSTOMER['name']).inner_text())
        modal.get_by_role('button', name='Letzte Bestellung laden & anpassen').click()
        expect(method.locator('option:checked')).to_have_text('Lieferung')
        method.select_option(label='Selbstabholung')
        expect(modal.locator('.grand-total')).to_contain_text('80,00 €')
        modal.get_by_role('button', name='Bestellung speichern').click()
        expect(modal).to_have_count(0)
        expect(page.locator('.order-card').filter(has_text='Selbstabholung')).to_have_count(1)
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            run(browser)
            print('PASS: Bestellart, Lieferkosten und Speichern')
        finally:
            browser.close()
