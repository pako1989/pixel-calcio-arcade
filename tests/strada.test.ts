import { describe, expect, it } from 'vitest';
import { MatchSim, pushOutOfBlock } from '../src/sim/match';
import { PITCHES, STREET_PITCHES } from '../src/data/pitches';
import { TEAMS } from '../src/data/teams';
import type { MatchConfig } from '../src/sim/types';
import { newTally } from '../src/modes/tally';
import type { MatchOutcome } from '../src/modes/modes';
import {
  applyStradaResult, CAMPETTI, FINAL_IDX, newStrada, resolveRecruit, respectOf, rulesMods, stradaLaunch, stradaTeam, surpriseRule, unlocked,
} from '../src/modes/strada';

function cfg(over: Partial<MatchConfig> = {}): MatchConfig {
  return { home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.cortile, difficulty: 'normale', durationSec: 90, powerUps: false, goldenGoal: false, seed: 11, humanTeam: null, ...over };
}

function run(sim: MatchSim, maxSec = 400) {
  for (let t = 0; t < maxSec && sim.phase !== 'end'; t += 1 / 60) {
    sim.update(1 / 60);
    sim.events.length = 0;
  }
}

function past(sim: MatchSim) {
  for (let i = 0; i < 120; i++) sim.update(1 / 60);
  sim.events.length = 0;
}

const cap = { name: 'Totò', number: 10, look: { skin: 1, hair: 1, hairStyle: 1 } };

function outcome(idx: number, score: [number, number], replay = false, extra?: Parameters<typeof rulesMods>[0][number]): MatchOutcome {
  const tally = newTally();
  tally.goals = [...score];
  return {
    launch: { mode: 'strada', modeData: { idx, replay, extraRule: extra }, config: cfg({ humanTeam: 0 }) },
    result: { score, stats: { shots: [0, 0], passes: [0, 0], tackles: [0, 0], possession: [50, 50] }, goldenGoal: false, scorers: [] },
    tally,
  };
}

describe('campetti di strada', () => {
  it('tutti i campetti di strada con tutte le loro regole arrivano in fondo senza NaN', () => {
    for (const c of CAMPETTI) {
      const sim = new MatchSim(cfg({ pitch: PITCHES[c.pitch], mods: rulesMods(c.rules), goldenGoal: true, seed: 3 }));
      run(sim);
      expect(sim.phase).toBe('end');
      for (const p of sim.players) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
    expect(STREET_PITCHES).toHaveLength(CAMPETTI.length);
  });

  it('la palla rimbalza su un muro in campo e conta come sponda', () => {
    const sim = new MatchSim(cfg({ pitch: PITCHES.mercato }));
    past(sim);
    for (const p of sim.players) {
      p.x = 20;
      p.y = 20;
    }
    const bl = sim.pitch.blocks![0];
    const b = sim.ball;
    b.owner = null;
    b.x = bl.x - 10;
    b.y = bl.y + bl.h / 2;
    b.z = 0;
    b.vz = 0;
    b.vx = 300;
    b.vy = 0;
    b.shotFrom = { x: 100, y: b.y };
    b.banked = false;
    for (let i = 0; i < 6; i++) sim.update(1 / 60);
    expect(b.vx).toBeLessThan(0);
    expect(b.banked).toBe(true);
    expect(b.x).toBeLessThan(bl.x);
  });

  it('i giocatori non entrano nei muri', () => {
    const bl = { kind: 'auto' as const, x: 100, y: 100, w: 40, h: 20, z: 20 };
    const q = pushOutOfBlock(bl, 120, 105, 6)!;
    expect(q.y).toBeLessThanOrEqual(94);
    expect(pushOutOfBlock(bl, 10, 10, 6)).toBeNull();
  });

  it('niente portiere: chi sta dietro diventa un giocatore di movimento', () => {
    const sim = new MatchSim(cfg({ pitch: PITCHES.sottopasso, mods: { noKeeper: true } }));
    expect(sim.players.some((p) => p.isGK)).toBe(false);
    // la squadra originale non viene toccata
    expect(TEAMS[0].players[0].role).toBe('GK');
  });

  it('gol da troppo lontano annullato, da vicino valido', () => {
    const shoot = (fromX: number) => {
      const sim = new MatchSim(cfg({ pitch: PITCHES.lungomare, mods: { shotLine: 0.26 } }));
      past(sim);
      const shooter = sim.teams[0][4];
      shooter.x = fromX;
      shooter.y = sim.H / 2;
      sim.teams[1][0].y = 10;
      for (const p of sim.teams[1]) p.y = 10;
      sim.kickBall(shooter, 0, 900, 0, 0);
      const ev: string[] = [];
      for (let i = 0; i < 120 && sim.phase === 'play'; i++) {
        sim.update(1 / 60);
        ev.push(...sim.events.map((e) => e.type));
        sim.events.length = 0;
      }
      return { sim, ev };
    };
    const far = shoot(300);
    expect(far.ev).toContain('nogoal');
    expect(far.sim.score[0]).toBe(0);
    const near = shoot(far.sim.W - 120);
    expect(near.ev).toContain('goal');
    expect(near.sim.score[0]).toBe(1);
  });

  it('primo a 3: la partita finisce al terzo gol', () => {
    const sim = new MatchSim(cfg({ mods: { firstTo: 3 }, durationSec: 600 }));
    past(sim);
    sim.score = [2, 0];
    const b = sim.ball;
    b.owner = null;
    b.lastTouch = sim.teams[0][4];
    b.touchFrom = null;
    b.x = sim.W - 6;
    b.y = sim.H / 2;
    b.z = 0;
    b.vx = 400;
    b.vy = 0;
    for (let i = 0; i < 300 && sim.phase !== 'end'; i++) sim.update(1 / 60);
    expect(sim.score[0]).toBe(3);
    expect(sim.phase).toBe('end');
  });

  it('niente scivolate: la CPU non scivola mai', () => {
    const sim = new MatchSim(cfg({ pitch: PITCHES.parcheggio, mods: { noSlide: true }, seed: 9 }));
    let slides = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      sim.update(1 / 60);
      slides += sim.players.filter((p) => p.state === 'slide').length;
      sim.events.length = 0;
    }
    expect(slides).toBe(0);
  });

  it('sponda doppia: un gol di sponda vale 2', () => {
    const sim = new MatchSim(cfg({ mods: { goalBonus: { banked: 1 } } }));
    past(sim);
    const b = sim.ball;
    b.owner = null;
    b.lastTouch = sim.teams[0][4];
    b.banked = true;
    b.x = sim.W - 6;
    b.y = sim.H / 2;
    b.z = 0;
    b.vx = 400;
    b.vy = 0;
    for (let i = 0; i < 20 && sim.phase === 'play'; i++) sim.update(1 / 60);
    expect(sim.score[0]).toBe(2);
  });
});

