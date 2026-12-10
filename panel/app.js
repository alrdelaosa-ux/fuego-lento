/* Mi panel · PWA local. Sin servidor, sin cuentas, sin claves.
   Datos en localStorage de este navegador. Lee (sin tocar) los datos de Fuego lento si está en el mismo sitio. */
(() => {
"use strict";
const VERSION = "1.1.0";
const KEY = "panel:v1";
const FL_KEY = "fuegolento:v1";

// ---------- Utilidades ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => iso(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { const x = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(x) ? x : 0; };
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const eur = (n, d = 0) => (Number(n) || 0).toLocaleString("es-ES", {minimumFractionDigits: d, maximumFractionDigits: d}) + " €";
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const icon = (id, cls = "") => `<svg class="${cls}"><use href="#${id}"/></svg>`;
const fmtShort = s => { const d = new Date(s + "T12:00:00"); return d.toLocaleDateString("es-ES", {day: "numeric", month: "short"}); };
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

const IN_CLAUDE = !!(window.claude && typeof window.claude.use === "function");
const FL_URL = IN_CLAUDE ? "https://alrdelaosa-ux.github.io/fuego-lento/" : "../";
// Confirmación dentro de la página (Claude no permite confirm()).
function ask(msg, ok = "Sí") {
  return new Promise(res => {
    const d = $("askDlg"); $("askMsg").textContent = msg; $("askOk").textContent = ok; d.returnValue = "";
    d.addEventListener("close", () => res(d.returnValue === "ok"), {once: true}); d.showModal();
  });
}
function toast(msg) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2600);
}
// Enlaces: http(s), rutas relativas y esquemas de apps (obsidian://, spotify:…). Nunca javascript:/data:.
function safeUrl(u) {
  u = String(u || "").trim();
  if (!u || /^\s*(javascript|data|vbscript|file):/i.test(u)) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || /^(\.{0,2}\/|#)/.test(u)) return u;
  if (/^[^\s/]+\.[^\s]{2,}/.test(u)) return "https://" + u;
  return "";
}
const isWeb = u => /^https?:/i.test(u);

// ---------- Catálogos ----------
const COLORS = ["#FF7A6B", "#F2A93B", "#E3992B", "#34D399", "#38BDF8", "#6366F1", "#A78BFA", "#EC4899", "#F43F5E", "#94A3B8"];

const DEFAULT_APPS = [
  {name: "Fuego lento", url: FL_URL, emoji: "🔥", color: "#E3992B", cat: "Mis apps", dev: "ambos"},
  {name: "Claude", url: "https://claude.ai", emoji: "✳️", color: "#D97757", cat: "Trabajo", dev: "ambos"},
  {name: "Gmail", url: "https://mail.google.com", emoji: "✉️", color: "#F43F5E", cat: "Trabajo", dev: "ambos"},
  {name: "Calendario", url: "https://calendar.google.com", emoji: "📅", color: "#38BDF8", cat: "Trabajo", dev: "ambos"},
  {name: "GitHub", url: "https://github.com", emoji: "🐙", color: "#6366F1", cat: "Trabajo", dev: "pc"},
  {name: "Obsidian", url: "obsidian://open", emoji: "💎", color: "#A78BFA", cat: "Trabajo", dev: "ambos"},
  {name: "WhatsApp", url: "https://web.whatsapp.com", emoji: "💬", color: "#34D399", cat: "Social", dev: "pc"},
  {name: "YouTube", url: "https://www.youtube.com", emoji: "▶️", color: "#F43F5E", cat: "Ocio", dev: "ambos"},
  {name: "Spotify", url: "https://open.spotify.com", emoji: "🎧", color: "#34D399", cat: "Ocio", dev: "ambos"},
];

// Recomendaciones: todas con versión gratuita. dev: dónde existen.
const RECO = [
  {cat: "Seguridad (lo primero)", d: "Lo que más te protege con menos esfuerzo: contraseñas distintas en todo y doble factor.", items: [
    {n: "Bitwarden", e: "🔐", c: "#3B82F6", url: "https://bitwarden.com", dev: ["pc", "movil"], d: "Gestor de contraseñas gratis y de código abierto. Se sincroniza entre ordenador y móvil."},
    {n: "Proton Pass", e: "🛡️", c: "#8B5CF6", url: "https://proton.me/pass", dev: ["pc", "movil"], d: "Alternativa a Bitwarden con alias de correo para no dar tu email real."},
    {n: "Ente Auth", e: "🔢", c: "#22C55E", url: "https://ente.io/auth", dev: ["pc", "movil"], d: "Códigos de doble factor con copia cifrada: si pierdes el móvil, no pierdes las cuentas."},
  ]},
  {cat: "Del ordenador al móvil y al revés", d: "Pasa fotos, archivos y enlaces sin cables ni mandártelos por WhatsApp.", items: [
    {n: "LocalSend", e: "📡", c: "#14B8A6", url: "https://localsend.org", dev: ["pc", "movil"], d: "Envía archivos entre cualquier ordenador y móvil de tu wifi. Gratis y sin cuenta."},
    {n: "Enlace Móvil", e: "🔗", c: "#0EA5E9", url: "https://www.microsoft.com/windows/sync-across-your-devices", dev: ["pc", "movil"], d: "Windows: mensajes, llamadas y fotos del móvil en el ordenador."},
    {n: "KDE Connect", e: "🪄", c: "#6366F1", url: "https://kdeconnect.kde.org", dev: ["pc", "movil"], d: "Portapapeles compartido, notificaciones y control remoto entre móvil y PC."},
  ]},
  {cat: "Organízate", d: "Para que lo que tienes en la cabeza viva en un sitio fiable.", items: [
    {n: "Todoist", e: "✅", c: "#EF4444", url: "https://todoist.com", dev: ["pc", "movil"], d: "Tareas con lenguaje natural («pagar luz cada día 5») y widget en el móvil."},
    {n: "TickTick", e: "⏱️", c: "#3B82F6", url: "https://ticktick.com", dev: ["pc", "movil"], d: "Tareas, calendario, hábitos y pomodoro en una sola app."},
    {n: "Obsidian", e: "💎", c: "#A78BFA", url: "https://obsidian.md", dev: ["pc", "movil"], d: "Notas en archivos tuyos. Fuego lento ya puede volcar tu cartera en tu bóveda."},
    {n: "Notion", e: "📓", c: "#94A3B8", url: "https://www.notion.so", dev: ["pc", "movil"], d: "Páginas y bases de datos para proyectos, listas y planificación."},
  ]},
  {cat: "Superpoderes para el ordenador", d: "Pequeñas utilidades que ahorran tiempo cada día.", items: [
    {n: "PowerToys", e: "🧰", c: "#F59E0B", url: "https://learn.microsoft.com/windows/powertoys/", dev: ["pc"], d: "Windows: lanzador con Alt+Espacio, organizar ventanas, selector de color y más."},
    {n: "Everything", e: "🔎", c: "#F97316", url: "https://www.voidtools.com", dev: ["pc"], d: "Windows: encuentra cualquier archivo al instante mientras escribes."},
    {n: "ShareX", e: "📸", c: "#10B981", url: "https://getsharex.com", dev: ["pc"], d: "Windows: capturas, grabaciones de pantalla y anotaciones con atajos."},
    {n: "Raycast", e: "🚀", c: "#F43F5E", url: "https://www.raycast.com", dev: ["pc"], d: "Mac: lanzador potentísimo con portapapeles, ventanas y atajos."},
  ]},
  {cat: "Concentración y bienestar", d: "Menos pantalla sin sentido, más foco.", items: [
    {n: "Forest", e: "🌳", c: "#22C55E", url: "https://www.forestapp.cc", dev: ["movil"], d: "Planta un árbol que se muere si coges el móvil mientras te concentras."},
    {n: "Loop Habit Tracker", e: "🔁", c: "#06B6D4", url: "https://loophabits.org", dev: ["movil"], d: "Android: hábitos con estadísticas, gratis y sin anuncios."},
    {n: "Insight Timer", e: "🧘", c: "#EAB308", url: "https://insighttimer.com", dev: ["movil", "pc"], d: "Miles de meditaciones guiadas gratis, también en español."},
  ]},
  {cat: "Aprender y crear", d: "Para seguir aprendiendo un poco cada día.", items: [
    {n: "Claude", e: "✳️", c: "#D97757", url: "https://claude.ai", dev: ["pc", "movil"], d: "Asistente para escribir, resumir, programar y pensar ideas."},
    {n: "Duolingo", e: "🦉", c: "#58CC02", url: "https://www.duolingo.com", dev: ["pc", "movil"], d: "Idiomas en 5 minutos al día."},
    {n: "Canva", e: "🎨", c: "#06B6D4", url: "https://www.canva.com", dev: ["pc", "movil"], d: "Diseños, presentaciones y vídeos con plantillas."},
    {n: "Pocket Casts", e: "🎙️", c: "#F43F5E", url: "https://pocketcasts.com", dev: ["pc", "movil"], d: "Podcasts sincronizados entre el ordenador y el móvil."},
  ]},
];

const VIEWS = [
  {id: "inicio", t: "Inicio", i: "i-home", g: "General"},
  {id: "apps", t: "Mis apps", i: "i-grid", g: "General"},
  {id: "tareas", t: "Tareas", i: "i-check", g: "General"},
  {id: "habitos", t: "Hábitos", i: "i-repeat", g: "General"},
  {id: "foco", t: "Foco", i: "i-timer", g: "General"},
  {id: "notas", t: "Notas", i: "i-note", g: "General"},
  {id: "recomendado", t: "Recomendado", i: "i-star", g: "Descubre"},
  {id: "ajustes", t: "Ajustes", i: "i-gear", g: "Tú"},
];
const TABS = ["inicio", "apps", "tareas", "foco", "mas"];

// ---------- Estado ----------
const EMPTY = () => ({
  version: 1, nombre: "", accent: "coral",
  weather: {on: false, lat: null, lon: null, cache: null},
  apps: DEFAULT_APPS.map(a => ({id: uid(), ...a})),
  tasks: [], habits: [], focus: {}, focusCfg: {foco: 25, pausa: 5},
  notes: [{id: uid(), text: "Bienvenido a tu panel ✦\n\nEscribe aquí lo que quieras: se guarda solo.", updated: new Date().toISOString()}],
  timer: {mode: "foco", running: false, end: 0, left: 25 * 60},
});
let S = load();

function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); return {...EMPTY(), ...d, timer: {...EMPTY().timer, ...(d.timer || {})}}; } } catch (e) { /* sin almacenamiento */ }
  return EMPTY();
}
function save(render = true) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { if (!cloud) toast("No se ha podido guardar. Descarga una copia en Ajustes."); }
  queueCloud();
  if (render) renderAll();
}

