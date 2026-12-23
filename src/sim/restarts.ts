/**
 * Ripartenze delle regole realistiche: quando la palla esce dal campo si batte una
 * rimessa laterale, un calcio d'angolo o un rinvio dal fondo; i falli lontano dalla
 * porta diventano punizioni da battere a piacere.
 *
 * Controlli del giocatore (quando tocca alla sua squadra):
 * - levetta: sceglie la direzione (la freccia sul campo mostra dove cade la palla);
 * - PASSA: passaggio corto al compagno in quella direzione;
 * - TIRA tenuto premuto: lancio lungo / cross, più lo tieni più va lontano.
 * La CPU sceglie da sola: passaggio sicuro, cross in area, rinvio lungo.
 */
import { LANCIO_T } from './portiere';
import type { Player, RestartKind } from './entities';
import type { HumanInput, MatchSim } from './match';
import { bestPass, chooseHumanPassTarget } from './ai';
import { clamp, dist, len, type Vec } from './math';

export interface Restart {
  kind: RestartKind;
  /** Squadra che batte. */
  team: 0 | 1;
  /** Dove è uscita la palla (o dove è stato commesso il fallo). */
  x: number;
  y: number;
  /** Chi batte: deciso quando ci si mette in posizione (per le punizioni è chi ha subito il fallo). */
  taker: Player | null;
  /** Direzione scelta per la battuta. */
  aim: number;
  /** La batte il giocatore umano. */
  human: boolean;
  /** Giocatori già in posizione. */
  placed: boolean;
}

/** Pausa tra il fischio e la battuta (giocatori che si sistemano). */
export const RESTART_WAIT = 0.9;
/** Tempo massimo per battere da parte del giocatore, poi batte da solo. */
export const RESTART_HUMAN_T = 8;
const GRAV = 520;
const CHARGE = 0.75;

/** Distanza minima e massima della battuta lunga, per tipo (campo standard). */
const RANGE: Record<RestartKind, [number, number]> = {
  rimessa: [70, 240],
  angolo: [80, 360],
  rinvio: [150, 640],
  punizione: [100, 480],
};

/** Velocità verticale della battuta lunga (le rimesse partono dalle mani, più in alto). */
const VZ: Record<RestartKind, number> = { rimessa: 110, angolo: 150, rinvio: 165, punizione: 140 };
const Z0: Record<RestartKind, number> = { rimessa: 14, angolo: 0, rinvio: 0, punizione: 0 };

function flightTime(kind: RestartKind): number {
  const v = VZ[kind];
  const z0 = Z0[kind];
  return (v + Math.sqrt(v * v + 2 * GRAV * z0)) / GRAV;
}

/** Punto dove cade la battuta lunga con la carica `charge` (0..1): la scena lo disegna. */
export function restartLanding(sim: MatchSim, charge = sim.charge): Vec | null {
  const r = sim.restart;
  if (!r || !r.placed || !r.taker) return null;
  const d = longDist(sim, r.kind, 0.25 + charge * 0.75);
  return {
    x: clamp(sim.ball.x + Math.cos(r.aim) * d, -10, sim.W + 10),
    y: clamp(sim.ball.y + Math.sin(r.aim) * d, -10, sim.H + 10),
  };
}

function longDist(sim: MatchSim, kind: RestartKind, power: number): number {
  const [lo, hi] = RANGE[kind];
  return (lo + (hi - lo) * clamp(power, 0, 1)) * sim.S;
}

/** Fischio: palla fuori (o fallo da punizione). I giocatori si sistemano, poi si batte. */
export function startRestart(sim: MatchSim, kind: RestartKind, team: 0 | 1, x: number, y: number, taker: Player | null = null) {
  const b = sim.ball;
  b.stop();
  b.owner = null;
  b.passTarget = null;
  b.through = null;
  b.isShot = b.fire = b.superShot = b.giant = false;
  b.volley = null;
  b.special = null;
  sim.charging = false;
  sim.charge = 0;
  sim.passCharging = false;
  sim.passHold = 0;
  sim.chain = [0, 0];
  sim.freeKick = null;
  sim.restart = { kind, team, x, y, taker, aim: 0, human: false, placed: false };
  sim.phase = 'restart';
  sim.phaseT = kind === 'punizione' ? 0.6 : RESTART_WAIT;
  if (kind === 'angolo') {
    const c = (sim.stats.corners ??= [0, 0]);
    c[team]++;
  }
  if (kind !== 'punizione') sim.events.push({ type: 'out', kind, team, x: b.x, y: b.y });
}

