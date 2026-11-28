import { describe, expect, it } from 'vitest';
import { MatchSim, NO_INPUT, type HumanInput } from '../src/sim/match';
import { TEAMS, expandTeam } from '../src/data/teams';
import { PITCHES, bigPitch } from '../src/data/pitches';
import { restartLanding, RESTART_HUMAN_T } from '../src/sim/restarts';
import type { MatchConfig } from '../src/sim/types';
import type { SimEvent } from '../src/sim/entities';

function cfg(over: Partial<MatchConfig> = {}): MatchConfig {
  return {
    home: TEAMS[0],
    away: TEAMS[1],
    pitch: PITCHES.stadio,
    difficulty: 'normale',
    durationSec: 120,
    powerUps: false,
    goldenGoal: false,
    seed: 11,
    humanTeam: null,
    realRules: true,
    fouls: true,
    ...over,
  };
}

const DT = 1 / 60;

/** Fa avanzare la partita raccogliendo gli eventi. */
function run(sim: MatchSim, sec: number, input: HumanInput = NO_INPUT, until?: (s: MatchSim) => boolean): SimEvent[] {
  const evs: SimEvent[] = [];
  for (let t = 0; t < sec && sim.phase !== 'end'; t += DT) {
    sim.update(DT, input);
    evs.push(...sim.events);
    sim.events.length = 0;
    if (until?.(sim)) break;
  }
  return evs;
}

/** Calcio d'inizio passato, poi palla libera lanciata da `by` verso (vx, vy). */
function kickOut(sim: MatchSim, by: 0 | 1, x: number, y: number, vx: number, vy: number) {
  run(sim, 1.6);
  const b = sim.ball;
  const p = sim.teams[by][1];
  b.owner = null;
  b.lastTouch = p;
  b.x = x;
  b.y = y;
  b.z = 0;
  b.vx = vx;
  b.vy = vy;
  b.vz = 0;
  // nessuno tocca la palla prima che esca
  for (const q of sim.players) {
    q.pickupCd = 5;
    q.x = sim.W / 2 + (q.team === 0 ? -120 : 120);
    q.y = sim.H / 2 + (q.idx - 2) * 30;
  }
}

