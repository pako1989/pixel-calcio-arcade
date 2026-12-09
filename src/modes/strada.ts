import { makeTeam, type TeamSeed } from '../data/teams';
import { PITCHES } from '../data/pitches';
import type { Difficulty, MatchMods, PitchId, PlayerDef, PlayerStats, Role, TeamDef, Weather } from '../sim/types';
import type { MatchLaunch, MatchOutcome } from './modes';
import { npc, npcTeam, type CastMember } from './career';

/**
 * CALCIO DI STRADA: il 5 contro 5 dei campetti del rione.
 * Sette campetti diversi (cortile, parcheggio, mercato, sottopasso, oratorio,
 * lungomare e la Gabbia di Mezzanotte), ognuno con la sua banda, le sue regole
 * di strada e tre sfide a stelle. Le stelle fanno il RISPETTO, che apre i campetti;
 * battere una banda permette di ingaggiare il suo talento. Le RIVINCITE aggiungono
 * una regola a sorpresa e una volta al giorno pagano la sfida di quartiere.
 */

// ---------------------------------------------------------------- regole di strada

export type StradaRule = 'sponda' | 'portiere' | 'meta' | 'vicino' | 'primo3' | 'primo5' | 'scivolate';

export interface StradaRuleDef {
  name: string;
  desc: string;
  mods: MatchMods;
}

export const STRADA_RULES: Record<StradaRule, StradaRuleDef> = {
  sponda: { name: 'SPONDA DOPPIA', desc: 'Un gol dopo un rimbalzo sul muro vale 2.', mods: { goalBonus: { banked: 1 } } },
  portiere: { name: 'NIENTE PORTIERE', desc: 'Nessun portiere fisso: chi sta dietro non usa le mani.', mods: { noKeeper: true } },
  meta: { name: 'GOL DALLA METÀ', desc: 'Il gol vale solo se tiri dalla metà campo avversaria.', mods: { shotLine: 0.5 } },
  vicino: { name: 'GOL SOLO DA VICINO', desc: 'Si segna solo da dentro la linea rosa vicino alla porta.', mods: { shotLine: 0.26 } },
  primo3: { name: 'CHI PERDE ESCE', desc: 'Vince chi arriva per primo a 3 gol.', mods: { firstTo: 3 } },
  primo5: { name: 'PRIMO A 5', desc: 'Vince chi arriva per primo a 5 gol.', mods: { firstTo: 5 } },
  scivolate: { name: 'NIENTE SCIVOLATE', desc: 'Sull\'asfalto non si scivola: TIRA senza palla dà una spallata.', mods: { noSlide: true } },
};

/** Unisce i modificatori di più regole di strada. */
export function rulesMods(rules: StradaRule[]): MatchMods {
  const m: MatchMods = {};
  for (const r of rules) {
    const x = STRADA_RULES[r].mods;
    if (x.goalBonus) m.goalBonus = { ...(m.goalBonus ?? {}), ...x.goalBonus };
    if (x.noKeeper) m.noKeeper = true;
    if (x.noSlide) m.noSlide = true;
    if (x.shotLine) m.shotLine = Math.min(m.shotLine ?? 1, x.shotLine);
    if (x.firstTo) m.firstTo = Math.max(m.firstTo ?? 0, x.firstTo);
  }
  return m;
}

// ---------------------------------------------------------------- sfide a stelle

export type StradaGoal = 'win' | 'sponda' | 'clean' | 'by2' | 'score4' | 'captain2' | 'tunnel' | 'dribbling' | 'volley' | 'comeback';

export const STRADA_GOAL_TEXT: Record<StradaGoal, string> = {
  win: 'Vinci la partita',
  sponda: 'Segna un gol di sponda',
  clean: 'Non subire gol',
  by2: 'Vinci con 2 gol di scarto',
  score4: 'Segna almeno 4 gol',
  captain2: 'Il capitano segna 2 gol',
  tunnel: 'Fai un tunnel',
  dribbling: 'Fai 3 giocate di stile',
  volley: 'Segna al volo o in rovesciata',
  comeback: 'Vinci in rimonta',
};

export function checkStradaGoal(goal: StradaGoal, out: MatchOutcome, captain: string): boolean {
  const [a, b] = out.result.score;
  const t = out.tally;
  const won = a > b;
  switch (goal) {
    case 'win':
      return won;
    case 'sponda':
      return won && (t.bankGoals?.[0] ?? 0) >= 1;
    case 'clean':
      return won && b === 0;
    case 'by2':
      return a - b >= 2;
    case 'score4':
      return won && a >= 4;
    case 'captain2':
      return won && out.result.scorers.filter((s) => s.team === 0 && s.name === captain).length >= 2;
    case 'tunnel':
      return won && t.tunnels[0] >= 1;
    case 'dribbling':
      return won && t.tricks[0] >= 3;
    case 'volley':
      return won && (t.volleyGoals?.[0] ?? 0) >= 1;
    case 'comeback':
      return won && t.firstGoalAt[1] >= 0 && (t.firstGoalAt[0] < 0 || t.firstGoalAt[1] < t.firstGoalAt[0]);
  }
}

