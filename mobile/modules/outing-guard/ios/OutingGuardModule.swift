import CoreLocation
import ExpoModulesCore

/// Pont entre JavaScript et `OutingGuard` (API Expo Modules).
/// Côté JavaScript : src/lib/outingGuard.ts.
public final class OutingGuardModule: Module {
  // CLLocationManager doit être créé et utilisé sur le fil principal.
  private lazy var outing = OutingGuard()

  public func definition() -> ModuleDefinition {
    Name("OutingGuard")

    Events("onFix")

    AsyncFunction("start") { [weak self] (title: String, body: String) in
      guard let self else { return }
      self.outing.onFix = { [weak self] location in
        self?.sendEvent("onFix", [
          "ts": location.timestamp.timeIntervalSince1970,
          "lat": location.coordinate.latitude,
          "lon": location.coordinate.longitude,
          // Précision verticale négative : iOS signale ainsi une altitude invalide.
          "alt_m": location.verticalAccuracy >= 0 ? location.altitude : nil,
          "acc_m": location.horizontalAccuracy,
        ])
      }
      self.outing.start(title: title, body: body)
    }
    .runOnQueue(.main)

    AsyncFunction("stop") { [weak self] in
      self?.outing.stop()
    }
    .runOnQueue(.main)
  }
}
