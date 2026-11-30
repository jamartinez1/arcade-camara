import { CONFIG, H, W } from "../config.js";
import { clamp, hyp, pickWeighted, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, sideSlow } from "../core/settings.js";
import { addScore, pickTargetPlayer, players, plist, prog, reachX, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { drawRound, makeRoundSprite, star } from "../render/sprites.js";
import { glow, groundShadow, sparkle, txt, vgrad } from "../render/draw.js";

// Tolera que h.visible parpadee: la mano cuenta como presente 0.12 s tras perderse
const seen = (h, now) => { if (h.visible) h._vis = now; return h.visible || now - (h._vis ?? -9) < 0.12; };

// =============================================================================
// 9. JUEGO 1 · PELOTAS LOCAS
// =============================================================================
const BALL_TYPES = [
  { key: "tenis",  r: 26, g: 780,  pts: 1, weight: 5, color: "#a3e635", drag: 0.05 },
  { key: "rapida", r: 18, g: 1080, pts: 2, weight: 3, color: "#f87171", drag: 0.02 },
  { key: "playa",  r: 44, g: 420,  pts: 1, weight: 2, color: "#ffffff", drag: 0.55 },
  { key: "dorada", r: 22, g: 900,  pts: 5, weight: 1, color: "#fbbf24", drag: 0.05 },
];
for (const t of BALL_TYPES) {
  t.sprite = makeRoundSprite(t.r, (g, c, r, size) => {
    if (t.key === "playa") {
      ["#ef4444", "#ffffff", "#3b82f6", "#ffffff", "#facc15", "#ffffff"].forEach((col, i) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(c, c); g.arc(c, c, r, (i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2); g.fill();
      });
      g.fillStyle = "#fff"; g.beginPath(); g.arc(c, c, r * 0.18, 0, Math.PI * 2); g.fill();
      return;
    }
    g.fillStyle = t.color; g.fillRect(0, 0, size, size);
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = r * 0.12;
    if (t.key === "tenis") {
      g.beginPath(); g.arc(c - r * 1.15, c, r, -0.9, 0.9); g.stroke();
      g.beginPath(); g.arc(c + r * 1.15, c, r, Math.PI - 0.9, Math.PI + 0.9); g.stroke();
    } else if (t.key === "rapida") {
      g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(0, c - r * 0.16, size, r * 0.32);
    } else {
      g.fillStyle = "#fff7cc"; star(g, c, c, r * 0.6, r * 0.25); g.fill();
    }
  });
}

function spawnBall() {
  const t = pickWeighted(BALL_TYPES);
  state.balls.push({
    t, r: t.r, x: reachX(pickTargetPlayer(), t.r), y: -t.r - 4, vx: rand(-90, 90), vy: rand(40, 160),
    angle: rand(0, 6.28), spin: rand(-2, 2), state: "free", holder: -1, holdT: 0, grabSpread: 0,
    sq: 0, trail: [], chain: 0, lastHitter: -1, entered: false, hitCD: [0, 0], noGrab: [0, 0], ignore: [0, 0], dead: false,
  });
}
function integrateBall(b, dt) {
  const t = b.t;
  b.vy += t.g * dt * sideSlow(b.x);
  const drag = 1 - t.drag * dt; b.vx *= drag; b.vy *= drag;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.angle += b.spin * dt; b.spin *= 1 - 0.6 * dt;
  if (b.y > b.r) b.entered = true;
  if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.85; b.spin *= -0.7; b.sq = Math.max(b.sq, 0.18); }
  if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.85; b.spin *= -0.7; b.sq = Math.max(b.sq, 0.18); }
  if (b.entered && b.y < b.r && b.vy < 0) { b.y = b.r; b.vy = Math.abs(b.vy) * 0.7; }
  if (b.y - b.r > H + 10) b.dead = true;   // tocó el suelo
}
function capSpeed(b) {
  const s = hyp(b.vx, b.vy);
  if (s > CONFIG.MAX_BALL_SPEED) { const k = CONFIG.MAX_BALL_SPEED / s; b.vx *= k; b.vy *= k; }
}
const handAt = (h, f) => ({ x: h.px + (h.x - h.px) * f, y: h.py + (h.y - h.py) * f });

