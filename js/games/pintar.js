import { H, RS, W } from "../config.js";
import { distPointSeg } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid } from "../core/settings.js";
import { addScore, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 23. JUEGO 18 · PINTAR EN EL AIRE (cooperativo: colorear juntos el dibujo)
// =============================================================================
const paintCv = document.createElement("canvas");
paintCv.width = Math.ceil(W * RS); paintCv.height = Math.ceil(H * RS);
const paintCtx = paintCv.getContext("2d"); paintCtx.scale(RS, RS);
const maskCtx = document.createElement("canvas").getContext("2d");   // sólo para isPointInPath (sin transformación)
const PICTURES = [
  { name: "Corazón", path() { const p = new Path2D(), x = W / 2, y = 190, s = 150;
      p.moveTo(x, y + s * 0.3); p.bezierCurveTo(x, y - s * 0.4, x - s * 1.3, y - s * 0.4, x - s * 1.3, y + s * 0.35);
      p.bezierCurveTo(x - s * 1.3, y + s * 0.95, x - s * 0.3, y + s * 1.2, x, y + s * 1.6);
      p.bezierCurveTo(x + s * 0.3, y + s * 1.2, x + s * 1.3, y + s * 0.95, x + s * 1.3, y + s * 0.35);
      p.bezierCurveTo(x + s * 1.3, y - s * 0.4, x, y - s * 0.4, x, y + s * 0.3); p.closePath(); return p; } },
  { name: "Estrella", path() { const p = new Path2D(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 80 : 190; p.lineTo(W / 2 + Math.cos(a) * r, 320 + Math.sin(a) * r); } p.closePath(); return p; } },
  { name: "Pez", path() { const p = new Path2D(); p.ellipse(W / 2 - 40, 320, 170, 100, 0, 0, Math.PI * 2); p.moveTo(W / 2 + 110, 320); p.lineTo(W / 2 + 250, 215); p.lineTo(W / 2 + 250, 425); p.closePath(); return p; } },
  { name: "Casa", path() { const p = new Path2D(); p.rect(W / 2 - 150, 290, 300, 200); p.moveTo(W / 2 - 185, 292); p.lineTo(W / 2, 150); p.lineTo(W / 2 + 185, 292); p.closePath(); return p; } },
  { name: "Sol", path() { const p = new Path2D(); p.arc(W / 2, 320, 160, 0, Math.PI * 2); return p; } },
];
function paintNext() {
  const S = state.paint;
  S.pic = (S.pic + 1) % PICTURES.length; S.path = PICTURES[S.pic].path(); S.cells = []; S.filled = 0; S.doneT = 0;
  for (let x = 40; x < W - 40; x += 18) for (let y = 120; y < H - 20; y += 18) if (maskCtx.isPointInPath(S.path, x, y)) S.cells.push({ x, y, o: -1 });
  paintCtx.clearRect(0, 0, W, H);
}
export const PaintGame = {
  name: "Pintar en el aire", emoji: "🎨", hands: "circle",
  desc: "Cooperativo y creativo: vuestras manos son pinceles. Coloread juntos el dibujo; al completarlo, +10 para los dos y sale otro.",
  tip: "Pintad juntos el dibujo con las manos",
  reset() { state.paint = { pic: -1, cells: [], filled: 0, doneT: 0, path: null, prev: [[null, null], [null, null]] }; paintNext(); },
  update(dt, now, spawning) {
    const S = state.paint;
    if (S.doneT > 0) { S.doneT -= dt; if (S.doneT <= 0) paintNext(); return; }
    for (const p of plist()) p.hands.forEach((h, k) => {
      const pv = S.prev[p.id];
      if (!h.visible) {   // parpadeo: se conserva el último punto 0,2 s para no dejar huecos en el trazo
        if (pv[k] && (pv[k].lost = (pv[k].lost || 0) + dt) > 0.2) pv[k] = null;
        return;
      }
      let a = pv[k] || { x: h.x, y: h.y };
      if (Math.hypot(h.x - a.x, h.y - a.y) > 320) a = { x: h.x, y: h.y };   // salto de identidad/tracking: no pintar una raya enorme
      const brush = 16 * (isKid(p.id) ? 1.5 : 1);
      paintCtx.strokeStyle = p.color; paintCtx.lineCap = "round";
      paintCtx.globalAlpha = 0.35; paintCtx.lineWidth = brush * 2.5; paintCtx.beginPath(); paintCtx.moveTo(a.x, a.y); paintCtx.lineTo(h.x + 0.01, h.y); paintCtx.stroke();   // borde suave
      paintCtx.globalAlpha = 0.85; paintCtx.lineWidth = brush * 2; paintCtx.beginPath(); paintCtx.moveTo(a.x, a.y); paintCtx.lineTo(h.x + 0.01, h.y); paintCtx.stroke(); paintCtx.globalAlpha = 1;
      const x0 = Math.min(a.x, h.x) - brush, x1 = Math.max(a.x, h.x) + brush;
      for (const c of S.cells) {
        if (c.o >= 0 || c.x < x0 || c.x > x1 || distPointSeg(c.x, c.y, a.x, a.y, h.x, h.y) > brush) continue;
        c.o = p.id; S.filled++;
        if (state.mode === "playing") { addScore(p, 1); inc(p, "cells"); }
      }
      pv[k] = { x: h.x, y: h.y, lost: 0 };
      (S.fx ||= []).push({ x: h.x, y: h.y, c: p.color, t: 0 }); if (S.fx.length > 40) S.fx.shift();
    });
    if (S.fx) { for (const f of S.fx) f.t += dt; S.fx = S.fx.filter((f) => f.t < 0.4); }
    if (S.cells.length && S.filled / S.cells.length >= 0.9) {
      for (const p of plist()) if (state.mode === "playing") addScore(p, 10);
      popup(W / 2, 200, `¡${PICTURES[S.pic].name} completado! +10 a los dos`, "#fde047", 24);
      burst(W / 2, 320, "#fde047", 50, 450); sfx.win(); S.doneT = 2;
    }
  },
  draw(now) {
    const S = state.paint, done = S.doneT > 0;
    ctx.save(); ctx.fillStyle = "rgba(255,255,255,0.35)";   // silueta con sombra interior sutil
    ctx.globalAlpha = 0.12; ctx.fill(S.path); ctx.globalAlpha = 0.35;
    for (const c of S.cells) if (c.o < 0) ctx.fillRect(c.x - 1.5, c.y - 1.5, 3, 3);
    ctx.restore();
    ctx.drawImage(paintCv, 0, 0, W, H);
    for (const f of S.fx || []) { const u = f.t / 0.4; sparkle(f.x + Math.sin(f.t * 30) * 10, f.y - u * 24, 6 * (1 - u), f.c, 1 - u); }
    glow(done ? "#fde047" : "#fff", done ? 22 : 8);
    ctx.strokeStyle = done ? "#fde047" : "rgba(255,255,255,0.9)"; ctx.lineWidth = 4; ctx.setLineDash(done ? [] : [10, 8]); ctx.lineDashOffset = -now * 12; ctx.stroke(S.path); ctx.setLineDash([]); ctx.shadowBlur = 0;
    const pct = S.cells.length ? Math.min(100, Math.round((S.filled / S.cells.length) * 100)) : 0, k = Math.min(1, pct / 90);
    panel(W / 2 - 110, 74, 220, 34, 12, "rgba(30,41,90,0.75)", "rgba(10,14,32,0.75)", "rgba(255,255,255,0.2)");
    txt(`${PICTURES[S.pic].name} · ${pct}%`, W / 2, 96, 17, "#fff", "center", 800);
    ctx.fillStyle = "rgba(255,255,255,0.2)"; rrect(W / 2 - 90, 102, 180, 4, 2); ctx.fill();
    ctx.fillStyle = k >= 1 ? "#4ade80" : "#fde047"; rrect(W / 2 - 90, 102, Math.max(4, 180 * k), 4, 2); ctx.fill();
  },
  stat: (p) => `${G(p, "cells")} trozos pintados`,
};