// ---------------------------------------------------------------- campetti e bande

export type StradaChar = 'hero' | 'mimmo' | 'teresa' | 'nonna' | 'boss' | 'barone' | 'title';

export interface StradaLine {
  who: StradaChar;
  text: string;
  /** Per who = 'boss': il capobanda di un altro campetto. */
  of?: number;
}

export interface StradaTalent {
  name: string;
  role: Role;
  look: PlayerDef['look'];
  stats: PlayerStats;
  /** Cosa sa fare, in una riga. */
  tag: string;
}

export interface Campetto {
  id: string;
  name: string;
  place: string;
  pitch: PitchId;
  night?: boolean;
  weather?: Weather;
  rules: StradaRule[];
  duration: number;
  /** Rispetto (stelle totali) che serve per giocarci. */
  respect: number;
  /** Coordinate normalizzate sulla mappa del rione. */
  mx: number;
  my: number;
  crew: TeamSeed;
  boss: { name: string; look: PlayerDef['look'] };
  talent: StradaTalent;
  /** Le due sfide in più (la prima stella è sempre la vittoria). */
  extra: [StradaGoal, StradaGoal];
  before: StradaLine[];
  win: StradaLine[];
  lose: StradaLine[];
}

const kit = (shirt: number, shirt2: number, shorts: number, gk: number) => ({ shirt, shirt2, shorts, socks: shirt, gk });
const st = (speed: number, shot: number, pass: number, tackle: number, control: number, keeping: number): PlayerStats => ({ speed, shot, pass, tackle, control, keeping });

