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
};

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
];

/** Campi che si possono ingrandire per l'11 contro 11 (senza ostacoli, respingenti o zone speciali). */
export const BIG_PITCHES: PitchId[] = ['stadio', 'spiaggia', 'neve', 'tetto', 'montagna', 'molo'];

/** Versione "grande" di un campo per l'11 contro 11: più lungo, porte più larghe, giocatori un po' più rapidi. */
export function bigPitch(p: PitchDef): PitchDef {
  return {
    ...p,
    width: 1400,
    height: 800,
    goalWidth: 128,
    playerSpeed: p.playerSpeed * 1.1,
    name: p.name + ' grande',
  };
}
