// Atajos de teclado.
import { $ } from "../core/dom.js";
import { state } from "../core/state.js";
import { switchCamera } from "../input/camera.js";
import { test } from "../input/test-input.js";
import { GAMES } from "../games/index.js";
import { endRound, selectGame, startCountdown } from "../core/flow.js";
import { auto, stopAuto } from "./auto.js";
import { calibrate, restart, toggleKid, toggleTest } from "./toolbar.js";
import { openPhoneOverlay } from "../input/phone.js";

// Teclado: atajos y entrada del Jugador 2 en modo prueba
export function initKeyboard() {
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "SELECT") return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    test.keys.add(e.code);
    if (state.mode === "calib" && (e.code === "Space" || e.code === "Enter")) { startCountdown(); return; }
    switch (e.code) {
      case "KeyR": restart(); break;
      case "KeyC": calibrate(); break;
      case "KeyT": toggleTest(); break;
      case "KeyV": $("btnVideo").click(); break;
      case "KeyM": $("btnSound").click(); break;
      case "KeyP": openPhoneOverlay(); break;
      case "Escape": if (auto.on) stopAuto(); break;
      case "KeyN": if (auto.on) { if (state.mode === "over") auto.next = 0; else if (state.mode === "playing") endRound(); } break;
      case "KeyK": toggleKid(0); break;
      case "KeyL": toggleKid(1); break;
      case "KeyX": switchCamera(); break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": case "Digit6": case "Digit7": case "Digit8": case "Digit9": {
        const key = Object.keys(GAMES)[Number(e.code.slice(5)) - 1];
        if (key) selectGame(key);
        break;
      }
    }
  });
  window.addEventListener("keyup", (e) => test.keys.delete(e.code));
  window.addEventListener("blur", () => test.keys.clear());
}
