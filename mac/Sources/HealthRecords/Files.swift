// Hands the app's own files to its window, and takes documents from it. Nothing else on this Mac can be asked for.
import WebKit

@MainActor final class Files: NSObject, WKURLSchemeHandler {
    static let scheme = "healthrecords"
    private static let types = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "png": "image/png", "wasm": "application/wasm", "webmanifest": "application/json", "gz": "application/octet-stream"]
    private let known: [String: URL]
    var onDocument: (Data, String, String, Int) -> Bool = { _, _, _, _ in false }
    var onScan: (Data, String) async -> Data? = { _, _ in nil }
    var onNotes: (String) async -> (status: Int, wait: String, body: Data) = { _ in (404, "", Data()) }
    private var waiting = Set<ObjectIdentifier>()

    /// roots: folders whose files may be served. The list is made once, so no address can lead anywhere else.
    init(_ roots: [URL]) {
        var all: [String: URL] = [:]
        for root in roots.map({ $0.resolvingSymlinksInPath() }) {
            guard let walk = FileManager.default.enumerator(atPath: root.path) else { continue }
            while let path = walk.nextObject() as? String {
                let f = root.appending(path: path)
                if f.lastPathComponent.hasPrefix(".") { walk.skipDescendants(); continue }
                if Self.types[f.pathExtension] != nil, all["/" + path] == nil { all["/" + path] = f }
            }
        }
        all["/"] = all["/index.html"]; known = all
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let q = task.request, path = q.url?.path ?? ""
        func answer(_ status: Int, _ type: String, _ d: Data, _ more: [String: String] = [:]) {
            task.didReceive(HTTPURLResponse(url: q.url!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"].merging(more) { a, _ in a })!)
            task.didReceive(d); task.didFinish()
        }
        if path == "/mac/document", q.httpMethod == "POST" {
            let head = { (n: String) in q.value(forHTTPHeaderField: n) ?? "" }
            let ok = onDocument(q.httpBody ?? Data(), head("X-Name").removingPercentEncoding ?? "", head("X-Kind"), Int(head("X-Turn")) ?? -1)
            return answer(ok ? 200 : 422, "text/plain", Data())
        }
        if path == "/mac/scan", q.httpMethod == "POST" {
            let me = ObjectIdentifier(task); waiting.insert(me)
            Task { let r = await onScan(q.httpBody ?? Data(), q.value(forHTTPHeaderField: "X-Kind") ?? ""); if waiting.remove(me) != nil { answer(r == nil ? 422 : 200, "application/json", r ?? Data()) } }
            return
        }
        if path == "/mac/onenote", q.httpMethod == "GET" {
            let me = ObjectIdentifier(task); waiting.insert(me)
            Task { let r = await onNotes(q.value(forHTTPHeaderField: "X-Path")?.removingPercentEncoding ?? ""); if waiting.remove(me) != nil { answer(r.status, "application/octet-stream", r.body, ["Retry-After": r.wait]) } }
            return
        }
        guard q.httpMethod == "GET", let f = known[path], let d = try? Data(contentsOf: f) else { return answer(404, "text/plain", Data()) }
        answer(200, Self.types[f.pathExtension]!, d)
    }
    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) { waiting.remove(ObjectIdentifier(task)) }   // answering it now would be an error
}
