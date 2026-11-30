// Chef de Sushi 🍣: coge ingredientes de los cubos, móntalos EN ORDEN sobre tu tabla y sirve a tus clientes.
// Al importar sólo constantes y sprites pre-renderizados (ver «Reglas» del README); lo demás, dentro de las funciones.
import { CONFIG, H, RS, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, isKid, penaltyTxt, SOLO } from "../core/settings.js";
import { addScore, plist, reachOf, state } from "../core/state.js";
import { sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, rrect, sparkle, txt } from "../render/draw.js";
import { fingersAvail } from "../input/tracking.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// JUEGO · CHEF DE SUSHI (coger con puño/pinza, soltar sobre la tabla en orden, enrollar frotando)
// =============================================================================
const ING = {
  arroz: "Arroz", nori: "Nori", pepino: "Pepino", aguacate: "Aguacate",
  salmon: "Salmón", atun: "Atún", gamba: "Gamba", tamago: "Tamago",
};
const BIN_ORDER = ["arroz", "nori", "pepino", "aguacate", "salmon", "atun", "gamba", "tamago"];   // 4 a la izquierda + 4 a la derecha
// Recetas: pasos EN ORDEN · roll = hay que enrollarlo en la esterilla · tier = desde qué nivel sale · kid: 0 sólo mayores, 1 ambos, 2 sólo peques
const RC = (key, name, steps, roll, tier, kid) => ({ key, name, steps, roll, tier, kid });
const RECIPES = [
  RC("nig_salmon", "Nigiri de salmón", ["arroz", "salmon"], false, 0, 1),
  RC("nig_atun", "Nigiri de atún", ["arroz", "atun"], false, 0, 1),
  RC("nig_gamba", "Nigiri de gamba", ["arroz", "gamba"], false, 0, 1),
  RC("nig_tamago", "Nigiri de tamago", ["arroz", "tamago"], false, 0, 1),
  RC("onigiri", "Onigiri", ["arroz", "nori"], false, 9, 2),
  RC("s1_salmon", "Salmón", ["salmon"], false, 9, 2),
  RC("s1_pepino", "Pepino", ["pepino"], false, 9, 2),
  RC("s1_aguacate", "Aguacate", ["aguacate"], false, 9, 2),
  RC("sas_salmon", "Sashimi de salmón", ["salmon", "salmon", "salmon"], false, 0, 0),
  RC("sas_atun", "Sashimi de atún", ["atun", "atun", "atun"], false, 1, 0),
  RC("mk_pepino", "Maki de pepino", ["nori", "arroz", "pepino"], true, 0, 0),
  RC("mk_aguacate", "Maki de aguacate", ["nori", "arroz", "aguacate"], true, 0, 0),
  RC("mk_salmon", "Maki de salmón", ["nori", "arroz", "salmon"], true, 1, 0),
  RC("mk_atun", "Maki de atún", ["nori", "arroz", "atun"], true, 1, 0),
  RC("california", "California", ["nori", "arroz", "gamba", "aguacate"], true, 2, 0),
  RC("futomaki", "Futomaki", ["nori", "arroz", "tamago", "pepino"], true, 2, 0),
];
const SU = {
  ROLL_D: 620,          // px de mano frotando la esterilla para enrollar un maki
  ROLL_MINV: 120,       // velocidad mínima de la mano para que cuente (evita el temblor)
  DWELL_BIN: 0.6, DWELL_PLATE: 0.9, DWELL_DROP: 0.3,   // sin dedos: mano quieta (s) para coger / soltar
  FLY: 0.45,            // s que tarda el plato en llegar al cliente
  CUST_Y: 140,          // altura de la cabeza de los clientes
  TICKET_Y: 64, TICKET_H: 54,
  COUNTER_Y: 162,       // barra (34 px de alto); debajo, la cocina
};

