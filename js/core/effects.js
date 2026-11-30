// Partículas y textos flotantes.
import { rand } from "./utils.js";
import { state } from "./state.js";

// =============================================================================
// 12. EFECTOS (partículas y textos flotantes)
// =============================================================================
export function burst(x, y, color, n, speed) {
  for (let i = 0; i < n && state.particles.length < 300; i++) {
    const a = rand(0, Math.PI * 2), s = rand(0.3, 1) * speed;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.6), max: 0.6, color, r: rand(2, 4.5) });
  }
}
export function popup(x, y, text, color, size = 18) { state.popups.push({ x, y, text, color, size, life: 1.0 }); }
export function updateEffects(dt) {
  for (const q of state.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 500 * dt; q.vx *= 0.97; q.life -= dt; }
  state.particles = state.particles.filter((q) => q.life > 0);
  for (const t of state.popups) { t.y -= 55 * dt; t.life -= dt; }
  state.popups = state.popups.filter((t) => t.life > 0);
  state.shake = Math.max(0, state.shake - dt);
}
