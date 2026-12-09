/**
 * Posizioni e testi dell'HUD in partita, senza Phaser (così si possono testare).
 *
 * Idea: il centro dello schermo resta libero per campo e palla. Le scritte di super tiri,
 * supermosse e giocate scendono in una fascia stretta sotto il tabellone; al centro restano
 * solo i messaggi grandi a gioco fermo (GOL!, FINE!, SUPPLEMENTARI!, GOLDEN GOL!).
 */

/** Messaggi che possono comparire grandi al centro: arrivano sempre a gioco fermo. */
export const CENTER_MSGS = ['GOL!', 'FINE!', 'SUPPLEMENTARI!', 'GOLDEN GOL!', 'GOL ANNULLATO!'] as const;

export type MsgSlot = 'center' | 'top';

/** Dove mostrare un messaggio: al centro solo quelli grandi a gioco fermo, tutto il resto in alto. */
export function msgSlot(m: { text: string; big?: boolean }): MsgSlot {
  return m.big && (CENTER_MSGS as readonly string[]).includes(m.text) ? 'center' : 'top';
}

export interface HudTop {
  /** Centro verticale dell'etichetta con il nome del giocatore. */
  nameY: number;
  /** Centro verticale della prima riga delle scritte di gioco (super tiri, giocate...). */
  toastY: number;
  /** Centro verticale della fascia del taglio della supermossa. */
  cutinY: number;
  /** Altezza della fascia del taglio. */
  cutinH: number;
}

/** Fondo del tabellone (punteggio, tempo, barre super e potenziamenti). */
export const SCOREBOARD_BOTTOM = 52;

/** Fascia sotto il tabellone: nome del giocatore, poi scritte di gioco. `golden`: c'è la riga SUPPLEMENTARI/GOLDEN GOL. */
export function hudTop(golden: boolean): HudTop {
  const base = SCOREBOARD_BOTTOM + (golden ? 10 : 0);
  const nameY = base + 8;
  const toastY = nameY + 18;
  const cutinH = 30;
  return { nameY, toastY, cutinY: toastY + 6, cutinH };
}

/** Nome leggibile anche lungo: maiuscolo, al massimo `max` caratteri. */
export function shortName(name: string, max = 16): string {
  const n = name.trim().toUpperCase();
  return n.length <= max ? n : n.slice(0, max - 1) + '.';
}

export interface CarrierPlayer {
  team: 0 | 1;
  def: { name: string; number: number };
}

export interface CarrierSim {
  ball: { owner: CarrierPlayer | null };
  human: CarrierPlayer | null;
}

export interface CarrierInfo {
  team: 0 | 1;
  label: string;
  /** È il giocatore che stai controllando tu. */
  mine: boolean;
  /** Ha la palla tra i piedi. */
  owns: boolean;
}

/** Chi mostrare nell'etichetta: chi ha la palla, altrimenti il giocatore che controlli. */
export function carrierInfo(sim: CarrierSim): CarrierInfo | null {
  const p = sim.ball.owner ?? sim.human;
  if (!p) return null;
  return {
    team: p.team,
    label: `${p.def.number} ${shortName(p.def.name)}`,
    mine: p === sim.human,
    owns: p === sim.ball.owner,
  };
}
