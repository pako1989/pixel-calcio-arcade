/**
 * Rigori in 3D: muove "attori" (due calciatori, il portiere e la palla) dentro lo stesso stadio
 * della partita. Mira, tuffi ed esito restano quelli di `modes/penalties.ts`.
 */
import { CROSSBAR, MatchSim, PENALTY_SPOT } from '../sim/match';
import type { Player } from '../sim/entities';
import type { MatchConfig, PlayerDef } from '../sim/types';
import type { GoalPoint, PenOutcome } from '../modes/penalties';
import type { CamView } from './camera3d';
import type { Stage3D } from './stage';
import { stageClass } from './load';

/** Durata del volo della palla fino alla porta (s): la stessa della versione 2D. */
export const FLIGHT = 0.5;
const BALL_R = 3.7;

export interface PenPose {
  phase: 'attesa' | 'rincorsa' | 'volo' | 'esito';
  /** Avanzamento della rincorsa (0..1). */
  run: number;
  /** Secondi dal tiro. */
  t: number;
  shot: GoalPoint;
  /** Tuffo e secondi da quando è partito. */
  dive: GoalPoint | null;
  diveT: number;
  outcome: PenOutcome;
}

/** Posizione della palla `t` secondi dopo il tiro: va in porta, poi rete, respinta, palo o fuori. */
export function ballAt(shot: GoalPoint, outcome: PenOutcome, t: number, gx: number, cy: number, hw: number): { x: number; y: number; z: number } {
  const sx = gx - PENALTY_SPOT;
  const ty = cy + shot.u * hw;
  const tz = Math.max(0, shot.v * CROSSBAR - BALL_R);
  // la parata arriva un attimo prima della linea
  const stop = outcome === 'parato' ? 0.86 : 1;
  const p = Math.min(1, t / (FLIGHT * stop));
  const reach = outcome === 'parato' ? gx - 6 : gx;
  if (p < 1) return { x: sx + (reach - sx) * p, y: cy + (ty - cy) * p, z: tz * p + Math.sin(Math.PI * p) * 3 };
  const q = t - FLIGHT * stop;
  const fall = (z0: number, vz: number) => Math.max(0, z0 + vz * q - 130 * q * q);
  const side = shot.u < 0 ? -1 : 1;
  const ease = 1 - Math.exp(-q * 5);
  switch (outcome) {
    case 'gol':
      // si ferma nella rete e scende
      return { x: gx + 15 * ease, y: ty + side * 2 * ease, z: fall(tz, 0) };
    case 'parato':
      return { x: gx - 6 - 34 * ease, y: ty + side * 46 * ease, z: fall(tz, 45) };
    case 'palo':
      return { x: gx - 58 * ease, y: ty - side * 34 * ease, z: fall(tz, 30) };
    default:
      return { x: gx + 150 * q, y: ty + side * 60 * q, z: tz + 26 * q };
  }
}

/** Dove sta il portiere durante il tuffo. `lift` = quanto il corpo si alza da terra. */
export function keeperAt(dive: GoalPoint, t: number, cy: number, hw: number): { y: number; lift: number; flat: boolean } {
  const k = Math.min(1, t / 0.36);
  const e = 1 - (1 - k) * (1 - k);
  const flat = Math.abs(dive.u) >= 0.22;
  const side = dive.u < 0 ? -1 : 1;
  // le mani arrivano al punto scelto: il bacino resta indietro
  const goal = dive.u * hw - (flat ? side * 20 : 0);
  const to = side * Math.max(0, side * goal);
  const top = flat ? dive.v * CROSSBAR - 9 : dive.v * CROSSBAR - 16;
  const air = t < 0.36 ? e : Math.max(0, 1 - ((t - 0.36) / 0.32) ** 2);
  return { y: cy + (flat ? to : goal) * e, lift: Math.max(0, top) * air, flat };
}

export class Penalty3D {
  readonly stage: Stage3D;
  private sim: MatchSim;
  private hw: number;
  private gx: number;
  private cy: number;
  private kicker!: Player;
  private keeper!: Player;
  private t = 0;
  private netDone = false;
  private hop = 0;
  /** Inquadratura del fotogramma prima: quando cambia si stacca, come in TV. */
  private shotCam = '';

  constructor(cfg: MatchConfig, pitchCanvas: HTMLCanvasElement, host: HTMLCanvasElement, icon: (k: string) => HTMLCanvasElement, real = false) {
    const five = (t: MatchConfig['home']) => ({ ...t, players: t.players.slice(0, 5) });
    const own: MatchConfig = {
      home: five(cfg.home), away: five(cfg.away), pitch: cfg.pitch, difficulty: cfg.difficulty,
      durationSec: 60, powerUps: false, goldenGoal: false, humanTeam: null, weather: cfg.weather, night: cfg.night, seed: 1,
    };
    this.sim = new MatchSim(own);
    this.stage = new (stageClass()!)(this.sim, own, pitchCanvas, host, icon, real);
    this.gx = this.sim.W;
    this.cy = this.sim.H / 2;
    this.hw = cfg.pitch.goalWidth / 2;
    this.sim.phase = 'penalty';
    this.setup(0, this.sim.teams[0][4].def, this.sim.teams[1][0].def);
  }

