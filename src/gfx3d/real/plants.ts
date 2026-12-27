/** Alberi, abeti, palme e montagne del 3D realistico. Le chiome sono ciuffi di foglie dipinte dal codice. */
import * as THREE from 'three';
import { Rng } from '../../sim/math';
import type { Plant } from '../geo';
import { canvas, Noise, texOf } from './tex';
import { grainMat, scatter } from './scenery';

type Tri = { p: number[]; n: number[]; u: number[] };

const quad = (o: Tri, v: number[][], n: number[], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => {
  for (const i of [0, 1, 2, 0, 2, 3]) o.p.push(...v[i]), o.n.push(...n), o.u.push(...uv[i]);
};
const geoOf = (o: Tri) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2));
  return g;
};

/** Tre disegni con sfondo trasparente: fronda, ramo d'abete, foglia di palma. */
function leafTex(kind: Plant['kind'], snow: boolean): THREE.Texture {
  const n = 256;
  const { cv, c } = canvas(n, n);
  const rng = new Rng(3);
  const g = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
  if (kind === 'albero') for (let i = 0; i < 260; i++) {
    const a = rng.range(0, 6.28), r = Math.sqrt(rng.next()) * 98;
    c.save();
    c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    c.rotate(rng.range(0, 6.28));
    c.fillStyle = g(Math.round(110 + (i / 260) * 110 + rng.range(-25, 25)));
    c.beginPath();
    c.ellipse(0, 0, rng.range(8, 15), rng.range(4, 7), 0, 0, 7);
    c.fill();
    c.restore();
  } else {
    // nervatura in basso al centro, aghi o foglioline ai lati
    const palm = kind === 'palma';
    c.lineCap = 'round';
    c.strokeStyle = g(110);
    c.lineWidth = palm ? 5 : 6;
    c.beginPath();
    c.moveTo(128, 254), c.lineTo(128, 8);
    c.stroke();
    for (let y = 250; y > 6; y -= palm ? 5 : 3) {
      const k = y / 256, l = (palm ? 118 * Math.sin(Math.min(1, (1.03 - k) * 1.6 + 0.12) * 1.5) * Math.min(1, k * 2.2 + 0.1) : 20 + 92 * k) * rng.range(0.8, 1);
      for (const s of [-1, 1]) {
        const v = Math.round(rng.range(110, 215));
        c.strokeStyle = snow && rng.next() < 0.62 ? 'rgb(255,255,255)' : snow ? g(Math.round(v * 0.5)) : g(v);
        c.lineWidth = palm ? 4 : rng.range(2.5, 5);
        c.beginPath();
        c.moveTo(128, y);
        c.quadraticCurveTo(128 + s * l * 0.6, y - l * 0.22, 128 + s * l, y - l * (palm ? 0.1 : 0.42));
        c.stroke();
      }
    }
  }
  return texOf(cv, true, false, 4);
}

