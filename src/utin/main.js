// Utịn: the video-driven game. Video layer at the bottom, the walking canvas above it, the HUD on top.
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import vn700 from '@fontsource/nunito/files/nunito-vietnamese-700-normal.woff2?url';
import vn800 from '@fontsource/nunito/files/nunito-vietnamese-800-normal.woff2?url';
import { DATA as D } from '../data/index.js';
import clipsFile from '../../public/utin_video/clips.json';
import manifest from '../../assets/manifest.json';
import { VideoLayer } from './video/VideoLayer.js';
import { Input } from './input/Input.js';
import { Hud } from './hud/Hud.js';
import { Talk } from './hud/Talk.js';
import { QteView } from './qte/QteView.js';
import { Slice } from './Slice.js';
import { esc } from './hud/Hud.js';
import './utin.css';

// ị and other dotted letters: the Vietnamese subset carries them; fall back to it per letter
for (const [w, url] of [[700, vn700], [800, vn800]]) {
  const f = new FontFace('Nunito VN', `url(${url})`, { weight: String(w), unicodeRange: 'U+1EA0-1EF9' });
  f.load().then((ff) => document.fonts.add(ff)).catch(() => {});
}

const iconFor = (id) => {
  const icons = manifest.icons ?? {};
  return icons[id] ?? icons[D.items[id]?.category] ?? null;
};

export function startUtin() {
  document.title = 'Utịn';
  const V = D.video;
  const root = document.createElement('div');
  root.className = 'utin';
  document.body.append(root);

  const input = new Input();
  input.attachKeyboard(window);
  const video = new VideoLayer(root, { root: V.root });
  const canvasEl = document.createElement('div');
  canvasEl.className = 'u-canvas';
  root.append(canvasEl);
  const hud = new Hud(root, { input, map: V.minimap, iconFor });
  const talk = new Talk(hud.el, { input, D, onVoice: (on) => video.duck(on ? 0.3 : 1) });
  const qteView = new QteView(hud.el);
  const screen = document.createElement('div');
  screen.className = 'u-screen';
  screen.hidden = true;
  root.append(screen);

  // the walking scene loads on demand (Phaser and the painting are not needed for the title)
  const loadExplore = (node) => import('./explore/explore.js').then((m) => m.createExplore(canvasEl, {
    D, manifest, input, hud, talk, minimap: hud.minimap, node,
  }));

  const slice = new Slice({ D, clips: clipsFile.clips, video, hud, talk, qteView, input, screen, canvasEl, loadExplore });

  // landscape only: held upright, the game pauses behind a "turn your phone" card
  const gate = document.createElement('div');
  gate.className = 'u-rotate';
  gate.innerHTML = `<div class="phone" aria-hidden="true"></div><h2>${esc(V.rotate.title)}</h2><p>${esc(V.rotate.text)}</p>`;
  root.append(gate);
  const upright = matchMedia('(orientation: portrait) and (max-width: 1024px)');
  const checkGate = () => {
    slice.gateUp = upright.matches;
    gate.classList.toggle('on', upright.matches);
    if (upright.matches) slice.setPaused(true);
    else if (!slice.panelEl) slice.setPaused(false);
  };
  upright.addEventListener('change', checkGate);
  checkGate();

  // pause when the tab is hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { slice.setPaused(true); talk.stopVoice(); }
    else if (!slice.gateUp && !slice.panelEl) slice.setPaused(false);
  });

  const params = new URLSearchParams(location.search);
  if (params.has('debug')) window.__utin = { D, slice, video, hud, input, talk };
  (async () => {
    let from = V.start;
    const jump = params.get('node');
    if (jump && V.nodes[jump]) {
      // debug: show the title for the sound-unlocking tap, then jump
      await slice.title(V.nodes[V.start]);
      from = jump;
    }
    for (;;) {
      await slice.run(from);
      from = V.nodes[V.start].next;
    }
  })();
}
