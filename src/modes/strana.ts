import { Rng } from '../sim/math';
import type { MatchMods, PitchDef, PitchId, TeamDef, Weather } from '../sim/types';
import { TEAMS } from '../data/teams';
import { PITCHES } from '../data/pitches';
import { today } from './daily';

/**
 * Partita del giorno con una regola strana: ogni giorno una regola folle diversa,
 * un avversario e un campo uguali per tutto il giorno. Vincerla dà monete e allunga la serie.
 */

export interface StranaRule {
  id: string;
  name: string;
  desc: string;
  mods?: MatchMods;
  /** Modifica del campo (porte, gravità, ghiaccio...). */
  pitch?: (p: PitchDef) => PitchDef;
  /** Campo obbligato dalla regola. */
  pitchId?: PitchId;
  durationSec?: number;
  startScore?: [number, number];
  weather?: Weather;
  night?: boolean;
  /** Barra SUPER piena all'inizio. */
  superStart?: number;
}

export const STRANE: StranaRule[] = [
  { id: 'portegiganti', name: 'PORTE GIGANTI', desc: 'Porte larghe il 60% in più: pioggia di gol!', pitch: (p) => ({ ...p, goalWidth: Math.round(p.goalWidth * 1.6) }) },
  { id: 'portemini', name: 'PORTE MINI', desc: 'Porte strettissime: ogni gol è un\'impresa.', pitch: (p) => ({ ...p, goalWidth: Math.round(p.goalWidth * 0.62) }) },
  { id: 'lunare', name: 'PALLA LUNARE', desc: 'Gravità bassissima su qualsiasi campo: pallonetti infiniti.', pitch: (p) => ({ ...p, gravity: 0.4 }) },
  { id: 'gigante', name: 'PALLONE GIGANTE', desc: 'Pallone gigante per tutta la partita: tiri bombe.', mods: { giantBall: true } },
  { id: 'lontano', name: 'DA LONTANO VALE DOPPIO', desc: 'I gol da fuori area valgono 2.', mods: { goalBonus: { long: 1 } } },
  { id: 'acrobazie', name: 'SOLO ACROBAZIE', desc: 'Gol al volo e in rovesciata valgono 3!', mods: { goalBonus: { volley: 2 } } },
  { id: 'primogol', name: 'CHI SEGNA VINCE', desc: 'Il primo gol chiude la partita.', mods: { suddenDeath: true }, durationSec: 180 },
  { id: 'rimonta', name: 'RIMONTA IMPOSSIBILE', desc: 'Si parte sotto 0-2. Ribaltala!', startScore: [0, 2], durationSec: 180, superStart: 1 },
  { id: 'ghiaccio', name: 'CAMPO DI GHIACCIO', desc: 'Si scivola ovunque e la palla non si ferma mai.', pitch: (p) => ({ ...p, playerGrip: p.playerGrip * 0.45, ballFriction: p.ballFriction * 0.55 }) },
  { id: 'fuoco', name: 'RITMO INFERNALE', desc: 'Tutti più veloci e ogni tiro è infuocato.', mods: { speedMult: 1.22, alwaysFire: true } },
  { id: 'finale', name: 'MINUTI D\'ORO', desc: 'Negli ultimi 40 secondi ogni gol vale doppio.', mods: { finalDouble: 40 } },
  { id: 'super', name: 'SUPER OVUNQUE', desc: 'Barra SUPER al triplo e supermosse cariche.', mods: { superMult: 3, specialMult: 2.5, startEnergy: 1 } },
  { id: 'nebbia', name: 'NEBBIA DI MEZZANOTTE', desc: 'Notte, nebbia fitta e vento: si vede poco!', weather: 'nebbia', night: true, pitchId: 'stadio' },
  { id: 'lampo', name: 'PARTITA LAMPO', desc: 'Solo 60 secondi, a tutta velocità.', durationSec: 60, mods: { speedMult: 1.15, staminaMult: 0 } },
];

/** Premio per la prima vittoria del giorno e bonus per ogni giorno di serie. */
export const STRANA_REWARD = 60;
export const STRANA_STREAK_BONUS = 15;

export interface StranaSave {
  /** Giorno dell'ultima partita giocata. */
  day: string;
  /** Vinta oggi. */
  won: boolean;
  tries: number;
  /** Giorni di fila con la sfida vinta e ultimo giorno vinto. */
  streak: number;
  lastWon?: string;
  /** Totale sfide vinte. */
  total: number;
}

export interface StranaToday {
  day: string;
  rule: StranaRule;
  opp: TeamDef;
  pitch: PitchDef;
  weather: Weather;
  night: boolean;
}

function seedOf(day: string): number {
  let h = 2166136261;
  for (const c of 'strana:' + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Regola, avversario e campo di un giorno (uguali per tutto il giorno). */
export function stranaFor(day = today(), homeId?: string): StranaToday {
  const rng = new Rng(seedOf(day));
  const rule = STRANE[Math.floor(rng.next() * STRANE.length)];
  const pool = TEAMS.filter((t) => t.id !== homeId);
  const opp = pool[Math.floor(rng.next() * pool.length)];
  // campi senza ostacoli strani se la regola cambia già il campo
  const ids: PitchId[] = rule.pitch ? ['stadio', 'spiaggia', 'tetto', 'montagna', 'molo', 'bolgia', 'palazzetto'] : ['stadio', 'spiaggia', 'neve', 'tetto', 'quartiere', 'piazza', 'molo', 'flipper', 'fango', 'vulcano', 'palazzetto', 'luna', 'deserto', 'bolgia'];
  const pid = rule.pitchId ?? ids[Math.floor(rng.next() * ids.length)];
  const base = PITCHES[pid];
  const pitch = rule.pitch ? rule.pitch(base) : base;
  return { day, rule, opp, pitch, weather: rule.weather ?? 'sereno', night: rule.night ?? false };
}

/** Stato della sfida, azzerato se il giorno è cambiato (la serie resta se ieri era vinta). */
export function stranaState(s: StranaSave | undefined, day = today()): StranaSave {
  const st: StranaSave = s ? { ...s } : { day, won: false, tries: 0, streak: 0, total: 0 };
  if (st.day !== day) {
    st.day = day;
    st.won = false;
    st.tries = 0;
    if (st.lastWon && st.lastWon !== prevDay(day)) st.streak = 0;
  }
  return st;
}

export function prevDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return today(dt);
}

/** Registra una partita; ritorna le monete vinte (solo la prima vittoria del giorno paga). */
export function applyStrana(s: StranaSave, won: boolean, day = today()): { coins: number; first: boolean } {
  const st = stranaState(s, day);
  Object.assign(s, st);
  s.tries++;
  if (!won || s.won) return { coins: 0, first: false };
  s.won = true;
  s.total++;
  s.streak = s.lastWon === prevDay(day) ? s.streak + 1 : 1;
  s.lastWon = day;
  return { coins: STRANA_REWARD + STRANA_STREAK_BONUS * Math.min(6, s.streak - 1), first: true };
}
