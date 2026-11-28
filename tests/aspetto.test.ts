import { afterEach, describe, expect, it } from 'vitest';
import { currentCustom, exportTemplateText, importCustom, parseCustomFile, removeCustom, sanitizeDiff } from '../src/data/custom';
import { TEAMS, expandTeam, teamById } from '../src/data/teams';
import { CAST, heroTeam, rivalTeam } from '../src/modes/leggendaStory';
import { cardById } from '../src/modes/leggendaStelle';
import { clubTeamDef, ensureManager, newManager } from '../src/modes/manager';
import { HAIR, SHOE, SKIN, lookHair, lookSkin } from '../src/gfx/palette';
import { asPlayerDef } from '../src/gfx/animeArt';

type Asp = Record<string, string>;
type Tpl = {
  squadre: { id: string; giocatori: ({ aspetto: Asp } & Record<string, unknown>)[] }[];
  leggenda: { giocatori: ({ id: string; aspetto: Asp } & Record<string, unknown>)[] };
};
const tpl = () => JSON.parse(exportTemplateText()) as Tpl;
const orig = TEAMS.map((t) => JSON.stringify(t));
const origCast = JSON.stringify(CAST);

afterEach(() => removeCustom());

describe('aspetto dei calciatori nel file PERSONALIZZA', () => {
  it('il modello contiene l\'aspetto di ogni giocatore e reimportato non cambia niente', () => {
    const f = tpl();
    for (const t of f.squadre) {
      for (const g of t.giocatori) {
        expect(Object.keys(g.aspetto)).toEqual(['pelle', 'capelli', 'taglio', 'barba', 'scarpe']);
        expect(g.aspetto.pelle).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
    const nico = f.leggenda.giocatori.find((p) => p.id === 'nico')!;
    expect(nico.aspetto).toEqual({ pelle: '#f3cba5', capelli: '#6a3018', taglio: 'punte', occhi: '#3a8ae0', barba: 'no', occhiali: 'no', fascia: 'no' });
    expect(f.leggenda.giocatori.find((p) => p.id === 'tommaso')!.aspetto.fascia).toBe('#e8443a');
    const res = parseCustomFile(JSON.stringify(f));
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.summary).toEqual({ teams: 0, players: 0, leggenda: 0 });
  });

  it('cambia pelle, capelli, taglio, barba e scarpe; vale a 5, a 11 e torna agli originali', () => {
    const f = tpl();
    const g = f.squadre.find((s) => s.id === 'rondini')!.giocatori[4];
    g.aspetto = { pelle: '#7a4a2a', capelli: 'biondo', taglio: 'rasati', barba: 'pizzetto', scarpe: '#ff7a1a' };
    // solo alcuni campi: gli altri restano
    f.squadre.find((s) => s.id === 'rondini')!.giocatori[1].aspetto = { barba: 'barba' } as Asp;
    const res = importCustom(JSON.stringify(f));
    expect(res.errors).toEqual([]);
    expect(res.summary).toEqual({ teams: 1, players: 2, leggenda: 0 });
    const t = teamById('rondini');
    const p = t.players[4];
    expect(lookSkin(p.look)).toBe(0x7a4a2a);
    expect(lookHair(p.look)).toBe(HAIR[2]);
    expect(p.look.hairStyle).toBe(3);
    expect(p.look.beard).toBe(1);
    expect(p.look.boots).toBe(0xff7a1a);
    const p1 = t.players[1];
    const o1 = JSON.parse(orig[TEAMS.indexOf(t)]).players[1];
    expect(p1.look.beard).toBe(2);
    expect(lookSkin(p1.look)).toBe(SKIN[o1.look.skin]);
    expect(p1.look.hairStyle).toBe(o1.look.hairStyle);
    // 11 contro 11: il titolare mantiene l'aspetto
    const big = expandTeam(t);
    const same = big.players.find((x) => x.name === p.name)!;
    expect(same.look.boots).toBe(0xff7a1a);
    // il modello riesportato contiene le modifiche
    expect(tpl().squadre.find((s) => s.id === 'rondini')!.giocatori[4].aspetto).toEqual({ pelle: '#7a4a2a', capelli: '#d2a24c', taglio: 'rasati', barba: 'pizzetto', scarpe: '#ff7a1a' });
    // il salvataggio sul telefono (riletto all'avvio) tiene tutto l'aspetto
    const saved = JSON.parse(JSON.stringify(currentCustom()!.diff));
    expect(sanitizeDiff(saved)).toEqual(currentCustom()!.diff);
    removeCustom();
    expect(TEAMS.map((x) => JSON.stringify(x))).toEqual(orig);
    expect(teamById('rondini').players[4].look.boots).toBeUndefined();
  });

  it('accetta nomi dei colori, maiuscole e sinonimi', () => {
    const res = importCustom(JSON.stringify({ squadre: [{ id: 'lupi', giocatori: [{ aspetto: { pelle: 'Molto Scura', capelli: 'NERO', taglio: 'Lungo', barba: 'sì', scarpe: 'bianche' } }] }] }));
    expect(res.errors).toEqual([]);
    const l = teamById('lupi').players[0].look;
    expect(lookSkin(l)).toBe(SKIN[4]);
    expect(lookHair(l)).toBe(HAIR[3]);
    expect(l.hairStyle).toBe(2);
    expect(l.beard).toBe(2);
    expect(l.boots).toBe(0xf2f2f2);
  });

  it('errori chiari in italiano e il gioco resta com\'era', () => {
    const bad = [
      [{ pelle: 'verde' }, /pelle: colore non valido "verde".*molto chiara, chiara/],
      [{ capelli: '#12345' }, /capelli: colore non valido/],
      [{ taglio: 'mohawk' }, /taglio: "mohawk" non valido, usa: corti, ciuffo, lunghi, rasati/],
      [{ barba: 'lunghissima' }, /barba: .* usa: no, pizzetto, barba/],
      [{ scarpe: 12 }, /scarpe: colore non valido/],
      ['marrone', /aspetto: deve essere un gruppo/],
    ] as const;
    for (const [asp, re] of bad) {
      const res = importCustom(JSON.stringify({ squadre: [{ id: 'lupi', giocatori: [{ aspetto: asp }] }] }));
      expect(res.ok, JSON.stringify(asp)).toBe(false);
      expect(res.errors.join('\n')).toMatch(re);
    }
    const w = parseCustomFile(JSON.stringify({ squadre: [{ id: 'lupi', giocatori: [{ aspetto: { tatuaggi: 'si' } }] }] }));
    expect(w.ok).toBe(true);
    expect(w.warnings.join('\n')).toMatch(/tatuaggi.*sconosciuto/);
    expect(TEAMS.map((x) => JSON.stringify(x))).toEqual(orig);
  });

  it('Leggenda: ritratto e giocatore in campo cambiano insieme, poi tornano originali', () => {
    const f = tpl();
    const nico = f.leggenda.giocatori.find((p) => p.id === 'nico')!;
    nico.aspetto = { ...nico.aspetto, pelle: '#c68a5e', capelli: 'nero', taglio: 'ricci', occhi: 'verdi', barba: 'si', fascia: 'rossa' };
    const tom = f.leggenda.giocatori.find((p) => p.id === 'tommaso')!;
    tom.aspetto = { ...tom.aspetto, fascia: 'no', occhiali: 'si' };
    const res = importCustom(JSON.stringify(f));
    expect(res.errors).toEqual([]);
    expect(res.summary!.leggenda).toBe(2);
    // ritratto nei dialoghi
    expect(CAST.nico.face.skinRgb).toBe(0xc68a5e);
    expect(CAST.nico.face.hair).toBe(HAIR[3]);
    expect(CAST.nico.face.style).toBe('ricci');
    expect(CAST.nico.face.eyes).toBe(0x3fae5a);
    expect(CAST.nico.face.beard).toBe(true);
    expect(CAST.nico.face.band).toBe(0xe8443a);
    expect(CAST.tommaso.face.band).toBeUndefined();
    expect(CAST.tommaso.face.glasses).toBe(true);
    // in campo, in tutti gli episodi e nelle carte Stelle
    for (const ep of [0, 5, 10]) {
      const n = heroTeam(ep).players.find((p) => p.id === 'nico')!;
      expect(n.face.style).toBe('ricci');
      const look = asPlayerDef(n).look;
      expect(look.skinRgb).toBe(0xc68a5e);
      expect(look.hairRgb).toBe(HAIR[3]);
      expect(look.beard).toBe(2);
    }
    expect(cardById('nico')!.base.face.eyes).toBe(0x3fae5a);
    expect(rivalTeam(0).players.length).toBeGreaterThan(0);
    removeCustom();
    expect(JSON.stringify(CAST)).toBe(origCast);
    expect(asPlayerDef(heroTeam(5).players.find((p) => p.id === 'nico')!).look.hairRgb).toBeUndefined();
  });

  it('Leggenda: errori sull\'aspetto', () => {
    const res = parseCustomFile(JSON.stringify({ leggenda: { giocatori: [{ id: 'nico', aspetto: { taglio: 'afro', occhiali: 'forse', occhi: 'viola' } }] } }));
    expect(res.ok).toBe(false);
    const e = res.errors.join('\n');
    expect(e).toMatch(/taglio: "afro" non valido, usa: punte, ciuffo/);
    expect(e).toMatch(/occhiali: "forse" non valido, usa: si, no/);
    expect(e).toMatch(/occhi: colore non valido "viola".*marroni, azzurri/);
  });

  it('Manager: l\'aspetto per posizione vale anche per i club generati', () => {
    const st = newManager('Mio', 0, 'normale', 7);
    const club = st.clubs[0];
    const res = importCustom(JSON.stringify({ squadre: [{ id: 'zebre', giocatori: [null, null, { aspetto: { scarpe: 'oro', capelli: 'rosso' } }] }] }));
    expect(res.ok).toBe(true);
    ensureManager(st);
    const t = clubTeamDef(st, { ...club, id: 'zebre' });
    expect(t.players[2].look.boots).toBe(0xd4af37);
    expect(lookHair(t.players[2].look)).toBe(HAIR[4]);
  });

  it('il salvataggio rovinato non rompe niente', () => {
    const d = sanitizeDiff({ teams: { lupi: { players: [{ look: { skinRgb: 'x', hairRgb: 0x123456, hairStyle: 9, beard: 1, boots: -4 } }] } }, lgPlayers: { nico: { face: { style: 'afro', eyes: 0x00ff00, beard: 'si' } } } });
    expect(d!.teams.lupi.players![0]).toEqual({ look: { hairRgb: 0x123456, beard: 1 } });
    expect(d!.lgPlayers.nico.face).toEqual({ eyes: 0x00ff00 });
    expect(SHOE).toBe(0x232027);
  });
});
