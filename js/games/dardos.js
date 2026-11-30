import { H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid } from "../core/settings.js";
import { addScore, players, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { fingersAvail } from "../input/tracking.js";
import { checkAbsent, drawTurnBanner, G, inc, makeTurns, mapRect, nextTurn, pointHand, turnHud } from "./helpers.js";

// =============================================================================
// 15. JUEGO 10 · DARDOS (por turnos, 3 dardos; se lanza manteniendo la mano quieta)
// =============================================================================
const BOARD = { x: W / 2, y: 315, r: 160 };
function dartPoints(d) {
  if (d < 12) return 50;
  if (d < 26) return 25;
  if (d > BOARD.r) return 0;
  return Math.max(1, 10 - Math.floor(((d - 26) / (BOARD.r - 26)) * 10));
}
export const DartGame = {
  name: "Dardos", emoji: "🎯", hands: "none", layout: "monitor", monitorAt: "left", untimed: true,
  desc: "Por turnos, 3 dardos cada vez: haz pinza para sujetar el dardo, apunta y abre la mano para lanzarlo (o mantén la mano quieta). El centro vale 50.",
  tip: "Apunta y mantén la mano quieta para lanzar",
  testHint: "MODO PRUEBA · J1: apunta con el ratón y déjalo quieto · J2: apunta con las flechas y suelta",
  reset() { state.dts = { T: makeTurns(4), darts: [], left: 3, hold: 0, aim: { x: BOARD.x, y: BOARD.y }, fly: null, vh: [], lost: 0, lastH: null, ungrab: 0, hits: [] }; },
  hudCenter() { return turnHud(state.dts.T, "RONDA"); },
  update(dt, now) {
    const S = state.dts, T = S.T;
    if (T.phase === "done") return;
    const p = players[T.cur], kid = isKid(p.id);
    T.t += dt; for (const q of S.hits) q.t += dt; S.hits = S.hits.filter((q) => q.t < 0.6);
    if (T.phase === "ready") { S.pinch = false; S.ungrab = 0; if (T.t > 0.6) { T.phase = "aim"; T.t = 0; S.hold = 0; } return; }
    if (T.phase === "aim") {
      checkAbsent(T, dt);
      if (T.phase !== "aim") { S.darts = []; S.left = 3; return; }
      if (S.pinch && !S.pinchHand?.visible) { S.pinch = false; S.ungrab = 0; S.hold = 0; }   // mano perdida = se cancela, no se lanza
      let h = S.pinch ? S.pinchHand : pointHand(p);
      if (h) { S.lost = 0; S.lastH = h; }
      else { S.lost += dt; if (S.lost < 0.25 && S.lastH) h = S.lastH; else { S.hold = 0; S.vh = []; return; } }   // tolera parpadeos
      // velocidad suavizada (media de los últimos 6 frames) para medir si la mano está quieta
      if (h.visible) { S.vh.push(hyp(h.vx, h.vy)); if (S.vh.length > 6) S.vh.shift(); }
      const sp = S.vh.length ? S.vh.reduce((a, q) => a + q, 0) / S.vh.length : 999;
      const R = BOARD.r * 1.25, m = mapRect(p.id, h, { x0: BOARD.x - R, y0: BOARD.y - R, x1: BOARD.x + R, y1: BOARD.y + R });
      const A = kid ? 4 : 10;   // pulso
      const k = S.aimInit ? 0.4 : 1; S.aimInit = true;   // suaviza el puntero (menos temblor de la cámara)
      S.aim.x += (m.x + Math.sin(now * 2.1) * A - S.aim.x) * k; S.aim.y += (m.y + Math.cos(now * 1.7) * A - S.aim.y) * k;
      const dartThrow = () => { S.fly = { x: S.aim.x, y: S.aim.y, t: 0 }; S.hold = 0; S.pinch = false; S.ungrab = 0; T.phase = "fly"; T.t = 0; sfx.throw(); };
      if (h.grab) { S.pinch = true; S.pinchHand = h; S.ungrab = 0; S.hold = 0; return; }   // pinza: sujeta el dardo
      if (S.pinch) { S.ungrab += dt; if (S.ungrab > 0.07) dartThrow(); return; }   // abrir la mano (sostenido ~4 frames) = lanzar
      if (sp < 70) S.hold += dt; else S.hold = Math.max(0, S.hold - dt * 2);
      if (S.hold >= (kid ? 0.7 : 0.9)) dartThrow();
      return;
    }
    if (T.phase === "fly") {
      S.fly.t += dt / 0.25;
      if (S.fly.t >= 1) {
        const f = S.fly, pts = dartPoints(hyp(f.x - BOARD.x, f.y - BOARD.y));
        S.darts.push({ x: f.x, y: f.y, id: p.id }); S.hits.push({ x: f.x, y: f.y, t: 0, big: pts >= 25 }); S.fly = null; S.left--;
        if (state.mode === "playing") { addScore(p, pts); if (pts >= 25) inc(p, "bulls"); }
        popup(f.x, f.y - 20, pts ? `+${pts}` : "¡Fuera!", pts ? p.color : "#f87171", pts >= 25 ? 26 : 18);
        if (pts >= 25) sfx.win(); else if (pts) sfx.hit(2); else sfx.miss();
        T.phase = S.left > 0 ? "aim" : "result"; T.t = 0;
      }
      return;
    }
    if (T.phase === "result" && T.t > 1.3) { S.darts = []; S.hits = []; S.left = 3; nextTurn(T); }
  },
  draw(now) {
    const S = state.dts, T = S.T, p = players[T.cur];
    const cx = BOARD.x, cy = BOARD.y, R = BOARD.r;
    // Sombra de la diana sobre la pared y marco exterior
    groundShadow(cx + 8, cy + R + 14, R * 0.95, R * 0.12, 0.25);
    panel(cx - R - 18, cy - R - 18, (R + 18) * 2, (R + 18) * 2, R + 18, "#1f2937", "#030712", "rgba(255,255,255,0.12)");
    for (let i = 10; i >= 1; i--) {
      const r = 26 + ((R - 26) * i) / 10;
      ctx.fillStyle = i % 2 ? "#f5e6c8" : "#dc2626"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.fillStyle = "#16a34a"; ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
    // Brillo de luz (arriba a la izquierda) y viñeta para dar relieve
    const lg = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.1, cx, cy, R + 18);
    lg.addColorStop(0, "rgba(255,255,255,0.22)"); lg.addColorStop(0.6, "rgba(255,255,255,0)"); lg.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(cx, cy, R + 18, 0, Math.PI * 2); ctx.fill();
    for (const v of [10, 7, 4, 1]) txt(String(v), cx + 26 + ((R - 26) * (10.5 - v)) / 10, cy + 4, 10, "#111", "center", 800);
    txt("50", cx, cy + 4, 9, "#fff", "center", 800);
    for (const d of S.darts) {   // dardos clavados: sombra, cuerpo metálico y alas del color del jugador
      ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(d.x + 4, d.y + 4, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.lineCap = "round"; ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 12, d.y + 20); ctx.stroke();
      ctx.strokeStyle = "#f3f4f6"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 12, d.y + 20); ctx.stroke();
      const c = players[d.id].color;
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(d.x + 10, d.y + 16); ctx.lineTo(d.x + 22, d.y + 18); ctx.lineTo(d.x + 14, d.y + 30); ctx.fill();
      ctx.fillStyle = shade(c, -0.4); ctx.beginPath(); ctx.moveTo(d.x + 10, d.y + 16); ctx.lineTo(d.x + 14, d.y + 30); ctx.lineTo(d.x + 7, d.y + 24); ctx.fill();
    }
    for (const q of S.hits) {   // destello del impacto
      const k = q.t / 0.6; ctx.strokeStyle = q.big ? "#fde047" : "#fff"; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(q.x, q.y, 8 + k * 30, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      sparkle(q.x, q.y, 10 + (q.big ? 10 : 0) * (1 - k), q.big ? "#fde047" : "#fff", 1 - k);
    }
    if (S.fly) {
      const f = S.fly, e = f.t, x = W / 2 + (f.x - W / 2) * e, y = H + 20 + (f.y - H - 20) * e, sc = 1.5 - 0.5 * e;
      for (let i = 1; i <= 4; i++) {   // estela
        const e2 = Math.max(0, e - i * 0.05); ctx.globalAlpha = 0.25 - i * 0.05; ctx.strokeStyle = p.color; ctx.lineWidth = 3;
        const xx = W / 2 + (f.x - W / 2) * e2, yy = H + 20 + (f.y - H - 20) * e2;
        ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + 14 * sc, yy + 26 * sc); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.lineCap = "round";
      ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 4 * sc; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14 * sc, y + 26 * sc); ctx.stroke();
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(x + 12 * sc, y + 22 * sc); ctx.lineTo(x + 26 * sc, y + 26 * sc); ctx.lineTo(x + 16 * sc, y + 40 * sc); ctx.fill();
    }
    if (T.phase === "aim") {   // punto de mira + progreso de "mano quieta"
      const need = isKid(p.id) ? 0.7 : 0.9, ax = S.aim.x, ay = S.aim.y, pr = clamp(S.hold / need, 0, 1);
      ctx.strokeStyle = p.color; ctx.lineWidth = 2; glow(p.color, 8);
      ctx.beginPath(); ctx.arc(ax, ay, S.pinch ? 10 : 14, 0, Math.PI * 2);
      ctx.moveTo(ax - 22, ay); ctx.lineTo(ax + 22, ay); ctx.moveTo(ax, ay - 22); ctx.lineTo(ax, ay + 22); ctx.stroke();
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(ax, ay, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pr); ctx.stroke(); ctx.shadowBlur = 0;
      if (S.pinch) { ctx.globalAlpha = 0.5 + 0.4 * Math.sin(now * 12); ctx.beginPath(); ctx.arc(ax, ay, 30, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    drawTurnBanner(T, T.phase === "aim" || T.phase === "fly" ? `Dardo ${4 - S.left}/3 · ${S.pinch ? "¡abre la mano para lanzar!" : fingersAvail(p) ? "haz pinza para sujetarlo y ábrela para lanzar" : "mantén la mano quieta para lanzar"}` : "");
  },
  stat: (p) => `${G(p, "bulls")} dianas al centro`,
};
