/**
 * Calciatore realistico: corpo a proporzioni vere con superfici lisce, articolazioni che si piegano
 * senza spigoli, divisa con pieghe, numero e nome. Usa le stesse pose del calciatore ad arcade.
 */
import * as THREE from 'three';
import type { PlayerDef, TeamDef } from '../../sim/types';
import { SHOE, lookHair, lookSkin } from '../../gfx/palette';
import { hex, mix, shade } from '../../gfx/px';
import type { BoneDef, Kit } from '../player3d';
import { canvas, normalCanvas, Noise, texOf } from './tex';

const HIP = 12.6;
const TEX = 512;
const B = { root: 0, torso: 1, head: 2, aL: 3, fL: 4, aR: 5, fR: 6, tL: 7, sL: 8, tR: 9, sR: 10, bL: 11, bR: 12 } as const;
const SHO = 18.75, ELB = 14.7, KNEE = 6.7, ANK = 1.05, HZ = 1.25, SZ = 2.55;

const BONES: BoneDef[] = [
  { parent: -1, at: [0, HIP, 0] },
  { parent: 0, at: [0, 0.6, 0] },
  { parent: 1, at: [0, 7.3, 0] },
  { parent: 1, at: [0, SHO - HIP - 0.6, -SZ] },
  { parent: 3, at: [0, ELB - SHO, 0] },
  { parent: 1, at: [0, SHO - HIP - 0.6, SZ] },
  { parent: 5, at: [0, ELB - SHO, 0] },
  { parent: 0, at: [0, -0.2, -HZ] },
  { parent: 7, at: [0, KNEE - HIP + 0.2, 0] },
  { parent: 0, at: [0, -0.2, HZ] },
  { parent: 9, at: [0, KNEE - HIP + 0.2, 0] },
  { parent: 8, at: [0, ANK - KNEE, 0] },
  { parent: 10, at: [0, ANK - KNEE, 0] },
];

type V3 = [number, number, number];
type Rect = [number, number, number, number];
/** Zone del foglio 512x512. */
const R = {
  torso: [0, 0, 512, 176] as Rect,
  head: [0, 176, 256, 160] as Rect,
  sleeve: [256, 176, 128, 80] as Rect,
  arm: [384, 176, 128, 160] as Rect,
  hand: [256, 256, 64, 64] as Rect,
  skin: [324, 260, 40, 40] as Rect,
  shorts: [0, 336, 256, 96] as Rect,
  leg: [256, 336, 128, 96] as Rect,
  sock: [384, 336, 128, 96] as Rect,
  boot: [0, 432, 160, 80] as Rect,
  hair: [192, 432, 128, 80] as Rect,
};

interface Ring {
  c: V3;
  /** Raggi: davanti-dietro e di lato (oppure assi interi). */
  rx: number;
  rz: number;
  w: [number, number][];
  v: number;
}

class Skin {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];

  /** Griglia di punti: righe = anelli, colonne = giro. `inside` = centro dell'anello, per orientare le facce. */
  grid(rows: number, seg: number, at: (i: number, j: number) => V3, mid: (i: number) => V3, uv: (i: number, j: number) => [number, number], w: (i: number, p: V3) => [number, number][], r: Rect) {
    const P: V3[][] = [];
    for (let i = 0; i < rows; i++) {
      P.push([]);
      for (let j = 0; j <= seg; j++) P[i].push(at(i, j));
    }
    const N: V3[][] = [];
    let sign = 0;
    for (let i = 0; i < rows; i++) {
      N.push([]);
      for (let j = 0; j <= seg; j++) {
        const a = P[i][(j + 1) % seg], b = P[i][(j - 1 + seg) % seg];
        const c = P[Math.min(rows - 1, i + 1)][j], d = P[Math.max(0, i - 1)][j];
        const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const m = mid(i), p = P[i][j];
        sign += n[0] * (p[0] - m[0]) + n[1] * (p[1] - m[1]) + n[2] * (p[2] - m[2]);
        N[i].push(n);
      }
    }
    const s = sign < 0 ? -1 : 1;
    const base = this.pos.length / 3;
    for (let i = 0; i < rows; i++) for (let j = 0; j <= seg; j++) {
      const n = N[i][j], l = (Math.hypot(...n) || 1) * s, p = P[i][j];
      this.pos.push(...p);
      this.nor.push(n[0] / l, n[1] / l, n[2] / l);
      const [u, v] = uv(i, j);
      this.uv.push((r[0] + 1 + u * (r[2] - 2)) / TEX, 1 - (r[1] + 1 + v * (r[3] - 2)) / TEX);
      const ws = w(i, p).slice(0, 4);
      for (let k = 0; k < 4; k++) this.si.push(ws[k]?.[0] ?? 0), this.sw.push(ws[k]?.[1] ?? 0);
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < seg; j++) {
      const a = base + i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
      if (s > 0) this.idx.push(a, b, c, b, d, c);
      else this.idx.push(a, c, b, b, c, d);
    }
  }

  /** Tubo: anelli orizzontali, `front` = dove cade il davanti nella texture (0..1). */
  tube(rings: Ring[], seg: number, r: Rect, front = 0.25, sq = 1, mod?: (th: number, i: number) => number, dir = -1) {
    this.grid(
      rings.length, seg,
      (i, j) => {
        const q = rings[i], th = dir * Math.PI * 2 * (j / seg - front);
        const c = Math.cos(th), s = Math.sin(th), k = mod ? mod(th, i) : 1;
        const e = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), sq);
        return [q.c[0] + e(c) * q.rx * k, q.c[1], q.c[2] + e(s) * q.rz * k];
      },
      (i) => rings[i].c, (i, j) => [j / seg, rings[i].v], (i) => rings[i].w, r,
    );
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const gau = (v: number, s: number) => Math.exp(-(v * v) / (2 * s * s));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Peso sfumato tra due ossa attorno a un'articolazione. */
const joint = (y: number, at: number, half: number, up: number, low: number): [number, number][] => {
  const k = smooth(at - half, at + half, y);
  return [[up, k], [low, 1 - k]];
};

