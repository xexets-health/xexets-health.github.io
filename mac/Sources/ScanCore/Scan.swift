// Reads the text in a picture or on a PDF page with Apple's text recognition, on this Mac. Nothing here decides what the words mean.
// The result has the format described in js/reading.js: places are fractions of the page, from its top left, after turning.
import CoreGraphics
import CoreImage
import Foundation
import ImageIO
import PDFKit
import Vision

public struct Word: Codable, Sendable { public let t: String, x, y, w, h: Double, c: Int }
public struct Page: Codable, Sendable { public let w, h, turn: Int, lines: [[Word]] }
public enum ScanError: Error { case unreadable }

/// One document, held in memory only.
public final class Paper: @unchecked Sendable {
    private static let long = 3300.0, languages = [Locale.Language(identifier: "it-IT"), Locale.Language(identifier: "en-GB")]
    private let pdf: PDFDocument?, picture: CGImage?
    public var count: Int { pdf?.pageCount ?? 1 }

    public init(_ data: Data, kind: String) throws {
        if kind == "pdf" {
            guard let d = PDFDocument(data: data), d.pageCount > 0, !d.isLocked else { throw ScanError.unreadable }
            pdf = d; picture = nil
        } else {
            // Upright, whatever way the phone was held. Large photos are made smaller: more pixels don't read better.
            let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 4096, kCGImageSourceShouldCache: false] as CFDictionary
            guard let s = CGImageSourceCreateWithData(data as CFData, nil), let i = CGImageSourceCreateThumbnailAtIndex(s, 0, options) else { throw ScanError.unreadable }
            pdf = nil; picture = i
        }
    }

    private func image(_ n: Int, long: Double = Paper.long) throws -> CGImage {
        if let picture { return picture }
        guard let page = pdf?.page(at: n - 1) else { throw ScanError.unreadable }
        let box = page.bounds(for: .cropBox), side = page.rotation % 180 != 0, size = side ? CGSize(width: box.height, height: box.width) : box.size
        guard size.width > 0, size.height > 0 else { throw ScanError.unreadable }
        let k = long / max(size.width, size.height), w = max(1, Int(size.width * k)), h = max(1, Int(size.height * k))
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw ScanError.unreadable }
        c.setFillColor(CGColor(gray: 1, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: w, height: h)); c.scaleBy(x: k, y: k)
        page.draw(with: .cropBox, to: c)
        guard let i = c.makeImage() else { throw ScanError.unreadable }
        return i
    }

    // ------------------------------------------------------------ getting it upright
    /// The page turned clockwise and levelled, on white, `long` pixels on its long side before levelling.
    private struct Sheet { let image: CGImage, size: CGSize, tilt: Double
        /// A place on this sheet, in pixels from the top left -> on the turned page, as a fraction of it.
        func place(_ p: CGPoint) -> CGPoint {
            let x = p.x - Double(image.width) / 2, y = p.y - Double(image.height) / 2
            return CGPoint(x: (x * cos(tilt) - y * sin(tilt)) / size.width + 0.5, y: (x * sin(tilt) + y * cos(tilt)) / size.height + 0.5)
        }
    }
    private static func sheet(_ i: CGImage, long: Double, turn: Int, tilt: Double = 0) throws -> Sheet {
        let k = long / Double(max(i.width, i.height)), own = CGSize(width: Double(i.width) * k, height: Double(i.height) * k), size = turn % 180 == 0 ? own : CGSize(width: own.height, height: own.width)
        let c = abs(cos(tilt)), s = abs(sin(tilt)), w = Int(size.width * c + size.height * s), h = Int(size.width * s + size.height * c)
        guard let g = CGContext(data: nil, width: max(1, w), height: max(1, h), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw ScanError.unreadable }
        g.interpolationQuality = .high; g.setFillColor(CGColor(gray: 1, alpha: 1)); g.fill(CGRect(x: 0, y: 0, width: w, height: h))
        g.translateBy(x: Double(w) / 2, y: Double(h) / 2); g.rotate(by: tilt - Double(turn) * .pi / 180)
        g.draw(i, in: CGRect(x: -own.width / 2, y: -own.height / 2, width: own.width, height: own.height))
        guard let out = g.makeImage() else { throw ScanError.unreadable }
        return Sheet(image: out, size: size, tilt: tilt)
    }
    /// How far the lines slope down to the right, in radians: along that slope, the edges of letters fall together in the fewest rows.
    private static func tilt(_ i: CGImage, turn: Int) throws -> Double {
        let s = try sheet(i, long: 900, turn: turn).image, w = s.width, h = s.height
        var grey = [UInt8](repeating: 255, count: w * h)
        guard let g = CGContext(data: &grey, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return 0 }
        g.draw(s, in: CGRect(x: 0, y: 0, width: w, height: h))
        var edges: [(Double, Double)] = []
        for y in 1..<max(2, h) { for x in 0..<w where abs(Int(grey[y * w + x]) - Int(grey[(y - 1) * w + x])) > 40 { edges.append((Double(x - w / 2), Double(y))) } }
        guard edges.count > 200 else { return 0 }
        if edges.count > 40000 { let n = edges.count / 40000 + 1; edges = edges.enumerated().filter { $0.offset % n == 0 }.map(\.element) }
        let score = { (a: Double) -> Double in
            var rows = [Double](repeating: 0, count: h + w); let k = tan(a)
            for (x, y) in edges { let r = Int(y - k * x) + w / 2; if r >= 0, r < rows.count { rows[r] += 1 } }
            return rows.reduce(0) { $0 + $1 * $1 }
        }
        let degree = Double.pi / 180, rough = stride(from: -9.0, through: 9, by: 0.5).max { score($0 * degree) < score($1 * degree) }!
        let fine = stride(from: rough - 0.5, through: rough + 0.5, by: 0.1).max { score($0 * degree) < score($1 * degree) }!
        return abs(fine) < 0.15 ? 0 : fine * degree
    }

    // ------------------------------------------------------------ reading
    private struct Piece { var t: String, box: CGRect, c: Int }   // in fractions of the levelled sheet
    private static func look(_ image: CGImage) async throws -> (words: [Piece], ways: [Double]) {
        var q = RecognizeTextRequest(); q.recognitionLevel = .accurate; q.recognitionLanguages = languages
        q.usesLanguageCorrection = false   // it would turn values and codes into words
        var ways = [0.0, 0, 0, 0]
        let size = CGSize(width: image.width, height: image.height)
        let words = try await q.perform(on: image).flatMap { o -> [Piece] in
            guard let best = o.topCandidates(1).first else { return [] }
            let dx = (o.topRight.x - o.topLeft.x) * size.width, dy = (o.topLeft.y - o.topRight.y) * size.height
            ways[(Int((atan2(dy, dx) / (.pi / 2)).rounded()) + 4) % 4] += Double(best.string.count)
            return best.string.split(whereSeparator: \.isWhitespace).flatMap { part -> [Piece] in
                guard let r = best.boundingBox(for: part.startIndex..<part.endIndex) else { return [] }
                let p = [r.topLeft, r.topRight, r.bottomLeft, r.bottomRight], xs = p.map(\.x), ys = p.map { 1 - $0.y }
                let box = CGRect(x: xs.min()!, y: ys.min()!, width: xs.max()! - xs.min()!, height: ys.max()! - ys.min()!), each = box.width / Double(part.count)
                return signs(part).map { s in   // the box is only given for the whole word
                    let from = Double(part.distance(from: part.startIndex, to: s.startIndex)) * each
                    return Piece(t: mend(String(s)), box: CGRect(x: box.minX + from, y: box.minY, width: Double(s.count) * each, height: box.height), c: Int((best.confidence * 100).rounded()))
                }
            }
        }
        return (words, ways)
    }
    /// "<200" and "212*" -> the sign and the number, because one reading may join what another keeps apart.
    private static func signs(_ s: Substring) -> [Substring] {
        if s.count > 1, let a = s.first, "<>≤≥".contains(a) { return [s.prefix(1)] + signs(s.dropFirst()) }
        if s.count > 1, s.last == "*" { return signs(s.dropLast()) + [s.suffix(1)] }
        return [s]
    }
    /// Units the recogniser always gets wrong in the same way, and that can't mean anything else.
    static func mend(_ s: String) -> String {
        let t = s.replacingOccurrences(of: "\u{3bc}", with: "\u{b5}")
        if let m = t.wholeMatch(of: #/([x×]?10)[\^*°~]?(\d{1,2}/)[pµuUhHlLyIJ4|][lL][.,]?/#) { return "\(m.1)^\(m.2)µL" }
        if let m = t.wholeMatch(of: #/([mµ]?)U[IlLF|]L/#) { return m.1 + "UI/L" }
        if let m = t.wholeMatch(of: #/([a-zA-Zµ]{1,5}/[dmµ]?)[lL][.,]?/#) { return m.1 + "L" }   // mg/dl is mg/dL
        return t
    }
    /// One reading from closer by, for small print: the recogniser shrinks a large page, so it gets a quarter at a time. The quarters
    /// overlap, and a word cut by an edge is left to the next one.
    private static func close(_ s: CGImage) async throws -> [Piece] {
        let w = Double(s.width), h = Double(s.height), part = 0.56, cut = 0.004; var out: [Piece] = []
        for y in [0, 1 - part] { for x in [0, 1 - part] {
            try Task.checkCancellation()
            guard let i = s.cropping(to: CGRect(x: x * w, y: y * h, width: part * w, height: part * h)) else { continue }
            out += try await look(i).words.compactMap { p in
                let b = p.box; if (x > 0 && b.minX < cut) || (x == 0 && b.maxX > 1 - cut) || (y > 0 && b.minY < cut) || (y == 0 && b.maxY > 1 - cut) { return nil }
                return Piece(t: p.t, box: CGRect(x: x + b.minX * part, y: y + b.minY * part, width: b.width * part, height: b.height * part), c: p.c)
            }
        } }
        return out
    }
    /// How much of the text at least two readings agree on.
    private static func agreed(_ x: [Piece]) -> Double { let all = x.reduce(0) { $0 + $1.t.count }; return all == 0 ? 1 : Double(x.filter { $0.c > 30 }.reduce(0) { $0 + $1.t.count }) / Double(all) }
    /// Letters no Italian or English paper has: the recogniser gives them when it isn't sure.
    private static func odd(_ s: String) -> Bool { s.unicodeScalars.contains { $0.value > 0xff && !"–—−’‘“”•…€≤≥™→↑↓▲▼".unicodeScalars.contains($0) } }

    /// Each word as most of the readings have it. c: 90 when all agree, 70 when most do, 30 when it's a guess.
    private static func vote(_ all: [[Piece]]) -> [Piece] {
        // Two rows taken for one word give a box far too tall. Those count last, so they can't hide the words themselves.
        let heights = all.flatMap { $0.map(\.box.height) }.sorted(), usual = heights.isEmpty ? 0 : heights[heights.count / 2], tall = { (p: Piece) in p.box.height > 2.2 * usual }
        let same = { (a: CGRect, b: CGRect) in a.intersects(b) && min(a.width, b.width) > 0.6 * max(a.width, b.width) && abs(a.midX - b.midX) < 0.35 * max(a.width, b.width) && abs(a.midY - b.midY) < 0.5 * max(a.height, b.height) }
        var out: [Piece] = []
        for (n, w) in all.enumerated().flatMap({ n, words in words.filter { !tall($0) }.map { (n, $0) } }) + all.enumerated().flatMap({ n, words in words.filter(tall).map { (n, $0) } }) {
            do {
                let spot = CGPoint(x: w.box.midX, y: w.box.midY)
                if out.contains(where: { same($0.box, w.box) || $0.box.contains(spot) || w.box.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }) { continue }   // settled by an earlier reading
                let others = all.enumerated().compactMap { m, o in m == n ? nil : o.first { same($0.box, w.box) }?.t }, told = [w.t] + others
                let best = told.max { a, b in (odd(a) ? 0 : told.filter { $0 == a }.count) < (odd(b) ? 0 : told.filter { $0 == b }.count) }!, votes = told.filter { $0 == best }.count
                out.append(Piece(t: best, box: w.box, c: odd(best) || votes == 1 ? 30 : votes == all.count ? 90 : 70))
            }
        }
        return out
    }

    /// A sheet of paper photographed at an angle, flattened. back: a place on it -> on the photo; both as fractions from the top left.
    private static func flat(_ i: CGImage) async throws -> (image: CGImage, back: (CGPoint) -> CGPoint)? {
        guard let d = try await DetectDocumentSegmentationRequest().perform(on: i), d.confidence > 0.7 else { return nil }
        let w = Double(i.width), h = Double(i.height), at = { (p: NormalizedPoint) in CGPoint(x: p.x * w, y: (1 - p.y) * h) }
        let (a, b, c, e) = (at(d.topLeft), at(d.topRight), at(d.bottomRight), at(d.bottomLeft)), far = { (p: CGPoint, q: CGPoint) in Double(hypot(p.x - q.x, p.y - q.y)) }
        let area = abs((c.x - a.x) * (e.y - b.y) - (e.x - b.x) * (c.y - a.y)) / 2
        guard area > 0.25 * w * h, area < 0.98 * w * h, let f = CIFilter(name: "CIPerspectiveCorrection") else { return nil }
        f.setValue(CIImage(cgImage: i), forKey: kCIInputImageKey)
        for (k, p) in [("TopLeft", a), ("TopRight", b), ("BottomRight", c), ("BottomLeft", e)] { f.setValue(CIVector(x: p.x, y: h - p.y), forKey: "input\(k)") }
        guard let o = f.outputImage, o.extent.width > 50, o.extent.height > 50, far(a, b) > 50, let image = CIContext(options: [.cacheIntermediates: false]).createCGImage(o, from: o.extent) else { return nil }
        // The unit square -> the four corners.
        let dx1 = b.x - c.x, dx2 = e.x - c.x, dy1 = b.y - c.y, dy2 = e.y - c.y, sx = a.x - b.x + c.x - e.x, sy = a.y - b.y + c.y - e.y, det = dx1 * dy2 - dx2 * dy1
        guard abs(det) > 1 else { return nil }
        let g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det
        return (image, { p in let z = g * p.x + k * p.y + 1
            return CGPoint(x: ((b.x - a.x + g * b.x) * p.x + (e.x - a.x + k * e.x) * p.y + a.x) / z / w, y: ((b.y - a.y + g * b.y) * p.x + (e.y - a.y + k * e.y) * p.y + a.y) / z / h) })
    }
    /// A place on an upright page -> after turning it clockwise, and the way back.
    private static func turned(_ p: CGPoint, _ turn: Int) -> CGPoint {
        switch (turn + 360) % 360 { case 90: CGPoint(x: 1 - p.y, y: p.x); case 180: CGPoint(x: 1 - p.x, y: 1 - p.y); case 270: CGPoint(x: p.y, y: 1 - p.x); default: p }
    }

    /// Pages count from 1.
    public func read(_ n: Int) async throws -> Page {
        let whole = try image(n), sizes = [2000.0, 2800, 3300]
        var i = whole, back: ((CGPoint) -> CGPoint)?, turn = 0, first = try await Self.look(Self.sheet(i, long: sizes[0], turn: 0).image)
        if picture != nil, let f = try? await Self.flat(whole) {
            let other = try await Self.look(Self.sheet(f.image, long: sizes[0], turn: 0).image), length = { (x: [Piece]) in x.reduce(0) { $0 + $1.t.count } }
            if length(other.words) > 0, Double(length(other.words)) >= 0.9 * Double(length(first.words)) { (i, back, first) = (f.image, f.back, other) }   // else it took a part for the whole
        }
        // Which way does most of the text run? If not to the right, the page is turned.
        let way = first.ways.indices.max { first.ways[$0] < first.ways[$1] }!, much = { (x: [Piece]) in x.reduce(0) { $0 + $1.t.count } }
        if way != 0, first.ways[way] > 0 { turn = (360 - 90 * way) % 360 }
        else if much(first.words) < 20 {   // hardly anything: perhaps it's on its side
            for t in [90, 270, 180] {
                try Task.checkCancellation()
                let other = try await Self.look(Self.sheet(i, long: sizes[0], turn: t).image)
                if much(other.words) > 2 * much(first.words) + 10, other.ways[0] == other.ways.max() { first = other; turn = t }
            }
        }
        let tilt = try Self.tilt(i, turn: turn)
        var all: [[Piece]] = [], last: Sheet!
        for long in sizes { try Task.checkCancellation(); last = try Self.sheet(i, long: long, turn: turn, tilt: tilt); all.append(try await Self.look(last.image).words) }
        var words = Self.vote(all)
        if Self.agreed(words) < 0.8 {   // the readings guess: perhaps the print is small
            let zoom = 1.8, fine = pdf == nil ? i : try image(n, long: Self.long * zoom); var near: [[Piece]] = []
            for long in sizes { near.append(try await Self.close(Self.sheet(fine, long: long * zoom, turn: turn, tilt: tilt).image)) }
            let closer = Self.vote(near)
            if Self.agreed(closer) > Self.agreed(words), much(closer) > much(words) / 2 {   // large words may only be whole from further away
                words = closer + words.filter { p in p.c > 30 && !closer.contains { $0.box.intersects(p.box) } }
            }
        }
        let s = last!, w = Double(s.image.width), h = Double(s.image.height), side = turn % 180 != 0, k = sizes.last! / Double(max(whole.width, whole.height))
        // Places belong to the page as it is, not as it was flattened: that is what gets shown beside them.
        let place = { (x: Double, y: Double) -> CGPoint in
            let p = s.place(CGPoint(x: x * w, y: y * h)); guard let back else { return p }
            return Self.turned(back(Self.turned(p, -turn)), turn)
        }
        return Page(w: Int(Double(side ? whole.height : whole.width) * k), h: Int(Double(side ? whole.width : whole.height) * k), turn: turn, lines: Self.rows(words).map { $0.map { p in
            let l = place(p.box.minX, p.box.midY), r = place(p.box.maxX, p.box.midY), a = place(p.box.midX, p.box.minY), b = place(p.box.midX, p.box.maxY)
            return Word(t: p.t, x: l.x, y: (a.y + b.y) / 2 - (b.y - a.y) / 2, w: max(0, r.x - l.x), h: max(0, b.y - a.y), c: p.c) } })
    }

    /// Words -> rows. Each word joins the row whose nearest word is level with it, so a page photographed at an angle still works.
    private static func rows(_ all: [Piece]) -> [[Piece]] {
        var rows: [[Piece]] = []
        for p in all.sorted(by: { $0.box.minX < $1.box.minX }) {
            // Rows are followed from left to right, so only the last word of each counts, and how the row has been sloping.
            let level = { (r: [Piece]) -> Double in
                let l = r.last!, f = r.first!, far = l.box.midX - f.box.midX, slope = far > 0.15 ? max(-0.08, min(0.08, (l.box.midY - f.box.midY) / far)) : 0
                return abs(l.box.midY + slope * (p.box.midX - l.box.midX) - p.box.midY) }
            let near = rows.indices.min { level(rows[$0]) < level(rows[$1]) }
            if let near, let l = rows[near].last, level(rows[near]) < 0.55 * max(min(l.box.height, p.box.height), 0.7 * max(l.box.height, p.box.height)), p.box.midX > l.box.maxX - 0.2 * p.box.width { rows[near].append(p) } else { rows.append([p]) }
        }
        return rows.sorted { ($0[0].box.midY) < ($1[0].box.midY) }
    }
}
