"""Builds the villagers as realistic, rigged people with MakeHuman (MPFB) inside Blender.

Run:  <blender-python> art-src/world/build_people.py
Needs the MPFB extension installed as bl_ext.user_default.mpfb (see README.md).
Output: assets/world/villagers.glb  - one armature per person, Mixamo bone names,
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
OUT = ROOT / 'assets' / 'world' / 'villagers.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True)
HS = import_module('bl_ext.user_default.mpfb.services.humanservice').HumanService

MATS = {}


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
        'skin': '#55321f',
        'hair': ('short', '#120e0c'),
        'wear': [
            ('helper-tights', lambda c, b, J: J['knee'] + 0.05 < c.z < J['waist'] - 0.03 and not any_arm(b),
             ('shorts', '#7d6a48', 0.95), lambda J: [((0, 0, J['knee'] + 0.1), (0, 0, 1))]),
            ('helper-tights', lambda c, b, J: J['waist'] - 0.03 <= c.z < J['neck'] + 0.03 and abs(c.x) < J['sx'] * 0.95
             and not low_arm(b), ('singlet', '#d9d2bf', 0.9), lambda J: [NECK(J, -0.01),
             ((J['sx'] * 0.8, 0, 0), (-1, 0, 0)), ((-J['sx'] * 0.8, 0, 0), (1, 0, 0))]),
        ],
    },
    'ekanem': {
        'macro': african(0.0, 46, weight=0.64, muscle=0.42, height=0.45),
        'skin': '#4a2b1b',
        'hair': ('headtie', '#b4471f'),
        'wear': [
            ('helper-skirt', None, ('wrapper', ['#1f4f7a', '#d79a2b', '#1f4f7a', '#7a2a1f'], 0.85)),
            ('helper-tights', lambda c, b, J: J['hip'] - 0.02 < c.z < J['neck'] + 0.03 and not low_arm(b),
             ('blouse', '#e8dcc0', 0.9), lambda J: [NECK(J, -0.015), ((0, 0, J['waist'] - 0.11), (0, 0, 1))]),
        ],
    },
}

KEEP_ALWAYS = {'helper-l-eye', 'helper-r-eye'}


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
    # bake the body shape (macro targets) into the mesh
    bpy.context.view_layer.objects.active = h
    for o in bpy.context.selected_objects: o.select_set(False)
    h.select_set(True)
    if h.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for mod in list(h.modifiers):
        if mod.type != 'ARMATURE': h.modifiers.remove(mod)

    names = {g.index: g.name for g in h.vertex_groups}
    gid = {g.name: g.index for g in h.vertex_groups}
    me = h.data
    vin = lambda v, name: name in gid and any(g.group == gid[name] and g.weight > 0.5 for g in v.groups)

    skin = mat(f'{pid}_skin', spec['skin'], 0.55)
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
            mi = si[skin.name]
            if all(vin(verts[i], 'lips') for i in idx): mi = si[lips.name]
            elif all(vin(verts[i], 'fingernails') or vin(verts[i], 'toenails') for i in idx): mi = si[nails.name]
            f.material_index = mi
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
    for v in nv:
        n = v.normal
        if hair_kind == 'headtie':
            lift = max(0.0, (v.co.z - (hz - 0.05))) * 0.45  # it rises into a soft crown
            v.co += n * 0.016 + Vector((0, 0.004, lift))
        else:
            v.co += n * 0.006
    for f in nf: f.material_index = si[hairm.name]
    if hair_kind == 'headtie':  # one clean edge: just above the brow in front, lower at the nape
        front_y = min(v.co.y for v in nv)
        edges = list({e for f in nf for e in f.edges})
        bmesh.ops.bisect_plane(bm, geom=nv + edges + nf, dist=1e-5, plane_co=Vector((0, front_y, ez + 0.055)),
                               plane_no=Vector((0, 0.55, 1)).normalized(), clear_inner=True)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons: p.use_smooth = True
    return rig, h


people = [build(pid, spec) for pid, spec in PEOPLE.items()]

bpy.ops.object.select_all(action='DESELECT')
for rig, body in people:
    rig.select_set(True)
    body.select_set(True)
    rig.data.pose_position = 'REST'
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True,
                          export_materials='EXPORT', export_skins=True, export_animations=False,
                          export_apply=False)
for rig, body in people:
    print(rig.name, len(body.data.vertices), 'verts', [round(x, 2) for x in body.dimensions])
print('wrote', OUT, OUT.stat().st_size // 1024, 'KB')