// ---------- Sincronización con tu cuenta de Claude (ordenador ⇄ móvil) ----------
// Un documento privado por sección en data/users/<tu id>/: nadie más lo ve, ni siquiera el dueño del panel.
const SECS = {
  prefs: [() => ({nombre: S.nombre, accent: S.accent}), d => { S.nombre = String(d.nombre || ""); S.accent = String(d.accent || "coral"); }],
  apps: [() => ({list: S.apps}), d => { if (Array.isArray(d.list)) S.apps = d.list; }],
  tasks: [() => ({list: S.tasks}), d => { if (Array.isArray(d.list)) S.tasks = d.list; }],
  habits: [() => ({list: S.habits}), d => { if (Array.isArray(d.list)) S.habits = d.list; }],
  notes: [() => ({list: S.notes}), d => { if (Array.isArray(d.list)) S.notes = d.list; }],
  focus: [() => ({days: S.focus, cfg: S.focusCfg}), d => { S.focus = d.days || {}; if (d.cfg) S.focusCfg = d.cfg; }],
};
let cloud = null, cloudReady = false, cloudTimer = null;
const known = {}; // sección -> JSON que hay en la nube (o el último que escribimos)
const dirty = new Set(), writing = {}, lastLocal = {}; // lastLocal: cómo estaba cada sección la última vez que miramos
const markLocal = () => { for (const k in SECS) lastLocal[k] = secJSON(k); };
const secJSON = k => JSON.stringify(SECS[k][0]());
const saveKnown = () => { try { localStorage.setItem(KEY + ":sync", JSON.stringify(known)); } catch (e) { /* sin almacenamiento */ } };
function queueCloud() {
  if (!cloud) return;
  for (const k in SECS) { const js = secJSON(k); if (js !== lastLocal[k]) { lastLocal[k] = js; if (js !== known[k]) dirty.add(k); } }
  if (!cloudReady) return; // nunca escribir antes de que la nube haya respondido
  clearTimeout(cloudTimer); cloudTimer = setTimeout(flushCloud, 700);
}
async function flushCloud() {
  for (const k of [...dirty]) {
    if (writing[k]) continue;
    const js = secJSON(k); dirty.delete(k);
    if (js === known[k]) continue;
    writing[k] = true;
    try { await cloud.doc(k).set(JSON.parse(js)); known[k] = js; saveKnown(); setSync("ok"); }
    catch (e) { dirty.add(k); setSync(e && e.code === "quota_exceeded" ? "full" : "err"); }
    writing[k] = false;
  }
  if (dirty.size) { clearTimeout(cloudTimer); cloudTimer = setTimeout(flushCloud, 3000); }
}
function setSync(st) {
  const t = {ok: "Sincronizado con tu cuenta", wait: "Conectando con tu cuenta…", err: "Sin conexión: se guarda aquí y se subirá luego", full: "Tu espacio está lleno: borra notas antiguas", local: "Todo guardado en este dispositivo"}[st];
  $("userSub").textContent = t; $("syncState").textContent = t;
}
async function initCloud() {
  if (!IN_CLAUDE) return;
  try {
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    const id = db && user ? await user.id() : null;
    if (!id) { setSync("local"); return; }
    cloud = db.collection("data/users/" + id); markLocal();
    // Solo se suben al conectar los cambios hechos aquí desde la última sincronización;
    // en la primera vez, lo que no sea de serie (para no perder lo que ya tenías).
    let prev = null; try { prev = JSON.parse(localStorage.getItem(KEY + ":sync") || "null"); } catch (e) { /* nada */ }
    if (prev && Object.keys(prev).length) { for (const k in SECS) if (prev[k] !== undefined && secJSON(k) !== prev[k]) dirty.add(k); }
    else {
    const fresh = EMPTY(), keep = S; S = {...fresh, apps: keep.apps.length === fresh.apps.length && keep.apps.every((a, i) => a.name === fresh.apps[i].name && a.url === fresh.apps[i].url) ? keep.apps : fresh.apps, notes: keep.notes.length === 1 && keep.notes[0].text === fresh.notes[0].text ? keep.notes : fresh.notes};
    const base = {}; for (const k in SECS) base[k] = secJSON(k); S = keep;
    for (const k in SECS) if (secJSON(k) !== base[k]) dirty.add(k);
    }
    setSync("wait");
    const slow = setTimeout(() => { if (!cloudReady) setSync("err"); }, 10000);
    cloud.onSnapshot(snap => {
      let changed = false;
      for (const d of snap.docs) {
        const k = d.id; if (!SECS[k] || !d.exists) continue;
        const js = JSON.stringify(d.data());
        if (js === known[k]) continue;
        known[k] = js;
        if (writing[k] || (dirty.has(k) && !cloudReady)) continue; // lo nuestro manda hasta subirlo
        SECS[k][1](JSON.parse(js)); dirty.delete(k); lastLocal[k] = secJSON(k); changed = true;
      }
      saveKnown();
      if (changed) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* sin almacenamiento */ } renderAll(); }
      if (!snap.metadata.fromCache && !cloudReady) { cloudReady = true; clearTimeout(slow); setSync("ok"); queueCloud(); }
    }, () => { clearTimeout(slow); cloud = null; setSync("err"); });
  } catch (e) { setSync("local"); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Fuego lento (solo lectura) ----------
function fuegoLento() {
  let d; try { d = JSON.parse(localStorage.getItem(FL_KEY) || "null"); } catch (e) { return null; }
  if (!d || !Array.isArray(d.ops) || !Array.isArray(d.activos)) return null;
  const pos = {};
  for (const a of d.activos) pos[a.id] = {a, part: 0, coste: 0, last: 0};
  for (const o of [...d.ops].sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))) {
    const p = pos[o.activo_id]; if (!p) continue;
    const part = num(o.participaciones);
    if (o.tipo === "venta") { const avg = p.part > 0 ? p.coste / p.part : 0; p.coste -= avg * Math.min(part, p.part); p.part -= part; }
    else { p.part += part; p.coste += num(o.importe) + num(o.comision); }
    if (num(o.precio) > 0) p.last = num(o.precio);
  }
  let valor = 0, coste = 0;
  for (const p of Object.values(pos)) { valor += Math.max(0, p.part) * (num(p.a.precio_actual) || p.last); coste += p.coste; }
  return {valor, coste, gan: valor - coste, ops: d.ops.length, mensual: num(d.cfg && d.cfg.aportacion_mensual)};
}

