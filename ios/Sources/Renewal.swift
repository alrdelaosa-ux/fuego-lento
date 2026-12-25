import SwiftUI
import UserNotifications

/// Con una cuenta gratuita de Apple la firma dura 7 días. La fecha real está dentro de la propia app.
enum Renewal {
    static let expires: Date? = {
        if CommandLine.arguments.contains("-demo") { return Date().addingTimeInterval(1.6 * 86400) }
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: url),
              let a = data.range(of: Data("<?xml".utf8)), let b = data.range(of: Data("</plist>".utf8), in: a.lowerBound..<data.endIndex),
              let p = try? PropertyListSerialization.propertyList(from: data[a.lowerBound..<b.upperBound], format: nil) as? [String: Any]
        else { return nil }
        return p["ExpirationDate"] as? Date
    }()

    static func schedule() {
        guard let e = expires else { return }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { s in
            guard s.authorizationStatus == .authorized else { return }
            center.removePendingNotificationRequests(withIdentifiers: ["renovar"])
            let left = e.addingTimeInterval(-86400).timeIntervalSinceNow
            guard left > 0 else { return }
            let c = UNMutableNotificationContent()
            c.title = "Renueva Horizonte"; c.body = "Mañana caduca. Renuévala desde el portátil; tus datos no se borran."; c.sound = .default
            center.add(UNNotificationRequest(identifier: "renovar", content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)))
        }
    }

    static func ask() async -> Bool {
        let ok = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
        if ok { schedule() }
        return ok
    }
}

struct RenewalNote: View {
    @State private var canAsk = false
    var body: some View {
        if let e = Renewal.expires {
            VStack(alignment: .leading, spacing: 4) {
                Text("Renuévala antes del \(e.formatted(.dateTime.weekday(.wide).day().month(.wide).locale(es)))")
                    .foregroundColor(e.timeIntervalSinceNow < 2 * 86400 ? .coral : .soft)
                if canAsk {
                    Button("Avísame el día antes") { Task { _ = await Renewal.ask(); canAsk = false } }.frame(minHeight: 44)
                }
            }
            .task { canAsk = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .notDetermined }
        }
    }
}
