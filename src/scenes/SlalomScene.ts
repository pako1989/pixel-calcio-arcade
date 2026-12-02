import Phaser from 'phaser';
import type { TeamDef } from '../sim/types';
import { frameIndex, makePlayerSheet, FRAME } from '../gfx/sprites';
import { button, COLORS, panel, shadowTxt, txt } from '../ui/ui';
import { sfx } from '../audio/sfx';
import { Rng } from '../sim/math';
import { backToMenu } from './demo';
import { load, progressOf, save } from '../save/storage';
import { TEAMS } from '../data/teams';
import { DRILLS, finishTraining, SLALOM_DODGE, SLALOM_GATE, SLALOM_HIT, SLALOM_TIME, slalomCourse, trainingState, type SlalomGate } from '../modes/training';
import { equipped, grownTeam, kitVariant } from '../modes/progress';
import { today } from '../modes/daily';

/**
 * Allenamento SLALOM: si corre in avanti palla al piede, il dito (o le frecce) sposta il
 * giocatore a destra e a sinistra. Porticine da attraversare, paletti da evitare e difensori
 * che scivolano. Il tempo scorre: più porte, più punti.
 */
export class SlalomScene extends Phaser.Scene {
  private team!: TeamDef;
  private rival!: TeamDef;
  private course: SlalomGate[] = [];
  /** Metri percorsi (px nel mondo dello slalom). */
  private dist = 0;
  private speed = 150;
  /** Posizione orizzontale del giocatore (0..1 del corridoio) e dove vuole andare. */
  private px = 0.5;
  private want = 0.5;
  private stumble = 0;
  private timeLeft = SLALOM_TIME;
  private score = 0;
  private combo = 0;
  private next = 0;
  private done = false;
  private started = false;
  private g!: Phaser.GameObjects.Graphics;
  private player!: Phaser.GameObjects.Sprite;
  private ball!: Phaser.GameObjects.Sprite;
  private defs: Phaser.GameObjects.Sprite[] = [];
  private hud!: Phaser.GameObjects.Text;
  private hint?: Phaser.GameObjects.Text;
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;

  constructor() {
    super('slalom');
  }

  init() {
    const p = progressOf();
    const base = TEAMS.find((t) => t.id === load().settings.homeTeam) ?? TEAMS[0];
    this.team = kitVariant(grownTeam(base, p), equipped(p, 'maglia'));
    this.rival = TEAMS[(TEAMS.indexOf(base) + 2) % TEAMS.length];
    const rng = new Rng(Date.now());
    this.course = slalomCourse(() => rng.next());
    this.dist = 0;
    this.speed = 150;
    this.px = this.want = 0.5;
    this.stumble = 0;
    this.timeLeft = SLALOM_TIME;
    this.score = 0;
    this.combo = 0;
    this.next = 0;
    this.done = false;
    this.started = false;
    this.defs = [];
  }

  /** Corridoio dello slalom sullo schermo. */
  private get lane() {
    const W = this.scale.width;
    const w = Math.min(360, W * 0.56);
    return { x0: W / 2 - w / 2, w };
  }

  private get playerY() {
    return this.scale.height * 0.74;
  }

