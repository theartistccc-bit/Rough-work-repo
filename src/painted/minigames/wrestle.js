// Wrestling in the ring by the fire: press fast to drive your opponent back (rules: systems/gathering).
import { wrestleStep } from '../../systems/gathering/gathering.js';
import { findPath } from '../../systems/walk/walkarea.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function wrestle(s, hud, oppId, cfg, skill, D) {
  const me = s.player, opp = s.actors[oppId];
  const ring = s.def.ring;
  hud.setObjective(null);
  // walk into the ring
  const path = s.nav ? findPath(s.nav, [me.x, me.y], ring.me) : [ring.me];
  await Promise.all([me.walkTo(path, 190), opp.walkTo([ring.them], 170)]);
  me.faceTowards(opp.x);
  opp.faceTowards(me.x);
  s.shot({ focus: [(ring.me[0] + ring.them[0]) / 2, ring.me[1] - me.height * 0.5], mul: 1.35, ms: 900 });
  await wait(700);

  return new Promise((resolve) => {
    const g = hud.gameStrip(`
      <div class="g-label">Push! Press again and again to drive ${D.npcs[oppId].name} out.</div>
      <div class="g-tug"><i class="me"></i><b class="mid"></b></div>
      <button class="d-btn big g-act">Push <small>E · Space · tap fast</small></button>`);
    const fill = g.querySelector('.me');
    let st = { me: 50, done: false, won: false }, presses = 0, last = performance.now();
    const base = { me: [...ring.me], them: [...ring.them] };
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      st = wrestleStep(st, presses, dt, cfg, skill);
      presses = 0;
      fill.style.width = `${st.me}%`;
      const shift = (st.me - 50) * 0.9; // the pair moves toward whoever is losing
      me.x = base.me[0] + shift; opp.x = base.them[0] + shift;
      const strain = Math.sin(now / 45) * 1.2;
      me.lean = 4 + strain; opp.lean = -4 - strain;
      if (st.done) return finish(st.won);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const press = (e) => {
      if (e?.type === 'keydown' && !['KeyE', 'Space', 'Enter'].includes(e.code)) return;
      if (e?.type === 'keydown' && e.repeat) return;
      e?.preventDefault?.();
      presses += 1;
      const b = g.querySelector('.g-act');
      b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    };
    g.querySelector('.g-act').addEventListener('pointerdown', press);
    addEventListener('keydown', press);

    async function finish(won) {
      removeEventListener('keydown', press);
      hud.closeGame();
      const loser = won ? opp : me;
      me.lean = 0; opp.lean = 0;
      s.cameras.main.shake(220, 0.004);
      const dust = s.add.particles(loser.x, loser.y, 'puff', {
        speed: { min: 20, max: 70 }, angle: { min: 180, max: 360 }, lifespan: 900, scale: { start: 0.05, end: 0.3 },
        alpha: { start: 0.35, end: 0 }, tint: 0xc89a70, emitting: false,
      }).setDepth(loser.y + 1);
      dust.explode(14);
      const dir = loser.x < (won ? me : opp).x ? -1 : 1;
      await new Promise((r) => s.tweens.add({ targets: loser, tilt: dir * 1.3, duration: 380, ease: 'Quad.easeIn', onComplete: r, onUpdate: () => { loser.offsetY = Math.abs(loser.tilt ?? 0) * loser.height * 0.05; } }));
      hud.toast(won ? 'The crowd roars!' : 'Down in the sand.', won ? 'good' : '');
      await wait(1100);
      await new Promise((r) => s.tweens.add({ targets: loser, tilt: 0, duration: 450, ease: 'Quad.easeOut', onComplete: r, onUpdate: () => { loser.offsetY = Math.abs(loser.tilt ?? 0) * loser.height * 0.05; } }));
      loser.offsetY = 0;
      dust.destroy();
      s.releaseCamera(900);
      resolve(won);
    }
  });
}