export const CAMPETTI: Campetto[] = [
  {
    id: 'cortile',
    name: 'IL CORTILE',
    place: 'Cortile del Palazzo, Via dei Panni',
    pitch: 'cortile',
    rules: ['sponda'],
    duration: 120,
    respect: 0,
    mx: 0.2,
    my: 0.72,
    crew: { id: 'panni', name: 'Banda dei Panni', short: 'PAN', colors: kit(0xf2f2f2, 0xe8443a, 0x2a7de1, 0xf2d24a), pattern: 'hoops', stars: 1 },
    boss: { name: 'Gennarino', look: { skin: 1, hair: 3, hairStyle: 1 } },
    talent: { name: 'Lello', role: 'MID', look: { skin: 2, hair: 0, hairStyle: 2 }, stats: st(0.9, 0.82, 1.0, 0.8, 0.95, 0.6), tag: 'Passaggi di sponda perfetti' },
    extra: ['sponda', 'clean'],
    before: [
      { who: 'title', text: 'CAMPETTO 1\nIL CORTILE' },
      { who: 'nonna', text: 'Uagliù, scendete in cortile? Attenti ai panni stesi: se bucate le lenzuola della signora Rosa sono guai!' },
      { who: 'mimmo', text: '{nome}, oggi comincia tutto. Se vogliamo giocare alla Gabbia di Mezzanotte ci serve il rispetto di tutto il rione.' },
      { who: 'teresa', text: 'Io riprendo tutto col telefono per RioneTV. Prima puntata: la Banda dei Panni, padroni del cortile da sempre.' },
      { who: 'boss', text: 'Gennarino, capitano dei Panni. Qui i muri sono il sesto giocatore: un gol di sponda vale doppio. Imparate o tornatevene a casa.' },
      { who: 'hero', text: 'Muri, sponde e lenzuola. Va bene, giochiamo!' },
    ],
    win: [
      { who: 'boss', text: 'Avete usato i muri meglio di noi... nel NOSTRO cortile. Rispetto.' },
      { who: 'teresa', text: 'Puntata uno: vinta! Già trecento visualizzazioni, e metà sono di tua nonna.' },
      { who: 'boss', text: 'Vi dico una cosa: il Barone sta chiudendo i campetti uno a uno. Dice che alla Gabbia ci gioca solo chi lo merita.' },
      { who: 'mimmo', text: 'Il Barone... allora la strada per Mezzanotte passa da tutti i campetti. Prossimo: il parcheggio!' },
    ],
    lose: [
      { who: 'boss', text: 'Troppo dritti, troppo puliti. Qui la palla va fatta rimbalzare, uagliò!' },
      { who: 'nonna', text: 'Tira contro il muro, che il muro non sbaglia mai un passaggio. Riprovate!' },
    ],
  },
  {
    id: 'parcheggio',
    name: 'IL PARCHEGGIO',
    place: 'Parcheggio del Mercato, la domenica',
    pitch: 'parcheggio',
    rules: ['scivolate'],
    duration: 120,
    respect: 1,
    mx: 0.42,
    my: 0.78,
    crew: { id: 'motori', name: 'I Motori', short: 'MOT', colors: kit(0x1a1a24, 0xff7a1a, 0x1a1a24, 0x39e6ff), pattern: 'sash', stars: 2 },
    boss: { name: 'Ruggero', look: { skin: 0, hair: 1, hairStyle: 0, beard: 1 } },
    talent: { name: 'Pistone', role: 'DEF', look: { skin: 3, hair: 3, hairStyle: 0 }, stats: st(0.95, 0.72, 0.85, 1.08, 0.82, 0.7), tag: 'Spallate che fanno paura' },
    extra: ['by2', 'tunnel'],
    before: [
      { who: 'title', text: 'CAMPETTO 2\nIL PARCHEGGIO' },
      { who: 'teresa', text: 'La domenica il parcheggio del mercato si svuota... tranne quattro macchine che nessuno sposta mai.' },
      { who: 'boss', text: 'Ruggero dei Motori. Regola uno: sull\'asfalto niente scivolate, o vi lasciate le ginocchia per terra. Si ruba palla di spalla.' },
      { who: 'mimmo', text: 'Niente scivolate? Allora corpo a corpo: premi TIRA vicino a chi ha palla e spingi!' },
      { who: 'boss', text: 'E se mi graffiate la macchina rossa, la partita finisce in officina.' },
    ],
    win: [
      { who: 'boss', text: 'Spalle larghe, piedi buoni. Siete più tosti di quel che sembrate.' },
      { who: 'boss', text: 'Il Barone è venuto qui la settimana scorsa con un tizio in giacca. Misuravano il parcheggio. Brutto segno.' },
      { who: 'teresa', text: 'Lo stanno misurando? Vogliono costruirci sopra! RioneTV deve indagare.' },
    ],
    lose: [
      { who: 'boss', text: 'Troppo leggeri! Qui il pallone si difende col corpo.' },
      { who: 'mimmo', text: 'Usiamo le auto come sponde per seminare i loro difensori. Un\'altra!' },
    ],
  },
  {
    id: 'mercato',
    name: 'IL MERCATO',
    place: 'Piazza del Mercato rionale, all\'ora di chiusura',
    pitch: 'mercato',
    rules: ['meta'],
    duration: 135,
    respect: 3,
    mx: 0.62,
    my: 0.58,
    crew: { id: 'cassette', name: 'Quelli delle Cassette', short: 'CAS', colors: kit(0x2bb673, 0xf2d24a, 0x6a4a32, 0xe8443a), pattern: 'stripes', stars: 2 },
    boss: { name: 'Tonino', look: { skin: 1, hair: 4, hairStyle: 3 } },
    talent: { name: 'Fragolina', role: 'FWD', look: { skin: 0, hair: 4, hairStyle: 2 }, stats: st(1.05, 0.95, 0.85, 0.7, 1.02, 0.6), tag: 'Velocissima in contropiede' },
    extra: ['score4', 'dribbling'],
    before: [
      { who: 'title', text: 'CAMPETTO 3\nIL MERCATO' },
      { who: 'nonna', text: 'Al mercato compratemi due limoni, già che ci siete. E non rompete le cassette di zio Tonino!' },
      { who: 'boss', text: 'Tonino, nipote del fruttivendolo. Da noi i gol da casa propria non valgono: si tira solo dalla metà campo avversaria.' },
      { who: 'teresa', text: 'Ho visto la linea rosa sul campo: se tiri da prima di lì, gol annullato!' },
      { who: 'hero', text: 'Allora si porta palla fin là e poi si spara. Facile.' },
      { who: 'boss', text: 'Facile? Prima devi passare tra le bancarelle.' },
    ],
    win: [
      { who: 'boss', text: 'Mamma mia che velocità. Vi siete presi pure le fragole, va\'.' },
      { who: 'boss', text: 'Sentite: il Barone vuole il mercato tutto per sé. Ha detto a mio zio che a primavera qui arriva un centro commerciale.' },
      { who: 'mimmo', text: 'Prima il parcheggio, poi il mercato... sta prendendo tutto il rione!' },
      { who: 'teresa', text: 'Prossima pista: il sottopasso. Dicono che lì ci sia la crew più forte della città.' },
    ],
    lose: [
      { who: 'boss', text: 'Troppa fretta di tirare! Vi annullo mezzi gol.' },
      { who: 'teresa', text: 'Prima della linea rosa si passa e si dribbla, dopo si tira. Rigiochiamo!' },
    ],
  },
  {
    id: 'sottopasso',
    name: 'IL SOTTOPASSO',
    place: 'Sotto il cavalcavia, tra i pilastri',
    pitch: 'sottopasso',
    night: true,
    rules: ['portiere'],
    duration: 135,
    respect: 5,
    mx: 0.8,
    my: 0.38,
    crew: { id: 'neon', name: 'Crew del Neon', short: 'NEO', colors: kit(0x181c36, 0xff3fa4, 0x181c36, 0x39e6ff), pattern: 'half', stars: 3 },
    boss: { name: 'Lince', look: { skin: 2, hair: 5, hairStyle: 2 } },
    talent: { name: 'Spray', role: 'MID', look: { skin: 4, hair: 3, hairStyle: 1 }, stats: st(1.0, 0.95, 1.05, 0.8, 1.08, 0.6), tag: 'Dribbling e tunnel a raffica' },
    extra: ['volley', 'captain2'],
    before: [
      { who: 'title', text: 'CAMPETTO 4\nIL SOTTOPASSO' },
      { who: 'teresa', text: 'Qui sotto il segnale non prende, ma la luce dei neon è perfetta per i video.' },
      { who: 'boss', text: 'Lince, Crew del Neon. Nel sottopasso le porte sono porticine e il portiere non esiste. Chi sta dietro difende coi piedi, come tutti.' },
      { who: 'mimmo', text: 'Niente portiere... allora ogni tiro preciso è gol. E ogni nostro errore pure!' },
      { who: 'boss', text: 'E attenti ai pilastri. Qui chi corre a testa bassa ci sbatte.' },
    ],
    win: [
      { who: 'boss', text: 'Pulito. Preciso. Avete stile, e qui sotto lo stile è tutto.' },
      { who: 'boss', text: 'Il Barone viene da qui, lo sapevate? Era uno di noi. Poi ha vinto la Gabbia e ha smesso di giocare con chiunque.' },
      { who: 'teresa', text: 'Uno di voi? Allora non è un mostro... è uno che ha dimenticato com\'era.' },
    ],
    lose: [
      { who: 'boss', text: 'Porta piccola, niente mani: serve mira, non forza.' },
      { who: 'mimmo', text: 'Tiriamo angolati e restiamo stretti dietro. Ancora!' },
    ],
  },
  {
    id: 'oratorio',
    name: 'L\'ORATORIO',
    place: 'Campetto dell\'Oratorio di San Rocco',
    pitch: 'oratorio',
    rules: ['primo3'],
    duration: 150,
    respect: 7,
    mx: 0.55,
    my: 0.24,
    crew: { id: 'chierichetti', name: 'Chierichetti Terribili', short: 'CHI', colors: kit(0xf2f2f2, 0x8a3fd0, 0x1d2a4a, 0xf2d24a), pattern: 'sash', stars: 3 },
    boss: { name: 'Saverio', look: { skin: 0, hair: 2, hairStyle: 0 } },
    talent: { name: 'Don Pippo', role: 'GK', look: { skin: 1, hair: 5, hairStyle: 1, beard: 2 }, stats: st(0.85, 0.7, 0.9, 0.9, 0.85, 1.12), tag: 'Para tutto, anche i miracoli' },
    extra: ['clean', 'comeback'],
    before: [
      { who: 'title', text: 'CAMPETTO 5\nL\'ORATORIO' },
      { who: 'nonna', text: 'All\'oratorio ci giocava tuo nonno! Salutatemi Don Pippo, e fate i bravi.' },
      { who: 'boss', text: 'Saverio dei Chierichetti. Qui la regola è antica: chi perde esce. Il primo a tre gol resta in campo.' },
      { who: 'mimmo', text: 'Primo a tre... niente calcoli, niente melina. Ogni gol pesa un terzo di partita!' },
      { who: 'boss', text: 'E la terra battuta frena i passaggi. Benvenuti.' },
    ],
    win: [
      { who: 'boss', text: 'Restate voi in campo. È giusto così.' },
      { who: 'boss', text: 'Don Pippo dice che vuole giocare con voi alla Gabbia. Dice che uno come il Barone va battuto sul campo, non con le chiacchiere.' },
      { who: 'teresa', text: 'Un prete in porta nella finale? RioneTV impazzirà!' },
    ],
    lose: [
      { who: 'boss', text: 'Fuori! Tocca a noi restare in campo. Mettetevi in fila e riprovate.' },
      { who: 'nonna', text: 'Tuo nonno diceva: sulla terra la palla si alza, non si striscia.' },
    ],
  },
  {
    id: 'lungomare',
    name: 'IL LUNGOMARE',
    place: 'Gabbia sul Lungomare, col vento di maestrale',
    pitch: 'lungomare',
    rules: ['vicino', 'sponda'],
    duration: 150,
    respect: 9,
    mx: 0.24,
    my: 0.3,
    crew: { id: 'squali', name: 'Gli Squali', short: 'SQU', colors: kit(0x1a5aa8, 0xffffff, 0x1a5aa8, 0xff7a1a), pattern: 'hoops', stars: 4 },
    boss: { name: 'Marea', look: { skin: 3, hair: 0, hairStyle: 3 } },
    talent: { name: 'Corallo', role: 'FWD', look: { skin: 2, hair: 2, hairStyle: 3 }, stats: st(1.02, 1.08, 0.92, 0.72, 1.0, 0.6), tag: 'Tiro che buca le reti' },
    extra: ['sponda', 'by2'],
    before: [
      { who: 'title', text: 'CAMPETTO 6\nIL LUNGOMARE' },
      { who: 'teresa', text: 'Ultimo campetto prima di Mezzanotte. Gli Squali non perdono in casa da due estati.' },
      { who: 'boss', text: 'Marea, capitana degli Squali. Qui si segna solo da vicino, dentro la linea rosa. E un gol di sponda vale doppio.' },
      { who: 'mimmo', text: 'Due regole insieme! Si entra in area e si cerca il muro.' },
      { who: 'boss', text: 'E il vento sposta i palloni alti. Il mare decide quanto vi vuole bene.' },
    ],
    win: [
      { who: 'boss', text: 'Il mare vi vuole bene, allora. E pure io: gli Squali vengono a tifare alla Gabbia.' },
      { who: 'teresa', text: 'Sei campetti, sei bande, tutto il rione dalla nostra. {nome}... è il momento.' },
      { who: 'barone', text: 'Ho visto i vostri video. Carini. Venerdì a mezzanotte, alla Gabbia. Se vincete, i campetti restano del rione. Se perdete, sono miei.' },
      { who: 'hero', text: 'Ci saremo. Tutti.' },
    ],
    lose: [
      { who: 'boss', text: 'Troppo lontano, troppo alto: il vento se l\'è mangiato.' },
      { who: 'mimmo', text: 'Palla bassa, si entra in area e si tira sul muro. Riproviamo!' },
    ],
  },
  {
    id: 'mezzanotte',
    name: 'LA GABBIA DI MEZZANOTTE',
    place: 'La Gabbia di Mezzanotte, venerdì notte',
    pitch: 'mezzanotte',
    night: true,
    rules: ['sponda', 'scivolate', 'primo5'],
    duration: 180,
    respect: 12,
    mx: 0.5,
    my: 0.5,
    crew: { id: 'baroni', name: 'Re di Mezzanotte', short: 'RDM', colors: kit(0x1a1222, 0xffd23f, 0x1a1222, 0xff3fa4), pattern: 'sash', stars: 5 },
    boss: { name: 'Il Barone', look: { skin: 1, hair: 3, hairStyle: 2, beard: 1 } },
    talent: { name: 'Il Barone', role: 'FWD', look: { skin: 1, hair: 3, hairStyle: 2, beard: 1 }, stats: st(1.08, 1.12, 1.05, 0.9, 1.1, 0.6), tag: 'Il re della Gabbia, ora gioca con te' },
    extra: ['score4', 'sponda'],
    before: [
      { who: 'title', text: 'FINALE\nGABBIA DI MEZZANOTTE' },
      { who: 'teresa', text: 'Diretta su RioneTV! Ci sono tutti: i Panni, i Motori, le Cassette, il Neon, i Chierichetti e gli Squali!' },
      { who: 'nonna', text: 'Sono scesa pure io con la sedia. Fate vedere a questo Barone com\'è fatto il rione.' },
      { who: 'barone', text: 'Le regole della Gabbia: sponda doppia, niente scivolate, primo a cinque. Nessuno mi ha mai segnato quattro gol qui.' },
      { who: 'mimmo', text: '{nome}, tutto quello che abbiamo imparato: i muri, le spalle, la mira, la pazienza. Stasera serve tutto.' },
      { who: 'hero', text: 'Il campetto è di chi ci gioca. Andiamo!' },
    ],
    win: [
      { who: 'title', text: 'IL RIONE\nÈ SALVO!' },
      { who: 'barone', text: '...Avevo dimenticato com\'era. Giocare con chiunque, per il gusto di farlo.' },
      { who: 'barone', text: 'I campetti restano vostri. E se mi volete... giocherei ancora, una volta ogni tanto. Con voi.' },
      { who: 'teresa', text: 'Diecimila visualizzazioni! RioneTV è la tv più vista del quartiere... e forse della città!' },
      { who: 'nonna', text: 'Bravi, uagliù. Ora salite, che la pasta è pronta. E domani si rigioca!' },
      { who: 'title', text: 'RE DEL\nRIONE!' },
    ],
    lose: [
      { who: 'barone', text: 'Ve l\'avevo detto: la Gabbia è mia.' },
      { who: 'mimmo', text: 'No. Non è finita. Il rione è ancora qui, e noi pure. Rivincita!' },
    ],
  },
];

