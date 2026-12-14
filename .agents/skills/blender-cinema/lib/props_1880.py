import os
import bpy
import bmesh
import math
import random
from mathutils import Vector, Euler
from eevee53_lookdev import link_obj


def _box(bm, sz, pos, bev=0.02, mat_idx=0, rot_euler=(0, 0, 0)):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=sz, verts=tmp.verts)
    if bev > 0:
        bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bev, segments=1, affect="EDGES")
    m_tr = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    m_tr.translation = Vector(pos)
    bmesh.ops.transform(tmp, matrix=m_tr, verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = mat_idx
    m = bpy.data.meshes.new("_tp")
    tmp.to_mesh(m)
    tmp.free()
    bm.from_mesh(m)
    bpy.data.meshes.remove(m)


def build_frontier_bank_vault(mats, col, location=(-5.8, 3.0, 0.0), with_vault=True):
    """Build 1880s Frontier Wooden Building Facade (+ optional Heavy Open Iron Vault Safe & Gold Bullion for Bank!)."""
    bm = bmesh.new()
    # Main wooden frontier false-front building (0=wood_building, 1=wood_dark, 2=vault_steel, 3=brass, 4=window_warm)
    _box(bm, (6.4, 5.2, 5.2), (0.0, 0.0, 2.6), 0.04, 0)
    # Western false-front top parapet sign board
    _box(bm, (6.8, 0.45, 1.8), (0.0, -2.55, 5.8), 0.04, 1)
    # Porch roof overhang + wooden porch posts + wooden deck
    _box(bm, (6.8, 2.4, 0.22), (0.0, -3.5, 0.12), 0.02, 1)
    _box(bm, (6.8, 2.4, 0.18), (0.0, -3.5, 3.45), 0.02, 1, rot_euler=(math.radians(8.0), 0, 0))
    for px in (-2.9, -1.3, 1.3, 2.9):
        _box(bm, (0.22, 0.22, 3.35), (px, -4.45, 1.78), 0.015, 1)
    # Warm glowing windows flanking the center doorway/vault
    for wx in (-2.1, 2.1):
        _box(bm, (1.15, 0.18, 1.45), (wx, -2.62, 2.0), 0.02, 1)
        _box(bm, (0.95, 0.22, 1.25), (wx, -2.64, 2.0), 0.01, 4)
    if with_vault:
        # Heavy open iron Bank Safe Vault + Gold Bullion & Coin Spill!
        _box(bm, (2.2, 1.6, 2.4), (0.0, -2.1, 1.35), 0.04, 2)
        _box(bm, (1.25, 0.22, 2.15), (-1.45, -3.35, 1.35), 0.03, 2, rot_euler=(0, 0, math.radians(-52.0)))
        mat_wh = Euler((math.pi * 0.5, 0, math.radians(-52.0))).to_matrix().to_4x4()
        mat_wh.translation = Vector((-1.58, -3.55, 1.38))
        r_w = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.28, radius2=0.28, depth=0.14, matrix=mat_wh)
        for f in {f for v in r_w["verts"] for f in v.link_faces}:
            f.material_index = 3
        for gx in (-0.35, 0.0, 0.35):
            for gz in (0.45, 0.62):
                _box(bm, (0.26, 0.45, 0.14), (gx, -2.35, gz), 0.015, 3)
        # Scattered gleaming gold coins spilled on porch!
        for cx, cy in [(-0.55, -3.1), (-0.22, -3.4), (0.18, -3.25), (0.52, -3.55), (0.05, -3.75)]:
            mc = Euler((0, 0, 0)).to_matrix().to_4x4()
            mc.translation = Vector((cx, cy, 0.25))
            r_c = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.06, radius2=0.06, depth=0.02, matrix=mc)
            for f in {f for v in r_c["verts"] for f in v.link_faces}:
                f.material_index = 3
    else:
        # Clean wooden frontier depot doorway (for Border Post!)
        _box(bm, (1.35, 0.20, 2.35), (0.0, -2.62, 1.30), 0.02, 1)
        _box(bm, (0.75, 0.24, 0.85), (0.0, -2.64, 1.85), 0.01, 4)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("FrontierBankMesh")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("FrontierBank", m)
    for mt in (mats["wood_building"], mats["wood_dark"], mats["vault_steel"], mats["brass"], mats["window_warm"]):
        o.data.materials.append(mt)
    o.location = location
    link_obj(o, col)
    return o


