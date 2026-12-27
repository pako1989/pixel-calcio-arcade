import { afterEach, describe, expect, it } from 'vitest';
import { MatchSim } from '../src/sim/match';
import { TEAMS, expandTeam, makeExtra, teamById } from '../src/data/teams';
import { PITCHES, bigPitch } from '../src/data/pitches';
import type { MatchLaunch, MatchOutcome } from '../src/modes/modes';
import { newTally, TallyTracker } from '../src/modes/tally';
import { durationFor, setUndici, sized, slotIn, tallyOf, timeScale } from '../src/modes/undici';
import { careerLaunch, newCareer, STORY } from '../src/modes/career';
import { heroTally } from '../src/modes/spogliatoio';
import { conquistaLaunch, newConquista } from '../src/modes/conquista';
import { newWorldTour, WORLD_STAGES, wtLaunch } from '../src/modes/worldTour';
import { CAMPETTI, newStrada, stradaLaunch } from '../src/modes/strada';
import { CAPITOLI, newPortiere, portiereLaunch, votoPortiere } from '../src/modes/portiere';
import { newSurvival, survivalLaunch } from '../src/modes/survival';
import { applyMatch, clubTeamDef, myTeamDef, newManager } from '../src/modes/manager';
import { checkObjective } from '../src/modes/missions';
import { currentCustom, exportTemplateText, importCustom, parseCustomFile, removeCustom } from '../src/data/custom';
import { decodeTeam, encodeTeam, type FileTeam } from '../src/modes/codiceSquadra';
import { exportTeam, importTeamPatch } from '../src/data/custom';
import type { SaveData } from '../src/save/storage';

const ON = { undici: true } as const;
const kits = (_: unknown, a: (typeof TEAMS)[0]) => a;
const cap = { name: 'Zico', number: 10, look: { skin: 1, hair: 1, hairStyle: 1 } } as never;
const NONE = { mx: 0, my: 0, shoot: false, pass: false, sprint: false };

/** Gioca la partita (il giocatore corre in avanti e tira) e restituisce il risultato come lo vede la modalità. */
function play(l: MatchLaunch, seed = 5): MatchOutcome {
  const sim = new MatchSim({ ...l.config, seed, realRules: true, fouls: true, penaltyKicks: true, halftime: false });
  const tr = new TallyTracker();
  for (let i = 0; i < 30 * 900 && sim.phase !== 'end'; i++) {
    sim.update(1 / 30, { ...NONE, mx: Math.sin(i / 40), shoot: i % 50 < 8, pass: i % 90 > 85 });
    for (const e of sim.events) tr.feed(e, sim.elapsed);
    sim.events.length = 0;
  }
  expect(sim.phase).toBe('end');
  for (const p of sim.players) expect(Number.isFinite(p.x + p.y)).toBe(true);
  return { launch: l, tally: tr.t, result: { score: [...sim.score], stats: sim.stats, goldenGoal: false, scorers: sim.scorers } };
}

const base = (mode: MatchLaunch['mode'], extra: Partial<MatchLaunch> = {}): MatchLaunch => ({
  mode, ...extra,
  config: { home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 120, powerUps: false, goldenGoal: false, humanTeam: 0 },
});

afterEach(() => removeCustom());

