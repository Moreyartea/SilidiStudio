import bpy
import bmesh
import math
import random
from mathutils import Vector, Euler
from eevee53_lookdev import get_or_create_collection, link_obj

RAIL_PROFILE = [
    (-0.068, 0.000), (0.068, 0.000),
    (0.068, 0.016), (0.016, 0.030),
    (0.014, 0.114), (0.036, 0.126),
    (0.036, 0.156), (0.026, 0.165),
    (-0.026, 0.165), (-0.036, 0.156),
    (-0.036, 0.126), (-0.014, 0.114),
    (-0.016, 0.030), (-0.068, 0.016),
]
Z_RAIL_BASE = 0.326


def build_pebble_prototypes(mats, parent_col):
    peb_col = bpy.data.collections.get("PebblePrototypes")
    if peb_col:
        return peb_col
    peb_col = get_or_create_collection("PebblePrototypes", parent_col)
    peb_col.hide_viewport = True
    peb_col.hide_render = True
    for pidx in range(4):
        rng = random.Random(500 + pidx * 17)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.036)
        sx, sy, sz = rng.uniform(0.85, 1.35), rng.uniform(0.75, 1.25), rng.uniform(0.42, 0.68)
        for v in bm.verts:
            v.co.x *= sx * rng.uniform(0.78, 1.22)
            v.co.y *= sy * rng.uniform(0.78, 1.22)
            v.co.z *= sz * rng.uniform(0.78, 1.22)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        pm = bpy.data.meshes.new(f"PebbleProto_{pidx}")
        bm.to_mesh(pm)
        bm.free()
        po = bpy.data.objects.new(f"PebbleProto_{pidx}", pm)
        po.location = (0, 0, -40.0)
        po.data.materials.append(mats["pebbles"][pidx])
        link_obj(po, peb_col)
    return peb_col


def add_pebble_gn(obj, peb_col, dist_min=0.048, density_max=130.0, seed=77, keep_base=True):
    gn_mod = obj.modifiers.new("Scatter3DPebbles", "NODES")
    ng = bpy.data.node_groups.new(f"GN_Peb_{obj.name}", "GeometryNodeTree")
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    gn_mod.node_group = ng

    n_in = ng.nodes.new("NodeGroupInput")
    n_out = ng.nodes.new("NodeGroupOutput")
    dist = ng.nodes.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"
    dist.inputs["Distance Min"].default_value = dist_min
    dist.inputs["Density Max"].default_value = density_max
    dist.inputs["Seed"].default_value = seed

    col_info = ng.nodes.new("GeometryNodeCollectionInfo")
    col_info.inputs["Collection"].default_value = peb_col
    col_info.inputs["Separate Children"].default_value = True
    col_info.inputs["Reset Children"].default_value = True

    rand_rot = ng.nodes.new("FunctionNodeRandomValue")
    rand_rot.data_type = "FLOAT_VECTOR"
    rand_rot.inputs["Min"].default_value = (-0.5, -0.5, 0.0)
    rand_rot.inputs["Max"].default_value = (0.5, 0.5, math.tau)

    rand_scl = ng.nodes.new("FunctionNodeRandomValue")
    rand_scl.data_type = "FLOAT"
    rand_scl.inputs["Min"].default_value = 0.62
    rand_scl.inputs["Max"].default_value = 1.48
    rand_scl.inputs["Seed"].default_value = seed + 22

    inst = ng.nodes.new("GeometryNodeInstanceOnPoints")
    inst.inputs["Pick Instance"].default_value = True

    join = ng.nodes.new("GeometryNodeJoinGeometry")
    ng.links.new(n_in.outputs["Geometry"], dist.inputs["Mesh"])
    ng.links.new(dist.outputs["Points"], inst.inputs["Points"])
    ng.links.new(col_info.outputs["Instances"], inst.inputs["Instance"])
    ng.links.new(rand_rot.outputs["Value"], inst.inputs["Rotation"])
    ng.links.new(rand_scl.outputs["Value"], inst.inputs["Scale"])
    if keep_base:
        ng.links.new(n_in.outputs["Geometry"], join.inputs["Geometry"])
    ng.links.new(inst.outputs["Instances"], join.inputs["Geometry"])
    ng.links.new(join.outputs["Geometry"], n_out.inputs["Geometry"])


def build_continuous_rails(mats, col, y_min=-80.0, y_max=280.0, name_prefix="MainRail"):
    """Build smooth continuous extruded I-beam steel rails (static because smooth rail looks identical scrolling!)."""
    objs = []
    for side_tag, rx in [("L", -0.72), ("R", 0.72)]:
        bm = bmesh.new()
        steps = max(4, int((y_max - y_min) / 6.0))
        rings = []
        for j in range(steps + 1):
            yy = y_min + (y_max - y_min) * (j / steps)
            rings.append([bm.verts.new((rx + px, yy, Z_RAIL_BASE + pz)) for (px, pz) in RAIL_PROFILE])
        np = len(RAIL_PROFILE)
        for j in range(steps):
            for i in range(np):
                i2 = (i + 1) % np
                f = bm.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]))
                f.material_index = 1 if i in (6, 7, 8) else 0
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = bpy.data.meshes.new(f"{name_prefix}_{side_tag}_Mesh")
        bm.to_mesh(m)
        bm.free()
        for p in m.polygons:
            p.use_smooth = True
        o = bpy.data.objects.new(f"{name_prefix}_{side_tag}", m)
        o.data.materials.append(mats["iron_rusty"])
        o.data.materials.append(mats["steel_rail_top"])
        link_obj(o, col)
        objs.append(o)
    return objs


def build_mesa_mesh(name, scale, seed):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    for v in bm.verts:
        co = v.co
        if co.z < -0.15:
            co.z = -0.15
        if co.z > 0.58:
            co.z = 0.58 + (co.z - 0.58) * 0.18
        strata = math.sin(co.z * 26.0 + seed) * 0.055 + math.sin(co.z * 58.0) * 0.022
        ang = math.atan2(co.y, co.x)
        crag = 0.18 * math.sin(ang * 3.0 + seed) + 0.11 * math.cos(ang * 7.0 - co.z * 4.0 + seed)
        taper = 1.18 - max(0.0, co.z + 0.15) * 0.35
        r_m = (1.0 + strata + crag) * taper
        co.x *= r_m * scale[0]
        co.y *= r_m * scale[1]
        co.z = (co.z + 0.15) * scale[2]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(m)
    bm.free()
    for p in m.polygons:
        p.use_smooth = True
    return m


