"""Adereços da cozinha (VIS08) feitos no Blender.

  pot-rack.glb   estante preta de cozinha profissional cheia de tachos, panelas,
                 frigideiras, wok, taças de inox e utensílios, como na foto de
                 referência da equipa.
  tableware.glb  a loiça e os tachos soltos da cozinha, uma peça de cada
                 (prato branco e verde, taça branca e cinzenta, panela,
                 frigideira), cada uma num nó com nome `tw-*` na origem: o
                 viewer copia-as para as pilhas das prateleiras e da bancada.
  pizza-box.glb  caixa de pizza de cartão (tampa impressa com o logo da
                 LaPrizza, aba da frente, canelado à vista, respiros).
  olive-oil.glb  garrafa de azeite Gallo Clássico de 500 ml, igual à foto de
                 referência: o perfil do vidro foi medido na foto e a própria
                 foto (textures/kitchen/props/olive-oil-gallo.jpg) é projetada
                 de frente sobre a garrafa, por isso rótulos, tampa e cor do
                 azeite ficam como no produto.
  dish-rack.glb  escorredor de loiça preto de 3 andares (pratos de pé em cima,
                 copos e canecas de boca para baixo ao meio, taças de pé em baixo,
                 tabuleiros de escorrer, cesto de talheres e utensílios
                 pendurados), como na foto de referência.

As peças torneadas (tachos, taças, pratos) têm UVs: o viewer aplica-lhes a
textura de inox escovado da cozinha.

Uso (a partir de frontend/):
  blender --background --python scripts/blender/generate_kitchen_props.py

Medidas reais em metros, Z para cima; a frente da estante é -Y (a parede
fica atrás, em +Y). O viewer carrega o modelo à escala 1.

Cada peça é posta numa prateleira com a sua pegada real (corpo, asas e
cabos), lado a lado, os cabos virados para trás: as peças podem tocar-se,
nunca atravessar-se nem sair da estante. O script verifica-o no fim.
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "public", "models", "kitchen"))

WIDTH = 1.8
DEPTH = 0.55
HEIGHT = 2.1
POST = 0.05
SHELVES = (0.12, 0.6, 1.07, 1.53, 2.06)
SHELF_T = 0.02
# Onde as peças podem estar em cada prateleira (dentro dos montantes).
INNER_X = WIDTH / 2 - POST - 0.01
INNER_Y = DEPTH / 2 - 0.035


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, colour, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def link(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def smooth(obj, angle=35):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except (AttributeError, RuntimeError):
        bpy.ops.object.shade_smooth()


def box(name, centre, size, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    return link(obj, mat)


def rod(name, start, end, radius, mat, vertices=12):
    start, end = Vector(start), Vector(end)
    axis = end - start
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=axis.length,
                                        location=(start + end) / 2)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
    return link(obj, mat)


def lathe(name, profile, mat, at, segments=48, thickness=0.0):
    """Sólido de revolução à volta de Z, a partir de pontos (raio, altura)."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.pi * 2,
                   steps=segments, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # UVs: à volta (três voltas da textura) e ao longo do perfil, em metros.
    uv = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        us = []
        for loop in face.loops:
            co = loop.vert.co
            us.append(math.atan2(co.y, co.x) / (2 * math.pi) * 3)
        wrap = max(us) - min(us) > 1.5
        for loop, u in zip(face.loops, us):
            co = loop.vert.co
            loop[uv].uv = (u + (3 if wrap and u < 0 else 0), (math.hypot(co.x, co.y) + co.z) * 2.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = at
    if thickness:
        mod = obj.modifiers.new("solid", "SOLIDIFY")
        mod.thickness = thickness
        mod.offset = 0
    link(obj, mat)
    smooth(obj, 50)
    return obj


def wire(obj, thickness=0.0016):
    """Transforma uma malha em rede de arame (escumadeiras, cestos)."""
    mod = obj.modifiers.new("wire", "WIREFRAME")
    mod.thickness = thickness
    mod.use_replace = True
    return obj


# ------------------------------------------------------------------ peças
# Cada função desenha a peça com o centro da base em `at` e devolve nada; a
# pegada (largura em X) é dada pelo chamador ao arrumar a prateleira.

def pot(name, at, radius, height, body, lid=True, handles="side", handle_mat=None, handle_len=0.2):
    """Tacho/caçarola: corpo, aba, tampa com pega; asas à frente/atrás ou cabo longo para trás."""
    x, y, z = at
    lathe(f"{name}-body", [(0, 0), (radius - 0.012, 0), (radius, 0.012), (radius, height - 0.006),
                           (radius + 0.004, height), (radius - 0.002, height + 0.003), (radius - 0.004, height),
                           (radius - 0.004, 0.008), (0, 0.008)], body, (x, y, z))
    if lid:
        lathe(f"{name}-lid", [(0, height + 0.035), (radius * 0.35, height + 0.03), (radius * 0.85, height + 0.012),
                              (radius + 0.002, height + 0.002), (radius - 0.003, height)], body, (x, y, z), thickness=0.002)
        lathe(f"{name}-knob", [(0, height + 0.06), (0.014, height + 0.058), (0.018, height + 0.05), (0.008, height + 0.04),
                               (0.008, height + 0.032), (0, height + 0.032)], handle_mat or body, (x, y, z), segments=20)
    if handles == "side":
        # Asas para a frente e para trás (a estante é mais larga do que funda).
        for side in (-1, 1):
            centre = Vector((x, y + side * (radius + 0.02), z + height - 0.03))
            # Asa de 2 cm: 16 × 6 segmentos chegam (os 48 × 12 por omissão eram
            # metade dos vértices da estante).
            bpy.ops.mesh.primitive_torus_add(major_radius=0.02, minor_radius=0.005, location=centre,
                                             rotation=(math.pi / 2, 0, 0), major_segments=16, minor_segments=6)
            ring = bpy.context.active_object
            ring.name = f"{name}-handle"
            link(ring, handle_mat or body)
    elif handles == "long":
        start = Vector((x, y + radius, z + height - 0.02))
        rod(f"{name}-handle", start, start + Vector((0, handle_len, 0.03)), 0.009, handle_mat or body)


def frying_pan(name, at, radius, inside, outside, handle_mat, handle_len=0.2):
    x, y, z = at
    depth = radius * 0.32
    lathe(f"{name}-shell", [(0, 0), (radius * 0.72, 0), (radius, depth), (radius - 0.004, depth + 0.002)], outside,
          (x, y, z), thickness=0.004)
    lathe(f"{name}-coat", [(0, 0.004), (radius * 0.71, 0.004), (radius - 0.005, depth)], inside, (x, y, z + 0.001),
          thickness=0.001)
    start = Vector((x, y + radius - 0.005, z + depth - 0.01))
    rod(f"{name}-handle", start, start + Vector((0, handle_len, 0.04)), 0.011, handle_mat)


def wok(name, at, radius, black, wood, handle_len=0.2):
    x, y, z = at
    profile = []
    for i in range(12):
        a = i / 11 * math.pi / 2
        profile.append((math.sin(a) * radius, (1 - math.cos(a)) * radius * 0.55))
    lathe(f"{name}-bowl", profile, black, (x, y, z), thickness=0.003)
    start = Vector((x, y + radius, z + radius * 0.5))
    rod(f"{name}-handle", start, start + Vector((0, 0.05, 0.01)), 0.006, black)
    rod(f"{name}-grip", start + Vector((0, 0.05, 0.01)), start + Vector((0, handle_len, 0.03)), 0.013, wood)


def bowl(name, at, radius, steel):
    profile = []
    for k in range(10):
        a = k / 9 * math.pi / 2
        profile.append((math.sin(a) * radius, (1 - math.cos(a)) * radius * 0.5))
    profile.append((radius + 0.006, radius * 0.5))
    lathe(name, profile, steel, at, thickness=0.0015)


def bowl_stack(name, at, radius, count, steel):
    """Taças iguais encaixadas umas nas outras."""
    for i in range(count):
        bowl(f"{name}-{i}", (at[0], at[1], at[2] + i * 0.012), radius, steel)


def pan_stack(name, at, radius, count, mat, handle_mat=None, handle_len=0.18):
    """Caçarolas sem tampa encaixadas, cada uma um pouco mais pequena."""
    for i in range(count):
        pot(f"{name}-{i}", (at[0], at[1], at[2] + i * 0.03), radius - i * 0.008, 0.07, mat, lid=False,
            handles="long" if handle_mat else "side", handle_mat=handle_mat, handle_len=handle_len)


def colander(name, at, radius, steel):
    x, y, z = at
    bowl(f"{name}-bowl", (x, y, z + 0.02), radius, steel)
    lathe(f"{name}-foot", [(radius * 0.45, 0), (radius * 0.5, 0), (radius * 0.42, 0.022)], steel, (x, y, z),
          thickness=0.002)
    for side in (-1, 1):
        rod(f"{name}-handle", (x + side * radius * 0.92, y, z + 0.02 + radius * 0.48),
            (x + side * (radius + 0.025), y, z + 0.02 + radius * 0.5), 0.005, steel, vertices=8)


def utensil_cup(name, at, steel, wood, rng, cup_mat=None):
    x, y, z = at
    lathe(f"{name}-cup", [(0, 0), (0.05, 0), (0.05, 0.14), (0.047, 0.14), (0.047, 0.006), (0, 0.006)],
          cup_mat or steel, (x, y, z), segments=28)
    for k in range(6):
        a = k / 6 * math.pi * 2 + rng.uniform(-0.2, 0.2)
        lean = Vector((math.cos(a) * 0.08, math.sin(a) * 0.08, 1)).normalized()
        base = Vector((x + math.cos(a) * 0.022, y + math.sin(a) * 0.022, z + 0.01))
        top = base + lean * rng.uniform(0.22, 0.27)
        kind = k % 4
        mat = wood if kind in (0, 2) else steel
        rod(f"{name}-handle-{k}", base, top, 0.006 if kind != 3 else 0.004, mat, vertices=8)
        if kind == 0:  # colher de pau
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022, location=top + lean * 0.02, segments=12, ring_count=8)
            head = bpy.context.active_object
            head.scale = (1, 0.35, 1.5)
            head.rotation_euler = lean.to_track_quat("Z", "Y").to_euler()
            head.name = f"{name}-spoon-{k}"
            link(head, wood)
        elif kind == 1:  # concha
            ladle = lathe(f"{name}-ladle-{k}", [(0, 0), (0.026, 0.01), (0.032, 0.028)], steel, top + lean * 0.005,
                          segments=16, thickness=0.0015)
            ladle.rotation_euler = (math.pi, 0, 0)
        elif kind == 2:  # espátula
            blade = box(f"{name}-spatula-{k}", top + lean * 0.035, (0.045, 0.006, 0.065), wood)
            blade.rotation_euler = lean.to_track_quat("Z", "Y").to_euler()
        else:  # batedor de arame
            for w in range(4):
                bpy.ops.mesh.primitive_torus_add(major_radius=0.024, minor_radius=0.0012, location=top + lean * 0.035,
                                                 rotation=(0, math.pi / 2, w * math.pi / 4), major_segments=20,
                                                 minor_segments=4)
                loop = bpy.context.active_object
                loop.scale = (1, 1, 1.7)
                loop.name = f"{name}-whisk-{k}-{w}"
                link(loop, steel)


