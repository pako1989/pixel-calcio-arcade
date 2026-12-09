import Phaser from 'phaser';
import { arrow, button, COLORS, panel, shadowTxt, txt, type Button } from '../ui/ui';
import { load, save } from '../save/storage';
import { frameIndex, HAIR, makePlayerSheet, SKIN } from '../gfx/sprites';
import type { Difficulty } from '../sim/types';
import {
  ATTRS, clubById, GOAL_TEXT, heroDef, HERO_NAMES, HERO_NUMBERS, MAX_LEVEL, newCareer, PERKS, STORY,
  teamsFor, type CareerControl, type CareerState, type Hero,
} from '../modes/career';
import { PITCHES } from '../data/pitches';
import { backToMenu, backToScene } from './demo';
import { askName } from '../ui/nameInput';
import { sfx } from '../audio/sfx';
import { teamById } from '../data/teams';
import {
  avgVote, isBench, maxLevelFor, newPro, opponentOf, position, proBefore, proPitch, proRetireLines, proTeams, PRO_ROUNDS, RETIRE_AGE, LAST_AGE,
  retire, signOffer, statusOf, ensureVita, haggleOffers, skipLines, skipRound,
} from '../modes/pro';
import { canRush, fitnessOf, FIT_TIRED, INJURY_LABEL, physio, physioCost, RELAPSE } from '../modes/proVita';
import { cabinetOverlay, choiceOverlay, fameRow, fitRow, newsOverlay, rivalsOverlay, tableOverlay, talkOverlay, trustRow } from './careerUi';
import { progressOf } from '../save/storage';

const DIFFS: Difficulty[] = ['facile', 'normale', 'difficile'];
const STYLE_NAMES = ['CORTI', 'CIUFFO', 'LUNGHI', 'RASATI'];

/** "Diventa un mito": creazione del campione e pagina della carriera. */
export class CareerScene extends Phaser.Scene {
  private draft!: Hero;
  private diff: Difficulty = 'facile';
  private control: CareerControl = 'solo';
  private confirmReset = false;

  constructor() {
    super('career');
  }

