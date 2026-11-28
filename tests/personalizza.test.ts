import { afterEach, describe, expect, it } from 'vitest';
import { activateCustom, exportTemplate, exportTemplateText, importCustom, parseCustomFile, removeCustom, sanitizeDiff, currentCustom } from '../src/data/custom';
import { FAMOUS_IT, TEAMS, expandTeam, teamById } from '../src/data/teams';
import { CAST, heroTeam, rivalTeam } from '../src/modes/leggendaStory';
import { STAR_CARDS, cardById } from '../src/modes/leggendaStelle';
import { ALBUM_PAGES } from '../src/modes/album';
import { clubTeamDef, ensureManager, newManager } from '../src/modes/manager';
import { newTournament } from '../src/modes/tournament';
import { MatchSim } from '../src/sim/match';
import { PITCHES } from '../src/data/pitches';

type Tpl = {
  squadre: { id: string; nome: string; sigla: string; stelle: number; colori: Record<string, string>; disegno: string; giocatori: Record<string, string | number>[] }[];
  squadreManager: { id: string; nome: string; sigla: string }[];
  leggenda: { squadre: { id: string; nome: string; sigla: string }[]; giocatori: Record<string, string | number>[] };
};
const tpl = () => JSON.parse(exportTemplateText()) as Tpl;
const orig = TEAMS.map((t) => JSON.stringify(t));

afterEach(() => removeCustom());

