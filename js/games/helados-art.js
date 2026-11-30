// Heladería Express · dibujo: sabores, toppings, cucurucho, clientes y el mostrador (sprites pre-renderizados).
// Sólo importa módulos fuera del ciclo (config, core, render/draw): los sprites se crean al importar.
import { H, RS, W } from "../config.js";
import { ctx } from "../core/dom.js";
import { shade } from "../render/draw.js";

// =============================================================================
// DATOS: sabores (0–5) y toppings (10–13). Un pedido es una lista de números de abajo arriba.
// =============================================================================
export const FLAVORS = [
  { k: "fresa",     name: "FRESA",     c: "#f9a8d4", l: "#fde2ef", d: "#db2777", ink: "#9d174d" },
  { k: "chocolate", name: "CHOCOLATE", c: "#8b5a3c", l: "#b07a56", d: "#4a2c1a", ink: "#3b1f10" },
  { k: "vainilla",  name: "VAINILLA",  c: "#fdf0c4", l: "#fffbea", d: "#e8c766", ink: "#a16207" },
  { k: "menta",     name: "MENTA",     c: "#86efc4", l: "#d1fae5", d: "#10b981", ink: "#065f46" },
  { k: "mango",     name: "MANGO",     c: "#fdba3c", l: "#fde68a", d: "#f97316", ink: "#9a3412" },
  { k: "mora",      name: "MORA",      c: "#a78bfa", l: "#ddd6fe", d: "#6d28d9", ink: "#4c1d95" },
];
export const TOPS = [
  { k: "chispas", name: "CHISPAS", c: "#f472b6" },
  { k: "sirope",  name: "SIROPE",  c: "#5b3420" },
  { k: "cereza",  name: "CEREZA",  c: "#e11d48" },
  { k: "galleta", name: "GALLETA", c: "#d9a35b" },
];
export const isTop = (v) => v >= 10;
export const itemName = (v) => (isTop(v) ? TOPS[v - 10].name : FLAVORS[v].name);

// Generador pseudoaleatorio con semilla (texturas iguales en cada carga)
function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
// Canvas lógico w×h (escalado por RS) con origen en (ox, oy)
function mk(w, h, ox, oy, paint) {
  const cv = document.createElement("canvas"); cv.width = Math.ceil(w * RS); cv.height = Math.ceil(h * RS);
  const g = cv.getContext("2d"); g.scale(RS, RS); g.translate(ox, oy); paint(g);
  return { cv, w, h, ox, oy };
}
// Dibuja un sprite con su origen en (x, y)
export function spr(s, x, y, k = 1, a = 0) {
  if (!a) { ctx.drawImage(s.cv, x - s.ox * k, y - s.oy * k, s.w * k, s.h * k); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.drawImage(s.cv, -s.ox * k, -s.oy * k, s.w * k, s.h * k); ctx.restore();
}
const sprG = (g, s, x, y, k) => g.drawImage(s.cv, x - s.ox * k, y - s.oy * k, s.w * k, s.h * k);   // sprite dentro de otro canvas
function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }

