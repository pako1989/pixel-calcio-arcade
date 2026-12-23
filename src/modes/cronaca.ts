import type { SimEvent } from '../sim/entities';
import { GIOCATE } from '../sim/memoria';

/**
 * Telecronaca scritta: trasforma gli eventi della partita in righe di cronaca in italiano,
 * con il minuto "da partita vera" (la durata scelta viene riportata su 90 minuti).
 * Niente Phaser: si prova nei test e si riusa nel riepilogo di fine partita.
 */

export interface CronacaCtx {
  /** Nomi brevi delle due squadre (casa, ospiti). */
  teams: [string, string];
  /** Nome del giocatore (squadra, indice) o undefined. */
  name: (team: 0 | 1, idx: number | undefined) => string | undefined;
  /** Secondi giocati e durata regolamentare. */
  elapsed: number;
  duration: number;
  /** Punteggio dopo l'evento. */
  score: [number, number];
}

export interface CronacaLine {
  minute: number;
  text: string;
  /** Squadra protagonista (colore della riga), se c'è. */
  team?: 0 | 1;
  /** Momento chiave: finisce nel riepilogo di fine partita. */
  key: boolean;
  /** Tipo di evento che l'ha generata (es. 'goal'). */
  kind: SimEvent['type'];
}

/** Minuto "da partita vera": la durata scelta diventa 90 minuti (i supplementari vanno oltre). */
export function matchMinute(elapsed: number, duration: number): number {
  return Math.max(1, Math.ceil((elapsed / Math.max(1, duration)) * 90));
}

const GOAL = [
  'GOL! {p} la mette dentro: {s}!',
  'GOOOL! Firma di {p}, {s}!',
  'Rete di {p}! Il tabellone dice {s}.',
  '{p} non perdona: GOL! {s}.',
  'Esplode lo stadio: segna {p}! {s}.',
];
const GOAL_LONG = ['GOL DA LONTANO! {p} da fuori area, una bomba! {s}.', 'Che sassata di {p} da lontanissimo! {s}.'];
const GOAL_VOLLEY = ['Al volo! {p} colpisce senza farla cadere: GOL! {s}.', '{p} in coordinazione perfetta, al volo! {s}.'];
const GOAL_BICYCLE = ['ROVESCIATA! {p} in acrobazia, gol da cineteca! {s}.'];
const GOAL_BANK = ['Gol di sponda! {p} sfrutta il rimbalzo. {s}.'];
const GOAL_SUPER = ['Super tiro di {p}: il portiere non la vede! {s}.', 'Tiro infuocato di {p}, rete! {s}.'];
const GOAL_SPECIAL = ['Supermossa di {p}: pallone imprendibile! {s}.'];
const GOAL_PEN = ['Rigore trasformato da {p}! {s}.', '{p} dal dischetto: spiazzato il portiere! {s}.'];
const OWN = ['Autogol! {p} beffa il proprio portiere. {s}.', 'Che sfortuna per {p}: autorete! {s}.'];
const SAVE = ['Che parata di {p}!', '{p} si allunga e dice di no!', 'Riflesso felino di {p}!', '{p} salva la sua porta!'];
const CATCH = ['{p} blocca a terra senza problemi.', 'Presa sicura di {p}.'];
const POST = ['PALO! Il pallone sbatte sul legno!', 'Legno pieno! Ci è mancato un niente!', 'Traversa! Si salva la difesa!'];
const SHOT = ['Ci prova {p}!', 'Conclusione di {p}...', '{p} calcia verso la porta!'];
const SHOT_SUPER = ['{p} carica il super tiro!', 'Tiro potentissimo di {p}!'];
const TACKLE = ['Gran recupero di {p}.', '{p} ruba palla in scivolata.', 'Contrasto vinto da {p}.'];
const TUNNEL = ['Tunnel di {p}! Avversario umiliato!', '{p} gliela passa tra le gambe!'];
const DRIBBLE = ['{p} salta l\'uomo con un dribbling secco.', 'Finta e controfinta di {p}!'];
const FOUL_Y = ['Fallo di {p}: cartellino giallo.', 'L\'arbitro ammonisce {p}.'];
const FOUL_R = ['ROSSO! {p} lascia la sua squadra in inferiorità!', 'Espulso {p}! Entrata da codice penale.'];
const FOUL = ['Fallo di {p} su {v}.', 'Fischia l\'arbitro: {p} ferma {v} irregolarmente.'];
const INJ = ['{v} resta a terra dolorante...', 'Problema fisico per {v}: zoppica vistosamente.'];
const PEN = ['CALCIO DI RIGORE! Sul dischetto va {p}.', 'Rigore! {p} contro {v}: momento decisivo.'];
const CHAIN = ['{t} fa girare palla: {n} passaggi di fila!', 'Tiki-taka {t}: {n} passaggi consecutivi!'];
const CORNER = ['Calcio d\'angolo per {t}.', 'Corner per {t}: saltano tutti in area.'];
const FREEKICK = ['Punizione per {t} in posizione interessante.', 'Calcio piazzato per {t}: si prepara la barriera.'];
const SUB = ['Cambio {t}: entra {i}, esce {o}.'];
const PU = ['{t} prende il power-up {k}!'];
const CAPITO = ['{t} ha studiato la partita: aspettano {k}.', 'Occhio: {t} ha capito {k}!'];
const USCITA = ['{p} esce dai pali con coraggio e si prende il pallone!', 'Uscita perfetta di {p}!'];
const LANCIO = ['Che lancio di {p}! Dalle mani direttamente al compagno.'];
const SPECIAL = ['{p} scatena {k}!'];

