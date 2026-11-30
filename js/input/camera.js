// Cámara y modelos de MediaPipe (pose + manos): carga, selección de cámara e inferencia.
import { CONFIG, H, HAND_MODEL_URL, MODEL_URLS, TASKS_URL, W, WASM_URL } from "../config.js";
import { $, setStatus, video } from "../core/dom.js";
import { saveSettings, settings } from "../core/settings.js";
import { state } from "../core/state.js";
import { perf } from "../core/perf.js";
import { processHands, processPoses } from "./tracking.js";
import { enterCalib, showMenu } from "../core/flow.js";
import { updateButtons } from "../ui/toolbar.js";
import { phone } from "./phone.js";

// =============================================================================
// 5. CÁMARA + MODELO (MediaPipe PoseLandmarker)
// =============================================================================
// Estado de la cámara y de los modelos que leen o cambian otros módulos (render, interfaz, móvil como cámara)
export const cam = { landmarker: null, modelVariant: null, delegateUsed: "", handLm: null, stream: null, camReady: false, lastVideoTime: -1 };
let modelPromise = null, loadSeq = 0, inferFails = 0;
let handPromise = null, handFailed = false;
let visionP = null, filesetP = null;
let videoFrames = 0, handPending = false, lastTsHand = 0;
let lastInferAt = 0, lastTs = 0;
const inferCanvas = document.createElement("canvas");   // frame reducido para la IA
const inferCtx = inferCanvas.getContext("2d");

export function loadModel() {
  if (modelPromise && cam.modelVariant === settings.model) return modelPromise;
  const variant = settings.model, seq = ++loadSeq;
  cam.modelVariant = variant;
  const old = cam.landmarker; cam.landmarker = null;
  if (old) { try { old.close(); } catch {} }
  modelPromise = (async () => {
    setStatus(`Cargando modelo de IA (Pose ${variant === "full" ? "Full" : "Lite"})…`, "busy");
    visionP = visionP || import(TASKS_URL).catch((e) => { visionP = null; throw e; });   // import dinámico: si falla, el modo prueba sigue funcionando
    const vision = await visionP;
    filesetP = filesetP || vision.FilesetResolver.forVisionTasks(WASM_URL).catch((e) => { filesetP = null; throw e; });
    const fileset = await filesetP;
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URLS[variant], delegate },
      runningMode: "VIDEO",
      numPoses: 2,                                        // ← dos jugadores simultáneos
      // Umbrales algo más bajos de lo habitual (0.5) para no perder cuerpos pequeños (peques)
      minPoseDetectionConfidence: 0.35,
      minPosePresenceConfidence: 0.35,
      minTrackingConfidence: 0.4,
      outputSegmentationMasks: false,
    });
    let lm;
    try {
      if (cam.forceCPU) throw new Error("CPU forzada tras fallos de la GPU");
      lm = await vision.PoseLandmarker.createFromOptions(fileset, options("GPU")); cam.delegateUsed = "GPU";
    }
    catch (e) {
      console.warn("GPU no disponible, usando CPU:", e);
      lm = await vision.PoseLandmarker.createFromOptions(fileset, options("CPU")); cam.delegateUsed = "CPU";
    }
    if (seq !== loadSeq) { lm.close(); return modelPromise; }   // se pidió otro modelo mientras cargaba
    cam.landmarker = lm;
    if (state.input !== "test") setStatus(cam.camReady ? `Modelo ${variant} listo · IA ${cam.delegateUsed}` : `Modelo listo (${cam.delegateUsed}). Elige juego y pulsa “Jugar con cámara”.`, "ok");
    if (perf().hands > 0) loadHandModel();   // dedos en segundo plano (no bloquea el juego)
    return cam.landmarker;
  })().catch((e) => { if (seq === loadSeq) { modelPromise = null; cam.modelVariant = null; } throw e; });
  return modelPromise;
}
// Modelo de manos (21 puntos por mano, hasta 4 manos): da los dedos → pinza, puño, señalar
export function loadHandModel() {
  if (handPromise || handFailed) return handPromise;
  handPromise = (async () => {
    const vision = await visionP, fileset = await filesetP;
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
      runningMode: "VIDEO", numHands: 4,
      minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
    });
    try { cam.handLm = await vision.HandLandmarker.createFromOptions(fileset, options(cam.delegateUsed)); }
    catch (e) { console.warn("Modelo de manos no disponible:", e); handFailed = true; return null; }
    if (state.input === "camera") setStatus(`IA ${cam.delegateUsed} · pose + manos con dedos listos`, "ok");
    return cam.handLm;
  })();
  return handPromise;
}

