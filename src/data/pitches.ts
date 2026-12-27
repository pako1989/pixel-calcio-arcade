import type { PitchDef, PitchId } from '../sim/types';

const base = {
  width: 840,
  height: 480,
  goalWidth: 104,
  ballFriction: 1.0,
  ballBounce: 0.55,
  wallBounce: 0.72,
  playerSpeed: 1,
  playerGrip: 1,
  wind: false,
};

export const PITCHES: Record<PitchId, PitchDef> = {
  stadio: {
    ...base,
    id: 'stadio',
    name: 'Stadio Arcade',
    rule: 'Erba perfetta e pubblico caldo. Nessuna sorpresa.',
  },
  spiaggia: {
    ...base,
    id: 'spiaggia',
    name: 'Spiaggia',
    rule: 'Sabbia: si corre più piano e la palla si ferma presto. Tira forte!',
    ballFriction: 1.9,
    ballBounce: 0.35,
    playerSpeed: 0.9,
  },
  neve: {
    ...base,
    id: 'neve',
    name: 'Campo Innevato',
    rule: 'Ghiaccio e neve: si scivola e la palla corre lontano.',
    ballFriction: 0.55,
    playerGrip: 0.3,
  },
  tetto: {
    ...base,
    id: 'tetto',
    name: 'Tetto in Città',
    rule: 'Di notte sul tetto: il vento cambia e sposta la palla in aria.',
    wind: true,
  },
  quartiere: {
    ...base,
    id: 'quartiere',
    name: 'Gabbia di Quartiere',
    rule: 'Campo piccolo e muri elastici: sponde ovunque, ritmo folle.',
    width: 720,
    height: 420,
    goalWidth: 96,
    wallBounce: 0.95,
    ballFriction: 0.85,
    cage: true,
  },
  piazza: {
    ...base,
    id: 'piazza',
    name: 'Piazza del Paese',
    rule: 'Sui sampietrini, con la fontana e la statua in mezzo: la palla ci rimbalza contro!',
    width: 780,
    height: 450,
    ballFriction: 1.1,
    ballBounce: 0.7,
    obstacles: [
      { kind: 'fontana', x: 390, y: 118, r: 24, h: 18 },
      { kind: 'statua', x: 390, y: 334, r: 12, h: 30 },
    ],
  },
  montagna: {
    ...base,
    id: 'montagna',
    name: 'Prato in Montagna',
    rule: 'Il campo è in pendenza: la palla scivola sempre verso valle (in basso).',
    ballFriction: 0.9,
    slope: 70,
  },
  molo: {
    ...base,
    id: 'molo',
    name: 'Molo del Porto',
    rule: 'Sulle assi del molo: ogni tanto arriva un\'onda che spinge via la palla.',
    ballFriction: 1.05,
    wallBounce: 0.6,
    waves: true,
  },
  flipper: {
    ...base,
    id: 'flipper',
    name: 'Arena Flipper',
    rule: 'Sponde super elastiche e respingenti da flipper: ogni tiro rimbalza ovunque!',
    width: 780,
    height: 450,
    goalWidth: 100,
    ballFriction: 0.82,
    ballBounce: 0.72,
    wallBounce: 0.96,
    cage: true,
    bumpers: [
      { x: 225, y: 120, r: 15, boost: 1.32 },
      { x: 225, y: 330, r: 15, boost: 1.32 },
      { x: 555, y: 120, r: 15, boost: 1.32 },
      { x: 555, y: 330, r: 15, boost: 1.32 },
    ],
  },
  fango: {
    ...base,
    id: 'fango',
    name: 'Campo Fangoso',
    rule: 'Pozze di fango pesante: rallentano corsa e passaggi bassi. Alza la palla!',
    ballFriction: 1.12,
    ballBounce: 0.45,
    playerGrip: 0.72,
    mud: [
      { x: 235, y: 130, rx: 56, ry: 32 },
      { x: 235, y: 350, rx: 56, ry: 32 },
      { x: 420, y: 240, rx: 62, ry: 34 },
      { x: 605, y: 130, rx: 56, ry: 32 },
      { x: 605, y: 350, rx: 56, ry: 32 },
    ],
  },
  vulcano: {
    ...base,
    id: 'vulcano',
    name: 'Cratere Vulcano',
    rule: 'Geyser di vapore periodici che lanciano in aria il pallone sul campo rovente!',
    ballFriction: 0.92,
    ballBounce: 0.68,
    wallBounce: 0.8,
    geysers: [
      { x: 270, y: 145, r: 22, period: 9, phase: 2 },
      { x: 420, y: 240, r: 24, period: 11, phase: 5.5 },
      { x: 570, y: 335, r: 22, period: 9, phase: 0 },
    ],
  },
  palazzetto: {
    ...base,
    id: 'palazzetto',
    name: 'Palazzetto Futsal',
    rule: 'Calcetto al chiuso: pallone a rimbalzo controllato, sponde vivaci e porte piccole.',
    goalWidth: 88,
    ballFriction: 0.85,
    ballBounce: 0.3,
    wallBounce: 0.9,
    playerSpeed: 1.03,
    playerGrip: 1.1,
    cage: true,
  },
  luna: {
    ...base,
    id: 'luna',
    name: 'Base Lunare',
    rule: 'Gravità lunare: i palloni alti volano lontanissimo e ricadono piano. Pallonetti!',
    ballFriction: 0.8,
    ballBounce: 0.7,
    wallBounce: 0.8,
    playerSpeed: 0.96,
    playerGrip: 0.82,
    gravity: 0.38,
  },
  deserto: {
    ...base,
    id: 'deserto',
    name: 'Oasi nel Deserto',
    rule: 'Dune di sabbia morbida rallentano chi le attraversa; il vento caldo devia i palloni alti.',
    ballFriction: 1.25,
    ballBounce: 0.45,
    playerSpeed: 0.97,
    wind: true,
    windPower: 1.15,
    mud: [
      { x: 300, y: 120, rx: 60, ry: 30 },
      { x: 540, y: 360, rx: 60, ry: 30 },
      { x: 420, y: 240, rx: 44, ry: 26 },
    ],
  },
  bolgia: {
    ...base,
    id: 'bolgia',
    name: 'Stadio Bolgia',
    rule: 'Tifo infernale: chi è sotto nel punteggio è spinto dal pubblico (più veloce, SUPER più rapido).',
    crowdPush: true,
  },
  // ---------- campetti del Calcio di Strada (modalità 'strada') ----------
  cortile: {
    ...base,
    id: 'cortile',
    name: 'Cortile del Palazzo',
    rule: 'Muri del palazzo tutto intorno e due pilastri sui lati: ogni sponda è un passaggio.',
    width: 720,
    height: 420,
    goalWidth: 84,
    ballFriction: 0.9,
    wallBounce: 0.9,
    cage: true,
    blocks: [
      { kind: 'muretto', x: 350, y: 0, w: 20, h: 62, z: 60 },
      { kind: 'muretto', x: 350, y: 358, w: 20, h: 62, z: 60 },
      { kind: 'cassonetto', x: 140, y: 0, w: 34, h: 20, z: 26, color: 0x2f7a3a },
      { kind: 'cassonetto', x: 546, y: 400, w: 34, h: 20, z: 26, color: 0x3a5fa8 },
    ],
  },
  parcheggio: {
    ...base,
    id: 'parcheggio',
    name: 'Parcheggio del Mercato',
    rule: 'Asfalto e auto parcheggiate ai lati: niente scivolate, si ruba palla di spalla.',
    width: 760,
    height: 440,
    goalWidth: 88,
    ballFriction: 0.88,
    ballBounce: 0.62,
    wallBounce: 0.8,
    playerGrip: 1.05,
    cage: true,
    blocks: [
      { kind: 'auto', x: 196, y: 4, w: 58, h: 30, z: 22, color: 0xd8423c },
      { kind: 'auto', x: 506, y: 4, w: 58, h: 30, z: 22, color: 0xf2d24a },
      { kind: 'auto', x: 196, y: 406, w: 58, h: 30, z: 22, color: 0x2a7de1 },
      { kind: 'auto', x: 506, y: 406, w: 58, h: 30, z: 22, color: 0xe8e8e8 },
    ],
  },
  mercato: {
    ...base,
    id: 'mercato',
    name: 'Piazza del Mercato',
    rule: 'Bancarelle in mezzo al campo: la palla ci sbatte contro. Si gioca tra cassette e tendoni.',
    width: 760,
    height: 440,
    goalWidth: 92,
    ballFriction: 1.05,
    ballBounce: 0.6,
    wallBounce: 0.75,
    cage: true,
    blocks: [
      { kind: 'bancarella', x: 330, y: 84, w: 100, h: 26, z: 30, color: 0xe8443a },
      { kind: 'bancarella', x: 330, y: 330, w: 100, h: 26, z: 30, color: 0x2bb673 },
    ],
  },
  sottopasso: {
    ...base,
    id: 'sottopasso',
    name: 'Sottopasso',
    rule: 'Sotto il cavalcavia, tra i pilastri e i neon: porticine piccole e niente portiere.',
    width: 760,
    height: 400,
    goalWidth: 62,
    ballFriction: 0.85,
    ballBounce: 0.5,
    wallBounce: 0.88,
    cage: true,
    blocks: [
      { kind: 'pilastro', x: 372, y: 56, w: 16, h: 16, z: 90 },
      { kind: 'pilastro', x: 372, y: 192, w: 16, h: 16, z: 90 },
      { kind: 'pilastro', x: 372, y: 328, w: 16, h: 16, z: 90 },
    ],
  },
  oratorio: {
    ...base,
    id: 'oratorio',
    name: 'Campetto dell\'Oratorio',
    rule: 'Terra battuta e pali del canestro sui lati: la palla rimbalza poco e si ferma presto.',
    width: 720,
    height: 420,
    goalWidth: 90,
    ballFriction: 1.2,
    ballBounce: 0.4,
    wallBounce: 0.7,
    playerGrip: 0.86,
    cage: true,
    blocks: [
      { kind: 'canestro', x: 354, y: 4, w: 12, h: 12, z: 70 },
      { kind: 'canestro', x: 354, y: 404, w: 12, h: 12, z: 70 },
      { kind: 'panchina', x: 150, y: 404, w: 60, h: 12, z: 14 },
      { kind: 'panchina', x: 510, y: 4, w: 60, h: 12, z: 14 },
    ],
  },
  lungomare: {
    ...base,
    id: 'lungomare',
    name: 'Gabbia sul Lungomare',
    rule: 'Gabbia sul mare: il vento sposta i palloni alti e le sponde rimbalzano forte.',
    width: 760,
    height: 420,
    goalWidth: 90,
    ballFriction: 0.9,
    wallBounce: 0.92,
    cage: true,
    wind: true,
    windPower: 0.9,
  },
  mezzanotte: {
    ...base,
    id: 'mezzanotte',
    name: 'Gabbia di Mezzanotte',
    rule: 'La gabbia più famosa del rione, di notte sotto le lucine: due pilastri e muri vivi.',
    width: 800,
    height: 440,
    goalWidth: 86,
    ballFriction: 0.86,
    wallBounce: 0.93,
    cage: true,
    blocks: [
      { kind: 'pilastro', x: 252, y: 212, w: 16, h: 16, z: 90 },
      { kind: 'pilastro', x: 532, y: 212, w: 16, h: 16, z: 90 },
    ],
  },
};

