import { CONFIG, H, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, penaltyTxt, settings, SOLO } from "../core/settings.js";
import { addScore, plist, prog, state } from "../core/state.js";
import { sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, sparkle, txt } from "../render/draw.js";
import { fingersAvail } from "../input/tracking.js";
import { test } from "../input/test-input.js";
import { cam } from "../input/camera.js";
import { G, inc, mapRect, pointHand } from "./helpers.js";
import { buildBackground, CUSTOMERS, drawIce, drawItemIcon, FLAVORS, iceHeight, isTop, itemName, N_SPECIES, SCOOP_R, SCOOPS,
         scoopY, spr, stationLayout, TOPS } from "./helados-art.js";

// =============================================================================
// JUEGO · HELADERÍA EXPRESS 🍦 (coger bolas con la mano cerrada, apilarlas en orden y servir)
// Cada jugador tiene su puesto en su mitad (en solitario, a lo ancho): arriba el cliente con su
// pedido; abajo la nevera con 6 sabores, el estante de toppings, el cucurucho y la papelera.
// Con dedos: cerrar la mano (puño o pinza) sobre una tarrina coge una bola; abrirla sobre el
// cucurucho la suelta. Sin dedos: la mano quieta encima coge, y sobre el cucurucho suelta sola.
// =============================================================================
const DWELL = 0.5, DWELL_KID = 0.38;            // s con la mano quieta encima (sin dedos) para coger
const BIN_HOLD = [1.0, 0.7];                    // s sobre la papelera para tirar el helado [con dedos, sin dedos]
const SERVE_T = 0.5, TOSS_T = 0.45;
const BG = {};                                  // fondo pre-renderizado por disposición (2 jugadores / solitario)
const layouts = { k: "", L: [] };
function lay(id) {   // disposición de cada puesto (se recalcula sólo si cambia 1/2 jugadores)
  const k = SOLO() ? "1" : "2";
  if (layouts.k !== k) { layouts.k = k; layouts.L = [stationLayout(0, SOLO()), stationLayout(1, SOLO())]; }
  return layouts.L[id];
}
const mkCur = () => ({ x: 0, y: 0, px: 0, py: 0, svx: 0, svy: 0, on: false, gone: 0, gs: 0, vis: false, h: null, hold: null, dwell: 0, src: null, lost: 0, open: 0, relT: 0, used: false, noGrab: 0, binT: 0 });
const mkStation = (id) => ({ cone: [], coneT: 1, wrong: false, wob: 0, land: -9, cust: null, next: 0.6 + id * 0.25, served: 0, streak: 0, clean: true,
                             serve: null, toss: null, lastSp: -1, cur: [mkCur(), mkCur()], drip: 1, msg: null });
const nScoops = (order) => order.filter((v) => !isTop(v)).length;

// --- Pedidos: cada vez más bolas y toppings (con el progreso de la ronda y con cada helado servido) ---
function makeOrder(id, served) {
  const kid = isKid(id), pg = prog();
  let n, nt;
  if (kid) { n = served < 2 ? 1 : Math.random() < 0.55 ? 1 : 2; nt = served >= 4 && Math.random() < 0.45 ? 1 : 0; }
  else {
    const maxS = clamp(1 + Math.floor(pg * 2.2 + served / 3), 1, 4);
    n = Math.max(1, maxS - (Math.random() < 0.4 ? 1 : 0));
    nt = served >= 1 || pg > 0.1 ? (Math.random() < 0.35 + pg * 0.4 ? 1 : 0) + (pg > 0.45 && Math.random() < 0.35 ? 1 : 0) : 0;
  }
  const order = [];
  for (let i = 0; i < n; i++) { let f; do f = Math.floor(Math.random() * FLAVORS.length); while (f === order[i - 1]); order.push(f); }   // sin dos iguales seguidas
  const tops = [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, nt).sort((a, b) => a - b);
  if (kid && nt) tops[0] = Math.random() < 0.5 ? 2 : 0;   // a los peques: cereza o chispas
  for (const t of tops) order.push(10 + t);
  return order;
}
// ¿Encaja v como siguiente pieza? Las bolas, en orden de abajo arriba; los toppings, encima y en cualquier orden.
function fits(order, cone, v) {
  const nS = nScoops(order), i = cone.length;
  if (i >= order.length) return false;
  if (i < nS) return v === order[i];
  if (!isTop(v)) return false;
  const need = order.slice(nS);
  for (const q of cone.slice(nS)) need.splice(need.indexOf(q), 1);
  return need.includes(v);
}
// Qué piezas del pedido están ya puestas (bien) y cuál toca ahora
function progress(order, cone, wrong) {
  const placed = wrong ? cone.slice(0, -1) : cone, nS = nScoops(order), have = placed.slice(nS);
  const done = order.map((v, i) => { if (i < nS) return i < placed.length; const j = have.indexOf(v); if (j < 0) return false; have.splice(j, 1); return true; });
  return { done, next: done.indexOf(false) };
}
function newCustomer(p, S) {
  let sp; do sp = Math.floor(Math.random() * N_SPECIES); while (sp === S.lastSp);
  S.lastSp = sp;
  const order = makeOrder(p.id, S.served), n = nScoops(order), nt = order.length - n;
  const pat = isKid(p.id) ? 80 : (10 + 4.5 * n + 3 * nt) * (1.15 - 0.4 * prog());
  S.cust = { sp, order, pat, patMax: pat, ph: "in", t: 0, frown: 0, hold: null };
  S.clean = true; S.msg = null;
  tone(1568, 0.12, "triangle", 0.06); tone(2093, 0.2, "triangle", 0.05, 0, 0.1);   // campanita de la puerta
}
const acceptsNow = (S) => S.cust && (S.cust.ph === "in" || S.cust.ph === "wait") && !S.serve && !S.toss;

