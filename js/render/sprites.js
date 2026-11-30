// Sprites pre-renderizados (se dibujan una vez en un canvas aparte).
import { RS } from "../config.js";
import { ctx } from "../core/dom.js";

// =============================================================================
// 8. SPRITES PRE-RENDERIZADOS (rendimiento: se dibujan una vez)
// =============================================================================
// Objeto redondo: "pat" (patrón que gira) + "shade" (brillo/sombra fijo)
export function makeRoundSprite(r0, paint) {
  const size = Math.ceil((r0 * 2 + 4) * RS), c = size / 2, r = r0 * RS;
  const mk = () => { const cv = document.createElement("canvas"); cv.width = cv.height = size; return [cv, cv.getContext("2d")]; };
  const [pat, g] = mk();
  g.save(); g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.clip();
  paint(g, c, r, size);
  g.restore();
  const [shade, s] = mk();
  const gr = s.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.05, c - r * 0.2, c - r * 0.2, r * 1.1);
  gr.addColorStop(0, "rgba(255,255,255,.7)"); gr.addColorStop(0.35, "rgba(255,255,255,0)");
  gr.addColorStop(0.75, "rgba(0,0,0,0.05)"); gr.addColorStop(1, "rgba(0,0,0,0.5)");
  s.fillStyle = gr; s.beginPath(); s.arc(c, c, r, 0, Math.PI * 2); s.fill();
  return { pat, shade, size: size / RS };
}
export function drawRound(sp, x, y, angle, scale = 1) {
  const s = sp.size * scale;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.drawImage(sp.pat, -s / 2, -s / 2, s, s); ctx.restore();
  ctx.drawImage(sp.shade, x - s / 2, y - s / 2, s, s);
}
export function star(g, cx, cy, r1, r2) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r2 : r1; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  g.closePath();
}
