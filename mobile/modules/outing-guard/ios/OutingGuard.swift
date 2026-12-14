import CoreLocation
import UIKit
import UserNotifications

/// Veille sur une sortie en cours (D36). Deux rôles, tous deux impossibles en JavaScript seul :
///
/// 1. **Garder l'app en vie écran éteint.** iOS endort une app quelques secondes après sa
///    mise en arrière-plan : plus de GPS, plus de connexion au broker, plus de détection
///    d'orage. Une app qui suit la position, elle, continue de tourner. Le pictogramme de
///    position reste visible : l'utilisateur sait toujours que l'app le suit.
///
/// 2. **Prévenir si l'app meurt quand même** (« killing » : mémoire saturée, plantage, app
///    balayée par l'utilisateur). Une app morte ne peut plus rien envoyer. Je confie donc à iOS,
///    À L'AVANCE, une notification « je ne surveille plus ta sortie » prévue dans 2 minutes, et
///    je la repousse toutes les 30 secondes. Si l'app meurt, plus personne ne la repousse : iOS
///    l'affiche. C'est le même principe que le Last Will du boîtier, confié au broker.
final class OutingGuard: NSObject, CLLocationManagerDelegate {
  /// Appelé à chaque nouveau point GPS.
  var onFix: ((CLLocation) -> Void)?
  private(set) var isActive = false

  private static let reminderId = "outing-guard.interrupted"
  /// Délai avant l'alerte, une fois l'app morte.
  private static let reminderDelay: TimeInterval = 120
  /// Fréquence à laquelle l'app prouve qu'elle est vivante. Bien plus court que le délai :
  /// un ou deux battements manqués ne déclenchent pas de fausse alerte.
  private static let heartbeat: TimeInterval = 30

  private let manager = CLLocationManager()
  private var timer: Timer?
  private var reminder = UNMutableNotificationContent()

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.distanceFilter = 10  // mètres : pas de point à l'arrêt, pour la batterie
    manager.activityType = .fitness
    // iOS met le GPS en pause s'il pense que l'utilisateur ne bouge plus (un pêcheur !) :
    // l'app serait alors endormie en pleine surveillance.
    manager.pausesLocationUpdatesAutomatically = false
  }

  /// À appeler app ouverte : iOS refuse de commencer un suivi depuis l'arrière-plan.
  func start(title: String, body: String) {
    reminder = UNMutableNotificationContent()
    reminder.title = title
    reminder.body = body
    reminder.sound = .default

    // Sans le mode « location » dans Info.plist, activer cette option fait PLANTER l'app.
    let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
    if modes.contains("location") {
      manager.allowsBackgroundLocationUpdates = true
      manager.showsBackgroundLocationIndicator = true
    }
    manager.startUpdatingLocation()

    timer?.invalidate()
    timer = Timer.scheduledTimer(withTimeInterval: Self.heartbeat, repeats: true) { [weak self] _ in
      self?.postponeReminder()
    }
    postponeReminder()
    isActive = true
  }

  func stop() {
    manager.stopUpdatingLocation()
    if manager.allowsBackgroundLocationUpdates { manager.allowsBackgroundLocationUpdates = false }
    timer?.invalidate()
    timer = nil
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.reminderId])
    isActive = false
  }

  /// Repousse l'alerte de 2 minutes : même identifiant, donc iOS remplace la précédente.
  private func postponeReminder() {
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: Self.reminderDelay, repeats: false)
    UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: Self.reminderId, content: reminder, trigger: trigger))
  }

  // MARK: - CLLocationManagerDelegate

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    // iOS peut livrer plusieurs points d'un coup : je les transmets tous, dans l'ordre.
    locations.forEach { onFix?($0) }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // Signal GPS perdu (tunnel, bâtiment) : iOS réessaie seul, la sortie continue.
  }
}
