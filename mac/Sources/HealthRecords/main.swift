// Health Records for Mac. The records themselves are looked after by the same code as the web app, bundled with this one.
import AppKit
import Quartz
import WebKit

@MainActor final class Delegate: NSObject, NSApplicationDelegate {
    var main: Main!

    func applicationDidFinishLaunching(_ n: Notification) {
        NSApp.mainMenu = menu()
        let info = { (k: String) in Bundle.main.object(forInfoDictionaryKey: k) as? String ?? "" }
        #if TRIAL
        // Only for trying the app during development: invented records, from the working folder, and nothing kept.
        let root = URL(filePath: ProcessInfo.processInfo.environment["HR_ROOT"]!)
        main = Main(roots: [URL(filePath: ProcessInfo.processInfo.environment["HR_WEB"]!), root], home: URL(string: ProcessInfo.processInfo.environment["HR_HOME"] ?? "\(Files.scheme)://localhost/?demo=records")!, clientId: "", version: "trial", store: .nonPersistent())
        Task { await trial() }
        #else
        main = Main(roots: [Bundle.main.resourceURL!.appending(path: "web")], home: URL(string: "\(Files.scheme)://app/")!, clientId: info("ClientID"), version: info("CFBundleShortVersionString"), store: .default())
        #endif
        let space = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.willSleepNotification, NSWorkspace.sessionDidResignActiveNotification] { space.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.main.lockNow(wait: 3) } } }
        DistributedNotificationCenter.default().addObserver(forName: .init("com.apple.screenIsLocked"), object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.main.lockNow(wait: 3) } }
        NSApp.activate()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }
    func applicationDidResignActive(_ n: Notification) { main?.left() }
    func applicationDidBecomeActive(_ n: Notification) { main?.returned() }
    func applicationWillTerminate(_ n: Notification) { QuickLook.sweep() }
    /// Locking keeps whatever was being typed, encrypted.
    func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply { main?.lockNow(wait: 3); return .terminateNow }

    @objc func newRecord() { Task { await main.event("new") } }
    @objc func settings() { Task { await main.event("settings") } }
    @objc func lock() { Task { await main.event("lock") } }
    @objc func find() { Task { await main.event("find") } }
    @objc func toggleList() { Task { await main.event("side") } }
    @objc func printIt() { main.printPage() }

    private func menu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [(String, Selector?, String, NSEvent.ModifierFlags)]) -> NSMenu {
            let m = NSMenu(title: title), top = NSMenuItem(); top.submenu = m; bar.addItem(top)
            for (t, a, k, mods) in items { if t.isEmpty { m.addItem(.separator()) } else { let i = m.addItem(withTitle: t, action: a, keyEquivalent: k); i.keyEquivalentModifierMask = mods; if let a, responds(to: a), a != #selector(NSObject.copy) { i.target = self } } }
            return m
        }
        let c = NSEvent.ModifierFlags.command
        _ = add("Health Records", [("About Health Records", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", c), ("", nil, "", c), ("Settings…", #selector(settings), ",", c), ("Lock", #selector(lock), "l", c), ("", nil, "", c),
            ("Hide Health Records", #selector(NSApplication.hide(_:)), "h", c), ("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), ("", nil, "", c), ("Quit Health Records", #selector(NSApplication.terminate(_:)), "q", c)])
        _ = add("File", [("New Record", #selector(newRecord), "n", c), ("", nil, "", c), ("Close", #selector(NSWindow.performClose(_:)), "w", c), ("Print…", #selector(printIt), "p", c)])
        _ = add("Edit", [("Undo", Selector(("undo:")), "z", c), ("Redo", Selector(("redo:")), "z", [.command, .shift]), ("", nil, "", c), ("Cut", #selector(NSText.cut(_:)), "x", c), ("Copy", #selector(NSText.copy(_:)), "c", c), ("Paste", #selector(NSText.paste(_:)), "v", c),
            ("Select All", #selector(NSText.selectAll(_:)), "a", c), ("", nil, "", c), ("Search Records", #selector(find), "f", c)])
        _ = add("View", [("Show or Hide List", #selector(toggleList), "s", [.command, .control])])
        NSApp.windowsMenu = add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m", c), ("Zoom", #selector(NSWindow.performZoom(_:)), "", c)])
        return bar
    }

    #if TRIAL
    /// HR_SCRIPT: a file of JavaScript to run in the page. HR_SHOTS: a folder for pictures of the window.
    private func files() -> String {
        let dir = FileManager.default.temporaryDirectory.appending(path: "health-records.quicklook")
        return (FileManager.default.enumerator(atPath: dir.path)?.compactMap { $0 as? String } ?? []).filter { $0.contains(".") }.map { "\(($0 as NSString).lastPathComponent) \(String((try? FileManager.default.attributesOfItem(atPath: dir.path + "/" + $0)[.posixPermissions] as? Int) ?? 0, radix: 8))" }.joined(separator: ", ")
    }
    private func trial() async {
        let e = ProcessInfo.processInfo.environment; setbuf(stdout, nil)
        guard let s = e["HR_SCRIPT"], let code = try? String(contentsOfFile: s, encoding: .utf8) else { return }
        NSApp.appearance = NSAppearance(named: e["HR_DARK"] != nil ? .darkAqua : .aqua)
        try? await Task.sleep(for: .seconds(2))
        for (i, part) in code.components(separatedBy: "\n//---\n").enumerated() {
            if part.hasPrefix("//native close") { QLPreviewPanel.shared()?.close(); print("panel closed") } else if part.hasPrefix("//native lock") { main.lockNow(wait: 3); print("lock", main.hasDocument) }
            else { do { print(i, try await main.web.callAsyncJavaScript(part, contentWorld: .page) ?? "-") } catch { print(i, "ERROR", (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error) } }
            try? await Task.sleep(for: .seconds(0.8)); print(i, "document", main.hasDocument, files())
            if let dir = e["HR_SHOTS"], !part.contains("no picture"), let v = main.window.contentView, let r = v.bitmapImageRepForCachingDisplay(in: v.bounds) {
                v.cacheDisplay(in: v.bounds, to: r); try? r.representation(using: .png, properties: [:])?.write(to: URL(filePath: "\(dir)/mac-\(i).png"))
            }
        }
        exit(0)
    }
    #endif
}

MainActor.assumeIsolated {
    let app = NSApplication.shared, d = Delegate()
    app.setActivationPolicy(.regular); app.delegate = d
    withExtendedLifetime(d) { app.run() }
}
