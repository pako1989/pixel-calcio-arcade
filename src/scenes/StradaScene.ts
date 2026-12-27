import Phaser from 'phaser';
import { arrow, button, COLORS, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { load, save } from '../save/storage';
import { frameIndex, makePlayerSheet } from '../gfx/sprites';
import { HAIR, SKIN } from '../gfx/palette';
import type { Difficulty, PlayerStats } from '../sim/types';
import { HERO_NAMES, HERO_NUMBERS } from '../modes/career';
import {
  beaten, CAMPETTI, crewTeam, DAILY_COINS, FINAL_IDX, newStrada, replayLines, resolveRecruit, respectOf, STRADA_GOAL_TEXT,
  STRADA_KITS, STRADA_RULES, stradaRules, stradaTeam, surpriseRule, unlocked, type StradaCaptain, type StradaState,
} from '../modes/strada';
import { PITCHES } from '../data/pitches';
import { today } from '../modes/daily';
import { backToMenu, backToScene } from './demo';
import { askName } from '../ui/nameInput';
import { sfx } from '../audio/sfx';

const NAMES = HERO_NAMES.filter((n) => !['Mimmo', 'Teresa', 'Ciro', 'Gigi'].includes(n));
const DIFFS: Difficulty[] = ['facile', 'normale', 'difficile'];
const ROLE_NAME = { GK: 'PORTIERE', DEF: 'DIFESA', MID: 'CENTROCAMPO', FWD: 'ATTACCO' } as const;

/** Strade del rione sulla mappa (x1, y1, x2, y2 normalizzati). */
const STREETS: [number, number, number, number][] = [
  [0.05, 0.62, 0.95, 0.62],
  [0.05, 0.36, 0.95, 0.36],
  [0.34, 0.05, 0.34, 0.95],
  [0.7, 0.05, 0.7, 0.95],
];

/** Stellina pixel 7x7 (il carattere ★ nel font pixel è minuscolo). */
const STAR = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '##...##'];
function pixStar(g: Phaser.GameObjects.Graphics, cx: number, cy: number, on: boolean) {
  const x0 = Math.round(cx - 3);
  const y0 = Math.round(cy - 3);
  g.fillStyle(0x1a1222, 1).fillRect(x0 - 1, y0 - 1, 9, 9);
  STAR.forEach((row, y) => {
    for (let x = 0; x < 7; x++) if (row[x] === '#') g.fillStyle(on ? 0xffd23f : 0x4a4e64, 1).fillRect(x0 + x, y0 + y, 1, 1);
  });
}

interface SceneData {
  celebrate?: number;
}

/** Calcio di strada: crea la squadra, mappa del rione, campetti, ingaggi. */
export class StradaScene extends Phaser.Scene {
  private teamName = 'Rione United';
  private draft!: StradaCaptain;
  private kit = 0;
  private diff: Difficulty = 'normale';
  private confirmReset = false;
  private selected = -1;
  private celebrate?: number;

  constructor() {
    super('strada');
  }

  init(d: SceneData) {
    this.celebrate = d?.celebrate;
    this.selected = -1;
  }

  create() {
    this.draft = {
      name: NAMES[Math.floor(Math.random() * NAMES.length)],
      number: 10,
      look: { skin: Math.floor(Math.random() * SKIN.length), hair: Math.floor(Math.random() * 5), hairStyle: 1 },
    };
    const d = load().settings.difficulty as Difficulty;
    this.diff = DIFFS.includes(d) ? d : 'normale';
    this.confirmReset = false;
    this.cameras.main.fadeIn(200, 10, 8, 20);
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build() {
    this.tweens.killAll();
    this.children.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, 0x0d0a1a, 0.92).setOrigin(0).setInteractive();
    const sd = load().strada;
    if (!sd) this.buildCreate(W, H);
    else if (sd.recruit !== null) this.buildRecruit(sd, W, H);
    else this.buildMap(sd, W, H);
  }

  // ------------------------------------------------------------ creazione

