// A villager: a rigged MakeHuman body (art-src/world/build_people.py) with Mixamo motions.
import * as THREE from 'three';

// A villager is a rigged MakeHuman body with Mixamo motions (idle, walk, talk, talk2, greet, pull, sit).
// Walking and standing blend by speed; `act(name)` plays a motion until `act(null)`;
// `once(name)` plays one through. `pose(A, t)` can still bend bones by hand on top (the net throw):
// A holds swing angles in radians about the body's side-to-side axis, forward is positive.
const BONE = {
  spine: 'Spine1', armL: 'LeftArm', armR: 'RightArm', elbowL: 'LeftForeArm', elbowR: 'RightForeArm',
};
// Rhubarb's mouth shapes as mixes of the face shapes we keep (A closed ... H tongue up, X rest)
export const MOUTH = {
  A: { press: 0.55 }, B: { open: 0.12, wide: 0.25 }, C: { open: 0.3, wide: 0.3 }, D: { open: 0.65, wide: 0.1 },
  E: { open: 0.3, round: 0.45 }, F: { open: 0.08, round: 0.85 }, G: { open: 0.1, press: 0.25 }, H: { open: 0.35 },
  X: {},
};
const WALK_CLIP_SPEED = 1.45; // metres per second the Mixamo walk covers at normal speed
const _q = new THREE.Quaternion();
export class Person {
  /** groundY(x, z): the height of the ground there (so people walk up slopes and onto the dock). */
  constructor(gltf, { x, z, face = 0, groundY = () => 0 }) {
    this.groundY = groundY;
    const obj = (this.obj = gltf.scene);
    this.b = {};
    const bones = {};
    obj.traverse((o) => {
      if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
      if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
    });
    for (const [k, n] of Object.entries(BONE)) this.b[k] = bones[n];
    obj.updateMatrixWorld(true);
    this.rest = {}; this.axis = {};
    for (const [k, bone] of Object.entries(this.b)) {
      this.rest[k] = bone.quaternion.clone();
      this.axis[k] = new THREE.Vector3(1, 0, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    // face shapes (morph targets) on every part of the body mesh; brows and lashes cut out cleanly
    this.faces = [];
    obj.traverse((o) => {
      if (o.morphTargetDictionary) this.faces.push(o);
      if (o.material && /brow|lash/.test(o.material.name)) { o.material.alphaTest = 0.4; o.material.transparent = false; }
    });
    this.face = { open: 0, wide: 0, round: 0, press: 0, blinkL: 0, blinkR: 0 };
    this.mouth = { open: 0, wide: 0, round: 0, press: 0 };
    this.nextBlink = 1 + Math.random() * 3;
    this.mixer = new THREE.AnimationMixer(obj);
    this.clips = {};
    for (const c of gltf.animations) {
      // the hips height is kept; nothing else moves the body, so clips stay in place
      const a = this.mixer.clipAction(c);
      this.clips[c.name] = a;
    }
    this.cur = null;
    this.mode = null;
    this.fadeTo('idle', 0);
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = (face * Math.PI) / 180;
    this.wantYaw = this.yaw;
    this.speed = 0;
    this.t = Math.random() * 10;
    this.clips.idle?.setEffectiveTimeScale(1).play();
    this.mixer.setTime(Math.random() * 5);
  }

  fadeTo(name, fade = 0.3) {
    const next = this.clips[name];
    if (!next || this.cur === next) return next;
    next.reset().setEffectiveWeight(1).play();
    if (this.cur) this.cur.crossFadeTo(next, fade, false);
    this.cur = next;
    return next;
  }

  /** Keep playing a motion (looping) until act(null). */
  act(name) { this.mode = name; if (name) this.fadeTo(name, 0.35); }

  /** Play a motion once, then go back to walking/standing. */
  once(name) {
    const a = this.clips[name];
    if (!a) return Promise.resolve();
    this.mode = name;
    a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    this.fadeTo(name, 0.3);
    return new Promise((res) => {
      const done = (e) => {
        if (e.action !== a) return;
        this.mixer.removeEventListener('finished', done);
        a.setLoop(THREE.LoopRepeat, Infinity);
        if (this.mode === name) this.mode = null;
        res();
      };
      this.mixer.addEventListener('finished', done);
    });
  }

  faceTowards(x, z) { this.wantYaw = Math.atan2(x - this.pos.x, z - this.pos.z); }

  swing(k, angle) {
    const bone = this.b[k];
    if (bone) bone.quaternion.copy(this.rest[k]).multiply(_q.setFromAxisAngle(this.axis[k], angle));
  }

  update(dt) {
    this.t += dt;
    let dy = this.wantYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 10);
    const moving = this.speed > 0.05;
    if (!this.mode) {
      const a = this.fadeTo(moving ? 'walk' : 'idle', 0.25);
      if (moving && a) a.setEffectiveTimeScale(THREE.MathUtils.clamp(this.speed / WALK_CLIP_SPEED, 0.6, 1.8));
    }
    this.mixer.update(dt);
    // blink every few seconds; the mouth eases toward whatever shape it was given
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 4; }
    if (this.blinkT != null) {
      this.blinkT += dt;
      const b = this.blinkT < 0.07 ? this.blinkT / 0.07 : Math.max(0, 1 - (this.blinkT - 0.07) / 0.1);
      this.face.blinkL = this.face.blinkR = b;
      if (this.blinkT > 0.17) this.blinkT = null;
    }
    const ease = Math.min(1, dt * 18);
    for (const k of Object.keys(this.mouth)) this.face[k] += (this.mouth[k] - this.face[k]) * ease;
    for (const m of this.faces) {
      for (const [k, v] of Object.entries(this.face)) {
        const i = m.morphTargetDictionary[k];
        if (i != null) m.morphTargetInfluences[i] = v;
      }
    }
    if (this.pose) {
      const A = {};
      this.pose(A, this.t);
      for (const key of Object.keys(A)) this.swing(key, A[key]);
    }
    this.obj.position.set(this.pos.x, this.groundY(this.pos.x, this.pos.z), this.pos.z);
    this.obj.rotation.y = this.yaw;
  }
}
