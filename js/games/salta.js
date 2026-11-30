import { H, W } from "../config.js";
import { clamp, rand } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { homeX, ids, isKid } from "../core/settings.js";
import { addScore, players, plist, prog, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { popup } from "../core/effects.js";
import { glow, groundShadow, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc, jumpDuckState } from "./helpers.js";

// =============================================================================
// 20. JUEGO 15 · SALTA O AGÁCHATE
// =============================================================================
function bodyLevels(p) {   // alturas de pies y cabeza (para dibujar las barras a la altura de cada uno)
  const L = state.input === "camera" ? p.raw : null;
  const feet = L && L[27].v > 0.4 && L[28].v > 0.4 ? (L[27].y + L[28].y) / 2 : H - 45;
  const head = L && L[0].v > 0.4 ? L[0].y : 200;
  return { feet: clamp(feet, 200, H - 25), head: clamp(head, 110, H - 150) };
}
export const JumpGame = {
  name: "Salta o agáchate", emoji: "🦘", hands: "none",
  desc: "Llegan barras por tu lado: si va por el suelo, ¡salta!; si va a la altura de la cabeza, ¡agáchate! Las alturas se ajustan a cada jugador.",
  tip: "Barra baja: ¡salta! · Barra alta: ¡agáchate!",
  testHint: "MODO PRUEBA · J1: ratón arriba = salta, abajo = agáchate · J2: ↑ salta, ↓ agáchate",
  reset() { state.jd = { obs: [], timers: [1.5, 2.2] }; },
  update(dt, now, spawning) {
    const S = state.jd;
    for (const p of plist()) jumpDuckState(p, dt, now);
    for (const id of ids()) {
      S.timers[id] -= dt;
      if (spawning && S.timers[id] <= 0) {
        const kid = isKid(id);
        S.obs.push({ id, kind: Math.random() < 0.5 ? "low" : "high", x: id === 0 ? -60 : W + 60, dir: id === 0 ? 1 : -1,
                     speed: (230 + prog() * 170) * (kid ? 0.65 : 1), passed: false, dead: false });
        S.timers[id] = rand(1.6, 2.6) * (1 - prog() * 0.35) * (kid ? 1.3 : 1);
      }
    }
    for (const o of S.obs) {
      const p = players[o.id], cx = p.center ?? (homeX(o.id));
      o.x += o.dir * o.speed * dt;
      // se juzga 22 px después del centro del cuerpo: da margen a quien salta/se agacha justo al llegar la barra
      if (!o.passed && (o.dir > 0 ? o.x >= cx + 22 : o.x <= cx - 22)) {
        o.passed = true;
        if (!p.active) continue;   // quien no está delante de la cámara no recibe golpes
        const ok = o.kind === "low" ? now - (p.gs.lastJump ?? -9) < 0.4 : now - (p.gs.lastDuck ?? -9) < 0.4;   // 0,4 s de gracia (parpadeos de visibilidad)
        if (ok) { if (state.mode === "playing") { addScore(p, 2); inc(p, "dodges"); } popup(cx, 150, "¡Bien! +2", p.color, 20); sfx.hit(4); }
        else if (state.input !== "camera" || p.gs.body?.ok) { popup(cx, 150, "¡Ay!", "#f87171", 22); p.gs.hitT = now; sfx.wrong(); }
      }
      if (o.passed && Math.abs(o.x - cx) > 260) o.dead = true;
    }
    S.obs = S.obs.filter((o) => !o.dead);
  },
  draw(now) {
    for (const p of plist()) {   // aura del jugador: indica que se le detecta y qué postura lee el juego
      const cx = p.center ?? (homeX(p.id)), g = p.gs, lv = bodyLevels(p);
      const act = g.jumping || g.ducking, col = g.jumping ? "#f97316" : g.ducking ? "#38bdf8" : p.color;
      ctx.save(); ctx.globalAlpha = act ? 0.28 : 0.1; ctx.fillStyle = col;
      rrect(cx - 46, 150, 92, H - 170, 40); ctx.fill(); ctx.restore();
      groundShadow(cx, lv.feet + 8, 40, 9, g.jumping ? 0.15 : 0.3);
    }
    for (const o of state.jd.obs) {
      const p = players[o.id], lv = bodyLevels(p), low = o.kind === "low", y = low ? lv.feet - 12 : lv.head - 6;
      const col = low ? "#f97316" : "#38bdf8", len = 150, bx = o.x - o.dir * len;
      // estela de velocidad
      const tg = ctx.createLinearGradient(o.x, 0, bx, 0); tg.addColorStop(0, low ? "rgba(249,115,22,0.35)" : "rgba(56,189,248,0.35)"); tg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = tg; ctx.fillRect(Math.min(o.x, bx), y - 7, len, 14);
      groundShadow(o.x, lv.feet + 8, 38, 7, 0.22);
      glow(col, 16);
      panel(o.x - 45, y - 11, 90, 22, 8, shade(col, 0.4), shade(col, -0.2), "rgba(255,255,255,0.45)");
      ctx.shadowBlur = 0;
      ctx.save(); rrect(o.x - 45, y - 11, 90, 22, 8); ctx.clip();   // rayas de peligro
      ctx.fillStyle = "rgba(0,0,0,0.12)"; for (let i = -2; i < 8; i++) { ctx.beginPath(); ctx.moveTo(o.x - 45 + i * 16, y + 11); ctx.lineTo(o.x - 37 + i * 16, y + 11); ctx.lineTo(o.x - 29 + i * 16, y - 11); ctx.lineTo(o.x - 37 + i * 16, y - 11); ctx.fill(); }
      ctx.restore();
      txt(low ? "¡SALTA! ⬆" : "¡AGÁCHATE! ⬇", o.x, y + 5, 11, "#0b1020", "center", 900);
    }
    for (const p of plist()) {
      const cx = p.center ?? (homeX(p.id)), g = p.gs, hit = now - (g.hitT ?? -9);
      if (hit < 0.4) { ctx.save(); ctx.globalAlpha = (1 - hit / 0.4) * 0.35; ctx.fillStyle = "#f87171"; ctx.fillRect(p.id ? W / 2 : 0, 70, W / 2, H - 70); ctx.restore(); }
      const lbl = g.jumping ? "⬆ SALTO" : g.ducking ? "⬇ AGACHADO" : "";
      if (lbl) { panel(cx - 62, 106, 124, 28, 12, "rgba(10,14,32,0.7)", "rgba(10,14,32,0.5)", p.color); txt(lbl, cx, 125, 15, p.color, "center", 800); }
    }
  },
  stat: (p) => `${G(p, "dodges")} esquivas`,
};
