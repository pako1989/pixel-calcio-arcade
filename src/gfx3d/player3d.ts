import * as THREE from 'three';
import type { PlayerDef, TeamDef } from '../sim/types';
import { DIGITS } from '../gfx/sprites';
import { SHOE, lookHair, lookSkin } from '../gfx/palette';
import { hex, shade } from '../gfx/px';
import { pixelTex } from './geo';
import { CH, CHANNELS, poseOf, type PoseIn } from './poses';

/** Quota del bacino in piedi: tutte le rotazioni del corpo girano attorno a qui. */
const HIP = 10.6;
/** Altezza del giocatore (la traversa è a 28). */
export const TALL = 24;

const B = { root: 0, torso: 1, head: 2, aL: 3, fL: 4, aR: 5, fR: 6, tL: 7, sL: 8, tR: 9, sR: 10 } as const;

/** Posizione delle ossa in piedi, relativa al genitore (guarda verso +x, la sua destra è +z). */
const BONES: BoneDef[] = [
  { parent: -1, at: [0, HIP, 0] },
  { parent: 0, at: [0, 0.4, 0] },
  { parent: 1, at: [0, 7.6, 0] },
  { parent: 1, at: [0, 6.6, -4.3] },
  { parent: 3, at: [0, -3.7, 0] },
  { parent: 1, at: [0, 6.6, 4.3] },
  { parent: 5, at: [0, -3.7, 0] },
  { parent: 0, at: [0, -0.4, -1.8] },
  { parent: 7, at: [0, -4.9, 0] },
  { parent: 0, at: [0, -0.4, 1.8] },
  { parent: 9, at: [0, -4.9, 0] },
];

export interface BoneDef {
  parent: number;
  at: [number, number, number];
}

/** Come è fatto un calciatore: scheletro, forma e materiali. Le pose sono le stesse per tutti gli stili. */
export interface Kit {
  /** Quota del bacino in piedi. */
  hip: number;
  bones: BoneDef[];
  /** Adatta lo spostamento verticale del bacino alla lunghezza delle gambe. */
  low?: (y: number) => number;
  /** Quanto si allungano le braccia nel tuffo (1 = come nei cartoni). */
  reach?: number;
  geo(def: PlayerDef): THREE.BufferGeometry;
  texture(team: TeamDef, def: PlayerDef): THREE.Texture;
  material(map: THREE.Texture): THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  /** Ritocchi alle ossa dopo la posa (piedi). */
  after?: (bones: THREE.Bone[]) => void;
}

type Rect = [number, number, number, number];
const TEX = 64;
/** Zone del foglio 64x64 di ogni giocatore. */
const R = {
  chest: [0, 0, 16, 16] as Rect,
  back: [16, 0, 16, 16] as Rect,
  flank: [32, 0, 8, 16] as Rect,
  shoulder: [40, 0, 8, 8] as Rect,
  face: [0, 16, 12, 12] as Rect,
  nape: [12, 16, 12, 12] as Rect,
  sideR: [24, 16, 12, 12] as Rect,
  sideL: [36, 16, 12, 12] as Rect,
  scalp: [48, 16, 12, 12] as Rect,
  chin: [48, 28, 4, 4] as Rect,
  shorts: [0, 32, 12, 8] as Rect,
  thigh: [12, 32, 8, 12] as Rect,
  shin: [20, 32, 8, 12] as Rect,
  boot: [28, 32, 8, 4] as Rect,
  arm: [36, 32, 8, 10] as Rect,
  fore: [44, 32, 8, 10] as Rect,
  hand: [52, 32, 4, 4] as Rect,
  hair: [56, 32, 8, 8] as Rect,
  skin: [52, 38, 4, 4] as Rect,
};

interface Faces {
  front: Rect;
  back?: Rect;
  right?: Rect;
  left?: Rect;
  top?: Rect;
  bottom?: Rect;
}

/** Costruisce la mesh del giocatore: una sola geometria, ogni scatola legata a un osso. */
class Body {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  out: number[] = [];
  idx: number[] = [];
  bone: number[] = [];

