// Súper Bombero 🚒 (cooperativo): apagad juntos los fuegos de una calle de edificios con una manguera
// que se sujeta con LAS DOS MANOS. El agua sale en arco desde la boquilla hasta el punto de mira.
import { H, LM, RS, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx, video } from "../core/dom.js";
import { handR, homeX, isKid, settings, sideSlow, SOLO } from "../core/settings.js";
import { addScore, players, plist, prog, state } from "../core/state.js";
import { sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { cam } from "../input/camera.js";
import { HAND_BAND } from "../input/tracking.js";
import { test } from "../input/test-input.js";
import { endRound } from "../core/flow.js";
import { G, inc } from "./helpers.js";

// =============================================================================
// 38. JUEGO · SÚPER BOMBERO 🚒 (layout "band": las manos viven en la franja de abajo, la calle
//     ocupa la escena de arriba). Manos juntas = agua a presión; una sola mano = un chorrito
//     (en modo peque basta una). Subir/bajar las manos apunta más alto/más bajo; la X es la de
//     las manos (ampliada alrededor del cuerpo). El fuego crece, se extiende a las ventanas vecinas
//     y daña el edificio: si llega a 0 %, perdéis los dos.
// =============================================================================
const FB = { ground: 306, floor: 48, grav: 950, flow: 60, power: 0.021, dmg: 0.5, aimTop: 118, aimBot: 294, ampX: 1.4, maxDrops: 260, maxPuffs: 120, maxSplash: 140 };
const BUILDINGS = [
  { x: 14, w: 214, floors: 3, wall: "#8f3b2c", dark: "#6b2a1f", trim: "#ead8bd", roof: "chimenea", brick: true },
  { x: 240, w: 230, floors: 4, wall: "#bf8549", dark: "#94622f", trim: "#f6e7c9", roof: "deposito", awning: ["#16a34a", "#f8fafc"] },
  { x: 490, w: 230, floors: 4, wall: "#4b6587", dark: "#384e6c", trim: "#dde6f2", roof: "antena", awning: ["#dc2626", "#f8fafc"] },
  { x: 732, w: 214, floors: 3, wall: "#77365a", dark: "#572642", trim: "#f2dbe6", roof: "aire", brick: true },
];
// Ventanas (datos fijos): 4 columnas por edificio; vecinas = contiguas (también diagonales y de un edificio al de al lado)
const WIN = [];
BUILDINGS.forEach((b, bi) => {
  b.top = FB.ground - b.floors * FB.floor - 8;
  const m = 30, sp = (b.w - 2 * m) / 3;
  for (let k = 0; k < b.floors; k++) for (let c = 0; c < 4; c++) WIN.push({ b: bi, k, x: Math.round(b.x + m + c * sp), y: FB.ground - FB.floor * (k + 1) + 24, w: 32, h: 30, nb: [] });
});
for (const a of WIN) WIN.forEach((o, j) => { if (o !== a && Math.abs(o.x - a.x) <= 82 && Math.abs(o.y - a.y) <= 50) a.nb.push(j); });
const TRUCK_W = 190, TRUCK_H = 84;
const TWINK = Array.from({ length: 16 }, () => ({ x: rand(10, W - 10), y: rand(8, 160), r: rand(1.5, 2.6), f: rand(1, 3), p: rand(0, 6) }));   // estrellas que titilan

// --- Sprites pre-renderizados (una vez, al importar) ---
function mk(w, h, paint) {
  const cv = document.createElement("canvas"); cv.width = Math.ceil(w * RS); cv.height = Math.ceil(h * RS);
  const g = cv.getContext("2d"); g.scale(RS, RS); paint(g, w, h); return cv;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// Fachadas + cielo nocturno + acera (lo de debajo de la acera se deja transparente: ahí va la caja del vídeo)
const SCENE = mk(W, FB.ground + 6, (g) => {
  let gr = g.createLinearGradient(0, 0, 0, FB.ground);
  gr.addColorStop(0, "#060a1c"); gr.addColorStop(0.55, "#141238"); gr.addColorStop(1, "#3a2150");
  g.fillStyle = gr; g.fillRect(0, 0, W, FB.ground);
  g.fillStyle = "#fff";
  for (let i = 0; i < 80; i++) { g.globalAlpha = rand(0.2, 0.8); g.fillRect(rand(0, W), rand(0, FB.ground - 90), rand(1, 2.2), rand(1, 2.2)); }
  g.globalAlpha = 1;
  gr = g.createRadialGradient(812, 92, 10, 812, 92, 70); gr.addColorStop(0, "rgba(254,243,199,0.35)"); gr.addColorStop(1, "rgba(254,243,199,0)");   // luna
  g.fillStyle = gr; g.fillRect(740, 20, 150, 150);
  g.fillStyle = "#fef3c7"; g.beginPath(); g.arc(812, 92, 22, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(180,160,120,0.35)"; for (const [dx, dy, r] of [[-7, -5, 5], [6, 6, 4], [8, -8, 2.5]]) { g.beginPath(); g.arc(812 + dx, 92 + dy, r, 0, Math.PI * 2); g.fill(); }
  for (let x = -10; x < W; x += rand(34, 70)) {   // ciudad del fondo
    const w = rand(30, 64), top = rand(150, 250);
    g.fillStyle = "#171a3b"; g.fillRect(x, top, w, FB.ground - top);
    g.fillStyle = "rgba(253,230,138,0.35)";
    for (let y = top + 8; y < FB.ground - 10; y += 12) for (let xx = x + 5; xx < x + w - 6; xx += 10) if (Math.random() < 0.12) g.fillRect(xx, y, 4, 5);
  }
  for (const b of BUILDINGS) {
    const { x, w, top } = b, h = FB.ground - top;
    g.fillStyle = b.wall; g.fillRect(x, top, w, h);
    if (b.brick) {   // ladrillos
      g.strokeStyle = "rgba(0,0,0,0.13)"; g.lineWidth = 1; g.beginPath();
      for (let y = top + 10, r = 0; y < FB.ground; y += 7, r++) { g.moveTo(x, y + 0.5); g.lineTo(x + w, y + 0.5); for (let xx = x + (r % 2 ? 7 : 0); xx < x + w; xx += 14) { g.moveTo(xx + 0.5, y); g.lineTo(xx + 0.5, y + 7); } }
      g.stroke();
    } else {   // pilastras
      g.fillStyle = "rgba(255,255,255,0.06)"; for (let i = 0; i < 5; i++) g.fillRect(x + 4 + i * ((w - 16) / 4), top + 8, 8, h - 8);
    }
    gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, "rgba(255,255,255,0.06)"); gr.addColorStop(0.7, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.28)");
    g.fillStyle = gr; g.fillRect(x, top, w, h);
    g.fillStyle = b.trim; g.fillRect(x - 4, top - 2, w + 8, 8);   // cornisa del tejado
    g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(x - 4, top + 6, w + 8, 3);
    for (let k = 1; k < b.floors; k++) { const y = FB.ground - FB.floor * k; g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(x, y - 1, w, 4); g.fillStyle = b.trim; g.globalAlpha = 0.55; g.fillRect(x, y - 2, w, 2); g.globalAlpha = 1; }
    // Remates del tejado
    if (b.roof === "chimenea") { g.fillStyle = "#6b2a1f"; g.fillRect(x + 30, top - 26, 22, 26); g.fillStyle = "#3f1a13"; g.fillRect(x + 27, top - 30, 28, 6); g.fillRect(x + 150, top - 18, 14, 18); }
    if (b.roof === "deposito") {
      g.strokeStyle = "#3b2a1a"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 22, top); g.lineTo(x + 30, top - 22); g.moveTo(x + 62, top); g.lineTo(x + 54, top - 22); g.moveTo(x + 24, top - 8); g.lineTo(x + 60, top - 16); g.stroke();
      g.fillStyle = "#7c4a24"; rr(g, x + 22, top - 50, 40, 30, 4); g.fill(); g.fillStyle = "rgba(0,0,0,0.25)"; for (let i = 0; i < 4; i++) g.fillRect(x + 22, top - 44 + i * 7, 40, 2);
      g.fillStyle = "#4a2b14"; g.beginPath(); g.moveTo(x + 18, top - 50); g.lineTo(x + 42, top - 64); g.lineTo(x + 66, top - 50); g.fill();
    }
    if (b.roof === "antena") {
      g.strokeStyle = "#94a3b8"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w - 40, top); g.lineTo(x + w - 40, top - 56);
      for (const [y, l] of [[-46, 12], [-34, 18], [-22, 24]]) { g.moveTo(x + w - 40 - l / 2, top + y); g.lineTo(x + w - 40 + l / 2, top + y); }
      g.stroke(); g.fillStyle = "#ef4444"; g.beginPath(); g.arc(x + w - 40, top - 58, 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#334155"; g.fillRect(x + 40, top - 14, 34, 14);
    }
    if (b.roof === "aire") { g.fillStyle = "#64748b"; g.fillRect(x + w - 80, top - 22, 44, 22); g.strokeStyle = "#1e293b"; g.lineWidth = 2; g.beginPath(); g.arc(x + w - 58, top - 11, 7, 0, Math.PI * 2); g.stroke(); }
  }
  for (const wi of WIN) {   // ventanas (apagadas)
    const b = BUILDINGS[wi.b], x = wi.x - wi.w / 2, y = wi.y - wi.h / 2;
    g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(x - 2, y - 1, wi.w + 6, wi.h + 6);
    g.fillStyle = b.trim; g.fillRect(x - 3, y - 3, wi.w + 6, wi.h + 6);
    gr = g.createLinearGradient(0, y, 0, y + wi.h); gr.addColorStop(0, "#1e2a4a"); gr.addColorStop(1, "#0b1226");
    g.fillStyle = gr; g.fillRect(x, y, wi.w, wi.h);
    if (Math.random() < 0.4) { g.fillStyle = ["#be185d", "#0e7490", "#a16207", "#6d28d9"][Math.floor(Math.random() * 4)]; g.globalAlpha = 0.55; g.fillRect(x, y, 7, wi.h); g.fillRect(x + wi.w - 7, y, 7, wi.h); g.globalAlpha = 1; }
    g.strokeStyle = "rgba(255,255,255,0.13)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 6, y + wi.h - 4); g.lineTo(x + wi.w - 10, y + 4); g.stroke();
    g.fillStyle = b.trim; g.fillRect(wi.x - 1, y, 2, wi.h); g.fillRect(x, wi.y - 1, wi.w, 2);   // cruz de la ventana
    g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(x - 5, y + wi.h + 3, wi.w + 10, 3); g.fillStyle = b.trim; g.fillRect(x - 5, y + wi.h + 1, wi.w + 10, 3);   // alféizar
    if (wi.k > 0 && Math.random() < 0.3) for (let i = 0; i < 3; i++) { g.fillStyle = ["#f43f5e", "#facc15", "#a855f7"][i]; g.beginPath(); g.arc(x + 8 + i * 8, y + wi.h - 1, 3, 0, Math.PI * 2); g.fill(); }   // macetas
    if (wi.k === 0 && b.awning) {   // toldos de las tiendas
      for (let i = 0; i < 5; i++) { g.fillStyle = b.awning[i % 2]; g.beginPath(); g.moveTo(x - 6 + i * 8.8, y - 9); g.lineTo(x - 6 + (i + 1) * 8.8, y - 9); g.lineTo(x - 6 + (i + 1) * 8.8 + 2, y + 1); g.lineTo(x - 6 + i * 8.8 + 2, y + 1); g.fill(); }
    }
  }
  gr = g.createLinearGradient(0, FB.ground - 80, 0, FB.ground); gr.addColorStop(0, "rgba(120,80,150,0)"); gr.addColorStop(1, "rgba(150,100,160,0.24)");
  g.fillStyle = gr; g.fillRect(0, FB.ground - 80, W, 80);   // bruma al pie de los edificios
  for (const lx of [234, 480, 726]) {   // farolas
    g.fillStyle = "#1f2937"; g.fillRect(lx - 2, FB.ground - 74, 4, 74); g.fillRect(lx - 2, FB.ground - 76, 12, 3);
    gr = g.createRadialGradient(lx + 8, FB.ground - 70, 2, lx + 8, FB.ground - 70, 40); gr.addColorStop(0, "rgba(254,243,199,0.5)"); gr.addColorStop(1, "rgba(254,243,199,0)");
    g.fillStyle = gr; g.fillRect(lx - 34, FB.ground - 110, 84, 84);
    g.fillStyle = "#fef3c7"; g.beginPath(); g.arc(lx + 8, FB.ground - 70, 4, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "#4b5563"; g.fillRect(0, FB.ground, W, 6);   // acera
  g.fillStyle = "#9ca3af"; g.fillRect(0, FB.ground, W, 2);
});
const STREET = mk(W, H - FB.ground - 6, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#2a2d38"); gr.addColorStop(1, "#14161d");
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, 0, w, 5);
  g.fillStyle = "rgba(250,204,21,0.45)"; for (let x = 10; x < w; x += 70) g.fillRect(x, h * 0.48, 38, 4);   // línea discontinua
  g.fillStyle = "rgba(255,255,255,0.05)"; for (let i = 0; i < 160; i++) g.fillRect(rand(0, w), rand(6, h), 2, 2);
});
const FLAME = Array.from({ length: 8 }, (_, i) => mk(56, 84, (g) => {
  const ph = (i / 8) * Math.PI * 2, s = (a, f = 1, o = 0) => Math.sin(ph * f + o) * a;
  const tear = (x, r, h, sw) => { g.beginPath(); g.moveTo(x - r, 80 - r); g.quadraticCurveTo(x - r, 80 - h * 0.5, x + sw, 80 - h); g.quadraticCurveTo(x + r, 80 - h * 0.5, x + r, 80 - r); g.arc(x, 80 - r, r, 0, Math.PI); g.closePath(); g.fill(); };
  let gr = g.createLinearGradient(0, 80, 0, 0); gr.addColorStop(0, "#dc2626"); gr.addColorStop(0.55, "rgba(234,88,12,0.9)"); gr.addColorStop(1, "rgba(153,27,27,0)");
  g.fillStyle = gr; tear(28 + s(2), 20, 74 + s(6, 2), s(7, 1, 1)); tear(15 + s(2, 1, 2), 11, 50 + s(9, 1, 3), s(6, 2, 2)); tear(41 + s(2, 1, 4), 11, 54 + s(9, 1, 5), s(6, 1, 3));
  gr = g.createLinearGradient(0, 80, 0, 20); gr.addColorStop(0, "#fb923c"); gr.addColorStop(0.6, "#f97316"); gr.addColorStop(1, "rgba(249,115,22,0)");
  g.fillStyle = gr; tear(28 + s(2, 1, 1), 15, 58 + s(6, 2, 2), s(6, 1, 2));
  gr = g.createLinearGradient(0, 80, 0, 36); gr.addColorStop(0, "#fffbeb"); gr.addColorStop(0.5, "#fde047"); gr.addColorStop(1, "rgba(253,224,71,0)");
  g.fillStyle = gr; tear(28 + s(1.5, 1, 3), 9, 38 + s(5, 2, 4), s(4, 1, 4));
}));
const softDot = (c0, c1) => mk(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, c0); gr.addColorStop(0.55, c1); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const SMOKE = softDot("rgba(38,38,46,0.7)", "rgba(38,38,46,0.3)");
const STEAM = softDot("rgba(241,245,249,0.75)", "rgba(241,245,249,0.25)");
const GLOW = softDot("rgba(253,186,116,0.55)", "rgba(239,68,68,0.2)");
const SOOT = mk(48, 72, (g) => { g.translate(24, 44); g.scale(1, 1.6); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 22); gr.addColorStop(0, "rgba(12,8,8,0.9)"); gr.addColorStop(1, "rgba(12,8,8,0)"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill(); });
const TRUCK = mk(TRUCK_W, TRUCK_H, (g) => {   // mirando a la derecha
  g.fillStyle = "rgba(0,0,0,0.4)"; g.beginPath(); g.ellipse(95, 78, 92, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#991b1b"; rr(g, 4, 26, 134, 46, 6); g.fill();
  g.fillStyle = "#dc2626"; rr(g, 4, 26, 134, 30, 6); g.fill();
  g.fillStyle = "rgba(255,255,255,0.2)"; rr(g, 8, 28, 126, 7, 3); g.fill(); g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(6, 64, 130, 8);   // brillo y sombra de la carrocería
  g.fillStyle = "#dc2626"; g.beginPath(); g.moveTo(136, 72); g.lineTo(136, 20); g.lineTo(166, 20); g.lineTo(184, 46); g.lineTo(186, 72); g.closePath(); g.fill();
  g.fillStyle = "#991b1b"; g.fillRect(136, 56, 50, 16);
  g.fillStyle = "#bae6fd"; g.beginPath(); g.moveTo(143, 26); g.lineTo(163, 26); g.lineTo(176, 44); g.lineTo(143, 44); g.closePath(); g.fill();
  g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(146, 29, 4, 12);
  g.fillStyle = "#f8fafc"; g.fillRect(4, 55, 182, 5);
  g.strokeStyle = "rgba(0,0,0,0.28)"; g.lineWidth = 2; g.beginPath(); for (const x of [70, 104]) { g.moveTo(x, 30); g.lineTo(x, 70); } g.stroke();
  g.fillStyle = "#cbd5e1"; g.fillRect(8, 11, 124, 3); g.fillRect(8, 19, 124, 3); for (let x = 12; x < 130; x += 10) g.fillRect(x, 11, 2, 10);
  g.fillStyle = "#64748b"; g.fillRect(22, 22, 4, 5); g.fillRect(112, 22, 4, 5);
  g.fillStyle = "#334155"; g.fillRect(142, 15, 22, 5);
  g.fillStyle = "#fde68a"; g.fillRect(181, 50, 5, 6); g.fillStyle = "#e5e7eb"; g.fillRect(176, 64, 12, 6);
  for (const x of [44, 150]) { g.fillStyle = "#0f172a"; g.beginPath(); g.arc(x, 70, 13, 0, Math.PI * 2); g.fill(); g.fillStyle = "#9ca3af"; g.beginPath(); g.arc(x, 70, 5, 0, Math.PI * 2); g.fill(); }
});
const SKY_GLOW = (() => { const gr = ctx.createLinearGradient(0, 60, 0, FB.ground); gr.addColorStop(0, "rgba(249,115,22,0)"); gr.addColorStop(1, "rgba(249,115,22,1)"); return gr; })();

// --- Ayudas ---
const truckPos = (id) => {   // camión de cada jugador (abajo en su esquina); con el vídeo «mini» a la izquierda, J1 se aparta
  const miniLeft = state.input === "camera" && cam.camReady && settings.videoMode === "mini";
  return id ? { x: W - 6 - TRUCK_W, y: H - TRUCK_H - 4, flip: true } : { x: miniLeft ? 244 : 6, y: H - TRUCK_H - 4, flip: false };
};
const reelOf = (id) => { const t = truckPos(id); return { x: t.flip ? t.x + TRUCK_W - 40 : t.x + 40, y: t.y + 42 }; };
function videoHole() {   // hueco de la calle donde render.js ya pintó el vídeo (para no taparlo)
  if (state.input !== "camera" || !cam.camReady || video.readyState < 2) return null;
  if (settings.videoMode === "fondo") return { x: 276, y: 311, w: 408, h: 240 };   // = caja «band» (H·0.42 de alto, 16:9, centrada abajo)
  if (settings.videoMode === "mini") { const vw = video.videoWidth || 16, vh = video.videoHeight || 9, bh = Math.round(220 * vh / vw); return { x: 10, y: H - 30 - bh, w: 224, h: bh + 4 }; }
  return null;
}
// Manos juntas = sujeta la boquilla. Con cámara también vale que las muñecas reales (sin amplificar) estén cerca.
// Histéresis: una vez unidas cuesta más separarlas (was = ya estaban unidas); ef = manos efectivas (con tolerancia a parpadeos)
function joined(p, ef, was) {
  const [L, R] = ef, k = was ? 1.6 : 1;
  if (!L || !R) return false;
  if (hyp(L.x - R.x, L.y - R.y) < (2 * handR(p) + 24) * k) return true;
  const raw = state.input === "camera" ? p.raw : null, a = raw && raw[LM.L_WR], b = raw && raw[LM.R_WR];
  return !!(a && b && a.v > 0.3 && b.v > 0.3 && hyp(a.x - b.x, a.y - b.y) < 0.85 * k * (p.shoulderW || 100));
}
// Punto de mira: altura = altura de las manos en la franja (en modo prueba, la del ratón/teclado sin recortar);
// X = la de las manos, ampliada alrededor del cuerpo para llegar a toda la calle con poco movimiento
function aimOf(p, hx, hy) {
  const B = HAND_BAND;
  let v = state.input === "test" ? ((p.id ? test.ky : test.my) - B.src0) / (B.src1 - B.src0) : (hy - B.y0) / (B.y1 - B.y0);
  v = clamp((v - 0.05) / 0.85, 0, 1);
  const cx = state.input === "camera" && p.center !== null ? p.center : hx;
  return { x: clamp(cx + (hx - cx) * (state.input === "camera" ? FB.ampX : 1), 14, W - 14), y: FB.aimTop + v * (FB.aimBot - FB.aimTop) };
}
// Tiro parabólico que cae justo en (tx, ty)
function launch(x0, y0, tx, ty) {
  const dx = tx - x0, dy = ty - y0, T = clamp(0.42 + hyp(dx, dy) / 1500, 0.45, 1.05);
  return { vx: dx / T, vy: dy / T - 0.5 * FB.grav * T, T };
}
const onFacade = (x, y) => BUILDINGS.some((b) => x > b.x && x < b.x + b.w && y > b.top && y < FB.ground);
const spreadDelay = (wi) => rand(5, 8) * (1 - 0.4 * prog()) / sideSlow(wi.x);
function ignite(i, f0 = 0.28, cat = false) {
  const S = state.fire, w = S.win[i], wi = WIN[i];
  Object.assign(w, { on: true, f: f0, maxF: f0, wet: 0, spreadT: spreadDelay(wi), contrib: [0, 0], cat: cat ? 1 : 0, catFull: 0, born: 0.5 });
}
function pickWindow(side) {   // ventana sin fuego en una mitad (-1 = cualquiera)
  const S = state.fire, ok = (i) => !S.win[i].on && (side < 0 || (WIN[i].x < W / 2) === (side === 0));
  let c = WIN.map((_, i) => i).filter(ok);
  if (!c.length) c = WIN.map((_, i) => i).filter((i) => !S.win[i].on);
  return c.length ? c[Math.floor(Math.random() * c.length)] : -1;
}
function nextSide() {   // con 2 jugadores, alterna la mitad (si con cámara falta uno, todo al que está)
  const S = state.fire;
  if (SOLO()) return -1;
  S.side = 1 - S.side;
  if (state.input === "camera" && !players[S.side].active && players[1 - S.side].active) return 1 - S.side;
  return S.side;
}
function puff(x, y, steam, r = rand(10, 16)) {
  const S = state.fire;
  if (S.puffs.length >= FB.maxPuffs) return;
  S.puffs.push({ x, y, vx: rand(-12, 12), vy: steam ? rand(-70, -40) : rand(-55, -30), r, gr: steam ? 34 : 22, life: steam ? rand(0.6, 1.0) : rand(1.6, 2.4), max: 0, steam });
  S.puffs[S.puffs.length - 1].max = S.puffs[S.puffs.length - 1].life;
}
function splash(x, y, n, up = 1) {
  const S = state.fire;
  for (let i = 0; i < n && S.splash.length < FB.maxSplash; i++) S.splash.push({ x, y, vx: rand(-110, 110), vy: rand(-170, -40) * up, life: rand(0.25, 0.5) });
}
function extinguish(i, lastPid) {
  const S = state.fire, w = S.win[i], wi = WIN[i], playing = state.mode === "playing";
  const c = w.contrib, mainId = SOLO() ? 0 : c[0] === c[1] ? lastPid : c[0] > c[1] ? 0 : 1, main = players[mainId], other = players[1 - mainId];
  w.on = false; w.f = 0; w.drip = 1.8; w.wet = 2.5;
  for (let k = 0; k < 6; k++) puff(wi.x + rand(-14, 14), wi.y - rand(0, 20), true, rand(12, 20));
  sfx.pass();
  if (playing) {
    const pts = w.maxF > 0.7 ? 3 : 2;
    addScore(main, pts); inc(main, "fuegos"); popup(wi.x, wi.y - 34, `+${pts}`, main.color, 20);
    if (!SOLO() && c[1 - mainId] >= 0.3 * (c[0] + c[1])) { addScore(other, 1); inc(other, "ayudas"); popup(wi.x, wi.y - 54, "+1 ¡equipo!", other.color, 14); }
  }
  if (w.cat) {   // ¡gatito rescatado! salta al camión de quien lo salvó
    w.cat = 0; sfx.heart();
    if (playing) { addScore(main, 5); inc(main, "gatos"); popup(wi.x, wi.y - 74, "🐱 ¡Gatito a salvo! +5", "#fde047", 20); }
    const r = reelOf(SOLO() ? 0 : mainId);
    S.cats.push({ x: wi.x, y: wi.y, vx: (r.x - wi.x) / 1.3, vy: -260, t: 0 });
  }
}
function hit(d) {   // la gota llega a su destino: fuego (también las llamas que asoman), ventana, fachada o nada
  const S = state.fire, pad = d.kid ? 16 : 8;
  let best = -1, bd = 1e9;
  WIN.forEach((wi, i) => {
    const w = S.win[i], top = wi.y - wi.h / 2 - (w.on ? 26 * w.f : 0);
    if (d.x < wi.x - wi.w / 2 - pad || d.x > wi.x + wi.w / 2 + pad || d.y < top - pad || d.y > wi.y + wi.h / 2 + pad) return;
    const dd = hyp(d.x - wi.x, d.y - wi.y) - (w.on ? 40 : 0);   // prioridad a las que arden
    if (dd < bd) { bd = dd; best = i; }
  });
  if (best >= 0) {
    const w = S.win[best];
    if (!w.on) { w.wet = Math.max(w.wet, 2.5); if (Math.random() < 0.4) splash(d.x, d.y, 1); return true; }   // ventana mojada: el fuego no salta a ella
    const pw = FB.power * (d.kid ? 1.5 : 1);
    w.f -= pw; w.wet = 0.45; w.contrib[d.pid] += pw;
    if (Math.random() < 0.5) splash(d.x, d.y, 2);
    if (Math.random() < 0.18) puff(d.x, d.y - 6, true);
    if (S.sizzle <= 0) { S.sizzle = 0.1; tone(rand(1800, 2600), 0.05, "sawtooth", 0.012, 900); }
    if (w.f <= 0.06) extinguish(best, d.pid);
    return true;
  }
  if (onFacade(d.x, d.y)) { if (Math.random() < 0.4) splash(d.x, d.y, 1); return true; }
  return false;   // por encima del tejado: sigue cayendo
}

export const FireGame = {
  name: "Súper Bombero", emoji: "🚒", hands: "custom", layout: "band",   // vídeo pequeño abajo; la calle arriba
  desc: "Cooperativo: sujetad la manguera con LAS DOS MANOS juntas para que salga el agua y apagad los fuegos de los edificios antes de que se extiendan. Subid o bajad las manos para apuntar más alto o más bajo. Rescatad a los gatitos 🐱 y mojad las ventanas vecinas para frenar las llamas. Si el edificio se quema del todo, ¡perdéis los dos!",
  tip: "Manos juntas = agua · sube o baja las manos para apuntar",
  testHint: "MODO PRUEBA · J1: ratón apunta, CLIC = agua · J2: flechas apuntan, Espacio = agua",
  reset() {
    state.fire = {
      win: WIN.map(() => ({ on: false, f: 0, maxF: 0, wet: 0, spreadT: 0, contrib: [0, 0], cat: 0, catFull: 0, soot: 0, drip: 0, born: 0, seed: Math.random() })),
      drops: [], splash: [], puffs: [], sparks: [], cats: [], hp: 100, heat: 0, spawnT: 4, catT: 14, warnT: 0, sizzle: 0, side: Math.random() < 0.5 ? 0 : 1, lowWarned: false,
      pl: [0, 1].map((id) => ({ press: 0, emit: 0, mode: "none", oneT: 0, nx: 0, ny: 0, ax: homeX(id), ay: 200, ang: -Math.PI / 2, vis: 0, eff: [], hl: [], twoLoss: 0, had: false })),
    };
    for (const side of SOLO() ? [-1, -1] : [0, 1]) { const i = pickWindow(side); if (i >= 0) ignite(i, 0.35); }   // un fuego para cada uno
  },
  update(dt, now, spawning) {
    const S = state.fire, pg = prog(), playing = state.mode === "playing";
    S.sizzle -= dt;
    // --- Aparición de fuegos (y gatitos) ---
    if (spawning) {
      S.spawnT -= dt; S.catT -= dt;
      if (!S.win.some((w) => w.on)) S.spawnT = Math.min(S.spawnT, 1.2);
      if (S.catT <= 0 && !S.win.some((w) => w.cat)) {
        S.catT = rand(16, 24);
        const i = pickWindow(nextSide());
        if (i >= 0) { ignite(i, 0.35, true); popup(WIN[i].x, WIN[i].y - 40, "🐱 ¡Un gatito atrapado!", "#fde047", 18); tone(900, 0.12, "triangle", 0.06, 1300); }
      }
      if (S.spawnT <= 0) {
        const n = pg > 0.6 && Math.random() < 0.35 ? 2 : 1;
        let last = -1;
        for (let k = 0; k < n; k++) { last = pickWindow(nextSide()); if (last >= 0) { ignite(last, pg > 0.5 && Math.random() < 0.3 ? 0.5 : 0.28); burst(WIN[last].x, WIN[last].y, "#fb923c", 10, 160); } }
        tone(150, 0.3, "sawtooth", 0.04, 340);
        S.spawnT = rand(3.6, 5.6) * (1 - 0.55 * pg) * (SOLO() ? 1.3 : 1) / (last >= 0 ? sideSlow(WIN[last].x) : 1);
      }
    }
    // --- Fuegos: crecen, se extienden (mejor hacia arriba) y dañan el edificio ---
    let heat = 0;
    S.win.forEach((w, i) => {
      const wi = WIN[i], sl = sideSlow(wi.x);
      w.drip = Math.max(0, w.drip - dt); w.born = Math.max(0, w.born - dt);
      if (!w.on) { w.wet = Math.max(0, w.wet - dt); return; }
      w.wet -= dt;
      if (w.wet <= 0 && spawning) w.f = Math.min(1, w.f + dt * (0.055 + 0.06 * pg) * sl);
      w.maxF = Math.max(w.maxF, w.f); w.soot = Math.min(1, w.soot + dt * 0.06 * w.f);
      heat += w.f * sl;
      if (spawning && w.f > 0.55 && w.wet <= 0 && (w.spreadT -= dt) <= 0) {
        w.spreadT = spreadDelay(wi);
        const c = wi.nb.filter((j) => !S.win[j].on && S.win[j].wet <= 0);
        if (c.length) {
          let r = Math.random() * c.reduce((s, j) => s + (WIN[j].y < wi.y ? 2.2 : WIN[j].y > wi.y ? 0.5 : 1), 0), j = c[0];
          for (const q of c) { r -= WIN[q].y < wi.y ? 2.2 : WIN[q].y > wi.y ? 0.5 : 1; if (r <= 0) { j = q; break; } }
          ignite(j, 0.25); burst(WIN[j].x, WIN[j].y, "#fb923c", 8, 140); tone(220, 0.2, "sawtooth", 0.03, 440);
        }
      }
      if (Math.random() < dt * (1.2 + 3 * w.f) * (state.lowFx ? 0.5 : 1)) puff(wi.x + rand(-10, 10), wi.y - wi.h / 2 - 10 - 20 * w.f, false, 8 + 8 * w.f);
      if (!state.lowFx && S.sparks.length < 50 && Math.random() < dt * 7 * w.f) S.sparks.push({ x: wi.x + rand(-12, 12), y: wi.y - wi.h / 2 - 8, vx: rand(-25, 25), vy: rand(-120, -55), life: rand(0.6, 1.3), max: 1.3 });
      if (w.cat && w.f > 0.97 && (w.catFull += dt) > 8) { w.cat = 0; popup(wi.x, wi.y - 40, "🐱 ¡Uf! Escapó por el tejado", "#fbbf24", 16); }
    });
    S.heat = heat;
    if (spawning) {
      S.hp -= heat * FB.dmg * dt;
      if (S.hp < 30 && !S.lowWarned) { S.lowWarned = true; popup(W / 2, 140, "⚠️ ¡El edificio no aguanta!", "#f87171", 24); }
      if (S.hp < 30 && (S.warnT -= dt) <= 0) { S.warnT = 2.2; sfx.beep(false); }
      if (S.hp <= 0) {
        S.hp = 0;
        for (const b of BUILDINGS) burst(b.x + b.w / 2, (b.top + FB.ground) / 2, "#f97316", 20, 320);
        state.shake = 0.5; sfx.boom();
        if (playing) { endRound(); return; }
      }
    }
    // --- Bomberos: manos → boquilla, presión, punto de mira y chorro ---
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id);
      // manos efectivas: un parpadeo de h.visible de hasta 0.25 s no suelta la manguera (se usa la última posición)
      const ef = p.hands.map((h, i) => { const q = P.hl[i] || (P.hl[i] = { x: 0, y: 0, t: -9 }); if (h.visible) { q.x = h.x; q.y = h.y; q.t = now; } return now - q.t < 0.25 ? q : null; });
      const vis = ef.filter(Boolean), jn = kid || joined(p, ef, P.mode === "two");
      P.vis = vis.length; P.eff = vis;
      P.twoLoss = vis.length && jn ? 0 : P.twoLoss + dt;
      P.mode = !vis.length ? "none" : jn || (P.mode === "two" && P.twoLoss < 0.3) ? "two" : "one";
      P.oneT = P.mode === "one" ? P.oneT + dt : 0;
      const target = P.mode === "two" ? 1 : P.mode === "one" ? 0.3 : 0;
      P.press += (target - P.press) * (1 - Math.exp(-dt * (target > P.press ? 7 : 12)));
      if (!vis.length) { P.emit = 0; P.had = false; continue; }
      const hs = P.mode === "one" ? [vis.reduce((a, b) => (b.y < a.y ? b : a))] : vis;   // manos separadas: la boquilla cuelga de la más alta
      const hx = hs.reduce((s, h) => s + h.x, 0) / hs.length, hy = hs.reduce((s, h) => s + h.y, 0) / hs.length;
      if (!P.had) { P.nx = hx; P.ny = hy; P.had = true; }   // reaparece: sin salto interpolado
      else { const kn = 1 - Math.exp(-dt * 30); P.nx += (hx - P.nx) * kn; P.ny += (hy - P.ny) * kn; }   // boquilla suavizada
      const a = aimOf(p, P.nx, P.ny), k = 1 - Math.exp(-dt * (12 + Math.min(18, hyp(a.x - P.ax, a.y - P.ay) / 20)));   // más rápido si el salto es grande
      P.ax += (a.x - P.ax) * k; P.ay += (a.y - P.ay) * k;
      const L0 = launch(P.nx, P.ny, P.ax, P.ay); P.ang = Math.atan2(L0.vy, L0.vx);
      if (P.press < 0.08) { P.emit = 0; continue; }
      P.emit += dt * FB.flow * P.press * (kid ? 1.15 : 1);
      const full = P.press > 0.85, sc = full ? 1 : P.press * 0.85, tipX = P.nx + Math.cos(P.ang) * 22, tipY = P.ny + Math.sin(P.ang) * 22, jit = kid ? 14 : 9;
      const Lb = launch(tipX, tipY, P.ax, P.ay);   // trayectoria central (sin dispersión): para dibujar el chorro liso
      while (P.emit >= 1) {
        P.emit--;
        if (S.drops.length >= FB.maxDrops) continue;
        const L = launch(tipX, tipY, P.ax + rand(-jit, jit), P.ay + rand(-jit, jit));
        S.drops.push({ x0: tipX, y0: tipY, x: tipX, y: tipY, vx: L.vx * sc, vy: L.vy * sc, bvx: Lb.vx * sc, bvy: Lb.vy * sc, t: rand(0, 0.015), T: full ? L.T : Infinity, pid: p.id, kid, dead: false });
      }
    }
    // --- Agua: parábola exacta; al llegar al destino moja lo que haya ---
    for (const d of S.drops) {
      d.t += dt;
      const crossed = d.t >= d.T; if (crossed) d.t = d.T;   // al llegar al destino se coloca justo en él (sin pasarse)
      d.x = d.x0 + d.vx * d.t; d.y = d.y0 + d.vy * d.t + 0.5 * FB.grav * d.t * d.t;
      if (crossed) { d.T = Infinity; if (hit(d)) { d.dead = true; continue; } }
      if (d.T === Infinity && (d.y > Math.max(FB.ground, d.y0 + 50) || d.t > 2.5)) { d.dead = true; if (Math.random() < 0.3) splash(d.x, d.y, 1, 0.5); }
      else if (d.x < -30 || d.x > W + 30) d.dead = true;
    }
    S.drops = S.drops.filter((d) => !d.dead);
    for (const q of S.splash) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 700 * dt; q.life -= dt; }
    S.splash = S.splash.filter((q) => q.life > 0);
    for (const q of S.puffs) { q.x += q.vx * dt; q.y += q.vy * dt; q.r += q.gr * dt; q.vx *= 0.99; q.life -= dt; }
    S.puffs = S.puffs.filter((q) => q.life > 0);
    for (const q of S.sparks) { q.x += (q.vx + Math.sin(q.life * 9) * 14) * dt; q.y += q.vy * dt; q.life -= dt; }
    S.sparks = S.sparks.filter((q) => q.life > 0);
    for (const c of S.cats) { c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 700 * dt; }
    S.cats = S.cats.filter((c) => c.t < 1.35);
  },
  draw(now) {
    const S = state.fire;
    if (state.mode === "calib") return;   // en la calibración se ve el vídeo entero (la calle lo taparía)
    ctx.drawImage(SCENE, 0, 0, W, FB.ground + 6);
    ctx.fillStyle = "#fff"; for (const q of TWINK) { ctx.globalAlpha = 0.2 + 0.6 * Math.abs(Math.sin(now * q.f + q.p)); ctx.fillRect(q.x, q.y, q.r, q.r); }
    ctx.globalAlpha = 1;
    if (S.heat > 0.05) { ctx.globalAlpha = Math.min(0.22, S.heat * 0.03); ctx.fillStyle = SKY_GLOW; ctx.fillRect(0, 60, W, FB.ground - 60); ctx.globalAlpha = 1; }   // resplandor del incendio
    if (S.hp < 100) { ctx.fillStyle = `rgba(20,8,6,${(1 - S.hp / 100) * 0.4})`; for (const b of BUILDINGS) ctx.fillRect(b.x, b.top, b.w, FB.ground - b.top); }   // fachada ennegrecida
    // Calle (sin tapar el vídeo)
    const hole = videoHole();
    ctx.save();
    if (hole) { ctx.beginPath(); ctx.rect(0, FB.ground + 6, W, H); ctx.rect(hole.x, hole.y, hole.w, hole.h); ctx.clip("evenodd"); }
    ctx.drawImage(STREET, 0, FB.ground + 6, W, H - FB.ground - 6);
    ctx.restore();
    // Ventanas: hollín, mojadas, interior ardiendo
    S.win.forEach((w, i) => {
      const wi = WIN[i], x = wi.x - wi.w / 2, y = wi.y - wi.h / 2;
      if (w.soot > 0.02) { ctx.globalAlpha = w.soot * 0.75; ctx.drawImage(SOOT, wi.x - 24, y - 52, 48, 72); ctx.globalAlpha = 1; }
      if (w.on) { const fl = 0.75 + 0.25 * Math.sin(now * 17 + w.seed * 9); ctx.fillStyle = `rgba(255,${Math.round(110 + 70 * fl)},40,${0.45 + 0.45 * w.f})`; ctx.fillRect(x, y, wi.w, wi.h); }
      else if (w.wet > 0) { ctx.fillStyle = `rgba(125,211,252,${Math.min(0.35, w.wet * 0.15)})`; ctx.fillRect(x, y, wi.w, wi.h); }
      if (w.drip > 0) { ctx.strokeStyle = `rgba(186,230,253,${w.drip / 1.8 * 0.8})`; ctx.lineWidth = 2; ctx.beginPath(); for (let k = 0; k < 3; k++) { const dx = x + 6 + k * 10, len = 6 + ((now * 40 + k * 13) % 14); ctx.moveTo(dx, y + wi.h + 4); ctx.lineTo(dx, y + wi.h + 4 + len); } ctx.stroke(); }
    });
    // Llamas: resplandor sumado + 1-2 lenguas animadas por ventana
    ctx.globalCompositeOperation = "lighter";
    S.win.forEach((w, i) => { if (!w.on) return; const wi = WIN[i], s = 70 + 90 * w.f; ctx.globalAlpha = 0.35 + 0.45 * w.f; ctx.drawImage(GLOW, wi.x - s / 2, wi.y - 10 - s / 2, s, s); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    S.win.forEach((w, i) => {
      if (!w.on) return;
      const wi = WIN[i], fr = Math.floor(now * 12 + w.seed * 8), pop = 1 + w.born * 0.6, fw = (26 + 34 * w.f) * pop, fh = (36 + 70 * w.f) * pop, base = wi.y + wi.h / 2 + 2;
      if (w.f > 0.5) { const fw2 = fw * 0.7, fh2 = fh * 0.75; ctx.drawImage(FLAME[(fr + 3) % 8], wi.x - 10 - fw2 / 2, base - fh2, fw2, fh2); ctx.drawImage(FLAME[(fr + 5) % 8], wi.x + 10 - fw2 / 2, base - fh2, fw2, fh2); }
      ctx.drawImage(FLAME[fr % 8], wi.x - fw / 2, base - fh, fw, fh);
    });
    S.win.forEach((w, i) => {   // gatitos atrapados (encima de todas las llamas)
      if (!w.cat) return;
      const wi = WIN[i], cy = wi.y + 4 + Math.sin(now * 8) * 2, pulse = 1 + 0.12 * Math.sin(now * 6);
      ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.strokeStyle = "#fde047"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(wi.x, cy, 17 * pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      txt("🐱", wi.x, cy + 8, 22);
      if (Math.sin(now * 2.5 + w.seed * 6) > 0.2) { ctx.fillStyle = "rgba(255,255,255,0.95)"; rrect(wi.x - 28, cy - 46, 56, 19, 8); ctx.fill(); txt("¡MIAU!", wi.x, cy - 32, 12, "#b91c1c", "center", 900); }
    });
    if (S.sparks.length) { ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = "#fdba74"; for (const q of S.sparks) { ctx.globalAlpha = Math.min(1, q.life / q.max * 1.5); ctx.fillRect(q.x - 1.3, q.y - 1.3, 2.6, 2.6); } ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }   // pavesas
    for (const q of S.puffs) { ctx.globalAlpha = Math.min(1, q.life / q.max * 1.6) * (q.steam ? 0.8 : 0.9); ctx.drawImage(q.steam ? STEAM : SMOKE, q.x - q.r, q.y - q.r, q.r * 2, q.r * 2); }
    ctx.globalAlpha = 1;
    for (const c of S.cats) { txt("🐱", c.x, c.y, 24); }
    // Camiones y mangueras
    for (const p of plist()) {
      const t = truckPos(p.id), r = reelOf(p.id), P = S.pl[p.id];
      if (t.flip) { ctx.save(); ctx.translate(t.x + TRUCK_W, t.y); ctx.scale(-1, 1); ctx.drawImage(TRUCK, 0, 0, TRUCK_W, TRUCK_H); ctx.restore(); }
      else ctx.drawImage(TRUCK, t.x, t.y, TRUCK_W, TRUCK_H);
      const on = Math.floor(now * 4) % 2, lx = t.flip ? t.x + TRUCK_W - 153 : t.x + 153;   // sirena
      glow(on ? "#ef4444" : "#3b82f6", 16); ctx.fillStyle = on ? "#ef4444" : "#3b82f6"; ctx.beginPath(); ctx.arc(lx - 5, t.y + 13, 4, 0, Math.PI * 2); ctx.fill();
      glow(on ? "#3b82f6" : "#ef4444", 16); ctx.fillStyle = on ? "#3b82f6" : "#ef4444"; ctx.beginPath(); ctx.arc(lx + 5, t.y + 13, 4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(15,23,42,0.75)"; rrect(t.flip ? t.x + TRUCK_W - 177 : t.x + 143, t.y + 47, 34, 18, 5); ctx.fill();   // placa J1/J2 en la puerta
      txt(`J${p.id + 1}`, t.flip ? t.x + TRUCK_W - 160 : t.x + 160, t.y + 61, 13, p.color, "center", 900);
      const has = P.vis > 0 && state.mode !== "countdown", nx = has ? P.nx - Math.cos(P.ang) * 16 : r.x + (t.flip ? -70 : 70), ny = has ? P.ny - Math.sin(P.ang) * 16 : H - 14;
      ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.quadraticCurveTo((r.x + nx) / 2, Math.min(H - 6, Math.max(r.y, ny) + 70), nx, ny);
      ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 11; ctx.stroke(); ctx.strokeStyle = p.color; ctx.lineWidth = 7; ctx.stroke();
      ctx.strokeStyle = shade(p.color, 0.5); ctx.globalAlpha = 0.5; ctx.lineWidth = 2.2; ctx.stroke(); ctx.globalAlpha = 1;   // brillo de la manguera
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(r.x, r.y, 15, 0, Math.PI * 2); ctx.fill();   // carrete
      ctx.strokeStyle = "rgba(15,23,42,0.6)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, 10, 0, Math.PI * 2); ctx.arc(r.x, r.y, 5, 0, Math.PI * 2); ctx.stroke();
      if (!has) drawNozzle(nx + (t.flip ? -16 : 16), ny, t.flip ? Math.PI : 0, p, null);
    }
    // Agua: estelas (un trazo por jugador) + salpicaduras
    ctx.lineCap = "round";
    for (const p of plist()) {
      const kid = isKid(p.id);
      ctx.beginPath();   // chorro continuo: une las gotas seguidas (en orden de salida) si están cerca
      let prev = null;
      for (const d of S.drops) {
        if (d.pid !== p.id) continue;
        const bx = d.x0 + d.bvx * d.t, by = d.y0 + d.bvy * d.t + 0.5 * FB.grav * d.t * d.t;
        if (prev && hyp(bx - prev.x, by - prev.y) < 48) ctx.lineTo(bx, by); else ctx.moveTo(bx, by);
        prev = { x: bx, y: by };
      }
      ctx.lineJoin = "round";
      if (!state.lowFx) { ctx.globalCompositeOperation = "lighter"; ctx.strokeStyle = "rgba(56,189,248,0.14)"; ctx.lineWidth = kid ? 28 : 21; ctx.stroke(); ctx.globalCompositeOperation = "source-over"; }   // halo del chorro
      ctx.strokeStyle = "rgba(56,189,248,0.45)"; ctx.lineWidth = kid ? 15 : 11; ctx.stroke();
      ctx.strokeStyle = "rgba(224,242,254,0.75)"; ctx.lineWidth = kid ? 5 : 3.5; ctx.stroke();
      ctx.beginPath();   // gotas con estela
      for (const d of S.drops) { if (d.pid !== p.id) continue; const vy = d.vy + FB.grav * d.t; ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.vx * 0.025, d.y - vy * 0.025); }
      ctx.strokeStyle = "rgba(240,249,255,0.9)"; ctx.lineWidth = kid ? 3.5 : 2.5; ctx.stroke();
    }
    ctx.fillStyle = "#bae6fd";
    for (const q of S.splash) { ctx.globalAlpha = Math.min(1, q.life * 3); ctx.beginPath(); ctx.arc(q.x, q.y, 1.4 + q.life * 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // Manos, boquilla y punto de mira
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id);
      if (!P.vis || state.mode === "countdown") continue;
      for (const h of P.eff) { ctx.strokeStyle = p.color; ctx.globalAlpha = 0.55; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h.x, h.y, handR(p) * 0.6, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      drawNozzle(P.nx, P.ny, P.ang, p, P.mode);
      const spraying = P.press > 0.85, rr2 = (kid ? 22 : 15) + (spraying ? Math.sin(now * 14) * 1.5 : Math.sin(now * 3));
      ctx.strokeStyle = p.color; ctx.lineWidth = spraying ? 3 : 2; ctx.globalAlpha = spraying ? 0.95 : 0.45;
      if (!spraying) ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(P.ax, P.ay, rr2, 0, Math.PI * 2);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(P.ax + dx * (rr2 - 5), P.ay + dy * (rr2 - 5)); ctx.lineTo(P.ax + dx * (rr2 + 7), P.ay + dy * (rr2 + 7)); }
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      if (spraying) sparkle(P.ax, P.ay, 7 + Math.sin(now * 12) * 2, "#e0f2fe", 0.85);
      if (P.oneT > 0.5 && Math.floor(now * 3) % 3) {   // aviso centrado en la boquilla, pero siempre dentro del lienzo
        const msg = "🤲 ¡Junta las manos!"; ctx.font = "900 16px system-ui, sans-serif"; const hw = ctx.measureText(msg).width / 2 + 8;
        txt(msg, clamp(P.nx, hw, W - hw), P.ny - 44, 16, p.color, "center", 900);
      }
    }
    // Vida del edificio (+ puntos del equipo)
    const f = S.hp / 100, bw = 250, bx = W / 2 - bw / 2, by = 84;
    panel(bx - 5, by - 5, bw + 10, 24, 9, "rgba(26,32,62,0.92)", "rgba(8,10,24,0.92)", "rgba(255,255,255,0.15)");
    ctx.fillStyle = "rgba(255,255,255,0.12)"; rrect(bx, by, bw, 14, 6); ctx.fill();
    ctx.fillStyle = f > 0.5 ? "#4ade80" : f > 0.3 ? "#fbbf24" : Math.floor(now * 4) % 2 ? "#f87171" : "#b91c1c"; rrect(bx, by, Math.max(4, bw * f), 14, 6); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.28)"; rrect(bx + 1, by + 1, Math.max(3, bw * f - 2), 5, 3); ctx.fill();
    const label = `🏢 EDIFICIO ${Math.ceil(S.hp)}%${SOLO() ? "" : ` · EQUIPO ${players[0].score + players[1].score} pts`}`;
    ctx.font = "800 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.65)"; ctx.strokeText(label, W / 2, by + 11);
    ctx.fillStyle = "#fff"; ctx.fillText(label, W / 2, by + 11);
  },
  stat: (p) => `${G(p, "fuegos")} fuegos apagados${G(p, "gatos") ? ` · ${G(p, "gatos")} 🐱 rescatados` : ""}${G(p, "ayudas") ? ` · ${G(p, "ayudas")} ayudas` : ""}`,
  overTitle() {
    const S = state.fire, t = SOLO() ? players[0].score : players[0].score + players[1].score, who = SOLO() ? "" : "Equipo ";
    return S.hp > 0 ? `🚒 ¡Edificio salvado (${Math.ceil(S.hp)}%)! · ${who}${t} pts` : `🔥 El edificio se quemó · ${who}${t} pts`;
  },
};
// Boquilla de latón con los guantes (mode: "two" = sujetada con las dos manos, "one" = con una, null = en el suelo)
function drawNozzle(x, y, ang, p, mode) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = "#0f172a"; rrect(-20, -8, 44, 16, 5); ctx.fill();
  ctx.fillStyle = p.color; rrect(-18, -6, 14, 12, 3); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(18, -4); ctx.lineTo(24, -3); ctx.lineTo(24, 3); ctx.lineTo(18, 4); ctx.lineTo(-4, 6); ctx.closePath(); ctx.clip(); vgrad(-4, -6, 28, 12, "#fde68a", "#9a6b0c"); ctx.restore();
  ctx.fillStyle = "#fde68a"; ctx.fillRect(-2, -5, 18, 2);
  if (mode) {
    ctx.fillStyle = "#facc15"; ctx.strokeStyle = "#78350f"; ctx.lineWidth = 2;
    for (const gx of mode === "two" ? [-12, 6] : [-8]) { ctx.beginPath(); ctx.ellipse(gx, 0, 8, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}
