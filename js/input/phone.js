// Móvil como cámara (lado del PC): QR, emparejamiento PeerJS y vídeo remoto.
import { $, setStatus, video } from "../core/dom.js";
import { state } from "../core/state.js";
import { cam, stopCamera } from "./camera.js";
import { startCameraGame } from "../core/flow.js";
import { updateButtons } from "../ui/toolbar.js";

// =============================================================================
// 37. MÓVIL COMO CÁMARA — el PC muestra un QR; el móvil abre la misma página con
//     #cam=CÓDIGO y le envía su vídeo por WebRTC (PeerJS: el servidor público sólo
//     presenta a los dos; el vídeo va directo por la Wi-Fi).
// =============================================================================
// Estado del modo «móvil como cámara» (ver sección 37)
export const phone = { peer: null, code: null, call: null, remote: false };
// Si la URL lleva #cam=CÓDIGO, esta pestaña es un MÓVIL que envía su cámara (no ejecuta el juego)
export const senderCode = (location.hash.match(/#cam=([A-Za-z0-9]+)/) || [])[1] || null;
export const PEERJS_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js";
const QR_URL = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
export function loadScript(src) {
  return new Promise((res, rej) => {
    const prev = document.querySelector(`script[src="${src}"]`);
    if (prev) { if (prev.dataset.ok) return res(); prev.addEventListener("load", res); prev.addEventListener("error", rej); return; }
    const el = document.createElement("script"); el.src = src;
    el.onload = () => { el.dataset.ok = 1; res(); }; el.onerror = () => rej(new Error("No se pudo cargar " + src));
    document.head.appendChild(el);
  });
}
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // sin 0/O/1/I para no confundir
const makeCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const phoneUrl = (code) => `${location.origin}${location.pathname}#cam=${code}`;

export async function openPhoneOverlay() {
  if (senderCode) return;
  $("phoneOverlay").hidden = false; $("menu").hidden = true;
  const st = $("phoneStatus"); st.textContent = "Conectando con el servidor de emparejamiento…";
  $("phoneWarn").hidden = !(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === "file:");
  try {
    await Promise.all([loadScript(PEERJS_URL), loadScript(QR_URL)]);
    if (!phone.peer || phone.peer.destroyed) await createHostPeer();
    drawQR(phoneUrl(phone.code));
    $("phoneUrl").textContent = phoneUrl(phone.code); $("phoneCode").textContent = phone.code;
    st.textContent = phone.remote ? "📱 Móvil conectado. Puedes escanear con otro móvil para cambiar." : "Esperando al móvil… escanea el código";
  } catch (e) { console.error(e); st.textContent = "No se pudo preparar la conexión: " + (e.type || e.message || e); }
}
function createHostPeer() {
  return new Promise((resolve, reject) => {
    const tryCode = (attempt) => {
      const code = makeCode(), peer = new Peer("arcade-" + code, { debug: 0 });
      peer.on("open", () => { phone.peer = peer; phone.code = code; resolve(peer); });
      peer.on("error", (err) => {
        if (err.type === "unavailable-id" && attempt < 4) { peer.destroy(); tryCode(attempt + 1); return; }
        if (phone.peer !== peer) reject(err); else setStatus("Móvil: " + (err.type || err), "err");
      });
      peer.on("call", (call) => {
        call.answer();   // el PC sólo recibe vídeo
        call.on("stream", (stream) => useRemoteStream(stream, call));
        call.on("close", () => { if (phone.call === call) phoneLost(); });
        call.on("error", () => { if (phone.call === call) phoneLost(); });
      });
      peer.on("disconnected", () => { try { peer.reconnect(); } catch {} });
    };
    tryCode(0);
  });
}
function drawQR(text) {
  const qr = qrcode(0, "M"); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), cv = $("phoneQR"), cell = Math.max(2, Math.floor(236 / (n + 2))), px = cell * (n + 2);
  cv.width = cv.height = px;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, px, px); g.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + 1) * cell, (r + 1) * cell, cell, cell);
}
function useRemoteStream(remote, call) {
  if (phone.call && phone.call !== call) { try { phone.call.close(); } catch {} }
  phone.call = call; phone.remote = true;
  stopCamera();
  cam.stream = remote; video.srcObject = remote; video.play().catch(() => {});
  cam.camReady = true; cam.lastVideoTime = -1;
  remote.getVideoTracks()[0]?.addEventListener("ended", () => { if (phone.call === call) phoneLost(); });
  const pc = call.peerConnection;
  pc?.addEventListener("connectionstatechange", () => {
    if (phone.call !== call) return;
    if (pc.connectionState === "disconnected") setStatus("📱 Señal del móvil interrumpida…", "warn");
    if (pc.connectionState === "connected") setStatus("📱 Cámara del móvil conectada", "ok");
    if (pc.connectionState === "failed") phoneLost();
  });
  $("phoneOverlay").hidden = true; updateButtons();
  setStatus("📱 Cámara del móvil conectada", "ok");
  state.input = "camera";
  startCameraGame();
}
function phoneLost() {
  if (!phone.remote) return;
  phone.remote = false; phone.call = null; cam.camReady = false; updateButtons();
  setStatus("Se perdió la conexión con el móvil. Vuelve a pulsar «Activar cámara» en el móvil.", "err");
  if (state.input === "camera") openPhoneOverlay();
}

export function initPhoneUI() {
  $("btnPhone").onclick = openPhoneOverlay;
  $("btnMenuPhone").onclick = openPhoneOverlay;
  $("btnPhoneClose").onclick = () => { $("phoneOverlay").hidden = true; if (state.mode === "menu") $("menu").hidden = false; };
}
