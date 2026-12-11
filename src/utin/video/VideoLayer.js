// Full-screen video under the game canvas. One <video> per clip file, kept in a small pool so the next
// likely clips are already buffered. A new clip only fades in (0.3 s) once its first frame is decoded, and
// the old picture stays up until then, so there is never a black gap. Stills (posters) use the same fade.

const FADE_MS = 300;

export class VideoLayer {
  /** root: folder of the video pack (e.g. 'utin_video/') */
  constructor(parent, { root }) {
    this.root = root;
    this.el = document.createElement('div');
    this.el.className = 'u-video';
    parent.append(this.el);
    this.pool = new Map(); // src -> <video>
    this.current = null; // the element on top (video or img)
    this.muted = true;
    this.paused = false;
  }

  url(path) { return this.root + path; }

  /** The <video> for a clip file, created (and starting to buffer) on first ask. */
  video(src, poster) {
    let v = this.pool.get(src);
    if (!v) {
      v = document.createElement('video');
      v.className = 'u-clip';
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.muted = this.muted;
      v.volume = this.level ?? 1;
      v.preload = 'auto';
      v.disablePictureInPicture = true;
      // every clip has a poster (its first frame), so nothing is ever blank while it loads
      v.poster = this.url(poster ?? `posters/${src.split('/').pop().replace(/\.mp4$/, '')}.jpg`);
      v.src = this.url(src);
      v.dataset.src = src;
      this.el.append(v);
      this.pool.set(src, v);
      v.load();
    }
    return v;
  }

  /** Keep these files buffered; let go of others that are not on screen (memory on cheap phones). */
  preload(list) {
    for (const item of list) this.video(item.src ?? item, item.poster);
    const keep = new Set(list.map((i) => i.src ?? i));
    for (const [src, v] of this.pool) {
      if (keep.has(src) || v === this.current || v === this.fadingOut) continue;
      v.removeAttribute('src');
      v.load();
      v.remove();
      this.pool.delete(src);
    }
  }

  /** Lower the clips' own sound while someone speaks (1 = full). */
  duck(level = 1) {
    this.level = level;
    for (const v of this.pool.values()) v.volume = level;
  }

  setMuted(m) {
    this.muted = m;
    for (const v of this.pool.values()) v.muted = m;
  }

  /** Wait until a frame of `v` can be shown (or a short timeout: the poster covers the rest). */
  static firstFrame(v, timeout = 2500) {
    return new Promise((resolve) => {
      let done = false;
      const ok = () => { if (!done) { done = true; resolve(); } };
      if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(ok);
      v.addEventListener('playing', () => setTimeout(ok, 30), { once: true });
      if (v.readyState >= 2 && !v.paused) setTimeout(ok, 30);
      setTimeout(ok, timeout);
    });
  }

  async tryPlay(v) {
    try { await v.play(); }
    catch (e) {
      // sound not allowed yet: play muted rather than not at all
      if (!v.muted) { v.muted = true; try { await v.play(); } catch { /* the poster stays up */ } }
    }
  }

  /** Bring `next` to the top with a crossfade, then rest what was there. */
  swapTo(next) {
    const prev = this.current;
    if (prev === next) return Promise.resolve();
    this.current = next;
    next.classList.add('top');
    next.style.zIndex = '2';
    // force the starting opacity before transitioning
    next.style.transition = 'none';
    next.style.opacity = '0';
    void next.offsetWidth;
    next.style.transition = `opacity ${FADE_MS}ms ease`;
    next.style.opacity = '1';
    if (prev) {
      prev.style.zIndex = '1';
      this.fadingOut = prev;
    }
    return new Promise((r) => setTimeout(() => {
      if (prev && prev !== this.current) {
        prev.style.opacity = '0';
        prev.classList.remove('top');
        if (prev.tagName === 'VIDEO') prev.pause();
        else prev.remove();
      }
      if (this.fadingOut === prev) this.fadingOut = null;
      next.style.zIndex = '';
      r();
    }, FADE_MS));
  }

