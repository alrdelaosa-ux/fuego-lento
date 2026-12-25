import { Band, read } from './polar.js';
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`);
const nf = (v, d = 0) => v == null ? null : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
const hm = s => s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`;
const key = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const clock = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
function name(id) {
  const y = new Date(); y.setDate(y.getDate() - 1);
  return id === key() ? 'Hoy' : id === key(y) ? 'Ayer' : new Date(id + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
}
const KINDS = [['awake', 'Despierto'], ['rem', 'REM'], ['light', 'Ligero'], ['deep', 'Profundo']];

/* Todo vive en este navegador; nada se envía a ningún sitio. */
const db = await new Promise((ok, no) => {
  const r = indexedDB.open('horizonte', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'path' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}).catch(() => null);
const store = (mode, f) => new Promise((ok, no) => { const t = db.transaction('files', mode), r = f(t.objectStore('files')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || Error('No queda espacio para guardar.')); });

let files = [], days = {}, sessions = [], open = null, status = null, busy = false, detail = [];
function rebuild() {
  days = {}; const s = new Map();
  for (const f of files) {
    let r; try { r = read(f.path, f.bytes); } catch { continue; }   // el archivo original sigue guardado
    if (r?.session?.t) s.set(r.session.id, r.session);
    if (r?.day) { const d = days[r.day] ||= { id: r.day }; for (const k in r.set) if (r.set[k] != null) d[k] = k === 'hrMin' ? Math.min(d[k] ?? 999, r.set[k]) : k === 'hrMax' ? Math.max(d[k] ?? 0, r.set[k]) : r.set[k]; }
  }
  sessions = [...s.values()].sort((a, b) => b.t - a.t);
}
// La pulsera reutiliza los nombres de AUTOS: se archivan por el día que contienen para no pisar días viejos.
function slot(path, bytes) { if (!path.includes('/AUTOS/')) return path; try { const d = read(path, bytes)?.day; return d ? `/${d}${path}` : path; } catch { return path; } }

async function connect() {
  if (busy) return; busy = true; detail = []; say('Elige tu pulsera en la lista');
  const band = new Band(); let lock;
  try {
    const device = await Band.pick();
    say('Conectando. Si el iPhone pide enlazar, acepta.');
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ }
    await band.open(device);
    say('Preparando la pulsera');
    try { await band.begin(); } catch (e) { if (!e.code) throw e; detail.push('Inicio: ' + e.message); }
    const r = await band.pull({
      known: new Map(files.map(f => [f.path, f.size])), today: key().replaceAll('-', ''), progress: say,
      save: async (path, size, bytes) => {
        const p = slot(path, bytes), old = files.find(f => f.path === p);
        if (old && old.bytes.length > bytes.length) return;       // nunca cambia una copia por otra más pobre
        const f = { path: p, size, bytes, at: Date.now() };
        await store('readwrite', o => o.put(f)); files = files.filter(x => x.path !== p); files.push(f);
      }
    });
    try { await band.end(); } catch { /* ya está todo guardado */ }
    detail.push(...r.failed);
    if (r.failed.length) status = { bad: 1, t: `Guardado, pero ${r.failed.length} ${r.failed.length === 1 ? 'archivo ha fallado' : 'archivos han fallado'}.` };
    else { localStorage.last = Date.now(); if (band.battery != null) localStorage.bat = band.battery; status = { t: r.files ? 'Todo guardado en este iPhone' : 'Ya lo tenías todo guardado' }; }
  } catch (e) {
    status = e.name === 'NotFoundError' ? { t: 'No has elegido ninguna pulsera' } : { bad: 1, t: e.message || String(e) };
    if (e.name !== 'NotFoundError') detail.push(`${e.name}: ${e.message}`);
  } finally { band.close(); lock?.release?.(); busy = false; rebuild(); draw(); }
}
function say(t) { status = { t, busy: 1 }; const e = $('#st'); if (e) { e.textContent = t; $('.band').classList.add('busy'); $('#go')?.setAttribute('disabled', ''); } }

const figure = (l, v, u = '') => `<div><dt>${l}</dt><dd${v == null ? ' class="none"' : ''}>${v == null ? 'Sin dato' : v + u}</dd></div>`;
function night(d) {
  const total = (d.b - d.a) / 1000, asleep = d.rem + d.light + d.deep;
  const bars = d.phases.map(([at, k], i) => { const y = KINDS.findIndex(x => x[0] === k), e = Math.min(d.phases[i + 1]?.[0] ?? total, total); return y < 0 || e <= at ? '' : `<rect class="${k}" x="${at / total * 1000}" y="${y * 25 + 3}" width="${Math.max(3, (e - at) / total * 1000 - 1.5)}" height="19" rx="3"/>`; }).join('');
  return `<section class="night"><h2>${d.id === key() ? 'Anoche' : `Noche del ${name(d.id)}`}</h2><p class="big">${hm(asleep || total)}</p>
    ${bars ? `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Fases del sueño a lo largo de la noche">${bars}</svg>` : ''}
    <p class="ends"><span>${clock(d.a)}</span><span>${clock(d.b)}</span></p>
    <ul class="key">${KINDS.map(([k, l]) => `<li class="${k}"><span>${l}</span><b>${hm(d[k])}</b></li>`).join('')}</ul></section>`;
}
const recovery = d => d.recharge || d.hrv || d.nightHR || d.temp ? `<section><h2>Recuperación</h2><dl>${figure('Recarga nocturna', d.recharge, ' de 6')}${figure('Variabilidad del pulso', nf(d.hrv), ' ms')}${figure('Pulso de noche', nf(d.nightHR), ' ppm')}${figure('Respiración', nf(d.breaths, 1), ' /min')}${figure('Sistema nervioso', nf(d.ans, 1))}${figure('Temperatura de la piel', nf(d.temp, 1), ' °C')}</dl></section>` : '';
const activity = d => `<section class="move"><h2>${name(d.id)}</h2><p class="big">${nf(d.steps) ?? '–'} <small>pasos</small></p><dl>${figure('Distancia', d.meters ? nf(d.meters / 1000, 1) : null, ' km')}${figure('Tiempo activo', d.activeSecs ? hm(d.activeSecs) : null)}${figure('Calorías activas', nf(d.kcalActive))}${figure('Pulso', d.hrMax ? `${d.hrMin} a ${d.hrMax}` : null)}</dl></section>`;

function draw() {
  const list = Object.values(days).sort((a, b) => b.id.localeCompare(a.id)), can = !!navigator.bluetooth, last = +localStorage.last;
  if (open && days[open]) { const d = days[open]; $('main').innerHTML = `<button class="back" id="back">Volver</button>${d.a ? night(d) : ''}${recovery(d)}${activity(d)}`; $('#back').onclick = () => { open = null; draw(); }; scrollTo(0, 0); return; }
  const n = list.find(d => d.a), r = list.find(d => d.recharge || d.hrv);
  $('main').innerHTML = `<h1>Horizonte</h1>
  <section class="band ${status?.bad ? 'bad' : ''}"><p id="st" role="status">${esc(status?.t || (last ? 'Actualizado ' + new Date(last).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : can ? 'Ten la pulsera puesta y cerca' : 'Este navegador no tiene Bluetooth'))}</p>
    ${localStorage.bat && last ? `<p class="soft">Batería de la pulsera: ${esc(localStorage.bat)} %</p>` : ''}
    ${can ? `<button id="go">${list.length ? 'Actualizar' : 'Conectar pulsera'}</button>` : `<p class="soft">Instala Bluefy, gratis en la App Store, y abre esta misma dirección desde él.</p><a class="btn" href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055">Ver Bluefy</a><button class="line" id="copy">Copiar esta dirección</button>`}
    ${detail.length ? `<details><summary>Detalle del fallo</summary><pre>${esc(detail.join('\n'))}</pre></details>` : ''}</section>
  ${!list.length && can ? `<section><h2>Antes de conectar</h2><ol><li>Cierra Polar Flow del todo.</li><li>Pulsa el botón y elige tu Polar.</li><li>Deja esta pantalla abierta hasta que termine.</li></ol><p class="soft">Solo se leen datos. La pulsera no se reinicia ni se borra, y todo se queda en este iPhone.</p></section>` : ''}
  ${n ? night(n) : ''}${r ? recovery(r) : ''}${list[0] ? activity(list[0]) : ''}
  ${sessions.length ? `<section><h2>Entrenos</h2><ul class="rows">${sessions.slice(0, 20).map(s => `<li><span>${new Date(s.t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}<small>${[hm(s.secs), s.meters && nf(s.meters / 1000, 1) + ' km', s.kcal && s.kcal + ' kcal', s.load && 'carga ' + nf(s.load)].filter(Boolean).join(' · ')}</small></span>${s.hr ? `<b class="hr">${s.hr} ppm</b>` : ''}</li>`).join('')}</ul></section>` : ''}
  ${list.length ? `<section><h2>Días guardados</h2><ul class="rows">${list.map(d => `<li><button data-d="${d.id}"><span>${name(d.id)}</span>${d.a ? `<b class="sl">${hm(d.rem + d.light + d.deep)}</b>` : ''}<b class="sp">${nf(d.steps) ?? '–'}</b></button></li>`).join('')}</ul></section>` : ''}
  <section class="end">${files.length ? '<button class="line" id="out">Guardar copia</button>' : ''}<label class="line">Recuperar copia<input type="file" id="in" accept=".json,application/json"></label>
  <p class="soft">Los datos viven en este navegador. Guarda una copia de vez en cuando: si borras Bluefy, se pierden.</p><p class="soft">Protocolo del Polar BLE SDK, © Polar Electro Oy. Horizonte no es una app de Polar.</p></section>`;
  $('#go') && ($('#go').onclick = connect);
  $('#copy') && ($('#copy').onclick = async e => { try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Copiada'; } catch { e.target.textContent = location.href; } });
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { open = b.dataset.d; draw(); });
  $('#out') && ($('#out').onclick = backup); $('#in').onchange = restore;
}

const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
async function backup() {
  const data = JSON.stringify({ horizonte: 1, dias: Object.values(days), entrenos: sessions, archivos: files.map(f => ({ path: f.path, size: f.size, at: f.at, b64: b64(f.bytes) })) });
  const f = new File([data], `horizonte-${key()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function restore(e) {
  try {
    const j = JSON.parse(await e.target.files[0].text()); if (j.horizonte !== 1 || !Array.isArray(j.archivos)) throw 0;
    const add = j.archivos.map(f => ({ path: String(f.path), size: +f.size, at: +f.at, bytes: Uint8Array.from(atob(f.b64), c => c.charCodeAt()) }));
    const now = new Map(files.map(f => [f.path, f])), fresh = add.filter(f => !(now.get(f.path)?.bytes.length >= f.bytes.length));
    await store('readwrite', o => { let r; for (const f of fresh) r = o.put(f); return r || o.count(); });
    for (const f of fresh) now.set(f.path, f); files = [...now.values()]; status = { t: 'Copia recuperada' };
  } catch { status = { bad: 1, t: 'Ese archivo no es una copia de Horizonte.' }; }
  rebuild(); draw();
}

if (db) { files = await store('readonly', o => o.getAll()); navigator.storage?.persist?.(); }
else status = { bad: 1, t: 'Este navegador no deja guardar datos. Sal del modo privado.' };
rebuild(); draw();
