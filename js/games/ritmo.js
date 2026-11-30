import { CONFIG, H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, homeX, isKid } from "../core/settings.js";
import { addScore, plist, reachOf, state } from "../core/state.js";
import { audioState, drum, sfx, synth } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { test } from "../input/test-input.js";
import { updateBase, visHands } from "./helpers.js";

// =============================================================================
// 26. JUEGO 21 · RITMO NEÓN (juego musical; la música se sintetiza aquí mismo)
// =============================================================================
const RHY = { BPM: 112, APPROACH: 1.6 };
const RHY_BEAT = 60 / RHY.BPM, RHY_16 = RHY_BEAT / 4;
const RHY_PROG = [   // La menor – Fa – Do – Sol
  { root: 55, notes: [440, 523.25, 659.25] },
  { root: 43.65, notes: [349.23, 440, 523.25] },
  { root: 65.41, notes: [392, 523.25, 659.25] },
  { root: 49, notes: [392, 493.88, 587.33] },
];
function playStep(step, delay) {   // una semicorchea de la canción
  const bar = Math.floor(step / 16), s = step % 16, ch = RHY_PROG[bar % 4];
  if (s % 4 === 0) synth(150, 0.16, "sine", 0.55, delay, 42);                      // bombo
  if (s % 2 === 0) drum(0.03, s % 4 === 2 ? 0.07 : 0.035, 7500, "highpass", delay); // charles
  if (bar < 2) return;                                                               // intro: sólo ritmo
  if (s === 4 || s === 12) { drum(0.14, 0.28, 1800, "bandpass", delay); synth(190, 0.08, "triangle", 0.08, delay); }   // caja
  if ([0, 3, 6, 10, 12].includes(s)) synth(ch.root * 2, 0.22, "sawtooth", 0.13, delay, 0, 500);                         // bajo
  if (bar >= 4 && s % 2 === 0) synth(ch.notes[(s / 2) % 3] * (s >= 8 ? 2 : 1), 0.12, "square", 0.035, delay, 0, 2500); // arpegio
}