// Las aperturas van en fila: dos pulsaciones seguidas no dejan una cámara abierta sin dueño
let opening = Promise.resolve();
export function startCamera(deviceId) { return (opening = opening.catch(() => {}).then(() => openCamera(deviceId))); }
async function openCamera(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Este navegador no permite la cámara aquí. Ábrelo desde http://localhost o https://");
  }
  stopCamera();
  setStatus("Solicitando permiso de cámara…", "busy");
  const constraints = (id) => {
    // 16:9 → 1280x720. 4:3 → 1280x960: en muchas cámaras (incluidas las de Mac) el sensor es 4:3 y el
    // modo 16:9 recorta arriba y abajo, así que 4:3 da más campo vertical (más "lejos").
    const vc = settings.frame === "4:3"
      ? { width: { ideal: 1280 }, height: { ideal: 960 }, aspectRatio: { ideal: 4 / 3 }, frameRate: { ideal: 30, max: 30 } }
      : { width: { ideal: CONFIG.CAM_W }, height: { ideal: CONFIG.CAM_H }, frameRate: { ideal: 30, max: 30 } };
    if (id) vc.deviceId = { exact: id }; else vc.facingMode = "user";
    return { video: vc, audio: false };
  };
  const wanted = deviceId || settings.camId;   // sin elección explícita → la última cámara usada
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia(constraints(wanted));
  } catch (e) {
    // La cámara recordada ya no está (desconectada, otro equipo…) → probar con la predeterminada
    if (!deviceId && wanted && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) {
      settings.camId = null; saveSettings();
      cam.stream = await navigator.mediaDevices.getUserMedia(constraints(null));
    } else throw e;
  }
  video.srcObject = cam.stream;
  await video.play();
  cam.camReady = true; cam.lastVideoTime = -1; phone.remote = false; updateButtons();
  const track = cam.stream.getVideoTracks()[0];
  track.addEventListener("ended", () => {   // cámara desenchufada (parar nosotros la pista no dispara "ended")
    if (cam.stream?.getVideoTracks()[0] !== track) return;
    stopCamera(); updateButtons();
    const msg = "Se desconectó la cámara. Conéctala y pulsa «Jugar con cámara».";
    setStatus(msg, "err");
    if (state.input === "camera" && state.mode !== "menu") showMenu(msg);
  });
  try {   // si la cámara permite zoom, al mínimo (campo de visión más amplio)
    const caps = track.getCapabilities?.() || {};
    if (caps.zoom && caps.zoom.min !== undefined) await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
  } catch (e) { console.info("Zoom no ajustable:", e); }
  const st = track.getSettings?.() || {};
  console.info(`Cámara: ${track.label} · ${st.width}x${st.height} @ ${st.frameRate}fps`);
  if (st.deviceId) { settings.camId = st.deviceId; saveSettings(); }
  await listCameras(st.deviceId);
  return cam.stream;
}
// Cambia a otra cámara (por id, o a la siguiente de la lista si no se indica)
let switchingCam = false;
export async function switchCamera(deviceId) {
  if (switchingCam) return;
  const sel = $("camSelect");
  const opts = [...sel.options];
  if (opts.length < 2) { setStatus("Sólo hay una cámara disponible", "warn"); return; }
  const prevId = cam.stream?.getVideoTracks()[0]?.getSettings?.().deviceId || sel.value;
  if (!deviceId) {
    const i = opts.findIndex((o) => o.value === prevId);
    deviceId = opts[(i + 1) % opts.length].value;
  }
  if (deviceId === prevId && cam.camReady) return;
  if (!cam.camReady) {   // aún no se está usando la cámara: sólo recordar la elección
    settings.camId = deviceId; saveSettings(); sel.value = deviceId;
    setStatus(`Cámara elegida: ${sel.selectedOptions[0]?.textContent}. Pulsa “Jugar con cámara”.`, "ok");
    return;
  }
  switchingCam = true;
  try {
    await startCamera(deviceId);
    const name = sel.selectedOptions[0]?.textContent || "nueva cámara";
    if (state.input === "camera") { enterCalib(); setStatus(`Cámara: ${name} · calibrando…`, "busy"); }
    else setStatus(`Cámara elegida: ${name}`, "ok");
  } catch (err) {
    console.error(err);
    setStatus(`No se pudo abrir esa cámara (${err.message || err.name}). Vuelvo a la anterior.`, "err");
    try { await startCamera(prevId); } catch { /* sin cámara: el usuario puede reintentar */ }
  } finally {
    switchingCam = false;
  }
}
export function stopCamera() {
  if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
  cam.stream = null; cam.camReady = false;
}
export async function listCameras(currentId) {
  const sel = $("camSelect");
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const cams = (await navigator.mediaDevices.enumerateDevices())
    .filter((d) => d.kind === "videoinput" && d.deviceId);   // sin permiso aún los ids vienen vacíos
  sel.innerHTML = "";
  cams.forEach((c, i) => {
    const o = document.createElement("option");
    o.value = c.deviceId; o.textContent = c.label || `Cámara ${i + 1}`;
    if (c.deviceId === currentId) o.selected = true;
    sel.appendChild(o);
  });
  $("camWrap").hidden = cams.length < 2;
}
// Webcam USB conectada/desconectada → refrescar la lista
export function initCamera() {
  navigator.mediaDevices?.addEventListener?.("devicechange", () => {
    const cur = cam.stream?.getVideoTracks()[0];
    listCameras(cur?.getSettings?.().deviceId || settings.camId).catch(() => {});
  });}