// ---------- Navegación ----------
let view = "inicio";
function setTitle() { if (!S.timer.running) document.title = (view === "inicio" ? "" : $("v-" + view).dataset.title + " · ") + "Mi panel"; }
function go(id, push = true) {
  if (!$("v-" + id)) id = "inicio";
  view = id;
  document.querySelectorAll(".view").forEach(v => { v.hidden = v.id !== "v-" + id; });
  $("viewTitle").textContent = $("v-" + id).dataset.title;
  setTitle();
  const tabOf = TABS.includes(id) ? id : "mas";
  document.querySelectorAll("#sideNav button[data-go]").forEach(b => b.dataset.go === id ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  document.querySelectorAll("#tabbar button").forEach(b => b.dataset.go === tabOf ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  if (push && location.hash !== "#" + id) location.hash = id;
  if (id !== "apps") setEditing(false);
  window.scrollTo({top: 0});
}
window.addEventListener("hashchange", () => { const h = location.hash.slice(1) || "inicio"; if (h !== view) go(h, false); });

function buildNav() {
  let html = "", g = "";
  for (const v of VIEWS) {
    if (v.g !== g) { g = v.g; html += `<div class="nav-h">${esc(g)}</div>`; }
    html += `<button type="button" data-go="${v.id}">${icon(v.i)}<span>${esc(v.t)}</span>${v.id === "tareas" ? '<span class="count" id="navCount" hidden></span>' : ""}</button>`;
  }
  $("sideNav").innerHTML = html;
  const tabMeta = {inicio: ["Inicio", "i-home"], apps: ["Apps", "i-grid"], tareas: ["Tareas", "i-check"], foco: ["Foco", "i-timer"], mas: ["Más", "i-more"]};
  $("tabbar").innerHTML = TABS.map(t => `<button type="button" data-go="${t}">${icon(tabMeta[t][1])}<span>${tabMeta[t][0]}</span></button>`).join("");
  $("moreNav").innerHTML = VIEWS.filter(v => !TABS.includes(v.id)).map(v => `<button type="button" data-go="${v.id}">${icon(v.i)}<span>${esc(v.t)}</span></button>`).join("");
}
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); go(g.dataset.go); return; }
  const a = e.target.closest("[data-action]"); if (a) { e.preventDefault(); action(a.dataset.action); return; }
  if (e.target.closest("[data-open-palette]")) openPalette();
});
function action(k) {
  if (k === "new-task") { go("tareas"); setTimeout(() => $("taskText").focus(), 50); }
  else if (k === "focus") { go("foco"); if (!S.timer.running) startTimer(); }
  else if (k === "new-app") openAppDlg();
  else if (k === "new-note") { go("notas"); newNote(); }
}