  create() {
    this.cameras.main.fadeIn(250, 10, 8, 20);
    this.g = this.add.graphics();
    const dribbler = [...this.team.players].filter((p) => p.role !== 'GK').sort((a, b) => b.stats.control - a.stats.control)[0];
    makePlayerSheet(this, 'sl_player', this.team, dribbler);
    this.player = this.add.sprite(0, this.playerY, 'sl_player', frameIndex('up', 'idle')).setScale(2.6).setOrigin(0.5, 22 / FRAME).setDepth(5);
    this.ball = this.add.sprite(0, this.playerY - 14, 'ball', 0).setScale(2.2).setDepth(6);
    const rd = this.rival.players.filter((p) => p.role === 'DEF')[0] ?? this.rival.players[1];
    makePlayerSheet(this, 'sl_def', this.rival, rd);
    const W = this.scale.width;
    const bg = this.add.graphics().setDepth(19);
    panel(bg, W / 2 - 140, 6, 280, 26, 0x1b1d2e, 0x2e3250, 0.92);
    this.hud = txt(this, W / 2, 19, '', 7, '#ffd23f').setDepth(20);
    this.hint = txt(this, W / 2, this.scale.height / 2 - 30, 'Trascina il dito (o le frecce) per spostarti:\npassa tra i paletti ed evita i difensori!\n\nTocca per partire', 7, '#ffffff', { align: 'center', backgroundColor: '#0d0a1acc', padding: { x: 8, y: 6 } }).setDepth(30);
    button(this, W - 22, 18, 26, 22, 'X', () => this.scene.start('training'), { size: 8 }).c.setDepth(31);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.started && !this.done) {
        this.started = true;
        this.hint?.destroy();
        this.hint = undefined;
        sfx.whistle(1);
      }
      this.steer(p);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => p.isDown && this.steer(p));
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard?.addKeys({ l: K.LEFT, r: K.RIGHT, a: K.A, d: K.D, sp: K.SPACE }) as Record<string, Phaser.Input.Keyboard.Key>;
    this.keys?.sp.on('down', () => {
      if (!this.started && !this.done) {
        this.started = true;
        this.hint?.destroy();
        this.hint = undefined;
      }
    });
    this.events.once('shutdown', () => this.input.removeAllListeners());
    this.draw();
  }

  private steer(p: Phaser.Input.Pointer) {
    const { x0, w } = this.lane;
    this.want = Phaser.Math.Clamp((p.x - x0) / w, 0.04, 0.96);
  }

  /** Coordinata a schermo di un punto del percorso (distanza dall'inizio). */
  private screenY(y: number) {
    return this.playerY - (y - this.dist);
  }

  update(_t: number, ms: number) {
    const dt = Math.min(0.05, ms / 1000);
    if (this.started && !this.done) {
      // frecce: spostamento continuo
      const k = this.keys;
      if (k && (k.l.isDown || k.a.isDown)) this.want = Math.max(0.04, this.want - dt * 1.4);
      if (k && (k.r.isDown || k.d.isDown)) this.want = Math.min(0.96, this.want + dt * 1.4);
      this.timeLeft -= dt;
      this.speed = Math.min(260, this.speed + dt * 3);
      const sp = this.stumble > 0 ? this.speed * 0.35 : this.speed;
      this.stumble = Math.max(0, this.stumble - dt);
      this.dist += sp * dt;
      this.px += (this.want - this.px) * Math.min(1, dt * 9);
      this.checkGates();
      if (this.timeLeft <= 0) this.finish();
    }
    this.draw();
  }

  private checkGates() {
    const { w } = this.lane;
    while (this.next < this.course.length && this.course[this.next].y <= this.dist) {
      const gt = this.course[this.next++];
      const cx = this.lane.x0 + this.playerXpx();
      if (gt.defender) {
        // il difensore scivola verso il centro della porticina: preso se sei lì
        const dx = Math.abs(this.px - gt.x) * w;
        if (dx < 26) this.hit('PRESO!', cx);
        else this.gain(SLALOM_DODGE, 'SALTATO!', '#3fd0ff', cx);
      } else {
        const half = gt.w / 2;
        const off = Math.abs(this.px - gt.x);
        const pole = Math.abs(off - half) * w;
        if (pole < 8) this.hit('PALETTO!', cx);
        else if (off < half) this.gain(SLALOM_GATE + (this.combo >= 4 ? 1 : 0), this.combo >= 4 ? 'COMBO!' : 'PORTA!', '#ffd23f', cx);
        else {
          this.combo = 0;
          this.pop('MANCATA', '#8a8fb0', cx);
        }
      }
    }
  }

  private playerXpx() {
    return this.px * this.lane.w;
  }

  private gain(n: number, label: string, color: string, x: number) {
    this.score += n;
    this.combo++;
    sfx.select();
    this.pop(`${label} +${n}`, color, x);
  }

  private hit(label: string, x: number) {
    this.score = Math.max(0, this.score + SLALOM_HIT);
    this.combo = 0;
    this.stumble = 0.7;
    sfx.tackle();
    this.cameras.main.shake(120, 0.006);
    this.pop(`${label} ${SLALOM_HIT}`, '#ff5a5a', x);
  }

  private pop(text: string, color: string, x: number) {
    const t = shadowTxt(this, x, this.playerY - 50, text, 8, color, '#1a1222', 1).c.setDepth(25);
    this.tweens.add({ targets: t, y: t.y - 30, alpha: 0, duration: 700, onComplete: () => t.destroy() });
  }

  private draw() {
    const g = this.g;
    const W = this.scale.width;
    const H = this.scale.height;
    const { x0, w } = this.lane;
    g.clear();
    // prato a strisce che scorre
    const band = 40;
    const off = this.dist % (band * 2);
    for (let y = -band * 2; y < H + band * 2; y += band) {
      const k = Math.floor((y + this.dist - off) / band);
      g.fillStyle(Math.abs(k) % 2 ? 0x3d9a3a : 0x48a842).fillRect(0, y + off, W, band);
    }
    g.fillStyle(0x0d0a1a, 0.35).fillRect(0, 0, x0 - 6, H).fillRect(x0 + w + 6, 0, W - x0 - w - 6, H);
    g.fillStyle(0xeff6ea, 0.8).fillRect(x0 - 6, 0, 2, H).fillRect(x0 + w + 4, 0, 2, H);
    // porticine e difensori visibili
    let di = 0;
    for (let i = this.next; i < this.course.length; i++) {
      const gt = this.course[i];
      const sy = this.screenY(gt.y);
      if (sy < -30) break;
      if (sy > H + 30) continue;
      const cx = x0 + gt.x * w;
      if (gt.defender) {
        // scivola dal lato verso il centro della porticina quando si avvicina
        const k = Phaser.Math.Clamp(1 - (gt.y - this.dist) / 220, 0, 1);
        const from = gt.x < 0.5 ? x0 + w + 20 : x0 - 20;
        const dx = from + (cx - from) * k;
        let s = this.defs[di];
        if (!s) s = this.defs[di] = this.add.sprite(0, 0, 'sl_def', 0).setScale(2.4).setOrigin(0.5, 22 / FRAME).setDepth(4);
        s.setVisible(true).setPosition(dx, sy).setFlipX(from < cx).setFrame(frameIndex('side', k > 0.6 ? 'slide' : `run${Math.floor(this.time.now / 90) % 4}` as 'run0'));
        di++;
      } else {
        const half = (gt.w / 2) * w;
        for (const x of [cx - half, cx + half]) {
          g.fillStyle(0x000000, 0.25).fillEllipse(x + 2, sy + 2, 12, 5);
          g.fillStyle(0xff8a2a).fillTriangle(x - 6, sy, x + 6, sy, x, sy - 18);
          g.fillStyle(0xffffff).fillRect(x - 3, sy - 10, 6, 3);
        }
        g.fillStyle(0xffd23f, 0.25).fillRect(cx - half + 6, sy - 2, half * 2 - 12, 3);
      }
    }
    for (let i = di; i < this.defs.length; i++) this.defs[i].setVisible(false);
    // giocatore e palla
    const x = x0 + this.playerXpx();
    const run = this.started && !this.done ? `run${Math.floor(this.dist / 14) % 4}` : 'idle';
    this.player.setPosition(x, this.playerY).setFrame(frameIndex('up', run as 'run0')).setAlpha(this.stumble > 0 && Math.floor(this.time.now / 80) % 2 ? 0.5 : 1);
    const bob = Math.sin(this.dist / 9) * 3;
    this.ball.setPosition(x + 4 + (this.want - this.px) * 30, this.playerY - 6 - Math.abs(bob) * 0.6).setFrame(Math.floor(this.dist / 8) % 4);
    this.hud.setText(`SLALOM  ·  ${Math.max(0, Math.ceil(this.timeLeft))}s  ·  PUNTI ${this.score}${this.combo >= 3 ? `  ·  x${this.combo}` : ''}`);
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    const W = this.scale.width;
    const H = this.scale.height;
    const drill = DRILLS.find((d) => d.id === 'slalom')!;
    const p = progressOf();
    const base = TEAMS.find((t) => t.id === load().settings.homeTeam) ?? TEAMS[0];
    const t = trainingState(p.training, today());
    const rw = finishTraining(p, t, base, drill, this.score);
    p.training = t;
    save();
    sfx.whistle(3);
    const c = this.add.container(0, 0).setDepth(50);
    c.add(this.add.rectangle(0, 0, W, H, 0x0a0816, 0.7).setOrigin(0).setInteractive());
    c.add(shadowTxt(this, W / 2, 70, 'FINE SLALOM', 16, '#ffd23f').c);
    c.add(txt(this, W / 2, 104, `Punti: ${this.score}${rw.record ? '  ·  NUOVO RECORD!' : `  ·  record ${t.best.slalom ?? 0}`}`, 8, rw.record ? '#5be37d' : '#ffffff'));
    const lines: [string, string][] = [];
    if (rw.tired) lines.push(['I giocatori sono stanchi: niente esperienza fino a domani', '#ff9a5a']);
    else lines.push([`+${rw.xp} esperienza a ogni giocatore di movimento`, '#3fd0ff']);
    for (const u of rw.ups.slice(0, 3)) lines.push([`${u.name} sale al livello ${u.level}${u.skill ? ` · nuova abilità: ${u.skill}` : ''}`, '#ff7ab8']);
    lines.forEach(([s, col], i) => c.add(txt(this, W / 2, 132 + i * 16, s, 6, col)));
    if (rw.record || rw.ups.length) sfx.fanfare();
    c.add(button(this, W / 2 - 150, H - 60, 130, 28, 'ESERCIZI', () => this.scene.start('training'), { color: 0x3a3d55 }).c);
    c.add(button(this, W / 2, H - 60, 130, 28, 'RIPROVA', () => this.scene.restart(), { color: COLORS.good, textColor: '#1a1222' }).c);
    c.add(button(this, W / 2 + 150, H - 60, 130, 28, 'MENU', () => backToMenu(this), { color: 0x3a3d55 }).c);
  }
}
