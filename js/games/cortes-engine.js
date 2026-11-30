// =============================================================================
// JUEGO · CORTES AL RITMO ⚡ (corta los cristales al compás; la música se sintetiza aquí)
// =============================================================================
// Cristales de luz vuelan desde el horizonte hacia el "marco de corte" y llegan justo en
// el pulso de la música. Mano IZQUIERDA = cristales ÁMBAR · mano DERECHA = cristales LIMA.
// La flecha indica el sentido del corte (● = cualquiera). De vez en cuando llega un muro:
// hay que esquivarlo inclinándose a un lado o agachándose (no en modo peque).
//
// Módulo autónomo: no importa nada del proyecto. Todo lo que necesita del framework llega
// en un único objeto `deps` a createCortesGame(deps).
//
// ── deps (de dónde sale cada cosa en legacy/index.single-file.html) ─────────────────────
//   ctx          · contexto 2D del canvas principal           (§2  `const canvas = $("canvas"), ctx = …`)
//   W, H         · resolución lógica 960×540                   (§1  `const { W, H } = CONFIG`)
//   RS           · escala de render (devicePixelRatio ≤ 1.5)   (§1  `const RS = …`)  [opcional, 1]
//   CONFIG       · se usa CONFIG.ROUND_SECONDS                 (§1  `const CONFIG = {…}`)
//   state        · state.mode, state.input, state.shake        (§4  `const state = {…}`)
//   players      · los dos jugadores                           (§4  `const players = [makePlayer(0), makePlayer(1)]`)
//   plist()      · jugadores que juegan (1 en solitario)       (§2  `const plist = () => …`)
//   SOLO()       · ¿modo 1 jugador?                            (§2  `const SOLO = () => settings.players === 1`)
//   isKid(id)    · modo peque por jugador                      (§2  `const isKid = (id) => !!settings.kid[id]`)
//                  (alternativa: `settings` y se lee settings.kid[id])
//   homeX(id)    · centro horizontal de la zona del jugador    (§2  `const homeX = (id) => …`)
//   reachOf(id)  · zona de alcance {x0,x1,y0,y1}               (§4  `function reachOf(id)`)
//   prog()       · progreso de la ronda 0→1                    (§4  `const prog = () => …`)
//   addScore(p,n)· suma puntos (no resta a los peques)         (§4  `function addScore(p, pts)`)
//   txt()        · texto rápido                                (§12 ayudas `function txt(s, x, y, size, color, align, weight)`)
//   glow()       · brillo (no hace nada con lowFx)             (§2  `function glow(color, blur)`)
//   rrect()      · camino de rectángulo redondeado             (§2  `function rrect(x, y, w, h, r)`)
//   burst()      · partículas                                  (§12 efectos `function burst(x, y, color, n, speed)`)
//   popup()      · texto flotante                              (§12 efectos `function popup(x, y, text, color, size)`)
//   sfx          · efectos de sonido (se usa sfx.wrong)        (§3  `const sfx = {…}`)          [opcional]
//   audio()      · AudioContext compartido (o null)            (§3  `function audio()`)
//   isMuted()    · ¿sonido silenciado?                         (§3  `let muted` → `() => muted`)
//
// Campos del jugador que se leen: p.id, p.color, p.active, p.raw (landmarks sin amplificar,
// para esquivar), p.hands[0|1] (izquierda/derecha) con x, y, dx, dy (dirección del antebrazo)
// y visible. La velocidad del corte se calcula aquí a partir del barrido del sable.
// =============================================================================