def wire_basket(name, at, size, steel, rng):
    x, y, z = at
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + size[2] / 2))
    basket = bpy.context.active_object
    basket.name = name
    basket.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bm = bmesh.new()
    bm.from_mesh(basket.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > 0.9], context="FACES")
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    bm.to_mesh(basket.data)
    bm.free()
    wire(basket, 0.002)
    link(basket, steel)
    # Talheres de pé dentro do cesto.
    for k in range(10):
        bx = x - size[0] / 2 + 0.015 + k * (size[0] - 0.03) / 9
        by = y + rng.uniform(-size[1] / 3, size[1] / 3)
        rod(f"{name}-cutlery-{k}", (bx, by, z + 0.006), (bx + rng.uniform(-0.01, 0.01), by, z + 0.2), 0.003, steel,
            vertices=6)


# ------------------------------------------------------------------ estante

def build_rack(frame, beam, slot):
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (WIDTH / 2 - POST / 2)
            y = sy * (DEPTH / 2 - POST / 2)
            box(f"rack-post-{sx}-{sy}", (x, y, HEIGHT / 2), (POST, POST, HEIGHT), frame, bevel=0.003)
            # Furos dos montantes (encaixe das prateleiras), na face da frente.
            if sy < 0:
                for k in range(int(HEIGHT / 0.05)):
                    box(f"rack-slot-{sx}-{k}", (x, y - POST / 2 - 0.0005, 0.06 + k * 0.05), (0.008, 0.002, 0.022), slot)
    for index, z in enumerate(SHELVES):
        box(f"rack-shelf-{index}", (0, 0, z - SHELF_T / 2), (WIDTH - POST * 0.6, DEPTH - 0.01, SHELF_T), frame,
            bevel=0.002)
        for sy in (-1, 1):
            box(f"rack-beam-{index}-{sy}", (0, sy * (DEPTH / 2 - 0.012), z - SHELF_T - 0.025),
                (WIDTH - POST, 0.024, 0.05), frame, bevel=0.003)
        # O friso claro do bordo da frente, como na foto.
        box(f"rack-beam-edge-{index}", (0, -DEPTH / 2 + 0.0005, z - SHELF_T - 0.03), (WIDTH - POST - 0.02, 0.002, 0.012),
            beam)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("rack-foot", (sx * (WIDTH / 2 - POST / 2), sy * (DEPTH / 2 - POST / 2), 0.006),
                (POST + 0.01, POST + 0.01, 0.012), frame)


