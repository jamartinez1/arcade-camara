import { H, W } from "../config.js";
import { hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, homeX, ids, isKid, penaltyTxt } from "../core/settings.js";
import { addScore, players, plist, prog, reachOf, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc, jumpDuckState } from "./helpers.js";

// =============================================================================
// 31. JUEGO 25 · BOXEO 🥊 (golpea las manoplas rápido; agáchate con el saco)
// =============================================================================
// Seguimiento de una mano: tolera parpadeos de `visible` (0,18 s) y guarda la velocidad máxima
// reciente (pico con caída suave) para no perder un golpe que ocurre entre dos frames.
function track(map, h, dt, now) {
  let m = map.get(h);
  if (!m) { m = { seen: -9, pk: 0, vis: false }; map.set(h, m); }
  const decay = Math.exp(-dt * 7);
  if (h.visible) {
    m.seen = now;
    const seg = dt > 0 ? Math.min(4000, hyp(h.x - h.px, h.y - h.py) / dt) : 0;   // velocidad real del tramo px,py → x,y
    m.pk = Math.max(hyp(h.vx, h.vy), seg, m.pk * decay);
  } else m.pk *= decay;
  m.vis = now - m.seen < 0.18;
  return m;
}
// Distancia del punto (cx,cy) al segmento (ax,ay)→(bx,by): el puñetazo rápido no "salta" la manopla.
function segDist(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return hyp(cx - (ax + dx * t), cy - (ay + dy * t));
}
const popK = (t) => { const k = Math.min(1, t / 0.2), c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };   // easeOutBack

