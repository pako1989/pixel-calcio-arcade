import { expandTeam } from '../data/teams';
import { bigPitch } from '../data/pitches';
import { FORMATIONS_11, type FormationId } from '../sim/types';
import type { SaveData } from '../save/storage';
import type { MatchLaunch, MatchOutcome, ModeId } from './modes';

/**
 * 11 contro 11 in tutte le modalità (Opzioni, GIOCATORI). Ogni modalità continua a preparare
 * la sua partita da 5: qui, un attimo prima del fischio, diventa da 11.
 * Gli indici dei giocatori cambiano (l'attaccante passa da 4 a 9): chi legge i numeri di un
 * giocatore dopo la partita usa `slotIn`.
 */

/** Queste scelgono 5 o 11 nella loro schermata. */
const CHOSEN: ModeId[] = ['quick', 'duo', 'mondiale', 'coppa'];
/** Qui la durata la scegli tu nelle impostazioni della partita: resta quella. */
const OWN_TIME: ModeId[] = ['torneo', 'manager'];

/** Sul campo grande si segna circa due terzi: le partite con obiettivi durano di più. */
export const TIME_11 = 1.5;

export const formation11 = (f: string | undefined): FormationId => (FORMATIONS_11.includes(f as FormationId) ? (f as FormationId) : '4-4-2');

/** Durata della partita (secondi) con la scelta attuale: quelle lampo restano lampo. */
export function durationFor(sec: number, undici: boolean | undefined): number {
  return undici && sec > 60 ? Math.round((sec * TIME_11) / 5) * 5 : sec;
}

/** Indice in campo del giocatore che nella rosa da 5 sta al posto `slot`. */
export function slotIn(team: { core?: number[] }, slot: number): number {
  return team.core ? team.core.indexOf(slot) : slot;
}

/** Quanto è più lunga la partita rispetto alla versione da 5. */
export function timeScale(launch: MatchLaunch): number {
  return launch.from5 ? launch.config.durationSec / launch.from5.config.durationSec : 1;
}

/** La partita com'è da giocare adesso: a 11 se è scelto nelle Opzioni, altrimenti com'è stata preparata. */
export function sized(launch: MatchLaunch, s: Pick<SaveData['settings'], 'undici' | 'formation11'>): MatchLaunch {
  const base = launch.from5 ?? launch;
  if (!s.undici || base.demo || CHOSEN.includes(base.mode) || base.config.home.players.length >= 11) return base;
  const c = base.config;
  const home = expandTeam(c.home);
  const slot = (i: number | undefined) => (i === undefined ? undefined : slotIn(home, i));
  return {
    ...base,
    from5: base,
    spotlight: slot(base.spotlight),
    config: {
      ...c,
      home,
      away: expandTeam(c.away),
      pitch: bigPitch(c.pitch),
      lockHuman: slot(c.lockHuman),
      formation: formation11(s.formation11),
      durationSec: OWN_TIME.includes(base.mode) ? c.durationSec : durationFor(c.durationSec, true),
    },
  };
}

/** Numeri di un giocatore dopo la partita, dal suo posto nella rosa da 5. */
export function tallyOf(out: MatchOutcome, side: 0 | 1, slot: number) {
  const c = out.launch.config;
  return out.tally.players[side]?.[slotIn(side === 0 ? c.home : c.away, slot)];
}

/** Cambia la scelta per tutto il gioco: Partita veloce e coppe (anche in corso) seguono, poi lì si può ancora cambiare. */
export function setUndici(d: SaveData, on: boolean) {
  const s = d.settings;
  s.undici = on;
  s.bigFormat = on;
  for (const p of Object.values(d.cupPrefs ?? {})) p.big = on;
  for (const c of Object.values(d.cups ?? {})) {
    if (c.big === on) continue;
    c.big = on;
    c.formation = on ? formation11(s.formation11) : '1-2-1';
  }
}
