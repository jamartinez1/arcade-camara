import { H, LM, RS, W } from "../config.js";
import { clamp, distPointSeg, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, sideSlow } from "../core/settings.js";
import { addScore, pickTargetPlayer, plist, prog, reachOf, reachX, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { sparkle } from "../render/draw.js";

// Tolera que h.visible parpadee: la mano cuenta como presente 0.12 s tras perderse
const seen = (h, now) => { if (h.visible) h._vis = now; return h.visible || now - (h._vis ?? -9) < 0.12; };

// =============================================================================
// 11b. JUEGO 4 · BURBUJAS (pensado para los más peques: nunca se pierde)
// =============================================================================
const BUBBLE_SPRITE = (() => {
  const R = 40, size = Math.ceil((R * 2 + 6) * RS), c = R + 3;
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const g = cv.getContext("2d"); g.scale(RS, RS);
  const fill = g.createRadialGradient(c - R * 0.3, c - R * 0.3, R * 0.1, c, c, R);
  fill.addColorStop(0, "rgba(255,255,255,0.04)"); fill.addColorStop(0.8, "rgba(180,220,255,0.08)"); fill.addColorStop(1, "rgba(200,230,255,0.35)");
  g.fillStyle = fill; g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();
  let stroke = "rgba(200,230,255,0.8)";   // borde iridiscente (degradado cónico si el navegador lo soporta)
  if (g.createConicGradient) {
    stroke = g.createConicGradient(0, c, c);
    const cols = ["#7dd3fc", "#c4b5fd", "#f9a8d4", "#fde68a", "#86efac", "#7dd3fc"];
    cols.forEach((col, i) => stroke.addColorStop(i / (cols.length - 1), col));
  }
  g.strokeStyle = stroke; g.lineWidth = 2.5; g.globalAlpha = 0.85;
  g.beginPath(); g.arc(c, c, R - 1.5, 0, Math.PI * 2); g.stroke();
  g.globalAlpha = 0.9; g.fillStyle = "rgba(255,255,255,0.85)";
  g.beginPath(); g.ellipse(c - R * 0.38, c - R * 0.42, R * 0.18, R * 0.1, -0.6, 0, Math.PI * 2); g.fill();
  return { cv, size: size / RS, R };
})();

// Partes del cuerpo que revientan cosas: manos + cabeza + codos (con cámara)
function bodyHits(p, now) {
  const out = [];
  for (const h of p.hands) if (seen(h, now)) out.push({ x: h.x, y: h.y, r: handR(p), ax: h.visible ? h.px : h.x, ay: h.visible ? h.py : h.y });   // ax,ay: posición anterior (barrido)
  const L = p.landmarks;
  if (L && state.input === "camera") {
    if (L[LM.NOSE].v > 0.5) out.push({ x: L[LM.NOSE].x, y: L[LM.NOSE].y, r: Math.max(26, p.shoulderW * 0.35) });
    for (const i of [LM.L_EL, LM.R_EL]) if (L[i].v > 0.5) out.push({ x: L[i].x, y: L[i].y, r: 24 });
  }
  return out;
}
function spawnBubble(home, pg, yStart) {
  const rainbow = Math.random() < 0.08;
  const r = rainbow ? 32 : rand(22, 46);
  const x = reachX(home, r);
  state.bubbles.push({ home, rainbow, r, x0: x, x, y: yStart ?? H + r, vy: -rand(35, 65) * (1 + pg * 0.5),
    t: rand(0, 5), freq: rand(0.8, 1.6), phase: rand(0, 6.28), amp: rand(12, 35), dead: false });
}
function popBubble(b, p) {
  b.dead = true;
  state.rings.push({ x: b.x, y: b.y, r: b.r, life: 0.35 });
  for (let i = 0; i < 6; i++) {   // gotitas que salpican
    const a = rand(0, 6.28), v = rand(80, 200);
    state.drops.push({ x: b.x + Math.cos(a) * b.r * 0.8, y: b.y + Math.sin(a) * b.r * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.6, r: rand(1.5, 3.5), rainbow: b.rainbow });
  }
  burst(b.x, b.y, b.rainbow ? "#f9a8d4" : "#bae6fd", 10, 220);
  sfx.bubble();
  if (state.mode !== "playing") return;
  const pts = b.rainbow ? 3 : b.r > 36 ? 1 : 2;
  addScore(p, pts); p.popped++;
  popup(b.x, b.y - b.r, b.rainbow ? `🌈 +${pts}` : `+${pts}`, p.color, 16 + pts * 2);
}

export const BubbleGame = {
  name: "Burbujas", emoji: "🫧", hands: "circle",
  desc: "Para los más peques: revienta burbujas con las manos, la cabeza o los codos. ¡Nunca se pierde! Las 🌈 valen 3.",
  tip: "Revienta burbujas con las manos, la cabeza o los codos",
  reset() { state.bubbles = []; state.rings = []; state.drops = []; state.spawnTimer = 0.2; state.rainTimer = 18; },
  update(dt, now, spawning) {
    const pg = prog();
    if (spawning) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && state.bubbles.length < 16) { spawnBubble(pickTargetPlayer(), pg); state.spawnTimer = rand(0.35, 0.75); }
      state.rainTimer -= dt;
      if (state.rainTimer <= 0) {   // ¡lluvia de burbujas!
        state.rainTimer = rand(16, 22);
        for (let i = 0; i < 12; i++) spawnBubble(i % 2, pg, H + 40 + i * 25);
        popup(W / 2, H / 2 - 60, "¡LLUVIA DE BURBUJAS!", "#bae6fd", 30);
      }
    }
    for (const b of state.bubbles) {
      const box = reachOf(b.home);
      const linger = b.y > box.y0 && b.y < box.y1 ? 0.45 : 1;   // flotan más tiempo a la altura de su jugador
      b.t += dt; b.y += b.vy * dt * linger * sideSlow(b.x);
      b.x = clamp(b.x0 + Math.sin(b.t * b.freq + b.phase) * b.amp, b.r, W - b.r);
      if (b.y < -b.r * 2) b.dead = true;
    }
    for (const p of plist()) {
      const pts = bodyHits(p, now);
      if (!pts.length) continue;
      for (const b of state.bubbles) {
        if (b.dead) continue;
        for (const q of pts) if (distPointSeg(b.x, b.y, q.ax ?? q.x, q.ay ?? q.y, q.x, q.y) < b.r + q.r) { popBubble(b, p); break; }
      }
    }
    for (const r of state.rings) { r.r += 160 * dt; r.life -= dt; }
    for (const d of state.drops) { d.vy += 380 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
    state.drops = state.drops.filter((d) => d.life > 0);
    state.rings = state.rings.filter((r) => r.life > 0);
    state.bubbles = state.bubbles.filter((b) => !b.dead);
  },
  draw(now) {
    for (const b of state.bubbles) {
      const sz = BUBBLE_SPRITE.size * (b.r / BUBBLE_SPRITE.R);
      const w = Math.sin(b.t * 4 + b.phase) * 0.05;   // se deforma como una pompa de verdad
      if (b.rainbow) {
        const hue = (now * 120) % 360;
        ctx.globalAlpha = 0.35 + 0.2 * Math.sin(now * 6); ctx.fillStyle = `hsl(${hue},90%,70%)`;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.8, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.5; ctx.fillStyle = `hsl(${(hue + 120) % 360},90%,75%)`;
        ctx.beginPath(); ctx.arc(b.x + b.r * 0.15, b.y + b.r * 0.15, b.r * 0.45, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        sparkle(b.x + Math.cos(now * 3 + b.phase) * b.r * 0.9, b.y + Math.sin(now * 3 + b.phase) * b.r * 0.9, 6 + 2 * Math.sin(now * 9), "#fff", 0.9);
      }
      const w2 = sz * (1 + w), h2 = sz * (1 - w);
      ctx.drawImage(BUBBLE_SPRITE.cv, b.x - w2 / 2, b.y - h2 / 2, w2, h2);
    }
    ctx.lineWidth = 2; ctx.strokeStyle = "#e0f2fe";
    for (const r of state.rings) {
      const k = r.life / 0.35;
      ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = k * 0.5; ctx.beginPath(); ctx.arc(r.x, r.y, r.r * 0.7, 0, Math.PI * 2); ctx.stroke();
    }
    for (const d of state.drops) {
      ctx.globalAlpha = Math.min(1, d.life * 2.5); ctx.fillStyle = d.rainbow ? "#f9a8d4" : "#e0f2fe";
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
  stat: (p) => `${p.popped} burbujas`,
};