  /** Scatola con base (y0) e cima (y1) di misure diverse, in coordinate dell'osso. */
  box(bone: number, c: [number, number], y0: number, y1: number, d0: number, w0: number, d1: number, w1: number, f: Faces) {
    const o = BONES_ABS[bone];
    const V = (sx: number, sy: number, sz: number) => {
      const d = sy > 0 ? d1 : d0;
      const w = sy > 0 ? w1 : w0;
      return [o[0] + c[0] + (sx * d) / 2, o[1] + (sy > 0 ? y1 : y0), o[2] + c[1] + (sz * w) / 2];
    };
    const face = (vs: [number, number, number][], n: [number, number, number], r: Rect) => {
      const base = this.pos.length / 3;
      const e = 0.02;
      const [rx, ry, rw, rh] = r;
      // ordine: alto-sinistra, alto-destra, basso-destra, basso-sinistra visti da fuori
      const uvs = [[rx + e, ry + e], [rx + rw - e, ry + e], [rx + rw - e, ry + rh - e], [rx + e, ry + rh - e]];
      vs.forEach((s, i) => {
        this.pos.push(...V(...s));
        this.nor.push(...n);
        const l = Math.sqrt(3);
        this.out.push(s[0] / l, s[1] / l, s[2] / l);
        this.uv.push(uvs[i][0] / TEX, 1 - uvs[i][1] / TEX);
        this.bone.push(bone);
      });
      this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    // chi guarda il fronte (+x) vede la destra del giocatore (+z) alla propria sinistra
    face([[1, 1, 1], [1, 1, -1], [1, -1, -1], [1, -1, 1]], [1, 0, 0], f.front);
    face([[-1, 1, -1], [-1, 1, 1], [-1, -1, 1], [-1, -1, -1]], [-1, 0, 0], f.back ?? f.front);
    face([[-1, 1, 1], [1, 1, 1], [1, -1, 1], [-1, -1, 1]], [0, 0, 1], f.right ?? f.front);
    face([[1, 1, -1], [-1, 1, -1], [-1, -1, -1], [1, -1, -1]], [0, 0, -1], f.left ?? f.right ?? f.front);
    face([[1, 1, -1], [1, 1, 1], [-1, 1, 1], [-1, 1, -1]], [0, 1, 0], f.top ?? f.front);
    face([[-1, -1, -1], [-1, -1, 1], [1, -1, 1], [1, -1, -1]], [0, -1, 0], f.bottom ?? f.top ?? f.front);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aOut', new THREE.Float32BufferAttribute(this.out, 3));
    const si: number[] = [];
    const sw: number[] = [];
    for (const b of this.bone) si.push(b, 0, 0, 0), sw.push(1, 0, 0, 0);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const BONES_ABS: [number, number, number][] = [];
for (const b of BONES) {
  const p = b.parent < 0 ? [0, 0, 0] : BONES_ABS[b.parent];
  BONES_ABS.push([p[0] + b.at[0], p[1] + b.at[1], p[2] + b.at[2]]);
}

const geoCache = new Map<number, THREE.BufferGeometry>();

/** Geometria condivisa: cambia solo il taglio dei capelli (0 corti, 1 ciuffo, 2 lunghi, 3 rasati). */
function bodyGeo(style: number): THREE.BufferGeometry {
  const hit = geoCache.get(style);
  if (hit) return hit;
  const b = new Body();
  // bacino, busto a V, collo
  b.box(B.root, [0, 0], -1.6, 1.4, 3.7, 6.4, 3.7, 6.0, { front: R.shorts });
  b.box(B.torso, [0, 0], 0, 7.3, 3.5, 5.9, 4.1, 7.6, { front: R.chest, back: R.back, right: R.flank, top: R.shoulder });
  b.box(B.torso, [0, 0], 7.0, 8.2, 2.2, 2.4, 2.2, 2.4, { front: R.skin });
  // testa e capelli
  b.box(B.head, [0.1, 0], 0.2, 5.6, 4.7, 4.9, 5.1, 5.3, { front: R.face, back: R.nape, right: R.sideR, left: R.sideL, top: R.scalp, bottom: R.chin });
  const h: Faces = { front: R.hair };
  if (style !== 3) b.box(B.head, [-0.25, 0], 4.7, 6.35, 5.3, 5.8, 4.6, 5.0, h);
  if (style === 1) {
    b.box(B.head, [1.6, 0], 5.6, 7.5, 2.6, 4.4, 1.6, 3.4, h);
    b.box(B.head, [-0.6, 0], 6.0, 6.9, 3, 4, 2.4, 3, h);
  }
  if (style === 2) {
    b.box(B.head, [-2.5, 0], -1.2, 5.2, 1.5, 5.2, 1.6, 5.8, h);
    b.box(B.head, [-0.6, 2.8], 1.0, 5.2, 3.0, 0.8, 3.6, 0.8, h);
    b.box(B.head, [-0.6, -2.8], 1.0, 5.2, 3.0, 0.8, 3.6, 0.8, h);
  }
  // braccia: manica, avambraccio, mano
  for (const [u, f] of [[B.aL, B.fL], [B.aR, B.fR]] as const) {
    b.box(u, [0, 0], -3.9, 0.9, 2.0, 2.0, 2.7, 2.6, { front: R.arm, top: R.shoulder });
    b.box(f, [0, 0], -2.9, 0.3, 1.7, 1.7, 2.0, 1.9, { front: R.fore });
    b.box(f, [0.1, 0], -4.3, -2.8, 1.9, 1.7, 2.0, 1.9, { front: R.hand });
  }
  // gambe: coscia con pantaloncino, calzettone, scarpa
  for (const [t, s] of [[B.tL, B.sL], [B.tR, B.sR]] as const) {
    b.box(t, [0, 0], -5.1, 0.6, 2.5, 2.4, 3.3, 3.1, { front: R.thigh });
    b.box(s, [0, 0], -4.2, 0.4, 1.8, 1.8, 2.5, 2.4, { front: R.shin });
    b.box(s, [0.8, 0], -5.3, -3.9, 4.3, 2.1, 3.0, 2.0, { front: R.boot });
  }
  const g = b.build();
  geoCache.set(style, g);
  return g;
}

/** Dipinge il foglio del giocatore: faccia, maglia con disegno e numero, pantaloncini, calze, scarpe. */
function paint(team: TeamDef, def: PlayerDef): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const c = cv.getContext('2d')!;
  const P = (x: number, y: number, w: number, h: number, col: number) => {
    c.fillStyle = hex(col);
    c.fillRect(x, y, w, h);
  };
  const gk = def.role === 'GK';
  const k = team.colors;
  const shirt = gk ? k.gk : k.shirt;
  const shirt2 = gk ? shade(k.gk, 0.75) : k.shirt2;
  const skin = lookSkin(def.look);
  const hair = lookHair(def.look);
  const ink = 0x1a1222;
  const fabric = (rx: number, ry: number, w: number, h: number, pat: boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let col = shirt;
      if (pat && !gk) {
        if (team.pattern === 'stripes' && Math.floor((x + 1) / 3) % 2 === 1) col = shirt2;
        if (team.pattern === 'hoops' && Math.floor(y / 3) % 2 === 1) col = shirt2;
        if (team.pattern === 'half' && x < w / 2) col = shirt2;
        if (team.pattern === 'sash' && Math.abs(x - y) <= 2) col = shirt2;
      }
      if (y >= h - 2) col = shade(col, 0.88);
      P(rx + x, ry + y, 1, 1, col);
    }
  };
  fabric(0, 0, 16, 16, true);
  fabric(16, 0, 16, 16, true);
  fabric(32, 0, 8, 16, team.pattern === 'hoops');
  P(40, 0, 8, 8, shirt);
  // colletto e stemma
  P(5, 0, 6, 1, shirt2 === shirt ? shade(shirt, 0.7) : shirt2);
  P(6, 0, 4, 2, skin);
  P(11, 4, 2, 2, 0xffd23f);
  // numero sulla schiena, su un fondo che lo rende leggibile
  const lum = ((shirt >> 16) & 255) * 0.3 + ((shirt >> 8) & 255) * 0.59 + (shirt & 255) * 0.11;
  const num = lum > 140 ? ink : 0xffffff;
  const ds = String(def.number);
  const px = ds.length > 1 ? 1 : 2;
  const nw = ds.length * 3 * px + (ds.length - 1);
  if (!gk && team.pattern !== 'plain') P(16 + Math.floor((16 - nw) / 2) - 1, 2, nw + 2, 12, shirt);
  [...ds].forEach((d, i) => {
    DIGITS[Number(d)].forEach((row, y) => [...row].forEach((b, x) => {
      if (b === '1') P(16 + Math.floor((16 - nw) / 2) + i * (3 * px + 1) + x * px, 3 + y * 2, px, 2, num);
    }));
  });
  // testa
  const style = def.look.hairStyle;
  const sk2 = shade(skin, 0.86);
  for (const x of [0, 12, 24, 36, 48]) P(x, 16, 12, 12, skin);
  P(48, 28, 4, 4, sk2);
  const top = style === 3 ? shade(hair, 1.15) : hair;
  P(48, 16, 12, 12, top);
  // fronte
  P(0, 16, 12, style === 3 ? 1 : 3, top);
  if (style !== 3) P(0, 19, 1, 3, hair), P(11, 19, 1, 3, hair);
  if (style === 1) P(3, 19, 5, 1, hair);
  // sopracciglia, occhi, naso, bocca
  P(2, 20, 3, 1, shade(hair, 0.8));
  P(7, 20, 3, 1, shade(hair, 0.8));
  P(2, 21, 3, 2, 0xffffff);
  P(7, 21, 3, 2, 0xffffff);
  P(3, 21, 2, 2, ink);
  P(7, 21, 2, 2, ink);
  P(5, 23, 2, 1, sk2);
  P(4, 25, 4, 1, shade(skin, 0.6));
  if (def.look.beard === 2) {
    P(0, 24, 1, 4, hair), P(11, 24, 1, 4, hair), P(1, 26, 10, 2, hair), P(1, 24, 2, 2, hair), P(9, 24, 2, 2, hair);
  } else if (def.look.beard === 1) P(4, 26, 4, 2, hair);
  // nuca e lati (a destra il viso è verso destra, a sinistra verso sinistra)
  P(12, 16, 12, style === 3 ? 7 : 9, top);
  P(24, 16, style === 3 ? 10 : 12, 3, top);
  P(36 + (style === 3 ? 2 : 0), 16, style === 3 ? 10 : 12, 3, top);
  P(24, 19, 5, style === 3 ? 3 : 5, top);
  P(43, 19, 5, style === 3 ? 3 : 5, top);
  P(30, 21, 2, 3, sk2);
  P(40, 21, 2, 3, sk2);
  if (def.look.beard === 2) P(28, 25, 8, 3, hair), P(36, 25, 8, 3, hair);
  // pantaloncini, cosce, calze, scarpe
  const sh = gk ? shade(k.gk, 0.45) : k.shorts;
  P(0, 32, 12, 8, sh);
  P(0, 32, 12, 1, shade(sh, 0.75));
  P(12, 32, 8, 6, sh);
  P(12, 37, 8, 1, shade(sh, 0.8));
  P(12, 38, 8, 6, skin);
  P(12, 38, 8, 1, sk2);
  const sock = gk ? k.gk : k.socks;
  P(20, 32, 8, 12, sock);
  P(20, 33, 8, 2, shirt2 === sock ? shade(sock, 0.7) : shirt2);
  const boot = def.look.boots ?? SHOE;
  P(28, 32, 8, 4, boot);
  P(28, 35, 8, 1, shade(boot, 0.6));
  P(30, 32, 1, 2, 0xffffff);
  // maniche, avambracci, mani (il portiere ha maniche lunghe e guanti)
  P(36, 32, 8, 10, skin);
  P(36, 32, 8, gk ? 10 : 7, team.pattern === 'half' && !gk ? shirt2 : shirt);
  if (!gk) P(36, 38, 8, 1, shirt2);
  P(44, 32, 8, 10, gk ? shirt : skin);
  P(52, 32, 4, 4, gk ? 0xf4f4f4 : skin);
  P(52, 38, 4, 4, sk2);
  P(56, 32, 8, 8, hair);
  P(56, 32, 8, 1, shade(hair, 1.35));
  P(58, 34, 1, 5, shade(hair, 0.85)), P(61, 34, 1, 5, shade(hair, 0.85));
  return cv;
}

/** Contorno scuro: la stessa mesh gonfiata, vista da dentro. */
function outlineMat(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0x1a1222, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aOut;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + aOut * 0.62;');
  };
  return m;
}

