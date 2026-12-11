"""Build Obio Utịn's 3D village and its people in Blender, from data/world/village.json.

Run headless (no Blender window needed):
    pip install bpy==5.3.1        # Blender as a Python module
    python art-src/world/build_village.py
Writes assets/world/village.glb and assets/world/people.glb (glTF, loaded by src/world/main.js).
Low-poly, hand-made look: flat-shaded, every piece slightly irregular. Same seed, same village.
"""
import bpy, bmesh, json, math, random
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
L = json.loads((ROOT / 'data/world/village.json').read_text())
OUT = ROOT / 'assets/world'
OUT.mkdir(parents=True, exist_ok=True)
rnd = random.Random(7)

def W(x, z, y=0.0):
    """Layout (x east, z south, y up) to Blender (x, -z, y)."""
    return Vector((x, -z, y))

MATS = {}
def mat(name, hex_, rough=0.9, emit=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    c = tuple(int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    b.inputs['Base Color'].default_value = (*[v ** 2.2 for v in c], 1)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*[v ** 2.2 for v in c], 1)
        b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m
    return m

def finish(o, m, jitter=0.0, flat=True, name=None):
    if name: o.name = name
    o.data.materials.clear(); o.data.materials.append(m)
    if jitter:
        for v in o.data.vertices:
            v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * jitter
    for p in o.data.polygons: p.use_smooth = not flat
    return o

def cyl(r, h, at, verts=12, m=None, jitter=0.0, r2=None, name=None, flat=True):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=at + Vector((0, 0, h / 2)))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=at + Vector((0, 0, h / 2)))
    return finish(bpy.context.object, m, jitter, flat, name)

def box(sx, sy, sz, at, m, rot=0.0, jitter=0.0, name=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at + Vector((0, 0, sz / 2)))
    o = bpy.context.object
    o.scale = (sx, sy, sz); o.rotation_euler[2] = rot
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, m, jitter, True, name)

def ball(r, at, m, sub=1, scale=(1, 1, 1), name=None, flat=True, jitter=0.0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=at)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, m, jitter, flat, name)

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name
    return o

# ---------------------------------------------------------------- palette
bpy.ops.wm.read_factory_settings(use_empty=True)
EARTH = mat('earth', '#a0582f'); SAND = mat('sand', '#d9b98a'); PATH = mat('path', '#8a4a28')
MUD = mat('mud', '#9b5d36'); MUD_D = mat('mud_dark', '#6e3d22'); DOOR = mat('door', '#2a170c')
THATCH = mat('thatch', '#c09a52'); THATCH_D = mat('thatch_dark', '#8e6d33')
WOOD = mat('wood', '#6b4a2e'); WOOD_D = mat('wood_dark', '#4a3220'); STONE = mat('stone', '#77706a')
TRUNK = mat('trunk', '#6d5638'); FROND = mat('frond', '#3f7a2e'); FROND_D = mat('frond_dark', '#2f5f24')
BANANA = mat('banana_leaf', '#5c9a3a'); EMBER = mat('ember', '#ff8a2a', 0.5, emit=4.0)
CLAY = mat('clay', '#a8613a'); BASKET = mat('basket', '#b48a4e'); GRASS = mat('grass', '#5f7f34')