// --- Sprites pre-renderizados (se dibujan una vez) ---
function mk(w, h, paint, center = true) {
  const cv = document.createElement("canvas"); cv.width = Math.ceil(w * RS); cv.height = Math.ceil(h * RS);
  const g = cv.getContext("2d"); g.scale(RS, RS); if (center) g.translate(w / 2, h / 2);
  g.lineJoin = "round"; g.lineCap = "round"; paint(g, w, h);
  return { cv, w, h };
}
const dI = (g, sp, cx, cy, w, h = (w * sp.h) / sp.w) => g.drawImage(sp.cv, cx - w / 2, cy - h / 2, w, h);
function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
const OUT = "#3b2314";
function blob(g, fill, stroke = OUT, lw = 4) { g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
function seeded(n) { let s = n * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
// Carita kawaii (ojos con brillo, sonrisa y coloretes)
function kawaii(g, x, y, s = 1, eye = "#1f1410") {
  g.fillStyle = eye; for (const sx of [-1, 1]) { g.beginPath(); g.arc(x + sx * 10 * s, y, 3.8 * s, 0, 7); g.fill(); }
  g.fillStyle = "#fff"; for (const sx of [-1, 1]) { g.beginPath(); g.arc(x + sx * 10 * s + 1.3 * s, y - 1.4 * s, 1.4 * s, 0, 7); g.fill(); }
  g.strokeStyle = eye; g.lineWidth = 2.6 * s; g.beginPath(); g.arc(x, y + 3 * s, 4.6 * s, 0.3, Math.PI - 0.3); g.stroke();
  g.fillStyle = "rgba(255,105,135,0.55)"; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(x + sx * 18 * s, y + 5 * s, 4.6 * s, 2.8 * s, 0, 0, 7); g.fill(); }
}
function grains(g, x, y, w, h, n, seed) {
  const r = seeded(seed); g.fillStyle = "rgba(180,170,150,0.55)";
  for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse(x + r() * w, y + r() * h, 2.6, 1.3, r() * 3, 0, 7); g.fill(); }
}
function slabPath(g, w, h) {   // loncha de pescado (salmón / atún)
  g.beginPath(); g.moveTo(-w, -h * 0.35); g.quadraticCurveTo(-w * 0.7, -h * 1.15, w * 0.2, -h);
  g.quadraticCurveTo(w * 1.05, -h * 0.85, w, h * 0.1); g.quadraticCurveTo(w * 0.9, h * 1.05, 0, h);
  g.quadraticCurveTo(-w * 0.95, h * 0.95, -w, -h * 0.35); g.closePath();
}
function fishSlab(g, k, w, h) {
  const sal = k === "salmon", gr = g.createLinearGradient(0, -h, 0, h);
  gr.addColorStop(0, sal ? "#ffae7f" : "#ef5a74"); gr.addColorStop(1, sal ? "#f6703f" : "#b9203f");
  slabPath(g, w, h); g.fillStyle = gr; g.fill();
  g.save(); g.clip(); g.strokeStyle = sal ? "rgba(255,244,236,0.9)" : "rgba(255,190,200,0.4)"; g.lineWidth = sal ? Math.max(3, h * 0.17) : Math.max(2, h * 0.1);
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * w * 0.34 - w * 0.2, -h * 1.2); g.quadraticCurveTo(i * w * 0.34 + w * 0.15, 0, i * w * 0.34 - w * 0.1, h * 1.2); g.stroke(); }
  g.restore(); slabPath(g, w, h); g.strokeStyle = OUT; g.lineWidth = 3.5; g.stroke();
}
function shrimp(g, s, eye) {   // gamba en "C" con cola
  const tx = 4 + 24 * s * Math.cos(1.25), ty = 24 * s * Math.sin(1.25);
  g.beginPath(); g.moveTo(tx, ty - 4 * s); g.lineTo(tx - 22 * s, ty + 12 * s); g.lineTo(tx - 6 * s, ty + 18 * s); g.closePath(); blob(g, "#ef4444", OUT, 3.5);
  g.lineCap = "round"; g.strokeStyle = OUT; g.lineWidth = 30 * s; g.beginPath(); g.arc(4, 0, 24 * s, -2.7, 1.25); g.stroke();
  g.strokeStyle = "#fb923c"; g.lineWidth = 23 * s; g.stroke();
  g.strokeStyle = "#ffe8d2"; g.lineWidth = 3 * s;
  for (let a = -2.2; a < 1.2; a += 0.55) { g.beginPath(); g.moveTo(4 + 17 * s * Math.cos(a), 17 * s * Math.sin(a)); g.lineTo(4 + 30 * s * Math.cos(a), 30 * s * Math.sin(a)); g.stroke(); }
  if (eye) { g.strokeStyle = OUT; g.lineWidth = 2.5; const hx = 4 + 24 * s * Math.cos(-2.7), hy = 24 * s * Math.sin(-2.7); g.beginPath(); g.moveTo(hx - 4, hy - 8); g.quadraticCurveTo(hx - 14, hy - 30, hx - 30, hy - 30); g.stroke(); }
}
function paintIng(g, k) {
  if (k === "arroz") {
    rr(g, -16, 32, 32, 10, 4); blob(g, "#8f1b21");
    g.beginPath(); g.moveTo(-40, -4); g.bezierCurveTo(-40, -40, 40, -40, 40, -4); g.closePath(); blob(g, "#fbfaf5");
    grains(g, -30, -28, 60, 22, 14, 3);
    g.beginPath(); g.moveTo(-45, -6); g.lineTo(45, -6); g.bezierCurveTo(43, 28, 22, 38, 0, 38); g.bezierCurveTo(-22, 38, -43, 28, -45, -6); g.closePath(); blob(g, "#c8262e");
    g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 3; g.beginPath();
    for (let x = -32; x <= 32; x += 16) { g.moveTo(x - 8, 14); g.quadraticCurveTo(x, 6, x + 8, 14); }
    g.stroke(); kawaii(g, 0, -18, 0.85);
  } else if (k === "nori") {
    g.save(); g.rotate(-0.12); rr(g, -36, -36, 72, 72, 9); blob(g, "#1f3b2c", "#0b1a11");
    g.strokeStyle = "rgba(140,190,140,0.22)"; g.lineWidth = 2; g.beginPath();
    for (let i = -30; i <= 30; i += 10) { g.moveTo(-32, i); g.lineTo(32, i + 4); }
    g.stroke(); g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 3; rr(g, -31, -31, 62, 62, 6); g.stroke(); g.restore();
    kawaii(g, 0, -2, 0.95, "#ecfdf5");
  } else if (k === "salmon" || k === "atun") {
    g.save(); g.rotate(-0.22); fishSlab(g, k, 44, 25); g.restore(); kawaii(g, -2, -3, 0.85);
  } else if (k === "pepino") {
    g.beginPath(); g.arc(0, 0, 39, 0, 7); blob(g, "#15803d", "#0b3d1f");
    g.beginPath(); g.arc(0, 0, 31, 0, 7); g.fillStyle = "#bbf7d0"; g.fill();
    g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fillStyle = "#e7fde9"; g.fill();
    g.fillStyle = "#7fd99a"; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(-14 + i * 7, 17 - Math.abs(i - 2) * 1.5, 2, 3.4, 0, 0, 7); g.fill(); }
    kawaii(g, 0, -5, 0.85);
  } else if (k === "aguacate") {
    const pear = (s) => { g.beginPath(); g.moveTo(0, -42 * s); g.bezierCurveTo(22 * s, -42 * s, 25 * s, -14 * s, 33 * s, 6 * s);
      g.bezierCurveTo(44 * s, 34 * s, 20 * s, 44 * s, 0, 44 * s); g.bezierCurveTo(-20 * s, 44 * s, -44 * s, 34 * s, -33 * s, 6 * s);
      g.bezierCurveTo(-25 * s, -14 * s, -22 * s, -42 * s, 0, -42 * s); g.closePath(); };
    pear(1); blob(g, "#3f6212", "#1a2e05");
    const gr = g.createRadialGradient(0, 10, 4, 0, 6, 40); gr.addColorStop(0, "#f4fbb0"); gr.addColorStop(1, "#a6d64c");
    pear(0.82); g.fillStyle = gr; g.fill();
    g.beginPath(); g.arc(0, 17, 14, 0, 7); blob(g, "#8b4a1c", "#4a2208", 3);
    g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.arc(-4, 12, 4, 0, 7); g.fill();
    kawaii(g, 0, -13, 0.72);
  } else if (k === "gamba") {
    shrimp(g, 1, true); kawaii(g, 26, -3, 0.55);
  } else if (k === "tamago") {
    rr(g, -42, -28, 84, 58, 9); blob(g, "#fde047", "#7c5f05");
    g.fillStyle = "#e9b308"; g.fillRect(-40, -26, 80, 6);
    g.strokeStyle = "rgba(202,138,4,0.7)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-38, -6); g.lineTo(38, -6); g.moveTo(-38, 12); g.lineTo(38, 12); g.stroke();
    rr(g, 16, -31, 16, 64, 3); blob(g, "#1f3b2c", "#0b1a11", 2.5);
    kawaii(g, -12, 1, 0.75);
  }
}
const ICON = Object.fromEntries(Object.keys(ING).map((k) => [k, mk(100, 100, (g) => paintIng(g, k))]));
// Piezas sobre la tabla (sin carita): base de arroz, "toppings", tiras de relleno, hoja de nori, capa de arroz
const RICE_BLOCK = mk(100, 50, (g) => { rr(g, -45, -19, 90, 38, 18); blob(g, "#fbfaf5", "#bfb59d", 3); grains(g, -38, -14, 76, 28, 18, 7); });
const TOP = Object.fromEntries(Object.keys(ING).filter((k) => k !== "arroz").map((k) => [k, mk(110, 44, (g) => {
  if (k === "salmon" || k === "atun") fishSlab(g, k, 50, 17);
  else if (k === "tamago") { rr(g, -48, -16, 96, 32, 7); blob(g, "#fde047", "#7c5f05", 3); g.fillStyle = "#e9b308"; g.fillRect(-46, -14, 92, 5); rr(g, -8, -20, 16, 40, 3); blob(g, "#1f3b2c", "#0b1a11", 2); }
  else if (k === "nori") { rr(g, -11, -21, 22, 42, 3); blob(g, "#1f3b2c", "#0b1a11", 2.5); }
  else if (k === "gamba") {
    g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(-30, -20, 30, -12); g.lineTo(52, -18); g.lineTo(46, 0); g.lineTo(52, 18); g.lineTo(30, 12); g.quadraticCurveTo(-30, 20, -50, 0); g.closePath(); blob(g, "#fb923c", OUT, 3);
    g.save(); g.clip(); g.strokeStyle = "#fff1e0"; g.lineWidth = 4; for (let x = -38; x < 30; x += 12) { g.beginPath(); g.moveTo(x, -20); g.lineTo(x + 5, 20); g.stroke(); } g.restore();
    g.beginPath(); g.moveTo(30, -12); g.lineTo(52, -18); g.lineTo(46, 0); g.lineTo(52, 18); g.lineTo(30, 12); g.closePath(); blob(g, "#ef4444", OUT, 3);
  } else if (k === "pepino") for (const x of [-28, 0, 28]) { g.beginPath(); g.arc(x, 0, 16, 0, 7); blob(g, "#bbf7d0", "#15803d", 4); g.fillStyle = "#e7fde9"; g.beginPath(); g.arc(x, 0, 8, 0, 7); g.fill(); }
  else if (k === "aguacate") for (let i = 0; i < 4; i++) { g.save(); g.translate(-30 + i * 20, 2); g.rotate(-0.5); g.beginPath(); g.ellipse(0, 0, 9, 22, 0, 0, 7); blob(g, "#d4ef7f", "#3f6212", 3); g.restore(); }
})]));
const STRIPE = Object.fromEntries(["pepino", "aguacate", "salmon", "atun", "gamba", "tamago"].map((k) => [k, mk(200, 22, (g) => {
  const col = { pepino: "#4ade80", aguacate: "#bef264", salmon: "#fb8c5a", atun: "#dc3d5c", gamba: "#fb923c", tamago: "#fde047" }[k];
  rr(g, -98, -9, 196, 18, 9); blob(g, col, k === "pepino" || k === "aguacate" ? "#166534" : OUT, 3);
  g.strokeStyle = k === "salmon" || k === "gamba" ? "rgba(255,245,235,0.85)" : k === "pepino" ? "#15803d" : "rgba(0,0,0,0.15)"; g.lineWidth = 2.5; g.beginPath();
  if (k === "pepino") { g.moveTo(-90, 0); g.lineTo(90, 0); } else for (let x = -86; x < 90; x += 14) { g.moveTo(x, -7); g.lineTo(x + 6, 7); }
  g.stroke();
})]));
const NORI_SHEET = mk(200, 110, (g) => { rr(g, -98, -53, 196, 106, 6); blob(g, "#1f3b2c", "#0b1a11", 3); g.strokeStyle = "rgba(140,190,140,0.18)"; g.lineWidth = 2; g.beginPath(); for (let y = -46; y < 50; y += 9) { g.moveTo(-92, y); g.lineTo(92, y + 3); } g.stroke(); });
const RICE_LAYER = mk(190, 84, (g) => { rr(g, -93, -40, 186, 80, 10); blob(g, "#fbfaf5", "#d8d0bb", 2); grains(g, -86, -34, 172, 68, 70, 11); });
function paintMaki(g, fil, cx, cy, w, h) {   // maki ya enrollado: 3 piezas vistas desde arriba
  const pr = Math.min(h * 0.4, w / 6.8), ura = fil[0] === "gamba" && fil[1] === "aguacate";
  const col = { pepino: "#4ade80", aguacate: "#bef264", salmon: "#fb8c5a", atun: "#dc3d5c", gamba: "#fb923c", tamago: "#fde047" };
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * pr * 2.12, y = cy + (i === 1 ? -pr * 0.12 : pr * 0.06);
    g.beginPath(); g.arc(x, y, pr, 0, 7); blob(g, ura ? "#fbfaf5" : "#1f3b2c", ura ? "#bfb59d" : "#0b1a11", 3);
    if (ura) { g.fillStyle = "#f97316"; const r = seeded(i + 5); for (let j = 0; j < 16; j++) { const a = r() * 7, d = pr * (0.72 + r() * 0.22); g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.8, 0, 7); g.fill(); } }
    g.beginPath(); g.arc(x, y, pr * (ura ? 0.6 : 0.8), 0, 7); g.fillStyle = ura ? "#1f3b2c" : "#fbfaf5"; g.fill();
    if (ura) { g.beginPath(); g.arc(x, y, pr * 0.5, 0, 7); g.fillStyle = "#fbfaf5"; g.fill(); }
    const n = Math.max(1, fil.length), fr = pr * (n > 1 ? 0.24 : 0.34);
    fil.forEach((f, j) => { g.beginPath(); g.arc(x + (n > 1 ? (j - 0.5) * fr * 1.7 : 0), y, fr, 0, 7); blob(g, col[f] || "#ccc", "rgba(0,0,0,0.35)", 1.5); });
  }
}
// Dibuja lo que hay en la tabla (vale para el ctx principal y para pre-renderizar platos)
function drawStack(g, stack, cx, cy, bw, bh, roll = 0, done = false) {
  if (!stack.length) return;
  const f = stack[0];
  if (f === "nori") {
    if (done) { paintMaki(g, stack.slice(2).filter((s) => STRIPE[s]), cx, cy, bw * 0.9, bh); return; }
    const sw = bw * 0.8, sh = bh * 0.74, x0 = cx - sw / 2, y0 = cy - sh / 2, vis = 1 - roll * 0.8;
    g.save(); g.beginPath(); g.rect(x0 - 4, y0 - 4, sw + 8, sh * vis + 4); g.clip();
    g.drawImage(NORI_SHEET.cv, x0, y0, sw, sh);
    let j = 0;
    stack.slice(1).forEach((s, i) => {
      if (s === "arroz" && i === 0) g.drawImage(RICE_LAYER.cv, x0 + sw * 0.04, y0 + sh * 0.2, sw * 0.92, sh * 0.76);
      else if (STRIPE[s]) { g.drawImage(STRIPE[s].cv, x0 + sw * 0.07, y0 + sh * (0.62 - j * 0.17), sw * 0.86, sh * 0.17); j++; }
      else dI(g, ICON[s], x0 + sw * (0.2 + i * 0.2), y0 + sh * 0.5, sh * 0.5);
    });
    g.restore();
    if (roll > 0) {   // el rollo que va subiendo
      const ry = y0 + sh * vis, rh = 12 + roll * sh * 0.3;
      rr(g, x0 - 3, ry - rh / 2, sw + 6, rh, rh / 2); g.fillStyle = "#1f3b2c"; g.fill(); g.strokeStyle = "#0b1a11"; g.lineWidth = 2; g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 6, ry - rh * 0.25); g.lineTo(x0 + sw - 6, ry - rh * 0.25); g.stroke();
    }
    return;
  }
  if (f === "arroz") {   // nigiri / onigiri: arroz abajo y lo demás encima
    dI(g, RICE_BLOCK, cx, cy + bh * 0.08, bw * 0.6);
    for (let i = 1; i < stack.length; i++) {
      const s = stack[i], y = cy - bh * 0.06 - (i - 1) * bh * 0.09;
      if (TOP[s]) dI(g, TOP[s], cx, y, s === "nori" ? bw * 0.66 : bw * 0.64);
      else dI(g, ICON[s], cx + bw * 0.3, y, bh * 0.4);
    }
    return;
  }
  const n = stack.length;   // sashimi y sueltos: lonchas en fila
  stack.forEach((s, i) => {
    const a = i - (n - 1) / 2;
    g.save(); g.translate(cx + a * bw * 0.2, cy + Math.abs(a) * bh * 0.04); g.rotate(-0.55 + a * 0.12);
    if (TOP[s] && s !== "nori") dI(g, TOP[s], 0, 0, bw * (n > 1 ? 0.42 : 0.55)); else dI(g, ICON[s], 0, 0, bh * 0.5);
    g.restore();
  });
}
const DISH = Object.fromEntries(RECIPES.map((r) => [r.key, mk(150, 84, (g) => {
  if (r.roll) { rr(g, -70, -30, 140, 62, 10); blob(g, "#1e1b2e", "#000", 2); }
  else { rr(g, -66, -10, 132, 34, 8); blob(g, "#c58b52", "#6b4320", 3); g.fillStyle = "#8a5a2b"; g.fillRect(-50, 22, 14, 8); g.fillRect(36, 22, 14, 8); }
  drawStack(g, r.steps, 0, r.roll ? 0 : -2, 130, 76, 1, true);
})]));
const ROLL_ICON = mk(100, 100, (g) => {
  rr(g, -38, -30, 76, 60, 8); blob(g, "#cfd98f", "#6b7a2a", 3);
  g.strokeStyle = "#8f9d45"; g.lineWidth = 2; g.beginPath(); for (let y = -22; y < 28; y += 8) { g.moveTo(-34, y); g.lineTo(34, y); } g.stroke();
  g.strokeStyle = "#f59e0b"; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 22, -2.6, 1.9); g.stroke();
  g.fillStyle = "#f59e0b"; g.beginPath(); const a = 1.9, x = 22 * Math.cos(a), y = 22 * Math.sin(a); g.moveTo(x - 14, y - 2); g.lineTo(x + 6, y + 12); g.lineTo(x + 8, y - 12); g.closePath(); g.fill();
});
const BIN = mk(80, 80, (g) => {
  rr(g, -38, -38, 76, 76, 12); blob(g, "#b87c45", "#4a2a12", 3);
  rr(g, -31, -31, 62, 62, 8); g.fillStyle = "#f6e6c4"; g.fill(); g.strokeStyle = "rgba(120,72,30,0.45)"; g.lineWidth = 2; g.stroke();
  g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(-34, -36, 68, 3);
});
const BOARD = mk(260, 140, (g) => {
  rr(g, -128, -68, 256, 136, 14); blob(g, "#d7a066", "#5c3716", 3);
  g.strokeStyle = "rgba(120,70,30,0.25)"; g.lineWidth = 2; g.beginPath(); for (let y = -58; y < 64; y += 13) { g.moveTo(-120, y); g.bezierCurveTo(-40, y + 5, 40, y - 5, 120, y + 2); } g.stroke();
  rr(g, -114, -56, 228, 112, 6); g.fillStyle = "#c9d488"; g.fill();
  for (let y = -54; y < 54; y += 8) { g.fillStyle = (y / 8) % 2 ? "#b8c46c" : "#d4de98"; g.fillRect(-112, y, 224, 7); }
  g.strokeStyle = "#7d8a36"; g.lineWidth = 1.5; g.beginPath(); for (const x of [-70, 0, 70]) { g.moveTo(x, -56); g.lineTo(x, 56); } g.stroke();
});
const TRASH = mk(80, 80, (g) => {
  g.beginPath(); g.moveTo(-26, -16); g.lineTo(26, -16); g.lineTo(21, 34); g.lineTo(-21, 34); g.closePath(); blob(g, "#4b5563", "#111827", 3);
  g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 3; g.beginPath(); for (const x of [-12, 0, 12]) { g.moveTo(x, -10); g.lineTo(x * 0.85, 28); } g.stroke();
  rr(g, -31, -27, 62, 11, 4); blob(g, "#6b7280", "#111827", 3); rr(g, -9, -34, 18, 8, 3); blob(g, "#6b7280", "#111827", 2.5);
});
// Clientes: cabeza (piel, pelo, accesorios); la cara (ojos y boca) se dibuja en cada frame según el humor
const FACES = [
  { skin: "#f7d7c4", body: "#3b82f6" }, { skin: "#e8b48a", body: "#ef4444" }, { skin: "#ffe0bd", body: "#10b981" },
  { skin: "#f1c9a5", body: "#a855f7" }, { skin: "#c68642", body: "#f59e0b" }, { skin: "#fdba74", body: "#64748b", cat: true },
];
const HEADS = FACES.map((f, v) => mk(70, 70, (g) => {
  g.translate(0, 6);
  if (v === 5) { for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 20, -10); g.lineTo(sx * 18, -30); g.lineTo(sx * 4, -18); g.closePath(); blob(g, "#fb923c", OUT, 3); } }
  if (v === 2) { g.beginPath(); g.arc(0, -24, 10, 0, 7); blob(g, "#f5c542", "#8a6a12", 3); }
  if (v === 3) { g.beginPath(); g.arc(0, -25, 9, 0, 7); blob(g, "#cbd5e1", "#475569", 3); }
  g.beginPath(); g.arc(0, 0, 22, 0, 7); blob(g, f.skin, OUT, 3);
  if (v === 5) { g.strokeStyle = "#c2410c"; g.lineWidth = 3; g.beginPath(); for (const x of [-6, 0, 6]) { g.moveTo(x, -21); g.lineTo(x, -13); } g.stroke(); g.fillStyle = "#fff7ed"; g.beginPath(); g.ellipse(0, 11, 10, 7, 0, 0, 7); g.fill(); }
  else if (v === 0) { g.beginPath(); g.arc(0, -2, 24, Math.PI * 0.95, Math.PI * 2.05); g.lineTo(24, 8); g.lineTo(16, 8); g.lineTo(16, -6); g.lineTo(-16, -6); g.lineTo(-16, 8); g.lineTo(-24, 8); g.closePath(); blob(g, "#1f1f2e", "#000", 2); }
  else if (v === 1) { g.beginPath(); g.moveTo(-22, -4); for (let i = 0; i <= 6; i++) g.lineTo(-22 + i * 7.3, i % 2 ? -32 : -14); g.lineTo(22, -4); g.quadraticCurveTo(0, -12, -22, -4); g.closePath(); blob(g, "#6b3e1f", "#2b160a", 2); }
  else if (v === 2) { g.beginPath(); g.arc(0, -3, 23, Math.PI, 0); g.quadraticCurveTo(10, -10, -23, -3); g.closePath(); blob(g, "#f5c542", "#8a6a12", 2); }
  else if (v === 3) { g.beginPath(); g.arc(0, -4, 23, Math.PI * 1.05, Math.PI * 1.95); g.quadraticCurveTo(0, -14, -21, -12); g.closePath(); blob(g, "#cbd5e1", "#475569", 2);
    g.strokeStyle = "#7c2d12"; g.lineWidth = 2.5; for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 8, 3, 6.5, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(-1.5, 3); g.lineTo(1.5, 3); g.stroke(); }
  else if (v === 4) { rr(g, -23, -16, 46, 9, 4); blob(g, "#fff", "#94a3b8", 2); g.fillStyle = "#dc2626"; g.beginPath(); g.arc(0, -11.5, 3.5, 0, 7); g.fill(); }
}));
const COUNTER = mk(W, 34, (g) => {
  const gt = g.createLinearGradient(0, 0, 0, 12); gt.addColorStop(0, "#f8e2b8"); gt.addColorStop(1, "#e3bf86");
  g.fillStyle = gt; g.fillRect(0, 0, W, 12);
  const gf = g.createLinearGradient(0, 12, 0, 34); gf.addColorStop(0, "#b47a42"); gf.addColorStop(1, "#7a4a22");
  g.fillStyle = gf; g.fillRect(0, 12, W, 22);
  g.fillStyle = "rgba(255,255,255,0.55)"; g.fillRect(0, 0, W, 2); g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, 12, W, 2); g.fillRect(0, 32, W, 2);
  g.strokeStyle = "rgba(60,30,10,0.25)"; g.lineWidth = 1.5; g.beginPath(); for (let x = 30; x < W; x += 60) { g.moveTo(x, 16); g.lineTo(x, 30); } g.stroke();
}, false);
const BG = {};   // fondo del restaurante (uno para 2 jugadores y otro en solitario), se crea al dibujarlo por primera vez
function bgSprite(solo) {
  return BG[solo] || (BG[solo] = mk(W, H, (g) => {
    const gw = g.createLinearGradient(0, 0, 0, 175); gw.addColorStop(0, "#2a100e"); gw.addColorStop(1, "#4d211b");
    g.fillStyle = gw; g.fillRect(0, 0, W, 175);
    g.fillStyle = "rgba(0,0,0,0.2)"; for (let x = 0; x < W; x += 22) g.fillRect(x, 0, 2, 175);
    const n = solo ? 4 : 3;
    for (const z of solo ? [[0, W]] : [[0, W / 2], [W / 2, W]]) for (let i = 0; i < n; i++) {   // luz cálida sobre cada asiento
      const x = z[0] + ((i + 0.5) * (z[1] - z[0])) / n, rg = g.createRadialGradient(x, 135, 4, x, 135, 90);
      rg.addColorStop(0, "rgba(255,190,110,0.28)"); rg.addColorStop(1, "rgba(255,190,110,0)"); g.fillStyle = rg; g.fillRect(x - 90, 50, 180, 125);
    }
    const gk = g.createLinearGradient(0, 190, 0, H); gk.addColorStop(0, "#232c3b"); gk.addColorStop(1, "#121821");
    g.fillStyle = gk; g.fillRect(0, 190, W, H - 190);
    g.strokeStyle = "rgba(255,255,255,0.035)"; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x += 40) { g.moveTo(x, 196); g.lineTo(x, H); } for (let y = 196; y <= H; y += 40) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    if (!solo) { g.fillStyle = "#4a2c18"; g.fillRect(W / 2 - 6, 60, 12, H - 60); g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(W / 2 - 6, 60, 3, H - 60); }
  }, false));
}

