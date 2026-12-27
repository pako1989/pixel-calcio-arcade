import * as THREE from 'three';
import type { Block, MatchConfig, PitchId } from '../sim/types';
import { THEMES } from '../gfx/pitchArt';
import { mix, shade } from '../gfx/px';
import { Rng } from '../sim/math';
import { CROSSBAR, GOAL_DEPTH } from '../sim/match';
import { Geo, pixelTex } from './geo';
import { groundMat, paintPitch, SURFACE, waterNormal } from './real/ground';
import { plantMeshes, ridge, type Range } from './real/plants';
import { boardTexture, fans, flares, grainMat, seatMesh, type Spot } from './real/scenery';

/** Che tipo di posto c'è attorno al campo. */
type Env = 'stadio' | 'palazzetto' | 'neon' | 'neve' | 'montagna' | 'mare' | 'molo' | 'deserto' | 'luna' | 'vulcano' | 'campagna' | 'tetto' | 'citta' | 'sottopasso';

const ENV: Record<PitchId, Env> = {
  stadio: 'stadio', bolgia: 'stadio', palazzetto: 'palazzetto', flipper: 'neon', neve: 'neve', montagna: 'montagna',
  spiaggia: 'mare', lungomare: 'mare', molo: 'molo', deserto: 'deserto', luna: 'luna', vulcano: 'vulcano', fango: 'campagna',
  tetto: 'tetto', quartiere: 'citta', piazza: 'citta', cortile: 'citta', parcheggio: 'citta', mercato: 'citta', oratorio: 'citta',
  mezzanotte: 'citta', sottopasso: 'sottopasso',
};

export interface Sky {
  top: number;
  horizon: number;
  hemiSky: number;
  hemiGround: number;
  hemi: number;
  sun: number;
  sunI: number;
  stars: boolean;
}

/** Colori del cielo e delle luci secondo posto, ora e meteo. */
export function skyFor(cfg: MatchConfig): Sky {
  const id = cfg.pitch.id;
  const night = THEMES[id].night || !!cfg.night;
  const w = cfg.weather ?? 'sereno';
  let s: Sky = night
    ? { top: 0x070a1e, horizon: 0x232a52, hemiSky: 0xaebcff, hemiGround: 0x4a5070, hemi: 1.5, sun: 0xfff2d8, sunI: 2.1, stars: true }
    : { top: 0x3f8fe0, horizon: 0xbfe2f7, hemiSky: 0xdcefff, hemiGround: 0x8a9a70, hemi: 1.75, sun: 0xfff0cf, sunI: 2.5, stars: false };
  if (id === 'luna') s = { ...s, top: 0x020308, horizon: 0x05060f, hemiGround: 0x707480, sun: 0xffffff, sunI: 2.6 };
  if (id === 'vulcano') s = { ...s, top: 0x14060c, horizon: 0x7a2414, hemiSky: 0xffb48a, hemiGround: 0xa03a1a, stars: false };
  if (id === 'deserto' && !night) s = { ...s, top: 0x4aa0dc, horizon: 0xf6dfae, hemiGround: 0xd8b070 };
  if (id === 'flipper') s = { ...s, top: 0x0a0618, horizon: 0x2c1450, hemiSky: 0xc8b0ff, hemiGround: 0x503070 };
  if (id === 'palazzetto') s = { ...s, top: 0x141826, horizon: 0x1d2436, hemi: 1.9, stars: false };
  if (w === 'pioggia' || w === 'temporale' || w === 'neve' || w === 'nebbia') {
    const g = w === 'temporale' ? 0x39435a : w === 'pioggia' ? 0x7f8fa6 : 0xc4ced8;
    const k = night ? 0.25 : 0.8;
    s = { ...s, top: mix(s.top, shade(g, 0.8), k), horizon: mix(s.horizon, g, k), sunI: s.sunI * (night ? 0.85 : 0.5), hemi: s.hemi * (w === 'temporale' ? 0.85 : 1.05), stars: false };
  }
  return s;
}

type SideId = 'n' | 's' | 'w' | 'e';

