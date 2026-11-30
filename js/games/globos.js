import { CONFIG, H, RS, W } from "../config.js";
import { clamp, distPointSeg, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, penaltyTxt, sideSlow, SOLO } from "../core/settings.js";
import { addScore, players, plist, prog, reachX, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, sparkle } from "../render/draw.js";

// Tolera que h.visible parpadee: la mano cuenta como presente 0.12 s tras perderse
const seen = (h, now) => { if (h.visible) h._vis = now; return h.visible || now - (h._vis ?? -9) < 0.12; };

// =============================================================================
// 11. JUEGO 3 · REVIENTA GLOBOS
// =============================================================================
const balloonColor = (kind) => (kind === 2 ? "#fbbf24" : players[kind].color);   // J1, J2, dorado
const balloonCache = new Map();
function balloonSprite(i) {   // se pinta la primera vez de cada color (el de J2 se puede cambiar)
  const col = balloonColor(i), key = `${i}${col}`;
  if (!balloonCache.has(key)) balloonCache.set(key, paintBalloon(col, i));
  return balloonCache.get(key);
}
function paintBalloon(col, i) {
  const R = 32, w = Math.ceil((R * 2 + 8) * RS), h = Math.ceil((R * 2.4 + 16) * RS);
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d"); g.scale(RS, RS);
  const cx = R + 4, cy = R * 1.18 + 4;
  const gr = g.createRadialGradient(cx - R * 0.35, cy - R * 0.45, 3, cx, cy, R * 1.25);
  gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.18, col); gr.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy, R, R * 1.18, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.55; g.fillStyle = gr; g.fill(); g.globalAlpha = 1;
  g.fillStyle = col; g.beginPath();      // nudo
  g.moveTo(cx, cy + R * 1.16); g.lineTo(cx - 6, cy + R * 1.18 + 8); g.lineTo(cx + 6, cy + R * 1.18 + 8); g.closePath(); g.fill();
  g.fillStyle = "rgba(255,255,255,0.9)"; g.font = `900 ${R * 0.9}px system-ui, sans-serif`;   // número (no depender sólo del color)
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(i === 2 ? "★" : String(i + 1), cx, cy + 2);
  return { cv, w: w / RS, h: h / RS, ax: cx, ay: cy, R };
}

function spawnBalloon(pg) {
  const roll = Math.random();
  const kind = roll < 0.1 ? 2 : SOLO() || roll < 0.55 ? 0 : 1;      // 0 = J1, 1 = J2, 2 = dorado
  let x;
  if (kind === 2) x = rand(60, W - 60);
  else x = Math.random() < 0.8 ? reachX(kind, 36) : rand(50, W - 50);   // cada color sale sobre todo al alcance de su dueño
  const r = kind === 2 ? 24 : rand(28, 36);
  state.balloons.push({
    kind, r, x0: x, x, y: H + r * 1.3, vy: -rand(80, 140) * (1 + pg * 0.9) * (kind === 2 ? 1.5 : 1),
    t: 0, freq: rand(1.2, 2.2), phase: rand(0, 6.28), amp: rand(10, 30), dead: false,
  });
}
function popBalloon(b, p) {
  b.dead = true;
  const col = balloonColor(b.kind);
  burst(b.x, b.y, col, 18, 320); sfx.pop();
  state.pops.push({ x: b.x, y: b.y, r: b.r, color: col, life: 0.4 });   // anillo + trozos de goma
  for (let i = 0; i < 7 && state.pops.length < 60; i++) {
    const a = (i / 7) * Math.PI * 2 + rand(-0.3, 0.3), v = rand(120, 280);
    state.pops.push({ shard: true, x: b.x + Math.cos(a) * b.r * 0.5, y: b.y + Math.sin(a) * b.r * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80,
      rot: rand(0, 6), vr: rand(-9, 9), color: col, life: 0.7, max: 0.7, s: b.r * rand(0.18, 0.32) });
  }
  if (state.mode !== "playing") return;
  if (b.kind === 2) { addScore(p, CONFIG.BALLOON_GOLD); p.popped++; popup(b.x, b.y - b.r - 8, `¡DORADO! +${CONFIG.BALLOON_GOLD}`, "#fbbf24", 22); }
  else if (b.kind === p.id) { addScore(p, CONFIG.BALLOON_OWN); p.popped++; popup(b.x, b.y - b.r - 8, `+${CONFIG.BALLOON_OWN}`, p.color, 18); }
  else { addScore(p, -CONFIG.BALLOON_WRONG); p.wrong++; popup(b.x, b.y - b.r - 8, `¡Ese no!${penaltyTxt(p, CONFIG.BALLOON_WRONG)}`, "#f87171", 18); sfx.wrong(); }
}

