/** Terreni realistici: campo dipinto ad alta risoluzione più una trama fine che non si sgrana da vicino. */
import * as THREE from 'three';
import type { PitchDef, PitchId, Weather } from '../../sim/types';
import { THEMES } from '../../gfx/pitchArt';
import { hex, mix, shade } from '../../gfx/px';
import { Rng } from '../../sim/math';
import { canvas, grayCanvas, Noise, texOf } from './tex';

const nz = new Noise(7);

/** Di cosa è fatto il campo. */
export type Surface = 'erba' | 'sabbia' | 'neve' | 'asfalto' | 'pietra' | 'legno' | 'roccia';
export const SURFACE: Record<PitchId, Surface> = {
  stadio: 'erba', bolgia: 'erba', tetto: 'erba', montagna: 'erba', fango: 'erba',
  spiaggia: 'sabbia', deserto: 'sabbia', luna: 'sabbia', oratorio: 'sabbia', neve: 'neve',
  quartiere: 'asfalto', cortile: 'asfalto', parcheggio: 'asfalto', sottopasso: 'asfalto', mezzanotte: 'asfalto', lungomare: 'asfalto', flipper: 'asfalto',
  piazza: 'pietra', mercato: 'pietra', molo: 'legno', palazzetto: 'legno', vulcano: 'roccia',
};

type C2 = CanvasRenderingContext2D;

/** Fili d'erba visti dall'alto, ripetibili. */
function grassDetail(): HTMLCanvasElement {
  const n = 512;
  const { cv, c } = canvas(n, n);
  c.fillStyle = '#606060';
  c.fillRect(0, 0, n, n);
  const rng = new Rng(5);
  c.lineCap = 'round';
  for (let i = 0; i < 15000; i++) {
    const x = rng.range(0, n), y = rng.range(0, n), a = rng.range(0, 6.283), l = rng.range(5, 15);
    const g = Math.round(rng.range(60, 200) * (0.55 + (i / 15000) * 0.55));
    c.strokeStyle = `rgba(${g},${g},${g},0.75)`;
    c.lineWidth = rng.range(0.8, 1.9);
    for (const ox of [0, -n, n]) for (const oy of [0, -n, n]) {
      const X = x + ox, Y = y + oy;
      if (X < -16 || Y < -16 || X > n + 16 || Y > n + 16) continue;
      c.beginPath();
      c.moveTo(X, Y);
      c.quadraticCurveTo(X + Math.cos(a) * l * 0.5, Y + Math.sin(a) * l * 0.5, X + Math.cos(a + 0.5) * l, Y + Math.sin(a + 0.5) * l);
      c.stroke();
    }
  }
  return cv;
}

/** Trama fine di ogni terreno: grigio medio = colore pieno. */
const DETAIL: Record<Surface, () => HTMLCanvasElement> = {
  erba: grassDetail,
  sabbia: () => grayCanvas(512, (u, v) => 0.4 + (nz.fbm(u, v, 12, 4) - 0.5) * 0.35 + Math.sin((v + nz.fbm(u, v, 4, 2) * 0.16) * 6.2832 * 7) * 0.045 + (nz.at(u * 512, v * 512, 512) - 0.5) * 0.2),
  neve: () => grayCanvas(512, (u, v) => 0.4 + (nz.fbm(u, v, 9, 5) - 0.5) * 0.28 + (nz.at(u * 512, v * 512, 512) - 0.5) * 0.06),
  asfalto: () => grayCanvas(512, (u, v) => {
    const s = nz.at(u * 170, v * 170, 170), t = nz.at(u * 256 + 9, v * 256, 256);
    return 0.36 + (s - 0.5) * 0.26 + (t > 0.86 ? 0.22 : 0) - (t < 0.12 ? 0.14 : 0) + (nz.fbm(u, v, 5, 3) - 0.5) * 0.16;
  }),
  pietra: () => grayCanvas(512, (u, v) => 0.4 + (nz.fbm(u, v, 22, 5) - 0.5) * 0.4 + (nz.at(u * 256, v * 256, 256) - 0.5) * 0.12),
  legno: () => grayCanvas(512, (u, v) => {
    const w = nz.fbm(u, v, 2, 3, 26);
    return 0.4 + (Math.abs(((w * 5) % 1) - 0.5) - 0.25) * 0.22 + (nz.at(u * 40, v * 256, 40, 256) - 0.5) * 0.18;
  }),
  roccia: () => grayCanvas(512, (u, v) => 0.12 + (1 - Math.abs(nz.fbm(u, v, 9, 5) * 2 - 1)) * 0.38),
};

