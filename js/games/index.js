// Registro de juegos (orden del menú + etiquetas). Para añadir un juego: un fichero en
// js/games/ que exporte el objeto del juego y una línea en GAME_LIST (ver README.md).
import { settings } from "../core/settings.js";
import { PlaneGame } from "./avion.js";
import { BowlGame } from "./bolos.js";
import { BoxGame } from "./boxeo.js";
import { BubbleGame } from "./burbujas.js";
import { BasketGame } from "./canasta.js";
import { RaceGame } from "./carrera.js";
import { CastleGame } from "./castillo.js";
import { RopeGame } from "./comba.js";
import { DartGame } from "./dardos.js";
import { TargetGame } from "./dianas.js";
import { ClimbGame } from "./escalada.js";
import { SkiGame } from "./esqui.js";
import { FlamingoGame } from "./flamenco.js";
import { FruitGame } from "./frutas.js";
import { GalagaGame } from "./galaga.js";
import { ClawGame } from "./garra.js";
import { BalloonGame } from "./globos.js";
import { GolfGame } from "./minigolf.js";
import { SwimGame } from "./natacion.js";
import { BallGame } from "./pelotas.js";
import { PenaltyGame } from "./penaltis.js";
import { FishGame } from "./pesca.js";
import { PaintGame } from "./pintar.js";
import { PongGame } from "./pong.js";
import { PoseGame } from "./pose.js";
import { RhythmGame } from "./ritmo.js";
import { JumpGame } from "./salta.js";
import { SimonGame } from "./simon.js";
import { ShootGame } from "./tiro.js";
import { MoleGame } from "./topos.js";
import { CortesGame } from "./cortes.js";
import { TowerGame } from "./torre.js";
import { SushiGame } from "./sushi.js";
import { FireGame } from "./bombero.js";
import { IceGame } from "./helados.js";

// =============================================================================
// REGISTRO DE JUEGOS
// =============================================================================
// Categorías del menú principal (sólo para filtrar y etiquetar; no cambian la lógica de los juegos)
export const TAGS = { accion: "Acción", peques: "Peques", cuerpo: "Cuerpo", turnos: "Por turnos", coop: "Cooperativo", musica: "Música" };
// Una línea por juego: [clave, objeto del juego, etiquetas]. El orden es el del menú y del selector
// «Juego» (las teclas 1–9 eligen los nueve primeros). La clave se guarda en los ajustes y récords.
const GAME_LIST = [
  ["ritmo"   , RhythmGame   , ["musica", "cuerpo"]],
  ["pelotas" , BallGame     , ["accion"]],
  ["frutas"  , FruitGame    , ["accion"]],
  ["globos"  , BalloonGame  , ["accion"]],
  ["burbujas", BubbleGame   , ["peques"]],
  ["castillo", CastleGame   , ["coop", "accion"]],
  ["carrera" , RaceGame     , ["cuerpo"]],
  ["bolos"   , BowlGame     , ["turnos"]],
  ["canasta" , BasketGame   , ["turnos"]],
  ["penaltis", PenaltyGame  , ["turnos"]],
  ["dardos"  , DartGame     , ["turnos"]],
  ["minigolf", GolfGame     , ["turnos"]],
  ["pong"    , PongGame     , ["accion"]],
  ["dianas"  , TargetGame   , ["accion"]],
  ["pose"    , PoseGame     , ["cuerpo"]],
  ["salta"   , JumpGame     , ["cuerpo"]],
  ["flamenco", FlamingoGame , ["cuerpo"]],
  ["avion"   , PlaneGame    , ["peques", "cuerpo"]],
  ["pintar"  , PaintGame    , ["peques", "coop"]],
  ["simon"   , SimonGame    , ["cuerpo"]],
  ["pesca"   , FishGame     , ["peques"]],
  ["garra"   , ClawGame     , ["peques"]],
  ["tiro"    , ShootGame    , ["accion"]],
  ["topos"   , MoleGame     , ["accion"]],
  ["boxeo"   , BoxGame      , ["accion", "cuerpo"]],
  ["escalada", ClimbGame    , ["cuerpo"]],
  ["esqui"   , SkiGame      , ["cuerpo"]],
  ["comba"   , RopeGame     , ["cuerpo", "coop"]],
  ["natacion", SwimGame     , ["cuerpo"]],
  ["galaga"  , GalagaGame   , ["accion"]],
  ["cortes"  , CortesGame   , ["musica", "cuerpo"]],
  ["torre"   , TowerGame    , ["turnos", "cuerpo"]],
  ["sushi"   , SushiGame    , ["accion"]],
  ["bombero" , FireGame     , ["accion", "coop"]],
  ["helados" , IceGame      , ["accion", "peques"]],
];
export const GAMES = Object.fromEntries(GAME_LIST.map(([key, g]) => [key, g]));
export const GAME_TAGS = Object.fromEntries(GAME_LIST.map(([key, , tags]) => [key, tags]));
export const game = () => GAMES[settings.game];
export function initGames() {
  for (const g of Object.values(GAMES)) g.reset();   // estado inicial válido para dibujar desde el primer frame
  if (!GAMES[settings.game]) settings.game = "pelotas";
}
