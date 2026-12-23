/**
 * Avversari che imparano. La CPU tiene a mente come attacca il giocatore umano (angolo dei tiri,
 * fascia da cui arriva, modo di concludere) e, quando una giocata si ripete, prende contromisure.
 * Ogni contromisura scopre qualcos'altro: cambiare giocata funziona sempre, e la vecchia
 * viene dimenticata poco a poco.
 *
 * Niente Phaser: la usa la simulazione e si prova nei test.
 */
import { clamp } from './math';
import type { Difficulty } from './types';

/** Giocate che la CPU sa riconoscere, divise in tre famiglie indipendenti. */
export type Giocata =
  // angolo della porta (dall'alto dello schermo)
  | 'alto'
  | 'basso'
  // corsia da cui si entra nella trequarti
  | 'fasciaAlta'
  | 'centro'
  | 'fasciaBassa'
  // come si arriva al tiro
  | 'lontano'
  | 'sponda'
  | 'volo'
  | 'filtrante'
  | 'solo'
  | 'manovra'
  // portiere umano: quanto spesso esce dai pali
  | 'uscite';

export type Famiglia = 'angolo' | 'corsia' | 'modo' | 'portiere';

export const FAMIGLIE: Record<Famiglia, Giocata[]> = {
  angolo: ['alto', 'basso'],
  corsia: ['fasciaAlta', 'centro', 'fasciaBassa'],
  modo: ['lontano', 'sponda', 'volo', 'filtrante', 'solo', 'manovra'],
  portiere: ['uscite'],
};

export interface GiocataInfo {
  /** Nome breve per le scritte in partita. */
  nome: string;
  /** Come lo dice la telecronaca scritta. */
  cronaca: string;
  /** Cosa fa la CPU quando l'ha capita. */
  contro: string;
  /** Il consiglio per il giocatore. */
  consiglio: string;
}

export const GIOCATE: Record<Giocata, GiocataInfo> = {
  alto: { nome: 'tiri sempre in alto', cronaca: 'i tiri nell\'angolo alto', contro: 'il portiere si sposta sull\'angolo alto', consiglio: 'prova l\'angolo basso' },
  basso: { nome: 'tiri sempre in basso', cronaca: 'i tiri nell\'angolo basso', contro: 'il portiere si sposta sull\'angolo basso', consiglio: 'prova l\'angolo alto' },
  fasciaAlta: { nome: 'attacchi sempre in alto', cronaca: 'gli attacchi sulla fascia alta', contro: 'la difesa scivola sulla fascia alta', consiglio: 'cambia fascia' },
  centro: { nome: 'attacchi sempre al centro', cronaca: 'gli attacchi per vie centrali', contro: 'la difesa si stringe al centro', consiglio: 'allarga il gioco sulle fasce' },
  fasciaBassa: { nome: 'attacchi sempre in basso', cronaca: 'gli attacchi sulla fascia bassa', contro: 'la difesa scivola sulla fascia bassa', consiglio: 'cambia fascia' },
  lontano: { nome: 'i tiri da lontano', cronaca: 'i tiri da lontano', contro: 'un difensore esce a coprire il tiro', consiglio: 'entra in area' },
  sponda: { nome: 'i tiri di sponda', cronaca: 'i tiri di sponda', contro: 'il portiere legge il rimbalzo', consiglio: 'tira diretto' },
  volo: { nome: 'i tiri al volo', cronaca: 'i tiri al volo', contro: 'marcano stretto chi aspetta il cross', consiglio: 'tieni la palla a terra' },
  filtrante: { nome: 'i filtranti', cronaca: 'i filtranti', contro: 'la difesa resta bassa', consiglio: 'tira da fuori o vai in dribbling' },
  solo: { nome: 'le azioni da solo', cronaca: 'le azioni solitarie', contro: 'ti raddoppiano in due', consiglio: 'passa la palla: un compagno è libero' },
  manovra: { nome: 'la manovra', cronaca: 'la manovra', contro: 'niente: il gioco di squadra non si legge', consiglio: 'continua così' },
  uscite: { nome: 'le tue uscite', cronaca: 'le uscite del portiere', contro: 'appena esci provano il pallonetto', consiglio: 'aspetta un attimo prima di uscire' },
};

/** Ricordi grezzi: quanto ogni giocata è "fresca" nella testa della CPU. */
export type Ricordi = Partial<Record<Giocata, number>>;

