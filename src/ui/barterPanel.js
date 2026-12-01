// Barter screen. No prices are ever shown: the trader answers in words.
import { esc } from './ui.js';
import { quoteMax } from '../systems/barter/barter.js';

export function openBarter({ ui, D, state, G, traderId, text, onResult, onClose }) {
  const npc = D.npcs[traderId];
  const offer = {}, ask = {};
  let reply = { line: 'barter.hint', vars: {} };

  const render = () => {
    const stock = state.traders[traderId].stock;
    const inv = state.inventory;
    const row = (side, id, have, picked) => `
      <li class="${picked ? 'picked' : ''}"><span class="nm">${esc(D.items[id].name)} <small>${side === 'offer' && D.items[id].service ? '' : `× ${have}`}</small></span>
        <span class="qty"><button class="sm alt" data-s="${side}" data-id="${id}" data-d="-1" ${picked ? '' : 'disabled'} aria-label="less">−</button>
        <b>${picked || 0}</b>
        <button class="sm alt" data-s="${side}" data-id="${id}" data-d="1" ${picked >= have ? 'disabled' : ''} aria-label="more">+</button></span></li>`;
    const theirs = Object.entries(stock).filter(([, n]) => n > 0).map(([id, n]) => row('ask', id, n, ask[id] ?? 0)).join('');
    const mine = Object.entries(inv)
      .filter(([id, n]) => n > 0 && !D.items[id].keep)
      .map(([id, n]) => row('offer', id, n, offer[id] ?? 0)).join('');
    const labourId = Object.keys(D.items).find((id) => D.items[id].service);
    const labour = labourId ? row('offer', labourId, D.barter.labour.maxUnitsPerTrade, offer[labourId] ?? 0) : '';
    const l = text(reply.line, reply.vars);
    const card = ui.panel({
      title: `Barter with ${npc.name}`, cls: 'wide',
      html: `<div class="reply ${l.narration ? 'narr' : ''}">${l.narration ? '' : `<b>${esc(npc.name)}:</b> `}${esc(l.text)}
          ${l.pending ? '<span class="pending">Efik line awaiting a speaker</span>' : ''}</div>
        <div class="cols"><div><h3>${esc(npc.name)} has</h3><ul class="goods">${theirs || '<li class="none">Nothing left today.</li>'}</ul></div>
        <div><h3>You offer</h3><ul class="goods">${mine}${labour}</ul></div></div>`,
      buttons: [
        { label: 'Propose trade', onClick: propose, disabled: !Object.keys(ask).length || !Object.keys(offer).length },
        { label: 'Ask for an offer', kind: 'alt', onClick: askQuote, disabled: Object.keys(ask).length !== 1 || !Object.keys(offer).length },
        { label: 'Leave', kind: 'alt', onClick: () => { ui.closePanel(); onClose?.(); } },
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

  function propose() {
    const r = G.trade(state, D, traderId, { ...offer }, { ...ask });
    if (r.ok) {
      for (const k of Object.keys(offer)) delete offer[k];
      for (const k of Object.keys(ask)) delete ask[k];
    }
    reply = { line: r.line ?? (r.reason === 'weak' ? 'barter.weak' : 'barter.hint'), vars: {} };
    onResult?.(r);
    render();
  }

  function askQuote() {
    const want = Object.keys(ask)[0];
    const n = quoteMax({ ...G.tradeContext(state, D, traderId), offer: { ...offer } }, want);
    reply = { line: n ? 'barter.quote' : 'barter.quote.none', vars: { npc: npc.name, n, item: D.items[want].name.toLowerCase() } };
    render();
  }

  render();
}
