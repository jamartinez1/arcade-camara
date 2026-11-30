// Ayudas de dibujo compartidas por los juegos (texto, rectángulos redondeados, brillo…).
import { H, W } from "../config.js";
import { ctx } from "../core/dom.js";
import { state } from "../core/state.js";

// Brillo (shadowBlur es caro): sólo si el rendimiento lo permite
export function glow(color, blur) { if (state.lowFx) return; ctx.shadowColor = color; ctx.shadowBlur = blur; }

export function rrect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
         ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
}

export function txt(s, x, y, size = 14, color = "#fff", align = "center", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(s, x, y);
}
export function drawResult(s, good = true) {
  if (!s) return;
  ctx.fillStyle = "rgba(10,14,32,0.85)"; rrect(W / 2 - 190, H / 2 - 40, 380, 64, 14); ctx.fill();
  txt(s, W / 2, H / 2 + 2, 26, good ? "#fde047" : "#f87171", "center", 900);
}
export function drawStick(x, y, color, { armL = 0.3, armR = 0.3, legs = 0, s = 1 } = {}) {   // figura sencilla (y = pies)
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 6 * s; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(x, y - 92 * s, 13 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - 78 * s); ctx.lineTo(x, y - 36 * s);
  ctx.moveTo(x, y - 36 * s); ctx.lineTo(x - 14 * s - legs * 6, y); ctx.moveTo(x, y - 36 * s); ctx.lineTo(x + 14 * s + legs * 6, y);
  // brazos: 0 = abajo, 1 = arriba (en vertical)
  ctx.moveTo(x, y - 70 * s); ctx.lineTo(x - 24 * s, y - 70 * s - (armL * 2 - 1) * 30 * s);
  ctx.moveTo(x, y - 70 * s); ctx.lineTo(x + 24 * s, y - 70 * s - (armR * 2 - 1) * 30 * s);
  ctx.stroke();
}

// -----------------------------------------------------------------------------
// Ayudas de «acabado» gráfico (sombras, esferas con brillo, degradados, color).
// Sólo usan ctx: se pueden llamar desde cualquier juego dentro de draw().
// -----------------------------------------------------------------------------
// Aclara (amt>0) u oscurece (amt<0) un color "#rrggbb" mezclándolo con blanco/negro (amt de -1 a 1).
export function shade(hex, amt) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const t = amt < 0 ? 0 : 255, k = Math.abs(amt), c = (i) => Math.round(parseInt(m[i], 16) + (t - parseInt(m[i], 16)) * k);
  return `rgb(${c(1)},${c(2)},${c(3)})`;
}
// Rectángulo con degradado vertical.
const gradCache = new Map();
export function vgrad(x, y, w, h, c0, c1) {
  const key = `${y}|${h}|${c0}|${c1}`;
  let g = gradCache.get(key);
  if (!g) { if (gradCache.size > 200) gradCache.clear(); g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c0); g.addColorStop(1, c1); gradCache.set(key, g); }
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
// Sombra elíptica suave en el suelo (bajo un objeto que flota o rueda).
export function groundShadow(x, y, rx, ry = rx * 0.3, alpha = 0.28) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
// Esfera con volumen: degradado radial + brillo especular (pelotas, globos, burbujas, bolas…).
export function orb(x, y, r, color, { shine = 0.55, rim = true } = {}) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, shade(color, 0.55)); g.addColorStop(0.55, color); g.addColorStop(1, shade(color, -0.45));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (rim) { ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5; ctx.stroke(); }
  if (shine > 0) {
    ctx.fillStyle = `rgba(255,255,255,${shine})`;
    ctx.beginPath(); ctx.ellipse(x - r * 0.33, y - r * 0.42, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
  }
}
// Panel redondeado con degradado y borde (tarjetas, carteles, tableros).
export function panel(x, y, w, h, r, c0, c1, stroke) {
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g; rrect(x, y, w, h, r); ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
// Destello de estrella/cruz (impactos, aciertos).
export function sparkle(x, y, r, color = "#fff", alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, rr = i % 2 ? r * 0.28 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
