#!/usr/bin/env python3
"""Run like test_reservations.py against the same local HTTP server."""
import json

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed, nav, open_page


def check_new_order(browser):
    ctx, page, _, errors = open_page(browser, make_seed([PRODUCT], [CUSTOMER]),
                                     viewport={'width': 390, 'height': 844}, mobile=True)
    try:
        nav(page, 'Bestellungen')
        page.locator('.toolbar .btn-add', has_text='Neue Bestellung').click()
        modal = page.locator('.modal-overlay:visible')
        rows = modal.locator('.order-item-row')
        for length in ('25', '33'):
            modal.locator('#orderProductSelect').select_option(PRODUCT['id'])
            modal.locator('select[title="Scheitlänge"]').select_option(length)
            modal.get_by_label('Mengeneinheit').select_option('RM')
            modal.locator('.btn-add-product-full').click()
        expect(rows).to_have_count(2)
        rows.filter(has_text='33 cm').locator('.btn-remove-item').tap()
        expect(rows).to_have_count(1)
        expect(rows.first).to_contain_text('25 cm')
        total = modal.locator('.grand-total span').last
        expect(total).to_contain_text('80')
        rows.first.locator('.btn-remove-item').tap()
        expect(rows).to_have_count(0)
        expect(total).to_have_text('0,00 €')
        assert not errors, errors
    finally:
        ctx.close()


def check_existing_order(browser):
    # Older saved positions can lack an item ID and share a product ID.
    items = [dict(productId=PRODUCT['id'], productName=PRODUCT['name'], woodType='Buche',
                  logLength=length, unit='RM', quantity=1, pricePerUnit=80, total=80)
             for length in (25, 33)]
    order = dict(id='order-1', customerId=CUSTOMER['id'], customerName=CUSTOMER['name'],
                 deliveryAddress=CUSTOMER['address'], items=items, subtotal=160, deliveryCosts=0,
                 total=160, status='neu', createdAt='2026-12-09T00:00:00Z')
    seed = make_seed([dict(PRODUCT, quantity=8)], [CUSTOMER]).replace(
        "seedSet('firewoodflow_orders', '[]');",
        f"seedSet('firewoodflow_orders', {json.dumps(json.dumps([order]))});")
    ctx, page, _, errors = open_page(browser, seed)
    try:
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Bearbeiten', exact=True).click()
        modal = page.locator('.modal-overlay:visible')
        rows = modal.locator('.order-item-row')
        expect(rows).to_have_count(2)
        rows.filter(has_text='33 cm').locator('.btn-remove-item').click()
        expect(rows).to_have_count(1)
        expect(rows.first).to_contain_text('25 cm')
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)
        page.reload()
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Bearbeiten', exact=True).click()
        expect(rows).to_have_count(1)
        expect(rows.first).to_contain_text('25 cm')
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    import sys

    tests = {'new': check_new_order, 'edit': check_existing_order}
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            for name in sys.argv[1:] or tests:
                tests[name](browser)
                print(f'PASS: {name}')
        finally:
            browser.close()
