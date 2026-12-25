import SwiftUI

@main struct HorizonteApp: App {
    @StateObject private var store: Store
    @StateObject private var band: Band
    init() {
        let s = Store(demo: CommandLine.arguments.contains("-demo"))
        _store = StateObject(wrappedValue: s)
        _band = StateObject(wrappedValue: Band(store: s))
    }
    var body: some Scene {
        WindowGroup { Home().environmentObject(store).environmentObject(band).preferredColorScheme(.dark) }
    }
}

extension Color {
    init(_ hex: UInt32) {
        self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255)
    }
    static let ground = Color(0x0c2329), panel = Color(0x143239), ink = Color(0xf2f4ee), soft = Color(0xa9bfc0)
    static let coral = Color(0xff8d70), sun = Color(0xffd27a), night = Color(0xb7a6ff), mint = Color(0x7fd8be)
}

func hm(_ s: Int) -> String { s < 3600 ? "\(s / 60) min" : "\(s / 3600) h \(s % 3600 / 60) min" }
func num(_ v: Double?, _ digits: Int = 0) -> String {
    v.map { $0.formatted(.number.precision(.fractionLength(digits)).locale(Locale(identifier: "es_ES"))) } ?? "–"
}
let es = Locale(identifier: "es_ES")

struct Home: View {
    @EnvironmentObject var band: Band
    @Environment(\.scenePhase) private var phase
    @State private var tab = UserDefaults.standard.integer(forKey: "tab")   // «-tab 1» en las capturas

    var body: some View {
        TabView(selection: $tab) {
            page("Hoy") { TodayTab() }.tabItem { Label("Hoy", systemImage: "sun.horizon.fill") }.tag(0)
            page("Sueño") { SleepTab() }.tabItem { Label("Sueño", systemImage: "moon.fill") }.tag(1)
            page("Entrenos") { TrainingTab() }.tabItem { Label("Entrenos", systemImage: "figure.run") }.tag(2)
            page("Días") { DaysTab() }.tabItem { Label("Días", systemImage: "calendar") }.tag(3)
        }
        .fontDesign(.rounded).tint(.sun).foregroundColor(.ink)
        .onChange(of: phase) { if $0 == .active { band.refreshIfStale(); Renewal.schedule() } }
    }

    private func page<C: View>(_ title: String, @ViewBuilder _ content: () -> C) -> some View {
        NavigationStack {
            ScrollView { VStack(alignment: .leading, spacing: 30, content: content).padding(20) }
                .background(Color.ground.ignoresSafeArea()).navigationTitle(title)
                .toolbarBackground(Color.ground, for: .navigationBar, .tabBar)
        }
    }
}

struct TodayTab: View {
    @EnvironmentObject var store: Store
    var body: some View {
        if !store.days.isEmpty { Horizon() }
        BandCard()
        RenewalNote()
        if store.days.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("Antes de conectar").font(.title2.bold())
                Text("1. Cierra Polar Flow del todo.\n2. Ten la pulsera puesta y cerca.\n3. Pulsa Conectar y elige la tuya.").lineSpacing(5)
                Text("Horizonte solo lee. No borra ni reinicia la pulsera, y tus datos se quedan en este iPhone.").foregroundColor(.soft)
            }
        }
        if let d = store.sortedDays.first {
            Today(day: d)
            if let l = d.hrLine, l.contains(where: { $0 > 0 }) { HeartDay(line: l) }
        }
    }
}

struct SleepTab: View {
    @EnvironmentObject var store: Store
    var body: some View {
        let nights = store.sortedDays.filter { $0.asleep > 0 }
        if let n = nights.first {
            Night(day: n)
            if nights.count > 1 {
                Trend(title: "Horas dormidas", days: nights, color: .night, bars: true, unit: "h") { Double($0.asleep) / 3600 }
                Trend(title: "Variabilidad del pulso", days: nights, color: .mint, bars: false, unit: "ms") { $0.hrv }
                Trend(title: "Pulso de noche", days: nights, color: .coral, bars: false, unit: "ppm") { $0.nightHR }
            }
        } else { Empty(text: "Aquí verás tus noches cuando conectes la pulsera. La última suele estar lista un rato después de despertarte.") }
    }
}