def ground():
    # earth with a gentle roll away from the village, a bank sloping down to the creek; colour painted
    # per vertex (sand square, darker path, grass toward the bush) so the edges blend, not blocky tiles
    size, n = L['size'] + 40, 140
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=n, y_subdivisions=n, size=size)
    g = bpy.context.object
    cx = L['creekX']
    sq = L['square']; pts = L['path']
    def near_path(x, z):
        best = 1e9
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            dx, dz = bx - ax, bz - az
            t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
            best = min(best, math.hypot(x - ax - t * dx, z - az - t * dz))
        return best
    def lin(h):
        return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    earth, earth2, sand, path, grass, grass2, mudbank = (lin(c) for c in ('#a35d34', '#8f4f2b', '#d8b98c', '#7d4425', '#6d8a38', '#4f7330', '#5e3b22'))
    def mix(a, b, t):
        t = max(0.0, min(1.0, t)); return [a[i] + (b[i] - a[i]) * t for i in range(3)]
    cols = {}
    for v in g.data.vertices:
        x, z = v.co.x, -v.co.y
        d = math.hypot(x, z)
        h = 0.0
        if d > 34: h += (d - 34) * 0.06 * (1 + math.sin(x * 0.3) * 0.5)
        if x > cx - 3: h -= min(1.6, (x - (cx - 3)) * 0.45)
        h += rnd.uniform(-0.03, 0.03)
        v.co.z = h
        n1 = math.sin(x * 0.37 + z * 0.21) * 0.5 + math.sin(x * 0.11 - z * 0.29) * 0.5
        c = mix(earth, earth2, 0.5 + n1 * 0.5 + rnd.uniform(-0.15, 0.15))
        c = mix(c, grass, (d - 22) / 10 + n1 * 0.35)
        c = mix(c, grass2, (d - 34) / 12 + rnd.uniform(-0.1, 0.1))
        dsq = math.hypot(x - sq['at'][0], z - sq['at'][1])
        c = mix(c, sand, (sq['r'] + 0.6 - dsq) / 1.4 + rnd.uniform(-0.06, 0.06))
        if x < cx - 1: c = mix(c, path, (1.6 - near_path(x, z)) / 0.9)
        c = mix(c, mudbank, (x - (cx - 2.5)) / 2.5)
        cols[v.index] = c
    attr = g.data.color_attributes.new(name='Col', type='BYTE_COLOR', domain='POINT')
    for i, c in cols.items():
        attr.data[i].color = (*[max(0, min(1, k)) ** 2.2 for k in c], 1.0)
    finish(g, mat('ground_white', '#ffffff'), 0, False, 'ground')

def hut(x, z, r, face, name):
    at = W(x, z)
    h = r * 0.95
    parts = [cyl(r, h, at, 14, MUD, 0.05), cyl(r * 1.01, 0.35, at, 14, MUD_D, 0.03)]
    # door, facing `face` degrees (0 = south)
    a = math.radians(face)
    dx, dz = math.sin(a), math.cos(a)
    d = box(0.95, 0.25, 1.75, at + W(dx * r * 0.97, dz * r * 0.97) - W(0, 0), DOOR, rot=math.atan2(-dz, dx) + math.pi / 2)
    parts.append(d)
    roof = cyl(r * 1.45, r * 1.15, at + Vector((0, 0, h - 0.15)), 16, THATCH, 0.09, r2=0.08)
    fringe = cyl(r * 1.47, 0.32, at + Vector((0, 0, h - 0.2)), 16, THATCH_D, 0.06, r2=r * 1.32)
    tip = cyl(0.22, 0.45, at + Vector((0, 0, h + r * 1.0)), 6, THATCH_D, 0.02, r2=0.05)
    join(parts + [roof, fringe, tip], name)

def house(x, z, w, d, face, name):
    at = W(x, z); a = math.radians(face)
    walls = box(w, d, 2.3, at, MUD, rot=-a, jitter=0.03)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1, radius2=0.0, depth=1.6, location=at + Vector((0, 0, 2.3 + 0.8)))
    roof = bpy.context.object
    roof.rotation_euler[2] = math.pi / 4 - a
    roof.scale = (w * 0.82, d * 0.82, 1)
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    finish(roof, THATCH, 0.06)
    dx, dz = math.sin(a), math.cos(a)
    door = box(1.0, 0.2, 1.8, at + W(dx * d / 2, dz * d / 2) - W(0, 0), DOOR, rot=-a)
    join([walls, roof, door], name)

