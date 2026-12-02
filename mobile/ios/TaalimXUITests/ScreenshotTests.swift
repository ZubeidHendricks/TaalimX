import XCTest

/// Captures App Store screenshots against a local, seeded backend (Debug build → localhost:4000).
/// Run: mobile/ios/scripts/screenshots.sh  (seeds nothing itself; see backend `npm run seed`)
final class ScreenshotTests: XCTestCase {
    private var app: XCUIApplication!
    private var outDir: String { ProcessInfo.processInfo.environment["SCREENSHOT_DIR"] ?? NSTemporaryDirectory() }
    private let demoPassword = "Demo1234!"   // backend/scripts/seed.js demo accounts (local only)

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en-GB)", "-AppleLocale", "en_ZA"]
        addUIInterruptionMonitor(withDescription: "System alerts") { alert in
            for label in ["Allow", "Allow While Using App", "OK", "Don’t Allow"] where alert.buttons[label].exists {
                alert.buttons[label].tap(); return true
            }
            return false
        }
    }

    func testParentScreens() {
        app.launch()
        signOutIfNeeded()
        snap("01-welcome")
        signIn("nadia.parent@demo.taalimx.local")
        tab("Teachers"); popToRoot(); pause(); snap("02-teachers")
        let teacher = app.buttons.containing(NSPredicate(format: "label CONTAINS 'Yusuf'")).firstMatch
        if teacher.waitForExistence(timeout: 5) { teacher.tap(); pause(); snap("03-teacher-profile"); popToRoot() }
        tab("My classes"); pause(); snap("04-my-classes")
        tab("Payments"); pause(); snap("05-payments")
        tab("Account"); pause(); snap("06-account")
        signOutIfNeeded()
    }

    func testTeacherScreens() {
        app.launch()
        signOutIfNeeded()
        signIn("yusuf.teacher@demo.taalimx.local")
        tab("Classes"); pause(); snap("07-teacher-classes")
        tab("Earnings"); pause(); snap("08-teacher-earnings")
        signOutIfNeeded()
    }

    // MARK: helpers

    private func signIn(_ email: String) {
        let field = app.textFields["Email"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap(); field.typeText(email)
        let pw = app.secureTextFields["Password"]
        pw.tap(); pw.typeText(demoPassword)
        app.buttons["Sign in"].firstMatch.tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 15), "signed in")
        app.tap() // trigger interruption monitor for any permission alert
    }

    private func signOutIfNeeded() {
        guard app.tabBars.firstMatch.waitForExistence(timeout: 3) else { return }
        tab("Account")
        let out = app.buttons.containing(NSPredicate(format: "label CONTAINS[c] 'Sign out'")).firstMatch
        for _ in 0..<4 where !out.isHittable { app.swipeUp() }
        if out.exists { out.tap() }
        let confirm = app.buttons.containing(NSPredicate(format: "label CONTAINS[c] 'Sign out'")).element(boundBy: 1)
        if confirm.waitForExistence(timeout: 2) { confirm.tap() }
        _ = app.textFields["Email"].waitForExistence(timeout: 5)
    }

    /// The app restores the last navigation path, so swipe back until the tab's root list shows.
    private func popToRoot() {
        for _ in 0..<3 {
            if app.searchFields.firstMatch.waitForExistence(timeout: 1.5) { return }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
               .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
            Thread.sleep(forTimeInterval: 0.8)
        }
    }

    private func tab(_ name: String) {
        let b = app.tabBars.buttons[name]
        if b.waitForExistence(timeout: 10) { b.tap() }
    }

    private func pause() { Thread.sleep(forTimeInterval: 2.5) }  // let lists load and animations settle

    private func snap(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let dir = URL(fileURLWithPath: outDir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? png.write(to: dir.appendingPathComponent("\(name).png"))
        let a = XCTAttachment(data: png, uniformTypeIdentifier: "public.png"); a.name = name; a.lifetime = .keepAlways; add(a)
    }
}
