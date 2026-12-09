import { teamById } from '../data/teams';
import { Rng } from '../sim/math';
import type { PlayerDef } from '../sim/types';
import type { CareerState, CharId, Line } from './career';
import type { Headline } from './spogliatoio';

/**
 * La vita del campione nella carriera da pro di "Diventa un mito":
 * forma fisica e infortuni, il mercato di gennaio, il rivale della tua
 * generazione e le scelte fuori dal campo che cambiano la storia.
 * Tutto è facoltativo nei salvataggi vecchi: i valori mancanti si creano al volo.
 */

// ---------------------------------------------------------------- tipi

export type InjuryKind = 'lieve' | 'medio' | 'grave';

export interface ProInjury {
  kind: InjuryKind;
  name: string;
  /** Giornate che mancano al rientro. */
  left: number;
  /** Partite giocate stringendo i denti. */
  rushed: number;
  /** Fisioterapia già fatta per questo infortunio. */
  physio: boolean;
}

export type RivalStyle = 'bomber' | 'funambolo' | 'muro';

export interface ProRival {
  first: string;
  name: string;
  number: number;
  look: PlayerDef['look'];
  style: RivalStyle;
  club: string;
  /** Da -100 (amici) a 100 (nemici giurati). */
  heat: number;
  met: number;
  w: number;
  d: number;
  l: number;
  /** Gol tuoi e suoi negli scontri diretti. */
  myGoals: number;
  hisGoals: number;
  /** Gol del rivale nella stagione in corso (corsa al capocannoniere). */
  seasonGoals: number;
  bond?: 'amici' | 'nemici';
}

/** Effetti di una scelta. */
export interface Fx {
  trust?: number;
  rep?: number;
  fit?: number;
  points?: number;
  coins?: number;
  heat?: number;
  flag?: string;
  /** Trasferimento immediato (mercato di gennaio). */
  move?: string;
  salary?: number;
  /** Rischio infortunio in più per la prossima partita (0..1). */
  risk?: number;
}

export interface ChoiceOption {
  label: string;
  reply: string;
  fx: Fx;
}

export type Speaker = Exclude<CharId, 'title'>;

export interface ProChoice {
  id: string;
  title: string;
  who: Speaker;
  text: string;
  options: ChoiceOption[];
}

/** Campi della "vita" dentro ProState. */
export interface ProVita {
  /** Forma fisica 0..100 (assente = 100). */
  fitness?: number;
  injury?: ProInjury;
  /** Infortuni in carriera. */
  injuries?: number;
  rival?: ProRival;
  /** Scelta in attesa di risposta. */
  choice?: ProChoice;
  /** Segni lasciati dalle scelte (bandiera, mercenario, cuore, maestro...). */
  flags?: string[];
  /** Stagioni di fila nella stessa squadra. */
  loyalty?: number;
  /** Premio in monete per ogni gol (clausola del contratto). */
  goalBonus?: number;
  /** Rischio extra per la prossima partita, dalle scelte. */
  risk?: number;
  /** Trattativa di Max già tentata in questo mercato. */
  haggled?: boolean;
}

