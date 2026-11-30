import { CONFIG, H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, SOLO } from "../core/settings.js";
import { addScore, players, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { G, inc, mapRect, pointHand } from "./helpers.js";
import { endRound } from "../core/flow.js";

// =============================================================================
// 16. JUEGO 11 · MINIGOLF (3 hoyos, golpes alternos; menos golpes = más puntos)
// =============================================================================
const COURSE = { x0: 60, y0: 120, x1: 900, y1: 515 };
const GOLF_HOLES = [
  { tee: [140, 440], cup: [820, 190], walls: [[430, 120, 40, 260]] },
  { tee: [140, 190], cup: [820, 450], walls: [[300, 250, 40, 265], [600, 120, 40, 265]] },
  { tee: [130, 460], cup: [830, 180], walls: [[200, 120, 30, 160], [730, 355, 30, 160]], mill: { x: 480, y: 318, len: 110, w: 1.4 } },
];
const GOLF_R = 9;
function golfStart(i) {
  const S = state.golf, hole = GOLF_HOLES[i];
  S.hole = i; S.millA = 0; S.vh = []; S.lost = 0; S.lastH = null; S.ungrab = 0; S.trail = []; S.aim = null; S.cur = 0; S.phase = "ready"; S.t = 0; S.hold = 0; S.res = ""; S.absent = 0;
  S.balls = players.map((p, k) => ({ x: hole.tee[0], y: hole.tee[1] + (k ? 18 : -18), vx: 0, vy: 0, strokes: 0, done: SOLO() && k === 1, sink: 0 }));
}
function golfBounceSeg(b, ax, ay, bx, by, r) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? clamp(((b.x - ax) * dx + (b.y - ay) * dy) / L2, 0, 1) : 0;
  const cx = ax + dx * t, cy = ay + dy * t, ex = b.x - cx, ey = b.y - cy, d = hyp(ex, ey);
  if (d >= r) return;
  const nx = d > 0.01 ? ex / d : 0, ny = d > 0.01 ? ey / d : -1;
  b.x = cx + nx * r; b.y = cy + ny * r;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { b.vx -= 1.8 * vn * nx; b.vy -= 1.8 * vn * ny; if (Math.abs(vn) > 40) sfx.bump(); }
}
function golfPhysics(b, dt, hole, S) {
  const N = 4, h = dt / N;
  for (let i = 0; i < N; i++) {
    b.x += b.vx * h; b.y += b.vy * h;
    const f = Math.exp(-1.1 * h); b.vx *= f; b.vy *= f;
    const C = COURSE;
    if (b.x < C.x0 + GOLF_R) { b.x = C.x0 + GOLF_R; b.vx = Math.abs(b.vx) * 0.8; }
    if (b.x > C.x1 - GOLF_R) { b.x = C.x1 - GOLF_R; b.vx = -Math.abs(b.vx) * 0.8; }
    if (b.y < C.y0 + GOLF_R) { b.y = C.y0 + GOLF_R; b.vy = Math.abs(b.vy) * 0.8; }
    if (b.y > C.y1 - GOLF_R) { b.y = C.y1 - GOLF_R; b.vy = -Math.abs(b.vy) * 0.8; }
    for (const [x, y, w, hh] of hole.walls) {   // paredes = 4 lados del rectángulo
      golfBounceSeg(b, x, y, x + w, y, GOLF_R); golfBounceSeg(b, x + w, y, x + w, y + hh, GOLF_R);
      golfBounceSeg(b, x, y + hh, x + w, y + hh, GOLF_R); golfBounceSeg(b, x, y, x, y + hh, GOLF_R);
    }
    if (hole.mill) {
      const m = hole.mill, c = Math.cos(S.millA) * m.len, s = Math.sin(S.millA) * m.len;
      golfBounceSeg(b, m.x - c, m.y - s, m.x + c, m.y + s, GOLF_R + 5);
    }
  }
  if (hyp(b.vx, b.vy) < 8) { b.vx = 0; b.vy = 0; }
}
export const GolfGame = {
  name: "Minigolf", emoji: "⛳", hands: "circle", untimed: true,
  desc: "3 hoyos jugando a la vez, un golpe cada uno. Señala con la mano hacia dónde (más lejos = más fuerte) y mantenla quieta para golpear. Menos golpes = más puntos.",
  tip: "Señala con la mano y mantenla quieta para golpear",
  testHint: "MODO PRUEBA · J1: apunta con el ratón y déjalo quieto · J2: apunta con las flechas y suelta",
  reset() { state.golf = {}; golfStart(0); },
  hudCenter() { const S = state.golf; return { text: `HOYO ${S.hole + 1}/${GOLF_HOLES.length}`, color: players[S.cur].color }; },
  update(dt) {
    const S = state.golf, hole = GOLF_HOLES[S.hole];
    if (S.phase === "done") return;
    if (hole.mill) S.millA += hole.mill.w * dt;
    S.t += dt;
    const p = players[S.cur], b = S.balls[S.cur], kid = isKid(p.id), cupR = kid ? 18 : 12;
    for (const q of S.balls) if (q.sink > 0) q.sink = Math.max(0, q.sink - dt);
    if (S.phase === "ready") { S.pinch = false; S.ungrab = 0; if (S.t > 0.6) { S.phase = "aim"; S.t = 0; S.hold = 0; } return; }
    if (S.phase === "aim") {
      if (state.input === "camera" && !p.active && players[1 - p.id].active) {   // jugador ausente: abandona el hoyo
        S.absent += dt;
        if (S.absent > CONFIG.BOWL_ABSENT) { b.done = true; b.strokes = 7; S.phase = "next"; S.t = 0; }
        return;
      }
      S.absent = 0;
      if (S.pinch && !S.pinchHand?.visible) { S.pinch = false; S.ungrab = 0; S.hold = 0; }   // mano perdida = se cancela, no se lanza
      let h = S.pinch ? S.pinchHand : pointHand(p);
      if (h) { S.lost = 0; S.lastH = h; }
      else { S.lost += dt; if (S.lost < 0.25 && S.lastH) h = S.lastH; else { S.hold = 0; S.vh = []; return; } }   // tolera parpadeos
      if (h.visible) { S.vh.push(hyp(h.vx, h.vy)); if (S.vh.length > 6) S.vh.shift(); }
      const sp = S.vh.length ? S.vh.reduce((q, v) => q + v, 0) / S.vh.length : 999;   // velocidad media de los últimos frames
      const m = mapRect(p.id, h, COURSE);
      const a = S.aim ? { x: S.aim.x + (m.x - S.aim.x) * 0.4, y: S.aim.y + (m.y - S.aim.y) * 0.4 } : m;   // puntero suavizado
      S.aim = a;
      const strike = () => {
        const dx = a.x - b.x, dy = a.y - b.y, d = hyp(dx, dy) || 1, power = clamp(d / 300, 0.15, 1);
        b.vx = (dx / d) * power * 700; b.vy = (dy / d) * power * 700; b.strokes++;
        S.phase = "roll"; S.t = 0; S.hold = 0; S.pinch = false; S.ungrab = 0; S.trail = []; sfx.hit(1);
      };
      if (h.grab) { S.pinch = true; S.pinchHand = h; S.ungrab = 0; S.hold = 0; return; }   // mano cerrada = sujetas el palo
      if (S.pinch) { S.ungrab += dt; if (S.ungrab > 0.07) strike(); return; }   // abrir (sostenido ~4 frames) = golpe
      if (sp < 70) S.hold += dt; else S.hold = Math.max(0, S.hold - dt * 2);
      if (S.hold >= (kid ? 0.7 : 1.0)) strike();
      return;
    }
    if (S.phase === "roll") {
      golfPhysics(b, dt, hole, S);
      S.trail.push({ x: b.x, y: b.y }); if (S.trail.length > 12) S.trail.shift();
      const cd = hyp(b.x - hole.cup[0], b.y - hole.cup[1]);
      if (cd < cupR && hyp(b.vx, b.vy) < 420) {   // ¡dentro!
        b.done = true; b.vx = b.vy = 0; b.sink = 0.6;
        const pts = Math.max(0, 7 - b.strokes);
        if (state.mode === "playing") { addScore(p, pts); if (b.strokes === 1) inc(p, "aces"); inc(p, "holes"); }
        popup(hole.cup[0], hole.cup[1] - 30, b.strokes === 1 ? `¡HOYO EN UNO! +${pts}` : `¡Dentro en ${b.strokes}! +${pts}`, p.color, 20);
        burst(hole.cup[0], hole.cup[1], p.color, 26, 300); sfx.win();
        S.phase = "next"; S.t = 0;
      } else if (hyp(b.vx, b.vy) === 0 || S.t > 8) {
        if (b.strokes >= 6) { b.done = true; popup(b.x, b.y - 20, "Máximo de golpes", "#fbbf24", 15); }
        S.phase = "next"; S.t = 0;
      }
      return;
    }
    if (S.phase === "next" && S.t > 0.5) {
      if (S.balls.every((q) => q.done)) {
        if (S.hole + 1 < GOLF_HOLES.length) { golfStart(S.hole + 1); popup(W / 2, H / 2, `Hoyo ${S.hole + 1}`, "#fff", 30); }
        else { S.phase = "done"; if (state.mode === "playing") endRound(); }
        return;
      }
      const o = 1 - S.cur;
      if (!S.balls[o].done) S.cur = o;
      S.phase = "ready"; S.t = 0;
    }
  },
  draw(now) {
    const S = state.golf, hole = GOLF_HOLES[S.hole], C = COURSE, p = players[S.cur];
    // Borde de madera + fieltro con degradado y franjas de corte
    panel(C.x0 - 14, C.y0 - 14, C.x1 - C.x0 + 28, C.y1 - C.y0 + 28, 18, "#92400e", "#451a03", "#fbbf24");
    panel(C.x0 - 8, C.y0 - 8, C.x1 - C.x0 + 16, C.y1 - C.y0 + 16, 14, "rgba(22,120,60,0.92)", "rgba(15,82,42,0.92)");
    ctx.fillStyle = "rgba(74,222,128,0.16)";
    for (let x = C.x0; x < C.x1; x += 80) ctx.fillRect(x, C.y0, 40, C.y1 - C.y0);
    vgrad(C.x0, C.y0, C.x1 - C.x0, 40, "rgba(0,0,0,0.25)", "rgba(0,0,0,0)");   // sombra del borde superior
    for (const [x, y, w, h] of hole.walls) {   // paredes con sombra, cara frontal y tapa iluminada
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x + 5, y + 6, w, h);
      vgrad(x, y, w, h, "#b45309", "#78350f");
      ctx.fillStyle = "#fbbf24"; ctx.fillRect(x, y, w, 4);
      ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(x, y, 3, h);
    }
    if (hole.mill) {
      const m = hole.mill, c = Math.cos(S.millA) * m.len, s = Math.sin(S.millA) * m.len;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(0,0,0,0.3)"; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(m.x - c + 4, m.y - s + 5); ctx.lineTo(m.x + c + 4, m.y + s + 5); ctx.stroke();
      ctx.strokeStyle = "#9f1239"; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(m.x - c, m.y - s); ctx.lineTo(m.x + c, m.y + s); ctx.stroke();
      ctx.strokeStyle = "#fb7185"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(m.x - c, m.y - s); ctx.lineTo(m.x + c, m.y + s); ctx.stroke();
      orb(m.x, m.y, 9, "#fde047");
    }
    const [cx, cy] = hole.cup, cupR = isKid(p.id) ? 18 : 12;
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.arc(cx, cy, cupR + 4, 0, Math.PI * 2); ctx.fill();   // aro del hoyo
    const cg = ctx.createRadialGradient(cx, cy - 3, 1, cx, cy, cupR); cg.addColorStop(0, "#1e293b"); cg.addColorStop(1, "#000");
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, cupR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 46); ctx.stroke();
    const fw = Math.sin(now * 4) * 3;
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.moveTo(cx, cy - 46); ctx.lineTo(cx + 24 + fw, cy - 41); ctx.lineTo(cx + 20 + fw * 1.4, cy - 36); ctx.lineTo(cx, cy - 32); ctx.fill();
    if (S.phase === "roll" && S.trail && S.trail.length > 1) {   // estela de la bola
      const col = players[S.cur].color;
      S.trail.forEach((q, i) => { const k = i / S.trail.length; ctx.globalAlpha = 0.3 * k; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(q.x, q.y, GOLF_R * (0.3 + 0.6 * k), 0, Math.PI * 2); ctx.fill(); });
      ctx.globalAlpha = 1;
    }
    if (S.phase === "aim" && S.aim) {   // flecha de golpe con punta, más larga y ancha = más fuerte
      const b = S.balls[S.cur], dx = S.aim.x - b.x, dy = S.aim.y - b.y, d = hyp(dx, dy) || 1, pw = clamp(d / 300, 0.15, 1), len = pw * 120;
      const ux = dx / d, uy = dy / d, ex = b.x + ux * len, ey = b.y + uy * len;
      ctx.strokeStyle = p.color; ctx.lineWidth = 3 + pw * 3; ctx.setLineDash([8, 6]); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(ex + ux * 12, ey + uy * 12); ctx.lineTo(ex - uy * 8, ey + ux * 8); ctx.lineTo(ex + uy * 8, ey - ux * 8); ctx.fill();
      const need = isKid(p.id) ? 0.7 : 1.0;
      ctx.lineWidth = 5; glow(p.color, 8); ctx.beginPath(); ctx.arc(S.aim.x, S.aim.y, 20, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamp(S.hold / need, 0, 1))); ctx.stroke(); ctx.shadowBlur = 0;
      if (S.pinch) { ctx.globalAlpha = 0.5 + 0.4 * Math.sin(now * 12); ctx.beginPath(); ctx.arc(S.aim.x, S.aim.y, 27, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    S.balls.forEach((b, k) => {
      if (b.done && b.sink <= 0) return;
      const sc = b.sink > 0 ? b.sink / 0.6 : 1;
      if (sc >= 1) groundShadow(b.x + 2, b.y + GOLF_R * 0.7, GOLF_R * 1.1, GOLF_R * 0.45, 0.35);
      orb(b.x, b.y, GOLF_R * sc, "#f8fafc", { shine: 0.6, rim: false });
      ctx.strokeStyle = players[k].color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.x, b.y, GOLF_R * sc, 0, Math.PI * 2); ctx.stroke();
      if (b.sink > 0) sparkle(cx, cy, 14 * (1 - sc) + 6, "#fde047", sc);
    });
    txt(`Turno de ${p.name}${isKid(p.id) ? " 🧒" : ""} · golpe ${S.balls[S.cur].strokes + 1}`, W / 2, 86, 17, p.color, "center", 800);
    txt(`J1: ${S.balls[0].done ? "✓" : S.balls[0].strokes + " golpes"}   ·   J2: ${S.balls[1].done ? "✓" : S.balls[1].strokes + " golpes"}`, W / 2, 106, 12, "rgba(255,255,255,0.8)", "center", 500);
  },
  stat: (p) => `${G(p, "holes")} hoyos · ${G(p, "aces")} hoyos en uno`,
};
