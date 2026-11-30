import { H, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, sideSlow, SOLO } from "../core/settings.js";
import { addScore, players, plist, prog, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc, visHands } from "./helpers.js";

// =============================================================================
// 17. JUEGO 12 · PONG DE MANOS
// =============================================================================
export const PongGame = {
  name: "Pong de manos", emoji: "🏓", hands: "circle",
  desc: "Cada uno mueve su pala subiendo y bajando las manos y defiende su lado. Si la pelota pasa, punto para el otro. El peque tiene la pala más grande.",
  tip: "Sube y baja las manos para mover tu pala",
  testHint: "MODO PRUEBA · J1: ratón arriba/abajo · J2: flechas ↑/↓",
  reset() { state.pong = { pads: [{ y: H / 2, vy: 0, hy: null, lost: 9, flash: 0 }, { y: H / 2, vy: 0, hy: null, lost: 9, flash: 0 }], balls: [], serve: 1, wait: 1 }; },
  update(dt, now, spawning) {
    const S = state.pong;
    for (const p of plist()) {
      const hs = visHands(p), pad = S.pads[p.id];
      pad.flash = Math.max(0, pad.flash - dt * 4);
      if (hs.length) { pad.hy = hs.reduce((s, h) => s + h.y, 0) / hs.length; pad.lost = 0; }
      else { pad.lost += dt; if (pad.hy === null || pad.lost > 0.5) { pad.vy *= 0.8; continue; } }   // tolera parpadeos de la mano (0,5 s)
      const box = reachOf(p.id), hy = pad.hy;
      const ty = 110 + clamp((hy - box.y0) / Math.max(1, box.y1 - box.y0), 0, 1) * (H - 140);
      const ny = pad.y + (ty - pad.y) * (1 - Math.pow(0.0005, dt));   // suavizado independiente del framerate
      pad.vy = (ny - pad.y) / dt; pad.y = ny;
    }
    if (SOLO()) {   // pala de la CPU: sigue la pelota que va hacia ella, con velocidad limitada (se le puede ganar)
      const pad = S.pads[1], b = S.balls.filter((q) => q.vx > 0).sort((q1, q2) => q2.x - q1.x)[0];
      const ty = b ? b.y : H / 2, sp = (230 + prog() * 150) * dt, ny = pad.y + clamp(ty - pad.y, -sp, sp);
      pad.vy = (ny - pad.y) / dt; pad.y = ny;
    }
    const want = prog() > 0.5 ? 2 : 1;
    if (spawning && S.balls.length < want) {
      S.wait -= dt;
      if (S.wait <= 0) {
        const dir = S.serve ? 1 : -1;
        S.balls.push({ x: W / 2, y: rand(170, H - 80), vx: dir * 360, vy: rand(-160, 160), r: 12, dead: false });
        S.serve = 1 - S.serve; S.wait = 0.9;
      }
    }
    for (const b of S.balls) {
      const s = sideSlow(b.x), ox = b.x;
      (b.trail ||= []).push({ x: b.x, y: b.y }); if (b.trail.length > 9) b.trail.shift();
      b.x += b.vx * dt * s; b.y += b.vy * dt * s;
      if (b.y < 90 + b.r) { b.y = 90 + b.r; b.vy = Math.abs(b.vy); }
      if (b.y > H - 10 - b.r) { b.y = H - 10 - b.r; b.vy = -Math.abs(b.vy); }
      for (const p of players) {
        const px = p.id === 0 ? 46 : W - 46, ph = 110 * (isKid(p.id) && !(SOLO() && p.id === 1) ? 1.6 : 1), pad = S.pads[p.id], dir = p.id === 0 ? 1 : -1;
        if ((dir > 0 ? b.vx < 0 : b.vx > 0) && (Math.abs(b.x - px) < b.r + 8 || (ox - px) * (b.x - px) < 0) && Math.abs(b.y - pad.y) < ph / 2 + b.r + 6) {   // incluye cruce de la pala en un frame (sin atravesarla)
          const ang = ((b.y - pad.y) / (ph / 2)) * 0.95, sp = Math.min(950, hyp(b.vx, b.vy) * 1.06);
          b.vx = dir * Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp + pad.vy * 0.15;
          b.x = px + dir * (b.r + 9);
          if (state.mode === "playing") inc(p, "hits");
          burst(b.x, b.y, p.color, 8, 200); sfx.hit(3); pad.flash = 1;
        }
      }
      if (b.x < -20 || b.x > W + 20) {
        b.dead = true;
        const loser = b.x < 0 ? 0 : 1, winner = players[1 - loser];
        if (state.mode === "playing") { addScore(winner, 1); popup(loser === 0 ? 150 : W - 150, H / 2, `¡Punto ${winner.name}!`, winner.color, 22); }
        sfx.miss(); S.serve = loser === 0 ? 0 : 1;   // saca hacia quien ha perdido el punto
      }
    }
    S.balls = S.balls.filter((b) => !b.dead);
  },
  draw(now) {
    const S = state.pong;
    // pista: línea central discontinua y bandas de gol tenues
    ctx.save(); ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 3; ctx.setLineDash([14, 14]);
    ctx.beginPath(); ctx.moveTo(W / 2, 96); ctx.lineTo(W / 2, H - 10); ctx.stroke(); ctx.setLineDash([]);
    for (const p of players) { const gx = p.id === 0 ? 0 : W - 10; ctx.fillStyle = p.color; ctx.globalAlpha = 0.25; ctx.fillRect(gx, 90, 10, H - 100); }
    ctx.globalAlpha = 1; ctx.restore();
    for (const p of players) {
      const px = p.id === 0 ? 46 : W - 46, ph = 110 * (isKid(p.id) && !(SOLO() && p.id === 1) ? 1.6 : 1), pad = S.pads[p.id], y = pad.y;
      if (SOLO() && p.id === 1) txt("CPU", px - 14, y - ph / 2 - 8, 11, p.color, "center", 800);
      if (pad.flash > 0) { ctx.save(); ctx.globalAlpha = pad.flash * 0.5; ctx.fillStyle = "#fff"; rrect(px - 14, y - ph / 2 - 6, 28, ph + 12, 12); ctx.fill(); ctx.restore(); }
      glow(p.color, 14); panel(px - 8, y - ph / 2, 16, ph, 8, shade(p.color, 0.45), shade(p.color, -0.25), "rgba(255,255,255,0.35)");
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,0.35)"; rrect(px - 4, y - ph / 2 + 5, 3, ph - 10, 2); ctx.fill();   // brillo
    }
    for (const b of S.balls) {
      const tr = b.trail || [];
      for (let i = 0; i < tr.length; i++) { const k = (i + 1) / (tr.length + 1); ctx.fillStyle = `rgba(255,255,255,${0.22 * k})`; ctx.beginPath(); ctx.arc(tr[i].x, tr[i].y, b.r * (0.4 + 0.5 * k), 0, Math.PI * 2); ctx.fill(); }
      groundShadow(b.x, H - 18, b.r * 1.4, b.r * 0.4, 0.2);
      glow("#fff", 16); orb(b.x, b.y, b.r, "#f8fafc", { shine: 0.7 }); ctx.shadowBlur = 0;
    }
  },
  stat: (p) => `${G(p, "hits")} golpes`,
};
