/**
 * Finestra CODICE SQUADRA (HTML sopra il gioco): scegli una squadra e mandala a un amico
 * con un codice di testo o un QR; oppure incolla il codice di un amico e mettilo al posto
 * di una squadra del gioco.
 */
import { TEAMS } from '../data/teams';
import { exportTeam, importTeamPatch } from '../data/custom';
import { decodeTeam, encodeTeam, shareUrl, type FileTeam } from '../modes/codiceSquadra';
import { qrCanvas } from './qr';
import { load } from '../save/storage';

const FONT = '"Press Start 2P",monospace';
const BTN = `font-family:${FONT};font-size:9px;line-height:1.4;padding:11px 8px;border:0;box-shadow:3px 3px 0 #000;cursor:pointer;text-align:center;display:block;width:100%;box-sizing:border-box;`;
const FIELD = `font-family:${FONT};font-size:9px;background:#0d0a1a;color:#fff;border:2px solid #3a3d55;padding:8px;width:100%;box-sizing:border-box;`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (text !== undefined) e.textContent = text;
  return e;
}

function btn(label: string, bg: string, fg = '#fff'): HTMLButtonElement {
  const b = el('button', `${BTN}background:${bg};color:${fg};`, label);
  b.type = 'button';
  return b;
}

function teamSelect(selected: string): HTMLSelectElement {
  const s = el('select', FIELD);
  for (const t of TEAMS) {
    const o = document.createElement('option');
    o.value = t.id;
    o.textContent = t.name;
    if (t.id === selected) o.selected = true;
    s.append(o);
  }
  return s;
}

/** Codice della squadra `id` (con le modifiche di PERSONALIZZA). */
export function codeOf(id: string): string | undefined {
  const t = exportTeam(id) as FileTeam | undefined;
  return t ? encodeTeam(t) : undefined;
}

