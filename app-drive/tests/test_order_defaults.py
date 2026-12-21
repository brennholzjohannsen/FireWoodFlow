#!/usr/bin/env python3
"""Browser tests against the local server used by test_reservations.py."""
import json
import re
import sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed, nav, open_page


def seed_with_locations(*names):
    settings = {'storageLocations': [dict(name=name, address='Testadresse') for name in names]}
    return (make_seed([PRODUCT], [CUSTOMER]) +
            f"seedSet('firewoodflow_company_settings', {json.dumps(json.dumps(settings))});")


def open_order(page):
    nav(page, 'Bestellungen')
    page.locator('.toolbar .btn-add', has_text='Neue Bestellung').click()
    return page.locator('.modal-overlay:visible')


def single_location_and_unit(browser):
    ctx, page, _, errors = open_page(browser, seed_with_locations('Hauptlager'))
    try:
        modal = open_order(page)
        expect(modal.get_by_label('Mengeneinheit')).to_have_value('SRM')
        expect(modal.locator('#orderStorageLocation option:checked')).to_have_text('Hauptlager')
        modal.locator('.customer-select-with-add select').select_option(CUSTOMER['id'])
        modal.locator('#orderProductSelect').select_option(PRODUCT['id'])
        modal.locator('.btn-add-product-full').click()
        modal.get_by_role('button', name='Bestellung speichern').click()
        expect(modal).to_have_count(0)
        order = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_orders'))[0]")
        assert order['storageLocationIndex'] == 0 and order['items'][0]['unit'] == 'SRM', order
        modal = open_order(page)
        expect(modal.locator('#orderStorageLocation option:checked')).to_have_text('Hauptlager')
        assert not errors, errors
    finally:
        ctx.close()


def configured_location(browser):
    ctx, page, _, errors = open_page(browser, seed_with_locations('Hauptlager', 'Nebenlager'))
    try:
        modal = open_order(page)
        expect(modal.locator('#orderStorageLocation')).to_have_value('')
        modal.click(position={'x': 8, 'y': 8})
        page.locator('.nav-menu a', has_text='Einstellungen').click()
        page.get_by_label('Standard-Lagerplatz').select_option(label='Nebenlager')
        page.reload()
        modal = open_order(page)
        expect(modal.locator('#orderStorageLocation option:checked')).to_have_text('Nebenlager')
        modal.locator('#orderStorageLocation').select_option(label='Hauptlager')
        expect(modal.locator('#orderStorageLocation option:checked')).to_have_text('Hauptlager')
        assert not errors, errors
    finally:
        ctx.close()