// Atrapar: ambas manos cerca y la pelota entre ellas
function tryGrab(p, f, now) {
  if (p.holding) return;
  const [L, R] = p.hands;
  let best = null, bestD = Infinity, hand = null, spread = 0;
  // a) Una mano CERRADA (puño o pinza) que toca la pelota → la coge
  for (const h of p.hands) {
    if (!h.visible || !h.grab || now < h.noGrabUntil || now - h.grabT > CONFIG.GRAB_WINDOW) continue;
    const hp = handAt(h, f), HR = handR(p);
    for (const b of state.balls) {
      if (b.state !== "free" || b.dead || now < b.noGrab[p.id]) continue;
      const d = hyp(b.x - hp.x, b.y - hp.y);
      if (d < b.r + HR + 12 && d < bestD) { best = b; bestD = d; hand = h; }
    }
  }
  // b) Las dos manos juntas alrededor de la pelota (sin dedos también funciona)
  if (!best && L.visible && R.visible) {
    const a = handAt(L, f), b2 = handAt(R, f);
    const mx = (a.x + b2.x) / 2, my = (a.y + b2.y) / 2; spread = hyp(a.x - b2.x, a.y - b2.y);
    for (const b of state.balls) {
      if (b.state !== "free" || b.dead || now < b.noGrab[p.id]) continue;
      if (spread > 2 * b.r + 2 * handR(p) + 20) continue;
      const d = hyp(b.x - mx, b.y - my);
      if (d < b.r + CONFIG.GRAB_MARGIN && d < bestD) { best = b; bestD = d; }
    }
  }
  if (!best) return;
  const b = best;
  b.state = "held"; b.holder = p.id; b.holdT = 0; b.grabSpread = spread; b.holdHand = hand;
  p.holding = b;
  const passed = b.lastHitter !== -1 && b.lastHitter !== p.id;
  b.chain++; b.lastHitter = p.id;
  if (state.mode === "playing") {
    const pts = b.t.pts * 2 + (passed ? 2 : 0);
    addScore(p, pts); p.catches++;
    popup(b.x, b.y - b.r - 12, passed ? `¡PASE! +${pts}` : `¡ATRAPADA! +${pts}`, p.color, 22);
  }
  burst(b.x, b.y, p.color, 14, 260);
  passed ? sfx.pass() : sfx.catch();
}
// Sujetando: sigue al centro de las manos; se lanza al separarlas o moverlas rápido
function updateHeld(p, dt, now) {
  const b = p.holding; if (!b) return;
  const [L, R] = p.hands;
  const both = L.visible && R.visible;
  b.holdT += dt;
  let reason = null, mvx = b.vx, mvy = b.vy;
  if (b.holdHand) {   // cogida con una mano: se suelta al ABRIR la mano (sale con la velocidad de la mano)
    const h = b.holdHand;
    mvx = h.vx; mvy = h.vy;
    if (!h.visible) reason = "lost";
    else if (!h.grab) reason = "open";
    else if (hyp(mvx, mvy) > CONFIG.THROW_SPEED * 1.15 && b.holdT > 0.12) reason = "flick";
    else if (b.holdT > CONFIG.HOLD_MAX) reason = "timeout";
    if (reason) { b.holdHand = null; h.noGrabUntil = now + 0.4; throwBall(p, b, mvx, mvy, now); return; }
    const a = 1 - Math.exp(-28 * dt);
    b.x = clamp(b.x + (h.x - b.x) * a, b.r, W - b.r); b.y = clamp(b.y + (h.y - b.y) * a, b.r, H - b.r);
    b.vx = mvx; b.vy = mvy; b.angle += (mvx / b.r) * dt * 0.5;
    return;
  }
  if (!both) reason = "lost";
  else {
    mvx = (L.vx + R.vx) / 2; mvy = (L.vy + R.vy) / 2;
    const spread = hyp(L.x - R.x, L.y - R.y);
    const release = Math.max(b.grabSpread * 1.5, 2 * b.r + 2 * handR(p) + 60);
    if (spread > release) reason = "open";
    else if (hyp(mvx, mvy) > CONFIG.THROW_SPEED && b.holdT > 0.12) reason = "flick";
    else if (b.holdT > CONFIG.HOLD_MAX) reason = "timeout";
  }
  if (reason) { throwBall(p, b, mvx, mvy, now); return; }
  const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2, a = 1 - Math.exp(-28 * dt);
  b.x = clamp(b.x + (mx - b.x) * a, b.r, W - b.r);
  b.y = clamp(b.y + (my - b.y) * a, b.r, H - b.r);
  b.vx = mvx; b.vy = mvy;
  b.angle += (mvx / b.r) * dt * 0.5;
}
function throwBall(p, b, vx, vy, now) {
  if (hyp(vx, vy) < 250) { const dir = p.id === 0 ? 1 : -1; vx = dir * rand(260, 420); vy = -rand(620, 760); }  // globo hacia el rival
  else { vx *= 1.35; vy = vy * 1.35 - 120; }
  b.vx = vx; b.vy = vy; capSpeed(b);
  b.sq = 0.25; b.spin = vx / b.r; b.state = "free"; b.holder = -1; b.entered = true;
  b.noGrab[p.id] = now + 0.6; b.ignore[p.id] = now + 0.25;
  p.holding = null;
  if (state.mode === "playing" && hyp(b.vx, b.vy) > CONFIG.STRONG_THROW) {
    addScore(p, b.t.pts); popup(b.x, b.y - b.r - 10, `¡LANZAMIENTO! +${b.t.pts}`, p.color, 18);
  }
  burst(b.x, b.y, p.color, 10, 200);
  sfx.throw();
}
// Rebote mano → pelota con transferencia de velocidad
function handBallCollisions(f, now) {
  for (const p of plist()) for (const h of p.hands) {
    if (!seen(h, now)) continue;
    const HR = handR(p);
    const hp = handAt(h, f);
    for (const b of state.balls) {
      if (b.state !== "free" || b.dead || now < b.ignore[p.id]) continue;
      let dx = b.x - hp.x, dy = b.y - hp.y, d = hyp(dx, dy);
      const minD = b.r + HR;
      if (d >= minD) continue;
      if (d < 0.001) { dx = 0; dy = -1; d = 1; }
      const nx = dx / d, ny = dy / d;
      b.x = hp.x + nx * minD; b.y = hp.y + ny * minD;
      const rvx = b.vx - h.vx, rvy = b.vy - h.vy, vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue;
      const j = -(1 + CONFIG.RESTITUTION) * vn;
      b.vx += j * nx; b.vy += j * ny;
      const hs = h.vx * nx + h.vy * ny;
      if (hs > 0) { b.vx += nx * hs * CONFIG.HAND_TRANSFER; b.vy += ny * hs * CONFIG.HAND_TRANSFER; }
      if (ny < -0.3) b.vy = Math.min(b.vy, -CONFIG.MIN_POP);
      b.spin += ((rvx * -ny + rvy * nx) / b.r) * 0.4;
      capSpeed(b);
      registerHit(b, p, Math.min(1, j / 1200), now);
    }
  }
}
function registerHit(b, p, power, now) {
  if (now < b.hitCD[p.id]) return;
  b.hitCD[p.id] = now + 0.2; b.sq = 0.16 + 0.22 * power;
  const passed = b.lastHitter !== -1 && b.lastHitter !== p.id;
  b.chain++; b.lastHitter = p.id;
  p.bestChain = Math.max(p.bestChain, b.chain);
  if (state.mode === "playing") {
    const mult = Math.min(b.chain, 5), pts = b.t.pts * mult + (passed ? 2 : 0);
    addScore(p, pts); p.hits++;
    popup(b.x, b.y - b.r - 10, (passed ? "¡PASE! " : "") + `+${pts}` + (mult > 1 ? ` ×${mult}` : ""), p.color, 16 + mult * 2);
  }
  burst(b.x, b.y, p.color, 6 + Math.round(power * 10), 160 + power * 260);
  passed ? sfx.pass() : sfx.hit(b.chain);
}
function ballCollisions() {
  const bs = state.balls;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j];
    if (a.dead || b.dead || (a.state === "held" && b.state === "held")) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy), minD = a.r + b.r;
    if (d >= minD || d < 0.001) continue;
    const nx = dx / d, ny = dy / d;
    const ia = a.state === "held" ? 0 : 1 / (a.r * a.r), ib = b.state === "held" ? 0 : 1 / (b.r * b.r);
    const over = minD - d, s = ia + ib;
    a.x -= nx * over * (ia / s); a.y -= ny * over * (ia / s);
    b.x += nx * over * (ib / s); b.y += ny * over * (ib / s);
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn > 0) continue;
    const imp = (-(1 + 0.9) * vn) / s;
    a.vx -= imp * ia * nx; a.vy -= imp * ia * ny;
    b.vx += imp * ib * nx; b.vy += imp * ib * ny;
  }
}

