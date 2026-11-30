// Modo prueba: ratón (J1) + teclado (J2).
import { H, W } from "../config.js";
import { clamp, hyp } from "../core/utils.js";
import { canvas } from "../core/dom.js";
import { SOLO } from "../core/settings.js";
import { players, state } from "../core/state.js";
import { audio } from "../core/audio.js";
import { setHandTarget } from "./tracking.js";
import { startCountdown } from "../core/flow.js";

// =============================================================================
// 6. ENTRADA DE PRUEBA: RATÓN (J1) + TECLADO (J2)
// =============================================================================
export const test = { mx: W * 0.3, my: H * 0.7, mIn: false, mDown: false, kx: W * 0.7, ky: H * 0.7, keys: new Set() };

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
export function initTestInput() {
  canvas.addEventListener("pointermove", (e) => { const p = canvasPos(e); test.mx = p.x; test.my = p.y; test.mIn = true; });
  canvas.addEventListener("pointerleave", () => { test.mIn = false; test.mDown = false; });
  canvas.addEventListener("pointerdown", (e) => {
    audio();
    if (state.mode === "calib") { startCountdown(); return; }
    const p = canvasPos(e); test.mx = p.x; test.my = p.y; test.mIn = true; test.mDown = true;
  });
  window.addEventListener("pointerup", () => { test.mDown = false; });
}

// En modo prueba la espada se inclina según el movimiento
function testDir(h) {
  const dx = clamp(h.vx / 1400, -0.9, 0.9), dy = -1, l = hyp(dx, dy);
  h.tdx = dx / l; h.tdy = dy / l;
}
export function updateTestInput(dt, now) {
  if (state.input !== "test") return;
  const p1 = players[0];
  if (test.mIn) {
    p1.active = true; p1.lastSeen = now; p1.center = test.mx;
    setHandTarget(p1.hands[1], test.mx + (test.mDown ? 26 : 0), test.my, now); testDir(p1.hands[1]);
    if (test.mDown) { setHandTarget(p1.hands[0], test.mx - 26, test.my, now); testDir(p1.hands[0]); }
  }
  if (!test.mDown || !test.mIn) p1.hands[0].visible = false;   // al soltar, desaparece al instante
  if (!test.mIn) p1.hands[1].visible = false;
  p1.hands[0].testGrab = p1.hands[1].testGrab = test.mDown;

  const k = test.keys, sp = 800 * dt;
  if (k.has("ArrowLeft") || k.has("KeyA")) test.kx -= sp;
  if (k.has("ArrowRight") || k.has("KeyD")) test.kx += sp;
  if (k.has("ArrowUp") || k.has("KeyW")) test.ky -= sp;
  if (k.has("ArrowDown") || k.has("KeyS")) test.ky += sp;
  test.kx = clamp(test.kx, 0, W); test.ky = clamp(test.ky, 0, H);
  if (SOLO()) return;   // en solitario el teclado no maneja a nadie
  const grab = k.has("Space") || k.has("Enter");
  const p2 = players[1];
  p2.active = true; p2.lastSeen = now; p2.center = test.kx;
  setHandTarget(p2.hands[0], test.kx - (grab ? 26 : 0), test.ky, now); testDir(p2.hands[0]);
  if (grab) { setHandTarget(p2.hands[1], test.kx + 26, test.ky, now); testDir(p2.hands[1]); }
  else p2.hands[1].visible = false;
  p2.hands[0].testGrab = p2.hands[1].testGrab = grab;
}
