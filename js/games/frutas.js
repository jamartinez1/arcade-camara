import { CONFIG, H, W } from "../config.js";
import { distPointSeg, hyp, pickWeighted, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, penaltyTxt, sideSlow } from "../core/settings.js";
import { addScore, pickTargetPlayer, plist, prog, reachX, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { drawRound, makeRoundSprite, star } from "../render/sprites.js";
import { glow, shade, sparkle } from "../render/draw.js";

// Tolera que h.visible parpadee: la mano cuenta como presente 0.12 s tras perderse
const seen = (h, now) => { if (h.visible) h._vis = now; return h.visible || now - (h._vis ?? -9) < 0.12; };

// =============================================================================
// 10. JUEGO 2 · CORTA FRUTAS (tus antebrazos son espadas)
// =============================================================================
const FRUITS = [
  { key: "sandia",   r: 38, skin: "#166534", flesh: "#ef4444", seed: "#1f2937", pts: 1, weight: 3 },
  { key: "naranja",  r: 28, skin: "#f97316", flesh: "#fdba74", seed: "#fff7ed", pts: 2, weight: 3 },
  { key: "manzana",  r: 27, skin: "#dc2626", flesh: "#fef3c7", seed: "#78350f", pts: 2, weight: 3 },
  { key: "limon",    r: 24, skin: "#eab308", flesh: "#fef9c3", seed: "#fefce8", pts: 2, weight: 2 },
  { key: "kiwi",     r: 22, skin: "#7c4a12", flesh: "#84cc16", seed: "#111827", pts: 3, weight: 2 },
  { key: "estrella", r: 24, skin: "#f59e0b", flesh: "#fef3c7", seed: "#ffffff", pts: 5, weight: 1 },
];
for (const t of FRUITS) {
  t.sprite = makeRoundSprite(t.r, (g, c, r, size) => {
    g.fillStyle = t.skin; g.fillRect(0, 0, size, size);
    if (t.key === "sandia") {           // rayas
      g.strokeStyle = "#22c55e"; g.lineWidth = r * 0.16;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(c + i * r * 0.42, c, r * 0.12, r * 1.1, 0, 0, Math.PI * 2); g.stroke(); }
    } else if (t.key === "naranja" || t.key === "limon") {   // poros
      g.fillStyle = "rgba(255,255,255,0.18)";
      for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(c + rand(-r, r), c + rand(-r, r), r * 0.05, 0, Math.PI * 2); g.fill(); }
    } else if (t.key === "kiwi") {      // pelusa
      g.strokeStyle = "rgba(255,220,150,0.25)"; g.lineWidth = 1;
      for (let i = 0; i < 40; i++) { const x = c + rand(-r, r), y = c + rand(-r, r); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y + 3); g.stroke(); }
    } else if (t.key === "estrella") {
      g.fillStyle = "#fde68a"; star(g, c, c, r * 0.75, r * 0.32); g.fill();
    }
    if (t.key === "manzana" || t.key === "naranja") {   // rabito y hoja
      g.strokeStyle = "#5b3a1e"; g.lineWidth = r * 0.1;
      g.beginPath(); g.moveTo(c, c - r * 0.7); g.lineTo(c + r * 0.08, c - r * 0.98); g.stroke();
      g.fillStyle = "#16a34a"; g.beginPath(); g.ellipse(c + r * 0.25, c - r * 0.85, r * 0.22, r * 0.1, -0.5, 0, Math.PI * 2); g.fill();
    }
  });
}

