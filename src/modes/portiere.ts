import { makeTeam, teamById } from '../data/teams';
import { PITCHES } from '../data/pitches';
import type { DotiPortiere, NumeriPortiere } from '../sim/portiere';
import { nuoviNumeri } from '../sim/portiere';
import type { Difficulty, PitchId, PlayerDef, PlayerLook, TeamDef, Weather } from '../sim/types';
import { npc, npcTeam, type CastMember } from './career';
import type { MatchLaunch, MatchOutcome } from './modes';
import { voteFor } from './ratings';

/**
 * VITA DA PORTIERE: la partita vista dalla porta. Si guida solo il numero 1, con tuffi, uscite,
 * lanci e ordini alla difesa. Otto capitoli di storia, tre obiettivi (GUANTI) per partita;
 * i guanti si spendono in quattro specialità. Tra una partita e l'altra resta l'imbattibilità:
 * i minuti di fila senza prendere gol.
 */

// ---------------------------------------------------------------- obiettivi

export type PortiereGoal =
  | 'win'
  | 'nonperdere'
  | 'clean'
  | 'max1'
  | 'max2'
  | 'max3'
  | 'parate2'
  | 'parate3'
  | 'parate4'
  | 'parate5'
  | 'tuffi2'
  | 'tuffi3'
  | 'uscite1'
  | 'uscite2'
  | 'lanci1'
  | 'lanci2';

export const PORTIERE_GOAL_TEXT: Record<PortiereGoal, string> = {
  win: 'Vinci la partita',
  nonperdere: 'Non perdere',
  clean: 'Porta inviolata',
  max1: 'Prendi al massimo 1 gol',
  max2: 'Prendi al massimo 2 gol',
  max3: 'Prendi al massimo 3 gol',
  parate2: 'Fai 2 parate',
  parate3: 'Fai 3 parate',
  parate4: 'Fai 4 parate',
  parate5: 'Fai 5 parate',
  tuffi2: '2 parate in tuffo',
  tuffi3: '3 parate in tuffo',
  uscite1: 'Un\'uscita riuscita',
  uscite2: '2 uscite riuscite',
  lanci1: 'Un lancio a un compagno',
  lanci2: '2 lanci a un compagno',
};

export function checkPortiereGoal(g: PortiereGoal, out: MatchOutcome): boolean {
  const [a, b] = out.result.score;
  const pen = out.result.penalties;
  const n = out.portiere ?? nuoviNumeri();
  switch (g) {
    case 'win':
      return a > b || (a === b && !!pen && pen[0] > pen[1]);
    case 'nonperdere':
      return a > b || (a === b && (!pen || pen[0] > pen[1]));
    case 'clean':
      return b === 0;
    case 'max1':
      return b <= 1;
    case 'max2':
      return b <= 2;
    case 'max3':
      return b <= 3;
    case 'parate2':
      return n.parate >= 2;
    case 'parate3':
      return n.parate >= 3;
    case 'parate4':
      return n.parate >= 4;
    case 'parate5':
      return n.parate >= 5;
    case 'tuffi2':
      return n.tuffi >= 2;
    case 'tuffi3':
      return n.tuffi >= 3;
    case 'uscite1':
      return n.uscite >= 1;
    case 'uscite2':
      return n.uscite >= 2;
    case 'lanci1':
      return n.lanciOk >= 1;
    case 'lanci2':
      return n.lanciOk >= 2;
  }
}

// ---------------------------------------------------------------- specialità

export type Dote = 'riflessi' | 'tuffo' | 'uscite' | 'rinvio';

export const DOTI: { id: Dote; name: string; desc: string }[] = [
  { id: 'riflessi', name: 'RIFLESSI', desc: 'Trattieni o respingi più tiri' },
  { id: 'tuffo', name: 'TUFFO', desc: 'Slancio più veloce e braccia più lunghe' },
  { id: 'uscite', name: 'USCITE', desc: 'Più forte nell\'uno contro uno' },
  { id: 'rinvio', name: 'RINVIO', desc: 'Lanci e passaggi più precisi' },
];

