import * as THREE from 'three';
import type { MatchSim } from '../sim/match';
import { CROSSBAR, GOAL_DEPTH } from '../sim/match';
import type { Player } from '../sim/entities';
import type { MatchConfig } from '../sim/types';
import { THEMES } from '../gfx/pitchArt';
import { ballTint } from '../modes/progress';
import { buildWorld, skyFor, type Sky, type World3D } from './world3d';
import { Player3D, outlineMat, TALL } from './player3d';
import { Fx3D, Net3D, Weather3D } from './fx3d';
import { camView, damp, Shake, type CamMode, type CamView } from './camera3d';
import { disposeTree, Geo, pixelTex } from './geo';
import { REAL_KIT } from './real/player';
import { realSky, type RealSky } from './real/light';
import { ballMaps, softDisc } from './real/scenery';

const BALL_R = 3.7;
const SP_COLORS: Record<string, number> = { fulmine: 0xffe03a, cometa: 0xff8a3a, gemello: 0xb06aff, arcobaleno: 0xff5aa8, combo: 0xffffff };

/** Il disegnatore WebGL si riusa da una partita all'altra: i browser ne permettono pochi. */
let shared: { renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement } | null = null;

function sharedRenderer() {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.id = 'campo3d';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  shared = { renderer, canvas };
  return shared;
}

/** Livelli di qualità: si scende da soli se il telefono non regge. */
const QUALITY: { px: number; shadow: number; outline: boolean; crowd?: number }[] = [
  { px: 780, shadow: 1024, outline: true },
  { px: 620, shadow: 1024, outline: true },
  { px: 480, shadow: 512, outline: true },
  { px: 380, shadow: 0, outline: false },
];
/** Il 3D realistico parte più nitido, con ombre più fini. */
const REAL_QUALITY: typeof QUALITY = [
  { px: 1080, shadow: 2048, outline: false, crowd: 1 },
  { px: 800, shadow: 2048, outline: false, crowd: 0.7 },
  { px: 600, shadow: 1024, outline: false, crowd: 0.45 },
  { px: 440, shadow: 1024, outline: false, crowd: 0.25 },
  { px: 400, shadow: 0, outline: false, crowd: 0.15 },
];
const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
/** Livello di partenza: i telefoni con poca memoria o pochi core cominciano già un gradino sotto. */
const level = { arcade: 0, real: (nav?.deviceMemory ?? 8) <= 4 || (nav?.hardwareConcurrency ?? 8) <= 4 ? 1 : 0 };

export interface StageFrame {
  dt: number;
  /** Tempo dall'inizio della scena (s). */
  t: number;
  excite: number;
  /** Frazione di passo della simulazione non ancora giocata (s): movimento fluido a ogni frequenza. */
  ahead: number;
  replay: null | { head: number; goal: number; seed: number };
  /** Zoom della camera Phaser (gli eventi lo animano). */
  zoom: number;
  passTarget: Player | null;
  hint: Player | null;
  volley: 'volo' | 'rovesciata' | null;
  /** Punti a terra della mira (punizioni e ripartenze). */
  aim: { x: number; y: number; z: number; c: number }[];
  celebration: string;
  ballSkin: string;
  /** Rigori: inquadratura decisa da `Penalty3D` e portiere sollevato da terra. */
  pen?: { view: CamView; rate: number; keeper: Player; lift: number };
}

const PU_COLORS = { fuoco: 0xff7a1a, turbo: 0xffe03a, muro: 0xff9a7a, ghiaccio: 0x3fd0ff, calamita: 0xff4a8a, gigante: 0xffa020 } as const;