// --- Geometría: clientes arriba (en la mitad de cada jugador) y cocina dentro de su zona de alcance ---
const zoneX = (id) => (SOLO() ? [0, W] : id ? [W / 2, W] : [0, W / 2]);
function seatX(id, i, n) { const [a, b] = zoneX(id); return a + ((i + 0.5) * (b - a)) / n; }
function kTarget(id) {   // cocina = zona de alcance ∩ mitad del jugador (con tamaño mínimo); abajo, hasta donde llega la mano
  const solo = SOLO(), b = reachOf(id), zx0 = solo ? 12 : id ? W / 2 + 14 : 12, zx1 = solo ? W - 12 : id ? W - 12 : W / 2 - 14;
  const x0 = Math.max(b.x0, zx0), x1 = Math.min(b.x1, zx1);
  const w = clamp(x1 - x0, solo ? 480 : 430, Math.min(solo ? 700 : 454, zx1 - zx0)), c = clamp((x0 + x1) / 2, zx0 + w / 2, zx1 - w / 2);
  const y0 = SU.COUNTER_Y + 40;
  return { x0: c - w / 2, x1: c + w / 2, y0, y1: clamp(b.y1 + 20, y0 + 210, y0 + 270) };
}
// Dentro de la cocina: 2×2 cubos a cada lado, la tabla en medio y la basura debajo
function geom(K) {
  const w = K.x1 - K.x0, h = K.y1 - K.y0, cx = (K.x0 + K.x1) / 2, gx = 6, gy = 12;
  const bs = clamp(Math.min((h - 30) / 2.3, (w - 180) / 4.6), 48, 70), yc = K.y0 + 24 + (h - 24) / 2;
  const bins = BIN_ORDER.map((ing, i) => {
    const col = i % 2, row = (i % 4) >> 1;
    return { ing, x: i < 4 ? K.x0 + bs / 2 + 2 + col * (bs + gx) : K.x1 - bs / 2 - 2 - (1 - col) * (bs + gx), y: yc + (row - 0.5) * (bs + gy) };
  });
  const ts = clamp(h * 0.26, 52, 64), bw = Math.min(w - 2 * (2 * bs + gx + 4) - 24, SOLO() ? 330 : 250), bh = Math.min(bw * 0.6, h - 34 - ts - 34);
  return { K, w, h, cx, bs, bins, bw, bh, bx: cx, by: K.y0 + 26 + bh / 2, tx: cx, ty: K.y1 - ts / 2 - 2, ts };
}
const inBoard = (L, x, y, m) => Math.abs(x - L.bx) < L.bw / 2 + m && Math.abs(y - L.by) < L.bh / 2 + m;
const inTrash = (L, x, y) => Math.abs(x - L.tx) < L.ts / 2 + 14 && Math.abs(y - L.ty) < L.ts / 2 + 14;
const prefix = (st, steps) => st.length <= steps.length && st.every((s, j) => s === steps[j]);
const spd = (P, id) => 1 + Math.min(isKid(id) ? 0.6 : 1.2, P.served * (isKid(id) ? 0.04 : 0.08));   // cada plato servido acelera el ritmo
const orders = (P) => P.seats.map((c, i) => ({ c, i })).filter((o) => o.c && (o.c.st === "wait" || o.c.st === "in"));