export const DOTE_MAX = 4;
/** Guanti per salire al livello successivo: 24 in tutto, uno per ogni obiettivo della storia. */
const COSTO = [1, 1, 2, 2];

export function costoDote(livello: number): number | null {
  return livello >= DOTE_MAX ? null : COSTO[livello];
}

// ---------------------------------------------------------------- storia

export type PortiereWho = 'hero' | 'title' | 'zeno' | 'lina' | 'dario' | 'rocco' | 'mister';

export interface PortiereLine {
  who: PortiereWho;
  text: string;
}

export interface Capitolo {
  id: string;
  title: string;
  place: string;
  opp: string;
  pitch: PitchId;
  weather?: Weather;
  night?: boolean;
  duration: number;
  /** Pareggio: si va ai rigori (e in porta ci sei tu). */
  rigori?: boolean;
  /** Il bomber Rocco Saetta gioca con gli avversari. */
  rocco?: boolean;
  /** Il primo obiettivo fa andare avanti la storia. */
  goals: [PortiereGoal, PortiereGoal, PortiereGoal];
  before: PortiereLine[];
  win: PortiereLine[];
  lose: PortiereLine[];
}

export const CAPITOLI: Capitolo[] = [
  {
    id: 'provino',
    title: 'IL PROVINO',
    place: 'Campo del quartiere',
    opp: 'aquile',
    pitch: 'quartiere',
    duration: 120,
    goals: ['max3', 'parate2', 'lanci1'],
    before: [
      { who: 'title', text: 'CAPITOLO 1\nIL PROVINO' },
      { who: 'lina', text: 'Allora, la {squadra} cerca un portiere. Quello vecchio si è trasferito... a pescare.' },
      { who: 'hero', text: 'Io in porta ci sto da quando avevo sei anni. Nessun altro ci voleva andare.' },
      { who: 'zeno', text: 'Buon segno. Sono Zeno, alleno i numeri uno. Regola prima: il cerchio sulla linea ti dice dove arriva il tiro.' },
      { who: 'zeno', text: 'Regola seconda: levetta da quella parte e TUFFO. Né troppo presto, né troppo tardi.' },
    ],
    win: [
      { who: 'lina', text: 'Preso! La maglia numero 1 è tua. Occhio, è un po\' lisa sui gomiti.' },
      { who: 'zeno', text: 'I gomiti lisi sono medaglie. Domani si comincia sul serio, {nome}.' },
    ],
    lose: [
      { who: 'zeno', text: 'Troppi gol, ma ho visto le mani giuste. Il campo è ancora libero: ci riprovi?' },
    ],
  },
  {
    id: 'esordio',
    title: 'L\'ESORDIO',
    place: 'Molo dei pescatori',
    opp: 'gabbiani',
    pitch: 'molo',
    duration: 130,
    goals: ['nonperdere', 'tuffi2', 'uscite1'],
    before: [
      { who: 'title', text: 'CAPITOLO 2\nL\'ESORDIO' },
      { who: 'dario', text: 'Sono Dario, il capitano. Se vedi che ci perdiamo gli uomini, urla. STRETTI! e noi stringiamo.' },
      { who: 'hero', text: 'E se arrivano da soli davanti a me?' },
      { who: 'zeno', text: 'Allora esci! Vai incontro alla palla: più sei vicino, più la porta diventa piccola. Tuffo sui piedi e via.' },
    ],
    win: [
      { who: 'dario', text: 'Hai sentito il molo? Cantavano il tuo nome. Beh, quasi: ti hanno chiamato "il nuovo".' },
      { who: 'hero', text: '"Il nuovo" mi va benissimo. Per adesso.' },
    ],
    lose: [{ who: 'dario', text: 'Capita a tutti la prima. Le reti le rammendano i pescatori, il resto tocca a noi.' }],
  },
  {
    id: 'rocco',
    title: 'IL RAGAZZO CHE SEGNA SEMPRE',
    place: 'Stadio dei Lupi',
    opp: 'lupi',
    pitch: 'stadio',
    duration: 140,
    rocco: true,
    goals: ['max2', 'parate3', 'win'],
    before: [
      { who: 'title', text: 'CAPITOLO 3\nIL RAGAZZO CHE SEGNA SEMPRE' },
      { who: 'rocco', text: 'Rocco Saetta. Ventisette gol in diciannove partite. E tu saresti il ventottesimo?' },
      { who: 'hero', text: 'Io sono quello che ti fa fermare a ventisette.' },
      { who: 'zeno', text: 'Bella frase. Adesso però guarda i suoi piedi, non la sua bocca.' },
    ],
    win: [
      { who: 'rocco', text: 'Fortuna. La prossima volta tiro più forte.' },
      { who: 'zeno', text: 'Ha detto "la prossima volta". Significa che ti sta già pensando.' },
    ],
    lose: [{ who: 'rocco', text: 'Ventotto, ventinove, trenta... grazie, portiere!' }, { who: 'zeno', text: 'Lascialo contare. Noi alleniamo i riflessi.' }],
  },
  {
    id: 'pioggia',
    title: 'PIOGGIA SUI GUANTI',
    place: 'Porto vecchio',
    opp: 'pirati',
    pitch: 'stadio',
    weather: 'pioggia',
    duration: 140,
    goals: ['nonperdere', 'lanci2', 'uscite1'],
    before: [
      { who: 'title', text: 'CAPITOLO 4\nPIOGGIA SUI GUANTI' },
      { who: 'zeno', text: 'Con la pioggia il pallone schizza. Se lo prendi, non regalarlo: usalo.' },
      { who: 'zeno', text: 'LANCIA: tieni premuto e mira con la levetta. Dalle tue mani può nascere un gol.' },
      { who: 'dario', text: 'Io parto quando la prendi. Fammela trovare davanti!' },
    ],
    win: [
      { who: 'dario', text: 'Ma tu hai un cannocchiale al posto degli occhi! Che lanci!' },
      { who: 'lina', text: 'In sede sono arrivate tre lettere di tifosi. E una bolletta. Ma tre lettere!' },
    ],
    lose: [{ who: 'zeno', text: 'I guanti si asciugano. La testa pure. Si riparte.' }],
  },
  {
    id: 'notte',
    title: 'NOTTE DI TIGRI',
    place: 'Tetto della città',
    opp: 'tigri',
    pitch: 'tetto',
    night: true,
    duration: 150,
    goals: ['win', 'tuffi3', 'max2'],
    before: [
      { who: 'title', text: 'CAPITOLO 5\nNOTTE DI TIGRI' },
      { who: 'mister', text: 'Le Tigri studiano gli avversari. Se esci sempre, ti faranno il pallonetto.' },
      { who: 'hero', text: 'E se non esco mai?' },
      { who: 'zeno', text: 'Ti bucano da vicino. Il segreto è non farti leggere: ogni tanto resta, ogni tanto esci.' },
    ],
    win: [
      { who: 'mister', text: 'Hanno tirato da ogni angolo. Non hanno capito niente di te. Ottimo.' },
      { who: 'zeno', text: 'Ai miei tempi mi chiamavano Manolunga. A te dovranno inventare un nome nuovo.' },
    ],
    lose: [{ who: 'mister', text: 'Ci hanno letti come un giornale. La prossima volta scriviamo in codice.' }],
  },
  {
    id: 'nebbia',
    title: 'IL MURO NELLA NEBBIA',
    place: 'Campo della Dea',
    opp: 'dea',
    pitch: 'stadio',
    weather: 'nebbia',
    duration: 150,
    goals: ['nonperdere', 'parate4', 'lanci2'],
    before: [
      { who: 'title', text: 'CAPITOLO 6\nIL MURO NELLA NEBBIA' },
      { who: 'lina', text: 'Non si vede a dieci metri. L\'arbitro dice che si gioca lo stesso perché lui ha già parcheggiato.' },
      { who: 'zeno', text: 'Quando non vedi, ascolta. E guarda il segnale sulla linea: quello la nebbia non lo copre.' },
      { who: 'hero', text: 'Zeno... perché hai smesso di giocare?' },
      { who: 'zeno', text: 'Una finale. Un rigore. Mi sono buttato prima. Dopo la semifinale te la racconto tutta.' },
    ],
    win: [
      { who: 'dario', text: 'Siamo in semifinale! Con la nebbia, con il freddo, con te in porta!' },
    ],
    lose: [{ who: 'lina', text: 'Se può consolarti, i gol non li ha visti nessuno. Si rigioca!' }],
  },
  {
    id: 'semifinale',
    title: 'SEMIFINALE SULLA NEVE',
    place: 'Stadio dei Ghiacci',
    opp: 'aquilotti',
    pitch: 'neve',
    duration: 160,
    rigori: true,
    goals: ['win', 'uscite1', 'max2'],
    before: [
      { who: 'title', text: 'CAPITOLO 7\nSEMIFINALE SULLA NEVE' },
      { who: 'mister', text: 'Partita secca. Se finisce pari, rigori. E ai rigori comandi tu.' },
      { who: 'zeno', text: 'Trent\'anni fa mi buttai prima che il tiratore calciasse. Lui aspettò, e la mise al centro.' },
      { who: 'hero', text: 'E da allora?' },
      { who: 'zeno', text: 'Da allora insegno una cosa sola: aspetta. Un istante in più. Sempre.' },
    ],
    win: [
      { who: 'dario', text: 'FINALE! Siamo in finale! Qualcuno svegli Lina, è svenuta!' },
      { who: 'zeno', text: 'Contro i Draghi. E indovina chi hanno appena comprato.' },
      { who: 'rocco', text: 'Ventisette erano pochi. Sono a quarantuno. Ci vediamo in finale, portiere.' },
    ],
    lose: [{ who: 'mister', text: 'Vicinissimi. La neve non si scioglie, e nemmeno noi.' }],
  },
  {
    id: 'finale',
    title: 'LA PORTA È MIA',
    place: 'Finale di Coppa',
    opp: 'draghi',
    pitch: 'bolgia',
    weather: 'temporale',
    night: true,
    duration: 180,
    rigori: true,
    rocco: true,
    goals: ['win', 'parate5', 'max1'],
    before: [
      { who: 'title', text: 'CAPITOLO 8\nLA PORTA È MIA' },
      { who: 'zeno', text: 'Ho una cosa per te. Sono i guanti di quella finale. Non li ho più messi.' },
      { who: 'hero', text: 'Zeno, non posso...' },
      { who: 'zeno', text: 'Non te li regalo. Te li presto. Me li riporti con la coppa.' },
      { who: 'rocco', text: 'Quarantuno gol. Oggi quarantadue. Ho scelto l\'angolo già stamattina.' },
      { who: 'hero', text: 'Anch\'io.' },
    ],
    win: [
      { who: 'title', text: 'FISCHIO FINALE\nCAMPIONI!' },
      { who: 'rocco', text: 'Quarantuno. Mi hai fermato a quarantuno. ...Bella parata, numero uno.' },
      { who: 'zeno', text: 'Hai aspettato. Quell\'istante in più. L\'ho visto.' },
      { who: 'hero', text: 'I guanti, Zeno. E questa è la coppa. Erano insieme, come avevi detto.' },
      { who: 'lina', text: 'Foto! Foto tutti! {nome}, tu al centro. No, i portieri non stanno ai lati. Non oggi.' },
    ],
    lose: [{ who: 'zeno', text: 'Una finale si può perdere. Io lo so bene. Ma tu hai ancora i guanti addosso: si rigioca.' }],
  },
];

