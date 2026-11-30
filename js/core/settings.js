// Ajustes del usuario (localStorage), modo 1/2 jugadores y ayudas del modo peque.
import { CONFIG, W } from "../config.js";

// Ajustes del usuario (se recuerdan en este navegador si es posible)
export const settings = { reach: "auto", smooth: "medio", model: "lite", game: "pelotas", kid: [false, false], perf: "auto", frame: "16:9", videoMode: "fondo",
                          players: 2, p2: "nina", roundSecs: 90, autoTotal: 20, autoOrder: "seq", autoGap: 8, autoGames: null, records: {} };
try { Object.assign(settings, JSON.parse(localStorage.getItem("arcadeCamara.settings") || "{}")); } catch {}
if (!Array.isArray(settings.kid)) settings.kid = [false, false];
export function saveSettings() { try { localStorage.setItem("arcadeCamara.settings", JSON.stringify(settings)); } catch {} }
if (typeof settings.records !== "object" || !settings.records) settings.records = {};
CONFIG.ROUND_SECONDS = [60, 90, 120, 180].includes(+settings.roundSecs) ? +settings.roundSecs : 90;

// --- 1 o 2 jugadores ---
// En solitario la persona detectada es siempre J1, usa TODA la pantalla y J2 no existe para los juegos
// (en Penaltis y Pong hace de rival la CPU).
export const SOLO = () => settings.players === 1;
export const ids = () => (SOLO() ? [0] : [0, 1]);
export const homeX = (id) => (SOLO() ? W / 2 : id ? W * 0.75 : W * 0.25);   // centro de la zona de cada jugador

// --- Jugador 2: niña o niño (sólo cambia su color) ---
const P2_LOOKS = { nina: { color: "#f472b6", ball: "#be185d" }, nino: { color: "#a78bfa", ball: "#6d28d9" } };
export const p2Kind = () => (settings.p2 === "nino" ? "nino" : "nina");
export const p2Color = () => P2_LOOKS[p2Kind()].color;
export const P2_BALLS = { nina: P2_LOOKS.nina.ball, nino: P2_LOOKS.nino.ball };

// --- Ayudas del modo peque ---
export const isKid = (id) => !!settings.kid[id];
export const handR = (p) => CONFIG.HAND_RADIUS * (isKid(p.id) ? CONFIG.KID_HAND : 1);
// Los objetos en la mitad de un peque van más despacio
export const sideSlow = (x) => (isKid(SOLO() ? 0 : x < W / 2 ? 0 : 1) ? CONFIG.KID_SLOW : 1);
// Los peques no pierden puntos: el texto de penalización desaparece para ellos
export const penaltyTxt = (p, n) => (isKid(p.id) ? "" : ` −${n}`);
