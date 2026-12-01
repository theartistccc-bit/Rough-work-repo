// On-screen joystick and Act button for phones.
export function createTouchControls(root, { onAct }) {
  const wrap = document.createElement('div');
  wrap.className = 'touch';
  wrap.innerHTML = '<div class="stick" aria-hidden="true"><div class="knob"></div></div><button class="actbtn" aria-label="Act">Act</button>';
  root.append(wrap);
  const stick = wrap.querySelector('.stick'), knob = wrap.querySelector('.knob'), act = wrap.querySelector('.actbtn');
  const vec = { x: 0, y: 0 };
  let id = null, cx = 0, cy = 0;
  const R = 44;
  stick.addEventListener('pointerdown', (e) => {
    id = e.pointerId; stick.setPointerCapture(id);
    const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(e);
  });
  const move = (e) => {
    if (e.pointerId !== id) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    vec.x = Math.abs(dx) > 8 ? dx / R : 0;
    vec.y = Math.abs(dy) > 8 ? dy / R : 0;
  };
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null; vec.x = 0; vec.y = 0; knob.style.transform = '';
  };
  stick.addEventListener('pointermove', move);
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);
  act.addEventListener('pointerdown', (e) => { e.preventDefault(); onAct('down'); });
  act.addEventListener('pointerup', () => onAct('up'));
  return {
    vec,
    setLabel(t) { act.textContent = t || 'Act'; },
    show(v) { wrap.hidden = !v; },
  };
}
