import type { Face, LgPlayer, LgTeam, Objective } from './leggenda';
import type { Role } from '../sim/types';
import { applyLgTeam } from '../data/overrides';

/**
 * Leggenda del Pallone: personaggi, squadre ed episodi della storia.
 * Tutti i nomi, i personaggi e le tecniche sono inventati.
 */

// ---------- personaggi (ritratti) ----------

export interface Character {
  name: string;
  face: Face;
  /** Colore della maglia nel ritratto. */
  shirt: number;
}

const F = (skin: number, hair: number, style: Face['style'], eyes: number, extra: Partial<Face> = {}): Face => ({ skin, hair, style, eyes, brows: 'fiero', ...extra });

const AZZ = 0x2f6fd0;
const PORTO = 0xff8a2a;

export const CAST: Record<string, Character> = {
  nico: { name: 'Nico Vento', face: F(0, 0x6a3018, 'punte', 0x3a8ae0), shirt: PORTO },
  nicokid: { name: 'Nico (8 anni)', face: F(0, 0x6a3018, 'punte', 0x3a8ae0), shirt: 0xf2f2f2 },
  dario: { name: 'Dario Luna', face: F(0, 0xd8dce8, 'lunghi', 0x8a6aff, { brows: 'calmo' }), shirt: PORTO },
  dariokid: { name: 'Dario (8 anni)', face: F(0, 0xd8dce8, 'lunghi', 0x8a6aff, { brows: 'calmo' }), shirt: 0x3fd0ff },
  tommaso: { name: 'Tommaso Ferri', face: F(1, 0x151515, 'corti', 0x5a3a20, { band: 0xe8443a }), shirt: 0x3a3a48 },
  sandro: { name: 'Sandro Fulmine', face: F(2, 0x151515, 'ricci', 0xffb21e), shirt: 0xffd23f },
  gigi: { name: 'Gigi Sasso', face: F(2, 0x5c3a20, 'rasati', 0x5a3a20, { brows: 'calmo' }), shirt: PORTO },
  bea: { name: 'Bea Corsi', face: F(0, 0xd2a24c, 'raccolti', 0x3fae5a, { brows: 'calmo' }), shirt: PORTO },
  pippo: { name: 'Pippo', face: F(1, 0x8e3b1a, 'ciuffo', 0x5a3a20, { brows: 'calmo' }), shirt: 0xf2f2f2 },
  maestro: { name: 'Il Maestro', face: F(1, 0x9a9aa8, 'brizzolati', 0x3a3a48, { glasses: true, scarf: 0x7a7f9a, beard: true, brows: 'calmo' }), shirt: 0x2a2c3a },
  maestrogiovane: { name: 'Corrado Nebbia', face: F(1, 0x2a1c14, 'ciuffo', 0x3a8ae0), shirt: AZZ },
  papa: { name: 'Papà', face: F(1, 0x2a1c14, 'corti', 0x3a8ae0, { beard: true, brows: 'calmo' }), shirt: 0x1f3a6a },
  edo: { name: 'Edo Rampa', face: F(0, 0xe2c25c, 'ciuffo', 0x3fae5a), shirt: 0x8a1a2a },
  raffo: { name: 'Raffo Nero', face: F(0, 0x2a1a3a, 'lunghi', 0xffd23f), shirt: 0x1c1c26 },
  ivo: { name: 'Ivo Brina', face: F(1, 0x1a2a4a, 'punte', 0x3fd0ff), shirt: 0x3fb8ff },
  paco: { name: 'Paco Herrera', face: F(2, 0x151515, 'ricci', 0x5a3a20), shirt: 0x1f8a4a },
  bram: { name: 'Bram Diga', face: F(0, 0xe8d070, 'corti', 0x3a8ae0, { brows: 'calmo' }), shirt: 0xff8a2a },
  nacho: { name: 'Nacho Ferreyra', face: F(1, 0x3a2414, 'lunghi', 0x5a3a20, { band: 0xf2f2f2 }), shirt: 0x8fd8ff },
  erik: { name: 'Erik Lund', face: F(0, 0xf0eedc, 'ciuffo', 0x8fd8ff), shirt: 0xc8202a },
  even: { name: 'Even Lund', face: F(0, 0xf0eedc, 'ciuffo', 0x8fd8ff, { brows: 'calmo' }), shirt: 0xc8202a },
  rafa: { name: 'Rafa Lima', face: F(3, 0x151515, 'ricci', 0x5a3a20, { band: 0x3fae5a }), shirt: 0xffd23f },
  leo: { name: 'Leo Zero', face: F(0, 0xbfe4ff, 'corti', 0x8fd8ff), shirt: 0x1c1c26 },
  kane: { name: 'Direttor Kane', face: F(1, 0x2a2a34, 'brizzolati', 0x3a3a48, { glasses: true, brows: 'calmo' }), shirt: 0x14141c },
  oscar: { name: 'Oscar Specchio', face: F(2, 0x151515, 'rasati', 0x5a3a20, { brows: 'calmo' }), shirt: 0x1c1c26 },
  sira: { name: 'Sira Mar', face: F(1, 0x1a3a5a, 'raccolti', 0x3fd0ff, { band: 0x3fd0ff }), shirt: 0x1f9ac8 },
  axel: { name: 'Axel Kane', face: F(0, 0x1c1c26, 'punte', 0xff5a5a), shirt: 0x14141c },
  // terzo arco: il Mondiale dei grandi
  rocca: { name: 'Bastiano Rocca', face: F(1, 0x3a3a44, 'rasati', 0x5a3a20, { beard: true }), shirt: AZZ },
  ct: { name: 'Ct Marta Galli', face: F(0, 0x8e3b1a, 'raccolti', 0x3fae5a, { brows: 'calmo' }), shirt: 0x1f3a6a },
  hoshi: { name: 'Kenta Hoshi', face: F(0, 0x151515, 'punte', 0x5a3a20, { band: 0xe8443a }), shirt: 0x1f3a8a },
  takeda: { name: 'Ren Takeda', face: F(0, 0x151515, 'raccolti', 0x3a3a48, { brows: 'calmo' }), shirt: 0x1f3a8a },
  theo: { name: 'Théo Lumière', face: F(0, 0xe2c25c, 'lunghi', 0x3a8ae0), shirt: 0x1f3a9a },
  dariofr: { name: 'Dario Luna', face: F(0, 0xd8dce8, 'lunghi', 0x8a6aff, { brows: 'calmo' }), shirt: 0x1f3a9a },
  lukas: { name: 'Lukas Eisen', face: F(0, 0xf0eedc, 'corti', 0x8fd8ff), shirt: 0xf2f2f2 },
  konrad: { name: 'Konrad Fels', face: F(0, 0xd2a24c, 'rasati', 0x3a8ae0, { brows: 'calmo' }), shirt: 0x5be37d },
  caio: { name: 'Caio', face: F(1, 0x2a1c14, 'corti', 0x5a3a20, { brows: 'calmo' }), shirt: 0x3fae5a },
  mamma: { name: 'Mamma di Dario', face: F(0, 0xd8dce8, 'raccolti', 0x8a6aff, { brows: 'calmo', scarf: 0x1f3a9a }), shirt: 0x7a7f9a },
  // quarto arco: la nuova marea
  tito: { name: 'Tito Onda', face: F(1, 0x1a1a2a, 'ricci', 0x3fd0ff), shirt: PORTO },
  ferrante: { name: 'Mida Ferrante', face: F(0, 0xe8e0c0, 'brizzolati', 0xd8b030, { glasses: true, brows: 'calmo', scarf: 0xd8b030 }), shirt: 0x5a3a20 },
  carati: { name: 'Gemma Carati', face: F(0, 0xf0e080, 'raccolti', 0x3fd0ff), shirt: 0xd8b030 },
  arpione: { name: 'Nonno Arpione', face: F(2, 0xf2f2f2, 'rasati', 0x3a3a48, { beard: true, brows: 'calmo' }), shirt: 0x2a6a7a },
  marlin: { name: 'Marlin Spada', face: F(2, 0x2a1c14, 'lunghi', 0x5a3a20, { band: 0x3fd0ff }), shirt: 0x2a6a7a },
  fumarola: { name: 'Brace Fumarola', face: F(1, 0xc8202a, 'cresta', 0xff8a2a), shirt: 0x2a1a1a },
  sciabola: { name: 'Jacopo Sciabola', face: F(1, 0x151515, 'lunghi', 0x3a3a48, { band: 0xe8443a }), shirt: 0x1c1c26 },
  benda: { name: 'Occhio Benda', face: F(2, 0x5c3a20, 'corti', 0x5a3a20, { beard: true, brows: 'calmo' }), shirt: 0x1c1c26 },
  scirocco: { name: 'Scirocco Onda', face: F(1, 0x1a1a2a, 'punte', 0x3fd0ff), shirt: 0xd8b030 },
  lingotto: { name: 'Lingotto', face: F(3, 0x151515, 'rasati', 0x5a3a20, { brows: 'calmo' }), shirt: 0xd8b030 },
  libeccio: { name: 'Nonno Libeccio', face: F(1, 0xd8dce8, 'brizzolati', 0x3a8ae0, { beard: true, brows: 'calmo' }), shirt: 0xf2f2f2 },
  ondina: { name: 'Ondina Onda', face: F(1, 0x1a1a2a, 'raccolti', 0x3fd0ff, { band: 0xf2f2f2 }), shirt: 0xf2f2f2 },
  nonna: { name: 'Nonna Maretta', face: F(1, 0xe8e8f0, 'raccolti', 0x3fd0ff, { brows: 'calmo', scarf: 0x3fd0ff }), shirt: 0x3a5a9a },
  telecronista: { name: 'Telecronista', face: F(1, 0x5c3a20, 'corti', 0x5a3a20, { glasses: true, brows: 'calmo' }), shirt: 0x7a1a2a },
};

// ---------- squadre ----------

type Stats = [drb: number, pas: number, sht: number, tck: number, blk: number, gk: number];

function P(id: string, name: string, num: number, role: Role, s: Stats, sta: number, techs: string[] = [], face?: Face): LgPlayer {
  return {
    id, name, num, role,
    drb: s[0], pas: s[1], sht: s[2], tck: s[3], blk: s[4], gk: s[5],
    sta, techs,
    face: face ?? CAST[id]?.face ?? F(1, 0x2a1c14, 'corti', 0x5a3a20, { brows: 'calmo' }),
  };
}

/** Comparsa: aspetto generato dal nome. */
function extra(id: string, name: string, num: number, role: Role, lvl: number, seed: number): LgPlayer {
  const styles: Face['style'][] = ['corti', 'ciuffo', 'rasati', 'ricci', 'punte', 'lunghi'];
  const hairs = [0x2a1c14, 0x5c3a20, 0xd2a24c, 0x151515, 0x8e3b1a];
  const face = F(seed % 5, hairs[seed % hairs.length], styles[(seed * 7) % styles.length], [0x5a3a20, 0x3a8ae0, 0x3fae5a][seed % 3], { brows: 'calmo' });
  const b = lvl;
  const st: Stats =
    role === 'GK' ? [b - 3, b - 2, b - 3, b - 2, b - 1, b + 1] :
    role === 'DEF' ? [b - 1, b - 1, b - 2, b + 1, b + 1, 1] :
    role === 'MID' ? [b, b + 1, b - 1, b, b - 1, 1] : [b + 1, b - 1, b + 1, b - 2, b - 2, 1];
  return P(id, name, num, role, st, 80 + lvl * 6, [], face);
}

/** Aiuto in più ai tuoi nei duelli a 11 contro 11: gli scontri aumentano e senza gli ultimi episodi diventano quasi impossibili. */
export const AIUTO_11 = 3;

/** Nomi delle comparse che si aggiungono a 11 contro 11: tua squadra e avversari. */
const NOMI_11 = [['Rino', 'Elia', 'Tano', 'Berto'], ['Moro', 'Falco', 'Zeno', 'Drago']];

/**
 * Porta una squadra della Leggenda da 7 a 11 (4-4-2): i protagonisti restano, si aggiungono
 * due difensori e due centrocampisti senza tecniche, di livello comune.
 */
export function lgUndici(t: LgTeam, side: 0 | 1): LgTeam {
  if (t.players.length >= 11) return t;
  const used = new Set(t.players.map((p) => p.name));
  const nums = new Set(t.players.map((p) => p.num));
  const mates = t.players.filter((p) => p.role !== 'GK');
  const avg = mates.reduce((a, p) => a + (p.drb + p.pas + p.tck + p.blk) / 4, 0) / mates.length;
  // più gente da saltare: le comparse avversarie sono più deboli delle tue, così gli episodi restano vincibili
  const lvl = Math.round(Math.max(3, avg - (side === 0 ? 0 : 3)) * 10) / 10;
  const add = (['DEF', 'DEF', 'MID', 'MID'] as Role[]).map((role, i) => {
    let name = NOMI_11[side][i];
    if (used.has(name)) name += ' B.';
    let num = 12;
    while (nums.has(num)) num++;
    nums.add(num);
    return extra(`undici_${side}_${i}`, name, num, role, lvl, side * 5 + i * 3 + t.id.length);
  });
  return { ...t, players: [...t.players, ...add] };
}

const T = (id: string, name: string, short: string, shirt: number, shirt2: number, shorts: number, gk: number, pattern: LgTeam['pattern'], players: LgPlayer[]): LgTeam => ({
  id, name, short, pattern, players,
  colors: { shirt, shirt2, shorts, socks: shirt, gk },
});

