import * as THREE from 'three';
import type { MatchConfig } from '../sim/types';
import { mix } from '../gfx/px';

/** Come gli emettitori della scena 2D: stessi metodi, così gli eventi della partita non cambiano. */
export interface Emitter {
  explode(n: number, x: number, y: number): unknown;
  emitParticleAt(x: number, y: number, n?: number): unknown;
}
export interface MatchFx {
  dust: Emitter;
  spark: Emitter;
  fire: Emitter;
  confetti: Emitter;
  stars: Emitter;
}

interface Kind {
  colors: number[];
  life: [number, number];
  /** Velocità orizzontale e verticale. */
  side: number;
  up: [number, number];
  gravity: number;
  size: number;
  grow: number;
  add: boolean;
  z: number;
}

const MAX = 900;

/** Particelle: due nuvole di punti (normali e luminose) riusate per tutta la partita. */
class Pool {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private size = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private life0 = new Float32Array(MAX);
  private s0 = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private next = 0;
  private c = new THREE.Color();
  readonly scale = { value: 400 };

  constructor(add: boolean, soft = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.scale },
      vertexShader: `attribute vec4 aCol; attribute float aSize; varying vec4 vCol; uniform float uScale;
        void main() { vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uScale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vCol; void main() { ${add ? 'float d = length(gl_PointCoord - 0.5) * 2.0; float a = vCol.a * max(0.0, 1.0 - d);' : soft ? 'float d = length(gl_PointCoord - 0.5) * 2.0; float a = vCol.a * 0.42 * max(0.0, 1.0 - d);' : 'float a = vCol.a;'}
        if (a < 0.01) discard; gl_FragColor = vec4(vCol.rgb, a);
        #include <colorspace_fragment>
      }`,
      transparent: true,
      depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  emit(k: Kind, x: number, y: number, z: number) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * k.side;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([Math.cos(a) * r, k.up[0] + Math.random() * (k.up[1] - k.up[0]), Math.sin(a) * r], i * 3);
    this.life[i] = this.life0[i] = k.life[0] + Math.random() * (k.life[1] - k.life[0]);
    this.s0[i] = k.size * (0.7 + Math.random() * 0.6);
    this.grav[i] = k.gravity;
    this.grow[i] = k.grow;
    this.c.setHex(k.colors[Math.floor(Math.random() * k.colors.length)]);
    this.col.set([this.c.r, this.c.g, this.c.b, 1], i * 4);
  }

  step(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.life0[i]);
      const o = i * 3;
      this.vel[o + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-1.6 * dt);
      this.vel[o] *= drag;
      this.vel[o + 2] *= drag;
      for (let a = 0; a < 3; a++) this.pos[o + a] += this.vel[o + a] * dt;
      if (this.pos[o + 1] < 0.4) {
        this.pos[o + 1] = 0.4;
        this.vel[o + 1] *= -0.3;
      }
      this.size[i] = this.s0[i] * (k + (1 - k) * this.grow[i]);
      this.col[i * 4 + 3] = Math.min(1, k * 1.8);
    }
    for (const n of ['position', 'aCol', 'aSize']) this.points.geometry.attributes[n].needsUpdate = true;
  }
}

const KINDS: Record<keyof MatchFx, Kind> = {
  dust: { colors: [0x6fbf5a], life: [0.3, 0.6], side: 34, up: [12, 42], gravity: 90, size: 2.4, grow: 0.4, add: false, z: 1 },
  spark: { colors: [0xffffff, 0xfff3a0], life: [0.18, 0.42], side: 120, up: [10, 110], gravity: 160, size: 4, grow: 0, add: true, z: 6 },
  fire: { colors: [0xfff1a0, 0xffb21e, 0xff5a1e, 0xe8381e], life: [0.2, 0.42], side: 12, up: [4, 26], gravity: -20, size: 11, grow: 0.1, add: true, z: 0 },
  confetti: { colors: [0xffd23f, 0xff5a5a, 0x3fd0ff, 0x5be37d, 0xffffff, 0xff7ab8], life: [2.2, 3.6], side: 60, up: [-20, 40], gravity: 26, size: 2.8, grow: 1, add: false, z: 90 },
  stars: { colors: [0xffd23f, 0xffffff], life: [0.35, 0.6], side: 80, up: [20, 90], gravity: 120, size: 5, grow: 0, add: true, z: 14 },
};