def customer_preferences(browser):
    ctx, page, _, errors = open_page(browser, seed_with_locations(),
                                     viewport={'width': 390, 'height': 844}, mobile=True)
    try:
        nav(page, 'Kunden')
        page.get_by_role('button', name='Neuer Kunde').click()
        modal = page.locator('.modal-overlay:visible')
        expect(modal.get_by_role('link', name='Adresse auf Karte öffnen')).to_have_count(0)
        modal.locator('input[required]').fill('Rabattkunde')
        modal.locator('textarea').first.fill(CUSTOMER['address'])
        maps = modal.get_by_role('link', name='Adresse auf Karte öffnen')
        expect(maps).to_be_visible()
        url = urlparse(maps.get_attribute('href'))
        assert url.hostname == 'www.google.com' and parse_qs(url.query)['query'] == [CUSTOMER['address']], url
        modal.get_by_label('Standard-Scheitlänge').select_option('33')
        modal.get_by_label('Lieferkosten (€)').fill('5')
        modal.get_by_label('Rabattbetrag').fill('10')
        modal.get_by_label('Rabattart').select_option('per_srm')
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)
        page.reload()

        modal = open_order(page)
        customer = modal.locator('.customer-select-with-add select')
        customer.select_option(label='Rabattkunde')
        expect(modal.locator('select[title="Scheitlänge"]')).to_have_value('33')
        modal.locator('#orderProductSelect').select_option(PRODUCT['id'])
        modal.locator('#orderProductQuantity').fill('2')
        modal.locator('.btn-add-product-full').click()
        expect(modal.locator('.discount-row input')).to_have_value('20')
        modal.locator('.order-item-row input[title="Menge"]').fill('3')
        modal.locator('.order-item-row input[title="Menge"]').press('Tab')
        expect(modal.locator('.discount-row input')).to_have_value('30')
        # 1 RM contributes 1.42 SRM, not 1 SRM.
        modal.locator('#orderProductSelect').select_option(PRODUCT['id'])
        modal.locator('select[title="Scheitlänge"]').select_option('25')
        modal.get_by_label('Mengeneinheit').select_option('RM')
        modal.locator('.btn-add-product-full').click()
        expect(modal.locator('.discount-row input')).to_have_value('44.2')
        modal.locator('.order-item-row').filter(has_text='25 cm').locator('.btn-remove-item').click()
        expect(modal.locator('.discount-row input')).to_have_value('30')
        modal.get_by_role('button', name='Bestellung speichern').click()
        expect(modal).to_have_count(0)
        page.reload()
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Bearbeiten', exact=True).click()
        expect(modal.locator('.discount-row input')).to_have_value('30')
        expect(modal.locator('.grand-total')).to_contain_text(re.compile(r'215,00\s*€'))
        quantity = modal.locator('.order-item-row .item-quantity-input')
        quantity.fill('4')
        quantity.press('Tab')
        expect(modal.locator('.discount-row input')).to_have_value('40')
        modal.locator('.discount-row input').fill('12')
        quantity.fill('3')
        quantity.press('Tab')
        expect(modal.locator('.discount-row input')).to_have_value('12')
        expect(modal.locator('.grand-total')).to_contain_text(re.compile(r'233,00\s*€'))
        modal.get_by_role('button', name='Änderungen speichern').click()
        expect(modal).to_have_count(0)

        nav(page, 'Kunden')
        customer_card = page.locator('.customer-card', has_text='Rabattkunde')
        customer_card.get_by_role('button', name='Aktion').click()
        customer_card.get_by_role('button', name='Bearbeiten').click()
        expect(modal.get_by_label('Standard-Scheitlänge')).to_have_value('33')
        expect(modal.get_by_label('Rabattbetrag')).to_have_value('10')
        expect(modal.get_by_label('Rabattart')).to_have_value('per_srm')
        modal.get_by_label('Rabattart').select_option('fixed')
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)
        modal = open_order(page)
        customer.select_option(label='Rabattkunde')
        expect(modal.locator('.discount-row input')).to_have_value('10')
        customer.select_option(CUSTOMER['id'])
        expect(modal.locator('.discount-row input')).to_have_value('0')
        expect(modal.locator('select[title="Scheitlänge"]')).to_have_value('100')
        assert not errors, errors
    finally:
        ctx.close()


def inline_customer_and_quick_order(browser):
    ctx, page, _, errors = open_page(browser, seed_with_locations('Hauptlager'))
    try:
        modal = open_order(page)
        modal.get_by_role('button', name='Neuer Kunde').click()
        inline = page.locator('.modal-content').filter(has=page.get_by_role('heading', name='Neuer Kunde für Bestellung'))
        inline.locator('input[required]').fill('Inline-Kunde')
        inline.locator('textarea').first.fill(CUSTOMER['address'])
        expect(inline.get_by_role('link', name='Adresse auf Karte öffnen')).to_be_visible()
        inline.get_by_label('Standard-Scheitlänge').select_option('25')
        inline.get_by_label('Rabattbetrag').fill('5')
        inline.locator('button[type="submit"]').click()
        expect(inline).to_have_count(0)
        expect(modal.locator('select[title="Scheitlänge"]')).to_have_value('25')
        expect(modal.locator('.discount-row input')).to_have_value('5')
        modal.click(position={'x': 8, 'y': 8})
        page.get_by_role('button', name='Schnellbestellung').click()
        modal.locator('select').select_option(label='Inline-Kunde')
        modal.get_by_role('button', name='Neue Bestellung für diesen Kunden').click()
        modal.get_by_role('button', name='Produkt hinzufügen').click()
        expect(modal.locator('.item-unit-select')).to_have_value('SRM')
        expect(modal.locator('.item-details')).to_contain_text('25cm')
        expect(modal.locator('.grand-total')).to_contain_text(re.compile(r'75,00\s*€'))
        modal.get_by_role('button', name='Bestellung speichern').click()
        expect(modal).to_have_count(0)
        order = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_orders'))[0]")
        assert order['storageLocationIndex'] == 0 and order['discount'] == 5, order
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    tests = {test.__name__: test for test in (single_location_and_unit, configured_location,
                                              customer_preferences, inline_customer_and_quick_order)}
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            for name in sys.argv[1:] or tests:
                tests[name](browser)
                print(f'PASS: {name}')
        finally:
            browser.close()