// IA: pose en cada frame nuevo de la cámara (≤INFER_FPS); los dedos se calculan en el
// SIGUIENTE rAF sobre el mismo frame, así los dos modelos no caen en el mismo tick (menos tirones).
function runHands(tms) {
  if (!handPending || !cam.handLm) return;
  handPending = false;
  const ts = Math.max(tms, lastTsHand + 1); lastTsHand = ts;
  try { processHands(cam.handLm.detectForVideo(inferCanvas, ts), tms / 1000); }
  catch (e) { console.error("Error de inferencia (manos):", e); }
}
export function runInference(tms) {
  if (state.input !== "camera" || !cam.landmarker || !cam.camReady || video.readyState < 2) return;
  if (video.currentTime === cam.lastVideoTime) { runHands(tms); return; }
  if (tms - lastInferAt < 1000 / CONFIG.INFER_FPS - 2) return;
  runHands(tms);   // si quedaban dedos pendientes del frame anterior, van primero (el lienzo aún lo tiene)
  cam.lastVideoTime = video.currentTime; lastInferAt = tms;
  const ts = Math.max(tms, lastTs + 1); lastTs = ts;     // timestamps estrictamente crecientes
  try {
    const P = perf(), vw = video.videoWidth, vh = video.videoHeight;
    const iw = Math.min(P.inferW, vw), ih = Math.round(vh * (iw / vw));
    if (inferCanvas.width !== iw || inferCanvas.height !== ih) { inferCanvas.width = iw; inferCanvas.height = ih; }
    inferCtx.drawImage(video, 0, 0, iw, ih);
    const res = cam.landmarker.detectForVideo(inferCanvas, ts);
    inferFails = 0;
    processPoses(res.landmarks || [], tms / 1000);
    state.infers++;
    videoFrames++;
    if (P.hands > 0) { if (!cam.handLm) loadHandModel(); else if (videoFrames % P.hands === 0) handPending = true; }
  } catch (e) {
    if (++inferFails <= 3) console.error("Error de inferencia:", e);   // sin inundar la consola
    if (inferFails === 30) {
      if (!cam.forceCPU) recoverModel();   // un solo intento: en CPU
      else setStatus("La IA no funciona en este navegador. Recarga la página o prueba con Chrome.", "err");
    }
  }
}

// La GPU ha dejado de responder (suspensión, driver…): se recargan los modelos en CPU
function recoverModel() {
  cam.forceCPU = true; modelPromise = null; inferFails = 0;
  try { cam.handLm?.close(); } catch {}
  cam.handLm = null; handPromise = null; handFailed = false; handPending = false;
  setStatus("La IA falló; reiniciando en CPU…", "warn");
  loadModel().catch((e) => setStatus(`No se pudo reiniciar la IA: ${e.message || e}`, "err"));
}

// Mapeo "contain": se ve el frame COMPLETO de la cámara (mismo mapeo que el fondo, en espejo)
export function camMap() {
  const vw = video.videoWidth || CONFIG.CAM_W, vh = video.videoHeight || CONFIG.CAM_H;
  const s = Math.min(W / vw, H / vh), dw = vw * s, dh = vh * s;
  return { dw, dh, ox: (W - dw) / 2, oy: (H - dh) / 2 };
}
