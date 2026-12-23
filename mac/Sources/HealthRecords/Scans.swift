// The documents being scanned now. They are held in memory only, and let go of at sleep, at quitting, and when the pages start again.
import Foundation
import ScanCore

@MainActor final class Scans {
    private var papers: [Int: Paper] = [:], last = 0, awake: (any NSObjectProtocol)?

    /// -> the answer for the page: { id, count }. nil: it can't be opened.
    func open(_ d: Data, kind: String) async -> Data? {
        guard let p = try? await Task.detached(priority: .utility, operation: { try Paper(d, kind: kind) }).value else { return nil }
        last += 1; papers[last] = p
        return Data("{\"id\":\(last),\"count\":\(p.count)}".utf8)
    }
    func page(_ id: Int, _ n: Int) async throws -> String {
        guard let p = papers[id], (1...p.count).contains(n) else { throw Refusal("refused") }
        return try await Task.detached(priority: .utility) { String(decoding: try JSONEncoder().encode(try await p.read(n)), as: UTF8.self) }.value
    }
    func close(_ id: Int) { papers[id] = nil }
    func closeAll() { papers = [:]; busy(false) }
    /// While scanning, the Mac doesn't slow the app down for being behind other windows. It may still go to sleep.
    func busy(_ on: Bool) {
        if on, awake == nil { awake = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Scanning documents") }
        if !on, let a = awake { ProcessInfo.processInfo.endActivity(a); awake = nil }
    }
}
