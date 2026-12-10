/* Fuego lento · app local (PWA). Sin servidor, sin claves API, sin coste.
   Datos: localStorage de este navegador. Copia de seguridad: JSON. Obsidian: File System Access API. */
(() => {
"use strict";
const VERSION = "3.0.2";
const KEY = "fuegolento:v1";

// ---------- Utilidades ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const eur = (n, d = 2) => (Number(n) || 0).toLocaleString("es-ES", {minimumFractionDigits: d, maximumFractionDigits: d}) + " €";
const pct = (n, d = 1) => (Number(n) || 0).toLocaleString("es-ES", {minimumFractionDigits: d, maximumFractionDigits: d}) + " %";
const signed = (n, f) => (n > 0 ? "+" : n < 0 ? "−" : "") + f(Math.abs(n));
const num = v => { const x = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(x) ? x : 0; };
const pad = n => String(n).padStart(2, "0");
const isoDate = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => isoDate(new Date());
const ym = s => String(s).slice(0, 7);
const ymOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1);
const fmtDate = s => String(s).split("-").reverse().join("/");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const TIPOS = {rv: "Renta variable", rf: "Renta fija", mon: "Monetario / liquidez"};
const COL = {rv: "var(--enamel)", rf: "var(--ember)", mon: "var(--ash)"};
const MESES = ["E","F","M","A","M","J","J","A","S","O","N","D"];

function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2600);
}

// ---------- Estado y guardado ----------
const EMPTY = () => ({version: 1, cfg: {}, pasos: {}, activos: [], ops: [], hist: {}, ajustes: {tema: "auto", autoSync: false}, meta: {creado: new Date().toISOString(), ultimaCopia: null}});
let S = load();
// ---------- Dentro de Mi panel ----------
// El panel guarda tu cartera en tu cuenta y la sincroniza entre dispositivos; hablamos con él por mensajes.
const EMBED = window.parent !== window;
function tellPanel(type, extra = {}) { if (EMBED) try { window.parent.postMessage({src: "fuegolento", type, ...extra}, "*"); } catch (e) { /* sin panel */ } }
window.addEventListener("message", e => {
  const m = e.data;
  if (!EMBED || e.source !== window.parent || !m || m.src !== "panel" || m.type !== "load") return;
  const d = m.data;
  if (!d || !Array.isArray(d.ops) || !Array.isArray(d.activos)) return;
  if (String((d.meta || {}).guardado || "") <= String((S.meta || {}).guardado || "")) return; // lo de aquí es igual o más nuevo
  S = {...EMPTY(), ...d};
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (err) { /* lo guarda el panel */ }
  renderAll();
});
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return {...EMPTY(), ...JSON.parse(raw)}; } catch (e) { /* sin almacenamiento */ }
  return EMPTY();
}
let storageOk = true;
function save({snapshot = true} = {}) {
  if (snapshot) snapshotMonth();
  S.meta = {...S.meta, guardado: new Date().toISOString()};
  tellPanel("state", {data: S});
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch (e) { storageOk = false; if (!EMBED) showBanner("No se ha podido guardar en este navegador. Descarga una copia en Datos para no perder nada."); }
  renderAll();
  if (S.ajustes.autoSync && vaultHandle) syncVault(true);
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Plan ----------
const PHASES = [
  {t: "Antes de Navidad", d: "Aprender y preparar", steps: [
    ["videos", "Ver 2–3 vídeos de base (pestaña Aprende) y apuntar tus dudas"],
    ["presupuesto", "Calcular cuánto puedes aportar al mes sin tocar lo necesario"],
    ["colchon", "Decidir el tamaño de tu colchón de emergencia (3–6 meses de gastos)"],
    ["test", "Hacer el test de riesgo de esta página"],
    ["reparto", "Elegir tu reparto objetivo y guardarlo en «Mis números»"],
    ["plataforma", "Comparar 2–3 plataformas: regulada por la CNMV, comisiones, fondos o ETF, aportación automática"]]},
  {t: "Navidad · 25 dic – 6 ene", d: "Primer paso", steps: [
    ["cuenta", "Abrir la cuenta en la plataforma elegida (lo haces tú)"],
    ["primera", "Primera aportación, pequeña: el objetivo es aprender el proceso"],
    ["auto", "Programar la aportación automática mensual"],
    ["registrar", "Apuntar la compra en la pestaña Cartera"],
    ["copia", "Descargar tu primera copia de seguridad (pestaña Datos)"]]},
  {t: "Cada mes", d: "Un minuto", steps: [
    ["mes", "Apuntar la aportación del mes y actualizar precios"],
    ["nomirar", "No mirar el precio a diario ni vender por noticias"]]},
  {t: "Cada enero", d: "Revisión anual", steps: [
    ["rebal", "Comparar reparto actual y objetivo; si se desvía más de 5 puntos, rebalancear con las aportaciones"],
    ["comis", "Revisar comisiones (TER) y alternativas más baratas"],
    ["renta", "Declaración de la renta: solo tributas al vender con ganancia"]]}
];
const ALLSTEPS = PHASES.flatMap(p => p.steps.map(s => ({id: s[0], t: s[1]})));
function setStep(id, val) { if (!!S.pasos[id] === val) return; S.pasos = {...S.pasos, [id]: val}; }

function renderSteps() {
  const box = $("stepsBox"); box.textContent = "";
  for (const ph of PHASES) {
    const card = document.createElement("div"); card.className = "card";
    const done = ph.steps.filter(s => S.pasos[s[0]]).length;
    card.innerHTML = `<div class="phase"><h2>${esc(ph.t)}</h2><span class="chip ${done === ph.steps.length ? "ok" : ""}">${done} de ${ph.steps.length}</span></div>`;
    const ul = document.createElement("ul"); ul.className = "steps";
    for (const [id, t] of ph.steps) {
      const li = document.createElement("li"); if (S.pasos[id]) li.className = "done";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "st-" + id; cb.checked = !!S.pasos[id];
      cb.addEventListener("change", () => { setStep(id, cb.checked); save({snapshot: false}); });
      const lab = document.createElement("label"); lab.htmlFor = cb.id; lab.textContent = t;
      li.append(cb, lab); ul.append(li);
    }
    card.append(ul); box.append(card);
  }
}

// ---------- Test de riesgo ----------
const QUIZ = [
  ["¿Cuándo crees que vas a necesitar este dinero?", [["En menos de 3 años", 0], ["Entre 3 y 10 años", 1], ["En más de 10 años", 2]]],
  ["Tu inversión cae un 30 % en tres meses. ¿Qué harías?", [["Vender todo para no perder más", 0], ["Esperar sin tocar nada", 1], ["Seguir aportando igual o más", 2]]],
  ["¿Tienes colchón de emergencia aparte?", [["No", 0], ["Algo, pero menos de 3 meses de gastos", 1], ["Sí, 3 meses o más", 2]]],
  ["¿Qué frase te describe mejor?", [["Prefiero no perder nada aunque gane poco", 0], ["Acepto algún susto si a la larga gano más", 1], ["Los vaivenes no me quitan el sueño", 2]]],
  ["¿Cuánto sabes de inversión ahora mismo?", [["Nada", 0], ["Lo básico", 1], ["Bastante", 2]]]
];
const PERFILES = {
  prudente: ["Prudente", "Las caídas te pesan mucho o vas a necesitar el dinero pronto. En los manuales, este perfil suele dar más peso a renta fija y liquidez y menos a renta variable. Si tu horizonte es corto o no tienes colchón, quizá lo primero sea completarlo."],
  equilibrado: ["Equilibrado", "Aguantas algún susto si el plazo es largo. Los manuales describen para este perfil una mezcla de renta variable y renta fija, ajustada a cuánto tiempo falta."],
  paciente: ["Paciente", "Tienes horizonte largo y dices aguantar caídas sin vender. Los manuales describen para este perfil más peso de renta variable. Ojo: casi todo el mundo cree que aguantará una caída del 30 % hasta que la vive."]
};
function renderQuiz() {
  const f = $("quiz"); f.textContent = "";
  QUIZ.forEach(([q, opts], i) => {
    const fs = document.createElement("fieldset");
    const lg = document.createElement("legend"); lg.textContent = (i + 1) + ". " + q; fs.append(lg);
    opts.forEach(([t, v], j) => {
      const lab = document.createElement("label");
      const r = document.createElement("input"); r.type = "radio"; r.name = "q" + i; r.value = v; r.dataset.j = j; r.id = `q${i}-${j}`;
      if (S.cfg.quiz && S.cfg.quiz[i] === j) r.checked = true;
      const sp = document.createElement("span"); sp.textContent = t;
      lab.append(r, sp); fs.append(lab);
    });
    f.append(fs);
  });
  showPerfil(S.cfg.perfil);
}
function showPerfil(p) {
  const pr = PERFILES[p]; if (!pr) { $("quizRes").textContent = ""; return; }
  $("quizRes").innerHTML = `<div class="card"><div class="label">Tu perfil orientativo</div><h3 style="margin:4px 0 6px">${esc(pr[0])}</h3><p class="small">${esc(pr[1])}</p><p class="note" style="margin-top:8px">Es una orientación para que pienses, no una recomendación. El reparto lo decides tú en «Mis números».</p></div>`;
}
$("quizBtn").addEventListener("click", () => {
  const ans = [], idx = [];
  for (let i = 0; i < QUIZ.length; i++) {
    const r = document.querySelector(`input[name="q${i}"]:checked`);
    if (!r) { $("quizStatus").textContent = `Te falta la pregunta ${i + 1}.`; return; }
    ans.push(num(r.value)); idx.push(num(r.dataset.j));
  }
  const sc = ans.reduce((a, b) => a + b, 0);
  const perfil = ans[0] === 0 || ans[1] === 0 ? "prudente" : sc >= 8 ? "paciente" : sc >= 5 ? "equilibrado" : "prudente";
  $("quizStatus").textContent = "";
  S.cfg = {...S.cfg, perfil, quiz: idx}; setStep("test", true);
  save({snapshot: false}); showPerfil(perfil);
});

// ---------- Mis números ----------
function fillCfg() {
  const c = S.cfg, r = c.reparto || {};
  const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v ?? ""; };
  set("c-mensual", c.aportacion_mensual || ""); set("c-dia", c.dia_aportacion || ""); set("c-obj", c.objetivo || "");
  set("c-colchon-obj", c.colchon_objetivo || ""); set("c-colchon", c.colchon_actual || "");
  set("r-rv", r.rv ?? ""); set("r-rf", r.rf ?? ""); set("r-mon", r.mon ?? "");
  updRepSum();
}
function updRepSum() { const s = num($("r-rv").value) + num($("r-rf").value) + num($("r-mon").value); $("repSum").textContent = s; $("repSum").className = "num " + (Math.round(s) === 100 ? "pos" : "neg"); }
$("repForm").addEventListener("input", updRepSum);
$("cfgSave").addEventListener("click", () => {
  const rv = num($("r-rv").value), rf = num($("r-rf").value), mon = num($("r-mon").value);
  const anyRep = $("r-rv").value || $("r-rf").value || $("r-mon").value;
  if (anyRep && Math.round(rv + rf + mon) !== 100) { $("cfgStatus").textContent = `El reparto suma ${rv + rf + mon} %. Tiene que sumar 100.`; return; }
  const dia = Math.round(num($("c-dia").value));
  S.cfg = {...S.cfg,
    aportacion_mensual: num($("c-mensual").value), dia_aportacion: dia >= 1 && dia <= 28 ? dia : null,
    objetivo: num($("c-obj").value), colchon_objetivo: num($("c-colchon-obj").value), colchon_actual: num($("c-colchon").value),
    reparto: anyRep ? {rv, rf, mon} : null};
  if (S.cfg.reparto) setStep("reparto", true);
  if (S.cfg.colchon_objetivo) setStep("colchon", true);
  if (S.cfg.aportacion_mensual) setStep("presupuesto", true);
  save({snapshot: false}); $("cfgStatus").textContent = "Guardado.";
});

