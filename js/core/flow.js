// Flujo de partida: menú → calibrar → cuenta atrás → jugar → fin.
import { CONFIG } from "../config.js";
import { $, setStatus } from "./dom.js";
import { saveSettings, settings, SOLO } from "./settings.js";
import { players, plist, resetStats, resetTracking, state } from "./state.js";
import { audio, sfx } from "./audio.js";
import { cam, loadModel, startCamera } from "../input/camera.js";
import { game, GAMES } from "../games/index.js";
import { auto, autoRoundEnded, stopAuto } from "../ui/auto.js";
import { renderGameCards } from "../ui/menu.js";
import { updateButtons } from "../ui/toolbar.js";

// =============================================================================
// 13. FLUJO DE PARTIDA (menú → calibrar → cuenta atrás → jugar → fin)
// =============================================================================
function resetRound() {
  for (const g of Object.values(GAMES)) g.reset();
  state.particles = []; state.popups = [];
  state.roundLeft = CONFIG.ROUND_SECONDS; state.roundActive = true;
  for (const p of players) { resetStats(p); for (const h of p.hands) { h.blade = null; h.trail.length = 0; } }
}
export function enterCalib() {
  resetTracking();
  state.mode = "calib"; state.calibOk = 0; state.calibT = 0;
  $("menu").hidden = true; $("over").hidden = true;
  setStatus(SOLO() ? `Calibrando: colócate delante de la cámara (IA ${cam.delegateUsed})` : `Calibrando: J1 a la izquierda, J2 a la derecha (IA ${cam.delegateUsed})`, "busy");
}
// Funciones que se ejecutan al empezar cada cuenta atrás, antes que nada (p. ej. el modo automático
// reinicia ahí el tiempo del juego actual). Se registran con countdownHooks.push(fn).
export const countdownHooks = [];
export function startCountdown() {
  for (const fn of countdownHooks) fn();
  if (!state.roundActive) resetRound();
  state.mode = "countdown"; state.countdown = 3; sfx.beep(false);
  $("menu").hidden = true; $("over").hidden = true;
}
export function endRound() {
  state.mode = "over"; state.roundActive = false;
  for (const p of plist()) if (p.holding) { p.holding.state = "free"; p.holding = null; }
  const [a, b] = players;
  if (SOLO()) {
    const prev = settings.records[settings.game] || 0, isRec = a.score > prev;
    if (isRec) { settings.records[settings.game] = a.score; saveSettings(); }
    $("overTitle").textContent = (game().overTitle?.() || `${game().emoji} ${game().name} · ${a.score} pts`) +
      (isRec ? (prev ? " · ¡NUEVO RÉCORD! 🏆" : " · ¡primer récord! 🏆") : ` · récord ${prev}`);
  } else {
    $("overTitle").textContent = game().overTitle?.() ||
      (a.score === b.score ? "¡Empate! 🤝" : `¡Gana ${a.score > b.score ? a.name : b.name}! 🏆`) + ` · ${game().name}`;
  }
  $("ovS1").textContent = a.score; $("ovS2").textContent = b.score;
  $("ovD1").textContent = game().stat(a); $("ovD2").textContent = game().stat(b);
  $("ovBox2").hidden = SOLO(); $("ovName1").textContent = "Jugador 1";
  $("over").hidden = false;
  if (auto.on) autoRoundEnded();
  sfx.end();
  setStatus("Ronda terminada", "ok");
}
let startSeq = 0;   // cancela un arranque de cámara si mientras tanto se eligió otra cosa
export function showMenu(errorText) {
  startSeq++;
  if (auto.on) stopAuto();
  state.mode = "menu"; state.roundActive = false;
  $("over").hidden = true; $("menu").hidden = false;
  const e = $("menuError"); e.hidden = !errorText; e.textContent = errorText || "";
  renderGameCards();
}

export async function startCameraGame() {
  audio();
  state.input = "camera"; updateButtons();
  const seq = ++startSeq;
  try {
    await Promise.all([loadModel(), cam.camReady ? Promise.resolve() : startCamera()]);
    if (seq !== startSeq) return;
    state.roundActive = false;
    enterCalib();
  } catch (e) {
    console.error(e);
    if (seq !== startSeq) return;
    const denied = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
    const noCam = e && (e.name === "NotFoundError" || e.name === "OverconstrainedError");
    const msg = denied ? "Permiso de cámara denegado. Actívalo en el icono de la barra de direcciones, o usa el modo prueba."
              : noCam ? "No se encontró ninguna cámara. Puedes jugar en modo prueba."
              : `No se pudo iniciar: ${e.message || e}`;
    setStatus(msg, "err");
    showMenu(msg);
  }
}
export function startTestGame() {
  startSeq++;
  audio();
  state.input = "test"; updateButtons();
  resetTracking();
  setStatus("Modo prueba: J1 ratón (clic = 2 manos) · J2 flechas/WASD (Espacio = 2 manos)", "warn");
  state.roundActive = false;
  startCountdown();
}
export function selectGame(key) {
  if (!GAMES[key]) return;
  settings.game = key; saveSettings();
  $("selGame").value = key;
  renderGameCards();
  for (const p of plist()) if (p.holding) { p.holding.state = "free"; p.holding = null; }
  if (["playing", "countdown", "over"].includes(state.mode)) { state.roundActive = false; startCountdown(); }
}

export function updateCalib(dt) {
  state.calibT += dt;
  const ready = players.filter((p) => p.active && p.hands[0].visible && p.hands[1].visible).length;
  if (ready > 0) state.calibOk += dt; else state.calibOk = Math.max(0, state.calibOk - dt);
  const need = ready >= 2 || SOLO() ? 1.2 : 3;   // 2 listos → 1.2 s · 1 listo → 3 s · nadie en 12 s → empieza igual
  if ((ready > 0 && state.calibOk >= need) || state.calibT > 12) {
    setStatus(`Cámara lista · IA ${cam.delegateUsed}`, "ok");
    startCountdown();
  }
}
export function updateCountdown(dt) {
  const before = Math.ceil(state.countdown);
  state.countdown -= dt;
  const after = Math.ceil(state.countdown);
  if (after !== before && after > 0) sfx.beep(false);
  if (state.countdown <= 0) { state.mode = "playing"; sfx.beep(true); }
}