export const CAPITOLO_FINALE = CAPITOLI.length - 1;

/** Battute corte per chi rigioca un capitolo già superato. */
export function replayPortiere(won: boolean): PortiereLine[] {
  return [{ who: 'zeno', text: won ? 'Ancora più pulita della prima volta. Così si fa.' : 'Oggi la porta sembrava più grande. Succede. Domani si restringe.' }];
}

// ---------------------------------------------------------------- stato

export interface PortiereHero {
  name: string;
  number: number;
  look: PlayerLook;
}

export interface PortiereState {
  hero: PortiereHero;
  teamName: string;
  kit: number;
  difficulty: Difficulty;
  /** Guanti presi in ogni capitolo. */
  guanti: boolean[][];
  /** Guanti già spesi e livelli delle specialità. */
  spesi: number;
  doti: Record<Dote, number>;
  finished: boolean;
  /** Totali di carriera. */
  tot: NumeriPortiere & { partite: number; subiti: number; inviolate: number };
  /** Minuti (da partita vera) di fila senza prendere gol, adesso e record. */
  imbattuto: number;
  record: number;
  /** Voto più alto preso in una partita. */
  votoMax: number;
}

export const PORTIERE_NUMBERS = [1, 12, 22, 99];

export const PORTIERE_KITS: { name: string; colors: TeamDef['colors']; pattern: TeamDef['pattern'] }[] = [
  { name: 'LIMONE', colors: { shirt: 0x2a5fc0, shirt2: 0xf2f2f2, shorts: 0xf2f2f2, socks: 0x2a5fc0, gk: 0xf5e04a }, pattern: 'plain' },
  { name: 'MENTA', colors: { shirt: 0xf2f2f2, shirt2: 0xc8202a, shorts: 0xc8202a, socks: 0xf2f2f2, gk: 0x3fe0a0 }, pattern: 'stripes' },
  { name: 'CORALLO', colors: { shirt: 0x14506a, shirt2: 0x3fd0ff, shorts: 0x14304a, socks: 0x14506a, gk: 0xff6a5a }, pattern: 'half' },
  { name: 'LILLA', colors: { shirt: 0x1f7a3a, shirt2: 0xf5d13b, shorts: 0xf5d13b, socks: 0x1f7a3a, gk: 0xb06aff }, pattern: 'hoops' },
  { name: 'NERO', colors: { shirt: 0xd86a1a, shirt2: 0x2a2030, shorts: 0x2a2030, socks: 0xd86a1a, gk: 0x23283a }, pattern: 'sash' },
];

