/**
 * File di personalizzazione: l'utente cambia nomi di squadre e calciatori,
 * sigle, colori, stelle e statistiche con un file JSON che importa nel gioco.
 *
 * - `exportTemplate()` scrive il file con tutti i dati attuali (da modificare).
 * - `parseCustomFile()` lo legge e lo controlla: con un errore il file viene
 *   rifiutato tutto, con un messaggio chiaro, e il gioco resta com'era.
 * - Si salvano solo i campi DIVERSI dall'originale: reimportare il modello
 *   senza toccarlo non cambia niente (nemmeno la crescita in Leggenda).
 * - `activateCustom()` rimette i dati originali e ci applica sopra le modifiche.
 */
import type { PlayerDef, Role, TeamDef } from '../sim/types';
import type { Face, HairStyle } from '../modes/leggenda';
import { BEARDS, HAIR, HAIR_STYLES, SHOE, SKIN, lookHair, lookSkin } from '../gfx/palette';
import { FAMOUS_EU, FAMOUS_IT, FAMOUS_PROV, TEAMS, type TeamSeed } from './teams';
import { CLUB_SEEDS } from '../modes/manager';
import { NATIONS } from './nations';
import { CAST, EPISODES, heroBase, rivalBase } from '../modes/leggendaStory';
import type { LgPlayer } from '../modes/leggenda';
import { rebuildStarCards } from '../modes/leggendaStelle';
import { rebuildAlbum } from '../modes/album';
import {
  LG_STAT_KEYS,
  STAT_KEYS,
  emptyDiff,
  applyPlayerOv,
  setActiveDiff,
  applyFaceOv,
  type CustomDiff,
  type FaceOv,
  type LookOv,
  type LgPlayerOv,
  type LgStatKey,
  type PlayerOv,
  type StatKey,
  type TeamOv,
} from './overrides';

export const FORMAT_ID = 'pixel-calcio-personalizza';
/** 2: rose da 11 ("giocatori11") e file che si aggiungono ("aggiungi"). I file della versione 1 si leggono ancora. */
export const FORMAT_VERSION = 2;
export const CUSTOM_KEY = 'pixel-calcio-arcade:personalizza';
const MAX_FILE = 1_000_000;

// ---------------------------------------------------------------- limiti

export const LIMITS = {
  teamName: 28,
  short: [2, 4] as const,
  playerName: 16,
  stat: [30, 99] as const,
  lgStat: [1, 12] as const,
  lgEnergy: [50, 250] as const,
  number: [1, 99] as const,
  stars: [1, 5] as const,
};

/** Statistica interna (0.5..1.2) ↔ valore del file (come nelle figurine: 1.0 = 80). */
export const STAT_SCALE = 80;
const toFile = (v: number) => Math.round(v * STAT_SCALE);

const STAT_LABEL: Record<StatKey, string> = {
  speed: 'velocita',
  shot: 'tiro',
  pass: 'passaggio',
  tackle: 'contrasto',
  control: 'controllo',
  keeping: 'parate',
};
const LG_LABEL: Record<LgStatKey, string> = {
  drb: 'dribbling',
  pas: 'passaggio',
  sht: 'tiro',
  tck: 'contrasto',
  blk: 'blocco',
  gk: 'parate',
  sta: 'energia',
};
const ROLE_LABEL: Record<Role, string> = { GK: 'POR', DEF: 'DIF', MID: 'CEN', FWD: 'ATT' };
const PATTERN_LABEL: Record<TeamDef['pattern'], string> = {
  plain: 'unita',
  stripes: 'righe',
  hoops: 'cerchi',
  half: 'meta',
  sash: 'fascia',
};
const PATTERN_FROM = Object.fromEntries(Object.entries(PATTERN_LABEL).map(([k, v]) => [v, k])) as Record<string, TeamDef['pattern']>;
type ColorKey = keyof TeamDef['colors'];
const COLOR_LABEL: Record<ColorKey, string> = {
  shirt: 'maglia',
  shirt2: 'maglia2',
  shorts: 'pantaloncini',
  socks: 'calzettoni',
  gk: 'portiere',
};

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

// ---------------------------------------------------------------- aspetto

/** Toni di pelle con un nome (oltre a "#RRGGBB"). */
const SKIN_NAMES: Record<string, number> = {
  'molto chiara': SKIN[0],
  chiara: SKIN[1],
  olivastra: SKIN[2],
  scura: SKIN[3],
  'molto scura': SKIN[4],
};
/** Colori di capelli con un nome (oltre a "#RRGGBB"). */
const HAIR_NAMES: Record<string, number> = {
  'castano scuro': HAIR[0],
  castano: HAIR[1],
  biondo: HAIR[2],
  nero: HAIR[3],
  rosso: HAIR[4],
  bianco: HAIR[5],
  grigio: 0x8a8a92,
  platino: 0xf0eedc,
};
const EYE_NAMES: Record<string, number> = { marroni: 0x5a3a20, azzurri: 0x3a8ae0, verdi: 0x3fae5a, grigi: 0x7a7f9a, neri: 0x2a1c14 };
const LG_STYLES: HairStyle[] = ['punte', 'ciuffo', 'lunghi', 'corti', 'cresta', 'raccolti', 'brizzolati', 'ricci', 'rasati'];
const LOOK_KEYS = ['pelle', 'capelli', 'taglio', 'barba', 'scarpe'];
const LG_FACE_KEYS = ['pelle', 'capelli', 'taglio', 'occhi', 'barba', 'occhiali', 'fascia'];
const norm = (v: string) => v.trim().toLowerCase().replace(/[àá]/g, 'a').replace(/[èé]/g, 'e').replace(/[ìí]/g, 'i').replace(/\s+/g, ' ');

// ---------------------------------------------------------------- dati originali

interface TeamSnap {
  name: string;
  short: string;
  stars: number;
  colors: TeamDef['colors'];
  pattern: TeamDef['pattern'];
  players?: PlayerDef[];
  /** I sei in più dell'11 contro 11. */
  extra?: PlayerDef[];
}

const clonePlayers = (ps: PlayerDef[]) => ps.map((p) => ({ ...p, stats: { ...p.stats }, look: { ...p.look }, skills: p.skills ? [...p.skills] : undefined }));

/** Squadre selezionabili (con giocatori fissi). */
const ORIG_TEAMS = new Map<string, TeamSnap>(
  TEAMS.map((t) => [t.id, { name: t.name, short: t.short, stars: t.stars, colors: { ...t.colors }, pattern: t.pattern, players: clonePlayers(t.players), extra: clonePlayers(t.extra ?? []) }]),
);

