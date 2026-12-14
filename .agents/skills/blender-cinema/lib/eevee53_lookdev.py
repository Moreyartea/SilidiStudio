import bpy
import math
import os
import json
import shutil
from mathutils import Euler

STUDIO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
PBR_MANIFEST = os.path.join(STUDIO_ROOT, "assets", "pbr", "manifest.json")
BLENDER_EXE = os.environ.get("BLENDER_EXE") or shutil.which("blender") or "blender"


def load_manifest():
    with open(PBR_MANIFEST, "r") as f:
        return json.load(f)


def clear_scene_safe():
    """Clear all objects & datablocks safely without calling read_factory_settings."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for block in (
        bpy.data.meshes, bpy.data.curves, bpy.data.lights, bpy.data.cameras,
        bpy.data.materials, bpy.data.node_groups, bpy.data.worlds, bpy.data.actions
    ):
        for item in list(block):
            try:
                block.remove(item)
            except Exception:
                pass


def get_or_create_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def load_img(path, non_color=False):
    name = os.path.basename(path)
    if name in bpy.data.images:
        img = bpy.data.images[name]
    else:
        img = bpy.data.images.load(path, check_existing=True)
    if non_color:
        try:
            img.colorspace_settings.name = "Non-Color"
        except Exception:
            pass
    return img


def make_bsdf_mat(name, color, metallic=0.0, roughness=0.5, coat=0.0, coat_rough=0.1,
                  emission=None, emission_str=0.0, backface_cull=False):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = backface_cull
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if emission is not None and emission_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_str
    return mat


def make_pbr_material(name, tex_key, manifest=None, scale=(1.0, 1.0, 1.0), rot_z_deg=0.0,
                      tint=None, tint_fac=0.0, metallic=0.0, rough_mult=1.0,
                      normal_str=1.0, use_box=True, coat=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    if manifest is None:
        manifest = load_manifest()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (650, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (320, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-850, 0)
    mp = nodes.new("ShaderNodeMapping")
    mp.location = (-650, 0)
    mp.inputs["Scale"].default_value = scale
    if abs(rot_z_deg) > 0.01:
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rot_z_deg))
    links.new(tc.outputs["Object" if use_box else "UV"], mp.inputs["Vector"])

    tinfo = manifest["textures"][tex_key]

    tex_d = nodes.new("ShaderNodeTexImage")
    tex_d.location = (-360, 260)
    tex_d.image = load_img(tinfo["diffuse"], non_color=False)
    if use_box:
        tex_d.projection = "BOX"
        tex_d.projection_blend = 0.25
    links.new(mp.outputs["Vector"], tex_d.inputs["Vector"])

    if tint is not None and tint_fac > 0.0:
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.location = (-20, 260)
        mix.inputs["Factor"].default_value = tint_fac
        mix.inputs[7].default_value = (*tint, 1.0)
        links.new(tex_d.outputs["Color"], mix.inputs[6])
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    if "rough" in tinfo:
        tex_r = nodes.new("ShaderNodeTexImage")
        tex_r.location = (-360, -20)
        tex_r.image = load_img(tinfo["rough"], non_color=True)
        if use_box:
            tex_r.projection = "BOX"
            tex_r.projection_blend = 0.25
        links.new(mp.outputs["Vector"], tex_r.inputs["Vector"])
        if abs(rough_mult - 1.0) > 0.01:
            m = nodes.new("ShaderNodeMath")
            m.operation = "MULTIPLY"
            m.use_clamp = True
            m.location = (-20, -20)
            m.inputs[1].default_value = rough_mult
            links.new(tex_r.outputs["Color"], m.inputs[0])
            links.new(m.outputs["Value"], bsdf.inputs["Roughness"])
        else:
            links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    if "normal" in tinfo:
        tex_n = nodes.new("ShaderNodeTexImage")
        tex_n.location = (-360, -300)
        tex_n.image = load_img(tinfo["normal"], non_color=True)
        if use_box:
            tex_n.projection = "BOX"
            tex_n.projection_blend = 0.25
        links.new(mp.outputs["Vector"], tex_n.inputs["Vector"])
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.location = (-20, -300)
        nmap.inputs["Strength"].default_value = normal_str
        links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def setup_eevee53_cinema(
    res_x=1080,
    res_y=1920,
    fps=30,
    taa_samples=20,
    shutter=0.50,
    sun_energy=4.8,
    sun_color=(1.0, 0.85, 0.64),
    sun_rot_deg=(64.0, 12.0, -48.0),
    hdri_rot_deg=145.0,
    hdri_strength=1.05,
    atmo_density=0.00075,
    glare_threshold=1.55,
    glare_strength=0.28,
):
    """Configure Blender 5.3.0 EEVEE with AgX, Fog Glow compositor, HDRI IBL, Key Sun & bounded atmosphere."""
    manifest = load_manifest()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    # AgX Medium High Contrast
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.08

    # EEVEE 5.3 quality + speed tuned (no shadow-buffer overflows!)
    ee = scene.eevee
    ee.taa_render_samples = taa_samples
    ee.taa_samples = 16
    ee.use_shadows = True
    ee.shadow_resolution_scale = 0.85
    try:
        ee.shadow_pool_size = "1024"
    except Exception:
        pass
    ee.use_raytracing = True
    ee.use_volumetric_shadows = True
    ee.volumetric_tile_size = "4"
    ee.volumetric_samples = 48
    ee.volumetric_start = 0.35
    ee.volumetric_end = 220.0

    # Shutter motion blur
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = shutter

    # Blender 5.3 Compositor (compositing_node_group + Fog Glow)
    try:
        ng = bpy.data.node_groups.new("CinemaCompositor", "CompositorNodeTree")
        if hasattr(ng, "interface"):
            ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        scene.compositing_node_group = ng
        rl = ng.nodes.new("CompositorNodeRLayers")
        rl.location = (-300, 0)
        gl = ng.nodes.new("CompositorNodeGlare")
        gl.location = (0, 0)
        for inp in gl.inputs:
            if inp.name == "Type":
                for val in ("Fog Glow", "FOG_GLOW"):
                    try:
                        inp.default_value = val
                        break
                    except Exception:
                        pass
            elif inp.name == "Threshold":
                inp.default_value = glare_threshold
            elif inp.name == "Strength":
                inp.default_value = glare_strength
            elif inp.name == "Size":
                inp.default_value = 0.72
        out_n = ng.nodes.new("NodeGroupOutput")
        out_n.location = (300, 0)
        ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
        ng.links.new(gl.outputs["Image"], out_n.inputs[0])
    except Exception as e:
        print("Compositor warning:", e)

    # World HDRI
    world = bpy.data.worlds.new("CinemaWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    w_out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = hdri_strength
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = load_img(manifest["hdri"], non_color=False)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(hdri_rot_deg))
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], w_out.inputs["Surface"])

    # Warm Key Sun Light
    col_l = get_or_create_collection("Lighting")
    sun_d = bpy.data.lights.new("KeySun", type="SUN")
    sun_d.energy = sun_energy
    sun_d.color = sun_color
    sun_d.angle = math.radians(1.5)
    sun_o = bpy.data.objects.new("KeySun", sun_d)
    sun_o.rotation_euler = Euler(tuple(math.radians(a) for a in sun_rot_deg), "XYZ")
    link_obj(sun_o, col_l)

    # Bounded Atmosphere Volume Cube (gives aerial depth + headlight scatter without killing Sun!)
    if atmo_density > 0.0:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 80.0, 22.0))
        atmo = bpy.context.active_object
        atmo.name = "AtmosphereVolume"
        atmo.scale = (220.0, 320.0, 65.0)
        atmo.display_type = "WIRE"
        atmo.visible_shadow = False
        mat_v = bpy.data.materials.new("Mat_AtmoVolume")
        mat_v.use_nodes = True
        vnt = mat_v.node_tree
        vnt.nodes.clear()
        vo = vnt.nodes.new("ShaderNodeOutputMaterial")
        pv = vnt.nodes.new("ShaderNodeVolumePrincipled")
        pv.inputs["Color"].default_value = (1.0, 0.87, 0.70, 1.0)
        pv.inputs["Density"].default_value = atmo_density
        pv.inputs["Anisotropy"].default_value = 0.60
        vnt.links.new(pv.outputs["Volume"], vo.inputs["Volume"])
        atmo.data.materials.append(mat_v)
        link_obj(atmo, col_l)

    return manifest


def build_western_materials(manifest=None):
    """Build full suite of Western Canyon PBR & utility materials."""
    if manifest is None:
        manifest = load_manifest()
    mats = {}
    mats["desert_soil"] = make_pbr_material(
        "Mat_DesertSoil", "red_laterite_soil_stones", manifest,
        scale=(0.24, 0.24, 0.24), tint=(1.0, 0.72, 0.50), tint_fac=0.45,
        rough_mult=1.05, normal_str=1.25
    )
    mats["plains_grass"] = make_pbr_material(
        "Mat_PlainsPrairie", "red_laterite_soil_stones", manifest,
        scale=(0.18, 0.18, 0.18), tint=(0.92, 0.76, 0.44), tint_fac=0.58,
        rough_mult=1.08, normal_str=1.10
    )
    mats["canyon_cliff"] = make_pbr_material(
        "Mat_CanyonCliff", "cliff_side", manifest,
        scale=(0.14, 0.14, 0.22), tint=(0.95, 0.50, 0.30), tint_fac=0.68,
        rough_mult=1.0, normal_str=1.55
    )
    # Add horizontal sedimentary strata bands to canyon_cliff
    nt = mats["canyon_cliff"].node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    if bsdf.inputs["Base Color"].links:
        base_link = bsdf.inputs["Base Color"].links[0]
        src_sock = base_link.from_socket
        nt.links.remove(base_link)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "Z"
        wave.inputs["Scale"].default_value = 0.28
        wave.inputs["Distortion"].default_value = 3.2
        wave.inputs["Detail"].default_value = 4.0
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.15
        ramp.color_ramp.elements[0].color = (0.48, 0.17, 0.09, 1.0)
        e1 = ramp.color_ramp.elements.new(0.55)
        e1.color = (0.88, 0.44, 0.22, 1.0)
        ramp.color_ramp.elements[2].position = 0.88
        ramp.color_ramp.elements[2].color = (0.98, 0.68, 0.40, 1.0)
        mix_s = nt.nodes.new("ShaderNodeMix")
        mix_s.data_type = "RGBA"
        mix_s.blend_type = "MULTIPLY"
        mix_s.inputs["Factor"].default_value = 0.58
        nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
        nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(src_sock, mix_s.inputs[6])
        nt.links.new(ramp.outputs["Color"], mix_s.inputs[7])
        nt.links.new(mix_s.outputs[2], bsdf.inputs["Base Color"])

    mats["tunnel_stone"] = make_pbr_material(
        "Mat_TunnelStone", "cliff_side", manifest,
        scale=(0.32, 0.32, 0.32), tint=(0.35, 0.30, 0.27), tint_fac=0.72,
        rough_mult=1.05, normal_str=1.5
    )
    mats["wood_sleeper"] = make_pbr_material(
        "Mat_WoodSleeper", "weathered_planks", manifest,
        scale=(0.55, 1.35, 0.85), rot_z_deg=90.0, tint=(0.62, 0.46, 0.34), tint_fac=0.55,
        rough_mult=1.08, normal_str=1.35
    )
    mats["wood_bridge"] = make_pbr_material(
        "Mat_WoodBridge", "weathered_planks", manifest,
        scale=(0.45, 1.15, 0.75), rot_z_deg=90.0, tint=(0.56, 0.40, 0.28), tint_fac=0.58,
        rough_mult=1.02, normal_str=1.25
    )
    mats["wood_building"] = make_pbr_material(
        "Mat_WoodBuilding", "weathered_planks", manifest,
        scale=(0.45, 0.45, 0.45), tint=(0.78, 0.58, 0.42), tint_fac=0.45,
        rough_mult=1.05, normal_str=1.25
    )
    mats["wood_dark"] = make_pbr_material(
        "Mat_WoodDark", "weathered_planks", manifest,
        scale=(0.6, 0.6, 0.6), tint=(0.34, 0.22, 0.14), tint_fac=0.65,
        rough_mult=0.95, normal_str=1.15
    )
    mats["iron_rusty"] = make_pbr_material(
        "Mat_IronRusty", "rusty_metal_04", manifest,
        scale=(1.4, 1.4, 1.4), tint=(0.65, 0.52, 0.45), tint_fac=0.35,
        metallic=0.80, rough_mult=0.72, normal_str=1.15
    )
    mats["bridge_iron"] = make_pbr_material(
        "Mat_BridgeIron", "rusty_metal_04", manifest,
        scale=(0.9, 0.9, 0.9), tint=(0.24, 0.25, 0.27), tint_fac=0.82,
        metallic=0.85, rough_mult=0.62, normal_str=0.8
    )
    mats["ballast_base"] = make_pbr_material(
        "Mat_BallastBase", "red_laterite_soil_stones", manifest,
        scale=(0.8, 0.8, 0.8), tint=(0.45, 0.40, 0.35), tint_fac=0.65,
        rough_mult=1.1, normal_str=1.3
    )
    mats["steel_rail_top"] = make_bsdf_mat("Mat_SteelRailTop", (0.78, 0.76, 0.72), metallic=0.96, roughness=0.16, coat=0.35)
    mats["lamp_glow"] = make_bsdf_mat("Mat_LampGlow", (1.0, 0.88, 0.62), roughness=0.1, emission=(1.0, 0.72, 0.30), emission_str=16.0)
    mats["electric_pulse"] = make_bsdf_mat("Mat_ElectricPulse", (0.55, 0.92, 1.0), roughness=0.05, emission=(0.45, 0.88, 1.0), emission_str=45.0)
    mats["electric_gold"] = make_bsdf_mat("Mat_ElectricGold", (1.0, 0.88, 0.35), roughness=0.05, emission=(1.0, 0.82, 0.28), emission_str=42.0)
    mats["spark_orange"] = make_bsdf_mat("Mat_SparkOrange", (1.0, 0.65, 0.18), roughness=0.05, emission=(1.0, 0.52, 0.08), emission_str=55.0)
    mats["cactus"] = make_bsdf_mat("Mat_Cactus", (0.16, 0.28, 0.12), roughness=0.82)
    mats["insulator"] = make_bsdf_mat("Mat_GlassInsulator", (0.20, 0.68, 0.66), roughness=0.12, coat=0.85)
    mats["wire_copper"] = make_bsdf_mat("Mat_WireCopper", (0.76, 0.44, 0.22), metallic=0.92, roughness=0.26)
    mats["wire_dark"] = make_bsdf_mat("Mat_WireDark", (0.06, 0.06, 0.06), metallic=0.85, roughness=0.35)
    mats["brass"] = make_bsdf_mat("Mat_Brass", (0.90, 0.68, 0.22), metallic=0.96, roughness=0.17, coat=0.30)
    mats["red_paint"] = make_bsdf_mat("Mat_RedPaint", (0.62, 0.07, 0.05), metallic=0.25, roughness=0.34, coat=0.45)
    mats["canvas_tent"] = make_bsdf_mat("Mat_CanvasTent", (0.78, 0.70, 0.54), roughness=0.92)
    mats["vault_steel"] = make_bsdf_mat("Mat_VaultSteel", (0.16, 0.18, 0.21), metallic=0.88, roughness=0.28, coat=0.25)
    mats["window_warm"] = make_bsdf_mat("Mat_WindowWarm", (1.0, 0.82, 0.48), roughness=0.12, emission=(1.0, 0.72, 0.30), emission_str=7.5)

    # 4 distinct natural gravel pebble materials (for Geometry Nodes 3D stone carpet!)
    peb_shades = [
        ("Mat_Pebble_0", (0.075, 0.07, 0.068), 0.85),
        ("Mat_Pebble_1", (0.17, 0.15, 0.135), 0.84),
        ("Mat_Pebble_2", (0.28, 0.20, 0.145), 0.88),
        ("Mat_Pebble_3", (0.36, 0.22, 0.14), 0.86),
    ]
    mats["pebbles"] = []
    for mname, col_rgb, rough in peb_shades:
        mat = make_bsdf_mat(mname, col_rgb, roughness=rough)
        nt_p = mat.node_tree
        pbsdf = next(n for n in nt_p.nodes if n.type == "BSDF_PRINCIPLED")
        if not pbsdf.inputs["Normal"].links:
            ns = nt_p.nodes.new("ShaderNodeTexNoise")
            ns.inputs["Scale"].default_value = 28.0
            ns.inputs["Detail"].default_value = 6.0
            bp = nt_p.nodes.new("ShaderNodeBump")
            bp.inputs["Strength"].default_value = 0.45
            nt_p.links.new(ns.outputs["Fac"], bp.inputs["Height"])
            nt_p.links.new(bp.outputs["Normal"], pbsdf.inputs["Normal"])
        mats["pebbles"].append(mat)

    return mats
