"""
Gera GLB da linha de montagem (Blender background).

Cores base alinhadas com apply-glb-pbr.ts para receber texturas PBR no viewer.
As coordenadas do Blender coincidem com as da cozinha: X direita, Y fundo,
Z para cima (exportação Y-up + rotação do glb-loader anulam-se).
-Y é a frente da cozinha; -X é o lado de onde chega o tapete ao forno.
Uso: Blender --background --python generate_assembly_assets.py
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "public", "models", "assembly-line")
)

METAL = (0xA7 / 255, 0xB0 / 255, 0xB6 / 255)
DARK = (0x29 / 255, 0x2D / 255, 0x32 / 255)
ORANGE = (0xE7 / 255, 0x78 / 255, 0x28 / 255)
BRICK = (0xA7 / 255, 0x5C / 255, 0x42 / 255)
DOUGH = (0xE5 / 255, 0xC2 / 255, 0x8C / 255)
EMBER = (0.85, 0.045, 0.012)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(channel):
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def make_material(name, srgb, metallic=0.2, roughness=0.5, emission=0.0):
    # O glTF guarda cores lineares; o viewer compara-as com hex sRGB.
    rgb = tuple(srgb_to_linear(channel) for channel in srgb)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission > 0 and "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return material


def assign(obj, material):
    if obj.data.materials:
        obj.data.materials[0] = material
    else:
        obj.data.materials.append(material)
    return obj


def cube(name, location, dimensions, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return assign(obj, material)


def cylinder(name, location, radius, depth, material, vertices=24, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    return assign(obj, material)


def uv_sphere(name, location, radius, material, scale=(1, 1, 1), segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments,
        ring_count=rings,
        radius=radius,
        location=location,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return assign(obj, material)


def export_glb(filepath, images="AUTO"):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_image_format=images,
    )
    print("EXPORTED", filepath)


def hemisphere(name, location, radius, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=48,
        ring_count=24,
        radius=radius,
        location=location,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(
        bm,
        geom=[vertex for vertex in bm.verts if vertex.co.z < -0.02],
        context="VERTS",
    )
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return assign(obj, material)


def segment(name, start, end, radius, material):
    """Cilindro entre dois pontos no plano YZ (x = start[0])."""
    dy = end[1] - start[1]
    dz = end[2] - start[2]
    length = math.hypot(dy, dz)
    # Rodar θ em X leva o eixo Z para (0, -sin θ, cos θ).
    angle = math.atan2(-dy, dz)
    middle = tuple((a + b) / 2 for a, b in zip(start, end))
    return cylinder(name, middle, radius, length, material, rotation=(angle, 0, 0))


def smooth_shading():
    """Superfícies lisas nos corpos redondos, arestas vivas nas tampas."""
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
        except (AttributeError, RuntimeError):
            bpy.ops.object.shade_smooth()


def build_robot():
    """Braço colaborativo de 6 eixos: carcaça branca, juntas escuras e LEDs ciano."""
    reset_scene()
    white = make_material("keep_robot_white", (0.93, 0.945, 0.955), 0.05, 0.22)
    dark = make_material("keep_robot_dark", (0.045, 0.05, 0.06), 0.4, 0.38)
    steel = make_material("keep_robot_steel", (0.62, 0.65, 0.68), 0.55, 0.3)
    led = make_material("keep_robot_led", (0.1, 0.85, 1.0), 0.0, 0.4, emission=3.2)

    def across(name, center, radius, length, material, vertices=40):
        """Cilindro com o eixo em X (articulação de dobra)."""
        return cylinder(name, center, radius, length, material, vertices=vertices, rotation=(0, math.pi / 2, 0))

    # Base fixa: placa, anel de LED e coluna rotativa.
    cylinder("base-plate", (0, 0, 0.015), 0.2, 0.03, dark, vertices=48)
    for i in range(6):
        angle = i * math.pi / 3
        cylinder(
            f"base-bolt-{i}",
            (math.cos(angle) * 0.17, math.sin(angle) * 0.17, 0.034),
            0.012,
            0.012,
            steel,
            vertices=8,
        )
    cylinder("base-column", (0, 0, 0.095), 0.145, 0.13, white, vertices=48)
    cylinder("base-led", (0, 0, 0.162), 0.1475, 0.012, led, vertices=48)
    cylinder("base-neck", (0, 0, 0.225), 0.125, 0.13, white, vertices=48)
    cylinder("base-ring", (0, 0, 0.292), 0.128, 0.012, dark, vertices=48)

    # Ombro: caixa de motor com tampas laterais.
    shoulder = (0, 0, 0.34)
    across("shoulder", shoulder, 0.115, 0.25, white)
    for side in (-1, 1):
        across(f"shoulder-cap-{side}", (side * 0.135, 0, 0.34), 0.092, 0.03, dark)
        across(f"shoulder-led-{side}", (side * 0.152, 0, 0.34), 0.055, 0.008, led, vertices=32)

    # Braço: tubo branco com uniões escuras e cabo exterior.
    elbow = (0, -0.04, 0.84)
    segment("upper-arm", shoulder, elbow, 0.07, white)
    segment("upper-arm-collar-low", (0, -0.005, 0.46), (0, -0.01, 0.485), 0.076, dark)
    segment("upper-arm-collar-high", (0, -0.03, 0.72), (0, -0.032, 0.745), 0.076, dark)
    # Cotovelo.
    across("elbow", elbow, 0.092, 0.23, white)
    for side in (-1, 1):
        across(f"elbow-cap-{side}", (side * 0.125, -0.04, 0.84), 0.072, 0.03, dark)
        across(f"elbow-led-{side}", (side * 0.142, -0.04, 0.84), 0.042, 0.008, led, vertices=32)

    # Antebraço.
    wrist = (0, -0.5, 0.8)
    segment("forearm", elbow, wrist, 0.056, white)
    segment("forearm-collar", (0, -0.28, 0.82), (0, -0.30, 0.818), 0.061, dark)
    # Punho de 3 eixos e ferramenta de dosagem.
    across("wrist-a", wrist, 0.058, 0.15, white)
    for side in (-1, 1):
        across(f"wrist-cap-{side}", (side * 0.085, -0.5, 0.8), 0.045, 0.02, dark)
    cylinder("wrist-b", (0, -0.5, 0.735), 0.047, 0.1, white, vertices=40)
    cylinder("wrist-b-ring", (0, -0.5, 0.682), 0.05, 0.012, dark, vertices=40)
    cylinder("tool-flange", (0, -0.5, 0.664), 0.04, 0.024, steel, vertices=32)
    build_robot_tools(white, dark, steel, led)

    rig_robot()
    # A ligação da mangueira roda com a ferramenta; as almofadas, com os dedos.
    set_parent(bpy.data.objects["tool-sauce-hose-port"], bpy.data.objects["joint-5-tool"])
    for suffix in ("a", "b"):
        set_parent(bpy.data.objects[f"tool-gripper-pad-{suffix}"], bpy.data.objects[f"tool-gripper-finger-{suffix}"])
    smooth_shading()
    export_glb(os.path.join(OUT_DIR, "robot-arm.glb"))


TOOL_X, TOOL_Y = 0, -0.5


def build_robot_tools(white, dark, steel, led):
    """Três ferramentas na mesma flange; o viewer mostra a do papel do braço.

    tool-sauce-*   bico doseador com a mangueira de molho ligada ao lado;
    tool-cheese-*  tremonha com grelha que espalha o queijo ralado;
    tool-gripper-* pinça de dois dedos que tira os toppings das cuvetes.
    """
    x, y = TOOL_X, TOOL_Y
    # Molho: corpo, anel de LED, bico cónico e ligação da mangueira (+Y).
    cylinder("tool-sauce-body", (x, y, 0.612), 0.034, 0.08, dark, vertices=32)
    cylinder("tool-sauce-led", (x, y, 0.568), 0.036, 0.008, led, vertices=32)
    bpy.ops.mesh.primitive_cone_add(
        vertices=24, radius1=0.028, radius2=0.008, depth=0.06, location=(x, y, 0.534), rotation=(math.pi, 0, 0)
    )
    nozzle = bpy.context.active_object
    nozzle.name = "tool-sauce-nozzle"
    assign(nozzle, steel)
    cylinder("tool-sauce-barb", (x, y + 0.045, 0.62), 0.011, 0.05, steel, vertices=12,
             rotation=(math.pi / 2, 0, 0))
    cylinder("tool-sauce-barb-ring", (x, y + 0.068, 0.62), 0.016, 0.01, dark, vertices=12,
             rotation=(math.pi / 2, 0, 0))
    # Ponto onde o viewer liga a mangueira.
    hose = bpy.data.objects.new("tool-sauce-hose-port", None)
    hose.location = (x, y + 0.075, 0.62)
    bpy.context.collection.objects.link(hose)

    # Queijo: tremonha larga de inox com grelha escura em baixo.
    cylinder("tool-cheese-neck", (x, y, 0.63), 0.03, 0.045, dark, vertices=32)
    bpy.ops.mesh.primitive_cone_add(
        vertices=32, radius1=0.075, radius2=0.035, depth=0.05, location=(x, y, 0.585), rotation=(math.pi, 0, 0)
    )
    hopper_top = bpy.context.active_object
    hopper_top.name = "tool-cheese-shoulder"
    assign(hopper_top, steel)
    cylinder("tool-cheese-hopper", (x, y, 0.53), 0.075, 0.06, steel, vertices=32)
    cylinder("tool-cheese-grid", (x, y, 0.498), 0.07, 0.006, dark, vertices=32)
    cylinder("tool-cheese-led", (x, y, 0.562), 0.077, 0.008, led, vertices=32)

    # Pinça: palma, LED e dois dedos (nós próprios, o viewer abre-os e fecha-os).
    cylinder("tool-gripper-body", (x, y, 0.625), 0.034, 0.05, dark, vertices=32)
    cylinder("tool-gripper-led", (x, y, 0.597), 0.036, 0.008, led, vertices=32)
    cube("tool-gripper-palm", (x, y, 0.578), (0.11, 0.045, 0.03), dark)
    for side, suffix in ((-1, "a"), (1, "b")):
        cube(f"tool-gripper-finger-{suffix}", (x + side * 0.035, y, 0.528), (0.014, 0.032, 0.075), steel)
        cube(f"tool-gripper-pad-{suffix}", (x + side * 0.029, y, 0.5), (0.004, 0.03, 0.022), dark)


# Cadeia de juntas para a animação do Sprint 3. Cada pivô fica no centro da
# articulação; rodar um pivô arrasta todas as peças e juntas a seguir.
#   joint-1-base     eixo Z (rotação da coluna)
#   joint-2-shoulder eixo X (ombro)
#   joint-3-elbow    eixo X (cotovelo)
#   joint-4-wrist    eixo X (punho)
#   joint-5-tool     eixo Z (rotação da ferramenta)
ROBOT_JOINTS = (
    ("joint-1-base", (0, 0, 0.03), ("base-column", "base-led", "base-neck", "base-ring")),
    ("joint-2-shoulder", (0, 0, 0.34), ("shoulder", "upper-arm")),
    ("joint-3-elbow", (0, -0.04, 0.84), ("elbow", "forearm")),
    ("joint-4-wrist", (0, -0.5, 0.8), ("wrist-a", "wrist-cap")),
    ("joint-5-tool", (0, -0.5, 0.735), ("wrist-b", "tool-")),
)


def empty(name, location, parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    bpy.context.view_layer.update()
    if parent is not None:
        set_parent(obj, parent)
    return obj


def set_parent(child, parent):
    """Liga ao pai sem mexer na posição no mundo."""
    world = child.matrix_world.copy()
    child.parent = parent
    child.matrix_world = world
    bpy.context.view_layer.update()


def rig_robot():
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    root = empty("robot-arm", (0, 0, 0))
    parent = root
    claimed = set()

    for name, location, prefixes in ROBOT_JOINTS:
        joint = empty(name, location, parent)
        for obj in meshes:
            if obj.name in claimed:
                continue
            if any(obj.name.startswith(prefix) for prefix in prefixes):
                set_parent(obj, joint)
                claimed.add(obj.name)
        parent = joint

    # Placa e parafusos ficam fixos na raiz.
    for obj in meshes:
        if obj.name not in claimed:
            set_parent(obj, root)


def make_glass(name):
    material = make_material(name, (0.85, 0.92, 0.95), 0.0, 0.05)
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Alpha"].default_value = 0.18
    if hasattr(material, "surface_render_method"):
        material.surface_render_method = "BLENDED"
    else:
        material.blend_method = "BLEND"
    return material


def flange_ring(name, z, inner, outer, thickness, material):
    """Anel metálico (flange) feito por um cilindro com o miolo removido."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=outer, depth=thickness, location=(0, 0, z))
    ring = bpy.context.active_object
    ring.name = name
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=inner, depth=thickness + 0.02, location=(0, 0, z))
    hole = bpy.context.active_object
    modifier = ring.modifiers.new("hole", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.solver = "EXACT"
    modifier.object = hole
    bpy.context.view_layer.objects.active = ring
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(hole, do_unlink=True)
    return assign(ring, material)


def build_dispenser():
    """Tubo de vidro vertical com a massa empilhada, como no dispensador da referência.

    Uma só massa espera no fundo do tubo: cai pela saída da caixa de inox
    direita para o tapete (numa base de metal), e, se ainda houver pedidos,
    cai outra lá de cima e pára no mesmo lugar (o viewer anima as duas).
    """
    reset_scene()
    metal = make_material("metal", METAL, 0.9, 0.32)
    dough = make_material("dough", DOUGH, 0.02, 0.9)
    glass = make_glass("keep_glass")
    glass.use_backface_culling = False
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.2

    cabinet_bottom = 0.3
    cabinet_top = 0.56
    tube_bottom = 0.58
    tube_top = 1.5
    # Largo o bastante para a maior massa (raio 0.215 m, 4 unidades de massa)
    # passar sem ser encolhida: a massa tem no tubo o mesmo tamanho que no tapete.
    tube_radius = 0.26
    flange_out = tube_radius + 0.05
    half_y = flange_out + 0.01
    back_x = -(flange_out + 0.02)

    # Duas pernas e um painel atrás (-X): a frente, virada para o tapete, fica
    # livre para a massa escorregar para fora.
    for index, y in enumerate((-(half_y - 0.03), half_y - 0.03)):
        cube(f"leg-{index}", (back_x, y, cabinet_bottom / 2), (0.035, 0.035, cabinet_bottom), metal)
    cube("back-panel", (back_x - 0.01, 0, cabinet_bottom / 2 + 0.03), (0.012, 2 * half_y - 0.06, cabinet_bottom - 0.06), metal)
    cube("foot", (back_x, 0, 0.01), (0.07, 2 * half_y, 0.02), metal)

    # Caixa de inox que suporta o tubo, com a saída da massa por baixo.
    cube("cabinet", (0, 0, (cabinet_bottom + cabinet_top) / 2), (2 * (half_y + 0.02), 2 * half_y, cabinet_top - cabinet_bottom), metal)
    flange_ring("outlet-flange", cabinet_bottom - 0.006, tube_radius, tube_radius + 0.03, 0.012, metal)
    outlet = bpy.data.objects.new("dispenser-outlet", None)
    outlet.location = (0, 0, cabinet_bottom - 0.012)
    bpy.context.collection.objects.link(outlet)

    # Tubo de vidro e flanges aparafusadas nas duas pontas.
    cylinder("glass-tube", (0, 0, (tube_bottom + tube_top) / 2), tube_radius, tube_top - tube_bottom, glass, vertices=48)
    flange_ring("flange-bottom", tube_bottom, tube_radius - 0.01, flange_out, 0.028, metal)
    flange_ring("flange-top", tube_top, tube_radius - 0.01, flange_out, 0.03, metal)
    for flange_z in (tube_bottom, tube_top):
        for i in range(12):
            angle = i * math.pi / 6
            cylinder(
                f"bolt-{flange_z}-{i}",
                (math.cos(angle) * (tube_radius + 0.03), math.sin(angle) * (tube_radius + 0.03), flange_z),
                0.008,
                0.012,
                metal,
                vertices=8,
            )

    # Quatro tirantes de inox entre as flanges seguram o tubo de vidro: o
    # dispensador lê-se como uma só peça, da caixa até ao tubo de cima.
    for i in range(4):
        angle = math.pi / 4 + i * math.pi / 2
        cylinder(f"tie-rod-{i}", (math.cos(angle) * (tube_radius + 0.03), math.sin(angle) * (tube_radius + 0.03),
                                  (tube_bottom + tube_top) / 2), 0.009, tube_top - tube_bottom, metal, vertices=12)

    # A massa que espera no fundo do tubo.
    rng = random.Random(3)
    for index in range(DOUGH_STACK):
        z = tube_bottom + 0.026 + index * DOUGH_SPACING
        disc = cylinder(f"dough-{index}", (rng.uniform(-0.006, 0.006), rng.uniform(-0.006, 0.006), z),
                        0.17 + rng.uniform(-0.004, 0.004), DOUGH_SPACING * 0.92, dough, vertices=40)
        disc.rotation_euler = (rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), 0)

    # O tubo de inox continua com o mesmo diâmetro do vidro, para a massa passar.
    cylinder("pipe", (0, 0, tube_top + 0.12), tube_radius, 0.2, metal, vertices=48)
    cylinder("pipe-collar", (0, 0, tube_top + 0.02), tube_radius + 0.018, 0.02, metal, vertices=48)
    export_glb(os.path.join(OUT_DIR, "dough-dispenser.glb"))


