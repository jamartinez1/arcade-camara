import { CONFIG, H, W } from "../config.js";
import { distPointSeg, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, sideSlow } from "../core/settings.js";
import { addScore, pickTargetPlayer, players, plist, prog, reachX, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, panel, rrect, shade, sparkle, vgrad } from "../render/draw.js";
import { drawRound, makeRoundSprite } from "../render/sprites.js";
import { endRound } from "../core/flow.js";

// Tolera que h.visible parpadee: la mano cuenta como presente 0.12 s tras perderse
const seen = (h, now) => { if (h.visible) h._vis = now; return h.visible || now - (h._vis ?? -9) < 0.12; };

// =============================================================================
// 11c. JUEGO 5 · DEFENDED EL CASTILLO (cooperativo)
// =============================================================================
const CASTLE = { cx: W / 2, w: 240, top: H - 100 };
const ROCK = makeRoundSprite(24, (g, c, r, size) => {
  g.fillStyle = "#57534e"; g.fillRect(0, 0, size, size);
  g.fillStyle = "#3f3a36";
  for (const [dx, dy, rr] of [[-0.35, -0.2, 0.25], [0.3, 0.25, 0.2], [0.1, -0.45, 0.14], [-0.2, 0.45, 0.16]]) {
    g.beginPath(); g.arc(c + dx * r, c + dy * r, rr * r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = "rgba(251,146,60,0.7)"; g.lineWidth = r * 0.12;
  g.beginPath(); g.arc(c, c, r * 0.95, 0, Math.PI * 2); g.stroke();
});
function spawnMeteor(pg) {
  // Sale de cualquier punto de arriba y va hacia el castillo: cruza las zonas de los dos jugadores
  const x = rand(40, W - 40), tx = rand(CASTLE.cx - 100, CASTLE.cx + 100), ty = H - 60;
  const sp = rand(140, 210) * (1 + pg * 0.9), dx = tx - x, dy = ty + 30, l = hyp(dx, dy);
  const r = rand(14, 28);
  state.meteors.push({ x, y: -30, vx: (dx / l) * sp, vy: (dy / l) * sp, r, angle: 0, spin: rand(-3, 3), dmg: r > 22 ? 12 : 8, dead: false });
}
function heartPath(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.35);
  ctx.bezierCurveTo(x, y - s * 0.9, x - s, y - s * 0.9, x - s, y - s * 0.25);
  ctx.bezierCurveTo(x - s, y + s * 0.3, x - s * 0.2, y + s * 0.55, x, y + s);
  ctx.bezierCurveTo(x + s * 0.2, y + s * 0.55, x + s, y + s * 0.3, x + s, y - s * 0.25);
  ctx.bezierCurveTo(x + s, y - s * 0.9, x, y - s * 0.9, x, y - s * 0.35);
  ctx.closePath();
}
function drawCastle(now) {
  const c = state.castle, cx = CASTLE.cx, top = CASTLE.top, hit = c.flash / 0.3;
  // ambiente: cielo de atardecer sutil arriba y suelo de hierba abajo (el vídeo se sigue viendo)
  vgrad(0, 0, W, H * 0.62, "rgba(30,27,75,0.38)", "rgba(251,146,60,0.0)");
  vgrad(0, H - 44, W, 44, "rgba(20,83,45,0)", "rgba(20,83,45,0.7)");
  groundShadow(cx, H - 4, 150, 14, 0.35);
  const wallTop = top + 30;
  vgrad(cx - 95, wallTop, 190, H - wallTop, "#b6c2d3", "#6b7a90");                                   // muralla
  ctx.fillStyle = "#b6c2d3"; for (let i = 0; i < 7; i++) ctx.fillRect(cx - 95 + i * 28, top + 20, 16, 10);   // almenas
  for (const tx of [cx - 120, cx + 80]) {                                                              // torres + almenas
    vgrad(tx, top, 40, H - top, "#c7d2e0", "#74839a");
    ctx.fillStyle = "rgba(15,23,42,0.18)"; ctx.fillRect(tx + 26, top, 14, H - top);                    // cara en sombra
    ctx.fillStyle = "#c7d2e0"; for (let k = 0; k < 3; k++) ctx.fillRect(tx + k * 15, top - 10, 10, 10);
    ctx.fillStyle = "rgba(15,23,42,0.5)"; ctx.fillRect(tx + 16, top + 26, 8, 22);                      // aspillera con luz cálida
    ctx.fillStyle = "rgba(253,224,71,0.85)"; ctx.fillRect(tx + 18, top + 30, 4, 14);
  }
  ctx.strokeStyle = "rgba(15,23,42,0.14)"; ctx.lineWidth = 1; ctx.beginPath();                          // ladrillos
  for (let y = wallTop + 14, r = 0; y < H; y += 14, r++) {
    ctx.moveTo(cx - 95, y); ctx.lineTo(cx + 95, y);
    for (let x = cx - 95 + (r % 2 ? 12 : 0); x < cx + 95; x += 24) { ctx.moveTo(x, y - 14); ctx.lineTo(x, y); }
  }
  ctx.stroke();
  if (c.hp < CONFIG.CASTLE_HP * 0.5) {   // grietas cuando está tocado
    ctx.strokeStyle = "rgba(15,23,42,0.55)"; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(cx - 60, wallTop + 4); ctx.lineTo(cx - 52, wallTop + 22); ctx.lineTo(cx - 62, wallTop + 36);
    ctx.moveTo(cx + 55, wallTop + 10); ctx.lineTo(cx + 66, wallTop + 30); ctx.stroke();
  }
  // puerta de madera con arco + antorchas
  const gy = H - 38;
  const dg = ctx.createLinearGradient(cx - 22, 0, cx + 22, 0); dg.addColorStop(0, "#78350f"); dg.addColorStop(0.5, "#a16207"); dg.addColorStop(1, "#78350f");
  ctx.fillStyle = dg; ctx.beginPath(); ctx.moveTo(cx - 22, H); ctx.lineTo(cx - 22, gy); ctx.arc(cx, gy, 22, Math.PI, 0); ctx.lineTo(cx + 22, H); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, gy - 22); ctx.lineTo(cx, H); ctx.stroke();
  for (const tx of [cx - 40, cx + 40]) {
    ctx.fillStyle = "#57534e"; ctx.fillRect(tx - 2, H - 62, 4, 14);
    const fl = 1 + 0.2 * Math.sin(now * 14 + tx);
    ctx.save(); glow("#fb923c", 18);
    ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.ellipse(tx, H - 70, 5 * fl, 9 * fl, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.ellipse(tx, H - 68, 2.5, 5 * fl, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (hit > 0) { ctx.fillStyle = `rgba(248,113,113,${0.5 * hit})`; ctx.fillRect(cx - 120, top - 10, 240, H - top + 10); }   // destello rojo al recibir un golpe
  for (const [fx, col] of [[cx - 100, "#22d3ee"], [cx + 100, players[1].color]]) {  // banderas del equipo
    ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, top - 10); ctx.lineTo(fx, top - 42); ctx.stroke();
    const wv = Math.sin(now * 5 + fx) * 3;
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(fx, top - 42);
    ctx.quadraticCurveTo(fx + 12, top - 42 + wv, fx + 24, top - 36 + wv * 0.6); ctx.quadraticCurveTo(fx + 12, top - 32 - wv, fx, top - 28); ctx.fill();
    ctx.fillStyle = shade(col, 0.6); ctx.beginPath(); ctx.arc(fx, top - 43, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  const bw = 200, bx = cx - bw / 2, by = top - 66, f = c.hp / CONFIG.CASTLE_HP;   // vida + puntos de equipo
  panel(bx - 4, by - 4, bw + 8, 34, 8, "rgba(30,41,59,0.92)", "rgba(2,6,23,0.92)", "rgba(255,255,255,0.18)");
  ctx.fillStyle = "rgba(255,255,255,0.1)"; rrect(bx, by, bw, 10, 5); ctx.fill();
  const c0 = f > 0.5 ? "#86efac" : f > 0.25 ? "#fde047" : "#fca5a5", c1 = f > 0.5 ? "#16a34a" : f > 0.25 ? "#d97706" : "#dc2626";
  const bg = ctx.createLinearGradient(0, by, 0, by + 10); bg.addColorStop(0, c0); bg.addColorStop(1, c1);
  ctx.fillStyle = bg; rrect(bx, by, Math.max(2, bw * f), 10, 5); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)"; rrect(bx + 2, by + 1.5, Math.max(0, bw * f - 4), 2.5, 1.2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "700 11px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(`CASTILLO ${Math.ceil(c.hp)} · EQUIPO ${players[0].score + players[1].score} pts`, cx, by + 25);
}

export const CastleGame = {
  name: "Defended el castillo", emoji: "🏰", hands: "circle",
  desc: "Cooperativo: proteged juntos el castillo golpeando los meteoritos con las manos. Tocad los ❤ para curarlo. ¡Ideal en familia!",
  tip: "¡Juntos! Golpead los meteoritos · los ❤ curan el castillo",
  reset() { state.castle = { hp: CONFIG.CASTLE_HP, flash: 0 }; state.meteors = []; state.items = []; state.shocks = []; state.spawnTimer = 1.2; state.heartTimer = 12; },
  update(dt, now, spawning) {
    const pg = prog(), c = state.castle;
    if (spawning) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) { spawnMeteor(pg); state.spawnTimer = rand(1.2, 2.0) * (1 - pg * 0.45); }
      state.heartTimer -= dt;
      if (state.heartTimer <= 0) { state.heartTimer = rand(8, 12); state.items.push({ x: reachX(pickTargetPlayer(), 24), y: -20, vy: 70, t: 0, dead: false }); }
    }
    for (const m of state.meteors) {
      const s = sideSlow(m.x);
      m.x += m.vx * dt * s; m.y += m.vy * dt * s; m.angle += m.spin * dt;
      if (Math.random() < 0.5 && state.particles.length < 300) {   // chispas de la cola
        state.particles.push({ x: m.x, y: m.y, vx: rand(-30, 30) - m.vx * 0.2, vy: rand(-30, 30) - m.vy * 0.2,
          life: 0.3, max: 0.3, color: Math.random() < 0.5 ? "#f97316" : "#fde047", r: rand(2, 5) });
      }
      if (m.y + m.r > CASTLE.top + 10 && Math.abs(m.x - CASTLE.cx) < CASTLE.w / 2) {   // impacto en el castillo
        m.dead = true; c.hp = Math.max(0, c.hp - m.dmg); c.flash = 0.3; state.shake = 0.25;
        burst(m.x, m.y, "#f97316", 20, 300); burst(m.x, m.y, "#78716c", 12, 200); sfx.boom();
        state.shocks.push({ x: m.x, y: m.y, r: m.r, life: 0.4, color: "#fb923c" });
        if (state.mode === "playing") popup(m.x, CASTLE.top - 10, `−${m.dmg} ❤`, "#f87171", 20);
        if (c.hp <= 0 && state.mode === "playing") { endRound(); return; }
      }
      if (m.y > H + 50) m.dead = true;
    }
    for (const it of state.items) { it.t += dt; it.y += it.vy * dt * sideSlow(it.x); it.x += Math.sin(it.t * 2) * 0.6; if (it.y > H + 30) it.dead = true; }
    for (const p of plist()) for (const h of p.hands) {
      if (!seen(h, now)) continue;
      const R = handR(p), ax = h.visible ? h.px : h.x, ay = h.visible ? h.py : h.y;   // barrido px,py → x,y
      for (const m of state.meteors) {
        if (m.dead || distPointSeg(m.x, m.y, ax, ay, h.x, h.y) > m.r + R) continue;
        m.dead = true; burst(m.x, m.y, "#fb923c", 18, 320); burst(m.x, m.y, "#a8a29e", 10, 220); sfx.smash();
        state.shocks.push({ x: m.x, y: m.y, r: m.r, life: 0.4, color: p.color });
        if (state.mode === "playing") { const pts = m.dmg > 8 ? 3 : 2; addScore(p, pts); p.smashed++; popup(m.x, m.y - m.r - 8, `+${pts}`, p.color, 18); }
      }
      for (const it of state.items) {
        if (it.dead || distPointSeg(it.x, it.y, ax, ay, h.x, h.y) > 22 + R) continue;
        it.dead = true; c.hp = Math.min(CONFIG.CASTLE_HP, c.hp + CONFIG.HEART_HP);
        burst(it.x, it.y, "#f472b6", 16, 260); sfx.heart();
        if (state.mode === "playing") { addScore(p, 1); popup(it.x, it.y - 26, `+${CONFIG.HEART_HP} ❤`, "#f472b6", 20); }
      }
    }
    c.flash = Math.max(0, c.flash - dt);
    for (const k of state.shocks) { k.life -= dt; k.r += 170 * dt; }
    state.shocks = state.shocks.filter((k) => k.life > 0);
    state.meteors = state.meteors.filter((m) => !m.dead);
    state.items = state.items.filter((it) => !it.dead);
  },
  draw(now) {
    drawCastle(now);
    for (const it of state.items) {   // corazón con aura, brillo y destellos
      const bob = Math.sin(it.t * 4) * 3, pu = 1 + Math.sin(now * 6) * 0.08;
      ctx.save(); glow("#f472b6", 22);
      ctx.fillStyle = "rgba(244,114,182,0.25)"; heartPath(it.x, it.y + bob, 26 * pu); ctx.fill(); ctx.restore();
      const hg = ctx.createRadialGradient(it.x - 6, it.y + bob - 8, 2, it.x, it.y + bob, 22);
      hg.addColorStop(0, "#f9a8d4"); hg.addColorStop(0.5, "#ec4899"); hg.addColorStop(1, "#9d174d");
      ctx.fillStyle = hg; heartPath(it.x, it.y + bob, 18 * pu); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.beginPath(); ctx.ellipse(it.x - 8, it.y + bob - 10, 5, 2.8, -0.7, 0, Math.PI * 2); ctx.fill();
      sparkle(it.x + Math.cos(now * 3 + it.t) * 26, it.y + bob + Math.sin(now * 3 + it.t) * 22, 5, "#fff", 0.85);
    }
    ctx.lineCap = "round";
    for (const m of state.meteors) {
      const tx = m.x - m.vx * 0.26, ty = m.y - m.vy * 0.26;
      const gr = ctx.createLinearGradient(m.x, m.y, tx, ty);
      gr.addColorStop(0, "rgba(253,224,71,0.85)"); gr.addColorStop(0.4, "rgba(249,115,22,0.55)"); gr.addColorStop(1, "rgba(220,38,38,0)");
      ctx.strokeStyle = gr; ctx.lineWidth = m.r * 1.5;   // cola de fuego
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.save(); glow("#f97316", 20);
      ctx.fillStyle = "rgba(249,115,22,0.28)"; ctx.beginPath(); ctx.arc(m.x, m.y, m.r + 5 + Math.sin(now * 20 + m.spin) * 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      drawRound(ROCK, m.x, m.y, m.angle, m.r / 24);
    }
    for (const k of state.shocks) {   // onda de impacto
      const q = k.life / 0.4;
      ctx.globalAlpha = q; ctx.strokeStyle = k.color; ctx.lineWidth = 2 + 5 * q;
      ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2); ctx.stroke();
      sparkle(k.x, k.y, k.r * 0.9 * q + 6, "#fff7cc", q);
    }
    ctx.globalAlpha = 1;
  },
  stat: (p) => `${p.smashed} meteoritos destruidos`,
  overTitle() {
    const t = players[0].score + players[1].score;
    return state.castle.hp > 0 ? `🏰 ¡Castillo salvado! · Equipo ${t} pts` : `💥 El castillo cayó · Equipo ${t} pts`;
  },
};
