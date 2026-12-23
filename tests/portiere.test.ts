import { describe, expect, it } from 'vitest';
import { PITCHES } from '../src/data/pitches';
import { TEAMS } from '../src/data/teams';
import type { MatchOutcome } from '../src/modes/modes';
import {
  applyPortiereResult, capitoloAperto, CAPITOLI, CAPITOLO_FINALE, costoDote, DOTI, fillPortiere, guantiLiberi, guantiPresi, miglioraDote, newPortiere,
  portiereCast, portiereLaunch, portiereTeam, type PortiereState,
} from '../src/modes/portiere';
import { newTally } from '../src/modes/tally';
import { MatchSim, NO_INPUT, type HumanInput } from '../src/sim/match';
import { nuoviNumeri, TENUTA_MAX, tuffo } from '../src/sim/portiere';
import { placeRestart, startRestart } from '../src/sim/restarts';
import { useSpecial } from '../src/sim/specials';
import type { MatchConfig } from '../src/sim/types';

const cfg = (o: Partial<MatchConfig> = {}): MatchConfig => ({
  home: TEAMS[0], away: TEAMS[1], pitch: PITCHES.stadio, difficulty: 'normale', durationSec: 120, powerUps: false, goldenGoal: false, humanTeam: 0, lockHuman: 0, realRules: true, seed: 5, ...o,
});
const inp = (o: Partial<HumanInput>): HumanInput => ({ ...NO_INPUT, ...o });
const hero = { name: 'Nico', number: 1, look: { skin: 1, hair: 1, hairStyle: 1 } };
const nuovo = () => newPortiere({ ...hero }, 'Stella Marina', 0, 'normale');

/** Partita in gioco con tutti lontani e il portiere sulla linea. */
function inPorta(o: Partial<MatchConfig> = {}): MatchSim {
  const sim = new MatchSim(cfg(o));
  sim.phase = 'play';
  for (const p of sim.players) {
    if (p.idx === 0) continue;
    p.x = sim.W * 0.7;
    p.y = 20 + p.id * 12;
    p.setState('stun', -60);
  }
  sim.ball.owner = null;
  const gk = sim.human!;
  gk.x = 14;
  gk.y = sim.H / 2;
  return sim;
}

function tiro(sim: MatchSim, y: number, speed = 330) {
  const p = sim.teams[1][4];
  const b = sim.ball;
  b.owner = null;
  b.lastTouch = p;
  b.x = 240;
  b.y = sim.H / 2;
  b.z = 2;
  const a = Math.atan2(y - b.y, -b.x);
  b.vx = Math.cos(a) * speed;
  b.vy = Math.sin(a) * speed;
  b.vz = 40;
  b.isShot = true;
  b.shotFrom = { x: b.x, y: b.y };
}

function run(sim: MatchSim, sec: number, f: (t: number) => HumanInput = () => NO_INPUT) {
  const ev: string[] = [];
  for (let i = 0; i < sec * 60; i++) {
    sim.update(1 / 60, f(i / 60));
    ev.push(...sim.events.map((e) => e.type));
    sim.events.length = 0;
  }
  return ev;
}

