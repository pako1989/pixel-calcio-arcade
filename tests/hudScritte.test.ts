import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { CENTER_MSGS, SCOREBOARD_BOTTOM, carrierInfo, hudTop, msgSlot, shortName } from '../src/ui/hudLayout';
import { MatchSim } from '../src/sim/match';
import { TEAMS, expandTeam, teamById } from '../src/data/teams';
import { PITCHES } from '../src/data/pitches';
import { exportTemplateText, importCustom, removeCustom } from '../src/data/custom';

const H = 360;

const mkSim = (eleven = false) => {
  const home = eleven ? expandTeam(teamById('rondini')) : teamById('rondini');
  const away = eleven ? expandTeam(TEAMS[1]) : TEAMS[1];
  return new MatchSim({ home, away, pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 60, powerUps: true, goldenGoal: false, seed: 5, humanTeam: 0 });
};

afterEach(() => removeCustom());

describe('scritte in partita fuori dal centro', () => {
  it('super tiri, supermosse e giocate vanno in alto, solo GOL/FINE al centro', () => {
    for (const t of ['SUPER TIRO!', 'SUPERMOSSA PRONTA!', 'COMBO!', 'SPETTACOLO!', 'TUNNEL!', 'PARATA!', 'FALLO!']) {
      expect(msgSlot({ text: t })).toBe('top');
      // anche se qualcuno li segna come grandi, non coprono il campo
      expect(msgSlot({ text: t, big: true })).toBe('top');
    }
    for (const t of CENTER_MSGS) expect(msgSlot({ text: t, big: true })).toBe('center');
    expect(msgSlot({ text: 'GOL!' })).toBe('top');
  });

  it('nella partita i messaggi grandi sono solo quelli a gioco fermo', () => {
    const src = readFileSync(new URL('../src/scenes/MatchScene.ts', import.meta.url), 'utf8');
    const bigs = [...src.matchAll(/text: '([^']+)'[^}\n]*big: true/g)].map((m) => m[1]);
    // il GOL! è scritto su più righe
    expect(src).toMatch(/text: 'GOL!',\s*\n[^}]*big: true/);
    expect(bigs.length).toBeGreaterThan(0);
    for (const b of bigs) expect(CENTER_MSGS as readonly string[]).toContain(b);
  });

  it('nome, scritte e taglio stanno sotto il tabellone e lontani dal centro del campo', () => {
    for (const golden of [false, true]) {
      const t = hudTop(golden);
      expect(t.nameY - 7).toBeGreaterThanOrEqual(SCOREBOARD_BOTTOM);
      expect(t.toastY).toBeGreaterThan(t.nameY + 12);
      // il taglio della supermossa (e una scritta sotto di lui) restano nel terzo alto dello schermo
      expect(t.cutinY + t.cutinH / 2).toBeLessThan(H / 3);
      expect(t.toastY + t.cutinH + 4 + 14).toBeLessThan(H * 0.38);
    }
    expect(hudTop(true).nameY).toBeGreaterThan(hudTop(false).nameY);
  });
});

describe('nome del giocatore sempre leggibile', () => {
  it('mostra chi ha la palla, altrimenti il giocatore che controlli', () => {
    const sim = mkSim();
    const h = sim.human!;
    sim.ball.owner = null;
    let info = carrierInfo(sim)!;
    expect(info.mine).toBe(true);
    expect(info.owns).toBe(false);
    expect(info.label).toBe(`${h.def.number} ${h.def.name.toUpperCase()}`);
    const cpu = sim.teams[1][2];
    sim.ball.owner = cpu;
    info = carrierInfo(sim)!;
    expect(info.team).toBe(1);
    expect(info.mine).toBe(false);
    expect(info.owns).toBe(true);
    expect(info.label).toContain(cpu.def.name.toUpperCase());
  });

  it('funziona anche a 11 contro 11', () => {
    const sim = mkSim(true);
    expect(sim.teamSize).toBe(11);
    sim.ball.owner = sim.teams[0][7];
    expect(carrierInfo(sim)!.label).toContain(sim.teams[0][7].def.name.toUpperCase());
  });

  it('senza giocatore umano e senza palla non mostra niente', () => {
    const sim = new MatchSim({ home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 60, powerUps: true, goldenGoal: false, seed: 1, humanTeam: null });
    sim.ball.owner = null;
    expect(carrierInfo(sim)).toBeNull();
  });

  it('i nomi lunghi si accorciano', () => {
    expect(shortName('Pippo')).toBe('PIPPO');
    expect(shortName('Bartolomeo Pezzottimontanari')).toHaveLength(16);
    expect(shortName('Bartolomeo Pezzottimontanari').endsWith('.')).toBe(true);
  });

  it('usa i nomi del menu PERSONALIZZA', () => {
    const f = JSON.parse(exportTemplateText());
    const r = f.squadre.find((s: { id: string }) => s.id === 'rondini');
    for (const g of r.giocatori) g.nome = 'Pibe ' + g.numero;
    expect(importCustom(JSON.stringify(f)).ok).toBe(true);
    const sim = mkSim();
    sim.ball.owner = null;
    expect(carrierInfo(sim)!.label).toMatch(/^\d+ PIBE \d+$/);
    // a 11 contro 11 i giocatori personalizzati restano in squadra con il loro nome
    const sim11 = mkSim(true);
    const pibe = sim11.teams[0].find((p) => p.def.name.startsWith('Pibe'))!;
    expect(pibe).toBeTruthy();
    sim11.ball.owner = pibe;
    expect(carrierInfo(sim11)!.label).toBe(`${pibe.def.number} ${pibe.def.name.toUpperCase()}`);
  });
});
