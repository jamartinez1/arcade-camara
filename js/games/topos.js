import { hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, isKid, penaltyTxt } from "../core/settings.js";
import { addScore, plist, prog, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, orb, panel, shade, sparkle, txt } from "../render/draw.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 30. JUEGO 24 · TOPOS 🐹 (golpea rápido los que asoman)
// =============================================================================
const MOLE_UV = [[0.2, 0.45], [0.5, 0.45], [0.8, 0.45], [0.2, 0.85], [0.5, 0.85], [0.8, 0.85]];
function moleHoles(id) {
  const b = reachOf(id);
  return MOLE_UV.map(([u, v]) => ({ x: b.x0 + (b.x1 - b.x0) * u, y: b.y0 + (b.y1 - b.y0) * v }));
}
// Seguimiento de mano: tolera parpadeos de `visible` y guarda un pico de velocidad que decae suave.
function track(map, h, dt, now) {
  let m = map.get(h);
  if (!m) { m = { seen: -9, pk: 0, vis: false }; map.set(h, m); }
  const decay = Math.exp(-dt * 7);
  if (h.visible) {
    m.seen = now;
    const seg = dt > 0 ? Math.min(4000, hyp(h.x - h.px, h.y - h.py) / dt) : 0;
    m.pk = Math.max(hyp(h.vx, h.vy), seg, m.pk * decay);
  } else m.pk *= decay;
  m.vis = now - m.seen < 0.18;
  return m;
}
function segDist(ax, ay, bx, by, cx, cy) {   // distancia de un punto al segmento recorrido por la mano
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return hyp(cx - (ax + dx * t), cy - (ay + dy * t));
}
function drawMole(c, h, now) {
  const kind = h.kind, up = h.up, hitK = h.hit ? 1 : 0;
  const col = kind === "gold" ? "#fde047" : kind === "bomb" ? "#b91c1c" : "#92400e";
  // squash al asomar (se estira) y aplastado al recibir el golpe
  const sy = h.hit ? 0.7 + up * 0.3 : 1 + Math.sin(Math.min(1, h.t / 0.2) * Math.PI) * 0.1;
  const sx = h.hit ? 1.25 - up * 0.25 : 1 / sy;
  const wob = h.hit ? Math.sin(now * 40) * 2 : 0;
  ctx.save(); ctx.beginPath(); ctx.rect(c.x - 56, c.y - 100, 112, 100); ctx.clip();
  const y = c.y + 10 - 60 * up;
  ctx.translate(c.x + wob, c.y + 10); ctx.scale(sx, sy); ctx.translate(-c.x, -(c.y + 10));
  if (kind === "gold") glow("#fde047", 18);
  panel(c.x - 24, y, 48, 70, 22, shade(col, 0.3), shade(col, -0.35));
  ctx.shadowBlur = 0;
  for (const s of [-1, 1]) {   // orejitas
    ctx.fillStyle = shade(col, -0.1); ctx.beginPath(); ctx.arc(c.x + s * 17, y + 3, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f9a8d4"; ctx.beginPath(); ctx.arc(c.x + s * 17, y + 3, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.beginPath(); ctx.ellipse(c.x - 11, y + 12, 5, 11, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fde68a"; ctx.beginPath(); ctx.ellipse(c.x, y + 32, 14, 10, 0, 0, Math.PI * 2); ctx.fill();   // hocico
  if (hitK) {   // ojos en X mareados
    ctx.strokeStyle = "#1f2937"; ctx.lineWidth = 2.2;
    for (const s of [-9, 9]) { ctx.beginPath(); ctx.moveTo(c.x + s - 3, y + 15); ctx.lineTo(c.x + s + 3, y + 21); ctx.moveTo(c.x + s + 3, y + 15); ctx.lineTo(c.x + s - 3, y + 21); ctx.stroke(); }
  } else {
    ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.arc(c.x - 9, y + 18, 3.4, 0, Math.PI * 2); ctx.arc(c.x + 9, y + 18, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(c.x - 10, y + 17, 1.2, 0, Math.PI * 2); ctx.arc(c.x + 8, y + 17, 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#f472b6"; ctx.beginPath(); ctx.arc(c.x, y + 27, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillRect(c.x - 3.5, y + 36, 3, 5); ctx.fillRect(c.x + 0.5, y + 36, 3, 5);   // dientes
  if (kind === "bomb") {   // casco rojo
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(c.x, y + 4, 23, Math.PI, 0); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.beginPath(); ctx.ellipse(c.x - 9, y - 8, 7, 3.5, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7f1d1d"; ctx.fillRect(c.x - 25, y + 3, 50, 4);
    txt("✕", c.x, y + 0, 14, "#fff", "center", 900);
  }
  ctx.restore();
  if (kind === "gold" && !h.hit) { const a = now * 4; sparkle(c.x + Math.cos(a) * 26, c.y - 40 + Math.sin(a) * 14, 6, "#fff", 0.9); }
}
export const MoleGame = {
  name: "Topos", emoji: "🐹", hands: "circle",
  desc: "Los topos asoman por los agujeros de tu zona: ¡golpéalos rápido con la mano! Dorado 5, con casco rojo −2. Cuanto antes, más puntos.",
  tip: "Golpea los topos en cuanto asomen · evita el del casco",
  reset() { state.moles = { fx: [], hm: new WeakMap(), pl: [0, 1].map(() => ({ holes: MOLE_UV.map(() => ({ kind: null, t: 0, life: 1, hit: false, up: 0 })), timer: rand(0.4, 0.9) })) }; },
  update(dt, now, spawning) {
    const pg = prog(), M = state.moles;
    for (const p of plist()) {
      const P = M.pl[p.id], kid = isKid(p.id);
      // Los agujeros se quedan quietos; sólo se recolocan con el tablero vacío y el jugador a la vista
      if (!P.pos || (p.active && P.holes.every((h) => !h.kind))) P.pos = moleHoles(p.id);
      const pos = P.pos;
      P.timer -= dt;
      if (spawning && P.timer <= 0) {
        const free = P.holes.map((h, i) => (h.kind ? -1 : i)).filter((i) => i >= 0);
        if (free.length) {
          const h = P.holes[free[Math.floor(Math.random() * free.length)]], r = Math.random();
          h.kind = r < 0.1 ? "gold" : r < 0.22 ? "bomb" : "mole"; h.t = 0; h.hit = false; h.up = 0;
          h.life = (h.kind === "gold" ? 0.9 : 1.5 - pg * 0.6) * (kid ? 1.6 : 1);
        }
        P.timer = rand(0.5, 1.0) * (1 - pg * 0.4);
      }
      P.holes.forEach((h) => {
        if (!h.kind) return;
        h.t += dt;
        h.up = h.hit ? Math.max(0, h.up - dt * 6) : h.t < 0.2 ? h.t / 0.2 : h.t < h.life ? 1 : Math.max(0, 1 - (h.t - h.life) / 0.2);
        if (h.up <= 0 && (h.hit || h.t > h.life)) h.kind = null;
      });
      for (const hd of p.hands) {
        const m = track(M.hm, hd, dt, now);
        if (!m.vis || m.pk < (kid ? 90 : 220)) continue;
        P.holes.forEach((h, i) => {
          if (!h.kind || h.hit || h.up < 0.5) return;
          const c = pos[i];
          // el golpe vale si la mano pasó por la cabeza del topo en este frame (segmento), no sólo si acaba encima
          if (segDist(hd.px, hd.py, hd.x, hd.y, c.x, c.y - 22) > 34 * (kid ? 1.3 : 1) + handR(p) * 0.5) return;
          h.hit = true;
          M.fx.push({ x: c.x, y: c.y - 30, t: 0, bad: h.kind === "bomb", gold: h.kind === "gold" });
          if (h.kind === "bomb") {
            if (state.mode === "playing") { addScore(p, -2); inc(p, "bombs"); }
            popup(c.x, c.y - 50, `¡Casco!${penaltyTxt(p, 2)}`, "#f87171", 18); burst(c.x, c.y - 20, "#ef4444", 14, 260); sfx.wrong(); return;
          }
          const quick = h.t < 0.6, pts = (h.kind === "gold" ? 5 : 1) + (quick ? 1 : 0);
          if (state.mode === "playing") { addScore(p, pts); inc(p, "moles"); }
          popup(c.x, c.y - 50, `+${pts}${quick ? " ¡rápido!" : ""}`, h.kind === "gold" ? "#fde047" : p.color, 16 + pts * 2);
          burst(c.x, c.y - 20, h.kind === "gold" ? "#fde047" : "#a16207", 12, 240); sfx.smash();
          state.shake = Math.max(state.shake, 0.06);
        });
      }
    }
    for (const f of M.fx) f.t += dt;
    M.fx = M.fx.filter((f) => f.t < 0.4);
  },
  draw(now) {
    for (const p of plist()) {
      const P = state.moles.pl[p.id], pos = P.pos || moleHoles(p.id);
      P.holes.forEach((h, i) => {
        const c = pos[i];
        // montículo de tierra con degradado + agujero oscuro
        const g = ctx.createRadialGradient(c.x, c.y - 4, 8, c.x, c.y, 50);
        g.addColorStop(0, "rgba(120,72,30,0.55)"); g.addColorStop(1, "rgba(60,32,12,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(c.x, c.y + 2, 54, 20, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#1c1917"; ctx.beginPath(); ctx.ellipse(c.x, c.y, 38, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.ellipse(c.x, c.y + 2, 31, 9, 0, 0, Math.PI * 2); ctx.fill();
        if (h.kind && h.up > 0) drawMole(c, h, now);
        // borde delantero (tapa los pies del topo)
        ctx.strokeStyle = "rgba(146,92,40,0.9)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(c.x, c.y + 3, 37, 11, 0, 0.05, Math.PI - 0.05); ctx.stroke();
        ctx.strokeStyle = "rgba(255,220,160,0.25)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(c.x, c.y + 1, 38, 13, 0, Math.PI + 0.3, Math.PI * 2 - 0.3); ctx.stroke();
      });
    }
    for (const f of state.moles.fx) {   // impacto: estrellitas girando y onda
      const k = f.t / 0.4, col = f.bad ? "#fca5a5" : f.gold ? "#fde047" : "#fff7ed";
      ctx.strokeStyle = col; ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(f.x, f.y + 22, 20 + k * 46, 7 + k * 14, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      for (let j = 0; j < 3; j++) { const a = k * 5 + j * 2.09; sparkle(f.x + Math.cos(a) * 26, f.y - 18 + Math.sin(a) * 9, 7 * (1 - k * 0.4), col, 1 - k); }
    }
  },
  stat: (p) => `${G(p, "moles")} topos · ${G(p, "bombs")} cascos`,
};
