// The game HUD, after the trailer: status (day, time, hunger), quest panel, prompt banner, mini-map,
// Bag / Journal, a gauge, the stick, the context action button with Y and B, hearts, toasts and cards.
// The stick and buttons are driven by Input, so they move for keyboard players too.
import { Minimap } from './minimap.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const div = (cls, html = '') => {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  return e;
};

export class Hud {
  constructor(parent, { input, map, iconFor }) {
    this.input = input;
    this.iconFor = iconFor;
    this.el = div('u-hud');
    this.el.hidden = true;
    parent.append(this.el);

    this.status = div('u-panel u-status', '<b class="when"></b><div class="row"><span>Hunger</span><i class="bar"><i></i></i></div>');
    this.quest = div('u-panel u-quest', '<b class="title"></b><span class="text"></span>');
    this.hearts = div('u-panel u-hearts');
    this.hearts.hidden = true;
    this.prompt = div('u-pill u-prompt');
    this.banner = div('u-banner');
    this.gauge = div('u-panel u-gauge', '<b class="label"></b><i class="bar"><i></i></i>');
    this.gauge.hidden = true;
    const right = div('u-topright');
    this.bagBtn = this.button('u-pill u-small', 'Bag', () => input.emit('bag'));
    this.journalBtn = this.button('u-pill u-small', 'Journal', () => input.emit('journal'));
    const pills = div('u-pills');
    pills.append(this.bagBtn, this.journalBtn);
    right.append(pills);
    this.minimap = new Minimap(right, map);
    this.talk = div('u-pill u-talk');
    this.talk.hidden = true;
    this.toasts = div('u-toasts');
    this.card = div('u-card');
    this.card.hidden = true;

    this.stick = this.makeStick();
    this.actions = this.makeActions();
    this.el.append(this.status, this.quest, this.hearts, this.prompt, this.banner, this.gauge, right, this.talk,
      this.toasts, this.card, this.stick, this.actions);

    input.on('change', () => this.mirror());
    input.on('action', () => this.mirror());
    this.setPrompt(null);
  }

  button(cls, label, onClick) {
    const b = document.createElement('button');
    b.className = cls;
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  // ---------- the stick ----------
  makeStick() {
    const s = div('u-stick', '<i class="ar up"></i><i class="ar down"></i><i class="ar left"></i><i class="ar right"></i><i class="knob"></i>');
    this.knob = s.querySelector('.knob');
    let id = null;
    const move = (e) => {
      const r = s.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width * 0.36;
      let x = (e.clientX - cx) / R, y = (e.clientY - cy) / R;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.input.setStick(x, y);
    };
    s.addEventListener('pointerdown', (e) => { id = e.pointerId; s.setPointerCapture(id); move(e); e.preventDefault(); });
    s.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; this.input.setStick(0, 0); };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    return s;
  }

  // ---------- the action cluster ----------
  makeActions() {
    const a = div('u-actions');
    this.actBtn = document.createElement('button');
    this.actBtn.type = 'button';
    this.actBtn.className = 'u-act';
    this.actBtn.innerHTML = '<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/></svg><span></span>';
    this.actLabel = this.actBtn.querySelector('span');
    this.ring = this.actBtn.querySelector('.ring circle');
    const down = (e) => { e.preventDefault(); this.actBtn.setPointerCapture?.(e.pointerId); this.input.actionDown('button'); };
    const up = () => this.input.actionUp('button');
    this.actBtn.addEventListener('pointerdown', down);
    this.actBtn.addEventListener('pointerup', up);
    this.actBtn.addEventListener('pointercancel', up);
    this.actBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    this.yBtn = this.button('u-round y', 'Y', () => this.input.emit('journal'));
    this.yBtn.title = 'Journal (J)';
    this.bBtn = this.button('u-round b', 'B', () => this.input.emit('bag'));
    this.bBtn.title = 'Bag (B)';
    a.append(this.yBtn, this.bBtn, this.actBtn);
    return a;
  }

  /** Mirror real input on the on-screen controls. */
  mirror() {
    const v = this.input.vector();
    this.knob.style.transform = `translate(calc(-50% + ${v.x * 34}%), calc(-50% + ${v.y * 34}%))`;
    this.stick.classList.toggle('active', Math.hypot(v.x, v.y) > 0.05);
    for (const d of ['up', 'down', 'left', 'right']) {
      const on = (d === 'up' && v.y < -0.4) || (d === 'down' && v.y > 0.4) || (d === 'left' && v.x < -0.4) || (d === 'right' && v.x > 0.4);
      this.stick.querySelector(`.ar.${d}`).classList.toggle('on', on);
    }
    this.actBtn.classList.toggle('down', this.input.actionHeld);
  }

  /** The direction just pressed, flashed on the stick (for sequence moves). */
  flashDir(d) {
    const ar = this.stick.querySelector(`.ar.${d}`);
    if (!ar) return;
    ar.classList.remove('flash');
    void ar.offsetWidth;
    ar.classList.add('flash');
  }