  create() {
    this.draft = {
      name: HERO_NAMES[Math.floor(Math.random() * HERO_NAMES.length)],
      number: 10,
      look: { skin: Math.floor(Math.random() * SKIN.length), hair: Math.floor(Math.random() * 5), hairStyle: 0 },
    };
    const d = load().settings.difficulty as Difficulty;
    this.diff = DIFFS.includes(d) ? d : 'facile';
    this.confirmReset = false;
    this.cameras.main.fadeIn(200, 10, 8, 20);
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build() {
    this.children.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    this.add.rectangle(0, 0, W, H, 0x0d0a1a, 0.84).setOrigin(0).setInteractive();
    const c = load().career;
    if (!c) this.buildCreate(W, H);
    else this.buildHub(c, W, H);
  }

  // ---------- creazione ----------
  private buildCreate(W: number, H: number) {
    shadowTxt(this, W / 2, 18, 'CREA IL TUO CAMPIONE', 16, '#ffd23f');
    txt(this, W / 2, 38, 'Dal campetto di quartiere alla finale di Coppa.', 6, '#d8dcf0');

    // anteprima
    const px = W / 2 - 150;
    const g = this.add.graphics();
    panel(g, px - 70, 56, 140, 200, 0x1b1d2e, 0x2e3250, 0.92);
    const fake: CareerState = newCareer(this.draft, this.diff);
    const team = clubById('rione', this.draft.name);
    makePlayerSheet(this, 'hero_prev', team, heroDef(fake));
    const img = this.add.image(px, 200, 'hero_prev', frameIndex('down', 'idle')).setScale(5).setOrigin(0.5, 1);
    this.tweens.add({ targets: img, y: 196, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    txt(this, px, 222, this.draft.name.toUpperCase(), 8, '#ffffff');
    txt(this, px, 238, `N. ${this.draft.number}  ·  ATTACCANTE`, 6, '#8a8fb0');

    // opzioni
    const rx = W / 2 + 70;
    const row = (y: number, label: string, value: string, change: (d: -1 | 1) => void) => {
      txt(this, rx - 120, y, label, 6, '#8a8fb0').setOrigin(0, 0.5);
      txt(this, rx + 30, y, value, 8, '#ffffff');
      arrow(this, rx - 30, y, -1, () => {
        change(-1);
        sfx.select();
        this.build();
      });
      arrow(this, rx + 90, y, 1, () => {
        change(1);
        sfx.select();
        this.build();
      });
    };
    txt(this, rx - 120, 70, 'NOME', 6, '#8a8fb0').setOrigin(0, 0.5);
    button(this, rx + 30, 70, 140, 22, this.draft.name.toUpperCase(), () => {
      askName(this.draft.name).then((n) => {
        if (n) this.draft.name = n;
        if (this.scene.isActive()) this.build();
      });
    }, { size: 8, color: 0x2f6fd0 });
    const cyc = (v: number, n: number, d: number) => (v + d + n) % n;
    const L = this.draft.look;
    row(102, 'PELLE', `${L.skin + 1}/${SKIN.length}`, (d) => (L.skin = cyc(L.skin, SKIN.length, d)));
    row(132, 'CAPELLI', `${L.hair + 1}/${HAIR.length}`, (d) => (L.hair = cyc(L.hair, HAIR.length, d)));
    row(162, 'TAGLIO', STYLE_NAMES[L.hairStyle], (d) => (L.hairStyle = cyc(L.hairStyle, STYLE_NAMES.length, d)));
    row(192, 'NUMERO', String(this.draft.number), (d) => {
      const i = HERO_NUMBERS.indexOf(this.draft.number);
      this.draft.number = HERO_NUMBERS[cyc(Math.max(0, i), HERO_NUMBERS.length, d)];
    });
    txt(this, rx - 120, 226, 'CPU', 6, '#8a8fb0').setOrigin(0, 0.5);
    const bs: Button[] = [];
    DIFFS.forEach((d, i) => {
      const b = button(this, rx - 48 + i * 70, 226, 64, 20, d.toUpperCase(), () => {
        this.diff = d;
        bs.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(d === this.diff);
      bs.push(b);
    });

    txt(this, rx - 120, 256, 'CONTROLLI', 6, '#8a8fb0').setOrigin(0, 0.5);
    const cs: Button[] = [];
    (['solo', 'squadra'] as const).forEach((k, i) => {
      const b = button(this, rx - 13 + i * 105, 256, 99, 20, k === 'solo' ? 'SOLO IL MIO' : 'TUTTA LA SQUADRA', () => {
        this.control = k;
        cs.forEach((x, j) => x.setSelected(j === i));
      }, { size: 6 });
      b.setSelected(k === this.control);
      cs.push(b);
    });
    txt(this, rx + 40, 276, this.control === 'solo' ? 'Solo il tuo campione: PASSA senza palla la chiede.' : 'Controlli tutta la squadra e cambi giocatore.', 6, '#5a5f80');

    button(this, 64, H - 28, 96, 28, 'INDIETRO', () => backToMenu(this), { color: 0x3a3d55 });
    const go = button(this, W - 110, H - 30, 190, 34, 'INIZIA LA STORIA', () => {
      const c = newCareer({ ...this.draft, look: { ...this.draft.look } }, this.diff, this.control);
      save((s) => (s.career = c));
      sfx.select();
      backToScene(this, 'story', { lines: STORY[0].before, step: 0, then: 'match' });
    }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
    this.tweens.add({ targets: go.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ---------- pagina della carriera ----------
  private buildHub(c: CareerState, W: number, H: number) {
    const step = STORY[c.step];
    if (c.pro && (!c.pro.rival || c.pro.fitness === undefined)) save((s) => s.career?.pro && ensureVita(s.career));
    const pro = c.pro;
    const mine = pro ? proTeams(c, pro).mine : teamsFor(c, step).mine;
    const maxLv = maxLevelFor(c);
    const g = this.add.graphics();

    // scheda del giocatore
    const lw = Math.min(250, W / 2 - 24);
    const lx = 16;
    panel(g, lx, 12, lw, 288, 0x1b1d2e, COLORS.accent, 0.94);
    makePlayerSheet(this, 'hero_hub', mine, heroDef(c));
    this.add.image(lx + 40, 82, 'hero_hub', frameIndex('down', c.finished ? 'celebrate' : 'idle')).setScale(3).setOrigin(0.5, 1);
    txt(this, lx + 76, 30, c.hero.name.toUpperCase(), 8, '#ffd23f').setOrigin(0, 0.5);
    txt(this, lx + 76, 46, `N. ${c.hero.number} · ${mine.short}`, 6, '#d8dcf0').setOrigin(0, 0.5);
    const votes = pro ? pro.votes : c.votes ?? [];
    txt(this, lx + 76, 60, `${c.apps} partite · ${c.goals} gol${votes.length ? ` · media ${avgVote(votes)}` : ''}`, 6, '#8a8fb0').setOrigin(0, 0.5);
    g.fillStyle(mine.colors.shirt).fillRect(lx + 76, 70, 10, 6);
    g.fillStyle(mine.colors.shirt2).fillRect(lx + 86, 70, 10, 6);
    txt(this, lx + 102, 73, mine.name, 6, '#8a8fb0').setOrigin(0, 0.5);

    txt(this, lx + 12, 100, 'ABILITÀ', 6, '#8a8fb0').setOrigin(0, 0.5);
    const pts = txt(this, lx + lw - 12, 100, `PUNTI: ${c.points}`, 6, c.points > 0 ? '#ffd23f' : '#5a5f80').setOrigin(1, 0.5);
    if (c.points > 0) this.tweens.add({ targets: pts, alpha: 0.4, duration: 500, yoyo: true, repeat: -1 });
    ATTRS.forEach((a, i) => {
      const y = pro ? 116 + i * 21 : 120 + i * 24;
      txt(this, lx + 12, y, a.label, 6, '#ffffff').setOrigin(0, 0.5);
      const bx = lx + 92;
      const lv = c.attrs[a.id];
      const cw = maxLv > MAX_LEVEL ? 13 : 20;
      for (let k = 0; k < maxLv; k++) {
        g.fillStyle(0x1a1222).fillRect(bx + k * cw - 1, y - 5, cw - 2, 10);
        g.fillStyle(k < lv ? (k >= MAX_LEVEL ? 0xff7ab8 : COLORS.accent) : 0x2e3250).fillRect(bx + k * cw, y - 4, cw - 4, 8);
      }
      if (c.points > 0 && lv < maxLv) {
        button(this, lx + lw - 18, y, 20, 18, '+', () => {
          save((s) => {
            if (!s.career || s.career.points <= 0 || s.career.attrs[a.id] >= maxLevelFor(s.career)) return;
            s.career.points--;
            s.career.attrs[a.id]++;
          });
          sfx.select();
          this.build();
        }, { size: 8, color: 0x2f9a50 });
      }
    });
    trustRow(this, g, lx + 12, pro ? 222 : 236, lw - 24, c);
    if (pro) fameRow(this, g, lx + 12, 240, lw - 24, pro);
    if (pro) fitRow(this, g, lx + 12, 258, lw - 24, pro);
    const perkY = pro ? 278 : 256;
    txt(this, lx + 12, perkY, 'SPECIALI', 6, '#8a8fb0').setOrigin(0, 0.5);
    (['bomber', 'leader'] as const).forEach((p, i) => {
      const has = c.perks.includes(p);
      if (pro) {
        g.fillStyle(has ? 0xff7ab8 : 0x2e3250).fillRect(lx + 70 + i * 90, perkY - 4, 8, 8);
        txt(this, lx + 82 + i * 90, perkY, has ? PERKS[p].name.split(' ').pop()! : '???', 6, has ? '#ffffff' : '#5a5f80').setOrigin(0, 0.5);
        return;
      }
      const y = 270 + i * 16;
      g.fillStyle(has ? 0xff7ab8 : 0x2e3250).fillRect(lx + 12, y - 4, 8, 8);
      txt(this, lx + 26, y, has ? `${PERKS[p].name}: ${PERKS[p].desc}` : '??? (si sblocca nella storia)', 6, has ? '#ffffff' : '#5a5f80', { wordWrap: { width: lw - 36 } }).setOrigin(0, 0.5);
    });

    // prossima partita
    const rx = lx + lw + 16;
    const rw = W - rx - 16;
    const rcx = rx + rw / 2;
    panel(g, rx, 12, rw, 248, 0x1b1d2e, 0x3fd0ff, 0.94);
    // giornale, classifica e bacheca
    const extra: [string, () => void][] = [['GIORNALE', () => newsOverlay(this, c)]];
    if (pro) extra.push(['CLASSIFICA', () => tableOverlay(this, pro)], ['RIVALI', () => rivalsOverlay(this, c)], ['BACHECA', () => cabinetOverlay(this, c)]);
    extra.forEach(([label, fn], i) => {
      const bw = Math.min(100, (rw - 8) / extra.length - 6);
      const bx = rcx + (i - (extra.length - 1) / 2) * (bw + 8);
      button(this, bx, 280, bw, 22, label, () => {
        sfx.select();
        fn();
      }, { size: 6, color: i === 0 ? 0x6a4a2a : 0x2e3250, badge: i === 0 && c.news?.length ? 'NEW' : undefined });
    });
    if (pro) this.buildProPanel(c, rx, rw, g);
    else if (c.finished) {
      shadowTxt(this, rcx, 44, 'LEGGENDA', 16, '#ffd23f');
      txt(this, rcx, 70, 'Hai vinto la Coppa con le Rondini FC!', 6, '#ffffff', { wordWrap: { width: rw - 20 }, align: 'center' });
      txt(this, rcx, 100, `Partite: ${c.apps}`, 8, '#d8dcf0');
      txt(this, rcx, 120, `Gol: ${c.goals}`, 8, '#d8dcf0');
      txt(this, rcx, 140, `Vittorie: ${c.wins}`, 8, '#d8dcf0');
      txt(this, rcx, 164, 'La storia continua: stagioni, mercato,', 6, '#8a8fb0');
      txt(this, rcx, 178, 'Nazionale... fino a diventare un MITO.', 6, '#8a8fb0');
      const goPro = button(this, rcx, 208, Math.min(200, rw - 20), 28, 'CARRIERA DA PRO', () => {
        save((s) => {
          if (s.career && !s.career.pro) s.career.pro = newPro(s.career);
        });
        sfx.select();
        this.build();
      }, { size: 8, color: COLORS.good, textColor: '#1a1222' });
      this.tweens.add({ targets: goPro.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      button(this, rcx, 242, Math.min(200, rw - 20), 22, 'RIGUARDA IL FINALE', () => {
        backToScene(this, 'story', { lines: STORY[STORY.length - 1].win, step: STORY.length - 1, then: 'career' });
      }, { size: 6, color: 0x8a3fd0 });
    } else {
      const { opp } = teamsFor(c, step);
      txt(this, rcx, 28, `${step.chapter} · ${c.step + 1}/${STORY.length}`, 6, '#8a8fb0');
      shadowTxt(this, rcx, 48, step.title, step.title.length > 14 ? 8 : 16, '#ffffff');
      txt(this, rcx, 70, step.place, 6, '#3fd0ff');
      // squadre
      const drawTeam = (x: number, t: typeof mine, label: string) => {
        g.fillStyle(0x1a1222).fillRect(x - 13, 86, 26, 26);
        g.fillStyle(t.colors.shirt).fillRect(x - 11, 88, 22, 22);
        g.fillStyle(t.colors.shirt2).fillRect(x - 3, 88, 6, 22);
        txt(this, x, 122, label, 6, '#ffffff');
      };
      drawTeam(rcx - 60, mine, mine.short);
      txt(this, rcx, 99, 'VS', 8, '#ffd23f');
      drawTeam(rcx + 60, opp, opp.short);
      txt(this, rcx, 138, opp.name, 6, '#d8dcf0');
      txt(this, rcx, 158, `Campo: ${PITCHES[step.pitch].name}`, 6, '#8a8fb0');
      g.fillStyle(0x0d0a1a, 0.8).fillRect(rx + 10, 172, rw - 20, 34);
      txt(this, rcx, 182, 'OBIETTIVO', 6, '#5be37d');
      txt(this, rcx, 196, GOAL_TEXT[step.goal], 6, '#ffffff', { wordWrap: { width: rw - 28 }, align: 'center' });
      if (step.rival) txt(this, rcx, 220, 'In campo c\'è il tuo rivale Rocco!', 6, '#ff9a9a');
      const play = button(this, rcx, 244, Math.min(170, rw - 20), 28, 'GIOCA', () => {
        sfx.select();
        backToScene(this, 'story', { lines: step.before, step: c.step, then: 'match' });
      }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
      this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    button(this, 64, H - 24, 96, 26, 'MENU', () => backToMenu(this), { color: 0x3a3d55 });
    const solo = c.control !== 'squadra';
    button(this, W / 2 - (W < 640 ? 18 : 0), H - 24, 150, 26, solo ? 'GIOCHI: SOLO TU' : 'GIOCHI: SQUADRA', () => {
      save((s) => {
        if (s.career) s.career.control = s.career.control === 'squadra' ? 'solo' : 'squadra';
      });
      sfx.select();
      this.build();
    }, { size: 6, color: solo ? 0x8a3fd0 : 0x2f6fd0 });
    button(this, W - 80, H - 24, 132, 26, this.confirmReset ? 'SICURO?' : 'NUOVA CARRIERA', () => {
      if (!this.confirmReset) {
        this.confirmReset = true;
        this.build();
        return;
      }
      this.confirmReset = false;
      save((s) => delete s.career);
      this.build();
    }, { size: 6, color: this.confirmReset ? 0x8a3040 : 0x3a3d55 });
    if (c.talk) talkOverlay(this, c, () => this.build());
    else if (c.pro?.choice && c.pro.phase === 'league') choiceOverlay(this, c, () => this.build());
  }

  // ---------- carriera da professionista ----------
  private buildProPanel(c: CareerState, rx: number, rw: number, g: Phaser.GameObjects.Graphics) {
    const p = c.pro!;
    const rcx = rx + rw / 2;
    const st = statusOf(p.reputation);
    txt(this, rcx, 26, `STAGIONE ${p.season} · ${p.age} ANNI · ${st.name}`, 6, st.color);
    if (p.phase === 'retired') {
      shadowTxt(this, rcx, 56, p.reputation >= 100 ? 'MITO' : 'FINE CARRIERA', 16, '#ffd23f');
      const lines = [
        `${p.log.length} stagioni · ${c.apps} partite · ${c.goals} gol`,
        `Scudetti ${p.cabinet.scudetti} · Palloni d'oro ${p.cabinet.pallone}`,
        `Capocannoniere ${p.cabinet.cannoniere} volte · Nazioni ${p.cabinet.nazionale}`,
        p.reputation >= 100 ? 'Il tuo nome è nella leggenda.' : 'Puoi ricominciare con un nuovo campione',
        p.reputation >= 100 ? '' : 'e puntare a diventare un MITO.',
      ];
      lines.forEach((l, i) => txt(this, rcx, 92 + i * 18, l, 6, i < 3 ? '#ffffff' : '#8a8fb0'));
      button(this, rcx, 232, Math.min(200, rw - 20), 26, 'RIVIVI L\'ADDIO', () => {
        backToScene(this, 'story', { lines: proRetireLines(c), step: 0, then: 'career', saga: 'pro' });
      }, { size: 6, color: 0x8a3fd0 });
      return;
    }
    if (p.phase === 'offers') {
      shadowTxt(this, rcx, 46, 'MERCATO', 16, '#ffffff');
      const last = p.log[p.log.length - 1];
      if (last) txt(this, rcx, 66, `Stagione chiusa al ${last.pos}° posto · ${last.goals} gol · media ${last.avg}`, 6, '#8a8fb0');
      const forced = p.age >= LAST_AGE;
      if (!forced) {
        const many = p.offers.length > 3;
        p.offers.forEach((o, i) => {
          const y = (many ? 90 : 96) + i * (many ? 33 : 42);
          const t = teamById(o.club);
          const bw = rw - 20;
          const b = button(this, rcx, y, bw, many ? 30 : 36, '', () => {
            save((s) => {
              if (s.career?.pro?.phase === 'offers') signOffer(s.career, o);
            });
            sfx.fanfare();
            this.build();
          }, { color: o.renew ? 0x2e3250 : 0x24405a });
          const lx = -bw / 2 + 10;
          const sw = this.add.graphics();
          sw.fillStyle(0x1a1222).fillRect(lx - 1, -11, 18, 18);
          sw.fillStyle(t.colors.shirt).fillRect(lx, -10, 16, 16);
          sw.fillStyle(t.colors.shirt2).fillRect(lx + 6, -10, 4, 16);
          b.c.add(sw);
          const tag = o.renew ? ((p.loyalty ?? 0) >= 2 ? 'RINNOVO BANDIERA · ' : 'RINNOVO · ') : o.withRival ? `CON ${p.rival?.name.toUpperCase()} · ` : '';
          b.c.add(txt(this, lx + 24, -7, tag + t.name + ` · ${t.stars} stelle`, 6, o.withRival ? '#5be37d' : '#ffffff').setOrigin(0, 0.5));
          const bonus = o.goalBonus ? ` · +${o.goalBonus} a gol` : '';
          b.c.add(txt(this, lx + 24, 7, `${o.salary} monete a partita${bonus} · ${o.role === 'titolare' ? 'titolare' : 'posto da conquistare'}`, 6, o.role === 'titolare' ? '#5be37d' : '#ffd23f').setOrigin(0, 0.5));
        });
      } else {
        txt(this, rcx, 130, `${p.age} anni: è arrivato il momento.`, 8, '#ffffff');
      }
      const canHaggle = !forced && !p.haggled;
      if (canHaggle) {
        const hx = p.age >= RETIRE_AGE ? rcx - Math.min(100, rw / 4) : rcx;
        button(this, hx, 234, Math.min(170, rw / 2 - 12), 24, 'FAI TRATTARE MAX', () => {
          let text = '';
          save((s) => {
            if (s.career?.pro) text = haggleOffers(s.career);
          });
          sfx.select();
          backToScene(this, 'story', { lines: [{ who: 'max', text: 'Lascia fare a me. Due telefonate e torno.' }, { who: 'max', text }], step: 0, then: 'career', saga: 'pro' });
        }, { size: 6, color: 0x6a4a2a });
      }
      if (p.age >= RETIRE_AGE) {
        button(this, canHaggle ? rcx + Math.min(100, rw / 4) : rcx, 234, canHaggle ? Math.min(170, rw / 2 - 12) : Math.min(200, rw - 20), 24, 'RITIRATI', () => {
          save((s) => s.career && retire(s.career));
          backToScene(this, 'story', { lines: proRetireLines(c), step: 0, then: 'career', saga: 'pro' });
        }, { size: 6, color: forced ? COLORS.good : 0x8a3040, textColor: forced ? '#1a1222' : '#ffffff' });
      } else if (!canHaggle) {
        txt(this, rcx, 234, 'Scegli dove giocare la prossima stagione.', 6, '#5a5f80');
      }
      return;
    }
    const nat = p.phase === 'nazionale';
    if (!nat && p.injury) {
      this.buildInfirmary(c, rx, rw, g);
      return;
    }
    const { mine, opp } = proTeams(c, p);
    shadowTxt(this, rcx, 46, nat ? 'FINALE DELLE NAZIONI' : `GIORNATA ${p.round + 1}/${PRO_ROUNDS}`, 8, nat ? '#ffd23f' : '#ffffff');
    txt(this, rcx, 64, nat ? 'Sei stato convocato in Nazionale!' : `${position(p)}° in classifica · ${p.goals} gol in stagione`, 6, '#3fd0ff');
    const drawTeam = (x: number, t: typeof mine) => {
      g.fillStyle(0x1a1222).fillRect(x - 13, 80, 26, 26);
      g.fillStyle(t.colors.shirt).fillRect(x - 11, 82, 22, 22);
      g.fillStyle(t.colors.shirt2).fillRect(x - 3, 82, 6, 22);
      txt(this, x, 116, t.short, 6, '#ffffff');
    };
    drawTeam(rcx - 60, mine);
    txt(this, rcx, 93, 'VS', 8, '#ffd23f');
    drawTeam(rcx + 60, opp);
    txt(this, rcx, 132, opp.name, 6, '#d8dcf0');
    txt(this, rcx, 148, `Campo: ${proPitch(p).name}`, 6, '#8a8fb0');
    const bench = !nat && isBench(c);
    g.fillStyle(0x0d0a1a, 0.8).fillRect(rx + 10, 160, rw - 20, 34);
    txt(this, rcx, 170, bench ? 'PARTI DALLA PANCHINA' : nat ? 'PARTITA SECCA' : 'TITOLARE', 6, bench ? '#ff9a9a' : '#5be37d');
    txt(this, rcx, 184, bench ? 'Entri a metà partita: alza i voti per riprenderti il posto' : nat ? 'Pareggio: golden gol' : 'Voto alto = più fiducia, fama e offerte', 6, '#ffffff', { wordWrap: { width: rw - 28 }, align: 'center' });
    const rv = p.rival;
    if (rv && opponentOf(p) === rv.club && rv.club !== p.club && !nat) txt(this, rcx, 206, `Di fronte c'è il tuo rivale ${rv.name}!`, 6, '#ff9a9a');
    else if (opponentOf(p) === p.rocco && p.club !== p.rocco && !nat) txt(this, rcx, 206, 'Di fronte c\'è Rocco Ferraro!', 6, '#ff9a9a');
    const tired = !nat && fitnessOf(p) < FIT_TIRED;
    if (tired) {
      button(this, rcx + Math.min(85, rw / 4 + 10), 234, Math.min(150, rw / 2 - 14), 24, 'TURNO DI RIPOSO', () => this.skip(), { size: 6, color: 0x2e6a5a });
    }
    const play = button(this, tired ? rcx - Math.min(85, rw / 4 + 10) : rcx, 234, tired ? Math.min(150, rw / 2 - 14) : Math.min(170, rw - 20), 28, 'GIOCA', () => {
      sfx.select();
      let lines: ReturnType<typeof proBefore> = [];
      save((s) => {
        if (s.career?.pro) lines = proBefore(s.career);
      });
      backToScene(this, 'story', { lines, step: 0, then: 'match', saga: 'pro' });
    }, { color: COLORS.good, size: 8, textColor: '#1a1222' });
    this.tweens.add({ targets: play.c, scale: 1.05, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Salti la giornata: la squadra gioca senza di te. */
  private skip() {
    sfx.select();
    let lines: ReturnType<typeof proBefore> = [];
    save((s) => {
      const cc = s.career;
      if (!cc?.pro || cc.pro.phase !== 'league') return;
      lines = skipLines(cc, skipRound(cc));
    });
    if (lines.length) backToScene(this, 'story', { lines, step: 0, then: 'career', saga: 'pro' });
    else this.build();
  }

  /** Infermeria: riposo, fisioterapia o giocare stringendo i denti. */
  private buildInfirmary(c: CareerState, rx: number, rw: number, g: Phaser.GameObjects.Graphics) {
    const p = c.pro!;
    const inj = p.injury!;
    const rcx = rx + rw / 2;
    shadowTxt(this, rcx, 46, 'INFERMERIA', 16, '#ff5a5a');
    txt(this, rcx, 66, `GIORNATA ${p.round + 1}/${PRO_ROUNDS} · ${position(p)}° in classifica`, 6, '#8a8fb0');
    g.fillStyle(0x0d0a1a, 0.8).fillRect(rx + 10, 78, rw - 20, 56);
    txt(this, rcx, 88, INJURY_LABEL[inj.kind], 6, inj.kind === 'grave' ? '#ff5a5a' : '#ff9a9a');
    txt(this, rcx, 104, inj.name, 8, '#ffffff');
    txt(this, rcx, 122, `Fuori ancora ${inj.left} giornat${inj.left > 1 ? 'e' : 'a'}`, 6, '#ffd23f');
    const coins = progressOf().coins;
    const cost = physioCost(inj);
    const bw = Math.min(260, rw - 20);
    button(this, rcx, 152, bw, 24, 'RIPOSA (SALTI LA GIORNATA)', () => this.skip(), { size: 6, color: 0x2e6a5a });
    const ph = button(this, rcx, 182, bw, 24, inj.physio ? 'FISIOTERAPIA GIÀ FATTA' : `FISIOTERAPIA (-1 GIORNATA, ${cost} MONETE)`, () => {
      save((s) => {
        const pp = s.career?.pro;
        if (!pp?.injury || pp.injury.physio || progressOf().coins < cost) return;
        progressOf().coins -= cost;
        physio(pp);
      });
      sfx.select();
      this.build();
    }, { size: 6, color: 0x2f6fd0 });
    if (inj.physio || coins < cost) ph.setEnabled(false);
    if (canRush(p)) {
      const play = button(this, rcx, 216, bw, 26, `GIOCA LO STESSO (RICADUTA ${Math.round(RELAPSE * 100)}%)`, () => {
        sfx.select();
        let lines: ReturnType<typeof proBefore> = [];
        save((s) => {
          if (s.career?.pro) lines = proBefore(s.career);
        });
        backToScene(this, 'story', { lines, step: 0, then: 'match', saga: 'pro' });
      }, { size: 6, color: 0x8a3040 });
      void play;
      txt(this, rcx, 240, 'Acciaccato sei più lento e tiri peggio.', 6, '#5a5f80');
    } else {
      txt(this, rcx, 220, 'Con un infortunio grave non si gioca.', 6, '#5a5f80');
      txt(this, rcx, 236, `Monete: ${coins}`, 6, '#ffd23f');
    }
  }
}
