"""Universal Studio Blender 5.3 Helper Library: Living World Micro-Dynamics & 3-Beat Camera Pull-Back Arc.

Reusable across ALL studio episodes & genres:
  1. build_and_animate_falling_rain(...)  - Seamless multi-layer continuous per-frame falling precipitation
  2. animate_blinking_clock_colon(...)    - Crisp 1 Hz blinking digital clock colon (15f ON / 15f OFF @ 30fps)
  3. animate_status_led_pulse(...)        - Blinking CCTV / appliance / indicator LEDs
  4. animate_exterior_headlight_sweep(...) - Exterior passing vehicle light sweep synced with Doppler SFX
  5. animate_subtle_sway(...)             - Gentle secondary motion for hanging signs, curtains, foliage
  6. build_pullback_arc_keys(...)         - 3-Beat Spatial Camera Choreography (Pull-Back -> Sweep -> Push-In)
"""

import math
import random

try:
    import bpy
    import bmesh
except ImportError:
    bpy = None
    bmesh = None


def _iter_fcurves(action):
    """Blender 5.3 Layered Actions compatible fcurve iterator."""
    if action is None:
        return
    if hasattr(action, "fcurves"):
        yield from action.fcurves
        return
    for layer in getattr(action, "layers", ()):
        for strip in getattr(layer, "strips", ()):
            for bag in getattr(strip, "channelbags", ()):
                yield from getattr(bag, "fcurves", ())


def _set_interp(data_block, mode="CONSTANT"):
    if data_block and data_block.animation_data and data_block.animation_data.action:
        for fc in _iter_fcurves(data_block.animation_data.action):
            for kp in fc.keyframe_points:
                kp.interpolation = mode
                if mode == "BEZIER":
                    kp.handle_left_type = "AUTO_CLAMPED"
                    kp.handle_right_type = "AUTO_CLAMPED"


def build_and_animate_falling_rain(
    col,
    x_range=(-3.8, 3.8),
    y_layers=(3.40, 4.35, 5.55),
    z_min=0.0,
    z_max=3.8,
    f_start=1,
    f_end=600,
    drop_speed_per_frame=0.38,
    wind_tilt_deg=8.5,
    streaks_per_layer=95,
    color=(0.76, 0.89, 1.0),
    seed=420,
    name_prefix="RainCurtain",
):
    """Build 3 depth-layered rain curtains with SEAMLESS DUAL-TILE VERTICAL LOOP animated EVERY frame!
    Never appears static, never jumps backward, and reads crisply through glass or outdoors."""
    tile_h = float(z_max - z_min)
    tilt_rad = math.radians(wind_tilt_deg)
    dx_per_m = math.tan(tilt_rad)
    rng = random.Random(seed)
    created = []

    for li, y_pos in enumerate(y_layers):
        # Distinct material alpha & thickness per depth layer (near = crisp, far = soft mist)
        alpha = max(0.22, 0.56 - li * 0.12)
        strength = 1.9 - li * 0.30
        mat = bpy.data.materials.new(f"Mat_{name_prefix}_L{li}")
        mat.use_nodes = True
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*color, 1.0)
        em.inputs["Strength"].default_value = strength
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mx = nt.nodes.new("ShaderNodeMixShader")
        mx.inputs["Fac"].default_value = alpha
        nt.links.new(tr.outputs["BSDF"], mx.inputs[1])
        nt.links.new(em.outputs["Emission"], mx.inputs[2])
        nt.links.new(mx.outputs["Shader"], out.inputs["Surface"])

        # Build DUAL-TILE geometry (tile 0 at [z_min..z_max] + identical tile 1 at [z_max..z_max+tile_h])
        # so wrapping offset by `tile_h` is 100% seamless with ZERO visual pop!
        bm = bmesh.new()
        w_streak = 0.0085 + (0.003 if li == 0 else 0.0)
        for _ in range(streaks_per_layer):
            rx = rng.uniform(x_range[0], x_range[1])
            ry = y_pos + rng.uniform(-0.22, 0.22)
            rz = rng.uniform(z_min, z_max)
            ln = rng.uniform(0.24, 0.46) * (1.0 - li * 0.12)
            dx = ln * dx_per_m
            for tile_z in (0.0, tile_h):
                z0 = rz + tile_z
                bm.faces.new((
                    bm.verts.new((rx, ry, z0)),
                    bm.verts.new((rx + w_streak, ry, z0)),
                    bm.verts.new((rx + w_streak + dx, ry, z0 + ln)),
                    bm.verts.new((rx + dx, ry, z0 + ln)),
                ))
        mesh = bpy.data.meshes.new(f"{name_prefix}_L{li}_Mesh")
        bm.to_mesh(mesh)
        bm.free()

        obj = bpy.data.objects.new(f"{name_prefix}_L{li}", mesh)
        obj.data.materials.append(mat)
        obj.visible_shadow = False
        col.objects.link(obj)

        # Animate continuous per-frame falling motion (different speed parallax per depth layer!)
        v_layer = drop_speed_per_frame * (1.08 - li * 0.14)
        for f in range(f_start, f_end + 1):
            phase = ((f - f_start) * v_layer) % tile_h
            obj.location.z = -phase
            obj.location.x = -phase * dx_per_m * 0.35
            obj.keyframe_insert("location", frame=f)
        _set_interp(obj, "CONSTANT")
        created.append(obj)

    return created