// =============================================================================
// BOLA DE HELADO (r = 34): cúpula + borde ondulado + gotas, con textura propia de cada sabor
// =============================================================================
export const SCOOP_R = 34;
function scoopPath(g, r, rnd) {
  g.beginPath();
  g.moveTo(-r, r * 0.22);
  g.bezierCurveTo(-r * 1.08, -r * 0.72, -r * 0.52, -r * 1.04, 0, -r * 1.0);
  g.bezierCurveTo(r * 0.52, -r * 1.04, r * 1.08, -r * 0.72, r, r * 0.22);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const xa = r - (i * 2 * r) / n, xb = r - ((i + 1) * 2 * r) / n;
    g.quadraticCurveTo((xa + xb) / 2, r * (0.5 + rnd() * 0.12), xb, r * 0.22);
  }
  g.closePath();
}
function scoopSprite(f, seed) {
  const r = SCOOP_R, rnd = rng(seed);
  return mk(r * 2 + 12, r * 2 + 30, r + 6, r + 6, (g) => {
    const shape = () => scoopPath(g, r, rng(seed));
    // gotas (por detrás del borde)
    g.fillStyle = f.c;
    for (const [dx, len] of [[-r * 0.45, 10 + rnd() * 8], [r * 0.3, 14 + rnd() * 9]]) {
      g.beginPath(); g.moveTo(dx - 5, r * 0.3); g.lineTo(dx - 4, r * 0.3 + len); g.arc(dx, r * 0.3 + len, 4.2, Math.PI, 0, true); g.lineTo(dx + 5, r * 0.3); g.fill();
      g.strokeStyle = f.d; g.globalAlpha = 0.5; g.lineWidth = 1.2; g.stroke(); g.globalAlpha = 1;
    }
    shape(); g.save(); g.clip();
    const gr = g.createRadialGradient(-r * 0.35, -r * 0.5, r * 0.1, 0, 0, r * 1.25);
    gr.addColorStop(0, f.l); gr.addColorStop(0.55, f.c); gr.addColorStop(1, f.d);
    g.fillStyle = gr; g.fillRect(-r - 4, -r - 4, r * 2 + 8, r * 2 + 8);
    // textura del sabor
    if (f.k === "fresa") { for (let i = 0; i < 16; i++) { g.fillStyle = i % 3 ? "#e11d48" : "#fb7185"; g.beginPath(); g.ellipse(rnd() * 2 * r - r, rnd() * 1.4 * r - r, 2.5 + rnd() * 3, 1.6 + rnd() * 2, rnd() * 3, 0, Math.PI * 2); g.fill(); } }
    else if (f.k === "chocolate") { g.strokeStyle = "rgba(60,30,15,0.55)"; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(rnd() * r - r / 2, rnd() * r - r * 0.7, 8 + rnd() * 10, rnd() * 3, rnd() * 3 + 2.2); g.stroke(); } g.fillStyle = "#2a160b"; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(rnd() * 2 * r - r, rnd() * 1.4 * r - r, 1.6 + rnd() * 1.6, 0, Math.PI * 2); g.fill(); } }
    else if (f.k === "vainilla") { g.fillStyle = "rgba(60,40,20,0.7)"; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(rnd() * 2 * r - r, rnd() * 1.4 * r - r, 0.6 + rnd() * 0.8, 0, Math.PI * 2); g.fill(); } }
    else if (f.k === "menta") { g.fillStyle = "#3b2414"; for (let i = 0; i < 12; i++) { g.save(); g.translate(rnd() * 2 * r - r, rnd() * 1.4 * r - r); g.rotate(rnd() * 3); g.fillRect(-3, -1.8, 6 + rnd() * 3, 3.6); g.restore(); } }
    else if (f.k === "mango") { g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 4; g.beginPath(); g.moveTo(-r, -r * 0.1); g.bezierCurveTo(-r * 0.4, -r * 0.7, r * 0.1, r * 0.3, r, -r * 0.4); g.stroke(); g.fillStyle = "#f97316"; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(rnd() * 2 * r - r, rnd() * 1.4 * r - r, 2 + rnd() * 2, 0, Math.PI * 2); g.fill(); } }
    else if (f.k === "mora") { g.strokeStyle = "rgba(76,29,149,0.55)"; g.lineWidth = 3.5; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-r, rnd() * r - r * 0.6); g.bezierCurveTo(-r * 0.3, -r, r * 0.3, r * 0.4, r, rnd() * r - r * 0.6); g.stroke(); } g.fillStyle = "#3b0764"; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(rnd() * 2 * r - r, rnd() * 1.4 * r - r, 2 + rnd() * 1.5, 0, Math.PI * 2); g.fill(); } }
    // sombra bajo el borde y brillo
    g.fillStyle = "rgba(0,0,0,0.13)"; g.fillRect(-r - 4, r * 0.18, r * 2 + 8, r);
    const bl = g.createRadialGradient(r * 0.5, r * 0.3, 1, r * 0.5, r * 0.3, r * 0.7); bl.addColorStop(0, "rgba(255,255,255,0.22)"); bl.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = bl; g.fillRect(-r, -r, r * 2, r * 2);   // luz de rebote
    g.restore();
    g.fillStyle = "rgba(255,255,255,0.55)"; g.beginPath(); g.ellipse(-r * 0.38, -r * 0.55, r * 0.26, r * 0.14, -0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.8)"; g.beginPath(); g.arc(-r * 0.12, -r * 0.78, 2.4, 0, Math.PI * 2); g.fill();
    shape(); g.strokeStyle = f.ink; g.globalAlpha = 0.55; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1;
  });
}
export const SCOOPS = FLAVORS.map((f, i) => scoopSprite(f, 11 + i * 7));

// =============================================================================
// CUCURUCHO de barquillo (origen = centro del borde de arriba)
// =============================================================================
const CONE = mk(76, 96, 38, 8, (g) => {
  const tri = () => { g.beginPath(); g.moveTo(-31, 2); g.lineTo(31, 2); g.lineTo(3, 82); g.quadraticCurveTo(0, 87, -3, 82); g.closePath(); };
  tri(); const gr = g.createLinearGradient(-31, 0, 31, 0);
  gr.addColorStop(0, "#c9822f"); gr.addColorStop(0.35, "#f2b765"); gr.addColorStop(1, "#b8722a");
  g.fillStyle = gr; g.fill();
  g.save(); tri(); g.clip();
  g.strokeStyle = "rgba(120,62,16,0.6)"; g.lineWidth = 2;
  for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(i * 11 - 40, -10); g.lineTo(i * 11 + 40, 100); g.stroke(); g.beginPath(); g.moveTo(i * 11 + 40, -10); g.lineTo(i * 11 - 40, 100); g.stroke(); }
  const sg = g.createLinearGradient(0, 0, 0, 26); sg.addColorStop(0, "rgba(60,30,8,0.38)"); sg.addColorStop(1, "rgba(60,30,8,0)"); g.fillStyle = sg; g.fillRect(-40, 0, 80, 26);   // sombra de la bola
  g.fillStyle = "rgba(255,236,200,0.28)";   // brillo en cada rombo
  for (let i = -8; i <= 8; i++) for (let j = 0; j < 10; j++) { g.beginPath(); g.arc(i * 11, j * 11 + 5.5, 1.8, 0, Math.PI * 2); g.fill(); }
  g.restore();
  tri(); g.strokeStyle = "#8a4b14"; g.lineWidth = 2; g.stroke();
  rr(g, -35, -6, 70, 13, 6); g.fillStyle = "#e3a04f"; g.fill(); g.strokeStyle = "#8a4b14"; g.stroke();   // borde
  g.strokeStyle = "rgba(120,62,16,0.5)"; g.lineWidth = 1.5; for (let x = -30; x <= 30; x += 7) { g.beginPath(); g.moveTo(x, -5); g.lineTo(x + 3, 6); g.stroke(); }
});

