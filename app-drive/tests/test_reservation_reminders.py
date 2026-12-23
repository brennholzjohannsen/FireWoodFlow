#!/usr/bin/env python3
"""Reservation defaults, customer overview, and in-app reminders."""
import json
from datetime import datetime, timedelta, timezone

from playwright.sync_api import expect, sync_playwright

from test_reservations import CUSTOMER, ENV, EXE, PRODUCT, make_seed, nav, open_page


def js_lit(value):
    return "'" + json.dumps(value, ensure_ascii=False).replace('\\', '\\\\').replace("'", "\\'") + "'"


def group(modal, text):
    return modal.locator('.form-group').filter(has_text=text).first


def reservations(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_reservations') || '[]')")


def seed_with_customer_preference():
    customer = dict(CUSTOMER, phone='+49 171 1234567', preferredLogLength=50)
    return make_seed([PRODUCT], [customer])


def seed_with_reservation(reminder_iso, **overrides):
    reservation = {
        'id': 'res-reminder', 'productId': PRODUCT['id'], 'productName': PRODUCT['name'],
        'woodType': 'Buche', 'logLength': 50, 'productUnit': 'RM',
        'customerId': CUSTOMER['id'], 'customerName': CUSTOMER['name'],
        'quantity': 2, 'unit': 'RM', 'note': 'Abholung im Frühjahr',
        'status': 'offen', 'createdAt': '2026-12-01T10:00:00Z',
        'updatedAt': '2026-12-01T10:00:00Z', 'reminderAt': reminder_iso,
        **overrides
    }
    return make_seed([PRODUCT], [dict(CUSTOMER, phone='+49 171 1234567')], [reservation])


def run_selection_and_customer_overview(browser):
    ctx, page, dialogs, errors = open_page(browser, seed_with_customer_preference())
    try:
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Reservieren').click()
        modal = page.locator('.modal-overlay:visible')
        modal.locator('#reservationProductSelect').select_option(PRODUCT['id'])
        expect(modal.locator('#reservationProductLogLength')).to_have_value('33')
        group(modal, 'Kunde (optional)').locator('select').select_option(CUSTOMER['id'])
        expect(modal.locator('#reservationProductLogLength')).to_have_value('50')
        modal.locator('.modal-close').click()

        future = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat().replace('+00:00', 'Z')
        ctx.close()

        ctx, page, dialogs, errors = open_page(browser, seed_with_reservation(future))
        nav(page, 'Kunden')
        card = page.locator('.customer-card').first
        expect(card.locator('.customer-reservation-badge')).to_have_text('🔒 1')
        card.get_by_role('button', name='Aktion').click()
        card.get_by_role('button', name='Details').click()
        detail = page.locator('.modal-overlay:visible')
        section = detail.locator('.customer-reservations-section')
        expect(section.get_by_role('heading', name='🔒 Reservierungen')).to_be_visible()
        expect(section).to_contain_text(PRODUCT['name'])
        expect(section).to_contain_text('2 RM')
        expect(section).to_contain_text('Abholung im Frühjahr')
        assert not errors, errors
    finally:
        ctx.close()


def run_create_with_reminder(browser):
    ctx, page, dialogs, errors = open_page(browser, seed_with_customer_preference())
    try:
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Reservieren').click()
        modal = page.locator('.modal-overlay:visible')
        modal.locator('#reservationProductSelect').select_option(PRODUCT['id'])
        modal.locator('#reservationProductQuantity').fill('2')
        group(modal, 'Kunde (optional)').locator('select').select_option(CUSTOMER['id'])
        assert modal.locator('#reservationProductLogLength').input_value() == '50'
        modal.get_by_role('button', name='Hinzufügen').click()
        reminder = (datetime.now() + timedelta(days=2)).strftime('%Y-%m-%dT%H:%M')
        group(modal, 'Erinnerung (optional)').locator('input').fill(reminder)
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)
        saved = reservations(page)[0]
        assert saved['items'][0]['productId'] == PRODUCT['id'], saved
        assert saved['items'][0]['quantity'] == 2, saved
        assert saved['reminderAt'], saved
        assert saved.get('reminderDismissed') is False, saved
        parsed = datetime.fromisoformat(saved['reminderAt'].replace('Z', '+00:00'))
        assert parsed > datetime.now(timezone.utc), parsed
        assert not errors, errors
    finally:
        ctx.close()


