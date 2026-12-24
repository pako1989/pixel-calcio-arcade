import Phaser from 'phaser';
import type { MatchScene, HudMessage } from './MatchScene';
import { button, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { isTouch } from '../ui/fullscreen';
import { load, save } from '../save/storage';
import { sfx } from '../audio/sfx';
import { backToMenu, backToScene } from './demo';
import { MODES } from '../modes/modes';
import { SPECIALS, pickSpecial, specialsOf } from '../sim/specials';
import { PASS_LOB_T, PASS_THROUGH_T } from '../sim/match';
import { GIOCATE } from '../sim/memoria';
import { HalftimeUi } from './halftimeUi';
import { carrierInfo, hudTop, msgSlot } from '../ui/hudLayout';

interface TouchButton {
  id: 'shoot' | 'pass' | 'sprint' | 'special';
  x: number;
  y: number;
  r: number;
  color: number;
  label: Phaser.GameObjects.Text;
  pointer: number | null;
  /** Di chi è il tasto: 0 primo giocatore, 1 secondo (due sullo stesso telefono). */
  owner: 0 | 1;
}

export class HudScene extends Phaser.Scene {
  private match!: MatchScene;
  private g!: Phaser.GameObjects.Graphics;
  private ctrlG!: Phaser.GameObjects.Graphics;
  private scoreT!: Phaser.GameObjects.Text;
  private timeT!: Phaser.GameObjects.Text;
  private homeT!: Phaser.GameObjects.Text;
  private awayT!: Phaser.GameObjects.Text;
  private goldenT!: Phaser.GameObjects.Text;
  private goalT?: Phaser.GameObjects.Text;
  private windT?: Phaser.GameObjects.Text;
  private condT?: Phaser.GameObjects.Text;
  private buttons: TouchButton[] = [];
  private joy = { pointer: null as number | null, bx: 0, by: 0, kx: 0, ky: 0 };
  /** Joystick del secondo giocatore (a destra). */
  private joy2 = { pointer: null as number | null, bx: 0, by: 0, kx: 0, ky: 0 };
  /** Due giocatori sullo stesso telefono: comandi divisi a sinistra e a destra. */
  private duo = false;
  private touch = true;
  private msgQueue: Phaser.GameObjects.Container[] = [];
  private pauseLayer?: Phaser.GameObjects.Container;
  private halftime?: HalftimeUi;
  private aiutoPortiere = false;
  private pauseBtn!: Button;
  /** Cambio di telecamera (solo in 3D). */
  private camBtn?: Button;
  private superBtn?: TouchButton;
  private lastScore = '';
  private help?: Phaser.GameObjects.Container;

  private voteT?: Phaser.GameObjects.Text;
  /** Etichetta fissa con numero e nome di chi ha la palla (o del giocatore che controlli). */
  private nameT!: Phaser.GameObjects.Text;
  private nameKey = '';
  /** Fino a quando è visibile il taglio della supermossa (le scritte vanno sotto). */
  private cutinUntil = 0;
  /** Telecronaca scritta: ultima riga in alto a sinistra. */
  private cronT?: Phaser.GameObjects.Text;
  private cronHide?: Phaser.Time.TimerEvent;

  constructor() {
    super('hud');
  }

  create() {
    this.match = this.scene.get('match') as MatchScene;
    this.touch = isTouch();
    this.buttons = [];
    this.joy.pointer = null;
    this.joy2.pointer = null;
    this.duo = !!this.match.sim.second;
    this.msgQueue = [];
    this.pauseLayer = undefined;
    this.halftime = undefined;
    // le scritte della partita prima non esistono più
    this.windT = this.condT = this.goalT = undefined;
    this.input.addPointer(3);
    this.g = this.add.graphics();
    this.ctrlG = this.add.graphics();
    const cfg = this.match.launch.config;
    this.homeT = txt(this, 0, 0, cfg.home.short, 8);
    this.awayT = txt(this, 0, 0, cfg.away.short, 8);
    this.scoreT = txt(this, 0, 0, '0 - 0', 16, '#ffffff');
    this.timeT = txt(this, 0, 0, '0:00', 8, '#ffd23f');
    this.goldenT = txt(this, 0, 0, 'GOLDEN GOL', 6, '#ff5a5a').setVisible(false);
    const goal = this.match.launch.hudGoal;
    if (goal) {
      this.goalT = txt(this, 0, 0, (this.match.launch.mode === 'strada' ? 'REGOLE ' : 'OBIETTIVO: ') + goal, 6, '#5be37d', { backgroundColor: '#0d0a1acc', padding: { x: 4, y: 3 } });
    }
    // il vento può arrivare dal campo o dal meteo (vento, temporale)
    if (this.match.sim.pitch.wind) this.windT = txt(this, 0, 0, 'VENTO', 6, '#bfe6ff');
    const cond = [
      cfg.pitch.slope ? 'PENDENZA' : '',
      cfg.pitch.waves ? 'ONDE' : '',
      cfg.pitch.bumpers?.length ? 'FLIPPER' : '',
      cfg.pitch.mud?.length ? (cfg.pitch.id === 'deserto' ? 'DUNE' : 'FANGO') : '',
      cfg.pitch.geysers?.length ? 'GEYSER' : '',
      cfg.weather && cfg.weather !== 'sereno' && cfg.weather !== 'vento' ? cfg.weather.toUpperCase() : '',
      cfg.night && cfg.pitch.id !== 'tetto' ? 'NOTTE' : '',
      cfg.mods?.alwaysFire ? 'FUOCO' : '',
      cfg.mods?.superMult && cfg.mods.superMult > 1 ? `SUPER ${cfg.mods.superMult}X` : '',
      cfg.mods?.speedMult && cfg.mods.speedMult > 1 ? 'VELOCE' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (cond) this.condT = txt(this, 0, 0, cond, 6, '#bfe6ff', { backgroundColor: '#0d0a1acc', padding: { x: 4, y: 3 } }).setOrigin(0, 0.5);
    this.nameT = txt(this, 0, 0, '', 8, '#ffffff', { backgroundColor: '#0d0a1acc', padding: { x: 5, y: 3 } }).setVisible(false);
    this.nameT.setShadow(1, 1, '#000000', 0, true, false);
    this.nameKey = '';
    this.cutinUntil = 0;
    this.pauseBtn = button(this, 0, 0, 26, 22, 'II', () => this.togglePause(true), { size: 8 });

    this.camBtn = undefined;
    if (this.match.is3d && !this.duo) {
      const go = () => {
        const name = this.match.nextCamera();
        this.showMsg({ text: 'VISTA ' + name, color: '#3fd0ff', ms: 800 });
      };
      this.camBtn = button(this, 0, 0, 34, 18, 'VISTA', go, { size: 5, color: 0x1b6fa0 });
      this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.N).on('down', go);
    }

    if (this.touch) {
      const mk = (id: TouchButton['id'], label: string, color: number, owner: 0 | 1 = 0): TouchButton => ({
        id,
        x: 0,
        y: 0,
        r: 0,
        color,
        label: txt(this, 0, 0, label, 6, '#ffffff'),
        pointer: null,
        owner,
      });
      this.buttons.push(mk('shoot', 'TIRA', 0xe8443a), mk('pass', 'PASSA', 0x2f8be0), mk('sprint', 'SCATTO', 0xe0a020));
      this.superBtn = mk('special', 'SUPER', 0xff3fa4);
      if (this.match.launch.config.specials !== false) this.buttons.push(this.superBtn);
      else this.superBtn.label.setVisible(false);
      if (this.duo) {
        // secondo giocatore: stessi tasti, colori più freddi, a destra
        this.buttons.push(mk('shoot', 'TIRA', 0xc0306a, 1), mk('pass', 'PASSA', 0x1f9ac0, 1), mk('sprint', 'SCATTO', 0xb08a20, 1));
        if (this.match.launch.config.specials !== false) this.buttons.push(mk('special', 'SUPER', 0xd03fa4, 1));
      }
    }
    this.cronT = undefined;
    if (load().settings.cronaca !== false) {
      this.cronT = txt(this, 8, 0, '', 6, '#e8ecff', { backgroundColor: '#0d0a1abb', padding: { x: 4, y: 3 }, wordWrap: { width: 200 } })
        .setOrigin(0, 0)
        .setAlpha(0);
      this.match.events.on('cronaca', this.showCronaca, this);
    }
    this.layout();

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.scale.on('resize', this.layout, this);
    this.match.events.on('msg', this.showMsg, this);
    this.match.events.on('cutin', this.showCutIn, this);
    this.voteT = undefined;
    if (this.match.launch.spotlight !== undefined) {
      this.voteT = txt(this, this.scale.width - 42, 18, 'VOTO 6', 6, '#ffffff', { backgroundColor: '#0d0a1acc', padding: { x: 4, y: 3 } }).setOrigin(1, 0.5);
      const onVote = (v: number) => {
        if (!this.voteT) return;
        const prev = parseFloat(this.voteT.text.slice(5));
        this.voteT.setText(`VOTO ${v}`).setColor(v >= 7 ? '#5be37d' : v < 6 ? '#ff9a9a' : '#ffffff');
        this.tweens.add({ targets: this.voteT, scale: { from: v > prev ? 1.4 : 0.8, to: 1 }, duration: 260, ease: 'Back.easeOut' });
      };
      this.match.events.on('vote', onVote);
      this.events.once('shutdown', () => this.match.events.off('vote', onVote));
    }
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.layout, this);
      this.match.events.off('msg', this.showMsg, this);
      this.match.events.off('cutin', this.showCutIn, this);
      this.match.events.off('cronaca', this.showCronaca, this);
      this.input.off('pointerdown', this.onDown, this);
      this.input.off('pointermove', this.onMove, this);
      this.input.off('pointerup', this.onUp, this);
      this.input.off('pointerupoutside', this.onUp, this);
    });
    const esc = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    const p = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    esc.on('down', () => this.togglePause(!this.pauseLayer));
    p.on('down', () => this.togglePause(!this.pauseLayer));

    // pausa automatica se l'app va in background
    const onHide = () => {
      if (document.hidden && !this.pauseLayer && !this.halftime && this.scene.isActive()) this.togglePause(true);
    };
    document.addEventListener('visibilitychange', onHide);
    this.events.once('shutdown', () => document.removeEventListener('visibilitychange', onHide));

    this.aiutoPortiere = this.match.launch.mode === 'portiere' && !load().settings.tutorialPortiere;
    if (!load().settings.tutorialSeen || this.duo || this.aiutoPortiere) this.showHelp();
  }

  /** Radar dell'11 contro 11: il campo è più grande dello schermo, quindi un riquadro mostra tutti i giocatori e la palla. */
  private drawRadar(g: Phaser.GameObjects.Graphics) {
    const sim = this.match.sim;
    if (sim.teamSize <= 5 || this.halftime) return;
    const W = this.scale.width;
    const rw = 80;
    const rh = Math.round((rw * sim.H) / sim.W);
    // in basso al centro, tra joystick e pulsanti: in alto copriva il campo
    const x = Math.round(W / 2 - rw / 2);
    const y = Math.round(this.scale.height - rh - (this.goalT ? 26 : 8));
    g.fillStyle(0x0a0816, 0.55).fillRect(x - 2, y - 2, rw + 4, rh + 4);
    g.fillStyle(0x2a7a3a, 0.55).fillRect(x, y, rw, rh);
    g.fillStyle(0xffffff, 0.35).fillRect(x + rw / 2, y, 1, rh);
    // vista della telecamera
    const v = this.match.cameras.main.worldView;
    const kx = rw / sim.W;
    const ky = rh / sim.H;
    if (!this.match.is3d) g.lineStyle(1, 0xffffff, 0.6).strokeRect(x + Math.max(0, v.x) * kx, y + Math.max(0, v.y) * ky, Math.min(v.width, sim.W) * kx, Math.min(v.height, sim.H) * ky);
    const cfg = this.match.launch.config;
    for (const p of sim.players) {
      const h = sim.isHuman(p);
      g.fillStyle(h ? 0xffd23f : p.team === 0 ? cfg.home.colors.shirt : cfg.away.colors.shirt, 1);
      const s = h ? 4 : 2;
      g.fillRect(Math.round(x + p.x * kx - s / 2), Math.round(y + p.y * ky - s / 2), s, s);
    }
    g.fillStyle(0xffffff, 1).fillRect(Math.round(x + sim.ball.x * kx - 1), Math.round(y + sim.ball.y * ky - 1), 3, 3);
  }

  /** Mostra la schermata dell'intervallo quando la simulazione si ferma a metà partita. */
  private syncHalftime() {
    const sim = this.match.sim;
    if (sim.phase === 'halftime' && !this.halftime) {
      this.match.ctrl.reset();
      this.match.ctrl2.reset();
      this.joy2.pointer = null;
      for (const b of this.buttons) b.pointer = null;
      this.joy.pointer = null;
      this.ctrlG.clear();
      this.help?.destroy();
      this.help = undefined;
      if (this.duo) {
        // in due: prima i cambi del G1, poi quelli del G2
        this.halftime = new HalftimeUi(this, sim, () => {
          this.halftime?.destroy();
          this.halftime = new HalftimeUi(this, sim, () => sim.resumeSecondHalf(), { title: 'INTERVALLO · G2', team: 1 });
        }, { title: 'INTERVALLO · G1', resume: 'TOCCA A G2' });
      } else this.halftime = new HalftimeUi(this, sim, () => sim.resumeSecondHalf());
    } else if (sim.phase !== 'halftime' && this.halftime) {
      this.halftime.destroy();
      this.halftime = undefined;
    }
  }

  private layout() {
    const W = this.scale.width;
    const H = this.scale.height;
    this.homeT.setPosition(W / 2 - 66, 14);
    this.awayT.setPosition(W / 2 + 66, 14);
    this.scoreT.setPosition(W / 2, 16);
    this.timeT.setPosition(W / 2, 37);
    this.goldenT.setPosition(W / 2, 50);
    this.goalT?.setPosition(W / 2, H - 12);
    this.windT?.setPosition(46, 14);
    this.condT?.setPosition(8, this.windT ? 46 : 14);
    if (this.cronT) {
      const top = this.condT ? this.condT.y + 12 : this.windT ? 42 : 8;
      this.cronT.setPosition(8, top).setWordWrapWidth(Math.max(120, W / 2 - 108));
    }
    this.pauseBtn.c.setPosition(W - 22, 18);
    this.camBtn?.c.setPosition(W - 22, 46);
    this.voteT?.setPosition(W - 42, 18);
    // pulsanti touch: arco in basso a destra
    const pos: Record<string, [number, number, number]> = {
      shoot: [W - 54, H - 56, 30],
      pass: [W - 122, H - 34, 24],
      sprint: [W - 110, H - 100, 21],
      special: [W - 46, H - 124, 22],
    };
    // due giocatori: G1 joystick a sinistra e tasti al centro-sinistra, G2 a specchio
    const duoPos: Record<string, [number, number, number]> = {
      shoot: [W * 0.43, H - 48, 24],
      pass: [W * 0.34, H - 30, 20],
      sprint: [W * 0.33, H - 80, 17],
      special: [W * 0.42, H - 98, 17],
    };
    for (const b of this.buttons) {
      let [x, y, r] = this.duo ? duoPos[b.id] : pos[b.id];
      if (this.duo && b.owner === 1) x = W - x;
      b.x = x;
      b.y = y;
      b.r = r;
      b.label.setPosition(x, y);
    }
  }

  private onDown(p: Phaser.Input.Pointer) {
    sfx.unlock();
    if (this.match.replaying) {
      this.match.endReplay();
      return;
    }
    if (this.pauseLayer || this.halftime || !this.touch) return;
    const W = this.scale.width;
    // pulsanti
    let best: TouchButton | null = null;
    let bd = Infinity;
    for (const b of this.buttons) {
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < b.r * (this.duo ? 1.35 : 1.55) && d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best && best.pointer === null) {
      best.pointer = p.id;
      this.setBtn(best.id, true, best.owner);
      return;
    }
    if (this.duo) {
      // ognuno ha la sua levetta nel proprio quarto di schermo
      if (p.x < W * 0.28 && this.joy.pointer === null && p.y > 40) this.grabJoy(this.joy, p, 46, W * 0.28);
      else if (p.x > W * 0.72 && this.joy2.pointer === null && p.y > 40) this.grabJoy(this.joy2, p, W * 0.72, W - 46);
      return;
    }
    if (p.x < W * 0.5 && this.joy.pointer === null && p.y > 40) this.grabJoy(this.joy, p, 46, W * 0.5);
  }

  private grabJoy(j: HudScene['joy'], p: Phaser.Input.Pointer, minX: number, maxX: number) {
    j.pointer = p.id;
    j.bx = Phaser.Math.Clamp(p.x, minX, maxX);
    j.by = Phaser.Math.Clamp(p.y, 60, this.scale.height - 40);
    j.kx = p.x;
    j.ky = p.y;
    this.updateJoy(p);
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (p.id === this.joy.pointer || p.id === this.joy2.pointer) this.updateJoy(p);
  }

  private onUp(p: Phaser.Input.Pointer) {
    if (p.id === this.joy.pointer) {
      this.joy.pointer = null;
      this.match.ctrl.tMx = 0;
      this.match.ctrl.tMy = 0;
    }
    if (p.id === this.joy2.pointer) {
      this.joy2.pointer = null;
      this.match.ctrl2.tMx = 0;
      this.match.ctrl2.tMy = 0;
    }
    for (const b of this.buttons) {
      if (b.pointer === p.id) {
        b.pointer = null;
        this.setBtn(b.id, false, b.owner);
      }
    }
  }

  private updateJoy(p: Phaser.Input.Pointer) {
    const second = p.id === this.joy2.pointer;
    const j = second ? this.joy2 : this.joy;
    const c = second ? this.match.ctrl2 : this.match.ctrl;
    const R = 34;
    let dx = p.x - j.bx;
    let dy = p.y - j.by;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      // la base segue il dito
      j.bx += (dx / d) * (d - R);
      j.by += (dy / d) * (d - R);
      dx = p.x - j.bx;
      dy = p.y - j.by;
    }
    j.kx = p.x;
    j.ky = p.y;
    c.tMx = dx / R;
    c.tMy = dy / R;
  }

  private setBtn(id: TouchButton['id'], v: boolean, owner: 0 | 1 = 0) {
    const c = owner === 1 ? this.match.ctrl2 : this.match.ctrl;
    if (id === 'shoot') c.tShoot = v;
    if (id === 'pass') c.tPass = v;
    if (id === 'sprint') c.tSprint = v;
    if (id === 'special') c.tSpecial = v;
    if (v && navigator.vibrate) navigator.vibrate(8);
  }

  update() {
    const sim = this.match.sim;
    if (!sim) return;
    const W = this.scale.width;
    const cfg = this.match.launch.config;
    const g = this.g;
    g.clear();
    this.syncHalftime();
    this.drawRadar(g);
    // tabellone
    panel(g, W / 2 - 92, 4, 184, 22, 0x1b1d2e, 0x2e3250, 0.92);
    g.fillStyle(cfg.home.colors.shirt).fillRect(W / 2 - 88, 8, 6, 14);
    g.fillStyle(cfg.home.colors.shirt2).fillRect(W / 2 - 85, 8, 3, 14);
    g.fillStyle(cfg.away.colors.shirt).fillRect(W / 2 + 82, 8, 6, 14);
    g.fillStyle(cfg.away.colors.shirt2).fillRect(W / 2 + 85, 8, 3, 14);
    panel(g, W / 2 - 24, 29, 48, 14, 0x1b1d2e, 0x2e3250, 0.92);
    const sc = `${sim.score[0]} - ${sim.score[1]}`;
    if (sc !== this.lastScore) {
      this.lastScore = sc;
      this.scoreT.setText(sc);
      this.tweens.add({ targets: this.scoreT, scale: { from: 1.6, to: 1 }, duration: 400, ease: 'Back.easeOut' });
    }
    const tl = Math.ceil(sim.timeLeft);
    this.timeT.setText(sim.goldenGoal ? 'GG' : `${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`);
    this.timeT.setColor(tl <= 10 && !sim.goldenGoal ? (Math.floor(this.time.now / 250) % 2 ? '#ff5a5a' : '#ffffff') : '#ffd23f');
    this.goldenT.setVisible(sim.goldenGoal || sim.extraTime);
    if (sim.extraTime && !sim.goldenGoal) this.goldenT.setText('SUPPLEMENTARI');
    else if (sim.goldenGoal) this.goldenT.setText('GOLDEN GOL');
    this.drawCarrier(g);

    // barre super
    for (const t of [0, 1] as const) {
      const x = t === 0 ? W / 2 - 92 : W / 2 + 40;
      const y = 29;
      const v = sim.superBar[t];
      g.fillStyle(0x1a1222, 0.9).fillRect(x, y, 52, 7);
      const full = v >= 1;
      const col = full ? (Math.floor(this.time.now / 120) % 2 ? 0xffd23f : 0xff3fa4) : 0x3fd0ff;
      if (t === 0) g.fillStyle(col).fillRect(x + 1, y + 1, Math.round(50 * v), 5);
      else g.fillStyle(col).fillRect(x + 51 - Math.round(50 * v), y + 1, Math.round(50 * v), 5);
      // barra dello spettacolo (giocate di stile) della squadra umana
      const showStyle = t === sim.cfg.humanTeam;
      if (showStyle) {
        const sv = Math.min(1, sim.style[t]);
        g.fillStyle(0x1a1222, 0.9).fillRect(x, y + 8, 52, 5);
        const sw = Math.round(50 * sv);
        g.fillStyle(0xff7ab8).fillRect(t === 0 ? x + 1 : x + 51 - sw, y + 9, sw, 3);
        // tacche: ogni giocata vale un ottavo circa
        g.fillStyle(0x1a1222, 0.6);
        for (let k = 1; k < 5; k++) g.fillRect(x + 1 + k * 10, y + 9, 1, 3);
      }
      // potenziamenti attivi
      let ix = t === 0 ? x : x + 52 - 10;
      const iy = y + (showStyle ? 16 : 10);
      const drawChip = (c: number, label: number) => {
        g.fillStyle(0x1a1222).fillRect(ix - 1, iy - 1, 12, 8);
        g.fillStyle(c).fillRect(ix, iy, Math.max(1, Math.round(10 * label)), 6);
        ix += t === 0 ? 14 : -14;
      };
      if (sim.fireShot[t]) drawChip(0xff7a1a, 1);
      if (sim.turbo[t] > 0) drawChip(0xffe03a, sim.turbo[t] / 8);
      if (sim.wall[t] > 0) drawChip(0xc4552e, sim.wall[t] / 9);
      if (sim.ice[t] > 0) drawChip(0x6ae6ff, sim.ice[t] / 5);
      if (sim.magnet[t] > 0) drawChip(0xff4a8a, sim.magnet[t] / 7);
      if (sim.giant[t] > 0) drawChip(0xffa020, sim.giant[t] / 8);
    }

    // vento
    if (this.windT) {
      const wx = sim.wind.x;
      const wy = sim.wind.y;
      const m = Math.hypot(wx, wy);
      panel(g, 8, 6, 76, 30, 0x1b1d2e, 0x2e3250, 0.85);
      const cx = 46;
      const cy = 27;
      const a = Math.atan2(wy, wx);
      const L = 4 + (m / 110) * 10;
      g.lineStyle(2, 0xbfe6ff);
      g.lineBetween(cx - Math.cos(a) * L, cy - Math.sin(a) * L, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
      g.fillStyle(0xbfe6ff).fillCircle(cx + Math.cos(a) * L, cy + Math.sin(a) * L, 2);
    }

    // controlli touch
    const cg = this.ctrlG;
    cg.clear();
    // durante il replay i tasti non servono: si guarda e basta
    const watching = this.match.replaying;
    if (watching) for (const b of this.buttons) b.label.setVisible(false);
    if (this.touch && !this.pauseLayer && !this.halftime && !watching) {
      this.drawControls(0);
      if (this.duo) sim.asSecond(() => this.drawControls(1));
    }
  }

  /** Tasti e levetta di un giocatore (il secondo si disegna dal suo punto di vista: `sim.asSecond`). */
  private drawControls(owner: 0 | 1) {
    const sim = this.match.sim;
    const H = this.scale.height;
    const W = this.scale.width;
    const cg = this.ctrlG;
      const h = sim.human;
      const owns = !!h && sim.ball.owner === h;
      const volley = !owns && h ? sim.canVolley(h) : null;
      const teamHas = !!h && sim.teamHasBall(h.team);
      const rs = sim.phase === 'restart' && sim.restart?.placed && sim.restart.human ? sim.restart : null;
      for (const b of this.buttons) {
        if (b.owner !== owner) continue;
        // nelle ripartenze servono solo TIRA e PASSA: gli altri si nascondono (non coprono l'angolo)
        const hide = !!rs && (b.id === 'sprint' || b.id === 'special');
        b.label.setVisible(!hide);
        if (hide) continue;
        const pressed = b.pointer !== null;
        const inArea = !!h && sim.daPortiere && sim.inOwnBox(h.team, h.x, h.y);
        const r = pressed ? b.r - 2 : b.r;
        cg.fillStyle(0x000000, 0.25).fillCircle(b.x + 2, b.y + 3, r);
        // nelle ripartenze più trasparenti: sotto c'è chi batte l'angolo
        cg.fillStyle(b.color, pressed ? 0.75 : rs ? 0.26 : 0.42).fillCircle(b.x, b.y, r);
        cg.lineStyle(2, volley && b.id === 'shoot' ? 0xffd23f : 0xffffff, pressed ? 0.95 : 0.55).strokeCircle(b.x, b.y, r);
        if (rs) {
          // ripartenza: TIRA = battuta lunga, PASSA = corta
          const LONG = { rimessa: 'LUNGA', angolo: 'CROSS', rinvio: 'RINVIA', punizione: 'LANCIA' } as const;
          if (b.id === 'shoot') b.label.setText(LONG[rs.kind]);
          if (b.id === 'pass') b.label.setText('CORTA');
        } else {
          if (b.id === 'shoot') b.label.setText(owns ? 'TIRA' : volley === 'rovesciata' ? 'ROVES.' : volley === 'volo' ? 'AL VOLO' : h && sim.canShoulder(h) ? 'SPALLA' : 'SCIVOLA');
          if (sim.daPortiere) {
            // il numero 1 ha i suoi comandi
            if (b.id === 'shoot') b.label.setText(owns ? 'LANCIA' : inArea ? 'TUFFO' : 'SCIVOLA');
            if (b.id === 'pass') b.label.setText(owns ? 'PASSA' : teamHas || !sim.ball.owner ? 'CHIEDI' : sim.ordineCd > 0 ? '...' : 'STRETTI!').setFontSize(!owns && !teamHas ? 5 : 6);
            if (b.id === 'sprint') b.label.setText(owns ? 'SCATTO' : 'ESCI');
          } else if (b.id === 'pass') b.label.setText(owns ? 'PASSA' : sim.locked ? 'CHIEDI' : teamHas ? 'PASSA' : 'CAMBIA');
        }
        if (b.id === 'special' && h) {
          // supermossa: anello di energia, lampeggia quando è pronta e utile
          const full = h.energy >= 1;
          const move = pickSpecial(sim, h);
          const name = move ? SPECIALS[move].short : (specialsOf(sim, h)[0] ? SPECIALS[specialsOf(sim, h)[0]].short : 'SUPER');
          b.label.setText(full ? name : 'SUPER').setFontSize(name.length > 6 ? 5 : 6);
          cg.lineStyle(3, 0x1a1222, 0.9).strokeCircle(b.x, b.y, r + 4);
          cg.lineStyle(3, full ? 0xffd23f : 0x3fd0ff, 1);
          cg.beginPath();
          cg.arc(b.x, b.y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, h.energy), false);
          cg.strokePath();
          if (full && move && Math.floor(this.time.now / 140) % 2 === 0) {
            cg.fillStyle(0xffffff, 0.35).fillCircle(b.x, b.y, r);
          }
          if (!full) cg.fillStyle(0x000000, 0.35).fillCircle(b.x, b.y, r);
        }
      }
      // anello di carica sul tasto PASSA (tieni premuto: filtrante, poi pallonetto)
      if (sim.passCharging && sim.passHold > 0.05) {
        const pb = this.buttons.find((x) => x.id === 'pass' && x.owner === owner);
        if (pb) {
          const held = sim.passHold;
          const c = Math.min(1, held / PASS_LOB_T);
          cg.lineStyle(4, held >= PASS_LOB_T ? 0xff8ad8 : held >= PASS_THROUGH_T ? 0x6ae6ff : 0xffffff, 1);
          cg.beginPath();
          cg.arc(pb.x, pb.y, pb.r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c, false);
          cg.strokePath();
          pb.label.setText(held >= PASS_LOB_T ? 'ALTO' : held >= PASS_THROUGH_T ? 'FILTR.' : 'PASSA');
        }
      }
      // anello di carica sul tasto TIRA
      if (sim.charging) {
        const sb = this.buttons.find((x) => x.id === 'shoot' && x.owner === owner)!;
        const c = sim.charge;
        cg.lineStyle(4, c > 0.85 ? (sim.superBar[sim.humanTeam ?? 0] >= 1 ? 0xff3fa4 : 0xffd23f) : 0x5be37d, 1);
        cg.beginPath();
        cg.arc(sb.x, sb.y, sb.r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c, false);
        cg.strokePath();
      }
      // joystick
      const joy = owner === 1 ? this.joy2 : this.joy;
      const tint = this.duo ? (owner === 1 ? 0x3fd0ff : 0xffd23f) : 0xffffff;
      const active = joy.pointer !== null;
      const bx = active ? joy.bx : owner === 1 ? W - 70 : 70;
      const by = active ? joy.by : H - 70;
      cg.fillStyle(tint, active ? 0.12 : 0.06).fillCircle(bx, by, 34);
      cg.lineStyle(2, tint, active ? 0.5 : 0.22).strokeCircle(bx, by, 34);
      const kx = active ? Phaser.Math.Clamp(joy.kx, bx - 34, bx + 34) : bx;
      const ky = active ? Phaser.Math.Clamp(joy.ky, by - 34, by + 34) : by;
      cg.fillStyle(tint, active ? 0.55 : 0.2).fillCircle(kx, ky, 15);
  }

  private showMsg(m: HudMessage) {
    // un messaggio alla volta
    for (const c of this.msgQueue) c.destroy();
    this.msgQueue = [];
    if (msgSlot(m) === 'center') this.showCenterMsg(m);
    else this.showTopMsg(m);
  }

  /** Messaggi grandi a gioco fermo (GOL!, FINE!...): al centro, come prima. */
  private showCenterMsg(m: HudMessage) {
    const W = this.scale.width;
    const H = this.scale.height;
    // in 3D al centro c'è chi esulta: la scritta sta più in alto
    const y = H * (this.match.is3d ? 0.27 : 0.38);
    const { c } = shadowTxt(this, W / 2, y, m.text, 32, m.color ?? '#ffffff', '#1a1222', 4);
    if (m.sub) {
      const s = txt(this, 0, 30, m.sub, 8, '#ffffff');
      s.setShadow(1, 1, '#1a1222', 0, true, true);
      c.add(s);
    }
    c.setScale(0.2);
    this.msgQueue.push(c);
    this.tweens.add({ targets: c, scale: 1, duration: 320, ease: 'Back.easeOut' });
    this.tweens.add({ targets: c, angle: { from: -4, to: 4 }, duration: 260, yoyo: true, repeat: 3 });
    this.tweens.add({ targets: c, alpha: 0, y: y - 16, delay: m.ms ?? 1100, duration: 300, onComplete: () => c.destroy() });
  }

  /** Telecronaca scritta: una riga alla volta in alto a sinistra, che sparisce dopo qualche secondo. */
  private showCronaca(l: { minute: number; text: string; team?: 0 | 1; key: boolean }) {
    const t = this.cronT;
    if (!t || this.match.replaying) return;
    const cfg = this.match.launch.config;
    t.setText(`${l.minute}' ${l.text}`).setColor(l.key ? '#ffffff' : '#c8cce4');
    const col = l.team === undefined ? undefined : l.team === 0 ? cfg.home.colors.shirt : cfg.away.colors.shirt;
    t.setStroke(col !== undefined ? '#' + col.toString(16).padStart(6, '0') : '#000000', 0);
    this.tweens.killTweensOf(t);
    t.setAlpha(0.95);
    this.cronHide?.remove();
    this.cronHide = this.time.delayedCall(l.key ? 4200 : 2800, () => this.tweens.add({ targets: t, alpha: 0, duration: 400 }));
  }

  /** Scritte di gioco (super tiri, supermosse, giocate, falli): piccole e semitrasparenti sotto il tabellone. */
  private showTopMsg(m: HudMessage) {
    const W = this.scale.width;
    const top = hudTop(this.goldenT.visible);
    // se c'è il taglio della supermossa, la scritta va subito sotto
    const y = top.toastY + (this.time.now < this.cutinUntil ? top.cutinH + 4 : 0);
    const c = this.add.container(Math.round(W / 2), y).setDepth(90);
    const main = txt(this, 0, 0, m.text, 10, m.color ?? '#ffffff').setShadow(1, 1, '#1a1222', 0, true, true);
    const sub = m.sub ? txt(this, 0, 11, m.sub, 6, '#ffffff').setShadow(1, 1, '#1a1222', 0, true, true) : null;
    const w = Math.max(main.width, sub?.width ?? 0) + 14;
    const h = sub ? 28 : 18;
    const bg = this.add.rectangle(0, sub ? 5 : 0, w, h, 0x0d0a1a, 0.55);
    c.add(bg);
    c.add(main);
    if (sub) c.add(sub);
    c.setAlpha(0).setScale(0.85);
    this.msgQueue.push(c);
    this.tweens.add({ targets: c, alpha: 0.92, scale: 1, duration: 160, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: c, alpha: 0, y: y - 6, delay: Math.min(m.ms ?? 1000, 1600), duration: 260, onComplete: () => c.destroy() });
  }

  /** Nome di chi ha la palla (o di chi controlli), sempre leggibile sotto il tabellone. */
  private drawCarrier(g: Phaser.GameObjects.Graphics) {
    const sim = this.match.sim;
    const info = this.match.replaying || this.halftime || this.match.launch.demo ? null : carrierInfo(sim);
    if (!info) {
      this.nameT.setVisible(false);
      return;
    }
    const W = this.scale.width;
    const top = hudTop(this.goldenT.visible);
    const key = `${info.label}|${info.mine}`;
    if (key !== this.nameKey) {
      this.nameKey = key;
      // giallo come la freccia sopra il giocatore che controlli, bianco per gli altri
      this.nameT.setText(info.label).setColor(info.mine ? '#ffd23f' : '#ffffff');
    }
    this.nameT.setPosition(Math.round(W / 2 + 6), top.nameY).setVisible(true).setAlpha(info.owns ? 1 : 0.8);
    // quadratino col colore della maglia
    const cfg = this.match.launch.config;
    const col = info.team === 0 ? cfg.home.colors : cfg.away.colors;
    const x = Math.round(W / 2 + 6 - this.nameT.width / 2 - 12);
    const y = top.nameY - 6;
    g.fillStyle(0x0d0a1a, 0.8).fillRect(x - 2, y - 1, 12, 14);
    g.fillStyle(col.shirt).fillRect(x, y + 1, 8, 10);
    g.fillStyle(col.shirt2).fillRect(x + 3, y + 1, 2, 10);
  }

  /** Taglio anime: banda colorata con il nome della mossa e di chi la fa. */
  private showCutIn(m: { name: string; who: string; color: string; mine: boolean }) {
    const W = this.scale.width;
    // fascia stretta sotto il tabellone: non copre più il centro del campo
    for (const q of this.msgQueue) q.destroy();
    this.msgQueue = [];
    const top = hudTop(this.goldenT.visible);
    const y = top.cutinY;
    const bw = Math.min(W - 40, 360);
    const col = Phaser.Display.Color.HexStringToColor(m.color).color;
    const c = this.add.container(0, 0).setDepth(100);
    const band = this.add.rectangle(W / 2, y, bw, top.cutinH, 0x0d0a1a, 0.62);
    const stripeA = this.add.rectangle(W / 2, y - top.cutinH / 2, bw, 2, col, 0.9);
    const stripeB = this.add.rectangle(W / 2, y + top.cutinH / 2, bw, 2, col, 0.9);
    c.add([band, stripeA, stripeB]);
    // linee di velocità
    const g = this.add.graphics();
    for (let i = 0; i < 8; i++) {
      const ly = y - 11 + Math.random() * 22;
      const lx = W / 2 - bw / 2 + Math.random() * (bw - 60);
      g.lineStyle(1, 0xffffff, 0.18).lineBetween(lx, ly, lx + 20 + Math.random() * 40, ly);
    }
    c.add(g);
    const who = txt(this, W / 2, y - 7, m.who.toUpperCase(), 6, '#ffffff').setShadow(1, 1, '#1a1222', 0, true, true);
    const name = shadowTxt(this, W / 2, y + 5, m.name, 10, m.color, '#1a1222', 1).c;
    c.add([who, name]);
    c.setAlpha(0.95);
    c.x = -W;
    this.cutinUntil = this.time.now + 1300;
    this.tweens.add({ targets: c, x: 0, duration: 160, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: c, x: W, alpha: 0, delay: 950, duration: 200, ease: 'Cubic.easeIn', onComplete: () => c.destroy() });
  }

  private showHelp() {
    const W = this.scale.width;
    const H = this.scale.height;
    const c = this.add.container(0, 0);
    const g = this.add.graphics();
    panel(g, W / 2 - 170, H / 2 - 62, 340, 126, 0x1b1d2e, 0x2e3250, 0.94);
    c.add(g);
    const lines = this.aiutoPortiere
      ? this.touch
        ? ['SEI IL PORTIERE', '', 'Il cerchio mostra dove arriva il tiro', 'TUFFO: con la levetta da quella parte', 'ESCI: corri incontro a chi arriva da solo', 'LANCIA: tieni premuto, più carica = più lontano', 'STRETTI!: la difesa marca da vicino']
        : ['SEI IL PORTIERE', '', 'Il cerchio mostra dove arriva il tiro', 'J o X: tuffo, con la freccia da quella parte', 'L o Shift: scatto per uscire', 'Con la palla J: lancio lungo  -  K: passaggio', 'K senza palla: STRETTI!, la difesa marca da vicino']
      : this.duo
      ? ['DUE GIOCATORI', '', 'G1 (freccia gialla): levetta e tasti a SINISTRA', 'G2 (freccia azzurra): levetta e tasti a DESTRA', 'TIRA: tieni premuto per caricare', 'PASSA: passaggio  ·  senza palla: CAMBIA', 'Tastiera: G1 WASD + F G R T  ·  G2 frecce + K L O U']
      : this.touch
      ? ['COME SI GIOCA', '', 'Joystick a sinistra: muoviti', 'TIRA: tieni premuto per caricare', 'PASSA: passaggio (tienilo premuto: filtrante, poi pallonetto)', 'Senza palla: SCIVOLA (o SPALLA da vicino) e CAMBIA', 'SCATTO: corri più veloce', 'SUPER: supermossa a barra piena']
      : ['COME SI GIOCA', '', 'Frecce/WASD: muoviti', 'J o X: tira (tieni premuto)', 'K o Z: passa (tieni premuto: filtrante / pallonetto)', 'Senza palla J: scivolata', 'L o Shift: scatto  -  E o V: SUPERMOSSA  -  Esc: pausa'];
    lines.forEach((l, i) => c.add(txt(this, W / 2, H / 2 - 50 + i * 14, l, i === 0 ? 8 : 6, i === 0 ? '#ffd23f' : '#ffffff')));
    this.help = c;
    this.time.delayedCall(5200, () => {
      this.tweens.add({ targets: c, alpha: 0, duration: 400, onComplete: () => c.destroy() });
      const pt = this.aiutoPortiere;
      save((d) => (pt ? (d.settings.tutorialPortiere = true) : (d.settings.tutorialSeen = true)));
    });
  }

  togglePause(on: boolean) {
    if (on === !!this.pauseLayer) return;
    if (this.match.finished || this.halftime) return;
    if (on) {
      this.help?.destroy();
      this.help = undefined;
      this.scene.pause('match');
      this.match.ctrl.reset();
      this.match.ctrl2.reset();
      this.joy2.pointer = null;
      for (const b of this.buttons) b.pointer = null;
      this.joy.pointer = null;
      const W = this.scale.width;
      const H = this.scale.height;
      const c = this.add.container(0, 0);
      const bg = this.add.rectangle(0, 0, W, H, 0x0a0816, 0.7).setOrigin(0).setInteractive();
      c.add(bg);
      c.add(shadowTxt(this, W / 2, H / 2 - 92, 'PAUSA', 24, '#ffd23f').c);
      const b1 = button(this, W / 2, H / 2 - 48, 180, 26, 'RIPRENDI', () => this.togglePause(false), { color: 0x2f8be0 });
      const b2 = button(this, W / 2, H / 2 - 12, 180, 26, 'OPZIONI', () => {
        this.scene.launch('settings');
        this.scene.bringToTop('settings');
        // se le supermosse cambiano nelle opzioni, vale subito per questa partita
        this.scene.get('settings').events.once('shutdown', () => this.setSpecials(load().settings.specials !== false, false));
      });
      c.add(b2.c);
      // interruttore rapido delle supermosse (le missioni che le chiedono le tengono sempre attive)
      const forced = !!this.match.launch.forceSpecials;
      const spLabel = () => (forced ? 'SUPERMOSSE: OBBLIGATE' : `SUPERMOSSE: ${this.match.sim.specialsOn ? 'SÌ' : 'NO'}`);
      const bs = button(this, W / 2, H / 2 + 24, 180, 26, spLabel(), () => {
        if (forced) return;
        this.setSpecials(!this.match.sim.specialsOn, true);
        bs.setLabel(spLabel());
        bs.setSelected(this.match.sim.specialsOn);
      }, { color: 0x7a2a8a, size: 6 });
      bs.setSelected(this.match.sim.specialsOn);
      const tacLabel = () => `TATTICA: ${{ difesa: 'DIFESA', equilibrio: 'EQUILIBRIO', attacco: 'ATTACCO' }[this.match.sim.tactic[this.match.sim.humanTeam ?? 0]]}`;
      const order = ['difesa', 'equilibrio', 'attacco'] as const;
      const bt = button(this, W / 2, H / 2 + 60, 180, 26, tacLabel(), () => {
        const sim = this.match.sim;
        const t = sim.humanTeam ?? 0;
        sim.setTactic(t, order[(order.indexOf(sim.tactic[t]) + 1) % 3]);
        bt.setLabel(tacLabel());
      }, { color: 0x2a7a5a, size: 6 });
      const b3 = button(this, W / 2, H / 2 + 96, 180, 26, this.match.launch.mode === 'quick' ? 'ESCI AL MENU' : 'ABBANDONA', () => this.quit(), { color: 0x8a3040 });
      c.add([b1.c, bs.c, bt.c, b3.c]);
      const letta = this.match.sim.memoria?.peggiore();
      if (letta) {
        // cosa hanno capito di te gli avversari, e come spiazzarli
        const g = GIOCATE[letta];
        c.add(txt(this, W / 2, H / 2 + 124, `HANNO CAPITO ${g.cronaca.toUpperCase()}`, 6, '#ff9a5a', { backgroundColor: '#0d0a1acc', padding: { x: 5, y: 3 } }));
        c.add(txt(this, W / 2, H / 2 + 140, `${g.contro}: ${g.consiglio}`, 6, '#ffe0c0', { backgroundColor: '#0d0a1acc', padding: { x: 5, y: 3 } }));
      }
      // stanchezza attiva: cambi anche a partita in corso (stessa schermata dell'intervallo)
      const sim = this.match.sim;
      if (sim.cfg.fatigue && sim.humanTeam !== null && !sim.locked) {
        const hurt = sim.teams[sim.humanTeam].some((p) => p.injured && !p.isGK);
        const bc = button(this, W / 2 + 140, H / 2 - 48, 84, 26, `${this.duo ? 'G1 ' : ''}CAMBI ${sim.subsLeft[sim.humanTeam]}`, () => this.openSubs(0), {
          color: hurt ? 0xc0402a : 0x2a5a4a,
          size: 6,
          badge: hurt ? 'INFORT.' : undefined,
        });
        c.add(bc.c);
        if (this.duo) {
          const hurt2 = sim.teams[1].some((p) => p.injured && !p.isGK);
          c.add(button(this, W / 2 + 140, H / 2 - 12, 84, 26, `G2 CAMBI ${sim.subsLeft[1]}`, () => this.openSubs(1), { color: hurt2 ? 0xc0402a : 0x2a5a4a, size: 6, badge: hurt2 ? 'INFORT.' : undefined }).c);
        }
      }
      this.pauseLayer = c;
      this.ctrlG.clear();
    } else {
      this.pauseLayer?.destroy();
      this.pauseLayer = undefined;
      this.scene.resume('match');
    }
  }

  /** Cambi dalla pausa: la schermata dell'intervallo, con RIPRENDI al posto del secondo tempo. */
  private openSubs(team: 0 | 1 = 0) {
    const sim = this.match.sim;
    this.pauseLayer?.setVisible(false);
    const ui = new HalftimeUi(this, sim, () => {
      ui.destroy();
      this.pauseLayer?.setVisible(true);
      this.togglePause(false);
    }, { title: this.duo ? `CAMBI · G${team + 1}` : 'CAMBI', resume: 'RIPRENDI', anytime: true, team });
  }

  /** Accende o spegne le supermosse a partita in corso (per entrambe le squadre). */
  private setSpecials(on: boolean, persist: boolean) {
    if (this.match.launch.forceSpecials || this.match.launch.demo) return;
    if (persist) save((d) => (d.settings.specials = on));
    this.match.sim.cfg.specials = on;
    const b = this.superBtn;
    if (!b) return;
    const has = this.buttons.includes(b);
    if (on && !has) this.buttons.push(b);
    if (!on && has) this.buttons.splice(this.buttons.indexOf(b), 1);
    b.pointer = null;
    b.label.setVisible(on);
    this.layout();
  }

  private quit() {
    this.pauseLayer?.destroy();
    this.pauseLayer = undefined;
    const mode = MODES.find((m) => m.id === this.match.launch.mode);
    if (this.match.launch.mode === 'sfida' || this.match.launch.mode === 'duo') backToScene(this, 'extra');
    else if (this.match.launch.mode === 'portiere' || this.match.launch.mode === 'strada') backToScene(this, this.match.launch.mode);
    else if (mode && mode.id !== 'quick') backToScene(this, mode.scene);
    else backToMenu(this);
  }
}