/** Un lato del campo: coordinate comode (u lungo il lato, v verso l'esterno). */
class Side {
  readonly geo: Geo;
  readonly glow: Geo;
  readonly crowd: Spot[] = [];
  /** Seggiolini (solo 3D realistico). */
  readonly seats: Spot[] = [];
  seatColor = 0;
  /** Riflettori accesi: alone di luce (solo 3D realistico). */
  readonly flares: [number, number, number][] = [];
  readonly len: number;
  constructor(readonly id: SideId, private W: number, private H: number, readonly real = false) {
    this.geo = new Geo(real);
    this.glow = new Geo(real);
    if (real) {
      this.geo.plants = [];
      this.geo.glass = new Geo();
    }
    this.len = id === 'n' || id === 's' ? W : H;
  }
  at(u: number, v: number): [number, number] {
    switch (this.id) {
      case 'n': return [u, -v];
      case 's': return [u, this.H + v];
      case 'w': return [-v, u];
      default: return [this.W + v, u];
    }
  }
  private get along() {
    return this.id === 'n' || this.id === 's';
  }
  /** Scatola: centro (u, v), base y, misure lungo il lato, in altezza e in profondità. */
  box(u: number, v: number, y: number, wu: number, h: number, dv: number, c: number, top?: number, glow = false) {
    const [x, z] = this.at(u, v);
    (glow ? this.glow : this.geo).box(x, y, z, this.along ? wu : dv, h, this.along ? dv : wu, c, { top });
  }
  /** Verso cui guarda chi sta su questo lato (verso il campo). */
  get facing() {
    return { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[this.id];
  }
  seat(u: number, v: number, y: number) {
    const [x, z] = this.at(u, v);
    this.seats.push({ x, y, z, ry: this.facing });
  }
  person(u: number, v: number, y: number) {
    const [x, z] = this.at(u, v);
    this.crowd.push({ x, y, z, ry: this.facing });
  }
}

export interface WorldSide {
  id: SideId;
  group: THREE.Group;
}

/** Oggetto in mezzo al campo. */
export interface Prop3D {
  m: THREE.Mesh;
  x: number;
  z: number;
  r: number;
}

export interface World3D {
  group: THREE.Group;
  props: Prop3D[];
  sides: WorldSide[];
  boards: THREE.Mesh;
  boardTex: THREE.CanvasTexture;
  crowdTime: { value: number };
  excite: { value: number };
  sky: THREE.Object3D;
  /** Quanti tifosi disegnare (0..1): si riduce sui telefoni lenti. */
  crowd(k: number): void;
  /** Superficie dell'acqua, se c'è. */
  water?: THREE.Mesh;
}

const ADS = ['PIXEL COLA', 'GOL!', 'SUPER TIRO', 'RONDINE', 'CALCIO 3D', 'FORZA!', 'ARCADE', '8 BIT TV'];
const AD_COLORS = [0xe0383e, 0x2a7de1, 0xf2b72f, 0x2bb673, 0x8a4fd8, 0xff7a1a];

function adTexture(): THREE.CanvasTexture {
  const cw = 128;
  const cv = document.createElement('canvas');
  cv.width = cw * ADS.length;
  cv.height = 16;
  const c = cv.getContext('2d')!;
  ADS.forEach((a, i) => {
    c.fillStyle = '#' + AD_COLORS[i % AD_COLORS.length].toString(16).padStart(6, '0');
    c.fillRect(i * cw, 0, cw, 16);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.fillRect(i * cw, 0, cw, 2);
    c.fillStyle = '#ffffff';
    c.font = '10px "Press Start 2P", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(a, i * cw + cw / 2, 9);
  });
  const t = pixelTex(cv);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ---------- pezzi di scenario ----------

function pine(g: Geo, x: number, z: number, s: number, snow: boolean) {
  if (g.plants) return void g.plants.push({ kind: 'abete', x, z, s, snow });
  g.cyl(x, 0, z, 2.4 * s, 2 * s, 8 * s, 5, 0x5a3c24);
  const c = snow ? 0x5a8a78 : 0x2f6f38;
  g.cyl(x, 6 * s, z, 12 * s, 5 * s, 13 * s, 6, c, snow ? 0xf4f8ff : shade(c, 1.15));
  g.cyl(x, 17 * s, z, 9 * s, 3 * s, 11 * s, 6, shade(c, 1.1), snow ? 0xf4f8ff : shade(c, 1.2));
  g.cyl(x, 26 * s, z, 6.5 * s, 0, 13 * s, 6, snow ? 0xf4f8ff : shade(c, 1.2));
}
function tree(g: Geo, x: number, z: number, s: number, c = 0x3f8f3a) {
  if (g.plants) return void g.plants.push({ kind: 'albero', x, z, s });
  g.cyl(x, 0, z, 2.6 * s, 2 * s, 14 * s, 5, 0x6a4a2c);
  g.ball(x, 21 * s, z, 11 * s, c, 0.9);
  g.ball(x + 6 * s, 17 * s, z + 3 * s, 7 * s, shade(c, 0.9), 0.9);
}
function palm(g: Geo, x: number, z: number, s: number, rng: Rng) {
  const lean = rng.range(-0.25, 0.25);
  if (g.plants) return void g.plants.push({ kind: 'palma', x, z, s });
  let px = x;
  for (let i = 0; i < 5; i++) {
    g.cyl(px, i * 9 * s, z, 2.4 * s, 1.8 * s, 9.5 * s, 5, i % 2 ? 0x8a6238 : 0x9a7044);
    px += lean * 9 * s;
  }
  const y = 45 * s;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const dx = Math.cos(a), dz = Math.sin(a);
    const p0 = [px, y, z], m = [px + dx * 11 * s, y + 4 * s, z + dz * 11 * s], e = [px + dx * 22 * s, y - 6 * s, z + dz * 22 * s];
    const wx = -dz * 3.4 * s, wz = dx * 3.4 * s;
    const c = i % 2 ? 0x3a9a48 : 0x2f8640;
    const l = [m[0] + wx, m[1] - 1, m[2] + wz], r = [m[0] - wx, m[1] - 1, m[2] - wz];
    g.tri(p0, l, r, c); g.tri(p0, r, l, c);
    g.tri(l, e, r, shade(c, 0.9)); g.tri(l, r, e, shade(c, 0.9));
  }
}
function building(g: Geo, glow: Geo, x: number, z: number, w: number, d: number, h: number, c: number, night: boolean, rng: Rng, y0 = 0) {
  g.box(x, y0, z, w, h, d, c, { top: shade(c, 0.7) });
  g.box(x, y0 + h, z, w + 3, 3, d + 3, shade(c, 0.8));
  const lit = [0xffe08a, 0xffd060, 0xfff0c0];
  const win = (wx: number, wy: number, wz: number, ww: number, wd: number) => {
    const on = night && rng.next() < 0.55;
    (on ? glow : g.glass ?? g).box(wx, wy, wz, ww, 7, wd, on ? rng.pick(lit) : g.glass ? 0x1c2630 : night ? 0x232a44 : 0x7fb4d8);
    if (g.glass) g.box(wx, wy - 1, wz, ww + (wd > ww ? 1.2 : 1.6), 1, wd + (wd > ww ? 1.6 : 1.2), 0xb0a898);
  };
  for (let y = 8; y < h - 9; y += 15) {
    for (let u = -w / 2 + 8; u < w / 2 - 4; u += 13) win(x + u, y0 + y, z - d / 2, 6, 0.8), win(x + u, y0 + y, z + d / 2, 6, 0.8);
    for (let u = -d / 2 + 8; u < d / 2 - 4; u += 13) win(x - w / 2, y0 + y, z + u, 0.8, 6), win(x + w / 2, y0 + y, z + u, 0.8, 6);
  }
}
function tower(s: Side, u: number, v: number, night: boolean) {
  s.box(u, v, 0, 5, 120, 5, 0x5a6078);
  s.box(u, v - 2, 118, 40, 24, 4, 0x3a4058);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) s.box(u - 15 + i * 10, v - 5, 121 + j * 11, 7, 7, 1.5, night ? 0xfffbe0 : 0xd8dce8, undefined, night);
  if (s.real && night) for (const d of [-12, 0, 12]) s.flares.push([s.at(u + d, v - 9)[0], 130, s.at(u + d, v - 9)[1]]);
}
/** Tribuna a gradoni con pubblico; `rows` file, `fill` = quanto è piena. */
function stand(s: Side, v0: number, rows: number, fill: number, rng: Rng, c: { step: number; seat: number; roof?: number }, from = -40, to = s.len + 40) {
  const mid = (from + to) / 2;
  const w = to - from;
  s.box(mid, v0 - 1, 0, w, 11, 2, shade(c.step, 0.8));
  for (let r = 0; r < rows; r++) {
    const v = v0 + 5 + r * 10;
    const h = 7 + r * 7;
    s.box(mid, v, 0, w, h, 10, r % 2 ? c.step : shade(c.step, 1.08), s.real ? undefined : shade(c.seat, r % 2 ? 0.92 : 1));
    s.seatColor = c.seat;
    for (let u = from + 5; u < to - 3; u += 8.4) {
      if (s.real) s.seat(u, v, h);
      if (rng.next() < fill) s.person(u + rng.range(-1, 1), v + rng.range(-1, 1), h);
    }
  }
  const back = v0 + 5 + rows * 10;
  const top = 7 + rows * 7;
  s.box(mid, back, 0, w, top + 26, 4, shade(c.step, 0.7));
  if (c.roof !== undefined) {
    s.box(mid, back - rows * 5 - 2, top + 34, w + 10, 3, rows * 10 + 16, c.roof, shade(c.roof, 1.2));
    for (let u = from + 20; u < to; u += 120) s.box(u, back - 2, top, 3, 36, 3, 0x9aa0b0);
  }
}
/** Rete alta della gabbia, con pali. */
function cage(s: Side, c: number, h = 46) {
  for (let u = 0; u <= s.len; u += 40) s.box(Math.min(u, s.len), 12, 0, 1.8, h, 1.8, c);
  for (const y of [14, h - 1]) s.box(s.len / 2, 12, y, s.len + 24, 1.4, 1.4, c);
  // maglia larga: si legge come rete senza trasparenze costose
  for (let u = 8; u < s.len; u += 8) s.box(u, 12, 14, 0.35, h - 14, 0.35, shade(c, 0.8));
  for (let y = 21; y < h - 2; y += 8) s.box(s.len / 2, 12, y, s.len, 0.35, 0.35, shade(c, 0.8));
}