// ---------- Cálculos ----------
function positions() {
  const pos = {};
  for (const a of S.activos) pos[a.id] = {a, part: 0, coste: 0, lastPrice: 0};
  for (const o of [...S.ops].sort((x, y) => String(x.fecha).localeCompare(String(y.fecha)))) {
    const p = pos[o.activo_id]; if (!p) continue;
    const part = num(o.participaciones);
    if (o.tipo === "venta") { const avg = p.part > 0 ? p.coste / p.part : 0; p.coste -= avg * Math.min(part, p.part); p.part -= part; }
    else { p.part += part; p.coste += num(o.importe) + num(o.comision); }
    if (num(o.precio) > 0) p.lastPrice = num(o.precio);
  }
  return Object.values(pos).map(p => {
    const price = num(p.a.precio_actual) || p.lastPrice;
    const part = Math.max(0, p.part); const valor = part * price;
    return {...p, part, price, valor, gan: valor - p.coste};
  });
}
function totals() {
  const ps = positions();
  const valor = ps.reduce((s, p) => s + p.valor, 0), coste = ps.reduce((s, p) => s + p.coste, 0);
  const aport = S.ops.reduce((s, o) => s + (o.tipo === "venta" ? -num(o.importe) : num(o.importe) + num(o.comision)), 0);
  const terAnual = ps.reduce((s, p) => s + p.valor * num(p.a.ter) / 100, 0);
  const porTipo = {rv: 0, rf: 0, mon: 0};
  for (const p of ps) porTipo[p.a.tipo in porTipo ? p.a.tipo : "rv"] += p.valor;
  return {ps, valor, coste, aport, gan: valor - coste, terAnual, porTipo};
}
const buyMonths = () => new Set(S.ops.filter(o => o.tipo !== "venta").map(o => ym(o.fecha)));
function racha() {
  const meses = buyMonths(); if (!meses.size) return 0;
  const d = new Date(); let cur = new Date(d.getFullYear(), d.getMonth(), 1);
  if (!meses.has(ymOf(cur))) cur = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
  let n = 0; while (meses.has(ymOf(cur))) { n++; cur = new Date(cur.getFullYear(), cur.getMonth() - 1, 1); }
  return n;
}
// Rentabilidad anualizada por dinero (TIR / XIRR): tiene en cuenta cuándo aportaste cada euro.
function xirr(flows) {
  if (flows.length < 2 || !flows.some(f => f.v < 0) || !flows.some(f => f.v > 0)) return null;
  const t0 = flows[0].t;
  const f = r => flows.reduce((s, x) => s + x.v / Math.pow(1 + r, (x.t - t0) / 31557600000), 0);
  let lo = -0.99, hi = 10, flo = f(lo), fhi = f(hi);
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2, fm = f(mid); if (Math.abs(fm) < 1e-7) return mid; if (flo * fm < 0) { hi = mid; } else { lo = mid; flo = fm; } }
  return (lo + hi) / 2;
}
function portfolioXirr(T) {
  const ops = [...S.ops].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  if (!ops.length || T.valor <= 0) return {r: null, days: 0};
  const flows = ops.map(o => ({t: new Date(o.fecha + "T12:00:00").getTime(), v: o.tipo === "venta" ? num(o.importe) : -(num(o.importe) + num(o.comision))}));
  flows.push({t: Date.now(), v: T.valor});
  const days = (Date.now() - flows[0].t) / 864e5;
  return {r: xirr(flows), days};
}
function snapshotMonth() {
  const T = totals();
  if (!S.ops.length && !S.hist[ymOf(new Date())]) return;
  S.hist = {...S.hist, [ymOf(new Date())]: {valor: +T.valor.toFixed(2), aportado: +T.aport.toFixed(2), fecha: today()}};
}

