// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "WatchCore",
  platforms: [.watchOS(.v10), .macOS(.v14)],
  products: [.library(name: "WatchCore", targets: ["WatchCore"])],
  targets: [
    .target(name: "WatchCore"),
    .testTarget(name: "WatchCoreTests", dependencies: ["WatchCore"]),
  ]
)