/** Quanto impara in fretta e quanto bene reagisce la CPU. */
const TESTA: Record<Difficulty, { presa: number; forza: number }> = {
  facile: { presa: 0.75, forza: 0.5 },
  normale: { presa: 1, forza: 0.8 },
  difficile: { presa: 1.2, forza: 1 },
};

/** Sotto questo ricordo la CPU non ha ancora capito niente; sopra PIENO reagisce al massimo. */
const SOGLIA = 1.7;
const PIENO = 3;
const MASSIMO = 3.6;
/** Una giocata è "capita" (scritta in partita) quando la contromisura supera questo livello. */
export const CAPITA = 0.15;

export interface Azione {
  corsia: Giocata;
  modo: Giocata;
}

export class Memoria {
  readonly m: Ricordi = {};
  /** Giocate già annunciate al giocatore (per non ripeterlo a ogni gol). */
  private dette = new Set<Giocata>();

  constructor(
    readonly difficulty: Difficulty,
    /** Ricordi delle partite passate contro la stessa squadra. */
    partenza?: Ricordi,
  ) {
    for (const [k, v] of Object.entries(partenza ?? {})) {
      if (k in GIOCATE && typeof v === 'number' && v > 0) this.m[k as Giocata] = Math.min(v, SOGLIA + 0.4);
    }
  }

  /** Contromisura attiva contro una giocata: 0 = nessuna, 1 = massima. */
  livello(g: Giocata): number {
    // la manovra è il gioco normale: serve solo a far dimenticare il resto
    if (g === 'manovra') return 0;
    const v = this.m[g] ?? 0;
    return clamp((v - SOGLIA) / (PIENO - SOGLIA), 0, 1) * TESTA[this.difficulty].forza;
  }

  /** La giocata più prevedibile adesso, o null se il giocatore varia abbastanza. */
  peggiore(): Giocata | null {
    let best: Giocata | null = null;
    let bl = CAPITA;
    for (const g of Object.keys(this.m) as Giocata[]) {
      const l = this.livello(g);
      if (l > bl) {
        bl = l;
        best = g;
      }
    }
    return best;
  }

  /** Tutte le giocate capite, dalla più prevedibile. */
  capite(): Giocata[] {
    return (Object.keys(this.m) as Giocata[]).filter((g) => this.livello(g) >= CAPITA).sort((a, b) => this.livello(b) - this.livello(a));
  }

  /** Una conclusione vista: `peso` 1 per un gol, meno per un tiro parato. */
  vedi(g: Giocata, peso: number) {
    const fam = (Object.keys(FAMIGLIE) as Famiglia[]).find((f) => FAMIGLIE[f].includes(g))!;
    // variare paga: le altre giocate della stessa famiglia si dimenticano
    for (const o of FAMIGLIE[fam]) {
      if (o !== g && this.m[o]) this.m[o] = this.m[o]! * (1 - 0.6 * peso);
      if (o !== g && this.livello(o) < CAPITA) this.dette.delete(o);
    }
    this.m[g] = Math.min(MASSIMO, (this.m[g] ?? 0) + peso * TESTA[this.difficulty].presa);
  }

  /** Giocate capite adesso e non ancora annunciate. */
  novita(): Giocata[] {
    const out = this.capite().filter((g) => !this.dette.has(g));
    for (const g of out) this.dette.add(g);
    return out;
  }

  /** Il tempo passa: i ricordi sbiadiscono piano. */
  passa(dt: number) {
    const f = Math.exp(-dt / 240);
    for (const g of Object.keys(this.m) as Giocata[]) this.m[g] = this.m[g]! * f;
  }

  /** Cosa resta in testa agli avversari per la prossima sfida. */
  daRicordare(): Ricordi {
    const r: Ricordi = {};
    for (const g of Object.keys(this.m) as Giocata[]) {
      const v = Math.round(this.m[g]! * 0.6 * 100) / 100;
      if (v >= 0.4) r[g] = v;
    }
    return r;
  }
}

/** Corsia da cui arriva l'azione: tre strisce del campo. */
export function corsiaDi(y: number, H: number): Giocata {
  return y < H * 0.36 ? 'fasciaAlta' : y > H * 0.64 ? 'fasciaBassa' : 'centro';
}