// --- Piezas sueltas que caen (soltadas fuera del cucurucho o rechazadas) ---
function fall(v, x, y, vx, vy) {
  const F = state.ice.fall;
  if (F.length < 24) F.push({ v, x, y, vx, vy, a: 0, va: rand(-4, 4) });
}
function say(S, text, color, t = 1.6) { S.msg = { text, color, t }; }

// --- Poner una pieza en el cucurucho ---
function place(p, S, L, v, now) {
  const kid = isKid(p.id), top = L.cone.y + scoopY(nScoops(S.cone)), cu = S.cust;
  const bounce = () => fall(v, L.cone.x, top, rand(140, 220) * (Math.random() < 0.5 ? -1 : 1), -380);
  if (!acceptsNow(S)) { bounce(); say(S, S.serve ? "¡Un momento!" : "¡Espera al cliente!", "#64748b", 1.2); return; }
  if (S.wrong) { bounce(); say(S, "¡Primero tira este a la papelera!", "#dc2626"); sfx.bump(); return; }
  if (fits(cu.order, S.cone, v)) {
    S.cone.push(v); S.wob = 1; S.land = now;
    if (isTop(v)) { tone(1250, 0.06, "square", 0.04); tone(1660, 0.08, "square", 0.04, 0, 0.05); burst(L.cone.x, top - 20, TOPS[v - 10].c, 8, 160); }
    else { tone(480, 0.1, "triangle", 0.13, 980); burst(L.cone.x, top, FLAVORS[v].c, 6, 120); }
    if (S.cone.length === cu.order.length) serveIce(p, S, L, now);
    return;
  }
  const { next } = progress(cu.order, S.cone, false), want = cu.order[next];
  if (kid) {   // peques: la pieza rebota, sin castigo, y se le dice cuál toca
    bounce(); sfx.bump(); say(S, `¡Ese no! Busca ${itemName(want)}`, "#ea580c", 2.2);
    popup(L.cone.x, top - 40, "¡Ese no!", "#fb923c", 18);
    return;
  }
  S.cone.push(v); S.wrong = true; S.clean = false; S.streak = 0; S.wob = 1; S.land = now; cu.frown = 1.4;
  if (state.mode === "playing") inc(p, "fallos");
  sfx.wrong(); popup(L.cone.x, top - 40, isTop(v) && nScoops(S.cone) < nScoops(cu.order) ? "¡Faltan bolas!" : "¡Ese no va!", "#f87171", 20);
  say(S, "¡Mal! Tíralo a la papelera", "#dc2626", 99);
}
function serveIce(p, S, L, now) {
  const cu = S.cust, kid = isKid(p.id), order = cu.order, n = nScoops(order), frac = cu.pat / cu.patMax;
  const base = 2 * n + (order.length - n);
  const tip = kid ? 1 + (frac > 0.5 ? 1 : 0) : frac > 0.66 ? 3 : frac > 0.4 ? 2 : frac > 0.15 ? 1 : 0;
  if (S.clean || kid) S.streak++; else S.streak = 1;
  const combo = S.streak >= 2 ? Math.min(S.streak - 1, 4) : 0, pts = base + tip + combo;
  if (state.mode === "playing") {
    addScore(p, pts); inc(p, "served"); if (S.clean) inc(p, "perfect");
    p.gs.best = Math.max(p.gs.best || 0, S.streak);
  }
  S.served++;
  const x = L.cone.x, y = L.cone.y + scoopY(n) - 30;
  popup(x, y, `+${pts} 🍦`, p.color, 28);
  if (tip) popup(x, y - 28, `¡Propina +${tip}!`, "#fbbf24", 17);
  if (combo) popup(x, y - 52, `¡Combo ×${S.streak}!`, "#a3e635", 19);
  S.serve = { items: S.cone, t: 0 }; S.cone = []; S.coneT = 0; S.wob = 0; S.msg = null;
  cu.ph = "served"; cu.t = 0;
  sfx.win();
}
function tossIce(p, S, L, now, penalty) {
  if (!S.cone.length) return;
  if (penalty && S.wrong && !isKid(p.id)) {
    if (state.mode === "playing") { addScore(p, -1); inc(p, "tirados"); }
    popup(L.bin.x, L.bin.y - 50, `¡A la basura!${penaltyTxt(p, 1)}`, "#f87171", 17);
  } else popup(L.bin.x, L.bin.y - 50, "¡A la basura!", "#94a3b8", 15);
  S.toss = { items: S.cone, t: 0 }; S.cone = []; S.coneT = 0; S.wrong = false; S.wob = 0;
  if (S.msg && S.msg.t > 50) S.msg = null;
  tone(320, 0.22, "sawtooth", 0.05, 110);
}