/** Tutti i "semi" di squadra (Manager, Coppa d'Europa): stesso id = stessa squadra. */
const ALL_SEEDS: TeamSeed[] = [...CLUB_SEEDS.flat(), ...FAMOUS_IT, ...FAMOUS_PROV, ...FAMOUS_EU, ...NATIONS];
const NATION_IDS = new Set(NATIONS.map((n) => n.id));
const ORIG_SEEDS = new Map<TeamSeed, TeamSnap>(ALL_SEEDS.map((s) => [s, { name: s.name, short: s.short, stars: s.stars, colors: { ...s.colors }, pattern: s.pattern }]));
const SEED_IDS = new Set(ALL_SEEDS.map((s) => s.id));
/** Club che esistono solo nel Manager / Coppa d'Europa. */
const MANAGER_ONLY: TeamSeed[] = [];
{
  const seen = new Set<string>();
  for (const s of ALL_SEEDS) {
    if (ORIG_TEAMS.has(s.id) || seen.has(s.id) || NATION_IDS.has(s.id)) continue;
    seen.add(s.id);
    MANAGER_ONLY.push(s);
  }
}

interface LgDefault {
  id: string;
  name: string;
  castName?: string;
  num: number;
  role: Role;
  stats: Record<LgStatKey, number>;
  team: string;
  face: Face;
}

const lgPower = (p: LgPlayer) => p.drb + p.pas + p.sht + p.tck + p.blk + p.gk;

/** Leggenda: ogni personaggio nella sua versione più forte, ogni squadra col suo nome. */
function leggendaDefaults() {
  const players = new Map<string, { p: LgPlayer; team: string }>();
  const teams = new Map<string, { name: string; short: string }>();
  for (let ep = 0; ep < EPISODES.length; ep++) {
    for (const t of [heroBase(ep), rivalBase(ep)]) {
      if (!teams.has(t.id)) teams.set(t.id, { name: t.name, short: t.short });
      for (const p of t.players) {
        const prev = players.get(p.id);
        if (!prev || lgPower(p) > lgPower(prev.p)) players.set(p.id, { p, team: prev?.team ?? t.name });
      }
    }
  }
  const out: LgDefault[] = [...players.values()].map(({ p, team }) => ({
    id: p.id,
    name: p.name,
    castName: CAST[p.id]?.name,
    num: p.num,
    role: p.role,
    stats: Object.fromEntries(LG_STAT_KEYS.map((k) => [k, k === 'sta' ? Math.round(p[k]) : Math.round(p[k] * 10) / 10])) as Record<LgStatKey, number>,
    team,
    face: { ...p.face },
  }));
  return { players: out, teams };
}
const LG = leggendaDefaults();
const LG_BY_ID = new Map(LG.players.map((p) => [p.id, p]));
const ORIG_CAST = new Map(Object.entries(CAST).map(([k, v]) => [k, v.name]));
/** Volti originali dei ritratti: i personaggi in campo usano lo stesso oggetto, si ripristina sul posto. */
const ORIG_FACE = new Map(Object.entries(CAST).map(([k, v]) => [k, { ...v.face }]));

function restoreFace(target: Face, src: Face) {
  for (const k of Object.keys(target) as (keyof Face)[]) delete target[k];
  Object.assign(target, src);
}

// ---------------------------------------------------------------- applicazione

/** Rimette i dati originali e applica le modifiche (null = solo ripristino). */
export function activateCustom(diff: CustomDiff | null) {
  // 1. originali
  for (const t of TEAMS) {
    const o = ORIG_TEAMS.get(t.id)!;
    t.name = o.name;
    t.short = o.short;
    t.stars = o.stars;
    t.colors = { ...o.colors };
    t.pattern = o.pattern;
    t.players = clonePlayers(o.players!);
    t.extra = clonePlayers(o.extra!);
  }
  for (const [s, o] of ORIG_SEEDS) {
    s.name = o.name;
    s.short = o.short;
    s.stars = o.stars;
    s.colors = { ...o.colors };
    s.pattern = o.pattern;
  }
  for (const [k, name] of ORIG_CAST) CAST[k].name = name;
  for (const [k, f] of ORIG_FACE) restoreFace(CAST[k].face, f);

  // 2. modifiche
  const d = diff ?? emptyDiff();
  const head = (x: { name: string; short: string; stars: number; colors: TeamDef['colors']; pattern: TeamDef['pattern'] }, ov: TeamOv) => {
    if (ov.name !== undefined) x.name = ov.name;
    if (ov.short !== undefined) x.short = ov.short;
    if (ov.stars !== undefined) x.stars = ov.stars;
    if (ov.colors) x.colors = { ...x.colors, ...ov.colors };
    if (ov.pattern) x.pattern = ov.pattern;
  };
  for (const t of TEAMS) {
    const ov = d.teams[t.id];
    if (!ov) continue;
    head(t, ov);
    t.players = t.players.map((p, i) => applyPlayerOv(p, ov.players?.[i]));
    t.extra = t.extra!.map((p, i) => applyPlayerOv(p, ov.extra?.[i]));
  }
  for (const s of ALL_SEEDS) {
    const ov = d.teams[s.id];
    if (ov) head(s, ov);
  }
  for (const [id, po] of Object.entries(d.lgPlayers)) {
    if (po.castName && CAST[id]) CAST[id].name = po.castName;
    if (po.face && CAST[id]) restoreFace(CAST[id].face, applyFaceOv({ ...CAST[id].face }, po.face));
  }
  setActiveDiff(diff);

  // 3. dati derivati (carte Leggenda, album)
  rebuildStarCards();
  rebuildAlbum();
}

// ---------------------------------------------------------------- modello da esportare