describe('regole realistiche: ripartenze', () => {
  it('con le regole arcade la palla rimbalza sulle sponde e non esce mai', () => {
    const sim = new MatchSim(cfg({ realRules: false }));
    kickOut(sim, 0, 300, 20, 0, -400);
    const evs = run(sim, 1);
    expect(evs.some((e) => e.type === 'out')).toBe(false);
    expect(evs.some((e) => e.type === 'wall')).toBe(true);
    expect(sim.ball.y).toBeGreaterThanOrEqual(0);
  });

  it('palla fuori di lato: rimessa per gli avversari di chi l\'ha toccata per ultimo', () => {
    const sim = new MatchSim(cfg());
    kickOut(sim, 0, 300, 20, 0, -400);
    const evs = run(sim, 0.5);
    const out = evs.find((e) => e.type === 'out');
    expect(out).toMatchObject({ kind: 'rimessa', team: 1 });
    expect(sim.phase).toBe('restart');
    // ci si mette in posizione: chi batte sta sulla linea con la palla in mano
    run(sim, 1, NO_INPUT, (s) => !!s.restart?.placed);
    const r = sim.restart!;
    expect(r.taker!.team).toBe(1);
    expect(r.taker!.isGK).toBe(false);
    expect(r.taker!.y).toBeLessThan(6);
    expect(sim.ball.z).toBeGreaterThan(10);
    // la CPU batte e si torna a giocare
    run(sim, 3, NO_INPUT, (s) => s.phase === 'play');
    expect(sim.phase).toBe('play');
    expect(sim.restart).toBeNull();
    expect(sim.ball.owner).toBeNull();
  });

  it('sul fondo: rinvio se l\'ultimo tocco è dell\'attaccante, angolo se è del difensore', () => {
    const a = new MatchSim(cfg());
    kickOut(a, 0, a.W - 30, 120, 500, 0);
    const ea = run(a, 0.5);
    expect(ea.find((e) => e.type === 'out')).toMatchObject({ kind: 'rinvio', team: 1 });
    run(a, 1, NO_INPUT, (s) => !!s.restart?.placed);
    expect(a.restart!.taker!.isGK).toBe(true);
    expect(a.ball.owner).toBe(a.restart!.taker);
    // gli avversari escono dall'area
    for (const o of a.teams[0]) if (!o.isGK) expect(a.inOwnBox(1, o.x, o.y)).toBe(false);

    const c = new MatchSim(cfg());
    kickOut(c, 1, c.W - 30, 120, 500, 0);
    const ec = run(c, 0.5);
    expect(ec.find((e) => e.type === 'out')).toMatchObject({ kind: 'angolo', team: 0 });
    expect(c.stats.corners).toEqual([1, 0]);
    run(c, 1, NO_INPUT, (s) => !!s.restart?.placed);
    const t = c.restart!.taker!;
    expect(t.team).toBe(0);
    expect(c.ball.x).toBeGreaterThan(c.W - 10);
    expect(c.ball.y).toBeLessThan(10);
    // attaccanti in area, marcati
    const inBox = c.teams[0].filter((p) => p !== t && c.inOwnBox(1, p.x, p.y));
    expect(inBox.length).toBeGreaterThanOrEqual(2);
    run(c, 3, NO_INPUT, (s) => s.phase === 'play');
    expect(c.phase).toBe('play');
    expect(c.ball.z).toBeGreaterThan(0); // cross alto
  });

  it('un tiro in porta sotto la traversa resta gol, sopra la traversa è rinvio', () => {
    const g = new MatchSim(cfg());
    kickOut(g, 0, g.W - 40, g.H / 2, 600, 0);
    const eg = run(g, 0.5);
    expect(eg.some((e) => e.type === 'goal')).toBe(true);
    expect(eg.some((e) => e.type === 'out')).toBe(false);

    const h = new MatchSim(cfg());
    kickOut(h, 0, h.W - 40, h.H / 2, 600, 0);
    h.ball.z = 60;
    h.ball.vz = 40;
    const eh = run(h, 0.5);
    expect(eh.some((e) => e.type === 'goal')).toBe(false);
    expect(eh.find((e) => e.type === 'out')).toMatchObject({ kind: 'rinvio', team: 1 });
  });

  it('sui campi a gabbia (quartiere, flipper) le sponde restano anche con le regole vere', () => {
    for (const pitch of [PITCHES.quartiere, PITCHES.flipper]) {
      const sim = new MatchSim(cfg({ pitch }));
      expect(sim.outOfPlay).toBe(false);
      kickOut(sim, 0, 300, 20, 0, -400);
      const evs = run(sim, 1);
      expect(evs.some((e) => e.type === 'out')).toBe(false);
    }
  });

  it('il giocatore sceglie direzione e forza: il lancio cade dove indica la croce', () => {
    const sim = new MatchSim(cfg({ humanTeam: 0, seed: 5 }));
    kickOut(sim, 1, 400, 20, 0, -400);
    run(sim, 2, NO_INPUT, (s) => !!s.restart?.placed);
    const r = sim.restart!;
    expect(r.team).toBe(0);
    expect(r.human).toBe(true);
    expect(sim.human).toBe(r.taker);
    expect(sim.phaseT).toBeGreaterThan(RESTART_HUMAN_T - 0.5);
    // levetta verso destra e in basso: la mira gira ma resta dentro il campo
    run(sim, 0.6, { ...NO_INPUT, mx: 1, my: 0.2 });
    expect(Math.cos(r.aim)).toBeGreaterThan(0.7);
    expect(Math.sin(r.aim)).toBeGreaterThan(0);
    // carica piena e rilascio
    run(sim, 0.9, { ...NO_INPUT, mx: 1, my: 0.2, shoot: true });
    const land = restartLanding(sim)!;
    expect(sim.charge).toBeGreaterThan(0.95);
    run(sim, DT * 2);
    expect(sim.phase).toBe('play');
    // si segue il volo fino al primo rimbalzo
    let first: { x: number; y: number } | null = null;
    for (let i = 0; i < 120 && !first; i++) {
      const wasAir = sim.ball.z > 0;
      run(sim, DT);
      if (wasAir && sim.ball.z <= 0.01) first = { x: sim.ball.x, y: sim.ball.y };
    }
    expect(first).not.toBeNull();
    expect(Math.hypot(first!.x - land.x, first!.y - land.y)).toBeLessThan(30);
  });

  it('senza scelta del giocatore la battuta parte da sola dopo un po\'', () => {
    const sim = new MatchSim(cfg({ humanTeam: 0 }));
    kickOut(sim, 1, 400, 20, 0, -400);
    run(sim, RESTART_HUMAN_T + 2, NO_INPUT, (s) => s.phase === 'play');
    expect(sim.phase).toBe('play');
  });

  it('PASSA sulla rimessa: passaggio corto al compagno e controllo a lui', () => {
    const sim = new MatchSim(cfg({ humanTeam: 0 }));
    kickOut(sim, 1, 400, 20, 0, -400);
    run(sim, 2, NO_INPUT, (s) => !!s.restart?.placed);
    const taker = sim.restart!.taker!;
    const mate = sim.teams[0].find((p) => p !== taker && !p.isGK)!;
    mate.x = taker.x + 40;
    mate.y = taker.y + 50;
    sim.restart!.aim = Math.atan2(50, 40);
    run(sim, DT, { ...NO_INPUT, pass: true });
    expect(sim.phase).toBe('play');
    expect(sim.ball.passTarget).toBe(mate);
    expect(sim.human).toBe(mate);
  });
});