function people(s: Side, n: number, v: number, rng: Rng) {
  for (let i = 0; i < n; i++) s.person(rng.range(6, s.len - 6), v + rng.range(-5, 7), 0);
}

const HOUSE = [0xd9a86a, 0xc97a5a, 0xe2c79a, 0xb8886a, 0xd8c8a8, 0xa86a5a, 0x9ab0b8];

function dress(env: Env, id: PitchId, s: Side, night: boolean, rng: Rng, crowdK: number) {
  const g = s.geo;
  const L = s.len;
  const longSide = s.id === 'n' || s.id === 's';
  const spot = (u: number, v: number) => s.at(u, v);
  switch (env) {
    case 'stadio': {
      const hot = id === 'bolgia';
      const seat = hot ? 0x8a1c26 : 0x2f5a9a;
      stand(s, longSide ? 34 : 46, longSide ? 9 : 8, 0.86, rng, { step: hot ? 0x4a2a34 : 0x6a7086, seat, roof: hot ? 0x5a1420 : 0x39415c });
      if (longSide) for (const u of [-60, L + 60]) tower(s, u, 40, night);
      break;
    }
    case 'palazzetto': {
      stand(s, longSide ? 32 : 44, 5, 0.75, rng, { step: 0x4a5570, seat: 0xc06a2a });
      s.box(L / 2, 130, 0, L + 320, 170, 6, 0x2a3350);
      for (let u = 0; u <= L; u += 80) s.box(u, 126, 0, 5, 170, 5, 0x3a4668);
      if (s.id === 'n') for (let i = 0; i < 6; i++) s.box(L * (0.1 + i * 0.16), 60, 128, 46, 3, 14, 0xfff6d8, undefined, true);
      break;
    }
    case 'neon': {
      stand(s, 38, 5, 0.6, rng, { step: 0x2a2252, seat: 0x3a2a72 });
      s.box(L / 2, 100, 0, L + 240, 110, 6, 0x1a1236);
      for (let i = 0; i < 3; i++) s.box(L / 2, 96, 30 + i * 30, L + 200, 2.2, 2, [0xff3fa4, 0x39e6ff, 0xffd23f][i], undefined, true);
      for (let u = 0; u <= L; u += 90) s.box(u, 95, 24, 2.2, 74, 2, u % 180 ? 0xff3fa4 : 0x39e6ff, undefined, true);
      break;
    }
    case 'neve':
    case 'montagna': {
      const snow = env === 'neve';
      if (s.id === 'n') {
        s.box(L / 2, 38, 0, 260, 9, 14, 0x7a5232, 0x9a6a42);
        for (let u = L / 2 - 124; u < L / 2 + 126; u += 9) if (rng.next() < crowdK * 2.2) s.person(u, 38, 9);
      } else people(s, 16, 34, rng);
      for (let i = 0; i < L / 16; i++) {
        const [x, z] = spot(rng.range(-80, L + 80), rng.range(75, 210));
        pine(g, x, z, rng.range(0.8, 1.6), snow);
      }
      if (!s.real) for (let i = 0; i < 6; i++) {
        const [x, z] = spot(-250 + i * ((L + 500) / 5), rng.range(520, 640));
        const h = rng.range(190, 330), r = rng.range(170, 230);
        const c = snow ? 0x9ab0c8 : 0x6a8a78;
        g.cyl(x, -10, z, r, r * 0.42, h * 0.58, 6, c);
        g.cyl(x, h * 0.58 - 10, z, r * 0.42, 0, h * 0.42, 6, 0xf6faff);
      }
      if (longSide) for (const u of [-70, L + 70]) {
        const [x, z] = spot(u, 100);
        g.box(x, 0, z, 46, 22, 38, 0x8a5a34);
        g.box(x, 22, z, 54, 20, 46, snow ? 0xf4f8ff : 0xa03a2a, { tw: 0.05 });
      }
      break;
    }
    case 'mare': {
      const cityCage = id === 'lungomare';
      if (cityCage) cage(s, 0xc8ccd2);
      people(s, longSide ? 40 : 16, cityCage ? 26 : 34, rng);
      for (let i = 0; i < L / 90; i++) {
        const [x, z] = spot(rng.range(-60, L + 60), rng.range(60, 150));
        palm(g, x, z, rng.range(0.9, 1.35), rng);
      }
      if (!cityCage && s.id !== 'n') for (let i = 0; i < L / 60; i++) {
        const [x, z] = spot(rng.range(-40, L + 40), rng.range(48, 130));
        g.cyl(x, 0, z, 0.8, 0.8, 26, 5, 0xf4f4f4);
        const c = rng.pick([0xe8443a, 0xf2b72f, 0x2a9fd6, 0xff7ab8]);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2, b = ((k + 1) / 8) * Math.PI * 2;
          const col = k % 2 ? c : 0xffffff;
          const p = [x + Math.cos(a) * 17, 22, z + Math.sin(a) * 17], q = [x + Math.cos(b) * 17, 22, z + Math.sin(b) * 17];
          g.tri(q, p, [x, 30, z], col); g.tri(p, q, [x, 30, z], shade(col, 0.7));
        }
        g.box(x + 14, 0, z + 6, 12, 1.5, 24, c);
      }
      break;
    }
    case 'molo': {
      people(s, longSide ? 30 : 12, 32, rng);
      s.box(L / 2, 32, -6, L + 110, 5.5, 46, 0x7a5434, 0x8f6540);
      for (let u = -30; u <= L + 30; u += 60) s.box(u, 52, -20, 7, 34, 7, 0x5a3c24);
      for (let i = 0; i < 4; i++) {
        const u = rng.range(-150, L + 150), v = rng.range(150, 420);
        s.box(u, v, -6, 60, 14, 22, rng.pick([0xd8423c, 0xf4f4f4, 0x2a7de1]), 0xc89a6a);
        s.box(u - 6, v, 8, 22, 14, 14, 0xf4f4f4, 0x3a4668);
        s.box(u + 14, v, 8, 1.6, 44, 1.6, 0x6a4a2c);
      }
      if (s.id === 'n') {
        const [x, z] = spot(L + 120, 170);
        g.cyl(x, -8, z, 34, 26, 16, 8, 0x6a6e76);
        for (let i = 0; i < 6; i++) g.cyl(x, 8 + i * 20, z, 15 - i, 14 - i, 20, 9, i % 2 ? 0xf4f4f4 : 0xd8303a);
        s.glow.cyl(x, 128, z, 8, 8, 12, 8, 0xfff3a0);
        g.cyl(x, 140, z, 11, 0, 12, 8, 0xd8303a);
      }
      break;
    }
    case 'deserto': {
      people(s, longSide ? 18 : 6, 34, rng);
      if (!s.real) for (let i = 0; i < 9; i++) {
        const [x, z] = spot(rng.range(-250, L + 250), rng.range(230, 560));
        const r = rng.range(90, 190);
        g.cyl(x, -14, z, r, r * 0.25, rng.range(30, 62), 9, 0xd8ae6a, 0xeccb88);
      }
      for (let i = 0; i < L / 130; i++) {
        const [x, z] = spot(rng.range(-60, L + 60), rng.range(60, 130));
        palm(g, x, z, rng.range(0.9, 1.4), rng);
      }
      if (s.id === 'n' || s.id === 'e') for (let i = 0; i < 3; i++) {
        const [x, z] = spot(L * (0.15 + i * 0.36), 560 + i * 40);
        g.cyl(x, -10, z, 170 - i * 34, 0, 210 - i * 44, 4, 0xe0b872);
      }
      if (longSide) for (const u of [30, L - 30]) {
        const [x, z] = spot(u, 70);
        g.box(x, 0, z, 52, 26, 40, u < 100 ? 0xb83a3a : 0x3a6ab8, { tw: 0.1 });
      }
      break;
    }
    case 'luna': {
      people(s, 6, 32, rng);
      for (let i = 0; i < 12; i++) {
        const [x, z] = spot(rng.range(-200, L + 200), rng.range(70, 420));
        const r = rng.range(10, 40);
        g.cyl(x, -1, z, r * 1.3, r, r * 0.3, 10, 0x8f93a0, 0x5a5e6a);
      }
      if (!s.real) for (let i = 0; i < 5; i++) {
        const [x, z] = spot(rng.range(-300, L + 300), rng.range(430, 620));
        g.cyl(x, -10, z, 150, 30, rng.range(50, 120), 7, 0x7a7e8a, 0x8a8e9a);
      }
      if (longSide) for (const u of [L * 0.2, L * 0.75]) {
        const [x, z] = spot(u, 110);
        g.ball(x, 0, z, 40, 0xdfe6f0, 0.85, 10);
        s.glow.box(x, 6, z + (s.id === 'n' ? 38 : -38), 14, 12, 4, 0x7af0ff);
      }
      if (s.id === 'e') {
        const [x, z] = spot(L * 0.2, 190);
        g.cyl(x, 14, z, 15, 15, 74, 9, 0xf4f4f4);
        g.cyl(x, 88, z, 15, 0, 34, 9, 0xd8303a);
        for (let i = 0; i < 4; i++) g.box(x + Math.cos((i * Math.PI) / 2) * 17, 0, z + Math.sin((i * Math.PI) / 2) * 17, 9, 34, 9, 0xd8303a, { tw: 0.3, td: 0.3 });
      }
      break;
    }
    case 'vulcano': {
      people(s, longSide ? 20 : 8, 34, rng);
      for (let i = 0; i < L / 26; i++) {
        const [x, z] = spot(rng.range(-120, L + 120), rng.range(62, 300));
        const r = rng.range(8, 34);
        g.cyl(x, -2, z, r, r * 0.4, r * rng.range(0.8, 1.8), 5, 0x3a2a30, 0x4a363c);
      }
      for (let i = 0; i < 5; i++) {
        const [x, z] = spot(rng.range(-60, L + 60), rng.range(70, 180));
        s.glow.box(x, 0.2, z, rng.range(30, 90), 0.8, rng.range(8, 18), i % 2 ? 0xff6a1a : 0xffa02a, { ry: rng.range(-0.5, 0.5) });
      }
      if (s.id === 'n') {
        const [x, z] = spot(L / 2, 560);
        g.cyl(x, -10, z, 330, 80, 260, 10, 0x2e2026, 0x2e2026);
        s.glow.cyl(x, 246, z, 72, 72, 6, 10, 0xff7a1a);
        if (!s.real) for (const a of [1.2, 1.7, 2.1]) for (let k = 0; k < 7; k++) {
          const r = 82 + k * 32;
          s.glow.box(x + Math.cos(a) * r, 236 - k * 33, z + Math.sin(a) * r, 13 + k * 2, 24, 13, k % 2 ? 0xff8a2a : 0xff5a1a);
        }
      }
      break;
    }
    case 'campagna': {
      if (s.id === 'n') stand(s, 38, 3, 0.55, rng, { step: 0x7a5a3a, seat: 0x9a7448 }, L * 0.22, L * 0.78);
      else people(s, 16, 34, rng);
      for (let i = 0; i < L / 36; i++) {
        const [x, z] = spot(rng.range(-100, L + 100), rng.range(100, 280));
        tree(g, x, z, rng.range(1, 1.8), rng.pick([0x4a8a3a, 0x5a9a3a, 0x3f7a36]));
      }
      for (let u = -40; u < L + 40; u += 26) s.box(u, 62, 0, 3, 13, 3, 0x7a5634);
      s.box(L / 2, 62, 9, L + 90, 2, 1.6, 0x8a6640);
      if (longSide) {
        const [x, z] = spot(s.id === 'n' ? L * 0.92 : 60, 150);
        g.box(x, 0, z, 76, 38, 52, 0xa8362a);
        g.box(x, 38, z, 84, 24, 58, 0x5a3c2c, { td: 0.08 });
      }
      break;
    }
    case 'tetto': {
      people(s, longSide ? 18 : 6, 26, rng);
      s.box(L / 2, 44, 0, L + 90, 10, 6, 0x3b4a66, 0x55658a);
      for (let u = -40; u <= L + 40; u += 34) s.box(u, 44, 10, 1.4, 26, 1.4, 0x7a88a6);
      s.box(L / 2, 44, 35, L + 90, 1.2, 1.2, 0x7a88a6);
      if (s.id === 'n') {
        const [x, z] = spot(40, 34);
        g.cyl(x, 16, z, 13, 13, 24, 9, 0x8a5a3c);
        g.cyl(x, 40, z, 15, 0, 10, 9, 0x5a3c2c);
        for (const d of [[-8, -8], [8, -8], [8, 8], [-8, 8]]) g.box(x + d[0], 0, z + d[1], 2, 16, 2, 0x4a5068);
      }
      for (let i = 0; i < 16; i++) {
        const [x, z] = spot(-260 + i * ((L + 520) / 15), rng.range(150, 380));
        building(g, s.glow, x, z, rng.range(52, 86), rng.range(50, 80), rng.range(260, 430), rng.pick([0x3a4668, 0x4a4a68, 0x2f3a58, 0x54486a]), night, rng, -250);
      }
      break;
    }
    case 'citta': {
      const caged = id === 'quartiere' || id === 'mezzanotte' || id === 'parcheggio';
      if (caged) cage(s, id === 'mezzanotte' ? 0x5a6080 : 0x9aa0a8);
      else if (id === 'cortile') s.box(L / 2, 14, 0, L + 26, 22, 4, 0xb98a56, 0xd0a068);
      people(s, Math.round(L * crowdK * 0.11), caged ? 24 : 32, rng);
      let u = -200;
      while (u < L + 200) {
        const w = rng.range(64, 110);
        const [x, z] = spot(u + w / 2, id === 'cortile' ? 84 : 112);
        const along = s.id === 'n' || s.id === 's';
        building(g, s.glow, x, z, along ? w : 60, along ? 60 : w, rng.range(62, 140), rng.pick(HOUSE), night, rng);
        u += w + 4;
      }
      for (let i = 0; i < 4; i++) {
        const [x, z] = spot(rng.range(0, L), 62);
        if (id !== 'cortile') tree(g, x, z, rng.range(0.8, 1.1));
      }
      if (id === 'mezzanotte' || night) for (let a = 0; a < L; a += 16) s.box(a, 13, 47 + Math.sin(a / 26) * 3, 2.4, 2.4, 2.4, [0xffd23f, 0xff7ab8, 0x6ae6ff][(a / 16) % 3], undefined, true);
      if (id === 'mercato' && longSide) for (let i = 0; i < 5; i++) stall(g, ...spot(70 + i * ((L - 140) / 4), 44), 46, 20, 26, [0xe8443a, 0x2bb673, 0xf2b72f, 0x2a7de1][i % 4]);
      if (id === 'oratorio' && s.id === 'e') {
        const [x, z] = spot(L / 2, 118);
        g.box(x, 0, z, 60, 90, 90, 0xf0ece2);
        g.box(x, 90, z, 66, 34, 96, 0xb8543a, { td: 0.05 });
        g.box(x - 26, 0, z - 62, 30, 150, 30, 0xe8e0d0);
        g.box(x - 26, 150, z - 62, 34, 30, 34, 0xb8543a, { tw: 0, td: 0 });
      }
      break;
    }
    case 'sottopasso': {
      people(s, longSide ? 18 : 6, 24, rng);
      s.box(L / 2, 42, 0, L + 120, 74, 6, 0x4a4e58);
      const tags = [0xff3fa4, 0x39e6ff, 0xffd23f, 0x6ee05a];
      for (let i = 0; i < L / 42; i++) s.box(rng.range(10, L - 10), 38.4, rng.range(8, 40), rng.range(10, 34), rng.range(5, 16), 1, rng.pick(tags));
      s.box(L / 2, 38, 60, L, 2, 2, 0x39e6ff, undefined, true);
      if (s.id === 'n') {
        s.box(L / 2, 96, 74, L + 420, 14, 110, 0x50545e, 0x3a3d46);
        for (let i = 0; i < 5; i++) s.box(L * i * 0.25, 74, 0, 16, 76, 16, 0x5e626c);
      }
      break;
    }
  }
}

