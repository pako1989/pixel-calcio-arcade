import { Ball, Player, type PowerUp, type PowerUpKind, type SimEvent } from './entities';
import { clamp, dist, distToSegment, len, norm, Rng, turnTowards, type Vec } from './math';
import type { Block, Difficulty, FormationId, MatchConfig, MatchResult, MatchStats, PitchDef, Tactic } from './types';
import { aiThink, aiGoalkeeper, chooseHumanPassTarget, decideAiActions } from './ai';
import { applyWeather } from '../data/weather';
import { tryStoneHand, updateSpecials, useSpecial, specialsOf, SPECIALS } from './specials';
import { makeBench, type Reserve } from './bench';
import { corsiaDi, Memoria, type Azione, type Giocata } from './memoria';
import { lancio, minaccia, nuoviNumeri, portiereUmano, TENUTA_MAX, type NumeriPortiere } from './portiere';
import { startRestart, updateRestart, type Restart } from './restarts';
import { duelRatio, physOf, paceOf, passAimErr, passPowerMul, shotAimErr, shotPowerMul } from './abilita';

export const GOAL_DEPTH = 22;
export const CROSSBAR = 28;
export const BALL_R = 3;
export const PLAYER_R = 6;
const GRAVITY = 520;
const CHARGE_TIME = 0.75;
/** Dopo quanto tenendo PASSA il passaggio diventa filtrante, e poi pallonetto. */
export const PASS_THROUGH_T = 0.28;
export const PASS_LOB_T = 0.8;
/** Passaggi riusciti di fila per caricare il tiro a catena. */
export const CHAIN_SHOT_AT = 4;
/** Sotto questo fiato (fitness) chi scatta rischia lo stiramento, se la stanchezza è attiva. */
export const STRAIN_AT = 0.62;

export interface HumanInput {
  mx: number;
  my: number;
  shoot: boolean;
  pass: boolean;
  sprint: boolean;
  /** Tasto SUPER: scatena la supermossa del giocatore controllato. */
  special?: boolean;
}

export const NO_INPUT: HumanInput = { mx: 0, my: 0, shoot: false, pass: false, sprint: false };

/** Comandi di un giocatore umano: chi controlla e cosa sta caricando. Serve al secondo giocatore. */
export interface HumanCtl {
  humanTeam: 0 | 1;
  humanIdx: number;
  charge: number;
  charging: boolean;
  passHold: number;
  passCharging: boolean;
  prevShoot: boolean;
  prevPass: boolean;
  prevSpecial: boolean;
  switchCd: number;
  callT: number;
}

const CTL_KEYS = ['humanTeam', 'humanIdx', 'charge', 'charging', 'passHold', 'passCharging', 'prevShoot', 'prevPass', 'prevSpecial', 'switchCd', 'callT'] as const;

export interface DiffParams {
  speed: number;
  think: number;
  tackle: number;
  shotErr: number;
  keeper: number;
  steal: number;
  decision: number;
}

export const DIFFICULTY: Record<Difficulty, DiffParams> = {
  facile: { speed: 0.85, think: 0.34, tackle: 0.7, shotErr: 0.17, keeper: 0.78, steal: 0.5, decision: 0.5 },
  normale: { speed: 0.94, think: 0.23, tackle: 1.3, shotErr: 0.11, keeper: 0.93, steal: 0.85, decision: 0.72 },
  difficile: { speed: 1.01, think: 0.16, tackle: 2.0, shotErr: 0.07, keeper: 1.05, steal: 1.2, decision: 0.9 },
};

export type Phase = 'kickoff' | 'play' | 'goal' | 'golden' | 'end' | 'freekick' | 'halftime' | 'extra' | 'penalty' | 'restart' | 'nogoal';

/** Distanza del dischetto dalla linea di porta. */
export const PENALTY_SPOT = 62;

/** Esito di un calcio di rigore in partita. */
export type PenaltyOutcome = 'gol' | 'parato' | 'fuori' | 'palo';

/** Calcio di rigore in corso: chi tira, chi para, chi lo decide. */
export interface PenaltyKick {
  taker: Player;
  keeper: Player;
  /** Squadra che tira. */
  team: 0 | 1;
  /** true = lo gioca il giocatore umano con la mini-sfida; false = si risolve da solo. */
  interactive: boolean;
  /** La mini-sfida è aperta sullo schermo (la imposta la scena). */
  open?: boolean;
}

/** Cambi disponibili per squadra nell'intervallo. */
export const MAX_SUBS = 3;

/** Punizione dal limite: chi tira, dove mira, quanto effetto. */
export interface FreeKick {
  taker: Player;
  aim: number;
  curl: number;
  /** Direzione della mira quando si è iniziato a caricare (per l'effetto). */
  aim0: number | null;
  wall: Player[];
}

/** Distanza massima dalla porta per una punizione da calciare in porta. */
export const FREEKICK_RANGE = 300;

/** Posizioni di calcio d'inizio (propria metà) dell'11 contro 11: portiere, 4 difensori, 4 centrocampisti, 2 attaccanti. */
const KO11: [number, number][] = [
  [0.03, 0.5],
  [0.17, 0.14], [0.15, 0.38], [0.15, 0.62], [0.17, 0.86],
  [0.32, 0.12], [0.3, 0.38], [0.3, 0.62], [0.32, 0.88],
  [0.4, 0.3], [0.46, 0.5],
];

export class MatchSim {
  readonly pitch: PitchDef;
  readonly W: number;
  readonly H: number;
  readonly goalTop: number;
  readonly goalBottom: number;
  readonly rng: Rng;
  readonly players: Player[] = [];
  readonly teams: [Player[], Player[]] = [[], []];
  readonly ball = new Ball();
  score: [number, number] = [0, 0];
  timeLeft: number;
  elapsed = 0;
  phase: Phase = 'kickoff';
  phaseT = 0;
  kickoffTeam: 0 | 1 = 0;
  goldenGoal = false;
  /** Supplementari in corso o giocati. */
  extraTime = false;
  /** Calcio di rigore in attesa di esito (fase 'penalty'). */
  penalty: PenaltyKick | null = null;
  /** Rimessa, calcio d'angolo, rinvio o punizione in corso (fase 'restart', solo regole realistiche). */
  restart: Restart | null = null;
  /** Intervallo già fatto (o non previsto). */
  halfDone = false;
  /** Panchina di ogni squadra (3 riserve) e cambi ancora disponibili. */
  bench: [Reserve[], Reserve[]];
  subsLeft: [number, number] = [MAX_SUBS, MAX_SUBS];
  private initialKick: 0 | 1 = 0;
  /** Prossimo controllo dei cambi per infortunio della CPU. */
  private injSubT = 1.5;
  events: SimEvent[] = [];
  /** Indice (in teams[humanTeam]) del giocatore controllato. */
  humanIdx = 4;
  /** Giocatori per squadra (5 o 11) e fattore di scala del campo rispetto a quello standard. */
  readonly teamSize: number;
  readonly S: number;
  humanTeam: 0 | 1 | null;
  /** Stato dei comandi del secondo giocatore (due sullo stesso telefono), o null. */
  second: HumanCtl | null = null;
  private input2: HumanInput = NO_INPUT;
  charge = 0;
  charging = false;
  /** Secondi per cui il giocatore tiene premuto PASSA con la palla (0 = non sta caricando). */
  passHold = 0;
  passCharging = false;
  /** Passaggi riusciti di fila per squadra: dalla 4a in poi il tiro è "a catena". */
  chain: [number, number] = [0, 0];
  /** Atteggiamento tattico di ogni squadra. */
  tactic: [Tactic, Tactic] = ['equilibrio', 'equilibrio'];
  private tacticT = 4;
  private prevShoot = false;
  private prevPass = false;
  private prevSpecial = false;
  /** Supermosse usate per squadra (per missioni e statistiche). */
  specialsUsed: [number, number] = [0, 0];
  private switchCd = 0;
  /** Secondi in cui la richiesta di palla del giocatore resta valida. */
  callT = 0;
  superBar: [number, number] = [0, 0];
  fireShot: [boolean, boolean] = [false, false];
  turbo: [number, number] = [0, 0];
  wall: [number, number] = [0, 0];
  /** Ghiaccio attivo: la squadra avversaria viene rallentata. */
  ice: [number, number] = [0, 0];
  /** Calamita attiva: attira la palla libera verso i propri giocatori. */
  magnet: [number, number] = [0, 0];
  /** Pallone gigante attivo: tiri e rimbalzi potenziati. */
  giant: [number, number] = [0, 0];
  powerUps: PowerUp[] = [];
  private powerUpT = 12;
  private nextPowerUpId = 1;
  wind: Vec = { x: 0, y: 0 };
  private windT = 0;
  /** Onda in corso (0 = calma, 1 = massima) e suo verso: 1 dall'alto, -1 dal basso. */
  wave = 0;
  waveDir: 1 | -1 = 1;
  private waveT = 9;
  /** Stato precedente eruzione di ogni geyser per emettere l'evento una sola volta. */
  private geyserActive: boolean[] = [];
  stats: MatchStats = { shots: [0, 0], passes: [0, 0], tackles: [0, 0], possession: [0, 0] };
  /** Barra dello spettacolo (0..1) e punti stile totali per squadra. */
  style: [number, number] = [0, 0];
  stylePoints: [number, number] = [0, 0];
  private tunnelCand: { team: 0 | 1; opp: number; by: Player } | null = null;
  scorers: MatchResult['scorers'] = [];
  /** Portiere umano: numeri della partita, ordine "STRETTI!" attivo e lancio lungo in volo (secondi). */
  numeriPortiere: NumeriPortiere = nuoviNumeri();
  ordineT = 0;
  ordineCd = 0;
  lancioInVolo = 0;
  /** L'ultimo a toccare palla, portiere umano escluso (per le uscite fuori area). */
  private toccoPrima: Player | null = null;
  /** Avversari che imparano: cosa ha capito la CPU del gioco dell'umano (null = spento). */
  memoria: Memoria | null = null;
  /** Azione d'attacco dell'umano in corso: da dove è entrata, com'è arrivata, da quanto uno tiene palla. */
  private azione: { corsia: Giocata | null; filtrante: number; tieni: number; chi: Player | null } = { corsia: null, filtrante: -99, tieni: 0, chi: null };
  private tiroVisto: Azione | null = null;
  readonly diff: [DiffParams, DiffParams];

  constructor(readonly cfg: MatchConfig) {
    this.pitch = applyWeather(cfg.pitch, cfg.weather);
    this.W = cfg.pitch.width;
    this.H = cfg.pitch.height;
    this.goalTop = this.H / 2 - cfg.pitch.goalWidth / 2;
    this.goalBottom = this.H / 2 + cfg.pitch.goalWidth / 2;
    this.rng = new Rng(cfg.seed ?? Date.now());
    this.timeLeft = cfg.durationSec;
    this.humanTeam = cfg.humanTeam;
    const cpu = DIFFICULTY[cfg.difficulty];
    const mate = DIFFICULTY.normale;
    this.diff = [
      cfg.humanTeam === 0 ? mate : cpu,
      cfg.humanTeam === 1 || cfg.twoPlayer ? mate : cpu,
    ];
    let id = 0;
    [cfg.home, cfg.away].forEach((t, ti) => {
      t.players.forEach((pd, i) => {
        const p = new Player(id++, ti as 0 | 1, i, pd);
        this.players.push(p);
        this.teams[ti].push(p);
      });
    });
    this.teamSize = cfg.home.players.length;
    // calcio di strada: niente portiere fisso, chi sta dietro gioca come gli altri
    if (cfg.mods?.noKeeper) for (const p of this.players) if (p.def.role === 'GK') p.def = { ...p.def, role: 'DEF' };
    this.S = cfg.pitch.width / 840;
    this.humanIdx = this.teamSize - 1;
    if (cfg.twoPlayer && cfg.humanTeam === 0) {
      this.second = { humanTeam: 1, humanIdx: this.teamSize - 1, charge: 0, charging: false, passHold: 0, passCharging: false, prevShoot: false, prevPass: false, prevSpecial: false, switchCd: 0, callT: 0 };
    }
    this.kickoffTeam = this.rng.chance(0.5) ? 0 : 1;
    this.initialKick = this.kickoffTeam;
    const bseed = (cfg.seed ?? 1) * 31 + 7;
    this.bench = [makeBench(cfg.home, bseed), makeBench(cfg.away, bseed + 1)];
    this.halfDone = !cfg.halftime;
    if (cfg.tactic && cfg.humanTeam !== null) this.tactic[cfg.humanTeam] = cfg.tactic;
    if (cfg.mods?.startWall) this.wall[0] = cfg.mods.startWall;
    if (cfg.mods?.startTurbo) this.turbo[0] = cfg.mods.startTurbo;
    if (cfg.mods?.alwaysFire) this.fireShot = [true, true];
    if (cfg.mods?.fastPowerUps) this.powerUpT = 5;
    if (cfg.humanTeam !== null && cfg.mods?.startEnergy) {
      for (const p of this.teams[cfg.humanTeam]) if (!p.isGK) p.energy = cfg.mods.startEnergy;
    }
    if (cfg.realRules) {
      this.stats.fouls = [0, 0];
      this.stats.corners = [0, 0];
    }
    if (cfg.impara && cfg.humanTeam !== null && !cfg.twoPlayer) this.memoria = new Memoria(cfg.difficulty, cfg.ricordi);
    this.setupKickoff();
    this.events.push({ type: 'whistle', kind: 'start' });
  }

  /** Regole realistiche attive (spallate, falli più vari, ripartenze). */
  get realRules(): boolean {
    return !!this.cfg.realRules;
  }

  /** La palla può uscire dal campo: regole realistiche e campo senza gabbia. */
  get outOfPlay(): boolean {
    return this.realRules && !this.pitch.cage && !this.pitch.bumpers?.length;
  }

  // ---------- geometria ----------
  /** Direzione d'attacco della squadra: +1 verso destra, -1 verso sinistra. */
  dirOf(team: 0 | 1): number {
    return team === 0 ? 1 : -1;
  }
  ownGoalX(team: 0 | 1): number {
    return team === 0 ? 0 : this.W;
  }
  oppGoalX(team: 0 | 1): number {
    return team === 0 ? this.W : 0;
  }
  get human(): Player | null {
    return this.humanTeam === null ? null : this.teams[this.humanTeam][this.humanIdx];
  }
  isHuman(p: Player): boolean {
    if (this.humanTeam === p.team && this.humanIdx === p.idx) return true;
    const s = this.second;
    return !!s && s.humanTeam === p.team && s.humanIdx === p.idx;
  }

  /** Il giocatore controllato dal secondo umano, se c'è. */
  get human2(): Player | null {
    return this.second ? this.teams[this.second.humanTeam][this.second.humanIdx] : null;
  }

  /** Scambia i comandi del primo e del secondo giocatore. */
  private swapCtl() {
    const s = this.second as unknown as Record<string, unknown>;
    const me = this as unknown as Record<string, unknown>;
    for (const k of CTL_KEYS) {
      const v = me[k];
      me[k] = s[k];
      s[k] = v;
    }
  }

  /**
   * Esegue `fn` dal punto di vista del secondo giocatore: `human`, `charging`, `passHold`...
   * diventano i suoi. Senza secondo giocatore esegue e basta.
   */
  asSecond<T>(fn: () => T): T {
    if (!this.second) return fn();
    this.swapCtl();
    try {
      return fn();
    } finally {
      this.swapCtl();
    }
  }

  /** Dà il controllo di `idx` a chi guida la squadra `team` (primo o secondo giocatore). */
  setHumanFor(team: 0 | 1, idx: number) {
    if (this.second && this.second.humanTeam === team) this.asSecond(() => this.setHuman(idx));
    else if (this.humanTeam === team) this.setHuman(idx);
  }
  teamHasBall(team: 0 | 1): boolean {
    return this.ball.owner !== null && this.ball.owner.team === team;
  }
  /** Coordinate "normalizzate per la squadra": 0 = propria porta, 1 = porta avversaria. */
  toTeamX(team: 0 | 1, x: number): number {
    return team === 0 ? x / this.W : 1 - x / this.W;
  }
  fromTeamX(team: 0 | 1, nx: number): number {
    return team === 0 ? nx * this.W : (1 - nx) * this.W;
  }
  inOwnBox(team: 0 | 1, x: number, y: number): boolean {
    const gx = this.ownGoalX(team);
    return Math.abs(x - gx) < 90 * this.S && y > this.goalTop - 50 * this.S && y < this.goalBottom + 50 * this.S;
  }

