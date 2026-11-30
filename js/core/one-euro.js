// Filtro One Euro para suavizar cada landmark.
import { CONFIG } from "../config.js";
import { settings } from "./settings.js";

// -----------------------------------------------------------------------------
// Filtro One Euro (Casiez et al.): quita el temblor cuando el punto está casi quieto
// y apenas añade retardo cuando se mueve rápido.
// -----------------------------------------------------------------------------
export class OneEuro {
  constructor() { this.x = null; this.dx = 0; this.t = 0; this.setParams(); }
  setParams() { [this.minCutoff, this.beta] = CONFIG.SMOOTH_PRESETS[settings.smooth] || CONFIG.SMOOTH_PRESETS.medio; this.dCutoff = CONFIG.EURO_DCUTOFF; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.t = t; this.dx = 0; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * ((x - this.x) / dt - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    return this.x;
  }
  reset() { this.x = null; }
}