const HC = 22.2, HH = 1.78;
/** Giro della testa: più punti (e più texture) sul viso. */
const headTh = (u: number) => {
  const t = -(u - 0.5);
  return Math.PI * 2 * t - 0.55 * Math.sin(Math.PI * 2 * t);
};
/** Posizione nella texture (0..1) di un angolo del viso. */
const headU = (th: number) => {
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (headTh(m) > th) a = m;
    else b = m;
  }
  return a;
};

function headAt(th: number, ph: number, grow = 0): V3 {
  const s = Math.pow(Math.max(0, Math.sin(ph)), 0.82), c = Math.cos(ph);
  const cs = Math.cos(th), sn = Math.sin(th);
  const k = Math.max(0, -c);
  const front = Math.max(0, cs);
  const y = HC + c * HH;
  let z = sn * 1.17 * s * (1 - 0.2 * k * k);
  let x = cs * s * (cs > 0 ? 1.34 : 1.5 * (1 - 0.42 * k));
  // la parte bassa del viso resta avanti: mento e mascella
  x += front * (0.2 * smooth(0.35, 0.95, k) - 0.08 * smooth(0.2, 0.9, c));
  const f = front * front;
  const az = Math.abs(z);
  x += f * 0.28 * gau(z, 0.15) * smooth(22.75, 21.82, y) * smooth(21.5, 21.78, y);
  x -= f * 0.15 * gau(az - 0.45, 0.22) * gau(y - 22.38, 0.17);
  x += f * 0.09 * gau(y - 22.74, 0.13) * smooth(1, 0.5, az);
  x += f * 0.08 * gau(z, 0.32) * gau(y - 21.3, 0.12);
  x -= f * 0.06 * gau(z, 0.3) * gau(y - 21.08, 0.09);
  z += Math.sign(z) * 0.07 * gau(y - 22.0, 0.25) * front;
  const l = Math.hypot(x, z) || 1;
  return [0.12 + x + (x / l) * grow * s, y + c * grow, z + (z / l) * grow * s];
}