  /** Direzione sicura di rinvio/spazzata lontano dalla propria porta. */
  safeClearDir(team: 0 | 1, _x: number, y: number): number {
    const out = this.dirOf(team);
    const dy = y >= this.H / 2 ? 0.55 : -0.55;
    return Math.atan2(dy, out);
  }

  // ---------- fasi ----------
  setupKickoff() {
    this.phase = 'kickoff';
    this.phaseT = 1.4;
    this.restart = null;
    const b = this.ball;
    b.owner = null;
    b.x = this.W / 2;
    b.y = this.H / 2;
    b.z = 0;
    b.stop();
    b.fire = b.superShot = b.giant = b.isShot = false;
    b.volley = null;
    b.passTarget = null;
    b.lastTouch = null;
    const KO: [number, number][] = [
      [0.04, 0.5],
      [0.2, 0.5],
      [0.34, 0.22],
      [0.34, 0.78],
      [0.44, 0.5],
    ];
    for (const p of this.players) {
      const [nx, ny] = (this.teamSize > 5 ? KO11 : KO)[p.idx];
      p.x = this.fromTeamX(p.team, nx);
      p.y = ny * this.H;
      p.vx = p.vy = 0;
      p.facing = p.team === 0 ? 0 : Math.PI;
      p.setState('run');
      p.kickCd = p.pickupCd = p.tackleCd = 0;
      p.holdT = 0;
      p.stamina = 1;
      p.tx = p.x;
      p.ty = p.y;
    }
    const kicker = this.teams[this.kickoffTeam][this.teamSize - 1];
    kicker.x = this.W / 2 - this.dirOf(this.kickoffTeam) * 9;
    kicker.y = this.H / 2;
    b.owner = kicker;
    b.lastTouch = kicker;
    if (this.humanTeam !== null) this.humanIdx = this.cfg.lockHuman ?? this.teamSize - 1;
    if (this.second) this.second.humanIdx = this.teamSize - 1;
    this.callT = 0;
    this.charge = 0;
    this.charging = false;
    this.passCharging = false;
    this.passHold = 0;
    this.chain = [0, 0];
  }

  private startPlay() {
    this.phase = 'play';
    this.events.push({ type: 'whistle', kind: 'kickoff' });
  }

  /** Regola di strada "gol solo da vicino": da dove ha toccato palla l'ultima volta chi segna. */
  lastTouchPos(): { x: number; y: number } | null {
    const b = this.ball;
    const p = b.lastTouch;
    if (!p) return null;
    if (b.touchFrom && b.touchFrom.by === p) return { x: b.touchFrom.x, y: b.touchFrom.y };
    return { x: p.x, y: p.y };
  }

  /** Il gol di `team` è valido con la regola "gol solo entro la linea"? */
  goalAllowed(team: 0 | 1): boolean {
    const line = this.cfg.mods?.shotLine;
    const p = this.ball.lastTouch;
    if (!line || !p || p.team !== team) return true;
    const pos = this.lastTouchPos();
    if (!pos) return true;
    return Math.abs(this.oppGoalX(team) - pos.x) <= line * this.W + 2;
  }

  private disallowGoal(team: 0 | 1) {
    const b = this.ball;
    const line = this.cfg.mods?.shotLine ?? 0.5;
    this.events.push({ type: 'nogoal', team, x: b.x, y: b.y, reason: line >= 0.45 ? 'Tiro dalla tua metà campo' : 'Tiro da fuori area' });
    b.isShot = false;
    b.fire = b.superShot = false;
    b.volley = null;
    this.phase = 'nogoal';
    this.phaseT = 1.8;
    this.kickoffTeam = team === 0 ? 1 : 0;
  }

  private scoreGoal(team: 0 | 1) {
    const b = this.ball;
    const scorerP = b.lastTouch;
    if (!this.goalAllowed(team)) {
      this.disallowGoal(team);
      return;
    }
    const own = !!scorerP && scorerP.team !== team;
    this.score[team]++;
    const name = scorerP ? scorerP.def.name + (own ? ' (aut.)' : '') : '?';
    const gx = team === 0 ? this.W : 0;
    const isLong = !own && !!scorerP && !!b.shotFrom && Math.abs(gx - b.shotFrom.x) > 330;
    const isBanked = !own && !!scorerP && !!b.shotFrom && !isLong && b.banked;
    this.scorers.push({ team, name, time: this.elapsed });
    // regole strane: punti in più per i gol speciali o negli ultimi secondi
    let bonus = 0;
    const gb = this.cfg.mods?.goalBonus;
    if (gb && !own) {
      if (isLong) bonus += gb.long ?? 0;
      if (b.volley) bonus += gb.volley ?? 0;
      if (b.superShot || b.special) bonus += gb.special ?? 0;
      if (b.banked) bonus += gb.banked ?? 0;
    }
    if (this.cfg.mods?.finalDouble && this.timeLeft <= this.cfg.mods.finalDouble && !this.goldenGoal) bonus += 1;
    this.score[team] += bonus;
    this.events.push({
      bonus: bonus || undefined,
      type: 'goal',
      team,
      scorer: name,
      x: b.x,
      y: b.y,
      own,
      idx: scorerP ? scorerP.idx : -1,
      volley: own ? null : b.volley,
      banked: isBanked,
      long: isLong,
      superGoal: b.superShot && !b.special,
      special: b.special && b.special.id !== 'arcobaleno' ? b.special.id : undefined,
    });
    if (!own && team === this.humanTeam) this.osserva(1, b.y, isBanked, isLong);
    this.tunnelCand = null;
    if (!own && scorerP && b.shotFrom) {
      if (isLong) this.trick('lontano', scorerP, b.x, b.y);
      else if (isBanked) this.trick('sponda', scorerP, b.x, b.y);
    }
    this.phase = 'goal';
    this.phaseT = 3.2;
    b.fire = false;
    b.superShot = false;
    b.giant = false;
    b.isShot = false;
    b.volley = null;
    for (const p of this.players) {
      p.setState(p.team === team ? 'celebrate' : 'sad', 0);
    }
    this.kickoffTeam = team === 0 ? 1 : 0;
  }

  // ---------- avversari che imparano ----------
  /** Livello della contromisura della squadra `team` contro una giocata dell'umano (0 = nessuna). */
  contro(team: 0 | 1, g: Giocata): number {
    if (!this.memoria || this.isHumanTeam(team)) return 0;
    return this.memoria.livello(g);
  }

  /** Segue l'azione dell'umano: corsia d'ingresso nella trequarti e chi porta palla da solo. */
  private seguiAzione(dt: number) {
    if (!this.memoria || this.humanTeam === null) return;
    this.memoria.passa(dt);
    const a = this.azione;
    const o = this.ball.owner;
    if (!o) return;
    if (o.team !== this.humanTeam) {
      a.corsia = null;
      a.filtrante = -99;
      a.tieni = 0;
      a.chi = null;
      return;
    }
    if (a.chi !== o) {
      a.chi = o;
      a.tieni = 0;
    }
    a.tieni += dt;
    const nx = this.toTeamX(o.team, o.x);
    if (nx < 0.55) a.corsia = null;
    else if (nx > 0.62 && !a.corsia) a.corsia = corsiaDi(o.y, this.H);
  }

  /** Fotografa come si è arrivati al tiro (chiamata quando l'umano calcia in porta). */
  private leggiTiro(p: Player, volo: boolean) {
    this.tiroVisto = null;
    if (!this.memoria || p.team !== this.humanTeam) return;
    // con un solo giocatore controllato contano solo i suoi tiri
    if (this.locked && !this.isHuman(p)) return;
    const a = this.azione;
    const modo: Giocata = volo ? 'volo' : this.elapsed - a.filtrante < 3 ? 'filtrante' : a.tieni > 2.8 ? 'solo' : 'manovra';
    this.tiroVisto = { corsia: a.corsia ?? corsiaDi(p.y, this.H), modo };
  }

  /** La CPU prende nota di una conclusione dell'umano: gol (peso 1) o tiro parato (meno). */
  private osserva(peso: number, y: number, sponda: boolean, lontano: boolean) {
    const t = this.tiroVisto;
    if (!this.memoria || !t) return;
    this.tiroVisto = null;
    this.memoria.vedi(y < this.H / 2 ? 'alto' : 'basso', peso);
    this.memoria.vedi(t.corsia, peso);
    this.memoria.vedi(sponda ? 'sponda' : lontano && t.modo !== 'volo' ? 'lontano' : t.modo, peso);
    const nuove = this.memoria.novita();
    if (nuove.length) this.events.push({ type: 'capito', giocata: nuove[0], team: this.humanTeam === 0 ? 1 : 0 });
  }

  get result(): MatchResult {
    const tot = this.stats.possession[0] + this.stats.possession[1] || 1;
    return {
      score: [...this.score] as [number, number],
      stats: {
        ...this.stats,
        possession: [Math.round((this.stats.possession[0] / tot) * 100), Math.round((this.stats.possession[1] / tot) * 100)],
      },
      goldenGoal: this.goldenGoal,
      extraTime: this.extraTime || undefined,
      scorers: this.scorers,
    };
  }

  // ---------- ciclo principale ----------
  update(dt: number, input: HumanInput = NO_INPUT, input2: HumanInput = NO_INPUT) {
    dt = Math.min(dt, 1 / 20);
    this.input2 = input2;
    this.phaseT -= dt;
    switch (this.phase) {
      case 'kickoff':
        this.updatePlayersIdle(dt);
        if (this.phaseT <= 0) this.startPlay();
        this.syncOwnedBall();
        break;
      case 'goal':
        this.updatePlayersIdle(dt, true);
        this.updateBallPhysics(dt);
        if (this.phaseT <= 0) {
          const ft = this.cfg.mods?.firstTo;
          if (this.goldenGoal || this.cfg.mods?.suddenDeath || (ft && Math.max(this.score[0], this.score[1]) >= ft) || (this.timeLeft <= 0 && this.score[0] !== this.score[1])) {
            this.endMatch();
          } else {
            this.setupKickoff();
          }
        }
        break;
      case 'golden':
      case 'extra':
      case 'nogoal':
        this.updatePlayersIdle(dt);
        if (this.phaseT <= 0) this.setupKickoff();
        break;
      case 'penalty':
        this.updatePlayersIdle(dt);
        // senza mini-sfida (CPU contro CPU, simulazioni) il rigore si tira da solo
        // (paracadute: se nessuna scena apre la mini-sfida, dopo un po' si tira comunque)
        if (this.penalty && (this.penalty.interactive ? !this.penalty.open && this.phaseT < -12 : this.phaseT <= 0)) this.resolvePenalty(this.autoPenalty());
        break;
      case 'play':
        this.updatePlay(dt, input);
        break;
      case 'end':
        this.updatePlayersIdle(dt, true);
        this.updateBallPhysics(dt);
        break;
      case 'freekick':
        if (this.second && this.freeKick?.taker.team === this.second.humanTeam) this.asSecond(() => this.updateFreeKick(dt, input2));
        else this.updateFreeKick(dt, input);
        break;
      case 'restart':
        if (this.second && this.restart?.team === this.second.humanTeam) this.asSecond(() => updateRestart(this, dt, input2, this.prevShoot, this.prevPass));
        else updateRestart(this, dt, input, this.prevShoot, this.prevPass);
        break;
      case 'halftime':
        break;
    }
    this.prevShoot = input.shoot;
    this.prevPass = input.pass;
    if (this.second) {
      this.second.prevShoot = input2.shoot;
      this.second.prevPass = input2.pass;
    }
  }

  // ---------- intervallo e cambi ----------
  /** Chi corre si stanca: dopo il primo tempo i titolari sono un po' più lenti, le riserve fresche. */
  private updateFitness(dt: number) {
    const k = dt / Math.max(30, this.cfg.durationSec);
    for (const p of this.players) {
      if (p.isGK || p.out > 0) continue;
      p.fitness = Math.max(0.45, p.fitness - k * (0.4 + (p.sprinting ? 0.8 : 0)));
      // stanco morto e ancora in scatto: può arrivare lo stiramento
      if (this.cfg.fatigue && !p.injured && p.sprinting && p.fitness < STRAIN_AT && this.rng.chance((STRAIN_AT - p.fitness) * 0.9 * dt)) {
        p.injured = true;
        p.sprinting = false;
        p.stamina = Math.min(p.stamina, 0.2);
        this.events.push({ type: 'injury', team: p.team, idx: p.idx, name: p.def.name, kind: 'stiramento', x: p.x, y: p.y });
      }
    }
    if (this.cfg.fatigue) {
      this.injSubT -= dt;
      if (this.injSubT <= 0) {
        this.injSubT = 1.5;
        for (const t of [0, 1] as const) if (!this.isHumanTeam(t)) this.cpuInjurySub(t);
      }
    }
  }

  /** Bolgia: la squadra in svantaggio è spinta dal pubblico. */
  pushed(team: 0 | 1): boolean {
    return !!this.pitch.crowdPush && this.score[team] < this.score[team === 0 ? 1 : 0];
  }

  /** Stanchezza attiva (con l'intervallo o con l'opzione STANCHEZZA). */
  get tiring(): boolean {
    return !!this.cfg.halftime || !!this.cfg.fatigue;
  }

  /** La squadra è guidata da un giocatore umano (anche il secondo, in due sullo stesso telefono). */
  isHumanTeam(t: 0 | 1): boolean {
    return this.humanTeam === t || (!!this.second && this.second.humanTeam === t);
  }

  /** La CPU fa uscire subito un infortunato, se ha cambi e una riserva dello stesso ruolo. */
  private cpuInjurySub(team: 0 | 1) {
    if (this.subsLeft[team] <= 0) return;
    for (const p of this.teams[team]) {
      if (!p.injured || p.isGK || p.out > 0 || this.ball.owner === p) continue;
      let bi = this.bench[team].findIndex((r) => r.def.role === p.def.role);
      if (bi < 0) bi = this.bench[team].findIndex((r) => r.def.role !== 'GK');
      if (bi >= 0 && this.substitute(team, p.idx, bi, true)) return;
    }
  }

  private startHalftime() {
    this.halfDone = true;
    this.phase = 'halftime';
    this.phaseT = 1e9;
    const b = this.ball;
    b.owner = null;
    b.stop();
    b.fire = b.superShot = b.giant = b.isShot = false;
    b.volley = null;
    b.passTarget = null;
    this.charging = false;
    this.passCharging = false;
    this.passHold = 0;
    for (const p of this.players) {
      p.vx = p.vy = 0;
      p.wantX = p.wantY = 0;
      p.sprinting = false;
      p.setState('run');
    }
    this.events.push({ type: 'whistle', kind: 'half' });
    // la CPU cambia da sola chi è più stanco
    for (const t of [0, 1] as const) if (!this.isHumanTeam(t)) this.cpuSubs(t);
  }

  /** La CPU sostituisce fino a due titolari stanchi con la riserva dello stesso ruolo. */
  private cpuSubs(team: 0 | 1) {
    const order = this.teams[team].filter((p) => !p.isGK).sort((a, b) => a.fitness - b.fitness);
    let n = 0;
    for (const p of order) {
      if (n >= 2 || p.fitness > 0.85) break;
      const bi = this.bench[team].findIndex((r) => r.def.role === p.def.role);
      if (bi >= 0 && this.bench[team][bi].fitness > p.fitness + 0.05 && this.substitute(team, p.idx, bi)) n++;
    }
  }

  /** Cambio durante l'intervallo: la riserva entra al posto del titolare, che va in panchina. */
  substitute(team: 0 | 1, idx: number, benchIdx: number, anytime = false): boolean {
    // con la stanchezza attiva si cambia anche a partita in corso (dalla pausa)
    const open = this.phase === 'halftime' || (anytime && this.cfg.fatigue && this.phase !== 'penalty' && this.phase !== 'end');
    if (!open || this.subsLeft[team] <= 0) return false;
    const p = this.teams[team][idx];
    const r = this.bench[team][benchIdx];
    if (!p || !r || p.isGK) return false;
    const out = { def: p.def, fitness: p.fitness };
    p.def = r.def;
    p.fitness = r.fitness;
    p.injured = false;
    p.yellows = 0;
    p.out = 0;
    p.energy = 0;
    this.bench[team][benchIdx] = out;
    this.subsLeft[team]--;
    this.events.push({ type: 'sub', team, idx, inName: p.def.name, outName: out.def.name });
    return true;
  }

