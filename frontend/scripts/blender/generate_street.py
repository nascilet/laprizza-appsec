"""A rua vista das janelas da cozinha (VIS05), feita no Blender.

  street.glb  o quarteirão em frente à parede das janelas, à escala: passeio,
              estrada com passadeira, lancis, pilaretes e candeeiros, passeio
              do outro lado e uma fila de prédios de 3 a 6 andares (rés-do-chão
              de lojas em cantaria, janelas recuadas com caixilho e persianas,
              varandas com gradeamento, cornijas). A luz de um dia encoberto
              fica gravada numa textura (Cycles): o viewer desenha-o sem luzes
              e só o tinge com a luz da janela. Objetos: "block" (prédios,
              luz gravada), "plain" (metal fino, cores lisas), "ground"
              (calçada e estrada em textura repetida) e "lights" (materiais
              "lit-*": o que se acende à noite).

Texturas de origem em scripts/blender/textures/street (ambientCG e Poly Haven,
CC0; ver public/textures/street/CREDITS.md).

Uso (a partir de frontend/):
  blender --background --python scripts/blender/generate_street.py
  blender --background --python scripts/blender/generate_street.py -- preview

Medidas reais em metros, Z para cima, como a cozinha: a face de fora da
parede das janelas fica em y = 0 e a rua para -y.
"""

import math
import os
import random
import sys
import tempfile

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'textures', 'street')
MODEL = os.path.join(HERE, '..', '..', 'public', 'models', 'street', 'street.glb')
OUT = tempfile.mkdtemp(prefix='street-')
MODE = 'preview' if 'preview' in sys.argv[1:] else 'bake'
# The light baked into one 4096 px texture, about 1.5 cm a pixel on the
# facades.
BAKE_SIZE, BAKE_SAMPLES = 4096, 128

PAVEMENT, ROAD, FAR_PAVEMENT = 3.5, 7.5, 3.5
ROAD_FROM = -PAVEMENT
ROAD_TO = ROAD_FROM - ROAD
FACADE = ROAD_TO - FAR_PAVEMENT
KERB = 0.15
UNDER_WALL = 0.06
REACH = 50
GROUND_FLOOR, FLOOR = 4.2, 3.1

random.seed(7)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# --- materials ---------------------------------------------------------------

def image(name):
    path = os.path.join(TEX, name + '.jpg')
    return bpy.data.images.get(name + '.jpg') or bpy.data.images.load(path)


def material(name, colour=(1, 1, 1), texture=None, tile=1.0, rough=0.9, emit=None):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Base Color'].default_value = (*colour, 1)
    if texture:
        coords = nodes.new('ShaderNodeTexCoord')
        mapping = nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (1 / tile,) * 3
        img = nodes.new('ShaderNodeTexImage')
        img.image = image(texture)
        img.projection = 'BOX'
        img.projection_blend = 0.15
        tint = nodes.new('ShaderNodeMix')
        tint.data_type = 'RGBA'
        tint.blend_type = 'MULTIPLY'
        tint.inputs['Factor'].default_value = 1
        tint.inputs[7].default_value = (*colour, 1)
        links.new(coords.outputs['Object'], mapping.inputs['Vector'])
        links.new(mapping.outputs['Vector'], img.inputs['Vector'])
        links.new(img.outputs['Color'], tint.inputs[6])
        links.new(tint.outputs[2], bsdf.inputs['Base Color'])
    if emit:
        bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
        bsdf.inputs['Emission Color'].default_value = (*emit, 1)
        bsdf.inputs['Emission Strength'].default_value = 1
    return m


def plaster(colour):
    key = 'plaster-%.2f-%.2f-%.2f' % colour
    return material(key, colour, 'Plaster001', 2.0)


PLASTERS = [(1.0, 0.86, 0.62), (0.98, 0.68, 0.36), (0.92, 0.56, 0.44), (0.66, 0.78, 0.86),
            (1.0, 0.98, 0.92), (0.72, 0.8, 0.6), (0.98, 0.82, 0.4), (0.86, 0.5, 0.42)]
BRICK = material('brick', (1, 1, 1), 'Bricks105', 2.4)
STONE = material('stone', (1.0, 0.98, 0.94), 'Granite002A', 1.5)
CONCRETE = material('concrete', (0.9, 0.9, 0.9), 'Concrete034', 2.0)
FRAMES = [material('frame-white', (0.85, 0.85, 0.83)), material('frame-green', (0.08, 0.16, 0.11)),
          material('frame-brown', (0.18, 0.1, 0.06)), material('frame-grey', (0.25, 0.26, 0.27))]
