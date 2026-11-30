// Utilidades matemáticas sin dependencias.

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hyp = Math.hypot;
export function pickWeighted(list) {
  let r = Math.random() * list.reduce((s, t) => s + t.weight, 0);
  for (const t of list) if ((r -= t.weight) <= 0) return t;
  return list[0];
}
// Distancia de un punto a un segmento
export function distPointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 ? clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1) : 0;
  return hyp(px - (ax + dx * t), py - (ay + dy * t));
}
