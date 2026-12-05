import { describe, expect, it } from 'vitest';
import { MatchSim } from '../src/sim/match';
import { TEAMS } from '../src/data/teams';
import { PITCHES, PITCH_ORDER } from '../src/data/pitches';
import type { MatchConfig, PitchDef } from '../src/sim/types';
import { weatherAllowed, alwaysNight } from '../src/data/weather';

function cfg(pitch: PitchDef, over: Partial<MatchConfig> = {}): MatchConfig {
  return { home: TEAMS[0], away: TEAMS[1], pitch, difficulty: 'normale', durationSec: 90, powerUps: false, goldenGoal: false, seed: 3, humanTeam: null, ...over };
}

/** Tempo di volo di un pallonetto uguale su due campi. */
function airTime(p: PitchDef): number {
  const sim = new MatchSim(cfg(p));
  for (let i = 0; i < 60 * 4; i++) sim.update(1 / 60);
  const b = sim.ball;
  b.owner = null;
  b.x = 420;
  b.y = 240;
  b.z = 0.1;
  b.vx = 40;
  b.vy = 0;
  b.vz = 260;
  let t = 0;
  while (b.z > 0 && t < 10) {
    sim.updateBallPhysics(1 / 60);
    t += 1 / 60;
  }
  return t;
}

describe('stadi nuovi', () => {
  it('sono nella lista dei campi e hanno il loro meteo', () => {
    for (const id of ['palazzetto', 'luna', 'deserto', 'bolgia'] as const) expect(PITCH_ORDER).toContain(id);
    expect(weatherAllowed('luna', 'pioggia')).toBe(false);
    expect(weatherAllowed('palazzetto', 'neve')).toBe(false);
    expect(weatherAllowed('deserto', 'vento')).toBe(true);
    expect(alwaysNight('luna')).toBe(true);
  });

  it('sulla Luna la palla resta in aria molto di più', () => {
    expect(airTime(PITCHES.luna)).toBeGreaterThan(airTime(PITCHES.stadio) * 2);
  });

  it('nella Bolgia chi è sotto corre di più', () => {
    const sim = new MatchSim(cfg(PITCHES.bolgia));
    const p = sim.teams[0][2];
    const v0 = sim.maxSpeed(p);
    sim.score = [0, 1];
    expect(sim.pushed(0)).toBe(true);
    expect(sim.maxSpeed(p)).toBeGreaterThan(v0);
    expect(sim.pushed(1)).toBe(false);
  });

  it('le partite si giocano fino in fondo su tutti i campi nuovi', () => {
    for (const id of ['palazzetto', 'luna', 'deserto', 'bolgia'] as const) {
      const sim = new MatchSim(cfg(PITCHES[id], { durationSec: 40 }));
      for (let i = 0; i < 60 * 120 && sim.phase !== 'end'; i++) {
        sim.update(1 / 60);
        sim.events.length = 0;
      }
      expect(sim.phase).toBe('end');
      expect(Number.isFinite(sim.ball.x)).toBe(true);
    }
  });
});
