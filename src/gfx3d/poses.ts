/**
 * Pose dei calciatori in 3D: da stato della simulazione ad angoli delle articolazioni.
 * Senza three.js né Phaser, così si può provare nei test.
 *
 * Convenzioni: il giocatore guarda verso +x. Angolo z positivo = arto in avanti,
 * ginocchio negativo = piegato indietro, busto negativo = piegato in avanti.
 */
import type { PlayerState } from '../sim/entities';

/** Canali della posa (radianti, tranne `y` che è in unità di campo). */
export const CH = {
  /** Altezza del bacino rispetto a in piedi. */
  y: 0,
  /** Rotazione di tutto il corpo: beccheggio, rollio, imbardata. */
  rz: 1,
  rx: 2,
  ry: 3,
  /** Busto: piega avanti/indietro e torsione. */
  tz: 4,
  ty: 5,
  /** Testa: su/giù e destra/sinistra. */
  hz: 6,
  hy: 7,
  /** Braccia: avanti, apertura, gomito. */
  aL: 8,
  sL: 9,
  eL: 10,
  aR: 11,
  sR: 12,
  eR: 13,
  /** Gambe: avanti, apertura, ginocchio. */
  lL: 14,
  oL: 15,
  kL: 16,
  lR: 17,
  oR: 18,
  kR: 19,
  /** Braccia allungate da cartone animato (0 = normali): nel tuffo le mani superano la testa. */
  reach: 20,
} as const;
export const CHANNELS = 21;
export type PoseArr = Float32Array;

