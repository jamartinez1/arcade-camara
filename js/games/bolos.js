import { CONFIG, H, RS, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, P2_BALLS, p2Kind, SOLO } from "../core/settings.js";
import { players, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { drawRound, makeRoundSprite } from "../render/sprites.js";
import { fingersAvail } from "../input/tracking.js";
import { endRound } from "../core/flow.js";

// =============================================================================
// 11e. JUEGO 7 · BOLOS POR TURNOS
//   Física 2D en metros reales sobre la pista (x lateral, d = distancia desde la
//   línea de falta) y proyección en perspectiva "falsa" que amplía la zona de bolos.
// =============================================================================
const LANE = { L: 18.3, W: 1.05, nearY: H - 50, farY: 175, nearHW: 170, farHW: 70, cx: W / 2 };
const PX_PER_M = LANE.nearHW / (LANE.W / 2);
const BALL_R = 0.11, PIN_R = 0.06, BALL_M = 6.5, PIN_M = 1.5;
// Un bolo caído "barre" más espacio (al tumbarse ocupa su altura): imita el efecto dominó
// que en 2D no existe. Con 0.10: tiro al "bolsillo" (6–12 cm del centro) ≈ strike; de frente al bolo 1 ≈ 9 bolos.
let PIN_DOWN_R = 0.10;
export function setPinDownR(v) { PIN_DOWN_R = v; }   // para ajustar desde la consola (window.__arcade)
const pinR = (p) => (p.down ? PIN_DOWN_R : PIN_R);

function laneProj(x, d) {
  const k = 16.4;   // los últimos metros (los bolos) ocupan más pantalla para verse bien
  const t = d < k ? (d / k) * 0.78 : 0.78 + ((d - k) / (LANE.L - k)) * 0.22;
  const hw = LANE.nearHW + (LANE.farHW - LANE.nearHW) * t;
  return { x: LANE.cx + (x / (LANE.W / 2)) * hw, y: LANE.nearY + (LANE.farY - LANE.nearY) * t, s: hw / LANE.nearHW };
}
export function rackPins() {   // triángulo de 10 bolos (separación real de 30,5 cm)
  const pins = [], d0 = 17.0, sp = 0.305;
  for (let row = 0; row < 4; row++) for (let j = 0; j <= row; j++) {
    const x = (j - row / 2) * sp + rand(-0.006, 0.006), d = d0 + row * sp * 0.866 + rand(-0.006, 0.006);   // colocación nunca perfecta
    pins.push({ x, d, x0: x, d0: d, vx: 0, vd: 0, down: false, gone: false, rot: 0, fall: 0 });
  }
  return pins;
}
const PIN_SPRITE = (() => {
  const w = 24, h = 72, c = w / 2;
  const cv = document.createElement("canvas"); cv.width = Math.ceil(w * RS); cv.height = Math.ceil(h * RS);
  const g = cv.getContext("2d"); g.scale(RS, RS);
  g.fillStyle = "#f8fafc"; g.beginPath();
  g.moveTo(c, 2);
  g.bezierCurveTo(c + 6, 2, c + 6, 16, c + 4, 22); g.bezierCurveTo(c + 3, 28, c + 11, 40, c + 11, 52);
  g.bezierCurveTo(c + 11, 64, c + 6, 70, c + 4, 71); g.lineTo(c - 4, 71);
  g.bezierCurveTo(c - 6, 70, c - 11, 64, c - 11, 52); g.bezierCurveTo(c - 11, 40, c - 3, 28, c - 4, 22);
  g.bezierCurveTo(c - 6, 16, c - 6, 2, c, 2);
  g.fill(); g.save(); g.clip();
  g.fillStyle = "#dc2626"; g.fillRect(0, 23, w, 3); g.fillRect(0, 28, w, 3);
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, "rgba(0,0,0,0.25)"); gr.addColorStop(0.4, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(0,0,0,0.3)");
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.restore();
  return { cv, w, h };
})();
const BOWL_BALLS = ["#0e7490", P2_BALLS.nina, P2_BALLS.nino].map((col) => makeRoundSprite(30, (g, c, r, size) => {
  g.fillStyle = col; g.fillRect(0, 0, size, size);
  g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = r * 0.15;   // vetas
  g.beginPath(); g.arc(c + r * 0.6, c + r * 0.6, r * 0.9, 3.3, 4.9); g.stroke();
  g.fillStyle = "#0b1020";                                            // agujeros
  for (const [dx, dy] of [[-0.18, -0.45], [0.18, -0.45], [0, -0.12]]) { g.beginPath(); g.arc(c + dx * r, c + dy * r, r * 0.11, 0, Math.PI * 2); g.fill(); }
}));

// Choque elástico entre dos círculos de la pista (bola-bolo o bolo-bolo)
function laneCollide(a, ra, ma, b, rb, mb, e) {
  const dx = b.x - a.x, dd = b.d - a.d, dist = hyp(dx, dd), min = ra + rb;
  if (dist >= min || dist < 1e-6) return;
  const nx = dx / dist, nd = dd / dist, over = min - dist, ia = 1 / ma, ib = 1 / mb, s = ia + ib;
  a.x -= nx * over * ia / s; a.d -= nd * over * ia / s; b.x += nx * over * ib / s; b.d += nd * over * ib / s;
  const vn = (b.vx - a.vx) * nx + (b.vd - a.vd) * nd;
  if (vn > 0) return;
  const j = (-(1 + e) * vn) / s;
  a.vx -= j * ia * nx; a.vd -= j * ia * nd; b.vx += j * ib * nx; b.vd += j * ib * nd;
  if (b.down === false && j * ib > 0.3) knockPin(b);
  if (a.down === false && j * ia > 0.3) knockPin(a);
}
function knockPin(p) {
  p.down = true; p.fall = Math.random() < 0.5 ? -1 : 1;
  const B = state.bowl;
  if (performance.now() - B.lastCrash > 250) { B.lastCrash = performance.now(); sfx.pins(); }
}
export function bowlPhysics(dt) {
  const B = state.bowl, b = B.ball, N = 4, h = dt / N;
  for (let s = 0; s < N; s++) {
    if (b && b.active) {
      b.d += b.vd * h; b.x += b.vx * h; b.roll += (b.vd * h) / BALL_R * 0.5; b.vd *= Math.exp(-0.04 * h);
      const edge = LANE.W / 2 - BALL_R;
      if (!b.gutter && Math.abs(b.x) > edge) {
        if (B.bumpers) { b.x = Math.sign(b.x) * edge; b.vx = -b.vx * 0.7; sfx.bump(); }   // modo peque: barandillas
        else b.gutter = true;
      }
      if (b.gutter) b.x += (Math.sign(b.x) * (LANE.W / 2 + 0.07) - b.x) * Math.min(1, 10 * h);
      if (!b.gutter) for (const p of B.pins) if (!p.gone) laneCollide(b, BALL_R, BALL_M, p, PIN_R, PIN_M, 0.6);
      if (b.d > LANE.L + 0.6 || b.vd < 0.2) b.active = false;
    }
    for (const p of B.pins) {
      if (p.gone) continue;
      p.x += p.vx * h; p.d += p.vd * h;
      const f = Math.exp(-(p.down ? 2.2 : 8) * h); p.vx *= f; p.vd *= f;
      if (p.down) p.rot += hyp(p.vx, p.vd) * h * 6;
      else if (hyp(p.x - p.x0, p.d - p.d0) > 0.04) knockPin(p);                 // empujado = derribado
      if (p.d > LANE.L + 0.25 || Math.abs(p.x) > LANE.W / 2 + 0.05) { p.gone = true; p.down = true; }   // al foso o al canal
    }
    const ps = B.pins;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      if (!ps[i].gone && !ps[j].gone) laneCollide(ps[i], pinR(ps[i]), PIN_M, ps[j], pinR(ps[j]), PIN_M, 0.7);
    }
  }
}

