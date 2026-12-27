import { describe, expect, it } from 'vitest';
import { describeSave, makeBackup, parseBackup, previousBackup, restoreBackup } from '../src/save/backup';
import { load, SAVE_KEY, type SaveData } from '../src/save/storage';
import { CUSTOM_KEY } from '../src/data/custom';
import { newProgress } from '../src/modes/progress';

/** Memoria finta del browser, con un limite di spazio facoltativo. */
function fakeStore(init: Record<string, string> = {}, limit = Infinity) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem(k: string, v: string) {
      let used = v.length;
      for (const [q, w] of m) if (q !== k) used += w.length;
      if (used > limit) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
  };
}

function sample(played: number, coins: number): SaveData {
  const d = structuredClone(load());
  d.record.played = played;
  d.progress = { ...newProgress(), coins };
  // un campo non definito sparisce nel JSON: il controllo deve tornare lo stesso
  d.settings.formation = undefined;
  return d;
}

describe('copia dei progressi', () => {
  it('porta progressi e personalizzazione su un telefono nuovo', () => {
    const custom = JSON.stringify({ v: 1, fileName: 'città.json' });
    const text = makeBackup(sample(42, 777), fakeStore({ [CUSTOM_KEY]: custom }), '0.10.1');
    const r = parseBackup(text);
    if (!r.ok) throw new Error(r.error);
    expect(r.info).toMatchObject({ played: 42, coins: 777 });
    const phone = fakeStore();
    expect(restoreBackup(r.file, makeBackup(sample(0, 100), phone, '0.10.1'), phone)).toBe(true);
    expect(JSON.parse(phone.getItem(SAVE_KEY)!)).toEqual(JSON.parse(JSON.stringify(sample(42, 777))));
    expect(phone.getItem(CUSTOM_KEY)).toBe(custom);
  });

  it('dopo un ripristino si può tornare ai progressi di prima', () => {
    const phone = fakeStore({ [CUSTOM_KEY]: '{"v":1}' });
    const r = parseBackup(makeBackup(sample(5, 10), fakeStore(), 'x'));
    if (!r.ok) throw new Error(r.error);
    restoreBackup(r.file, makeBackup(sample(9, 900), phone, 'x'), phone);
    expect(phone.getItem(CUSTOM_KEY)).toBeNull();
    const back = parseBackup(previousBackup(phone)!);
    if (!back.ok) throw new Error(back.error);
    restoreBackup(back.file, makeBackup(sample(5, 10), phone, 'x'), phone);
    expect(describeSave(JSON.parse(phone.getItem(SAVE_KEY)!))).toMatchObject({ played: 9, coins: 900 });
    expect(phone.getItem(CUSTOM_KEY)).toBe('{"v":1}');
  });

  it('rifiuta i file sbagliati, tagliati, modificati o più nuovi', () => {
    const good = makeBackup(sample(3, 100), fakeStore(), 'x');
    const bad = [
      '', 'null', '[]', '{}', 'ciao',
      good.slice(0, -20),
      good.replace('"coins":100', '"coins":999999'),
      good.replace('"versione":1', '"versione":2'),
    ];
    for (const t of bad) expect(parseBackup(t).ok, t.slice(0, 40)).toBe(false);
    expect(parseBackup('{"formato":"altro","squadre":[]}')).toMatchObject({ ok: false, error: expect.stringContaining('PERSONALIZZA') });
  });

  it('se lo spazio non basta lascia tutto com\'era', () => {
    const before = { [SAVE_KEY]: 'progressi', [CUSTOM_KEY]: 'squadre' };
    const r = parseBackup(makeBackup(sample(3, 100), fakeStore(), 'x'));
    if (!r.ok) throw new Error(r.error);
    // la copia di sicurezza entra, i progressi nuovi no
    const phone = fakeStore(before, 200);
    expect(restoreBackup(r.file, 'x'.repeat(150), phone)).toBe(false);
    expect(Object.fromEntries(phone.m)).toEqual(before);
  });
});
