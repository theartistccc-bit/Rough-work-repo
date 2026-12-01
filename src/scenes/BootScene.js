// Loads any real art listed in assets/manifest.json, then draws placeholders for the rest.
import Phaser from 'phaser';
import manifest from '../../assets/manifest.json';
import { SPRITES, drawPerson, drawGround, makeGlow, scaled, PERSON_W, PERSON_H } from '../art/placeholders.js';

// The ground is drawn at half resolution and scaled up: 4x less texture memory for cheap phones.
export const GROUND_SCALE = 0.5;
import { DATA } from '../data/index.js';

export class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    for (const [key, file] of Object.entries(manifest.sprites)) {
      if (file) this.load.image(key, file);
    }
  }

  create() {
    const make = (key, w, h, draw) => {
      if (this.textures.exists(key)) return; // real art wins
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      draw(g);
      g.generateTexture(key, w, h);
      g.destroy();
    };
    for (const [key, s] of Object.entries(SPRITES)) make(key, s.w, s.h, s.draw);
    make('player', PERSON_W, PERSON_H, (g) => drawPerson(g, { wrapper: '#2b3f8c', top: null, hair: 'short' }));
    for (const npc of Object.values(DATA.npcs)) make(npc.sprite, PERSON_W, PERSON_H, (g) => drawPerson(g, npc.look));
    make('ground', DATA.world.width * GROUND_SCALE, DATA.world.height * GROUND_SCALE, (g) => drawGround(scaled(g, GROUND_SCALE), DATA.world));
    if (!this.textures.exists('glow')) makeGlow(this, 'glow');
    if (!this.textures.exists('mist')) makeGlow(this, 'mist', 128, '235,240,245');
    this.scene.start('world');
  }
}