GLASS = [material('glass-%d' % i, (c, c * 1.05, c * 1.15), rough=0.15) for i, c in enumerate((0.03, 0.05, 0.08))]
CURTAINS = [material('curtain-%d' % i, c) for i, c in enumerate(((0.75, 0.7, 0.6), (0.6, 0.62, 0.62), (0.7, 0.55, 0.45)))]
SHUTTER = [material('shutter-%d' % i, c) for i, c in enumerate(((0.78, 0.77, 0.74), (0.55, 0.5, 0.45)))]
SHOP = [material('shop-%d' % i, c, rough=0.2) for i, c in enumerate(((0.06, 0.06, 0.06), (0.1, 0.08, 0.06), (0.05, 0.07, 0.09)))]
SIGNS = [material('sign-%d' % i, c) for i, c in enumerate(((0.55, 0.08, 0.07), (0.08, 0.2, 0.35), (0.12, 0.3, 0.16), (0.15, 0.15, 0.15)))]
AWNINGS = [material('awning-%d' % i, c) for i, c in enumerate(((0.5, 0.1, 0.08), (0.1, 0.3, 0.2), (0.6, 0.5, 0.3)))]
METAL = material('metal', (0.035, 0.037, 0.04), rough=0.5)
# Lit at night (their emission is the colour of the light): rooms, shops,
# lamps, and the light of the lamps on the ground.
ROOMS = [material('lit-warm', emit=(0.75, 0.38, 0.13)), material('lit-soft', emit=(0.42, 0.22, 0.08)),
         material('lit-cool', emit=(0.3, 0.34, 0.42)), material('lit-dim', emit=(0.2, 0.11, 0.04))]
SHOP_LIT = [material('lit-shop', emit=(0.36, 0.27, 0.15)), material('lit-shop-warm', emit=(0.34, 0.18, 0.06))]
LAMP_LIT = material('lit-lamp', emit=(1.0, 0.72, 0.4))
POOL_LIT = material('lit-pool', emit=(1, 1, 1))
ROAD_MAT = material('road', (1, 1, 1))
PAVING_MAT = material('paving', (1, 1, 1))
KERB_MAT = material('kerb', (1, 1, 1))
PAINT = material('paint', (0.85, 0.85, 0.82))

# --- geometry ----------------------------------------------------------------


class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def quad(self, corners, mat, tile=None):
        face = self.bm.faces.new([self.bm.verts.new(c) for c in corners])
        face.material_index = self.slot(mat)
        if tile:
            for loop in face.loops:
                loop[self.uv].uv = (loop.vert.co.x / tile[0], loop.vert.co.y / tile[1])
        return face

    # An axis-aligned rectangle facing +axis (sign 1) or -axis.
    def rect(self, axis, sign, at, a0, a1, b0, b1, mat, tile=None):
        def point(a, b):
            p = [0, 0, 0]
            p[axis] = at
            p[(axis + 1) % 3] = a
            p[(axis + 2) % 3] = b
            return p
        corners = [point(a0, b0), point(a1, b0), point(a1, b1), point(a0, b1)]
        if sign < 0:
            corners.reverse()
        return self.quad(corners, mat, tile)

    # skip: faces left out, as '+x', '-y', ... (hidden ones).
    def box(self, x0, x1, y0, y1, z0, z1, mat, skip=()):
        lo, hi = (x0, y0, z0), (x1, y1, z1)
        for axis, name in enumerate('xyz'):
            a, b = (axis + 1) % 3, (axis + 2) % 3
            if '+' + name not in skip:
                self.rect(axis, 1, hi[axis], lo[a], hi[a], lo[b], hi[b], mat)
            if '-' + name not in skip:
                self.rect(axis, -1, lo[axis], lo[a], hi[a], lo[b], hi[b], mat)

    def cylinder(self, x, y, z0, z1, r, mat, sides=8):
        for i in range(sides):
            t0, t1 = 2 * math.pi * i / sides, 2 * math.pi * (i + 1) / sides
            p0 = (x + r * math.cos(t0), y + r * math.sin(t0))
            p1 = (x + r * math.cos(t1), y + r * math.sin(t1))
            self.quad([(*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1)], mat)

    def finish(self):
        # Pieces that meet become one surface (fewer, larger islands to bake).
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.mats:
            mesh.materials.append(m)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