def run_due_reminder_and_dismiss(browser):
    due = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat().replace('+00:00', 'Z')
    ctx, page, dialogs, errors = open_page(browser, seed_with_reservation(due))
    try:
        alert = page.locator('.reservation-reminder-alert')
        expect(alert).to_have_count(1)
        expect(alert).to_contain_text('Erinnerung')
        expect(alert).to_contain_text(CUSTOMER['name'])
        expect(alert).to_contain_text(PRODUCT['name'])
        expect(alert).to_contain_text('2 RM')
        expect(alert).to_contain_text('nachfragen, ob die Reservierung')
        expect(alert.locator('a[href^="tel:"]')).to_be_visible()
        alert.get_by_role('button', name='✓ Erledigt').click()
        expect(alert).to_have_count(0)
        saved = reservations(page)[0]
        assert saved['reminderDismissed'] is True, saved
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.main-content')
        expect(page.locator('.reservation-reminder-alert')).to_have_count(0)
        assert not errors, errors
    finally:
        ctx.close()


def run_future_reminder_trigger(browser):
    future = (datetime.now(timezone.utc) + timedelta(seconds=6)).isoformat().replace('+00:00', 'Z')
    ctx, page, dialogs, errors = open_page(browser, seed_with_reservation(future))
    try:
        alert = page.locator('.reservation-reminder-alert')
        expect(alert).to_have_count(0)
        expect(alert).to_have_count(1, timeout=12000)
        assert not errors, errors
    finally:
        ctx.close()


def run_edit_reminder(browser):
    future = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat().replace('+00:00', 'Z')
    ctx, page, dialogs, errors = open_page(browser, seed_with_reservation(future))
    try:
        nav(page, 'Bestellungen')
        row = page.locator('.reservations-panel .reservation-row').first
        expect(row).to_contain_text('Erinnerung')
        row.get_by_role('button', name='⏰ Erinnerung').click()
        modal = page.locator('.modal-overlay:visible')
        field = group(modal, 'Erinnerungszeitpunkt').locator('input')
        new_reminder = (datetime.now() + timedelta(days=7)).strftime('%Y-%m-%dT%H:%M')
        field.fill(new_reminder)
        modal.get_by_role('button', name='Erinnerung speichern').click()
        expect(modal).to_have_count(0)
        saved = reservations(page)[0]
        assert saved['reminderAt'] != future and saved['reminderDismissed'] is False, saved
        assert not errors, errors
    finally:
        ctx.close()


