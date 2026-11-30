// Barra de herramientas, botones del menú/fin de ronda y desplegable «Ajustes».
import { CONFIG } from "../config.js";
import { $, setStatus } from "../core/dom.js";
import { isKid, p2Color, p2Kind, saveSettings, settings, SOLO } from "../core/settings.js";
import { players, plist, resetTracking, state } from "../core/state.js";
import { perf, PERF } from "../core/perf.js";
import { audioState } from "../core/audio.js";
import { cam, loadHandModel, loadModel, startCamera, switchCamera } from "../input/camera.js";
import { GAME_TAGS, GAMES } from "../games/index.js";
import { enterCalib, showMenu, startCameraGame, startCountdown, startTestGame } from "../core/flow.js";
import { VIDEO_MODES } from "../render/render.js";
import { auto, autoGameList, renderAutoGames, startAuto, stopAuto } from "./auto.js";
import { menuState } from "./menu.js";
import { phone } from "../input/phone.js";

export function updateButtons() {
  $("btnTest").classList.toggle("on", state.input === "test");
  $("btnVideo").classList.toggle("on", settings.videoMode !== "oculto");
  $("btnVideo").firstChild.textContent = `🎥 Vídeo: ${settings.videoMode === "fondo" ? "auto" : settings.videoMode}`;   // "fondo" (valor guardado) = según el juego
  $("btnSound").classList.toggle("on", !audioState.muted);
  $("btnSound").firstChild.textContent = audioState.muted ? "🔇 Sonido" : "🔊 Sonido";
  $("btnKid0").classList.toggle("on", isKid(0));
  $("btnKid1").classList.toggle("on", isKid(1));
  $("btnKidM0").classList.toggle("on", isKid(0));
  $("btnKidM1").classList.toggle("on", isKid(1));
  document.documentElement.style.setProperty("--p2", p2Color());
  for (const b of $("homeP2").querySelectorAll("button")) b.classList.toggle("on", b.dataset.p2 === p2Kind());
  $("homeP2").hidden = SOLO();
  $("btnAutoStopTb").hidden = !auto.on;
  for (const b of $("segPlayers").children) b.classList.toggle("on", +b.dataset.n === settings.players);
  $("selPlayers").value = String(settings.players);
  $("homePlayers").innerHTML = SOLO()
    ? `<div class="p1" style="grid-column:1/-1"><b>Jugador 1</b>se pone en el centro: usa toda la pantalla. Se guarda tu récord en cada juego.</div>`
    : `<div class="p1"><b>Jugador 1</b>se pone en la mitad <b style="display:inline">izquierda</b></div><div class="p2"><b>Jugador 2</b>se pone en la mitad <b style="display:inline">derecha</b></div>`;
  $("btnKid1").hidden = SOLO(); $("btnKidM1").hidden = SOLO();
  $("btnPhone").classList.toggle("on", phone.remote);
  $("btnPhone").firstChild.textContent = phone.remote ? "📱 Móvil conectado" : "📱 Móvil como cámara";
}
export function toggleKid(id) {
  settings.kid[id] = !settings.kid[id]; saveSettings(); updateButtons();
  setStatus(`Modo peque ${isKid(id) ? "activado" : "desactivado"} para ${players[id].name}`, "ok");
}
export function restart() {
  if (state.mode === "menu") return;
  state.roundActive = false;
  startCountdown();
}
export function calibrate() {
  if (state.input === "test" || !cam.camReady || !cam.landmarker) { startCameraGame(); return; }
  enterCalib();
}
export function toggleTest() { if (state.input === "test") startCameraGame(); else startTestGame(); }
export function setP2(kind) { settings.p2 = kind; saveSettings(); updateButtons(); }
// --- 1 / 2 jugadores ---
export function setPlayers(n) {
  n = n === 1 ? 1 : 2;
  if (settings.players === n) return;
  settings.players = n; saveSettings(); resetTracking(); updateButtons(); renderAutoGames();
  setStatus(n === 1 ? "Modo 1 jugador: usa toda la pantalla" : "Modo 2 jugadores", "ok");
  if (["playing", "countdown", "over"].includes(state.mode)) {
    state.roundActive = false;
    if (state.input === "camera" && cam.camReady) enterCalib(); else startCountdown();
  }
}
// --- duración de cada juego (menú y ajustes) ---
export function setRoundSecs(v) {
  v = [60, 90, 120, 180].includes(+v) ? +v : 90;
  settings.roundSecs = v; CONFIG.ROUND_SECONDS = v; saveSettings();
  $("selRoundSecs").value = $("selRoundSecs2").value = String(v);
}

