// Reading Nsibidi: a sign is drawn stroke by stroke, the player picks its meaning, and learns it either way.
// Also the small card shown when a sign drawn into a picture is tapped.
import { esc } from './Hud.js';

export class SignRead {
  constructor(parent, { input, pause }) {
    this.parent = parent;
    this.input = input;
    this.pause = pause;
  }

  /** Resolves true if the player read the sign right. */
  ask({ sym, url, context, ask, after, options, wasRead }) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'u-read';
      el.innerHTML = `<div class="slate">
          <p class="ctx">${esc(context ?? '')}</p>
          <div class="glyph"><img src="${esc(url)}" alt="An Nsibidi sign"></div>
          <p class="ask">${esc(ask ?? 'What does it say?')}${wasRead ? ' <small>(you have read this one before)</small>' : ''}</p>
          <div class="opts">${options.map((o, i) => `<button type="button" data-i="${i}"><kbd>${i + 1}</kbd>${esc(o.meaning)}</button>`).join('')}</div>
          <div class="res" hidden></div>
        </div>`;
      this.parent.append(el);
      requestAnimationFrame(() => el.classList.add('in'));
      let answered = false;
      const choose = (i) => {
        if (answered || !options[i]) return;
        answered = true;
        offPick();
        const ok = options[i].correct;
        el.querySelectorAll('.opts button').forEach((b, k) => {
          b.disabled = true;
          if (options[k].correct) b.classList.add('right');
          else if (k === i) b.classList.add('wrong');
        });
        el.classList.add(ok ? 'ok' : 'no');
        const res = el.querySelector('.res');
        res.hidden = false;
        res.innerHTML = `<b>${ok ? 'You read it.' : 'Not quite.'}</b> <span>${esc(sym.name)}: “${esc(sym.meaning)}”</span>
          ${after ? `<p>${esc(after)}</p>` : ''}<small>${esc(sym.source)}</small>
          <button type="button" class="go">Continue</button>`;
        const go = () => { offAct(); el.classList.remove('in'); setTimeout(() => el.remove(), 350); resolve(ok); };
        res.querySelector('.go').addEventListener('click', go, { once: true });
        const offAct = this.input.on('action', (ph) => { if (ph === 'down') go(); });
      };
      el.querySelectorAll('.opts button').forEach((b) => b.addEventListener('click', () => choose(Number(b.dataset.i))));
      const offPick = this.input.on('pick', (i) => choose(i));
    });
  }

  info(sym, url, where, read) {
    this.close();
    const el = document.createElement('div');
    el.className = 'u-signinfo';
    el.innerHTML = `<img src="${esc(url)}" alt=""><div><small>Nsibidi${where ? ` · ${esc(where)}` : ''}</small><b>${esc(sym.name)}</b><span>“${esc(sym.meaning)}”</span><i>${esc(sym.source)}${read ? ' · you have read this sign' : ''}</i></div>`;
    el.addEventListener('click', () => this.close());
    this.parent.append(el);
    this.infoEl = el;
    requestAnimationFrame(() => el.classList.add('in'));
    clearTimeout(this.t);
    this.t = setTimeout(() => this.close(), 6000);
  }

  close() { this.infoEl?.remove(); this.infoEl = null; }
}
