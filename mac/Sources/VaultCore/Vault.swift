// Encryption for the records. Same format as js/crypto.js; tests/vectors.json keeps them in step.
import CommonCrypto
import CryptoKit
import Foundation

public enum VaultError: Error { case format, auth, key }

private let fileMagic = Data("HRV1".utf8), wrapMagic = Data("HRW1".utf8)
private let rounds = 600_000...10_000_000
private let nonceSize = 12, tagSize = 16, keySize = 32

private func checkKey(_ k: Data) throws { if k.count != keySize { throw VaultError.format } }
private func checkName(_ n: String) throws {
    let ok = !n.isEmpty && n.utf8.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }
    if !ok { throw VaultError.format }
}

public func passwordKey(_ password: String, salt: Data, iterations: Int) throws -> Data {
    let pw = Array(password.precomposedStringWithCompatibilityMapping.utf8), salt = Array(salt)
    guard rounds.contains(iterations) else { throw VaultError.format }
    var out = [UInt8](repeating: 0, count: keySize)
    let status = pw.withUnsafeBytes { p in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), p.bindMemory(to: Int8.self).baseAddress, pw.count,
                             salt, salt.count, CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &out, out.count)
    }
    guard status == kCCSuccess else { throw VaultError.format }
    return Data(out)
}

public func secretKey(_ secret: Data, salt: Data, info: String) -> Data {
    HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: secret), salt: salt, info: Data(info.utf8), outputByteCount: keySize)
        .withUnsafeBytes { Data($0) }
}

private func encrypt(_ bytes: Data, key: Data, header: Data, name: String) throws -> Data {
    let box = try AES.GCM.seal(bytes, using: SymmetricKey(data: key), authenticating: header + Data(name.utf8))
    return header + Data(box.nonce) + box.ciphertext + box.tag
}

private func decrypt(_ blob: Data, key: Data, header: Data, name: String) throws -> Data {
    do {
        return try AES.GCM.open(AES.GCM.SealedBox(combined: blob.dropFirst(header.count)),
                                using: SymmetricKey(data: key), authenticating: header + Data(name.utf8))
    } catch { throw VaultError.auth }
}

private func checkHeader(_ blob: Data, _ magic: Data, size: Int) throws {
    guard blob.count >= size + nonceSize + tagSize, blob.prefix(magic.count) == magic else { throw VaultError.format }
}

public func wrapMaster(_ master: Data, with key: Data, label: String) throws -> Data {
    try checkKey(master); try checkKey(key); try checkName(label)
    return try encrypt(master, key: key, header: wrapMagic, name: "|\(label)")
}

public func unwrapMaster(_ wrapped: Data, with key: Data, label: String) throws -> Data {
    try checkKey(key); try checkName(label); try checkHeader(wrapped, wrapMagic, size: wrapMagic.count)
    let master = try decrypt(wrapped, key: key, header: wrapMagic, name: "|\(label)")
    try checkKey(master)
    return master
}

private func fileKey(_ master: Data, _ type: String, _ id: String) -> Data {
    secretKey(master, salt: Data(), info: "hr/v1/file/\(type)/\(id)")
}
private func keyTag(_ master: Data) -> Data { secretKey(master, salt: Data(), info: "hr/v1/key-id").prefix(4) }
private func fileHeader(_ master: Data) -> Data { fileMagic + keyTag(master) }

/// Says which master key locked a file, without revealing it.
public func keyId(_ master: Data) throws -> String {
    try checkKey(master)
    return keyTag(master).map { String(format: "%02x", $0) }.joined()
}

/// Unwraps an older master key while a reset is finishing.
public func previousKey(_ master: Data) throws -> Data {
    try checkKey(master)
    return secretKey(master, salt: Data(), info: "hr/v1/previous")
}

public func seal(_ bytes: Data, master: Data, type: String, id: String) throws -> Data {
    try checkKey(master); try checkName(type); try checkName(id)
    return try encrypt(bytes, key: fileKey(master, type, id), header: fileHeader(master), name: "|\(type)|\(id)")
}

public func open(_ blob: Data, master: Data, type: String, id: String) throws -> Data {
    try checkKey(master); try checkName(type); try checkName(id)
    let header = fileHeader(master)
    try checkHeader(blob, fileMagic, size: header.count)
    guard blob.prefix(header.count) == header else { throw VaultError.key }
    return try decrypt(blob, key: fileKey(master, type, id), header: header, name: "|\(type)|\(id)")
}
