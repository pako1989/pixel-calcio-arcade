import { describe, expect, it } from 'vitest';
import { CAM_MODES, camView, damp, stickToField } from '../src/gfx3d/camera3d';
import { CH, CHANNELS, poseOf, type PoseIn } from '../src/gfx3d/poses';

const base: PoseIn = { state: 'run', stateT: 0, speed: 0, runPhase: 0, t: 1, id: 3 };
const pose = (p: Partial<PoseIn>) => {
  const o = new Float32Array(CHANNELS);
  const rate = poseOf({ ...base, ...p }, o);
  return { o, rate };
};

/** Angolo verticale (radianti) tra il centro dell'inquadratura e un punto a terra: oltre fov/2 è fuori schermo. */
function offCenter(v: ReturnType<typeof camView>, x: number, y: number) {
  const flat = Math.hypot(v.tx - v.px, v.tz - v.pz);
  const along = ((x - v.px) * (v.tx - v.px) + (y - v.pz) * (v.tz - v.pz)) / flat;
  return Math.abs(Math.atan2(v.py, along) - Math.atan2(v.py - v.ty, flat));
}

describe('calcio 3D: levetta e telecamere', () => {
  it('nella vista da dietro "su" porta verso la porta avversaria, per tutte e due le squadre', () => {
    expect(stickToField('dietro', 0, -1, 1)[0]).toBe(1);
    expect(stickToField('dietro', 0, -1, -1)[0]).toBe(-1);
    // destra dello schermo: verso il basso del campo se attacchi a destra, verso l'alto se attacchi a sinistra
    expect(stickToField('dietro', 1, 0, 1)[1]).toBe(1);
    expect(stickToField('dietro', 1, 0, -1)[1]).toBe(-1);
  });
  it('nelle viste TV e dall\'alto la levetta resta quella del 2D', () => {
    for (const m of ['tv', 'alta'] as const) expect(stickToField(m, 0.3, -0.7, -1)).toEqual([0.3, -0.7]);
  });
  it('ogni vista tiene la palla dentro lo schermo in tutto il campo', () => {
    // campo normale e campo da 11 contro 11
    for (const [W, H, spread] of [[800, 480, 1], [1400, 800, 1.18]])
      for (const mode of CAM_MODES)
        for (const dir of [1, -1])
          for (let x = 0; x <= W; x += 100)
            for (let y = 0; y <= H; y += 80) {
              const v = camView(mode, x, y, W, H, dir, spread);
              expect(offCenter(v, x, y)).toBeLessThan((v.fov / 2) * (Math.PI / 180));
            }
  });
  it('da dietro non si perde chi controlli quando la palla è molto più avanti', () => {
    for (const behind of [0, 60, 150, 260]) {
      const v = camView('dietro', 400, 240, 800, 480, 1, 1, behind);
      expect(offCenter(v, 400 - behind, 240)).toBeLessThan((v.fov / 2) * (Math.PI / 180));
    }
  });
  it('lo smorzamento non dipende dai fotogrammi al secondo', () => {
    const run = (n: number) => {
      let v = 0;
      for (let i = 0; i < n; i++) v += (1 - v) * damp(5, 1 / n);
      return v;
    };
    expect(run(30)).toBeCloseTo(run(120), 6);
  });
});

describe('calcio 3D: pose', () => {
  it('ogni stato dà numeri validi e una velocità di fusione positiva', () => {
    for (const state of ['run', 'kick', 'slide', 'stun', 'dive', 'volley', 'bicycle', 'celebrate', 'sad'] as const)
      for (const celebration of ['salto', 'capriola', 'scivolata', 'aeroplano', 'trottola'])
        for (let stateT = 0; stateT < 3; stateT += 0.1) {
          const { o, rate } = pose({ state, stateT, celebration, speed: 80, runPhase: stateT * 9 });
          expect(rate).toBeGreaterThan(0);
          for (const v of o) expect(Number.isFinite(v)).toBe(true);
        }
  });
  it('nella corsa le gambe si alternano', () => {
    const { o } = pose({ speed: 170, runPhase: 1 });
    expect(Math.sign(o[CH.lL])).toBe(-Math.sign(o[CH.lR]));
  });
  it('il tuffo va dal lato giusto, con le braccia oltre la testa', () => {
    const right = pose({ state: 'dive', stateT: 0.3, diveSide: 1 }).o;
    const left = pose({ state: 'dive', stateT: 0.3, diveSide: -1 }).o;
    expect(right[CH.rx]).toBeGreaterThan(1);
    expect(left[CH.rx]).toBeCloseTo(-right[CH.rx], 5);
    expect(right[CH.reach]).toBeGreaterThan(0.3);
  });
});