/** Linee con i bordi morbidi, un po' consumate. */
function chalk(c: C2, p: PitchDef, col: number, alpha: number) {
  const { width: W, height: H, goalWidth: gw } = p;
  c.strokeStyle = c.fillStyle = hex(col);
  c.lineWidth = 2.1;
  c.globalAlpha = alpha;
  const arc = (x: number, y: number, r: number, a: number, b: number) => {
    c.beginPath();
    c.arc(x, y, r, a, b);
    c.stroke();
  };
  const dot = (x: number, r: number) => {
    c.beginPath();
    c.arc(x, H / 2, r, 0, 7);
    c.fill();
  };
  c.strokeRect(1, 1, W - 2, H - 2);
  c.beginPath();
  c.moveTo(W / 2, 0), c.lineTo(W / 2, H);
  c.stroke();
  arc(W / 2, H / 2, Math.min(56, H * 0.13), 0, 7);
  dot(W / 2, 2.4);
  for (const s of [0, 1]) {
    c.save();
    if (s) c.translate(W, 0), c.scale(-1, 1);
    c.strokeRect(1, H / 2 - gw / 2 - 49, 88, gw + 98);
    c.strokeRect(1, H / 2 - gw / 2 - 15, 28, gw + 30);
    dot(66, 1.7);
    arc(66, H / 2, 34, -0.8, 0.8);
    arc(0, 0, 9, 0, Math.PI / 2);
    arc(0, H, 9, -Math.PI / 2, 0);
    c.restore();
  }
  c.globalAlpha = 1;
}

const rgba = (c: number, a: number) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

/** Macchia ellittica sfumata. */
function stain(c: C2, x: number, y: number, rx: number, ry: number, col: number, a: number, hard = 0) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgba(col, a)), g.addColorStop(hard, rgba(col, a)), g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

/** Crepa irregolare. */
function crack(c: C2, rng: Rng, W: number, H: number, col: number, w: number, a: number, n = 16) {
  let x = rng.range(20, W - 20), y = rng.range(20, H - 20), d = rng.range(0, 6.28);
  c.strokeStyle = rgba(col, a);
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(x, y);
  for (let k = 0; k < n; k++) {
    d += rng.range(-0.7, 0.7);
    x += Math.cos(d) * rng.range(2, 5), y += Math.sin(d) * rng.range(2, 5);
    c.lineTo(x, y);
  }
  c.stroke();
}

/** Lastre o assi sfalsate con fughe scure. */
function tiles(c: C2, rng: Rng, W: number, H: number, w: [number, number], h: number, gap: number, cols: number[], joint: number) {
  c.fillStyle = hex(joint);
  c.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += h) for (let x = -rng.range(0, w[1]); x < W; ) {
    const l = rng.range(w[0], w[1]);
    c.fillStyle = hex(shade(rng.pick(cols), rng.range(0.9, 1.1)));
    c.beginPath();
    c.roundRect(x + gap / 2, y + gap / 2, l - gap, h - gap, Math.min(1, gap));
    c.fill();
    x += l;
  }
}

