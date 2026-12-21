#!/usr/bin/env python3
"""Inventory overview: compact cards and distinct storage-location colors."""
from playwright.sync_api import expect, sync_playwright

from test_reservations import ENV, EXE, make_seed, nav, open_page

COMPANY = "localStorage.setItem('firewoodflow_company_settings', JSON.stringify({storageLocations:[{name:'Hauptlager',address:'Hof 1'},{name:'Außenlager',address:'Hof 2'}]}));"
P1 = {
    'id': 'p1', 'name': 'Buche', 'wood_type': 'Buche', 'woodType': 'Buche',
    'log_length': 33, 'logLength': 33, 'quantity': 5, 'initial_quantity': 12,
    'initialQuantity': 12, 'unit': 'SRM', 'dryness': 'lufttrocken',
    'price': 80, 'storage_location_index': 0, 'storageLocationIndex': 0
}
P2 = dict(P1, id='p2', name='Eiche', wood_type='Eiche', woodType='Eiche',
          storage_location_index=1, storageLocationIndex=1)


def run(browser, width):
    ctx, page, dialogs, errors = open_page(browser, make_seed([P1, P2], []) + COMPANY,
                                          viewport={'width': width, 'height': 844}, mobile=True)
    try:
        nav(page, 'Inventar')
        cards = page.locator('.product-card')
        expect(cards).to_have_count(2)
        labels = cards.first.locator('.detail-row .detail-label').all_inner_texts()
        assert labels == ['Holzsorte', 'Trocknungsgrad'], labels
        badges = page.locator('.storage-location-badge')
        expect(badges).to_have_count(2)
        expect(badges.nth(0)).to_have_text('Hauptlager')
        expect(badges.nth(1)).to_have_text('Außenlager')
        colors = page.evaluate("""() => [...document.querySelectorAll('.storage-location-badge')]
            .map(el => getComputedStyle(el).backgroundImage + '|' + getComputedStyle(el).backgroundColor)""")
        assert colors[0] != colors[1], colors
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
        cards.first.click()
        modal = page.locator('.modal-overlay:visible')
        expect(modal.get_by_text('Scheitlänge', exact=True)).to_be_visible()
        expect(modal.get_by_text('Ursprünglich eingekauft', exact=True)).to_be_visible()
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            for width in (390, 1280):
                run(browser, width)
                print(f'PASS: Inventarübersicht bei {width}px')
        finally:
            browser.close()