ITEMS = []


def shelf(level, items, gap=0.025):
    """Arruma as peças lado a lado na prateleira `level`, centradas.

    items: (largura em X, y do centro, função(x, y, z)). Regista cada peça para
    a verificação final.
    """
    total = sum(width for width, _, _ in items) + gap * (len(items) - 1)
    assert total <= 2 * INNER_X + 1e-6, f"prateleira {level}: {total:.3f} m não cabe em {2 * INNER_X:.3f} m"
    x = -total / 2
    z = SHELVES[level]
    for width, y, draw in items:
        before = set(bpy.data.objects)
        draw(x + width / 2, y, z)
        ITEMS.append((level, [o for o in bpy.data.objects if o not in before]))
        x += width + gap


def fill_rack(steel, copper, black, coating, wood, brass):
    rng = random.Random(4)
    front = -0.07
    # Cabos para trás até ao fundo da prateleira.
    def reach(y, radius):
        return INNER_Y - (y + radius) - 0.035

    # Prateleira de baixo: panela grande com tampa, pilhas de caçarolas de
    # inox e de cobre, dois woks empilhados, pilha de taças grandes.
    shelf(0, [
        (0.36, 0.0, lambda x, y, z: pot("low-stock", (x, y, z), 0.17, 0.28, steel, handle_mat=steel)),
        (0.29, 0.0, lambda x, y, z: pan_stack("low-steel-stack", (x, y, z), 0.14, 3, steel)),
        (0.25, front, lambda x, y, z: pan_stack("low-copper-stack", (x, y, z), 0.12, 3, copper, handle_mat=steel,
                                                handle_len=reach(front, 0.12))),
        (0.33, -0.08, lambda x, y, z: (wok("low-wok", (x, y, z), 0.16, black, wood, reach(-0.08, 0.16)),
                                       wok("low-wok-2", (x, y, z + 0.035), 0.15, black, wood, reach(-0.08, 0.15)))),
        (0.33, 0.0, lambda x, y, z: bowl_stack("low-bowls", (x, y, z), 0.16, 4, steel)),
    ])

    # Segunda: caçarolas com tampa, pilha de frigideiras pretas, panela de
    # cobre com tampa, taças de inox, panela média.
    shelf(1, [
        (0.2, front, lambda x, y, z: pot("mid-sauce-a", (x, y, z), 0.1, 0.11, steel, handles="long", handle_mat=wood,
                                         handle_len=reach(front, 0.1))),
        (0.18, front, lambda x, y, z: pot("mid-sauce-b", (x, y, z), 0.09, 0.1, steel, handles="long", handle_mat=steel,
                                          handle_len=reach(front, 0.09))),
        (0.29, -0.09, lambda x, y, z: [frying_pan(f"mid-pan-{i}", (x, y, z + i * 0.022), 0.14 - i * 0.004, coating,
                                                  black, black, reach(-0.09, 0.14)) for i in range(3)]),
        (0.31, 0.0, lambda x, y, z: pot("mid-copper", (x, y, z), 0.15, 0.17, copper, handle_mat=brass)),
        (0.27, 0.0, lambda x, y, z: bowl_stack("mid-bowls", (x, y, z), 0.13, 5, steel)),
        (0.25, 0.0, lambda x, y, z: pot("mid-stock", (x, y, z), 0.12, 0.22, steel, handle_mat=steel)),
    ])

    # Terceira: cesto de arame com talheres, copos de utensílios (latão e
    # inox), passador e pilha de caçarolas pequenas de cabo de madeira.
    cups = [(0.11, 0.0, (lambda k: lambda x, y, z: utensil_cup(f"utensil-cup-{k}", (x, y, z), steel, wood, rng,
                                                               cup_mat=brass if k in (0, 3) else None))(k))
            for k in range(6)]
    shelf(2, [
        (0.22, 0.0, lambda x, y, z: wire_basket("utensil-basket", (x, y, z), (0.2, 0.14, 0.1), steel, rng)),
        *cups,
        (0.33, 0.0, lambda x, y, z: colander("colander", (x, y, z), 0.14, steel)),
        (0.18, front, lambda x, y, z: pan_stack("small-saucepans", (x, y, z), 0.09, 4, steel, handle_mat=wood,
                                                handle_len=reach(front, 0.09))),
    ], gap=0.02)

    # Quarta: caçarolas de cobre e inox de cabo longo, panelas com tampa.
    shelf(3, [
        (0.17, front, lambda x, y, z: pot("top-sauce-a", (x, y, z), 0.085, 0.09, steel, lid=False, handles="long",
                                          handle_mat=steel, handle_len=reach(front, 0.085))),
        (0.21, front, lambda x, y, z: pot("top-sauce-b", (x, y, z), 0.105, 0.1, copper, lid=False, handles="long",
                                          handle_mat=steel, handle_len=reach(front, 0.105))),
        (0.25, front, lambda x, y, z: pot("top-copper", (x, y, z), 0.12, 0.13, copper, handles="long",
                                          handle_mat=steel, handle_len=reach(front, 0.12))),
        (0.29, 0.0, lambda x, y, z: pot("top-stock", (x, y, z), 0.14, 0.24, steel, handle_mat=steel)),
        (0.23, 0.0, lambda x, y, z: pot("top-stock-b", (x, y, z), 0.11, 0.15, steel, handle_mat=steel)),
        (0.2, front, lambda x, y, z: pot("top-sauce-c", (x, y, z), 0.1, 0.1, steel, handles="long",
                                         handle_mat=wood, handle_len=reach(front, 0.1))),
    ])

    # Em cima: tachos grandes e taças que se usam menos.
    shelf(4, [
        (0.43, 0.0, lambda x, y, z: pot("high-stock", (x, y, z), 0.2, 0.3, steel, handle_mat=steel)),
        (0.41, 0.0, lambda x, y, z: bowl_stack("high-bowls", (x, y, z), 0.2, 3, steel)),
        (0.33, 0.0, lambda x, y, z: pot("high-copper", (x, y, z), 0.16, 0.16, copper, handle_mat=brass)),
    ])


