// Configuración: URLs de MediaPipe, constantes de juego (CONFIG) e índices de landmarks.

// =============================================================================
// 1. CONFIGURACIÓN
// =============================================================================
export const TASKS_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
export const WASM_URL  = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
export const HAND_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
export const MODEL_URLS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
};

export const CONFIG = {
  W: 960, H: 540,            // resolución lógica del juego (16:9)
  // Se pide 1280x720 porque muchas webcams (incluidas las de Mac) RECORTAN el sensor en
  // resoluciones bajas. El frame se reduce a INFER_W antes de la IA: campo amplio, IA ligera.
  CAM_W: 1280, CAM_H: 720,
  INFER_W: 640,
  INFER_FPS: 30,             // tope de inferencias por segundo
  ROUND_SECONDS: 90,         // duración de una ronda
  SUBSTEPS: 2,               // sub-pasos de física por frame (evita "atravesar" objetos)

  // --- Dedos (Hand Landmarker) ---
  HAND_MATCH: 0.9,           // radio de emparejamiento mano↔muñeca del pose, en anchuras de hombros
  PINCH_ON: 0.32, PINCH_OFF: 0.5,     // distancia pulgar–índice / tamaño de la palma
  FIST_ON: 1.35, FIST_OFF: 1.55,      // distancia media puntas–muñeca / tamaño de la palma
  FINGERS_GRACE: 0.35,        // s que se conserva el estado de los dedos sin nueva detección
  FINGERS_LEAD: 0.12,        // s que la palma (modelo de manos) manda sobre la muñeca del pose; luego vuelve el pose
  GRAB_WINDOW: 0.8,          // s tras cerrar la mano en los que "coger" sigue activo

  // --- Identidad de jugadores ---
  SIDE_BAND: 70,             // franja (px) a cada lado de la línea central donde se conserva la identidad previa
  DUP_DIST: 70,              // dos poses más cerca que esto = la misma persona detectada dos veces

  // --- Manos ---
  HAND_RADIUS: 34,           // radio de colisión de cada mano (px lógicos)
  FOREARM_EXTEND: 0.2,       // prolonga el antebrazo (codo→muñeca) para situar la palma
  SMOOTH_RATE: 22,           // velocidad base del lerp de manos (más alto = menos retraso)
  // Predicción: adelanta la mano según su velocidad para compensar el retardo de cámara + IA
  PREDICT_LEAD: 0.05,       // s que se adelanta además del tiempo desde la última detección
  PREDICT_LEAD_MAX: 0.12,    // tope del adelanto (s)
  PREDICT_MAX: 35,           // tope del adelanto (px)
  PREDICT_MIN_V: 150,          // px/s por debajo de los cuales no se predice (evita temblor en reposo)
  VEL_GAIN: 0.7,            // respuesta de la velocidad estimada (0–1)
  EURO_DCUTOFF: 2,           // Hz del filtro de velocidad One Euro (más alto = arranca antes)
  VIS_MIN: 0.2,              // visibilidad mínima de la muñeca
  HAND_GRACE: 0.4,             // s que una mano sigue "viva" sin detección (evita parpadeos)
  PLAYER_TIMEOUT: 0.7,       // s sin detectar a un jugador antes de darlo por perdido
  REACH_REF: 170,            // Alcance Auto: anchura de hombros "de referencia" en px
  MAX_GAIN: 2.2,             // Alcance Auto: amplificación máxima de los brazos
  // Filtro One Euro por nivel: [minCutoff Hz, beta]. Con ruido simulado de ±6 px:
  // bajo ≈ ÷2.4 temblor · medio ≈ ÷3.3 · alto ≈ ÷4.5 (a costa de algo más de retardo)
  SMOOTH_PRESETS: { bajo: [1.0, 0.02], medio: [0.7, 0.012], alto: [0.3, 0.005] },

  // --- Pelotas Locas ---
  RESTITUTION: 0.82, HAND_TRANSFER: 0.35, MIN_POP: 320, MAX_BALL_SPEED: 1700,
  GRAB_MARGIN: 55, THROW_SPEED: 1000, HOLD_MAX: 2.5, STRONG_THROW: 900,

  // --- Modo peque (por jugador) ---
  KID_HAND: 1.4,             // manos un 40% más grandes
  KID_SLOW: 0.6,             // los objetos van al 60% de velocidad en la mitad del peque
  KID_SLICE: 0.6,            // basta un corte más lento
  KID_RUN: 1.35,             // cada paso cuenta más en la carrera
  KID_HINT_RATIO: 0.75,      // hombros < 75% de los del otro jugador → se sugiere modo peque

  // --- Corta Frutas ---
  BLADE_LEN: 125,            // longitud de la espada (px)
  SLICE_SPEED: 380,          // velocidad mínima de la espada para cortar (px/s)
  FRUIT_G: 820,              // gravedad de las mitades cortadas
  FRUIT_FALL_G: 380,         // gravedad de la fruta que cae (suave, para que dé tiempo a cortar)
  BOMB_PENALTY: 5,

  // --- Defended el castillo ---
  CASTLE_HP: 100, HEART_HP: 15,

  // --- Carrera en el sitio ---
  RACE_GOAL: 40,             // metros por carrera
  RUN_IMPULSE: 0.9,          // m/s que suma cada paso
  RUN_DECAY: 1.1,            // frenado por segundo
  RUN_VMAX: 9,
  KNEE_UP: 0.22, KNEE_DOWN: 0.1,   // elevación de rodilla (relativa al torso) para contar un paso

  // --- Bolos por turnos ---
  BOWL_FRAMES: 5,            // marcos por jugador (el último permite bola extra con strike/spare)
  BOWL_THROW_V: 600,         // velocidad de la mano hacia arriba (px/s) que lanza la bola
  BOWL_ABSENT: 6,            // s esperando a un jugador no detectado antes de saltar su turno

  // --- Revienta Globos ---
  BALLOON_OWN: 2, BALLOON_GOLD: 5, BALLOON_WRONG: 1,
};
export const { W, H } = CONFIG;
export const RS = Math.min(window.devicePixelRatio || 1, 1.5);   // escala de render (nitidez en Retina sin coste excesivo)

// Índices de landmarks de MediaPipe Pose (33 puntos)
export const LM = { NOSE: 0, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16, L_HIP: 23, R_HIP: 24 };
export const SKELETON = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
export const ARM_L = [13, 15, 17, 19, 21], ARM_R = [14, 16, 18, 20, 22];   // puntos que amplía el "Alcance"