/** Angolo della direzione "dentro il campo" da cui si parte a mirare, e quanto ci si può allontanare. */
function aimCone(sim: MatchSim, r: Restart, spot: Vec): { base: number; spread: number } {
  const dir = sim.dirOf(r.team);
  switch (r.kind) {
    case 'rimessa': {
      const inward = spot.y < sim.H / 2 ? 1 : -1;
      return { base: Math.atan2(inward, 0), spread: 1.45 };
    }
    case 'angolo': {
      const gx = sim.oppGoalX(r.team);
      const into = gx > sim.W / 2 ? -1 : 1;
      return { base: Math.atan2(sim.H / 2 - spot.y, gx + into * 60 * sim.S - spot.x), spread: 1.25 };
    }
    case 'rinvio':
      return { base: dir > 0 ? 0 : Math.PI, spread: 1.35 };
    default:
      return { base: dir > 0 ? 0 : Math.PI, spread: Math.PI };
  }
}

function angDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/** Allontana gli avversari dal punto di battuta. */
function pushAway(sim: MatchSim, team: 0 | 1, spot: Vec, minD: number) {
  for (const o of sim.teams[team === 0 ? 1 : 0]) {
    if (o.isGK || o.out > 0) continue;
    const d = dist(o, spot);
    if (d >= minD) continue;
    let nx = (o.x - spot.x) / (d || 1);
    let ny = (o.y - spot.y) / (d || 1);
    if (d < 1e-3) {
      nx = sim.dirOf(team) * -1;
      ny = 0;
    }
    o.x = clamp(spot.x + nx * minD, 6, sim.W - 6);
    o.y = clamp(spot.y + ny * minD, 6, sim.H - 6);
  }
}

function pickTaker(sim: MatchSim, r: Restart, spot: Vec): Player {
  const team = sim.teams[r.team];
  if (r.taker) return r.taker;
  const gk = team.find((p) => p.isGK) ?? team[0];
  if (r.kind === 'rinvio') return gk;
  const cand = team.filter((p) => !p.isGK && p.out <= 0);
  if (!cand.length) return gk;
  // con un solo giocatore controllato le rimesse vicine le batte lui
  if (sim.locked && sim.humanTeam === r.team && r.kind === 'rimessa') {
    const hero = sim.human;
    if (hero && !hero.isGK && hero.out <= 0 && dist(hero, spot) < 140 * sim.S) return hero;
  }
  // il bomber resta in area sui calci d'angolo
  const pool = r.kind === 'angolo' && cand.length > 2 ? cand.filter((p) => p.idx !== team.length - 1) : cand;
  return pool.reduce((a, b) => (dist(a, spot) <= dist(b, spot) ? a : b));
}

