import Foundation
import CoreBluetooth
import PolarBleSdk

struct Found: Identifiable, Equatable { let id: String; let name: String }

/// Habla con la pulsera. Solo lee: no borra, no reinicia ni cambia su configuración.
final class Band: ObservableObject {
    enum State: Equatable { case idle, searching, connecting, reading(String), done, failed(String) }

    @Published var state: State = .idle
    @Published var found: [Found] = []
    @Published var battery: Int?
    @Published var notes: [String] = []
    @Published var lastSync = UserDefaults.standard.object(forKey: "lastSync") as? Date
    @Published private(set) var bandId = UserDefaults.standard.string(forKey: "bandId")

    private let store: Store
    private var api: PolarBleApi?
    private var search: Task<Void, Never>?
    private var timeout: Task<Void, Never>?
    private var running = false
    private var wantsSync = false
    private var pending: (() -> Void)?

    init(store: Store) { self.store = store }

    var busy: Bool {
        switch state { case .searching, .connecting, .reading: return true; default: return false }
    }

    /// El permiso de Bluetooth se pide aquí, al pulsar, y no al abrir la app.
    private func whenPowered(_ action: @escaping () -> Void) {
        if api == nil {
            var a = PolarBleApiDefaultImpl.polarImplementation(.main, features: [
                .feature_battery_info, .feature_device_info, .feature_polar_activity_data, .feature_polar_sleep_data,
                .feature_polar_training_data, .feature_polar_temperature_data, .feature_polar_device_control
            ])
            a.polarFilter(true)
            a.automaticReconnection = false
            a.observer = self
            a.powerStateObserver = self
            a.deviceInfoObserver = self
            a.deviceFeaturesObserver = self
            api = a
        }
        if api?.isBlePowered == true { action() } else {
            pending = action
            limit(12, "No tengo Bluetooth. Actívalo y revisa el permiso en Ajustes › Horizonte › Bluetooth.")
        }
    }