export class Stage3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 2, 4, 4200);
  readonly fx: Fx3D;
  mode: CamMode = 'tv';
  private renderer: THREE.WebGLRenderer;
  private canvas: HTMLCanvasElement;
  private world: World3D;
  private sky: Sky;
  private players: { p: Player; v: Player3D; prev: string; slid: boolean }[] = [];
  private outlineM = outlineMat();
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  private rsky?: RealSky;
  private ghost: THREE.Mesh;
  private blob: THREE.InstancedMesh;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private weather: Weather3D;
  private nets: Net3D[];
  private ring: THREE.Mesh;
  private ring2: THREE.Mesh;
  private passRing: THREE.Mesh;
  private volleyRing: THREE.Mesh;
  private arrow: THREE.Mesh;
  private arrow2: THREE.Mesh;
  private hintArrow: THREE.Mesh;
  private aimDots: THREE.InstancedMesh;
  private walls: THREE.Mesh[] = [];
  private bumpers: { x: number; y: number; m: THREE.Mesh; k: number }[] = [];
  private geysers: THREE.Mesh[] = [];
  private wave?: THREE.Mesh;
  private pus = new Map<number, THREE.Group>();
  private rings: { m: THREE.Mesh; t: number; s: number }[] = [];
  private cam: CamView;
  private focus = { x: 0, y: 0 };
  private shakeV = new Shake();
  private introT = 0;
  private lastBall = new THREE.Vector3();
  private flash = 0;
  private W = 0;
  private H = 0;
  private slow = { t: 0, n: 0, wait: 2 };
  private replaying = false;
  private v3 = new THREE.Vector3();
  private lost = false;
  private sized = '';

  constructor(private sim: MatchSim, private cfg: MatchConfig, pitchCanvas: HTMLCanvasElement, private host: HTMLCanvasElement, private icon: (key: string) => HTMLCanvasElement, private real = false) {
    const { renderer, canvas } = sharedRenderer();
    this.renderer = renderer;
    this.canvas = canvas;
    this.W = sim.W;
    this.H = sim.H;
    this.attach();
    canvas.style.cssText = 'position:absolute;display:block;image-rendering:auto;pointer-events:none';
    // il canvas di Phaser resta sopra, con il campo trasparente
    host.style.position = 'relative';
    host.style.zIndex = '1';
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);

    this.tone();
    const sky = (this.sky = skyFor(cfg));
    const scene = this.scene;
    scene.background = new THREE.Color(sky.horizon);
    const fog = cfg.weather === 'nebbia' ? [150, 560] : cfg.weather === 'neve' || cfg.weather === 'temporale' ? [380, 1500] : [900, 3000];
    scene.fog = new THREE.Fog(sky.horizon, fog[0], fog[1]);
    this.hemi = new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemi);
    this.sun = new THREE.DirectionalLight(sky.sun, sky.sunI);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    const r = 210;
    sc.left = sc.bottom = -r;
    sc.right = sc.top = r;
    sc.near = 20;
    sc.far = 760;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.hemi, this.sun, this.sun.target);

    const th = THEMES[cfg.pitch.id];
    if (real) {
      const night = this.night;
      this.relight();
      this.sky = { ...sky, hemi: night ? 0.7 : 0.25 };
      this.hemi.intensity = this.sky.hemi;
      this.sun.intensity = sky.sunI * (night ? 1.9 : 1.55);
      this.sun.shadow.normalBias = 0.25;
      this.sun.shadow.bias = -0.0004;
    }
    this.world = buildWorld(cfg, pitchCanvas, sky, this.rsky && { renderer, dome: this.rsky.dome });
    scene.add(this.world.group);
    this.nets = ([0, 1] as const).map((s) => new Net3D(s, sim.W, sim.H, cfg.pitch.goalWidth, GOAL_DEPTH, CROSSBAR, th.post));
    for (const n of this.nets) scene.add(n.mesh);
    this.fx = new Fx3D(cfg.pitch.id === 'neve' || cfg.weather === 'neve' ? 0xffffff : th.a, real);
    this.weather = new Weather3D(cfg);
    scene.add(this.fx.group, this.weather.group);

    for (const p of sim.players) {
      const v = new Player3D(p.team === 0 ? cfg.home : cfg.away, p.def, this.outlineM, real ? REAL_KIT : undefined);
      scene.add(v.root);
      this.players.push({ p, v, prev: '', slid: false });
    }

    if (real) {
      const b = ballMaps();
      this.ballMat = new THREE.MeshStandardMaterial({ map: b.map, bumpMap: b.bump, bumpScale: 1.2, roughness: 0.35 });
    } else this.ballMat = new THREE.MeshLambertMaterial({ map: ballTexture() });
    this.ball = new THREE.Mesh(real ? new THREE.SphereGeometry(BALL_R * 0.86, 32, 20) : new THREE.IcosahedronGeometry(BALL_R, 2), this.ballMat);
    this.ball.castShadow = true;
    const bo = new THREE.Mesh(new THREE.IcosahedronGeometry(BALL_R + 0.5, 1), new THREE.MeshBasicMaterial({ color: 0x1a1222, side: THREE.BackSide }));
    if (!real) this.ball.add(bo);
    this.ghost = new THREE.Mesh(this.ball.geometry, new THREE.MeshBasicMaterial({ color: 0xb06aff, transparent: true, opacity: 0.8 }));
    this.ghost.visible = false;
    scene.add(this.ball, this.ghost);

    // ombra tonda morbida sotto a tutti: dice dov'è la palla anche in aria
    const disc = real ? new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2) : new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    this.blob = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: real ? 0.5 : 0.24, alphaMap: real ? softDisc() : null, depthWrite: false }), sim.players.length + 1);
    this.blob.frustumCulled = false;
    scene.add(this.blob);

    const ringM = (c: number, r0: number, r1: number, o = 0.95) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false }));
      m.position.y = 0.35;
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      return m;
    };
    this.ring = ringM(0xffd23f, 6.6, 8.8);
    this.ring2 = ringM(0x3fd0ff, 6.6, 8.8);
    this.passRing = ringM(0xffffff, 7, 8.6, 0.6);
    this.volleyRing = ringM(0xffd23f, 5.2, 6.8);
    const arrowM = (c: number, k = 1) => {
      const g = new THREE.ConeGeometry(3.6 * k, 5.6 * k, 4).rotateX(Math.PI);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false }));
      const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x1a1222, side: THREE.BackSide }));
      o.scale.setScalar(1.28);
      m.add(o);
      m.visible = false;
      scene.add(m);
      return m;
    };
    this.arrow = arrowM(0xffd23f);
    this.arrow2 = arrowM(0x3fd0ff);
    this.hintArrow = arrowM(0xffffff, 0.75);
    this.aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(1.5, 6, 5), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), 40);
    this.aimDots.count = 0;
    this.aimDots.frustumCulled = false;
    scene.add(this.aimDots);

    this.buildHazards();
    for (const team of [0, 1] as const) {
      const g = new Geo();
      const n = 11, w = cfg.pitch.goalWidth + 28;
      for (let j = 0; j < 5; j++) for (let i = 0; i < n; i++) {
        const z = sim.H / 2 - w / 2 + ((i + (j % 2 ? 0.5 : 0)) * w) / n + w / n / 2;
        g.box(team === 0 ? 10 : sim.W - 10, j * 6, z, 8, 5.5, w / n - 0.7, (i + j) % 3 ? 0xc4552e : 0xb04a28);
      }
      const m = new THREE.Mesh(g.build(), this.plain({ vertexColors: true }));
      m.visible = false;
      m.castShadow = true;
      scene.add(m);
      this.walls.push(m);
    }

    this.focus = { x: sim.W / 2, y: sim.H / 2 };
    // si parte dall'alto, dietro la tribuna, e si scende sul campo
    this.cam = { px: sim.W * 0.12, py: 330, pz: sim.H + 520, tx: sim.W / 2, ty: 0, tz: sim.H / 2, fov: 46 };
    this.applyQuality();
  }

  /** Rimette il canvas condiviso sotto a Phaser (dopo i rigori, che usano un altro stadio). */
  attach() {
    if (!this.canvas.isConnected) this.host.parentElement!.insertBefore(this.canvas, this.host);
    this.sized = '';
  }

  /** Materiale semplice per gli oggetti di gioco, adatto allo stile scelto. */
  private plain(o: { vertexColors?: boolean; color?: number; map?: THREE.Texture; emissive?: number; emissiveIntensity?: number; transparent?: boolean; opacity?: number; flatShading?: boolean }) {
    return this.real ? new THREE.MeshStandardMaterial({ roughness: 0.6, ...o }) : new THREE.MeshLambertMaterial(o);
  }

  private get night() {
    return THEMES[this.cfg.pitch.id].night || !!this.cfg.night;
  }

  /** Cielo e luce d'ambiente del 3D realistico. */
  private relight() {
    const old = this.rsky;
    const rs = (this.rsky = realSky(this.cfg, this.sky, this.night, 0x4a5a38, this.renderer));
    this.scene.environment = rs.env;
    this.scene.environmentIntensity = this.night ? 1.5 : 0.75;
    if (!old) return;
    old.dome.parent?.add(rs.dome);
    old.dome.removeFromParent();
    disposeTree(old.dome);
    old.dispose();
  }

  private tone() {
    this.renderer.toneMapping = this.real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 0.92;
  }
  private get steps() {
    return this.real ? REAL_QUALITY : QUALITY;
  }
  private get quality() {
    return level[this.real ? 'real' : 'arcade'];
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  private onRestored = () => {
    this.lost = false;
    // cielo e luce d'ambiente vivono solo sulla scheda grafica: vanno rifatti
    if (this.real) this.relight();
  };

  private buildHazards() {
    const p = this.cfg.pitch;
    for (const b of p.bumpers ?? []) {
      const g = new Geo();
      g.cyl(0, 0, 0, b.r + 1.5, b.r + 1.5, 5, 16, 0x1a1222);
      g.cyl(0, 5, 0, b.r, b.r, 9, 16, 0xff3fa4, 0x39e6ff);
      g.cyl(0, 14, 0, b.r * 0.6, b.r * 0.5, 4, 12, 0xffd23f);
      const m = new THREE.Mesh(g.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
      m.position.set(b.x, 0, b.y);
      m.castShadow = true;
      this.scene.add(m);
      this.bumpers.push({ x: b.x, y: b.y, m, k: 0 });
    }
    for (const gy of p.geysers ?? []) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(gy.r, 3, 5, 14).rotateX(Math.PI / 2), this.plain({ color: 0x3a2a30 }));
      rim.position.set(gy.x, 0.5, gy.y);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(gy.r * 0.9, gy.r * 0.8, 1, 14, 1, false).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.8, depthWrite: false }));
      m.position.set(gy.x, 0.2, gy.y);
      this.scene.add(rim, m);
      this.geysers.push(m);
    }
    if (p.waves) {
      const g = new THREE.BoxGeometry(this.W + 120, 16, 46, 26, 1, 3);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setZ(i, pos.getZ(i) * 0.35 + 6), pos.setY(i, 8 + Math.sin(pos.getX(i) * 0.05) * 3);
      g.computeVertexNormals();
      this.wave = new THREE.Mesh(g, this.plain({ color: 0x6ac0f4, transparent: true, opacity: 0.82, flatShading: true }));
      this.wave.visible = false;
      this.scene.add(this.wave);
    }
  }

  private applyQuality() {
    const q = this.steps[this.quality];
    this.sun.castShadow = q.shadow > 0;
    if (q.shadow && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    for (const { v } of this.players) v.outline.visible = q.outline;
    this.world.crowd(q.crowd ?? 1);
    this.sized = '';
    this.resize();
  }

  /** Il campo 3D sta esattamente sotto al canvas di Phaser. */
  resize() {
    const r = this.host.getBoundingClientRect();
    const pr = this.host.parentElement!.getBoundingClientRect();
    const key = [r.left - pr.left, r.top - pr.top, r.width, r.height].map(Math.round).join();
    if (key === this.sized || !r.width) return;
    this.sized = key;
    const ratio = Math.min(window.devicePixelRatio || 1, this.steps[this.quality].px / r.height);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(r.width, r.height);
    this.canvas.style.left = `${r.left - pr.left}px`;
    this.canvas.style.top = `${r.top - pr.top}px`;
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  /** Se i fotogrammi restano lenti per qualche secondo, scende di un livello. */
  private watchSpeed(dt: number) {
    const s = this.slow;
    if (s.wait > 0) {
      s.wait -= dt;
      return;
    }
    s.t += dt;
    s.n++;
    if (s.t < 3) return;
    const fps = s.n / s.t;
    s.t = s.n = 0;
    if (fps < 42 && this.quality < this.steps.length - 1) {
      level[this.real ? 'real' : 'arcade']++;
      s.wait = 2;
      this.applyQuality();
    }
  }

  /** Punto del campo -> coordinate dello schermo nel riquadro w x h. */
  project(x: number, y: number, z: number, w: number, h: number): { x: number; y: number; ok: boolean } {
    const v = this.v3.set(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, ok: v.z < 1 };
  }

  /** Punto dello schermo -> punto sul piano verticale x = gx (la porta). */
  hitPlaneX(gx: number, sx: number, sy: number, w: number, h: number): { y: number; z: number } | null {
    const o = this.camera.position;
    const d = this.v3.set((sx / w) * 2 - 1, 1 - (sy / h) * 2, 0.5).unproject(this.camera).sub(o);
    const k = (gx - o.x) / d.x;
    return k > 0 && Number.isFinite(k) ? { y: o.y + d.y * k, z: o.z + d.z * k } : null;
  }

  shake(ms: number, k: number) {
    this.shakeV.add(ms, k);
  }

  lightning() {
    this.flash = 1;
  }

  bumper(x: number, y: number) {
    const b = this.bumpers.find((q) => Math.hypot(q.x - x, q.y - y) < 4);
    if (b) b.k = 1;
  }

  /** Il pallone è entrato: la rete si gonfia e volano i coriandoli. */
  goal(team: 0 | 1) {
    const b = this.sim.ball;
    this.nets[team === 0 ? 1 : 0].kick(Math.max(5, b.z), b.y, Math.max(200, b.speed));
    const gx = team === 0 ? this.W : 0;
    for (let i = 0; i < 10; i++) this.fx.burst('confetti', 14, gx - (team === 0 ? 1 : -1) * Math.random() * 230, 95 + Math.random() * 40, this.H * Math.random());
  }

  /** Onda d'urto a terra (supermosse). */
  shock(x: number, y: number, color: number, big: boolean) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, 1, y);
    this.scene.add(m);
    this.rings.push({ m, t: 0, s: big ? 130 : 70 });
  }

  repaint(team: 0 | 1, idx: number) {
    const q = this.players.find((o) => o.p.team === team && o.p.idx === idx);
    q?.v.repaint(team === 0 ? this.cfg.home : this.cfg.away, q.p.def);
  }

  /** Salto di tempo (replay, nuova azione): niente scie né pose sfumate. */
  cut() {
    for (const { v } of this.players) v.snap();
  }

  update(f: StageFrame) {
    const { dt, t } = f;
    const sim = this.sim;
    if (!this.canvas.isConnected) this.attach();
    this.resize();
    if (!!f.replay !== this.replaying) {
      this.replaying = !!f.replay;
      this.cut();
    }
    this.syncPlayers(f);
    this.syncBall(f);
    this.syncMarkers(f);
    this.syncHazards(dt, t);
    this.updateCamera(f);
    for (const n of this.nets) n.step(dt);
    const c = this.cam;
    this.weather.step(dt, c.tx, c.tz, sim.wind, t);
    this.fx.step(dt, this.renderer.domElement.height, this.camera.fov);
    const w = this.world;
    w.crowdTime.value = t;
    w.excite.value += (f.excite - w.excite.value) * damp(4, dt);
    w.boardTex.offset.x = (t * 0.018) % 1;
    const ripple = (w.water?.material as THREE.MeshStandardMaterial | undefined)?.normalMap;
    if (ripple) ripple.offset.set(t * 0.012, t * 0.021);
    if (w.water) w.water.position.y += Math.sin(t * 1.3) * 0.012;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.hemi.intensity = this.sky.hemi + this.flash * 5;
    this.watchSpeed(dt);
    this.draw();
  }

  draw() {
    this.tone();
    if (!this.lost) this.renderer.render(this.scene, this.camera);
  }

  private blobAt(i: number, x: number, z: number, r: number) {
    this.blob.setMatrixAt(i, M4.makeScale(r, 1, r * 0.9).setPosition(x, 0.25 + i * 0.002, z));
  }

  private syncPlayers(f: StageFrame) {
    const { dt, t } = f;
    const sim = this.sim;
    const b = sim.ball;
    const ahead = f.replay || sim.phase !== 'play' ? 0 : f.ahead;
    this.players.forEach((o, i) => {
      const { p, v } = o;
      if (p.state !== o.prev) {
        if (p.state === 'slide') o.slid = true;
        else if (p.state !== 'stun') o.slid = false;
        o.prev = p.state;
      }
      const speed = Math.hypot(p.vx, p.vy);
      const x = p.x + p.vx * ahead;
      const z = p.y + p.vy * ahead;
      const mine = p === sim.human || p === sim.human2;
      const charging = (p === sim.human && sim.charging) || (!!sim.second && p === sim.human2 && sim.second.charging);
      const hands = this.inHands(p);
      let facing = p.facing;
      // in tuffo il portiere guarda il campo e si allunga di lato
      if (p.state === 'dive' && !f.pen) facing = p.team === 0 ? 0 : Math.PI;
      const hero = p.state === 'celebrate' && sim.phase === 'goal' && p === b.lastTouch && p.team === this.cfg.humanTeam;
      if (p.state === 'celebrate' && speed < 30) facing = Math.atan2(this.cam.pz - z, this.cam.px - x);
      v.pose(
        {
          state: p.state, stateT: p.stateT, speed, runPhase: p.runPhase, t, id: p.id,
          windup: charging && b.owner === p,
          ready: p.isGK && Math.hypot(b.x - p.x, b.y - p.y) < (sim.daPortiere && mine ? 300 : 190),
          throwIn: this.throwing(p),
          holding: hands,
          diveSide: Math.sign(p.vy || Math.sin(p.facing) || 1) * (p.team === 0 && !f.pen ? 1 : -1),
          wasSlide: o.slid,
          celebration: hero ? f.celebration : 'salto',
        },
        x, z, facing, dt,
      );
      if (f.pen?.keeper === p) v.root.position.y = f.pen.lift;
      const stone = p.spKind === 'pietra' && p.spT > 0;
      v.tint(stone ? (Math.floor(t * 10) % 2 ? 0xc8f090 : 0x9ad04a) : sim.ice[p.team === 0 ? 1 : 0] > 0 ? 0x88eeff : null);
      // nel replay chi passa davanti all'obiettivo non deve coprire l'azione
      const inLens = !!f.replay && Math.hypot(x - this.cam.px, z - this.cam.pz) < 48;
      v.root.visible = !inLens && (p.out <= 0 || p.x > -20);
      this.blobAt(i, x, z, p.state === 'slide' || p.state === 'dive' ? 10 : 6.5);
      if (p.sprinting && speed > 120 && Math.random() < dt * 14) this.fx.burst('dust', 1, x - p.vx * 0.04, 1, z - p.vy * 0.04);
      if (p.state === 'slide' && Math.random() < dt * 40) this.fx.burst('dust', 1, x, 1, z);
      if (sim.turbo[p.team] > 0 && speed > 80 && Math.random() < dt * 20) this.fx.burst('spark', 1, x, 8, z);
      if (sim.magnet[p.team] > 0 && !p.isGK && Math.random() < dt * 9) this.fx.burst('spark', 1, x, 6, z);
    });
  }

  private throwing(p: Player) {
    const r = this.sim.restart;
    return this.sim.phase === 'restart' && !!r && r.kind === 'rimessa' && r.placed && r.taker === p;
  }

  /** Portiere con la palla tra le mani, nella sua area. */
  private inHands(p: Player) {
    const sim = this.sim;
    return p.isGK && sim.ball.owner === p && sim.phase === 'play' && sim.inOwnBox(p.team, p.x, p.y);
  }

  private syncBall(f: StageFrame) {
    const { dt, t } = f;
    const sim = this.sim;
    const b = sim.ball;
    const ahead = f.replay || sim.phase !== 'play' ? 0 : f.ahead;
    const giant = b.giant || (!!b.owner && sim.giant[b.owner.team] > 0);
    const s = giant ? 1.6 : 1;
    let x = b.x + b.vx * ahead;
    let z = b.y + b.vy * ahead;
    let y = BALL_R * s + b.z;
    if (b.owner) {
      x = b.x + b.owner.vx * ahead;
      z = b.y + b.owner.vy * ahead;
      const c = Math.cos(b.owner.facing), n = Math.sin(b.owner.facing);
      if (this.throwing(b.owner)) (x = b.owner.x + c * 2), (z = b.owner.y + n * 2), (y = TALL + 4);
      else if (this.inHands(b.owner)) (x = b.owner.x + c * 6.5), (z = b.owner.y + n * 6.5), (y = 14);
    }
    const r = this.sim.restart;
    if (sim.phase === 'restart' && r?.taker && this.throwing(r.taker) && !b.owner) (x = r.taker.x + Math.cos(r.aim) * 2), (z = r.taker.y + Math.sin(r.aim) * 2), (y = TALL + 4);
    // rotola nel verso in cui si sposta davvero
    const dx = x - this.lastBall.x, dz = z - this.lastBall.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.01 && d < 60) this.ball.quaternion.premultiply(Q.setFromAxisAngle(this.v3.set(dz / d, 0, -dx / d), d / (BALL_R * s)));
    this.lastBall.set(x, y, z);
    this.ball.position.set(x, y, z);
    this.ball.scale.setScalar(s);
    this.fx.ballY = y;
    this.blobAt(this.players.length, x, z, Math.max(2, 4.4 * s - b.z * 0.02));
    this.blob.instanceMatrix.needsUpdate = true;
    this.ghost.visible = false;
    let tint = 0xffffff;
    if (b.special && !b.owner) {
      tint = SP_COLORS[b.special.id] ?? 0xffffff;
      if (b.special.id === 'arcobaleno') tint = C.setHSL((t * 1.5) % 1, 0.9, 0.65).getHex();
      this.fx.burst('spark', 2, x, y, z);
      if (b.special.id !== 'gemello') this.fx.burst('fire', 2, x, y, z);
      if (b.special.id === 'gemello') {
        this.ghost.visible = true;
        this.ghost.position.set(x, y, z + Math.sin(t * 22) * 9);
      }
    } else if ((b.fire || b.superShot) && !b.owner) {
      tint = b.superShot ? 0xfff0a0 : 0xffb070;
      this.fx.burst('fire', dt > 0.02 ? 4 : 2, x, y, z);
    } else {
      if (b.owner && sim.fireShot[b.owner.team] && Math.random() < 0.5) this.fx.burst('fire', 1, x, y, z);
      else if (b.owner && sim.superBar[b.owner.team] >= 1 && Math.random() < 0.3) this.fx.burst('spark', 1, x, y, z);
      else if (!b.owner && b.speed > 330 && Math.random() < 0.7) this.fx.burst('dust', 1, x, y, z);
      tint = ballTint(f.ballSkin, t) ?? 0xffffff;
    }
    this.ballMat.color.setHex(tint);
  }

  private syncMarkers(f: StageFrame) {
    const sim = this.sim;
    const t = f.t;
    const on = !f.replay;
    const put = (m: THREE.Mesh, p: Player | null | undefined, y = 0.35) => {
      m.visible = on && !!p;
      if (p) m.position.set(p.x + p.vx * f.ahead, y, p.y + p.vy * f.ahead);
    };
    const bob = Math.sin(t * 6) * 1.4;
    put(this.ring, sim.human);
    put(this.arrow, sim.human, TALL + 11 + bob);
    put(this.ring2, sim.human2);
    put(this.arrow2, sim.human2, TALL + 11 - bob);
    put(this.passRing, f.passTarget);
    put(this.hintArrow, f.hint, TALL + 9 - bob);
    for (const a of [this.arrow, this.arrow2, this.hintArrow]) {
      a.rotation.y = t * 2.4;
      // a un passo dalla telecamera (esultanze) coprirebbe mezzo schermo
      if (a.position.distanceTo(this.camera.position) < 62) a.visible = false;
    }
    this.volleyRing.visible = on && !!f.volley;
    if (f.volley) {
      this.volleyRing.position.copy(this.ball.position);
      this.volleyRing.quaternion.copy(this.camera.quaternion).multiply(FACE);
      this.volleyRing.scale.setScalar(1.05 + Math.sin(t * 16) * 0.14);
      (this.volleyRing.material as THREE.MeshBasicMaterial).color.setHex(f.volley === 'rovesciata' ? 0xff5aa8 : 0xffd23f);
    }
    const n = Math.min(40, on ? f.aim.length : 0);
    this.aimDots.count = n;
    for (let i = 0; i < n; i++) {
      const a = f.aim[i];
      this.aimDots.setMatrixAt(i, M4.makeTranslation(a.x, a.z + 1.6, a.y));
      this.aimDots.setColorAt(i, C.setHex(a.c));
    }
    if (n) {
      this.aimDots.instanceMatrix.needsUpdate = true;
      this.aimDots.instanceColor!.needsUpdate = true;
    }
  }

  private syncHazards(dt: number, t: number) {
    const sim = this.sim;
    for (const b of this.bumpers) {
      b.k = Math.max(0, b.k - dt * 5);
      b.m.scale.set(1 + b.k * 0.4, 1 + b.k * 0.25, 1 + b.k * 0.4);
    }
    this.geysers.forEach((m, i) => {
      const st = sim.geyserState(i);
      const g = sim.pitch.geysers![i];
      const h = st === 'erupt' ? 90 + Math.sin(t * 40) * 12 : st === 'warn' ? 2 + Math.abs(Math.sin(t * 12)) * 5 : 0.4;
      m.scale.y += (h - m.scale.y) * damp(14, dt);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(st === 'erupt' ? 0xffc05a : st === 'warn' ? 0xff7a1a : 0x7a2a18);
      mat.opacity = st === 'erupt' ? 0.6 : 0.85;
      if (st === 'erupt') this.fx.burst('fire', 2, g.x + (Math.random() - 0.5) * g.r, Math.random() * 80, g.y + (Math.random() - 0.5) * g.r);
    });
    if (this.wave) {
      this.wave.visible = sim.wave > 0;
      if (sim.wave > 0) {
        const k = Math.min(1, sim.wave);
        this.wave.position.set(this.W / 2, Math.sin(k * Math.PI) * 9 - 7, sim.waveDir > 0 ? -70 + (this.H + 140) * k : this.H + 70 - (this.H + 140) * k);
        this.wave.rotation.y = sim.waveDir > 0 ? 0 : Math.PI;
        if (Math.random() < dt * 40) this.fx.burst('spark', 2, Math.random() * this.W, 8, this.wave.position.z);
      }
    }
    for (const team of [0, 1] as const) this.walls[team].visible = sim.wall[team] > 0 && !(sim.wall[team] < 2 && Math.floor(t * 10) % 2 === 0);
    const alive = new Set<number>();
    for (const pu of sim.powerUps) {
      alive.add(pu.id);
      let g = this.pus.get(pu.id);
      if (!g) {
        g = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(13, 13, 13), this.plain({ map: pixelTex(this.icon(`pu_${pu.kind}`)), color: 0xffffff, emissive: PU_COLORS[pu.kind], emissiveIntensity: 0.28 }));
        box.castShadow = true;
        const halo = new THREE.Mesh(new THREE.RingGeometry(8, 11, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PU_COLORS[pu.kind], transparent: true, opacity: 0.7, depthWrite: false }));
        g.add(box, halo);
        g.scale.setScalar(0.01);
        this.scene.add(g);
        this.pus.set(pu.id, g);
      }
      g.position.set(pu.x, 0.5, pu.y);
      g.scale.setScalar(g.scale.x + (1 - g.scale.x) * damp(9, dt));
      g.children[0].position.y = 13 + Math.sin(t * 4 + pu.id) * 2;
      g.children[0].rotation.y = t * 1.8;
      g.visible = !(pu.life < 3 && Math.floor(t * 8) % 2 === 0);
    }
    for (const [id, g] of this.pus) if (!alive.has(id)) {
      this.scene.remove(g);
      disposeTree(g);
      this.pus.delete(id);
    }
    for (const r of [...this.rings]) {
      r.t += dt / 0.65;
      const k = 1 - Math.pow(1 - Math.min(1, r.t), 3);
      r.m.scale.setScalar(4 + r.s * k);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 1 - r.t;
      if (r.t >= 1) {
        this.scene.remove(r.m);
        disposeTree(r.m);
        this.rings.splice(this.rings.indexOf(r), 1);
      }
    }
  }

  private updateCamera(f: StageFrame) {
    const { dt, t } = f;
    const sim = this.sim;
    const b = sim.ball;
    const dir = sim.humanTeam === 1 ? -1 : 1;
    const spread = sim.teamSize > 5 ? 1.18 : sim.second ? 1.2 : 1;
    let want: CamView;
    let rate = 5;
    if (f.pen) {
      want = f.pen.view;
      rate = f.pen.rate;
    } else if (f.replay) {
      want = this.replayView(f.replay);
      rate = f.replay.head < 2 ? Infinity : 7;
    } else if (sim.phase === 'goal' && b.lastTouch && sim.phaseT < 99) {
      // giro attorno a chi esulta
      const p = b.lastTouch.state === 'celebrate' ? b.lastTouch : sim.players.find((q) => q.state === 'celebrate') ?? b.lastTouch;
      const a = t * 0.55;
      want = { px: p.x + Math.cos(a) * 88, py: 32, pz: p.y + Math.sin(a) * 88, tx: p.x, ty: 24, tz: p.y, fov: 46 };
      rate = 2.6;
    } else {
      let x = b.x + b.vx * 0.2;
      let y = b.y + b.vy * 0.12;
      const h = sim.human;
      const fk = sim.freeKick;
      const rs = sim.restart;
      if (sim.phase === 'freekick' && fk) {
        const gx = sim.oppGoalX(fk.taker.team);
        const a = Math.atan2(sim.H / 2 - b.y, gx - b.x);
        // alle spalle di chi tira, con la porta davanti
        want = { px: b.x - Math.cos(a) * 96, py: 46, pz: b.y - Math.sin(a) * 96, tx: b.x + Math.cos(a) * 80, ty: 10, tz: b.y + Math.sin(a) * 80, fov: 48 };
        // la levetta resta quella della vista scelta: si va alle spalle solo se coincide
        if (this.mode !== 'dietro' || fk.taker.team !== sim.humanTeam) want = camView(this.mode, (b.x + gx) / 2, (b.y + sim.H / 2) / 2, sim.W, sim.H, dir, spread);
        rate = 4;
      } else {
        if (sim.phase === 'restart' && rs?.placed) {
          const far = rs.kind === 'angolo' ? 110 : 80;
          x = b.x + Math.cos(rs.aim) * far * sim.S * (this.mode === 'dietro' ? 0.4 : 0.55);
          y = b.y + Math.sin(rs.aim) * far * sim.S * (this.mode === 'dietro' ? 1 : 0.55);
        } else if (h && sim.phase === 'play' && !sim.second) {
          const w = this.mode === 'dietro' ? (sim.locked ? 0.85 : 0.6) : sim.locked ? 0.45 : 0.22;
          x = x * (1 - w) + h.x * w;
          y = y * (1 - w) + h.y * w;
        }
        const k = damp(4.5, dt);
        this.focus.x += (x - this.focus.x) * k;
        this.focus.y += (y - this.focus.y) * k;
        // palla lontana dal proprio giocatore: si allarga l'inquadratura
        const gapK = h && !sim.second ? Math.min(0.28, Math.max(0, Math.hypot(b.x - h.x, b.y - h.y) - 150) / 700) : 0;
        // chi non deve uscire dall'inquadratura: chi batte, altrimenti chi controlli
        const keep = sim.phase === 'restart' && rs?.placed ? rs.taker : h;
        want = camView(this.mode, this.focus.x, this.focus.y, sim.W, sim.H, dir, this.mode === 'dietro' ? spread : spread + gapK, keep ? (this.focus.x - keep.x) * dir : 0);
        if (this.mode === 'tv' && sim.phase === 'restart' && rs?.placed && rs.kind === 'angolo') {
          // la bandierina non deve finire sotto ai tasti
          const sx = Math.sign(b.x - sim.W / 2) * 95;
          const sy = b.y > sim.H / 2 ? 40 : 0;
          want.px += sx;
          want.tx += sx;
          want.pz += sy;
          want.tz += sy;
        }
      }
      if (this.introT < 1.3) {
        this.introT += dt;
        rate = 2.4;
      }
    }
    const c = this.cam;
    const k = rate === Infinity ? 1 : damp(rate, dt);
    for (const key of ['px', 'py', 'pz', 'tx', 'ty', 'tz', 'fov'] as const) c[key] += (want[key] - c[key]) * k;
    const [sx, sy] = this.shakeV.step(dt, t);
    this.camera.position.set(c.px + sx, Math.max(6, c.py + sy), c.pz);
    this.camera.lookAt(c.tx + sx * 0.6, c.ty + sy * 0.6, c.tz);
    this.camera.fov = c.fov / f.zoom;
    this.camera.updateProjectionMatrix();
    this.hideNearSides();
    this.fadeProps(dt);
    // la luce (e la sua ombra) segue l'azione
    this.sun.target.position.set(c.tx, 0, c.tz);
    if (this.rsky) this.sun.position.copy(this.rsky.sun).multiplyScalar(350).add(this.sun.target.position);
    else this.sun.position.set(c.tx - 130, 300, c.tz + 110);
    this.world.sky.position.set(this.camera.position.x, 0, this.camera.position.z);
  }

  /** Le tribune tra la telecamera e il campo si nascondono. */
  private hideNearSides() {
    const { x, z } = this.camera.position;
    const m = 26;
    for (const s of this.world.sides) {
      s.group.visible = s.id === 'n' ? z > -m : s.id === 's' ? z < this.H + m : s.id === 'w' ? x > -m : x < this.W + m;
    }
  }

  /** Un ostacolo tra la telecamera e la palla (o il tuo giocatore) diventa quasi trasparente. */
  private fadeProps(dt: number) {
    const { x: cx, z: cz } = this.camera.position;
    const eyes = [this.sim.ball, this.sim.human, this.sim.human2];
    for (const q of this.world.props) {
      let hide = Math.hypot(q.x - cx, q.z - cz) < q.r + 60;
      for (const e of eyes) {
        if (!e || hide) continue;
        const dx = e.x - cx, dz = e.y - cz;
        const l2 = dx * dx + dz * dz;
        const k = ((q.x - cx) * dx + (q.z - cz) * dz) / l2;
        // solo l'ultimo tratto: più vicino alla telecamera la vista passa sopra
        if (k > 0.35 && k < 1) hide = Math.hypot(cx + dx * k - q.x, cz + dz * k - q.z) < q.r + 7;
      }
      const m = q.m.material as THREE.MeshLambertMaterial;
      m.opacity += ((hide ? 0.22 : 1) - m.opacity) * damp(9, dt);
      m.depthWrite = m.opacity > 0.6;
    }
  }

  /** Angoli del replay: dietro la porta, bordo campo, alle spalle di chi tira. */
  private replayView(r: { head: number; goal: number; seed: number }): CamView {
    const b = this.sim.ball;
    const right = this.replaySide ?? (this.replaySide = b.x > this.W / 2);
    const gx = right ? this.W : 0;
    const o = right ? 1 : -1;
    const near = r.head > r.goal - 40;
    const shot = r.seed % 3;
    // con la palla in rete non si guarda oltre la linea di fondo: lì il campo finisce
    const bx = right ? Math.min(b.x, gx - 34) : Math.max(b.x, 34);
    if (shot === 0) return { px: gx + o * 62, py: 34, pz: this.H / 2 + (b.y < this.H / 2 ? 52 : -52), tx: bx, ty: 8 + b.z * 0.6, tz: b.y, fov: near ? 40 : 50 };
    if (shot === 1) return { px: bx + o * 4, py: 16, pz: Math.min(this.H + 16, b.y + 112), tx: bx + o * 14, ty: 11 + b.z * 0.5, tz: b.y, fov: near ? 40 : 46 };
    return { px: b.x - o * 82, py: 30 + b.z * 0.4, pz: b.y + (b.y - this.H / 2) * 0.25, tx: b.x + o * 60, ty: 9, tz: b.y + (this.H / 2 - b.y) * 0.4, fov: near ? 42 : 50 };
  }
  private replaySide?: boolean;
  startReplay(right: boolean) {
    this.replaySide = right;
  }

  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    for (const { v } of this.players) v.dispose();
    this.sun.shadow.map?.dispose();
    disposeTree(this.scene);
    this.rsky?.dispose();
    this.outlineM.dispose();
    this.canvas.remove();
  }
}

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const C = new THREE.Color();
/** Porta un anello disteso a terra di fronte alla telecamera. */
const FACE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

function ballTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 16;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fafafa';
  c.fillRect(0, 0, 32, 16);
  c.fillStyle = '#23232e';
  for (const [x, y, w, h] of [[2, 6, 4, 3], [10, 8, 4, 3], [18, 6, 4, 3], [26, 8, 4, 3], [6, 2, 5, 2], [22, 2, 5, 2], [14, 12, 5, 2], [30, 12, 2, 2], [0, 12, 3, 2], [0, 0, 32, 1], [0, 15, 32, 1]]) c.fillRect(x, y, w, h);
  return pixelTex(cv);
}