/** Mette in posizione chi batte, i compagni e gli avversari. */
export function placeRestart(sim: MatchSim) {
  const r = sim.restart;
  if (!r) return;
  const { W, H, S } = sim;
  const b = sim.ball;
  let spot: Vec;
  if (r.kind === 'rimessa') spot = { x: clamp(r.x, 16, W - 16), y: r.y < H / 2 ? 4 : H - 4 };
  else if (r.kind === 'angolo') spot = { x: r.x < W / 2 ? 5 : W - 5, y: r.y < H / 2 ? 5 : H - 5 };
  else if (r.kind === 'rinvio') {
    const gx = sim.ownGoalX(r.team);
    spot = { x: gx + sim.dirOf(r.team) * 34 * S, y: H / 2 + (r.y < H / 2 ? -1 : 1) * 22 * S };
  } else spot = { x: clamp(r.x, 8, W - 8), y: clamp(r.y, 8, H - 8) };

  const taker = pickTaker(sim, r, spot);
  r.taker = taker;
  for (const p of sim.players) {
    p.vx = p.vy = 0;
    p.wantX = p.wantY = 0;
    p.holdT = 0;
    if (p.state !== 'stun') p.setState('run');
  }
  if (r.kind === 'angolo') arrangeCorner(sim, r, spot, taker);
  if (r.kind === 'rinvio') {
    // gli avversari escono dall'area
    const gx = sim.ownGoalX(r.team);
    const dir = sim.dirOf(r.team);
    for (const o of sim.teams[r.team === 0 ? 1 : 0]) {
      if (o.isGK || o.out > 0) continue;
      if (sim.inOwnBox(r.team, o.x, o.y)) o.x = gx + dir * (100 * S + sim.rng.range(0, 20));
    }
  }
  pushAway(sim, r.team, spot, (r.kind === 'punizione' ? 50 : r.kind === 'rinvio' ? 60 : 32) * Math.max(1, S * 0.9));
  // chi batte va sul pallone
  const cone = aimCone(sim, r, spot);
  r.aim = cone.base;
  if (r.kind === 'rimessa') {
    // un po' in avanti, verso la porta avversaria
    r.aim += clamp(sim.dirOf(r.team) * (spot.y < H / 2 ? -1 : 1), -1, 1) * 0.45;
    taker.x = spot.x;
    taker.y = spot.y;
  } else {
    taker.x = clamp(spot.x - Math.cos(r.aim) * 7, -4, W + 4);
    taker.y = clamp(spot.y - Math.sin(r.aim) * 7, -4, H + 4);
  }
  taker.facing = r.aim;
  taker.setState('run');
  b.stop();
  b.x = spot.x;
  b.y = spot.y;
  b.z = Z0[r.kind];
  b.owner = taker;
  b.lastTouch = taker;
  r.placed = true;
  r.human = sim.isHumanTeam(r.team) && (sim.locked ? sim.isHuman(taker) : true);
  if (r.human && !sim.locked && !taker.isGK) sim.setHumanFor(r.team, taker.idx);
  sim.phaseT = r.human ? RESTART_HUMAN_T : 1 + sim.rng.range(0, 0.5);
  sim.events.push({ type: 'restart', kind: r.kind, team: r.team, human: r.human, taker: taker.def.name, x: spot.x, y: spot.y });
}

/** Calcio d'angolo: attaccanti in area, difensori a marcarli, portiere sulla linea. */
function arrangeCorner(sim: MatchSim, r: Restart, spot: Vec, taker: Player) {
  const S = sim.S;
  const gx = sim.oppGoalX(r.team);
  const into = gx > sim.W / 2 ? -1 : 1;
  const side = spot.y < sim.H / 2 ? -1 : 1;
  const mates = sim.teams[r.team]
    .filter((p) => !p.isGK && p !== taker && p.out <= 0)
    .sort((a, b) => sim.toTeamX(r.team, b.x) - sim.toTeamX(r.team, a.x));
  const nBox = Math.min(mates.length, sim.teamSize > 5 ? 5 : 3);
  // primo palo, centro, secondo palo, dischetto, limite
  const SPOTS: [number, number][] = [[42, 26], [66, -4], [46, -38], [96, 10], [120, -30]];
  const attackers = mates.slice(0, nBox);
  attackers.forEach((p, i) => {
    const [ox, oy] = SPOTS[i % SPOTS.length];
    p.x = gx + into * (ox * S + sim.rng.range(-4, 4));
    p.y = sim.H / 2 + side * oy * S + sim.rng.range(-4, 4);
    p.facing = Math.atan2(spot.y - p.y, spot.x - p.x);
  });
  const defs = sim.teams[r.team === 0 ? 1 : 0].filter((p) => !p.isGK && p.out <= 0).sort((a, b) => Math.abs(a.x - gx) - Math.abs(b.x - gx));
  attackers.forEach((a, i) => {
    const d = defs[i];
    if (!d) return;
    const n = { x: gx - a.x, y: sim.H / 2 - a.y };
    const l = len(n.x, n.y) || 1;
    d.x = a.x + (n.x / l) * 9;
    d.y = a.y + (n.y / l) * 9;
    d.facing = Math.atan2(spot.y - d.y, spot.x - d.x);
  });
  const post = defs[attackers.length];
  if (post) {
    post.x = gx + into * 12 * S;
    post.y = sim.H / 2 + side * (sim.pitch.goalWidth / 2 - 6);
  }
  const gk = sim.teams[r.team === 0 ? 1 : 0].find((p) => p.isGK);
  if (gk) {
    gk.x = gx + into * 6;
    gk.y = sim.H / 2 + side * 8;
    gk.facing = Math.atan2(spot.y - gk.y, spot.x - gk.x);
  }
}

