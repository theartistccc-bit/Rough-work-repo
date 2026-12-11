# Obio Utịn in 3D (milestone 1)

`build_village.py` builds the village and its people in Blender from `data/world/village.json` and writes
`assets/world/village.glb` and `assets/world/people.glb`. Blender runs headless as a Python module, no window:

    python3 -m venv .bl && .bl/bin/pip install bpy==5.3.1
    .bl/bin/python art-src/world/build_village.py

Move a hut, a palm or Ekanem by editing `data/world/village.json` and running it again; the game reads the
same file for collisions and the mini-map. The game itself is `world.html` + `src/world/main.js` (three.js).

## People (realistic, rigged)

`build_people.py` makes the villagers with MakeHuman's Blender add-on (MPFB, free, CC0 output)
and writes `assets/world/people/<id>.glb`: one armature per person (Mixamo bone names) with its motions.

Motions are the Mixamo FBX files in `mixamo/` (downloaded "Without Skin", 30 fps, walk "In Place"):
idle, walk, talk, talk2, greet, pull, sit. They are retargeted bone by bone in world space, after
turning our A-pose onto Mixamo's T-pose, and stored as one glTF animation each. To add a motion,
drop the FBX in `mixamo/`, add its name to `CLIPS`, and rebuild.

Set up MPFB once (it is not on PyPI; it installs as a Blender extension):

    git clone --depth 1 https://github.com/makehumancommunity/mpfb2
    mkdir -p ~/.config/blender/5.3/extensions/user_default
    ln -s "$PWD/mpfb2/src/mpfb" ~/.config/blender/5.3/extensions/user_default/mpfb
    <blender-python> art-src/world/build_people.py

Body shape, skin, hair/headtie and clothes for each person are in the `PEOPLE` table at the top
of the script. Clothes come from MakeHuman's helper shapes (skirt, tights), cut with clean planes.
The old box people in `people.glb` (from build_village.py) are no longer loaded by the game.
