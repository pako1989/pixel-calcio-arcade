import { describe, expect, it } from 'vitest';
import { newCareer } from '../src/modes/career';
import type { MatchOutcome } from '../src/modes/modes';
import { newTally } from '../src/modes/tally';
import {
  applyProResult, ensureVita, haggleOffers, newPro, opponentOf, proBefore, proCast, proLaunch, proRetireLines, PRO_ROUNDS, retire, signOffer, skipLines, skipRound,
} from '../src/modes/pro';
import { addHeat, applyFx, bodyMod, canRush, injuryRisk, lifeChoice, physio, RIVAL_IDX } from '../src/modes/proVita';

function outcome(launch: MatchOutcome['launch'], score: [number, number], heroGoals = 0, rivalGoals = 0): MatchOutcome {
  const tally = newTally();
  tally.players[0][4] = { goals: heroGoals, assists: 0, shots: heroGoals + 2, passes: 6, tackles: 1, saves: 0, tricks: 0, fouls: 0, reds: 0 };
  tally.players[1][RIVAL_IDX] = { goals: rivalGoals, assists: 0, shots: 2, passes: 3, tackles: 0, saves: 0, tricks: 0, fouls: 0, reds: 0 };
  return {
    launch,
    result: { score, stats: { shots: [5, 3], passes: [10, 8], tackles: [3, 3], possession: [50, 50] }, goldenGoal: false, scorers: [] },
    tally,
  };
}

const hero = { name: 'Nico', number: 10, look: { skin: 0, hair: 0, hairStyle: 0 } };

function pro() {
  const c = newCareer(hero, 'normale');
  c.finished = true;
  c.pro = newPro(c);
  ensureVita(c);
  return c;
}