export function newPortiere(hero: PortiereHero, teamName: string, kit: number, difficulty: Difficulty): PortiereState {
  return {
    hero,
    teamName: teamName || 'Stella Marina',
    kit,
    difficulty,
    guanti: CAPITOLI.map(() => [false, false, false]),
    spesi: 0,
    doti: { riflessi: 0, tuffo: 0, uscite: 0, rinvio: 0 },
    finished: false,
    tot: { ...nuoviNumeri(), partite: 0, subiti: 0, inviolate: 0 },
    imbattuto: 0,
    record: 0,
    votoMax: 0,
  };
}

export function guantiPresi(s: PortiereState): number {
  return s.guanti.reduce((n, a) => n + a.filter(Boolean).length, 0);
}

export function guantiLiberi(s: PortiereState): number {
  return guantiPresi(s) - s.spesi;
}

/** Il capitolo si può giocare: il precedente è stato superato. */
export function capitoloAperto(s: PortiereState, i: number): boolean {
  return i === 0 || !!s.guanti[i - 1]?.[0];
}

export function capitoloSuperato(s: PortiereState, i: number): boolean {
  return !!s.guanti[i]?.[0];
}

/** Sale di un livello in una specialità. false se i guanti non bastano o è già al massimo. */
export function miglioraDote(s: PortiereState, d: Dote): boolean {
  const c = costoDote(s.doti[d]);
  if (c === null || guantiLiberi(s) < c) return false;
  s.spesi += c;
  s.doti[d]++;
  return true;
}