def compound():
    c = L['compound']; parts = []
    gap0 = math.radians(c['gapDeg'] - c['gapWidthDeg'] / 2); gap1 = math.radians(c['gapDeg'] + c['gapWidthDeg'] / 2)
    n = 36
    for i in range(n):
        t0, t1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        tm = (t0 + t1) / 2
        if gap0 < tm < gap1: continue
        x0, z0 = c['at'][0] + math.sin(t0) * c['r'], c['at'][1] + math.cos(t0) * c['r']
        x1, z1 = c['at'][0] + math.sin(t1) * c['r'], c['at'][1] + math.cos(t1) * c['r']
        seg = math.hypot(x1 - x0, z1 - z0)
        mid = W((x0 + x1) / 2, (z0 + z1) / 2)
        parts.append(box(seg + 0.08, 0.35, 0.9 + rnd.uniform(-0.08, 0.08), mid, MUD, rot=math.atan2(-(z1 - z0), x1 - x0), jitter=0.03))
    join(parts, 'compound_wall')

def palm(x, z, i):
    at = W(x, z); parts = []
    lean = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)).normalized() * 0.18
    p = at.copy(); r = 0.24
    segs = rnd.randint(6, 8)
    for s in range(segs):
        o = cyl(r, 1.0, p, 7, TRUNK, 0.03, r2=r * 0.9)
        o.rotation_euler = (lean.y * -s * 0.25, lean.x * s * 0.25, 0)
        parts.append(o)
        p = p + Vector((lean.x * s * 0.25, lean.y * s * 0.25, 0.97))
        r *= 0.95
    top = p
    for k in range(9):
        ang = 2 * math.pi * k / 9 + rnd.uniform(-0.2, 0.2)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.45, radius2=0.02, depth=3.4, location=top)
        f = bpy.context.object
        f.scale = (1, 0.12, 1)
        f.rotation_euler = (0, math.radians(rnd.uniform(62, 80)), ang)
        bpy.ops.object.transform_apply(rotation=True, scale=True)
        # move so the frond starts at the crown and droops
        for v in f.data.vertices:
            v.co += (v.co - top) * 0 + Vector((math.cos(ang), math.sin(ang), 0)) * 1.6
            dist = (v.co - top).length
            v.co.z -= dist * dist * 0.05
        finish(f, FROND if k % 2 else FROND_D, 0.04)
        parts.append(f)
    parts.append(ball(0.35, top, WOOD_D, 0))
    join(parts, f'palm_{i}')

def banana(x, z, i):
    at = W(x, z); parts = [cyl(0.16, 1.3, at, 6, GRASS, 0.02, r2=0.12)]
    for k in range(6):
        ang = 2 * math.pi * k / 6 + rnd.uniform(-0.3, 0.3)
        bpy.ops.mesh.primitive_plane_add(size=1, location=at + Vector((math.cos(ang) * 0.8, math.sin(ang) * 0.8, 1.35)))
        lf = bpy.context.object
        lf.scale = (1.6, 0.55, 1)
        lf.rotation_euler = (0, math.radians(-25), ang)
        bpy.ops.object.transform_apply(rotation=True, scale=True)
        finish(lf, BANANA, 0.05)
        parts.append(lf)
    join(parts, f'banana_{i}')

def fire_square():
    sq = L['square']; parts = []
    fx, fz = L['fire']
    for k in range(11):
        a = 2 * math.pi * k / 11
        parts.append(ball(0.32, W(fx + math.cos(a) * 1.25, fz + math.sin(a) * 1.25, 0.12), STONE, 0, (1, 1, 0.6), jitter=0.04))
    for k in range(4):
        lg = cyl(0.11, 1.5, W(fx, fz, 0.18), 6, WOOD_D, 0.01)
        lg.rotation_euler = (math.radians(90), 0, math.radians(45 * k))
        parts.append(lg)
    parts.append(ball(0.45, W(fx, fz, 0.15), EMBER, 1, (1, 1, 0.35)))
    join(parts, 'firepit')
    for k in range(L['stools']):
        a = 2 * math.pi * k / L['stools'] + 0.2
        r = 4.2
        s = [cyl(0.32, 0.08, W(fx + math.cos(a) * r, fz + math.sin(a) * r, 0.42), 8, WOOD),
             cyl(0.08, 0.42, W(fx + math.cos(a) * r, fz + math.sin(a) * r), 6, WOOD_D)]
        join(s, f'stool_{k}')
    # a long bench by the north edge of the square
    join([box(3.2, 0.5, 0.12, W(0, -6.5, 0.48), WOOD), box(0.2, 0.4, 0.48, W(-1.3, -6.5), WOOD_D), box(0.2, 0.4, 0.48, W(1.3, -6.5), WOOD_D)], 'bench')