  /**
   * Play a resolved clip ({ src, poster, loop, from, to }). Resolves with a handle once it is on screen:
   * handle.ended resolves when it reaches `to` (or its end; never for loops), handle.video is the element.
   */
  async play(spec, { autoplay = true } = {}) {
    const v = this.video(spec.src, spec.poster);
    v.loop = !!spec.loop && spec.to == null;
    v.muted = this.muted;
    if (Math.abs(v.currentTime - (spec.from ?? 0)) > 0.05) v.currentTime = spec.from ?? 0;
    v.dataset.auto = autoplay ? '1' : ''; // meant to play: resumed after a pause even if it never started
    if (autoplay && !this.paused) await this.tryPlay(v);
    await VideoLayer.firstFrame(v, autoplay ? 2500 : 600);
    await this.swapTo(v);
    let stop = false;
    const ended = new Promise((resolve) => {
      const finish = () => { if (stop) return; stop = true; v.removeEventListener('ended', finish); resolve(); };
      v.addEventListener('ended', finish);
      if (spec.to != null) {
        const tick = () => {
          if (stop) return;
          if (v.currentTime >= spec.to - 0.04) { v.pause(); finish(); return; }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    });
    return { video: v, ended, cancel: () => { stop = true; } };
  }

  /** A still picture (a poster) faded in over whatever is showing. */
  async still(path) {
    if (this.current?.dataset.path === path) return this.current;
    const img = new Image();
    img.dataset.path = path;
    img.className = 'u-clip u-still';
    img.decoding = 'async';
    img.src = this.url(path);
    try { await img.decode(); } catch { /* show what we have */ }
    this.el.append(img);
    await this.swapTo(img);
    return img;
  }

  /**
   * Keep a held picture alive while people talk over it: a slow camera drift, and drifting embers (night,
   * with a firelight flicker) or dust motes (day). holdAt seeks a video to a sharper frame first.
   */
  async alive(kind = 'dust', { holdAt } = {}) {
    this.calm();
    const el = this.current;
    if (!el) return;
    if (holdAt != null && el.tagName === 'VIDEO' && Math.abs(el.currentTime - holdAt) > 0.05) {
      el.style.transition = 'opacity 0.15s'; el.style.opacity = '0.4';
      el.pause(); el.currentTime = holdAt;
      await new Promise((r) => { el.addEventListener('seeked', r, { once: true }); setTimeout(r, 600); });
      el.style.opacity = '';
      setTimeout(() => { el.style.transition = ''; }, 200);
    }
    el.classList.add('u-drift');
    const c = document.createElement('canvas');
    c.className = 'u-ambient' + (kind === 'embers' ? ' fire' : '');
    this.el.append(c);
    const g = c.getContext('2d');
    const night = kind === 'embers';
    const N = night ? 46 : 34;
    let W = 0, H = 0;
    const fit = () => { W = c.width = Math.round(c.clientWidth * 0.75); H = c.height = Math.round(c.clientHeight * 0.75); };
    fit();
    const spawn = (p = {}, fresh = false) => Object.assign(p, {
      x: Math.random() * W,
      y: fresh ? Math.random() * H : (night ? H * (0.75 + Math.random() * 0.3) : Math.random() * H),
      r: night ? 0.8 + Math.random() * 1.8 : 0.7 + Math.random() * 1.6,
      vx: (Math.random() - 0.5) * (night ? 14 : 6),
      vy: night ? -(18 + Math.random() * 34) : -(1 + Math.random() * 4),
      ph: Math.random() * 6.28,
      life: 0, max: night ? 3 + Math.random() * 4 : 8 + Math.random() * 8,
    });
    const ps = Array.from({ length: N }, () => spawn({}, true));
    let last = performance.now(), raf = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (c.clientWidth && Math.abs(c.clientWidth * 0.75 - W) > 2) fit();
      g.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.life += dt; p.ph += dt * 2;
        p.x += (p.vx + Math.sin(p.ph) * (night ? 10 : 4)) * dt; p.y += p.vy * dt;
        if (p.life > p.max || p.y < -10 || p.x < -10 || p.x > W + 10) spawn(p);
        const k = Math.min(1, p.life / 0.8, (p.max - p.life) / 1.2);
        g.globalAlpha = Math.max(0, k) * (night ? 0.55 + 0.45 * Math.sin(p.ph * 3) : 0.35);
        g.fillStyle = night ? (p.r > 1.8 ? '#ffd27a' : '#ff8a2a') : '#fff3d6';
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    this.ambientStop = () => { cancelAnimationFrame(raf); c.classList.add('out'); setTimeout(() => c.remove(), 400); el.classList.remove('u-drift'); };
  }

  calm() { this.ambientStop?.(); this.ambientStop = null; }

  /** Pause/resume whatever is on screen (e.g. while the phone is upright). */
  setPaused(p) {
    this.paused = p;
    const v = this.current;
    if (v?.tagName !== 'VIDEO') return;
    if (p) { this.wasPlaying = !v.paused || (v.dataset.auto === '1' && !v.ended); v.pause(); }
    else if (this.wasPlaying && !v.ended) this.tryPlay(v);
  }

  /**
   * A painted person stood into the clip (clips drawn without him). at/h are in the clip's own pixels
   * (size), so he stays on the same spot of the picture however the screen crops it (object-fit: cover).
   * light(k) dims him with the clip, k 0..1 through it. walk() takes him somewhere (e.g. indoors) with
   * the drawn side-walk strip, then he fades out at the door.
   */
  figure({ src, at, h, size = [1280, 720], light = [[1, 1], [0.45, 0.8]], warm, strip, frames = 8, stride = 0.8 }) {
    const box = document.createElement('div');
    box.className = 'u-figure';
    box.innerHTML = '<i></i><b></b>';
    const spr = box.querySelector('b');
    const pos = { x: at[0], y: at[1], h, walking: false, frame: 0, flip: false };
    this.el.append(box);
    const place = () => {
      const W = this.el.clientWidth, H = this.el.clientHeight;
      const c = Math.max(W / size[0], H / size[1]);
      const ox = (W - size[0] * c) / 2, oy = (H - size[1] * c) / 2;
      const hp = pos.h * c;
      box.style.height = `${hp}px`;
      box.style.width = `${hp * (pos.walking ? 430 / 707 : 218 / 707)}px`;
      box.style.left = `${ox + pos.x * c}px`;
      box.style.top = `${oy + pos.y * c - hp}px`;
      spr.style.backgroundImage = `url("${pos.walking ? strip : src}")`;
      spr.style.backgroundSize = pos.walking ? `${frames * 100}% ${(722 / 707) * 100}%` : '100% 100%';
      spr.style.backgroundPosition = pos.walking ? `${(pos.frame / (frames - 1)) * 100}% 100%` : '0 100%';
      spr.style.transform = pos.flip ? 'scaleX(-1)' : '';
    };
    place();
    addEventListener('resize', place);
    const set = (k) => {
      const t = Math.max(0, Math.min(1, k));
      const b = light[0][0] + (light[1][0] - light[0][0]) * t;
      const sat = light[0][1] + (light[1][1] - light[0][1]) * t;
      const glow = warm ? ` drop-shadow(${warm} 0 0 ${(t * 3).toFixed(1)}px)` : '';
      spr.style.filter = `brightness(${b.toFixed(3)}) saturate(${sat.toFixed(3)})${glow}`;
    };
    set(0);
    /** Walk along points [[x,y],...] (clip pixels); his height goes to hTo at the end. Resolves once he is gone. */
    const walk = (points, { hTo = pos.h, speed = 1.1, fade = true } = {}) => new Promise((resolve) => {
      if (!strip) { resolve(); return; }
      const h0 = pos.h, path = [[pos.x, pos.y], ...points];
      const segs = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
      const total = segs.reduce((a, b) => a + b, 0) || 1;
      let d = 0, last = performance.now();
      pos.walking = true;
      const tick = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        const step = speed * pos.h * dt; // he covers about his own height a second
        d = Math.min(total, d + step);
        let r = d, i = 0;
        while (i < segs.length - 1 && r > segs[i]) { r -= segs[i]; i++; }
        const k = segs[i] ? r / segs[i] : 1;
        const [x0, y0] = path[i], [x1, y1] = path[i + 1];
        pos.x = x0 + (x1 - x0) * k; pos.y = y0 + (y1 - y0) * k;
        pos.flip = x1 < x0;
        pos.h = h0 + (hTo - h0) * (d / total);
        pos.frame = Math.floor((d / (stride * pos.h)) * frames) % frames;
        place();
        if (d < total) { requestAnimationFrame(tick); return; }
        if (!fade) { pos.walking = false; place(); resolve(); return; }
        box.style.transition = 'opacity .5s'; box.style.opacity = '0';
        setTimeout(resolve, 520);
      };
      requestAnimationFrame(tick);
    });
    return { light: set, walk, remove: () => { removeEventListener('resize', place); box.remove(); } };
  }

  get video0() { return this.current?.tagName === 'VIDEO' ? this.current : null; }
}
