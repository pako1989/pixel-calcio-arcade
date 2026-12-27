/**
 * Finestra PERSONALIZZA (HTML sopra il gioco, come quella del nome): importa
 * il file con nomi e statistiche, scarica il modello, modificalo qui dentro o
 * torna ai dati originali. Su telefono il selettore di file e la tastiera
 * funzionano solo con veri elementi HTML.
 */
import { currentCustom, exportTemplateText, importCustom, removeCustom, type ParseResult } from '../data/custom';

export const FONT = '"Press Start 2P",monospace';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (text !== undefined) e.textContent = text;
  return e;
}

export const BTN = `font-family:${FONT};font-size:10px;line-height:1.4;padding:12px 10px;border:0;box-shadow:3px 3px 0 #000;cursor:pointer;text-align:center;display:block;width:100%;box-sizing:border-box;`;

export function btn(label: string, bg: string, fg = '#fff'): HTMLButtonElement {
  const b = el('button', `${BTN}background:${bg};color:${fg};`, label);
  b.type = 'button';
  return b;
}

/** Scarica un file di testo (su Android finisce in Download). */
export function downloadText(name: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function summaryText(): string {
  const c = currentCustom();
  if (!c) return 'Nessun file caricato: squadre e giocatori originali.';
  const d = new Date(c.at);
  const when = Number.isNaN(d.getTime()) ? '' : ` il ${d.toLocaleDateString('it-IT')} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
  const s = c.summary;
  const parts = [`${s.teams} squadre`, `${s.players} giocatori`];
  if (s.leggenda) parts.push(`${s.leggenda} voci Leggenda`);
  return `File attivo: ${c.fileName} (caricato${when}). Cambia ${parts.join(', ')}.`;
}

/** Apre la finestra. `onChange` viene chiamata quando i dati del gioco cambiano. */
export function openPersonalizza(onChange?: () => void): void {
  if (document.getElementById('personalizza')) return;
  const wrap = el(
    'div',
    `position:fixed;inset:0;z-index:60;background:rgba(13,10,26,0.9);font-family:${FONT};overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;justify-content:center;align-items:flex-start;padding:12px;box-sizing:border-box;`,
  );
  wrap.id = 'personalizza';
  const box = el('div', 'background:#1b1d2e;border:3px solid #ffd23f;box-shadow:4px 4px 0 #000;padding:14px;width:min(94vw,560px);box-sizing:border-box;display:flex;flex-direction:column;gap:10px;color:#e8ecff;');
  const head = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;');
  head.append(el('div', 'color:#ffd23f;font-size:13px;', 'PERSONALIZZA'));
  const close = btn('X', '#3a3d55');
  close.style.width = '44px';
  close.setAttribute('aria-label', 'Chiudi');
  head.append(close);
  const help = el(
    'div',
    'font-size:8px;line-height:1.8;color:#b8bcd8;',
    'Cambia nomi di squadre e calciatori, sigle, colori, stelle, statistiche e aspetto dei giocatori: pelle, capelli, taglio, barba, scarpe (anche nella Leggenda). 1) Scarica il modello  2) Modificalo con un editor di testo o con MODIFICA QUI  3) Importalo. Puoi tornare agli originali quando vuoi.',
  );
  const status = el('div', 'font-size:8px;line-height:1.8;padding:8px;background:#0d0a1a;border:2px solid #3a3d55;color:#5be37d;');
  const msg = el('div', 'font-size:8px;line-height:1.8;display:none;max-height:38vh;overflow-y:auto;padding:8px;background:#0d0a1a;border:2px solid #3a3d55;');
  const grid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;');

  // importa: un vero <input type=file> dentro un'etichetta (funziona su ogni telefono)
  const imp = el('label', `${BTN}background:#2f9a50;color:#fff;`, 'IMPORTA FILE');
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,.txt,application/json,text/plain';
  file.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';
  imp.append(file);
  const exp = btn('SCARICA MODELLO', '#2f6fd0');
  const edit = btn('MODIFICA QUI', '#8a3fd0');
  const reset = btn('ORIGINALI', '#c0306a');
  grid.append(imp, exp, edit, reset);

  // editor di testo nel gioco
  const editor = el('div', 'display:none;flex-direction:column;gap:8px;');
  const area = el('textarea', 'width:100%;height:46vh;box-sizing:border-box;font:12px/1.4 monospace;background:#0d0a1a;color:#fff;border:2px solid #3a3d55;padding:8px;white-space:pre;overflow:auto;');
  area.spellcheck = false;
  area.setAttribute('autocapitalize', 'off');
  area.setAttribute('autocomplete', 'off');
  const erow = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;');
  const ecancel = btn('ANNULLA', '#3a3d55');
  const esave = btn('APPLICA', '#5be37d', '#1a1222');
  erow.append(ecancel, esave);
  editor.append(area, erow);

  box.append(head, help, status, grid, editor, msg);
  wrap.append(box);
  document.body.append(wrap);

  const refresh = () => {
    status.textContent = summaryText();
    status.style.color = currentCustom() ? '#5be37d' : '#b8bcd8';
    reset.style.opacity = currentCustom() ? '1' : '0.5';
  };
  refresh();

  const show = (lines: { t: string; c: string }[]) => {
    msg.replaceChildren(...lines.map((l) => el('div', `color:${l.c};margin-bottom:6px;word-break:break-word;`, l.t)));
    msg.style.display = lines.length ? 'block' : 'none';
    msg.scrollTop = 0;
  };

  const report = (res: ParseResult) => {
    const lines: { t: string; c: string }[] = [];
    if (res.ok) {
      const s = res.summary!;
      const nothing = s.teams + s.players + s.leggenda === 0;
      lines.push({ t: nothing ? 'File caricato, ma è uguale agli originali: nessun cambiamento.' : 'FILE CARICATO! Le modifiche valgono in tutte le modalità.', c: '#5be37d' });
      if (!nothing) lines.push({ t: 'Nel Manager i nomi si aggiornano anche nella stagione in corso.', c: '#b8bcd8' });
    } else {
      lines.push({ t: `FILE NON CARICATO: ${res.errors.length === 1 ? 'c\'è un errore' : `ci sono ${res.errors.length} errori`}. Il gioco resta com'era.`, c: '#ff6a6a' });
      for (const e of res.errors.slice(0, 40)) lines.push({ t: `• ${e}`, c: '#ff9a9a' });
      if (res.errors.length > 40) lines.push({ t: `… e altri ${res.errors.length - 40}.`, c: '#ff9a9a' });
    }
    if (res.warnings.length) {
      lines.push({ t: `Avvisi (${res.warnings.length}):`, c: '#ffd23f' });
      for (const w of res.warnings.slice(0, 20)) lines.push({ t: `• ${w}`, c: '#ffe08a' });
      if (res.warnings.length > 20) lines.push({ t: `… e altri ${res.warnings.length - 20}.`, c: '#ffe08a' });
    }
    show(lines);
  };

  const doImport = (text: string, name: string) => {
    let res: ParseResult;
    try {
      res = importCustom(text, name);
    } catch (e) {
      res = { ok: false, errors: [`Errore imprevisto: ${e instanceof Error ? e.message : e}`], warnings: [] };
    }
    report(res);
    refresh();
    if (res.ok) onChange?.();
    return res.ok;
  };

  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    if (f.size > 1_000_000) {
      show([{ t: 'FILE NON CARICATO: è troppo grande (massimo 1 MB).', c: '#ff6a6a' }]);
      return;
    }
    const r = new FileReader();
    r.onload = () => doImport(String(r.result ?? ''), f.name);
    r.onerror = () => show([{ t: 'Non riesco a leggere il file.', c: '#ff6a6a' }]);
    r.readAsText(f);
  });

  exp.addEventListener('click', () => {
    downloadText('pixel-calcio-squadre.json', exportTemplateText());
    show([
      { t: 'Modello scaricato: pixel-calcio-squadre.json (cartella Download).', c: '#5be37d' },
      { t: 'Contiene tutti i dati attuali. Cambia solo quello che vuoi, poi IMPORTA FILE.', c: '#b8bcd8' },
    ]);
  });

  let confirmReset = false;
  reset.addEventListener('click', () => {
    if (!currentCustom()) {
      show([{ t: 'Stai già usando i dati originali.', c: '#b8bcd8' }]);
      return;
    }
    if (!confirmReset) {
      confirmReset = true;
      reset.textContent = 'SICURO? TOCCA';
      setTimeout(() => {
        confirmReset = false;
        reset.textContent = 'ORIGINALI';
      }, 4000);
      return;
    }
    confirmReset = false;
    reset.textContent = 'ORIGINALI';
    removeCustom();
    refresh();
    show([{ t: 'File rimosso: squadre e giocatori sono tornati quelli originali.', c: '#5be37d' }]);
    onChange?.();
  });

  edit.addEventListener('click', () => {
    area.value = exportTemplateText();
    grid.style.display = 'none';
    editor.style.display = 'flex';
    show([]);
    area.focus();
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
  });
  const closeEditor = () => {
    editor.style.display = 'none';
    grid.style.display = 'grid';
  };
  ecancel.addEventListener('click', () => {
    closeEditor();
    show([]);
  });
  esave.addEventListener('click', () => {
    if (doImport(area.value, 'modificato nel gioco')) closeEditor();
  });

  // tocchi e clic sulla finestra non devono arrivare al gioco sotto (Phaser ascolta anche su window)
  for (const ev of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'touchmove', 'wheel']) {
    wrap.addEventListener(ev, (e) => e.stopPropagation());
  }
  const shut = () => wrap.remove();
  // i tasti scritti nell'editor non devono arrivare al gioco
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') shut();
    e.stopPropagation();
  });
  close.addEventListener('click', shut);
}
