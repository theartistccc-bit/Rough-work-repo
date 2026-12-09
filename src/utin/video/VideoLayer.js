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

  /** Pause/resume whatever is on screen (e.g. while the phone is upright). */
  setPaused(p) {
    this.paused = p;
    const v = this.current;
    if (v?.tagName !== 'VIDEO') return;
    if (p) { this.wasPlaying = !v.paused; v.pause(); }
    else if (this.wasPlaying) this.tryPlay(v);
  }

  /**
   * A painted person stood into the clip (clips drawn without him). at/h are in the clip's own pixels
   * (size), so he stays on the same spot of the picture however the screen crops it (object-fit: cover).
   * light(k) dims him with the clip, k 0..1 through it.
   */
  figure({ src, at, h, size = [1280, 720], light = [[1, 1], [0.45, 0.8]], warm }) {
    const box = document.createElement('div');
    box.className = 'u-figure';
    box.innerHTML = '<i></i><img alt="">';
    const img = box.querySelector('img');
    img.src = src;
    this.el.append(box);
    const place = () => {
      const W = this.el.clientWidth, H = this.el.clientHeight;
      const c = Math.max(W / size[0], H / size[1]);
      const ox = (W - size[0] * c) / 2, oy = (H - size[1] * c) / 2;
      const hp = h * c;
      box.style.height = `${hp}px`;
      box.style.left = `${ox + at[0] * c}px`;
      box.style.top = `${oy + at[1] * c - hp}px`;
    };
    place();
    addEventListener('resize', place);
    const set = (k) => {
      const t = Math.max(0, Math.min(1, k));
      const b = light[0][0] + (light[1][0] - light[0][0]) * t;
      const sat = light[0][1] + (light[1][1] - light[0][1]) * t;
      const glow = warm ? ` drop-shadow(${warm} 0 0 ${(t * 3).toFixed(1)}px)` : '';
      img.style.filter = `brightness(${b.toFixed(3)}) saturate(${sat.toFixed(3)})${glow}`;
    };
    set(0);
    return { light: set, remove: () => { removeEventListener('resize', place); box.remove(); } };
  }

  get video0() { return this.current?.tagName === 'VIDEO' ? this.current : null; }
}
