import ExpoModulesCore
import UIKit

private struct LayoutMetricsSnapshot: Equatable {
  struct SafeArea: Equatable {
    let top: Double
    let bottom: Double
    let left: Double
    let right: Double
  }

  struct ReservedRegion: Equatable {
    let kind: String
    let x: Double
    let y: Double
    let width: Double
    let height: Double
  }

  let width: Double
  let height: Double
  let hasHinge: Bool
  let horizontalSizeClass: String
  let verticalBarEdge: String
  let safeArea: SafeArea
  let reservedRegions: [ReservedRegion]
  let bottomBarInset: Double

  func toDictionary() -> [String: Any] {
    [
      "width": width,
      "height": height,
      "hasHinge": hasHinge,
      "horizontalSizeClass": horizontalSizeClass,
      "verticalBarEdge": verticalBarEdge,
      "safeArea": [
        "top": safeArea.top,
        "bottom": safeArea.bottom,
        "left": safeArea.left,
        "right": safeArea.right,
      ],
      "reservedRegions": reservedRegions.map { region in
        [
          "kind": region.kind,
          "x": region.x,
          "y": region.y,
          "width": region.width,
          "height": region.height,
        ]
      },
      "bottomBarInset": bottomBarInset,
    ]
  }
}

final class LayoutMetricsView: ExpoView {
  let onMetricsChange = EventDispatcher()

  private var lastMetrics: LayoutMetricsSnapshot?
  private var hasHinge: Bool?
  private var hingeFallbackWorkItem: DispatchWorkItem?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    backgroundColor = .clear

    configureTraitObservation()
    configureHingeObservation()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      scheduleHingeFallbackIfNeeded()
      publishMetrics()
    } else {
      hingeFallbackWorkItem?.cancel()
      hingeFallbackWorkItem = nil
      lastMetrics = nil
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    publishMetrics()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    publishMetrics()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if #available(iOS 17.0, *) {
      return
    }
    publishMetrics()
  }

  private func configureTraitObservation() {
    guard #available(iOS 17.0, *) else { return }

    var observedTraits: [UITrait] = [
      UITraitHorizontalSizeClass.self,
      UITraitVerticalSizeClass.self,
      UITraitLayoutDirection.self,
    ]

    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *) {
        observedTraits.append(contentsOf: UITraitCollection.systemTraitsAffectingVerticalBarEdge)
      }
    #endif

    registerForTraitChanges(observedTraits) { (self: LayoutMetricsView, _) in
      self.publishMetrics()
    }
  }

  private func configureHingeObservation() {
    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *) {
        let interaction = UIHingeInteraction { [weak self] _, update in
          guard let self else { return }
          self.hingeFallbackWorkItem?.cancel()
          self.hingeFallbackWorkItem = nil
          self.hasHinge = update.hinge != nil
          self.publishMetrics()
        }
        addInteraction(interaction)
        return
      }
    #endif

    hasHinge = false
  }

  private func scheduleHingeFallbackIfNeeded() {
    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *), hasHinge == nil, hingeFallbackWorkItem == nil {
        let workItem = DispatchWorkItem { [weak self] in
          guard let self, self.hasHinge == nil else { return }
          self.hingeFallbackWorkItem = nil
          self.hasHinge = false
          self.publishMetrics()
        }
        hingeFallbackWorkItem = workItem
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(250), execute: workItem)
      }
    #endif
  }

  private func publishMetrics() {
    guard window != nil, bounds.width > 0, bounds.height > 0 else { return }
    guard let resolvedHasHinge = hasHinge else { return }

    let snapshot = LayoutMetricsSnapshot(
      width: Double(bounds.width),
      height: Double(bounds.height),
      hasHinge: resolvedHasHinge,
      horizontalSizeClass: traitCollection.horizontalSizeClass == .regular ? "regular" : "compact",
      verticalBarEdge: resolveVerticalBarEdge(),
      safeArea: LayoutMetricsSnapshot.SafeArea(
        top: Double(safeAreaInsets.top),
        bottom: Double(safeAreaInsets.bottom),
        left: Double(safeAreaInsets.left),
        right: Double(safeAreaInsets.right)
      ),
      reservedRegions: resolveReservedRegions(),
      bottomBarInset: resolveBottomBarInset()
    )

    guard snapshot != lastMetrics else { return }
    lastMetrics = snapshot
    onMetricsChange(snapshot.toDictionary())
  }

  private func resolveVerticalBarEdge() -> String {
    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *) {
        let isRTL = effectiveUserInterfaceLayoutDirection == .rightToLeft
        switch traitCollection.verticalBarEdge {
        case .leading:
          return isRTL ? "right" : "left"
        case .trailing:
          return isRTL ? "left" : "right"
        case .unspecified:
          return "none"
        @unknown default:
          return "none"
        }
      }
    #endif
    return "none"
  }

  private func resolveBottomBarInset() -> Double {
    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *) {
        return Double(edgeInsets(for: .bar(onEdge: UIRectEdge.bottom, extent: 48)).bottom)
      }
    #endif
    return 0
  }

  private func resolveReservedRegions() -> [LayoutMetricsSnapshot.ReservedRegion] {
    #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, *) {
        var result: [LayoutMetricsSnapshot.ReservedRegion] = []

        for region in reservedRegions(kind: .division) where region.isActive {
          let clipped = region.frame.intersection(bounds)
          guard !clipped.isNull, clipped.width > 0 || clipped.height > 0 else { continue }
          result.append(
            LayoutMetricsSnapshot.ReservedRegion(
              kind: "division",
              x: Double(clipped.origin.x),
              y: Double(clipped.origin.y),
              width: Double(clipped.size.width),
              height: Double(clipped.size.height)
            )
          )
        }

        for region in reservedRegions(kind: .occlusion) where region.isActive {
          let clipped = region.frame.intersection(bounds)
          guard !clipped.isNull, !clipped.isEmpty else { continue }
          result.append(
            LayoutMetricsSnapshot.ReservedRegion(
              kind: "occlusion",
              x: Double(clipped.origin.x),
              y: Double(clipped.origin.y),
              width: Double(clipped.size.width),
              height: Double(clipped.size.height)
            )
          )
        }

        return result
      }
    #endif
    return []
  }
}