  private buildCreate(W: number, H: number) {
    shadowTxt(this, W / 2, 18, 'CALCIO DI STRADA', 16, '#ffd23f');
    txt(this, W / 2, 38, (load().settings.undici ? '11 contro 11' : '5 contro 5') + ' nei campetti del rione: muri, bande e regole di strada.', 6, '#ff7ab8');

    const fake = newStrada(this.teamName, { ...this.draft }, this.kit, this.diff);
    const team = stradaTeam(fake);
    const g = this.add.graphics();
    const lx = Math.max(16, W / 2 - 274);
    panel(g, lx, 56, 236, 224, 0x1b1d2e, STRADA_KITS[this.kit].colors.shirt, 0.94);
    txt(this, lx + 118, 70, this.teamName.toUpperCase(), 8, '#ffffff');
    [0, 1, 2, 3].forEach((i, k) => {
      const key = `sd_mate_${i}`;
      makePlayerSheet(this, key, team, team.players[i]);
      const x = lx + 34 + k * 56;
      this.add.image(x, 134, key, frameIndex('down', 'idle')).setScale(2).setOrigin(0.5, 1).setTint(0xb0b0c8);
      txt(this, x, 142, team.players[i].name, 6, '#8a8fb0');
    });
    makePlayerSheet(this, 'sd_cap_prev', team, team.players[4]);
    const img = this.add.image(lx + 118, 246, 'sd_cap_prev', frameIndex('down', 'idle')).setScale(4).setOrigin(0.5, 1);
    this.tweens.add({ targets: img, y: 242, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    txt(this, lx + 118, 262, `CAP. ${this.draft.name.toUpperCase()}  N. ${this.draft.number}`, 6, '#ffd23f');

    const rx = lx + 236 + 30 + 120;
    const row = (y: number, label: string, value: string, change: (d: -1 | 1) => void) => {
      txt(this, rx - 116, y, label, 6, '#8a8fb0').setOrigin(0, 0.5);
      txt(this, rx + 34, y, value, 6, '#ffffff');
      arrow(this, rx - 30, y, -1, () => {
        change(-1);
        sfx.select();
        this.build();
      });
      arrow(this, rx + 98, y, 1, () => {
        change(1);
        sfx.select();
        this.build();
      });
    };
    const cyc = (v: number, n: number, d: number) => (v + d + n) % n;
    txt(this, rx - 116, 66, 'SQUADRA', 6, '#8a8fb0').setOrigin(0, 0.5);
    button(this, rx + 34, 66, 140, 20, this.teamName.toUpperCase(), () => {
      askName(this.teamName, 14, 'NOME DELLA SQUADRA').then((n) => {
        if (n) this.teamName = n;
        if (this.scene.isActive()) this.build();
      });
    }, { size: 7, color: 0xc0306a });
    txt(this, rx - 116, 92, 'CAPITANO', 6, '#8a8fb0').setOrigin(0, 0.5);
    button(this, rx + 34, 92, 140, 20, this.draft.name.toUpperCase(), () => {
      askName(this.draft.name, 12, 'NOME DEL CAPITANO').then((n) => {
        if (n) this.draft.name = n;
        if (this.scene.isActive()) this.build();
      });
    }, { size: 7, color: 0x2f6fd0 });
    row(118, 'MAGLIA', STRADA_KITS[this.kit].name, (d) => (this.kit = cyc(this.kit, STRADA_KITS.length, d)));
    const L = this.draft.look;
    row(144, 'PELLE', `${L.skin + 1}/${SKIN.length}`, (d) => (L.skin = cyc(L.skin, SKIN.length, d)));
    row(170, 'CAPELLI', `${L.hair + 1}/${HAIR.length}`, (d) => (L.hair = cyc(L.hair, HAIR.length, d)));
    row(196, 'NUMERO', String(this.draft.number), (d) => {
      const i = HERO_NUMBERS.indexOf(this.draft.number);
      this.draft.number = HERO_NUMBERS[cyc(Math.max(0, i), HERO_NUMBERS.length, d)];
    });
    txt(this, rx - 116, 224, 'CPU', 6, '#8a8fb0').setOrigin(0, 0.5);
    const bs: Button[] = [];
    DIFFS.forEach((d, i) => {
      const b = button(this, rx - 44 + i * 70, 224, 64, 20, d.toUpperCase(), () => {
        this.diff = d;
        bs.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(d === this.diff);
      bs.push(b);
    });
    txt(this, rx + 10, 252, 'Ogni campetto ha le sue regole e la sua banda.\nPrendi stelle, guadagna rispetto, ingaggia i talenti.', 6, '#8a8fb0', { align: 'center', lineSpacing: 4 });

    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const go = button(this, W - 118, H - 30, 206, 34, 'SCENDI IN STRADA', () => {
      const sd = newStrada(this.teamName, { ...this.draft, look: { ...this.draft.look } }, this.kit, this.diff);
      save((s) => (s.strada = sd));
      sfx.select();
      backToScene(this, 'story', { lines: CAMPETTI[0].before, step: 0, then: 'match', saga: 'strada' });
    }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
    this.tweens.add({ targets: go.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ------------------------------------------------------------ mappa del rione

  private buildMap(sd: StradaState, W: number, H: number) {
    const resp = respectOf(sd);
    if (this.selected < 0) {
      if (this.celebrate !== undefined) this.selected = this.celebrate;
      else {
        const next = CAMPETTI.findIndex((_, i) => unlocked(sd, i) && !beaten(sd, i));
        this.selected = next >= 0 ? next : 0;
      }
    }
    const mw = Math.min(310, W * 0.52);
    const mh = H - 36;
    const mx = 10;
    const my = 18;
    const g = this.add.graphics();
    panel(g, mx, my, mw, mh, 0x2a2630, 0x5a5560, 0.97);
    // isolati e strade
    for (let bx = 0; bx < 6; bx++) {
      for (let by = 0; by < 6; by++) {
        const x = mx + 8 + bx * ((mw - 16) / 6);
        const y = my + 8 + by * ((mh - 16) / 6);
        g.fillStyle([0x4a3f3a, 0x544640, 0x3f3a44][(bx + by * 2) % 3], 0.9).fillRect(x + 3, y + 3, (mw - 16) / 6 - 6, (mh - 16) / 6 - 6);
        g.fillStyle(0xffd88a, 0.5).fillRect(x + 8, y + 8, 2, 2);
      }
    }
    for (const [x1, y1, x2, y2] of STREETS) {
      const ax = mx + x1 * mw;
      const ay = my + y1 * mh;
      const bx = mx + x2 * mw;
      const by = my + y2 * mh;
      g.fillStyle(0x1c1a22, 1).fillRect(Math.min(ax, bx) - 4, Math.min(ay, by) - 4, Math.abs(bx - ax) + 8, Math.abs(by - ay) + 8);
      for (let k = 0; k < 40; k++) {
        const t = k / 40;
        if (k % 2) g.fillStyle(0xf2d24a, 0.5).fillRect(ax + (bx - ax) * t - 1, ay + (by - ay) * t - 1, ay === by ? 4 : 1, ay === by ? 1 : 4);
      }
    }
    // il mare in alto a sinistra
    g.fillStyle(0x1a5aa8, 0.9).fillRect(mx + 4, my + 4, mw * 0.3, mh * 0.16);
    g.fillStyle(0x1a1222, 0.85).fillRect(mx + 4, my + 4, 132, 16);
    txt(this, mx + 10, my + 12, `RIONE · RISPETTO ${resp}`, 6, '#ffd23f').setOrigin(0, 0.5);
    pixStar(g, mx + 128, my + 12, true);

    CAMPETTI.forEach((c, i) => {
      const px = Math.round(mx + c.mx * mw);
      const py = Math.round(my + c.my * mh);
      const open = unlocked(sd, i);
      const won = beaten(sd, i);
      const final = i === FINAL_IDX;
      const col = won ? 0x5be37d : open ? 0xffd23f : 0x6a6e80;
      // campetto in miniatura
      g.fillStyle(0x1a1222).fillRect(px - 13, py - 9, 26, 18);
      g.fillStyle(final ? 0x2a2f44 : won ? 0x2f8a4a : open ? 0x5a5d66 : 0x3a3d4a).fillRect(px - 12, py - 8, 24, 16);
      g.fillStyle(col).fillRect(px - 12, py - 8, 24, 1).fillRect(px - 12, py + 7, 24, 1).fillRect(px, py - 8, 1, 16);
      g.fillStyle(0xffffff, 0.8).fillRect(px - 12, py - 2, 2, 4).fillRect(px + 10, py - 2, 2, 4);
      if (!open) {
        g.fillStyle(0x1a1222).fillRect(px - 4, py - 3, 8, 7);
        g.fillStyle(0xa0a4b8).fillRect(px - 3, py - 2, 6, 5).fillRect(px - 2, py - 6, 4, 4);
      }
      if (open && !won) {
        const ring = this.add.graphics();
        ring.lineStyle(2, final ? 0xff7ab8 : 0xffd23f, 1).strokeRect(-16, -12, 32, 24);
        ring.setPosition(px, py);
        this.tweens.add({ targets: ring, scale: 1.35, alpha: 0, duration: 900, repeat: -1 });
      }
      // stelle
      const sg = this.add.graphics();
      sd.stars[i].forEach((on, k) => pixStar(sg, px - 9 + k * 9, py + 15, on));
      txt(this, px, py - 16, final ? 'GABBIA' : c.name.replace(/^(IL |LA |L')/, ''), 6, i === this.selected ? '#ffd23f' : open ? '#ffffff' : '#8a8fb0', { stroke: '#1a1222', strokeThickness: 3 });
      const z = this.add.zone(px, py, 40, 34).setInteractive({ useHandCursor: true });
      z.on('pointerup', () => {
        if (this.selected === i) return;
        this.selected = i;
        this.celebrate = undefined;
        sfx.select();
        this.build();
      });
    });

    if (this.celebrate !== undefined && beaten(sd, this.celebrate)) {
      const c = CAMPETTI[this.celebrate];
      const banner = shadowTxt(this, mx + mw / 2, H / 2 - 20, this.celebrate === FINAL_IDX ? 'RE DEL RIONE!' : `${c.name.replace(/^(IL |LA |L')/, '')} È VOSTRO!`, 12, '#ffd23f', '#a0381e', 3);
      banner.c.setScale(0.3).setAlpha(0);
      this.tweens.add({ targets: banner.c, scale: 1, alpha: 1, delay: 250, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: banner.c, alpha: 0, delay: 2100, duration: 450 });
      this.celebrate = undefined;
    }

    this.buildPanel(sd, mx + mw + 10, W, H);
  }

  private buildPanel(sd: StradaState, rx: number, W: number, H: number) {
    const g = this.add.graphics();
    const rw = W - rx - 10;
    const rcx = rx + rw / 2;
    const i = this.selected;
    const c = CAMPETTI[i];
    const open = unlocked(sd, i);
    const won = beaten(sd, i);
    const day = today();
    panel(g, rx, 10, rw, 296, 0x1b1d2e, won ? COLORS.good : open ? COLORS.accent : 0x3a3d55, 0.95);

    txt(this, rcx, 22, i === FINAL_IDX ? 'FINALE DEL RIONE' : `CAMPETTO ${i + 1}/${FINAL_IDX}`, 6, '#8a8fb0');
    shadowTxt(this, rcx, 38, c.name, c.name.length > 16 ? 8 : 12, won ? '#5be37d' : '#ffffff');
    txt(this, rcx, 54, PITCHES[c.pitch].name + (c.night ? ' · notte' : ''), 6, '#3fd0ff');

    // banda avversaria
    const opp = crewTeam(sd, i);
    makePlayerSheet(this, `sd_boss_${i}`, opp, opp.players[4]);
    this.add.image(rx + 26, 96, `sd_boss_${i}`, frameIndex('down', 'idle')).setScale(2).setOrigin(0.5, 1);
    txt(this, rx + 44, 72, opp.name.toUpperCase(), 6, '#ffffff').setOrigin(0, 0.5);
    txt(this, rx + 44, 84, `Capo: ${c.boss.name} · forza ${c.crew.stars}/5`, 6, '#d8dcf0').setOrigin(0, 0.5);

    // regole
    const extra = won ? surpriseRule(i, day) : undefined;
    const rules = stradaRules(i, extra);
    g.fillStyle(0x0d0a1a, 0.8).fillRect(rx + 8, 102, rw - 16, 16 + rules.length * 12);
    txt(this, rx + 14, 110, won ? 'REGOLE (RIVINCITA)' : 'REGOLE DI STRADA', 6, '#ff7ab8').setOrigin(0, 0.5);
    rules.forEach((r, k) => {
      const t = txt(this, rx + 14, 122 + k * 12, `${r === extra ? '+ ' : '· '}${STRADA_RULES[r].name}`, 6, r === extra ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      const hit = this.add.zone(rx + rw / 2, t.y, rw - 16, 12).setInteractive();
      hit.on('pointerup', () => this.toast(STRADA_RULES[r].desc));
    });
    let y = 122 + rules.length * 12 + 6;
    txt(this, rx + rw - 12, 110, 'tocca per info', 6, '#5a5f80').setOrigin(1, 0.5);

    // sfide a stelle
    const goals = ['win', ...c.extra] as const;
    goals.forEach((gname, k) => {
      const ok = sd.stars[i][k];
      pixStar(g, rx + 18, y + 6 + k * 12, ok);
      txt(this, rx + 28, y + 6 + k * 12, STRADA_GOAL_TEXT[gname], 6, ok ? '#ffd23f' : '#d8dcf0').setOrigin(0, 0.5);
    });
    y += 6 + 3 * 12 + 4;

    // talento
    const t = c.talent;
    const tSeen = sd.recruitSeen.includes(i);
    const inTeam = sd.mates.some((m) => m.from === i);
    txt(this, rx + 14, y + 4, `TALENTO: ${won ? t.name : '???'}${inTeam ? ' (con te)' : tSeen ? '' : ''}`, 6, '#ff7ab8').setOrigin(0, 0.5);
    txt(this, rx + 14, y + 16, won ? t.tag : 'Batti la banda per conoscerlo.', 6, '#8a8fb0').setOrigin(0, 0.5);
    y += 28;

    const bw = Math.min(180, rw - 20);
    if (!open) {
      const need = i === FINAL_IDX && respectOf(sd) >= c.respect ? 'Batti tutte le bande del rione' : `Servono ${c.respect} stelle di rispetto (hai ${respectOf(sd)})`;
      txt(this, rcx, Math.max(y + 8, 266), need, 6, '#8a8fb0', { wordWrap: { width: rw - 20 }, align: 'center' });
    } else if (!won) {
      const play = button(this, rcx, 272, bw, 28, i === FINAL_IDX ? 'GIOCA LA FINALE' : 'SFIDA LA BANDA', () => {
        sfx.select();
        backToScene(this, 'story', { lines: c.before, step: i, then: 'match', saga: 'strada' });
      }, { color: COLORS.good, size: 7, textColor: '#1a1222' });
      this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      const daily = sd.dailyDone !== day;
      button(this, rcx - bw / 4 - 2, 272, bw / 2 - 4, 26, 'RIVINCITA', () => {
        sfx.select();
        backToScene(this, 'story', { lines: replayLines(sd, i, day), step: i, then: 'match', saga: 'strada' });
      }, { color: 0xc0306a, size: 6, badge: daily ? `+${DAILY_COINS}` : undefined });
      button(this, rcx + bw / 4 + 2, 272, bw / 2 - 4, 26, 'STORIA', () => {
        backToScene(this, 'story', { lines: [...c.before.filter((l) => l.who !== 'title'), ...c.win], step: i, then: 'strada', saga: 'strada' });
      }, { color: 0x8a3fd0, size: 6 });
    }

    const by = H - 26;
    button(this, rx + 34, by + 4, 60, 24, 'MENU', () => backToMenu(this), { color: 0x3a3d55, size: 6 });
    button(this, rcx - 2, by + 4, Math.min(100, rw - 170), 24, 'ROSA', () => this.showRoster(sd), { size: 6, color: 0x2f6fd0 });
    button(this, rx + rw - 36, by + 4, 64, 24, this.confirmReset ? 'SICURO?' : 'NUOVA', () => {
      if (!this.confirmReset) {
        this.confirmReset = true;
        this.build();
        return;
      }
      this.confirmReset = false;
      this.selected = -1;
      save((s) => delete s.strada);
      this.build();
    }, { size: 6, color: this.confirmReset ? 0x8a3040 : 0x3a3d55 });
  }

  private toast(text: string) {
    const W = this.scale.width;
    const H = this.scale.height;
    const c = this.add.container(0, 0).setDepth(60);
    const bg = this.add.rectangle(W / 2, H - 70, Math.min(420, W - 30), 30, 0x1a1222, 0.95).setStrokeStyle(1, 0xff7ab8);
    const t = txt(this, W / 2, H - 70, text, 6, '#ffffff', { wordWrap: { width: Math.min(400, W - 50) }, align: 'center' });
    c.add([bg, t]);
    this.tweens.add({ targets: c, alpha: 0, delay: 2600, duration: 400, onComplete: () => c.destroy(true) });
  }

  // ------------------------------------------------------------ rosa e ingaggi

  private statLine(s: PlayerStats): string {
    const v = (x: number) => Math.round(x * 50);
    return `VEL ${v(s.speed)} TIR ${v(s.shot)} PAS ${v(s.pass)} DIF ${v(s.tackle)} POR ${v(s.keeping)}`;
  }

  private showRoster(sd: StradaState) {
    const W = this.scale.width;
    const H = this.scale.height;
    const c = this.add.container(0, 0).setDepth(50);
    const shade = this.add.rectangle(0, 0, W, H, 0x090714, 0.85).setOrigin(0).setInteractive();
    const g = this.add.graphics();
    const mw = Math.min(460, W - 30);
    const mx = (W - mw) / 2;
    panel(g, mx, 20, mw, H - 40, 0x161426, 0x3fd0ff, 0.98);
    c.add([shade, g]);
    c.add(shadowTxt(this, W / 2, 36, sd.teamName.toUpperCase(), 10, '#ffd23f').c);
    c.add(txt(this, W / 2, 54, `Partite ${sd.apps} · Vittorie ${sd.wins} · Gol ${sd.goalsFor}-${sd.goalsAgainst} · Rispetto ${respectOf(sd)} stelle`, 6, '#8a8fb0'));
    const team = stradaTeam(sd);
    team.players.forEach((p, i) => {
      const y = 78 + i * 40;
      const key = `sd_roster_${i}`;
      makePlayerSheet(this, key, team, p);
      c.add(this.add.image(mx + 30, y + 16, key, frameIndex('down', 'idle')).setScale(1.5).setOrigin(0.5, 1));
      const from = i < 4 ? sd.mates[i].from : -1;
      c.add(txt(this, mx + 50, y, `${p.name.toUpperCase()}  ·  ${i === 4 ? 'CAPITANO' : ROLE_NAME[p.role]}${from >= 0 ? `  ·  da ${CAMPETTI[from].crew.name}` : ''}`, 6, i === 4 ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5));
      c.add(txt(this, mx + 50, y + 12, this.statLine(p.stats), 6, '#8a8fb0').setOrigin(0, 0.5));
    });
    c.add(txt(this, W / 2, H - 62, 'Più rispetto hai, più la squadra cresce. Nelle regole senza portiere chi sta dietro gioca coi piedi.', 6, '#5a5f80', { wordWrap: { width: mw - 30 }, align: 'center' }));
    const close = button(this, W / 2, H - 38, 110, 22, 'CHIUDI', () => c.destroy(true), { color: 0xe8443a, size: 7 });
    c.add(close.c);
  }

  private buildRecruit(sd: StradaState, W: number, H: number) {
    const idx = sd.recruit!;
    const camp = CAMPETTI[idx];
    const t = camp.talent;
    shadowTxt(this, W / 2, 20, idx === FINAL_IDX ? 'IL BARONE VUOLE GIOCARE CON VOI' : `${t.name.toUpperCase()} VUOLE GIOCARE CON VOI`, 10, '#ff7ab8');
    txt(this, W / 2, 40, `Viene da ${camp.crew.name}: ${t.tag}. Chi lascia il posto?`, 6, '#d8dcf0');
    const team = stradaTeam(sd);
    const g = this.add.graphics();
    // il talento
    const tw = 170;
    const tx = 16;
    panel(g, tx, 56, tw, 200, 0x1b1d2e, 0xff7ab8, 0.95);
    const crew = crewTeam(sd, idx);
    const tdef = { ...team.players[1], name: t.name, look: t.look, role: t.role, stats: t.stats };
    makePlayerSheet(this, 'sd_talent', crew, tdef);
    const ti = this.add.image(tx + tw / 2, 150, 'sd_talent', frameIndex('down', 'celebrate')).setScale(4).setOrigin(0.5, 1);
    this.tweens.add({ targets: ti, y: 146, duration: 500, yoyo: true, repeat: -1 });
    txt(this, tx + tw / 2, 166, `${t.name.toUpperCase()} · ${ROLE_NAME[t.role]}`, 7, '#ffd23f');
    const v = (x: number) => Math.round(x * 50);
    const rows: [string, number][] = [['VELOCITÀ', t.stats.speed], ['TIRO', t.stats.shot], ['PASSAGGIO', t.stats.pass], ['DIFESA', t.stats.tackle], ['PORTA', t.stats.keeping]];
    rows.forEach(([n, x], k) => {
      txt(this, tx + 14, 184 + k * 13, n, 6, '#8a8fb0').setOrigin(0, 0.5);
      g.fillStyle(0x2e3250).fillRect(tx + 80, 181 + k * 13, 70, 6);
      g.fillStyle(0xff7ab8).fillRect(tx + 80, 181 + k * 13, Math.min(70, (v(x) / 60) * 70), 6);
    });

    // i quattro compagni
    const lx = tx + tw + 14;
    const cw = W - lx - 16;
    const rh = 44;
    sd.mates.forEach((m, i) => {
      const y = 58 + i * (rh + 4);
      const p = team.players[i];
      const b = button(this, lx + cw / 2, y + rh / 2, cw, rh, '', () => {
        sfx.select();
        save((s) => {
          if (s.strada) resolveRecruit(s.strada, i);
        });
        this.build();
      }, { color: 0x2a2c44 });
      void b;
      const key = `sd_rmate_${i}`;
      makePlayerSheet(this, key, team, p);
      this.add.image(lx + 22, y + rh - 6, key, frameIndex('down', 'idle')).setScale(1.5).setOrigin(0.5, 1);
      txt(this, lx + 42, y + 12, `${m.name.toUpperCase()} · ${i === 0 ? 'DIETRO (PORTIERE)' : ROLE_NAME[p.role]}`, 6, '#ffffff').setOrigin(0, 0.5);
      txt(this, lx + 42, y + 26, this.statLine(m.stats), 6, '#8a8fb0').setOrigin(0, 0.5);
      txt(this, lx + cw - 10, y + 12, 'SOSTITUISCI', 6, '#ff7ab8').setOrigin(1, 0.5);
    });
    if (t.role !== 'GK') txt(this, lx + cw / 2, 58 + 4 * (rh + 4) + 4, 'Se lo metti dietro, farà il portiere: meglio un altro posto.', 6, '#5a5f80');
    button(this, W / 2, H - 28, 220, 26, 'NO GRAZIE', () => {
      save((s) => {
        if (s.strada) resolveRecruit(s.strada, -1);
      });
      sfx.select();
      this.build();
    }, { color: 0x3a3d55, size: 6 });
  }
}