/** Calciatore a scatole in stile arcade. */
const ARCADE_KIT: Kit = {
  hip: HIP,
  bones: BONES,
  geo: (def) => bodyGeo(def.look.hairStyle & 3),
  texture: (team, def) => pixelTex(paint(team, def)),
  material: (map) => new THREE.MeshLambertMaterial({ map }),
};

export class Player3D {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  readonly outline: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private mat: ReturnType<Kit['material']>;
  private cur = new Float32Array(CHANNELS);
  private want = new Float32Array(CHANNELS);
  private yaw = 0;
  private fresh = true;

  constructor(team: TeamDef, def: PlayerDef, outlineM: THREE.Material, private kit: Kit = ARCADE_KIT) {
    this.bones = kit.bones.map((b) => {
      const o = new THREE.Bone();
      o.position.set(...b.at);
      o.rotation.order = 'YXZ';
      return o;
    });
    kit.bones.forEach((b, i) => b.parent >= 0 && this.bones[b.parent].add(this.bones[i]));
    this.mat = kit.material(kit.texture(team, def));
    const geo = kit.geo(def);
    this.mesh = new THREE.SkinnedMesh(geo, this.mat);
    this.mesh.add(this.bones[0]);
    this.root.add(this.mesh);
    this.root.updateMatrixWorld(true);
    const sk = new THREE.Skeleton(this.bones);
    this.mesh.bind(sk);
    this.mesh.castShadow = true;
    this.outline = new THREE.SkinnedMesh(geo, outlineM);
    this.outline.bind(sk, this.mesh.bindMatrix);
    this.root.add(this.outline);
    // i limiti della mesh animata non seguono le ossa: meglio non scartarla mai
    this.mesh.frustumCulled = this.outline.frustumCulled = false;
  }

