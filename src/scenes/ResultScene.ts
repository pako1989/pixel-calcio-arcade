import Phaser from 'phaser';
import type { MatchOutcome } from '../modes/modes';
import { button, COLORS, panel, shadowTxt, txt } from '../ui/ui';
import { load, progressOf, save } from '../save/storage';
import { addMatchXp, coinsForMatch, GROWTH_MODES, levelOf, MAX_LEVEL, recordVs } from '../modes/progress';
import { applyDaily, DAILY_ALL_BONUS, dailyState, dailyText } from '../modes/daily';
import { addMatchTotals, checkTrophies, newTotals } from '../modes/trophies';
import { bestOnPitch, teamRatings } from '../modes/ratings';
import { backToMenu, backToScene, startMatch } from './demo';
import { applyUserResult, roundLabel, tournamentPrize } from '../modes/tournament';
import { applyCupResult, COMP_NAME, cupPrize, honourOf, koRoundName, PLACE_LABEL, teamName, userFixture, type CupComp } from '../modes/cups';
import { timeScale } from '../modes/undici';
import { checkObjective, missionReward, MISSIONS, objectiveText } from '../modes/missions';
import { applyCareerResult, PERKS, STORY } from '../modes/career';
import { applyProResult, proSeasonEnd } from '../modes/pro';
import { teamById } from '../data/teams';
import { applyMatch, cupDue, DIVISIONS, ensureManager, nextMatch } from '../modes/manager';
import { newAlbum, owned as ownedStickers, packsForMatch } from '../modes/album';
import { managerReportLines } from './ManagerScene';
import { applyConquistaResult, CITIES, CQ_GOAL_TEXT } from '../modes/conquista';
import { applySurvivalMatch, SURVIVAL_RULES } from '../modes/survival';
import { applyWorldTourResult, WORLD_STAGES, WT_GOAL_TEXT } from '../modes/worldTour';
import { applyStradaResult, respectOf, CAMPETTI, STRADA_GOAL_TEXT, STRADA_RULES, type StradaLine, type StradaMatchData } from '../modes/strada';
import { applyPortiereResult, CAPITOLI, guantiPresi, PORTIERE_GOAL_TEXT, replayPortiere, type PortiereMatchData } from '../modes/portiere';
import { today } from '../modes/daily';
import { sfx } from '../audio/sfx';
import { applyStrana, STRANE } from '../modes/strana';
import { music } from '../audio/music';

interface ReportLine {
  text: string;
  color?: string;
  ok?: boolean;
}

/** Riepilogo della modalità (torneo, missione, storia) mostrato al posto delle statistiche. */
interface ModeReport {
  title?: string;
  titleColor?: string;
  lines: ReportLine[];
  next: { label: string; go: (s: Phaser.Scene) => void };
  retry: boolean;
}

export class ResultScene extends Phaser.Scene {
  private data_!: MatchOutcome;
  private packs = 0;
  private coins = 0;
  /** Righe extra sotto il riquadro: livelli, abilità, rivalità. */
  private news: { text: string; color: string }[] = [];
  private trophyWon = false;
  private report?: ModeReport;
  constructor() {
    super('result');
  }
  init(d: MatchOutcome) {
    this.data_ = d;
    const r = d.result;
    const duo = d.launch.mode === 'duo';
    if (d.launch.config.humanTeam === 0 && !duo) {
      save((s) => {
        s.record.played++;
        s.record.goalsFor += r.score[0];
        s.record.goalsAgainst += r.score[1];
        if (r.score[0] > r.score[1]) s.record.won++;
        else if (r.score[0] < r.score[1]) s.record.lost++;
        else s.record.drawn++;
      });
      // pacchetti di figurine: uno per partita, uno in più se vinci
      const won = r.penalties ? r.penalties[0] > r.penalties[1] : r.score[0] > r.score[1];
      this.packs = packsForMatch(won);
      save((s) => {
        s.album = s.album ?? newAlbum();
        s.album.packs += this.packs;
      });
    } else {
      this.packs = 0;
      this.coins = 0;
      this.news = [];
    }
    this.report = this.makeReport(d);
    // dopo il resoconto della modalità (le coppe vinte contano per i trofei)
    if (d.launch.config.humanTeam === 0 && !duo) this.rewards(d, r.penalties ? r.penalties[0] > r.penalties[1] : r.score[0] > r.score[1]);
  }

