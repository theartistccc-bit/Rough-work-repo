// Utịn in 3D: Chapter One, "The Homecoming", played in the village built in Blender.
// The game itself (quests, time, hunger, repair, gathering, cooking, fishing, barter, the moonlight
// gathering) is the same code and data as the 2D game: src/state/game.js, src/game/controller.js, data/.
// This file and village.js only show it in 3D: where things are, who walks where, light and night.
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/latin-ext-800.css';
import '@fontsource/nunito/latin-ext-700.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import vn700 from '@fontsource/nunito/files/nunito-vietnamese-700-normal.woff2?url';
import vn800 from '@fontsource/nunito/files/nunito-vietnamese-800-normal.woff2?url';
import '../ui/style.css';
import './world.css';
import { DATA } from '../data/index.js';
import { UI, esc } from '../ui/ui.js';
import { createTouchControls } from '../ui/touch.js';
import { Controller } from '../game/controller.js';
import { newGame } from '../state/game.js';
import { loadGame, clearSave } from '../systems/save/save.js';
import { Village } from './village.js';

for (const [w, url] of [[700, vn700], [800, vn800]]) {
  // Ụ, ị and ọ live in Nunito's Vietnamese subset
  new FontFace('Nunito', `url(${url})`, { weight: String(w), unicodeRange: 'U+1EA0-1EF9' }).load().then((f) => document.fonts.add(f));
}

const QS = new URLSearchParams(location.search);
const ui = new UI(document.getElementById('ui'));
const isTouch = matchMedia('(pointer: coarse)').matches || QS.has('touch');
let controller = null;
let village = null;

const touch = createTouchControls(document.getElementById('ui'), {
  onAct: (phase) => {
    if (ui.actHandler) return ui.actHandler(phase);
    if (phase !== 'down') return;
    if (!ui.dialogue.hidden) return ui.dialogue.click();
    if (!ui.busy && controller && village) controller.interact(village.near);
  },
});
touch.isTouch = isTouch;
touch.show(false);

// the village loads while the title shows
const loading = Village.load(document.getElementById('game'), { D: DATA, lowfx: QS.has('lowfx') || isTouch });

async function start(state) {
  ui.showScreen('<div class="title"><p class="kicker">Obio Utịn</p><h1>Utịn</h1><p class="tag">Paddling home…</p></div>');
  const assets = await loading;
  ui.hideScreen();
  controller = new Controller({ D: DATA, state, ui });
  touch.show(isTouch);
  village = new Village(assets, { D: DATA, state, ui, controller, touch });
  if (QS.has('debug')) window.__ofion = { DATA, state, ui, controller, village };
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
      <p class="how"><b>Move</b> WASD / arrow keys or the stick · <b>Turn the view</b> drag · <b>Act</b> E / Space or the Act button · <b>Bag</b> B · <b>Journal</b> J</p>
      <p class="note">Spoken lines are English subtitles until an Efik speaker supplies and checks each one.</p>
    </div>`);
  s.querySelector('[data-a=new]').addEventListener('click', () => { clearSave(); start(newGame(DATA)); });
  s.querySelector('[data-a=continue]')?.addEventListener('click', () => start(saved));
}

loading.catch((e) => {
  console.error(e);
  ui.showScreen('<div class="title"><h1>Utịn</h1><p class="tag">The village could not load. Check your connection and reload.</p></div>');
});
title();
