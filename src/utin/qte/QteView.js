// Draws a running QTE on screen (DOM) from its view(): the timing bar, the mash bar, the sequence of
// moves, the rhythm track with beats sliding in. Feedback flashes on hits and misses.
const ARROW = { up: '↑', down: '↓', left: '←', right: '→' };

export class QteView {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'u-qte';
    this.el.hidden = true;
    parent.append(this.el);
  }

  show(q, { lookahead = 2 } = {}) {
    this.q = q;
    this.lookahead = lookahead;
    this.el.hidden = false;
    this.el.className = `u-qte ${q.kind}`;
    const v = q.view();
    if (q.kind === 'timing') {
      this.el.innerHTML = `<div class="track"><i class="zone" style="left:${v.zone[0] * 100}%;width:${(v.zone[1] - v.zone[0]) * 100}%"></i><i class="marker"></i></div><div class="tries"></div>`;
    } else if (q.kind === 'mash') {
      // the fill shows in the HUD gauge (left); here only the time left
      this.el.innerHTML = '<div class="clock"><i></i></div>';
    } else if (q.kind === 'sequence') {
      this.el.innerHTML = `<div class="moves">${v.steps.map((s) => `<b class="mv">${ARROW[s]}</b>`).join('')}</div><div class="clock"><i></i></div>`;
    } else if (q.kind === 'rhythm') {
      this.el.innerHTML = `<div class="lane"><i class="hitline"></i>${v.beats.map(() => '<b class="beat"></b>').join('')}</div>`;
    } else this.el.innerHTML = '';
    this.update();
  }

  hide() { this.el.hidden = true; this.q = null; }

  update() {
    const q = this.q;
    if (!q) return;
    const v = q.view();
    const $ = (s) => this.el.querySelector(s);
    if (v.kind === 'timing') {
      $('.marker').style.left = `${v.pos * 100}%`;
      $('.marker').classList.toggle('in', v.pos >= v.zone[0] && v.pos <= v.zone[1]);
      $('.tries').textContent = v.attempts > 1 ? `${v.attempts} tries` : 'Last try';
    } else if (v.kind === 'mash') {
      $('.clock i').style.width = `${Math.min(1, v.left / (q.timeLimit || 1)) * 100}%`;
    } else if (v.kind === 'sequence') {
      this.el.querySelectorAll('.mv').forEach((m, i) => { m.classList.toggle('done', i < v.index); m.classList.toggle('next', i === v.index); });
      $('.clock i').style.width = `${Math.min(1, v.left / (q.timeLimit || 1)) * 100}%`;
    } else if (v.kind === 'rhythm') {
      // beats slide from the right to the hit line (at 22%) as their time approaches
      this.el.querySelectorAll('.beat').forEach((b, i) => {
        const dt = v.beats[i] - v.time;
        const x = 22 + (dt / this.lookahead) * 78;
        b.style.left = `${x}%`;
        b.style.opacity = dt > this.lookahead ? 0 : v.results[i] === 'miss' ? 0.25 : 1;
        b.className = `beat ${v.results[i] ?? ''} ${Math.abs(dt) <= v.window ? 'now' : ''}`;
      });
    }
  }

  /** A word that pops over the widget: Perfect / Hit / Miss. */
  flash(word, good = true) {
    if (!word) return;
    const f = document.createElement('b');
    f.className = `u-flash ${good ? 'good' : 'bad'}`;
    f.textContent = word;
    this.el.append(f);
    setTimeout(() => f.remove(), 700);
    this.el.classList.remove('shake');
    if (!good) { void this.el.offsetWidth; this.el.classList.add('shake'); }
  }
}
