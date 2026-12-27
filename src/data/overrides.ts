/**
 * Personalizzazioni attive (squadre, giocatori, Leggenda) caricate dal file
 * dell'utente. Questo modulo tiene solo i dati già validati e le funzioni che
 * li applicano: non importa modalità né scene, così chiunque può usarlo.
 * La lettura/validazione del file sta in `custom.ts`.
 */
import type { PlayerDef, PlayerLook, PlayerStats, TeamDef } from '../sim/types';
import type { Face } from '../modes/leggenda';

export type StatKey = keyof PlayerStats;
export const STAT_KEYS: StatKey[] = ['speed', 'shot', 'pass', 'tackle', 'control', 'keeping'];

export interface PlayerOv {
  name?: string;
  number?: number;
  stats?: Partial<PlayerStats>;
  /** Aspetto: colori esatti di pelle, capelli e scarpe, taglio, barba. */
  look?: LookOv;
}

export type LookOv = Partial<Pick<PlayerLook, 'skinRgb' | 'hairRgb' | 'hairStyle' | 'beard' | 'boots'>>;

/** Volto dei personaggi della Leggenda (ritratto e sprite in campo). */
export type FaceOv = Partial<Pick<Face, 'skinRgb' | 'hair' | 'style' | 'eyes' | 'beard' | 'glasses' | 'band'>> & { noBand?: boolean };

/** Applica le modifiche al volto (copia). */
export function applyFaceOv(f: Face, ov: FaceOv | undefined): Face {
  if (!ov) return f;
  const { noBand, ...rest } = ov;
  const out: Face = { ...f, ...rest };
  if (rest.hair !== undefined) out.exactHair = true;
  if (noBand) delete out.band;
  return out;
}

export interface TeamOv {
  name?: string;
  short?: string;
  stars?: number;
  colors?: Partial<TeamDef['colors']>;
  pattern?: TeamDef['pattern'];
  /** Per posizione in rosa: null = giocatore non toccato. */
  players?: (PlayerOv | null)[];
  /** I sei in più dell'11 contro 11, per posizione. */
  extra?: (PlayerOv | null)[];
}

export type LgStatKey = 'drb' | 'pas' | 'sht' | 'tck' | 'blk' | 'gk' | 'sta';
export const LG_STAT_KEYS: LgStatKey[] = ['drb', 'pas', 'sht', 'tck', 'blk', 'gk', 'sta'];

export interface LgPlayerOv {
  name?: string;
  /** Nome nei dialoghi della storia (ritratti). */
  castName?: string;
  num?: number;
  stats?: Partial<Record<LgStatKey, number>>;
  face?: FaceOv;
}

export interface LgTeamOv {
  name?: string;
  short?: string;
}

/** Solo i campi diversi dall'originale: quello che il gioco deve cambiare. */
export interface CustomDiff {
  teams: Record<string, TeamOv>;
  lgTeams: Record<string, LgTeamOv>;
  lgPlayers: Record<string, LgPlayerOv>;
}

export const emptyDiff = (): CustomDiff => ({ teams: {}, lgTeams: {}, lgPlayers: {} });

let active: CustomDiff = emptyDiff();

export function setActiveDiff(d: CustomDiff | null) {
  active = d ?? emptyDiff();
}

export function activeDiff(): CustomDiff {
  return active;
}

/** Applica nome, numero e statistiche a un giocatore (copia). */
export function applyPlayerOv(p: PlayerDef, ov: PlayerOv | null | undefined): PlayerDef {
  if (!ov) return p;
  return {
    ...p,
    name: ov.name ?? p.name,
    number: ov.number ?? p.number,
    stats: { ...p.stats, ...(ov.stats ?? {}) },
    look: ov.look ? { ...p.look, ...ov.look } : p.look,
  };
}

/**
 * Giocatori generati al volo (club del Manager): si applicano le modifiche
 * fatte per quella squadra, posizione per posizione.
 */
export function applyTeamPlayers(teamId: string, players: PlayerDef[]): PlayerDef[] {
  const ov = active.teams[teamId]?.players;
  if (!ov) return players;
  return players.map((p, i) => applyPlayerOv(p, ov[i]));
}

/** Come sopra, per i sei giocatori in più dell'11 contro 11. */
export function applyTeamExtra(teamId: string, extra: PlayerDef[]): PlayerDef[] {
  const ov = active.teams[teamId]?.extra;
  if (!ov) return extra;
  return extra.map((p, i) => applyPlayerOv(p, ov[i]));
}

/** Squadre e personaggi della Leggenda del Pallone. */
export function applyLgTeam<T extends { id: string; name: string; short: string; players: { id: string; name: string; num: number; drb: number; pas: number; sht: number; tck: number; blk: number; gk: number; sta: number; face: Face }[] }>(t: T): T {
  const to = active.lgTeams[t.id];
  const anyPlayer = t.players.some((p) => active.lgPlayers[p.id]);
  if (!to && !anyPlayer) return t;
  return {
    ...t,
    name: to?.name ?? t.name,
    short: to?.short ?? t.short,
    players: t.players.map((p) => {
      const po = active.lgPlayers[p.id];
      if (!po) return p;
      return { ...p, name: po.name ?? p.name, num: po.num ?? p.num, ...(po.stats ?? {}), face: applyFaceOv(p.face, po.face) };
    }),
  };
}