// --- Cursores: posición de cada mano en el puesto (mapRect sobre la zona de alcance) ---
// trackCur: posición previa (para colisión por segmento), velocidad suavizada y tolerancia a parpadeos de visibilidad
// (soft = la mano se ha perdido pero puede volver: se conserva el cursor 0.2 s en su última posición).
function trackCur(c, nx, ny, vis, soft, dt) {
  if (vis) {
    if (!c.on) { c.x = c.px = nx; c.y = c.py = ny; c.svx = c.svy = 0; c.on = true; }
    else { c.px = c.x; c.py = c.y; c.x = nx; c.y = ny; const k = 1 - Math.exp(-dt * 14); c.svx += ((c.x - c.px) / Math.max(dt, 0.004) - c.svx) * k; c.svy += ((c.y - c.py) / Math.max(dt, 0.004) - c.svy) * k; }
    c.gone = 0; c.vis = true; return;
  }
  c.px = c.x; c.py = c.y; c.svx *= 0.8; c.svy *= 0.8;
  if (soft && c.on && (c.gone += dt) < 0.2) { c.vis = true; return; }
  c.vis = false; c.on = false; c.gone = 0;
}
function updCursors(p, S, L, dt) {
  if (state.input === "test") {   // modo prueba: J1 = ratón, J2 = teclado (un cursor cada uno)
    const c = S.cur[0], h = p.id ? p.hands[0] : p.hands[1];
    c.h = h; trackCur(c, p.id ? test.kx : test.mx, p.id ? test.ky : test.my, p.id ? h.visible : test.mIn, false, dt);
    S.cur[1].vis = false; S.cur[1].on = false;
    return;
  }
  const fingers = fingersAvail(p);
  let ph = null;
  if (!fingers) {   // sin dedos cuenta una mano: la que lleva algo; si no, la más alta (con margen para no alternar)
    const k = S.cur.findIndex((c) => c.hold !== null), hi = pointHand(p), prev = p.hands[S.ph];
    ph = k >= 0 ? p.hands[k] : prev?.visible && hi && prev.y - hi.y < 50 ? prev : hi;
    S.ph = p.hands.indexOf(ph);
  }
  p.hands.forEach((h, k) => {
    const c = S.cur[k]; c.h = h;
    if (!h.visible || (!fingers && h !== ph)) { trackCur(c, c.x, c.y, false, !fingers && h.visible ? false : true, dt); return; }
    const m = mapRect(p.id, h, { x0: L.x0 + 12, x1: L.x1 - 12, y0: 196, y1: H + 30 });
    trackCur(c, m.x, m.y, m.y < H - 6, false, dt);   // brazo en reposo (abajo del todo) = sin cursor
  });
}
// distancia de (x,y) al segmento (ax,ay)→(bx,by)
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 1 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
  return hyp(x - (ax + dx * t), y - (ay + dy * t));
}
const srcAt = (L, c, kid, seg = false) => {   // seg: tiene en cuenta el trayecto px,py→x,y (cerrar la mano al pasar rápido)
  let best = null, bd = Infinity;
  for (const s of L.src) { const d = seg ? segDist(s.x, s.y, c.px, c.py, c.x, c.y) : hyp(c.x - s.x, c.y - s.y); if (d < s.r + (kid ? 14 : 4) && d < bd) { best = s; bd = d; } }
  return best;
};
function inConeAt(L, S, x, y, kid) {
  const top = L.cone.y + scoopY(nScoops(S.cone));
  return Math.abs(x - L.cone.x) < (kid ? 92 : 68) && y > top - (kid ? 105 : 82) && y < L.cone.y + 70;
}
const inCone = (L, S, c, kid) => inConeAt(L, S, c.x, c.y, kid) || inConeAt(L, S, c.px, c.py, kid);   // también si acaba de salir con un movimiento rápido
const overBin = (L, c) => segDist(L.bin.x, L.bin.y, c.px, c.py, c.x, c.y) < L.bin.r + 12;