// =============================================================================
// TOPPINGS: capas que van encima de la bola de arriba (chispas, sirope) y piezas (cereza, galleta)
// =============================================================================
const CHISPA_COL = ["#f43f5e", "#facc15", "#22d3ee", "#a3e635", "#ffffff", "#c084fc", "#fb923c"];
const TOP_SPR = [
  mk(80, 50, 40, 40, (g) => {   // chispas sobre la cúpula
    const rnd = rng(5);
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (1.08 + rnd() * 0.84), d = SCOOP_R * (0.25 + rnd() * 0.68);
      g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.95 + 2); g.rotate(rnd() * 3.14);
      g.fillStyle = CHISPA_COL[i % CHISPA_COL.length]; rr(g, -4, -1.4, 8, 2.8, 1.4); g.fill(); g.restore();
    }
  }),
  mk(84, 76, 42, 42, (g) => {   // sirope de chocolate que chorrea
    const r = SCOOP_R + 1;
    g.beginPath(); g.moveTo(-r * 0.92, -r * 0.2);
    g.bezierCurveTo(-r * 0.9, -r * 0.95, r * 0.9, -r * 0.95, r * 0.92, -r * 0.2);
    const drips = [[0.8, 10], [0.5, 22], [0.22, 8], [-0.1, 26], [-0.4, 12], [-0.7, 18]];
    for (const [u, len] of drips) { const x = u * r; g.lineTo(x + 5, -r * 0.16); g.lineTo(x + 4, -r * 0.16 + len); g.arc(x, -r * 0.16 + len, 4, 0, Math.PI); g.lineTo(x - 5, -r * 0.16); }
    g.closePath();
    const gr = g.createLinearGradient(0, -r, 0, r * 0.4); gr.addColorStop(0, "#7a4a2c"); gr.addColorStop(1, "#3f210f");
    g.fillStyle = gr; g.fill(); g.strokeStyle = "#2a1408"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "rgba(255,255,255,0.45)"; g.beginPath(); g.ellipse(-r * 0.35, -r * 0.62, 8, 3.5, -0.4, 0, Math.PI * 2); g.fill();
  }),
  mk(34, 48, 17, 30, (g) => {   // cereza con rabito
    g.strokeStyle = "#4d7c0f"; g.lineWidth = 2.5; g.lineCap = "round"; g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(2, -22, 11, -27); g.stroke();
    g.fillStyle = "#65a30d"; g.beginPath(); g.ellipse(13, -25, 5, 2.5, -0.5, 0, Math.PI * 2); g.fill();
    const gr = g.createRadialGradient(-4, -3, 1, 0, 0, 12); gr.addColorStop(0, "#fb7185"); gr.addColorStop(0.6, "#e11d48"); gr.addColorStop(1, "#881337");
    g.fillStyle = gr; g.beginPath(); g.arc(0, 2, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.75)"; g.beginPath(); g.ellipse(-4, -2, 3, 2, -0.6, 0, Math.PI * 2); g.fill();
  }),
  mk(30, 62, 15, 50, (g) => {   // barquillo (galleta)
    g.save(); g.rotate(0.28);
    rr(g, -7, -46, 14, 52, 4); g.fillStyle = "#e9b872"; g.fill(); g.strokeStyle = "#9a5b1e"; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = "rgba(154,91,30,0.55)"; g.lineWidth = 1.2;
    for (let y = -42; y < 4; y += 6) { g.beginPath(); g.moveTo(-7, y); g.lineTo(7, y + 4); g.stroke(); }
    g.fillStyle = "#5b3420"; rr(g, -7, -46, 14, 8, 3); g.fill();   // punta bañada en chocolate
    g.restore();
  }),
];
// Iconos (pedido y estanterías)
export function drawItemIcon(v, x, y, k = 0.5) {
  if (!isTop(v)) { spr(SCOOPS[v], x, y + 4 * k, k); return; }
  const t = v - 10;
  if (t === 0 || t === 1) {   // sobre un platito neutro (no una bola, que se confundiría con un sabor)
    ctx.fillStyle = "#e2e8f0"; ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = Math.max(1, 3 * k);
    ctx.beginPath(); ctx.ellipse(x, y + 10 * k, 40 * k, 12 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    spr(TOP_SPR[t], x, y + (t ? 14 : 10) * k, k);
  }
  else spr(TOP_SPR[t], x, y + (t === 2 ? 2 : 14) * k, k * 1.5);
}

// =============================================================================
// HELADO COMPLETO: cucurucho + bolas (de abajo arriba) + toppings. (x, y) = borde del cucurucho.
// wob: bamboleo · squash: aplastado de la última bola al caer · pop: escala del cucurucho nuevo
// =============================================================================
const STEP = 26;
export function scoopY(i) { return -10 - i * STEP; }
export function drawIce(x, y, items, k = 1, now = 0, wob = 0, squash = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  spr(CONE, 0, 0);
  let n = 0, top = 0;
  for (const v of items) {
    if (isTop(v)) continue;
    const ox = Math.sin(now * 15 + n * 0.7) * wob * 3.2 * n, sy = scoopY(n);
    ctx.save(); ctx.translate(ox, sy);
    const last = n === items.filter((q) => !isTop(q)).length - 1;
    if (last && squash > 0) ctx.scale(1 + squash * 0.18, 1 - squash * 0.22);
    spr(SCOOPS[v], 0, 0); ctx.restore();
    top = ox; n++;
  }
  const ty = n ? scoopY(n - 1) : 8, tx = top;
  for (const v of items) {
    if (!isTop(v)) continue;
    const t = v - 10;
    if (t === 0 || t === 1) spr(TOP_SPR[t], tx, ty);
    else if (t === 2) spr(TOP_SPR[2], tx - (items.includes(13) ? 6 : 0), ty - SCOOP_R * 0.95 - 4);
    else spr(TOP_SPR[3], tx + 12, ty - SCOOP_R * 0.62);
  }
  ctx.restore();
}
export const iceHeight = (items) => 8 + 82 + (items.filter((v) => !isTop(v)).length ? SCOOP_R + 10 + (items.filter((v) => !isTop(v)).length - 1) * STEP : 0) + (items.some((v) => v === 12 || v === 13) ? 26 : 0);

// =============================================================================
// CLIENTES: 6 animalitos × 4 caras (contento, normal, preocupado, triste). Origen = base del busto.
// =============================================================================
const SPECIES = [
  { k: "gato",    c: "#fdba74", d: "#ea8a3a", shirt: "#60a5fa" },
  { k: "osito",   c: "#c08457", d: "#8b5a34", shirt: "#f472b6" },
  { k: "conejo",  c: "#f5f5f4", d: "#d6d3d1", shirt: "#a78bfa" },
  { k: "panda",   c: "#fafafa", d: "#1f2937", shirt: "#34d399" },
  { k: "rana",    c: "#86efac", d: "#22c55e", shirt: "#fbbf24" },
  { k: "pollito", c: "#fde047", d: "#eab308", shirt: "#fb7185" },
];
const MOODS = ["happy", "ok", "worry", "sad"];
function custSprite(sp, mood) {
  return mk(110, 118, 55, 116, (g) => {
    const hy = -58, r = 34, ink = "#1f2937";
    g.fillStyle = sp.shirt; g.beginPath(); g.ellipse(0, 0, 44, 30, 0, Math.PI, 0); g.fill();   // busto
    g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.ellipse(0, -18, 12, 6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = sp.c; g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 2;
    // orejas
    if (sp.k === "gato") { for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 30, hy - 14); g.lineTo(s * 24, hy - 46); g.lineTo(s * 6, hy - 28); g.fill(); g.fillStyle = "#fda4af"; g.beginPath(); g.moveTo(s * 25, hy - 20); g.lineTo(s * 22, hy - 38); g.lineTo(s * 12, hy - 28); g.fill(); g.fillStyle = sp.c; } }
    else if (sp.k === "osito" || sp.k === "panda") { for (const s of [-1, 1]) { g.fillStyle = sp.k === "panda" ? sp.d : sp.c; g.beginPath(); g.arc(s * 26, hy - 26, 12, 0, Math.PI * 2); g.fill(); if (sp.k === "osito") { g.fillStyle = sp.d; g.beginPath(); g.arc(s * 26, hy - 26, 6, 0, Math.PI * 2); g.fill(); } } g.fillStyle = sp.c; }
    else if (sp.k === "conejo") { for (const s of [-1, 1]) { g.fillStyle = sp.c; g.beginPath(); g.ellipse(s * 14, hy - 50, 9, 26, s * 0.15, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = "#fbcfe8"; g.beginPath(); g.ellipse(s * 14, hy - 48, 4.5, 18, s * 0.15, 0, Math.PI * 2); g.fill(); } g.fillStyle = sp.c; }
    else if (sp.k === "rana") { for (const s of [-1, 1]) { g.fillStyle = sp.c; g.beginPath(); g.arc(s * 17, hy - 28, 14, 0, Math.PI * 2); g.fill(); } }
    else if (sp.k === "pollito") { g.fillStyle = sp.d; for (const a of [-0.4, 0, 0.4]) { g.beginPath(); g.ellipse(Math.sin(a) * 10, hy - 36, 3.5, 10, a, 0, Math.PI * 2); g.fill(); } g.fillStyle = sp.c; }
    // cabeza
    g.fillStyle = sp.c; g.beginPath(); g.arc(0, hy, r, 0, Math.PI * 2); g.fill(); g.stroke();
    const sh = g.createRadialGradient(-12, hy - 14, 4, 0, hy, r); sh.addColorStop(0, "rgba(255,255,255,0.35)"); sh.addColorStop(1, "rgba(0,0,0,0.12)");
    g.fillStyle = sh; g.beginPath(); g.arc(0, hy, r, 0, Math.PI * 2); g.fill();
    if (sp.k === "panda") { g.fillStyle = sp.d; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 13, hy - 2, 9, 11, s * 0.5, 0, Math.PI * 2); g.fill(); } }
    if (sp.k === "osito") { g.fillStyle = "#e7c3a0"; g.beginPath(); g.ellipse(0, hy + 12, 14, 10, 0, 0, Math.PI * 2); g.fill(); }
    if (sp.k === "gato") { g.strokeStyle = sp.d; g.lineWidth = 3; for (const x of [-8, 0, 8]) { g.beginPath(); g.moveTo(x, hy - r + 2); g.lineTo(x * 0.8, hy - r + 11); g.stroke(); } }
    // ojos
    const ey = sp.k === "rana" ? hy - 28 : hy - 4, ex = sp.k === "rana" ? 17 : 12;
    g.fillStyle = sp.k === "panda" ? "#fff" : ink; g.strokeStyle = sp.k === "panda" ? "#fff" : ink; g.lineWidth = 3; g.lineCap = "round";
    for (const s of [-1, 1]) {
      if (sp.k === "rana") { g.fillStyle = "#fff"; g.beginPath(); g.arc(s * ex, ey, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = ink; }
      if (mood === "happy") { g.beginPath(); g.arc(s * ex, ey + 2, 5, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      else { g.beginPath(); g.arc(s * ex, ey, 4.2, 0, Math.PI * 2); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(s * ex - 1.4, ey - 1.6, 1.5, 0, Math.PI * 2); g.fill(); g.fillStyle = sp.k === "panda" ? "#fff" : ink; }
      if (mood === "sad" || mood === "worry") { g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(s * (ex - 6), ey - 9 + (mood === "sad" ? -2 : 0)); g.lineTo(s * (ex + 5), ey - 12 + (mood === "sad" ? 3 : 0)); g.stroke(); g.lineWidth = 3; g.strokeStyle = sp.k === "panda" ? "#fff" : ink; }
    }
    // mofletes
    g.fillStyle = "rgba(251,113,133,0.45)"; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 21, hy + 9, 6, 4, 0, 0, Math.PI * 2); g.fill(); }
    // nariz / pico
    if (sp.k === "pollito") { g.fillStyle = "#f97316"; g.beginPath(); g.moveTo(-6, hy + 4); g.lineTo(6, hy + 4); g.lineTo(0, hy + 12); g.fill(); }
    else if (sp.k !== "rana") { g.fillStyle = sp.k === "conejo" ? "#f9a8d4" : ink; g.beginPath(); g.ellipse(0, hy + 6, 3.5, 2.5, 0, 0, Math.PI * 2); g.fill(); }
    // boca
    g.strokeStyle = ink; g.lineWidth = 2.5; const my = hy + 15;
    if (mood === "happy") { g.fillStyle = "#7f1d1d"; g.beginPath(); g.arc(0, my - 2, 9, 0.1, Math.PI - 0.1); g.closePath(); g.fill(); g.fillStyle = "#fb7185"; g.beginPath(); g.arc(0, my + 3, 4.5, 0, Math.PI); g.fill(); }
    else if (mood === "ok") { g.beginPath(); g.arc(0, my - 3, 7, 0.3, Math.PI - 0.3); g.stroke(); }
    else if (mood === "worry") { g.beginPath(); g.moveTo(-7, my + 2); g.quadraticCurveTo(-3, my - 2, 0, my + 2); g.quadraticCurveTo(3, my + 5, 7, my + 1); g.stroke();
      g.fillStyle = "#7dd3fc"; g.beginPath(); g.moveTo(r - 6, hy - 22); g.quadraticCurveTo(r + 2, hy - 10, r - 6, hy - 6); g.quadraticCurveTo(r - 13, hy - 10, r - 6, hy - 22); g.fill(); }   // gota de sudor
    else { g.beginPath(); g.arc(0, my + 7, 7, Math.PI + 0.35, -0.35); g.stroke();
      g.fillStyle = "#7dd3fc"; g.beginPath(); g.ellipse(-ex, ey + 10, 2.5, 4.5, 0, 0, Math.PI * 2); g.fill(); }   // lagrimita
  });
}
export const CUSTOMERS = SPECIES.map((sp) => MOODS.map((m) => custSprite(sp, m)));
export const N_SPECIES = SPECIES.length;

