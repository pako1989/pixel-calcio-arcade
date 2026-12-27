import Phaser from 'phaser';
import { TEAMS, expandTeam } from '../data/teams';
import { PITCHES, PITCH_ORDER, BIG_PITCHES, bigPitch } from '../data/pitches';
import { arrow, button, COLORS, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { load, save } from '../save/storage';
import { makePlayerSheet, frameIndex } from '../gfx/sprites';
import { FORMATIONS_11, FORMATIONS_5, type Difficulty, type FormationId, type PitchId, type TeamDef } from '../sim/types';
import type { MatchLaunch } from '../modes/modes';
import { fixKits, backToMenu } from './demo';
import { sfx } from '../audio/sfx';
import { alwaysNight, randomConditions, weatherAllowed } from '../data/weather';
import type { PenaltyData } from './PenaltyScene';
import { load3D } from '../gfx3d/load';
import { CAM_MODES, CAM_NAMES, type CamMode } from '../gfx3d/camera3d';

const DIFFS: Difficulty[] = ['facile', 'normale', 'difficile'];
const DURS = [120, 150, 180, 300];
const FORMATIONS: FormationId[] = FORMATIONS_5;
const WEATHER_OPTS = ['sereno', 'pioggia', 'nebbia', 'neve', 'vento', 'temporale', 'caso'] as const;
const TIME_OPTS = ['giorno', 'notte', 'caso'] as const;

export class SetupScene extends Phaser.Scene {
  private home = 0;
  private away = 1;
  private pitch = 0;
  private diff: Difficulty = 'normale';
  private dur = 150;
  private pu = true;
  private formation: FormationId = '1-2-1';
  /** Partita grande: 11 contro 11 su campo ingrandito. */
  private big = false;
  private formation11: FormationId = '4-4-2';
  private weather: (typeof WEATHER_OPTS)[number] = 'sereno';
  private night: (typeof TIME_OPTS)[number] = 'giorno';
  /** Sfida ai rigori invece della partita. */
  private pens = false;
  /** Due giocatori sullo stesso telefono. */
  private duo = false;
  /** Modalità CALCIO 3D. */
  private v3 = false;
  private cam: CamMode = 'tv';
  /** 3D realistico invece di quello arcade. */
  private real = false;

  constructor() {
    super('setup');
  }

  init(d?: { mode?: string }) {
    this.pens = d?.mode === 'rigori';
    this.duo = d?.mode === 'duo';
    this.v3 = d?.mode === '3d';
    // intanto che si scelgono squadre e campo il motore 3D si scarica
    if (this.v3) void load3D();
  }

  create() {
    const s = load().settings;
    this.weather = (WEATHER_OPTS as readonly string[]).includes(s.weather) ? (s.weather as typeof this.weather) : 'sereno';
    this.night = (TIME_OPTS as readonly string[]).includes(s.night) ? (s.night as typeof this.night) : 'giorno';
    this.home = Math.max(0, TEAMS.findIndex((t) => t.id === s.homeTeam));
    this.away = Math.max(0, TEAMS.findIndex((t) => t.id === s.awayTeam));
    if (this.away === this.home) this.away = (this.home + 1) % TEAMS.length;
    this.pitch = Math.max(0, PITCH_ORDER.indexOf(s.pitch as PitchId));
    this.diff = (DIFFS.includes(s.difficulty as Difficulty) ? s.difficulty : 'normale') as Difficulty;
    this.dur = DURS.includes(s.duration) ? s.duration : 150;
    this.pu = s.powerUps;
    this.formation = FORMATIONS.includes(s.formation as FormationId) ? (s.formation as FormationId) : '1-2-1';
    this.big = !!s.bigFormat;
    this.formation11 = FORMATIONS_11.includes(s.formation11 as FormationId) ? (s.formation11 as FormationId) : '4-4-2';
    this.cam = CAM_MODES.includes(s.cam3d as CamMode) ? (s.cam3d as CamMode) : 'tv';
    this.real = !!s.real3d;
    this.cameras.main.fadeIn(200, 10, 8, 20);
    this.build();
    this.scale.on('resize', this.rebuild, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.rebuild, this));
  }

  private rebuild() {
    this.children.removeAll(true);
    this.build();
  }

  private teamCard(cx: number, cy: number, label: string, idx: number, onChange: (d: -1 | 1) => void) {
    const t = TEAMS[idx];
    const g = this.add.graphics();
    panel(g, cx - 92, cy - 52, 184, 104, 0x1b1d2e, 0x2e3250, 0.92);
    txt(this, cx, cy - 42, label, 6, label === 'TU' || label === 'G1' ? '#ffd23f' : label === 'G2' ? '#3fd0ff' : '#ff9a9a');
    // maglia di anteprima: due giocatori
    const shown: TeamDef = label === 'CPU' || label === 'G2' ? fixKits(TEAMS[this.home], t) : t;
    for (let i = 0; i < 2; i++) {
      const key = `prev_${label}_${i}`;
      makePlayerSheet(this, key, shown, shown.players[i + 3]);
      this.add.image(cx - 14 + i * 28, cy - 6, key, frameIndex('down', i === 0 ? 'idle' : 'celebrate')).setScale(2);
    }
    txt(this, cx, cy + 26, t.name.toUpperCase(), 8, '#ffffff');
    // stelle di forza
    for (let i = 0; i < 5; i++) {
      const sx = cx - 28 + i * 14;
      const sy = cy + 40;
      const on = i < t.stars;
      g.fillStyle(on ? 0xffd23f : 0x3a3d55);
      g.fillRect(sx - 1, sy - 4, 3, 9);
      g.fillRect(sx - 4, sy - 1, 9, 3);
      g.fillRect(sx - 2, sy - 2, 5, 5);
    }
    arrow(this, cx - 76, cy - 6, -1, () => onChange(-1));
    arrow(this, cx + 76, cy - 6, 1, () => onChange(1));
  }

  private build() {
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, 0x0d0a1a, 0.78).setOrigin(0).setInteractive();
    shadowTxt(this, W / 2, 18, this.pens ? 'SFIDA AI RIGORI' : this.duo ? 'DUE GIOCATORI' : this.v3 ? 'CALCIO 3D' : 'PARTITA VELOCE', 16, this.pens ? '#ff7ab8' : this.duo || this.v3 ? '#3fd0ff' : '#ffd23f');

    const cy = this.pens ? 92 : 84;
    const gap = Math.min(110, W * 0.17);
    this.teamCard(W / 2 - gap, cy, this.duo ? 'G1' : 'TU', this.home, (d) => {
      this.home = (this.home + d + TEAMS.length) % TEAMS.length;
      if (this.home === this.away) this.home = (this.home + d + TEAMS.length) % TEAMS.length;
      sfx.select();
      this.rebuild();
    });
    shadowTxt(this, W / 2, cy - 6, 'VS', 16, '#ffffff');
    this.teamCard(W / 2 + gap, cy, this.duo ? 'G2' : 'CPU', this.away, (d) => {
      this.away = (this.away + d + TEAMS.length) % TEAMS.length;
      if (this.home === this.away) this.away = (this.away + d + TEAMS.length) % TEAMS.length;
      sfx.select();
      this.rebuild();
    });

    if (this.pens) {
      this.buildPens(W, H);
      return;
    }

    // campo
    const p = PITCHES[PITCH_ORDER[this.pitch]];
    const g = this.add.graphics();
    panel(g, W / 2 - 200, 142, 400, 42, 0x1b1d2e, 0x2e3250, 0.92);
    txt(this, W / 2, 153, 'CAMPO: ' + p.name.toUpperCase(), 8, '#3fd0ff');
    const bigOk = BIG_PITCHES.includes(p.id);
    txt(this, W / 2, 170, this.big && !bigOk ? '11 contro 11: qui si gioca allo Stadio Arcade grande' : p.rule, 6, this.big && !bigOk ? '#ffb347' : '#d8dcf0', { wordWrap: { width: 330 }, align: 'center' });
    arrow(this, W / 2 - 184, 163, -1, () => {
      this.pitch = (this.pitch - 1 + PITCH_ORDER.length) % PITCH_ORDER.length;
      sfx.select();
      this.rebuild();
    });
    arrow(this, W / 2 + 184, 163, 1, () => {
      this.pitch = (this.pitch + 1) % PITCH_ORDER.length;
      sfx.select();
      this.rebuild();
    });

    // opzioni
    const row = (y: number, label: string, items: string[], sel: number, onPick: (i: number) => void, total = 300) => {
      txt(this, W / 2 - 150, y, label, 6, '#8a8fb0').setOrigin(1, 0.5);
      const bw = Math.min(84, total / items.length - 6);
      const bs: Button[] = [];
      items.forEach((it, i) => {
        const b = button(this, W / 2 - 140 + bw / 2 + i * (bw + 6), y, bw, 18, it, () => {
          onPick(i);
          bs.forEach((x, j) => x.setSelected(j === i));
        }, { size: items.length > 5 ? 5 : 6 });
        b.setSelected(i === sel);
        bs.push(b);
      });
    };
    if (this.duo) txt(this, W / 2, 198, 'G1: levetta e tasti a SINISTRA  ·  G2: a DESTRA', 6, '#3fd0ff');
    else row(198, 'CPU', ['FACILE', 'NORMALE', 'DIFFICILE'], DIFFS.indexOf(this.diff), (i) => (this.diff = DIFFS[i]));
    row(220, 'DURATA', DURS.map((d) => `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`), DURS.indexOf(this.dur), (i) => (this.dur = DURS[i]));
    row(242, 'POWER-UP', ['SÌ', 'NO'], this.pu ? 0 : 1, (i) => (this.pu = i === 0));
    // 5 contro 5 (3 moduli) oppure 11 contro 11 (3 moduli): è la stessa riga, i primi tre sono il 5v5
    const mods = [...FORMATIONS, ...FORMATIONS_11];
    const msel = this.big ? 3 + FORMATIONS_11.indexOf(this.formation11) : FORMATIONS.indexOf(this.formation);
    row(264, '5V5 | 11V11', [...FORMATIONS, ...FORMATIONS_11.map((f) => '11:' + f)], msel, (i) => {
      this.big = i >= 3;
      if (this.big) this.formation11 = mods[i];
      else this.formation = mods[i];
      this.rebuild();
    }, 372);
    row(286, 'METEO', ['SOLE', 'PIOVE', 'NEBBIA', 'NEVE', 'VENTO', 'TUONI', 'CASO'], WEATHER_OPTS.indexOf(this.weather), (i) => (this.weather = WEATHER_OPTS[i]));
    if (alwaysNight(p.id)) txt(this, W / 2 - 140, 308, 'ORA: sempre di notte su questo campo', 6, '#8a8fb0').setOrigin(0, 0.5);
    else row(308, 'ORA', ['GIORNO', 'NOTTE', 'A CASO'], TIME_OPTS.indexOf(this.night), (i) => (this.night = TIME_OPTS[i]));

    if (this.v3) {
      // stile e telecamera di partenza (la telecamera si cambia anche in partita)
      txt(this, W / 2 - 112, H - 34, 'STILE', 6, '#8a8fb0').setOrigin(1, 0.5);
      const sb: Button[] = ['ARCADE', 'REALISTICO'].map((l, i) => {
        const b = button(this, W / 2 - 53 + i * 108, H - 34, 102, 15, l, () => {
          this.real = i === 1;
          sb.forEach((x, j) => x.setSelected(j === i));
        }, { size: 6 });
        b.setSelected(this.real === (i === 1));
        return b;
      });
      txt(this, W / 2 - 112, H - 14, 'VISTA', 6, '#8a8fb0').setOrigin(1, 0.5);
      const cb: Button[] = CAM_MODES.map((m, i) => {
        const b = button(this, W / 2 - 71 + i * 72, H - 14, 66, 15, CAM_NAMES[m], () => {
          this.cam = m;
          cb.forEach((x, j) => x.setSelected(j === i));
        }, { size: 6 });
        b.setSelected(m === this.cam);
        return b;
      });
    }
    button(this, 64, H - 26, 96, 26, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const play = button(this, W - 90, H - 28, 150, 32, 'GIOCA!', () => this.start(), { color: COLORS.good, size: 16, textColor: '#1a1222' });
    this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Schermata ridotta della sfida ai rigori: squadre e bravura della CPU. */
  private buildPens(W: number, H: number) {
    const g = this.add.graphics();
    panel(g, W / 2 - 200, 166, 400, 52, 0x1b1d2e, 0x2e3250, 0.92);
    txt(this, W / 2, 180, 'Cinque rigori a testa, poi a oltranza.', 6, '#d8dcf0');
    txt(this, W / 2, 196, 'Tiri: tocca la porta per mirare, poi ferma la barra nel verde.', 6, '#8a8fb0');
    txt(this, W / 2, 208, 'In porta: tocca dove tuffarti, anche appena parte il tiro.', 6, '#8a8fb0');
    const bs: Button[] = [];
    txt(this, W / 2 - 150, 246, 'CPU', 6, '#8a8fb0').setOrigin(1, 0.5);
    DIFFS.forEach((d, i) => {
      const b = button(this, W / 2 - 98 + i * 96, 246, 90, 20, d.toUpperCase(), () => {
        this.diff = d;
        bs.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(d === this.diff);
      bs.push(b);
    });
    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const play = button(this, W - 90, H - 30, 150, 34, 'CALCIA!', () => this.startPens(), { color: 0xc0306a, size: 16 });
    this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private startPens() {
    const home = TEAMS[this.home];
    const away = fixKits(home, TEAMS[this.away]);
    save((d) => {
      d.settings.homeTeam = home.id;
      d.settings.awayTeam = TEAMS[this.away].id;
      d.settings.difficulty = this.diff;
    });
    sfx.unlock();
    const data: PenaltyData = { standalone: { home, away, difficulty: this.diff } };
    this.scene.launch('penalties', data);
    this.scene.stop();
  }

  private start() {
    const big = this.big;
    const home = big ? expandTeam(TEAMS[this.home]) : TEAMS[this.home];
    const away = fixKits(home, big ? expandTeam(TEAMS[this.away]) : TEAMS[this.away]);
    const chosen = PITCHES[PITCH_ORDER[this.pitch]];
    const pitch = big ? bigPitch(BIG_PITCHES.includes(chosen.id) ? chosen : PITCHES.stadio) : chosen;
    save((d) => {
      d.settings.homeTeam = home.id;
      d.settings.awayTeam = TEAMS[this.away].id;
      d.settings.pitch = chosen.id;
      d.settings.difficulty = this.diff;
      d.settings.duration = this.dur;
      d.settings.powerUps = this.pu;
      d.settings.formation = this.formation;
      d.settings.bigFormat = this.big;
      d.settings.formation11 = this.formation11;
      d.settings.weather = this.weather;
      d.settings.night = this.night;
      if (this.v3) (d.settings.cam3d = this.cam), (d.settings.real3d = this.real);
    });
    const rnd = randomConditions(pitch.id, Math.random);
    let weather = this.weather === 'caso' ? rnd.weather : this.weather;
    if (!weatherAllowed(pitch.id, weather)) weather = 'sereno';
    const night = alwaysNight(pitch.id) || (this.night === 'caso' ? Math.random() < 0.4 : this.night === 'notte');
    const launch: MatchLaunch = {
      mode: this.duo ? 'duo' : 'quick',
      view3d: this.v3 || undefined,
      config: {
        twoPlayer: this.duo || undefined,
        home,
        away,
        pitch,
        difficulty: this.diff,
        durationSec: this.dur,
        powerUps: this.pu,
        formation: big ? this.formation11 : this.formation,
        goldenGoal: true,
        halftime: load().settings.halftime !== false,
        humanTeam: 0,
        weather,
        night,
      },
    };
    sfx.unlock();
    const match = this.scene.get('match');
    match.scene.restart(launch);
    this.scene.stop();
  }
}