  // ---------- setters ----------
  show(v) { this.el.hidden = !v; }

  setTime(day, label) { this.status.querySelector('.when').textContent = `Day ${day} · ${label}`; }

  setHunger(v) { this.status.querySelector('.bar > i').style.width = `${Math.max(0, Math.min(100, v))}%`; }

  setQuest(q) {
    this.quest.hidden = !q;
    if (!q) return;
    this.quest.classList.toggle('done', !!q.done);
    this.quest.querySelector('.title').textContent = `${q.done ? '✓' : '◆'} ${q.title}`;
    this.quest.querySelector('.text').textContent = q.text;
    let g = this.quest.querySelector('.qsign');
    if (q.signUrl) {
      if (!g) { g = document.createElement('img'); g.className = 'qsign'; this.quest.prepend(g); }
      if (g.getAttribute('src') !== q.signUrl) { g.src = q.signUrl; g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop'); }
      g.alt = q.signName ?? '';
      this.quest.classList.add('signed');
    } else { g?.remove(); this.quest.classList.remove('signed'); }
  }

  setPrompt(text) {
    this.prompt.hidden = !text;
    if (text) this.prompt.textContent = text;
  }

  setAction(label, { enabled = true, pulse = false } = {}) {
    this.actLabel.textContent = label ?? '';
    this.actBtn.classList.toggle('off', !label || !enabled);
    this.actBtn.classList.toggle('pulse', !!pulse);
    this.actBtn.setAttribute('aria-label', label ?? 'Action');
  }

  setRing(frac) {
    const c = 2 * Math.PI * 46;
    this.ring.style.strokeDasharray = `${c}`;
    this.ring.style.strokeDashoffset = `${c * (1 - Math.max(0, Math.min(1, frac ?? 0)))}`;
    this.actBtn.classList.toggle('ringed', frac != null);
  }

  setGauge(g) {
    this.gauge.hidden = !g;
    if (!g) return;
    this.gauge.querySelector('.label').textContent = g.label;
    const bar = this.gauge.querySelector('.bar > i');
    bar.style.width = `${Math.round(Math.max(0, Math.min(1, g.value)) * 100)}%`;
    bar.style.background = g.color ?? '';
  }

  setHearts(name, hearts, max) {
    this.hearts.hidden = name == null;
    if (name == null) return;
    let h = '';
    for (let i = 1; i <= max; i++) h += `<i class="${hearts >= i ? 'full' : hearts >= i - 0.5 ? 'half' : ''}">♥</i>`;
    this.hearts.innerHTML = `<b>${esc(name)}</b><span class="hs" aria-label="${hearts} of ${max} hearts">${h}</span>`;
  }

  bumpHearts(delta) {
    this.hearts.classList.remove('up', 'downb');
    void this.hearts.offsetWidth;
    this.hearts.classList.add(delta >= 0 ? 'up' : 'downb');
  }

  /** A short location title across the top. */
  showBanner(b, ms = 4500) {
    if (!b) return;
    this.banner.innerHTML = `<h2>${esc(b.title)}</h2>${b.sub ? `<p>${esc(b.sub)}</p>` : ''}`;
    this.banner.classList.remove('in');
    void this.banner.offsetWidth;
    this.banner.classList.add('in');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => this.banner.classList.remove('in'), ms);
  }

  /** "Talk · <name>" floating over the world (x, y in screen px) or null. */
  setTalk(text, x, y) {
    this.talk.hidden = !text;
    if (!text) return;
    this.talk.textContent = text;
    if (x != null) { this.talk.style.left = `${x}px`; this.talk.style.top = `${y}px`; this.talk.classList.add('at'); }
    else { this.talk.classList.remove('at'); this.talk.style.left = ''; this.talk.style.top = ''; }
  }

  toast(text, icon) {
    const src = icon ? this.iconFor(icon) : null;
    const t = div('u-toast', `${src ? `<img src="${esc(src)}" alt="">` : ''}<span>${esc(text)}</span>`);
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  /** A text card over the picture (placeholder clips, results). Resolves on tap/action or after ms. */
  showCard(text, { ms = 2600, sub = null } = {}) {
    this.card.innerHTML = `<p>${esc(text)}</p>${sub ? `<small>${esc(sub)}</small>` : ''}`;
    this.card.hidden = false;
    this.card.classList.remove('in');
    void this.card.offsetWidth;
    this.card.classList.add('in');
    return new Promise((resolve) => {
      let done = false;
      const close = () => {
        if (done) return;
        done = true;
        off();
        this.card.classList.remove('in');
        setTimeout(() => { this.card.hidden = true; resolve(); }, 250);
      };
      const off = this.input.on('action', (phase) => { if (phase === 'down') close(); });
      this.card.onclick = close;
      setTimeout(close, ms);
    });
  }
}