export class Fx3D implements MatchFx {
  readonly group = new THREE.Group();
  readonly dust: Emitter;
  readonly spark: Emitter;
  readonly fire: Emitter;
  readonly confetti: Emitter;
  readonly stars: Emitter;
  private normal = new Pool(false);
  private glow = new Pool(true);
  /** Polvere e zolle: sbuffi morbidi nel 3D realistico, quadretti in quello arcade. */
  private puff?: Pool;
  private kinds: Record<keyof MatchFx, Kind>;
  /** Quota della palla: scintille e fiamme partono da lì. */
  ballY = 0;

  constructor(groundTint: number, real = false) {
    this.kinds = { ...KINDS, dust: { ...KINDS.dust, colors: [groundTint, mix(groundTint, 0x000000, 0.15), mix(groundTint, 0xffffff, 0.2)] } };
    this.group.add(this.normal.points, this.glow.points);
    if (real) {
      this.puff = new Pool(false, true);
      this.group.add(this.puff.points);
      this.kinds.dust = { ...this.kinds.dust, size: 9, grow: 1.6, gravity: 40, colors: this.kinds.dust.colors.map((c) => mix(c, 0xb8a888, 0.5)) };
      this.kinds.confetti = { ...KINDS.confetti, size: 1.7 };
    }
    const mk = (k: keyof MatchFx): Emitter => ({
      explode: (n, x, y) => this.burst(k, n, x, this.kinds[k].z, y),
      emitParticleAt: (x, y, n = 1) => this.burst(k, n, x, this.kinds[k].z, y),
    });
    this.dust = mk('dust');
    this.spark = mk('spark');
    this.fire = mk('fire');
    this.confetti = mk('confetti');
    this.stars = mk('stars');
  }

  /** Particelle in un punto 3D (y = altezza, z = coordinata y del campo). */
  burst(k: keyof MatchFx, n: number, x: number, y: number, z: number) {
    const kind = this.kinds[k];
    const pool = kind.add ? this.glow : k === 'dust' && this.puff ? this.puff : this.normal;
    for (let i = 0; i < n; i++) pool.emit(kind, x, y, z);
  }

  step(dt: number, viewH: number, fov: number) {
    const k = viewH / (2 * Math.tan((fov * Math.PI) / 360));
    for (const p of [this.normal, this.glow, this.puff]) if (p) p.scale.value = k;
    this.normal.step(dt);
    this.glow.step(dt);
    this.puff?.step(dt);
  }
}

/** Pioggia, neve, folate: una scatola di gocce che segue la telecamera. */
export class Weather3D {
  readonly group = new THREE.Group();
  private rain?: THREE.LineSegments;
  private snow?: THREE.Points;
  private n = 0;
  private p = new Float32Array(0);
  private readonly R = 260;
  private readonly TOP = 230;