export const BalloonGame = {
  name: "Revienta Globos", emoji: "🎈", hands: "circle",
  desc: "Revienta con las manos los globos de TU color (+2). Los del rival te restan 1. Los dorados ★ valen 5 para cualquiera.",
  tip: "Revienta los de TU color · los dorados ★ valen 5",
  reset() { state.balloons = []; state.pops = []; state.spawnTimer = 0.3; },
  update(dt, now, spawning) {
    const pg = prog();
    if (spawning) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) { spawnBalloon(pg); state.spawnTimer = rand(0.45, 0.9) * (1 - pg * 0.45); }
    }
    for (const b of state.balloons) {
      b.t += dt; b.y += b.vy * dt * sideSlow(b.x); b.x = b.x0 + Math.sin(b.t * b.freq + b.phase) * b.amp;
      if (b.y < -b.r * 2.6) b.dead = true;
    }
    for (const p of plist()) for (const h of p.hands) {
      if (!seen(h, now)) continue;
      const ax = h.visible ? h.px : h.x, ay = h.visible ? h.py : h.y;   // barrido px,py → x,y: no se atraviesan globos
      for (const b of state.balloons) {
        if (!b.dead && b.y < H - b.r * 0.5 && distPointSeg(b.x, b.y, ax, ay, h.x, h.y) < b.r * 1.05 + handR(p)) popBalloon(b, p);
      }
    }
    for (const q of state.pops) {
      q.life -= dt;
      if (q.shard) { q.vy += 520 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; }
      else q.r += 150 * dt;
    }
    state.pops = state.pops.filter((q) => q.life > 0);
    state.balloons = state.balloons.filter((b) => !b.dead);
  },
  draw(now) {
    ctx.lineCap = "round";
    for (const b of state.balloons) {
      const s = b.r / 32, sp = balloonSprite(b.kind), ph = b.t * b.freq + b.phase;
      const tilt = clamp(Math.cos(ph) * b.amp * b.freq / 260, -0.35, 0.35), br = Math.sin(b.t * 5 + b.phase) * 0.025;   // se inclina al balancearse y «respira»
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(tilt); ctx.scale(1 + br, 1 - br);
      if (b.kind === 2) {   // dorado: aura y destellos
        glow("#fbbf24", 24);
        ctx.fillStyle = "rgba(251,191,36,0.18)"; ctx.beginPath(); ctx.ellipse(0, 0, b.r + 9 + Math.sin(now * 6) * 3, b.r * 1.18 + 9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      const ky = b.r * 1.18 + 8 * s;   // cuerda
      ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, ky);
      ctx.quadraticCurveTo(Math.sin(b.t * 3 + b.phase) * 10 - tilt * 30, ky + 30 * s, Math.sin(b.t * 2) * 6 - tilt * 50, ky + 60 * s);
      ctx.stroke();
      ctx.drawImage(sp.cv, -sp.ax * s, -sp.ay * s, sp.w * s, sp.h * s);
      ctx.restore();
      if (b.kind === 2) for (let i = 0; i < 2; i++) { const a = now * 3 + i * 3.14; sparkle(b.x + Math.cos(a) * (b.r + 12), b.y + Math.sin(a) * (b.r * 1.2 + 10), 5 + 2 * Math.sin(now * 9 + i), "#fff7cc", 0.9); }
    }
    for (const q of state.pops) {
      if (q.shard) {   // trozos de goma que caen
        ctx.save(); ctx.globalAlpha = Math.min(1, q.life / q.max * 1.4); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.fillStyle = q.color;
        ctx.beginPath(); ctx.moveTo(-q.s, 0); ctx.quadraticCurveTo(0, -q.s * 0.9, q.s, 0); ctx.quadraticCurveTo(0, q.s * 0.35, -q.s, 0); ctx.fill(); ctx.restore();
      } else {
        const k = q.life / 0.4;
        ctx.globalAlpha = k * 0.8; ctx.strokeStyle = q.color; ctx.lineWidth = 2 + 5 * k;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.stroke();
        sparkle(q.x, q.y, q.r * 0.7 * k, "#fff", k);
      }
    }
    ctx.globalAlpha = 1;
  },
  stat: (p) => `${p.popped} globos buenos · ${p.wrong} del rival`,
};