// ---------------------------------------------------------------- squadre

const COMPAGNI = ['Dario', 'Berto', 'Said', 'Milo'];

function heroDef(s: PortiereState): PlayerDef {
  const doti: DotiPortiere = { tuffo: s.doti.tuffo, uscite: s.doti.uscite, rinvio: s.doti.rinvio };
  return {
    name: s.hero.name,
    number: s.hero.number,
    role: 'GK',
    look: { ...s.hero.look },
    stats: { speed: 0.9 + s.doti.uscite * 0.02, shot: 0.8, pass: 0.84 + s.doti.rinvio * 0.05, tackle: 0.85 + s.doti.uscite * 0.02, control: 0.85, keeping: 0.9 + s.doti.riflessi * 0.045 },
    portiere: doti,
  };
}

/** La squadra cresce un po' a ogni capitolo superato. */
export function portiereTeam(s: PortiereState): TeamDef {
  const k = PORTIERE_KITS[s.kit] ?? PORTIERE_KITS[0];
  const short = s.teamName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
  const t = makeTeam({ id: 'portiere', name: s.teamName, short, colors: { ...k.colors }, pattern: k.pattern, stars: 3 }, 7301);
  const cresce = s.guanti.filter((g) => g[0]).length * 0.012;
  t.players = t.players.map((p, i) => {
    if (i === 0) return heroDef(s);
    const st = { ...p.stats };
    for (const key of Object.keys(st) as (keyof typeof st)[]) st[key] = +(st[key] + cresce).toFixed(3);
    const name = COMPAGNI[i - 1];
    return { ...p, name: name.toLowerCase() === s.hero.name.toLowerCase() ? `${name} B.` : name, stats: st };
  });
  return t;
}