// Conecta botones y selectores (barra, menú, fin de ronda y ajustes) con sus acciones
export function initUI() {
  updateButtons();

  $("btnHome").onclick = () => { $("phoneOverlay").hidden = true; showMenu(); };
  $("btnStartCam").onclick = startCameraGame;
  $("btnStartTest").onclick = startTestGame;
  $("btnRestart").onclick = restart;
  $("btnCalib").onclick = calibrate;
  $("btnTest").onclick = toggleTest;
  $("btnVideo").onclick = () => { settings.videoMode = VIDEO_MODES[(VIDEO_MODES.indexOf(settings.videoMode) + 1) % 3]; saveSettings(); updateButtons(); };
  $("selFrame").value = settings.frame === "4:3" ? "4:3" : "16:9";
  $("selFrame").onchange = async (e) => {
    settings.frame = e.target.value; saveSettings(); e.target.blur();
    if (!cam.camReady || phone.remote) return;   // se aplicará al abrir la cámara (el móvil decide su propio formato)
    try { await startCamera(cam.stream?.getVideoTracks()[0]?.getSettings?.().deviceId); if (state.input === "camera") enterCalib(); }
    catch (err) { setStatus(`No se pudo cambiar el encuadre: ${err.message || err}`, "err"); }
  };
  $("btnSound").onclick = () => { audioState.muted = !audioState.muted; updateButtons(); };
  $("btnKid0").onclick = () => toggleKid(0);
  $("btnKid1").onclick = () => toggleKid(1);
  $("btnKidM0").onclick = () => toggleKid(0);
  for (const b of $("segPlayers").children) b.onclick = () => setPlayers(+b.dataset.n);
  for (const b of $("homeP2").querySelectorAll("button")) b.onclick = () => setP2(b.dataset.p2);
  $("selPlayers").onchange = (e) => { setPlayers(+e.target.value); e.target.blur(); };
  $("selRoundSecs").onchange = (e) => setRoundSecs(e.target.value);
  $("selRoundSecs2").onchange = (e) => { setRoundSecs(e.target.value); e.target.blur(); };
  setRoundSecs(settings.roundSecs);
  // --- modo automático: opciones y lista de juegos ---
  $("selAutoTotal").value = String(settings.autoTotal); $("selAutoOrder").value = settings.autoOrder; $("selAutoGap").value = String(settings.autoGap);
  $("selAutoTotal").onchange = (e) => { settings.autoTotal = +e.target.value; saveSettings(); };
  $("selAutoOrder").onchange = (e) => { settings.autoOrder = e.target.value; saveSettings(); };
  $("selAutoGap").onchange = (e) => { settings.autoGap = +e.target.value; saveSettings(); };
  $("btnAutoAll").onclick = () => { settings.autoGames = null; saveSettings(); renderAutoGames(); };
  $("btnAutoFilter").onclick = () => {
    const keys = Object.keys(GAMES).filter((k) => menuState.menuFilter === "todos" || (GAME_TAGS[k] || []).includes(menuState.menuFilter));
    settings.autoGames = keys.length ? keys : null; saveSettings(); renderAutoGames();
  };
  $("btnAutoNoTurn").onclick = () => { settings.autoGames = autoGameList().filter((k) => !(GAME_TAGS[k] || []).includes("turnos")); saveSettings(); renderAutoGames(); };
  $("btnStartAuto").onclick = () => startAuto(true);
  $("btnStartAutoTest").onclick = () => startAuto(false);
  $("btnAutoNext").onclick = () => { auto.next = 0; };
  $("btnAutoStop").onclick = () => stopAuto();
  $("btnAutoStopTb").onclick = () => stopAuto();
  renderAutoGames(); updateButtons();
  $("btnKidM1").onclick = () => toggleKid(1);
  // El desplegable «Ajustes» se cierra al hacer clic fuera
  document.addEventListener("pointerdown", (e) => { const d = $("tbSettings"); if (d.open && !d.contains(e.target)) d.open = false; });
  $("btnAgain").onclick = () => { if (auto.finished) { auto.finished = false; startAuto(state.input === "camera"); } else restart(); };
  $("btnOverCalib").onclick = calibrate;
  $("btnOverMenu").onclick = () => showMenu();

  $("selReach").value = settings.reach; $("selSmooth").value = settings.smooth; $("selModel").value = settings.model;
  $("selPerf").value = PERF[settings.perf] || settings.perf === "auto" ? settings.perf : "auto";
  $("selPerf").onchange = (e) => {
    settings.perf = e.target.value; saveSettings(); state.perfAuto = 0; state.perfLow = state.perfHigh = 0; state.lowFx = perf().lowFx;
    if (perf().hands > 0 && cam.landmarker && !cam.handLm) loadHandModel();
  };
  $("selReach").onchange = (e) => { settings.reach = e.target.value; saveSettings(); };
  $("selSmooth").onchange = (e) => {
    settings.smooth = e.target.value; saveSettings();
    for (const p of plist()) for (const f of p.filt) { f.x.setParams(); f.y.setParams(); }
  };
  $("selModel").onchange = (e) => {
    settings.model = e.target.value; saveSettings();
    resetTracking();
    loadModel().catch((err) => setStatus(`No se pudo cargar el modelo: ${err.message || err}`, "err"));
  };
  for (const id of ["selReach", "selSmooth", "selModel", "selPerf"]) $(id).addEventListener("change", (e) => e.target.blur());
  $("camSelect").onchange = (e) => { e.target.blur(); switchCamera(e.target.value); };
  $("btnSwitchCam").onclick = () => switchCamera();
  document.querySelectorAll("button").forEach((b) => {
    b.addEventListener("keyup", (e) => e.code === "Space" && e.preventDefault());   // Espacio = agarrar, no "pulsar" botón
    b.addEventListener("click", () => b.blur());
  });
  $("gameCards").addEventListener("click", (e) => e.target.closest("button")?.blur());
}
