// Móvil como cámara (lado del móvil): página que envía la cámara al juego.
import { $ } from "../core/dom.js";
import { loadScript, PEERJS_URL, senderCode } from "./phone.js";

// ---- Página del móvil (modo emisor) ----
export function runSender() {
  $("app").hidden = true; $("sender").hidden = false;
  const st = (t, k = "") => { $("sStatus").textContent = t; $("sStatus").className = k; };
  let facing = "environment", localStream = null, peer = null, call = null, camId = null, autoLens = true;
  // Lista las lentes del móvil y elige sola la ULTRA GRAN ANGULAR (0,5×) si existe: se ve casi el doble de amplio
  async function listLenses() {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && d.deviceId);
    const sel = $("sCam"); sel.innerHTML = '<option value="">(automática)</option>';
    cams.forEach((c, i) => { const o = document.createElement("option"); o.value = c.deviceId; o.textContent = c.label || `Cámara ${i + 1}`; sel.appendChild(o); });
    const ultra = cams.find((c) => /ultra|0[.,]5/i.test(c.label)) || cams.find((c) => /wide|gran angular/i.test(c.label) && !/tele/i.test(c.label) && cams.length > 2);
    const cur = localStream?.getVideoTracks()[0]?.getSettings?.().deviceId;
    if (autoLens && ultra && ultra.deviceId !== cur && facing === "environment") { camId = ultra.deviceId; sel.value = camId; return true; }
    sel.value = camId || "";
    $("sLensHint").textContent = ultra ? "" : "Si tu móvil tiene lente 0,5× (ultra gran angular), elígela en «Lente» para ver más amplio.";
    return false;
  }
  $("sCode").textContent = senderCode.toUpperCase();
  const orient = () => { $("sRotate").hidden = window.innerWidth >= window.innerHeight; };
  window.addEventListener("resize", orient); orient();
  async function connect(sendStream) {
    try {
      if (peer?.destroyed) peer = null;
      if (!peer) {
        st("Conectando…", "busy");
        await loadScript(PEERJS_URL);
        peer = new Peer(undefined, { debug: 0 });
        await new Promise((res, rej) => { peer.on("open", res); peer.on("error", rej); })
          .catch((e) => { peer.destroy(); peer = null; throw e; });
        peer.on("error", (e) => st("Error de conexión: " + (e.type || e), "err"));
        peer.on("disconnected", () => { try { peer.reconnect(); } catch {} });
      }
      if (call) { try { call.close(); } catch {} }
      call = peer.call("arcade-" + senderCode.toUpperCase(), sendStream);
      st("Llamando al juego…", "busy");
      call.on("close", () => st("Desconectado del juego. Pulsa «Reconectar».", "err"));
      const pc = call.peerConnection;
      pc?.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "connected") st("✅ Conectado · deja el móvil apoyado en horizontal enfocando a los jugadores", "ok");
        else if (pc.connectionState === "failed") st("No se pudo conectar. ¿Están el móvil y el ordenador en la misma Wi-Fi? ¿El código es correcto?", "err");
      });
      try { await navigator.wakeLock?.request("screen"); } catch {}
      $("sStart").textContent = "🔄 Reconectar";
    } catch (e) { console.error(e); st("Error: " + (e.type || e.message || e), "err"); }
  }
  async function start() {
    try {
      if (localStream) localStream.getTracks().forEach((t) => t.stop());
      st("Pidiendo permiso de cámara…", "busy");
      const vc = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
      if (camId) vc.deviceId = { exact: camId }; else vc.facingMode = facing;
      localStream = await navigator.mediaDevices.getUserMedia({ video: vc, audio: false });
      const track = localStream.getVideoTracks()[0];
      try { const caps = track.getCapabilities?.() || {}; if (caps.zoom && caps.zoom.min !== undefined) await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] }); } catch {}
      if (await listLenses()) { start(); return; }   // había una lente más amplia: reabrir con ella
      const lbl = track.label || "";
      if (/ultra|0[.,]5/i.test(lbl)) $("sLensHint").textContent = "✅ Usando la lente ultra gran angular (0,5×): se ve más amplio.";
      $("sVideo").srcObject = localStream; $("sVideo").style.transform = facing === "user" ? "scaleX(-1)" : "";
      await $("sVideo").play().catch(() => {});
      await connect(localStream);
    } catch (e) {
      console.error(e);
      st(e.name === "NotAllowedError" ? "Permiso de cámara denegado. Actívalo en los ajustes del navegador y vuelve a intentarlo." : !window.isSecureContext ? "Esta página debe abrirse por https para usar la cámara." : "Error: " + (e.message || e), "err");
    }
  }
  // Al volver a primer plano: mantener la pantalla encendida y recuperar cámara o conexión
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !localStream) return;
    navigator.wakeLock?.request("screen").catch(() => {});
    if (localStream.getVideoTracks()[0]?.readyState !== "live") start();
    else if (call?.peerConnection?.connectionState !== "connected") connect(localStream);
  });
  $("sStart").onclick = start;
  $("sFlip").onclick = () => { facing = facing === "user" ? "environment" : "user"; camId = null; autoLens = facing === "environment"; if (localStream) start(); };
  $("sCam").onchange = (e) => { camId = e.target.value || null; autoLens = false; if (localStream) start(); };
  window.__arcadeSender = { connect, start, status: () => $("sStatus").textContent };   // para pruebas
}