function mkPl() {
  return { seats: [], K: null, L: null, stack: [], wrong: false, bad: false, needRoll: null, roll: 0, rollSgn: 0, kidClr: 0,
           hold: [null, null], dw: [{ id: "", t: 0, rv: 0, lost: 0 }, { id: "", t: 0, rv: 0, lost: 0 }], drag: -1, next: 1.2, served: 0, fly: [], back: [], tgt: -1, drop: 1 };
}
function newCust(P, id) {
  const kid = isKid(id), lvl = P.served >= 7 ? 2 : P.served >= 3 ? 1 : 0;
  const pool = RECIPES.filter((r) => (kid ? r.kid >= 1 : r.kid <= 1 && r.tier <= lvl)), busy = new Set(P.seats.filter(Boolean).map((c) => c.r.key));
  let r = pool[Math.floor(Math.random() * pool.length)];
  for (let t = 0; t < 4 && busy.has(r.key); t++) r = pool[Math.floor(Math.random() * pool.length)];   // mejor pedidos distintos
  const pat = ((16 + 6 * r.steps.length + (r.roll ? 8 : 0)) * (kid ? 1.8 : 1)) / spd(P, id);
  return { r, pat, max: pat, st: "in", t: 0, face: Math.floor(Math.random() * FACES.length) };
}
function layoutOf(id, P, dt) {
  const T = kTarget(id);
  if (!P.K) P.K = T;
  else if (dt > 0) { const a = 1 - Math.exp(-2.5 * dt); for (const k in T) P.K[k] += (T[k] - P.K[k]) * a; }   // la cocina sigue (despacio) a tu zona de alcance
  return (P.L = geom(P.K));
}
const playing = () => state.mode === "playing";

