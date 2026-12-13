"""Build Obio Utịn in 3D with Blender: the whole Chapter One village, laid out from the same map the 2D game
uses (data/world.json), turned into metres by data/world/village.json.

Run headless (no Blender window needed):
    pip install bpy==5.3.1        # Blender as a Python module
    python art-src/world/build_village.py
Writes assets/world/village.glb (loaded by src/world). Surfaces get real photo textures in the game
(src/world/look.js), picked by material name. Same seed, same village.
"""
import bpy, bmesh, json, math, random
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
L = json.loads((ROOT / 'data/world/village.json').read_text())
WJ = json.loads((ROOT / 'data/world.json').read_text())
SC, (OX, OY) = L['scale'], L['origin']

def M(px, py):
    """Map pixels to layout metres (x east, z south)."""
    return ((px - OX) * SC, (py - OY) * SC)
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
BAMBOO = mat('bamboo', '#c8a46a'); POT = mat('clay_pot', '#9a5232'); FISH = mat('fish', '#5a4632'); CASSAVA = mat('cassava', '#e8dcc0')
LEAF = mat('leaf', '#2f5a24'); LEAF_D = mat('leaf_dark', '#22461b'); CLOTH = mat('cloth', '#c9772a'); YAM = mat('yam', '#7a5a3a')

RIVER_Z = M(0, WJ['riverY'])[1]
PL = {k: M(v['x'], v['y']) for k, v in WJ['places'].items()}
PATHS = [[M(x, y) for x, y in line] for line in WJ['paths']]
PROPS = [dict(p, at=M(p['x'], p['y'])) for p in WJ['props']]
SQ = next(p['at'] for p in PROPS if p.get('id') == 'square_fire')
CLAYP = next(p['at'] for p in PROPS if p['sprite'] == 'clay_patch')
HALF_W, HALF_D = WJ['width'] * SC / 2 + 14, WJ['height'] * SC / 2 + 14


def seg_dist(x, z, pts):
    best = 1e9
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az
        t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - ax - t * dx, z - az - t * dz))
    return best


def height_at(x, z):
    h = 0.0
    edge = max(abs(x) - (HALF_W - 18), -(z + HALF_D - 18), 0)
    h += edge * 0.12
    if z > RIVER_Z - 2: h -= min(1.8, (z - (RIVER_Z - 2)) * 0.55)
    return h


