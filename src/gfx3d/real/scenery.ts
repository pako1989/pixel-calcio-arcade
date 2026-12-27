/** Scenario realistico: cemento e metallo con grana, seggiolini, tifosi con braccia e testa vere. */
import * as THREE from 'three';
import { Rng } from '../../sim/math';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Geo } from '../geo';
import { canvas, grayCanvas, Noise, texOf } from './tex';

let grain: THREE.Texture | null = null;

/** Materiale per le forme a colori: sporco e grana presi dalla posizione, base più scura vicino a terra. */
export function grainMat(o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  if (!grain) {
    const nz = new Noise(23);
    grain = texOf(grayCanvas(256, (u, v) => 0.1 + nz.fbm(u, v, 5, 6) * 0.8 + (nz.at(u * 256, v * 256, 256) - 0.5) * 0.14), false, true, 8);
  }
  const g = grain;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrain = { value: g };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.0)).xyz; vNw = abs(normal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vNw; uniform sampler2D uGrain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 gp = vNw.y > 0.6 ? vP.xz : vNw.x > vNw.z ? vP.zy : vP.xy;
        float gr = texture2D(uGrain, gp / 46.0).g * 0.55 + texture2D(uGrain, gp / 210.0).g * 0.45;
        diffuseColor.rgb *= 0.5 + gr;
        diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 11.0, vP.y));`);
  };
  m.customProgramCacheKey = () => 'grana';
  return m;
}

export interface Spot {
  x: number;
  y: number;
  z: number;
  ry: number;
}

/** Tante copie della stessa forma, con colore e misura proprie. */
export function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, list: Spot[], color: (i: number) => number, size: (i: number) => number = () => 1): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), c = new THREE.Color(), p = new THREE.Vector3();
  list.forEach((s, i) => {
    m.setMatrixAt(i, M.compose(p.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.ry), sc.setScalar(size(i))));
    m.setColorAt(i, c.setHex(color(i)));
  });
  m.computeBoundingSphere();
  return m;
}

/** Seggiolino di plastica: seduta e schienale. */
export function seatMesh(list: Spot[], color: number): THREE.InstancedMesh {
  const g = new Geo();
  g.box(0, 3.2, 0.2, 6.4, 0.8, 4.4, 0xffffff);
  g.box(0, 3.4, -2, 6.4, 6, 0.9, 0xe8e8e8, { tw: 0.86 });
  return scatter(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }), list, () => color);
}

const FAN_MAT = (time: { value: number }, excite: { value: number }) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = time;
    s.uniforms.uE = excite;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uT; uniform float uE;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float j = abs(sin(uT * (2.4 + uE * 4.0 + ph) + ph * 6.283));
        transformed.y += j * (0.12 + uE * 3.6 * step(ph, 0.2 + uE));
        transformed.x += sin(uT * (0.9 + ph) + ph * 40.0) * position.y * 0.022;
        transformed.z += sin(uT * 0.7 + ph * 90.0) * position.y * 0.015;`);
  };
  m.customProgramCacheKey = () => 'tifoso';
  return m;
};

/** Forma a tubi con normali morbide. */
function limb(g: { p: number[]; n: number[]; c: number[] }, rings: [number, number, number, number, number, number][], seg: number) {
  const P = rings.map(([x, y, z, rx, rz]) => Array.from({ length: seg }, (_, j) => {
    const a = (j / seg) * Math.PI * 2;
    return [x + Math.cos(a) * rx, y, z + Math.sin(a) * rz, Math.cos(a), Math.sin(a)];
  }));
  const put = (i: number, j: number) => {
    const q = P[i][j % seg], c = rings[i][5];
    g.p.push(q[0], q[1], q[2]);
    g.n.push(q[3], i === rings.length - 1 ? 0.9 : 0.15, q[4]);
    g.c.push(c, c, c);
  };
  // gli anelli vanno dal basso verso l'alto
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
    put(i, j), put(i + 1, j), put(i, j + 1);
    put(i, j + 1), put(i + 1, j), put(i + 1, j + 1);
  }
}
function limbGeo(f: (g: { p: number[]; n: number[]; c: number[] }) => void) {
  const o = { p: [] as number[], n: [] as number[], c: [] as number[] };
  f(o);
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  b.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  b.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
  return mergeVertices(b);
}

const SKINS = [0xf0c8a4, 0xe0ac84, 0xc89068, 0x9a6440, 0x6b4428];
const CLOTHES = [0xe8e8e8, 0x2c3440, 0x5a6472, 0x8a8f98, 0x3a4a6a, 0x6a4a3a, 0x20242c, 0xb8b0a0];