describe('vita da campione', () => {
  it('salvataggi vecchi: rivale e forma creati al volo', () => {
    const c = pro();
    delete c.pro!.rival;
    delete c.pro!.fitness;
    expect(proBefore(c).length).toBeGreaterThan(0);
    expect(c.pro!.rival).toBeDefined();
    expect(c.pro!.fitness).toBe(100);
    expect(proCast(c).rivale.name).toContain(c.pro!.rival!.name);
  });

  it('il rivale gioca nella sua squadra e gli scontri diretti contano', () => {
    const c = pro();
    const p = c.pro!;
    const rv = p.rival!;
    expect(rv.club).not.toBe(p.club);
    expect(rv.club).not.toBe(p.rocco);
    // avanza fino alla giornata contro il rivale
    let guard = 0;
    while (opponentOf(p) !== rv.club && guard++ < PRO_ROUNDS) {
      p.choice = undefined;
      p.injury = undefined;
      applyProResult(c, outcome(proLaunch(c, (_h, a) => a), [1, 1]));
    }
    expect(opponentOf(p)).toBe(rv.club);
    p.injury = undefined;
    const l = proLaunch(c, (_h, a) => a);
    expect(l.config.away.players[RIVAL_IDX].name).toBe(rv.name);
    expect(proBefore(c).some((x) => x.who === 'rivale')).toBe(true);
    applyProResult(c, outcome(l, [2, 1], 2, 1));
    expect(rv.met).toBe(1);
    expect(rv.w).toBe(1);
    expect(rv.myGoals).toBe(2);
    expect(rv.hisGoals).toBe(1);
    if (p.round < PRO_ROUNDS) expect(p.choice?.who).toBe('rivale');
  });

  it('amici o nemici per sempre', () => {
    const c = pro();
    const rv = c.pro!.rival!;
    expect(addHeat(rv, 100)).toBe('nemici');
    expect(addHeat(rv, -100)).toBeUndefined();
    expect(rv.bond).toBeUndefined();
    expect(addHeat(rv, -100)).toBe('amici');
  });

  it('infortuni: rischio, stop, fisioterapia, ricaduta', () => {
    const c = pro();
    const p = c.pro!;
    const fresh = injuryRisk(p);
    p.fitness = 20;
    expect(injuryRisk(p)).toBeGreaterThan(fresh);
    p.injury = { kind: 'medio', name: 'Stiramento', left: 3, rushed: 0, physio: false };
    expect(canRush(p)).toBe(true);
    const def = proLaunch(c, (_h, a) => a).config.home.players[4];
    p.injury = undefined;
    p.fitness = 100;
    const ok = proLaunch(c, (_h, a) => a).config.home.players[4];
    expect(def.stats.speed).toBeLessThan(ok.stats.speed);
    expect(bodyMod(ok, { fitness: 100 })).toBe(ok);
    p.injury = { kind: 'grave', name: 'Menisco', left: 4, rushed: 0, physio: false };
    expect(canRush(p)).toBe(false);
    expect(physio(p)).toBe(true);
    expect(p.injury!.left).toBe(3);
    expect(physio(p)).toBe(false);
    const round = p.round;
    const r = skipRound(c);
    expect(p.round).toBe(round + 1);
    expect(p.injury!.left).toBe(2);
    expect(skipLines(c, r).length).toBeGreaterThan(0);
    for (const s of Object.values(p.table)) expect(s.p).toBe(1);
  });

  it('in una stagione lunga ci si fa male ogni tanto, non sempre', () => {
    let inj = 0;
    let seasons = 0;
    for (let k = 0; k < 12; k++) {
      const c = pro();
      c.hero.name = 'Nico' + 'x'.repeat(k);
      const p = c.pro!;
      while (p.season <= 3) {
        if (p.phase === 'league') {
          p.choice = undefined;
          if (p.injury) skipRound(c);
          else applyProResult(c, outcome(proLaunch(c, (_h, a) => a), [1 + (p.round % 2), 1], p.round % 2));
        } else if (p.phase === 'nazionale') applyProResult(c, outcome(proLaunch(c, (_h, a) => a), [1, 0]));
        else {
          seasons++;
          signOffer(c, p.offers[0]);
        }
      }
      inj += p.injuries ?? 0;
    }
    const perSeason = inj / seasons;
    expect(perSeason).toBeGreaterThan(0.1);
    expect(perSeason).toBeLessThan(1.2);
  });

  it('mercato di gennaio: cambi squadra a metà stagione', () => {
    const c = pro();
    const p = c.pro!;
    p.reputation = 40;
    for (let r = 0; r < 3; r++) {
      p.injury = undefined;
      applyProResult(c, outcome(proLaunch(c, (_h, a) => a), [1, 0]));
    }
    expect(p.round).toBe(3);
    const ch = p.choice!;
    if (ch.id.startsWith('riv')) return; // stessa giornata del rivale: va bene così
    expect(ch.title).toBe('MERCATO DI GENNAIO');
    const move = ch.options[0].fx.move!;
    applyFx(c, p, ch.options[0].fx);
    expect(p.club).toBe(move);
    expect(p.flags).toContain('mercenario');
    expect(opponentOf(p)).toBeDefined();
    p.injury = undefined;
    expect(proLaunch(c, (_h, a) => a).config.home.id).toBe(move);
  });

  it('scelte fuori dal campo e trattativa di Max', () => {
    const c = pro();
    const p = c.pro!;
    p.round = 1;
    const ch = lifeChoice(p)!;
    expect(ch.options.length).toBeGreaterThanOrEqual(2);
    // la stessa non torna subito
    p.round = 4;
    const ch2 = lifeChoice(p);
    expect(ch2?.title).not.toBe(ch.title);
    // mercato estivo
    p.phase = 'offers';
    p.offers = [{ club: 'rondini', salary: 20, role: 'titolare', renew: true }, { club: 'lupi', salary: 30, role: 'titolare' }, { club: 'zebre', salary: 30, role: 'titolare' }];
    const before = p.offers.reduce((a, o) => a + o.salary, 0);
    expect(haggleOffers(c).length).toBeGreaterThan(0);
    expect(haggleOffers(c)).toBe('');
    expect(p.offers[0].renew).toBe(true);
    expect(p.offers.reduce((a, o) => a + o.salary, 0)).toBeGreaterThanOrEqual(before - 30);
  });

  it('l\'addio racconta le scelte', () => {
    const c = pro();
    const p = c.pro!;
    p.loyalty = 5;
    p.injuries = 3;
    p.flags = ['maestro'];
    retire(c);
    const txt = proRetireLines(c).map((l) => l.text).join(' ');
    expect(txt).toContain('maglia');
    expect(txt).toContain('vivaio');
    expect(proRetireLines(c).some((l) => l.who === 'medico')).toBe(true);
    expect(proRetireLines(c).some((l) => l.who === 'rivale')).toBe(true);
  });
});
