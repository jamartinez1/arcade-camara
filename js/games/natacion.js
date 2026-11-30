import { H, W } from "../config.js";
import { hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid } from "../core/settings.js";
import { addScore, players, plist, state } from "../core/state.js";
import { drum, sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, txt, vgrad } from "../render/draw.js";
import { G, inc, visHands } from "./helpers.js";

// =============================================================================
// 35. JUEGO 29 · NATACIÓN 🏊 (braza: junta las manos delante y ábrelas)
// =============================================================================
const POOL = { x0: 80, x1: W - 80, goal: 40 };
const HOLD = 0.35, MIN_GAP = 0.2;   // s de tolerancia si se pierde una mano · separación mínima entre brazadas
const laneY = (id) => (id ? 380 : 230);

export const SwimGame = {
  name: "Natación", emoji: "🏊", hands: "none",
  desc: "Carrera a braza: junta las manos delante del pecho y ábrelas hacia los lados, una y otra vez. Cada brazada impulsa. 40 m, el primero en llegar +10.",
  tip: "Junta las manos y ábrelas · ¡brazadas rápidas!",
  testHint: "MODO PRUEBA · J1: mueve el ratón a izquierda y derecha · J2: ← y → alternando",
  reset() { state.swim = { pl: [0, 1].map(() => ({ d: 0, v: 0, apart: false, lastStroke: -9, osc: { dir: 1, ext: 0 }, anim: 0, spread: 0, seen: -9, strokeFx: 0, bubbles: [] })), pause: 0, winner: -1, num: 1 }; },
  update(dt, now, spawning) {
    const S = state.swim;
    if (S.pause > 0) { S.pause -= dt; if (S.pause <= 0) { for (const P of S.pl) { P.d = 0; P.v = 0; } S.num++; S.winner = -1; sfx.beep(true); } }
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id);
      let stroke = false;
      if (state.input === "camera") {
        const [L, R] = p.hands;
        if (L.visible && R.visible) {
          const sw = Math.max(30, p.shoulderW || 80), raw = hyp(L.x - R.x, L.y - R.y) / p.gain;
          P.spread = P.seen < 0 ? raw : P.spread + (raw - P.spread) * (1 - Math.exp(-30 * dt));   // suavizado ligero contra el ruido
          P.seen = now;
          if (!P.apart && P.spread > 1.6 * sw) { P.apart = true; stroke = true; }
          else if (P.apart && P.spread < 0.95 * sw) P.apart = false;
        } else if (now - P.seen > HOLD) { P.apart = true; P.seen = -9; }   // pérdida larga: hay que juntar las manos antes de la siguiente brazada
      } else {   // prueba: vaivén horizontal de la mano
        const h = visHands(p)[0], o = P.osc;
        if (h) { if (o.dir > 0) { if (h.x > o.ext) o.ext = h.x; else if (o.ext - h.x > 50) { o.dir = -1; o.ext = h.x; stroke = true; } } else { if (h.x < o.ext) o.ext = h.x; else if (h.x - o.ext > 50) { o.dir = 1; o.ext = h.x; stroke = true; } } }
      }
      if (stroke && now - P.lastStroke < MIN_GAP) stroke = false;   // evita doble conteo por temblor
      if (stroke && S.pause <= 0 && spawning) {
        P.v = Math.min(3.2, P.v + 1.0 * (kid ? 1.35 : 1)); P.lastStroke = now; P.strokeFx = 1;
        const sx = POOL.x0 + (P.d / POOL.goal) * (POOL.x1 - POOL.x0);
        drum(0.12, 0.15, 2500, "highpass", 0); burst(sx, laneY(p.id), "#bae6fd", 8, 160);
        for (let i = 0; i < 5 && P.bubbles.length < 24; i++) P.bubbles.push({ x: sx - 20 + Math.random() * 30, y: laneY(p.id) + 6, t: 0, vx: -20 - Math.random() * 40, vy: -20 - Math.random() * 30, r: 1.5 + Math.random() * 2.5 });
      }
      P.v *= Math.exp(-0.9 * dt); P.anim += P.v * dt * 2; P.strokeFx = Math.max(0, P.strokeFx - dt * 3);
      for (const b of P.bubbles) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; }
      P.bubbles = P.bubbles.filter((b) => b.t < 0.8);
      if (S.pause > 0 || !spawning) continue;
      P.d = Math.min(POOL.goal, P.d + P.v * dt); p.meters += P.v * dt;
      const tens = Math.floor(P.d / 10);
      if (tens > (P.tens || 0)) { P.tens = tens; if (state.mode === "playing" && P.d < POOL.goal) { addScore(p, 1); popup(POOL.x0 + (P.d / POOL.goal) * (POOL.x1 - POOL.x0), laneY(p.id) - 40, `${tens * 10} m · +1`, p.color, 14); } }
      if (P.d >= POOL.goal) {
        S.pause = 3; S.winner = p.id; for (const Q of S.pl) Q.tens = 0;
        if (state.mode === "playing") { addScore(p, 10); inc(p, "races"); }
        popup(POOL.x1 - 60, laneY(p.id) - 50, "¡META! +10", p.color, 24); burst(POOL.x1, laneY(p.id), p.color, 30, 380); sfx.win();
      }
    }
  },
  draw(now) {
    const S = state.swim, pw = POOL.x1 - POOL.x0 + 80;
    // agua con degradado, luego «cáusticas» (ondas suaves que se mueven) y bordillo
    ctx.save(); rrect(POOL.x0 - 40, 150, pw, H - 170, 20); ctx.clip();
    vgrad(POOL.x0 - 40, 150, pw, H - 170, "rgba(34,150,190,0.65)", "rgba(8,47,73,0.85)");
    ctx.strokeStyle = "rgba(186,230,253,0.14)"; ctx.lineWidth = 2; ctx.beginPath();
    for (let r = 0; r < 7; r++) {
      const y0 = 170 + r * 52;
      ctx.moveTo(POOL.x0 - 40, y0);
      for (let x = 0; x <= pw; x += 24) ctx.lineTo(POOL.x0 - 40 + x, y0 + Math.sin(x * 0.03 + now * 1.6 + r * 1.3) * 5);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 3; rrect(POOL.x0 - 40, 150, pw, H - 170, 20); ctx.stroke();
    // corcheras con boyas alternas
    for (const y of [305]) {
      for (let x = POOL.x0 - 30, i = 0; x < POOL.x1 + 40; x += 22, i++) { ctx.fillStyle = i % 2 ? "#ef4444" : "#f8fafc"; ctx.beginPath(); ctx.arc(x, y + Math.sin(now * 2 + i) * 1.5, 5, 0, Math.PI * 2); ctx.fill(); }
    }
    for (let m = 10; m < POOL.goal; m += 10) { const x = POOL.x0 + (m / POOL.goal) * (POOL.x1 - POOL.x0); ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(x, 150, 2, H - 170); txt(`${m} m`, x, 146, 11, "rgba(255,255,255,0.65)"); }
    for (let j = 0; j < 8; j++) { ctx.fillStyle = j % 2 ? "#fff" : "#111"; ctx.fillRect(POOL.x1, 150 + j * ((H - 170) / 8), 5, (H - 170) / 8); }   // meta a cuadros
    txt("META", POOL.x1, 146, 12, "#fde047", "center", 900);
    for (const p of plist()) {
      const P = S.pl[p.id], y = laneY(p.id), x = POOL.x0 + (P.d / POOL.goal) * (POOL.x1 - POOL.x0), k = Math.sin(P.anim * 3);
      const wake = Math.min(1, P.v / 2.5), reach = 0.4 + P.strokeFx * 0.6;
      // estela en V que se abre tras el nadador
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + 0.35 * wake})`; ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.beginPath();
      ctx.moveTo(x - 30, y + 2); ctx.lineTo(x - 60 - 70 * wake, y - 18 - 10 * wake); ctx.moveTo(x - 30, y + 2); ctx.lineTo(x - 60 - 70 * wake, y + 22 + 10 * wake); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.28)"; ctx.beginPath(); ctx.ellipse(x - 20, y + 10, 40 + 10 * wake, 10, 0, 0, Math.PI * 2); ctx.fill();
      for (const b of P.bubbles) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - b.t / 0.8)})`; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }
      groundShadow(x - 10, y + 16, 38, 6, 0.18);
      // cuerpo con volumen: gradiente simple (dos tonos), gorro y cabeza
      ctx.fillStyle = shade(p.color, -0.35); rrect(x - 36, y - 8, 46, 20, 10); ctx.fill();
      ctx.fillStyle = p.color; rrect(x - 36, y - 10, 46, 14, 8); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.3)"; rrect(x - 30, y - 8, 30, 3, 2); ctx.fill();
      orb(x + 16, y, 12, "#fde2c4", { shine: 0.25, rim: false });
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x + 16, y - 1, 12, Math.PI * 0.95, Math.PI * 1.95); ctx.fill();   // gorro
      ctx.fillStyle = "#0f172a"; ctx.fillRect(x + 20, y - 3, 5, 3);   // gafas
      // brazos (braza): más abiertos justo tras cada brazada
      const ax = 18 + k * 10 * reach, ay = 22 + k * 8 * reach + P.strokeFx * 10;
      ctx.strokeStyle = shade(p.color, -0.3); ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + ax, y - ay); ctx.moveTo(x, y + 8); ctx.lineTo(x + ax, y + ay); ctx.stroke();
      ctx.strokeStyle = p.color; ctx.lineWidth = 4.5; ctx.stroke();
      if (P.strokeFx > 0.3) { ctx.strokeStyle = `rgba(255,255,255,${P.strokeFx * 0.6})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + ax, y - ay, 6 + (1 - P.strokeFx) * 14, 0, Math.PI * 2); ctx.arc(x + ax, y + ay, 6 + (1 - P.strokeFx) * 14, 0, Math.PI * 2); ctx.stroke(); }
      panel(x - 52, y - 54, 104, 20, 9, "rgba(15,23,42,0.72)", "rgba(15,23,42,0.72)");
      txt(`${P.d.toFixed(0)} m · ${P.v.toFixed(1)} m/s`, x, y - 39, 13, "#fff", "center", 800);
      if (p.active && now - P.lastStroke > 2.5 && S.pause <= 0 && state.mode === "playing") txt("¡Junta las manos y ábrelas!", x, y + 46, 13, "#fbbf24");
    }
    txt(`CARRERA ${S.num}`, W / 2, 100, 13, "rgba(255,255,255,0.7)", "center", 700);
    if (S.pause > 0 && S.winner >= 0) { const w = players[S.winner]; panel(W / 2 - 170, 110, 340, 60, 14, "rgba(15,23,42,0.9)", "rgba(30,41,59,0.9)", w.color); glow(w.color, 10); txt(`¡Gana ${w.name}! Siguiente en ${Math.ceil(S.pause)}…`, W / 2, 148, 20, w.color, "center", 800); ctx.shadowBlur = 0; }
  },
  stat: (p) => `${G(p, "races")} carreras ganadas · ${Math.round(p.meters)} m nadados`,
};
