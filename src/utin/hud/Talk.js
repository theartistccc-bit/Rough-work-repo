// Subtitles and choices along the bottom of the picture. Efik lines are shown only when a speaker has
// supplied and verified them; until then the English subtitle shows, with a small note.
import { esc } from './Hud.js';

export class Talk {
  constructor(parent, { input, D, onVoice }) {
    this.onVoice = onVoice;
    this.input = input;
    this.D = D;
    this.el = document.createElement('div');
    this.el.className = 'u-talkbox';
    this.el.hidden = true;
    parent.append(this.el);
    this.open = false;
    // recorded voices: one element, so a new line always cuts the last one off
    this.audio = new Audio();
    this.audio.preload = 'auto';
  }

  /** Call inside the first tap (phones only allow sound that a gesture started). */
  unlockVoice() {
    const first = Object.values(this.D.dialogue.lines).find((l) => l.voice);
    if (!first) return;
    const a = this.audio;
    a.muted = true;
    a.src = first.voice;
    a.play().then(() => { a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
  }

  voice(l) {
    const a = this.audio;
    a.pause();
    if (!l?.voice) return;
    a.muted = false;
    a.src = l.voice;
    a.currentTime = 0;
    a.volume = 1;
    this.onVoice?.(true, l);
    a.onended = () => this.onVoice?.(false);
    a.play().catch(() => { /* no sound allowed yet: the subtitle still shows */ });
  }

  stopVoice() { this.audio.pause(); this.onVoice?.(false); }

  speakerName(id) {
    if (!id || id === 'narrator' || id === 'player') return null;
    return this.D.npcs[id]?.name ?? id;
  }

  /** Show one line; resolves when the player taps or presses action. */
  line(id) {
    const l = this.D.dialogue.lines[id];
    if (!l) return Promise.resolve();
    const name = this.speakerName(l.speaker);
    const pending = !l.narration && l.efik == null && !l.voice;
    this.el.className = `u-talkbox${l.narration ? ' narr' : ''}`;
    this.el.innerHTML = `${name ? `<b class="who">${esc(name)}</b>` : ''}
      ${l.efik ? `<p class="efik">${esc(l.efik)}</p>` : ''}
      <p class="en">${esc(l.en)}</p>
      ${pending ? '<small class="pending">Efik line awaiting a speaker</small>' : ''}
      <i class="more">▸</i>`;
    this.el.hidden = false;
    this.open = true;
    this.voice(l);
    // the narrator is heard out: no tapping past a spoken narrator line until it has finished
    let locked = !!(l.narration && l.voice);
    if (locked) {
      const a = this.audio;
      this.el.classList.add('locked');
      const unlock = () => { locked = false; this.el.classList.remove('locked'); clearTimeout(cap); a.removeEventListener('ended', unlock); a.removeEventListener('error', unlock); };
      const cap = setTimeout(unlock, 25000); // never stuck if the audio stalls
      a.addEventListener('ended', unlock);
      a.addEventListener('error', unlock);
      a.play().catch(unlock); // sound blocked: nothing to wait for
    }
    return new Promise((resolve) => {
      const t0 = performance.now();
      const done = () => {
        if (locked) return;
        if (performance.now() - t0 < 250) return; // ignore the press that opened it
        off(); this.el.onclick = null;
        this.stopVoice();
        resolve();
      };
      const off = this.input.on('action', (phase) => { if (phase === 'down') done(); });
      this.el.onclick = done;
    });
  }

  async lines(ids = [], onLine) {
    for (const id of ids) { onLine?.(id); await this.line(id); }
    this.close();
  }

  close() { this.el.hidden = true; this.open = false; }

  /**
   * Choices: [{ label, disabled, why }]. Arrow keys / stick move, action picks; 1-9 and taps pick directly.
   * Resolves with the chosen index.
   */
  choose(choices, { prompt = null } = {}) {
    this.el.className = 'u-talkbox choices';
    this.el.innerHTML = `${prompt ? `<p class="en">${esc(prompt)}</p>` : ''}<ol>${choices.map((c, i) => `
      <li><button type="button" data-i="${i}" ${c.disabled ? 'aria-disabled="true"' : ''}>${esc(c.label)}${c.disabled && c.why ? `<small>${esc(c.why)}</small>` : ''}</button></li>`).join('')}</ol>`;
    this.el.hidden = false;
    this.open = true;
    const btns = [...this.el.querySelectorAll('button')];
    let sel = Math.max(0, choices.findIndex((c) => !c.disabled));
    const mark = () => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
    mark();
    return new Promise((resolve) => {
      const t0 = performance.now();
      const pick = (i) => {
        if (i == null || i < 0 || i >= choices.length || choices[i].disabled) return;
        offs.forEach((f) => f());
        this.close();
        resolve(i);
      };
      const step = (d) => {
        for (let k = 1; k <= choices.length; k++) {
          const j = (sel + d * k + choices.length * 2) % choices.length;
          if (!choices[j].disabled) { sel = j; break; }
        }
        mark();
      };
      const offs = [
        this.input.on('dir', (d) => { if (d === 'up') step(-1); if (d === 'down') step(1); }),
        this.input.on('action', (phase) => { if (phase === 'down' && performance.now() - t0 > 250) pick(sel); }),
        this.input.on('pick', (i) => pick(i)),
      ];
      btns.forEach((b, i) => b.addEventListener('click', () => pick(i)));
    });
  }
}