const ISTRUZIONI = [
  'Modifica i valori tra virgolette o i numeri, poi IMPORTA il file nel gioco (menu PERSONALIZZA).',
  'Puoi cancellare squadre, giocatori o campi che non vuoi cambiare: restano come nel gioco originale.',
  'Squadre e giocatori si riconoscono da "id" (non cambiarlo) e dalla posizione nella lista "giocatori".',
  'giocatori: i cinque titolari. giocatori11: i sei che si aggiungono nelle partite a 11 contro 11 (3 difensori, 2 centrocampisti, 1 attaccante).',
  'Se scrivi "aggiungi": true in cima, il file si somma alle modifiche già caricate invece di sostituirle.',
  'Il ruolo è solo un promemoria: non si può cambiare.',
  `Statistiche squadre: da ${LIMITS.stat[0]} a ${LIMITS.stat[1]} (80 = buono, 90 = campione). Stelle da 1 a 5. Numero di maglia da 1 a 99.`,
  `Sigla: da ${LIMITS.short[0]} a ${LIMITS.short[1]} lettere. Nome squadra max ${LIMITS.teamName} caratteri, nome giocatore max ${LIMITS.playerName}.`,
  'Colori nel formato "#RRGGBB" (es. "#ff0000" = rosso). Disegno maglia: unita, righe, cerchi, meta, fascia.',
  'squadreManager: club che si incontrano solo nel Manager e nella Coppa d\'Europa (i loro giocatori cambiano ogni stagione).',
  'nazionali: le squadre del Mondiale. Si cambiano nome, sigla, stelle, colori e disegno della maglia.',
  `leggenda: squadre e personaggi della Leggenda del Pallone. Statistiche da ${LIMITS.lgStat[0]} a ${LIMITS.lgStat[1]} (anche con la virgola, es. 8.5), energia da ${LIMITS.lgEnergy[0]} a ${LIMITS.lgEnergy[1]}. "nomeDialoghi" è il nome nei fumetti della storia.`,
  'In Leggenda una statistica cambiata vale in tutti gli episodi; quelle lasciate uguali continuano a crescere come prima.',
  `"aspetto" di ogni giocatore: pelle, capelli e scarpe con un colore "#RRGGBB" (o un nome: pelle ${Object.keys(SKIN_NAMES).join(', ')}; capelli ${Object.keys(HAIR_NAMES).join(', ')}). Taglio: ${HAIR_STYLES.join(', ')}. Barba: ${BEARDS.join(', ')}.`,
  `"aspetto" nella Leggenda: pelle, capelli, occhi ("#RRGGBB" o un nome; occhi ${Object.keys(EYE_NAMES).join(', ')}), taglio (${LG_STYLES.join(', ')}), barba e occhiali (si/no), fascia sulla fronte ("no" o un colore). Cambia ritratto e giocatore in campo.`,
  'Pantaloncini e calzettoni sono uguali per tutta la squadra: si cambiano in "colori" della squadra.',
];

function teamHead(x: TeamSnap & { id: string }) {
  return {
    id: x.id,
    nome: x.name,
    sigla: x.short,
    stelle: x.stars,
    colori: Object.fromEntries((Object.keys(COLOR_LABEL) as ColorKey[]).map((k) => [COLOR_LABEL[k], hex(x.colors[k])])),
    disegno: PATTERN_LABEL[x.pattern],
  };
}

function lookOut(l: PlayerDef['look']) {
  return {
    pelle: hex(lookSkin(l)),
    capelli: hex(lookHair(l)),
    taglio: HAIR_STYLES[l.hairStyle] ?? HAIR_STYLES[0],
    barba: BEARDS[l.beard ?? 0] ?? BEARDS[0],
    scarpe: hex(l.boots ?? SHOE),
  };
}

function playerOut(p: PlayerDef) {
  return {
    nome: p.name,
    numero: p.number,
    ruolo: ROLE_LABEL[p.role],
    ...Object.fromEntries(STAT_KEYS.map((k) => [STAT_LABEL[k], toFile(p.stats[k])])),
    aspetto: lookOut(p.look),
  };
}

function faceOut(f: Face) {
  return {
    pelle: hex(f.skinRgb ?? SKIN[Math.max(0, Math.min(SKIN.length - 1, f.skin))]),
    capelli: hex(f.hair),
    taglio: f.style,
    occhi: hex(f.eyes),
    barba: f.beard ? 'si' : 'no',
    occhiali: f.glasses ? 'si' : 'no',
    fascia: f.band !== undefined ? hex(f.band) : 'no',
  };
}

/** Il file con tutti i dati attuali (personalizzazioni comprese), da scaricare e modificare. */
export function exportTemplate(): object {
  const lgCur = new Map<string, LgDefault>(LG.players.map((p) => [p.id, { ...p, stats: { ...p.stats } }]));
  const cur = currentDiff();
  if (cur) {
    for (const [id, po] of Object.entries(cur.lgPlayers)) {
      const p = lgCur.get(id);
      if (!p) continue;
      if (po.name !== undefined) p.name = po.name;
      if (po.castName !== undefined) p.castName = po.castName;
      if (po.num !== undefined) p.num = po.num;
      Object.assign(p.stats, po.stats ?? {});
      p.face = applyFaceOv(p.face, po.face);
    }
  }
  return {
    formato: FORMAT_ID,
    versione: FORMAT_VERSION,
    _istruzioni: ISTRUZIONI,
    squadre: TEAMS.map((t) => ({ ...teamHead(t), giocatori: t.players.map(playerOut), giocatori11: (t.extra ?? []).map(playerOut) })),
    squadreManager: MANAGER_ONLY.map((s) => teamHead(s)),
    nazionali: NATIONS.map((s) => teamHead(s)),
    leggenda: {
      squadre: [...LG.teams.entries()].map(([id, t]) => {
        const ov = cur?.lgTeams[id];
        return { id, nome: ov?.name ?? t.name, sigla: ov?.short ?? t.short };
      }),
      giocatori: [...lgCur.values()].map((p) => ({
        id: p.id,
        nome: p.name,
        ...(p.castName !== undefined ? { nomeDialoghi: p.castName } : {}),
        numero: p.num,
        ruolo: ROLE_LABEL[p.role],
        squadra: p.team,
        ...Object.fromEntries(LG_STAT_KEYS.map((k) => [LG_LABEL[k], p.stats[k]])),
        aspetto: faceOut(p.face),
      })),
    },
  };
}

export function exportTemplateText(): string {
  return JSON.stringify(exportTemplate(), null, 2);
}

// ---------------------------------------------------------------- lettura e controllo

export interface ParseResult {
  ok: boolean;
  /** Errori: il file non viene caricato. */
  errors: string[];
  /** Avvisi: parti ignorate, il resto viene caricato. */
  warnings: string[];
  diff?: CustomDiff;
  /** Il file si somma alla personalizzazione attiva invece di sostituirla ("aggiungi": true). */
  add?: boolean;
  /** Quante cose cambiano. */
  summary?: { teams: number; players: number; leggenda: number };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Toglie le virgole in più prima di } o ] (errore comune scrivendo a mano), fuori dalle stringhe. */
function stripTrailingCommas(text: string): string {
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') {
        out += text[i + 1] ?? '';
        i++;
      } else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    if (c === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === '}' || text[j] === ']') continue;
    }
    out += c;
  }
  return out;
}

function lineCol(text: string, pos: number): string {
  const before = text.slice(0, pos);
  const line = before.split('\n').length;
  const col = pos - before.lastIndexOf('\n');
  return `riga ${line}, colonna ${col}`;
}

function jsonError(text: string, e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const m = /position (\d+)/i.exec(msg);
  const lc = /line (\d+) column (\d+)/i.exec(msg);
  const where = m ? ` (${lineCol(text, Number(m[1]))})` : lc ? ` (riga ${lc[1]}, colonna ${lc[2]})` : '';
  return `Il file non è un JSON valido${where}. Controlla virgole, virgolette e parentesi vicino a quel punto.`;
}

const cleanText = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();

class Checker {
  errors: string[] = [];
  warnings: string[] = [];

