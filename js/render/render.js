// Render de cada frame: fondo, jugadores, efectos, marcador, calibración y cuenta atrás.
import { CONFIG, H, LM, RS, SKELETON, W } from "../config.js";
import { hyp, rand } from "../core/utils.js";
import { ctx, video } from "../core/dom.js";
import { handR, isKid, settings, SOLO } from "../core/settings.js";
import { players, plist, state } from "../core/state.js";
import { perf, PERF_ORDER, perfIndex } from "../core/perf.js";
import { glow, rrect, txt } from "./draw.js";
import { cam, camMap } from "../input/camera.js";
import { handBand } from "../input/tracking.js";
import { game } from "../games/index.js";
import { auto } from "../ui/auto.js";

// =============================================================================
// 14. RENDER
// =============================================================================
const vignette = (() => {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,10,0.38)");
  return g;
})();
const bgGrad = (() => {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b1230"); g.addColorStop(1, "#05070f");
  return g;
})();

export const VIDEO_MODES = ["fondo", "mini", "oculto"];   // "fondo" = automático: decide el `layout` del juego
const haveVideo = () => cam.camReady && video.readyState >= 2 && state.input === "camera";
// Modo efectivo del vídeo: el del usuario ("mini"/"oculto") manda; con "fondo", el `layout` del juego
// ("band" → "band", "monitor" → "monitor", si no "fondo"). En calibración siempre entero.
function videoLayout() {
  if (state.mode === "calib") return "fondo";
  if (settings.videoMode !== "fondo") return settings.videoMode;
  const l = game().layout; return l === "band" || l === "monitor" ? l : "fondo";
}
// Monitor ("monitor"): abajo en el centro con 2 jugadores (entre sus zonas), a la izquierda en solitario; el juego
// puede fijarlo con `monitorAt`: "left", "center" o una X (o una función que devuelva una de ellas).
const MON = { w: 240, h: 135 };
function monitorX() {
  if (!haveVideo() || videoLayout() !== "monitor") return null;
  const m = game().monitorAt, at = (typeof m === "function" ? m() : m) ?? (SOLO() ? "left" : "center");
  return at === "left" ? 12 : at === "center" ? (W - MON.w) / 2 : at;
}
const boxed = () => haveVideo() && (videoLayout() === "band" || videoLayout() === "monitor");   // esqueleto dentro de la caja

