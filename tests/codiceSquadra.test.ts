import { afterEach, describe, expect, it } from 'vitest';
import { dataCodewords, encodeQr, rawModules, rsDivisor, rsRemainder } from '../src/ui/qr';
import { CODE_PREFIX, cleanCode, decodeTeam, encodeTeam, shareUrl, type FileTeam } from '../src/modes/codiceSquadra';
import { exportTeam, importTeamPatch, removeCustom, currentCustom } from '../src/data/custom';
import { TEAMS, teamById } from '../src/data/teams';

afterEach(() => removeCustom());

/** Formato letto dalla matrice (riga 8 da sinistra, poi colonna 8 verso l'alto). */
function formatBits(m: boolean[][]): string {
  let s = '';
  for (const x of [0, 1, 2, 3, 4, 5, 7, 8]) s += m[8][x] ? '1' : '0';
  for (const y of [7, 5, 4, 3, 2, 1, 0]) s += m[y][8] ? '1' : '0';
  return s;
}

describe('QR', () => {
  it('capacità delle versioni come da tabella', () => {
    expect(rawModules(1)).toBe(208);
    expect(dataCodewords(1, 'M')).toBe(16);
    expect(dataCodewords(1, 'L')).toBe(19);
    expect(dataCodewords(5, 'M')).toBe(86);
    expect(dataCodewords(10, 'L')).toBe(274);
    expect(dataCodewords(20, 'L')).toBe(861);
    expect(dataCodewords(40, 'L')).toBe(2956);
  });

  it('Reed-Solomon: esempio noto HELLO WORLD 1-M', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsRemainder(data, rsDivisor(10))).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('bit di formato corretti', () => {
    const a = encodeQr('x', 0);
    expect(a.version).toBe(1);
    expect(a.ecc).toBe('M');
    expect(formatBits(a.modules)).toBe('101010000010010');
    const b = encodeQr('a'.repeat(15), 0); // 15 byte: oltre la 1-M (14), ci sta nella 1-L? no: si cerca prima M
    expect(b.ecc).toBe('M');
    expect(b.version).toBe(2);
  });

  it('blocchi della versione (dalla 7 in su)', () => {
    let q = encodeQr('a');
    for (let n = 60; q.version !== 7; n++) q = encodeQr('a'.repeat(n));
    const want = 0b000111110010010100;
    for (let i = 0; i < 18; i++) {
      const bit = ((want >>> i) & 1) === 1;
      const a = q.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      expect(q.modules[b][a]).toBe(bit);
      expect(q.modules[a][b]).toBe(bit);
    }
  });

  it('il QR del link di una squadra ci sta e ha i riquadri di posizione', () => {
    const code = encodeTeam(exportTeam(TEAMS[0].id) as FileTeam);
    const q = encodeQr(shareUrl(code));
    expect(q.version).toBeLessThanOrEqual(40);
    expect(q.size).toBe(17 + 4 * q.version);
    // angolo in alto a sinistra: anello scuro 7x7 con centro 3x3
    for (let i = 0; i < 7; i++) {
      expect(q.modules[0][i]).toBe(true);
      expect(q.modules[6][i]).toBe(true);
      expect(q.modules[i][0]).toBe(true);
    }
    expect(q.modules[1][1]).toBe(false);
    expect(q.modules[3][3]).toBe(true);
    // il modulo sempre scuro
    expect(q.modules[q.size - 8][8]).toBe(true);
  });
});

describe('codice squadra', () => {
  it('andata e ritorno senza perdere niente', () => {
    for (const t of TEAMS.slice(0, 6)) {
      const ft = exportTeam(t.id) as FileTeam;
      const code = encodeTeam(ft);
      expect(code.startsWith(CODE_PREFIX)).toBe(true);
      const back = decodeTeam(code);
      expect(back.error).toBeUndefined();
      expect(back.team!.nome).toBe(ft.nome);
      expect(back.team!.sigla).toBe(ft.sigla);
      expect(back.team!.stelle).toBe(ft.stelle);
      expect(back.team!.colori.maglia.toLowerCase()).toBe(String(ft.colori.maglia).toLowerCase());
      expect(back.team!.giocatori.map((p) => p.nome)).toEqual(ft.giocatori.map((p) => p.nome));
      expect(back.team!.giocatori[0].tiro).toBe(ft.giocatori[0].tiro);
    }
  });

  it('accetta il link intero e gli a capo, rifiuta i codici rovinati', () => {
    const code = encodeTeam(exportTeam(TEAMS[1].id) as FileTeam);
    expect(cleanCode(shareUrl(code))).toBe(code);
    expect(decodeTeam(code.slice(0, 20) + '\n ' + code.slice(20)).team).toBeTruthy();
    expect(decodeTeam('ciao').error).toBeTruthy();
    expect(decodeTeam(CODE_PREFIX + 'zzzz').error).toBeTruthy();
  });

  it('accenti e caratteri speciali nei nomi', () => {
    const ft = exportTeam(TEAMS[2].id) as FileTeam;
    ft.nome = 'Città Àlta';
    expect(decodeTeam(encodeTeam(ft)).team!.nome).toBe('Città Àlta');
  });

  it('una squadra ricevuta prende il posto di quella scelta, le altre restano', () => {
    const src = exportTeam(TEAMS[0].id) as FileTeam;
    src.nome = 'Amici FC';
    src.sigla = 'AMI';
    const got = decodeTeam(encodeTeam(src)).team!;
    const slot = TEAMS[3].id;
    const otherName = TEAMS[4].name;
    const res = importTeamPatch({ ...got, id: slot }, 'codice di ' + got.nome);
    expect(res.ok).toBe(true);
    expect(teamById(slot).name).toBe('Amici FC');
    expect(teamById(slot).players[0].name).toBe(TEAMS[0].players[0].name);
    expect(TEAMS[4].name).toBe(otherName);
    expect(currentCustom()).toBeTruthy();
    // una seconda squadra si aggiunge alla prima
    const src2 = exportTeam(TEAMS[1].id) as FileTeam;
    src2.nome = 'Cugini United';
    expect(importTeamPatch({ ...src2, id: TEAMS[5].id }, 'x').ok).toBe(true);
    expect(teamById(slot).name).toBe('Amici FC');
    expect(teamById(TEAMS[5].id).name).toBe('Cugini United');
  });
});