// ---------- Inicio ----------
function renderInicio() {
  const T = totals();
  const nPos = T.ps.filter(p => p.part > 0).length;
  $("welcome").hidden = S.ops.length > 0 || Object.values(S.pasos).filter(Boolean).length > 3;
  $("k-valor").textContent = eur(T.valor);
  $("k-valor-s").textContent = nPos ? `${nPos === 1 ? "1 fondo" : nPos + " fondos"}, comisiones ≈ ${eur(T.terAnual)} al año` : "Sin inversiones todavía";
  $("k-aport").textContent = eur(T.aport);
  const g = $("k-gan"); g.textContent = signed(T.gan, eur); g.className = "v " + (T.gan > 0 ? "pos" : T.gan < 0 ? "neg" : "");
  $("k-gan-s").textContent = T.coste > 0 ? signed(T.gan / T.coste * 100, pct) + " sobre lo invertido" : "—";
  const X = portfolioXirr(T);
  if (X.r != null && X.days >= 90) { $("k-tir").textContent = signed(X.r * 100, pct); $("k-tir").className = "v " + (X.r >= 0 ? "pos" : "neg"); $("k-tir-s").textContent = "Anualizada, según cuándo aportaste"; }
  else { $("k-tir").textContent = "—"; $("k-tir").className = "v"; $("k-tir-s").textContent = S.ops.length ? "Aparece a los 3 meses de tu primera aportación" : "Necesita unos meses de datos"; }

  const next = ALLSTEPS.find(s => !S.pasos[s.id]);
  $("nextText").textContent = next ? next.t : "Todo al día. Ahora toca lo más difícil: tener paciencia.";

  // recordatorio
  const now = new Date(), dia = S.cfg.dia_aportacion, mes = ymOf(now);
  const hecho = buyMonths().has(mes);
  const firstOp = S.ops.length > 0;
  if (dia && firstOp && !hecho && now.getDate() >= dia) {
    $("reminder").hidden = false;
    $("reminderText").textContent = `El día ${dia} tocaba tu aportación de ${eur(S.cfg.aportacion_mensual || 0, 0)} y aún no está apuntada este mes.`;
  } else $("reminder").hidden = true;

  // meses
  // la olla: 12 brasas en círculo, una por mes (empieza arriba y gira en el sentido del reloj; la última es este mes)
  const ms = buyMonths(); let svg = "", lit = 0;
  const pt = (ang, rad) => [100 + rad * Math.cos(ang * Math.PI / 180), 100 + rad * Math.sin(ang * Math.PI / 180)];
  for (let k = 0; k < 12; k++) {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + k, 1);
    const on = ms.has(ymOf(d)); if (on) lit++;
    const a0 = -90 + k * 30 + 4, a1 = a0 + 22;
    const [x0, y0] = pt(a0, 88), [x1, y1] = pt(a1, 88), [lx, ly] = pt((a0 + a1) / 2, 104);
    const title = d.toLocaleDateString("es-ES", {month: "long", year: "numeric"}) + (on ? ": aportaste" : ": sin aportación");
    svg += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A88 88 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke-width="11" stroke-linecap="round" class="${on ? "ember-arc on" : "ember-arc"}${k === 11 ? " now" : ""}"><title>${esc(title)}</title></path>`;
    svg += `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" class="ember-lbl">${MESES[d.getMonth()]}</text>`;
  }
  $("months").innerHTML = `<svg viewBox="-14 -14 228 228" aria-hidden="true">${svg}</svg>`;
  $("months").setAttribute("aria-label", `Has aportado ${lit} de los últimos 12 meses`);
  const r = racha(); $("rachaTxt").textContent = r + (r === 1 ? " mes" : " meses");

  const co = num(S.cfg.colchon_objetivo), ca = num(S.cfg.colchon_actual);
  $("colchonTxt").textContent = co ? `${eur(ca, 0)} de ${eur(co, 0)}` : "Sin configurar";
  $("colchonBar").style.width = co ? Math.min(100, ca / co * 100) + "%" : "0%";
  const ob = num(S.cfg.objetivo);
  $("objTxt").textContent = ob ? `${eur(T.valor, 0)} de ${eur(ob, 0)}` : "Sin configurar";
  $("objBar").style.width = ob ? Math.min(100, T.valor / ob * 100) + "%" : "0%";
  $("objNote").textContent = ob ? `${pct(Math.min(100, T.valor / ob * 100), 0)} del camino.` : "Configura colchón y objetivo en Plan → Mis números.";

  renderEvo(); renderReparto(T); renderStress(T); renderBadges(T, r);
}
function renderEvo() {
  const pts = Object.entries(S.hist).sort((a, b) => a[0].localeCompare(b[0])).map(([k, h]) => ({x: k, v: num(h.valor), a: num(h.aportado)}));
  if (pts.length < 2) { $("evoChart").innerHTML = `<div class="empty">La gráfica aparece cuando tengas dos meses registrados. Cada vez que apuntas algo o actualizas precios se guarda la foto del mes.</div>`; return; }
  $("evoChart").innerHTML = lineChart(pts.map(p => p.x.slice(2).replace("-", "/")), [{vals: pts.map(p => p.a), col: "var(--ember)"}, {vals: pts.map(p => p.v), col: "var(--enamel)", fill: true}]);
}
function renderReparto(T) {
  const rep = S.cfg.reparto, tot = T.valor;
  const rows = ["rv", "rf", "mon"].map(k => ({k, act: tot ? T.porTipo[k] / tot * 100 : 0, obj: rep ? num(rep[k]) : null}));
  const stack = arr => `<div class="stack">${arr.map(r => `<i style="width:${r.w}%;background:${COL[r.k]}"></i>`).join("")}</div>`;
  let h = `<div class="label" style="margin-bottom:6px">Actual</div>` + stack(tot ? rows.map(r => ({k: r.k, w: r.act})) : []);
  h += `<div class="label" style="margin:12px 0 6px">Objetivo</div>` + stack(rep ? rows.map(r => ({k: r.k, w: r.obj})) : []);
  h += `<div class="legend" style="margin-top:8px">${rows.map(r => `<span><i class="dot" style="background:${COL[r.k]}"></i>${esc(TIPOS[r.k])}: <span class="num">${pct(r.act, 0)}</span>${r.obj != null ? ` <span class="muted">/ ${pct(r.obj, 0)}</span>` : ""}</span>`).join("")}</div>`;
  let desv = "";
  if (rep && tot) {
    const max = Math.max(...rows.map(r => Math.abs(r.act - r.obj)));
    desv = max > 5 ? `Desviación ${pct(max, 0)} · toca rebalancear` : `Desviación ${pct(max, 0)} · dentro del margen`;
    const C = num(S.cfg.aportacion_mensual);
    if (C > 0) {
      const T2 = tot + C;
      const need = rows.map(r => ({k: r.k, n: Math.max(0, r.obj / 100 * T2 - T.porTipo[r.k])}));
      const sn = need.reduce((s, x) => s + x.n, 0) || 1;
      h += `<p class="small" style="margin-top:12px"><b>Próxima aportación de ${eur(C, 0)}</b> para acercarte a tu objetivo: ${need.filter(x => x.n > 0).map(x => `${esc(TIPOS[x.k].toLowerCase())} <span class="num">${eur(C * x.n / sn, 0)}</span>`).join(" · ")}. Rebalanceas sin vender y sin pagar impuestos.</p>`;
    }
  } else if (!rep) h += `<p class="note" style="margin-top:10px">Define tu reparto objetivo en Plan → Mis números.</p>`;
  $("repDesv").textContent = desv; $("repBox").innerHTML = h;
}
function renderStress(T) {
  const base = T.valor > 0 ? T.valor : Math.max(num(S.cfg.aportacion_mensual) * 12, 600);
  const rv = T.valor > 0 ? T.porTipo.rv / T.valor : (S.cfg.reparto ? num(S.cfg.reparto.rv) / 100 : 1);
  const caida = base * rv * 0.3;
  $("stressBox").innerHTML = `<p class="small">Si la bolsa cae un 30 % (ha pasado varias veces), ${T.valor > 0 ? "tu cartera" : `una cartera de ${eur(base, 0)} como la que tendrías en un año`} podría bajar unos</p>
    <p class="num neg" style="font-size:1.5rem;margin:6px 0">−${eur(caida, 0)}</p>
    <p class="small muted">Si esa cifra te haría vender, tu reparto tiene demasiado riesgo para ti. Mejor saberlo ahora que en plena caída.</p>`;
}
const BADGES = [
  ["🧭", "Plan en marcha", "Haces el test de riesgo", (T) => !!S.cfg.perfil],
  ["🛟", "Colchón listo", "Colchón al 100 %", () => num(S.cfg.colchon_objetivo) > 0 && num(S.cfg.colchon_actual) >= num(S.cfg.colchon_objetivo)],
  ["🎄", "Primera aportación", "Tu primera compra", () => S.ops.some(o => o.tipo !== "venta")],
  ["🔥", "Racha de 3", "3 meses seguidos", (T, r) => r >= 3],
  ["🔥", "Racha de 12", "Un año sin fallar", (T, r) => r >= 12],
  ["💶", "1.000 € aportados", "Mil euros tuyos invertidos", (T) => T.aport >= 1000],
  ["🌱", "En positivo", "Tu cartera gana dinero", (T) => T.gan > 0],
  ["🧊", "Sangre fría", "Aportaste un mes en que la cartera iba en negativo", () => coldBlood()]
];
function coldBlood() {
  return Object.entries(S.hist).some(([m, h]) => num(h.valor) < num(h.aportado) && buyMonths().has(m));
}
function renderBadges(T, r) {
  $("badges").innerHTML = BADGES.map(([ico, t, d, ok]) => { const on = !!ok(T, r); return `<div class="badge ${on ? "on" : ""}" title="${on ? "Conseguido" : "Pendiente"}"><span class="ico" aria-hidden="true">${ico}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></div>`; }).join("");
}

