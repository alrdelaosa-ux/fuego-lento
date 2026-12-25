import Foundation

struct Phase: Codable { var at: Int; var kind: String }   // segundos desde que empieza el sueño

struct Day: Codable, Identifiable {
    var id: String                    // yyyy-MM-dd
    var sleepStart: Date?, sleepEnd: Date?
    var phases: [Phase]?
    var skinTemp: Double?, skinTempDelta: Double?
    var recharge: Int?, ans: Double?  // recuperación 1-6, sistema nervioso -10…10
    var nightHR: Double?, hrv: Double?, breaths: Double?
    var steps: Int?, meters: Double?
    var kcalActive: Int?, kcalTraining: Int?, kcalBase: Int?
    var hrMin: Int?, hrMax: Int?
    var hrLine: [Int]?                // pulso medio cada 10 min; 0 = sin dato

    func seconds(_ kind: String) -> Int {
        guard let p = phases, let s = sleepStart, let e = sleepEnd else { return 0 }
        let total = max(0, Int(e.timeIntervalSince(s)))
        return p.indices.reduce(0) { sum, i in
            guard p[i].kind == kind else { return sum }
            let end = i + 1 < p.count ? p[i + 1].at : total
            return sum + max(0, min(end, total) - p[i].at)
        }
    }
    var asleep: Int { seconds("light") + seconds("deep") + seconds("rem") }
    var isEmpty: Bool {
        sleepStart == nil && recharge == nil && hrv == nil && (steps ?? 0) == 0 && hrMax == nil && kcalActive == nil
    }
}

struct Session: Codable, Identifiable {
    var id: String                    // ruta en la pulsera: evita duplicados
    var start: Date
    var seconds: Int, meters: Double, kcal: Int
    var hrAvg: Int, hrMax: Int
    var sport: Int
    var load: Double?
}

/// Todo se guarda en archivos dentro de la carpeta de la app. No sale del iPhone.
final class Store: ObservableObject {
    @Published var days: [String: Day] = [:]
    @Published var sessions: [String: Session] = [:]
    let root: URL
    private let readOnly: Bool

    init(demo: Bool = false) {
        readOnly = demo
        root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        if demo { loadDemo(); return }
        days = read("dias.json") ?? [:]
        sessions = read("entrenos.json") ?? [:]
    }

    static let key: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let encoder: JSONEncoder = {
        let e = JSONEncoder(); e.dateEncodingStrategy = .iso8601; e.outputFormatting = [.sortedKeys]
        e.nonConformingFloatEncodingStrategy = .convertToString(positiveInfinity: "inf", negativeInfinity: "-inf", nan: "nan")
        return e
    }()
    private static let decoder: JSONDecoder = {
        let d = JSONDecoder(); d.dateDecodingStrategy = .iso8601; return d
    }()

    private func read<T: Decodable>(_ name: String) -> T? {
        let url = root.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: url) else { return nil }
        if let v = try? Self.decoder.decode(T.self, from: data) { return v }
        // Un archivo ilegible se aparta en vez de machacarlo.
        try? FileManager.default.moveItem(at: url, to: root.appendingPathComponent("\(name).\(Int(Date().timeIntervalSince1970)).dañado"))
        return nil
    }

    func save() throws {
        guard !readOnly else { return }
        try Self.encoder.encode(days).write(to: root.appendingPathComponent("dias.json"), options: .atomic)
        try Self.encoder.encode(sessions).write(to: root.appendingPathComponent("entrenos.json"), options: .atomic)
    }

    /// Copia íntegra de lo que da la pulsera. Nunca cambia una copia por otra más pobre.
    func saveRaw<T: Encodable>(_ value: T, day: String, kind: String) throws {
        guard !readOnly else { return }
        let dir = root.appendingPathComponent("detalle/\(day)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(kind).json")
        let data = try Self.encoder.encode(value)
        if let old = try? Data(contentsOf: url), old.count > data.count { return }
        try data.write(to: url, options: .atomic)
    }

    func exportFile() -> URL? {
        struct All: Encodable { let dias: [Day]; let entrenos: [Session] }
        let all = All(dias: sortedDays, entrenos: sortedSessions)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("horizonte.json")
        guard let data = try? Self.encoder.encode(all), (try? data.write(to: url, options: .atomic)) != nil else { return nil }
        return url
    }

    var sortedDays: [Day] { days.values.sorted { $0.id > $1.id } }
    var sortedSessions: [Session] { sessions.values.sorted { $0.start > $1.start } }

    /// Datos inventados, solo para ver el diseño en el simulador.
    private func loadDemo() {
        let cal = Calendar.current
        for i in 0..<16 {
            let d = cal.date(byAdding: .day, value: -i, to: Date())!
            let id = Self.key.string(from: d)
            let end = cal.date(bySettingHour: 7, minute: 10 + i * 3, second: 0, of: d)!
            let start = end.addingTimeInterval(-Double(26400 + (i * 1700) % 4200))
            var p: [Phase] = [], t = 0
            for c in 0..<5 {
                for (k, m) in [("light", 24), ("deep", c < 3 ? 30 - c * 6 : 5), ("light", 16), ("rem", 9 + c * 5), ("awake", 3)] {
                    p.append(Phase(at: t, kind: k)); t += m * 60
                }
            }
            days[id] = Day(id: id, sleepStart: start, sleepEnd: end, phases: p, skinTemp: 34.8, skinTempDelta: 0.2,
                           recharge: 3 + i % 4, ans: 2.4, nightHR: Double(51 + i % 4), hrv: Double(58 - (i * 7) % 15), breaths: 13.8,
                           steps: 6200 + (i * 2731) % 6000, meters: 5100, kcalActive: 540, kcalTraining: 310, kcalBase: 1720,
                           hrMin: 48, hrMax: 158,
                           hrLine: (0..<144).map { m in
                               if i == 0 && m > 118 { return 0 }
                               let base = m < 43 ? 52 : 74, wave = Int(9 * sin(Double(m) / 5)) + (m * 37) % 7
                               return m > 108 && m < 115 ? 138 + wave : base + (m < 43 ? wave / 4 : wave)
                           })
        }
        for i in [1, 3, 4, 8, 10, 13] {
            let s = cal.date(byAdding: .day, value: -i, to: Date())!
            sessions["demo\(i)"] = Session(id: "demo\(i)", start: s, seconds: 2520 + i * 300, meters: i % 2 == 1 ? 0 : 6400,
                                           kcal: 390, hrAvg: 134, hrMax: 168, sport: i % 2 == 1 ? 15 : 1, load: Double(48 + i * 5))
        }
    }
}
