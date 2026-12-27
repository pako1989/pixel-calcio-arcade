import { describe, expect, it } from 'vitest';
import { PITCHES } from '../src/data/pitches';
import { TEAMS } from '../src/data/teams';
import { SURFACE } from '../src/gfx3d/real/ground';
import { REAL_KIT } from '../src/gfx3d/real/player';
import { ridgeGeo } from '../src/gfx3d/real/plants';
import { CH, CHANNELS, poseOf } from '../src/gfx3d/poses';

describe('3D realistico', () => {
  it('ogni campo ha il suo terreno', () => {
    for (const id of Object.keys(PITCHES)) expect(SURFACE[id as keyof typeof SURFACE], id).toBeTruthy();
  });
  it('il corpo è alto come nel 3D arcade, poggia a terra e ogni punto è legato alle ossa', () => {
    const p = TEAMS[0].players[2];
    for (const role of ['GK', 'MID'] as const) for (let hairStyle = 0; hairStyle < 4; hairStyle++) {
      const g = REAL_KIT.geo({ ...p, role, look: { ...p.look, hairStyle } });
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThanOrEqual(0);
      expect(g.boundingBox!.max.y).toBeGreaterThan(23.5);
      expect(g.boundingBox!.max.y).toBeLessThan(25.5);
      for (const n of ['position', 'normal', 'uv']) for (const v of g.attributes[n].array) expect(Number.isFinite(v)).toBe(true);
      const w = g.attributes.skinWeight, s = g.attributes.skinIndex;
      for (let i = 0; i < w.count; i++) {
        expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 5);
        expect(Math.max(s.getX(i), s.getY(i), s.getZ(i), s.getW(i))).toBeLessThan(REAL_KIT.bones.length);
      }
    }
  });
  it('disteso a terra (scivolata, tuffo) il bacino non finisce sotto il campo', () => {
    const o = new Float32Array(CHANNELS);
    for (const state of ['slide', 'stun', 'dive', 'bicycle', 'celebrate'] as const) for (let stateT = 0; stateT < 2; stateT += 0.05) {
      poseOf({ state, stateT, speed: 0, runPhase: 0, t: stateT, id: 1, celebration: 'scivolata' }, o);
      expect(REAL_KIT.hip + REAL_KIT.low!(o[CH.y]), state).toBeGreaterThan(1.8);
    }
  });
  it('le montagne si chiudono senza strappi', () => {
    const p = ridgeGeo('neve', 840, 480).attributes.position;
    expect(p.getY(0)).toBeCloseTo(p.getY(200), 4);
    expect(p.getX(0)).toBeCloseTo(p.getX(200), 2);
  });
});
