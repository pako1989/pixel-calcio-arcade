import { describe, expect, it } from 'vitest';
import { MatchSim } from '../src/sim/match';
import { TEAMS } from '../src/data/teams';
import { PITCHES } from '../src/data/pitches';
import type { MatchConfig } from '../src/sim/types';
import { Cronaca, matchMinute } from '../src/modes/cronaca';

function cfg(over: Partial<MatchConfig> = {}): MatchConfig {
  return {
    home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale',
    durationSec: 120, powerUps: false, goldenGoal: false, seed: 5, humanTeam: null, ...over,
  };
}

describe('telecronaca scritta', () => {
  it('il minuto è riportato su 90', () => {
    expect(matchMinute(60, 120)).toBe(45);
    expect(matchMinute(0, 120)).toBe(1);
    expect(matchMinute(120, 120)).toBe(90);
  });

  it('racconta una partita intera: inizio, gol e fine', () => {
    const sim = new MatchSim(cfg());
    const cr = new Cronaca();
    const feed = () => {
      for (const e of sim.events) {
        cr.feed(e, {
          teams: [sim.cfg.home.short, sim.cfg.away.short],
          name: (t, i) => (i === undefined || i < 0 ? undefined : sim.teams[t][i]?.def.name),
          elapsed: sim.elapsed,
          duration: sim.cfg.durationSec,
          score: sim.score,
        });
      }
      sim.events.length = 0;
    };
    feed();
    for (let i = 0; i < 60 * 300 && sim.phase !== 'end'; i++) {
      sim.update(1 / 60);
      feed();
    }
    const all = cr.lines.map((l) => l.text);
    expect(all[0]).toContain("Fischio d'inizio");
    expect(all[all.length - 1]).toContain('Triplice fischio');
    const goals = sim.score[0] + sim.score[1];
    expect(cr.highlights(999).filter((l) => l.kind === 'goal').length).toBe(goals);
    // le righe minori non intasano: al massimo una ogni 2,5 secondi
    expect(cr.lines.length).toBeLessThan(200);
    for (const l of cr.lines) expect(l.minute).toBeGreaterThanOrEqual(1);
  });
});

describe('stanchezza e infortuni', () => {
  it('senza opzioni la stanchezza resta spenta', () => {
    const sim = new MatchSim(cfg());
    expect(sim.tiring).toBe(false);
    expect(new MatchSim(cfg({ fatigue: true })).tiring).toBe(true);
  });

  it('chi scatta sfinito si stira e la CPU lo cambia subito', () => {
    const sim = new MatchSim(cfg({ fatigue: true, seed: 9 }));
    for (let i = 0; i < 60 * 4; i++) sim.update(1 / 60);
    const p = sim.teams[1][2];
    const name = p.def.name;
    let injured = false;
    let subbed = false;
    for (let i = 0; i < 60 * 60 && !subbed; i++) {
      p.fitness = 0.45;
      if (p.out <= 0) p.sprinting = true;
      sim.update(1 / 60);
      for (const e of sim.events) {
        if (e.type === 'injury' && e.team === 1 && e.idx === 2) injured = true;
        if (e.type === 'sub' && e.team === 1 && e.outName === name) subbed = true;
      }
      sim.events.length = 0;
      if (sim.phase === 'end') break;
    }
    expect(injured).toBe(true);
    expect(subbed).toBe(true);
    expect(sim.subsLeft[1]).toBeLessThan(3);
  });

  it('con la stanchezza si cambia anche dalla pausa, senza no', () => {
    const on = new MatchSim(cfg({ fatigue: true, humanTeam: 0 }));
    for (let i = 0; i < 60 * 3; i++) on.update(1 / 60);
    expect(on.substitute(0, 2, 0)).toBe(false);
    expect(on.substitute(0, 2, 0, true)).toBe(true);
    const off = new MatchSim(cfg({ humanTeam: 0 }));
    for (let i = 0; i < 60 * 3; i++) off.update(1 / 60);
    expect(off.substitute(0, 2, 0, true)).toBe(false);
  });
});
