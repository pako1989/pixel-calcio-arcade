/**
 * Codice squadra: una squadra (nomi, colori, statistiche e aspetto, anche personalizzati)
 * diventa un testo corto da mandare a un amico, o un QR da inquadrare. Chi lo riceve la
 * mette al posto di una squadra del gioco, come fa il file PERSONALIZZA.
 */

/** Prefisso e versione del codice. */
export const CODE_PREFIX = 'PC1-';

const COLOR_KEYS = ['maglia', 'maglia2', 'pantaloncini', 'calzettoni', 'portiere'] as const;
const STAT_KEYS = ['velocita', 'tiro', 'passaggio', 'contrasto', 'controllo', 'parate'] as const;
const LOOK_KEYS = ['pelle', 'capelli', 'taglio', 'barba', 'scarpe'] as const;

/** Squadra nel formato del file PERSONALIZZA (come la scrive exportTemplate). */
export interface FileTeam {
  id: string;
  nome: string;
  sigla: string;
  stelle: number;
  colori: Record<string, string>;
  disegno: string;
  giocatori: FilePlayer[];
  /** I sei in più dell'11 contro 11 (solo se personalizzati). */
  giocatori11?: FilePlayer[];
}

export interface FilePlayer {
  nome: string;
  numero: number;
  ruolo: string;
  aspetto: Record<string, string>;
  [stat: string]: unknown;
}

const strip = (c: string) => c.replace(/^#/, '');

function toB64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Codice compatto della squadra. */
export function encodeTeam(t: FileTeam): string {
  const pack = (p: FilePlayer) => [
    p.nome,
    p.numero,
    p.ruolo,
    ...STAT_KEYS.map((k) => Number(p[k] ?? 60)),
    ...LOOK_KEYS.map((k) => strip(String(p.aspetto?.[k] ?? ''))),
  ];
  const arr = [
    1,
    t.id,
    t.nome,
    t.sigla,
    t.stelle,
    t.disegno,
    COLOR_KEYS.map((k) => strip(t.colori[k] ?? '#ffffff')),
    t.giocatori.map(pack),
    ...(t.giocatori11?.length ? [t.giocatori11.map(pack)] : []),
  ];
  return CODE_PREFIX + toB64Url(JSON.stringify(arr));
}

/** Toglie spazi, a capo e l'eventuale indirizzo intorno al codice (se è stato incollato il link). */
export function cleanCode(raw: string): string {
  let s = raw.trim();
  const m = s.match(/[?&#]squadra=([^&#\s]+)/);
  if (m) s = decodeURIComponent(m[1]);
  return s.replace(/\s+/g, '');
}

/** Rilegge un codice: la squadra nel formato del file, oppure un messaggio d'errore. */
export function decodeTeam(raw: string): { team?: FileTeam; error?: string } {
  const code = cleanCode(raw);
  if (!code.startsWith(CODE_PREFIX)) return { error: 'Il codice deve iniziare con ' + CODE_PREFIX };
  let arr: unknown;
  try {
    arr = JSON.parse(fromB64Url(code.slice(CODE_PREFIX.length)));
  } catch {
    return { error: 'Codice rovinato: controlla di averlo copiato tutto.' };
  }
  if (!Array.isArray(arr) || arr[0] !== 1 || arr.length < 8 || !Array.isArray(arr[6]) || !Array.isArray(arr[7])) return { error: 'Codice non valido.' };
  const [, id, nome, sigla, stelle, disegno, colors, players] = arr as [number, string, string, string, number, string, string[], unknown[][]];
  if (typeof id !== 'string' || typeof nome !== 'string' || !players.length) return { error: 'Codice non valido.' };
  const hex = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{6}$/i.test(v) ? '#' + v : String(v ?? ''));
  const unpack = (p: unknown[]) => {
    const out: FilePlayer = { nome: String(p[0] ?? ''), numero: Number(p[1]) || 1, ruolo: String(p[2] ?? ''), aspetto: {} };
    STAT_KEYS.forEach((k, i) => (out[k] = Number(p[3 + i])));
    LOOK_KEYS.forEach((k, i) => {
      const v = p[9 + i];
      if (v !== undefined && v !== '') out.aspetto[k] = k === 'taglio' || k === 'barba' ? String(v) : hex(v);
    });
    return out;
  };
  const team: FileTeam = {
    id,
    nome,
    sigla: String(sigla ?? ''),
    stelle: Number(stelle) || 3,
    colori: Object.fromEntries(COLOR_KEYS.map((k, i) => [k, hex(colors[i])])),
    disegno: String(disegno ?? 'unita'),
    giocatori: players.map(unpack),
  };
  if (Array.isArray(arr[8]) && arr[8].every(Array.isArray)) team.giocatori11 = (arr[8] as unknown[][]).map(unpack);
  return { team };
}

/** Indirizzo del gioco che apre direttamente il codice (per il QR e la condivisione). */
export function shareUrl(code: string, base = 'https://pako1989.github.io/pixel-calcio-arcade/'): string {
  return `${base}?squadra=${code}`;
}
