/** Salvataggi locali: preferenze, statistiche, torneo, missioni e storia. */
import type { CareerState } from '../modes/career';
import type { ConquistaState } from '../modes/conquista';
import type { ManagerState } from '../modes/manager';
import type { AlbumSave } from '../modes/album';
import { newProgress, type ProgressSave } from '../modes/progress';
import type { MissionsSave } from '../modes/missions';
import type { TournamentState } from '../modes/tournament';
import type { LeggendaSave } from '../modes/leggenda';
import type { SurvivalRecord, SurvivalState } from '../modes/survival';
import type { DuelloRecord } from '../modes/duello';
import type { WorldTourState } from '../modes/worldTour';
import type { StradaState } from '../modes/strada';
import type { PortiereState } from '../modes/portiere';
import type { Ricordi } from '../sim/memoria';
import type { FormationId } from '../sim/types';
import type { StranaSave } from '../modes/strana';
import type { CupComp, CupHonour, CupState } from '../modes/cups';

export const SAVE_KEY = 'pixel-calcio-arcade:v1';

export interface SaveData {
  settings: {
    muted: boolean;
    homeTeam: string;
    awayTeam: string;
    pitch: string;
    difficulty: string;
    duration: number;
    powerUps: boolean;
    tutorialSeen: boolean;
    /** Volumi 0..1 di musica, effetti e pubblico. */
    music: number;
    sfx: number;
    crowd: number;
    /** Telecronaca a voce. */
    voice: boolean;
    /** Meteo e orario scelti in Partita veloce. */
    weather: string;
    night: string;
    /** Falli, cartellini e infortuni in partita. */
    fouls: boolean;
    /** Regole realistiche: rimesse, angoli, rinvii, spallate e punizioni (attive di serie; false = arcade con le sponde). */
    realRules?: boolean;
    /** Supermosse dei giocatori (attive di serie). */
    specials?: boolean;
    /** Calci di rigore in partita per le scivolate da dietro in area (attivi di serie). */
    penaltyKicks?: boolean;
    /** Intervallo con cambi a metà partita (attivo di serie). */
    halftime?: boolean;
    /** Modulo tattico in Partita veloce. */
    formation?: FormationId;
    /** Tutte le modalità a 11 contro 11 (predefinito: 5 contro 5). */
    undici?: boolean;
    /** Partita veloce a 11 contro 11 e relativo modulo. */
    bigFormat?: boolean;
    formation11?: FormationId;
    /** Telecronaca scritta in partita (attiva di serie). */
    cronaca?: boolean;
    /** Stanchezza e infortuni muscolari (attivi di serie). */
    fatigue?: boolean;
    /** Avversari che imparano le tue giocate (attivo di serie). */
    impara?: boolean;
    /** Grafica 3D in tutte le partite (spenta di serie: c'è la modalità CALCIO 3D). */
    view3d?: boolean;
    /** Stile del 3D: true = realistico, altrimenti arcade a cubetti. */
    real3d?: boolean;
    /** Telecamera 3D preferita: 'tv', 'dietro' o 'alta'. */
    cam3d?: string;
    /** Istruzioni del portiere già viste. */
    tutorialPortiere?: boolean;
  };
  record: { played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number };
  /** Diventa un mito (storia). */
  career?: CareerState;
  /** Coppa in corso. */
  tournament?: TournamentState;
  /** Coppe vinte nella modalità torneo. */
  trophies?: number;
  missions?: MissionsSave;
  /** Quartiere contro Città (saga della squadra). */
  conquista?: ConquistaState;
  /** Modalità manager (club, rosa, campionato). */
  manager?: ManagerState;
  /** Album delle figurine. */
  album?: AlbumSave;
  /** Monete, negozio, crescita dei giocatori e rivalità. */
  progress?: ProgressSave;
  /** Leggenda del Pallone (storia in stile anime). */
  leggenda?: LeggendaSave;
  /** Sopravvivenza roguelite: corsa in corso e record personale. */
  survival?: SurvivalState;
  survivalBest?: SurvivalRecord;
  /** Duello a carte: duelli giocati, vinti e serie. */
  duello?: DuelloRecord;
  /** Street World Tour: campagna internazionale. */
  worldTour?: WorldTourState;
  /** Calcio di strada: campetti del rione. */
  strada?: StradaState;
  /** Vita da portiere: storia, guanti e numeri del tuo numero 1. */
  portiere?: PortiereState;
  /** Avversari che imparano: cosa ricorda di te ogni squadra affrontata (la più recente per ultima). */
  ricordi?: Record<string, Ricordi>;
  /** Partita del giorno con la regola strana (Sala giochi). */
  strana?: StranaSave;
  /** Coppa dei Campioni e Mondiale in corso. */
  cups?: Partial<Record<CupComp, CupState>>;
  /** Ultime scelte fatte prima di iniziare (squadra, formato). */
  cupPrefs?: Partial<Record<CupComp, { team: string; size: number; big: boolean; qualifiers: boolean }>>;
  /** Trofei vinti in Coppa dei Campioni e Mondiale. */
  cupWins?: Partial<Record<CupComp, number>>;
  /** Albo d'oro: le edizioni concluse, la più recente per prima. */
  cupHonours?: CupHonour[];
}

