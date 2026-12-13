// Nsibidi drawn into the picture: chalk signs placed on the frame (x, y, h in percent of the 16:9 frame,
// which is cover-fitted to the screen like the video). Tap one to learn it.
import { esc } from './Hud.js';

export class Marks {
  constructor(parent, { url, sym }) {
    this.url = url;
    this.sym = sym;
    this.el = document.createElement('div');
    this.el.className = 'u-marks';
    parent.prepend(this.el);
    addEventListener('resize', () => this.layout());
  }

  set(list, onTap) {
    this.el.innerHTML = '';
    this.items = [];
    for (const m of list) {
      const sy = this.sym(m.sign);
      if (!sy) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'u-mark';
      b.innerHTML = `<img src="${esc(this.url(sy))}" alt="${esc(sy.name)}"><i>?</i>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); b.classList.add('known'); onTap(m); });
      this.el.append(b);
      this.items.push({ b, m });
    }
    this.layout();
  }

  layout() {
    const W = innerWidth, H = innerHeight;
    const s = Math.max(W / 16, H / 9);
    const fw = 16 * s, fh = 9 * s, ox = (W - fw) / 2, oy = (H - fh) / 2;
    for (const { b, m } of this.items ?? []) {
      const h = (m.h / 100) * fh;
      Object.assign(b.style, { left: `${ox + (m.x / 100) * fw}px`, top: `${oy + (m.y / 100) * fh}px`, height: `${h}px`, width: `${h}px` });
    }
  }
}