/** La squadra di Nico, che cresce episodio dopo episodio. */
export function heroTeam(ep: number): LgTeam {
  return applyLgTeam(heroBase(ep));
}

/** La squadra di Nico com'è nel gioco originale (senza personalizzazioni). */
export function heroBase(ep: number): LgTeam {
  const g = Math.min(ep, 18) * 0.2;
  const r = (v: number) => Math.round((v + g) * 10) / 10;
  const nico = P('nico', 'Nico', 10, 'FWD', [r(7), r(6.5), r(7), 4, 4, 2], Math.min(230, 110 + ep * 6), ['gabbiano', 'vortice', 'cometa', 'mezzaluna', 'eclissi', 'tempesta', 'aurora', ...(ep >= 10 ? ['nova'] : []), ...(ep >= 14 ? ['crepuscolo', 'eterno'] : []), ...(ep >= 19 ? ['marea'] : [])]);
  if (ep === 0) {
    return T('porto', 'Ragazzi del Porto', 'POR', 0xf2f2f2, 0x3fd0ff, 0x1f3a6a, 0x5be37d, 'hoops', [
      extra('gaspare', 'Gaspare', 1, 'GK', 5, 3),
      extra('ciro', 'Ciro', 4, 'DEF', 5, 5),
      extra('momo', 'Momo', 5, 'DEF', 5, 8),
      P('pippo', 'Pippo', 8, 'MID', [5, 6, 5, 5, 4, 1], 90),
      extra('lino', 'Lino', 6, 'MID', 5, 11),
      extra('ugo', 'Ugo', 9, 'FWD', 5, 2),
      nico,
    ]);
  }
  const tommaso = P('tommaso', 'Tommaso', 1, 'GK', [3, 5, 3, 4, 6, r(8)], 110 + ep * 4, ep >= 19 ? ['acciaio', 'rondine', 'bastione', 'faro'] : ep >= 10 ? ['acciaio', 'rondine', 'bastione'] : ['acciaio', 'rondine']);
  const gigi = P('gigi', 'Gigi', 5, 'DEF', [4, 5, 4, r(7), r(7.5), 2], 110, ['muraglia']);
  const dario = P('dario', 'Dario', 11, 'MID', [r(7.5), r(8), r(6), 5, 4, 2], 100 + ep * 5, ['passoluna']);
  if (ep <= 4) {
    return T('portobello', 'Portobello FC', 'PFC', PORTO, 0xffffff, 0xffffff, 0x3a3a48, 'plain', [
      tommaso,
      gigi,
      extra('ciro', 'Ciro', 4, 'DEF', 6, 5),
      ep >= 3 ? dario : P('pippo', 'Pippo', 8, 'MID', [5.5, 6, 5, 5, 4, 1], 90),
      P('bea', 'Bea', 7, 'MID', [6.5, 6.5, 5.5, 5, 4, 1], 100),
      extra('ugo', 'Ugo', 9, 'FWD', 6, 2),
      nico,
    ]);
  }
  if (ep >= 19) {
    // quarto arco: di nuovo il Portobello FC, allenato da Rocca, con Bea in difesa e il piccolo Tito.
    // All'ultima partita, sull'isola, Sandro lascia il posto a Scirocco.
    const k = ep - 19;
    const bea = P('bea', 'Bea', 7, 'DEF', [r(5), r(5.5), 4.5, r(6.2), r(6), 1], 135, ['raffica']);
    const tito = P('tito', 'Tito', 17, 'MID', [9.4 + k * 0.15, 8.4 + k * 0.15, 8.8 + k * 0.2, 4, 3.5, 1], 120 + k * 6, ['risacca']);
    const last = ep >= 24
      ? P('scirocco', 'Scirocco', 19, 'FWD', [10.4, 9.2, 10.6, 4.5, 4, 1], 170, ['scirocco'])
      : P('sandro', 'Sandro', 9, 'FWD', [r(6.5), 5.5, r(8.2), 5, 4, 2], 135, ['tuono']);
    return T('portobello', 'Portobello FC', 'PFC', PORTO, 0xffffff, 0xffffff, 0x3a3a48, 'plain', [tommaso, gigi, bea, dario, tito, last, nico]);
  }
  if (ep >= 14) {
    // terzo arco: la Nazionale dei grandi. Dario gioca con la Francia (episodi 16-18) e al suo posto c'è Axel.
    const rocca = P('rocca', 'Rocca', 4, 'DEF', [4.5, 6, 4.5, r(7.6), r(7.6), 2], 140, ['leone']);
    const leo = P('leo', 'Leo', 8, 'MID', [r(8), r(8), r(7.5), 5, 4, 2], 135, ['zero']);
    const axel = P('axel', 'Axel', 7, ep === 18 ? 'FWD' : 'MID', [r(7.4), r(7.2), r(8.4), 4.5, 4, 1], 140, ['vuoto']);
    const sandro = P('sandro', 'Sandro', 9, 'FWD', [r(6.5), 5.5, r(8.5), 5, 4, 2], 130, ['tuono']);
    const withDario = ep === 14 || ep === 18;
    const team = withDario ? [tommaso, gigi, rocca, dario, leo, ep === 18 ? axel : sandro, nico] : [tommaso, gigi, rocca, axel, leo, sandro, nico];
    return ep === 18
      ? T('portostelle', 'Portobello All Stars', 'PAS', PORTO, 0x3fd0ff, 0xffffff, 0x3a3a48, 'sash', team)
      : T('italiaA', 'Italia', 'ITA', AZZ, 0xffd23f, 0xffffff, 0x3a3a48, 'sash', team);
  }
  if (ep >= 10) {
    // tre anni dopo: la squadra è cresciuta (e dal ritorno di Leo ha anche lui)
    const mid2 = ep >= 12 ? P('leo', 'Leo', 8, 'MID', [r(8), r(8), r(7.5), 5, 4, 2], 130, ['zero']) : extra('spina', 'Spina', 8, 'MID', 8.6, 9);
    return T('italia18', 'Italia U18', 'I18', AZZ, 0xffffff, 0x1f3a6a, 0x3a3a48, 'sash', [
      tommaso,
      gigi,
      extra('valli', 'Valli', 3, 'DEF', 8.6, 6),
      dario,
      mid2,
      P('sandro', 'Sandro', 9, 'FWD', [r(6.5), 5.5, r(8.5), 5, 4, 2], 125, ['tuono']),
      nico,
    ]);
  }
  return T('italia', 'Italia U15', 'ITA', AZZ, 0xffffff, 0xffffff, 0x3a3a48, 'plain', [
    tommaso,
    gigi,
    extra('valli', 'Valli', 3, 'DEF', 7, 6),
    dario,
    extra('spina', 'Spina', 8, 'MID', 7, 9),
    P('sandro', 'Sandro', 9, 'FWD', [r(6.5), 5.5, r(8.5), 5, 4, 2], 115, ['tuono']),
    nico,
  ]);
}