describe('portiere guidato dal giocatore', () => {
  it('il tuffo dalla parte giusta arriva sul pallone, da quella sbagliata no', () => {
    const esito = (giusto: boolean) => {
      let parate = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const sim = inPorta({ seed });
        tiro(sim, sim.H / 2 + 38);
        let premuto = false;
        run(sim, 1.2, () => {
          const m = sim.tiroInArrivo;
          const ora = !!m && m.t < 0.35 && !premuto;
          if (ora) premuto = true;
          return inp({ my: m && m.t < 0.4 ? (giusto ? 1 : -1) : 0, shoot: ora });
        });
        parate += sim.numeriPortiere.parate;
      }
      return parate;
    };
    const bene = esito(true);
    expect(bene).toBeGreaterThanOrEqual(13);
    expect(esito(false)).toBeLessThan(bene / 3);
  });

  it('il segnale dice dove arriva il tiro, e non si accende sui tiri fuori', () => {
    const sim = inPorta();
    tiro(sim, sim.H / 2 - 30);
    expect(sim.tiroInArrivo!.yLinea).toBeCloseTo(sim.H / 2 - 30, 0);
    tiro(sim, sim.H / 2 + 150);
    expect(sim.tiroInArrivo).toBeNull();
  });

  it('un tuffo a vuoto lascia a terra per un attimo', () => {
    const sim = inPorta();
    tuffo(sim, sim.human!, 0, 1);
    expect(sim.human!.state).toBe('dive');
    expect(sim.human!.canAct).toBe(false);
    run(sim, 1.5);
    expect(sim.human!.canAct).toBe(true);
  });

  it('LANCIA manda la palla lontano e il tempo massimo costringe a rinviare', () => {
    const sim = inPorta();
    const gk = sim.human!;
    sim.ball.owner = gk;
    sim.ball.lastTouch = gk;
    run(sim, 0.7, (t) => inp({ mx: 1, shoot: t < 0.6 }));
    expect(sim.ball.owner).toBeNull();
    expect(sim.ball.vx).toBeGreaterThan(200);
    expect(sim.numeriPortiere.lanci).toBe(1);

    const s2 = inPorta();
    s2.ball.owner = s2.human!;
    s2.ball.lastTouch = s2.human!;
    s2.human!.holdT = 0;
    run(s2, TENUTA_MAX - 0.5);
    expect(s2.ball.owner).toBe(s2.human!);
    run(s2, 1);
    expect(s2.ball.owner).toBeNull();
  });

  it('STRETTI! dura qualche secondo e poi va ricaricato', () => {
    const sim = inPorta();
    const o = sim.teams[1][4];
    o.setState('run');
    sim.ball.owner = o;
    sim.ball.lastTouch = o;
    const ev = run(sim, 0.1, (t) => inp({ pass: t > 0.03 }));
    expect(ev).toContain('ordine');
    expect(sim.ordineT).toBeGreaterThan(2);
    expect(sim.ordineCd).toBeGreaterThan(sim.ordineT);
  });

  it('i rigori contro si giocano, le rimesse le battono i compagni, la Mano di Pietra è a comando', () => {
    const sim = inPorta({ penaltyKicks: true });
    sim.setupPenalty(sim.teams[1][4], 0);
    expect(sim.penalty!.interactive).toBe(true);
    sim.resolvePenalty('parato');
    expect(sim.numeriPortiere.rigori).toBe(1);
    // da attaccante bloccato il rigore contro resta automatico
    const s2 = new MatchSim(cfg({ lockHuman: 4 }));
    s2.setupPenalty(s2.teams[1][4], 0);
    expect(s2.penalty!.interactive).toBe(false);

    const s3 = inPorta();
    startRestart(s3, 'rimessa', 0, 30, 0);
    placeRestart(s3);
    expect(s3.restart!.taker!.isGK).toBe(false);
    expect(s3.restart!.human).toBe(false);

    const s4 = inPorta();
    s4.human!.energy = 1;
    expect(useSpecial(s4, s4.human!)).toBe(true);
    expect(s4.human!.spKind).toBe('pietra');
    tiro(s4, s4.H / 2, 560);
    run(s4, 0.8);
    expect(s4.numeriPortiere.parate).toBe(1);
  });

  it('partite intere dalla porta senza NaN su tutti i capitoli', () => {
    const s = nuovo();
    CAPITOLI.forEach((_, i) => {
      const l = portiereLaunch(s, i, (_h, a) => a);
      const sim = new MatchSim({ ...l.config, durationSec: 40, seed: 11 + i, realRules: true, fouls: true, penaltyKicks: true, impara: true });
      let t = 0;
      while (sim.phase !== 'end' && t < 400) {
        t += 1 / 60;
        const m = sim.tiroInArrivo;
        if (sim.penalty) sim.resolvePenalty(sim.autoPenalty());
        sim.update(1 / 60, inp({ mx: Math.sin(t), my: m ? Math.sign(m.y - sim.human!.y) : Math.cos(t * 1.3), shoot: Math.floor(t * 3) % 2 === 0, pass: Math.floor(t * 2) % 3 === 0, sprint: t % 4 < 2, special: true }));
        sim.events.length = 0;
        for (const p of sim.players) if (!Number.isFinite(p.x + p.y)) throw new Error('NaN');
      }
      expect(sim.phase).toBe('end');
      expect(sim.human!.isGK).toBe(true);
    });
  }, 60000);
});

