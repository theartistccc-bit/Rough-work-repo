// An adapter that plays demo steps instantly with sensible choices. Used to start the demo part-way
// (?scene=N, for presenting one section) and by tests. The game rules still run for every step.
export function fastAdapter(D, state) {
  const fish = () => Object.fromEntries(Object.entries(state.inventory).filter(([i, n]) => n > 0 && D.items[i].category === 'fish'));
  let barterTries = 0;
  const none = async () => {};
  return {
    scene: none, refreshPeople: none, say: none, objective: none, walk: none, cinematic: none, wait: none,
    choose: async () => 0,
    fishCast: async () => ({ hit: true, quality: 0.8 }),
    fishResult: none,
    barter: async (trader, { propose }) => {
      barterTries += 1;
      const offer = fish();
      if (!Object.keys(offer).length) return false;
      const stock = state.traders[trader].stock;
      const want = Object.keys(stock).find((k) => stock[k] > 0);
      return propose(offer, { [want]: 1 }).ok;
    },
    giveUpBarter: () => barterTries > 3,
    giftShown: none,
    braid: async (cfg) => ({ hits: cfg.beats, total: cfg.beats }),
    npcBout: none,
    wrestle: async () => true,
    nightfall: none,
    end: none,
  };
}
