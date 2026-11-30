import { H, W } from "../config.js";
import { clamp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid } from "../core/settings.js";
import { addScore, players, plist, prog, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { star } from "../render/sprites.js";
import { G, halfRange, inc, mapRect, visHands } from "./helpers.js";

// =============================================================================
// 22. JUEGO 17 · AVIONCITO (brazos abiertos como alas; inclínate para girar)
// =============================================================================
const PLANE_Y = H - 110;
export function wingsTilt(p) {   // ángulo de la línea entre las muñecas (con los brazos abiertos)
  const L = state.input === "camera" ? p.raw : null;
  const held = !!(p.gs && p.gs.wtHeld);   // histéresis: ya con las alas abiertas se exige menos para mantenerlas
  const vis = held ? 0.25 : 0.4;
  if (!L || L[15].v < vis || L[16].v < vis) return null;
  const a = L[15], b = L[16];
  if (b.x - a.x < (held ? 0.95 : 1.3) * (p.shoulderW || 60)) return null;
  return Math.atan2(b.y - a.y, b.x - a.x);
}
function drawPlane(x, y, ang, color) {
  groundShadow(x + 18, y + 54, 40, 9, 0.18);
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const dark = shade(color, -0.35), light = shade(color, 0.4);
  ctx.fillStyle = dark;   // ala (sombra) y cola
  ctx.beginPath(); ctx.moveTo(-46, 6); ctx.lineTo(46, 6); ctx.lineTo(8, -8); ctx.lineTo(-8, -8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(-46, 4); ctx.lineTo(46, 4); ctx.lineTo(8, -10); ctx.lineTo(-8, -10); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.beginPath(); ctx.moveTo(-40, 3); ctx.lineTo(-10, -8); ctx.lineTo(-8, -10); ctx.lineTo(-46, 4); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-16, 30); ctx.lineTo(16, 30); ctx.lineTo(4, 22); ctx.lineTo(-4, 22); ctx.closePath(); ctx.fill();
  const g = ctx.createLinearGradient(-10, 0, 10, 0); g.addColorStop(0, light); g.addColorStop(0.5, color); g.addColorStop(1, dark);
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 10, 34, 0, 0, Math.PI * 2); ctx.fill();   // fuselaje
  ctx.fillStyle = "#e0f2fe"; ctx.beginPath(); ctx.ellipse(0, -18, 5, 8, 0, 0, Math.PI * 2); ctx.fill();   // cabina
  ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.beginPath(); ctx.ellipse(-1.5, -20, 1.8, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawStorm(x, y, t, lowFx) {
  const g = ctx.createRadialGradient(x - 8, y - 8, 4, x, y, 34); g.addColorStop(0, "#64748b"); g.addColorStop(1, "#334155");
  ctx.fillStyle = g;
  for (const [dx, dy, r] of [[0, 0, 22], [20, 4, 16], [-20, 5, 15], [0, -12, 14]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill(); }
  if (Math.sin(t * 9) > 0) { if (!lowFx) glow("#fde047", 12); ctx.strokeStyle = "#fde047"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x - 6, y + 26); ctx.lineTo(x + 3, y + 26); ctx.lineTo(x - 3, y + 38); ctx.stroke(); ctx.shadowBlur = 0; }
}
export const PlaneGame = {
  name: "Avioncito", emoji: "✈️", hands: "none", layout: "monitor",
  desc: "Abre los brazos como alas e inclínate a los lados para girar tu avión. Recoge estrellas (+1) y pasa por los aros (+3). Las nubes de tormenta te hacen dar vueltas.",
  tip: "Brazos abiertos como alas · inclínate para girar",
  testHint: "MODO PRUEBA · J1: mueve el ratón a los lados · J2: flechas ←/→",
  reset() { state.sky = { planes: [{ x: W * 0.25, tilt: 0, spin: 0 }, { x: W * 0.75, tilt: 0, spin: 0 }], items: [], timers: [0.5, 0.8], clouds: [] }; },
  update(dt, now, spawning) {
    const S = state.sky;
    for (const p of plist()) {
      const pl = S.planes[p.id], [a, b] = halfRange(p.id);
      let tilt = wingsTilt(p);
      if (tilt !== null) { pl.lost = 0; pl.lastTilt = tilt; } else if (state.input === "camera" && (pl.lost = (pl.lost || 0) + dt) < 0.3 && pl.lastTilt !== undefined) tilt = pl.lastTilt;   // tolera parpadeos (0,3 s)
      p.gs.wtHeld = tilt !== null;
      if (tilt !== null) { pl.tilt += (tilt - pl.tilt) * (1 - Math.pow(0.0004, dt)); pl.x += clamp(pl.tilt / 0.6, -1, 1) * (isKid(p.id) ? 300 : 380) * dt; }
      else {
        const hs = visHands(p);
        if (hs.length) {
          const tx = mapRect(p.id, { x: hs.reduce((s, h) => s + h.x, 0) / hs.length, y: 0 }, { x0: a, x1: b, y0: 0, y1: 0 }).x, dx = tx - pl.x;
          pl.x += dx * (1 - Math.pow(0.0003, dt)); pl.tilt += (clamp(dx / 200, -0.6, 0.6) - pl.tilt) * (1 - Math.pow(0.002, dt));
        }
      }
      pl.x = clamp(pl.x, a, b); pl.spin = Math.max(0, pl.spin - dt);
      (pl.trail ||= []).unshift({ x: pl.x, y: PLANE_Y + 26, a: 1 }); if (pl.trail.length > 14) pl.trail.pop();
      S.timers[p.id] -= dt;
      if (spawning && S.timers[p.id] <= 0) {
        const r = Math.random(), kind = r < 0.12 ? "ring" : r < 0.24 ? "storm" : "star";
        S.items.push({ id: p.id, kind, x: rand(a + 20, b - 20), y: -40, vy: (150 + prog() * 130) * (isKid(p.id) ? 0.65 : 1), t: rand(0, 6), dead: false });
        S.timers[p.id] = rand(0.5, 0.9);
      }
    }
    if (S.clouds.length < 6 && Math.random() < dt * 2) S.clouds.push({ x: rand(0, W), y: -80, s: rand(0.6, 1.4), vy: rand(40, 80) });
    for (const c of S.clouds) c.y += c.vy * dt;
    S.clouds = S.clouds.filter((c) => c.y < H + 100);
    for (const it of S.items) {
      it.y += it.vy * dt; it.t += dt;
      if (it.y > H + 40) it.dead = true;
      const pl = S.planes[it.id], p = players[it.id];
      if (it.dead || pl.spin > 0 || Math.abs(it.y - PLANE_Y) > 30 + it.vy * dt) continue;
      const px0 = pl.px ?? pl.x, lo = Math.min(px0, pl.x) - (it.kind === "ring" ? 30 : 38), hi = Math.max(px0, pl.x) + (it.kind === "ring" ? 30 : 38);
      if (it.x < lo || it.x > hi) continue;   // barrido del avión en el frame (no se salta objetos si va rápido)
      it.dead = true;
      if (it.kind === "storm") { pl.spin = 1; popup(pl.x, PLANE_Y - 50, "¡Turbulencia!", "#94a3b8", 18); sfx.wrong(); continue; }
      const pts = it.kind === "ring" ? 3 : 1;
      if (state.mode === "playing") { addScore(p, pts); inc(p, "stars", pts); }
      popup(pl.x, PLANE_Y - 50, `+${pts}`, it.kind === "ring" ? "#fde047" : p.color, 16 + pts * 3);
      burst(it.x, it.y, "#fde047", 10, 220); sfx.hit(pts);
    }
    for (const pl of S.planes) pl.px = pl.x;
    S.items = S.items.filter((it) => !it.dead);
  },
  draw(now) {
    const S = state.sky;
    vgrad(0, 0, W, H, "rgba(30,64,175,0.22)", "rgba(56,189,248,0.06)");   // cielo con profundidad
    for (const c of S.clouds) {
      const al = 0.10 + 0.07 * c.s;
      ctx.fillStyle = `rgba(255,255,255,${al})`;
      for (const [dx, dy, r] of [[0, 0, 34], [30, 6, 26], [-30, 8, 24], [12, -14, 22]]) { ctx.beginPath(); ctx.arc(c.x + dx * c.s, c.y + dy * c.s, r * c.s, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = `rgba(148,163,184,${al * 0.6})`; ctx.beginPath(); ctx.ellipse(c.x, c.y + 20 * c.s, 50 * c.s, 8 * c.s, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const it of S.items) {
      const bob = Math.sin(it.t * 4) * 3;
      if (it.kind === "star") {
        glow("#fde047", 14); ctx.fillStyle = "#fde047"; star(ctx, it.x, it.y + bob, 16, 7); ctx.fill(); ctx.shadowBlur = 0;
        ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 1.5; ctx.stroke();
        sparkle(it.x - 6, it.y + bob - 6, 5 + Math.sin(it.t * 8) * 1.5, "#fff", 0.8);
      } else if (it.kind === "ring") {
        glow("#fbbf24", 14); ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(it.x, it.y, 34, 14, 0, Math.PI, Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0;   // mitad trasera
        ctx.strokeStyle = "#fde68a"; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(it.x, it.y, 34, 14, 0, 0, Math.PI); ctx.stroke();   // mitad delantera, más clara
        ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(it.x, it.y, 34, 14, 0, 0.3, 1.3); ctx.stroke();
      } else drawStorm(it.x, it.y, it.t, state.lowFx);
    }
    for (const p of plist()) {
      const pl = S.planes[p.id];
      for (let i = 1; i < (pl.trail || []).length; i++) {   // estela de condensación
        const t = pl.trail[i], k = 1 - i / pl.trail.length;
        ctx.fillStyle = `rgba(255,255,255,${0.28 * k})`; ctx.beginPath(); ctx.arc(t.x, t.y + i * 9, 4 * k + 1, 0, Math.PI * 2); ctx.fill();
      }
      if (pl.spin > 0) { ctx.strokeStyle = "rgba(148,163,184,0.7)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pl.x, PLANE_Y, 50, now * 8, now * 8 + 4); ctx.stroke(); }
      drawPlane(pl.x, PLANE_Y, pl.tilt * 0.8 + pl.spin * Math.PI * 4, p.color);
      if (state.input === "camera" && p.active && wingsTilt(p) === null) txt("¡Abre los brazos!", pl.x, PLANE_Y + 62, 13, "#fbbf24");
    }
  },
  stat: (p) => `${G(p, "stars")} estrellas`,
};
