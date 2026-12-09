import { describe, expect, it } from 'vitest';
import { CAST, EPISODES, heroTeam, rivalTeam } from '../src/modes/leggendaStory';
import { BONUS_GOALS, EpicMatch, MY_TECHS, TECHS, TECH_OWNER, bonusMet, bonusOf } from '../src/modes/leggenda';
import { PRE_EVENTS, pickEvent } from '../src/modes/leggendaEventi';
import { RECRUITS, cardById } from '../src/modes/leggendaStelle';
import { TROPHIES } from '../src/modes/trophies';

describe('Leggenda: quarto arco (La nuova marea)', () => {
  it('sei episodi nuovi, ognuno con il suo obiettivo bonus', () => {
    expect(EPISODES.length).toBe(25);
    expect(BONUS_GOALS.length).toBe(EPISODES.length);
    expect(EPISODES[24].win[EPISODES[24].win.length - 1].text).toContain('LA NUOVA MAREA');
  });

  it('Tito gioca in tutto l\'arco, Scirocco passa dal Real Aurum al Portobello', () => {
    const has = (ep: number, id: string) => heroTeam(ep).players.some((p) => p.id === id);
    for (let ep = 19; ep <= 24; ep++) {
      expect(has(ep, 'tito'), `ep ${ep}`).toBe(true);
      expect(heroTeam(ep).players.length).toBe(7);
    }
    expect(rivalTeam(23).players.some((p) => p.id === 'scirocco')).toBe(true);
    expect(has(23, 'scirocco')).toBe(false);
    expect(has(24, 'scirocco')).toBe(true);
    expect(has(24, 'sandro')).toBe(false);
  });

  it('tutti quelli che parlano hanno un ritratto, e le tecniche citate esistono', () => {
    for (let ep = 19; ep < EPISODES.length; ep++) {
      const e = EPISODES[ep];
      const lines = [...e.intro, ...e.win, ...e.lose, ...e.script.flatMap((s) => s.lines)];
      for (const l of lines) if (l.who !== 'narr' && l.who !== 'title') expect(CAST[l.who], `ep ${ep} ${l.who}`).toBeTruthy();
      const techs = new Set(rivalTeam(ep).players.flatMap((p) => p.techs));
      for (const ev of e.script) if (ev.when === 'rivalTech') expect(techs.has(String(ev.arg)), `ep ${ep} ${ev.arg}`).toBe(true);
    }
  });

  it('le tecniche nuove stanno nel libro (due pagine piene) e si imparano', () => {
    for (const id of ['risacca', 'raffica', 'faro', 'marea', 'scirocco']) {
      expect(MY_TECHS).toContain(id);
      expect(TECH_OWNER[id]).toBeTruthy();
      expect(TECHS[id].unlock).toBeTruthy();
    }
    expect(MY_TECHS.length).toBe(24);
    expect(TECHS.marea.partner).toBe('tito');
    const taught = EPISODES.flatMap((e) => [...(e.teaches ?? []), ...e.script.map((s) => s.unlock).filter(Boolean)]);
    for (const id of ['risacca', 'faro', 'marea', 'scirocco']) expect(taught).toContain(id);
  });

  it('al Vulcano si parte sotto di due gol', () => {
    const e = EPISODES[21];
    expect(e.startScore).toEqual([0, 2]);
    expect(e.objective.kind).toBe('nonperdere');
    const m = new EpicMatch(heroTeam(21), rivalTeam(21), { minutes: e.minutes, assist: 4, known: [], startScore: e.startScore, seed: 1 });
    expect(m.score).toEqual([0, 2]);
    // il bonus si può davvero fare partendo sotto
    expect(bonusMet(bonusOf(21), { duelsWon: 0, score: [3, 2], specialGoals: 0 })).toBe(true);
  });

  it('i rivali battuti diventano carte', () => {
    for (let ep = 19; ep <= 24; ep++) for (const id of RECRUITS[ep]) expect(cardById(id), id).toBeTruthy();
    expect(cardById('tito')?.rarity).toBe('leggenda');
    expect(cardById('scirocco')?.rarity).toBe('leggenda');
  });

  it('imprevisti nuovi solo nel quarto arco, e niente Kane o giornalisti della Nazionale', () => {
    const late = PRE_EVENTS.filter((e) => (e.from ?? 0) >= 19).map((e) => e.id);
    expect(late.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 60; i++) {
      const r = () => (i / 60 + 0.001) % 1;
      const early = pickEvent(16, r);
      if (early) expect(late).not.toContain(early.id);
      const id = pickEvent(22, r)?.id;
      expect(id).not.toBe('quaderno');
      expect(id).not.toBe('stampa');
      expect(pickEvent(24, r)?.id).not.toBe('busta');
    }
  });

  it('due trofei nuovi per il terzo e il quarto arco', () => {
    expect(TROPHIES.some((t) => t.id === 'leggenda:19')).toBe(true);
    expect(TROPHIES.some((t) => t.id === 'leggenda:25')).toBe(true);
  });
});
