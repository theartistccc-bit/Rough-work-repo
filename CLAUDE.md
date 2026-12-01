# Ọfiọñ — project rules for Claude Code

Ọfiọñ is a pre-colonial village-life game set near the Calabar coast (Efik, Efut, Qua and neighbours).
The full world and story are in `docs/DESIGN.md`. Read it before starting any milestone.
`docs/prototype.html` is the first playable prototype: reuse its mechanics, not its code style.

## Tech
- Phaser 3 + Vite, JavaScript. Runs in the browser; must work on a cheap Android phone.
- Target 60 fps and under 5 seconds to load.
- Saves go to localStorage (wrapped in try/catch).
- Tests with Vitest for all game rules.

## Hard rules (never break these)
1. **No money.** No coins, cowries-as-money, cash or prices. Trade is barter, labour and favours only.
2. **Never invent Efik.** Every Efik line is stored as `{ efik: null, en: "...", status: "needs-verification" }`
   until a speaker supplies it. Show the English subtitle when `efik` is null.
3. **Never invent Nsibidi meanings.** Only use symbols listed in `data/symbols.json` with `verified: true`.
   "Unexplained" is an allowed state. Never use restricted Ekpe/Mgbe signs as decoration or collectibles.
4. **No modern or colonial items** (no guns, metal roofing, bottles, cloth with modern prints, etc.).
5. **The village lives without the player.** NPCs follow schedules; NPC competitions resolve on their own.
6. **Ini and other NPCs have agency.** They can refuse gifts, be busy, or disagree.

## Content lives in data, not code
All content goes in `data/` as JSON so it can be edited without touching code:
`npcs.json`, `dialogue.json`, `items.json`, `hairstyles.json`, `symbols.json`, `festivals.json`, `barter.json`.
Code reads these files; never hard-code names, lines, items or rates.

## Barter
Trade value = base value × scarcity × season × need × relationship, limited by the trader's current stock
and willingness. No universal price list. Rates in `barter.json` are illustrative, not historical claims.

## Art and assets
- Use simple placeholder shapes until real art exists.
- Every sprite loads from `assets/` by name, so art can be swapped in without code changes.
- Warm, hand-painted 2D look. No generic "African" clichés.

## How to work
- Build one milestone at a time (see the Build Plan). Do not start the next until the current one is playable.
- Write tests for a system before polishing its visuals. Keep all tests passing.
- After each major change, give before/after screenshots. Do not grade your own work; the user judges.
- Keep files small and each system in its own folder (`src/systems/fishing`, `src/systems/barter`, ...).
- If something in DESIGN.md is unclear or culturally uncertain, leave a TODO and ask; don't guess.