// ---------- Inicio ----------
function weekTasks() {
  const mon = iso(mondayOf(new Date())), sun = iso(addDays(mondayOf(new Date()), 6));
  const inWeek = s => s && s >= mon && s <= sun;
  return S.tasks.filter(t => inWeek(t.date) || (!t.date && (!t.done || inWeek(String(t.doneAt || "").slice(0, 10)))) || (t.date && t.date < mon && !t.done));
}
function habitStreak(h) {
  let n = 0, d = new Date();
  if (!h.days[iso(d)]) d = addDays(d, -1);
  while (h.days[iso(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function renderInicio() {
  const now = new Date(), hr = now.getHours();
  const saludo = hr < 6 ? "Buenas noches" : hr < 14 ? "Buenos días" : hr < 21 ? "Buenas tardes" : "Buenas noches";
  $("greeting").textContent = saludo + (S.nombre ? ", " + S.nombre : "");
  $("heroPill").textContent = "Semana del " + mondayOf(now).toLocaleDateString("es-ES", {day: "numeric", month: "long"});
  const wt = weekTasks(), done = wt.filter(t => t.done).length, pct = wt.length ? Math.round(done / wt.length * 100) : 0;
  $("heroRing").style.setProperty("--p", pct);
  $("heroPct").textContent = pct + "%";
  $("heroRing").setAttribute("aria-label", `Tareas de la semana: ${pct}% hechas`);
  const msg = !wt.length ? "Semana despejada. Apunta lo que quieras sacar adelante y aquí verás tu avance."
    : pct === 100 ? `¡Las ${wt.length} tareas de la semana, hechas! Te has ganado un descanso.`
    : pct >= 60 ? `Llevas ${done} de ${wt.length} tareas de la semana. Buen ritmo: ya queda poco.`
    : `Llevas ${done} de ${wt.length} tareas de la semana. Una sesión de foco y esto avanza.`;
  $("heroSub").textContent = msg;

  // Calendario
  $("calNum").textContent = now.getDate();
  $("calWd").textContent = cap(now.toLocaleDateString("es-ES", {weekday: "long"}));
  $("calMonth").textContent = cap(now.toLocaleDateString("es-ES", {month: "long", year: "numeric"}));
  const first = new Date(now.getFullYear(), now.getMonth(), 1), start = mondayOf(first);
  const dueSet = new Set(S.tasks.filter(t => t.date && !t.done).map(t => t.date));
  let g = ["L", "M", "X", "J", "V", "S", "D"].map(w => `<span class="wd">${w}</span>`).join("");
  const weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) / 7);
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i), s = iso(d);
    const cls = ["d", d.getMonth() !== now.getMonth() ? "out" : "", s === today() ? "today" : "", dueSet.has(s) ? "has" : ""].join(" ");
    g += `<span class="${cls}">${d.getDate()}</span>`;
  }
  $("calGrid").innerHTML = g;
  const up = S.tasks.filter(t => t.date && !t.done).sort((a, b) => a.date.localeCompare(b.date) || a.prio - b.prio).slice(0, 4);
  $("agenda").innerHTML = up.length ? up.map(t => {
    const late = t.date < today(), lbl = t.date === today() ? "Hoy" : t.date === iso(addDays(now, 1)) ? "Mañana" : fmtShort(t.date);
    return `<li><span class="when ${late ? "late" : ""}">${late ? "Atrasada" : esc(lbl)}</span><span>${esc(t.text)}</span></li>`;
  }).join("") : `<li class="muted">Nada con fecha. Añade una fecha a tus tareas para verlas aquí.</li>`;

  // Tarjetas
  const fl = fuegoLento();
  const pend = S.tasks.filter(t => !t.done).length;
  const mon = iso(mondayOf(now));
  const doneWeek = S.tasks.filter(t => t.done && String(t.doneAt || "") >= mon).length;
  const fHoy = S.focus[today()] || 0, fAyer = S.focus[iso(addDays(now, -1))] || 0;
  const hHoy = S.habits.filter(h => h.days[today()]).length;
  const best = S.habits.reduce((m, h) => Math.max(m, habitStreak(h)), 0);
  const delta = (cls, txt, ic) => `<span class="delta ${cls}">${ic ? icon(ic) : ""}${esc(txt)}</span>`;
  const cards = [
    fl && fl.ops ? {t: "Cartera · Fuego lento", v: eur(fl.valor), href: FL_URL, i: "i-flame", g: ["#F2A93B", "#B45309"],
      d: fl.coste > 0 ? delta(fl.gan >= 0 ? "up" : "down", (fl.gan >= 0 ? "+" : "−") + Math.abs(fl.gan / fl.coste * 100).toFixed(1).replace(".", ",") + " %", fl.gan >= 0 ? "i-up" : "i-down") : delta("neutral", "Sin precio actual")}
      : {t: "Cartera · Fuego lento", v: "—", href: FL_URL, i: "i-flame", g: ["#F2A93B", "#B45309"], d: delta("neutral", IN_CLAUDE ? "Ábrela para ver tu cartera" : "Apunta tu primera aportación")},
    {t: "Tareas pendientes", v: String(pend), go: "tareas", i: "i-check", g: ["#FF7A6B", "#9F1239"], d: delta(doneWeek ? "up" : "neutral", doneWeek + " hechas esta semana", doneWeek ? "i-up" : "")},
    {t: "Foco hoy", v: fHoy + " min", go: "foco", i: "i-timer", g: ["#A78BFA", "#4C1D95"],
      d: fAyer ? delta(fHoy >= fAyer ? "up" : "down", (fHoy >= fAyer ? "+" : "−") + Math.abs(Math.round((fHoy - fAyer) / fAyer * 100)) + " % vs ayer", fHoy >= fAyer ? "i-up" : "i-down") : delta("neutral", fHoy ? "¡Buen comienzo!" : "Una sesión de 25 min")},
    {t: "Hábitos hoy", v: S.habits.length ? `${hHoy}/${S.habits.length}` : "—", go: "habitos", i: "i-repeat", g: ["#34D399", "#065F46"],
      d: best ? delta("up", "Racha de " + best + (best === 1 ? " día" : " días"), "i-up") : delta("neutral", S.habits.length ? "Marca el de hoy" : "Crea tu primer hábito")},
  ];
  $("stats").innerHTML = cards.map(c => {
    const attr = c.href ? `href="${c.href}"${isWeb(c.href) ? ' target="_blank" rel="noopener"' : ""}` : `href="#${c.go}" data-go="${c.go}"`;
    return `<a class="glass stat" ${attr}><div class="top"><div><p>${esc(c.t)}</p><h2>${esc(c.v)}</h2></div><span class="ic" style="--g1:${c.g[0]};--g2:${c.g[1]}">${icon(c.i)}</span></div>${c.d}</a>`;
  }).join("");

  // Apps favoritas
  $("favApps").innerHTML = S.apps.slice(0, 8).map(a => tileHTML(a)).join("") || `<div class="empty">Sin apps todavía.</div>`;

  // Barras de foco
  let tot = 0, max = 1; const days = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(now, -i), m = S.focus[iso(d)] || 0; tot += m; max = Math.max(max, m); days.push([d, m]); }
  $("focusWeekTotal").textContent = tot >= 60 ? `${Math.floor(tot / 60)} h ${tot % 60} min` : `${tot} min`;
  $("focusBars").innerHTML = days.map(([d, m], i) => `<div class="bar ${i === 6 ? "today" : ""}" title="${m} min"><b>${m || ""}</b><i style="height:${Math.max(3, m / max * 100)}%"></i><span>${d.toLocaleDateString("es-ES", {weekday: "narrow"})}</span></div>`).join("");

  const c = $("navCount"); if (c) { c.hidden = !pend; c.textContent = pend; }
}