DOUGH_STACK = 1
DOUGH_SPACING = 0.026


# --------------------------------------------------------------
# FORNO A LENHA (VIS08)
# Cúpula de pedra lisa sobre uma bancada de inox, com lenha arrumada por
# baixo e chaminé de aço, como os fornos de pizzaria tradicionais. Tem duas
# bocas: uma virada para o tapete (entrada) e outra para os rolos de saída,
# para tirar a pizza cozida sem passar pela entrada.
# Os materiais com prefixo "keep_" mantêm a cor/textura do GLB no viewer
# (apply-glb-pbr.ts não os substitui); o inox (cor METAL) recebe a textura
# PBR de inox da cozinha.
# Medidas reais em metros: o viewer carrega o forno à escala 1.
# --------------------------------------------------------------

import tempfile

import numpy as np
from PIL import Image

TABLE_TOP = 0.95        # tampo da bancada (= altura das bancadas da linha)
SILL = 1.05             # lajedo interior = topo do tapete (a pizza entra a direito)
OVEN_RADIUS = 0.86      # raio exterior da cúpula
WALL = 0.09             # espessura da casca
DOME_SQUASH = 1.08     # cúpula alta, como nos fornos napolitanos
DOME_TOP = SILL + OVEN_RADIUS * DOME_SQUASH
CHIMNEY_TOP = 2.3       # o viewer continua a chaminé daqui até ao teto
CHIMNEY_RADIUS = 0.2

