// The demo's light HUD: objective, the basket, place titles, toasts, the tap prompt and a panel.
import { esc } from '../ui.js';

const el = (cls, html = '') => {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  return e;
};

export class DemoHud {
  constructor(root, { iconFor }) {
    this.iconFor = iconFor;
    this.top = el('d-top');
    this.objective = el('d-objective');
    this.bag = el('d-bag');
    this.top.append(this.objective, this.bag);
    this.card = el('d-card');
    this.toasts = el('d-toasts');
    this.prompt = el('d-prompt');
    this.panelEl = el('d-modal');
    this.panelEl.hidden = true;
    this.game = el('d-game');
    this.game.hidden = true;
    root.append(this.top, this.card, this.toasts, this.prompt, this.game, this.panelEl);
    this.setObjective(null);
    this.setPrompt(null);
  }

  setObjective(text) {
    this.objective.hidden = !text;
    if (text && text !== this._obj) {
      this.objective.innerHTML = `<span class="gem" aria-hidden="true"></span>${esc(text)}`;
      this.objective.classList.remove('pop'); void this.objective.offsetWidth; this.objective.classList.add('pop');
    }
    this._obj = text;
  }

  /** items: [{ id, name, n }] */
  setBag(items) {
    const key = items.map((i) => `${i.id}${i.n}`).join();
    if (key === this._bag) return;
    this._bag = key;
    this.bag.innerHTML = items.map((i) => {
      const icon = this.iconFor(i.id);
      return `<span class="d-item" title="${esc(i.name)}">${icon ? `<img src="${esc(icon)}" alt="">` : `<i class="d-noicon">${esc(i.name[0])}</i>`}<b>${i.n}</b><span class="nm">${esc(i.name)}</span></span>`;
    }).join('');
    this.bag.hidden = !items.length;
  }

  title(text, sub = '') {
    if (!text) return;
    this.card.innerHTML = `<div class="rule"></div><h2>${esc(text)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}<div class="rule"></div>`;
    this.card.classList.remove('show'); void this.card.offsetWidth; this.card.classList.add('show');
  }

  toast(text, kind = '') {
    const t = el(`d-toast ${kind}`, esc(text));
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 2400);
    setTimeout(() => t.remove(), 3000);
  }

  setPrompt(text, x = 0, y = 0) {
    this.prompt.hidden = !text;
    if (!text) return;
    if (text !== this._prompt) this.prompt.textContent = text;
    this._prompt = text;
    this.prompt.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }

  /** A carved panel. buttons: [{ label, sub, kind, disabled, onClick }] */
  panel({ title, html = '', buttons = [], cls = '' }) {
    this.panelEl.hidden = false;
    this.panelEl.innerHTML = `<div class="d-panel ${cls}"><h2>${esc(title)}</h2><div class="d-panel-body">${html}</div><div class="d-panel-row"></div></div>`;
    const row = this.panelEl.querySelector('.d-panel-row');
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = `d-btn ${b.kind ?? ''}`;
      btn.innerHTML = `${esc(b.label)}${b.sub ? `<small>${esc(b.sub)}</small>` : ''}`;
      btn.disabled = !!b.disabled;
      btn.addEventListener('click', () => b.onClick?.());
      row.append(btn);
    }
    return this.panelEl.querySelector('.d-panel');
  }

  closePanel() {
    this.panelEl.hidden = true;
    this.panelEl.innerHTML = '';
  }

  /** The bottom strip used by mini-games. */
  gameStrip(html) {
    this.game.hidden = false;
    this.game.innerHTML = html;
    return this.game;
  }

  closeGame() {
    this.game.hidden = true;
    this.game.innerHTML = '';
  }
}