function rivals(ep: number): LgTeam {
  switch (ep) {
    case 0:
      return T('santelmo', 'Collegio Sant\'Elmo', 'SEL', 0x8a1a2a, 0xffd23f, 0x1c1c26, 0x3a3a48, 'stripes', [
        P('tommaso', 'Ferri', 1, 'GK', [3, 5, 3, 4, 6, 7.5], 120, ['acciaio']),
        extra('se2', 'Bassi', 2, 'DEF', 4, 1), extra('se3', 'Corso', 3, 'DEF', 4, 4),
        extra('se6', 'Lauro', 6, 'MID', 4, 7), extra('se8', 'Pini', 8, 'MID', 4, 9),
        extra('se11', 'Gallo', 11, 'FWD', 4, 13), P('edo', 'Edo', 10, 'FWD', [5.5, 5, 5.5, 4, 3, 1], 90),
      ]);
    case 1:
      return T('faro', 'Scuola Faro Rosso', 'FAR', 0xe8443a, 0xffffff, 0xe8443a, 0x2f9a50, 'hoops', [
        extra('fa1', 'Moli', 1, 'GK', 7, 2), extra('fa2', 'Scoglio', 2, 'DEF', 7.2, 6), extra('fa3', 'Ancora', 3, 'DEF', 7.2, 10),
        extra('fa6', 'Remo', 6, 'MID', 6.5, 3), extra('fa8', 'Vela', 8, 'MID', 6.5, 12), extra('fa9', 'Prua', 9, 'FWD', 6.5, 4), extra('fa10', 'Boa', 10, 'FWD', 6.5, 7),
      ]);
    case 2:
    case 4: {
      const sandro = P('sandro', 'Fulmine', 9, 'FWD', [6.5, 5.5, ep === 4 ? 8.5 : 8, 5, 4, 2], 120, ['tuono']);
      const gk = ep === 4
        ? P('raffo', 'Raffo Nero', 1, 'GK', [3, 5, 3, 4, 6, 7.6], 125, ['gattonero'])
        : extra('mo1', 'Grigi', 1, 'GK', 6, 4);
      return T('monteruvido', 'Monteruvido', 'MON', 0xffd23f, 0x1c1c26, 0x1c1c26, 0x8a3fd0, 'stripes', [
        gk, extra('mo2', 'Pietra', 2, 'DEF', 6 + ep * 0.2, 8), extra('mo3', 'Roccia', 3, 'DEF', 6 + ep * 0.2, 1),
        extra('mo6', 'Larice', 6, 'MID', 6 + ep * 0.2, 6), extra('mo8', 'Abete', 8, 'MID', 6 + ep * 0.2, 9),
        extra('mo10', 'Cima', 10, 'FWD', 6, 3), sandro,
      ]);
    }
    case 3:
      return T('saline', 'Accademia Saline', 'SAL', 0x3fb8ff, 0xffffff, 0xffffff, 0xe8443a, 'half', [
        extra('sa1', 'Sorrentino', 1, 'GK', 7.3, 5), extra('sa2', 'Marea', 2, 'DEF', 7.3, 7), extra('sa3', 'Riva', 3, 'DEF', 7.3, 2),
        extra('sa6', 'Spuma', 6, 'MID', 7.3, 11), extra('sa8', 'Conchiglia', 8, 'MID', 7.3, 4),
        extra('sa9', 'Gabbia', 9, 'FWD', 7.3, 9), P('ivo', 'Ivo Brina', 10, 'FWD', [8, 6, 6.5, 4, 4, 1], 110, ['ondasalata']),
      ]);
    case 5:
      return T('messico', 'Messico U15', 'MEX', 0x1f8a4a, 0xffffff, 0xffffff, 0x3a3a48, 'plain', [
        extra('mx1', 'Ortega', 1, 'GK', 8.3, 3), extra('mx2', 'Ruiz', 2, 'DEF', 8.3, 8), extra('mx3', 'Soto', 3, 'DEF', 8.3, 1),
        extra('mx6', 'Vega', 6, 'MID', 8.3, 5), extra('mx8', 'Luna', 8, 'MID', 8.3, 12),
        extra('mx9', 'Cruz', 9, 'FWD', 8.3, 2), P('paco', 'Paco Herrera', 10, 'FWD', [7, 6.5, 8, 4, 4, 1], 120, ['serpente']),
      ]);
    case 6:
      return T('olanda', 'Olanda U15', 'OLA', 0xff8a2a, 0xffffff, 0xffffff, 0x1c1c26, 'plain', [
        P('bram', 'Bram Diga', 1, 'GK', [3, 5, 3, 5, 7, 9], 170, ['diga']),
        extra('ol2', 'Visser', 2, 'DEF', 7.8, 6), extra('ol3', 'Bakker', 3, 'DEF', 7.8, 9),
        extra('ol6', 'Smit', 6, 'MID', 7.8, 2), extra('ol8', 'Mulder', 8, 'MID', 7.8, 13),
        extra('ol9', 'Dekker', 9, 'FWD', 7.8, 4), extra('ol10', 'Meijer', 10, 'FWD', 7.8, 10),
      ]);
    case 7:
      return T('argentina', 'Argentina U15', 'ARG', 0x8fd8ff, 0xffffff, 0x1c1c26, 0xffd23f, 'stripes', [
        extra('ar1', 'Rojas', 1, 'GK', 8.7, 5), extra('ar2', 'Paz', 2, 'DEF', 8.7, 8), extra('ar3', 'Gil', 3, 'DEF', 8.7, 1),
        extra('ar5', 'Moreno', 5, 'MID', 8.7, 6), extra('ar8', 'Acosta', 8, 'MID', 8.7, 11),
        extra('ar9', 'Ibarra', 9, 'FWD', 8.7, 3), P('nacho', 'Nacho Ferreyra', 10, 'FWD', [8.5, 7, 8, 4, 4, 1], 130, ['tango', 'pampero']),
      ]);
    case 8:
      return norway();
    case 10:
      return T('zenith', 'Accademia Zenith', 'ZEN', 0x1c1c26, 0xc8d0e0, 0x1c1c26, 0xff5a5a, 'stripes', [
        P('oscar', 'Oscar Specchio', 1, 'GK', [3, 5, 3, 5, 7, 9], 150, ['specchio']),
        extra('ze2', 'Quarz', 2, 'DEF', 9.1, 5), extra('ze3', 'Basalto', 3, 'DEF', 9.1, 8),
        extra('ze6', 'Cobalto', 6, 'MID', 9.1, 3), extra('ze8', 'Argento', 8, 'MID', 9.1, 10),
        extra('ze9', 'Platino', 9, 'FWD', 9.1, 1), P('leo', 'Leo Zero', 10, 'FWD', [8.8, 7.8, 8.8, 4, 4, 1], 135, ['zero']),
      ]);
    case 11:
      return T('glorie', 'Vecchie Glorie del Porto', 'VGP', 0x1f3a6a, 0xf2f2f2, 0xf2f2f2, 0xffb21e, 'hoops', [
        extra('vg1', 'Zio Berto', 1, 'GK', 9.4, 6), extra('vg2', 'Capitan Remo', 2, 'DEF', 9.6, 2), extra('vg3', 'Nostromo', 3, 'DEF', 9.6, 11),
        extra('vg6', 'Gancio', 6, 'MID', 9.6, 4), extra('vg8', 'Sartiame', 8, 'MID', 9.6, 7),
        extra('vg9', 'Mastro Lino', 9, 'FWD', 9.6, 9), P('papa', 'Papà', 10, 'FWD', [9, 9.2, 9.4, 4, 4, 1], 150, ['ancora']),
      ]);
    case 12:
      return T('sirena', 'Atletico Sirena', 'SIR', 0x1f9ac8, 0xffffff, 0x1f9ac8, 0xffd23f, 'half', [
        extra('si1', 'Corallo', 1, 'GK', 10, 5), extra('si2', 'Madrepora', 2, 'DEF', 10, 8), extra('si3', 'Murena', 3, 'DEF', 10, 1),
        extra('si6', 'Perla', 6, 'MID', 10, 12), extra('si8', 'Nautilo', 8, 'MID', 10, 3),
        extra('si9', 'Delfina', 9, 'FWD', 10, 6), P('sira', 'Sira Mar', 10, 'FWD', [9.5, 8.5, 9, 4, 4, 1], 150, ['canto']),
      ]);
    case 13:
      return T('zenithprime', 'Zenith Prime', 'ZEP', 0x14141c, 0xffd23f, 0x14141c, 0xff5a5a, 'sash', [
        P('oscar', 'Oscar Specchio', 1, 'GK', [3, 5, 3, 5, 7, 9], 150, ['specchio']),
        extra('zp2', 'Titanio', 2, 'DEF', 8.5, 4), extra('zp3', 'Cromo', 3, 'DEF', 8.5, 7),
        extra('zp6', 'Iridio', 6, 'MID', 8.5, 2), extra('zp8', 'Osmio', 8, 'MID', 8.5, 9),
        extra('zp9', 'Rodio', 9, 'FWD', 8.5, 13), P('axel', 'Axel Kane', 10, 'FWD', [8.7, 8.5, 10, 4, 4, 1], 165, ['vuoto']),
      ]);
    case 14:
      return T('giappone', 'Giappone', 'GIA', 0x1f3a8a, 0xffffff, 0xffffff, 0xe8443a, 'plain', [
        P('takeda', 'Ren Takeda', 1, 'GK', [3, 5, 3, 5, 7, 9.2], 150, ['samurai']),
        extra('gi2', 'Mori', 2, 'DEF', 9.4, 3), extra('gi3', 'Ueda', 3, 'DEF', 9.4, 8),
        extra('gi6', 'Sato', 6, 'MID', 9.4, 11), extra('gi8', 'Kato', 8, 'MID', 9.4, 4),
        extra('gi9', 'Ono', 9, 'FWD', 9.4, 6), P('hoshi', 'Kenta Hoshi', 10, 'FWD', [9.2, 8.6, 9.2, 4, 4, 1], 150, ['stellacadente', 'ventaglio']),
      ]);
    case 15:
      return T('francia', 'Francia', 'FRA', 0x1f3a9a, 0xffffff, 0xffffff, 0xff8a2a, 'plain', [
        extra('fr1', 'Moreau', 1, 'GK', 10.1, 2),
        extra('fr2', 'Girard', 2, 'DEF', 10.1, 9), extra('fr3', 'Laurent', 3, 'DEF', 10.1, 5),
        P('dariofr', 'Dario Luna', 11, 'MID', [9, 9.4, 7.6, 5, 4, 2], 150, ['passoluna', 'lunanuova'], CAST.dario.face),
        extra('fr8', 'Roux', 8, 'MID', 10.1, 12),
        extra('fr9', 'Blanc', 9, 'FWD', 10.1, 7), P('theo', 'Théo Lumière', 10, 'FWD', [9.4, 8.6, 9.4, 4, 4, 1], 155, ['valzer', 'lumiere']),
      ]);
    case 16:
      return T('germania', 'Germania', 'GER', 0xf2f2f2, 0x1c1c26, 0x1c1c26, 0x5be37d, 'plain', [
        P('konrad', 'Konrad Fels', 1, 'GK', [3, 5, 3, 5, 7.5, 9.6], 175, ['fortezza']),
        extra('ge2', 'Wagner', 2, 'DEF', 9.5, 4), extra('ge3', 'Hoffmann', 3, 'DEF', 9.5, 10),
        extra('ge6', 'Krause', 6, 'MID', 9.5, 1), extra('ge8', 'Brandt', 8, 'MID', 9.5, 7),
        extra('ge9', 'Vogel', 9, 'FWD', 9.5, 3), P('lukas', 'Lukas Eisen', 10, 'FWD', [9, 8.6, 9.6, 5, 4, 1], 160, ['martello']),
      ]);
    case 17:
      return T('brasileA', 'Brasile', 'BRA', 0xffd23f, 0x3fae5a, 0x2f6fd0, 0x3a3a48, 'plain', [
        P('caio', 'Caio', 1, 'GK', [3, 5, 3, 4, 7.5, 9.8], 175, ['tucano', 'giungla']),
        extra('bb2', 'Souza', 2, 'DEF', 10.7, 7), extra('bb3', 'Alves', 3, 'DEF', 10.7, 4),
        extra('bb5', 'Duda', 5, 'MID', 10.7, 3), extra('bb8', 'Teo', 8, 'MID', 10.7, 12),
        extra('bb9', 'Biel', 9, 'FWD', 10.7, 6), P('rafa', 'Rafa Lima', 10, 'FWD', [10.4, 9, 9.8, 4, 4, 1], 180, ['colibri', 'solare', 'carnevale']),
      ]);
    case 18:
      return T('rivalimondo', 'Rivali del Mondo', 'RDM', 0x14141c, 0xffd23f, 0x14141c, 0xff8a2a, 'sash', [
        P('bram', 'Bram Diga', 1, 'GK', [3, 5, 3, 5, 7.5, 9.8], 180, ['diga']),
        P('even', 'Even Lund', 3, 'DEF', [7.5, 8, 8, 9, 9, 1], 150, []),
        P('erik', 'Erik Lund', 9, 'DEF', [8, 8, 9, 9, 9, 1], 150, ['valanga']),
        P('sira', 'Sira Mar', 6, 'MID', [10, 9, 9, 5, 5, 1], 160, ['canto']),
        P('paco', 'Paco Herrera', 8, 'MID', [9, 9, 9.4, 5, 5, 1], 150, ['serpente']),
        P('nacho', 'Nacho Ferreyra', 11, 'FWD', [9.8, 9, 9.4, 4, 4, 1], 160, ['tango', 'pampero']),
        P('rafa', 'Rafa Lima', 10, 'FWD', [10.4, 9, 9.8, 4, 4, 1], 170, ['colibri', 'solare']),
      ]);
    // ---------- quarto arco ----------
    case 19:
      return T('aurumgiovani', 'Real Aurum Giovani', 'RAG', 0xd8b030, 0x1c1c26, 0x1c1c26, 0x3fd0ff, 'stripes', [
        extra('ag1', 'Doblone', 1, 'GK', 10.9, 4), extra('ag2', 'Zecchino', 2, 'DEF', 10.9, 9), extra('ag3', 'Fiorino', 3, 'DEF', 10.9, 2),
        extra('ag6', 'Ducato', 6, 'MID', 10.9, 6), extra('ag8', 'Sesterzio', 8, 'MID', 10.9, 11),
        extra('ag9', 'Marengo', 9, 'FWD', 10.9, 3), P('carati', 'Gemma Carati', 10, 'FWD', [9.8, 8.8, 9.8, 4, 4, 1], 155, ['diamante']),
      ]);
    case 20:
      return T('scogliamare', 'Pescatori di Scogliamare', 'PSC', 0x2a6a7a, 0xf2f2f2, 0x1c2a3a, 0xffb21e, 'hoops', [
        P('arpione', 'Nonno Arpione', 1, 'GK', [3, 5, 3, 5, 7.5, 9.8], 170, ['rete']),
        extra('sc2', 'Cozza', 2, 'DEF', 10, 7), extra('sc3', 'Sgombro', 3, 'DEF', 10, 1),
        extra('sc6', 'Polpo', 6, 'MID', 10, 12), extra('sc8', 'Seppia', 8, 'MID', 10, 5),
        extra('sc9', 'Triglia', 9, 'FWD', 10, 8), P('marlin', 'Marlin Spada', 10, 'FWD', [9.6, 8.6, 10, 4, 4, 1], 160, ['arpionata']),
      ]);
    case 21:
      return T('vulcano', 'Vulcano FC', 'VUL', 0x2a1a1a, 0xff5a1a, 0x2a1a1a, 0xffd23f, 'half', [
        extra('vu1', 'Ossidiana', 1, 'GK', 9.4, 3), extra('vu2', 'Pomice', 2, 'DEF', 9.4, 10), extra('vu3', 'Tufo', 3, 'DEF', 9.4, 6),
        extra('vu6', 'Zolfo', 6, 'MID', 9.4, 2), extra('vu8', 'Scoria', 8, 'MID', 9.4, 13),
        extra('vu9', 'Cratere', 9, 'FWD', 9.4, 5), P('fumarola', 'Brace Fumarola', 10, 'FWD', [9.6, 8.6, 10, 4, 4, 1], 160, ['lapillo', 'colata']),
      ]);
    case 22:
      return T('corsari', 'Corsari di Levante', 'COR', 0x1c1c26, 0xe8443a, 0x1c1c26, 0x5be37d, 'sash', [
        P('benda', 'Occhio Benda', 1, 'GK', [3, 5, 3, 5, 7.5, 9.6], 170, ['forziere']),
        extra('co2', 'Cannone', 2, 'DEF', 9.9, 4), extra('co3', 'Bompresso', 3, 'DEF', 9.9, 11),
        extra('co6', 'Gabbiere', 6, 'MID', 9.9, 8), extra('co8', 'Polena', 8, 'MID', 9.9, 3),
        extra('co9', 'Mozzo', 9, 'FWD', 9.9, 12), P('sciabola', 'Jacopo Sciabola', 10, 'FWD', [9.8, 9, 9.6, 4, 4, 1], 165, ['arrembaggio', 'bordata']),
      ]);
    case 23:
      return T('realaurum', 'Real Aurum', 'RAU', 0xd8b030, 0x14141c, 0xf2f2f2, 0xff3fa4, 'sash', [
        P('lingotto', 'Lingotto', 1, 'GK', [3, 5, 3, 5, 7.5, 9.4], 170, ['cassaforte']),
        extra('ra2', 'Rubino', 2, 'DEF', 9.2, 6), extra('ra3', 'Smeraldo', 3, 'DEF', 9.2, 9),
        extra('ra6', 'Zaffiro', 6, 'MID', 9.2, 1), P('carati', 'Gemma Carati', 8, 'MID', [9.6, 9, 9.4, 5, 4, 1], 160, ['diamante']),
        extra('ra9', 'Topazio', 9, 'FWD', 9.2, 4), P('scirocco', 'Scirocco Onda', 10, 'FWD', [10, 9, 10.2, 4.5, 4, 1], 170, ['scirocco', 'miraggio']),
      ]);
    case 24:
      return T('isolasale', 'Isola di Sale', 'ISL', 0xf2f2f2, 0x3fd0ff, 0x3fd0ff, 0xffb21e, 'hoops', [
        P('libeccio', 'Nonno Libeccio', 1, 'GK', [3, 5, 3, 5, 7.5, 9.8], 165, ['conchiglia']),
        extra('is2', 'Corallina', 2, 'DEF', 10, 5), extra('is3', 'Gambero', 3, 'DEF', 10, 8),
        extra('is6', 'Ostrica', 6, 'MID', 10, 11), extra('is8', 'Gabbiano', 8, 'MID', 10, 2),
        P('marlin', 'Marlin Spada', 9, 'FWD', [9.6, 8.6, 10, 4, 4, 1], 160, ['arpionata']),
        P('ondina', 'Ondina Onda', 10, 'FWD', [10.2, 9, 9.6, 4, 4, 1], 165, ['girandola']),
      ]);
    default:
      return T('brasile', 'Brasile U15', 'BRA', 0xffd23f, 0x3fae5a, 0x2f6fd0, 0x3a3a48, 'plain', [
        P('caio', 'Caio', 1, 'GK', [3, 5, 3, 4, 7, 8.8], 150, ['tucano']),
        extra('br2', 'Souza', 2, 'DEF', 9.2, 7), extra('br3', 'Alves', 3, 'DEF', 9.2, 4),
        extra('br5', 'Duda', 5, 'MID', 9.2, 3), extra('br8', 'Teo', 8, 'MID', 9.2, 12),
        extra('br9', 'Biel', 9, 'FWD', 9.2, 6), P('rafa', 'Rafa Lima', 10, 'FWD', [9.5, 8, 8.5, 4, 4, 1], 150, ['colibri', 'solare']),
      ]);
  }
}