const out = (s: PortiereState, idx: number, score: [number, number], n = {}, gol: number[] = [], replay = false): MatchOutcome => ({
  launch: { ...portiereLaunch(s, idx, (_h, a) => a), modeData: { idx, replay } },
  result: { score, stats: { shots: [0, 0], passes: [0, 0], tackles: [0, 0], possession: [0, 0] }, goldenGoal: false, scorers: gol.map((time) => ({ team: 1 as const, name: 'X', time })) },
  tally: newTally(),
  portiere: { ...nuoviNumeri(), ...n },
});

describe('vita da portiere: storia e guanti', () => {
  it('gli obiettivi danno guanti e il primo apre il capitolo dopo', () => {
    const s = nuovo();
    expect(capitoloAperto(s, 1)).toBe(false);
    const r = applyPortiereResult(s, out(s, 0, [1, 2], { parate: 2 }, [20, 60]));
    expect(r.got).toEqual([true, true, false]);
    expect(r.primaVolta).toBe(true);
    expect(capitoloAperto(s, 1)).toBe(true);
    expect(guantiPresi(s)).toBe(2);
    // rigiocare non regala gli stessi guanti
    const r2 = applyPortiereResult(s, out(s, 0, [1, 0], { parate: 3, lanciOk: 1 }, [], true));
    expect(r2.fresh).toEqual([false, false, true]);
    expect(r2.primaVolta).toBe(false);
  });

  it('l\'imbattibilità continua da una partita all\'altra', () => {
    const s = nuovo();
    const d = CAPITOLI[0].duration;
    applyPortiereResult(s, out(s, 0, [1, 1], {}, [d / 2]));
    expect(s.imbattuto).toBe(45);
    applyPortiereResult(s, out(s, 0, [1, 0]));
    expect(s.imbattuto).toBe(135);
    const r = applyPortiereResult(s, out(s, 0, [0, 1], {}, [d / 3]));
    expect(s.record).toBe(165);
    expect(s.imbattuto).toBe(60);
    expect(r.nuovoRecord).toBe(true);
  });

  it('i 24 guanti bastano esattamente per tutte le specialità, che migliorano il portiere', () => {
    const s = nuovo();
    const prima = portiereTeam(s).players[0].stats.keeping;
    expect(miglioraDote(s, 'riflessi')).toBe(false);
    s.guanti = CAPITOLI.map(() => [true, true, true]);
    for (const d of DOTI) while (costoDote(s.doti[d.id]) !== null) expect(miglioraDote(s, d.id)).toBe(true);
    expect(guantiLiberi(s)).toBe(0);
    expect(portiereTeam(s).players[0].stats.keeping).toBeGreaterThan(prima + 0.1);
    expect(portiereTeam(s).players[0].portiere?.tuffo).toBe(4);
  });

  it('ai rigori vinti la semifinale è superata, e la finale chiude la storia', () => {
    const s = nuovo();
    const o = out(s, 6, [1, 1]);
    o.result.penalties = [4, 3];
    expect(applyPortiereResult(s, o).primaVolta).toBe(true);
    o.result.penalties = [3, 4];
    expect(applyPortiereResult(s, o).passato).toBe(false);
    expect(applyPortiereResult(s, out(s, CAPITOLO_FINALE, [2, 1])).finished).toBe(true);
    expect(s.finished).toBe(true);
  });

  it('ogni battuta ha un personaggio e nessun segnaposto rimasto', () => {
    const s = nuovo();
    CAPITOLI.forEach((c, i) => {
      for (const l of [...c.before, ...c.win, ...c.lose]) {
        expect(portiereCast(s, i, l).name).toBeTruthy();
        expect(fillPortiere(l.text, s)).not.toContain('{');
      }
    });
  });
});
