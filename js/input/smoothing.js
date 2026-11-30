// Suavizado de las manos a 60 FPS entre detecciones y estado de «coger».
import { CONFIG } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { SOLO } from "../core/settings.js";
import { players, state } from "../core/state.js";

// =============================================================================
// 7. SUAVIZADO DE MANOS (render a 60 FPS entre detecciones)
// =============================================================================
export function updatePlayers(dt, now) {
  if (SOLO()) { const q = players[1]; q.active = false; q.landmarks = q.raw = null; for (const h of q.hands) h.visible = false; }
  for (const p of players) {
    if (now - p.lastSeen > CONFIG.PLAYER_TIMEOUT) { p.active = false; p.landmarks = null; p.raw = null; }
    for (const h of p.hands) {
      if (h.visible && now - h.seen > CONFIG.HAND_GRACE) h.visible = false;
      if (h.fingers && now - h.fingersSeen > CONFIG.FINGERS_GRACE) h.fingers = null;
      // "Coger" = pinza o puño (en modo prueba: clic / Espacio)
      const prevGrab = h.grab;
      h.rawGrab = h.visible && (state.input === "test" ? !!h.testGrab : !!(h.fingers && (h.fingers.pinch || h.fingers.closed)));
      // antirrebote: soltar exige 0.1 s sin detectar el gesto (un solo frame malo no suelta el objeto); coger es inmediato
      if (h.rawGrab) h.grabOffT = now;
      h.grab = h.rawGrab || (prevGrab && h.visible && state.input !== "test" && now - h.grabOffT < 0.1);
      if (h.grab && !prevGrab) h.grabT = now;
      h.released = prevGrab && !h.grab;
      h.px = h.x; h.py = h.y;
      if (!h.visible) { h.vx = h.vy = 0; continue; }
      // predicción: entre detecciones se adelanta el objetivo según su velocidad (compensa el retardo de la IA)
      const stale = now - h.seen, lead = stale < 0.12 ? Math.min(0.025 + stale, 0.06) : 0;
      const dx = h.tx + clamp(h.tvx * lead, -25, 25) - h.x, dy = h.ty + clamp(h.tvy * lead, -25, 25) - h.y, d = hyp(dx, dy);
      if (d > 1.2) {   // lerp adaptativo: suave si casi quieto, rápido si hay movimiento grande
        const a = 1 - Math.exp(-CONFIG.SMOOTH_RATE * (1 + Math.min(d / 70, 2.5)) * dt);
        h.x += dx * a; h.y += dy * a;
      }
      const ivx = (h.x - h.px) / dt, ivy = (h.y - h.py) / dt;
      h.vx += (ivx - h.vx) * 0.5; h.vy += (ivy - h.vy) * 0.5;
      // dirección del antebrazo, suavizada
      const da = 1 - Math.exp(-14 * dt);
      h.dx += (h.tdx - h.dx) * da; h.dy += (h.tdy - h.dy) * da;
      const n = hyp(h.dx, h.dy) || 1; h.dx /= n; h.dy /= n;
    }
  }
}
