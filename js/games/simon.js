import { W } from "../config.js";
import { hyp } from "../core/utils.js";
import { ctx } from "../core/dom.js";
import { homeX, isKid, penaltyTxt } from "../core/settings.js";
import { addScore, players, plist, state } from "../core/state.js";
import { audioState, sfx } from "../core/audio.js";
import { popup } from "../core/effects.js";
import { glow, orb, panel, rrect, shade, sparkle, txt } from "../render/draw.js";
import { G, inc, updateBase, visHands } from "./helpers.js";

// =============================================================================
// 24. JUEGO 19 · SIMÓN DICE (con voz del navegador)
// =============================================================================
function say(text) {
  if (audioState.muted || !("speechSynthesis" in window)) return;
  try { const u = new SpeechSynthesisUtterance(text); u.lang = "es-ES"; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}
const SIMON = [
  { k: "arriba", txt: "¡Manos arriba!", test: true },
  { k: "agachate", txt: "¡Agáchate!", test: true },
  { k: "cruz", txt: "¡Brazos en cruz!", test: true },
  { k: "cabeza", txt: "¡Toca tu cabeza!" },
  { k: "una", txt: "¡Una mano arriba!" },
  { k: "cintura", txt: "¡Manos a la cintura!" },
  { k: "aplaude", txt: "¡Junta las manos!" },
  { k: "salta", txt: "¡Salta!" },
];
// `lenient` (histéresis): una vez que el jugador está cumpliendo la orden se aflojan un poco los umbrales,
// para que un temblor de la detección no le haga perder el progreso.
export function simonCheck(p, k, lenient = false) {
  const m = lenient ? 1.15 : 1;
  if (state.input !== "camera") {   // modo prueba: sólo órdenes que se pueden hacer con una "mano"
    const h = visHands(p)[0];
    if (!h) return false;
    if (k === "arriba") return h.y < (lenient ? 195 : 170);
    if (k === "agachate") return h.y > (lenient ? 395 : 420);
    if (k === "cruz") return p.id === 0 ? h.x < (lenient ? 155 : 130) : h.x > W - (lenient ? 155 : 130);
    return false;
  }
  const B = p.gs.body;
  if (!B) return false;
  const L = B.L, sw = B.sw, n = L[0], lw = L[15], rw = L[16], vt = lenient ? 0.28 : 0.4, vis = lw.v > vt && rw.v > vt, mg = lenient ? 0.15 * sw : 0;
  switch (k) {
    case "arriba": return vis && lw.y < n.y + mg && rw.y < n.y + mg;
    case "una": return vis && (lw.y < n.y + mg) !== (rw.y < n.y + mg);
    case "cabeza": return vis && hyp(lw.x - n.x, lw.y - n.y) < 0.95 * m * sw && hyp(rw.x - n.x, rw.y - n.y) < 0.95 * m * sw;
    case "cruz": return vis && Math.abs(lw.x - L[11].x) > 1.2 / m * sw && Math.abs(rw.x - L[12].x) > 1.2 / m * sw && Math.abs(lw.y - L[11].y) < 0.6 * m * sw && Math.abs(rw.y - L[12].y) < 0.6 * m * sw;
    case "cintura": return vis && L[23].v > vt && L[13].v > vt && L[14].v > vt   // codos hacia fuera: brazos caídos no vale
      && L[11].x - L[13].x > 0.22 / m * sw && L[14].x - L[12].x > 0.22 / m * sw && hyp(lw.x - L[23].x, lw.y - L[23].y) < 0.7 * m * sw && hyp(rw.x - L[24].x, rw.y - L[24].y) < 0.7 * m * sw;
    case "aplaude": return vis && hyp(lw.x - rw.x, lw.y - rw.y) < 0.5 * m * sw;
    case "agachate": return B.duck;
    case "salta": return B.jump;
  }
  return false;
}
const holdNeed = (c) => (c.k === "salta" ? 0.08 : 0.3);   // un salto dura muy poco
export const SimonGame = {
  name: "Simón dice", emoji: "🗣️", hands: "circle",
  desc: "Una voz da órdenes: hazlas sólo si empiezan por «Simón dice». Si no lo dice y lo haces, ¡te pilló! (al peque no le resta).",
  tip: "Haz la orden sólo si empieza por «Simón dice»",
  testHint: "MODO PRUEBA · órdenes: manos arriba (arriba), agáchate (abajo), en cruz (al borde de tu lado)",
  reset() { state.simon = { phase: "pause", t: 0, cmd: null, simon: true, res: [null, null], hold: [0, 0], first: -1, since: [9, 9] }; },
  update(dt, now, spawning) {
    const S = state.simon;
    for (const p of plist()) p.gs.body = updateBase(p, dt);
    S.t += dt; S.since[0] += dt; S.since[1] += dt;
    if (S.phase === "pause") {
      if (S.t > 1.4 && spawning) {
        const pool = (state.input === "camera" ? SIMON : SIMON.filter((c) => c.test)).filter((c) => c !== S.cmd);
        S.cmd = pool[Math.floor(Math.random() * pool.length)]; S.simon = Math.random() < 0.7;
        S.res = [null, null]; S.hold = [0, 0]; S.first = -1; S.since = [9, 9]; S.phase = "cmd"; S.t = 0;
        say((S.simon ? "Simón dice: " : "") + S.cmd.txt.replace(/[¡!]/g, ""));
      }
      return;
    }
    const win = players.some((p) => isKid(p.id)) ? 4.2 : 3.2;
    for (const p of plist()) {
      if (S.res[p.id] !== null || !p.active) continue;
      if (simonCheck(p, S.cmd.k, S.hold[p.id] > 0.05)) {
        S.hold[p.id] += dt;
        if (S.hold[p.id] < holdNeed(S.cmd)) continue;
        const x = homeX(p.id);
        if (S.simon) {
          S.since[p.id] = 0; S.res[p.id] = "ok"; const pts = S.first < 0 ? 3 : 2; if (S.first < 0) S.first = p.id;
          if (state.mode === "playing") { addScore(p, pts); inc(p, "ok"); }
          popup(x, 170, `¡Bien! +${pts}`, p.color, 22); sfx.hit(3);
        } else {
          S.since[p.id] = 0; S.res[p.id] = "fooled";
          if (state.mode === "playing") { addScore(p, -1); inc(p, "fooled"); }
          popup(x, 170, `¡Simón no lo dijo!${penaltyTxt(p, 1)}`, "#f87171", 20); sfx.wrong();
        }
      } else S.hold[p.id] = Math.max(0, S.hold[p.id] - dt * 0.5);   // un fallo puntual de detección apenas resta
    }
    const act = players.filter((p) => p.active);
    if (S.t > win || (S.simon && act.length && act.every((p) => S.res[p.id]))) {
      for (const p of act) {
        if (S.res[p.id]) continue;
        const x = homeX(p.id);
        if (!S.simon) { S.since[p.id] = 0; S.res[p.id] = "ok"; if (state.mode === "playing") { addScore(p, 1); inc(p, "ok"); } popup(x, 170, "¡No caíste! +1", p.color, 20); }
        else { S.since[p.id] = 0; S.res[p.id] = "late"; popup(x, 170, "¡Tarde!", "#fbbf24", 20); }
      }
      S.phase = "pause"; S.t = 0;
    }
  },
  draw(now) {
    const S = state.simon, win = players.some((p) => isKid(p.id)) ? 4.2 : 3.2;
    const cmd = S.phase === "cmd", k = Math.min(1, S.t / 0.25), pop = cmd ? 1 + 2.2 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2) : 1;   // aparece con rebote
    ctx.save(); ctx.translate(W / 2, 175); ctx.scale(pop, pop);
    if (cmd) glow(S.simon ? "rgba(253,224,71,0.55)" : "rgba(248,113,113,0.5)", 26);
    panel(-220, -55, 440, 110, 20, "rgba(34,44,96,0.93)", "rgba(10,14,32,0.93)", cmd ? (S.simon ? "rgba(253,224,71,0.7)" : "rgba(248,113,113,0.6)") : "rgba(255,255,255,0.15)");
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.07)"; rrect(-212, -49, 424, 38, 14); ctx.fill();   // reflejo superior
    if (cmd) {
      if (S.simon) txt("Simón dice:", 0, -15, 22, "#fde047", "center", 800);
      txt(S.cmd.txt, 0, S.simon ? 30 : 13, 34, "#fff", "center", 900);
      const f = Math.max(0, 1 - S.t / win);
      ctx.fillStyle = "rgba(0,0,0,0.4)"; rrect(-200, 42, 400, 8, 4); ctx.fill();
      if (f > 0) { ctx.fillStyle = f > 0.4 ? "#fde047" : f > 0.2 ? "#fb923c" : "#ef4444"; rrect(-200, 42, 400 * f, 8, 4); ctx.fill(); }
    } else txt("Atentos…", 0, 13, 28, "rgba(255,255,255,0.8)", "center", 800);
    ctx.restore();
    for (const p of plist()) {
      const r = S.res[p.id], x = homeX(p.id);
      if (!r) {   // progreso de «mantener la pose» (0,3 s) alrededor de un medallón del jugador
        const hp = cmd ? Math.min(1, S.hold[p.id] / holdNeed(S.cmd)) : 0;
        if (cmd && hp > 0.02) {
          ctx.strokeStyle = "rgba(255,255,255,0.15)"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, 290, 36, 0, Math.PI * 2); ctx.stroke();
          glow(p.color, 12); ctx.strokeStyle = p.color; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(x, 290, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hp); ctx.stroke(); ctx.shadowBlur = 0; ctx.lineCap = "butt";
        }
        continue;
      }
      const t = S.since[p.id], sc = Math.min(1, t / 0.22), bounce = 1 + 2.2 * Math.pow(sc - 1, 3) + 1.7 * Math.pow(sc - 1, 2);
      const c = r === "ok" ? "#22c55e" : r === "late" ? "#f59e0b" : "#ef4444";
      ctx.save(); ctx.translate(x, 290); ctx.scale(bounce, bounce);
      if (r === "fooled") ctx.translate(Math.sin(t * 60) * 5 * Math.max(0, 1 - t * 3), 0);   // sacudida al caer en la trampa
      orb(0, 0, 32, c, { shine: 0.45 });
      txt(r === "ok" ? "✓" : r === "late" ? "…" : "✗", 0, 16, 44, "#fff", "center", 900);
      ctx.restore();
      if (r === "ok" && t < 0.5) { sparkle(x - 38, 262, 12 * (1 - t * 1.5), "#fff", 1 - t * 2); sparkle(x + 40, 306, 9 * (1 - t * 1.5), "#fde047", 1 - t * 2); }
    }
  },
  stat: (p) => `${G(p, "ok")} aciertos · ${G(p, "fooled")} despistes`,
};