/** Bancarella con tendone a strisce. */
function stall(g: Geo, x: number, z: number, w: number, d: number, h: number, c: number) {
  g.box(x, 0, z, w, h * 0.4, d, 0x8a6240, { top: 0xc49a64 });
  for (let i = 0; i < 6; i++) g.box(x - w / 2 + (i + 0.5) * (w / 6), h * 0.4, z, w / 7, 3, d * 0.7, [0xe8443a, 0xff9a2a, 0x6ee05a, 0xf2d24a, 0x8a3fd0, 0xff7ab8][i]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(x + (sx * w) / 2, 0, z + (sz * d) / 2, 1.4, h, 1.4, 0xd8d8d8);
  const n = 8;
  for (let i = 0; i < n; i++) g.box(x - w / 2 + (i + 0.5) * (w / n), h, z, w / n, 5, d + 6, i % 2 ? 0xffffff : c, { td: 0.5 });
}

/** Oggetti rettangolari dentro al campo (auto, bancarelle, pilastri, muretti...). */
export function blockGeo(g: Geo, b: Block) {
  const x = b.x + b.w / 2, z = b.y + b.h / 2;
  const c = b.color ?? 0x8a8d94;
  switch (b.kind) {
    case 'auto':
      g.box(x, 3, z, b.w, 9, b.h, c);
      g.box(x - 2, 12, z, b.w * 0.58, 8, b.h * 0.86, g.smooth ? 0x1a242e : 0x9ad0ff, { tw: 0.75, td: 0.85, top: c });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(x + sx * b.w * 0.3, 0, z + sz * (b.h / 2 - 1.5), 9, 8, 4, 0x1a1a24);
      for (const sz of [-1, 1]) g.box(x + b.w / 2, 6, z + sz * b.h * 0.32, 1, 3, 5, 0xfff3a0), g.box(x - b.w / 2, 6, z + sz * b.h * 0.32, 1, 3, 5, 0xe8303a);
      break;
    case 'bancarella':
      stall(g, x, z, b.w, b.h, b.z, c);
      break;
    case 'pilastro':
      g.box(x, 0, z, b.w, b.z, b.h, 0x9a9ea8);
      for (let y = 0; y < 24; y += 8) g.box(x, y, z, b.w + 0.6, 4, b.h + 0.6, 0xffd23f), g.box(x, y + 4, z, b.w + 0.6, 4, b.h + 0.6, 0x1a1a24);
      break;
    case 'cassonetto':
      g.box(x, 2, z, b.w, 17, b.h, c, { tw: 1.06 });
      g.box(x, 19, z, b.w + 3, 3, b.h + 2, shade(c, 0.7));
      break;
    case 'panchina':
      g.box(x, 7, z, b.w, 2, b.h, 0x9a6a3a);
      for (const s of [-0.4, 0.4]) g.box(x + b.w * s, 0, z, 3, 7, b.h * 0.8, 0x5a6078);
      break;
    case 'canestro': {
      const dir = b.y < 100 ? 1 : -1;
      g.box(x, 0, z, 4, 62, 4, 0x2a7de1);
      g.box(x, 52, z + dir * 6, 34, 22, 2, 0xf4f4f4);
      g.box(x, 57, z + dir * 7.2, 12, 9, 0.6, 0xe8443a);
      g.box(x, 55, z + dir * 13, 11, 1.2, 11, 0xff7a1a);
      break;
    }
    default:
      g.box(x, 0, z, b.w, Math.min(34, b.z), b.h, 0xc99a62, { top: 0xe2b77c });
      for (let y = 5; y < Math.min(34, b.z) - 2; y += 6) g.box(x, y, z, b.w + 0.4, 0.8, b.h + 0.4, 0x9a7244);
  }
}

/** Porta: pali tondi, base e sostegni dietro. La rete si costruisce a parte (si muove). */
export function goalGeo(g: Geo, side: 0 | 1, W: number, H: number, goalW: number, color: number) {
  const x = side === 0 ? 0 : W;
  const o = side === 0 ? -1 : 1;
  const z0 = H / 2 - goalW / 2, z1 = H / 2 + goalW / 2;
  const r = 1.5;
  for (const z of [z0, z1]) {
    g.cyl(x, 0, z, r, r, CROSSBAR + r, 8, color);
    g.box(x + (o * GOAL_DEPTH) / 2, 0, z, GOAL_DEPTH, 1.2, 1.2, shade(color, 0.85));
    g.box(x + o * GOAL_DEPTH, 0, z, 1.2, CROSSBAR * 0.75, 1.2, shade(color, 0.8));
  }
  g.box(x, CROSSBAR - 0.4, H / 2, r * 1.9, r * 1.9, goalW + r * 2, color);
  g.box(x + o * GOAL_DEPTH, 0, H / 2, 1.2, 1.2, goalW, shade(color, 0.85));
}

function crowdMesh(list: Side['crowd'], colors: [number, number], rng: Rng, time: { value: number }, excite: { value: number }): THREE.Group {
  const grp = new THREE.Group();
  const body = new Geo();
  body.box(0, 0, 0, 4.6, 7, 3, 0xffffff, { tw: 0.9 });
  // braccia alzate: si vedono quando saltano
  body.box(-2.9, 4.5, 0.4, 1.2, 5, 1.3, 0xe8e8e8);
  body.box(2.9, 4.5, 0.4, 1.2, 5, 1.3, 0xe8e8e8);
  const head = new Geo();
  head.box(0, 7.2, 0, 3.4, 3.4, 3.2, 0xffffff);
  const mk = (geo: Geo, pick: () => number) => {
    const m = new THREE.InstancedMesh(geo.build(), jumpMat(time, excite), list.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), c = new THREE.Color();
    const r2 = new Rng(77);
    list.forEach((p, i) => {
      const s = r2.range(0.9, 1.12);
      M.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.ry), sc.set(s, s, s));
      m.setMatrixAt(i, M);
      m.setColorAt(i, c.setHex(pick()));
    });
    m.frustumCulled = false;
    grp.add(m);
  };
  const mixed = [0xf2f2f2, 0x3a4a6a, 0xc8a02a, 0x8a3a5a, 0x4a8a5a, 0x5a5a6a];
  mk(body, () => (rng.next() < 0.62 ? colors[rng.next() < 0.7 ? 0 : 1] : rng.pick(mixed)));
  mk(head, () => rng.pick([0xf3cba5, 0xe2ab83, 0xc68a5e, 0x9a6440, 0x6b4428, 0x2a1c14, 0x5c3a20]));
  return grp;
}