/** Una frame della ripartenza: attesa, mira del giocatore o decisione della CPU. */
export function updateRestart(sim: MatchSim, dt: number, input: HumanInput, prevShoot: boolean, prevPass: boolean) {
  const r = sim.restart;
  if (!r) {
    sim.phase = 'play';
    return;
  }
  if (!r.placed) {
    for (const p of sim.players) {
      p.vx *= 0.85;
      p.vy *= 0.85;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.stateT += dt;
    }
    if (sim.phaseT <= 0) placeRestart(sim);
    return;
  }
  const t = r.taker!;
  for (const p of sim.players) {
    p.vx = p.vy = 0;
    p.stateT += dt;
  }
  holdBall(sim, r, t);
  if (r.human) {
    const mag = Math.min(1, len(input.mx, input.my));
    const shootPressed = input.shoot && !prevShoot;
    const shootReleased = !input.shoot && prevShoot;
    const passPressed = input.pass && !prevPass;
    if (mag > 0.3) {
      const cone = aimCone(sim, r, sim.ball);
      const want = Math.atan2(input.my, input.mx);
      const target = cone.base + clamp(angDiff(want, cone.base), -cone.spread, cone.spread);
      r.aim += angDiff(target, r.aim) * Math.min(1, dt * 7);
      t.facing = r.aim;
    }
    if (shootPressed) {
      sim.charging = true;
      sim.charge = 0;
    }
    if (sim.charging && input.shoot) sim.charge = Math.min(1, sim.charge + dt / CHARGE);
    if (sim.charging && shootReleased) {
      longKick(sim, r, 0.25 + sim.charge * 0.75);
      return;
    }
    if (passPressed && !sim.charging) {
      shortPass(sim, r);
      return;
    }
    if (sim.phaseT <= 0) cpuTake(sim, r);
  } else if (sim.phaseT <= 0) cpuTake(sim, r);
}

function holdBall(sim: MatchSim, r: Restart, t: Player) {
  const b = sim.ball;
  b.vx = b.vy = b.vz = 0;
  if (r.kind === 'rimessa') {
    // palla tra le mani, sopra la testa
    b.x = t.x;
    b.y = t.y;
    b.z = Z0.rimessa;
  } else {
    b.x = t.x + Math.cos(r.aim) * 7;
    b.y = t.y + Math.sin(r.aim) * 7;
    b.z = 0;
  }
}

/** Fine della ripartenza: si torna a giocare, chi ha battuto non può ritoccare subito. */
function finish(sim: MatchSim, r: Restart) {
  const t = r.taker!;
  sim.restart = null;
  sim.phase = 'play';
  sim.phaseT = 0;
  sim.charging = false;
  sim.charge = 0;
  t.pickupCd = Math.max(t.pickupCd, 0.45);
  if (r.kind === 'rimessa') {
    sim.ball.z = Z0.rimessa;
    t.setState('kick', 0);
  }
}

/** Battuta lunga nella direzione scelta: `power` 0..1 decide la distanza. */
export function longKick(sim: MatchSim, r: Restart, power: number, aim = r.aim) {
  const t = r.taker!;
  const d = longDist(sim, r.kind, power);
  const speed = d / flightTime(r.kind) / 0.96;
  sim.kickBall(t, aim, speed, VZ[r.kind], 0);
  const b = sim.ball;
  // il compagno più vicino al punto di caduta va sulla palla
  const land = { x: b.x + Math.cos(aim) * d, y: b.y + Math.sin(aim) * d };
  let best: Player | null = null;
  let bd = 90 * sim.S;
  for (const m of sim.teams[t.team]) {
    if (m === t || m.isGK || m.out > 0) continue;
    const md = dist(m, land);
    if (md < bd) {
      bd = md;
      best = m;
    }
  }
  if (best) {
    b.passTarget = best;
    if (!sim.isHuman(best)) {
      best.tx = clamp(land.x, 8, sim.W - 8);
      best.ty = clamp(land.y, 8, sim.H - 8);
      best.thinkT = 0.5;
    }
  }
  sim.stats.passes[t.team]++;
  if (sim.daPortiere && sim.isHuman(t)) {
    sim.numeriPortiere.lanci++;
    sim.lancioInVolo = LANCIO_T;
  }
  if (r.kind === 'rinvio' || r.kind === 'punizione') sim.events.push({ type: 'kick', x: t.x, y: t.y, team: t.team, power: 0.6 + power * 0.4 });
  else sim.events.push({ type: 'pass', x: t.x, y: t.y, team: t.team, idx: t.idx });
  finish(sim, r);
}

