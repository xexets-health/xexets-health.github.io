// The window: the app's own pages, a document in Quick Look when one is open, and the few things the pages may ask of the Mac.
import AppKit
import WebKit

private final class Pages: WKWebView {
    // Only what stays on this Mac: the usual menu also offers web searches, look-ups and reloading.
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        super.willOpenMenu(menu, with: event)
        let kept = ["WKMenuItemIdentifierCopy", "WKMenuItemIdentifierCut", "WKMenuItemIdentifierPaste", "WKMenuItemIdentifierSpellingMenu"], acts = [#selector(NSText.copy(_:)), #selector(NSText.cut(_:)), #selector(NSText.paste(_:))]
        for i in menu.items where !kept.contains(i.identifier?.rawValue ?? "") && !(i.action.map(acts.contains) ?? false) { menu.removeItem(i) }
    }
}

@MainActor final class Main: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    let window = MainWindow(contentRect: .init(x: 0, y: 0, width: 1180, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    let web: WKWebView, home: URL
    private let look = QuickLook(), scans = Scans(), signIn: SignIn, notes: OneNote, version: String
    private var turn = 0

    init(roots: [URL], home: URL, clientId: String, version: String, store: WKWebsiteDataStore) {
        let files = Files(roots), c = WKWebViewConfiguration()
        c.setURLSchemeHandler(files, forURLScheme: Files.scheme); c.websiteDataStore = store; c.writingToolsBehavior = .none
        c.preferences.inactiveSchedulingPolicy = .none   // scanning and locking go on behind other windows
        web = Pages(frame: .zero, configuration: c); self.home = home; self.version = version; signIn = SignIn(clientId: clientId); notes = OneNote(clientId: clientId)
        super.init()
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
        files.onDocument = { [unowned self] in open($0, name: $1, kind: $2, turn: $3) }
        files.onScan = { [unowned self] in await scans.open($0, kind: $1) }
        files.onNotes = { [unowned self] in await notes.get($0) }
        web.navigationDelegate = self; web.uiDelegate = self; web.allowsMagnification = false; web.allowsLinkPreview = false; web.underPageBackgroundColor = .windowBackgroundColor
        look.tell = { [unowned self] name in Task { await event(name) } }; window.look = look
        window.title = "Health Records"; window.contentView = web; window.delegate = self; window.isReleasedWhenClosed = false; window.isRestorable = false
        window.contentMinSize = .init(width: 400, height: 520); window.center(); window.setFrameAutosaveName("Main"); signIn.window = window; notes.signIn.window = window
        web.load(URLRequest(url: home)); window.makeKeyAndOrderFront(nil)
    }

    // ---------------------------------------------------------------- documents
    private func open(_ d: Data, name: String, kind: String, turn at: Int) -> Bool {
        guard at >= turn else { return true }   // the records locked while it was on its way
        return look.show(d, name: name, kind: kind)
    }
    func closeDocument() { look.close() }
    var hasDocument: Bool { look.isOpen }
    /// Another app is in use, perhaps Preview.
    func left() { if look.isOpen { Task { await event("away") } } }
    func returned() { if look.isOpen { Task { await event("active") } } }

    // ---------------------------------------------------------------- what the pages may ask
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == Files.scheme, let q = m.body as? [String: Any], let what = q["do"] as? String else { return (nil, "refused") }
        do { return (try await answer(what, q) ?? NSNull(), nil) } catch let e as Refusal { return (nil, e.code) } catch { return (nil, "unavailable") }
    }
    private func answer(_ what: String, _ q: [String: Any]) async throws -> Any? {
        switch what {
        case "info": return ["version": version, "touch": Secrets.canTouch] as [String: Any]
        case "account": return signIn.account
        case "signIn": try await signIn.signIn()
        case "token": return try await signIn.token(force: q["force"] as? Bool ?? false)
        case "notesReady": return notes.signIn.account != nil
        case "notesSignIn": try await notes.signIn.signIn()
        case "notesForget": notes.signIn.forget()
        case "forget": signIn.forget(); notes.signIn.forget(); Secrets.remove("touch")
        case "touchCreate":
            let id = try random(16), secret = try random(32)
            try Secrets.save(secret, as: "touch", id: id, touch: true)
            do { _ = try await touch(id) } catch { Secrets.remove("touch"); throw error }   // a finger once now, so it is known to work
            return ["id": id.base64EncodedString(), "secret": secret.base64EncodedString()]
        case "touchGet":
            guard let id = (q["id"] as? String).flatMap({ Data(base64Encoded: $0) }) else { throw Refusal("unavailable") }
            return try await touch(id).base64EncodedString()
        case "close": turn = max(turn, q["turn"] as? Int ?? turn); closeDocument()
        case "chooseFolder": return await chooseFolder(q["path"] as? String ?? "")
        case "openFolder": try await openFolder(q["path"] as? String ?? "")
        case "print": printPage()
        case "scanPage": return try await scans.page(q["id"] as? Int ?? 0, q["n"] as? Int ?? 0)
        case "scanClose": scans.close(q["id"] as? Int ?? 0)
        case "scanning": scans.busy(q["on"] as? Bool ?? false)
        default: throw Refusal("refused")
        }
        return nil
    }
    private func touch(_ id: Data) async throws -> Data { try await Task.detached { try Secrets.load("touch", id: id, reason: "open your health records") }.value }
    /// Large scans stay in their folder, and a record only keeps the path. Nothing in it is read.
    private func chooseFolder(_ now: String) async -> String? {
        let o = NSOpenPanel(); o.canChooseDirectories = true; o.canChooseFiles = true; o.prompt = "Choose"; o.message = "Choose the folder or file that this record is about."
        if now.hasPrefix("/") || now.hasPrefix("~/") { o.directoryURL = URL(fileURLWithPath: (now as NSString).expandingTildeInPath) }
        return await o.beginSheetModal(for: window) == .OK ? o.url.map { ($0.path as NSString).abbreviatingWithTildeInPath } : nil
    }
    /// Shows it in Finder. Only plain folders are opened: anything else is just selected, so nothing is ever started.
    private func openFolder(_ path: String) async throws {
        guard path.hasPrefix("/") || path.hasPrefix("~/") else { throw Refusal("refused") }
        let url = URL(fileURLWithPath: (path as NSString).expandingTildeInPath)
        let plain = await Task.detached { (try? url.resourceValues(forKeys: [.isDirectoryKey, .isPackageKey])).map { $0.isDirectory == true && $0.isPackage != true } }.value
        guard let plain else { throw Refusal("missing") }
        if plain { guard NSWorkspace.shared.selectFile(nil, inFileViewerRootedAtPath: url.path) else { throw Refusal("unavailable") } } else { NSWorkspace.shared.activateFileViewerSelecting([url]) }
    }
    func printPage() {
        let o = web.printOperation(with: .shared); o.view?.frame = web.bounds
        o.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    /// Runs one of the page's own actions and waits for it: "new", "find", "settings", "side" or "lock".
    func event(_ name: String) async { _ = try? await web.callAsyncJavaScript("await globalThis.macEvent?.(name)", arguments: ["name": name], contentWorld: .page) }
    /// For sleep and quitting: hides everything at once, then locks, and ends any scanning. Waits, but not for ever: the Mac may be going to sleep.
    func lockNow(wait seconds: Double) {
        closeDocument(); scans.closeAll()
        var done = false
        Task { await event("sleep"); done = true }
        let end = Date.now + seconds
        while !done, Date.now < end { RunLoop.main.run(mode: .default, before: min(end, .now + 0.05)) }
    }

    // ---------------------------------------------------------------- staying inside
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url else { return .cancel }
        if a.shouldPerformDownload, u.scheme == "blob", a.sourceFrame.securityOrigin.protocol == Files.scheme { return .download }
        return a.targetFrame?.isMainFrame == true && u.scheme == Files.scheme && u.host() == home.host() && u.path == home.path ? .allow : .cancel
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { closeDocument(); scans.closeAll(); w.load(URLRequest(url: home)) }
    func webView(_ w: WKWebView, didStartProvisionalNavigation n: WKNavigation!) { turn = 0; closeDocument(); scans.closeAll() }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo) async -> [URL]? {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = false; o.allowedContentTypes = [.pdf, .jpeg, .png, .heic]
        return await o.beginSheetModal(for: window) == .OK ? o.urls : nil
    }
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String) async -> URL? {
        let s = NSSavePanel(); s.nameFieldStringValue = name; s.allowedContentTypes = [.zip]
        guard await s.beginSheetModal(for: window) == .OK, let u = s.url else { return nil }
        try? FileManager.default.removeItem(at: u)   // the panel has asked about replacing it
        return u
    }
    func download(_ d: WKDownload, didFailWithError e: any Error, resumeData: Data?) {
        guard (e as NSError).code != NSURLErrorCancelled else { return }
        let a = NSAlert(); a.messageText = "The copy couldn't be saved"; a.informativeText = "Check that there is enough space, then try again."; a.beginSheetModal(for: window)
    }
}
