import SwiftUI
import Charts

/// La firma de la app: 14 días como un paisaje. Movimiento sobre el horizonte, sueño debajo.
struct Horizon: View {
    @EnvironmentObject var store: Store
    var body: some View {
        let cal = Calendar.current
        let dates = (0..<14).reversed().map { cal.date(byAdding: .day, value: -$0, to: Date())! }
        let days = dates.map { store.days[Store.key.string(from: $0)] }
        let train = dates.map { d in store.sessions.values.filter { cal.isDate($0.start, inSameDayAs: d) }.reduce(0) { $0 + $1.seconds } }
        let top = max(10000, days.compactMap { $0?.steps }.max() ?? 0)
        VStack(alignment: .leading, spacing: 10) {
            Canvas { c, size in
                let mid = size.height * 0.56, w = size.width / 14
                c.fill(Path(CGRect(x: 0, y: 0, width: size.width, height: mid)),
                       with: .linearGradient(Gradient(colors: [Color(0x173a42), Color(0x5a4a4c)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: mid)))
                c.fill(Path(CGRect(x: 0, y: mid, width: size.width, height: size.height - mid)), with: .color(Color(0x0f2b33)))
                for i in 0..<14 {
                    let x = Double(i) * w + 3, bw = w - 6
                    if let s = days[i]?.steps, s > 0 {
                        let h = max(4, Double(s) / Double(top) * (mid - 18))
                        c.fill(Path(roundedRect: CGRect(x: x, y: mid - h, width: bw, height: h), cornerRadius: 4), with: .color(train[i] > 0 ? .coral : .sun))
                    }
                    if let a = days[i]?.asleep, a > 0 {
                        let h = min(1, Double(a) / 36000) * (size.height - mid - 10)
                        c.fill(Path(roundedRect: CGRect(x: x, y: mid + 3, width: bw, height: h), cornerRadius: 4), with: .color(.night))
                    }
                }
                c.fill(Path(CGRect(x: 0, y: mid - 0.75, width: size.width, height: 1.5)), with: .color(.ink))
            }
            .frame(height: 200).clipShape(RoundedRectangle(cornerRadius: 22))
            .accessibilityElement().accessibilityLabel("Últimos 14 días: pasos arriba y sueño abajo")
            HStack(spacing: 14) {
                Key(color: .sun, text: "Pasos"); Key(color: .coral, text: "Día con entreno"); Key(color: .night, text: "Sueño")
                Spacer(minLength: 0)
            }
        }
    }
}

struct Key: View {
    let color: Color, text: String
    var body: some View { HStack(spacing: 6) { Circle().fill(color).frame(width: 8, height: 8); Text(text).font(.footnote).foregroundColor(.soft) } }
}

struct Trend: View {
    let title: String, days: [Day], color: Color, bars: Bool, unit: String
    let value: (Day) -> Double?
    var body: some View {
        let points = days.prefix(14).compactMap { d -> (Date, Double)? in
            guard let v = value(d), let t = Store.key.date(from: d.id) else { return nil }
            return (t, v)
        }
        if points.count > 1 {
            let mean = points.reduce(0) { $0 + $1.1 } / Double(points.count)
            VStack(alignment: .leading, spacing: 10) {
                Text(title).font(.title3.bold())
                Text("Media de \(num(mean, bars ? 1 : 0)) \(unit)").foregroundColor(.soft)
                Chart {
                    ForEach(points, id: \.0) { p in
                        if bars {
                            BarMark(x: .value("Día", p.0, unit: .day), y: .value(title, p.1), width: .ratio(0.62)).foregroundStyle(color).cornerRadius(4)
                        } else {
                            LineMark(x: .value("Día", p.0, unit: .day), y: .value(title, p.1)).foregroundStyle(color).lineStyle(StrokeStyle(lineWidth: 2.5, lineJoin: .round))
                            PointMark(x: .value("Día", p.0, unit: .day), y: .value(title, p.1)).foregroundStyle(color).symbolSize(26)
                        }
                    }
                }
                .chartYScale(domain: .automatic(includesZero: bars))
                .chartXAxis { AxisMarks(values: .stride(by: .day, count: 4)) { _ in AxisValueLabel(format: .dateTime.day().month(.abbreviated).locale(es)).foregroundStyle(Color.soft) } }
                .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) { _ in AxisGridLine().foregroundStyle(Color(0x24474e)); AxisValueLabel().foregroundStyle(Color.soft) } }
                .frame(height: 150)
            }
        }
    }
}

struct HeartDay: View {
    let line: [Int]
    var body: some View {
        // Los huecos sin dato cortan la línea en vez de inventar un tramo.
        var group = 0
        let points: [(Int, Int, Int)] = line.enumerated().compactMap { i, v in
            if v == 0 { group += 1; return nil }
            return (i, v, group)
        }
        return VStack(alignment: .leading, spacing: 10) {
            Text("Pulso del día").font(.title3.bold())
            Chart(points, id: \.0) { p in
                LineMark(x: .value("Hora", Double(p.0) / 6), y: .value("ppm", p.1), series: .value("Tramo", p.2))
                    .foregroundStyle(Color.coral).lineStyle(StrokeStyle(lineWidth: 2, lineJoin: .round))
            }
            .chartXScale(domain: 0...24).chartYScale(domain: .automatic(includesZero: false))
            .chartXAxis { AxisMarks(values: [0, 6, 12, 18, 24]) { v in AxisValueLabel { Text("\(v.as(Int.self) ?? 0) h").foregroundColor(.soft) } } }
            .chartYAxis { AxisMarks(values: .automatic(desiredCount: 4)) { _ in AxisGridLine().foregroundStyle(Color(0x24474e)); AxisValueLabel().foregroundStyle(Color.soft) } }
            .frame(height: 160)
        }
    }
}