  /** Nuovo tiro: chi calcia e chi para. */
  setup(team: 0 | 1, taker: PlayerDef, keeper: PlayerDef) {
    const sim = this.sim;
    this.kicker = sim.teams[team][4];
    this.keeper = sim.teams[team === 0 ? 1 : 0][0];
    for (const [p, def] of [[this.kicker, taker], [this.keeper, keeper]] as const) {
      if (p.def === def) continue;
      p.def = def;
      this.stage.repaint(p.team, p.idx);
    }
    // i compagni aspettano abbracciati a centrocampo
    let i = 0;
    for (const p of sim.players) {
      p.vx = p.vy = 0;
      p.setState('run');
      if (p === this.kicker || p === this.keeper) continue;
      p.x = this.gx - 230;
      p.y = this.cy + (p.team === 0 ? -1 : 1) * (26 + (i++ % 4) * 11);
      p.facing = 0;
    }
    this.netDone = false;
    this.hop = 0;
    this.stage.cut();
  }

  /** Punto della porta -> schermo (riquadro w x h). */
  map(p: GoalPoint, w: number, h: number) {
    return this.stage.project(this.gx, p.v * CROSSBAR, this.cy + p.u * this.hw, w, h);
  }

  /** Tocco sullo schermo -> punto della porta. */
  unmap(x: number, y: number, w: number, h: number): GoalPoint | null {
    const q = this.stage.hitPlaneX(this.gx, x, y, w, h);
    return q && { u: (q.z - this.cy) / this.hw, v: q.y / CROSSBAR };
  }

  private view(s: PenPose): { id: string; v: CamView } {
    const { gx, cy } = this;
    const aim: CamView = { px: gx - PENALTY_SPOT - 118, py: 50, pz: cy + 15, tx: gx, ty: 4, tz: cy, fov: 33 };
    if (s.phase === 'volo') return { id: 'tiro', v: { ...aim, px: aim.px + 14, fov: 30 } };
    // un attimo sulla porta per vedere dove finisce la palla, poi lo stacco
    if (s.phase !== 'esito' || s.t < FLIGHT + 0.42) return { id: 'tiro', v: aim };
    if (s.outcome === 'gol') {
      // chi ha segnato, di fronte, con la porta alle spalle della telecamera
      const k = this.kicker;
      return { id: 'gol', v: { px: k.x + 58, py: 24, pz: k.y - 36, tx: k.x, ty: 18, tz: k.y, fov: 44 } };
    }
    if (s.outcome === 'parato') return { id: 'parata', v: { px: gx - 72, py: 24, pz: cy + (this.keeper.y - cy) * 0.5 + 18, tx: this.keeper.x, ty: 11, tz: this.keeper.y, fov: 40 } };
    return { id: 'tiro', v: aim };
  }

  update(dt: number, s: PenPose, zoom = 1) {
    const { sim, gx, cy } = this;
    this.t += dt;
    const k = this.kicker;
    const g = this.keeper;
    const b = sim.ball;
    const sx = gx - PENALTY_SPOT;
    // chi tira: rincorsa in diagonale, calcio, poi esulta o si dispera
    const x0 = sx - 44, y0 = cy - 24;
    if (s.phase === 'attesa' || s.phase === 'rincorsa') {
      const r = s.phase === 'attesa' ? 0 : s.run;
      const nx = x0 + (sx - 7 - x0) * r, ny = y0 + (cy - 3 - y0) * r;
      k.facing = Math.atan2(cy - y0, sx - x0);
      k.runPhase += r > 0 ? dt * 14 : 0;
      k.vx = r > 0 && r < 1 ? 95 : 0;
      k.vy = 0;
      k.x = nx;
      k.y = ny;
      k.setState('run');
    } else {
      k.vx = 0;
      if (s.phase === 'volo') {
        k.facing = 0;
        k.state = 'kick';
        k.stateT = s.t;
      } else if (s.t > FLIGHT + 0.12) {
        k.state = s.outcome === 'gol' ? 'celebrate' : 'sad';
        k.stateT = s.t - FLIGHT;
      }
    }
    // palla
    const last = b.x;
    if (s.phase === 'volo' || s.phase === 'esito') {
      const q = ballAt(s.shot, s.outcome, s.t, gx, cy, this.hw);
      b.vx = dt > 0 ? (q.x - last) / dt : 0;
      Object.assign(b, q);
      if (s.phase === 'esito' && s.outcome === 'gol' && !this.netDone) {
        this.netDone = true;
        b.vx = 300;
        this.stage.goal(0);
      }
    } else {
      b.stop();
      b.x = sx;
      b.y = cy;
      b.z = 0;
    }
    // portiere
    let lift = 0;
    g.x = gx - 5;
    g.facing = Math.PI;
    if (s.dive) {
      const q = keeperAt(s.dive, s.diveT, cy, this.hw);
      g.y = q.y;
      lift = q.lift;
      g.vy = s.dive.u;
      g.state = q.flat ? 'dive' : 'celebrate';
      g.stateT = s.diveT * 0.9;
    } else {
      // balla sulla linea per disturbare chi tira
      g.vy = 0;
      g.y = cy + Math.sin(this.t * 2.2) * 5;
      if (s.phase === 'volo') this.hop += dt;
      lift = s.phase === 'volo' ? Math.max(0, Math.sin(Math.min(1, this.hop / 0.4) * Math.PI)) * 5 : Math.abs(Math.sin(this.t * 4.4)) * 1.2;
      g.setState(s.phase === 'esito' && s.outcome === 'gol' ? 'sad' : 'run');
    }
    const cam = this.view(s);
    const cut = cam.id !== this.shotCam;
    this.shotCam = cam.id;
    this.stage.update({
      dt, t: this.t, excite: s.phase === 'esito' ? 1 : 0.35, ahead: 0, replay: null, zoom,
      passTarget: null, hint: null, volley: null, aim: [], celebration: 'salto', ballSkin: '',
      pen: { view: cam.v, rate: cut ? Infinity : 5, keeper: g, lift },
    });
  }

  dispose() {
    this.stage.dispose();
  }
}