// ---------- Apps ----------
let appFilter = "all", editing = false;
function tileHTML(a, withEdit = false) {
  const url = safeUrl(a.url);
  const target = isWeb(url) ? ` target="_blank" rel="noopener"` : "";
  const dv = a.dev === "pc" ? "Ordenador" : a.dev === "movil" ? "Móvil" : "";
  return `<a class="tile" href="${esc(url || "#")}"${target} data-id="${a.id}" draggable="${withEdit && editing}">
    <span class="ico" style="--c:${esc(a.color || COLORS[0])}">${esc(a.emoji || a.name.slice(0, 1).toUpperCase())}</span>
    <span class="nm">${esc(a.name)}</span>${withEdit && dv ? `<span class="dv">${dv}</span>` : ""}
    ${withEdit ? `<button class="edit" type="button" data-edit="${a.id}" aria-label="Editar ${esc(a.name)}">${icon("i-edit")}</button>` : ""}</a>`;
}
function renderApps() {
  const list = S.apps.filter(a => appFilter === "all" || a.dev === "ambos" || a.dev === appFilter);
  const groups = [];
  for (const a of list) { const c = a.cat || "Otras"; let g = groups.find(x => x[0] === c); if (!g) groups.push(g = [c, []]); g[1].push(a); }
  $("appGroups").className = editing ? "editing" : "";
  $("appGroups").innerHTML = groups.length ? groups.map(([c, as]) => `<div class="group"><h3>${esc(c)}</h3><div class="tiles">${as.map(a => tileHTML(a, true)).join("")}</div></div>`).join("")
    : `<div class="glass empty">No hay apps para este dispositivo. Añade una o mira <button class="link" data-go="recomendado">Recomendado</button>.</div>`;
  $("catList").innerHTML = [...new Set(S.apps.map(a => a.cat).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("");
}
$("appFilter").addEventListener("click", e => {
  const b = e.target.closest(".chip"); if (!b) return;
  appFilter = b.dataset.f; $("appFilter").querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === b)); renderApps();
});
function setEditing(v) { editing = v; $("editApps").querySelector("span").textContent = v ? "Listo" : "Ordenar"; renderApps(); }
$("editApps").addEventListener("click", () => { setEditing(!editing); if (editing) toast("Arrastra para ordenar · toca una app para editarla"); });
$("appGroups").addEventListener("click", e => {
  const ed = e.target.closest("[data-edit]");
  if (ed || editing) { const t = e.target.closest(".tile"); if (!t) return; e.preventDefault(); openAppDlg(S.apps.find(a => a.id === (ed ? ed.dataset.edit : t.dataset.id))); }
});
// Arrastrar para ordenar (ratón)
let dragId = null;
$("appGroups").addEventListener("dragstart", e => { const t = e.target.closest(".tile"); if (!t || !editing) return; dragId = t.dataset.id; t.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; });
$("appGroups").addEventListener("dragover", e => { if (dragId) e.preventDefault(); });
$("appGroups").addEventListener("drop", e => {
  e.preventDefault(); const t = e.target.closest(".tile"); if (!dragId || !t || t.dataset.id === dragId) { dragId = null; renderApps(); return; }
  const from = S.apps.findIndex(a => a.id === dragId), item = S.apps[from];
  S.apps.splice(from, 1);
  const to = S.apps.findIndex(a => a.id === t.dataset.id);
  item.cat = S.apps[to].cat;
  S.apps.splice(to, 0, item); dragId = null; save();
});
$("appGroups").addEventListener("dragend", () => { if (dragId) { dragId = null; renderApps(); } });

let editApp = null, pickColor = COLORS[0];
function openAppDlg(a = null, preset = null) {
  editApp = a ? a.id : null;
  const v = a || preset || {};
  $("appDlgTitle").textContent = a ? "Editar app" : "Añadir app";
  $("aEmoji").value = v.emoji || ""; $("aName").value = v.name || ""; $("aUrl").value = v.url || "";
  $("aCat").value = v.cat || ""; $("aDev").value = v.dev || "ambos";
  pickColor = v.color || COLORS[Math.floor(Math.random() * COLORS.length)];
  renderSwatches(); $("aDelete").hidden = !a;
  $("appDlg").showModal(); setTimeout(() => (a ? $("aName") : $("aEmoji")).focus(), 30);
}
function renderSwatches() {
  const cs = COLORS.includes(pickColor) ? COLORS : [pickColor, ...COLORS];
  $("aColor").innerHTML = cs.map(c => `<button type="button" style="--c:${esc(c)}" data-c="${esc(c)}" aria-label="Color ${esc(c)}" aria-pressed="${c === pickColor}"></button>`).join("");
}
$("aColor").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (b) { pickColor = b.dataset.c; renderSwatches(); } });
$("aCancel").addEventListener("click", () => $("appDlg").close());
$("appForm").addEventListener("submit", e => {
  const url = safeUrl($("aUrl").value);
  if (!url) { e.preventDefault(); toast("Ese enlace no vale. Prueba con https://…"); $("aUrl").focus(); return; }
  const data = {name: $("aName").value.trim(), url, emoji: $("aEmoji").value.trim(), color: pickColor, cat: $("aCat").value.trim() || "Otras", dev: $("aDev").value};
  if (editApp) S.apps = S.apps.map(a => a.id === editApp ? {...a, ...data} : a);
  else S.apps.push({id: uid(), ...data});
  save(); toast(editApp ? "App actualizada." : "App añadida.");
});
$("aDelete").addEventListener("click", () => {
  const a = S.apps.find(x => x.id === editApp); if (!a) return;
  S.apps = S.apps.filter(x => x.id !== editApp); $("appDlg").close(); save(); toast(`«${a.name}» quitada.`);
});

// ---------- Tareas ----------
let taskFilter = "pend";
function renderTasks() {
  const t0 = today();
  let list = S.tasks.filter(t => taskFilter === "hechas" ? t.done : !t.done && (taskFilter !== "hoy" || (t.date && t.date <= t0)));
  list.sort(taskFilter === "hechas" ? (a, b) => String(b.doneAt).localeCompare(String(a.doneAt))
    : (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.prio - b.prio || String(a.created).localeCompare(String(b.created)));
  const emptyMsg = {pend: "Nada pendiente. Disfrútalo ☕", hoy: "Nada para hoy ni atrasado.", hechas: "Aún no has completado tareas."}[taskFilter];
  $("taskList").innerHTML = list.length ? list.map(t => {
    const late = !t.done && t.date && t.date < t0;
    const dl = t.date ? (t.date === t0 ? "Hoy" : fmtShort(t.date)) : "";
    return `<li class="${t.done ? "done" : ""}"><input type="checkbox" class="tick" data-tick="${t.id}" ${t.done ? "checked" : ""} aria-label="Hecha: ${esc(t.text)}">
      <span class="prio p${t.prio}" title="${["", "Alta", "Normal", "Baja"][t.prio]}"></span><span class="txt">${esc(t.text)}</span>
      ${dl ? `<span class="due ${late ? "late" : ""}">${esc(dl)}</span>` : ""}<button class="x" type="button" data-del="${t.id}" aria-label="Borrar">${icon("i-x")}</button></li>`;
  }).join("") : `<li class="empty">${emptyMsg}</li>`;
}
$("taskForm").addEventListener("submit", e => {
  e.preventDefault(); const text = $("taskText").value.trim(); if (!text) return;
  S.tasks.push({id: uid(), text, date: $("taskDate").value || "", prio: +$("taskPrio").value, done: false, created: new Date().toISOString()});
  $("taskText").value = ""; $("taskDate").value = ""; $("taskPrio").value = "2"; save(); $("taskText").focus();
});
$("taskList").addEventListener("change", e => {
  const id = e.target.dataset.tick; if (!id) return;
  S.tasks = S.tasks.map(t => t.id === id ? {...t, done: e.target.checked, doneAt: e.target.checked ? new Date().toISOString() : null} : t);
  if (e.target.checked) toast("¡Hecha! ✓"); save();
});
$("taskList").addEventListener("click", e => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  S.tasks = S.tasks.filter(t => t.id !== b.dataset.del); save();
});
$("taskFilter").addEventListener("click", e => {
  const b = e.target.closest(".chip"); if (!b) return;
  taskFilter = b.dataset.f; $("taskFilter").querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === b)); renderTasks();
});

