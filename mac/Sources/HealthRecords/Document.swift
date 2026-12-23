// One document in Quick Look. It can only show files, so a readable copy is on this Mac while it is open, in a folder only this user can read.
import AppKit
import Quartz

@MainActor final class QuickLook: NSObject, QLPreviewPanelDataSource, QLPreviewPanelDelegate {
    private static let folder = FileManager.default.temporaryDirectory.appending(path: "\(Bundle.main.bundleIdentifier ?? "health-records").quicklook", directoryHint: .isDirectory)
    private static let endings = ["pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic"]
    private var file: URL?, watch: Any?, last = Date.distantPast
    /// "active" while it is being used, "closed" once it is gone.
    var tell: (String) -> Void = { _ in }
    var isOpen: Bool { file != nil }
    private var panel: QLPreviewPanel? { QLPreviewPanel.sharedPreviewPanelExists() ? QLPreviewPanel.shared() : nil }

    override init() { super.init(); Self.sweep() }
    /// Also takes away what a crash may have left.
    static func sweep() { try? FileManager.default.removeItem(at: folder) }

    func show(_ d: Data, name: String, kind: String) -> Bool {
        guard let ending = Self.endings[kind] else { return false }
        var plain = String(name.map { "/:\\\0\n\r".contains($0) ? "-" : $0 }.prefix(120)); while plain.hasPrefix(".") { plain.removeFirst() }
        if (plain as NSString).pathExtension.lowercased() != ending { plain += ".\(ending)" }
        // A folder of its own each time: Quick Look remembers what it showed under the same name.
        let home = Self.folder.appending(path: UUID().uuidString, directoryHint: .isDirectory), u = home.appending(path: plain), old = file
        do {
            try FileManager.default.createDirectory(at: home, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            guard FileManager.default.createFile(atPath: u.path, contents: d, attributes: [.posixPermissions: 0o400]) else { return false }
        } catch { return false }
        file = u
        if let old { Self.remove(old) }
        guard let p = QLPreviewPanel.shared() else { close(); return false }
        if p.isVisible { p.reloadData() } else { p.makeKeyAndOrderFront(nil) }
        // The page can't see what happens in Quick Look, and would lock as if nobody were there.
        if watch == nil { watch = NSEvent.addLocalMonitorForEvents(matching: [.mouseMoved, .leftMouseDown, .scrollWheel, .keyDown, .magnify, .leftMouseDragged]) { [weak self] e in
            MainActor.assumeIsolated { if let self, Date.now.timeIntervalSince(self.last) > 5 { self.last = .now; self.tell("active") } }
            return e
        } }
        return true
    }
    private static func remove(_ u: URL) { try? FileManager.default.removeItem(at: u.deletingLastPathComponent()) }

    /// Locking, or another page: gone at once.
    func close() {
        if let p = panel, p.isVisible, p.dataSource === self { p.orderOut(nil) }
        ended(); Self.sweep()
    }
    private func ended() {
        if let watch { NSEvent.removeMonitor(watch) }; watch = nil
        guard file != nil else { return }
        file = nil; tell("closed")
    }

    // What the window passes on, from Quick Look looking for someone to control it.
    func begin(_ p: QLPreviewPanel) { p.dataSource = self; p.delegate = self }
    func end(_ p: QLPreviewPanel) {
        p.dataSource = nil; p.delegate = nil
        let old = file; ended()
        // "Open with Preview" closes the panel first: Preview needs a moment to load the file.
        if let old { DispatchQueue.main.asyncAfter(deadline: .now() + 20) { Self.remove(old) } }
    }
    nonisolated func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int { MainActor.assumeIsolated { file == nil ? 0 : 1 } }
    nonisolated func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> (any QLPreviewItem)! { MainActor.assumeIsolated { file as NSURL? } }
}

final class MainWindow: NSWindow {
    var look: QuickLook?
    override func acceptsPreviewPanelControl(_ panel: QLPreviewPanel!) -> Bool { MainActor.assumeIsolated { look?.isOpen ?? false } }
    override func beginPreviewPanelControl(_ panel: QLPreviewPanel!) { MainActor.assumeIsolated { look?.begin(panel) } }
    override func endPreviewPanelControl(_ panel: QLPreviewPanel!) { MainActor.assumeIsolated { look?.end(panel) } }
}