// =============================================================================
// DISPOSICIÓN DE CADA PUESTO. Base = puesto de J1 en su mitad (480 px); J2 en espejo;
// en solitario se estira a lo ancho a la derecha (a la izquierda queda la pizarra y el monitor de vídeo).
// =============================================================================
const BASE = {
  tubs: [[58, 300], [150, 300], [58, 392], [150, 392], [58, 484], [150, 484]],
  tops: [[64, 218], [154, 218], [244, 218], [334, 218]],
  cone: [262, 452], bin: [414, 300], cust: 84, bub: [150, 462],
};
const GAP_2P = { x0: 352, x1: 608, y0: 368, y1: H }, GAP_1P = { x0: 0, x1: 262, y0: 368, y1: H };
export function stationLayout(id, solo) {
  const tx = solo ? (x) => 262 + x * 1.42 : id ? (x) => W - x : (x) => x;
  const span = (a, b) => [Math.min(tx(a), tx(b)), Math.max(tx(a), tx(b))];
  const [wx0, wx1] = span(16, 464), [bx0, bx1] = span(BASE.bub[0], BASE.bub[1]);
  return {
    id, solo, dir: !solo && id ? -1 : 1,   // dir: hacia dónde mira el puesto (el cliente está en el lado de fuera)
    x0: solo ? 262 : id ? W / 2 : 0, x1: solo ? W : id ? W : W / 2,
    src: [...BASE.tubs.map(([x, y], i) => ({ x: tx(x), y: y - 8, r: 40, v: i })), ...BASE.tops.map(([x, y], i) => ({ x: tx(x), y: y - 4, r: 30, v: 10 + i }))],
    cone: { x: tx(BASE.cone[0]), y: BASE.cone[1] },
    bin: { x: tx(BASE.bin[0]), y: BASE.bin[1], r: 34 },
    cust: { x: tx(BASE.cust), y: 186 },
    win: { x0: wx0, x1: wx1, y0: 90, y1: 186 },
    bub: { x0: bx0, x1: bx1, y0: 86, y1: 180 },
    gap: solo ? GAP_1P : GAP_2P,
  };
}