  /** Fine intervallo: tutti recuperano un po' e il secondo tempo inizia dall'altra squadra. */
  resumeSecondHalf() {
    if (this.phase !== 'halftime') return;
    for (const p of this.players) p.fitness = Math.min(1, p.fitness + 0.12);
    for (const t of [0, 1] as const) for (const r of this.bench[t]) r.fitness = Math.min(1, r.fitness + 0.12);
    this.kickoffTeam = this.initialKick === 0 ? 1 : 0;
    this.setupKickoff();
  }

  /** Cambia il modulo di una squadra (anche durante l'intervallo). */
  setFormation(team: 0 | 1, f: FormationId) {
    if (team === 0) this.cfg.formation = f;
    else this.cfg.awayFormation = f;
  }

  private endMatch() {
    this.phase = 'end';
    this.phaseT = 99;
    this.events.push({ type: 'whistle', kind: 'end' });
    const winner = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : -1;
    for (const p of this.players) {
      p.setState(winner === -1 ? 'run' : p.team === winner ? 'celebrate' : 'sad');
    }
    this.ball.owner = null;
  }

  private updatePlayersIdle(dt: number, celebrate = false) {
    for (const p of this.players) {
      p.stateT += dt;
      if (celebrate && (p.state === 'celebrate' || p.state === 'sad')) {
        // chi festeggia corre verso il marcatore
        const s = this.ball.lastTouch;
        if (p.state === 'celebrate' && s && p !== s) {
          const d = dist(p, s);
          if (d > 18) {
            const n = norm(s.x - p.x, s.y - p.y);
            p.vx += (n.x * 110 - p.vx) * Math.min(1, dt * 4);
            p.vy += (n.y * 110 - p.vy) * Math.min(1, dt * 4);
          } else {
            p.vx *= 0.9;
            p.vy *= 0.9;
          }
        } else {
          p.vx *= 0.9;
          p.vy *= 0.9;
        }
      } else {
        p.vx *= 0.85;
        p.vy *= 0.85;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.runPhase += len(p.vx, p.vy) * dt * 0.12;
      if (len(p.vx, p.vy) > 10) p.facing = Math.atan2(p.vy, p.vx);
    }
  }

  private updatePlay(dt: number, input: HumanInput) {
    this.timeLeft -= dt;
    this.elapsed += dt;
    if (this.ball.owner) this.stats.possession[this.ball.owner.team] += dt;

    if (!this.halfDone && !this.goldenGoal && this.timeLeft <= this.cfg.durationSec / 2) {
      this.startHalftime();
      return;
    }

    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      if (this.score[0] === this.score[1] && this.cfg.extraTime && !this.extraTime) {
        // supplementari: un terzo della durata, almeno 30 secondi
        this.extraTime = true;
        this.timeLeft = Math.max(30, Math.round(this.cfg.durationSec / 3));
        this.phase = 'extra';
        this.phaseT = 2.4;
        this.events.push({ type: 'whistle', kind: 'extra' });
        return;
      }
      if (this.score[0] === this.score[1] && this.cfg.goldenGoal && !this.goldenGoal) {
        this.goldenGoal = true;
        this.phase = 'golden';
        this.phaseT = 2.2;
        this.events.push({ type: 'whistle', kind: 'golden' });
        return;
      }
      if (!this.goldenGoal) {
        this.endMatch();
        return;
      }
    }

    // timer di squadra
    for (const t of [0, 1] as const) {
      if (this.turbo[t] > 0) this.turbo[t] -= dt;
      if (this.wall[t] > 0) this.wall[t] -= dt;
      if (this.ice[t] > 0) this.ice[t] -= dt;
      if (this.magnet[t] > 0) this.magnet[t] -= dt;
      if (this.giant[t] > 0) this.giant[t] -= dt;
      if (this.cfg.mods?.giantBall) this.giant[t] = Math.max(this.giant[t], 1);
    }
    if (this.tiring) this.updateFitness(dt);
    this.updateWind(dt);
    this.updateWaves(dt);
    this.updateGeysers(dt);
    this.updatePowerUps(dt);
    updateSpecials(this, dt);
    this.updateCpuTactic(dt);
    this.seguiAzione(dt);
    this.seguiPortiere(dt);
    if (this.callT > 0) this.callT -= dt;

    // decisioni
    this.handleHuman(dt, input);
    if (this.second) {
      this.asSecond(() => {
        if (this.callT > 0) this.callT -= dt;
        this.handleHuman(dt, this.input2);
      });
    }
    for (const p of this.players) {
      p.kickCd -= dt;
      p.tackleCd -= dt;
      p.pickupCd -= dt;
      p.saveCd -= dt;
      if (p.out > 0) {
        p.out -= dt;
        p.wantX = p.wantY = 0;
        if (p.out <= 0) {
          // rientra in campo dalla linea laterale
          p.x = this.W / 2 + (p.team === 0 ? -30 : 30);
          p.y = 6;
        }
        continue;
      }
      if (this.isHuman(p)) continue;
      if (p.isGK) {
        aiGoalkeeper(this, p, dt);
      } else {
        p.thinkT -= dt;
        if (p.thinkT <= 0) {
          p.thinkT = this.diff[p.team].think * this.rng.range(0.8, 1.25);
          aiThink(this, p);
        }
        decideAiActions(this, p, dt);
      }
    }

    // movimento
    for (const p of this.players) this.movePlayer(p, dt);
    this.separatePlayers();
    this.handleSteals(dt);
    this.updateBallPhysics(dt);
    this.handleBallPickup();
    this.autoSwitch(dt);
    if (this.second) this.asSecond(() => this.autoSwitch(dt));
  }

  // ---------- umano ----------
  private handleHuman(dt: number, input: HumanInput) {
    const h = this.human;
    if (!h) return;
    const mag = Math.min(1, len(input.mx, input.my));
    if (mag > 0.15) {
      const n = norm(input.mx, input.my);
      h.wantX = n.x * mag;
      h.wantY = n.y * mag;
    } else {
      h.wantX = h.wantY = 0;
    }
    h.wantSprint = input.sprint;

    const owns = this.ball.owner === h;
    const shootPressed = input.shoot && !this.prevShoot;
    const shootReleased = !input.shoot && this.prevShoot;
    const passPressed = input.pass && !this.prevPass;
    const specialPressed = !!input.special && !this.prevSpecial;
    this.prevSpecial = !!input.special;
    if (specialPressed && h.energy >= 1 && !this.charging) {
      if (useSpecial(this, h)) {
        this.charge = 0;
        return;
      }
    }

    if (owns) {
      if (shootPressed) {
        this.charging = true;
        this.charge = 0;
      }
      if (this.charging && input.shoot) {
        this.charge = Math.min(1, this.charge + dt / CHARGE_TIME);
      }
      if (this.charging && shootReleased) {
        this.charging = false;
        const dir = mag > 0.15 ? Math.atan2(input.my, input.mx) : h.facing;
        if (this.daPortiere && this.toTeamX(h.team, h.x) < 0.5) lancio(this, h, mag > 0.15 ? dir : h.team === 0 ? 0 : Math.PI, this.charge);
        else this.shoot(h, dir, 0.3 + this.charge * 0.7, true);
        this.charge = 0;
        return;
      }
      // PASSA: tocco = passaggio corto; tenuto premuto = filtrante, ancora di più = pallonetto
      if (passPressed && !this.charging) {
        this.passCharging = true;
        this.passHold = 0;
      }
      if (this.passCharging && shootPressed) this.passCharging = false;
      if (this.passCharging && input.pass) this.passHold += dt;
      if (this.passCharging && !input.pass) {
        const held = this.passHold;
        this.passCharging = false;
        this.passHold = 0;
        const dir = mag > 0.15 ? Math.atan2(input.my, input.mx) : h.facing;
        const mode = held >= PASS_LOB_T ? 'pallonetto' : held >= PASS_THROUGH_T ? 'filtrante' : null;
        const target = mode ? this.throughTarget(h, dir) : chooseHumanPassTarget(this, h, dir);
        if (target && mode) {
          this.throughPass(h, target, mode);
          if (!this.locked) this.setHuman(target.idx);
        } else if (target) {
          this.pass(h, target);
          if (!this.locked) this.setHuman(target.idx);
        } else {
          // nessun compagno: lancio in avanti
          this.kickBall(h, dir, 300, 40, 0);
          this.events.push({ type: 'pass', x: h.x, y: h.y, team: h.team, idx: h.idx });
        }
      }
    } else {
      this.charging = false;
      this.charge = 0;
      this.passCharging = false;
      this.passHold = 0;
      if (this.daPortiere) {
        portiereUmano(this, h, input, { tuffo: shootPressed, ordine: passPressed });
        return;
      }
      if (shootPressed && h.canAct) {
        const gx = this.oppGoalX(h.team);
        const toGoal = Math.atan2(this.H / 2 - h.y, gx - h.x);
        const aim = mag > 0.15 ? Math.atan2(input.my, input.mx) : toGoal;
        if (this.attemptVolley(h, aim, 0.9, true)) return;
        if (h.tackleCd <= 0) {
          const o = this.ball.owner;
          if (o && this.canShoulder(h, o)) this.shoulderCharge(h, o);
          else {
            const dir = mag > 0.15 ? Math.atan2(input.my, input.mx) : h.facing;
            if (!this.cfg.mods?.noSlide) this.startSlide(h, dir);
          }
        }
      }
      if (passPressed && this.locked) {
        // un solo giocatore: PASSA senza palla chiede il pallone ai compagni
        if (this.teamHasBall(h.team) || this.ball.owner === null) {
          this.callT = 1.6;
          this.events.push({ type: 'call', id: h.id, x: h.x, y: h.y });
        }
      } else if (passPressed && !this.teamHasBall(h.team)) {
        this.switchToBest(true);
      }
    }
  }

  /** Il giocatore controlla sempre lo stesso calciatore. */
  get locked(): boolean {
    return this.cfg.lockHuman !== undefined;
  }

  /** Il giocatore è il portiere per tutta la partita. */
  get daPortiere(): boolean {
    return this.locked && !!this.human?.isGK;
  }

  /** Tiro in arrivo sul portiere umano (per il segnale in campo), o null. */
  get tiroInArrivo() {
    const h = this.human;
    return this.daPortiere && h && this.phase === 'play' ? minaccia(this, h) : null;
  }

  /** La CPU prende nota di un'uscita riuscita del portiere umano. */
  notaUscita() {
    if (!this.memoria || this.humanTeam === null) return;
    this.memoria.vedi('uscite', 0.8);
    const nuove = this.memoria.novita();
    if (nuove.length) this.events.push({ type: 'capito', giocata: nuove[0], team: this.humanTeam === 0 ? 1 : 0 });
  }

  /** Portiere umano: tempi dell'ordine, lancio in volo e palla tenuta troppo a lungo. */
  private seguiPortiere(dt: number) {
    if (!this.daPortiere) return;
    const h = this.human!;
    this.ordineT = Math.max(0, this.ordineT - dt);
    this.ordineCd = Math.max(0, this.ordineCd - dt);
    const o = this.ball.owner;
    if (this.lancioInVolo > 0) {
      this.lancioInVolo -= dt;
      if (o && o !== h) {
        this.lancioInVolo = 0;
        if (o.team === h.team) {
          this.numeriPortiere.lanciOk++;
          this.events.push({ type: 'lancio', team: h.team, idx: h.idx, x: o.x, y: o.y });
        }
      }
    }
    if (o === h && this.toccoPrima && this.toccoPrima.team !== h.team && !this.inOwnBox(h.team, h.x, h.y)) {
      // palla rubata o recuperata fuori area, da libero
      this.numeriPortiere.uscite++;
      this.events.push({ type: 'uscita', team: h.team, idx: h.idx, x: h.x, y: h.y, duello: false });
      this.notaUscita();
    }
    if (o === h) this.toccoPrima = null;
    else if (this.ball.lastTouch && this.ball.lastTouch !== h) this.toccoPrima = this.ball.lastTouch;
    if (o === h && h.holdT > TENUTA_MAX && this.inOwnBox(h.team, h.x, h.y)) {
      this.charging = this.passCharging = false;
      lancio(this, h, h.team === 0 ? 0 : Math.PI, 0.7);
    }
  }

  setHuman(idx: number) {
    if (this.humanTeam === null || idx === this.humanIdx || this.locked) return;
    this.humanIdx = idx;
    this.switchCd = 0.5;
    this.charging = false;
    this.events.push({ type: 'switch', id: this.teams[this.humanTeam][idx].id });
  }

  /**
   * Quanto è adatto un compagno a prendere il controllo (più basso = meglio).
   * Se la palla ce l'hanno gli avversari non conta chi è più vicino alla palla, ma chi
   * può tagliare la strada a chi la porta verso la nostra porta, meglio se sta dalla
   * parte della porta (goal-side). Con la palla libera conta dove sta andando la palla.
   */
  switchScore(p: Player): number {
    const b = this.ball;
    const team = p.team;
    const carrier = b.owner && b.owner.team !== team ? b.owner : null;
    if (carrier) {
      const gx = this.ownGoalX(team);
      const g = norm(gx - carrier.x, this.H / 2 - carrier.y);
      let dx = g.x;
      let dy = g.y;
      const sp = len(carrier.vx, carrier.vy);
      if (sp > 30) {
        dx = dx * 0.5 + (carrier.vx / sp) * 0.5;
        dy = dy * 0.5 + (carrier.vy / sp) * 0.5;
        const l = len(dx, dy) || 1;
        dx /= l;
        dy /= l;
      }
      const cut = { x: carrier.x + dx * 60, y: carrier.y + dy * 60 };
      let s = dist(p, cut);
      const goalSide = (carrier.x - p.x) * this.dirOf(team); // > 0: tra la palla e la nostra porta
      if (goalSide > 4) s -= 45;
      else if (goalSide < -14) s += 50;
      if (p.state === 'stun' || p.state === 'slide') s += 80;
      return s;
    }
    const ahead = { x: b.x + b.vx * 0.3, y: b.y + b.vy * 0.3 };
    let s = dist(p, ahead);
    if (p.state === 'stun') s += 80;
    return s;
  }

  /** Il compagno a cui passerebbe il controllo (escluso `exclude`), o -1. */
  private bestSwitch(exclude: number): number {
    if (this.humanTeam === null) return -1;
    let best = -1;
    let bs = Infinity;
    for (const p of this.teams[this.humanTeam]) {
      if (p.isGK || p.out > 0 || p.idx === exclude) continue;
      const s = this.switchScore(p);
      if (s < bs) {
        bs = s;
        best = p.idx;
      }
    }
    return best;
  }

  /** Chi prenderebbe il controllo premendo PASSA in difesa (segnalino sul campo), o null. */
  get switchHint(): Player | null {
    if (this.humanTeam === null || this.locked || this.phase !== 'play') return null;
    if (this.teamHasBall(this.humanTeam)) return null;
    const team = this.teams[this.humanTeam];
    const idx = this.bestSwitch(this.humanIdx);
    if (idx < 0) return null;
    const cand = team[idx];
    return this.switchScore(cand) + 20 < this.switchScore(team[this.humanIdx]) ? cand : null;
  }

  private switchToBest(force: boolean) {
    if (this.humanTeam === null) return;
    const team = this.teams[this.humanTeam];
    if (team[this.humanIdx].out > 0) force = false;
    if (force) {
      // PASSA in difesa: sempre a un altro compagno, il più adatto
      const other = this.bestSwitch(this.humanIdx);
      if (other >= 0) this.setHuman(other);
      return;
    }
    const best = this.bestSwitch(-1);
    if (best < 0 || best === this.humanIdx) return;
    const cur = team[this.humanIdx];
    if (cur.out > 0 || this.switchScore(cur) - this.switchScore(team[best]) > 40) this.setHuman(best);
  }

  private autoSwitch(dt: number) {
    if (this.humanTeam === null || this.locked) return;
    this.switchCd -= dt;
    const b = this.ball;
    const team = this.humanTeam;
    if (this.teams[team][this.humanIdx].out > 0) {
      this.switchToBest(false);
      return;
    }
    if (b.owner && b.owner.team === team) {
      if (!b.owner.isGK && b.owner.idx !== this.humanIdx) this.setHuman(b.owner.idx);
      return;
    }
    // passaggio in arrivo a un compagno: controllo a lui
    if (b.passTarget && b.passTarget.team === team && !b.passTarget.isGK) {
      if (b.passTarget.idx !== this.humanIdx) this.setHuman(b.passTarget.idx);
      return;
    }
    if (this.switchCd <= 0) this.switchToBest(false);
  }

