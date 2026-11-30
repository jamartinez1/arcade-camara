// Juego 31 · CORTES AL RITMO ⚡ — conecta el módulo autónomo con el framework.
// El juego vive en un módulo sin imports (createCortesGame) que recibe todo en `deps`.
// Se crea de forma perezosa (al primer acceso) para no leer bindings de módulos en ciclo
// durante la evaluación de imports.
import { CONFIG, H, RS, W } from "../config.js";
import { ctx } from "../core/dom.js";
import { SOLO, homeX, isKid, settings } from "../core/settings.js";
import { addScore, players, plist, prog, reachOf, state } from "../core/state.js";
import { audio, audioState, sfx } from "../core/audio.js";
import { burst, popup } from "../core/effects.js";
import { glow, rrect, sparkle, txt } from "../render/draw.js";
import { createCortesGame } from "./cortes-engine.js";

let impl = null;
const get = () => impl || (impl = createCortesGame({
  ctx, W, H, RS, CONFIG, state, players, plist, SOLO, homeX, reachOf, prog, addScore,
  txt, glow, rrect, burst, popup, sfx, audio, isMuted: () => audioState.muted, isKid, settings, sparkle,
}));

export const CortesGame = new Proxy({}, {
  get: (_, k) => get()[k],
  has: (_, k) => k in get(),
  ownKeys: () => Reflect.ownKeys(get()),
  getOwnPropertyDescriptor: (_, k) => Object.getOwnPropertyDescriptor(get(), k),
});