// ---------- Hábitos ----------
function renderHabits() {
  if (!S.habits.length) { $("habitTable").innerHTML = `<div class="empty">Crea un hábito pequeño: leer 10 páginas, caminar 20 minutos, no móvil en la cama…</div>`; return; }
  const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(new Date(), -i));
  let h = `<table class="htable"><thead><tr><th></th>${days.map(d => `<th>${d.toLocaleDateString("es-ES", {weekday: "short"}).replace(".", "")}<br>${d.getDate()}</th>`).join("")}<th></th></tr></thead><tbody>`;
  for (const x of S.habits) {
    const st = habitStreak(x);
    h += `<tr><td><span class="hname"><span>${esc(x.emoji || "•")}</span><span>${esc(x.name)}<br><small>${st ? "🔥 " + st + (st === 1 ? " día" : " días") : "Sin racha"}</small></span></span></td>`;
    h += days.map(d => { const s = iso(d), on = !!x.days[s]; return `<td><button type="button" class="hbox ${on ? "on" : ""} ${s === today() ? "today" : ""}" data-h="${x.id}" data-d="${s}" aria-pressed="${on}" aria-label="${esc(x.name)} el ${s}">${on ? "✓" : ""}</button></td>`; }).join("");
    h += `<td><button class="x" type="button" data-hdel="${x.id}" aria-label="Borrar hábito">${icon("i-x")}</button></td></tr>`;
  }
  $("habitTable").innerHTML = h + "</tbody></table>";
}
$("habitForm").addEventListener("submit", e => {
  e.preventDefault(); const name = $("habitText").value.trim(); if (!name) return;
  S.habits.push({id: uid(), name, emoji: $("habitEmoji").value.trim() || "✦", days: {}});
  $("habitText").value = ""; save();
});
$("habitTable").addEventListener("click", e => {
  const b = e.target.closest("[data-h]");
  if (b) { const h = S.habits.find(x => x.id === b.dataset.h); if (h.days[b.dataset.d]) delete h.days[b.dataset.d]; else h.days[b.dataset.d] = true; save(); return; }
  const del = e.target.closest("[data-hdel]");
  if (del) { const h = S.habits.find(x => x.id === del.dataset.hdel); ask(`¿Borrar «${h.name}» y su historial?`, "Borrar").then(y => { if (y) { S.habits = S.habits.filter(x => x !== h); save(); } }); }
});

// ---------- Foco (pomodoro) ----------
let tick = null;
const modeLen = m => (m === "foco" ? S.focusCfg.foco : S.focusCfg.pausa) * 60;
function timeLeft() { return S.timer.running ? Math.max(0, Math.round((S.timer.end - Date.now()) / 1000)) : S.timer.left; }
function renderTimer() {
  const left = timeLeft(), len = modeLen(S.timer.mode);
  const m = Math.floor(left / 60), s = left % 60;
  $("focusTime").textContent = pad(m) + ":" + pad(s);
  $("focusRing").style.setProperty("--p", Math.round((1 - left / len) * 1000) / 10);
  $("focusLbl").textContent = S.timer.running ? (S.timer.mode === "foco" ? "concentrado" : "descansando") : left < len ? "en pausa" : "listo";
  $("focusStart").innerHTML = S.timer.running ? `${icon("i-pause")}<span>Pausar</span>` : `${icon("i-play")}<span>${left < len ? "Seguir" : "Empezar"}</span>`;
  $("focusMode").querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.m === S.timer.mode));
  const fh = S.focus[today()] || 0;
  $("focusToday").textContent = fh ? `Hoy llevas ${fh} min de foco.` : "Consejo: deja el móvil en otra habitación durante el foco.";
  if (S.timer.running) document.title = `${pad(m)}:${pad(s)} · ${S.timer.mode === "foco" ? "Foco" : "Pausa"}`;
}
function startTimer() {
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  S.timer = {...S.timer, running: true, end: Date.now() + S.timer.left * 1000}; save(false); loop(); renderTimer();
}
function pauseTimer() { S.timer = {...S.timer, running: false, left: timeLeft()}; save(false); clearInterval(tick); renderTimer(); setTitle(); }
function creditFocus(sec) { const m = Math.floor(sec / 60); if (m > 0) S.focus[today()] = (S.focus[today()] || 0) + m; }
function loop() {
  clearInterval(tick);
  tick = setInterval(() => {
    if (timeLeft() <= 0) {
      clearInterval(tick);
      const wasFocus = S.timer.mode === "foco";
      if (wasFocus) creditFocus(modeLen("foco"));
      const next = wasFocus ? "pausa" : "foco";
      S.timer = {mode: next, running: false, end: 0, left: modeLen(next)};
      beep(); notify(wasFocus ? "¡Foco completado! Toca descansar unos minutos." : "Pausa terminada. ¿Otra ronda?");
      save(); setTitle();
    }
    renderTimer();
  }, 500);
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, .25, .5].forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = [660, 880, 990][i];
      g.gain.setValueAtTime(.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + t + .22);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .25); });
  } catch (e) { /* sin audio */ }
}
function notify(msg) {
  toast(msg);
  try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification("Mi panel", {body: msg, icon: "icon-192.png"}); } catch (e) { /* móvil sin soporte */ }
}
$("focusStart").addEventListener("click", () => S.timer.running ? pauseTimer() : startTimer());
$("focusReset").addEventListener("click", () => {
  if (S.timer.mode === "foco") creditFocus(modeLen("foco") - timeLeft());
  clearInterval(tick); S.timer = {...S.timer, running: false, end: 0, left: modeLen(S.timer.mode)}; save(); setTitle(); renderTimer();
});
$("focusMode").addEventListener("click", async e => {
  const b = e.target.closest(".chip"); if (!b || b.dataset.m === S.timer.mode) return;
  if (S.timer.running && !(await ask("¿Cambiar de modo? Se reinicia el temporizador.", "Cambiar"))) return;
  if (S.timer.mode === "foco") creditFocus(modeLen("foco") - timeLeft());
  clearInterval(tick); S.timer = {mode: b.dataset.m, running: false, end: 0, left: modeLen(b.dataset.m)}; save(); setTitle(); renderTimer();
});
["focusMin", "breakMin"].forEach(id => $(id).addEventListener("change", () => {
  S.focusCfg = {foco: Math.min(120, Math.max(5, +$("focusMin").value || 25)), pausa: Math.min(60, Math.max(1, +$("breakMin").value || 5))};
  $("focusMin").value = S.focusCfg.foco; $("breakMin").value = S.focusCfg.pausa;
  if (!S.timer.running) S.timer.left = modeLen(S.timer.mode);
  save(false); renderTimer();
}));

