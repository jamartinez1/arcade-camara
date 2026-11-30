// Modo automático: recorre los juegos elegidos durante un tiempo total.
import { CONFIG, H, W } from "../config.js";
import { $, setStatus } from "../core/dom.js";
import { saveSettings, settings, SOLO } from "../core/settings.js";
import { players, plist, state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { popup } from "../core/effects.js";
import { game, GAMES } from "../games/index.js";
import { countdownHooks, endRound, startCameraGame, startCountdown, startTestGame } from "../core/flow.js";
import { renderGameCards } from "./menu.js";
import { updateButtons } from "./toolbar.js";

// =============================================================================
// 15b. MODO AUTOMÁTICO: recorre los juegos elegidos durante un tiempo total
// =============================================================================
export const auto = { on: false, finished: false, list: [], idx: 0, elapsed: 0, total: 0, played: 0, totals: [0, 0], next: 0,
                      gameT: 0, idle: 0, paused: false, finishing: false, log: [] };
const shuffled = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
export function autoGameList() {
  const keys = (Array.isArray(settings.autoGames) ? settings.autoGames : Object.keys(GAMES)).filter((k) => GAMES[k]);
  return keys.length ? keys : Object.keys(GAMES);
}
function setGameQuiet(key) { settings.game = key; saveSettings(); $("selGame").value = key; renderGameCards(); }
export function startAuto(useCamera) {
  const keys = autoGameList();
  Object.assign(auto, { on: true, finished: false, elapsed: 0, total: (+settings.autoTotal || 0) * 60, played: 0, totals: [0, 0],
                        next: 0, gameT: 0, idle: 0, paused: false, finishing: false, log: [] });
  auto.list = settings.autoOrder === "shuffle" ? shuffled(keys) : keys.slice();
  const i = auto.list.indexOf(settings.game);
  auto.idx = settings.autoOrder !== "shuffle" && i >= 0 ? i : 0;   // en orden: empieza por el juego elegido
  setGameQuiet(auto.list[auto.idx]);
  $("overAuto").hidden = true; updateButtons();
  setStatus(`🔁 Modo automático: ${auto.list.length} juegos · ${auto.total ? fmtTime(auto.total) : "sin límite"}`, "ok");
  if (useCamera) startCameraGame(); else startTestGame();
}
export function stopAuto(msg) {
  if (!auto.on) return;
  auto.on = false; auto.paused = false; $("overAuto").hidden = true; $("overRow").hidden = false; updateButtons();
  setStatus(msg || "Modo automático detenido", "ok");
}
export function autoRoundEnded() {
  const [a, b] = players;
  auto.totals[0] += a.score; auto.totals[1] += b.score; auto.played++;
  auto.log.push({ key: settings.game, s: [a.score, b.score] });
  auto.finishing = auto.total > 0 && auto.elapsed >= auto.total;
  auto.next = +settings.autoGap || 8;
  $("overAuto").hidden = false; $("overRow").hidden = true;
  updateAutoOverlay();
}
function updateAutoOverlay() {
  const s = Math.ceil(Math.max(0, auto.next));
  if (auto.finishing) { $("overAutoTxt").textContent = `🏁 Tiempo cumplido · resumen de la sesión en ${s} s…`; return; }
  const k = auto.list[(auto.idx + 1) % auto.list.length], g = GAMES[k];
  const rest = auto.total ? ` · quedan ${fmtTime(Math.max(0, auto.total - auto.elapsed))}` : "";
  $("overAutoTxt").textContent = `🔁 Siguiente: ${g.emoji} ${g.name} en ${s} s${rest}`;
}
function autoAdvance() {
  if (auto.finishing) { showAutoSummary(); return; }
  auto.idx++;
  if (auto.idx >= auto.list.length) {   // vuelta completa: en aleatorio se baraja de nuevo (sin repetir el último)
    auto.idx = 0;
    if (settings.autoOrder === "shuffle" && auto.list.length > 1) {
      const last = auto.list[auto.list.length - 1]; auto.list = shuffled(auto.list);
      if (auto.list[0] === last) [auto.list[0], auto.list[1]] = [auto.list[1], auto.list[0]];
    }
  }
  setGameQuiet(auto.list[auto.idx]);
  for (const p of players) if (p.holding) { p.holding.state = "free"; p.holding = null; }
  auto.gameT = 0; auto.idle = 0; auto.paused = false;
  $("overAuto").hidden = true; $("overRow").hidden = false;
  state.roundActive = false; startCountdown();
}
function showAutoSummary() {
  auto.on = false; auto.finished = true; auto.paused = false;
  const [a, b] = players, solo = SOLO(), n = auto.played;
  const best = (i) => { const e = auto.log.reduce((m, q) => (q.s[i] > (m ? m.s[i] : -1) ? q : m), null); return e ? `mejor: ${GAMES[e.key].emoji} ${GAMES[e.key].name} (${e.s[i]})` : ""; };
  $("overTitle").textContent = solo ? `🏁 Sesión terminada · ${auto.totals[0]} pts en ${n} juegos (${fmtTime(auto.elapsed)})`
    : `🏁 Sesión terminada · ${n} juegos en ${fmtTime(auto.elapsed)} · ${auto.totals[0] === auto.totals[1] ? "¡Empate! 🤝" : `¡Gana ${auto.totals[0] > auto.totals[1] ? a.name : b.name}! 🏆`}`;
  $("ovName1").textContent = "Jugador 1 · total";
  $("ovS1").textContent = auto.totals[0]; $("ovS2").textContent = auto.totals[1];
  $("ovD1").textContent = best(0); $("ovD2").textContent = best(1);
  $("ovBox2").hidden = solo;
  $("overAuto").hidden = true; $("overRow").hidden = false; $("over").hidden = false;
  updateButtons(); sfx.end();
  setStatus("🏁 Sesión automática terminada", "ok");
}
export function autoTick(dt) {
  if (!auto.paused && ["playing", "countdown", "over", "calib"].includes(state.mode)) auto.elapsed += dt;
  if (state.mode === "playing") {
    auto.gameT += dt;
    // Sin nadie delante de la cámara 15 s → pausa (no corre ni la ronda ni la sesión)
    if (state.input === "camera") {
      const anyone = plist().some((p) => p.active);
      auto.idle = anyone ? 0 : auto.idle + dt;
      if (!auto.paused && auto.idle > 15) { auto.paused = true; setStatus("⏸ Modo automático en pausa: no hay nadie delante de la cámara", "warn"); }
      if (auto.paused && anyone) { auto.paused = false; auto.idle = 0; setStatus("▶ Seguimos", "ok"); }
    }
    // Juegos por turnos: tope de tiempo para que la sesión siga avanzando
    if (!auto.paused && game().untimed && auto.gameT > CONFIG.ROUND_SECONDS * 2) { popup(W / 2, H / 2, "⏱ Tiempo del juego agotado", "#fbbf24", 22); endRound(); }
  } else if (state.mode === "over" && auto.on) {
    auto.next -= dt; updateAutoOverlay();
    if (auto.next <= 0) autoAdvance();
  }
}
// Cada cuenta atrás reinicia el tiempo del juego actual (tope de los juegos por turnos)
export function initAuto() { countdownHooks.push(() => { auto.gameT = 0; }); }

export function renderAutoGames() {
  const box = $("autoGames"); box.innerHTML = "";
  const sel = new Set(autoGameList());
  for (const [key, g] of Object.entries(GAMES)) {
    const b = document.createElement("button");
    b.className = sel.has(key) ? "on" : ""; b.textContent = `${g.emoji} ${g.name}`; b.title = g.desc;
    b.onclick = () => {
      const cur = new Set(autoGameList());
      if (cur.has(key)) { if (cur.size > 1) cur.delete(key); } else cur.add(key);
      settings.autoGames = Object.keys(GAMES).filter((k) => cur.has(k)); saveSettings(); renderAutoGames();
    };
    box.appendChild(b);
  }
  const n = sel.size, mins = Math.round((n * (CONFIG.ROUND_SECONDS + (+settings.autoGap || 8) + 4)) / 60);
  $("autoCount").textContent = `${n} juegos · una vuelta ≈ ${mins} min`;
}
