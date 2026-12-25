// Lectura de una Polar Loop / 360 por Web Bluetooth. Protocolo según el Polar BLE SDK (© Polar Electro Oy).
// Solo pide archivos (GET): nunca escribe, borra ni reinicia nada en la pulsera.
const FTP = '0000feee-0000-1000-8000-00805f9b34fb', BAT = '0000180f-0000-1000-8000-00805f9b34fb';
const C = n => `fb005c5${n}-02e7-f387-1cad-8acd2d8df0c8`;

/* ---------- protobuf ---------- */
export function pb(bytes) {
  const out = {}, dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 0;
  const varint = () => {
    let v = 0n, s = 0n, b;
    do { if (i >= bytes.length || s > 63n) throw Error('Archivo incompleto'); b = bytes[i++]; v |= BigInt(b & 127) << s; s += 7n; } while (b & 128);
    return Number(BigInt.asIntN(64, v));
  };
  while (i < bytes.length) {
    const t = varint(), n = Math.floor(t / 8); let v;
    switch (t & 7) {
      case 0: v = varint(); break;
      case 1: v = dv.getFloat64(i, true); i += 8; break;
      case 2: { const l = varint(); if (l < 0 || i + l > bytes.length) throw Error('Archivo incompleto'); v = bytes.subarray(i, i += l); break; }
      case 5: v = dv.getFloat32(i, true); i += 4; break;
      default: throw Error('Formato desconocido');
    }
    (out[n] ||= []).push(v);
  }
  return out;
}
const one = (m, n) => m?.[n]?.at(-1), sub = (m, n) => { const v = one(m, n); return v ? pb(v) : undefined; };
const text = b => b ? new TextDecoder().decode(b) : '';
const numbers = (m, n) => (m[n] || []).flatMap(v => {      // repetidos, empaquetados o no
  if (typeof v === 'number') return [v];
  const r = []; let x = 0, s = 1;
  for (const b of v) { x += (b & 127) * s; if (b & 128) s *= 128; else { r.push(x); x = 0; s = 1; } }
  return r;
});
const secs = d => d ? (one(d, 1) || 0) * 3600 + (one(d, 2) || 0) * 60 + (one(d, 3) || 0) : 0;
function when(m) {
  const d = sub(m, 1), t = sub(m, 2); if (!d) return null;
  const a = [one(d, 1), one(d, 2) - 1, one(d, 3), one(t, 1) || 0, one(t, 2) || 0, one(t, 3) || 0], z = one(m, 4);
  return z == null ? new Date(...a).getTime() : Date.UTC(...a) - z * 60000;
}