function updCursor(p, S, L, c, dt, now) {
  const kid = isKid(p.id), fingers = fingersAvail(p), h = c.h;
  if (!h || !h.grab) c.used = false;
  c.gs += ((h && h.grab ? 1 : 0) - c.gs) * (1 - Math.exp(-dt * 16));   // mano cerrada suavizada (para dibujarla)
  if (!c.vis) {
    if (c.hold !== null) { c.lost += dt; if (c.lost > 0.5) { fall(c.hold, c.x, c.y, 0, 0); c.hold = null; } }
    c.dwell = 0; c.src = null; c.binT = 0; return;
  }
  c.lost = 0;
  if (c.hold === null) {
    const s0 = srcAt(L, c, kid);
    const fresh = h.grab && !c.used && now - h.grabT < CONFIG.GRAB_WINDOW && now > c.noGrab;
    const s = s0 || (fingers && fresh ? srcAt(L, c, kid, true) : null);   // al cerrar la mano en movimiento vale cualquier tarrina del trayecto
    if (s0 !== c.src) { c.src = s0; c.dwell = 0; }
    let take = false;
    if (s) { if (fingers) take = fresh; else { c.dwell += dt; take = c.dwell > (kid ? DWELL_KID : DWELL); } }
    if (take) {
      c.hold = s.v; c.used = true; c.dwell = 0; c.open = 0; c.relT = 0;
      tone(isTop(s.v) ? 900 : 420, 0.07, "sine", 0.12, isTop(s.v) ? 1300 : 700);
      burst(s.x, s.y, isTop(s.v) ? TOPS[s.v - 10].c : FLAVORS[s.v].c, 6, 120);
      return;
    }
    // papelera: con la mano encima un momento (o cerrándola encima) se tira el helado
    if (overBin(L, c) && S.cone.length && !S.toss && !S.serve) {
      c.binT += dt;
      if ((fingers && fresh) || c.binT > BIN_HOLD[fingers ? 0 : 1]) { c.used = true; c.binT = 0; tossIce(p, S, L, now, true); }
    } else c.binT = 0;
    return;
  }
  // llevando una pieza
  const cone = inCone(L, S, c, kid), bin = overBin(L, c);
  let rel = false;
  if (state.input !== "test" && !h.visible) { c.open = 0; c.relT = 0; return; }   // parpadeo de la mano: se mantiene la pieza (sin soltar)
  if (fingers) { c.open = h.grab ? 0 : c.open + dt; rel = c.open > (cone || bin ? 0.06 : 0.2); }   // abrir la mano (con un pelín de margen)
  if (!rel && (!fingers || kid) && (cone || (!fingers && bin))) { c.relT += dt; rel = c.relT > (fingers ? 0.6 : 0.25); }   // sin dedos (y peques): soltar solo encima
  else if (!cone && !bin) c.relT = 0;
  if (!rel) return;
  const v = c.hold; c.hold = null; c.noGrab = now + 0.25; c.relT = 0; c.open = 0;
  if (cone) place(p, S, L, v, now);
  else if (bin) { popup(L.bin.x, L.bin.y - 46, "¡Fuera!", "#94a3b8", 14); tone(260, 0.12, "sine", 0.08, 120); }
  else fall(v, c.x, c.y, clamp(c.svx * 0.35, -320, 320), clamp(c.svy * 0.35, -320, 200));
}

function updStation(p, S, L, dt, now) {
  const kid = isKid(p.id);
  S.coneT += dt; S.wob *= Math.exp(-dt * 3.2);
  if (S.msg && (S.msg.t -= dt) <= 0) S.msg = null;
  // clientes
  const cu = S.cust;
  if (!cu) { S.next -= dt; if (S.next <= 0) newCustomer(p, S); }
  else {
    cu.t += dt; cu.frown = Math.max(0, cu.frown - dt);
    if (cu.ph === "in" && cu.t > 0.4) { cu.ph = "wait"; cu.t = 0; }
    if (cu.ph === "in" || cu.ph === "wait") {
      cu.pat -= dt;
      if (cu.pat <= 0) {   // se cansa de esperar
        cu.ph = "sad"; cu.t = 0; S.streak = 0;
        if (!kid && state.mode === "playing") { addScore(p, -2); inc(p, "perdidos"); }
        popup(L.cust.x, L.cust.y - 110, kid ? "¡Adiós!" : `¡Se fue!${penaltyTxt(p, 2)}`, "#f87171", 18); sfx.miss();
        if (S.cone.length) tossIce(p, S, L, now, false);
        S.msg = null;
      }
    }
    if ((cu.ph === "happy" && cu.t > 1.1) || (cu.ph === "sad" && cu.t > 1.2)) { cu.ph = "out"; cu.t = 0; }
    if (cu.ph === "out" && cu.t > 0.35) { S.cust = null; S.next = 0.25; }
  }
  // helado volando hacia el cliente / hacia la papelera
  if (S.serve && (S.serve.t += dt / SERVE_T) >= 1) {
    if (S.cust) { S.cust.ph = "happy"; S.cust.t = 0; S.cust.hold = S.serve.items; }
    burst(L.cust.x + 30 * L.dir, L.cust.y - 60, "#f472b6", 14, 220); burst(L.cust.x, L.cust.y - 60, "#fde047", 10, 260);
    tone(1320, 0.07, "square", 0.04); tone(1760, 0.1, "square", 0.04, 0, 0.07);   // monedas
    S.serve = null;
  }
  if (S.toss && (S.toss.t += dt / TOSS_T) >= 1) { burst(L.bin.x, L.bin.y - 20, "#94a3b8", 10, 160); S.toss = null; }
  // gotitas que caen del helado (decoración)
  if (S.cone.length && (S.drip -= dt) <= 0) {
    S.drip = rand(1.2, 2.4); const v = S.cone.find((q) => !isTop(q));
    if (v !== undefined && state.ice.drops.length < 12) state.ice.drops.push({ x: L.cone.x + rand(-20, 20), y: L.cone.y + scoopY(0) + 18, vy: 0, c: FLAVORS[v].c, floor: L.cone.y + 40 });
  }
  updCursors(p, S, L, dt);
  for (const c of S.cur) updCursor(p, S, L, c, dt, now);
}