const ROCCO_LOOK: PlayerLook = { skin: 2, hair: 3, hairStyle: 3 };

export function avversari(idx: number): TeamDef {
  const c = CAPITOLI[idx];
  const t = teamById(c.opp);
  if (!c.rocco) return t;
  const players = t.players.map((p) => ({ ...p }));
  const last = players.length - 1;
  players[last] = {
    ...players[last],
    name: 'Rocco',
    number: 9,
    look: ROCCO_LOOK,
    stats: { ...players[last].stats, shot: players[last].stats.shot + 0.06, speed: players[last].stats.speed + 0.03 },
  };
  return { ...t, players };
}

export function portiereDifficulty(s: PortiereState, idx: number): Difficulty {
  if (idx < 2 && s.difficulty === 'normale') return 'facile';
  if (idx < 2 && s.difficulty === 'difficile') return 'normale';
  return s.difficulty;
}

export interface PortiereMatchData {
  idx: number;
  replay: boolean;
}

export function portiereLaunch(s: PortiereState, idx: number, fixKits: (h: TeamDef, a: TeamDef) => TeamDef): MatchLaunch {
  const c = CAPITOLI[idx];
  const mine = portiereTeam(s);
  const data: PortiereMatchData = { idx, replay: capitoloSuperato(s, idx) };
  return {
    mode: 'portiere',
    hudGoal: PORTIERE_GOAL_TEXT[c.goals[0]],
    modeData: data,
    spotlight: 0,
    penalties: !!c.rigori,
    config: {
      home: mine,
      away: fixKits(mine, avversari(idx)),
      pitch: PITCHES[c.pitch],
      difficulty: portiereDifficulty(s, idx),
      durationSec: c.duration,
      powerUps: false,
      goldenGoal: false,
      weather: c.weather,
      night: c.night,
      humanTeam: 0,
      lockHuman: 0,
    },
  };
}

// ---------------------------------------------------------------- risultato

export interface PortiereReport {
  idx: number;
  passato: boolean;
  primaVolta: boolean;
  got: boolean[];
  fresh: boolean[];
  finished: boolean;
  coins: number;
  voto: number;
  /** Imbattibilità dopo la partita (minuti) e se è un nuovo record. */
  imbattuto: number;
  nuovoRecord: boolean;
}

