// Niveles de rendimiento (resolución de la IA, frecuencia de dedos y efectos).
import { settings } from "./settings.js";
import { state } from "./state.js";

// --- Rendimiento: resolución de la IA, frecuencia de la detección de dedos y efectos ---
export const PERF = {
  alto:  { inferW: 640, hands: 1, lowFx: false },   // dedos en cada frame de cámara
  medio: { inferW: 512, hands: 2, lowFx: false },   // dedos cada 2 frames
  bajo:  { inferW: 416, hands: 0, lowFx: true },    // sin dedos, sin brillos
};
export const PERF_ORDER = ["alto", "medio", "bajo"];
export const perfIndex = () => (settings.perf === "auto" ? state.perfAuto : Math.max(0, PERF_ORDER.indexOf(settings.perf)));
export const perf = () => PERF[PERF_ORDER[perfIndex()]];
