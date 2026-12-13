// Runs the video scene graph (data/scenes.json): plays each node's clip or still, runs its action or
// QTE, applies effects, and moves on. Clips for the next likely nodes are preloaded as each node starts.
import { resolveClip, likelyClips, clipsOf } from '../systems/scenegraph/scenegraph.js';
import { createQte } from '../systems/qte/qte.js';
import { newSliceState, applyEffects, tryBarter, tryGift, choiceAvailable, heartsFor } from '../systems/slice/state.js';
import { esc } from './hud/Hud.js';
import { usableSymbols, symbolById, readOptions, recordRead } from '../systems/symbols/symbols.js';
import { SignRead } from './hud/SignRead.js';
import { Marks } from './hud/Marks.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lerp = (a, b, t) => a + (b - a) * t;
const FEEDBACK = { perfect: ['Perfect!', true], hit: ['Good', true], miss: ['Miss', false], stray: [null, true] };

export class Slice {
  constructor({ D, clips, video, hud, talk, qteView, input, screen, canvasEl, loadExplore }) {
    Object.assign(this, { D, clips, video, hud, talk, qteView, input, screen, canvasEl, loadExplore });
    this.V = D.video;
    this.paused = false;
    this.journal = [];
    this.ticks = new Set();
    let last = performance.now();
    const frame = (now) => {
      const dt = this.paused ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      for (const f of [...this.ticks]) f(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    input.on('bag', () => this.panel('bag'));
    input.on('journal', () => this.panel('journal'));
    input.on('back', () => this.closePanel());
    this.readView = new SignRead(hud.el, { input, pause: (p) => this.setPaused(p) });
    this.marks = new Marks(hud.el, { url: (sy) => this.signUrl(sy), sym: (id) => this.sym(id) });
  }

  /** Run fn(dt) every frame until it returns true. */
  every(fn) {
    return new Promise((resolve) => {
      const f = (dt) => { if (fn(dt)) { this.ticks.delete(f); resolve(); } };
      this.ticks.add(f);
    });
  }

  setPaused(p) {
    this.paused = p;
    this.video.setPaused(p);
  }

  resolve(clipId) { return resolveClip(clipId, this.clips, this.V.fallbacks); }

  posterOf(node) {
    if (node?.still) return `posters/${this.resolve(node.still).base}.jpg`;
    const c = clipsOf(node)[0];
    return c ? this.resolve(c).poster : null;
  }

  preloadFrom(id) {
    const node = this.V.nodes[id];
    const own = clipsOf(node).map((c) => this.resolve(c)).map((r) => ({ src: r.src, poster: r.poster }));
    // one step ahead is enough to switch without a gap, and keeps the first load small
    const ahead = likelyClips(this.V, this.clips, id, { depth: 1, max: 2 });
    this.video.preload([...own, ...ahead.map((src) => ({ src }))]);
  }

  // ---------- the run ----------
  async run(startId = this.V.start) {
    this.state = newSliceState(this.V, this.D);
    this.journal = [];
    this.readSigns = {};
    this.hud.setHunger(this.state.hunger);
    let id = startId;
    while (id) {
      const node = this.V.nodes[id];
      this.nodeId = id;
      this.preloadFrom(id);
      this.applyHud(node);
      // the walking scene (Phaser + painting) loads during the clip just before it (a cutscene, no input),
      // so parsing it never stutters a rhythm
      const ahead = this.V.nodes[node.next];
      if (!this.explorer && ahead?.type === 'explore') this.explorer = this.loadExplore(ahead);
      const next = await this[node.type](node, id);
      this.hud.setPrompt(null);
      this.hud.setGauge(null);
      this.hud.setRing(null);
      id = next;
    }
  }

  applyHud(node) {
    const V = this.V;
    this.video.calm();
    if (node.type === 'title' || node.type === 'end') { this.hud.show(false); return; }
    this.hud.show(true);
    if (node.time) { this.hud.setTime(V.day, V.times[node.time]); this.timeOfDay = node.time; }
    if (node.quest) {
      this.hud.setQuest(this.questWithSign(node.quest));
      this.logQuest(node.quest);
    }
    if (node.at) this.hud.minimap.setPlayer(node.at);
    this.hud.minimap.setTarget(null);
    this.hud.setPrompt(node.prompt ?? null);
    this.hud.setAction(node.action?.button ?? node.button ?? null, { enabled: !!node.action });
    this.showHearts(node.hearts);
    if (node.banner) this.hud.showBanner(node.banner);
    this.marks.set(node.marks ?? [], (m) => this.signInfo(m));
  }

  // ---------- Nsibidi ----------
  sym(id) { return symbolById(this.D.symbols, id); }
  signUrl(sym) { return this.video.url((this.D.symbols.image_root ?? '') + sym.image); }
  questWithSign(q) { const sy = q?.sign && this.sym(q.sign); return sy ? { ...q, signUrl: this.signUrl(sy), signName: sy.name } : q; }

  /** A tapped mark in the picture: what the sign is, what it means and where it was recorded. */
  signInfo(m) {
    const sy = this.sym(m.sign);
    if (!sy) return;
    this.seen(sy.id);
    this.readView.info(sy, this.signUrl(sy), m.where, this.readSigns[sy.id]);
  }

  seen(id) { if (!(id in this.readSigns)) this.readSigns = { ...this.readSigns, [id]: false }; }

  /** A sign in the world that must be read before the story goes on. */
  async read(node) {
    const sy = this.sym(node.sign);
    const poster = this.posterOf(node);
    if (poster) await this.video.still(poster);
    if (!sy) return node.next;
    this.hud.setAction(null);
    const opts = readOptions(this.D.symbols, sy.id);
    const correct = await this.readView.ask({ sym: sy, url: this.signUrl(sy), context: node.context, ask: node.ask, after: node.then, options: opts, wasRead: this.readSigns[sy.id] });
    this.readSigns = recordRead(this.readSigns, sy.id, correct);
    if (node.quest) { this.hud.setQuest(this.questWithSign(node.quest)); this.logQuest(node.quest); }
    return node.next;
  }

  signsHtml(withText) {
    const known = usableSymbols(this.D.symbols).filter((s) => s.id in (this.readSigns ?? {}));
    return known.map((s) => withText
      ? `<li class="sg"><img src="${esc(this.signUrl(s))}" alt=""><span><b>${esc(s.name)}</b> \u201c${esc(s.meaning)}\u201d<em>${this.readSigns[s.id] ? 'You read it' : 'Seen'} \u00b7 ${esc(s.source)}${s.custodian === 'pending' ? ' \u00b7 awaiting custodian check' : ''}</em></span></li>`
      : `<img src="${esc(this.signUrl(s))}" alt="${esc(s.name)}" title="${esc(s.name)}: ${esc(s.meaning)}">`).join('');
  }

  logQuest(q) {
    const key = `${q.title}|${q.text}`;
    if (!this.journal.some((j) => j.key === key)) this.journal.push({ key, ...q });
  }

  showHearts(npc) {
    if (!npc) { this.hud.setHearts(null); return; }
    const h = heartsFor(this.state.relationships[npc] ?? 0, this.V.hearts);
    this.hud.setHearts(this.D.npcs[npc].name, h, this.V.hearts.max);
  }

  effects(eff) {
    if (!eff) return;
    const before = { ...this.state.relationships };
    const r = applyEffects(this.state, eff, this.D);
    this.state = r.state;
    for (const t of r.toasts) this.hud.toast(t.text, t.icon);
    this.hud.setHunger(this.state.hunger);
    for (const [npc, p] of Object.entries(this.state.relationships)) if (p !== before[npc]) this.hud.bumpHearts(p - (before[npc] ?? 0));
  }

  // ---------- node types ----------
  async title(node) {
    const T = this.V.title;
    const s = this.screen;
    s.hidden = false;
    s.className = 'u-screen title';
    s.innerHTML = `<img class="art" src="${esc(this.video.url(T.image))}" alt="Utịn: live the stories of the old Calabar coast">
      <button class="u-begin" type="button">${esc(T.begin)}</button>
      <p class="hint">${esc(T.hint)}</p>`;
    const first = this.resolve(clipsOf(this.V.nodes[node.next])[0]);
    await new Promise((resolve) => {
      const go = () => {
        off();
        // unlock sound on this tap: play the first clip's element unmuted for an instant (iOS needs the gesture)
        this.video.setMuted(false);
        this.talk.unlockVoice();
        const v = this.video.video(first.src, first.poster);
        v.play().then(() => { v.pause(); v.currentTime = 0; }).catch(() => {});
        if (matchMedia('(pointer: coarse)').matches) {
          document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
        }
        resolve();
      };
      const off = this.input.on('action', (p) => { if (p === 'down') go(); });
      s.querySelector('.u-begin').addEventListener('click', go, { once: true });
      s.querySelector('.art').addEventListener('click', go, { once: true });
    });
    // the first frame of the intro comes up under the title, then the title fades away
    await this.video.still(first.poster);
    s.classList.add('out');
    await wait(450);
    s.hidden = true;
    s.classList.remove('out');
    return node.next;
  }

  async clip(node) {
    const spec = this.resolve(node.clip);
    const act = node.action;
    if (node.say?.length) {
      await this.video.still(spec.poster);
      await this.talk.lines(node.say);
    }
    let q = null, gauge = null;
    if (act?.kind === 'rhythm') {
      q = createQte(act);
      if (node.gauge) { gauge = { ...node.gauge, value: node.gauge.start ?? 0 }; this.hud.setGauge(gauge); }
      this.qteView.show(q, { lookahead: 2 });
      this.hud.setAction(act.button, { pulse: true });
      if (node.leadIn) {
        // beats slide in over the first frame before the clip starts
        await this.video.still(spec.poster);
        let t = -node.leadIn;
        await this.every((dt) => { t += dt; q.update(0, t); this.qteView.update(); return t >= 0; });
      }
    }
    const handle = await this.video.play(spec, { autoplay: act?.kind !== 'hold' });
    const v = handle.video;
    // a clip painted without him can have him stood into it
    const fig = node.figure ? this.video.figure({ src: 'sprites/chr_player.webp', strip: 'sprites/chr_player_walk_side.webp', ...node.figure }) : null;
    if (fig && node.figure.walk) {
      // he walks off (e.g. home to rest) before the clip's action starts
      await fig.walk(node.figure.walk.path, node.figure.walk);
      fig.remove();
    }
    let ended = false;
    handle.ended.then(() => { ended = true; });

    // input during the clip
    const offs = [];
    let mash = null, mashDone = false, result = null;
    if (q) {
      offs.push(this.input.on('action', (phase) => {
        if (phase !== 'down') return;
        const r = q.press('action');
        const [word, good] = FEEDBACK[r] ?? [];
        this.qteView.flash(word, good);
        if (gauge && (r === 'hit' || r === 'perfect')) gauge.value = Math.min(1, gauge.value + gauge.hit * (r === 'perfect' ? 1.3 : 1));
      }));
    }
    if (act?.kind === 'mash') {
      offs.push(this.input.on('action', (phase) => {
        if (phase === 'down' && mash && !mashDone) { mash.press('action'); this.qteView.update(); }
      }));
    }
    if (act?.kind === 'hold') {
      this.hud.setAction(act.button, { pulse: true });
      const sync = () => {
        if (this.paused) return;
        if (this.input.actionHeld && v.paused && !ended) this.video.tryPlay(v);
        if (!this.input.actionHeld && !v.paused) v.pause();
        this.hud.actBtn.classList.toggle('holding', this.input.actionHeld);
      };
      offs.push(this.input.on('action', sync));
    }

    const path = node.path;
    let stuck = 0;
    await this.every((dt) => {
      const ct = v.currentTime;
      // a clip that should be playing but sits still (blocked start, slow network): nudge it every second
      if (act?.kind !== 'hold' && !this.paused && v.paused && !ended && !v.ended) {
        stuck += dt;
        if (stuck > 1) { stuck = 0; this.video.tryPlay(v); }
      } else stuck = 0;
      const dur = spec.to ?? v.duration ?? spec.dur ?? 1;
      if (path) {
        const k = Math.min(1, ct / dur) * (path.length - 1);
        const i = Math.min(path.length - 2, Math.floor(k));
        this.hud.minimap.setPlayer([lerp(path[i][0], path[i + 1][0], k - i), lerp(path[i][1], path[i + 1][1], k - i)], 200);
      }
      if (q) { q.update(dt, ct); this.qteView.update(); }
      if (gauge) { gauge.value = Math.max(0.1, gauge.value - gauge.drain * dt); this.hud.setGauge(gauge); }
      if (act?.kind === 'hold') this.hud.setRing(ct / dur);
      fig?.light(ct / dur);
      if (act?.kind === 'mash') {
        if (!mash && ct >= act.at) {
          mash = createQte({ ...act, kind: 'mash', timeLimit: act.until - act.at });
          this.qteView.show(mash);
          this.hud.setAction(act.button, { pulse: true });
          this.hud.setGauge({ label: act.label, value: 0, color: act.color });
        }
        if (mash && !mashDone) {
          mash.update(dt);
          this.qteView.update();
          this.hud.setGauge({ label: act.label, value: mash.fill, color: act.color });
          if (mash.status !== 'running') {
            mashDone = true;
            result = mash.status;
            this.qteView.flash(result === 'success' ? 'Full net!' : 'Some got away', result === 'success');
            this.hud.setAction(null);
            setTimeout(() => { this.qteView.hide(); this.hud.setGauge(null); }, 600);
          }
        }
      }
      return ended;
    });
    offs.forEach((f) => f());
    fig?.remove();
    this.hud.actBtn.classList.remove('holding');
    if (q) { q.close(); result = q.status; this.qteView.hide(); }
    if (act?.kind === 'mash' && !result) result = 'fail';
    if (act?.kind === 'hold') result = 'success';
    this.hud.setAction(null);

    if (spec.card) await this.hud.showCard(spec.card, { ms: 3000, sub: spec.placeholder ? 'Placeholder: the real clip is not made yet' : null });
    this.effects(node.effects);
    if (result) {
      this.effects(node.actionEffects?.[result]);
      const t = node.actionToasts?.[result];
      if (t) this.hud.toast(t);
    }
    if (node.after?.length) {
      await this.video.alive(this.ambientOf(node), { holdAt: node.holdAt });
      await this.talk.lines(node.after);
      this.video.calm();
    }
    return node.next;
  }

  /** Embers after dark, dust motes by day (a node can say which with "ambient"). */
  ambientOf(node) {
    return node.ambient ?? (['dusk', 'night'].includes(node.time ?? this.timeOfDay) ? 'embers' : 'dust');
  }

  async qte(node) {
    // what is on screen while it runs: a looping clip, or a still
    if (node.loop) await this.video.play(this.resolve(node.loop));
    else if (node.still) await this.video.still(this.posterOf(node));
    if (node.say?.length) await this.talk.lines(node.say);
    const q = createQte(node.qte);
    this.q = q;
    this.hud.setPrompt(node.prompt ?? null);
    // a sequence is played on the stick / arrow keys, so the button only names the move
    const dirs = q.kind === 'sequence';
    this.hud.setAction(node.button ?? 'Act', { enabled: !dirs, pulse: !dirs });
    this.qteView.show(q);
    const offs = [
      this.input.on('action', (phase) => {
        if (phase !== 'down') return;
        const r = q.press('action');
        if (q.kind === 'timing') this.qteView.flash(r === 'hit' ? 'Got it!' : r === 'miss' ? 'Too soon' : null, r === 'hit');
      }),
      this.input.on('dir', (d) => {
        this.hud.flashDir(d);
        const r = q.press(d);
        if (r === 'miss') this.qteView.flash('Wrong move', false);
      }),
    ];
    await this.every((dt) => { q.update(dt); this.qteView.update(); return q.status !== 'running'; });
    offs.forEach((f) => f());
    this.qteView.flash(q.status === 'success' ? 'Yes!' : 'Missed', q.status === 'success');
    this.hud.setAction(null);
    await wait(650);
    this.qteView.hide();
    return q.status === 'success' ? node.success : node.fail;
  }

  async choice(node) {
    if (!node.hold) {
      const poster = this.posterOf(node);
      if (poster) await this.video.still(poster);
    }
    if (node.talkTo) this.hud.setTalk(`Talk · ${this.D.npcs[node.talkTo].name}`);
    if (node.say?.length) {
      await this.video.alive(this.ambientOf(node));
      await this.talk.lines(node.say);
    }
    const list = node.choices.map((c) => {
      const ok = choiceAvailable(this.state, c);
      const missing = c.gift?.item ?? Object.keys(c.offer ?? c.barter?.offer ?? {})[0];
      return { label: c.label, disabled: !ok, why: ok ? null : `You have no ${(this.D.items[missing]?.name ?? 'such thing').toLowerCase()}` };
    });
    this.hud.setAction('Choose', { pulse: false });
    const i = await this.talk.choose(list);
    this.hud.setTalk(null);
    this.hud.setAction(null);
    const c = node.choices[i];
    if (c.barter) {
      const r = tryBarter(this.state, c.barter, this.D, this.V.season);
      if (!r.ok) {
        const key = r.reason.replace('refuse_', 'refuse.');
        if (this.D.dialogue.lines[`${c.barter.trader}.${key}`]) await this.talk.lines([`${c.barter.trader}.${key}`]);
        return c.refused ?? c.next;
      }
      this.state = r.state;
      r.toasts.forEach((t, k) => setTimeout(() => this.hud.toast(t.text, t.icon), k * 350));
      return c.next;
    }
    const before = this.state.relationships[node.hearts] ?? 0;
    let reply = c.reply;
    if (c.gift) {
      const r = tryGift(this.state, c.gift, this.D);
      this.state = r.state;
      r.toasts.forEach((t) => this.hud.toast(t.text, t.icon));
      reply = c.replies?.[r.reason] ?? reply;
    }
    this.effects(c.effects);
    if (node.hearts) {
      const after = this.state.relationships[node.hearts] ?? 0;
      this.showHearts(node.hearts);
      if (after !== before) this.hud.bumpHearts(after - before);
    }
    if (reply) await this.talk.lines([reply]);
    return c.next;
  }

  async explore(node) {
    this.hud.setAction('Explore', { enabled: false });
    for (const id of Object.values(node.tags ?? {})) if (this.sym(id)) this.seen(id);
    const xp = await (this.explorer ??= this.loadExplore(node));
    this.xp = xp; // for ?debug drivers
    await xp.ready;
    xp.setVisible(true);
    await xp.enter(node, { onQuest: (q) => { this.hud.setQuest(this.questWithSign(q)); this.logQuest(q); } });
    // put the next picture under the canvas, then fade the canvas away
    const next = this.V.nodes[node.next];
    const poster = this.posterOf(next);
    if (poster) await this.video.still(poster);
    this.hud.setAction(null);
    xp.setVisible(false);
    await wait(350);
    return node.next;
  }

  async end(node) {
    this.hud.show(false);
    const s = this.screen;
    const inv = Object.entries(this.state.inventory).map(([id, n]) => `<li>${esc(this.D.items[id]?.name ?? id)} × ${n}</li>`).join('');
    const h = node.hearts ? heartsFor(this.state.relationships[node.hearts] ?? 0, this.V.hearts) : null;
    s.hidden = false;
    s.className = 'u-screen end';
    s.innerHTML = `<div class="u-endcard"><h1>${esc(node.title)}</h1>${node.titleEn ? `<p class="en">${esc(node.titleEn)}</p>` : ''}<p>${esc(node.text)}</p>${node.textEn ? `<p class="en">${esc(node.textEn)}</p>` : ''}
      <div class="cols"><div><h3>${esc(node.bag || 'Your bag')}${node.bagEn ? ` <small>${esc(node.bagEn)}</small>` : ''}</h3><ul>${inv}</ul></div>
      ${Object.keys(this.readSigns ?? {}).length ? `<div><h3>Nsibidi read</h3><p class="sgs">${this.signsHtml(false)}</p></div>` : ''}
      ${h != null ? `<div><h3>${esc(this.D.npcs[node.hearts].name)}</h3><p class="hs">${'♥'.repeat(Math.floor(h))}${h % 1 ? '♡' : ''}</p></div>` : ''}</div>
      <button class="u-begin" type="button">${esc(node.again)}${node.againEn ? ` <small>${esc(node.againEn)}</small>` : ''}</button></div>`;
    await new Promise((r) => s.querySelector('.u-begin').addEventListener('click', r, { once: true }));
    s.hidden = true;
    return null; // the caller starts a fresh run
  }

  // ---------- bag and journal ----------
  panel(kind) {
    if (this.hud.el.hidden) return;
    if (this.panelEl) { const same = this.panelEl.dataset.kind === kind; this.closePanel(); if (same) return; }
    const p = document.createElement('div');
    p.className = 'u-panelmodal';
    p.dataset.kind = kind;
    if (kind === 'bag') {
      const rows = Object.entries(this.state?.inventory ?? {}).map(([id, n]) => {
        const icon = this.hud.iconFor(id);
        return `<li>${icon ? `<img src="${esc(icon)}" alt="">` : '<i></i>'}<span>${esc(this.D.items[id]?.name ?? id)}</span><b>× ${n}</b></li>`;
      }).join('') || '<li>Empty</li>';
      p.innerHTML = `<h3>Bag</h3><ul>${rows}</ul><small>B or Esc to close</small>`;
    } else {
      const rows = this.journal.map((j, k) => `<li class="${k < this.journal.length - 1 ? 'old' : ''}"><b>${esc(j.title)}</b><span>${esc(j.text)}</span></li>`).join('');
      const total = usableSymbols(this.D.symbols).length;
      const signs = this.signsHtml(true);
      const readN = Object.values(this.readSigns ?? {}).filter(Boolean).length;
      p.innerHTML = `<h3>Journal</h3><ul>${rows}</ul><h4>Nsibidi <small>${readN} read · ${total} in the village</small></h4><ul class="signs">${signs || '<li class="sg none">Signs you read on the way appear here.</li>'}</ul><small>J or Esc to close</small>`;
    }
    p.addEventListener('click', () => this.closePanel());
    this.hud.el.append(p);
    this.panelEl = p;
    this.setPaused(true);
  }

  closePanel() {
    if (!this.panelEl) return;
    this.panelEl.remove();
    this.panelEl = null;
    if (!this.gateUp) this.setPaused(false);
  }
}