def animate_blinking_clock_colon(colon_obj, f_start=1, f_end=600, fps=30):
    """Blink a digital clock middle colon `:` cleanly at 1 Hz (0.5s ON / 0.5s OFF)."""
    half = max(1, int(round(fps * 0.5)))
    on = True
    for f in range(f_start, f_end + 1, half):
        colon_obj.hide_render = not on
        colon_obj.hide_viewport = not on
        colon_obj.keyframe_insert("hide_render", frame=f)
        colon_obj.keyframe_insert("hide_viewport", frame=f)
        on = not on
    _set_interp(colon_obj, "CONSTANT")


def animate_status_led_pulse(em_node, f_start=1, f_end=600, period_frames=30, on_frames=12,
                             on_strength=3.6, off_strength=0.15):
    """Pulse an indicator/CCTV/appliance LED emission node cleanly with CONSTANT interpolation."""
    for f in range(f_start, f_end + 1, period_frames):
        em_node.inputs["Strength"].default_value = on_strength
        em_node.inputs["Strength"].keyframe_insert("default_value", frame=f)
        f_off = min(f_end, f + on_frames)
        em_node.inputs["Strength"].default_value = off_strength
        em_node.inputs["Strength"].keyframe_insert("default_value", frame=f_off)


def animate_exterior_headlight_sweep(light_obj, f_start, duration_frames=54,
                                     yaw_from_deg=-55.0, yaw_to_deg=55.0, peak_energy=420.0):
    """Animate passing-vehicle exterior headlight sweeping across interior walls/glass.
    Sync `f_start` with Doppler passing-vehicle SFX timestamp for instant cinematic realism!"""
    ld = light_obj.data
    f_mid = f_start + duration_frames // 2
    f_end = f_start + duration_frames

    for f, en in ((max(1, f_start - 1), 0.0), (f_start + 8, peak_energy * 0.75),
                  (f_mid, peak_energy), (f_end - 8, peak_energy * 0.55), (f_end, 0.0)):
        ld.energy = en
        ld.keyframe_insert("energy", frame=f)
    _set_interp(ld, "BEZIER")

    for f, deg in ((f_start, yaw_from_deg), (f_end, yaw_to_deg)):
        light_obj.rotation_euler.z = math.radians(deg)
        light_obj.keyframe_insert("rotation_euler", index=2, frame=f)
    _set_interp(light_obj, "BEZIER")


def animate_subtle_sway(obj, f_start=1, f_end=600, axis=0, amp_deg=1.3, period_sec=4.2, fps=30, step=6):
    """Gentle continuous secondary sway for hanging signs, curtains, cables, or plants."""
    base = obj.rotation_euler[axis]
    for f in range(f_start, f_end + 1, step):
        t = (f - f_start) / float(fps)
        obj.rotation_euler[axis] = base + math.radians(amp_deg * math.sin(t * math.tau / period_sec))
        obj.keyframe_insert("rotation_euler", index=axis, frame=f)
    _set_interp(obj, "BEZIER")


def build_pullback_arc_keys(
    start_pos,
    start_tgt,
    end_pos,
    end_tgt,
    f_start,
    pullback_dist=0.52,
    pullback_frames=22,
    sweep_frames=46,
    settle_frames=28,
    mid_pos_override=None,
    mid_tgt_override=None,
):
    """Generate cinematic 3-Beat Spatial Camera Choreography keyframes:
      Beat 1 (Pull-Back): Breathe back away from `start_tgt` by `pullback_dist` to clear foreground & show geography
      Beat 2 (Bezier Sweep): Smooth spatial arc toward the new subject corridor
      Beat 3 (Push-In Settle): Deliberate glide into `end_pos` locking cleanly onto `end_tgt`.
    Returns `(pos_keys, tgt_keys)` ready to append into `setup_continuous_camera()`."""
    vx = start_pos[0] - start_tgt[0]
    vy = start_pos[1] - start_tgt[1]
    vz = start_pos[2] - start_tgt[2]
    nrm = math.sqrt(vx * vx + vy * vy + vz * vz) or 1.0
    pb_pos = (
        start_pos[0] + (vx / nrm) * pullback_dist,
        start_pos[1] + (vy / nrm) * pullback_dist,
        start_pos[2] + (vz / nrm) * pullback_dist * 0.35 + 0.04,
    )

    f_pb = int(f_start + pullback_frames)
    f_sw = int(f_pb + sweep_frames)
    f_en = int(f_sw + settle_frames)

    if mid_pos_override is None:
        mid_pos = (
            0.45 * pb_pos[0] + 0.55 * end_pos[0],
            0.45 * pb_pos[1] + 0.55 * end_pos[1],
            0.40 * pb_pos[2] + 0.60 * end_pos[2],
        )
    else:
        mid_pos = mid_pos_override

    if mid_tgt_override is None:
        mid_tgt = (
            0.30 * start_tgt[0] + 0.70 * end_tgt[0],
            0.30 * start_tgt[1] + 0.70 * end_tgt[1],
            0.30 * start_tgt[2] + 0.70 * end_tgt[2],
        )
    else:
        mid_tgt = mid_tgt_override

    pos_keys = [
        (int(f_start), tuple(start_pos)),
        (f_pb, pb_pos),
        (f_sw, tuple(mid_pos)),
        (f_en, tuple(end_pos)),
    ]
    tgt_keys = [
        (int(f_start), tuple(start_tgt)),
        (f_pb, tuple(start_tgt)),
        (f_sw, tuple(mid_tgt)),
        (f_en, tuple(end_tgt)),
    ]
    return pos_keys, tgt_keys