def build_highspeed_treadmill(mats, col, biome="canyon", chunk_len=60.0, num_chunks=7, include_pebbles=True):
    """Build a Zero-Wrap Seamless High-Speed Corridor (default 7 x 60m = 420m instanced track!).
    Pure linear scrolling at 30-35 m/s (108-126 km/h) guarantees ZERO motion-blur wrap streaks!
    """
    peb_col = build_pebble_prototypes(mats, col) if include_pebbles and biome != "bridge" else None

    # 1. Static continuous rails spanning -260m .. +380m (never runs out!)
    build_continuous_rails(mats, col, y_min=-260.0, y_max=380.0, name_prefix="TreadmillRail")

    # 2. Static continuous copper telegraph wire at X = +3.95
    for widx, ix in enumerate((-0.65, 0.65)):
        cd = bpy.data.curves.new(f"TreadmillWire_{widx}", type="CURVE")
        cd.dimensions = "3D"
        cd.bevel_depth = 0.015
        cd.bevel_resolution = 2
        sp = cd.splines.new("POLY")
        sp.points.add(1)
        sp.points[0].co = (3.95 + ix, -260.0, 5.78, 1.0)
        sp.points[1].co = (3.95 + ix, 380.0, 5.78, 1.0)
        wo = bpy.data.objects.new(f"TreadmillWire_{widx}", cd)
        wo.data.materials.append(mats["wire_copper"] if widx == 0 else mats["wire_dark"])
        link_obj(wo, col)

    # 3. Build ONE master prototype geometry set for a `chunk_len` (60m) tile, then instance it `num_chunks` times!
    #    Instancing shares Mesh datablocks -> ultra-fast scene build & tiny VRAM!
    proto_meshes = []

    if biome == "bridge":
        # Wooden plank trestle bridge deck (individual beveled planks) + iron truss + streetlamps (NO lamp shadows!)
        bm_d = bmesh.new()
        bm_i = bmesh.new()
        bm_gl = bmesh.new()
        rng = random.Random(88)
        y = 0.0
        while y < chunk_len - 0.05:
            pl = bmesh.new()
            bmesh.ops.create_cube(pl, size=1.0)
            bmesh.ops.scale(pl, vec=(5.4, 0.28, 0.09), verts=pl.verts)
            bmesh.ops.bevel(pl, geom=pl.edges[:], offset=0.010, segments=1, affect="EDGES")
            bmesh.ops.translate(pl, vec=(rng.uniform(-0.02, 0.02), y, 0.278), verts=pl.verts)
            mt = bpy.data.meshes.new("_tdp")
            pl.to_mesh(mt)
            pl.free()
            bm_d.from_mesh(mt)
            bpy.data.meshes.remove(mt)
            y += 0.3333  # exact divisor of 60m! (180 planks per 60m chunk!)

        # Trestle timber support bents every 10m
        for ty in range(5, int(chunk_len), 10):
            rc = bmesh.ops.create_cube(bm_d, size=1.0)
            bmesh.ops.scale(bm_d, vec=(6.2, 0.45, 0.45), verts=rc["verts"])
            bmesh.ops.translate(bm_d, vec=(0.0, ty, -0.35), verts=rc["verts"])
            for lx, tilt in [(-2.4, -0.10), (-0.95, -0.03), (0.95, 0.03), (2.4, 0.10)]:
                rl = bmesh.ops.create_cube(bm_d, size=1.0)
                bmesh.ops.scale(bm_d, vec=(0.36, 0.36, 18.0), verts=rl["verts"])
                ml = Euler((0.0, tilt, 0.0), "XYZ").to_matrix().to_4x4()
                ml.translation = Vector((lx, ty, -9.2))
                bmesh.ops.transform(bm_d, matrix=ml, verts=rl["verts"])

        # Side riveted iron truss railings & warm streetlamp posts every 12m (exact divisor of 60m = 5 pairs!)
        for side in (-1, 1):
            rx = side * 2.62
            for rz in (0.48, 1.48):
                rr = bmesh.ops.create_cube(bm_i, size=1.0)
                bmesh.ops.scale(bm_i, vec=(0.12, chunk_len, 0.10), verts=rr["verts"])
                bmesh.ops.translate(bm_i, vec=(rx, chunk_len * 0.5, rz), verts=rr["verts"])
            for py in range(0, int(chunk_len), 3):
                rp = bmesh.ops.create_cube(bm_i, size=1.0)
                bmesh.ops.scale(bm_i, vec=(0.11, 0.11, 1.35), verts=rp["verts"])
                bmesh.ops.translate(bm_i, vec=(rx, py + 1.5, 0.85), verts=rp["verts"])
                rd = bmesh.ops.create_cube(bm_i, size=1.0)
                bmesh.ops.scale(bm_i, vec=(0.06, 3.15, 0.07), verts=rd["verts"])
                md = Euler((math.radians(18.5 if (py // 3) % 2 == 0 else -18.5), 0.0, 0.0), "XYZ").to_matrix().to_4x4()
                md.translation = Vector((rx, py + 1.5, 0.98))
                bmesh.ops.transform(bm_i, matrix=md, verts=rd["verts"])

            for ly in range(6, int(chunk_len), 12):
                lx = side * 2.72
                mp = Euler((0, 0, 0)).to_matrix().to_4x4()
                mp.translation = Vector((lx, ly, 2.35))
                bmesh.ops.create_cone(bm_i, cap_ends=True, segments=8, radius1=0.09, radius2=0.05, depth=4.1, matrix=mp)
                mc = Euler((0, 0, 0)).to_matrix().to_4x4()
                mc.translation = Vector((lx, ly, 4.65))
                bmesh.ops.create_cone(bm_i, cap_ends=True, segments=6, radius1=0.26, radius2=0.03, depth=0.22, matrix=mc)
                mg = Euler((0, 0, 0)).to_matrix().to_4x4()
                mg.translation = Vector((lx, ly, 4.42))
                bmesh.ops.create_icosphere(bm_gl, subdivisions=2, radius=0.18, matrix=mg)

        # Telegraph poles alongside bridge every 15m (X = +3.95)
        bm_tp = bmesh.new()
        bm_in = bmesh.new()
        for py in range(0, int(chunk_len), 15):
            mp = Euler((0, 0, 0)).to_matrix().to_4x4()
            mp.translation = Vector((3.95, py + 7.5, 0.5))
            bmesh.ops.create_cone(bm_tp, cap_ends=True, segments=8, radius1=0.14, radius2=0.09, depth=11.0, matrix=mp)
            rc = bmesh.ops.create_cube(bm_tp, size=1.0)
            bmesh.ops.scale(bm_tp, vec=(1.65, 0.11, 0.11), verts=rc["verts"])
            bmesh.ops.translate(bm_tp, vec=(3.95, py + 7.5, 5.72), verts=rc["verts"])
            for ix in (-0.65, 0.65):
                mi = Euler((0, 0, 0)).to_matrix().to_4x4()
                mi.translation = Vector((3.95 + ix, py + 7.5, 5.84))
                bmesh.ops.create_cone(bm_in, cap_ends=True, segments=8, radius1=0.048, radius2=0.032, depth=0.12, matrix=mi)

        for name_m, bmx, matx in [
            ("TM_BridgeDeck", bm_d, mats["wood_bridge"]),
            ("TM_BridgeIron", bm_i, mats["bridge_iron"]),
            ("TM_BridgeGlobes", bm_gl, mats["lamp_glow"]),
            ("TM_TelePoles", bm_tp, mats["wood_sleeper"]),
            ("TM_TeleIns", bm_in, mats["insulator"]),
        ]:
            bmesh.ops.recalc_face_normals(bmx, faces=bmx.faces)
            m = bpy.data.meshes.new(name_m)
            bmx.to_mesh(m)
            bmx.free()
            m.materials.append(matx)
            proto_meshes.append((name_m, m, False))

        # Deep gorge floor plane (static below bridge!)
        bm_gf = bmesh.new()
        bmesh.ops.create_grid(bm_gf, x_segments=8, y_segments=8, size=1.0)
        for v in bm_gf.verts:
            v.co.x *= 120.0
            v.co.y = v.co.y * 200.0 + 100.0
            v.co.z = -15.5
        m_gf = bpy.data.meshes.new("GorgeFloorMesh")
        bm_gf.to_mesh(m_gf)
        bm_gf.free()
        o_gf = bpy.data.objects.new("GorgeFloor", m_gf)
        o_gf.data.materials.append(mats["desert_soil"])
        link_obj(o_gf, col)

    else:
        # CANYON or PLAINS: ground strip + ballast mound + beveled sleepers + tie plates + telegraph poles + cacti
        bm_g = bmesh.new()
        bmesh.ops.create_grid(bm_g, x_segments=20, y_segments=12, size=1.0)
        for v in bm_g.verts:
            v.co.x *= 90.0
            v.co.y = (v.co.y + 1.0) * 0.5 * chunk_len
            dist_tr = max(0.0, abs(v.co.x) - 3.2)
            # Periodic in Y (sin(2*pi*y/chunk_len)) -> 100% SEAMLESS WRAP!
            ang_y = v.co.y / chunk_len * math.tau
            undul = (0.32 * math.sin(v.co.x * 0.16 + ang_y) + 0.18 * math.cos(v.co.x * 0.35 - 2 * ang_y)) * min(1.0, dist_tr / 5.0)
            bank = (max(0.0, abs(v.co.x) - (12.0 if biome == "canyon" else 42.0)) ** 1.2) * (0.20 if biome == "canyon" else 0.04)
            v.co.z = undul + bank
        bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
        m_g = bpy.data.meshes.new("TM_Ground")
        bm_g.to_mesh(m_g)
        bm_g.free()
        for p in m_g.polygons:
            p.use_smooth = True
        m_g.materials.append(mats["plains_grass"] if biome == "plains" else mats["desert_soil"])
        proto_meshes.append(("TM_Ground", m_g, False))

        # Ballast mound (supports GN 3D pebbles!)
        bm_b = bmesh.new()
        prof = [(-2.45, -0.04), (-1.82, 0.14), (-1.32, 0.255), (1.32, 0.255), (1.82, 0.14), (2.45, -0.04)]
        rings = []
        ys = 30
        for j in range(ys + 1):
            yy = chunk_len * (j / ys)
            rings.append([bm_b.verts.new((px, yy, pz)) for (px, pz) in prof])
        for j in range(ys):
            for i in range(len(prof) - 1):
                bm_b.faces.new((rings[j][i], rings[j][i + 1], rings[j + 1][i + 1], rings[j + 1][i]))
        bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
        m_b = bpy.data.meshes.new("TM_Ballast")
        bm_b.to_mesh(m_b)
        bm_b.free()
        m_b.materials.append(mats["ballast_base"])
        proto_meshes.append(("TM_Ballast", m_b, include_pebbles))

        # Beveled Wood Sleepers (100 ties per 60m chunk = exact 0.60m spacing -> seamless!)
        bm_t = bmesh.new()
        bm_p = bmesh.new()
        rng_t = random.Random(2026)
        for k in range(100):
            yy = (k + 0.5) * (chunk_len / 100.0)
            tmp = bmesh.new()
            bmesh.ops.create_cube(tmp, size=1.0)
            bmesh.ops.scale(tmp, vec=(2.48, 0.23, 0.16), verts=tmp.verts)
            bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=0.015, segments=1, affect="EDGES")
            bmesh.ops.translate(tmp, vec=(rng_t.uniform(-0.015, 0.015), yy, 0.235), verts=tmp.verts)
            mt = bpy.data.meshes.new("_tt")
            tmp.to_mesh(mt)
            tmp.free()
            bm_t.from_mesh(mt)
            bpy.data.meshes.remove(mt)
            for sx in (-0.72, 0.72):
                rp = bmesh.ops.create_cube(bm_p, size=1.0)
                bmesh.ops.scale(bm_p, vec=(0.24, 0.19, 0.018), verts=rp["verts"])
                bmesh.ops.translate(bm_p, vec=(sx, yy, 0.324), verts=rp["verts"])
        for nm, bmx, mtx in [("TM_Sleepers", bm_t, mats["wood_sleeper"]), ("TM_TiePlates", bm_p, mats["iron_rusty"])]:
            bmesh.ops.recalc_face_normals(bmx, faces=bmx.faces)
            m = bpy.data.meshes.new(nm)
            bmx.to_mesh(m)
            bmx.free()
            m.materials.append(mtx)
            proto_meshes.append((nm, m, False))

        # Telegraph poles every 15m (4 poles per 60m chunk -> whips past camera every 0.45s at 120 km/h!)
        bm_tp = bmesh.new()
        bm_in = bmesh.new()
        for py in (7.5, 22.5, 37.5, 52.5):
            mp = Euler((0, 0, 0)).to_matrix().to_4x4()
            mp.translation = Vector((3.95, py, 3.1))
            bmesh.ops.create_cone(bm_tp, cap_ends=True, segments=8, radius1=0.14, radius2=0.09, depth=6.4, matrix=mp)
            rc = bmesh.ops.create_cube(bm_tp, size=1.0)
            bmesh.ops.scale(bm_tp, vec=(1.65, 0.11, 0.11), verts=rc["verts"])
            bmesh.ops.translate(bm_tp, vec=(3.95, py, 5.72), verts=rc["verts"])
            for ix in (-0.65, 0.65):
                mi = Euler((0, 0, 0)).to_matrix().to_4x4()
                mi.translation = Vector((3.95 + ix, py, 5.84))
                bmesh.ops.create_cone(bm_in, cap_ends=True, segments=8, radius1=0.048, radius2=0.032, depth=0.12, matrix=mi)
        for nm, bmx, mtx in [("TM_TelePoles", bm_tp, mats["wood_sleeper"]), ("TM_TeleIns", bm_in, mats["insulator"])]:
            bmesh.ops.recalc_face_normals(bmx, faces=bmx.faces)
            m = bpy.data.meshes.new(nm)
            bmx.to_mesh(m)
            bmx.free()
            m.materials.append(mtx)
            proto_meshes.append((nm, m, False))

        # Roadside desert scrub / cacti (extra visual speed cues!)
        bm_cac = bmesh.new()
        for cx, cy, ch in [(-5.4, 9.0, 2.5), (6.2, 19.0, 2.9), (-6.8, 33.0, 2.2), (5.6, 47.0, 2.7), (-5.0, 56.0, 2.1)]:
            mc = Euler((0, 0, 0)).to_matrix().to_4x4()
            mc.translation = Vector((cx, cy, ch * 0.5))
            bmesh.ops.create_cone(bm_cac, cap_ends=True, segments=8, radius1=0.16, radius2=0.14, depth=ch, matrix=mc)
            for sd, az in [(1, ch * 0.55), (-1, ch * 0.66)]:
                ma = Euler((0, 0, 0)).to_matrix().to_4x4()
                ma.translation = Vector((cx + sd * 0.42, cy, az + 0.35))
                bmesh.ops.create_cone(bm_cac, cap_ends=True, segments=6, radius1=0.10, radius2=0.09, depth=0.75, matrix=ma)
        m_cac = bpy.data.meshes.new("TM_Cacti")
        bm_cac.to_mesh(m_cac)
        bm_cac.free()
        m_cac.materials.append(mats["cactus"])
        proto_meshes.append(("TM_Cacti", m_cac, False))

    # 4. Instantiate `num_chunks` tiled corridor groups:
    #    Static shots (num_chunks<=4) start at -chunk_len so Y=0..+120 has full ground, ballast, sleepers & 3D pebbles!
    #    High-speed treadmill shots (num_chunks>=5) start at -210m so +Y linear scroll never runs out behind camera!
    chunk_roots = []
    start_y = -chunk_len if num_chunks <= 4 else -210.0
    col_lights = get_or_create_collection("Lighting")
    for c_idx in range(num_chunks):
        base_y = start_y + c_idx * chunk_len
        cr = bpy.data.objects.new(f"TM_Chunk_{c_idx}", None)
        cr.location = (0.0, base_y, 0.0)
        link_obj(cr, col)
        for nm, m, wants_peb in proto_meshes:
            o = bpy.data.objects.new(f"{nm}_{c_idx}", m)
            o.parent = cr
            link_obj(o, col)
            if wants_peb and peb_col:
                add_pebble_gn(o, peb_col, dist_min=0.062, density_max=95.0, seed=77 + c_idx * 13)
        # In bridge biome, add lightweight NON-SHADOW point lights (ZERO shadow buffer overflow -> 3x faster!)
        if biome == "bridge" and 1 <= c_idx <= 5:
            for ly in range(6, int(chunk_len), 12):
                for side in (-1, 1):
                    ld = bpy.data.lights.new(f"TM_Lamp_{c_idx}_{ly}_{side}", type="POINT")
                    ld.energy = 240.0
                    ld.color = (1.0, 0.74, 0.36)
                    ld.use_shadow = False
                    lo = bpy.data.objects.new(f"TM_Lamp_{c_idx}_{ly}_{side}", ld)
                    lo.location = (side * 2.50, ly, 4.35)
                    lo.parent = cr
                    link_obj(lo, col_lights)
        chunk_roots.append((cr, base_y))

    # 5. Multi-Layer Parallax Cliffs & Mesas (scrolling smoothly at 1.0x near / 0.45x far!)
    parallax_near = []
    parallax_far = []
    if biome in ("canyon", "bridge"):
        near_len = 160.0
        for idx, (cx, cy, cz, sc, sd) in enumerate([
            (-34.0, 20.0, -4.0, (16.0, 24.0, 29.0), 101),
            (35.0, 45.0, -4.0, (17.0, 24.0, 32.0), 201),
            (-36.0, 95.0, -5.0, (18.0, 26.0, 35.0), 102),
            (36.0, 125.0, -5.0, (18.0, 25.0, 34.0), 202),
        ]):
            m_cl = build_mesa_mesh(f"TM_NearCliff_{idx}", sc, sd)
            m_cl.materials.append(mats["canyon_cliff"])
            for rep in (-1, 0, 1):
                o = bpy.data.objects.new(f"TM_NearCliff_{idx}_r{rep}", m_cl)
                by = cy + rep * near_len
                o.location = (cx, by, cz)
                link_obj(o, col)
                parallax_near.append((o, by, near_len))
    else:
        # Open Northern Plains: wide distant monumental red-rock mesas on the horizon!
        far_len = 240.0
        for idx, (cx, cy, cz, sc, sd) in enumerate([
            (-68.0, 40.0, -1.0, (28.0, 32.0, 34.0), 301),
            (74.0, 110.0, -1.0, (32.0, 34.0, 38.0), 302),
            (-82.0, 180.0, -1.0, (34.0, 36.0, 42.0), 303),
        ]):
            m_ms = build_mesa_mesh(f"TM_FarMesa_{idx}", sc, sd)
            m_ms.materials.append(mats["canyon_cliff"])
            for rep in (0, 1):
                o = bpy.data.objects.new(f"TM_FarMesa_{idx}_r{rep}", m_ms)
                by = cy + rep * far_len
                o.location = (cx, by, cz)
                link_obj(o, col)
                parallax_far.append((o, by, far_len))

    # Static majestic horizon backdrop mesas (frame the canyon opening far away!)
    for hname, hloc, hsc, hsd in [
        ("HorizonMesa_L", (-42.0, 255.0, -2.0), (36.0, 22.0, 46.0), 601),
        ("HorizonMesa_R", (46.0, 265.0, -2.0), (38.0, 24.0, 50.0), 602),
    ]:
        hm = build_mesa_mesh(hname, hsc, hsd)
        hm.materials.append(mats["canyon_cliff"])
        ho = bpy.data.objects.new(hname, hm)
        ho.location = hloc
        link_obj(ho, col)

    return {
        "chunks": chunk_roots,
        "chunk_len": chunk_len,
        "parallax_near": parallax_near,
        "parallax_far": parallax_far,
    }


def animate_treadmill(tm_info, speed_mps, f_start, f_end, fps=30):
    """Scroll the 420m instanced corridor PURELY LINEARLY backward (+Y) past the oncoming (-Y) locomotive!
    Zero modulo wrap jump inside the shot -> 100% pristine EEVEE shutter motion blur at 110-126 km/h!
    """
    chunks = tm_info["chunks"]
    for f in range(f_start, f_end + 1):
        t = (f - f_start) / float(fps)
        shift = speed_mps * t
        for cr, base_y in chunks:
            cr.location.y = base_y + shift
            cr.keyframe_insert("location", index=1, frame=f)

        for o, by, _span in tm_info["parallax_near"]:
            o.location.y = by + shift * 0.78
            o.keyframe_insert("location", index=1, frame=f)

        for o, by, _span in tm_info["parallax_far"]:
            o.location.y = by + shift * 0.38
            o.keyframe_insert("location", index=1, frame=f)


# ==============================================================================
# V2 CINEMA EXTENSIONS: REAL Y-TURNOUT SWITCHING TRACK & DARK MOUNTAIN TUNNEL
# ==============================================================================

def turnout_curve_pose(y, y_switch=4.0, curve_len=26.0, branch_dx=4.6):
    """Exact smooth tangent curve for a locomotive heading -Y diverging RIGHT (+X) onto a dead-end siding!
    - y >= y_switch: straight main line (x=0, yaw_rad=0)
    - y_switch - curve_len < y < y_switch: smooth cosine S-curve diverging to +branch_dx
    - y <= y_switch - curve_len: straight dead-end siding parallel at x=+branch_dx
    Returns (x, yaw_rad, bank_roll_rad) ready to assign directly to Loco_Root!
    """
    if y >= y_switch:
        return 0.0, 0.0, 0.0
    if y <= y_switch - curve_len:
        return branch_dx, 0.0, 0.0
    u = (y_switch - y) / float(curve_len)  # 0 -> 1
    x = branch_dx * 0.5 * (1.0 - math.cos(math.pi * u))
    # Derivative dx / d(-y) = (branch_dx * pi / (2 * curve_len)) * sin(pi * u)
    slope = (branch_dx * math.pi / (2.0 * curve_len)) * math.sin(math.pi * u)
    # Rotating (0, -1) by +yaw_z gives (+sin(yaw), -cos(yaw)) -> matches +X as y decreases!
    yaw_rad = math.atan(slope)
    # Subtle centrifugal lean outward during sharp swerve!
    bank_roll = -math.radians(3.5) * math.sin(math.pi * u)
    return x, yaw_rad, bank_roll


def build_railway_turnout(mats, col, y_switch=4.0, curve_len=26.0, branch_dx=4.6):
    """Build TRUE 3D Y-Branch Railway Turnout (Curved Steel Siding + Animated Switch Blades + Throw Rod + Red Switch Stand + Buffer + Micro-Vibe Pebbles)!
    Returns dict: stand, lever, blades_l, blades_r, throw_rod, buffer, vibe_pebbles, y_switch, curve_len, branch_dx.
    """
    def _bx(bm, sz, pos, bev=0.015, mi=0, rot=(0, 0, 0)):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=sz, verts=tmp.verts)
        if bev > 0:
            bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bev, segments=1, affect="EDGES")
        m_t = Euler(rot, "XYZ").to_matrix().to_4x4()
        m_t.translation = Vector(pos)
        bmesh.ops.transform(tmp, matrix=m_t, verts=tmp.verts)
        for f in tmp.faces:
            f.material_index = mi
        mt = bpy.data.meshes.new("_to_tmp")
        tmp.to_mesh(mt)
        tmp.free()
        bm.from_mesh(mt)
        bpy.data.meshes.remove(mt)

    # 1. Curved Branch Steel I-Beam Rails (y from y_switch down to y_switch - curve_len - 12m!)
    y_end = y_switch - curve_len - 12.0
    n_steps = 44
    for rtag, offset_x in [("BranchRail_L", -0.72), ("BranchRail_R", 0.72)]:
        bm_r = bmesh.new()
        rings = []
        for j in range(n_steps + 1):
            yy = y_switch - (y_switch - y_end) * (j / n_steps)
            cx, yaw, _ = turnout_curve_pose(yy, y_switch, curve_len, branch_dx)
            # Perpendicular right vector for gauge offset
            nx, ny = math.cos(yaw), math.sin(yaw)
            ring = []
            for px, pz in RAIL_PROFILE:
                wx = cx + (offset_x + px) * nx
                wy = yy + (offset_x + px) * ny
                ring.append(bm_r.verts.new((wx, wy, Z_RAIL_BASE + pz)))
            rings.append(ring)
        np = len(RAIL_PROFILE)
        for j in range(n_steps):
            for i in range(np):
                i2 = (i + 1) % np
                f = bm_r.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]))
                f.material_index = 1 if i in (6, 7, 8) else 0
        bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces)
        mr = bpy.data.meshes.new(rtag + "_Mesh")
        bm_r.to_mesh(mr)
        bm_r.free()
        for p in mr.polygons:
            p.use_smooth = True
        orr = bpy.data.objects.new(rtag, mr)
        orr.data.materials.append(mats["iron_rusty"])
        orr.data.materials.append(mats["steel_rail_top"])
        link_obj(orr, col)

    # 2. Curved Branch Wood Sleepers & Ballast Strip
    bm_sties = bmesh.new()
    bm_sbal = bmesh.new()
    y_cur = y_switch - 0.3
    while y_cur >= y_end:
        cx, yaw, _ = turnout_curve_pose(y_cur, y_switch, curve_len, branch_dx)
        _bx(bm_sties, (2.48, 0.23, 0.16), (cx, y_cur, 0.235), 0.014, 0, rot=(0, 0, yaw))
        y_cur -= 0.62
    # Branch gravel ballast bed
    prof = [(-2.2, -0.04), (-1.45, 0.24), (1.45, 0.24), (2.2, -0.04)]
    b_rings = []
    for j in range(28):
        yy = y_switch - (y_switch - y_end) * (j / 27.0)
        cx, yaw, _ = turnout_curve_pose(yy, y_switch, curve_len, branch_dx)
        nx, ny = math.cos(yaw), math.sin(yaw)
        b_rings.append([bm_sbal.verts.new((cx + px * nx, yy + px * ny, pz)) for px, pz in prof])
    for j in range(27):
        for i in range(len(prof) - 1):
            bm_sbal.faces.new((b_rings[j][i], b_rings[j][i + 1], b_rings[j + 1][i + 1], b_rings[j + 1][i]))

    for nm, bmx, mtx in [("TurnoutSleepers", bm_sties, mats["wood_sleeper"]), ("TurnoutBallast", bm_sbal, mats["ballast_base"])]:
        bmesh.ops.recalc_face_normals(bmx, faces=bmx.faces)
        m = bpy.data.meshes.new(nm + "_Mesh")
        bmx.to_mesh(m)
        bmx.free()
        o = bpy.data.objects.new(nm, m)
        o.data.materials.append(mtx)
        link_obj(o, col)

    # 3. Animated Switch Point Blades (2 gleaming steel tapered tongues pivoting at y_switch - 3.6 -> tips at y_switch!)
    blades = []
    for side_name, rx in [("SwitchBlade_L", -0.66), ("SwitchBlade_R", 0.66)]:
        bm_bl = bmesh.new()
        _bx(bm_bl, (0.055, 3.6, 0.15), (0.0, 1.8, 0.075), 0.008, 0)
        m_bl = bpy.data.meshes.new(side_name + "_Mesh")
        bm_bl.to_mesh(m_bl)
        bm_bl.free()
        o_bl = bpy.data.objects.new(side_name, m_bl)
        o_bl.data.materials.append(mats["steel_rail_top"])
        o_bl.location = (rx, y_switch - 3.6, Z_RAIL_BASE + 0.01)
        link_obj(o_bl, col)
        blades.append(o_bl)

    # 4. Iron Throw Rod connecting the Switch Stand (X=+1.95) directly to BOTH Switch Blades!
    bm_tr = bmesh.new()
    _bx(bm_tr, (2.75, 0.065, 0.055), (0.62, 0.0, 0.0), 0.006, 0)
    m_tr = bpy.data.meshes.new("SwitchThrowRodMesh")
    bm_tr.to_mesh(m_tr)
    bm_tr.free()
    o_rod = bpy.data.objects.new("SwitchThrowRod", m_tr)
    o_rod.data.materials.append(mats["iron_rusty"])
    o_rod.location = (0.0, y_switch - 0.15, Z_RAIL_BASE + 0.05)
    link_obj(o_rod, col)

    # 5. Red-Iron Switch Stand & Animated Lever Arm (X = +1.95, Y = y_switch)
    bm_st = bmesh.new()
    _bx(bm_st, (0.55, 0.55, 0.45), (0.0, 0.0, 0.22), 0.02, 0)
    _bx(bm_st, (0.14, 0.14, 1.55), (0.0, 0.0, 0.95), 0.015, 0)
    _bx(bm_st, (0.05, 0.48, 0.48), (0.0, 0.0, 1.88), 0.01, 1, rot=(math.radians(45.0), 0, 0))
    m_st = bpy.data.meshes.new("TurnoutStandMesh")
    bm_st.to_mesh(m_st)
    bm_st.free()
    o_st = bpy.data.objects.new("TurnoutStand", m_st)
    o_st.data.materials.append(mats["bridge_iron"])
    o_st.data.materials.append(mats["red_paint"])
    o_st.location = (1.95, y_switch, 0.22)
    link_obj(o_st, col)

    bm_lv = bmesh.new()
    _bx(bm_lv, (0.07, 0.07, 1.18), (0.0, 0.0, 0.59), 0.01, 1)
    mb = Euler((0, 0, 0)).to_matrix().to_4x4()
    mb.translation = Vector((0.0, 0.0, 0.78))
    r = bmesh.ops.create_uvsphere(bm_lv, u_segments=14, v_segments=10, radius=0.13, matrix=mb)
    for f in {f for v in r["verts"] for f in v.link_faces}:
        f.material_index = 0
    # Crossbar T-handle at top of lever (Z=1.18) so BOTH white gloves grip cleanly!
    _bx(bm_lv, (0.34, 0.06, 0.06), (0.0, 0.0, 1.16), 0.01, 0)
    m_lv = bpy.data.meshes.new("TurnoutLeverMesh")
    bm_lv.to_mesh(m_lv)
    bm_lv.free()
    o_lv = bpy.data.objects.new("TurnoutLever", m_lv)
    o_lv.data.materials.append(mats["bridge_iron"])
    o_lv.data.materials.append(mats["red_paint"])
    o_lv.location = (1.95, y_switch - 0.14, 0.48)
    o_lv.rotation_euler = Euler((math.radians(-42.0), 0, 0), "XYZ")
    link_obj(o_lv, col)

    # 6. Heavy Red-and-Timber Dead-End Bumper Buffer at end of branch siding!
    buf_y = y_switch - curve_len - 5.0
    bm_bf = bmesh.new()
    _bx(bm_bf, (2.6, 0.45, 0.55), (0.0, 0.0, 1.15), 0.03, 1)
    for sx in (-0.82, 0.82):
        _bx(bm_bf, (0.28, 0.28, 1.65), (sx, 0.55, 0.72), 0.02, 0, rot=(math.radians(32.0), 0, 0))
        _bx(bm_bf, (0.28, 0.28, 1.65), (sx, -0.45, 0.72), 0.02, 0, rot=(math.radians(-28.0), 0, 0))
    m_bf = bpy.data.meshes.new("TurnoutBufferMesh")
    bm_bf.to_mesh(m_bf)
    bm_bf.free()
    o_bf = bpy.data.objects.new("TurnoutBuffer", m_bf)
    o_bf.data.materials.append(mats["wood_dark"])
    o_bf.data.materials.append(mats["red_paint"])
    o_bf.location = (branch_dx, buf_y, 0.30)
    link_obj(o_bf, col)

    # 7. Vibrating Micro-Pebble Cluster around switch blades (Recommendation #6: jumps subtly as train nears!)
    vibe_pebbles = []
    rng_vp = random.Random(606)
    for k in range(18):
        bm_vp = bmesh.new()
        bmesh.ops.create_icosphere(bm_vp, subdivisions=1, radius=rng_vp.uniform(0.028, 0.048))
        m_vp = bpy.data.meshes.new(f"VibePeb_{k}")
        bm_vp.to_mesh(m_vp)
        bm_vp.free()
        o_vp = bpy.data.objects.new(f"VibePebble_{k}", m_vp)
        o_vp.data.materials.append(mats["pebbles"][k % 4])
        px = rng_vp.uniform(-0.95, 1.25)
        py = y_switch + rng_vp.uniform(-1.6, 0.9)
        o_vp.location = (px, py, 0.27)
        link_obj(o_vp, col)
        vibe_pebbles.append((o_vp, 0.27, rng_vp.uniform(0.0, math.tau)))

    return {
        "stand": o_st,
        "lever": o_lv,
        "blade_l": blades[0],
        "blade_r": blades[1],
        "throw_rod": o_rod,
        "buffer": o_bf,
        "vibe_pebbles": vibe_pebbles,
        "y_switch": y_switch,
        "curve_len": curve_len,
        "branch_dx": branch_dx,
    }


