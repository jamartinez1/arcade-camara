import { CONFIG, H, W } from "../config.js";
import { rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid, SOLO } from "../core/settings.js";
import { addScore, players, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, panel, rrect, shade, sparkle, vgrad } from "../render/draw.js";
import { torsoLen } from "./helpers.js";

// =============================================================================
// 11d. JUEGO 6 · CARRERA EN EL SITIO (levanta las rodillas o mueve los brazos)
// =============================================================================
const LANES = [W * 0.25, W * 0.75], laneX = (id) => (SOLO() ? W / 2 : LANES[id]), LANE_W = 120, FINISH_Y = 100, START_Y = H - 40;
const laneY = (d) => START_Y - (d / CONFIG.RACE_GOAL) * (START_Y - FINISH_Y);
function runStep(p, now) {
  const r = p.run;
  r.v = Math.min(CONFIG.RUN_VMAX, r.v + CONFIG.RUN_IMPULSE * (isKid(p.id) ? CONFIG.KID_RUN : 1));
  r.lastStep = now;
  sfx.step();
  burst(laneX(p.id) + rand(-10, 10), laneY(r.d) + 24, "#cbd5e1", 3, 80);
}
// Detección de pasos. Todo es relativo al torso de cada jugador → vale igual para un peque que para un adulto.
// Robustez: visibilidad con histéresis (entra a 0.5, sale a 0.3 y se aguanta un momento), altura de rodilla
// suavizada contra el ruido y un intervalo mínimo entre pasos.
const KNEE_IDS = [23, 24, 25, 26], MIN_STEP = 0.12, KNEES_HOLD = 0.6;
function detectSteps(p, dt, now) {
  const r = p.run, L = state.input === "camera" ? p.landmarks : null;
  const torso = L ? torsoLen(L) : 0;
  const thr = r.kneesOn ? 0.3 : 0.5;
  const seen = L && torso > 20 && KNEE_IDS.every((i) => L[i].v > thr);
  if (seen) r.kneesT = now;
  const kneesOk = !!L && torso > 20 && (seen || (r.kneesOn && now - (r.kneesT ?? -9) < KNEES_HOLD));
  r.kneesOn = kneesOk;
  r.mode = kneesOk ? "rodillas" : "brazos";
  if (kneesOk) {
    if (!seen) return;   // parpadeo: no se cuentan pasos pero tampoco se cambia de modo
    r.ky = r.ky || [0, 0];
    for (let k = 0; k < 2; k++) {
      const raw = L[25 + k].y;
      r.ky[k] = r.ky[k] ? r.ky[k] + (raw - r.ky[k]) * (1 - Math.exp(-35 * dt)) : raw;   // suavizado ligero
      const ky = r.ky[k];
      // reposo = posición más baja reciente de la rodilla (se adapta despacio si el jugador se mueve)
      r.rest[k] = r.rest[k] ? Math.max(ky, r.rest[k] - torso * 0.12 * dt) : ky;
      const lift = (r.rest[k] - ky) / torso;
      if (!r.kneeUp[k] && lift > CONFIG.KNEE_UP) {
        r.kneeUp[k] = true;
        if ((r.lastLeg !== k || now - r.lastStep > 0.35) && now - r.lastStep > MIN_STEP) { r.lastLeg = k; runStep(p, now); }
      } else if (r.kneeUp[k] && lift < CONFIG.KNEE_DOWN) r.kneeUp[k] = false;
    }
    return;
  }
  // Respaldo (rodillas fuera de cámara, o modo prueba): cada cambio de dirección amplio de una mano = 1 paso
  const h = p.hands[1].visible ? p.hands[1] : p.hands[0].visible ? p.hands[0] : null;
  if (!h) return;
  const amp = torso > 20 ? torso * 0.28 : 45, o = r.osc;
  if (o.dir > 0) { if (h.y > o.ext) o.ext = h.y; else if (o.ext - h.y > amp && now - r.lastStep > MIN_STEP) { o.dir = -1; o.ext = h.y; runStep(p, now); } }
  else { if (h.y < o.ext) o.ext = h.y; else if (h.y - o.ext > amp && now - r.lastStep > MIN_STEP) { o.dir = 1; o.ext = h.y; runStep(p, now); } }
}
function drawRunner(x, y, color, anim, v) {
  const lift = Math.min(1, v / 2), s1 = Math.sin(anim), bob = Math.abs(s1) * 4 * lift, lean = Math.min(0.18, v * 0.025);
  groundShadow(x, y + 30, 16 - bob, 5, 0.3);
  ctx.save(); ctx.translate(x, y - bob); ctx.rotate(lean * 0);
  ctx.lineCap = "round";
  const dark = shade(color, -0.45);
  ctx.strokeStyle = dark; ctx.lineWidth = 7;   // miembros: contorno oscuro y luego color (da volumen)
  const limbs = () => {
    ctx.beginPath();
    ctx.moveTo(-7, 8); ctx.lineTo(-9, 26 - Math.max(0, s1) * 12 * lift);
    ctx.moveTo(7, 8); ctx.lineTo(9, 26 - Math.max(0, -s1) * 12 * lift);
    ctx.moveTo(-10, -8); ctx.lineTo(-20, 4 - Math.max(0, -s1) * 12 * lift);
    ctx.moveTo(10, -8); ctx.lineTo(20, 4 - Math.max(0, s1) * 12 * lift);
    ctx.stroke();
  };
  limbs(); ctx.strokeStyle = shade(color, -0.1); ctx.lineWidth = 4.5; limbs();
  ctx.fillStyle = "#f1f5f9"; for (const sx of [-1, 1]) { const f = sx < 0 ? Math.max(0, s1) : Math.max(0, -s1); rrect(sx * 9 - 5, 24 - f * 12 * lift, 10, 5, 2); ctx.fill(); }   // zapatillas
  ctx.fillStyle = dark; rrect(-11, -11, 22, 25, 8); ctx.fill();
  ctx.fillStyle = color; rrect(-11, -12, 22, 20, 8); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.28)"; rrect(-8, -10, 6, 14, 3); ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.fillRect(-11, 4, 22, 3);   // cinturilla
  ctx.fillStyle = "#fde2c4"; ctx.beginPath(); ctx.arc(0, -22, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, -24, 10.5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();   // pelo
  ctx.fillStyle = color; ctx.fillRect(-10.5, -26, 21, 3);   // cinta
  ctx.fillStyle = "#111";
  ctx.beginPath(); ctx.arc(-3.5, -21, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3.5, -21, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export const RaceGame = {
  name: "Carrera en el sitio", emoji: "🏃", hands: "none", layout: "monitor",
  desc: "¡Corre sin moverte! Levanta las rodillas (o mueve los brazos) lo más rápido que puedas. Gana quien llegue antes a la meta.",
  tip: "Levanta las rodillas rápido · ¡a la meta!",
  testHint: "MODO PRUEBA · J1 mueve el ratón arriba-abajo · J2 pulsa ↑ y ↓ alternando",
  reset() { state.race = { pause: 0, num: 1, winner: -1 }; },
  update(dt, now, spawning) {
    const R = state.race;
    if (R.pause > 0) {
      R.pause -= dt;
      if (R.pause <= 0) { for (const p of plist()) Object.assign(p.run, { d: 0, v: 0, tens: 0 }); R.num++; R.winner = -1; sfx.beep(true); }
    }
    for (const p of plist()) {
      const r = p.run;
      if (R.pause <= 0) detectSteps(p, dt, now);
      r.v *= Math.exp(-CONFIG.RUN_DECAY * dt);
      r.anim += r.v * dt * 3;
      if (R.pause > 0 || !spawning) continue;          // en pausa o ronda terminada no se avanza
      r.d = Math.min(CONFIG.RACE_GOAL, r.d + r.v * dt); p.meters += r.v * dt;
      const tens = Math.floor(r.d / 10);
      if (tens > r.tens) {
        r.tens = tens;
        if (state.mode === "playing" && r.d < CONFIG.RACE_GOAL) { addScore(p, 1); popup(laneX(p.id), laneY(r.d) - 44, `${tens * 10} m · +1`, p.color, 15); }
      }
      if (r.d >= CONFIG.RACE_GOAL) {
        R.pause = 3; R.winner = p.id;
        if (state.mode === "playing") { addScore(p, 10); p.races++; popup(laneX(p.id), FINISH_Y + 40, "¡META! +10", p.color, 24); }
        burst(laneX(p.id), FINISH_Y, p.color, 30, 380); sfx.win();
      }
    }
  },
  draw(now) {
    const R = state.race;
    const lead = plist().length > 1 ? plist().reduce((a, b) => (b.run.d > a.run.d ? b : a)) : null;
    for (const p of plist()) {
      const lx = laneX(p.id), r = p.run, x0 = lx - LANE_W / 2, laneH = START_Y - FINISH_Y + 34, vis = Math.min(1, r.v / 4);
      // pista: degradado de asfalto + franjas laterales de color del jugador
      ctx.save(); ctx.beginPath(); ctx.rect(x0, FINISH_Y - 10, LANE_W, laneH); ctx.clip();
      vgrad(x0, FINISH_Y - 10, LANE_W, laneH, "rgba(51,65,85,0.7)", "rgba(15,23,42,0.75)");
      // marcas de pista que bajan con la velocidad: sensación de avance (parallax)
      const sc = (r.d * 26) % 48;
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      for (let y = FINISH_Y - 58 + sc; y < START_Y + 30; y += 48) { ctx.fillRect(lx - 1.5, y, 3, 20); }
      if (vis > 0.15) { ctx.strokeStyle = `rgba(255,255,255,${0.25 * vis})`; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 6; i++) { const sx = x0 + 10 + ((i * 37 + Math.floor(now * 3) * 11) % (LANE_W - 20)), sy = (now * 400 * vis + i * 90) % laneH + FINISH_Y - 10; ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + 16 * vis); } ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = p.color; ctx.globalAlpha = 0.55; ctx.fillRect(x0 - 4, FINISH_Y - 10, 4, laneH); ctx.fillRect(x0 + LANE_W, FINISH_Y - 10, 4, laneH); ctx.globalAlpha = 1;
      ctx.font = "11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.45)";
      for (let m = 10; m < CONFIG.RACE_GOAL; m += 10) { const y = laneY(m); ctx.fillRect(x0, y, LANE_W, 1); ctx.fillText(`${m} m`, x0 + LANE_W + 8, y + 4); }
      for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) {   // meta a cuadros
        ctx.fillStyle = (i + j) % 2 ? "#fff" : "#111"; ctx.fillRect(x0 + i * 10, FINISH_Y - 10 + j * 8, 10, 8);
      }
      // estela de polvo/velocidad detrás del corredor
      const ry = laneY(r.d);
      if (r.v > 1) { ctx.strokeStyle = `rgba(226,232,240,${0.12 + 0.18 * vis})`; ctx.lineWidth = 3; ctx.beginPath(); for (const o of [-9, 0, 9]) { ctx.moveTo(lx + o, ry + 34); ctx.lineTo(lx + o, ry + 34 + 14 + 26 * vis); } ctx.stroke(); }
      drawRunner(lx, ry, p.color, r.anim, r.v);
      if (lead === p && r.d > 3 && lead.run.d > Math.max(...plist().filter((q) => q !== p).map((q) => q.run.d)) + 0.5) sparkle(lx, ry - 48 + Math.sin(now * 5) * 2, 9, "#fde047", 0.9);   // corona del líder
      // marcador de metros: placa redondeada
      panel(lx - 58, START_Y + 4, 116, 20, 9, "rgba(15,23,42,0.75)", "rgba(15,23,42,0.75)");
      ctx.textAlign = "center"; ctx.font = "700 13px system-ui, sans-serif"; ctx.fillStyle = "#fff";
      ctx.fillText(`${r.d.toFixed(0)} m · ${r.v.toFixed(1)} m/s`, lx, START_Y + 18);
      if (p.active && now - r.lastStep > 2 && R.pause <= 0 && state.mode === "playing") {
        ctx.fillStyle = "#fbbf24";
        ctx.fillText(r.mode === "rodillas" ? "¡Levanta las rodillas!" : "¡Corre en el sitio o mueve los brazos!", lx, ry - 52);
      }
    }
    ctx.textAlign = "center"; ctx.font = "700 13px system-ui, sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(`CARRERA ${R.num}`, W / 2, 84);
    if (R.pause > 0 && R.winner >= 0) {
      const w = players[R.winner];
      panel(W / 2 - 170, H / 2 - 50, 340, 84, 14, "rgba(15,23,42,0.92)", "rgba(30,41,59,0.92)", w.color);
      ctx.fillStyle = w.color; ctx.font = "800 26px system-ui, sans-serif"; glow(w.color, 10);
      ctx.fillText(`¡Gana ${w.name}!`, W / 2, H / 2 - 12); ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff"; ctx.font = "15px system-ui, sans-serif";
      ctx.fillText(`Siguiente carrera en ${Math.ceil(R.pause)}…`, W / 2, H / 2 + 18);
    }
  },
  stat: (p) => `${p.races} carreras ganadas · ${Math.round(p.meters)} m recorridos`,
};