/** L'ultimo campetto è la finale. */
export const FINAL_IDX = CAMPETTI.length - 1;

// ---------------------------------------------------------------- stato e squadra

export interface StradaMate {
  name: string;
  role: Role;
  look: PlayerDef['look'];
  stats: PlayerStats;
  /** Campetto da cui viene (-1 = amici di sempre). */
  from: number;
}

export interface StradaCaptain {
  name: string;
  number: number;
  look: PlayerDef['look'];
}

export interface StradaState {
  teamName: string;
  captain: StradaCaptain;
  kit: number;
  difficulty: Difficulty;
  /** Tre stelle per campetto: vittoria + due sfide. */
  stars: boolean[][];
  /** I quattro compagni (0 = chi sta dietro / portiere). */
  mates: StradaMate[];
  /** Talento di un campetto battuto che aspetta una risposta (indice del campetto). */
  recruit: number | null;
  /** Talenti già ingaggiati o rifiutati (indici dei campetti). */
  recruitSeen: number[];
  apps: number;
  wins: number;
  goalsFor: number;
  goalsAgainst: number;
  finished: boolean;
  /** Ultimo giorno (AAAA-MM-GG) in cui è stata vinta la sfida di quartiere. */
  dailyDone?: string;
}

export const STRADA_KITS: { name: string; colors: TeamDef['colors']; pattern: TeamDef['pattern'] }[] = [
  { name: 'CANOTTA BIANCA', colors: kit(0xf2f2f2, 0x2a7de1, 0x1d2a4a, 0xff7a1a), pattern: 'plain' },
  { name: 'ROSSO VICOLO', colors: kit(0xd8423c, 0x1a1222, 0x1a1222, 0x39e6ff), pattern: 'half' },
  { name: 'GIALLO TAXI', colors: kit(0xf2d24a, 0x1a1222, 0x1a1222, 0xff3fa4), pattern: 'stripes' },
  { name: 'VERDE PRATO', colors: kit(0x2bb673, 0xf2f2f2, 0x1d2a4a, 0xff7a1a), pattern: 'hoops' },
];