def run_customer_order_reminder(browser):
    today = datetime.now(timezone.utc).date()
    customer = dict(CUSTOMER, phone='+49 171 1234567', reminderEnabled=True,
                    reminderDaysBefore=30, reminderViaWhatsApp=True)
    orders = [
        {
            'id': 'ord-old', 'customerId': CUSTOMER['id'], 'customerName': CUSTOMER['name'],
            'deliveryDate': (today - timedelta(days=190)).isoformat(), 'status': 'abgeschlossen',
            'items': [{'productId': PRODUCT['id'], 'productName': PRODUCT['name'], 'woodType': 'Buche',
                       'logLength': 33, 'quantity': 2, 'unit': 'RM', 'pricePerUnit': 80, 'total': 160}],
            'subtotal': 160, 'deliveryCosts': 0, 'total': 160
        },
        {
            'id': 'ord-last', 'customerId': CUSTOMER['id'], 'customerName': CUSTOMER['name'],
            'deliveryDate': (today - timedelta(days=90)).isoformat(), 'status': 'abgeschlossen',
            'items': [{'productId': PRODUCT['id'], 'productName': PRODUCT['name'], 'woodType': 'Buche',
                       'logLength': 33, 'quantity': 2, 'unit': 'RM', 'pricePerUnit': 80, 'total': 160}],
            'subtotal': 160, 'deliveryCosts': 0, 'total': 160
        }
    ]
    seed = make_seed([PRODUCT], [customer]) + f"localStorage.setItem('firewoodflow_orders', {js_lit(orders)});"
    ctx, page, dialogs, errors = open_page(browser, seed)
    try:
        alert = page.locator('.customer-reminder-alert')
        expect(alert).to_have_count(1)
        expect(alert).to_contain_text('Nächste Bestellung')
        expect(alert).to_contain_text(CUSTOMER['name'])
        alert.get_by_role('button', name='✓ Erledigt').click()
        expect(alert).to_have_count(0)
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_customers'))[0]")
        assert stored.get('reminderDismissedFor'), stored
        page.reload(wait_until='networkidle')
        page.wait_for_selector('.main-content')
        expect(page.locator('.customer-reminder-alert')).to_have_count(0)

        nav(page, 'Kunden')
        page.locator('.customer-card').first.get_by_role('button', name='Aktion').click()
        page.locator('.customer-card').first.get_by_role('button', name='Details').click()
        detail = page.locator('.modal-overlay:visible')
        toggle = detail.locator('.reminder-settings-section input[type="checkbox"]').first
        expect(toggle).to_be_checked()
        toggle.uncheck()
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('firewoodflow_customers'))[0]")
        assert stored.get('reminderEnabled') is False, stored
        assert not errors, errors
    finally:
        ctx.close()


def run_mobile_layout(browser):
    due = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat().replace('+00:00', 'Z')
    ctx, page, dialogs, errors = open_page(browser, seed_with_reservation(due),
                                          viewport={'width': 390, 'height': 844}, mobile=True)
    try:
        alert = page.locator('.reservation-reminder-alert')
        expect(alert).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
        alert.get_by_role('button', name='✓ Erledigt').click()
        nav(page, 'Kunden')
        card = page.locator('.customer-card').first
        card.get_by_role('button', name='Aktion').tap()
        card.get_by_role('button', name='Details').tap()
        detail = page.locator('.modal-overlay:visible')
        expect(detail.locator('.customer-reservations-section')).to_contain_text(PRODUCT['name'])
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
        assert not errors, errors
    finally:
        ctx.close()


def run_multi_product_reservation(browser):
    p2 = dict(PRODUCT, id='prod-2', name='Fichte ofenfertig', woodType='Fichte', wood_type='Fichte',
              logLength=25, quantity=6, initial_quantity=6, quantity_splits={'25': {'quantity': 6}})
    ctx, page, dialogs, errors = open_page(browser, make_seed([PRODUCT, p2], [CUSTOMER]))
    try:
        nav(page, 'Bestellungen')
        page.get_by_role('button', name='Reservieren').click()
        modal = page.locator('.modal-overlay:visible')
        group(modal, 'Kunde (optional)').locator('select').select_option(CUSTOMER['id'])
        modal.locator('#reservationProductSelect').select_option(PRODUCT['id'])
        modal.locator('#reservationProductQuantity').fill('2')
        modal.get_by_role('button', name='Hinzufügen').click()
        modal.locator('#reservationProductSelect').select_option(p2['id'])
        modal.locator('#reservationProductQuantity').fill('1.5')
        modal.locator('#reservationProductLogLength').select_option('25')
        modal.get_by_role('button', name='Hinzufügen').click()
        expect(modal.locator('.reservation-items-editor .order-item-row')).to_have_count(2)
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)

        saved = reservations(page)[0]
        assert [item['productId'] for item in saved['items']] == [PRODUCT['id'], p2['id']], saved
        assert [item['quantity'] for item in saved['items']] == [2, 1.5], saved

        nav(page, 'Übersicht')
        row = page.locator('.reservation-dashboard-card .reservation-row').first
        expect(row).to_contain_text(PRODUCT['name'])
        expect(row).to_contain_text(p2['name'])
        expect(row).to_contain_text('1.5 RM')

        row.get_by_role('button', name='→ Bestellung').click()
        order_modal = page.locator('.modal-overlay:visible')
        expect(order_modal.locator('.order-items-editor .order-item-row')).to_have_count(2)
        expect(order_modal.locator('.order-items-editor')).to_contain_text(p2['name'])
        assert not errors, errors
    finally:
        ctx.close()