/** Materiale del pubblico: ognuno saltella col suo ritmo, più forte quando c'è tensione. */
function jumpMat(time: { value: number }, excite: { value: number }): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = time;
    s.uniforms.uE = excite;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uT; uniform float uE;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float j = abs(sin(uT * (3.0 + uE * 5.0 + ph) + ph * 6.283));
        transformed.y += j * (0.5 + uE * 5.0 * step(ph, 0.25 + uE));`,
      );
  };
  return m;
}

function makeSky(sky: Sky, id: PitchId, rng: Rng, night: boolean): THREE.Group {
  const grp = new THREE.Group();
  const R = 1900;
  const geo = new THREE.SphereGeometry(R, 20, 12);
  const top = new THREE.Color(sky.top), hor = new THREE.Color(sky.horizon), c = new THREE.Color();
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, Math.min(1, pos.getY(i) / R / 0.62));
    c.copy(hor).lerp(top, Math.pow(k, 0.7));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  grp.add(dome);
  const deco = new Geo();
  if (sky.stars || id === 'luna') for (let i = 0; i < 230; i++) {
    const a = rng.range(0, Math.PI * 2), e = rng.range(0.06, 1.3), s = rng.range(2, 6);
    deco.box(Math.cos(a) * Math.cos(e) * 1750, Math.sin(e) * 1750, Math.sin(a) * Math.cos(e) * 1750, s, s, s, rng.pick([0xffffff, 0xbfd0ff, 0xffe8b0]));
  }
  if (id === 'luna') {
    deco.ball(420, 620, -1450, 150, 0x2f7ad0, 1, 16);
    deco.ball(380, 660, -1330, 70, 0x4ab05a, 0.7, 9);
    deco.ball(490, 560, -1330, 50, 0xf4f8ff, 0.5, 9);
  } else if (id !== 'palazzetto' && id !== 'flipper') {
    if (night) deco.ball(-500, 760, -1400, 70, 0xfdf6d8, 1, 14);
    else if (sky.sunI > 2) deco.ball(-700, 860, -1250, 80, 0xfff6c8, 1, 14);
    // nuvole a blocchi
    if (!sky.stars) for (let i = 0; i < 16; i++) {
      const a = rng.range(0, Math.PI * 2), y = rng.range(260, 620), r = rng.range(1150, 1500);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, cc = id === 'vulcano' ? 0x4a1c1c : sky.sunI > 2 ? 0xffffff : mix(sky.horizon, 0xffffff, 0.25);
      for (let k = 0; k < 4; k++) deco.box(x + (k - 1.5) * 80 * Math.sin(a), y + (k % 2) * 18, z - (k - 1.5) * 80 * Math.cos(a), rng.range(80, 130), rng.range(26, 44), rng.range(80, 130), cc);
    }
  }
  if (!deco.empty) {
    const m = new THREE.Mesh(deco.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }));
    m.renderOrder = -9;
    m.frustumCulled = false;
    grp.add(m);
  }
  return grp;
}

/** Terreno attorno al campo e rilievi all'orizzonte (3D realistico). */
const AROUND: Partial<Record<Env, 'erba' | 'sabbia' | 'neve' | 'roccia'>> = { neve: 'neve', montagna: 'erba', campagna: 'erba', mare: 'sabbia', deserto: 'sabbia', luna: 'sabbia', vulcano: 'roccia' };
const RIDGE: Partial<Record<Env, Range>> = { neve: 'neve', montagna: 'monti', campagna: 'colline', luna: 'luna', vulcano: 'lava', deserto: 'dune' };

function waterMat(night: boolean) {
  const n = waterNormal();
  n.repeat.set(38, 38);
  return new THREE.MeshStandardMaterial({ color: night ? 0x0a2236 : 0x14506a, roughness: 0.14, normalMap: n, normalScale: new THREE.Vector2(0.55, 0.55) });
}

/** `real` = disegnatore da usare per il 3D realistico; se manca, stile arcade. */
export function buildWorld(cfg: MatchConfig, pitchCanvas: HTMLCanvasElement, sky: Sky, real?: { renderer: THREE.WebGLRenderer; dome: THREE.Mesh }): World3D {
  const p = cfg.pitch;
  const th = THEMES[p.id];
  const W = p.width, H = p.height;
  const night = th.night || !!cfg.night;
  const env = ENV[p.id];
  const rng = new Rng(4321);
  const group = new THREE.Group();
  const lambert = () => (real ? grainMat() : new THREE.MeshLambertMaterial({ vertexColors: true }));
  const basic = () => new THREE.MeshBasicMaterial({ vertexColors: true });

  // terreno: dintorni, bordo campo, campo (la stessa pixel art della vista dall'alto)
  const around = env === 'mare' ? 0xe3c88a : env === 'citta' && p.id !== 'oratorio' ? shade(th.around, 0.9) : th.around;
  let water: THREE.Mesh | undefined;
  if (env === 'molo' || env === 'mare') {
    const g = new THREE.PlaneGeometry(3400, 3400, 30, 30).rotateX(-Math.PI / 2);
    water = new THREE.Mesh(g, real ? waterMat(night) : new THREE.MeshLambertMaterial({ color: night ? 0x1a4a80 : 0x2a86c8, flatShading: true }));
    water.position.set(W / 2, env === 'molo' ? -14 : -5, H / 2);
    group.add(water);
  }
  if (env !== 'molo' && env !== 'tetto') {
    const far = env === 'mare' ? { x: W + 900, z: H + 520, cz: H / 2 + 170 } : { x: 3400, z: 3400, cz: H / 2 };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(far.x, far.z).rotateX(-Math.PI / 2), real ? groundMat(AROUND[env] ?? 'asfalto', { color: env === 'campagna' ? 0x4a6230 : env === 'montagna' ? 0x486630 : shade(around, 0.8) }, cfg.weather) : new THREE.MeshLambertMaterial({ color: around }));
    m.position.set(W / 2, -0.8, far.cz);
    m.receiveShadow = true;
    group.add(m);
  }
  const apG = new Geo();
  apG.box(W / 2, -6, H / 2, W + 110, 5.6, H + 100, th.apron);
  if (env === 'tetto') apG.box(W / 2, -260, H / 2, W + 110, 254, H + 100, 0x3a4258);
  const ap = new THREE.Mesh(apG.build(), real ? groundMat(SURFACE[p.id], { color: SURFACE[p.id] === 'erba' ? mix(shade(th.apron, 0.7), 0x3c5822, 0.5) : shade(th.apron, 0.85) }, cfg.weather) : lambert());
  ap.receiveShadow = true;
  group.add(ap);
  const flat = () => {
    const crop = document.createElement('canvas');
    crop.width = W;
    crop.height = H;
    const off = (pitchCanvas.width - W) / 2;
    crop.getContext('2d')!.drawImage(pitchCanvas, -off, -off);
    const t = pixelTex(crop);
    t.anisotropy = 8;
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const field = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), real ? groundMat(SURFACE[p.id], { map: paintPitch(p, real.renderer), rough: p.id === 'palazzetto' ? 0.28 : p.id === 'flipper' ? 0.2 : undefined }, cfg.weather) : flat());
  field.position.set(W / 2, 0, H / 2);
  field.receiveShadow = true;
  group.add(field);

  // oggetti in campo
  const obj = new Geo(!!real);
  goalGeo(obj, 0, W, H, p.goalWidth, th.post);
  goalGeo(obj, 1, W, H, p.goalWidth, th.post);
  // muri, auto, bancarelle, statue: una mesh ciascuno, così sfumano se coprono la vista
  const props: Prop3D[] = [];
  const prop = (g: Geo, x: number, z: number, r: number) => {
    const m = new THREE.Mesh(g.build(), real ? grainMat({ transparent: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true }));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    props.push({ m, x, z, r });
  };
  for (const b of p.blocks ?? []) {
    const g = new Geo(!!real);
    blockGeo(g, b);
    prop(g, b.x + b.w / 2, b.y + b.h / 2, Math.hypot(b.w, b.h) / 2);
  }
  for (const o of p.obstacles ?? []) {
    const obj = new Geo(!!real);
    if (o.kind === 'fontana') {
      obj.cyl(o.x, 0, o.y, o.r, o.r, 9, 14, 0xc8bca4, 0x6ab8e8);
      obj.cyl(o.x, 9, o.y, 4, 3, 14, 8, 0xd8ccb4);
      obj.cyl(o.x, 22, o.y, 6, 11, 4, 10, 0xc8bca4, 0x9ad8ff);
    } else {
      obj.box(o.x, 0, o.y, o.r * 1.8, 10, o.r * 1.8, 0x9a907c);
      obj.box(o.x, 10, o.y, 7, 16, 6, 0x8fa89a, { tw: 1.2 });
      obj.box(o.x, 26, o.y, 5, 6, 5, 0x9ab4a6);
      obj.box(o.x + 5, 20, o.y, 3, 14, 3, 0x8fa89a);
    }
    prop(obj, o.x, o.y, o.r);
  }
  // bandierine
  if (!p.cage) for (const [x, z] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    obj.cyl(x, 0, z, 0.5, 0.5, 15, 5, 0xf4f4f4);
    obj.box(x + (x ? -3 : 3), 11, z, 6, 4, 0.4, 0xe8443a);
  }
  const om = new THREE.Mesh(obj.build(), lambert());
  om.castShadow = om.receiveShadow = true;
  group.add(om);

  // cartelloni attorno al campo, con le scritte che scorrono
  const boardTex = real ? boardTexture(ADS, AD_COLORS) : adTexture();
  const bg: number[] = [], uv: number[] = [], nn: number[] = [];
  const bh = p.cage ? 9 : 10, bo = 20;
  const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    const n = Math.hypot(bx - ax, bz - az) / 640;
    const v = [[ax, bh, az, 0, 1], [ax, 0, az, 0, 0], [bx, 0, bz, n, 0], [ax, bh, az, 0, 1], [bx, 0, bz, n, 0], [bx, bh, bz, n, 1]];
    for (const q of v) bg.push(q[0], q[1], q[2]), uv.push(q[3], q[4]), nn.push(nx, 0, nz);
  };
  const gap = p.goalWidth / 2 + 22;
  const gx = GOAL_DEPTH + 10;
  wall(-gx, -bo, W + gx, -bo, 0, 1);
  wall(W + gx, H + bo, -gx, H + bo, 0, -1);
  wall(-gx, H + bo, -gx, H / 2 + gap, 1, 0);
  wall(-gx, H / 2 - gap, -gx, -bo, 1, 0);
  wall(W + gx, -bo, W + gx, H / 2 - gap, -1, 0);
  wall(W + gx, H / 2 + gap, W + gx, H + bo, -1, 0);
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bg, 3));
  bGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const boards = new THREE.Mesh(bGeo, new THREE.MeshBasicMaterial({ map: boardTex, color: night ? 0xffffff : 0xe8e8e8 }));
  group.add(boards);

  // i quattro lati
  const crowdTime = { value: 0 };
  const excite = { value: 0 };
  const sides: WorldSide[] = [];
  for (const id of ['n', 's', 'w', 'e'] as const) {
    const s = new Side(id, W, H, !!real);
    dress(env, p.id, s, night, rng, th.crowd);
    const g = new THREE.Group();
    if (!s.geo.empty) {
      const m = new THREE.Mesh(s.geo.build(), lambert());
      m.receiveShadow = false;
      g.add(m);
    }
    if (!s.glow.empty) g.add(new THREE.Mesh(s.glow.build(), basic()));
    const kit = (id === 'e' ? cfg.away : cfg.home).colors;
    if (s.crowd.length) g.add((real ? fans : crowdMesh)(s.crowd, [kit.shirt, kit.shirt2], rng, crowdTime, excite));
    if (s.seats.length) g.add(seatMesh(s.seats, s.seatColor));
    if (s.geo.plants?.length) g.add(plantMeshes(s.geo.plants));
    if (s.geo.glass && !s.geo.glass.empty) g.add(new THREE.Mesh(s.geo.glass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.6 })));
    if (s.flares.length) g.add(flares(s.flares));
    group.add(g);
    sides.push({ id, group: g });
  }
  const far = real && RIDGE[env];
  if (far) group.add(ridge(far, W, H));
  const crowd = (k: number) => {
    for (const s of sides) s.group.traverse((o) => {
      const full = o.userData.fans as number | undefined;
      if (full) (o as THREE.InstancedMesh).count = Math.ceil(full * k);
    });
  };
  const skyG = real ? new THREE.Group().add(real.dome) : makeSky(sky, p.id, rng, night);
  skyG.position.set(W / 2, 0, H / 2);
  group.add(skyG);
  return { group, props, sides, boards, boardTex, crowdTime, excite, crowd, sky: skyG, water };
}
