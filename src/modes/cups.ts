import { TEAMS, teamById } from '../data/teams';
import { NATIONS, isNation, nationSeed, nationTeam } from '../data/nations';
import { BIG_PITCHES, PITCH_ORDER } from '../data/pitches';
import { randomConditions } from '../data/weather';
import { Rng } from '../sim/math';
import type { Difficulty, FormationId, PitchId, TeamDef, Weather } from '../sim/types';
import { quickShootout } from './penalties';

/**
 * Coppa dei Campioni (club) e Mondiale (nazionali): gironi all'italiana da 4,
 * passano le prime due, poi eliminazione diretta fino alla finale.
 * Il Mondiale può partire dalle qualificazioni e ha la finale per il 3° posto.
 */

export type CupComp = 'coppa' | 'mondiale';
export type CupPhase = 'qual' | 'gironi' | 'ko' | 'fine';

export interface CupMatch {
  a: string;
  b: string;
  ga: number;
  gb: number;
  /** Rigori [a, b] se finita pari a eliminazione diretta. */
  pens?: [number, number];
}

export interface CupScorer {
  name: string;
  teamId: string;
  goals: number;
}

export interface CupState {
  comp: CupComp;
  teamId: string;
  difficulty: Difficulty;
  seed: number;
  formation: FormationId;
  /** Partite 11 contro 11. */
  big: boolean;
  /** Squadre nella fase finale: 8/16 (coppa), 16/32 (mondiale). */
  size: number;
  phase: CupPhase;
  /** Girone di qualificazione del giocatore (solo Mondiale). */
  qual?: { teams: string[]; results: CupMatch[][] };
  /** Gironi da 4 (A, B, C...). */
  groups: string[][];
  /** Partite dei gironi, una lista per giornata. */
  groupResults: CupMatch[][];
  /** Tabellone a eliminazione: ordine delle squadre e risultati per turno. */
  ko: { bracket: string[]; results: CupMatch[][]; third?: CupMatch };
  /** Paese ospitante (Mondiale). */
  host?: string;
  eliminated: boolean;
  /** Il giocatore ha perso la semifinale e gioca la finale per il 3° posto. */
  inThird?: boolean;
  champion?: string;
  scorers: Record<string, CupScorer>;
  /** Titoli dei giornali, il più recente per primo. */
  news: string[];
}

export const COMP_NAME: Record<CupComp, string> = { coppa: 'COPPA DEI CAMPIONI', mondiale: 'MONDIALE PIXEL' };
export const GROUP_LETTERS = 'ABCDEFGH';

/** Calendario di un girone da 4: per giornata, le due coppie (indici nel girone). */
const SCHED: [number, number][][] = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[3, 0], [1, 2]],
];

/** Squadra in campo: nazionale o club. */
export function cupTeam(id: string): TeamDef {
  return isNation(id) ? nationTeam(id) : teamById(id);
}

function strength(id: string): number {
  return isNation(id) ? nationSeed(id).stars : teamById(id).stars;
}

export function teamName(id: string): string {
  return isNation(id) ? nationSeed(id).name : teamById(id).name;
}

export function teamShort(id: string): string {
  return isNation(id) ? nationSeed(id).short : teamById(id).short;
}

export function winnerOf(m: CupMatch): string {
  if (m.pens) return m.pens[0] > m.pens[1] ? m.a : m.b;
  return m.ga >= m.gb ? m.a : m.b;
}

export function loserOf(m: CupMatch): string {
  return winnerOf(m) === m.a ? m.b : m.a;
}

function shuffle<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function poisson(rng: Rng, lambda: number): number {
  const L = Math.exp(-lambda);
  let n = 0;
  let p = 1;
  do {
    n++;
    p *= rng.next();
  } while (p > L && n < 12);
  return n - 1;
}

/** Partita della CPU simulata in un istante. `knockout`: in parità si va ai rigori. */
export function simMatch(a: string, b: string, rng: Rng, knockout: boolean, host?: string): CupMatch {
  const sa = strength(a) + (a === host ? 0.6 : 0);
  const sb = strength(b) + (b === host ? 0.6 : 0);
  const ga = poisson(rng, Math.max(0.5, 1.6 + (sa - sb) * 0.4));
  const gb = poisson(rng, Math.max(0.5, 1.6 + (sb - sa) * 0.4));
  const m: CupMatch = { a, b, ga, gb };
  if (knockout && ga === gb) m.pens = quickShootout(cupTeam(a), cupTeam(b), rng);
  return m;
}