// Coreografía: patrones por compás [pulso, tipo, altura 0 = cintura · 1 = hombros · 2 = sobre la cabeza]
const RHY_PATTERNS = [
  [[[0, "L", 1], [2, "R", 1]], [[0, "R", 0], [2, "L", 2]], [[0, "L", 2], [2, "R", 2]], [[0, "R", 1], [2, "L", 0]]],
  [[[0, "L", 1], [1, "R", 1], [2, "L", 2], [3, "R", 2]], [[0, "L", 0], [1, "L", 1], [2, "R", 0], [3, "R", 1]],
   [[0, "L", 1], [0, "R", 1], [2, "L", 2], [2, "R", 2]], [[0, "R", 2], [1, "L", 2], [2, "R", 1], [3, "L", 0]]],
  [[[0, "L", 1], [0.5, "R", 1], [1, "L", 2], [2, "R", 1], [2.5, "L", 1], [3, "R", 2]],
   [[0, "L", 0], [1, "R", 2], [1.5, "L", 2], [2, "R", 0], [3, "L", 1], [3, "R", 1]],
   [[0, "R", 1], [0.5, "L", 1], [1, "R", 1], [1.5, "L", 1], [2, "R", 2], [3, "L", 2]]],
];
function makeChart() {
  const notes = [], bars = Math.floor((CONFIG.ROUND_SECONDS - 3) / (RHY_BEAT * 4));
  for (let bar = 2; bar < bars; bar++) {
    const t0 = bar * 4 * RHY_BEAT, lvl = bar < 8 ? 0 : bar < 20 ? 1 : 2;
    if (bar % 8 === 7) { notes.push({ t: t0, k: "duck", h: 1 }, { t: t0 + 2 * RHY_BEAT, k: "up", h: 2 }); continue; }
    const pats = RHY_PATTERNS[lvl], pat = pats[Math.floor(Math.random() * pats.length)];
    for (const [o, k, h] of pat) notes.push({ t: t0 + o * RHY_BEAT, k, h });
  }
  return notes.sort((a, b) => a.t - b.t);
}
function playerChart(id, chart) {   // peque: sólo notas en el pulso y nunca dos a la vez
  const kid = isKid(id);
  let last = -1;
  return chart.filter((n) => {
    if (!kid) return true;
    const onBeat = Math.abs(n.t / RHY_BEAT - Math.round(n.t / RHY_BEAT)) < 0.01;
    if (!onBeat || Math.abs(n.t - last) < 0.01) return false;
    last = n.t; return true;
  }).map((n) => ({ ...n, res: null }));
}
// Dónde hay que golpear cada nota: dentro de la zona de alcance del jugador (se adapta a su tamaño)
export function noteTarget(id, n) {
  const b = reachOf(id), cx = (b.x0 + b.x1) / 2, w = b.x1 - b.x0, hgt = b.y1 - b.y0;
  const ys = [b.y0 + hgt * 0.75, b.y0 + hgt * 0.45, b.y0 + hgt * 0.12];
  const x = n.k === "L" ? cx - w * 0.28 : n.k === "R" ? cx + w * 0.28 : cx;
  const y = n.k === "duck" ? b.y0 + hgt * 0.25 : n.k === "up" ? ys[2] : ys[n.h];
  return { x, y };
}
function distSeg(px, py, g) {   // distancia de un punto al segmento recorrido por la mano
  const dx = g.bx - g.ax, dy = g.by - g.ay, L2 = dx * dx + dy * dy, t = L2 ? clamp(((px - g.ax) * dx + (py - g.ay) * dy) / L2, 0, 1) : 0;
  return hyp(px - (g.ax + dx * t), py - (g.ay + dy * t));
}
function rhyDuck(p) {
  if (state.input !== "camera") return p.id === 1 ? test.keys.has("ArrowDown") || test.keys.has("KeyS") : p.hands[1].visible && p.hands[1].y > H * 0.72;
  return !!p.gs.body?.duck;
}
function rhyUp(p) {
  if (state.input !== "camera") return visHands(p).some((h) => h.y < H * 0.3);
  const L = p.raw;
  return !!L && L[15].v > 0.4 && L[16].v > 0.4 && L[15].y < L[0].y && L[16].y < L[0].y;
}

