// Barter at a stall, carved-wood version with painted item icons. No prices, ever:
// the trader answers in words, and what she accepts depends on stock, season, need and you.
import { esc } from '../ui.js';
import { quoteMax } from '../../systems/barter/barter.js';

export function openDemoBarter({ hud, D, state, G, traderId, propose, text, iconFor, portrait }) {
  const npc = D.npcs[traderId];
  const offer = {}, ask = {};
  let reply = { line: 'barter.hint', vars: {} };
  let made = false;

  return new Promise((resolve) => {
    const tile = (side, id, have, picked) => {
      const icon = iconFor(id);
      return `<li class="${picked ? 'picked' : ''}">
        <span class="ic">${icon ? `<img src="${esc(icon)}" alt="">` : `<i class="d-noicon">${esc(D.items[id].name[0])}</i>`}</span>
        <span class="nm">${esc(D.items[id].name)}<small>${side === 'offer' && D.items[id].service ? 'your time' : `${have} ${side === 'ask' ? 'at the stall' : 'in your basket'}`}</small></span>
        <span class="qty">
          <button class="d-sm" data-s="${side}" data-id="${id}" data-d="-1" ${picked ? '' : 'disabled'} aria-label="less">−</button>
          <b>${picked || 0}</b>
          <button class="d-sm" data-s="${side}" data-id="${id}" data-d="1" ${picked >= have ? 'disabled' : ''} aria-label="more">+</button>
        </span></li>`;
    };

    const render = () => {
      const stock = state.traders[traderId].stock;
      const theirs = Object.entries(stock).filter(([, n]) => n > 0).map(([id, n]) => tile('ask', id, n, ask[id] ?? 0)).join('');
      const mine = Object.entries(state.inventory).filter(([id, n]) => n > 0 && !D.items[id].keep).map(([id, n]) => tile('offer', id, n, offer[id] ?? 0)).join('');
      const labourId = Object.keys(D.items).find((id) => D.items[id].service);
      const labour = labourId ? tile('offer', labourId, D.barter.labour.maxUnitsPerTrade, offer[labourId] ?? 0) : '';
      const l = text(reply.line, reply.vars);
      const card = hud.panel({
        title: `Barter with ${npc.name}`, cls: 'barter',
        html: `<div class="d-reply ${l.narration ? 'narr' : ''}">
            ${portrait && !l.narration ? `<img class="d-reply-face" src="${esc(portrait)}" alt="">` : ''}
            <p>${l.narration ? '' : `<b>${esc(npc.name)}</b> `}${esc(l.text)}</p></div>
          <div class="d-cols">
            <section><h3>${esc(npc.name)} has</h3><ul class="d-goods">${theirs || '<li class="none">Nothing left today.</li>'}</ul></section>
            <div class="d-swap" aria-hidden="true">⇄</div>
            <section><h3>You offer</h3><ul class="d-goods">${mine}${labour}</ul></section>
          </div>`,
        buttons: [
          { label: 'Propose the trade', onClick: doPropose, disabled: !Object.keys(ask).length || !Object.keys(offer).length },
          { label: 'What would you give?', kind: 'alt', onClick: askQuote, disabled: Object.keys(ask).length !== 1 || !Object.keys(offer).length },
          { label: made ? 'Done' : 'Leave', kind: 'alt', onClick: () => { hud.closePanel(); resolve(made); } },
        ],
      });
      card.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
        const bag = b.dataset.s === 'ask' ? ask : offer;
        const id = b.dataset.id;
        bag[id] = (bag[id] ?? 0) + Number(b.dataset.d);
        if (bag[id] <= 0) delete bag[id];
        render();
      }));
    };

    function doPropose() {
      const r = propose({ ...offer }, { ...ask });
      if (r.ok) {
        made = true;
        const got = Object.entries(ask).map(([id, n]) => `${n} ${D.items[id].name.toLowerCase()}`).join(', ');
        hud.toast(`Traded for ${got}`, 'good');
        for (const k of Object.keys(offer)) delete offer[k];
        for (const k of Object.keys(ask)) delete ask[k];
      }
      reply = { line: r.line ?? (r.reason === 'weak' ? 'barter.weak' : 'barter.hint'), vars: {} };
      render();
    }

    function askQuote() {
      const want = Object.keys(ask)[0];
      const n = quoteMax({ ...G.tradeContext(state, D, traderId), offer: { ...offer } }, want);
      reply = { line: n ? 'barter.quote' : 'barter.quote.none', vars: { npc: npc.name, n, item: D.items[want].name.toLowerCase() } };
      render();
    }

    render();
  });
}