// ------------------------------------------------------------ creazione

export interface CupOptions {
  comp: CupComp;
  teamId: string;
  difficulty: Difficulty;
  size: number;
  formation: FormationId;
  big: boolean;
  /** Mondiale: si parte dalle qualificazioni. */
  qualifiers?: boolean;
  seed?: number;
}

/** Sorteggio a fasce: le più forti in fasce diverse, il paese ospitante testa di serie del girone A. */
function drawGroups(field: string[], rng: Rng, host?: string): string[][] {
  const n = field.length / 4;
  const sorted = shuffle([...field], rng).sort((x, y) => (y === host ? 1 : 0) - (x === host ? 1 : 0) || strength(y) - strength(x));
  const groups: string[][] = Array.from({ length: n }, () => []);
  for (let pot = 0; pot < 4; pot++) {
    const slice = sorted.slice(pot * n, pot * n + n);
    const rest = slice.filter((x) => x !== host);
    shuffle(rest, rng);
    const order = slice.includes(host!) ? [host!, ...rest] : rest;
    order.forEach((id, g) => groups[g].push(id));
  }
  return groups;
}

/** Squadre più forti con un po' di sorpresa (le "favorite" non sono sempre le stesse). */
function pickField(pool: string[], count: number, rng: Rng): string[] {
  return pool
    .map((id) => ({ id, w: strength(id) + rng.next() * 2.2 }))
    .sort((a, b) => b.w - a.w)
    .slice(0, count)
    .map((x) => x.id);
}

export function newCup(o: CupOptions): CupState {
  const seed = o.seed ?? Date.now();
  const rng = new Rng(seed);
  const st: CupState = {
    comp: o.comp,
    teamId: o.teamId,
    difficulty: o.difficulty,
    seed,
    formation: o.formation,
    big: o.big,
    size: o.size,
    phase: 'gironi',
    groups: [],
    groupResults: [],
    ko: { bracket: [], results: [] },
    eliminated: false,
    scorers: {},
    news: [],
  };
  if (o.comp === 'mondiale' && o.qualifiers) {
    const mine = nationSeed(o.teamId);
    const same = shuffle(NATIONS.filter((n) => n.confed === mine.confed && n.id !== o.teamId).map((n) => n.id), rng);
    const other = shuffle(NATIONS.filter((n) => n.confed !== mine.confed).map((n) => n.id), rng);
    // avversarie della stessa zona: una big e due alla portata (come nei veri gironi)
    const big = same.filter((id) => strength(id) >= 4).slice(0, 1);
    const small = same.filter((id) => strength(id) <= 3);
    const opp = [...big, ...small, ...same, ...other].filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    st.phase = 'qual';
    st.qual = { teams: shuffle([o.teamId, ...opp], rng), results: [] };
    st.news.unshift(`Qualificazioni ${mine.confed === 'EUROPA' ? 'europee' : 'di zona'}: solo le prime due volano al Mondiale.`);
  } else {
    startFinals(st, rng, [o.teamId]);
  }
  return st;
}

/** Sorteggio della fase finale: `sure` sono già dentro (il giocatore, chi passa le qualificazioni). */
function startFinals(st: CupState, rng: Rng, sure: string[], exclude: string[] = []) {
  let field: string[];
  if (st.comp === 'mondiale') {
    const pool = NATIONS.map((n) => n.id).filter((id) => !sure.includes(id) && !exclude.includes(id));
    field = [...sure, ...pickField(pool, st.size - sure.length, rng)];
    const hosts = field.filter((id) => strength(id) >= 3 && id !== st.teamId);
    st.host = rng.pick(hosts.length ? hosts : field);
    st.news.unshift(`Sorteggio fatto! Si gioca in casa di ${teamName(st.host)}: il paese è in festa.`);
  } else {
    const pool = TEAMS.map((t) => t.id).filter((id) => !sure.includes(id));
    field = [...sure, ...pickField(pool, st.size - sure.length, rng)];
    st.news.unshift('Urna calda: i grandi club d\'Europa scoprono le avversarie dei gironi.');
  }
  st.groups = drawGroups(field, rng, st.host);
  st.phase = 'gironi';
}

// ------------------------------------------------------------ classifiche

