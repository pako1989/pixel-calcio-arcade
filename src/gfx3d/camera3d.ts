/** Telecamere della partita 3D: calcoli puri, senza three.js, così si provano nei test. */
import { clamp } from '../sim/math';

export type CamMode = 'tv' | 'dietro' | 'alta';
export const CAM_MODES: CamMode[] = ['tv', 'dietro', 'alta'];
export const CAM_NAMES: Record<CamMode, string> = { tv: 'TV', dietro: 'DIETRO', alta: 'DALL\'ALTO' };

export interface CamView {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
}

/**
 * La levetta segue lo schermo: con la telecamera dietro la squadra "su" vuol dire
 * verso la porta avversaria. Restituisce la direzione nel campo.
 */
export function stickToField(mode: CamMode, mx: number, my: number, attackDir: number): [number, number] {
  if (mode !== 'dietro') return [mx, my];
  return attackDir > 0 ? [-my, mx] : [my, -mx];
}

/**
 * Inquadratura per il punto (x, y) del campo. `dir` = verso d'attacco (+1 destra).
 * `behind` = di quanto il giocatore controllato è più indietro del punto inquadrato.
 * `spread` allarga il campo visivo (11 contro 11, palla lontana).
 */
export function camView(mode: CamMode, x: number, y: number, W: number, H: number, dir: number, spread = 1, behind = 0): CamView {
  if (mode === 'dietro') {
    // chi controlli è più indietro della palla: si arretra (e si sale) per non perderlo di vista
    const lag = clamp(behind, 0, 260);
    const back = 118 * spread + lag * 1.12;
    const goalX = dir > 0 ? W : 0;
    // più si è vicini alla porta, più la telecamera guarda verso il centro
    const near = clamp(1 - Math.abs(goalX - x) / (W * 0.6), 0, 1);
    const cy = clamp(y, 30, H - 30);
    return {
      px: x - dir * back,
      py: 66 * spread + lag * 0.22,
      pz: cy + (cy - H / 2) * 0.12 * near,
      tx: x + dir * 72,
      ty: 4,
      tz: cy + (H / 2 - cy) * 0.35 * near,
      fov: 52,
    };
  }
  if (mode === 'alta') {
    const cx = clamp(x, W * 0.2, W * 0.8);
    // margini fissi, non in proporzione: anche sul campo grande la palla sulla linea resta in vista
    const cy = clamp(y, 115, H - 78);
    return { px: cx, py: 330 * spread, pz: cy + 170 * spread, tx: cx, ty: 0, tz: cy + 8, fov: 42 };
  }
  const cx = clamp(x, W * 0.13, W * 0.87);
  const cy = clamp(y, 106, H - 67);
  return { px: cx, py: 122 * spread, pz: cy + 222 * spread, tx: cx, ty: 6, tz: cy - 22, fov: 42 };
}

/** Smorzamento indipendente dai fotogrammi al secondo. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Scossa: cala da sola, l'ampiezza segue il quadrato. */
export class Shake {
  private v = 0;
  add(ms: number, intensity: number) {
    this.v = Math.min(1, Math.max(this.v, Math.sqrt(intensity * 40) * Math.min(1, 0.55 + ms / 900)));
  }
  step(dt: number, t: number): [number, number] {
    this.v = Math.max(0, this.v - dt * 1.9);
    const a = this.v * this.v * 5;
    return [Math.sin(t * 71) * a, Math.sin(t * 93 + 1) * a];
  }
}
