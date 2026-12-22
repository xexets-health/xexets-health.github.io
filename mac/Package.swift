// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "HealthRecordsMac",
    platforms: [.macOS(.v14)],
    targets: [
        .target(name: "VaultCore"),
        .executableTarget(name: "vault-check", dependencies: ["VaultCore"]),
    ]
)