  str(where: string, v: unknown, max: number, min = 1): string | undefined {
    if (v === undefined) return undefined;
    if (typeof v !== 'string') {
      this.errors.push(`${where}: deve essere un testo tra virgolette.`);
      return undefined;
    }
    const s = cleanText(v);
    if (s.length < min || s.length > max) {
      this.errors.push(`${where}: "${v}" deve avere da ${min} a ${max} caratteri (ne ha ${s.length}).`);
      return undefined;
    }
    return s;
  }

  num(where: string, v: unknown, lo: number, hi: number, int: boolean): number | undefined {
    if (v === undefined) return undefined;
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      this.errors.push(`${where}: deve essere un numero (trovato ${JSON.stringify(v)}).`);
      return undefined;
    }
    if (int && !Number.isInteger(n)) {
      this.errors.push(`${where}: deve essere un numero intero (trovato ${n}).`);
      return undefined;
    }
    if (n < lo || n > hi) {
      this.errors.push(`${where}: deve essere da ${lo} a ${hi} (trovato ${n}).`);
      return undefined;
    }
    return int ? n : Math.round(n * 10) / 10;
  }

  color(where: string, v: unknown): number | undefined {
    if (v === undefined) return undefined;
    if (typeof v !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
      this.errors.push(`${where}: colore non valido ${JSON.stringify(v)}, usa il formato "#RRGGBB" (es. "#1d3f8f").`);
      return undefined;
    }
    return parseInt(v.trim().replace('#', ''), 16);
  }

  /** Colore "#RRGGBB" oppure uno dei nomi della lista. */
  tint(where: string, v: unknown, names: Record<string, number>): number | undefined {
    if (v === undefined) return undefined;
    if (typeof v === 'string' && names[norm(v)] !== undefined) return names[norm(v)];
    if (typeof v !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
      const opts = Object.keys(names);
      this.errors.push(`${where}: colore non valido ${JSON.stringify(v)}, usa "#RRGGBB" (es. "#8e3b1a")${opts.length ? ` oppure: ${opts.join(', ')}` : ''}.`);
      return undefined;
    }
    return parseInt(v.trim().replace('#', ''), 16);
  }

  /** Una parola tra quelle permesse. */
  choice<T extends string>(where: string, v: unknown, list: readonly T[], alias: Record<string, T> = {}): T | undefined {
    if (v === undefined) return undefined;
    const s = typeof v === 'string' ? norm(v) : typeof v === 'boolean' ? (v ? 'si' : 'no') : '';
    const hit = (list as readonly string[]).includes(s) ? (s as T) : alias[s];
    if (hit === undefined) this.errors.push(`${where}: ${JSON.stringify(v)} non valido, usa: ${list.join(', ')}.`);
    return hit;
  }

  yesNo(where: string, v: unknown): boolean | undefined {
    const r = this.choice(where, v, ['si', 'no'] as const, { sì: 'si', true: 'si', false: 'no', '1': 'si', '0': 'no' });
    return r === undefined ? undefined : r === 'si';
  }

  unknown(where: string, o: Obj, known: string[]) {
    for (const k of Object.keys(o)) {
      if (k.startsWith('_') || known.includes(k)) continue;
      this.warnings.push(`${where}: campo "${k}" sconosciuto, ignorato.`);
    }
  }
}

const TEAM_KEYS = ['id', 'nome', 'sigla', 'stelle', 'colori', 'disegno', 'giocatori', 'giocatori11'];
const PLAYER_KEYS = ['nome', 'numero', 'ruolo', 'aspetto', ...Object.values(STAT_LABEL)];
const LG_PLAYER_KEYS = ['id', 'nome', 'nomeDialoghi', 'numero', 'ruolo', 'squadra', 'aspetto', ...Object.values(LG_LABEL)];

const BEARD_ALIAS: Record<string, (typeof BEARDS)[number]> = { nessuna: 'no', niente: 'no', si: 'barba', sì: 'barba', folta: 'barba', corta: 'barba', false: 'no', true: 'barba' };
const STYLE_ALIAS: Record<string, (typeof HAIR_STYLES)[number]> = { corto: 'corti', rasato: 'rasati', calvo: 'rasati', pelato: 'rasati', lungo: 'lunghi', cresta: 'rasati', ricci: 'corti' };
const LG_STYLE_ALIAS: Record<string, HairStyle> = { corto: 'corti', rasato: 'rasati', calvo: 'rasati', pelato: 'rasati', lungo: 'lunghi', riccio: 'ricci', coda: 'raccolti', grigi: 'brizzolati' };

/** "aspetto" di un calciatore: tiene solo ciò che è diverso dall'originale. */
function readLook(c: Checker, where: string, v: unknown, orig: PlayerDef['look'] | undefined): LookOv | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) {
    c.errors.push(`${where}: deve essere un gruppo { "pelle": "#RRGGBB", "capelli": ..., "taglio": ..., "barba": ..., "scarpe": ... }.`);
    return undefined;
  }
  c.unknown(where, v, LOOK_KEYS);
  const ov: LookOv = {};
  const skin = c.tint(`${where}, pelle`, v.pelle, SKIN_NAMES);
  if (skin !== undefined && (!orig || skin !== lookSkin(orig))) ov.skinRgb = skin;
  const hair = c.tint(`${where}, capelli`, v.capelli, HAIR_NAMES);
  if (hair !== undefined && (!orig || hair !== lookHair(orig))) ov.hairRgb = hair;
  const st = c.choice(`${where}, taglio`, v.taglio, HAIR_STYLES, STYLE_ALIAS);
  if (st !== undefined && (!orig || HAIR_STYLES.indexOf(st) !== orig.hairStyle)) ov.hairStyle = HAIR_STYLES.indexOf(st);
  const b = c.choice(`${where}, barba`, v.barba, BEARDS, BEARD_ALIAS);
  if (b !== undefined && BEARDS.indexOf(b) !== (orig?.beard ?? 0)) ov.beard = BEARDS.indexOf(b);
  const boots = c.tint(`${where}, scarpe`, v.scarpe, { nere: SHOE, bianche: 0xf2f2f2, rosse: 0xd8202a, blu: 0x1d4fae, gialle: 0xf5d10a, arancioni: 0xff7a1a, verdi: 0x2fbf5a, oro: 0xd4af37 });
  if (boots !== undefined && boots !== (orig?.boots ?? SHOE)) ov.boots = boots;
  return Object.keys(ov).length ? ov : undefined;
}