/** Fin dove scendono i capelli per ogni direzione (angolo dalla cima). */
function hairLine(th: number): number {
  const a = Math.abs(th);
  const front = lerp(0.98, 1.08, smooth(0, 0.7, a));
  const side = 1.5, back = 2.25;
  return a < 1.35 ? lerp(front, side, smooth(0.75, 1.35, a)) : lerp(side, back, smooth(1.6, 2.4, a));
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function bodyGeo(def: PlayerDef): THREE.BufferGeometry {
  const style = def.look.hairStyle & 3;
  const gk = def.role === 'GK';
  const key = `${style}${gk}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const b = new Skin();
  const tv = (y: number) => (20.75 - y) / (20.75 - 11);
  const T = (y: number, x: number, rx: number, rz: number, tor: number): Ring => ({ c: [x, y, 0], rx, rz, v: clamp01(tv(y)), w: tor >= 1 ? [[B.torso, 1]] : [[B.root, 1 - tor], [B.torso, tor]] });
  // maglia: morbida in vita, spalle larghe, petto in fuori; l'orlo rientra
  b.tube([
    T(11.6, 0, 1.3, 1.9, 0), T(11.1, 0, 1.9, 2.72, 0), T(11.5, 0, 1.92, 2.72, 0), T(12.6, 0.02, 1.8, 2.5, 0.15), T(13.6, 0.04, 1.62, 2.2, 0.5),
    T(14.8, 0.06, 1.56, 2.2, 0.85), T(16, 0.1, 1.68, 2.42, 1), T(17.2, 0.14, 1.78, 2.68, 1), T(18.2, 0.12, 1.76, 2.84, 1), T(18.9, 0.04, 1.62, 2.86, 1),
    T(19.5, -0.04, 1.38, 2.55, 1), T(19.95, -0.08, 1.12, 1.9, 1), T(20.25, -0.08, 0.96, 1.28, 1), T(20.55, -0.04, 0.88, 0.98, 1), T(20.62, -0.02, 0.8, 0.86, 1), T(20.2, 0, 0.6, 0.6, 1),
  ], 34, R.torso, 0.25, 0.9, (th, i) => 1 + 0.03 * Math.sin(th * 5 + i) * (i < 6 ? 1 : 0.2));
  // collo
  const S = (y: number, x: number, r: number, w: [number, number][], v = 0.5): Ring => ({ c: [x, y, 0], rx: r, rz: r * 0.95, v, w });
  b.tube([S(19.8, -0.1, 0.95, [[B.torso, 1]], 0.1), S(20.4, -0.08, 0.74, [[B.torso, 0.8], [B.head, 0.2]], 0.4), S(21, -0.06, 0.7, [[B.torso, 0.3], [B.head, 0.7]], 0.7), S(21.7, 0, 0.72, [[B.head, 1]], 0.9)], 12, R.skin);
  // testa
  const HR = 24, HS = 32;
  const headW: [number, number][] = [[B.head, 1]];
  const ph = (i: number, n: number) => 0.03 + (i / (n - 1)) * (Math.PI - 0.06);
  b.grid(HR, HS, (i, j) => headAt(headTh(j / HS), ph(i, HR)), (i) => [0.12, HC + Math.cos(ph(i, HR)) * HH, 0], (i, j) => [j / HS, ph(i, HR) / Math.PI], () => headW, R.head);
  for (const s of [-1, 1]) {
    b.grid(6, 8, (i, j) => {
      const p = (i / 5) * Math.PI, a = (j / 8) * Math.PI * 2;
      return [-0.02 + Math.sin(p) * Math.cos(a) * 0.24, 22.18 + Math.cos(p) * 0.36, s * (1.17 + Math.sin(p) * Math.sin(a) * 0.12)];
    }, (i) => [-0.02, 22.18 + Math.cos((i / 5) * Math.PI) * 0.36, s * 1.17], () => [0.5, 0.5], () => headW, R.skin);
  }
  if (style !== 3) {
    const thick = style === 1 ? 0.26 : style === 2 ? 0.3 : 0.15;
    b.grid(20, 32, (i, j) => {
      const th = headTh(j / 32), p = 0.03 + (i / 19) * 2.5;
      const line = hairLine(th);
      const k = smooth(-0.02, 0.22, line - p);
      const front = Math.max(0, Math.cos(th));
      let g = -0.1 + (thick + 0.1) * k;
      if (style === 1) g += k * 0.42 * front * gau(p - 0.62, 0.32) * (1 + 0.25 * Math.sin(th * 9));
      g += k * 0.035 * Math.sin(th * 13 + p * 7) * Math.sin(p * 11);
      return headAt(th, p, g);
    }, (i) => [0.12, HC + Math.cos(0.03 + (i / 19) * 2.5) * HH, 0], (i, j) => [j / 32, i / 19], () => headW, R.hair);
  }
  if (style === 2) {
    const L = (y: number, x: number, rx: number, rz: number, v: number): Ring => ({ c: [x, y, 0], rx, rz, v, w: y < 20.6 ? [[B.head, 0.6], [B.torso, 0.4]] : headW });
    b.tube([L(23, -0.3, 1.2, 1.2, 0), L(22, -0.35, 1.38, 1.38, 0.3), L(21, -0.4, 1.28, 1.36, 0.6), L(20.1, -0.5, 1.12, 1.3, 0.85), L(19.6, -0.55, 0.8, 0.9, 1)], 20, R.hair, 0.5, 1, (th) => lerp(0.55, 1, smooth(1.25, 1.75, Math.abs(Math.atan2(Math.sin(th), Math.cos(th))))));
  }
  for (const s of [-1, 1] as const) {
    const [ua, fa, th, sh, bo] = s < 0 ? [B.aL, B.fL, B.tL, B.sL, B.bL] : [B.aR, B.fR, B.tR, B.sR, B.bR];
    const z = s * SZ, hz = s * HZ;
    // manica: calotta tonda sulla spalla, poi si allarga
    const A = (y: number, r: number, v: number, dz = 0): Ring => ({ c: [0, y, z + s * dz], rx: r, rz: r * 0.92, v, w: [[ua, 1]] });
    b.tube([A(SHO + 0.86, 0.04, 0), A(SHO + 0.8, 0.34, 0.06), A(SHO + 0.56, 0.66, 0.16), A(SHO + 0.2, 0.85, 0.25), A(SHO - 0.4, 0.9, 0.38), A(SHO - 1.2, 0.86, 0.55), A(SHO - 2.1, 0.86, 0.78), A(SHO - 2.9, 0.93, 1), A(SHO - 2.6, 0.6, 1)], 18, R.sleeve);
    // braccio
    const M = (y: number, r: number, v: number, x = 0): Ring => ({ c: [x, y, z], rx: r, rz: r * 0.9, v, w: joint(y, ELB, 0.6, ua, fa) });
    const av = (y: number) => (SHO - y) / (SHO - 11.2);
    b.tube(([[18, 0.6], [16.8, 0.64, 0.05], [15.8, 0.6, 0.04], [15.1, 0.55], [14.7, 0.53], [14.2, 0.56], [13.5, 0.58, 0.03], [12.6, 0.48], [11.7, 0.37], [11.2, 0.34]] as [number, number, number?][]).map(([y, r, x]) => M(y, gk ? r * 1.08 : r, av(y), x)), 12, R.arm);
    // mano: palmo e dita appena piegate, pollice in avanti
    const gl = gk ? 1.3 : 1;
    const H = (y: number, x: number, rx: number, rz: number, v: number): Ring => ({ c: [x, y, z], rx: rx * gl, rz: rz * gl, v, w: [[fa, 1]] });
    b.tube([H(11.4, 0, 0.34, 0.3, 0), H(11, 0.02, 0.42, 0.26, 0.2), H(10.5, 0.06, 0.52, 0.25, 0.4), H(10.1, 0.12, 0.5, 0.23, 0.55), H(9.5, 0.24, 0.42, 0.2, 0.75), H(9.05, 0.38, 0.3, 0.16, 0.95), H(8.9, 0.42, 0.05, 0.05, 1)], 10, R.hand);
    b.grid(5, 6, (i, j) => {
      const k = i / 4, a = (j / 6) * Math.PI * 2, r = (0.17 * (1 - k * 0.35) * (i === 4 ? 0.2 : 1)) * gl;
      return [0.38 + k * 0.42 + Math.cos(a) * r, 10.8 - k * 0.85, z - s * 0.12 + Math.sin(a) * r];
    }, (i) => [0.38 + (i / 4) * 0.42, 10.8 - (i / 4) * 0.85, z - s * 0.12], () => [0.3, 0.3], () => [[fa, 1]], R.hand);
    // pantaloncino: largo, si muove con la coscia
    const pv = (y: number) => (13.2 - y) / (13.2 - 8);
    const G = (y: number, rx: number, rz: number, k: number, dz = 0, v = pv(y)): Ring => ({ c: [0.02, y, hz + s * dz], rx, rz, v, w: [[B.root, 1 - k], [th, k]] });
    b.tube([G(12.9, 1.2, 0.95, 0), G(12.2, 1.4, 1.08, 0.12), G(11.4, 1.52, 1.18, 0.4), G(10.6, 1.56, 1.26, 0.8, 0.04), G(9.6, 1.58, 1.34, 1, 0.08), G(8.5, 1.62, 1.42, 1, 0.12), G(8.05, 1.64, 1.44, 1, 0.12), G(8.4, 1.2, 1.05, 1, 0.05, 1)], 18, R.shorts, 0.25, 0.92, (t, i) => 1 + 0.035 * Math.sin(t * 6 + i * 0.6) * smooth(1, 6, i), -s);
    // coscia e ginocchio
    const Lg = (y: number, x: number, rx: number, rz: number): Ring => ({ c: [x, y, hz], rx, rz, v: (10 - y) / 5, w: joint(y, KNEE, 0.85, th, sh) });
    b.tube([Lg(10, 0.05, 1.25, 1.1), Lg(8.8, 0.08, 1.16, 1.02), Lg(7.8, 0.08, 0.98, 0.88), Lg(7.2, 0.1, 0.86, 0.79), Lg(6.7, 0.13, 0.83, 0.76), Lg(6.2, 0.08, 0.77, 0.72), Lg(5.6, -0.02, 0.78, 0.72), Lg(5, -0.08, 0.82, 0.76)], 14, R.leg);
    // calzettone con polpaccio
    const C = (y: number, x: number, rx: number, rz: number): Ring => ({ c: [x, y, hz], rx, rz, v: (5.9 - y) / 5, w: y < 1.5 ? [[sh, 0.5], [bo, 0.5]] : [[sh, 1]] });
    b.tube([C(5.6, 0, 0.72, 0.68), C(5.85, 0, 0.84, 0.79), C(5.5, -0.02, 0.88, 0.82), C(4.8, -0.12, 0.96, 0.86), C(4, -0.14, 0.95, 0.84), C(3.1, -0.08, 0.8, 0.72), C(2.2, 0, 0.6, 0.56), C(1.5, 0, 0.54, 0.5), C(0.9, 0, 0.56, 0.48)], 14, R.sock);
    // scarpa: suola piatta, punta affusolata
    const rows: [number, number, number, number][] = [[-1, 0.5, 0.05, 0.05], [-0.95, 0.55, 0.42, 0.34], [-0.6, 0.72, 0.72, 0.5], [0, 0.74, 0.78, 0.54], [0.6, 0.6, 0.64, 0.56], [1.2, 0.46, 0.5, 0.62], [1.8, 0.38, 0.4, 0.62], [2.3, 0.32, 0.3, 0.48], [2.6, 0.28, 0.18, 0.26], [2.68, 0.26, 0.03, 0.04]];
    b.grid(rows.length, 14, (i, j) => {
      const [x, yc, h, w] = rows[i], a = (j / 14) * Math.PI * 2;
      return [x, Math.max(0.08, yc + Math.cos(a) * h), hz + s * 0.06 * Math.max(0, x) + Math.sin(a) * w];
    }, (i) => [rows[i][0], rows[i][1], hz], (i, j) => [rows[i][0] / 3.7 + 0.27, j / 14], () => [[bo, 1]], R.boot);
  }
  const g = b.build();
  geoCache.set(key, g);
  return g;
}

const nz = new Noise(91);

/** Rilievi e ruvidità uguali per tutti: pieghe della stoffa, coste dei calzettoni, ciocche. */
let shared: { normal: THREE.Texture; rough: THREE.Texture } | null = null;
function maps() {
  if (shared) return shared;
  const h = new Float32Array(TEX * TEX);
  const each = (r: Rect, f: (u: number, v: number) => number) => {
    for (let y = 0; y < r[3]; y++) for (let x = 0; x < r[2]; x++) h[(r[1] + y) * TEX + r[0] + x] = f(x / r[2], y / r[3]);
  };
  // pieghe: rumore deformato e "a creste", più fitte in vita e verso le ascelle
  const folds = (u: number, v: number, fx: number, fy: number) => {
    const wx = nz.fbm(u, v, 4, 2) * 0.28, wy = nz.fbm(u + 0.4, v, 3, 2) * 0.3;
    return 1 - Math.abs(nz.fbm(u + wx, v + wy, fx, 3, fy) * 2 - 1);
  };
  each(R.torso, (u, v) => {
    const side = Math.abs(Math.cos(u * Math.PI * 2 - Math.PI)) ** 2;
    return folds(u, v + side * 0.12, 9, 5) * (0.35 + 0.65 * smooth(0.45, 0.95, v) + side * 0.35) * 0.62 + (Math.sin(u * 512 * 1.6) + Math.sin(v * 176 * 1.6)) * 0.012;
  });
  each(R.sleeve, (u, v) => folds(u, v, 6, 5) * 0.5 * smooth(0, 0.4, v));
  each(R.shorts, (u, v) => folds(u, v * 0.7, 9, 3) * (0.35 + 0.5 * v));
  each(R.sock, (u, v) => Math.sin(u * Math.PI * 2 * 22) * 0.1 + folds(u, v, 5, 9) * 0.3 * smooth(0.7, 1, v));
  each(R.hair, (u, v) => nz.fbm(u, v, 34, 2, 5) * 0.9);
  each(R.head, (u, v) => nz.fbm(u, v, 40, 2) * 0.05);
  const normal = texOf(normalCanvas(h, TEX, TEX, 2.6), false);
  const { cv, c } = canvas(TEX, TEX);
  const ro = (r: Rect, v: number) => {
    c.fillStyle = `rgb(0,${Math.round(v * 255)},0)`;
    c.fillRect(...r);
  };
  c.fillStyle = 'rgb(0,200,0)';
  c.fillRect(0, 0, TEX, TEX);
  for (const [r, v] of [[R.torso, 0.78], [R.sleeve, 0.78], [R.shorts, 0.74], [R.sock, 0.95], [R.head, 0.56], [R.arm, 0.55], [R.leg, 0.55], [R.hand, 0.6], [R.skin, 0.58], [R.hair, 0.5], [R.boot, 0.3]] as [Rect, number][]) ro(r, v);
  shared = { normal, rough: texOf(cv, false) };
  return shared;
}

function paint(team: TeamDef, def: PlayerDef): HTMLCanvasElement {
  const { cv, c } = canvas(TEX, TEX);
  const gk = def.role === 'GK';
  const k = team.colors;
  const shirt = gk ? k.gk : k.shirt;
  const shirt2 = gk ? shade(k.gk, 0.7) : k.shirt2;
  const skin = lookSkin(def.look), hair = lookHair(def.look);
  const box = (x: number, y: number, w: number, h: number, col: number, a = 1) => {
    c.globalAlpha = a;
    c.fillStyle = hex(col);
    c.fillRect(x, y, w, h);
    c.globalAlpha = 1;
  };
  const clip = (r: Rect, f: () => void) => {
    c.save();
    c.beginPath();
    c.rect(...r);
    c.clip();
    c.translate(r[0], r[1]);
    f();
    c.restore();
  };
  // maglia: davanti al centro in x=128, schiena in x=384
  clip(R.torso, () => {
    box(0, 0, 512, 176, shirt);
    if (!gk) {
      if (team.pattern === 'stripes') for (let i = 0; i < 512; i += 64) box(i + 48, 0, 32, 176, shirt2);
      if (team.pattern === 'hoops') for (let y = 30; y < 176; y += 52) box(0, y, 512, 26, shirt2);
      if (team.pattern === 'half') box(0, 0, 128, 176, shirt2), box(384, 0, 128, 176, shirt2);
      if (team.pattern === 'sash') for (const x0 of [40, 296]) {
        c.fillStyle = hex(shirt2);
        c.beginPath();
        c.moveTo(x0, 10), c.lineTo(x0 + 42, 10), c.lineTo(x0 + 190, 176), c.lineTo(x0 + 148, 176);
        c.fill();
      }
    }
    // fianchi traspiranti, orlo, colletto
    const trim = shirt2 === shirt ? shade(shirt, 0.65) : shirt2;
    for (const x of [0, 256, 512]) box(x - 9, 45, 18, 131, trim, team.pattern === 'plain' || gk ? 0.9 : 0.35);
    box(0, 166, 512, 1.5, 0, 0.25);
    box(0, 0, 512, 9, trim);
    // stemma e sponsor
    c.fillStyle = '#e8c04a';
    c.beginPath();
    c.moveTo(158, 48), c.lineTo(172, 48), c.lineTo(172, 58), c.lineTo(165, 66), c.lineTo(158, 58);
    c.fill();
    c.fillStyle = hex(shade(shirt, 0.45));
    c.fillRect(163, 51, 4, 9);
    const lum = ((shirt >> 16) & 255) * 0.3 + ((shirt >> 8) & 255) * 0.59 + (shirt & 255) * 0.11;
    const ink = lum > 140 ? '#14141c' : '#ffffff', edge = lum > 140 ? '#ffffff' : '#14141c';
    const word = (t: string, x: number, y: number, size: number, w: number, fat: number) => {
      c.font = `800 ${size}px "Arial Narrow", Roboto, Arial, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      if (team.pattern !== 'plain' && !gk) {
        c.strokeStyle = edge;
        c.lineWidth = fat;
        c.strokeText(t, x, y, w);
      }
      c.fillStyle = ink;
      c.fillText(t, x, y, w);
    };
    word('PIXEL', 128, 84, 19, 80, 3);
    word(String(def.number), 384, 92, 84, 92, 6);
    word(def.name.toUpperCase().slice(0, 14), 384, 40, 17, 104, 3);
    // ombra morbida sotto le braccia
    for (const x of [0, 256, 512]) {
      const g = c.createLinearGradient(x - 46, 0, x + 46, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'), g.addColorStop(0.5, 'rgba(0,0,0,0.3)'), g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - 46, 30, 92, 146);
    }
  });
  clip(R.sleeve, () => {
    box(0, 0, 128, 80, shirt);
    if (!gk && team.pattern === 'hoops') box(0, 26, 128, 20, shirt2);
    box(0, 71, 128, 9, shirt2 === shirt ? shade(shirt, 0.65) : shirt2);
  });
  // pelle: base con variazioni leggere
  const flesh = (r: Rect) => {
    clip(r, () => {
      box(0, 0, r[2], r[3], skin);
      for (let i = 0; i < 90; i++) box((i * 53) % r[2], (i * 37) % r[3], 14, 10, i % 2 ? mix(skin, 0xb04030, 0.35) : shade(skin, 1.08), 0.05);
    });
  };
  for (const r of [R.head, R.arm, R.hand, R.skin, R.leg]) flesh(r);
  if (gk) box(...R.arm, shirt), box(R.arm[0], R.arm[1] + 148, 128, 12, shirt2), box(...R.hand, 0xf0f0f0), box(R.hand[0], R.hand[1] + 22, 64, 14, shirt2);
  else {
    // dita
    for (const x of [6, 16, 26, 36, 46, 56]) box(R.hand[0] + x, R.hand[1] + 34, 1.6, 30, shade(skin, 0.6), 0.5);
    // ginocchia
    box(R.leg[0] + 18, R.leg[1] + 58, 28, 16, mix(skin, 0xa04030, 0.4), 0.3);
  }
  // viso
  clip(R.head, () => {
    const W = 256, H = 160;
    const X = (z: number) => headU(Math.atan2(z, Math.sqrt(Math.max(0.05, 1.5 - z * z)))) * W;
    const Y = (y: number) => (Math.acos(Math.max(-1, Math.min(1, (y - HC) / HH))) / Math.PI) * H;
    const blob = (z: number, y: number, rx: number, ry: number, col: number, a: number) => {
      c.save();
      c.translate(X(z), Y(y));
      c.scale(rx, ry);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      const rgb = `${(col >> 16) & 255},${(col >> 8) & 255},${col & 255}`;
      g.addColorStop(0, `rgba(${rgb},${a})`), g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    };
    const dark = mix(shade(skin, 0.55), 0x5a1a10, 0.25);
    for (const s of [-1, 1]) {
      blob(s * 0.45, 22.42, 17, 9, dark, 0.55);
      blob(s * 0.72, 21.7, 20, 13, 0xc04a3a, 0.16);
      blob(s * 0.16, 21.72, 6, 4, dark, 0.7);
    }
    blob(0, 21.6, 15, 4, dark, 0.4);
    blob(0, 20.7, 60, 12, dark, 0.35);
    for (const s of [-1, 1]) {
      const x = X(s * 0.45), y = Y(22.36);
      c.fillStyle = '#e9e4de';
      c.beginPath();
      c.ellipse(x, y, 8, 3, 0, 0, 7);
      c.fill();
      c.fillStyle = hex(def.look.skin % 5 < 2 && def.number % 3 === 0 ? 0x4a7a94 : 0x3c2414);
      c.beginPath();
      c.arc(x, y - 0.4, 3, 0, 7);
      c.fill();
      c.fillStyle = '#0c0a0a';
      c.beginPath();
      c.arc(x, y - 0.4, 1.5, 0, 7);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.fillRect(x + 0.7, y - 1.8, 1.1, 1.1);
      // palpebra: copre la parte alta dell'iride
      c.fillStyle = hex(shade(skin, 0.72));
      c.beginPath();
      c.ellipse(x, y - 3.4, 9.4, 2.5, 0, 0, 7);
      c.fill();
      c.strokeStyle = hex(shade(skin, 0.3));
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(x, y + 0.9, 8.8, 3.3, 0, Math.PI * 1.05, Math.PI * 1.95);
      c.stroke();
      // sopracciglia
      c.strokeStyle = hex(shade(hair, 0.8));
      c.lineWidth = 3.8;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(X(s * 0.22), Y(22.6));
      c.quadraticCurveTo(X(s * 0.5), Y(22.74), X(s * 0.8), Y(22.55));
      c.stroke();
    }
    // labbra
    const lip = mix(skin, 0x9a3038, 0.45);
    c.fillStyle = hex(lip);
    c.beginPath();
    c.ellipse(X(0), Y(21.28), 21, 3.4, 0, 0, 7);
    c.fill();
    c.strokeStyle = hex(shade(lip, 0.45));
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(X(0) - 20, Y(21.29));
    c.quadraticCurveTo(X(0), Y(21.24), X(0) + 20, Y(21.29));
    c.stroke();
    // capelli dipinti sotto alla chioma (e rasati), barba punteggiata
    const style = def.look.hairStyle & 3, beard = def.look.beard ?? 0;
    const img = c.getImageData(R.head[0], R.head[1], W, H);
    const hr = [(hair >> 16) & 255, (hair >> 8) & 255, hair & 255];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const th = headTh(x / W), p = (y / H) * Math.PI;
      const n = nz.at(x * 0.9, y * 0.9, 999);
      let a = smooth(-0.06, 0.08, hairLine(th) - 0.05 - p) * (style === 3 ? 0.45 + n * 0.35 : 1);
      const yy = HC + Math.cos(p) * HH, zz = Math.abs(Math.sin(th)) * 1.1, ab = Math.abs(th);
      if (beard) {
        const mouth = gau(zz, 0.3) * gau(yy - 21.29, 0.09);
        const chin = beard === 2 ? smooth(21.9 - smooth(0.4, 1.3, ab) * -0.5, 21.45, yy) * smooth(1.75, 1.45, ab) : smooth(21.6, 21.4, yy) * smooth(0.5, 0.38, zz);
        a = Math.max(a, chin * (1 - mouth) * (0.55 + n * 0.4) * smooth(20.3, 20.6, yy));
      } else a = Math.max(a, 0.1 * smooth(21.7, 21.2, yy) * smooth(1.7, 1.2, ab));
      if (a <= 0) continue;
      const i = (y * W + x) * 4;
      for (let q = 0; q < 3; q++) img.data[i + q] += (hr[q] * (0.8 + n * 0.3) - img.data[i + q]) * a;
    }
    c.putImageData(img, R.head[0], R.head[1]);
  });
  // capelli a ciocche
  box(...R.hair, hair);
  for (let x = 0; x < 128; x += 2) box(R.hair[0] + x, R.hair[1], 1, 80, (x * 7) % 5 < 2 ? shade(hair, 1.4) : shade(hair, 0.65), 0.4);
  // pantaloncini, calze, scarpe
  const sh = gk ? shade(k.gk, 0.4) : k.shorts;
  box(...R.shorts, sh);
  const side = sh === shirt ? shirt2 : shirt;
  // la gamba sinistra è specchiata: la banda resta sul fianco esterno
  box(R.shorts[0], R.shorts[1], 7, 96, side), box(R.shorts[0] + 249, R.shorts[1], 7, 96, side);
  box(R.shorts[0], R.shorts[1] + 84, 256, 1.5, 0, 0.3);
  const sock = gk ? k.gk : k.socks;
  box(...R.sock, sock);
  const band = shirt2 === sock ? shade(sock, 0.6) : shirt2;
  box(R.sock[0], R.sock[1] + 6, 128, 7, band), box(R.sock[0], R.sock[1] + 17, 128, 4, band);
  const boot = def.look.boots ?? (def.number % 4 === 0 ? 0xe8e8ea : def.number % 4 === 1 ? 0xf05a28 : def.number % 4 === 2 ? 0x2ad0c0 : SHOE);
  box(...R.boot, boot);
  box(R.boot[0], R.boot[1] + 31, 160, 18, 0x1a1a1e);
  for (const y of [22, 54]) box(R.boot[0] + 50, R.boot[1] + y, 46, 3, shade(boot, 0.45));
  for (let i = 0; i < 5; i++) box(R.boot[0] + 58 + i * 9, R.boot[1], 3, 8, 0xffffff), box(R.boot[0] + 58 + i * 9, R.boot[1] + 72, 3, 8, 0xffffff);
  return cv;
}

export const REAL_KIT: Kit = {
  hip: HIP,
  bones: BONES,
  // gambe più lunghe: a terra il bacino scende di più
  low: (y) => (y < 0 ? y * 1.17 - Math.max(0, -y - 5.2) * 0.35 : y),
  reach: 0.3,
  geo: bodyGeo,
  texture: (team, def) => texOf(paint(team, def), true, false, 8),
  material: (map) => new THREE.MeshStandardMaterial({ map, normalMap: maps().normal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: maps().rough, roughness: 1, metalness: 0 }),
  after: (b) => {
    // piedi: la pianta cerca di restare parallela al terreno
    for (const [t, s, f] of [[B.tL, B.sL, B.bL], [B.tR, B.sR, B.bR]]) {
      const sum = b[B.root].rotation.z + b[t].rotation.z + b[s].rotation.z;
      b[f].rotation.z = Math.max(-0.55, Math.min(0.5, -sum));
    }
  },
};
