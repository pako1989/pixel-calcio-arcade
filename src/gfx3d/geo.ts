import * as THREE from 'three';

const tmp = new THREE.Color();

export interface BoxOpts {
  /** Rotazione attorno alla verticale. */
  ry?: number;
  /** Larghezza e profondità in cima rispetto alla base (1 = scatola dritta). */
  tw?: number;
  td?: number;
  /** Colore della faccia superiore. */
  top?: number;
}

/**
 * Raccoglie tante forme semplici con colore per vertice in una sola mesh:
 * tutto lo scenario fermo costa così pochissime chiamate di disegno.
 */
export class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  get empty() {
    return this.pos.length === 0;
  }

  /** Triangolo con normale calcolata (vertici in senso antiorario visti da fuori). */
  tri(a: number[], b: number[], c: number[], color: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    tmp.setHex(color);
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(tmp.r, tmp.g, tmp.b);
    }
  }

  quad(a: number[], b: number[], c: number[], d: number[], color: number) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Scatola: centro (x, z), base a quota y, misure w (x), h (y), d (z). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: BoxOpts = {}) {
    const c = Math.cos(o.ry ?? 0), s = Math.sin(o.ry ?? 0);
    const P = (sx: number, top: boolean, sz: number) => {
      const lx = (sx * w * (top ? o.tw ?? 1 : 1)) / 2;
      const lz = (sz * d * (top ? o.td ?? 1 : 1)) / 2;
      return [x + lx * c + lz * s, y + (top ? h : 0), z - lx * s + lz * c];
    };
    const b = [P(-1, false, -1), P(1, false, -1), P(1, false, 1), P(-1, false, 1)];
    const t = [P(-1, true, -1), P(1, true, -1), P(1, true, 1), P(-1, true, 1)];
    this.quad(t[3], t[2], t[1], t[0], o.top ?? color);
    this.quad(b[3], b[2], t[2], t[3], color);
    this.quad(b[1], b[0], t[0], t[1], color);
    this.quad(b[2], b[1], t[1], t[2], color);
    this.quad(b[0], b[3], t[3], t[0], color);
  }

  /** Tronco di cono (r1 = 0: cono). */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, color: number, top = color) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [x + c0 * r0, y, z + s0 * r0], b1 = [x + c1 * r0, y, z + s1 * r0];
      const t0 = [x + c0 * r1, y + h, z + s0 * r1], t1 = [x + c1 * r1, y + h, z + s1 * r1];
      if (r0 > 0) this.tri(b1, b0, t0, color);
      if (r1 > 0) {
        this.tri(b1, t0, t1, color);
        this.tri(t0, [x, y + h, z], t1, top);
      }
    }
  }

  /** Sfera a poche facce. */
  ball(x: number, y: number, z: number, r: number, color: number, sy = 1, seg = 7) {
    const rings = 5;
    const at = (i: number, j: number) => {
      const p = (i / rings) * Math.PI, a = (j / seg) * Math.PI * 2;
      return [x + Math.sin(p) * Math.cos(a) * r, y + Math.cos(p) * r * sy, z + Math.sin(p) * Math.sin(a) * r];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      if (i > 0) this.tri(at(i, j), at(i, j + 1), at(i + 1, j), color);
      if (i < rings - 1) this.tri(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), color);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Libera geometrie, materiali e texture di un ramo della scena. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((n) => {
    const m = n as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      (mat as THREE.MeshBasicMaterial).map?.dispose();
      mat.dispose();
    }
    if ((n as THREE.SkinnedMesh).isSkinnedMesh) (n as THREE.SkinnedMesh).skeleton.dispose();
    if ((n as THREE.InstancedMesh).isInstancedMesh) (n as THREE.InstancedMesh).dispose();
  });
}

/** Texture a pixel netti da un canvas. */
export function pixelTex(cv: HTMLCanvasElement | HTMLImageElement, smooth = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