/** "aspetto" di un personaggio della Leggenda. */
function readFace(c: Checker, where: string, v: unknown, orig: Face): FaceOv | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) {
    c.errors.push(`${where}: deve essere un gruppo { "pelle": "#RRGGBB", "capelli": ..., "taglio": ..., ... }.`);
    return undefined;
  }
  c.unknown(where, v, LG_FACE_KEYS);
  const ov: FaceOv = {};
  const origSkin = orig.skinRgb ?? SKIN[Math.max(0, Math.min(SKIN.length - 1, orig.skin))];
  const skin = c.tint(`${where}, pelle`, v.pelle, SKIN_NAMES);
  if (skin !== undefined && skin !== origSkin) ov.skinRgb = skin;
  const hair = c.tint(`${where}, capelli`, v.capelli, HAIR_NAMES);
  if (hair !== undefined && hair !== orig.hair) ov.hair = hair;
  const st = c.choice(`${where}, taglio`, v.taglio, LG_STYLES, LG_STYLE_ALIAS);
  if (st !== undefined && st !== orig.style) ov.style = st;
  const eyes = c.tint(`${where}, occhi`, v.occhi, EYE_NAMES);
  if (eyes !== undefined && eyes !== orig.eyes) ov.eyes = eyes;
  const beard = c.yesNo(`${where}, barba`, v.barba);
  if (beard !== undefined && beard !== !!orig.beard) ov.beard = beard;
  const gl = c.yesNo(`${where}, occhiali`, v.occhiali);
  if (gl !== undefined && gl !== !!orig.glasses) ov.glasses = gl;
  if (v.fascia !== undefined) {
    const none = v.fascia === false || (typeof v.fascia === 'string' && ['no', 'nessuna', ''].includes(norm(v.fascia)));
    if (none) {
      if (orig.band !== undefined) ov.noBand = true;
    } else {
      const band = c.tint(`${where}, fascia`, v.fascia, { rossa: 0xe8443a, bianca: 0xf2f2f2, verde: 0x3fae5a, azzurra: 0x3fd0ff, gialla: 0xffd23f, nera: 0x1c1c26 });
      if (band !== undefined && band !== orig.band) ov.band = band;
    }
  }
  return Object.keys(ov).length ? ov : undefined;
}

/** Legge una lista di giocatori (per posizione) e tiene solo ciò che è diverso dall'originale. */
function readPlayers(c: Checker, where: string, label0: string, src: unknown[], origs: PlayerDef[] | undefined, size: number): (PlayerOv | null)[] {
  const max = origs?.length ?? size;
  if (src.length > max) c.warnings.push(`${where}: ci sono ${src.length} giocatori, la rosa ne ha ${max}: gli altri sono ignorati.`);
  const list: (PlayerOv | null)[] = [];
  src.slice(0, max).forEach((g, i) => {
    const pw = `${where}, ${label0} ${i + 1}`;
    if (!isObj(g)) {
      if (g !== null) c.errors.push(`${pw}: deve essere un gruppo { "nome": ..., ... }.`);
      list.push(null);
      return;
    }
    const op = origs?.[i];
    const label = `${pw} (${typeof g.nome === 'string' ? g.nome : op?.name ?? '?'})`;
    c.unknown(label, g, PLAYER_KEYS);
    const po: PlayerOv = {};
    const n = c.str(`${label}, nome`, g.nome, LIMITS.playerName);
    if (n !== undefined && n !== op?.name) po.name = n;
    const num = c.num(`${label}, numero`, g.numero, LIMITS.number[0], LIMITS.number[1], true);
    if (num !== undefined && num !== op?.number) po.number = num;
    if (g.ruolo !== undefined && op && String(g.ruolo).toUpperCase() !== ROLE_LABEL[op.role]) {
      c.warnings.push(`${label}: il ruolo non si può cambiare (resta ${ROLE_LABEL[op.role]}).`);
    }
    for (const k of STAT_KEYS) {
      const v = c.num(`${label}, ${STAT_LABEL[k]}`, g[STAT_LABEL[k]], LIMITS.stat[0], LIMITS.stat[1], true);
      if (v === undefined) continue;
      if (op && v === toFile(op.stats[k])) continue;
      (po.stats ??= {})[k] = v / STAT_SCALE;
    }
    const look = readLook(c, `${label}, aspetto`, g.aspetto, op?.look);
    if (look) po.look = look;
    list.push(Object.keys(po).length ? po : null);
  });
  return list;
}

/** Legge una squadra e tiene solo ciò che è diverso dall'originale. */
function readTeam(c: Checker, where: string, o: Obj, orig: TeamSnap, allowPlayers: boolean): TeamOv {
  c.unknown(where, o, TEAM_KEYS);
  const ov: TeamOv = {};
  const name = c.str(`${where}, nome`, o.nome, LIMITS.teamName);
  if (name !== undefined && name !== orig.name) ov.name = name;
  let short = c.str(`${where}, sigla`, o.sigla, LIMITS.short[1], LIMITS.short[0]);
  if (short !== undefined) {
    short = short.toUpperCase();
    if (!/^[\p{L}\p{N}]+$/u.test(short)) c.errors.push(`${where}, sigla: "${short}" può contenere solo lettere e numeri.`);
    else if (short !== orig.short) ov.short = short;
  }
  const stars = c.num(`${where}, stelle`, o.stelle, LIMITS.stars[0], LIMITS.stars[1], true);
  if (stars !== undefined && stars !== orig.stars) ov.stars = stars;
  if (o.colori !== undefined) {
    if (!isObj(o.colori)) c.errors.push(`${where}, colori: deve essere un gruppo { "maglia": "#RRGGBB", ... }.`);
    else {
      c.unknown(`${where}, colori`, o.colori, Object.values(COLOR_LABEL));
      for (const k of Object.keys(COLOR_LABEL) as ColorKey[]) {
        const v = c.color(`${where}, colori, ${COLOR_LABEL[k]}`, o.colori[COLOR_LABEL[k]]);
        if (v !== undefined && v !== orig.colors[k]) (ov.colors ??= {})[k] = v;
      }
    }
  }
  if (o.disegno !== undefined) {
    const p = typeof o.disegno === 'string' ? PATTERN_FROM[o.disegno.trim().toLowerCase().replace('à', 'a')] : undefined;
    if (!p) c.errors.push(`${where}, disegno: ${JSON.stringify(o.disegno)} non valido, usa: ${Object.values(PATTERN_LABEL).join(', ')}.`);
    else if (p !== orig.pattern) ov.pattern = p;
  }
  if (o.giocatori !== undefined) {
    if (!allowPlayers || !orig.players) c.warnings.push(`${where}: i giocatori di questa squadra cambiano ogni stagione, "giocatori" usato solo per posizione.`);
    if (!Array.isArray(o.giocatori)) c.errors.push(`${where}, giocatori: deve essere una lista [ ... ].`);
    else {
      const list = readPlayers(c, where, 'giocatore', o.giocatori, orig.players, 5);
      if (list.some((x) => x)) ov.players = list;
    }
  }
  if (o.giocatori11 !== undefined) {
    if (!allowPlayers || !orig.extra) c.warnings.push(`${where}: "giocatori11" vale solo per le squadre della lista "squadre", ignorato.`);
    else if (!Array.isArray(o.giocatori11)) c.errors.push(`${where}, giocatori11: deve essere una lista [ ... ].`);
    else {
      const list = readPlayers(c, where, 'giocatori11, posto', o.giocatori11, orig.extra, 6);
      if (list.some((x) => x)) ov.extra = list;
    }
  }
  return ov;
}

