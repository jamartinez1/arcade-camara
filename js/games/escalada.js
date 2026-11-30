import { H } from "../config.js";
import { ctx } from "../core/dom.js";
import { homeX, isKid } from "../core/settings.js";
import { addScore, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { groundShadow, orb, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { bodyLevelsY, G, inc } from "./helpers.js";

// =============================================================================
// 32. JUEGO 26 · ESCALADA 🧗 (alterna los brazos por encima de la cabeza)
// =============================================================================
const CLIMB_GOAL = 25, WALL_TOP = 120, WALL_BOT = H - 40, WALL_W = 220, HOLD_GAP = 40;
const HOLD_COLORS = ["#f97316", "#22c55e", "#60a5fa", "#f472b6", "#facc15"];
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const GRACE = 0.4;   // s que se tolera que una mano desaparezca antes de soltar la presa

// Figura con arneses, casco y miembros con contorno; brazos arriba/abajo según P.up
function drawClimber(x, y, color, P, now) {
  const sway = Math.sin(now * 3) * 2, swing = P.up[0] !== P.up[1];
  const limb = (x1, y1, x2, y2, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const sy = y - 68;   // hombros
  const dark = shade(color, -0.5), mid = color;
  const arms = [0, 1].map((k) => { const s = k ? 1 : -1, up = P.up[k]; return [x + s * 11, sy, x + s * (up ? 17 : 26), up ? sy - 38 : sy + 20 + (swing ? 4 : 0)]; });
  const legs = [0, 1].map((k) => { const s = k ? 1 : -1, bend = swing && P.up[k] ? -10 : 0; return [x + s * 6, y - 34, x + s * (14 - bend * 0.3), y + bend]; });
  for (const [x1, y1, x2, y2] of legs) { limb(x1, y1, x2, y2, 9, dark); limb(x1, y1, x2, y2, 6, shade(color, -0.25)); }
  ctx.fillStyle = dark; rrect(x - 11 + sway * 0.3, sy - 2, 22, 36, 8); ctx.fill();
  ctx.fillStyle = mid; rrect(x - 9 + sway * 0.3, sy, 18, 32, 7); ctx.fill();
  ctx.fillStyle = "#fbbf24"; ctx.fillRect(x - 9, y - 40, 18, 4);   // arnés
  for (const [x1, y1, x2, y2] of arms) { limb(x1, y1, x2, y2, 9, dark); limb(x1, y1, x2, y2, 6, mid); orb(x2, y2, 4, "#f1f5f9", { shine: 0.2, rim: false }); }
  orb(x + sway * 0.4, sy - 14, 11, "#fde2c4", { shine: 0.25, rim: false });
  ctx.fillStyle = mid; ctx.beginPath(); ctx.arc(x + sway * 0.4, sy - 17, 12, Math.PI, 0); ctx.fill();   // casco
  ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.fillRect(x - 3 + sway * 0.4, sy - 28, 6, 3);
}

export const ClimbGame = {
  name: "Escalada", emoji: "🧗", hands: "none", layout: "monitor",
  desc: "Escala la pared: sube una mano por encima de la cabeza, luego la otra, y así. Alternar los brazos sube más. Llega a la cima (+10) y empieza otra pared.",
  tip: "Alterna los brazos: ¡arriba, arriba!",
  testHint: "MODO PRUEBA · J1: mueve el ratón arriba y abajo · J2: ↑ y ↓ alternando",
  reset() { state.climb = { pl: [0, 1].map(() => ({ h: 0, shown: 0, last: -1, up: [false, false], seen: [-9, -9], lastUp: [-9, -9], tops: 0, lastPull: -9, pullFx: 0, chalk: 0 })) }; },
  update(dt, now, spawning) {
    for (const p of plist()) {
      const P = state.climb.pl[p.id], lv = bodyLevelsY(p), kid = isKid(p.id);
      // margen de histéresis relativo a la distancia cabeza-hombros (vale para peques y adultos)
      const span = Math.max(20, lv.shoulder - lv.head), upY = lv.head - span * 0.05, downY = lv.shoulder - span * 0.1;
      p.hands.forEach((h, k) => {
        if (!h.visible) {   // parpadeo de visibilidad: se mantiene el estado un momento
          if (P.up[k] && now - P.seen[k] > GRACE) P.up[k] = false;
          return;
        }
        P.seen[k] = now;
        const top = Math.min(h.y, h.py || h.y);   // el segmento del último frame también cuenta (movimientos rápidos)
        if (!P.up[k] && top < upY && now - P.lastUp[k] > 0.12) {
          P.up[k] = true; P.lastUp[k] = now;
          if (!spawning) return;
          const pull = (P.last !== k ? 1.0 : 0.45) * (kid ? 1.3 : 1);
          P.last = k; P.lastPull = now; P.pullFx = 1; P.h = Math.min(CLIMB_GOAL, P.h + pull); p.meters += pull;
          sfx.step(); burst(homeX(p.id) + (k ? 24 : -24), WALL_BOT - 30 - (P.shown / CLIMB_GOAL) * (WALL_BOT - WALL_TOP - 90), "#e7e5e4", 4, 70);
          if (P.h >= CLIMB_GOAL) {
            P.tops++; if (state.mode === "playing") { addScore(p, 10); inc(p, "tops"); }
            popup(homeX(p.id), 160, "¡CIMA! +10", p.color, 26); burst(homeX(p.id), 150, p.color, 30, 380); sfx.win();
            P.h = 0; P.shown = 0;
          }
        } else if (P.up[k] && h.y > downY) P.up[k] = false;
      });
      const tens = Math.floor(P.h / 5);
      if (tens > (P.tens || 0)) { P.tens = tens; if (state.mode === "playing" && P.h < CLIMB_GOAL) { addScore(p, 1); popup(homeX(p.id), 200, `${tens * 5} m · +1`, p.color, 14); } }
      if (P.h === 0) P.tens = 0;
      P.shown += (P.h - P.shown) * (1 - Math.exp(-6 * dt));
      P.pullFx = Math.max(0, P.pullFx - dt * 3);
    }
  },
  draw(now) {
    for (const p of plist()) {
      const P = state.climb.pl[p.id], cx = homeX(p.id), x0 = cx - WALL_W / 2, wh = WALL_BOT - WALL_TOP + 20;
      const frac = P.shown / CLIMB_GOAL, y = WALL_BOT - frac * (WALL_BOT - WALL_TOP - 90);
      // pared de roca con volumen
      ctx.save(); rrect(x0, WALL_TOP - 10, WALL_W, wh, 10); ctx.clip();
      vgrad(x0, WALL_TOP - 10, WALL_W, wh, "rgba(120,113,108,0.78)", "rgba(41,37,36,0.88)");
      // paneles que se desplazan hacia abajo al subir (parallax del muro)
      const scroll = P.shown * 22;
      ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 2; ctx.beginPath();
      const off = scroll % 110;
      for (let j = -1; j < 7; j++) { const ly = WALL_TOP - 10 + j * 110 + off; ctx.moveTo(x0, ly); ctx.lineTo(x0 + WALL_W, ly); }
      ctx.moveTo(x0 + WALL_W / 2, WALL_TOP - 10); ctx.lineTo(x0 + WALL_W / 2, WALL_BOT + 10); ctx.stroke();
      // presas (se generan por índice, así la pared parece infinita)
      const base = Math.floor(scroll / HOLD_GAP), sub = scroll % HOLD_GAP;
      for (let k = -1; k < Math.ceil(wh / HOLD_GAP) + 1; k++) {
        const idx = base - k, hy = WALL_TOP - 10 + wh - (k * HOLD_GAP - sub) - 14;
        if (hy < WALL_TOP - 20 || hy > WALL_BOT + 10) continue;
        const hx = x0 + 26 + hash(idx) * (WALL_W - 52), c = HOLD_COLORS[Math.floor(hash(idx + 9) * HOLD_COLORS.length)];
        groundShadow(hx + 2, hy + 6, 9, 3, 0.35); orb(hx, hy, 7 + hash(idx + 3) * 3, c, { shine: 0.4, rim: false });
      }
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; rrect(x0, WALL_TOP - 10, WALL_W, wh, 10); ctx.stroke();
      // regla de altura con marcador
      const rx = x0 + WALL_W + 12;
      ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(rx, WALL_TOP, 4, WALL_BOT - WALL_TOP);
      ctx.fillStyle = p.color; ctx.fillRect(rx, WALL_BOT - frac * (WALL_BOT - WALL_TOP), 4, frac * (WALL_BOT - WALL_TOP));
      orb(rx + 2, WALL_BOT - frac * (WALL_BOT - WALL_TOP), 6, p.color, { shine: 0.5 });
      // cima: bandera y cartel
      panel(cx - 38, WALL_TOP - 36, 76, 20, 8, "#fef9c3", "#fde047", "#a16207"); txt("CIMA", cx, WALL_TOP - 21, 12, "#713f12", "center", 900);
      // escalador
      groundShadow(cx, y + 4, 22, 6, 0.2);
      drawClimber(cx, y, p.color, P, now);
      if (P.pullFx > 0) sparkle(cx + (P.last ? 22 : -22), y - 70, 12 + 8 * P.pullFx, "#fff", P.pullFx);
      panel(cx - 30, y + 8, 60, 20, 8, "rgba(15,23,42,0.75)", "rgba(15,23,42,0.75)");
      txt(`${P.h.toFixed(1)} m`, cx, y + 23, 13, "#fff", "center", 800);
      if (p.active && now - P.lastPull > 2.5 && state.mode === "playing") txt("¡Sube una mano por encima de la cabeza, luego la otra!", cx, 100, 13, "#fbbf24");
    }
  },
  stat: (p) => `${G(p, "tops")} cimas · ${Math.round(p.meters)} m escalados`,
};
