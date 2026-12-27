/** Cielo e luce del 3D realistico: cielo sfumato con nuvole vere, luce d'ambiente ricavata dal cielo. */
import * as THREE from 'three';
import type { MatchConfig } from '../../sim/types';
import type { Sky } from '../world3d';

const FRAG = `
varying vec3 vDir;
uniform vec3 uTop, uHor, uGround, uSun, uSunCol; uniform float uCloud, uStars, uEnv;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += n(p) * a; p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uTop, pow(smoothstep(0.0, 0.75, y), 0.6));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 6.0) * 0.12 + pow(s, 60.0) * 0.25);
  if (uCloud > 0.0 && d.y > 0.0) {
    vec2 q = d.xz / (d.y + 0.12) * 1.3;
    float f = fbm(q + 3.0);
    float k = smoothstep(1.02 - uCloud, 1.3 - uCloud, f * 1.25 + 0.12);
    float lit = clamp((f - fbm(q + uSun.xz * 0.12 + 3.0)) * 3.0 + 0.6, 0.0, 1.0);
    vec3 cc = mix(uHor * 0.72, uSunCol * 0.95 + uHor * 0.25, lit);
    c = mix(c, cc, k * smoothstep(0.02, 0.22, d.y) * 0.92);
  }
  if (uStars > 0.0) { vec2 g = vec2(atan(d.z, d.x) * 90.0, d.y * 110.0); vec2 i = floor(g);
    float r = h(i); c += step(0.985, r) * smoothstep(0.35, 0.0, length(fract(g) - 0.5)) * y * (r - 0.98) * 45.0; }
  if (uEnv < 0.5) c += uSunCol * smoothstep(0.9994, 0.9998, dot(d, uSun)) * (1.0 - uStars) * 6.0 * (1.0 - smoothstep(0.55, 0.9, uCloud));
  c = mix(uGround, c, smoothstep(-0.05, 0.01, d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface RealSky {
  dome: THREE.Mesh;
  env: THREE.Texture;
  /** Verso da cui arriva il sole. */
  sun: THREE.Vector3;
  dispose(): void;
}

export function realSky(cfg: MatchConfig, sky: Sky, night: boolean, ground: number, renderer: THREE.WebGLRenderer): RealSky {
  const w = cfg.weather ?? 'sereno';
  const sun = new THREE.Vector3(-0.52, 0.7, 0.44).normalize();
  const cover = w === 'sereno' || w === 'vento' ? 0.5 : w === 'nebbia' ? 0.75 : 0.95;
  const indoor = cfg.pitch.id === 'palazzetto' || cfg.pitch.id === 'flipper' || cfg.pitch.id === 'luna';
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FRAG,
    uniforms: {
      uTop: { value: new THREE.Color(sky.top) }, uHor: { value: new THREE.Color(sky.horizon) }, uGround: { value: new THREE.Color(ground) },
      uSun: { value: sun }, uSunCol: { value: new THREE.Color(night ? 0x3a4470 : sky.sun) },
      uCloud: { value: indoor ? 0 : night && w === 'sereno' ? 0.35 : cover }, uStars: { value: sky.stars ? 1 : 0 }, uEnv: { value: 1 },
    },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const geo = new THREE.SphereGeometry(1900, 32, 20);
  const scene = new THREE.Scene();
  const probe = new THREE.Mesh(geo, mat);
  probe.scale.setScalar(0.01);
  scene.add(probe);
  // la luce d'ambiente si calcola senza curva dei toni: la applica dopo il disegno finale
  const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene);
  pm.dispose();
  // il cielo visibile si disegna una volta sola in una texture: nuvole complesse a costo zero in partita
  mat.uniforms.uEnv.value = 0;
  const cube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(1, 100, cube).update(renderer, scene);
  renderer.toneMapping = tm;
  mat.dispose();
  const dome = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uMap: { value: cube.texture } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform samplerCube uMap; void main() { gl_FragColor = vec4(textureCube(uMap, vec3(-vDir.x, vDir.yz)).rgb, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.renderOrder = -10;
  return { dome, env: rt.texture, sun, dispose: () => (rt.dispose(), cube.dispose()) };
}