def build_telegraph_office_desk(mats, col, location=(0.0, 0.0, 0.0)):
    """Build Warm Wooden 1880s Telegraph Office Room + Desk + Gleaming 3D Brass Morse Key for Shot 3B!"""
    bm = bmesh.new()
    # Back paneled wall + wooden side wall + desk + vintage brass Morse key!
    # 0=wood_building, 1=wood_dark, 2=brass, 3=vault_steel, 4=window_warm, 5=electric_gold
    _box(bm, (7.0, 0.3, 4.5), (0.0, 2.2, 2.25), 0.02, 0)
    _box(bm, (0.3, 6.0, 4.5), (-3.2, 0.0, 2.25), 0.02, 0)
    _box(bm, (7.0, 6.0, 0.2), (0.0, 0.0, -0.1), 0.01, 1)
    # Warm sunlit window frame on back wall
    _box(bm, (2.2, 0.35, 1.9), (1.35, 2.15, 2.15), 0.03, 1)
    _box(bm, (1.95, 0.38, 1.65), (1.35, 2.13, 2.15), 0.01, 4)
    # Heavy oak telegraph desk
    _box(bm, (2.4, 1.05, 0.10), (0.0, 0.0, 0.92), 0.02, 1)
    for lx in (-1.05, 1.05):
        for ly in (-0.42, 0.42):
            _box(bm, (0.12, 0.12, 0.92), (lx, ly, 0.46), 0.01, 1)
    # Vintage Brass Telegraph Sounder & Morse Key on desk!
    _box(bm, (0.36, 0.26, 0.05), (0.18, -0.18, 0.99), 0.008, 1)
    _box(bm, (0.28, 0.16, 0.04), (0.18, -0.18, 1.03), 0.006, 2)
    # Twin brass wire coils
    for cx in (0.12, 0.24):
        mc = Euler((0, 0, 0)).to_matrix().to_4x4()
        mc.translation = Vector((cx, -0.12, 1.11))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.045, radius2=0.045, depth=0.14, matrix=mc)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2
    # Paper tape reel & lamp on left side of desk
    ml = Euler((0, 0, 0)).to_matrix().to_4x4()
    ml.translation = Vector((-0.78, 0.18, 1.15))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.14, radius2=0.06, depth=0.35, matrix=ml)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 2
    ms = Euler((0, 0, 0)).to_matrix().to_4x4()
    ms.translation = Vector((-0.78, 0.18, 1.42))
    r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.14, matrix=ms)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 4

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("TelegraphOfficeMesh")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("TelegraphOffice", m)
    for mt in (mats["wood_building"], mats["wood_dark"], mats["brass"], mats["vault_steel"], mats["window_warm"]):
        o.data.materials.append(mt)
    o.location = location
    link_obj(o, col)

    # Separate animated Morse Key lever arm + Spark sphere!
    bm_k = bmesh.new()
    _box(bm_k, (0.04, 0.24, 0.022), (0.0, -0.10, 0.0), 0.004, 0)
    mk = Euler((0, 0, 0)).to_matrix().to_4x4()
    mk.translation = Vector((0.0, -0.20, 0.03))
    r = bmesh.ops.create_cone(bm_k, cap_ends=True, segments=14, radius1=0.038, radius2=0.038, depth=0.025, matrix=mk)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 1
    m_k = bpy.data.meshes.new("MorseKeyArmMesh")
    bm_k.to_mesh(m_k)
    bm_k.free()
    o_key = bpy.data.objects.new("MorseKeyArm", m_k)
    o_key.data.materials.append(mats["brass"])
    o_key.data.materials.append(mats["vault_steel"])
    o_key.location = (location[0] + 0.18, location[1] - 0.14, location[2] + 1.09)
    link_obj(o_key, col)

    # Electric Morse contact spark!
    bm_sp = bmesh.new()
    bmesh.ops.create_icosphere(bm_sp, subdivisions=2, radius=0.08)
    m_sp = bpy.data.meshes.new("MorseSparkMesh")
    bm_sp.to_mesh(m_sp)
    bm_sp.free()
    o_sp = bpy.data.objects.new("MorseSpark", m_sp)
    o_sp.data.materials.append(mats["electric_pulse"])
    o_sp.location = (location[0] + 0.18, location[1] - 0.25, location[2] + 1.08)
    o_sp.scale = (0.001, 0.001, 0.001)
    link_obj(o_sp, col)

    return o, o_key, o_sp


