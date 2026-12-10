// The round mini-map (top right): river, huts, the player's arrow and the objective. 0-100 map units.
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export class Minimap {
  constructor(parent, map) {
    this.map = map;
    this.el = document.createElement('div');
    this.el.className = 'u-minimap';
    const s = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    const clip = svg('clipPath', { id: 'u-mm-clip' });
    clip.append(svg('circle', { cx: 50, cy: 50, r: 47 }));
    s.append(clip);
    const g = svg('g', { 'clip-path': 'url(#u-mm-clip)' });
    g.append(svg('rect', { x: 0, y: 0, width: 100, height: 100, class: 'land' }));
    g.append(svg('polygon', { points: map.river.map((p) => p.join(',')).join(' '), class: 'river' }));
    for (const [x, y] of map.huts) g.append(svg('rect', { x: x - 2.2, y: y - 2.2, width: 4.4, height: 4.4, rx: 0.6, class: 'hut' }));
    this.target = svg('circle', { r: 3.6, class: 'target' });
    this.player = svg('path', { d: 'M0,-6 L4.4,5 L0,2.6 L-4.4,5 Z', class: 'me' });
    g.append(this.target, this.player);
    s.append(g);
    s.append(svg('circle', { cx: 50, cy: 50, r: 47, class: 'rim' }));
    const n = svg('text', { x: 50, y: 13, class: 'north' });
    n.textContent = 'N';
    s.append(n);
    this.el.append(s);
    parent.append(this.el);
    this.pos = [50, 50];
    this.heading = 0;
  }

  place(key) { return this.map.places[key] ?? null; }

  /** Player at map point p (or place key); heading in degrees, 0 = north. */
  setPlayer(p, heading = this.heading) {
    const at = typeof p === 'string' ? this.place(p) : p;
    if (!at) return;
    this.pos = at;
    this.heading = heading;
    this.player.setAttribute('transform', `translate(${at[0]},${at[1]}) rotate(${heading})`);
  }

  /** Draw the eye to the map for a few seconds. */
  blink(ms = 3500) {
    this.el.classList.remove('blink');
    void this.el.offsetWidth;
    this.el.classList.add('blink');
    clearTimeout(this.blinkT);
    this.blinkT = setTimeout(() => this.el.classList.remove('blink'), ms);
  }

  setTarget(p) {
    const at = typeof p === 'string' ? this.place(p) : p;
    this.target.style.display = at ? '' : 'none';
    if (at) { this.target.setAttribute('cx', at[0]); this.target.setAttribute('cy', at[1]); }
  }
}
