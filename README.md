# Arcade Cámara

31 minijuegos para 1 o 2 jugadores con la webcam (MediaPipe Pose + Hand Landmarker desde CDN),
con modo prueba (ratón + teclado), modo automático y móvil como cámara (QR + WebRTC).

## Cómo ejecutarlo

No hay compilación ni dependencias: son módulos ES nativos. La cámara exige `localhost` o `https`,
y los módulos no cargan desde `file://`, así que hace falta un servidor estático:

```sh
python3 -m http.server 8000      # → http://localhost:8000
```

`legacy/index.single-file.html` es la versión anterior en un único fichero (sólo como referencia).

## Estructura

```
index.html            marcado + <link> a css/ + <script type="module" src="js/main.js">
css/                  base, toolbar, overlays (escenario y fin de ronda), menu, phone
js/main.js            bucle principal (tick) y arranque: llama a los init*() en orden
js/config.js          CONFIG, W/H, URLs de MediaPipe, índices de landmarks
js/core/              dom, utils, settings (localStorage, 1/2 jugadores, modo peque), one-euro,
                      state (estado y jugadores), perf, audio (sfx + música), effects, flow
js/input/             camera (cámara + modelos + inferencia), tracking (identidad y dedos),
                      test-input (ratón/teclado), smoothing, phone (PC); la página del móvil es `js/phone-page.js`, independiente del juego
js/render/            draw (txt, rrect, glow, drawResult, drawStick), sprites, render (frame completo)
js/games/             un fichero por juego + helpers.js (ayudas comunes) + index.js (registro)
js/ui/                menu, toolbar (botones y ajustes), keyboard, auto (modo automático)
```

Reglas que mantienen los módulos sanos:

- **Nada se ejecuta al importar salvo datos.** Lo que toca el DOM con listeners, los `reset()` de
  los juegos, etc. está en funciones `init*()` que `main.js` llama en orden. Los sprites
  pre-renderizados y las constantes sí se crean al importar, pero sólo con módulos que no están en
  el ciclo de imports: `config.js`, `core/` (`utils`, `dom`, `settings`, `state`, `audio`,
  `effects`) y `render/draw.js` / `render/sprites.js`. Los juegos, `games/helpers.js`,
  `games/index.js`, `core/flow.js`, `render/render.js`, `input/` y `ui/` se importan entre sí en
  ciclo: sus exports sólo se pueden usar dentro de funciones (al importar darían `ReferenceError`).
- **Los bindings importados son de sólo lectura.** El estado mutable que otros módulos cambian
  vive en objetos exportados: `audioState.muted`, `cam.camReady` / `cam.stream` / `cam.landmarker`…,
  `menuState.menuFilter`, `state`, `settings`, `auto`, `phone`.
- **Ganchos en vez de reasignar funciones**: `countdownHooks.push(fn)` (en `core/flow.js`) ejecuta
  `fn` al empezar cada cuenta atrás (así reinicia el modo automático su cronómetro).
- Depuración: `window.__arcade` (estado, jugadores, ajustes, `tick`, funciones de prueba…).

## Cómo añadir un juego nuevo

1. Crea `js/games/mijuego.js` exportando un objeto (copia uno corto como `comba.js` o `dianas.js`):

   ```js
   // Al importar sólo constantes/sprites (ver «Reglas» arriba); lo demás, dentro de las funciones.
   import { W, H } from "../config.js";
   import { ctx } from "../core/dom.js";
   import { addScore, plist, state } from "../core/state.js";
   import { txt } from "../render/draw.js";
   import { G, inc } from "./helpers.js";

   export const MiJuego = {
     name: "Mi juego", emoji: "⭐", hands: "circle",
     desc: "Descripción larga para la tarjeta del menú.",
     tip: "Frase corta para la cuenta atrás",
     reset() { state.mijuego = { t: 0 }; },
     update(dt, now, spawning) {
       const S = state.mijuego; S.t += dt;
       for (const p of plist()) { /* … */ if (spawning && state.mode === "playing") { addScore(p, 1); inc(p, "puntos"); } }
     },
     draw(now) { ctx.fillStyle = "#fde047"; ctx.fillRect(W / 2 - 60, H / 2 + 16, 120, 6); txt("¡Hola!", W / 2, H / 2, 30); },
     stat: (p) => `${G(p, "puntos")} puntos`,
   };
   ```

2. Añade una línea a `GAME_LIST` en `js/games/index.js` (y su `import`):

   ```js
   ["mijuego", MiJuego, ["accion"]],
   ```

   La clave (`"mijuego"`) se guarda en los ajustes y récords; las etiquetas salen de `TAGS`
   (`accion`, `peques`, `cuerpo`, `turnos`, `coop`, `musica`). El orden de la lista es el del
   menú y del selector «Juego»; las teclas 1–9 eligen los nueve primeros.

   No hace falta nada más: tarjeta, filtros, selector, récords, modo automático y fin de ronda
   salen del registro. Detalles opcionales: el texto «31 minijuegos» de `index.html` (y de este
   README) está escrito a mano, y quien ya personalizó la lista del modo automático tiene que
   marcar el juego nuevo en ella (la lista guardada no lo incluye).

### Interfaz del objeto de juego

