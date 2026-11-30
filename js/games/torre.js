import { CONFIG, H, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, SOLO } from "../core/settings.js";
import { addScore, players, state } from "../core/state.js";
import { sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { drawResult, glow, groundShadow, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { fingersAvail } from "../input/tracking.js";
import { test } from "../input/test-input.js";
import { endRound } from "../core/flow.js";
import { checkAbsent, drawTurnBanner, G, inc, makeTurns, mapRect, nextTurn } from "./helpers.js";
import { BH, blockAt, BW, drawTable, FLOOR, NVAR, PITCH, TABLE_HW } from "./torre-art.js";

// =============================================================================
// JUEGO · TORRE TEMBLOROSA 🧱 (torre de bloques compartida, por turnos)
//   Vista lateral: cada piso son 3 bloques (izquierda, centro, derecha). Se coge uno con pinza, se saca
//   deslizándolo de lado (hacia ti: se dibuja delante y algo más grande) y se coloca en un hueco de arriba.
//   Coordenadas "locales" de la torre: x = 0 en el eje, y = 0 en la mesa y hacia arriba negativo (px a escala 1).
//   Estabilidad = estática (centro de masas de lo de encima dentro del apoyo de cada piso) + dinámica
//   (balanceo θ: muelle amortiguado que excitan los tirones, el tirar en vertical y las colocaciones torpes).
// =============================================================================
const TX = W / 2, TOP_Y = 150;                       // eje de la torre · tope superior (bajo el rótulo del turno)
const OUT = BW * 1.3;                                // desplazamiento para que el bloque quede suelto
const WORK = { x0: TX - 250, x1: TX + 250, y0: 120, y1: FLOOR + 14 };   // zona de juego a la que se lleva el alcance de cada jugador
const K_SPRING = 30, DAMP = 2.4, CRIT0 = 0.075;      // balanceo: rigidez, amortiguación, umbral de caída de una torre entera
const slotX = (k) => (k - 1) * PITCH;
const layerY = (j) => -(j + 0.5) * BH;
const turnSecs = (kid) => (kid ? 45 : 25);
const C2 = () => players.map((p) => p.color);

function newBlock(j) { return { own: false, v: Math.floor(rand(0, NVAR)), kind: j % 2 ? "veta" : "testa", f: rand(0.35, 1.3), by: -1, off: 0, ret: false, drop: 0, jx: rand(-1.2, 1.2), state: "in", x: 0, y: 0, vx: 0, vy: 0, a: 0 }; }
function build(S, n) {
  S.layers = Array.from({ length: n }, (_, j) => [newBlock(j), newBlock(j), newBlock(j)]);
  // unos pocos bloques "bailones" (fáciles) y otros muy apretados: se nota al empezar a tirar
  for (const L of S.layers) for (const b of L) { const r = Math.random(); if (r < 0.18) b.f = rand(0.2, 0.35); else if (r > 0.88) b.f = rand(1.5, 1.9); }
  S.th = 0; S.om = 0; S.held = null; S.pulled = null; S.loose = null; S.bodies = []; S.fall = null; S.sc = Math.min(1, (FLOOR - TOP_Y) / ((n + 1) * BH));
}
const startLayers = () => (SOLO() && isKid(0) ? 10 : 12);

// --- Estática: para cada piso j, el centro de masas de lo que tiene encima debe caer dentro de su apoyo ---
function statics(S) {
  const Ls = S.layers, n = Ls.length, tot = Math.max(1, Ls.reduce((s, L) => s + L.filter(Boolean).length, 0));
  let M = 0, X = 0, Y = 0, minM = 1e9, jM = 0, side = 1, minR = 9, jR = 0, lean = 0, thin = 0;
  for (let j = n - 1; j >= 0; j--) {
    if (M > 0) {
      let h0 = 1e9, h1 = -1e9;
      for (let k = 0; k < 3; k++) { const b = Ls[j][k]; if (b && Math.abs(b.off) / OUT < 0.7) { h0 = Math.min(h0, slotX(k) - BW / 2); h1 = Math.max(h1, slotX(k) + BW / 2); } }
      const com = X / M, hc = Math.max(BH * 0.5, Y / M - (j + 1) * BH);
      const m = h0 > h1 ? -PITCH * 3 : Math.min(com - h0, h1 - com), r = m / hc;
      if (m < minM) { minM = m; jM = j; side = h0 > h1 ? (com >= 0 ? 1 : -1) : com > (h0 + h1) / 2 ? 1 : -1; }
      if (r < minR) { minR = r; jR = j; }
      if (h0 <= h1) lean += ((com - (h0 + h1) / 2) / PITCH) * (M / tot);   // un bloque suelto arriba apenas inclina; un piso flojo abajo, sí
      if (m < PITCH) thin++;   // pisos "finos" (borde+centro o sólo centro): cada uno resta algo de aguante
    }
    for (let k = 0; k < 3; k++) if (Ls[j][k]) { M++; X += slotX(k); Y += (j + 0.5) * BH; }
  }
  return { minM, jM, side, minR, jR, lean, thin };
}
// Desplazamiento y giro de cada piso por el balanceo (más arriba, más se mueve)
function sway(S, j) {
  const n = S.layers.length, f = (j + 0.5) / Math.max(1, n), Ht = n * BH;
  return { dx: S.th * Ht * Math.pow(f, 1.5), a: S.th * 1.5 * Math.sqrt(f) };
}
const lockFrom = (S) => { const n = S.layers.length, top = S.layers[n - 1]; return top.every(Boolean) ? n - 1 : n - 2; };   // pisos de arriba: no se tocan
function ghosts(S) {
  const n = S.layers.length, top = S.layers[n - 1];
  if (top.every(Boolean)) return [0, 1, 2].map((k) => ({ j: n, k }));
  return [0, 1, 2].filter((k) => !top[k]).map((k) => ({ j: n - 1, k }));
}
function nearestGhost(S, b, kid) {   // hueco de arriba al que "se pega" el bloque (imán; más grande para peques)
  const n = S.layers.length; let best = null, bd = PITCH * (kid ? 1.6 : 0.85);
  for (const g of ghosts(S)) { const d = hyp(b.x - slotX(g.k) - sway(S, Math.min(g.j, n - 1)).dx, b.y - layerY(g.j)); if (d < bd) { bd = d; best = g; } }
  return best;
}
const toLoc = (S, x, y) => ({ x: (x - TX) / S.sc, y: (y - FLOOR) / S.sc });

// --- Punteros del jugador del turno (cámara: manos llevadas a la zona de juego; prueba: ratón / teclado) ---
function pointers(S, p, now, dt) {
  const out = [];
  if (state.input === "test") {
    if (p.id === 0) { const h = players[0].hands[1]; if (test.mIn) out.push({ key: "m", x: test.mx, y: test.my, grab: h.grab, fresh: h.grab && now - h.grabT < CONFIG.GRAB_WINDOW }); }
    else if (!SOLO()) { const h = players[1].hands[0]; out.push({ key: "k", x: S.kc.x, y: S.kc.y, grab: h.grab, fresh: h.grab && now - h.grabT < CONFIG.GRAB_WINDOW }); }
  } else for (const k of [0, 1]) {
    const h = p.hands[k]; if (!h.visible) continue;
    const m = mapRect(p.id, h, WORK);
    out.push({ key: k, x: m.x, y: m.y, grab: h.grab, fresh: h.grab && now - h.grabT < CONFIG.GRAB_WINDOW });
  }
  for (const q of out) {   // velocidad (px de pantalla/s) a partir de la posición anterior del mismo puntero
    const pv = S.pv[q.key];
    if (pv && state.input === "camera" && dt > 0) {   // suavizado adaptativo: más firme parado (quita el temblor), más ágil al moverse
      const sp = hyp(q.x - pv.x, q.y - pv.y) / dt, tau = clamp(0.08 - sp / 9000, 0.012, 0.08), a = 1 - Math.exp(-dt / tau);
      q.x = pv.x + (q.x - pv.x) * a; q.y = pv.y + (q.y - pv.y) * a;
    }
    q.vx = pv ? (q.x - pv.x) / dt : 0; q.vy = pv ? (q.y - pv.y) / dt : 0;
    if (pv) { q.vx = pv.vx + (q.vx - pv.vx) * 0.4; q.vy = pv.vy + (q.vy - pv.vy) * 0.4; }
    q.l = toLoc(S, q.x, q.y);
  }
  S.pv = Object.fromEntries(out.map((q) => [q.key, q]));
  return out;
}
// ¿Qué bloque hay bajo el puntero? (el sacado a medias va delante; el suelto, antes que nada)
function hitTest(S, q, kid) {
  const pad = kid ? 10 : 4, l = q.l, b0 = S.loose;
  if (b0 && Math.abs(l.x - b0.x) < BW / 2 + pad + 6 && Math.abs(l.y - b0.y) < BH / 2 + pad + 6) return { b: b0, loose: true };
  const lock = lockFrom(S); let best = null;
  for (let j = 0; j < S.layers.length; j++) {
    if (Math.abs(l.y - layerY(j)) > BH / 2 + pad * 0.5) continue;
    const { dx } = sway(S, j);
    for (let k = 0; k < 3; k++) {
      const b = S.layers[j][k]; if (!b) continue;
      if (Math.abs(l.x - dx - slotX(k) - b.off) < BW / 2 + pad && (!best || b === S.pulled)) best = { b, j, k, locked: j >= lock };
    }
  }
  return best;
}

function kick(S, amt) { S.om += (Math.random() < 0.5 ? -1 : 1) * amt; }
const knock = (v = 1) => { tone(rand(470, 560), 0.05, "triangle", 0.13 * v); tone(rand(210, 250), 0.07, "sine", 0.1 * v); };
function topple(S, dir, jf) {
  const T = S.T, n = S.layers.length;
  const piv = { x: dir * PITCH * 1.5, y: -(jf + 1) * BH };
  for (let j = jf + 1; j < n; j++) {
    const { dx, a } = sway(S, j);
    S.layers[j].forEach((b, k) => { if (!b) return; const x = slotX(k) + b.off; b.x = dx + x * Math.cos(a); b.y = layerY(j) + x * Math.sin(a); b.a = a; S.bodies.push(b); });
  }
  if (S.loose && S.loose.state !== "table") S.bodies.push(S.loose);
  for (let j = 0; j <= jf && j < n; j++) S.layers[j].forEach((b, k) => { if (b && b === S.pulled) { const { dx } = sway(S, j); b.x = dx + slotX(k) + b.off; b.y = layerY(j); b.a = 0; b.own = true; b.vx = Math.sign(b.off || 1) * 160; b.vy = -60; b.va = rand(-4, 4); S.bodies.push(b); S.layers[j][k] = null; } });
  for (const b of S.bodies) { b.rx = b.x - piv.x; b.ry = b.y - piv.y; b.a0 = b.a; b.state = "fly"; b.hits = 0; }   // (own: sale por su cuenta, sin el vuelco)
  S.layers.length = Math.max(1, jf + 1);
  S.held = null; S.pulled = null; if (S.loose && S.loose.state !== "table") S.loose = null;
  S.fall = { dir, piv, t: 0, released: false }; S.th = 0; S.om = 0;
  T.phase = "fall"; T.t = 0;
  const p = players[T.cur], kid = isKid(p.id), o = players[1 - T.cur];
  S.fallen = { by: p.id, kid };
  inc(p, "falls");
  S.res = kid ? "¡PATAPUM! 🧱 ¡Otra vez!" : SOLO() ? "¡PATAPUM! 🧱" : `¡${p.name} ha tirado la torre!`;
  if (!SOLO() && state.mode === "playing") {
    const bonus = kid ? 2 : 5; addScore(o, bonus);
    popup(o.id ? W - 120 : 120, 90, `+${bonus} ¡aguantó!`, o.color, 22);
  }
  sfx.smash(); state.shake = Math.max(state.shake, 0.18);
  for (let i = 0; i < 6; i++) tone(rand(300, 650), 0.05, "triangle", 0.07, 0, 0.12 + i * 0.07);
}
function stepBodies(S, dt) {
  const F = S.fall; if (!F) return;
  F.t += dt;
  if (!F.released) {   // primero se vuelca entera, como un solo bloque, alrededor del borde del piso que falló
    const phi = F.dir * 4.5 * F.t * F.t, c = Math.cos(phi), s = Math.sin(phi);
    for (const b of S.bodies) if (!b.own) { b.x = F.piv.x + b.rx * c - b.ry * s; b.y = F.piv.y + b.rx * s + b.ry * c; b.a = b.a0 + phi; }
    if (F.t > 0.38) {
      F.released = true; const w = F.dir * 9 * F.t;
      for (const b of S.bodies) if (!b.own) { const rx = b.x - F.piv.x, ry = b.y - F.piv.y; b.vx = -w * ry + rand(-70, 70); b.vy = w * rx + rand(-90, 30); b.va = w * rand(0.5, 1.5); }
    }
  }
  const edge = TABLE_HW / S.sc, stubTop = -S.layers.length * BH, stubHW = PITCH * 1.5;   // lo que queda en pie: una caja sólida
  for (const b of S.bodies) {
    if (!F.released && !b.own) continue;
    const py = b.y;
    b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
    const ext = (BW / 2) * Math.abs(Math.sin(b.a)) + (BH / 2) * Math.abs(Math.cos(b.a)), exx = (BW / 2) * Math.abs(Math.cos(b.a)) + (BH / 2) * Math.abs(Math.sin(b.a));
    if (Math.abs(b.x) < stubHW + exx * 0.6 && b.y + ext > stubTop) {
      if (py + ext <= stubTop + 2 && b.vy > 0) { b.y = stubTop - ext; b.vy = -b.vy * 0.25; b.vx *= 0.8; b.va *= 0.6; }   // cae encima del resto
      else { b.x = (b.x < 0 ? -1 : 1) * (stubHW + exx * 0.6); b.vx = (b.x < 0 ? -1 : 1) * Math.abs(b.vx) * 0.4; }      // resbala por el lado
    }
    if (Math.abs(b.x) < edge && b.y + ext > 0 && b.vy > 0 && b.y < BH) {   // rebota en la mesa
      if (b.vy > 220 && b.hits < 2) { b.hits++; if (Math.random() < 0.5) knock(0.6); burst(TX + b.x * S.sc, FLOOR, "#c79559", 4, 140); }
      b.y = -ext; b.vy = -b.vy * 0.28; b.vx *= 0.7; b.va *= 0.5;
      if (Math.abs(b.vy) < 60) { b.vy = 0; const q = Math.round(b.a / (Math.PI / 2)) * (Math.PI / 2); b.a += (q - b.a) * Math.min(1, dt * 10); b.va *= 0.8; b.vx *= 0.9; }
    }
  }
  S.bodies = S.bodies.filter((b) => b.y < (H + 80 - FLOOR) / S.sc);
}

function endTurnCleanup(S) {   // el bloque a medio sacar vuelve a su sitio; el suelto se coloca solo arriba
  if (S.pulled) { S.pulled.ret = true; S.pulled = null; }
  if (S.held && S.held.mode === "pull") S.held.b.ret = true;
  S.held = null;
  if (S.loose) { const g = ghosts(S)[0]; placeAt(S, S.loose, g, -1); S.loose = null; }
}
function placeAt(S, b, g, by) {
  if (g.j >= S.layers.length) S.layers.push([null, null, null]);
  S.layers[g.j][g.k] = b; Object.assign(b, { state: "in", off: 0, ret: false, drop: 14, by, kind: g.j % 2 ? "veta" : "testa", jx: rand(-1.5, 1.5) });
}
function newTurn(S) { const T = S.T; S.held = null; S.dwell = 0; S.dwellB = null; S.left = turnSecs(isKid(T.cur)); S.placed = false; S.hint = ""; S.hover = null; }

export const TowerGame = {
  name: "Torre Temblorosa", emoji: "🧱", hands: "custom", layout: "monitor", monitorAt: "left", untimed: true,
  desc: "Torre de bloques compartida y por turnos: haz pinza 🤏 sobre un bloque, sácalo despacio y sin tirones y llévalo a un hueco de arriba abriendo la mano. +1 por bloque. Si la torre se cae en tu turno, pierdes y el otro gana +5. En solitario: ¿cuántos bloques mueves antes de que caiga?",
  tip: "Pinza 🤏 sobre un bloque · sácalo despacio · ábrela en un hueco de arriba",
  testHint: "MODO PRUEBA · J1: clic sobre un bloque, arrastra despacio y suelta arriba · J2: flechas + Espacio",
  reset() {
    const S = (state.torre = { T: makeTurns(SOLO() ? (isKid(0) ? 20 : 60) : 10), layers: [], th: 0, om: 0, th0: 0, crit: CRIT0, meter: 1, sc: 1,
                                held: null, pulled: null, loose: null, bodies: [], fall: null, fallen: null, survived: false, res: "", left: 25,
                                pv: {}, ptrs: [], kc: { x: TX + 160, y: H / 2 + 40 }, dwell: 0, dwellB: null, placeT: 0, openT: 0, lostT: 0,
                                fx: [], noGrab: 0, creakT: 0, warnT: 0, hint: "", hover: null, snap: null, placed: false, st: null });
    build(S, startLayers()); newTurn(S);
  },
  hudCenter() { const T = state.torre.T; return { text: SOLO() ? `BLOQUE ${T.shots[0] + 1}` : `RONDA ${Math.min(T.max, T.shots[T.cur] + 1)}/${T.max}`, color: players[T.cur].color }; },
  overTitle() {
    const S = state.torre, [a, b] = players;
    if (SOLO()) return `🧱 Torre Temblorosa · ${a.score} bloque${a.score === 1 ? "" : "s"}${S.fallen ? " · ¡patapum!" : ""}`;
    const win = a.score === b.score ? "¡Empate! 🤝" : `¡Gana ${a.score > b.score ? a.name : b.name}! 🏆`;
    return `${win} · ${S.fallen && !S.fallen.kid ? `${players[S.fallen.by].name} tiró la torre` : S.survived ? "¡la torre aguantó!" : "Torre Temblorosa"}`;
  },
  update(dt, now) {
    const S = state.torre, T = S.T;
    // animaciones que siguen siempre: bloques que vuelven a su sitio, que se asientan, que caen; zoom
    for (const L of S.layers) for (const b of L) if (b) { b.drop = Math.max(0, b.drop - dt * 90); if (b.ret) { const s = Math.sign(b.off), m = Math.max(0, Math.abs(b.off) - dt * 260); b.off = s * m; if (!m) b.ret = false; } }
    const lb = S.loose;
    if (lb && lb.state === "air") {   // soltado fuera de un hueco: cae a la mesa (y se puede volver a coger)
      lb.vy += 1500 * dt; lb.y += lb.vy * dt;
      const side = PITCH * 1.5 + BW / 2 + 8;   // encima de la torre: resbala hacia un lado (no se queda flotando ni la atraviesa)
      if (Math.abs(lb.x) < side) lb.x += (lb.x < 0 ? -1 : 1) * Math.min(side - Math.abs(lb.x), 700 * dt);
      lb.x = clamp(lb.x, -TABLE_HW / S.sc + BW / 2, TABLE_HW / S.sc - BW / 2);
      if (lb.y > -BH / 2) { lb.y = -BH / 2; if (lb.vy > 200) { knock(0.7); kick(S, 0.012); } lb.vy = 0; lb.state = "table"; }
      lb.a *= 0.9;
    }
    stepBodies(S, dt);
    for (const f of S.fx) f.life -= dt;
    S.fx = S.fx.filter((f) => f.life > 0);
    const tsc = Math.min(1, (FLOOR - TOP_Y) / ((S.layers.length + 1.2) * BH));
    S.sc += (tsc - S.sc) * Math.min(1, dt * 3);
    if (state.input === "test" && !SOLO()) {   // J2 en modo prueba: cursor propio (más lento al deslizar un bloque: control fino)
      const k = test.keys, sp = (S.held && S.held.mode === "pull" ? 170 : 430) * dt;
      if (k.has("ArrowLeft") || k.has("KeyA")) S.kc.x -= sp;
      if (k.has("ArrowRight") || k.has("KeyD")) S.kc.x += sp;
      if (k.has("ArrowUp") || k.has("KeyW")) S.kc.y -= sp;
      if (k.has("ArrowDown") || k.has("KeyS")) S.kc.y += sp;
      S.kc.x = clamp(S.kc.x, 20, W - 20); S.kc.y = clamp(S.kc.y, 90, H - 20);
    }
    if (T.phase === "done") return;
    const p = players[T.cur], kid = isKid(p.id);
    T.t += dt;
    S.ptrs = pointers(S, p, now, dt);
    if (T.phase === "fall") {
      if (T.t > 3.0) {
        S.res = "";
        if (S.fallen.kid) {   // un peque nunca "pierde": se vuelve a montar y se sigue
          build(S, startLayers()); popup(TX, H / 2, "¡A montarla otra vez! 🧱", "#fde047", 24); sfx.heart();
          if (nextTurn(T)) newTurn(S);
        } else { T.phase = "done"; if (state.mode === "playing") endRound(); }
      }
      return;
    }
    // --- balanceo (muelle amortiguado) + estática ---
    const st = (S.st = statics(S)), kidM = kid ? 1.6 : 1;
    S.crit = CRIT0 * Math.pow(clamp(st.minR / 0.57, 0.3, 1.4), 0.3) * Math.max(0.55, 1 - 0.035 * st.thin) * kidM;
    S.th0 = clamp(st.lean * 0.012, -0.35 * S.crit, 0.35 * S.crit);
    for (let i = 0; i < 2; i++) { const h = dt / 2; S.om += (-K_SPRING * (S.th - S.th0) - DAMP * S.om) * h; S.th += S.om * h; }
    if (st.minR < 0.25) S.om += rand(-1, 1) * 0.25 * (0.25 - st.minR) * dt * 60 * dt;   // torre muy fina: cruje sola
    const amp = hyp(S.th - S.th0, S.om / Math.sqrt(K_SPRING)) + Math.abs(S.th0);
    S.meter += (clamp(1 - amp / S.crit, 0, 1) - S.meter) * Math.min(1, dt * 8);
    if (S.meter < 0.28 && now > S.warnT) { S.warnT = now + 0.7; tone(190, 0.12, "square", 0.04, 150); }
    if (st.minM < (kid ? -0.6 * PITCH : 0)) { topple(S, st.side, st.jM); return; }
    if (Math.abs(S.th) > S.crit) { topple(S, Math.sign(S.th) || 1, st.jR); return; }

    if (T.phase === "ready") { if (T.t > 0.9) { T.phase = "play"; T.t = 0; } return; }
    if (T.phase === "settle") {
      if (T.t > 1.1) {
        if (S.placed && state.mode === "playing") { addScore(p, 1); inc(p, "moved"); popup(TX + (p.id ? 150 : -150), FLOOR + layerY(S.layers.length - 1) * S.sc + 40, "+1 ¡bien colocado!", p.color, 20); sfx.pass(); }
        const last = !SOLO() && T.shots[T.cur] + 1 >= T.max && T.shots[1 - T.cur] >= T.max;
        if (last && state.mode === "playing") { S.survived = true; for (const q of players) addScore(q, 3); popup(TX, H / 2, "¡La torre aguantó! +3 a cada uno", "#fde047", 24); sfx.win(); }
        if (nextTurn(T)) newTurn(S);
      }
      return;
    }
    // --- fase "play": coger, sacar, llevar y colocar ---
    const cur = T.cur;
    checkAbsent(T, dt);
    if (T.cur !== cur || T.phase !== "play") { endTurnCleanup(S); newTurn(S); return; }
    S.left -= dt;
    if (S.left <= 0) {   // ¡tiempo! la torre se sacude y pasa el turno (sin punto)
      popup(TX, TOP_Y + 30, "⏰ ¡Tiempo! La torre tiembla…", "#fbbf24", 22); sfx.wrong();
      endTurnCleanup(S); kick(S, 0.5 * S.crit * Math.sqrt(K_SPRING) * (kid ? 0.5 : 1));
      S.placed = false; T.phase = "settle"; T.t = 0; return;
    }
    const fingers = fingersAvail(p), H0 = S.held;
    S.hint = ""; S.hover = null;
    if (!H0 || H0.mode !== "carry") S.snap = null;
    if (!H0) {
      S.lostT = 0; S.openT = 0;
      let target = null, tq = null;
      for (const q of S.ptrs) { const t = hitTest(S, q, kid); if (t) { target = t; tq = q; if (q.fresh) break; } }
      if (target) {
        S.hover = target;
        if (target.locked) S.hint = "🔒 Los dos pisos de arriba no se tocan";
        else if (S.loose && target.b !== S.loose) S.hint = "Primero coloca arriba el bloque que sacaste";
        else {
          let take = false;
          if (fingers) take = tq.fresh && now > S.noGrab;
          else { if (S.dwellB !== target.b) { S.dwellB = target.b; S.dwell = 0; } if (hyp(tq.vx, tq.vy) < 120) S.dwell += dt; else S.dwell = Math.max(0, S.dwell - dt); take = S.dwell >= (kid ? 0.5 : 0.75); }
          if (take) {
            const b = target.b; S.dwell = 0; S.dwellB = null;
            if (target.loose) { S.held = { b, key: tq.key, mode: "carry", gdx: tq.l.x - b.x, gdy: tq.l.y - b.y }; b.state = "carry"; }
            else {
              if (S.pulled && S.pulled !== b) S.pulled.ret = true;
              const { dx } = sway(S, target.j); b.ret = false; S.pulled = b;
              S.held = { b, key: tq.key, mode: "pull", j: target.j, k: target.k, gdx: tq.l.x - dx - slotX(target.k) - b.off, gdy: tq.l.y - layerY(target.j) };
              // ¿sujeta la torre? (sin él, algún piso quedaría fuera de apoyo) → aviso al sacarlo
              S.layers[target.j][target.k] = null; S.held.danger = statics(S).minM < (kid ? -0.6 * PITCH : 0); S.layers[target.j][target.k] = b;
              S.held.feel = b.f < 0.6 ? 0 : b.f < 1.1 ? 1 : 2;
            }
            sfx.catch(); S.placeT = 0;
          }
        }
      } else { S.dwell = Math.max(0, S.dwell - dt); }
      return;
    }
    // sujetando un bloque
    const q = S.ptrs.find((x) => x.key === H0.key), b = H0.b;
    const letGo = () => {
      S.held = null; S.noGrab = now + 0.35;
      if (H0.mode === "pull") { if (Math.abs(b.off) < 8) { b.ret = true; S.pulled = null; } return; }
      const n = S.layers.length, g = S.snap = nearestGhost(S, b, kid);
      if (g) {
        const gx = slotX(g.k), err = Math.abs(b.x - gx) / PITCH, spd = q ? hyp(q.vx, q.vy) / S.sc : 0;
        placeAt(S, b, g, p.id); S.loose = null; knock();
        { const { dx } = sway(S, Math.min(g.j, n - 1)); for (let i = 0; i < 4; i++) S.fx.push({ x: TX + (dx + slotX(g.k)) * S.sc + rand(-BW * 0.5, BW * 0.5) * S.sc, y: FLOOR + layerY(g.j) * S.sc + rand(-6, 6), life: 0.5 + i * 0.08, max: 0.5 + i * 0.08, r: rand(6, 11) }); }
        kick(S, (0.02 + 0.12 * err + 0.00012 * spd) * (kid ? 0.5 : 1) * (0.7 + 0.3 * n / 12));
        S.placed = true; T.phase = "settle"; T.t = 0;
      } else { b.state = "air"; b.vy = 0; popup(TX + b.x * S.sc, FLOOR + (b.y - 20) * S.sc, "¡Se te cayó! Cógelo otra vez", "#fbbf24", 15); }
    };
    if (!q) { S.lostT += dt; if (S.lostT > 0.35) letGo(); return; }
    S.lostT = 0;
    if (fingers) { if (!q.grab) { S.openT += dt; if (S.openT > (state.input === "test" ? 0 : 0.17)) { letGo(); return; } } else S.openT = 0; }
    const n = S.layers.length, nM = 0.7 + 0.3 * n / 12, kM = kid ? 0.55 : 1;
    if (H0.mode === "pull") {
      const { dx } = sway(S, H0.j), base = dx + slotX(H0.k);
      const gap = q.l.x - H0.gdx - base - b.off, vdes = gap * 10, fr = b.f * (0.55 + 0.9 * (n - 1 - H0.j) / n);
      const vmax = 380 / fr, v = clamp(vdes, -vmax, vmax), dy = Math.abs(q.l.y - layerY(H0.j) - H0.gdy);
      const safe = 230 * (kid ? 1.6 : 1), tol = kid ? 40 : 22;
      b.off += v * dt;
      const q01 = Math.abs(b.off) / OUT;
      let F = fr * (0.0015 * Math.abs(v) + 0.014 * Math.max(0, Math.abs(vdes) - safe) + 0.012 * Math.max(0, dy - tol));
      if (H0.danger && q01 > 0.3) F += 0.25 * q01;   // el bloque que sujeta la torre: cada vez cruje más
      S.om += (Math.random() < 0.85 ? Math.sign(v || 1) : -Math.sign(v || 1)) * F * nM * kM * dt;
      if (Math.abs(v) > 40 && now > S.creakT) { S.creakT = now + 0.09; tone(rand(70, 100) + fr * 40, 0.07, "sawtooth", 0.022 + Math.min(0.03, F * 0.01)); }
      H0.tug = dy > tol; H0.fast = Math.abs(vdes) > safe;
      if (dy > (kid ? 140 : 90)) { popup(q.x, q.y - 24, "¡Se escurrió!", "#fbbf24", 15); kick(S, 0.08 * kM); S.held = null; S.noGrab = now + 0.4; return; }
      if (q01 >= 1) {   // ¡fuera! ahora se lleva libre hasta arriba (si sale de un tirón, el tirón se lo lleva la torre)
        const { a } = sway(S, H0.j), x = slotX(H0.k) + b.off;
        S.om += Math.sign(v || 1) * fr * Math.max(0, Math.abs(vdes) - safe) * 0.00015 * nM * kM;
        S.layers[H0.j][H0.k] = null; S.pulled = null; S.loose = b;
        Object.assign(b, { state: "carry", x: dx + x * Math.cos(a), y: layerY(H0.j) + x * Math.sin(a), off: 0, a: 0 });
        S.held = { b, key: q.key, mode: "carry", gdx: q.l.x - b.x, gdy: q.l.y - b.y };
        popup(q.x, q.y - 26, "¡Fuera! Ahora arriba ⬆", p.color, 16); sfx.catch();
      }
      return;
    }
    // llevando el bloque suelto: sigue al puntero; imán hacia el hueco más cercano
    const tx = q.l.x - H0.gdx * 0.9, ty = q.l.y - H0.gdy * 0.9, a = 1 - Math.exp(-20 * dt);
    H0.gdx *= 1 - Math.min(1, dt * 3); H0.gdy *= 1 - Math.min(1, dt * 3);   // el agarre se va centrando
    b.x += (tx - b.x) * a; b.y += (ty - b.y) * a; b.a = clamp(q.vx / 4000, -0.25, 0.25);
    const best = (S.snap = nearestGhost(S, b, kid));
    if (!fingers) { if (best && hyp(q.vx, q.vy) < 120) { S.placeT += dt; if (S.placeT > 0.55) letGo(); } else S.placeT = Math.max(0, S.placeT - dt); }
  },
  draw(now) {
    const S = state.torre, T = S.T, sc = S.sc, cols = C2(), n = S.layers.length, p = players[T.cur], kid = isKid(p.id), H0 = S.held;
    drawTable();
    const top = sway(S, n - 1).dx;   // sombra de la torre en la mesa
    groundShadow(TX + top * 0.3 * sc, FLOOR + 2, PITCH * 1.9 * sc, 6, 0.38);
    // huecos de arriba (fantasma)
    const play = T.phase === "play" || T.phase === "ready";
    if (play && !S.fall) {
      const strong = !!S.loose, pulse = 0.5 + 0.5 * Math.sin(now * 5);
      for (const g of ghosts(S)) {
        const { dx } = sway(S, Math.min(g.j, n - 1)), x = TX + (dx + slotX(g.k)) * sc, y = FLOOR + layerY(g.j) * sc, w = BW * sc, h = BH * sc, sn = S.snap && S.snap.j === g.j && S.snap.k === g.k;
        ctx.fillStyle = sn ? p.color : "#ffffff"; ctx.globalAlpha = sn ? 0.45 : strong ? 0.08 + pulse * 0.1 : 0.05;
        rrect(x - w / 2, y - h / 2, w, h, 4); ctx.fill();
        ctx.globalAlpha = sn ? 1 : strong ? 0.5 + pulse * 0.4 : 0.22; ctx.strokeStyle = sn ? p.color : "#fff"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        rrect(x - w / 2, y - h / 2, w, h, 4); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    // torre: cada piso con su desplazamiento y giro por el balanceo
    const lock = lockFrom(S);
    for (let j = 0; j < n; j++) {
      const { dx, a } = sway(S, j);
      ctx.save(); ctx.translate(TX + dx * sc, FLOOR + layerY(j) * sc); ctx.rotate(a);
      for (let k = 0; k < 3; k++) { const b = S.layers[j][k]; if (b && b !== S.pulled) blockAt(b, (slotX(k) + b.off + b.jx) * sc, -b.drop * sc, sc, cols); }
      if (j >= lock && play) { ctx.fillStyle = "rgba(15,10,30,0.22)"; ctx.fillRect(-PITCH * 1.5 * sc, -BH / 2 * sc, PITCH * 3 * sc, BH * sc); }
      ctx.restore();
    }
    if (play && n >= 2) txt("🔒", TX + (sway(S, n - 1).dx + PITCH * 1.5 + 14) * sc, FLOOR + ((layerY(lock) + layerY(n - 1)) / 2) * sc + 5, 13, "#fff");
    // bloque a medio sacar: delante, un poco más grande (sale hacia ti) y con sombra
    const pb = S.pulled;
    if (pb) {
      let j = -1, k = -1; S.layers.some((L, jj) => L.some((b, kk) => (b === pb ? ((j = jj), (k = kk), true) : false)));
      if (j >= 0) {
        const { dx, a } = sway(S, j), q01 = Math.min(1, Math.abs(pb.off) / OUT), s = sc * (1 + 0.12 * q01);
        ctx.save(); ctx.translate(TX + dx * sc, FLOOR + layerY(j) * sc); ctx.rotate(a);
        const x = (slotX(k) + pb.off) * sc, yy = 7 * q01 * sc;   // (hacia ti: algo más abajo y más grande; se ve el de detrás)
        ctx.fillStyle = "rgba(0,0,0,0.35)"; rrect(x - (BW * s) / 2 + 3, yy - (BH * s) / 2 + 5 * q01 + 2, BW * s, BH * s, 4); ctx.fill();
        blockAt(pb, x, yy, s, cols);
        if (H0 && H0.b === pb) {   // contorno según lo apretado que está (verde suelto · amarillo · rojo apretado) y aviso si sujeta la torre
          const danger = H0.danger && q01 > 0.25;
          ctx.strokeStyle = danger ? (Math.sin(now * 14) > 0 ? "#ef4444" : "#fde047") : ["#4ade80", "#fde047", "#f87171"][H0.feel];
          ctx.lineWidth = 3; rrect(x - (BW * s) / 2 - 2, yy - (BH * s) / 2 - 2, BW * s + 4, BH * s + 4, 5); ctx.stroke();
        }
        ctx.restore();
      }
    }
    // resalte del bloque bajo el puntero
    const hv = !H0 && S.hover;
    if (hv && !hv.loose && play) {
      const { dx, a } = sway(S, hv.j), ok = !hv.locked && !(S.loose && hv.b !== S.loose);
      ctx.save(); ctx.translate(TX + dx * sc, FLOOR + layerY(hv.j) * sc); ctx.rotate(a);
      const x = (slotX(hv.k) + hv.b.off) * sc, w = BW * sc, h = BH * sc;
      ctx.strokeStyle = ok ? p.color : "#f87171"; ctx.lineWidth = 3; ctx.globalAlpha = ok ? 0.9 : 0.6; rrect(x - w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 5); ctx.stroke(); ctx.globalAlpha = 1;
      if (!fingersAvail(p) && ok && S.dwell > 0) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, 0, BH * sc, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * S.dwell) / (kid ? 0.5 : 0.75)); ctx.stroke(); }
      ctx.restore();
    }
    // bloque suelto (en la mano, cayendo o en la mesa)
    const lb = S.loose;
    if (lb) {
      const x = TX + lb.x * sc, y = FLOOR + lb.y * sc, carry = lb.state === "carry";
      if (carry) { ctx.fillStyle = "rgba(0,0,0,0.25)"; rrect(x - (BW * sc) / 2 + 6, y - (BH * sc) / 2 + 10, BW * sc, BH * sc, 4); ctx.fill(); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(lb.a); blockAt(lb, 0, 0, sc * (carry ? 1.08 : 1), cols); ctx.restore();
      if (lb.state === "table" && !H0) { ctx.strokeStyle = p.color; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(now * 6); ctx.lineWidth = 2.5; rrect(x - (BW * sc) / 2 - 3, y - (BH * sc) / 2 - 3, BW * sc + 6, BH * sc + 6, 5); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    // bloques volando (derrumbe)
    for (const b of S.bodies) { ctx.save(); ctx.translate(TX + b.x * sc, FLOOR + b.y * sc); ctx.rotate(b.a); blockAt(b, 0, 0, sc, cols); ctx.restore(); }
    for (const f of S.fx) { const k = 1 - f.life / f.max; sparkle(f.x, f.y - k * 18, f.r * (1 - k * 0.4), "#fff3c4", 1 - k); }   // destellos al colocar
    // medidor de estabilidad (derecha) y pisos (izquierda)
    const mx = TX + 228, my0 = 176, mh = 220, v = S.fall ? 0 : S.meter, col = v > 0.6 ? "#4ade80" : v > 0.3 ? "#fbbf24" : "#f87171";
    panel(mx - 14, my0 - 34, 28, mh + 48, 10, "rgba(24,30,58,0.82)", "rgba(8,10,24,0.82)", "rgba(255,255,255,0.1)");
    ctx.fillStyle = "rgba(255,255,255,0.12)"; rrect(mx - 7, my0, 14, mh, 7); ctx.fill();
    ctx.save(); if (v < 0.3 && !S.fall) glow("#ef4444", 10);
    const mg = ctx.createLinearGradient(0, my0 + mh * (1 - v), 0, my0 + mh); mg.addColorStop(0, shade(col, 0.35)); mg.addColorStop(1, shade(col, -0.25));
    ctx.fillStyle = mg; ctx.globalAlpha = v < 0.3 && !S.fall ? 0.6 + 0.4 * Math.sin(now * 16) : 1; rrect(mx - 7, my0 + mh * (1 - v), 14, mh * v, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.28)"; rrect(mx - 4, my0 + mh * (1 - v) + 2, 3, Math.max(0, mh * v - 4), 1.5); ctx.fill();
    txt("⚖️", mx, my0 - 12, 15); txt(`${Math.round(v * 100)}%`, mx, my0 + mh + 12, 10, col, "center", 800);
    ctx.save(); ctx.translate(mx + 22, my0 + mh / 2); ctx.rotate(-Math.PI / 2); txt("ESTABILIDAD", 0, 0, 10, "rgba(255,255,255,0.5)", "center", 800); ctx.restore();
    const lx = TX - 228;
    panel(lx - 34, my0 - 34, 68, 66, 10, "rgba(24,30,58,0.82)", "rgba(8,10,24,0.82)", "rgba(255,255,255,0.1)");
    txt(String(n), lx, my0 + 6, 26, "#fde047", "center", 900); txt("PISOS", lx, my0 + 22, 10, "rgba(255,255,255,0.6)", "center", 800);
    // punteros del jugador del turno
    if (T.phase !== "done" && T.phase !== "fall") for (const q of S.ptrs) {
      const held = H0 && H0.key === q.key;
      ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.fillStyle = p.color;
      if (q.grab || held) { ctx.save(); glow(p.color, 14); ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(q.x, q.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore(); txt(fingersAvail(p) ? "🤏" : "✋", q.x, q.y + 6, 17); }
      else { ctx.save(); glow(p.color, 8); ctx.beginPath(); ctx.arc(q.x, q.y, 13, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(q.x, q.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
      if (held && H0.mode === "carry" && !fingersAvail(p) && S.placeT > 0) { ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.arc(q.x, q.y, 20, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * S.placeT) / 0.55); ctx.stroke(); }
    }
    // rótulo del turno + instrucciones + tiempo del turno
    if (T.phase !== "done") {
      const f = fingersAvail(p);
      const msg = T.phase === "fall" ? "" : T.phase === "settle" ? (S.placed ? "¿Aguanta…? 🤞" : "La torre se tambalea…") : S.hint ? S.hint
        : !H0 ? (S.loose ? (f ? "Haz pinza sobre el bloque de la mesa y llévalo arriba" : "Deja la mano quieta sobre el bloque de la mesa") : f ? "Haz pinza 🤏 sobre un bloque y sácalo hacia un lado, despacio" : "Deja la mano quieta sobre un bloque para cogerlo")
        : H0.mode === "pull" ? (H0.danger && Math.abs(H0.b.off) / OUT > 0.25 ? "⚠ ¡Ese bloque sujeta la torre! Devuélvelo y prueba otro" : H0.tug ? "¡En línea recta! No tires hacia arriba ni abajo" : H0.fast ? "¡Más despacio! Sin tirones" : ["Sale suave… sigue", "Va justo: despacio", "¡Está muy apretado! Mejor otro"][H0.feel])
        : f ? "Llévalo a un hueco de arriba y abre la mano" : "Déjalo quieto sobre un hueco de arriba";
      drawTurnBanner(T, msg);
      if (T.phase === "play") {
        const tot = turnSecs(kid), fr = clamp(S.left / tot, 0, 1), low = S.left < 6, bw = 200;
        ctx.fillStyle = "rgba(255,255,255,0.14)"; rrect(TX - bw / 2, 116, bw, 6, 3); ctx.fill();
        ctx.fillStyle = low ? (Math.sin(now * 12) > 0 ? "#f87171" : "#fbbf24") : p.color; rrect(TX - bw / 2, 116, bw * fr, 6, 3); ctx.fill();
        txt(`${Math.ceil(S.left)} s`, TX + bw / 2 + 8, 123, 11, low ? "#f87171" : "rgba(255,255,255,0.7)", "left", 800);
      }
    }
    if (S.res) drawResult(S.res, !!S.fallen && S.fallen.kid);
  },
  stat: (p) => `${G(p, "moved")} bloque${G(p, "moved") === 1 ? "" : "s"} movido${G(p, "moved") === 1 ? "" : "s"}${G(p, "falls") ? ` · ${G(p, "falls")} derribo${G(p, "falls") > 1 ? "s" : ""}` : ""}`,
};