// ---------- Gráfica ----------
function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw || 1))); const f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
function short(v) { return v >= 1e6 ? (v / 1e6).toLocaleString("es-ES", {maximumFractionDigits: 1}) + " M" : v >= 1e3 ? (v / 1e3).toLocaleString("es-ES", {maximumFractionDigits: 1}) + " k" : String(Math.round(v)); }
function lineChart(labels, series) {
  const W = 640, H = 230, L = 52, R = 14, Tp = 12, B = 26;
  const max = Math.max(1, ...series.flatMap(s => s.vals)); const step = niceStep(max / 4); const top = Math.ceil(max / step) * step;
  const n = labels.length; const x = i => L + (n === 1 ? 0 : i * (W - L - R) / (n - 1)); const y = v => Tp + (H - Tp - B) * (1 - Math.max(0, v) / top);
  let g = "";
  for (let v = 0; v <= top + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(short(v))}</text>`;
  const every = Math.ceil(n / 8);
  labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`; });
  for (const s of series) {
    const d = s.vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    if (s.fill) g += `<path d="${d}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z" fill="${s.col}" opacity=".12"/>`;
    g += `<path d="${d}" fill="none" stroke="${s.col}" stroke-width="${s.dash ? 1.5 : 2.2}" stroke-linejoin="round"${s.dash ? ' stroke-dasharray="5 4"' : ""}/>`;
    if (!s.dash) g += `<circle cx="${x(n - 1)}" cy="${y(s.vals[n - 1])}" r="3.5" fill="${s.col}"/>`;
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica">${g}</svg>`;
}

