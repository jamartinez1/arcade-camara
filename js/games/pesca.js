import { H, W } from "../config.js";
import { clamp, hyp, pickWeighted, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, ids, isKid, sideSlow } from "../core/settings.js";
import { addScore, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, rrect, shade, sparkle, vgrad } from "../render/draw.js";
import { G, halfRange, inc } from "./helpers.js";

// =============================================================================
// 25. JUEGO 20 · PESCA (mantén la mano sobre un pez para pescarlo)
// =============================================================================
const POND = { x0: 40, y0: 250, x1: W - 40, y1: H - 20 };
const FISH_TYPES = [
  { k: "pez", r: 20, pts: 1, color: "#fb923c", weight: 5, sp: 70 },
  { k: "grande", r: 30, pts: 2, color: "#60a5fa", weight: 3, sp: 50 },
  { k: "dorado", r: 18, pts: 5, color: "#fbbf24", weight: 1, sp: 110 },
  { k: "bota", r: 22, pts: 0, color: "#78350f", weight: 1, sp: 30 },
];
const BUBBLES = [[90, 0.2], [230, 0.55], [380, 0.1], [520, 0.8], [660, 0.4], [790, 0.65], [880, 0.9]];
function spawnFish(home) {
  const t = pickWeighted(FISH_TYPES), [a, b] = halfRange(home);
  state.fish.push({ t, home, x: rand(a + 30, b - 30), y: rand(POND.y0 + 40, POND.y1 - 30), a: rand(0, Math.PI * 2), hook: [0, 0], touch: [false, false], dead: false, ph: rand(0, 6) });
}
function ripple(x, y, size, life = 0.9) { const F = state.fishFx; if (F.rip.length < 28) F.rip.push({ x, y, t: 0, life, size }); }
// Seguimiento de mano: parpadeos de `visible` (0,2 s) y pinza con memoria corta (histéresis).
function track(map, h, now) {
  let m = map.get(h);
  if (!m) { m = { seen: -9, grabSeen: -9 }; map.set(h, m); }
  if (h.visible) { m.seen = now; if (h.grab) m.grabSeen = now; }
  m.vis = now - m.seen < 0.2; m.grab = now - m.grabSeen < 0.15;
  return m;
}
function segDist(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return hyp(cx - (ax + dx * t), cy - (ay + dy * t));
}
function drawFish(f, now) {
  const dir = Math.cos(f.a) >= 0 ? 1 : -1, r = f.t.r, c = f.t.color;
  ctx.save(); ctx.translate(f.x, f.y); ctx.scale(dir, 1);
  if (f.t.k === "bota") {
    ctx.rotate(Math.sin(now * 2 + f.ph) * 0.12);
    const g = ctx.createLinearGradient(0, -22, 0, 16); g.addColorStop(0, shade(c, 0.3)); g.addColorStop(1, shade(c, -0.3));
    ctx.fillStyle = g; rrect(-10, -22, 16, 30, 4); ctx.fill(); rrect(-10, 2, 32, 13, 6); ctx.fill();
    ctx.fillStyle = "#292524"; ctx.fillRect(-10, 12, 32, 4);
    ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(-7, -19, 3, 20);
    ctx.strokeStyle = "#d6d3d1"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(2, -12); ctx.moveTo(-6, -6); ctx.lineTo(2, -6); ctx.stroke();
  } else {
    const wag = Math.sin(now * 10 + f.ph) * 0.3, wagB = Math.sin(now * 10 + f.ph) * r * 0.08;
    ctx.translate(0, wagB);
    const dark = shade(c, -0.3);
    ctx.fillStyle = dark;   // cola
    ctx.beginPath(); ctx.moveTo(-r * 0.7, 0); ctx.quadraticCurveTo(-r * 1.2, -r * 0.2 + wag * r * 0.5, -r * 1.6, -r * 0.65 + wag * r); ctx.lineTo(-r * 1.35, wag * r * 0.9); ctx.lineTo(-r * 1.6, r * 0.65 + wag * r); ctx.quadraticCurveTo(-r * 1.2, r * 0.2 + wag * r * 0.5, -r * 0.7, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.5); ctx.lineTo(r * 0.05, -r * 0.95 - wag * r * 0.3); ctx.lineTo(r * 0.4, -r * 0.45); ctx.fill();   // aleta dorsal
    if (f.t.k === "dorado") glow("#fbbf24", 16);
    const g = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.6);
    g.addColorStop(0, shade(c, 0.1)); g.addColorStop(0.55, c); g.addColorStop(1, shade(c, -0.2));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.beginPath(); ctx.ellipse(r * 0.05, r * 0.28, r * 0.7, r * 0.22, 0, 0, Math.PI); ctx.fill();   // vientre claro
    ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.beginPath(); ctx.ellipse(-r * 0.1, -r * 0.3, r * 0.5, r * 0.1, -0.05, 0, Math.PI * 2); ctx.fill();   // brillo del lomo
    ctx.strokeStyle = "rgba(0,0,0,0.2)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(r * 0.25, 0, r * 0.4, -1.1, 1.1); ctx.stroke();   // agalla
    ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(-r * 0.1, r * 0.15, r * 0.3, r * 0.14, 0.5 + wag * 0.4, 0, Math.PI * 2); ctx.fill();   // aleta lateral
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(r * 0.6, -r * 0.15, r * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(r * 0.63, -r * 0.2, r * 0.035, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
export const FishGame = {
  name: "Pesca", emoji: "🎣", hands: "circle",
  desc: "Tranquilo: sigue un pez con la mano hasta llenar el círculo, o haz pinza encima para pescarlo al momento. El dorado vale 5… ¡y cuidado con la bota!",
  tip: "Sigue un pez con la mano hasta pescarlo",
  reset() { state.fish = []; state.caught = []; state.fishFx = { rip: [], hm: new WeakMap() }; },
  update(dt, now, spawning) {
    const F = state.fishFx;
    for (const id of ids()) if (spawning && state.fish.filter((f) => f.home === id).length < 4) spawnFish(id);
    for (const f of state.fish) {
      const [a, b] = halfRange(f.home), hooked = f.hook[0] > 0 || f.hook[1] > 0;
      f.a += rand(-1, 1) * dt * 2.5;
      const v = f.t.sp * (hooked ? 0.35 : 1) * sideSlow(f.x);
      f.x += Math.cos(f.a) * v * dt; f.y += Math.sin(f.a) * v * dt * 0.6;
      if (f.x < a + 20 || f.x > b - 20) { f.a = Math.PI - f.a; f.x = clamp(f.x, a + 20, b - 20); }
      if (f.y < POND.y0 + 25 || f.y > POND.y1 - 20) { f.a = -f.a; f.y = clamp(f.y, POND.y0 + 25, POND.y1 - 20); }
      f.touch = [false, false]; f.pinch = -1;
      if (Math.random() < dt * (hooked ? 3 : 0.5)) ripple(f.x, f.y, f.t.r * (hooked ? 1.8 : 1.3), hooked ? 0.6 : 0.9);   // estela en el agua
    }
    for (const p of plist()) for (const h of p.hands) {
      const m = track(F.hm, h, now);
      if (!m.vis) continue;
      for (const f of state.fish) {
        if (f.dead) continue;
        // sin saltos: se mira el segmento recorrido; si ya la sigue, el radio es algo más tolerante
        const lim = f.t.r + handR(p) * (f.hook[p.id] > 0 ? 0.95 : 0.7);
        if (segDist(h.px, h.py, h.x, h.y, f.x, f.y) < lim) { f.touch[p.id] = true; if (m.grab) f.pinch = p.id; }
      }
    }
    for (const f of state.fish) for (const p of plist()) {
      if (f.dead) break;
      const need = isKid(p.id) ? 0.7 : 1.0;
      if (!f.touch[p.id]) { f.hook[p.id] = Math.max(0, f.hook[p.id] - dt * 1.5); continue; }
      f.hook[p.id] += dt * (f.pinch === p.id ? 5 : 1);   // pinza = pescar casi al instante
      if (f.hook[p.id] < need) continue;
      f.dead = true;
      state.caught.push({ x: f.x, y: f.y, t: 0, f, id: p.id });
      if (f.t.k === "bota") { popup(f.x, f.y - 30, "¡Una bota! 🥾", "#fbbf24", 20); sfx.wrong(); }
      else {
        if (state.mode === "playing") { addScore(p, f.t.pts); inc(p, "fish"); }
        popup(f.x, f.y - 30, `¡Pescado! +${f.t.pts}`, f.t.k === "dorado" ? "#fbbf24" : p.color, 18 + f.t.pts * 2); sfx.win();
      }
      burst(f.x, f.y, "#bae6fd", 16, 260);
      ripple(f.x, f.y, 60, 1.1); ripple(f.x, f.y, 36, 0.8);
    }
    for (const c of state.caught) c.t += dt;
    state.caught = state.caught.filter((c) => c.t < 0.9);
    state.fish = state.fish.filter((f) => !f.dead);
    for (const r of F.rip) r.t += dt;
    F.rip = F.rip.filter((r) => r.t < r.life);
  },
  draw(now) {
    const pw = POND.x1 - POND.x0, ph = POND.y1 - POND.y0;
    ctx.save(); rrect(POND.x0, POND.y0, pw, ph, 40); ctx.clip();
    vgrad(POND.x0, POND.y0, pw, ph, "rgba(34,150,180,0.6)", "rgba(6,38,64,0.82)");
    ctx.strokeStyle = "rgba(186,230,253,0.11)"; ctx.lineWidth = 2;   // ondas suaves de la superficie
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      for (let x = POND.x0; x <= POND.x1; x += 24) { const y = POND.y0 + 36 + i * 52 + Math.sin(x * 0.02 + now * 1.2 + i * 1.7) * 5; if (x === POND.x0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(224,242,254,0.35)";   // burbujas que suben
    for (const [bx, ph0] of BUBBLES) { const k = (now * 0.12 + ph0) % 1, by = POND.y1 - k * ph; ctx.beginPath(); ctx.arc(bx + Math.sin(now * 2 + bx) * 5, by, 2 + ph0 * 2.5, 0, Math.PI * 2); ctx.fill(); }
    for (const r of state.fishFx.rip) {   // ondas de los peces y de las capturas
      const k = r.t / r.life; ctx.strokeStyle = "rgba(224,242,254,0.8)"; ctx.globalAlpha = (1 - k) * 0.45; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.size * (0.4 + k * 1.3), r.size * (0.4 + k * 1.3) * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const f of state.fish) groundShadow(f.x + 8, f.y + f.t.r * 0.9, f.t.r * 1.1, f.t.r * 0.28, 0.18);   // sombra en el fondo
    ctx.restore();
    ctx.strokeStyle = "rgba(186,230,253,0.4)"; ctx.lineWidth = 3; rrect(POND.x0, POND.y0, pw, ph, 40); ctx.stroke();   // orilla
    ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2; rrect(POND.x0 + 5, POND.y0 + 5, pw - 10, ph - 10, 36); ctx.stroke();
    for (const f of state.fish) {
      drawFish(f, now);
      if (f.t.k === "dorado") { const a = now * 3 + f.ph; sparkle(f.x + Math.cos(a) * f.t.r * 1.2, f.y + Math.sin(a) * f.t.r * 0.8, 5 + Math.sin(now * 8 + f.ph) * 2, "#fff", 0.85); }
      for (const p of plist()) if (f.hook[p.id] > 0) {
        const need = isKid(p.id) ? 0.7 : 1.0, R = f.t.r + 12;
        ctx.strokeStyle = "rgba(0,0,0,0.3)"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, Math.PI * 2); ctx.stroke();
        glow(p.color, 10); ctx.strokeStyle = p.color; ctx.lineWidth = 4; ctx.lineCap = "round";
        ctx.beginPath(); ctx.arc(f.x, f.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, f.hook[p.id] / need)); ctx.stroke();
        ctx.shadowBlur = 0; ctx.lineCap = "butt";
      }
    }
    for (const c of state.caught) {   // el pez salta fuera del agua
      const k = c.t / 0.9, f = { ...c.f, x: c.x + (c.id ? 1 : -1) * k * 120, y: c.y - Math.sin(k * Math.PI) * 140 - k * 60, a: c.id ? 0 : Math.PI };
      ctx.globalAlpha = 1 - k * 0.5;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate((c.id ? 1 : -1) * (k - 0.5) * 2.2); ctx.translate(-f.x, -f.y);   // da una voltereta
      drawFish(f, now); ctx.restore(); ctx.globalAlpha = 1;
      if (k < 0.7) sparkle(f.x - (c.id ? 1 : -1) * 18, f.y + 6, 7 * (1 - k), "#e0f2fe", 1 - k);
    }
  },
  stat: (p) => `${G(p, "fish")} peces`,
};