/** Minuti da partita vera senza prendere gol: serie più lunga nella partita e serie aperta alla fine. */
function serie(out: MatchOutcome, prima: number): { fine: number; migliore: number } {
  const dur = Math.max(1, out.launch.config.durationSec);
  const min = (t: number) => (t / dur) * 90;
  const subiti = out.result.scorers.filter((x) => x.team === 1).map((x) => min(x.time)).sort((a, b) => a - b);
  const fine = out.result.extraTime ? 120 : 90;
  let migliore = 0;
  let da = -prima;
  for (const t of subiti) {
    migliore = Math.max(migliore, t - da);
    da = t;
  }
  const aperta = Math.max(0, fine - da);
  return { fine: Math.round(aperta), migliore: Math.round(Math.max(migliore, aperta)) };
}

export function votoPortiere(out: MatchOutcome): number {
  const pt = out.tally.players[0][0] ?? { goals: 0, assists: 0, shots: 0, passes: 0, tackles: 0, saves: 0, tricks: 0, fouls: 0, reds: 0 };
  return voteFor('GK', pt, out.result.score[0], out.result.score[1]);
}

export function applyPortiereResult(s: PortiereState, out: MatchOutcome): PortiereReport {
  const md = out.launch.modeData as PortiereMatchData;
  const c = CAPITOLI[md.idx];
  const got = c.goals.map((g) => checkPortiereGoal(g, out));
  const fresh = got.map((x, i) => x && !s.guanti[md.idx][i]);
  got.forEach((x, i) => {
    if (x) s.guanti[md.idx][i] = true;
  });
  const n = out.portiere ?? nuoviNumeri();
  for (const k of Object.keys(n) as (keyof NumeriPortiere)[]) s.tot[k] += n[k];
  const subiti = out.result.score[1];
  s.tot.partite++;
  s.tot.subiti += subiti;
  if (subiti === 0) s.tot.inviolate++;
  const sr = serie(out, s.imbattuto);
  s.imbattuto = sr.fine;
  const nuovoRecord = sr.migliore > s.record;
  s.record = Math.max(s.record, sr.migliore);
  const voto = votoPortiere(out);
  s.votoMax = Math.max(s.votoMax, voto);
  const primaVolta = fresh[0];
  const finished = primaVolta && md.idx === CAPITOLO_FINALE;
  if (finished) s.finished = true;
  const coins = (got[0] ? 20 : 5) + 12 * fresh.filter(Boolean).length + (subiti === 0 ? 10 : 0);
  return { idx: md.idx, passato: got[0], primaVolta, got, fresh, finished, coins, voto, imbattuto: s.imbattuto, nuovoRecord };
}

// ---------------------------------------------------------------- personaggi

export function fillPortiere(t: string, s: PortiereState): string {
  return t.replace(/\{nome\}/g, s.hero.name).replace(/\{squadra\}/g, s.teamName);
}

export function portiereCast(s: PortiereState, idx: number, line: PortiereLine): CastMember {
  const mine = portiereTeam(s);
  switch (line.who) {
    case 'hero':
    case 'title':
      return { name: s.hero.name, team: mine, def: mine.players[0] };
    case 'dario':
      return { name: 'Dario, il capitano', team: mine, def: mine.players[1] };
    case 'zeno':
      return { name: 'Zeno Manolunga', team: npcTeam('zn', 0x3a6a4a, 0xd8c890, 'plain'), def: npc('Zeno', 0, { skin: 1, hair: 5, hairStyle: 0, beard: 2 }) };
    case 'lina':
      return { name: 'Lina, la presidente', team: npcTeam('ln', 0xa03a7a, 0xf5d13b, 'plain'), def: npc('Lina', 0, { skin: 0, hair: 4, hairStyle: 2 }) };
    case 'mister':
      return { name: 'Mister Corsi', team: npcTeam('mi', 0x2a3040, 0x8a90a8, 'plain'), def: npc('Corsi', 0, { skin: 3, hair: 0, hairStyle: 1 }) };
    case 'rocco': {
      const t = avversari(idx >= 6 ? CAPITOLO_FINALE : 2);
      return { name: 'Rocco Saetta', team: t, def: t.players[t.players.length - 1] };
    }
  }
}

