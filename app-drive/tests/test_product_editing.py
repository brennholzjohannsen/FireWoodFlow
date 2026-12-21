#!/usr/bin/env python3
"""Regression checks for product editing and log-length splits."""
import json

from playwright.sync_api import expect, sync_playwright

from test_reservations import ENV, EXE, make_seed, nav, open_page

SETTINGS = "localStorage.setItem('firewoodflow_company_settings', JSON.stringify({storageLocations:[{name:'Lager 1', address:'Hof 1'}]}));"

PRODUCT = {
    'id': 'prod-price', 'name': 'Getrocknete Buche', 'product_type': 'Brennholz',
    'wood_type': 'Buche', 'log_length': 100, 'dryness': 'lufttrocken',
    'quantity': 10, 'initial_quantity': 10, 'unit': 'SRM', 'price': 80,
    'price_lengths': {}, 'storage_location_index': 0, 'purchase_date': '2026-12-01',
    'notes': '', 'purchase_price': 80, 'price_input_mode': 'total', 'quantity_splits': {}
}


def group(modal, text):
    return modal.locator('.form-group').filter(has_text=text).first


def open_edit(page):
    page.locator('.product-card').first.click()
    modal = page.locator('.modal-overlay:visible')
    modal.get_by_role('button', name='Bearbeiten').click()
    return page.locator('.modal-overlay:visible')


def fill_new_product(modal):
    group(modal, 'Produktname').locator('input').fill('Buche neu')
    group(modal, 'Produktart').locator('select').select_option('Brennholz')
    group(modal, 'Menge').locator('input').fill('10')
    group(modal, 'Menge').locator('select').select_option('SRM')
    group(modal, 'Holzsorte').locator('select').select_option('Buche')
    group(modal, 'Scheitlänge (cm)').locator('select').select_option('100')
    group(modal, 'Trocknungsgrad').locator('select').select_option('lufttrocken')
    group(modal, 'Lagerort').locator('select').select_option(label='Lager 1')


def run_price_tests(browser):
    seed = make_seed([PRODUCT], [], []) + SETTINGS
    ctx, page, dialogs, errors = open_page(browser, seed)
    try:
        nav(page, 'Inventar')
        modal = open_edit(page)
        price = group(modal, 'Einkaufspreis')
        assert price.locator('input[type="radio"]:checked').input_value() == 'total'
        total_input = price.locator('input[type="number"]')
        expect(total_input).to_have_value('800')
        group(modal, 'Produktname').locator('input').fill('Getrocknete Buche neu')
        modal.get_by_role('button', name='Änderungen speichern').click()
        expect(modal).to_have_count(0)
        page.reload()
        nav(page, 'Inventar')
        modal = open_edit(page)
        expect(group(modal, 'Einkaufspreis').locator('input[type="number"]')).to_have_value('800')
        saved = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_products'))[0]")
        assert saved['price'] == 80 and saved['purchase_price'] == 80, saved
        assert saved['name'] == 'Getrocknete Buche neu', saved
        modal.locator('.modal-close').click()
        expect(modal).to_have_count(0)
        # A second fresh product must still default to unit-price entry.
        nav(page, 'Inventar')
        page.get_by_role('button', name='Neues Produkt').click()
        modal = page.locator('.modal-overlay:visible')
        assert group(modal, 'Einkaufspreis').locator('input[type="radio"]:checked').input_value() == 'unit'
        expect(group(modal, 'Einkaufspreis').locator('input[type="number"]')).to_have_value('0')
        assert not errors, errors
    finally:
        ctx.close()


def run_total_create_test(browser):
    seed = make_seed([], [], []) + SETTINGS
    ctx, page, dialogs, errors = open_page(browser, seed)
    try:
        nav(page, 'Inventar')
        page.get_by_role('button', name='Neues Produkt').click()
        modal = page.locator('.modal-overlay:visible')
        group(modal, 'Produktname').locator('input').fill('Buche gesamt')
        group(modal, 'Produktart').locator('select').select_option('Brennholz')
        group(modal, 'Menge').locator('input').fill('4')
        group(modal, 'Menge').locator('select').select_option('SRM')
        group(modal, 'Holzsorte').locator('select').select_option('Buche')
        group(modal, 'Scheitlänge (cm)').locator('select').select_option('100')
        group(modal, 'Trocknungsgrad').locator('select').select_option('lufttrocken')
        group(modal, 'Lagerort').locator('select').select_option(label='Lager 1')
        price = group(modal, 'Einkaufspreis')
        price.locator('input[type="radio"]').nth(1).check()
        price.locator('input[type="number"]').fill('200')
        modal.get_by_role('button', name='Speichern').click()
        expect(modal).to_have_count(0)
        saved = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_products'))[0]")
        assert saved['price'] == 50 and saved['purchase_price'] == 50, saved
        # Editing stock quantity must not change the purchase price.
        page.locator('.product-card').first.click()
        page.locator('.modal-overlay:visible').get_by_role('button', name='Bearbeiten').click()
        modal = page.locator('.modal-overlay:visible')
        assert group(modal, 'Einkaufspreis').locator('input[type="radio"]:checked').input_value() == 'total'
        expect(group(modal, 'Einkaufspreis').locator('input[type="number"]')).to_have_value('200')
        group(modal, 'Aktueller Lagerbestand').locator('input').fill('3')
        modal.get_by_role('button', name='Änderungen speichern').click()
        expect(modal).to_have_count(0)
        saved = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_products'))[0]")
        assert saved['price'] == 50 and saved['purchase_price'] == 50 and saved['quantity'] == 3, saved
        assert not errors, errors
    finally:
        ctx.close()


def run_split_test(browser):
    seed = make_seed([], [], []) + SETTINGS
    ctx, page, dialogs, errors = open_page(browser, seed)
    try:
        nav(page, 'Inventar')
        page.get_by_role('button', name='Neues Produkt').click()
        modal = page.locator('.modal-overlay:visible')
        fill_new_product(modal)
        group(modal, 'Einkaufspreis').locator('input[type="number"]').fill('80')
        primary = modal.locator('.quantity-split-row').filter(has_text='100 cm')
        expect(primary.locator('input')).to_have_value('10')
        modal.locator('.select-add-split').select_option('33')
        secondary = modal.locator('.quantity-split-row').filter(has_text='33 cm')
        expect(secondary.locator('input')).to_have_value('0')
        secondary.locator('input').fill('4')
        expect(primary.locator('input')).to_have_value('6')
        secondary.locator('input').fill('3.5')
        expect(primary.locator('input')).to_have_value('6.5')
        modal.get_by_role('button', name='Speichern').click()
        expect(modal).to_have_count(0)
        saved = page.evaluate("JSON.parse(localStorage.getItem('firewoodflow_products'))[0]")
        splits = saved['quantity_splits']
        assert splits == {'100': {'quantity': 6.5}, '33': {'quantity': 3.5}}, saved
        page.reload()
        nav(page, 'Inventar')
        modal = open_edit(page)
        expect(modal.locator('.quantity-split-row').filter(has_text='100 cm').locator('input')).to_have_value('6.5')
        expect(modal.locator('.quantity-split-row').filter(has_text='33 cm').locator('input')).to_have_value('3.5')
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            run_price_tests(browser)
            print('PASS: Einkaufspreis bleibt beim Bearbeiten erhalten')
            run_total_create_test(browser)
            print('PASS: Gesamtpreis wird korrekt als Einkaufspreis gespeichert')
            run_split_test(browser)
            print('PASS: Restmenge der Haupt-Scheitlänge wird automatisch berechnet')
        finally:
            browser.close()
