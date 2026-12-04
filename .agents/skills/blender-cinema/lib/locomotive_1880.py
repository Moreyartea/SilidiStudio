import bpy
import bmesh
import math
import random
from mathutils import Vector, Euler
from eevee53_lookdev import link_obj, make_bsdf_mat
from lit25d_rig import build_lit25d_character, pose_arm_ik, pose_leg_ik

RAIL_TOP_Z = 0.491


def _add_bevel_box(bm, size_xyz, center_xyz, bevel_offset=0.015, segs=1, mat_idx=0):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=size_xyz, verts=tmp.verts)
    if bevel_offset > 0:
        bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bevel_offset, segments=segs, affect="EDGES")
    bmesh.ops.translate(tmp, vec=center_xyz, verts=tmp.verts)
    for f in tmp.faces:
        f.material_index = mat_idx
    m = bpy.data.meshes.new("_tmp_lb")
    tmp.to_mesh(m)
    tmp.free()
    bm.from_mesh(m)
    bpy.data.meshes.remove(m)


def build_1880_locomotive(
    col,
    location_y=0.0,
    smoke_mode="high_speed",
    num_coaches=2,
    with_engineer=True,
    with_passengers=True,
    headlamp_energy=4600.0,
):
    """Build V2 High-Craft 1880 Steam Locomotive + Coal Tender + Open-Window Interior Coaches!
    - TRUE OPEN WINDOW APERTURES (zero Booleans!) in BOTH Mahogany Cab AND Passenger Coaches!
    - Cab Interior: glowing orange coal firebox, brass pressure gauge, animated red emergency brake lever, & Engineer!
    - Coach Interior (ref_05 style): slatted wood walls, red-brown leather seats, warm ceiling lamps, & 2.5D Passengers!
    - Built-in white cylinder Steam Hiss puffs for s08_c dead-stop climax!
    """
    mat_lacquer = make_bsdf_mat("Mat_Loco_BlackLacquer", (0.018, 0.019, 0.022), metallic=0.35, roughness=0.22, coat=0.90, coat_rough=0.07)
    mat_smokebox = make_bsdf_mat("Mat_Loco_Smokebox", (0.042, 0.040, 0.042), metallic=0.72, roughness=0.38, coat=0.25)
    mat_brass = make_bsdf_mat("Mat_Loco_BrassGold", (0.88, 0.66, 0.20), metallic=0.96, roughness=0.17, coat=0.35)
    mat_crimson = make_bsdf_mat("Mat_Loco_CrimsonWheel", (0.42, 0.05, 0.04), metallic=0.20, roughness=0.34, coat=0.55)
    mat_steel = make_bsdf_mat("Mat_Loco_SteelRod", (0.76, 0.77, 0.78), metallic=0.96, roughness=0.16)
    mat_mahogany = make_bsdf_mat("Mat_Loco_Mahogany", (0.20, 0.068, 0.030), metallic=0.05, roughness=0.28, coat=0.62, coat_rough=0.12)
    mat_headlamp = make_bsdf_mat("Mat_Loco_Headlamp", (1.0, 0.94, 0.76), roughness=0.08, emission=(1.0, 0.86, 0.52), emission_str=34.0)
    mat_firebox = make_bsdf_mat("Mat_Loco_FireboxGlow", (1.0, 0.36, 0.05), roughness=0.20, emission=(1.0, 0.38, 0.04), emission_str=18.0)
    mat_coal = make_bsdf_mat("Mat_Loco_Coal", (0.025, 0.024, 0.026), metallic=0.15, roughness=0.32)
    mat_wood_int = make_bsdf_mat("Mat_Loco_InteriorWood", (0.38, 0.21, 0.10), roughness=0.55)
    mat_seat = make_bsdf_mat("Mat_Loco_LeatherSeat", (0.44, 0.11, 0.08), roughness=0.45, coat=0.20)
    mat_lamp_int = make_bsdf_mat("Mat_Loco_InteriorLamp", (1.0, 0.88, 0.60), roughness=0.10, emission=(1.0, 0.78, 0.38), emission_str=14.0)
    mat_dial = make_bsdf_mat("Mat_Loco_GaugeDial", (0.94, 0.90, 0.80), roughness=0.30)

    loco_mats = [
        mat_lacquer,   # 0
        mat_smokebox,  # 1
        mat_brass,     # 2
        mat_crimson,   # 3
        mat_steel,     # 4
        mat_mahogany,  # 5
        mat_headlamp,  # 6
        mat_firebox,   # 7
        mat_coal,      # 8
        mat_wood_int,  # 9
        mat_seat,      # 10
        mat_lamp_int,  # 11
        mat_dial,      # 12
    ]

    root = bpy.data.objects.new("Loco_Root", None)
    root.empty_display_size = 1.5
    root.location = (0.0, location_y, RAIL_TOP_Z)
    link_obj(root, col)

    bm = bmesh.new()

    # ---- CHASSIS, COWCATCHER, BOILER, SMOKEBOX, DOME, STACK, HEADLAMP ----
    _add_bevel_box(bm, (1.88, 8.8, 0.42), (0.0, -0.2, 0.92), 0.03, mat_idx=1)
    _add_bevel_box(bm, (2.42, 0.32, 0.38), (0.0, -4.62, 0.86), 0.025, mat_idx=3)
    for side in (-1, 1):
        _add_bevel_box(bm, (0.38, 6.2, 0.08), (side * 1.12, -1.2, 1.52), 0.012, mat_idx=0)
        _add_bevel_box(bm, (0.05, 6.2, 0.095), (side * 1.31, -1.2, 1.52), 0.008, mat_idx=2)

    pts_cow = [Vector((-1.15, -4.72, 0.16)), Vector((0.0, -6.15, 0.16)), Vector((1.15, -4.72, 0.16))]
    for a, b in [(pts_cow[0], pts_cow[1]), (pts_cow[1], pts_cow[2])]:
        d = b - a
        mat_b = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        mat_b.translation = (a + b) * 0.5
        r = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(0.08, 0.08, d.length), verts=r["verts"])
        bmesh.ops.transform(bm, matrix=mat_b, verts=r["verts"])
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 1
    for idx in range(19):
        u = -1.0 + 2.0 * (idx / 18.0)
        p_bot = Vector((u * 1.12, -6.12 + abs(u) * 1.38, 0.17))
        p_top = Vector((u * 1.06, -4.72, 0.82))
        d = p_top - p_bot
        mat_bar = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        mat_bar.translation = (p_bot + p_top) * 0.5
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.026, radius2=0.026, depth=d.length, matrix=mat_bar)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2 if idx in (0, 9, 18) else 1

    mat_boil = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_boil.translation = Vector((0.0, -1.2, 2.08))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.96, radius2=0.96, depth=5.95, matrix=mat_boil)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0

    mat_sb = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_sb.translation = Vector((0.0, -3.72, 2.08))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=1.00, radius2=1.00, depth=1.42, matrix=mat_sb)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 1

    for by in (-4.40, -3.04, -2.05, -1.05, -0.05, 0.95):
        mat_bd = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        mat_bd.translation = Vector((0.0, by, 2.08))
        rad_b = 1.028 if by < -3.0 else 0.992
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=rad_b, radius2=rad_b, depth=0.095, matrix=mat_bd)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2

    mat_dr = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_dr.translation = Vector((0.0, -4.48, 2.08))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.76, radius2=0.84, depth=0.14, matrix=mat_dr)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0
    mat_gr = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_gr.translation = Vector((0.0, -4.46, 2.08))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.86, radius2=0.86, depth=0.05, matrix=mat_gr)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 2
    mat_med = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_med.translation = Vector((0.0, -4.58, 2.08))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.26, radius2=0.28, depth=0.08, matrix=mat_med)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 2
    for rv in range(16):
        ang = rv / 16.0 * math.tau
        mat_rv = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        mat_rv.translation = Vector((math.cos(ang) * 0.89, -4.45, 2.08 + math.sin(ang) * 0.89))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.032, radius2=0.032, depth=0.05, matrix=mat_rv)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2

    for side in (-1, 1):
        mat_hr = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        mat_hr.translation = Vector((side * 1.08, -1.25, 2.48))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.024, radius2=0.024, depth=5.8, matrix=mat_hr)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2

    for tz, r1, r2, dp, mi in [(3.45, 0.28, 0.24, 1.1, 1), (4.18, 0.24, 0.44, 0.45, 0), (4.42, 0.45, 0.41, 0.10, 2)]:
        mat_s = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_s.translation = Vector((0.0, -3.65, tz))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r1, radius2=r2, depth=dp, matrix=mat_s)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = mi
    for dy, dr, dh in [(-1.85, 0.38, 0.72), (-0.15, 0.42, 0.82)]:
        mat_d = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_d.translation = Vector((0.0, dy, 3.05 + dh * 0.32))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=dr, radius2=dr * 0.92, depth=dh, matrix=mat_d)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 0
        mat_c = Euler((0, 0, 0)).to_matrix().to_4x4()
        mat_c.translation = Vector((0.0, dy, 3.05 + dh * 0.80))
        r = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=10, radius=dr * 0.94, matrix=mat_c)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2
    mat_bl = Euler((0, 0, 0)).to_matrix().to_4x4()
    mat_bl.translation = Vector((0.0, -2.75, 3.28))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.22, radius2=0.10, depth=0.34, matrix=mat_bl)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 2

    _add_bevel_box(bm, (0.58, 0.62, 0.64), (0.0, -4.18, 3.30), 0.03, mat_idx=2)
    mat_hl = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    mat_hl.translation = Vector((0.0, -4.51, 3.30))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=22, radius1=0.25, radius2=0.25, depth=0.08, matrix=mat_hl)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 6

    for side in (-1, 1):
        mat_cy = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        mat_cy.translation = Vector((side * 1.08, -3.68, 0.74))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=0.34, radius2=0.34, depth=1.18, matrix=mat_cy)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 0
        mat_cc = Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        mat_cc.translation = Vector((side * 1.08, -4.28, 0.74))
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=0.35, radius2=0.32, depth=0.07, matrix=mat_cc)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 2

    # ---- OPEN-FRAME MAHOGANY CAB WITH LIVING INTERIOR (ZERO BOOLEANS!) ----
    # Cab floor deck (Y = 1.68 .. 4.28, Z = 1.22)
    _add_bevel_box(bm, (2.68, 2.60, 0.14), (0.0, 2.98, 1.22), 0.02, mat_idx=9)
    # Lower waist panels (front + left/right sides, Z = 1.28 .. 2.38)
    _add_bevel_box(bm, (2.68, 0.14, 1.12), (0.0, 1.75, 1.84), 0.02, mat_idx=5)
    for side in (-1, 1):
        _add_bevel_box(bm, (0.14, 2.58, 1.12), (side * 1.28, 2.98, 1.84), 0.02, mat_idx=5)
        # Gold trim waist rail
        _add_bevel_box(bm, (0.17, 2.62, 0.08), (side * 1.28, 2.98, 2.36), 0.01, mat_idx=2)
        # Upper header beam above open side windows (Z = 3.60 .. 3.96)
        _add_bevel_box(bm, (0.16, 2.60, 0.36), (side * 1.28, 2.98, 3.78), 0.015, mat_idx=5)
        _add_bevel_box(bm, (0.18, 2.64, 0.08), (side * 1.28, 2.98, 3.92), 0.01, mat_idx=2)
        # Vertical brass-trimmed window mullions (front corner, middle pier, rear corner -> 2 HUGE OPEN SIDE WINDOWS!)
        for py in (1.76, 2.92, 4.20):
            _add_bevel_box(bm, (0.15, 0.15, 1.32), (side * 1.28, py, 3.00), 0.012, mat_idx=5)
    # Front upper header & center pillar between 2 open front windows
    _add_bevel_box(bm, (2.68, 0.16, 0.36), (0.0, 1.75, 3.78), 0.015, mat_idx=5)
    _add_bevel_box(bm, (0.36, 0.16, 1.32), (0.0, 1.75, 3.00), 0.012, mat_idx=5)
    # Overhanging arched black roof
    _add_bevel_box(bm, (3.08, 3.20, 0.16), (0.0, 2.95, 4.08), 0.04, mat_idx=0)
    _add_bevel_box(bm, (2.55, 3.12, 0.16), (0.0, 2.95, 4.22), 0.05, mat_idx=0)

    # CAB INTERIOR HERO DETAILS (Firebox backhead, Glowing Orange Coal Door, Brass Steam Gauge!)
    _add_bevel_box(bm, (1.45, 0.45, 1.55), (0.0, 1.98, 2.02), 0.04, mat_idx=1)
    # Glowing orange coal firebox aperture at lower center backhead!
    _add_bevel_box(bm, (0.62, 0.14, 0.50), (0.0, 2.22, 1.76), 0.02, mat_idx=7)
    _add_bevel_box(bm, (0.72, 0.08, 0.58), (0.0, 2.18, 1.76), 0.01, mat_idx=2)
    # Brass Steam Pressure Gauge Dial on upper backhead (left of center so Engineer sees it in s08_b1!)
    m_gd = Euler((math.pi * 0.5, 0, 0)).to_matrix().to_4x4()
    m_gd.translation = Vector((-0.38, 2.23, 2.66))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.22, radius2=0.22, depth=0.06, matrix=m_gd)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 2
    m_gf = Euler((math.pi * 0.5, 0, 0)).to_matrix().to_4x4()
    m_gf.translation = Vector((-0.38, 2.26, 2.66))
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.18, radius2=0.18, depth=0.03, matrix=m_gf)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 12

    # ---- COAL TENDER (Y = +4.8 .. +9.6) ----
    _add_bevel_box(bm, (2.48, 4.8, 0.36), (0.0, 7.2, 0.92), 0.03, mat_idx=1)
    _add_bevel_box(bm, (2.52, 4.65, 1.72), (0.0, 7.2, 1.96), 0.04, mat_idx=0)
    _add_bevel_box(bm, (2.62, 4.76, 0.11), (0.0, 7.2, 2.82), 0.02, mat_idx=2)
    _add_bevel_box(bm, (2.58, 4.70, 0.08), (0.0, 7.2, 1.32), 0.015, mat_idx=2)
    rng_c = random.Random(77)
    for _ in range(30):
        cx = rng_c.uniform(-0.92, 0.92)
        cy = rng_c.uniform(5.2, 9.1)
        cz = 2.85 + (1.0 - abs(cx) / 1.1) * rng_c.uniform(0.15, 0.55)
        mat_cl = Euler((rng_c.uniform(0, 3), rng_c.uniform(0, 3), rng_c.uniform(0, 3))).to_matrix().to_4x4()
        mat_cl.translation = Vector((cx, cy, cz))
        r = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rng_c.uniform(0.22, 0.40), matrix=mat_cl)
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = 8

    # ---- OPEN-WINDOW PASSENGER COACHES WITH REAL INTERIOR SEATS & LAMPS (ref_05!) ----
    wheel_specs = [
        ("Wheel_Bogie1", -3.95, 0.44, False),
        ("Wheel_Bogie2", -2.85, 0.44, False),
        ("Wheel_Drive1", -1.45, 0.76, True),
        ("Wheel_Drive2", 0.25, 0.76, True),
        ("Wheel_Drive3", 1.95, 0.76, True),
        ("Wheel_Tender1", 5.8, 0.48, False),
        ("Wheel_Tender2", 8.6, 0.48, False),
    ]
    coach_centers = []
    for c_idx in range(num_coaches):
        cy0 = 16.7 + c_idx * 13.0
        coach_centers.append(cy0)
        # Underframe & Wooden Floor Deck
        _add_bevel_box(bm, (2.68, 12.2, 0.36), (0.0, cy0, 0.95), 0.03, mat_idx=1)
        _add_bevel_box(bm, (2.66, 11.1, 0.12), (0.0, cy0, 1.20), 0.01, mat_idx=9)
        # Front & Rear Coach Bulkheads (solid paneled wood walls)
        _add_bevel_box(bm, (2.74, 0.16, 2.74), (0.0, cy0 - 5.55, 2.56), 0.02, mat_idx=5)
        _add_bevel_box(bm, (2.74, 0.16, 2.74), (0.0, cy0 + 5.55, 2.56), 0.02, mat_idx=5)
        # Left & Right OPEN-WINDOW Walls (lower wainscoting + upper frieze + 7 vertical piers -> 6 HUGE OPEN WINDOWS!)
        for side in (-1, 1):
            wx = side * 1.32
            _add_bevel_box(bm, (0.14, 11.2, 1.08), (wx, cy0, 1.74), 0.02, mat_idx=5)
            _add_bevel_box(bm, (0.18, 11.3, 0.09), (wx, cy0, 2.26), 0.01, mat_idx=2)  # gold sill
            _add_bevel_box(bm, (0.16, 11.2, 0.46), (wx, cy0, 3.68), 0.015, mat_idx=5)
            _add_bevel_box(bm, (0.19, 11.3, 0.08), (wx, cy0, 3.88), 0.01, mat_idx=2)
            for k in range(7):
                py = (cy0 - 5.50) + k * (11.0 / 6.0)
                _add_bevel_box(bm, (0.15, 0.24, 1.26), (wx, py, 2.86), 0.012, mat_idx=5)

        # Clerestory Monitor Roof
        _add_bevel_box(bm, (3.08, 12.6, 0.20), (0.0, cy0, 3.98), 0.05, mat_idx=0)
        _add_bevel_box(bm, (2.10, 11.0, 0.34), (0.0, cy0, 4.22), 0.05, mat_idx=0)

        # INTERIOR PASSENGER BENCHES (Red-brown leather seats facing forward/back + glowing warm ceiling lamps!)
        for k in range(5):
            sy = (cy0 - 3.8) + k * 1.9
            for side in (-1, 1):
                # Seat cushion + backrest along left & right windows!
                _add_bevel_box(bm, (0.76, 0.52, 0.22), (side * 0.80, sy, 1.62), 0.03, mat_idx=10)
                _add_bevel_box(bm, (0.76, 0.16, 0.72), (side * 0.80, sy + 0.22, 2.02), 0.03, mat_idx=10)
        # 3 Warm Glowing Brass Ceiling Globes inside each coach
        for ly in (cy0 - 3.2, cy0, cy0 + 3.2):
            m_cl = Euler((0, 0, 0)).to_matrix().to_4x4()
            m_cl.translation = Vector((0.0, ly, 3.74))
            r = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.16, matrix=m_cl)
            for f in {f for v in r["verts"] for f in v.link_faces}:
                f.material_index = 11

        # Rear Caboose Wrought-Iron Boarding Railing on Last Coach (exact grab bar at Y = cy0 + 6.02, Z = 2.02!)
        if c_idx == num_coaches - 1:
            ry_end = cy0 + 6.02
            _add_bevel_box(bm, (2.65, 0.08, 0.08), (0.0, ry_end, 2.02), 0.01, mat_idx=2)
            for rx_p in (-1.25, -0.55, 0.55, 1.25):
                _add_bevel_box(bm, (0.07, 0.07, 0.96), (rx_p, ry_end, 1.54), 0.01, mat_idx=1)

        wheel_specs.extend([
            (f"Wheel_C{c_idx}_1", cy0 - 4.5, 0.48, False),
            (f"Wheel_C{c_idx}_2", cy0 - 2.7, 0.48, False),
            (f"Wheel_C{c_idx}_3", cy0 + 2.7, 0.48, False),
            (f"Wheel_C{c_idx}_4", cy0 + 4.5, 0.48, False),
        ])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m_loco = bpy.data.meshes.new("LocomotiveBodyMesh")
    bm.to_mesh(m_loco)
    bm.free()
    for p in m_loco.polygons:
        p.use_smooth = True
    o_loco = bpy.data.objects.new("LocomotiveBody", m_loco)
    for mt in loco_mats:
        o_loco.data.materials.append(mt)
    o_loco.parent = root
    link_obj(o_loco, col)

    # ---- SEPARATE ANIMATED RED EMERGENCY BRAKE LEVER & STEAM GAUGE NEEDLE INSIDE CAB ----
    bm_bl = bmesh.new()
    _add_bevel_box(bm_bl, (0.055, 0.055, 0.85), (0.0, 0.0, 0.42), 0.01, mat_idx=0)
    m_kb = Euler((0, 0, 0)).to_matrix().to_4x4()
    m_kb.translation = Vector((0.0, 0.0, 0.86))
    r = bmesh.ops.create_uvsphere(bm_bl, u_segments=12, v_segments=8, radius=0.075, matrix=m_kb)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 1
    m_bl = bpy.data.meshes.new("CabBrakeLeverMesh")
    bm_bl.to_mesh(m_bl)
    bm_bl.free()
    o_brake = bpy.data.objects.new("Loco_BrakeLever", m_bl)
    o_brake.data.materials.append(mat_crimson)
    o_brake.data.materials.append(mat_brass)
    o_brake.location = (0.55, 2.38, 1.72)
    o_brake.rotation_euler = Euler((math.radians(-26.0), 0.0, 0.0), "XYZ")
    o_brake.parent = root
    link_obj(o_brake, col)

    # Red pressure gauge needle pivoting at (-0.38, 2.28, 2.66)
    bm_nd = bmesh.new()
    _add_bevel_box(bm_nd, (0.022, 0.018, 0.15), (0.0, 0.0, 0.06), 0.0, mat_idx=0)
    m_nd = bpy.data.meshes.new("GaugeNeedleMesh")
    bm_nd.to_mesh(m_nd)
    bm_nd.free()
    o_needle = bpy.data.objects.new("Loco_GaugeNeedle", m_nd)
    o_needle.data.materials.append(mat_crimson)
    o_needle.location = (-0.38, 2.28, 2.66)
    o_needle.rotation_euler = Euler((0.0, math.radians(-55.0), 0.0), "XYZ")
    o_needle.parent = root
    link_obj(o_needle, col)

    # Non-shadow warm interior lights (Cab firebox warm glow + 1 warm interior lamp per coach -> ZERO shadow buffer overflow!)
    ld_cab = bpy.data.lights.new("Loco_CabFireLight", type="POINT")
    ld_cab.energy = 260.0
    ld_cab.color = (1.0, 0.62, 0.24)
    ld_cab.use_shadow = False
    lo_cab = bpy.data.objects.new("Loco_CabFireLight", ld_cab)
    lo_cab.location = (0.0, 2.75, 2.35)
    lo_cab.parent = root
    link_obj(lo_cab, col)

    for c_idx, cy0 in enumerate(coach_centers):
        ld_c = bpy.data.lights.new(f"Loco_CoachLight_{c_idx}", type="POINT")
        ld_c.energy = 320.0
        ld_c.color = (1.0, 0.80, 0.44)
        ld_c.use_shadow = False
        lo_c = bpy.data.objects.new(f"Loco_CoachLight_{c_idx}", ld_c)
        lo_c.location = (0.0, cy0, 3.35)
        lo_c.parent = root
        link_obj(lo_c, col)

    # ---- BUILT-IN CAB ENGINEER & SEATED COACH PASSENGERS! ----
    engineer = None
    if with_engineer:
        engineer = build_lit25d_character(
            "CabEngineer", col,
            location=(0.18, 3.05, 1.32),
            rotation_z_deg=0.0,  # facing -Y (forward toward boiler/window/brake lever!)
            role="engineer",
            scale=1.02,
            expressions=["focused_sprint", "strain_pull", "shocked_wide", "smirk"],
            default_expr="focused_sprint",
        )
        engineer["root"].parent = root

    passengers = []
    if with_passengers and coach_centers:
        cy_first = coach_centers[0]
        # Seat passengers cleanly IN FRONT of backrests (bench centers at cy_first - 3.8 + k*1.9, backrest at +0.22)
        p_specs = [
            ("Pass1", (-0.78, cy_first - 3.92, 1.38), -32.0),
            ("Pass2", (0.78, cy_first - 2.02, 1.38), 32.0),
            ("Pass3", (-0.78, cy_first - 0.12, 1.38), -28.0),
            ("Pass4", (0.78, cy_first + 1.78, 1.38), 28.0),
        ]
        for pname, ploc, pyaw in p_specs:
            prig = build_lit25d_character(
                pname, col, location=ploc, rotation_z_deg=pyaw,
                role="passenger", scale=0.92,
                expressions=["smirk", "shocked_wide"], default_expr="smirk"
            )
            # Seated knee pose!
            pose_leg_ik(prig, "L", (-0.11, -0.26, 0.14))
            pose_leg_ik(prig, "R", (0.11, -0.26, 0.14))
            pose_arm_ik(prig, "L", (-0.20, -0.22, 0.84))
            pose_arm_ik(prig, "R", (0.20, -0.22, 0.84))
            prig["root"].parent = root
            passengers.append(prig)

    # ---- FLANGED SPOKED WHEELS & COUPLING RODS ----
    wheels = []
    for wname, wy, rad, is_drv in wheel_specs:
        bm_w = bmesh.new()
        for side in (-1, 1):
            wx = side * 0.76
            mat_rim = Euler((0.0, math.pi * 0.5, 0.0), "XYZ").to_matrix().to_4x4()
            mat_rim.translation = Vector((wx, 0.0, 0.0))
            r1 = bmesh.ops.create_cone(bm_w, cap_ends=True, segments=24, radius1=rad, radius2=rad, depth=0.14, matrix=mat_rim)
            for f in {f for v in r1["verts"] for f in v.link_faces}:
                f.material_index = 4
            mat_in = Euler((0.0, math.pi * 0.5, 0.0), "XYZ").to_matrix().to_4x4()
            mat_in.translation = Vector((wx + side * 0.03, 0.0, 0.0))
            r2 = bmesh.ops.create_cone(bm_w, cap_ends=True, segments=20, radius1=rad * 0.84, radius2=rad * 0.84, depth=0.11, matrix=mat_in)
            for f in {f for v in r2["verts"] for f in v.link_faces}:
                f.material_index = 3
            mat_hb = Euler((0.0, math.pi * 0.5, 0.0), "XYZ").to_matrix().to_4x4()
            mat_hb.translation = Vector((wx + side * 0.09, 0.0, 0.0))
            r3 = bmesh.ops.create_cone(bm_w, cap_ends=True, segments=14, radius1=rad * 0.24, radius2=rad * 0.20, depth=0.09, matrix=mat_hb)
            for f in {f for v in r3["verts"] for f in v.link_faces}:
                f.material_index = 2
            n_sp = 10 if is_drv else 6
            for sp in range(n_sp):
                ang = sp / n_sp * math.tau
                mat_sp = Euler((ang, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
                mat_sp.translation = Vector((wx + side * 0.07, math.cos(ang) * rad * 0.44, math.sin(ang) * rad * 0.44))
                rs = bmesh.ops.create_cube(bm_w, size=1.0)
                bmesh.ops.scale(bm_w, vec=(0.05, rad * 0.78, 0.055), verts=rs["verts"])
                bmesh.ops.transform(bm_w, matrix=mat_sp, verts=rs["verts"])
                for f in {f for v in rs["verts"] for f in v.link_faces}:
                    f.material_index = 2 if is_drv else 3
        mat_ax = Euler((0.0, math.pi * 0.5, 0.0), "XYZ").to_matrix().to_4x4()
        r_ax = bmesh.ops.create_cone(bm_w, cap_ends=True, segments=10, radius1=0.09, radius2=0.09, depth=1.54, matrix=mat_ax)
        for f in {f for v in r_ax["verts"] for f in v.link_faces}:
            f.material_index = 1
        bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
        mw = bpy.data.meshes.new(wname + "_Mesh")
        bm_w.to_mesh(mw)
        bm_w.free()
        ow = bpy.data.objects.new(wname, mw)
        for mt in loco_mats:
            ow.data.materials.append(mt)
        ow.location = (0.0, wy, rad)
        ow.parent = root
        link_obj(ow, col)
        wheels.append((ow, rad))

    bm_rod = bmesh.new()
    for side in (-1, 1):
        _add_bevel_box(bm_rod, (0.06, 3.65, 0.11), (side * 0.90, 0.25, 0.0), 0.012, mat_idx=4)
    m_rod = bpy.data.meshes.new("CouplingRodsMesh")
    bm_rod.to_mesh(m_rod)
    bm_rod.free()
    o_rod = bpy.data.objects.new("Loco_CouplingRods", m_rod)
    for mt in loco_mats:
        o_rod.data.materials.append(mt)
    o_rod.location = (0.0, 0.0, 0.76)
    o_rod.parent = root
    link_obj(o_rod, col)

    # ---- VOLUMETRIC HEADLAMP SPOT LIGHT ----
    spot_d = bpy.data.lights.new("Loco_HeadlampSpot", type="SPOT")
    spot_d.energy = headlamp_energy
    spot_d.color = (1.0, 0.88, 0.60)
    spot_d.spot_size = math.radians(28.0)
    spot_d.spot_blend = 0.48
    spot_d.shadow_soft_size = 0.22
    spot_o = bpy.data.objects.new("Loco_HeadlampSpot", spot_d)
    spot_o.location = (0.0, -4.62, 3.28)
    spot_o.rotation_euler = Euler((math.radians(78.0), 0.0, math.radians(180.0)), "XYZ")
    spot_o.parent = root
    link_obj(spot_o, col)

    # ---- PRINCIPLED VOLUME COAL SMOKE PLUME + WHITE CYLINDER STEAM HISS ----
    mat_smoke = bpy.data.materials.new("Mat_VolumetricSmoke")
    mat_smoke.use_nodes = True
    snt = mat_smoke.node_tree
    snt.nodes.clear()
    s_out = snt.nodes.new("ShaderNodeOutputMaterial")
    pv = snt.nodes.new("ShaderNodeVolumePrincipled")
    pv.inputs["Color"].default_value = (0.19, 0.14, 0.11, 1.0)
    pv.inputs["Anisotropy"].default_value = 0.54
    if "Absorption Color" in pv.inputs:
        pv.inputs["Absorption Color"].default_value = (0.04, 0.028, 0.020, 1.0)
    tc = snt.nodes.new("ShaderNodeTexCoord")
    grad = snt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "QUADRATIC_SPHERE"
    mp_n = snt.nodes.new("ShaderNodeMapping")
    mp_n.name = "SmokeScrollMapping"
    mp_n.inputs["Scale"].default_value = (1.2, 0.75 if smoke_mode == "high_speed" else 1.15, 1.2)
    n1 = snt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 3.2
    n1.inputs["Detail"].default_value = 8.0
    n1.inputs["Roughness"].default_value = 0.68
    n1.inputs["Distortion"].default_value = 1.55
    ramp = snt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.43
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    m1 = snt.nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    m2 = snt.nodes.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    m2.inputs[1].default_value = 4.4
    snt.links.new(tc.outputs["Object"], grad.inputs["Vector"])
    snt.links.new(tc.outputs["Object"], mp_n.inputs["Vector"])
    snt.links.new(mp_n.outputs["Vector"], n1.inputs["Vector"])
    snt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    snt.links.new(grad.outputs["Fac"], m1.inputs[0])
    snt.links.new(ramp.outputs["Color"], m1.inputs[1])
    snt.links.new(m1.outputs["Value"], m2.inputs[0])
    snt.links.new(m2.outputs["Value"], pv.inputs["Density"])
    snt.links.new(pv.outputs["Volume"], s_out.inputs["Volume"])

    if smoke_mode == "high_speed":
        puff_specs = [
            (0.00, -3.55, 4.62, (0.45, 0.75, 0.42)),
            (-0.12, -2.65, 4.95, (0.68, 1.25, 0.60)),
            (0.18, -1.25, 5.25, (0.95, 1.85, 0.78)),
            (-0.22, 0.85, 5.55, (1.28, 2.55, 0.98)),
            (0.28, 3.65, 5.85, (1.62, 3.25, 1.18)),
            (-0.32, 7.20, 6.15, (1.98, 4.05, 1.38)),
            (0.35, 11.80, 6.48, (2.38, 4.95, 1.62)),
            (-0.38, 17.50, 6.85, (2.82, 5.95, 1.88)),
        ]
    else:
        puff_specs = [
            (0.00, -3.65, 4.65, (0.46, 0.46, 0.48)),
            (-0.14, -3.45, 5.12, (0.65, 0.68, 0.62)),
            (0.20, -3.05, 5.62, (0.88, 0.96, 0.84)),
            (-0.28, -2.40, 6.18, (1.15, 1.30, 1.08)),
            (0.34, -1.55, 6.80, (1.48, 1.68, 1.35)),
            (-0.44, -0.45, 7.45, (1.82, 2.10, 1.62)),
            (0.52, 0.95, 8.15, (2.18, 2.55, 1.88)),
            (-0.55, 2.65, 8.85, (2.55, 2.95, 2.12)),
        ]

    for idx, (sx, sy, sz, scl) in enumerate(puff_specs):
        bm_s = bmesh.new()
        bmesh.ops.create_icosphere(bm_s, subdivisions=2, radius=1.0)
        for v in bm_s.verts:
            v.co *= 1.0 + 0.20 * math.sin(v.co.x * 4.2 + idx) * math.cos(v.co.y * 4.5 - idx)
        ms = bpy.data.meshes.new(f"Loco_SmokePuff_{idx}_Mesh")
        bm_s.to_mesh(ms)
        bm_s.free()
        os_obj = bpy.data.objects.new(f"Loco_SmokePuff_{idx}", ms)
        os_obj.location = (sx, sy, sz)
        os_obj.scale = scl
        os_obj.data.materials.append(mat_smoke)
        os_obj.parent = root
        link_obj(os_obj, col)

    # White Cylinder Steam Hiss Jets (hidden at scale=0.001 until s08_c dead-stop!)
    mat_steam = bpy.data.materials.new("Mat_WhiteSteamHiss")
    mat_steam.use_nodes = True
    st_nt = mat_steam.node_tree
    st_nt.nodes.clear()
    st_out = st_nt.nodes.new("ShaderNodeOutputMaterial")
    st_pv = st_nt.nodes.new("ShaderNodeVolumePrincipled")
    st_pv.inputs["Color"].default_value = (0.94, 0.93, 0.91, 1.0)
    st_pv.inputs["Anisotropy"].default_value = 0.35
    st_tc = st_nt.nodes.new("ShaderNodeTexCoord")
    st_gr = st_nt.nodes.new("ShaderNodeTexGradient")
    st_gr.gradient_type = "QUADRATIC_SPHERE"
    st_ns = st_nt.nodes.new("ShaderNodeTexNoise")
    st_ns.inputs["Scale"].default_value = 3.5
    st_ns.inputs["Detail"].default_value = 6.0
    st_m1 = st_nt.nodes.new("ShaderNodeMath")
    st_m1.operation = "MULTIPLY"
    st_m2 = st_nt.nodes.new("ShaderNodeMath")
    st_m2.operation = "MULTIPLY"
    st_m2.inputs[1].default_value = 3.8
    st_nt.links.new(st_tc.outputs["Object"], st_gr.inputs["Vector"])
    st_nt.links.new(st_tc.outputs["Object"], st_ns.inputs["Vector"])
    st_nt.links.new(st_gr.outputs["Fac"], st_m1.inputs[0])
    st_nt.links.new(st_ns.outputs["Fac"], st_m1.inputs[1])
    st_nt.links.new(st_m1.outputs["Value"], st_m2.inputs[0])
    st_nt.links.new(st_m2.outputs["Value"], st_pv.inputs["Density"])
    st_nt.links.new(st_pv.outputs["Volume"], st_out.inputs["Volume"])

    steam_hiss = []
    for side in (-1, 1):
        bm_st = bmesh.new()
        bmesh.ops.create_icosphere(bm_st, subdivisions=2, radius=1.0)
        mst = bpy.data.meshes.new(f"SteamHiss_{side}_Mesh")
        bm_st.to_mesh(mst)
        bm_st.free()
        ost = bpy.data.objects.new(f"Loco_SteamHiss_{side}", mst)
        ost.location = (side * 2.15, -3.75, 0.72)
        ost.scale = (0.001, 0.001, 0.001)
        ost.data.materials.append(mat_steam)
        ost.parent = root
        link_obj(ost, col)
        steam_hiss.append(ost)

    last_coach_end_y = (coach_centers[-1] + 6.02) if coach_centers else 4.25
    return {
        "root": root,
        "wheels": wheels,
        "rods": o_rod,
        "smoke_map": mp_n,
        "headlamp": spot_o,
        "brake_lever": o_brake,
        "gauge_needle": o_needle,
        "engineer": engineer,
        "passengers": passengers,
        "steam_hiss": steam_hiss,
        "caboose_rail_local": Vector((0.0, last_coach_end_y, 2.02)),
    }


def get_brake_handle_world(loco_info):
    """Exact 3D world position of the brass knob on the red emergency brake lever (for Engineer 2-Bone IK!)."""
    bpy.context.view_layer.update()
    return loco_info["brake_lever"].matrix_world @ Vector((0.0, 0.0, 0.86))


def get_caboose_rail_world(loco_info, x_off=-0.35):
    """Exact 3D world point on rear caboose brass handrail (for Bandit jump-grab 2-Bone IK!)."""
    bpy.context.view_layer.update()
    pt = loco_info["caboose_rail_local"] + Vector((x_off, 0.0, 0.0))
    return loco_info["root"].matrix_world @ pt


def animate_loco_wheels_and_smoke(loco_info, speed_mps, f_start, f_end, fps=30, shake_amp=0.015):
    """Spin all locomotive/coach wheels & pump coupling rods at exact linear speed_mps (zero slip!) + scroll smoke."""
    wheels = loco_info["wheels"]
    rods = loco_info["rods"]
    smap = loco_info["smoke_map"]
    root = loco_info["root"]
    base_z = root.location.z

    for f in range(f_start, f_end + 1):
        t = (f - f_start) / float(fps)
        dist = speed_mps * t
        for wo, wr in wheels:
            wo.rotation_euler.x = -dist / wr
            wo.keyframe_insert("rotation_euler", index=0, frame=f)
        theta = dist / 0.76
        rods.location.y = 0.24 * math.sin(theta)
        rods.location.z = 0.76 + 0.24 * math.cos(theta)
        rods.keyframe_insert("location", frame=f)

        if shake_amp > 0:
            root.location.z = base_z + shake_amp * math.sin(f * 1.9)
            root.rotation_euler.y = math.radians(0.45 * math.sin(f * 1.3))
            root.keyframe_insert("location", index=2, frame=f)
            root.keyframe_insert("rotation_euler", index=1, frame=f)

        if smap:
            scroll_y = -t * max(2.2, speed_mps * 0.26)
            scroll_z = -t * (1.2 if speed_mps > 20 else 2.2)
            smap.inputs["Location"].default_value = (0.14 * math.sin(f * 0.14), scroll_y, scroll_z)
            smap.inputs["Location"].keyframe_insert("default_value", frame=f)