function drawSkeleton(p, pts, X, Y, k, top) {   // esqueleto del tren superior (X/Y: coordenadas de camMap → pantalla; k: escala; top: tope de la etiqueta)
  const bones = () => {
    ctx.beginPath();
    for (const [a, b] of SKELETON) {
      if (pts[a].v < 0.3 || pts[b].v < 0.3) continue;
      ctx.moveTo(X(pts[a].x), Y(pts[a].y)); ctx.lineTo(X(pts[b].x), Y(pts[b].y));
    }
    ctx.stroke();
  };
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.globalAlpha = 0.5; ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.lineWidth = Math.max(4, 7 * k); bones();   // contorno oscuro: se lee sobre cualquier fondo
  ctx.globalAlpha = 0.55 + (k < 1 ? 0.3 : 0); ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(2, 3.5 * k); bones();
  for (const i of [11, 12, 13, 14, 15, 16]) {
    if (pts[i].v < 0.3) continue;
    const jx = X(pts[i].x), jy = Y(pts[i].y), jr = Math.max(2.5, (i > 14 ? 5.5 : 4) * k);
    ctx.globalAlpha = 0.9; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(jx, jy, jr * 0.4, 0, Math.PI * 2); ctx.fill();
  }
  const n = pts[LM.NOSE], nx = X(n.x), ny = Math.max(top, Y(n.y) - 46 * k);   // etiqueta sobre la cabeza
  ctx.globalAlpha = 1; ctx.font = `800 ${k < 1 ? 12 : 15}px system-ui, sans-serif`; ctx.textAlign = "center";
  const tw = ctx.measureText(`J${p.id + 1}`).width + 14, th = k < 1 ? 16 : 20;
  ctx.fillStyle = "rgba(10,14,32,0.7)"; rrect(nx - tw / 2, ny - th + 4, tw, th, th / 2); ctx.fill();
  ctx.strokeStyle = p.color; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = p.color; ctx.fillText(`J${p.id + 1}`, nx, ny);
}
// Caja con el vídeo en espejo (recortado para llenarla) y el esqueleto de cada jugador alineado con él.
// (bx, by, bw, bh): zona del vídeo; ext: lo que el marco sigue por debajo (pegado al borde inferior).
function drawVideoBox(bx, by, bw, bh, r, alpha, ext = 0) {
  const m = camMap(), vw = video.videoWidth || 16, vh = video.videoHeight || 9, s = Math.max(bw / vw, bh / vh), dw = vw * s, dh = vh * s;
  const ox = bx + (bw - dw) / 2, oy = by + (bh - dh) / 2, k = dw / m.dw;
  ctx.save(); rrect(bx, by, bw, bh + ext, r); ctx.clip();
  ctx.fillStyle = "#05070f"; ctx.fillRect(bx, by, bw, bh + ext);
  ctx.globalAlpha = alpha; ctx.save(); ctx.translate(ox + dw, oy); ctx.scale(-1, 1); ctx.drawImage(video, 0, 0, dw, dh); ctx.restore();
  ctx.globalAlpha = 1; ctx.fillStyle = "rgba(6,10,26,0.35)"; ctx.fillRect(bx, by, bw, bh + ext);
  const X = (x) => ox + (x - m.ox) * k, Y = (y) => oy + (y - m.oy) * k;
  if (!SOLO()) { ctx.setLineDash([6, 8]); ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(W / 2), by); ctx.lineTo(X(W / 2), by + bh + ext); ctx.stroke(); ctx.setLineDash([]); }   // mitad de cada jugador
  for (const p of plist()) if (p.raw) drawSkeleton(p, p.raw, X, Y, k, by + 14);
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; rrect(bx, by, bw, bh + ext, r); ctx.stroke();
}
function drawBackground() {
  ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, W, H);
  const hv = haveVideo(), mode = videoLayout();
  if (hv && mode === "fondo") {
    const m = camMap();
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);            // espejo (equivalente a scaleX(-1))
    ctx.drawImage(video, m.ox, m.oy, m.dw, m.dh);
    ctx.restore();
    ctx.fillStyle = "rgba(6,10,26,0.58)"; ctx.fillRect(0, 0, W, H);
  } else {
    ctx.strokeStyle = "rgba(120,140,220,0.07)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 60) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y <= H; y += 60) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
  if (hv && mode === "mini") {   // ventanita con la cámara (abajo a la izquierda, sobre los fps)
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9, bw = 220, bh = Math.round(bw * vh / vw), bx = 12, by = H - 28 - bh;
    ctx.save(); ctx.globalAlpha = 0.9; ctx.translate(bx + bw, by); ctx.scale(-1, 1); ctx.drawImage(video, 0, 0, bw, bh); ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
  }
  // Zonas de cada jugador (tinte sutil) y línea central — no en solitario
  if (!SOLO()) {
  ctx.fillStyle = "rgba(34,211,238,0.035)"; ctx.fillRect(0, 0, W / 2, H);
  ctx.fillStyle = "rgba(244,114,182,0.035)"; ctx.fillRect(W / 2, 0, W / 2, H);
  ctx.save();
  ctx.setLineDash([8, 10]); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W / 2, 70); ctx.lineTo(W / 2, H); ctx.stroke();
  ctx.restore();
  if (settings.game !== "carrera" && monitorX() !== 12) {   // (un monitor a la izquierda taparía «ZONA J1»)
    ctx.font = "700 12px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = "rgba(34,211,238,0.45)"; ctx.fillText("ZONA J1", W / 4, H - 32);
    ctx.fillStyle = "rgba(244,114,182,0.45)"; ctx.fillText("ZONA J2", (W * 3) / 4, H - 32);
  }
  }
  // Caja de vídeo (detrás de la escena del juego): "band" abajo en el centro, pegada al borde; "monitor" pequeño (ver monitorX)
  if (hv && mode === "band") { const bh = Math.round(H * 0.42), bw = Math.round(bh * 16 / 9); drawVideoBox((W - bw) / 2, H - bh, bw, bh, 16, 0.85, 16); }
  if (hv && mode === "monitor") drawVideoBox(monitorX(), H - 28 - MON.h, MON.w, MON.h, 10, 0.9);
  if (!state.lowFx && !(hv && mode === "fondo")) { ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H); }   // viñeta: da profundidad a los fondos sin vídeo
  if (settings.game === "pelotas") {   // suelo "peligroso"
    const fg = ctx.createLinearGradient(0, H - 26, 0, H);
    fg.addColorStop(0, "rgba(248,113,113,0)"); fg.addColorStop(1, "rgba(248,113,113,0.22)");
    ctx.fillStyle = fg; ctx.fillRect(0, H - 26, W, 26);
  }
}