function norway(): LgTeam {
  const t = T('norvegia', 'Norvegia U15', 'NOR', 0xc8202a, 0x1f3a6a, 0xffffff, 0x3fd0ff, 'sash', [
    P('nordberg', 'Nordberg', 1, 'GK', [3, 5, 3, 4, 7, 8.5], 140, ['ghiaccio']),
    extra('no2', 'Haugen', 2, 'DEF', 9, 7), extra('no3', 'Dahl', 3, 'DEF', 9, 4),
    extra('no6', 'Berg', 6, 'MID', 9, 9), extra('no8', 'Moe', 8, 'MID', 9, 12),
    P('erik', 'Erik Lund', 9, 'FWD', [7.5, 7, 8.5, 4, 4, 1], 130, ['valanga']),
    P('even', 'Even Lund', 10, 'FWD', [7.5, 7.5, 8, 4, 4, 1], 130, []),
  ]);
  return t;
}
export function rivalTeam(ep: number): LgTeam {
  return applyLgTeam(rivals(ep));
}

/** Avversaria originale (senza personalizzazioni). */
export function rivalBase(ep: number): LgTeam {
  return rivals(ep);
}

// ---------- storia ----------

/** Battuta: `who` è un personaggio di CAST, 'narr' il narratore, 'title' un cartello. */
export interface LgLine {
  who: string;
  text: string;
  /** Ricordo: immagine color seppia. */
  fb?: boolean;
}

export type Trigger = 'start' | 'half' | 'goalFor' | 'goalAgainst' | 'rivalTech' | 'late';

export interface ScriptEvent {
  when: Trigger;
  /** 'rivalTech': quale tecnica avversaria; 'late': minuto dal quale scatta. */
  arg?: string | number;
  lines: LgLine[];
  /** Tecnica insegnata in quel momento. */
  unlock?: string;
  /** Energia restituita a un giocatore. */
  refill?: string;
}

export interface Episode {
  title: string;
  place: string;
  objective: Objective;
  /** Durata reale della partita (sul tabellone si vede sempre da 0' a 90'). */
  minutes: number;
  intro: LgLine[];
  win: LgLine[];
  lose: LgLine[];
  script: ScriptEvent[];
  /** Tecniche insegnate dalla storia all'inizio dell'episodio. */
  teaches?: string[];
  /** Infortunio: energia massima ridotta. */
  injured?: Record<string, number>;
  /** Colore del cielo dello stadio (per variare). */
  sky: number;
  night?: boolean;
  snow?: boolean;
  /** Si parte già con questo punteggio (per esempio sotto di due gol). */
  startScore?: [number, number];
}

const t = (a: string, b: string): LgLine => ({ who: 'title', text: `${a}\n${b}` });
const n = (text: string, fb = false): LgLine => ({ who: 'narr', text, fb });
const L = (who: string, text: string, fb = false): LgLine => ({ who, text, fb });