def build_water_tower_and_camp(mats, col, location=(-6.2, 22.0, 0.0)):
    """Build iconic 1880s Wooden Railroad Water Tower + Workers' Canvas Tents for Shot 5A!"""
    bm = bmesh.new()
    # 0=wood_building, 1=wood_dark, 2=bridge_iron, 3=canvas_tent
    # Tall timber stilts
    for sx in (-1.35, 1.35):
        for sy in (-1.35, 1.35):
            _box(bm, (0.28, 0.28, 6.2), (sx, sy, 3.1), 0.015, 1)
    _box(bm, (4.2, 4.2, 0.32), (0.0, 0.0, 6.25), 0.02, 1)
    # Cylindrical wooden water tank + 3 iron tension hoops + conical roof
    mt = Euler((0, 0, 0)).to_matrix().to_4x4()
    mt.translation = Vector((0.0, 0.0, 8.2))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=22, radius1=1.95, radius2=1.95, depth=3.6, matrix=mt)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0
    for hz in (7.0, 8.2, 9.4):
        mh = Euler((0, 0, 0)).to_matrix().to_4x4()
        mh.translation = Vector((0.0, 0.0, hz))
        r = bmesh.ops.create_cone(bm, cap_ends=False, segments=22, radius1=2.01, radius2=2.01, depth=0.14, matrix=mh)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2
    mr = Euler((0, 0, 0)).to_matrix().to_4x4()
    mr.translation = Vector((0.0, 0.0, 10.7))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=22, radius1=2.35, radius2=0.06, depth=1.55, matrix=mr)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 1
    # Side water delivery spout aimed toward tracks (+X)
    _box(bm, (2.2, 0.34, 0.34), (2.4, 0.0, 6.5), 0.02, 2, rot_euler=(0, math.radians(22.0), 0))

    # 3 Canvas A-frame workers' tents clustered nearby!
    for tx, ty, yaw in [(-3.6, -5.5, 22), (-1.2, -9.2, -18), (-4.8, 5.2, 35)]:
        m_tent = Euler((0, 0, math.radians(yaw))).to_matrix().to_4x4()
        m_tent.translation = Vector((tx, ty, 1.1))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=2.1, radius2=0.05, depth=2.3, matrix=m_tent)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 3

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("WaterTowerCampMesh")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("WaterTowerCamp", m)
    for mt_i in (mats["wood_building"], mats["wood_dark"], mats["bridge_iron"], mats["canvas_tent"]):
        o.data.materials.append(mt_i)
    o.location = location
    link_obj(o, col)
    return o