/** Il campo visto dall'alto, senza la trama fine. */
export function paintPitch(p: PitchDef, renderer: THREE.WebGLRenderer): THREE.Texture {
  const th = THEMES[p.id], kind = SURFACE[p.id];
  const W = p.width, H = p.height;
  const max = Math.min(2048, renderer.capabilities.maxTextureSize), s = max / W;
  const { cv, c } = canvas(max, Math.round(H * s));
  c.scale(s, s);
  const rng = new Rng(12);
  c.fillStyle = hex(th.a);
  c.fillRect(0, 0, W, H);
  if (kind === 'erba') {
    // il verde da fumetto diventa quello di un prato vero, a strisce di taglio
    const k = p.id === 'fango' ? 0.25 : 0.6;
    const a = mix(shade(th.a, 0.62), 0x33501c, k), b = mix(shade(th.b, 0.72), 0x48662a, k);
    const band = W / 20;
    for (let x = 0; x < 20; x++) {
      c.fillStyle = hex(p.id === 'fango' || p.id === 'montagna' || x % 2 ? b : a);
      c.fillRect(x * band, 0, band + 0.5, H);
    }
  } else if (p.id === 'piazza') tiles(c, rng, W, H, [6, 8.5], 7, 0.9, [mix(th.a, 0x808080, 0.45), mix(th.b, 0x707478, 0.4)], 0x4a443c);
  else if (p.id === 'mercato') tiles(c, rng, W, H, [26, 40], 20, 0.8, [mix(th.a, 0x8a8a88, 0.5), mix(th.b, 0x7c7a74, 0.4)], 0x4a443c);
  else if (p.id === 'molo') tiles(c, rng, W, H, [80, 150], 9.6, 0.8, [mix(th.a, 0x7c6a58, 0.5), mix(th.b, 0x6c5a48, 0.4)], 0x1c140e);
  else if (p.id === 'palazzetto') {
    tiles(c, rng, W, H, [50, 95], 5, 0.22, [0xb8803f, 0xc08a4a, 0xad7638], 0x6a4420);
    for (const x of [0, W - 70]) c.fillStyle = 'rgba(28,70,140,0.7)', c.fillRect(x, H / 2 - 90, 70, 180);
  } else if (p.id === 'flipper') {
    c.fillStyle = '#0c0a18';
    c.fillRect(0, 0, W, H);
    for (const [st, col] of [[60, 0x39e6ff], [60, 0xff3fa4]] as const) {
      c.strokeStyle = rgba(col, 0.35);
      c.lineWidth = 0.8;
      c.beginPath();
      if (col === 0x39e6ff) for (let x = 0; x <= W; x += st) c.moveTo(x, 0), c.lineTo(x, H);
      else for (let y = 0; y <= H; y += st) c.moveTo(0, y), c.lineTo(W, y);
      c.stroke();
    }
    for (const fx of [0.22, 0.78]) for (const fy of [0.22, 0.78]) for (let k = 0; k < 3; k++) {
      const d = fx < 0.5 ? -1 : 1, x = W * fx + d * (k - 1) * 14, y = H * fy;
      c.fillStyle = rgba(k % 2 ? 0xffd23f : 0xff3fa4, 0.75);
      c.beginPath();
      c.moveTo(x, y - 6), c.lineTo(x + d * 7, y), c.lineTo(x, y + 6);
      c.fill();
    }
  } else {
    const base: Partial<Record<PitchId, number>> = { spiaggia: 0xc9ab74, deserto: 0xc79a5a, luna: 0x7c7d82, oratorio: 0x9a7048, neve: 0xd4deea, vulcano: 0x2a2224, lungomare: 0x2b6470 };
    c.fillStyle = hex(base[p.id] ?? mix(shade(th.a, 0.75), 0x3c3d40, 0.5));
    c.fillRect(0, 0, W, H);
  }
  // macchie larghe: più secche o più umide, più chiare o più scure
  const spots = grayCanvas(256, (u, v) => nz.fbm(u, v, 7, 5));
  c.globalCompositeOperation = 'soft-light';
  c.globalAlpha = kind === 'legno' ? 0.4 : p.id === 'flipper' ? 0 : 0.6;
  c.imageSmoothingQuality = 'high';
  c.drawImage(spots, 0, 0, W, H);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  const worn = (x: number, y: number, rx: number, ry: number, n: number, col: number, a: number) => {
    for (let i = 0; i < n; i++) {
      const q = rng.range(0, 6.283), r = Math.sqrt(rng.next()) * rng.next(), k = rng.range(5, 15);
      stain(c, x + Math.cos(q) * r * rx, y + Math.sin(q) * r * ry, k, k * rng.range(0.5, 1), col, a);
    }
  };
  if (kind === 'erba') {
    const soil = p.id === 'fango' ? 0x4a3420 : 0x4c5a24;
    for (const x of [8, W - 8]) worn(x, H / 2, 26, p.goalWidth * 0.5, 44, soil, 0.2);
    worn(W / 2, H / 2, 50, 50, 20, soil, 0.2);
    if (p.id === 'montagna') for (let i = 0; i < 420; i++) stain(c, rng.range(4, W - 4), rng.range(4, H - 4), 0.9, 0.9, rng.pick([0xffffff, 0xf2d24a, 0xc878d0]), 0.85, 0.5);
    if (p.id === 'fango') for (let i = 0; i < 260; i++) stain(c, rng.range(0, W), rng.range(0, H), rng.range(5, 26), rng.range(3, 12), 0x3c2a18, 0.24);
  }
  if (p.id === 'fango') for (const m of p.mud ?? []) {
    stain(c, m.x, m.y, m.rx * 1.15, m.ry * 1.15, 0x2e2014, 0.95, 0.72);
    stain(c, m.x, m.y, m.rx * 0.8, m.ry * 0.75, 0x4a3826, 0.9, 0.7);
  }
  if (p.id === 'deserto') for (const m of p.mud ?? []) stain(c, m.x, m.y + m.ry * 0.25, m.rx, m.ry, 0x8a6434, 0.6), stain(c, m.x, m.y - m.ry * 0.2, m.rx * 0.9, m.ry * 0.7, 0xe8c88c, 0.8, 0.2);
  if (p.id === 'spiaggia' || p.id === 'neve' || p.id === 'luna' || p.id === 'oratorio') for (let i = 0; i < 70; i++) {
    // file di impronte
    let x = rng.range(20, W - 20), y = rng.range(20, H - 20);
    const d = rng.range(0, 6.28), dark = p.id === 'neve' ? 0x8ea6c4 : 0x2c241c;
    for (let k = 0; k < 9; k++) {
      const o = k % 2 ? 1.5 : -1.5;
      stain(c, x - Math.sin(d) * o, y + Math.cos(d) * o, 1.9, 1.3, dark, 0.3, 0.4);
      x += Math.cos(d) * 6, y += Math.sin(d) * 6;
    }
  }
  if (p.id === 'luna') for (let i = 0; i < 34; i++) {
    const x = rng.range(15, W - 15), y = rng.range(15, H - 15), r = rng.range(4, 19);
    stain(c, x, y, r * 1.35, r * 1.35, 0xc8c9ce, 0.5, 0.55);
    stain(c, x, y, r, r, 0x4c4d53, 0.75, 0.6);
    stain(c, x + r * 0.3, y - r * 0.25, r * 0.7, r * 0.6, 0x94959b, 0.6);
  }
  if (kind === 'asfalto' && p.id !== 'flipper') {
    for (let i = 0; i < 22; i++) crack(c, rng, W, H, 0x121214, 0.6, 0.55);
    for (let i = 0; i < 7; i++) c.fillStyle = 'rgba(20,20,24,0.28)', c.fillRect(rng.range(20, W - 80), rng.range(20, H - 60), rng.range(18, 52), rng.range(10, 30));
    for (let i = 0; i < 12; i++) stain(c, rng.range(20, W - 20), rng.range(20, H - 20), rng.range(5, 16), rng.range(4, 10), 0x0a0a0c, 0.4);
    if (p.id === 'parcheggio') for (let x = 160; x < W - 140; x += 74) c.fillStyle = 'rgba(230,230,226,0.6)', c.fillRect(x, 0, 2, 40), c.fillRect(x, H - 40, 2, 40);
    if (p.id === 'cortile') {
      stain(c, W / 2, 49, 10, 10, 0x1a1b1e, 1, 0.92);
      c.strokeStyle = 'rgba(110,112,118,0.8)';
      c.lineWidth = 0.8;
      for (const r of [8.4, 6, 3.4]) c.beginPath(), c.arc(W / 2, 49, r, 0, 7), c.stroke();
      c.strokeStyle = 'rgba(240,236,226,0.6)';
      for (let i = 0; i < 4; i++) c.strokeRect(120 + i * 18, H - 60, 17, 17);
    }
  }
  if (p.id === 'vulcano') for (let i = 0; i < 24; i++) {
    const seed = Math.floor(rng.range(1, 1e6));
    for (const [w, col, a] of [[5, 0xc02a08, 0.25], [2.2, 0xff5a10, 0.8], [0.9, 0xffd070, 0.95]] as const) crack(c, new Rng(seed), W, H, col, w, a, 20);
  }
  const line = p.id === 'neve' ? 0xb8322c : p.id === 'spiaggia' ? 0x2a5fa0 : kind === 'erba' ? 0xeef0e6 : th.line;
  chalk(c, p, line, kind === 'erba' || p.id === 'flipper' ? 0.92 : kind === 'sabbia' ? 0.72 : 0.82);
  return texOf(cv, true, false, 16);
}