  /** Monete, esperienza dei giocatori e rivalità. */
  private rewards(d: MatchOutcome, won: boolean) {
    const r = d.result;
    const cfg = d.launch.config;
    // ai rigori persi conta come pareggio
    const res: 'w' | 'd' | 'l' = won ? 'w' : r.score[0] === r.score[1] ? 'd' : 'l';
    this.news = [];
    const p = progressOf();
    let rival = false;
    if (GROWTH_MODES.includes(d.launch.mode)) {
      const vs = recordVs(p, cfg.away.id, res);
      rival = vs.wasRival;
      if (vs.wasRival && !vs.nowRival) this.news.push({ text: `Rivalità chiusa: ${cfg.away.name} non fa più paura!`, color: '#5be37d' });
      else if (!vs.wasRival && vs.nowRival) this.news.push({ text: `${cfg.away.name} è ora una tua RIVALE: battila per monete doppie`, color: '#ff5a5a' });
      const mine = r.scorers.filter((s) => s.team === 0).map((s) => s.name);
      const ups = addMatchXp(p, cfg.home, mine, won);
      for (const u of ups.slice(0, 2)) {
        this.news.push({ text: `${u.name} sale al livello ${u.level}${u.skill ? ` · nuova abilità: ${u.skill}` : ''}`, color: '#3fd0ff' });
      }
      if (ups.length > 2) this.news.push({ text: `...e altri ${ups.length - 2} giocatori crescono`, color: '#3fd0ff' });
    }
    this.coins = coinsForMatch(r.score[0], res, d.style ?? 0, rival);

    // migliore in campo
    const home = teamRatings(cfg.home, 0, d.tally, r);
    const best = bestOnPitch(home, teamRatings(cfg.away, 1, d.tally, r), r);
    this.news.unshift({ text: `Migliore in campo: ${best.name} (${best.vote})`, color: best.team === 0 ? '#ffd23f' : '#d8dcf0' });

    // sfide del giorno
    const daily = (p.daily = dailyState(p.daily));
    const doneBefore = daily.done.every(Boolean);
    const fresh = applyDaily(daily, d);
    const totals = (p.totals = p.totals ?? newTotals());
    for (const c of fresh) {
      this.coins += c.reward;
      totals.sfide++;
      this.news.push({ text: `Sfida completata: ${dailyText(c)}  +${c.reward}`, color: '#5be37d' });
    }
    if (!doneBefore && daily.done.every(Boolean)) {
      this.coins += DAILY_ALL_BONUS;
      this.news.push({ text: `Tutte le sfide di oggi!  +${DAILY_ALL_BONUS}`, color: '#5be37d' });
    }

    // trofei
    addMatchTotals(totals, d, rival && res === 'w');
    const have = (p.trophies = p.trophies ?? []);
    const sv = load();
    const newT = checkTrophies(have, {
      totals,
      cups: sv.trophies ?? 0,
      stickers: sv.album ? ownedStickers(sv.album) : 0,
      maxLevelPlayers: Object.values(p.xp).flat().filter((x) => levelOf(x) >= MAX_LEVEL).length,
      legend: sv.leggenda?.cleared ?? 0,
      survival: sv.survivalBest?.bestRound ?? 0,
      missions: Object.values(sv.missions?.done ?? {}).filter(Boolean).length,
      worldTour: sv.worldTour ? (sv.worldTour.finished ? WORLD_STAGES.length : sv.worldTour.step) : 0,
      strada: sv.strada ? respectOf(sv.strada) : 0,
      guanti: sv.portiere ? guantiPresi(sv.portiere) : 0,
      imbattutoPortiere: sv.portiere?.record ?? 0,
      campioni: sv.cupWins?.coppa ?? 0,
      mondiale: sv.cupWins?.mondiale ?? 0,
    });
    for (const t of newT) {
      this.coins += t.reward;
      this.news.push({ text: `TROFEO: ${t.name}  +${t.reward}`, color: '#ff7ab8' });
    }
    this.trophyWon = newT.length > 0;

    p.coins += this.coins;
    save();
  }

