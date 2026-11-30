import { CONFIG, H, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, SOLO } from "../core/settings.js";
import { addScore, players, prog, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst } from "../core/effects.js";
import { drawResult, glow, groundShadow, orb, panel, shade, sparkle, vgrad } from "../render/draw.js";
import { drawRound, makeRoundSprite } from "../render/sprites.js";
import { checkAbsent, drawTurnBanner, G, inc, makeTurns, mapRect, nextTurn, pointHand, turnHud, visHands } from "./helpers.js";

// =============================================================================
// 14. JUEGO 9 · PENALTIS (uno chuta, el otro para; se alternan)
// =============================================================================
const GOAL = { x0: 300, x1: 660, y0: 125, y1: 285 }, SPOT = { x: W / 2, y: H - 60 };
const SOCCER = makeRoundSprite(22, (g, c, r, size) => {
  g.fillStyle = "#f8fafc"; g.fillRect(0, 0, size, size); g.fillStyle = "#111827";
  const pent = (x, y, s) => { g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } g.closePath(); g.fill(); };
  pent(c, c, r * 0.32);
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; pent(c + Math.cos(a) * r * 0.88, c + Math.sin(a) * r * 0.88, r * 0.22); }
});
// Portero de la CPU (modo 1 jugador): se balancea y, al chutar, se tira hacia un lado.
// Acierta la dirección ~30–55% de las veces (más al final de la ronda) y reacciona con algo de retraso.
function cpuKeeper(S, dt, gr) {
  const c = S.cpu || (S.cpu = { x: W / 2, y: (GOAL.y0 + GOAL.y1) / 2, gx: W / 2, gy: (GOAL.y0 + GOAL.y1) / 2, t: 0 });
  c.t += dt;
  const b = S.ball;
  if (!b || b.saved) { c.guess = null; c.gx = W / 2 + Math.sin(c.t * 1.7) * 70; c.gy = (GOAL.y0 + GOAL.y1) / 2 + 20; }
  else if (!c.guess) {
    const right = Math.random() < 0.3 + prog() * 0.25;
    c.guess = right ? { x: b.tx + rand(-40, 40), y: b.ty + rand(-30, 30) } : { x: rand(GOAL.x0 + 30, GOAL.x1 - 30), y: rand(GOAL.y0 + 30, GOAL.y1 - 10) };
  }
  if (c.guess && b && b.t * b.dur > 0.18) { c.gx = c.guess.x; c.gy = c.guess.y; }
  const sp = (b && !b.saved ? 520 : 160) * dt, dx = c.gx - c.x, dy = c.gy - c.y, d = hyp(dx, dy);
  if (d > sp) { c.x += (dx / d) * sp; c.y += (dy / d) * sp; } else { c.x = c.gx; c.y = c.gy; }
  return [{ x: c.x - 28, y: c.y, r: gr }, { x: c.x + 28, y: c.y, r: gr }];
}
export const PenaltyGame = {
  name: "Penaltis", emoji: "⚽", hands: "none", untimed: true,
  desc: "Por turnos uno chuta y el otro para. Chutador: apunta con la mano, bájala y súbela rápido. Portero: tus manos son los guantes en la portería.",
  tip: "Chuta: apunta, baja la mano y súbela rápido · Portero: ¡para con los guantes!",
  testHint: "MODO PRUEBA · chuta: apunta con ratón/flechas y súbelo rápido (J2: ↑) · portero: mueve ratón/flechas",
  reset() { state.pk = { T: makeTurns(5), ball: null, aim: { x: W / 2, y: 200 }, armed: false, res: "", gloves: [], net: 0, vh: [], lost: 0, lastH: null, trail: [], glLost: 0 }; },
  hudCenter() { return turnHud(state.pk.T, "PENALTI"); },
  update(dt) {
    const S = state.pk, T = S.T;
    if (T.phase === "done") return;
    const sh = players[T.cur], kp = players[1 - T.cur];
    T.t += dt; S.net = Math.max(0, S.net - dt);
    const gr = 40 * (isKid(kp.id) ? 1.5 : 1) * (isKid(sh.id) ? 0.75 : 1);   // guantes: grandes si para un peque, pequeños si chuta un peque
    if (SOLO()) S.gloves = cpuKeeper(S, dt, gr);
    else {   // guantes suavizados y con tolerancia a parpadeos de detección (0,3 s)
      const tg = visHands(kp).map((h) => ({ ...mapRect(kp.id, h, { x0: GOAL.x0 - 20, y0: GOAL.y0 - 10, x1: GOAL.x1 + 20, y1: GOAL.y1 + 10 }), r: gr }));
      if (tg.length) {
        S.glLost = 0;
        if (S.gloves.length !== tg.length) S.gloves = tg;
        else S.gloves = tg.map((g, i) => ({ x: S.gloves[i].x + (g.x - S.gloves[i].x) * 0.6, y: S.gloves[i].y + (g.y - S.gloves[i].y) * 0.6, r: gr }));
      } else { S.glLost += dt; if (S.glLost > 0.3) S.gloves = []; }
    }
    if (T.phase === "ready") { S.armed = false; if (T.t > 0.8) { T.phase = "aim"; T.t = 0; } return; }
    if (T.phase === "aim") {
      checkAbsent(T, dt);
      if (T.phase !== "aim") return;
      let h = pointHand(sh);
      if (h) { S.lost = 0; S.lastH = h; } else { S.lost += dt; if (S.lost < 0.3 && S.lastH) h = S.lastH; else { S.vh = []; return; } }
      if (h.visible) { S.vh.push({ vx: h.vx, vy: h.vy }); if (S.vh.length > 5) S.vh.shift(); }
      let svy = 0; for (const q of S.vh) svy += q.vy; svy = S.vh.length ? svy / S.vh.length : 0;
      const up = Math.max(-svy, h.visible ? ((h.py - h.y) / dt) * 0.7 : 0);   // media de frames o desplazamiento del último segmento
      const a = mapRect(sh.id, h, { x0: GOAL.x0 - 70, y0: GOAL.y0 - 50, x1: GOAL.x1 + 70, y1: GOAL.y1 });
      S.aim.x += (a.x - S.aim.x) * 0.2; S.aim.y += (a.y - S.aim.y) * 0.2;
      const box = reachOf(sh.id);
      if (h.y > (box.y0 + box.y1) / 2) S.armed = true;
      const thr = CONFIG.BOWL_THROW_V * (isKid(sh.id) ? 0.6 : 1);
      if (S.armed && up > thr) {
        S.vh = [];
        S.ball = { t: 0, dur: clamp(0.85 - (up - thr) / 3000, 0.45, 0.85), px: SPOT.x, py: SPOT.y, tx: S.aim.x, ty: S.aim.y, x: SPOT.x, y: SPOT.y, s: 1, saved: false, dvx: 0, dvy: 0 };
        T.phase = "shot"; T.t = 0; sfx.throw();
      }
      return;
    }
    if (T.phase === "shot") {
      const b = S.ball;
      if (b.saved) { b.x += b.dvx * dt; b.y += b.dvy * dt; b.dvy += 900 * dt; if (T.t > 1) { T.phase = "result"; T.t = 0; } return; }
      b.px = b.x; b.py = b.y;
      b.t = Math.min(1, b.t + dt / b.dur);
      const e = b.t;
      b.x = SPOT.x + (b.tx - SPOT.x) * e; b.y = SPOT.y + (b.ty - SPOT.y) * e - Math.sin(Math.PI * e) * 40; b.s = 1 - 0.5 * e;
      S.trail.push({ x: b.x, y: b.y, s: b.s }); if (S.trail.length > 10) S.trail.shift();
      if (e > 0.8) for (const g of S.gloves) {
        // colisión por segmento (posición anterior → actual) para no atravesar un guante con un chut rápido
        const sx = b.x - b.px, sy = b.y - b.py, L2 = sx * sx + sy * sy, tt = L2 ? clamp(((g.x - b.px) * sx + (g.y - b.py) * sy) / L2, 0, 1) : 1;
        if (hyp(g.x - (b.px + sx * tt), g.y - (b.py + sy * tt)) > g.r + 22 * b.s) continue;
        b.saved = true; b.dvx = (b.x - g.x) * 8 + rand(-150, 150); b.dvy = -300; T.t = 0;
        S.res = "¡PARADA!";
        if (state.mode === "playing") { addScore(kp, 2); inc(kp, "saves"); }
        burst(b.x, b.y, kp.color, 24, 320); sfx.catch();
        return;
      }
      if (e >= 1) {
        if (b.tx > GOAL.x0 + 8 && b.tx < GOAL.x1 - 8 && b.ty > GOAL.y0 + 8) {
          S.res = "¡GOOOL!"; S.net = 0.6;
          if (state.mode === "playing") { addScore(sh, 2); inc(sh, "goals"); }
          burst(b.x, b.y, sh.color, 34, 380); sfx.win();
        } else { S.res = "¡Fuera!"; sfx.miss(); }
        T.phase = "result"; T.t = 0;
      }
      return;
    }
    if (T.phase === "result" && T.t > 1.6) { S.ball = null; S.trail = []; S.res = ""; nextTurn(T); }
  },
  draw(now) {
    const S = state.pk, T = S.T, sh = players[T.cur], kp = players[1 - T.cur];
    // Césped con degradado y franjas de corte en perspectiva
    vgrad(0, GOAL.y1, W, H - GOAL.y1, "rgba(22,101,52,0.55)", "rgba(21,128,61,0.28)");
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    for (let i = 0; i < 8; i += 2) { const y0 = GOAL.y1 + ((H - GOAL.y1) * i * i) / 64, y1 = GOAL.y1 + ((H - GOAL.y1) * (i + 1) * (i + 1)) / 64; ctx.fillRect(0, y0, W, y1 - y0); }
    // Interior de la portería: fondo oscuro para dar profundidad
    vgrad(GOAL.x0, GOAL.y0, GOAL.x1 - GOAL.x0, GOAL.y1 - GOAL.y0, "rgba(2,6,23,0.55)", "rgba(2,6,23,0.18)");
    ctx.strokeStyle = "rgba(255,255,255,0.38)"; ctx.lineWidth = 1;                       // red
    const wob = S.net * 6 * Math.sin(now * 30);
    for (let x = GOAL.x0; x <= GOAL.x1; x += 20) { ctx.beginPath(); ctx.moveTo(x, GOAL.y0); ctx.lineTo(x + wob, GOAL.y1); ctx.stroke(); }
    for (let y = GOAL.y0; y <= GOAL.y1; y += 20) { ctx.beginPath(); ctx.moveTo(GOAL.x0, y + wob); ctx.lineTo(GOAL.x1, y + wob); ctx.stroke(); }
    ctx.lineCap = "square"; ctx.lineJoin = "round";                                      // postes con volumen
    const posts = () => { ctx.beginPath(); ctx.moveTo(GOAL.x0, GOAL.y1); ctx.lineTo(GOAL.x0, GOAL.y0); ctx.lineTo(GOAL.x1, GOAL.y0); ctx.lineTo(GOAL.x1, GOAL.y1); ctx.stroke(); };
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 11; ctx.save(); ctx.translate(3, 3); posts(); ctx.restore();
    ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 9; posts();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.save(); ctx.translate(-1, -1); posts(); ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.strokeRect(GOAL.x0 - 80, GOAL.y1, GOAL.x1 - GOAL.x0 + 160, 120);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(SPOT.x, SPOT.y + 22, 4, 0, Math.PI * 2); ctx.fill();
    // Portero: cuerpo entre sus guantes
    const gl = S.gloves, bx = gl.length ? gl.reduce((s, g) => s + g.x, 0) / gl.length : W / 2;
    groundShadow(bx, GOAL.y1 - 4, 30, 8, 0.3);
    ctx.lineCap = "round"; ctx.strokeStyle = shade(kp.color, -0.35); ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(bx, GOAL.y1 - 8); ctx.lineTo(bx, GOAL.y1 - 70); ctx.stroke();
    ctx.strokeStyle = kp.color; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(bx, GOAL.y1 - 8); ctx.lineTo(bx, GOAL.y1 - 70); ctx.stroke();
    orb(bx, GOAL.y1 - 88, 14, "#fde2c4", { shine: 0.3, rim: false });
    ctx.lineWidth = 6;
    for (const g of gl) { ctx.beginPath(); ctx.moveTo(bx, GOAL.y1 - 62); ctx.lineTo(g.x, g.y); ctx.stroke(); }
    for (const g of gl) {
      ctx.fillStyle = kp.color; ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      orb(g.x, g.y, g.r * 0.6, kp.color, { shine: 0.45 });
    }
    if (T.phase === "aim" || T.phase === "ready") {   // punto de mira (discreto: el portero también lo ve)
      const kid = isKid(sh.id), pulse = 1 + Math.sin(now * 6) * 0.08;
      ctx.strokeStyle = sh.color; ctx.globalAlpha = kid ? 0.8 : 0.3; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(S.aim.x, S.aim.y, 14 * pulse, 0, Math.PI * 2);
      ctx.moveTo(S.aim.x - 20, S.aim.y); ctx.lineTo(S.aim.x + 20, S.aim.y); ctx.moveTo(S.aim.x, S.aim.y - 20); ctx.lineTo(S.aim.x, S.aim.y + 20);
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    const b = S.ball;
    if (b && S.trail.length > 1 && !b.saved) {   // estela del chut
      S.trail.forEach((q, i) => { const k = i / S.trail.length; ctx.globalAlpha = 0.28 * k; ctx.fillStyle = sh.color; ctx.beginPath(); ctx.arc(q.x, q.y, 22 * q.s * (0.3 + 0.6 * k), 0, Math.PI * 2); ctx.fill(); });
      ctx.globalAlpha = 1;
    }
    const bs = b ? b.s : 1, bxp = b ? b.x : SPOT.x, byp = b ? b.y : SPOT.y;
    groundShadow(b ? SPOT.x + (b.tx - SPOT.x) * b.t : SPOT.x, b ? SPOT.y + (b.ty - SPOT.y) * b.t + 18 * bs : SPOT.y + 18, 20 * bs, 6 * bs, 0.3);
    if (b) drawRound(SOCCER, b.x, b.y, b.t * 12, b.s); else drawRound(SOCCER, SPOT.x, SPOT.y, 0, 1);
    ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.beginPath(); ctx.ellipse(bxp - 7 * bs, byp - 9 * bs, 5 * bs, 3 * bs, -0.6, 0, Math.PI * 2); ctx.fill();
    if (S.res === "¡GOOOL!" || S.res === "¡PARADA!") for (let i = 0; i < 5; i++) { const a = now * 3 + i * 1.3; sparkle((GOAL.x0 + GOAL.x1) / 2 + Math.cos(a) * 150, (GOAL.y0 + GOAL.y1) / 2 + Math.sin(a * 1.2) * 60, 8, "#fde047", 0.5 + 0.5 * Math.sin(a * 2)); }
    drawTurnBanner(T, T.phase === "aim" ? `Chuta ${sh.name} · para ${SOLO() ? "la CPU" : kp.name}${S.armed ? " · ¡súbela rápido!" : " · baja la mano"}` : "");
    drawResult(S.res, S.res !== "¡Fuera!");
  },
  stat: (p) => `${G(p, "goals")} goles · ${G(p, "saves")} paradas`,
};
