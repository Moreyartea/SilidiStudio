import bpy
import bmesh
import math
import os
from mathutils import Vector, Euler
from eevee53_lookdev import link_obj, make_bsdf_mat

STUDIO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
TEX_CACHE_DIR = os.path.join(STUDIO_ROOT, "assets", "char_textures")
ALL_EXPRESSIONS = [
    "smirk", "laugh_open", "focused_sprint", "strain_pull", "panic_duck",
    "shocked_wide", "reading_squint", "shout_command", "defeated_dizzy", "blink"
]


def add_inverted_hull_outline(obj, thickness=0.015, mat_ink=None):
    obj.data.materials.append(mat_ink)
    mod = obj.modifiers.new("InkOutline", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.material_offset = 1


def build_planar_front_uv(mesh, x_range, z_range, both_sides=False):
    uv_layer = mesh.uv_layers.new(name="UVMap")
    x0, x1 = x_range
    z0, z1 = z_range
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            u = (v.x - x0) / (x1 - x0)
            if (not both_sides) and v.y > 0.02:
                uv_layer.data[li].uv = (0.04, 0.04)
            else:
                w = (v.z - z0) / (z1 - z0)
                uv_layer.data[li].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, w)))


def make_textured_char_mat(name, img_path, rough=0.84):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Emission Strength"].default_value = 0.0  # STRICTLY NON-EMISSIVE!
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    tex.extension = "EXTEND"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def _make_unit_stick_mesh(name, radius=0.022):
    """Create a sleek stickman capsule segment spanning local Z = 0.0 -> 1.0 (scales cleanly along Z to any bone length!)."""
    if name in bpy.data.meshes:
        return bpy.data.meshes[name]
    bm = bmesh.new()
    m_c = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_c.translation = Vector((0, 0, 0.5))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=radius, radius2=radius, depth=1.0, matrix=m_c)
    # Smooth spherical joint caps at Z=0 and Z=1 so elbows & knees bend seamlessly with ZERO gap!
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=radius * 1.02)
    m_top = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_top.translation = Vector((0, 0, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=radius * 1.02, matrix=m_top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    return m


def solve_2bone_ik(p_root, p_target, L1, L2, pole_dir):
    """Exact analytical 2-Bone IK solver in 3D (Zero gimbal flip!).
    Returns (p_mid, p_end) in the same coordinate space as p_root & p_target.
    """
    p_root = Vector(p_root)
    p_target = Vector(p_target)
    pole_dir = Vector(pole_dir)

    diff = p_target - p_root
    dist = diff.length
    if dist < 1e-4:
        diff = Vector((0.0, 0.0, -1.0))
        dist = 1e-4

    # Clamp reachable distance cleanly so segments never collapse or tear apart
    min_d = abs(L1 - L2) + 0.015
    max_d = (L1 + L2) - 0.004
    d_clamped = max(min_d, min(max_d, dist))
    axis = diff.normalized()

    # Law of cosines for distance along axis from root to elbow/knee projection
    a = (L1 * L1 - L2 * L2 + d_clamped * d_clamped) / (2.0 * d_clamped)
    h_sq = max(0.0, L1 * L1 - a * a)
    h = math.sqrt(h_sq)

    # Orthogonalize pole_dir perpendicular to axis
    bend = pole_dir - axis * pole_dir.dot(axis)
    if bend.length < 1e-4:
        fallback = Vector((0.0, 1.0, 0.0)) if abs(axis.y) < 0.9 else Vector((1.0, 0.0, 0.0))
        bend = fallback - axis * fallback.dot(axis)
    bend.normalize()

    p_mid = p_root + axis * a + bend * h
    p_end = p_root + axis * d_clamped
    return p_mid, p_end


def _orient_stick_segment(obj, p0, p1, frame=None):
    """Place & orient a Z-unit stick mesh from p0 to p1."""
    vec = p1 - p0
    length = max(0.01, vec.length)
    obj.location = p0
    obj.rotation_euler = vec.to_track_quat("Z", "Y").to_euler()
    obj.scale = (1.0, 1.0, length)
    if frame is not None:
        obj.keyframe_insert("location", frame=frame)
        obj.keyframe_insert("rotation_euler", frame=frame)
        obj.keyframe_insert("scale", frame=frame)


def pose_arm_ik(rig, side, target_local, pole_local=None, frame=None):
    """Pose left ('L') or right ('R') slender 2-segment stick arm via exact 2-Bone IK in `body` local space!
    Character local space: +X = character's right (viewer left), -Y = character's front, +Z = up.
    Default elbow pole bends naturally outward & backward (+Y, ±X).
    """
    s = side.upper()
    if s == "L":
        p_sh = rig["shoulder_l"]
        u_obj, l_obj, h_obj = rig["upper_l"], rig["lower_l"], rig["hand_l"]
        default_pole = Vector((-0.65, 0.75, -0.15))
    else:
        p_sh = rig["shoulder_r"]
        u_obj, l_obj, h_obj = rig["upper_r"], rig["lower_r"], rig["hand_r"]
        default_pole = Vector((0.65, 0.75, -0.15))

    pole = Vector(pole_local) if pole_local is not None else default_pole
    L1, L2 = rig["arm_l1"], rig["arm_l2"]
    p_mid, p_end = solve_2bone_ik(p_sh, Vector(target_local), L1, L2, pole)
    _orient_stick_segment(u_obj, p_sh, p_mid, frame=frame)
    _orient_stick_segment(l_obj, p_mid, p_end, frame=frame)
    h_obj.location = p_end
    if frame is not None:
        h_obj.keyframe_insert("location", frame=frame)
    return p_end


def pose_arm_world_ik(rig, side, target_world, pole_local=None, frame=None):
    """LOCK the character's white gloved hand precisely onto ANY 3D WORLD POINT (e.g., switch lever handle, caboose rail, brake lever!).
    Must be called AFTER setting rig['root'] and rig['body'] transforms for that frame!
    """
    bpy.context.view_layer.update()
    body_mat_inv = rig["body"].matrix_world.inverted()
    target_local = body_mat_inv @ Vector(target_world)
    return pose_arm_ik(rig, side, target_local, pole_local=pole_local, frame=frame)


def pose_leg_ik(rig, side, foot_local, knee_pole_local=None, shoe_pitch_deg=0.0, frame=None):
    """Pose left ('L') or right ('R') slender 2-segment stick leg via exact 2-Bone IK in `body` local space!
    Default knee pole bends naturally FORWARD (-Y)!
    """
    s = side.upper()
    if s == "L":
        p_hip = rig["hip_l"]
        u_obj, l_obj, sh_obj = rig["thigh_l"], rig["shin_l"], rig["shoe_l"]
        default_pole = Vector((-0.15, -1.0, 0.15))
        base_yaw = math.radians(12.0)
    else:
        p_hip = rig["hip_r"]
        u_obj, l_obj, sh_obj = rig["thigh_r"], rig["shin_r"], rig["shoe_r"]
        default_pole = Vector((0.15, -1.0, 0.15))
        base_yaw = math.radians(-12.0)

    pole = Vector(knee_pole_local) if knee_pole_local is not None else default_pole
    L1, L2 = rig["leg_l1"], rig["leg_l2"]
    p_mid, p_end = solve_2bone_ik(p_hip, Vector(foot_local), L1, L2, pole)
    _orient_stick_segment(u_obj, p_hip, p_mid, frame=frame)
    _orient_stick_segment(l_obj, p_mid, p_end, frame=frame)
    sh_obj.location = p_end + Vector((0.0, -0.04, -0.02))
    sh_obj.rotation_euler = Euler((math.radians(shoe_pitch_deg), 0.0, base_yaw), "XYZ")
    if frame is not None:
        sh_obj.keyframe_insert("location", frame=frame)
        sh_obj.keyframe_insert("rotation_euler", frame=frame)
    return p_end


def pose_sprint_cycle(rig, phase_rad, lean_deg=14.0, frame=None):
    """1-line athletic cartoon high-knee sprint cycle with bent elbows & knees!"""
    s = math.sin(phase_rad)
    c = math.cos(phase_rad)
    # Body leans forward & bounces vertically
    rig["body"].location = (0.0, 0.0, abs(s) * 0.10)
    rig["body"].rotation_euler = Euler((math.radians(lean_deg), math.radians(4.0 * s), 0.0), "XYZ")
    if frame is not None:
        rig["body"].keyframe_insert("location", frame=frame)
        rig["body"].keyframe_insert("rotation_euler", frame=frame)

    # High-knee alternating stride (forward = -Y, back = +Y)
    fl_y = -0.26 * s
    fl_z = 0.03 + max(0.0, c) * 0.18
    fr_y = 0.26 * s
    fr_z = 0.03 + max(0.0, -c) * 0.18
    pose_leg_ik(rig, "L", (-0.12, fl_y, fl_z), shoe_pitch_deg=-22.0 * s, frame=frame)
    pose_leg_ik(rig, "R", (0.12, fr_y, fr_z), shoe_pitch_deg=22.0 * s, frame=frame)

    # Pumping bent stick arms opposite to legs
    pose_arm_ik(rig, "L", (-0.28, 0.20 * s - 0.10, 0.90 + 0.12 * max(0.0, -s)), frame=frame)
    if rig.get("sack") is None:
        pose_arm_ik(rig, "R", (0.28, -0.20 * s - 0.10, 0.90 + 0.12 * max(0.0, s)), frame=frame)
    else:
        # Clutch '$' gold sack tightly to chest/side while sprinting!
        pose_arm_ik(rig, "R", (0.30, -0.18, 0.92 + 0.04 * abs(s)), frame=frame)


def set_expression(rig, expr_name, frame=None):
    """Switch cleanly between any of the 10 expressive faces (guaranteed zero visibility-keyframe bugs!)."""
    heads = rig["heads"]
    chosen = expr_name if expr_name in heads else "smirk"
    for name, obj in heads.items():
        obj.scale = (1.0, 1.0, 1.0) if name == chosen else (0.0001, 0.0001, 0.0001)
        if frame is not None:
            obj.keyframe_insert("scale", frame=frame)


def show_comic_fx(rig, fx_name, scale_val=1.0, spin_deg=0.0, frame=None):
    """Toggle/animate integrated 2D-in-3D comic reaction FX: 'sweat', 'excl' (!), 'dizzy' (spinning stars)."""
    obj = rig["fx"].get(fx_name)
    if not obj:
        return
    sc = max(0.0001, float(scale_val))
    obj.scale = (sc, sc, sc)
    if fx_name == "dizzy":
        obj.rotation_euler.z = math.radians(spin_deg)
    if frame is not None:
        obj.keyframe_insert("scale", frame=frame)
        if fx_name == "dizzy":
            obj.keyframe_insert("rotation_euler", index=2, frame=frame)


def build_lit25d_character(
    name_prefix,
    col,
    location=(0.0, 0.0, 0.0),
    rotation_z_deg=0.0,
    role="bandit",
    scale=1.0,
    expressions=None,
    default_expr="smirk",
    with_gold_sack=False,
    with_telegram=False,
    with_handcuffs=False,
    with_cane=False,
):
    """Build V2 Lit 2.5D Character Rig with:
    - Slender 2-segment stickman arms & legs (radius 0.022m) + exact 2-Bone IK!
    - Multi-expression 1024px face swap (pass `expressions=['smirk', 'shocked_wide', ...]` to load only what shot needs -> fast!)
    - 3D Hats (bowler, sheriff Stetson, green operator visor, striped blue engineer cap, passenger fedora)
    - Props (held '$' gold sack, readable telegram paper, 3D iron handcuffs, brass cane) + 2D comic FX (!, sweat, dizzy stars)
    """
    if expressions is None:
        expressions = [default_expr, "shocked_wide"]
    if default_expr not in expressions:
        expressions = [default_expr] + list(expressions)

    mat_ink = make_bsdf_mat("Mat_Char_InkOutline", (0.015, 0.014, 0.014), roughness=0.95, backface_cull=True)
    mat_limb = make_bsdf_mat("Mat_Char_StickLimb", (0.020, 0.019, 0.021), roughness=0.78)
    mat_glove = make_bsdf_mat("Mat_Char_Glove", (0.88, 0.86, 0.82), roughness=0.78)
    mat_shoe = make_bsdf_mat("Mat_Char_Shoe", (0.045, 0.028, 0.020), roughness=0.28, coat=0.65)
    mat_brass = make_bsdf_mat("Mat_Char_Brass", (0.90, 0.68, 0.22), metallic=0.95, roughness=0.18)
    mat_steel = make_bsdf_mat("Mat_Char_SteelCuff", (0.68, 0.70, 0.74), metallic=0.94, roughness=0.22)
    mat_wood = make_bsdf_mat("Mat_Char_CaneWood", (0.14, 0.055, 0.025), roughness=0.32, coat=0.5)
    mat_sweat = make_bsdf_mat("Mat_Char_SweatDrop", (0.32, 0.72, 0.98), roughness=0.12, coat=0.9)
    mat_excl = make_bsdf_mat("Mat_Char_ExclRed", (0.92, 0.14, 0.10), roughness=0.35, coat=0.4)
    mat_star = make_bsdf_mat("Mat_Char_DizzyStar", (1.0, 0.84, 0.18), roughness=0.25, emission=(1.0, 0.78, 0.15), emission_str=2.2)

    vest_file = f"vest_{role}.png" if os.path.exists(os.path.join(TEX_CACHE_DIR, f"vest_{role}.png")) else "vest_bandit.png"
    mat_vest = make_textured_char_mat(f"Mat_Vest_{role}", os.path.join(TEX_CACHE_DIR, vest_file), rough=0.88)

    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.empty_display_size = 0.45
    root.location = location
    root.rotation_euler = Euler((0.0, 0.0, math.radians(rotation_z_deg)), "XYZ")
    root.scale = (scale, scale, scale)
    link_obj(root, col)

    body_piv = bpy.data.objects.new(f"{name_prefix}_Body", None)
    body_piv.parent = root
    link_obj(body_piv, col)

    # Organic Bean/Pear 2.5D Torso (Z = 0.52..1.24)
    bm_t = bmesh.new()
    bmesh.ops.create_uvsphere(bm_t, u_segments=26, v_segments=18, radius=1.0)
    for v in bm_t.verts:
        t_h = (v.co.z + 1.0) * 0.5
        w_prof = 0.250 * (1.06 - 0.24 * t_h + 0.08 * math.sin(t_h * math.pi))
        v.co.x *= w_prof
        v.co.y *= w_prof * 0.62
        v.co.z = 0.88 + v.co.z * 0.36
    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces)
    m_t = bpy.data.meshes.new(f"{name_prefix}_TorsoMesh")
    bm_t.to_mesh(m_t)
    bm_t.free()
    for p in m_t.polygons:
        p.use_smooth = True
    build_planar_front_uv(m_t, (-0.28, 0.28), (0.50, 1.26))
    o_torso = bpy.data.objects.new(f"{name_prefix}_Torso", m_t)
    o_torso.data.materials.append(mat_vest)
    add_inverted_hull_outline(o_torso, thickness=0.015, mat_ink=mat_ink)
    o_torso.parent = body_piv
    link_obj(o_torso, col)

    # Expressive Stylized Oval Head Pivot (slightly larger expressive head: 1.08x charm!)
    head_piv = bpy.data.objects.new(f"{name_prefix}_Head", None)
    head_piv.location = (0.0, 0.0, 1.26)
    head_piv.parent = body_piv
    link_obj(head_piv, col)

    bm_h = bmesh.new()
    bmesh.ops.create_uvsphere(bm_h, u_segments=28, v_segments=20, radius=1.0)
    for v in bm_h.verts:
        v.co.x *= 0.252
        v.co.y *= 0.175
        v.co.z = 0.255 + v.co.z * 0.280
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)

    heads = {}
    for expr in expressions:
        m_h = bpy.data.meshes.new(f"{name_prefix}_Head_{expr}_Mesh")
        bm_h.to_mesh(m_h)
        for p in m_h.polygons:
            p.use_smooth = True
        build_planar_front_uv(m_h, (-0.26, 0.26), (-0.02, 0.54))
        fpath = os.path.join(TEX_CACHE_DIR, f"face_{role}_{expr}.png")
        if not os.path.exists(fpath):
            fpath = os.path.join(TEX_CACHE_DIR, f"face_bandit_{expr}.png")
        mat_f = make_textured_char_mat(f"Mat_Face_{role}_{expr}", fpath, rough=0.84)
        o_h = bpy.data.objects.new(f"{name_prefix}_Head_{expr}", m_h)
        o_h.data.materials.append(mat_f)
        add_inverted_hull_outline(o_h, thickness=0.015, mat_ink=mat_ink)
        o_h.parent = head_piv
        o_h.scale = (1.0, 1.0, 1.0) if expr == default_expr else (0.0001, 0.0001, 0.0001)
        link_obj(o_h, col)
        heads[expr] = o_h
    bm_h.free()

    # Role-specific 3D Hat
    hat_piv = bpy.data.objects.new(f"{name_prefix}_Hat", None)
    hat_piv.location = (0.01, 0.0, 0.485)
    hat_piv.rotation_euler = Euler((math.radians(-4.0), math.radians(6.0), 0.0), "XYZ")
    hat_piv.parent = head_piv
    link_obj(hat_piv, col)

    bm_hat = bmesh.new()
    if role == "sheriff":
        mat_stetson = make_bsdf_mat("Mat_Hat_Stetson", (0.34, 0.22, 0.12), roughness=0.78)
        r_b = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=28, radius1=0.41, radius2=0.39, depth=0.032)
        for v in r_b["verts"]:
            v.co.z += (abs(v.co.x) ** 1.6) * 0.42 - (abs(v.co.y) ** 1.5) * 0.10
            v.co.y *= 0.88
        for f in {f for v in r_b["verts"] for f in v.link_faces}:
            f.material_index = 0
        r_c = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=24, radius1=0.23, radius2=0.19, depth=0.22)
        for v in r_c["verts"]:
            v.co.z += 0.12
            if v.co.z > 0.19:
                v.co.z -= 0.045 * max(0.0, 1.0 - abs(v.co.x) * 6.0)
            v.co.y *= 0.88
        for f in {f for v in r_c["verts"] for f in v.link_faces}:
            f.material_index = 0
        mat_rb = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_rb.translation = Vector((0, 0, 0.045))
        r_rb = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=24, radius1=0.236, radius2=0.232, depth=0.04, matrix=mat_rb)
        for v in r_rb["verts"]:
            v.co.y *= 0.88
        for f in {f for v in r_rb["verts"] for f in v.link_faces}:
            f.material_index = 1
        hat_mats = [mat_stetson, mat_brass]
    elif role == "operator":
        mat_visor = make_bsdf_mat("Mat_Hat_GreenVisor", (0.06, 0.44, 0.16), roughness=0.22, coat=0.75)
        mat_strap = make_bsdf_mat("Mat_Hat_Strap", (0.06, 0.05, 0.05), roughness=0.7)
        mat_st = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_st.translation = Vector((0, 0, -0.02))
        r_s = bmesh.ops.create_cone(bm_hat, cap_ends=False, segments=24, radius1=0.25, radius2=0.25, depth=0.05, matrix=mat_st)
        for v in r_s["verts"]:
            v.co.y *= 0.78
        for f in {f for v in r_s["verts"] for f in v.link_faces}:
            f.material_index = 1
        r_v = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=24, radius1=0.30, radius2=0.25, depth=0.022)
        for v in r_v["verts"]:
            if v.co.y > 0.02:
                v.co.y = 0.02
            v.co.y -= 0.13
            v.co.z -= 0.04 + abs(v.co.y) * 0.18
        for f in {f for v in r_v["verts"] for f in v.link_faces}:
            f.material_index = 0
        hat_mats = [mat_visor, mat_strap]
    elif role == "engineer":
        mat_cap = make_bsdf_mat("Mat_Hat_EngineerBlue", (0.14, 0.24, 0.44), roughness=0.76)
        mat_bill = make_bsdf_mat("Mat_Hat_EngineerBill", (0.05, 0.05, 0.06), roughness=0.45)
        r_d = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=24, radius1=0.245, radius2=0.26, depth=0.16)
        for v in r_d["verts"]:
            v.co.z += 0.08
            v.co.y *= 0.85
        for f in {f for v in r_d["verts"] for f in v.link_faces}:
            f.material_index = 0
        r_bl = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=20, radius1=0.25, radius2=0.23, depth=0.022)
        for v in r_bl["verts"]:
            if v.co.y > 0.0:
                v.co.y = 0.0
            v.co.y -= 0.12
            v.co.z += 0.005
        for f in {f for v in r_bl["verts"] for f in v.link_faces}:
            f.material_index = 1
        hat_mats = [mat_cap, mat_bill]
    else:
        # Bowler hat (Bandit charcoal+crimson, Passenger warm brown+gold)
        col_f = (0.042, 0.040, 0.046) if role == "bandit" else (0.28, 0.18, 0.12)
        col_r = (0.52, 0.06, 0.05) if role == "bandit" else (0.72, 0.54, 0.22)
        mat_felt = make_bsdf_mat(f"Mat_Hat_Bowler_{role}", col_f, roughness=0.76, coat=0.04)
        mat_rib = make_bsdf_mat(f"Mat_Hat_Rib_{role}", col_r, roughness=0.48)
        r_brim = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=28, radius1=0.33, radius2=0.31, depth=0.032)
        for v in r_brim["verts"]:
            rr = math.hypot(v.co.x, v.co.y)
            if rr > 0.21:
                v.co.z += (rr - 0.21) * 0.22
            v.co.y *= 0.85
        for f in {f for v in r_brim["verts"] for f in v.link_faces}:
            f.material_index = 0
        r_dom = bmesh.ops.create_uvsphere(bm_hat, u_segments=26, v_segments=14, radius=0.235)
        for v in r_dom["verts"]:
            if v.co.z < 0:
                v.co.z = 0
            v.co.z = v.co.z * 0.96 + 0.015
            v.co.y *= 0.85
        for f in {f for v in r_dom["verts"] for f in v.link_faces}:
            f.material_index = 0
        mat_rb = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_rb.translation = Vector((0, 0, 0.048))
        r_rb = bmesh.ops.create_cone(bm_hat, cap_ends=True, segments=26, radius1=0.242, radius2=0.238, depth=0.048, matrix=mat_rb)
        for v in r_rb["verts"]:
            v.co.y *= 0.85
        for f in {f for v in r_rb["verts"] for f in v.link_faces}:
            f.material_index = 1
        hat_mats = [mat_felt, mat_rib]

    bmesh.ops.recalc_face_normals(bm_hat, faces=bm_hat.faces)
    m_hat = bpy.data.meshes.new(f"{name_prefix}_HatMesh")
    bm_hat.to_mesh(m_hat)
    bm_hat.free()
    for p in m_hat.polygons:
        p.use_smooth = True
    o_hat = bpy.data.objects.new(f"{name_prefix}_HatObj", m_hat)
    for hm in hat_mats:
        o_hat.data.materials.append(hm)
    o_hat.parent = hat_piv
    link_obj(o_hat, col)

    # ---- SLENDER 2-SEGMENT STICK LIMBS (radius 0.022m -> sleek stickman agility with REAL elbows & knees!) ----
    m_stick_arm = _make_unit_stick_mesh("StickSeg_Arm", radius=0.021)
    m_stick_leg = _make_unit_stick_mesh("StickSeg_Leg", radius=0.024)

    def _spawn_seg(seg_name, mesh):
        o = bpy.data.objects.new(seg_name, mesh)
        if not o.data.materials:
            o.data.materials.append(mat_limb)
        o.parent = body_piv
        link_obj(o, col)
        return o

    upper_l = _spawn_seg(f"{name_prefix}_UpperArmL", m_stick_arm)
    lower_l = _spawn_seg(f"{name_prefix}_ForeArmL", m_stick_arm)
    upper_r = _spawn_seg(f"{name_prefix}_UpperArmR", m_stick_arm)
    lower_r = _spawn_seg(f"{name_prefix}_ForeArmR", m_stick_arm)
    thigh_l = _spawn_seg(f"{name_prefix}_ThighL", m_stick_leg)
    shin_l = _spawn_seg(f"{name_prefix}_ShinL", m_stick_leg)
    thigh_r = _spawn_seg(f"{name_prefix}_ThighR", m_stick_leg)
    shin_r = _spawn_seg(f"{name_prefix}_ShinR", m_stick_leg)

    # White gloved hands
    bm_gl = bmesh.new()
    bmesh.ops.create_uvsphere(bm_gl, u_segments=14, v_segments=10, radius=0.052)
    m_gl = bpy.data.meshes.new(f"{name_prefix}_GloveMesh")
    bm_gl.to_mesh(m_gl)
    bm_gl.free()
    for p in m_gl.polygons:
        p.use_smooth = True
    m_gl.materials.append(mat_glove)

    hand_l = bpy.data.objects.new(f"{name_prefix}_HandL", m_gl)
    hand_l.parent = body_piv
    link_obj(hand_l, col)
    hand_r = bpy.data.objects.new(f"{name_prefix}_HandR", m_gl)
    hand_r.parent = body_piv
    link_obj(hand_r, col)

    # Polished 3D Leather Shoes
    bm_sh = bmesh.new()
    bmesh.ops.create_uvsphere(bm_sh, u_segments=14, v_segments=10, radius=1.0)
    for v in bm_sh.verts:
        if v.co.z < -0.35:
            v.co.z = -0.35
        v.co.x *= 0.064
        v.co.y *= 0.120
        v.co.z = (v.co.z + 0.35) * 0.060
    m_sh = bpy.data.meshes.new(f"{name_prefix}_ShoeMesh")
    bm_sh.to_mesh(m_sh)
    bm_sh.free()
    for p in m_sh.polygons:
        p.use_smooth = True
    m_sh.materials.append(mat_shoe)

    shoe_l = bpy.data.objects.new(f"{name_prefix}_ShoeL", m_sh)
    shoe_l.parent = body_piv
    link_obj(shoe_l, col)
    shoe_r = bpy.data.objects.new(f"{name_prefix}_ShoeR", m_sh)
    shoe_r.parent = body_piv
    link_obj(shoe_r, col)

    # ---- OPTIONAL HELD PROPS (Parented cleanly to hand_r or hand_l so they move automatically with 2-Bone IK!) ----
    o_sack = None
    if with_gold_sack:
        mat_sack = make_textured_char_mat("Mat_Prop_GoldSack", os.path.join(TEX_CACHE_DIR, "prop_gold_sack.png"), rough=0.92)
        bm_sk = bmesh.new()
        bmesh.ops.create_uvsphere(bm_sk, u_segments=22, v_segments=16, radius=1.0)
        for v in bm_sk.verts:
            z = v.co.z
            r_m = 0.22 * (1.12 - 0.35 * max(0.0, z)) if z < 0.55 else 0.10 + (z - 0.55) * 0.22
            v.co.x *= r_m
            v.co.y *= r_m * 0.90
            v.co.z = (z + 1.0) * 0.24 - 0.36
        bmesh.ops.recalc_face_normals(bm_sk, faces=bm_sk.faces)
        m_sk = bpy.data.meshes.new(f"{name_prefix}_GoldSackMesh")
        bm_sk.to_mesh(m_sk)
        bm_sk.free()
        for p in m_sk.polygons:
            p.use_smooth = True
        build_planar_front_uv(m_sk, (-0.25, 0.25), (-0.36, 0.14), both_sides=True)
        o_sack = bpy.data.objects.new(f"{name_prefix}_GoldSack", m_sk)
        o_sack.location = (0.04, -0.02, -0.02)
        o_sack.data.materials.append(mat_sack)
        add_inverted_hull_outline(o_sack, thickness=0.012, mat_ink=mat_ink)
        o_sack.parent = hand_r
        link_obj(o_sack, col)

    o_telegram = None
    if with_telegram:
        mat_tg = make_textured_char_mat("Mat_Prop_TelegramPaper", os.path.join(TEX_CACHE_DIR, "prop_telegram_paper.png"), rough=0.88)
        bm_tg = bmesh.new()
        bmesh.ops.create_cube(bm_tg, size=1.0)
        bmesh.ops.scale(bm_tg, vec=(0.38, 0.012, 0.22), verts=bm_tg.verts)
        m_tg = bpy.data.meshes.new(f"{name_prefix}_TelegramMesh")
        bm_tg.to_mesh(m_tg)
        bm_tg.free()
        build_planar_front_uv(m_tg, (-0.19, 0.19), (-0.11, 0.11), both_sides=True)
        o_telegram = bpy.data.objects.new(f"{name_prefix}_TelegramPaper", m_tg)
        o_telegram.location = (-0.14, -0.05, 0.02)
        o_telegram.rotation_euler = Euler((math.radians(-18.0), 0.0, 0.0), "XYZ")
        o_telegram.data.materials.append(mat_tg)
        o_telegram.parent = hand_r
        link_obj(o_telegram, col)

    o_cuffs = None
    if with_handcuffs:
        bm_cf = bmesh.new()
        for cx in (-0.09, 0.09):
            mc = Euler((math.pi * 0.5, 0, 0)).to_matrix().to_4x4()
            mc.translation = Vector((cx, 0.0, 0.0))
            bmesh.ops.create_cone(bm_cf, cap_ends=False, segments=16, radius1=0.045, radius2=0.045, depth=0.036, matrix=mc)
        # Connecting iron chain bar
        rc = bmesh.ops.create_cube(bm_cf, size=1.0)
        bmesh.ops.scale(bm_cf, vec=(0.14, 0.018, 0.018), verts=rc["verts"])
        m_cf = bpy.data.meshes.new(f"{name_prefix}_HandcuffsMesh")
        bm_cf.to_mesh(m_cf)
        bm_cf.free()
        o_cuffs = bpy.data.objects.new(f"{name_prefix}_Handcuffs", m_cf)
        o_cuffs.data.materials.append(mat_steel)
        o_cuffs.location = (0.0, -0.22, 0.80)
        o_cuffs.parent = body_piv
        link_obj(o_cuffs, col)

    if with_cane:
        bm_cn = bmesh.new()
        ms = Euler((0, 0, 0)).to_matrix().to_4x4()
        ms.translation = Vector((0, 0, -0.40))
        r1 = bmesh.ops.create_cone(bm_cn, cap_ends=True, segments=10, radius1=0.014, radius2=0.018, depth=0.80, matrix=ms)
        for f in {f for v in r1["verts"] for f in v.link_faces}:
            f.material_index = 0
        r2 = bmesh.ops.create_uvsphere(bm_cn, u_segments=12, v_segments=10, radius=0.040)
        for f in {f for v in r2["verts"] for f in v.link_faces}:
            f.material_index = 1
        m_cn = bpy.data.meshes.new(f"{name_prefix}_CaneMesh")
        bm_cn.to_mesh(m_cn)
        bm_cn.free()
        o_cn = bpy.data.objects.new(f"{name_prefix}_Cane", m_cn)
        o_cn.data.materials.append(mat_wood)
        o_cn.data.materials.append(mat_brass)
        o_cn.parent = hand_r
        link_obj(o_cn, col)

    # ---- 2D-IN-3D COMIC ACTION FX (Sweat drops, Red '!', Spinning Dizzy Stars!) ----
    fx = {}
    # 1. Sweat Drops
    sw_piv = bpy.data.objects.new(f"{name_prefix}_FX_Sweat", None)
    sw_piv.location = (0.30, -0.05, 0.38)
    sw_piv.scale = (0.0001, 0.0001, 0.0001)
    sw_piv.parent = head_piv
    link_obj(sw_piv, col)
    for d_idx, (dx, dz, rot_y, sc) in enumerate([(0.0, 0.0, -35, 1.0), (0.09, 0.09, -22, 0.72)]):
        bm_dr = bmesh.new()
        bmesh.ops.create_uvsphere(bm_dr, u_segments=12, v_segments=10, radius=0.036)
        for v in bm_dr.verts:
            if v.co.z > 0:
                v.co.x *= max(0.08, 1.0 - v.co.z / 0.042)
                v.co.y *= max(0.08, 1.0 - v.co.z / 0.042)
                v.co.z *= 2.1
        m_dr = bpy.data.meshes.new(f"{name_prefix}_Sweat_{d_idx}")
        bm_dr.to_mesh(m_dr)
        bm_dr.free()
        o_dr = bpy.data.objects.new(f"{name_prefix}_SweatDrop_{d_idx}", m_dr)
        o_dr.location = (dx, 0.0, dz)
        o_dr.rotation_euler = Euler((0, math.radians(rot_y), 0), "XYZ")
        o_dr.scale = (sc, sc, sc)
        o_dr.data.materials.append(mat_sweat)
        o_dr.parent = sw_piv
        link_obj(o_dr, col)
    fx["sweat"] = sw_piv

    # 2. Bold Red Exclamation Mark '!' (for Sheriff reading urgent telegram!)
    bm_ex = bmesh.new()
    m_bar = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_bar.translation = Vector((0, 0, 0.16))
    bmesh.ops.create_cone(bm_ex, cap_ends=True, segments=12, radius1=0.025, radius2=0.052, depth=0.26, matrix=m_bar)
    bmesh.ops.create_uvsphere(bm_ex, u_segments=12, v_segments=8, radius=0.036)
    m_ex = bpy.data.meshes.new(f"{name_prefix}_FX_ExclMesh")
    bm_ex.to_mesh(m_ex)
    bm_ex.free()
    o_ex = bpy.data.objects.new(f"{name_prefix}_FX_Excl", m_ex)
    o_ex.location = (0.34, -0.05, 0.56)
    o_ex.scale = (0.0001, 0.0001, 0.0001)
    o_ex.data.materials.append(mat_excl)
    add_inverted_hull_outline(o_ex, thickness=0.010, mat_ink=mat_ink)
    o_ex.parent = head_piv
    link_obj(o_ex, col)
    fx["excl"] = o_ex

    # 3. 3 Spinning Golden Dizzy Stars above head (for defeated handcuffed Bandit in s09_a!)
    dz_piv = bpy.data.objects.new(f"{name_prefix}_FX_Dizzy", None)
    dz_piv.location = (0.0, 0.0, 0.68)
    dz_piv.scale = (0.0001, 0.0001, 0.0001)
    dz_piv.parent = head_piv
    link_obj(dz_piv, col)
    for k in range(3):
        ang = k / 3.0 * math.tau
        bm_st = bmesh.new()
        bmesh.ops.create_icosphere(bm_st, subdivisions=1, radius=0.055)
        for v in bm_st.verts:
            if abs(v.co.z) < 0.02:
                v.co.x *= 1.45
                v.co.y *= 1.45
        m_st = bpy.data.meshes.new(f"{name_prefix}_Star_{k}")
        bm_st.to_mesh(m_st)
        bm_st.free()
        o_st = bpy.data.objects.new(f"{name_prefix}_StarObj_{k}", m_st)
        o_st.location = (math.cos(ang) * 0.28, math.sin(ang) * 0.18, 0.0)
        o_st.data.materials.append(mat_star)
        o_st.parent = dz_piv
        link_obj(o_st, col)
    fx["dizzy"] = dz_piv

    rig = {
        "root": root,
        "body": body_piv,
        "head": head_piv,
        "hat": hat_piv,
        "heads": heads,
        "upper_l": upper_l, "lower_l": lower_l, "hand_l": hand_l,
        "upper_r": upper_r, "lower_r": lower_r, "hand_r": hand_r,
        "thigh_l": thigh_l, "shin_l": shin_l, "shoe_l": shoe_l,
        "thigh_r": thigh_r, "shin_r": shin_r, "shoe_r": shoe_r,
        "shoulder_l": Vector((-0.18, -0.02, 1.09)),
        "shoulder_r": Vector((0.18, -0.02, 1.09)),
        "hip_l": Vector((-0.11, 0.0, 0.56)),
        "hip_r": Vector((0.11, 0.0, 0.56)),
        "arm_l1": 0.25, "arm_l2": 0.25,
        "leg_l1": 0.268, "leg_l2": 0.265,
        "sack": o_sack,
        "telegram": o_telegram,
        "handcuffs": o_cuffs,
        "fx": fx,
        "sweat": sw_piv,  # backward-compat alias
    }

    # Apply clean default standing pose via 2-Bone IK!
    pose_leg_ik(rig, "L", (-0.13, -0.02, 0.03))
    pose_leg_ik(rig, "R", (0.13, 0.02, 0.03))
    if with_handcuffs:
        pose_arm_ik(rig, "L", (-0.09, -0.22, 0.80))
        pose_arm_ik(rig, "R", (0.09, -0.22, 0.80))
    elif with_telegram:
        pose_arm_ik(rig, "L", (-0.18, -0.28, 0.96))
        pose_arm_ik(rig, "R", (0.18, -0.28, 0.96))
    else:
        pose_arm_ik(rig, "L", (-0.32, -0.14, 0.88))
        pose_arm_ik(rig, "R", (0.32, -0.14, 0.88))

    return rig
