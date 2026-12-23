/**
 * Il portiere guidato dal giocatore (modalità "Vita da portiere"): posizione, tuffi, uscite,
 * lanci e ordini alla difesa. Niente Phaser: la usa la simulazione e si prova nei test.
 */
import { guardPoint } from './ai';
import type { Player } from './entities';
import { clamp, dist, len, norm } from './math';
import type { HumanInput, MatchSim } from './match';

/** Secondi con la palla tra le mani prima che l'arbitro faccia rinviare. */
export const TENUTA_MAX = 6;
/** Durata e attesa dell'ordine "STRETTI!" alla difesa. */
const ORDINE_T = 3;
const ORDINE_CD = 7;
/** Secondi entro cui un lancio lungo deve arrivare a un compagno. */
export const LANCIO_T = 3.2;
/** Frenata del tuffo (la stessa di movePlayer): serve a calcolare lo slancio giusto. */
const FRENATA = 2.5;

/** Quanto è cresciuto il portiere nelle sue specialità (0..4). */
export interface DotiPortiere {
  tuffo: number;
  uscite: number;
  rinvio: number;
}

/** Numeri della partita del portiere, per voto, obiettivi e resoconto. */
export interface NumeriPortiere {
  parate: number;
  /** Parate in tuffo. */
  tuffi: number;
  /** Uno contro uno vinti e palloni presi lontano dalla linea. */
  uscite: number;
  lanci: number;
  /** Lanci arrivati a un compagno. */
  lanciOk: number;
  /** Rigori parati in partita. */
  rigori: number;
}

export function nuoviNumeri(): NumeriPortiere {
  return { parate: 0, tuffi: 0, uscite: 0, lanci: 0, lanciOk: 0, rigori: 0 };
}

export interface Minaccia {
  /** Punto (y) in cui la palla passerà alla profondità del portiere e sulla linea di porta. */
  y: number;
  yLinea: number;
  /** Secondi all'arrivo sul portiere. */
  t: number;
}

/** Tiro avversario diretto verso la porta del portiere, o null. */
export function minaccia(sim: MatchSim, gk: Player): Minaccia | null {
  const b = sim.ball;
  if (b.owner || b.speed < 150 || (b.lastTouch && b.lastTouch.team === gk.team)) return null;
  const gx = sim.ownGoalX(gk.team);
  const verso = -sim.dirOf(gk.team);
  if (b.vx * verso < 60) return null;
  const tLinea = (gx - b.x) / b.vx;
  const yLinea = b.y + b.vy * tLinea;
  if (tLinea < 0 || tLinea > 1.5 || yLinea < sim.goalTop - 16 || yLinea > sim.goalBottom + 16) return null;
  const t = (gk.x - b.x) / b.vx;
  if (t < 0) return null;
  return { y: b.y + b.vy * t, yLinea, t };
}