block, plain, ground, lights = Builder('block'), Builder('plain'), Builder('ground'), Builder('lights')


def lit_pane(x0, x1, z0, z1, y):
    lights.rect(1, 1, y, z0, z1, x0, x1, random.choice(ROOMS))


def window(b, y, x0, x1, z0, z1, wall, style, door=False):
    """An opening in the facade at y (facing +y), recessed, with frame and glass."""
    depth = 0.2
    back = y - depth
    # Reveals.
    b.rect(0, 1, x0, back, y, z0, z1, wall)
    b.rect(0, -1, x1, back, y, z0, z1, wall)
    b.rect(2, -1, z1, x0, x1, back, y, wall)
    b.rect(2, 1, z0, x0, x1, back, y, wall)
    # Stone surround and sill.
    if style['surround']:
        s = 0.12
        b.box(x0 - s, x0, y, y + 0.03, z0, z1, STONE, skip=('-y', '+z'))
        b.box(x1, x1 + s, y, y + 0.03, z0, z1, STONE, skip=('-y', '+z'))
        b.box(x0 - s, x1 + s, y, y + 0.03, z1, z1 + s, STONE, skip=('-y',))
    if not door:
        b.box(x0 - 0.08, x1 + 0.08, y, y + 0.07, z0 - 0.07, z0, STONE, skip=('-y',))
    # Glass, frame, mullion and transom.
    glass_y = back + 0.06
    pane = random.choice(GLASS) if random.random() < 0.7 else random.choice(CURTAINS)
    b.rect(1, 1, glass_y, z0, z1, x0, x1, pane)
    f, frame = 0.06, style['frame']
    for bx in ((x0, x0 + f), (x1 - f, x1), ((x0 + x1) / 2 - f / 2, (x0 + x1) / 2 + f / 2)):
        b.box(bx[0], bx[1], glass_y, glass_y + 0.05, z0, z1, frame, skip=('-y', '+z', '-z'))
    transom = z1 - (z1 - z0) * 0.25
    for bz in ((z0, z0 + f), (z1 - f, z1), (transom - f / 2, transom + f / 2)):
        b.box(x0, x1, glass_y, glass_y + 0.05, bz[0], bz[1], frame, skip=('-y', '+x', '-x'))
    # A roller shutter part way down, on many Portuguese windows.
    if style['shutters'] and random.random() < 0.55:
        down = z1 - (z1 - z0) * random.choice((0.15, 0.3, 0.5, 0.9))
        b.box(x0, x1, glass_y + 0.05, glass_y + 0.07, down, z1, style['shutter'], skip=('-y', '+z'))
        lit_from = down
    else:
        lit_from = z1
    if random.random() < 0.4 and lit_from - z0 > 0.3:
        lit_pane(x0 + f, x1 - f, z0 + f, lit_from - 0.02, glass_y + 0.08)


def balcony(x0, x1, y, z):
    block.box(x0, x1, y, y + 0.9, z - 0.15, z, CONCRETE, skip=('-y',))
    rail_top = z + 1.0
    for (a0, a1, b0, b1) in ((x0, x1, y + 0.86, y + 0.9), (x0, x0 + 0.04, y, y + 0.9), (x1 - 0.04, x1, y, y + 0.9)):
        plain.box(a0, a1, b0, b1, rail_top - 0.05, rail_top, METAL, skip=('-z',))
    n = int((x1 - x0) / 0.12)
    for i in range(1, n):
        x = x0 + i * (x1 - x0) / n
        plain.box(x - 0.01, x + 0.01, y + 0.87, y + 0.89, z, rail_top, METAL, skip=('+z', '-z'))
    n = int(0.9 / 0.12)
    for side in (x0 + 0.01, x1 - 0.01):
        for i in range(1, n):
            yy = y + i * 0.9 / n
            plain.box(side - 0.01, side + 0.01, yy - 0.01, yy + 0.01, z, rail_top, METAL, skip=('+z', '-z'))