MOUTHS = (
    # Boca virada para -X: o tapete encosta aqui, ao nível do lajedo.
    {"name": "entry", "theta": math.pi, "half": 0.27, "jamb": 0.17},
    # Boca de saída oposta à entrada (+X): dá para a mesa grande atrás dos fornos.
    {"name": "exit", "theta": 0.0, "half": 0.25, "jamb": 0.15},
)
COLLAR_OUT = 0.15       # quanto o arco da boca sai da cúpula
COLLAR_THICK = 0.1
MOUTH_FRONT = OVEN_RADIUS + COLLAR_OUT
EXIT_SPOT = 0.85        # onde a pizza cozida cai na mesa, no fim do tapete de saída do viewer
BRICK_RING = 0.07       # arco de tijolo refratário à volta de cada boca
FACADE = 0.66           # a cúpula é cortada por um plano vertical aqui: a fachada de cada boca
RAMP_TOP = 0.74         # na saída, a soleira desce daqui em rampa até à mesa
# Esteira do forno: uma malha de inox só, da largura da boca de saída, que
# continua o tapete da linha desde a boca de entrada, atravessa o lajedo (por
# baixo dos slots da frente), sai pela boca de saída e desce a rampa de pedra
# até ao fim dela. O viewer só a faz andar quando sai uma pizza.
BELT_START = -MOUTH_FRONT  # à frente da boca de entrada, onde acaba o tapete
BELT_BEND = 0.05        # raio da curva da malha no topo da rampa
BELT_HALF = 0.235       # meia largura (a boca de saída tem 0.25)
BELT_T = 0.006          # espessura da malha
BELT_TOP = SILL + 0.004 # topo da malha no lajedo (= topo dos slots)
BELT_END_TOP = TABLE_TOP + 0.004 + BELT_T  # topo da malha no fim da rampa
BELT_TILE = 0.1         # metros por repetição da textura da malha (4 varões)
BELT_RAIL = 0.01        # largura dos carris de cada lado da malha
RAMP_HALF = BELT_HALF + BELT_RAIL + 0.004  # a rampa de pedra é só a calha da esteira

