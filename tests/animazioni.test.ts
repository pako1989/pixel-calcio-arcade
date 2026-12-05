import { describe, expect, it } from 'vitest';
import { POSES, RUN_FRAMES, frameIndex, runPose } from '../src/gfx/sprites';

describe('animazioni dei giocatori', () => {
  it('la corsa ha 6 fotogrammi in ciclo, anche con fasi negative', () => {
    expect(RUN_FRAMES).toBe(6);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) seen.add(runPose(i + 0.5));
    expect([...seen].sort()).toEqual(['run0', 'run1', 'run2', 'run3', 'run4', 'run5']);
    expect(runPose(-1)).toBe('run5');
  });
  it('le pose nuove esistono e le vecchie restano dove servono', () => {
    for (const p of ['idle', 'idle1', 'windup', 'kick', 'follow', 'celebrate1', 'ready', 'dive'] as const) expect(POSES).toContain(p);
    expect(frameIndex('up', 'idle')).toBe(POSES.length);
    expect(new Set(POSES).size).toBe(POSES.length);
  });
});