function serve(p, P, L, o) {
  const c = o.c, frac = clamp(c.pat / c.max, 0, 1), r = c.r;
  const pts = 2 + 2 * r.steps.length + (r.roll ? 3 : 0) + Math.round(5 * frac);
  if (playing()) { addScore(p, pts); inc(p, "served"); if (r.roll) inc(p, "rolls"); }
  P.served++;
  const n = P.seats.length, sx = seatX(p.id, o.i, n);
  c.st = "eat"; c.t = 0;
  P.fly.push({ key: r.key, x0: L.bx, y0: L.by, x1: sx, y1: SU.COUNTER_Y + 10, t: 0 });
  P.stack = []; P.roll = 0; P.needRoll = null; P.wrong = false; P.bad = false;
  popup(L.bx, L.by - L.bh / 2 - 8, frac > 0.6 ? "¡Rapidísimo!" : "¡Oishii!", "#fde047", 20);
  popup(sx + 34, SU.CUST_Y - 6, playing() ? `+${pts}` : "😋", p.color, 26);
  burst(L.bx, L.by, "#fde047", 18, 260); sfx.win();
}
function trashPlate(p, P, L) {
  const kid = isKid(p.id);
  if (playing() && !kid) addScore(p, -1);
  inc(p, "trash");
  popup(L.tx, L.ty - 46, `🗑 A la basura${penaltyTxt(p, 1)}`, kid ? "#fde047" : "#f87171", 16);
  burst(L.tx, L.ty - 20, "#94a3b8", 16, 220); sfx.smash();
  P.stack = []; P.wrong = false; P.bad = false; P.roll = 0; P.needRoll = null;
}
function place(p, P, L, ing, x, y) {
  const st = [...P.stack, ing], ok = !P.wrong && orders(P).some((o) => prefix(st, o.c.r.steps));
  if (!ok && isKid(p.id)) {   // peques: el ingrediente equivocado rebota y vuelve a su cubo
    popup(x, y - 34, "¡Ese no va! 🙂", "#fde047", 16); sfx.bump(); backToBin(P, L, ing, x, y); return;
  }
  P.stack = st; P.drop = 0;
  if (!ok) { P.wrong = true; inc(p, "errors"); sfx.wrong(); popup(L.bx, L.by - L.bh / 2 - 8, "¡Ups! Ese no va", "#f87171", 20); state.shake = Math.max(state.shake, 0.12); }
  else { tone(340 + st.length * 90, 0.08, "sine", 0.12, 180); burst(L.bx, L.by, "#fff7e6", 8, 140); }
}
function backToBin(P, L, ing, x, y) { const b = L.bins.find((q) => q.ing === ing); P.back.push({ ing, x, y, tx: b.x, ty: b.y, t: 0 }); }
function release(p, P, L, k, hd, now) {
  const h = p.hands[k], overB = inBoard(L, hd.x, hd.y, 22), overT = inTrash(L, hd.x, hd.y);
  P.hold[k] = null; h.noGrabUntil = now + 0.35;
  if (hd.type === "plate") { P.drag = -1; if (overT && P.stack.length) trashPlate(p, P, L); else sfx.bump(); return; }
  if (overT) { burst(L.tx, L.ty - 20, "#94a3b8", 8, 160); sfx.pop(); return; }
  if (overB && P.drag < 0) { place(p, P, L, hd.ing, hd.x, hd.y); return; }
  backToBin(P, L, hd.ing, hd.x, hd.y);
}
function tryTake(p, P, L, k, now, dt, fingers) {
  const h = p.hands[k], dw = P.dw[k];
  if (!h.visible) { dw.lost = (dw.lost || 0) + dt; if (dw.lost > 0.25) dw.t = 0; return; }   // un parpadeo de detección no reinicia la espera
  dw.lost = 0;
  if (now < h.noGrabUntil) { dw.t = 0; return; }
  const o = p.hands[1 - k];
  if (P.hold[1 - k] && o.visible && hyp(o.x - h.x, o.y - h.y) < 90) return;   // (modo prueba: las 2 manos juntas son una sola)
  const m = isKid(p.id) ? 12 : 6;
  let tg = null, best = Infinity;
  for (const b of L.bins) {
    const d = hyp(h.x - b.x, h.y - b.y), mm = m + (dw.id === b.ing ? 10 : 0);   // histéresis: el cubo ya apuntado «pesa» más
    if (Math.abs(h.x - b.x) < L.bs / 2 + mm && Math.abs(h.y - b.y) < L.bs / 2 + mm && d < best) { tg = b.ing; best = d; }
  }
  dw.hov = tg;
  if (!tg && P.drag < 0 && P.stack.length && inBoard(L, h.x, h.y, 0) && (fingers ? P.bad || !P.needRoll : P.bad)) tg = "plate";
  if (!tg) { dw.t = Math.max(0, dw.t - dt * 2); return; }
  let take;
  if (fingers) take = h.grab && now - h.grabT < CONFIG.GRAB_WINDOW;   // mano recién cerrada encima
  else { if (dw.id !== tg) { dw.id = tg; dw.t = 0; } dw.t += dt; take = dw.t > (tg === "plate" ? SU.DWELL_PLATE : SU.DWELL_BIN); }   // sin dedos: mano quieta encima
  if (!take) return;
  dw.t = 0;
  if (tg === "plate") { P.hold[k] = { type: "plate", x: L.bx, y: L.by, t: 0, off: 0, hov: 0 }; P.drag = k; sfx.catch(); }
  else { P.hold[k] = { type: "ing", ing: tg, x: h.x, y: h.y, t: 0, off: 0, hov: 0 }; tone(660, 0.06, "triangle", 0.08, 880); }
}

