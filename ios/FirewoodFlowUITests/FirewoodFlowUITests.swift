//
//  FirewoodFlowUITests.swift
//  FirewoodFlowUITests
//
//  Created by Torsten Johannsen on 15.09.25.
//

import XCTest

final class FirewoodFlowUITests: XCTestCase {

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testDashboardZeigtKarten() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.staticTexts["Gesamtbestand"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Offene Lieferungen"].exists)
        XCTAssertTrue(app.staticTexts["Bestellungen"].exists)
        XCTAssertTrue(app.staticTexts["Kunden"].exists)
    }

    @MainActor
    func testBerichteNavigation() throws {
        let app = XCUIApplication()
        app.launch()

        app.tabBars.buttons["Berichte"].tap()
        XCTAssertTrue(app.staticTexts["Bestandsübersicht"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Verkauf nach Monat"].exists)
        XCTAssertTrue(app.staticTexts["Umschlagshäufigkeit"].exists)
        XCTAssertTrue(app.staticTexts["Nachbestellvorschläge"].exists)

        // Bestandsübersicht
        app.staticTexts["Bestandsübersicht"].tap()
        XCTAssertTrue(app.navigationBars["Bestandsübersicht"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // Verkauf nach Monat
        app.staticTexts["Verkauf nach Monat"].tap()
        XCTAssertTrue(app.navigationBars["Verkauf nach Monat"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // Umschlagshäufigkeit
        app.staticTexts["Umschlagshäufigkeit"].tap()
        XCTAssertTrue(app.navigationBars["Umschlagshäufigkeit"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.element(boundBy: 0).tap()

        // Nachbestellvorschläge
        app.staticTexts["Nachbestellvorschläge"].tap()
        XCTAssertTrue(app.navigationBars["Nachbestellvorschläge"].waitForExistence(timeout: 5))
    }
}