export const BallGame = {
  name: "Pelotas Locas", emoji: "⚽", hands: "circle",
  desc: "Rebota las pelotas con las manos. Cierra el puño (o junta las dos manos) para atraparlas y abre la mano moviéndola rápido para lanzarlas.",
  tip: "Rebota con las manos · cierra el puño para atrapar · ábrelo para lanzar",
  reset() { state.balls = []; state.spawnTimer = 0.4; },
  update(dt, now, spawning) {
    if (spawning) {
      const pg = prog(), act = Math.max(1, players.filter((p) => p.active).length);
      const maxBalls = Math.round(2 + pg * 3 + act);
      state.spawnTimer -= dt;
      if ((state.spawnTimer <= 0 && state.balls.length < maxBalls) || state.balls.length === 0) {
        spawnBall(); state.spawnTimer = (1.6 - pg * 0.8) * rand(0.7, 1.3);
      }
    }
    const N = CONFIG.SUBSTEPS, sdt = dt / N;
    for (let s = 1; s <= N; s++) {
      const f = s / N;
      for (const p of plist()) tryGrab(p, f, now);      // primero atrapar
      for (const b of state.balls) if (b.state === "free" && !b.dead) integrateBall(b, sdt);
      handBallCollisions(f, now);
      ballCollisions();
    }
    for (const p of plist()) updateHeld(p, dt, now);
    for (const b of state.balls) {
      if (!b.dead || b.chain === 0) continue;
      if (state.mode === "playing") popup(clamp(b.x, 50, W - 50), H - 30, "¡Fallo!", "#f87171", 18);
      sfx.miss();
    }
    for (const b of state.balls) {   // squash que se recupera + estela
      b.sq *= Math.exp(-11 * dt);
      if (b.state === "free" && hyp(b.vx, b.vy) > 380) { b.trail.push(b.x, b.y); if (b.trail.length > 14) b.trail.splice(0, 2); }
      else if (b.trail.length) b.trail.splice(0, 2);
    }
    state.balls = state.balls.filter((b) => !b.dead);
  },
  draw(now) {
    vgrad(0, H - 46, W, 46, "rgba(0,0,0,0)", "rgba(0,0,0,0.28)");   // suelo con profundidad
    for (const b of state.balls) {   // sombra en el suelo: más pequeña y tenue cuanto más alta
      const k = Math.max(0, Math.min(1, b.y / H));
      groundShadow(b.x, H - 12, b.r * (0.45 + 0.65 * k), b.r * 0.14, 0.1 + 0.22 * k);
    }
    for (const b of state.balls) {
      const n = b.trail.length / 2;
      for (let i = 0; i < n; i++) {   // estela
        const q = (i + 1) / (n + 1);
        ctx.globalAlpha = 0.22 * q; ctx.fillStyle = b.t.color;
        ctx.beginPath(); ctx.arc(b.trail[i * 2], b.trail[i * 2 + 1], b.r * (0.35 + 0.55 * q), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (b.state === "held") {
        const col = players[b.holder].color;
        ctx.save(); glow(col, 16); ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 7 + Math.sin(now * 12) * 2, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      } else if (b.t.key === "dorada") {
        ctx.save(); glow("#fbbf24", 22);
        ctx.fillStyle = "rgba(251,191,36,0.2)";
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 8 + Math.sin(now * 6) * 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        for (let i = 0; i < 3; i++) {
          const a = now * 2.4 + i * 2.09;
          sparkle(b.x + Math.cos(a) * (b.r + 12), b.y + Math.sin(a) * (b.r + 12), 5 + 2 * Math.sin(now * 8 + i), "#fff7cc", 0.9);
        }
      }
      // estirada en el sentido del movimiento y aplastada al rebotar
      const sp = hyp(b.vx, b.vy), stretch = b.state === "free" ? Math.min(0.2, sp / 5200) : 0, ang = Math.atan2(b.vy, b.vx);
      const along = 1 + stretch - b.sq, perp = 1 - stretch * 0.6 + b.sq * 0.7;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(ang); ctx.scale(along, perp); ctx.rotate(-ang);
      drawRound(b.t.sprite, 0, 0, b.angle);
      ctx.restore();
      if (b.chain > 1 && b.state === "free") {
        const m = Math.min(b.chain, 5);
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(10,14,32,0.8)"; ctx.font = `900 ${12 + m * 2}px system-ui, sans-serif`; ctx.textAlign = "center";
        ctx.strokeText(`×${m}`, b.x, b.y - b.r - 8);
        txt(`×${m}`, b.x, b.y - b.r - 8, 12 + m * 2, m >= 4 ? "#fde047" : "#fff", "center", 900);
      }
      if (!b.entered && b.y < 0) {
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath(); ctx.moveTo(b.x - 8, 4); ctx.lineTo(b.x + 8, 4); ctx.lineTo(b.x, 14); ctx.fill();
      }
    }
  },
  stat: (p) => `${p.hits} rebotes · ${p.catches} atrapadas · combo ×${p.bestChain}`,
};
