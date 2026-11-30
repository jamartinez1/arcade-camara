import { CONFIG, H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, isKid } from "../core/settings.js";
import { addScore, players, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst } from "../core/effects.js";
import { drawResult, glow, groundShadow, panel, rrect, sparkle, vgrad } from "../render/draw.js";
import { drawRound, makeRoundSprite } from "../render/sprites.js";
import { fingersAvail } from "../input/tracking.js";
import { checkAbsent, drawTurnBanner, G, inc, makeTurns, nextTurn, turnHud } from "./helpers.js";

// =============================================================================
// 13. JUEGO 8 · TIROS A CANASTA (por turnos)
// =============================================================================
const HOOP_Y = 200, HOOP_W = 92;   // aro generoso: hueco limpio de ~20 px a cada lado del balón
const BASKETBALL = makeRoundSprite(22, (g, c, r, size) => {
  g.fillStyle = "#ea580c"; g.fillRect(0, 0, size, size);
  g.strokeStyle = "#431407"; g.lineWidth = r * 0.08;
  g.beginPath(); g.moveTo(c - r, c); g.lineTo(c + r, c); g.moveTo(c, c - r); g.lineTo(c, c + r); g.stroke();
  g.beginPath(); g.arc(c - r * 1.1, c, r * 0.9, -1, 1); g.stroke();
  g.beginPath(); g.arc(c + r * 1.1, c, r * 0.9, Math.PI - 1, Math.PI + 1); g.stroke();
});
function bbSpawn() {
  const S = state.bb, box = reachOf(S.T.cur);
  S.ball = { x: clamp((box.x0 + box.x1) / 2, 60, W - 60), y: clamp(box.y0 + (box.y1 - box.y0) * 0.65, 260, H - 60),
             vx: 0, vy: 0, r: 22, mode: "float", t: 0, vh: [], lostT: 0, trail: [], touched: false, sx: 0, sy: 0, angle: 0, scored: false, spread: 0, hand: null };
}
export const BasketGame = {
  name: "Tiros a canasta", emoji: "🏀", hands: "circle", untimed: true,
  desc: "Por turnos: cierra la mano sobre el balón (o júntalas las dos) para cogerlo y ábrela lanzándolo a la canasta, que se mueve. De lejos vale 3. El peque sólo tiene que tocarlo.",
  tip: "Coge el balón con las dos manos y lánzalo a la canasta",
  testHint: "MODO PRUEBA · J1: clic en el balón, arrastra y suelta lanzando · J2: Espacio coge, flechas mueven, suelta Espacio",
  reset() { state.bb = { T: makeTurns(5), ball: null, hoopX: W / 2, dir: 1, res: "" }; },
  hudCenter() { return turnHud(state.bb.T, "TIRO"); },
  update(dt, now) {
    const S = state.bb, T = S.T;
    if (T.phase === "done") return;
    const p = players[T.cur], kid = isKid(p.id), rimW = HOOP_W * (kid ? 1.45 : 1);
    S.hoopX += S.dir * (kid ? 0 : 50 + 25 * T.shots[T.cur]) * dt;
    if (S.hoopX < 300) S.dir = 1;
    if (S.hoopX > W - 300) S.dir = -1;
    T.t += dt; if (S.netT > 0) S.netT = Math.max(0, S.netT - dt);
    if (T.phase === "ready") { if (!S.ball) bbSpawn(); if (T.t > 0.6) { T.phase = "aim"; T.t = 0; } return; }
    const b = S.ball;
    if (T.phase === "aim") {
      checkAbsent(T, dt);
      if (T.phase !== "aim") { S.ball = null; return; }
      const [L, R] = p.hands, HR = handR(p);
      if (b.mode === "float") {
        b.t += dt; b.y += Math.sin(b.t * 3) * 0.3;
        if (L.visible && R.visible) {
          const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2, spread = hyp(L.x - R.x, L.y - R.y);
          if (spread < 2 * b.r + 2 * HR + 30 && hyp(mx - b.x, my - b.y) < b.r + 60) { b.mode = "two"; b.spread = spread; sfx.catch(); }
        }
        if (b.mode === "float") {   // una mano cerrada sobre el balón lo coge (el peque, con sólo tocarlo)
          for (const h of [L, R]) {
            if (!h.visible || hyp(h.x - b.x, h.y - b.y) > b.r + HR + 8) continue;
            if (kid || (h.grab && now - h.grabT < CONFIG.GRAB_WINDOW)) { b.mode = "one"; b.hand = h; b.byGrab = !kid || h.grab; sfx.catch(); break; }
          }
        }
        return;
      }
      let rel = false, vx = b.vx, vy = b.vy;
      b.holdT = (b.holdT || 0) + dt;
      if (b.holdT > 5) rel = true;   // nadie se queda atascado con el balón
      // Velocidad suavizada: media de los últimos frames de la(s) mano(s) que sujetan el balón
      const smooth = (rx, ry) => {
        b.vh.push({ x: rx, y: ry }); if (b.vh.length > 5) b.vh.shift();
        let sx = 0, sy = 0; for (const q of b.vh) { sx += q.x; sy += q.y; }
        return { x: sx / b.vh.length, y: sy / b.vh.length };
      };
      const follow = (tx, ty) => { b.x += (tx - b.x) * 0.5; b.y += (ty - b.y) * 0.5; };
      if (b.mode === "two") {
        if (!L.visible || !R.visible) { b.lostT += dt; if (b.lostT > 0.2) rel = true; }   // tolera parpadeos de detección
        else {
          b.lostT = 0;
          const sv = smooth((L.vx + R.vx) / 2, (L.vy + R.vy) / 2); vx = sv.x; vy = sv.y;
          const spread = hyp(L.x - R.x, L.y - R.y);
          if (spread > Math.max(b.spread * 1.5, 2 * b.r + 2 * HR + 60) || hyp(vx, vy) > 950) rel = true;
          else { follow((L.x + R.x) / 2, (L.y + R.y) / 2); b.vx = vx; b.vy = vy; }
        }
      } else {
        const h = b.hand;
        if (!h.visible) { b.lostT += dt; if (b.lostT > 0.2) rel = true; }
        else {
          b.lostT = 0;
          const sv = smooth(h.vx, h.vy); vx = sv.x; vy = sv.y;
          if (b.byGrab ? !h.grab : hyp(vx, vy) > 650) rel = true;   // cogido con la mano: se suelta al abrirla
          else { follow(h.x, h.y); b.vx = vx; b.vy = vy; }
        }
      }
      if (rel && b.vh.length) { const sv = b.vh.reduce((o, q) => ({ x: o.x + q.x / b.vh.length, y: o.y + q.y / b.vh.length }), { x: 0, y: 0 }); if (!(hyp(vx, vy) > 0.1)) { vx = sv.x; vy = sv.y; } }
      if (rel) {
        if (hyp(vx, vy) < 250) { vx = 0; vy = -520; }
        b.vx = clamp(vx * 1.25, -1400, 1400); b.vy = clamp(vy * 1.25 - 150, -1500, 900);
        b.holdT = 0; b.mode = "fly"; b.sx = b.x; b.sy = b.y; T.phase = "fly"; T.t = 0; sfx.throw();
      }
      return;
    }
    if (T.phase === "fly") {
      const N = 4, h = dt / N;
      for (let i = 0; i < N; i++) {
        const py = b.y;
        if (i === 0 && b.trail) { b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 12) b.trail.shift(); }
        b.vy += 900 * (kid ? 0.8 : 1) * h; b.x += b.vx * h; b.y += b.vy * h; b.angle += (b.vx * h) / b.r;
        if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.7; }
        if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.7; }
        for (const ex of [S.hoopX - rimW / 2, S.hoopX + rimW / 2]) {   // rebote en el aro
          const dx = b.x - ex, dy = b.y - HOOP_Y, d = hyp(dx, dy), m = b.r + 4;
          if (d < m && d > 0.01) {
            const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
            b.x = ex + nx * m; b.y = HOOP_Y + ny * m;
            if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; if (!b.touched) sfx.bump(); b.touched = true; }
          }
        }
        if (!b.scored && py < HOOP_Y && b.y >= HOOP_Y && b.vy > 0 && Math.abs(b.x - S.hoopX) < rimW / 2 - b.r * 0.4) {
          b.scored = true;
          const far = hyp(b.sx - S.hoopX, b.sy - HOOP_Y) > 330;
          const pts = (far ? 3 : 2) + (b.touched ? 0 : 1);
          if (state.mode === "playing") { addScore(p, pts); inc(p, "baskets"); }
          S.res = `${far ? "¡TRIPLE!" : "¡CANASTA!"}${b.touched ? "" : " ¡LIMPIA!"} +${pts}`;
          burst(S.hoopX, HOOP_Y + 20, p.color, 30, 360); sfx.win(); S.netT = 0.8;
        }
      }
      if (b.y > H + 60 || T.t > 4) { if (!b.scored) S.res = "¡Fallo!"; T.phase = "result"; T.t = 0; }
      return;
    }
    if (T.phase === "result" && T.t > 1.4) { S.ball = null; S.res = ""; nextTurn(T); }
  },
  draw(now) {
    const S = state.bb, T = S.T, p = players[T.cur], rimW = HOOP_W * (isKid(p.id) ? 1.45 : 1), hx = S.hoopX, b = S.ball;
    const FLOOR = H - 28;
    // Suelo de la cancha con perspectiva y línea de tiro
    vgrad(0, FLOOR - 36, W, H - FLOOR + 36, "rgba(120,53,15,0.0)", "rgba(120,53,15,0.55)");
    ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR); ctx.stroke();
    // Tablero: cristal con degradado, marco y soporte
    ctx.fillStyle = "rgba(100,116,139,0.55)"; ctx.fillRect(hx - 5, HOOP_Y - 6, 10, 18);
    panel(hx - 70, HOOP_Y - 88, 140, 82, 6, "rgba(255,255,255,0.92)", "rgba(203,213,225,0.82)", "#94a3b8");
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.moveTo(hx - 66, HOOP_Y - 84); ctx.lineTo(hx - 30, HOOP_Y - 84); ctx.lineTo(hx - 62, HOOP_Y - 20); ctx.lineTo(hx - 66, HOOP_Y - 20); ctx.fill();
    ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 3; ctx.strokeRect(hx - 26, HOOP_Y - 48, 52, 38);
    const sway = Math.sin(now * 14) * Math.max(0, S.netT || 0) * 5;
    const front = () => {   // red + aro
      ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.5;
      for (let i = 0; i <= 6; i++) { const t = i / 6; ctx.beginPath(); ctx.moveTo(hx - rimW / 2 + rimW * t, HOOP_Y); ctx.lineTo(hx - rimW * 0.3 + rimW * 0.6 * t + sway, HOOP_Y + 46); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(hx - rimW * 0.4 + sway * 0.5, HOOP_Y + 24); ctx.lineTo(hx + rimW * 0.4 + sway * 0.5, HOOP_Y + 24); ctx.stroke();
      ctx.strokeStyle = "#9a3412"; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(hx, HOOP_Y + 1, rimW / 2, 7, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#fb923c"; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.ellipse(hx, HOOP_Y, rimW / 2, 7, 0, 0, Math.PI * 2); ctx.stroke();
    };
    if (b && b.trail && b.mode === "fly") {   // estela del lanzamiento
      b.trail.forEach((t, i) => { const k = i / b.trail.length; ctx.globalAlpha = 0.3 * k; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(t.x, t.y, b.r * (0.35 + 0.5 * k), 0, Math.PI * 2); ctx.fill(); });
      ctx.globalAlpha = 1;
    }
    if (b) { const hgt = clamp((FLOOR - b.y) / FLOOR, 0, 1); groundShadow(b.x, FLOOR + 6, b.r * (1.3 - hgt * 0.5), b.r * 0.3, 0.32 - hgt * 0.15); }
    if (b && b.y > HOOP_Y) { front(); drawRound(BASKETBALL, b.x, b.y, b.angle); }
    else { if (b) drawRound(BASKETBALL, b.x, b.y, b.angle); front(); }
    if (b) { ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.45, b.r * 0.26, b.r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill(); }
    if (b && b.mode === "float") {
      const pulse = 0.5 + 0.3 * Math.sin(now * 6);
      ctx.strokeStyle = p.color; ctx.globalAlpha = pulse; ctx.lineWidth = 3; glow(p.color, 12);
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 10 + Math.sin(now * 6) * 2, 0, Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (S.res && S.res.startsWith("¡T") || (S.res && S.res.startsWith("¡C"))) for (let i = 0; i < 4; i++) { const a = now * 3 + i * 1.6; sparkle(hx + Math.cos(a) * 60, HOOP_Y + 10 + Math.sin(a) * 30, 7, "#fde047", 0.5 + 0.5 * Math.sin(a * 2)); }
    const msg = T.phase === "aim" ? (b && b.mode !== "float" ? (b.byGrab ? "¡Abre la mano lanzándolo a la canasta!" : "¡Lánzalo hacia la canasta!") : isKid(p.id) ? "Toca el balón para cogerlo" : fingersAvail(p) ? "Cierra la mano sobre el balón para cogerlo" : "Junta las dos manos en el balón") : "";
    drawTurnBanner(T, msg);
    drawResult(S.res, !S.res.startsWith("¡F"));
  },
  stat: (p) => `${G(p, "baskets")} canastas`,
};
