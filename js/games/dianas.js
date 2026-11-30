import { H, W } from "../config.js";
import { clamp, distPointSeg, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, ids, isKid } from "../core/settings.js";
import { addScore, players, plist, prog, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, shade, sparkle, txt } from "../render/draw.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 18. JUEGO 13 · DIANAS (golpea rápido las de tu color)
// =============================================================================
function spawnTarget(owner) {
  const kid = owner >= 0 && isKid(owner), r = 30 * (kid ? 1.3 : 1);
  const box = owner >= 0 ? reachOf(owner) : { x0: 80, x1: W - 80, y0: 130, y1: H - 60 };
  state.targets.push({ owner, r, x: clamp(rand(box.x0, box.x1), r + 10, W - r - 10), y: clamp(rand(box.y0, box.y1), 100 + r, H - r - 10),
                       t: 0, life: 1.8 * (kid ? 1.6 : 1) * (owner < 0 ? 0.8 : 1), dead: false });
}
export const TargetGame = {
  name: "Dianas", emoji: "🥊", hands: "circle",
  desc: "Golpea rápido las dianas de tu color antes de que desaparezcan: cuanto antes, más puntos. Las doradas ★ son para quien llegue primero.",
  tip: "Golpea rápido las dianas de tu color",
  reset() { state.targets = []; state.tgFx = []; state.tgTimer = [0.5, 0.7]; state.goldTimer = 6; },
  update(dt, now, spawning) {
    if (spawning) {
      for (const id of ids()) {
        state.tgTimer[id] -= dt;
        if (state.tgTimer[id] <= 0 && state.targets.filter((t) => t.owner === id).length < 2) { spawnTarget(id); state.tgTimer[id] = rand(0.5, 1.0) * (1 - prog() * 0.4); }
      }
      state.goldTimer -= dt;
      if (state.goldTimer <= 0) { spawnTarget(-1); state.goldTimer = rand(6, 10); }
    }
    for (const t of state.targets) { t.t += dt; if (t.t > t.life) t.dead = true; }
    for (const p of plist()) p.hands.forEach((h, k) => {
      const g = p.gs, key = "sw" + k;
      if (!h.visible) { g[key] = 0; return; }
      // histéresis del golpe: se activa por encima de un umbral alto y aguanta hasta bajar del bajo (+0,12 s de gracia)
      const sp = hyp(h.vx, h.vy), hi = isKid(p.id) ? 120 : 250, lo = hi * 0.6;
      if (sp >= hi) g[key] = 0.12; else if (sp < lo) g[key] = (g[key] || 0) - dt;   // entre lo y hi: se mantiene
      if ((g[key] || 0) <= 0) return;   // hay que golpear, no sólo tocar
      const px = h.x - clamp(h.vx * dt, -160, 160), py = h.y - clamp(h.vy * dt, -160, 160);   // trazo del frame: px,py → x,y
      for (const t of state.targets) {
        if (t.dead || (t.owner >= 0 && t.owner !== p.id) || distPointSeg(t.x, t.y, px, py, h.x, h.y) > t.r + handR(p)) continue;
        t.dead = true;
        const pts = t.owner < 0 ? 5 : t.t < t.life / 3 ? 3 : t.t < (2 * t.life) / 3 ? 2 : 1;
        if (state.mode === "playing") { addScore(p, pts); inc(p, "targets"); }
        popup(t.x, t.y - t.r - 6, `+${pts}`, t.owner < 0 ? "#fbbf24" : p.color, 16 + pts * 2);
        burst(t.x, t.y, t.owner < 0 ? "#fbbf24" : p.color, 16, 300); sfx.smash();
        (state.tgFx ||= []).push({ x: t.x, y: t.y, r: t.r, col: t.owner < 0 ? "#fbbf24" : p.color, t: 0 });
      }
    });
    if (state.tgFx) { for (const f of state.tgFx) f.t += dt; state.tgFx = state.tgFx.filter((f) => f.t < 0.45); }
    state.targets = state.targets.filter((t) => !t.dead);
  },
  draw(now) {
    for (const t of state.targets) {
      const gold = t.owner < 0, col = gold ? "#fbbf24" : players[t.owner].color, k = 1 - t.t / t.life;
      const pop = Math.min(1, t.t / 0.18), sc = 1 - Math.pow(1 - pop, 3) * 0.6 + (pop < 1 ? 0 : 0), warn = k < 0.3 && Math.sin(now * 22) > 0;
      const R = t.r * sc, bob = gold ? Math.sin(now * 4 + t.x) * 3 : 0, y = t.y + bob;
      groundShadow(t.x, t.y + t.r + 6, R * 0.9, R * 0.22, 0.25);
      if (gold) { glow("#fbbf24", 18); }
      for (let i = 3; i >= 1; i--) {
        ctx.fillStyle = i % 2 ? (warn ? shade(col, 0.45) : col) : "#fff";
        ctx.beginPath(); ctx.arc(t.x, y, (R * i) / 3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = shade(col, -0.4); ctx.lineWidth = 1.5; ctx.stroke();
        if (i === 3) ctx.shadowBlur = 0;
      }
      ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.beginPath(); ctx.ellipse(t.x - R * 0.3, y - R * 0.45, R * 0.35, R * 0.14, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(t.x, y, R + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
      if (gold) { txt("★", t.x, y + 6, 18, "#fff", "center", 900); sparkle(t.x + R * 0.8, y - R * 0.8, 6 + Math.sin(now * 8) * 2, "#fff", 0.9); }
    }
    for (const f of state.tgFx || []) {   // onda expansiva del impacto
      const u = f.t / 0.45;
      ctx.strokeStyle = f.col; ctx.globalAlpha = 1 - u; ctx.lineWidth = 5 * (1 - u) + 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + u * 1.6), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      sparkle(f.x, f.y, f.r * (1 - u) * 0.9, "#fff", 1 - u);
    }
  },
  stat: (p) => `${G(p, "targets")} dianas`,
};
