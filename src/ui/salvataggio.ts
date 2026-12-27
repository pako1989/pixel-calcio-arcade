/**
 * Finestra SALVATAGGIO (HTML sopra il gioco, come PERSONALIZZA): scarica o condividi una
 * copia di tutti i progressi e ricaricala, anche su un altro telefono.
 */
import { BTN, btn, downloadText, el, FONT } from './personalizza';
import { APP_VERSION } from './version';
import { describeSave, makeBackup, parseBackup, previousBackup, restoreBackup, type BackupInfo } from '../save/backup';
import { freezeSaves, load } from '../save/storage';

const NOTE = 'font-size:8px;line-height:1.8;';

function infoText(i: BackupInfo): string {
  const parts = [`${i.played} partite`, `${i.won} vinte`, `${i.coins} monete`];
  return parts.join(', ') + (i.modes.length ? `. Storie: ${i.modes.join(', ')}` : '') + '.';
}

function whenText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : ` del ${d.toLocaleDateString('it-IT')} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
}

export function openSalvataggio(): void {
  if (document.getElementById('salvataggio')) return;
  const wrap = el(
    'div',
    `position:fixed;inset:0;z-index:60;background:rgba(13,10,26,0.9);font-family:${FONT};overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;display:flex;justify-content:center;align-items:flex-start;padding:12px;box-sizing:border-box;`,
  );
  wrap.id = 'salvataggio';
  const box = el('div', 'background:#1b1d2e;border:3px solid #3fd0ff;box-shadow:4px 4px 0 #000;padding:14px;width:min(94vw,560px);box-sizing:border-box;display:flex;flex-direction:column;gap:10px;color:#e8ecff;');
  const head = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;');
  const close = btn('X', '#3a3d55');
  close.style.width = '44px';
  close.setAttribute('aria-label', 'Chiudi');
  head.append(el('div', 'color:#3fd0ff;font-size:13px;', 'SALVATAGGIO'), close);
  const help = el('div', `${NOTE}color:#b8bcd8;`, 'I progressi stanno solo su questo telefono: se cancelli i dati del browser o cambi telefono si perdono. Conserva una copia: contiene tutto, anche le squadre di PERSONALIZZA.');
  const status = el('div', `${NOTE}padding:8px;background:#0d0a1a;border:2px solid #3a3d55;color:#5be37d;`, `Ora sul telefono: ${infoText(describeSave(load()))}`);

  const grid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;');
  const down = btn('SCARICA COPIA', '#2f6fd0');
  const share = btn('CONDIVIDI COPIA', '#8a3fd0');
  const imp = el('label', `${BTN}background:#2f9a50;color:#fff;`, 'CARICA COPIA');
  const file = el('input', 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;');
  file.type = 'file';
  file.accept = '.json,.txt,application/json,text/plain';
  imp.append(file);
  const undo = btn('TORNA A PRIMA', '#c07a1a');
  grid.append(down, share, imp, undo);

  const msg = el('div', `${NOTE}display:none;padding:8px;background:#0d0a1a;border:2px solid #3a3d55;word-break:break-word;`);
  const confirm = el('div', 'display:none;grid-template-columns:1fr 1fr;gap:10px;');
  const no = btn('ANNULLA', '#3a3d55');
  const yes = btn('SÌ, SOSTITUISCI', '#e8443a');
  confirm.append(no, yes);
  box.append(head, help, status, grid, msg, confirm);
  wrap.append(box);
  document.body.append(wrap);

  const say = (t: string, c = '#5be37d') => {
    msg.textContent = t;
    msg.style.color = c;
    msg.style.display = 'block';
    msg.scrollIntoView({ block: 'nearest' });
  };
  const bad = (t: string) => say(t, '#ff8a8a');

  const store = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  const text = () => {
    const s = store();
    if (!s) throw new Error('memoria non disponibile');
    return makeBackup(load(), s, APP_VERSION);
  };
  const fileName = (ext: string) => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `pixel-calcio-progressi-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.${ext}`;
  };

  down.addEventListener('click', () => {
    try {
      const name = fileName('json');
      downloadText(name, text());
      say(`Copia pronta: ${name}. La trovi nella cartella Download.`);
    } catch {
      bad('Non riesco a preparare la copia su questo browser.');
    }
  });

  // .txt: molti browser non lasciano condividere i file .json
  const shareData = (): ShareData => ({ title: 'Pixel Calcio', files: [new File([text()], fileName('txt'), { type: 'text/plain' })] });
  let canShare = false;
  try {
    canShare = !!navigator.canShare?.(shareData());
  } catch {
    /* condivisione di file non disponibile */
  }
  if (!canShare) {
    share.style.display = 'none';
    down.style.gridColumn = '1 / -1';
  }
  share.addEventListener('click', async () => {
    try {
      await navigator.share(shareData());
      say('Copia condivisa.');
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') bad('Condivisione non riuscita: usa SCARICA COPIA.');
    }
  });

  // --- ricarica una copia: prima si mostra cosa contiene, poi si chiede conferma ---
  let pending: string | null = null;
  const cancel = () => {
    pending = null;
    confirm.style.display = 'none';
    msg.style.display = 'none';
    grid.style.display = 'grid';
  };
  const propose = (t: string, label: string) => {
    const r = parseBackup(t);
    if (!r.ok) {
      bad(`${r.error} I tuoi progressi restano come sono.`);
      return;
    }
    pending = t;
    grid.style.display = 'none';
    confirm.style.display = 'grid';
    say(`${label}${whenText(r.info.date)}: ${infoText(r.info)} Prende il posto dei progressi che hai ora. Continuo?`, '#ffd23f');
  };
  const prev = store() && previousBackup(store()!);
  if (prev) undo.addEventListener('click', () => propose(prev, 'Progressi di prima, copia'));
  else {
    undo.style.display = 'none';
    imp.style.gridColumn = '1 / -1';
  }

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    if (f.size > 5_000_000) {
      bad('Il file è troppo grande per essere una copia dei progressi.');
      return;
    }
    f.text().then(
      (t) => propose(t, 'Copia'),
      () => bad('Non riesco a leggere il file.'),
    );
  });
  no.addEventListener('click', cancel);
  yes.addEventListener('click', () => {
    const s = store();
    const r = pending === null ? null : parseBackup(pending);
    if (!s || !r?.ok) return;
    if (!restoreBackup(r.file, text(), s)) {
      cancel();
      bad('Non c\'è abbastanza spazio sul telefono. I tuoi progressi restano come sono.');
      return;
    }
    // si riparte da capo, così ogni schermata legge i progressi nuovi
    freezeSaves();
    confirm.style.display = 'none';
    say('Fatto! Riavvio il gioco…');
    setTimeout(() => location.reload(), 600);
  });

  // tocchi e tasti sulla finestra non devono arrivare al gioco sotto
  for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'touchmove', 'wheel']) {
    wrap.addEventListener(ev, (e) => e.stopPropagation());
  }
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') wrap.remove();
    e.stopPropagation();
  });
  close.addEventListener('click', () => wrap.remove());
}
