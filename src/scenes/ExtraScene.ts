import Phaser from 'phaser';
import { button, COLORS, panel, shadowTxt, txt } from '../ui/ui';
import { load, progressOf, save } from '../save/storage';
import { backToMenu, fixKits, startMatch } from './demo';
import { TEAMS, teamById } from '../data/teams';
import { sfx } from '../audio/sfx';
import { STRANA_REWARD, STRANA_STREAK_BONUS, stranaFor, stranaState } from '../modes/strana';
import type { MatchLaunch } from '../modes/modes';
import { WEATHER_INFO } from '../data/weather';
import { isTouch, goFullscreen } from '../ui/fullscreen';
import { openCodiceSquadra } from '../ui/codiceSquadra';

/**
 * SALA GIOCHI: le idee in più in un posto solo. Partita del giorno con la regola strana,
 * due giocatori sullo stesso telefono, codice squadra da condividere.
 */
export class ExtraScene extends Phaser.Scene {
  constructor() {
    super('extra');
  }

  create() {
    this.cameras.main.fadeIn(200, 10, 8, 20);
    this.build();
    this.scale.on('resize', this.rebuild, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.rebuild, this));
  }

  private rebuild() {
    this.children.removeAll(true);
    this.build();
  }

  private build() {
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, 0x0d0a1a, 0.8).setOrigin(0).setInteractive();
    shadowTxt(this, W / 2, 18, 'SALA GIOCHI', 16, '#ffd23f');

    // --- partita del giorno con la regola strana ---
    const sv = load();
    const home = teamById(sv.settings.homeTeam);
    const td = stranaFor(undefined, home.id);
    const st = stranaState(sv.strana);
    const cw = Math.min(330, W * 0.52);
    const cx = 16;
    const g = this.add.graphics();
    panel(g, cx, 40, cw, 250, 0x2a1438, 0xff7ab8, 0.95);
    txt(this, cx + cw / 2, 54, 'PARTITA DEL GIORNO', 8, '#ff7ab8');
    txt(this, cx + cw / 2, 68, 'Una regola strana nuova ogni giorno', 6, '#c8a8d8');
    shadowTxt(this, cx + cw / 2, 96, td.rule.name, td.rule.name.length > 16 ? 10 : 14, '#ffffff');
    txt(this, cx + cw / 2, 120, td.rule.desc, 6, '#ffe0f0', { wordWrap: { width: cw - 30 }, align: 'center' });
    const opp = fixKits(home, td.opp);
    g.fillStyle(home.colors.shirt).fillRect(cx + 20, 146, 10, 14);
    g.fillStyle(opp.colors.shirt).fillRect(cx + cw - 30, 146, 10, 14);
    txt(this, cx + 36, 153, home.name.toUpperCase(), 6, '#ffffff').setOrigin(0, 0.5);
    txt(this, cx + cw - 36, 153, td.opp.name.toUpperCase(), 6, '#ffffff').setOrigin(1, 0.5);
    txt(this, cx + cw / 2, 153, 'VS', 8, '#ffd23f');
    const cond = [td.pitch.name, td.weather !== 'sereno' ? WEATHER_INFO[td.weather].name : '', td.night ? 'notte' : ''].filter(Boolean).join(' · ');
    txt(this, cx + cw / 2, 174, cond, 6, '#8a8fb0');
    const prize = STRANA_REWARD + STRANA_STREAK_BONUS * Math.min(6, st.lastWon ? st.streak : 0);
    txt(this, cx + cw / 2, 196, st.won ? 'VINTA OGGI! Torna domani per una regola nuova' : `Premio: ${prize} monete alla prima vittoria`, 6, st.won ? '#5be37d' : '#ffd23f', { wordWrap: { width: cw - 30 }, align: 'center' });
    txt(this, cx + cw / 2, 212, `Serie: ${st.streak} giorni  ·  Vinte: ${st.total}  ·  Tentativi oggi: ${st.tries}`, 6, '#c8a8d8');
    const play = button(this, cx + cw / 2, 252, 150, 30, st.won ? 'RIGIOCA' : 'GIOCA!', () => this.playStrana(), { color: 0xd02f6f, size: 12 });
    if (!st.won) this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // --- altre voci ---
    const rx = cx + cw + 16;
    const rw = W - rx - 16;
    const items: { label: string; desc: string; color: number; go: () => void; badge?: string }[] = [
      { label: 'DUE GIOCATORI', desc: 'Sfida un amico sullo stesso telefono', color: 0x2f8be0, badge: '1 VS 1', go: () => this.open('setup', { mode: 'duo' }) },
      { label: 'RIGORI 1 VS 1', desc: 'Chi para sceglie il tuffo di nascosto, poi passa il telefono', color: 0xd07a2f, badge: 'NUOVO', go: () => this.duoPenalties() },
      { label: 'CODICE SQUADRA', desc: 'Condividi la tua squadra con un codice o un QR', color: 0x2f9a8a, go: () => openCodiceSquadra(() => this.rebuild()) },
    ];
    items.forEach((it, i) => {
      const y = 62 + i * 54;
      button(this, rx + rw / 2, y, rw, 28, it.label, it.go, { color: it.color, size: 7, badge: it.badge });
      txt(this, rx + rw / 2, y + 22, it.desc, 6, '#8a8fb0', { wordWrap: { width: rw }, align: 'center' });
    });

    button(this, 64, H - 26, 96, 26, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    txt(this, W - 16, H - 26, `${progressOf().coins} MONETE`, 6, '#ffd23f').setOrigin(1, 0.5);
    void COLORS;
  }

  private open(key: string, data?: object) {
    if (isTouch()) goFullscreen();
    sfx.unlock();
    this.scene.launch(key, data);
    this.scene.stop();
  }

  private duoPenalties() {
    const sv = load();
    const home = teamById(sv.settings.homeTeam);
    const others = TEAMS.filter((t) => t.id !== home.id);
    const away = fixKits(home, others[Math.floor(Math.random() * others.length)]);
    this.open('penalties', { standalone: { home, away, difficulty: 'normale', duo: true } });
  }

  private playStrana() {
    const sv = load();
    const home = teamById(sv.settings.homeTeam);
    const td = stranaFor(undefined, home.id);
    save((d) => (d.strana = stranaState(d.strana)));
    const r = td.rule;
    const launch: MatchLaunch = {
      mode: 'sfida',
      hudGoal: r.name,
      startScore: r.startScore,
      superStart: r.superStart,
      modeData: { day: td.day, rule: r.id },
      config: {
        home,
        away: fixKits(home, td.opp),
        pitch: td.pitch,
        difficulty: (sv.settings.difficulty as 'facile' | 'normale' | 'difficile') ?? 'normale',
        durationSec: r.durationSec ?? 150,
        powerUps: true,
        goldenGoal: true,
        humanTeam: 0,
        weather: td.weather,
        night: td.night,
        mods: r.mods,
      },
    };
    sfx.unlock();
    if (isTouch()) goFullscreen();
    startMatch(this, launch);
  }
}