  // ---------- azioni ----------
  startSlide(p: Player, dir: number) {
    p.setState('slide', 0);
    p.facing = dir;
    const sp = 230 * paceOf(p.def.stats);
    p.vx = Math.cos(dir) * sp;
    p.vy = Math.sin(dir) * sp;
    p.tackleCd = 0.9;
    this.events.push({ type: 'slide', x: p.x, y: p.y });
  }

  /** Regole realistiche: il portatore avversario è abbastanza vicino per una spallata. */
  canShoulder(p: Player, o: Player | null = this.ball.owner): boolean {
    // senza scivolate (calcio di strada) la spallata è il modo di rubare palla
    if (!(this.realRules || this.cfg.mods?.noSlide) || !o || o.team === p.team || !p.canAct || p.tackleCd > 0) return false;
    if (o.isGK && this.inOwnBox(o.team, o.x, o.y)) return false;
    if (o.spKind === 'tornado' && o.spT > 0) return false;
    return dist(p, o) < 17;
  }

  /**
   * Spallata: corpo a corpo col portatore. Vince il più forte fisicamente (contrasto,
   * poi velocità e controllo) e chi arriva più lanciato; da dietro è quasi sempre fallo.
   */
  shoulderCharge(p: Player, o: Player) {
    const b = this.ball;
    const ang = Math.atan2(o.y - p.y, o.x - p.x);
    p.tackleCd = 0.8;
    p.facing = ang;
    p.setState('kick', 0);
    p.vx = Math.cos(ang) * 120;
    p.vy = Math.sin(ang) * 120;
    // da dietro: chi carica arriva nella stessa direzione in cui corre il portatore
    const behind = Math.cos(ang - o.facing) > 0.55;
    const momentum = clamp((len(p.vx, p.vy) - len(o.vx, o.vy)) / 500, -0.12, 0.12);
    const ratio = (physOf(p.def.stats) / Math.max(0.3, physOf(o.def.stats))) * (1 + momentum);
    const tough = this.isHuman(p) ? 0.06 : (this.diff[p.team].tackle - 1.3) * 0.08;
    const won = this.rng.chance(clamp(0.46 + (ratio - 1) * 1.3 + tough - (behind ? 0.1 : 0), 0.2, 0.85));
    if (this.cfg.fouls && this.rng.chance(behind ? 0.5 : won ? 0.05 : 0.1)) {
      this.events.push({ type: 'tackle', x: b.x, y: b.y, won: false, team: p.team, idx: p.idx, shoulder: true });
      this.foul(p, o, behind ? 0.45 : 0.2);
      return;
    }
    this.events.push({ type: 'tackle', x: b.x, y: b.y, won, team: p.team, idx: p.idx, shoulder: true });
    if (won) {
      o.setState('stun', 0.1);
      o.pickupCd = 0.55;
      o.vx += Math.cos(ang) * 90;
      o.vy += Math.sin(ang) * 90;
      this.stats.tackles[p.team]++;
      this.chain[o.team] = 0;
      this.addSuper(p.team, 0.1);
      this.addEnergy(p, 0.16);
      if (this.rng.chance(0.65)) {
        b.owner = p;
        b.lastTouch = p;
        p.holdT = 0;
        p.vx *= 0.4;
        p.vy *= 0.4;
      } else {
        // la palla schizza via, libera
        b.owner = null;
        const a = ang + this.rng.range(-1.1, 1.1);
        b.vx = Math.cos(a) * 140;
        b.vy = Math.sin(a) * 140;
        b.vz = 20;
        b.lastTouch = o;
        b.passTarget = null;
      }
    } else {
      // rimbalza sul più forte e resta un attimo sbilanciato
      p.setState('stun', 0.2);
      p.vx = -Math.cos(ang) * 60;
      p.vy = -Math.sin(ang) * 60;
      p.pickupCd = 0.4;
    }
  }

  kickBall(p: Player, dir: number, speed: number, vz: number, spin: number) {
    const b = this.ball;
    b.owner = null;
    b.lastTouch = p;
    b.x = p.x + Math.cos(dir) * 8;
    b.y = p.y + Math.sin(dir) * 8;
    b.vx = Math.cos(dir) * speed;
    b.vy = Math.sin(dir) * speed;
    b.vz = vz;
    b.z = Math.max(b.z, 1);
    b.spin = spin;
    b.passTarget = null;
    b.through = null;
    b.isShot = false;
    b.volley = null;
    b.giant = this.giant[p.team] > 0;
    b.shotFrom = null;
    b.banked = false;
    b.special = null;
    b.touchFrom = { x: p.x, y: p.y, by: p };
    p.kickCd = 0.32;
    p.holdT = 0;
    p.facing = dir;
    if (p.state === 'run') p.setState('kick', 0);
  }

  /** Verifica se il giocatore può calciare al volo o in rovesciata sul pallone libero in aria. */
  canVolley(p: Player): 'volo' | 'rovesciata' | null {
    const b = this.ball;
    if (this.phase !== 'play' || b.owner || p.isGK || !p.canAct || p.kickCd > 0) return null;
    if (b.z < 6 || b.z > 32) return null;
    if (dist(p, b) > 19) return null;
    if (b.fire && b.lastTouch && b.lastTouch.team !== p.team) return null;
    const gx = this.oppGoalX(p.team);
    const toGoal = Math.atan2(this.H / 2 - p.y, gx - p.x);
    const align = Math.cos(p.facing - toGoal);
    if (b.z >= 12 && (align < 0.25 || (this.toTeamX(p.team, p.x) > 0.55 && b.z >= 16))) return 'rovesciata';
    return 'volo';
  }

  /** Tenta un tiro al volo o una rovesciata spettacolare. */
  attemptVolley(p: Player, dir: number, power = 0.88, assist = false): 'volo' | 'rovesciata' | null {
    const kind = this.canVolley(p);
    if (!kind) return null;
    const team = p.team;
    const gx = this.oppGoalX(team);
    const toGoal = Math.atan2(this.H / 2 - p.y, gx - p.x);
    const dGoal = len(gx - p.x, this.H / 2 - p.y);
    let shootDir = dir;
    // In rovesciata, se non si mira esplicitamente lontano dalla porta, si calcia verso la porta avversaria
    if (kind === 'rovesciata' && Math.cos(shootDir - toGoal) < 0) shootDir = toGoal;
    if (assist && dGoal < 440) {
      const d = Math.abs(Math.atan2(Math.sin(shootDir - toGoal), Math.cos(shootDir - toGoal)));
      const c = Math.cos(shootDir);
      if (d < 1.05 && (gx - p.x) * c > 0) {
        const crossY = p.y + Math.tan(shootDir) * (gx - p.x);
        const ty = this.openGoalY(p, crossY);
        const target = Math.atan2(ty - p.y, gx - p.x);
        shootDir += Math.atan2(Math.sin(target - shootDir), Math.cos(target - shootDir)) * 0.8;
      }
    }
    let superShot = false;
    if (this.superBar[team] >= 1) {
      superShot = true;
      this.superBar[team] = 0;
    }
    const fire = this.fireShot[team] || !!this.cfg.mods?.alwaysFire;
    this.fireShot[team] = !!this.cfg.mods?.alwaysFire;
    const err = ((1 - power * 0.4) * 0.04 + shotAimErr(p.def.stats) * 0.75 + (this.isHuman(p) ? 0 : this.diff[team].shotErr * 0.7)) * (superShot ? 0.25 : 1);
    shootDir += this.rng.range(-err, err);
    const mult = kind === 'rovesciata' ? 1.24 : 1.15;
    let speed = (300 + power * 270) * (shotPowerMul(p.def.stats) + 0.03) * mult;
    let vz = kind === 'rovesciata' ? clamp(72 - this.ball.z * 0.8, 28, 90) : clamp(56 - this.ball.z * 1.1, 18, 72);
    let spin = 0;
    if (fire) speed *= 1.26;
    if (this.giant[team] > 0) {
      speed *= 1.18;
      vz *= 1.22;
    }
    if (superShot) {
      speed *= 1.35;
      vz = 55;
      spin = (this.rng.chance(0.5) ? 1 : -1) * 520;
      shootDir -= Math.sign(spin) * 0.2;
    } else if (kind === 'rovesciata' || (p.def.skills?.includes('giro') && power > 0.4)) {
      const side = p.y < this.H / 2 ? 1 : -1;
      spin = side * Math.sign(gx - p.x) * (kind === 'rovesciata' ? 220 : 260);
      shootDir -= Math.sign(spin) * 0.09;
    }
    const bz = this.ball.z;
    this.leggiTiro(p, true);
    this.kickBall(p, shootDir, speed, vz, spin);
    const b = this.ball;
    b.z = clamp(bz, 6, 26);
    b.shotFrom = { x: p.x, y: p.y };
    b.fire = fire;
    b.superShot = superShot;
    b.isShot = true;
    b.volley = kind;
    p.vx *= 0.25;
    p.vy *= 0.25;
    p.kickCd = 0.44;
    p.pickupCd = 0.3;
    p.setState(kind === 'rovesciata' ? 'bicycle' : 'volley', 0);
    this.stats.shots[team]++;
    this.events.push({ type: 'shot', x: p.x, y: p.y, power: kind === 'rovesciata' ? 1 : 0.9, team, superShot, fire, idx: p.idx, volley: kind });
    this.trick(kind, p, p.x, p.y);
    return kind;
  }

  /**
   * Tiro intelligente: tra i punti della porta nella zona voluta (metà alta, metà bassa
   * o tutta se si mira al centro) sceglie quello con la linea di tiro più libera da
   * avversari e portiere; a parità vince il punto più vicino a dove si voleva mirare.
   */
  openGoalY(p: Player, wantY: number): number {
    const team = p.team;
    const gx = this.oppGoalX(team);
    const mid = this.H / 2;
    const half = this.pitch.goalWidth / 2 - 9;
    const top = mid - half;
    const bottom = mid + half;
    const desired = clamp(wantY, top, bottom);
    let lo = top;
    let hi = bottom;
    if (desired < mid - half * 0.3) hi = mid - 4;
    else if (desired > mid + half * 0.3) lo = mid + 4;
    const span = Math.max(hi - lo, 1);
    const from = { x: this.ball.x, y: this.ball.y };
    const opp = this.teams[team === 0 ? 1 : 0];
    let best = desired;
    let bs = -Infinity;
    const N = 9;
    for (let i = 0; i < N; i++) {
      const ty = lo + (span * i) / (N - 1);
      const to = { x: gx, y: ty };
      let clear = 40;
      for (const o of opp) {
        if (o.out > 0) continue;
        // il portiere copre di più (allunga le braccia)
        const r = o.isGK ? 13 : 6;
        clear = Math.min(clear, distToSegment(o, from, to) - r);
      }
      const s = clear + (1 - Math.abs(ty - desired) / span) * 12;
      if (s > bs) {
        bs = s;
        best = ty;
      }
    }
    return best;
  }

  /** Tiro: `power` 0..1. `assist` porta la mira nello specchio, verso l'angolo più libero. */
  shoot(p: Player, dir: number, power: number, assist: boolean) {
    const team = p.team;
    const gx = this.oppGoalX(team);
    const toGoal = Math.atan2(this.H / 2 - p.y, gx - p.x);
    const dGoal = len(gx - p.x, this.H / 2 - p.y);
    let superShot = false;
    if (this.superBar[team] >= 1 && power > 0.85) {
      superShot = true;
      this.superBar[team] = 0;
    }
    const fire = this.fireShot[team] || !!this.cfg.mods?.alwaysFire;
    this.fireShot[team] = !!this.cfg.mods?.alwaysFire;

    if (assist && dGoal < 420) {
      const d = Math.abs(Math.atan2(Math.sin(dir - toGoal), Math.cos(dir - toGoal)));
      const c = Math.cos(dir);
      if (d < 0.9 && (gx - p.x) * c > 0) {
        // dove attraverserebbe la linea di porta? la mira va nella parte dello specchio
        // indicata dal joystick, scegliendo l'angolo più libero da difensori e portiere
        const crossY = p.y + Math.tan(dir) * (gx - p.x);
        const ty = this.openGoalY(p, crossY);
        const target = Math.atan2(ty - p.y, gx - p.x);
        dir += Math.atan2(Math.sin(target - dir), Math.cos(target - dir)) * 0.75;
      }
    }
    const err = (1 - power * 0.4) * 0.05 + shotAimErr(p.def.stats) + (this.isHuman(p) ? 0 : this.diff[team].shotErr);
    dir += this.rng.range(-err, err) * (superShot ? 0.2 : 1);
    let speed = (250 + power * 330) * shotPowerMul(p.def.stats);
    let vz = 20 + 105 * power * power + this.rng.range(0, 15);
    let spin = 0;
    // tiro a catena: dopo una bella serie di passaggi il tiro è più forte e preciso
    const chainShot = this.chain[team] >= CHAIN_SHOT_AT && !superShot && power > 0.5;
    if (chainShot) {
      speed *= 1.14;
      dir += (toGoal - dir) * 0.2;
      this.events.push({ type: 'chain', team, n: 99, x: p.x, y: p.y });
    }
    this.chain[team] = 0;
    if (fire) speed *= 1.3;
    if (this.giant[team] > 0) {
      speed *= 1.18;
      vz *= 1.22;
    }
    if (superShot) {
      speed *= 1.4;
      vz = 60;
      // effetto a giro: parte larga e rientra
      spin = (this.rng.chance(0.5) ? 1 : -1) * 520;
      dir -= Math.sign(spin) * 0.22;
    }
    // tiro a giro (abilità sbloccata): il pallone curva verso il palo lontano
    if (!superShot && p.def.skills?.includes('giro') && power > 0.4) {
      const side = p.y < this.H / 2 ? 1 : -1;
      spin = side * Math.sign(gx - p.x) * 260;
      dir -= Math.sign(spin) * 0.12;
    }
    // tiro combinato: subito dopo un passaggio Arcobaleno o un Tornado
    const combo = p.comboT > 0 && this.specialsOn;
    if (combo) {
      speed *= 1.22;
      dir += (toGoal - dir) * 0.25;
      p.comboT = 0;
      this.events.push({ type: 'combo', team, idx: p.idx, x: p.x, y: p.y });
    }
    this.leggiTiro(p, false);
    this.kickBall(p, dir, speed, vz, spin);
    const b = this.ball;
    b.shotFrom = { x: p.x, y: p.y };
    b.fire = fire;
    b.superShot = superShot || combo;
    if (combo) b.special = { id: 'combo', t: 0 };
    b.isShot = true;
    this.stats.shots[team]++;
    this.events.push({ type: 'shot', x: p.x, y: p.y, power, team, superShot, fire, idx: p.idx });
  }

  pass(p: Player, target: Player) {
    const b = this.ball;
    const lead = 0.35;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const d = len(tx - p.x, ty - p.y);
    const speed = clamp(140 + d * 1.15, 190, 470) * passPowerMul(p.def.stats) * Math.sqrt(this.pitch.ballFriction);
    const err = passAimErr(p.def.stats);
    const dir = Math.atan2(ty - p.y, tx - p.x) + this.rng.range(-err, err);
    const lob = d > 210 ? 95 : 0;
    this.kickBall(p, dir, lob ? speed * 0.85 : speed, lob, 0);
    b.passTarget = target;
    this.stats.passes[p.team]++;
    this.events.push({ type: 'pass', x: p.x, y: p.y, team: p.team, idx: p.idx });
  }

  /** Compagno più avanzato nella direzione indicata: bersaglio del filtrante e del pallonetto. */
  throughTarget(p: Player, dir: number): Player | null {
    const dx = Math.cos(dir);
    const dy = Math.sin(dir);
    const fwd = this.dirOf(p.team);
    let best: Player | null = null;
    let bs = -Infinity;
    for (const t of this.teams[p.team]) {
      if (t === p || t.isGK || t.out > 0) continue;
      const d = dist(p, t);
      if (d < 40) continue;
      const c = ((t.x - p.x) * dx + (t.y - p.y) * dy) / d;
      if (c < 0.3) continue;
      // meglio chi è più avanti e libero
      const ahead = (t.x - p.x) * fwd;
      const s = c * 1.6 + ahead / 260 - d / 700;
      if (s > bs) {
        bs = s;
        best = t;
      }
    }
    return best;
  }