    private func limit(_ seconds: UInt64, _ message: String) {
        timeout?.cancel()
        timeout = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
            guard !Task.isCancelled, let self, !self.running else { return }
            self.search?.cancel(); self.pending = nil; self.wantsSync = false
            if let id = self.bandId { try? self.api?.disconnectFromDevice(id) }
            self.state = .failed(message)
        }
    }

    func start() {
        guard !busy else { return }
        if let id = bandId { connect(id) } else { scan() }
    }

    /// Al abrir la app: solo si ya hay pulsera y la última lectura tiene más de una hora.
    func refreshIfStale() {
        guard bandId != nil, !busy, Date().timeIntervalSince(lastSync ?? .distantPast) > 3600 else { return }
        start()
    }

    func forget() {
        guard !busy else { return }
        if let id = bandId { try? api?.disconnectFromDevice(id) }
        bandId = nil; UserDefaults.standard.removeObject(forKey: "bandId")
        state = .idle
    }

    private func scan() {
        state = .searching; found = []
        whenPowered { [weak self] in
            guard let self, let api = self.api else { return }
            self.limit(45, "No encuentro la pulsera. Acércala al iPhone, cierra Polar Flow del todo y prueba otra vez.")
            self.search?.cancel()
            self.search = Task { @MainActor [weak self] in
                do {
                    for try await d in api.searchForDevice() {
                        guard let self, !Task.isCancelled else { return }
                        let f = Found(id: d.deviceId, name: d.name)
                        if !self.found.contains(where: { $0.id == f.id }) { self.found.append(f) }
                    }
                } catch {
                    guard let self, self.state == .searching else { return }
                    self.timeout?.cancel()
                    self.state = .failed("La búsqueda se ha cortado: \(error.localizedDescription)")
                }
            }
        }
    }

    func choose(_ f: Found) {
        bandId = f.id; UserDefaults.standard.set(f.id, forKey: "bandId")
        connect(f.id)
    }

    private func connect(_ id: String) {
        state = .connecting; wantsSync = true
        whenPowered { [weak self] in
            guard let self, let api = self.api else { return }
            self.limit(60, "La pulsera no responde. Acércala, abre y cierra Polar Flow, y prueba otra vez.")
            do { try api.connectToDevice(id) } catch {
                self.timeout?.cancel(); self.wantsSync = false
                self.state = .failed("No he podido conectar: \(error.localizedDescription)")
            }
            self.search?.cancel()
        }
    }

    @MainActor private func sync(_ id: String) async {
        guard let api, wantsSync, !running else { return }
        running = true; wantsSync = false; timeout?.cancel(); notes = []
        defer { running = false }
        state = .reading("Preparando la pulsera")

        if let ready = try? await api.isFtuDone(id), !ready {
            state = .failed("La pulsera está sin configurar. Configúrala primero en Polar Flow.")
            try? api.disconnectFromDevice(id)
            return
        }
        var errors = 0
        // Cada lectura va por su cuenta: si una falla, las demás se guardan igual.
        @MainActor func attempt(_ what: String, _ work: @MainActor () async throws -> Void) async {
            do { try await work() } catch { errors += 1; notes.append("\(what): \(error.localizedDescription)") }
        }
        await attempt("Inicio de lectura") { try await api.sendInitializationAndStartSyncNotifications(identifier: id) }

        let cal = Calendar.current
        let noon = cal.date(bySettingHour: 12, minute: 0, second: 0, of: Date())!
        let gap = lastSync.map { (cal.dateComponents([.day], from: $0, to: Date()).day ?? 0) + 2 } ?? 13
        let span = min(max(gap, 2), 27)
        for back in 0...span {
            let date = cal.date(byAdding: .day, value: -back, to: noon)!
            let key = Store.key.string(from: date)
            state = .reading(back == 0 ? "Leyendo hoy" : "Leyendo hace \(back) \(back == 1 ? "día" : "días")")
            var day = store.days[key] ?? Day(id: key)

            await attempt("\(key) sueño") {
                for r in try await api.getSleepResults(identifier: id, fromDate: date, toDate: date) {
                    switch r {
                    case .notFound: break
                    case .failure(_, let cause): throw cause
                    case .available(_, let s):
                        try self.store.saveRaw(s, day: key, kind: "sueno")
                        day.sleepStart = s.sleepStartTime; day.sleepEnd = s.sleepEndTime
                        day.phases = (s.sleepWakePhases ?? []).map { Phase(at: Int($0.secondsFromSleepStart ?? 0), kind: Self.kind($0.state)) }
                        if let t = s.sleepSkinTemperatureResult {
                            day.skinTemp = Double(t.sleepSkinTemperatureCelsius)
                            // La pulsera manda -1000 cuando aún no ha calculado la desviación.
                            day.skinTempDelta = t.deviationFromBaseLine > -100 ? Double(t.deviationFromBaseLine) : nil
                        }
                    }
                }
            }
            await attempt("\(key) recuperación") {
                if let n = try await api.getNightlyRecharge(identifier: id, fromDate: date, toDate: date).first {
                    try self.store.saveRaw(n, day: key, kind: "recuperacion")
                    day.recharge = n.recoveryIndicator ?? day.recharge
                    day.ans = n.ansStatus.map(Double.init) ?? day.ans
                    if let v = n.meanNightlyRecoveryRRI, v > 0 { day.nightHR = 60000 / Double(v) }
                    if let v = n.meanNightlyRecoveryRMSSD, v > 0 { day.hrv = Double(v) }
                    if let v = n.meanNightlyRecoveryRespirationInterval, v > 0 { day.breaths = 60000 / Double(v) }
                }
            }
            await attempt("\(key) resumen") {
                if let s = try await api.getDailySummaryData(identifier: id, fromDate: date, toDate: date).first {
                    try self.store.saveRaw(s, day: key, kind: "resumen")
                    day.steps = max(day.steps ?? 0, Int(s.steps))
                    day.meters = max(day.meters ?? 0, Double(s.activityDistance))
                    day.kcalActive = max(day.kcalActive ?? 0, Int(s.activityCalories))
                    day.kcalTraining = max(day.kcalTraining ?? 0, Int(s.trainingCalories))
                    day.kcalBase = max(day.kcalBase ?? 0, Int(s.bmrCalories))
                }
            }
            await attempt("\(key) pasos") {
                let n = try await api.getSteps(identifier: id, fromDate: date, toDate: date).map(\.steps).max() ?? 0
                if n > 0 { day.steps = max(day.steps ?? 0, n) }
            }
            await attempt("\(key) pulso") {
                let r = try await api.get247HrSamples(identifier: id, fromDate: date, toDate: date)
                let v = r.flatMap(\.samples).flatMap(\.hrSamples).filter { $0 > 0 }.map(Int.init)
                if let lo = v.min(), let hi = v.max() {
                    try self.store.saveRaw(r, day: key, kind: "pulso")
                    day.hrMin = min(day.hrMin ?? lo, lo); day.hrMax = max(day.hrMax ?? hi, hi)
                    day.hrLine = Self.line(r, over: day.hrLine)
                }
            }
            await attempt("\(key) latidos") {
                let r = try await api.get247PPiSamples(identifier: id, fromDate: date, toDate: date)
                if r.contains(where: { !$0.samples.isEmpty }) { try self.store.saveRaw(r, day: key, kind: "latidos") }
            }
            await attempt("\(key) temperatura") {
                let r = try await api.getSkinTemperature(identifier: id, fromDate: date, toDate: date)
                if !r.isEmpty { try self.store.saveRaw(r, day: key, kind: "temperatura") }
            }
            await attempt("\(key) actividad") {
                let r = try await api.getActivitySampleData(identifier: id, fromDate: date, toDate: date)
                if r.contains(where: { !$0.polarActivityDataList.isEmpty }) { try self.store.saveRaw(r, day: key, kind: "actividad") }
            }
            if !day.isEmpty { store.days[key] = day }
            await attempt("\(key) guardado") { try self.store.save() }
            if case .failed = state { return }   // se ha desconectado a mitad
        }

        state = .reading("Leyendo entrenos")
        await attempt("Entrenos") {
            for ref in try await api.getTrainingSessionReferences(identifier: id, fromDate: nil, toDate: nil)
            where self.store.sessions[ref.path] == nil {
                await attempt("Entreno \(Store.key.string(from: ref.date))") {
                    let t = try await api.getTrainingSession(identifier: id, trainingSessionReference: ref).sessionSummary
                    let d = t.duration
                    self.store.sessions[ref.path] = Session(
                        id: ref.path, start: Self.date(t.start) ?? ref.date,
                        seconds: Int(d.hours) * 3600 + Int(d.minutes) * 60 + Int(d.seconds),
                        meters: Double(t.distance), kcal: Int(t.calories),
                        hrAvg: Int(t.heartRate.average), hrMax: Int(t.heartRate.maximum),
                        sport: Int(clamping: t.sport.value),
                        load: t.hasCardioLoad && t.cardioLoad.hasExerciseLoad ? Double(t.cardioLoad.exerciseLoad) : nil)
                }
            }
        }
        await attempt("Guardado") { try self.store.save() }
        try? await api.sendTerminateAndStopSyncNotifications(identifier: id)
        if case .failed = state { return }
        try? api.disconnectFromDevice(id)   // la deja libre para Polar Flow
        if errors == 0 {
            lastSync = Date(); UserDefaults.standard.set(lastSync, forKey: "lastSync")
            state = .done
        } else {
            state = .failed("He guardado lo que he podido, pero \(errors) \(errors == 1 ? "lectura ha fallado" : "lecturas han fallado"). Abajo está el detalle.")
        }
    }

    /// Media cada 10 minutos. Con mucha actividad la pulsera guarda un valor por segundo; si no, uno cada 5 minutos.
    private static func line(_ days: [Polar247HrSamplesData], over old: [Int]?) -> [Int] {
        var sum = [Int](repeating: 0, count: 144), n = sum
        for s in days.flatMap(\.samples) {
            let start = (s.time.hour ?? 0) * 3600 + (s.time.minute ?? 0) * 60 + (s.time.second ?? 0)
            let step = s.triggerType == .highActivity ? 1 : 300
            for (i, v) in s.hrSamples.enumerated() where v > 0 {
                let slot = (start + i * step) / 600
                if (0..<144).contains(slot) { sum[slot] += Int(v); n[slot] += 1 }
            }
        }
        return (0..<144).map { n[$0] > 0 ? sum[$0] / n[$0] : (old?[safe: $0] ?? 0) }
    }

    private static func kind(_ s: PolarSleepData.SleepWakeState?) -> String {
        switch s {
        case .WAKE: return "awake"
        case .REM: return "rem"
        case .NONREM12: return "light"
        case .NONREM3: return "deep"
        default: return "unknown"
        }
    }

    private static func date(_ p: PbLocalDateTime) -> Date? {
        guard p.hasDate, p.hasTime else { return nil }
        var c = DateComponents()
        c.year = Int(p.date.year); c.month = Int(p.date.month); c.day = Int(p.date.day)
        c.hour = Int(p.time.hour); c.minute = Int(p.time.minute); c.second = Int(p.time.seconds)
        return Calendar(identifier: .gregorian).date(from: c)
    }
}