function drawSword(h, color) {
  // Estela
  const tr = h.trail;
  if (tr.length > 1) {
    ctx.lineCap = "round"; ctx.strokeStyle = color;
    for (let i = 1; i < tr.length; i++) {
      const k = i / tr.length;
      ctx.globalAlpha = k * 0.55; ctx.lineWidth = 2 + k * 12;
      ctx.beginPath(); ctx.moveTo(tr[i - 1].x, tr[i - 1].y); ctx.lineTo(tr[i].x, tr[i].y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const L = CONFIG.BLADE_LEN;
  ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(Math.atan2(h.dy, h.dx));
  ctx.fillStyle = "#5b3a1e"; ctx.fillRect(-24, -5, 26, 10);        // empuñadura
  ctx.fillStyle = color; ctx.fillRect(-2, -15, 8, 30);              // guarda
  const gr = ctx.createLinearGradient(0, -7, 0, 7);
  gr.addColorStop(0, "#cbd5e1"); gr.addColorStop(0.5, "#ffffff"); gr.addColorStop(1, "#94a3b8");
  glow(color, 12);
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(L - 20, -6); ctx.lineTo(L, 0); ctx.lineTo(L - 20, 6); ctx.lineTo(6, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawPlayers(now) {
  const style = game().hands, inBox = boxed(), band = handBand();
  for (const p of plist()) {
    if (p.landmarks && state.input === "camera" && !inBox) drawSkeleton(p, p.landmarks, (x) => x, (y) => y, 1, 84);   // (con caja de vídeo, va dentro)
    const [L, R] = p.hands;
    if (style === "sword") { for (const h of p.hands) if (h.visible) drawSword(h, p.color); continue; }
    if (style === "none" && state.input === "camera") continue;   // (carrera: sólo esqueleto)
    if (style === "custom") continue;   // el juego dibuja sus propias manos (p. ej. sables de Cortes al Ritmo)
    if (p.holding && L.visible && R.visible) {
      ctx.strokeStyle = p.color; ctx.lineWidth = 4; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.lineTo(R.x, R.y); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const h of p.hands) {
      if (!h.visible) continue;
      const speed = Math.min(1, hyp(h.vx, h.vy) / 1500), HR = handR(p);
      if (speed > 0.2) {   // estela de movimiento
        ctx.strokeStyle = p.color; ctx.globalAlpha = speed * 0.5; ctx.lineWidth = HR * 0.8; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x - h.vx * 0.045, h.y - h.vy * 0.045); ctx.stroke();
      }
      const gr = ctx.createRadialGradient(h.x, h.y, HR * 0.15, h.x, h.y, HR);   // cuerpo de la mano: centro más claro
      gr.addColorStop(0, p.color); gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 0.28 + speed * 0.3; ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(h.x, h.y, HR, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.arc(h.x, h.y, HR, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = p.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(h.x, h.y, HR, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(h.x, h.y, 5, 0, Math.PI * 2); ctx.fill();
      if (h.fingers && !band) {   // puntas de los dedos (en "band" la mano está desplazada a la franja: no cuadrarían)
        ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.85;
        for (const t of h.fingers.tips) { ctx.beginPath(); ctx.arc(t.x, t.y, 3, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      if (h.grab) {      // mano cerrada / pinza: anillo que se encoge al cogerla
        const t = Math.min(1, (performance.now() / 1000 - h.grabT) / 0.15);
        ctx.fillStyle = p.color; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(h.x, h.y, HR * (1.1 - 0.38 * t), 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        txt(h.fingers && h.fingers.pinch && !h.fingers.closed ? "🤏" : "✊", h.x, h.y + 7, 18);
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawEffects() {
  if (!state.lowFx) ctx.globalCompositeOperation = "lighter";   // brillo aditivo
  for (const q of state.particles) {
    const a = Math.max(0, q.life / q.max); ctx.globalAlpha = a; ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.4 + 0.6 * a), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1; ctx.textAlign = "center";
  for (const t of state.popups) {
    ctx.globalAlpha = Math.min(1, t.life * 2);
    ctx.font = `800 ${t.size}px system-ui, sans-serif`;
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,0.6)"; ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

function drawHUD() {
  if (SOLO()) {   // en solitario: a la derecha, el récord de este juego
    const rec = settings.records[settings.game] || 0, me = players[0].score, w = 210, h = 52, x = W - w - 14, y = 12;
    ctx.fillStyle = "rgba(10,14,32,0.78)"; rrect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 2; rrect(x, y, w, h, 12); ctx.stroke();
    txt(me > rec && rec > 0 ? "🏆 ¡NUEVO RÉCORD!" : "🏆 Récord", x + w - 14, y + 19, 13, "#fbbf24", "right", 700);
    txt(String(Math.max(rec, me > rec && rec > 0 ? me : rec)), x + w - 14, y + 45, 26, "#fff", "right", 800);
  }
  (SOLO() ? [players[0]] : players).forEach((p, i) => {
    const w = 210, h = 52, x = i === 0 ? 14 : W - w - 14, y = 12;
    ctx.fillStyle = "rgba(10,14,32,0.78)"; rrect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = p.color; ctx.globalAlpha = p.active ? 1 : 0.35; ctx.lineWidth = 2; rrect(x, y, w, h, 12); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.textAlign = i === 0 ? "left" : "right";
    const tx = i === 0 ? x + 14 : x + w - 14;
    ctx.fillStyle = p.color; ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText(`${isKid(p.id) ? "🧒 " : ""}${p.name}${p.active ? "" : " · no detectado"}`, tx, y + 19);
    ctx.fillStyle = "#fff"; ctx.font = "800 26px system-ui, sans-serif";
    ctx.fillText(String(p.score), tx, y + 45);
  });
  const t = Math.ceil(state.roundLeft), mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, "0");
  ctx.fillStyle = "rgba(10,14,32,0.78)"; rrect(W / 2 - 60, 12, 120, 46, 10); ctx.fill();
  ctx.textAlign = "center";
  const hc = game().hudCenter?.();
  if (hc) { ctx.font = "800 17px system-ui, sans-serif"; ctx.fillStyle = hc.color || "#fff"; ctx.fillText(hc.text, W / 2, 38); }
  else {
    ctx.font = "800 24px system-ui, sans-serif";
    ctx.fillStyle = t <= 10 && state.mode === "playing" ? "#f87171" : "#fff";
    ctx.fillText(`${mm}:${ss}`, W / 2, 40);
  }
  ctx.font = "600 10px system-ui, sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillText(`${game().emoji} ${game().name.toUpperCase()}`, W / 2, 53);
  ctx.textAlign = "left"; ctx.font = "12px ui-monospace, Menlo, monospace"; ctx.fillStyle = "rgba(255,255,255,0.55)";
  const ia = state.input === "camera" && cam.landmarker ? ` · IA ${state.ifps} fps (${cam.modelVariant} ${cam.delegateUsed}${cam.handLm && perf().hands ? " + dedos" : ""}) · ${PERF_ORDER[perfIndex()]}${settings.perf === "auto" ? " (auto)" : ""}` : "";
  ctx.fillText(`${state.fps} fps${ia}`, 12, H - 10);
  if (auto.on) {   // indicador del modo automático
    const left = auto.total ? Math.max(0, auto.total - auto.elapsed) : auto.elapsed, m = Math.floor(left / 60), sec = String(Math.floor(left % 60)).padStart(2, "0");
    txt(`🔁 AUTO · juego ${auto.played + 1} · ${auto.total ? `quedan ${m}:${sec}` : `${m}:${sec} jugados`}`, W / 2, 72, 11, "rgba(253,224,71,0.85)", "center", 800);
  }
  if (state.input === "test") {
    ctx.textAlign = "right"; ctx.fillStyle = "#fbbf24";
    ctx.fillText(game().testHint || "MODO PRUEBA · J1 ratón (clic = 2 manos) · J2 flechas/WASD (Espacio = 2 manos)", W - 12, H - 10);
  }
}

function drawCalib() {
  ctx.fillStyle = "rgba(5,8,20,0.45)"; ctx.fillRect(0, 70, W, H - 70);
  plist().forEach((p, i) => {
    const cx = SOLO() ? W / 2 : i === 0 ? W * 0.25 : W * 0.75;
    const ok = p.active && p.hands[0].visible && p.hands[1].visible;
    ctx.textAlign = "center";
    ctx.fillStyle = p.color; ctx.font = "800 28px system-ui, sans-serif";
    ctx.fillText(p.name.toUpperCase(), cx, 150);
    ctx.font = "600 17px system-ui, sans-serif"; ctx.fillStyle = ok ? "#4ade80" : "rgba(255,255,255,0.75)";
    ctx.fillText(ok ? "✔ Detectado con ambas manos" : p.active ? "Muestra las dos manos…" : SOLO() ? "Colócate delante de la cámara" : `Colócate en la mitad ${i === 0 ? "IZQUIERDA" : "DERECHA"}`, cx, 180);
    if (p.active) {
      const close = p.shoulderW > 230;
      ctx.font = "13px system-ui, sans-serif";
      ctx.fillStyle = close ? "#fbbf24" : "rgba(255,255,255,0.6)";
      ctx.fillText(close ? "Muy cerca: da un paso atrás" : `Alcance ×${p.gain.toFixed(1)}${p.hands.some((h) => h.fingers) ? " · dedos ✓" : cam.handLm ? " · dedos: muestra las palmas" : ""}`, cx, 202);
      // Zona de alcance: aquí le aparecerán los objetivos
      if (p.reach && state.input === "camera") {
        const r = p.reach;
        ctx.strokeStyle = p.color; ctx.globalAlpha = 0.45; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
        ctx.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    // Modo peque: estado o sugerencia (si sus hombros son bastante más estrechos que los del otro)
    const other = players[1 - i];
    const looksKid = !SOLO() && p.active && other.active && p.shoulderW > 0 && p.shoulderW < other.shoulderW * CONFIG.KID_HINT_RATIO;
    ctx.font = "700 14px system-ui, sans-serif";
    if (isKid(p.id)) { ctx.fillStyle = "#4ade80"; ctx.fillText("🧒 Modo peque activado", cx, 122); }
    else if (looksKid) { ctx.fillStyle = "#fbbf24"; ctx.fillText(`¿Es un peque? Pulsa 🧒 Peque J${i + 1} (tecla ${i ? "L" : "K"})`, cx, 122); }
    ctx.strokeStyle = p.color; ctx.globalAlpha = ok ? 0.9 : 0.35; ctx.lineWidth = 3; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.arc(cx, 250, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 55, 300); ctx.lineTo(cx + 55, 300); ctx.lineTo(cx + 40, 420); ctx.lineTo(cx - 40, 420); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 55, 300); ctx.lineTo(cx - 105, 230); ctx.moveTo(cx + 55, 300); ctx.lineTo(cx + 105, 230); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  });
  ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "600 16px system-ui, sans-serif";
  ctx.fillText(SOLO() ? "Modo 1 jugador · colócate en el centro, a 2–3 m de la cámara, con las manos levantadas" : "Cada jugador en su mitad, a 2–3 m de la cámara, con las manos levantadas", W / 2, 462);
  ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = "13px system-ui, sans-serif";
  ctx.fillText("¿No cabéis? Alejaos: con Alcance Auto vuestros brazos se amplían. En Mac, desactiva “Encuadre centrado”.", W / 2, 486);
  ctx.fillText("Empieza solo al detectaros · clic o Espacio para empezar ya", W / 2, 508);
}

function drawCountdown() {
  const n = Math.ceil(state.countdown), frac = state.countdown - Math.floor(state.countdown);
  ctx.fillStyle = "rgba(5,8,20,0.35)"; ctx.fillRect(0, 70, W, H - 70);
  ctx.textAlign = "center"; ctx.fillStyle = "#fff";
  ctx.font = "800 30px system-ui, sans-serif";
  ctx.fillText(`${game().emoji} ${game().name}`, W / 2, 150);
  ctx.font = "16px system-ui, sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText(game().tip, W / 2, 178);
  ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.4 + frac * 0.6;
  ctx.font = `900 ${110 + frac * 50}px system-ui, sans-serif`;
  ctx.fillText(String(n), W / 2, H / 2 + 70);
  ctx.globalAlpha = 1;
}

export function render(now) {
  const sh = state.shake > 0 ? state.shake * 30 : 0;   // temblor de pantalla (bombas)
  ctx.setTransform(RS, 0, 0, RS, rand(-sh, sh) * RS, rand(-sh, sh) * RS);
  drawBackground();
  if (state.mode !== "menu") game().draw(now);
  drawPlayers(now);
  if (state.mode !== "menu") game().drawTop?.(now);   // opcional: lo que el juego quiere por ENCIMA de las manos (p. ej. objetos sujetos)
  drawEffects();
  if (state.mode !== "menu") drawHUD();
  if (state.mode === "calib") drawCalib();
  if (state.mode === "countdown") drawCountdown();
  if (auto.on && auto.paused && state.mode === "playing") {   // pausa automática
    ctx.fillStyle = "rgba(5,8,20,0.7)"; ctx.fillRect(0, 70, W, H - 70);
    txt("⏸ En pausa", W / 2, H / 2 - 10, 34, "#fff", "center", 900);
    txt(SOLO() ? "Colócate delante de la cámara para seguir" : "Colocaos delante de la cámara para seguir", W / 2, H / 2 + 24, 16, "rgba(255,255,255,0.8)", "center", 600);
  }
}
