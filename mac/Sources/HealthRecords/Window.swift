// The window: the app's own pages, with a document beside them when one is open, and the few things the pages may ask of the Mac.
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
    let window = NSWindow(contentRect: .init(x: 0, y: 0, width: 1180, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    let web: WKWebView, home: URL
    private let split = NSSplitView(), pane = DocumentPane(), signIn: SignIn, version: String
    private var turn = 0

    init(roots: [URL], home: URL, clientId: String, version: String, store: WKWebsiteDataStore) {
        let files = Files(roots), c = WKWebViewConfiguration()
        c.setURLSchemeHandler(files, forURLScheme: Files.scheme); c.websiteDataStore = store; c.writingToolsBehavior = .none
        web = Pages(frame: .zero, configuration: c); self.home = home; self.version = version; signIn = SignIn(clientId: clientId)
        super.init()
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
        files.onDocument = { [unowned self] in open($0, name: $1, kind: $2, turn: $3) }
        web.navigationDelegate = self; web.uiDelegate = self; web.allowsMagnification = false; web.allowsLinkPreview = false; web.underPageBackgroundColor = .windowBackgroundColor
        pane.onClose = { [unowned self] in closeDocument() }
        split.isVertical = true; split.dividerStyle = .thin; split.addArrangedSubview(web)
        window.title = "Health Records"; window.contentView = split; window.delegate = self; window.isReleasedWhenClosed = false; window.isRestorable = false
        window.contentMinSize = .init(width: 400, height: 520); window.center(); window.setFrameAutosaveName("Main"); signIn.window = window
        web.load(URLRequest(url: home)); window.makeKeyAndOrderFront(nil)
    }

    // ---------------------------------------------------------------- documents
    private func open(_ d: Data, name: String, kind: String, turn at: Int) -> Bool {
        guard at >= turn else { return true }   // the records locked while it was on its way
        let was = pane.superview != nil
        guard pane.show(d, name: name, kind: kind) else { if was && pane.isEmpty { closeDocument() }; return false }
        if !was { split.addArrangedSubview(pane); split.layoutSubtreeIfNeeded(); split.setPosition(split.bounds.width / 2, ofDividerAt: 0) }
        return true
    }
    func closeDocument() { pane.clear(); pane.removeFromSuperview() }
    var hasDocument: Bool { pane.superview != nil }
    #if TRIAL
    func checkDocument(_ to: URL) -> String { pane.check(to) }
    #endif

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
        case "forget": signIn.forget(); Secrets.remove("touch")
        case "touchCreate":
            let id = try random(16), secret = try random(32)
            try Secrets.save(secret, as: "touch", id: id, touch: true)
            do { _ = try await touch(id) } catch { Secrets.remove("touch"); throw error }   // a finger once now, so it is known to work
            return ["id": id.base64EncodedString(), "secret": secret.base64EncodedString()]
        case "touchGet":
            guard let id = (q["id"] as? String).flatMap({ Data(base64Encoded: $0) }) else { throw Refusal("unavailable") }
            return try await touch(id).base64EncodedString()
        case "close": turn = max(turn, q["turn"] as? Int ?? turn); closeDocument()
        case "cover": pane.isHidden = q["on"] as? Bool ?? true
        case "print": printPage()
        default: throw Refusal("refused")
        }
        return nil
    }
    private func touch(_ id: Data) async throws -> Data { try await Task.detached { try Secrets.load("touch", id: id, reason: "open your health records") }.value }
    func printPage() {
        let o = web.printOperation(with: .shared); o.view?.frame = web.bounds
        o.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    /// Runs one of the page's own actions and waits for it: "new", "find", "settings" or "lock".
    func event(_ name: String) async { _ = try? await web.callAsyncJavaScript("await globalThis.macEvent?.(name)", arguments: ["name": name], contentWorld: .page) }
    /// Hides everything at once, then locks. Waits, but not for ever: the Mac may be going to sleep.
    func lockNow(wait seconds: Double) {
        pane.isHidden = true
        var done = false
        Task { await event("lock"); done = true }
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
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { closeDocument(); w.load(URLRequest(url: home)) }
    func webView(_ w: WKWebView, didStartProvisionalNavigation n: WKNavigation!) { turn = 0; closeDocument(); pane.isHidden = false }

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
