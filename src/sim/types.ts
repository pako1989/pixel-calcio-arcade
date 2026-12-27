/**
 * Tipi condivisi da simulazione, modalità di gioco e (in futuro) manageriale.
 * La simulazione non dipende da Phaser: può girare anche "senza grafica"
 * (test, partite simulate della carriera o del manageriale).
 */

import type { Ricordi } from './memoria';
import type { DotiPortiere } from './portiere';

export type Role = 'GK' | 'DEF' | 'MID' | 'FWD';

/** Statistiche di un giocatore, da 0.5 (scarso) a 1.2 (campione). */
export interface PlayerStats {
  speed: number;
  shot: number;
  pass: number;
  tackle: number;
  control: number;
  keeping: number;
}

export interface PlayerDef {
  name: string;
  number: number;
  role: Role;
  stats: PlayerStats;
  /** Abilità sbloccate con la crescita (es. 'giro', 'motore'). */
  skills?: string[];
  /** Specialità del portiere guidato dal giocatore (0..4 ciascuna). */
  portiere?: DotiPortiere;
  /** Livello delle supermosse sbloccate (1..3): più alto, più mosse. Altrimenti dipende dalle stelle della squadra. */
  specialTier?: 1 | 2 | 3;
  /** Aspetto: indici nelle palette di pelle e capelli, stile capelli. */
  look: PlayerLook;
}

/**
 * Aspetto del calciatore. `skin` e `hair` sono indici nelle palette; i campi
 * facoltativi arrivano dal file PERSONALIZZA (colori liberi 0xRRGGBB).
 */
export interface PlayerLook {
  skin: number;
  hair: number;
  hairStyle: number;
  /** Colore della pelle esatto (vince sull'indice). */
  skinRgb?: number;
  /** Colore dei capelli esatto (vince sull'indice). */
  hairRgb?: number;
  /** 0 niente, 1 pizzetto, 2 barba. */
  beard?: number;
  /** Colore delle scarpe. */
  boots?: number;
}

export interface TeamDef {
  id: string;
  name: string;
  short: string;
  /** Colori in esadecimale (0xRRGGBB). */
  colors: { shirt: number; shirt2: number; shorts: number; socks: number; gk: number };
  /** Disegno della maglia. */
  pattern: 'plain' | 'stripes' | 'hoops' | 'half' | 'sash';
  players: PlayerDef[];
  /** Chi si aggiunge ai cinque nell'11 contro 11 (di solito 3 difensori, 2 centrocampisti, 1 attaccante). Se manca, o non basta, gli altri nascono dalla forza della squadra. */
  extra?: PlayerDef[];
  /** Solo squadre da 11: per ogni giocatore l'indice che aveva nella rosa da 5 (-1 = nato per l'11 contro 11). Serve a crescita ed esperienza. */
  core?: number[];
  /** Forza complessiva 1–5 (stelle). */
  stars: number;
  /** Cognomi da usare per i giocatori generati (nazionali: cognomi del paese). */
  namePool?: string[];
}

export type Difficulty = 'facile' | 'normale' | 'difficile';

/** Moduli del 5 contro 5 e dell'11 contro 11 (Partita grande). */
export type FormationId = '1-2-1' | '1-1-2' | '2-1-1' | '4-4-2' | '4-3-3' | '3-5-2';

export const FORMATIONS_5: FormationId[] = ['1-2-1', '1-1-2', '2-1-1'];
export const FORMATIONS_11: FormationId[] = ['4-4-2', '4-3-3', '3-5-2'];

export type PitchId =
  | 'stadio'
  | 'spiaggia'
  | 'neve'
  | 'tetto'
  | 'quartiere'
  | 'piazza'
  | 'montagna'
  | 'molo'
  | 'flipper'
  | 'fango'
  | 'vulcano'
  | 'palazzetto'
  | 'luna'
  | 'deserto'
  | 'bolgia'
  // campetti del Calcio di Strada
  | 'cortile'
  | 'parcheggio'
  | 'mercato'
  | 'sottopasso'
  | 'oratorio'
  | 'lungomare'
  | 'mezzanotte';

/** Ostacolo rotondo in campo (fontana, statua): la palla rimbalza, i giocatori ci girano intorno. */
export interface Obstacle {
  kind: 'fontana' | 'statua';
  x: number;
  y: number;
  r: number;
  /** Altezza: la palla più alta ci passa sopra. */
  h: number;
}