// Puntuación oficial de bolos (strike = 10 + 2 bolas siguientes; spare = 10 + 1 bola)
export function bowlingScore(rolls, frames) {
  let score = 0, i = 0;
  const per = [];
  for (let f = 0; f < frames && i < rolls.length; f++) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2];
    if (a === 10) { if (b === undefined || c === undefined) break; score += 10 + b + c; i += 1; }
    else if (b === undefined) break;
    else if (a + b === 10) { if (c === undefined) break; score += 10 + c; i += 2; }
    else { score += a + b; i += 2; }
    per.push(score);
  }
  return { total: score, per };
}
// Marcas de un marco: X = strike, / = spare, - = cero
export function frameMarks(rolls) {
  const marks = []; let fresh = true, prev = 0;
  for (const r of rolls) {
    if (fresh && r === 10) marks.push("X");
    else if (!fresh && prev + r === 10) { marks.push("/"); fresh = true; continue; }
    else { marks.push(r === 0 ? "-" : String(r)); if (fresh) { fresh = false; prev = r; } else fresh = true; continue; }
  }
  return marks;
}

function bowlResetTurn(newRack) {
  const B = state.bowl;
  if (newRack) { B.pins = rackPins(); B.fresh = true; }
  B.ball = null; B.phase = "ready"; B.t = 0; B.armed = false; B.absent = 0; B.held = false; B.vh = []; B.lost = 0; B.trail = [];
  B.bumpers = isKid(B.turn);
}
// Velocidad de la mano suavizada: media de los últimos frames (un pico suelto no lanza ni se pierde un lanzamiento real)
function bowlVel(B, h, dt) {
  const H = B.vh || (B.vh = []);
  H.push({ vx: h.vx, vy: h.vy }); if (H.length > 5) H.shift();
  let sx = 0, sy = 0; for (const q of H) { sx += q.vx; sy += q.vy; }
  return { vx: sx / H.length, vy: sy / H.length };
}
function bowlThrow(p, h) {
  const B = state.bowl, thr = CONFIG.BOWL_THROW_V * (isKid(p.id) ? 0.6 : 1);
  const speed = clamp(5 + ((-h.vy - thr) / 1500) * 5, 5, 10.5);
  B.ball = { x: B.aimX, d: 0.3, vx: clamp(h.vx * 0.0006, -0.35, 0.35) + rand(-0.05, 0.05), vd: speed,   // pequeña imprecisión natural
                   roll: 0, active: true, gutter: false };
  B.trail = [];
  B.standingBefore = B.pins.filter((q) => !q.down).length;
  B.phase = "roll"; B.t = 0;
  sfx.roll();
  popup(laneProj(B.aimX, 1).x, LANE.nearY - 70, `${(speed * 3.6).toFixed(0)} km/h`, p.color, 16);
}
// Resultado de una tirada: cuenta bolos, aplica reglas de marcos y prepara lo siguiente
function bowlResolve() {
  const B = state.bowl, p = players[B.turn], F = CONFIG.BOWL_FRAMES, bw = p.bowl;
  const n = B.pins.filter((q) => q.down).length;
  B.pins = B.pins.filter((q) => !q.down);                     // la barredora retira los caídos
  const cur = bw.frames[bw.frame] || (bw.frames[bw.frame] = []);
  cur.push(n); bw.rolls.push(n);
  const strike = B.fresh && n === 10, spare = !B.fresh && n === B.standingBefore && n > 0;
  if (strike) p.strikes++; if (spare) p.spares++;
  B.result = strike ? "¡STRIKE!" : spare ? "¡SPARE!" : n === 0 ? (B.ball?.gutter ? "Al canal…" : "¡Ninguno!") : `${n} bolo${n > 1 ? "s" : ""}`;
  if (strike || spare) { burst(LANE.cx, LANE.farY, p.color, 40, 420); sfx.win(); }
  const last = bw.frame === F - 1;
  let done, reset;
  if (!last) { done = strike || cur.length === 2; reset = done; }
  else if (cur.length === 1) { done = false; reset = strike; }
  else if (cur.length === 2) {
    const bonus = cur[0] === 10 || cur[0] + cur[1] === 10;
    done = !bonus; reset = bonus && (cur[1] === 10 || (cur[0] !== 10 && cur[0] + cur[1] === 10));
  } else { done = true; reset = true; }
  B.fresh = reset || done;
  B.frameDone = done; B.pendingReset = reset;
  p.score = bowlingScore(bw.rolls, F).total;
  B.phase = "result"; B.t = 0;
}
function bowlNext() {
  const B = state.bowl, F = CONFIG.BOWL_FRAMES, p = players[B.turn];
  if (!B.frameDone) { bowlResetTurn(B.pendingReset); return; }
  p.bowl.frame++;
  if (players.every((q) => q.bowl.frame >= F)) { B.done = true; if (state.mode === "playing") endRound(); return; }
  const other = players[1 - B.turn];
  B.turn = other.bowl.frame < F ? other.id : p.id;   // se alternan los marcos
  bowlResetTurn(true);
}
function bowlSkip(p) {   // jugador no detectado: su marco cuenta 0
  const B = state.bowl, bw = p.bowl;
  const cur = bw.frames[bw.frame] || (bw.frames[bw.frame] = []), last = bw.frame === CONFIG.BOWL_FRAMES - 1;
  const need = () => (last && (cur[0] === 10 || cur[0] + cur[1] === 10) ? 3 : 2);
  while (cur.length < need()) { cur.push(0); bw.rolls.push(0); }   // se respetan las tiradas ya hechas
  p.score = bowlingScore(bw.rolls, CONFIG.BOWL_FRAMES).total;
  B.result = `${p.name} no está: turno saltado`; B.frameDone = true; B.pendingReset = true;
  B.phase = "result"; B.t = 0;
}