/** Il minimo di ProState che serve qui (evita l'import circolare dei valori). */
interface PS extends ProVita {
  season: number;
  age: number;
  club: string;
  rocco: string;
  round: number;
  reputation: number;
  salary: number;
  role: 'titolare' | 'rotazione';
  seen: string[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- forma e infortuni

export const fitnessOf = (p: ProVita) => p.fitness ?? 100;
export const FIT_TIRED = 45;

const INJURIES: Record<InjuryKind, { names: string[]; rounds: [number, number] }> = {
  lieve: { names: ['Contrattura al polpaccio', 'Distorsione alla caviglia', 'Botta alla coscia', 'Affaticamento muscolare'], rounds: [1, 1] },
  medio: { names: ['Stiramento alla coscia', 'Lesione muscolare', 'Caviglia gonfia', 'Pubalgia'], rounds: [2, 3] },
  grave: { names: ['Lesione al legamento', 'Frattura del metatarso', 'Menisco rotto'], rounds: [4, 5] },
};

export const INJURY_LABEL: Record<InjuryKind, string> = { lieve: 'INFORTUNIO LIEVE', medio: 'INFORTUNIO MEDIO', grave: 'INFORTUNIO GRAVE' };

/** Probabilità di farsi male nella prossima partita. */
export function injuryRisk(p: PS, hardGame = false): number {
  const fit = fitnessOf(p);
  let r = 0.03 + (100 - fit) * 0.0018;
  if (p.age >= 30) r += 0.015;
  if (p.age >= 33) r += 0.02;
  if (p.injury) r += 0.3; // giochi già acciaccato: rischio ricaduta
  if (hardGame) r += 0.06;
  r += p.risk ?? 0;
  return clamp(r, 0, 0.6);
}

/** Probabilità di ricaduta se giochi da infortunato. */
export const RELAPSE = 0.35;

function newInjury(rng: Rng, kindRoll: number): ProInjury {
  const kind: InjuryKind = kindRoll < 0.58 ? 'lieve' : kindRoll < 0.88 ? 'medio' : 'grave';
  const d = INJURIES[kind];
  const [a, b] = d.rounds;
  return { kind, name: d.names[Math.floor(rng.next() * d.names.length)], left: a + Math.floor(rng.next() * (b - a + 1)), rushed: 0, physio: false };
}

export interface BodyReport {
  injury?: ProInjury;
  relapse?: boolean;
  healed?: boolean;
  fitness: number;
}

/**
 * Dopo una partita giocata: cala la forma, l'infortunio avanza (o ricade
 * se hai giocato lo stesso), e si tira il dado per un infortunio nuovo.
 */
export function afterMatchBody(p: PS, seed: number, fullGame: boolean, hardGame: boolean): BodyReport {
  const rng = new Rng(seed);
  const risk = injuryRisk(p, hardGame);
  p.risk = 0;
  p.fitness = clamp(fitnessOf(p) - (fullGame ? 14 : 8) + 8, 0, 100);
  const out: BodyReport = { fitness: p.fitness };
  if (p.injury) {
    const inj = p.injury;
    if (rng.next() < RELAPSE) {
      inj.left += 2;
      inj.kind = inj.kind === 'lieve' ? 'medio' : 'grave';
      inj.name = 'Ricaduta: ' + inj.name.replace(/^Ricaduta: /, '');
      p.fitness = clamp(p.fitness - 10, 0, 100);
      out.relapse = true;
      out.injury = inj;
    } else {
      inj.left--;
      if (inj.left <= 0) {
        p.injury = undefined;
        out.healed = true;
      }
    }
    return out;
  }
  if (rng.next() < risk) {
    p.injury = newInjury(rng, rng.next());
    p.injuries = (p.injuries ?? 0) + 1;
    out.injury = p.injury;
  }
  return out;
}

/** Una giornata passata fuori (infortunio o turno di riposo). */
export function restDay(p: PS) {
  p.fitness = clamp(fitnessOf(p) + 22, 0, 100);
  if (p.injury) {
    p.injury.left--;
    if (p.injury.left <= 0) p.injury = undefined;
  }
}

export const physioCost = (inj: ProInjury) => (inj.kind === 'lieve' ? 40 : inj.kind === 'medio' ? 80 : 140);

/** Fisioterapia: una giornata in meno di stop (una volta per infortunio). */
export function physio(p: PS): boolean {
  const inj = p.injury;
  if (!inj || inj.physio) return false;
  inj.physio = true;
  inj.left--;
  p.fitness = clamp(fitnessOf(p) + 10, 0, 100);
  if (inj.left <= 0) p.injury = undefined;
  return true;
}

/** Puoi stringere i denti e giocare? Con un infortunio grave no. */
export const canRush = (p: ProVita) => !!p.injury && p.injury.kind !== 'grave';

/** Statistiche del campione toccate da stanchezza e acciacchi. */
export function bodyMod(def: PlayerDef, p: ProVita): PlayerDef {
  const fit = fitnessOf(p);
  const tired = Math.max(0, 60 - fit) * 0.0015;
  const hurt = p.injury ? 0.08 : 0;
  if (!tired && !hurt) return def;
  const s = def.stats;
  return { ...def, stats: { ...s, speed: s.speed - tired - hurt, shot: s.shot - hurt / 2, control: s.control - tired / 2 } };
}

export function injuryHeadline(name: string, inj: ProInjury, relapse: boolean): Headline {
  const N = name.toUpperCase();
  return relapse
    ? { title: `RICADUTA PER ${N}`, sub: `${inj.name} · fuori ${inj.left} giornate`, vote: 5 }
    : { title: inj.kind === 'grave' ? `TEGOLA: ${N} SI FERMA` : `${N} AI BOX`, sub: `${inj.name} · fuori ${inj.left} giornat${inj.left > 1 ? 'e' : 'a'}`, vote: 5.5 };
}

/** Racconto dell'infortunio subito dopo la partita. */
export function injuryLines(inj: ProInjury, relapse: boolean): Line[] {
  if (relapse)
    return [
      { who: 'title', text: 'RICADUTA' },
      { who: 'medico', text: 'Te l\'avevo detto, {nome}. Hai forzato e il muscolo ha ceduto di nuovo.' },
      { who: 'medico', text: `${inj.name}. Adesso ti servono ${inj.left} giornate, e stavolta mi ascolti.` },
      { who: 'hero', text: 'Va bene, dottoressa. Mi arrendo... per qualche settimana.' },
    ];
  const lines: Line[] = [
    { who: 'title', text: INJURY_LABEL[inj.kind] },
    { who: 'medico', text: `Esami fatti. ${inj.name}: sei fuori per ${inj.left} giornat${inj.left > 1 ? 'e' : 'a'}.` },
  ];
  if (inj.kind === 'grave')
    lines.push(
      { who: 'hero', text: 'Così tante? Proprio adesso...' },
      { who: 'nonno', text: 'Anche i campioni si fermano. Conta come ti rialzi, non quante volte cadi.' },
    );
  else if (inj.kind === 'medio') lines.push({ who: 'hero', text: 'Non si può fare niente per accorciare?' }, { who: 'medico', text: 'Fisioterapia, riposo... oppure giochi stringendo i denti. Ma rischi grosso.' });
  else lines.push({ who: 'hero', text: 'Solo una? Allora la prossima la gioco lo stesso.' }, { who: 'medico', text: 'Puoi, ma se forzi rischi la ricaduta. Decidi tu.' });
  return lines;
}

// ---------------------------------------------------------------- rivale

const RIVALS: { first: string; name: string; look: PlayerDef['look']; number: number }[] = [
  { first: 'Tiago', name: 'Brandi', look: { skin: 2, hair: 1, hairStyle: 1 }, number: 9 },
  { first: 'Ivan', name: 'Morra', look: { skin: 0, hair: 3, hairStyle: 3 }, number: 11 },
  { first: 'Samuel', name: 'Okoye', look: { skin: 4, hair: 0, hairStyle: 3 }, number: 7 },
  { first: 'Nikita', name: 'Volpe', look: { skin: 0, hair: 2, hairStyle: 2 }, number: 99 },
  { first: 'Elio', name: 'Sarti', look: { skin: 1, hair: 4, hairStyle: 0 }, number: 17 },
];
const STYLES: RivalStyle[] = ['bomber', 'funambolo', 'muro'];
export const STYLE_LABEL: Record<RivalStyle, string> = { bomber: 'BOMBER', funambolo: 'FUNAMBOLO', muro: 'MURO' };

function rivalClub(league: string[], avoid: string[], rng: Rng): string {
  const pool = league.filter((id) => !avoid.includes(id));
  const strong = pool.filter((id) => teamById(id).stars >= 3);
  const from = strong.length ? strong : pool;
  return from[Math.floor(rng.next() * from.length)] ?? pool[0];
}

/** Il rivale della tua generazione: un ragazzo prodigio di un'altra grande. */
export function newRival(p: PS, league: string[], heroName: string): ProRival {
  const rng = new Rng(97 + heroName.length * 13 + p.season);
  const base = RIVALS[Math.floor(rng.next() * RIVALS.length)];
  return {
    ...base,
    look: { ...base.look },
    style: STYLES[Math.floor(rng.next() * STYLES.length)],
    club: rivalClub(league, [p.club, p.rocco], rng),
    heat: 10,
    met: 0,
    w: 0,
    d: 0,
    l: 0,
    myGoals: 0,
    hisGoals: 0,
    seasonGoals: 0,
  };
}

/** Il rivale in campo: più forte col passare delle stagioni, cattivo se vi odiate. */
export function rivalDef(r: ProRival, base: PlayerDef, season: number): PlayerDef {
  const s = { ...base.stats };
  const g = Math.min(0.08, season * 0.012);
  if (r.style === 'bomber') (s.shot += 0.1 + g), (s.speed += 0.03);
  else if (r.style === 'funambolo') (s.control += 0.1 + g), (s.speed += 0.05);
  else (s.tackle += 0.1 + g), (s.pass += 0.04);
  if (r.heat >= 60) s.tackle += 0.06;
  return { ...base, name: r.name, number: r.number, look: r.look, role: r.style === 'muro' ? 'MID' : 'FWD', stats: s };
}

/** Indice del rivale nella sua squadra. */
export const RIVAL_IDX = 2;

export function heatLabel(h: number): { text: string; color: string } {
  if (h >= 80) return { text: 'NEMICI GIURATI', color: '#ff5a5a' };
  if (h >= 40) return { text: 'RIVALITÀ ACCESA', color: '#ff9a9a' };
  if (h > -20) return { text: 'SI STUDIANO', color: '#ffd23f' };
  if (h > -60) return { text: 'RISPETTO', color: '#9be37d' };
  return { text: 'AMICI', color: '#5be37d' };
}

export function addHeat(r: ProRival, d: number): 'amici' | 'nemici' | undefined {
  r.heat = clamp(r.heat + d, -100, 100);
  if (!r.bond && r.heat >= 80) return (r.bond = 'nemici');
  if (!r.bond && r.heat <= -60) return (r.bond = 'amici');
  if (r.bond === 'nemici' && r.heat <= 0) r.bond = undefined;
  if (r.bond === 'amici' && r.heat >= 20) r.bond = undefined;
  return undefined;
}

/** Il rivale cambia squadra ogni due stagioni (e se siete amici può venire da te). */
export function moveRival(p: PS, league: string[]) {
  const r = p.rival;
  if (!r) return;
  r.seasonGoals = 0;
  if (p.season % 2 !== 0) return;
  const rng = new Rng(p.season * 313 + r.name.length);
  if (r.bond === 'amici' && r.club !== p.club && rng.next() < 0.5) {
    r.club = p.club;
    return;
  }
  r.club = rivalClub(league, [r.club, p.rocco], rng);
}

/** Battute prima della partita contro (o con) il rivale. */
export function rivalBefore(p: PS, clubName: string): Line[] {
  const r = p.rival;
  if (!r) return [];
  const key = (p.season + p.round + r.met) % 3;
  const h2h = `${r.w} vittorie tue, ${r.l} sue, ${r.d} pareggi`;
  if (r.club === p.club) {
    if (p.seen.includes(`rivcomp${p.season}`)) return [];
    p.seen.push(`rivcomp${p.season}`);
    return r.bond === 'amici'
      ? [
          { who: 'rivale', text: `Sorpresa! Ho firmato con ${clubName}. Mi mancava giocare CON te invece che contro.` },
          { who: 'hero', text: '{nome} e ' + r.name + ' nella stessa squadra. Povere difese.' },
        ]
      : [
          { who: 'rivale', text: `Non fare quella faccia. Il presidente mi ha comprato. Adesso la fascia la voglio io.` },
          { who: 'hero', text: 'Prima conquistati il posto, ' + r.name + '.' },
          { who: 'mister', text: 'Voi due: o vi passate la palla, o andate in tribuna tutti e due.' },
        ];
  }
  if (r.met === 0)
    return [
      { who: 'title', text: 'IL NUOVO RIVALE' },
      { who: 'sara', text: `Occhi puntati su ${r.first} ${r.name}, il ${STYLE_LABEL[r.style].toLowerCase()} che tutti chiamano "l'erede". Dicono che sia più forte di {nome}.` },
      { who: 'rivale', text: `Così sei tu {nome}. Pensavo fossi più alto. Oggi ti faccio vedere il futuro.` },
      { who: 'hero', text: 'Il futuro può aspettare. Oggi gioco io.' },
    ];
  if (r.bond === 'nemici')
    return [
      { who: 'rivale', text: ['L\'ultima volta mi hai umiliato davanti a tutti. Oggi ti faccio male, {nome}.', 'Guardati le caviglie, campione.', 'Ti odio, lo sai? E stasera lo vedranno tutti.'][key] },
      { who: 'medico', text: `Attento: ${r.name} entra duro. Rischio di infortunio più alto, oggi.` },
      { who: 'hero', text: ['Più mi picchi, più segno.', 'Le parole le lascio a te.', 'Vieni pure.'][key] },
    ];
  if (r.bond === 'amici' || r.heat <= -40)
    return [
      { who: 'rivale', text: ['Ehi {nome}! Dopo la partita pizza insieme? Ma prima ti batto.', 'Ho visto il tuo gol di settimana scorsa. Bello. Oggi ne faccio uno più bello.', 'Il mio fratellino ha il poster di tutti e due in camera. Non deluderlo.'][key] },
      { who: 'hero', text: ['Affare fatto. Paga chi perde.', 'Vedremo, ' + r.name + '.', 'Allora giochiamo bene tutti e due.'][key] },
    ];
  return [
    { who: 'rivale', text: [`Siamo a ${h2h}. Oggi cambio i numeri.`, `${r.seasonGoals} gol in stagione per me. E tu?`, 'La gente viene allo stadio per vedere me, sai?'][key] },
    { who: 'hero', text: ['I numeri li fa il campo.', 'Abbastanza da batterti.', 'Allora oggi le facciamo vedere qualcosa di bello.'][key] },
  ];
}

/** Scelta di fine partita contro il rivale. */
export function rivalChoice(p: PS, res: 'w' | 'd' | 'l'): ProChoice | undefined {
  const r = p.rival;
  if (!r || r.club === p.club) return undefined;
  const text =
    res === 'w'
      ? `${r.name} ti viene incontro a fine partita, rosso in faccia. Ha perso e lo sa tutto lo stadio.`
      : res === 'l'
        ? `${r.name} esulta sotto la tua curva, poi si gira verso di te e ride.`
        : `Pareggio. ${r.name} ti passa accanto negli spogliatoi e si ferma.`;
  const options: ChoiceOption[] = [
    { label: 'STRINGIGLI LA MANO', reply: `${r.name} esita... poi stringe. "Sei forte, {nome}. Non dirlo a nessuno."`, fx: { heat: -22, trust: 2 } },
    { label: 'PROVOCALO', reply: res === 'l' ? '"Goditela, è l\'ultima." Le telecamere riprendono tutto. Domani sei in prima pagina.' : '"Torna quando sarai cresciuto." Le telecamere riprendono tutto. Domani sei in prima pagina.', fx: { heat: 28, rep: 2, trust: -3 } },
  ];
  if (r.heat < 40) options.push({ label: 'SCAMBIA LA MAGLIA', reply: `Vi scambiate la maglia. Quella di ${r.name} finisce in camera tua, vicino al pallone del nonno.`, fx: { heat: -30, rep: 1, flag: 'maglia' } });
  else options.push({ label: 'IGNORALO', reply: 'Tiri dritto senza guardarlo. Lui ti urla dietro qualcosa. Lo stadio fischia.', fx: { heat: 6, fit: 4 } });
  return { id: `riv${p.season}.${p.round}`, title: 'FACCIA A FACCIA', who: 'rivale', text, options };
}

/** Quando il rivale diventa amico o nemico per sempre. */
export function bondLines(r: ProRival): Line[] {
  return r.bond === 'amici'
    ? [
        { who: 'title', text: 'DA RIVALI AD AMICI' },
        { who: 'rivale', text: 'Ti devo dire una cosa, {nome}. Quando ero piccolo avevo la tua figurina attaccata al letto.' },
        { who: 'hero', text: 'E tutte quelle frasi in conferenza stampa?' },
        { who: 'rivale', text: 'Teatro. Ai giornalisti piace. Ma in campo voglio battere te, perché sei il migliore.' },
      ]
    : [
        { who: 'title', text: 'NEMICI GIURATI' },
        { who: 'sara', text: `Ormai è guerra aperta tra {nome} e ${r.name}. Il prossimo scontro diretto vale più di una finale.` },
        { who: 'rivale', text: 'Non ci sarà mai pace tra noi due, {nome}. Mai.' },
      ];
}

// ---------------------------------------------------------------- mercato di gennaio

/** Offerta a metà stagione da una grande: accetti, resti o alzi il prezzo. */
export function januaryChoice(p: PS, league: string[]): ProChoice | undefined {
  const mineStars = teamById(p.club).stars;
  const rng = new Rng(p.season * 811 + Math.round(p.reputation));
  const pool = league.filter((id) => id !== p.club && teamById(id).stars >= Math.min(5, mineStars));
  if (!pool.length) return undefined;
  const club = pool[Math.floor(rng.next() * pool.length)];
  const t = teamById(club);
  const salary = Math.round(p.salary * 1.5 + t.stars * 3);
  const rivalThere = p.rival?.club === club;
  const roccoThere = p.rocco === club;
  return {
    id: `gennaio${p.season}`,
    title: 'MERCATO DI GENNAIO',
    who: 'max',
    text: `Ferma tutto, {nome}! ${t.name} ti vuole SUBITO: ${salary} monete a partita invece di ${p.salary}.${rivalThere ? ` Lì gioca ${p.rival!.name}...` : roccoThere ? ' E lì c\'è Rocco.' : ''} Ma se parti a metà stagione i tifosi non te lo perdonano.`,
    options: [
      { label: `FIRMA CON ${t.name.toUpperCase()}`, reply: `Contratto firmato. Il presidente di ${t.name} ti consegna la maglia. Dalla vecchia curva arrivano i fischi.`, fx: { move: club, salary, rep: 4, flag: 'mercenario' } },
      { label: 'RESTO QUI', reply: 'La notizia fa il giro della città: "Resto per i miei tifosi". Il mister ti abbraccia davanti a tutti.', fx: { trust: 12, rep: 2, flag: 'bandiera' } },
      { label: 'ALZA IL PREZZO', reply: 'Max usa l\'offerta per farti alzare l\'ingaggio. Il presidente paga, ma il mister storce il naso.', fx: { salary: p.salary + 6, trust: -6 } },
    ],
  };
}

// ---------------------------------------------------------------- scelte fuori dal campo

const DILEMMAS: ((p: PS) => ProChoice)[] = [
  () => ({
    id: 'festa',
    title: 'LA FESTA DEL PRESIDENTE',
    who: 'max',
    text: 'Il presidente fa una festa stasera: sponsor, televisioni, gente importante. Domani però si gioca.',
    options: [
      { label: 'VADO ALLA FESTA', reply: 'Foto con tutti, sorrisi, flash. Torni a casa alle tre. Le gambe domani se ne ricorderanno.', fx: { rep: 3, fit: -20, coins: 30 } },
      { label: 'A LETTO PRESTO', reply: 'Tisana e a letto alle dieci. Il preparatore atletico approva.', fx: { fit: 12, trust: 2 } },
    ],
  }),
  () => ({
    id: 'extra',
    title: 'ALLENAMENTO EXTRA',
    who: 'mister',
    text: 'Il preparatore resta al campo anche stasera. Doppia seduta per chi vuole migliorare. Ma sei già stanco.',
    options: [
      { label: 'DOPPIA SEDUTA', reply: 'Due ore in più di scatti e tiri. Migliori, ma il corpo protesta.', fx: { points: 1, fit: -15, risk: 0.04 } },
      { label: 'PISCINA E MASSAGGI', reply: 'Recupero attivo. I muscoli ringraziano.', fx: { fit: 15 } },
    ],
  }),
  () => ({
    id: 'ospedale',
    title: 'IL REPARTO PEDIATRICO',
    who: 'sara',
    text: 'L\'ospedale dei bambini chiede una visita a sorpresa. Niente telecamere, solo un paio d\'ore. Domani però c\'è la rifinitura.',
    options: [
      { label: 'CI VADO', reply: 'Firmi gessi, regali maglie, giochi a calcio-balilla. Un bambino ti fa promettere un gol.', fx: { rep: 3, flag: 'cuore', fit: -5 } },
      { label: 'MANDO UNA MAGLIA', reply: 'Mandi una maglia autografata. Gentile, ma non è la stessa cosa.', fx: { rep: 1 } },
    ],
  }),
  () => ({
    id: 'intervista',
    title: 'DOMANDA SCOMODA',
    who: 'sara',
    text: 'Diretta di Radio Pixel. "{nome}, si dice che il mister non ti capisca. È vero?"',
    options: [
      { label: 'DIFENDI IL MISTER', reply: '"Il mister è il primo a credere in me." Il mister ascolta la radio in macchina e sorride.', fx: { trust: 8 } },
      { label: 'VOGLIO PIÙ SPAZIO', reply: '"Merito di più." Titolone in prima pagina. Il mister non ti saluta per due giorni.', fx: { trust: -9, rep: 3 } },
    ],
  }),
  () => ({
    id: 'spot',
    title: 'LO SPOT',
    who: 'max',
    text: 'Una bibita energetica ti offre uno spot. Sono tante monete, ma le riprese sono il giorno della rifinitura.',
    options: [
      { label: 'FACCIAMO LO SPOT', reply: 'Ti fanno saltare sul trampolino con la lattina in mano per sei ore. Ottimo cachet.', fx: { coins: 120, trust: -4, fit: -6 } },
      { label: 'PRIMA IL CAMPO', reply: 'Max sbuffa. Il mister annota il tuo nome sul taccuino, con un cuoricino.', fx: { trust: 5 } },
    ],
  }),
  () => ({
    id: 'giovane',
    title: 'IL RAGAZZO DEL VIVAIO',
    who: 'mister',
    text: 'C\'è un ragazzino della Primavera che ti segue ovunque. Vuole imparare il tuo tiro. Ti costa fatica dopo gli allenamenti.',
    options: [
      { label: 'GLI INSEGNO', reply: 'Mezz\'ora al giorno a tirare in porta insieme. Il ragazzo migliora. E anche tu.', fx: { flag: 'maestro', fit: -6, points: 1 } },
      { label: 'NON HO TEMPO', reply: 'Il ragazzo abbassa la testa e torna dagli altri.', fx: { fit: 4 } },
    ],
  }),
  (p) => ({
    id: 'rocco',
    title: 'TELEFONATA DI ROCCO',
    who: 'rocco',
    text: p.club === p.rocco ? 'Stasera i ragazzi del campetto ci sfidano a una partitella. Io ci vado. Vieni o hai paura di farti male?' : 'Ehi. Stasera partitella al vecchio campetto, come ai tempi. Senza telecamere. Ci stai?',
    options: [
      { label: 'CI STO', reply: 'Due ore di calcio vero, senza arbitro. Vinci 10-9 all\'ultimo tiro. Torni a casa con un sorriso enorme e qualche livido.', fx: { rep: 1, fit: -8, risk: 0.03, flag: 'campetto' } },
      { label: 'MEGLIO DI NO', reply: '"Sei diventato una star, eh?" Rocco riattacca ridendo. Forse.', fx: { fit: 6 } },
    ],
  }),
];

/** A volte, dopo una giornata, arriva una scelta fuori dal campo. */
export function lifeChoice(p: PS): ProChoice | undefined {
  if (![1, 4, 6].includes(p.round)) return undefined;
  const k = (p.season * 5 + p.round * 3) % DILEMMAS.length;
  for (let i = 0; i < DILEMMAS.length; i++) {
    const ch = DILEMMAS[(k + i) % DILEMMAS.length](p);
    const id = `scelta:${ch.id}`;
    // ogni scelta torna al massimo una volta ogni tre stagioni
    const last = p.seen.filter((s) => s.startsWith(id + ':')).map((s) => Number(s.split(':')[2]));
    if (last.some((s) => p.season - s < 3)) continue;
    p.seen.push(`${id}:${p.season}`);
    return { ...ch, id: `${ch.id}${p.season}.${p.round}` };
  }
  return undefined;
}

/** Applica la scelta: restituisce le monete guadagnate (da aggiungere ai progressi). */
export function applyFx(c: CareerState, p: PS, fx: Fx): number {
  if (fx.trust) c.trust = clamp((c.trust ?? 60) + fx.trust, 0, 100);
  if (fx.rep) p.reputation = Math.min(120, p.reputation + fx.rep);
  if (fx.fit) p.fitness = clamp(fitnessOf(p) + fx.fit, 0, 100);
  if (fx.points) c.points += fx.points;
  if (fx.risk) p.risk = (p.risk ?? 0) + fx.risk;
  if (fx.flag) (p.flags = p.flags ?? []).push(fx.flag);
  if (fx.heat && p.rival) addHeat(p.rival, fx.heat);
  if (fx.move) {
    p.club = fx.move;
    p.loyalty = 0;
    c.trust = 55;
    p.role = 'titolare';
  }
  if (fx.salary) p.salary = fx.salary;
  return fx.coins ?? 0;
}

export const flagCount = (p: ProVita, f: string) => (p.flags ?? []).filter((x) => x === f).length;

/** Quante stagioni hai fatto nella stessa squadra (bandiera). */
export function isFlagBearer(p: PS): boolean {
  return (p.loyalty ?? 0) >= 4 || flagCount(p, 'bandiera') >= 2;
}

// ---------------------------------------------------------------- mercato estivo

/** Max tratta le offerte: alcune salgono, qualcuna salta. */
export function haggle<T extends { club: string; salary: number; renew?: boolean; goalBonus?: number }>(p: PS, offers: T[]): { offers: T[]; text: string } {
  const rng = new Rng(p.season * 271 + Math.round(p.reputation * 3));
  const out: T[] = [];
  let up = 0;
  let lost = 0;
  for (const o of offers) {
    const roll = rng.next();
    if (!o.renew && roll < 0.28 && offers.length > 2) {
      lost++;
      continue;
    }
    if (roll < 0.75) {
      up++;
      out.push({ ...o, salary: Math.round(o.salary * 1.25), goalBonus: (o.goalBonus ?? 0) + (roll < 0.4 ? 3 : 0) });
    } else out.push(o);
  }
  p.haggled = true;
  const text = lost ? `Max ha alzato ${up} offert${up === 1 ? 'a' : 'e'}, ma ${lost} squadr${lost === 1 ? 'a si è stufata e ha' : 'e si sono stufate e hanno'} ritirato l'offerta.` : `Max ha alzato ${up} offert${up === 1 ? 'a' : 'e'} su ${offers.length}. Il dieci per cento sale anche per lui.`;
  return { offers: out, text };
}

// ---------------------------------------------------------------- addio

/** Le scelte della carriera nel discorso d'addio. */
export function vitaRetireLines(p: PS, clubName: string): Line[] {
  const lines: Line[] = [];
  if (isFlagBearer(p)) lines.push({ who: 'sara', text: `${clubName} ritira la maglia numero {numero}. Nessuno la indosserà più: {nome} è stato una bandiera.` });
  else if (flagCount(p, 'mercenario') >= 2) lines.push({ who: 'max', text: 'Tante squadre, tanti contratti, tante monete. Il mio dieci per cento ti ringrazia, {nome}.' });
  const r = p.rival;
  if (r) {
    if (r.bond === 'amici' || r.heat <= -40) lines.push({ who: 'rivale', text: `Senza di te in campo non sarà più lo stesso, {nome}. ${r.w + r.d + r.l} sfide e un'amicizia vera. Grazie.` });
    else if (r.bond === 'nemici' || r.heat >= 60) lines.push({ who: 'rivale', text: `Non verrò alla tua festa d'addio. Però... ${r.w} vittorie contro di me. Va bene, eri forte.` });
    else lines.push({ who: 'rivale', text: `${r.w} a ${r.l} negli scontri diretti. Mi devi la rivincita, {nome}.` });
  }
  if (flagCount(p, 'maestro')) lines.push({ who: 'mister', text: 'Il ragazzino del vivaio che allenavi? Oggi è titolare. Indossa il tuo numero.' });
  if (flagCount(p, 'cuore')) lines.push({ who: 'sara', text: 'Fuori dallo stadio ci sono i bambini dell\'ospedale, cresciuti. Hanno uno striscione: "GRAZIE CAPITANO".' });
  if ((p.injuries ?? 0) >= 3) lines.push({ who: 'medico', text: `${p.injuries} infortuni e sei sempre tornato in campo. In trent'anni di medicina non ho mai visto una testa così dura.` });
  return lines;
}

/** Facile da controllare nei test e nell'interfaccia. */
export function rivalRecord(r: ProRival): string {
  return `${r.w}V ${r.d}N ${r.l}P · gol ${r.myGoals}-${r.hisGoals}`;
}

export { clamp as clampVita };