  /**
   * Passaggio filtrante (rasoterra, davanti al compagno che scatta) o pallonetto (alto,
   * scavalca gli avversari). Più rischioso del passaggio corto: l'errore cresce con la distanza.
   */
  throughPass(p: Player, target: Player, mode: 'filtrante' | 'pallonetto') {
    const b = this.ball;
    const fwd = this.dirOf(p.team);
    const lead = mode === 'filtrante' ? 0.8 : 0.5;
    const tx = clamp(target.x + target.vx * lead + fwd * (mode === 'filtrante' ? 46 : 24), 10, this.W - 10);
    const ty = clamp(target.y + target.vy * lead, 10, this.H - 10);
    const d = len(tx - p.x, ty - p.y);
    const q = p.def.stats.pass;
    const err = (passAimErr(p.def.stats) + 0.012) * (0.9 + d / 420);
    const dir = Math.atan2(ty - p.y, tx - p.x) + this.rng.range(-err, err);
    if (mode === 'filtrante') {
      const speed = clamp(190 + d * 1.35, 250, 470) * passPowerMul(p.def.stats) * Math.sqrt(this.pitch.ballFriction);
      this.kickBall(p, dir, speed, 0, 0);
    } else {
      // arco alto: atterra vicino al compagno dopo circa mezzo secondo
      const speed = clamp(d / 0.5, 150, 470) * (0.92 + q * 0.08);
      this.kickBall(p, dir, speed, 150, 0);
    }
    b.passTarget = target;
    b.through = mode;
    if (p.team === this.humanTeam) this.azione.filtrante = this.elapsed;
    // il compagno scatta verso il punto di arrivo senza aspettare la prossima decisione
    if (!this.isHuman(target)) {
      target.tx = tx;
      target.ty = ty;
      target.wantSprint = true;
      target.thinkT = 0.45;
    }
    this.stats.passes[p.team]++;
    this.events.push({ type: 'pass', x: p.x, y: p.y, team: p.team, idx: p.idx, kind: mode });
  }

  /** Cambia atteggiamento tattico di una squadra. */
  setTactic(team: 0 | 1, t: Tactic) {
    if (this.tactic[team] === t) return;
    this.tactic[team] = t;
    this.events.push({ type: 'mentality', team, tactic: t });
  }

  /** La CPU rischia di più se è sotto a fine partita e si copre se è avanti. */
  private updateCpuTactic(dt: number) {
    this.tacticT -= dt;
    if (this.tacticT > 0) return;
    this.tacticT = 3;
    for (const t of [0, 1] as const) {
      if (this.isHumanTeam(t)) continue;
      const diff = this.score[t] - this.score[1 - t];
      const late = this.timeLeft < this.cfg.durationSec * 0.45 || this.goldenGoal;
      const next: Tactic = late && diff < 0 ? 'attacco' : late && diff > 0 ? 'difesa' : 'equilibrio';
      this.setTactic(t, next);
    }
  }

  /** Un passaggio è arrivato al compagno: la catena cresce e carica barra SUPER. */
  private chainPass(from: Player, to: Player) {
    const t = to.team;
    this.chain[t]++;
    const n = this.chain[t];
    if (n >= 2) this.addSuper(t, 0.03 * Math.min(n, 5));
    if (n === 3 || n === CHAIN_SHOT_AT) {
      this.events.push({ type: 'chain', team: t, n, x: to.x, y: to.y });
    }
    if (from.team !== t) this.chain[t] = 1;
  }

  addSuper(team: 0 | 1, amount: number) {
    const before = this.superBar[team];
    let mult = this.cfg.mods?.superMult ?? 1;
    if (this.pushed(team)) mult *= 1.5;
    this.superBar[team] = Math.min(1, before + amount * mult);
    if (before < 1 && this.superBar[team] >= 1) this.events.push({ type: 'superReady', team });
  }

  get specialsOn(): boolean {
    return this.cfg.specials !== false;
  }

  /** Carica l'energia della supermossa di un giocatore. */
  addEnergy(p: Player, amount: number) {
    if (!this.specialsOn || p.out > 0) return;
    let mult = this.cfg.mods?.specialMult ?? 1;
    // la CPU si carica più o meno in fretta a seconda della difficoltà
    if (!this.isHumanTeam(p.team) && this.humanTeam !== null) {
      mult *= this.cfg.difficulty === 'facile' ? 0.6 : this.cfg.difficulty === 'difficile' ? 1.15 : 0.9;
    }
    const before = p.energy;
    p.energy = Math.min(1, before + amount * mult);
    if (before < 1 && p.energy >= 1 && (!p.isGK || this.isHuman(p))) {
      const sp = specialsOf(this, p);
      const best = sp[0] ? SPECIALS[sp[0]].name : '';
      this.events.push({ type: 'specialReady', team: p.team, idx: p.idx, pid: p.id, who: p.def.name, name: best });
    }
  }

  /** Restituisce true se il punto (x, y) è dentro una pozza di fango. */
  inMud(x: number, y: number): boolean {
    for (const m of this.pitch.mud ?? []) {
      const dx = (x - m.x) / m.rx;
      const dy = (y - m.y) / m.ry;
      if (dx * dx + dy * dy <= 1) return true;
    }
    return false;
  }

  /** Stato di un geyser sul campo vulcano: 'idle' | 'warn' | 'erupt'. */
  geyserState(idx: number): 'idle' | 'warn' | 'erupt' {
    const g = this.pitch.geysers?.[idx];
    if (!g) return 'idle';
    const t = (this.elapsed + g.phase) % g.period;
    if (t >= g.period - 1.2) return 'erupt';
    if (t >= g.period - 2.8) return 'warn';
    return 'idle';
  }

  // ---------- movimento giocatori ----------
  maxSpeed(p: Player): number {
    const opp = p.team === 0 ? 1 : 0;
    let s = 128 * paceOf(p.def.stats) * this.pitch.playerSpeed;
    if (!this.isHuman(p)) s *= this.diff[p.team].speed;
    if (p.sprinting) s *= 1.32;
    if (this.ball.owner === p) s *= 0.92;
    if (this.turbo[p.team] > 0) s *= 1.2;
    if (this.ice[opp] > 0) s *= 0.68;
    if (this.inMud(p.x, p.y)) s *= 0.62;
    if (p.isGK) s *= 1.05;
    if (p.injured) s *= 0.86;
    if (this.pushed(p.team)) s *= 1.07;
    if (this.tiring) s *= 0.8 + 0.2 * p.fitness;
    if (p.spKind === 'tornado' && p.spT > 0) s *= 1.45;
    if (this.cfg.mods?.speedMult) s *= this.cfg.mods.speedMult;
    return s;
  }

  private movePlayer(p: Player, dt: number) {
    p.stateT += dt;
    if (p.out > 0) {
      // in panchina a bordo campo
      p.x = this.W / 2 + (p.team === 0 ? -40 : 40) + (p.idx - 2) * 10;
      p.y = -16;
      p.vx = p.vy = 0;
      return;
    }
    const opp = p.team === 0 ? 1 : 0;
    const grip = this.pitch.playerGrip * (this.ice[opp] > 0 ? 0.55 : 1);
    this.checkDribble(p);
    if (p.state === 'slide') {
      const f = Math.exp(-3.2 * dt);
      p.vx *= f;
      p.vy *= f;
      if (p.stateT > 0.55) p.setState('stun', 0.0);
      this.slideHits(p);
    } else if (p.state === 'stun') {
      const f = Math.exp(-8 * dt);
      p.vx *= f;
      p.vy *= f;
      if (p.stateT > 0.45) p.setState('run');
    } else if (p.state === 'dive') {
      const f = Math.exp(-2.5 * dt);
      p.vx *= f;
      p.vy *= f;
      if (p.stateT > 0.7) p.setState('stun', 0.2);
    } else if (p.state === 'volley' || p.state === 'bicycle') {
      const f = Math.exp(-(p.state === 'bicycle' ? 4 : 5) * dt);
      p.vx *= f;
      p.vy *= f;
      if (p.stateT > (p.state === 'bicycle' ? 0.52 : 0.34)) p.setState('run');
    } else {
      if (p.state === 'kick' && p.stateT > 0.22) p.setState('run');
      // sprint e fiato
      const wantsSprint = p.wantSprint && (p.stamina > 0.05 || this.turbo[p.team] > 0);
      p.sprinting = wantsSprint && len(p.wantX, p.wantY) > 0.3;
      const stMult = this.cfg.mods?.staminaMult ?? 1;
      if (p.sprinting && this.turbo[p.team] <= 0) p.stamina = Math.max(0, p.stamina - dt * 0.32 * stMult * (p.def.skills?.includes('motore') ? 0.6 : 1));
      else p.stamina = Math.min(1, p.stamina + dt * 0.18 * (this.tiring ? 0.6 + 0.4 * p.fitness : 1));
      const ms = this.maxSpeed(p);
      const dvx = p.wantX * ms - p.vx;
      const dvy = p.wantY * ms - p.vy;
      const acc = 950 * grip * (p.state === 'kick' ? 0.4 : 1);
      const dl = len(dvx, dvy);
      const step = Math.min(dl, acc * dt);
      if (dl > 1e-3) {
        p.vx += (dvx / dl) * step;
        p.vy += (dvy / dl) * step;
      }
      const wl = len(p.wantX, p.wantY);
      if (wl > 0.1) {
        const target = Math.atan2(p.wantY, p.wantX);
        const turn = (this.ball.owner === p ? 9 : 14) * dt;
        p.facing = turnTowards(p.facing, target, turn);
      }
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const sp = len(p.vx, p.vy);
    p.runPhase += sp * dt * 0.11;
    // limiti del campo
    const m = 4;
    const minX = p.isGK ? -6 : m;
    const maxX = p.isGK ? this.W + 6 : this.W - m;
    if (p.x < minX) {
      p.x = minX;
      p.vx = Math.max(0, p.vx);
    }
    if (p.x > maxX) {
      p.x = maxX;
      p.vx = Math.min(0, p.vx);
    }
    if (p.y < m) {
      p.y = m;
      p.vy = Math.max(0, p.vy);
    }
    if (p.y > this.H - m) {
      p.y = this.H - m;
      p.vy = Math.min(0, p.vy);
    }
    // gira intorno agli ostacoli e ai respingenti
    for (const o of [...(this.pitch.obstacles ?? []), ...(this.pitch.bumpers ?? [])]) {
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const d = Math.hypot(dx, dy);
      const min = o.r + PLAYER_R - 1;
      if (d < min && d > 1e-4) {
        const nx = dx / d;
        const ny = dy / d;
        p.x = o.x + nx * min;
        p.y = o.y + ny * min;
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          p.vx -= vn * nx;
          p.vy -= vn * ny;
        }
      }
    }
    // gira intorno a muri, auto e bancarelle
    for (const bl of this.pitch.blocks ?? []) {
      const q = pushOutOfBlock(bl, p.x, p.y, PLAYER_R - 1);
      if (q) {
        if (q.nx !== 0 && Math.sign(p.vx) === -q.nx) p.vx = 0;
        if (q.ny !== 0 && Math.sign(p.vy) === -q.ny) p.vy = 0;
        p.x = q.x;
        p.y = q.y;
      }
    }
    if (p === this.ball.owner) p.holdT += dt;
  }