def building(x0, x1):
    bays = max(2, round((x1 - x0 - 0.8) / random.uniform(2.6, 3.2)))
    floors = random.randint(3, 6)
    y = FACADE + random.choice((0, 0, -0.25, 0.2))
    style = {
        'wall': BRICK if random.random() < 0.15 else plaster(random.choice(PLASTERS)),
        'frame': random.choice(FRAMES),
        'surround': random.random() < 0.7,
        'shutters': random.random() < 0.7,
        'shutter': random.choice(SHUTTER),
        'balconies': random.choice(('none', 'all', 'first', 'alternate')),
    }
    wall = style['wall']
    top = GROUND_FLOOR + floors * FLOOR
    edge = 0.4
    bay = (x1 - x0 - 2 * edge) / bays

    # Sides, seen past a neighbour set back or lower.
    block.rect(0, -1, x0, y - 4, y, 0, top + 0.6, wall)
    block.rect(0, 1, x1, y - 4, y, 0, top + 0.6, wall)

    # Ground floor: stone, shop fronts and doors, a band above.
    shop_style = dict(style, surround=False, shutters=False)
    block.rect(1, 1, y, 0, GROUND_FLOOR, x0, x0 + edge, STONE)
    block.rect(1, 1, y, 0, GROUND_FLOOR, x1 - edge, x1, STONE)
    sign = random.choice(SIGNS)
    for i in range(bays):
        bx0, bx1 = x0 + edge + i * bay, x0 + edge + (i + 1) * bay
        ox0, ox1, oz1 = bx0 + 0.35, bx1 - 0.35, 3.0
        oz0 = 0 if i % 2 == 0 else 0.5
        block.rect(1, 1, y, oz1, GROUND_FLOOR, bx0, bx1, STONE)
        block.rect(1, 1, y, 0, oz1, bx0, ox0, STONE)
        block.rect(1, 1, y, 0, oz1, ox1, bx1, STONE)
        if oz0 > 0:
            block.rect(1, 1, y, 0, oz0, ox0, ox1, STONE)
        back = y - 0.25
        block.rect(0, 1, ox0, back, y, oz0, oz1, STONE)
        block.rect(0, -1, ox1, back, y, oz0, oz1, STONE)
        block.rect(2, -1, oz1, ox0, ox1, back, y, STONE)
        if oz0 > 0:
            block.rect(2, 1, oz0, ox0, ox1, back, y, STONE)
        shop = random.choice(SHOP)
        block.rect(1, 1, back, oz0, oz1, ox0, ox1, shop)
        f, frame = 0.07, style['frame']
        for bx in ((ox0, ox0 + f), (ox1 - f, ox1)):
            block.box(bx[0], bx[1], back, back + 0.06, oz0, oz1, frame, skip=('-y', '+z', '-z'))
        for bz in ((oz1 - f, oz1), (2.4, 2.4 + f)):
            block.box(ox0, ox1, back, back + 0.06, bz[0], bz[1], frame, skip=('-y', '+x', '-x'))
        if random.random() < 0.7:
            lights.rect(1, 1, back + 0.08, oz0 + 0.05, 2.38, ox0 + f, ox1 - f, random.choice(SHOP_LIT))
    if random.random() < 0.6:
        block.box(x0 + edge, x1 - edge, y, y + 0.08, 3.25, 3.85, sign, skip=('-y',))
    if random.random() < 0.35:
        cloth = random.choice(AWNINGS)
        out = 1.1
        block.quad([(x0 + edge, y, 3.2), (x1 - edge, y, 3.2), (x1 - edge, y + out, 2.6), (x0 + edge, y + out, 2.6)], cloth)
        block.quad([(x0 + edge, y + out, 2.6), (x1 - edge, y + out, 2.6), (x1 - edge, y, 3.2), (x0 + edge, y, 3.2)], cloth)
        block.rect(1, 1, y + out, 2.35, 2.6, x0 + edge, x1 - edge, cloth)
    block.box(x0, x1, y, y + 0.12, GROUND_FLOOR - 0.1, GROUND_FLOOR + 0.15, STONE, skip=('-y',))

    # Upper floors.
    for floor in range(floors):
        z0 = GROUND_FLOOR + floor * FLOOR
        block.rect(1, 1, y, z0, z0 + FLOOR, x0, x0 + edge, wall)
        block.rect(1, 1, y, z0, z0 + FLOOR, x1 - edge, x1, wall)
        has_balcony = {'none': False, 'all': True, 'first': floor == 0, 'alternate': floor % 2 == 0}[style['balconies']]
        for i in range(bays):
            bx0, bx1 = x0 + edge + i * bay, x0 + edge + (i + 1) * bay
            w = min(1.25, bay - 1.0)
            wx0, wx1 = (bx0 + bx1) / 2 - w / 2, (bx0 + bx1) / 2 + w / 2
            sill = z0 + (0.05 if has_balcony else 0.9)
            head = z0 + 2.45
            block.rect(1, 1, y, z0, sill, bx0, bx1, wall)
            block.rect(1, 1, y, head, z0 + FLOOR, bx0, bx1, wall)
            block.rect(1, 1, y, sill, head, bx0, wx0, wall)
            block.rect(1, 1, y, sill, head, wx1, bx1, wall)
            window(block, y, wx0, wx1, sill, head, wall, style, door=has_balcony)
            if has_balcony:
                balcony(wx0 - 0.35, wx1 + 0.35, y, z0)

    # Cornice and parapet.
    block.box(x0, x1, y, y + 0.35, top, top + 0.3, STONE, skip=('-y', '+z'))
    block.rect(1, 1, y, top + 0.3, top + 0.9, x0, x1, wall)


