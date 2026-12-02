import { describe, expect, it } from 'vitest';
import { EPISODES, heroTeam, rivalTeam } from '../src/modes/leggendaStory';
import { MY_TECHS, TECHS, TECH_OWNER } from '../src/modes/leggenda';
import { PRE_EVENTS, pickEvent } from '../src/modes/leggendaEventi';
import { RECRUITS, STAR_CARDS, cardById } from '../src/modes/leggendaStelle';
import { newCareer } from '../src/modes/career';
import { newPro, proBefore, proTeams, roccoOut } from '../src/modes/pro';

describe('Leggenda: terzo arco (Il vento del mondo)', () => {
  it('Dario gioca con la Francia negli episodi 16-18 e torna alla festa finale', () => {
    const has = (ep: number, id: string) => heroTeam(ep).players.some((p) => p.id === id);
    expect(has(14, 'dario')).toBe(true);
    for (const ep of [15, 16, 17]) {
      expect(has(ep, 'dario')).toBe(false);
      expect(has(ep, 'axel')).toBe(true);
    }
    expect(rivalTeam(15).players.some((p) => p.id === 'dariofr')).toBe(true);
    expect(has(18, 'dario')).toBe(true);
    // nessun giocatore in entrambe le squadre
    for (let ep = 0; ep < EPISODES.length; ep++) {
      const mine = new Set(heroTeam(ep).players.map((p) => p.id));
      for (const p of rivalTeam(ep).players) expect(mine.has(p.id), `ep ${ep} ${p.id}`).toBe(false);
    }
  });

  it('le tecniche nuove sono nel libro, hanno un proprietario e si imparano', () => {
    for (const id of ['zero', 'leone', 'vuoto', 'crepuscolo', 'eterno']) {
      expect(MY_TECHS).toContain(id);
      expect(TECH_OWNER[id]).toBeTruthy();
      expect(TECHS[id].unlock).toBeTruthy();
    }
    expect(TECHS.crepuscolo.partner).toBe('axel');
    const taught = EPISODES.flatMap((e) => [...(e.teaches ?? []), ...e.script.map((s) => s.unlock).filter(Boolean)]);
    expect(taught).toContain('eterno');
    expect(taught).toContain('zero');
    expect(taught).toContain('vuoto');
  });

  it('le tecniche avversarie citate nei dialoghi esistono e le usa davvero qualcuno', () => {
    for (let ep = 14; ep < EPISODES.length; ep++) {
      const techs = new Set(rivalTeam(ep).players.flatMap((p) => p.techs));
      for (const ev of EPISODES[ep].script) if (ev.when === 'rivalTech') expect(techs.has(String(ev.arg)), `ep ${ep} ${ev.arg}`).toBe(true);
    }
  });

  it('i nuovi rivali diventano carte, ma Dario non ha una carta doppia', () => {
    for (const ep of [14, 15, 16, 17]) for (const id of RECRUITS[ep]) expect(cardById(id), id).toBeTruthy();
    expect(cardById('dariofr')).toBeUndefined();
    expect(STAR_CARDS.filter((c) => c.base.name.startsWith('Dario')).length).toBe(1);
  });

  it('gli imprevisti nuovi arrivano solo nel terzo arco', () => {
    const late = PRE_EVENTS.filter((e) => (e.from ?? 0) >= 14).map((e) => e.id);
    expect(late.length).toBeGreaterThanOrEqual(4);
    const one = () => 0.1;
    for (let i = 0; i < 50; i++) {
      const ev = pickEvent(5, () => (i / 50 + 0.001) % 1, undefined);
      if (ev) expect(late).not.toContain(ev.id);
    }
    expect(pickEvent(16, one)).not.toBeNull();
    // la sciarpa da dare a Dario non capita quando Dario è in Francia
    for (let i = 0; i < 50; i++) expect(pickEvent(16, () => (i / 50 + 0.001) % 1)?.id).not.toBe('sciarpa');
  });
});

describe('Diventa un mito: storie delle stagioni da pro', () => {
  const career = () => {
    const c = newCareer({ name: 'Nico', number: 10, look: { skin: 1, hair: 0, hairStyle: 0 } }, 'normale');
    c.pro = newPro(c);
    return c;
  };

  it('ogni stagione ha i suoi capitoli, una volta sola', () => {
    const c = career();
    const p = c.pro!;
    for (let season = 1; season <= 6; season++) {
      p.season = season;
      p.round = 2;
      const first = proBefore(c);
      expect(first.length, `stagione ${season}`).toBeGreaterThan(2);
      expect(p.seen).toContain(`saga${season}.2`);
      const again = proBefore(c);
      expect(again.length).toBeLessThan(first.length);
    }
  });

  it('con Rocco infortunato non gioca e non parla prima delle partite', () => {
    const c = career();
    const p = c.pro!;
    p.season = 5;
    p.round = 3;
    expect(roccoOut(p)).toBe(true);
    p.rocco = 'lupi';
    const { opp, mine } = proTeams(c, p);
    expect([...opp.players, ...mine.players].some((x) => x.name === 'Ferraro')).toBe(false);
    for (let r = 2; r < 6; r++) {
      p.round = r;
      expect(proBefore(c).some((l) => l.who === 'rocco'), `giornata ${r}`).toBe(r === 2 || r === 5);
    }
  });
});