describe('11 contro 11 scelto nelle Opzioni', () => {
  it('spento non cambia niente; acceso allarga squadre, campo e durata; la rivincita segue la scelta', () => {
    const l = base('torneo');
    expect(sized(l, {})).toBe(l);
    const big = sized(l, ON);
    expect(big.config.home.players).toHaveLength(11);
    expect(big.config.away.players).toHaveLength(11);
    expect(big.config.pitch.width).toBe(1400);
    expect(big.config.formation).toBe('4-4-2');
    expect(big.config.durationSec).toBe(120); // la durata del torneo la scegli tu
    expect(sized(base('missioni'), ON).config.durationSec).toBe(180);
    expect(durationFor(60, true)).toBe(60);
    // rivincita dopo aver cambiato scelta, e due volte di fila
    expect(sized(big, {})).toBe(l);
    expect(sized(big, ON).config).toEqual(big.config);
    // dove si sceglie nella schermata, decide quella
    for (const m of ['quick', 'duo', 'coppa', 'mondiale'] as const) expect(sized(base(m), ON).config.home.players).toHaveLength(5);
  });

  it('la scelta aggiorna anche Partita veloce e coppe in corso', () => {
    const d = { settings: {}, cupPrefs: { coppa: { big: false } }, cups: { coppa: { big: false, formation: '1-1-2' } } } as unknown as SaveData;
    setUndici(d, true);
    expect([d.settings.undici, d.settings.bigFormat, d.cupPrefs!.coppa!.big, d.cups!.coppa!.big, d.cups!.coppa!.formation]).toEqual([true, true, true, true, '4-4-2']);
    setUndici(d, false);
    expect([d.settings.undici, d.settings.bigFormat, d.cups!.coppa!.big, d.cups!.coppa!.formation]).toEqual([false, false, false, '1-2-1']);
  });

  it('ogni campo resta sé stesso: ostacoli in proporzione e dentro le linee', () => {
    for (const p of Object.values(PITCHES)) {
      const b = bigPitch(p);
      expect(bigPitch(b)).toBe(b);
      for (const k of ['obstacles', 'blocks', 'bumpers', 'mud', 'geysers'] as const) expect(b[k]?.length, p.id).toBe(p[k]?.length);
      for (const q of [...(b.obstacles ?? []), ...(b.bumpers ?? []), ...(b.mud ?? []), ...(b.geysers ?? [])]) {
        expect(q.x > 40 && q.x < b.width - 40 && q.y > 40 && q.y < b.height - 40, p.id).toBe(true);
      }
      (b.blocks ?? []).forEach((q, i) => {
        const o = p.blocks![i];
        expect(q.x >= 0 && q.y >= 0 && q.x + q.w <= b.width && q.y + q.h <= b.height, p.id).toBe(true);
        // attaccato alla sponda prima, attaccato anche dopo
        if (o.y <= 6) expect(q.y).toBe(o.y);
        if (p.height - o.y - o.h <= 6) expect(b.height - q.y - q.h).toBe(p.height - o.y - o.h);
      });
    }
  });
});

describe('ogni modalità si gioca a 11 fino al fischio', () => {
  it('Diventa un mito: comandi il tuo campione e i suoi numeri sono i suoi', () => {
    const c = newCareer({ name: 'Zico', number: 10, look: { skin: 1, hair: 1, hairStyle: 1 } } as never, 'normale');
    const l = sized(careerLaunch(c, kits), ON);
    const i = l.config.lockHuman!;
    expect(l.config.home.players[i].name).toBe('Zico');
    expect(l.config.home.players[i].number).toBe(careerLaunch(c, kits).config.home.players[4].number);
    expect(l.spotlight).toBe(i);
    expect(new Set(l.config.home.players.map((p) => p.name)).size).toBe(11);
    expect(new Set(l.config.home.players.map((p) => p.number)).size).toBe(11);
    const sim = new MatchSim(l.config);
    expect(sim.human!.def.name).toBe('Zico');
    const out = play(l);
    expect(heroTally(out)).toBe(out.tally.players[0][i]);
    expect(STORY.length).toBeGreaterThan(0);
  });

  it('Quartiere vs Città, World Tour, Strada e Portiere: tutti i campi', () => {
    const all: MatchLaunch[] = [conquistaLaunch(newConquista(cap, 0, 'normale'), kits)];
    const wt = newWorldTour('Miei', cap, 0, 'normale');
    WORLD_STAGES.forEach((_, step) => all.push(wtLaunch({ ...wt, step }, kits)));
    const st = newStrada('Miei', cap, 0, 'normale');
    CAMPETTI.forEach((_, i) => all.push(stradaLaunch(st, i, kits)));
    for (const [i, l0] of all.entries()) {
      const l = sized(l0, ON);
      expect(l.config.pitch.id).toBe(l0.config.pitch.id);
      expect(l.config.mods).toEqual(l0.config.mods);
      play(l, i + 1);
    }
    const p = newPortiere(cap, 'Miei', 0, 'normale');
    for (const i of [0, CAPITOLI.length - 1]) {
      const l = sized(portiereLaunch(p, i, kits), ON);
      expect(new MatchSim(l.config).daPortiere).toBe(true);
      const out = play(l);
      expect(votoPortiere(out)).toBeGreaterThanOrEqual(4);
      expect(tallyOf(out, 0, 0)).toBe(out.tally.players[0][0]);
    }
  });

  it('Sopravvivenza: anche i sei in più degli avversari crescono coi round', () => {
    const s = newSurvival('rondini', 'normale', 7);
    const l = sized(survivalLaunch(s, kits), ON);
    expect(l.config.away.players).toHaveLength(11);
    play(l);
  });

  it('Manager: a 11 entrano le riserve, che segnano, si stancano e fanno presenza', () => {
    const st = newManager('Mio', 0, 'normale', 7);
    const me = expandTeam(myTeamDef(st));
    const bench = st.squad.filter((p) => !st.lineup.includes(p.id) && p.role !== 'GK');
    const inCampo = bench.filter((p) => me.players.some((q) => q.name === p.name));
    expect(inCampo.length).toBeGreaterThan(0);
    expect(me.players).toHaveLength(11);
    expect(expandTeam(clubTeamDef(st, st.clubs[0])).players).toHaveLength(11);
    const r = inCampo[0];
    const apps = r.apps;
    applyMatch(st, 1, 0, [r.name], undefined, me.players.map((p) => p.name));
    expect(r.apps).toBe(apps + 1);
    expect(r.goals).toBe(1);
  });

  it('missione a tempo: il limite si allunga come la partita', () => {
    const l = sized(base('missioni'), ON);
    expect(timeScale(l)).toBe(1.5);
    const t = newTally();
    t.firstGoalAt = [55, -1];
    const out = { launch: l, tally: t, result: { score: [1, 0], stats: {}, goldenGoal: false, scorers: [] } } as unknown as MatchOutcome;
    expect(checkObjective({ kind: 'scoreWithin', sec: 40 }, out)).toBe(true);
    expect(checkObjective({ kind: 'scoreWithin', sec: 40 }, { ...out, launch: l.from5! })).toBe(false);
  });
});

