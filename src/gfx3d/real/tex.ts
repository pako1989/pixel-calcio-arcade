/** Texture del 3D realistico: rumore, trame e rilievi calcolati dal codice, nessun file esterno. */
import * as THREE from 'three';

/** Rumore a valori che si ripete ogni `per` celle: le trame si affiancano senza giunture. */
export class Noise {
  private g: Float32Array;
  private n = 64;
  constructor(seed: number) {
    let s = seed >>> 0 || 1;
    this.g = new Float32Array(this.n * this.n).map(() => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    });
  }
  at(x: number, y: number, perX: number, perY = perX): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = (v: number, p: number) => ((v % p) + p) % p;
    const g = (a: number, b: number) => this.g[(w(b, perY) % this.n) * this.n + (w(a, perX) % this.n)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
  }
  /** Somma di ottave, 0..1, su coordinate 0..1 che si ripetono. */
  fbm(u: number, v: number, freq: number, oct = 4, fy = freq): number {
    let s = 0, a = 0.5, t = 0;
    for (let i = 0; i < oct; i++) {
      s += this.at(u * freq + i * 17, v * fy + i * 31, freq, fy) * a;
      t += a;
      a *= 0.5;
      freq *= 2;
      fy *= 2;
    }
    return s / t;
  }
}

export function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, c: cv.getContext('2d')! };
}

export function texOf(cv: HTMLCanvasElement, srgb: boolean, repeat = false, aniso = 4): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = aniso;
  return t;
}

/** Da altezze (0..1) a mappa dei rilievi. */
export function normalCanvas(h: Float32Array, w: number, hh: number, k: number): HTMLCanvasElement {
  const { cv, c } = canvas(w, hh);
  const img = c.createImageData(w, hh);
  const H = (x: number, y: number) => h[((y + hh) % hh) * w + ((x + w) % w)];
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (dx / l) * 127 + 128;
    img.data[i + 1] = (dy / l) * 127 + 128;
    img.data[i + 2] = (1 / l) * 127 + 128;
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return cv;
}

/** Trama grigia da una funzione 0..1 (u, v da 0 a 1). */
export function grayCanvas(n: number, f: (u: number, v: number) => number): HTMLCanvasElement {
  const { cv, c } = canvas(n, n);
  const img = c.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = Math.max(0, Math.min(1, f(x / n, y / n))) * 255, i = (y * n + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return cv;
}
