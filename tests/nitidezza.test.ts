import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
const { pickFactor } = await import('../src/ui/nitidezza');

describe('scritte nitide', () => {
  it('sceglie il multiplo più vicino ai punti dello schermo, da 1 a 3', () => {
    expect(pickFactor(390, 3, 360)).toBe(3);
    // barra del browser aperta
    expect(pickFactor(342, 3, 360)).toBe(3);
    expect(pickFactor(360, 2, 360)).toBe(2);
    expect(pickFactor(360, 1, 360)).toBe(1);
    expect(pickFactor(1440, 2, 360)).toBe(3);
  });

  it('non scende mai sotto 1 e rispetta il limite dei telefoni lenti', () => {
    expect(pickFactor(0, 1, 360)).toBe(1);
    expect(pickFactor(100, 1, 360)).toBe(1);
    expect(pickFactor(390, 3, 360, 2)).toBe(2);
  });
});
