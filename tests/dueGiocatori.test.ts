import { describe, expect, it } from 'vitest';
import { MatchSim, NO_INPUT } from '../src/sim/match';
import { TEAMS } from '../src/data/teams';
import { PITCHES } from '../src/data/pitches';
import type { MatchConfig } from '../src/sim/types';

function cfg(over: Partial<MatchConfig> = {}): MatchConfig {
  return { home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 120, powerUps: false, goldenGoal: false, seed: 8, humanTeam: 0, twoPlayer: true, ...over };
}

describe('due giocatori sullo stesso telefono', () => {
  it('il secondo giocatore guida la squadra ospite con i suoi comandi', () => {
    const sim = new MatchSim(cfg());
    expect(sim.second).not.toBeNull();
    for (let i = 0; i < 60 * 2; i++) sim.update(1 / 60);
    const p2 = sim.human2!;
    expect(p2.team).toBe(1);
    expect(sim.isHuman(p2)).toBe(true);
    expect(sim.isHumanTeam(1)).toBe(true);
    const y0 = p2.y;
    // il secondo va in basso, il primo sta fermo
    for (let i = 0; i < 60; i++) sim.update(1 / 60, NO_INPUT, { mx: 0, my: 1, shoot: false, pass: false, sprint: false });
    expect(sim.human2!.y).toBeGreaterThan(y0 + 20);
  });

  it('il secondo giocatore può tirare e segnare', () => {
    const sim = new MatchSim(cfg({ seed: 2 }));
    for (let i = 0; i < 60 * 2; i++) sim.update(1 / 60);
    // palla al secondo giocatore vicino alla porta di casa
    const p2 = sim.human2!;
    sim.ball.owner = p2;
    p2.x = 120;
    p2.y = sim.H / 2;
    let shot = false;
    const shootIn = (sh: boolean) => ({ mx: -1, my: 0, shoot: sh, pass: false, sprint: false });
    for (let i = 0; i < 20; i++) sim.update(1 / 60, NO_INPUT, shootIn(true));
    for (let i = 0; i < 3; i++) {
      sim.update(1 / 60, NO_INPUT, shootIn(false));
      if (sim.events.some((e) => e.type === 'shot' && e.team === 1)) shot = true;
    }
    expect(shot).toBe(true);
  });

  it('una partita intera tra due umani fermi arriva alla fine', () => {
    const sim = new MatchSim(cfg({ durationSec: 60, realRules: true, fouls: true }));
    for (let i = 0; i < 60 * 200 && sim.phase !== 'end'; i++) {
      sim.update(1 / 60, NO_INPUT, NO_INPUT);
      sim.events.length = 0;
      if (sim.phase === 'halftime') sim.resumeSecondHalf();
    }
    expect(sim.phase).toBe('end');
  });
});