/** Apre la finestra. `prefill` è un codice ricevuto (dal link ?squadra=). */
export function openCodiceSquadra(onClose: () => void, prefill?: string): void {
  if (document.getElementById('codice-squadra')) return;
  const wrap = el(
    'div',
    `position:fixed;inset:0;z-index:60;background:rgba(13,10,26,0.92);font-family:${FONT};overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;justify-content:center;align-items:flex-start;padding:12px;box-sizing:border-box;`,
  );
  wrap.id = 'codice-squadra';
  const box = el('div', 'background:#1b1d2e;border:3px solid #2f9a8a;box-shadow:4px 4px 0 #000;padding:14px;width:min(94vw,560px);box-sizing:border-box;display:flex;flex-direction:column;gap:10px;color:#e8ecff;');
  const head = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;');
  head.append(el('div', 'color:#5be3c8;font-size:13px;', 'CODICE SQUADRA'));
  const close = btn('X', '#3a3d55');
  close.style.width = '44px';
  close.setAttribute('aria-label', 'Chiudi');
  head.append(close);

  // --- condividi ---
  const shareBox = el('div', 'display:flex;flex-direction:column;gap:8px;padding:10px;background:#141626;border:2px solid #3a3d55;');
  shareBox.append(el('div', 'font-size:9px;color:#ffd23f;', 'MANDA UNA SQUADRA'));
  shareBox.append(el('div', 'font-size:7px;line-height:1.8;color:#b8bcd8;', "Nomi, colori, stelle, statistiche e aspetto dei giocatori (anche quelli cambiati con PERSONALIZZA). L'amico inquadra il QR o incolla il codice."));
  const sel = teamSelect(load().settings.homeTeam);
  const qrHolder = el('div', 'display:flex;justify-content:center;background:#fff;padding:6px;align-self:center;max-width:100%;');
  const codeArea = el('textarea', `${FIELD}height:64px;font:11px/1.3 monospace;word-break:break-all;resize:none;`);
  codeArea.readOnly = true;
  const row = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;');
  const copy = btn('COPIA CODICE', '#2f6fd0');
  const share = btn('CONDIVIDI', '#2f9a50');
  row.append(copy, share);
  shareBox.append(sel, qrHolder, codeArea, row);

  // --- importa ---
  const impBox = el('div', 'display:flex;flex-direction:column;gap:8px;padding:10px;background:#141626;border:2px solid #3a3d55;');
  impBox.append(el('div', 'font-size:9px;color:#ffd23f;', 'RICEVI UNA SQUADRA'));
  const paste = el('textarea', `${FIELD}height:64px;font:11px/1.3 monospace;resize:none;`);
  paste.placeholder = 'Incolla qui il codice (PC1-...) o il link';
  paste.spellcheck = false;
  paste.setAttribute('autocapitalize', 'off');
  paste.setAttribute('autocomplete', 'off');
  const preview = el('div', 'font-size:8px;line-height:1.8;color:#b8bcd8;min-height:14px;word-break:break-word;');
  impBox.append(paste, preview, el('div', 'font-size:7px;color:#b8bcd8;', 'AL POSTO DI:'));
  const slot = teamSelect(TEAMS[TEAMS.length - 1].id);
  const doImp = btn('METTI IN SQUADRA', '#d07a2f');
  impBox.append(slot, doImp);

  box.append(head, shareBox, impBox);
  wrap.append(box);
  document.body.append(wrap);

  let code = '';
  const refreshCode = () => {
    code = codeOf(sel.value) ?? '';
    codeArea.value = code;
    qrHolder.replaceChildren();
    if (!code) return;
    try {
      const cv = qrCanvas(shareUrl(code), 3);
      cv.style.cssText = 'width:min(70vw,260px);height:auto;image-rendering:pixelated;display:block;';
      qrHolder.append(cv);
    } catch {
      qrHolder.append(el('div', 'font-size:7px;color:#000;padding:8px;', 'Squadra troppo lunga per il QR: usa il codice.'));
    }
  };
  refreshCode();
  sel.addEventListener('change', refreshCode);

  const flash = (b: HTMLButtonElement, text: string) => {
    const old = b.textContent;
    b.textContent = text;
    setTimeout(() => (b.textContent = old), 1400);
  };
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code);
      flash(copy, 'COPIATO!');
    } catch {
      codeArea.focus();
      codeArea.select();
      flash(copy, 'SELEZIONATO');
    }
  });
  share.addEventListener('click', async () => {
    const name = TEAMS.find((t) => t.id === sel.value)?.name ?? 'squadra';
    const data = { title: 'Pixel Calcio', text: `Gioca contro la mia squadra ${name}! Codice: ${code}`, url: shareUrl(code) };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        flash(share, 'LINK COPIATO');
      }
    } catch {
      /* annullato */
    }
  });

  let decoded: FileTeam | undefined;
  const check = () => {
    decoded = undefined;
    doImp.style.opacity = '0.5';
    if (!paste.value.trim()) {
      preview.textContent = '';
      return;
    }
    const r = decodeTeam(paste.value);
    if (r.error || !r.team) {
      preview.style.color = '#ff6a6a';
      preview.textContent = r.error ?? 'Codice non valido.';
      return;
    }
    decoded = r.team;
    doImp.style.opacity = '1';
    preview.style.color = '#5be37d';
    preview.textContent = `${r.team.nome} (${r.team.sigla}) · ${r.team.stelle} stelle · ${r.team.giocatori.length} giocatori`;
    const same = TEAMS.find((t) => t.id === r.team!.id);
    if (same) slot.value = same.id;
  };
  paste.addEventListener('input', check);
  if (prefill) {
    paste.value = prefill;
    check();
    setTimeout(() => impBox.scrollIntoView({ behavior: 'smooth' }), 50);
  }

  doImp.addEventListener('click', () => {
    if (!decoded) return;
    const res = importTeamPatch({ ...decoded, id: slot.value }, 'codice di ' + decoded.nome);
    if (!res.ok) {
      preview.style.color = '#ff6a6a';
      preview.textContent = res.errors[0] ?? 'Non sono riuscito a usare il codice.';
      return;
    }
    preview.style.color = '#5be37d';
    preview.textContent = `FATTO! ${decoded.nome} ora gioca al posto di ${TEAMS.find((t) => t.id === slot.value)?.name ?? slot.value}. Per tornare agli originali: PERSONALIZZA > ORIGINALI.`;
    paste.value = '';
    decoded = undefined;
    doImp.style.opacity = '0.5';
    refreshCode();
    for (const s of [sel, slot]) for (const o of Array.from(s.options)) o.textContent = TEAMS.find((t) => t.id === o.value)?.name ?? o.value;
  });

  const done = () => {
    wrap.remove();
    onClose();
  };
  close.addEventListener('click', done);
}

let pending: string | null | undefined;

/** Legge il codice arrivato col link (?squadra=...) e toglie il parametro dall'indirizzo. */
export function readSharedLink(): void {
  if (pending === undefined) {
    pending = null;
    try {
      const v = new URLSearchParams(location.search).get('squadra');
      if (v) {
        pending = v;
        const u = new URL(location.href);
        u.searchParams.delete('squadra');
        history.replaceState(null, '', u.pathname + u.search + u.hash);
      }
    } catch {
      /* niente */
    }
  }
}

/** Codice arrivato col link, una volta sola. */
export function takePendingCode(): string | undefined {
  readSharedLink();
  const c = pending ?? undefined;
  pending = null;
  return c;
}