// ---------- Notas ----------
function renderNotes() {
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest("#notes")) return; // no pisar lo que escribes
  $("notes").innerHTML = S.notes.length ? S.notes.map(n => `<div class="glass note" data-n="${n.id}">
    <textarea aria-label="Nota" placeholder="Escribe…">${esc(n.text)}</textarea>
    <div class="foot"><span>${new Date(n.updated).toLocaleString("es-ES", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})}</span>
    <button class="x" type="button" data-ndel="${n.id}" aria-label="Borrar nota">${icon("i-x")}</button></div></div>`).join("")
    : `<div class="glass empty">Sin notas. Crea una para listas, ideas o lo que sea.</div>`;
}
function newNote() { S.notes.unshift({id: uid(), text: "", updated: new Date().toISOString()}); save(); setTimeout(() => { const t = $("notes").querySelector("textarea"); if (t) t.focus(); }, 30); }
$("newNote").addEventListener("click", newNote);
let noteTimer = null;
$("notes").addEventListener("input", e => {
  const card = e.target.closest("[data-n]"); if (!card) return;
  const n = S.notes.find(x => x.id === card.dataset.n); n.text = e.target.value; n.updated = new Date().toISOString();
  clearTimeout(noteTimer); noteTimer = setTimeout(() => save(false), 400);
});
$("notes").addEventListener("click", async e => {
  const b = e.target.closest("[data-ndel]"); if (!b) return;
  const n = S.notes.find(x => x.id === b.dataset.ndel);
  if (n.text.trim() && !(await ask("¿Borrar esta nota?", "Borrar"))) return;
  S.notes = S.notes.filter(x => x !== n); save(false); renderNotes();
});

// ---------- Recomendado ----------
function renderReco() {
  const have = new Set(S.apps.map(a => norm(a.name)));
  $("recoList").innerHTML = RECO.map((c, ci) => `<section class="reco-cat"><h3>${esc(c.cat)}</h3><p>${esc(c.d)}</p><div class="reco-grid">${c.items.map((r, ri) => {
    const added = have.has(norm(r.n));
    return `<article class="glass reco"><span class="ico" style="--c:${r.c}">${r.e}</span><div>
      <h4>${esc(r.n)}</h4><p>${esc(r.d)}</p>
      <div class="tags">${r.dev.includes("pc") ? `<span class="tag">Ordenador</span>` : ""}${r.dev.includes("movil") ? `<span class="tag">Móvil</span>` : ""}</div>
      <div class="row"><button class="btn light ${added ? "added" : ""}" type="button" data-reco="${ci}-${ri}">${added ? "✓ En tus apps" : icon("i-plus") + "Añadir"}</button>
      <a class="btn ghost" href="${esc(r.url)}" target="_blank" rel="noopener">Web</a></div></div></article>`;
  }).join("")}</div></section>`).join("");
}
$("recoList").addEventListener("click", e => {
  const b = e.target.closest("[data-reco]"); if (!b) return;
  const [ci, ri] = b.dataset.reco.split("-").map(Number), r = RECO[ci].items[ri], c = RECO[ci];
  const dev = r.dev.length > 1 ? "ambos" : r.dev[0];
  const cat = /Seguridad/.test(c.cat) ? "Seguridad" : /ordenador al móvil/.test(c.cat) ? "Utilidades" : /Superpoderes/.test(c.cat) ? "Utilidades" : /Concentración/.test(c.cat) ? "Bienestar" : /Aprender/.test(c.cat) ? "Aprender" : "Trabajo";
  S.apps.push({id: uid(), name: r.n, url: r.url, emoji: r.e, color: r.c, cat, dev});
  save(); toast(`«${r.n}» añadida a tus apps. Puedes cambiar el enlace por el de la app instalada.`);
});

// ---------- Buscador (Ctrl K) ----------
let palItems = [], palSel = 0;
function openPalette() { $("palInput").value = ""; renderPalette(); $("palette").showModal(); $("palInput").focus(); }
function renderPalette() {
  const q = norm($("palInput").value.trim());
  const all = [
    ...S.apps.map(a => ({t: a.name, k: a.cat || "App", e: a.emoji || a.name[0], c: a.color, run: () => openUrl(a.url)})),
    ...VIEWS.map(v => ({t: v.t, k: "Ir a", svg: v.i, run: () => go(v.id)})),
    {t: "Nueva tarea", k: "Acción", svg: "i-plus", run: () => action("new-task")},
    {t: "Empezar foco", k: "Acción", svg: "i-timer", run: () => action("focus")},
    {t: "Nueva nota", k: "Acción", svg: "i-note", run: () => action("new-note")},
    {t: "Añadir app", k: "Acción", svg: "i-grid", run: () => action("new-app")},
  ];
  palItems = q ? all.filter(x => norm(x.t + " " + x.k).includes(q)) : all;
  if (q && !palItems.length && safeUrl(q) && /\./.test(q)) palItems = [{t: "Abrir " + $("palInput").value.trim(), k: "Web", svg: "i-up", run: () => openUrl($("palInput").value.trim())}];
  palSel = 0; paintPal();
}
function paintPal() {
  $("palList").innerHTML = palItems.length ? palItems.slice(0, 40).map((x, i) => `<li role="option" data-i="${i}" aria-selected="${i === palSel}">
    <span class="ico" ${x.c ? `style="--c:${esc(x.c)}"` : ""}>${x.svg ? icon(x.svg) : esc(x.e)}</span><span>${esc(x.t)}</span><span class="k">${esc(x.k)}</span></li>`).join("")
    : `<li class="muted">Sin resultados</li>`;
  const sel = $("palList").querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({block: "nearest"});
}
function runPal(i) { const x = palItems[i]; if (!x) return; $("palette").close(); x.run(); }
$("palInput").addEventListener("input", renderPalette);
$("palInput").addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); paintPal(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); palSel = Math.max(0, palSel - 1); paintPal(); }
  else if (e.key === "Enter") { e.preventDefault(); runPal(palSel); }
});
$("palList").addEventListener("click", e => { const li = e.target.closest("[data-i]"); if (li) runPal(+li.dataset.i); });
$("palette").addEventListener("click", e => { if (e.target === $("palette")) $("palette").close(); });
$("appDlg").addEventListener("click", e => { if (e.target === $("appDlg")) $("appDlg").close(); });
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("palette").open ? $("palette").close() : openPalette(); }
  else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.querySelector("dialog[open]")) { e.preventDefault(); openPalette(); }
});
function openUrl(u) {
  const url = safeUrl(u); if (!url) return;
  const a = document.createElement("a"); a.href = url;
  if (isWeb(url)) { a.target = "_blank"; a.rel = "noopener"; }
  document.body.append(a); a.click(); a.remove();
}

