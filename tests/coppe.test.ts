import { describe, expect, it } from 'vitest';
import { NATIONS, nationTeam } from '../src/data/nations';
import { TEAMS, expandTeam } from '../src/data/teams';
import {
  applyCupResult,
  cupPrize,
  groupTable,
  koRounds,
  lastDayHint,
  newCup,
  placement,
  userFixture,
  winnerOf,
  type CupState,
} from '../src/modes/cups';
import { exportTemplate, parseCustomFile, activateCustom } from '../src/data/custom';

/** Gioca tutte le partite del giocatore con lo stesso risultato finché si può. */
function playAll(st: CupState, my: number, opp: number) {
  const steps: string[] = [];
  for (let i = 0; i < 20 && userFixture(st); i++) steps.push(applyCupResult(st, my, opp));
  return steps;
}

describe('nazionali', () => {
  it('40 nazionali con id unici, 12 cognomi e 5 giocatori del paese', () => {
    expect(NATIONS.length).toBe(40);
    expect(new Set(NATIONS.map((n) => n.id)).size).toBe(40);
    const clubIds = new Set(TEAMS.map((t) => t.id));
    for (const n of NATIONS) {
      expect(clubIds.has(n.id)).toBe(false);
      expect(n.names.length).toBeGreaterThanOrEqual(12);
      const t = nationTeam(n.id);
      expect(t.players.length).toBe(5);
      for (const p of t.players) expect(n.names).toContain(p.name);
    }
  });
  it('a 11 contro 11 anche i nuovi giocatori hanno cognomi del paese', () => {
    const t = expandTeam(nationTeam('jpn'));
    expect(t.players.length).toBe(11);
    for (const p of t.players) expect(nationTeam('jpn').namePool).toContain(p.name);
  });
});

describe('Mondiale', () => {
  it('32 nazioni in 8 gironi da 4, vincendo tutto si diventa campioni in 7 partite', () => {
    const st = newCup({ comp: 'mondiale', teamId: 'ita', difficulty: 'normale', size: 32, formation: '4-4-2', big: true, seed: 42 });
    expect(st.groups.length).toBe(8);
    const all = st.groups.flat();
    expect(new Set(all).size).toBe(32);
    expect(all).toContain('ita');
    expect(st.host).toBeDefined();
    expect(st.groups[0][0]).toBe(st.host);
    const steps = playAll(st, 2, 0);
    expect(steps.length).toBe(7);
    expect(steps[steps.length - 1]).toBe('campione');
    expect(st.champion).toBe('ita');
    expect(st.ko.third).toBeDefined();
    expect(placement(st)).toBe('campione');
    expect(cupPrize(st).coins).toBeGreaterThan(300);
  });

  it('qualificazioni: girone di zona, poi il Mondiale', () => {
    const st = newCup({ comp: 'mondiale', teamId: 'bra', difficulty: 'normale', size: 16, formation: '1-2-1', big: false, qualifiers: true, seed: 7 });
    expect(st.phase).toBe('qual');
    expect(st.qual!.teams.length).toBe(4);
    applyCupResult(st, 3, 0);
    applyCupResult(st, 3, 0);
    expect(lastDayHint(st)).toMatch(/qualificato|pareggio|Vinci/);
    expect(applyCupResult(st, 3, 0)).toBe('qualificato');
    expect(st.phase).toBe('gironi');
    expect(st.groups.flat()).toContain('bra');
    expect(st.groups.length).toBe(4);
  });

  it('chi perde le qualificazioni vede comunque finire il Mondiale', () => {
    const st = newCup({ comp: 'mondiale', teamId: 'crc', difficulty: 'facile', size: 32, formation: '1-2-1', big: false, qualifiers: true, seed: 11 });
    const steps = playAll(st, 0, 4);
    expect(steps[steps.length - 1]).toBe('eliminato');
    expect(st.phase).toBe('fine');
    expect(st.champion).toBeDefined();
    expect(placement(st)).toBe('qual');
    expect(st.groups.flat()).not.toContain('crc');
  });

  it('semifinale persa: si gioca la finale per il 3° posto', () => {
    const st = newCup({ comp: 'mondiale', teamId: 'fra', difficulty: 'normale', size: 16, formation: '1-2-1', big: false, seed: 3 });
    // gironi e quarti vinti, semifinale persa
    for (let i = 0; i < 4; i++) applyCupResult(st, 2, 0);
    expect(applyCupResult(st, 0, 1)).toBe('finalina');
    expect(userFixture(st)?.key).toBe('third');
    expect(applyCupResult(st, 1, 1, [5, 4])).toBe('terzo');
    expect(st.phase).toBe('fine');
    expect(placement(st)).toBe('terzo');
    expect(st.champion).toBeDefined();
  });
});