export const SushiGame = {
  name: "Chef de Sushi", emoji: "🍣", hands: "circle",
  desc: "Cada jugador tiene su barra de sushi. Cierra la mano (puño o pinza 🤏) sobre un cubo para coger un ingrediente y ábrela sobre tu tabla, EN EL ORDEN del pedido. Los makis se enrollan frotando la esterilla. ¿Te equivocas? Arrastra la tabla a la basura. Cada plato servido acelera el ritmo: ¡gana quien sirva más!",
  tip: "Cierra la mano sobre un cubo · ábrela sobre la tabla · en el orden del pedido",
  testHint: "MODO PRUEBA · J1: mantén el clic = coger · J2: flechas + Espacio · frota la tabla = enrollar",
  reset() {
    const n = SOLO() ? 4 : 3;
    state.sushi = { pl: [mkPl(), mkPl()] };
    for (const id of [0, 1]) { const P = state.sushi.pl[id]; P.seats = Array(n).fill(null); P.seats[1] = newCust(P, id); P.seats[n - 1] = newCust(P, id); P.seats[n - 1].pat = P.seats[n - 1].max *= 1.3; }
  },
  update(dt, now, spawning) {
    for (const p of plist()) {
      const P = state.sushi.pl[p.id], kid = isKid(p.id), L = layoutOf(p.id, P, dt), n = P.seats.length;
      // --- clientes: llegan, esperan (paciencia), comen o se van enfadados ---
      if (spawning) {
        P.next -= dt;
        if (!orders(P).length) P.next = Math.min(P.next, 0.8);
        if (P.next <= 0) {
          const free = P.seats.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
          if (free.length) { P.seats[free[Math.floor(Math.random() * free.length)]] = newCust(P, p.id); tone(1320, 0.12, "sine", 0.05); P.next = (rand(3.8, 6) * (kid ? 1.4 : 1)) / spd(P, p.id); }
          else P.next = 0.5;
        }
      }
      P.seats.forEach((c, i) => {
        if (!c) return;
        c.t += dt;
        if (c.st === "in" && c.t > 0.45) { c.st = "wait"; c.t = 0; }
        else if (c.st === "wait") {
          c.pat -= dt;
          if (c.pat <= 0) {
            c.st = "angry"; c.t = 0; sfx.miss();
            if (playing()) { addScore(p, -2); inc(p, "lost"); }
            popup(seatX(p.id, i, n), SU.CUST_Y - 8, kid || !playing() ? "Se fue… 👋" : `¡Se fue! 💢${penaltyTxt(p, 2)}`, "#f87171", 17);
          }
        } else if ((c.st === "eat" && c.t > 1.6) || (c.st === "angry" && c.t > 1.1)) { c.st = "out"; c.t = 0; }
        else if (c.st === "out" && c.t > 0.5) P.seats[i] = null;
      });
      // --- manos: coger de los cubos / la tabla, llevar y soltar ---
      const fingers = fingersAvail(p), camIn = state.input === "camera";
      p.hands.forEach((h, k) => {
        const hd = P.hold[k];
        if (!hd) { tryTake(p, P, L, k, now, dt, fingers); return; }
        const a = 1 - Math.exp(-30 * dt);
        if (h.visible) { hd.lost = 0; hd.x += (h.x - hd.x) * a; hd.y += (h.y - (hd.type === "ing" ? handR(p) * 0.15 : 0) - hd.y) * a; }   // centrado en el puño (se dibuja encima, en drawTop)
        else hd.lost = (hd.lost || 0) + dt;
        hd.t += dt;
        let rel;
        if (!h.visible) rel = hd.lost > (camIn ? 0.35 : 0);   // tolera parpadeos de detección (la pieza se queda donde estaba)
        else if (fingers) { hd.off = h.grab ? 0 : hd.off + dt; rel = hd.off > (camIn ? 0.16 : 0); }   // abrir la mano = soltar (con margen)
        else {   // sin dedos: se suelta solo sobre la tabla o la basura (o al rato)
          const over = (hd.type === "ing" && P.drag < 0 && inBoard(L, hd.x, hd.y, 22)) || (inTrash(L, hd.x, hd.y) && (hd.type === "ing" || P.stack.length));
          hd.hov = over ? hd.hov + dt : 0; rel = hd.hov > SU.DWELL_DROP || hd.t > 6;
        }
        if (rel) release(p, P, L, k, hd, now);
      });
      // --- estado de la tabla: ¿vale para algún pedido? ¿está completa? ---
      const os = orders(P), match = P.wrong ? [] : os.filter((o) => prefix(P.stack, o.c.r.steps));
      P.bad = P.stack.length > 0 && !match.length;
      const urgent = (list) => list.reduce((b, o) => (!b || o.c.pat < b.c.pat ? o : b), null);
      P.tgt = P.bad ? -1 : (urgent(match) || { i: -1 }).i;
      const exact = match.filter((o) => o.c.r.steps.length === P.stack.length);
      const ready = urgent(exact.filter((o) => !o.c.r.roll)), toRoll = urgent(exact.filter((o) => o.c.r.roll));
      if (ready && P.drag < 0 && P.stack.length) serve(p, P, L, ready);
      P.needRoll = !ready && toRoll ? toRoll : null;
      if (P.bad && !P.wrong && kid) { P.kidClr += dt; if (P.kidClr > 1.2) { P.kidClr = 0; P.stack = []; burst(L.bx, L.by, "#fff", 10, 160); sfx.pop(); } } else P.kidClr = 0;
      // --- enrollar: frotar la esterilla con la mano abierta ---
      if (P.needRoll && P.drag < 0) {
        for (const [k, h] of p.hands.entries()) {
          if (!h.visible || P.hold[k] || !inBoard(L, h.x, h.y, 26)) continue;
          const dw = P.dw[k], v0 = hyp(h.vx, h.vy);
          dw.rv = dw.rv * 0.6 + v0 * 0.4;   // velocidad suavizada: el temblor no cuenta y un frame lento no corta el frotado
          const v = Math.max(dw.rv, v0 * 0.5);
          if (v < SU.ROLL_MINV) continue;
          P.roll += (Math.min(v, 1600) * dt) / SU.ROLL_D;
          const sg = Math.sign(h.vy);
          if (Math.abs(h.vy) > 200 && sg !== P.rollSgn) { P.rollSgn = sg; tone(rand(190, 240), 0.05, "triangle", 0.06); }
        }
        if (P.roll >= 1) { const o = P.needRoll; burst(L.bx, L.by, "#4ade80", 14, 220); serve(p, P, L, o); }
      } else if (!P.needRoll) P.roll = 0;
      P.drop = Math.min(1, P.drop + dt * 5);
      for (const f of P.fly) f.t += dt / SU.FLY;
      P.fly = P.fly.filter((f) => f.t < 1);
      for (const b of P.back) b.t += dt * 4;
      P.back = P.back.filter((b) => b.t < 1);
    }
  },
  draw(now) {
    const S = state.sushi, solo = SOLO(), pl = plist();
    ctx.drawImage(bgSprite(solo).cv, 0, 0, W, H);
    for (const p of pl) drawCustomers(p, S.pl[p.id], now);
    ctx.drawImage(COUNTER.cv, 0, SU.COUNTER_Y, W, COUNTER.h);
    for (const p of pl) drawSeatsFront(p, S.pl[p.id], now);
    for (const p of pl) drawKitchen(p, S.pl[p.id], now);
    for (const p of pl) drawMoving(p, S.pl[p.id], now);
    ctx.lineCap = "butt";
  },
  drawTop(now) { for (const p of plist()) drawHeld(p, state.sushi.pl[p.id], now); },   // lo que llevas en la mano, por encima del círculo de la mano
  stat: (p) => `${G(p, "served")} platos · ${G(p, "rolls")} makis enrollados · ${G(p, "lost")} clientes perdidos`,
};