export const IceGame = {
  name: "Heladería Express", emoji: "🍦", hands: "custom", layout: "monitor",
  desc: "Cada uno atiende su heladería. Cierra la mano (puño o pinza 🤏) sobre una tarrina para coger una bola, llévala al cucurucho y ábrela para soltarla. Pon los sabores en el orden del pedido, de abajo arriba, y los toppings encima: el helado se sirve solo. ¿Te equivocas? A la papelera. Sin dedos: deja la mano quieta encima. ¡Gana quien sirva más helados!",
  tip: "Mano cerrada = coger bola · ábrela en el cucurucho · ¡de abajo arriba!",
  testHint: "MODO PRUEBA · J1: ratón (mantén el clic para coger, suelta en el cucurucho) · J2: flechas + Espacio",
  reset() { state.ice = { st: [mkStation(0), mkStation(1)], fall: [], splats: [], drops: [] }; },
  update(dt, now) {
    const I = state.ice;
    for (const p of plist()) updStation(p, I.st[p.id], lay(p.id), dt, now);
    for (const f of I.fall) {
      f.vy += 1500 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.a += f.va * dt;
      if (f.y > H - 16) {
        f.dead = true;
        if (isTop(f.v)) burst(f.x, H - 16, TOPS[f.v - 10].c, 8, 140);
        else { I.splats.push({ x: f.x, y: H - 14, v: f.v, t: 0, s: rand(0.8, 1.1) }); tone(170, 0.16, "sine", 0.12, 70); popup(f.x, H - 40, "¡Plof!", FLAVORS[f.v].d, 15); }
      }
    }
    I.fall = I.fall.filter((f) => !f.dead);
    for (const s of I.splats) s.t += dt;
    I.splats = I.splats.filter((s) => s.t < 3).slice(-14);
    for (const d of I.drops) { d.vy += 500 * dt; d.y += d.vy * dt; if (d.y > d.floor) d.dead = true; }
    I.drops = I.drops.filter((d) => !d.dead);
  },
  draw(now) {
    if (state.mode === "calib") return;   // en la calibración se ve el vídeo entero
    const I = state.ice, solo = SOLO();
    const bg = BG[solo ? 1 : 2] || (BG[solo ? 1 : 2] = buildBackground(solo));
    ctx.drawImage(bg.cv, 0, 0, W, H);
    if (!(state.input === "camera" && cam.camReady && settings.videoMode === "fondo")) drawSign(lay(0).gap, now);   // sin monitor de vídeo: cartel
    for (const s of I.splats) {   // charquitos
      const f = FLAVORS[s.v]; ctx.globalAlpha = Math.min(1, (3 - s.t) * 1.2) * 0.9; ctx.fillStyle = f.c;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, 24 * s.s, 7 * s.s, 0, 0, Math.PI * 2); ctx.arc(s.x - 16 * s.s, s.y + 3, 6 * s.s, 0, Math.PI * 2); ctx.arc(s.x + 19 * s.s, s.y + 1, 5 * s.s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.ellipse(s.x - 6, s.y - 2, 7 * s.s, 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const p of plist()) drawStation(p, I.st[p.id], lay(p.id), now);
    for (const d of I.drops) { ctx.fillStyle = d.c; ctx.beginPath(); ctx.ellipse(d.x, d.y, 3, 4.5, 0, 0, Math.PI * 2); ctx.fill(); }
    for (const f of I.fall) { if (isTop(f.v)) { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a); drawItemIcon(f.v, 0, 0, 0.8); ctx.restore(); } else spr(SCOOPS[f.v], f.x, f.y, 0.9, f.a * 0.3); }
    for (const p of plist()) drawCursors(p, I.st[p.id], lay(p.id), now);
  },
  stat: (p) => { const n = (k, a, b) => `${G(p, k)} ${G(p, k) === 1 ? a : b}`;
    return `${n("served", "helado", "helados")} · ${n("perfect", "perfecto", "perfectos")} · racha ×${G(p, "best")}${G(p, "perdidos") ? ` · ${n("perdidos", "se fue", "se fueron")}` : ""}`; },
};

