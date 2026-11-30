// Torre Temblorosa · arte pre-renderizado (bloques de madera, mesa, foco). Sólo módulos fuera del ciclo de imports.
import { H, RS, W } from "../config.js";
import { ctx } from "../core/dom.js";
import { groundShadow, vgrad } from "../render/draw.js";

const GAP = 2;
export const BW = 48, BH = 24, PITCH = BW + GAP;   // bloque (px lógicos a escala 1) y paso entre ranuras
export const FLOOR = H - 66, TABLE_HW = 205;                // altura del tablero de la mesa y media anchura
const SPR = RS * 1.25;                                      // algo más de resolución: el bloque sacado se ve un poco ampliado

// Generador pseudoaleatorio con semilla: la madera sale siempre igual (y bonita) en cada carga
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasOf(w, h, s) { const cv = document.createElement("canvas"); cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s); const g = cv.getContext("2d"); g.scale(s, s); return [cv, g]; }
function roundPath(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// Tonos de madera clara (arce, haya, pino…) — [claro, base, oscuro, veta]
const WOODS = [["#f3d39b", "#e2b77c", "#c79559", "#9a6534"], ["#eecb8f", "#d9a96a", "#b9884f", "#8c5a2c"], ["#f6dcab", "#e9c591", "#cfa368", "#a06d3c"],
               ["#e9c088", "#cf9d5f", "#b07c43", "#835224"], ["#f0cf98", "#deb173", "#c1914f", "#94622f"], ["#e5b67c", "#c8925a", "#a8763f", "#7a4b22"]];
// kind "veta": cara larga (vetas horizontales) · "testa": cara de testa (anillos del tronco). Las capas se alternan.
function woodBlock(tone, kind, seed) {
  const [cv, g] = canvasOf(BW, BH, SPR), R = rng(seed), [lt, base, dk, vein] = WOODS[tone];
  roundPath(g, 0.5, 0.5, BW - 1, BH - 1, 3.5); g.save(); g.clip();
  const gr = g.createLinearGradient(0, 0, 0, BH); gr.addColorStop(0, lt); gr.addColorStop(0.45, base); gr.addColorStop(1, dk);
  g.fillStyle = gr; g.fillRect(0, 0, BW, BH);
  g.strokeStyle = vein; g.lineCap = "round";
  if (kind === "veta") {
    for (let i = 0; i < 9; i++) {   // vetas onduladas
      const y0 = R() * BH, amp = 0.6 + R() * 1.8, ph = R() * 6, fr = 0.05 + R() * 0.08;
      g.globalAlpha = 0.12 + R() * 0.22; g.lineWidth = 0.5 + R() * 1.1; g.beginPath();
      for (let x = -2; x <= BW + 2; x += 3) g.lineTo(x, y0 + Math.sin(x * fr + ph) * amp);
      g.stroke();
    }
    if (R() < 0.45) {   // nudo
      const kx = 8 + R() * (BW - 16), ky = 6 + R() * (BH - 12);
      g.globalAlpha = 0.5; g.fillStyle = vein; g.beginPath(); g.ellipse(kx, ky, 2.6, 1.6, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.25; g.lineWidth = 0.8; for (const r of [4, 6.5]) { g.beginPath(); g.ellipse(kx, ky, r, r * 0.55, 0, 0, Math.PI * 2); g.stroke(); }
    }
  } else {
    g.fillStyle = "rgba(120,60,20,0.1)"; g.fillRect(0, 0, BW, BH);   // la testa absorbe más: algo más oscura (se distinguen los pisos alternos)
    const cx = -6 + R() * (BW + 12), cy = BH * (0.7 + R() * 0.9);   // anillos con el centro del tronco fuera del bloque
    for (let r = 2 + R() * 2; r < 80; r += 2.6 + R() * 1.8) { g.globalAlpha = 0.16 + R() * 0.2; g.lineWidth = 0.6 + R() * 0.7; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 0.2; g.lineWidth = 0.7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + (R() - 0.5) * 30, cy - 30); g.stroke();   // grieta radial
  }
  g.globalAlpha = 1; g.restore();
  // biselado: brillo arriba/izquierda, sombra abajo/derecha y contorno
  g.strokeStyle = "rgba(255,255,255,0.42)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(3, 1.6); g.lineTo(BW - 3, 1.6); g.moveTo(1.6, 3); g.lineTo(1.6, BH - 4); g.stroke();
  g.strokeStyle = "rgba(60,30,8,0.35)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(3, BH - 1.6); g.lineTo(BW - 3, BH - 1.6); g.moveTo(BW - 1.6, 3); g.lineTo(BW - 1.6, BH - 3); g.stroke();
  g.strokeStyle = "rgba(70,36,10,0.7)"; g.lineWidth = 1; roundPath(g, 0.5, 0.5, BW - 1, BH - 1, 3.5); g.stroke();
  return cv;
}
const WOOD = { veta: [], testa: [] };
for (let t = 0; t < WOODS.length; t++) for (const k of ["veta", "testa"]) WOOD[k].push(woodBlock(t, k, 7919 * (t + 1) + (k === "veta" ? 13 : 101)));
export const NVAR = WOODS.length;

// Mesa de nogal (tablero + canto) y foco cálido detrás de la torre
const TABLE = (() => {
  const w = TABLE_HW * 2 + 20, h = 34, [cv, g] = canvasOf(w, h, RS), R = rng(4242);
  const top = g.createLinearGradient(0, 0, 0, 12); top.addColorStop(0, "#8a5a36"); top.addColorStop(1, "#6b4226");
  g.fillStyle = top; roundPath(g, 2, 0, w - 4, 12, 4); g.fill();
  const edge = g.createLinearGradient(0, 10, 0, h); edge.addColorStop(0, "#5a3520"); edge.addColorStop(1, "#2e1a0e");
  g.fillStyle = edge; roundPath(g, 0, 9, w, h - 11, 5); g.fill();
  g.strokeStyle = "#2a1408"; g.lineCap = "round";
  for (let i = 0; i < 16; i++) { const y0 = 11 + R() * (h - 14), ph = R() * 6; g.globalAlpha = 0.18 + R() * 0.2; g.lineWidth = 0.6 + R(); g.beginPath(); for (let x = 4; x < w - 4; x += 6) g.lineTo(x, y0 + Math.sin(x * 0.02 + ph) * 1.5); g.stroke(); }
  g.globalAlpha = 1; g.strokeStyle = "rgba(255,220,170,0.35)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(6, 1); g.lineTo(w - 6, 1); g.stroke();
  return { cv, w, h };
})();
const SPOT = (() => {
  const g = ctx.createRadialGradient(W / 2, FLOOR - 170, 30, W / 2, FLOOR - 120, 360);
  g.addColorStop(0, "rgba(255,214,150,0.16)"); g.addColorStop(0.55, "rgba(255,190,120,0.06)"); g.addColorStop(1, "rgba(255,190,120,0)");
  return g;
})();
export function drawTable() {
  vgrad(0, 70, W, FLOOR - 40, "rgba(20,10,30,0)", "rgba(30,16,12,0.4)");   // pared que se oscurece hacia la mesa
  vgrad(0, FLOOR + 30, W, H - FLOOR - 30, "rgba(10,6,4,0.1)", "rgba(10,6,4,0.55)");   // suelo en penumbra
  ctx.fillStyle = SPOT; ctx.fillRect(W / 2 - 380, 90, 760, FLOOR - 60);
  groundShadow(W / 2, FLOOR + 40, TABLE_HW + 30, 12, 0.35);
  ctx.drawImage(TABLE.cv, W / 2 - TABLE.w / 2, FLOOR - 1, TABLE.w, TABLE.h);
}
// Bloque en coordenadas ya transformadas (centro en x,y; escala s). by = jugador que lo colocó (franja de su color).
export function blockAt(b, x, y, s, colors) {
  const w = BW * s, h = BH * s;
  ctx.drawImage(WOOD[b.kind][b.v], x - w / 2, y - h / 2, w, h);
  if (b.by >= 0) { ctx.fillStyle = colors[b.by]; ctx.globalAlpha = 0.85; ctx.fillRect(x - w / 2 + 4 * s, y + h / 2 - 4 * s, w - 8 * s, 2.2 * s); ctx.globalAlpha = 1; }
}