def build_stone_mountain_tunnel(mats, col, location=(0.0, 36.0, 0.0)):
    """Build Arched Cut-Stone Mountain Tunnel Portal with Dark Interior Void for Shot 5B!"""
    bm = bmesh.new()
    # 0=tunnel_stone, 1=canyon_cliff, 2=vault_steel (dark interior void)
    # Left & right stone portal piers + massive keystone arch!
    _box(bm, (2.4, 4.0, 6.2), (-3.8, 0.0, 3.1), 0.08, 0)
    _box(bm, (2.4, 4.0, 6.2), (3.8, 0.0, 3.1), 0.08, 0)
    _box(bm, (10.5, 4.2, 2.8), (0.0, 0.0, 7.6), 0.12, 0)
    # Arch voussoir blocks curving over the tunnel mouth
    for k in range(11):
        ang = math.pi * (k / 10.0)
        ax = math.cos(ang) * 3.1
        az = 4.6 + math.sin(ang) * 2.2
        _box(bm, (0.95, 4.35, 0.85), (ax, -0.05, az), 0.05, 0, rot_euler=(0, ang - math.pi * 0.5, 0))
    # Pitch-black tunnel interior box behind portal
    _box(bm, (6.0, 18.0, 7.2), (0.0, 10.5, 3.6), 0.0, 2)
    # Towering mountain cliff massif enveloping the tunnel!
    for mx, my, mz, msx, msy, msz in [
        (-13.0, 10.0, 10.0, 16.0, 24.0, 24.0),
        (13.0, 10.0, 10.0, 16.0, 24.0, 24.0),
        (0.0, 14.0, 18.5, 24.0, 22.0, 21.0),
    ]:
        _box(bm, (msx, msy, msz), (mx, my, mz), 1.4, 1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("MountainTunnelMesh")
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new("MountainTunnel", m)
    o.data.materials.append(mats["tunnel_stone"])
    o.data.materials.append(mats["canyon_cliff"])
    o.data.materials.append(mats["vault_steel"])
    o.location = location
    link_obj(o, col)
    return o


def build_railway_switch_and_buffer(mats, col, switch_y=4.0, buffer_y=18.0):
    """Build Hero Macro Red-Iron Railway Switch Lever + Dead-End Wooden Bumper Buffer for Shots 7B & 8C!"""
    # 1. Switch stand base at X = +1.95, Y = switch_y
    bm_st = bmesh.new()
    _box(bm_st, (0.55, 0.55, 0.45), (0.0, 0.0, 0.22), 0.02, 0)
    _box(bm_st, (0.14, 0.14, 1.55), (0.0, 0.0, 0.95), 0.015, 0)
    # Red diamond warning target vane at top
    _box(bm_st, (0.05, 0.45, 0.45), (0.0, 0.0, 1.85), 0.01, 1, rot_euler=(math.radians(45.0), 0, 0))
    m_st = bpy.data.meshes.new("SwitchStandMesh")
    bm_st.to_mesh(m_st)
    bm_st.free()
    o_st = bpy.data.objects.new("SwitchStand", m_st)
    o_st.data.materials.append(mats["bridge_iron"])
    o_st.data.materials.append(mats["red_paint"])
    o_st.location = (1.95, switch_y, 0.22)
    link_obj(o_st, col)

    # Animated Red Switch Lever Arm!
    bm_lv = bmesh.new()
    _box(bm_lv, (0.07, 0.07, 1.15), (0.0, 0.0, 0.58), 0.01, 1)
    # Heavy cast-iron counterweight ball
    mb = Euler((0, 0, 0)).to_matrix().to_4x4()
    mb.translation = Vector((0.0, 0.0, 0.85))
    r = bmesh.ops.create_uvsphere(bm_lv, u_segments=14, v_segments=10, radius=0.14, matrix=mb)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0
    m_lv = bpy.data.meshes.new("SwitchLeverMesh")
    bm_lv.to_mesh(m_lv)
    bm_lv.free()
    o_lv = bpy.data.objects.new("SwitchLever", m_lv)
    o_lv.data.materials.append(mats["bridge_iron"])
    o_lv.data.materials.append(mats["red_paint"])
    o_lv.location = (1.95, switch_y - 0.12, 0.48)
    o_lv.rotation_euler = Euler((math.radians(-42.0), 0, 0), "XYZ")
    link_obj(o_lv, col)

    # 2. Heavy Dead-End Timber & Iron Bumper Buffer at Y = buffer_y!
    bm_bf = bmesh.new()
    # 0=wood_dark, 1=red_paint, 2=bridge_iron
    _box(bm_bf, (2.6, 0.45, 0.55), (0.0, 0.0, 1.15), 0.03, 1)
    for sx in (-0.82, 0.82):
        _box(bm_bf, (0.28, 0.28, 1.65), (sx, 0.55, 0.72), 0.02, 0, rot_euler=(math.radians(32.0), 0, 0))
        _box(bm_bf, (0.28, 0.28, 1.65), (sx, -0.45, 0.72), 0.02, 0, rot_euler=(math.radians(-28.0), 0, 0))
    m_bf = bpy.data.meshes.new("TrackBufferMesh")
    bm_bf.to_mesh(m_bf)
    bm_bf.free()
    o_bf = bpy.data.objects.new("TrackBuffer", m_bf)
    o_bf.data.materials.append(mats["wood_dark"])
    o_bf.data.materials.append(mats["red_paint"])
    o_bf.data.materials.append(mats["bridge_iron"])
    o_bf.location = (0.0, buffer_y, 0.30)
    link_obj(o_bf, col)

    return o_st, o_lv, o_bf


def build_electric_pulse_bolt(mats, col, wire_x=3.30, wire_z=5.78):
    """Build Blinding Glowing Electric Telegraph Pulse Bolt that rockets along the copper wire!"""
    bm = bmesh.new()
    # Elongated bright plasma core + golden energy halo rings
    m_core = Euler((math.pi * 0.5, 0, 0)).to_matrix().to_4x4()
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.14, radius2=0.04, depth=4.6, matrix=m_core)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0
    m_hd = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_hd.translation = Vector((0.0, -2.1, 0.0))
    r2 = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=0.28, matrix=m_hd)
    for f in {f for v in r2["verts"] for f in v.link_faces}:
        f.material_index = 1
    m = bpy.data.meshes.new("ElectricPulseMesh")
    bm.to_mesh(m)
    bm.free()
    o = bpy.data.objects.new("ElectricPulseBolt", m)
    o.data.materials.append(mats["electric_pulse"])
    o.data.materials.append(mats["electric_gold"])
    o.location = (wire_x, 0.0, wire_z)
    link_obj(o, col)

    # Non-shadow cyan-gold point light riding on the electric bolt!
    ld = bpy.data.lights.new("PulseLight", type="POINT")
    ld.energy = 3200.0
    ld.color = (0.55, 0.90, 1.0)
    ld.use_shadow = False
    lo = bpy.data.objects.new("PulseLight", ld)
    lo.location = (0.0, -1.8, 0.0)
    lo.parent = o
    link_obj(lo, col)
    return o


