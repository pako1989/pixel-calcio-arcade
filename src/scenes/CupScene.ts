import Phaser from 'phaser';
import { TEAMS, expandTeam } from '../data/teams';
import { NATIONS, nationSeed } from '../data/nations';
import { PITCHES, bigPitch } from '../data/pitches';
import { WEATHER_INFO } from '../data/weather';
import { arrow, button, COLORS, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { load, save } from '../save/storage';
import { frameIndex, makePlayerSheet } from '../gfx/sprites';
import { FORMATIONS_11, FORMATIONS_5, type Difficulty, type FormationId } from '../sim/types';
import type { MatchLaunch } from '../modes/modes';
import {
  COMP_NAME,
  GROUP_LETTERS,
  PLACE_LABEL,
  cupPrize,
  cupTeam,
  fixtureConditions,
  groupTable,
  koRoundName,
  koRounds,
  koTeams,
  lastDayHint,
  newCup,
  phaseLabel,
  standings,
  teamName,
  teamShort,
  topScorers,
  userFixture,
  userGroup,
  winnerOf,
  type CupComp,
  type CupMatch,
  type CupState,
  type StandRow,
} from '../modes/cups';
import { backToMenu, fixKits, startMatch } from './demo';
import { sfx } from '../audio/sfx';

const DIFFS: Difficulty[] = ['facile', 'normale', 'difficile'];
type Tab = 'girone' | 'tabellone' | 'marcatori' | 'giornale';

/** Colori della modalità: blu notte per la Coppa dei Campioni, oro e verde per il Mondiale. */
const THEME: Record<CupComp, { title: string; accent: number; bg: number }> = {
  coppa: { title: '#7fd0ff', accent: 0x2f6fd0, bg: 0x0a0d24 },
  mondiale: { title: '#ffd23f', accent: 0x1f9e4a, bg: 0x08180f },
};

/**
 * Coppa dei Campioni e Mondiale: scelta della squadra (club o nazionale),
 * gironi, tabellone, marcatori e giornale. La stessa scena serve entrambe.
 */
export class CupScene extends Phaser.Scene {
  private comp: CupComp;
  private pick = 0;
  private diff: Difficulty = 'normale';
  private size = 16;
  private big = false;
  private formation: FormationId = '1-2-1';
  private qualifiers = true;
  private tab: Tab = 'girone';
  private groupView = -1;
  private confirmQuit = false;
  private showAlbo = false;

  constructor(comp: CupComp) {
    super(comp);
    this.comp = comp;
  }

  private ids(): string[] {
    return this.comp === 'mondiale' ? NATIONS.map((n) => n.id) : TEAMS.map((t) => t.id);
  }

  create() {
    const s = load().settings;
    const ids = this.ids();
    const saved = load().cupPrefs?.[this.comp];
    this.pick = Math.max(0, ids.indexOf(saved?.team ?? (this.comp === 'mondiale' ? 'ita' : s.homeTeam)));
    this.diff = (DIFFS.includes(s.difficulty as Difficulty) ? s.difficulty : 'normale') as Difficulty;
    this.big = saved?.big ?? (this.comp === 'mondiale' ? true : !!s.bigFormat);
    this.size = saved?.size ?? (this.comp === 'mondiale' ? 32 : 16);
    this.qualifiers = saved?.qualifiers ?? true;
    this.formation = this.big
      ? FORMATIONS_11.includes(s.formation11 as FormationId) ? (s.formation11 as FormationId) : '4-4-2'
      : FORMATIONS_5.includes(s.formation as FormationId) ? (s.formation as FormationId) : '1-2-1';
    this.confirmQuit = false;
    this.showAlbo = false;
    const st = load().cups?.[this.comp];
    this.tab = st?.phase === 'ko' || st?.phase === 'fine' ? 'tabellone' : 'girone';
    this.groupView = -1;
    this.cameras.main.fadeIn(200, 10, 8, 20);
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build() {
    this.children.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, THEME[this.comp].bg, 0.86).setOrigin(0).setInteractive();
    const st = load().cups?.[this.comp];
    if (this.showAlbo) this.buildAlbo(W, H);
    else if (!st) this.buildNew(W, H);
    else this.buildCup(st, W, H);
  }

  // ------------------------------------------------------------ nuova competizione

  private buildNew(W: number, H: number) {
    const mondo = this.comp === 'mondiale';
    shadowTxt(this, W / 2, 20, COMP_NAME[this.comp], 16, THEME[this.comp].title);
    txt(this, W / 2, 42, mondo ? 'Scegli la tua nazionale: qualificazioni, gironi e notti magiche.' : 'Gironi da 4, poi eliminazione diretta tra i grandi club.', 6, '#d8dcf0');
    const wins = load().cupWins?.[this.comp] ?? 0;
    if (wins > 0) {
      this.drawCup(W - 40, 30, 1, mondo);
      txt(this, W - 40, 58, `x${wins}`, 8, '#ffd23f');
    }

    const ids = this.ids();
    const t = cupTeam(ids[this.pick]);
    const cx = W / 2;
    const cy = 106;
    const g = this.add.graphics();
    panel(g, cx - 120, cy - 48, 240, 100, 0x1b1d2e, 0x2e3250, 0.92);
    txt(this, cx, cy - 38, mondo ? `LA TUA NAZIONALE · ${nationSeed(t.id).confed}` : 'IL TUO CLUB', 6, '#ffd23f');
    for (let i = 0; i < 3; i++) {
      const key = `cupprev_${i}`;
      makePlayerSheet(this, key, t, t.players[i + 2]);
      this.add.image(cx - 28 + i * 28, cy - 6, key, frameIndex('down', i === 1 ? 'celebrate' : 'idle')).setScale(2);
    }
    txt(this, cx, cy + 24, t.name.toUpperCase(), 8);
    this.stars(g, cx, cy + 40, t.stars);
    arrow(this, cx - 100, cy - 6, -1, () => this.cycle(-1));
    arrow(this, cx + 100, cy - 6, 1, () => this.cycle(1));

    const optRow = (y: number, label: string, items: string[], sel: number, onPick: (i: number) => void) => {
      txt(this, cx - 150, y, label, 6, '#8a8fb0').setOrigin(1, 0.5);
      const bw = Math.min(136, 300 / items.length - 6);
      const bs: Button[] = [];
      items.forEach((it, i) => {
        const b = button(this, cx - 140 + bw / 2 + i * (bw + 6), y, bw, 17, it, () => {
          onPick(i);
          bs.forEach((x, j) => x.setSelected(j === i));
        }, { size: 6 });
        b.setSelected(i === sel);
        bs.push(b);
      });
    };
    const sizes = mondo ? [32, 16] : [16, 8];
    let y = 176;
    optRow(y, 'CPU', DIFFS.map((d) => d.toUpperCase()), DIFFS.indexOf(this.diff), (i) => (this.diff = DIFFS[i]));
    y += 22;
    optRow(y, 'FORMATO', mondo ? ['32 NAZIONI · 8 GIRONI', '16 NAZIONI · 4 GIRONI'] : ['16 CLUB · 4 GIRONI', '8 CLUB · 2 GIRONI'], Math.max(0, sizes.indexOf(this.size)), (i) => (this.size = sizes[i]));
    y += 22;
    optRow(y, 'PARTITA', ['5 CONTRO 5', '11 CONTRO 11'], this.big ? 1 : 0, (i) => {
      const was = this.big;
      this.big = i === 1;
      if (was !== this.big) {
        this.formation = this.big ? '4-4-2' : '1-2-1';
        this.build();
      }
    });
    y += 22;
    const forms = this.big ? FORMATIONS_11 : FORMATIONS_5;
    optRow(y, 'MODULO', forms, Math.max(0, forms.indexOf(this.formation)), (i) => (this.formation = forms[i]));
    if (mondo) {
      y += 22;
      optRow(y, 'QUALIFICAZ.', ['SI · GIRONE DI ZONA', 'NO · SUBITO MONDIALE'], this.qualifiers ? 0 : 1, (i) => (this.qualifiers = i === 0));
    }
    txt(
      this,
      cx,
      y + 24,
      mondo ? 'Paese ospitante, finale per il 3° posto, Scarpa d\'oro e Gazzetta del Mondiale.' : 'Pari nei gironi vale 1 punto; dagli scontri diretti in poi supplementari e rigori.',
      6,
      '#8a8fb0',
    );

    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    button(this, W / 2 - 20, H - 28, 120, 26, 'ALBO D\'ORO', () => {
      this.showAlbo = true;
      this.build();
    }, { color: 0x8a6a1a, size: 6 });
    const go = button(this, W - 100, H - 30, 170, 34, mondo ? 'INIZIA MONDIALE' : 'INIZIA COPPA', () => this.start(), { color: COLORS.good, size: 8, textColor: '#1a1222' });
    this.tweens.add({ targets: go.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private start() {
    const teamId = this.ids()[this.pick];
    const st = newCup({
      comp: this.comp,
      teamId,
      difficulty: this.diff,
      size: this.size,
      formation: this.formation,
      big: this.big,
      qualifiers: this.comp === 'mondiale' && this.qualifiers,
    });
    save((s) => {
      s.cups = { ...(s.cups ?? {}), [this.comp]: st };
      s.cupPrefs = { ...(s.cupPrefs ?? {}), [this.comp]: { team: teamId, size: this.size, big: this.big, qualifiers: this.qualifiers } };
      s.settings.difficulty = this.diff;
      if (this.comp === 'coppa') s.settings.homeTeam = teamId;
      if (this.big) s.settings.formation11 = this.formation;
      else s.settings.formation = this.formation;
    });
    this.tab = 'girone';
    this.groupView = -1;
    sfx.select();
    this.build();
  }

  private cycle(d: number) {
    const n = this.ids().length;
    this.pick = (this.pick + d + n) % n;
    sfx.select();
    this.build();
  }

  private stars(g: Phaser.GameObjects.Graphics, cx: number, sy: number, n: number) {
    for (let i = 0; i < 5; i++) {
      const sx = cx - 28 + i * 14;
      g.fillStyle(i < n ? 0xffd23f : 0x3a3d55);
      g.fillRect(sx - 1, sy - 4, 3, 9);
      g.fillRect(sx - 4, sy - 1, 9, 3);
      g.fillRect(sx - 2, sy - 2, 5, 5);
    }
  }

  /** Coppa con le grandi orecchie (club) o globo d'oro (Mondiale), in pixel art. */
  private drawCup(x: number, y: number, s: number, globe = this.comp === 'mondiale') {
    const g = this.add.graphics();
    g.setPosition(x, y).setScale(s);
    const gold = 0xffd23f;
    const dark = 0xc08a1a;
    if (globe) {
      g.fillStyle(0x1a1222).fillRect(-9, -17, 18, 16).fillRect(-5, -2, 10, 8).fillRect(-8, 5, 16, 8);
      g.fillStyle(gold).fillRect(-8, -16, 16, 14).fillRect(-4, -2, 8, 8).fillRect(-7, 6, 14, 6);
      g.fillStyle(dark).fillRect(-8, -9, 16, 2).fillRect(-1, -16, 2, 14).fillRect(2, -2, 2, 8);
      g.fillStyle(0x1f9e4a).fillRect(-7, 9, 14, 2);
      g.fillStyle(0xffffff, 0.8).fillRect(-5, -14, 2, 4);
      return g;
    }
    g.fillStyle(0x1a1222).fillRect(-9, -15, 18, 4).fillRect(-7, -12, 14, 12).fillRect(-4, 0, 8, 6).fillRect(-8, 6, 16, 6);
    g.fillStyle(0x1a1222).fillRect(-17, -14, 9, 12).fillRect(8, -14, 9, 12);
    g.fillStyle(gold).fillRect(-8, -14, 16, 2).fillRect(-6, -12, 12, 11).fillRect(-3, -1, 6, 6).fillRect(-7, 7, 14, 4);
    // grandi orecchie
    g.fillStyle(gold).fillRect(-16, -13, 8, 2).fillRect(-16, -11, 2, 7).fillRect(-16, -5, 8, 2);
    g.fillStyle(gold).fillRect(8, -13, 8, 2).fillRect(14, -11, 2, 7).fillRect(8, -5, 8, 2);
    g.fillStyle(dark).fillRect(2, -12, 4, 11).fillRect(-7, 9, 14, 2);
    g.fillStyle(0xffffff, 0.8).fillRect(-5, -11, 2, 6);
    return g;
  }

  // ------------------------------------------------------------ albo d'oro

  private buildAlbo(W: number, H: number) {
    shadowTxt(this, W / 2, 20, 'ALBO D\'ORO', 16, '#ffd23f');
    txt(this, W / 2, 42, COMP_NAME[this.comp], 6, THEME[this.comp].title);
    const list = (load().cupHonours ?? []).filter((h) => h.comp === this.comp);
    const g = this.add.graphics();
    const pw = Math.min(W - 24, 560);
    panel(g, W / 2 - pw / 2, 56, pw, 240, 0x1b1d2e, 0x2e3250, 0.95);
    const wins = load().cupWins?.[this.comp] ?? 0;
    this.drawCup(W / 2 - pw / 2 + 26, 84, 1);
    txt(this, W / 2 - pw / 2 + 50, 80, `TROFEI VINTI: ${wins}`, 8, '#ffd23f').setOrigin(0, 0.5);
    txt(this, W / 2 - pw / 2 + 50, 94, `Edizioni giocate: ${list.length}`, 6, '#8a8fb0').setOrigin(0, 0.5);
    if (!list.length) {
      txt(this, W / 2, 170, 'Ancora nessuna edizione conclusa.\nGioca fino in fondo per scrivere la storia!', 6, '#d8dcf0', { align: 'center' });
    }
    const x0 = W / 2 - pw / 2 + 12;
    txt(this, x0, 116, 'DATA        CAMPIONE            TU                SCARPA D\'ORO', 6, '#8a8fb0').setOrigin(0, 0.5);
    list.slice(0, 11).forEach((h, i) => {
      const y = 132 + i * 15;
      const mine = h.champion === h.team;
      if (i % 2) g.fillStyle(0x24273d).fillRect(x0 - 4, y - 7, pw - 16, 14);
      txt(this, x0, y, h.date.slice(2).split('-').reverse().join('/'), 6, '#8a8fb0').setOrigin(0, 0.5);
      txt(this, x0 + 72, y, teamName(h.champion).toUpperCase().slice(0, 18), 6, mine ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      txt(this, x0 + 192, y, `${teamShort(h.team)} ${PLACE_LABEL[h.place]}`, 6, mine ? '#5be37d' : '#d8dcf0').setOrigin(0, 0.5);
      if (h.boot) txt(this, x0 + 300, y, h.boot.toUpperCase().slice(0, 22), 6, '#3fd0ff').setOrigin(0, 0.5);
    });
    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => {
      this.showAlbo = false;
      this.build();
    }, { color: 0x3a3d55 });
  }

  // ------------------------------------------------------------ competizione in corso

  private buildCup(st: CupState, W: number, H: number) {
    const over = st.phase === 'fine';
    const champ = over && st.champion === st.teamId;
    shadowTxt(this, W / 2, 16, champ ? 'CAMPIONI!' : COMP_NAME[this.comp], champ ? 16 : 12, champ ? '#ffd23f' : THEME[this.comp].title);
    const where = st.host && st.phase !== 'qual' ? ` · SI GIOCA IN ${teamName(st.host).toUpperCase()}` : '';
    txt(this, W / 2, 34, over ? `HAI CHIUSO: ${PLACE_LABEL[cupPrize(st).place]}${where}` : `${teamName(st.teamId).toUpperCase()} · ${phaseLabel(st)}${where}`, 6, over ? '#ffd23f' : '#d8dcf0');

    const tabs: [Tab, string][] = [
      ['girone', st.phase === 'qual' ? 'QUALIFICAZ.' : 'GIRONI'],
      ['tabellone', 'TABELLONE'],
      ['marcatori', 'MARCATORI'],
      ['giornale', 'GIORNALE'],
    ];
    const tw = Math.min(100, (W - 40) / 4 - 6);
    tabs.forEach(([id, label], i) => {
      const b = button(this, W / 2 - ((tw + 6) * 3) / 2 + i * (tw + 6), 52, tw, 16, label, () => {
        this.tab = id;
        this.build();
      }, { size: 6, color: THEME[this.comp].accent });
      b.setSelected(this.tab === id);
    });

    if (this.tab === 'girone') this.drawGroups(st, W);
    else if (this.tab === 'tabellone') this.drawBracket(st, W);
    else if (this.tab === 'marcatori') this.drawScorers(st, W);
    else this.drawNews(st, W);

    this.drawBottom(st, W, H);
  }

  private kit(g: Phaser.GameObjects.Graphics, id: string, x: number, y: number) {
    const t = cupTeam(id);
    g.fillStyle(0x1a1222).fillRect(x - 1, y - 6, 8, 12);
    g.fillStyle(t.colors.shirt).fillRect(x, y - 5, 4, 10);
    g.fillStyle(t.colors.shirt2).fillRect(x + 4, y - 5, 2, 10);
  }

  // ---------- gironi ----------

  private drawGroups(st: CupState, W: number) {
    const qual = st.phase === 'qual' || (!!st.qual && !st.groups.length);
    const nG = st.groups.length;
    // -1 = il girone del giocatore
    const gView = this.groupView < 0 ? Math.max(0, userGroup(st)) : Math.min(this.groupView, nG - 1);
    let teams: string[];
    let days: CupMatch[][];
    let title: string;
    if (qual) {
      teams = st.qual!.teams;
      days = st.qual!.results;
      title = 'GIRONE DI QUALIFICAZIONE';
    } else {
      const gi = gView;
      teams = st.groups[gi];
      days = st.groupResults.map((d) => d.filter((m) => teams.includes(m.a)));
      title = `GIRONE ${GROUP_LETTERS[gi]}`;
    }
    const rows: StandRow[] = qual ? standings(teams, days) : groupTable(st, gView);
    const g = this.add.graphics();
    const pw = Math.min(W - 24, 640);
    const x0 = W / 2 - pw / 2;
    const lw = Math.min(300, pw * 0.56);
    panel(g, x0, 68, pw, 166, 0x1b1d2e, 0x2e3250, 0.95);
    txt(this, x0 + lw / 2, 80, title, 8, '#ffd23f');
    if (!qual && nG > 1) {
      arrow(this, x0 + 18, 80, -1, () => {
        this.groupView = (gView - 1 + nG) % nG;
        this.build();
      });
      arrow(this, x0 + lw - 18, 80, 1, () => {
        this.groupView = (gView + 1) % nG;
        this.build();
      });
    }
    // tabella
    const cols = [
      ['G', 'g'],
      ['V', 'v'],
      ['N', 'n'],
      ['P', 'p'],
      ['DR', 'dr'],
      ['PT', 'pt'],
    ] as const;
    const cx0 = x0 + lw - 140;
    const hy = 100;
    txt(this, x0 + 12, hy, '#  SQUADRA', 6, '#8a8fb0').setOrigin(0, 0.5);
    cols.forEach(([h], i) => txt(this, cx0 + i * 24, hy, h, 6, '#8a8fb0'));
    rows.forEach((r, i) => {
      const y = hy + 18 + i * 18;
      const mine = r.id === st.teamId;
      const through = i < 2;
      g.fillStyle(mine ? 0x3a3060 : i % 2 ? 0x24273d : 0x202336).fillRect(x0 + 6, y - 8, lw - 12, 16);
      g.fillStyle(through ? COLORS.good : 0x5a5f80).fillRect(x0 + 6, y - 8, 3, 16);
      txt(this, x0 + 16, y, String(i + 1), 6, through ? '#5be37d' : '#8a8fb0').setOrigin(0, 0.5);
      this.kit(g, r.id, x0 + 28, y);
      const nm = teamName(r.id).toUpperCase();
      const nt = txt(this, x0 + 40, y, nm.length > 13 ? teamShort(r.id) : nm, 6, mine ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      // paese ospitante
      if (r.id === st.host) txt(this, nt.x + nt.width + 6, y, 'OSP', 6, '#1a1222', { backgroundColor: '#3fd0ff', padding: { x: 1, y: 1 } }).setOrigin(0, 0.5);
      const vals = [r.g, r.v, r.n, r.p, r.gf - r.gs, r.pt];
      vals.forEach((v, j) => txt(this, cx0 + j * 24, y, j === 4 && v > 0 ? `+${v}` : String(v), 6, j === 5 ? '#ffffff' : '#d8dcf0'));
    });
    txt(this, x0 + lw / 2, 200, qual ? 'Le prime due vanno al Mondiale' : 'Le prime due agli scontri diretti', 6, '#8a8fb0');
    if (!qual && nG > 1) txt(this, x0 + lw / 2, 214, `${GROUP_LETTERS.slice(0, nG).split('').join(' ')}  ·  il tuo: ${GROUP_LETTERS[userGroup(st)] ?? '-'}`, 6, '#5a5f80');

    // partite del girone
    const rx = x0 + lw + 10;
    txt(this, rx, 80, 'PARTITE', 6, '#3fd0ff').setOrigin(0, 0.5);
    const sched: [number, number][][] = [
      [[0, 1], [2, 3]],
      [[0, 2], [1, 3]],
      [[3, 0], [1, 2]],
    ];
    let y = 98;
    sched.forEach((pairs, d) => {
      txt(this, rx, y, `${d + 1}ª GIORNATA`, 6, '#8a8fb0').setOrigin(0, 0.5);
      y += 13;
      pairs.forEach(([i, j]) => {
        const a = teams[i];
        const b = teams[j];
        const m = days[d]?.find((x) => x.a === a && x.b === b);
        const mine = a === st.teamId || b === st.teamId;
        const s = m ? `${m.ga}-${m.gb}` : 'vs';
        txt(this, rx + 6, y, `${teamShort(a)} ${s} ${teamShort(b)}`, 6, mine ? '#ffd23f' : m ? '#ffffff' : '#5a5f80').setOrigin(0, 0.5);
        y += 12;
      });
      y += 4;
    });
  }

  // ---------- tabellone ----------

  private drawBracket(st: CupState, W: number) {
    const R = koRounds(st);
    const n = st.size / 2;
    const cols = 2 * (R - 1) + 1;
    const margin = 10;
    const colW = (W - margin * 2) / cols;
    const bw = Math.min(84, colW - 6);
    const top = 72;
    const span = 164;
    const g = this.add.graphics();
    const mine = st.teamId;
    const ready = st.ko.bracket.length > 0;
    // segnaposto prima del sorteggio: 1A, 2B...
    const nG = st.groups.length || n / 2;
    const ph: string[] = [];
    {
      const topH: string[] = [];
      const bot: string[] = [];
      for (let i = 0; i < nG; i += 2) {
        topH.push(`1${GROUP_LETTERS[i]}`, `2${GROUP_LETTERS[i + 1]}`);
        bot.push(`1${GROUP_LETTERS[i + 1]}`, `2${GROUP_LETTERS[i]}`);
      }
      ph.push(...topH, ...bot);
    }
    const colX = (c: number) => margin + colW * (c + 0.5);
    const box = (x: number, y: number, id: string | undefined, label: string | undefined, goals: string | undefined, won: boolean, lost: boolean) => {
      const isMe = id === mine;
      g.fillStyle(0x1a1222).fillRect(x - bw / 2 - 1, y - 8, bw + 2, 16);
      g.fillStyle(isMe ? 0x3a3060 : 0x1b1d2e).fillRect(x - bw / 2, y - 7, bw, 14);
      if (id) {
        this.kit(g, id, x - bw / 2 + 3, y);
        txt(this, x - bw / 2 + 13, y + 1, teamShort(id), 6, lost ? '#5a5f80' : isMe ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
        if (goals !== undefined) txt(this, x + bw / 2 - 3, y + 1, goals, 6, won ? '#5be37d' : '#8a8fb0').setOrigin(1, 0.5);
      } else txt(this, x, y + 1, label ?? '?', 6, '#5a5f80');
      if (isMe) g.lineStyle(1, COLORS.accent).strokeRect(x - bw / 2 - 1, y - 8, bw + 2, 16);
    };
    const score = (m: CupMatch, a: boolean) => `${a ? m.ga : m.gb}${m.pens ? `(${a ? m.pens[0] : m.pens[1]})` : ''}`;
    for (let r = 0; r < R - 1; r++) {
      const teams = ready ? koTeams(st, r) : [];
      const per = n / 2 ** r / 2;
      for (let side = 0; side < 2; side++) {
        const c = side === 0 ? r : cols - 1 - r;
        const x = colX(c);
        txt(this, x, top - 6, koRoundName(st, r).split(' ')[0], 6, '#8a8fb0');
        for (let i = 0; i < per; i++) {
          const idx = side * per + i;
          const y = top + 8 + (span / per) * (i + 0.5);
          const id = teams[idx];
          const m = st.ko.results[r]?.[Math.floor(idx / 2)];
          box(x, y, id, r === 0 ? ph[idx] : undefined, m ? score(m, idx % 2 === 0) : undefined, !!m && winnerOf(m) === id, !!m && winnerOf(m) !== id);
          // linea verso il turno dopo
          const nx = colX(side === 0 ? c + 1 : c - 1);
          const ny = r === R - 2 ? top + 8 + span / 2 + (side === 0 ? -10 : 10) : top + 8 + (span / (per / 2)) * (Math.floor(i / 2) + 0.5);
          const x1 = side === 0 ? x + bw / 2 : x - bw / 2;
          const x2 = side === 0 ? nx - bw / 2 : nx + bw / 2;
          const hot = !!m && winnerOf(m) === id && id === mine;
          g.lineStyle(1, hot ? COLORS.accent : 0x3a3d55);
          const mx = (x1 + x2) / 2;
          g.lineBetween(x1, y, mx, y);
          g.lineBetween(mx, y, mx, ny);
          g.lineBetween(mx, ny, x2, ny);
        }
      }
    }
    // finale
    const fx = colX(R - 1);
    const fy = top + 8 + span / 2;
    const fin = ready ? koTeams(st, R - 1) : [];
    const fm = st.ko.results[R - 1]?.[0];
    txt(this, fx, top - 6, 'FINALE', 6, '#ffd23f');
    for (let i = 0; i < 2; i++) {
      const id = fin[i];
      box(fx, fy + (i === 0 ? -10 : 10), id, undefined, fm ? score(fm, i === 0) : undefined, !!fm && winnerOf(fm) === id, !!fm && winnerOf(fm) !== id);
    }
    const cup = this.drawCup(fx, fy - 42, st.champion ? 1.5 : 1.1);
    if (st.champion) {
      this.tweens.add({ targets: cup, y: cup.y - 4, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      txt(this, fx, fy + 30, teamName(st.champion).toUpperCase(), 6, '#ffd23f');
    }
    if (st.comp === 'mondiale' && (st.ko.third || st.inThird)) {
      const t = st.ko.third;
      const semis = st.ko.results[R - 2] ?? [];
      const pair = t ? [t.a, t.b] : semis.map((m) => (winnerOf(m) === m.a ? m.b : m.a));
      txt(this, fx, fy + 48, '3° POSTO', 6, '#c08a5a');
      const third = t ? `${teamShort(t.a)} ${score(t, true)}-${score(t, false)} ${teamShort(t.b)}` : `${teamShort(pair[0])} vs ${teamShort(pair[1])}`;
      txt(this, fx, fy + 60, third, 6, pair.includes(mine) ? '#ffd23f' : '#d8dcf0');
    }
    if (!ready) txt(this, W / 2, top + span + 18, 'Il tabellone si riempie quando finiscono i gironi.', 6, '#8a8fb0');
  }

  // ---------- marcatori ----------

  private drawScorers(st: CupState, W: number) {
    const g = this.add.graphics();
    const pw = Math.min(W - 24, 420);
    const x0 = W / 2 - pw / 2;
    panel(g, x0, 68, pw, 166, 0x1b1d2e, 0x2e3250, 0.95);
    txt(this, W / 2, 80, 'CORSA ALLA SCARPA D\'ORO', 8, '#ffd23f');
    const list = topScorers(st, 8);
    if (!list.length) txt(this, W / 2, 150, 'Nessun gol ancora: tocca a te!', 6, '#8a8fb0');
    list.forEach((s, i) => {
      const y = 100 + i * 16;
      const mine = s.teamId === st.teamId;
      g.fillStyle(mine ? 0x3a3060 : i % 2 ? 0x24273d : 0x202336).fillRect(x0 + 8, y - 7, pw - 16, 14);
      txt(this, x0 + 16, y, `${i + 1}.`, 6, i === 0 ? '#ffd23f' : '#8a8fb0').setOrigin(0, 0.5);
      this.kit(g, s.teamId, x0 + 40, y);
      txt(this, x0 + 54, y, `${s.name.toUpperCase()}  (${teamShort(s.teamId)})`, 6, mine ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      txt(this, x0 + pw - 16, y, `${s.goals} GOL`, 6, '#5be37d').setOrigin(1, 0.5);
    });
  }

  // ---------- giornale ----------

  private drawNews(st: CupState, W: number) {
    const g = this.add.graphics();
    const pw = Math.min(W - 24, 560);
    const x0 = W / 2 - pw / 2;
    panel(g, x0, 68, pw, 166, 0xe8e0c8, 0xb8a888, 0.97);
    txt(this, W / 2, 80, this.comp === 'mondiale' ? 'LA GAZZETTA DEL MONDIALE' : 'IL CORRIERE DELLE COPPE', 8, '#1a1222');
    g.fillStyle(0x1a1222).fillRect(x0 + 10, 90, pw - 20, 1);
    let y = 100;
    for (const n of st.news.slice(0, 7)) {
      if (y > 222) break;
      const body = n;
      const t = txt(this, x0 + 14, y, `• ${body}`, 6, '#2a2030', { wordWrap: { width: pw - 28 } }).setOrigin(0, 0);
      y += t.height + 6;
    }
  }

  // ---------- pannello in basso ----------

  private drawBottom(st: CupState, W: number, H: number) {
    const py = 262;
    const pg = this.add.graphics();
    const pw = Math.min(W - 32, 500);
    panel(pg, W / 2 - pw / 2, py - 16, pw, 52, 0x1b1d2e, 0x2e3250, 0.95);
    button(this, 64, H - 28, 96, 28, 'MENU', () => backToMenu(this), { color: 0x3a3d55 });
    const fx = userFixture(st);
    if (fx) {
      const c = fixtureConditions(st, fx.key, fx.isFinal);
      const p = PITCHES[c.pitch];
      txt(this, W / 2, py - 5, `${teamName(st.teamId).toUpperCase()}  VS  ${teamName(fx.opp).toUpperCase()}`, 7, '#ffffff');
      const cond = [c.weather !== 'sereno' ? WEATHER_INFO[c.weather].name : '', c.night && p.id !== 'tetto' ? 'Notte' : ''].filter(Boolean).join(', ');
      txt(this, W / 2, py + 9, `${p.name}${cond ? ` (${cond})` : ''} · ${st.big ? '11v11' : '5v5'} · ${st.formation} · forza ${cupTeam(fx.opp).stars}/5`, 6, '#3fd0ff');
      const hint = lastDayHint(st) ?? (fx.knockout ? 'Dentro o fuori: pari = supplementari e rigori.' : st.news[0] ?? '');
      txt(this, W / 2, py + 23, hint, 6, lastDayHint(st) ? '#ffd23f' : '#8a8fb0', { wordWrap: { width: pw - 16 }, align: 'center' });
      const play = button(this, W - 90, H - 30, 150, 34, fx.isFinal ? 'FINALE!' : 'GIOCA!', () => this.play(st), { color: COLORS.good, size: 12, textColor: '#1a1222' });
      this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      button(this, W / 2 - 10, H - 28, 110, 22, this.confirmQuit ? 'SICURO?' : 'ABBANDONA', () => {
        if (!this.confirmQuit) {
          this.confirmQuit = true;
          this.build();
          return;
        }
        save((s) => {
          if (s.cups) delete s.cups[this.comp];
        });
        this.confirmQuit = false;
        this.build();
      }, { size: 6, color: this.confirmQuit ? 0x8a3040 : 0x3a3d55 });
    } else {
      const prize = cupPrize(st);
      const won = prize.place === 'campione';
      txt(this, W / 2, py - 4, won ? `${teamName(st.teamId).toUpperCase()} SUL TETTO ${this.comp === 'mondiale' ? 'DEL MONDO' : 'D\'EUROPA'}!` : `${PLACE_LABEL[prize.place]}. Vince ${teamName(st.champion ?? '').toUpperCase()}.`, 6, won ? '#ffd23f' : '#d8dcf0');
      txt(this, W / 2, py + 11, `Premio +${prize.coins} monete${prize.bootMine ? ' (Scarpa d\'oro!)' : ''}`, 6, '#5be37d');
      if (prize.goldenBoot) txt(this, W / 2, py + 24, `Scarpa d'oro: ${prize.goldenBoot.name} (${teamShort(prize.goldenBoot.teamId)}) ${prize.goldenBoot.goals} gol`, 6, '#3fd0ff');
      button(this, W / 2 - 10, H - 28, 110, 22, 'ALBO D\'ORO', () => {
        this.showAlbo = true;
        this.build();
      }, { size: 6, color: 0x8a6a1a });
      button(this, W - 100, H - 30, 170, 34, this.comp === 'mondiale' ? 'NUOVO MONDIALE' : 'NUOVA COPPA', () => {
        save((s) => {
          if (s.cups) delete s.cups[this.comp];
        });
        this.build();
      }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
    }
  }

  private play(st: CupState) {
    const fx = userFixture(st);
    if (!fx) return;
    const c = fixtureConditions(st, fx.key, fx.isFinal);
    let home = cupTeam(st.teamId);
    let away = cupTeam(fx.opp);
    if (st.big) {
      home = expandTeam(home);
      away = expandTeam(away);
    }
    const s = load().settings;
    const launch: MatchLaunch = {
      mode: this.comp,
      penalties: fx.knockout,
      modeData: { key: fx.key },
      hudGoal: fx.isFinal ? 'VINCI LA FINALE!' : fx.key === 'third' ? 'PRENDI IL BRONZO!' : undefined,
      config: {
        home,
        away: fixKits(home, away),
        pitch: st.big ? bigPitch(PITCHES[c.pitch]) : PITCHES[c.pitch],
        weather: c.weather,
        night: c.night,
        difficulty: st.difficulty,
        durationSec: s.duration,
        powerUps: s.powerUps,
        formation: st.formation,
        goldenGoal: false,
        extraTime: fx.knockout,
        halftime: s.halftime !== false,
        humanTeam: 0,
      },
    };
    sfx.unlock();
    startMatch(this, launch);
  }
}
