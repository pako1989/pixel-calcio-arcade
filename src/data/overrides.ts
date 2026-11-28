/**
 * Personalizzazioni attive (squadre, giocatori, Leggenda) caricate dal file
 * dell'utente. Questo modulo tiene solo i dati già validati e le funzioni che
 * li applicano: non importa modalità né scene, così chiunque può usarlo.
 * La lettura/validazione del file sta in `custom.ts`.
 */
import type { PlayerDef, PlayerStats, TeamDef } from '../sim/types';

export type StatKey = keyof PlayerStats;
export const STAT_KEYS: StatKey[] = ['speed', 'shot', 'pass', 'tackle', 'control', 'keeping'];

export interface PlayerOv {
  name?: string;
  number?: number;
  stats?: Partial<PlayerStats>;
}

export interface TeamOv {
  name?: string;
  short?: string;
  stars?: number;
  colors?: Partial<TeamDef['colors']>;
  pattern?: TeamDef['pattern'];
  /** Per posizione in rosa: null = giocatore non toccato. */
  players?: (PlayerOv | null)[];
}

export type LgStatKey = 'drb' | 'pas' | 'sht' | 'tck' | 'blk' | 'gk' | 'sta';
export const LG_STAT_KEYS: LgStatKey[] = ['drb', 'pas', 'sht', 'tck', 'blk', 'gk', 'sta'];

export interface LgPlayerOv {
  name?: string;
  /** Nome nei dialoghi della storia (ritratti). */
  castName?: string;
  num?: number;
  stats?: Partial<Record<LgStatKey, number>>;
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

/** Squadre e personaggi della Leggenda del Pallone. */
export function applyLgTeam<T extends { id: string; name: string; short: string; players: { id: string; name: string; num: number; drb: number; pas: number; sht: number; tck: number; blk: number; gk: number; sta: number }[] }>(t: T): T {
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
      return { ...p, name: po.name ?? p.name, num: po.num ?? p.num, ...(po.stats ?? {}) };
    }),
  };
}