def build_brake_sparks_cluster(mats, col, parent_obj):
    """Build 36 glowing elongated 3D brake spark streaks erupting from under locked locomotive wheels (Shot 8B)!"""
    sparks = []
    rng = random.Random(888)
    for side in (-1, 1):
        for wy in (-1.45, 0.25, 1.95):
            for k in range(6):
                bm = bmesh.new()
                bmesh.ops.create_cube(bm, size=1.0)
                bmesh.ops.scale(bm, vec=(0.018, rng.uniform(0.18, 0.42), 0.018), verts=bm.verts)
                m = bpy.data.meshes.new(f"Spark_{side}_{wy}_{k}")
                bm.to_mesh(m)
                bm.free()
                o = bpy.data.objects.new(f"BrakeSpark_{side}_{wy}_{k}", m)
                o.data.materials.append(mats["spark_orange"])
                o.parent = parent_obj
                link_obj(o, col)
                sparks.append((o, side * 0.72, wy, rng.uniform(0.0, 1.0), rng.uniform(-0.6, 0.6), rng.uniform(0.15, 0.85)))
    return sparks


# ==============================================================================
# V2 CINEMA PROPS: WESTERN SIGNBOARDS, BORDER TELEGRAPH RECEIVER, INSULATOR SPARKS
# ==============================================================================

