// Móvil como cámara (lado del móvil): vídeo, «Iniciar» y «Cambiar cámara».
// A propósito NO importa nada del juego: en el móvil sólo se carga este fichero, así que abre rápido
// y un fallo del juego no puede dejarlo bloqueado.
const PEERJS_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js";   // misma versión que en input/phone.js
const senderCode = location.hash.match(/#cam=([A-Za-z0-9]+)/)[1];
const $ = (id) => document.getElementById(id);
// Ninguna espera es eterna: si algo no responde, se avisa y se reintenta
const within = (ms, promise, what) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error(what + " no responde")), ms);
  promise.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});
function loadPeerJs() {
  if (window.Peer) return Promise.resolve();
  return new Promise((res, rej) => {
    const el = document.createElement("script"); el.src = PEERJS_URL;
    el.onload = res; el.onerror = () => { el.remove(); rej(new Error("no se pudo cargar PeerJS")); };
    document.head.appendChild(el);
  });
}

function runSender() {
  const st = (t, k = "") => { $("sStatus").textContent = t; $("sStatus").className = k; };
  let localStream = null, peer = null, call = null, camId = null, facing = "environment";
  let starting = false, connecting = false, downSince = 0, lastTry = 0;
  const videoInputs = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && d.deviceId);
  // La ULTRA GRAN ANGULAR (0,5×), si existe, ve casi el doble de amplio
  const findUltra = (cams) => cams.find((c) => /ultra|0[.,]5/i.test(c.label)) || cams.find((c) => /wide|gran angular/i.test(c.label) && !/tele/i.test(c.label) && cams.length > 2);

  async function connect(sendStream) {
    if (connecting) return;
    connecting = true; localStream = sendStream;
    try {
      if (peer?.destroyed) peer = null;
      if (!peer) {
        st("Conectando…", "busy");
        await within(15000, loadPeerJs(), "La descarga");
        const fresh = new Peer(undefined, { debug: 0 });
        await within(12000, new Promise((res, rej) => { fresh.on("open", res); fresh.on("error", rej); }), "El servidor de emparejamiento")
          .catch((e) => { fresh.destroy(); throw e; });
        peer = fresh;
        peer.on("error", (e) => {
          if (e.type === "peer-unavailable") { call = null; st("Buscando el juego… deja abierta la página del ordenador", "busy"); }
          else st("Error de conexión: " + (e.type || e), "err");
        });
        peer.on("disconnected", () => { try { peer.reconnect(); } catch {} });
      }
      const old = call; call = null;
      if (old) { try { old.close(); } catch {} }
      const c = (call = peer.call("arcade-" + senderCode.toUpperCase(), localStream));
      st("Conectando con el juego…", "busy");
      c.on("close", () => { if (call === c) st("Reconectando…", "busy"); });
      const pc = c.peerConnection;
      pc?.addEventListener("connectionstatechange", () => {
        if (call !== c) return;
        if (pc.connectionState === "connected") st("✅ Conectado", "ok");
        else if (pc.connectionState === "disconnected") st("Reconectando…", "busy");
        else if (pc.connectionState === "failed") st("No conecta. ¿Móvil y ordenador en la misma Wi-Fi?", "err");
      });
    } catch (e) { console.error(e); st("Sin conexión, reintentando… (" + (e.type || e.message || e) + ")", "err"); }
    finally { connecting = false; lastTry = Date.now(); }
  }
  // Vigilante: si el juego se recarga o se corta la red, se vuelve a llamar sin tocar el móvil
  setInterval(() => {
    if (!localStream || starting || connecting || document.hidden) return;
    const s = call?.peerConnection?.connectionState, now = Date.now();
    if (s === "connected") { downSince = 0; return; }
    downSince ||= now;
    const wait = s === "new" || s === "connecting" ? 10000 : 3000;
    if (now - Math.max(downSince, lastTry) >= wait) connect(localStream);
  }, 1000);

  async function start() {
    if (starting) return;
    starting = true;
    try {
      localStream?.getTracks().forEach((t) => t.stop());
      st("Abriendo la cámara…", "busy");
      const open = (id) => navigator.mediaDevices.getUserMedia({ audio: false, video: {
        width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 },
        ...(id ? { deviceId: { exact: id } } : { facingMode: facing }) } });
      let stream = await open(camId).catch((e) => { if (!camId) throw e; camId = null; return open(null); });
      if (!camId) {   // primera vez: si hay una lente más amplia, usar esa
        const ultra = findUltra(await videoInputs());
        if (ultra && ultra.deviceId !== stream.getVideoTracks()[0].getSettings?.().deviceId) {
          stream.getTracks().forEach((t) => t.stop());
          try { stream = await open(ultra.deviceId); } catch { stream = await open(null); }
        }
      }
      localStream = stream;
      const track = stream.getVideoTracks()[0], cfg = track.getSettings?.() || {};
      camId = cfg.deviceId || camId;
      try { const caps = track.getCapabilities?.() || {}; if (caps.zoom && caps.zoom.min !== undefined) await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] }); } catch {}
      $("sVideo").srcObject = stream; $("sVideo").style.transform = cfg.facingMode === "user" ? "scaleX(-1)" : "";
      await $("sVideo").play().catch(() => {});
      try { await navigator.wakeLock?.request("screen"); } catch {}
      $("sStart").textContent = "↻ Reiniciar";
      await connect(stream);
    } catch (e) {
      console.error(e);
      st(e.name === "NotAllowedError" ? "Permiso de cámara denegado. Actívalo en los ajustes del navegador." : !window.isSecureContext ? "Abre esta página por https para usar la cámara." : "Error: " + (e.message || e), "err");
    } finally { starting = false; }
  }
  async function nextCamera() {
    if (starting) return;
    const cams = await videoInputs();
    if (cams.length > 1 && camId) camId = cams[(cams.findIndex((c) => c.deviceId === camId) + 1) % cams.length].deviceId;
    else { facing = facing === "user" ? "environment" : "user"; camId = null; }
    await start();
  }
  // Al volver a primer plano: mantener la pantalla encendida y recuperar la cámara
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !localStream) return;
    navigator.wakeLock?.request("screen").catch(() => {});
    if (localStream.getVideoTracks()[0]?.readyState !== "live") start();
  });
  $("sStart").onclick = start;
  $("sFlip").onclick = nextCamera;
  window.__arcadeSender = { connect, start, status: () => $("sStatus").textContent };   // para pruebas
  st("Pulsa «Iniciar» y acepta el permiso.");
  $("sStart").disabled = $("sFlip").disabled = false;
}
runSender();
