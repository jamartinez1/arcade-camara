// Ayudas comunes para los juegos: estadísticas, turnos, postura del cuerpo, alcance.
import { CONFIG, H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { isKid, SOLO } from "../core/settings.js";
import { players, reachOf, state } from "../core/state.js";
import { popup } from "../core/effects.js";
import { txt } from "../render/draw.js";
import { test } from "../input/test-input.js";
import { endRound } from "../core/flow.js";

export const torsoLen = (L) => hyp((L[11].x + L[12].x) / 2 - (L[23].x + L[24].x) / 2, (L[11].y + L[12].y) / 2 - (L[23].y + L[24].y) / 2);

// =============================================================================
// 12. AYUDAS COMUNES PARA LOS JUEGOS 8–20
// =============================================================================
export const inc = (p, k, n = 1) => (p.gs[k] = (p.gs[k] || 0) + n);
export const G = (p, k) => p.gs[k] || 0;
export const visHands = (p) => p.hands.filter((h) => h.visible);
// Mano "que apunta" = la más alta de las visibles
export function pointHand(p) { const hs = visHands(p); return hs.length ? hs.reduce((a, b) => (b.y < a.y ? b : a)) : null; }
// Lleva la posición de la mano (dentro de la zona de alcance del jugador) a un rectángulo de pantalla
export function mapRect(id, h, r) {
  const b = reachOf(id);
  const u = clamp((h.x - b.x0) / Math.max(1, b.x1 - b.x0), 0, 1), v = clamp((h.y - b.y0) / Math.max(1, b.y1 - b.y0), 0, 1);
  return { x: r.x0 + u * (r.x1 - r.x0), y: r.y0 + v * (r.y1 - r.y0) };
}
// Cuerpo de referencia (landmarks SIN amplificar) + detección de salto / agachado
// respecto a la postura de reposo de cada jugador (vale igual para peques y adultos).
export function updateBase(p, dt) {
  const L = state.input === "camera" ? p.raw : null;
  if (!L) return null;
  const torso = torsoLen(L);
  if (torso < 15) return null;
  const out = { L, torso, sw: p.shoulderW || torso * 0.8, jump: false, duck: false, ok: false };
  if (L[0].v < 0.4) return out;
  const g = p.gs;
  if (L[23].v < 0.4 || L[24].v < 0.4) {   // caderas fuera de cuadro (típico al agacharse): basta la nariz
    out.duck = g.noseBase !== undefined && L[0].y - g.noseBase > 0.3 * torso;
    return out;
  }
  out.ok = true;
  const hipY = (L[23].y + L[24].y) / 2, noseY = L[0].y;
  if (g.hipBase === undefined) { g.hipBase = hipY; g.noseBase = noseY; }
  out.jump = g.hipBase - hipY > 0.12 * torso * (isKid(p.id) ? 0.85 : 1);
  out.duck = noseY - g.noseBase > 0.3 * torso;
  // La postura de reposo se adapta; también si «salto/agachado» dura demasiado (el jugador se movió de sitio)
  g.offT = out.jump || out.duck ? (g.offT || 0) + dt : 0;
  if (g.offT === 0 || g.offT > (out.jump ? 1 : 3)) {
    const a = 1 - Math.exp(-dt / 1.5);
    g.hipBase += (hipY - g.hipBase) * a; g.noseBase += (noseY - g.noseBase) * a;
  }
  return out;
}

// --- Turnos (canasta, penaltis, dardos) ---
export function makeTurns(max) { return { cur: 0, shots: [0, SOLO() ? max : 0], max, phase: "ready", t: 0, absent: 0 }; }   // en solitario J2 ya "terminó"
export function nextTurn(T) {
  T.shots[T.cur]++;
  if (T.shots[0] >= T.max && T.shots[1] >= T.max) { T.phase = "done"; if (state.mode === "playing") endRound(); return false; }
  const o = 1 - T.cur;
  if (T.shots[o] < T.max) T.cur = o;
  T.phase = "ready"; T.t = 0; T.absent = 0;
  return true;
}
export function checkAbsent(T, dt) {   // si el jugador del turno no está (y el otro sí), se salta su turno
  const p = players[T.cur];
  if (state.input === "camera" && !p.active && players[1 - T.cur].active) {
    T.absent += dt;
    if (T.absent > CONFIG.BOWL_ABSENT) { popup(W / 2, H / 2 + 60, `${p.name} no está: turno saltado`, "#fbbf24", 20); nextTurn(T); }
  } else T.absent = 0;
}
export const turnHud = (T, label) => ({ text: `${label} ${Math.min(T.max, T.shots[T.cur] + 1)}/${T.max}`, color: players[T.cur].color });
export function drawTurnBanner(T, msg) {
  const p = players[T.cur];
  txt(`Turno de ${p.name}${isKid(p.id) ? " 🧒" : ""}`, W / 2, 86, 18, p.color, "center", 800);
  if (msg) txt(msg, W / 2, 106, 13, "rgba(255,255,255,0.85)", "center", 500);
  if (T.absent > 1) txt(`Esperando a ${p.name}… (${Math.ceil(CONFIG.BOWL_ABSENT - T.absent)} s)`, W / 2, 124, 13, "#fbbf24");
}

export function jumpDuckState(p, dt, now) {
  const g = p.gs;
  let jump = false, duck = false;
  if (state.input !== "camera") {
    if (p.id === 1) { jump = test.keys.has("ArrowUp") || test.keys.has("KeyW"); duck = test.keys.has("ArrowDown") || test.keys.has("KeyS"); }
    else { const h = p.hands[1]; jump = h.visible && h.y < H * 0.33; duck = h.visible && h.y > H * 0.75; }
  } else { const b = updateBase(p, dt); if (b) { jump = b.jump; duck = b.duck; g.body = b; } else g.body = null; }
  if (jump) g.lastJump = now;
  if (duck) g.lastDuck = now;
  g.jumping = jump; g.ducking = duck;
}
export const halfRange = (id) => (SOLO() ? [40, W - 40] : id ? [W / 2 + 40, W - 40] : [40, W / 2 - 40]);
// =============================================================================
// 28. AYUDAS PARA LOS JUEGOS DE CUERPO ENTERO
// =============================================================================
// Posición lateral del cuerpo dentro de su mitad (0 = izquierda … 1 = derecha), amplificada:
// basta desplazarse un poco para llegar a los extremos. En modo prueba: la mano.
export function bodyU(p) {
  const [a, b] = halfRange(p.id), mid = (a + b) / 2, hw = (b - a) / 2;
  const amp = isKid(p.id) ? 0.4 : 0.55;
  if (state.input === "camera") return p.center === null ? 0.5 : clamp(0.5 + (p.center - mid) / (hw * amp) / 2, 0, 1);
  const hs = visHands(p); if (!hs.length) return 0.5;
  return clamp((hs.reduce((q, h) => q + h.x, 0) / hs.length - a) / (b - a), 0, 1);
}
// Niveles de cabeza y hombros del jugador (para "mano arriba" / "mano abajo")
export function bodyLevelsY(p) {
  const L = state.input === "camera" ? p.raw : null;
  if (L && L[0].v > 0.4 && L[11].v > 0.4 && L[12].v > 0.4) return { head: L[0].y, shoulder: (L[11].y + L[12].y) / 2 };
  return { head: H * 0.32, shoulder: H * 0.6 };
}