| Campo | Obligatorio | Uso |
| --- | --- | --- |
| `name`, `emoji` | sí | Tarjeta del menú, selector, marcador, cuenta atrás y fin de ronda. |
| `desc` | sí | Texto de la tarjeta y del panel «juego elegido». |
| `tip` | sí | Frase bajo el título durante la cuenta atrás. |
| `hands` | sí | Cómo dibuja `render/render.js` las manos (con cámara siempre dibuja además el esqueleto): `"circle"` (círculos), `"sword"` (espadas, Corta Frutas), `"none"` (con cámara sólo el esqueleto; en modo prueba, círculos) o `"custom"` (ninguna mano: las dibuja el propio juego en `draw()`, p. ej. los sables de Cortes al Ritmo). |
| `reset()` | sí | Crea el estado del juego (normalmente en `state.<clave>`, con una clave propia que no pise las del marco: `mode`, `input`, `roundLeft`, `particles`, `popups`, `shake`…). Se llama para todos los juegos al arrancar y al empezar cada ronda, así que debe ser barato y no tocar el DOM. |
| `update(dt, now, spawning)` | sí | Lógica por frame (`dt` en s, `now` en s). `spawning` es `true` mientras se juega; en la pantalla de fin se sigue llamando con `false` (se puede seguir jugando sin puntos). No se llama durante la calibración ni la cuenta atrás (pero `draw()` sí). Suma puntos sólo si `state.mode === "playing"`. |
| `draw(now)` | sí | Dibuja el juego en `ctx` (coordenadas lógicas `W`×`H` = 960×540). El fondo, las manos, los efectos y el marcador los dibuja `render/render.js`. |
| `stat(p)` | sí | Texto de estadísticas del jugador `p` en el fin de ronda (usa `G(p, "clave")`). |
| `testHint` | no | Texto de ayuda abajo a la derecha en modo prueba. |
| `layout` | no | Disposición de pantalla con el vídeo en «🎥 Vídeo: auto» (el valor guardado `"fondo"`; «mini» y «oculto» del usuario mandan, y en la calibración siempre se ve entero): `"full"` (por defecto: vídeo de fondo a pantalla completa), `"band"` (vídeo pequeño abajo en el centro con el esqueleto dentro; la Y de las manos se comprime en una franja abajo, `HAND_BAND` en `input/tracking.js`, sin tocar la X — Escuadrón Estelar) o `"monitor"` (el juego dibuja su escena y el vídeo es una ventanita detrás de ella, con el esqueleto dentro: abajo en el centro con 2 jugadores, a la izquierda en solitario; las manos no cambian — juegos de cuerpo y de puntero). Si el juego dibuja cosas sobre el cuerpo de la persona (p. ej. Salta o agáchate) o su escena tapa casi todo (Natación, Minigolf), déjalo en `"full"`. |
| `monitorAt` | no | Con `layout: "monitor"`, dónde va la ventanita si estorba en el sitio por defecto: `"left"`, `"center"`, una X, o una función que devuelva una de ellas (p. ej. Comba). |
| `untimed` | no | `true` para juegos por turnos: el tiempo no corre y el juego acaba él mismo con `endRound()` (p. ej. vía `nextTurn()` de `helpers.js`). En modo automático tienen un tope de 2 × la duración de ronda. |
| `hudCenter()` | no | Devuelve `{ text, color }` para sustituir el reloj del centro del marcador (p. ej. `turnHud(T, "TIRO")`). |
| `overTitle()` | no | Título propio para la pantalla de fin de ronda (p. ej. cooperativos). |
| `drawTop(now)` | no | Se dibuja DESPUÉS de las manos: para objetos sujetos que deben verse encima del cursor. |

Ayudas útiles (y de dónde importarlas):

- `core/state.js`: `state`, `players`, `plist()` (los que juegan), `addScore(p, n)` (nunca baja de 0;
  en modo peque nunca resta), `reachOf(id)` / `reachX(id, r)` (zona de alcance), `prog()` (progreso de la ronda 0→1).
  Cada jugador tiene `p.hands[0|1]` con `x, y, vx, vy, visible, grab, fingers`.
- `core/settings.js`: `settings`, `SOLO()`, `isKid(id)`, `handR(p)`, `homeX(id)`, `sideSlow(x)`, `penaltyTxt(p, n)`.
- `core/effects.js`: `popup()`, `burst()` · `core/audio.js`: `sfx.*`, `tone()`, `synth()`, `drum()`.
- `core/utils.js`: `clamp`, `hyp`, `rand`… · `render/draw.js`: `txt`, `rrect`, `glow`, `drawResult`, `drawStick` ·
  `render/sprites.js`: `makeRoundSprite`, `drawRound`, `star`.
- `games/helpers.js`: `inc(p, k)` / `G(p, k)` (estadísticas por jugador, se reinician cada ronda),
  `visHands`, `pointHand`, `mapRect`, `makeTurns()` / `nextTurn()` / `checkAbsent()` / `turnHud()` /
  `drawTurnBanner()` (juegos por turnos), `updateBase()` / `jumpDuckState()` / `bodyU()` /
  `bodyLevelsY()` / `halfRange()` / `torsoLen()` (cuerpo entero).
- `core/flow.js`: `endRound()` (juegos `untimed`) · `input/tracking.js`: `fingersAvail(p)`.