describe('regole realistiche: contrasti e falli', () => {
  /** Il portatore della squadra 1 davanti al giocatore umano. */
  function duel(over: Partial<MatchConfig> = {}) {
    const sim = new MatchSim(cfg({ humanTeam: 0, ...over }));
    run(sim, 1.6);
    const h = sim.human!;
    const o = sim.teams[1][2];
    for (const p of sim.players) {
      p.x = 100 + p.id * 30;
      p.y = 40;
    }
    o.x = 400;
    o.y = 240;
    o.facing = Math.PI;
    h.x = 388;
    h.y = 240;
    h.facing = 0;
    h.tackleCd = 0;
    sim.ball.owner = o;
    sim.ball.lastTouch = o;
    return { sim, h, o };
  }

  it('da vicino il tasto diventa SPALLA: corpo a corpo con esito vario', () => {
    let won = 0;
    let fouls = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { sim, h, o } = duel({ seed });
      expect(sim.canShoulder(h, o)).toBe(true);
      const evs = run(sim, DT * 2, { ...NO_INPUT, shoot: true });
      const t = evs.find((e) => e.type === 'tackle');
      expect(t).toMatchObject({ shoulder: true });
      if (evs.some((e) => e.type === 'foul')) fouls++;
      else if (t && t.type === 'tackle' && t.won) won++;
    }
    expect(won).toBeGreaterThan(15);
    expect(won).toBeLessThan(55);
    // frontale: fallo raro
    expect(fouls).toBeLessThan(15);
  });

  it('senza regole realistiche niente spallata (resta la scivolata)', () => {
    const { sim, h, o } = duel({ realRules: false });
    expect(sim.canShoulder(h, o)).toBe(false);
    const evs = run(sim, DT * 2, { ...NO_INPUT, shoot: true });
    expect(evs.some((e) => e.type === 'slide')).toBe(true);
  });

  it('fallo lontano dalla porta: punizione da battere, falli contati', () => {
    let seen = false;
    for (let seed = 1; seed <= 80 && !seen; seed++) {
      const { sim, h, o } = duel({ seed });
      // spallata da dietro a centrocampo: quasi sempre fallo
      o.facing = 0;
      o.x = 400;
      h.x = 390;
      const evs = run(sim, DT * 2, { ...NO_INPUT, shoot: true });
      if (!evs.some((e) => e.type === 'foul')) continue;
      seen = true;
      expect(sim.stats.fouls![0]).toBe(1);
      expect(sim.phase).toBe('restart');
      expect(sim.restart).toMatchObject({ kind: 'punizione', team: 1 });
      run(sim, 1, NO_INPUT, (s) => !!s.restart?.placed);
      expect(sim.restart!.taker).toBe(o);
      for (const p of sim.teams[0]) if (!p.isGK) expect(Math.hypot(p.x - sim.ball.x, p.y - sim.ball.y)).toBeGreaterThan(40);
      run(sim, 3, NO_INPUT, (s) => s.phase === 'play');
      expect(sim.phase).toBe('play');
    }
    expect(seen).toBe(true);
  });

  it('partite intere a 5 e a 11 con le regole vere: si gioca, nessuna ripartenza bloccata', () => {
    for (const big of [false, true]) {
      let restarts = 0;
      let goals = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const sim = new MatchSim(cfg({
          seed,
          durationSec: 150,
          home: big ? expandTeam(TEAMS[0]) : TEAMS[0],
          away: big ? expandTeam(TEAMS[1]) : TEAMS[1],
          pitch: big ? bigPitch(PITCHES.stadio) : PITCHES.stadio,
        }));
        let inRestart = 0;
        let maxRestart = 0;
        for (let t = 0; t < 600 && sim.phase !== 'end'; t += DT) {
          sim.update(DT);
          for (const e of sim.events) if (e.type === 'restart') restarts++;
          sim.events.length = 0;
          inRestart = sim.phase === 'restart' ? inRestart + DT : 0;
          maxRestart = Math.max(maxRestart, inRestart);
        }
        expect(sim.phase).toBe('end');
        expect(maxRestart).toBeLessThan(4);
        goals += sim.score[0] + sim.score[1];
      }
      expect(restarts / 4).toBeGreaterThan(3);
      expect(goals / 4).toBeGreaterThan(1);
    }
  }, 60000);
});
