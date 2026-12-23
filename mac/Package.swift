// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "HealthRecordsMac",
    platforms: [.macOS("26.0")],
    targets: [
        .target(name: "VaultCore"),
        .target(name: "ScanCore"),
        .executableTarget(name: "HealthRecords", dependencies: ["ScanCore"]),
        .executableTarget(name: "scan-check", dependencies: ["ScanCore"]),
        .executableTarget(name: "vault-check", dependencies: ["VaultCore"]),
    ]
)