  private separatePlayers() {
    const ps = this.players;
    const minD = PLAYER_R * 2;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i];
        const b = ps[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD * minD && d2 > 1e-4) {
          const d = Math.sqrt(d2);
          const push = (minD - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  /** Scivolata: chi la fa può rubare palla o far cadere l'avversario. */
  private slideHits(p: Player) {
    const b = this.ball;
    if (p.stateT > 0.4) return;
    const owner = b.owner;
    if (owner && owner.team !== p.team && !(owner.isGK && this.inOwnBox(owner.team, owner.x, owner.y))) {
      if (owner.spKind === 'tornado' && owner.spT > 0) return;
      if (dist(p, b) < 11 || dist(p, owner) < 12) {
        const ratio = duelRatio(p.def.stats, owner.def.stats) * 0.82;
        const won = this.rng.chance(clamp(0.55 + ratio * 0.3, 0.4, 0.95));
        this.events.push({ type: 'tackle', x: b.x, y: b.y, won, team: p.team, idx: p.idx });
        if (!won && this.cfg.fouls && dist(p, owner) < 12) {
          if (!this.realRules) {
            this.foul(p, owner);
            return;
          }
          // regole realistiche: dipende da come entra (da dietro è quasi sempre fallo)
          const c = Math.cos(p.facing - owner.facing);
          const behind = c > 0.4;
          const front = c < -0.4;
          if (this.rng.chance(behind ? 0.8 : front ? 0.3 : 0.45)) {
            this.foul(p, owner, behind ? 0.9 : front ? 0.4 : 0.55);
            return;
          }
        }
        if (won && this.realRules && this.cfg.fouls && Math.cos(p.facing - owner.facing) > 0.6 && this.rng.chance(0.2)) {
          // prende prima l'uomo e poi la palla
          this.foul(p, owner, 0.6);
          return;
        }
        if (!won && !this.cfg.fouls && this.cfg.penaltyKicks && dist(p, owner) < 12 && this.penaltyFoul(p, owner)) return;
        if (won) {
          b.owner = null;
          const deepDef = this.toTeamX(p.team, b.x) < 0.34;
          const dir = deepDef
            ? this.safeClearDir(p.team, b.x, b.y) + this.rng.range(-0.32, 0.32)
            : p.facing + this.rng.range(-0.6, 0.6);
          const out = this.dirOf(p.team);
          const pvx = deepDef && p.vx * out < 0 ? 0 : p.vx * 0.3;
          if (deepDef && this.toTeamX(p.team, b.x) < 0.05) {
            b.x = p.team === 0 ? Math.max(b.x, 8) : Math.min(b.x, this.W - 8);
          }
          b.vx = Math.cos(dir) * (deepDef ? 240 : 200) + pvx;
          b.vy = Math.sin(dir) * (deepDef ? 240 : 200) + p.vy * 0.3;
          b.vz = 60;
          b.lastTouch = p;
          b.passTarget = null;
          owner.setState('stun', 0);
          owner.pickupCd = 0.6;
          this.stats.tackles[p.team]++;
          this.chain[owner.team] = 0;
          this.addSuper(p.team, 0.14);
          this.addEnergy(p, 0.2);
        }
        p.stateT = Math.max(p.stateT, 0.4);
      }
    } else if (!owner && b.z < 10 && dist(p, b) < 10 && p.kickCd <= 0) {
      // tocca una palla libera: se vicino alla propria porta la spazza via in sicurezza
      const deepDef = this.toTeamX(p.team, b.x) < 0.34;
      const dir = deepDef ? this.safeClearDir(p.team, b.x, b.y) + this.rng.range(-0.25, 0.25) : p.facing;
      const out = this.dirOf(p.team);
      const pvx = deepDef && p.vx * out < 0 ? 0 : p.vx * 0.2;
      b.vx = Math.cos(dir) * 230 + pvx;
      b.vy = Math.sin(dir) * 230 + p.vy * 0.2;
      b.vz = 40;
      b.lastTouch = p;
      b.passTarget = null;
      b.isShot = false;
      p.kickCd = 0.3;
    }
  }

  /** Contrasto "in piedi": un difensore che pressa può soffiare la palla. */
  private handleSteals(dt: number) {
    const b = this.ball;
    const owner = b.owner;
    if (!owner) return;
    if (owner.isGK && this.inOwnBox(owner.team, owner.x, owner.y)) return;
    if (owner.spKind === 'tornado' && owner.spT > 0) return;
    for (const p of this.teams[owner.team === 0 ? 1 : 0]) {
      if (!p.canAct || p.pickupCd > 0) continue;
      if (p.isGK && this.inOwnBox(p.team, b.x, b.y)) continue; // il portiere usa keeperContact in area
      const d = dist(p, b);
      if (d > 10) continue;
      const rate = this.isHuman(p) ? 1.6 : 1.1 * this.diff[p.team].steal;
      const chance = rate * duelRatio(p.def.stats, owner.def.stats) * dt * 2.2;
      if (this.rng.chance(chance)) {
        if (this.boxFoul(p, owner)) return;
        if (this.realRules && this.cfg.fouls && Math.cos(p.facing - owner.facing) > 0.5 && this.rng.chance(0.14)) {
          // trattenuta o spinta da dietro
          this.foul(p, owner, 0.25);
          return;
        }
        const out = this.dirOf(p.team);
        const deep = this.toTeamX(p.team, b.x) < 0.22;
        owner.pickupCd = 0.7;
        owner.setState('stun', 0.15);
        this.events.push({ type: 'steal', x: b.x, y: b.y, team: p.team, idx: p.idx });
        this.stats.tackles[p.team]++;
        this.chain[owner.team] = 0;
        this.addSuper(p.team, 0.1);
        this.addEnergy(p, 0.16);
        // vicino alla linea di porta: niente autogol girando all'indietro, spazza o ruota verso fuori
        if (deep && !this.isHuman(p) && this.toTeamX(p.team, b.x) < 0.1 && Math.abs(b.y - this.H / 2) < this.pitch.goalWidth * 0.7) {
          const dir = this.safeClearDir(p.team, b.x, b.y) + this.rng.range(-0.28, 0.28);
          this.kickBall(p, dir, 255, 70, 0);
          b.x = p.team === 0 ? Math.max(b.x, 8) : Math.min(b.x, this.W - 8);
          return;
        }
        b.owner = p;
        b.lastTouch = p;
        p.holdT = 0;
        if (deep) {
          if (Math.cos(p.facing) * out < 0.2) p.facing = this.safeClearDir(p.team, p.x, p.y);
          if (p.vx * out < 0) p.vx = 0;
          b.x = p.team === 0 ? Math.max(b.x, 7) : Math.min(b.x, this.W - 7);
        }
        return;
      }
    }
  }

  private syncOwnedBall() {
    const b = this.ball;
    const o = b.owner;
    if (!o) return;
    const off = 7 + Math.sin(o.runPhase * 2) * 1.6 * Math.min(1, len(o.vx, o.vy) / 80);
    b.x = o.x + Math.cos(o.facing) * off;
    b.y = o.y + Math.sin(o.facing) * off + 1;
    b.z = 0;
    b.vx = o.vx;
    b.vy = o.vy;
    b.vz = 0;
    b.roll += len(o.vx, o.vy) * 0.016;
    b.touchFrom = { x: o.x, y: o.y, by: o };
    // né dentro muri, auto e bancarelle
    for (const bl of this.pitch.blocks ?? []) {
      const q = pushOutOfBlock(bl, b.x, b.y, BALL_R + 0.5);
      if (q) {
        b.x = q.x;
        b.y = q.y;
      }
    }
    // la palla al piede non entra nella fontana o nei respingenti: scivola sul bordo
    for (const ob of [...(this.pitch.obstacles ?? []), ...(this.pitch.bumpers ?? [])]) {
      const dx = b.x - ob.x;
      const dy = b.y - ob.y;
      const d = Math.hypot(dx, dy);
      const min = ob.r + BALL_R + 0.5;
      if (d < min && d > 1e-4) {
        b.x = ob.x + (dx / d) * min;
        b.y = ob.y + (dy / d) * min;
      }
    }
  }

  // ---------- palla ----------
  updateBallPhysics(dt: number) {
    const b = this.ball;
    if (b.owner) {
      b.special = null;
      this.syncOwnedBall();
      // la palla non esce dal campo mentre si dribbla
      b.x = clamp(b.x, BALL_R, this.W - BALL_R);
      b.y = clamp(b.y, BALL_R, this.H - BALL_R);
      return;
    }
    // sotto-passi per evitare che la palla "salti" i pali
    const steps = Math.max(1, Math.ceil((b.speed * dt) / 4));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.ballStep(h);
      if (this.phase !== 'play' && this.phase !== 'goal' && this.phase !== 'end') break;
    }
  }

  private ballStep(dt: number) {
    const b = this.ball;
    // supermosse in volo
    if (b.special) {
      b.special.t += dt;
      if (b.special.t > 2.2 || (!b.superShot && b.special.id !== 'arcobaleno')) b.special = null;
      else if (b.special.id === 'fulmine') {
        // zigzag: accelerazione laterale che cambia verso ogni 0.15 s
        const s = b.speed;
        if (s > 1) {
          const k = Math.floor(b.special.t / 0.15) % 2 ? 1 : -1;
          b.vx += (-b.vy / s) * 1500 * k * dt;
          b.vy += (b.vx / s) * 1500 * k * dt;
        }
      }
    }
    // effetto
    if (b.spin !== 0) {
      const s = b.speed;
      if (s > 1) {
        b.vx += (-b.vy / s) * b.spin * dt;
        b.vy += (b.vx / s) * b.spin * dt;
      }
      b.spin *= Math.exp(-1.6 * dt);
    }
    // vento
    if (this.pitch.wind && b.z > 1) {
      b.vx += this.wind.x * dt;
      b.vy += this.wind.y * dt;
    }
    // pendenza e onde: solo con la palla a terra e libera
    if (b.z <= 0.5 && !b.owner) {
      if (this.pitch.slope) b.vy += this.pitch.slope * dt;
      if (this.wave > 0) b.vy += this.waveDir * 260 * this.wavePush * dt;
    }
    // calamita: attira la palla libera (non durante un tiro in porta) verso la squadra
    if (!b.owner && !b.isShot && this.phase === 'play') {
      for (const t of [0, 1] as const) {
        if (this.magnet[t] <= 0) continue;
        let pullTo: Player | null = null;
        let bestD = 175;
        for (const p of this.teams[t]) {
          if (p.isGK || p.out > 0 || !p.canAct) continue;
          const d = dist(p, b);
          if (d < bestD && d > 4) {
            bestD = d;
            pullTo = p;
          }
        }
        if (pullTo) {
          const n = norm(pullTo.x - b.x, pullTo.y - b.y);
          const pull = 300 * (1 - bestD / 195);
          b.vx += n.x * pull * dt;
          b.vy += n.y * pull * dt;
        }
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.z > 0) {
      b.vz -= GRAVITY * (this.pitch.gravity ?? 1) * dt;
      const air = Math.exp(-0.15 * dt);
      b.vx *= air;
      b.vy *= air;
    }
    if (b.z <= 0) {
      b.z = 0;
      const mudNow = this.inMud(b.x, b.y);
      const bounceK = mudNow ? 0.2 : b.giant ? Math.max(0.84, this.pitch.ballBounce) : this.pitch.ballBounce;
      if (b.vz < -40) {
        b.vz = -b.vz * bounceK;
        if (b.vz > 25) this.events.push({ type: 'bounce', x: b.x, y: b.y, power: b.vz });
      } else b.vz = 0;
      if (b.vz === 0) {
        const mudMult = mudNow ? 2.8 : 1;
        const k = 0.95 * this.pitch.ballFriction * mudMult;
        const f = Math.exp(-k * dt);
        b.vx *= f;
        b.vy *= f;
        const s = b.speed;
        const lin = 30 * this.pitch.ballFriction * mudMult * dt;
        if (s <= lin) {
          b.vx = b.vy = 0;
        } else {
          b.vx -= (b.vx / s) * lin;
          b.vy -= (b.vy / s) * lin;
        }
      }
    }
    b.roll += b.speed * dt * 0.25;
    // tunnel: palla rasoterra veloce che passa tra le gambe di un avversario
    const lt = b.lastTouch;
    if (!b.owner && lt && !this.tunnelCand && b.z < 3 && b.speed > 140) {
      for (const o of this.teams[lt.team === 0 ? 1 : 0]) {
        if (o.isGK || o.out > 0) continue;
        if (Math.abs(b.x - o.x) < 3 && Math.abs(b.y - o.y) < 3) {
          this.tunnelCand = { team: lt.team, opp: o.id, by: lt };
          o.pickupCd = Math.max(o.pickupCd, 0.25);
          break;
        }
      }
    }
    if (b.speed < 120) {
      b.isShot = false;
      if (b.speed < 60) {
        b.fire = false;
        b.superShot = false;
      }
    }
    this.ballCollisions();
  }

  private ballCollisions() {
    const b = this.ball;
    const W = this.W;
    const H = this.H;
    const r = BALL_R;
    const wb = this.pitch.wallBounce;
    // fontane e statue
    for (const o of this.pitch.obstacles ?? []) {
      if (b.z >= o.h) continue;
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const d = Math.hypot(dx, dy);
      const min = o.r + r;
      if (d < min && d > 1e-4) {
        const nx = dx / d;
        const ny = dy / d;
        b.x = o.x + nx * min;
        b.y = o.y + ny * min;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + 0.75) * vn * nx;
          b.vy -= (1 + 0.75) * vn * ny;
          if (-vn > 60) this.events.push({ type: 'wall', x: b.x, y: b.y, power: -vn });
          if (b.shotFrom) b.banked = true;
          b.isShot = false;
          b.passTarget = null;
        }
        if (b.owner) b.owner.holdT = 0;
      }
    }
    // muri, auto, bancarelle e pilastri dei campetti di strada
    for (const bl of this.pitch.blocks ?? []) {
      if (b.z >= bl.z) continue;
      const q = pushOutOfBlock(bl, b.x, b.y, r);
      if (!q) continue;
      b.x = q.x;
      b.y = q.y;
      const vn = b.vx * q.nx + b.vy * q.ny;
      if (vn < 0) {
        b.vx -= (1 + wb) * vn * q.nx;
        b.vy -= (1 + wb) * vn * q.ny;
        this.wallHit(-vn);
      }
    }
    // respingenti elastici stile flipper
    for (const bm of this.pitch.bumpers ?? []) {
      if (b.z >= 22) continue;
      const dx = b.x - bm.x;
      const dy = b.y - bm.y;
      const d = Math.hypot(dx, dy);
      const min = bm.r + r;
      if (d < min && d > 1e-4) {
        const nx = dx / d;
        const ny = dy / d;
        b.x = bm.x + nx * (min + 1);
        b.y = bm.y + ny * (min + 1);
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + bm.boost) * vn * nx;
          b.vy -= (1 + bm.boost) * vn * ny;
        }
        const sp = b.speed;
        if (sp < 250) {
          b.vx = nx * 260;
          b.vy = ny * 260;
        } else if (sp > 620) {
          b.vx = (b.vx / sp) * 620;
          b.vy = (b.vy / sp) * 620;
        }
        b.vz = Math.max(b.vz, 35);
        if (b.shotFrom) b.banked = true;
        b.isShot = false;
        b.passTarget = null;
        this.events.push({ type: 'bumper', x: bm.x, y: bm.y, power: Math.max(180, -vn) });
      }
    }
    const inMouth = b.y > this.goalTop + r && b.y < this.goalBottom - r;
    const underBar = b.z < CROSSBAR;
    // muro (power-up) davanti alla porta
    for (const t of [0, 1] as const) {
      if (this.wall[t] <= 0) continue;
      const wx = t === 0 ? 10 : W - 10;
      const dir = t === 0 ? -1 : 1; // la palla che va verso la porta di t
      if (b.y > this.goalTop - 14 && b.y < this.goalBottom + 14 && b.z < 34) {
        if (dir < 0 && b.x < wx + r && b.x > wx - 8 && b.vx < 0) {
          b.x = wx + r;
          b.vx = -b.vx * 0.8;
          this.events.push({ type: 'wall', x: b.x, y: b.y, power: Math.abs(b.vx) });
          b.isShot = false;
        } else if (dir > 0 && b.x > wx - r && b.x < wx + 8 && b.vx > 0) {
          b.x = wx - r;
          b.vx = -b.vx * 0.8;
          this.events.push({ type: 'wall', x: b.x, y: b.y, power: Math.abs(b.vx) });
          b.isShot = false;
        }
      }
    }

    // pali
    for (const gx of [0, W]) {
      for (const gy of [this.goalTop, this.goalBottom]) {
        const dx = b.x - gx;
        const dy = b.y - gy;
        const d = len(dx, dy);
        if (d < r + 2 && b.z < CROSSBAR + 2) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) {
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
            b.vx *= 0.7;
            b.vy *= 0.7;
            this.events.push({ type: 'post', x: gx, y: gy });
            b.isShot = false;
          }
          b.x = gx + nx * (r + 2);
          b.y = gy + ny * (r + 2);
        }
      }
    }

    // regole realistiche: palla fuori dal campo = rimessa, angolo o rinvio
    if (this.outOfPlay && this.phase === 'play') {
      const lt = b.lastTouch;
      if (b.y < -r || b.y > H + r) {
        startRestart(this, 'rimessa', lt ? (lt.team === 0 ? 1 : 0) : 0, b.x, b.y);
        return;
      }
      const mouth = b.y > this.goalTop && b.y < this.goalBottom;
      if ((b.x < 0 || b.x > W) && !(mouth && underBar)) {
        const defTeam: 0 | 1 = b.x < 0 ? 0 : 1;
        if (lt && lt.team === defTeam) startRestart(this, 'angolo', defTeam === 0 ? 1 : 0, b.x, b.y);
        else startRestart(this, 'rinvio', defTeam, b.x, b.y);
        return;
      }
    }

    // dentro la porta: rete
    const insideLeft = b.x < 0 && b.y > this.goalTop && b.y < this.goalBottom;
    const insideRight = b.x > W && b.y > this.goalTop && b.y < this.goalBottom;
    if (insideLeft || insideRight) {
      if (this.phase === 'play' && b.z < CROSSBAR) {
        if (insideLeft && b.x < -r) this.scoreGoal(1);
        else if (insideRight && b.x > W + r) this.scoreGoal(0);
      }
      const back = insideLeft ? -GOAL_DEPTH : W + GOAL_DEPTH;
      if (insideLeft && b.x < back + r) {
        b.x = back + r;
        b.vx = Math.abs(b.vx) * 0.15;
        b.vy *= 0.5;
      }
      if (insideRight && b.x > back - r) {
        b.x = back - r;
        b.vx = -Math.abs(b.vx) * 0.15;
        b.vy *= 0.5;
      }
      if (b.y < this.goalTop + r) {
        b.y = this.goalTop + r;
        b.vy = Math.abs(b.vy) * 0.2;
      }
      if (b.y > this.goalBottom - r) {
        b.y = this.goalBottom - r;
        b.vy = -Math.abs(b.vy) * 0.2;
      }
      if (b.z > CROSSBAR - 4) {
        b.z = CROSSBAR - 4;
        b.vz = -Math.abs(b.vz) * 0.3;
      }
      return;
    }

    // sponde laterali e di fondo (con le regole realistiche la palla esce: niente sponde in gioco)
    if (this.outOfPlay && this.phase === 'play') return;
    if (b.x < r && !(inMouth && underBar)) {
      b.x = r;
      if (b.vx < 0) {
        b.vx = -b.vx * wb;
        this.wallHit(Math.abs(b.vx));
      }
    }
    if (b.x > W - r && !(inMouth && underBar)) {
      b.x = W - r;
      if (b.vx > 0) {
        b.vx = -b.vx * wb;
        this.wallHit(Math.abs(b.vx));
      }
    }
    if (b.y < r) {
      b.y = r;
      if (b.vy < 0) {
        b.vy = -b.vy * wb;
        this.wallHit(Math.abs(b.vy));
      }
    }
    if (b.y > H - r) {
      b.y = H - r;
      if (b.vy > 0) {
        b.vy = -b.vy * wb;
        this.wallHit(Math.abs(b.vy));
      }
    }
  }

  private wallHit(power: number) {
    const b = this.ball;
    if (b.isShot || b.shotFrom) b.banked = true;
    b.isShot = false;
    b.passTarget = null;
    if (power > 60) this.events.push({ type: 'wall', x: b.x, y: b.y, power });
  }

  private handleBallPickup() {
    const b = this.ball;
    if (b.owner || this.phase !== 'play') return;
    let best: Player | null = null;
    let bestD = 11;
    for (const p of this.players) {
      if (!p.canAct || p.kickCd > 0 || p.pickupCd > 0) continue;
      // il portiere ha la sua logica di parata/presa; quello umano fuori area gioca coi piedi
      if (p.isGK && !(this.isHuman(p) && !this.inOwnBox(p.team, p.x, p.y))) continue;
      const reach = b.z < 14;
      if (!reach) continue;
      const d = dist(p, b);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return;
    const p = best;
    const s = b.speed;
    const friendly = b.lastTouch && b.lastTouch.team === p.team;
    const intended = b.passTarget === p;
    // controllo di palle veloci
    const limit = (intended ? 520 : friendly ? 420 : 340) * p.def.stats.control;
    if (s > limit && !(b.fire && p.team !== b.lastTouch?.team)) {
      if (s > limit) {
        // respinta (deviazione): vicino alla propria porta devia sempre lontano dallo specchio
        const deepDef = this.toTeamX(p.team, b.x) < 0.26;
        const a = deepDef
          ? this.safeClearDir(p.team, b.x, b.y) + this.rng.range(-0.35, 0.35)
          : Math.atan2(b.vy, b.vx) + this.rng.range(-1.2, 1.2);
        const ns = s * 0.4;
        b.vx = Math.cos(a) * ns;
        b.vy = Math.sin(a) * ns;
        b.vz = 50;
        b.lastTouch = p;
        b.isShot = false;
        b.passTarget = null;
        p.kickCd = 0.2;
        this.events.push({ type: 'bounce', x: b.x, y: b.y, power: 80 });
        return;
      }
    }
    if (b.fire && b.lastTouch && b.lastTouch.team !== p.team) {
      // un tiro di fuoco travolge chi lo intercetta
      p.setState('stun', 0);
      p.vx = b.vx * 0.3;
      p.vy = b.vy * 0.3;
      b.vx *= 0.75;
      b.vy *= 0.75;
      p.pickupCd = 0.6;
      this.events.push({ type: 'bounce', x: b.x, y: b.y, power: 120 });
      return;
    }
    const prev = b.lastTouch;
    if (prev && prev !== p && prev.team === p.team && b.passTarget) {
      this.addSuper(p.team, b.through ? 0.12 : 0.08);
      this.addEnergy(prev, b.through ? 0.18 : 0.12);
      this.chainPass(prev, p);
    } else if (!prev || prev.team !== p.team) {
      this.chain = [0, 0];
    }
    b.through = null;
    // tunnel riuscito: la palla è passata tra le gambe e la riprende la stessa squadra
    const tc = this.tunnelCand;
    this.tunnelCand = null;
    if (tc && tc.team === p.team) this.trick('tunnel', tc.by, b.x, b.y);
    p.dribCand = -1;
    b.owner = p;
    b.lastTouch = p;
    b.passTarget = null;
    b.isShot = false;
    b.fire = false;
    b.superShot = false;
    b.giant = false;
    b.volley = null;
    b.spin = 0;
    p.holdT = 0;
    if (s > 30) p.facing = Math.atan2(p.y - b.y, p.x - b.x) + Math.PI; // si gira verso la palla
    if (!this.isHuman(p)) {
      // l'IA guarda verso la porta avversaria dopo lo stop
      if (!this.isHuman(p)) p.facing = Math.atan2(this.H / 2 - p.y, this.oppGoalX(p.team) - p.x);
    } else if (this.toTeamX(p.team, b.x) < 0.14) {
      const out = this.dirOf(p.team);
      if (Math.cos(p.facing) * out < 0) p.facing = this.safeClearDir(p.team, p.x, p.y);
      if (p.vx * out < 0) p.vx = 0;
    }
  }

  // ---------- portiere (contatto con la palla) ----------
  /** Il portiere prova a fermare la palla (anche a tu per tu sull'attaccante): chiamata da aiGoalkeeper. */
  keeperContact(gk: Player) {
    const b = this.ball;
    if (gk.saveCd > 0 || gk.kickCd > 0) return;
    const umano = this.isHuman(gk);
    const pietra = umano && gk.spKind === 'pietra' && gk.spT > 0;
    const doti = gk.def.portiere;
    const diving = gk.state === 'dive';
    if (b.owner) {
      // duello a tu per tu: se l'attaccante è a contatto diretto, il portiere esce basso e toglie la palla
      const att = b.owner;
      if (att.team === gk.team || att.isGK) return;
      const reach1v1 = (diving ? 14 : 11) + (doti?.uscite ?? 0) * 0.5 + (pietra ? 3 : 0);
      if (dist(gk, b) > reach1v1 && dist(gk, att) > reach1v1 + 1) return;
      const kp = gk.def.stats.keeping * this.diff[gk.team].keeper;
      const ctrl = att.def.stats.control;
      const winProb = clamp(0.68 * (kp / (ctrl * 0.8 + 0.2)), 0.36, 0.92);
      const uscita = umano ? (diving ? 0.12 : 0.02) + (doti?.uscite ?? 0) * 0.035 : 0;
      if (!pietra && !this.rng.chance(Math.min(0.96, winProb + uscita))) {
        gk.saveCd = 0.5; // l'attaccante riesce a saltarlo per un attimo
        return;
      }
      gk.saveCd = 0.4;
      att.pickupCd = 0.7;
      att.setState('stun', 0);
      if (this.rng.chance(clamp(0.55 * kp, 0.25, 0.85)) && !this.fireShot[att.team]) {
        this.keeperCatch(gk);
        this.events.push({ type: 'save', x: b.x, y: b.y, catch: true, team: gk.team, idx: gk.idx });
      } else {
        const clear = this.safeClearDir(gk.team, b.x, b.y) + this.rng.range(-0.34, 0.34);
        const ns = this.rng.range(210, 275);
        b.owner = null;
        b.vx = Math.cos(clear) * ns;
        b.vy = Math.sin(clear) * ns;
        b.vz = this.rng.range(45, 90);
        b.lastTouch = gk;
        b.isShot = false;
        b.fire = false;
        b.superShot = false;
        b.volley = null;
        b.spin = 0;
        b.passTarget = null;
        gk.kickCd = 0.35;
        this.events.push({ type: 'save', x: b.x, y: b.y, catch: false, team: gk.team, idx: gk.idx });
      }
      return;
    }

    const reach = (diving ? 13 : 9) + (umano ? 1 + (diving ? (doti?.tuffo ?? 0) * 0.6 : 0) : 0) + (pietra ? 5 : 0);
    if (b.z > (diving ? 30 : 24)) return;
    const d = dist(gk, b);
    if (d > reach) return;
    gk.saveCd = 0.35;
    const s = b.speed;
    const shotFromOpp = b.lastTouch && b.lastTouch.team !== gk.team;
    const kp = gk.def.stats.keeping * this.diff[gk.team].keeper;
    if (shotFromOpp && s > 200) {
      // probabilità di parare
      // Mano di Pietra: con energia piena il portiere ferma da solo il tiro pericoloso
      if (pietra || ((b.superShot || b.fire || s > 380) && !umano && tryStoneHand(this, gk))) {
        this.keeperCatch(gk);
        this.events.push({ type: 'save', x: b.x, y: b.y, catch: true, team: gk.team, idx: gk.idx });
        return;
      }
      let p = clamp(1.05 - (s - 200) / 900, 0.35, 0.95) * kp;
      // da lontano il portiere vede partire il tiro; un tiro forte da vicino è quasi imparabile
      const from = b.shotFrom;
      if (from) {
        const shotD = len(from.x - this.ownGoalX(gk.team), from.y - this.H / 2);
        p *= clamp(0.86 + shotD / 1100, 0.88, 1.14);
        if (shotD < 140 && s > 360) p *= 0.86;
      }
      // tiro sul palo: anche se ci arriva con la punta delle dita, è più difficile tenerlo fuori
      const corner = Math.abs(b.y - this.H / 2) / (this.pitch.goalWidth / 2);
      if (corner > 0.62) p *= 1 - Math.min(0.2, (corner - 0.62) * 0.55);
      if (b.superShot) p *= 0.45;
      if (b.special?.id === 'gemello') p *= 0.7;
      if (b.fire) p *= 0.6;
      if (b.giant) p *= 0.72;
      // il tempismo è del giocatore: se ci arriva, soprattutto in tuffo, la prende più spesso
      if (umano) p = p * 1.06 + (diving ? 0.15 : 0.03);
      if (!this.rng.chance(clamp(p, 0.1, 0.97))) {
        gk.saveCd = 1;
        return; // battuto!
      }
      if (b.isShot && b.lastTouch?.team === this.humanTeam) this.osserva(0.4, b.y, b.banked, !!from && Math.abs(from.x - this.ownGoalX(gk.team)) > 330);
      const canCatch = !b.fire && !b.superShot && !b.giant && s < (umano ? 390 : 330) * kp;
      if (canCatch) {
        this.keeperCatch(gk);
        this.addEnergy(gk, 0.35);
        this.events.push({ type: 'save', x: b.x, y: b.y, catch: true, team: gk.team, idx: gk.idx });
      } else {
        this.addEnergy(gk, 0.3);
        // respinta sempre verso l'esterno dell'area, mai verso la porta
        const a = this.safeClearDir(gk.team, b.x, b.y) + this.rng.range(-0.36, 0.36);
        const ns = s * this.rng.range(0.32, 0.5);
        b.vx = Math.cos(a) * ns;
        b.vy = Math.sin(a) * ns;
        b.vz = this.rng.range(40, 110);
        b.lastTouch = gk;
        b.isShot = false;
        b.fire = false;
        b.superShot = false;
        b.spin = 0;
        b.passTarget = null;
        gk.kickCd = 0.4;
        this.events.push({ type: 'save', x: b.x, y: b.y, catch: false, team: gk.team, idx: gk.idx });
      }
      return;
    }
    // palla lenta o retropassaggio: la prende
    this.keeperCatch(gk);
  }

  private keeperCatch(gk: Player) {
    const b = this.ball;
    b.owner = gk;
    b.lastTouch = gk;
    b.stop();
    b.fire = b.superShot = b.giant = b.isShot = false;
    b.volley = null;
    b.passTarget = null;
    gk.holdT = 0;
    gk.facing = gk.team === 0 ? 0 : Math.PI;
  }

  // ---------- vento e power-up ----------
  private updateWind(dt: number) {
    if (!this.pitch.wind) return;
    this.windT -= dt;
    if (this.windT <= 0) {
      this.windT = this.rng.range(9, 15);
      const a = this.rng.range(0, Math.PI * 2);
      const m = this.rng.range(40, 110) * (this.pitch.windPower ?? 1);
      this.wind = { x: Math.cos(a) * m, y: Math.sin(a) * m };
    }
  }

  // ---------- stile ----------
  private trick(kind: 'dribbling' | 'tunnel' | 'lontano' | 'sponda' | 'volo' | 'rovesciata', by: Player, x: number, y: number) {
    const team = by.team;
    const name = by.def.name;
    const pts = kind === 'rovesciata' ? 3 : kind === 'dribbling' ? 1 : 2;
    this.stylePoints[team] += pts;
    this.style[team] += pts * 0.12;
    this.events.push({ type: 'trick', kind, team, x, y, name, idx: by.idx });
    this.addEnergy(by, kind === 'dribbling' || kind === 'tunnel' ? 0.2 : 0.12);
    if (this.style[team] >= 1) {
      this.style[team] = 0;
      this.addSuper(team, 0.5);
      this.events.push({ type: 'showtime', team });
    }
  }

  /** Dribbling: chi ha palla supera un avversario che gli stava davanti. */
  private checkDribble(p: Player) {
    if (this.ball.owner !== p || this.phase !== 'play') return;
    const fx = Math.cos(p.facing);
    const fy = Math.sin(p.facing);
    if (p.dribCand >= 0) {
      const o = this.players[p.dribCand];
      const ahead = (o.x - p.x) * fx + (o.y - p.y) * fy;
      const d = dist(o, p);
      if (ahead < -6 && d > 16 && d < 40) {
        p.dribCand = -2; // uno per possesso
        this.trick('dribbling', p, p.x, p.y);
      } else if (d > 60) p.dribCand = -1;
      return;
    }
    if (p.dribCand === -2) return;
    for (const o of this.teams[p.team === 0 ? 1 : 0]) {
      if (o.isGK || o.out > 0 || !o.canAct) continue;
      const d = dist(o, p);
      const ahead = (o.x - p.x) * fx + (o.y - p.y) * fy;
      // l'avversario deve venirgli incontro, non essere solo vicino
      const facingMe = Math.cos(o.facing - Math.atan2(p.y - o.y, p.x - o.x)) > 0.5;
      if (d < 16 && ahead > 4 && facingMe && p.holdT > 0.3) {
        p.dribCand = o.id;
        return;
      }
    }
  }

  // ---------- falli ----------
  /**
   * Fallo. `sev` (0..1, solo regole realistiche) dice quanto è stato duro: decide cartellini
   * e infortuni; fermare chi va da solo verso la porta (chiara occasione) costa il rosso.
   */
  private foul(by: Player, victim: Player, sev?: number) {
    const b = this.ball;
    // da dietro è più grave
    const behind = Math.cos(by.facing - victim.facing) > 0.4;
    let card: 'none' | 'yellow' | 'red' = 'none';
    let injury: boolean;
    if (sev === undefined) {
      if (this.rng.chance(behind ? 0.08 : 0.02)) card = 'red';
      else if (this.rng.chance(behind ? 0.6 : 0.3)) card = by.yellows >= 1 ? 'red' : 'yellow';
      injury = this.rng.chance(behind ? 0.3 : 0.12);
    } else {
      if (this.stats.fouls) this.stats.fouls[by.team]++;
      if (sev >= 0.5 && this.lastManFoul(by, victim) && this.rng.chance(0.5)) card = 'red';
      else if (this.rng.chance(sev >= 0.85 ? 0.1 : 0.01)) card = 'red';
      else if (this.rng.chance(clamp(sev * 0.75, 0.05, 0.8))) card = by.yellows >= 1 ? 'red' : 'yellow';
      injury = this.rng.chance(sev * 0.25);
    }
    // chi è controllato da solo (Diventa un mito) non viene espulso
    if (card === 'red' && this.locked && this.isHuman(by)) card = 'yellow';
    if (card === 'yellow') by.yellows++;
    if (injury) victim.injured = true;
    this.events.push({ type: 'foul', x: victim.x, y: victim.y, team: by.team, by: by.def.name, byIdx: by.idx, victim: victim.def.name, card, injury });
    this.events.push({ type: 'whistle', kind: 'kickoff' });
    if (card === 'red') {
      by.out = 30;
      by.yellows = 0;
      if (this.isHuman(by)) this.switchToBest(true);
    }
    // punizione: palla alla vittima, avversari a distanza
    by.setState('stun', 0);
    victim.setState('run');
    b.stop();
    b.owner = victim;
    b.lastTouch = victim;
    b.passTarget = null;
    b.isShot = b.fire = b.superShot = false;
    b.volley = null;
    victim.holdT = 0;
    for (const o of this.teams[by.team]) {
      const d = dist(o, victim);
      if (d < 50 && d > 1e-3) {
        o.x = victim.x + ((o.x - victim.x) / d) * 50;
        o.y = victim.y + ((o.y - victim.y) / d) * 50;
        o.x = clamp(o.x, 4, this.W - 4);
        o.y = clamp(o.y, 4, this.H - 4);
      }
    }
    if (this.isHumanTeam(victim.team) && !this.locked) this.setHumanFor(victim.team, victim.idx);
    // in area: calcio di rigore
    if (this.inOwnBox(by.team, victim.x, victim.y) && !victim.isGK) {
      this.setupPenalty(victim, by.team);
      return;
    }
    // vicino alla porta: punizione da calciare
    const gx = this.oppGoalX(victim.team);
    if (Math.abs(gx - victim.x) < FREEKICK_RANGE * this.S && Math.abs(victim.y - this.H / 2) < 190 && Math.abs(gx - victim.x) > 70) {
      this.setupFreeKick(victim, by.team);
    } else if (this.realRules) {
      // regole realistiche: punizione da battere a piacere (passaggio o lancio)
      startRestart(this, 'punizione', victim.team, victim.x, victim.y, victim);
    }
  }

  /** Il fallo ferma un attaccante lanciato verso la porta senza altri difensori davanti. */
  private lastManFoul(by: Player, victim: Player): boolean {
    if (this.toTeamX(victim.team, victim.x) < 0.62) return false;
    const gx = this.oppGoalX(victim.team);
    return !this.teams[by.team].some((d) => d !== by && !d.isGK && d.out <= 0 && Math.abs(d.x - gx) < Math.abs(victim.x - gx));
  }

  // ---------- calci di rigore ----------
  /** Con i falli spenti: scivolata da dietro in area sul portatore = rigore (niente cartellini). */
  private penaltyFoul(by: Player, victim: Player): boolean {
    if (victim.isGK || !this.inOwnBox(by.team, victim.x, victim.y)) return false;
    const behind = Math.cos(by.facing - victim.facing) > 0.4;
    if (!behind || !this.rng.chance(0.65)) return false;
    this.events.push({ type: 'foul', x: victim.x, y: victim.y, team: by.team, by: by.def.name, byIdx: by.idx, victim: victim.def.name, card: 'none', injury: false });
    by.setState('stun', 0);
    this.setupPenalty(victim, by.team);
    return true;
  }

  /** Contrasto in piedi nella propria area: a volte è fallo da rigore (con falli o rigori attivi). */
  private boxFoul(by: Player, victim: Player): boolean {
    if (!this.cfg.fouls && !this.cfg.penaltyKicks) return false;
    if (victim.isGK || !this.inOwnBox(by.team, victim.x, victim.y)) return false;
    const behind = Math.cos(by.facing - victim.facing) > 0.4;
    if (!this.rng.chance(behind ? 0.7 : 0.35)) return false;
    if (this.cfg.fouls) {
      this.foul(by, victim, this.realRules ? (behind ? 0.6 : 0.35) : undefined);
      return true;
    }
    this.events.push({ type: 'foul', x: victim.x, y: victim.y, team: by.team, by: by.def.name, byIdx: by.idx, victim: victim.def.name, card: 'none', injury: false });
    by.setState('stun', 0);
    this.setupPenalty(victim, by.team);
    return true;
  }

  /** Mette tutti in posizione per il rigore: palla sul dischetto, portiere sulla linea, gli altri fuori area. */
  setupPenalty(taker: Player, defTeam: 0 | 1) {
    const b = this.ball;
    const gx = this.oppGoalX(taker.team);
    const dir = gx > this.W / 2 ? 1 : -1;
    const sx = gx - dir * PENALTY_SPOT;
    const sy = this.H / 2;
    const keeper = this.teams[defTeam].find((p) => p.isGK) ?? this.teams[defTeam][0];
    b.stop();
    b.owner = null;
    b.x = sx;
    b.y = sy;
    b.z = 0;
    b.lastTouch = taker;
    b.passTarget = null;
    b.isShot = b.fire = b.superShot = false;
    b.volley = null;
    b.special = null;
    this.freeKick = null;
    let k = 0;
    for (const p of this.players) {
      p.vx = p.vy = 0;
      if (p.state !== 'stun') p.setState('run');
      p.holdT = 0;
      if (p === taker) {
        p.x = sx - dir * 12;
        p.y = sy + 4;
        p.facing = dir > 0 ? 0 : Math.PI;
      } else if (p === keeper) {
        p.x = gx - dir * 5;
        p.y = sy;
        p.facing = dir > 0 ? Math.PI : 0;
      } else if (Math.abs(p.x - gx) < 112 || dist(p, b) < 50) {
        // fuori dall'area, a ventaglio sulla lunetta
        p.x = gx - dir * (118 + (k % 3) * 14);
        p.y = clamp(sy + ((k % 2 ? 1 : -1) * (30 + Math.floor(k / 2) * 26)), 10, this.H - 10);
        p.facing = dir > 0 ? 0 : Math.PI;
        k++;
      }
    }
    this.charging = false;
    this.charge = 0;
    this.passCharging = false;
    this.passHold = 0;
    const human = this.humanTeam;
    // la mini-sfida si gioca se tocca all'umano tirare o parare; con un solo giocatore controllato solo se tira lui
    const interactive = human !== null && !this.second && (!this.locked || (taker.team === human && taker.idx === this.cfg.lockHuman) || (defTeam === human && this.isHuman(keeper)));
    this.penalty = { taker, keeper, team: taker.team, interactive };
    this.phase = 'penalty';
    this.phaseT = 2.4;
    this.events.push({ type: 'penalty', team: taker.team, taker: taker.def.name, keeper: keeper.def.name, x: sx, y: sy, interactive });
  }

  /** Esito di un rigore senza mini-sfida: conta il tiro di chi calcia e le mani del portiere. */
  autoPenalty(): PenaltyOutcome {
    const pen = this.penalty;
    if (!pen) return 'fuori';
    const shot = pen.taker.def.stats.shot;
    const keep = pen.keeper.def.stats.keeping * this.diff[pen.keeper.team].keeper;
    const pGoal = clamp(0.68 + (shot - 0.6) * 0.35 - (keep - 0.7) * 0.3, 0.5, 0.9);
    if (this.rng.chance(pGoal)) return 'gol';
    const r = this.rng.next();
    return r < 0.62 ? 'parato' : r < 0.88 ? 'fuori' : 'palo';
  }

  /** Chiude il rigore con l'esito (dalla mini-sfida o automatico) e riprende il gioco. `u` = punto della porta da -1 a 1. */
  resolvePenalty(outcome: PenaltyOutcome, u = this.rng.range(-0.7, 0.7)) {
    const pen = this.penalty;
    if (!pen || this.phase !== 'penalty') return;
    this.penalty = null;
    const { taker, keeper, team } = pen;
    const b = this.ball;
    const gx = this.oppGoalX(team);
    const dir = gx > this.W / 2 ? 1 : -1;
    const sx = gx - dir * PENALTY_SPOT;
    const half = (this.goalBottom - this.goalTop) / 2;
    this.stats.shots[team]++;
    this.events.push({ type: 'shot', x: sx, y: this.H / 2, power: 0.8, team, superShot: false, fire: false, idx: taker.idx });
    taker.kickCd = 0.4;
    this.phase = 'play';
    this.phaseT = 0;
    b.lastTouch = taker;
    b.shotFrom = { x: sx, y: this.H / 2 };
    b.banked = false;
    if (outcome === 'gol') {
      b.x = gx + dir * 6;
      b.y = this.H / 2 + clamp(u, -0.9, 0.9) * half;
      b.z = 0;
      b.stop();
      this.scoreGoal(team);
      const ev = this.events[this.events.length - 1];
      if (ev && ev.type === 'goal') ev.pen = true;
      return;
    }
    if (outcome === 'palo') {
      const top = u < 0;
      b.x = gx - dir * 3;
      b.y = top ? this.goalTop : this.goalBottom;
      b.z = 4;
      b.vx = -dir * this.rng.range(130, 190);
      b.vy = (top ? 1 : -1) * this.rng.range(30, 90);
      b.vz = 40;
      b.owner = null;
      this.events.push({ type: 'post', x: b.x, y: b.y });
      return;
    }
    // parato o fuori: palla al portiere
    b.x = keeper.x;
    b.y = keeper.y;
    this.keeperCatch(keeper);
    if (outcome === 'parato') {
      if (this.isHuman(keeper)) {
        this.numeriPortiere.parate++;
        this.numeriPortiere.rigori++;
      }
      this.events.push({ type: 'save', x: keeper.x, y: keeper.y, catch: true, team: keeper.team, idx: keeper.idx });
    }
  }

  // ---------- punizioni ----------
  freeKick: FreeKick | null = null;

  private setupFreeKick(taker: Player, defTeam: 0 | 1) {
    const gx = this.oppGoalX(taker.team);
    const aim = Math.atan2(this.H / 2 - taker.y, gx - taker.x);
    // barriera: i due difensori più vicini, a 55 px sulla linea della porta
    const cand = this.teams[defTeam].filter((o) => !o.isGK && o.out <= 0).sort((a, b) => dist(a, taker) - dist(b, taker));
    const wall = cand.slice(0, 2);
    const cx = taker.x + Math.cos(aim) * 55;
    const cy = taker.y + Math.sin(aim) * 55;
    wall.forEach((o, i) => {
      const off = (i - (wall.length - 1) / 2) * 11;
      o.x = cx - Math.sin(aim) * off;
      o.y = cy + Math.cos(aim) * off;
      o.vx = o.vy = 0;
      o.facing = aim + Math.PI;
      o.setState('run');
    });
    // gli altri lontani dal pallone
    for (const o of this.players) {
      if (o === taker || wall.includes(o) || o.isGK) continue;
      const d = dist(o, taker);
      if (d < 60 && d > 1e-3) {
        o.x = clamp(taker.x + ((o.x - taker.x) / d) * 60, 4, this.W - 4);
        o.y = clamp(taker.y + ((o.y - taker.y) / d) * 60, 4, this.H - 4);
      }
    }
    taker.facing = aim;
    taker.vx = taker.vy = 0;
    this.freeKick = { taker, aim, curl: 0, aim0: null, wall };
    this.phase = 'freekick';
    this.phaseT = this.isHuman(taker) ? 7 : 1.6;
    this.charging = false;
    this.charge = 0;
    this.events.push({ type: 'freekick', team: taker.team, x: taker.x, y: taker.y, human: this.isHuman(taker) });
  }

  private updateFreeKick(dt: number, input: HumanInput) {
    const fk = this.freeKick;
    if (!fk || this.ball.owner !== fk.taker) {
      this.phase = 'play';
      this.freeKick = null;
      return;
    }
    for (const p of this.players) {
      p.vx = p.vy = 0;
      p.stateT += dt;
    }
    const t = fk.taker;
    this.syncOwnedBall();
    if (this.isHuman(t)) {
      const mag = Math.min(1, len(input.mx, input.my));
      const shootPressed = input.shoot && !this.prevShoot;
      const shootReleased = !input.shoot && this.prevShoot;
      if (!this.charging && mag > 0.3) {
        // la mira gira piano verso la levetta, solo verso la porta
        const want = Math.atan2(input.my, input.mx);
        const base = Math.atan2(this.H / 2 - t.y, this.oppGoalX(t.team) - t.x);
        const rel = clamp(Math.atan2(Math.sin(want - base), Math.cos(want - base)), -0.9, 0.9);
        const target = base + rel;
        fk.aim += Math.atan2(Math.sin(target - fk.aim), Math.cos(target - fk.aim)) * Math.min(1, dt * 5);
      }
      if (shootPressed) {
        this.charging = true;
        this.charge = 0;
        fk.aim0 = fk.aim;
      }
      if (this.charging) {
        this.charge = Math.min(1, this.charge + dt / CHARGE_TIME);
        // levetta di lato rispetto alla mira = effetto
        if (mag > 0.25) {
          const side = -Math.sin(fk.aim) * input.mx + Math.cos(fk.aim) * input.my;
          fk.curl = clamp(side, -1, 1);
        } else fk.curl *= 1 - Math.min(1, dt * 4);
      }
      if (this.charging && shootReleased) {
        this.takeFreeKick(0.3 + this.charge * 0.7);
        return;
      }
      if (input.pass && !this.prevPass && !this.charging) {
        // punizione corta
        const target = chooseHumanPassTarget(this, t, fk.aim);
        this.endFreeKick();
        if (target) {
          this.pass(t, target);
          if (!this.locked) this.setHuman(target.idx);
        }
        return;
      }
      if (this.phaseT <= 0) this.takeFreeKick(0.75);
    } else if (this.phaseT <= 0) {
      // CPU: verso il palo più lontano dalla barriera, con effetto a rientrare
      const gx = this.oppGoalX(t.team);
      const side = this.rng.chance(0.5) ? 1 : -1;
      const ty = this.H / 2 + side * (this.pitch.goalWidth / 2 - 14);
      fk.aim = Math.atan2(ty - t.y, gx - t.x);
      fk.curl = -side * Math.sign(gx - t.x) * this.rng.range(0.4, 0.9);
      this.takeFreeKick(this.rng.range(0.65, 0.95));
    }
  }

  private endFreeKick() {
    this.phase = 'play';
    this.freeKick = null;
    this.charging = false;
    this.charge = 0;
  }

  private takeFreeKick(power: number) {
    const fk = this.freeKick!;
    const t = fk.taker;
    const curl = fk.curl;
    this.endFreeKick();
    // il tiro parte spostato dalla parte opposta all'effetto e poi curva verso la levetta
    this.shoot(t, fk.aim - curl * 0.2, power, false);
    const b = this.ball;
    // spin positivo = la traiettoria gira verso angoli crescenti (dalla parte della levetta)
    b.spin = curl * 360;
    b.vz = Math.max(b.vz, 70 + power * 40);
  }

  private updateWaves(dt: number) {
    if (!this.pitch.waves) return;
    this.waveT -= dt;
    if (this.waveT <= 0 && this.wave === 0) {
      this.waveT = this.rng.range(12, 20);
      this.waveDir = this.rng.chance(0.5) ? 1 : -1;
      this.wave = 0.001;
      this.events.push({ type: 'wave', dir: this.waveDir });
    }
    if (this.wave > 0) {
      // l'onda sale, spinge per un attimo e si ritira (circa 2 secondi)
      const t = (this.wave += dt / 2);
      if (t >= 1) this.wave = 0;
    }
  }

  /** Intensità della spinta dell'onda in corso (0..1). */
  get wavePush(): number {
    return this.wave > 0 ? Math.sin(Math.min(1, this.wave) * Math.PI) : 0;
  }

  private updateGeysers(dt: number) {
    const geysers = this.pitch.geysers;
    if (!geysers?.length) return;
    const b = this.ball;
    geysers.forEach((g, idx) => {
      const erupting = this.geyserState(idx) === 'erupt';
      const was = this.geyserActive[idx] ?? false;
      this.geyserActive[idx] = erupting;
      if (erupting && !was) this.events.push({ type: 'geyser', x: g.x, y: g.y });
      if (!erupting) return;
      // lancia in aria la palla se passa sul getto di vapore
      if (b.z < 26 && dist(b, g) < g.r) {
        if (b.owner) {
          b.owner.pickupCd = 0.35;
          b.owner = null;
        }
        b.vz = Math.max(b.vz, 225 + this.rng.range(0, 55));
        b.z = Math.max(b.z, 4);
        b.isShot = false;
        b.passTarget = null;
        if (b.speed < 80) {
          const a = this.rng.range(0, Math.PI * 2);
          b.vx += Math.cos(a) * 90;
          b.vy += Math.sin(a) * 90;
        }
      }
      // spinge leggermente fuori dal getto i giocatori sopra il cratere
      for (const p of this.players) {
        if (p.out > 0) continue;
        const dx = p.x - g.x;
        const dy = p.y - g.y;
        const d = Math.hypot(dx, dy);
        if (d < g.r) {
          const nx = d > 1e-3 ? dx / d : 1;
          const ny = d > 1e-3 ? dy / d : 0;
          p.vx += nx * 240 * dt;
          p.vy += ny * 240 * dt;
        }
      }
    });
  }

  private updatePowerUps(dt: number) {
    if (!this.cfg.powerUps) return;
    this.powerUpT -= dt;
    if (this.powerUpT <= 0 && this.powerUps.length < 2) {
      this.powerUpT = this.cfg.mods?.fastPowerUps ? this.rng.range(6, 10) : this.rng.range(13, 20);
      const kinds: PowerUpKind[] = ['fuoco', 'turbo', 'muro', 'ghiaccio', 'calamita', 'gigante'];
      const kind = this.rng.pick(kinds);
      const pu: PowerUp = {
        id: this.nextPowerUpId++,
        kind,
        x: this.rng.range(this.W * 0.25, this.W * 0.75),
        y: this.rng.range(this.H * 0.15, this.H * 0.85),
        life: 14,
      };
      this.powerUps.push(pu);
      this.events.push({ type: 'powerupSpawn', kind, x: pu.x, y: pu.y });
    }
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      pu.life -= dt;
      let taken: Player | null = null;
      for (const p of this.players) {
        if (dist(p, pu) < 12) {
          taken = p;
          break;
        }
      }
      // anche la palla può raccoglierlo: vale per chi l'ha toccata per ultimo
      if (!taken && this.ball.z < 10 && dist(this.ball, pu) < 9 && this.ball.lastTouch) taken = this.ball.lastTouch;
      if (taken) {
        this.applyPowerUp(pu.kind, taken.team);
        this.events.push({ type: 'powerup', kind: pu.kind, team: taken.team, x: pu.x, y: pu.y });
        this.powerUps.splice(i, 1);
      } else if (pu.life <= 0) {
        this.powerUps.splice(i, 1);
      }
    }
  }

  applyPowerUp(kind: PowerUpKind, team: 0 | 1) {
    if (kind === 'fuoco') this.fireShot[team] = true;
    else if (kind === 'turbo') this.turbo[team] = 8;
    else if (kind === 'muro') this.wall[team] = 9;
    else if (kind === 'ghiaccio') this.ice[team] = 5;
    else if (kind === 'calamita') this.magnet[team] = 7;
    else this.giant[team] = 8;
  }
}

/**
 * Se il cerchio (x, y, r) entra nel rettangolo, lo riporta fuori dal lato più vicino.
 * Restituisce la nuova posizione e la normale d'uscita, altrimenti null.
 */
export function pushOutOfBlock(bl: Block, x: number, y: number, r: number): { x: number; y: number; nx: number; ny: number } | null {
  const cx = clamp(x, bl.x, bl.x + bl.w);
  const cy = clamp(y, bl.y, bl.y + bl.h);
  const dx = x - cx;
  const dy = y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    return { x: cx + nx * r, y: cy + ny * r, nx, ny };
  }
  // centro dentro il rettangolo: esce dal lato più vicino
  const left = x - bl.x;
  const right = bl.x + bl.w - x;
  const top = y - bl.y;
  const bottom = bl.y + bl.h - y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: bl.x - r, y, nx: -1, ny: 0 };
  if (m === right) return { x: bl.x + bl.w + r, y, nx: 1, ny: 0 };
  if (m === top) return { x, y: bl.y - r, nx: 0, ny: -1 };
  return { x, y: bl.y + bl.h + r, nx: 0, ny: 1 };
}
