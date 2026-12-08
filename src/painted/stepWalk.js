// A walk for a front-facing painted person. The picture faces the camera, so the legs must not
// scissor forwards and back as in a side view. Instead each foot in turn lifts and comes down
// while the other stays planted, the hips rise as the legs pass, and the weight shifts over the
// standing leg. That is how a person walking toward you looks, and it still reads as walking
// when he crosses the screen at this size. Frames are baked once into one texture.

/** Pose at u (0..1 through a full cycle: left step, then right step). Pure, tested. */
export function stepPose(u, c) {
  const w = ((u % 1) + 1) % 1;
  const left = w < 0.5; // the left leg (picture's left) swings during the first half
  const h = (w * 2) % 1; // 0..1 through this step
  const s = Math.sin(Math.PI * h); // 0 at contact, 1 as the legs pass
  return {
    swing: left ? 0 : 1, // which leg is in the air
    lift: c.lift * s * s * (3 - 2 * s), // a soft start and finish on the lift
    up: c.bob * s, // hips highest as the legs pass
    shift: (left ? 1 : -1) * c.shift * s, // weight over the planted leg (+ = toward the right leg)
    rot: (left ? 1 : -1) * c.roll * s, // shoulders dip a little over the planted leg
  };
}

export const STEP_DEFAULTS = { frames: 12, lift: 0.085, bob: 0.018, shift: 0.03, roll: 0.045, stepLength: 0.36 };

/** Bake the cycle for sprite `key` using its rig (split between the legs, top of the legs, hem). */
export function makeStepWalk(scene, key, rig, cfg = {}) {
  const c = { ...STEP_DEFAULTS, ...cfg };
  const tex = scene.textures.get(key);
  const img = tex?.getSourceImage();
  if (!img || !rig) return null;
  const W = img.width, H = img.height;
  const sx = W / (rig.size?.[0] ?? W), sy = H / (rig.size?.[1] ?? H);
  const split = Math.round(rig.split * sx);
  const legTop = Math.round(rig.legTop * sy); // where the legs come out from under the wrapper
  const hem = Math.round((rig.hemBottom ?? rig.legTop) * sy);
  const pad = Math.round(H * 0.04); // room above for the hips rising
  const FW = W, FH = H + pad;
  const out = `${key}__step`;
  if (scene.textures.exists(out)) scene.textures.remove(out);
  const canvas = scene.textures.createCanvas(out, FW * c.frames, FH);
  const ctx = canvas.getContext();
  const legs = [[0, split], [split, W]];
  for (let i = 0; i < c.frames; i++) {
    const p = stepPose(i / c.frames, c);
    const ox = i * FW;
    const up = p.up * H, lift = p.lift * H, dx = p.shift * W;
    // legs first; the wrapper hem is drawn over their tops
    legs.forEach(([x0, x1], leg) => {
      const lw = x1 - x0, lh = H - legTop;
      ctx.save();
      if (leg === p.swing) {
        // the lifted leg: foot raised, leg shortened a little (knee bending), moving with the hips
        const h = lh - lift * 0.55;
        ctx.translate(ox + x0 + dx, pad + legTop - up - lift * 0.45);
        ctx.drawImage(img, x0, legTop, lw, lh, 0, 0, lw, h);
      } else {
        // the planted leg: foot fixed on the ground, the top follows the hips (sheared and stretched)
        const top = legTop - up, h = H - top;
        ctx.setTransform(1, 0, -dx / h, 1, ox + x0 + dx - (-dx / h) * (pad + top), 0);
        ctx.drawImage(img, x0, legTop, lw, lh, 0, pad + top, lw, h);
      }
      ctx.restore();
    });
    // body and wrapper, carried by the hips
    ctx.drawImage(img, 0, 0, W, hem, ox + dx, pad - up, W, hem);
  }
  for (let i = 0; i < c.frames; i++) canvas.add(i, 0, i * FW, 0, FW, FH);
  canvas.refresh();
  return { tex: out, frames: c.frames, cfg: c, originY: 1, rots: Array.from({ length: c.frames }, (_, i) => stepPose(i / c.frames, c).rot) };
}
