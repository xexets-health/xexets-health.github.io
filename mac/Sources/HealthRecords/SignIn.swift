// Microsoft sign-in for a personal account, in the system's own sign-in window. The app never sees the password.
import AuthenticationServices
import CryptoKit
import Foundation

@MainActor final class SignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    private struct Kept: Codable { var refresh: String; let id: String, name: String }
    private static let host = "https://login.microsoftonline.com/consumers/oauth2/v2.0/", bundle = "io.github.xexets-health.mac"
    private static let scheme = "msauth.\(bundle)", redirect = "\(scheme)://auth"
    nonisolated static let folder = "Files.ReadWrite.AppFolder", notes = "Notes.Read"

    private let clientId: String, scopes: String, lasting: Bool
    private var kept: Kept?, looked = false, access: (token: String, until: Date)?, session: ASWebAuthenticationSession?, renewing: Task<String, Error>?
    weak var window: NSWindow?
    /// One permission each. lasting: remembered by this Mac; otherwise it is only in memory, until the app quits.
    init(clientId: String, for scope: String = folder, lasting: Bool = true) { self.clientId = clientId; self.lasting = lasting; scopes = "https://graph.microsoft.com/\(scope) openid profile offline_access" }
    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { MainActor.assumeIsolated { window ?? ASPresentationAnchor() } }

    private func current() -> Kept? {
        if !looked, lasting { looked = true; kept = (try? Secrets.load("signin")).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) } }
        return kept
    }
    private func keep(_ k: Kept) throws { if lasting { try Secrets.save(JSONEncoder().encode(k), as: "signin", touch: false) }; kept = k; looked = true }
    var account: [String: String]? { current().map { ["id": $0.id, "name": $0.name] } }

    func signIn() async throws {
        let url64 = { (d: Data) in d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") }
        let verifier = url64(try random(32)), state = url64(try random(16))
        var u = URLComponents(string: Self.host + "authorize")!
        u.queryItems = ["client_id": clientId, "response_type": "code", "redirect_uri": Self.redirect, "scope": scopes, "state": state, "prompt": "select_account",
                        "code_challenge": url64(Data(SHA256.hash(data: Data(verifier.utf8)))), "code_challenge_method": "S256"].map { URLQueryItem(name: $0, value: $1) }
        let back: URL = try await withCheckedThrowingContinuation { answer in
            var waiting = true
            func done(_ url: URL?) { if waiting { waiting = false; answer.resume(with: url.map { .success($0) } ?? .failure(Refusal("cancelled"))) } }
            let s = ASWebAuthenticationSession(url: u.url!, callback: .customScheme(Self.scheme)) { url, _ in DispatchQueue.main.async { done(url) } }
            s.presentationContextProvider = self; session = s
            if !s.start() { done(nil) }
        }
        session = nil
        let q = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? [], value = { (n: String) in q.first { $0.name == n }?.value }
        guard value("state") == state, let code = value("code") else { throw Refusal("refused") }
        let r = try await ask(["grant_type": "authorization_code", "code": code, "redirect_uri": Self.redirect, "code_verifier": verifier])
        guard let refresh = r["refresh_token"] as? String, let who = r["id_token"] as? String, let claims = Self.claims(who), let id = claims["sub"] as? String else { throw Refusal("refused") }
        renewing?.cancel(); renewing = nil
        try keep(Kept(refresh: refresh, id: id, name: claims["preferred_username"] as? String ?? ""))
        try accept(r)
    }

    /// The token came straight from Microsoft over a secure connection, so its signature needn't be checked again.
    private static func claims(_ token: String) -> [String: Any]? {
        let parts = token.split(separator: "."); guard parts.count == 3 else { return nil }
        var s = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/"); while s.count % 4 != 0 { s += "=" }
        return Data(base64Encoded: s).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    }

    func token(force: Bool) async throws -> [String: String] {
        guard let k = current() else { throw Refusal("signin") }
        if !force, let a = access, a.until > .now { return ["token": a.token, "account": k.id] }
        // One renewal at a time: each one replaces the sign-in that the next needs.
        let work = renewing ?? Task { [self] in
            let r = try await ask(["grant_type": "refresh_token", "refresh_token": k.refresh])
            try Task.checkCancellation()
            guard kept?.id == k.id else { throw Refusal("signin") }
            if let next = r["refresh_token"] as? String { try? keep(Kept(refresh: next, id: k.id, name: k.name)) }
            return try accept(r)
        }
        renewing = work
        defer { if renewing == work { renewing = nil } }
        return ["token": try await work.value, "account": k.id]
    }

    @discardableResult private func accept(_ r: [String: Any]) throws -> String {
        guard let t = r["access_token"] as? String else { throw Refusal("refused") }
        access = (t, .now + max(0, (r["expires_in"] as? Double ?? 0) - 300)); return t
    }

    func forget() { renewing?.cancel(); renewing = nil; access = nil; kept = nil; looked = true; if lasting { Secrets.remove("signin") } }

    private func ask(_ fields: [String: String]) async throws -> [String: Any] {
        var safe = CharacterSet.alphanumerics; safe.insert(charactersIn: "-._~")
        var q = URLRequest(url: URL(string: Self.host + "token")!, timeoutInterval: 30); q.httpMethod = "POST"
        q.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        q.httpBody = Data(fields.merging(["client_id": clientId, "scope": scopes]) { a, _ in a }.map { "\($0)=\($1.addingPercentEncoding(withAllowedCharacters: safe)!)" }.joined(separator: "&").utf8)
        let web = URLSession(configuration: .ephemeral); defer { web.finishTasksAndInvalidate() }
        guard let (d, answer) = try? await web.data(for: q), let status = (answer as? HTTPURLResponse)?.statusCode else { throw Refusal("offline") }
        let r = (try? JSONSerialization.jsonObject(with: d) as? [String: Any]) ?? [:]
        if status == 200 { return r }
        // Only an answer that says so means signing in again. Anything else is a passing problem.
        throw Refusal(["invalid_grant", "interaction_required", "login_required", "consent_required"].contains(r["error"] as? String ?? "") ? "signin" : "offline")
    }
}
