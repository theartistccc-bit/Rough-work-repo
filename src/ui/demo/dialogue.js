// Carved-wood dialogue box: painted portrait, name plaque, typed text, and choices.
import { esc } from '../ui.js';

const CPS = 55; // characters per second while typing

export class DialogueBox {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.className = 'd-dialog';
    this.el.hidden = true;
    root.append(this.el);
    this.el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) { e.preventDefault(); this.advance(); } });
    addEventListener('keydown', (e) => {
      if (this.el.hidden || e.repeat) return;
      if (this.choice) {
        const n = Number(e.key);
        if (n >= 1 && n <= this.choice.n) { e.preventDefault(); this.choice.pick(n - 1); }
        if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); this.moveFocus(e.code === 'ArrowDown' ? 1 : -1); }
        if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') { e.preventDefault(); this.choice.pick(this.choice.focus); }
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') { e.preventDefault(); this.advance(); }
    });
  }

  get open() { return !this.el.hidden; }

  /** lines: [{ name, text, portrait, narration, pending, player }] */
  say(lines) {
    if (!lines.length) return Promise.resolve();
    return new Promise((resolve) => {
      this.queue = { lines, i: 0, resolve };
      this.show(lines[0]);
    });
  }

  render(l, { choices = null } = {}) {
    this.el.hidden = false;
    this.el.className = `d-dialog ${l.narration ? 'narration' : ''} ${l.player ? 'player' : ''} ${choices ? 'choosing' : ''}`;
    const portrait = !l.narration && l.portrait
      ? `<div class="d-portrait"><div class="d-portrait-bg"></div><img src="${esc(l.portrait)}" alt=""></div>` : '';
    this.el.innerHTML = `
      ${portrait}
      <div class="d-box">
        ${l.narration ? '' : `<div class="d-name">${esc(l.name)}</div>`}
        <div class="d-inner">
          <p class="d-text"></p>
          ${choices ? `<ol class="d-choices">${choices.map((c, i) => `<li><button data-i="${i}"><span class="n">${i + 1}</span>${esc(c)}</button></li>`).join('')}</ol>` : ''}
        </div>
        <div class="d-foot">
          ${l.pending ? '<span class="d-pending" title="This line will be spoken in Efik once a speaker has supplied and checked it.">English subtitle · Efik awaiting a speaker</span>' : '<span></span>'}
          ${choices ? '' : '<span class="d-next" aria-hidden="true">▾</span>'}
        </div>
      </div>`;
    this.textEl = this.el.querySelector('.d-text');
  }

  show(l) {
    this.render(l);
    this.type(l.text);
  }

  type(text) {
    clearInterval(this.timer);
    this.full = text;
    this.shown = 0;
    this.typing = true;
    this.textEl.textContent = '';
    const step = Math.max(1, Math.round(CPS / 30));
    this.timer = setInterval(() => {
      this.shown = Math.min(this.full.length, this.shown + step);
      this.textEl.textContent = this.full.slice(0, this.shown);
      if (this.shown >= this.full.length) this.finishTyping();
    }, 1000 / 30);
  }

  finishTyping() {
    clearInterval(this.timer);
    this.typing = false;
    if (this.textEl) this.textEl.textContent = this.full;
    this.el.classList.add('done');
  }

  advance() {
    if (this.choice) return;
    if (this.typing) return this.finishTyping();
    const q = this.queue;
    if (!q) return;
    q.i += 1;
    if (q.i >= q.lines.length) {
      this.queue = null;
      this.el.hidden = true;
      q.resolve();
    } else this.show(q.lines[q.i]);
  }

  /** Ask the player. head: the line shown above the options (speaker + prompt). */
  choose(head, options) {
    return new Promise((resolve) => {
      this.render(head, { choices: options });
      this.textEl.textContent = head.text ?? '';
      this.typing = false;
      const buttons = [...this.el.querySelectorAll('.d-choices button')];
      this.choice = {
        n: options.length,
        focus: 0,
        pick: (i) => {
          this.choice = null;
          this.el.hidden = true;
          resolve(i);
        },
      };
      buttons.forEach((b) => b.addEventListener('click', () => this.choice?.pick(Number(b.dataset.i))));
      if (matchMedia('(hover: hover)').matches) buttons[0]?.focus({ preventScroll: true });
    });
  }

  moveFocus(d) {
    const buttons = [...this.el.querySelectorAll('.d-choices button')];
    this.choice.focus = (this.choice.focus + d + buttons.length) % buttons.length;
    buttons[this.choice.focus].focus({ preventScroll: true });
  }
}
