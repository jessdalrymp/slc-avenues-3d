#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
===============================================================================
Blender 5.x Raytraced Botanical Foliage, Bark & Architectural Material Baker
===============================================================================
Runs headlessly inside official Blender (`blender.exe --background --python ...`)
using Cycles CPU raytracing + 3D `bmesh` botanical & masonry geometry to bake:

  1. `textures/blender_foliage_atlas.png` (RGBA alpha-cutout botanical atlas):
       - Top-Left     (u 0.0..0.5, v_img 0.0..0.5): Heritage American Elm / Maple bough
       - Top-Right    (u 0.5..1.0, v_img 0.0..0.5): City Creek Fremont Cottonwood bough
       - Bottom-Left  (u 0.0..0.5, v_img 0.5..1.0): Wasatch & Cemetery Pine / Blue Spruce bough
       - Bottom-Right (u 0.5..1.0, v_img 0.5..1.0): Deeply furrowed 3D mature tree bark

  2. `textures/blender_materials_atlas.jpg` (RGB architectural & street atlas):
       - Top-Left     (u 0.0..0.5, v_img 0.0..0.5): Weathered aggregate asphalt + tar seams
       - Top-Right    (u 0.5..1.0, v_img 0.0..0.5): Broom-finished concrete sidewalk & curb
       - Bottom-Left  (u 0.0..0.5, v_img 0.5..1.0): 3D running-bond masonry brick & mortar (tintable)
       - Bottom-Right (u 0.5..1.0, v_img 0.5..1.0): 3D staggered overlapping roof shingles (tintable)

  3. `src/blender_baked_assets.js` (`window.SLCBlenderAssets` base64 bundle)
