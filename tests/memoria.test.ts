import { describe, expect, it } from 'vitest';
import { PITCHES } from '../src/data/pitches';
import { TEAMS } from '../src/data/teams';
import { Cronaca } from '../src/modes/cronaca';
import { CAPITA, corsiaDi, GIOCATE, Memoria, type Giocata } from '../src/sim/memoria';
import { MatchSim } from '../src/sim/match';
import type { MatchConfig } from '../src/sim/types';

const cfg = (o: Partial<MatchConfig> = {}): MatchConfig => ({
  home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 150, powerUps: false, goldenGoal: false, humanTeam: 0, impara: true, realRules: true, ...o,
});

/** Un giocatore che punta la porta e tira: sempre uguale, oppure cambiando corsia e angolo. */
function gioca(impara: boolean, vario: boolean, seed: number): { gol: number; capite: Giocata[] } {
  const sim = new MatchSim(cfg({ impara, seed, durationSec: 180 }));
  const capite: Giocata[] = [];
  let hold = 0;
  for (let i = 0; i < 60 * 500 && sim.phase !== 'end'; i++) {
    const h = sim.human!;
    const b = sim.ball;
    const n = sim.stats.shots[0];
    let a = Math.atan2(b.y - h.y, b.x - h.x);
    let shoot = false;
    if (b.owner === h) {
      const lato = vario && n % 2 ? 1 : -1;
      const corsia = vario ? [0.25, 0.5, 0.75][n % 3] : 0.25;
      const d = sim.W - h.x;
      a = Math.atan2((d > 260 ? corsia * sim.H : sim.H / 2 + lato * 45) - h.y, d);
      hold = d < 190 ? hold + 1 / 60 : 0;
      shoot = hold > 0 && hold < 0.45;
    } else hold = 0;
    sim.update(1 / 60, { mx: Math.cos(a), my: Math.sin(a), shoot, pass: false, sprint: true });
    for (const e of sim.events) if (e.type === 'capito') capite.push(e.giocata);
    sim.events.length = 0;
  }
  return { gol: sim.score[0], capite };
}

describe('memoria degli avversari', () => {
  it('dopo tre gol uguali la giocata è capita, dopo uno no', () => {
    const m = new Memoria('normale');
    m.vedi('alto', 1);
    expect(m.livello('alto')).toBe(0);
    m.vedi('alto', 1);
    m.vedi('alto', 1);
    expect(m.livello('alto')).toBeGreaterThan(CAPITA);
    expect(m.novita()).toEqual(['alto']);
    // non lo ripete a ogni gol
    m.vedi('alto', 1);
    expect(m.novita()).toEqual([]);
  });

  it('cambiare angolo fa dimenticare quello vecchio', () => {
    const m = new Memoria('normale');
    for (let i = 0; i < 3; i++) m.vedi('alto', 1);
    m.vedi('basso', 1);
    m.vedi('basso', 1);
    expect(m.livello('alto')).toBe(0);
  });

  it('chi alterna non viene letto', () => {
    const m = new Memoria('difficile');
    for (let i = 0; i < 12; i++) m.vedi(i % 2 ? 'alto' : 'basso', 1);
    expect(m.livello('alto')).toBeLessThan(0.35);
    expect(m.livello('basso')).toBeLessThan(0.35);
  });

  it('su facile reagisce meno che su difficile, e il gioco di squadra non si legge', () => {
    const f = new Memoria('facile');
    const d = new Memoria('difficile');
    for (let i = 0; i < 4; i++) {
      f.vedi('solo', 1);
      d.vedi('solo', 1);
    }
    expect(f.livello('solo')).toBeLessThan(d.livello('solo'));
    for (let i = 0; i < 6; i++) d.vedi('manovra', 1);
    expect(d.livello('manovra')).toBe(0);
    expect(d.livello('solo')).toBe(0);
  });

  it('ricorda qualcosa per la partita dopo, senza partire già al massimo', () => {
    const m = new Memoria('normale');
    for (let i = 0; i < 5; i++) m.vedi('basso', 1);
    const r = m.daRicordare();
    const dopo = new Memoria('normale', r);
    expect(dopo.livello('basso')).toBeLessThan(m.livello('basso'));
    dopo.vedi('basso', 1);
    expect(dopo.livello('basso')).toBeGreaterThan(0.3);
    // ricordi rovinati nel salvataggio: ignorati
    expect(new Memoria('normale', { boh: 3, alto: NaN } as never).capite()).toEqual([]);
  });

  it('riconosce le tre corsie e ogni giocata ha i suoi testi', () => {
    expect([corsiaDi(10, 400), corsiaDi(200, 400), corsiaDi(390, 400)]).toEqual(['fasciaAlta', 'centro', 'fasciaBassa']);
    for (const g of Object.values(GIOCATE)) {
      expect(g.nome.length + g.consiglio.length).toBeLessThan(75);
      expect(g.cronaca && g.contro).toBeTruthy();
    }
  });

  it('spenta di serie nella simulazione e nelle partite in due', () => {
    expect(new MatchSim(cfg({ impara: undefined })).memoria).toBeNull();
    expect(new MatchSim(cfg({ humanTeam: null })).memoria).toBeNull();
    expect(new MatchSim(cfg({ twoPlayer: true })).memoria).toBeNull();
  });

  it('chi segna sempre uguale segna meno; chi varia no', () => {
    const somma = (impara: boolean, vario: boolean) => {
      let gol = 0;
      for (let s = 1; s <= 12; s++) gol += gioca(impara, vario, s).gol;
      return gol;
    };
    const uguale = somma(true, false) / somma(false, false);
    const vario = somma(true, true) / somma(false, true);
    expect(uguale).toBeLessThan(0.92);
    expect(vario).toBeGreaterThan(uguale);
  }, 60000);

  it('la cronaca racconta la giocata capita', () => {
    const c = new Cronaca();
    const l = c.feed({ type: 'capito', team: 1, giocata: 'alto' }, { teams: ['RON', 'LUP'], name: () => undefined, elapsed: 30, duration: 150, score: [2, 0] });
    expect(l?.key).toBe(true);
    expect(l?.text).toContain('LUP');
    expect(l?.text).not.toContain('{');
  });
});