def animate_turnout_throw(turnout_info, throw_frac, frame=None):
    """Throw switch lever, throw rod, AND both steel point blades together in physical sync!
    throw_frac = 0.0 (straight main track) -> 1.0 (diverted RIGHT onto curved dead-end siding!).
    """
    u = max(0.0, min(1.0, float(throw_frac)))
    # Lever swings from -42° -> +46°
    turnout_info["lever"].rotation_euler = Euler((math.radians(-42.0 + 88.0 * u), 0.0, 0.0), "XYZ")
    # Throw rod slides laterally +0.18m pushing both steel blades!
    turnout_info["throw_rod"].location.x = 0.18 * u
    # Steel switch point blades pivot from straight (0°) to diverted (-3.8° toward +X tip!)
    ang_rad = math.radians(-3.8 * u)
    turnout_info["blade_l"].rotation_euler = Euler((0.0, 0.0, ang_rad), "XYZ")
    turnout_info["blade_r"].rotation_euler = Euler((0.0, 0.0, ang_rad), "XYZ")
    if frame is not None:
        turnout_info["lever"].keyframe_insert("rotation_euler", frame=frame)
        turnout_info["throw_rod"].keyframe_insert("location", index=0, frame=frame)
        turnout_info["blade_l"].keyframe_insert("rotation_euler", frame=frame)
        turnout_info["blade_r"].keyframe_insert("rotation_euler", frame=frame)


