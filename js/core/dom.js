// Elementos del DOM, canvas principal, barra de estado y ajuste del tamaño del escenario.
import { H, RS, W } from "../config.js";

// =============================================================================
// 2. DOM, UTILIDADES Y AJUSTES
// =============================================================================
export const $ = (id) => document.getElementById(id);
export const canvas = $("canvas"), ctx = canvas.getContext("2d");
export const video = $("cam");
const gameBox = $("game"), stage = $("stage");
canvas.width = W * RS; canvas.height = H * RS;

export function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text; el.className = kind; el.title = text;
}

// Ajusta el canvas al espacio disponible manteniendo 16:9
function fit() {
  const r = stage.getBoundingClientRect();
  const s = Math.min((r.width - 16) / W, (r.height - 16) / H);
  gameBox.style.width = Math.floor(W * s) + "px";
  gameBox.style.height = Math.floor(H * s) + "px";
}
export function initLayout() { window.addEventListener("resize", fit); fit(); }