// =============================================================================
// DIBUJO DE CADA PUESTO
// =============================================================================
const ease = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const pop = (t) => { t = clamp(t, 0, 1); return 1 + Math.sin(t * Math.PI) * 0.25 * (1 - t) - (1 - t) * (1 - t) * 0.9; };   // aparece con rebote
function moodOf(cu) {
  if (cu.ph === "happy" || cu.ph === "served") return 0;
  if (cu.ph === "sad" || cu.frown > 0) return 3;
  return cu.pat / cu.patMax > 0.45 ? 1 : 2;
}
function drawStation(p, S, L, now) {
  const kid = isKid(p.id), cu = S.cust, w = L.win;
  // cliente en la ventana (entra y sale por el lado de fuera)
  if (cu) {
    const off = cu.ph === "in" ? (1 - ease(cu.t / 0.4)) : cu.ph === "out" ? ease(cu.t / 0.35) : 0;
    const x = L.cust.x - off * 150 * L.dir, bob = Math.sin(now * (cu.ph === "happy" ? 12 : 3)) * (cu.ph === "happy" ? 4 : 1.5);
    ctx.save(); rrect(w.x0 + 3, w.y0 + 3, w.x1 - w.x0 - 6, w.y1 - w.y0 - 3, 8); ctx.clip();
    groundShadow(x, L.cust.y + 6, 36, 7, 0.22);
    spr(CUSTOMERS[cu.sp][moodOf(cu)], x, L.cust.y + 4 + bob);
    if (cu.ph === "happy" && cu.hold) drawIce(x + 34 * L.dir, L.cust.y - 46 + bob, cu.hold, 0.42);
    ctx.restore();
    if (cu.ph === "happy") for (let i = 0; i < 3; i++) { const t = (now * 0.8 + i / 3) % 1; ctx.globalAlpha = 1 - t; txt("❤", x + (i - 1) * 22, L.cust.y - 95 - t * 30, 16, "#f43f5e"); ctx.globalAlpha = 1; }
  }
  drawBubble(p, S, L, now);
  // pistas: qué tarrina toca (peques siempre; mayores, en los dos primeros pedidos)
  const hint = cu && (cu.ph === "in" || cu.ph === "wait") && !S.wrong && (kid || S.served < 2) ? cu.order[progress(cu.order, S.cone, false).next] : undefined;
  for (const s of L.src) {
    const hov = S.cur.some((c) => c.vis && c.hold === null && c.src === s);
    if (s.v === hint) {
      const b = Math.sin(now * 6) * 5;
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 4; ctx.globalAlpha = 0.6 + Math.sin(now * 6) * 0.3;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 6, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = "#facc15"; ctx.strokeStyle = "#a16207"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - s.r - 6 + b); ctx.lineTo(s.x - 11, s.y - s.r - 22 + b); ctx.lineTo(s.x + 11, s.y - s.r - 22 + b); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (hov) { ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 2, 0, Math.PI * 2); ctx.stroke(); }
  }
  // cucurucho (con bamboleo y "aplastado" de la última bola) o el nuevo apareciendo
  const sq = Math.exp(-(now - S.land) * 9), k = pop(S.coneT / 0.3);
  if (k > 0.02) drawIce(L.cone.x, L.cone.y + (1 - k) * 40, S.cone, k, now, S.wob, sq);
  if (S.cone.length || S.wrong) {   // marcador de la pila: dónde soltar la siguiente
    const top = L.cone.y + scoopY(nScoops(S.cone)) - (S.cone.length ? 0 : 14);
    if (S.cur.some((c) => c.vis && c.hold !== null)) { ctx.strokeStyle = S.wrong ? "#f87171" : "rgba(255,255,255,0.9)"; ctx.setLineDash([6, 6]); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(L.cone.x, top, SCOOP_R + 4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  } else if (S.cur.some((c) => c.vis && c.hold !== null)) { ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.setLineDash([6, 6]); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(L.cone.x, L.cone.y - 12, SCOOP_R + 4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  if (S.wrong) {   // ✗ sobre el helado y papelera que late
    const y = L.cone.y + scoopY(Math.max(0, nScoops(S.cone) - 1)) - 10, a = 0.75 + Math.sin(now * 10) * 0.25;
    ctx.globalAlpha = a; ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 8; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(L.cone.x - 18, y - 18); ctx.lineTo(L.cone.x + 18, y + 18); ctx.moveTo(L.cone.x + 18, y - 18); ctx.lineTo(L.cone.x - 18, y + 18); ctx.stroke(); ctx.globalAlpha = 1;
    const s = 1 + Math.sin(now * 8) * 0.08;
    ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(L.bin.x, L.bin.y + 4, (L.bin.r + 10) * s, 0, Math.PI * 2); ctx.stroke();
    txt("¡TÍRALO!", L.bin.x, L.bin.y - 44 - Math.abs(Math.sin(now * 5)) * 4, 13, "#dc2626", "center", 900);
  }
  for (const c of S.cur) if (c.vis && c.binT > 0) { ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(L.bin.x, L.bin.y + 4, L.bin.r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c.binT / BIN_HOLD[fingersAvail(p) ? 0 : 1]); ctx.stroke(); }
  // vuelos: al cliente (en arco) o a la papelera
  if (S.serve) {
    const t = ease(S.serve.t), x0 = L.cone.x, y0 = L.cone.y, x1 = L.cust.x + 34 * L.dir, y1 = L.cust.y - 46;
    const fx = x0 + (x1 - x0) * t, fy = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 90;
    groundShadow(fx, y0 + 40 + (y1 - y0) * t, 30 * (1 - t * 0.5), 7, 0.2 * (1 - t));
    drawIce(fx, fy, S.serve.items, 1 - t * 0.58);
    sparkle(fx + Math.sin(now * 20) * 16, fy - 40 + Math.cos(now * 17) * 14, 6 + 4 * Math.sin(now * 25), "#fde047", 0.9 * (1 - t));
    if (Math.random() < 0.5) burst(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 90 - 30, "#fde047", 1, 80);
  }
  if (S.toss) {
    const t = S.toss.t, x = L.cone.x + (L.bin.x - L.cone.x) * t, y = L.cone.y + (L.bin.y - 30 - L.cone.y) * t - Math.sin(t * Math.PI) * 100;
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 5 * L.dir); drawIce(0, 0, S.toss.items, 1 - t * 0.6); ctx.restore();
  }
  // racha
  if (S.streak >= 2) {
    const bx = L.cone.x + 56 * L.dir, by = L.cone.y + 44;
    ctx.fillStyle = "rgba(255,255,255,0.85)"; rrect(bx - 34, by - 13, 68, 24, 12); ctx.fill();
    txt(`🔥 ×${S.streak}`, bx, by + 5, 14, "#ea580c", "center", 900);
  }
}
function drawBubble(p, S, L, now) {
  const cu = S.cust; if (!cu || cu.ph === "out") return;
  const b = L.bub, w = b.x1 - b.x0, hh = b.y1 - b.y0, near = L.dir > 0 ? b.x0 : b.x1;
  const appear = cu.ph === "in" ? ease(cu.t / 0.4) : 1;
  ctx.save(); ctx.globalAlpha = appear;
  ctx.fillStyle = "rgba(0,0,0,0.14)"; rrect(b.x0 + 3, b.y0 + 4, w, hh, 14); ctx.fill();
  panel(b.x0, b.y0, w, hh, 14, "#ffffff", "#f1f5f9");
  ctx.fillStyle = "#f8fafc"; ctx.beginPath(); ctx.moveTo(near, b.y0 + 34); ctx.lineTo(near - 14 * L.dir, b.y0 + 50); ctx.lineTo(near, b.y0 + 56); ctx.fill();   // piquito hacia el cliente
  ctx.strokeStyle = p.color; ctx.lineWidth = 2.5; rrect(b.x0, b.y0, w, hh, 14); ctx.stroke();
  if (cu.ph === "happy" || cu.ph === "served" || cu.ph === "sad") {
    const msg = cu.ph === "sad" ? (isKid(p.id) ? "¡Hasta luego!" : "¡Qué lento! 😤") : ["¡Gracias! 💖", "¡Ñam, ñam!", "¡Riquísimo!", "¡Qué bueno!"][cu.sp % 4];
    txt(msg, b.x0 + w / 2, b.y0 + hh / 2 + 9, 24, cu.ph === "sad" ? "#dc2626" : "#db2777", "center", 900);
    ctx.restore(); return;
  }
  const order = cu.order, { done, next } = progress(order, S.cone, S.wrong);
  // dibujo del helado pedido (en pequeño) junto al piquito
  const ih = iceHeight(order), k = Math.min(0.52, (hh - 12) / ih), ix = near + 34 * L.dir;
  drawIce(ix, b.y1 - 6 - 86 * k, order, k);
  // fila de piezas, de abajo (izquierda) a arriba (derecha)
  const ax0 = L.dir > 0 ? b.x0 + 70 : b.x0 + 12, ax1 = L.dir > 0 ? b.x1 - 12 : b.x1 - 70, n = order.length;
  const sp = Math.min(50, (ax1 - ax0) / n), x0 = ax0 + sp / 2, cy = b.y0 + 34, nS = nScoops(order);
  for (let i = 0; i < n; i++) {
    const x = x0 + i * sp, v = order[i];
    if (i === nS && nS) txt("+", x - sp / 2, cy + 6, 16, "#94a3b8", "center", 900);
    if (i === next && !S.wrong) { ctx.fillStyle = "rgba(250,204,21,0.35)"; ctx.beginPath(); ctx.arc(x, cy, 21 + Math.sin(now * 7) * 2, 0, Math.PI * 2); ctx.fill(); }
    if (done[i]) { ctx.fillStyle = "rgba(34,197,94,0.22)"; ctx.beginPath(); ctx.arc(x, cy, 19, 0, Math.PI * 2); ctx.fill(); }   // hecho: fondo verde (colores intactos)
    drawItemIcon(v, x, cy, 0.44);
    if (done[i]) { ctx.fillStyle = "#16a34a"; ctx.beginPath(); ctx.arc(x + 12, cy + 10, 8, 0, Math.PI * 2); ctx.fill(); txt("✔", x + 12, cy + 14.5, 11, "#fff", "center", 900); }
    if (i < nS) txt(String(i + 1), x - sp / 2 + 6, cy - 12, 10, "#94a3b8", "center", 800);
  }
  // texto: lo siguiente (o el aviso)
  const tx = (ax0 + ax1) / 2, m = S.msg;
  if (m) txt(m.text, tx, b.y1 - 18, 13, m.color, "center", 900);
  else if (S.wrong) txt("¡Mal! Tíralo a la papelera", tx, b.y1 - 18, 13, "#dc2626", "center", 900);
  else if (next >= 0) {
    const v = order[next];
    txt(next < nS ? `${next === 0 ? "Primero" : "Ahora"}: ${itemName(v)}` : `Encima: ${itemName(v)}`, tx, b.y1 - 18, 14, isTop(v) ? "#7c2d12" : FLAVORS[v].ink, "center", 900);
  }
  // paciencia del cliente
  const f = clamp(cu.pat / cu.patMax, 0, 1), bw = ax1 - ax0;
  ctx.fillStyle = "#e5e7eb"; rrect(ax0, b.y1 - 10, bw, 5, 3); ctx.fill();
  ctx.fillStyle = f > 0.5 ? "#22c55e" : f > 0.25 ? "#f59e0b" : "#ef4444"; rrect(ax0, b.y1 - 10, Math.max(4, bw * f), 5, 3); ctx.fill();
  ctx.restore();
}
function drawCursors(p, S, L, now) {
  const kid = isKid(p.id), fingers = fingersAvail(p), R = kid ? 30 : 23;
  for (const c of S.cur) {
    if (!c.vis) continue;
    if (c.hold !== null) {   // la pieza va "colgando" de la mano
      const a = Math.sin(now * 7) * 0.08;
      groundShadow(c.x + 6, c.y + 44, 26, 7, 0.18);
      if (isTop(c.hold)) { ctx.save(); ctx.translate(c.x, c.y + 6); ctx.rotate(a); drawItemIcon(c.hold, 0, 0, 0.85); ctx.restore(); }
      else spr(SCOOPS[c.hold], c.x, c.y + 12, 1, a);
    }
    // mano abierta = anillo · mano cerrada = pelotita sólida (c.gs suaviza la transición)
    ctx.fillStyle = p.color; ctx.globalAlpha = 0.16 + 0.3 * c.gs; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; if (c.gs > 0.05) { ctx.globalAlpha = c.gs; orb(c.x, c.y, R * (0.5 + 0.12 * c.gs), p.color, { shine: 0.5, rim: false }); ctx.globalAlpha = 1; }
    if (c.src && c.hold === null) glow(p.color, 14);
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(c.x, c.y, R + 2.5, 0, Math.PI * 2); ctx.stroke();
    if (c.gs < 0.5) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, Math.PI * 2); ctx.fill(); }
    const prog01 = c.hold === null ? (fingers ? 0 : c.dwell / (kid ? DWELL_KID : DWELL)) : c.relT / (fingers ? 0.6 : 0.25);
    if (prog01 > 0) { ctx.strokeStyle = "#fde047"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(c.x, c.y, R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, prog01)); ctx.stroke(); }
    if (!SOLO()) txt(`J${p.id + 1}`, c.x, c.y - R - 6, 11, p.color, "center", 900);
  }
}
function drawSign(g, now) {   // cartel en el hueco del monitor cuando no hay vídeo
  const cx = (g.x0 + g.x1) / 2, cy = g.y0 + 18;
  ctx.fillStyle = "#3b2a4d"; rrect(g.x0 + 4, g.y0 + 4, g.x1 - g.x0 - 8, g.y1 - g.y0, 12); ctx.fill();
  drawIce(cx, cy + 62 + Math.sin(now * 2) * 3, [0, 3, 5, 12], 0.62, now, 0.15);
  txt("HELADERÍA", cx - 70, cy + 60, 15, "#fbcfe8", "center", 900); txt("EXPRESS", cx + 70, cy + 60, 15, "#a5f3fc", "center", 900);
  txt(SOLO() ? "¡Bate tu récord!" : "¡Sirve más que tu rival!", cx, g.y1 - 34, 12, "rgba(255,255,255,0.7)", "center", 700);
}