export const BoxGame = {
  name: "Boxeo", emoji: "🥊", hands: "circle",
  desc: "Golpea las manoplas que aparecen con puñetazos rápidos (más velocidad = más puntos). Dos a la vez = ¡doble! Cuando venga el saco… ¡agáchate!",
  tip: "Puñetazos rápidos a las manoplas · agáchate con el saco",
  testHint: "MODO PRUEBA · mueve rápido ratón/flechas a las manoplas · abajo/↓ = agacharse",
  reset() { state.box = { pads: [], timers: [0.8, 1.2], bags: [], bagTimer: [7, 10], combo: [0, 0], lastHit: [-9, -9], fx: [], hm: new WeakMap() }; },
  update(dt, now, spawning) {
    const S = state.box, pg = prog();
    for (const p of plist()) jumpDuckState(p, dt, now);
    for (const id of ids()) {
      const kid = isKid(id), b = reachOf(id);
      S.timers[id] -= dt;
      if (spawning && S.timers[id] <= 0 && S.pads.filter((q) => q.id === id).length < 2) {
        const pair = Math.random() < 0.25, v = [0.25, 0.5, 0.75][Math.floor(Math.random() * 3)], life = (2.0 - pg * 0.8) * (kid ? 1.5 : 1);
        const mk = (u) => ({ id, x: b.x0 + (b.x1 - b.x0) * u, y: b.y0 + (b.y1 - b.y0) * v, r: 30 * (kid ? 1.3 : 1), t: 0, life, hit: false, pair: pair ? now : 0 });
        if (pair) { S.pads.push(mk(0.15), mk(0.85)); } else S.pads.push(mk(Math.random() < 0.5 ? 0.15 : 0.85));
        S.timers[id] = rand(0.7, 1.3) * (1 - pg * 0.4);
      }
      S.bagTimer[id] -= dt;
      if (spawning && S.bagTimer[id] <= 0) { S.bags.push({ id, t: 0, dur: kid ? 2.2 : 1.5, done: false }); S.bagTimer[id] = rand(8, 13); popup((b.x0 + b.x1) / 2, b.y0 - 10, "¡SACO! ¡Agáchate!", "#fbbf24", 20); sfx.beep(false); }
    }
    for (const q of S.pads) { q.t += dt; if (q.t > q.life) q.dead = true; }
    for (const p of plist()) {
      const kid = isKid(p.id), th = kid ? 180 : 350;
      for (const h of p.hands) {
        const m = track(S.hm, h, dt, now);
        if (!m.vis || m.pk < th) continue;
        const sp = m.pk;
        for (const q of S.pads) {
          if (q.dead || q.hit || q.id !== p.id || segDist(h.px, h.py, h.x, h.y, q.x, q.y) > q.r + handR(p) * 0.8) continue;
          q.hit = true; q.dead = true;
          let pts = sp > 1000 ? 3 : sp > 650 ? 2 : 1;
          if (now - S.lastHit[p.id] < 1.0) S.combo[p.id]++; else S.combo[p.id] = 1;
          S.lastHit[p.id] = now;
          const mult = 1 + Math.min(2, Math.floor(S.combo[p.id] / 5));
          let txtS = `+${pts * mult}`;
          if (q.pair) {   // la otra manopla de la pareja golpeada hace < 0,35 s → doble
            const prev = (S.pairHit ||= [null, null])[p.id];
            if (prev && prev.pair === q.pair && now - prev.t < 0.35) { pts *= 2; txtS = `¡DOBLE! +${pts * mult}`; }
            S.pairHit[p.id] = { pair: q.pair, t: now };
          }
          if (state.mode === "playing") { addScore(p, pts * mult); inc(p, "punches"); }
          popup(q.x, q.y - q.r - 8, txtS + (mult > 1 ? ` ×${mult}` : ""), p.color, 16 + pts * 3);
          burst(q.x, q.y, "#ef4444", 14, 200 + sp * 0.2); sfx.smash();
          S.fx.push({ x: q.x, y: q.y, r: q.r, t: 0, col: p.color, big: pts >= 3 });
          state.shake = Math.max(state.shake, pts >= 3 ? 0.18 : 0.08);
        }
      }
    }
    for (const bg of S.bags) {
      bg.t += dt; const p = players[bg.id], b = reachOf(bg.id), k = bg.t / bg.dur;
      bg.x = b.x0 - 60 + (b.x1 - b.x0 + 120) * k; bg.y = b.y0 + (b.y1 - b.y0) * 0.2;
      const cx = p.center ?? (b.x0 + b.x1) / 2;
      if (!bg.done && p.active && Math.abs(bg.x - cx) < 40) {
        bg.done = true;
        if (p.gs.ducking || now - (p.gs.lastDuck ?? -9) < 0.3) { if (state.mode === "playing") { addScore(p, 3); inc(p, "dodges"); } popup(cx, bg.y - 50, "¡Esquivado! +3", p.color, 20); sfx.hit(5); }
        else { if (state.mode === "playing") addScore(p, -2); popup(cx, bg.y - 50, `¡Ay!${penaltyTxt(p, 2)}`, "#f87171", 22); p.gs.hitT = now; S.combo[p.id] = 0; sfx.wrong(); }
      }
      if (bg.t > bg.dur) bg.dead = true;
    }
    for (const f of S.fx) f.t += dt;
    S.fx = S.fx.filter((f) => f.t < 0.45);
    S.pads = S.pads.filter((q) => !q.dead); S.bags = S.bags.filter((q) => !q.dead);
  },
  draw(now) {
    const S = state.box;
    for (const q of S.pads) {
      const k = 1 - q.t / q.life, col = players[q.id].color, s = popK(q.t), urgent = k < 0.3;
      const pulse = urgent ? 1 + Math.sin(now * 24) * 0.05 : 1;
      ctx.save(); ctx.translate(q.x, q.y); ctx.scale(s * pulse, s * pulse);
      groundShadow(3, q.r * 0.95, q.r * 0.8, q.r * 0.22, 0.2);
      glow(urgent ? "#fbbf24" : "rgba(239,68,68,0.7)", 16);
      orb(0, 0, q.r, "#dc2626");
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);   // costura de la manopla
      ctx.beginPath(); ctx.arc(0, 0, q.r * 0.78, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      orb(0, 0, q.r * 0.42, "#fff5f5", { shine: 0.3, rim: false });
      ctx.restore();
      ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 9, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke(); ctx.lineCap = "butt";
      if (q.pair) txt("×2", q.x, q.y - q.r - 16, 13, "#fde047", "center", 900);
    }
    for (const f of S.fx) {   // onda de impacto + destello
      const k = f.t / 0.45;
      ctx.strokeStyle = f.col; ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 5 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.8 + k * (f.big ? 2.6 : 1.9)), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      sparkle(f.x, f.y, f.r * (1.5 - k * 0.6), "#fff7ed", (1 - k) * 0.9);
    }
    for (const bg of S.bags) {
      const sway = Math.sin(now * 5 + bg.id) * 0.06, ax = bg.x, ay = 70;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(sway);
      ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = 3; ctx.setLineDash([6, 3]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, bg.y - 40 - ay); ctx.stroke(); ctx.setLineDash([]);
      const by = bg.y - 40 - ay;
      groundShadow(10, by + 96, 30, 7, 0.22);
      panel(-26, by, 52, 80, 18, "#b91c1c", "#5f1313", "rgba(0,0,0,0.35)");
      ctx.fillStyle = "rgba(255,255,255,0.16)"; rrect(-17, by + 6, 9, 62, 5); ctx.fill();   // brillo lateral
      ctx.fillStyle = "#450a0a"; ctx.fillRect(-26, by + 28, 52, 9); ctx.fillStyle = "#fbbf24"; ctx.fillRect(-26, by + 30, 52, 2);   // cinchas
      orb(0, 0, 5, "#d1d5db", { shine: 0.4, rim: false });
      ctx.restore();
    }
    for (const p of plist()) {
      const g = p.gs, cx = p.center ?? (homeX(p.id));
      const hk = now - (g.hitT ?? -9);
      if (hk < 0.4) { ctx.fillStyle = `rgba(248,113,113,${0.28 * (1 - hk / 0.4)})`; ctx.fillRect(p.id ? W / 2 : 0, 70, W / 2, H - 70); }
      if (S.combo[p.id] >= 5 && now - S.lastHit[p.id] < 1) {
        glow(p.color, 12);
        txt(`COMBO ×${1 + Math.min(2, Math.floor(S.combo[p.id] / 5))}`, cx, 125, 16 + Math.sin(now * 14) * 1.5, p.color, "center", 900);
        ctx.shadowBlur = 0;
      }
    }
  },
  stat: (p) => `${G(p, "punches")} golpes · ${G(p, "dodges")} esquivas`,
};