/** Pubblico: metà con le braccia giù, gli altri che alzano le braccia. */
export function fans(list: Spot[], colors: [number, number], rng: Rng, time: { value: number }, excite: { value: number }, k = 0.82): THREE.Group {
  const grp = new THREE.Group();
  const mat = FAN_MAT(time, excite);
  const trunk = (g: Parameters<typeof limb>[0]) => {
    limb(g, [[0, 0, 0, 1.7, 1.3, 0.12], [0, 9.8, 0, 2, 1.5, 0.12]], 5);
    limb(g, [[0, 9.4, 0, 2.2, 1.5, 0.8], [0, 16.2, 0, 2.8, 1.5, 1], [0, 18, 0, 1.2, 0.9, 1]], 7);
  };
  const down = limbGeo((g) => {
    trunk(g);
    for (const s of [-1, 1]) limb(g, [[s * 3, 9.6, 1.1, 0.55, 0.55, 0.85], [s * 3.4, 13, 0.1, 0.75, 0.75, 0.9], [s * 2.8, 17.2, 0, 0.8, 0.8, 1], [s * 2.5, 17.7, 0, 0.1, 0.1, 1]], 4);
  });
  const up = limbGeo((g) => {
    trunk(g);
    for (const s of [-1, 1]) limb(g, [[s * 2.7, 16.4, 0, 0.85, 0.85, 1], [s * 3.8, 19.4, 0.6, 0.7, 0.7, 1], [s * 3.2, 23, 1, 0.5, 0.5, 0.95], [s * 3.1, 23.4, 1, 0.1, 0.1, 0.9]], 4);
  });
  // testa in due parti: viso del colore della pelle, capelli scuri sopra e dietro
  const head = limbGeo((g) => limb(g, [[0, 17.6, 0.1, 0.7, 0.7, 0.8], [0, 18.9, 0.3, 1.05, 1.2, 1], [0, 20.8, 0.2, 1.32, 1.5, 1]], 7));
  const hair = limbGeo((g) => limb(g, [[0, 19.4, -0.55, 1.3, 1.1, 1], [0, 20.8, -0.3, 1.5, 1.5, 1], [0, 22, -0.1, 0.7, 0.8, 1.1]], 6));
  const cloth = () => (rng.next() < 0.55 ? colors[rng.next() < 0.75 ? 0 : 1] : rng.pick(CLOTHES));
  // in ordine sparso: togliendone una parte la tribuna si dirada in modo uniforme
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  const cut = Math.round(mixed.length * 0.72);
  for (const [who, body] of [[mixed.slice(0, cut), down], [mixed.slice(cut), up]] as const) {
    if (!who.length) continue;
    const sz = who.map(() => rng.range(0.93, 1.07) * k);
    const add = (g: THREE.BufferGeometry, col: () => number) => {
      const m = scatter(g, mat, who, col, (i) => sz[i]);
      m.userData.fans = who.length;
      grp.add(m);
    };
    add(body, cloth);
    add(head, () => rng.pick(SKINS));
    add(hair, () => rng.pick([0x1c1410, 0x2a1c14, 0x4a3020, 0x151515, 0x8a6a3c, 0x9a9894]));
  }
  return grp;
}

/** Ombra tonda sfumata, da mettere sotto a calciatori e palla. */
export function softDisc(): THREE.Texture {
  return texOf(grayCanvas(64, (u, v) => {
    const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
    return (1 - d) * (1 - d) * (1 + 2 * d);
  }), false);
}

/** Pallone classico a pentagoni ed esagoni con le cuciture. */
export function ballMaps(): { map: THREE.Texture; bump: THREE.Texture } {
  const f = (1 + Math.sqrt(5)) / 2;
  const pent: number[][] = [], hex: number[][] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) pent.push([0, a, b * f], [a, b * f, 0], [b * f, 0, a]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    for (const c of [-1, 1]) hex.push([a, b, c]);
    hex.push([0, a / f, b * f], [a / f, b * f, 0], [b * f, 0, a / f]);
  }
  const nrm = (v: number[]) => v.map((q) => q / Math.hypot(...v));
  const P = pent.map(nrm), H = hex.map(nrm);
  const w = 512, h = 256;
  const mk = () => {
    const cv = document.createElement('canvas');
    cv.width = w, cv.height = h;
    const c = cv.getContext('2d')!;
    return { cv, c, img: c.createImageData(w, h) };
  };
  const A = mk(), B = mk();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y / h) * Math.PI, a = (x / w) * Math.PI * 2;
    const d = [Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a)];
    let b1 = -9, b2 = -9, black = false;
    const see = (v: number[], off: number, k: boolean) => {
      const s = Math.acos(Math.min(1, v[0] * d[0] + v[1] * d[1] + v[2] * d[2]));
      const q = off - s;
      if (q > b1) (b2 = b1), (b1 = q), (black = k);
      else if (q > b2) b2 = q;
    };
    for (const v of P) see(v, -0.055, true);
    for (const v of H) see(v, 0, false);
    const seam = Math.min(1, (b1 - b2) / 0.045);
    const i = (y * w + x) * 4, base = black ? 26 : 240;
    const v = base * (0.45 + 0.55 * seam);
    A.img.data.set([v, v, v * (black ? 1.15 : 0.99), 255], i);
    const z = Math.sqrt(seam) * 255;
    B.img.data.set([z, z, z, 255], i);
  }
  A.c.putImageData(A.img, 0, 0);
  B.c.putImageData(B.img, 0, 0);
  return { map: texOf(A.cv, true, false, 8), bump: texOf(B.cv, false) };
}

/** Cartelloni luminosi: scritte nitide su pannelli a led. */
export function boardTexture(ads: string[], colors: number[]): THREE.CanvasTexture {
  const w = 256, h = 40;
  const { cv, c } = canvas(w * ads.length, h);
  ads.forEach((a, i) => {
    const col = new THREE.Color(colors[i % colors.length]).multiplyScalar(0.62);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#' + col.getHexString()), g.addColorStop(1, '#' + col.multiplyScalar(0.55).getHexString());
    c.fillStyle = g;
    c.fillRect(i * w, 0, w, h);
    c.fillStyle = '#f4f4f4';
    c.font = 'italic 800 25px "Arial Narrow", Roboto, Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(a, i * w + w / 2, h / 2 + 1, w - 30);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(i * w, 0, 2, h);
  });
  c.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < h; y += 3) c.fillRect(0, y, cv.width, 1);
  const t = texOf(cv, true, false, 8);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Aloni dei riflettori accesi. */
export function flares(at: [number, number, number][]): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 130, map: softDisc(), color: 0xfff2d8, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