/** Legge e controlla il testo di un file. Non cambia niente nel gioco. */
export function parseCustomFile(text: string): ParseResult {
  const c = new Checker();
  const fail = (msg: string): ParseResult => ({ ok: false, errors: [msg], warnings: [] });
  if (text.length > MAX_FILE) return fail('Il file è troppo grande (massimo 1 MB).');
  let src = text.replace(/^﻿/, '').trim();
  // copiato dalla chat di un'AI: righe ``` o due parole prima e dopo il file
  if (!/^[{[]/.test(src) || src.endsWith('```')) {
    const from = src.indexOf('{');
    const to = src.lastIndexOf('}');
    if (from >= 0 && to > from) src = src.slice(from, to + 1);
  }
  if (!src) return fail('Il file è vuoto.');
  let data: unknown;
  try {
    data = JSON.parse(src);
  } catch (e) {
    try {
      data = JSON.parse(stripTrailingCommas(src));
      c.warnings.push('Nel file c\'erano virgole in più prima di } o ]: le ho tolte io.');
    } catch {
      return fail(jsonError(src, e));
    }
  }
  if (!isObj(data)) return fail('Il file deve iniziare con { e contenere "squadre", "squadreManager", "nazionali" o "leggenda".');
  if (data.formato !== undefined && data.formato !== FORMAT_ID) {
    return fail(`Questo non è un file di personalizzazione di Pixel Calcio ("formato" deve essere "${FORMAT_ID}").`);
  }
  if (data.versione !== undefined) {
    if (typeof data.versione !== 'number') return fail('"versione" deve essere un numero.');
    if (data.versione > FORMAT_VERSION) return fail(`Il file è della versione ${data.versione}, questo gioco legge fino alla ${FORMAT_VERSION}: aggiorna il gioco.`);
  }
  if (data.squadre === undefined && data.squadreManager === undefined && data.nazionali === undefined && data.leggenda === undefined) {
    return fail('Nel file non c\'è niente da cambiare: servono "squadre", "squadreManager", "nazionali" o "leggenda".');
  }
  c.unknown('File', data, ['formato', 'versione', 'aggiungi', 'squadre', 'squadreManager', 'nazionali', 'leggenda']);

  const diff = emptyDiff();
  const seenTeam = new Set<string>();
  const teamList = (key: 'squadre' | 'squadreManager' | 'nazionali', withPlayers: boolean) => {
    const list = data[key];
    if (list === undefined) return;
    if (!Array.isArray(list)) {
      c.errors.push(`"${key}" deve essere una lista [ ... ].`);
      return;
    }
    list.forEach((o, i) => {
      const where = `${key === 'squadre' ? 'Squadra' : key === 'nazionali' ? 'Nazionale' : 'Squadra manager'} ${i + 1}`;
      if (!isObj(o)) return void c.errors.push(`${where}: deve essere un gruppo { "id": ..., ... }.`);
      if (typeof o.id !== 'string') return void c.errors.push(`${where}: manca "id" (es. "rondini").`);
      const id = o.id.trim();
      const w = `${where} (${id})`;
      const origT = ORIG_TEAMS.get(id);
      const seed = ALL_SEEDS.find((s) => s.id === id);
      if (!origT && !seed) return void c.warnings.push(`${w}: non esiste nel gioco, ignorata.`);
      if (seenTeam.has(id)) return void c.warnings.push(`${w}: compare due volte, vale la prima.`);
      seenTeam.add(id);
      const orig: TeamSnap = origT ?? ORIG_SEEDS.get(seed!)!;
      const ov = readTeam(c, w, o, orig, withPlayers && !!origT);
      if (Object.keys(ov).length) diff.teams[id] = ov;
    });
  };
  teamList('squadre', true);
  teamList('squadreManager', false);
  teamList('nazionali', false);

  if (data.leggenda !== undefined) {
    const lg = data.leggenda;
    if (!isObj(lg)) c.errors.push('"leggenda" deve essere un gruppo { "squadre": [...], "giocatori": [...] }.');
    else {
      c.unknown('Leggenda', lg, ['squadre', 'giocatori']);
      if (lg.squadre !== undefined) {
        if (!Array.isArray(lg.squadre)) c.errors.push('Leggenda, "squadre" deve essere una lista [ ... ].');
        else
          lg.squadre.forEach((o, i) => {
            const where = `Leggenda, squadra ${i + 1}`;
            if (!isObj(o) || typeof o.id !== 'string') return void c.errors.push(`${where}: serve un gruppo con "id".`);
            const orig = LG.teams.get(o.id);
            const w = `${where} (${o.id})`;
            if (!orig) return void c.warnings.push(`${w}: non esiste nella Leggenda, ignorata.`);
            c.unknown(w, o, ['id', 'nome', 'sigla']);
            const name = c.str(`${w}, nome`, o.nome, LIMITS.teamName);
            let short = c.str(`${w}, sigla`, o.sigla, LIMITS.short[1], LIMITS.short[0]);
            if (short !== undefined) short = short.toUpperCase();
            const ov: { name?: string; short?: string } = {};
            if (name !== undefined && name !== orig.name) ov.name = name;
            if (short !== undefined && short !== orig.short) ov.short = short;
            if (Object.keys(ov).length) diff.lgTeams[o.id] = ov;
          });
      }
      if (lg.giocatori !== undefined) {
        if (!Array.isArray(lg.giocatori)) c.errors.push('Leggenda, "giocatori" deve essere una lista [ ... ].');
        else
          lg.giocatori.forEach((o, i) => {
            const where = `Leggenda, giocatore ${i + 1}`;
            if (!isObj(o) || typeof o.id !== 'string') return void c.errors.push(`${where}: serve un gruppo con "id" (es. "nico").`);
            const orig = LG_BY_ID.get(o.id);
            const w = `${where} (${o.id})`;
            if (!orig) return void c.warnings.push(`${w}: personaggio sconosciuto, ignorato.`);
            c.unknown(w, o, LG_PLAYER_KEYS);
            const po: LgPlayerOv = {};
            const name = c.str(`${w}, nome`, o.nome, LIMITS.playerName);
            if (name !== undefined && name !== orig.name) po.name = name;
            if (o.nomeDialoghi !== undefined) {
              const cn = c.str(`${w}, nomeDialoghi`, o.nomeDialoghi, 24);
              if (cn !== undefined && orig.castName === undefined) c.warnings.push(`${w}: non parla nella storia, "nomeDialoghi" ignorato.`);
              else if (cn !== undefined && cn !== orig.castName) po.castName = cn;
            }
            const num = c.num(`${w}, numero`, o.numero, LIMITS.number[0], LIMITS.number[1], true);
            if (num !== undefined && num !== orig.num) po.num = num;
            if (o.ruolo !== undefined && String(o.ruolo).toUpperCase() !== ROLE_LABEL[orig.role]) {
              c.warnings.push(`${w}: il ruolo non si può cambiare (resta ${ROLE_LABEL[orig.role]}).`);
            }
            for (const k of LG_STAT_KEYS) {
              const [lo, hi] = k === 'sta' ? LIMITS.lgEnergy : LIMITS.lgStat;
              const v = c.num(`${w}, ${LG_LABEL[k]}`, o[LG_LABEL[k]], lo, hi, k === 'sta');
              if (v !== undefined && v !== orig.stats[k]) (po.stats ??= {})[k] = v;
            }
            const face = readFace(c, `${w}, aspetto`, o.aspetto, orig.face);
            if (face) po.face = face;
            if (Object.keys(po).length) diff.lgPlayers[o.id] = po;
          });
      }
    }
  }

  const add = data.aggiungi !== undefined ? c.yesNo('"aggiungi"', data.aggiungi) : false;
  if (c.errors.length) return { ok: false, errors: c.errors, warnings: c.warnings };
  const players = Object.values(diff.teams).reduce((a, t) => a + countPlayers(t), 0);
  return {
    ok: true,
    errors: [],
    warnings: c.warnings,
    diff,
    add,
    summary: {
      teams: Object.keys(diff.teams).length,
      players,
      leggenda: Object.keys(diff.lgPlayers).length + Object.keys(diff.lgTeams).length,
    },
  };
}

// ---------------------------------------------------------------- salvataggio

export interface StoredCustom {
  v: 1;
  fileName: string;
  /** Data dell'importazione (ISO). */
  at: string;
  diff: CustomDiff;
  summary: { teams: number; players: number; leggenda: number };
  warnings: number;
}

let current: StoredCustom | null = null;

export function currentCustom(): StoredCustom | null {
  return current;
}

function currentDiff(): CustomDiff | null {
  return current?.diff ?? null;
}

/** Ricontrolla il salvataggio (potrebbe essere rovinato): tiene solo voci sensate. */
export function sanitizeDiff(raw: unknown): CustomDiff | null {
  if (!isObj(raw)) return null;
  const d = emptyDiff();
  const okNum = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const okStr = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
  const okRgb = (v: unknown) => Number.isInteger(v) && okNum(v, 0, 0xffffff);
  const okInt = (v: unknown, hi: number) => Number.isInteger(v) && okNum(v, 0, hi);
  const patterns = Object.keys(PATTERN_LABEL);
  const okPlayer = (p: unknown): PlayerOv | null => {
    if (!isObj(p)) return null;
    const po: PlayerOv = {};
    if (okStr(p.name, LIMITS.playerName)) po.name = p.name as string;
    if (okNum(p.number, 1, 99)) po.number = p.number as number;
    if (isObj(p.stats)) {
      for (const k of STAT_KEYS) {
        if (okNum(p.stats[k], LIMITS.stat[0] / STAT_SCALE, LIMITS.stat[1] / STAT_SCALE)) (po.stats ??= {})[k] = p.stats[k] as number;
      }
    }
    if (isObj(p.look)) {
      const l = p.look;
      const lo: LookOv = {};
      if (okRgb(l.skinRgb)) lo.skinRgb = l.skinRgb as number;
      if (okRgb(l.hairRgb)) lo.hairRgb = l.hairRgb as number;
      if (okInt(l.hairStyle, HAIR_STYLES.length - 1)) lo.hairStyle = l.hairStyle as number;
      if (okInt(l.beard, BEARDS.length - 1)) lo.beard = l.beard as number;
      if (okRgb(l.boots)) lo.boots = l.boots as number;
      if (Object.keys(lo).length) po.look = lo;
    }
    return Object.keys(po).length ? po : null;
  };
  if (isObj(raw.teams)) {
    for (const [id, t] of Object.entries(raw.teams)) {
      if (!isObj(t) || (!ORIG_TEAMS.has(id) && !SEED_IDS.has(id))) continue;
      const ov: TeamOv = {};
      if (okStr(t.name, LIMITS.teamName)) ov.name = t.name as string;
      if (okStr(t.short, LIMITS.short[1])) ov.short = t.short as string;
      if (okNum(t.stars, 1, 5)) ov.stars = t.stars as number;
      if (typeof t.pattern === 'string' && patterns.includes(t.pattern)) ov.pattern = t.pattern as TeamDef['pattern'];
      if (isObj(t.colors)) {
        for (const k of Object.keys(COLOR_LABEL) as ColorKey[]) {
          if (okNum(t.colors[k], 0, 0xffffff)) (ov.colors ??= {})[k] = t.colors[k] as number;
        }
      }
      if (Array.isArray(t.players)) {
        ov.players = t.players.slice(0, 5).map(okPlayer);
      }
      if (Array.isArray(t.extra)) ov.extra = t.extra.slice(0, 6).map(okPlayer);
      d.teams[id] = ov;
    }
  }
  if (isObj(raw.lgTeams)) {
    for (const [id, t] of Object.entries(raw.lgTeams)) {
      if (!isObj(t) || !LG.teams.has(id)) continue;
      d.lgTeams[id] = {
        ...(okStr(t.name, LIMITS.teamName) ? { name: t.name as string } : {}),
        ...(okStr(t.short, LIMITS.short[1]) ? { short: t.short as string } : {}),
      };
    }
  }
  if (isObj(raw.lgPlayers)) {
    for (const [id, p] of Object.entries(raw.lgPlayers)) {
      if (!isObj(p) || !LG_BY_ID.has(id)) continue;
      const po: LgPlayerOv = {};
      if (okStr(p.name, LIMITS.playerName)) po.name = p.name as string;
      if (okStr(p.castName, 24)) po.castName = p.castName as string;
      if (okNum(p.num, 1, 99)) po.num = p.num as number;
      if (isObj(p.stats)) {
        for (const k of LG_STAT_KEYS) {
          const [lo, hi] = k === 'sta' ? LIMITS.lgEnergy : LIMITS.lgStat;
          if (okNum(p.stats[k], lo, hi)) (po.stats ??= {})[k] = p.stats[k] as number;
        }
      }
      if (isObj(p.face)) {
        const f = p.face;
        const fo: FaceOv = {};
        if (okRgb(f.skinRgb)) fo.skinRgb = f.skinRgb as number;
        if (okRgb(f.hair)) fo.hair = f.hair as number;
        if (typeof f.style === 'string' && (LG_STYLES as string[]).includes(f.style)) fo.style = f.style as HairStyle;
        if (okRgb(f.eyes)) fo.eyes = f.eyes as number;
        if (typeof f.beard === 'boolean') fo.beard = f.beard;
        if (typeof f.glasses === 'boolean') fo.glasses = f.glasses;
        if (okRgb(f.band)) fo.band = f.band as number;
        if (f.noBand === true) fo.noBand = true;
        if (Object.keys(fo).length) po.face = fo;
      }
      d.lgPlayers[id] = po;
    }
  }
  return d;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** All'avvio: rilegge il file importato l'ultima volta e lo applica. Mai un errore. */
export function loadCustom(): StoredCustom | null {
  current = null;
  try {
    const raw = storage()?.getItem(CUSTOM_KEY);
    if (raw) {
      const s = JSON.parse(raw) as StoredCustom;
      const diff = sanitizeDiff(s?.diff);
      if (diff) current = { ...s, diff };
    }
  } catch {
    current = null;
  }
  try {
    activateCustom(current?.diff ?? null);
  } catch (e) {
    console.warn('Personalizzazione non applicata', e);
    current = null;
    activateCustom(null);
  }
  return current;
}

const countPlayers = (t: TeamOv) => [...(t.players ?? []), ...(t.extra ?? [])].filter((x) => x).length;

function summaryOf(d: CustomDiff) {
  return {
    teams: Object.keys(d.teams).length,
    players: Object.values(d.teams).reduce((a, t) => a + countPlayers(t), 0),
    leggenda: Object.keys(d.lgPlayers).length + Object.keys(d.lgTeams).length,
  };
}

/** Somma due personalizzazioni: vince `b`, quello che `b` non tocca resta come in `a`. */
function mergeDiff(a: CustomDiff, b: CustomDiff): CustomDiff {
  const list = (x: TeamOv['players'], y: TeamOv['players']) => {
    if (!x || !y) return y ?? x;
    return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => {
      const p = x[i];
      const q = y[i];
      if (!p || !q) return q ?? p ?? null;
      return { ...p, ...q, ...(p.stats || q.stats ? { stats: { ...p.stats, ...q.stats } } : {}), ...(p.look || q.look ? { look: { ...p.look, ...q.look } } : {}) };
    });
  };
  const teams = { ...a.teams };
  for (const [id, t] of Object.entries(b.teams)) {
    const o = teams[id];
    if (!o) {
      teams[id] = t;
      continue;
    }
    const m: TeamOv = { ...o, ...t };
    if (o.colors || t.colors) m.colors = { ...o.colors, ...t.colors };
    const players = list(o.players, t.players);
    const extra = list(o.extra, t.extra);
    if (players) m.players = players;
    if (extra) m.extra = extra;
    teams[id] = m;
  }
  const lgPlayers = { ...a.lgPlayers };
  for (const [id, p] of Object.entries(b.lgPlayers)) lgPlayers[id] = { ...lgPlayers[id], ...p, ...(lgPlayers[id]?.stats || p.stats ? { stats: { ...lgPlayers[id]?.stats, ...p.stats } } : {}) };
  const lgTeams = { ...a.lgTeams };
  for (const [id, t] of Object.entries(b.lgTeams)) lgTeams[id] = { ...lgTeams[id], ...t };
  return { teams, lgPlayers, lgTeams };
}

/** Importa: controlla, salva e applica. Se il file è sbagliato non cambia niente. */
export function importCustom(text: string, fileName = 'personalizzazione.json'): ParseResult {
  const res = parseCustomFile(text);
  if (!res.ok || !res.diff) return res;
  if (res.add && currentDiff()) {
    res.diff = mergeDiff(currentDiff()!, res.diff);
    res.summary = summaryOf(res.diff);
  }
  const stored: StoredCustom = {
    v: 1,
    fileName: cleanText(fileName).slice(0, 60) || 'personalizzazione.json',
    at: new Date().toISOString(),
    diff: res.diff,
    summary: res.summary!,
    warnings: res.warnings.length,
  };
  try {
    activateCustom(res.diff);
  } catch (e) {
    activateCustom(current?.diff ?? null);
    return { ok: false, errors: [`Non sono riuscito ad applicare il file: ${e instanceof Error ? e.message : e}`], warnings: res.warnings };
  }
  current = stored;
  try {
    storage()?.setItem(CUSTOM_KEY, JSON.stringify(stored));
  } catch {
    res.warnings.push('Non riesco a salvare sul telefono: le modifiche valgono solo finché non chiudi il gioco.');
  }
  return res;
}

/** La squadra `id` com'è adesso (personalizzazioni comprese), nel formato del file. */
export function exportTeam(id: string): object | undefined {
  const all = exportTemplate() as { squadre: { id: string }[] };
  const t = all.squadre.find((x) => x.id === id) as { giocatori11?: unknown } | undefined;
  // i sei in più viaggiano nel codice squadra solo se sono stati cambiati: il QR resta leggibile
  if (t && !currentDiff()?.teams[id]?.extra?.some((x) => x)) delete t.giocatori11;
  return t;
}

/**
 * Aggiunge una sola squadra alla personalizzazione attiva (codice squadra di un amico):
 * le altre modifiche restano. `team` è nel formato del file, con l'id della squadra da sostituire.
 */
export function importTeamPatch(team: object, label: string): ParseResult {
  const res = parseCustomFile(JSON.stringify({ formato: FORMAT_ID, versione: FORMAT_VERSION, squadre: [team] }));
  if (!res.ok || !res.diff) return res;
  const base = currentDiff() ?? emptyDiff();
  const merged: CustomDiff = { ...base, teams: { ...base.teams, ...res.diff.teams } };
  const stored: StoredCustom = {
    v: 1,
    fileName: cleanText(label).slice(0, 60) || 'codice squadra',
    at: new Date().toISOString(),
    diff: merged,
    summary: summaryOf(merged),
    warnings: res.warnings.length,
  };
  try {
    activateCustom(merged);
  } catch (e) {
    activateCustom(current?.diff ?? null);
    return { ok: false, errors: [`Non sono riuscito ad applicare la squadra: ${e instanceof Error ? e.message : e}`], warnings: res.warnings };
  }
  current = stored;
  try {
    storage()?.setItem(CUSTOM_KEY, JSON.stringify(stored));
  } catch {
    res.warnings.push('Non riesco a salvare sul telefono: la squadra vale solo finché non chiudi il gioco.');
  }
  return res;
}

/** Rimuove il file: tornano i dati originali. */
export function removeCustom() {
  current = null;
  try {
    storage()?.removeItem(CUSTOM_KEY);
  } catch {
    /* niente */
  }
  activateCustom(null);
}
