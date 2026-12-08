// One place for player input: keyboard (arrows/WASD, Space/E/Enter, B, J, Esc), the on-screen stick and
// buttons. Everything else listens here, and the HUD mirrors the state, so the stick and buttons move
// for keyboard players too.
import { directionOf } from '../../systems/qte/qte.js';

const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
const ACTION_KEYS = ['Space', 'KeyE', 'Enter', 'NumpadEnter'];

export class Input {
  constructor() {
    this.handlers = {};
    this.keys = new Set();
    this.stick = { x: 0, y: 0 };
    this.stickDir = null;
    this.actionHeld = false;
    this.enabled = true;
  }

  on(evt, fn) { (this.handlers[evt] ??= []).push(fn); return () => this.off(evt, fn); }
  off(evt, fn) { this.handlers[evt] = (this.handlers[evt] ?? []).filter((f) => f !== fn); }
  emit(evt, ...a) { for (const f of [...(this.handlers[evt] ?? [])]) f(...a); }

  attachKeyboard(target = window) {
    target.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const dir = KEY_DIRS[e.code];
      if (dir || ACTION_KEYS.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (dir) { this.keys.add(e.code); this.emit('dir', dir); this.emit('change'); }
      else if (ACTION_KEYS.includes(e.code)) this.actionDown('key');
      else if (e.code === 'KeyB') this.emit('bag');
      else if (e.code === 'KeyJ') this.emit('journal');
      else if (e.code === 'Escape') this.emit('back');
      else if (/^Digit[1-9]$/.test(e.code)) this.emit('pick', Number(e.code.slice(5)) - 1);
    });
    target.addEventListener('keyup', (e) => {
      if (KEY_DIRS[e.code]) { this.keys.delete(e.code); this.emit('change'); }
      else if (ACTION_KEYS.includes(e.code)) this.actionUp('key');
    });
    // a lost window focus must not leave a key stuck down
    target.addEventListener('blur', () => { this.keys.clear(); if (this.actionHeld) this.actionUp('blur'); this.emit('change'); });
  }

  actionDown(src = 'button') {
    if (this.actionHeld) return;
    this.actionHeld = true;
    this.emit('action', 'down', src);
    this.emit('change');
  }

  actionUp(src = 'button') {
    if (!this.actionHeld) return;
    this.actionHeld = false;
    this.emit('action', 'up', src);
    this.emit('change');
  }

  /** From the on-screen stick: x, y in -1..1 (y down). A firm push is also a direction press. */
  setStick(x, y) {
    this.stick = { x, y };
    const d = directionOf(x, y, 0.6);
    if (d && d !== this.stickDir) { this.stickDir = d; this.emit('dir', d); }
    if (!d && Math.hypot(x, y) < 0.3) this.stickDir = null;
    this.emit('change');
  }

  keyVector() {
    const k = this.keys;
    const has = (dir) => [...k].some((c) => KEY_DIRS[c] === dir);
    return { x: (has('right') ? 1 : 0) - (has('left') ? 1 : 0), y: (has('down') ? 1 : 0) - (has('up') ? 1 : 0) };
  }

  /** Movement: keyboard and stick combined, length at most 1. */
  vector() {
    const kv = this.keyVector();
    let x = kv.x + this.stick.x, y = kv.y + this.stick.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
}
