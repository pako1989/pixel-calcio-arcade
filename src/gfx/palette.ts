/**
 * Palette di pelle, capelli e scarpe dei calciatori. Senza Phaser: la usano
 * anche il file PERSONALIZZA e i test.
 */
import type { PlayerLook } from '../sim/types';

export const SKIN = [0xf3cba5, 0xe2ab83, 0xc68a5e, 0x9a6440, 0x6b4428];
export const HAIR = [0x2a1c14, 0x5c3a20, 0xd2a24c, 0x151515, 0x8e3b1a, 0xe2dccd];
/** Scarpe di default. */
export const SHOE = 0x232027;

const wrap = (i: number, n: number) => ((Math.floor(i) % n) + n) % n;

/** Colore della pelle di un calciatore (quello esatto del file, se c'è). */
export const lookSkin = (look: PlayerLook) => look.skinRgb ?? SKIN[wrap(look.skin, SKIN.length)];
/** Colore dei capelli di un calciatore. */
export const lookHair = (look: PlayerLook) => look.hairRgb ?? HAIR[wrap(look.hair, HAIR.length)];

/** Tagli dello sprite in campo, nell'ordine degli indici `hairStyle`. */
export const HAIR_STYLES = ['corti', 'ciuffo', 'lunghi', 'rasati'] as const;
/** Barba dello sprite in campo, nell'ordine degli indici `beard`. */
export const BEARDS = ['no', 'pizzetto', 'barba'] as const;
