// Bag and journal panels.
import { esc } from './ui.js';
import { activeQuests } from '../systems/quests/quests.js';
import { partStatus, repairProgress } from '../systems/repair/repair.js';
import { stageOf } from '../systems/relationships/relationships.js';

export function openBag({ ui, D, state, onEat }) {
  const entries = Object.entries(state.inventory).filter(([, n]) => n > 0);
  const html = entries.length
    ? `<ul class="goods">${entries.map(([id, n]) => `<li><span class="nm">${esc(D.items[id].name)} <small>× ${n}</small></span>
        ${D.items[id].food > 0 ? `<button class="sm" data-eat="${id}">Eat</button>` : `<small class="cat">${esc(D.items[id].category)}</small>`}</li>`).join('')}</ul>`
    : '<p>Your bag is empty.</p>';
  const card = ui.panel({ title: 'Your bag', html, buttons: [{ label: 'Close', kind: 'alt', onClick: () => ui.closePanel() }] });
  card.querySelectorAll('[data-eat]').forEach((b) => b.addEventListener('click', () => onEat(b.dataset.eat)));
}

export function openJournal({ ui, D, state, chapter }) {
  const Q = D.quests.quests;
  const active = activeQuests(state.quests, chapter);
  const doneIds = chapter.quests.filter((id) => state.quests.status[id] === 'done');
  const hut = D.repairs.hut;
  const hutLine = Object.entries(hut.parts).map(([id, p]) => {
    const st = partStatus(state.hut, id);
    return `<li class="${st}">${esc(p.label)}: ${st === 'done' ? 'mended' : st === 'in_progress' ? `${state.hut.parts[id].work}/${p.work} work` : `needs ${Object.entries(p.needs).map(([i, n]) => `${n} ${D.items[i].name.toLowerCase()}`).join(', ')}`}</li>`;
  }).join('');
  const quest = (id) => `<li><b>${esc(Q[id].title)}</b><br><small>${esc(Q[id].desc)}</small>
      ${Q[id].progress === 'hut' ? `<ul class="sub">${hutLine}</ul><small>${Math.round(repairProgress(state.hut, hut) * 100)}% repaired</small>` : ''}
      ${Q[id].night ? '<br><small>Only at night.</small>' : ''}</li>`;
  const people = Object.entries(D.npcs).filter(([id]) => state.talked[id])
    .map(([id, n]) => `<li><b>${esc(n.name)}</b>, ${esc(n.role.toLowerCase())}<small> · ${esc(stageOf(state.relationships[id], D.relationships.stages).label)}</small></li>`).join('');
  ui.panel({
    title: chapter.title, cls: 'wide journal',
    html: `<div class="cols"><div><h3>To do</h3><ul class="quests">${active.map(quest).join('') || '<li>Nothing pressing. Live a little.</li>'}</ul>
        ${doneIds.length ? `<h3>Done</h3><ul class="quests done">${doneIds.map((id) => `<li>✓ ${esc(Q[id].title)}</li>`).join('')}</ul>` : ''}</div>
      <div><h3>People</h3><ul class="people">${people || '<li>You have not spoken to anyone yet.</li>'}</ul>
        <p class="note">Spoken lines show English subtitles. Each will be replaced with Efik once a speaker supplies and checks it.</p></div></div>`,
    buttons: [{ label: 'Close', kind: 'alt', onClick: () => ui.closePanel() }],
  });
}
