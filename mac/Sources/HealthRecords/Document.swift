// The original document beside its record, in Apple's viewer. It lives in memory only and goes when the records lock.
import PDFKit

private final class QuietPDF: PDFView {
    // The usual menu offers to look words up or search the web for them, which would send them away.
    override func menu(for event: NSEvent) -> NSMenu? { let m = NSMenu(); m.addItem(withTitle: "Copy", action: #selector(copy(_:)), keyEquivalent: ""); return m }
}

@MainActor final class DocumentPane: NSView, NSSearchFieldDelegate, PDFViewDelegate {
    private let pdf = QuietPDF(), name = NSTextField(labelWithString: ""), search = NSSearchField(), result = NSTextField(labelWithString: "")
    private var hits: [PDFSelection] = [], at = 0
    var onClose: () -> Void = {}
    var isEmpty: Bool { pdf.document == nil }

    override init(frame: NSRect) {
        super.init(frame: frame)
        func button(_ symbol: String, _ label: String, _ action: Selector) -> NSButton {
            let b = NSButton(image: NSImage(systemSymbolName: symbol, accessibilityDescription: label)!, target: self, action: action); b.bezelStyle = .accessoryBarAction; b.toolTip = label; return b
        }
        name.lineBreakMode = .byTruncatingMiddle; name.font = .systemFont(ofSize: 13, weight: .semibold); name.setContentCompressionResistancePriority(.defaultLow, for: .horizontal); name.setContentHuggingPriority(.defaultLow, for: .horizontal)
        result.textColor = .secondaryLabelColor; result.font = .systemFont(ofSize: 11)
        search.placeholderString = "Find in document"; search.delegate = self; search.target = self; search.action = #selector(find); search.sendsWholeSearchString = true; search.recentsAutosaveName = nil; search.maximumRecents = 0
        let bar = NSStackView(views: [name, result, search, button("minus.magnifyingglass", "Zoom out", #selector(smaller)), button("plus.magnifyingglass", "Zoom in", #selector(larger)), button("rotate.right", "Turn", #selector(turn)), button("xmark", "Close document", #selector(closeIt))])
        bar.spacing = 8; bar.edgeInsets = .init(top: 8, left: 12, bottom: 8, right: 12)
        pdf.autoScales = true; pdf.displayMode = .singlePageContinuous; pdf.delegate = self; pdf.backgroundColor = .underPageBackgroundColor
        for v in [bar, pdf] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = false; addSubview(v) }
        NSLayoutConstraint.activate([bar.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor), bar.leadingAnchor.constraint(equalTo: leadingAnchor), bar.trailingAnchor.constraint(equalTo: trailingAnchor), search.widthAnchor.constraint(equalToConstant: 150),
                                     pdf.topAnchor.constraint(equalTo: bar.bottomAnchor), pdf.leadingAnchor.constraint(equalTo: leadingAnchor), pdf.trailingAnchor.constraint(equalTo: trailingAnchor), pdf.bottomAnchor.constraint(equalTo: bottomAnchor)])
    }
    required init?(coder: NSCoder) { fatalError() }
    override func draw(_ dirtyRect: NSRect) { NSColor.windowBackgroundColor.setFill(); dirtyRect.fill() }

    func show(_ d: Data, name title: String, kind: String) -> Bool {
        var doc: PDFDocument?
        if kind == "pdf" { doc = PDFDocument(data: d) }
        else if let image = NSImage(data: d), let page = PDFPage(image: image) { doc = PDFDocument(); doc!.insert(page, at: 0) }
        guard let doc, doc.pageCount > 0, !doc.isLocked else { return false }
        clear(); name.stringValue = title; name.toolTip = title; search.isHidden = kind != "pdf"; pdf.document = doc; pdf.autoScales = true; pdf.goToFirstPage(nil)
        return true
    }
    func clear() { pdf.document = nil; hits = []; at = 0; name.stringValue = ""; name.toolTip = nil; search.stringValue = ""; result.stringValue = "" }
    #if TRIAL
    /// What the viewer holds, drawn by itself: pictures of the window leave its pages blank.
    func check(_ to: URL) -> String {
        guard let p = pdf.document?.page(at: 0) else { return "no page" }
        if let d = p.thumbnail(of: .init(width: 700, height: 900), for: .mediaBox).tiffRepresentation { try? NSBitmapImageRep(data: d)?.representation(using: .png, properties: [:])?.write(to: to) }
        return "\(pdf.document!.pageCount) pages, visible \(pdf.visiblePages.count), zoom \(pdf.scaleFactor), text: \((p.string ?? "").prefix(80))"
    }
    #endif

    @objc private func smaller() { pdf.zoomOut(nil) }
    @objc private func larger() { pdf.zoomIn(nil) }
    @objc private func turn() { guard let p = pdf.currentPage else { return }; p.rotation += 90; pdf.layoutDocumentView() }
    @objc private func closeIt() { onClose() }
    /// Return again goes to the next one.
    @objc private func find() {
        let t = search.stringValue.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty, let doc = pdf.document else { hits = []; pdf.highlightedSelections = nil; result.stringValue = ""; return }
        if hits.first?.string?.compare(t, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame { at = (at + 1) % hits.count }
        else { hits = doc.findString(t, withOptions: [.caseInsensitive, .diacriticInsensitive]); at = 0; for h in hits { h.color = .systemYellow }; pdf.highlightedSelections = hits }
        result.stringValue = hits.isEmpty ? "Not found" : "\(at + 1) of \(hits.count)"
        if !hits.isEmpty { pdf.go(to: hits[at]); pdf.setCurrentSelection(hits[at], animate: true) }
    }
    /// Links in a document would open the browser.
    nonisolated func pdfViewWillClick(onLink sender: PDFView, with url: URL) {}
}
