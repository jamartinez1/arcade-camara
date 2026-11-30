import { CONFIG, H, W } from "../config.js";
import { clamp, hyp, pickWeighted, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR } from "../core/settings.js";
import { addScore, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { star } from "../render/sprites.js";
import { fingersAvail } from "../input/tracking.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 27. JUEGO 22 · MÁQUINA DE GARRA (coger con puño/pinza, soltar sobre tu tobogán)
// =============================================================================
const CLAW = { floor: H - 46, left: 150, right: W - 150, chute: [{ x0: 28, x1: 128 }, { x0: W - 128, x1: W - 28 }] };
const PRIZES = [
  { k: "osito", color: "#f59e0b", pts: 2, weight: 4, r: 26 }, { k: "conejo", color: "#f9a8d4", pts: 2, weight: 3, r: 24 },
  { k: "dino", color: "#4ade80", pts: 3, weight: 2, r: 28 }, { k: "estrella", color: "#fde047", pts: 5, weight: 1, r: 22 },
];
function spawnPrize(onFloor) {
  const t = pickWeighted(PRIZES), r = t.r;
  state.claw.prizes.push({ t, r, x: rand(CLAW.left + r, CLAW.right - r), y: onFloor ? CLAW.floor - r - rand(0, 50) : -r - 10,
                           vx: 0, vy: 0, held: null, hover: [0, 0], hoverRel: 0, dead: false, wob: rand(0, 6), sq: 0 });
}
// Seguimiento de mano: tolera parpadeos de `visible` y recuerda cuándo se vio cerrada por última vez
// (histéresis: no se suelta por un solo frame de detección fallida).
function track(map, h, now) {
  let m = map.get(h);
  if (!m) { m = { seen: -9, grabSeen: -9 }; map.set(h, m); }
  if (h.visible) { m.seen = now; if (h.grab) m.grabSeen = now; }
  m.vis = now - m.seen < 0.2;
  return m;
}
function segDist(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return hyp(cx - (ax + dx * t), cy - (ay + dy * t));
}
function drawPrize(q, now) {
  const { x, y, r } = q, c = q.t.color, k = q.t.k, ear = shade(c, -0.18);
  ctx.save();
  ctx.translate(x, y + r);   // el aplastado se hace desde el suelo
  ctx.scale(1 + q.sq * 0.16, 1 - q.sq * 0.16);
  if (q.held) ctx.rotate(Math.sin(now * 6 + q.wob) * 0.08);
  ctx.translate(0, -r);
  if (k === "estrella") {
    glow("rgba(253,224,71,0.8)", 14);
    ctx.fillStyle = shade(c, -0.25); star(ctx, 0, 1.5, r, r * 0.45); ctx.fill();
    ctx.fillStyle = c; star(ctx, 0, 0, r * 0.92, r * 0.42); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); ctx.ellipse(-r * 0.2, -r * 0.3, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.arc(-r * 0.2, 0, r * 0.07, 0, Math.PI * 2); ctx.arc(r * 0.2, 0, r * 0.07, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = ear;
    if (k === "conejo") { for (const sx of [-0.45, 0.45]) { ctx.beginPath(); ctx.ellipse(sx * r, -r * 1.1, r * 0.22, r * 0.6, sx * 0.2, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#fbcfe8"; for (const sx of [-0.45, 0.45]) { ctx.beginPath(); ctx.ellipse(sx * r, -r * 1.1, r * 0.1, r * 0.4, sx * 0.2, 0, Math.PI * 2); ctx.fill(); } }
    else if (k === "osito") { for (const sx of [-0.65, 0.65]) { ctx.beginPath(); ctx.arc(sx * r, -r * 0.7, r * 0.32, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = shade(c, 0.35); for (const sx of [-0.65, 0.65]) { ctx.beginPath(); ctx.arc(sx * r, -r * 0.7, r * 0.15, 0, Math.PI * 2); ctx.fill(); } }
    else if (k === "dino") { ctx.beginPath(); for (let i = -2; i <= 2; i++) { ctx.moveTo(i * r * 0.35 - r * 0.15, -r * 0.8); ctx.lineTo(i * r * 0.35, -r * 1.25); ctx.lineTo(i * r * 0.35 + r * 0.15, -r * 0.8); } ctx.fill(); }
    orb(0, 0, r, c, { shine: 0.5 });
    if (k === "osito" || k === "conejo") { ctx.fillStyle = shade(c, 0.5); ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.38, r * 0.28, 0, 0, Math.PI * 2); ctx.fill(); }   // hocico claro
    ctx.fillStyle = "#1f2937";   // ojos y boca
    ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2); ctx.arc(r * 0.3, -r * 0.15, r * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-r * 0.33, -r * 0.19, r * 0.035, 0, Math.PI * 2); ctx.arc(r * 0.27, -r * 0.19, r * 0.035, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1f2937"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, r * 0.15, r * 0.3, 0.2, Math.PI - 0.2); ctx.stroke();
  }
  ctx.restore();
}
function drawClaw(q, p, now) {   // garra que cuelga del raíl y sujeta el peluche
  const hubY = q.y - q.r - 16, sw = Math.sin(now * 6 + q.wob) * 2;
  ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(q.x, 100); ctx.lineTo(q.x + sw, hubY); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.x - 1, 100); ctx.lineTo(q.x - 1 + sw, hubY); ctx.stroke();
  ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 5; ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(q.x + sw + s * 6, hubY + 2); ctx.quadraticCurveTo(q.x + s * (q.r + 12), hubY + q.r * 0.7, q.x + s * (q.r * 0.7), q.y + q.r * 0.25); ctx.stroke();
  }
  ctx.lineCap = "butt";
  orb(q.x + sw, hubY, 9, "#94a3b8", { shine: 0.5 });
  ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(q.x + sw, hubY, 3, 0, Math.PI * 2); ctx.fill();
}
export const ClawGame = {
  name: "Máquina de garra", emoji: "🕹️", hands: "circle",
  desc: "Cierra la mano (puño o pinza 🤏) sobre un peluche para cogerlo, llévalo a tu tobogán y abre la mano para soltarlo. La estrella vale 5.",
  tip: "Cierra la mano para coger · ábrela sobre tu tobogán",
  testHint: "MODO PRUEBA · J1: mantén el clic para agarrar · J2: mantén Espacio",
  reset() { state.claw = { prizes: [], hm: new WeakMap() }; for (let i = 0; i < 7; i++) spawnPrize(true); },
  update(dt, now, spawning) {
    const S = state.claw;
    if (spawning && S.prizes.length < 7) spawnPrize(false);
    for (const p of plist()) for (const h of p.hands) track(S.hm, h, now);
    for (const q of S.prizes) {
      q.sq = Math.max(0, q.sq - dt * 6);
      if (q.held) {
        const { p, h } = q.held, ch = CLAW.chute[p.id], inChute = q.x > ch.x0 && q.x < ch.x1 && q.y > 110;
        const fingers = fingersAvail(p), m = track(S.hm, h, now);
        if (inChute) q.hoverRel += dt; else q.hoverRel = 0;
        // suelta si se pierde la mano (>0,2 s) o si lleva abierta más de 0,2 s: un parpadeo no la suelta
        const release = !m.vis || (fingers ? now - m.grabSeen > 0.2 : q.hoverRel > 0.4);   // sin dedos: se suelta solo sobre el tobogán
        if (!release) {
          const k = 1 - Math.exp(-dt * 30);
          q.x += (h.x - q.x) * k; q.y += (h.y - 8 - q.y) * k; q.vx = h.vx * 0.5; q.vy = h.vy * 0.5; continue;
        }
        q.held = null; h.noGrabUntil = now + 0.5;
        if (inChute) {
          q.dead = true;
          if (state.mode === "playing") { addScore(p, q.t.pts); inc(p, "prizes"); }
          popup(q.x, q.y - 30, `+${q.t.pts} ${q.t.k}`, p.color, 20); burst(q.x, q.y, q.t.color, 20, 300); sfx.win();
          continue;
        }
        sfx.miss();
      }
      q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.98;
      if (q.y > CLAW.floor - q.r) { if (q.vy > 160) q.sq = Math.min(1, q.vy / 600); q.y = CLAW.floor - q.r; q.vy = Math.abs(q.vy) < 60 ? 0 : -Math.abs(q.vy) * 0.3; q.vx *= 0.8; }
      if (q.x < CLAW.left + q.r) { q.x = CLAW.left + q.r; q.vx = Math.abs(q.vx); }   // los peluches viven entre los dos toboganes
      if (q.x > CLAW.right - q.r) { q.x = CLAW.right - q.r; q.vx = -Math.abs(q.vx); }
    }
    for (const p of plist()) for (const h of p.hands) {
      const m = track(S.hm, h, now);
      if (!m.vis || now < h.noGrabUntil || S.prizes.some((q) => q.held && q.held.h === h)) continue;
      const fingers = fingersAvail(p), R = handR(p) * 1.1;
      for (const q of S.prizes) {
        if (q.held || q.dead || segDist(h.px, h.py, h.x, h.y, q.x, q.y) > q.r + R) continue;   // segmento: no se escapa si la mano va rápida
        let take;
        if (fingers) take = (h.grab && now - h.grabT < CONFIG.GRAB_WINDOW) || (now - m.grabSeen < 0.08 && now - h.grabT < CONFIG.GRAB_WINDOW);   // mano recién cerrada sobre el peluche
        else { q.hover[p.id] += dt; take = q.hover[p.id] > 0.6; }           // sin dedos: mano quieta encima 0,6 s
        if (!take) continue;
        q.held = { p, h }; q.hoverRel = 0; q.hover = [0, 0]; q.sq = 0.6; sfx.catch(); popup(q.x, q.y - q.r - 8, "¡Cogido!", p.color, 14);
        break;
      }
    }
    for (const q of S.prizes) if (!q.held) q.hover = q.hover.map((v) => Math.max(0, v - dt * 0.5));
    S.prizes = S.prizes.filter((q) => !q.dead);
  },
  draw(now) {
    const gl = CLAW.right - CLAW.left;
    vgrad(CLAW.left, 100, gl, CLAW.floor - 100, "rgba(186,230,253,0.10)", "rgba(255,255,255,0.03)");   // cristal
    ctx.fillStyle = "rgba(255,255,255,0.07)";   // reflejos en diagonal
    ctx.beginPath(); ctx.moveTo(CLAW.left + 40, 100); ctx.lineTo(CLAW.left + 90, 100); ctx.lineTo(CLAW.left + 20, CLAW.floor); ctx.lineTo(CLAW.left, CLAW.floor); ctx.lineTo(CLAW.left, 160); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.28)"; ctx.lineWidth = 3; ctx.strokeRect(CLAW.left, 100, gl, CLAW.floor - 100);
    panel(CLAW.left - 6, 92, gl + 12, 14, 6, "#64748b", "#334155");   // raíl superior
    vgrad(CLAW.left, CLAW.floor, gl, 46, "rgba(148,163,184,0.5)", "rgba(51,65,85,0.5)");   // suelo
    ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.fillRect(CLAW.left, CLAW.floor, gl, 3);
    const holding = [false, false];
    for (const q of state.claw.prizes) if (q.held) { const ch = CLAW.chute[q.held.p.id]; if (q.x > ch.x0 && q.x < ch.x1) holding[q.held.p.id] = true; }
    for (const p of plist()) {   // tobogán de cada jugador
      const ch = CLAW.chute[p.id], mx = (ch.x0 + ch.x1) / 2, hot = holding[p.id];
      ctx.globalAlpha = hot ? 0.38 + Math.sin(now * 12) * 0.08 : 0.2;
      panel(ch.x0, 110, ch.x1 - ch.x0, H - 110, 14, shade(p.color, 0.1), shade(p.color, -0.45));
      ctx.globalAlpha = 1;
      if (hot) glow(p.color, 18);
      ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -now * 20; ctx.strokeRect(ch.x0, 110, ch.x1 - ch.x0, H - 110); ctx.setLineDash([]); ctx.lineDashOffset = 0;
      ctx.shadowBlur = 0;
      txt("TOBOGÁN", mx, 135, 11, p.color); txt(`J${p.id + 1}`, mx, 158, 18, p.color, "center", 900);
      for (let i = 0; i < 3; i++) { const k = (now * 0.8 + i / 3) % 1; ctx.globalAlpha = Math.sin(k * Math.PI); txt("⬇", mx, 185 + k * 70, 20, p.color); }
      ctx.globalAlpha = 1;
    }
    for (const q of state.claw.prizes) {   // sombra en el suelo (más suave cuanto más alto está)
      const hgt = clamp((CLAW.floor - q.y - q.r) / 300, 0, 1), sx = q.held ? 0.7 : 1;
      groundShadow(q.x, CLAW.floor + 4, q.r * (1 - hgt * 0.4) * sx * 1.05, q.r * 0.26, 0.32 * (1 - hgt * 0.7));
    }
    for (const q of state.claw.prizes) if (!q.held) drawPrize(q, now);
    for (const q of state.claw.prizes) if (q.held) {
      const p = q.held.p;
      drawClaw(q, p, now);
      ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + Math.sin(now * 8) * 0.15; ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 8, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      drawPrize(q, now);
    }
  },
  stat: (p) => `${G(p, "prizes")} peluches`,
};