function crown(): THREE.BufferGeometry {
  const o: Tri = { p: [], n: [], u: [] };
  const rng = new Rng(8);
  const blobs = [[0, 22, 0, 10.5], [6, 18, 3, 7.5], [-6, 17.5, -3, 7.5], [1, 28, -1, 7]];
  for (let i = 0; i < 74; i++) {
    const b = blobs[i % 4], z = rng.range(-1, 1), a = rng.range(0, 6.28), r = Math.sqrt(1 - z * z);
    const d = [r * Math.cos(a), z, r * Math.sin(a)], R = b[3] * rng.range(0.62, 0.98);
    const c = [b[0] + d[0] * R, b[1] + d[1] * R * 0.85, b[2] + d[2] * R];
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rng.range(-0.9, 0.9), rng.range(0, 6.28), rng.range(0, 6.28)));
    const s = rng.range(4, 5.8);
    quad(o, [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m).add(new THREE.Vector3(...(c as [number, number, number]))).toArray()), new THREE.Vector3(d[0], d[1] + 0.35, d[2]).normalize().toArray());
  }
  return geoOf(o);
}
function fir(): THREE.BufferGeometry {
  const o: Tri = { p: [], n: [], u: [] };
  const rng = new Rng(9);
  const N = 9;
  for (let t = 0; t < N; t++) {
    const k = t / (N - 1), y = 7 + k * 28, l = 14.5 * (1 - k) + 2.6, w = l * 0.52, m = t === N - 1 ? 4 : 9;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * 6.283 + t * 0.37 + rng.range(-0.12, 0.12), dx = Math.cos(a), dz = Math.sin(a), L = l * rng.range(0.85, 1.08);
      const drop = L * (0.42 - k * 0.1);
      const b = [dx * 0.3, y + 2.4, dz * 0.3], e = [dx * L, y + 2.4 - drop, dz * L];
      quad(o, [[b[0] + dz * w, b[1] - 0.6, b[2] - dx * w], [b[0] - dz * w, b[1] - 0.6, b[2] + dx * w], [e[0] - dz * w, e[1] - 0.6, e[2] + dx * w], [e[0] + dz * w, e[1] - 0.6, e[2] - dx * w]], new THREE.Vector3(dx, 0.75, dz).normalize().toArray());
    }
  }
  return geoOf(o);
}
function fronds(): THREE.BufferGeometry {
  const o: Tri = { p: [], n: [], u: [] };
  const rng = new Rng(10);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * 6.283 + rng.range(-0.15, 0.15), dx = Math.cos(a), dz = Math.sin(a), rise = i % 3 === 0 ? 11 : i % 3 === 1 ? 5 : 0, w = 5.2;
    const at = (k: number) => [dx * 23 * k, 45 + rise * k * 1.6 - (15 + rise * 0.6) * k * k, dz * 23 * k];
    for (let s = 0; s < 4; s++) {
      const p = at(s / 4), q = at((s + 1) / 4);
      // le due metà della foglia cadono ai lati della nervatura
      for (const sd of [-1, 1]) {
        const e = (v: number[]) => [v[0] - dz * w * sd, v[1] - 1.6, v[2] + dx * w * sd], u = sd < 0 ? 0 : 1;
        quad(o, [p, e(p), e(q), q], new THREE.Vector3(-dz * sd * 0.35, 1, dx * sd * 0.35).normalize().toArray(), [[0.5, s / 4], [u, s / 4], [u, (s + 1) / 4], [0.5, (s + 1) / 4]]);
      }
    }
  }
  return geoOf(o);
}
function trunk(kind: Plant['kind']): THREE.BufferGeometry {
  const [r0, r1, h] = kind === 'palma' ? [2, 1.2, 46] : kind === 'abete' ? [1.7, 0.3, 34] : [2, 1, 19];
  const g = new THREE.CylinderGeometry(r1, r0, h, 9, 5).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 + 0.5 * Math.max(0, 1 - y / 4);
    p.setX(i, p.getX(i) * k), p.setZ(i, p.getZ(i) * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  return g;
}

/** Tutte le piante di un lato del campo. */
export function plantMeshes(list: Plant[]): THREE.Group {
  const grp = new THREE.Group();
  for (const kind of ['albero', 'abete', 'palma'] as const) {
    const mine = list.filter((p) => p.kind === kind);
    if (!mine.length) continue;
    const spots = mine.map((p, i) => ({ x: p.x, y: 0, z: p.z, ry: i * 2.4 }));
    const size = (i: number) => mine[i].s * (kind === 'palma' ? 1.1 : 1.25);
    grp.add(scatter(trunk(kind), grainMat(), spots, () => (kind === 'palma' ? 0x8a7458 : 0x5a4634), size));
    const snow = !!mine[0].snow;
    const mat = new THREE.MeshStandardMaterial({ map: leafTex(kind, snow), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
    // le due facce prendono la stessa luce: la chioma resta morbida
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const tint = [0x4c6a2a, 0x5a7430, 0x3e5e28, 0x66782e];
    const leaves = scatter(kind === 'albero' ? crown() : kind === 'abete' ? fir() : fronds(), mat, spots, (i) => (snow ? 0xdfe8f2 : kind === 'abete' ? [0x2c4a2a, 0x34522c, 0x274226][i % 3] : tint[i % 4]), size);
    leaves.castShadow = true;
    grp.add(leaves);
  }
  return grp;
}

export type Range = 'neve' | 'monti' | 'colline' | 'luna' | 'lava' | 'dune';

/** Forma di una catena di rilievi tutto attorno all'orizzonte. */
export function ridgeGeo(kind: Range, W: number, H: number): THREE.BufferGeometry {
  const nz = new Noise(41);
  const [top, near] = { neve: [420, 520], monti: [400, 540], colline: [110, 460], luna: [150, 420], lava: [230, 520], dune: [95, 400] }[kind];
  const A = 200, R = 18;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color(), d = new THREE.Color();
  const [low, mid, high] = ({ neve: [0xb8c8da, 0x7c8a9a, 0xf4f8fd], monti: [0x4a6630, 0x6e6c60, 0xe8edf2], colline: [0x4c6a30, 0x5c7638, 0x6a7e44], luna: [0x5c5d62, 0x74757a, 0x8c8d92], lava: [0x1c1618, 0x2c2224, 0x40302e], dune: [0xb88c50, 0xc89c5c, 0xdcb478] } as const)[kind];
  for (let i = 0; i <= R; i++) for (let j = 0; j <= A; j++) {
    const u = (j % A) / A, k = i / R, a = u * Math.PI * 2, r = near + k * 900;
    const sharp = kind === 'neve' || kind === 'monti' || kind === 'lava';
    const n = nz.fbm(u, k * 0.5 + 0.1, 12, 6, 8);
    const f = sharp ? 1 - Math.abs(n * 2 - 1) : n;
    const y = -12 + top * Math.sin(Math.min(1, k * 1.25) * 1.57) * Math.pow(f, sharp ? 1.7 : 1.1) * (0.45 + 0.9 * nz.fbm(u, 0.7, 5, 2));
    pos.push(W / 2 + Math.cos(a) * (r + W / 2), y, H / 2 + Math.sin(a) * (r + H / 2));
    const e = y / top + (nz.fbm(u, k, 40, 2) - 0.5) * 0.25;
    c.setHex(low).lerp(d.setHex(mid), Math.min(1, Math.max(0, e * 3)));
    if (e > 0.34) c.lerp(d.setHex(high), Math.min(1, (e - 0.34) * 6));
    col.push(c.r, c.g, c.b);
    if (i < R && j < A) {
      const q = i * (A + 1) + j;
      idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function ridge(kind: Range, W: number, H: number): THREE.Mesh {
  const m = new THREE.Mesh(ridgeGeo(kind, W, H), grainMat({ side: THREE.DoubleSide }));
  m.frustumCulled = false;
  return m;
}
