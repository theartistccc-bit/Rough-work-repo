# Obio Utịn in 3D (milestone 1)

`build_village.py` builds the village and its people in Blender from `data/world/village.json` and writes
`assets/world/village.glb` and `assets/world/people.glb`. Blender runs headless as a Python module, no window:

    python3 -m venv .bl && .bl/bin/pip install bpy==5.3.1
    .bl/bin/python art-src/world/build_village.py

Move a hut, a palm or Ekanem by editing `data/world/village.json` and running it again; the game reads the
same file for collisions and the mini-map. The game itself is `world.html` + `src/world/main.js` (three.js).
