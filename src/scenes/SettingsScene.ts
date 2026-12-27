import Phaser from 'phaser';
import { button, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { audioPrefs, load, save } from '../save/storage';
import { setUndici } from '../modes/undici';
import { sfx } from '../audio/sfx';
import { commentary } from '../audio/commentary';

type VolKey = 'music' | 'sfx' | 'crowd';

/** Impostazioni audio: si apre sopra il menu o sopra la pausa. */
export class SettingsScene extends Phaser.Scene {
  constructor() {
    super('settings');
  }

  create() {
    this.build();
    this.scale.on('resize', this.rebuild, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.rebuild, this));
  }

  private rebuild() {
    this.children.removeAll(true);
    this.build();
  }

  private apply() {
    sfx.setPrefs(audioPrefs());
  }

  private build() {
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, 0x0a0816, 0.82).setOrigin(0).setInteractive();
    const g = this.add.graphics();
    const pw = 380;
    const ph = 352;
    const px = W / 2 - pw / 2;
    const py = Math.max(4, H / 2 - ph / 2 - 4);
    panel(g, px, py, pw, ph, 0x1b1d2e, 0x2e3250, 0.97);
    shadowTxt(this, W / 2, py + 20, 'OPZIONI', 16, '#ffd23f');

    const rows: [VolKey, string, () => void][] = [
      ['music', 'MUSICA', () => undefined],
      ['sfx', 'EFFETTI', () => sfx.kick(0.7)],
      ['crowd', 'PUBBLICO', () => sfx.ooh()],
    ];
    let y = py + 47;
    for (const [k, label, test] of rows) {
      this.slider(px + 24, y, label, k, test);
      y += 21;
    }

    const s = load().settings;
    // quanti giocatori: vale per tutte le modalità che si giocano sul campo
    txt(this, px + 24, y, 'GIOCATORI', 6, '#ffd23f').setOrigin(0, 0.5);
    const pb: Button[] = [];
    (['5 CONTRO 5', '11 CONTRO 11'] as const).forEach((l, i) => {
      const b = button(this, px + 208 + i * 88, y, 82, 17, l, () => {
        save((d) => setUndici(d, i === 1));
        pb.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(i === (s.undici ? 1 : 0));
      pb.push(b);
    });
    txt(this, W / 2, y + 14, 'In tutte le modalità, dalla prossima partita', 6, '#8a8fb0');
    y += 28;

    txt(this, px + 24, y, 'TELECRONACA', 6, '#d8dcf0').setOrigin(0, 0.5);
    // due interruttori indipendenti: voce del telefono e cronaca scritta in alto a sinistra
    const vb = button(this, px + 196, y, 56, 17, 'VOCE', () => {
      const on = !load().settings.voice;
      save((d) => (d.settings.voice = on));
      this.apply();
      vb.setSelected(on);
      if (on) {
        commentary.unlock();
        setTimeout(() => commentary.say('goal', 'Pixel'), 150);
      } else commentary.stop();
      note.setVisible(on && !commentary.available);
    }, { size: 6 });
    vb.setSelected(s.voice);
    const cb = button(this, px + 258, y, 56, 17, 'SCRITTA', () => {
      const on = load().settings.cronaca === false;
      save((d) => (d.settings.cronaca = on));
      cb.setSelected(on);
    }, { size: 5 });
    cb.setSelected(s.cronaca !== false);
    const note = txt(this, W / 2, y + 14, 'Voce italiana non trovata su questo dispositivo', 6, '#ff9a5a').setVisible(s.voice && !commentary.available);
    y += 28;

    txt(this, px + 24, y, 'TUTTO L\'AUDIO', 6, '#d8dcf0').setOrigin(0, 0.5);
    const mb: Button[] = [];
    (['SÌ', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => (d.settings.muted = i === 1));
        this.apply();
        mb.forEach((x, j) => x.setSelected(j === i));
        if (i === 1) commentary.stop();
      }, { size: 6 });
      b.setSelected(i === 0 ? !s.muted : s.muted);
      mb.push(b);
    });
    y += 23;

    // regola di gioco: falli, cartellini e infortuni; oppure solo i rigori per le scivolate da dietro in area
    txt(this, px + 24, y, 'FALLI E RIGORI', 6, '#d8dcf0').setOrigin(0, 0.5);
    const fb: Button[] = [];
    const FOUL_NOTES = [
      'Gialli, rossi (30 s fuori), infortuni e rigori in area',
      'Solo rigori: fallo in area = tiro dal dischetto',
      'Niente falli e niente rigori in partita',
    ];
    const foulSel = () => (s.fouls ? 0 : s.penaltyKicks !== false ? 1 : 2);
    const fnote = txt(this, W / 2, y + 14, FOUL_NOTES[foulSel()], 6, '#8a8fb0').setDepth(1);
    (['SÌ', 'RIGORI', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 58 - 4, y, 54, 17, l, () => {
        save((d) => {
          d.settings.fouls = i === 0;
          d.settings.penaltyKicks = i !== 2;
        });
        fb.forEach((x, j) => x.setSelected(j === i));
        fnote.setText(FOUL_NOTES[i]);
      }, { size: i === 1 ? 5 : 6 });
      b.setSelected(i === foulSel());
      fb.push(b);
    });
    y += 28;

    // regole realistiche: la palla esce (rimesse, angoli, rinvii), spallate e punizioni; arcade = sponde
    txt(this, px + 24, y, 'REGOLE', 6, '#d8dcf0').setOrigin(0, 0.5);
    const RULE_NOTES = ['Rimesse, angoli, rinvii, spallate e punizioni', 'Arcade: sponde ovunque, la palla non esce mai'];
    const rnote = txt(this, W / 2, y + 14, RULE_NOTES[s.realRules !== false ? 0 : 1], 6, '#8a8fb0').setDepth(1);
    const rb: Button[] = [];
    (['REALI', 'ARCADE'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => {
          d.settings.realRules = i === 0;
          // le regole vere vogliono anche falli e cartellini
          if (i === 0) {
            d.settings.fouls = true;
            d.settings.penaltyKicks = true;
          }
        });
        rb.forEach((x, j) => x.setSelected(j === i));
        rnote.setText(RULE_NOTES[i]);
        if (i === 0) {
          fb.forEach((x, j) => x.setSelected(j === 0));
          fnote.setText(FOUL_NOTES[0]);
        }
      }, { size: i === 1 ? 5 : 6 });
      b.setSelected(i === 0 ? s.realRules !== false : s.realRules === false);
      rb.push(b);
    });
    y += 28;

    // supermosse stile anime
    txt(this, px + 24, y, 'SUPERMOSSE', 6, '#d8dcf0').setOrigin(0, 0.5);
    const sb: Button[] = [];
    (['SÌ', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => (d.settings.specials = i === 0));
        sb.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(i === 0 ? s.specials !== false : s.specials === false);
      sb.push(b);
    });
    txt(this, W / 2, y + 14, 'Tasto SUPER: tiri speciali, combo e parate a barra piena', 6, '#8a8fb0');
    y += 28;

    // intervallo con cambi
    txt(this, px + 24, y, 'INTERVALLO', 6, '#d8dcf0').setOrigin(0, 0.5);
    const hb: Button[] = [];
    (['SÌ', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => (d.settings.halftime = i === 0));
        hb.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(i === 0 ? s.halftime !== false : s.halftime === false);
      hb.push(b);
    });
    txt(this, W / 2, y + 14, 'A metà partita: cambi, modulo e tattica', 6, '#8a8fb0');
    y += 28;

    // stanchezza: chi corre tanto rallenta e rischia lo stiramento
    txt(this, px + 24, y, 'STANCHEZZA', 6, '#d8dcf0').setOrigin(0, 0.5);
    const tb: Button[] = [];
    (['SÌ', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => (d.settings.fatigue = i === 0));
        tb.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(i === 0 ? s.fatigue !== false : s.fatigue === false);
      tb.push(b);
    });
    txt(this, W / 2, y + 14, 'Fiato che cala, stiramenti e cambi dalla pausa', 6, '#8a8fb0');
    y += 28;

    // avversari che imparano: riconoscono le giocate ripetute
    txt(this, px + 24, y, 'CPU CHE IMPARA', 6, '#d8dcf0').setOrigin(0, 0.5);
    const ib: Button[] = [];
    (['SÌ', 'NO'] as const).forEach((l, i) => {
      const b = button(this, px + 196 + i * 62, y, 56, 17, l, () => {
        save((d) => {
          d.settings.impara = i === 0;
          // spenta: gli avversari dimenticano anche le partite passate
          if (i === 1) delete d.ricordi;
        });
        ib.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(i === 0 ? s.impara !== false : s.impara === false);
      ib.push(b);
    });
    txt(this, W / 2, y + 14, 'Se ripeti sempre la stessa giocata, te la chiudono', 6, '#8a8fb0');

    // grafica di tutte le partite: 2D, 3D arcade o 3D realistico (la modalità CALCIO 3D è sempre in 3D)
    const v3 = button(this, px + 64, py + 20, 112, 20, 'GRAFICA', () => {
      save((d) => {
        const s = d.settings;
        if (!s.view3d) (s.view3d = true), (s.real3d = false);
        else if (!s.real3d) s.real3d = true;
        else (s.view3d = false), (s.real3d = false);
      });
      draw3();
    }, { size: 5 });
    const draw3 = () => {
      const { view3d: on = false, real3d } = load().settings;
      v3.setLabel(!on ? 'GRAFICA: 2D' : real3d ? 'GRAFICA: 3D REALE' : 'GRAFICA: 3D');
      v3.setSelected(on);
    };
    draw3();

    button(this, px + pw - 46, py + 20, 72, 22, 'FATTO', () => this.scene.stop(), { color: 0x2f8be0, size: 6 });
  }

  private slider(x: number, y: number, label: string, key: VolKey, test: () => void) {
    txt(this, x, y, label, 6, '#d8dcf0').setOrigin(0, 0.5);
    const g = this.add.graphics();
    const bx = x + 118;
    const n = 10;
    const bw = 14;
    const val = () => Math.round(load().settings[key] * n);
    const pct = txt(this, bx + n * (bw + 2) + 44, y, '', 6, '#8a8fb0').setOrigin(1, 0.5);
    const draw = () => {
      g.clear();
      const v = val();
      for (let i = 0; i < n; i++) {
        const on = i < v;
        const h = 6 + i;
        g.fillStyle(0x1a1222).fillRect(bx + i * (bw + 2) - 1, y + 8 - h - 1, bw + 2, h + 2);
        g.fillStyle(on ? (i < 7 ? 0x5be37d : 0xffd23f) : 0x3a3d55).fillRect(bx + i * (bw + 2), y + 8 - h, bw, h);
      }
      pct.setText(v === 0 ? 'NO' : `${v * 10}%`);
    };
    const set = (v: number) => {
      v = Math.max(0, Math.min(n, v));
      save((d) => (d.settings[key] = v / n));
      this.apply();
      draw();
      test();
    };
    // zona toccabile sopra le barre: si può anche trascinare
    const zw = n * (bw + 2);
    const zone = this.add.zone(bx + zw / 2, y + 1, zw + 10, 26).setInteractive({ useHandCursor: true });
    const pick = (p: Phaser.Input.Pointer) => {
      const i = Math.floor((p.x - bx) / (bw + 2));
      const v = i < 0 ? 0 : Math.min(n, i + 1);
      if (v !== val()) set(v);
    };
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      sfx.unlock();
      pick(p);
    });
    zone.on('pointermove', (p: Phaser.Input.Pointer) => p.isDown && pick(p));
    button(this, bx - 18, y, 18, 18, '-', () => set(val() - 1), { size: 6 });
    draw();
  }
}