// ---------- Cartera ----------
let editOp = null, editAct = null;
function renderCartera() {
  const T = totals();
  const sel = $("o-activo"), prev = sel.value; sel.textContent = "";
  if (!S.activos.length) { const o = document.createElement("option"); o.value = ""; o.textContent = "Primero añade un fondo abajo"; sel.append(o); }
  for (const a of S.activos) { const o = document.createElement("option"); o.value = a.id; o.textContent = a.nombre; sel.append(o); }
  if (prev && S.activos.some(a => a.id === prev)) sel.value = prev;
  $("opSave").disabled = !S.activos.length;

  if (!S.activos.length) $("posBox").innerHTML = `<div class="empty">Aún no tienes fondos. Cuando elijas tu primer fondo indexado o ETF, añádelo abajo con su ISIN y su comisión.</div>`;
  else {
    let h = `<div class="tablewrap"><table><thead><tr><th>Fondo</th><th>Tipo</th><th class="r">Particip.</th><th class="r">Invertido</th><th class="r">Valor</th><th class="r">Gan./pérd.</th><th>Precio actual (€)</th><th></th></tr></thead><tbody>`;
    for (const p of T.ps) {
      const gc = p.gan > 0 ? "pos" : p.gan < 0 ? "neg" : "";
      h += `<tr><td><b>${esc(p.a.nombre)}</b><div class="note num">${esc(p.a.isin || "sin ISIN")} · TER ${esc(String(num(p.a.ter)).replace(".", ","))} %</div></td>
        <td><span class="chip">${esc(TIPOS[p.a.tipo] || "—")}</span></td>
        <td class="r num">${p.part.toLocaleString("es-ES", {maximumFractionDigits: 4})}</td>
        <td class="r num">${eur(p.coste)}</td><td class="r num">${eur(p.valor)}</td>
        <td class="r num ${gc}">${p.coste ? signed(p.gan / p.coste * 100, pct) : "—"}</td>
        <td><div class="row" style="flex-wrap:nowrap"><input id="pr-${esc(p.a.id)}" type="number" step="0.0001" min="0" style="width:110px" value="${p.price || ""}" aria-label="Precio actual de ${esc(p.a.nombre)}"><button type="button" class="small" data-price="${esc(p.a.id)}">Guardar</button></div>
        <div class="note">${p.a.precio_fecha ? "Actualizado el " + esc(fmtDate(p.a.precio_fecha)) : "Sin actualizar"}</div></td>
        <td class="acts"><button type="button" class="ghost small" data-edact="${esc(p.a.id)}">Editar</button> <button type="button" class="ghost small danger" data-delact="${esc(p.a.id)}">Quitar</button></td></tr>`;
    }
    $("posBox").innerHTML = h + `</tbody></table></div>`;
    $("posBox").querySelectorAll("[data-price]").forEach(b => b.addEventListener("click", () => {
      const id = b.dataset.price, v = num($("pr-" + id).value); if (!(v > 0)) { toast("Escribe un precio mayor que 0."); return; }
      S.activos = S.activos.map(a => a.id === id ? {...a, precio_actual: v, precio_fecha: today()} : a);
      if (buyMonths().has(ymOf(new Date()))) setStep("mes", true);
      save(); toast("Precio actualizado.");
    }));
    $("posBox").querySelectorAll("[data-edact]").forEach(b => b.addEventListener("click", () => startEditAct(b.dataset.edact)));
    $("posBox").querySelectorAll("[data-delact]").forEach(b => armed(b, "Quitar", () => {
      const id = b.dataset.delact;
      if (S.ops.some(o => o.activo_id === id)) { toast("Este fondo tiene operaciones. Bórralas antes de quitarlo."); return; }
      S.activos = S.activos.filter(a => a.id !== id); save(); toast("Fondo quitado.");
    }));
  }

  const ops = [...S.ops].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  if (!ops.length) { $("opsBox").innerHTML = `<div class="empty">Sin operaciones. Tu primera aportación de Navidad aparecerá aquí.</div>`; return; }
  const name = id => (S.activos.find(a => a.id === id) || {}).nombre || "Fondo quitado";
  let h = `<div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Fondo</th><th>Tipo</th><th class="r">Importe</th><th class="r">Precio</th><th class="r">Particip.</th><th class="r">Comisión</th><th></th></tr></thead><tbody>`;
  for (const o of ops) {
    h += `<tr><td class="num">${esc(fmtDate(o.fecha))}</td><td>${esc(name(o.activo_id))}${o.nota ? `<div class="note">${esc(o.nota)}</div>` : ""}</td>
      <td><span class="chip ${o.tipo === "venta" ? "warn" : "ok"}">${o.tipo === "venta" ? "Venta" : "Aportación"}</span></td>
      <td class="r num">${eur(o.importe)}</td><td class="r num">${num(o.precio) ? num(o.precio).toLocaleString("es-ES", {maximumFractionDigits: 4}) : "—"}</td>
      <td class="r num">${num(o.participaciones).toLocaleString("es-ES", {maximumFractionDigits: 4})}</td><td class="r num">${eur(o.comision)}</td>
      <td class="acts"><button type="button" class="ghost small" data-edop="${esc(o.id)}">Editar</button> <button type="button" class="ghost small danger" data-delop="${esc(o.id)}">Borrar</button></td></tr>`;
  }
  $("opsBox").innerHTML = h + `</tbody></table></div>`;
  $("opsBox").querySelectorAll("[data-edop]").forEach(b => b.addEventListener("click", () => startEditOp(b.dataset.edop)));
  $("opsBox").querySelectorAll("[data-delop]").forEach(b => armed(b, "Borrar", () => { S.ops = S.ops.filter(o => o.id !== b.dataset.delop); save(); toast("Operación borrada."); }));
}
function armed(btn, label, fn) {
  btn.addEventListener("click", () => {
    if (btn.dataset.armed) { fn(); return; }
    btn.dataset.armed = "1"; btn.textContent = "¿Seguro?";
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = label; } }, 4000);
  });
}
["o-importe", "o-precio"].forEach(id => $(id).addEventListener("input", () => {
  const imp = num($("o-importe").value), pr = num($("o-precio").value);
  if (imp > 0 && pr > 0) $("o-part").value = +(imp / pr).toFixed(6);
}));
function resetOpForm() {
  editOp = null; $("opTitle").textContent = "Apuntar una operación"; $("opSave").textContent = "Guardar operación"; $("opCancel").hidden = true;
  ["o-importe", "o-precio", "o-part", "o-nota"].forEach(i => $(i).value = ""); $("o-com").value = "0"; $("o-tipo").value = "compra"; $("o-fecha").value = today();
}
function startEditOp(id) {
  const o = S.ops.find(x => x.id === id); if (!o) return;
  editOp = id; $("opTitle").textContent = "Editar operación"; $("opSave").textContent = "Guardar cambios"; $("opCancel").hidden = false;
  $("o-activo").value = o.activo_id; $("o-tipo").value = o.tipo; $("o-fecha").value = o.fecha; $("o-importe").value = o.importe;
  $("o-precio").value = o.precio || ""; $("o-part").value = o.participaciones; $("o-com").value = o.comision || 0; $("o-nota").value = o.nota || "";
  $("opCard").scrollIntoView({behavior: "smooth", block: "start"});
}
$("opCancel").addEventListener("click", resetOpForm);
$("opSave").addEventListener("click", () => {
  const activo_id = $("o-activo").value, fecha = $("o-fecha").value, importe = num($("o-importe").value), participaciones = num($("o-part").value);
  if (!activo_id) return void ($("opStatus").textContent = "Elige un fondo.");
  if (!fecha || importe <= 0) return void ($("opStatus").textContent = "Pon la fecha y el importe.");
  if (participaciones <= 0) return void ($("opStatus").textContent = "Pon el precio o las participaciones.");
  if (fecha > today()) return void ($("opStatus").textContent = "La fecha no puede ser futura.");
  const precio = num($("o-precio").value) || +(importe / participaciones).toFixed(6);
  const data = {activo_id, tipo: $("o-tipo").value, fecha, importe, precio, participaciones, comision: num($("o-com").value), nota: $("o-nota").value.trim()};
  if (editOp) S.ops = S.ops.map(o => o.id === editOp ? {...o, ...data} : o);
  else S.ops = [...S.ops, {id: uid(), ...data, creado: new Date().toISOString()}];
  if (data.tipo === "compra") { setStep("registrar", true); setStep("primera", true); if (ym(fecha) === ymOf(new Date())) setStep("mes", true); }
  $("opStatus").textContent = editOp ? "Cambios guardados." : "Operación guardada.";
  resetOpForm(); save();
});
function resetActForm() { editAct = null; $("actTitle").textContent = "Añadir un fondo o ETF"; $("actSave").textContent = "Añadir"; $("actCancel").hidden = true; ["a-nombre", "a-isin", "a-ter"].forEach(i => $(i).value = ""); $("a-tipo").value = "rv"; }
function startEditAct(id) {
  const a = S.activos.find(x => x.id === id); if (!a) return;
  editAct = id; $("actTitle").textContent = "Editar fondo"; $("actSave").textContent = "Guardar cambios"; $("actCancel").hidden = false;
  $("a-nombre").value = a.nombre; $("a-isin").value = a.isin || ""; $("a-tipo").value = a.tipo; $("a-ter").value = a.ter || "";
  $("a-nombre").focus();
}
$("actCancel").addEventListener("click", resetActForm);
$("actSave").addEventListener("click", () => {
  const nombre = $("a-nombre").value.trim(), isin = $("a-isin").value.trim().toUpperCase();
  if (!nombre) return void ($("actStatus").textContent = "Escribe el nombre del fondo.");
  if (isin && !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return void ($("actStatus").textContent = "El ISIN tiene 12 caracteres: 2 letras del país y 10 más (ej.: IE00…).");
  const data = {nombre, isin, tipo: $("a-tipo").value, ter: num($("a-ter").value)};
  if (editAct) S.activos = S.activos.map(a => a.id === editAct ? {...a, ...data} : a);
  else S.activos = [...S.activos, {id: uid(), ...data, precio_actual: 0, precio_fecha: "", creado: new Date().toISOString()}];
  $("actStatus").textContent = editAct ? "Cambios guardados." : "Fondo añadido.";
  resetActForm(); save({snapshot: false});
});
$("quickBtn").addEventListener("click", () => {
  location.hash = "#cartera"; resetOpForm();
  const last = [...S.ops].filter(o => o.tipo !== "venta").sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
  if (last && S.activos.some(a => a.id === last.activo_id)) $("o-activo").value = last.activo_id;
  if (S.cfg.aportacion_mensual) $("o-importe").value = S.cfg.aportacion_mensual;
  setTimeout(() => $("o-precio").focus(), 50);
});
$("csvBtn").addEventListener("click", () => {
  const name = id => (S.activos.find(a => a.id === id) || {}).nombre || "";
  const isin = id => (S.activos.find(a => a.id === id) || {}).isin || "";
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["fecha", "tipo", "fondo", "isin", "importe", "precio", "participaciones", "comision", "nota"]]
    .concat([...S.ops].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map(o => [o.fecha, o.tipo, name(o.activo_id), isin(o.activo_id), o.importe, o.precio, o.participaciones, o.comision, o.nota]));
  download(`fuego-lento-operaciones-${today()}.csv`, "﻿" + rows.map(r => r.map(q).join(";")).join("\r\n"), "text/csv");
});