===============================================================================
"""

import base64
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
TEX_DIR = os.path.join(PROJECT_DIR, "textures")
OUT_JS = os.path.join(PROJECT_DIR, "src", "blender_baked_assets.js")


# Deterministic LCG so bakes are 100% reproducible
class DetRng:
    def __init__(self, seed=18472026):
        self.s = seed & 0xFFFFFFFF

    def next(self):
        self.s = (self.s * 1664525 + 1013904223) & 0xFFFFFFFF
        return self.s / 4294967296.0

    def uniform(self, a, b):
        return a + (b - a) * self.next()


def set_bsdf_input(bsdf, name, val):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = val


def make_vertex_color_material(name, roughness=0.58, subsurface=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (360, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (80, 0)
    set_bsdf_input(bsdf, "Roughness", roughness)
    set_bsdf_input(bsdf, "Specular IOR Level", 0.42)
    if subsurface > 0.0:
        set_bsdf_input(bsdf, "Subsurface Weight", subsurface)
        set_bsdf_input(bsdf, "Subsurface Scale", 0.04)

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.location = (-200, 0)
    vcol.layer_name = "Col"

    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def setup_ortho_bake_scene(res_x, res_y, transparent=True, samples=24):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    if hasattr(scene.cycles, "use_adaptive_sampling"):
        scene.cycles.use_adaptive_sampling = True
    if hasattr(scene.cycles, "use_denoising"):
        scene.cycles.use_denoising = False

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent

    # Standard sRGB view transform so baked colors are crisp & vibrant (not washed-out gray)
    for vt in ("Standard", "AgX", "Filmic"):
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            continue

    # Bright natural sky hemisphere bounce world
    world = bpy.data.worlds.new("BakeWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wbg.inputs["Color"].default_value = (0.76, 0.84, 0.92, 1.0)
    wbg.inputs["Strength"].default_value = 0.72
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])

    # Oblique warm sunlight for rich 3D leaf-on-leaf & brick/shingle micro-shadows
    sun_d = bpy.data.lights.new("BakeSun", type="SUN")
    sun_d.energy = 3.25
    sun_d.color = (1.0, 0.97, 0.91)
    if hasattr(sun_d, "angle"):
        sun_d.angle = math.radians(5.5)
    sun_o = bpy.data.objects.new("BakeSun", sun_d)
    sun_o.rotation_euler = (math.radians(32.0), math.radians(-26.0), math.radians(18.0))
    scene.collection.objects.link(sun_o)

    # Soft opposite fill light so shadows stay botanical & luminous, never pitch-black
    fill_d = bpy.data.lights.new("BakeFill", type="SUN")
    fill_d.energy = 0.85
    fill_d.color = (0.82, 0.90, 1.0)
    if hasattr(fill_d, "angle"):
        fill_d.angle = math.radians(28.0)
    fill_o = bpy.data.objects.new("BakeFill", fill_d)
    fill_o.rotation_euler = (math.radians(-28.0), math.radians(32.0), 0.0)
    scene.collection.objects.link(fill_o)

    # Orthographic top-down camera covering X in [-1, 1], Y in [-1, 1]
    cam_d = bpy.data.cameras.new("BakeOrthoCam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 2.0
    cam_d.clip_start = 0.1
    cam_d.clip_end = 20.0
    cam_o = bpy.data.objects.new("BakeOrthoCam", cam_d)
    cam_o.location = (0.0, 0.0, 5.0)
    cam_o.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    return scene


def add_tapered_twig(bm, col_layer, p0, p1, r0, r1, col_rgba, segs=6):
    axis = p1 - p0
    length = axis.length
    if length < 1e-5:
        return
    z_dir = axis.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(z_dir.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    x_dir = z_dir.cross(ref).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    ring0 = []
    ring1 = []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        ca, sa = math.cos(ang), math.sin(ang)
        off = x_dir * ca + y_dir * sa
        ring0.append(bm.verts.new(p0 + off * r0))
        ring1.append(bm.verts.new(p1 + off * r1))

    for i in range(segs):
        ni = (i + 1) % segs
        try:
            f = bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
            f.smooth = True
            for lp in f.loops:
                lp[col_layer] = col_rgba
        except ValueError:
            pass


def add_serrated_leaf(bm, col_layer, origin, dir_xy, length, width, pitch, roll, base_col, tip_col, heart=False):
    """Creates a realistic 3D V-folded ovate/serrated or deltoid cottonwood leaf with midrib."""
    fwd = Vector((dir_xy[0], dir_xy[1], math.sin(pitch))).normalized()
    up_ref = Vector((0.0, 0.0, 1.0))
    side = fwd.cross(up_ref)
    if side.length < 1e-4:
        side = Vector((1.0, 0.0, 0.0))
    side.normalize()
    up = side.cross(fwd).normalized()

    # Apply roll around leaf midrib
    cr, sr = math.cos(roll), math.sin(roll)
    side_r = side * cr + up * sr
    up_r = -side * sr + up * cr

    # Petiole + 5-station serrated blade profile (creates folded central vein + crisp toothed silhouette!)
    if heart:
        # Fremont Cottonwood deltoid/cordate leaf profile
        stations = [
            (0.00, 0.015, 0.000),
            (0.14, 0.48,  0.010),
            (0.36, 0.56,  0.014),
            (0.62, 0.39,  0.008),
            (0.84, 0.18, -0.004),
            (1.00, 0.00, -0.014),
        ]
    else:
        # American Elm / Maple serrated ovate leaf profile
        stations = [
            (0.00, 0.012, 0.000),
            (0.18, 0.32,  0.008),
            (0.42, 0.50,  0.014),
            (0.66, 0.42,  0.010),
            (0.85, 0.22,  0.000),
            (1.00, 0.00, -0.012),
        ]

    rows = []
    cols = []
    for t, w_fac, arch_z in stations:
        c_mid = origin + fwd * (length * t) + up_r * (length * arch_z)
        rc = (
            base_col[0] + (tip_col[0] - base_col[0]) * t,
            base_col[1] + (tip_col[1] - base_col[1]) * t,
            base_col[2] + (tip_col[2] - base_col[2]) * t,
            1.0,
        )
        # Midrib slightly brighter yellow-green
        mc = (min(1.0, rc[0] * 1.12 + 0.03), min(1.0, rc[1] * 1.10 + 0.03), rc[2] * 0.95, 1.0)
        if w_fac <= 0.001:
            v_tip = bm.verts.new(c_mid)
            rows.append((v_tip,))
            cols.append((rc,))
        else:
            hw = width * w_fac
            fold = hw * 0.16  # V-fold dihedral along midrib catches oblique sun realistically!
            v_l = bm.verts.new(c_mid - side_r * hw + up_r * fold)
            v_m = bm.verts.new(c_mid)
            v_r = bm.verts.new(c_mid + side_r * hw + up_r * fold)
            rows.append((v_l, v_m, v_r))
            cols.append((rc, mc, rc))

    for i in range(len(rows) - 1):
        r0, r1 = rows[i], rows[i + 1]
        c0, c1 = cols[i], cols[i + 1]
        if len(r1) == 1:
            vt = r1[0]
            ct = c1[0]
            for tri, tcols in (((r0[0], r0[1], vt), (c0[0], c0[1], ct)), ((r0[1], r0[2], vt), (c0[1], c0[2], ct))):
                try:
                    f = bm.faces.new(tri)
                    for k, lp in enumerate(f.loops):
                        lp[col_layer] = tcols[k]
                except ValueError:
                    pass
        else:
            for q, qcols in (
                ((r0[0], r0[1], r1[1], r1[0]), (c0[0], c0[1], c1[1], c1[0])),
                ((r0[1], r0[2], r1[2], r1[1]), (c0[1], c0[2], c1[2], c1[1])),
            ):
                try:
                    f = bm.faces.new(q)
                    for k, lp in enumerate(f.loops):
                        lp[col_layer] = qcols[k]
                except ValueError:
                    pass


def build_deciduous_bough_quadrant(bm_wood, col_wood, bm_leaf, col_leaf, cx, cy, rng, is_cottonwood=False):
    """Builds a full natural branching deciduous bough spray inside a 0.88x0.88 quadrant."""
    bark_col = (0.42, 0.36, 0.29, 1.0) if is_cottonwood else (0.31, 0.24, 0.18, 1.0)
    base_pt = Vector((cx, cy - 0.41, 0.04))

    # Recursive forked branches + leaf clusters with airy natural openings
    def grow_branch(p_start, angle, length, radius, depth, z_base):
        steps = 4
        prev = p_start
        cur_ang = angle
        for s in range(1, steps + 1):
            t = s / steps
            cur_ang += rng.uniform(-0.14, 0.14)
            step_len = length / steps
            nxt = Vector((
                prev.x + math.cos(cur_ang) * step_len,
                prev.y + math.sin(cur_ang) * step_len,
                z_base + 0.035 * depth + t * 0.04,
            ))
            # Keep strictly inside quadrant safe margin so mipmaps never bleed!
            nxt.x = max(cx - 0.43, min(cx + 0.43, nxt.x))
            nxt.y = max(cy - 0.43, min(cy + 0.43, nxt.y))
            r_cur = radius * (1.0 - 0.45 * ((s - 1) / steps))
            r_nxt = radius * (1.0 - 0.45 * t)
            add_tapered_twig(bm_wood, col_wood, prev, nxt, r_cur, max(0.003, r_nxt), bark_col, segs=5)

            # Spawn leaves along mid and outer twigs (with natural skylight openings in upper crown)
            if (depth >= 1 and (s >= 2 or depth >= 2)) or (depth == 0 and s >= 3):
                if depth == 3 and rng.next() < 0.26:
                    prev = nxt
                    continue  # airy dappled skylight pockets inside outer crown!
                n_leaves = 2 if depth == 0 else (3 if depth == 1 else (4 if not is_cottonwood else 3))
                for li in range(n_leaves):
                    side_sgn = 1.0 if (li % 2 == 0) else -1.0
                    l_ang = cur_ang + side_sgn * rng.uniform(0.38, 1.22) + rng.uniform(-0.24, 0.24)
                    l_len = rng.uniform(0.064, 0.108) if not is_cottonwood else rng.uniform(0.068, 0.114)
                    l_wid = l_len * (0.78 if is_cottonwood else 0.55)
                    lx = nxt.x + math.cos(l_ang) * 0.008
                    ly = nxt.y + math.sin(l_ang) * 0.008
                    if abs(lx - cx) + l_len > 0.455 or abs(ly - cy) + l_len > 0.455:
                        continue
                    lz = nxt.z + rng.uniform(-0.02, 0.09)
                    # Height-dependent natural chlorophyll variation (deeper shade inside, sunlit chartreuse/emerald outside)
                    sun_t = max(0.0, min(1.0, (lz - 0.04) / 0.22 + rng.uniform(-0.18, 0.22)))
                    if is_cottonwood:
                        b_col = (0.19 + 0.15 * sun_t, 0.38 + 0.20 * sun_t, 0.13 + 0.07 * sun_t)
                        t_col = (0.30 + 0.20 * sun_t, 0.50 + 0.20 * sun_t, 0.16 + 0.08 * sun_t)
                    else:
                        b_col = (0.14 + 0.11 * sun_t, 0.32 + 0.18 * sun_t, 0.11 + 0.06 * sun_t)
                        t_col = (0.23 + 0.16 * sun_t, 0.44 + 0.20 * sun_t, 0.15 + 0.07 * sun_t)

                    add_serrated_leaf(
                        bm_leaf,
                        col_leaf,
                        Vector((lx, ly, lz)),
                        (math.cos(l_ang), math.sin(l_ang)),
                        l_len,
                        l_wid,
                        pitch=rng.uniform(-0.32, 0.42),
                        roll=rng.uniform(-0.55, 0.55),
                        base_col=b_col,
                        tip_col=t_col,
                        heart=is_cottonwood,
                    )
            prev = nxt

        if depth < 3:
            spread = rng.uniform(0.40, 0.64)
            grow_branch(prev, cur_ang + spread, length * rng.uniform(0.64, 0.78), radius * 0.62, depth + 1, prev.z)
            grow_branch(prev, cur_ang - spread * rng.uniform(0.85, 1.15), length * rng.uniform(0.62, 0.76), radius * 0.60, depth + 1, prev.z)
            if depth == 1 and rng.next() < 0.65:
                grow_branch(prev, cur_ang + rng.uniform(-0.15, 0.15), length * 0.68, radius * 0.56, depth + 1, prev.z + 0.02)

    # 3 primary diverging bough leaders radiating from bottom stem
    for main_ang, main_len, main_r in (
        (math.pi * 0.50, 0.30, 0.017),
        (math.pi * 0.50 + 0.54, 0.26, 0.013),
        (math.pi * 0.50 - 0.54, 0.26, 0.013),
    ):
        grow_branch(base_pt, main_ang, main_len, main_r, 0, 0.04)


def add_pine_needle(bm, col_layer, origin, dir_vec, length, width, col_base, col_tip):
    fwd = dir_vec.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(fwd.z) < 0.95 else Vector((1.0, 0.0, 0.0))
    side = fwd.cross(ref).normalized()
    v0 = bm.verts.new(origin - side * (width * 0.5))
    v1 = bm.verts.new(origin + side * (width * 0.5))
    v2 = bm.verts.new(origin + fwd * length)
    try:
        f = bm.faces.new((v0, v1, v2))
        f.loops[0][col_layer] = (*col_base, 1.0)
        f.loops[1][col_layer] = (*col_base, 1.0)
        f.loops[2][col_layer] = (*col_tip, 1.0)
    except ValueError:
        pass


def build_conifer_bough_quadrant(bm_wood, col_wood, bm_leaf, col_leaf, cx, cy, rng):
    """Builds a realistic layered Wasatch Blue Spruce / Ponderosa Pine bough with ~1,100 3D needles."""
    shoot_col = (0.34, 0.23, 0.16, 1.0)
    p_bot = Vector((cx, cy - 0.43, 0.05))
    p_top = Vector((cx, cy + 0.40, 0.14))
    add_tapered_twig(bm_wood, col_wood, p_bot, p_top, 0.018, 0.005, shoot_col, segs=6)

    def populate_shoot_needles(p0, p1, density, n_len_scale):
        seg = p1 - p0
        slen = seg.length
        if slen < 1e-4:
            return
        sdir = seg.normalized()
        count = max(6, int(slen * density))
        for i in range(count):
            t = i / max(1, count - 1)
            pos = p0.lerp(p1, t)
            # Whorl of 3 needles at each node pointing forward-outward
            for w in range(3):
                az = rng.uniform(-1.25, 1.25)
                pitch = rng.uniform(-0.35, 0.65)
                ang_xy = math.atan2(sdir.y, sdir.x) + az * 0.78
                ndir = Vector((math.cos(ang_xy) * math.cos(pitch), math.sin(ang_xy) * math.cos(pitch), math.sin(pitch)))
                nlen = rng.uniform(0.048, 0.082) * n_len_scale
                tip = pos + ndir * nlen
                if abs(tip.x - cx) > 0.455 or abs(tip.y - cy) > 0.455:
                    continue
                glaucous = rng.uniform(0.0, 1.0)
                c_b = (0.10 + 0.06 * glaucous, 0.24 + 0.10 * glaucous, 0.15 + 0.09 * glaucous)
                c_t = (0.18 + 0.10 * glaucous, 0.36 + 0.14 * glaucous, 0.23 + 0.12 * glaucous)
                add_pine_needle(bm_leaf, col_leaf, pos, ndir, nlen, 0.0095, c_b, c_t)

    populate_shoot_needles(p_bot, p_top, 115, 1.0)

    # 7 pairs of tapering lateral conifer branchlets + sub-twigs
    tiers = 7
    for ti in range(tiers):
        tf = (ti + 0.5) / tiers
        y_node = (cy - 0.36) + tf * 0.70
        z_node = 0.06 + tf * 0.08
        span = (1.0 - tf * 0.72) * 0.38
        for sgn in (-1.0, 1.0):
            n0 = Vector((cx, y_node + rng.uniform(-0.015, 0.015), z_node))
            ang = (math.pi * 0.5) - sgn * rng.uniform(0.88, 1.08)
            n1 = Vector((
                max(cx - 0.42, min(cx + 0.42, n0.x + math.cos(ang) * span)),
                max(cy - 0.42, min(cy + 0.42, n0.y + math.sin(ang) * span)),
                z_node + rng.uniform(0.01, 0.04),
            ))
            add_tapered_twig(bm_wood, col_wood, n0, n1, 0.010 * (1.1 - tf * 0.5), 0.0035, shoot_col, segs=5)
            populate_shoot_needles(n0, n1, 130, 0.95 - tf * 0.22)

            # Secondary sub-branchlet on lower/mid tiers for lush feathery conifer silhouette
            if ti < 5:
                mid = n0.lerp(n1, 0.48)
                sub_ang = ang + sgn * 0.48
                sub_end = Vector((
                    max(cx - 0.42, min(cx + 0.42, mid.x + math.cos(sub_ang) * span * 0.52)),
                    max(cy - 0.42, min(cy + 0.42, mid.y + math.sin(sub_ang) * span * 0.52)),
                    mid.z + 0.02,
                ))
                add_tapered_twig(bm_wood, col_wood, mid, sub_end, 0.006, 0.003, shoot_col, segs=4)
                populate_shoot_needles(mid, sub_end, 120, 0.82)


def smooth_noise_periodic(u, v, freq_u, freq_v, seed):
    """Smooth bicubic-like periodic value noise on [0..1]x[0..1] for organic bark fissures."""
    x = u * freq_u
    y = v * freq_v
    ix = int(math.floor(x))
    iy = int(math.floor(y))
    fx = x - ix
    fy = y - iy
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    ix0 = ix % freq_u
    ix1 = (ix + 1) % freq_u
    iy0 = iy % freq_v
    iy1 = (iy + 1) % freq_v
    n00 = hash2d(ix0, iy0, seed)
    n10 = hash2d(ix1, iy0, seed)
    n01 = hash2d(ix0, iy1, seed)
    n11 = hash2d(ix1, iy1, seed)
    nx0 = n00 + (n10 - n00) * sx
    nx1 = n01 + (n11 - n01) * sx
    return nx0 + (nx1 - nx0) * sy


def build_furrowed_bark_quadrant(bm, col_layer, x0, x1, y0, y1):
    """Builds a high-res 120x120 3D sculpted organic furrowed mature elm/cottonwood bark slab."""
    nx, ny = 120, 120
    verts = []
    cols = []
    for j in range(ny + 1):
        v = j / ny
        wy = y0 + (y1 - y0) * v
        row_v = []
        row_c = []
        for i in range(nx + 1):
            u = i / nx
            wx = x0 + (x1 - x0) * u
            # Multi-octave anisotropic fBm stretched vertically (natural irregular fissured tree bark!)
            warp = (
                (smooth_noise_periodic(u, v, 6, 3, 101) - 0.5) * 0.16
                + (smooth_noise_periodic(u, v, 12, 6, 203) - 0.5) * 0.08
            )
            uw = (u + warp) % 1.0
            f1 = abs(smooth_noise_periodic(uw, v, 10, 3, 307) * 2.0 - 1.0)
            f2 = abs(smooth_noise_periodic(uw, v, 22, 6, 409) * 2.0 - 1.0)
            f3 = smooth_noise_periodic(uw, v, 44, 14, 521)
            f4 = smooth_noise_periodic(u, v, 80, 32, 613)
            # Ridge-fissure profile: deep irregular V-furrows separating flat scaly bark plates
            ridges = f1 * 0.52 + f2 * 0.32 + f3 * 0.16
            plate_h = math.pow(max(0.0, min(1.0, ridges)), 0.58)
            scaly = 0.86 + 0.22 * (f4 - 0.5)
            h_val = max(0.0, min(1.0, plate_h * scaly))

            z = h_val * 0.095
            moss = max(0.0, smooth_noise_periodic(u, v, 5, 5, 733) - 0.56) * (1.0 - plate_h) * 0.55
            cr = 0.13 + 0.33 * h_val - moss * 0.05
            cg = 0.11 + 0.28 * h_val + moss * 0.08
            cb = 0.09 + 0.23 * h_val - moss * 0.03
            row_v.append(bm.verts.new((wx, wy, z)))
            row_c.append((max(0.04, min(0.95, cr)), max(0.04, min(0.95, cg)), max(0.04, min(0.95, cb)), 1.0))
        verts.append(row_v)
        cols.append(row_c)

    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
            f.smooth = True
            f.loops[0][col_layer] = cols[j][i]
            f.loops[1][col_layer] = cols[j][i + 1]
            f.loops[2][col_layer] = cols[j + 1][i + 1]
            f.loops[3][col_layer] = cols[j + 1][i]


def bake_foliage_atlas(out_png):
    scene = setup_ortho_bake_scene(1024, 1024, transparent=True, samples=22)
    rng = DetRng(18470724)

    bm_wood = bmesh.new()
    col_wood = bm_wood.loops.layers.color.new("Col")
    bm_leaf = bmesh.new()
    col_leaf = bm_leaf.loops.layers.color.new("Col")

    # Quadrant Top-Left (-0.5, +0.5): Heritage American Elm / Maple Bough
    build_deciduous_bough_quadrant(bm_wood, col_wood, bm_leaf, col_leaf, -0.50, 0.50, rng, is_cottonwood=False)
    # Quadrant Top-Right (+0.5, +0.5): City Creek Fremont Cottonwood Bough
    build_deciduous_bough_quadrant(bm_wood, col_wood, bm_leaf, col_leaf, 0.50, 0.50, rng, is_cottonwood=True)
    # Quadrant Bottom-Left (-0.5, -0.5): Wasatch & Cemetery Pine / Blue Spruce Bough
    build_conifer_bough_quadrant(bm_wood, col_wood, bm_leaf, col_leaf, -0.50, -0.50, rng)
    # Quadrant Bottom-Right (0.0..1.0, -1.0..0.0): Deeply Furrowed 3D Mature Tree Bark
    build_furrowed_bark_quadrant(bm_wood, col_wood, 0.0, 1.0, -1.0, 0.0)

    bm_wood.normal_update()
    m_wood = bpy.data.meshes.new("BakeWoodMesh")
    bm_wood.to_mesh(m_wood)
    bm_wood.free()
    m_wood.materials.append(make_vertex_color_material("MatBakeWood", roughness=0.88, subsurface=0.0))
    o_wood = bpy.data.objects.new("BakeWoodObj", m_wood)
    scene.collection.objects.link(o_wood)

    bm_leaf.normal_update()
    m_leaf = bpy.data.meshes.new("BakeLeafMesh")
    bm_leaf.to_mesh(m_leaf)
    bm_leaf.free()
    m_leaf.materials.append(make_vertex_color_material("MatBakeLeaf", roughness=0.46, subsurface=0.22))
    o_leaf = bpy.data.objects.new("BakeLeafObj", m_leaf)
    scene.collection.objects.link(o_leaf)

    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 90
    scene.render.filepath = out_png
    print(f"[Bake 1/2] Rendering 1024x1024 RGBA raytraced botanical foliage & bark atlas -> {out_png}")
    bpy.ops.render.render(write_still=True)


def hash2d(ix, iy, seed=0):
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFFFF) / 4294967296.0


def build_materials_quadrants(bm, col_layer):
    # 1. Top-Left (-1..0, 0..1): Weathered Aggregate Asphalt + Tar Seams (periodic 128x128 3D micro-relief)
    nx, ny = 120, 120
    v_asph, c_asph = [], []
    for j in range(ny + 1):
        v = j / ny
        wy = 0.0 + 1.0 * v
        rv, rc = [], []
        for i in range(nx + 1):
            u = i / nx
            wx = -1.0 + 1.0 * u
            tu, tv = u * math.pi * 2.0, v * math.pi * 2.0
            agg = hash2d(i % nx, j % ny, 11) * 0.55 + hash2d((i * 2) % nx, (j * 2) % ny, 23) * 0.45
            macro = 0.5 + 0.3 * math.sin(tu * 2.0 + tv) + 0.2 * math.cos(tu * 3.0 - tv * 2.0)
            # Subtle longitudinal tar crack repair
            crack_x = 0.34 + 0.035 * math.sin(tv * 2.0) + 0.015 * math.cos(tv * 5.0)
            tar = math.exp(-(((u - crack_x) / 0.012) ** 2))
            base_g = 0.21 + 0.13 * agg + 0.04 * macro
            base_g = base_g * (1.0 - 0.45 * tar) + 0.08 * tar
            z = agg * 0.018 * (1.0 - 0.6 * tar)
            rv.append(bm.verts.new((wx, wy, z)))
            rc.append((base_g * 0.99, base_g * 1.00, base_g * 1.03, 1.0))
        v_asph.append(rv)
        c_asph.append(rc)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((v_asph[j][i], v_asph[j][i + 1], v_asph[j + 1][i + 1], v_asph[j + 1][i]))
            for k, (jj, ii) in enumerate(((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))):
                f.loops[k][col_layer] = c_asph[jj][ii]

    # 2. Top-Right (0..1, 0..1): Broom-Finished Historic Concrete Sidewalk & Curb
    v_conc, c_conc = [], []
    for j in range(ny + 1):
        v = j / ny
        wy = 0.0 + 1.0 * v
        rv, rc = [], []
        for i in range(nx + 1):
            u = i / nx
            wx = 0.0 + 1.0 * u
            tu, tv = u * math.pi * 2.0, v * math.pi * 2.0
            sand = hash2d(i % nx, j % ny, 47) * 0.5 + 0.25
            broom = 0.025 * math.sin(tu * 28.0)
            weath = 0.04 * math.sin(tu * 2.0 - tv * 2.0) + 0.03 * math.cos(tu * 3.0 + tv)
            lum = 0.68 + 0.11 * (sand - 0.5) + broom + weath
            z = sand * 0.008 + broom * 0.08
            rv.append(bm.verts.new((wx, wy, z)))
            rc.append((min(0.95, lum * 1.02), min(0.94, lum * 1.00), min(0.92, lum * 0.95), 1.0))
        v_conc.append(rv)
        c_conc.append(rc)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((v_conc[j][i], v_conc[j][i + 1], v_conc[j + 1][i + 1], v_conc[j + 1][i]))
            for k, (jj, ii) in enumerate(((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))):
                f.loops[k][col_layer] = c_conc[jj][ii]

    # 3. Bottom-Left (-1..0, -1..0): 3D Running-Bond Masonry Brick & Recessed Mortar (neutral tintable albedo)
    # Recessed mortar backing bed
    m0 = bm.verts.new((-1.0, -1.0, 0.0))
    m1 = bm.verts.new((0.0, -1.0, 0.0))
    m2 = bm.verts.new((0.0, 0.0, 0.0))
    m3 = bm.verts.new((-1.0, 0.0, 0.0))
    fm = bm.faces.new((m0, m1, m2, m3))
    mortar_col = (0.78, 0.76, 0.72, 1.0)
    for lp in fm.loops:
        lp[col_layer] = mortar_col

    courses = 12
    cols_per_row = 6
    ch = 1.0 / courses
    cw = 1.0 / cols_per_row
    j_gap_x = 0.011
    j_gap_y = 0.010
    for r in range(courses):
        y_b = -1.0 + r * ch + j_gap_y * 0.5
        y_t = -1.0 + (r + 1) * ch - j_gap_y * 0.5
        stag = 0.5 * cw if (r % 2 == 1) else 0.0
        for c in range(-1, cols_per_row + 1):
            x_l = max(-1.0, -1.0 + c * cw + stag + j_gap_x * 0.5)
            x_r = min(0.0, -1.0 + (c + 1) * cw + stag - j_gap_x * 0.5)
            if x_r - x_l < 0.012:
                continue
            kiln = (hash2d((c + 12) % cols_per_row, r % courses, 91) - 0.5) * 0.15
            # Neutral ~0.68..0.78 albedo so multiplying by wallCol gives rich textured masonry with bright mortar!
            b_lum = max(0.55, min(0.84, 0.71 + kiln))
            b_col = (b_lum * 1.02, b_lum * 0.99, b_lum * 0.97, 1.0)
            bev = min(0.006, (x_r - x_l) * 0.15)
            zb, zt = 0.0, 0.022
            vb = [
                bm.verts.new((x_l, y_b, zb)),
                bm.verts.new((x_r, y_b, zb)),
                bm.verts.new((x_r, y_t, zb)),
                bm.verts.new((x_l, y_t, zb)),
            ]
            vt = [
                bm.verts.new((x_l + bev, y_b + bev, zt)),
                bm.verts.new((x_r - bev, y_b + bev, zt)),
                bm.verts.new((x_r - bev, y_t - bev, zt)),
                bm.verts.new((x_l + bev, y_t - bev, zt)),
            ]
            ft = bm.faces.new(tuple(vt))
            for lp in ft.loops:
                lp[col_layer] = b_col
            for s in range(4):
                ns = (s + 1) % 4
                fs = bm.faces.new((vb[s], vb[ns], vt[ns], vt[s]))
                for lp in fs.loops:
                    lp[col_layer] = b_col

    # 4. Bottom-Right (0..1, -1..0): 3D Staggered Overlapping Cedar/Slate Roof Shingles (neutral tintable albedo)
    s_courses = 10
    s_cols = 8
    sch = 1.0 / s_courses
    scw = 1.0 / s_cols
    for r in range(s_courses):
        # Upper courses overlap lower courses with raised butt edge at bottom of each shingle!
        y_butt = -1.0 + r * sch
        y_head = min(0.0, y_butt + sch * 1.06)
        stag = 0.5 * scw if (r % 2 == 1) else 0.0
        for c in range(-1, s_cols + 1):
            x_l = max(0.0, c * scw + stag + 0.004)
            x_r = min(1.0, (c + 1) * scw + stag - 0.004)
            if x_r - x_l < 0.010:
                continue
            grain = (hash2d((c + 16) % s_cols, r % s_courses, 137) - 0.5) * 0.16
            s_lum = max(0.56, min(0.86, 0.72 + grain))
            s_col = (s_lum, s_lum, s_lum * 0.99, 1.0)
            z_butt = 0.026 + (r % 2) * 0.002
            z_head = 0.004
            v_bl = bm.verts.new((x_l, y_butt, z_butt))
            v_br = bm.verts.new((x_r, y_butt, z_butt))
            v_tr = bm.verts.new((x_r, y_head, z_head))
            v_tl = bm.verts.new((x_l, y_head, z_head))
            v_bbl = bm.verts.new((x_l, y_butt, 0.0))
            v_bbr = bm.verts.new((x_r, y_butt, 0.0))
            f_top = bm.faces.new((v_bl, v_br, v_tr, v_tl))
            for lp in f_top.loops:
                lp[col_layer] = s_col
            # Crisp 3D shingle butt step face
            f_butt = bm.faces.new((v_bbl, v_bbr, v_br, v_bl))
            butt_col = (s_lum * 0.65, s_lum * 0.65, s_lum * 0.65, 1.0)
            for lp in f_butt.loops:
                lp[col_layer] = butt_col


def bake_materials_atlas(out_jpg):
    scene = setup_ortho_bake_scene(1024, 1024, transparent=False, samples=18)
    bm = bmesh.new()
    col_layer = bm.loops.layers.color.new("Col")
    build_materials_quadrants(bm, col_layer)
    bm.normal_update()

    mesh = bpy.data.meshes.new("BakeMaterialsMesh")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(make_vertex_color_material("MatBakeSurface", roughness=0.78, subsurface=0.0))
    obj = bpy.data.objects.new("BakeMaterialsObj", mesh)
    scene.collection.objects.link(obj)

    os.makedirs(os.path.dirname(out_jpg), exist_ok=True)
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    scene.render.filepath = out_jpg
    print(f"[Bake 2/2] Rendering 1024x1024 RGB raytraced street & masonry material atlas -> {out_jpg}")
    bpy.ops.render.render(write_still=True)


def write_js_bundle(foliage_png, materials_jpg, out_js):
    with open(foliage_png, "rb") as f:
        fol_b64 = base64.b64encode(f.read()).decode("ascii")
    with open(materials_jpg, "rb") as f:
        mat_b64 = base64.b64encode(f.read()).decode("ascii")

    js = (
        "(function (global) {\n"
        "  'use strict';\n"
        "  // Photorealistic 3D raytraced textures baked directly in official Blender 5.3.1 (Cycles)\n"
        "  global.SLCBlenderAssets = {\n"
        '    generator: "Blender 5.3.1 Cycles Raytracer",\n'
        '    foliageAtlas: "data:image/png;base64,' + fol_b64 + '",\n'
        '    materialsAtlas: "data:image/jpeg;base64,' + mat_b64 + '"\n'
        "  };\n"
        "})(window);\n"
    )
    os.makedirs(os.path.dirname(out_js), exist_ok=True)
    with open(out_js, "w", encoding="utf-8", newline="\n") as f:
        f.write(js)
    print(
        f"[Bundle] Wrote {out_js} "
        f"(foliage PNG={os.path.getsize(foliage_png)//1024} KB, "
        f"materials JPG={os.path.getsize(materials_jpg)//1024} KB, "
        f"JS={os.path.getsize(out_js)//1024} KB)"
    )


def main():
    foliage_png = os.path.join(TEX_DIR, "blender_foliage_atlas.png")
    materials_jpg = os.path.join(TEX_DIR, "blender_materials_atlas.jpg")
    bake_foliage_atlas(foliage_png)
    bake_materials_atlas(materials_jpg)
    write_js_bundle(foliage_png, materials_jpg, OUT_JS)
    print("SUCCESS: Blender 5.3.1 botanical foliage & architectural material atlases baked!")


if __name__ == "__main__":
    main()