describe('modalità calcio di strada', () => {
  it('rispetto, campetti aperti, finale solo dopo tutte le bande', () => {
    const s = newStrada('Rione', cap, 0, 'normale');
    expect(unlocked(s, 0)).toBe(true);
    expect(unlocked(s, 1)).toBe(false);
    const rep = applyStradaResult(s, outcome(0, [3, 0]), '2026-12-09');
    expect(rep.firstWin).toBe(true);
    expect(rep.got[0] && rep.got[2]).toBe(true); // vittoria e porta inviolata
    expect(respectOf(s)).toBe(2);
    expect(unlocked(s, 1)).toBe(true);
    expect(s.recruit).toBe(0);
    resolveRecruit(s, 2);
    expect(s.mates[2].name).toBe(CAMPETTI[0].talent.name);
    expect(stradaTeam(s).players[2].name).toBe(CAMPETTI[0].talent.name);
    // finale chiusa finché manca una banda
    for (let i = 0; i < FINAL_IDX; i++) s.stars[i] = [true, true, i % 2 === 0];
    expect(unlocked(s, FINAL_IDX)).toBe(true);
    s.stars[3] = [false, true, true];
    expect(unlocked(s, FINAL_IDX)).toBe(false);
  });

  it('rivincita: regola a sorpresa diversa da quelle del campetto e monete del giorno una volta', () => {
    const s = newStrada('Rione', cap, 0, 'normale');
    s.stars[0] = [true, false, false];
    const day = '2026-12-09';
    const r = surpriseRule(0, day);
    expect(CAMPETTI[0].rules).not.toContain(r);
    const launch = stradaLaunch(s, 0, (_h, a) => a, day);
    expect((launch.modeData as { extraRule: string }).extraRule).toBe(r);
    const rep = applyStradaResult(s, outcome(0, [2, 1], true, r), day);
    expect(rep.dailyCoins).toBeGreaterThan(0);
    const rep2 = applyStradaResult(s, outcome(0, [2, 1], true, r), day);
    expect(rep2.dailyCoins).toBe(0);
  });

  it('vincere la finale chiude la storia', () => {
    const s = newStrada('Rione', cap, 0, 'normale');
    for (let i = 0; i < FINAL_IDX; i++) s.stars[i] = [true, true, true];
    const rep = applyStradaResult(s, outcome(FINAL_IDX, [5, 2]), '2026-12-09');
    expect(rep.finished).toBe(true);
    expect(s.finished).toBe(true);
  });
});