def check_fit():
    """Nenhuma peça sai da estante nem atravessa a do lado (tocar pode)."""
    bpy.context.view_layer.update()
    boxes = []
    for level, objects in ITEMS:
        lo = Vector((1e9, 1e9, 1e9))
        hi = Vector((-1e9, -1e9, -1e9))
        for obj in objects:
            for corner in obj.bound_box:
                world = obj.matrix_world @ Vector(corner)
                lo = Vector(map(min, lo, world))
                hi = Vector(map(max, hi, world))
        boxes.append((level, objects[0].name, lo, hi))
        assert lo.x >= -INNER_X - 0.005 and hi.x <= INNER_X + 0.005, f"{objects[0].name} sai pelos lados"
        assert lo.y >= -DEPTH / 2 and hi.y <= DEPTH / 2, f"{objects[0].name} sai à frente/atrás ({lo.y:.3f}, {hi.y:.3f})"
        top = SHELVES[level + 1] - SHELF_T - 0.05 if level + 1 < len(SHELVES) else HEIGHT + 0.5
        assert hi.z <= top, f"{objects[0].name} bate na prateleira de cima ({hi.z:.3f} > {top:.3f})"
    for i, (level, name, lo, hi) in enumerate(boxes):
        for other_level, other, olo, ohi in boxes[i + 1:]:
            if level == other_level:
                overlap = min(hi.x, ohi.x) - max(lo.x, olo.x)
                assert overlap <= 0.004, f"{name} atravessa {other} ({overlap:.3f} m)"
    print("FIT OK", len(boxes), "peças")


def build_pot_rack():
    reset_scene()
    frame = material("rack-black", (0.02, 0.021, 0.024), 0.45, 0.55)
    beam = material("rack-beam-edge", (0.35, 0.36, 0.38), 0.6, 0.4)
    slot = material("rack-slot", (0.0, 0.0, 0.0), 0.0, 0.9)
    steel = material("steel", (0.7, 0.71, 0.72), 0.85, 0.42)
    copper = material("copper", (0.72, 0.38, 0.22), 0.85, 0.45)
    black = material("black-iron", (0.03, 0.03, 0.035), 0.5, 0.45)
    coating = material("non-stick", (0.02, 0.02, 0.022), 0.1, 0.6)
    wood = material("wood", (0.52, 0.3, 0.14), 0.0, 0.6)
    brass = material("brass", (0.75, 0.6, 0.32), 1.0, 0.3)
    build_rack(frame, beam, slot)
    fill_rack(steel, copper, black, coating, wood, brass)
    check_fit()
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, "pot-rack.glb")
    # Só cores lisas (sem texturas): as UV seriam peso morto no ficheiro.
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True,
                              export_texcoords=False)
    print("EXPORTED", path)


# ------------------------------------------------------------ escorredor

DR_WIDTH = 0.66
DR_DEPTH = 0.3
DR_TIERS = (0.06, 0.33, 0.57)


# A loiça e os talheres do escorredor: as mesmas medidas da loiça solta
# (build_tableware), copos e canecas a sério e talheres com a sua forma.
PLATE_R = 0.12
PLATE_PROFILE = [(0, 0.002), (PLATE_R * 0.5, 0.002), (PLATE_R * 0.52, 0), (PLATE_R * 0.56, 0), (PLATE_R * 0.6, 0.004),
                 (PLATE_R * 0.66, 0.006), (PLATE_R * 0.9, 0.013), (PLATE_R, 0.017), (PLATE_R * 0.99, 0.019)]
BOWL_R = 0.075
BOWL_PROFILE = [(0, 0.004), (BOWL_R * 0.42, 0.004), (BOWL_R * 0.45, 0), (BOWL_R * 0.52, 0), (BOWL_R * 0.6, 0.008),
                (BOWL_R * 0.85, 0.035), (BOWL_R, 0.065), (BOWL_R * 0.98, 0.068)]


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    return obj


def tumbler(name, at, glass):
    """Copo de água de 25 cl, de boca para baixo: a boca (fina) assenta na
    grelha, o fundo grosso fica em cima."""
    h = 0.105
    # Perfil de pé (fundo em 0), com espessura: fora a subir, dentro a descer.
    outer = [(0, 0), (0.028, 0), (0.0295, 0.004), (0.035, h)]
    inner = [(0.0335, h), (0.0275, 0.012), (0, 0.012)]
    obj = lathe(name, outer + inner, glass, (0, 0, 0), segments=40)
    obj.rotation_euler = (math.pi, 0, 0)
    obj.location = (at[0], at[1], at[2] + h)
    return obj


def mug(name, at, ceramic, turn):
    """Caneca de café, de boca para baixo, com a asa."""
    h = 0.09
    outer = [(0, 0), (0.036, 0), (0.04, 0.006), (0.04, h)]
    inner = [(0.036, h), (0.034, 0.008), (0, 0.008)]
    body = lathe(f"{name}-body", outer + inner, ceramic, (0, 0, 0), segments=40)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.0055, location=(0.046, 0, h * 0.5),
                                     rotation=(math.pi / 2, 0, 0), major_segments=24, minor_segments=10)
    handle = bpy.context.active_object
    handle.scale = (0.8, 1, 1.2)
    link(handle, ceramic)
    obj = join([body, handle], name)
    obj.rotation_euler = (math.pi, 0, turn)
    obj.location = (at[0], at[1], at[2] + h)
    smooth(obj, 50)
    return obj


