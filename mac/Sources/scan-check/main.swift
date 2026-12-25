// Scans invented papers. Every row must come back on one line, no value may be wrong without being marked as doubtful, and hardly any other cell. Prints "ok" or "BAD".
import AppKit
import CoreImage
import PDFKit
import ScanCore
import UniformTypeIdentifiers

nonisolated(unsafe) var face = "Helvetica"
let rows = [["Leucociti", "5,20", "10^3/µL", "4,00 - 10,00"], ["Emoglobina", "14,1", "g/dL", "13,0 - 17,5"], ["Ematocrito", "42,3", "%", "40,0 - 52,0"], ["Piastrine", "231", "10^3/µL", "150 - 400"], ["Glicemia", "92", "mg/dL", "70 - 100"], ["Creatinina", "0,93", "mg/dL", "0,70 - 1,20"],
            ["Colesterolo totale", "212 *", "mg/dL", "< 200"], ["Ferritina", "1.234 *", "ng/mL", "30 - 400"], ["PCR", "<0,1", "mg/dL", "< 0,5"], ["TSH", "1,82", "mUI/L", "0,27 - 4,20"]]
let xs = [40.0, 220, 310, 400], a4 = CGSize(width: 595, height: 842)
func paper(_ c: CGContext, _ title: String = "LABORATORIO AURORA (inventato)", empty: Bool = false) {
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
    guard !empty else { return }
    let font = [NSAttributedString.Key.font: NSFont(name: face, size: 11)!]
    let put = { (t: String, x: Double, y: Double) in (t as NSString).draw(at: CGPoint(x: x, y: 842 - y - 11), withAttributes: font) }
    put(title, 40, 60); put("Data prelievo: 12/11/2026", 40, 108)
    for (i, r) in rows.enumerated() { for (j, t) in r.enumerated() { put(t, xs[j], 186 + Double(i) * 22) } }
}
/// turn: how the paper lies, clockwise. lean: narrower at the top, as when the phone isn't held level.
func photo(long: Double = 3300, tilt: Double = 0, turn: Int = 0, shade: Bool = false, empty: Bool = false, lean: Double = 0, as type: UTType = .jpeg) -> Data {
    let k = long / 842, side = turn % 180 != 0, w = Int(side ? long : 595 * k), h = Int(side ? 595 * k : long)
    let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    c.setFillColor(CGColor(red: 0.98, green: 0.975, blue: 0.96, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: w, height: h)); c.saveGState()
    c.translateBy(x: Double(w) / 2, y: Double(h) / 2); c.rotate(by: -(Double(turn) + tilt) * .pi / 180); c.scaleBy(x: k, y: k); c.translateBy(x: -595 / 2, y: -842 / 2); paper(c, empty: empty); c.restoreGState()
    if shade { c.drawLinearGradient(CGGradient(colorsSpace: nil, colors: [CGColor(gray: 0, alpha: 0), CGColor(gray: 0, alpha: 0.55)] as CFArray, locations: nil)!, start: .zero, end: CGPoint(x: w, y: h), options: []) }
    var made = c.makeImage()!
    if lean > 0 {   // on a dark table, further away at the top
        let f = CIFilter(name: "CIPerspectiveTransform")!, x = Double(w), y = Double(h); f.setValue(CIImage(cgImage: made), forKey: kCIInputImageKey)
        for (k, a, b) in [("TopLeft", x * (0.05 + lean), y * 0.93), ("TopRight", x * (0.93 - lean), y * 0.96), ("BottomLeft", x * 0.05, y * 0.05), ("BottomRight", x * 0.97, y * 0.04)] { f.setValue(CIVector(x: a, y: b), forKey: "input\(k)") }
        let box = CGRect(x: 0, y: 0, width: x, height: y); made = CIContext().createCGImage(f.outputImage!.composited(over: CIImage(color: CIColor(red: 0.3, green: 0.22, blue: 0.16)).cropped(to: box)), from: box)!
    }
    let out = NSMutableData(), d = CGImageDestinationCreateWithData(out, type.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(d, made, [kCGImageDestinationLossyCompressionQuality: 0.7] as CFDictionary); CGImageDestinationFinalize(d)
    return out as Data
}
func pdf(_ pages: Int, scanned: Bool = false, rotated: Int = 0) -> Data {
    let out = NSMutableData(); var box = CGRect(origin: .zero, size: a4); let c = CGContext(consumer: CGDataConsumer(data: out)!, mediaBox: &box, nil)!
    let scan = scanned ? CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithData(photo(long: 1800) as CFData, nil)!, 0, nil) : nil
    for n in 1...pages { c.beginPDFPage(nil); if let scan { c.draw(scan, in: box) } else { paper(c, "Pagina \(n)") }; c.endPDFPage() }
    c.closePDF()
    if rotated == 0 { return out as Data }
    let d = PDFDocument(data: out as Data)!; for i in 0..<d.pageCount { d.page(at: i)!.rotation = rotated }; return d.dataRepresentation()!
}
/// As Notes exports it: a title, and the report as a small picture on part of the page.
let shrunk = 0.47, corner = CGPoint(x: 90, y: 110)   // its size, and its top left corner in points
func note() -> Data {
    let out = NSMutableData(); var box = CGRect(origin: .zero, size: a4); let c = CGContext(consumer: CGDataConsumer(data: out)!, mediaBox: &box, nil)!
    let scan = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithData(photo(long: 2200) as CFData, nil)!, 0, nil)!
    c.beginPDFPage(nil); NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
    ("Analisi del sangue" as NSString).draw(at: CGPoint(x: 77, y: 760), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 20)])
    c.draw(scan, in: CGRect(x: corner.x, y: 842 - corner.y - 842 * shrunk, width: 595 * shrunk, height: 842 * shrunk)); c.endPDFPage(); c.closePDF(); return out as Data
}
/// Rows whose cells aren't all on one line, and cells that are wrong. A wrong one marked as doubtful counts apart. "%" on its own is often not seen.
struct Outcome { var apart: [String] = [], wrong: [String] = [], doubtful = 0, right = 0, number = false }
func compare(_ p: Page) -> Outcome {
    var o = Outcome(); let plain = { (s: String) in s.replacingOccurrences(of: " ", with: "") }
    for r in rows {
        guard let l = p.lines.first(where: { $0.first?.t.hasPrefix(r[0].prefix(3)) ?? false }) else { o.apart.append(r[0]); continue }
        var rest = plain(l.map(\.t).joined()); let doubt = l.contains { $0.c < 50 }
        if l.count < 3 || (l.last!.x - l.first!.x) < 0.2 { o.apart.append("\(r[0]): \(l.map(\.t).joined(separator: " "))"); continue }
        for cell in r { if let at = rest.range(of: plain(cell)) { rest.removeSubrange(rest.startIndex..<at.upperBound); o.right += 1 } else if doubt || cell == "%" { o.doubtful += 1 } else { if cell == r[1], !(cell.hasSuffix(" *") && rest.hasPrefix(plain(String(cell.dropLast(2))))) { o.number = true }; o.wrong.append("\(cell) -> \(rest)") } }
    }
    return o
}
var bad = 0, right = 0, doubtful = 0, wrong = 0
func check(_ name: String, _ ok: Bool, _ more: String = "") { if !ok { bad += 1 }; print(ok ? "ok" : "BAD", name, more) }
func whole(_ name: String, _ d: Data, _ kind: String, turn: Int = 0, loose: Double = 0.03, at: CGPoint = CGPoint(x: 40.0 / 595, y: 212.0 / 842)) async {
    let t = Date.now
    do { let p = try await Paper(d, kind: kind).read(1), o = compare(p), w = p.lines.first { $0.first?.t.hasPrefix("Emo") ?? false }?.first
        right += o.right; doubtful += o.doubtful; wrong += o.wrong.count
        let placed = w.map { abs($0.x - at.x) < loose && abs($0.y - at.y) < loose } ?? false
        check(name, o.apart.isEmpty && !o.number && o.wrong.count <= 2 && p.turn == turn && placed, String(format: "%.1fs, turn %d, %d right, %d doubtful ", Date.now.timeIntervalSince(t), p.turn, o.right, o.doubtful) + (placed ? "" : "misplaced \(w.map { "\($0.x) \($0.y)" } ?? "") ") + (o.apart + o.wrong).joined(separator: "; "))
    } catch { check(name, false, "\(error)") }
}
if CommandLine.arguments.contains("--look") {   // where every word of one difficult page lands
    face = "Times New Roman"
    for l in try await Paper(photo(lean: 0.06), kind: "image/jpeg").read(1).lines { print(l.map { String(format: "%@ (%.3f %.4f h%.4f c%d)", $0.t, $0.x, $0.y + $0.h / 2, $0.h, $0.c) }.joined(separator: "  ")) }
    exit(0)
}
func notes() async { for f in ["Helvetica", "Times New Roman", "Helvetica-Oblique"] { face = f; await whole("\(f), small on a page from Notes", note(), "pdf", at: CGPoint(x: (corner.x + 40 * shrunk) / 595, y: (corner.y + 212 * shrunk) / 842)) } }
if CommandLine.arguments.contains("--small") { await notes(); exit(bad == 0 ? 0 : 1) }
await notes()
for f in ["Helvetica", "Times New Roman", "Menlo"] { face = f
    await whole("\(f), straight", photo(), "image/jpeg"); await whole("\(f), small", photo(long: 1600), "image/jpeg")
    await whole("\(f), tilted 2 degrees", photo(tilt: 2), "image/jpeg", loose: 0.05); await whole("\(f), tilted -4 degrees in shade", photo(tilt: -4, shade: true), "image/jpeg", loose: 0.09)
    await whole("\(f), at an angle on a table", photo(lean: 0.06), "image/jpeg", loose: 0.12)
}
face = "Helvetica"
await whole("HEIC", photo(as: .heic), "image/heic")
await whole("sideways at an angle", photo(turn: 90, lean: 0.05), "image/jpeg", turn: 270, loose: 0.15)
await whole("on its right side", photo(turn: 90), "image/jpeg", turn: 270)
await whole("on its left side", photo(turn: 270), "image/jpeg", turn: 90)
await whole("upside down", photo(turn: 180), "image/jpeg", turn: 180)
await whole("scanned PDF", pdf(1, scanned: true), "pdf")
await whole("rotated PDF", pdf(1, rotated: 90), "pdf", turn: 270)
do { let p = try Paper(pdf(60), kind: "pdf"), last = try await p.read(60); check("60 pages", p.count == 60 && last.lines.first?.map(\.t) == ["Pagina", "60"], "\(last.lines.first?.map(\.t) ?? [])") }
do { let p = try await Paper(photo(empty: true), kind: "image/jpeg").read(1); check("empty page", p.lines.isEmpty) }
for (n, d, k) in [("damaged photo", photo().prefix(300), "image/jpeg"), ("damaged PDF", Data(repeating: 65, count: 400), "pdf"), ("nothing", Data(), "image/png")] as [(String, Data, String)] { check(n, (try? Paper(d, kind: k)) == nil) }
print("in all: \(right) right, \(doubtful) doubtful, \(wrong) wrong")
if wrong * 50 > right { bad += 1; print("BAD too many wrong") }
exit(bad == 0 ? 0 : 1)