export interface StandRow {
  id: string;
  g: number;
  v: number;
  n: number;
  p: number;
  gf: number;
  gs: number;
  pt: number;
}

/** Classifica di un girone a partire dalle partite giocate (punti, differenza reti, gol fatti). */
export function standings(teams: string[], days: CupMatch[][]): StandRow[] {
  const rows = new Map(teams.map((id) => [id, { id, g: 0, v: 0, n: 0, p: 0, gf: 0, gs: 0, pt: 0 }]));
  for (const day of days)
    for (const m of day) {
      const ra = rows.get(m.a);
      const rb = rows.get(m.b);
      if (!ra || !rb) continue;
      ra.g++;
      rb.g++;
      ra.gf += m.ga;
      ra.gs += m.gb;
      rb.gf += m.gb;
      rb.gs += m.ga;
      if (m.ga > m.gb) (ra.v++, rb.p++, (ra.pt += 3));
      else if (m.ga < m.gb) (rb.v++, ra.p++, (rb.pt += 3));
      else (ra.n++, rb.n++, ra.pt++, rb.pt++);
    }
  return [...rows.values()].sort((x, y) => y.pt - x.pt || y.gf - y.gs - (x.gf - x.gs) || y.gf - x.gf || teams.indexOf(x.id) - teams.indexOf(y.id));
}

export function groupTable(st: CupState, g: number): StandRow[] {
  return standings(st.groups[g], st.groupResults);
}

export function userGroup(st: CupState): number {
  return st.groups.findIndex((g) => g.includes(st.teamId));
}

/** Turni a eliminazione diretta: 16 squadre = 4 turni (ottavi, quarti, semi, finale). */
export function koRounds(st: CupState): number {
  return Math.round(Math.log2(st.size / 2));
}

export function koTeams(st: CupState, r: number): string[] {
  if (r === 0) return st.ko.bracket;
  return (st.ko.results[r - 1] ?? []).map(winnerOf);
}

const KO_NAMES: Record<number, string> = { 16: 'OTTAVI DI FINALE', 8: 'QUARTI DI FINALE', 4: 'SEMIFINALI', 2: 'FINALE' };

export function koRoundName(st: CupState, r: number): string {
  return KO_NAMES[st.size / 2 / 2 ** r] ?? 'FINALE';
}

/** Nome della fase in corso (per titoli e resoconti). */
export function phaseLabel(st: CupState): string {
  if (st.phase === 'qual') return `QUALIFICAZIONI · ${Math.min(3, st.qual!.results.length + 1)}ª GIORNATA`;
  if (st.phase === 'gironi') return `GIRONI · ${Math.min(3, st.groupResults.length + 1)}ª GIORNATA`;
  if (st.phase === 'ko') return st.inThird ? 'FINALE 3° POSTO' : koRoundName(st, st.ko.results.length);
  return 'FINE';
}

// ------------------------------------------------------------ partita del giocatore

export interface UserFixture {
  opp: string;
  /** Il giocatore è la squadra "a" (in casa) nella partita. */
  home: boolean;
  knockout: boolean;
  /** Chiave unica della partita (per non registrarla due volte). */
  key: string;
  label: string;
  isFinal: boolean;
}

export function userFixture(st: CupState): UserFixture | null {
  if (st.eliminated || st.phase === 'fine') return null;
  const me = st.teamId;
  const label = phaseLabel(st);
  if (st.phase === 'qual' || st.phase === 'gironi') {
    const teams = st.phase === 'qual' ? st.qual!.teams : st.groups[userGroup(st)];
    const day = st.phase === 'qual' ? st.qual!.results.length : st.groupResults.length;
    if (!teams || day >= 3) return null;
    for (const [i, j] of SCHED[day]) {
      if (teams[i] === me) return { opp: teams[j], home: true, knockout: false, key: `${st.phase}${day}`, label, isFinal: false };
      if (teams[j] === me) return { opp: teams[i], home: false, knockout: false, key: `${st.phase}${day}`, label, isFinal: false };
    }
    return null;
  }
  const r = st.ko.results.length;
  if (st.inThird) {
    if (st.ko.third) return null;
    const semis = st.ko.results[koRounds(st) - 2] ?? [];
    const opp = semis.map(loserOf).find((id) => id !== me);
    return opp ? { opp, home: true, knockout: true, key: 'third', label, isFinal: false } : null;
  }
  const teams = koTeams(st, r);
  const i = teams.indexOf(me);
  if (i < 0) return null;
  return { opp: teams[i ^ 1], home: i % 2 === 0, knockout: true, key: `ko${r}`, label, isFinal: r === koRounds(st) - 1 };
}