const details = new Map<Surface, THREE.Texture>();
/** Ampiezza della trama (unità di campo) e forza. */
const GRAIN: Record<Surface, [number, number]> = { erba: [27, 1.62], sabbia: [60, 1.6], neve: [70, 1.5], asfalto: [34, 1.75], pietra: [40, 1.6], legno: [70, 1.6], roccia: [64, 1.9] };
const ROUGH: Record<Surface, number> = { erba: 0.95, sabbia: 1, neve: 0.75, asfalto: 0.88, pietra: 0.8, legno: 0.7, roccia: 0.85 };

/** Materiale steso a terra con la trama fine del suo terreno; con la pioggia si scurisce e riflette. */
export function groundMat(kind: Surface, o: { map?: THREE.Texture; color?: number; rough?: number }, weather: Weather = 'sereno'): THREE.MeshStandardMaterial {
  let det = details.get(kind);
  if (!det) details.set(kind, (det = texOf(DETAIL[kind](), false, true, 16)));
  const wet = weather === 'pioggia' || weather === 'temporale';
  const hard = kind !== 'erba' && kind !== 'neve' && kind !== 'sabbia';
  const m = new THREE.MeshStandardMaterial({ map: o.map ?? null, color: o.color ?? 0xffffff, roughness: (o.rough ?? ROUGH[kind]) * (wet ? (hard ? 0.45 : 0.8) : 1), metalness: 0 });
  if (wet) m.color.multiplyScalar(hard ? 0.62 : 0.8);
  const [size, k] = GRAIN[kind];
  const u = { uDet: { value: det }, uG: { value: new THREE.Vector3(size, k, wet && hard ? 1 : 0) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform sampler2D uDet; uniform vec3 uG;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float d1 = texture2D(uDet, vW / uG.x).g; float d2 = texture2D(uDet, ${kind === 'legno' ? 'vW' : 'vW.yx'} / (uG.x * 2.63) + 0.37).g;
        float dd = d1 * 0.65 + d2 * 0.35;
        diffuseColor.rgb *= 1.0 + (dd - 0.4) * uG.y;
        ${kind === 'erba' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, 0.72), smoothstep(0.45, 0.75, dd) * 0.6);' : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor + (dd - 0.4) * 0.6, 0.05, 1.0), roughnessFactor * (0.35 + 0.65 * smoothstep(0.25, 0.55, d2)), uG.z);');
  };
  m.customProgramCacheKey = () => 'terra' + (kind === 'erba' ? 1 : kind === 'legno' ? 2 : 0);
  return m;
}

/** Increspature dell'acqua. */
export function waterNormal(): THREE.Texture {
  const n = 256, h = new Float32Array(n * n).map((_, i) => nz.fbm((i % n) / n, Math.floor(i / n) / n, 8, 4));
  const { cv, c } = canvas(n, n);
  const img = c.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const H = (a: number, b: number) => h[((b + n) % n) * n + ((a + n) % n)];
    const i = (y * n + x) * 4;
    img.data.set([128 + (H(x - 1, y) - H(x + 1, y)) * 700, 128 + (H(x, y + 1) - H(x, y - 1)) * 700, 235, 255], i);
  }
  c.putImageData(img, 0, 0);
  return texOf(cv, false, true, 8);
}