x = -REACH
while x < REACH:
    width = random.uniform(8, 15)
    building(x, x + width)
    x += width

# --- the street -------------------------------------------------------------

L = REACH + 5
# Pavements (top at 0), road (at -KERB), kerb faces.
# Up to under the wall (half its 0.12 m), never into the kitchen.
ground.rect(2, 1, 0, -L, L, ROAD_FROM, UNDER_WALL, PAVING_MAT, tile=(3.5, 3.5))
ground.rect(2, 1, 0, -L, L, FACADE - 6, ROAD_TO, PAVING_MAT, tile=(3.5, 3.5))
road = ground.rect(2, 1, -KERB, -L, L, ROAD_TO, ROAD_FROM, ROAD_MAT)
uv = ground.uv
for loop in road.loops:
    # The texture is one road wide with its lanes running along v.
    loop[uv].uv = ((loop.vert.co.y - ROAD_TO) / ROAD, loop.vert.co.x / ROAD)
for edge, sign in ((ROAD_FROM, -1), (ROAD_TO, 1)):
    ground.rect(1, sign, edge, -KERB, 0, -L, L, KERB_MAT, tile=(1.0, 1.0))
    top0, top1 = (edge - 0.0, edge + 0.25) if sign < 0 else (edge - 0.25, edge)
    ground.rect(2, 1, 0.002, -L, L, top0, top1, KERB_MAT, tile=(1.0, 1.0))
# A zebra crossing.
for i in range(8):
    zx = 9 + i * 1.0
    ground.rect(2, 1, -KERB + 0.004, zx, zx + 0.5, ROAD_TO + 0.4, ROAD_FROM - 0.4, PAINT)

def pool_texture(colour, size=128):
    """The light of a lamp on the ground: its colour, fading out from the middle."""
    img = bpy.data.images.new('lamp-pool', size, size)
    pixels = []
    for j in range(size):
        for i in range(size):
            r = math.hypot((i + 0.5) / size * 2 - 1, (j + 0.5) / size * 2 - 1)
            fall = max(0.0, 1 - r) ** 2
            pixels += [(c * fall) ** (1 / 2.2) for c in colour] + [1]
    img.pixels = pixels
    img.filepath_raw = os.path.join(OUT, 'lamp-pool.png')
    img.file_format = 'PNG'
    img.save()
    return img


def pool(cx, cy, radius=5.0):
    """The lamp's light on the pavements and the road."""
    for (y0, y1, z) in ((ROAD_FROM, UNDER_WALL, 0.012), (ROAD_TO, ROAD_FROM, -KERB + 0.012), (FACADE, ROAD_TO, 0.012)):
        y0, y1 = max(y0, cy - radius), min(y1, cy + radius)
        if y1 <= y0:
            continue
        face = lights.rect(2, 1, z, cx - radius, cx + radius, y0, y1, POOL_LIT)
        for loop in face.loops:
            loop[lights.uv].uv = ((loop.vert.co.x - cx) / (2 * radius) + 0.5, (loop.vert.co.y - cy) / (2 * radius) + 0.5)