# Slots do lajedo (x, y): duas filas ao meio, entre os dois fogos, à vista
# das duas bocas. São discos invisíveis no viewer: dão a posição e o espaço
# de cada pizza.
OVEN_SLOTS = (
    (-0.36, -0.18),
    (0.0, -0.18),
    (0.36, -0.18),
    (-0.18, 0.18),
    (0.18, 0.18),
)
SLOT_RADIUS = 0.17
# Dois fogos iguais, frente a frente nos lados sem boca (±Y), para a pizza
# cozer por igual; cada um com o seu nó (`oven-fire`, `oven-fire-2`).
FIRES = ((math.radians(90), "oven-fire", 11), (math.radians(270), "oven-fire-2", 12))
FIRE_DISTANCE = 0.56

STONE_TILE = 0.6        # metros por repetição da textura de pedra
AROUND_TILES = round(2 * math.pi * OVEN_RADIUS / STONE_TILE)
HEARTH_TILE = 0.6


# ------------------------------------------------------------- texturas

def periodic_noise(size, feature, rng):
    """Ruído suave e periódico (a textura repete sem costura)."""
    white = rng.standard_normal((size, size))
    freq = np.fft.fftfreq(size)
    fx, fy = np.meshgrid(freq, freq)
    radius = np.sqrt(fx * fx + fy * fy)
    filtered = np.real(np.fft.ifft2(np.fft.fft2(white) * np.exp(-(radius * feature) ** 2)))
    return (filtered - filtered.mean()) / (filtered.std() + 1e-9)


def stone_texture(size=1024, seed=7):
    """Reboco de pedra cinzento e salpicado, como a cúpula da referência."""
    rng = np.random.default_rng(seed)
    base = np.array([0.66, 0.645, 0.61])
    large = periodic_noise(size, 60, rng)
    mid = periodic_noise(size, 10, rng)
    fine = periodic_noise(size, 1.8, rng)
    grit = periodic_noise(size, 1.0, rng)
    shade = 1 + 0.025 * large + 0.03 * mid + 0.04 * fine
    image = base[None, None, :] * shade[:, :, None]
    dark = grit > 1.9
    light = fine > 2.2
    image[dark] *= 0.5
    image[light] = image[light] * 0.6 + 0.4 * np.array([0.86, 0.84, 0.8])
    return np.clip(image, 0, 1)


def charcoal_texture(size=1024, seed=9):
    """Reboco preto rugoso, como a cúpula da referência: cor e relevo."""
    rng = np.random.default_rng(seed)
    large = periodic_noise(size, 40, rng)
    mid = periodic_noise(size, 8, rng)
    fine = periodic_noise(size, 1.6, rng)
    height = 0.5 * large + 0.35 * mid + 0.25 * fine
    shade = 0.105 + 0.012 * large + 0.014 * mid + 0.012 * fine
    image = np.stack([shade, shade, shade * 1.04], axis=-1)
    flecks = fine > 2.3
    image[flecks] = image[flecks] * 0.4 + 0.6 * np.array([0.36, 0.35, 0.34])
    return np.clip(image, 0, 1), height