describe('rose da 11', () => {
  it('tre attaccanti titolari: nessuno resta fuori e il portiere resta in porta', () => {
    const t = { ...TEAMS[0], players: TEAMS[0].players.map((p, i) => (i > 1 ? { ...p, role: 'FWD' as const } : p)) };
    const big = expandTeam(t);
    for (let i = 0; i < 5; i++) expect(big.players[slotIn(big, i)].name).toBe(t.players[i].name);
    expect(big.players[0].role).toBe('GK');
    expect(big.players).toHaveLength(11);
  });

  it('chi ha il nome di un compagno viene distinto (i gol si contano per nome)', () => {
    const t = { ...TEAMS[0], extra: makeExtra(TEAMS[0]).map((p) => ({ ...p, name: TEAMS[0].players[4].name })) };
    expect(new Set(expandTeam(t).players.map((p) => p.name)).size).toBe(11);
  });

  it('un file .txt copiato dalla chat di un\'AI si legge lo stesso', () => {
    const j = JSON.stringify({ versione: 2, aggiungi: true, squadre: [{ id: 'lupi', giocatori11: [{ nome: 'Uno' }] }] });
    for (const t of ['```json\n' + j + '\n```', 'Ecco il file:\n\n' + j + '\n\nFammi sapere!']) expect(parseCustomFile(t).summary).toEqual({ teams: 1, players: 1, leggenda: 0 });
  });

  it('il file base ("aggiungi") mette i sei nuovi e tiene le modifiche già fatte', () => {
    const f = JSON.parse(exportTemplateText());
    f.squadre[0].nome = 'Napoli Pixel';
    f.squadre[0].giocatori[4].nome = 'Pibe';
    f.nazionali[0].nome = 'Azzurri';
    expect(importCustom(JSON.stringify(f)).ok).toBe(true);
    const six = ['Uno', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei'].map((nome, i) => ({ nome, numero: 20 + i, ruolo: ['DIF', 'DIF', 'DIF', 'CEN', 'CEN', 'ATT'][i], velocita: 90 }));
    const res = importCustom(JSON.stringify({ formato: 'pixel-calcio-personalizza', versione: 2, aggiungi: true, squadre: [{ id: f.squadre[0].id, giocatori11: six }] }));
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    const t = teamById(f.squadre[0].id);
    expect(t.name).toBe('Napoli Pixel');
    expect(t.players).toHaveLength(5);
    expect(t.players[4].name).toBe('Pibe');
    const names = expandTeam(t).players.map((p) => p.name);
    for (const n of ['Pibe', ...six.map((p) => p.nome)]) expect(names).toContain(n);
    expect(expandTeam(t).players.find((p) => p.name === 'Sei')!.number).toBe(25);
    expect(currentCustom()!.diff.teams[JSON.parse(exportTemplateText()).nazionali[0].id].name).toBe('Azzurri');
    // il modello esportato contiene tutto e si rilegge uguale
    const again = parseCustomFile(exportTemplateText());
    expect(again.summary).toEqual(currentCustom()!.summary);
    // il codice squadra porta anche i sei
    const back = decodeTeam(encodeTeam(exportTeam(t.id) as FileTeam)).team!;
    expect(back.giocatori11!.map((p) => p.nome)).toEqual(six.map((p) => p.nome));
    expect(importTeamPatch({ ...back, id: TEAMS[3].id }, 'x').ok).toBe(true);
    expect(expandTeam(TEAMS[3]).players.map((p) => p.name)).toContain('Sei');
  });
});