  constructor(cfg: MatchConfig) {
    const w = cfg.weather ?? 'sereno';
    const id = cfg.pitch.id;
    if (w === 'pioggia' || w === 'temporale') this.makeRain(w === 'temporale' ? 900 : 600);
    else if (w === 'neve' || (id === 'neve' && w === 'sereno')) this.makeDots(w === 'neve' ? 900 : 380, 0xffffff, 2);
    else if (w === 'vento') this.makeDots(150, id === 'spiaggia' || id === 'deserto' ? 0xf0d890 : 0xc8923a, 2.4);
    else if (id === 'tetto' || id === 'vulcano') this.makeDots(120, id === 'vulcano' ? 0xff8a3a : 0xbfd8ff, 1.5);
    this.p = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i++) this.p.set([(Math.random() * 2 - 1) * this.R, Math.random() * this.TOP, (Math.random() * 2 - 1) * this.R], i * 3);
  }

  private makeRain(n: number) {
    this.n = n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.45, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.group.add(this.rain);
  }

  private makeDots(n: number, color: number, size: number) {
    this.n = n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.group.add(this.snow);
  }

  step(dt: number, cx: number, cz: number, wind: { x: number; y: number }, t: number) {
    if (!this.n) return;
    const { R, TOP, p } = this;
    const wx = wind.x * (this.rain ? 0.7 : 1.4), wz = wind.y * (this.rain ? 0.7 : 1.4);
    const fall = this.rain ? 420 : 34;
    const out = (this.rain ?? this.snow!).geometry.attributes.position as THREE.BufferAttribute;
    const wrap = (v: number, c: number) => ((((v - c + R) % (2 * R)) + 2 * R) % (2 * R)) + c - R;
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      p[o] = wrap(p[o] + wx * dt + (this.rain ? 0 : Math.sin(t + i) * 8 * dt), cx);
      p[o + 1] -= fall * dt * (this.rain ? 1 : 0.7 + (i % 5) * 0.15);
      p[o + 2] = wrap(p[o + 2] + wz * dt, cz);
      if (p[o + 1] < 0) p[o + 1] += TOP;
      if (this.rain) out.array.set([p[o], p[o + 1], p[o + 2], p[o] - wx * 0.025, p[o + 1] + 10, p[o + 2] - wz * 0.025], i * 6);
      else out.array.set([p[o], p[o + 1], p[o + 2]], o);
    }
    out.needsUpdate = true;
  }
}

/** Rete della porta: si gonfia dove arriva il pallone e torna su con un rimbalzo. */
export class Net3D {
  readonly mesh: THREE.LineSegments;
  private base: Float32Array;
  private hit = { y: 0, z: 0 };
  private amp = 0;
  private vel = 0;

  constructor(private side: 0 | 1, W: number, H: number, goalW: number, depth: number, bar: number, color: number) {
    const s = side === 0 ? -1 : 1;
    const x0 = side === 0 ? 0 : W;
    const z0 = H / 2 - goalW / 2;
    const pts: number[] = [];
    const seg = (a: number[], b: number[], n: number) => {
      for (let i = 0; i < n; i++) for (const k of [i / n, (i + 1) / n]) pts.push(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    };
    const back = bar * 0.76;
    const nz = Math.round(goalW / 6), ny = 6, nx = 4;
    for (let i = 0; i <= nz; i++) {
      const z = z0 + (goalW * i) / nz;
      seg([x0 + s * depth, 0, z], [x0 + s * depth, back, z], ny);
      seg([x0, bar, z], [x0 + s * depth, back, z], nx);
    }
    for (let j = 0; j <= ny; j++) seg([x0 + s * depth, (back * j) / ny, z0], [x0 + s * depth, (back * j) / ny, z0 + goalW], nz);
    for (let j = 0; j <= nx; j++) seg([x0 + (s * depth * j) / nx, bar + ((back - bar) * j) / nx, z0], [x0 + (s * depth * j) / nx, bar + ((back - bar) * j) / nx, z0 + goalW], nz);
    for (const z of [z0, z0 + goalW]) {
      for (let j = 0; j <= nx; j++) seg([x0 + (s * depth * j) / nx, 0, z], [x0 + (s * depth * j) / nx, bar + ((back - bar) * j) / nx, z], 3);
      for (let j = 0; j <= ny; j++) seg([x0, (bar * j) / ny, z], [x0 + s * depth, (back * j) / ny, z], 3);
    }
    this.base = new Float32Array(pts);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.base.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
  }

  kick(y: number, z: number, power: number) {
    this.hit = { y, z };
    this.vel = Math.min(170, 60 + power * 0.35);
  }

  step(dt: number) {
    if (Math.abs(this.amp) < 0.05 && Math.abs(this.vel) < 1) return;
    this.vel += (-this.amp * 95 - this.vel * 5) * dt;
    this.amp += this.vel * dt;
    const s = this.side === 0 ? -1 : 1;
    const a = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const d2 = ((this.base[i + 1] - this.hit.y) / 13) ** 2 + ((this.base[i + 2] - this.hit.z) / 20) ** 2;
      arr[i] = this.base[i] + s * this.amp * Math.exp(-d2);
    }
    a.needsUpdate = true;
  }
}
