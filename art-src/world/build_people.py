"""Builds the villagers as realistic, rigged people with MakeHuman (MPFB) inside Blender.

Run:  <blender-python> art-src/world/build_people.py
Needs the MPFB extension installed as bl_ext.user_default.mpfb (see README.md).
Output: assets/world/people/<id>.glb  - one armature per person, with its motions,, Mixamo bone names,
so Mixamo animations (downloaded "Without Skin") drop straight onto them.
Clothes come from MakeHuman's built-in helper shapes (skirt, tights, hair cap),
which follow the body and carry the rig weights.
"""
import math
import sys
from importlib import import_module
from pathlib import Path

import bpy  # noqa: I001 (bpy first: it makes addon_utils importable)
import addon_utils
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
HS = import_module('bl_ext.user_default.mpfb.services.humanservice').HumanService

MATS = {}
MH = Path('~/.config/blender/5.3/extensions/.user/user_default/mpfb/data').expanduser()  # MakeHuman asset packs
TEX = Path(bpy.app.tempdir or '/tmp') / 'utin_tex'


def mat(name, hex_, rough=0.8, sheen=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    c = tuple(int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    b.inputs['Base Color'].default_value = (*[v ** 2.2 for v in c], 1)
    b.inputs['Roughness'].default_value = rough
    if sheen: b.inputs['Sheen Weight'].default_value = sheen
    MATS[name] = m
    return m


def tex_mat(name, image_path, rough=0.6, alpha=False, jpg=None):
    """A material with an image (the skin, eyes, brows). Big skins are saved as JPEG to keep the game light."""
    if name in MATS: return MATS[name]
    src = Path(image_path)
    if jpg:
        TEX.mkdir(parents=True, exist_ok=True)
        out = TEX / (src.stem + '.jpg')
        im = bpy.data.images.load(str(src))
        if im.size[0] > jpg: im.scale(jpg, jpg)
        im.file_format = 'JPEG'
        bpy.context.scene.render.image_settings.quality = 88
        im.save_render(str(out))
        bpy.data.images.remove(im)
        src = out
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(str(src))
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if alpha: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = rough
    MATS[name] = m
    return m


def african(gender, age_years, weight=0.5, muscle=0.5, height=0.5, proportions=0.5):
    # MakeHuman age: 0 -> 1yr, 0.1875 -> 11, 0.5 -> 25, 1 -> 90
    age = 0.5 + (age_years - 25) / 65 * 0.5 if age_years >= 25 else 0.1875 + (age_years - 11) / 14 * 0.3125
    return {'gender': gender, 'age': age, 'muscle': muscle, 'weight': weight, 'proportions': proportions,
            'height': height, 'cupsize': 0.5, 'firmness': 0.5,
            'race': {'african': 1.0, 'asian': 0.0, 'caucasian': 0.0}}


# ---------------------------------------------------------------- what each person wears
# Each outfit piece: (helper, keep(c, bone, J) -> bool, material).  c = face centre,
# bone = the bone that moves it most, J = heights of the joints (hip, waist, knee, neck).
ARMS = ('Arm', 'ForeArm', 'Hand', 'Shoulder')
low_arm = lambda b: b and any(k in b for k in ('ForeArm', 'Hand'))
any_arm = lambda b: b and any(k in b for k in ARMS)
# a scoop neckline: lower in front (-Y), higher at the back; keeps what is below
NECK = lambda J, d: ((0, J['ny'], J['neck'] - d), (0, 0.4, -1))
PEOPLE = {
    'player': {
        'macro': african(1.0, 22, weight=0.45, muscle=0.68, height=0.56),
        'skin': 'skins/young_african_male/young_darkskinned_male_diffuse.png',
        'brows': 'eyebrow010',
        'hair': ('short', '#120e0c'),
        'wear': [
            ('helper-tights', lambda c, b, J: J['knee'] + 0.05 < c.z < J['waist'] - 0.03 and not any_arm(b),
             ('shorts', '#7d6a48', 0.95), lambda J: [((0, 0, J['knee'] + 0.1), (0, 0, 1))]),
            ('helper-tights', lambda c, b, J: J['waist'] - 0.03 <= c.z < J['neck'] + 0.1 and abs(c.x) < J['sx'] * 0.95
             and not low_arm(b), ('singlet', '#d9d2bf', 0.9), lambda J: [NECK(J, -0.01),
             ((J['sx'] * 0.8, 0, 0), (-1, 0, 0)), ((-J['sx'] * 0.8, 0, 0), (1, 0, 0))]),
        ],
    },
    'ekanem': {
        'macro': african(0.0, 46, weight=0.64, muscle=0.42, height=0.45),
        'skin': 'skins/middleage_african_female/middleage_darkskinned_female_diffuse.png',
        'brows': 'eyebrow001',
        'hair': ('headtie', '#b4471f'),
        'wear': [
            ('helper-skirt', None, ('wrapper', ['#1f4f7a', '#d79a2b', '#1f4f7a', '#7a2a1f'], 0.85)),
            ('helper-tights', lambda c, b, J: J['hip'] - 0.02 < c.z < J['neck'] + 0.1 and not low_arm(b),
             ('blouse', '#e8dcc0', 0.9), lambda J: [NECK(J, -0.015), ((0, 0, J['waist'] - 0.11), (0, 0, 1))]),
        ],
    },
}

# ---------------------------------------------------------------- the rest of the village (data/npcs.json)
# Smaller skin textures (1024) for everyone but the player and his mother, to keep the download light.
SKIN = {(a, g): f'skins/{a}_african_{g}/{a}_darkskinned_{g}_diffuse.png'
        for a in ('young', 'middleage', 'old') for g in ('male', 'female')}
SHORTS = lambda col: ('helper-tights', lambda c, b, J: J['knee'] + 0.05 < c.z < J['waist'] - 0.03 and not any_arm(b),
                      ('shorts', col, 0.95), lambda J: [((0, 0, J['knee'] + 0.1), (0, 0, 1))])
SINGLET = lambda col: ('helper-tights', lambda c, b, J: J['waist'] - 0.03 <= c.z < J['neck'] + 0.1 and abs(c.x) < J['sx'] * 0.95
                       and not low_arm(b), ('singlet', col, 0.9), lambda J: [NECK(J, -0.01),
                       ((J['sx'] * 0.8, 0, 0), (-1, 0, 0)), ((-J['sx'] * 0.8, 0, 0), (1, 0, 0))])
WRAPPER = lambda cols: ('helper-skirt', None, ('wrapper', cols, 0.85))
BLOUSE = lambda col: ('helper-tights', lambda c, b, J: J['hip'] - 0.02 < c.z < J['neck'] + 0.1 and not low_arm(b),
                      ('blouse', col, 0.9), lambda J: [NECK(J, -0.015), ((0, 0, J['waist'] - 0.11), (0, 0, 1))])


def villager(gender, age, years, brows, hair, wear, **body):
    return {'macro': african(1.0 if gender == 'male' else 0.0, years, **body), 'skin': SKIN[(age, gender)],
            'brows': brows, 'hair': hair, 'wear': wear, 'tex': 1024}


PEOPLE.update({
    'okon': villager('male', 'middleage', 50, 'eyebrow010', ('short', '#1a1512'),
                     [WRAPPER(['#6b4a2a', '#8a6a3a', '#6b4a2a']), SINGLET('#3f2a18')], weight=0.55, muscle=0.55, height=0.62),
    'asuquo': villager('male', 'old', 72, 'eyebrow003', ('short', '#9a948c'),
                       [WRAPPER(['#e8dcc0']), SINGLET('#e8dcc0')], weight=0.45, muscle=0.35, height=0.5),
    'bassey': villager('male', 'young', 24, 'eyebrow010', ('short', '#0e0b0a'),
                       [SHORTS('#7a1f1f')], weight=0.45, muscle=0.75, height=0.66),
    'etim': villager('male', 'young', 27, 'eyebrow005', ('short', '#0e0b0a'),
                     [SHORTS('#3a3a2a')], weight=0.5, muscle=0.85, height=0.72),
    'affiong': villager('female', 'middleage', 40, 'eyebrow001', ('headtie', '#c9772a'),
                        [WRAPPER(['#c9772a', '#2b4f6e', '#c9772a', '#e0c06a']), BLOUSE('#c9772a')], weight=0.62, height=0.5),
    'arit': villager('female', 'middleage', 36, 'eyebrow002', ('short', '#0e0b0a'),
                     [WRAPPER(['#4f6b2a', '#d9c27a', '#4f6b2a']), BLOUSE('#4f6b2a')], weight=0.5, height=0.48),
    'nkoyo': villager('female', 'young', 21, 'eyebrow002', ('short', '#0e0b0a'),
                      [WRAPPER(['#b43a22', '#e8b04a', '#b43a22']), BLOUSE('#b43a22')], weight=0.42, height=0.47),
    'ekaette': villager('female', 'young', 22, 'eyebrow004', ('short', '#0e0b0a'),
                        [WRAPPER(['#8a4f9a', '#e0d0b0', '#8a4f9a']), BLOUSE('#8a4f9a')], weight=0.5, height=0.44),
})
# build only some people:  build_people.py okon nkoyo
ONLY = [a for a in sys.argv[1:] if a in PEOPLE]
if ONLY: PEOPLE = {k: v for k, v in PEOPLE.items() if k in ONLY}

FACE_SHAPES = {'open': 'mouth-open', 'wide': 'mouth-retraction', 'round': 'mouth-pursing', 'press': 'mouth-compression',
               'blinkL': 'eye-left-closure', 'blinkR': 'eye-right-closure'}
KEEP_ALWAYS = set()  # real eyes come from MakeHuman's eye asset now


def dominant_bone(v, names):
    best, bw = None, 0.0
    for g in v.groups:
        n = names[g.group]
        if n.startswith('mixamorig:') and g.weight > bw: best, bw = n, g.weight
    return best


def build(pid, spec):
    h = HS.create_human(mask_helpers=False, macro_detail_dict=spec['macro'])
    h.name = f'{pid}_body'
    rig = HS.add_builtin_rig(h, 'mixamo')
    rig.name = pid
    # MakeHuman face assets, fitted to this body and bound to the skeleton
    extras = []
    for kind, rel, tex, alpha in [
        ('Eyes', 'eyes/low-poly/low-poly.mhclo', 'eyes/materials/brown_eye.png', False),
        ('Eyebrows', f"eyebrows/{spec['brows']}/{spec['brows']}.mhclo", f"eyebrows/{spec['brows']}/{spec['brows']}.png", True),
        ('Eyelashes', 'eyelashes/eyelashes01/eyelashes01.mhclo', 'eyelashes/eyelashes01/eyelashes01.png', True),
        ('Teeth', 'teeth/teeth_base/teeth_base.mhclo', None, False),
        ('Tongue', 'tongue/tongue01/tongue01.mhclo', None, False),
    ]:
        o = HS.add_mhclo_asset(str(MH / rel), h, asset_type=kind, subdiv_levels=0)
        o.name = f'{pid}_{kind.lower()}'
        for mod in list(o.modifiers):
            if mod.type != 'ARMATURE': o.modifiers.remove(mod)
        if o.data.shape_keys:
            bpy.context.view_layer.objects.active = o
            o.shape_key_clear()
        o.data.materials.clear()
        if tex:
            o.data.materials.append(tex_mat(f'{pid}_{kind.lower()}', MH / tex, 0.25 if kind == 'Eyes' else 0.8, alpha))
        else:
            o.data.materials.append(mat('teeth' if kind == 'Teeth' else 'tongue', '#e9e1d0' if kind == 'Teeth' else '#7a3b37', 0.3))
        for p in o.data.polygons: p.use_smooth = True
        extras.append(o)
    # bake the body shape (macro targets) into the mesh
    bpy.context.view_layer.objects.active = h
    for o in bpy.context.selected_objects: o.select_set(False)
    h.select_set(True)
    if h.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for mod in list(h.modifiers):
        if mod.type != 'ARMATURE': h.modifiers.remove(mod)
    # face shapes kept as morph targets: Rhubarb mouth shapes are mixed from these, plus blinking
    TS = import_module('bl_ext.user_default.mpfb.services.targetservice').TargetService
    units = Path(import_module('bl_ext.user_default.mpfb').__file__).parent / 'data' / 'targets' / 'expression' / 'units' / 'african'
    for key, f in FACE_SHAPES.items():
        TS.load_target(h, str(units / f'{f}.target.gz'), weight=0.0, name=key)

    names = {g.index: g.name for g in h.vertex_groups}
    gid = {g.name: g.index for g in h.vertex_groups}
    me = h.data
    vin = lambda v, name: name in gid and any(g.group == gid[name] and g.weight > 0.5 for g in v.groups)

    skin = tex_mat(f'{pid}_skin', MH / spec['skin'], 0.55, jpg=spec.get('tex', 2048))
    lips = mat(f'{pid}_lips', '#2e1712', 0.45)
    nails = mat(f'{pid}_nails', '#a77f6a', 0.35)
    sclera = mat('eye_white', '#e6ded2', 0.15)
    iris = mat('eye_iris', '#2a160c', 0.1)
    pupil = mat('eye_pupil', '#050505', 0.05)
    hair_kind, hair_col = spec['hair']
    hairm = mat(f'{pid}_hair', hair_col, 0.95 if hair_kind == 'short' else 0.85, sheen=0.3 if hair_kind != 'short' else 0)
    slots = [skin, lips, nails, sclera, iris, pupil, hairm]
    wear_mats = []
    for helper, bones, (mname, col, rough), *_ in spec['wear']:
        if isinstance(col, list):
            ms = [mat(f'{pid}_{mname}_{i}', c, rough, sheen=0.2) for i, c in enumerate(col)]
        else:
            ms = [mat(f'{pid}_{mname}', col, rough, sheen=0.2)]
        wear_mats.append(ms)
        slots += ms
    me.materials.clear()
    for m in slots: me.materials.append(m)
    si = {m.name: i for i, m in enumerate(me.materials)}

    # which vertices belong to what
    verts = me.vertices
    is_helper = [vin(v, 'HelperGeometry') or vin(v, 'JointCubes') for v in verts]
    tag = [None] * len(verts)
    for v in verts:
        for g in ('helper-l-eye', 'helper-r-eye', 'helper-skirt', 'helper-tights'):
            if vin(v, g): tag[v.index] = g; break

    bz = lambda n: (rig.matrix_world @ rig.data.bones[n].head_local).z
    J = {'hip': bz('mixamorig:LeftUpLeg'), 'waist': bz('mixamorig:Spine'), 'knee': bz('mixamorig:LeftLeg'),
         'neck': bz('mixamorig:Neck'), 'ny': (rig.matrix_world @ rig.data.bones['mixamorig:Neck'].head_local).y, 'sx': abs((rig.matrix_world @ rig.data.bones['mixamorig:LeftArm'].head_local).x)}

    # eye centres, to paint iris and pupil facing forward (-Y is the front)
    centres = {}
    for e in ('helper-l-eye', 'helper-r-eye'):
        pts = [v.co for v in verts if tag[v.index] == e]
        centres[e] = sum(pts, Vector()) / len(pts)
    zs = [v.co.z for v in verts if tag[v.index] == 'helper-skirt']
    skirt_lo, skirt_hi = (min(zs), max(zs)) if zs else (0, 1)

    def covered(c, bone):
        for piece in spec['wear']:
            helper, keep = piece[0], piece[1]
            if helper == 'helper-skirt':
                if skirt_lo + 0.06 < c.z < skirt_hi - 0.03 and not any_arm(bone): return True
                continue
            if not keep(c, bone, J): continue
            cuts = piece[3](J) if len(piece) > 3 else []
            if all((c - Vector(co)).dot(Vector(no).normalized()) > 0.02 for co, no in cuts): return True
        return False

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    drop = []
    for f in bm.faces:
        idx = [v.index for v in f.verts]
        tags = {tag[i] for i in idx}
        helper = any(is_helper[i] for i in idx)
        c = f.calc_center_median()
        if not helper:
            if covered(c, dominant_bone(verts[idx[0]], names)):
                drop.append(f)  # hidden under clothes: removed so it cannot poke through when moving
                continue
            f.material_index = si[skin.name]
            continue
        t = tags.pop() if len(tags) == 1 else None
        if t in KEEP_ALWAYS:
            d = (c - centres[t]).normalized().dot(Vector((0, -1, 0)))
            f.material_index = si[(pupil if d > 0.93 else iris if d > 0.8 else sclera).name]
            continue
        used = False
        for (whelper, bones, *_), ms in zip(spec['wear'], wear_mats):
            if t != whelper: continue
            if bones is not None and not bones(c, dominant_bone(verts[idx[0]], names), J): continue
            if len(ms) > 1:  # bands of colour down the wrapper
                k = (c.z - skirt_lo) / max(1e-6, skirt_hi - skirt_lo)
                band = int(k * 9)
                f.material_index = si[ms[band % len(ms)].name]
            else:
                f.material_index = si[ms[0].name]
            used = True
            break
        if not used: drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # clean edges: cut each garment along its planes (keeps the side the normal points to)
    for piece, ms in zip(spec['wear'], wear_mats):
        if len(piece) < 4: continue
        ids = {si[m.name] for m in ms}
        for co, no in piece[3](J):
            faces = [f for f in bm.faces if f.material_index in ids]
            geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=Vector(co), plane_no=Vector(no).normalized(),
                                   clear_inner=True)
    # lift every garment a few millimetres off the skin so moving shoulders and hips stay underneath
    cloth = {si[m.name] for ms in wear_mats for m in ms}
    bm.normal_update()
    shapes = list(bm.verts.layers.shape.values())
    for v in {v for f in bm.faces if f.material_index in cloth for v in f.verts}:
        d = v.normal * 0.006
        v.co += d
        for L in shapes: v[L] += d
    bm.to_mesh(me)
    bm.free()

    # hair / headtie: a copy of the scalp, pushed out along the normals (keeps the head bone weights)
    sc = gid.get('scalp')
    bm = bmesh.new()
    bm.from_mesh(me)
    dl = bm.verts.layers.deform.active
    scalp = [f for f in bm.faces if f.material_index == si[skin.name] and all(sc in v[dl] and v[dl][sc] > 0.5 for v in f.verts)]
    if hair_kind == 'headtie':  # a headtie also wraps the back of the head, down to the nape
        hc = sum((f.calc_center_median() for f in scalp), Vector()) / len(scalp)
        top = min(f.calc_center_median().z for f in scalp)
        hz = max(v.co.z for f in scalp for v in f.verts)
        extra = [f for f in bm.faces if f.material_index == si[skin.name] and f not in scalp
                 and f.calc_center_median().y > hc.y + 0.02 and top - 0.07 < f.calc_center_median().z < top + 0.02
                 and abs(f.calc_center_median().x) < 0.085]
        ez = max(c.z for c in centres.values())
        brow = [f for f in bm.faces if f.material_index == si[skin.name] and f not in scalp and f not in extra
                and f.calc_center_median().z > ez + 0.02 and f.calc_center_median().z > top - 0.08]
        scalp = scalp + extra + brow
    new = bmesh.ops.duplicate(bm, geom=scalp)['geom']
    nf = [g for g in new if isinstance(g, bmesh.types.BMFace)]
    nv = [g for g in new if isinstance(g, bmesh.types.BMVert)]
    bm.normal_update()
    shapes = list(bm.verts.layers.shape.values())
    for v in nv:
        n = v.normal
        if hair_kind == 'headtie':
            lift = max(0.0, (v.co.z - (hz - 0.05))) * 0.45  # it rises into a soft crown
            d = n * 0.016 + Vector((0, 0.004, lift))
        else:
            d = n * 0.006
        v.co += d
        for L in shapes: v[L] += d
    for f in nf: f.material_index = si[hairm.name]
    if hair_kind == 'headtie':  # one clean edge: just above the brow in front, lower at the nape
        front_y = min(v.co.y for v in nv)
        edges = list({e for f in nf for e in f.edges})
        bmesh.ops.bisect_plane(bm, geom=nv + edges + nf, dist=1e-5, plane_co=Vector((0, front_y, ez + 0.055)),
                               plane_no=Vector((0, 0.55, 1)).normalized(), clear_inner=True)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons: p.use_smooth = True
    return rig, h, extras


# ---------------------------------------------------------------- motions (Mixamo, "Without Skin")
# Retargeted bone by bone in world space: each source bone's turn away from its own rest pose is
# given to the same bone of our body, so differences in bone roll between the rigs do not matter.
# Hips height moves are scaled to the body; sideways drift is removed so every clip stays in place.
MIXAMO = ROOT / 'art-src' / 'world' / 'mixamo'
CLIPS = ['idle', 'walk', 'talk', 'talk2', 'greet', 'pull', 'sit']
bare = lambda n: n.split(':')[-1]
wrot = lambda m: m.to_3x3().normalized().to_quaternion()


def order(arm):
    out = []
    def walk(b):
        out.append(b)
        for c in b.children: walk(c)
    for b in arm.data.bones:
        if b.parent is None: walk(b)
    return out


def retarget(rig, clip):
    bpy.ops.import_scene.fbx(filepath=str(MIXAMO / f'{clip}.fbx'))
    src = [o for o in bpy.context.selected_objects if o.type == 'ARMATURE'][0]
    junk = list(bpy.context.selected_objects)
    sact = src.animation_data.action
    f0, f1 = (int(x) for x in sact.frame_range)
    sb = {bare(b.name): b for b in src.pose.bones}
    sw = src.matrix_world.copy()
    # rest poses, in world space
    src.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    s_rest = {n: wrot(sw @ b.bone.matrix_local) for n, b in sb.items()}
    s_hips0 = (sw @ sb['Hips'].bone.head_local)
    s_dir = {n: (sw @ b.bone.tail_local - sw @ b.bone.head_local).normalized() for n, b in sb.items()}
    src.data.pose_position = 'POSE'
    tw = wrot(rig.matrix_world)
    tbones = order(rig)
    t_rest = {bare(b.name): tw @ wrot(b.matrix_local) for b in tbones}
    t_hips0 = rig.matrix_world @ rig.data.bones['mixamorig:Hips'].head_local
    # Mixamo rests in a T-pose, ours in an A-pose: first turn each of our bones to lie along the source rest
    mw = rig.matrix_world
    align = {}
    for b in tbones:
        n = bare(b.name)
        if n in s_dir:
            t_dir = (mw @ b.tail_local - mw @ b.head_local).normalized()
            align[n] = t_dir.rotation_difference(s_dir[n])
    t_rest = {n: (align[n] @ q if n in align else q) for n, q in t_rest.items()}
    ratio = t_hips0.z / max(1e-6, s_hips0.z)

    act = bpy.data.actions.new(clip)
    rig.animation_data_create()
    rig.animation_data.action = act
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    prev = {}
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        W = {}
        for b in tbones:
            n = bare(b.name)
            pb = rig.pose.bones[b.name]
            if n in sb:
                D = wrot(sw @ sb[n].matrix) @ s_rest[n].inverted()
                W[n] = D @ t_rest[n]
            else:
                W[n] = (W[bare(b.parent.name)] @ wrot(b.parent.matrix_local).inverted() @ wrot(b.matrix_local)) if b.parent else t_rest[n]
            if b.parent:
                rest_rel = wrot(b.parent.matrix_local).inverted() @ wrot(b.matrix_local)
                q = rest_rel.inverted() @ W[bare(b.parent.name)].inverted() @ W[n]
            else:
                q = (tw @ wrot(b.matrix_local)).inverted() @ W[n]
            q.normalize()
            if n in prev and prev[n].dot(q) < 0: q.negate()
            prev[n] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=f - f0)
            if n == 'Hips':
                d = (sw @ sb['Hips'].head) - s_hips0
                d = Vector((0, 0, d.z * ratio))
                pb.location = (tw @ wrot(b.matrix_local)).inverted() @ d
                pb.keyframe_insert('location', frame=f - f0)
    # loop cleanly: no easing at the ends
    track = rig.animation_data.nla_tracks.new()
    track.name = clip
    track.strips.new(clip, 0, act)
    rig.animation_data.action = None
    for o in junk: bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.actions.remove(sact)
    print(' ', rig.name, clip, f1 - f0 + 1, 'frames')


people = [build(pid, spec) for pid, spec in PEOPLE.items()]
bpy.context.scene.render.fps = 30
for rig, body, extras in people:
    for clip in CLIPS: retarget(rig, clip)

(ROOT / 'assets' / 'world' / 'people').mkdir(parents=True, exist_ok=True)
for rig, body, extras in people:
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    out = ROOT / 'assets' / 'world' / 'people' / f'{rig.name}.glb'
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    for o in extras: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_yup=True,
                              export_materials='EXPORT', export_skins=True, export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_apply=False)
    print(rig.name, len(body.data.vertices), 'verts', [round(x, 2) for x in body.dimensions],
          '->', out.name, out.stat().st_size // 1024, 'KB')