const DEFAULTS: SaveData = {
  settings: {
    muted: false,
    homeTeam: 'rondini',
    awayTeam: 'lupi',
    pitch: 'stadio',
    difficulty: 'normale',
    duration: 150,
    powerUps: true,
    tutorialSeen: false,
    music: 0.6,
    sfx: 0.8,
    crowd: 0.8,
    voice: true,
    weather: 'sereno',
    night: 'giorno',
    fouls: true,
    realRules: true,
    formation: '1-2-1',
  },
  record: { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 },
};

let cache: SaveData | null = null;

export function load(): SaveData {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<SaveData>;
      cache = { ...DEFAULTS, ...d, settings: { ...DEFAULTS.settings, ...d.settings }, record: { ...DEFAULTS.record, ...d.record } };
      migrateRules(cache.settings);
      return cache;
    }
  } catch {
    /* archivio non disponibile: si usano i valori predefiniti */
  }
  cache = structuredClone(DEFAULTS);
  return cache;
}

/**
 * Regole realistiche (rimesse, angoli, rinvii, spallate): arrivano accese, e con loro falli e
 * cartellini, tranne per chi aveva tolto del tutto falli e rigori. Si spengono in Opzioni (REGOLE: ARCADE).
 */
function migrateRules(s: SaveData['settings']) {
  if (s.realRules !== undefined) return;
  s.realRules = true;
  if (s.penaltyKicks !== false) s.fouls = true;
}

let frozen = false;

/** Dopo un ripristino, fino alla ricarica della pagina: i progressi vecchi in memoria non si scrivono più. */
export function freezeSaves() {
  frozen = true;
}

export function save(mut?: (d: SaveData) => void) {
  const d = load();
  if (mut) mut(d);
  if (frozen) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
  } catch {
    /* ignora */
  }
}

/** Quante squadre ricordano come giochi (le più recenti). */
const MAX_RICORDI = 24;

/** Salva cosa ha imparato di te la squadra appena affrontata. */
export function salvaRicordi(teamId: string, r: Ricordi) {
  save((d) => {
    const all = { ...(d.ricordi ?? {}) };
    delete all[teamId];
    if (Object.keys(r).length) all[teamId] = r;
    d.ricordi = Object.fromEntries(Object.entries(all).slice(-MAX_RICORDI));
  });
}

/** Applica all'audio le preferenze salvate. */
export function audioPrefs() {
  const s = load().settings;
  return { muted: s.muted, music: s.music, sfx: s.sfx, crowd: s.crowd, voice: s.voice };
}

/** Progressi (monete, negozio, crescita), creati al primo uso. */
export function progressOf(): ProgressSave {
  const d = load();
  if (!d.progress) d.progress = newProgress();
  const p = d.progress;
  // salvataggi vecchi: campi aggiunti dopo
  p.xp = p.xp ?? {};
  p.vs = p.vs ?? {};
  return p;
}