def ground():
    # earth that rises a little toward the bush and slopes into the river in the south; colour painted per
    # vertex (sand square, paths, grass toward the bush and the forest, mud at the river, red clay at the bank)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=180, y_subdivisions=130, size=1)
    g = bpy.context.object
    g.scale = (HALF_W * 2, HALF_D * 2, 1)
    bpy.ops.object.transform_apply(scale=True)
    lin = lambda h: [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    earth, earth2, sand, path, grass, grass2, mudbank, clay = (lin(c) for c in (
        '#a35d34', '#8f4f2b', '#d8b98c', '#7d4425', '#6d8a38', '#4f7330', '#5e3b22', '#7d4425'))
    mix = lambda a, b, t: [a[i] + (b[i] - a[i]) * max(0.0, min(1.0, t)) for i in range(3)]
    forest_z = M(0, L['forest']['edgeY'])[1]
    cols = {}
    for v in g.data.vertices:
        x, z = v.co.x, -v.co.y
        v.co.z = height_at(x, z) + rnd.uniform(-0.03, 0.03)
        n1 = math.sin(x * 0.37 + z * 0.21) * 0.5 + math.sin(x * 0.11 - z * 0.29) * 0.5
        c = mix(earth, earth2, 0.5 + n1 * 0.5 + rnd.uniform(-0.15, 0.15))
        rim = max(abs(x) / (HALF_W - 12), -z / (HALF_D - 12), (x + 40) / 20 if z < -8 else 0)
        c = mix(c, grass, (rim - 0.78) * 4 + n1 * 0.4)
        c = mix(c, grass2, (forest_z + 2 - z) / 4 + rnd.uniform(-0.1, 0.1))
        c = mix(c, grass, (0.6 - abs(n1)) * 0.0 + ((-x - 30) / 6 if z > 4 else 0))  # the palm grove
        c = mix(c, sand, (6.6 - math.hypot(x - SQ[0], z - SQ[1])) / 1.4 + rnd.uniform(-0.06, 0.06))
        if z < RIVER_Z - 1:
            c = mix(c, path, (1.5 - min(seg_dist(x, z, p) for p in PATHS)) / 0.9)
        c = mix(c, mudbank, (z - (RIVER_Z - 2.6)) / 2.2)
        c = mix(c, clay, (3.2 - math.hypot(x - CLAYP[0], z - CLAYP[1])) / 1.2)
        cols[v.index] = c
    attr = g.data.color_attributes.new(name='Col', type='BYTE_COLOR', domain='POINT')
    for i, c in cols.items():
        attr.data[i].color = (*[max(0, min(1, k)) ** 2.2 for k in c], 1.0)
    finish(g, mat('ground_white', '#ffffff'), 0, False, 'ground')


def G(x, z, y=0.0):
    return W(x, z, height_at(x, z) + y)


drnd = random.Random(11)  # its own dice, so the rest of the village keeps its places


def rough(o, amt, cuts=3):
    """Subdivide and shake a mesh so thatch looks bundled, not machined."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        v.co += Vector((drnd.uniform(-1, 1), drnd.uniform(-1, 1), drnd.uniform(-1, 0.4))) * amt
    bm.to_mesh(o.data); bm.free()
    return o


def hip_roof(cx, cy, z0, w, d, rise, m, name='roof'):
    """A hipped roof over a w x d rectangle (Blender coords), eaves at z0, ridge rise above."""
    mesh = bpy.data.meshes.new(name)
    ridge = max(0.0, (w - d) / 2)
    vs = [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0), (-ridge, 0, rise), (ridge, 0, rise)]
    fs = [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)]
    mesh.from_pydata([(cx + a, cy + b, z0 + c) for a, b, c in vs], [], fs)
    o = bpy.data.objects.new(name, mesh); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    sol = o.modifiers.new('s', 'SOLIDIFY'); sol.thickness = 0.16
    o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    return finish(o, m, 0, True)


def hut(x, z, r, face, name, walls=MUD, roof=THATCH):
    """A Calabar village house: mud plinth, bamboo or mud walls between corner posts, a door and shuttered
    windows, a layered thatch roof with a deep front overhang on posts (the veranda) and a bench under it."""
    at = G(x, z); parts = []
    rnd_round = drnd.random() < 0.3
    bamboo = drnd.random() < 0.6
    h = 2.3
    if rnd_round:
        parts.append(cyl(r * 1.02, 0.4, at, 16, MUD_D, 0.03))
        if bamboo:
            parts.append(cyl(r, 0.9, at, 16, walls, 0.03)); parts.append(cyl(r * 0.99, h - 0.9, at + Vector((0, 0, 0.9)), 16, BAMBOO, 0.01))
        else:
            parts.append(cyl(r, h, at, 16, walls, 0.05))
        parts.append(box(0.95, 0.22, 1.85, at + Vector((0, -r * 0.97, 0)), DOOR))
        parts.append(box(1.2, 0.26, 0.12, at + Vector((0, -r * 0.98, 1.85)), WOOD_D))
        for k in range(8):  # veranda ring of posts
            a = k / 8 * 2 * math.pi
            parts.append(cyl(0.07, h - 0.25, at + Vector((math.cos(a) * r * 1.42, math.sin(a) * r * 1.42, 0)), 5, WOOD_D, 0.01))
        top = rough(cyl(r * 1.6, r * 1.05 + 0.6, at + Vector((0, 0, h - 0.35)), 18, roof, 0, r2=0.1), 0.05)
        low = rough(cyl(r * 1.66, 0.55, at + Vector((0, 0, h - 0.5)), 18, THATCH_D, 0, r2=r * 1.38), 0.08)
        parts += [top, low, cyl(0.25, 0.5, at + Vector((0, 0, h + r * 1.05)), 6, THATCH_D, 0.02, r2=0.05)]
        w_, d_ = 2 * r, 2 * r
    else:
        w_, d_ = r * 2.2, r * 1.6
        parts.append(box(w_ + 0.25, d_ + 0.25, 0.4, at, MUD_D, jitter=0.02))
        if bamboo:
            parts.append(box(w_, d_, 0.95, at, walls, jitter=0.02))
            parts.append(box(w_ - 0.04, d_ - 0.04, h - 0.95, at + Vector((0, 0, 0.95)), BAMBOO))
        else:
            parts.append(box(w_, d_, h, at, walls, jitter=0.03))
        for sx in (-1, 1):
            for sy in (-1, 1):
                parts.append(box(0.16, 0.16, h + 0.1, at + Vector((sx * w_ / 2, sy * d_ / 2, 0)), WOOD_D))
        front = -d_ / 2 - 0.02
        parts.append(box(0.95, 0.12, 1.9, at + Vector((0, front, 0.05)), DOOR))
        parts.append(box(1.2, 0.18, 0.14, at + Vector((0, front, 1.95)), WOOD_D))
        for wx in (-w_ * 0.3, w_ * 0.3):  # windows with shutters and sills
            parts.append(box(0.75, 0.1, 0.65, at + Vector((wx, front, 1.05)), DOOR))
            parts.append(box(0.9, 0.16, 0.08, at + Vector((wx, front, 1.0)), WOOD_D))
            parts.append(box(0.36, 0.06, 0.7, at + Vector((wx - 0.62, front - 0.06, 1.02)), WOOD, rot=0.25))
        parts.append(box(0.75, 0.1, 0.6, at + Vector((w_ / 2 + 0.02, 0, 1.1)), DOOR, rot=math.pi / 2))
        ov, vf = 0.7, 1.7  # overhang all round; more in front for the veranda
        roofw, roofd = w_ + 2 * ov, d_ + ov + vf
        cy = at.y + (ov - vf) / 2  # front is -y in Blender
        eave = at.z + h - 0.45
        parts.append(rough(hip_roof(at.x, cy, eave, roofw, roofd, 1.7, roof), 0.05, 4))
        lo = rough(hip_roof(at.x, cy, eave - 0.14, roofw + 0.25, roofd + 0.25, 0.42, THATCH_D), 0.09, 4)
        parts.append(lo)
        for k in range(4):  # veranda posts and a bench
            px = -w_ / 2 - ov * 0.6 + k * (w_ + ov * 1.2) / 3
            parts.append(cyl(0.08, eave - at.z, at + Vector((px, -d_ / 2 - vf + 0.35, 0)), 6, WOOD_D, 0.01))
        parts.append(box(2.2, 0.4, 0.08, at + Vector((-w_ * 0.25, -d_ / 2 - 0.55, 0.42)), WOOD))
        for bx in (-w_ * 0.25 - 0.9, -w_ * 0.25 + 0.9):
            parts.append(box(0.1, 0.3, 0.42, at + Vector((bx, -d_ / 2 - 0.55, 0)), WOOD_D))
    o = join(parts, name)
    # turn it to face its way round its own centre
    o.rotation_euler[2] = math.radians(face)
    bpy.ops.object.transform_apply(rotation=True)
    o['round'] = 1 if rnd_round else 0
    o['cx'], o['cz'], o['w'], o['d'], o['face'] = x, z, w_, d_, face
    return o


def pot(x, z, s, name):
    at = G(x, z)
    body = ball(0.36 * s, at + Vector((0, 0, 0.33 * s)), POT, 2, (1, 1, 0.92), flat=False)
    neck = cyl(0.15 * s, 0.16 * s, at + Vector((0, 0, 0.6 * s)), 10, POT, 0, r2=0.2 * s, flat=False)
    return join([body, neck], name)


def rack(x, z, rot, name, goods):
    at = G(x, z); parts = []
    for sx in (-0.85, 0.85):
        for sy in (-0.35, 0.35):
            parts.append(cyl(0.05, 1.05, at + Vector((sx, sy, 0)), 5, WOOD_D, 0.01))
    for k in range(7):
        parts.append(cyl(0.025, 1.8, at + Vector((-0.9, -0.33 + k * 0.11, 1.0)), 4, BAMBOO, 0.005))
        parts[-1].rotation_euler[1] = math.pi / 2
    for k in range(9):
        gx = -0.75 + k * 0.19
        if goods == 'fish':
            parts.append(ball(0.09, at + Vector((gx, drnd.uniform(-0.2, 0.2), 1.06)), FISH, 1, (2.6, 0.9, 0.35)))
        else:
            parts.append(ball(0.07, at + Vector((gx, drnd.uniform(-0.22, 0.22), 1.05)), CASSAVA, 1, (1.6, 1.2, 0.3)))
    o = join(parts, name)
    o.rotation_euler[2] = rot
    bpy.ops.object.transform_apply(rotation=False)
    return o


def clear_of(x, z, keep=1.8):
    """Not on a path, a spot people use, the river or another building."""
    if z > RIVER_Z - 2.5: return False
    if any(seg_dist(x, z, p) < keep for p in PATHS): return False
    if any(math.hypot(x - sx, z - sz) < 2.6 for sx, sz in SPOTS): return False
    if any(math.hypot(x - bx, z - bz) < br for bx, bz, br in BUILT): return False
    return True


def compound(x, z, r, hid, n):
    """A yard round a house: a stick fence round the back and sides, pots by the door, a drying rack."""
    parts, posts = [], []
    Rf = r * 1.55 + 2.4
    prev = None
    for k in range(29):
        t = math.radians(-25 + k * 230 / 28)
        px, pz = x + math.cos(t) * Rf * 1.15, z - math.sin(t) * Rf
        ok = clear_of(px, pz, 1.4)
        if ok:
            hgt = drnd.uniform(1.05, 1.3)
            parts.append(cyl(0.05, hgt, G(px, pz), 5, WOOD_D, 0.01))
            posts.append((px, pz))
            if prev:  # rails and sticks between this post and the last
                ax, az = prev
                mid = G((ax + px) / 2, (az + pz) / 2)
                L_ = math.hypot(px - ax, pz - az); ang = math.atan2(-(pz - az), px - ax)
                for ry in (0.35, 0.85):
                    rl = cyl(0.025, L_, mid + Vector((0, 0, ry)), 4, BAMBOO, 0.005)
                    rl.rotation_euler = (0, math.pi / 2, ang)
                    rl.location = mid + Vector((0, 0, ry))
                    parts.append(rl)
                for j in range(4):
                    f = (j + 0.5) / 4
                    sx, sz = ax + (px - ax) * f, az + (pz - az) * f
                    parts.append(cyl(0.025, drnd.uniform(0.9, 1.2), G(sx, sz), 4, BAMBOO, 0.01))
        prev = (px, pz) if ok else None
    if parts:
        o = join(parts, f'fence_{hid}')
        o['posts'] = [c for p in posts for c in p]
    # pots by the front corner
    fx, fz = x + r * 1.3 * (1 if n % 2 else -1), z + r * 1.1
    for k in range(drnd.randint(2, 4)):
        px, pz = fx + drnd.uniform(-0.7, 0.7), fz + drnd.uniform(-0.5, 0.5)
        if clear_of(px, pz, 1.2): pot(px, pz, drnd.uniform(0.7, 1.15), f'pot_{hid}_{k}')
    # a drying rack in the yard (fish near the river, cassava up the hill), or a mortar
    rx, rz = x - r * 1.6 * (1 if n % 2 else -1), z + r * 0.4
    if clear_of(rx, rz, 1.6):
        if n % 3 != 2:
            rack(rx, rz, drnd.uniform(-0.4, 0.4), f'drying_{hid}', 'fish' if z > 8 else 'cassava')
        else:
            join([cyl(0.28, 0.6, G(rx, rz), 10, WOOD, 0.01, r2=0.22), cyl(0.04, 1.4, G(rx + 0.1, rz, 0.4), 5, WOOD_D)], f'pot_mortar_{hid}')


def player_hut(x, z, r):
    """Your family hut in two states per part (walls, door, roof); the game shows the broken or the mended one."""
    at = G(x, z)
    h = r * 0.95
    # mended
    join([cyl(r, h, at, 14, MUD, 0.05), cyl(r * 1.01, 0.35, at, 14, MUD_D, 0.03)], 'player_hut_walls')
    join([box(0.95, 0.25, 1.75, at + W(0, r * 0.97) - W(0, 0), DOOR)], 'player_hut_door')
    join([cyl(r * 1.45, r * 1.15, at + Vector((0, 0, h - 0.15)), 16, THATCH, 0.09, r2=0.08),
          cyl(r * 1.47, 0.32, at + Vector((0, 0, h - 0.2)), 16, THATCH_D, 0.06, r2=r * 1.32),
          cyl(0.22, 0.45, at + Vector((0, 0, h + r * 1.0)), 6, THATCH_D, 0.02, r2=0.05)], 'player_hut_roof')
    # broken: cracked, lower walls with a gap, a door hanging off, a roof with holes and a sag
    w = cyl(r, h * 0.92, at, 14, MUD_D, 0.16)
    bm = bmesh.new(); bm.from_mesh(w.data)
    gone = [f for f in bm.faces if f.calc_center_median().x > r * 0.55 and f.calc_center_median().y < 0 and abs(f.normal.z) < 0.5]
    bmesh.ops.delete(bm, geom=gone[:2], context='FACES'); bm.to_mesh(w.data); bm.free()
    join([w, cyl(r * 1.01, 0.35, at, 14, MUD_D, 0.06)], 'player_hut_walls_broken')
    d = box(0.95, 0.12, 1.6, at + W(0.55, r * 1.05, 0.0) - W(0, 0), WOOD_D, rot=0.35)
    d.rotation_euler[1] = 0.32
    join([d], 'player_hut_door_broken')
    roof = cyl(r * 1.4, r * 1.0, at + Vector((0, 0, h * 0.92 - 0.15)), 12, THATCH_D, 0.22, r2=0.3)
    bm = bmesh.new(); bm.from_mesh(roof.data)
    holes = [f for i, f in enumerate(bm.faces) if i % 4 == 1 and abs(f.normal.z) < 0.95]
    bmesh.ops.delete(bm, geom=holes, context='FACES')
    for v in bm.verts:
        if v.co.x > 0: v.co.z -= 0.25 * (v.co.x / r)
    bm.to_mesh(roof.data); bm.free()
    for p in roof.data.polygons: p.use_smooth = False
    join([roof], 'player_hut_roof_broken')


def stall(x, z, name, goods):
    at = G(x, z); parts = []
    parts.append(box(2.6, 1.1, 0.08, at + Vector((0, 0, 0.82)), WOOD, jitter=0.02))
    for sx in (-1.15, 1.15):
        for sz in (-0.45, 0.45):
            parts.append(box(0.1, 0.1, 0.82, at + Vector((sx, sz, 0)), WOOD_D))
            parts.append(cyl(0.06, 2.3, at + Vector((sx * 1.1, sz * 1.6, 0)), 5, WOOD_D))
    roof = box(3.2, 2.2, 0.16, at + Vector((0, 0, 2.3)), THATCH, jitter=0.05)
    roof.rotation_euler[0] = 0.12
    parts.append(roof)
    for k in range(5):
        gx = -0.95 + k * 0.48
        if goods == 'food':
            parts.append(ball(0.17, at + Vector((gx, rnd.uniform(-0.25, 0.25), 1.0)), YAM, 1, (1.6, 0.8, 0.7), jitter=0.02))
        else:
            parts.append(cyl(0.2, 0.12, at + Vector((gx, 0, 0.9)), 10, BASKET, 0.01, r2=0.24))
    parts.append(box(2.6, 0.9, 0.02, at + Vector((0, 0.05, 0.9)), CLOTH))
    join(parts, name)


def palm(x, z, i):
    at = G(x, z); parts = []
    lean = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)).normalized() * 0.18
    p = at.copy(); r = 0.24
    for s in range(rnd.randint(6, 8)):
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
        for v in f.data.vertices:
            v.co += Vector((math.cos(ang), math.sin(ang), 0)) * 1.6
            v.co.z -= (v.co - top).length ** 2 * 0.05
        finish(f, FROND if k % 2 else FROND_D, 0.04)
        parts.append(f)
    parts.append(ball(0.35, top, WOOD_D, 0))
    join(parts, f'palm_{i}')


def tree(x, z, i, big=1.0):
    """A broadleaf bush tree: a trunk and a few lumpy canopies."""
    at = G(x, z); parts = []
    h = rnd.uniform(3.2, 5.0) * big
    parts.append(cyl(0.28 * big, h, at, 7, TRUNK, 0.04, r2=0.18 * big))
    for k in range(rnd.randint(3, 5)):
        off = Vector((rnd.uniform(-1.2, 1.2), rnd.uniform(-1.2, 1.2), rnd.uniform(-0.4, 0.8))) * big
        parts.append(ball(rnd.uniform(1.3, 2.0) * big, at + Vector((0, 0, h)) + off, LEAF if k % 2 else LEAF_D, 1,
                          (1, 1, rnd.uniform(0.65, 0.85)), jitter=0.18 * big))
    join(parts, f'tree_{i}')


def bush(x, z, i):
    at = G(x, z)
    join([ball(rnd.uniform(0.6, 1.0), at + Vector((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), 0.4)), LEAF if k else LEAF_D, 1,
               (1, 1, 0.7), jitter=0.12) for k in range(3)], f'bush_{i}')


def banana(x, z, i):
    at = G(x, z); parts = [cyl(0.16, 1.3, at, 6, GRASS, 0.02, r2=0.12)]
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


def firepit(x, z, name, r=1.25, stones=11, ember=True):
    parts = []
    for k in range(stones):
        a = 2 * math.pi * k / stones
        parts.append(ball(0.32 * r / 1.25, G(x + math.cos(a) * r, z + math.sin(a) * r, 0.12), STONE, 0, (1, 1, 0.6), jitter=0.04))
    for k in range(4):
        lg = cyl(0.11, 1.5 * r / 1.25, G(x, z, 0.18), 6, WOOD_D, 0.01)
        lg.rotation_euler = (math.radians(90), 0, math.radians(45 * k))
        parts.append(lg)
    if ember: parts.append(ball(0.45 * r / 1.25, G(x, z, 0.15), EMBER, 1, (1, 1, 0.35)))
    join(parts, name)


def square():
    fx, fz = SQ
    firepit(fx, fz, 'firepit')
    for k in range(L['stools']):
        a = 2 * math.pi * k / L['stools'] + 0.2
        r = 4.2
        join([cyl(0.32, 0.08, G(fx + math.cos(a) * r, fz + math.sin(a) * r, 0.42), 8, WOOD),
              cyl(0.08, 0.42, G(fx + math.cos(a) * r, fz + math.sin(a) * r), 6, WOOD_D)], f'stool_{k}')
    join([box(3.2, 0.5, 0.12, G(fx, fz - 6.0, 0.48), WOOD), box(0.2, 0.4, 0.48, G(fx - 1.3, fz - 6.0), WOOD_D),
          box(0.2, 0.4, 0.48, G(fx + 1.3, fz - 6.0), WOOD_D)], 'bench')


def hearth(x, z):
    parts = [ball(0.22, G(x + math.cos(a) * 0.42, z + math.sin(a) * 0.42, 0.12), STONE, 0, (1, 1, 1.2), jitter=0.03)
             for a in (0.3, 2.4, 4.4)]
    parts += [ball(0.36, G(x, z, 0.5), CLAY, 1, (1, 1, 0.8)), cyl(0.2, 0.12, G(x, z, 0.72), 8, CLAY)]
    join(parts, 'hearth')


def dock(x, z0):
    w, length = 2.2, L['dockLength']; parts = []
    n = int(length / 0.45)
    for i in range(n):
        parts.append(box(w, 0.4, 0.1, W(x, z0 + i * 0.45, 0.05 + rnd.uniform(-0.03, 0.03)), WOOD, jitter=0.02))
    for i in range(0, n, 4):
        for side in (-1, 1):
            parts.append(cyl(0.14, 2.4, W(x + side * (w / 2 + 0.05), z0 + i * 0.45, -2.1), 6, WOOD_D, 0.02))
    join(parts, 'dock')


def canoe(x, z, rot, name):
    hull = ball(1, W(x, z, -0.85), WOOD, 2, (3.2, 0.62, 0.5), flat=True)
    inner = ball(1, W(x, z, -0.71), WOOD_D, 2, (2.9, 0.48, 0.32))
    c = join([hull, inner], name)
    c.rotation_euler[2] = math.radians(rot)


def woodpile(x, z):
    parts = []
    for row in range(3):
        for k in range(4 - row):
            lg = cyl(0.13, 1.5, G(x - 0.6 + k * 0.3 + row * 0.15, z, 0.13 + row * 0.24), 7, WOOD_D if (k + row) % 2 else TRUNK, 0.01)
            lg.rotation_euler = (math.radians(90), 0, 0)
            parts.append(lg)
    join(parts, 'woodpile')


def clay_bank(x, z):
    parts = [ball(0.5, G(x + dx, z + dz, -0.15), CLAY, 1, (1.4, 1, 0.4), jitter=0.08) for dx, dz in ((-1.2, 0.4), (0.8, -0.3), (0.2, 1.0))]
    parts += [cyl(0.4, 0.45, G(x + 1.8, z - 0.9), 10, BASKET, 0.02, r2=0.48)]
    join(parts, 'clay_bank')


def mother_things(x, z):
    pot(x - 1.5, z + 0.4, 1.05, 'pot_0')
    pot(x - 2.1, z + 1.0, 0.85, 'pot_1')
    join([cyl(0.5, 0.35, G(x + 1.6, z + 0.6), 10, BASKET, 0.02, r2=0.6)], 'basket_0')
    join([box(1.6, 0.7, 0.08, G(x + 2.6, z - 0.4, 0.55), WOOD), box(0.1, 0.1, 0.55, G(x + 1.9, z - 0.4), WOOD_D),
          box(0.1, 0.1, 0.55, G(x + 3.3, z - 0.4), WOOD_D)], 'drying_rack')


def export(path):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_materials='EXPORT', export_extras=True,
                              export_vertex_color='ACTIVE')


# ---------------------------------------------------------------- the village
ground()
R = L['radius']
SPOTS = [M(p['x'], p['y']) for p in WJ['spots']] + list(PL.values())
BUILT = []
for b in WJ['buildings']:
    x, z = M(b['x'], b['y'] + L['buildingDrop'])
    rr = R.get(b['kind'], 2)
    BUILT.append((x, z, rr * 1.9 if b['kind'] != 'stall' else 2.4))
for n, b in enumerate(WJ['buildings']):
    x, z = M(b['x'], b['y'] + L['buildingDrop'])
    if b['kind'] == 'player_hut': player_hut(x, z, R['player_hut'])
    elif b['kind'] == 'stall': stall(x, z, f"stall_{b['id']}", 'food' if b['id'] == 'market_a' else 'mats')
    else:
        face = rnd.uniform(-12, 12)
        hut(x, z, R[b['kind']], face, f"hut_{b['id']}")
    if b['kind'] != 'stall': compound(x, z, R[b['kind']], b['id'], n)
pi = ti = bi = 0
for p in PROPS:
    x, z = p['at']
    s = p['sprite']
    if s == 'palm': palm(x, z, pi); pi += 1
    elif s == 'tree': tree(x, z, ti, 1.2); ti += 1
    elif s == 'bush': bush(x, z, bi); bi += 1
    elif s == 'firepit': square()
    elif s == 'hearth': hearth(x, z)
    elif s == 'dock': dock(x, z)
    elif s == 'clay_patch': clay_bank(x, z)
    elif s == 'woodpile': woodpile(x, z)
    elif s == 'canoe_moored': canoe(x, z, 8, 'canoe_moored')
# the forest edge in the north and north-west, the palm grove in the west, scrub around the rim
fz = M(0, L['forest']['edgeY'])[1]
for k in range(L['forest']['count']):
    x = rnd.uniform(-HALF_W + 4, HALF_W - 4)
    z = rnd.uniform(-HALF_D + 3, fz - 3) - (0 if x < 0 else rnd.uniform(2, 6))
    if math.hypot(x - SQ[0], z - SQ[1]) < 12: continue
    tree(x, z, ti, rnd.uniform(0.9, 1.4)); ti += 1
gx, gz = PL['palm_grove']
for k in range(8):
    palm(gx - 3 + rnd.uniform(-6, 3), gz + rnd.uniform(-7, 5), pi); pi += 1
for k in range(L['bushes']):
    a = rnd.uniform(0, 2 * math.pi)
    x, z = math.cos(a) * (HALF_W - rnd.uniform(6, 12)), math.sin(a) * (HALF_D - rnd.uniform(6, 12))
    if z > RIVER_Z - 4: continue
    bush(x, z, bi); bi += 1
for i, (x, z) in enumerate([M(860, 700), M(1180, 760), M(600, 640), M(1500, 760)]): banana(x, z, i)
mother_things(*PL['mother_compound'])
canoe(*M(WJ['canoeLanding']['x'] - 90, WJ['canoeLanding']['y'] + 40), -6, 'canoe_1')
export(OUT / 'village.glb')
print('trees', ti, 'palms', pi, 'bushes', bi, 'river z', RIVER_Z)