// ---------- Simulador ----------
function simulate(ini, men, anos, rent, ter) {
  const rm = Math.pow(1 + rent / 100, 1 / 12) - 1, tm = ter / 100 / 12;
  let v = ini, v0 = ini, ap = ini; const ys = [{v, v0, ap}];
  for (let m = 1; m <= anos * 12; m++) { v = v * (1 + rm) * (1 - tm) + men; v0 = v0 * (1 + rm) + men; ap += men; if (m % 12 === 0) ys.push({v, v0, ap}); }
  return ys;
}
function renderSim() {
  const ini = num($("s-ini").value), men = num($("s-men").value), anos = Math.max(1, Math.min(50, Math.round(num($("s-anos").value) || 1)));
  const rent = num($("s-rent").value), ter = num($("s-ter").value);
  const mid = simulate(ini, men, anos, rent, ter), good = simulate(ini, men, anos, rent + 2.5, ter), bad = simulate(ini, men, anos, rent - 2.5, ter);
  const L = mid[mid.length - 1];
  $("s-final").textContent = eur(L.v, 0); $("s-final-s").textContent = `En ${anos} años, al ${pct(rent)} anual`;
  $("s-aport").textContent = eur(L.ap, 0);
  $("s-int").textContent = signed(L.v - L.ap, v => eur(v, 0));
  $("s-com").textContent = "−" + eur(Math.max(0, L.v0 - L.v), 0);
  $("simChart").innerHTML = lineChart(mid.map((_, i) => "año " + i), [
    {vals: mid.map(y => y.ap), col: "var(--ember)"},
    {vals: good.map(y => y.v), col: "var(--enamel)", dash: true},
    {vals: bad.map(y => y.v), col: "var(--enamel)", dash: true},
    {vals: mid.map(y => y.v), col: "var(--enamel)", fill: true}]);
  $("scen").innerHTML = [["Si va mal", rent - 2.5, bad], ["Medio", rent, mid], ["Si va bien", rent + 2.5, good]]
    .map(([t, r, ys]) => `<div><div class="label">${t} · ${pct(r)}</div><div class="num" style="font-size:1.1rem;margin-top:2px">${eur(ys[ys.length - 1].v, 0)}</div></div>`).join("");
  const late = simulate(ini, men, Math.max(0, anos - 5), rent, ter); const lv = late[late.length - 1].v;
  $("earlyBox").innerHTML = anos > 5
    ? `<p class="small">Con las mismas aportaciones, empezar <b>5 años más tarde</b> te dejaría <span class="num">${eur(lv, 0)}</span> en vez de <span class="num">${eur(L.v, 0)}</span>: <span class="num neg">${eur(L.v - lv, 0)}</span> menos. El tiempo pesa más que la cantidad.</p>`
    : `<p class="small muted">Sube los años por encima de 5 para comparar.</p>`;
}
$("simForm").addEventListener("input", renderSim);
$("simFromCfg").addEventListener("click", () => {
  const T = totals();
  $("s-ini").value = Math.round(T.valor) || 0;
  if (S.cfg.aportacion_mensual) $("s-men").value = S.cfg.aportacion_mensual;
  const ters = T.ps.filter(p => p.valor > 0); if (ters.length) $("s-ter").value = +(T.terAnual / T.valor * 100).toFixed(2);
  renderSim(); toast("Simulador con tus números.");
});