/** Passaggio corto al compagno nella direzione scelta. */
export function shortPass(sim: MatchSim, r: Restart) {
  const t = r.taker!;
  const target = chooseHumanPassTarget(sim, t, r.aim);
  if (!target) {
    longKick(sim, r, 0.2);
    return;
  }
  sim.pass(t, target);
  if (r.human && !sim.locked) sim.setHuman(target.idx);
  finish(sim, r);
}

/** La CPU (o il tempo scaduto) decide la battuta. */
export function cpuTake(sim: MatchSim, r: Restart) {
  const t = r.taker!;
  const rng = sim.rng;
  const err = 0.04 + (1 - sim.diff[t.team].decision) * 0.1;
  if (r.kind === 'angolo') {
    // a volte corto, quasi sempre cross verso il compagno meglio piazzato in area
    const gx = sim.oppGoalX(t.team);
    const near = sim.teams[t.team].filter((m) => m !== t && !m.isGK && m.out <= 0 && dist(m, t) < 130 * sim.S);
    if (near.length && rng.chance(0.2)) {
      sim.pass(t, near[0]);
      finish(sim, r);
      return;
    }
    const box = sim.teams[t.team].filter((m) => m !== t && !m.isGK && m.out <= 0 && Math.abs(m.x - gx) < 140 * sim.S);
    const target = box.length
      ? box.reduce((a, b) => (len(a.x - gx, a.y - sim.H / 2) + rng.range(0, 30) < len(b.x - gx, b.y - sim.H / 2) ? a : b))
      : null;
    const pt = target ?? { x: gx + (gx > sim.W / 2 ? -1 : 1) * 60 * sim.S, y: sim.H / 2 };
    longToPoint(sim, r, pt, err);
    return;
  }
  if (r.kind === 'rinvio') {
    const bp = bestPass(sim, t);
    if (bp && !bp.target.isGK && bp.score > 0.3 && rng.chance(0.45)) {
      sim.pass(t, bp.target);
      finish(sim, r);
      return;
    }
    // lancio lungo verso l'attaccante più avanzato
    const fwd = sim.teams[t.team]
      .filter((m) => !m.isGK && m.out <= 0)
      .sort((a, b) => sim.toTeamX(t.team, b.x) - sim.toTeamX(t.team, a.x))[0];
    if (fwd) longToPoint(sim, r, fwd, err * 1.5);
    else longKick(sim, r, 0.8);
    return;
  }
  // rimessa e punizione: passaggio sicuro, altrimenti palla lunga in avanti
  const bp = bestPass(sim, t);
  if (bp && !bp.target.isGK && bp.score > -0.6) {
    if (r.kind === 'rimessa' && dist(t, bp.target) > RANGE.rimessa[1] * sim.S) longToPoint(sim, r, bp.target, err);
    else {
      sim.pass(t, bp.target);
      finish(sim, r);
    }
    return;
  }
  const cone = aimCone(sim, r, sim.ball);
  longKick(sim, r, 0.7, r.kind === 'rimessa' ? cone.base + sim.dirOf(t.team) * (sim.ball.y < sim.H / 2 ? -0.5 : 0.5) : cone.base);
}

/** Battuta lunga verso un punto, con un po' di errore. */
function longToPoint(sim: MatchSim, r: Restart, pt: Vec, err: number) {
  const b = sim.ball;
  const [lo, hi] = RANGE[r.kind];
  const d = dist(b, pt);
  const power = clamp((d / sim.S - lo) / (hi - lo), 0, 1);
  const aim = Math.atan2(pt.y - b.y, pt.x - b.x) + sim.rng.range(-err, err);
  longKick(sim, r, power * sim.rng.range(0.93, 1.07), aim);
}