def cutlery_caddy(name, bottom, size, steel):
    """Cesto de talheres de inox, aberto em cima, com furos de escorrer
    (a ponta de baixo)."""
    w, d, h = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    top = [f for f in bm.faces if f.normal.z > 0.9]
    bmesh.ops.delete(bm, geom=top, context="FACES_ONLY")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (bottom[0], bottom[1], bottom[2] + h / 2)
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = 0.0015
    link(obj, steel)
    # Aro dobrado à volta da boca.
    for sy in (-1, 1):
        rod(f"{name}-rim", (bottom[0] - w / 2, bottom[1] + sy * d / 2, bottom[2] + h),
            (bottom[0] + w / 2, bottom[1] + sy * d / 2, bottom[2] + h), 0.0022, steel, vertices=8)
    for sx in (-1, 1):
        rod(f"{name}-rim", (bottom[0] + sx * w / 2, bottom[1] - d / 2, bottom[2] + h),
            (bottom[0] + sx * w / 2, bottom[1] + d / 2, bottom[2] + h), 0.0022, steel, vertices=8)
    return obj


def piece_of_cutlery(name, base, kind, steel, tilt):
    """Garfo, faca ou colher de mesa (20 cm), de pé com o cabo para baixo:
    cabo achatado e cabeça com a sua forma."""
    parts = []
    # Cabo: largo e chato em baixo, a afinar para o pescoço.
    bm = bmesh.new()
    for z, w, t in ((0, 0.009, 0.0035), (0.1, 0.007, 0.003), (0.115, 0.004, 0.0025)):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            bm.verts.new((sx * w, sy * t, z))
    v = list(bm.verts)
    for r in range(2):
        a, b = v[r * 4:r * 4 + 4], v[r * 4 + 4:r * 4 + 8]
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    bm.faces.new(v[0:4][::-1])
    bm.faces.new(v[8:12])
    handle_mesh = bpy.data.meshes.new(f"{name}-handle")
    bm.to_mesh(handle_mesh)
    bm.free()
    handle = bpy.data.objects.new(f"{name}-handle", handle_mesh)
    bpy.context.collection.objects.link(handle)
    link(handle, steel)
    parts.append(handle)
    z0 = 0.115
    if kind == "spoon":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, z0 + 0.028), segments=20, ring_count=10)
        bowl_obj = bpy.context.active_object
        bowl_obj.scale = (0.019, 0.006, 0.03)
        link(bowl_obj, steel)
        parts.append(bowl_obj)
    elif kind == "fork":
        parts.append(box(f"{name}-head", (0, 0, z0 + 0.012), (0.022, 0.003, 0.024), steel))
        for k in range(4):
            parts.append(box(f"{name}-tine-{k}", (-0.0084 + k * 0.0056, 0, z0 + 0.024 + 0.017), (0.0026, 0.0025, 0.034),
                             steel))
    else:
        bm = bmesh.new()
        outline = [(-0.008, 0), (0.008, 0), (0.008, 0.07), (0.004, 0.085), (-0.008, 0.088)]
        front = [bm.verts.new((x, -0.001, z0 + z)) for x, z in outline]
        back = [bm.verts.new((x, 0.001, z0 + z)) for x, z in outline]
        bm.faces.new(front)
        bm.faces.new(back[::-1])
        for k in range(len(outline)):
            j = (k + 1) % len(outline)
            bm.faces.new((front[k], back[k], back[j], front[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        blade_mesh = bpy.data.meshes.new(f"{name}-blade")
        bm.to_mesh(blade_mesh)
        bm.free()
        blade = bpy.data.objects.new(f"{name}-blade", blade_mesh)
        bpy.context.collection.objects.link(blade)
        link(blade, steel)
        parts.append(blade)
    obj = join(parts, name)
    obj.location = base
    obj.rotation_euler = tilt
    return obj


def hung_ladle(name, top, steel):
    """Concha de sopa pendurada pelo gancho do cabo, a taça em baixo."""
    x, y, z = top
    bpy.ops.mesh.primitive_torus_add(major_radius=0.008, minor_radius=0.0018, location=(x, y, z - 0.006),
                                     rotation=(0, math.pi / 2, 0), major_segments=16, minor_segments=6)
    hook = bpy.context.active_object
    link(hook, steel)
    handle = rod(f"{name}-handle", (x, y, z - 0.014), (x, y, z - 0.24), 0.004, steel, vertices=10)
    cup = lathe(f"{name}-cup", [(0, 0), (0.02, 0.003), (0.033, 0.016), (0.038, 0.034)], steel, (0, 0, 0), segments=28,
                thickness=0.0015)
    cup.rotation_euler = (0, -math.pi / 2, 0)
    cup.location = (x - 0.002, y, z - 0.275)
    return join([hook, handle, cup], name)


def hung_turner(name, top, steel):
    """Espátula de virar de inox, com fendas, pendurada pelo cabo."""
    x, y, z = top
    bpy.ops.mesh.primitive_torus_add(major_radius=0.008, minor_radius=0.0018, location=(x, y, z - 0.006),
                                     rotation=(0, math.pi / 2, 0), major_segments=16, minor_segments=6)
    hook = bpy.context.active_object
    link(hook, steel)
    handle = box(f"{name}-handle", (x, y, z - 0.12), (0.004, 0.016, 0.2), steel)
    neck = box(f"{name}-neck", (x, y, z - 0.235), (0.003, 0.012, 0.03), steel)
    blade = box(f"{name}-blade", (x, y, z - 0.295), (0.0015, 0.075, 0.09), steel)
    parts = [hook, handle, neck, blade]
    # Fendas: barras escuras finas na lâmina.
    slot = material("turner-slot", (0.02, 0.02, 0.02), 0.0, 0.8)
    for k in range(4):
        parts.append(box(f"{name}-slot-{k}", (x, y - 0.024 + k * 0.016, z - 0.29), (0.0018, 0.005, 0.06), slot))
    return join(parts, name)


def hung_wooden_spoon(name, top, wood):
    """Colher de pau pendurada por um fio passado no furo do cabo."""
    x, y, z = top
    bpy.ops.mesh.primitive_torus_add(major_radius=0.007, minor_radius=0.001, location=(x, y, z - 0.006),
                                     rotation=(0, math.pi / 2, 0), major_segments=12, minor_segments=4)
    loop = bpy.context.active_object
    link(loop, material("string", (0.75, 0.7, 0.6), 0.0, 0.9))
    handle = rod(f"{name}-handle", (x, y, z - 0.012), (x, y, z - 0.23), 0.0055, wood, vertices=10)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(x, y, z - 0.265), segments=20, ring_count=10)
    head = bpy.context.active_object
    head.scale = (0.009, 0.026, 0.038)
    link(head, wood)
    return join([loop, handle, head], name)


def build_dish_rack():
    reset_scene()
    black = material("rack-black", (0.025, 0.025, 0.028), 0.4, 0.5)
    tray = material("drip-tray", (0.3, 0.31, 0.33), 0.2, 0.45)
    steel = material("steel", (0.7, 0.71, 0.72), 0.85, 0.42)
    wood = material("wood", (0.62, 0.42, 0.24), 0.0, 0.6)
    # A mesma loiça branca do resto da cozinha (0xf3f0ea).
    ceramic = material("ceramic", (0.9, 0.87, 0.82), 0.0, CERAMIC_ROUGHNESS)
    china = [ceramic] * 6
    # Vidro de copo: quase transparente, liso, com um leve tom verde.
    glass = material("keep_glass", (0.82, 0.9, 0.88), 0.0, 0.04)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.22
    if hasattr(glass, "surface_render_method"):
        glass.surface_render_method = "BLENDED"
    if hasattr(glass, "blend_method"):
        glass.blend_method = "BLEND"
    green = material("ceramic-green", (0.018, 0.058, 0.044), 0.0, CERAMIC_ROUGHNESS)
    rng = random.Random(9)
    hw, hd = DR_WIDTH / 2, DR_DEPTH / 2
    tube = 0.008

    # Montantes (tubo preto) e travessas de cada andar.
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod("dr-post", (sx * hw, sy * hd, 0), (sx * hw, sy * hd, DR_TIERS[2] + 0.12), tube, black)
            box("dr-foot", (sx * hw, sy * hd, 0.006), (0.03, 0.03, 0.012), black)
    for level, z in enumerate(DR_TIERS):
        for sy in (-1, 1):
            rod(f"dr-rail-{level}", (-hw, sy * hd, z), (hw, sy * hd, z), tube * 0.8, black)
        for sx in (-1, 1):
            rod(f"dr-rail-{level}", (sx * hw, -hd, z), (sx * hw, hd, z), tube * 0.8, black)
        # Tabuleiro cinzento que apanha a água por baixo de cada andar.
        box(f"dr-tray-{level}", (0, 0, z - 0.02), (DR_WIDTH - 0.02, DR_DEPTH - 0.02, 0.008), tray, bevel=0.003)
        for sy in (-1, 1):
            box(f"dr-tray-lip-{level}", (0, sy * (hd - 0.012), z - 0.012), (DR_WIDTH - 0.02, 0.004, 0.02), tray)
    # Grelha de arame dos três andares (a água escorre para os tabuleiros);
    # em cima e em baixo com as hastes que seguram pratos e taças de pé.
    for k in range(24):
        x = -hw + 0.03 + k * (DR_WIDTH - 0.06) / 23
        rod("dr-wire-1", (x, -hd, DR_TIERS[1]), (x, hd, DR_TIERS[1]), 0.0025, black, vertices=6)
    for sy in (-0.6, 0, 0.6):
        rod("dr-wire-1-across", (-hw, sy * hd, DR_TIERS[1] + 0.003), (hw, sy * hd, DR_TIERS[1] + 0.003), 0.002, black,
            vertices=6)
    for level in (0, 2):
        z = DR_TIERS[level]
        for k in range(24):
            x = -hw + 0.03 + k * (DR_WIDTH - 0.06) / 23
            rod(f"dr-wire-{level}", (x, -hd, z), (x, hd, z), 0.0025, black, vertices=6)
            for sy in (-0.7, 0.7):
                rod(f"dr-slot-{level}", (x, sy * hd, z), (x, sy * hd, z + (0.07 if level == 2 else 0.05)), 0.0022,
                    black, vertices=6)
    # Grade alta atrás dos pratos.
    for k in range(9):
        x = -hw + k * DR_WIDTH / 8
        rod("dr-back", (x, hd, DR_TIERS[2]), (x, hd, DR_TIERS[2] + 0.12), 0.003, black, vertices=6)
    rod("dr-back-top", (-hw, hd, DR_TIERS[2] + 0.12), (hw, hd, DR_TIERS[2] + 0.12), tube * 0.8, black)

    # Em cima: os mesmos pratos rasos de 24 cm das prateleiras (pé, fundo e
    # aba), de pé entre as hastes, brancos e alguns verdes.
    for k, mat in enumerate([ceramic] * 5 + [green] * 3 + [ceramic] * 5):
        x = -hw + 0.1 + k * 0.036
        p = lathe(f"plate-{k}", PLATE_PROFILE, mat, (0, 0, 0), segments=48, thickness=0.004)
        p.location = (x, 0.0, DR_TIERS[2] + PLATE_R + 0.006)
        p.rotation_euler = (0, math.pi / 2 + rng.uniform(-0.1, -0.05), 0)

    # Em baixo: as taças de 15 cm, de pé e inclinadas, a boca para a frente.
    for k in range(11):
        x = -hw + 0.08 + k * 0.048
        b = lathe(f"bowl-{k}", BOWL_PROFILE, ceramic, (0, 0, 0), segments=40, thickness=0.004)
        b.location = (x, 0.0, DR_TIERS[0] + BOWL_R + 0.004)
        b.rotation_euler = (0, math.pi / 2 + rng.uniform(-0.3, -0.2), 0)

    # Ao meio: copos de vidro e canecas, de boca para baixo a escorrer.
    z = DR_TIERS[1] + 0.005
    for k in range(5):
        tumbler(f"glass-{k}", (-0.25 + k * 0.075, -0.06 if k % 2 == 0 else 0.055, z), glass)
    for k in range(3):
        mug(f"mug-{k}", (0.15 + k * 0.085, -0.05 if k % 2 == 0 else 0.06, z), ceramic, rng.uniform(-0.6, 0.6))

    # Cesto de talheres de inox pendurado do lado esquerdo: garfos, facas e
    # colheres de pé, o cabo para baixo.
    cx, cy = -hw - 0.05, -0.02
    caddy_bottom = DR_TIERS[1] - 0.03
    cutlery_caddy("cutlery-caddy", (cx, cy, caddy_bottom), (0.08, 0.13, 0.14), steel)
    for k in range(12):
        kind = ("fork", "knife", "spoon")[k % 3]
        y = cy - 0.05 + (k % 6) * 0.02
        x = cx + (-0.018 if k < 6 else 0.018)
        piece_of_cutlery(f"caddy-{kind}-{k}", (x, y, caddy_bottom + 0.005), kind, steel,
                         (rng.uniform(-0.12, 0.12), rng.uniform(-0.08, 0.08), rng.uniform(0, math.pi)))

    # Utensílios pendurados na barra de ganchos: concha, espátula e colher de pau.
    rod("hook-rail", (-hw - 0.012, -hd, DR_TIERS[1] - 0.02), (-hw - 0.012, hd, DR_TIERS[1] - 0.02), 0.004, black)
    top = DR_TIERS[1] - 0.025
    hung_ladle("hung-ladle", (-hw - 0.02, -0.11, top), steel)
    hung_turner("hung-turner", (-hw - 0.02, 0.0, top), steel)
    hung_wooden_spoon("hung-wooden-spoon", (-hw - 0.02, 0.11, top), wood)

    path = os.path.join(OUT_DIR, "dish-rack.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", path)


# ------------------------------------------------------------ loiça solta

# Vidrado acetinado: reflete pouco, como a loiça de restaurante.
CERAMIC_ROUGHNESS = 0.58


def piece(name, draw):
    """Desenha uma peça na origem e junta os objetos num nó vazio `name`."""
    before = set(bpy.data.objects)
    draw()
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for obj in bpy.data.objects:
        if obj not in before and obj is not root and obj.parent is None:
            obj.parent = root
    return root


def build_tableware():
    reset_scene()
    white = material("ceramic", (0.9, 0.87, 0.82), 0.0, CERAMIC_ROUGHNESS)
    green = material("ceramic-green", (0.018, 0.058, 0.044), 0.0, CERAMIC_ROUGHNESS)
    grey = material("ceramic-grey", (0.26, 0.25, 0.23), 0.0, CERAMIC_ROUGHNESS)
    steel = material("steel", (0.7, 0.71, 0.72), 0.85, 0.6)
    black = material("black-iron", (0.03, 0.03, 0.035), 0.5, 0.55)
    coating = material("non-stick", (0.02, 0.02, 0.022), 0.1, 0.7)

    # Prato raso de 24 cm: pé, fundo e aba (uma pilha encaixa de 16 mm em 16 mm).
    r = 0.12
    plate_profile = [(0, 0.002), (r * 0.5, 0.002), (r * 0.52, 0), (r * 0.56, 0), (r * 0.6, 0.004), (r * 0.66, 0.006),
                     (r * 0.9, 0.013), (r, 0.017), (r * 0.99, 0.019)]
    for name, mat in (("tw-plate", white), ("tw-plate-green", green)):
        piece(name, lambda mat=mat, name=name: lathe(f"{name}-body", plate_profile, mat, (0, 0, 0), segments=48,
                                                     thickness=0.004))
    # Taça de 15 cm.
    b = 0.075
    bowl_profile = [(0, 0.004), (b * 0.42, 0.004), (b * 0.45, 0), (b * 0.52, 0), (b * 0.6, 0.008), (b * 0.85, 0.035),
                    (b, 0.065), (b * 0.98, 0.068)]
    for name, mat in (("tw-bowl", white), ("tw-bowl-grey", grey)):
        piece(name, lambda mat=mat, name=name: lathe(f"{name}-body", bowl_profile, mat, (0, 0, 0), segments=40,
                                                     thickness=0.004))
    # Panela de 32 cm com tampa, e frigideira de 30 cm (cabo para +Y).
    piece("tw-stock-pot", lambda: pot("tw-stock-pot", (0, 0, 0), 0.16, 0.24, steel, handle_mat=steel))
    piece("tw-frying-pan", lambda: frying_pan("tw-frying-pan", (0, 0, 0), 0.15, coating, black, black, 0.2))
    path = os.path.join(OUT_DIR, "tableware.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", path)


# ------------------------------------------------------------ caixa de pizza

BOX = 0.36
BOX_H = 0.042
TEX_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "public", "textures", "kitchen", "props"))


