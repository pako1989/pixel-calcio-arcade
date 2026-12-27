/**
 * Copia dei progressi: tutto quello che il gioco salva sul telefono (progressi e file di
 * PERSONALIZZA) in un solo file di testo, da conservare o portare su un altro telefono.
 * Senza grafica: la finestra sta in `src/ui/salvataggio.ts`.
 */
import { CUSTOM_KEY } from '../data/custom';
import { SAVE_KEY, type SaveData } from './storage';

export const BACKUP_FORMAT = 'pixel-calcio-salvataggio';
export const BACKUP_VERSION = 1;
/** I progressi che c'erano prima dell'ultimo ripristino, per poter tornare indietro. */
const PREVIOUS_KEY = 'pixel-calcio-arcade:prima';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface BackupFile {
  formato: string;
  versione: number;
  gioco: string;
  data: string;
  /** Controllo su `contenuto`: riconosce i file rovinati o modificati a mano. */
  controllo: string;
  contenuto: { progressi: Partial<SaveData>; personalizza: unknown };
}

export interface BackupInfo {
  date: string;
  played: number;
  won: number;
  coins: number;
  /** Storie e carriere iniziate. */
  modes: string[];
}

export type BackupResult = { ok: true; file: BackupFile; info: BackupInfo } | { ok: false; error: string };

const MODES: [keyof SaveData, string][] = [
  ['career', 'Diventa un mito'],
  ['leggenda', 'Leggenda'],
  ['manager', 'Manager'],
  ['conquista', 'Quartiere vs Città'],
  ['worldTour', 'World Tour'],
  ['strada', 'Calcio di strada'],
  ['portiere', 'Vita da portiere'],
];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** FNV-1a a 32 bit: basta per accorgersi di un file rovinato. */
function checksum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function describeSave(d: Partial<SaveData>, date = ''): BackupInfo {
  return {
    date,
    played: num(d.record?.played),
    won: num(d.record?.won),
    // chi non ha ancora toccato il negozio parte con 100 monete
    coins: d.progress ? num(d.progress.coins) : 100,
    modes: MODES.filter(([k]) => d[k]).map(([, name]) => name),
  };
}

/** Il testo del file con i progressi dati e la personalizzazione salvata in `store`. */
export function makeBackup(save: SaveData, store: Store, appVersion: string, now = new Date()): string {
  let custom: unknown = null;
  try {
    custom = JSON.parse(store.getItem(CUSTOM_KEY) ?? 'null');
  } catch {
    /* personalizzazione illeggibile: anche il gioco la ignora */
  }
  // passa da JSON come farà chi rilegge il file, così il controllo torna uguale
  const contenuto = JSON.parse(JSON.stringify({ progressi: save, personalizza: custom })) as BackupFile['contenuto'];
  const file: BackupFile = {
    formato: BACKUP_FORMAT,
    versione: BACKUP_VERSION,
    gioco: appVersion,
    data: now.toISOString(),
    controllo: checksum(JSON.stringify(contenuto)),
    contenuto,
  };
  return JSON.stringify(file);
}

/** Legge e controlla un file, senza cambiare niente. */
export function parseBackup(text: string): BackupResult {
  let f: unknown;
  try {
    f = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'Il file è incompleto o non è una copia dei progressi.' };
  }
  if (isObj(f) && f.formato !== BACKUP_FORMAT && 'squadre' in f) {
    return { ok: false, error: 'Questo è un file di squadre: si carica da PERSONALIZZA.' };
  }
  if (!isObj(f) || f.formato !== BACKUP_FORMAT) return { ok: false, error: 'Questo file non è una copia dei progressi di Pixel Calcio.' };
  if (num(f.versione) > BACKUP_VERSION) return { ok: false, error: 'La copia viene da una versione più nuova: aggiorna il gioco e riprova.' };
  const c = f.contenuto;
  if (!isObj(c) || !isObj(c.progressi) || !isObj(c.progressi.settings) || !isObj(c.progressi.record) || f.controllo !== checksum(JSON.stringify(c))) {
    return { ok: false, error: 'Il file è rovinato o è stato modificato.' };
  }
  const file = f as unknown as BackupFile;
  return { ok: true, file, info: describeSave(file.contenuto.progressi, String(file.data)) };
}

/**
 * Mette i progressi del file al posto di quelli sul telefono e tiene da parte `current`
 * (il testo di `makeBackup`). Se la memoria non basta rimette tutto com'era e dà false.
 */
export function restoreBackup(file: BackupFile, current: string, store: Store): boolean {
  const keys = [PREVIOUS_KEY, SAVE_KEY, CUSTOM_KEY];
  const old = keys.map((k) => store.getItem(k));
  const put = (k: string, v: string | null) => (v === null ? store.removeItem(k) : store.setItem(k, v));
  const { progressi, personalizza } = file.contenuto;
  try {
    put(PREVIOUS_KEY, current);
    put(SAVE_KEY, JSON.stringify(progressi));
    put(CUSTOM_KEY, personalizza ? JSON.stringify(personalizza) : null);
    return true;
  } catch {
    // prima si libera lo spazio, poi si rimettono i valori di prima
    for (const k of keys) store.removeItem(k);
    keys.forEach((k, i) => put(k, old[i]));
    return false;
  }
}

/** I progressi di prima dell'ultimo ripristino, se ci sono. */
export function previousBackup(store: Store): string | null {
  return store.getItem(PREVIOUS_KEY);
}