/* ---------- interpretación de cada archivo ---------- */
const STATE = { '-2': 'awake', '-3': 'rem', '-5': 'light', '-6': 'deep' };
export function read(path, bytes) {
  const day = path.match(/^\/U\/0\/(\d{4})(\d\d)(\d\d)\//), id = day && `${day[1]}-${day[2]}-${day[3]}`;
  if (path.endsWith('/SLEEP/SLEEPRES.BPB')) {
    const m = pb(bytes), a = when(sub(m, 1)), b = when(sub(m, 2));
    if (!a || !b || b <= a) return null;
    const total = Math.round((b - a) / 1000), p = (m[5] || []).map(x => { const q = pb(x); return [one(q, 1) || 0, STATE[one(q, 2)] || 'unknown']; });
    const sum = { awake: 0, rem: 0, light: 0, deep: 0, unknown: 0 };
    p.forEach(([at, k], i) => sum[k] += Math.max(0, Math.min(p[i + 1]?.[0] ?? total, total) - at));
    return { day: id, set: { a, b, phases: p, ...sum, goal: one(m, 4) } };
  }
  if (path.endsWith('/NR/NR.BPB')) {
    const m = pb(bytes), pos = (n, f) => one(m, n) > 0 ? f(one(m, n)) : undefined;
    return { day: id, set: { recharge: pos(4, x => x), ans: one(m, 3), nightHR: pos(8, x => 60000 / x), hrv: pos(9, x => x), breaths: pos(10, x => 60000 / x), hrvBase: pos(13, x => x) } };
  }
  if (path.endsWith('/NSTRCONT.BPB')) {
    const m = pb(bytes), d = one(m, 3);
    return { day: id, set: { temp: one(m, 2), tempDelta: d > -100 ? d : undefined } };
  }
  if (path.endsWith('/DSUM/DSUM.BPB')) {
    const m = pb(bytes), c = sub(m, 7);
    return { day: id, set: { steps: one(m, 2) || 0, kcalActive: one(m, 3) || 0, kcalTraining: one(m, 4) || 0, kcalBase: one(m, 5) || 0, meters: one(m, 8) || 0,
      activeSecs: [4, 5, 6, 7, 8].reduce((s, n) => s + secs(sub(c, n)), 0) } };
  }
  if (/\/AUTOS\/AUTOS\d{3}\.BPB$/.test(path)) {
    const m = pb(bytes), d = sub(m, 1); if (!d) return null;
    const v = (m[2] || []).flatMap(x => numbers(pb(x), 3)).filter(x => x > 0);
    if (!v.length) return null;
    const p = n => String(n).padStart(2, '0');
    return { day: `${one(d, 1)}-${p(one(d, 2))}-${p(one(d, 3))}`, set: { hrMin: v.reduce((a, b) => Math.min(a, b)), hrMax: v.reduce((a, b) => Math.max(a, b)) } };
  }
  if (path.endsWith('/TSESS.BPB')) {
    const m = pb(bytes), h = sub(m, 8);
    return { session: { id: path, t: when(sub(m, 1)), secs: secs(sub(m, 5)), meters: one(m, 6) || 0, kcal: one(m, 7) || 0, hr: one(h, 1) || 0, hrMax: one(h, 2) || 0,
      sport: one(sub(m, 18), 1), load: one(sub(m, 23), 2) } };
  }
  return null;
}

/* ---------- conexión ---------- */
export class FileError extends Error { constructor(code) { super(`La pulsera responde con el error ${code}`); this.code = code; } }

export class Band {
  queue = []; wake = null; down = false;

  static async pick() {
    return navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'Polar' }], optionalServices: [FTP, BAT] });
  }
  async open(device) {
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onDown = () => { this.down = true; this.wake?.(); });
    const g = await limit(device.gatt.connect(), 30000, 'La pulsera no responde. Acércala y prueba otra vez.');
    const s = await limit(g.getPrimaryService(FTP), 20000, 'Esta pulsera no ofrece sus archivos.');
    this.mtu = await s.getCharacteristic(C(1)); this.d2h = await s.getCharacteristic(C(2)); this.h2d = await s.getCharacteristic(C(3));
    this.mtu.addEventListener('characteristicvaluechanged', e => {
      const v = e.target.value; this.queue.push(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))); this.wake?.();
    });
    await limit(this.mtu.startNotifications(), 45000, 'El iPhone no ha podido enlazar con la pulsera.');
    await this.d2h.startNotifications();
    try { this.battery = (await (await (await g.getPrimaryService(BAT)).getCharacteristic('00002a19-0000-1000-8000-00805f9b34fb')).readValue()).getUint8(0); } catch { /* sin dato de batería */ }
  }
  close() { this.device?.removeEventListener('gattserverdisconnected', this.onDown); try { this.device?.gatt.disconnect(); } catch { /* ya cerrada */ } }

  // Tramas de 20 bytes: caben en cualquier conexión Bluetooth.
  async send(ch, body) {
    let seq = 0, i = 0, next = 0;
    do {
      const part = body.subarray(i, i + 19); i += 19;
      const f = new Uint8Array(part.length + 1); f[0] = (i < body.length ? 6 : 2) | next | (seq << 4); f.set(part, 1);
      await limit(ch.writeValueWithResponse ? ch.writeValueWithResponse(f) : ch.writeValue(f), 20000, 'La pulsera ha dejado de responder.');
      seq = (seq + 1) & 15; next = 1;
    } while (i < body.length);
  }
  async frame() {
    const end = Date.now() + 30000;
    while (!this.queue.length) {
      if (this.down) throw Error('Se ha cortado la conexión con la pulsera.');
      const left = end - Date.now(); if (left <= 0) throw Error('La pulsera ha dejado de responder.');
      await new Promise(r => { const t = setTimeout(r, left); this.wake = () => { clearTimeout(t); r(); }; }); this.wake = null;
    }
    return this.queue.shift();
  }
  async exchange(body) {
    this.queue.length = 0;
    await this.send(this.mtu, body);
    const parts = []; let size = 0, seq = 0, lost = false;
    for (;;) {
      const f = await this.frame(), status = (f[0] & 6) >> 1;
      if (f[0] >> 4 !== seq) lost = true;
      seq = (seq + 1) & 15;
      if (status === 0) { const code = f[1] | f[2] << 8; if (lost || code) throw new FileError(lost ? 303 : code); break; }
      parts.push(f.subarray(1)); size += f.length - 1;
      if (status === 1) { if (lost) throw new FileError(303); break; }
    }
    const all = new Uint8Array(size); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return all;
  }
  async get(path) {
    const p = new TextEncoder().encode(path), op = new Uint8Array(4 + p.length);
    op.set([8, 0, 18, p.length]); op.set(p, 4);
    const body = new Uint8Array(2 + op.length); body.set([op.length & 255, op.length >> 8]); body.set(op, 2);
    for (let n = 0; ; n++) try { return await this.exchange(body); } catch (e) { if (e.code !== 303 || n === 2) throw e; }
  }
  async list(path) { return (pb(await this.get(path))[1] || []).map(e => { const m = pb(e); return { name: text(one(m, 1)), size: one(m, 2) || 0 }; }); }

  // Mismo aviso de inicio y fin que el kit oficial: hace que la pulsera vuelque los datos recientes a archivos.
  async begin() { await this.exchange(new Uint8Array([13, 128])); await this.send(this.h2d, new Uint8Array([8])); await this.send(this.h2d, new Uint8Array([0])); }
  async end() { await this.send(this.h2d, new Uint8Array([1, 8, 1])); await this.send(this.h2d, new Uint8Array([9])); }

  /** Recorre los archivos de datos y entrega los nuevos o cambiados. */
  async pull({ known, save, progress, today }) {
    const root = await this.list('/U/0/'), dirs = root.map(e => e.name).filter(n => /^\d{8}\/$/.test(n)).sort().reverse(), files = [], failed = [];
    const walk = async (dir, depth) => {
      let list; try { list = await this.list(dir); } catch (e) { if (!e.code) throw e; failed.push(`${dir}: ${e.message}`); return; }
      for (const e of list) {
        if (e.name.endsWith('/')) { if (depth < 5) await walk(dir + e.name, depth + 1); }
        else if (/\.(BPB|GZB)$/.test(e.name)) files.push({ path: dir + e.name, size: e.size, live: dir.includes('/AUTOS/') || dir.includes(today) });
      }
    };
    if (root.some(e => e.name === 'AUTOS/')) dirs.push('AUTOS/');
    for (const [i, d] of dirs.entries()) { progress(`Buscando datos, ${i + 1} de ${dirs.length}`); await walk('/U/0/' + d, 0); }
    const todo = files.filter(f => f.live || known.get(f.path) !== f.size);
    let done = 0;
    for (const f of todo) {
      progress(`Guardando ${++done} de ${todo.length}`);
      let bytes; try { bytes = await this.get(f.path); } catch (e) { if (!e.code) throw e; failed.push(`${f.path}: ${e.message}`); continue; }
      await save(f.path, f.size, bytes);
    }
    return { days: dirs.filter(d => d !== 'AUTOS/').length, files: done, failed };
  }
}
function limit(p, ms, msg) { let t; return Promise.race([p, new Promise((_, no) => t = setTimeout(() => no(Error(msg)), ms))]).finally(() => clearTimeout(t)); }