describe('personalizzazione da file', () => {
  it('il modello non modificato non cambia niente', () => {
    const res = parseCustomFile(exportTemplateText());
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.summary).toEqual({ teams: 0, players: 0, leggenda: 0 });
    expect(res.warnings).toEqual([]);
    const t = exportTemplate() as Tpl;
    expect(t.squadre.length).toBe(TEAMS.length);
    expect(t.squadreManager.length).toBeGreaterThan(10);
    expect(t.leggenda.giocatori.find((p) => p.id === 'nico')).toBeTruthy();
  });

  it('cambia nomi, sigla, colori, stelle e statistiche, poi torna agli originali', () => {
    const f = tpl();
    const r = f.squadre.find((s) => s.id === 'rondini')!;
    r.nome = 'Napoli Pixel';
    r.sigla = 'nap';
    r.stelle = 5;
    r.colori.maglia = '#3a9ae0';
    r.disegno = 'righe';
    r.giocatori[4].nome = 'Pibe';
    r.giocatori[4].tiro = 99;
    r.giocatori[4].numero = 10;
    const res = importCustom(JSON.stringify(f), 'mio.json');
    expect(res.errors).toEqual([]);
    expect(res.summary).toEqual({ teams: 1, players: 1, leggenda: 0 });
    const t = teamById('rondini');
    expect(t.name).toBe('Napoli Pixel');
    expect(t.short).toBe('NAP');
    expect(t.stars).toBe(5);
    expect(t.colors.shirt).toBe(0x3a9ae0);
    expect(t.pattern).toBe('stripes');
    expect(t.players[4].name).toBe('Pibe');
    expect(t.players[4].number).toBe(10);
    expect(t.players[4].stats.shot).toBeCloseTo(99 / 80);
    // gli altri giocatori sono intatti
    expect(JSON.stringify(t.players[0])).toBe(JSON.stringify(JSON.parse(orig[0]).players[0]));
    // 11 contro 11 e album seguono
    expect(expandTeam(t).players.some((p) => p.name === 'Pibe')).toBe(true);
    expect(ALBUM_PAGES.find((p) => p.team === 'rondini')!.title).toBe('NAPOLI PIXEL');
    expect(currentCustom()?.fileName).toBe('mio.json');
    // il modello esportato ora contiene le modifiche
    expect(tpl().squadre[0].nome).toBe('Napoli Pixel');

    removeCustom();
    expect(TEAMS.map((x) => JSON.stringify(x))).toEqual(orig);
    expect(ALBUM_PAGES.find((p) => p.team === 'rondini')!.title).toBe('RONDINI FC');
  });

  it('un file con solo pochi campi va bene (gli altri restano)', () => {
    const res = importCustom(JSON.stringify({ versione: 1, squadre: [{ id: 'lupi', giocatori: [null, { nome: 'Totti' }] }] }));
    expect(res.ok).toBe(true);
    expect(teamById('lupi').players[1].name).toBe('Totti');
    expect(teamById('lupi').name).toBe('Lupi Rossi');
  });

  it('file sbagliati: messaggi chiari e il gioco resta com\'era', () => {
    importCustom(JSON.stringify({ squadre: [{ id: 'lupi', nome: 'Lupacchiotti' }] }));
    const bad = [
      ['{ "squadre": [ { "id": "lupi" "nome": "X" } ] }', /JSON valido \(riga 1/],
      ['', /vuoto/],
      ['[1,2]', /iniziare con \{/],
      ['{"formato":"altro","squadre":[]}', /non è un file di personalizzazione/],
      ['{"versione":9,"squadre":[]}', /aggiorna il gioco/],
      ['{"ciao":1}', /niente da cambiare/],
      ['{"squadre":[{"id":"lupi","giocatori":[{"tiro":150}]}]}', /tiro: deve essere da 30 a 99 \(trovato 150\)/],
      ['{"squadre":[{"id":"lupi","giocatori":[{"tiro":"forte"}]}]}', /deve essere un numero/],
      ['{"squadre":[{"id":"lupi","sigla":"LUPISSIMI"}]}', /da 2 a 4 caratteri/],
      ['{"squadre":[{"id":"lupi","colori":{"maglia":"rosso"}}]}', /#RRGGBB/],
      ['{"squadre":[{"id":"lupi","disegno":"pois"}]}', /unita, righe/],
      ['{"squadre":[{"id":"lupi","nome":"' + 'x'.repeat(40) + '"}]}', /da 1 a 28 caratteri/],
      ['{"squadre":{"id":"lupi"}}', /lista/],
      ['{"leggenda":{"giocatori":[{"id":"nico","tiro":30}]}}', /da 1 a 12/],
    ] as const;
    for (const [text, re] of bad) {
      const res = importCustom(text);
      expect(res.ok, text).toBe(false);
      expect(res.errors.join('\n'), text).toMatch(re);
      // resta caricato il file buono di prima
      expect(teamById('lupi').name).toBe('Lupacchiotti');
    }
  });

  it('virgole in più, id sconosciuti, ruoli cambiati: avvisi ma il file si carica', () => {
    const res = importCustom('{"squadre":[{"id":"marziani","nome":"X"},{"id":"lupi","nome":"Lupetti","campoStrano":1,"giocatori":[{"ruolo":"ATT","nome":"Mario",},],},]}');
    expect(res.ok).toBe(true);
    const w = res.warnings.join('\n');
    expect(w).toMatch(/virgole in più/);
    expect(w).toMatch(/marziani.*non esiste/);
    expect(w).toMatch(/campoStrano/);
    expect(w).toMatch(/ruolo non si può cambiare/);
    expect(teamById('lupi').name).toBe('Lupetti');
    expect(teamById('lupi').players[0].role).toBe('GK');
  });

  it('Leggenda: nomi e statistiche dei personaggi, senza fermare la crescita', () => {
    const before3 = heroTeam(3).players.find((p) => p.id === 'nico')!;
    const before8 = heroTeam(8).players.find((p) => p.id === 'nico')!;
    const f = tpl();
    const nico = f.leggenda.giocatori.find((p) => p.id === 'nico')!;
    nico.nome = 'Oliver';
    nico.nomeDialoghi = 'Oliver Hutton';
    nico.tiro = 12;
    f.leggenda.squadre.find((s) => s.id === 'faro')!.nome = 'Faro Blu';
    const res = importCustom(JSON.stringify(f));
    expect(res.errors).toEqual([]);
    expect(res.summary!.leggenda).toBe(2);
    const n3 = heroTeam(3).players.find((p) => p.id === 'nico')!;
    const n8 = heroTeam(8).players.find((p) => p.id === 'nico')!;
    expect(n3.name).toBe('Oliver');
    expect(n3.sht).toBe(12);
    expect(n8.sht).toBe(12);
    // il dribbling non toccato cresce ancora
    expect(n3.drb).toBe(before3.drb);
    expect(n8.drb).toBe(before8.drb);
    expect(n8.drb).toBeGreaterThan(n3.drb);
    expect(CAST.nico.name).toBe('Oliver Hutton');
    expect(rivalTeam(1).name).toBe('Faro Blu');
    expect(cardById('nico')!.base.name).toBe('Oliver');
    removeCustom();
    expect(CAST.nico.name).toBe('Nico Vento');
    expect(cardById('nico')!.base.name).toBe('Nico');
    expect(STAR_CARDS.length).toBeGreaterThan(20);
  });

  it('Manager: nomi dei club anche nella carriera già iniziata, giocatori per posizione', () => {
    const st = newManager('Mio', 0, 'normale', 7);
    const club = st.clubs[0];
    const f = tpl();
    const m = f.squadreManager.find((s) => s.id === club.id)!;
    m.nome = 'Real Cortile';
    const z = f.squadre.find((s) => s.id === 'zebre')!;
    z.giocatori[0].nome = 'Gigi';
    expect(importCustom(JSON.stringify(f)).ok).toBe(true);
    // salvataggio vecchio ricaricato
    const saved = JSON.parse(JSON.stringify(st));
    ensureManager(saved);
    expect(saved.clubs[0].name).toBe('Real Cortile');
    expect(newManager('Mio', 0, 'normale', 7).clubs[0].name).toBe('Real Cortile');
    expect(clubTeamDef(saved, { ...club, id: 'zebre' }).players[0].name).toBe('Gigi');
    expect(FAMOUS_IT.find((s) => s.id === 'zebre')!.name).toBe('Zebre Torinesi');
    removeCustom();
    ensureManager(saved);
    expect(saved.clubs[0].name).toBe(club.name);
  });

  it('partita e torneo funzionano con statistiche estreme', () => {
    const f = tpl();
    for (const s of f.squadre.slice(0, 2)) for (const g of s.giocatori) for (const k of ['velocita', 'tiro', 'passaggio', 'contrasto', 'controllo', 'parate']) g[k] = k === 'tiro' ? 99 : 30;
    expect(importCustom(JSON.stringify(f)).ok).toBe(true);
    const sim = new MatchSim({ home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 60, powerUps: true, goldenGoal: false, seed: 3, humanTeam: null });
    for (let t = 0; t < 200 && sim.phase !== 'end'; t += 1 / 60) {
      sim.update(1 / 60);
      sim.events.length = 0;
    }
    expect(sim.phase).toBe('end');
    expect(Number.isFinite(sim.score[0] + sim.score[1])).toBe(true);
    const tour = newTournament(TEAMS[0].id, 'normale', 5);
    expect(tour.bracket.map((id) => teamById(id).name)).toContain(TEAMS[0].name);
  });

  it('salvataggio rovinato: ignorato senza errori', () => {
    expect(sanitizeDiff(null)).toBeNull();
    expect(sanitizeDiff('ciao')).toBeNull();
    const d = sanitizeDiff({ teams: { lupi: { name: 5, stars: 99, players: ['x', { stats: { shot: 'tanto' } }] }, nessuno: { name: 'X' } }, lgPlayers: { nico: { stats: { sht: 999 } } } })!;
    expect(d.teams.nessuno).toBeUndefined();
    expect(d.teams.lupi.name).toBeUndefined();
    expect(d.teams.lupi.stars).toBeUndefined();
    expect(() => activateCustom(d)).not.toThrow();
    expect(teamById('lupi').name).toBe('Lupi Rossi');
  });
});