def normal_map(height, strength=2.5):
    """Mapa de normais (tangente, OpenGL) a partir de um relevo periódico."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    normal = np.stack([-dx * strength, dy * strength, np.ones_like(height)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return normal * 0.5 + 0.5


def firebrick_texture(size=512, seed=5):
    """Lajedo de tijolo refratário: 4 x 8 tijolos por repetição, juntas finas."""
    rng = np.random.default_rng(seed)
    rows, cols = 8, 4
    tones = rng.uniform(0.85, 1.08, (rows, cols))
    base = np.array([0.72, 0.55, 0.38])
    y, x = np.mgrid[0:size, 0:size] / size
    row = np.minimum((y * rows).astype(int), rows - 1)
    shifted = (x + (row % 2) * 0.5 / cols) % 1
    col = np.minimum((shifted * cols).astype(int), cols - 1)
    tone = tones[row, col]
    noise = periodic_noise(size, 6, rng)
    soot = periodic_noise(size, 90, rng)
    image = base[None, None, :] * (tone * (1 + 0.05 * noise) * (1 - 0.12 * np.clip(soot, 0, None)))[:, :, None]
    joint = ((y * rows) % 1 < 0.06) | ((shifted * cols) % 1 < 0.03)
    image[joint] = np.array([0.36, 0.32, 0.28])
    return np.clip(image, 0, 1)


def belt_texture(size=256):
    """Malha de inox de esteira de forno: varões de través (no sentido v) com
    as espirais de arame entre eles, sobre o fundo escuro do forno."""
    v, u = np.mgrid[0:size, 0:size] / size
    rods = 4
    phase = (u * rods) % 1
    rod = np.clip(1 - np.abs(phase - 0.5) / 0.16, 0, 1)
    # Espirais: arames na diagonal entre varões, alternando a inclinação.
    row = np.floor(u * rods).astype(int)
    slope = np.where(row % 2 == 0, 1, -1)
    coil = ((v * 8 + slope * phase * 0.5) % 1)
    wire = np.clip(1 - np.abs(coil - 0.5) / 0.12, 0, 1) * (np.abs(phase - 0.5) > 0.14)
    bright = np.maximum(rod ** 0.6 * 0.95, wire ** 0.7 * 0.75)
    base = np.array([0.07, 0.065, 0.06])
    steel = np.array([0.78, 0.79, 0.8])
    image = base[None, None, :] * (1 - bright[:, :, None]) + steel[None, None, :] * bright[:, :, None]
    return np.clip(image, 0, 1)


def packed_image(name, pixels):
    """Imagem guardada dentro do GLB (o exportador converte-a para JPEG)."""
    path = os.path.join(tempfile.gettempdir(), f"{name}.png")
    Image.fromarray((pixels * 255).astype(np.uint8)).save(path)
    image = bpy.data.images.load(path)
    image.name = name
    image.pack()
    return image


def textured_material(name, image, roughness, normal=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    material.node_tree.links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
    if normal is not None:
        try:
            normal.colorspace_settings.name = "Non-Color"
        except TypeError:
            pass
        normal_texture = nodes.new("ShaderNodeTexImage")
        normal_texture.image = normal
        normal_node = nodes.new("ShaderNodeNormalMap")
        material.node_tree.links.new(normal_texture.outputs["Color"], normal_node.inputs["Color"])
        material.node_tree.links.new(normal_node.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    return material


# ------------------------------------------------------------- geometria

def rgb255(color):
    return tuple(channel / 255 for channel in color)


def wrap_angle(angle):
    return (angle + math.pi) % (2 * math.pi) - math.pi


def dome_uv(obj):
    """UV cilíndricas em metros: u à volta, v ao longo do meridiano."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    world = obj.matrix_world
    for face in bm.faces:
        points = [world @ loop.vert.co for loop in face.loops]
        thetas = [math.atan2(point.y, point.x) for point in points]
        if max(thetas) - min(thetas) > math.pi:
            thetas = [theta + 2 * math.pi if theta < 0 else theta for theta in thetas]
        for loop, point, theta in zip(face.loops, points, thetas):
            if point.z > SILL:
                lift = max(-1.0, min(1.0, (point.z - SILL) / (OVEN_RADIUS * DOME_SQUASH)))
                height = SILL + OVEN_RADIUS * math.asin(lift)
            else:
                height = point.z
            # Um número inteiro de repetições à volta: a textura fecha sem costura.
            loop[uv_layer].uv = (theta / (2 * math.pi) * AROUND_TILES, height / STONE_TILE)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def box_uv(bm, tile, frame=None):
    """Projeção em caixa (em metros) para peças planas ou em arco."""
    uv_layer = bm.loops.layers.uv.verify()
    axes = frame or (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
    for face in bm.faces:
        normal = face.normal
        weights = [abs(normal.dot(axis)) for axis in axes]
        drop = weights.index(max(weights))
        keep = [axis for index, axis in enumerate(axes) if index != drop]
        for loop in face.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.dot(keep[0]) / tile, co.dot(keep[1]) / tile)


def object_box_uv(obj, tile):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    box_uv(bm, tile)
    bm.to_mesh(obj.data)
    bm.free()


def mesh_object(name, bm, material, extra_materials=()):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    for extra in extra_materials:
        mesh.materials.append(extra)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def smooth(obj, angle=40):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
    except (AttributeError, RuntimeError):
        bpy.ops.object.shade_smooth()


def mouth_frame(mouth):
    theta = mouth["theta"]
    radial = Vector((math.cos(theta), math.sin(theta), 0))
    tangent = Vector((-math.sin(theta), math.cos(theta), 0))
    return radial, tangent


def mouth_cutter(mouth):
    """Volume que abre a boca na casca e no interior do forno."""
    theta = mouth["theta"]
    half = mouth["half"]
    spring = SILL + mouth["jamb"]
    distance = OVEN_RADIUS

    bpy.ops.mesh.primitive_cube_add(size=1)
    box = bpy.context.active_object
    box.scale = (0.9, half * 2, mouth["jamb"] + 0.04)
    box.rotation_euler = (0, 0, theta)
    box.location = (math.cos(theta) * distance, math.sin(theta) * distance, SILL + mouth["jamb"] / 2 - 0.01)

    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=half, depth=0.9)
    arch = bpy.context.active_object
    arch.rotation_euler = (0, math.pi / 2, theta)
    arch.location = (math.cos(theta) * distance, math.sin(theta) * distance, spring)
    return [box, arch]


def carve(obj, cutters, thickness):
    bpy.context.view_layer.objects.active = obj
    # Casca fina: numa esfera sólida o boolean deixaria um "fundo" na boca.
    shell = obj.modifiers.new("shell", "SOLIDIFY")
    shell.thickness = thickness
    bpy.ops.object.modifier_apply(modifier=shell.name)
    for cutter in cutters:
        modifier = obj.modifiers.new("mouth", "BOOLEAN")
        modifier.operation = "DIFFERENCE"
        modifier.solver = "EXACT"
        modifier.object = cutter
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def arch_outline(half, spring, bottom, steps=18):
    points = [(-half, bottom), (-half, spring)]
    for i in range(1, steps):
        angle = math.pi - i / steps * math.pi
        points.append((math.cos(angle) * half, spring + math.sin(angle) * half))
    points += [(half, spring), (half, bottom)]
    return points


