import { H, W } from "../config.js";
import { hyp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { ids, isKid, penaltyTxt, sideSlow } from "../core/settings.js";
import { addScore, plist, prog, state } from "../core/state.js";
import { drum, sfx, tone } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, groundShadow, orb, panel, rrect, shade, sparkle, txt, vgrad } from "../render/draw.js";
import { fingersAvail } from "../input/tracking.js";
import { G, halfRange, inc, mapRect, pointHand } from "./helpers.js";

// =============================================================================
// 29. JUEGO 23 · GALERÍA DE TIRO 🔫 (apunta con la mano, dispara con la pinza)
// =============================================================================
const SHOOT_AMMO = 6;
function spawnDuck(id, pg) {
  const kid = isKid(id), [a, b] = halfRange(id), r = Math.random();
  const kind = r < 0.08 ? "gold" : r < 0.2 ? "cat" : r < 0.45 ? "fast" : "duck";
  const dir = Math.random() < 0.5 ? 1 : -1;
  const sp = (kind === "fast" ? 240 : kind === "gold" ? 300 : 140) * (1 + pg * 0.6) * (kid ? 0.6 : 1);
  state.shoot.targets.push({ id, kind, x: dir > 0 ? a - 40 : b + 40, y: rand(150, H - 130), vx: dir * sp, ph: rand(0, 6), t: 0,
                             r: kind === "cat" ? 26 : kind === "gold" ? 20 : 24, dead: false });
}
function drawDuck(d, now) {
  const col = d.kind === "gold" ? "#fde047" : d.kind === "fast" ? "#fb923c" : d.kind === "cat" ? "#cbd5e1" : "#facc15";
  const dir = d.vx > 0 ? 1 : -1, r = d.r;
  groundShadow(d.x, d.y + r * 1.5, r * 0.9, r * 0.2, 0.15);
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(dir, 1);
  ctx.rotate(Math.sin(d.t * 3 + d.ph) * 0.06);   // cabeceo suave al nadar
  if (d.kind === "gold") { glow("#fde047", 22); ctx.fillStyle = "rgba(253,224,71,0.22)"; ctx.beginPath(); ctx.arc(0, 0, r + 10 + Math.sin(now * 8) * 3, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
  if (d.kind === "cat") {   // gatito: NO disparar
    orb(0, 0, r, col, { shine: 0.35 });
    for (const s of [-1, 1]) {
      ctx.fillStyle = shade(col, -0.15); ctx.beginPath(); ctx.moveTo(s * r * 0.8, -r * 0.5); ctx.lineTo(s * r * 0.6, -r * 1.4); ctx.lineTo(s * r * 0.1, -r * 0.9); ctx.fill();
      ctx.fillStyle = "#f9a8d4"; ctx.beginPath(); ctx.moveTo(s * r * 0.62, -r * 0.62); ctx.lineTo(s * r * 0.55, -r * 1.12); ctx.lineTo(s * r * 0.28, -r * 0.84); ctx.fill();
    }
    ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.1, 3.2, 0, Math.PI * 2); ctx.arc(r * 0.3, -r * 0.1, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f9a8d4"; ctx.beginPath(); ctx.arc(0, r * 0.2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(31,41,55,0.6)"; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const s of [-1, 1]) { ctx.moveTo(s * r * 0.25, r * 0.22); ctx.lineTo(s * r * 0.85, r * 0.1); ctx.moveTo(s * r * 0.25, r * 0.3); ctx.lineTo(s * r * 0.85, r * 0.4); }
    ctx.stroke();
  } else {                  // pato
    const flap = Math.sin(now * 14 + d.ph) * 0.5;
    ctx.fillStyle = shade(col, -0.3); ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.1); ctx.lineTo(-r * 1.35, -r * 0.45); ctx.lineTo(-r * 0.8, r * 0.25); ctx.fill();   // cola
    const g = ctx.createLinearGradient(0, -r * 0.65, 0, r * 0.65); g.addColorStop(0, shade(col, 0.35)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.35));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.65, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = shade(col, -0.22); ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.1); ctx.quadraticCurveTo(-r * 0.9, -r * 0.3 - flap * r, -r * 0.95, -r * 0.65 - flap * r); ctx.lineTo(r * 0.3, -r * 0.2); ctx.fill();   // ala
    ctx.fillStyle = shade(col, 0.1); ctx.beginPath(); ctx.arc(r * 0.8, -r * 0.5, r * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(r * 0.7, -r * 0.72, r * 0.2, r * 0.1, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f97316"; ctx.beginPath(); ctx.moveTo(r * 1.15, -r * 0.55); ctx.lineTo(r * 1.65, -r * 0.4); ctx.lineTo(r * 1.15, -r * 0.22); ctx.fill();
    ctx.fillStyle = "#1f2937"; ctx.beginPath(); ctx.arc(r * 0.9, -r * 0.6, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(r * 0.93, -r * 0.64, 0.9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (d.kind === "cat") txt("NO", d.x, d.y - d.r - 12, 12, "#f87171", "center", 900);
  if (d.kind === "gold") sparkle(d.x + Math.cos(now * 5 + d.ph) * r * 1.3, d.y + Math.sin(now * 5 + d.ph) * r * 0.8, 6, "#fff", 0.9);
}
// Seguimiento: la mira usa la mano que apunta, con un breve histórico para compensar el movimiento al cerrar la pinza.
export const ShootGame = {
  name: "Galería de tiro", emoji: "🔫", hands: "none", layout: "monitor", monitorAt: "center",
  desc: "Apunta con la mano y dispara haciendo pinza 🤏 (sin dedos: mantén la mira encima). Patos 1, rápidos 2, dorados 5… ¡y no dispares al gatito! 6 balas y recarga.",
  tip: "Apunta con la mano · pinza = disparar · ¡no al gatito!",
  testHint: "MODO PRUEBA · J1: ratón apunta, clic dispara · J2: flechas apuntan, Espacio dispara",
  reset() { state.shoot = { targets: [], timers: [0.5, 0.9], fx: [], pl: [0, 1].map(() => ({ cx: 0, cy: 0, ammo: SHOOT_AMMO, reload: 0, hover: 0, flash: 0, streak: 0, hist: [], seen: -9, openFor: 1, lastShot: -9, recoil: 0 })) }; },
  update(dt, now, spawning) {
    const S = state.shoot, pg = prog();
    for (const id of ids()) {
      S.timers[id] -= dt;
      if (spawning && S.timers[id] <= 0 && S.targets.filter((t) => t.id === id).length < 4) { spawnDuck(id, pg); S.timers[id] = rand(0.6, 1.2) * (1 - pg * 0.4); }
    }
    for (const t of S.targets) {
      t.t += dt; t.x += t.vx * dt * sideSlow(t.x); t.y += Math.sin(t.t * 3 + t.ph) * 0.6;
      const [a, b] = halfRange(t.id);
      if ((t.vx > 0 && t.x > b + 50) || (t.vx < 0 && t.x < a - 50)) t.dead = true;
    }
    for (const p of plist()) {
      const P = S.pl[p.id], kid = isKid(p.id), [a, b] = halfRange(p.id);
      P.flash = Math.max(0, P.flash - dt); P.reload = Math.max(0, P.reload - dt);
      if (P.reload === 0 && P.ammo === 0) P.ammo = SHOOT_AMMO;
      P.recoil = Math.max(0, P.recoil - dt * 7);
      const h = pointHand(p);
      if (h) P.seen = now;
      if (!h) {   // parpadeo de la mano: se conserva la mira 0,25 s antes de rendirse
        if (now - P.seen > 0.25) { P.hover = 0; P.openFor = 1; }
        continue;
      }
      const c = mapRect(p.id, h, { x0: a, x1: b, y0: 110, y1: H - 40 });
      if (!P.cx) { P.cx = c.x; P.cy = c.y; }
      const k = 1 - Math.exp(-dt * (16 + Math.min(40, hyp(c.x - P.cx, c.y - P.cy) * 0.15)));   // suavizado adaptativo: ágil al barrer, firme al apuntar
      P.cx += (c.x - P.cx) * k; P.cy += (c.y - P.cy) * k;
      P.hist.push({ t: now, x: P.cx, y: P.cy });
      while (P.hist.length && now - P.hist[0].t > 0.25) P.hist.shift();
      const hitR = (t) => t.r + (kid ? 16 : 6);
      const find = (ax, ay) => S.targets.find((t) => !t.dead && t.id === p.id && hyp(t.x - ax, t.y - ay) < hitR(t));
      let over = find(P.cx, P.cy);
      let fire = false;
      if (fingersAvail(p)) {   // flanco: pinza que se cierra tras estar abierta ≥ 0,1 s (antirrebote) y 0,2 s entre disparos
        fire = h.grab && P.openFor >= 0.1 && now - P.lastShot > 0.2;
        P.openFor = h.grab ? 0 : P.openFor + dt;
        // al cerrar la pinza la mano se mueve: si ahora no hay nada, vale donde apuntabas hace ~0,1 s (nunca al gatito)
        if (fire && !over) { const past = P.hist.find((s2) => now - s2.t < 0.12), o2 = past && find(past.x, past.y); if (o2 && o2.kind !== "cat") over = o2; }
      } else { P.hover = over && over.kind !== "cat" ? P.hover + dt : Math.max(0, P.hover - dt * 2); fire = P.hover > 0.3; if (fire) P.hover = 0; }
      if (!fire) continue;
      if (P.ammo === 0) { sfx.bump(); P.lastShot = now; continue; }
      if (!kid) P.ammo--;
      P.lastShot = now; P.recoil = 1; P.flash = 0.08; drum(0.08, 0.3, 1200, "bandpass", 0); tone(220, 0.08, "square", 0.05, 90);
      if (P.ammo === 0) P.reload = 1.0;
      if (!over) { P.streak = 0; S.fx.push({ x: P.cx, y: P.cy, t: 0, miss: true }); continue; }
      over.dead = true; S.fx.push({ x: over.x, y: over.y, t: 0, gold: over.kind === "gold", cat: over.kind === "cat" });
      if (over.kind === "cat") {
        P.streak = 0;
        if (state.mode === "playing") { addScore(p, -3); inc(p, "cats"); }
        popup(over.x, over.y - 30, `¡Era el gatito!${penaltyTxt(p, 3)}`, "#f87171", 20); sfx.wrong(); continue;
      }
      P.streak++;
      const base = over.kind === "gold" ? 5 : over.kind === "fast" ? 2 : 1, pts = base + (P.streak >= 3 ? 1 : 0);
      if (state.mode === "playing") { addScore(p, pts); inc(p, "ducks"); }
      popup(over.x, over.y - 30, `+${pts}${P.streak >= 3 ? " ¡racha!" : ""}`, over.kind === "gold" ? "#fde047" : p.color, 16 + base * 2);
      burst(over.x, over.y, over.kind === "gold" ? "#fde047" : "#facc15", 16, 300); sfx.pop();
    }
    for (const f of S.fx) f.t += dt;
    S.fx = S.fx.filter((f) => f.t < 0.45);
    S.targets = S.targets.filter((t) => !t.dead);
  },
  draw(now) {
    const S = state.shoot;
    vgrad(0, H - 110, W, 110, "rgba(120,72,30,0.30)", "rgba(40,20,8,0.5)");   // mostrador de madera
    ctx.fillStyle = "rgba(255,230,180,0.25)"; ctx.fillRect(0, H - 110, W, 3);
    for (let x = 0; x < W; x += 80) { ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.fillRect(x, H - 107, 2, 107); }
    for (const t of S.targets) drawDuck(t, now);
    for (const f of S.fx) {   // impactos: onda, destello y plumas
      const k = f.t / 0.45;
      if (f.miss) { ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.arc(f.x, f.y, 3 + k * 8, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; continue; }
      const col = f.cat ? "#f87171" : f.gold ? "#fde047" : "#fff7ed";
      ctx.strokeStyle = col; ctx.globalAlpha = (1 - k) * 0.85; ctx.lineWidth = 4 * (1 - k) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, 14 + k * 46, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      sparkle(f.x, f.y, 30 * (1 - k * 0.5), col, 1 - k);
    }
    for (const p of plist()) {
      const P = S.pl[p.id]; if (!P.cx) continue;
      const gx = p.id ? W - 44 : 44, gy = H - 16, ang = Math.atan2(P.cy - gy, P.cx - gx);
      if (P.flash > 0) { glow("#fde047", 14); ctx.strokeStyle = "#fde047"; ctx.lineWidth = 3; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(P.cx, P.cy); ctx.stroke(); ctx.globalAlpha = 1; ctx.shadowBlur = 0; }
      ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang); ctx.translate(-P.recoil * 7, 0);   // pistola que apunta a la mira y retrocede
      panel(-10, -8, 54, 16, 5, shade(p.color, 0.2), shade(p.color, -0.4), "rgba(0,0,0,0.3)");
      ctx.fillStyle = "#1f2937"; rrect(34, -5, 20, 10, 3); ctx.fill();
      if (P.flash > 0) sparkle(58, 0, 14, "#fde047", 1);
      ctx.restore();
      orb(gx, gy, 12, "#475569", { shine: 0.4 });
      // mira: se encoge al disparar y brilla con el color del jugador
      const sc = 1 - P.recoil * 0.25 + (P.flash > 0 ? 0.1 : 0);
      ctx.save(); ctx.translate(P.cx, P.cy); ctx.scale(sc, sc); ctx.rotate(P.recoil * 0.3);
      glow(p.color, 10); ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.moveTo(-26, 0); ctx.lineTo(-8, 0); ctx.moveTo(8, 0); ctx.lineTo(26, 0); ctx.moveTo(0, -26); ctx.lineTo(0, -8); ctx.moveTo(0, 8); ctx.lineTo(0, 26); ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
      if (!fingersAvail(p) && P.hover > 0) { ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * P.hover / 0.3); ctx.stroke(); }
      ctx.restore();
      const hx = p.id ? W - 120 : 30;   // balas
      for (let i = 0; i < SHOOT_AMMO; i++) {
        const on = i < P.ammo;
        panel(hx + i * 14, H - 100, 9, 20, 3, on ? "#fef08a" : "rgba(255,255,255,0.2)", on ? "#ca8a04" : "rgba(255,255,255,0.1)", on ? "rgba(0,0,0,0.3)" : null);
      }
      if (P.reload > 0) txt("RECARGANDO…", hx + 42, H - 108, 11, "#fbbf24");
      if (P.streak >= 3) txt(`RACHA ×${P.streak}`, hx + 42, H - 74, 12, "#fde047", "center", 900);
    }
  },
  stat: (p) => `${G(p, "ducks")} patos · ${G(p, "cats")} gatitos`,
};
