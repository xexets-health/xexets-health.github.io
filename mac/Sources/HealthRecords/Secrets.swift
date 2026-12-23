// Two secrets this Mac keeps, each in a file that only its security chip can open: the Microsoft sign-in, and what stands in for a passkey.
import CryptoKit
import Foundation
import LocalAuthentication

/// Reaches the page as the message of a refused call.
struct Refusal: Error { let code: String; init(_ code: String) { self.code = code } }

func random(_ n: Int) throws -> Data {
    var d = Data(count: n)
    guard d.withUnsafeMutableBytes({ SecRandomCopyBytes(kSecRandomDefault, n, $0.baseAddress!) }) == errSecSuccess else { throw Refusal("unavailable") }
    return d
}

enum Secrets {
    private struct Sealed: Codable { let id: Data, key: Data, peer: Data, box: Data }
    static let folder = URL.applicationSupportDirectory.appending(path: Bundle.main.bundleIdentifier ?? "health-records", directoryHint: .isDirectory)
    private static func file(_ name: String) -> URL { folder.appending(path: name) }

    private static func shared(_ s: SharedSecret, _ name: String) -> SymmetricKey {
        s.hkdfDerivedSymmetricKey(using: SHA256.self, salt: Data(), sharedInfo: Data("hr-mac/v1/\(name)".utf8), outputByteCount: 32)
    }

    static func save(_ secret: Data, as name: String, id: Data = Data(), touch: Bool) throws {
        let flags: SecAccessControlCreateFlags = touch ? [.privateKeyUsage, .biometryCurrentSet] : [.privateKeyUsage]
        guard let rule = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, flags, nil) else { throw Refusal("unavailable") }
        let chip = try SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: rule), once = P256.KeyAgreement.PrivateKey()
        let key = shared(try once.sharedSecretFromKeyAgreement(with: chip.publicKey), name), box = try AES.GCM.seal(secret, using: key, authenticating: id).combined!
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try JSONEncoder().encode(Sealed(id: id, key: chip.dataRepresentation, peer: once.publicKey.rawRepresentation, box: box)).write(to: file(name), options: .atomic)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file(name).path)
    }

    /// Blocks while Touch ID is asked for, so never call it on the main thread for a secret saved with touch.
    static func load(_ name: String, id: Data = Data(), reason: String? = nil) throws -> Data {
        guard let d = try? Data(contentsOf: file(name)), let s = try? JSONDecoder().decode(Sealed.self, from: d), s.id == id else { throw Refusal("unavailable") }
        let ask = LAContext()
        if let reason { ask.localizedReason = reason; ask.localizedFallbackTitle = "" }
        do {
            let chip = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: s.key, authenticationContext: ask)
            let key = shared(try chip.sharedSecretFromKeyAgreement(with: .init(rawRepresentation: s.peer)), name)
            return try AES.GCM.open(.init(combined: s.box), using: key, authenticating: id)
        } catch let e as LAError where [.userCancel, .appCancel, .systemCancel, .userFallback].contains(e.code) { throw Refusal("cancelled") } catch { throw Refusal("unavailable") }
    }

    static func remove(_ name: String) { try? FileManager.default.removeItem(at: file(name)) }
    static var canTouch: Bool { SecureEnclave.isAvailable && LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) }
}
