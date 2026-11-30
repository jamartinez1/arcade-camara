// Menú principal: tarjetas de juegos, filtros por categoría y juego elegido.
import { $ } from "../core/dom.js";
import { settings } from "../core/settings.js";
import { GAME_TAGS, GAMES, TAGS } from "../games/index.js";
import { selectGame, startCameraGame } from "../core/flow.js";

// =============================================================================
// 16. INTERFAZ: BOTONES, SELECTORES Y TECLADO
// =============================================================================
// Categoría elegida en el menú (la leen también los botones del modo automático)
export const menuState = { menuFilter: "todos" };
const tagsHtml = (key) => (GAME_TAGS[key] || []).map((t) => `<span class="tag ${t}">${TAGS[t]}</span>`).join("");
const gameIndex = (key) => Object.keys(GAMES).indexOf(key);

function renderFilters() {
  const box = $("gameFilters"); box.innerHTML = "";
  const keys = Object.keys(GAMES);
  const all = [["todos", "Todos", keys.length], ...Object.entries(TAGS).map(([t, label]) => [t, label, keys.filter((k) => (GAME_TAGS[k] || []).includes(t)).length])];
  for (const [t, label, n] of all) {
    const b = document.createElement("button");
    b.className = "chip" + (menuState.menuFilter === t ? " on" : "");
    b.innerHTML = `${label}<span class="n">${n}</span>`;
    b.onclick = () => { menuState.menuFilter = t; renderGameCards(); };
    box.appendChild(b);
  }
  const c = document.createElement("span"); c.className = "fcount";
  c.textContent = "Clic para elegir · doble clic para jugar";
  box.appendChild(c);
}
function renderHomePick() {
  const g = GAMES[settings.game]; if (!g || !$("hpName")) return;
  $("hpEmoji").textContent = g.emoji; $("hpName").textContent = g.name;
  const i = gameIndex(settings.game);
  $("hpKbd").textContent = i >= 0 && i < 9 ? `Tecla ${i + 1} · también en el selector «Juego»` : "También en el selector «Juego» de la barra";
  $("hpTags").innerHTML = tagsHtml(settings.game); $("hpDesc").textContent = g.desc;
}
export function renderGameCards() {
  renderFilters();
  const box = $("gameCards"); box.innerHTML = "";
  for (const [key, g] of Object.entries(GAMES)) {
    if (menuState.menuFilter !== "todos" && !(GAME_TAGS[key] || []).includes(menuState.menuFilter)) continue;
    const i = gameIndex(key);
    const b = document.createElement("button");
    b.className = "gcard" + (key === settings.game ? " sel" : "");
    b.title = g.desc;
    b.innerHTML = `<div class="gh"><span class="ge">${g.emoji}</span><b>${g.name}</b></div>` +
                  (i < 9 ? `<span class="gk">${i + 1}</span>` : "") +
                  `<small>${g.desc}</small><div class="tags">${tagsHtml(key)}</div>`;
    b.onclick = () => selectGame(key);
    b.ondblclick = () => startCameraGame();
    box.appendChild(b);
  }
  renderHomePick();
}
const selGame = $("selGame");
// Rellena el selector «Juego» y pinta las tarjetas del menú
export function initMenu() {
  for (const [key, g] of Object.entries(GAMES)) {
    const o = document.createElement("option"); o.value = key; o.textContent = `${g.emoji} ${g.name}`; selGame.appendChild(o);
  }
  selGame.value = settings.game;
  selGame.onchange = (e) => { selectGame(e.target.value); e.target.blur(); };
  renderGameCards();
}