struct TrainingTab: View {
    @EnvironmentObject var store: Store
    var body: some View {
        if store.sessions.isEmpty { Empty(text: "Aquí verás los entrenos que grabe la pulsera.") } else {
            let week = store.sortedSessions.filter { $0.start > Date().addingTimeInterval(-7 * 86400) }
            VStack(alignment: .leading, spacing: 14) {
                Text("Últimos 7 días").font(.title2.bold())
                Text(hm(week.reduce(0) { $0 + $1.seconds })).font(.system(size: 46, weight: .bold, design: .rounded)).foregroundColor(.coral)
                Figures(items: [("Entrenos", "\(week.count)"), ("Calorías", num(Double(week.reduce(0) { $0 + $1.kcal }))),
                                ("Distancia", num(week.reduce(0) { $0 + $1.meters } / 1000, 1) + " km"),
                                ("Carga", num(week.compactMap(\.load).reduce(0, +)))])
            }
            VStack(alignment: .leading, spacing: 16) {
                Text("Todos").font(.title2.bold())
                ForEach(store.sortedSessions) { SessionRow(s: $0) }
            }
        }
    }
}

struct SessionRow: View {
    let s: Session
    var body: some View {
        HStack(spacing: 12) {
            RoundedRectangle(cornerRadius: 3).fill(s.meters > 0 ? Color.sun : .coral).frame(width: 5, height: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(s.start.formatted(.dateTime.weekday(.wide).day().month(.wide).locale(es)).capitalizedFirst)
                Text([hm(s.seconds), s.meters > 0 ? num(s.meters / 1000, 1) + " km" : nil, s.kcal > 0 ? "\(s.kcal) kcal" : nil]
                    .compactMap { $0 }.joined(separator: ", ")).font(.subheadline).foregroundColor(.soft)
            }
            Spacer(minLength: 0)
            if s.hrAvg > 0 { Text("\(s.hrAvg) ppm").monospacedDigit().foregroundColor(.coral) }
        }.accessibilityElement(children: .combine)
    }
}

struct DaysTab: View {
    @EnvironmentObject var store: Store
    var body: some View {
        if store.days.isEmpty { Empty(text: "Cada día que leas de la pulsera se queda guardado aquí.") } else {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(store.sortedDays) { d in
                    NavigationLink { DayView(day: d) } label: {
                        HStack {
                            Text(dayName(d.id)).foregroundColor(.ink)
                            Spacer()
                            if d.asleep > 0 { Text(hm(d.asleep)).foregroundColor(.night) }
                            Text(d.steps.map { num(Double($0)) } ?? "–").monospacedDigit().foregroundColor(.sun).frame(width: 70, alignment: .trailing)
                        }.frame(minHeight: 46)
                    }
                }
            }
            if let url = store.exportFile() {
                ShareLink(item: url) { Label("Exportar mis datos", systemImage: "square.and.arrow.up").frame(minHeight: 44) }
            }
        }
        Text("Usa el kit Bluetooth de Polar, © Polar Electro Oy. Horizonte no es una app de Polar.").font(.footnote).foregroundColor(.soft)
    }
}

struct Empty: View { let text: String; var body: some View { Text(text).foregroundColor(.soft).lineSpacing(3) } }
extension String { var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() } }

func dayName(_ id: String) -> String {
    guard let d = Store.key.date(from: id) else { return id }
    if Calendar.current.isDateInToday(d) { return "Hoy" }
    if Calendar.current.isDateInYesterday(d) { return "Ayer" }
    return d.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).locale(es)).capitalizedFirst
}

struct BandCard: View {
    @EnvironmentObject var band: Band
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                if band.busy { ProgressView().tint(.sun) } else { Circle().fill(dot).frame(width: 11, height: 11) }
                Text(title).font(.headline).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if let b = band.battery { Text("\(b) %").foregroundColor(.soft).accessibilityLabel("Batería \(b) por ciento") }
            }
            if band.state == .searching {
                ForEach(band.found) { f in
                    Button { band.choose(f) } label: {
                        HStack { Text(f.name); Spacer(); Text("Conectar").foregroundColor(.sun) }.frame(minHeight: 44)
                    }
                }
            }
            if !band.busy {
                Button { band.start() } label: {
                    Text(band.bandId == nil ? "Conectar pulsera" : "Actualizar").font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 50).foregroundColor(.ground)
                        .background(Color.sun, in: RoundedRectangle(cornerRadius: 14))
                }
                if band.bandId != nil {
                    Button("Usar otra pulsera") { band.forget() }.font(.subheadline).foregroundColor(.soft).frame(minHeight: 32)
                }
            }
            if !band.notes.isEmpty {
                DisclosureGroup("Detalle de lo que ha fallado") {
                    Text(band.notes.joined(separator: "\n")).font(.caption.monospaced()).textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }.font(.subheadline)
            }
        }
        .padding(18).background(Color.panel, in: RoundedRectangle(cornerRadius: 22))
    }
    var dot: Color { if case .failed = band.state { return .coral }; return band.lastSync == nil ? .soft : .mint }
    var title: String {
        switch band.state {
        case .idle:
            guard let d = band.lastSync else { return band.bandId == nil ? "Ponte la pulsera cerca del iPhone" : "Pulsera elegida" }
            return "Actualizado " + d.formatted(.dateTime.day().month().hour().minute().locale(es))
        case .searching: return band.found.isEmpty ? "Buscando la pulsera" : "Elige la tuya"
        case .connecting: return "Conectando. Si el iPhone pide enlazar, acepta."
        case .reading(let s): return s
        case .done: return "Todo guardado en este iPhone"
        case .failed(let s): return s
        }
    }
}

