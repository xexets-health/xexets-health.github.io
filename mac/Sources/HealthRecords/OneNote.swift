// Reads OneNote for the import, with a sign-in of its own that can only read notes and is never written to disk.
import Foundation

@MainActor final class OneNote: NSObject, URLSessionTaskDelegate {
    let signIn: SignIn
    private nonisolated static let graph = "https://graph.microsoft.com/v1.0"
    init(clientId: String) { signIn = SignIn(clientId: clientId, for: SignIn.notes, lasting: false) }

    /// Only addresses of the user's own notes, and nothing that climbs out of them.
    nonisolated static func address(_ path: String) -> URL? {
        guard let u = URL(string: graph + path), u.scheme == "https", u.host() == "graph.microsoft.com", u.user() == nil, u.port == nil else { return nil }
        let p = u.path
        guard p.range(of: #"^/v1\.0/(me|users/[^/]+|users\('[^'/]+'\))/onenote/"#, options: .regularExpression) != nil, !p.contains(".."), !p.contains("\\") else { return nil }
        return u
    }
    /// 401: sign in again. 502: no connection. Anything else is OneNote's own answer.
    func get(_ path: String) async -> (status: Int, wait: String, body: Data) {
        guard let u = Self.address(path) else { return (404, "", Data()) }
        let c = URLSessionConfiguration.ephemeral; c.urlCache = nil; c.timeoutIntervalForRequest = 120
        let web = URLSession(configuration: c, delegate: self, delegateQueue: nil); defer { web.finishTasksAndInvalidate() }
        for again in [false, true] {
            var q = URLRequest(url: u)
            do { q.setValue("Bearer \(try await signIn.token(force: again)["token"]!)", forHTTPHeaderField: "Authorization") }
            catch { return ((error as? Refusal)?.code == "offline" ? 502 : 401, "", Data()) }
            guard let (d, a) = try? await web.data(for: q), let r = a as? HTTPURLResponse else { return (502, "", Data()) }
            if r.statusCode == 401, !again { continue }
            return (r.statusCode == 502 ? 503 : r.statusCode, r.value(forHTTPHeaderField: "Retry-After") ?? "", r.statusCode == 200 ? d : Data())
        }
        return (401, "", Data())
    }
    /// A file may be kept elsewhere at Microsoft. The sign-in doesn't go along.
    nonisolated func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest q: URLRequest) async -> URLRequest? {
        guard q.url?.scheme == "https" else { return nil }
        var next = q; if q.url?.host() != "graph.microsoft.com" { next.setValue(nil, forHTTPHeaderField: "Authorization") }
        return next
    }
}