// ------------------------------------------------------------ marcatori

function addScorer(st: CupState, teamId: string, name: string) {
  const key = `${teamId}:${name}`;
  if (!st.scorers[key]) st.scorers[key] = { name, teamId, goals: 0 };
  st.scorers[key].goals++;
}

function simScorers(st: CupState, teamId: string, goals: number, rng: Rng) {
  if (goals <= 0) return;
  const pls = cupTeam(teamId).players.filter((p) => p.role !== 'GK');
  const weights = pls.map((p) => (p.role === 'FWD' ? 4 : p.role === 'MID' ? 3 : 1));
  const tot = weights.reduce((a, b) => a + b, 0);
  for (let g = 0; g < goals; g++) {
    let r = rng.next() * tot;
    let pick = pls[pls.length - 1];
    for (let i = 0; i < pls.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pick = pls[i];
        break;
      }
    }
    addScorer(st, teamId, pick.name);
  }
}

export function topScorers(st: CupState, limit = 8): CupScorer[] {
  return Object.values(st.scorers)
    .sort((a, b) => b.goals - a.goals || Number(b.teamId === st.teamId) - Number(a.teamId === st.teamId) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// ------------------------------------------------------------ avanzamento

interface UserResult {
  my: number;
  opp: number;
  pens?: [number, number];
  scorers?: { team: 0 | 1; name: string }[];
}

export type CupStep = 'giornata' | 'qualificato' | 'avanti' | 'finalina' | 'eliminato' | 'campione' | 'terzo' | 'quarto' | 'secondo';

/** Partita del giocatore trasformata in CupMatch (dal punto di vista di a/b) con i marcatori. */
function userMatch(st: CupState, fx: UserFixture, u: UserResult, rng: Rng): CupMatch {
  const me = st.teamId;
  const a = fx.home ? me : fx.opp;
  const b = fx.home ? fx.opp : me;
  const m: CupMatch = { a, b, ga: fx.home ? u.my : u.opp, gb: fx.home ? u.opp : u.my };
  if (fx.knockout && u.my === u.opp) {
    let pens = u.pens && u.pens[0] !== u.pens[1] ? u.pens : ([1, 0] as [number, number]);
    if (!fx.home) pens = [pens[1], pens[0]];
    m.pens = pens;
  }
  const mine = u.scorers?.filter((s) => s.team === 0).map((s) => s.name) ?? [];
  const theirs = u.scorers?.filter((s) => s.team === 1).map((s) => s.name) ?? [];
  if (mine.length) mine.forEach((n) => addScorer(st, me, n));
  else simScorers(st, me, u.my, rng);
  if (theirs.length) theirs.forEach((n) => addScorer(st, fx.opp, n));
  else simScorers(st, fx.opp, u.opp, rng);
  return m;
}

function simAndScore(st: CupState, a: string, b: string, rng: Rng, ko: boolean): CupMatch {
  const m = simMatch(a, b, rng, ko, st.host);
  simScorers(st, a, m.ga, rng);
  simScorers(st, b, m.gb, rng);
  return m;
}

/** Una giornata di girone: la partita del giocatore (se c'è) e tutte le altre simulate. */
function playGroupDay(groups: string[][], day: number, st: CupState, rng: Rng, mine?: CupMatch): CupMatch[] {
  const out: CupMatch[] = [];
  for (const g of groups)
    for (const [i, j] of SCHED[day]) {
      const a = g[i];
      const b = g[j];
      if (mine && (mine.a === a && mine.b === b)) out.push(mine);
      else out.push(simAndScore(st, a, b, rng, false));
    }
  return out;
}

function playKoRound(st: CupState, rng: Rng, mine?: CupMatch) {
  const r = st.ko.results.length;
  const teams = koTeams(st, r);
  const res: CupMatch[] = [];
  for (let i = 0; i < teams.length; i += 2) {
    const a = teams[i];
    const b = teams[i + 1];
    if (mine && mine.a === a && mine.b === b) res.push(mine);
    else res.push(simAndScore(st, a, b, rng, true));
  }
  st.ko.results.push(res);
  if (st.ko.results.length >= koRounds(st)) st.champion = winnerOf(res[0]);
}

function playThird(st: CupState, rng: Rng, mine?: CupMatch) {
  if (st.ko.third || st.comp !== 'mondiale') return;
  const semis = st.ko.results[koRounds(st) - 2];
  if (!semis) return;
  const [a, b] = semis.map(loserOf);
  st.ko.third = mine ?? simAndScore(st, a, b, rng, true);
}

/** Dai gironi al tabellone: 1ª di un girone contro 2ª del vicino, le prime in metà diverse. */
function buildBracket(st: CupState) {
  const n = st.groups.length;
  const tables = st.groups.map((_, g) => groupTable(st, g));
  const top: string[] = [];
  const bottom: string[] = [];
  for (let g = 0; g < n; g += 2) {
    top.push(tables[g][0].id, tables[g + 1][1].id);
    bottom.push(tables[g + 1][0].id, tables[g][1].id);
  }
  st.ko.bracket = [...top, ...bottom];
}

/** Completa da sola la competizione (giocatore eliminato). */
function simulateRest(st: CupState, rng: Rng) {
  while (st.phase === 'gironi' && st.groupResults.length < 3) st.groupResults.push(playGroupDay(st.groups, st.groupResults.length, st, rng));
  if (st.phase === 'gironi') {
    buildBracket(st);
    st.phase = 'ko';
  }
  while (st.ko.results.length < koRounds(st)) {
    if (st.ko.results.length === koRounds(st) - 1) playThird(st, rng);
    playKoRound(st, rng);
  }
  playThird(st, rng);
  st.phase = 'fine';
}

/**
 * Registra la partita del giocatore (gol dal suo punto di vista), simula le altre
 * e fa avanzare la competizione.
 */
export function applyCupResult(st: CupState, my: number, opp: number, pens?: [number, number], scorers?: { team: 0 | 1; name: string }[]): CupStep {
  const fx = userFixture(st);
  if (!fx) return st.champion === st.teamId ? 'campione' : 'eliminato';
  const rng = new Rng(st.seed + fx.key.length * 977 + st.groupResults.length * 131 + st.ko.results.length * 71 + my * 7 + opp * 13);
  const m = userMatch(st, fx, { my, opp, pens, scorers }, rng);
  const me = st.teamId;
  let step: CupStep;

  if (st.phase === 'qual') {
    const q = st.qual!;
    q.results.push(playGroupDay([q.teams], q.results.length, st, rng, m));
    step = 'giornata';
    if (q.results.length >= 3) {
      const table = standings(q.teams, q.results);
      const through = table.slice(0, 2).map((r) => r.id);
      // i marcatori delle qualificazioni non contano per la Scarpa d'oro
      st.scorers = {};
      if (through.includes(me)) {
        startFinals(st, rng, through, q.teams.filter((x) => !through.includes(x)));
        step = 'qualificato';
      } else {
        st.eliminated = true;
        startFinals(st, rng, through, [me]);
        simulateRest(st, rng);
        step = 'eliminato';
      }
    }
  } else if (st.phase === 'gironi') {
    st.groupResults.push(playGroupDay(st.groups, st.groupResults.length, st, rng, m));
    step = 'giornata';
    if (st.groupResults.length >= 3) {
      buildBracket(st);
      st.phase = 'ko';
      if (st.ko.bracket.includes(me)) step = 'qualificato';
      else {
        st.eliminated = true;
        simulateRest(st, rng);
        step = 'eliminato';
      }
    }
  } else if (st.inThird) {
    playThird(st, rng, m);
    playKoRound(st, rng);
    st.phase = 'fine';
    step = winnerOf(m) === me ? 'terzo' : 'quarto';
  } else {
    const last = st.ko.results.length === koRounds(st) - 1;
    if (last) playThird(st, rng);
    playKoRound(st, rng, m);
    const won = winnerOf(m) === me;
    if (last) {
      st.phase = 'fine';
      step = won ? 'campione' : 'secondo';
    } else if (won) step = 'avanti';
    else if (st.comp === 'mondiale' && st.ko.results.length === koRounds(st) - 1) {
      st.inThird = true;
      step = 'finalina';
    } else {
      st.eliminated = true;
      simulateRest(st, rng);
      step = 'eliminato';
    }
  }
  st.news.unshift(headline(st, m, step, rng));
  st.news = st.news.slice(0, 12);
  return step;
}

// ------------------------------------------------------------ giornali e consigli

function headline(st: CupState, m: CupMatch, step: CupStep, rng: Rng): string {
  const me = st.teamId;
  const T = teamName(me);
  const O = teamName(m.a === me ? m.b : m.a);
  const my = m.a === me ? m.ga : m.gb;
  const op = m.a === me ? m.gb : m.ga;
  const score = `${my}-${op}`;
  let lines: string[];
  if (step === 'campione') lines = [`${T} CAMPIONE! ${score} in finale contro ${O}: notte da leggenda.`, `Sul tetto ${st.comp === 'mondiale' ? 'del mondo' : 'd\'Europa'}: ${T} batte ${O} e alza la coppa!`];
  else if (step === 'secondo') lines = [`Finale amara: ${O} vince e ${T} piange. Ma che cammino!`];
  else if (step === 'terzo') lines = [`Bronzo! ${T} batte ${O} nella finale per il 3° posto.`];
  else if (step === 'quarto') lines = [`Quarto posto per ${T}: ${O} si prende il bronzo.`];
  else if (step === 'finalina') lines = [`Sogno finito in semifinale (${score} con ${O}). Resta la sfida per il bronzo.`];
  else if (step === 'eliminato') lines = [`Fuori! ${T} cade contro ${O} (${score}). La coppa va a ${teamName(st.champion ?? m.a)}.`, `Addio ai sogni: ${O} elimina ${T}.`];
  else if (step === 'qualificato') lines = st.phase === 'gironi' ? [`${T} ce l'ha fatta: è al Mondiale! Ora il sorteggio.`] : [`Girone superato! ${T} vola agli ${koRoundName(st, 0).toLowerCase()}.`];
  else if (my - op >= 3) lines = [`${T} dilaga: ${score} a ${O}!`, `Show di ${T}, ${O} travolta ${score}.`];
  else if (my > op) lines = [`${T} batte ${O} ${score} e sorride.`, `Tre punti d'oro per ${T}: ${score} su ${O}.`];
  else if (my === op) lines = [`Pari ${score} tra ${T} e ${O}: tutto aperto.`, `${T} e ${O} si dividono la posta (${score}).`];
  else lines = [`Brutto stop per ${T}: ${O} vince ${op}-${my}.`, `${O} gela ${T} (${op}-${my}). Serve una reazione.`];
  return rng.pick(lines);
}

/**
 * Consiglio prima dell'ultima giornata, come in TV: "ti basta un pareggio".
 * Prova i risultati possibili dell'altra partita del girone.
 */
export function lastDayHint(st: CupState): string | null {
  if (st.phase !== 'qual' && st.phase !== 'gironi') return null;
  const teams = st.phase === 'qual' ? st.qual!.teams : st.groups[userGroup(st)];
  const days = st.phase === 'qual' ? st.qual!.results : st.groupResults;
  if (days.length !== 2) return null;
  const me = st.teamId;
  const pairs = SCHED[2];
  const mineP = pairs.find(([i, j]) => teams[i] === me || teams[j] === me)!;
  const other = pairs.find((p) => p !== mineP)!;
  const others: [number, number][] = [[0, 0], [1, 1], [1, 0], [0, 1], [2, 0], [0, 2], [3, 0], [0, 3]];
  const test = (my: number, op: number) => {
    let ok = 0;
    for (const [x, y] of others) {
      const meHome = teams[mineP[0]] === me;
      const day: CupMatch[] = [
        { a: teams[mineP[0]], b: teams[mineP[1]], ga: meHome ? my : op, gb: meHome ? op : my },
        { a: teams[other[0]], b: teams[other[1]], ga: x, gb: y },
      ];
      const t = standings(teams, [...days, day]);
      if (t.slice(0, 2).some((r) => r.id === me)) ok++;
    }
    return ok === others.length ? 'si' : ok > 0 ? 'forse' : 'no';
  };
  const lose = test(0, 1);
  const draw = test(1, 1);
  const win = test(1, 0);
  if (lose === 'si') return 'Già qualificato! Gioca per il primo posto.';
  if (draw === 'si') return 'Ti basta un pareggio per passare.';
  if (win === 'si') return 'Vinci e sei dentro!';
  if (win === 'forse') return 'Devi vincere e sperare nell\'altro risultato.';
  return 'Serve un miracolo: vinci con tanti gol.';
}

// ------------------------------------------------------------ campo, premi, piazzamento

/** Campo, meteo e orario di una partita (sempre gli stessi per quella partita). */
export function fixtureConditions(st: CupState, key: string, isFinal: boolean): { pitch: PitchId; weather: Weather; night: boolean } {
  let h = st.seed;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const rng = new Rng(h >>> 0);
  const late = key.startsWith('ko') && Number(key.slice(2)) >= koRounds(st) - 2;
  let pitch: PitchId;
  if (isFinal || late || key === 'third') pitch = 'stadio';
  else if (st.comp === 'mondiale' || st.big) {
    // grandi stadi: niente ostacoli o regole strane
    const pool = (st.big ? BIG_PITCHES : ['stadio', 'tetto', 'neve', 'spiaggia', 'montagna', 'molo']) as PitchId[];
    pitch = rng.chance(0.45) ? 'stadio' : rng.pick(pool);
  } else pitch = rng.pick(PITCH_ORDER);
  const c = randomConditions(pitch, () => rng.next());
  return isFinal ? { pitch, weather: c.weather, night: true } : { pitch, ...c };
}

export type Placement = 'campione' | 'secondo' | 'terzo' | 'quarto' | 'semi' | 'quarti' | 'ottavi' | 'gironi' | 'qual';

export const PLACE_LABEL: Record<Placement, string> = {
  campione: 'CAMPIONE',
  secondo: '2° POSTO',
  terzo: '3° POSTO',
  quarto: '4° POSTO',
  semi: 'SEMIFINALE',
  quarti: 'QUARTI',
  ottavi: 'OTTAVI',
  gironi: 'FASE A GIRONI',
  qual: 'QUALIFICAZIONI',
};

/** Fin dove è arrivato il giocatore (a competizione finita). */
export function placement(st: CupState): Placement {
  const me = st.teamId;
  if (st.champion === me) return 'campione';
  if (st.qual && !st.groups.some((g) => g.includes(me))) return 'qual';
  if (!st.ko.bracket.includes(me)) return 'gironi';
  const R = koRounds(st);
  const fin = st.ko.results[R - 1]?.[0];
  if (fin && (fin.a === me || fin.b === me)) return 'secondo';
  if (st.ko.third && (st.ko.third.a === me || st.ko.third.b === me)) return winnerOf(st.ko.third) === me ? 'terzo' : 'quarto';
  let reached = 0;
  for (let r = 0; r < R; r++) if (koTeams(st, r).includes(me)) reached = r;
  const left = st.size / 2 / 2 ** reached;
  return left >= 16 ? 'ottavi' : left >= 8 ? 'quarti' : 'semi';
}

const PRIZE: Record<Placement, number> = { campione: 300, secondo: 150, terzo: 110, quarto: 80, semi: 90, quarti: 55, ottavi: 35, gironi: 20, qual: 10 };

/** Monete a fine competizione (piazzamento, Mondiale vale di più, Scarpa d'oro). */
export function cupPrize(st: CupState): { coins: number; place: Placement; goldenBoot?: CupScorer; bootMine: boolean } {
  const place = placement(st);
  const mult = st.comp === 'mondiale' ? (st.size === 32 ? 1.4 : 1.1) : st.size === 16 ? 1 : 0.7;
  const boot = topScorers(st, 1)[0];
  const bootMine = !!boot && boot.teamId === st.teamId && boot.goals > 0;
  const coins = Math.round(PRIZE[place] * mult) + (bootMine ? 80 : 0);
  return { coins, place, goldenBoot: boot, bootMine };
}

/** Riga dell'albo d'oro salvata a fine competizione. */
export interface CupHonour {
  comp: CupComp;
  champion: string;
  team: string;
  place: Placement;
  size: number;
  date: string;
  boot?: string;
}

export function honourOf(st: CupState): CupHonour {
  const p = cupPrize(st);
  return {
    comp: st.comp,
    champion: st.champion ?? '',
    team: st.teamId,
    place: p.place,
    size: st.size,
    date: new Date().toISOString().slice(0, 10),
    boot: p.goldenBoot ? `${p.goldenBoot.name} (${teamShort(p.goldenBoot.teamId)}) ${p.goldenBoot.goals}` : undefined,
  };
}
