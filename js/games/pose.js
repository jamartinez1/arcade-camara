import { H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { homeX, isKid } from "../core/settings.js";
import { addScore, players, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 19. JUEGO 14 · COPIA LA POSE
//   Se comparan los ÁNGULOS de brazo y antebrazo, no las posiciones:
//   así vale igual para un peque que para un adulto.
// =============================================================================
// Ángulos (grados, 0 = derecha, 90 = abajo) de [brazo izq. pantalla, antebrazo izq., brazo dcho., antebrazo dcho.]
export const POSES = [
  { name: "¡Brazos arriba!", a: [-105, -100, -75, -80] },
  { name: "¡En cruz!", a: [180, 180, 0, 0] },
  { name: "¡Haz una Y!", a: [-135, -135, -45, -45] },
  { name: "¡Brazos abajo en V!", a: [115, 115, 65, 65] },
  { name: "¡Saca músculo!", a: [180, -90, 0, -90] },
  { name: "¡Una arriba y otra abajo!", a: [-95, -95, 85, 85] },
  { name: "¡Haz una L!", a: [180, 180, -90, -90] },
  { name: "¡Saluda!", a: [100, 95, 0, -90] },
  { name: "¡Manos a la cintura!", a: [125, 40, 55, 140] },
  { name: "¡Manos a la cabeza!", a: [-150, -20, -30, -160] },
];
const DEG = Math.PI / 180;
// Posición virtual del cuerpo en modo prueba (para comparar sólo las manos)
const poseBody = (id) => ({ x: homeX(id), y: 280, sh: 40, arm: 70 });
function poseWrists(id, a) {
  const B = poseBody(id), out = [];
  for (const [side, u, f] of [[-1, a[0], a[1]], [1, a[2], a[3]]]) {
    const sx = B.x + side * B.sh, ex = sx + Math.cos(u * DEG) * B.arm, ey = B.y + Math.sin(u * DEG) * B.arm;
    out.push({ x: ex + Math.cos(f * DEG) * B.arm, y: ey + Math.sin(f * DEG) * B.arm });
  }
  return out;
}
// Parecido entre la postura del jugador y la pedida: −1 (nada) … 1 (idéntica)
export function poseMatch(p, pose) {
  if (state.input !== "camera") {
    const tw = poseWrists(p.id, pose.a), ds = [];
    if (p.hands[0].visible) ds.push(hyp(p.hands[0].x - tw[0].x, p.hands[0].y - tw[0].y));
    if (p.hands[1].visible) ds.push(hyp(p.hands[1].x - tw[1].x, p.hands[1].y - tw[1].y));
    return ds.length ? clamp(1 - ds.reduce((s, d) => s + d, 0) / ds.length / 60, -1, 1) : -1;
  }
  const L = p.raw;
  if (!L || [11, 12, 13, 14, 15, 16].some((i) => L[i].v < 0.3)) return -1;
  const segs = [[11, 13], [13, 15], [12, 14], [14, 16]];
  let sum = 0;
  segs.forEach(([i, j], k) => {
    const dx = L[j].x - L[i].x, dy = L[j].y - L[i].y, d = hyp(dx, dy) || 1;
    sum += (dx / d) * Math.cos(pose.a[k] * DEG) + (dy / d) * Math.sin(pose.a[k] * DEG);
  });
  return sum / 4;
}
function drawStickPose(cx, cy, s, a, color, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = "round"; ctx.lineJoin = "round";
  const limbs = new Path2D(), arms = new Path2D();
  limbs.moveTo(cx, cy); limbs.lineTo(cx, cy + 90 * s);
  limbs.moveTo(cx, cy + 90 * s); limbs.lineTo(cx - 20 * s, cy + 150 * s); limbs.moveTo(cx, cy + 90 * s); limbs.lineTo(cx + 20 * s, cy + 150 * s);
  arms.moveTo(cx - 30 * s, cy); arms.lineTo(cx + 30 * s, cy);
  const hands = [];
  for (const [side, u, f] of [[-1, a[0], a[1]], [1, a[2], a[3]]]) {
    const sx = cx + side * 30 * s, ex = sx + Math.cos(u * DEG) * 50 * s, ey = cy + Math.sin(u * DEG) * 50 * s;
    const hx = ex + Math.cos(f * DEG) * 48 * s, hy = ey + Math.sin(f * DEG) * 48 * s;
    arms.moveTo(sx, cy); arms.lineTo(ex, ey); arms.lineTo(hx, hy); hands.push([hx, hy]);
  }
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 12 * s; ctx.stroke(limbs); ctx.stroke(arms);   // contorno
  ctx.strokeStyle = shade(color, -0.1); ctx.lineWidth = 8 * s; ctx.stroke(limbs);
  ctx.strokeStyle = color; ctx.stroke(arms);
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy - 42 * s, 17 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(cx - 5 * s, cy - 49 * s, 7 * s, 4 * s, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff"; for (const [hx, hy] of hands) { ctx.beginPath(); ctx.arc(hx, hy, 6 * s, 0, Math.PI * 2); ctx.fill(); }   // manos marcadas
  ctx.restore();
}
export const PoseGame = {
  name: "Copia la pose", emoji: "🧍", hands: "circle",
  desc: "Aparece una figura: imítala con los brazos lo antes posible. El primero gana 3 puntos y el segundo 2. Compara ángulos, así que es justo para peques.",
  tip: "Imita la figura con los brazos",
  testHint: "MODO PRUEBA · lleva la mano al círculo de tu lado (J1 ratón · J2 flechas)",
  reset() { state.pose = { i: 0, t: 0, phase: "pause", done: [false, false], hold: [0, 0], order: 0, k: Math.floor(Math.random() * POSES.length), match: [0, 0] }; },
  update(dt, now, spawning) {
    const S = state.pose;
    S.t += dt;
    if (S.phase === "pause") {
      if (S.t > 1.2 && spawning) { S.k++; S.i = S.k % POSES.length; S.phase = "show"; S.t = 0; S.done = [false, false]; S.hold = [0, 0]; S.order = 0; for (const q of players) { q.gs.pm = undefined; q.gs.pmOk = undefined; } sfx.beep(true); }
      return;
    }
    const pose = POSES[S.i], limit = players.some((p) => isKid(p.id)) ? 8 : 6;
    for (const p of plist()) {
      const raw = poseMatch(p, pose), g = p.gs;
      // parpadeo de visibilidad: si se pierde un instante, se mantiene el último parecido (0,35 s) y luego decae
      if (raw <= -1 && g.pmOk !== undefined) { g.pmLost = (g.pmLost || 0) + dt; }
      else { g.pmLost = 0; g.pmOk = raw; }
      const tgt = g.pmLost > 0.35 ? -1 : g.pmOk === undefined ? raw : g.pmOk;
      g.pm = g.pm === undefined ? tgt : g.pm + (tgt - g.pm) * (1 - Math.pow(0.001, dt));   // suavizado
      const m = g.pm; S.match[p.id] = m;
      if (S.done[p.id] || !p.active) continue;
      // histéresis: para empezar a contar hay que superar el umbral; para mantener basta un poco menos
      const thr = state.input !== "camera" ? 0.5 : isKid(p.id) ? 0.78 : 0.86, holding = S.hold[p.id] > 0.05;
      if (m > (holding ? thr - 0.07 : thr)) {
        S.hold[p.id] += dt;
        if (S.hold[p.id] >= 0.5) {
          S.done[p.id] = true;
          const pts = S.order === 0 ? 3 : 2; S.order++;
          if (state.mode === "playing") { addScore(p, pts); inc(p, "poses"); }
          popup(homeX(p.id), 160, `¡Pose! +${pts}`, p.color, 24); burst(homeX(p.id), 180, p.color, 24, 300); sfx.win();
        }
      } else S.hold[p.id] = Math.max(0, S.hold[p.id] - dt * 0.7);
    }
    const act = players.filter((p) => p.active);
    if (S.t > limit || (act.length && act.every((p) => S.done[p.id]))) { S.phase = "pause"; S.t = 0; }
  },
  draw(now) {
    const S = state.pose, pose = POSES[S.i];
    if (S.phase === "show") {
      const limit = players.some((p) => isKid(p.id)) ? 8 : 6, k = Math.max(0, 1 - S.t / limit), appear = Math.min(1, S.t / 0.25);
      ctx.save(); ctx.globalAlpha = appear;
      panel(W / 2 - 110, 112, 220, 300, 16, "rgba(30,41,90,0.75)", "rgba(10,14,32,0.75)", "rgba(255,255,255,0.25)");
      drawStickPose(W / 2, 230 + (1 - appear) * 12, 1, pose.a, "#fff");
      txt(pose.name, W / 2, 140, 20, "#fde047", "center", 800);
      ctx.fillStyle = "rgba(255,255,255,0.2)"; rrect(W / 2 - 90, 396, 180, 8, 4); ctx.fill();
      ctx.fillStyle = k < 0.25 ? "#f87171" : "#fde047"; rrect(W / 2 - 90, 396, Math.max(8, 180 * k), 8, 4); ctx.fill();
      ctx.restore();
      if (state.input !== "camera") for (const p of plist()) {   // guías en modo prueba
        for (const w of poseWrists(p.id, pose.a)) { ctx.strokeStyle = p.color; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(w.x, w.y, 22, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      }
    } else txt("¡Atentos!…", W / 2, 230, 26 + Math.sin(now * 6) * 1.5, "#fff", "center", 800);
    for (const p of plist()) {   // medidor de parecido de cada jugador
      const x = homeX(p.id), m = clamp((S.match[p.id] + 1) / 2, 0, 1), done = S.done[p.id], hold = clamp(S.hold[p.id] / 0.5, 0, 1);
      panel(x - 80, H - 70, 160, 22, 8, "rgba(20,26,56,0.85)", "rgba(10,14,32,0.85)", hold > 0 ? p.color : null);
      ctx.fillStyle = done ? "#4ade80" : p.color; rrect(x - 78, H - 68, Math.max(6, 156 * m), 18, 7); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.25)"; rrect(x - 78, H - 68, Math.max(6, 156 * m), 7, 5); ctx.fill();
      txt(done ? "✓ ¡Hecho!" : `${Math.round(m * 100)}%`, x, H - 54, 12, "#fff");
      if (hold > 0 && !done) { ctx.strokeStyle = "#fde047"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(x, H - 100, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hold); ctx.stroke(); }   // aguanta la pose
      if (done) sparkle(x + 70, H - 74 + Math.sin(now * 6) * 3, 9, "#fde047", 0.9);
    }
  },
  stat: (p) => `${G(p, "poses")} poses`,
};
