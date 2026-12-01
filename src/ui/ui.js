// DOM user interface over the Phaser canvas: HUD, dialogue box, panels, toasts, prompts.
// While anything here is open the world pauses (see `busy`).

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(root) {
    this.root = root;
    this.hud = el('div', 'hud');
    this.prompt = el('div', 'prompt');
    this.toasts = el('div', 'toasts');
    this.dialogue = el('div', 'dialogue');
    this.dialogue.hidden = true;
    this.modal = el('div', 'modal');
    this.modal.hidden = true;
    this.screen = el('div', 'screen');
    this.screen.hidden = true;
    root.append(this.hud, this.prompt, this.toasts, this.dialogue, this.modal, this.screen);
    this.actHandler = null;
    this.onHudButton = () => {};
    this._sayQueue = null;

    this.dialogue.addEventListener('click', () => this._advance());
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Escape' && !this.dialogue.hidden) { this._advance(true); return; }
      if (e.code === 'Escape' && !this.modal.hidden && this._closable && !this.actHandler) { this.closePanel(); return; }
      const act = e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter';
      if (!act) return;
      if (!this.dialogue.hidden) { e.preventDefault(); this._advance(); return; }
      if (this.actHandler) { e.preventDefault(); this.actHandler('down'); }
    });
    addEventListener('keyup', (e) => {
      if ((e.code === 'KeyE' || e.code === 'Space') && this.actHandler) this.actHandler('up');
    });
  }

  get busy() {
    return !this.dialogue.hidden || !this.modal.hidden || !this.screen.hidden;
  }

  // ---------- HUD ----------
  updateHud({ day, phase, phaseIcon, hunger, hungerLabel, objective }) {
    const key = `${day}|${phase}|${Math.round(hunger)}|${hungerLabel}|${objective}`;
    if (key === this._hudKey) return;
    this._hudKey = key;
    this.hud.innerHTML = `
      <div class="hud-left">
        <span class="chip"><b>Day ${day}</b> · <span aria-hidden="true">${phaseIcon}</span> ${phase}</span>
        <span class="chip hunger" title="Hunger"><span class="lbl">${hungerLabel}</span>
          <i class="meter"><i style="width:${Math.max(0, Math.min(100, hunger))}%;background:${hunger < 25 ? '#d9531e' : '#f0a23b'}"></i></i></span>
        ${objective ? `<span class="chip objective"><span aria-hidden="true">◆</span> ${esc(objective)}</span>` : ''}
      </div>
      <div class="hud-right">
        <button class="hbtn" data-h="bag" aria-label="Bag">Bag</button>
        <button class="hbtn" data-h="journal" aria-label="Journal">Journal</button>
      </div>`;
    this.hud.querySelectorAll('[data-h]').forEach((b) => b.addEventListener('click', () => this.onHudButton(b.dataset.h)));
  }

  setPrompt(text) {
    if (text === this._prompt) return;
    this._prompt = text;
    this.prompt.textContent = text ? text : '';
    this.prompt.hidden = !text;
  }

  toast(text, kind = '') {
    const t = el('div', `toast ${kind}`, esc(text));
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  }

  // ---------- dialogue ----------
  /** lines: [{ name, text, subtitle, pending, narration }] -> resolves when the player has read them all. */
  say(lines) {
    if (!lines.length) return Promise.resolve();
    return new Promise((resolve) => {
      this._sayQueue = { lines, i: 0, resolve };
      this.dialogue.hidden = false;
      this._showLine();
    });
  }

  _showLine() {
    const q = this._sayQueue;
    const l = q.lines[q.i];
    this.dialogue.className = `dialogue ${l.narration ? 'narration' : ''}`;
    this.dialogue.innerHTML = `
      ${l.narration ? '' : `<div class="who">${esc(l.name)}</div>`}
      <div class="text">${esc(l.text)}</div>
      ${l.subtitle ? `<div class="sub">${esc(l.subtitle)}</div>` : ''}
      <div class="foot">${l.pending ? '<span class="pending" title="This line will be spoken in Efik once a speaker has supplied and checked it.">English subtitle · Efik line awaiting a speaker</span>' : '<span></span>'}
      <span class="next">${q.i < q.lines.length - 1 ? 'Next ▸' : 'Close ▸'}</span></div>`;
  }

  _advance(skipAll = false) {
    const q = this._sayQueue;
    if (!q) return;
    q.i = skipAll ? q.lines.length : q.i + 1;
    if (q.i >= q.lines.length) {
      this.dialogue.hidden = true;
      this._sayQueue = null;
      q.resolve();
    } else this._showLine();
  }

  // ---------- panels ----------
  /**
   * Show a panel. buttons: [{ label, sub, onClick, disabled, kind }].
   * onClick returning a falsy value closes the panel unless `keepOpen` is set.
   */
  panel({ title, html = '', buttons = [], closable = true, cls = '' }) {
    this._closable = closable;
    this.modal.hidden = false;
    const card = el('div', `card ${cls}`);
    card.innerHTML = `<h2>${esc(title)}</h2><div class="body">${html}</div>`;
    const row = el('div', 'row');
    for (const b of buttons) {
      const btn = el('button', b.kind ?? '', `${esc(b.label)}${b.sub ? `<small>${esc(b.sub)}</small>` : ''}`);
      btn.disabled = !!b.disabled;
      btn.addEventListener('click', () => { if (!btn.disabled) b.onClick?.(); });
      row.append(btn);
    }
    if (buttons.length) card.append(row);
    this.modal.replaceChildren(card);
    const first = card.querySelector('button:not(:disabled)');
    if (first && matchMedia('(hover: hover)').matches) first.focus({ preventScroll: true });
    return card;
  }

  closePanel() {
    this.modal.hidden = true;
    this.modal.replaceChildren();
    this.actHandler = null;
  }

  // ---------- full screens (title, chapter end) ----------
  showScreen(html) {
    this.screen.innerHTML = html;
    this.screen.hidden = false;
    return this.screen;
  }

  hideScreen() {
    this.screen.hidden = true;
    this.screen.replaceChildren();
  }
}