/** Campetti del Calcio di Strada (solo nella sua modalità). */
export const STREET_PITCHES: PitchId[] = ['cortile', 'parcheggio', 'mercato', 'sottopasso', 'oratorio', 'lungomare', 'mezzanotte'];

export const PITCH_ORDER: PitchId[] = [
  'stadio',
  'spiaggia',
  'neve',
  'tetto',
  'quartiere',
  'piazza',
  'montagna',
  'molo',
  'flipper',
  'fango',
  'vulcano',
  'palazzetto',
  'luna',
  'deserto',
  'bolgia',
];

/** Campi "da stadio" per le partite a 11 delle coppe (senza ostacoli, respingenti o zone speciali). */
export const BIG_PITCHES: PitchId[] = ['stadio', 'spiaggia', 'neve', 'tetto', 'montagna', 'molo', 'luna', 'bolgia'];

const BIG_W = 1400;
const BIG_H = 800;

/**
 * Versione "grande" di un campo per l'11 contro 11: più lungo, porte più larghe, giocatori un po' più rapidi.
 * Ostacoli, muri, respingenti, fango e geyser si spostano in proporzione: ogni campo resta quello che è.
 */
export function bigPitch(p: PitchDef): PitchDef {
  if (p.width >= BIG_W) return p;
  const kx = BIG_W / p.width;
  const ky = BIG_H / p.height;
  const at = <T extends { x: number; y: number }>(o: T): T => ({ ...o, x: Math.round(o.x * kx), y: Math.round(o.y * ky) });
  // chi è appoggiato a una sponda ci resta; gli altri si spostano col loro centro
  const side = (v: number, size: number, big: number, L: number, BL: number) =>
    v <= 6 ? v : L - v - size <= 6 ? BL - (L - v - size) - big : Math.round(((v + size / 2) * BL) / L - big / 2);
  return {
    ...p,
    width: BIG_W,
    height: BIG_H,
    goalWidth: Math.round((p.goalWidth * 128) / 104 / 2) * 2,
    playerSpeed: p.playerSpeed * 1.1,
    name: p.name + ' grande',
    ...(p.obstacles && { obstacles: p.obstacles.map(at) }),
    ...(p.bumpers && { bumpers: p.bumpers.map((b) => ({ ...at(b), r: Math.round(b.r * 1.3) })) }),
    ...(p.mud && { mud: p.mud.map((m) => ({ ...at(m), rx: Math.round(m.rx * 1.5), ry: Math.round(m.ry * 1.5) })) }),
    ...(p.geysers && { geysers: p.geysers.map((g) => ({ ...at(g), r: Math.round(g.r * 1.3) })) }),
    ...(p.blocks && {
      blocks: p.blocks.map((b) => {
        const h = b.kind === 'muretto' ? Math.round(b.h * ky) : b.h;
        return { ...b, h, x: side(b.x, b.w, b.w, p.width, BIG_W), y: side(b.y, b.h, h, p.height, BIG_H) };
      }),
    }),
  };
}