def _make_sign_mat(name, img_filename):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    studio_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
    tex_path = os.path.join(studio_root, "assets", "char_textures", img_filename)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.72
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(tex_path, check_existing=True)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def attach_western_signboard(parent_building, col, sign_filename="sign_gold_bank.png", local_pos=(0.0, -2.82, 5.80), size_xz=(5.6, 1.55)):
    """Mount a crisp 1024px carved Western wooden signboard ('GOLD BANK', 'BORDER POST', 'TELEGRAPH') onto a building parapet!"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(size_xz[0], 0.08, size_xz[1]), verts=bm.verts)
    m = bpy.data.meshes.new(f"Sign_{sign_filename}_Mesh")
    bm.to_mesh(m)
    bm.free()
    uv = m.uv_layers.new(name="UVMap")
    hx, hz = size_xz[0] * 0.5, size_xz[1] * 0.5
    for poly in m.polygons:
        for li in poly.loop_indices:
            v = m.vertices[m.loops[li].vertex_index].co
            uv.data[li].uv = (max(0.0, min(1.0, (v.x + hx) / (2 * hx))), max(0.0, min(1.0, (v.z + hz) / (2 * hz))))
    o = bpy.data.objects.new(f"Sign_{sign_filename}", m)
    o.data.materials.append(_make_sign_mat(f"Mat_{sign_filename}", sign_filename))
    o.location = local_pos
    o.parent = parent_building
    link_obj(o, col)
    return o


def build_border_telegraph_receiver(mats, col, porch_desk_pos=(4.65, 10.6, 0.12), wire_pole_pt=(3.30, 11.5, 5.78)):
    """Build COMPLETE visual continuity for s06_b (Border Post Telegraph Reception!):
    1. Copper drop-wire descending from overhead telegraph line -> porcelain insulator on Border Post wall -> Brass Receiver!
    2. Porch wooden table + gleaming 3D Brass Telegraph Sounder & Paper Tape Printer!
    3. Animated yellow readable telegram paper tape ('BANDIT ON EXPRESS - STOP!') scrolling out of the brass printer!
    4. Cyan-gold electric spark & floating 3D Morse '· — ·' bars!
    """
    # 1. Copper drop-wire from overhead line down to porch receiver!
    cd = bpy.data.curves.new("BorderDropWire", type="CURVE")
    cd.dimensions = "3D"
    cd.bevel_depth = 0.016
    cd.bevel_resolution = 2
    sp = cd.splines.new("POLY")
    pts = [
        wire_pole_pt,
        (porch_desk_pos[0] + 0.15, porch_desk_pos[1] + 0.35, 3.85),
        (porch_desk_pos[0] + 0.15, porch_desk_pos[1] + 0.25, porch_desk_pos[2] + 1.12),
    ]
    sp.points.add(len(pts) - 1)
    for idx, p in enumerate(pts):
        sp.points[idx].co = (*p, 1.0)
    o_dw = bpy.data.objects.new("BorderDropWire", cd)
    o_dw.data.materials.append(mats["wire_copper"])
    link_obj(o_dw, col)

    # 2. Porch wooden telegraph table + brass receiver machine
    bm = bmesh.new()
    # 0=wood_dark, 1=brass, 2=vault_steel, 3=insulator
    _box(bm, (1.35, 0.85, 0.08), (0.0, 0.0, 0.92), 0.015, 0)
    for lx in (-0.58, 0.58):
        for ly in (-0.34, 0.34):
            _box(bm, (0.09, 0.09, 0.92), (lx, ly, 0.46), 0.01, 0)
    # Brass telegraph printer base & twin electromagnet coils & paper feed wheel!
    _box(bm, (0.52, 0.36, 0.06), (0.0, 0.0, 0.99), 0.008, 0)
    _box(bm, (0.42, 0.26, 0.08), (0.0, 0.0, 1.06), 0.008, 1)
    for cx in (-0.08, 0.08):
        mc = Euler((0, 0, 0)).to_matrix().to_4x4()
        mc.translation = Vector((cx, 0.05, 1.18))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.05, radius2=0.05, depth=0.16, matrix=mc)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 1
    # Brass paper reel disk
    mr = Euler((0, math.pi * 0.5, 0)).to_matrix().to_4x4()
    mr.translation = Vector((0.20, 0.0, 1.24))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=0.14, radius2=0.14, depth=0.05, matrix=mr)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 1
    # Wall porcelain insulator where drop wire enters
    mi = Euler((0, 0, 0)).to_matrix().to_4x4()
    mi.translation = Vector((0.15, 0.35, 3.73))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.065, radius2=0.045, depth=0.15, matrix=mi)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 3

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new("BorderTelegraphTableMesh")
    bm.to_mesh(m)
    bm.free()
    o_tbl = bpy.data.objects.new("BorderTelegraphTable", m)
    for mt in (mats["wood_dark"], mats["brass"], mats["vault_steel"], mats["insulator"]):
        o_tbl.data.materials.append(mt)
    o_tbl.location = porch_desk_pos
    link_obj(o_tbl, col)

    # 3. Animated Printing Yellow Telegram Tape ('BANDIT ON EXPRESS - STOP!') scrolling out left (-X)!
    bm_tp = bmesh.new()
    bmesh.ops.create_cube(bm_tp, size=1.0)
    bmesh.ops.scale(bm_tp, vec=(0.56, 0.015, 0.28), verts=bm_tp.verts)
    m_tp = bpy.data.meshes.new("BorderTelegramTapeMesh")
    bm_tp.to_mesh(m_tp)
    bm_tp.free()
    uv = m_tp.uv_layers.new(name="UVMap")
    for poly in m_tp.polygons:
        for li in poly.loop_indices:
            v = m_tp.vertices[m_tp.loops[li].vertex_index].co
            uv.data[li].uv = (max(0.0, min(1.0, (v.x + 0.28) / 0.56)), max(0.0, min(1.0, (v.z + 0.14) / 0.28)))
    o_tape = bpy.data.objects.new("BorderTelegramTape", m_tp)
    o_tape.data.materials.append(_make_sign_mat("Mat_TelegramTapePrint", "prop_telegram_paper.png"))
    o_tape.location = (porch_desk_pos[0] - 0.34, porch_desk_pos[1] - 0.14, porch_desk_pos[2] + 1.12)
    o_tape.rotation_euler = Euler((math.radians(-12.0), 0.0, math.radians(-22.0)), "XYZ")
    o_tape.scale = (0.01, 1.0, 1.0)
    link_obj(o_tape, col)

    # 4. Reception Spark Flash + Floating 3D Morse '· — ·' Symbols!
    bm_sp = bmesh.new()
    bmesh.ops.create_icosphere(bm_sp, subdivisions=2, radius=0.14)
    m_sp = bpy.data.meshes.new("BorderRecvSparkMesh")
    bm_sp.to_mesh(m_sp)
    bm_sp.free()
    o_sp = bpy.data.objects.new("BorderRecvSpark", m_sp)
    o_sp.data.materials.append(mats["electric_pulse"])
    o_sp.location = (porch_desk_pos[0], porch_desk_pos[1], porch_desk_pos[2] + 1.24)
    o_sp.scale = (0.001, 0.001, 0.001)
    link_obj(o_sp, col)

    bm_mf = bmesh.new()
    bmesh.ops.create_uvsphere(bm_mf, u_segments=10, v_segments=8, radius=0.055)
    for v in bm_mf.verts:
        v.co.x -= 0.22
    r_d = bmesh.ops.create_cube(bm_mf, size=1.0)
    bmesh.ops.scale(bm_mf, vec=(0.24, 0.04, 0.07), verts=r_d["verts"])
    m_dot2 = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_dot2.translation = Vector((0.22, 0.0, 0.0))
    bmesh.ops.create_uvsphere(bm_mf, u_segments=10, v_segments=8, radius=0.055, matrix=m_dot2)
    m_mf = bpy.data.meshes.new("MorseComicFXMesh")
    bm_mf.to_mesh(m_mf)
    bm_mf.free()
    o_mfx = bpy.data.objects.new("BorderMorseFX", m_mf)
    o_mfx.data.materials.append(mats["electric_gold"])
    o_mfx.location = (porch_desk_pos[0], porch_desk_pos[1], porch_desk_pos[2] + 1.55)
    o_mfx.scale = (0.001, 0.001, 0.001)
    link_obj(o_mfx, col)

    return {
        "drop_wire": o_dw,
        "table": o_tbl,
        "tape": o_tape,
        "spark": o_sp,
        "morse_fx": o_mfx,
        "wire_pts": pts,
    }


def build_insulator_spark_flashes(mats, col, pole_ys, wire_x=3.30, wire_z=5.84):
    """Build sequential cyan-gold spark orbs at each glass insulator (Recommendation #4: pop bright as electric pulse passes!)."""
    orbs = []
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.22)
    m = bpy.data.meshes.new("InsulatorSparkOrbMesh")
    bm.to_mesh(m)
    bm.free()
    m.materials.append(mats["electric_pulse"])
    for idx, py in enumerate(pole_ys):
        o = bpy.data.objects.new(f"InsSpark_{idx}", m)
        o.location = (wire_x, py, wire_z)
        o.scale = (0.001, 0.001, 0.001)
        link_obj(o, col)
        orbs.append((o, py))
    return orbs