// ---------- Aprende ----------
const GLOSS = [
  ["Colchón de emergencia", "Entre 3 y 6 meses de gastos en una cuenta a la vista o remunerada. Va antes que invertir: evita vender en mal momento."],
  ["Fondo indexado", "Un fondo que copia un índice (por ejemplo MSCI World o S&P 500). Compras cientos de empresas de golpe con comisiones bajas."],
  ["ETF", "Un fondo indexado que cotiza en bolsa como una acción. Muy barato, pero en España no permite traspasos sin tributar."],
  ["Traspaso", "Pasar dinero de un fondo a otro sin pagar impuestos hasta que vendas. Es la ventaja de los fondos frente a los ETF en España."],
  ["Renta variable y renta fija", "Variable: acciones, más rentabilidad esperada y más sustos. Fija: bonos, menos rentabilidad y más estabilidad."],
  ["TER", "La comisión anual total del fondo, en % de lo invertido. Pequeña cada año, enorme a 30 años: compruébalo en el simulador."],
  ["Aportación periódica", "Invertir la misma cantidad cada mes, suba o baje el mercado. Quita de en medio la pregunta «¿es buen momento?»."],
  ["Interés compuesto", "Las ganancias generan nuevas ganancias. Por eso empezar pronto con poco suele pesar más que empezar tarde con mucho."],
  ["Rebalanceo", "Volver a tu reparto objetivo una vez al año. Lo más sencillo: llevar las nuevas aportaciones a lo que se ha quedado corto."],
  ["ISIN", "Código de 12 caracteres que identifica un producto exacto. Dos fondos con nombre parecido pueden ser muy distintos."],
  ["Rentabilidad anualizada (TIR)", "Lo que ganas al año teniendo en cuenta cuándo metiste cada euro. Es la cifra justa para comparar con otros productos."],
  ["Impuestos ⚠️", "Solo tributas cuando vendes con ganancia, como rendimiento del ahorro en el IRPF, por tramos. Los porcentajes cambian: compruébalos en la Agencia Tributaria del año en que vendas."]
];
$("gloss").innerHTML = GLOSS.map(([t, d]) => `<div class="card"><h3>${esc(t)}</h3><p class="small muted">${esc(d)}</p></div>`).join("");
const CARDS = [
  ["¿Qué va antes: invertir o el colchón de emergencia?", "El colchón. Evita tener que vender inversiones en un mal momento."],
  ["¿Qué ventaja fiscal tienen los fondos indexados frente a los ETF en España?", "Los traspasos entre fondos no tributan hasta que vendes."],
  ["El mercado cae un 25 %. ¿Qué dice la estrategia pasiva?", "Seguir aportando como siempre y no vender."],
  ["¿Qué es el TER?", "La comisión anual total del fondo, en % del dinero invertido."],
  ["¿Cada cuánto conviene rebalancear?", "Una vez al año, o cuando el reparto se desvía más de ~5 puntos."],
  ["¿Qué es un índice como el MSCI World?", "Una lista de grandes empresas de países desarrollados; un indexado la copia."],
  ["¿Por qué importa tanto empezar pronto?", "Por el interés compuesto: las ganancias generan más ganancias con el tiempo."],
  ["¿Cuándo pagas impuestos por tus fondos?", "Al vender con ganancia, no mientras los mantienes."],
  ["¿Qué identifica un fondo de forma exacta?", "Su ISIN, un código de 12 caracteres."],
  ["¿Qué es aportar de forma periódica?", "Invertir la misma cantidad cada mes, sin intentar adivinar el momento."]
];
let fc = Math.floor(Math.random() * CARDS.length);
function showCard() { $("fcQ").textContent = CARDS[fc][0]; $("fcA").textContent = CARDS[fc][1]; $("fcA").hidden = true; $("fcShow").textContent = "Ver respuesta"; $("fcCount").textContent = `${fc + 1} de ${CARDS.length}`; }
function flip() { const h = $("fcA").hidden; $("fcA").hidden = !h; $("fcShow").textContent = h ? "Ocultar" : "Ver respuesta"; }
$("fcShow").addEventListener("click", flip);
$("flash").addEventListener("click", flip);
$("flash").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
$("fcNext").addEventListener("click", () => { fc = (fc + 1) % CARDS.length; showCard(); });

// ---------- Descargas, copias ----------
function download(name, text, type) {
  if (EMBED) { tellPanel("download", {name, text}); return; } // dentro de Mi panel descarga el panel, que tiene permiso
  const url = URL.createObjectURL(new Blob([text], {type: type + ";charset=utf-8"}));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("backupBtn").addEventListener("click", () => {
  S.meta = {...S.meta, ultimaCopia: new Date().toISOString()}; setStep("copia", true);
  download(`fuego-lento-copia-${today()}.json`, JSON.stringify(S, null, 2), "application/json");
  save({snapshot: false}); $("backupStatus").textContent = "Copia descargada. Guárdala en tu nube o en la bóveda.";
});
$("restoreInput").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || !Array.isArray(d.ops) || !Array.isArray(d.activos)) throw new Error("formato");
    S = {...EMPTY(), ...d}; save({snapshot: false}); renderQuiz();
    $("backupStatus").textContent = `Copia restaurada: ${S.activos.length} fondo(s) y ${S.ops.length} operación(es).`;
  } catch (err) { $("backupStatus").textContent = "Ese archivo no es una copia de Fuego lento."; }
  e.target.value = "";
});
let wipeArmed = false;
$("wipeBtn").addEventListener("click", () => {
  if (!wipeArmed) { wipeArmed = true; $("wipeBtn").textContent = "Pulsa otra vez para borrar todo"; setTimeout(() => { wipeArmed = false; $("wipeBtn").textContent = "Borrar todos mis datos"; }, 5000); return; }
  S = EMPTY(); save({snapshot: false}); renderQuiz(); wipeArmed = false; $("wipeBtn").textContent = "Borrar todos mis datos"; toast("Datos borrados.");
});
function renderDatos() {
  const lc = S.meta && S.meta.ultimaCopia;
  $("lastBackup").textContent = lc ? `Última copia: ${new Date(lc).toLocaleDateString("es-ES")}.` : "Aún no has descargado ninguna copia.";
  const old = S.ops.length > 0 && (!lc || Date.now() - new Date(lc).getTime() > 30 * 864e5);
  if (old) showBanner("Hace más de 30 días que no descargas una copia de seguridad.", "Ir a Datos", () => { location.hash = "#datos"; });
  else if (storageOk) hideBanner();
  $("autoSync").checked = !!S.ajustes.autoSync;
}
function showBanner(text, btnText, fn) {
  const b = $("banner"); b.textContent = text;
  if (btnText) { const btn = document.createElement("button"); btn.type = "button"; btn.className = "small"; btn.textContent = btnText; btn.addEventListener("click", fn); b.append(btn); }
  b.hidden = false;
}
function hideBanner() { $("banner").hidden = true; }

// ---------- Obsidian ----------
function buildMarkdown() {
  const T = totals(), X = portfolioXirr(T);
  const name = id => (S.activos.find(a => a.id === id) || {}).nombre || "Fondo quitado";
  const n2 = v => (+num(v).toFixed(2)).toString();
  const done = ALLSTEPS.filter(s => S.pasos[s.id]).length;
  let md = `---\ntipo: cartera\nactualizado: ${today()}\nvalor: ${n2(T.valor)}\naportado: ${n2(T.aport)}\nganancia: ${n2(T.gan)}\nrentabilidad_anual: ${X.r != null && X.days >= 90 ? (X.r * 100).toFixed(2) : "null"}\nperfil: ${S.cfg.perfil || "null"}\ntags:\n  - finanzas\n  - inversion\n---\n\n`;
  md += `# 📈 Cartera\n\n[[Plan de inversión a largo plazo]] · [[Finanzas]]\n\n> [!info] Generada por la app Fuego lento el ${fmtDate(today())}. No la edites a mano: se sobrescribe al sincronizar.\n> Educación financiera, no asesoramiento.\n\n`;
  md += `## Resumen\n\n| Valor | Aportado | Ganancia | Rentabilidad anual | Racha | Plan |\n|---|---|---|---|---|---|\n| ${eur(T.valor)} | ${eur(T.aport)} | ${signed(T.gan, eur)} | ${X.r != null && X.days >= 90 ? signed(X.r * 100, pct) : "—"} | ${racha()} ${racha() === 1 ? "mes" : "meses"} | ${done}/${ALLSTEPS.length} pasos |\n\n`;
  if (S.cfg.reparto) md += `Reparto objetivo: renta variable ${S.cfg.reparto.rv} % · renta fija ${S.cfg.reparto.rf} % · monetario ${S.cfg.reparto.mon} %. Aportación mensual: ${eur(S.cfg.aportacion_mensual || 0, 0)}.\n\n`;
  md += `## Posiciones\n\n`;
  if (T.ps.length) { md += `| Fondo | ISIN | Tipo | TER | Participaciones | Invertido | Valor |\n|---|---|---|---|---|---|---|\n`; for (const p of T.ps) md += `| ${p.a.nombre.replace(/\|/g, "/")} | ${p.a.isin || "—"} | ${TIPOS[p.a.tipo] || "—"} | ${num(p.a.ter)} % | ${+p.part.toFixed(6)} | ${eur(p.coste)} | ${eur(p.valor)} |\n`; }
  else md += `Sin fondos todavía.\n`;
  md += `\n## Operaciones\n\n`;
  const ops = [...S.ops].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  if (ops.length) for (const o of ops) md += `- [fecha:: ${o.fecha}] [tipo:: ${o.tipo === "venta" ? "venta" : "aportacion"}] [importe:: ${n2(o.importe)}] [fondo:: ${name(o.activo_id).replace(/[\[\]]/g, "")}] [participaciones:: ${+num(o.participaciones).toFixed(6)}] [precio:: ${+num(o.precio).toFixed(4)}] [comision:: ${n2(o.comision)}]${o.nota ? " " + o.nota.replace(/[\[\]]/g, "") : ""}\n`;
  else md += `Sin operaciones todavía.\n`;
  md += `\n## Evolución mensual\n\n`;
  const hs = Object.entries(S.hist).sort((a, b) => a[0].localeCompare(b[0]));
  if (hs.length) { md += `| Mes | Aportado | Valor |\n|---|---|---|\n`; for (const [m, h] of hs) md += `| ${m} | ${eur(h.aportado)} | ${eur(h.valor)} |\n`; }
  else md += `Aún sin datos.\n`;
  return md;
}
$("mdDownload").addEventListener("click", () => download("Cartera.md", buildMarkdown(), "text/markdown"));

