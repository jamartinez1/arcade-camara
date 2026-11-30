import { H, W } from "../config.js";
import { clamp, hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { handR, isKid } from "../core/settings.js";
import { addScore, players, plist, prog, state } from "../core/state.js";
import { sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc } from "./helpers.js";
import { HAND_BAND, handBand } from "../input/tracking.js";

// =============================================================================
// 36. JUEGO 30 · ESCUADRÓN ESTELAR 🚀 (estilo "galaga": las manos disparan solas;
//     juntar las manos lanza una granada — sólo 3 por ronda)
// =============================================================================
const GAL = { cols: 10, rows: 3, slotX: (i) => 120 + i * 80, slotY: (r) => 112 + r * 42, fireEvery: 0.22, bulletV: 720, grenades: 3, blast: 150 };
const GAL_TYPES = { bee: { pts: 1, hp: 1, r: 14, color: "#facc15" }, fly: { pts: 2, hp: 1, r: 15, color: "#f87171" }, boss: { pts: 5, hp: 2, r: 19, color: "#4ade80" } };
for (const t of Object.values(GAL_TYPES)) { t.dark = shade(t.color, -0.45); t.light = shade(t.color, 0.55); }
const HAND_HOLD = 0.25;   // s que se sigue usando la última posición de una mano que parpadea
// distancia de un punto (cx,cy) al segmento (ax,ay)→(bx,by): la colisión no se «salta» objetos rápidos
function segDist(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
  return hyp(cx - (ax + dx * t), cy - (ay + dy * t));
}
// posición útil de la mano k de p: la actual, o la última si se perdió hace muy poco
function handPos(P, h, k, now) {
  if (h.visible) { const q = P.pos[k]; q.x = h.x; q.y = h.y; q.t = now; return q; }
  const q = P.pos[k]; return now - q.t < HAND_HOLD ? q : null;
}
function galWave(n) {
  const S = state.gal; S.wave = n; S.enemies = [];
  const count = Math.min(GAL.cols * GAL.rows, 8 + n * 4);
  for (let i = 0; i < count; i++) {
    const row = i < GAL.cols ? 2 : i < GAL.cols * 2 ? 1 : 0, col = i % GAL.cols;
    const type = row === 0 ? "boss" : row === 1 ? "fly" : "bee", t = GAL_TYPES[type];
    const sx = Math.random() < 0.5 ? -40 : W + 40;
    S.enemies.push({ type, hp: t.hp, r: t.r, col, row, x: sx, y: -30, sx, sy: -30 - i * 12, st: "enter", t: -i * 0.12, ph: rand(0, 6), dive: null, dead: false });
  }
  popup(W / 2, H / 2 - 40, `¡OLEADA ${n}!`, "#fde047", 30); sfx.beep(true);
}
function galSlot(e, now) { return { x: GAL.slotX(e.col) + Math.sin(now * 1.2) * 30, y: GAL.slotY(e.row) + Math.sin(now * 2 + e.col) * 4 }; }
function galExplode(x, y, R, p) {
  const S = state.gal; let n = 0;
  for (const e of S.enemies) if (!e.dead && hyp(e.x - x, e.y - y) < R + e.r) { e.dead = true; n++; if (state.mode === "playing") { addScore(p, GAL_TYPES[e.type].pts); inc(p, "kills"); } burst(e.x, e.y, GAL_TYPES[e.type].color, 10, 220); }
  for (const b of S.ebullets) if (hyp(b.x - x, b.y - y) < R) b.dead = true;
  S.blasts.push({ x, y, R, t: 0 });
  burst(x, y, "#fde047", 40, 500); burst(x, y, "#f97316", 25, 350); state.shake = 0.3; sfx.boom();
  if (n) popup(x, y - 40, `¡BOOM! ${n} ${n > 1 ? "naves" : "nave"}`, p.color, 26);
}
function drawEnemy(e, now) {
  const t = GAL_TYPES[e.type], r = e.r, wing = Math.sin(now * 12 + e.ph) * 0.25;
  ctx.save(); ctx.translate(e.x, e.y);
  if (e.st === "dive") ctx.rotate(Math.atan2(e.vy || 1, e.vx || 0) - Math.PI / 2);
  const wingPath = () => { ctx.beginPath(); ctx.moveTo(-r, -r * 0.3 + wing * r); ctx.lineTo(-r * 0.3, r * 0.2); ctx.lineTo(-r * 0.9, r * 0.9); ctx.lineTo(0, r * 0.4); ctx.lineTo(r * 0.9, r * 0.9); ctx.lineTo(r * 0.3, r * 0.2); ctx.lineTo(r, -r * 0.3 + wing * r); ctx.lineTo(0, -r * 0.2); ctx.closePath(); };
  wingPath(); ctx.fillStyle = t.dark; ctx.fill();   // alas: sombra + cara iluminada
  ctx.save(); ctx.translate(0, -r * 0.08); ctx.scale(0.92, 0.9); wingPath(); ctx.fillStyle = t.color; ctx.fill(); ctx.restore();
  ctx.strokeStyle = t.light; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-r, -r * 0.3 + wing * r); ctx.lineTo(0, -r * 0.2); ctx.lineTo(r, -r * 0.3 + wing * r); ctx.stroke();
  ctx.fillStyle = e.type === "boss" ? "#bbf7d0" : "#f8fafc"; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.35, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();   // cuerpo
  ctx.fillStyle = "rgba(0,0,0,0.15)"; ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.1, r * 0.2, r * 0.65, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.3, 2.4, 0, Math.PI * 2); ctx.arc(r * 0.15, -r * 0.3, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillRect(-r * 0.15 - 0.8, -r * 0.3 - 1.4, 1.2, 1.2); ctx.fillRect(r * 0.15 - 0.8, -r * 0.3 - 1.4, 1.2, 1.2);
  if (e.type === "boss") { ctx.fillStyle = "#fde047"; ctx.beginPath(); for (let i = 0; i < 5; i++) ctx.lineTo(-r * 0.5 + i * r * 0.25, i % 2 ? -r * 0.9 : -r * 1.25); ctx.lineTo(r * 0.5, -r * 0.75); ctx.lineTo(-r * 0.5, -r * 0.75); ctx.fill(); if (e.hp < 2) { ctx.strokeStyle = "#f87171"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, Math.PI * 2); ctx.stroke(); } }
  ctx.restore();
}
export const GalagaGame = {
  name: "Escuadrón Estelar", emoji: "🚀", hands: "circle", layout: "band",   // vídeo pequeño abajo; cañones en la franja de abajo
  desc: "Tus manos son cañones que disparan solos hacia arriba: muévelas bajo las naves, que se quedan en la parte alta. Junta las dos manos para lanzar una GRANADA (¡sólo 3!). Si te alcanza un disparo, esa mano se apaga un momento.",
  tip: "Las manos disparan solas · junta las manos = granada (3)",
  testHint: "MODO PRUEBA · J1: ratón = cañón, clic = granada · J2: flechas, Espacio = granada",
  reset() { state.gal = { enemies: [], bullets: [], ebullets: [], grenades: [], blasts: [], wave: 0, waveT: 1.0, diveT: 2.5, pl: [0, 1].map(() => ({ grenades: GAL.grenades, joined: false, joinT: -9, lastGren: -9, fire: [0, 0], stun: [0, 0], pos: [{ x: 0, y: 0, t: -9 }, { x: 0, y: 0, t: -9 }] })), trail: [] }; },
  update(dt, now, spawning) {
    const S = state.gal, pg = prog();
    if (spawning && !S.enemies.some((e) => !e.dead)) { S.waveT -= dt; if (S.waveT <= 0) { if (S.wave > 0) for (const p of plist()) if (state.mode === "playing") addScore(p, 5); galWave(S.wave + 1); S.waveT = 1.5; } }
    // --- Enemigos: entrar → formación → picado → volver ---
    S.diveT -= dt;
    const forming = S.enemies.filter((e) => !e.dead && e.st === "form");
    if (S.diveT <= 0 && forming.length) {
      const n = 1 + Math.floor(pg * 2 + S.wave * 0.3);
      for (let i = 0; i < n && forming.length; i++) {
        const e = forming.splice(Math.floor(Math.random() * forming.length), 1)[0];
        // Picado en arco: baja como mucho hasta encima de la franja de las manos (o de los hombros) y vuelve a subir
        const lims = players.filter((q) => q.active && q.reach).map((q) => q.reach.y0);
        const depth = handBand() ? HAND_BAND.y0 - 50 : clamp((lims.length ? Math.min(...lims) : 300) - 40, 200, 320);
        const slot = galSlot(e, now);
        e.st = "dive"; e.t = 0; e.dive = { x0: e.x, y0: e.y, cx: rand(80, W - 80), cy: 2 * depth - e.y, x1: slot.x, y1: slot.y, shot: false };
      }
      S.diveT = rand(1.3, 2.2) * (1 - pg * 0.4);
    }
    for (const e of S.enemies) {
      if (e.dead) continue;
      e.t += dt;
      const slot = galSlot(e, now);
      if (e.st === "enter") {
        if (e.t < 0) { continue; }
        const k = Math.min(1, e.t / 1.6), kk = k * k * (3 - 2 * k);
        const mx = (e.sx + slot.x) / 2, my = 190;   // arco de entrada (por la parte alta)
        e.x = (1 - kk) * (1 - kk) * e.sx + 2 * (1 - kk) * kk * mx + kk * kk * slot.x;
        e.y = (1 - kk) * (1 - kk) * e.sy + 2 * (1 - kk) * kk * my + kk * kk * slot.y;
        if (k >= 1) e.st = "form";
      } else if (e.st === "form") { e.x += (slot.x - e.x) * 0.2; e.y += (slot.y - e.y) * 0.2; }
      else if (e.st === "dive") {
        const d = e.dive, dur = (plist().every((q) => isKid(q.id)) ? 3.2 : 2.4) * (1 - pg * 0.25), k = Math.min(1, e.t / dur);
        const px = e.x, py = e.y;
        const s2 = galSlot(e, now);   // vuelve a su hueco actual (la formación se balancea)
        e.x = (1 - k) * (1 - k) * d.x0 + 2 * (1 - k) * k * d.cx + k * k * s2.x;
        e.y = (1 - k) * (1 - k) * d.y0 + 2 * (1 - k) * k * d.cy + k * k * s2.y;
        e.vx = (e.x - px) / dt; e.vy = (e.y - py) / dt;
        if (!d.shot && k > 0.3 && Math.random() < 0.5) {   // dispara hacia la mano más cercana (no a los peques)
          d.shot = true;
          let best = null, bd = 1e9;
          for (const p of plist()) if (!isKid(p.id)) for (const h of p.hands) if (h.visible) { const dd = hyp(h.x - e.x, h.y - e.y); if (dd < bd) { bd = dd; best = h; } }
          if (best) { const dx = best.x - e.x, dy = best.y - e.y, l = hyp(dx, dy) || 1; S.ebullets.push({ x: e.x, y: e.y, vx: (dx / l) * 300, vy: (dy / l) * 300, dead: false }); }
        }
        if (k >= 1) e.st = "form";
      }
    }
    // --- Manos: disparo automático y granadas ---
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id), [L, R] = p.hands;
      p.hands.forEach((h, k) => {
        const hv = handPos(P, h, k, now);
        if (!hv || now < P.stun[k]) return;
        P.fire[k] -= dt;
        if (P.fire[k] <= 0 && spawning) { P.fire[k] = GAL.fireEvery * (kid ? 0.8 : 1); S.bullets.push({ x: hv.x, y: hv.y - 10, py: hv.y - 10, p, r: kid ? 7 : 4, dead: false }); tone(880, 0.04, "square", 0.02, 1400); }
      });
      // granada: histéresis (se junta a < 2R+24, se «rearma» al separarse > 2R+60) y un parpadeo de visibilidad no la repite
      let joined = P.joined;
      if (L.visible && R.visible) {
        const dd = hyp(L.x - R.x, L.y - R.y);
        if (!joined && dd < 2 * handR(p) + 24) joined = true;
        else if (joined && dd > 2 * handR(p) + 60) joined = false;
        P.joinT = now;
      } else if (joined && now - P.joinT > 0.35) joined = false;
      if (joined && !P.joined && spawning && now - P.lastGren > 0.5) {
        P.lastGren = now;
        if (P.grenades > 0) { P.grenades--; S.grenades.push({ x: (L.x + R.x) / 2, y: (L.y + R.y) / 2 - 20, vy: -380, t: 0, p, dead: false }); popup((L.x + R.x) / 2, (L.y + R.y) / 2 - 50, `¡GRANADA! quedan ${P.grenades}`, p.color, 20); sfx.throw(); }
        else { popup((L.x + R.x) / 2, (L.y + R.y) / 2 - 50, "Sin granadas", "#fbbf24", 16); sfx.bump(); }
      }
      P.joined = joined;
    }
    // --- Balas propias ---
    for (const b of S.bullets) {
      b.py = b.y; b.y -= GAL.bulletV * dt; if (b.y < 60) b.dead = true;
      for (const e of S.enemies) {
        if (e.dead || e.st === "enter" && e.t < 0 || segDist(b.x, b.py, b.x, b.y, e.x, e.y) > e.r + b.r + 2) continue;
        b.dead = true; e.hp--;
        if (e.hp > 0) { burst(e.x, e.y, "#fff", 4, 120); sfx.bump(); break; }
        e.dead = true; const t = GAL_TYPES[e.type];
        if (state.mode === "playing") { addScore(b.p, t.pts); inc(b.p, "kills"); }
        popup(e.x, e.y - 20, `+${t.pts}`, b.p.color, 12 + t.pts * 2); burst(e.x, e.y, t.color, 12, 240); sfx.pop();
        break;
      }
    }
    // --- Granadas ---
    for (const g of S.grenades) {
      g.t += dt; g.y += g.vy * dt; g.vy += 150 * dt;
      const near = S.enemies.some((e) => !e.dead && hyp(e.x - g.x, e.y - g.y) < e.r + 14);
      if (g.t > 0.85 || near || g.y < 90) { g.dead = true; galExplode(g.x, g.y, GAL.blast * (isKid(g.p.id) ? 1.3 : 1), g.p); }
    }
    // --- Balas enemigas: aturden la mano ---
    for (const b of S.ebullets) {
      b.px = b.x; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y > H + 20 || b.x < -20 || b.x > W + 20) b.dead = true;
      for (const p of plist()) p.hands.forEach((h, k) => {
        const hv = b.dead ? null : handPos(S.pl[p.id], h, k, now);
        if (!hv || segDist(b.px, b.py, b.x, b.y, hv.x, hv.y) > handR(p)) return;
        b.dead = true; S.pl[p.id].stun[k] = now + 1.5; popup(hv.x, hv.y - 40, "¡Tocado!", "#f87171", 18); burst(hv.x, hv.y, "#f87171", 12, 200); sfx.wrong();
      });
    }
    for (const e of S.enemies) if (e.st === "dive" && S.trail.length < 60 && Math.random() < 0.6) S.trail.push({ x: e.x, y: e.y, t: 0, c: GAL_TYPES[e.type].color });
    for (const q of S.trail) q.t += dt;
    S.trail = S.trail.filter((q) => q.t < 0.35);
    for (const bl of S.blasts) bl.t += dt;
    S.bullets = S.bullets.filter((b) => !b.dead); S.ebullets = S.ebullets.filter((b) => !b.dead);
    S.grenades = S.grenades.filter((g) => !g.dead); S.blasts = S.blasts.filter((b) => b.t < 0.4);
    S.enemies = S.enemies.filter((e) => !e.dead);
  },
  draw(now) {
    const S = state.gal;
    // estrellas en 3 capas con parallax (una sola ruta por capa)
    for (let l = 0; l < 3; l++) {
      ctx.fillStyle = `rgba(255,255,255,${0.3 + l * 0.2})`; const sz = 1 + l, sp = 14 + l * 26;
      ctx.beginPath();
      for (let i = l; i < 42; i += 3) { const y = (i * 137 + now * sp) % (H - 70) + 70; ctx.rect((i * 263) % W, y, sz, sz + (l === 2 ? 2 : 0)); }
      ctx.fill();
    }
    for (const q of S.trail) { ctx.globalAlpha = 0.4 * (1 - q.t / 0.35); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, 5 * (1 - q.t / 0.35) + 1, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // balas propias: estela + núcleo brillante
    glow("#fff", 8);
    for (const b of S.bullets) {
      ctx.fillStyle = b.p.color; ctx.globalAlpha = 0.35; rrect(b.x - b.r / 2, b.y - 4, b.r, 30, 2); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = b.p.color; rrect(b.x - b.r / 2, b.y - 10, b.r, 16, 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(b.x - b.r / 5, b.y - 9, Math.max(1.5, b.r / 2.5), 10);
    }
    ctx.shadowBlur = 0;
    for (const b of S.ebullets) orb(b.x, b.y, 6, "#f87171", { shine: 0.6, rim: false });
    for (const e of S.enemies) if (!(e.st === "enter" && e.t < 0)) drawEnemy(e, now);
    for (const g of S.grenades) {
      orb(g.x, g.y, 12, "#475569", { shine: 0.45 });
      ctx.strokeStyle = g.p.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(now * 25); ctx.beginPath(); ctx.arc(g.x, g.y, 16, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      sparkle(g.x + 6, g.y - 14, 6, "#fde047", 0.5 + 0.5 * Math.sin(now * 30));   // mecha
      ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.arc(g.x, g.y, GAL.blast * (isKid(g.p.id) ? 1.3 : 1), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const bl of S.blasts) {
      const k = bl.t / 0.4, R = bl.R * (0.3 + 0.7 * k);
      const g = ctx.createRadialGradient(bl.x, bl.y, 0, bl.x, bl.y, R);
      g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(0.35, "rgba(253,224,71,0.8)"); g.addColorStop(0.75, "rgba(249,115,22,0.45)"); g.addColorStop(1, "rgba(249,115,22,0)");
      ctx.globalAlpha = 1 - k; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bl.x, bl.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#fde047"; ctx.lineWidth = 4 * (1 - k); ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.R * (0.5 + 0.8 * k), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      if (k < 0.5) sparkle(bl.x, bl.y, 30 * (1 - k), "#fff", 0.8);
    }
    for (const p of plist()) {   // cañones (naves) sobre las manos + granadas restantes
      const P = S.pl[p.id];
      p.hands.forEach((h, k) => {
        const hv = handPos(P, h, k, now);
        if (!hv) return;
        const stunned = now < P.stun[k], R = handR(p), cx = hv.x, cy = hv.y - R - 6, c = stunned ? "#6b7280" : p.color, fl = 5 + Math.sin(now * 40 + k) * 2;
        groundShadow(hv.x, hv.y + 8, 14, 4, 0.2);
        if (!stunned) { ctx.fillStyle = "rgba(251,191,36,0.9)"; ctx.beginPath(); ctx.moveTo(cx - 4, cy + 12); ctx.lineTo(cx, cy + 12 + fl * 2); ctx.lineTo(cx + 4, cy + 12); ctx.fill(); }   // llama
        ctx.fillStyle = shade(c, -0.4); ctx.beginPath(); ctx.moveTo(cx, cy - 14); ctx.lineTo(cx - 13, cy + 12); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx + 13, cy + 12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(cx, cy - 14); ctx.lineTo(cx - 9, cy + 10); ctx.lineTo(cx, cy + 5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = shade(c, 0.5); ctx.beginPath(); ctx.ellipse(cx, cy - 1, 2.5, 5, 0, 0, Math.PI * 2); ctx.fill();
        if (stunned) txt("zzz", cx, cy - 20, 11, "#9ca3af");
      });
      txt("🧨".repeat(P.grenades) + "·".repeat(GAL.grenades - P.grenades), p.id ? W - 70 : 70, 90, 18, p.color);
    }
    if (S.wave > 0) txt(`OLEADA ${S.wave} · ${S.enemies.length} naves`, W / 2, 86, 13, "rgba(255,255,255,0.75)", "center", 800);
  },
  stat: (p) => `${G(p, "kills")} naves derribadas`,
};
