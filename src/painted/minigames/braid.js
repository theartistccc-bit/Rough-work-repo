// Helping at the hair compound: thread markers slide toward the open hand; press as one arrives.
// Rules: systems/hair/braid.js. The stylist's hand glows in the painting while it is open.
import { braidBeats, judgePress, missedBeats } from '../../systems/hair/braid.js';

const PX_PER_S = 150;

export function braid(s, hud, cfg, D) {
  const stylist = s.actors[D.festivals.moonlight.companion] ?? Object.values(s.actors).find((a) => a !== s.player);
  const beats = braidBeats(cfg, Date.now() % 1000);
  const taken = [], missed = [];
  let hits = 0;
  const glow = s.add.image(0, 0, 'soft').setBlendMode('ADD').setTint(0xffd58a).setDepth(9700).setAlpha(0);
  s.extra.push(glow);
  hud.setObjective(`Hand ${stylist ? D.npcs[stylist.id]?.name ?? '' : ''} the thread`);

  return new Promise((resolve) => {
    const g = hud.gameStrip(`
      <div class="g-label">When the thread reaches her hand, give it.</div>
      <div class="g-track"><span class="hand" aria-hidden="true"></span>${beats.map((_, i) => `<i class="beat" data-i="${i}"></i>`).join('')}</div>
      <button class="d-btn big g-act">Give the thread <small>E · Space · tap</small></button>`);
    g.querySelector('.g-label').textContent = 'When the thread reaches her hand, give it.';
    const dots = [...g.querySelectorAll('.beat')];
    const track = g.querySelector('.g-track');
    const handX = 46;
    const t0 = performance.now();
    let over = false;
    const now = () => (performance.now() - t0) / 1000;

    const tick = () => {
      if (over) return;
      const t = now();
      const w = track.clientWidth;
      dots.forEach((d, i) => {
        const x = handX + (beats[i] - t) * PX_PER_S;
        d.style.transform = `translateX(${Math.min(w, x)}px)`;
        d.style.opacity = taken[i] || missed[i] ? 0.25 : x > w ? 0 : 1;
      });
      for (const i of missedBeats(beats, taken, t, cfg.window)) {
        if (!missed[i]) { missed[i] = true; dots[i].classList.add('miss'); }
      }
      // the hand glows while a beat is close
      const near = beats.some((b, i) => !taken[i] && Math.abs(b - t) < cfg.window);
      if (stylist) glow.setPosition(stylist.x - stylist.sprite.displayWidth * 0.25, stylist.y - stylist.height * 0.55).setScale(stylist.height / 260);
      glow.setAlpha(near ? 0.55 : 0.05);
      if (stylist) stylist.lean = near ? -3 : 0;
      if (t > beats.at(-1) + cfg.window + 0.6) return finish();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const press = (e) => {
      if (over) return;
      if (e?.type === 'keydown' && !['KeyE', 'Space', 'Enter'].includes(e.code)) return;
      e?.preventDefault?.();
      const r = judgePress(beats, taken, now(), cfg.window);
      const btn = g.querySelector('.g-act');
      btn.classList.remove('hit', 'off'); void btn.offsetWidth;
      if (r.hit) {
        taken[r.beat] = true;
        hits += 1;
        dots[r.beat].classList.add('ok');
        btn.classList.add('hit');
        if (stylist) {
          const sp = s.add.image(s.player.x, s.player.y - s.player.height * 0.55, 'dot').setTint(0x2a1a12).setScale(0.6).setDepth(9701);
          s.tweens.add({ targets: sp, x: glow.x, y: glow.y, duration: 260, onComplete: () => sp.destroy() });
        }
      } else btn.classList.add('off');
    };
    g.querySelector('.g-act').addEventListener('click', press);
    addEventListener('keydown', press);

    function finish() {
      over = true;
      removeEventListener('keydown', press);
      glow.setAlpha(0);
      if (stylist) stylist.lean = 0;
      setTimeout(() => { hud.closeGame(); hud.setObjective(null); resolve({ hits, total: beats.length }); }, 300);
    }
  });
}