const BASE_MATES: StradaMate[] = [
  { name: 'Ciro', role: 'GK', look: { skin: 2, hair: 0, hairStyle: 0 }, stats: st(0.8, 0.65, 0.8, 0.85, 0.78, 0.88), from: -1 },
  { name: 'Mimmo', role: 'DEF', look: { skin: 1, hair: 1, hairStyle: 1 }, stats: st(0.86, 0.72, 0.85, 0.92, 0.85, 0.6), from: -1 },
  { name: 'Teresa', role: 'MID', look: { skin: 0, hair: 4, hairStyle: 2 }, stats: st(0.9, 0.78, 0.92, 0.78, 0.9, 0.6), from: -1 },
  { name: 'Gigi', role: 'MID', look: { skin: 3, hair: 3, hairStyle: 3 }, stats: st(0.88, 0.8, 0.85, 0.8, 0.86, 0.6), from: -1 },
];

export function newStrada(teamName: string, captain: StradaCaptain, kitIdx: number, difficulty: Difficulty): StradaState {
  return {
    teamName: teamName || 'Rione United',
    captain,
    kit: kitIdx,
    difficulty,
    stars: CAMPETTI.map(() => [false, false, false]),
    mates: BASE_MATES.map((m) => ({ ...m, look: { ...m.look }, stats: { ...m.stats } })),
    recruit: null,
    recruitSeen: [],
    apps: 0,
    wins: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    finished: false,
  };
}

