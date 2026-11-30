// Identidad de los jugadores (lado de la pantalla + continuidad) y manos con dedos.
import { ARM_L, ARM_R, CONFIG, H, LM, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { settings, SOLO } from "../core/settings.js";
import { players, plist, resetFilters, state } from "../core/state.js";
import { camMap } from "./camera.js";
import { game } from "../games/index.js";

// -----------------------------------------------------------------------------
// IDENTIDAD POR LADO DE LA PANTALLA
//   · 2 poses → la de la izquierda es J1 y la de la derecha J2.
//   · 1 pose  → según la mitad en la que está su centro (hombros). Sólo dentro de la
//               franja central (±SIDE_BAND) se respeta quién estaba ahí antes.
//   Así, si se pierde a J2, J1 sigue siendo J1 aunque se mueva: nunca "hereda" a J2.
// -----------------------------------------------------------------------------
function sideOf(cx, now) {
  const d = cx - W / 2;
  if (Math.abs(d) > CONFIG.SIDE_BAND) return d < 0 ? 0 : 1;
  // Dentro de la franja: gana el jugador cercano visto más recientemente (distancia + penalización por antigüedad)
  let best = null, bestCost = Infinity;
  for (const p of plist()) {
    if (p.center === null || now - p.lastSeen > 1) continue;
    const cost = Math.abs(p.center - cx) + 600 * (now - p.lastSeen);
    if (cost < bestCost) { best = p; bestCost = cost; }
  }
  return best && bestCost < 260 ? best.id : d < 0 ? 0 : 1;
}

// -----------------------------------------------------------------------------
// ASIGNACIÓN DE IDENTIDAD = continuidad + tamaño + lado
//   Coste de dar la pose c al jugador p: distancia a donde se le esperaba (su última
//   posición + velocidad), diferencia de anchura de hombros (un peque no "se convierte"
//   en el adulto) y una penalización por estar en el lado del otro. Sin historial manda
//   el lado de la pantalla. Con 2 poses se elige la combinación de menor coste total.
// -----------------------------------------------------------------------------
function sideCost(id, c) {
  const d = c.cx - W / 2;
  if (Math.abs(d) <= CONFIG.SIDE_BAND) return 150;
  return (id === 0) === (d < 0) ? 0 : 320;
}
function trackCost(p, c, now) {
  const age = now - p.lastSeen;
  if (p.center === null || age > 1.2) return sideCost(p.id, c) + 260;   // sin historial reciente
  const pred = p.center + (p.cvx || 0) * Math.min(age, 0.3);
  let cost = Math.abs(pred - c.cx) + 400 * age;
  if (p.shoulderW > 10 && c.sw > 10) cost += Math.abs(p.shoulderW - c.sw) * 1.5;
  const d = c.cx - W / 2;
  if ((p.id === 0 && d > CONFIG.SIDE_BAND) || (p.id === 1 && d < -CONFIG.SIDE_BAND)) cost += 220;
  return cost;
}
export function trackAssign(cands, now) {
  if (SOLO()) {   // en solitario: la persona que sigue siendo "la misma" (o la más cercana/centrada) es J1
    if (!cands.length) return [null, null];
    const p = players[0], fresh = p.center !== null && now - p.lastSeen < 1.2;
    const cost = (c) => fresh
      ? Math.abs(p.center + (p.cvx || 0) * Math.min(now - p.lastSeen, 0.3) - c.cx) + (p.shoulderW > 10 && c.sw > 10 ? Math.abs(p.shoulderW - c.sw) * 1.5 : 0)
      : Math.abs(c.cx - W / 2) - c.sw * 2;
    return [cands.reduce((a, b) => (cost(a) <= cost(b) ? a : b)), null];
  }
  const assign = [null, null];
  if (cands.length >= 2) {
    const [a, b] = cands;
    const straight = trackCost(players[0], a, now) + trackCost(players[1], b, now);
    const swapped = trackCost(players[0], b, now) + trackCost(players[1], a, now);
    if (straight <= swapped) { assign[0] = a; assign[1] = b; } else { assign[0] = b; assign[1] = a; }
  } else if (cands.length === 1) {
    const c = cands[0], c0 = trackCost(players[0], c, now), c1 = trackCost(players[1], c, now);
    assign[c0 <= c1 ? 0 : 1] = c;
  }
  return assign;
}

export function processPoses(poses, now) {
  const m = camMap();
  let cands = poses.map((lms) => {
    const noVis = lms.every((l) => !l.visibility);   // algunas versiones devuelven visibility = 0 en todo
    const pts = lms.map((l) => ({ x: m.ox + (1 - l.x) * m.dw, y: m.oy + l.y * m.dh, v: noVis ? 1 : l.visibility }));
    const sh = pts[LM.L_SH].v > 0.3 && pts[LM.R_SH].v > 0.3;
    const cx = sh ? (pts[LM.L_SH].x + pts[LM.R_SH].x) / 2 : pts[LM.NOSE].x;
    const cy = sh ? (pts[LM.L_SH].y + pts[LM.R_SH].y) / 2 : pts[LM.NOSE].y;
    const q = [0, 11, 12, 15, 16].reduce((s, i) => s + pts[i].v, 0);   // calidad de la detección
    const sw = sh ? hyp(pts[LM.L_SH].x - pts[LM.R_SH].x, pts[LM.L_SH].y - pts[LM.R_SH].y) : 0;
    return { pts, cx, cy, q, sw };
  });

  // Duplicados: a veces el modelo devuelve 2 poses casi iguales para UNA persona.
  // Sólo se fusionan si están casi en el mismo sitio Y tienen un tamaño parecido
  // (un peque pegado a un adulto NO es un duplicado).
  if (cands.length === 2) {
    const [a, b] = cands, d = hyp(a.cx - b.cx, a.cy - b.cy);
    const sizeOk = !(a.sw > 10 && b.sw > 10) || Math.min(a.sw, b.sw) / Math.max(a.sw, b.sw) > 0.75;
    if (d < CONFIG.DUP_DIST && sizeOk) cands = [a.q >= b.q ? a : b];
  }

  const assign = trackAssign(cands, now);

  assign.forEach((c, i) => {
    if (!c) return;
    const p = players[i];
    // Si reaparece o "salta" mucho, reiniciamos sus filtros (no mezclar con datos viejos)
    if (now - p.lastSeen > 0.5 || (p.center !== null && Math.abs(c.cx - p.center) > 180)) resetFilters(p);
    // Velocidad del centro del cuerpo (para predecir dónde estará en la siguiente detección)
    const age = now - p.lastSeen;
    if (p.center !== null && age > 0.01 && age < 0.5) { const v = (c.cx - p.center) / age; p.cvx = (p.cvx || 0) * 0.6 + v * 0.4; } else p.cvx = 0;

    // 1) Filtro One Euro sobre cada landmark → sin temblor
    const pts = c.pts.map((q, k) => ({ x: p.filt[k].x.filter(q.x, now), y: p.filt[k].y.filter(q.y, now), v: q.v }));
    const raw = pts.slice();   // copia SIN amplificar: para comprobar posturas (tocar la cabeza, agacharse…)

    // 2) Alcance: amplifica los brazos alrededor de cada hombro (llegar a todo el campo aunque estéis lejos)
    const ls = pts[LM.L_SH], rs = pts[LM.R_SH];
    if (ls.v > 0.3 && rs.v > 0.3) p.shoulderW = hyp(ls.x - rs.x, ls.y - rs.y);
    const target = settings.reach === "auto"
      ? (p.shoulderW > 10 ? clamp(CONFIG.REACH_REF / p.shoulderW, 1, CONFIG.MAX_GAIN) : p.gain)
      : parseFloat(settings.reach) || 1;
    if (!p.gainT) p.gain = target;
    else p.gain += (target - p.gain) * (1 - Math.exp(-(now - p.gainT) / 0.8));   // cambia despacio
    p.gainT = now;
    const g = p.gain;
    if (g !== 1) {
      for (const [sh, idxs] of [[ls, ARM_L], [rs, ARM_R]]) {
        if (sh.v < 0.3) continue;
        for (const k of idxs) pts[k] = { x: sh.x + (pts[k].x - sh.x) * g, y: sh.y + (pts[k].y - sh.y) * g, v: pts[k].v };
      }
    }
    p.landmarks = pts; p.raw = raw; p.center = c.cx; p.lastSeen = now; p.active = true;

    // Zona de alcance del jugador (donde aparecerán sus objetivos): alrededor de sus hombros,
    // proporcional a su tamaño → a un peque los objetos le salen a su altura.
    const shOk = ls.v > 0.3 && rs.v > 0.3;
    const scx = shOk ? (ls.x + rs.x) / 2 : c.cx, scy = shOk ? (ls.y + rs.y) / 2 : pts[LM.NOSE].y + 40;
    const R = clamp((p.shoulderW || 100) * 1.7 * g, 120, 420);
    const box = { x0: clamp(scx - R, 20, W - 20), x1: clamp(scx + R, 20, W - 20),
                  y0: clamp(scy - R, 70, H - 120), y1: clamp(scy + R * 0.7, 160, H - 20) };
    if (!p.reach) p.reach = box;
    else for (const k in box) p.reach[k] += (box[k] - p.reach[k]) * 0.15;

    // 3) Mano = muñeca prolongada en la dirección del antebrazo (el codo es estable; los dedos no)
    [[LM.L_WR, LM.L_EL], [LM.R_WR, LM.R_EL]].forEach(([wi, ei], k) => {
      const w = pts[wi], e = pts[ei];
      if (w.v < CONFIG.VIS_MIN) return;
      let x = w.x, y = w.y, dx = 0, dy = -1;
      if (e.v > 0.3) {
        const fx = w.x - e.x, fy = w.y - e.y, fl = hyp(fx, fy) || 1;
        x += fx * CONFIG.FOREARM_EXTEND; y += fy * CONFIG.FOREARM_EXTEND;
        dx = fx / fl; dy = fy / fl;
      }
      if (x < -150 || x > W + 150 || y < -150 || y > H + 150) return;
      const h = p.hands[k];
      h.poseX = x; h.poseY = y;   // estimación del pose (para aprender el desfase respecto a la palma)
      if (now - h.fingersSeen < CONFIG.FINGERS_LEAD && h.visible) { h.tdx = dx; h.tdy = dy; h.seen = now; return; }   // manda el modelo de manos
      // sin dedos: se aplica el último desfase muñeca→palma (se desvanece en 1 s) → sin salto al cambiar de fuente
      const f = Math.max(0, 1 - (now - h.fingersSeen) / 1.0);
      setHandTarget(h, clamp(x + (h.offX || 0) * f, 0, W), clamp(y + (h.offY || 0) * f, 0, H), now, dx, dy);
    });
  });
}

// -----------------------------------------------------------------------------
// MANOS CON DEDOS: cada mano detectada se empareja con la muñeca más cercana de un
// jugador (coordenadas sin amplificar). La posición de la mano pasa a ser el centro de
// la palma (más precisa que la muñeca del pose) y se calculan pinza y puño.
// -----------------------------------------------------------------------------
const PALM_IDX = [0, 5, 9, 13, 17], TIP_IDX = [4, 8, 12, 16, 20];
export function processHands(res, now) {
  const m = camMap(), hands = res.landmarks || [];
  const cands = hands.map((lms) => {
    const pts = lms.map((l) => ({ x: m.ox + (1 - l.x) * m.dw, y: m.oy + l.y * m.dh }));
    const palm = { x: 0, y: 0 };
    for (const i of PALM_IDX) { palm.x += pts[i].x / 5; palm.y += pts[i].y / 5; }
    return { pts, palm, scale: hyp(pts[9].x - pts[0].x, pts[9].y - pts[0].y) || 1 };
  });
  // Huecos: muñecas de los jugadores activos (raw) + mano "perdida" por el pose dentro de la zona del jugador
  const slots = [];
  for (const p of plist()) {
    if (!p.active || !p.raw) continue;
    for (const k of [0, 1]) {
      const w = p.raw[k ? LM.R_WR : LM.L_WR], maxD = Math.max(60, (p.shoulderW || 80) * CONFIG.HAND_MATCH);
      if (w.v >= 0.25) slots.push({ p, k, x: w.x, y: w.y, maxD, loose: false });
      else slots.push({ p, k, x: p.center + (k ? 1 : -1) * (p.shoulderW || 80) * 0.6, y: p.raw[LM.NOSE].y + (p.shoulderW || 80) * 1.2, maxD: (p.shoulderW || 80) * 2.2, loose: true });
    }
  }
  const pairs = [];
  cands.forEach((c, ci) => slots.forEach((sl, si) => {
    const d = hyp(c.pts[0].x - sl.x, c.pts[0].y - sl.y) + (sl.loose ? 40 : 0);
    if (d < sl.maxD + (sl.loose ? 40 : 0)) pairs.push({ d, ci, si });
  }));
  pairs.sort((a, b) => a.d - b.d);
  const usedC = new Set(), usedS = new Set();
  for (const { ci, si } of pairs) {
    if (usedC.has(ci) || usedS.has(si)) continue;
    usedC.add(ci); usedS.add(si);
    const c = cands[ci], { p, k } = slots[si], h = p.hands[k];
    // misma amplificación de "Alcance" que el resto del brazo (alrededor del hombro)
    const sh = p.landmarks[k ? LM.R_SH : LM.L_SH], g = sh.v > 0.3 ? p.gain : 1;
    const amp = (q) => ({ x: sh.x + (q.x - sh.x) * g, y: sh.y + (q.y - sh.y) * g });
    const pts = c.pts, wrist = pts[0];
    const pinchR = hyp(pts[4].x - pts[8].x, pts[4].y - pts[8].y) / c.scale;
    const closedR = [8, 12, 16, 20].reduce((s, i) => s + hyp(pts[i].x - wrist.x, pts[i].y - wrist.y), 0) / 4 / c.scale;
    const prev = h.fingers || { pinch: false, closed: false };
    const pinch = prev.pinch ? pinchR < CONFIG.PINCH_OFF : pinchR < CONFIG.PINCH_ON;      // con histéresis
    const closed = prev.closed ? closedR < CONFIG.FIST_OFF : closedR < CONFIG.FIST_ON;
    const tips = TIP_IDX.map((i) => amp(pts[i]));
    const prevSeen = h.fingersSeen;
    h.fingers = { pinch, closed, pinchR, closedR, tips, tip: tips[1], scale: c.scale * g };
    h.fingersSeen = now;
    const pa = amp(c.palm);
    if (!h.visible || now - prevSeen > 0.4) { h.fx.reset(); h.fy.reset(); }
    for (const f of [h.fx, h.fy]) { f.minCutoff = 1.6; f.beta = 0.05; }   // moderado: quita el temblor sin mucho retardo
    if (h.poseX !== undefined) {   // aprende el desfase entre la muñeca del pose y la palma (suavizado)
      const ox = clamp(pa.x - h.poseX, -120, 120), oy = clamp(pa.y - h.poseY, -120, 120);
      h.offX = (h.offX ?? ox) * 0.8 + ox * 0.2; h.offY = (h.offY ?? oy) * 0.8 + oy * 0.2;
    }
    setHandTarget(h, clamp(h.fx.filter(pa.x, now), 0, W), clamp(h.fy.filter(pa.y, now), 0, H), now);
  }
}
export const fingersAvail = (p) => state.input === "test" || p.hands.some((h) => h.fingers);

// Juegos con `layout: "band"` (Escuadrón Estelar): las manos viven en una franja abajo; la X no cambia.
// Con cámara, la altura útil del brazo se comprime en la franja; en modo prueba se limita a ella (el ratón
// sigue cuadrando con su círculo). Todo pasa por aquí → posición, velocidad y reaparición coherentes.
export const HAND_BAND = { y0: H * 0.62, y1: H - 24, src0: H * 0.1, src1: H * 0.75 };
export const handBand = () => game().layout === "band" && state.mode !== "calib";
const bandY = (y) => { const B = HAND_BAND; return state.input === "test" ? clamp(y, B.y0, B.y1) : B.y0 + clamp((y - B.src0) / (B.src1 - B.src0), 0, 1) * (B.y1 - B.y0); };
export function setHandTarget(h, x, y, now, dx, dy) {
  if (dx !== undefined) { h.tdx = dx; h.tdy = dy; }
  if (handBand()) y = bandY(y);
  if (!h.visible) {   // reaparece: sin "salto" interpolado
    h.x = h.px = x; h.y = h.py = y; h.vx = h.vy = 0; h.tvx = h.tvy = 0; h.dx = h.tdx; h.dy = h.tdy;
    h.blade = null; h.trail.length = 0;
  }
  // velocidad del objetivo (px/s, suavizada): permite predecir la posición entre detecciones (≈30/s) y compensar el retardo
  const dt = now - h.seen;
  if (h.visible && dt > 0.008 && dt < 0.25) {
    const k = CONFIG.VEL_GAIN, vx = (x - h.tx) / dt, vy = (y - h.ty) / dt;
    h.tvx += (clamp(vx, -3000, 3000) - h.tvx) * k; h.tvy += (clamp(vy, -3000, 3000) - h.tvy) * k;
  } else { h.tvx = 0; h.tvy = 0; }
  h.tx = x; h.ty = y; h.seen = now; h.visible = true;
}
