import type { Stage3D } from './stage';

/** Il motore 3D pesa: si scarica solo quando serve e poi resta in memoria (e nella cache offline). */
let mod: typeof import('./stage') | null = null;
let pending: Promise<boolean> | null = null;

export function load3D(): Promise<boolean> {
  if (mod) return Promise.resolve(true);
  pending ??= import('./stage')
    .then((m) => {
      mod = m;
      return true;
    })
    .catch(() => {
      pending = null;
      return false;
    });
  return pending;
}

export function stageClass(): typeof Stage3D | null {
  return mod?.Stage3D ?? null;
}