/** Rispetto: le stelle prese in tutti i campetti. */
export function respectOf(s: StradaState): number {
  return s.stars.reduce((n, a) => n + a.filter(Boolean).length, 0);
}

export function beaten(s: StradaState, i: number): boolean {
  return !!s.stars[i]?.[0];
}

/** Si può giocare il campetto? Basta il rispetto; la finale vuole anche tutte le bande battute. */
export function unlocked(s: StradaState, i: number): boolean {
  if (respectOf(s) < CAMPETTI[i].respect) return false;
  if (i === FINAL_IDX) return CAMPETTI.slice(0, FINAL_IDX).every((_, k) => beaten(s, k));
  return true;
}

/** Crescita col rispetto: +0.012 a tutto per stella, fino a +0.2. */
export function respectBoost(s: StradaState): number {
  return Math.min(0.2, respectOf(s) * 0.012);
}

export function stradaTeam(s: StradaState): TeamDef {
  const k = STRADA_KITS[s.kit] ?? STRADA_KITS[0];
  const short = s.teamName.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
  const t = makeTeam({ id: 'strada', name: s.teamName, short, colors: { ...k.colors }, pattern: k.pattern, stars: 2 }, 5151);
  const boost = respectBoost(s);
  const grow = (x: PlayerStats): PlayerStats => {
    const o = { ...x };
    for (const key of Object.keys(o) as (keyof PlayerStats)[]) o[key] = +(o[key] + boost).toFixed(3);
    return o;
  };
  s.mates.slice(0, 4).forEach((m, i) => {
    t.players[i] = { name: m.name, number: [1, 4, 8, 7][i], role: i === 0 ? 'GK' : m.role === 'GK' ? 'DEF' : m.role, look: { ...m.look }, stats: grow(m.stats) };
  });
  t.players[4] = {
    name: s.captain.name,
    number: s.captain.number,
    role: 'FWD',
    look: { ...s.captain.look },
    stats: grow(st(0.95, 0.92, 0.88, 0.75, 0.94, 0.6)),
  };
  for (const p of t.players) if (p !== t.players[4] && p.name.toLowerCase() === s.captain.name.toLowerCase()) p.name += ' B.';
  return t;
}