export const RhythmGame = {
  name: "Ritmo Neón", emoji: "🎵", hands: "circle",
  desc: "Juego musical: golpea los bloques ◀ ▶ al ritmo cuando llegan a tu cuerpo, agáchate con las barras y sube los brazos con ⬆. Racha, multiplicador y MODO NEÓN ×2.",
  tip: "Golpea los bloques al ritmo de la música",
  testHint: "MODO PRUEBA · lleva ratón/flechas a los bloques al ritmo · abajo = agáchate (J2: ↓) · arriba = ⬆",
  reset() { const chart = makeChart(); state.rhy = { start: -1, step: 0, songT: 0, chart, pl: [0, 1].map((id) => ({ notes: playerChart(id, chart), streak: 0, best: 0, mult: 1, fever: 0, feverT: 0, perfect: 0, hits: 0, misses: 0, flash: 0, hp: [null, null], seg: [], upL: 0, duckL: 0, fx: [], hit: 0, hitCol: "#fff" })) }; },
  update(dt, now, spawning) {
    const S = state.rhy;
    for (const p of plist()) p.gs.body = updateBase(p, dt);
    if (!spawning) return;
    if (S.start < 0) S.start = now;
    else if (now - S.last > 0.25) S.start += now - S.last - dt;   // pausa o pestaña oculta: la canción no salta
    S.last = now;
    const songT = now - S.start; S.songT = songT;
    if (state.mode === "playing") state.roundLeft = Math.max(0.001, CONFIG.ROUND_SECONDS - songT);   // la ronda dura lo que la canción
    if (audioState.muted) S.step = Math.ceil(songT / RHY_16);
    else while (S.step * RHY_16 < songT + 0.12) { const at = S.step * RHY_16 - songT; if (at > -0.03) playStep(S.step, Math.max(0, at)); S.step++; }
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id), win = kid ? 0.3 : 0.2, perfWin = kid ? 0.12 : 0.08;
      P.feverT = Math.max(0, P.feverT - dt); P.flash = Math.max(0, P.flash - dt); P.hit = Math.max(0, P.hit - dt);
      for (const f of P.fx) f.life -= dt;
      P.fx = P.fx.filter((f) => f.life > 0);
      // Trayectoria de cada mano: segmento (frame anterior → actual); un parpadeo de detección (<0,18 s) mantiene la última posición
      P.seg.length = 0;
      p.hands.forEach((h, k) => {
        const pr = P.hp[k];
        if (h.visible) { P.seg.push({ ax: pr && now - pr.t < 0.18 ? pr.x : h.x, ay: pr && now - pr.t < 0.18 ? pr.y : h.y, bx: h.x, by: h.y }); P.hp[k] = { x: h.x, y: h.y, t: now }; }
        else if (pr && now - pr.t < 0.18) P.seg.push({ ax: pr.x, ay: pr.y, bx: pr.x, by: pr.y });
      });
      if (rhyDuck(p)) P.duckL = now + 0.18;   // postura con retención: un frame perdido no falla la nota
      if (rhyUp(p)) P.upL = now + 0.18;
      for (const n of P.notes) {
        if (n.res) continue;
        const d = songT - n.t;
        if (d < -win) break;   // las notas están ordenadas por tiempo
        let ok;
        if (n.k === "L" || n.k === "R") { const tg = noteTarget(p.id, n), R = 30 + handR(p); ok = P.seg.some((g) => distSeg(tg.x, tg.y, g) < R); }
        else ok = n.k === "duck" ? now < P.duckL : now < P.upL;
        if (state.input === "camera" && !p.active) ok = false;
        const pw = perfWin * (n.k === "L" || n.k === "R" ? 1 : 1.8);
        if (d < -pw) {
          if (ok) { n.early = true; continue; }   // la mano ya está ahí: se puntúa al llegar el pulso
          if (n.early) ok = !(state.input === "camera" && !p.active);   // tocó antes y se fue: «bien»
        }
        if (ok) {
          const perfect = Math.abs(d) < perfWin * (n.k === "L" || n.k === "R" ? 1 : 1.8);
          n.res = "hit"; P.streak++; P.best = Math.max(P.best, P.streak); P.mult = 1 + Math.min(3, Math.floor(P.streak / 8));
          P.hits++; if (perfect) P.perfect++;
          const pts = (perfect ? 100 : 50) * P.mult * (P.feverT > 0 ? 2 : 1), tg = noteTarget(p.id, n);
          if (state.mode === "playing") addScore(p, pts);
          popup(tg.x, tg.y - 34, `${perfect ? "¡PERFECTO! " : ""}+${pts}`, perfect ? "#fde047" : p.color, perfect ? 20 : 16);
          P.hit = 0.25; P.hitCol = n.k === "L" ? "#e879f9" : n.k === "R" ? "#60a5fa" : p.color;
          if (P.fx.length < 12) P.fx.push({ x: tg.x, y: tg.y, life: perfect ? 0.5 : 0.35, max: perfect ? 0.5 : 0.35, c: P.hitCol, star: perfect });
          burst(tg.x, tg.y, n.k === "L" ? "#e879f9" : n.k === "R" ? "#60a5fa" : p.color, 18, 320);
          synth(RHY_PROG[Math.floor(n.t / (RHY_BEAT * 4)) % 4].notes[P.streak % 3] * 2, 0.15, "triangle", 0.12, 0);
          if (P.feverT <= 0) {
            P.fever = Math.min(1, P.fever + 0.05);
            if (P.fever >= 1) { P.fever = 0; P.feverT = 8; popup(homeX(p.id), 170, "¡MODO NEÓN! ×2", "#f0abfc", 26); sfx.win(); }
          }
        } else if (d > win) {
          n.res = "miss"; P.streak = 0; P.mult = 1; P.misses++; P.fever = Math.max(0, P.fever - 0.1); P.flash = 0.25;
        }
      }
    }
  },
  draw() {
    const S = state.rhy, songT = S.start < 0 ? 0 : S.songT;
    const pulse = Math.exp(-((songT % RHY_BEAT) / 0.12));
    ctx.fillStyle = "rgba(12,0,30,0.4)"; ctx.fillRect(0, 0, W, H);
    vgrad(0, 70, W, H - 70, "rgba(90,20,140,0)", `rgba(110,30,160,${(Math.round((0.28 + pulse * 0.12) * 50) / 50).toFixed(2)})`);   // fondo con profundidad que late al compás
    if (!state.lowFx) { ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.05 + pulse * 0.12; ctx.fillStyle = "#a855f7"; ctx.beginPath(); ctx.ellipse(W / 2, 112, 300 + pulse * 40, 70, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    for (const p of plist()) {
      const id = p.id, P = S.pl[id], cx = homeX(id), vp = { x: cx, y: 115 }, fever = P.feverT > 0, col = fever ? "#f0abfc" : p.color;
      ctx.save();   // carril neón con rejilla que avanza al compás
      glow(col, 8 + pulse * 14); ctx.strokeStyle = col; ctx.globalAlpha = 0.45 + pulse * 0.4; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(vp.x - 6, vp.y); ctx.lineTo(cx - 225, H); ctx.moveTo(vp.x + 6, vp.y); ctx.lineTo(cx + 225, H); ctx.stroke();
      ctx.lineWidth = 1.5; ctx.globalAlpha = 0.3;
      for (let i = 0; i < 6; i++) {
        const e = (songT / RHY_BEAT + i / 6) % 1, k = e * e, y = vp.y + (H - vp.y) * k, hw = 6 + 219 * k;
        ctx.beginPath(); ctx.moveTo(cx - hw, y); ctx.lineTo(cx + hw, y); ctx.stroke();
      }
      ctx.restore();
      // relleno del carril + «pads» donde se golpea (se iluminan al compás y al acertar)
      ctx.save(); ctx.globalAlpha = 0.07 + pulse * 0.05 + P.hit * 0.25; ctx.fillStyle = P.hit > 0 ? P.hitCol : col;
      ctx.beginPath(); ctx.moveTo(vp.x - 6, vp.y); ctx.lineTo(vp.x + 6, vp.y); ctx.lineTo(cx + 225, H); ctx.lineTo(cx - 225, H); ctx.closePath(); ctx.fill(); ctx.restore();
      for (const k of ["L", "R"]) for (const h of [0, 1, 2]) {
        const tg = noteTarget(id, { k, h }); ctx.strokeStyle = k === "L" ? "#e879f9" : "#60a5fa"; ctx.globalAlpha = 0.1 + pulse * 0.1; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(tg.x, tg.y, 26, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const f of P.fx) {   // destello del golpe
        const k = 1 - f.life / f.max;
        ctx.globalAlpha = (1 - k) * 0.85; ctx.strokeStyle = f.c; ctx.lineWidth = 4 * (1 - k) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, 24 + k * 46, 0, Math.PI * 2); ctx.stroke();
        if (f.star) sparkle(f.x, f.y, 34 + k * 22, "#fff7b0", 1 - k);
      }
      ctx.globalAlpha = 1;
      if (P.flash > 0) { ctx.fillStyle = `rgba(248,113,113,${P.flash})`; ctx.fillRect(id ? W / 2 : 0, 70, W / 2, H - 70); }
      // Notas: de la más lejana a la más cercana
      const vis = P.notes.filter((n) => !n.res && n.t - songT < RHY.APPROACH && songT - n.t < 0.3);
      for (let i = vis.length - 1; i >= 0; i--) {
        const n = vis[i], tg = noteTarget(id, n), e0 = clamp(1 - (n.t - songT) / RHY.APPROACH, 0, 1.2), e = e0 * e0;
        const x = vp.x + (tg.x - vp.x) * e, y = vp.y + (tg.y - vp.y) * e, s = 0.15 + 0.85 * e;
        if (n.k === "L" || n.k === "R") {
          const left = n.t - songT;
          if (left < 0.6 && left > -0.1) {   // anillo que se cierra justo en el momento del golpe
            ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(tg.x, tg.y, 30 + Math.max(0, left / 0.6) * 50, 0, Math.PI * 2); ctx.stroke();
          }
          const c = n.k === "L" ? "#e879f9" : "#60a5fa", sz = 56 * s;
          if (e > 0.2) { ctx.globalAlpha = 0.25 * e; ctx.strokeStyle = c; ctx.lineWidth = 8 * s; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x + (vp.x - x) * 0.18, y + (vp.y - y) * 0.18); ctx.lineTo(x, y); ctx.stroke(); ctx.globalAlpha = 1; }   // estela hacia el horizonte
          ctx.save(); glow(c, 16 * s); panel(x - sz / 2, y - sz / 2, sz, sz, 10 * s, shade(c, 0.4), shade(c, -0.35), "rgba(255,255,255,0.55)"); ctx.restore();
          ctx.fillStyle = "rgba(255,255,255,0.28)"; rrect(x - sz / 2 + 4 * s, y - sz / 2 + 3 * s, sz - 8 * s, sz * 0.32, 6 * s); ctx.fill();   // brillo superior
          txt(n.k === "L" ? "◀" : "▶", x, y + 8 * s, 24 * s, "#fff", "center", 900);
        } else if (n.k === "duck") {
          const hw = 130 * s;
          ctx.save(); glow("#f97316", 14); panel(x - hw, y - 8 * s, hw * 2, 16 * s, 4 * s, "#fdba74", "#c2410c", "rgba(255,255,255,0.4)"); ctx.restore();
          txt("⬇ ¡AGÁCHATE!", x, y - 14 * s, Math.max(9, 18 * s), "#fdba74", "center", 900);
        } else {
          const sz = 70 * s;
          ctx.save(); glow("#22c55e", 16 * s); panel(x - sz / 2, y - sz / 2, sz, sz, 12 * s, "#86efac", "#15803d", "rgba(255,255,255,0.5)"); ctx.restore();
          txt("⬆", x, y + 10 * s, 34 * s, "#fff", "center", 900);
          txt("¡ARRIBA!", x, y + sz / 2 + 16 * s, Math.max(9, 15 * s), "#86efac", "center", 900);
        }
      }
      // Marcador del jugador: racha, multiplicador y barra neón
      const hx = id ? W - 70 : 70, mult = P.mult * (fever ? 2 : 1);
      txt("RACHA", hx, H - 128, 11, col, "center", 800);
      txt(String(P.streak), hx, H - 98, 30, "#fff", "center", 900);
      ctx.fillStyle = "rgba(10,6,30,0.55)"; ctx.beginPath(); ctx.arc(hx, H - 50, 26, 0, Math.PI * 2); ctx.fill();
      ctx.save(); glow(col, 6 + P.hit * 40); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(hx, H - 50, 26 + P.hit * 12, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      txt(`x${mult}`, hx, H - 42, 20, "#fff", "center", 900);
      const bx = id ? W - 14 : 8, by = 140, bh = 260, fv = fever ? P.feverT / 8 : P.fever;
      ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(bx, by, 6, bh);
      ctx.fillStyle = col; ctx.fillRect(bx, by + bh * (1 - fv), 6, bh * fv);
      if (fv > 0.02) sparkle(bx + 3, by + bh * (1 - fv), 7 + pulse * 4, "#fff", 0.8);
      if (fever) txt("¡MODO NEÓN ×2!", cx, 140, 16, "#f0abfc", "center", 900);
    }
    if (songT < 4.2) txt(songT < 2.2 ? "🎵 ¡Prepárate!" : "¡Que empiece el ritmo!", W / 2, 150, 22, "#fff", "center", 900);
  },
  stat: (p) => { const P = state.rhy.pl[p.id]; return `${P.perfect} perfectos · racha máx. ${P.best} · ${P.misses} fallos`; },
};