// --- Dibujo ---
const patCol = (f) => (f > 0.5 ? "#4ade80" : f > 0.25 ? "#fbbf24" : "#f87171");
function drawCustomers(p, P, now) {
  const n = P.seats.length;
  P.seats.forEach((c, i) => {
    if (!c) return;
    const x0 = seatX(p.id, i, n), f = c.pat / c.max, F = FACES[c.face];
    let oy = 0, ox = 0, al = 1;
    if (c.st === "in") { const k = clamp(c.t / 0.45, 0, 1); oy = (1 - k) * 34; al = k; }
    else if (c.st === "out") { const k = clamp(c.t / 0.5, 0, 1); oy = k * 34; al = 1 - k; }
    else if (c.st === "eat") oy = -Math.abs(Math.sin(c.t * 9)) * 4;
    else if (c.st === "angry" || (c.st === "wait" && f < 0.25)) ox = Math.sin(now * 38) * 1.6;
    const x = x0 + ox, y = SU.CUST_Y + oy;
    ctx.globalAlpha = al;
    ctx.fillStyle = F.body; rrect(x - 27, y + 16, 54, 40, 16); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.beginPath(); ctx.moveTo(x - 9, y + 16); ctx.lineTo(x, y + 30); ctx.lineTo(x + 9, y + 16); ctx.fill();   // cuello del kimono
    dI(ctx, HEADS[c.face], x, y, 70);
    // cara según el humor
    const ey = y + 8, mood = c.st === "eat" ? "yum" : c.st === "angry" ? "mad" : c.st === "in" ? "ok" : f > 0.5 ? "ok" : f > 0.25 ? "meh" : "grr";
    const ink = "#1f1410"; ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 2.4; ctx.lineCap = "round";
    if (mood === "yum") { ctx.beginPath(); for (const sx of [-1, 1]) { ctx.moveTo(x + sx * 8 - 4, ey + 1); ctx.quadraticCurveTo(x + sx * 8, ey - 5, x + sx * 8 + 4, ey + 1); } ctx.stroke();
      ctx.beginPath(); ctx.arc(x, ey + 7, 5.5, 0, Math.PI); ctx.fill(); }
    else if (mood === "mad") { ctx.beginPath(); for (const sx of [-1, 1]) { ctx.moveTo(x + sx * 11, ey - 3); ctx.lineTo(x + sx * 5, ey + 1); ctx.lineTo(x + sx * 11, ey + 4); } ctx.stroke();
      ctx.beginPath(); ctx.arc(x, ey + 13, 5, Math.PI + 0.3, -0.3); ctx.stroke(); }
    else {
      ctx.beginPath(); ctx.arc(x - 8, ey, 2.8, 0, 7); ctx.arc(x + 8, ey, 2.8, 0, 7); ctx.fill();
      ctx.beginPath();
      if (mood === "ok") ctx.arc(x, ey + 6, 5, 0.25, Math.PI - 0.25);
      else if (mood === "meh") { ctx.moveTo(x - 5, ey + 10); ctx.lineTo(x + 5, ey + 9); }
      else { ctx.arc(x, ey + 14, 5, Math.PI + 0.3, -0.3); ctx.moveTo(x - 12, ey - 8); ctx.lineTo(x - 4, ey - 5); ctx.moveTo(x + 12, ey - 8); ctx.lineTo(x + 4, ey - 5); }
      ctx.stroke();
    }
    if (mood === "yum" || mood === "ok") { ctx.fillStyle = "rgba(255,105,135,0.45)"; ctx.beginPath(); ctx.ellipse(x - 14, ey + 6, 4, 2.5, 0, 0, 7); ctx.ellipse(x + 14, ey + 6, 4, 2.5, 0, 0, 7); ctx.fill(); }
    if (mood === "meh") { ctx.fillStyle = "#7dd3fc"; ctx.beginPath(); ctx.ellipse(x + 17, ey - 8, 3, 4.5, 0, 0, 7); ctx.fill(); }
    if (mood === "grr" || mood === "mad") { ctx.fillStyle = "rgba(239,68,68,0.22)"; ctx.beginPath(); ctx.arc(x, y + 6, 22, 0, 7); ctx.fill(); }
    if (mood === "mad") txt("💢", x + 22, y - 12, 18);
    if (mood === "yum") txt("♥", x + 24, y - 14 - c.t * 10, 16, "#fb7185", "center", 900);
    ctx.globalAlpha = 1;
  });
}
function drawSeatsFront(p, P, now) {   // platos sobre la barra y comandas
  const n = P.seats.length, [za, zb] = zoneX(p.id), sw = (zb - za) / n;
  P.seats.forEach((c, i) => {
    if (!c) return;
    const x = seatX(p.id, i, n);
    if (c.st === "eat" && c.t > SU.FLY) { const k = 1 - clamp((c.t - 1.0) / 0.6, 0, 1); ctx.globalAlpha = 0.3 + k * 0.7; dI(ctx, DISH[c.r.key], x, SU.COUNTER_Y + 6, 70 * (0.7 + k * 0.3)); ctx.globalAlpha = 1; }
    if (c.st !== "wait" && c.st !== "in") return;
    // comanda: nombre, pasos en orden (con ✓ los ya puestos si es el pedido que estás montando) y paciencia
    const tw = Math.min(sw - 10, 156), th = SU.TICKET_H, tx = x - tw / 2, ty = SU.TICKET_Y, f = clamp(c.pat / c.max, 0, 1), tgt = P.tgt === i;
    const al = c.st === "in" ? clamp(c.t / 0.3, 0, 1) : 1;
    ctx.globalAlpha = al;
    ctx.fillStyle = "#fff7e6"; rrect(tx, ty, tw, th, 8); ctx.fill();
    ctx.fillStyle = "#dc2626"; ctx.fillRect(tx + 8, ty, tw - 16, 4);
    ctx.beginPath(); ctx.moveTo(x - 7, ty + th); ctx.lineTo(x, ty + th + 7); ctx.lineTo(x + 7, ty + th); ctx.fillStyle = "#fff7e6"; ctx.fill();
    if (tgt) { ctx.strokeStyle = p.color; ctx.lineWidth = 3; rrect(tx - 1.5, ty - 1.5, tw + 3, th + 3, 9); ctx.stroke(); }
    if (f < 0.25 && Math.sin(now * 10) > 0) { ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2; rrect(tx, ty, tw, th, 8); ctx.stroke(); }
    txt(c.r.name, x, ty + 13, c.r.name.length > 15 ? 10.5 : 12, "#4a2a12", "center", 800);
    const steps = c.r.steps, m = steps.length + (c.r.roll ? 1 : 0), iz = Math.min(isKid(p.id) ? 30 : 27, (tw - 10 - (m - 1) * 3) / m);
    const done = tgt ? P.stack.length : 0;
    for (let j = 0; j < m; j++) {
      const ix = x + (j - (m - 1) / 2) * (iz + 3), iy = ty + 31;
      ctx.globalAlpha = al * (j < done ? 0.4 : 1);
      dI(ctx, j < steps.length ? ICON[steps[j]] : ROLL_ICON, ix, iy, iz);
      ctx.globalAlpha = al;
      if (j < done) txt("✓", ix, iy + 6, 17, "#16a34a", "center", 900);
    }
    ctx.fillStyle = "rgba(74,42,18,0.18)"; rrect(tx + 8, ty + th - 9, tw - 16, 5, 2.5); ctx.fill();
    ctx.fillStyle = patCol(f); rrect(tx + 8, ty + th - 9, (tw - 16) * f, 5, 2.5); ctx.fill();
    ctx.globalAlpha = 1;
  });
}
function drawKitchen(p, P, now) {
  const L = P.L || layoutOf(p.id, P, 0), K = L.K, kid = isKid(p.id), fingers = fingersAvail(p);
  ctx.fillStyle = "rgba(255,255,255,0.04)"; rrect(K.x0 - 6, K.y0 - 4, L.w + 12, L.h + 8, 16); ctx.fill();
  ctx.strokeStyle = p.color; ctx.globalAlpha = 0.35; ctx.lineWidth = 2; rrect(K.x0 - 6, K.y0 - 4, L.w + 12, L.h + 8, 16); ctx.stroke(); ctx.globalAlpha = 1;
  // siguiente ingrediente del pedido que estás montando
  const tc = P.tgt >= 0 ? P.seats[P.tgt] : null, nextIng = tc && !P.needRoll ? tc.r.steps[P.stack.length] : null;
  for (const b of L.bins) {
    const hint = nextIng === b.ing && kid;
    if (hint) { ctx.fillStyle = "rgba(253,224,71," + (0.35 + Math.sin(now * 7) * 0.2) + ")"; rrect(b.x - L.bs / 2 - 6, b.y - L.bs / 2 - 6, L.bs + 12, L.bs + 12, 14); ctx.fill(); }
    const hovered = p.hands.some((h, k) => P.dw[k].hov === b.ing && h.visible && !P.hold[k]);
    if (hovered) { ctx.save(); glow(p.color, 16); ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.9; rrect(b.x - L.bs / 2 - 4, b.y - L.bs / 2 - 4, L.bs + 8, L.bs + 8, 14); ctx.stroke(); ctx.restore(); }
    dI(ctx, BIN, b.x, b.y - (hovered ? 3 : 0), L.bs);
    dI(ctx, ICON[b.ing], b.x, b.y - L.bs * 0.08 - (hovered ? 3 : 0), L.bs * 0.74);
    txt(ING[b.ing], b.x, b.y + L.bs * 0.43, L.bs > 60 ? 11 : 10, "#5b3a1e", "center", 800);
  }
  // progreso de "mano quieta" (sin dedos)
  if (!fingers) p.hands.forEach((h, k) => {
    const dw = P.dw[k]; if (!h.visible || dw.t <= 0 || P.hold[k]) return;
    const b = L.bins.find((q) => q.ing === dw.id), cx = b ? b.x : L.bx, cy = b ? b.y : L.by, need = b ? SU.DWELL_BIN : SU.DWELL_PLATE;
    ctx.strokeStyle = p.color; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, (b ? L.bs : L.bh) * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(dw.t / need, 0, 1)); ctx.stroke();
  });
  if (K.y1 < H - 40) txt(fingers ? "✊ cierra la mano sobre un cubo para coger · ✋ ábrela sobre la tabla para soltar" : "✋ deja la mano quieta sobre un cubo para coger · llévalo a la tabla",
    L.cx, Math.min(H - 26, K.y1 + 26), 11, "rgba(255,255,255,0.45)", "center", 600);
  // basura
  const dragging = P.drag >= 0, tp = dragging ? 0.5 + Math.sin(now * 8) * 0.5 : 0;
  if (dragging || P.bad) { ctx.fillStyle = `rgba(248,113,113,${0.15 + tp * 0.25})`; ctx.beginPath(); ctx.arc(L.tx, L.ty, L.ts * 0.62, 0, 7); ctx.fill(); }
  dI(ctx, TRASH, L.tx, L.ty - 4, L.ts);
  txt("BASURA", L.tx, L.ty + L.ts / 2 + 4, 10, "rgba(255,255,255,0.6)", "center", 800);
  // ritmo
  const sp = spd(P, p.id);
  const [za, zb] = zoneX(p.id), rx = (za + zb) / 2;   // en el frente de la barra
  ctx.fillStyle = "rgba(40,20,8,0.55)"; rrect(rx - 52, SU.COUNTER_Y + 14, 104, 18, 9); ctx.fill();
  txt(`⚡ Ritmo ×${sp.toFixed(1)}`, rx, SU.COUNTER_Y + 28, 12, sp > 1.6 ? "#f87171" : sp > 1.25 ? "#fbbf24" : "#fef3c7", "center", 800);
  // tabla (o su hueco, si la estás arrastrando)
  if (dragging) { ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.setLineDash([8, 8]); ctx.lineWidth = 2; rrect(L.bx - L.bw / 2, L.by - L.bh / 2, L.bw, L.bh, 14); ctx.stroke(); ctx.setLineDash([]); }
  else drawBoard(P, L, L.bx, L.by, 1, now);
  // mensajes sobre la tabla
  const my = L.by - L.bh / 2 - 8;
  if (P.bad && !dragging) {
    const msg = P.wrong ? "¡Ups! Lleva la tabla a la basura" : kid ? "Ese cliente se fue…" : "Sin cliente · a la basura";
    txt(msg, L.bx, my, 14, "#f87171", "center", 900);
    if (!kid || P.wrong) {   // flecha hacia la basura
      const a = (now * 1.6) % 1, y = L.by + L.bh / 2 + 6 + a * (L.ty - L.ts / 2 - L.by - L.bh / 2 - 10);
      ctx.globalAlpha = 1 - a; txt("⬇", L.tx, y + 12, 22, "#f87171", "center", 900); ctx.globalAlpha = 1;
      if (!fingers) txt("deja la mano quieta sobre la tabla", L.bx, L.by + L.bh / 2 + 16, 11, "rgba(255,255,255,0.7)");
    }
  } else if (P.needRoll && !dragging) {
    txt("¡ENRÓLLALO! Frota la esterilla ↕", L.bx, my, 15, "#fde047", "center", 900);
    const bw = L.bw * 0.8; ctx.fillStyle = "rgba(0,0,0,0.45)"; rrect(L.bx - bw / 2, L.by + L.bh / 2 + 9, bw, 10, 5); ctx.fill();
    ctx.fillStyle = "#4ade80"; rrect(L.bx - bw / 2, L.by + L.bh / 2 + 9, bw * clamp(P.roll, 0, 1), 10, 5); ctx.fill();
    const hx = L.bx + L.bw * 0.3, hy = L.by + Math.sin(now * 9) * L.bh * 0.25;   // manita que frota
    txt("✋", hx, hy + 10, 30);
  } else if (nextIng && !dragging) txt(P.stack.length ? `Ahora: ${ING[nextIng]}` : `Empieza por: ${ING[nextIng]}`, L.bx, my, 13, "rgba(255,255,255,0.85)", "center", 800);
}
function drawBoard(P, L, x, y, s, now) {
  const bw = L.bw * s, bh = L.bh * s;
  ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(x, y + bh * 0.52, bw * 0.48, bh * 0.1, 0, 0, 7); ctx.fill();
  dI(ctx, BOARD, x, y, bw, bh);
  if (P.bad) { ctx.fillStyle = "rgba(239,68,68,0.22)"; rrect(x - bw / 2, y - bh / 2, bw, bh, 14 * s); ctx.fill(); }
  const sq = P.drop < 1 ? 1 + Math.sin(P.drop * Math.PI) * 0.08 : 1;   // "plof" al caer un ingrediente
  ctx.save(); ctx.translate(x, y); ctx.scale(sq, 2 - sq);
  drawStack(ctx, P.stack, 0, 0, bw, bh, clamp(P.roll, 0, 1));
  ctx.restore();
  if (!P.stack.length && P.tgt >= 0) {   // fantasma del primer ingrediente
    const c = P.seats[P.tgt]; ctx.globalAlpha = 0.25 + Math.sin(now * 4) * 0.1; dI(ctx, ICON[c.r.steps[0]], x, y, bh * 0.6); ctx.globalAlpha = 1;
  }
  if (P.wrong) txt("✗", x + bw / 2 - 16, y - bh / 2 + 26, 26, "#ef4444", "center", 900);
}
function drawMoving(p, P, now) {
  const L = P.L || layoutOf(p.id, P, 0);
  for (const b of P.back) {   // ingredientes que vuelven a su cubo
    const k = b.t * b.t * (3 - 2 * b.t); ctx.globalAlpha = 1 - b.t * 0.5;
    dI(ctx, ICON[b.ing], b.x + (b.tx - b.x) * k, b.y + (b.ty - b.y) * k - Math.sin(b.t * Math.PI) * 30, L.bs * (0.9 - b.t * 0.2)); ctx.globalAlpha = 1;
  }
  for (const f of P.fly) {   // plato servido volando hacia el cliente
    const k = f.t * f.t * (3 - 2 * f.t);
    const fx = f.x0 + (f.x1 - f.x0) * k, fy = f.y0 + (f.y1 - f.y0) * k - Math.sin(f.t * Math.PI) * 70;
    if (!state.lowFx) for (let i = 1; i <= 3; i++) { const kk = Math.max(0, f.t - i * 0.06), q = kk * kk * (3 - 2 * kk); sparkle(f.x0 + (f.x1 - f.x0) * q, f.y0 + (f.y1 - f.y0) * q - Math.sin(kk * Math.PI) * 70, 9 - i * 2, "#fde68a", 0.7 - i * 0.18); }
    dI(ctx, DISH[f.key], fx, fy, 110 - f.t * 40);
  }
  for (const hd of P.hold) if (hd && hd.type === "ing" && inBoard(L, hd.x, hd.y, 22) && P.drag < 0) {   // destino al soltar
    ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); rrect(L.bx - L.bw / 2 - 4, L.by - L.bh / 2 - 4, L.bw + 8, L.bh + 8, 16); ctx.stroke(); ctx.setLineDash([]);
  }
}
function drawHeld(p, P, now) {
  const L = P.L || layoutOf(p.id, P, 0);
  P.hold.forEach((hd, k) => {   // lo que llevas en la mano
    if (!hd) return;
    if (hd.type === "plate") { drawBoard(P, L, hd.x, hd.y, 0.72, now); return; }
    ctx.save(); glow(p.color, 14); ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(hd.x, hd.y, L.bs * 0.56, 0, 7); ctx.stroke(); ctx.restore();
    groundShadow(hd.x, hd.y + L.bs * 0.5, L.bs * 0.32, L.bs * 0.09, 0.3);
    if (!p.hands[k].visible) ctx.globalAlpha = 0.55 + Math.sin(now * 20) * 0.2;   // detección perdida: parpadea hasta recuperar la mano
    ctx.save(); ctx.translate(hd.x, hd.y); ctx.rotate(Math.sin(now * 7 + k) * 0.08);
    dI(ctx, ICON[hd.ing], 0, 0, L.bs * 0.95); ctx.restore(); ctx.globalAlpha = 1;
  });
}