// La fruta CAE desde arriba, sobre la zona de alcance de uno de los jugadores
function launchFruit(pg, delay) {
  const bomb = Math.random() < 0.08 + pg * 0.12;
  const t = bomb ? null : pickWeighted(FRUITS);
  const r = bomb ? 26 : t.r;
  const x = reachX(pickTargetPlayer(), r);
  state.fruits.push({
    t, bomb, r, x, y: -r - 10,
    vx: rand(-50, 50),
    vy: rand(50, 140) * (1 + pg * 0.6) * (t && t.key === "estrella" ? 1.5 : 1),
    angle: rand(0, 6.28), spin: rand(-3, 3), delay, dead: false,
  });
}
const bladeOf = (h) => ({ bx: h.x, by: h.y, tx: h.x + h.dx * CONFIG.BLADE_LEN, ty: h.y + h.dy * CONFIG.BLADE_LEN });

function sliceFruit(f, p, mx, my, now) {
  f.dead = true;
  const playing = state.mode === "playing";
  if (f.bomb) {
    burst(f.x, f.y, "#f97316", 30, 540); burst(f.x, f.y, "#fde047", 20, 380); burst(f.x, f.y, "#334155", 14, 250);
    state.shake = 0.35; sfx.boom();
    if (playing) { addScore(p, -CONFIG.BOMB_PENALTY); p.bombs++; popup(f.x, f.y - 30, `¡BOMBA!${penaltyTxt(p, CONFIG.BOMB_PENALTY)}`, "#f87171", 26); }
    return;
  }
  const ang = Math.atan2(my, mx), nx = -Math.sin(ang), ny = Math.cos(ang);
  for (const side of [-1, 1]) {
    state.halves.push({ t: f.t, x: f.x + nx * side * 4, y: f.y + ny * side * 4,
      vx: f.vx * 0.4 + nx * side * 150 + mx * 0.01, vy: Math.min(f.vy * 0.4, 0) + ny * side * 150 - 120,
      angle: ang, spin: side * rand(2, 5), side, life: 1.6 });
  }
  burst(f.x, f.y, f.t.flesh, 16, 340); burst(f.x, f.y, "#ffffff", 5, 420);
  state.slashes.push({ x: f.x, y: f.y, nx: Math.cos(ang), ny: Math.sin(ang), len: f.r * 1.7, life: 0.22 });
  if (state.splats.length > 24) state.splats.shift();
  state.splats.push({ x: f.x, y: f.y, r: f.r * rand(1.1, 1.6), color: f.t.flesh, life: 1.4,
    blobs: [[rand(-1, 1), rand(-1, 1), rand(0.25, 0.5)], [rand(-1, 1), rand(-1, 1), rand(0.2, 0.4)], [rand(-1, 1), rand(-1, 1), rand(0.15, 0.3)]] });
  if (playing) {
    p.sliceCombo = now - p.lastSlice < 0.35 ? p.sliceCombo + 1 : 1;
    p.lastSlice = now;
    const bonus = p.sliceCombo >= 2 ? p.sliceCombo - 1 : 0, pts = f.t.pts + bonus;
    addScore(p, pts); p.sliced++; p.bestChain = Math.max(p.bestChain, p.sliceCombo);
    popup(f.x, f.y - f.r - 8, p.sliceCombo >= 2 ? `+${pts} ¡COMBO ×${p.sliceCombo}!` : `+${pts}`, p.color, 16 + Math.min(p.sliceCombo, 5) * 3);
  }
  sfx.slice(p.sliceCombo);
}

