import { H, W } from "../config.js";
import { clamp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { isKid } from "../core/settings.js";
import { addScore, players, plist, prog, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, panel, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { bodyU, G, halfRange, inc, jumpDuckState } from "./helpers.js";

// =============================================================================
// 33. JUEGO 27 · ESQUÍ ⛷️ (muévete a los lados, agáchate para acelerar, salta en las rampas)
// =============================================================================
const SKI_Y = H - 110, HORIZON = 70, TUCK_HOLD = 0.25, LOST_HOLD = 0.7;
const hash = (n) => { const s = Math.sin(n * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); };

function drawTree(x, y, r) {
  const k = r / 18;
  groundShadow(x + 6 * k, y + 20 * k, 20 * k, 6 * k, 0.22);
  ctx.fillStyle = "#78350f"; ctx.fillRect(x - 4 * k, y + 10 * k, 8 * k, 12 * k);
  for (const [dy, w, c] of [[14, 22, "#14532d"], [-2, 19, "#166534"], [-18, 15, "#15803d"]]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y + (dy - 26) * k); ctx.lineTo(x - w * k, y + dy * k + 6 * k); ctx.lineTo(x + w * k, y + dy * k + 6 * k); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.beginPath(); ctx.moveTo(x, y + (dy - 26) * k); ctx.lineTo(x - w * 0.45 * k, y + (dy - 12) * k); ctx.lineTo(x + w * 0.45 * k, y + (dy - 12) * k); ctx.closePath(); ctx.fill();   // nieve
  }
}

export const SkiGame = {
  name: "Esquí", emoji: "⛷️", hands: "none", layout: "monitor",
  desc: "Baja la pista: desplázate a los lados para pasar entre las banderas (+1), agáchate para ir más rápido y salta en las rampas (+3). ¡Cuidado con los árboles!",
  tip: "Muévete a los lados · agáchate = velocidad · salta en las rampas",
  testHint: "MODO PRUEBA · J1: ratón a los lados, abajo = agacharse, arriba = saltar · J2: ←/→, ↓, ↑",
  reset() {
    state.ski = {
      pl: [0, 1].map((id) => ({ x: halfRange(id)[0] + 200, px: halfRange(id)[0] + 200, u: 0.5, speed: 0, crash: 0, air: 0, dist: 0, nextGate: 0.5, n: 0, seen: 0, trail: [], spray: 0 })),
      objs: [], fx: [], scroll: 0,
    };
  },
  update(dt, now, spawning) {
    const S = state.ski, pg = prog();
    S.scroll += dt * (200 + pg * 120);
    for (const p of plist()) jumpDuckState(p, dt, now);
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id), [a, b] = halfRange(p.id), g = p.gs;
      // posición lateral: si se pierde el seguimiento un momento, se mantiene la última conocida
      const lost = state.input === "camera" && p.center === null;
      if (!lost) { P.seen = now; P.u += (bodyU(p) - P.u) * (1 - Math.exp(-14 * dt)); }
      else if (now - P.seen > LOST_HOLD) P.u += (0.5 - P.u) * (1 - Math.exp(-1.5 * dt));
      const tx = a + 40 + P.u * (b - a - 80);
      P.px = P.x;
      P.x += (tx - P.x) * (1 - Math.exp(-(P.crash > 0 ? 3 : 10) * dt));
      const tuck = (g.ducking || now - (g.lastDuck ?? -9) < TUCK_HOLD) && P.crash <= 0;   // el agachado aguanta un instante si parpadea el seguimiento
      P.tuck = tuck;
      const base = (230 + pg * 150) * (kid ? 0.7 : 1) * (tuck ? 1.5 : 1) * (P.crash > 0 ? 0.3 : 1);
      P.speed += (base - P.speed) * (1 - Math.exp(-3 * dt));
      P.crash = Math.max(0, P.crash - dt); P.air = Math.max(0, P.air - dt);
      P.dist += P.speed * dt / 60; p.meters = P.dist;
      P.nextGate -= dt * (P.speed / 260);
      // estela de huellas que baja con la pista
      for (const t of P.trail) t.y += P.speed * dt;
      if (P.air <= 0 && P.speed > 40) P.trail.push({ x: P.x, y: SKI_Y + 4 });
      while (P.trail.length && P.trail[0].y > H + 10) P.trail.shift();
      if (P.trail.length > 90) P.trail.shift();
      // nieve levantada
      P.spray -= dt;
      if (P.air <= 0 && P.spray <= 0 && S.fx.length < 80) { P.spray = tuck ? 0.03 : 0.07; S.fx.push({ x: P.x + rand(-8, 8), y: SKI_Y + 4, vx: rand(-40, 40), vy: rand(30, 90), t: 0, life: rand(0.3, 0.6), r: rand(1.5, 3.5) }); }
      if (spawning && P.nextGate <= 0) {
        P.n++;
        const w = kid ? 180 : 130, gx = rand(a + 60 + w / 2, b - 60 - w / 2);
        if (P.n % 6 === 0) S.objs.push({ id: p.id, k: "ramp", x: gx, y: -40, py: -40, w: 110 });
        else {
          S.objs.push({ id: p.id, k: "gate", x: gx, y: -40, py: -40, w, passed: false });
          if (Math.random() < 0.35) { const side = Math.random() < 0.5 ? -1 : 1; S.objs.push({ id: p.id, k: "tree", x: clamp(gx + side * (w / 2 + rand(50, 110)), a + 25, b - 25), y: -40 - rand(60, 160), py: -100, r: 18 }); }
        }
        P.nextGate = rand(1.0, 1.4);
      }
    }
    for (const f of S.fx) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    S.fx = S.fx.filter((f) => f.t < f.life);
    for (const o of S.objs) {
      const P = S.pl[o.id], p = players[o.id];
      o.py = o.y; o.y += P.speed * dt;
      // el objeto cruza la línea del esquiador en este frame (segmento py→y, no sólo el instante)
      if (!o.passed && o.y >= SKI_Y) {
        o.passed = true;
        const k = clamp((SKI_Y - o.py) / Math.max(1e-6, o.y - o.py), 0, 1), xAt = P.px + (P.x - P.px) * k;
        const dxMin = Math.min(Math.abs(o.x - P.x), Math.abs(o.x - xAt));   // más indulgente en puertas y rampas
        const dx = Math.abs(o.x - xAt);
        if (o.k === "gate") {
          if (dxMin < o.w / 2) { const pts = P.tuck ? 2 : 1; if (state.mode === "playing") { addScore(p, pts); inc(p, "gates"); } popup(o.x, SKI_Y - 60, `+${pts}`, p.color, 16); sfx.hit(3); o.ok = true; }
          else { popup(o.x, SKI_Y - 60, "¡Puerta!", "#fbbf24", 16); sfx.miss(); }
        } else if (o.k === "ramp" && dxMin < o.w / 2) {
          if (p.gs.jumping || now - (p.gs.lastJump ?? -9) < 0.35) { P.air = 0.7; if (state.mode === "playing") { addScore(p, 3); inc(p, "jumps"); } popup(o.x, SKI_Y - 80, "¡SALTO! +3", p.color, 22); sfx.win(); burst(P.x, SKI_Y, "#fde047", 16, 260); }
          else popup(o.x, SKI_Y - 60, "¡Salta en la rampa!", "#fbbf24", 14);
        } else if (o.k === "tree" && dx < o.r + 16 && P.air <= 0 && P.crash <= 0) {
          P.crash = 1.2; popup(P.x, SKI_Y - 70, "¡Árbol!", "#f87171", 22); burst(P.x, SKI_Y - 20, "#fff", 20, 260); state.shake = 0.2; sfx.boom();
        }
      }
      if (o.y > H + 80) o.dead = true;
    }
    S.objs = S.objs.filter((o) => !o.dead);
  },
  draw(now) {
    const S = state.ski;
    // pista: degradado de nieve + montañas lejanas y pinos (parallax lento)
    vgrad(0, HORIZON, W, H - HORIZON, "rgba(226,240,255,0.2)", "rgba(255,255,255,0.1)");
    ctx.fillStyle = "rgba(148,163,184,0.28)"; ctx.beginPath(); ctx.moveTo(0, HORIZON);
    for (let i = 0; i <= 12; i++) ctx.lineTo(i * W / 12, HORIZON - 14 - hash(i + Math.floor(S.scroll / 4000)) * 26 - (i % 2) * 8);
    ctx.lineTo(W, HORIZON); ctx.fill();
    ctx.fillStyle = "rgba(71,85,105,0.35)";
    for (let i = 0; i < 16; i++) { const x = ((i * 63 + 20 - S.scroll * 0.02) % (W + 60) + W + 60) % (W + 60) - 30; ctx.beginPath(); ctx.moveTo(x, HORIZON - 14); ctx.lineTo(x - 7, HORIZON + 4); ctx.lineTo(x + 7, HORIZON + 4); ctx.fill(); }
    // surcos laterales de la pista que pasan (sensación de velocidad)
    ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 14; i++) { const y = (S.scroll * (0.6 + (i % 3) * 0.15) + i * 61) % (H - HORIZON) + HORIZON, x = (i * 173) % W; ctx.moveTo(x, y); ctx.lineTo(x + 26, y + 3); }
    ctx.stroke();
    // huellas
    for (const p of plist()) {
      const P = S.pl[p.id]; if (P.trail.length < 2) continue;
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(100,116,139,0.35)";
      for (const off of [-7, 7]) { ctx.beginPath(); ctx.moveTo(P.trail[0].x + off, P.trail[0].y); for (const t of P.trail) ctx.lineTo(t.x + off, t.y); ctx.stroke(); }
    }
    // objetos (ordenados por y para que los lejanos queden detrás)
    for (const o of S.objs) {
      if (o.k === "gate") {
        ctx.strokeStyle = o.ok ? "rgba(134,239,172,0.55)" : "rgba(255,255,255,0.4)"; ctx.lineWidth = 2; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(o.x - o.w / 2, o.y); ctx.lineTo(o.x + o.w / 2, o.y); ctx.stroke(); ctx.setLineDash([]);
        for (const [sx, col] of [[-1, "#ef4444"], [1, "#3b82f6"]]) {
          const fx = o.x + sx * o.w / 2, wave = Math.sin(now * 8 + o.x * 0.1 + sx) * 3;
          groundShadow(fx + 4, o.y + 2, 8, 3, 0.2);
          ctx.strokeStyle = "#f1f5f9"; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(fx, o.y); ctx.lineTo(fx, o.y - 38); ctx.stroke();
          ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(fx, o.y - 38); ctx.quadraticCurveTo(fx - sx * 12, o.y - 36 + wave, fx - sx * 24, o.y - 31 + wave * 1.5); ctx.lineTo(fx, o.y - 22); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.fillRect(fx - 1, o.y - 38, 2, 38);
        }
      } else if (o.k === "tree") drawTree(o.x, o.y, o.r);
      else {
        const hw = o.w / 2;
        groundShadow(o.x, o.y + 16, hw, 6, 0.22);
        ctx.fillStyle = "#b45309"; ctx.beginPath(); ctx.moveTo(o.x - hw, o.y + 14); ctx.lineTo(o.x + hw, o.y + 14); ctx.lineTo(o.x + hw, o.y - 12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.moveTo(o.x - hw, o.y + 14); ctx.lineTo(o.x + hw, o.y + 14); ctx.lineTo(o.x + hw, o.y - 12); ctx.lineTo(o.x + hw * 0.2, o.y - 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillRect(o.x - hw, o.y + 12, o.w, 2);
        txt("RAMPA ⬆", o.x, o.y - 18, 12, "#fde047", "center", 900);
      }
    }
    // nieve levantada
    ctx.fillStyle = "#fff";
    for (const f of S.fx) { ctx.globalAlpha = (1 - f.t / f.life) * 0.7; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const p of plist()) {
      const P = S.pl[p.id], g = p.gs, tuck = P.tuck, air = P.air > 0, s = air ? 1.25 : tuck ? 0.75 : 1;
      const lift = air ? Math.sin(P.air / 0.7 * Math.PI) * 40 : 0, y = SKI_Y - lift;
      groundShadow(P.x, SKI_Y + 6, 26 - lift * 0.3, 7, 0.25 - lift * 0.002);
      const tilt = clamp((P.x - P.px) * 0.05, -0.35, 0.35);
      ctx.save(); ctx.translate(P.x, y + 6); ctx.rotate(tilt); ctx.translate(-P.x, -(y + 6));
      ctx.lineCap = "round"; ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(P.x - 16, y + 8); ctx.lineTo(P.x - 4, y - 30); ctx.moveTo(P.x + 16, y + 8); ctx.lineTo(P.x + 4, y - 30); ctx.stroke();
      ctx.strokeStyle = "#e11d48"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(P.x - 16, y + 8); ctx.lineTo(P.x - 12, y - 4); ctx.moveTo(P.x + 16, y + 8); ctx.lineTo(P.x + 12, y - 4); ctx.stroke();
      const flash = P.crash > 0 && Math.sin(now * 20) > 0;
      const col = flash ? "#f87171" : p.color, sc = 0.75 * s;
      // cuerpo con volumen: torso, casco y gafas
      ctx.strokeStyle = shade(col, -0.35); ctx.lineWidth = 8 * sc; ctx.beginPath(); ctx.moveTo(P.x, y - 36 * sc); ctx.lineTo(P.x - 14 * sc, y); ctx.moveTo(P.x, y - 36 * sc); ctx.lineTo(P.x + 14 * sc, y); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 12 * sc; ctx.beginPath(); ctx.moveTo(P.x, y - 78 * sc); ctx.lineTo(P.x, y - 38 * sc); ctx.stroke();
      ctx.lineWidth = 6 * sc; ctx.strokeStyle = shade(col, -0.2); ctx.beginPath(); ctx.moveTo(P.x, y - 70 * sc); ctx.lineTo(P.x - 22 * sc, y - 46 * sc); ctx.moveTo(P.x, y - 70 * sc); ctx.lineTo(P.x + 22 * sc, y - 46 * sc); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(P.x, y - 92 * sc, 13 * sc, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#0f172a"; ctx.fillRect(P.x - 9 * sc, y - 95 * sc, 18 * sc, 6 * sc);
      ctx.fillStyle = "rgba(125,211,252,0.8)"; ctx.fillRect(P.x - 7 * sc, y - 94 * sc, 6 * sc, 3 * sc);
      ctx.restore();
      if (tuck && P.speed > 250) { ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2; ctx.beginPath(); for (const o of [-16, 0, 16]) { ctx.moveTo(P.x + o, y - 120); ctx.lineTo(P.x + o, y - 100); } ctx.stroke(); }
      if (air) sparkle(P.x + 18, y - 100, 9, "#fde047", 0.8);
      panel(P.x - 44, y + 12, 88, 18, 8, "rgba(15,23,42,0.7)", "rgba(15,23,42,0.7)");
      txt(`${Math.round(P.speed / 3)} km/h${tuck ? " · TUCK" : ""}`, P.x, y + 25, 12, "#fff", "center", 800);
    }
  },
  stat: (p) => `${G(p, "gates")} puertas · ${G(p, "jumps")} saltos`,
};