/**
 * Muro o oggetto rettangolare in campo (muretto, auto, bancarella, pilastro):
 * la palla ci rimbalza contro come sulle sponde, i giocatori ci girano intorno.
 * x, y = angolo in alto a sinistra; h = altezza (la palla più alta ci passa sopra).
 */
export interface Block {
  kind: 'muretto' | 'auto' | 'cassonetto' | 'bancarella' | 'pilastro' | 'panchina' | 'canestro';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Altezza: la palla sopra questa quota ci passa sopra. */
  z: number;
  /** Colore principale (auto, bancarelle). */
  color?: number;
}

/** Respingente elastico stile flipper: rilancia la palla ad alta velocità. */
export interface Bumper {
  x: number;
  y: number;
  r: number;
  boost: number;
}

/** Pozzanghera di fango ellittica: rallenta corsa e pallone rasoterra. */
export interface MudZone {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** Geyser vulcanico periodico: erutta lanciando in aria la palla. */
export interface Geyser {
  x: number;
  y: number;
  r: number;
  period: number;
  phase: number;
}

/** Meteo della partita: cambia la fisica (pioggia, neve, vento) o la visuale (nebbia). */
export type Weather = 'sereno' | 'pioggia' | 'nebbia' | 'neve' | 'vento' | 'temporale';

export interface PitchDef {
  id: PitchId;
  name: string;
  rule: string;
  width: number;
  height: number;
  goalWidth: number;
  /** Modificatori fisici. */
  ballFriction: number;
  ballBounce: number;
  wallBounce: number;
  playerSpeed: number;
  /** 1 = aderenza normale, valori bassi = si scivola. */
  playerGrip: number;
  wind: boolean;
  /** Forza del vento (1 = normale; il temporale soffia più forte). */
  windPower?: number;
  /** Ostacoli in campo. */
  obstacles?: Obstacle[];
  /** Muri, auto, bancarelle e pilastri rettangolari in campo (campetti di strada). */
  blocks?: Block[];
  /** Respingenti da flipper in campo. */
  bumpers?: Bumper[];
  /** Zone di fango pesante. */
  mud?: MudZone[];
  /** Geyser periodici. */
  geysers?: Geyser[];
  /** Pendenza: accelerazione della palla a terra (px/s²) verso il basso del campo. */
  slope?: number;
  /** Onde che ogni tanto spazzano il campo e spingono la palla. */
  waves?: boolean;
  /** Campo a gabbia: la palla non esce mai, rimbalza sulle sponde anche con le regole realistiche. */
  cage?: boolean;
  /** Gravità del pallone (1 = normale; sulla Luna molto meno: i palloni alti volano lontano). */
  gravity?: number;
  /** Bolgia: il pubblico spinge chi è in svantaggio (più veloce, barra SUPER più rapida). */
  crowdPush?: boolean;
}

export interface MatchConfig {
  home: TeamDef;
  away: TeamDef;
  pitch: PitchDef;
  difficulty: Difficulty;
  durationSec: number;
  powerUps: boolean;
  /** Pareggio a fine tempo: si continua fino al prossimo gol. */
  goldenGoal: boolean;
  /** Pareggio a fine tempo: supplementari (un terzo della durata), poi eventuali rigori. */
  extraTime?: boolean;
  /** Fallo da dietro in area sul portatore di palla = calcio di rigore (anche con i falli spenti). */
  penaltyKicks?: boolean;
  seed?: number;
  /** Squadra controllata dal giocatore umano (0 = casa, null = CPU contro CPU). */
  humanTeam: 0 | 1 | null;
  /** Due giocatori sullo stesso telefono: il secondo guida la squadra ospite (humanTeam deve essere 0). */
  twoPlayer?: boolean;
  /**
   * Controllo di un solo giocatore (indice nella squadra, es. 4 = attaccante):
   * niente cambi, i compagni sono della CPU e PASSA senza palla chiede il pallone.
   */
  lockHuman?: number;
  /** Intervallo a metà partita con cambi, modulo e tattica (e fatica che cala la velocità). */
  halftime?: boolean;
  /** Falli, cartellini e infortuni. */
  fouls?: boolean;
  /**
   * Stanchezza per tutta la partita (anche senza intervallo): chi corre tanto rallenta,
   * stanco e in scatto rischia lo stiramento, e i cambi si fanno anche dalla pausa.
   */
  fatigue?: boolean;
  /**
   * Regole realistiche: la palla esce dal campo (rimesse laterali, calci d'angolo, rinvii dal fondo,
   * tranne sui campi a gabbia), spallate, falli più vari con cartellini e punizioni battute a piacere.
   * Spente = gioco arcade com'era (sponde ovunque).
   */
  realRules?: boolean;
  /** Meteo (predefinito: sereno). */
  weather?: Weather;
  /** Partita in notturna con i riflettori. */
  night?: boolean;
  /** Modificatori arcade di regola per Sopravvivenza e Missioni speciali. */
  mods?: MatchMods;
  /** Supermosse dei giocatori (predefinito: attive; false = spente). */
  specials?: boolean;
  /** Modulo tattico delle squadre (predefinito: 1-2-1). */
  formation?: FormationId;
  awayFormation?: FormationId;
  /** Avversari che imparano: la CPU riconosce le giocate ripetute dell'umano e prende contromisure. */
  impara?: boolean;
  /** Cosa ricorda la squadra avversaria dalle partite passate. */
  ricordi?: Ricordi;
  /** Atteggiamento della squadra umana (predefinito: equilibrio). Si cambia anche dal menu di pausa. */
  tactic?: Tactic;
}

/** Atteggiamento tattico: squadra bassa, equilibrata o tutta all'attacco con pressing alto. */
export type Tactic = 'difesa' | 'equilibrio' | 'attacco';

/** Modificatori arcade applicati dalla simulazione della partita. */
export interface MatchMods {
  /** Moltiplicatore velocità di tutti i giocatori (es. 1.2 = ritmo folle). */
  speedMult?: number;
  /** Moltiplicatore carica della barra SUPER (es. 2 = doppia carica). */
  superMult?: number;
  /** Moltiplicatore consumo fiato (0 = scatto infinito). */
  staminaMult?: number;
  /** Ogni tiro parte infuocato. */
  alwaysFire?: boolean;
  /** I power-up compaiono con frequenza doppia. */
  fastPowerUps?: boolean;
  /** Moltiplicatore carica dell'energia delle supermosse (es. 2 = si ricaricano al doppio). */
  specialMult?: number;
  /** Energia supermosse con cui parte la squadra umana (0..1). */
  startEnergy?: number;
  /** Secondi iniziali di Muro davanti alla porta della squadra umana. */
  startWall?: number;
  /** Secondi iniziali di Turbo per la squadra umana. */
  startTurbo?: number;
  /** Pallone gigante per tutta la partita (tiri potenti e rimbalzi alti). */
  giantBall?: boolean;
  /** Chi segna per primo vince: dopo il primo gol la partita finisce. */
  suddenDeath?: boolean;
  /** Punti in più per i gol speciali: da lontano, al volo (e rovesciata), col super tiro o una supermossa. */
  goalBonus?: { long?: number; volley?: number; special?: number; banked?: number };
  /**
   * Calcio di strada: niente portiere fisso. Chi sta dietro è un giocatore di movimento
   * (niente mani, niente uscite): le porte di solito sono più piccole.
   */
  noKeeper?: boolean;
  /**
   * Calcio di strada: il gol vale solo se l'ultimo tocco di chi segna è avvenuto entro
   * questa frazione della lunghezza del campo dalla porta (es. 0.5 = dalla metà campo avversaria).
   * Altrimenti GOL ANNULLATO e palla agli altri.
   */
  shotLine?: number;
  /** Calcio di strada: vince chi arriva per primo a N gol ("chi perde esce"). */
  firstTo?: number;
  /** Calcio di strada: niente scivolate (sull'asfalto ci si fa male). */
  noSlide?: boolean;
  /** Negli ultimi N secondi ogni gol vale un punto in più. */
  finalDouble?: number;
}

export interface MatchStats {
  shots: [number, number];
  passes: [number, number];
  tackles: [number, number];
  possession: [number, number];
  /** Regole realistiche: falli commessi e calci d'angolo ottenuti. */
  fouls?: [number, number];
  corners?: [number, number];
}

export interface MatchResult {
  score: [number, number];
  stats: MatchStats;
  goldenGoal: boolean;
  /** Si sono giocati i supplementari. */
  extraTime?: boolean;
  /** Esito dei calci di rigore, se ci sono stati. */
  penalties?: [number, number];
  scorers: { team: 0 | 1; name: string; time: number }[];
}
