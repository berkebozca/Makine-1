"""
MAKINE PARTISI — 100% Original Sculpted Low-Poly 3D Character & Cosmetics Generator
Built from scratch using Blender Python (bmesh) — zero external assets.
Exports: public/models/original_character_kit.glb

Design principles:
- Stylized dark-industrial test subject proportions (~1.88 units tall):
  * Lanky legs (~48% of height) with cuffed heavy industrial work boots
  * Tapered cylindrical matte jumpsuit torso with sculpted shoulders & waist belt
  * Distinct neck with chunky industrial radio/tracking collar & status LED housing
  * Organic ovoid low-poly head (NOT boxy) with subtle brow/jaw & ears
  * Articulated upper arm, cuffed forearm, and sculpted hand with separated thumb
  * 5 outfit overlays + 9 original sculpted headwear/eyewear accessories
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(PROJECT_DIR, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)
OUT_PATH = os.path.join(OUT_DIR, "original_character_kit.glb")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color=(0.75, 0.75, 0.75, 1.0), rough=0.95, metal=0.02):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    return m


def add_mesh_object(name, bm, mat=None, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    # Auto box/smart UV projection via simple spherical/box unwrap so textures map cleanly
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if ay >= ax and ay >= az:
                uv_layer.data[li].uv = (v.x * 0.8 + 0.5, v.z * 0.8 + 0.5)
            elif ax >= ay and ax >= az:
                uv_layer.data[li].uv = (v.y * 0.8 + 0.5, v.z * 0.8 + 0.5)
            else:
                uv_layer.data[li].uv = (v.x * 0.8 + 0.5, v.y * 0.8 + 0.5)
    return obj


def create_lathe_rings(bm, rings, segments=12, cap_bottom=True, cap_top=True):
    """
    Creates an organic lofted low-poly tube from a list of rings:
    each ring = (z, rx, ry, y_offset)
    Blender uses Z-up; glTF exporter automatically converts to Y-up (+Z forward -> -Y in Blender)!
    Let's build facing -Y in Blender so in Three.js (+Y up, +Z forward) everything faces +Z cleanly!
    Wait: Blender glTF export maps Blender (X, Y, Z) -> glTF (X, Z, -Y).
    So Blender -Y becomes glTF +Z (forward)!
    """
    ring_verts = []
    for (z, rx, ry, y_off) in rings:
        verts = []
        for s in range(segments):
            ang = (s / segments) * math.tau
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry + y_off
            verts.append(bm.verts.new((x, y, z)))
        ring_verts.append(verts)

    for r in range(len(ring_verts) - 1):
        a = ring_verts[r]
        b = ring_verts[r + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((a[s], a[sn], b[sn], b[s]))

    if cap_bottom and ring_verts:
        bm.faces.new(list(reversed(ring_verts[0])))
    if cap_top and ring_verts:
        bm.faces.new(ring_verts[-1])
    return ring_verts


# ==============================================================================
# 1. ANATOMICAL BODY PARTS (Each centered at its local joint pivot!)
# ==============================================================================

def build_torso(mat_suit, mat_belt):
    # Pivot at hips (z = 0), extends up to neck base (z = 0.56)
    bm = bmesh.new()
    rings = [
        (0.00, 0.165, 0.115, 0.00),  # pelvis base
        (0.08, 0.175, 0.125, 0.00),  # hips
        (0.18, 0.155, 0.115, 0.005), # waist cinch
        (0.32, 0.185, 0.132, 0.00),  # ribcage
        (0.45, 0.228, 0.138, -0.005),# broad slumped industrial shoulders
        (0.52, 0.190, 0.115, -0.005),# upper trapezius slope
        (0.57, 0.092, 0.088, 0.00),  # collar opening
    ]
    create_lathe_rings(bm, rings, segments=12)

    # Subtle front jumpsuit zip placket strip (facing -Y -> glTF +Z)
    bmesh.ops.create_cube(
        bm,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.126, 0.34)) @ Matrix.Diagonal((0.045, 0.025, 0.36, 1.0)),
    )
    # Waist belt ring
    torso_obj = add_mesh_object("Part_Torso", bm, mat_suit, smooth=True)

    bm_belt = bmesh.new()
    belt_rings = [
        (0.11, 0.178, 0.128, 0.0),
        (0.17, 0.174, 0.125, 0.0),
    ]
    create_lathe_rings(bm_belt, belt_rings, segments=12)
    bmesh.ops.create_cube(
        bm_belt,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.132, 0.14)) @ Matrix.Diagonal((0.07, 0.03, 0.07, 1.0)),
    )
    add_mesh_object("Part_Belt", bm_belt, mat_belt, smooth=False)
    return torso_obj


def build_neck_and_collar(mat_skin, mat_collar, mat_led):
    # Pivot at top of torso (z = 0), neck reaches z = 0.15
    bm_neck = bmesh.new()
    neck_rings = [
        (-0.02, 0.074, 0.072, 0.0),
        (0.06, 0.064, 0.064, 0.0),
        (0.15, 0.068, 0.068, -0.004),
    ]
    create_lathe_rings(bm_neck, neck_rings, segments=10)
    add_mesh_object("Part_Neck", bm_neck, mat_skin, smooth=True)

    # Chunky industrial radio tracking collar around neck!
    bm_col = bmesh.new()
    col_rings = [
        (0.015, 0.112, 0.110, 0.005),
        (0.035, 0.124, 0.120, 0.005),
        (0.095, 0.124, 0.120, 0.005),
        (0.115, 0.106, 0.104, 0.005),
    ]
    create_lathe_rings(bm_col, col_rings, segments=10)

    # Side radio receiver module on left of collar
    bmesh.ops.create_cube(
        bm_col,
        size=1.0,
        matrix=Matrix.Translation((0.118, -0.02, 0.065)) @ Matrix.Diagonal((0.065, 0.10, 0.095, 1.0)),
    )
    # Rear battery pack on collar
    bmesh.ops.create_cube(
        bm_col,
        size=1.0,
        matrix=Matrix.Translation((0.0, 0.112, 0.065)) @ Matrix.Diagonal((0.12, 0.055, 0.085, 1.0)),
    )
    # Stubby antenna on side module
    bmesh.ops.create_cone(
        bm_col,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=0.011,
        radius2=0.006,
        depth=0.14,
        matrix=Matrix.Translation((0.13, 0.01, 0.16)) @ Matrix.Rotation(math.radians(12), 4, 'Y'),
    )
    add_mesh_object("Part_Collar", bm_col, mat_collar, smooth=False)

    # Glowing status LED plate on front-side of collar
    bm_led = bmesh.new()
    bmesh.ops.create_cube(
        bm_led,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.122, 0.066)) @ Matrix.Diagonal((0.055, 0.016, 0.028, 1.0)),
    )
    add_mesh_object("Part_CollarLED", bm_led, mat_led, smooth=False)


def build_head(mat_skin, mat_face):
    # Pivot at base of skull (z = 0), total head height ~0.31
    bm = bmesh.new()
    rings = [
        (0.00, 0.072, 0.076, 0.005),   # jaw base
        (0.04, 0.102, 0.112, -0.010),  # chin & lower jaw
        (0.11, 0.126, 0.132, -0.006),  # cheeks
        (0.18, 0.132, 0.138, 0.000),   # brow / temples
        (0.25, 0.122, 0.128, 0.006),   # forehead curve
        (0.30, 0.086, 0.092, 0.008),   # upper cranium
        (0.33, 0.035, 0.038, 0.006),   # crown
    ]
    create_lathe_rings(bm, rings, segments=14)

    # Sculpted nose bump (facing -Y)
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=5,
        radius1=0.024,
        radius2=0.010,
        depth=0.042,
        matrix=Matrix.Translation((0.0, -0.138, 0.135)) @ Matrix.Rotation(math.radians(-78), 4, 'X'),
    )

    # Subtle low-poly ears on +X and -X
    for side in (-1.0, 1.0):
        bmesh.ops.create_icosphere(
            bm,
            subdivisions=1,
            radius=0.032,
            matrix=Matrix.Translation((side * 0.132, 0.008, 0.155)) @ Matrix.Diagonal((0.45, 0.85, 1.25, 1.0)),
        )

    add_mesh_object("Part_Head", bm, mat_skin, smooth=True)

    # Curved UV-mapped Face Mask Plate hugging the front of the head for crisp painted eyes & mouth!
    bm_face = bmesh.new()
    cols = 6
    rows = 5
    grid = []
    for r in range(rows + 1):
        v_frac = r / rows  # 0 bottom (chin) -> 1 top (forehead)
        z = 0.055 + v_frac * 0.195
        # Slight vertical curve matching skull profile
        rad_scale = 0.94 + math.sin(v_frac * math.pi) * 0.105
        row_v = []
        for c in range(cols + 1):
            u_frac = c / cols  # 0 left -> 1 right
            ang = (u_frac - 0.5) * math.radians(98)
            x = math.sin(ang) * 0.134 * rad_scale
            y = -math.cos(ang) * 0.138 * rad_scale - 0.004
            row_v.append(bm_face.verts.new((x, y, z)))
        grid.append(row_v)

    for r in range(rows):
        for c in range(cols):
            bm_face.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))

    bmesh.ops.recalc_face_normals(bm_face, faces=bm_face.faces)
    mesh = bpy.data.meshes.new("Part_FacePlate")
    bm_face.to_mesh(mesh)
    bm_face.free()
    uv_layer = mesh.uv_layers.new(name="UVMap")
    # Assign exact clean [0..1] UVs to the face grid
    for r in range(rows):
        for c in range(cols):
            poly = mesh.polygons[r * cols + c]
            uvs = [
                (c / cols, r / rows),
                ((c + 1) / cols, r / rows),
                ((c + 1) / cols, (r + 1) / rows),
                (c / cols, (r + 1) / rows),
            ]
            for i, li in enumerate(poly.loop_indices):
                uv_layer.data[li].uv = uvs[i]
    for p in mesh.polygons:
        p.use_smooth = True
    obj_face = bpy.data.objects.new("Part_FacePlate", mesh)
    bpy.context.collection.objects.link(obj_face)
    obj_face.data.materials.append(mat_face)


def build_arms_and_hands(mat_suit, mat_glove):
    # Upper Arm: pivot at shoulder (z = 0), hangs down to elbow (z = -0.32)
    bm_ua = bmesh.new()
    rings_ua = [
        (0.03, 0.068, 0.068, 0.0),
        (-0.04, 0.072, 0.070, 0.0),
        (-0.18, 0.062, 0.060, 0.0),
        (-0.32, 0.056, 0.055, 0.0),
    ]
    create_lathe_rings(bm_ua, rings_ua, segments=10)
    add_mesh_object("Part_UpperArm", bm_ua, mat_suit, smooth=True)

    # Forearm with cuffed sleeve: pivot at elbow (z = 0), hangs down to wrist (z = -0.30)
    bm_fa = bmesh.new()
    rings_fa = [
        (0.02, 0.056, 0.055, 0.0),
        (-0.14, 0.054, 0.052, 0.0),
        (-0.26, 0.060, 0.058, 0.0),  # cuffed sleeve flare
        (-0.30, 0.046, 0.045, 0.0),  # wrist
    ]
    create_lathe_rings(bm_fa, rings_fa, segments=10)
    add_mesh_object("Part_Forearm", bm_fa, mat_suit, smooth=True)

    # Sculpted Hand / Heavy Glove (Left & Right mirrored): pivot at wrist (z = 0), extends to z = -0.17
    for label, side in (("Part_Hand_L", -1.0), ("Part_Hand_R", 1.0)):
        bm_h = bmesh.new()
        # Cuff + Palm
        palm_rings = [
            (0.015, 0.048, 0.046, 0.0),
            (-0.025, 0.054, 0.044, 0.0),
            (-0.095, 0.056, 0.036, -0.005),
            (-0.165, 0.046, 0.026, -0.012),  # curled fingers tip
        ]
        create_lathe_rings(bm_h, palm_rings, segments=8)
        # Distinct sculpted thumb angled forward/inward
        bmesh.ops.create_cone(
            bm_h,
            cap_ends=True,
            cap_tris=False,
            segments=6,
            radius1=0.021,
            radius2=0.015,
            depth=0.085,
            matrix=Matrix.Translation((-side * 0.045, -0.036, -0.082))
            @ Matrix.Rotation(math.radians(-26), 4, 'X')
            @ Matrix.Rotation(math.radians(side * 24), 4, 'Y'),
        )
        add_mesh_object(label, bm_h, mat_glove, smooth=True)


def build_legs_and_boots(mat_suit, mat_boot):
    # Long stylized legs (~48% of height!): Thigh = 0.40, Shin = 0.36, Boot = 0.16 -> total ~0.92
    bm_th = bmesh.new()
    rings_th = [
        (0.03, 0.082, 0.084, 0.0),
        (-0.06, 0.088, 0.090, 0.0),
        (-0.24, 0.076, 0.078, 0.0),
        (-0.40, 0.068, 0.070, 0.0),
    ]
    create_lathe_rings(bm_th, rings_th, segments=10)
    add_mesh_object("Part_Thigh", bm_th, mat_suit, smooth=True)

    bm_sh = bmesh.new()
    rings_sh = [
        (0.02, 0.068, 0.070, 0.0),
        (-0.18, 0.064, 0.066, 0.0),
        (-0.34, 0.070, 0.072, 0.0),  # slightly baggy cuff over boot
        (-0.37, 0.058, 0.060, 0.0),
    ]
    create_lathe_rings(bm_sh, rings_sh, segments=10)
    add_mesh_object("Part_Shin", bm_sh, mat_suit, smooth=True)

    # Chunky cuffed industrial work boot: pivot at ankle (z = 0), sole at z = -0.17
    bm_b = bmesh.new()
    ankle_rings = [
        (0.03, 0.064, 0.066, 0.005),
        (-0.06, 0.068, 0.072, 0.00),
        (-0.14, 0.072, 0.084, -0.015),
    ]
    create_lathe_rings(bm_b, ankle_rings, segments=10)
    # Chunky toe box protruding toward -Y (glTF +Z)
    bmesh.ops.create_cube(
        bm_b,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.075, -0.115)) @ Matrix.Diagonal((0.128, 0.165, 0.095, 1.0)),
    )
    # Thick rubber lugged sole plate
    bmesh.ops.create_cube(
        bm_b,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.048, -0.162)) @ Matrix.Diagonal((0.144, 0.245, 0.036, 1.0)),
    )
    add_mesh_object("Part_Boot", bm_b, mat_boot, smooth=False)


# ==============================================================================
# 2. ORIGINAL OUTFIT OVERLAYS (Mounted onto Torso pivot!)
# ==============================================================================

def build_outfits(mat_dark, mat_coat, mat_metal):
    # Outfit 1: Heavy rubber industrial apron
    bm_ap = bmesh.new()
    bmesh.ops.create_cube(
        bm_ap,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.142, 0.22)) @ Matrix.Diagonal((0.30, 0.024, 0.48, 1.0)),
    )
    # Lower apron skirt flap
    bmesh.ops.create_cube(
        bm_ap,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.145, -0.06)) @ Matrix.Diagonal((0.33, 0.022, 0.20, 1.0)),
    )
    # Neck & side straps
    for sx in (-0.10, 0.10):
        bmesh.ops.create_cube(
            bm_ap,
            size=1.0,
            matrix=Matrix.Translation((sx, -0.07, 0.50)) @ Matrix.Diagonal((0.03, 0.16, 0.03, 1.0)),
        )
    add_mesh_object("Outfit_Apron", bm_ap, mat_dark, smooth=False)

    # Outfit 2: Open stained industrial lab coat lapels + back tail
    bm_lc = bmesh.new()
    for sx in (-0.135, 0.135):
        bmesh.ops.create_cube(
            bm_lc,
            size=1.0,
            matrix=Matrix.Translation((sx, -0.138, 0.23)) @ Matrix.Diagonal((0.125, 0.032, 0.54, 1.0)),
        )
    # Back panel & lower coattails
    bmesh.ops.create_cube(
        bm_lc,
        size=1.0,
        matrix=Matrix.Translation((0.0, 0.140, 0.18)) @ Matrix.Diagonal((0.40, 0.035, 0.66, 1.0)),
    )
    for sx in (-0.195, 0.195):
        bmesh.ops.create_cube(
            bm_lc,
            size=1.0,
            matrix=Matrix.Translation((sx, 0.00, 0.18)) @ Matrix.Diagonal((0.04, 0.28, 0.62, 1.0)),
        )
    add_mesh_object("Outfit_LabCoat", bm_lc, mat_coat, smooth=False)

    # Outfit 3: Bolted steel industrial armor vest + oxygen cylinders on back
    bm_av = bmesh.new()
    bmesh.ops.create_cube(
        bm_av,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.142, 0.34)) @ Matrix.Diagonal((0.34, 0.045, 0.34, 1.0)),
    )
    bmesh.ops.create_cube(
        bm_av,
        size=1.0,
        matrix=Matrix.Translation((0.0, 0.142, 0.34)) @ Matrix.Diagonal((0.34, 0.045, 0.34, 1.0)),
    )
    for sx in (-0.12, 0.12):
        bmesh.ops.create_cube(
            bm_av,
            size=1.0,
            matrix=Matrix.Translation((sx, 0.0, 0.52)) @ Matrix.Diagonal((0.07, 0.28, 0.04, 1.0)),
        )
        # Twin back oxygen tanks
        bmesh.ops.create_cone(
            bm_av,
            cap_ends=True,
            cap_tris=False,
            segments=8,
            radius1=0.058,
            radius2=0.058,
            depth=0.38,
            matrix=Matrix.Translation((sx * 0.72, 0.205, 0.32)),
        )
    add_mesh_object("Outfit_ArmorVest", bm_av, mat_metal, smooth=False)

    # Outfit 4: Utility harness & workshop tool pouch
    bm_ov = bmesh.new()
    for sx in (-0.11, 0.11):
        bmesh.ops.create_cube(
            bm_ov,
            size=1.0,
            matrix=Matrix.Translation((sx, -0.140, 0.36)) @ Matrix.Diagonal((0.048, 0.025, 0.36, 1.0)),
        )
        bmesh.ops.create_cube(
            bm_ov,
            size=1.0,
            matrix=Matrix.Translation((sx, 0.138, 0.36)) @ Matrix.Diagonal((0.048, 0.025, 0.36, 1.0)),
        )
    # Front chest tool pocket + side pouch
    bmesh.ops.create_cube(
        bm_ov,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.150, 0.32)) @ Matrix.Diagonal((0.20, 0.038, 0.14, 1.0)),
    )
    bmesh.ops.create_cube(
        bm_ov,
        size=1.0,
        matrix=Matrix.Translation((0.185, -0.02, 0.14)) @ Matrix.Diagonal((0.06, 0.11, 0.11, 1.0)),
    )
    add_mesh_object("Outfit_Harness", bm_ov, mat_dark, smooth=False)


# ==============================================================================
# 3. 9 ORIGINAL SCULPTED HEADWEAR & EYEWEAR COSMETICS (Head-base local pivot!)
# ==============================================================================

def build_cosmetics(mat_yellow, mat_steel, mat_dark, mat_orange, mat_red, mat_khaki, mat_visor):
    # 1. Hard Hat (Industrial ribbed safety helmet)
    bm = bmesh.new()
    rings = [
        (0.22, 0.156, 0.162, 0.0),
        (0.27, 0.152, 0.158, 0.0),
        (0.33, 0.132, 0.138, 0.0),
        (0.37, 0.088, 0.095, 0.0),
        (0.39, 0.030, 0.032, 0.0),
    ]
    create_lathe_rings(bm, rings, segments=12)
    # Front visor brim
    bmesh.ops.create_cube(
        bm,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.155, 0.225)) @ Matrix.Diagonal((0.25, 0.12, 0.024, 1.0)),
    )
    # Top reinforcement rib
    bmesh.ops.create_cube(
        bm,
        size=1.0,
        matrix=Matrix.Translation((0.0, 0.0, 0.372)) @ Matrix.Diagonal((0.055, 0.26, 0.048, 1.0)),
    )
    add_mesh_object("Hat_HardHat", bm, mat_yellow, smooth=True)

    # 2. Heavy Steel Visor Helmet (Ballistic industrial dome + welded face shield)
    bm = bmesh.new()
    rings = [
        (0.14, 0.165, 0.172, 0.005),
        (0.24, 0.172, 0.178, 0.005),
        (0.33, 0.152, 0.158, 0.005),
        (0.39, 0.095, 0.100, 0.005),
        (0.41, 0.032, 0.032, 0.005),
    ]
    create_lathe_rings(bm, rings, segments=12)
    # Hinged armored front faceplate with recessed slit
    bmesh.ops.create_cube(
        bm,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.168, 0.225)) @ Matrix.Diagonal((0.26, 0.055, 0.075, 1.0)),
    )
    bmesh.ops.create_cube(
        bm,
        size=1.0,
        matrix=Matrix.Translation((0.0, -0.168, 0.110)) @ Matrix.Diagonal((0.26, 0.055, 0.095, 1.0)),
    )
    for sx in (-0.12, 0.12):
        bmesh.ops.create_cube(
            bm,
            size=1.0,
            matrix=Matrix.Translation((sx, -0.165, 0.170)) @ Matrix.Diagonal((0.04, 0.055, 0.06, 1.0)),
        )
    add_mesh_object("Hat_SteelHelmet", bm, mat_steel, smooth=False)

    # 3. Round Spectacles (Thin dark wire-frame round glasses)
    bm = bmesh.new()
    for sx in (-0.054, 0.054):
        # 12-segment ring for circular frame
        seg = 12
        r_out, r_in = 0.042, 0.032
        y_f, y_b = -0.152, -0.140
        v_of, v_if, v_ob, v_ib = [], [], [], []
        for s in range(seg):
            a = (s / seg) * math.tau
            cx, cz = sx + math.cos(a) * r_out, 0.185 + math.sin(a) * r_out
            ix, iz = sx + math.cos(a) * r_in, 0.185 + math.sin(a) * r_in
            v_of.append(bm.verts.new((cx, y_f, cz)))
            v_if.append(bm.verts.new((ix, y_f, iz)))
            v_ob.append(bm.verts.new((cx, y_b, cz)))
            v_ib.append(bm.verts.new((ix, y_b, iz)))
        for s in range(seg):
            sn = (s + 1) % seg
            bm.faces.new((v_of[s], v_of[sn], v_if[sn], v_if[s]))
            bm.faces.new((v_ib[s], v_ib[sn], v_ob[sn], v_ob[s]))
            bm.faces.new((v_of[s], v_ob[s], v_ob[sn], v_of[sn]))
            bm.faces.new((v_if[sn], v_ib[sn], v_ib[s], v_if[s]))
    # Nose bridge & ear temples
    bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation((0.0, -0.146, 0.188)) @ Matrix.Diagonal((0.032, 0.012, 0.012, 1.0))
    )
    for sx in (-0.118, 0.118):
        bmesh.ops.create_cube(
            bm, size=1.0, matrix=Matrix.Translation((sx, -0.065, 0.188)) @ Matrix.Diagonal((0.012, 0.165, 0.012, 1.0))
        )
    add_mesh_object("Hat_RoundGlasses", bm, mat_dark, smooth=False)

    # 4. Retro Dark Shades
    bm = bmesh.new()
    for sx in (-0.056, 0.056):
        bmesh.ops.create_cube(
            bm, size=1.0, matrix=Matrix.Translation((sx, -0.150, 0.184)) @ Matrix.Diagonal((0.095, 0.022, 0.054, 1.0))
        )
    bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation((0.0, -0.148, 0.194)) @ Matrix.Diagonal((0.23, 0.018, 0.018, 1.0))
    )
    for sx in (-0.122, 0.122):
        bmesh.ops.create_cube(
            bm, size=1.0, matrix=Matrix.Translation((sx, -0.068, 0.190)) @ Matrix.Diagonal((0.016, 0.17, 0.018, 1.0))
        )
    add_mesh_object("Hat_Shades", bm, mat_dark, smooth=False)

    # 5. Traffic Cone (Tilted industrial orange road cone with square rubber base)
    bm = bmesh.new()
    tilt = Matrix.Translation((0.0, 0.01, 0.295)) @ Matrix.Rotation(math.radians(-10), 4, 'X') @ Matrix.Rotation(math.radians(8), 4, 'Y')
    bmesh.ops.create_cube(
        bm, size=1.0, matrix=tilt @ Matrix.Diagonal((0.30, 0.30, 0.035, 1.0))
    )
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=10,
        radius1=0.125,
        radius2=0.026,
        depth=0.40,
        matrix=tilt @ Matrix.Translation((0.0, 0.0, 0.21)),
    )
    add_mesh_object("Hat_TrafficCone", bm, mat_orange, smooth=True)

    # 6. Worn Felt Top Hat
    bm = bmesh.new()
    rings = [
        (0.28, 0.225, 0.235, 0.0),
        (0.30, 0.225, 0.235, 0.0),
        (0.305, 0.140, 0.145, 0.0),
        (0.46, 0.145, 0.150, 0.0),
        (0.58, 0.162, 0.168, 0.0),
    ]
    create_lathe_rings(bm, rings, segments=12)
    add_mesh_object("Hat_TopHat", bm, mat_dark, smooth=True)

    # 7. Twin-Can Party Drink Helmet
    bm = bmesh.new()
    rings = [
        (0.23, 0.152, 0.158, 0.0),
        (0.32, 0.138, 0.144, 0.0),
        (0.38, 0.075, 0.080, 0.0),
    ]
    create_lathe_rings(bm, rings, segments=12)
    bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation((0.0, -0.148, 0.235)) @ Matrix.Diagonal((0.23, 0.11, 0.024, 1.0))
    )
    # Twin beverage cans on left & right brackets
    for sx in (-0.195, 0.195):
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=8,
            radius1=0.045,
            radius2=0.045,
            depth=0.145,
            matrix=Matrix.Translation((sx, -0.01, 0.30)),
        )
        # Bracket strut
        bmesh.ops.create_cube(
            bm, size=1.0, matrix=Matrix.Translation((sx * 0.72, -0.01, 0.28)) @ Matrix.Diagonal((0.09, 0.03, 0.03, 1.0))
        )
        # Straw tube curving down toward mouth
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=5,
            radius1=0.008,
            radius2=0.008,
            depth=0.22,
            matrix=Matrix.Translation((sx * 0.55, -0.14, 0.24))
            @ Matrix.Rotation(math.radians(32), 4, 'X')
            @ Matrix.Rotation(math.radians(-sx * 2.2), 4, 'Y'),
        )
    add_mesh_object("Hat_DrinkHelmet", bm, mat_red, smooth=True)

    # 8. Campaign / Drill Sergeant Hat
    bm = bmesh.new()
    rings = [
        (0.28, 0.255, 0.265, 0.0),
        (0.30, 0.255, 0.265, 0.0),
        (0.305, 0.138, 0.145, 0.0),
        (0.41, 0.112, 0.118, 0.0),
        (0.47, 0.038, 0.042, 0.0),
    ]
    create_lathe_rings(bm, rings, segments=8)
    add_mesh_object("Hat_DrillHat", bm, mat_khaki, smooth=False)

    # 9. Industrial Respirator Gas Mask
    bm = bmesh.new()
    # Molded rubber muzzle over lower face
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=8,
        radius1=0.088,
        radius2=0.056,
        depth=0.12,
        matrix=Matrix.Translation((0.0, -0.165, 0.115)) @ Matrix.Rotation(math.radians(-76), 4, 'X'),
    )
    # Twin side filter canisters
    for sx in (-0.095, 0.095):
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=8,
            radius1=0.046,
            radius2=0.046,
            depth=0.075,
            matrix=Matrix.Translation((sx, -0.162, 0.098)) @ Matrix.Rotation(math.radians(sx * 4.5), 4, 'Z') @ Matrix.Rotation(math.radians(90), 4, 'X'),
        )
    # Dual goggle rims
    for sx in (-0.055, 0.055):
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=8,
            radius1=0.042,
            radius2=0.042,
            depth=0.036,
            matrix=Matrix.Translation((sx, -0.148, 0.192)) @ Matrix.Rotation(math.radians(90), 4, 'X'),
        )
    # Head harness straps
    bmesh.ops.create_cube(
        bm, size=1.0, matrix=Matrix.Translation((0.0, 0.01, 0.192)) @ Matrix.Diagonal((0.28, 0.28, 0.032, 1.0))
    )
    add_mesh_object("Hat_GasMask", bm, mat_dark, smooth=False)


def main():
    clear_scene()

    mat_suit = make_mat("Mat_Suit", (0.72, 0.72, 0.70, 1.0), rough=0.96, metal=0.02)
    mat_belt = make_mat("Mat_Belt", (0.14, 0.14, 0.13, 1.0), rough=0.82, metal=0.05)
    mat_skin = make_mat("Mat_Skin", (0.82, 0.72, 0.62, 1.0), rough=0.92, metal=0.01)
    mat_face = make_mat("Mat_Face", (0.85, 0.75, 0.65, 1.0), rough=0.94, metal=0.01)
    mat_glove = make_mat("Mat_GloveBoot", (0.34, 0.28, 0.24, 1.0), rough=0.78, metal=0.02)
    mat_collar = make_mat("Mat_Collar", (0.23, 0.24, 0.20, 1.0), rough=0.82, metal=0.08)
    mat_led = make_mat("Mat_CollarLED", (0.35, 1.0, 0.42, 1.0), rough=0.3, metal=0.0)
    mat_dark = make_mat("Mat_DarkGear", (0.16, 0.17, 0.16, 1.0), rough=0.86, metal=0.06)
    mat_coat = make_mat("Mat_LabCoat", (0.76, 0.77, 0.72, 1.0), rough=0.95, metal=0.02)
    mat_metal = make_mat("Mat_SteelArmor", (0.38, 0.41, 0.39, 1.0), rough=0.75, metal=0.18)
    mat_yellow = make_mat("Mat_HardHat", (0.78, 0.62, 0.16, 1.0), rough=0.68, metal=0.05)
    mat_orange = make_mat("Mat_Cone", (0.84, 0.34, 0.10, 1.0), rough=0.72, metal=0.02)
    mat_red = make_mat("Mat_RedCap", (0.68, 0.22, 0.18, 1.0), rough=0.78, metal=0.04)
    mat_khaki = make_mat("Mat_Khaki", (0.48, 0.44, 0.31, 1.0), rough=0.92, metal=0.02)

    build_torso(mat_suit, mat_belt)
    build_neck_and_collar(mat_skin, mat_collar, mat_led)
    build_head(mat_skin, mat_face)
    build_arms_and_hands(mat_suit, mat_glove)
    build_legs_and_boots(mat_suit, mat_glove)
    build_outfits(mat_dark, mat_coat, mat_metal)
    build_cosmetics(mat_yellow, mat_metal, mat_dark, mat_orange, mat_red, mat_khaki, mat_led)

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
    )
    print("EXPORTED ORIGINAL CHARACTER KIT:", OUT_PATH)


if __name__ == "__main__":
    main()
