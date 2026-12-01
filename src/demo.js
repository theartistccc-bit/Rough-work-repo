// The painted presentation demo: title over a living painting, then data/demo.json from start to end.
import Phaser from 'phaser';
import manifest from '../assets/manifest.json';
import { DATA as D } from './data/index.js';
import { newGame } from './state/game.js';
import { PaintedScene } from './painted/PaintedScene.js';
import { makeAdapter } from './painted/adapter.js';
import { Director } from './systems/demo/director.js';
import { fastAdapter } from './systems/demo/fastForward.js';
import { DialogueBox } from './ui/demo/dialogue.js';
import { DemoHud } from './ui/demo/hud.js';
import { esc } from './ui/ui.js';
import './ui/demo/demo.css';

const iconFor = (id) => {
  const icons = manifest.icons ?? {};
  return icons[id] ?? icons[D.items[id]?.category] ?? null;
};

export function startPresentation({ onFreeRoam }) {
  const classicUi = document.getElementById('ui');
  if (classicUi) classicUi.hidden = true; // the free-roam HUD stays out of the way until it is used
  const root = document.createElement('div');
  root.className = 'demo-ui';
  document.body.append(root);
  const dialog = new DialogueBox(root);
  const hud = new DemoHud(root, { iconFor });
  const screen = document.createElement('div');
  screen.className = 'd-screen';
  root.append(screen);

  const firstScene = D.scenes[D.demo.steps[0].scene];
  const ctx = {
    D, manifest, dialog, hud, iconFor,
    firstKeys: [firstScene.bg, ...(firstScene.props ?? []).map((p) => p.key)],
    blocked: () => dialog.open || !hud.panelEl.hidden || !screen.hidden,
  };
  const all = [...new Set([
    ...Object.values(D.scenes).flatMap((s) => [s.bg, s.night, ...(s.props ?? []).map((p) => p.key)]),
    D.playerArt.sprite, D.playerArt.portrait,
    ...Object.values(D.npcs).filter((n) => n.art).flatMap((n) => [n.art.sprite, n.art.portrait]),
  ].filter(Boolean))];

  let game = null;
  const ready = new Promise((resolve) => { ctx.onReady = resolve; });
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#120b07',
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    render: { antialias: true, powerPreference: 'high-performance' },
    fps: { target: 60 },
    scene: [PaintedScene],
    callbacks: { preBoot: (g) => g.registry.set('demo', ctx) },
  });
  if (new URLSearchParams(location.search).has('debug')) window.__ofion = { D, ctx, game };

  const destroy = () => { game.destroy(true); root.remove(); if (classicUi) classicUi.hidden = false; };

  async function title() {
    const s = await ready;
    s.build(D.demo.steps[0].scene, { present: [], noPlayer: true });
    s.camMul = 1.12;
    s.camFocus = [600, 330];
    s.fit(true);
    s.shot({ focus: [760, 380], mul: 1.02, ms: 30000 });
    const T = D.demo.title;
    screen.hidden = false;
    screen.className = 'd-screen title';
    screen.innerHTML = `<div class="d-title">
        <p class="kicker">${esc(T.kicker)}</p>
        <h1>${esc(T.name)}</h1>
        <p class="tag">${esc(T.tag)}</p>
        <button class="d-btn big begin" disabled>${esc(T.begin)}<small class="load">Gathering the paintings… 0%</small></button>
        <button class="d-link free">${esc(T.freeRoam)}</button>
        <p class="note">${esc(T.note)}</p>
      </div>`;
    const begin = screen.querySelector('.begin');
    const load = screen.querySelector('.load');
    screen.querySelector('.free').addEventListener('click', () => { destroy(); onFreeRoam(); });
    const icons = Object.keys(manifest.icons ?? {}).map((k) => `icon_${k}`);
    await s.loadKeys([...all, ...icons], (p) => { load.textContent = `Gathering the paintings… ${Math.round(p * 100)}%`; });
    // warm the browser cache for portraits (they are DOM images)
    for (const k of all.filter((k) => k.startsWith('por_'))) { const i = new Image(); i.src = manifest.painted[k]; }
    load.remove();
    begin.disabled = false;
    if (matchMedia('(hover: hover)').matches) begin.focus({ preventScroll: true });
    await new Promise((r) => begin.addEventListener('click', r, { once: true }));
    screen.classList.add('out');
    await s.fade(true, 600);
    screen.hidden = true;
    play(s);
  }

  async function play() {
    const state = newGame(D);
    ctx.state = state;
    const adapter = makeAdapter(ctx);
    ctx.onEnd = () => end(state);
    const fromScene = Number(new URLSearchParams(location.search).get('scene') ?? 0);
    await new Director({ D, state, script: D.demo, adapter }).run({ fromScene, fast: fastAdapter(D, state) });
  }

  function end() {
    const E = D.demo.end;
    return new Promise((resolve) => {
      screen.hidden = false;
      screen.className = 'd-screen end';
      screen.innerHTML = `<div class="d-title"><h1>${esc(E.title)}</h1><p class="tag">${esc(E.text)}</p>
        <button class="d-btn big again">${esc(E.again)}</button><button class="d-link free">${esc(E.freeRoam)}</button></div>`;
      screen.querySelector('.again').addEventListener('click', () => { screen.hidden = true; resolve(); title(); });
      screen.querySelector('.free').addEventListener('click', () => { destroy(); onFreeRoam(); resolve(); });
    });
  }

  title();
}