struct Night: View {
    let day: Day
    static let kinds: [(String, String, Color)] = [("awake", "Despierto", .coral), ("rem", "REM", .mint), ("light", "Ligero", .night), ("deep", "Profundo", Color(0x7a63e8))]
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(Calendar.current.isDateInToday(Store.key.date(from: day.id) ?? .distantPast) ? "Anoche" : "Noche del \(dayName(day.id))").font(.title2.bold())
            Text(hm(day.asleep)).font(.system(size: 46, weight: .bold, design: .rounded)).foregroundColor(.night)
            if let s = day.sleepStart, let e = day.sleepEnd {
                Hypnogram(day: day).frame(height: 104)
                    .accessibilityElement().accessibilityLabel("Fases del sueño")
                HStack {
                    Text(s.formatted(date: .omitted, time: .shortened)); Spacer(); Text(e.formatted(date: .omitted, time: .shortened))
                }.font(.footnote).foregroundColor(.soft)
            }
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
                ForEach(Self.kinds, id: \.0) { k in
                    HStack(spacing: 8) {
                        Circle().fill(k.2).frame(width: 9, height: 9)
                        Text(k.1).foregroundColor(.soft); Spacer(minLength: 4); Text(hm(day.seconds(k.0))).monospacedDigit()
                    }.font(.subheadline)
                }
            }
            Figures(items: [
                ("Recuperación", day.recharge.map { "\($0) de 6" } ?? "–"), ("VFC", num(day.hrv) + " ms"),
                ("Pulso de noche", num(day.nightHR) + " ppm"), ("Respiración", num(day.breaths, 1) + " /min"),
                ("Sistema nervioso", num(day.ans, 1)), ("Temperatura", num(day.skinTemp, 1) + " °C")])
        }
    }
}

struct Hypnogram: View {
    let day: Day
    var body: some View {
        Canvas { c, size in
            guard let p = day.phases, let s = day.sleepStart, let e = day.sleepEnd, e > s else { return }
            let total = e.timeIntervalSince(s), row = size.height / 4
            for i in p.indices {
                guard let y = Night.kinds.firstIndex(where: { $0.0 == p[i].kind }) else { continue }
                let a = Double(p[i].at) / total, b = min(1, (i + 1 < p.count ? Double(p[i + 1].at) : total) / total)
                guard b > a else { continue }
                let r = CGRect(x: a * size.width, y: Double(y) * row + 3, width: max(2, (b - a) * size.width - 1), height: row - 6)
                c.fill(Path(roundedRect: r, cornerRadius: 4), with: .color(Night.kinds[y].2))
            }
        }
    }
}

struct Today: View {
    let day: Day
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(dayName(day.id)).font(.title2.bold())
            Text((day.steps.map { num(Double($0)) } ?? "–") + " pasos").font(.system(size: 34, weight: .bold, design: .rounded)).foregroundColor(.sun)
            Figures(items: [
                ("Distancia", num(day.meters.map { $0 / 1000 }, 1) + " km"), ("Calorías activas", day.kcalActive.map { "\($0)" } ?? "–"),
                ("Pulso más bajo", day.hrMin.map { "\($0) ppm" } ?? "–"), ("Pulso más alto", day.hrMax.map { "\($0) ppm" } ?? "–")])
        }
    }
}

struct Figures: View {
    let items: [(String, String)]
    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 16) {
            ForEach(items, id: \.0) { i in
                VStack(alignment: .leading, spacing: 2) {
                    Text(i.0).font(.subheadline).foregroundColor(.soft)
                    Text(i.1.hasPrefix("–") ? "Sin dato" : i.1).font(.title3.weight(.semibold)).foregroundColor(i.1.hasPrefix("–") ? .soft : .ink)
                }
            }
        }.padding(18).background(Color.panel, in: RoundedRectangle(cornerRadius: 22))
    }
}

struct DayView: View {
    let day: Day
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                if day.sleepStart != nil { Night(day: day) }
                Today(day: day)
                if let l = day.hrLine, l.contains(where: { $0 > 0 }) { HeartDay(line: l) }
            }.padding(20)
        }.background(Color.ground.ignoresSafeArea()).navigationBarTitleDisplayMode(.inline)
    }
}
