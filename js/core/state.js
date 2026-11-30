// Estado general de la partida y de los jugadores.
import { CONFIG, H, W } from "../config.js";
import { clamp, rand } from "./utils.js";
import { isKid, p2Color, SOLO } from "./settings.js";
import { OneEuro } from "./one-euro.js";

export const plist = () => (SOLO() ? [players[0]] : players);   // jugadores que juegan
// =============================================================================
// 4. ESTADO GENERAL Y JUGADORES
// =============================================================================
// mode: "menu" | "calib" | "countdown" | "playing" | "over"   ·   input: "camera" | "test"
export const state = {
  mode: "menu", input: "camera",
  roundLeft: CONFIG.ROUND_SECONDS, roundActive: false,
  countdown: 0, calibOk: 0, calibT: 0, shake: 0,
  particles: [], popups: [],
  // estado de cada juego (se reinicia en game.reset())
  balls: [], spawnTimer: 0,
  fruits: [], halves: [], splats: [], waveTimer: 0,
  balloons: [],
  fps: 0, ifps: 0, frames: 0, infers: 0, fpsT: 0,
  perfAuto: 0, perfLow: 0, perfHigh: 0, lowFx: false,
};
export const prog = () => 1 - state.roundLeft / CONFIG.ROUND_SECONDS;   // progreso de la ronda 0→1

function makeHand() {
  // x,y suavizado · tx,ty objetivo · px,py frame anterior · dx,dy dirección del antebrazo (para la espada)
  return { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, vx: 0, vy: 0,
           dx: 0, dy: -1, tdx: 0, tdy: -1, visible: false, seen: -99, blade: null, trail: [],
           // dedos (Hand Landmarker): pinza / puño, puntas de los dedos y "coger"
           fingers: null, fingersSeen: -99, grab: false, grabT: -99, released: false, testGrab: false, noGrabUntil: 0,
           // tracking fino: filtro de la palma (modelo de manos), velocidad del objetivo (predicción) y rawGrab sin rebote
           fx: new OneEuro(), fy: new OneEuro(), tvx: 0, tvy: 0, rawGrab: false, grabOffT: -99 };
}
function makePlayer(id) {
  return {
    id, name: `Jugador ${id + 1}`,
    get color() { return id === 0 ? "#22d3ee" : p2Color(); },
    hands: [makeHand(), makeHand()],     // [mano izquierda, mano derecha] del jugador
    landmarks: null, center: null, lastSeen: -99, active: false,
    holding: null, score: 0,
    filt: Array.from({ length: 33 }, () => ({ x: new OneEuro(), y: new OneEuro() })),
    gain: 1, gainT: 0, shoulderW: 0, reach: null,
  };
}
export const players = [makePlayer(0), makePlayer(1)];
export function resetStats(p) {
  Object.assign(p, { score: 0, hits: 0, catches: 0, bestChain: 0, sliced: 0, bombs: 0,
                     popped: 0, wrong: 0, smashed: 0, races: 0, meters: 0, strikes: 0, spares: 0,
                     sliceCombo: 0, lastSlice: -9, holding: null });
  p.bowl = { frame: SOLO() && p.id === 1 ? CONFIG.BOWL_FRAMES : 0, frames: [], rolls: [] };
  p.gs = {};   // estadísticas/estado propio de cada juego
  p.run = { d: 0, v: 0, anim: 0, rest: [0, 0], kneeUp: [false, false], lastStep: -9, lastLeg: -1,
            osc: { dir: 1, ext: 0 }, tens: 0 };
}
players.forEach(resetStats);

export function resetFilters(p) {
  for (const f of p.filt) { f.x.reset(); f.y.reset(); }
  p.gainT = 0;
}
export function resetTracking() {
  for (const p of players) {
    resetFilters(p);
    p.landmarks = null; p.raw = null; p.center = null; p.lastSeen = -99; p.active = false; p.reach = null;
    if (p.holding) { p.holding.state = "free"; p.holding = null; }
    for (const h of p.hands) Object.assign(h, makeHand());
  }
}
export function addScore(p, pts) {
  if (pts < 0 && isKid(p.id)) return;          // modo peque: nunca resta
  p.score = Math.max(0, p.score + pts);
}

// Zona de alcance de un jugador. Sin cámara (o sin detectarlo) = su mitad de pantalla.
export function reachOf(id) {
  const p = players[id];
  if (state.input === "camera" && p.active && p.reach) return p.reach;
  if (SOLO()) return { x0: 40, x1: W - 40, y0: 90, y1: H - 40 };
  return id === 0 ? { x0: 40, x1: W / 2 - 30, y0: 90, y1: H - 40 } : { x0: W / 2 + 30, x1: W - 40, y0: 90, y1: H - 40 };
}
// x aleatoria dentro del alcance horizontal del jugador (respetando el radio del objeto)
export function reachX(id, r) {
  const b = reachOf(id), a = Math.max(b.x0, r + 10), z = Math.min(b.x1, W - r - 10);
  return a < z ? rand(a, z) : clamp((b.x0 + b.x1) / 2, r + 10, W - r - 10);
}
// Jugador al que "va dirigido" el siguiente objeto (alterna entre los detectados)
export function pickTargetPlayer() {
  if (SOLO()) return 0;
  const act = players.filter((p) => p.active);
  return act.length ? act[Math.floor(Math.random() * act.length)].id : Math.random() < 0.5 ? 0 : 1;
}