function seedOf(id: string): number {
  let h = 23;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function crewTeam(s: StradaState, idx: number): TeamDef {
  const c = CAMPETTI[idx];
  const t = makeTeam(c.crew, seedOf(c.id));
  t.players[4] = { ...t.players[4], name: c.boss.name, number: 10, look: c.boss.look, stats: { ...t.players[4].stats, shot: t.players[4].stats.shot + 0.05, control: t.players[4].stats.control + 0.04 } };
  // il talento gioca con la sua banda finché non lo ingaggi
  if (c.talent.name !== c.boss.name) {
    const slot = c.talent.role === 'GK' ? 0 : c.talent.role === 'DEF' ? 1 : c.talent.role === 'MID' ? 2 : 3;
    t.players[slot] = { ...t.players[slot], name: c.talent.name, look: c.talent.look, stats: { ...c.talent.stats }, role: t.players[slot].role };
  }
  for (const p of t.players) if (p.name.toLowerCase() === s.captain.name.toLowerCase()) p.name += ' J.';
  return t;
}

export function stradaDifficulty(s: StradaState, idx: number): Difficulty {
  if (idx < 2 && s.difficulty === 'normale') return 'facile';
  if (idx < 2 && s.difficulty === 'difficile') return 'normale';
  return s.difficulty;
}

// ---------------------------------------------------------------- partite

/** Dati della partita salvati nel lancio. */
export interface StradaMatchData {
  idx: number;
  /** Regola a sorpresa della rivincita (se c'è). */
  extraRule?: StradaRule;
  replay: boolean;
}

const SURPRISE: StradaRule[] = ['sponda', 'portiere', 'meta', 'vicino', 'primo3', 'scivolate'];

/** Regola a sorpresa del giorno per la rivincita di un campetto (cambia ogni giorno, diversa dalle sue). */
export function surpriseRule(idx: number, day: string): StradaRule {
  const own = CAMPETTI[idx].rules;
  const pool = SURPRISE.filter((r) => !own.includes(r) && !(r === 'primo3' && own.includes('primo5')) && !(r === 'meta' && own.includes('vicino')) && !(r === 'vicino' && own.includes('meta')));
  const h = seedOf(day + ':' + idx);
  return pool[h % pool.length];
}

export function stradaRules(idx: number, extra?: StradaRule): StradaRule[] {
  const r = [...CAMPETTI[idx].rules];
  if (extra && !r.includes(extra)) r.push(extra);
  return r;
}

export function stradaLaunch(s: StradaState, idx: number, fixKits: (h: TeamDef, a: TeamDef) => TeamDef, day?: string): MatchLaunch {
  const c = CAMPETTI[idx];
  const replay = beaten(s, idx);
  const extraRule = replay && day ? surpriseRule(idx, day) : undefined;
  const rules = stradaRules(idx, extraRule);
  const mods = rulesMods(rules);
  const mine = stradaTeam(s);
  const opp = crewTeam(s, idx);
  const data: StradaMatchData = { idx, extraRule, replay };
  return {
    mode: 'strada',
    hudGoal: rules.map((r) => STRADA_RULES[r].name).join(' · '),
    modeData: data,
    forceSpecials: false,
    config: {
      home: mine,
      away: fixKits(mine, opp),
      pitch: PITCHES[c.pitch],
      difficulty: stradaDifficulty(s, idx),
      durationSec: c.duration,
      powerUps: false,
      goldenGoal: !!mods.firstTo,
      weather: c.weather,
      night: c.night,
      mods,
      humanTeam: 0,
    },
  };
}

export interface StradaReport {
  idx: number;
  won: boolean;
  /** Stelle prese in questa partita (indici 0..2) e quali sono nuove. */
  got: boolean[];
  fresh: boolean[];
  firstWin: boolean;
  finished: boolean;
  /** Sfida di quartiere del giorno vinta adesso: monete in premio. */
  dailyCoins: number;
  coins: number;
  captainGoals: number;
  /** Nuovo talento da ingaggiare. */
  recruit: number | null;
}

export const DAILY_COINS = 80;

export function applyStradaResult(s: StradaState, out: MatchOutcome, day: string): StradaReport {
  const md = out.launch.modeData as StradaMatchData;
  const idx = md.idx;
  const c = CAMPETTI[idx];
  const [a, b] = out.result.score;
  const won = a > b;
  const goals: StradaGoal[] = ['win', ...c.extra];
  const got = goals.map((g) => checkStradaGoal(g, out, s.captain.name));
  const fresh = got.map((x, i) => x && !s.stars[idx][i]);
  const firstWin = fresh[0];
  got.forEach((x, i) => {
    if (x) s.stars[idx][i] = true;
  });
  s.apps++;
  s.goalsFor += a;
  s.goalsAgainst += b;
  if (won) s.wins++;
  let recruit: number | null = null;
  if (firstWin && idx !== FINAL_IDX && !s.recruitSeen.includes(idx)) {
    s.recruit = idx;
    recruit = idx;
  }
  if (firstWin && idx === FINAL_IDX) {
    s.finished = true;
    // il Barone chiede di giocare con voi
    if (!s.recruitSeen.includes(idx)) {
      s.recruit = idx;
      recruit = idx;
    }
  }
  let dailyCoins = 0;
  if (won && md.replay && md.extraRule && s.dailyDone !== day) {
    s.dailyDone = day;
    dailyCoins = DAILY_COINS;
  }
  const coins = (won ? 20 + 10 * fresh.filter(Boolean).length : 5) + dailyCoins;
  const captainGoals = out.result.scorers.filter((x) => x.team === 0 && x.name === s.captain.name).length;
  return { idx, won, got, fresh, firstWin, finished: firstWin && idx === FINAL_IDX, dailyCoins, coins, captainGoals, recruit };
}

/** Ingaggia il talento in attesa al posto del compagno `slot` (0..3), oppure lo rifiuta con slot = -1. */
export function resolveRecruit(s: StradaState, slot: number): void {
  const idx = s.recruit;
  if (idx === null) return;
  s.recruit = null;
  if (!s.recruitSeen.includes(idx)) s.recruitSeen.push(idx);
  if (slot < 0 || slot > 3) return;
  const t = CAMPETTI[idx].talent;
  s.mates[slot] = { name: t.name, role: t.role, look: { ...t.look }, stats: { ...t.stats }, from: idx };
}

// ---------------------------------------------------------------- storia

export function fillStrada(text: string, s: StradaState): string {
  return text.replace(/\{nome\}/g, s.captain.name).replace(/\{squadra\}/g, s.teamName);
}

/** Frasi corte prima delle rivincite. */
export function replayLines(s: StradaState, idx: number, day: string): StradaLine[] {
  const r = surpriseRule(idx, day);
  return [
    { who: 'boss', text: `Rivincita? Va bene. Ma oggi si aggiunge una regola: ${STRADA_RULES[r].name}. ${STRADA_RULES[r].desc}` },
    { who: 'teresa', text: s.dailyDone === day ? 'La sfida di quartiere di oggi l\'abbiamo già vinta: questa è per l\'onore... e per le stelle che mancano.' : `Sfida di quartiere del giorno: se vinciamo, ${DAILY_COINS} monete!` },
  ];
}

export function stradaCast(s: StradaState, idx: number, line: StradaLine): CastMember {
  const i = Math.min(idx, FINAL_IDX);
  const mine = stradaTeam(s);
  switch (line.who) {
    case 'hero':
    case 'title':
      return { name: s.captain.name, team: mine, def: mine.players[4] };
    case 'mimmo':
      return { name: 'Mimmo', team: mine, def: { ...BASE_MATES[1], number: 4, stats: { ...BASE_MATES[1].stats } } };
    case 'teresa':
      return { name: 'Teresa · RioneTV', team: mine, def: { ...BASE_MATES[2], number: 8, stats: { ...BASE_MATES[2].stats } } };
    case 'nonna':
      return { name: 'Nonna Assunta', team: npcTeam('na', 0x8a3fd0, 0xf2f2f2, 'plain'), def: npc('Assunta', 0, { skin: 0, hair: 5, hairStyle: 2 }) };
    case 'barone': {
      const t = crewTeam(s, FINAL_IDX);
      return { name: 'Il Barone', team: t, def: t.players[4] };
    }
    case 'boss': {
      const ci = line.of ?? i;
      const t = crewTeam(s, ci);
      return { name: `${CAMPETTI[ci].boss.name} · ${CAMPETTI[ci].crew.short}`, team: t, def: t.players[4] };
    }
  }
}
