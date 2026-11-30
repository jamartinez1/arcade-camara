// Punto de entrada: bucle principal (requestAnimationFrame) y arranque.
import { ctx, initLayout, setStatus, video } from "./core/dom.js";
import { settings } from "./core/settings.js";
import { players, state } from "./core/state.js";
import { perf, PERF_ORDER } from "./core/perf.js";
import { updateEffects } from "./core/effects.js";
import { cam, initCamera, listCameras, loadModel, runInference } from "./input/camera.js";
import { processHands, processPoses, trackAssign } from "./input/tracking.js";
import { initTestInput, test, updateTestInput } from "./input/test-input.js";
import { updatePlayers } from "./input/smoothing.js";
import { updateBase } from "./games/helpers.js";
import { wingsTilt } from "./games/avion.js";
import { bowlingScore, bowlPhysics, frameMarks, rackPins, setPinDownR } from "./games/bolos.js";
import { footUp } from "./games/flamenco.js";
import { poseMatch, POSES } from "./games/pose.js";
import { noteTarget } from "./games/ritmo.js";
import { simonCheck } from "./games/simon.js";
import { game, GAMES, initGames } from "./games/index.js";
import { endRound, updateCalib, updateCountdown } from "./core/flow.js";
import { render } from "./render/render.js";
import { auto, autoTick, initAuto, startAuto, stopAuto } from "./ui/auto.js";
import { initMenu } from "./ui/menu.js";
import { initUI, setPlayers, setRoundSecs } from "./ui/toolbar.js";
import { initKeyboard } from "./ui/keyboard.js";
import { initPhoneUI, openPhoneOverlay, phone, senderCode } from "./input/phone.js";
import { runSender } from "./input/phone-sender.js";

// =============================================================================
// 15. BUCLE PRINCIPAL
// =============================================================================
let lastT = performance.now();
function frame(tms) {
  requestAnimationFrame(frame);   // se pide antes: un error en un juego no congela el bucle
  try { tick(tms); } catch (e) { console.error(e); ctx.reset?.(); }
}
function tick(tms) {
  const dt = Math.min(1 / 30, Math.max(1 / 240, (tms - lastT) / 1000)); lastT = tms;
  const now = tms / 1000;

  runInference(tms);           // IA (≤30 fps, sólo con frame nuevo)
  updateTestInput(dt, now);    // ratón/teclado en modo prueba
  updatePlayers(dt, now);      // suavizado de manos

  if (auto.on) autoTick(dt);
  if (state.mode === "playing") {
    if (auto.on && auto.paused) { /* pausa automática: nadie delante de la cámara */ }
    else {
      if (!game().untimed) state.roundLeft -= dt;   // los bolos terminan por marcos, no por tiempo
      if (state.roundLeft <= 0) { state.roundLeft = 0; endRound(); }
      else game().update(dt, now, true);
    }
  } else if (state.mode === "over") game().update(dt, now, false);   // se puede seguir jugando sin puntos
  else if (state.mode === "calib") updateCalib(dt);
  else if (state.mode === "countdown") updateCountdown(dt);
  updateEffects(dt);

  render(now);

  state.frames++;
  if (tms - state.fpsT >= 500) {
    const s = (tms - state.fpsT) / 1000;
    state.fps = Math.round(state.frames / s); state.ifps = Math.round(state.infers / s);
    state.frames = 0; state.infers = 0; state.fpsT = tms;
    // Rendimiento Auto: si no se llega a ~46 fps durante 3 s se baja un nivel; si sobra (>57 fps 20 s) se sube
    if (settings.perf === "auto" && state.input === "camera" && cam.camReady && state.mode !== "menu") {
      if (state.fps < 46) { state.perfLow++; state.perfHigh = 0; } else if (state.fps > 57) { state.perfHigh++; state.perfLow = 0; } else { state.perfLow = 0; state.perfHigh = 0; }
      if (state.perfLow >= 6 && state.perfAuto < 2) { state.perfAuto++; state.perfLow = 0; setStatus(`Rendimiento ajustado a “${PERF_ORDER[state.perfAuto]}” (${state.fps} fps)`, "warn"); }
      if (state.perfHigh >= 40 && state.perfAuto > 0) { state.perfAuto--; state.perfHigh = 0; }
    }
    state.lowFx = perf().lowFx;
  }
}

// =============================================================================
// 17. ARRANQUE: precarga del modelo en segundo plano
// =============================================================================
// Inicialización en orden: lo que antes se ejecutaba al cargar cada sección del script único
initLayout();
initCamera();
initTestInput();
initGames();
if (!senderCode) requestAnimationFrame(frame);   // en el móvil (modo emisor) no se ejecuta el juego
initAuto();
initMenu();
initUI();
initKeyboard();
initPhoneUI();

// Acceso para depurar desde la consola del navegador (p. ej. __arcade.players[0].score)
window.__arcade = { state, players, settings, processPoses, GAMES, tick, test, bowlingScore, frameMarks, bowlPhysics, rackPins,
                   poseMatch, POSES, simonCheck, noteTarget, processHands, trackAssign, perf, PERF_ORDER, footUp, wingsTilt, updateBase, phone, openPhoneOverlay, auto, startAuto, stopAuto, setPlayers, setRoundSecs, setPinDownR,
                   get camReady() { return cam.camReady; }, get video() { return video; } };

if (senderCode) runSender();
else {
  if (!window.isSecureContext) setStatus("Abre el juego desde http://localhost o https:// para usar la cámara", "warn");
  listCameras(settings.camId).catch(() => {});   // si ya hay permiso, el selector aparece antes de empezar
  loadModel().catch((e) => {
    console.error(e);
    setStatus("No se pudo cargar el modelo (¿sin internet?). El modo prueba funciona igual.", "err");
  });
}