def run_edit_reservation(browser):
    p2 = dict(PRODUCT, id='prod-2', name='Fichte ofenfertig', woodType='Fichte', wood_type='Fichte',
              logLength=25, quantity=6, initial_quantity=6, quantity_splits={'25': {'quantity': 6}})
    future = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat().replace('+00:00', 'Z')
    reservation = {
        'id': 'res-edit', 'customerId': CUSTOMER['id'], 'customerName': CUSTOMER['name'],
        'items': [{
            'id': 'res-edit-item-1', 'productId': PRODUCT['id'], 'productName': PRODUCT['name'],
            'woodType': 'Buche', 'logLength': 33, 'productUnit': 'RM', 'quantity': 2, 'unit': 'RM'
        }],
        'note': 'Altnotiz', 'reminderAt': future, 'reminderDismissed': False,
        'status': 'offen', 'createdAt': '2026-12-01T10:00:00Z', 'updatedAt': '2026-12-01T10:00:00Z'
    }
    seed = make_seed([PRODUCT, p2], [CUSTOMER], [reservation])
    ctx, page, dialogs, errors = open_page(browser, seed)
    try:
        nav(page, 'Bestellungen')
        row = page.locator('.reservations-panel .reservation-row').first
        row.get_by_role('button', name='Bearbeiten').click()
        modal = page.locator('.modal-overlay:visible')
        expect(modal.get_by_role('heading', name='🔒 Reservierung bearbeiten')).to_be_visible()
        item_rows = modal.locator('.reservation-items-editor .order-item-row')
        expect(item_rows).to_have_count(1)
        expect(item_rows.first).to_contain_text(PRODUCT['name'])
        item_rows.first.locator('input[type="number"]').fill('9')
        expect(group(modal, 'Notiz (optional)').locator('textarea')).to_have_value('Altnotiz')
        assert group(modal, 'Erinnerung (optional)').locator('input').input_value()

        modal.locator('#reservationProductSelect').select_option(p2['id'])
        modal.locator('#reservationProductQuantity').fill('1.5')
        modal.locator('#reservationProductLogLength').select_option('25')
        modal.get_by_role('button', name='Hinzufügen').click()
        expect(item_rows).to_have_count(2)
        modal.locator('button[type="submit"]').click()
        expect(modal).to_have_count(0)

        saved = reservations(page)[0]
        assert saved['id'] == 'res-edit' and saved['status'] == 'offen', saved
        assert [item['productId'] for item in saved['items']] == [PRODUCT['id'], p2['id']], saved
        assert [item['quantity'] for item in saved['items']] == [9, 1.5], saved
        assert saved['reminderAt'] == future, saved
        expect(page.locator('.reservations-panel .reservation-row').first).to_contain_text(p2['name'])
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.firefox.launch(headless=True, executable_path=EXE, env=ENV)
        try:
            run_selection_and_customer_overview(browser)
            print('PASS: Kunden-Scheitlänge und Reservierungen in Kundenübersicht')
            run_create_with_reminder(browser)
            print('PASS: Reservierung mit Erinnerung anlegen')
            run_due_reminder_and_dismiss(browser)
            print('PASS: Fällige Erinnerung in der App und Erledigt-Status')
            run_future_reminder_trigger(browser)
            print('PASS: Erinnerung erscheint zum geplanten Zeitpunkt')
            run_edit_reminder(browser)
            print('PASS: Erinnerung einer Reservierung ändern')
            run_customer_order_reminder(browser)
            print('PASS: Kunden-Erinnerung funktioniert als In-App-Meldung')
            run_mobile_layout(browser)
            print('PASS: Erinnerung und Kundenreservierungen mobil ohne Überlauf')
            run_multi_product_reservation(browser)
            print('PASS: Reservierung mit mehreren Produkten und Umwandlung')
            run_edit_reservation(browser)
            print('PASS: Reservierung nachträglich bearbeiten')
        finally:
            browser.close()