// Guardamos el permiso de la carpeta en IndexedDB para no pedirla cada vez.
const idb = {
  open() { return new Promise((res, rej) => { const r = indexedDB.open("fuegolento", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const db = await this.open(); return new Promise(res => { const t = db.transaction("kv").objectStore("kv").get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); }); },
  async set(k, v) { const db = await this.open(); return new Promise(res => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); }); }
};
let vaultHandle = null;
const fsSupported = "showDirectoryPicker" in window;
async function initVault() {
  if (!fsSupported) {
    $("vaultPick").disabled = true;
    $("vaultStatus").textContent = "Este navegador no deja escribir en carpetas. Usa «Descargar Cartera.md» y guárdala en 80_Finanzas/Inversión, o abre la app en Edge o Chrome.";
    return;
  }
  try { vaultHandle = await idb.get("vault"); } catch (e) { vaultHandle = null; }
  if (vaultHandle) { $("vaultSync").disabled = false; $("vaultStatus").textContent = `Bóveda: ${vaultHandle.name}. Pulsa «Sincronizar ahora».`; }
}
$("vaultPick").addEventListener("click", async () => {
  try {
    const h = await window.showDirectoryPicker({id: "boveda", mode: "readwrite"});
    vaultHandle = h; await idb.set("vault", h);
    $("vaultSync").disabled = false; $("vaultStatus").textContent = `Bóveda elegida: ${h.name}.`;
    syncVault();
  } catch (e) { if (e.name !== "AbortError") $("vaultStatus").textContent = "No se ha podido abrir esa carpeta."; }
});
$("vaultSync").addEventListener("click", () => syncVault());
$("autoSync").addEventListener("change", e => { S.ajustes = {...S.ajustes, autoSync: e.target.checked}; save({snapshot: false}); });
async function syncVault(silent) {
  if (!vaultHandle) return;
  try {
    let perm = await vaultHandle.queryPermission({mode: "readwrite"});
    if (perm !== "granted") { if (silent) return; perm = await vaultHandle.requestPermission({mode: "readwrite"}); }
    if (perm !== "granted") { $("vaultStatus").textContent = "Sin permiso para escribir en la bóveda."; return; }
    const fin = await vaultHandle.getDirectoryHandle("80_Finanzas", {create: true});
    const inv = await fin.getDirectoryHandle("Inversión", {create: true});
    const fh = await inv.getFileHandle("Cartera.md", {create: true});
    const w = await fh.createWritable(); await w.write(buildMarkdown()); await w.close();
    $("vaultStatus").textContent = `Sincronizado a las ${new Date().toLocaleTimeString("es-ES", {hour: "2-digit", minute: "2-digit"})} en ${vaultHandle.name}/80_Finanzas/Inversión/Cartera.md`;
    if (!silent) toast("Cartera.md actualizada en Obsidian.");
  } catch (e) { $("vaultStatus").textContent = "No se ha podido escribir. Vuelve a elegir la carpeta de la bóveda."; }
}

// ---------- Instalación (PWA) ----------
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; $("installBtn").hidden = false; });
$("installBtn").addEventListener("click", async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("installBtn").hidden = true; });
window.addEventListener("appinstalled", () => { $("installNote").textContent = "Instalada. Búscala como «Fuego lento» en el menú Inicio."; });
if (window.matchMedia("(display-mode: standalone)").matches) $("installNote").textContent = "Estás usando la app instalada.";
else if (location.protocol === "file:") $("installNote").textContent = "Para instalarla, ábrela con «Abrir Fuego lento.bat» (así funciona sin internet).";
try { if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {}); } catch (e) { /* dentro de Claude no hay service worker */ }

// ---------- Tema ----------
function applyTheme() { const t = S.ajustes.tema; if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t); $("themeBtn").title = "Tema: " + ({auto: "automático", light: "claro", dark: "oscuro"}[t]); }
$("themeBtn").addEventListener("click", () => { const order = ["auto", "light", "dark"]; S.ajustes = {...S.ajustes, tema: order[(order.indexOf(S.ajustes.tema) + 1) % 3]}; applyTheme(); save({snapshot: false}); toast($("themeBtn").title); });

// ---------- Navidad ----------
function renderXmas() {
  const now = new Date(), y = now.getFullYear();
  let x = new Date(y, 11, 25); if (now > new Date(y, 11, 26)) x = new Date(y + 1, 11, 25);
  const days = Math.ceil((x - new Date(y, now.getMonth(), now.getDate())) / 864e5);
  $("xmas").innerHTML = S.ops.length ? `Aportando desde el <b>${esc(fmtDate([...S.ops].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))[0].fecha))}</b>`
    : days > 0 ? `Faltan <b class="num">${days}</b> días para tu primera aportación` : `🎄 Hoy es el día de tu primera aportación`;
}

// ---------- Rutas ----------
const VIEWS = ["inicio", "plan", "cartera", "simulador", "aprende", "datos"];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "inicio";
  VIEWS.forEach(k => { $("v-" + k).hidden = k !== v; });
  document.querySelectorAll("nav.tabs a").forEach(a => { if (a.dataset.v === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- Arranque ----------
function renderAll() { fillCfg(); renderSteps(); renderInicio(); renderCartera(); renderDatos(); renderXmas(); }
$("ver").textContent = VERSION;
$("o-fecha").value = today();
applyTheme(); route(); renderQuiz(); renderAll(); renderSim(); showCard(); initVault();
tellPanel("state", {data: S});
window.addEventListener("storage", e => { if (e.key === KEY) { S = load(); renderAll(); } });
})();