# Street lamps by the kerb, bollards between.
for lx in range(-REACH + 6, REACH, 16):
    ly = ROAD_FROM + 0.45
    plain.cylinder(lx, ly, 0, 5.0, 0.07, METAL)
    plain.box(lx - 0.04, lx + 0.04, ly - 1.0, ly, 4.9, 5.0, METAL, skip=('-z',))
    plain.box(lx - 0.18, lx + 0.18, ly - 1.25, ly - 0.85, 4.8, 4.95, METAL)
    lights.rect(2, -1, 4.795, lx - 0.16, lx + 0.16, ly - 1.23, ly - 0.87, LAMP_LIT)
    pool(lx, ly - 1.05)
for bx in range(-REACH, REACH, 3):
    if (bx - (-REACH + 6)) % 16:
        for y in (ROAD_FROM + 0.35, ROAD_TO - 0.35):
            plain.cylinder(bx, y, 0, 0.9, 0.06, METAL, sides=6)

objects = [b.finish() for b in (block, plain, ground, lights)]
glow = POOL_LIT.node_tree.nodes.new('ShaderNodeTexImage')
glow.image = pool_texture((0.55, 0.32, 0.12))
POOL_LIT.node_tree.links.new(glow.outputs['Color'], POOL_LIT.node_tree.nodes['Principled BSDF'].inputs['Emission Color'])
textures = {'road': ('road', ROAD_MAT), 'sidewalk': ('sidewalk', PAVING_MAT), 'Granite002A': ('kerb', KERB_MAT)}
for tex, (_, mat) in textures.items():
    nodes = mat.node_tree.nodes
    img = nodes.new('ShaderNodeTexImage')
    img.image = image(tex)
    mat.node_tree.links.new(img.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])

# --- light: the overcast sky ----------------------------------------------

scene = bpy.context.scene
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
env = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
env.image = image('sky-cloudy')
# The overcast photo is bluish: lit by it as neutral daylight; tinted per
# weather in the kitchen.
grey = world.node_tree.nodes.new('ShaderNodeHueSaturation')
grey.inputs['Saturation'].default_value = 0.2
world.node_tree.links.new(env.outputs['Color'], grey.inputs['Color'])
world.node_tree.links.new(grey.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.6
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.view_settings.view_transform = 'Standard'

if MODE == 'preview':
    cam = bpy.data.cameras.new('cam')
    cam.lens = 22
    camera = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location = (1.0, 3.0, 1.6)
    camera.rotation_euler = (math.radians(95), 0, math.radians(180))
    bpy.data.objects['lights'].hide_render = True
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 1200, 700
    scene.render.filepath = os.path.join(OUT, 'preview.png')
    print('preview:', scene.render.filepath)
    bpy.ops.render.render(write_still=True)
    print('faces', {o.name: len(o.data.polygons) for o in objects})

if MODE == 'bake':
    size, samples = BAKE_SIZE, BAKE_SAMPLES
    obj = bpy.data.objects['block']
    for o in bpy.data.objects:
        o.select_set(False)
    bpy.data.objects['lights'].hide_render = True
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    # Its own UV layout for the light, every face once.
    obj.data.uv_layers.new(name='bake')
    obj.data.uv_layers.active = obj.data.uv_layers['bake']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(30), island_margin=0.001)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.001)
    bpy.ops.object.mode_set(mode='OBJECT')
    baked = bpy.data.images.new('street-baked', size, size, float_buffer=True)
    for mat in obj.data.materials:
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = baked
        mat.node_tree.nodes.active = node
    scene.cycles.samples = samples
    scene.render.bake.margin = 4
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'GLOSSY'}, use_clear=True)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 85
    path = os.path.join(OUT, 'street-baked.jpg')
    baked.save_render(path, scene=scene)

    # One material with the baked light; only its UV layout kept.
    result = bpy.data.materials.new('block')
    result.use_nodes = True
    tex = result.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path)
    result.node_tree.links.new(tex.outputs['Color'], result.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    obj.data.materials.clear()
    obj.data.materials.append(result)
    for poly in obj.data.polygons:
        poly.material_index = 0
    obj.data.uv_layers.remove(obj.data.uv_layers['UVMap'])
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(MODEL), export_format='GLB',
                              use_selection=False, export_image_format='AUTO', export_yup=True,
                              export_apply=False, export_cameras=False, export_lights=False,
                              export_normals=False)
    print('street.glb written')
