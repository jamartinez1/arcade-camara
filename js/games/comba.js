import { H, W } from "../config.js";
import { ctx } from "../core/dom.js";
import { homeX, isKid, SOLO } from "../core/settings.js";
import { addScore, plist, prog, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { drawStick, glow, groundShadow, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { G, inc, jumpDuckState } from "./helpers.js";

// =============================================================================
// 34. JUEGO 28 · COMBA 🪢 (saltad cuando la cuerda pase por los pies)
// =============================================================================
const LOST_OK = 0.5;   // s sin ver el cuerpo: no se castiga el tropiezo (el fallo es de la cámara, no del jugador)

function ropeCurve(hl, hr, hy, dy) {
  ctx.beginPath(); ctx.moveTo(hl + 20, hy); ctx.quadraticCurveTo((hl + hr) / 2, hy + dy * 1.4, hr - 20, hy);
}

export const RopeGame = {
  name: "Comba", emoji: "🪢", hands: "none", layout: "monitor", monitorAt: () => (SOLO() ? 150 : "center"),   // en solitario, entre el que da a la cuerda y el jugador
  desc: "Saltad juntos a la comba: cuando la cuerda llegue a los pies, ¡salta! Cada salto +1, y la cuerda va cada vez más rápido. Si tropiezas, se para un momento.",
  tip: "¡Salta cuando la cuerda pase por los pies!",
  testHint: "MODO PRUEBA · J1: ratón arriba = saltar · J2: ↑ = saltar",
  reset() { state.rope = { phase: 0.5, period: 1.25, streak: [0, 0], pause: 1.5, swings: 0, seen: [0, 0], hop: [0, 0], ripple: -9, ghosts: [] }; },
  update(dt, now, spawning) {
    const S = state.rope;
    for (const p of plist()) {
      jumpDuckState(p, dt, now);
      if (state.input !== "camera" || p.gs.body?.ok) S.seen[p.id] = now;   // última vez que se vio el cuerpo
      // altura suavizada del salto para la animación (sube rápido, baja un poco más lento)
      const tgt = p.gs.jumping ? 1 : 0, k = tgt > S.hop[p.id] ? 22 : 9;
      S.hop[p.id] += (tgt - S.hop[p.id]) * (1 - Math.exp(-k * dt));
    }
    // estela de la cuerda (cuadros anteriores)
    S.ghosts.push(S.pause > 0 ? 0.5 : S.phase); if (S.ghosts.length > 4) S.ghosts.shift();
    if (!spawning) return;
    if (S.pause > 0) { S.pause -= dt; if (S.pause <= 0) sfx.beep(true); return; }
    const prev = S.phase;
    S.phase = (S.phase + dt / S.period) % 1;
    if (S.phase < prev) {   // la cuerda pasa por el suelo
      S.swings++; S.ripple = now;
      let tripped = false;
      for (const p of plist()) {
        if (!p.active) continue;
        const g = p.gs, inAir = g.jumping || now - (g.lastJump ?? -9) < (isKid(p.id) ? 0.48 : 0.33);
        const x = homeX(p.id);
        if (inAir) {
          S.streak[p.id]++;
          const pts = S.streak[p.id] >= 20 ? 3 : S.streak[p.id] >= 10 ? 2 : 1;
          if (state.mode === "playing") { addScore(p, pts); inc(p, "jumps"); }
          const big = S.streak[p.id] % 10 === 0;
          popup(x, 170, big ? `¡${S.streak[p.id]} seguidos! +${pts}` : `+${pts}`, p.color, big ? 24 : 14);
          burst(x, H - 38, "#fde68a", big ? 14 : 5, big ? 260 : 120);
          sfx.hit(2);
        } else if (state.input === "camera" && now - S.seen[p.id] > LOST_OK) {
          continue;   // cuerpo fuera de cámara: ni punto ni tropiezo
        } else { S.streak[p.id] = 0; tripped = true; popup(x, 170, "¡Tropiezo!", "#f87171", 22); g.hitT = now; }
      }
      if (tripped) { S.pause = 1.2; S.phase = 0.5; sfx.wrong(); }
      const best = Math.max(...S.streak);
      S.period = Math.max(0.62, 1.25 - best * 0.025 - prog() * 0.2);
    }
  },
  draw(now) {
    const S = state.rope, hl = 80, hr = W - 80, hy = H - 120;
    // suelo de madera con degradado y perspectiva
    vgrad(0, H - 78, W, 78, "rgba(120,53,15,0.0)", "rgba(120,53,15,0.55)");
    ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i <= 16; i++) { ctx.moveTo(W / 2 + (i - 8) * 20, H - 78); ctx.lineTo(W / 2 + (i - 8) * 70, H); }
    ctx.stroke();
    ctx.fillStyle = "rgba(253,230,138,0.35)"; ctx.fillRect(0, H - 44, W, 2);
    // los que dan a la cuerda
    for (const x of [hl, hr]) { groundShadow(x, H - 38, 28, 7, 0.28); drawStick(x, H - 40, "#a78bfa", { armL: 0.6, armR: 0.6, s: 0.9 }); }
    const ph = S.pause > 0 ? 0.5 : S.phase, dy = Math.cos(ph * Math.PI * 2) * 150;   // fase 0 = suelo
    // sombra de la cuerda en el suelo y ondas al pasar
    const sh = Math.abs(dy) / 150;
    groundShadow(W / 2, H - 38, 300 * (0.5 + 0.5 * (1 - sh)), 8 + 6 * (1 - sh), 0.1 + 0.15 * (1 - sh));
    const rip = now - S.ripple;
    if (rip < 0.35) { ctx.strokeStyle = `rgba(253,230,138,${0.5 * (1 - rip / 0.35)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(W / 2, H - 38, 120 + rip * 700, 10 + rip * 40, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.lineCap = "round";
    // estela (movimiento)
    for (let i = 0; i < S.ghosts.length - 1; i++) {
      const gp = S.ghosts[i]; ctx.globalAlpha = 0.07 + 0.05 * i;
      ctx.strokeStyle = "#fde68a"; ctx.lineWidth = 8; ropeCurve(hl, hr, hy, Math.cos(gp * Math.PI * 2) * 150); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // la cuerda: contorno oscuro, cuerpo y brillo; mangos
    ctx.strokeStyle = "rgba(120,53,15,0.8)"; ctx.lineWidth = 8; ropeCurve(hl, hr, hy, dy); ctx.stroke();
    glow("#fde047", 12);
    ctx.strokeStyle = "#fde68a"; ctx.lineWidth = 5; ropeCurve(hl, hr, hy, dy); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1.5; ropeCurve(hl, hr, hy - 1.5, dy); ctx.stroke();
    ctx.fillStyle = "#92400e"; for (const x of [hl + 20, hr - 20]) { rrect(x - 5, hy - 10, 10, 20, 4); ctx.fill(); }
    for (const p of plist()) {
      const x = homeX(p.id), g = p.gs, up = S.hop[p.id] * 48;
      if (now - (g.hitT ?? -9) < 0.4) { ctx.fillStyle = "rgba(248,113,113,0.25)"; ctx.fillRect(p.id ? W / 2 : 0, 70, W / 2, H - 70); }
      groundShadow(x, H - 36, 30 - up * 0.3, 8, 0.3 - up * 0.003);
      drawStick(x, H - 40 - up, p.color, { armL: 0.5 + S.hop[p.id] * 0.3, armR: 0.5 + S.hop[p.id] * 0.3, legs: up > 6 ? 1 : 0 });
      const n = S.streak[p.id], hot = n >= 10;
      panel(x - 52, 198, 104, 24, 10, hot ? "rgba(180,83,9,0.85)" : "rgba(15,23,42,0.7)", hot ? "rgba(120,53,15,0.85)" : "rgba(15,23,42,0.7)", hot ? "#fbbf24" : null);
      txt(`${n} seguidos${n >= 20 ? " 🔥" : ""}`, x, 215, 14, hot ? "#fde047" : p.color, "center", 800);
    }
    const soon = ph > 0.8 || ph < 0.08;
    if (S.pause > 0) txt("Preparados…", W / 2, 150, 24, "#fff", "center", 900);
    else if (soon) { glow("#fde047", 14); txt("¡SALTA!", W / 2, 150, 34 + (ph > 0.9 ? 4 : 0), "#fde047", "center", 900); ctx.shadowBlur = 0; }
    // barra de fase: marca de «pies» al final y cursor
    panel(W / 2 - 100, 162, 200, 10, 5, "rgba(255,255,255,0.15)", "rgba(255,255,255,0.25)");
    ctx.fillStyle = "rgba(253,224,71,0.45)"; rrect(W / 2 - 100 + 160, 162, 40, 10, 5); ctx.fill();
    orb2(W / 2 - 100 + 200 * ph, 167, soon);
  },
  stat: (p) => `${G(p, "jumps")} saltos`,
};
function orb2(x, y, hot) {
  ctx.fillStyle = hot ? "#fde047" : "#fde68a"; ctx.beginPath(); ctx.arc(x, y, hot ? 8 : 6, 0, Math.PI * 2); ctx.fill();
  if (hot) sparkle(x, y, 12, "#fff", 0.7);
}