def creek_side():
    j = L['jetty']; parts = []
    (x0, z0), (x1, z1) = j['from'], j['to']
    n = int(abs(x1 - x0) / 0.45)
    for i in range(n):
        x = x0 + (x1 - x0) * i / n
        parts.append(box(0.4, j['w'], 0.1, W(x, z0, 0.05 + rnd.uniform(-0.03, 0.03)), WOOD, jitter=0.02))
    for i in range(0, n, 4):
        x = x0 + (x1 - x0) * i / n
        for side in (-1, 1):
            parts.append(cyl(0.14, 2.2, W(x, z0 + side * (j['w'] / 2 + 0.05), -1.9), 6, WOOD_D, 0.02))
    join(parts, 'jetty')
    for i, (cx, cz, rot) in enumerate(L['canoes']):
        hull = ball(1, W(cx, cz, -0.05), WOOD, 2, (3.2, 0.62, 0.5), flat=True)
        inner = ball(1, W(cx, cz, 0.09), WOOD_D, 2, (2.9, 0.48, 0.32))
        c = join([hull, inner], f'canoe_{i}')
        c.rotation_euler[2] = math.radians(rot)

def mother_things():
    x, z = L['people']['ekanem']['at']
    join([ball(0.38, W(x - 1.5, z - 1.4, 0.34), CLAY, 1, (1, 1, 0.9)), cyl(0.18, 0.18, W(x - 1.5, z - 1.4, 0.62), 8, CLAY)], 'pot_0')
    join([ball(0.3, W(x - 2.1, z - 0.8, 0.27), CLAY, 1, (1, 1, 0.9))], 'pot_1')
    join([cyl(0.5, 0.35, W(x - 0.9, z + 1.6), 10, BASKET, 0.02, r2=0.6)], 'basket_0')
    join([box(1.6, 0.7, 0.08, W(x - 2.6, z + 1.2, 0.55), WOOD), box(0.1, 0.1, 0.55, W(x - 3.3, z + 1.2), WOOD_D), box(0.1, 0.1, 0.55, W(x - 1.9, z + 1.2), WOOD_D)], 'drying_rack')

def export(path, names=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if names is None or o.name in names: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_materials='EXPORT',
                              export_vertex_color='ACTIVE')

# ---------------------------------------------------------------- village
ground()
for i, (x, z, r, f) in enumerate(L['huts']): hut(x, z, r, f, f'hut_{i}')
for i, (x, z, w, d, f) in enumerate(L['houses']): house(x, z, w, d, f, f'house_{i}')
compound()
for i, (x, z) in enumerate(L['palms']): palm(x, z, i)
for i, (x, z) in enumerate(L['bananas']): banana(x, z, i)
fire_square()
creek_side()
mother_things()
export(OUT / 'village.glb')

# ---------------------------------------------------------------- people
# Each person is an empty with parts named torso, head, armL/armR (pivot at the shoulder) and legL/legR
# (pivot at the hip), so the game can swing them to walk without a skeleton.
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS.clear()
SKIN = mat('skin', '#5a3320', 0.6); SKIN2 = mat('skin_ekanem', '#6a3d26', 0.6)
HAIR = mat('hair', '#1a110b', 0.9)

