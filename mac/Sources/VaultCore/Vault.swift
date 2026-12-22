// Encryption for the records. Same format as js/crypto.js; tests/vectors.json keeps them in step.
import CommonCrypto
import CryptoKit
import Foundation

public enum VaultError: Error { case format, auth }

private let magic = Data("HRV1".utf8)
private let nonceSize = 12, tagSize = 16, keySize = 32

private func checkKey(_ k: Data) throws { if k.count != keySize { throw VaultError.format } }
private func checkName(_ n: String) throws {
    let ok = !n.isEmpty && n.utf8.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }
    if !ok { throw VaultError.format }
}

public func passwordKey(_ password: String, salt: Data, iterations: Int) throws -> Data {
    let pw = Array(password.precomposedStringWithCompatibilityMapping.utf8), salt = Array(salt)
    guard let rounds = UInt32(exactly: iterations), rounds > 0 else { throw VaultError.format }
    var out = [UInt8](repeating: 0, count: keySize)
    let status = pw.withUnsafeBytes { p in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), p.bindMemory(to: Int8.self).baseAddress, pw.count,
                             salt, salt.count, CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), rounds, &out, out.count)
    }
    guard status == kCCSuccess else { throw VaultError.format }
    return Data(out)
}

public func secretKey(_ secret: Data, salt: Data, info: String) -> Data {
    HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: secret), salt: salt, info: Data(info.utf8), outputByteCount: keySize)
        .withUnsafeBytes { Data($0) }
}

private func encrypt(_ bytes: Data, key: Data, aad: String) throws -> Data {
    let box = try AES.GCM.seal(bytes, using: SymmetricKey(data: key), authenticating: Data(aad.utf8))
    return magic + Data(box.nonce) + box.ciphertext + box.tag
}

private func decrypt(_ blob: Data, key: Data, aad: String) throws -> Data {
    let b = Data(blob)   // start indices at zero, whatever slice was passed
    guard b.count >= magic.count + nonceSize + tagSize, b.prefix(magic.count) == magic else { throw VaultError.format }
    do {
        return try AES.GCM.open(AES.GCM.SealedBox(combined: b.dropFirst(magic.count)),
                                using: SymmetricKey(data: key), authenticating: Data(aad.utf8))
    } catch { throw VaultError.auth }
}

public func wrapMaster(_ master: Data, with key: Data, label: String) throws -> Data {
    try checkKey(master); try checkKey(key); try checkName(label)
    return try encrypt(master, key: key, aad: "HRV1|wrap|\(label)")
}

public func unwrapMaster(_ wrapped: Data, with key: Data, label: String) throws -> Data {
    try checkKey(key); try checkName(label)
    let master = try decrypt(wrapped, key: key, aad: "HRV1|wrap|\(label)")
    try checkKey(master)
    return master
}

private func fileKey(_ master: Data, _ type: String, _ id: String) -> Data {
    secretKey(master, salt: Data(), info: "hr/v1/file/\(type)/\(id)")
}

public func seal(_ bytes: Data, master: Data, type: String, id: String) throws -> Data {
    try checkKey(master); try checkName(type); try checkName(id)
    return try encrypt(bytes, key: fileKey(master, type, id), aad: "HRV1|\(type)|\(id)")
}

public func open(_ blob: Data, master: Data, type: String, id: String) throws -> Data {
    try checkKey(master); try checkName(type); try checkName(id)
    return try decrypt(blob, key: fileKey(master, type, id), aad: "HRV1|\(type)|\(id)")
}