describe('Coppa dei Campioni', () => {
  it('16 club in 4 gironi; eliminati ai gironi, la coppa finisce da sola', () => {
    const st = newCup({ comp: 'coppa', teamId: 'rondini', difficulty: 'normale', size: 16, formation: '1-2-1', big: false, seed: 99 });
    expect(st.groups.length).toBe(4);
    expect(new Set(st.groups.flat()).size).toBe(16);
    const steps = playAll(st, 0, 3);
    expect(steps).toEqual(['giornata', 'giornata', 'eliminato']);
    expect(placement(st)).toBe('gironi');
    expect(st.ko.results.length).toBe(koRounds(st));
    for (const r of st.ko.results) for (const m of r) if (m.ga === m.gb) expect(m.pens).toBeDefined();
    expect(st.ko.third).toBeUndefined();
  });

  it('classifiche giuste e tabellone 1° contro 2° di un altro girone', () => {
    const st = newCup({ comp: 'coppa', teamId: 'lupi', difficulty: 'normale', size: 8, formation: '1-2-1', big: false, seed: 5 });
    for (let i = 0; i < 3; i++) applyCupResult(st, 1, 1);
    for (let g = 0; g < st.groups.length; g++) {
      const t = groupTable(st, g);
      expect(t.reduce((a, r) => a + r.g, 0)).toBe(12);
      for (let i = 1; i < t.length; i++) expect(t[i - 1].pt).toBeGreaterThanOrEqual(t[i].pt);
    }
    const [a1, b2, b1, a2] = st.ko.bracket;
    expect(groupTable(st, 0)[0].id).toBe(a1);
    expect(groupTable(st, 1)[1].id).toBe(b2);
    expect(groupTable(st, 1)[0].id).toBe(b1);
    expect(groupTable(st, 0)[1].id).toBe(a2);
    expect(st.champion ?? winnerOf(st.ko.results[0]?.[0] ?? { a: 'x', b: 'y', ga: 1, gb: 0 })).toBeDefined();
  });

  it('pareggio a eliminazione diretta: decidono i rigori', () => {
    const st = newCup({ comp: 'coppa', teamId: 'draghi', difficulty: 'normale', size: 8, formation: '1-2-1', big: false, seed: 1 });
    for (let i = 0; i < 3; i++) applyCupResult(st, 3, 0);
    expect(st.phase).toBe('ko');
    expect(applyCupResult(st, 2, 2, [4, 3])).toBe('avanti');
    const m = st.ko.results[0].find((x) => x.a === 'draghi' || x.b === 'draghi')!;
    expect(m.pens).toBeDefined();
    expect(winnerOf(m)).toBe('draghi');
  });
});

describe('PERSONALIZZA con le nazionali', () => {
  it('il modello ha le nazionali e il file le rinomina', () => {
    const t = exportTemplate() as { nazionali: { id: string; nome: string }[]; squadreManager: { id: string }[] };
    expect(t.nazionali.length).toBe(40);
    expect(t.squadreManager.some((s) => s.id === 'ita')).toBe(false);
    const res = parseCustomFile(JSON.stringify({ nazionali: [{ id: 'ita', nome: 'Azzurri Pixel', sigla: 'AZP' }] }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    activateCustom(res.diff ?? null);
    expect(nationTeam('ita').name).toBe('Azzurri Pixel');
    expect(nationTeam('ita').short).toBe('AZP');
    activateCustom(null);
    expect(nationTeam('ita').name).toBe('Italia');
  });
});
