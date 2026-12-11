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

### Faces

Skin textures, eyes, eyebrows, eyelashes, teeth and tongue come from MakeHuman's free (CC0) asset packs.
Download them once into MPFB's user data folder (the environment allows files.makehumancommunity.org):

    D=~/.config/blender/5.3/extensions/.user/user_default/mpfb/data
    for p in makehuman_system_assets skins01 eyebrows01 eyelashes01; do
      curl -fLO https://files.makehumancommunity.org/asset_packs/$p/${p}_cc0.zip && unzip -qo ${p}_cc0.zip -d $D
    done

Each person's skin and eyebrows are set in `PEOPLE`. The body keeps six face shapes as morph targets
(open, wide, round, press, blinkL, blinkR); the game mixes Rhubarb's mouth shapes from them while a
voice line plays (`art-src/voice/make_lips.py` writes `assets/voice/<line>.lips.json`) and blinks every few seconds.

## Real surfaces, sky and finishing pass (src/world/look.js)

- `assets/world/tex/` holds photo-scanned textures from Poly Haven (CC0, polyhaven.com): colour, normal and
  roughness at 1k (roughness at 512), re-saved as JPEG q80. Ground: red_laterite_soil_stones (earth),
  red_dirt_mud_01 (paths), mud_forest (creek bank), damp_sand (square), sparse_grass (grass, tinted greener).
  Walls clay_plaster, roofs thatch_roof_angled, zinc roofs rusty_corrugated_iron, wood brown_planks_04,
  palm trunks bark_brown_01.
- `sky.hdr` is kloofendal_48d_partly_cloudy_puresky (2k). It is the background and lights the scene; the
  sun light is placed where the sun is in the photo (about 48° up).
- Textures are mapped by world position (triplanar), so nothing in Blender needs new UVs. The ground picks
  its surface from the vertex colours that build_village.py paints.
- Finishing pass: ambient occlusion (off on phones and with `?lowfx`), light bloom, a warm photo grade and a
  vignette.
