import Phaser from 'phaser';
import { arrow, button, COLORS, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { load, save } from '../save/storage';
import { frameIndex, makePlayerSheet } from '../gfx/sprites';
import { HAIR, SKIN } from '../gfx/palette';
import type { Difficulty } from '../sim/types';
import { HERO_NAMES } from '../modes/career';
import {
  avversari, capitoloAperto, capitoloSuperato, CAPITOLI, costoDote, DOTE_MAX, DOTI, guantiLiberi, guantiPresi, miglioraDote,
  newPortiere, PORTIERE_GOAL_TEXT, PORTIERE_KITS, PORTIERE_NUMBERS, portiereTeam, type PortiereHero, type PortiereState,
} from '../modes/portiere';
import { PITCHES } from '../data/pitches';
import { WEATHER_INFO } from '../data/weather';
import { durationFor } from '../modes/undici';
import { backToMenu, backToScene } from './demo';
import { askName } from '../ui/nameInput';
import { sfx } from '../audio/sfx';

const NAMES = HERO_NAMES.filter((n) => n !== 'Dario');
const DIFFS: Difficulty[] = ['facile', 'normale', 'difficile'];

/** Guanto da portiere in pixel (9x9). */
const GUANTO = ['..#.#.#..', '..#.#.#..', '#.#.#.#..', '#.#####..', '#######..', '.######..', '..#####..', '..ooooo..', '..ooooo..'];
function pixGuanto(g: Phaser.GameObjects.Graphics, cx: number, cy: number, on: boolean, s = 1) {
  const x0 = Math.round(cx - 4 * s);
  const y0 = Math.round(cy - 4 * s);
  GUANTO.forEach((row, y) => {
    for (let x = 0; x < 9; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      g.fillStyle(on ? (ch === '#' ? 0xffd23f : 0xe8443a) : ch === '#' ? 0x4a4e64 : 0x34384a, 1).fillRect(x0 + x * s, y0 + y * s, s, s);
    }
  });
}

interface SceneData {
  celebrate?: number;
}

/** Vita da portiere: crea il numero 1, capitoli della storia, specialità e numeri di carriera. */
export class PortiereScene extends Phaser.Scene {
  private teamName = 'Stella Marina';
  private draft!: PortiereHero;
  private kit = 0;
  private diff: Difficulty = 'normale';
  private selected = -1;
  private pagina: 'storia' | 'doti' = 'storia';
  private celebrate?: number;
  private confirmReset = false;

  constructor() {
    super('portiere');
  }

  init(d: SceneData) {
    this.celebrate = d?.celebrate;
    this.selected = -1;
    this.pagina = 'storia';
    this.confirmReset = false;
  }

  create() {
    this.draft = {
      name: NAMES[Math.floor(Math.random() * NAMES.length)],
      number: 1,
      look: { skin: Math.floor(Math.random() * SKIN.length), hair: Math.floor(Math.random() * 5), hairStyle: 1 },
    };
    const d = load().settings.difficulty as Difficulty;
    this.diff = DIFFS.includes(d) ? d : 'normale';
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
    const s = load().portiere;
    if (!s) this.buildCreate(W, H);
    else if (this.pagina === 'doti') this.buildDoti(s, W, H);
    else this.buildStoria(s, W, H);
  }

  // ------------------------------------------------------------ creazione

  private buildCreate(W: number, H: number) {
    shadowTxt(this, W / 2, 18, 'VITA DA PORTIERE', 16, '#ffd23f');
    txt(this, W / 2, 38, 'Tutta la partita in porta: tuffi, uscite, lanci e una storia in 8 capitoli.', 6, '#5be37d');

    const fake = newPortiere({ ...this.draft }, this.teamName, this.kit, this.diff);
    const team = portiereTeam(fake);
    const g = this.add.graphics();
    const lx = Math.max(16, W / 2 - 274);
    panel(g, lx, 56, 236, 224, 0x1b1d2e, PORTIERE_KITS[this.kit].colors.gk, 0.94);
    // porta disegnata dietro al portiere
    g.fillStyle(0x1f4a2a, 1).fillRect(lx + 8, 216, 220, 56);
    g.lineStyle(1, 0xffffff, 0.16);
    for (let x = lx + 34; x <= lx + 202; x += 12) g.lineBetween(x, 96, x, 222);
    for (let y = 104; y <= 222; y += 12) g.lineBetween(lx + 34, y, lx + 202, y);
    g.fillStyle(0xf2f2f2, 1).fillRect(lx + 30, 92, 176, 5).fillRect(lx + 30, 92, 5, 132).fillRect(lx + 201, 92, 5, 132);
    txt(this, lx + 118, 72, this.teamName.toUpperCase(), 8, '#ffffff');
    makePlayerSheet(this, 'pt_prev', team, team.players[0]);
    const img = this.add.image(lx + 118, 246, 'pt_prev', frameIndex('down', 'ready')).setScale(4).setOrigin(0.5, 1);
    this.tweens.add({ targets: img, x: lx + 128, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    txt(this, lx + 118, 262, `${this.draft.name.toUpperCase()}  N. ${this.draft.number}`, 6, '#ffd23f');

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
    txt(this, rx - 116, 66, 'NOME', 6, '#8a8fb0').setOrigin(0, 0.5);
    button(this, rx + 34, 66, 140, 20, this.draft.name.toUpperCase(), () => {
      askName(this.draft.name, 12, 'NOME DEL PORTIERE').then((n) => {
        if (n) this.draft.name = n;
        if (this.scene.isActive()) this.build();
      });
    }, { size: 7, color: 0x2f6fd0 });
    txt(this, rx - 116, 92, 'SQUADRA', 6, '#8a8fb0').setOrigin(0, 0.5);
    button(this, rx + 34, 92, 140, 20, this.teamName.toUpperCase(), () => {
      askName(this.teamName, 14, 'NOME DELLA SQUADRA').then((n) => {
        if (n) this.teamName = n;
        if (this.scene.isActive()) this.build();
      });
    }, { size: 7, color: 0x2a7a5a });
    row(118, 'DIVISA', PORTIERE_KITS[this.kit].name, (d) => (this.kit = cyc(this.kit, PORTIERE_KITS.length, d)));
    const L = this.draft.look;
    row(144, 'PELLE', `${L.skin + 1}/${SKIN.length}`, (d) => (L.skin = cyc(L.skin, SKIN.length, d)));
    row(170, 'CAPELLI', `${L.hair + 1}/${HAIR.length}`, (d) => (L.hair = cyc(L.hair, HAIR.length, d)));
    row(196, 'NUMERO', String(this.draft.number), (d) => {
      this.draft.number = PORTIERE_NUMBERS[cyc(Math.max(0, PORTIERE_NUMBERS.indexOf(this.draft.number)), PORTIERE_NUMBERS.length, d)];
    });
    txt(this, rx - 116, 224, 'CPU', 6, '#8a8fb0').setOrigin(0, 0.5);
    this.diffRow(rx + 26, 224, () => this.diff, (d) => (this.diff = d));
    txt(this, rx + 10, 252, 'Ogni partita ha tre obiettivi: vincili per avere\ni GUANTI e far crescere il tuo numero 1.', 6, '#8a8fb0', { align: 'center', lineSpacing: 4 });

    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const go = button(this, W - 118, H - 30, 206, 34, 'METTI I GUANTI', () => {
      const st = newPortiere({ ...this.draft, look: { ...this.draft.look } }, this.teamName, this.kit, this.diff);
      save((d) => (d.portiere = st));
      sfx.select();
      this.gioca(0);
    }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
    this.tweens.add({ targets: go.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private diffRow(cx: number, y: number, get: () => Difficulty, set: (d: Difficulty) => void) {
    const bs: Button[] = [];
    DIFFS.forEach((d, i) => {
      const b = button(this, cx + (i - 1) * 70, y, 64, 20, d.toUpperCase(), () => {
        set(d);
        bs.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(d === get());
      bs.push(b);
    });
  }

  private gioca(i: number) {
    const s = load().portiere!;
    const c = CAPITOLI[i];
    const lines = capitoloSuperato(s, i) ? c.before.filter((l) => l.who === 'title') : c.before;
    backToScene(this, 'story', { lines, step: i, then: 'match', saga: 'portiere' });
  }

  // ------------------------------------------------------------ capitoli

  private buildStoria(s: PortiereState, W: number, H: number) {
    if (this.selected < 0) {
      const next = CAPITOLI.findIndex((_, i) => capitoloAperto(s, i) && !capitoloSuperato(s, i));
      this.selected = next >= 0 ? next : (this.celebrate ?? CAPITOLI.length - 1);
    }
    const lw = Math.min(290, Math.round(W * 0.46));
    const g = this.add.graphics();
    panel(g, 10, 10, lw, 300, 0x14202a, PORTIERE_KITS[s.kit]?.colors.gk ?? 0xffd23f, 0.96);
    txt(this, 22, 24, 'VITA DA PORTIERE', 8, '#ffd23f').setOrigin(0, 0.5);
    pixGuanto(g, lw - 34, 24, true);
    txt(this, lw - 4, 24, `${guantiPresi(s)}/24`, 6, '#ffd23f').setOrigin(1, 0.5);

    CAPITOLI.forEach((c, i) => {
      const y = 54 + i * 32;
      const open = capitoloAperto(s, i);
      const won = capitoloSuperato(s, i);
      const sel = i === this.selected;
      g.fillStyle(sel ? 0x2f4a6a : 0x1b1d2e, open ? 0.95 : 0.5).fillRect(18, y - 14, lw - 16, 28);
      if (sel) g.lineStyle(1, 0xffd23f, 1).strokeRect(18.5, y - 13.5, lw - 17, 27);
      g.fillStyle(won ? 0x5be37d : open ? 0xffd23f : 0x3a3d55, 1).fillRect(18, y - 14, 3, 28);
      txt(this, 36, y, String(i + 1), 8, open ? '#ffffff' : '#5a5f80');
      const title = open ? c.title : '???';
      txt(this, 50, open ? y - 5 : y, title, 6, won ? '#5be37d' : open ? '#ffffff' : '#5a5f80').setOrigin(0, 0.5);
      if (open) {
        txt(this, 50, y + 6, `vs ${avversari(i).name}`, 6, '#8a8fb0').setOrigin(0, 0.5);
        s.guanti[i].forEach((on, k) => pixGuanto(g, lw - 38 + k * 14, y + 1, on));
        const z = this.add.zone(18 + (lw - 16) / 2, y, lw - 16, 30).setInteractive({ useHandCursor: true });
        z.on('pointerup', () => {
          if (this.selected === i) return;
          this.selected = i;
          sfx.select();
          this.build();
        });
      }
    });

    this.buildDettaglio(s, lw + 20, W);

    button(this, 64, H - 24, 96, 26, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const liberi = guantiLiberi(s);
    const doti = button(this, 196, H - 24, 150, 26, 'SPECIALITÀ', () => {
      this.pagina = 'doti';
      sfx.select();
      this.build();
    }, { color: 0x8a3fd0, size: 7, badge: liberi > 0 ? `${liberi} GUANTI` : undefined });
    if (DOTI.some((d) => (costoDote(s.doti[d.id]) ?? 99) <= liberi)) this.tweens.add({ targets: doti.c, scale: 1.06, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    if (this.celebrate !== undefined && capitoloSuperato(s, this.celebrate)) {
      const last = this.celebrate === CAPITOLI.length - 1;
      const banner = shadowTxt(this, W / 2, H / 2 - 20, last ? 'NUMERO UNO!' : 'CAPITOLO SUPERATO!', 16, '#ffd23f', '#a0381e', 3);
      banner.c.setScale(0.3).setAlpha(0).setDepth(20);
      this.tweens.add({ targets: banner.c, scale: 1, alpha: 1, delay: 250, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: banner.c, alpha: 0, delay: 1900, duration: 450 });
      this.celebrate = undefined;
    }
  }

  private buildDettaglio(s: PortiereState, rx: number, W: number) {
    const g = this.add.graphics();
    const rw = W - rx - 10;
    const cx = rx + rw / 2;
    const i = this.selected;
    const c = CAPITOLI[i];
    const won = capitoloSuperato(s, i);
    panel(g, rx, 10, rw, 300, 0x1b1d2e, won ? COLORS.good : COLORS.accent, 0.95);
    txt(this, cx, 23, `CAPITOLO ${i + 1} DI ${CAPITOLI.length}`, 6, '#8a8fb0');
    shadowTxt(this, cx, 40, c.title, c.title.length > 20 ? 7 : c.title.length > 14 ? 9 : 12, won ? '#5be37d' : '#ffffff');
    const cond = [c.place, c.weather ? WEATHER_INFO[c.weather].name : '', c.night ? 'notte' : ''].filter(Boolean).join(' · ');
    txt(this, cx, 57, cond, 6, '#3fd0ff');
    txt(this, cx, 69, PITCHES[c.pitch].name, 6, '#5a7f9a');

    // il portiere contro il loro attaccante
    const mine = portiereTeam(s);
    const opp = avversari(i);
    const ace = opp.players[opp.players.length - 1];
    makePlayerSheet(this, 'pt_me', mine, mine.players[0]);
    makePlayerSheet(this, `pt_opp_${i}`, opp, ace);
    g.fillStyle(0x1f4a2a, 1).fillRect(rx + 10, 82, rw - 20, 58);
    g.fillStyle(0xffffff, 0.35).fillRect(cx, 82, 1, 58);
    this.add.image(rx + rw * 0.24, 130, 'pt_me', frameIndex('side', 'ready')).setScale(2).setOrigin(0.5, 1);
    this.add.image(rx + rw * 0.76, 130, `pt_opp_${i}`, frameIndex('side', 'idle')).setScale(2).setOrigin(0.5, 1).setFlipX(true);
    txt(this, rx + rw * 0.24, 135, s.hero.name.toUpperCase(), 6, '#ffd23f', { stroke: '#1a1222', strokeThickness: 3 });
    txt(this, rx + rw * 0.76, 135, ace.name.toUpperCase(), 6, c.rocco ? '#ff7a7a' : '#ffffff', { stroke: '#1a1222', strokeThickness: 3 });
    txt(this, cx, 106, 'VS', 8, '#ffffff', { stroke: '#1a1222', strokeThickness: 3 });

    txt(this, rx + 14, 156, 'OBIETTIVI', 6, '#ff7ab8').setOrigin(0, 0.5);
    c.goals.forEach((gl, k) => {
      const y = 172 + k * 17;
      pixGuanto(g, rx + 20, y, s.guanti[i][k]);
      txt(this, rx + 32, y, PORTIERE_GOAL_TEXT[gl], 6, s.guanti[i][k] ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      if (k === 0) txt(this, rx + rw - 12, y, 'PER ANDARE AVANTI', 5, '#5be37d').setOrigin(1, 0.5);
    });
    const dur = durationFor(c.duration, load().settings.undici);
    txt(this, cx, 226, c.rigori ? 'Pareggio: si va ai rigori, e pari tu.' : `Partita di ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`, 6, '#8a8fb0');

    const play = button(this, cx, 256, Math.min(190, rw - 24), 30, won ? 'RIGIOCA' : 'IN CAMPO!', () => {
      sfx.select();
      this.gioca(i);
    }, { color: won ? 0x2f6fd0 : COLORS.good, size: 9, textColor: won ? undefined : '#1a1222' });
    if (!won) this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    txt(this, cx, 290, `Imbattuto da ${s.imbattuto}'  ·  Record ${s.record}'`, 6, s.imbattuto > 0 && s.imbattuto >= s.record ? '#5be37d' : '#d8dcf0');
  }

  // ------------------------------------------------------------ specialità e carriera

  private buildDoti(s: PortiereState, W: number, H: number) {
    shadowTxt(this, W / 2, 20, 'SPECIALITÀ', 14, '#ffd23f');
    const g = this.add.graphics();
    const lw = Math.round(W * 0.58);
    const liberi = guantiLiberi(s);
    panel(g, 10, 38, lw, 268, 0x1b1d2e, 0x8a3fd0, 0.95);
    pixGuanto(g, 28, 54, liberi > 0);
    txt(this, 40, 54, liberi === 1 ? '1 guanto da spendere' : `${liberi} guanti da spendere`, 6, liberi > 0 ? '#ffd23f' : '#8a8fb0').setOrigin(0, 0.5);
    DOTI.forEach((d, i) => {
      const y = 86 + i * 56;
      const lv = s.doti[d.id];
      g.fillStyle(0x0d0a1a, 0.6).fillRect(18, y - 20, lw - 16, 50);
      txt(this, 28, y - 9, d.name, 8, '#ffffff').setOrigin(0, 0.5);
      txt(this, 28, y + 5, d.desc, 6, '#8a8fb0').setOrigin(0, 0.5);
      for (let k = 0; k < DOTE_MAX; k++) g.fillStyle(k < lv ? 0x5be37d : 0x34384a, 1).fillRect(28 + k * 26, y + 16, 22, 6);
      const c = costoDote(lv);
      const b = button(this, lw - 40, y + 4, 84, 26, c === null ? 'MASSIMO' : `+1 (${c})`, () => {
        if (!miglioraDote(s, d.id)) return;
        save((sv) => (sv.portiere = s));
        sfx.powerup();
        this.build();
      }, { size: 7, color: 0x2f9a50 });
      if (c === null || c > liberi) b.setEnabled(false);
    });

    const rx = lw + 20;
    const rw = W - rx - 10;
    panel(g, rx, 38, rw, 268, 0x14202a, 0x3fd0ff, 0.95);
    txt(this, rx + rw / 2, 54, 'CARRIERA', 8, '#3fd0ff');
    const t = s.tot;
    const righe: [string, string][] = [
      ['Partite', String(t.partite)],
      ['Parate', String(t.parate)],
      ['In tuffo', String(t.tuffi)],
      ['Uscite', String(t.uscite)],
      ['Lanci riusciti', `${t.lanciOk}/${t.lanci}`],
      ['Rigori parati', String(t.rigori)],
      ['Porta inviolata', String(t.inviolate)],
      ['Gol presi', String(t.subiti)],
      ['Voto migliore', s.votoMax ? String(s.votoMax) : '-'],
      ['Record imbattuto', `${s.record}'`],
    ];
    righe.forEach(([a, b], i) => {
      txt(this, rx + 10, 76 + i * 17, a, 6, '#8a8fb0').setOrigin(0, 0.5);
      txt(this, rx + rw - 10, 76 + i * 17, b, 6, '#ffffff').setOrigin(1, 0.5);
    });
    txt(this, rx + rw / 2, 252, 'CPU', 6, '#8a8fb0');
    const di = Math.max(0, DIFFS.indexOf(s.difficulty));
    const cambia = (d: -1 | 1) => {
      s.difficulty = DIFFS[(di + d + 3) % 3];
      save((sv) => (sv.portiere = s));
      sfx.select();
      this.build();
    };
    arrow(this, rx + rw / 2 - 52, 270, -1, () => cambia(-1));
    txt(this, rx + rw / 2, 270, s.difficulty.toUpperCase(), 7, '#ffffff');
    arrow(this, rx + rw / 2 + 52, 270, 1, () => cambia(1));

    button(this, 64, H - 24, 96, 26, 'INDIETRO', () => {
      this.pagina = 'storia';
      this.confirmReset = false;
      this.build();
    }, { color: 0x3a3d55 });
    button(this, W - 100, H - 24, 170, 22, this.confirmReset ? 'SICURO? TOCCA ANCORA' : 'RICOMINCIA DA ZERO', () => {
      if (!this.confirmReset) {
        this.confirmReset = true;
        this.build();
        return;
      }
      save((sv) => delete sv.portiere);
      this.confirmReset = false;
      this.pagina = 'storia';
      this.selected = -1;
      this.build();
    }, { color: this.confirmReset ? 0xc03030 : 0x5a3040, size: 6 });
  }
}