// =============================================================================
// FONDO ESTÁTICO (pared, toldo, ventana, nevera con tarrinas, estante de toppings, papelera…)
// Se pinta una vez por disposición (2 jugadores / solitario); deja libre el hueco del monitor de vídeo.
// =============================================================================
const WALL = [{ a: "#d6f5f2", b: "#c2ece7", awn: "#38bdf8", cnt: "#9eeaf0", cntD: "#5cc8d6" }, { a: "#fde6f0", b: "#fbd3e4", awn: "#f472b6", cnt: "#fbc4dc", cntD: "#ec8bb7" }];
export function buildBackground(solo) {
  return mk(W, H, 0, 0, (g) => {
    const gap = solo ? GAP_1P : GAP_2P;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.roundRect(gap.x0, gap.y0, gap.x1 - gap.x0, gap.y1 - gap.y0 + 20, 14); g.clip("evenodd");
    for (const id of solo ? [0] : [0, 1]) {
      const L = stationLayout(id, solo), C = WALL[id], x0 = solo ? 0 : L.x0, x1 = solo ? W : L.x1;
      // pared a rayas
      g.fillStyle = C.a; g.fillRect(x0, 0, x1 - x0, H);
      g.fillStyle = C.b; for (let x = x0 + 12; x < x1; x += 40) g.fillRect(x, 64, 18, H);
      const wl = g.createLinearGradient(0, 0, 0, 200); wl.addColorStop(0, "rgba(255,255,255,0.28)"); wl.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = wl; g.fillRect(x0, 0, x1 - x0, 200);   // luz del techo
      // ventana (fuera: cielo, nube y seto)
      const w = L.win; rr(g, w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0, 10);
      const sky = g.createLinearGradient(0, w.y0, 0, w.y1); sky.addColorStop(0, "#7dd3fc"); sky.addColorStop(1, "#e0f2fe");
      g.fillStyle = sky; g.fill();
      g.save(); rr(g, w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0, 10); g.clip();
      g.fillStyle = "rgba(255,255,255,0.85)"; for (const [cx, cy, s] of [[w.x0 + (w.x1 - w.x0) * 0.62, w.y0 + 22, 1], [w.x0 + (w.x1 - w.x0) * 0.86, w.y0 + 40, 0.7]]) { g.beginPath(); g.arc(cx, cy, 12 * s, 0, Math.PI * 2); g.arc(cx + 14 * s, cy - 6 * s, 14 * s, 0, Math.PI * 2); g.arc(cx + 30 * s, cy, 11 * s, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = "rgba(255,255,255,0.22)"; for (let x = w.x0 + 30; x < w.x1; x += 90) { g.beginPath(); g.moveTo(x, w.y0); g.lineTo(x + 26, w.y0); g.lineTo(x - 14, w.y1); g.lineTo(x - 40, w.y1); g.closePath(); g.fill(); }   // reflejos del cristal
      g.fillStyle = "#86d08a"; for (let x = w.x0 - 10; x < w.x1 + 20; x += 26) { g.beginPath(); g.arc(x, w.y1 - 4, 18, 0, Math.PI * 2); g.fill(); }
      g.restore();
      rr(g, w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0, 10); g.strokeStyle = "#ffffff"; g.lineWidth = 6; g.stroke();
      // toldo de rayas con borde festoneado
      const ax0 = w.x0 - 6, ax1 = w.x1 + 6, ay = 66, sw = (ax1 - ax0) / Math.round((ax1 - ax0) / 34);
      for (let x = ax0, i = 0; x < ax1 - 1; x += sw, i++) {
        g.fillStyle = i % 2 ? "#ffffff" : C.awn; g.beginPath(); g.moveTo(x, ay); g.lineTo(x + sw, ay); g.lineTo(x + sw, ay + 16); g.arc(x + sw / 2, ay + 16, sw / 2, 0, Math.PI); g.closePath(); g.fill();
      }
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(ax0, ay, ax1 - ax0, 3);
      // mostrador
      g.fillStyle = "#f6c48a"; rr(g, x0, 184, x1 - x0, 12, 4); g.fill(); g.fillStyle = "#d9964f"; g.fillRect(x0, 194, x1 - x0, 3);
      const cg = g.createLinearGradient(0, 197, 0, H); cg.addColorStop(0, shade(C.cnt, 0.25)); cg.addColorStop(0.35, C.cnt); cg.addColorStop(1, C.cntD);
      g.fillStyle = cg; g.fillRect(x0, 197, x1 - x0, H - 197);
      const ls = g.createLinearGradient(0, 197, 0, 222); ls.addColorStop(0, "rgba(0,0,0,0.2)"); ls.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = ls; g.fillRect(x0, 197, x1 - x0, 25);   // sombra del borde del mostrador
      g.fillStyle = "rgba(255,255,255,0.35)"; for (let y = 214; y < H; y += 26) for (let x = x0 + ((y / 26) % 2) * 13 + 8; x < x1; x += 26) { g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); }
      // estante de toppings
      const tops = L.src.filter((s) => s.v >= 10), sx0 = Math.min(...tops.map((s) => s.x)) - 40, sx1 = Math.max(...tops.map((s) => s.x)) + 40;
      g.fillStyle = "#c98a4b"; rr(g, sx0, 233, sx1 - sx0, 17, 5); g.fill(); g.fillStyle = "#e7a865"; rr(g, sx0, 231, sx1 - sx0, 6, 3); g.fill();
      g.fillStyle = "rgba(0,0,0,0.16)"; g.fillRect(sx0 + 3, 250, sx1 - sx0 - 6, 5);   // sombra del estante
      for (const s of tops) drawJar(g, s.x, s.y + 4, s.v - 10);
      // nevera con las tarrinas
      const tubs = L.src.filter((s) => s.v < 10), fx0 = Math.min(...tubs.map((s) => s.x)) - 50, fx1 = Math.max(...tubs.map((s) => s.x)) + 50;
      rr(g, fx0, 252, fx1 - fx0, H - 252 + 10, 14); g.fillStyle = "#e2e8f0"; g.fill(); g.strokeStyle = "#94a3b8"; g.lineWidth = 3; g.stroke();
      rr(g, fx0 + 6, 258, fx1 - fx0 - 12, H - 258, 10); const fg = g.createLinearGradient(0, 258, 0, H); fg.addColorStop(0, "#e8f3fb"); fg.addColorStop(0.5, "#cbd5e1"); fg.addColorStop(1, "#a9b6c8"); g.fillStyle = fg; g.fill();
      g.fillStyle = "rgba(255,255,255,0.4)"; rr(g, fx0 + 14, 262, fx1 - fx0 - 28, 6, 3); g.fill();   // tubo de luz
      g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.moveTo(fx0 + 10, 262); g.lineTo(fx0 + 40, 262); g.lineTo(fx0 + 18, H); g.lineTo(fx0 + 10, H); g.fill();
      for (const s of tubs) drawTub(g, s.x, s.y + 8, s.v);
      // soporte del cucurucho
      const c = L.cone; g.fillStyle = "#94a3b8"; g.fillRect(c.x - 4, c.y + 40, 8, H - c.y - 52);
      g.beginPath(); g.ellipse(c.x, H - 12, 34, 8, 0, 0, Math.PI * 2); g.fillStyle = "#64748b"; g.fill();
      g.beginPath(); g.ellipse(c.x, c.y + 38, 22, 6, 0, 0, Math.PI * 2); g.strokeStyle = "#64748b"; g.lineWidth = 5; g.stroke();
      g.fillStyle = "rgba(0,0,0,0.2)"; g.beginPath(); g.ellipse(L.bin.x, L.bin.y + 31, 26, 6, 0, 0, Math.PI * 2); g.fill();   // sombra de la papelera
      drawBin(g, L.bin.x, L.bin.y);
    }
    if (!solo) {   // columna de caramelo entre los dos puestos
      g.fillStyle = "#ffffff"; g.fillRect(W / 2 - 8, 60, 16, gap.y0 - 60);
      g.save(); g.beginPath(); g.rect(W / 2 - 8, 60, 16, gap.y0 - 60); g.clip(); g.strokeStyle = "#f87171"; g.lineWidth = 6;
      for (let y = 40; y < gap.y0 + 20; y += 18) { g.beginPath(); g.moveTo(W / 2 - 10, y); g.lineTo(W / 2 + 10, y + 12); g.stroke(); }
      g.restore();
    } else drawBoard(g);
    const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.45, W / 2, H * 0.55, W * 0.62); vg.addColorStop(0, "rgba(40,10,50,0)"); vg.addColorStop(1, "rgba(40,10,50,0.2)");
    g.fillStyle = vg; g.fillRect(0, 0, W, H);   // viñeta
    g.restore();
    // marco del monitor de vídeo
    rr(g, gap.x0 + 2, gap.y0 + 2, gap.x1 - gap.x0 - 4, gap.y1 - gap.y0 + 16, 14); g.strokeStyle = "#7c5c8a"; g.lineWidth = 5; g.stroke();
  });
}
function drawTub(g, x, y, v) {
  const f = FLAVORS[v];
  g.fillStyle = "#94a3b8"; g.beginPath(); g.ellipse(x, y - 6, 40, 15, 0, 0, Math.PI * 2); g.fill();   // borde metálico
  g.fillStyle = f.d; g.beginPath(); g.ellipse(x, y - 6, 35, 11, 0, 0, Math.PI * 2); g.fill();
  g.save(); g.beginPath(); g.ellipse(x, y - 6, 35, 40, 0, Math.PI, 0); g.lineTo(x + 35, y - 6); g.clip();
  sprG(g, SCOOPS[v], x - 13, y - 17, 0.75); sprG(g, SCOOPS[v], x + 14, y - 12, 0.62);
  g.restore();
  rr(g, x - 40, y + 2, 80, 24, 7); g.fillStyle = f.d; g.fill(); g.strokeStyle = f.ink; g.lineWidth = 2; g.stroke();   // etiqueta
  g.font = `900 ${f.name.length > 7 ? 10 : 12}px system-ui, sans-serif`; g.textAlign = "center"; g.fillStyle = v === 2 ? "#713f12" : "#ffffff"; g.fillText(f.name, x, y + 18);
}
function drawJar(g, x, y, t) {
  const T = TOPS[t];
  g.save(); g.translate(x, y);
  if (t === 1) {   // bote de sirope
    rr(g, -13, -24, 26, 34, 8); g.fillStyle = "#6b3b22"; g.fill(); g.strokeStyle = "#3b1f10"; g.lineWidth = 2; g.stroke();
    g.fillStyle = "#fef3c7"; rr(g, -10, -12, 20, 12, 3); g.fill(); g.fillStyle = "#6b3b22"; g.font = "900 8px system-ui"; g.textAlign = "center"; g.fillText("CHOC", 0, -3);
    g.fillStyle = "#ef4444"; g.beginPath(); g.moveTo(-6, -24); g.lineTo(6, -24); g.lineTo(2, -36); g.lineTo(-2, -36); g.closePath(); g.fill();
  } else {         // cuenco
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(0, -6, 26, 8, 0, 0, Math.PI * 2); g.fill();
    if (t === 0) { const rnd = rng(3); for (let i = 0; i < 22; i++) { g.save(); g.translate(rnd() * 40 - 20, -6 - rnd() * 8); g.rotate(rnd() * 3); g.fillStyle = CHISPA_COL[i % 7]; rr(g, -3.5, -1.2, 7, 2.4, 1.2); g.fill(); g.restore(); } }
    if (t === 2) for (const [cx, cy] of [[-10, -10], [9, -9], [0, -16]]) sprG(g, TOP_SPR[2], cx, cy, 0.75);
    if (t === 3) for (const [cx, a] of [[-7, -0.35], [7, 0.3]]) { g.save(); g.translate(cx, -4); g.rotate(a); sprG(g, TOP_SPR[3], 0, 0, 1); g.restore(); }
    g.beginPath(); g.moveTo(-26, -6); g.quadraticCurveTo(-24, 16, 0, 16); g.quadraticCurveTo(24, 16, 26, -6); g.closePath();
    const gr = g.createLinearGradient(-26, 0, 26, 0); gr.addColorStop(0, "#fbcfe8"); gr.addColorStop(0.5, "#ffffff"); gr.addColorStop(1, "#f9a8d4");
    g.fillStyle = t === 3 ? "#fde68a" : t === 2 ? "#fecdd3" : gr; g.fill(); g.strokeStyle = "rgba(0,0,0,0.15)"; g.lineWidth = 1.5; g.stroke();
  }
  g.restore();
  g.font = "900 10px system-ui, sans-serif"; g.textAlign = "center"; g.fillStyle = "#fff7ed"; g.fillText(T.name, x, y + 26);
}
function drawBin(g, x, y) {
  g.save(); g.translate(x, y);
  g.fillStyle = "#64748b"; g.beginPath(); g.moveTo(-24, -18); g.lineTo(24, -18); g.lineTo(19, 30); g.lineTo(-19, 30); g.closePath(); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.3)"; g.lineWidth = 3; for (const s of [-10, 0, 10]) { g.beginPath(); g.moveTo(s, -10); g.lineTo(s * 0.8, 24); g.stroke(); }
  rr(g, -28, -26, 56, 9, 4); g.fillStyle = "#475569"; g.fill(); rr(g, -7, -32, 14, 7, 3); g.fill();
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.7)"; rr(g, x - 30, y + 34, 60, 17, 8); g.fill();
  g.font = "900 11px system-ui, sans-serif"; g.textAlign = "center"; g.fillStyle = "#334155"; g.fillText("TIRAR", x, y + 47);
}
function drawBoard(g) {   // solitario: pizarra con los sabores (leyenda)
  const x = 18, y = 74, w = 226, h = 284;
  rr(g, x, y, w, h, 12); g.fillStyle = "#b7773a"; g.fill();
  rr(g, x + 8, y + 8, w - 16, h - 16, 8); g.fillStyle = "#24453a"; g.fill();
  g.textAlign = "center"; g.fillStyle = "#fefce8"; g.font = "900 17px system-ui, sans-serif"; g.fillText("🍦 HELADERÍA", x + w / 2, y + 34);
  g.font = "700 11px system-ui, sans-serif"; g.fillStyle = "rgba(254,252,232,0.7)"; g.fillText("SABORES", x + w / 2, y + 54);
  FLAVORS.forEach((f, i) => {
    const cx = x + 30 + (i % 2) * 98, cy = y + 76 + Math.floor(i / 2) * 32;
    sprG(g, SCOOPS[i], cx, cy, 0.36);
    g.font = "800 11px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = "#fefce8"; g.fillText(f.name, cx + 16, cy + 4);
  });
  g.textAlign = "center"; g.font = "700 11px system-ui, sans-serif"; g.fillStyle = "rgba(254,252,232,0.7)"; g.fillText("TOPPINGS", x + w / 2, y + 186);
  TOPS.forEach((t, i) => { g.font = "800 11px system-ui, sans-serif"; g.fillStyle = "#fefce8"; g.textAlign = "center"; g.fillText(t.name, x + 62 + (i % 2) * 104, y + 208 + Math.floor(i / 2) * 22); });
  g.font = "600 10px system-ui, sans-serif"; g.fillStyle = "rgba(254,252,232,0.6)"; g.fillText("de abajo ⬆ arriba, ¡en orden!", x + w / 2, y + 262);
}