def arch_band(name, mouth, inner, outer, back, front, material, tile):
    """Peça em arco (do contorno inner ao outer), de back a front ao longo da boca."""
    radial, tangent = mouth_frame(mouth)
    bm = bmesh.new()

    def ring(points, distance):
        return [bm.verts.new(radial * distance + tangent * t + Vector((0, 0, z))) for t, z in points]

    inner_back, inner_front = ring(inner, back), ring(inner, front)
    outer_back, outer_front = ring(outer, back), ring(outer, front)
    count = len(inner)
    for i in range(count - 1):
        bm.faces.new((inner_front[i], inner_front[i + 1], outer_front[i + 1], outer_front[i]))
        bm.faces.new((inner_back[i], outer_back[i], outer_back[i + 1], inner_back[i + 1]))
        bm.faces.new((inner_back[i], inner_back[i + 1], inner_front[i + 1], inner_front[i]))
        bm.faces.new((outer_back[i], outer_front[i], outer_front[i + 1], outer_back[i + 1]))
    for k in (0, count - 1):
        bm.faces.new((inner_back[k], inner_front[k], outer_front[k], outer_back[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, tile, (radial, tangent, Vector((0, 0, 1))))
    return mesh_object(name, bm, material)


def facade_outline(points, distance):
    """A elipse da cúpula no plano da fachada, com os ângulos dos pontos dados
    (vistos do centro da base da boca): o contorno exterior da fachada."""
    chord = math.sqrt(OVEN_RADIUS ** 2 - distance ** 2)
    height = OVEN_RADIUS * DOME_SQUASH * math.sqrt(1 - (distance / OVEN_RADIUS) ** 2)
    outline = []
    for t, z in points:
        angle = math.atan2(z - SILL, t)
        outline.append((chord * math.cos(angle), SILL + height * math.sin(angle)))
    return outline


def mouth_collar(mouth, material, brick):
    """Fachada plana onde a cúpula é cortada, com a boca alta em arco e um
    arco de tijolo refratário à volta, como nos fornos de pizzaria."""
    spring = SILL + mouth["jamb"]
    half = mouth["half"]
    opening = arch_outline(half, spring, SILL)
    front = FACADE + 0.012
    facade = arch_band(f"mouth-{mouth['name']}-arch", mouth, opening, facade_outline(opening, front),
                       FACADE - 0.1, front, material, STONE_TILE)
    smooth(facade, 50)
    ring = arch_band(f"mouth-{mouth['name']}-brick-arch", mouth, arch_outline(half - 0.004, spring, SILL),
                     arch_outline(half + BRICK_RING, spring, SILL), front - 0.02, front + 0.014, brick, 0.3)
    smooth(ring, 50)
    return facade


def facade_cutter(mouth):
    """Tira a calota da cúpula à frente da fachada."""
    radial, _ = mouth_frame(mouth)
    bpy.ops.mesh.primitive_cube_add(size=1)
    box = bpy.context.active_object
    box.scale = (1.0, 2.2, 2.2)
    box.rotation_euler = (0, 0, mouth["theta"])
    centre = radial * (FACADE + 0.5)
    box.location = (centre.x, centre.y, SILL + 1.0)
    return box


def mouth_landing(mouth, stone):
    """Soleira de pedra sob a boca, do tampo da bancada ao lajedo.

    Na boca de saída a soleira desce em rampa até à mesa: a pizza cozida
    escorrega por ela para fora do forno.
    """
    radial, tangent = mouth_frame(mouth)
    half = (mouth["half"] + BRICK_RING) + 0.03
    start, end = FACADE - 0.09, OVEN_RADIUS + COLLAR_OUT
    top = SILL - 0.003

    def prism(name, profile, width):
        bm = bmesh.new()
        sides = []
        for t in (-width, width):
            sides.append([bm.verts.new(radial * r + tangent * t + Vector((0, 0, z))) for r, z in profile])
        count = len(profile)
        for i in range(count):
            j = (i + 1) % count
            bm.faces.new((sides[0][i], sides[0][j], sides[1][j], sides[1][i]))
        bm.faces.new(sides[0])
        bm.faces.new(list(reversed(sides[1])))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        box_uv(bm, STONE_TILE, (radial, tangent, Vector((0, 0, 1))))
        return mesh_object(name, bm, stone)

    if mouth["name"] == "exit":
        # Debaixo do arco, toda a largura; daí para fora só a calha da
        # esteira (malha e carris), que desce em rampa: a pedra não fica à
        # vista ao lado da esteira.
        under = FACADE + 0.04
        sill = prism(f"mouth-{mouth['name']}-sill",
                     [(start, TABLE_TOP), (start, top), (under, top), (under, TABLE_TOP)], half)
        prism(f"mouth-{mouth['name']}-ramp",
              [(under - 0.01, TABLE_TOP), (under - 0.01, top), (RAMP_TOP, top), (end, TABLE_TOP + 0.004),
               (end, TABLE_TOP)], RAMP_HALF)
    else:
        sill = prism(f"mouth-{mouth['name']}-sill", [(start, TABLE_TOP), (start, top), (end, top), (end, TABLE_TOP)],
                     half)

    # Pontos por onde o viewer leva as pizzas: à frente da boca (ao fundo da
    # rampa, na mesa, na saída) e, na saída, o topo da rampa.
    def marker(name, distance, z):
        point = radial * distance
        node = bpy.data.objects.new(name, None)
        node.location = (point.x, point.y, z)
        bpy.context.collection.objects.link(node)

    if mouth["name"] == "exit":
        # Sobre a esteira de saída: onde começa, o topo da rampa e o fim.
        marker("oven-belt-start", BELT_START, BELT_TOP)
        marker("oven-exit-top", RAMP_TOP, BELT_TOP)
        marker("oven-exit", MOUTH_FRONT, BELT_END_TOP)
    else:
        marker(f"oven-{mouth['name']}", MOUTH_FRONT, SILL)
    return sill


def exit_belt(steel):
    """A esteira de saída (`oven-exit-belt`): a malha corre ao longo de +X, da
    entrada do lajedo à boca de saída e rampa abaixo até ao fim da pedra. U
    é a distância ao longo dela (em BELT_TILE), V o través; o viewer desliza
    a textura em U para a pôr a andar. Carris de inox de cada lado e um rolo
    em cada ponta."""
    # Pouco metálica: com reflexos fortes a malha via-se como uma chapa lisa.
    belt_mat = textured_material("keep_oven_belt", packed_image("oven-belt", belt_texture()), 0.5)
    belt_mat.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.35
    # A malha dobra em curva no topo da rampa (uma peça só, sem vinco).
    slope = math.atan2(BELT_TOP - BELT_END_TOP, MOUTH_FRONT - RAMP_TOP)
    reach = BELT_BEND * math.tan(slope / 2)
    a = (RAMP_TOP - reach, BELT_TOP)
    b = (RAMP_TOP + reach * math.cos(slope), BELT_TOP - reach * math.sin(slope))
    bend = [((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * RAMP_TOP + t * t * b[0],
             (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * BELT_TOP + t * t * b[1]) for t in (0, 0.25, 0.5, 0.75, 1)]
    path = [(BELT_START, BELT_TOP), *bend, (MOUTH_FRONT, BELT_END_TOP)]
    along = [0.0]
    for (x0, z0), (x1, z1) in zip(path, path[1:]):
        along.append(along[-1] + math.hypot(x1 - x0, z1 - z0))

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    top, bottom = [], []
    for (x, z) in path:
        top.append([bm.verts.new((x, y, z)) for y in (-BELT_HALF, BELT_HALF)])
        bottom.append([bm.verts.new((x, y, z - BELT_T)) for y in (-BELT_HALF, BELT_HALF)])
    for i in range(len(path) - 1):
        f = bm.faces.new((top[i][0], top[i + 1][0], top[i + 1][1], top[i][1]))
        for loop, (a, side) in zip(f.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))):
            loop[uv_layer].uv = (along[a] / BELT_TILE, (side * 2 - 1) * BELT_HALF / BELT_TILE)
        bm.faces.new((bottom[i][1], bottom[i + 1][1], bottom[i + 1][0], bottom[i][0]))
        for side in (0, 1):
            quad = (top[i][side], bottom[i][side], bottom[i + 1][side], top[i + 1][side])
            bm.faces.new(quad if side == 0 else tuple(reversed(quad)))
    for end in (0, len(path) - 1):
        quad = (top[end][0], top[end][1], bottom[end][1], bottom[end][0])
        bm.faces.new(quad if end == 0 else tuple(reversed(quad)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    smooth(mesh_object("oven-exit-belt", bm, belt_mat), angle=30)

    # Carris laterais, um pouco acima da malha, a seguir o mesmo caminho
    # (acabam a direito no fim da pedra).
    rail_w = BELT_RAIL
    for side in (-1, 1):
        rail = bmesh.new()
        rings = []
        for (x, z) in path:
            rings.append([rail.verts.new((x, side * (BELT_HALF + w), z + dz))
                          for w, dz in ((0, 0.007), (rail_w, 0.007), (rail_w, -0.009), (0, -0.009))])
        for a, b in zip(rings, rings[1:]):
            for k in range(4):
                rail.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
        rail.faces.new(rings[0])
        rail.faces.new(tuple(reversed(rings[-1])))
        bmesh.ops.recalc_face_normals(rail, faces=rail.faces)
        mesh_object("oven-belt-rail", rail, steel)
    # Rolos nas pontas (a malha dá a volta neles), sem passar do fim da pedra.
    roller = BELT_T * 0.9
    for (x, z), inward in ((path[0], 1), (path[-1], -1)):
        cylinder("oven-belt-roller", (x + inward * roller, 0, z - BELT_T / 2), roller, BELT_HALF * 2 + 0.004, steel,
                 vertices=16, rotation=(math.pi / 2, 0, 0))


def add_log(name, middle, axis, radius, length, z, wood, wood_end, rng):
    """Um toro rachado: casca escura, topos claros, um pouco torto."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=11, radius=radius, depth=length, location=(middle.x, middle.y, z))
    log = bpy.context.active_object
    log.name = name
    log.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
    log.rotation_euler.rotate_axis("Z", rng.uniform(0, math.pi))
    assign(log, wood)
    for side in (-1, 1):
        end = middle + axis * side * (length / 2 + 0.002)
        bpy.ops.mesh.primitive_cylinder_add(vertices=11, radius=radius * 0.9, depth=0.006, location=(end.x, end.y, z))
        cap = bpy.context.active_object
        cap.name = f"{name}-end-{'ab'[side > 0]}"
        cap.rotation_euler = log.rotation_euler.copy()
        assign(cap, wood_end)


def add_wood_fire(wood, wood_end, ash, ember, theta, name, seed):
    """Lenha encostada ao fundo, do lado do fogo: uma pilha de toros, os da
    frente a arder sobre a cinza e as brasas.

    As chamas não são geometria: o viewer anima-as com partículas no nó
    `oven-fire`, para tremeluzirem e crescerem quando há pizzas a cozer.
    """
    centre = Vector((math.cos(theta), math.sin(theta), 0)) * FIRE_DISTANCE
    along = Vector((-math.sin(theta), math.cos(theta), 0))
    inward = Vector((-math.cos(theta), -math.sin(theta), 0))
    rng = random.Random(seed)

    bed = uv_sphere(f"{name}-ash-bed", (centre.x, centre.y, SILL + 0.004), 1.0, ash, scale=(0.34, 0.2, 0.012),
                    segments=24, rings=8)
    bed.rotation_euler = (0, 0, theta + math.pi / 2)

    # A pilha, encostada à parede: três camadas, cada toro deitado ao longo dela.
    layers = ((-0.17, -0.09, -0.01, 0.07), (-0.13, -0.05, 0.03), (-0.09, -0.01))
    index = 0
    for level, offsets in enumerate(layers):
        for offset in offsets:
            radius = rng.uniform(0.034, 0.044)
            length = rng.uniform(0.36, 0.46)
            middle = centre + inward * offset + along * rng.uniform(-0.05, 0.05)
            axis = (along + inward * rng.uniform(-0.08, 0.08)).normalized()
            add_log(f"{name}-log-{index}", middle, axis, radius, length, SILL + radius + level * 0.068, wood, wood_end, rng)
            index += 1

    # À frente da pilha, os toros que ardem, cruzados.
    # (Sem chegar aos slots do meio.)
    front = centre + inward * 0.08
    for middle, axis, radius, length, lift in (
        (front + along * 0.05, (along * 0.9 + inward * 0.4).normalized(), 0.042, 0.34, 0.0),
        (front - along * 0.06, (along * 0.9 - inward * 0.4).normalized(), 0.04, 0.32, 0.0),
        (front, (along * 0.2 + inward).normalized(), 0.036, 0.28, 0.07),
    ):
        add_log(f"{name}-log-{index}", middle, axis, radius, length, SILL + radius + lift, wood, wood_end, rng)
        index += 1

    for index in range(22):
        offset = along * rng.uniform(-0.24, 0.24) + inward * rng.uniform(0.04, 0.2)
        point = centre + offset
        uv_sphere(f"{name}-ember-{index}", (point.x, point.y, SILL + 0.012), rng.uniform(0.012, 0.024), ember,
                  scale=(1.2, 0.9, 0.5), segments=8, rings=5)

    anchor = bpy.data.objects.new(name, None)
    anchor.location = (front.x, front.y, SILL + 0.07)
    bpy.context.collection.objects.link(anchor)


def build_oven():
    reset_scene()
    colour, relief = charcoal_texture()
    stone = textured_material("keep_oven_stone", packed_image("oven-charcoal", colour), 0.62,
                              normal=packed_image("oven-charcoal-normal", normal_map(relief)))
    hearth = textured_material("keep_hearth", packed_image("oven-hearth", firebrick_texture()), 0.92)
    soot = make_material("keep_soot", rgb255((0x2A, 0x22, 0x1D)), 0.0, 0.95)
    slot = make_material("keep_oven_slot", rgb255((0x5A, 0x4A, 0x3E)), 0.0, 0.9)
    wood = make_material("keep_wood", rgb255((0x4A, 0x32, 0x20)), 0.0, 0.92)
    wood_end = make_material("keep_wood_end", rgb255((0xB0, 0x84, 0x55)), 0.0, 0.85)
    ash = make_material("keep_ash", rgb255((0x55, 0x50, 0x4C)), 0.0, 0.98)
    ember = make_material("keep_ember", (1.0, 0.36, 0.06), 0.0, 0.85, emission=2.0)

    # A bancada (comum aos dois fornos), a lenha e a mesa de saída são do
    # viewer: o modelo começa no tampo da bancada.
    spot = bpy.data.objects.new("oven-exit-spot", None)
    spot.location = (MOUTH_FRONT + EXIT_SPOT, 0, TABLE_TOP)
    bpy.context.collection.objects.link(spot)

    # Plinto e cúpula: uma casca contínua de pedra com as bocas abertas.
    # O topo do plinto fica sob o lajedo (as duas faces no mesmo plano lutavam).
    plinth_top = SILL - 0.006
    plinth = cylinder("oven-plinth", (0, 0, (TABLE_TOP + plinth_top) / 2), OVEN_RADIUS, plinth_top - TABLE_TOP,
                      stone, vertices=96)
    # Na saída a rampa de pedra substitui o plinto (sem degrau a meio dela).
    for mouth in MOUTHS:
        if mouth["name"] != "exit":
            continue
        radial, _ = mouth_frame(mouth)
        bpy.ops.mesh.primitive_cube_add(size=1)
        cut = bpy.context.active_object
        cut.scale = (0.6, RAMP_HALF * 2, 0.3)
        cut.rotation_euler = (0, 0, mouth["theta"])
        centre = radial * (RAMP_TOP + 0.3)
        cut.location = (centre.x, centre.y, TABLE_TOP + 0.05)
        modifier = plinth.modifiers.new("ramp", "BOOLEAN")
        modifier.operation = "DIFFERENCE"
        modifier.solver = "EXACT"
        modifier.object = cut
        bpy.context.view_layer.objects.active = plinth
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cut, do_unlink=True)
    dome_uv(plinth)
    dome = hemisphere("oven-dome", (0, 0, SILL), OVEN_RADIUS, stone, scale=(1, 1, DOME_SQUASH))
    inner = hemisphere("soot-dome", (0, 0, SILL), OVEN_RADIUS - WALL, soot,
                       scale=(1, 1, DOME_SQUASH * (OVEN_RADIUS - WALL * 1.2) / (OVEN_RADIUS - WALL)))
    cutters = [part for mouth in MOUTHS for part in mouth_cutter(mouth)] + [facade_cutter(mouth) for mouth in MOUTHS]
    carve(dome, cutters, 0.05)
    carve(inner, cutters, -0.03)
    for cutter in cutters:
        bpy.data.objects.remove(cutter, do_unlink=True)
    dome_uv(dome)
    smooth(plinth)
    smooth(dome)
    smooth(inner)

    for mouth in MOUTHS:
        mouth_collar(mouth, stone, hearth)
        mouth_landing(mouth, stone)
    exit_belt(make_material("oven_belt_frame", METAL, 0.85, 0.35))

    floor = cylinder("hearth", (0, 0, SILL - 0.009), OVEN_RADIUS - WALL + 0.01, 0.02, hearth, vertices=64)
    # O lajedo vai até à parede (para lá do topo da rampa): debaixo da
    # esteira, onde ela começa a descer, é cortado, senão a borda dele fura-a.
    for mouth in MOUTHS:
        if mouth["name"] != "exit":
            continue
        radial, _ = mouth_frame(mouth)
        bpy.ops.mesh.primitive_cube_add(size=1)
        cut = bpy.context.active_object
        cut.scale = (0.4, RAMP_HALF * 2, 0.1)
        cut.rotation_euler = (0, 0, mouth["theta"])
        centre = radial * (RAMP_TOP - BELT_BEND + 0.2)
        cut.location = (centre.x, centre.y, SILL)
        modifier = floor.modifiers.new("belt", "BOOLEAN")
        modifier.operation = "DIFFERENCE"
        modifier.solver = "EXACT"
        modifier.object = cut
        bpy.context.view_layer.objects.active = floor
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cut, do_unlink=True)
    object_box_uv(floor, HEARTH_TILE)

    for theta, name, seed in FIRES:
        add_wood_fire(wood, wood_end, ash, ember, theta, name, seed)
    for index, (x, y) in enumerate(OVEN_SLOTS):
        cylinder(f"oven-slot-{index}", (x, y, SILL + 0.002), SLOT_RADIUS, 0.004, slot, vertices=32)

    # Chaminé larga e preta, com a mesma textura da cúpula, a sair do topo;
    # o viewer continua-a até ao teto com o mesmo raio.
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=CHIMNEY_RADIUS * 1.45, radius2=CHIMNEY_RADIUS, depth=0.18,
                                    location=(0, 0, DOME_TOP + 0.02))
    flare = bpy.context.active_object
    flare.name = "chimney-flare"
    assign(flare, stone)
    dome_uv(flare)
    chimney = cylinder("chimney", (0, 0, (DOME_TOP + CHIMNEY_TOP) / 2), CHIMNEY_RADIUS, CHIMNEY_TOP - DOME_TOP,
                       stone, vertices=48)
    dome_uv(chimney)
    smooth(flare)
    smooth(chimney)

    report_bounds("pizza-oven")
    export_glb(os.path.join(OUT_DIR, "pizza-oven.glb"), images="JPEG")


def report_bounds(label):
    """Medidas do modelo: o viewer carrega-o com estas (escala 1)."""
    low = Vector((math.inf,) * 3)
    high = Vector((-math.inf,) * 3)
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            low = Vector(map(min, low, point))
            high = Vector(map(max, high, point))
    size = high - low
    print(f"BOUNDS {label} width(x)={size.x:.4f} depth(y)={size.y:.4f} height(z)={size.z:.4f} "
          f"min={tuple(round(v, 3) for v in low)}")
    # O viewer centra a caixa em x, y: posições a partir do centro da caixa.
    centre = (low + high) / 2
    for obj in bpy.data.objects:
        if obj.type == "EMPTY":
            point = obj.matrix_world.translation
            print(f"POINT {obj.name} from-centre=({point.x - centre.x:.4f}, {point.y - centre.y:.4f}) z={point.z:.4f}")


if __name__ == "__main__":
    # ASSETS=oven (ou robot,dispenser,oven) gera só esses modelos.
    targets = os.environ.get("ASSETS", "robot,dispenser,oven").split(",")
    if "robot" in targets:
        build_robot()
    if "dispenser" in targets:
        build_dispenser()
    if "oven" in targets:
        build_oven()
    print("DONE", OUT_DIR)