export function createCortesGame(deps) {
  const {
    ctx, W, H, CONFIG, state, players, plist, SOLO, homeX, reachOf, prog, addScore,
    txt, glow, rrect, burst, popup, audio, isMuted,
  } = deps;
  const RS = deps.RS || 1;
  const sparkle = deps.sparkle || (() => {});   // destello (opcional: lo pasa cortes.js desde draw.js)
  const sfx = deps.sfx || {};
  const isKid = deps.isKid || ((id) => !!(deps.settings && deps.settings.kid && deps.settings.kid[id]));
  const muted = () => (isMuted ? !!isMuted() : false);

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hyp = Math.hypot;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function distPointSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1) : 0;
    return hyp(px - (ax + dx * t), py - (ay + dy * t));
  }

  // ---------------------------------------------------------------------------
  // Ajustes del juego
  // ---------------------------------------------------------------------------
  const CR = {
    BPM: 124,
    APPROACH: 1.6, APPROACH_MIN: 1.25,   // s desde el horizonte hasta el marco (baja con el progreso)
    VP_Y: 112,                           // altura del punto de fuga
    EXP: 2.3,                            // curvatura de la perspectiva (crecen al acercarse)
    EARLY: 0.3, LATE: 0.2,               // ventana de corte: s antes / después del pulso
    PERFECT: 0.07, GOOD: 0.15,           // |desfase| para «¡Perfecto!» / «¡Bien!»
    KID_WIN: 1.5,                        // peques: ventanas un 50% más anchas
    MIN_SPEED: 320, KID_SPEED: 170,      // velocidad mínima del sable para cortar (px/s)
    DIR_COS: 0.5, KID_DIR_COS: 0,        // tolerancia de la flecha: 60° (peques: 90°)
    BLADE: 100,                          // longitud del sable (px)
    SIZE: 64, SIZE_SOLO: 72, KID_SIZE: 1.2,
    WALL_PTS: 20, WALL_PENALTY: 15,
  };
  const BEAT = 60 / CR.BPM, S16 = BEAT / 4, BAR = BEAT * 4;

  // Colores de los cristales (contrastan con los de los jugadores, cian y rosa)
  const HUES = [
    { name: "ÁMBAR", base: "#f59e0b", light: "#fde68a", dark: "#78350f", glow: "#fbbf24" },   // mano izquierda
    { name: "LIMA",  base: "#84cc16", light: "#ecfccb", dark: "#365314", glow: "#a3e635" },   // mano derecha
  ];
  const WALL = { fill: "rgba(167,139,250,", edge: "#ddd6fe" };

  // Sentidos de corte (vector unitario en pantalla); "O" = cualquiera
  const R2 = Math.SQRT1_2;
  const DIRS = { D: [0, 1], U: [0, -1], L: [-1, 0], R: [1, 0], DL: [-R2, R2], DR: [R2, R2], UL: [-R2, -R2], UR: [R2, -R2], O: null };
  const MIRROR = { D: "D", U: "U", L: "R", R: "L", DL: "DR", DR: "DL", UL: "UR", UR: "UL", O: "O" };
  const family = (d) => (d === "D" || d === "DL" || d === "DR" ? 0 : d === "U" || d === "UL" || d === "UR" ? 1 : -1);

  // ---------------------------------------------------------------------------
  // Sprites pre-renderizados (se dibujan una sola vez: cristal hexagonal + símbolo)
  // ---------------------------------------------------------------------------
  const SPR_R = 40, SPR_PAD = 20, SPR_SIZE = (SPR_R + SPR_PAD) * 2;
  function hexPath(g, cx, cy, r) {
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath();
  }
  function makeCrystal(hue, dk) {
    const px = Math.ceil(SPR_SIZE * RS * 1.3);   // algo más de resolución: se llegan a dibujar a ×1.3
    const cv = document.createElement("canvas"); cv.width = cv.height = px;
    const g = cv.getContext("2d"), c = SPR_SIZE / 2, R = SPR_R;
    g.scale(px / SPR_SIZE, px / SPR_SIZE);
    g.save(); g.shadowColor = hue.glow; g.shadowBlur = 18; hexPath(g, c, c, R); g.fillStyle = hue.base; g.fill(); g.restore();   // halo
    const gr = g.createLinearGradient(c, c - R, c, c + R);
    gr.addColorStop(0, hue.light); gr.addColorStop(0.45, hue.base); gr.addColorStop(1, hue.dark);
    hexPath(g, c, c, R); g.fillStyle = gr; g.fill();
    const ri = R * 0.58;   // facetas: hexágono interior + aristas
    g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
      g.moveTo(c + ca * ri, c + sa * ri); g.lineTo(c + ca * R, c + sa * R);
    }
    g.stroke();
    hexPath(g, c, c, ri); g.fillStyle = "rgba(0,0,0,0.26)"; g.fill(); g.stroke();
    g.save(); hexPath(g, c, c, R); g.clip();   // reflejo
    g.fillStyle = "rgba(255,255,255,0.2)"; g.beginPath(); g.moveTo(c - R, c - R); g.lineTo(c + R * 0.25, c - R); g.lineTo(c - R, c + R * 0.15); g.fill();
    g.restore();
    hexPath(g, c, c, R); g.strokeStyle = hue.light; g.lineWidth = 3; g.stroke();
    const v = DIRS[dk];
    g.lineCap = "round"; g.lineJoin = "round";
    if (v) {   // flecha (chevrón) hacia el sentido del corte
      g.save(); g.translate(c, c); g.rotate(Math.atan2(v[1], v[0]));
      g.beginPath(); g.moveTo(-8, -16); g.lineTo(10, 0); g.lineTo(-8, 16);
      g.strokeStyle = hue.dark; g.lineWidth = 14; g.stroke();
      g.strokeStyle = "#fff"; g.lineWidth = 7.5; g.stroke();
      g.restore();
    } else {   // punto = cualquier sentido
      g.beginPath(); g.arc(c, c, 11, 0, Math.PI * 2); g.fillStyle = hue.dark; g.fill();
      g.beginPath(); g.arc(c, c, 8, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
    }
    return cv;
  }
  // Resplandor suave (se tiñe al dibujar con 'lighter'): pulsa al compás en el horizonte
  const GLOW = (() => {
    const n = 128, cv = document.createElement("canvas"); cv.width = cv.height = n;
    const g = cv.getContext("2d"), r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    r.addColorStop(0, "rgba(196,181,253,1)"); r.addColorStop(0.4, "rgba(139,92,246,0.4)"); r.addColorStop(1, "rgba(139,92,246,0)");
    g.fillStyle = r; g.fillRect(0, 0, n, n); return cv;
  })();
  const SPR = HUES.map((hue) => { const o = {}; for (const k of Object.keys(DIRS)) o[k] = makeCrystal(hue, k); return o; });

  // ---------------------------------------------------------------------------
  // Música original (Mi menor, 124 BPM): Mim – Do – Sol – Re – Mim – Do – Lam – Si
  // ---------------------------------------------------------------------------
  const PROG = [
    { root: 82.41,  notes: [329.63, 392.0, 493.88] },    // Mim
    { root: 65.41,  notes: [261.63, 329.63, 392.0] },    // Do
    { root: 98.0,   notes: [392.0, 493.88, 587.33] },    // Sol
    { root: 73.42,  notes: [293.66, 369.99, 440.0] },    // Re
    { root: 82.41,  notes: [329.63, 392.0, 493.88] },    // Mim
    { root: 65.41,  notes: [261.63, 329.63, 392.0] },    // Do
    { root: 110.0,  notes: [220.0, 261.63, 329.63] },    // Lam
    { root: 61.74,  notes: [246.94, 311.13, 369.99] },   // Si (dominante)
  ];
  const N = { B4: 493.88, C5: 523.25, D5: 587.33, Ds5: 622.25, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5 };
  // Melodía: por compás, [semicorchea, nota, duración en semicorcheas]
  const MELODY = [
    [[0, N.B4, 2], [2, N.E5, 2], [4, N.G5, 3], [8, N.Fs5, 2], [10, N.E5, 2], [12, N.D5, 4]],
    [[0, N.E5, 3], [4, N.C5, 2], [6, N.E5, 2], [8, N.G5, 6]],
    [[0, N.D5, 2], [2, N.G5, 2], [4, N.B5, 3], [8, N.A5, 2], [10, N.G5, 2], [12, N.Fs5, 4]],
    [[0, N.A5, 6], [8, N.Fs5, 2], [10, N.D5, 2], [12, N.E5, 4]],
    [[0, N.B4, 2], [2, N.E5, 2], [4, N.G5, 3], [8, N.Fs5, 2], [10, N.G5, 2], [12, N.B5, 4]],
    [[0, N.A5, 2], [2, N.G5, 2], [4, N.E5, 4], [8, N.C5, 2], [10, N.E5, 2], [12, N.G5, 4]],
    [[0, N.A5, 3], [4, N.C6, 2], [6, N.B5, 2], [8, N.A5, 4], [12, N.E5, 4]],
    [[0, N.Fs5, 4], [4, N.Ds5, 4], [8, N.B4, 4], [12, N.Ds5, 2], [14, N.Fs5, 2]],
  ];
  const ARP = [0, 1, 2, 1, 3, 2, 1, 2, 0, 1, 2, 3, 2, 1, 2, 1];   // 3 = fundamental una octava arriba
  // Secciones: 0 intro (bombo+charles) · 1 + bajo y palmas · 2 + arpegio · 3 + melodía y pad · 4 descanso
  function section(bar) {
    if (bar < 2) return 0;
    if (bar < 4) return 1;
    if (bar < 12) return 2;
    if (bar < 20) return 3;
    if (bar < 22) return 4;
    const k = (bar - 22) % 24;
    return k < 16 ? 3 : k < 22 ? 2 : 4;
  }

  let mus = null;   // { a: AudioContext, gain, noise }
  function musicCtx() {
    const a = audio && audio();
    if (!a) return null;
    if (!mus || mus.a !== a) {
      const gain = a.createGain(); gain.gain.value = 0.6; gain.connect(a.destination);
      const noise = a.createBuffer(1, a.sampleRate, a.sampleRate), d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      mus = { a, gain, noise };
    }
    return mus;
  }
  function synth(freq, dur, type, vol, delay, slide = 0, filter = 0, attack = 0.005) {
    if (muted()) return;
    const m = musicCtx(); if (!m) return;
    const a = m.a, t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) { const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = filter; o.connect(f); node = f; }
    node.connect(g).connect(m.gain); o.start(t); o.stop(t + dur + 0.02);
  }
  function hiss(dur, vol, freq, type, delay) {
    if (muted()) return;
    const m = musicCtx(); if (!m) return;
    const a = m.a, t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = m.noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(m.gain); s.start(t, Math.random() * 0.5, dur + 0.05);
  }
  function playStep(step, delay) {   // una semicorchea de la canción
    const bar = Math.floor(step / 16), s = step % 16, sec = section(bar), ch = PROG[bar % 8];
    const drums = sec !== 4;
    if (drums && s % 4 === 0) synth(160, 0.18, "sine", 0.6, delay, 44);                           // bombo a negras
    if (drums && sec >= 2 && bar % 2 === 1 && s === 14) synth(150, 0.12, "sine", 0.35, delay, 50);  // bombo sincopado
    if (s % 2 === 1) hiss(0.025, sec === 4 ? 0.012 : 0.022, 8000, "highpass", delay);               // charles cerrado
    if (s % 4 === 2) hiss(0.09, sec === 4 ? 0.025 : 0.05, 6500, "highpass", delay);                 // charles abierto (contratiempo)
    if (sec === 0) return;
    if (drums && (s === 4 || s === 12)) {                                                            // palmas
      for (const k of [0, 0.011, 0.022]) hiss(0.06, 0.16, 1400, "bandpass", delay + k);
      hiss(0.16, 0.08, 1100, "bandpass", delay + 0.03);
    }
    if (sec >= 2 && bar % 8 === 7 && s >= 12) hiss(0.06, 0.06 + (s - 12) * 0.03, 1800, "bandpass", delay);   // redoble
    if (sec >= 2 && bar % 8 === 0 && s === 0) hiss(0.7, 0.05, 5000, "highpass", delay);                      // platillo
    if (sec === 4) { if (s === 0) synth(ch.root, BAR * 0.9, "sawtooth", 0.1, delay, 0, 300, 0.05); }         // bajo largo
    else if (s % 2 === 0) synth(ch.root * (s % 4 === 2 ? 2 : 1), 0.12, "sawtooth", 0.11, delay, 0, 480);     // bajo rodante a corcheas
    if (sec >= 2 && (sec !== 4 || s % 2 === 0)) {                                                            // arpegio
      const i = ARP[s], f = i === 3 ? ch.notes[0] * 2 : ch.notes[i];
      synth(f * (sec === 4 ? 1 : 2), sec === 4 ? 0.2 : 0.09, sec === 4 ? "triangle" : "square", sec === 4 ? 0.035 : 0.018, delay, 0, 1700 + s * 40);
    }
    if ((sec === 3 || sec === 4) && s === 0)                                                                 // pad
      for (const f of ch.notes) synth(f, BAR * 0.95, "sawtooth", 0.014, delay, 0, 1000, 0.3);
    if (sec === 3) for (const [st, f, len] of MELODY[bar % 8]) if (st === s) {                               // melodía
      synth(f, len * S16 * 0.95, "triangle", 0.07, delay, 0, 0, 0.01);
      synth(f / 2, len * S16 * 0.8, "square", 0.012, delay, 0, 1500, 0.01);
    }
  }
  const chordAt = (t) => PROG[Math.floor(t / BAR) % 8];
  function cutSound(t, combo) {
    const ch = chordAt(t);
    synth(ch.notes[combo % 3] * 2, 0.16, "triangle", 0.09, 0);
    hiss(0.07, 0.14, 5000 + Math.min(combo, 8) * 300, "highpass", 0);
  }
  const missSound = () => synth(120, 0.16, "sine", 0.16, 0, 60);
  function multSound(t) { const ch = chordAt(t); ch.notes.forEach((f, i) => synth(f * 4, 0.12, "square", 0.025, i * 0.06, 0, 3000)); }

  // ---------------------------------------------------------------------------
  // Coreografía: frases de 2 compases (8 pulsos). Mitad escritas a mano, mitad generadas
  // sobre la rejilla del pulso. Nota: [pulso, mano 0=izq · 1=der, columna 0–3, fila 0=alta · 1=baja, sentido]
  // ---------------------------------------------------------------------------
  const PHRASES = [
    /* nivel 0 */ [
      [[0, 0, 1, 0, "D"], [2, 1, 2, 0, "D"], [4, 0, 1, 1, "U"], [6, 1, 2, 1, "U"]],
      [[0, 0, 0, 1, "O"], [2, 1, 3, 1, "O"], [4, 0, 1, 0, "D"], [6, 1, 2, 0, "D"]],
      [[0, 0, 1, 0, "D"], [2, 0, 1, 1, "U"], [4, 1, 2, 0, "D"], [6, 1, 2, 1, "U"]],
    ],
    /* nivel 1 */ [
      [[0, 0, 1, 0, "D"], [1, 1, 2, 0, "D"], [2, 0, 1, 1, "U"], [3, 1, 2, 1, "U"], [4, 0, 0, 0, "DL"], [5, 1, 3, 0, "DR"], [6, 0, 1, 1, "U"], [6, 1, 2, 1, "U"]],
      [[0, 0, 0, 0, "D"], [1, 1, 3, 0, "D"], [2, 0, 0, 1, "U"], [3, 1, 3, 1, "U"], [4, 0, 1, 0, "L"], [5, 1, 2, 0, "R"], [6, 0, 1, 1, "R"], [7, 1, 2, 1, "L"]],
      [[0, 0, 1, 0, "D"], [0, 1, 2, 0, "D"], [2, 0, 1, 1, "U"], [2, 1, 2, 1, "U"], [4, 0, 0, 1, "O"], [5, 1, 3, 1, "O"], [6, 0, 1, 0, "D"], [7, 1, 2, 0, "D"]],
    ],
    /* nivel 2 */ [
      [[0, 0, 1, 0, "D"], [0.5, 1, 2, 0, "D"], [1.5, 0, 1, 1, "U"], [2, 1, 2, 1, "U"], [3, 0, 0, 0, "D"], [3, 1, 3, 0, "D"],
       [4, 0, 0, 1, "U"], [4.5, 1, 3, 1, "U"], [5.5, 0, 1, 0, "DR"], [6, 1, 2, 0, "DL"], [7, 0, 1, 1, "U"], [7, 1, 2, 1, "U"]],
      [[0, 0, 1, 0, "D"], [1, 1, 2, 0, "D"], [2, 0, 2, 1, "UR"], [3, 1, 3, 1, "U"], [4, 0, 0, 0, "D"], [4.5, 1, 3, 0, "D"],
       [5.5, 0, 0, 1, "U"], [6, 1, 3, 1, "U"], [7, 0, 1, 0, "O"], [7.5, 1, 2, 0, "O"]],
    ],
    /* nivel 3 */ [
      [[0, 0, 1, 0, "D"], [0.5, 1, 2, 0, "D"], [1, 0, 1, 1, "U"], [1.5, 1, 2, 1, "U"], [2, 0, 0, 0, "DL"], [2.5, 1, 3, 0, "DR"],
       [3, 0, 0, 1, "U"], [3.5, 1, 3, 1, "U"], [4, 0, 1, 0, "D"], [4, 1, 2, 0, "D"], [5, 0, 1, 1, "U"], [5, 1, 2, 1, "U"], [6, 0, 0, 0, "R"], [6.5, 1, 3, 0, "L"], [7.5, 0, 1, 1, "O"]],
    ],
  ];
  // Ritmos para las frases generadas (posiciones en pulsos dentro de la frase)
  const RITMOS = [
    [[0, 2, 4, 6], [0, 2, 3, 4, 6], [0, 1, 2, 4, 6]],
    [[0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6], [0, 1.5, 2, 3, 4, 5.5, 6, 7], [0, 1, 2, 4, 5, 6, 7]],
    [[0, 0.5, 1.5, 2, 3, 4, 4.5, 5.5, 6, 7], [0, 1, 1.5, 2.5, 3, 4, 5, 5.5, 6.5, 7], [0, 0.5, 1, 2, 3, 3.5, 4, 5, 6, 6.5, 7]],
    [[0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 6.5, 7], [0, 0.5, 1.5, 2, 2.5, 3.5, 4, 4.5, 5, 6, 6.5, 7, 7.5]],
  ];
  const DOUBLE_P = [0, 0.12, 0.25, 0.3], DOT_P = [0.4, 0.22, 0.14, 0.1], CROSS_P = [0, 0, 0.05, 0.07], HORIZ_P = [0, 0.1, 0.12, 0.15];
  const levelOf = (pg) => (pg < 0.18 ? 0 : pg < 0.45 ? 1 : pg < 0.72 ? 2 : 3);

  // ---------------------------------------------------------------------------
  // Estado
  // ---------------------------------------------------------------------------
  const mkHS = () => ({ prev: null, prevT: 0, lost: 0, vx: 0, vy: 0, spd: 0, trail: [] });   // estado del sable de cada mano
  const mkPl = () => ({ notes: [], obs: [], combo: 0, best: 0, mult: 1, perfect: 0, good: 0, hits: 0, misses: 0, wrong: 0, badDir: 0,
                        dodged: 0, walls: 0, flash: 0, kidLastB: -99, hs: [mkHS(), mkHS()], body: null, bx: null, by: null, wallNear: false });
  let S = null;
  function freshState() {
    return { start: -1, step: 0, songT: 0, gen: 2, par: [0, 0], lastB: [-99, -99], halves: [], flashes: [], rings: [], pl: [mkPl(), mkPl()] };
  }
  S = freshState();

  // Geometría de la zona de un jugador: punto de fuga, 4 columnas × 2 filas en el marco de corte
  function layout(id) {
    const b = reachOf(id), solo = SOLO(), w = b.x1 - b.x0, hg = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2;
    const sp = clamp(w * 0.24, 66, solo ? 128 : 104);
    const y0 = Math.max(CR.VP_Y + 80, b.y0 + hg * 0.3), y1 = Math.max(y0 + 110, b.y0 + hg * 0.64);
    const hx = homeX(id);
    return {
      vp: { x: hx, y: CR.VP_Y }, hx, cx, sp,
      cols: [0, 1, 2, 3].map((c) => cx + (c - 1.5) * sp), rows: [y0, Math.min(H - 70, y1)],
      size: (solo ? CR.SIZE_SOLO : CR.SIZE) * (isKid(id) ? CR.KID_SIZE : 1),
      zl: solo ? 40 : id ? W / 2 + 12 : 12, zr: solo ? W - 40 : id ? W - 12 : W / 2 - 12,
      floor: solo ? 420 : 215,
    };
  }
  // Perspectiva: u = 0 al aparecer · 1 en el marco. Pasado el marco siguen acercándose.
  function depthK(n, songT) {
    const u = 1 - (n.t - songT) / n.ap;
    return u < 1 ? Math.pow(Math.max(0, u), CR.EXP) : 1 + (u - 1) * CR.EXP;
  }
  function notePos(n, L, songT) {
    const k = depthK(n, songT), tx = L.cols[n.c], ty = L.rows[n.r];
    return { x: L.vp.x + (tx - L.vp.x) * k, y: L.vp.y + (ty - L.vp.y) * k, s: Math.min(1.35, 0.08 + 0.92 * k), k };
  }

  // ---------------------------------------------------------------------------
  // Generación de la coreografía (una frase de 2 compases cada vez, un poco antes de que haga falta)
  // ---------------------------------------------------------------------------
  const freeHand = (h, b) => b - S.lastB[h] >= 1 - 1e-6;   // la misma mano: como mucho un corte por pulso
  function setParity(h, dir, b) {
    const f = family(dir);
    S.lastB[h] = b; S.par[h] = f === 0 ? 1 : f === 1 ? 0 : 1 - S.par[h];   // tras cortar abajo toca arriba, y al revés
  }
  function makeNote(b, h, fam, col, lvl) {
    let dir;
    if (Math.random() < DOT_P[lvl]) dir = "O";
    else if (Math.random() < HORIZ_P[lvl]) dir = h === 0 ? (fam ? "R" : "L") : (fam ? "L" : "R");
    else {
      const base = fam ? "U" : "D", r = Math.random();
      dir = r < 0.62 ? base : r < 0.85 ? base + (h ? "R" : "L") : base + (h ? "L" : "R");
    }
    const f = family(dir);
    const row = f === 0 ? (Math.random() < 0.72 ? 0 : 1) : f === 1 ? (Math.random() < 0.72 ? 1 : 0) : Math.random() < 0.5 ? 0 : 1;
    if (col === null) col = Math.random() < CROSS_P[lvl] ? (h ? 1 : 2) : h ? (Math.random() < 0.6 ? 2 : 3) : Math.random() < 0.6 ? 1 : 0;
    setParity(h, dir, b);
    return { b, h, c: col, r: row, dir };
  }
  function proceduralPhrase(B, lvl, minOn, out) {
    let next = Math.random() < 0.5 ? 0 : 1;
    for (const o of pick(RITMOS[lvl])) {
      if (o < minOn) continue;
      const b = B + o;
      if (Number.isInteger(o) && o % 2 === 0 && Math.random() < DOUBLE_P[lvl] && freeHand(0, b) && freeHand(1, b)) {   // doble
        const fam = S.par[0], wide = Math.random() < 0.4;
        for (const h of [0, 1]) out.push(makeNote(b, h, fam, wide ? (h ? 3 : 0) : h ? 2 : 1, Math.min(lvl, 1)));
        continue;
      }
      let h = next;
      if (!freeHand(h, b)) h = 1 - h;
      if (!freeHand(h, b)) continue;
      out.push(makeNote(b, h, S.par[h], null, lvl));
      next = 1 - h;
    }
  }
  function authoredPhrase(B, lvl, out) {
    const mir = Math.random() < 0.5;   // en espejo: cambia manos, columnas y sentidos
    for (const [o, h0, c0, r, d0] of pick(PHRASES[lvl])) {
      const h = mir ? 1 - h0 : h0, c = mir ? 3 - c0 : c0, dir = mir ? MIRROR[d0] : d0, b = B + o;
      if (!freeHand(h, b)) continue;   // choca con el final de la frase anterior
      setParity(h, dir, b);
      out.push({ b, h, c, r, dir });
    }
  }
  function genPhrase(bar0) {
    const pg = clamp(prog(), 0, 1), sec = section(bar0), B = bar0 * 4;
    const lvl = sec === 4 ? 0 : levelOf(pg);   // en el descanso de la música, frase tranquila
    const out = [], obs = [];
    if (bar0 % 8 === 6 && pg >= 0.1) {          // frase con muro(s): primero esquivar, luego cortar
      const kinds = ["izq", "der", "techo"], k1 = pick(kinds);
      obs.push({ b: B + 1, kind: k1 });
      if (pg > 0.55) obs.push({ b: B + 3, kind: pick(kinds.filter((k) => k !== k1)) });
      proceduralPhrase(B, Math.min(lvl, 2), obs.length > 1 ? 5 : 3.5, out);
    } else if (Math.random() < 0.45) authoredPhrase(B, lvl, out);
    else proceduralPhrase(B, lvl, 0, out);
    out.sort((a, b) => a.b - b.b);

    const limit = CONFIG.ROUND_SECONDS - 1.2, ap = CR.APPROACH - (CR.APPROACH - CR.APPROACH_MIN) * pg;
    for (const id of [0, 1]) {
      const P = S.pl[id], kid = isKid(id);
      for (const n of out) {
        const t = n.b * BEAT;
        if (t > limit) continue;
        let dir = n.dir;
        if (kid) {   // peques: sólo en el pulso, uno cada 2 pulsos, y muchas flechas pasan a «cualquiera»
          if (!Number.isInteger(n.b) || n.b - P.kidLastB < 2) continue;
          P.kidLastB = n.b;
          if (Math.random() < 0.5) dir = "O";
        }
        P.notes.push({ t, ap, h: n.h, c: n.c, r: n.r, dir, spr: SPR[n.h][dir], res: null });
      }
      if (!kid) for (const o of obs) if (o.b * BEAT <= limit) P.obs.push({ t: o.b * BEAT, ap, kind: o.kind, res: null, ok: false, data: false });
      const now = S.songT;   // limpieza de lo ya resuelto
      P.notes = P.notes.filter((n) => !n.res || now - n.t < 1);
      P.obs = P.obs.filter((o) => !o.res || now - o.t < 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Cuerpo: inclinarse a un lado / agacharse (para los muros)
  // ---------------------------------------------------------------------------
  function updateBody(p, P, dt) {
    if (state.input === "camera") {
      const L = p.raw;
      if (!p.active || !L || L[0].v < 0.4 || L[11].v < 0.4 || L[12].v < 0.4) { P.body = null; return; }
      const sw = Math.max(30, hyp(L[11].x - L[12].x, L[11].y - L[12].y)), nx = L[0].x, ny = L[0].y;
      if (P.bx === null) { P.bx = nx; P.by = ny; }
      const dx = nx - P.bx, dy = ny - P.by;
      const lean = dx < -0.5 * sw ? -1 : dx > 0.5 * sw ? 1 : 0, duck = dy > 0.45 * sw;
      // La postura de reposo se adapta despacio (sólo sin muros cerca y sin estar esquivando)
      if (!P.wallNear) { const a = 1 - Math.exp(-dt / (lean || duck ? 4 : 2)); P.bx += (nx - P.bx) * a; P.by += (ny - P.by) * a; }
      P.body = { lean, duck };
    } else {   // modo prueba: la posición media de las manos hace de cuerpo
      const hs = p.hands.filter((h) => h.visible);
      if (!hs.length) { P.body = null; return; }
      const ax = hs.reduce((s, h) => s + h.x, 0) / hs.length, ay = hs.reduce((s, h) => s + h.y, 0) / hs.length;
      const hx = homeX(p.id), hw = SOLO() ? W / 2 - 40 : W / 4 - 12;
      P.body = { lean: ax < hx - hw * 0.2 ? -1 : ax > hx + hw * 0.2 ? 1 : 0, duck: ay > H * 0.7 };
    }
  }
  const safeFrom = (b, kind) => (kind === "izq" ? b.lean === 1 : kind === "der" ? b.lean === -1 : b.duck);

  // ---------------------------------------------------------------------------
  // Cortes
  // ---------------------------------------------------------------------------
  const multOf = (c) => (c >= 14 ? 8 : c >= 6 ? 4 : c >= 2 ? 2 : 1);
  function breakCombo(P) { P.combo = 0; P.mult = 1; }
  function sliceFx(n, x, y, size, vx, vy) {
    const ang = Math.atan2(vy, vx) || Math.PI / 2, nx = -Math.sin(ang), ny = Math.cos(ang), hue = HUES[n.h];
    if (S.halves.length < 40) for (const side of [-1, 1]) {
      S.halves.push({ spr: n.spr, x: x + nx * side * 3, y: y + ny * side * 3, sz: size,
                      vx: nx * side * 190 + vx * 0.12, vy: ny * side * 190 + vy * 0.12 - 80,
                      ang, rot: 0, spin: side * rand(2.5, 5), side, life: 0.75 });
    }
    S.flashes.push({ x, y, ang, len: size * 1.7, life: 0.18, color: hue.light });
    if (S.flashes.length > 24) S.flashes.shift();
    burst(x, y, hue.glow, 14, 320); burst(x, y, "#ffffff", 5, 220);
  }
  function cutNote(p, P, n, k, vx, vy, speed, d, pos, L) {
    n.res = "cut";
    const kid = isKid(p.id), playing = state.mode === "playing", size = L.size * pos.s;
    sliceFx(n, pos.x, pos.y, size * (SPR_SIZE / (SPR_R * 2)), vx, vy);
    const ty = pos.y - size * 0.6 - 10;
    if (k !== n.h) {   // mano equivocada: sin puntos (y sin castigo para los peques)
      P.wrong++; if (!kid) breakCombo(P);
      popup(pos.x, ty, "¡Otra mano!", "#f87171", 17); if (sfx.wrong) sfx.wrong();
      return;
    }
    const v = DIRS[n.dir];
    if (v) {
      const sp = hyp(vx, vy) || 1, dot = (vx * v[0] + vy * v[1]) / sp;
      if (dot < (kid ? CR.KID_DIR_COS : CR.DIR_COS)) {
        P.badDir++; if (!kid) breakCombo(P);
        popup(pos.x, ty, "¡Sigue la flecha!", "#f87171", 16); if (sfx.wrong) sfx.wrong();
        return;
      }
    }
    const win = kid ? CR.KID_WIN : 1, ad = Math.abs(d);
    const q = ad <= CR.PERFECT * win ? 2 : ad <= CR.GOOD * win ? 1 : 0;
    const minSp = kid ? CR.KID_SPEED : CR.MIN_SPEED;
    const speedPts = 10 + Math.round(clamp((speed - minSp) / 1300, 0, 1) * 40);   // 10–50 por la fuerza del corte
    const timePts = [15, 35, 50][q];                                               // 15–50 por la precisión
    const prevMult = P.mult;
    P.combo++; P.best = Math.max(P.best, P.combo); P.mult = multOf(P.combo); P.hits++;
    if (q === 2) P.perfect++; else if (q === 1) P.good++;
    const pts = (speedPts + timePts) * P.mult;
    if (playing) addScore(p, pts);
    if (S.rings.length < 16) S.rings.push({ x: pos.x, y: pos.y, r: size * 0.45, life: q === 2 ? 0.45 : 0.3, max: q === 2 ? 0.45 : 0.3, color: q === 2 ? "#fef08a" : HUES[n.h].light, star: q === 2 });
    const label = q === 2 ? "¡Perfecto!" : q === 1 ? "¡Bien!" : "¡Vale!";
    popup(pos.x, ty, `${label} +${pts}`, q === 2 ? "#fef08a" : q === 1 ? HUES[n.h].light : "#e2e8f0", q === 2 ? 20 : 16);
    cutSound(n.t, P.combo);
    if (P.mult > prevMult) {
      P.multPop = 0.6; multSound(n.t);
      const c = comboPos(p.id);
      popup(c.x, c.y - 52, `¡×${P.mult}!`, p.color, 24);
    }
  }
  function missNote(p, P, n, L) {
    n.res = "miss";
    P.misses++; breakCombo(P); P.flash = 0.25;
    popup(L.cols[n.c], L.rows[n.r] + L.size * 0.7 + 14, "Fallo", "#94a3b8", 16);
    missSound();
  }
  const comboPos = (id) => ({ x: SOLO() ? 64 : id ? W - 64 : 64, y: H - 108 });

  // Sables: barrido entre la posición anterior y la actual (no se escapa ningún cristal entre frames)
  function updateBlades(dt, now, songT, active) {
    for (const p of plist()) {
      const P = S.pl[p.id], L = layout(p.id), kid = isKid(p.id);
      const early = CR.EARLY * (kid ? CR.KID_WIN : 1), late = CR.LATE * (kid ? CR.KID_WIN : 1);
      const minSp = kid ? CR.KID_SPEED : CR.MIN_SPEED, extra = kid ? 24 : 14;
      for (let k = 0; k < 2; k++) {
        const h = p.hands[k], hs = P.hs[k];
        if (!h.visible) {   // parpadeo de detección: se conserva el sable 0,15 s antes de reiniciarlo
          hs.lost += dt;
          if (hs.lost > 0.15) { hs.prev = null; hs.trail.length = 0; hs.vx = hs.vy = hs.spd = 0; }
          continue;
        }
        hs.lost = 0;
        const cur = { bx: h.x, by: h.y, tx: h.x + h.dx * CR.BLADE, ty: h.y + h.dy * CR.BLADE };
        const prev = hs.prev || cur, ddt = clamp(now - (hs.prev ? hs.prevT : now - dt), 0.004, 0.2);
        hs.prev = cur; hs.prevT = now;
        const mvx = (cur.bx + cur.tx - prev.bx - prev.tx) / (2 * ddt), mvy = (cur.by + cur.ty - prev.by - prev.ty) / (2 * ddt);
        hs.vx += (mvx - hs.vx) * 0.55; hs.vy += (mvy - hs.vy) * 0.55;
        const inst = Math.max(hyp(cur.tx - prev.tx, cur.ty - prev.ty), hyp(cur.bx - prev.bx, cur.by - prev.by)) / ddt;
        hs.spd = Math.max(inst, hs.spd * Math.exp(-ddt / 0.09));   // velocidad con «retención de pico»: un frame lento no anula el corte
        const speed = hs.spd;
        hs.trail.push({ bx: cur.bx, by: cur.by, tx: cur.tx, ty: cur.ty, t: now });
        while (hs.trail.length && now - hs.trail[0].t > 0.16) hs.trail.shift();
        if (!active || speed < minSp || (state.input === "camera" && !p.active)) continue;
        for (const n of P.notes) {
          if (n.res) continue;
          const d = songT - n.t;
          if (d < -early) break;   // ordenadas por tiempo
          if (d > late) continue;
          // en un doble, un sable no consume el cristal que le toca al otro
          if (n.h !== k && P.notes.some((m) => m.h === k && Math.abs(m.t - n.t) < 0.01)) continue;
          const pos = notePos(n, L, songT), R = L.size * pos.s * 0.5 + extra;
          for (let s = 0; s <= 6; s++) {
            const q = s / 6;
            const ax = prev.bx + (cur.bx - prev.bx) * q, ay = prev.by + (cur.by - prev.by) * q;
            const bx = prev.tx + (cur.tx - prev.tx) * q, by = prev.ty + (cur.ty - prev.ty) * q;
            if (distPointSeg(pos.x, pos.y, ax, ay, bx, by) < R) { cutNote(p, P, n, k, hs.vx, hs.vy, speed, d, pos, L); break; }
          }
        }
      }
    }
  }

  function updateFx(dt) {
    for (const q of S.halves) { q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt; q.life -= dt; }
    S.halves = S.halves.filter((q) => q.life > 0 && q.y < H + 80);
    for (const f of S.flashes) f.life -= dt;
    for (const r of S.rings) r.life -= dt;
    S.rings = S.rings.filter((r) => r.life > 0);
    S.flashes = S.flashes.filter((f) => f.life > 0);
    for (const P of S.pl) { P.flash = Math.max(0, P.flash - dt); P.multPop = Math.max(0, (P.multPop || 0) - dt); }
  }

  // ---------------------------------------------------------------------------
  // Dibujo: capa estática pre-renderizada (horizonte, suelo, líneas de fuga)
  // ---------------------------------------------------------------------------
  let layer = null, layerKey = "";
  function staticLayer() {
    const key = SOLO() ? "solo" : "duo";
    if (layer && layerKey === key) return layer;
    const cv = document.createElement("canvas"); cv.width = Math.ceil(W * RS); cv.height = Math.ceil(H * RS);
    const g = cv.getContext("2d"); g.scale(RS, RS);
    for (const id of SOLO() ? [0] : [0, 1]) {
      const L = layout(id), hx = L.hx, vy = CR.VP_Y, hb = L.floor;
      g.save(); g.beginPath(); g.rect(L.zl - 12, 0, L.zr - L.zl + 24, H); g.clip();
      const rg = g.createRadialGradient(hx, vy, 4, hx, vy, 190);   // resplandor del horizonte
      rg.addColorStop(0, "rgba(167,139,250,0.42)"); rg.addColorStop(0.5, "rgba(124,58,237,0.12)"); rg.addColorStop(1, "rgba(124,58,237,0)");
      g.fillStyle = rg; g.fillRect(hx - 200, vy - 200, 400, 400);
      const fg = g.createLinearGradient(0, vy, 0, H);   // suelo
      fg.addColorStop(0, "rgba(76,29,149,0.08)"); fg.addColorStop(1, "rgba(76,29,149,0.42)");
      g.fillStyle = fg; g.beginPath(); g.moveTo(hx - 12, vy); g.lineTo(hx + 12, vy); g.lineTo(hx + hb, H); g.lineTo(hx - hb, H); g.closePath(); g.fill();
      g.strokeStyle = "rgba(167,139,250,0.32)"; g.lineWidth = 1.2; g.beginPath();   // líneas de fuga
      for (let i = -4; i <= 4; i++) { g.moveTo(hx + i * 3, vy); g.lineTo(hx + (i * hb) / 4, H); }
      g.stroke();
      g.save(); g.beginPath(); g.arc(hx, vy, 30, Math.PI, 0); g.closePath(); g.clip();   // luna rayada
      const sg = g.createLinearGradient(0, vy - 30, 0, vy);
      sg.addColorStop(0, "#f5f3ff"); sg.addColorStop(1, "#8b5cf6");
      g.fillStyle = sg; g.fillRect(hx - 32, vy - 32, 64, 34);
      g.fillStyle = "rgba(14,6,34,0.9)";
      for (let i = 0; i < 4; i++) g.fillRect(hx - 32, vy - 4 - i * 6.5, 64, 2.6 - i * 0.5);
      g.restore();
      g.strokeStyle = "rgba(221,214,254,0.55)"; g.lineWidth = 1.5;   // línea del horizonte
      g.beginPath(); g.moveTo(Math.max(L.zl, hx - hb * 0.8), vy); g.lineTo(Math.min(L.zr, hx + hb * 0.8), vy); g.stroke();
      g.restore();
    }
    layer = cv; layerKey = key;
    return cv;
  }

  function drawTrack(p, L, songT, pulse) {
    const hx = L.hx, vy = CR.VP_Y, hb = L.floor, bp = songT / BEAT;
    ctx.beginPath();   // líneas del suelo que avanzan al compás
    for (let i = 0; i < 7; i++) {
      const e = (bp * 0.5 + i / 7) % 1, k = Math.pow(e, CR.EXP), y = vy + (H - vy) * k, hw = 12 + (hb - 12) * k;
      ctx.moveTo(hx - hw, y); ctx.lineTo(hx + hw, y);
    }
    ctx.strokeStyle = `rgba(196,181,253,${0.16 + pulse * 0.22})`; ctx.lineWidth = 1.5; ctx.stroke();
    // Túnel: un marco por pulso viaja del horizonte al marco de corte (color del jugador)
    const fx0 = L.cols[0] - L.size, fx1 = L.cols[3] + L.size, fy0 = L.rows[0] - L.size, fy1 = L.rows[1] + L.size;
    ctx.strokeStyle = p.color; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const e = ((bp % 1) + i) / 3, k = Math.pow(e, CR.EXP);
      ctx.globalAlpha = 0.5 * e * (1 - e) * 4 * 0.45;
      const x0 = L.vp.x + (fx0 - L.vp.x) * k, x1 = L.vp.x + (fx1 - L.vp.x) * k, y0 = vy + (fy0 - vy) * k, y1 = vy + (fy1 - vy) * k;
      rrect(x0, y0, x1 - x0, y1 - y0, 4 + 14 * k); ctx.stroke();
    }
    ctx.globalAlpha = 0.16 + pulse * 0.2; ctx.strokeStyle = "#fff";   // marco de corte
    rrect(fx0, fy0, fx1 - fx0, fy1 - fy0, 18); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,255,255,0.16)";   // huecos
    for (const y of L.rows) for (const x of L.cols) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); }
  }

  function wallRect(o, L) {   // rectángulo del muro en el marco de corte
    const top = L.rows[0] - L.size * 1.1, bot = L.rows[1] + L.size * 1.1;
    if (o.kind === "izq") return [L.zl + 6, top, L.cx + 6, bot];
    if (o.kind === "der") return [L.cx - 6, top, L.zr - 6, bot];
    return [L.zl + 6, top - 30, L.zr - 6, (L.rows[0] + L.rows[1]) / 2];
  }
  function drawWall(o, L, songT) {
    const k = depthK(o, songT), d = songT - o.t;
    if (k <= 0.003) return;
    const [x0, y0, x1, y1] = wallRect(o, L), vp = L.vp;
    const X0 = vp.x + (x0 - vp.x) * k, X1 = vp.x + (x1 - vp.x) * k, Y0 = vp.y + (y0 - vp.y) * k, Y1 = vp.y + (y1 - vp.y) * k;
    const a = clamp(k * 3, 0, 1) * (d > 0 ? clamp(1 - d / 0.3, 0, 1) : 1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = WALL.fill + "0.2)"; rrect(X0, Y0, X1 - X0, Y1 - Y0, 6 + 8 * k); ctx.fill();
    ctx.save(); ctx.clip();   // rayas diagonales
    ctx.strokeStyle = WALL.fill + "0.35)"; ctx.lineWidth = 10 * Math.min(1, k); ctx.beginPath();
    const st = 34 * Math.min(1.3, k) + 6;
    for (let x = X0 - (Y1 - Y0); x < X1; x += st) { ctx.moveTo(x, Y1); ctx.lineTo(x + (Y1 - Y0), Y0); }
    ctx.stroke(); ctx.restore();
    glow("#a78bfa", 16 * k); ctx.strokeStyle = WALL.edge; ctx.lineWidth = 2 + 2 * k;
    rrect(X0, Y0, X1 - X0, Y1 - Y0, 6 + 8 * k); ctx.stroke();
    ctx.restore();
  }
  function wallLabel(o, L, songT, P) {
    const left = o.t - songT;
    if (left > 1.3 || left < -0.2) return;
    const msg = o.kind === "izq" ? "¡A LA DERECHA! ➡" : o.kind === "der" ? "⬅ ¡A LA IZQUIERDA!" : "⬇ ¡AGÁCHATE! ⬇";
    const safe = P.body && safeFrom(P.body, o.kind);
    const x = o.kind === "izq" ? (L.cx + L.zr) / 2 : o.kind === "der" ? (L.zl + L.cx) / 2 : L.hx;
    const y = o.kind === "techo" ? L.rows[1] + 20 : (L.rows[0] + L.rows[1]) / 2 + 8;
    ctx.fillStyle = "rgba(14,6,34,0.72)"; rrect(x - 104, y - 24, 208, 36, 12); ctx.fill();
    txt(msg, x, y + 1, 17, safe ? "#86efac" : "#ede9fe", "center", 900);
  }

  function drawBlades(p, P) {
    for (let k = 0; k < 2; k++) {
      const h = p.hands[k];
      if (!h.visible) continue;
      const hue = HUES[k], tr = P.hs[k].trail;
      if (tr.length > 1) {   // estela: cinta entre la base y la punta del sable (se desvanece hacia atrás)
        ctx.fillStyle = hue.glow;
        for (let i = 1; i < tr.length; i++) {
          const a = tr[i - 1], b = tr[i];
          ctx.globalAlpha = 0.42 * (i / tr.length) ** 2;
          ctx.beginPath(); ctx.moveTo(a.tx, a.ty); ctx.lineTo(b.tx, b.ty); ctx.lineTo(b.bx, b.by); ctx.lineTo(a.bx, a.by); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const tx = h.x + h.dx * CR.BLADE, ty = h.y + h.dy * CR.BLADE;
      ctx.lineCap = "round";
      ctx.strokeStyle = hue.base; ctx.globalAlpha = 0.45; ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(tx, ty); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.save(); glow(hue.glow, 14); ctx.strokeStyle = hue.light; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
      ctx.strokeStyle = "#fff"; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.8;   // núcleo blanco del filo
      ctx.beginPath(); ctx.moveTo(h.x + h.dx * 14, h.y + h.dy * 14); ctx.lineTo(tx, ty); ctx.stroke(); ctx.globalAlpha = 1;
      const fast = clamp(P.hs[k].spd / 1400, 0, 1);   // la punta brilla más cuanto más rápido se corta
      if (fast > 0.15) { ctx.save(); glow(hue.glow, 18); ctx.fillStyle = hue.light; ctx.globalAlpha = 0.4 + fast * 0.5; ctx.beginPath(); ctx.arc(tx, ty, 4 + fast * 6, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(h.x, h.y, 9, 0, Math.PI * 2); ctx.fill();   // empuñadura (color del jugador)
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
    }
  }

  function drawComboHud(p, P) {
    const { x, y } = comboPos(p.id), m = P.mult;
    const [lo, hi] = m === 1 ? [0, 2] : m === 2 ? [2, 6] : m === 4 ? [6, 14] : [14, 14];
    const frac = hi > lo ? clamp((P.combo - lo) / (hi - lo), 0, 1) : 1, pop = P.multPop > 0 ? 1 + P.multPop * 0.5 : 1;
    ctx.fillStyle = "rgba(10,14,32,0.7)"; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.color; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
    txt(`×${m}`, x, y + 8 * pop, 22 * pop, "#fff", "center", 900);
    txt(`COMBO ${P.combo}`, x, y - 44, 12, p.color, "center", 800);
    const ly = y + 54;   // leyenda: qué mano corta cada color
    for (let k = 0; k < 2; k++) {
      const lx = x + (k ? 22 : -22), s = 22 * (SPR_SIZE / (SPR_R * 2));
      ctx.drawImage(SPR[k].O, lx - s / 2, ly - 18 - s / 2, s, s);
      txt(k ? "DER" : "IZQ", lx, ly + 6, 10, HUES[k].light, "center", 800);
    }
  }

  // ---------------------------------------------------------------------------
  // Objeto del juego
  // ---------------------------------------------------------------------------
  const game = {
    name: "Cortes al Ritmo", emoji: "⚡", hands: "custom",
    desc: "Cristales de luz vuelan hacia ti al ritmo de la música: corta los ÁMBAR con la mano izquierda y los LIMA con la derecha, en el sentido de la flecha (● = cualquiera). Esquiva los muros inclinándote o agachándote. Combo ×2 ×4 ×8.",
    tip: "Izquierda = ÁMBAR · Derecha = LIMA · corta en el sentido de la flecha",
    testHint: "MODO PRUEBA · J1 ratón (clic = 2 manos) · J2 flechas (Espacio = 2 manos) · muros: mano al lado libre o abajo",
    reset() { S = freshState(); },
    update(dt, now, spawning) {
      for (const p of plist()) {
        const P = S.pl[p.id];
        P.wallNear = P.obs.some((o) => !o.res && Math.abs(o.t - S.songT) < 1.6);
        updateBody(p, P, dt);
      }
      if (spawning) {
        if (S.start < 0) S.start = now;
        else if (now - S.last > 0.25) S.start += now - S.last - dt;   // pausa o pestaña oculta: la canción no salta
        S.last = now;
        S.songT = now - S.start;
      }
      const songT = S.songT;
      updateBlades(dt, now, songT, spawning);
      updateFx(dt);
      if (!spawning) return;
      // Música: se programa un poco por delante en el reloj de WebAudio
      if (muted()) S.step = Math.max(S.step, Math.ceil(songT / S16));
      else while (S.step * S16 < songT + 0.12) { const at = S.step * S16 - songT; if (at > -0.03) playStep(S.step, Math.max(0, at)); S.step++; }
      // Coreografía: siempre al menos ~2,6 s por delante
      while (S.gen * BAR - 2.6 < songT && S.gen * BAR < CONFIG.ROUND_SECONDS - 1.2) { genPhrase(S.gen); S.gen += 2; }
      for (const p of plist()) {
        const P = S.pl[p.id], L = layout(p.id), kid = isKid(p.id), late = CR.LATE * (kid ? CR.KID_WIN : 1);
        for (const n of P.notes) {   // cristales que se pasaron sin cortar
          if (n.res) continue;
          if (songT - n.t <= late) break;
          missNote(p, P, n, L);
        }
        for (const o of P.obs) {     // muros
          if (o.res) continue;
          const d = songT - o.t;
          if (d < -0.22) break;
          if (P.body) { o.data = true; if (safeFrom(P.body, o.kind)) o.ok = true; }
          if (d <= 0.28) continue;
          o.res = true; P.walls++;
          const x = o.kind === "izq" ? (L.cx + L.zr) / 2 : o.kind === "der" ? (L.zl + L.cx) / 2 : L.hx;
          if (o.ok) {
            P.dodged++;
            if (state.mode === "playing") addScore(p, CR.WALL_PTS);
            popup(x, L.rows[0] - 20, `¡Esquivado! +${CR.WALL_PTS}`, "#c4b5fd", 19);
            synth(chordAt(o.t).notes[2] * 2, 0.2, "triangle", 0.08, 0);
          } else if (o.data) {   // sin datos del cuerpo (se perdió la detección) no se castiga
            breakCombo(P); P.flash = 0.35; state.shake = Math.max(state.shake || 0, 0.18);
            if (state.mode === "playing") addScore(p, -CR.WALL_PENALTY);
            popup(L.hx, L.rows[0] - 20, `¡Muro! −${CR.WALL_PENALTY}`, "#f87171", 21);
            if (sfx.wrong) sfx.wrong();
          }
        }
      }
    },
    draw() {
      const playing = state.mode === "playing", songT = S.start < 0 ? 0 : S.songT;
      const pulse = S.start < 0 ? 0 : Math.exp(-((songT % BEAT) / 0.11));
      ctx.fillStyle = "rgba(12,4,30,0.45)"; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(staticLayer(), 0, 0, W, H);
      for (const p of plist()) {
        const P = S.pl[p.id], L = layout(p.id);
        if (!state.lowFx) {   // el horizonte late con el compás (más fuerte con el combo)
          ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.1 + pulse * (0.25 + Math.min(0.2, P.combo * 0.01));
          const gr = 150 + pulse * 40; ctx.drawImage(GLOW, L.hx - gr, CR.VP_Y - gr, gr * 2, gr * 2); ctx.restore();
        }
        drawTrack(p, L, songT, pulse);
        if (P.flash > 0) {   // destello al fallar
          ctx.fillStyle = `rgba(248,113,113,${P.flash * 0.35})`;
          ctx.fillRect(L.zl - 12, 70, L.zr - L.zl + 24, H - 70);
        }
        if (playing) {
          for (let i = P.obs.length - 1; i >= 0; i--) {   // muros (de lejos a cerca)
            const o = P.obs[i];
            if (o.res || songT < o.t - o.ap) continue;
            drawWall(o, L, songT);
          }
          // aviso en el hueco: el cristal que está a punto de llegar
          for (const n of P.notes) {
            if (n.res) continue;
            const left = n.t - songT;
            if (left > 0.5) break;
            if (left < -0.05) continue;
            ctx.globalAlpha = 0.25 + 0.6 * (1 - left / 0.5); ctx.strokeStyle = HUES[n.h].glow; ctx.lineWidth = 2.5;
            hexPath(ctx, L.cols[n.c], L.rows[n.r], L.size * 0.56); ctx.stroke(); ctx.globalAlpha = 1;
          }
          const kid = isKid(p.id), late = CR.LATE * (kid ? CR.KID_WIN : 1);
          let last = -1;   // cristales: de lejos a cerca
          for (let i = 0; i < P.notes.length; i++) { if (P.notes[i].t - P.notes[i].ap <= songT) last = i; else break; }
          for (let i = last; i >= 0; i--) {
            const n = P.notes[i];
            if (n.res) continue;
            const d = songT - n.t;
            if (d > late) continue;
            const pos = notePos(n, L, songT), u = 1 - (n.t - songT) / n.ap;
            const s = L.size * pos.s * (SPR_SIZE / (SPR_R * 2));
            ctx.globalAlpha = clamp(u * 6, 0, 1) * (d > 0 ? 1 - (d / late) * 0.75 : 1);
            ctx.drawImage(n.spr, pos.x - s / 2, pos.y - s / 2, s, s);
          }
          ctx.globalAlpha = 1;
        }
      }
      for (const q of S.halves) {   // mitades cortadas
        const sz = q.sz;
        ctx.save(); ctx.globalAlpha = clamp(q.life / 0.4, 0, 1);
        ctx.translate(q.x, q.y); ctx.rotate(q.rot + q.ang);
        ctx.beginPath(); ctx.rect(-sz, q.side > 0 ? 0 : -sz, sz * 2, sz); ctx.clip();
        ctx.rotate(-q.ang); ctx.drawImage(q.spr, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
      ctx.lineCap = "round";
      for (const f of S.flashes) {   // destello de la línea de corte
        const k = f.life / 0.18, c = Math.cos(f.ang) * f.len * 0.5, s = Math.sin(f.ang) * f.len * 0.5;
        ctx.globalAlpha = k; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1 + 4 * k;
        ctx.beginPath(); ctx.moveTo(f.x - c, f.y - s); ctx.lineTo(f.x + c, f.y + s); ctx.stroke();
      }
      for (const r of S.rings) {   // onda de impacto (+ estrella en «Perfecto»)
        const k = 1 - r.life / r.max;
        ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = r.color; ctx.lineWidth = 3 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.6 + k * 1.3), 0, Math.PI * 2); ctx.stroke();
        if (r.star) sparkle(r.x, r.y, r.r * (0.9 + k * 0.6), "#fff", 1 - k);
      }
      ctx.globalAlpha = 1;
      for (const p of plist()) {
        const P = S.pl[p.id];
        if (playing) { const L = layout(p.id); for (const o of P.obs) if (!o.res) wallLabel(o, L, songT, P); }   // avisos de muro, encima de todo
        drawBlades(p, P); drawComboHud(p, P);
      }
      if (playing && songT < 3.6) {
        ctx.fillStyle = "rgba(14,6,34,0.7)"; rrect(W / 2 - 230, 178, 460, 64, 14); ctx.fill();
        txt(songT < 1.8 ? "⚡ ¡Prepárate!" : "¡Corta al ritmo!", W / 2, 206, 24, "#fff", "center", 900);
        txt("Mano IZQUIERDA = ÁMBAR · Mano DERECHA = LIMA", W / 2, 230, 14, "#ede9fe", "center", 700);
      }
    },
    stat: (p) => {
      const P = S.pl[p.id];
      return `${P.perfect} perfectos · combo máx. ${P.best} · ${P.misses} fallos` + (P.walls ? ` · muros ${P.dodged}/${P.walls}` : "");
    },
    // Sólo para el banco de pruebas (harness.html): estado interno y geometría
    _debug: () => ({ S, layout, BEAT, CR, notePos }),
  };
  return game;
}