export const EPISODES: Episode[] = [
  {
    title: 'Il ragazzo col pallone',
    place: 'Portobello, il campo sulla collina',
    objective: { kind: 'segna', n: 1 },
    minutes: 30,
    sky: 0x7ac8ff,
    intro: [
      t('EPISODIO 1', 'IL RAGAZZO COL PALLONE'),
      n('Portobello, un paese di pescatori. Un ragazzino di undici anni scende dalla corriera con una valigia... e un pallone.'),
      L('nico', 'Eccomi, Portobello! Il mare, il porto... e quel campo lassù sulla collina!'),
      L('papa', 'Nico, il pallone è il tuo migliore amico. Se lo tratti bene, non ti tradirà mai.', true),
      L('nicokid', 'Papà, un giorno sentirai il mio nome anche in mezzo al mare!', true),
      L('edo', 'Ehi, nuovo! Questo campo è del Collegio Sant\'Elmo. E al nostro portiere nessuno ha mai segnato.'),
      L('tommaso', 'Io sono Tommaso Ferri. Nessun tiro entra nella mia porta. Mai.'),
      L('nico', 'Allora sarò il primo! Ragazzi del porto, si gioca!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Il campo del collegio è lunghissimo: da qui la porta sembra lontana un chilometro!')] },
      { when: 'goalFor', lines: [L('tommaso', 'Impossibile... ha segnato a ME?!')] },
    ],
    win: [
      L('tommaso', 'Nessuno mi aveva mai segnato. Nico Vento... ricorderò il tuo nome.'),
      L('nico', 'E io il tuo! Perché non vieni a giocare con noi al Portobello FC?'),
      n('Sulla collina, un uomo con gli occhiali scuri e una sciarpa grigia ha visto tutto.'),
      L('maestro', 'Quel ragazzo... calcia come qualcuno che conoscevo tanto tempo fa.'),
    ],
    lose: [L('tommaso', 'Te l\'avevo detto. Torna quando sarai pronto.')],
  },
  {
    title: 'Il Maestro nella nebbia',
    place: 'Portobello, la spiaggia all\'alba',
    objective: { kind: 'vinci' },
    minutes: 36,
    sky: 0xffb8a0,
    teaches: ['gabbiano', 'acciaio'],
    intro: [
      t('EPISODIO 2', 'IL MAESTRO NELLA NEBBIA'),
      n('All\'alba la spiaggia è avvolta dalla nebbia. Nico si allena da solo, tirando contro il muro del faro.'),
      L('maestro', 'Calci forte, ragazzo. Ma il tuo pallone vola dritto come un sasso.'),
      L('nico', 'E lei chi è?'),
      L('maestro', 'Chiamami Maestro. Guarda i gabbiani: salgono col vento e poi piombano giù sul pesce. Un tiro deve fare lo stesso.'),
      L('nico', 'Salire altissimo... e piombare giù all\'improvviso!'),
      n('NUOVA TECNICA: TIRO DEL GABBIANO! Sale oltre le nuvole e cade di colpo sotto la traversa.'),
      L('tommaso', 'Nico! Ho deciso: da oggi difendo la porta del Portobello FC. Con le mie MANI D\'ACCIAIO.'),
      L('bea', 'Prima partita di campionato: Scuola Faro Rosso. Hanno la difesa più dura della costa!'),
    ],
    script: [
      { when: 'start', lines: [L('maestro', 'Quando hai davanti un difensore, scegli bene: dribbling, passaggio o tiro. E guarda come si muove lui.')] },
      { when: 'goalFor', lines: [L('bea', 'Che tiro! Il pallone è sceso come un gabbiano!')] },
    ],
    win: [
      L('maestro', 'Non male. Ma il campionato è lungo... e a Monteruvido c\'è un ragazzo che tira come un temporale.'),
      L('nico', 'Un temporale? Non vedo l\'ora!'),
      n('Allenati col Maestro e vinci i duelli: con i Punti Leggenda impari nuove tecniche.'),
    ],
    lose: [L('maestro', 'Il gabbiano non si arrende alla prima onda. Riprova.')],
  },
  {
    title: 'Il fulmine di Monteruvido',
    place: 'Monteruvido, stadio di montagna',
    objective: { kind: 'nonperdere' },
    minutes: 36,
    sky: 0x5a5f80,
    night: true,
    intro: [
      t('EPISODIO 3', 'IL FULMINE DI MONTERUVIDO'),
      n('Monteruvido, un paese tra le montagne. Il cielo è nero. Tuona.'),
      L('sandro', 'Sei tu il ragazzino del porto? Io sono Sandro Fulmine. Il mio tiro non l\'ha mai fermato nessuno.'),
      L('tommaso', 'Fino a oggi.'),
      L('sandro', 'Ah sì? Allora preparati al TIRO TUONO. Lo sentirai arrivare da quaranta metri.'),
      L('bea', 'Attenti! Se Sandro prende palla, chiudetegli la strada prima che tiri!'),
      L('nico', 'Ragazzi, oggi basta non perdere. Difendiamo tutti insieme!'),
    ],
    script: [
      { when: 'rivalTech', arg: 'tuono', lines: [L('telecronista', 'Da quaranta metri?! Il pallone ruggisce come un tuono!'), L('tommaso', 'Le mie mani... tremano ancora.')] },
      { when: 'half', lines: [L('gigi', 'Se mi butto davanti al pallone con tutto il corpo... forse lo fermo!')] },
    ],
    win: [
      L('sandro', 'Hai resistito al mio tuono. Ci rivediamo in finale, Vento.'),
      L('nico', 'Ci conto, Fulmine!'),
      L('gigi', 'Ho capito una cosa: se mi metto davanti al pallone, divento un muro!'),
      n('Gigi può imparare la MURAGLIA UMANA con i Punti Leggenda.'),
    ],
    lose: [L('sandro', 'Torna sulla tua spiaggia, ragazzo del porto.')],
  },
  {
    title: 'La promessa sulla spiaggia',
    place: 'Portobello, la stazione',
    objective: { kind: 'vinci' },
    minutes: 40,
    sky: 0x7ac8ff,
    teaches: ['mezzaluna', 'passoluna'],
    intro: [
      t('EPISODIO 4', 'LA PROMESSA SULLA SPIAGGIA'),
      n('Tre anni prima.', true),
      L('nicokid', 'Dario! Prometti che un giorno giocheremo insieme in un vero stadio!', true),
      L('dariokid', 'Promesso. Il tuo vento e la mia luna: insieme saremo imbattibili.', true),
      n('Oggi. Un ragazzo con i capelli d\'argento scende dal treno.'),
      L('dario', 'Nico! Te l\'avevo promesso. Sono tornato.'),
      L('nico', 'Dario Luna! Ti ricordi ancora il nostro uno-due?'),
      L('dario', 'Come dimenticarlo? La DOPPIA MEZZALUNA: io giro a destra, tu a sinistra, e nessuno capisce più dov\'è il pallone.'),
      n('NUOVA COMBO: DOPPIA MEZZALUNA (Nico + Dario). NUOVA TECNICA: PASSAGGIO LUNA.'),
      L('bea', 'Semifinale contro l\'Accademia Saline. Il loro Ivo Brina dribbla come un\'onda!'),
    ],
    script: [
      { when: 'start', lines: [L('dario', 'Nico, quando un difensore ti chiude, chiamami: la mezzaluna non la ferma nessuno.')] },
      { when: 'goalFor', lines: [L('dario', 'Come ai vecchi tempi!')] },
    ],
    win: [
      L('bea', 'Siamo in finale! E indovinate contro chi...'),
      L('nico', 'Sandro Fulmine.'),
      L('maestro', 'Allenati, Nico. In finale ti servirà un tiro che non conosce distanza.'),
    ],
    lose: [L('dario', 'Non preoccuparti. Una promessa non scade.')],
  },
  {
    title: 'Tuono contro Vento',
    place: 'Finale del campionato regionale',
    objective: { kind: 'vinci' },
    minutes: 45,
    sky: 0xff9a5a,
    intro: [
      t('EPISODIO 5', 'TUONO CONTRO VENTO'),
      n('Finale del campionato regionale. Sugli spalti c\'è tutta Portobello.'),
      L('sandro', 'Ho un nuovo portiere: Raffo Nero. Lo chiamano il Gatto Nero.'),
      L('raffo', 'Non lascio passare neanche l\'aria. Ti mangio il pallone, Vento.'),
      L('maestro', 'Nico. Il campo è lungo, ma un tiro vero non conosce distanza.'),
      L('nico', 'Un tiro... che attraversa tutto il campo?'),
      L('maestro', 'Il BOLIDE COMETA. Quando avrai abbastanza Punti Leggenda, imparalo. E ricorda: ogni parata speciale stanca il portiere.'),
    ],
    script: [
      { when: 'rivalTech', arg: 'gattonero', lines: [L('raffo', 'Miao. Troppo facile.'), L('dario', 'Ogni volta che para così perde energia. Continuiamo a tirare!')] },
      { when: 'half', lines: [L('maestro', 'Il Gatto Nero è stanco: guarda la sua barra dell\'energia. Adesso!')] },
    ],
    win: [
      L('sandro', 'Hai vinto tu. Ma ho sentito una voce: la Nazionale vuole tutti e due.'),
      n('IL PORTOBELLO FC È CAMPIONE REGIONALE!'),
      L('maestro', 'È ora che tu veda il mondo, Nico.'),
    ],
    lose: [L('raffo', 'Il gatto ha sette vite. Tu no.')],
  },
  {
    title: 'La convocazione',
    place: 'Mondiali giovanili, girone',
    objective: { kind: 'vinci' },
    minutes: 45,
    sky: 0x7ac8ff,
    teaches: ['tuono'],
    intro: [
      t('EPISODIO 6', 'LA CONVOCAZIONE'),
      n('La lettera arriva un martedì: convocati in Nazionale Under 15 per i Mondiali giovanili!'),
      L('sandro', 'Compagni di squadra, Vento. Ma il numero 10 te lo devi guadagnare.'),
      L('nico', 'Allora giochiamo per vincere. Insieme!'),
      L('maestro', 'Indovinate chi è il nuovo allenatore della Nazionale.'),
      L('nico', 'MAESTRO?!'),
      L('maestro', 'Ho le mie ragioni. Primo avversario: il Messico. Il tiro di Paco Herrera curva come un serpente.'),
      n('Sandro Fulmine gioca con te: il TIRO TUONO è della tua squadra!'),
    ],
    script: [
      { when: 'rivalTech', arg: 'serpente', lines: [L('tommaso', 'Ha cambiato direzione tre volte in aria!')] },
      { when: 'goalFor', lines: [L('sandro', 'Non male, Vento. Ma il prossimo lo segno io.')] },
    ],
    win: [
      L('paco', 'Bravi, italiani. Ma il prossimo avversario è l\'Olanda... e lì c\'è la Diga.'),
      L('nico', 'La Diga?'),
    ],
    lose: [L('maestro', 'Al Mondiale non si perdona niente. Di nuovo.')],
  },
  {
    title: 'La Diga',
    place: 'Mondiali giovanili, seconda partita',
    objective: { kind: 'vinci' },
    minutes: 50,
    sky: 0x9ab8e0,
    intro: [
      t('EPISODIO 7', 'LA DIGA'),
      L('bram', 'Io sono Bram Diga. Il mare non passa la diga. Il pallone neanche.'),
      L('dario', 'Nico, è enorme... e ha energia da vendere.'),
      L('nico', 'Allora lo stanchiamo. Tanti tiri, e quando cede... il colpo finale!'),
      L('maestro', 'Ogni muro ha una crepa. E una combo vale più di un tiro solo.'),
    ],
    script: [
      { when: 'rivalTech', arg: 'diga', lines: [L('telecronista', 'Che parata! Sembra che la porta si sia chiusa da sola!')] },
      { when: 'late', arg: 55, lines: [L('bram', 'Ah... ah... le mie braccia...'), L('dario', 'Si sta stancando! Adesso, Nico!')] },
    ],
    win: [
      L('bram', 'La diga... si è rotta. Andate avanti, italiani.'),
      n('Quarti di finale conquistati. Ma quella notte, in allenamento...'),
    ],
    lose: [L('bram', 'Il mare non passa. Te l\'avevo detto.')],
  },
  {
    title: 'La ferita',
    place: 'Mondiali giovanili, quarti di finale',
    objective: { kind: 'vinci' },
    minutes: 50,
    sky: 0xd08a6a,
    injured: { nico: 0.6 },
    intro: [
      t('EPISODIO 8', 'LA FERITA'),
      n('La notte prima dei quarti, in allenamento, Nico cade male. La caviglia si gonfia.'),
      L('bea', 'Nico! Il medico dice che non dovresti giocare!'),
      L('nico', 'Non posso fermarmi proprio adesso.'),
      L('papa', 'Quando il mare è grosso, il marinaio non lascia la barca. Stringe i denti e rema.', true),
      L('maestro', 'Anch\'io ho giocato con una gamba ferita, una volta. Poi non ho giocato più. Risparmia le forze: usa i compagni.'),
      L('nico', 'Maestro... allora lei era...'),
      L('maestro', 'Un\'altra volta. Adesso c\'è l\'Argentina. E Nacho Ferreyra balla il tango col pallone.'),
      n('INFORTUNIO: Nico ha meno energia. Passa la palla e usa le combo!'),
    ],
    script: [
      { when: 'half', lines: [L('nico', 'La caviglia... brucia...'), L('sandro', 'Lascia fare a me per un po\', Vento. Il tuono ti copre le spalle!')] },
      { when: 'rivalTech', arg: 'tango', lines: [L('gigi', 'Ma dov\'è finito?! Ha ballato intorno a me!')] },
    ],
    win: [
      L('nacho', 'Con una caviglia sola mi hai battuto. Rispetto, amico.'),
      n('Semifinale! Ma la caviglia di Nico ha bisogno di riposo...'),
    ],
    lose: [L('maestro', 'Non arrenderti. Fidati dei compagni.')],
  },
  {
    title: 'Il gelo del Nord',
    place: 'Mondiali giovanili, semifinale',
    objective: { kind: 'vinci' },
    minutes: 55,
    sky: 0xc8d8e8,
    snow: true,
    intro: [
      t('EPISODIO 9', 'IL GELO DEL NORD'),
      n('Semifinale. Sullo stadio nevica.'),
      L('erik', 'Noi siamo i gemelli Lund.'),
      L('even', 'Due corpi, un solo tiro: la VALANGA GEMELLA.'),
      L('dario', 'Anche noi siamo in due, Nico. Ricordi la promessa?'),
      L('maestro', 'Il vostro legame è la vostra arma. Il TIRO ECLISSI: due piedi, un solo colpo.'),
      L('tommaso', 'Valanga o no, questa porta resta chiusa.'),
    ],
    script: [
      { when: 'rivalTech', arg: 'valanga', lines: [L('telecronista', 'I due gemelli calciano insieme! È una valanga!')] },
      { when: 'goalFor', lines: [L('dario', 'Nico, siamo a un passo dalla finale!')] },
    ],
    win: [
      L('erik', 'Finale meritata, italiani.'),
      n('Domani la finale del Mondiale giovanile. Contro il Brasile di Rafa Lima, il ragazzo che danza col pallone.'),
      L('maestro', 'Nico, stanotte ti racconterò una storia.'),
    ],
    lose: [L('even', 'La neve copre tutto. Anche i sogni.')],
  },
  {
    title: 'L\'alba della leggenda',
    place: 'Finale dei Mondiali giovanili',
    objective: { kind: 'vinci' },
    minutes: 60,
    sky: 0xffc07a,
    intro: [
      t('EPISODIO 10', 'L\'ALBA DELLA LEGGENDA'),
      n('Vent\'anni fa, una finale. Il numero 10 più forte d\'Italia si accascia a terra. Il ginocchio ha ceduto.', true),
      L('maestrogiovane', 'Non adesso... non proprio adesso...', true),
      L('maestro', 'Quel numero 10 ero io, Corrado Nebbia. Non ho mai finito quella partita.'),
      L('nico', 'Maestro... allora la finiamo insieme. Oggi.'),
      L('rafa', 'Ehi, Vento! Il campo è grande, ma io ci ballo sopra. Vediamo chi arriva prima in porta.'),
      L('nico', 'Il campo può essere lungo quanto vuoi. Io arrivo in fondo!'),
    ],
    script: [
      { when: 'rivalTech', arg: 'colibri', lines: [L('telecronista', 'Rafa Lima vola sul campo come un colibrì!')] },
      {
        when: 'late',
        arg: 50,
        unlock: 'aurora',
        refill: 'nico',
        lines: [
          L('maestro', 'Nico! Il gabbiano sale, la cometa attraversa il cielo... e poi arriva l\'alba. Metti tutto in un solo tiro!'),
          L('nico', 'Il... TIRO DELL\'AURORA!'),
          n('NUOVA TECNICA: TIRO DELL\'AURORA! L\'energia di Nico torna al massimo.'),
        ],
      },
    ],
    win: [
      L('rafa', 'Che tiro... sembrava il sole che sorge. Complimenti, campione.'),
      n('L\'ITALIA È CAMPIONE DEL MONDO GIOVANILE!'),
      L('maestro', 'Adesso la mia partita è finita davvero. Grazie, Nico.'),
      L('nico', 'È solo l\'inizio, Maestro. Il prossimo sogno sono i Mondiali dei grandi!'),
      t('FINE', 'LA LEGGENDA CONTINUA'),
    ],
    lose: [L('rafa', 'Ancora un ballo, Vento?')],
  },
  // ---------- secondo arco: OLTRE L'ALBA ----------
  {
    title: 'L\'Accademia Zenith',
    place: 'Accademia Zenith, il campo di cristallo',
    objective: { kind: 'nonperdere' },
    minutes: 55,
    sky: 0x9aa8c8,
    intro: [
      t('EPISODIO 11', 'L\'ACCADEMIA ZENITH'),
      n('Tre mesi dopo il Mondiale. Il Maestro è sparito: ha lasciato solo un biglietto sulla porta del faro, "Torno presto".'),
      L('bea', 'Nico, è arrivata una lettera per te. Dall\'Accademia Zenith, la scuola dei campioni!'),
      L('nico', 'Zenith? Quella dove si entra solo con la borsa di studio?'),
      L('kane', 'Benvenuto, Vento. Io sono il Direttor Kane. Qui il calcio è una scienza: niente istinto, niente cuore. Solo numeri.'),
      L('dario', 'Nico, non mi piace. Il pallone non è una formula.'),
      L('kane', 'Allora giocate contro i miei ragazzi. Il capitano è Leo Zero: non ha mai sbagliato un passaggio.'),
      L('leo', 'Non ho tempo per le leggende. Fatevi vedere.'),
      L('nico', 'Va bene. Ma se non perdiamo, la scienza dovrà imparare qualcosa dal cuore!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Un campo di cristallo, divise nere e argento. L\'Accademia Zenith non sembra giocare: sembra calcolare.')] },
      { when: 'rivalTech', arg: 'specchio', lines: [L('oscar', 'Ho già visto questo tiro. Mille volte.'), L('tommaso', 'Para come se leggesse nel pensiero!')] },
      { when: 'rivalTech', arg: 'zero', lines: [L('telecronista', 'Il TIRO ZERO ASSOLUTO! Il pallone si congela a mezz\'aria... e poi esplode!')] },
      { when: 'half', lines: [L('dario', 'Nico, hanno studiato tutti i nostri movimenti. Dobbiamo fare qualcosa che non c\'è nei loro numeri!')] },
    ],
    win: [
      L('leo', 'Non è possibile. Nessuno... mi aveva mai tolto la palla così.'),
      L('nico', 'Non è stata la palla, Leo. È stato il divertimento.'),
      L('kane', 'Interessante. Molto interessante. Ci rivedremo, Vento.'),
      n('Nel buio degli spalti, qualcuno ha lasciato una busta: "Chiedi a tuo padre cosa successe vent\'anni fa."'),
    ],
    lose: [L('kane', 'I numeri non mentono, ragazzo.')],
  },
  {
    title: 'La lettera di Papà',
    place: 'Portobello, il molo dei pescatori',
    objective: { kind: 'segna', n: 3 },
    minutes: 55,
    sky: 0xffb070,
    intro: [
      t('EPISODIO 12', 'LA LETTERA DI PAPÀ'),
      n('Al tramonto, sul molo, Nico mostra la busta a suo padre.'),
      L('papa', 'Quindi l\'hai trovata. Vent\'anni fa giocavo nella squadra del Maestro. Corrado Nebbia era il nostro numero 10.'),
      L('papa', 'Il nostro direttore, quello che spingeva tutti oltre il limite... si chiamava Viktor Kane.', true),
      L('maestrogiovane', 'Il ginocchio mi fa male, direttore...', true),
      L('kane', 'Il dolore passa. Le finali no. Giocherai.', true),
      L('nico', 'È stato lui a fargli giocare quella finale con il ginocchio rotto?!'),
      L('papa', 'Sì. E oggi cerca nuovi ragazzi da far giocare così. Io non posso fermarlo da solo...'),
      L('nico', 'Papà, allora giochiamo. Tu e i tuoi vecchi compagni del porto contro di noi: ho bisogno di capire cosa vuol dire giocare col cuore.'),
      L('papa', 'Sul serio? Le Vecchie Glorie non perdonano, figliolo. Tira fuori tutto.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Pescatori contro ragazzini, con il mare come tribuna! Papà Vento in campo con la maglia a righe!')] },
      { when: 'rivalTech', arg: 'ancora', lines: [L('papa', 'Questo era il tiro che mi insegnò tuo nonno. L\'ancora non si muove!'), L('tommaso', 'Pesa come un\'ancora vera!')] },
      { when: 'goalFor', lines: [L('papa', 'Così, Nico! Così si gioca!')] },
      { when: 'half', lines: [L('dario', 'Tuo padre è fortissimo! Ma hai visto come sorride?')] },
    ],
    win: [
      L('papa', 'Sei diventato più forte di me. Ricordati: il pallone ti segue solo se lo ami.'),
      L('nico', 'Papà, la prossima volta non ti faccio vincere.'),
      n('Papà apre un baule: dentro c\'è la vecchia maglia del Maestro, con un biglietto: "Per chi finirà la mia partita."'),
      L('bea', 'Coppa dei Giovani Campioni, semifinale. E c\'è un nome nuovo: Atletico Sirena.'),
    ],
    lose: [L('papa', 'Non è finita, figliolo. Il mare ha sempre un\'altra onda.')],
  },
  {
    title: 'Notte di tempesta',
    place: 'Coppa dei Giovani Campioni, semifinale',
    objective: { kind: 'vinci' },
    minutes: 60,
    sky: 0x3a4a6a,
    night: true,
    intro: [
      t('EPISODIO 13', 'NOTTE DI TEMPESTA'),
      n('Semifinale della Coppa dei Giovani Campioni. Il cielo sopra lo stadio è nero come l\'inchiostro.'),
      L('sira', 'Io sono Sira Mar, capitana dell\'Atletico Sirena. Il mio dribbling è una canzone: quando la senti, è già troppo tardi.'),
      L('nico', 'Ho già sentito un dribbling così, sul mare. Ma non ho paura.'),
      L('leo', 'Aspetta, Vento.'),
      L('nico', 'Leo Zero?! Che ci fai qui, senza la divisa della Zenith?'),
      L('leo', 'Ho lasciato l\'Accademia. Kane mi ha fatto giocare con una caviglia incrinata. Ho capito cosa intendevi.'),
      L('nico', 'Allora gioca con noi. Dario, fai posto in mezzo al campo!'),
      L('dario', 'Il mio uno-due ha sempre posto per un amico.'),
      n('LEO ZERO SI UNISCE ALLA SQUADRA!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Tuoni e fulmini, ma in campo nessuno ha paura. Chi arriverà in finale?')] },
      { when: 'rivalTech', arg: 'canto', lines: [L('telecronista', 'Ha ballato come un\'onda! Il difensore è rimasto a guardare!'), L('gigi', 'Dove... dov\'è finita?!')] },
      { when: 'goalFor', lines: [L('leo', 'Un gol. Però ne manca ancora uno, Vento.')] },
      { when: 'half', lines: [L('sira', 'Siete bravi, ma stasera la tempesta è dalla mia parte!'), L('nico', 'Allora la attraverseremo!')] },
    ],
    win: [
      L('sira', 'Che partita. Il mio canto non ha fermato il vento... per questa volta.'),
      L('leo', 'Finale. Contro Zenith Prime.'),
      L('nico', 'Contro Kane.'),
      n('Quella sera, nello spogliatoio, Papà consegna a Nico la maglia numero 10 del Maestro.'),
    ],
    lose: [L('sira', 'La tempesta è passata. Ma tu sei rimasto a terra.')],
  },
  {
    title: 'L\'ultimo fischio',
    place: 'Finale della Coppa dei Giovani Campioni',
    objective: { kind: 'vinci' },
    minutes: 66,
    sky: 0xff8a5a,
    intro: [
      t('EPISODIO 14', 'L\'ULTIMO FISCHIO'),
      n('Lo stadio è pieno. Dalla tribuna d\'onore, un uomo con la sciarpa grigia guarda in silenzio.'),
      L('nico', 'Maestro!'),
      L('maestro', 'Sono tornato per l\'ultimo fischio, Nico. Quello che venti anni fa non ho sentito.'),
      L('kane', 'Corrado. Ti ricordi come finì l\'ultima volta? Il ginocchio, il silenzio...'),
      L('maestro', 'Mi ricordo anche chi mi disse di continuare. Oggi è diverso. Oggi, in campo, ci sono ragazzi liberi.'),
      L('axel', 'Mio padre dice che il talento va sfruttato. Io sono la prova. Sono Axel Kane, e il mio TIRO DEL VUOTO non lo ferma nessuno.'),
      L('nico', 'Mi basta una cosa, Axel: giocare. Ragazzi... è la nostra ultima partita insieme!'),
      L('dario', 'Il vento, la luna, il tuono... e tutti gli altri.'),
      L('leo', 'E lo zero che diventa tutto.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Eccoci alla finale! Da una parte il cuore del Portobello, dall\'altra la scienza dell\'Accademia Zenith!')] },
      { when: 'rivalTech', arg: 'vuoto', lines: [L('telecronista', 'IL TIRO DEL VUOTO! Il pallone è sparito... è già in porta?!'), L('tommaso', 'Non ho nemmeno visto da dove è passato!')] },
      { when: 'rivalTech', arg: 'specchio', lines: [L('oscar', 'Ogni tiro ha un riflesso. Il tuo è il più evidente.')] },
      { when: 'half', lines: [L('maestro', 'Non cercate di battere i loro numeri. Superateli. Suonate un\'altra musica.')] },
      {
        when: 'late',
        arg: 55,
        unlock: 'nova',
        refill: 'nico',
        lines: [
          L('maestro', 'Nico. L\'alba è solo l\'inizio. Dopo l\'alba arriva un\'altra cosa: una stella intera.'),
          L('nico', 'Il vento che accende una stella... TIRO NOVA!'),
          n('NUOVA TECNICA: TIRO NOVA! L\'energia di Nico torna al massimo.'),
        ],
      },
    ],
    win: [
      L('axel', 'Mio padre ha sempre detto che le leggende non esistono. Mi sbagliavo.'),
      L('kane', 'Il... tabellone dice che abbiamo perso. I numeri hanno sbagliato.'),
      L('maestro', 'I numeri non sbagliano, Viktor. Dimenticano solo di contare la gioia.'),
      n('IL PORTOBELLO È CAMPIONE DEI GIOVANI CAMPIONI!'),
      L('nico', 'Grazie, Maestro. Per tutto.'),
      L('maestro', 'Adesso il fischio l\'ho sentito. È stato bellissimo.'),
      t('FINE DEL SECONDO ARCO', 'OLTRE L\'ALBA'),
    ],
    lose: [L('axel', 'Il vuoto vince sempre.')],
  },
  // ---------- terzo arco: IL VENTO DEL MONDO ----------
  {
    title: 'Azzurro',
    place: 'Mondiale dei grandi, girone',
    objective: { kind: 'vinci' },
    minutes: 60,
    sky: 0x6ab0ff,
    teaches: ['zero'],
    intro: [
      t('EPISODIO 15', 'AZZURRO'),
      n('Tre anni dopo. Nico ha diciotto anni e una lettera in mano: convocato nella Nazionale dei grandi per il Mondiale.'),
      L('ct', 'Sono Marta Galli, la tua commissaria tecnica. Ti ho chiamato per il tuo coraggio. Ma qui il coraggio non basta.'),
      L('rocca', 'Bastiano Rocca, capitano. Trentasei anni, tre Mondiali. Questo è il mio ultimo.'),
      L('rocca', 'E non lo butto via per un ragazzino che tira i gabbiani. Qui non siamo a Portobello.'),
      L('nico', 'Allora glielo dimostro in campo, capitano.'),
      L('hoshi', 'Nico Vento! Sono Kenta Hoshi, il numero 10 del Giappone. Ho visto il tuo Tiro dell\'Aurora in TV.'),
      L('hoshi', 'Da quel giorno mi alleno ogni notte per superarlo. Il mio TIRO STELLA CADENTE è pronto.'),
      L('takeda', 'E se il tuo tiro passa Kenta, trova me. Ren Takeda. La porta del Giappone è un tempio.'),
      L('leo', 'Nico, finalmente posso usarlo per la Nazionale. Il mio TIRO ZERO ASSOLUTO è tuo, quando vuoi.'),
      n('LEO PUÒ USARE IL TIRO ZERO ASSOLUTO!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Si apre il Mondiale! Italia contro Giappone, e l\'Italia schiera tre ragazzi della vecchia Under 15!')] },
      { when: 'rivalTech', arg: 'stellacadente', lines: [L('telecronista', 'Il pallone sale fino alle luci dello stadio... e cade come una stella!'), L('tommaso', 'Brucia ancora nelle mani!')] },
      { when: 'rivalTech', arg: 'samurai', lines: [L('takeda', 'Un solo taglio. La porta resta chiusa.')] },
      { when: 'goalFor', lines: [L('rocca', 'Hm. Non male, ragazzino. Non male.')] },
      { when: 'half', lines: [L('rocca', 'Vento. Nel secondo tempo il pallone te lo passo io. Non farmi pentire.'), L('nico', 'Capitano... grazie!')] },
    ],
    win: [
      L('hoshi', 'La mia stella è caduta... ma ha visto il vento da vicino. Ci rivediamo, Nico.'),
      L('rocca', 'D\'accordo. La fascia la porto ancora io. Ma da oggi la squadra ti segue.'),
      n('Quella sera, in albergo, Dario risponde a una telefonata. Quando chiude, ha gli occhi lucidi.'),
      L('dario', 'Nico... devo partire. Stanotte. Mi dispiace.'),
      L('nico', 'Partire? Dario, siamo al Mondiale!'),
      L('dario', 'Lo so. Ti spiegherò. Te lo prometto.'),
    ],
    lose: [L('rocca', 'Visto? Il Mondiale non aspetta i ragazzini.')],
  },
  {
    title: 'Luna contro Vento',
    place: 'Mondiale dei grandi, ottavi di finale',
    objective: { kind: 'vinci' },
    minutes: 62,
    sky: 0xa07ad0,
    teaches: ['vuoto'],
    intro: [
      t('EPISODIO 16', 'LUNA CONTRO VENTO'),
      n('Il giorno degli ottavi. Nello spogliatoio della Francia, un ragazzo con i capelli d\'argento si allaccia gli scarpini.'),
      L('dariofr', 'Mia madre è francese, Nico. Sono cresciuto a Lione con lei, prima di venire a Portobello.'),
      L('mamma', 'Il mio sogno è sempre stato vederlo con la maglia blu del mio paese. Il medico dice che devo riposare... ma oggi sono qui.', true),
      L('dariofr', 'Gioco per lei. Solo questa volta. Perdonami.'),
      L('nico', 'Non c\'è niente da perdonare. Ci eravamo promessi di giocare in un vero stadio... non abbiamo mai detto da che parte!'),
      L('theo', 'Théo Lumière. Con Dario a centrocampo, la Francia brilla due volte. Il mio VALZER DI LUCE vi farà girare la testa.'),
      L('axel', 'Vento. Mi serve un posto in squadra.'),
      L('nico', 'Axel Kane?!'),
      L('axel', 'La commissaria mi ha chiamato al posto di Dario. Non gioco per mio padre. Voglio capire cosa si prova a divertirsi.'),
      n('AXEL KANE SI UNISCE ALLA SQUADRA! Senza Dario le combo con lui non ci sono: prova il TIRO CREPUSCOLO con Axel.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Che storia! I due ragazzi della promessa sulla spiaggia, uno contro l\'altro!')] },
      { when: 'rivalTech', arg: 'lunanuova', lines: [L('dariofr', 'La LUNA NUOVA. Quella che non si vede.'), L('gigi', 'Era davanti a me... e poi non c\'era più!')] },
      { when: 'rivalTech', arg: 'passoluna', lines: [L('nico', 'Il passaggio luna... adesso è contro di noi.')] },
      { when: 'rivalTech', arg: 'valzer', lines: [L('telecronista', 'Théo Lumière gira su sé stesso come in un valzer!')] },
      { when: 'goalFor', lines: [L('dariofr', 'Bel gol, Nico. Non mi aspettavo niente di meno.')] },
      { when: 'half', lines: [L('mamma', 'Dario! Gioca col sorriso, come quando eri piccolo!'), L('axel', 'Vento, guarda: anche lui sorride. È strano giocare così?'), L('nico', 'È il modo più bello che c\'è.')] },
    ],
    win: [
      L('dariofr', 'La luna ha perso... e io non sono mai stato così felice di perdere.'),
      L('mamma', 'Hai giocato col cuore, Dario. Il colore della maglia non conta.'),
      L('dariofr', 'Nico, adesso vinci anche per me. La sciarpa la porto a righe: metà blu, metà azzurra.'),
      n('Ai quarti, l\'Italia passa contro gli Stati Uniti. In semifinale c\'è la Germania. Sulla sua panchina siede un uomo con gli occhiali scuri.'),
      L('kane', 'Ciao, Axel. Ti sono mancato?'),
      L('axel', '...Papà.'),
    ],
    lose: [L('dariofr', 'Stavolta la luna ha oscurato il vento. Rialzati, Nico.')],
  },
  {
    title: 'La fortezza di Kane',
    place: 'Mondiale dei grandi, semifinale',
    objective: { kind: 'vinci' },
    minutes: 64,
    sky: 0x4a5a7a,
    night: true,
    injured: { tommaso: 0.75 },
    intro: [
      t('EPISODIO 17', 'LA FORTEZZA DI KANE'),
      n('Il Direttor Kane è il nuovo commissario tecnico della Germania. E ha portato con sé il suo metodo.'),
      L('kane', 'Lukas Eisen: cento tiri al giorno da quando aveva sei anni. Konrad Fels: mai un gol subito in allenamento. Perfetti.'),
      L('lukas', 'Il direttore dice che il calcio è un martello. Io colpisco finché il muro non cade.'),
      L('konrad', 'Nessun muro cade, qui. Questa è LA FORTEZZA.'),
      L('tommaso', 'Ho preso un colpo alla mano contro il tiro di Théo. Gioco lo stesso. Non chiedetemi di stare fuori.'),
      L('kane', 'Axel, è l\'ultima occasione. Torna con me e ti renderò il più grande di tutti.'),
      L('axel', 'Il più grande? Io volevo solo che tu mi guardassi giocare. Adesso gioco per loro.'),
      n('INFORTUNIO: Tommaso ha meno energia. Proteggi la porta e non lasciare tirare Lukas!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Semifinale sotto le stelle! La Germania di Kane non ha ancora subito un gol in tutto il Mondiale!')] },
      { when: 'rivalTech', arg: 'martello', lines: [L('telecronista', 'Il TIRO MARTELLO! Sembra che la traversa tremi ancora!'), L('tommaso', 'La mano... non importa. Ancora!')] },
      { when: 'rivalTech', arg: 'fortezza', lines: [L('konrad', 'Te l\'avevo detto. La fortezza non cade.'), L('leo', 'Ogni parata così lo stanca. Continuiamo a tirare!')] },
      { when: 'goalFor', lines: [L('axel', 'Papà, guarda! Hai visto? Questo è divertimento!')] },
      { when: 'half', lines: [L('lukas', 'La gamba... fa male. Ma il direttore dice di continuare.'), L('nico', 'Lukas, nessuna partita vale una gamba. Fermati, se serve. Il pallone ti aspetta.')] },
      {
        when: 'late',
        arg: 50,
        refill: 'tommaso',
        lines: [
          L('rocca', 'Tommaso! Quelle mani hanno fermato il mondo intero. Ancora quindici minuti e poi le metti nel ghiaccio!'),
          L('tommaso', 'Agli ordini, capitano. MANI D\'ACCIAIO... ancora una volta!'),
          n('L\'energia di Tommaso torna al massimo!'),
        ],
      },
    ],
    win: [
      L('lukas', 'Abbiamo perso. Ma... è la prima volta che una partita mi piace così tanto.'),
      L('kane', 'Corrado aveva ragione. Ho contato tutto... tranne la gioia.'),
      L('axel', 'Papà, vieni a vedere la finale. Dagli spalti. Come un tifoso qualunque.'),
      L('kane', '...Mi siederò in ultima fila.'),
      n('In finale c\'è il Brasile. E il suo numero 10 è un vecchio amico.'),
      L('rafa', 'Cinque anni che aspetto questo ballo, Vento. Stavolta la musica la scelgo io.'),
    ],
    lose: [L('kane', 'I numeri vincono ancora, Axel. Torna a casa.')],
  },
  {
    title: 'Il cielo sopra il mondo',
    place: 'Finale del Mondiale dei grandi',
    objective: { kind: 'vinci' },
    minutes: 70,
    sky: 0xffa860,
    intro: [
      t('EPISODIO 18', 'IL CIELO SOPRA IL MONDO'),
      n('La finale. Centomila persone. In tribuna, uno accanto all\'altro: il Maestro, Papà, Bea, Dario con la sciarpa a righe... e in ultima fila, il Direttor Kane.'),
      L('rocca', 'Ragazzi, questa è la mia ultima partita. Vent\'anni di calcio. Fatemela ricordare.'),
      L('rafa', 'Il Brasile ha una danza nuova: la SAMBA DEL CARNEVALE. Nessuno è mai riuscito a seguirla.'),
      L('caio', 'E se anche ci riesci, trovi me. Il mio RUGGITO DELLA GIUNGLA fa tremare la rete.'),
      L('maestro', 'Nico. Vent\'anni fa non ho finito una finale. Tre anni fa l\'abbiamo finita insieme. Oggi è tutta tua.'),
      L('nico', 'No, Maestro. È di tutti. Di chi è in campo e di chi è lassù.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Italia contro Brasile, la finale del Mondiale! Il ragazzo del porto contro il ragazzo che danza!')] },
      { when: 'rivalTech', arg: 'carnevale', lines: [L('telecronista', 'La SAMBA DEL CARNEVALE! Rafa Lima ha fatto ballare mezza difesa!'), L('rocca', 'Ah, la gioventù... ma il vecchio leone morde ancora!')] },
      { when: 'rivalTech', arg: 'giungla', lines: [L('caio', 'ROAAAR! La giungla non perdona!')] },
      { when: 'goalFor', lines: [L('dario', 'NICOOO! Lo sapevo! Lo sapevo!')] },
      { when: 'half', lines: [L('dario', 'Nico! Il vento non ha bisogno della luna per soffiare. Ha bisogno di tutti noi!'), L('papa', 'Rema, figliolo. Il porto è vicino.')] },
      {
        when: 'late',
        arg: 58,
        unlock: 'eterno',
        refill: 'nico',
        lines: [
          L('maestro', 'Il gabbiano, la cometa, l\'aurora, la nova... ogni tiro che hai imparato è un vento diverso.'),
          L('papa', 'E il mare li porta tutti, Nico. Tutti insieme.'),
          L('nico', 'Tutti i venti del mondo... in un solo tiro! TIRO DEL VENTO ETERNO!'),
          n('NUOVA TECNICA: TIRO DEL VENTO ETERNO! L\'energia di Nico torna al massimo.'),
        ],
      },
    ],
    win: [
      n('L\'ITALIA È CAMPIONE DEL MONDO!'),
      L('rafa', 'Hai danzato meglio di me, stavolta. Ma il ballo non finisce mai, amico.'),
      L('rocca', 'Vent\'anni ad aspettare questa coppa. Tieni, Vento: la fascia da capitano adesso è tua.'),
      L('nico', 'Capitano... la porterò con onore.'),
      L('kane', 'Ho applaudito. Non lo facevo da trent\'anni.'),
      L('maestro', 'Nico, una sola cosa: domenica tutti a Portobello. Sul campo della collina.'),
    ],
    lose: [L('rafa', 'Il carnevale vince sempre. Ma ti aspetto per la rivincita, Vento.')],
  },
  {
    title: 'La partita delle stelle',
    place: 'Portobello, il campo sulla collina',
    objective: { kind: 'vinci' },
    minutes: 60,
    sky: 0x7ac8ff,
    intro: [
      t('EPISODIO 19', 'LA PARTITA DELLE STELLE'),
      n('Una domenica di sole, sul vecchio campo della collina. Tutta Portobello è seduta sull\'erba.'),
      L('maestro', 'Ho invitato qualche amico. Tutti quelli che vi hanno resi più forti.'),
      L('erik', 'Noi siamo venuti dalla Norvegia.'),
      L('even', 'Con la neve nella valigia.'),
      L('sira', 'E io ho portato la tempesta. Per sicurezza.'),
      L('nacho', 'Un ultimo tango, amigo?'),
      L('rafa', 'I RIVALI DEL MONDO contro i ragazzi del porto. Che bella festa!'),
      L('dario', 'Nico, stavolta sono dalla tua parte. Come promesso, tanto tempo fa.'),
      L('kane', 'E io faccio l\'arbitro. Tranquilli: oggi conto solo i gol.'),
      L('nico', 'Allora contiamone tanti! Ragazzi del porto... si gioca!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Che squadre! Non c\'è una coppa in palio, solo il divertimento. È la partita più bella dell\'anno!')] },
      { when: 'rivalTech', arg: 'valanga', lines: [L('even', 'La valanga è tornata!'), L('tommaso', 'Stavolta non mi fa paura!')] },
      { when: 'rivalTech', arg: 'canto', lines: [L('sira', 'Senti il mio canto, Gigi?'), L('gigi', 'Sì... e non mi piace per niente!')] },
      { when: 'goalFor', lines: [L('dario', 'Come ai vecchi tempi, Nico!')] },
      { when: 'half', lines: [L('papa', 'Nico, guarda lassù: la corriera è appena arrivata.'), L('nico', 'Chi c\'è sulla corriera?')] },
    ],
    win: [
      L('rafa', 'Che festa! Il prossimo anno la facciamo a Rio.'),
      n('Dalla corriera scende un ragazzino di undici anni. Ha una valigia... e un pallone.'),
      L('nico', 'Ehi! Sei nuovo? Vuoi giocare con noi?'),
      L('maestro', 'Hai visto, Nico? Il vento ha fatto il giro del mondo. E adesso ricomincia.'),
      L('papa', 'Te lo ricordi? "Un giorno sentirai il mio nome in mezzo al mare."'),
      L('nico', 'E tu l\'hai sentito, papà?'),
      L('papa', 'In tutti i mari del mondo, figliolo.'),
      t('FINE DEL TERZO ARCO', 'IL VENTO DEL MONDO'),
    ],
    lose: [L('nacho', 'Si rigioca! Alla festa si rigioca sempre!')],
  },
  // ---------- quarto arco: LA NUOVA MAREA ----------
  {
    title: 'Il ragazzo della corriera',
    place: 'Portobello, il campo sulla collina',
    objective: { kind: 'vinci' },
    minutes: 56,
    sky: 0x8ad0ff,
    teaches: ['risacca'],
    intro: [
      t('EPISODIO 20', 'IL RAGAZZO DELLA CORRIERA'),
      n('Il giorno dopo la festa. Il ragazzino della corriera è ancora sul campo della collina, da solo, a palleggiare contro il vento.'),
      L('tito', '...Mi chiamo Tito. Tito Onda. Vengo dall\'Isola di Sale. Cerco mio fratello.'),
      L('nico', 'Tuo fratello gioca a calcio?'),
      L('tito', 'Tre anni fa è partito con un pallone e una promessa: "Torno quando sarò il più forte." Non è più tornato.'),
      L('rocca', 'Ragazzi, una notizia: ho appeso gli scarpini al chiodo, e il Portobello mi ha chiesto di allenarlo. Il capitano adesso sei tu, Vento.'),
      n('Una macchina dorata si ferma a bordo campo. Ne scende un uomo con il cappotto di pelliccia e gli occhiali d\'oro.'),
      L('ferrante', 'Mida Ferrante, presidente del Real Aurum. Ho comprato il terreno di questa collina. Qui sorgerà il Centro Commerciale Aurum.'),
      L('bea', 'COSA?! Questo è il campo dove è nato tutto!'),
      L('ferrante', 'I ricordi non pagano le bollette, signorina. Ma sono un uomo di sport: battete i miei ragazzi, e vi darò una possibilità.'),
      L('tito', 'Posso giocare anch\'io? So fare un tiro. Lo chiamo RISACCA: va e viene come il mare.'),
      n('TITO ONDA SI UNISCE ALLA SQUADRA! Può usare il TIRO RISACCA.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'In diretta dalla radio di Portobello! Sul campo della collina, il Portobello sfida il Real Aurum Giovani!')] },
      { when: 'rivalTech', arg: 'diamante', lines: [L('carati', 'TIRO DIAMANTE: duro, brillante e costosissimo.'), L('tommaso', 'Costoso per te. Per me è solo un pallone!')] },
      { when: 'goalFor', lines: [L('tito', 'Il mare va e viene... anche i gol!')] },
      { when: 'half', lines: [L('rocca', 'Tito ha paura di sbagliare. Vento, passagliela. Un capitano fa crescere chi ha accanto.'), L('nico', 'Tito! Il prossimo pallone è tuo!')] },
    ],
    win: [
      L('ferrante', 'Mh. Il bambino ha un tiro interessante. Molto interessante.'),
      L('ferrante', 'Ecco l\'accordo: c\'è la COPPA DEL MARE, il torneo dei club della costa. Se la vincete, la collina resta vostra. Se perdete... ruspe.'),
      L('nico', 'Accettiamo. E la vinceremo.'),
      L('tito', 'Nico... il signore dell\'oro ha una foto nel portafoglio. C\'è un ragazzo con la maglia dorata. Ha... i miei occhi.'),
    ],
    lose: [L('ferrante', 'Le ruspe sono già in strada. Ma sono generoso: riprovate.')],
  },
  {
    title: 'La rete dei pescatori',
    place: 'Coppa del Mare, primo turno: il molo di Scogliamare',
    objective: { kind: 'vinci' },
    minutes: 58,
    sky: 0x2a3a6a,
    night: true,
    intro: [
      t('EPISODIO 21', 'LA RETE DEI PESCATORI'),
      n('Coppa del Mare, primo turno. Si gioca di notte sul molo di Scogliamare, tra le barche e le lampare.'),
      L('arpione', 'Ho settant\'anni e una rete che non si è mai strappata. Né in mare, né in porta.'),
      L('marlin', 'Marlin Spada. Di giorno pesco, di notte segno. Il mio TIRO ARPIONE trafigge qualsiasi rete... tranne quella del nonno.'),
      L('tito', 'Ho paura del buio. Sull\'isola, di notte, la nonna accendeva sempre la lanterna.'),
      L('bea', 'Allora sarai tu la nostra lanterna, Tito. E io ho una sorpresa: quest\'estate mi sono allenata in difesa. Si chiama SCIVOLATA RAFFICA.'),
      L('rocca', 'Bea e Gigi dietro, Dario e Tito in mezzo, Nico e Sandro davanti. Tito, tu gioca e basta: il buio passa quando corri.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Lampare accese, il molo è pieno! Pescatori contro portuali: è un derby di mare!')] },
      { when: 'rivalTech', arg: 'rete', lines: [L('arpione', 'Presa! Nella mia rete finiscono pesci e palloni.'), L('sandro', 'Quel nonno è un muro con la barba!')] },
      { when: 'rivalTech', arg: 'arpionata', lines: [L('telecronista', 'Il TIRO ARPIONE di Marlin! Il pallone fischia nella notte!'), L('gigi', 'Ehi! Non sono mica un tonno!')] },
      { when: 'goalFor', lines: [L('marlin', 'Bel colpo. Questo me lo appendo in barca.')] },
      { when: 'half', lines: [L('tito', 'Nico... guarda le lampare sul mare. Sembrano la lanterna della nonna.'), L('nico', 'Allora sei a casa, Tito. Gioca come sull\'isola.')] },
    ],
    win: [
      L('arpione', 'La mia rete si è strappata. Settant\'anni... e mi sento di nuovo un ragazzo. Grazie.'),
      L('marlin', 'Vincete la Coppa, portuali. E se vi serve pesce fresco, il molo è vostro.'),
      n('Sulla strada del ritorno il furgone del Portobello passa davanti a un cartellone enorme: il Real Aurum presenta il suo nuovo numero 10.'),
      L('tito', 'È LUI! È mio fratello! SCIROCCO!'),
      L('nico', 'Scirocco Onda... il capocannoniere del campionato. Tito, tuo fratello gioca per Ferrante.'),
    ],
    lose: [L('arpione', 'Ritenta, ragazzo. Il mare è paziente.')],
  },
  {
    title: 'Fumo sul vulcano',
    place: 'Coppa del Mare, quarti: l\'Isola del Vulcano',
    objective: { kind: 'nonperdere' },
    minutes: 64,
    sky: 0xd06a3a,
    teaches: ['faro'],
    startScore: [0, 2],
    intro: [
      t('EPISODIO 22', 'FUMO SUL VULCANO'),
      n('I quarti si giocano sull\'Isola del Vulcano. Ma il traghetto del Portobello resta fermo in porto per "mare grosso".'),
      L('ferrante', 'Che sfortuna! Il regolamento è chiaro: chi arriva in ritardo parte sotto di due gol. Le regole sono regole.'),
      L('bea', 'Il mare era una tavola stamattina! Qualcuno ha pagato il capitano del traghetto!'),
      L('fumarola', 'Non è colpa mia, portuali. Ma non vi regalo niente. Il mio TIRO LAPILLO brucia già.'),
      L('rocca', 'Zero a due. Ho visto partite messe peggio. Oggi non dovete vincere, ragazzi: dovete NON PERDERE. Due gol e la Coppa continua.'),
      L('tommaso', 'Ho fatto tutto il viaggio in piedi sulla prua. Il faro di Portobello illumina il mare da cent\'anni... e oggi lo faccio io, con le mani.'),
      n('TOMMASO HA IMPARATO LA PARATA DEL FARO! Sei sotto di 2 gol: obiettivo NON PERDERE.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Partita in salita! Il Portobello è appena sbarcato ed è già sotto di due gol!')] },
      { when: 'rivalTech', arg: 'lapillo', lines: [L('telecronista', 'TIRO LAPILLO! Il pallone fuma come la cima del vulcano!'), L('tommaso', 'Fa caldo... ma la luce del faro non si spegne!')] },
      { when: 'rivalTech', arg: 'colata', lines: [L('fumarola', 'COLATA LAVICA! Nessuno ferma la lava!'), L('bea', 'La lava no... ma io sì!')] },
      { when: 'goalFor', lines: [L('rocca', 'Uno alla volta! I gol si recuperano uno alla volta!')] },
      { when: 'half', lines: [L('fumarola', 'Ferrante dice di aver comprato il traghetto... e anche noi. Ma io non sono in vendita.'), L('nico', 'Allora gioca la tua partita, Brace. Noi giochiamo la nostra.')] },
      {
        when: 'late',
        arg: 60,
        refill: 'tito',
        lines: [
          L('dario', 'Tito, questo passaggio luna è per te. Prendilo al volo!'),
          L('tito', 'Il mare torna sempre indietro... e anche noi!'),
          n('L\'energia di Tito torna al massimo!'),
        ],
      },
    ],
    win: [
      L('fumarola', 'Sotto di due gol e non vi siete arresi. Ferrante ha comprato il traghetto, non il vostro cuore.'),
      L('fumarola', 'In semifinale ci sono i Corsari di Levante. Attenti: non giocano pulito... ma giocano bene.'),
      L('ferrante', 'Mh. Il prossimo traghetto lo pagherò di più.'),
    ],
    lose: [L('fumarola', 'La lava ha vinto. Ma le isole nascono dalla lava: rialzatevi.')],
  },
  {
    title: 'La bandiera dei corsari',
    place: 'Coppa del Mare, semifinale: Porto Levante',
    objective: { kind: 'vinci' },
    minutes: 64,
    sky: 0x6a8ac8,
    intro: [
      t('EPISODIO 23', 'LA BANDIERA DEI CORSARI'),
      n('Porto Levante. Sulla tribuna sventola una bandiera nera con un pallone al posto del teschio.'),
      L('sciabola', 'Jacopo Sciabola, capitano dei Corsari. Vi avverto: all\'ARREMBAGGIO nessuno ci ha mai fermati.'),
      L('benda', 'E io sono Occhio Benda. Con un occhio solo vedo più di voi con due. Il mio FORZIERE non si apre.'),
      n('In tribuna d\'onore, accanto a Ferrante, è seduto un ragazzo con la maglia dorata.'),
      L('scirocco', 'Sono venuto a vedere chi incontrerò in finale. Tito, torna sull\'isola.'),
      L('tito', 'Scirocco... sei partito senza salutare. La nonna ti aspetta ancora, ogni sera, con la lanterna accesa.'),
      L('scirocco', 'Il calcio vero non sta su un\'isola. Sta dove ci sono i soldi. Me l\'ha insegnato Ferrante.'),
      L('nico', 'Tito, prima vinciamo questa. Poi a tuo fratello ci pensiamo insieme.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Semifinale! Corsari di Levante contro Portobello: chi vince trova il Real Aurum in finale!')] },
      { when: 'rivalTech', arg: 'arrembaggio', lines: [L('telecronista', 'ALL\'ARREMBAGGIO! Sciabola salta tutti come sul ponte di una nave!'), L('gigi', 'Ehi! Questo non è un veliero!')] },
      { when: 'rivalTech', arg: 'bordata', lines: [L('sciabola', 'Cannoni pronti... FUOCO! BORDATA!'), L('tommaso', 'Il faro vede anche le palle di cannone!')] },
      { when: 'rivalTech', arg: 'forziere', lines: [L('benda', 'Il forziere è chiuso. E la chiave l\'ho buttata in mare!')] },
      { when: 'goalFor', lines: [L('scirocco', '...Non male, Tito. Non male per niente.')] },
      { when: 'half', lines: [L('sciabola', 'Ehi, Vento. Anche a noi Ferrante ha offerto oro per perdere. Gli abbiamo risposto a cannonate.'), L('nico', 'Allora giochiamocela sul serio. Senza oro e senza paura!')] },
    ],
    win: [
      L('sciabola', 'Abbiamo perso, ma da corsari onesti! In finale fategli vedere chi siete.'),
      L('benda', 'Il forziere si è aperto... ed era pieno di bel calcio.'),
      n('Dopo il fischio finale Nico zoppica: una brutta botta alla caviglia nell\'ultima azione.'),
      L('rocca', 'La finale è tra tre giorni. Ghiaccio, riposo e niente eroismi. Capito, Vento?'),
      L('nico', 'Niente eroismi, mister. Solo un piccolo miracolo.'),
    ],
    lose: [L('sciabola', 'Il bottino è nostro! Ma vi aspettiamo per la rivincita, marinai.')],
  },
  {
    title: 'Oro e sale',
    place: 'Finale della Coppa del Mare, Stadio Aurum',
    objective: { kind: 'vinci' },
    minutes: 70,
    sky: 0xffc85a,
    injured: { nico: 0.8 },
    intro: [
      t('EPISODIO 24', 'ORO E SALE'),
      n('Stadio Aurum: tutto d\'oro, perfino i seggiolini. Da una parte i tifosi pagati da Ferrante, dall\'altra tutta Portobello con un tamburo gigante.'),
      L('ferrante', 'Se vincete, la collina è vostra. Se perdete, domani arrivano le ruspe. E il piccolo Tito firma per il mio vivaio.'),
      L('tito', 'Io non firmo niente!'),
      L('lingotto', 'Lingotto, portiere. Cento milioni di clausola. LA CASSAFORTE non si scassina.'),
      L('carati', 'Ci rivediamo, portuali. Il diamante, stavolta, è tagliato meglio.'),
      L('scirocco', 'Tito, te lo dico per l\'ultima volta: questo non è un posto per te. Il mio TIRO SCIROCCO brucia l\'erba.'),
      L('tito', 'Allora te lo dimostro in campo. Come fa Nico.'),
      n('INFORTUNIO: Nico ha la caviglia gonfia e meno energia. Fai giocare anche Tito!'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'La finale della Coppa del Mare! In palio non c\'è solo una coppa: c\'è il campo sulla collina!')] },
      { when: 'rivalTech', arg: 'scirocco', lines: [L('telecronista', 'IL TIRO SCIROCCO! Un vento caldo attraversa tutto lo stadio!'), L('tommaso', 'Brucia... ma il faro non si spegne mai!')] },
      { when: 'rivalTech', arg: 'miraggio', lines: [L('scirocco', 'Mi vedi? No: quello è un MIRAGGIO.')] },
      { when: 'rivalTech', arg: 'cassaforte', lines: [L('lingotto', 'Combinazione sbagliata. Ritenta.')] },
      { when: 'goalFor', lines: [L('ferrante', 'Impossibile! Ho pagato tutto... TUTTO!')] },
      { when: 'half', lines: [L('scirocco', 'Tito... perché ti ostini? Ferrante ti darebbe una casa, dei soldi...'), L('tito', 'Io una casa ce l\'ho già. È sull\'isola, con la nonna e la lanterna. E adesso anche a Portobello.'), L('scirocco', '...')] },
      {
        when: 'late',
        arg: 58,
        unlock: 'marea',
        refill: 'nico',
        lines: [
          L('nico', 'Tito! Il tuo tiro va e viene come il mare. Il mio è vento. Insieme...'),
          L('tito', '...facciamo la MAREA! Quella che riporta tutti a casa!'),
          L('nico', 'TIRO DELLA NUOVA MAREA!'),
          n('NUOVA TECNICA: TIRO DELLA NUOVA MAREA, combo di Nico e Tito! L\'energia di Nico torna al massimo.'),
        ],
      },
    ],
    win: [
      n('IL PORTOBELLO VINCE LA COPPA DEL MARE! IL CAMPO SULLA COLLINA È SALVO!'),
      L('ferrante', 'No... Ho comprato tutto. Lo stadio, il traghetto, i giornali...'),
      L('scirocco', 'Ma non hai comprato il mare, presidente. Quello non è in vendita. E da oggi nemmeno io.'),
      L('scirocco', 'Tito... scusami. Ero partito per diventare il più forte e mi ero dimenticato perché.'),
      L('tito', 'Allora torna a casa. La nonna ha tenuto la lanterna accesa tutte le sere.'),
      L('nico', 'Domenica tutti sull\'Isola di Sale!'),
    ],
    lose: [L('ferrante', 'L\'oro vince sempre. Domani, ruspe.')],
  },
  {
    title: 'La lanterna dell\'isola',
    place: 'Isola di Sale, il campo sulla spiaggia',
    objective: { kind: 'segna', n: 3 },
    minutes: 58,
    sky: 0xff9a6a,
    teaches: ['scirocco'],
    intro: [
      t('EPISODIO 25', 'LA LANTERNA DELL\'ISOLA'),
      n('L\'Isola di Sale: case bianche, saline che brillano e una lanterna sulla finestra più alta del paese. Dal traghetto scende tutta Portobello.'),
      L('nonna', 'Scirocco... sei tornato. E hai portato tutti questi amici!'),
      L('scirocco', 'Nonna. Scusami per tutte le sere che non sono venuto.'),
      L('libeccio', 'Bentornato, ragazzo. Ma adesso si gioca: l\'isola contro il continente, come ogni estate. Io sto in porta, come cinquant\'anni fa.'),
      L('marlin', 'E io sono arrivato in barca da Scogliamare. Oggi gioco con l\'isola: i pescatori stanno sempre con il mare!'),
      L('ondina', 'Ondina Onda, cugina di Tito e Scirocco. La mia GIRANDOLA DI SALE fa girare la testa anche ai gabbiani.'),
      L('sandro', 'Oggi al posto mio gioca Scirocco. Io faccio il tifo... e assaggio le cozze della nonna!'),
      L('scirocco', 'Nico, da oggi il TIRO SCIROCCO soffia per il Portobello.'),
      n('SCIROCCO ONDA SI UNISCE ALLA SQUADRA! Può usare il TIRO SCIROCCO.'),
    ],
    script: [
      { when: 'start', lines: [L('telecronista', 'Dalla radio dell\'isola: oggi non c\'è una coppa in palio, c\'è una famiglia che si ritrova!')] },
      { when: 'rivalTech', arg: 'girandola', lines: [L('ondina', 'Gira, gira, gira... GIRANDOLA!'), L('bea', 'Mi gira la testa... ma ti prendo lo stesso!')] },
      { when: 'rivalTech', arg: 'conchiglia', lines: [L('libeccio', 'Mi chiudo come una conchiglia. Niente entra!')] },
      { when: 'rivalTech', arg: 'arpionata', lines: [L('marlin', 'Un arpione per l\'isola!'), L('tommaso', 'Il faro è acceso anche qui!')] },
      { when: 'goalFor', lines: [L('nonna', 'Bravi, bravi! Stasera cozze per tutti!')] },
      { when: 'half', lines: [L('tito', 'Nico, a fine partita ti devo dire una cosa importante.'), L('nico', 'Dimmela adesso!'), L('tito', 'No. Prima i gol!')] },
    ],
    win: [
      L('libeccio', 'Il continente ha vinto la partita, ma l\'isola ha vinto di più: ha ritrovato un nipote.'),
      L('tito', 'Nico... quando sarò grande voglio la maglia numero 10. La tua.'),
      L('nico', 'Allora te la tengo in caldo. Ma prima devi battermi!'),
      L('maestro', 'Vedi, Nico? Una volta eri tu il ragazzo col pallone. Adesso c\'è qualcuno che ti guarda come tu guardavi me.'),
      L('papa', 'Il vento ha trovato la marea. E la marea, figliolo, torna sempre.'),
      n('Quella sera, sulla finestra più alta dell\'isola, le lanterne accese sono due.'),
      t('FINE DEL QUARTO ARCO', 'LA NUOVA MAREA'),
    ],
    lose: [L('ondina', 'Si rigioca! Sull\'isola si gioca finché c\'è luce!')],
  },
];

/** Commenti mentre si corre sul campo lunghissimo. */
export const RUN_LINES = {
  start: ['{n} parte palla al piede!', 'Il campo davanti a {n} sembra non finire mai!', '{n} scatta: la porta è lontanissima!'],
  mid: ['Ancora {d} metri alla porta!', 'Corre, corre... il campo è infinito!', 'Il pubblico trattiene il fiato!', 'Quanti metri ancora? {d}!'],
  near: ['È al limite dell\'area!', '{n} è davanti al portiere!', 'Ora o mai più!'],
  longShot: ['Da lì?! Non può tirare da così lontano!', 'Tira da {d} metri! È una follia!', 'Il pallone attraversa tutto il campo!'],
  mateCheer: ['Vai {n}! Non fermarti!', 'Forza {n}!', 'Sei il migliore, {n}!'],
  rivalTaunt: ['Non passerai!', 'Fermati lì!', 'Il pallone è mio!', 'Qui non si passa!'],
};
