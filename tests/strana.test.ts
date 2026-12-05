import { describe, expect, it } from 'vitest';
import { applyStrana, prevDay, STRANE, stranaFor, stranaState } from '../src/modes/strana';
import { MatchSim } from '../src/sim/match';
import { TEAMS } from '../src/data/teams';
import { PITCHES } from '../src/data/pitches';
import type { MatchConfig } from '../src/sim/types';

function cfg(over: Partial<MatchConfig> = {}): MatchConfig {
  return { home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 120, powerUps: false, goldenGoal: false, seed: 4, humanTeam: null, ...over };
}

describe('partita del giorno con regola strana', () => {
  it('stessa regola per tutto il giorno, e cambia nei giorni', () => {
    expect(stranaFor('2026-12-02').rule.id).toBe(stranaFor('2026-12-02').rule.id);
    const ids = new Set<string>();
    for (let d = 1; d <= 28; d++) ids.add(stranaFor(`2026-11-${String(d).padStart(2, '0')}`).rule.id);
    expect(ids.size).toBeGreaterThan(6);
    for (const r of STRANE) expect(r.desc.length).toBeGreaterThan(5);
  });

  it('paga solo la prima vittoria del giorno e conta la serie', () => {
    expect(prevDay('2026-03-01')).toBe('2026-02-28');
    const s = stranaState(undefined, '2026-12-01');
    expect(applyStrana(s, false, '2026-12-01').coins).toBe(0);
    const a = applyStrana(s, true, '2026-12-01');
    expect(a.first).toBe(true);
    expect(applyStrana(s, true, '2026-12-01').coins).toBe(0);
    const b = applyStrana(s, true, '2026-12-02');
    expect(s.streak).toBe(2);
    expect(b.coins).toBeGreaterThan(a.coins);
    applyStrana(s, true, '2026-12-05');
    expect(s.streak).toBe(1);
    expect(s.total).toBe(3);
  });

  it('CHI SEGNA VINCE: la partita finisce al primo gol', () => {
    const sim = new MatchSim(cfg({ mods: { suddenDeath: true }, durationSec: 600 }));
    for (let i = 0; i < 60 * 600 && sim.phase !== 'end'; i++) {
      sim.update(1 / 60);
      sim.events.length = 0;
    }
    expect(sim.phase).toBe('end');
    expect(sim.score[0] + sim.score[1]).toBe(1);
  });

  it('MINUTI D\'ORO: un gol negli ultimi secondi vale doppio', () => {
    const sim = new MatchSim(cfg({ mods: { finalDouble: 999 }, durationSec: 300 }));
    let bonus = 0;
    for (let i = 0; i < 60 * 300 && sim.phase !== 'end' && !bonus; i++) {
      sim.update(1 / 60);
      for (const e of sim.events) if (e.type === 'goal') bonus = e.bonus ?? 0;
      sim.events.length = 0;
    }
    expect(bonus).toBe(1);
    expect(sim.score[0] + sim.score[1]).toBeGreaterThanOrEqual(2);
  });

  it('PALLONE GIGANTE resta attivo', () => {
    const sim = new MatchSim(cfg({ mods: { giantBall: true } }));
    for (let i = 0; i < 60 * 20; i++) sim.update(1 / 60);
    expect(sim.giant[0]).toBeGreaterThan(0);
    expect(sim.giant[1]).toBeGreaterThan(0);
  });
});