function fill(tpl: string, v: Record<string, string | number | undefined>): string {
  return tpl.replace(/\{(\w)\}/g, (_m, k: string) => String(v[k] ?? '?'));
}

export class Cronaca {
  readonly lines: CronacaLine[] = [];
  private n = 0;
  /** Secondi dell'ultima riga "minore" (per non riempire lo schermo). */
  private lastMinor = -99;

  constructor(readonly minorGap = 2.5) {}

  private pick(a: string[]): string {
    return a[this.n++ % a.length];
  }

  /** Riga di cronaca per un evento, o null se l'evento non merita una riga. */
  feed(e: SimEvent, c: CronacaCtx): CronacaLine | null {
    const minute = matchMinute(c.elapsed, c.duration);
    const s = `${c.teams[0]} ${c.score[0]}-${c.score[1]} ${c.teams[1]}`;
    let text: string | null = null;
    let team: 0 | 1 | undefined;
    let key = false;
    let minor = false;
    switch (e.type) {
      case 'whistle':
        key = true;
        if (e.kind === 'start') text = `Fischio d'inizio: ${c.teams[0]} contro ${c.teams[1]}!`;
        else if (e.kind === 'half') text = `Fine primo tempo: ${s}.`;
        else if (e.kind === 'end') text = `Triplice fischio! Finisce ${s}.`;
        else if (e.kind === 'golden') text = 'Parità: si va al golden gol! Chi segna vince!';
        else if (e.kind === 'extra') text = 'Si va ai tempi supplementari!';
        else key = false;
        break;
      case 'goal': {
        const p = e.scorer.replace(' (aut.)', '');
        team = e.team;
        key = true;
        const set = e.own ? OWN : e.pen ? GOAL_PEN : e.volley === 'rovesciata' ? GOAL_BICYCLE : e.volley ? GOAL_VOLLEY : e.special ? GOAL_SPECIAL : e.superGoal ? GOAL_SUPER : e.long ? GOAL_LONG : e.banked ? GOAL_BANK : GOAL;
        text = fill(this.pick(set), { p, s });
        break;
      }
      case 'save':
        team = e.team;
        if (e.catch) {
          minor = true;
          text = fill(this.pick(CATCH), { p: c.name(e.team, e.idx) ?? 'Il portiere' });
        } else {
          key = true;
          text = fill(this.pick(SAVE), { p: c.name(e.team, e.idx) ?? 'il portiere' });
        }
        break;
      case 'post':
        key = true;
        text = this.pick(POST);
        break;
      case 'shot':
        team = e.team;
        minor = true;
        if (e.special) break; // ci pensa la riga della supermossa
        text = fill(this.pick(e.superShot || e.fire ? SHOT_SUPER : SHOT), { p: c.name(e.team, e.idx) ?? c.teams[e.team] });
        break;
      case 'special':
        team = e.team;
        text = fill(this.pick(SPECIAL), { p: e.who, k: e.name.toUpperCase() });
        break;
      case 'capito':
        team = e.team;
        key = true;
        text = fill(this.pick(CAPITO), { t: c.teams[e.team], k: GIOCATE[e.giocata].cronaca });
        break;
      case 'uscita':
        team = e.team;
        key = true;
        text = fill(this.pick(USCITA), { p: c.name(e.team, e.idx) ?? 'il portiere' });
        break;
      case 'lancio':
        team = e.team;
        minor = true;
        text = fill(this.pick(LANCIO), { p: c.name(e.team, e.idx) ?? 'il portiere' });
        break;
      case 'tackle':
        if (!e.won) break;
        team = e.team;
        minor = true;
        text = fill(this.pick(TACKLE), { p: c.name(e.team, e.idx) ?? c.teams[e.team] });
        break;
      case 'trick':
        if (e.kind !== 'tunnel' && e.kind !== 'dribbling') break;
        team = e.team;
        minor = e.kind === 'dribbling';
        text = fill(this.pick(e.kind === 'tunnel' ? TUNNEL : DRIBBLE), { p: e.name });
        break;
      case 'foul':
        team = e.team;
        key = e.card !== 'none';
        minor = e.card === 'none';
        text = fill(this.pick(e.card === 'red' ? FOUL_R : e.card === 'yellow' ? FOUL_Y : FOUL), { p: e.by, v: e.victim });
        if (e.injury) text += ' ' + fill(this.pick(INJ), { v: e.victim });
        break;
      case 'injury':
        team = e.team;
        key = true;
        text = e.kind === 'stiramento' ? `${e.name} si tocca la coscia: stiramento! Ha corso troppo.` : fill(this.pick(INJ), { v: e.name });
        break;
      case 'penalty':
        team = e.team === 0 ? 1 : 0;
        key = true;
        text = fill(this.pick(PEN), { p: e.taker, v: e.keeper });
        break;
      case 'chain':
        if (e.n < 4) break;
        team = e.team;
        text = fill(this.pick(CHAIN), { t: c.teams[e.team], n: e.n });
        break;
      case 'restart':
        if (e.kind === 'angolo') text = fill(this.pick(CORNER), { t: c.teams[e.team] });
        else if (e.kind === 'punizione') text = fill(this.pick(FREEKICK), { t: c.teams[e.team] });
        team = e.team;
        minor = true;
        break;
      case 'freekick':
        team = e.team;
        text = fill(this.pick(FREEKICK), { t: c.teams[e.team] });
        break;
      case 'sub':
        team = e.team;
        key = true;
        text = fill(this.pick(SUB), { t: c.teams[e.team], i: e.inName, o: e.outName });
        break;
      case 'powerup':
        team = e.team;
        minor = true;
        text = fill(this.pick(PU), { t: c.teams[e.team], k: e.kind.toUpperCase() });
        break;
    }
    if (!text) return null;
    if (minor && !key) {
      if (c.elapsed - this.lastMinor < this.minorGap) return null;
      this.lastMinor = c.elapsed;
    }
    const line: CronacaLine = { minute, text, team, key, kind: e.type };
    this.lines.push(line);
    return line;
  }

  /** Momenti chiave per il riepilogo di fine partita (al massimo `max`, i più recenti in fondo). */
  highlights(max = 40): CronacaLine[] {
    const k = this.lines.filter((l) => l.key);
    return k.slice(Math.max(0, k.length - max));
  }
}
