// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "HealthRecordsMac",
    platforms: [.macOS("26.0")],
    targets: [
        .target(name: "VaultCore"),
        .executableTarget(name: "HealthRecords"),
        .executableTarget(name: "vault-check", dependencies: ["VaultCore"]),
    ]
)