extension Band: PolarBleApiObserver, PolarBleApiPowerStateObserver, PolarBleApiDeviceInfoObserver, PolarBleApiDeviceFeaturesObserver {
    func deviceConnecting(_ identifier: PolarDeviceInfo) {}
    func deviceConnected(_ identifier: PolarDeviceInfo) {}
    func deviceDisconnected(_ identifier: PolarDeviceInfo, info: PolarBleDisconnectInfo) {
        DispatchQueue.main.async {
            guard self.running || self.wantsSync else { return }
            self.wantsSync = false; self.timeout?.cancel()
            switch info.recoveryAction {
            case .removePairingAndPairAgain, .retryPairing:
                self.state = .failed("La pulsera no acepta la conexión de esta app. No la reinicies: mándame una captura de esta pantalla. (\(info.reason))")
            default:
                self.state = .failed("Se ha cortado la conexión. Lo leído hasta ahora está guardado. (\(info.reason))")
            }
        }
    }

    func blePowerOn() {
        DispatchQueue.main.async { let p = self.pending; self.pending = nil; p?() }
    }
    func blePowerOff() {
        DispatchQueue.main.async { if self.busy { self.wantsSync = false; self.timeout?.cancel(); self.state = .failed("El Bluetooth está apagado.") } }
    }

    func batteryLevelReceived(_ identifier: String, batteryLevel: UInt) { DispatchQueue.main.async { self.battery = Int(batteryLevel) } }
    func batteryChargingStatusReceived(_ identifier: String, chargingStatus: BleBasClient.ChargeState) {}
    func disInformationReceived(_ identifier: String, uuid: CBUUID, value: String) {}
    func disInformationReceivedWithKeysAsStrings(_ identifier: String, key: String, value: String) {}

    func bleSdkFeatureReady(_ identifier: String, feature: PolarBleSdkFeature) {}
    func bleSdkFeaturesReadiness(_ identifier: String, ready: [PolarBleSdkFeature], unavailable: [PolarBleSdkFeature]) {
        Task { @MainActor in
            guard self.wantsSync else { return }
            if ready.contains(.feature_polar_activity_data) || ready.contains(.feature_polar_sleep_data) { await self.sync(identifier) }
            else {
                self.wantsSync = false; self.timeout?.cancel()
                self.state = .failed("Conecta, pero la pulsera no deja leer sus datos. Listo: \(ready.map { "\($0)" }.joined(separator: ", "))")
                try? self.api?.disconnectFromDevice(identifier)
            }
        }
    }
}

extension Array { subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil } }
