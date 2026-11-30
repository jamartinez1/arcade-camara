import { H, W } from "../config.js";
import { rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { homeX, isKid } from "../core/settings.js";
import { addScore, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { popup } from "../core/effects.js";
import { glow, groundShadow, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { test } from "../input/test-input.js";
import { G, torsoLen } from "./helpers.js";

// =============================================================================
// 21. JUEGO 16 · FLAMENCO (aguanta a la pata coja)
// =============================================================================
export function footUp(p) {
  if (state.input !== "camera") return p.id === 0 ? (test.mDown ? "R" : null) : test.keys.has("Space") ? "L" : null;
  const L = p.raw;
  if (!L) return null;
  const t = torsoLen(L);
  if (t < 15) return null;
  // histéresis: con el pie ya levantado basta ~65 % de la diferencia (y menos visibilidad) para mantenerlo
  const held = !!(p.gs && p.gs.fuHeld), k = (isKid(p.id) ? 0.75 : 1) * (held ? 0.65 : 1), vis = held ? 0.35 : 0.5;
  if (L[27].v > vis && L[28].v > vis) { const d = L[27].y - L[28].y; return Math.abs(d) > 0.22 * k * t ? (d < 0 ? "L" : "R") : null; }
  if (L[25].v > vis && L[26].v > vis) { const d = L[25].y - L[26].y; return Math.abs(d) > 0.18 * k * t ? (d < 0 ? "L" : "R") : null; }
  return null;
}
function armsUp(p) {
  if (state.input !== "camera") return true;
  const L = p.raw;
  return !!L && L[15].v > 0.3 && L[16].v > 0.3 && L[15].y < L[0].y + 10 && L[16].y < L[0].y + 10;   // 10 px de margen
}
function drawFlamingo(cx, by, up, color, t) {
  groundShadow(cx, by + 4, 44, 9, 0.3);
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  // charquito / anillo del jugador
  ctx.strokeStyle = color; ctx.globalAlpha = 0.8; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, by + 4, 46, 9, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  const leg = (x0, pts) => { ctx.beginPath(); ctx.moveTo(x0, by - 100); for (const [x, y] of pts) ctx.lineTo(x, y); };
  ctx.strokeStyle = "#be185d"; ctx.lineWidth = 5;
  leg(cx - 4, [[cx - 4, by], [cx + 4, by + 1]]); ctx.stroke();   // pata de apoyo + pie
  if (up) leg(cx + 4, [[cx + 22, by - 70], [cx + 4, by - 58], [cx + 12, by - 56]]); else leg(cx + 4, [[cx + 12, by], [cx + 20, by + 1]]);
  ctx.stroke();
  const wob = up ? Math.sin(t * 3) * 0.06 : 0;
  ctx.translate(cx, by - 110); ctx.rotate(wob);
  // cuello
  ctx.strokeStyle = "#f472b6"; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(28, -8); ctx.quadraticCurveTo(46, -50, 26, -78); ctx.stroke();
  // cuerpo con degradado
  const g = ctx.createRadialGradient(-10, -10, 4, 0, 0, 44); g.addColorStop(0, "#fbcfe8"); g.addColorStop(0.6, "#f472b6"); g.addColorStop(1, "#db2777");
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 40, 22, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ec4899"; ctx.beginPath(); ctx.ellipse(-6, 2, 24, 12, -0.3, 0, Math.PI * 2); ctx.fill();   // ala
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-6, 2, 14, 3.4, 5.2); ctx.stroke();
  ctx.fillStyle = "#f9a8d4"; ctx.beginPath(); ctx.arc(26, -82, 11, 0, Math.PI * 2); ctx.fill();   // cabeza
  ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.moveTo(34, -88); ctx.quadraticCurveTo(52, -82, 44, -72); ctx.lineTo(35, -76); ctx.closePath(); ctx.fill();   // pico
  ctx.fillStyle = "#fde68a"; ctx.beginPath(); ctx.moveTo(34, -88); ctx.lineTo(40, -85); ctx.lineTo(34, -80); ctx.fill();
  ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(28, -85, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(28.8, -85.8, 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
export const FlamingoGame = {
  name: "Flamenco", emoji: "🦩", hands: "none", layout: "monitor",
  desc: "Aguanta a la pata coja: cada segundo es 1 punto. Retos: «¡brazos arriba!» (puntos ×2) y «¡cambia de pie!» (+3).",
  tip: "Levanta un pie y aguanta el equilibrio",
  testHint: "MODO PRUEBA · J1: mantén el clic = pie levantado · J2: mantén Espacio",
  reset() { state.fl = { chal: null, chalT: 8 }; },
  update(dt, now, spawning) {
    const S = state.fl;
    S.chalT -= dt;
    if (spawning && !S.chal && S.chalT <= 0) {
      S.chal = { kind: Math.random() < 0.5 ? "arms" : "switch", t: 5, done: [false, false] };
      popup(W / 2, 150, S.chal.kind === "arms" ? "¡Brazos arriba! ×2" : "¡Cambia de pie! +3", "#fde047", 26); sfx.beep(true);
    }
    if (S.chal) { S.chal.t -= dt; if (S.chal.t <= 0) { S.chal = null; S.chalT = rand(9, 13); } }
    for (const p of plist()) {
      const g = p.gs;
      let f = footUp(p);
      // tolera pérdidas breves del tracking (0,3 s) sin cortar la racha
      if (f) { g.fuT = now; g.fuLast = f; } else if (g.fuLast && now - (g.fuT ?? -9) < 0.3) f = g.fuLast; else g.fuLast = null;
      g.fuHeld = !!f;
      if (f) {
        g.streak = (g.streak || 0) + dt; g.best = Math.max(g.best || 0, g.streak);
        const mult = S.chal && S.chal.kind === "arms" && armsUp(p) ? 2 : 1;
        g.acc = (g.acc || 0) + dt * mult;
        while (g.acc >= 1) { g.acc -= 1; if (state.mode === "playing") addScore(p, 1); }
        if (S.chal && S.chal.kind === "switch" && !S.chal.done[p.id] && g.lastFoot && f !== g.lastFoot) {
          S.chal.done[p.id] = true;
          if (state.mode === "playing") addScore(p, 3);
          popup(homeX(p.id), 170, "¡Cambio! +3", p.color, 22); sfx.win();
        }
        g.lastFoot = f;
      } else {
        if ((g.streak || 0) > 3) popup(homeX(p.id), 190, `${g.streak.toFixed(1)} s`, p.color, 20);
        g.streak = 0;
      }
      g.up = !!f;
    }
  },
  draw(now) {
    const S = state.fl;
    for (const p of plist()) {
      const cx = homeX(p.id), g = p.gs, st = g.streak || 0;
      if (g.up) { ctx.save(); const gl = ctx.createRadialGradient(cx, H - 100, 10, cx, H - 100, 120); gl.addColorStop(0, "rgba(251,207,232,0.30)"); gl.addColorStop(1, "rgba(251,207,232,0)"); ctx.fillStyle = gl; ctx.fillRect(cx - 120, H - 220, 240, 220); ctx.restore(); }
      drawFlamingo(cx, H - 60, g.up, p.color, now);
      if (g.up) {   // barra de racha (una vuelta cada 5 s)
        ctx.fillStyle = "rgba(255,255,255,0.2)"; rrect(cx - 50, 244, 100, 6, 3); ctx.fill();
        ctx.fillStyle = p.color; rrect(cx - 50, 244, Math.max(6, 100 * ((st % 5) / 5)), 6, 3); ctx.fill();
        if (st > 3) sparkle(cx + 62, 222 + Math.sin(now * 5) * 4, 8, "#fde047", 0.9);
      }
      txt(g.up ? `${st.toFixed(1)} s` : "¡Levanta un pie!", cx, 232 + (g.up ? 0 : Math.sin(now * 4) * 2), g.up ? 34 : 18, g.up ? p.color : "rgba(255,255,255,0.8)", "center", 900);
      txt(`Mejor: ${(g.best || 0).toFixed(1)} s`, cx, 270, 13, "rgba(255,255,255,0.75)", "center", 600);
    }
    if (S.chal) {
      const k = Math.max(0, S.chal.t / 5);
      panel(W / 2 - 150, 84, 300, 44, 12, "rgba(40,48,100,0.9)", "rgba(10,14,32,0.9)", "#fde047");
      txt(S.chal.kind === "arms" ? `🙌 ¡Brazos arriba! ×2 · ${Math.ceil(S.chal.t)}` : `🔄 ¡Cambia de pie! +3 · ${Math.ceil(S.chal.t)}`, W / 2, 112, 17, "#fde047", "center", 800);
      ctx.fillStyle = "#fde047"; ctx.fillRect(W / 2 - 140, 123, 280 * k, 3);
    }
  },
  stat: (p) => `mejor racha ${(G(p, "best")).toFixed(1)} s`,
};