export interface PoseIn {
  state: PlayerState;
  stateT: number;
  speed: number;
  runPhase: number;
  /** Secondi dall'inizio della partita (respiro, saltelli). */
  t: number;
  id: number;
  /** Il giocatore sta caricando il tiro. */
  windup?: boolean;
  /** Portiere con la palla vicina. */
  ready?: boolean;
  /** Rimessa laterale: palla sopra la testa. */
  throwIn?: boolean;
  /** Portiere con la palla in mano. */
  holding?: boolean;
  /** Verso del tuffo nel riferimento del giocatore: +1 = alla sua destra (+z). */
  diveSide?: number;
  /** Era in scivolata prima di finire a terra. */
  wasSlide?: boolean;
  /** Esultanza scelta nel negozio. */
  celebration?: string;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Un ciclo di corsa ogni 4 unità di runPhase, come nello sprite 2D. */
export const RUN_CYCLE = TAU / 4;

function idle(o: PoseArr, t: number, id: number) {
  const b = Math.sin(t * 2.1 + id * 1.7);
  o[CH.y] = b * 0.12 - 0.2;
  o[CH.tz] = -0.06 + b * 0.02;
  o[CH.hy] = Math.sin(t * 0.7 + id * 2.3) * 0.25;
  o[CH.aL] = 0.1 + b * 0.04;
  o[CH.aR] = 0.05 - b * 0.04;
  o[CH.sL] = o[CH.sR] = 0.16;
  o[CH.eL] = o[CH.eR] = 0.35;
  o[CH.oL] = o[CH.oR] = 0.09;
  o[CH.kL] = o[CH.kR] = -0.12;
  o[CH.lL] = o[CH.lR] = 0.06;
}

function run(o: PoseArr, phase: number, speed: number) {
  const f = phase * RUN_CYCLE;
  const k = clamp01(speed / 170);
  const amp = lerp(0.35, 1.0, k);
  const s = Math.sin(f);
  const c = Math.cos(f);
  o[CH.y] = Math.abs(c) * 0.9 * k - 0.5;
  o[CH.rz] = -lerp(0.03, 0.24, k);
  o[CH.ty] = s * 0.22 * k;
  o[CH.hz] = lerp(0.02, 0.14, k);
  o[CH.lL] = s * amp + 0.12;
  o[CH.lR] = -s * amp + 0.12;
  // la gamba che torna avanti si piega
  o[CH.kL] = -(0.18 + Math.max(0, c) * lerp(0.7, 1.7, k));
  o[CH.kR] = -(0.18 + Math.max(0, -c) * lerp(0.7, 1.7, k));
  o[CH.aL] = -s * amp * 0.95;
  o[CH.aR] = s * amp * 0.95;
  o[CH.sL] = o[CH.sR] = 0.18;
  o[CH.eL] = o[CH.eR] = lerp(0.5, 1.5, k);
}

function lying(o: PoseArr) {
  o[CH.y] = -7.8;
  o[CH.rz] = 1.22;
  o[CH.hz] = -0.5;
  o[CH.lR] = 0.3;
  o[CH.kR] = -0.05;
  o[CH.lL] = 0.75;
  o[CH.kL] = -1.5;
  o[CH.aL] = -0.9;
  o[CH.sL] = 0.6;
  o[CH.aR] = 0.7;
  o[CH.sR] = 0.9;
  o[CH.eL] = 0.2;
  o[CH.eR] = 0.5;
}

/**
 * Scrive la posa in `o` e restituisce quanto in fretta ci si arriva
 * (1/s, da usare con 1 - exp(-rate * dt); Infinity = subito).
 */
export function poseOf(p: PoseIn, o: PoseArr): number {
  o.fill(0);
  const st = p.stateT;
  switch (p.state) {
    case 'slide':
      lying(o);
      return 22;
    case 'stun': {
      if (p.wasSlide) {
        if (st < 0.25) {
          lying(o);
          return 22;
        }
      } else if (st < 0.45) {
        // caduta in avanti
        o[CH.y] = -7.6;
        o[CH.rz] = -1.35;
        o[CH.hz] = 0.5;
        o[CH.aL] = 2.3;
        o[CH.aR] = 2.6;
        o[CH.sL] = o[CH.sR] = 0.35;
        o[CH.lL] = -0.1;
        o[CH.kL] = -0.6;
        return 14;
      }
      // si rialza: in ginocchio, mani a terra
      o[CH.y] = -4;
      o[CH.rz] = -0.35;
      o[CH.tz] = -0.5;
      o[CH.lL] = 1.4;
      o[CH.kL] = -1.7;
      o[CH.lR] = 0.2;
      o[CH.kR] = -1.8;
      o[CH.aL] = o[CH.aR] = 0.7;
      return 9;
    }
    case 'dive': {
      const side = p.diveSide ?? 1;
      const k = clamp01(st / 0.45);
      // stacco, volo disteso, atterraggio sul fianco
      o[CH.rx] = side * lerp(0.5, 1.5, ease(clamp01(k * 1.6)));
      o[CH.y] = k < 1 ? lerp(-1, -7.6, k) + Math.sin(k * Math.PI) * 7 : -7.8;
      o[CH.aL] = o[CH.aR] = 2.95;
      o[CH.sL] = o[CH.sR] = -0.08;
      o[CH.eL] = o[CH.eR] = 0.12;
      o[CH.reach] = 0.6;
      const low = side > 0 ? CH.lR : CH.lL;
      const lowK = side > 0 ? CH.kR : CH.kL;
      o[low] = 0.7;
      o[lowK] = -1.1;
      return 26;
    }
    case 'kick': {
      const hit = 0.07;
      if (st < hit) {
        const k = st / hit;
        o[CH.lR] = lerp(-0.9, 1.0, k);
        o[CH.kR] = lerp(-1.5, -0.1, k);
      } else {
        const k = clamp01((st - hit) / 0.28);
        o[CH.lR] = lerp(1.55, 0.2, ease(k));
        o[CH.kR] = -lerp(0.05, 0.4, k);
      }
      o[CH.lL] = -0.15;
      o[CH.kL] = -0.25;
      o[CH.y] = -0.5;
      o[CH.rz] = 0.14;
      o[CH.ty] = 0.35;
      o[CH.hz] = -0.25;
      o[CH.aL] = 0.9;
      o[CH.sL] = 0.8;
      o[CH.aR] = -0.7;
      o[CH.sR] = 0.7;
      o[CH.eL] = o[CH.eR] = 0.35;
      return 45;
    }
    case 'volley': {
      const k = clamp01(st / 0.34);
      const j = Math.sin(k * Math.PI);
      o[CH.y] = j * 8;
      o[CH.rx] = -j * 0.85;
      o[CH.lR] = lerp(-0.8, 1.7, ease(clamp01(k * 1.7)));
      o[CH.oR] = j * 0.7;
      o[CH.kR] = k < 0.4 ? -1.3 : -0.05;
      o[CH.lL] = -0.2;
      o[CH.kL] = -0.9 * j;
      o[CH.sL] = o[CH.sR] = 1.2 * j + 0.15;
      o[CH.eL] = o[CH.eR] = 0.3;
      return 40;
    }
    case 'bicycle': {
      const k = clamp01(st / 0.52);
      // stacco all'indietro, forbice a testa in giù, caduta sulla schiena
      o[CH.rz] = k < 0.5 ? lerp(0, 2.35, ease(k * 2)) : lerp(2.35, 1.5, ease((k - 0.5) * 2));
      o[CH.y] = k < 0.55 ? Math.sin((k / 0.55) * (Math.PI / 2)) * 10 : lerp(10, -7.8, ease((k - 0.55) / 0.45));
      const sc = ease(clamp01((k - 0.15) / 0.4));
      o[CH.lR] = lerp(-0.4, 1.75, sc);
      o[CH.kR] = lerp(-1.5, 0, sc);
      o[CH.lL] = lerp(1.6, 0.3, sc);
      o[CH.kL] = lerp(-0.4, -1.1, sc);
      o[CH.sL] = o[CH.sR] = 1.25;
      o[CH.aL] = o[CH.aR] = -0.5;
      return Infinity;
    }
    case 'celebrate': {
      const c = p.celebration ?? 'salto';
      if (c === 'capriola') {
        const k = (st % 1.2) / 1.2;
        const r = clamp01(k / 0.75);
        o[CH.y] = Math.sin(k * Math.PI) * 15;
        // giro completo in avanti: il corpo arriva dritto a fine salto
        o[CH.rz] = -ease(r) * TAU;
        const tuck = Math.sin(r * Math.PI);
        o[CH.lL] = o[CH.lR] = tuck * 1.9;
        o[CH.kL] = o[CH.kR] = -tuck * 2.1;
        o[CH.aL] = o[CH.aR] = lerp(2.9, 1.2, tuck);
        o[CH.eL] = o[CH.eR] = tuck * 1.4;
        return Infinity;
      }
      if (c === 'scivolata' && st < 1.4) {
        // sulle ginocchia con le braccia larghe
        o[CH.y] = -5.2;
        o[CH.rz] = 0.28;
        o[CH.lL] = o[CH.lR] = 0.15;
        o[CH.kL] = o[CH.kR] = -1.9;
        o[CH.oL] = o[CH.oR] = 0.2;
        o[CH.sL] = o[CH.sR] = 1.75;
        o[CH.hz] = 0.35;
        return 16;
      }
      if (c === 'aeroplano') {
        run(o, p.runPhase, Math.max(90, p.speed));
        o[CH.aL] = o[CH.aR] = 0;
        o[CH.sL] = o[CH.sR] = 1.5;
        o[CH.eL] = o[CH.eR] = 0;
        o[CH.rx] = Math.sin(p.t * 4) * 0.35;
        return 14;
      }
      if (p.speed > 30) {
        run(o, p.runPhase, p.speed);
        o[CH.aR] = 2.8;
        o[CH.eR] = 0.1 + Math.abs(Math.sin(p.t * 9)) * 0.5;
        return 14;
      }
      const j = Math.abs(Math.sin(p.t * 7 + p.id));
      o[CH.y] = j * 5;
      if (c === 'trottola') o[CH.ry] = p.t * 12;
      o[CH.aL] = o[CH.aR] = 2.75;
      o[CH.sL] = o[CH.sR] = 0.25 + (1 - j) * 0.3;
      o[CH.eL] = o[CH.eR] = 0.2 + (1 - j) * 0.6;
      o[CH.kL] = o[CH.kR] = -j * 0.9;
      o[CH.lL] = o[CH.lR] = j * 0.45;
      o[CH.hz] = 0.25;
      return c === 'trottola' ? Infinity : 18;
    }
    case 'sad':
      // mani sui fianchi o in testa, sguardo a terra
      o[CH.y] = -0.4;
      o[CH.tz] = -0.28;
      o[CH.hz] = -0.55;
      if (p.id % 2) {
        o[CH.aL] = o[CH.aR] = 2.5;
        o[CH.eL] = o[CH.eR] = 1.9;
        o[CH.sL] = o[CH.sR] = 0.45;
      } else {
        o[CH.sL] = o[CH.sR] = 0.75;
        o[CH.aL] = o[CH.aR] = -0.35;
        o[CH.eL] = o[CH.eR] = 1.5;
      }
      return 5;
  }
  if (p.throwIn) {
    o[CH.tz] = 0.18;
    o[CH.aL] = o[CH.aR] = 3.0;
    o[CH.sL] = o[CH.sR] = -0.12;
    o[CH.eL] = o[CH.eR] = 0.35;
    o[CH.lL] = 0.3;
    o[CH.lR] = -0.25;
    o[CH.kR] = -0.2;
    return 12;
  }
  if (p.speed > 14) run(o, p.runPhase, p.speed);
  else idle(o, p.t, p.id);
  if (p.holding) {
    o[CH.aL] = o[CH.aR] = 0.75;
    o[CH.sL] = o[CH.sR] = -0.12;
    o[CH.eL] = o[CH.eR] = 1.0;
    return 14;
  }
  if (p.windup) {
    if (p.speed <= 14) {
      o[CH.lR] = -0.85;
      o[CH.kR] = -1.2;
    }
    o[CH.rz] -= 0.1;
    o[CH.sL] = 0.95;
    o[CH.sR] = 0.6;
    o[CH.ty] = -0.3;
    return 14;
  }
  if (p.ready) {
    const b = Math.sin(p.t * 7 + p.id);
    o[CH.y] = -2 + b * 0.25;
    o[CH.tz] = -0.35;
    o[CH.hz] = 0.25;
    if (p.speed <= 14) {
      o[CH.lL] = o[CH.lR] = 0.6;
      o[CH.kL] = o[CH.kR] = -1.0;
      o[CH.oL] = o[CH.oR] = 0.35;
    }
    o[CH.aL] = o[CH.aR] = 0.7;
    o[CH.sL] = o[CH.sR] = 0.75;
    o[CH.eL] = o[CH.eR] = 0.5;
  }
  return 16;
}