  /** Voti dei tuoi giocatori e migliore in campo. */
  private pagella(d: MatchOutcome): Phaser.GameObjects.Container {
    const W = this.scale.width;
    const cfg = d.launch.config;
    const side: 0 | 1 = cfg.humanTeam === 1 ? 1 : 0;
    const team = side === 0 ? cfg.home : cfg.away;
    const mine = teamRatings(team, side, d.tally, d.result);
    const other = teamRatings(side === 0 ? cfg.away : cfg.home, side === 0 ? 1 : 0, d.tally, d.result);
    const best = bestOnPitch(side === 0 ? mine : other, side === 0 ? other : mine, d.result);
    const c = this.add.container(0, 0).setDepth(8);
    const g = this.add.graphics();
    c.add(g);
    // con 11 giocatori la pagella diventa compatta: una riga ciascuno, senza note
    const compact = mine.length > 6;
    const rowH = compact ? 19 : 28;
    const top = compact ? 8 : 62;
    const ph = compact ? 40 + mine.length * rowH + 30 : 210;
    panel(g, W / 2 - 170, top, 340, ph, 0x241a36, 0x4a3a6a, 0.98);
    c.add(txt(this, W / 2, top + 14, `PAGELLA · ${team.name.toUpperCase()}`, 8, '#ffd23f'));
    const role = { GK: 'POR', DEF: 'DIF', MID: 'CEN', FWD: 'ATT' } as const;
    mine.forEach((r, i) => {
      const y = top + 38 + i * rowH;
      g.fillStyle(i % 2 ? 0x2a2040 : 0x30254a).fillRect(W / 2 - 160, y - rowH / 2 - 1, 320, rowH - 3);
      c.add(txt(this, W / 2 - 152, compact ? y : y - 4, `${role[r.role]} ${r.name}`, 6, '#ffffff').setOrigin(0, 0.5));
      if (!compact) c.add(txt(this, W / 2 - 152, y + 6, r.note || '-', 6, '#8a8fb0').setOrigin(0, 0.5));
      const col = r.vote >= 7.5 ? '#5be37d' : r.vote >= 6 ? '#ffffff' : '#ff9a9a';
      c.add(txt(this, W / 2 + 150, y, r.vote.toFixed(1).replace('.0', ''), compact ? 8 : 12, col).setOrigin(1, 0.5));
      if (best.team === side && best.idx === r.idx) c.add(txt(this, W / 2 + 84, y, 'MVP', 6, '#1a1222', { backgroundColor: '#ffd23f', padding: { x: 3, y: 2 } }));
    });
    if (best.team !== side) c.add(txt(this, W / 2, compact ? top + ph - 12 : 252, `Migliore in campo: ${best.name} (${best.vote}), avversario`, 6, '#d8dcf0'));
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 150 });
    return c;
  }

  /** Coppa dei Campioni e Mondiale: registra la partita, premi e albo d'oro a fine competizione. */
  private cupReport(comp: CupComp, d: MatchOutcome, key: string | undefined): ModeReport | undefined {
    const st = load().cups?.[comp];
    const fx = st && userFixture(st);
    if (!st || !fx || fx.key !== key) return undefined;
    const [a, b] = d.result.score;
    const label = fx.label;
    const step = applyCupResult(st, a, b, d.result.penalties, d.result.scorers);
    const done = st.phase === 'fine';
    const prize = done ? cupPrize(st) : undefined;
    save((s) => {
      s.cups = { ...(s.cups ?? {}), [comp]: st };
      if (!prize) return;
      progressOf().coins += prize.coins;
      s.cupHonours = [honourOf(st), ...(s.cupHonours ?? [])].slice(0, 40);
      if (prize.place === 'campione') {
        s.cupWins = { ...(s.cupWins ?? {}), [comp]: (s.cupWins?.[comp] ?? 0) + 1 };
        s.album = s.album ?? newAlbum();
        const packs = comp === 'mondiale' ? 5 : 4;
        s.album.packs += packs;
        this.packs += packs;
      }
    });
    const lines: ReportLine[] = [{ text: `${COMP_NAME[comp]} · ${label}`, color: '#8a8fb0' }];
    let title: string | undefined;
    const me = teamName(st.teamId);
    if (step === 'campione') {
      title = comp === 'mondiale' ? 'CAMPIONI DEL MONDO!' : 'CAMPIONI D\'EUROPA!';
      lines.push({ text: `${me} alza la coppa!`, color: '#ffd23f' }, { text: `Trofei in bacheca: ${load().cupWins?.[comp] ?? 1}`, color: '#ffffff' });
    } else if (step === 'giornata') {
      const nx = userFixture(st);
      lines.push({ text: nx ? `Prossima: ${teamName(nx.opp)}` : 'Girone in corso', color: '#d8dcf0' });
    } else if (step === 'qualificato') {
      title = st.phase === 'gironi' ? 'AL MONDIALE!' : 'GIRONE SUPERATO!';
      lines.push({ text: st.phase === 'gironi' ? 'Qualificazione conquistata: ora il sorteggio!' : `Avanti: ${koRoundName(st, 0)}`, color: '#5be37d' });
    } else if (step === 'avanti') {
      lines.push({ text: `Avanti: ${koRoundName(st, st.ko.results.length)}!`, color: '#5be37d' });
    } else if (step === 'finalina') {
      lines.push({ text: 'Fuori in semifinale. Resta la finale per il 3° posto!', color: '#ffb05a' });
    } else if (step === 'terzo') {
      title = 'BRONZO!';
      lines.push({ text: 'Terzo posto conquistato.', color: '#c08a5a' });
    } else if (step === 'secondo') {
      lines.push({ text: 'Finale persa: secondo posto.', color: '#d8dcf0' });
    } else {
      lines.push({ text: step === 'quarto' ? 'Quarto posto.' : 'Eliminato.', color: '#ff5a5a' });
      if (st.champion) lines.push({ text: `Il titolo va a: ${teamName(st.champion)}`, color: '#d8dcf0' });
    }
    if (st.news[0]) lines.push({ text: st.news[0], color: '#3fd0ff' });
    if (prize) lines.push({ text: `${PLACE_LABEL[prize.place]} · premio +${prize.coins} monete${prize.bootMine ? ' (Scarpa d\'oro!)' : ''}`, color: '#ffd23f' });
    return { title, titleColor: '#ffd23f', lines, retry: false, next: { label: 'TABELLONE', go: (s) => backToScene(s, comp) } };
  }

  private makeReport(d: MatchOutcome): ModeReport | undefined {
    const [a, b] = d.result.score;
    const md = (d.launch.modeData ?? {}) as { round?: number; mission?: string; step?: number; season?: number; week?: number; cup?: number; pro?: boolean; phase?: string };
    if (d.launch.mode === 'torneo') {
      const st = load().tournament;
      if (!st || st.round !== md.round) return undefined;
      const round = st.round;
      const roundName = roundLabel(st, round);
      const res = applyUserResult(st, a, b, d.result.goldenGoal, d.result.penalties, d.result.scorers);
      const prize = res !== 'avanti' ? tournamentPrize(st) : undefined;
      save((s) => {
        s.tournament = st;
        if (res === 'campione') {
          s.trophies = (s.trophies ?? 0) + 1;
          s.album = s.album ?? newAlbum();
          s.album.packs += 3;
          this.packs += 3;
        }
        if (prize) progressOf().coins += prize.coins;
      });
      const lines: ReportLine[] = [{ text: roundName, color: '#8a8fb0' }];
      let title: string | undefined;
      if (res === 'campione') {
        title = 'CAMPIONI!';
        lines.push({ text: 'Hai vinto la Coppa Pixel!', color: '#ffd23f' }, { text: `Coppe in bacheca: ${load().trophies ?? 1}`, color: '#ffffff' });
      } else if (res === 'avanti') {
        lines.push({ text: `Avanti: ${roundLabel(st, st.round)}!`, color: '#5be37d' });
      } else {
        lines.push({ text: 'Eliminato dalla coppa.', color: '#ff5a5a' });
        if (st.champion) lines.push({ text: `La coppa va a: ${teamById(st.champion).name}`, color: '#d8dcf0' });
      }
      if (prize) {
        lines.push({
          text: `Premio coppa: +${prize.coins} monete${prize.isTopScorer ? ' (Capocannoniere!)' : ''}`,
          color: '#ffd23f',
        });
      }
      return { title, titleColor: '#ffd23f', lines, retry: false, next: { label: 'TABELLONE', go: (s) => backToScene(s, 'tournament') } };
    }
    if (d.launch.mode === 'coppa' || d.launch.mode === 'mondiale') return this.cupReport(d.launch.mode, d, (md as { key?: string }).key);
    if (d.launch.mode === 'manager') {
      const m = load().manager && ensureManager(load().manager!);
      if (!m || m.season !== md.season || m.week !== md.week) return undefined;
      const isCup = cupDue(m);
      if ((md.cup ?? -1) !== (isCup ? m.cup!.round : -1)) return undefined;
      const label = `${nextMatch(m)?.label ?? ''} · ${isCup ? m.cup!.name : DIVISIONS[m.division].name}`;
      const mine = d.result.scorers.filter((s) => s.team === 0).map((s) => s.name);
      const pens = d.result.penalties ? d.result.penalties[0] > d.result.penalties[1] : undefined;
      const ap = applyMatch(m, a, b, mine, pens, d.launch.config.home.players.map((p) => p.name));
      save((s) => (s.manager = m));
      const rl = managerReportLines(m, ap, a, b);
      return {
        title: ap.cup ? rl[0].text : undefined,
        titleColor: rl[0].color,
        lines: [{ text: label, color: '#8a8fb0' }, ...rl.slice(1)],
        retry: false,
        next: { label: 'CLUB', go: (s) => backToScene(s, 'manager') },
      };
    }
    if (d.launch.mode === 'sfida') {
      const sd = d.launch.modeData as { day?: string; rule?: string } | undefined;
      const rule = STRANE.find((r) => r.id === sd?.rule);
      const pa = d.result.penalties ? a * 100 + d.result.penalties[0] : a;
      const pb = d.result.penalties ? b * 100 + d.result.penalties[1] : b;
      const won = pa > pb;
      let got = { coins: 0, first: false };
      save((s) => {
        s.strana = s.strana ?? { day: sd?.day ?? '', won: false, tries: 0, streak: 0, total: 0 };
        got = applyStrana(s.strana, won, sd?.day);
        if (got.coins) progressOf().coins += got.coins;
      });
      const st = load().strana!;
      const lines: ReportLine[] = [{ text: `REGOLA: ${rule?.name ?? '?'}`, color: '#ff7ab8' }];
      if (got.first) lines.push({ text: `Sfida del giorno vinta!  +${got.coins} monete`, color: '#5be37d' }, { text: `Serie: ${st.streak} giorn${st.streak === 1 ? 'o' : 'i'} di fila`, color: '#ffd23f' });
      else if (won) lines.push({ text: 'Vinta di nuovo! Il premio era già tuo oggi.', color: '#5be37d' });
      else lines.push({ text: 'Niente da fare... riprova, la regola resta fino a domani!', color: '#ff9a9a' });
      return { title: won ? 'SFIDA VINTA!' : undefined, titleColor: '#ff7ab8', lines, retry: true, next: { label: 'SALA GIOCHI', go: (s) => backToScene(s, 'extra') } };
    }
    if (d.launch.mode === 'missioni') {
      const m = MISSIONS.find((x) => x.id === md.mission);
      if (!m) return undefined;
      const checks = m.goals.map((g) => ({ text: objectiveText(g, timeScale(d.launch)), ok: checkObjective(g, d) }));
      const ok = checks.every((c) => c.ok);
      const wasDone = !!load().missions?.done?.[m.id];
      const bonus = ok && !wasDone ? missionReward(m) : 0;
      if (ok) save((s) => {
        s.missions = s.missions ?? { done: {} };
        s.missions.done[m.id] = true;
        if (bonus > 0) progressOf().coins += bonus;
      });
      const mLines: ReportLine[] = [{ text: m.title, color: '#3fd0ff' }, ...checks];
      if (bonus > 0) mLines.push({ text: `Premio prima vittoria: +${bonus} monete`, color: '#ffd23f' });
      return {
        title: ok ? 'MISSIONE COMPIUTA!' : 'MISSIONE FALLITA',
        titleColor: ok ? '#5be37d' : '#ff5a5a',
        lines: mLines,
        retry: true,
        next: { label: 'MISSIONI', go: (s) => backToScene(s, 'missions') },
      };
    }
    if (d.launch.mode === 'mito' && md.pro) {
      const c = load().career;
      const p = c?.pro;
      if (!c || !p || p.season !== md.season || p.round !== md.round || p.phase !== md.phase) return undefined;
      const nat = p.phase === 'nazionale';
      const rep = applyProResult(c, d);
      save((s) => {
        s.career = c;
        progressOf().coins += rep.salary;
      });
      const lines: ReportLine[] = [
        { text: nat ? 'FINALE DELLE NAZIONI' : `STAGIONE ${md.season} · GIORNATA ${md.round + 1}${rep.fromBench ? ' · DALLA PANCHINA' : ''}`, color: '#8a8fb0' },
        { text: `Voto di ${c.hero.name}: ${rep.vote}   ·   Gol: ${rep.goals}`, color: rep.vote >= 7 ? '#5be37d' : rep.vote < 6 ? '#ff9a9a' : '#ffffff' },
        { text: `Fiducia del mister ${rep.trust >= 0 ? '+' : ''}${rep.trust}   ·   Fama +${rep.rep}`, color: '#3fd0ff' },
        { text: `+${rep.points} punti abilità   ·   ingaggio +${rep.salary} monete${rep.goalBonus ? ` (bonus gol ${rep.goalBonus})` : ''}`, color: '#ffd23f' },
      ];
      if (rep.injury) lines.push({ text: rep.relapse ? `RICADUTA: ${rep.injury.name}, fuori ${rep.injury.left} giornate` : `INFORTUNIO: ${rep.injury.name}, fuori ${rep.injury.left} giornat${rep.injury.left > 1 ? 'e' : 'a'}`, color: '#ff5a5a' });
      else if (rep.healed) lines.push({ text: 'Hai stretto i denti: sei guarito!', color: '#5be37d' });
      if (rep.seasonEnd) lines.push({ text: `Fine stagione: ${rep.seasonEnd.pos}° posto${rep.seasonEnd.prizes.length ? ' · ' + rep.seasonEnd.prizes.join(', ') : ''}`, color: '#ff7ab8' });
      if (nat) lines.push({ text: rep.natWon ? 'Campioni delle Nazioni!' : 'La Selezione del Mondo vince la finale', ok: !!rep.natWon });
      const after = rep.seasonEnd ? [...rep.story, ...proSeasonEnd(c, rep)] : rep.story.length ? rep.story : nat ? [{ who: 'sara' as const, text: rep.natWon ? 'LA NAZIONALE PIXEL È CAMPIONE! {nome} alza la coppa sotto il cielo dello stadio!' : 'Finale persa, ma che orgoglio vedere {nome} con la maglia della Nazionale.' }] : [];
      return {
        title: nat ? (rep.natWon ? 'CAMPIONI!' : 'FINALE PERSA') : rep.res === 'w' ? 'VITTORIA!' : rep.res === 'l' ? 'SCONFITTA' : 'PAREGGIO',
        titleColor: rep.res === 'w' ? '#ffd23f' : rep.res === 'l' ? '#ff5a5a' : '#ffffff',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => (after.length ? backToScene(s, 'story', { lines: after, step: 0, then: 'career', saga: 'pro' }) : backToScene(s, 'career')),
        },
      };
    }
    if (d.launch.mode === 'mito') {
      const c = load().career;
      if (!c || c.step !== md.step || c.finished) return undefined;
      const step = STORY[c.step];
      const rep = applyCareerResult(c, d);
      save((s) => (s.career = c));
      const lines: ReportLine[] = [
        { text: `${step.chapter} · ${step.title}`, color: '#8a8fb0' },
        { text: rep.success ? 'Obiettivo raggiunto' : 'Obiettivo mancato', ok: rep.success },
        { text: `Gol di ${c.hero.name}: ${rep.heroGoals}   ·   Voto: ${rep.vote}`, color: rep.vote >= 7 ? '#5be37d' : rep.vote < 6 ? '#ff9a9a' : '#ffffff' },
        { text: `+${rep.points} punti abilità`, color: '#ffd23f' },
      ];
      if (rep.perk) lines.push({ text: `Nuova abilità: ${PERKS[rep.perk].name}`, color: '#ff7ab8' });
      return {
        title: rep.success ? 'OBIETTIVO RAGGIUNTO!' : 'OBIETTIVO FALLITO',
        titleColor: rep.success ? '#5be37d' : '#ff5a5a',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => backToScene(s, 'story', { lines: rep.success ? step.win : step.lose, step: md.step, then: 'career' }),
        },
      };
    }
    if (d.launch.mode === 'conquista') {
      const q = load().conquista;
      if (!q || q.step !== md.step || q.finished) return undefined;
      const idx = q.step;
      const rep = applyConquistaResult(q, d);
      save((s) => (s.conquista = q));
      const city = rep.city;
      const lines: ReportLine[] = [
        { text: `TAPPA ${idx + 1} · ${city.name}`, color: '#8a8fb0' },
        { text: CQ_GOAL_TEXT[city.goal], ok: rep.success },
        { text: `Gol del capitano: ${rep.captainGoals}`, color: '#ffffff' },
      ];
      if (rep.success && idx < CITIES.length - 1) lines.push({ text: `Ricordo: ${city.souvenir.name}`, color: '#ff7ab8' });
      return {
        title: rep.finished ? 'COPPA VINTA!' : rep.success ? `${city.name} CONQUISTATA!` : 'NON ANCORA...',
        titleColor: rep.success ? '#5be37d' : '#ff5a5a',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => backToScene(s, 'story', {
            lines: rep.success ? city.win : city.lose, step: idx, then: 'conquista', saga: 'conquista', celebrate: rep.success ? idx : undefined,
          }),
        },
      };
    }
    if (d.launch.mode === 'worldtour') {
      const wt = load().worldTour;
      if (!wt || wt.step !== md.step || wt.finished) return undefined;
      const idx = wt.step;
      const rep = applyWorldTourResult(wt, d);
      save((s) => (s.worldTour = wt));
      const stage = rep.stage;
      const lines: ReportLine[] = [
        { text: `TAPPA ${idx + 1} · ${stage.name}`, color: '#8a8fb0' },
        { text: WT_GOAL_TEXT[stage.goal], ok: rep.success },
        { text: `Gol del capitano: ${rep.captainGoals}`, color: '#ffffff' },
      ];
      if (rep.success && idx < WORLD_STAGES.length - 1) lines.push({ text: `Souvenir: ${stage.souvenir.name}`, color: '#ff7ab8' });
      return {
        title: rep.finished ? 'CAMPIONI DEL MONDO!' : rep.success ? `${stage.name} SUPERATA!` : 'NON ANCORA...',
        titleColor: rep.success ? '#5be37d' : '#ff5a5a',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => backToScene(s, 'story', {
            lines: rep.success ? stage.win : stage.lose, step: idx, then: 'worldtour', saga: 'worldtour', celebrate: rep.success ? idx : undefined,
          }),
        },
      };
    }
    if (d.launch.mode === 'strada') {
      const sd = load().strada;
      const smd = d.launch.modeData as StradaMatchData | undefined;
      if (!sd || !smd) return undefined;
      const rep = applyStradaResult(sd, d, today());
      save((s) => {
        s.strada = sd;
        progressOf().coins += rep.coins;
      });
      const c = CAMPETTI[rep.idx];
      const goals = ['win', ...c.extra] as const;
      const lines: ReportLine[] = [{ text: `${c.name}${smd.extraRule ? ` · + ${STRADA_RULES[smd.extraRule].name}` : ''}`, color: '#8a8fb0' }];
      goals.forEach((g, i) => lines.push({ text: `${STRADA_GOAL_TEXT[g]}${rep.fresh[i] ? '  NUOVA!' : !rep.got[i] && sd.stars[rep.idx][i] ? '  (già tua)' : ''}`, ok: rep.got[i] }));
      if (rep.dailyCoins) lines.push({ text: `Sfida di quartiere vinta: +${rep.dailyCoins} monete`, color: '#5be37d' });
      lines.push({ text: `Premio della strada: +${rep.coins} monete`, color: '#ffd23f' });
      if (rep.recruit !== null) lines.push({ text: `${CAMPETTI[rep.recruit].talent.name} vuole giocare con voi!`, color: '#ff7ab8' });
      // prima volta: dialoghi della storia; rivincite: due battute
      let story: StradaLine[] | null = null;
      if (rep.firstWin) story = c.win;
      else if (!smd.replay && !rep.won) story = c.lose;
      else if (smd.replay) story = [{ who: 'boss', text: rep.won ? 'Ancora voi! Il rione parla solo di {squadra}.' : 'Oggi la strada era nostra. Tornate quando volete!' }];
      return {
        title: rep.finished ? 'RE DEL RIONE!' : rep.won ? `${c.name}: VITTORIA!` : 'SCONFITTA...',
        titleColor: rep.won ? '#5be37d' : '#ff5a5a',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => (story ? backToScene(s, 'story', { lines: story, step: rep.idx, then: 'strada', saga: 'strada', celebrate: rep.firstWin ? rep.idx : undefined }) : backToScene(s, 'strada')),
        },
      };
    }
    if (d.launch.mode === 'portiere') {
      const ps = load().portiere;
      const pmd = d.launch.modeData as PortiereMatchData | undefined;
      if (!ps || !pmd) return undefined;
      const rep = applyPortiereResult(ps, d);
      save((s) => {
        s.portiere = ps;
        progressOf().coins += rep.coins;
      });
      const c = CAPITOLI[rep.idx];
      const n = d.portiere;
      const lines: ReportLine[] = [];
      if (n) lines.push({ text: `Parate ${n.parate} (${n.tuffi} in tuffo)  ·  Uscite ${n.uscite}  ·  Lanci ${n.lanciOk}/${n.lanci}`, color: '#ffffff' });
      c.goals.forEach((g, i) => lines.push({ text: `${PORTIERE_GOAL_TEXT[g]}${rep.fresh[i] ? '  +1 GUANTO!' : !rep.got[i] && ps.guanti[rep.idx][i] ? '  (già preso)' : ''}`, ok: rep.got[i] }));
      lines.push({ text: `Voto ${rep.voto}  ·  Imbattuto da ${rep.imbattuto}'${rep.nuovoRecord ? '  ·  NUOVO RECORD!' : ''}`, color: '#3fd0ff' });
      lines.push({ text: `Premio: +${rep.coins} monete`, color: '#ffd23f' });
      const story = rep.primaVolta ? c.win : pmd.replay ? replayPortiere(rep.passato) : c.lose;
      return {
        title: rep.finished ? 'NUMERO UNO!' : rep.primaVolta ? 'CAPITOLO SUPERATO!' : rep.passato ? 'OBIETTIVO CENTRATO!' : 'NON ANCORA...',
        titleColor: rep.passato ? '#5be37d' : '#ff5a5a',
        lines,
        retry: false,
        next: {
          label: 'CONTINUA',
          go: (s) => backToScene(s, 'story', { lines: story, step: rep.idx, then: 'portiere', saga: 'portiere', celebrate: rep.primaVolta ? rep.idx : undefined }),
        },
      };
    }
    if (d.launch.mode === 'sopravvivenza') {
      const sv = load();
      const s = sv.survival;
      if (!s || !s.active || s.round !== md.round) return undefined;
      const best = sv.survivalBest ?? { bestRound: 0, runs: 0, totalWins: 0 };
      const ruleName = SURVIVAL_RULES[s.next.rule].name;
      const rep = applySurvivalMatch(s, d, best);
      save((st) => {
        st.survival = s;
        const sb = (st.survivalBest = st.survivalBest ?? { bestRound: 0, runs: 0, totalWins: 0 });
        if (rep.won) {
          sb.totalWins++;
          if (rep.roundCleared > sb.bestRound) sb.bestRound = rep.roundCleared;
          progressOf().coins += rep.coins;
          if (rep.packs > 0) {
            st.album = st.album ?? newAlbum();
            st.album.packs += rep.packs;
            this.packs += rep.packs;
          }
        } else {
          sb.runs++;
          if (rep.roundCleared > sb.bestRound) sb.bestRound = rep.roundCleared;
          progressOf().coins += rep.coins;
        }
      });
      if (rep.won) {
        const lines: ReportLine[] = [
          { text: `ROUND ${md.round}${rep.isBoss ? ' (BOSS)' : ''} · ${ruleName}`, color: '#8a8fb0' },
          { text: 'Avversario battuto! Scegli giocatore o bonus.', ok: true },
          { text: `Premio round: +${rep.coins} monete${rep.packs ? ` · +${rep.packs} pacchetto` : ''}`, color: '#ffd23f' },
        ];
        return {
          title: rep.isBoss ? 'BOSS BATTUTO!' : 'ROUND SUPERATO!',
          titleColor: '#5be37d',
          lines,
          retry: false,
          next: { label: 'BOTTINO!', go: (sc) => backToScene(sc, 'survival') },
        };
      }
      const lines: ReportLine[] = [
        { text: `ELIMINATO AL ROUND ${md.round} · ${ruleName}`, color: '#8a8fb0' },
        { text: `Round superati: ${rep.roundCleared}   ·   Record: ${load().survivalBest?.bestRound ?? rep.roundCleared}`, color: '#3fd0ff' },
        { text: `Giocatori rubati: ${s.stolen}   ·   Bonus finale: +${rep.coins} monete`, color: '#ffd23f' },
      ];
      return {
        title: 'CORSA TERMINATA',
        titleColor: '#ff5a5a',
        lines,
        retry: false,
        next: { label: 'RIEPILOGO', go: (sc) => backToScene(sc, 'survival') },
      };
    }
    return undefined;
  }
  /** Riquadro con la telecronaca scritta: momenti chiave, sfogliabili a pagine. */
  private cronacaSheet(lines: NonNullable<MatchOutcome['cronaca']>): Phaser.GameObjects.Container {
    const W = this.scale.width;
    const cfg = this.data_.launch.config;
    const c = this.add.container(0, 0).setDepth(8);
    const g = this.add.graphics();
    c.add(g);
    panel(g, W / 2 - 170, 8, 340, 300, 0x14182a, 0x3fd0ff, 0.98);
    c.add(txt(this, W / 2, 22, 'CRONACA DELLA PARTITA', 8, '#3fd0ff'));
    const body = this.add.container(0, 0);
    c.add(body);
    const per = 11;
    const pages = Math.max(1, Math.ceil(lines.length / per));
    let page = 0;
    const pageT = txt(this, W / 2, 292, '', 6, '#8a8fb0');
    c.add(pageT);
    const draw = () => {
      body.removeAll(true);
      let y = 40;
      for (const l of lines.slice(page * per, page * per + per)) {
        const col = l.team === undefined ? 0x8a8fb0 : l.team === 0 ? cfg.home.colors.shirt : cfg.away.colors.shirt;
        const bar = this.add.rectangle(W / 2 - 160, y + 1, 3, 14, col).setOrigin(0, 0);
        const m = txt(this, W / 2 - 152, y, `${l.minute}'`, 6, '#ffd23f').setOrigin(0, 0);
        const t = txt(this, W / 2 - 126, y, l.text, 6, l.kind === 'goal' ? '#ffffff' : '#c8cce4', { wordWrap: { width: 280 } }).setOrigin(0, 0);
        body.add([bar, m, t]);
        y += Math.max(18, t.height + 6);
        if (y > 276) break;
      }
      pageT.setText(pages > 1 ? `PAGINA ${page + 1}/${pages}` : '');
    };
    if (pages > 1) {
      c.add(button(this, W / 2 - 120, 292, 40, 18, '<', () => {
        page = (page - 1 + pages) % pages;
        draw();
      }, { size: 6 }).c);
      c.add(button(this, W / 2 + 120, 292, 40, 18, '>', () => {
        page = (page + 1) % pages;
        draw();
      }, { size: 6 }).c);
    }
    draw();
    return c;
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const { launch, result } = this.data_;
    const cfg = launch.config;
    const [a, b] = result.score;
    this.add.rectangle(0, 0, W, H, 0x0d0a1a, 0.72).setOrigin(0).setInteractive();
    const rep = this.report;
    // con i rigori conta chi ha vinto la serie
    const pa = result.penalties ? a * 100 + result.penalties[0] : a;
    const pb = result.penalties ? b * 100 + result.penalties[1] : b;
    const duo = launch.mode === 'duo';
    const title = rep?.title ?? (duo ? (pa > pb ? 'VINCE G1!' : pa < pb ? 'VINCE G2!' : 'PAREGGIO') : pa > pb ? 'VITTORIA!' : pa < pb ? 'SCONFITTA' : 'PAREGGIO');
    const col = rep?.title ? rep.titleColor ?? '#ffffff' : duo ? (pa < pb ? '#3fd0ff' : '#ffd23f') : pa > pb ? '#ffd23f' : pa < pb ? '#ff5a5a' : '#ffffff';
    if (duo && pa !== pb) sfx.fanfare();
    else if (cfg.humanTeam === 0) {
      if (pa > pb) sfx.fanfare();
      else if (pa < pb) sfx.sadJingle();
    }
    this.time.delayedCall(2600, () => music.play('menu'));
    if (this.packs > 0 || this.coins > 0) {
      const parts = [];
      if (this.coins > 0) parts.push(`+${this.coins} MONETE${(this.data_.style ?? 0) > 0 ? ` (stile +${(this.data_.style ?? 0) * 5})` : ''}`);
      if (this.packs > 0) parts.push(`+${this.packs} PACCHETT${this.packs > 1 ? 'I' : 'O'}`);
      const pk = txt(this, W / 2, 285, parts.join('  ·  '), 6, '#1a1222', { backgroundColor: '#ffd23f', padding: { x: 4, y: 3 } }).setDepth(5);
      this.tweens.add({ targets: pk, scale: 1.06, duration: 500, yoyo: true, repeat: 3 });
      if (this.coins > 0) this.time.delayedCall(700, () => sfx.coin());
    }
    // novità della crescita e delle rivalità: una alla volta, a rotazione
    if (this.news.length) {
      const nt = txt(this, W / 2, 300, this.news[0].text, 6, this.news[0].color, { backgroundColor: '#0d0a1acc', padding: { x: 4, y: 2 } }).setDepth(5);
      let i = 0;
      if (this.news.length > 1) {
        this.time.addEvent({
          delay: 2200,
          loop: true,
          callback: () => {
            i = (i + 1) % this.news.length;
            nt.setText(this.news[i].text).setColor(this.news[i].color);
          },
        });
      }
    }
    const t = shadowTxt(this, W / 2, 34, title, title.length > 12 ? 16 : 24, col, '#1a1222', 3);
    t.c.setScale(0.3);
    this.tweens.add({ targets: t.c, scale: 1, duration: 450, ease: 'Back.easeOut' });

    const g = this.add.graphics();
    panel(g, W / 2 - 170, 62, 340, 210, 0x1b1d2e, 0x2e3250, 0.95);
    g.fillStyle(cfg.home.colors.shirt).fillRect(W / 2 - 160, 72, 8, 24);
    g.fillStyle(cfg.away.colors.shirt).fillRect(W / 2 + 152, 72, 8, 24);
    txt(this, W / 2 - 100, 84, cfg.home.short, 8);
    txt(this, W / 2 + 100, 84, cfg.away.short, 8);
    shadowTxt(this, W / 2, 84, `${a} - ${b}`, 24, '#ffffff');
    if (result.goldenGoal) txt(this, W / 2, 106, 'GOLDEN GOL', 6, '#ffd23f');
    if (result.penalties) txt(this, W / 2, 106, `${result.extraTime ? 'D.T.S. · ' : ''}RIGORI ${result.penalties[0]} - ${result.penalties[1]}`, 6, '#ffd23f');
    else if (result.extraTime) txt(this, W / 2, 106, 'DOPO I SUPPLEMENTARI', 6, '#ffd23f');

    // marcatori
    const home = result.scorers.filter((s) => s.team === 0);
    const away = result.scorers.filter((s) => s.team === 1);
    const fmt = (s: { name: string; time: number }) => `${s.name} ${Math.max(1, Math.ceil(s.time / 60))}'`;
    home.slice(0, 4).forEach((s, i) => txt(this, W / 2 - 100, 120 + i * 11, fmt(s), 6, '#d8dcf0'));
    away.slice(0, 4).forEach((s, i) => txt(this, W / 2 + 100, 120 + i * 11, fmt(s), 6, '#d8dcf0'));

    // statistiche
    const st = result.stats;
    const rows: [string, number, number, string?][] = [
      ['TIRI', st.shots[0], st.shots[1]],
      ['PASSAGGI', st.passes[0], st.passes[1]],
      ['CONTRASTI', st.tackles[0], st.tackles[1]],
      ['POSSESSO', st.possession[0], st.possession[1], '%'],
    ];
    // regole realistiche: anche falli e calci d'angolo
    if (st.fouls) rows.push(['FALLI', st.fouls[0], st.fouls[1]]);
    if (st.corners) rows.push(["CALCI D'ANGOLO", st.corners[0], st.corners[1]]);
    const rowH = rows.length > 4 ? 16 : 22;
    if (rep) {
      rep.lines.forEach((l, i) => {
        const yy = 172 + i * 16;
        if (l.ok !== undefined) {
          const bx = W / 2 - 150;
          g.fillStyle(0x1a1222).fillRect(bx - 1, yy - 6, 12, 12);
          g.fillStyle(l.ok ? COLORS.good : COLORS.bad).fillRect(bx + 1, yy - 4, 8, 8);
          txt(this, bx + 18, yy, l.text, 6, l.ok ? '#5be37d' : '#ff9a9a').setOrigin(0, 0.5);
        } else {
          txt(this, W / 2, yy, l.text, 6, l.color ?? '#ffffff');
        }
      });
    }
    if (!rep) rows.forEach(([label, x, y, suf], i) => {
      const yy = 176 + i * rowH;
      txt(this, W / 2, yy - 6, label, 6, '#8a8fb0');
      txt(this, W / 2 - 140, yy, `${x}${suf ?? ''}`, 8).setOrigin(0, 0.5);
      txt(this, W / 2 + 140, yy, `${y}${suf ?? ''}`, 8).setOrigin(1, 0.5);
      const tot = x + y || 1;
      const bw = 180;
      g.fillStyle(0x2e3250).fillRect(W / 2 - bw / 2, yy + 2, bw, 4);
      g.fillStyle(cfg.home.colors.shirt).fillRect(W / 2 - bw / 2, yy + 2, Math.round((bw * x) / tot), 4);
      g.fillStyle(cfg.away.colors.shirt).fillRect(W / 2 - bw / 2 + Math.round((bw * x) / tot), yy + 2, bw - Math.round((bw * x) / tot), 4);
    });

    if (this.trophyWon) this.time.delayedCall(1400, () => sfx.fanfare());
    // pagella: si apre sopra il riquadro
    let sheet: Phaser.GameObjects.Container | undefined;
    const pgb = button(this, 46, H - 34, 76, 26, 'PAGELLA', () => {
      if (sheet) {
        sheet.destroy();
        sheet = undefined;
        pgb.setSelected(false);
        return;
      }
      cron?.destroy();
      cron = undefined;
      sheet = this.pagella(this.data_);
      pgb.setSelected(true);
    }, { size: 6, color: 0x8a3fd0 });

    // telecronaca: i momenti chiave della partita, minuto per minuto
    let cron: Phaser.GameObjects.Container | undefined;
    const lines = this.data_.cronaca ?? [];
    if (lines.length) {
      const crb = button(this, 46, H - 64, 76, 22, 'CRONACA', () => {
        sheet?.destroy();
        sheet = undefined;
        pgb.setSelected(false);
        if (cron) {
          cron.destroy();
          cron = undefined;
          crb.setSelected(false);
          return;
        }
        cron = this.cronacaSheet(lines);
        crb.setSelected(true);
      }, { size: 6, color: 0x2f6fd0 });
    }

    if (rep) {
      if (rep.retry) button(this, W / 2 - 80, H - 34, 140, 30, 'RIPROVA', () => startMatch(this, launch), { color: 0x3a3d55 });
      button(this, rep.retry ? W / 2 + 80 : W / 2, H - 34, 140, 30, rep.next.label, () => rep.next.go(this), { color: COLORS.good, textColor: '#1a1222' });
      return;
    }
    if (launch.mode !== 'quick' && launch.mode !== 'duo') {
      // partita di una modalità già registrata (non dovrebbe succedere): si torna al menu
      button(this, W / 2, H - 34, 140, 30, 'MENU', () => backToMenu(this), { color: 0x3a3d55 });
      return;
    }
    button(this, W / 2 - 80, H - 34, 140, 30, 'RIVINCITA', () => startMatch(this, launch), { color: COLORS.good, textColor: '#1a1222' });
    button(this, W / 2 + 80, H - 34, 140, 30, 'MENU', () => backToMenu(this), { color: 0x3a3d55 });
  }
}