  /** Cambio in campo: nuova maglia, nuova faccia. */
  repaint(team: TeamDef, def: PlayerDef) {
    this.mat.map?.dispose();
    this.mat.map = this.kit.texture(team, def);
    this.mesh.geometry = this.outline.geometry = this.kit.geo(def);
  }

  tint(c: number | null) {
    this.mat.color.setHex(c ?? 0xffffff);
  }

  /** Teletrasporto (calcio d'inizio, replay): niente sfumatura dalla posa vecchia. */
  snap() {
    this.fresh = true;
  }

  pose(p: PoseIn, x: number, z: number, facing: number, dt: number) {
    const rate = poseOf(p, this.want);
    const k = this.fresh || rate === Infinity ? 1 : 1 - Math.exp(-rate * dt);
    const c = this.cur;
    const w = this.want;
    for (let i = 0; i < CHANNELS; i++) c[i] += (w[i] - c[i]) * k;
    let d = -facing - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (this.fresh ? 1 : 1 - Math.exp(-16 * dt));
    this.fresh = false;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = this.yaw;
    const b = this.bones;
    b[B.root].position.y = this.kit.hip + (this.kit.low?.(c[CH.y]) ?? c[CH.y]);
    b[B.root].rotation.set(c[CH.rx], c[CH.ry], c[CH.rz]);
    b[B.torso].rotation.set(0, c[CH.ty], c[CH.tz]);
    b[B.head].rotation.set(0, c[CH.hy], c[CH.hz]);
    // apertura verso l'esterno: segno opposto sui due lati (e a braccia alzate, dove l'asse si ribalta)
    const up = (a: number) => (Math.cos(a) < 0 ? -1 : 1);
    b[B.aL].rotation.set(c[CH.sL] * up(c[CH.aL]), 0, c[CH.aL]);
    b[B.aL].scale.y = b[B.aR].scale.y = 1 + c[CH.reach] * (this.kit.reach ?? 1);
    b[B.fL].rotation.z = c[CH.eL];
    b[B.aR].rotation.set(-c[CH.sR] * up(c[CH.aR]), 0, c[CH.aR]);
    b[B.fR].rotation.z = c[CH.eR];
    b[B.tL].rotation.set(c[CH.oL], 0, c[CH.lL]);
    b[B.sL].rotation.z = c[CH.kL];
    b[B.tR].rotation.set(-c[CH.oR], 0, c[CH.lR]);
    b[B.sR].rotation.z = c[CH.kR];
    this.kit.after?.(b);
  }

  dispose() {
    this.mat.map?.dispose();
    this.mat.dispose();
    this.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }
}

export { outlineMat };