function drawBomb(f, now) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 14);
  ctx.save(); ctx.translate(f.x, f.y);
  ctx.globalAlpha = 0.18 + 0.2 * pulse; ctx.fillStyle = "#ef4444";   // aura de peligro
  ctx.beginPath(); ctx.arc(0, 0, f.r + 9 + pulse * 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.rotate(Math.sin(now * 5 + f.x) * 0.12);
  const gr = ctx.createRadialGradient(-f.r * 0.35, -f.r * 0.4, 2, 0, 0, f.r);
  gr.addColorStop(0, "#94a3b8"); gr.addColorStop(0.35, "#334155"); gr.addColorStop(1, "#020617");
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.ellipse(-f.r * 0.35, -f.r * 0.42, f.r * 0.22, f.r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.5 * pulse;
  ctx.beginPath(); ctx.arc(0, 0, f.r + 3, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = "#ef4444"; ctx.font = `900 ${f.r}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("✕", 0, 2); ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#475569"; ctx.fillRect(-6, -f.r - 3, 12, 6);        // casquillo
  ctx.strokeStyle = "#a16207"; ctx.lineWidth = 3;     // mecha
  ctx.beginPath(); ctx.moveTo(0, -f.r - 2); ctx.quadraticCurveTo(6, -f.r - 12, 12, -f.r - 14); ctx.stroke();
  sparkle(12, -f.r - 14, 7 + 4 * Math.sin(now * 40), Math.sin(now * 30) > 0 ? "#fde047" : "#fb923c", 0.95);
  ctx.restore();
}
function drawHalf(h) {
  const r = h.t.r, a0 = h.side > 0 ? 0 : Math.PI;
  ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.angle); ctx.globalAlpha = Math.min(1, h.life * 1.5);
  ctx.fillStyle = h.t.skin; ctx.beginPath(); ctx.arc(0, 0, r, a0, a0 + Math.PI); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(h.t.flesh, 0.45); ctx.beginPath(); ctx.arc(0, 0, r * 0.88, a0, a0 + Math.PI); ctx.closePath(); ctx.fill();   // corteza clara
  ctx.fillStyle = h.t.flesh; ctx.beginPath(); ctx.arc(0, 0, r * 0.8, a0, a0 + Math.PI); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.28)"; ctx.beginPath(); ctx.arc(-r * 0.15, h.side * r * 0.2, r * 0.45, a0, a0 + Math.PI); ctx.closePath(); ctx.fill();   // brillo jugoso
  ctx.fillStyle = h.t.seed;
  for (const sx of [-0.45, 0, 0.45]) { ctx.beginPath(); ctx.ellipse(sx * r, h.side * r * 0.35, r * 0.06, r * 0.1, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore(); ctx.globalAlpha = 1;
}

export const FruitGame = {
  name: "Corta Frutas", emoji: "🗡️", hands: "sword",
  desc: "Tus antebrazos son espadas: corta la fruta que cae del cielo con movimientos rápidos. Varias seguidas = combo. ¡Evita las bombas!",
  tip: "Corta la fruta que cae · evita las bombas ✕",
  reset() { state.fruits = []; state.halves = []; state.splats = []; state.slashes = []; state.waveTimer = 0.6; },
  update(dt, now, spawning) {
    const pg = prog();
    if (spawning) {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0) {
        const n = 1 + Math.floor(Math.random() * (1.5 + pg * 2.5));
        for (let i = 0; i < n; i++) launchFruit(pg, i * rand(0.15, 0.35));
        state.waveTimer = rand(1.0, 1.6) - pg * 0.5;
      }
    }
    for (const f of state.fruits) {
      if (f.delay > 0) { f.delay -= dt; continue; }
      const s = sideSlow(f.x);
      f.vy += CONFIG.FRUIT_FALL_G * dt * s; f.x += f.vx * dt * s; f.y += f.vy * dt * s; f.angle += f.spin * dt;
      if (f.x < f.r) { f.x = f.r; f.vx = Math.abs(f.vx); }            // rebota en las paredes
      if (f.x > W - f.r) { f.x = W - f.r; f.vx = -Math.abs(f.vx); }
      if (f.y > H + 90) f.dead = true;
    }
    // Espadas: barrido entre la posición anterior y la actual (no se escapan frutas entre frames)
    for (const p of plist()) for (const h of p.hands) {
      if (!seen(h, now)) { h.blade = null; h.trail.length = 0; continue; }
      if (!h.visible) continue;   // parpadeo breve: conserva espada y estela, sin cortar
      const cur = bladeOf(h), prev = h.blade || cur;
      h.blade = cur;
      const speed = Math.max(hyp(cur.tx - prev.tx, cur.ty - prev.ty), hyp(cur.bx - prev.bx, cur.by - prev.by)) / dt;
      h.trail.push({ x: cur.tx, y: cur.ty, t: now });
      while (h.trail.length && now - h.trail[0].t > 0.16) h.trail.shift();
      if (speed < CONFIG.SLICE_SPEED * (isKid(p.id) ? CONFIG.KID_SLICE : 1)) continue;
      for (const f of state.fruits) {
        if (f.dead || f.delay > 0) continue;
        for (let k = 0; k <= 4; k++) {
          const q = k / 4;
          const ax = prev.bx + (cur.bx - prev.bx) * q, ay = prev.by + (cur.by - prev.by) * q;
          const bx = prev.tx + (cur.tx - prev.tx) * q, by = prev.ty + (cur.ty - prev.ty) * q;
          if (distPointSeg(f.x, f.y, ax, ay, bx, by) < f.r) { sliceFruit(f, p, cur.tx - prev.tx, cur.ty - prev.ty, now); break; }
        }
      }
    }
    for (const h of state.halves) { h.vy += CONFIG.FRUIT_G * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.angle += h.spin * dt; h.life -= dt; }
    state.halves = state.halves.filter((h) => h.life > 0 && h.y < H + 80);
    for (const s of state.splats) s.life -= dt;
    for (const s of state.slashes) s.life -= dt;
    state.slashes = state.slashes.filter((s) => s.life > 0);
    state.splats = state.splats.filter((s) => s.life > 0);
    state.fruits = state.fruits.filter((f) => !f.dead);
  },
  draw(now) {
    for (const s of state.splats) {
      ctx.globalAlpha = Math.min(0.35, s.life * 0.3); ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      if (s.blobs) for (const b of s.blobs) { ctx.beginPath(); ctx.arc(s.x + b[0] * s.r, s.y + b[1] * s.r, s.r * b[2], 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    for (const h of state.halves) drawHalf(h);
    for (const f of state.fruits) {
      if (f.delay > 0) continue;
      if (f.y < -f.r * 0.5) {   // aviso de lo que va a caer (rojo si es bomba)
        ctx.fillStyle = f.bomb ? "rgba(248,113,113,0.85)" : "rgba(255,255,255,0.6)";
        ctx.beginPath(); ctx.moveTo(f.x - 9, 4); ctx.lineTo(f.x + 9, 4); ctx.lineTo(f.x, 15 + 3 * Math.sin(now * 12)); ctx.fill();
        continue;
      }
      if (f.bomb) drawBomb(f, now);
      else {
        if (f.t.key === "estrella") {
          ctx.save(); glow("#fbbf24", 24);
          ctx.fillStyle = "rgba(251,191,36,0.22)"; ctx.beginPath(); ctx.arc(f.x, f.y, f.r + 9 + Math.sin(now * 8) * 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          for (let i = 0; i < 3; i++) { const a = now * 3 + i * 2.09; sparkle(f.x + Math.cos(a) * (f.r + 10), f.y + Math.sin(a) * (f.r + 10), 5, "#fff7cc", 0.9); }
        }
        drawRound(f.t.sprite, f.x, f.y, f.angle);
      }
    }
    // destello del corte: línea blanca que se estrecha
    ctx.lineCap = "round";
    for (const sl of state.slashes) {
      const k = sl.life / 0.22, L = sl.len * (1.3 - k * 0.3);
      ctx.save(); glow("#ffffff", 14); ctx.globalAlpha = k; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 + 6 * k;
      ctx.beginPath(); ctx.moveTo(sl.x - sl.nx * L, sl.y - sl.ny * L); ctx.lineTo(sl.x + sl.nx * L, sl.y + sl.ny * L); ctx.stroke(); ctx.restore();
      sparkle(sl.x, sl.y, 10 + 14 * k, "#fff", k);
    }
    ctx.globalAlpha = 1;
  },
  stat: (p) => `${p.sliced} frutas · ${p.bombs} bombas · combo ×${p.bestChain}`,
};