/** Tuffo: verso la levetta; se la direzione è giusta lo slancio si adatta al pallone. */
export function tuffo(sim: MatchSim, gk: Player, mx: number, my: number) {
  const mag = len(mx, my);
  const doti = gk.def.portiere;
  const vMax = 250 * (0.9 + 0.1 * (gk.def.stats.keeping / 0.93)) * (1 + 0.05 * (doti?.tuffo ?? 0));
  const m = minaccia(sim, gk);
  const dir = sim.dirOf(gk.team);
  let vx = 0;
  let vy = 0;
  if (m && m.t < 0.85) {
    const dy = m.y - gk.y;
    const giusto = mag < 0.3 || Math.abs(dy) < 8 || Math.sign(my) === Math.sign(dy);
    if (giusto) {
      // lo spazio percorso rallenta con la frenata: si parte con la velocità che serve ad arrivarci
      const T = clamp(m.t, 0.08, 0.62);
      const v = (FRENATA * dy) / (1 - Math.exp(-FRENATA * T));
      // senza levetta il tuffo parte lo stesso, ma meno esplosivo
      const lim = vMax * (mag < 0.3 ? 0.7 : 1);
      vy = clamp(v, -lim, lim);
      vx = dir * 14;
    } else {
      vy = Math.sign(my) * vMax * 0.85;
    }
  } else if (mag > 0.3) {
    const n = norm(mx, my);
    vx = n.x * vMax * 0.9;
    vy = n.y * vMax * 0.9;
  } else {
    // nessun tiro e levetta ferma: sui piedi di chi porta palla
    const n = norm(sim.ball.x - gk.x, sim.ball.y - gk.y);
    vx = n.x * vMax * 0.8;
    vy = n.y * vMax * 0.8;
  }
  gk.setState('dive', 0);
  gk.vx = vx;
  gk.vy = vy;
  gk.facing = Math.abs(vy) > Math.abs(vx) ? (vy > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan2(vy, vx);
  gk.tackleCd = 1.15;
  sim.events.push({ type: 'slide', x: gk.x, y: gk.y });
}

/** Ogni frame col portiere umano senza palla: posizione, tuffo, ordini e contatto col pallone. */
export function portiereUmano(sim: MatchSim, gk: Player, input: HumanInput, premuto: { tuffo: boolean; ordine: boolean }) {
  const b = sim.ball;
  const mag = len(input.mx, input.my);
  const inArea = sim.inOwnBox(gk.team, gk.x, gk.y);
  if (mag < 0.15 && gk.canAct) {
    // levetta ferma: si piazza da solo tra palla e porta, ma sul tiro tocca al giocatore
    const g = guardPoint(sim, gk);
    const d = len(g.x - gk.x, g.y - gk.y);
    const k = minaccia(sim, gk) ? 0.3 : 0.8;
    if (d > 3) {
      const v = Math.min(1, d / 24) * k;
      gk.wantX = ((g.x - gk.x) / d) * v;
      gk.wantY = ((g.y - gk.y) / d) * v;
    }
  }
  if (premuto.tuffo && gk.canAct && gk.tackleCd <= 0) {
    // fuori area niente mani: si va in scivolata
    if (inArea) tuffo(sim, gk, input.mx, input.my);
    else if (!sim.cfg.mods?.noSlide) sim.startSlide(gk, mag > 0.15 ? Math.atan2(input.my, input.mx) : Math.atan2(b.y - gk.y, b.x - gk.x));
  }
  if (premuto.ordine) {
    if (sim.teamHasBall(gk.team) || !b.owner) {
      sim.callT = 1.6;
      sim.events.push({ type: 'call', id: gk.id, x: gk.x, y: gk.y });
    } else if (sim.ordineCd <= 0) {
      sim.ordineT = ORDINE_T;
      sim.ordineCd = ORDINE_CD;
      sim.events.push({ type: 'ordine', id: gk.id, x: gk.x, y: gk.y });
    }
  }
  if (!inArea) return;

  // contatto col pallone: si guarda com'era prima per capire che intervento è stato
  const rivale = b.owner && b.owner.team !== gk.team ? b.owner : null;
  const nemica = !!b.lastTouch && b.lastTouch.team !== gk.team;
  const inTuffo = gk.state === 'dive';
  const lontano = Math.abs(gk.x - sim.ownGoalX(gk.team)) > 30 * sim.S;
  const n0 = sim.events.length;
  sim.keeperContact(gk);
  const parata = sim.events.slice(n0).some((e) => e.type === 'save' && e.team === gk.team);
  const num = sim.numeriPortiere;
  if (parata && !rivale) {
    num.parate++;
    if (inTuffo) num.tuffi++;
  }
  const presa = !parata && b.owner === gk && nemica;
  if ((parata && rivale) || (presa && lontano)) {
    num.uscite++;
    sim.events.push({ type: 'uscita', team: gk.team, idx: gk.idx, x: gk.x, y: gk.y, duello: !!rivale });
    sim.notaUscita();
  }
}

/** Lancio lungo dalle mani: la carica sceglie la distanza, la levetta la direzione. */
export function lancio(sim: MatchSim, gk: Player, dir: number, carica: number) {
  const voluta = (150 + carica * 400) * sim.S;
  // il compagno che somiglia di più a quello che si è chiesto
  let best: Player | null = null;
  let bs = -Infinity;
  for (const m of sim.teams[gk.team]) {
    if (m === gk || m.out > 0) continue;
    const d = dist(gk, m);
    if (d < 60) continue;
    const c = Math.cos(Math.atan2(m.y - gk.y, m.x - gk.x) - dir);
    if (c < 0.55) continue;
    const s = c * 2 - Math.abs(d - voluta) / (220 * sim.S);
    if (s > bs) {
      bs = s;
      best = m;
    }
  }
  let d = voluta;
  if (best) {
    const tx = best.x + best.vx * 0.7 + sim.dirOf(gk.team) * 12;
    const ty = clamp(best.y + best.vy * 0.7, 12, sim.H - 12);
    const err = clamp(0.075 - gk.def.stats.pass * 0.03 - (gk.def.portiere?.rinvio ?? 0) * 0.011, 0.006, 0.07);
    dir = Math.atan2(ty - gk.y, tx - gk.x) + sim.rng.range(-err, err);
    d = len(tx - gk.x, ty - gk.y) * (1 + sim.rng.range(-err, err));
  }
  const speed = 330 + 90 * carica;
  const T = clamp(d / speed, 0.35, 1.7);
  sim.kickBall(gk, dir, speed * 1.12, 260 * T, 0);
  sim.ball.passTarget = best;
  sim.stats.passes[gk.team]++;
  sim.numeriPortiere.lanci++;
  sim.lancioInVolo = LANCIO_T;
  sim.events.push({ type: 'kick', x: gk.x, y: gk.y, power: 0.5 + carica * 0.4, team: gk.team });
  sim.events.push({ type: 'pass', x: gk.x, y: gk.y, team: gk.team, idx: gk.idx });
}