let woodG = null;
function drawLane() {
  const B = state.bowl, Lh = LANE.W / 2;
  const poly = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.fill(); };
  const far = laneProj(0, LANE.L), near = laneProj(0, 0);
  // Penumbra de la sala: oscurece el fondo para dar profundidad y que la pista destaque sobre el vídeo
  vgrad(0, far.y - 70, W, near.y - far.y + 90, "rgba(8,12,30,0.10)", "rgba(8,12,30,0.55)");
  poly([laneProj(-Lh - 0.13, 0), laneProj(Lh + 0.13, 0), laneProj(Lh + 0.13, LANE.L + 0.7), laneProj(-Lh - 0.13, LANE.L + 0.7)], "rgba(15,23,42,0.88)");   // canales
  if (!woodG) {
    woodG = ctx.createLinearGradient(0, far.y, 0, near.y);
    woodG.addColorStop(0, "rgba(150,96,44,0.95)"); woodG.addColorStop(0.55, "rgba(214,164,98,0.95)"); woodG.addColorStop(1, "rgba(240,206,148,0.95)");
  }
  poly([laneProj(-Lh, 0), laneProj(Lh, 0), laneProj(Lh, LANE.L), laneProj(-Lh, LANE.L)], woodG);
  // Brillo del barniz: banda central más clara que se pierde a lo lejos
  const gl = [laneProj(-0.22, 0), laneProj(0.22, 0), laneProj(0.12, LANE.L), laneProj(-0.12, LANE.L)];
  poly(gl, "rgba(255,255,255,0.10)");
  // Bordes oscuros de la pista (volumen)
  for (const sx of [-1, 1]) poly([laneProj(sx * Lh, 0), laneProj(sx * (Lh - 0.07), 0), laneProj(sx * (Lh - 0.07), LANE.L), laneProj(sx * Lh, LANE.L)], "rgba(60,30,10,0.28)");
  ctx.strokeStyle = "rgba(120,72,30,0.25)"; ctx.lineWidth = 1;   // tablas
  for (let i = 1; i < 10; i++) { const x = -Lh + (i * LANE.W) / 10, a = laneProj(x, 0), b = laneProj(x, LANE.L); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.fillStyle = "rgba(127,29,29,0.75)";                         // flechas de puntería
  for (let i = -3; i <= 3; i++) { const q = laneProj(i * 0.13, 4.6 + Math.abs(i) * 0.35), s = 7 * q.s; ctx.beginPath(); ctx.moveTo(q.x, q.y - s * 1.6); ctx.lineTo(q.x - s, q.y); ctx.lineTo(q.x + s, q.y); ctx.fill(); }
  ctx.fillStyle = "rgba(127,29,29,0.6)";                          // puntos de referencia
  for (let i = -2; i <= 2; i++) { const q = laneProj(i * 0.2, 2.2); ctx.beginPath(); ctx.arc(q.x, q.y, 3 * q.s, 0, Math.PI * 2); ctx.fill(); }
  const fa = laneProj(-Lh, 0), fb = laneProj(Lh, 0);              // línea de falta
  ctx.strokeStyle = "#7f1d1d"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(fa.x, fa.y); ctx.lineTo(fb.x, fb.y); ctx.stroke();
  poly([laneProj(-Lh - 0.13, LANE.L + 0.1), laneProj(Lh + 0.13, LANE.L + 0.1), laneProj(Lh + 0.13, LANE.L + 0.7), laneProj(-Lh - 0.13, LANE.L + 0.7)], "#020617");   // foso
  if (B.bumpers) {                                                // barandillas (modo peque)
    ctx.lineCap = "round";
    for (const sx of [-1, 1]) {
      const a = laneProj(sx * (Lh + 0.02), 0), b = laneProj(sx * (Lh + 0.02), LANE.L);
      ctx.strokeStyle = "#166534"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(a.x, a.y - 4); ctx.lineTo(b.x, b.y - 2); ctx.stroke();
      ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(b.x, b.y - 3); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a.x, a.y - 7); ctx.lineTo(b.x, b.y - 4); ctx.stroke();
    }
  }
}
function drawPin(p) {
  if (p.gone) return;
  const q = laneProj(p.x, p.d), sc = (0.38 * PX_PER_M * q.s) / PIN_SPRITE.h, w = PIN_SPRITE.w * sc, h = PIN_SPRITE.h * sc;
  if (!p.down) { groundShadow(q.x + w * 0.1, q.y, w * 0.55, w * 0.16, 0.3); ctx.drawImage(PIN_SPRITE.cv, q.x - w / 2, q.y - h, w, h); return; }
  groundShadow(q.x, q.y, h * 0.4, w * 0.2, 0.2);
  ctx.save(); ctx.translate(q.x, q.y - w * 0.5); ctx.rotate(p.fall * (Math.PI / 2) + p.rot); ctx.globalAlpha = 0.9;
  ctx.drawImage(PIN_SPRITE.cv, -w / 2, -h / 2, w, h); ctx.restore(); ctx.globalAlpha = 1;
}
function drawBowlBall(x, d, roll, id) {
  const q = laneProj(x, d), r = BALL_R * PX_PER_M * q.s;
  groundShadow(q.x + r * 0.15, q.y, r * 1.05, r * 0.3, 0.35);
  drawRound(BOWL_BALLS[id && p2Kind() === "nino" ? 2 : id], q.x, q.y - r, roll, r / 30);
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.ellipse(q.x - r * 0.35, q.y - r * 1.4, r * 0.25, r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill();   // brillo
}
function drawBowlTable(p, x0, y0, active) {
  const F = CONFIG.BOWL_FRAMES, bw = p.bowl, per = bowlingScore(bw.rolls, F).per, cw = 47;
  panel(x0 - 6, y0 - 22, F * cw + 12, 72, 10, "rgba(18,24,52,0.88)", "rgba(6,9,24,0.88)", active ? p.color : "rgba(255,255,255,0.12)");
  ctx.textAlign = "left"; ctx.font = "700 12px system-ui, sans-serif"; ctx.fillStyle = p.color;
  ctx.fillText(`${isKid(p.id) ? "🧒 " : ""}${p.name}`, x0, y0 - 6);
  for (let f = 0; f < F; f++) {
    const x = x0 + f * cw, cur = f === bw.frame && active;
    if (cur) { ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(x, y0, cw - 3, 42); }
    ctx.strokeStyle = cur ? p.color : "rgba(255,255,255,0.25)"; ctx.lineWidth = cur ? 2 : 1;
    ctx.strokeRect(x, y0, cw - 3, 42);
    ctx.font = "700 12px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    const marks = frameMarks(bw.frames[f] || []);
    marks.forEach((m, i) => ctx.fillText(m, x + (cw - 3) - 9 - (marks.length - 1 - i) * 13, y0 + 14));
    if (per[f] !== undefined) { ctx.font = "800 14px system-ui, sans-serif"; ctx.fillText(String(per[f]), x + (cw - 3) / 2, y0 + 36); }
  }
}

export const BowlGame = {
  name: "Bolos por turnos", emoji: "🎳", hands: "circle", untimed: true,
  desc: "Por turnos: apunta moviendo la mano a los lados, bájala y lánzala hacia arriba rápido. 5 marcos con strikes y spares. El peque juega con barandillas.",
  tip: "Apunta con la mano · bájala y lanza hacia arriba",
  testHint: "MODO PRUEBA · J1: apunta con el ratón y lánzalo rápido hacia arriba · J2: ←/→ apunta, ↑ lanza",
  reset() {
    state.bowl = { turn: 0, phase: "ready", t: 0, pins: rackPins(), ball: null, aimX: 0, armed: false, fresh: true,
                   bumpers: isKid(0), absent: 0, result: "", frameDone: false, pendingReset: false, standingBefore: 10,
                   lastCrash: 0, done: false, vh: [], lost: 0, lastH: null, trail: [] };
  },
  hudCenter() {
    const B = state.bowl, p = players[B.turn];
    return { text: `MARCO ${Math.min(CONFIG.BOWL_FRAMES, p.bowl.frame + 1)}/${CONFIG.BOWL_FRAMES}`, color: p.color };
  },
  update(dt, now, spawning) {
    const B = state.bowl;
    if (B.done) return;
    const p = players[B.turn];
    B.t += dt;
    if (B.phase === "ready" || B.phase === "aim") {
      // Mano de la bola = la más baja (en el balanceo de bolos la mano baja antes de lanzar)
      const hs = p.hands.filter((h) => h.visible);
      const rising = hs.filter((q) => q.vy < -250).sort((a, b) => a.vy - b.vy)[0];   // si una sube con fuerza, manda ésa
      let h = rising || (hs.length ? hs.reduce((a, b) => (b.y > a.y ? b : a)) : null);
      if (h && h !== B.lastH) B.vh = [];
      if (h) { B.lost = 0; B.lastH = h; }
      else { B.lost += dt; if (B.lost < 0.3 && B.lastH) h = B.lastH; else B.vh = []; }   // tolera parpadeos de detección
      if (h) {
        const sv = h.visible ? bowlVel(B, h, dt) : { vx: 0, vy: 0 };
        const box = reachOf(p.id), u = clamp((h.x - box.x0) / Math.max(1, box.x1 - box.x0), 0, 1);
        B.aimX += ((u * 2 - 1) * (LANE.W / 2 - BALL_R - 0.03) - B.aimX) * 0.25;
        if (h.y > (box.y0 + box.y1) / 2) B.armed = true;      // la mano ha bajado: listo para lanzar
        if (h.grab) B.held = true;                              // con dedos: la mano cerrada "sujeta" la bola
        const thr = CONFIG.BOWL_THROW_V * (isKid(p.id) ? 0.6 : 1);
        // desplazamiento real del último frame (segmento px,py→x,y): también cuenta si la velocidad suavizada se queda corta
        const jump = h.visible ? (h.py - h.y) / dt : 0;
        const up = Math.max(-sv.vy, jump * 0.7);
        const flick = B.armed && up > thr, open = B.held && !h.grab && up > thr * 0.35;   // abrir la mano al subirla = soltar
        if (B.phase === "aim" && (flick || open) && spawning) { B.held = false; bowlThrow(p, { vx: sv.vx, vy: -up }); B.vh = []; }
      }
      if (B.phase === "ready" && B.t > 0.8) { B.phase = "aim"; B.t = 0; }
      if (B.phase === "aim" && state.input === "camera" && !p.active && players[1 - p.id].active) {
        B.absent += dt; if (B.absent > CONFIG.BOWL_ABSENT) bowlSkip(p);
      } else B.absent = 0;
    } else if (B.phase === "roll") {
      bowlPhysics(dt);
      if (B.ball && B.trail) { B.trail.push({ x: B.ball.x, d: B.ball.d }); if (B.trail.length > 14) B.trail.shift(); }
      if (!B.ball.active) { B.phase = "settle"; B.t = 0; }
    } else if (B.phase === "settle") {
      bowlPhysics(dt);
      const moving = B.pins.some((q) => !q.gone && hyp(q.vx, q.vd) > 0.05);
      if (B.t > 2.5 || (!moving && B.t > 0.8)) bowlResolve();
    } else if (B.phase === "result" && B.t > 1.8) bowlNext();
  },
  draw(now) {
    const B = state.bowl, tp = players[B.turn];
    drawLane();
    // Bolos y bola ordenados por profundidad (lo lejano primero)
    const ballD = B.ball ? B.ball.d : 0.3;
    for (const q of B.pins) if (q.d >= ballD) drawPin(q);
    if (B.ball && B.trail && B.trail.length > 1) {   // estela de la bola
      B.trail.forEach((t, i) => {
        const q = laneProj(t.x, t.d), r = BALL_R * PX_PER_M * q.s * (0.3 + 0.5 * (i / B.trail.length));
        ctx.globalAlpha = 0.28 * (i / B.trail.length); ctx.fillStyle = tp.color; ctx.beginPath(); ctx.arc(q.x, q.y - r, r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    if (B.ball) drawBowlBall(B.ball.x, B.ball.d, B.ball.roll, B.turn);
    else if (B.phase === "ready" || B.phase === "aim") {
      const a = laneProj(B.aimX, 0.3), z = laneProj(B.aimX, 14);   // guía de puntería
      ctx.strokeStyle = tp.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      drawBowlBall(B.aimX, 0.3, 0, B.turn);
    }
    for (const q of B.pins) if (q.d < ballD) drawPin(q);
    drawBowlTable(players[0], 14, 100, B.turn === 0);
    if (!SOLO()) drawBowlTable(players[1], W - 14 - CONFIG.BOWL_FRAMES * 47, 100, B.turn === 1);
    ctx.textAlign = "center"; ctx.fillStyle = tp.color; ctx.font = "800 18px system-ui, sans-serif";
    ctx.fillText(`Turno de ${tp.name}${isKid(tp.id) ? " 🧒" : ""}`, W / 2, 86);
    ctx.font = "13px system-ui, sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.8)";
    if (B.phase === "ready" || B.phase === "aim") {
      const msg = B.phase === "ready" ? "¡Prepárate!" : B.held ? "¡Súbela y abre la mano para soltar! ⬆" : B.armed ? "¡Lanza hacia arriba! ⬆" : fingersAvail(tp) ? "Apunta, baja la mano y ciérrala para coger la bola" : "Apunta y baja la mano…";
      ctx.fillText(msg + (B.bumpers ? " · barandillas activadas" : ""), W / 2, 106);
      if (B.absent > 1) { ctx.fillStyle = "#fbbf24"; ctx.fillText(`Esperando a ${tp.name}… (${Math.ceil(CONFIG.BOWL_ABSENT - B.absent)} s)`, W / 2, 124); }
    }
    if (B.phase === "result") {
      const big = B.result.startsWith("¡S");
      const k = Math.min(1, B.t / 0.25), sc = 0.8 + 0.2 * k * (2 - k);   // entrada con rebote suave
      ctx.save(); ctx.translate(W / 2, H / 2 - 9); ctx.scale(sc, sc); ctx.globalAlpha = k;
      panel(-150, -35, 300, 70, 14, "rgba(22,28,60,0.92)", "rgba(8,10,28,0.92)", big ? "#fde047" : tp.color);
      glow(big ? "#fde047" : tp.color, 14);
      ctx.fillStyle = big ? "#fde047" : tp.color; ctx.font = `900 ${big ? 34 : 24}px system-ui, sans-serif`;
      ctx.fillText(B.result, 0, 11); ctx.shadowBlur = 0; ctx.restore();
      if (big) for (let i = 0; i < 6; i++) { const a = now * 2 + i * 1.05, q = laneProj(Math.sin(a * 1.3) * 0.3, 17 + (i % 3) * 0.4); sparkle(q.x, q.y - 30 - 18 * Math.abs(Math.sin(a)), 8 + (i % 3) * 3, "#fde047", 0.5 + 0.5 * Math.sin(a * 3)); }
    }
  },
  stat: (p) => `${p.strikes} strikes · ${p.spares} spares`,
};