def printed(name, image):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.85
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(TEX_DIR, image))
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def quad(name, corners, mat):
    """Um retângulo com UVs 0..1 (cantos em ordem: baixo-esq, baixo-dir, cima-dir, cima-esq)."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(corners, [], [(0, 1, 2, 3)])
    mesh.uv_layers.new(name="UVMap")
    for loop, uv in zip(mesh.uv_layers[0].data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = uv
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return link(obj, mat)


def build_pizza_box():
    reset_scene()
    board = material("box-board", (0.9, 0.87, 0.8), 0.0, 0.9)
    kraft = material("box-kraft", (0.55, 0.38, 0.22), 0.0, 0.95)
    vent = material("box-vent", (0.18, 0.13, 0.09), 0.0, 1.0)
    lid_print = printed("box-lid-print", "pizza-box-lid.jpg")
    side_print = printed("box-side-print", "pizza-box-side.jpg")
    h = BOX / 2
    # Corpo fechado (base + tampa), cantos ligeiramente boleados.
    box("pizza-box-body", (0, 0, BOX_H / 2), (BOX, BOX, BOX_H), board, bevel=0.002)
    # Tampa impressa por cima.
    z = BOX_H + 0.0006
    quad("pizza-box-lid", [(-h + 0.004, -h + 0.004, z), (h - 0.004, -h + 0.004, z), (h - 0.004, h - 0.004, z),
                           (-h + 0.004, h - 0.004, z)], lid_print)
    # Frente: a aba da tampa entra na base; por baixo dela vê-se o canelado
    # do cartão, e o nome impresso na aba.
    y = -h - 0.0006
    quad("pizza-box-front", [(-h + 0.01, y, BOX_H * 0.45), (h - 0.01, y, BOX_H * 0.45), (h - 0.01, y, BOX_H - 0.003),
                             (-h + 0.01, y, BOX_H - 0.003)], side_print)
    box("pizza-box-flute", (0, -h - 0.0004, BOX_H * 0.42), (BOX - 0.02, 0.0012, 0.003), kraft)
    box("pizza-box-flap-edge", (0, -h - 0.0012, BOX_H * 0.45), (BOX - 0.004, 0.0025, 0.0015), board)
    # Respiros dos lados, perto da frente.
    for sx in (-1, 1):
        for k in range(2):
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.007, depth=0.002,
                                                location=(sx * (h + 0.0005), -h + 0.06 + k * 0.035, BOX_H * 0.72),
                                                rotation=(0, math.pi / 2, 0))
            hole = bpy.context.active_object
            hole.name = "pizza-box-vent"
            hole.scale = (0.5, 1.6, 1)
            link(hole, vent)
    # Canelado também nos lados (a junta da tampa).
    for sx in (-1, 1):
        box("pizza-box-side-seam", (sx * (h + 0.0004), 0, BOX_H * 0.45), (0.0012, BOX - 0.02, 0.0025), kraft)
    path = os.path.join(OUT_DIR, "pizza-box.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)
    print("EXPORTED", path)


# ------------------------------------------------------------ azeite Gallo

# A garrafa na foto de referência (800 x 800 px): eixo em x = 402.4 px, da
# tampa (linha 30) à base (linha 769). Meia largura do vidro, em px, de 8 em
# 8 linhas a partir da linha 30 (medida na foto e suavizada).
GALLO_AXIS_PX = 402.4
GALLO_TOP_ROW = 30
GALLO_BASE_ROW = 769
GALLO_STEP = 8
GALLO_HALF_PX = (
    18.8, 39.9, 42.9, 42.9, 42.7, 42.2, 42.4, 43.2, 42.8, 39.1, 38.0, 38.2, 38.6, 39.5, 39.2, 39.8, 42.0, 46.4,
    55.2, 68.2, 80.2, 86.9, 90.0, 91.4, 91.1, 90.2, 89.2, 88.0, 86.7, 85.6, 84.3, 83.0, 81.9, 80.9, 79.7, 78.2,
    77.0, 75.8, 74.9, 74.1, 74.0, 74.1, 74.8, 75.9, 77.5, 79.4, 81.3, 83.2, 84.8, 86.3, 87.5, 88.0, 88.8, 89.0,
    89.4, 89.6, 90.0, 90.2, 90.5, 90.5, 90.5, 90.5, 90.9, 91.0, 91.3, 91.5, 91.8, 92.0, 92.0, 92.0, 92.0, 92.1,
    92.5, 92.5, 92.5, 92.5, 92.9, 93.0, 93.3, 93.5, 93.5, 93.5, 93.8, 94.2, 93.9, 93.5, 93.8, 93.8, 93.4, 92.9,
    91.7, 88.2,
)
# A textura é a foto recortada a (290, 22)-(515, 778) px, com o fundo branco
# trocado pela cor da borda do vidro em cada linha.
GALLO_CROP = (290, 22, 515, 778)
# Garrafa de 500 ml: 27.5 cm de altura.
GALLO_HEIGHT = 0.275


def build_olive_oil():
    """A garrafa de azeite Gallo: um sólido de revolução com o perfil da foto
    e a foto projetada de frente (a frente da garrafa é -Y, como nas outras
    peças: fica virada para a sala)."""
    reset_scene()
    scale = GALLO_HEIGHT / (GALLO_BASE_ROW - GALLO_TOP_ROW)
    x0, y0, x1, y1 = GALLO_CROP
    rows = [GALLO_TOP_ROW + k * GALLO_STEP for k in range(len(GALLO_HALF_PX))]
    halves = list(GALLO_HALF_PX)
    # O calcanhar arredondado da base.
    rows += [GALLO_BASE_ROW - 3, GALLO_BASE_ROW]
    halves += [halves[-1] * 0.97, halves[-1] * 0.9]
    segments = 48
    # As UVs ficam um pouco para dentro da silhueta: a borda da foto é clara.
    inset = 0.96

    def uv(px_x, row):
        return ((GALLO_AXIS_PX + px_x * inset - x0) / (x1 - x0), 1 - (row - y0) / (y1 - y0))

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    for row, half in zip(rows, halves):
        z = (GALLO_BASE_ROW - row) * scale
        ring = []
        for k in range(segments):
            a = 2 * math.pi * k / segments
            ring.append((bm.verts.new((math.cos(a) * half * scale, math.sin(a) * half * scale, z)),
                         math.cos(a) * half, row))
        rings.append(ring)

    def face(corners):
        f = bm.faces.new([c[0] for c in corners])
        for loop, (_, px_x, row) in zip(f.loops, corners):
            loop[uv_layer].uv = uv(px_x, row)
        return f

    for upper, lower in zip(rings, rings[1:]):
        for k in range(segments):
            j = (k + 1) % segments
            face([upper[k], lower[k], lower[j], upper[j]])
    # Tampa e fundo fechados.
    top = bm.verts.new((0, 0, (GALLO_BASE_ROW - rows[0]) * scale + 0.002))
    bottom = bm.verts.new((0, 0, 0))
    for k in range(segments):
        j = (k + 1) % segments
        face([(top, 0.0, rows[0] - 2), rings[0][k], rings[0][j]])
        face([(bottom, 0.0, rows[-1]), rings[-1][j], rings[-1][k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("olive-oil-gallo")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("olive-oil-gallo", mesh)
    bpy.context.collection.objects.link(obj)
    # A projeção é ao longo de Y: a foto vê-se direita de -Y (a frente).
    label = printed("keep_olive_oil_gallo", "olive-oil-gallo.jpg")
    bsdf = label.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.16
    link(obj, label)
    smooth(obj, angle=60)
    path = os.path.join(OUT_DIR, "olive-oil.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True,
                              export_image_format="JPEG")
    print("EXPORTED", path)


if __name__ == "__main__":
    which = os.environ.get("PROPS", "all")
    if which in ("all", "pot-rack"):
        build_pot_rack()
    if which in ("all", "dish-rack"):
        build_dish_rack()
    if which in ("all", "pizza-box"):
        build_pizza_box()
    if which in ("all", "tableware"):
        build_tableware()
    if which in ("all", "olive-oil"):
        build_olive_oil()
