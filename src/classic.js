// The earlier games: the Chapter One free roam (?classic) and the painted presentation demo (?painted).
// Fonts are bundled (no external requests), latin subsets only to keep loading fast.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/latin-ext-800.css'; // Ọ, ọ, ñ in the title
import '@fontsource/nunito/latin-ext-700.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import Phaser from 'phaser';
import './ui/style.css';
import { DATA } from './data/index.js';
import { BootScene } from './scenes/BootScene.js';
import { WorldScene } from './scenes/WorldScene.js';
import { UI, esc } from './ui/ui.js';
import { createTouchControls } from './ui/touch.js';
import { Controller } from './game/controller.js';
import { newGame } from './state/game.js';
import { loadGame, clearSave } from './systems/save/save.js';
import { startPresentation } from './demo.js';

const ui = new UI(document.getElementById('ui'));
const isTouch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
let controller = null;

const touch = createTouchControls(document.getElementById('ui'), {
  onAct: (phase) => {
    if (ui.actHandler) return ui.actHandler(phase);
    if (phase !== 'down') return;
    if (!ui.dialogue.hidden) return ui.dialogue.click();
    if (!ui.busy && controller && game?.scene.isActive('world')) controller.interact(game.scene.getScene('world').near);
  },
});
touch.isTouch = isTouch;
touch.show(false);

let game = null;

function start(state) {
  ui.hideScreen();
  controller = new Controller({ D: DATA, state, ui });
  touch.show(isTouch);
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#16183a',
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    physics: { default: 'arcade', arcade: { debug: false } },
    render: { antialias: true, powerPreference: 'low-power' },
    fps: { target: 60, smoothStep: false },
    scene: [BootScene, WorldScene],
    callbacks: { preBoot: (g) => g.registry.set('game', { D: DATA, state, ui, controller, touch }) },
  });
  if (new URLSearchParams(location.search).has('debug')) window.__ofion = { DATA, state, ui, controller, game };
}

function title() {
  const saved = loadGame();
  const ch = DATA.quests.chapters.homecoming;
  const s = ui.showScreen(`<div class="title">
      <p class="kicker">${esc(DATA.world.name)} · the Calabar coast</p>
      <h1>Utịn</h1>
      <p class="tag">${esc(ch.title)}</p>
      <div class="row center">
        ${saved ? `<button class="big" data-a="continue">Continue · Day ${saved.day}</button>` : ''}
        <button class="big ${saved ? 'alt' : ''}" data-a="new">New game</button>
      </div>
      <p class="how"><b>Move</b> arrow keys / WASD or the stick · <b>Act</b> E / Space or the Act button · <b>Bag</b> B · <b>Journal</b> J</p>
      <p class="note">Placeholder art. Spoken lines are English subtitles until an Efik speaker supplies and checks each one.</p>
    </div>`);
  s.querySelector('[data-a=new]').addEventListener('click', () => { clearSave(); start(newGame(DATA)); });
  s.querySelector('[data-a=continue]')?.addEventListener('click', () => start(saved));
}

export function startClassic({ painted = false } = {}) {
  if (painted) startPresentation({ onFreeRoam: title });
  else title();
}