def get_switch_handle_world(turnout_info, hand_x_off=0.0):
    """Exact 3D world position on the red switch lever T-handle (pass hand_x_off=-0.12 for L hand, +0.12 for R hand!)."""
    bpy.context.view_layer.update()
    return turnout_info["lever"].matrix_world @ Vector((hand_x_off, 0.0, 1.16))


def build_dark_tunnel_treadmill(mats, col, chunk_len=30.0, num_chunks=10):
    """Build Showstopper ENCLOSED DARK MOUNTAIN TUNNEL TREADMILL (300m continuous dark arched rock bore!).
    - Zero sunlight leaks inside -> pitch-dark stone walls lit ONLY by locomotive's Volumetric Headlamp Spot,
      overhead glowing cyan-gold telegraph pulse, warm coach windows, & firebox glow!
    - Heavy timber support ribs every 5m whip past at 118 km/h with dramatic motion blur!
    - Ceiling copper telegraph wire at (X=1.15, Z=5.38) + ceiling height 5.95m (so Bandit MUST DUCK on roof!).
    """
    # Continuous static steel rails inside tunnel
    build_continuous_rails(mats, col, y_min=-180.0, y_max=220.0, name_prefix="TunnelRail")

    # Continuous ceiling copper telegraph wire at (X=1.15, Z=5.38)
    cd = bpy.data.curves.new("TunnelCeilingWire", type="CURVE")
    cd.dimensions = "3D"
    cd.bevel_depth = 0.016
    cd.bevel_resolution = 2
    sp = cd.splines.new("POLY")
    sp.points.add(1)
    sp.points[0].co = (1.15, -180.0, 5.38, 1.0)
    sp.points[1].co = (1.15, 220.0, 5.38, 1.0)
    wo = bpy.data.objects.new("TunnelCeilingWire", cd)
    wo.data.materials.append(mats["wire_copper"])
    link_obj(wo, col)

    # Master 30m dark arched stone tunnel bore chunk + heavy timber ribs every 5m + sleepers + ballast!
    bm_bore = bmesh.new()
    bm_ribs = bmesh.new()
    bm_ties = bmesh.new()
    bm_ins = bmesh.new()

    # Thick arched stone tunnel bore (inner radius 3.45m, floor Z=0.0, apex Z=5.95m, outer shell prevents ANY sun leak!)
    arch_pts = [(-3.45, -0.3), (-3.45, 2.5)]
    for k in range(13):
        ang = math.pi * (1.0 - k / 12.0)  # pi -> 0
        arch_pts.append((math.cos(ang) * 3.45, 2.5 + math.sin(ang) * 3.45))
    arch_pts.append((3.45, -0.3))

    ys = 12
    rings = []
    rng_tn = random.Random(555)
    for j in range(ys + 1):
        yy = chunk_len * (j / ys)
        ring = []
        for ax, az in arch_pts:
            # Periodic rocky roughness (sin(2*pi*y/chunk_len) -> 100% seamless!)
            rough = 0.14 * math.sin(yy / chunk_len * math.tau * 2.0 + ax * 1.4 + az * 1.1) if az > 0.2 else 0.0
            ring.append(bm_bore.verts.new((ax + (rough if abs(ax) > 0.5 else 0.0), yy, az + rough * 0.6)))
        rings.append(ring)
    np = len(arch_pts)
    for j in range(ys):
        for i in range(np):
            i2 = (i + 1) % np
            # Flip winding so stone normals face INWARD toward the train!
            bm_bore.faces.new((rings[j][i], rings[j + 1][i], rings[j + 1][i2], rings[j][i2]))
    # Thick outer blackout hood around bore so directional Sun light NEVER leaks into tunnel!
    bmesh.ops.create_cube(bm_bore, size=1.0, matrix=Euler((0, 0, 0)).to_matrix().to_4x4())
    for v in bm_bore.verts[-8:]:
        v.co.x = v.co.x * 9.5
        v.co.y = (v.co.y + 0.5) * chunk_len
        v.co.z = (v.co.z + 0.5) * 7.8 - 0.5
    # Remove front/back endcaps of blackout hood
    for f in list(bm_bore.faces):
        if abs(f.normal.y) > 0.9:
            bm_bore.faces.remove(f)

    # Heavy timber arch support ribs every 5.0m (6 ribs per 30m chunk -> whips past every 0.16s at 118 km/h!)
    for ry in range(0, int(chunk_len), 5):
        for side in (-1, 1):
            r = bmesh.ops.create_cube(bm_ribs, size=1.0)
            bmesh.ops.scale(bm_ribs, vec=(0.34, 0.34, 3.2), verts=r["verts"])
            bmesh.ops.translate(bm_ribs, vec=(side * 3.18, ry + 2.5, 1.5), verts=r["verts"])
        # Overhead horizontal timber cross-beam at Z = 5.65m (Bandit MUST duck beneath this!!)
        rt = bmesh.ops.create_cube(bm_ribs, size=1.0)
        bmesh.ops.scale(bm_ribs, vec=(5.4, 0.32, 0.30), verts=rt["verts"])
        bmesh.ops.translate(bm_ribs, vec=(0.0, ry + 2.5, 5.62), verts=rt["verts"])
        # Turquoise ceiling insulator on every 3rd rib (every 15m)
        if ry % 15 == 0:
            mi = Euler((0, 0, 0)).to_matrix().to_4x4()
            mi.translation = Vector((1.15, ry + 2.5, 5.44))
            bmesh.ops.create_cone(bm_ins, cap_ends=True, segments=10, radius1=0.06, radius2=0.04, depth=0.14, matrix=mi)

    # Sleepers every 0.60m (50 ties per 30m chunk)
    for k in range(50):
        yy = (k + 0.5) * (chunk_len / 50.0)
        rt = bmesh.ops.create_cube(bm_ties, size=1.0)
        bmesh.ops.scale(bm_ties, vec=(2.48, 0.23, 0.16), verts=rt["verts"])
        bmesh.ops.translate(bm_ties, vec=(0.0, yy, 0.235), verts=rt["verts"])

    proto_m = []
    for nm, bmx, mtx in [
        ("DT_StoneBore", bm_bore, mats["tunnel_stone"]),
        ("DT_TimberRibs", bm_ribs, mats["wood_dark"]),
        ("DT_Sleepers", bm_ties, mats["wood_sleeper"]),
        ("DT_CeilingIns", bm_ins, mats["insulator"]),
    ]:
        bmesh.ops.recalc_face_normals(bmx, faces=bmx.faces)
        m = bpy.data.meshes.new(nm)
        bmx.to_mesh(m)
        bmx.free()
        m.materials.append(mtx)
        proto_m.append((nm, m))

    # Tile `num_chunks` (10 x 30m = 300m!) starting at Y = -160m for zero-wrap linear high-speed scroll!
    chunks = []
    start_y = -160.0
    for c_idx in range(num_chunks):
        by = start_y + c_idx * chunk_len
        cr = bpy.data.objects.new(f"DT_Chunk_{c_idx}", None)
        cr.location = (0.0, by, 0.0)
        link_obj(cr, col)
        for nm, m in proto_m:
            o = bpy.data.objects.new(f"{nm}_{c_idx}", m)
            o.parent = cr
            link_obj(o, col)
        chunks.append((cr, by))

    # Bounded Dense Tunnel Haze Volume (makes Volumetric Headlamp Spot Light glow dramatically like a Hollywood thriller!)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 3.0))
    tfog = bpy.context.active_object
    tfog.name = "TunnelFogVolume"
    tfog.scale = (8.0, 120.0, 6.8)
    tfog.display_type = "WIRE"
    tfog.visible_shadow = False
    mv = bpy.data.materials.new("Mat_TunnelFogVolume")
    mv.use_nodes = True
    vnt = mv.node_tree
    vnt.nodes.clear()
    vo = vnt.nodes.new("ShaderNodeOutputMaterial")
    pv = vnt.nodes.new("ShaderNodeVolumePrincipled")
    pv.inputs["Color"].default_value = (0.85, 0.80, 0.72, 1.0)
    pv.inputs["Density"].default_value = 0.0065
    pv.inputs["Anisotropy"].default_value = 0.65
    vnt.links.new(pv.outputs["Volume"], vo.inputs["Volume"])
    tfog.data.materials.append(mv)
    link_obj(tfog, col)

    return {
        "chunks": chunks,
        "chunk_len": chunk_len,
        "parallax_near": [],
        "parallax_far": [],
    }
