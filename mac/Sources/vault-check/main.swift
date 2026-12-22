// Checks that the Mac encryption matches the web app's, using invented test vectors.
import Foundation
import VaultCore

struct Vectors: Decodable {
    struct Password: Decodable { let text, salt, key: String; let iterations: Int }
    struct Secret: Decodable { let secret, salt, info, key: String }
    struct Wrap: Decodable { let master, key, label, data: String }
    struct Seal: Decodable { let master, type, id, keyId, bytes, data: String }
    struct Derived: Decodable { let secret, info, key: String }
    let passkey: Derived, recovery: Derived, previous: Derived
    let password: Password, secret: Secret, wrap: Wrap, seal: Seal
}

func unhex(_ s: String) -> Data {
    var out = Data(), i = s.startIndex
    while i < s.endIndex { let j = s.index(i, offsetBy: 2); out.append(UInt8(s[i..<j], radix: 16)!); i = j }
    return out
}
func hex(_ d: Data) -> String { d.map { String(format: "%02x", $0) }.joined() }

var args = Array(CommandLine.arguments.dropFirst())
let sealing = args.first == "--seal"
if sealing { args.removeFirst() }
guard let path = args.first else { print("usage: vault-check [--seal] <vectors.json>"); exit(2) }
let v = try JSONDecoder().decode(Vectors.self, from: Data(contentsOf: URL(fileURLWithPath: path)))
let master = unhex(v.seal.master), blob = unhex(v.seal.data)

if sealing {
    print(hex(try VaultCore.seal(unhex(v.seal.bytes), master: master, type: v.seal.type, id: v.seal.id)))
    exit(0)
}

var failed = false
func check(_ name: String, _ test: () throws -> Bool) {
    let ok = (try? test()) ?? false
    print(ok ? "ok   \(name)" : "FAIL \(name)")
    if !ok { failed = true }
}
func refuses(_ expected: VaultError, _ body: () throws -> Data) -> Bool {
    do { _ = try body(); return false } catch let e as VaultError { return e == expected } catch { return false }
}
func openSeal(_ b: Data, type: String? = nil, id: String? = nil) throws -> Data {
    try VaultCore.open(b, master: master, type: type ?? v.seal.type, id: id ?? v.seal.id)
}

check("password key") { hex(try passwordKey(v.password.text, salt: unhex(v.password.salt), iterations: v.password.iterations)) == v.password.key }
check("accents typed either way") {
    let s = unhex(v.password.salt)
    return try passwordKey("perche\u{300}", salt: s, iterations: 600_000) == passwordKey("perch\u{e8}", salt: s, iterations: 600_000)
}
check("secret key") { hex(secretKey(unhex(v.secret.secret), salt: unhex(v.secret.salt), info: v.secret.info)) == v.secret.key }
check("passkey and recovery keys") {
    [v.passkey, v.recovery].allSatisfy { hex(secretKey(unhex($0.secret), salt: Data(), info: $0.info)) == $0.key }
}
check("key ID") { try keyId(master) == v.seal.keyId }
check("previous key") { hex(try previousKey(unhex(v.previous.secret))) == v.previous.key }
check("weak password setting refused") {
    [1, 599_999, 10_000_001, -1].allSatisfy { n in refuses(.format) { try passwordKey("x", salt: unhex(v.password.salt), iterations: n) } }
}
check("other key told apart from damage") {
    var other = master; other[0] ^= 1
    return refuses(.key) { try VaultCore.open(blob, master: other, type: v.seal.type, id: v.seal.id) }
}
check("wrapped key isn't a file") { refuses(.format) { try openSeal(unhex(v.wrap.data)) } }
check("unwrap") { hex(try unwrapMaster(unhex(v.wrap.data), with: unhex(v.wrap.key), label: v.wrap.label)) == v.wrap.master }
check("wrap round trip") {
    let k = unhex(v.wrap.key)
    return try unwrapMaster(wrapMaster(master, with: k, label: "recovery"), with: k, label: "recovery") == master
}
check("wrong label refused") { refuses(.auth) { try unwrapMaster(unhex(v.wrap.data), with: unhex(v.wrap.key), label: "recovery") } }
check("open") { hex(try openSeal(blob)) == v.seal.bytes }
check("changed byte refused") {
    [8, 20, blob.count - 1].allSatisfy { i in var b = blob; b[i] ^= 1; return refuses(.auth) { try openSeal(b) } }
}
check("cut short refused") { refuses(.auth) { try openSeal(blob.dropLast()) } && refuses(.format) { try openSeal(blob.prefix(35)) } }
check("swapped file refused") { refuses(.auth) { try openSeal(blob, id: "other") } && refuses(.auth) { try openSeal(blob, type: "records") } }
check("wrong header refused") { var b = blob; b[0] ^= 1; return refuses(.format) { try openSeal(b) } }
check("bad id refused") { refuses(.format) { try openSeal(blob, id: "../x") } && refuses(.format) { try openSeal(blob, id: "a\n") } }
check("slice of a larger buffer") { hex(try openSeal((Data([1, 2, 3]) + blob).dropFirst(3))) == v.seal.bytes }
exit(failed ? 1 : 0)
