// Small DOM mini-games. Rules live in src/systems; these only draw and read input.
import { stepMarker, resolveCast } from '../systems/fishing/fishing.js';
import { fireStep, newFire, fireQuality } from '../systems/cooking/cooking.js';
import { wrestleStep } from '../systems/gathering/gathering.js';
import { esc } from './ui.js';

function loop(fn) {
  let last = performance.now(), on = true;
  const tick = (now) => {
    if (!on) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (fn(dt) === false) { on = false; return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { on = false; };
}

/** Timing bar: press while the marker is in the green. Resolves { hit, quality }. */
export function timingBar(ui, { title, text, params, button = 'Pull' }) {
  return new Promise((resolve) => {
    const card = ui.panel({
      title, closable: false,
      html: `<p>${esc(text)}</p><div class="bar"><i class="zone" style="left:${params.zoneStart}%;width:${params.zoneWidth}%"></i><b class="mk"></b></div>`,
      buttons: [{ label: button, onClick: () => press() }],
    });
    const mk = card.querySelector('.mk');
    let s = { pos: 0, dir: 1 }, finished = false;
    const stop = loop((dt) => {
      s = stepMarker(s.pos, s.dir, params.speed, dt);
      mk.style.left = `${s.pos}%`;
      return !finished;
    });
    function press() {
      if (finished) return;
      finished = true; stop(); ui.actHandler = null;
      const r = resolveCast(params, s.pos);
      card.querySelector('.bar').classList.add(r.hit ? 'good' : 'bad');
      setTimeout(() => resolve(r), 350);
    }
    ui.actHandler = (phase) => { if (phase === 'down') press(); };
  });
}

/** Tap to work. onTap() -> { ok, progress, done, message }. Resolves when done, too weak, or left. */
export function labour(ui, { title, text, progress, onTap, button = 'Work' }) {
  return new Promise((resolve) => {
    const card = ui.panel({
      title, closable: false,
      html: `<p>${esc(text)}</p><div class="bar"><div class="fill" style="width:${progress * 100}%"></div></div><p class="note" aria-live="polite"></p>`,
      buttons: [{ label: button, onClick: () => tap() }, { label: 'Stop for now', kind: 'alt', onClick: () => end('left') }],
    });
    const fill = card.querySelector('.fill'), note = card.querySelector('.note');
    let over = false;
    function tap() {
      if (over) return;
      const r = onTap();
      fill.style.width = `${r.progress * 100}%`;
      card.querySelector('.bar').classList.remove('pulse'); void card.offsetWidth; card.querySelector('.bar').classList.add('pulse');
      if (r.message) note.textContent = r.message;
      if (!r.ok) end('weak');
      else if (r.done) end('done');
    }
    function end(why) {
      if (over) return;
      over = true; ui.actHandler = null;
      setTimeout(() => resolve(why), why === 'left' ? 0 : 450);
    }
    ui.actHandler = (phase) => { if (phase === 'down') tap(); };
  });
}

/** Hold to fan the fire; keep the heat in the zone. Resolves { success, quality }. */
export function fireTending(ui, { title, text, cfg }) {
  return new Promise((resolve) => {
    const card = ui.panel({
      title, closable: false,
      html: `<p>${esc(text)}</p>
        <div class="bar heat"><i class="zone" style="left:${cfg.zoneLow}%;width:${cfg.zoneHigh - cfg.zoneLow}%"></i><div class="fill"></div></div>
        <div class="bar thin"><div class="fill cooked"></div></div><p class="note">Hold the button to fan. Let go to let it settle.</p>`,
      buttons: [{ label: 'Hold to fan the fire', kind: 'hold' }],
    });
    const btn = card.querySelector('button.hold');
    const heatEl = card.querySelector('.heat .fill'), cookedEl = card.querySelector('.cooked');
    let holding = false, s = newFire();
    const set = (v) => (e) => { e.preventDefault(); holding = v; };
    btn.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, set(false));
    ui.actHandler = (phase) => { holding = phase === 'down'; };
    loop((dt) => {
      s = fireStep(s, holding, dt, cfg);
      heatEl.style.width = `${s.heat}%`;
      heatEl.style.background = s.inZone ? '#4f8f3a' : s.heat > cfg.zoneHigh ? '#d9531e' : '#c9a76a';
      cookedEl.style.width = `${Math.min(100, (s.good / cfg.needSeconds) * 100)}%`;
      if (s.done) {
        ui.actHandler = null;
        setTimeout(() => resolve({ success: s.success, quality: fireQuality(s, cfg) }), 300);
        return false;
      }
      return true;
    });
  });
}

/** Wrestling: press fast to push your opponent out of the ring. Resolves true if you win. */
export function wrestling(ui, { title, text, cfg, opponentSkill }) {
  return new Promise((resolve) => {
    const card = ui.panel({
      title, closable: false,
      html: `<p>${esc(text)}</p><div class="bar"><div class="fill" style="width:50%"></div></div>`,
      buttons: [{ label: 'Push!', onClick: () => presses++ }],
    });
    const fill = card.querySelector('.fill');
    let presses = 0, s = { me: 50 };
    ui.actHandler = (phase) => { if (phase === 'down') presses++; };
    loop((dt) => {
      s = wrestleStep(s, presses, dt, cfg, opponentSkill);
      presses = 0;
      fill.style.width = `${s.me}%`;
      if (s.done) { ui.actHandler = null; setTimeout(() => resolve(s.won), 300); return false; }
      return true;
    });
  });
}

/** Clapping game: a few quick timing beats in a row. Resolves { hits, good }. */
export async function clapping(ui, { cfg, rng }) {
  let hits = 0;
  for (let i = 0; i < cfg.beats; i++) {
    const zoneStart = 10 + rng() * (80 - cfg.zone);
    const r = await timingBar(ui, {
      title: `Clapping game: beat ${i + 1} of ${cfg.beats}`,
      text: 'Clap when the marker is on the green.',
      params: { zoneStart, zoneWidth: cfg.zone, speed: cfg.speed },
      button: 'Clap',
    });
    if (r.hit) hits++;
  }
  return { hits, good: hits >= cfg.passAt };
}