def pivot(o, p):
    bpy.context.scene.cursor.location = p
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return o

def person(name, skin, wrap, top=None, headtie=None, long_wrapper=False, h=1.0):
    root = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(root)
    hip, sh = 0.92 * h, 1.42 * h
    parts = {}
    for side, sx in (('L', 0.13), ('R', -0.13)):
        leg = cyl(0.085 * h, hip - 0.06, Vector((sx * h, 0, 0.06)), 8, skin, 0.0, r2=0.11 * h, flat=False)
        foot = box(0.12 * h, 0.24 * h, 0.07 * h, Vector((sx * h, -0.05 * h, 0)), skin)
        parts['leg' + side] = pivot(join([leg, foot], f'{name}_leg{side}'), Vector((sx * h, 0, hip)))
        arm = cyl(0.065 * h, 0.62 * h, Vector((sx * 2.05 * h, 0, sh - 0.66 * h)), 8, skin, 0.0, r2=0.075 * h, flat=False)
        hand = ball(0.07 * h, Vector((sx * 2.05 * h, 0, sh - 0.7 * h)), skin, 1, flat=False)
        parts['arm' + side] = pivot(join([arm, hand], f'{name}_arm{side}'), Vector((sx * 2.05 * h, 0, sh - 0.04 * h)))
    torso = [cyl(0.21 * h, sh - hip + 0.05, Vector((0, 0, hip - 0.02)), 10, top or skin, 0.0, r2=0.27 * h, flat=False),
             ball(0.24 * h, Vector((0, 0, sh - 0.02)), top or skin, 1, (1.15, 0.75, 0.45), flat=False),
             cyl(0.07 * h, 0.12 * h, Vector((0, 0, sh)), 8, skin, flat=False)]
    if long_wrapper:
        torso.append(cyl(0.34 * h, hip + 0.1, Vector((0, 0, 0.04)), 12, wrap, 0.01, r2=0.24 * h))
    else:
        torso.append(cyl(0.3 * h, 0.5 * h, Vector((0, 0, hip - 0.42 * h)), 12, wrap, 0.01, r2=0.23 * h))
    parts['torso'] = join(torso, f'{name}_torso')
    head = [ball(0.17 * h, Vector((0, 0, sh + 0.27 * h)), skin, 2, (0.92, 1.0, 1.1), flat=False)]
    if headtie:
        head.append(ball(0.2 * h, Vector((0, 0.02, sh + 0.38 * h)), headtie, 1, (1.15, 1.0, 0.8)))
        head.append(ball(0.12 * h, Vector((0, 0.12, sh + 0.5 * h)), headtie, 1, (1.5, 0.6, 0.6)))
    else:
        head.append(ball(0.172 * h, Vector((0, 0.015, sh + 0.32 * h)), HAIR, 2, (0.95, 1.0, 0.8), flat=False))
    head.append(ball(0.03 * h, Vector((0.065 * h, -0.15 * h, sh + 0.3 * h)), HAIR, 1))
    head.append(ball(0.03 * h, Vector((-0.065 * h, -0.15 * h, sh + 0.3 * h)), HAIR, 1))
    parts['head'] = pivot(join(head, f'{name}_head'), Vector((0, 0, sh + 0.08 * h)))
    if long_wrapper:  # her legs hide under the wrapper: shorten them to feet that peek out
        for s in ('L', 'R'): parts['leg' + s].scale = (1, 1, 0.25)
    for k, o in parts.items():
        o.parent = root
    return root

# the people face -y in Blender (= +z, south, toward the camera, in the game)
person('player', SKIN, mat('wrapper_blue', '#2c4d86'), h=1.0)
person('ekanem', SKIN2, mat('wrapper_green', '#2f7a4a'), top=mat('blouse', '#d8b24a'), headtie=mat('gele', '#d9672a'), long_wrapper=True, h=0.95)
export(OUT / 'people.glb')
print('wrote', OUT / 'village.glb', OUT / 'people.glb')