// ---------- Tiempo (opcional, Open-Meteo) ----------
const WMO = c => c === 0 ? ["☀️", "Despejado"] : c <= 2 ? ["🌤️", "Poco nuboso"] : c === 3 ? ["☁️", "Nublado"] : c <= 48 ? ["🌫️", "Niebla"]
  : c <= 57 ? ["🌦️", "Llovizna"] : c <= 67 ? ["🌧️", "Lluvia"] : c <= 77 ? ["🌨️", "Nieve"] : c <= 82 ? ["🌧️", "Chubascos"] : c <= 86 ? ["🌨️", "Nevadas"] : ["⛈️", "Tormenta"];
async function updateWeather(force = false) {
  const w = S.weather;
  if (!w.on || w.lat == null) { $("weather").hidden = true; return; }
  const fresh = w.cache && Date.now() - w.cache.t < 30 * 60e3;
  if (!fresh || force) {
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${w.lat.toFixed(2)}&longitude=${w.lon.toFixed(2)}&current=temperature_2m,weather_code&timezone=auto`);
      const d = await r.json();
      if (d && d.current) { w.cache = {t: Date.now(), temp: d.current.temperature_2m, code: d.current.weather_code}; save(false); }
    } catch (e) { /* sin conexión: se usa lo último guardado */ }
  }
  if (w.cache) { const [e, txt] = WMO(w.cache.code); $("weather").innerHTML = `${e} <b>${Math.round(w.cache.temp)}°</b> <span class="muted">${txt}</span>`; $("weather").hidden = false; }
}
$("setWeather").addEventListener("change", e => {
  if (!e.target.checked) { S.weather = {...S.weather, on: false}; save(false); updateWeather(); return; }
  if (!navigator.geolocation) { toast("Este navegador no da la ubicación."); e.target.checked = false; return; }
  navigator.geolocation.getCurrentPosition(p => {
    S.weather = {on: true, lat: p.coords.latitude, lon: p.coords.longitude, cache: null}; save(false); updateWeather(true); toast("Tiempo activado.");
  }, () => { e.target.checked = false; toast("Sin permiso de ubicación: no puedo mostrar el tiempo."); }, {timeout: 10000, maximumAge: 3600e3});
});

// ---------- Ajustes y datos ----------
$("setName").addEventListener("input", e => { S.nombre = e.target.value.trim().slice(0, 30); save(false); renderChrome(); renderInicio(); });
$("setAccent").addEventListener("change", e => { S.accent = e.target.value; save(false); renderChrome(); });
$("exportBtn").addEventListener("click", async () => {
  const data = JSON.stringify({...S, exportado: new Date().toISOString(), app: "mi-panel " + VERSION}, null, 2), filename = `mi-panel-${today()}.json`;
  if (IN_CLAUDE) {
    const dl = await window.claude.use("downloads").catch(() => null);
    if (!dl) { $("dataStatus").textContent = "Aquí no se pueden descargar archivos. Tus datos ya se guardan en tu cuenta."; return; }
    try { await dl.save({filename, data}); $("dataStatus").textContent = "Copia guardada."; }
    catch (e) { $("dataStatus").textContent = "No se ha guardado la copia."; }
    return;
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], {type: "application/json"})); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $("dataStatus").textContent = "Copia descargada. Ábrela en el otro dispositivo con «Restaurar copia».";
});
$("importFile").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || !Array.isArray(d.apps) || !Array.isArray(d.tasks)) throw new Error("formato");
    if (!(await ask(cloud ? "Esto sustituye todo tu panel (en todos tus dispositivos) por la copia. ¿Seguir?" : "Esto sustituye lo que hay en este dispositivo por la copia. ¿Seguir?", "Restaurar"))) return;
    delete d.exportado; delete d.app;
    S = {...EMPTY(), ...d, timer: {...EMPTY().timer, ...(d.timer || {}), running: false}};
    save(); $("dataStatus").textContent = `Copia restaurada: ${S.apps.length} apps, ${S.tasks.length} tareas, ${S.habits.length} hábitos.`;
  } catch (err) { $("dataStatus").textContent = "Ese archivo no es una copia de Mi panel."; }
  e.target.value = "";
});
$("resetBtn").addEventListener("click", async () => {
  if (!(await ask(cloud ? "¿Borrar todo tu panel, también en tus otros dispositivos? Fuego lento no se toca." : "¿Borrar todo lo de Mi panel en este dispositivo? Fuego lento no se toca.", "Borrar todo"))) return;
  clearInterval(tick); S = EMPTY(); save(); toast("Panel reiniciado.");
});

function renderChrome() {
  document.documentElement.dataset.accent = S.accent || "coral";
  $("userName").textContent = S.nombre || "Tú";
  $("avatar").textContent = (S.nombre || "✦").slice(0, 1).toUpperCase();
  $("ws-name").textContent = S.nombre ? "Panel de " + S.nombre : "Mi panel";
  $("today").textContent = cap(new Date().toLocaleDateString("es-ES", {weekday: "long", day: "numeric", month: "long"}));
  if (document.activeElement !== $("setName")) $("setName").value = S.nombre || "";
  $("setAccent").value = S.accent || "coral";
  $("setWeather").checked = !!S.weather.on;
  $("focusMin").value = S.focusCfg.foco; $("breakMin").value = S.focusCfg.pausa;
}
function renderAll() { renderChrome(); renderInicio(); renderApps(); renderTasks(); renderHabits(); renderNotes(); renderReco(); renderTimer(); }

// ---------- Arranque ----------
try { if (!localStorage.getItem(KEY)) save(false); } catch (e) { /* sin almacenamiento */ }
buildNav();
renderAll();
go(location.hash.slice(1) || "inicio", false);
if (S.timer.running) { if (timeLeft() <= 0) S.timer.end = Date.now() + 1; loop(); }
updateWeather();
// Al volver a la pestaña o cambiar de día, refrescar
document.addEventListener("visibilitychange", () => { if (!document.hidden) { renderAll(); updateWeather(); } });
window.addEventListener("storage", e => {
  if (e.key === FL_KEY) renderInicio();
  if (e.key === KEY && e.newValue) { S = load(); renderAll(); if (S.timer.running) loop(); else clearInterval(tick); } // otra pestaña cambió algo
});
setInterval(() => { if (view === "inicio" && !document.hidden) renderInicio(); }, 60e3);
if (!IN_CLAUDE && "serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
document.querySelectorAll(IN_CLAUDE ? ".web-only" : ".claude-only").forEach(el => { el.hidden = true; });
if (!IN_CLAUDE) setSync("local");
initCloud();
// Instalar como app de escritorio desde la app de Claude
(async () => {
  if (!IN_CLAUDE) return;
  const desk = await window.claude.use("desktop").catch(() => null);
  if (!desk || !desk.install) return;
  let st = await desk.install.state().catch(() => null);
  const paint = () => document.querySelectorAll("[data-install]").forEach(b => {
    b.hidden = st !== "available" && st !== "installed";
    b.querySelector("span").textContent = st === "installed" ? "Abrir la app" : "Instalar en el ordenador";
  });
  paint();
  document.querySelectorAll("[data-install]").forEach(b => b.addEventListener("click", async () => {
    try {
      if (st === "installed") await desk.install.open?.();
      else { await desk.install.request(); st = await desk.install.state().catch(() => st); paint(); }
    } catch (e) { toast("No se ha podido instalar ahora."); }
  }));
})();
})();
