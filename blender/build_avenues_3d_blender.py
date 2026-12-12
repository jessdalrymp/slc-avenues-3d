#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
===============================================================================
Salt Lake City & The Avenues (1847-2026) — Native Blender 3.6 / 4.x 3D Builder
===============================================================================
Zero-external-dependency procedural Blender Python (`bpy`, `bmesh`, `mathutils`)
pipeline that reads `avenues_scene_data.json` and constructs the complete 3D
historical Salt Lake City & Avenues amphitheater:

  1. Subdivided Wasatch & City Creek Canyon topographic mesh with a full
     procedural Principled BSDF shader node network (irrigated lawn turf,
     dry sagebrush bench, Red Butte sandstone strata on steep canyon/foothill
     cliffs, Wasatch Twin Peaks snow ridges, and Plat A/D road/sidewalk masks).
  2. Detailed `bmesh` 3D architectural models for all 720 documented historic
     houses from LeSieur's *The Avenues of Salt Lake City* (`id = 0..719`) at
     their exact coordinates and N/S/E/W street orientations — including
     pitched gables, 2-pitch Dutch Colonial gambrels (`roof == 3`), curbed
     Second Empire Mansards (`roof == 4`), hipped Prairie/Four-Square roofs
     (`roof == 2`), flat Art Moderne/Pueblo parapets (`roof == 5`), steep Tudor
     gables (`roof == 6`), 3D front porches with columns & steps, dormers,
     corbelled chimneys with pots, and corner Queen Anne / onion-domed /
     octagonal turrets (`turret == 1..4`).
  3. Direct UV-projected street-facing front facade materials linked 1-to-1 to
     `../photos/house_000.jpg` .. `../photos/house_719.jpg`.
  4. Iconic 3D Salt Lake monuments (Salt Lake Temple with 6 Gothic spires &
     Moroni finial, domed Tabernacle, Gothic Assembly Hall, Conference Center,
     copper-domed Utah State Capitol, twin-spired Cathedral of the Madeleine,
     First Presbyterian, Anderson's 1884 Stone Observation Tower, McCune &
     Kearns Mansions, LDS Hospital, Hotel Utah, Walker Center, Church Office
     Building, Wells Fargo Center, City Creek Skybridge, and 450-ft Astra Tower)
     plus 1872 mule-drawn & 1889-1920s electric Avenues streetcars.
  5. Clean Blender Collections organized by era, keyframed 1847-2026 historical
     growth across frames `1..180` (`frame = year - 1846`), Nishita Physical
     Sky + Sun + 8 historical camera presets, `.blend` save, and binary glTF 2.0
     (`slc_avenues_3d.glb`) export ready for the interactive WebGL viewer.

Coordinate Convention:
  - Blender (Z-up right-handed ENU):
      X = +East  (-20 .. +124, 1 unit = 100 ft = 30.48 m)
      Y = +North (-22 .. +104; `--y-south` optionally flips Y = -North)
      Z = +Up    ((elevFt - BASE_ELEV_FT) * VERT_SCALE)
  - glTF 2.0 Export (`export_yup=True` standard):
      Automatically maps Blender (X=east, Y=north, Z=baseY) to glTF/WebGL
      (X=east, Y=baseY, Z=-north), matching `src/renderer.js` 1-to-1!

Usage:
  blender --background --python blender/build_avenues_3d_blender.py
  blender --background --python blender/build_avenues_3d_blender.py -- --StaticYear 2026 --no-blend --glb-out custom.glb
===============================================================================
"""

import json
import math
import os
import re
import sys

import bpy
import bmesh
from mathutils import Vector


# =============================================================================
# 1. CLI ARGUMENT PARSER (Arguments passed after `--`)
# =============================================================================

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def parse_cli_args(argv):
    opts = {
        "json_path": os.path.join(SCRIPT_DIR, "avenues_scene_data.json"),
        "blend_out": os.path.join(SCRIPT_DIR, "slc_avenues_1847_2026.blend"),
        "glb_out": os.path.join(SCRIPT_DIR, "slc_avenues_3d.glb"),
        "save_blend": True,
        "export_glb": True,
        "static_year": None,
        "subdiv": 2,
        "pack_photos": False,
        "build_trees": True,
        "glb_animations": False,
        "y_south": False,
    }
    if "--" not in argv:
        return opts

    user_args = argv[argv.index("--") + 1 :]
    i = 0
    while i < len(user_args):
        arg = user_args[i]
        if arg == "--no-blend":
            opts["save_blend"] = False
        elif arg == "--no-glb":
            opts["export_glb"] = False
        elif arg in ("--blend-out", "--blend") and i + 1 < len(user_args):
            i += 1
            opts["blend_out"] = os.path.abspath(user_args[i])
        elif arg in ("--glb-out", "--glb") and i + 1 < len(user_args):
            i += 1
            opts["glb_out"] = os.path.abspath(user_args[i])
        elif arg == "--json" and i + 1 < len(user_args):
            i += 1
            opts["json_path"] = os.path.abspath(user_args[i])
        elif arg in ("--StaticYear", "--static-year") and i + 1 < len(user_args):
            i += 1
            opts["static_year"] = int(user_args[i])
        elif arg == "--subdiv" and i + 1 < len(user_args):
            i += 1
            opts["subdiv"] = max(1, min(4, int(user_args[i])))
        elif arg == "--pack-photos":
            opts["pack_photos"] = True
        elif arg == "--no-trees":
            opts["build_trees"] = False
        elif arg == "--glb-animations":
            opts["glb_animations"] = True
        elif arg == "--y-south":
            opts["y_south"] = True
        i += 1
    return opts


# =============================================================================
# 2. EXACT WASATCH & CITY CREEK TOPOGRAPHIC FORMULAS (Matches src/geography.js)
# =============================================================================


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(edge0, edge1, x):
    if abs(edge1 - edge0) < 1e-9:
        return 0.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def canyon_center_east(north):
    if north <= 2.0:
        return 12.2 + (north - 2.0) * 0.22
    n = north - 2.0
    return (
        12.2
        + 0.16 * n
        + 0.0039 * n * n
        - 0.000013 * n * n * n
        + 1.6 * math.sin(n * 0.095)
    )


def canyon_half_width(north):
    if north < 1.0:
        return 2.4
    return clamp(3.2 + north * 0.085, 3.2, 11.5)


def get_elevation_feet(east, north):
    elev = (
        4324.0
        + clamp(east + 16.0, 0.0, 145.0) * 1.42
        + clamp(north, -22.0, 0.0) * 0.85
    )

    if north > -2.0:
        lower_bluff = 48.0 * smoothstep(0.0, 7.5, north)
        steady_slope = max(0.0, north) * 8.15
        east_bench_boost = (
            smoothstep(14.0, 115.0, east) * smoothstep(-2.0, 28.0, north) * 115.0
        )
        elev += lower_bluff + steady_slope + east_bench_boost

        shelf_flatten = (
            -46.0
            * math.exp(-(((north - 77.0) / 6.5) ** 2))
            * smoothstep(25.0, 65.0, east)
        )
        elev += shelf_flatten

        if north > 70.0:
            fh = north - 70.0
            surge = (
                (fh ** 1.58)
                * 3.85
                * (0.65 + 0.55 * smoothstep(15.0, 95.0, east))
            )
            ridges = (
                58.0
                * math.sin(east * 0.135 + north * 0.04)
                * smoothstep(72.0, 92.0, north)
                + 34.0
                * math.cos(east * 0.24 - north * 0.09)
                * smoothstep(74.0, 96.0, north)
            )
            elev += surge + ridges

    d_peak_w = math.hypot((east - 83.0) * 0.92, (north - 98.5) * 1.08)
    d_peak_e = math.hypot((east - 98.0) * 0.90, (north - 99.5) * 1.08)
    elev += 440.0 * math.exp(-(d_peak_w * d_peak_w) / 185.0)
    elev += 485.0 * math.exp(-(d_peak_e * d_peak_e) / 205.0)

    cap_mask = (
        (1.0 - smoothstep(9.5, 15.0, east))
        * smoothstep(-2.0, 16.0, east)
        * smoothstep(8.5, 17.5, north)
        * (1.0 - smoothstep(35.0, 48.0, north))
    )
    cap_target = 4536.0 + (north - 24.0) * 1.6
    elev = lerp(elev, max(elev, cap_target), cap_mask * 0.85)

    d_ensign = math.hypot((east - 3.5) * 0.88, (north - 74.0) * 0.85)
    ensign_ridge = (
        235.0
        * math.exp(-(((east - 4.8) / 11.5) ** 2))
        * smoothstep(28.0, 58.0, north)
        * (1.0 - smoothstep(78.0, 98.0, north))
    )
    elev += ensign_ridge + 490.0 * math.exp(-(d_ensign * d_ensign) / 145.0)

    if north > 0.5:
        c_east = canyon_center_east(north)
        half_w = canyon_half_width(north)
        dist = abs(east - c_east)
        if dist < half_w * 2.4:
            creek_bed_ft = 4338.0 + max(0.0, north - 1.0) * 7.65
            profile = math.exp(-((dist / (half_w * 0.82)) ** 2.15))
            canyon_inf = smoothstep(0.5, 6.5, north) * profile
            if elev > creek_bed_ft:
                elev = lerp(elev, creek_bed_ft, canyon_inf * 0.93)

    dry_gulch_dist = abs(east - (107.0 + (north - 35.0) * 0.16))
    if north > 34.0 and dry_gulch_dist < 9.0:
        elev -= (
            52.0
            * math.exp(-((dry_gulch_dist / 4.2) ** 2))
            * smoothstep(34.0, 54.0, north)
        )

    return elev


def is_inside_cemetery(east, north):
    if 71.8 <= east <= 100.3 and 16.7 <= north <= 45.2:
        if east <= 79.7 and 28.9 <= north <= 37.2:
            return False
        return True
    return False


def is_inside_park(east, north):
    if 67.6 <= east <= 79.7 and 28.9 <= north <= 37.1:
        return "lindsey"
    if 9.0 <= north <= 34.0 and abs(east - canyon_center_east(north)) < 2.9:
        return "memoryGrove"
    if 51.2 <= east <= 59.1 and 45.5 <= north <= 49.4:
        return "eleventhAve"
    if 100.4 <= east <= 104.6 and 0.2 <= north <= 4.0:
        return "reservoir"
    if 105.0 <= east <= 114.5 and 39.5 <= north <= 48.5:
        return "popperton"
    if 4.5 <= east <= 11.3 and 21.5 <= north <= 30.5:
        return "capitol"
    return None


def is_inside_canyon(east, north):
    if north < 3.0:
        return False
    return abs(east - canyon_center_east(north)) < canyon_half_width(north) * 0.92


# =============================================================================
# 3. BLENDER 3.6 / 4.x COMPATIBILITY & MATERIAL FACTORY
# =============================================================================


def set_bsdf_input(bsdf, candidate_names, value):
    if isinstance(candidate_names, str):
        candidate_names = (candidate_names,)
    for name in candidate_names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return True
    return False


class MaterialLibrary:
    """Caches shared PBR architectural materials and per-house photo materials."""

    def __init__(self, script_dir, pack_photos=False):
        self.script_dir = script_dir
        self.pack_photos = pack_photos
        self.solid_cache = {}
        self.photo_cache = {}

    def get_pbr_material(
        self,
        name,
        color,
        roughness=0.75,
        metallic=0.0,
        bump_kind=None,
        emission=None,
        emission_strength=0.0,
    ):
        key = (
            name,
            round(color[0], 3),
            round(color[1], 3),
            round(color[2], 3),
            round(roughness, 2),
            round(metallic, 2),
            bump_kind,
        )
        if key in self.solid_cache:
            return self.solid_cache[key]

        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        rgba = (float(color[0]), float(color[1]), float(color[2]), 1.0)
        mat.diffuse_color = rgba
        mat.roughness = float(roughness)
        mat.metallic = float(metallic)

        nt = mat.node_tree
        nt.nodes.clear()

        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        out_node.location = (420, 0)

        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (120, 0)
        set_bsdf_input(bsdf, "Base Color", rgba)
        set_bsdf_input(bsdf, "Roughness", float(roughness))
        set_bsdf_input(bsdf, "Metallic", float(metallic))
        set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.45)

        if emission is not None and emission_strength > 0.0:
            em_rgba = (float(emission[0]), float(emission[1]), float(emission[2]), 1.0)
            set_bsdf_input(bsdf, ("Emission Color", "Emission"), em_rgba)
            set_bsdf_input(bsdf, "Emission Strength", float(emission_strength))

        nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

        # Add tactile procedural micro-bump in Blender EEVEE/Cycles
        if bump_kind in ("brick", "clapboard", "shingle", "stone", "water"):
            tex_coord = nt.nodes.new("ShaderNodeTexCoord")
            tex_coord.location = (-560, -160)
            bump = nt.nodes.new("ShaderNodeBump")
            bump.location = (-120, -180)
            bump.inputs["Distance"].default_value = 0.02

            if bump_kind == "brick" and hasattr(bpy.types, "ShaderNodeTexBrick"):
                brick = nt.nodes.new("ShaderNodeTexBrick")
                brick.location = (-340, -160)
                brick.inputs["Scale"].default_value = 18.0
                brick.inputs["Mortar Size"].default_value = 0.025
                brick.inputs["Color1"].default_value = rgba
                brick.inputs["Color2"].default_value = (
                    clamp(rgba[0] * 0.88, 0.0, 1.0),
                    clamp(rgba[1] * 0.88, 0.0, 1.0),
                    clamp(rgba[2] * 0.88, 0.0, 1.0),
                    1.0,
                )
                brick.inputs["Mortar"].default_value = (0.76, 0.73, 0.68, 1.0)
                bump.inputs["Strength"].default_value = 0.22
                nt.links.new(tex_coord.outputs["Object"], brick.inputs["Vector"])
                nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
                nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
            elif bump_kind in ("clapboard", "shingle"):
                wave = nt.nodes.new("ShaderNodeTexWave")
                wave.location = (-340, -160)
                wave.wave_type = "BANDS"
                if hasattr(wave, "bands_direction"):
                    wave.bands_direction = "Z"
                wave.inputs["Scale"].default_value = 22.0 if bump_kind == "clapboard" else 28.0
                bump.inputs["Strength"].default_value = 0.18
                nt.links.new(tex_coord.outputs["Object"], wave.inputs["Vector"])
                nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
                nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
            else:
                noise = nt.nodes.new("ShaderNodeTexNoise")
                noise.location = (-340, -160)
                noise.inputs["Scale"].default_value = 26.0 if bump_kind == "water" else 16.0
                noise.inputs["Detail"].default_value = 5.0
                bump.inputs["Strength"].default_value = 0.14 if bump_kind == "water" else 0.24
                nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
                nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
                nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        self.solid_cache[key] = mat
        return mat

    def get_house_photo_material(self, house_id, photo_rel_path, fallback_color):
        if house_id in self.photo_cache:
            return self.photo_cache[house_id]

        mat_name = f"Mat_Photo_House_{house_id:03d}"
        mat = bpy.data.materials.new(name=mat_name)
        mat.use_nodes = True
        fb_rgba = (
            float(fallback_color[0]),
            float(fallback_color[1]),
            float(fallback_color[2]),
            1.0,
        )
        mat.diffuse_color = fb_rgba
        mat.roughness = 0.72

        nt = mat.node_tree
        nt.nodes.clear()

        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        out_node.location = (380, 0)

        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (100, 0)
        set_bsdf_input(bsdf, "Base Color", fb_rgba)
        set_bsdf_input(bsdf, "Roughness", 0.72)
        set_bsdf_input(bsdf, "Metallic", 0.0)
        set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.35)
        nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

        abs_photo = os.path.normpath(os.path.join(self.script_dir, photo_rel_path))
        if os.path.isfile(abs_photo):
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.location = (-260, 40)
            tex_node.extension = "EXTEND"
            try:
                img = bpy.data.images.load(abs_photo, check_existing=True)
                tex_node.image = img
                if self.pack_photos and not img.packed_file:
                    img.pack()
                uv_node = nt.nodes.new("ShaderNodeUVMap")
                uv_node.location = (-480, 40)
                uv_node.uv_map = "UVMap"
                nt.links.new(uv_node.outputs["UV"], tex_node.inputs["Vector"])
                nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
            except Exception as exc:
                print(f"[WARN] Failed loading photo {abs_photo}: {exc}")

        self.photo_cache[house_id] = mat
        return mat


def create_wasatch_terrain_material():
    """
    Creates the procedural Principled BSDF shader node network for the Wasatch
    & City Creek topographic mesh:
      - Reads baked `Col` vertex color attribute (irrigated lawn turf, dry bench,
        canyon riparian green, cemetery/parks, and Plat A/D road & sidewalk masks)
      - Blends procedural fBm turf/sagebrush micro-noise
      - Computes slope `1.0 - Normal.Z` via Geometry -> Separate XYZ to expose
        stratified Red Butte sandstone & Wasatch quartz outcrops on steep cliffs
      - Computes high-elevation Wasatch Twin Peaks snow ridges from Position.Z
      - Perturbs surface normal via ShaderNodeBump for crisp directional relief
    """
    mat = bpy.data.materials.new(name="Mat_Wasatch_Terrain_PBR")
    mat.use_nodes = True
    mat.diffuse_color = (0.38, 0.50, 0.31, 1.0)
    mat.roughness = 0.88

    nt = mat.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    out_node.location = (920, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (640, 0)
    set_bsdf_input(bsdf, "Base Color", (1.0, 1.0, 1.0, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.88)
    set_bsdf_input(bsdf, "Metallic", 0.0)
    set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.25)
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    # 1. Baked Vertex Color (`Col`) carrying lawn/bench/park/road/sidewalk masks
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.location = (-720, 260)
    vcol.layer_name = "Col"

    # 2. Geometry Position & World Normal
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    geom.location = (-960, -120)

    sep_pos = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep_pos.location = (-720, -40)
    nt.links.new(geom.outputs["Position"], sep_pos.inputs["Vector"])

    sep_nrm = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep_nrm.location = (-720, -220)
    nt.links.new(geom.outputs["Normal"], sep_nrm.inputs["Vector"])

    # 3. Micro turf & foothill sagebrush fBm Noise
    noise_turf = nt.nodes.new("ShaderNodeTexNoise")
    noise_turf.location = (-720, 100)
    noise_turf.inputs["Scale"].default_value = 34.0
    noise_turf.inputs["Detail"].default_value = 6.0
    noise_turf.inputs["Roughness"].default_value = 0.62
    nt.links.new(geom.outputs["Position"], noise_turf.inputs["Vector"])

    turf_ramp = nt.nodes.new("ShaderNodeValToRGB")
    turf_ramp.location = (-460, 120)
    turf_ramp.color_ramp.elements[0].position = 0.25
    turf_ramp.color_ramp.elements[0].color = (0.86, 0.86, 0.84, 1.0)
    turf_ramp.color_ramp.elements[1].position = 0.78
    turf_ramp.color_ramp.elements[1].color = (1.12, 1.12, 1.08, 1.0)
    nt.links.new(noise_turf.outputs["Fac"], turf_ramp.inputs["Fac"])

    mix_grain = nt.nodes.new("ShaderNodeMixRGB")
    mix_grain.location = (-180, 220)
    mix_grain.blend_type = "MULTIPLY"
    mix_grain.inputs["Fac"].default_value = 0.65
    nt.links.new(vcol.outputs["Color"], mix_grain.inputs["Color1"])
    nt.links.new(turf_ramp.outputs["Color"], mix_grain.inputs["Color2"])

    # 4. Red Butte Sandstone Strata on steep canyon & Wasatch slopes
    wave_strata = nt.nodes.new("ShaderNodeTexWave")
    wave_strata.location = (-720, -400)
    wave_strata.wave_type = "BANDS"
    if hasattr(wave_strata, "bands_direction"):
        wave_strata.bands_direction = "Z"
    wave_strata.inputs["Scale"].default_value = 3.2
    wave_strata.inputs["Distortion"].default_value = 3.6
    wave_strata.inputs["Detail"].default_value = 4.0
    nt.links.new(geom.outputs["Position"], wave_strata.inputs["Vector"])

    strata_ramp = nt.nodes.new("ShaderNodeValToRGB")
    strata_ramp.location = (-460, -400)
    strata_ramp.color_ramp.elements[0].position = 0.25
    strata_ramp.color_ramp.elements[0].color = (0.59, 0.44, 0.36, 1.0)  # Red Butte sandstone
    strata_ramp.color_ramp.elements[1].position = 0.78
    strata_ramp.color_ramp.elements[1].color = (0.57, 0.54, 0.50, 1.0)  # Wasatch quartz
    nt.links.new(wave_strata.outputs["Fac"], strata_ramp.inputs["Fac"])

    # Slope mask: Normal.Z < 0.86 => steep cliff rock
    slope_ramp = nt.nodes.new("ShaderNodeValToRGB")
    slope_ramp.location = (-460, -200)
    slope_ramp.color_ramp.elements[0].position = 0.64
    slope_ramp.color_ramp.elements[0].color = (0.85, 0.85, 0.85, 1.0)  # Steep => rock
    slope_ramp.color_ramp.elements[1].position = 0.90
    slope_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)  # Flat => lawn/bench
    nt.links.new(sep_nrm.outputs["Z"], slope_ramp.inputs["Fac"])

    mix_cliff = nt.nodes.new("ShaderNodeMixRGB")
    mix_cliff.location = (80, 140)
    mix_cliff.blend_type = "MIX"
    nt.links.new(slope_ramp.outputs["Color"], mix_cliff.inputs["Fac"])
    nt.links.new(mix_grain.outputs["Color"], mix_cliff.inputs["Color1"])
    nt.links.new(strata_ramp.outputs["Color"], mix_cliff.inputs["Color2"])

    # 5. Wasatch Twin Peaks Snow Ridges (Z > ~22.0 world units => > 5,880 ft)
    math_snow = nt.nodes.new("ShaderNodeMapRange")
    math_snow.location = (-460, -20)
    math_snow.inputs["From Min"].default_value = 21.8
    math_snow.inputs["From Max"].default_value = 26.8
    math_snow.inputs["To Min"].default_value = 0.0
    math_snow.inputs["To Max"].default_value = 0.62
    math_snow.clamp = True
    nt.links.new(sep_pos.outputs["Z"], math_snow.inputs["Value"])

    mix_snow = nt.nodes.new("ShaderNodeMixRGB")
    mix_snow.location = (340, 140)
    mix_snow.blend_type = "MIX"
    mix_snow.inputs["Color2"].default_value = (0.91, 0.94, 0.97, 1.0)
    nt.links.new(math_snow.outputs["Result"], mix_snow.inputs["Fac"])
    nt.links.new(mix_cliff.outputs["Color"], mix_snow.inputs["Color1"])
    nt.links.new(mix_snow.outputs["Color"], bsdf.inputs["Base Color"])

    # 6. Micro-relief bump map
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (360, -160)
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(noise_turf.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


# =============================================================================
# 4. BMESH ARCHITECTURAL GEOMETRY PRIMITIVES (Outward Normals + Upright UVs)
# =============================================================================


def map_north(north_val, y_south=False):
    return -float(north_val) if y_south else float(north_val)


def bm_add_face_safe(bm, verts, mat_idx, uv_layer=None, uv_dict=None, outward_ref=None, smooth=False):
    """Creates a bmesh face with guaranteed outward normal and vertex-locked UVs."""
    try:
        face = bm.faces.new(verts)
    except ValueError:
        return None
    face.material_index = mat_idx
    face.smooth = smooth
    face.normal_update()
    if outward_ref is not None:
        center = face.calc_center_median()
        if face.normal.dot(center - outward_ref) < 0.0:
            face.normal_flip()
    if uv_layer is not None and uv_dict is not None:
        for loop in face.loops:
            uv = uv_dict.get(loop.vert)
            if uv is not None:
                loop[uv_layer].uv = uv
    return face


def bm_add_architectural_volume(
    bm,
    uv_layer,
    cx,
    cy,
    z0,
    w,
    d,
    h,
    roof_h=0.0,
    overhang=0.0,
    shape="box",
    wall_mat=0,
    roof_mat=1,
    front_dir=None,
    front_photo_mat=None,
    skirt_drop=0.08,
):
    """
    Appends a complete 3D architectural building volume in local coordinates:
      - Rectangular, octagonal, cylindrical, domed, or onion-domed body
      - Supports 'box' (with 3D parapet coping if roof_h == 0), 'hip',
        'gableNS', 'gableEW', 'gambrelNS', 'gambrelEW', 'mansard',
        'pyramid', 'octagon', 'cylinder', 'dome', 'onion_dome'
      - Assigns `front_photo_mat` with upright `[0..1, 0..1]` street-facing UVs
        on the front elevation wall matching `front_dir = (fx, fy)`!
    """
    hw = w * 0.5
    hd = d * 0.5
    z_bot = z0 - skirt_drop
    z1 = z0 + h
    z2 = z1 + roof_h
    vol_center = Vector((cx, cy, (z_bot + z1) * 0.5))

    # Cylindrical, Octagonal, Domed & Onion-Domed Volumes
    if shape in ("cylinder", "octagon", "dome", "onion_dome"):
        segs = 8 if shape == "octagon" else 14
        if shape in ("cylinder", "octagon"):
            bot_ring = []
            top_ring = []
            for i in range(segs):
                ang = (i / segs) * math.pi * 2.0
                ca, sa = math.cos(ang), math.sin(ang)
                bot_ring.append(bm.verts.new((cx + ca * hw, cy + sa * hd, z_bot)))
                top_ring.append(bm.verts.new((cx + ca * hw, cy + sa * hd, z1)))
            is_smooth = shape == "cylinder"
            for i in range(segs):
                ni = (i + 1) % segs
                v_bl = bot_ring[i]
                v_br = bot_ring[ni]
                v_tr = top_ring[ni]
                v_tl = top_ring[i]
                u0, u1 = i / segs, (i + 1) / segs
                bm_add_face_safe(
                    bm,
                    (v_bl, v_br, v_tr, v_tl),
                    wall_mat,
                    uv_layer,
                    {v_bl: (u0, 0.0), v_br: (u1, 0.0), v_tr: (u1, 1.0), v_tl: (u0, 1.0)},
                    vol_center,
                    smooth=is_smooth,
                )

            if roof_h > 0.008:
                rhw, rhd = hw + overhang, hd + overhang
                eave_ring = []
                for i in range(segs):
                    ang = (i / segs) * math.pi * 2.0
                    eave_ring.append(
                        bm.verts.new((cx + math.cos(ang) * rhw, cy + math.sin(ang) * rhd, z1))
                    )
                apex = bm.verts.new((cx, cy, z2))
                roof_ref = Vector((cx, cy, z1 - 0.05))
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm_add_face_safe(
                        bm,
                        (eave_ring[i], eave_ring[ni], apex),
                        roof_mat,
                        uv_layer,
                        {eave_ring[i]: (0.0, 0.0), eave_ring[ni]: (1.0, 0.0), apex: (0.5, 1.0)},
                        roof_ref,
                        smooth=is_smooth,
                    )
            else:
                cap_center = bm.verts.new((cx, cy, z1))
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm_add_face_safe(
                        bm,
                        (top_ring[i], top_ring[ni], cap_center),
                        roof_mat,
                        outward_ref=vol_center,
                    )
            return

        # Smooth Classical Dome or Queen Anne Ogee Onion/Bell Dome
        if shape == "onion_dome":
            profile = [
                (0.00, 1.00),
                (0.24, 1.09),
                (0.54, 0.82),
                (0.80, 0.34),
                (1.00, 0.00),
            ]
        else:
            profile = [
                (0.00, 1.00),
                (0.35, 0.91),
                (0.68, 0.66),
                (0.90, 0.34),
                (1.00, 0.00),
            ]

        total_h = max(0.08, h + roof_h)
        rings = []
        dome_ref = Vector((cx, cy, z0 - 0.15))
        for t_h, rad in profile:
            vz = z0 + total_h * t_h
            if rad <= 1e-4:
                rings.append([bm.verts.new((cx, cy, vz))])
            else:
                ring = []
                for i in range(segs):
                    ang = (i / segs) * math.pi * 2.0
                    ring.append(
                        bm.verts.new((cx + math.cos(ang) * hw * rad, cy + math.sin(ang) * hd * rad, vz))
                    )
                rings.append(ring)

        for r_idx in range(len(rings) - 1):
            r_cur = rings[r_idx]
            r_nxt = rings[r_idx + 1]
            if len(r_nxt) == 1:
                apex = r_nxt[0]
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm_add_face_safe(
                        bm, (r_cur[i], r_cur[ni], apex), roof_mat, outward_ref=dome_ref, smooth=True
                    )
            else:
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm_add_face_safe(
                        bm,
                        (r_cur[i], r_cur[ni], r_nxt[ni], r_nxt[i]),
                        roof_mat,
                        outward_ref=dome_ref,
                        smooth=True,
                    )
        return

    # -------------------------------------------------------------------------
    # Rectangular 4-Wall Body (with street-facing upright UV photo assignment)
    # -------------------------------------------------------------------------
    x0, x1 = cx - hw, cx + hw
    y0, y1 = cy - hd, cy + hd

    # Bottom vertices (including hillside foundation skirt) & plinth base vertices
    v_sw_b = bm.verts.new((x0, y0, z_bot))
    v_se_b = bm.verts.new((x1, y0, z_bot))
    v_ne_b = bm.verts.new((x1, y1, z_bot))
    v_nw_b = bm.verts.new((x0, y1, z_bot))

    # Exact plinth-top vertices (`z0`) so front facade photo UVs span `[z0..z1]` cleanly!
    if skirt_drop > 0.002:
        v_sw_0 = bm.verts.new((x0, y0, z0))
        v_se_0 = bm.verts.new((x1, y0, z0))
        v_ne_0 = bm.verts.new((x1, y1, z0))
        v_nw_0 = bm.verts.new((x0, y1, z0))
        # Skirt band around foundation
        for a, b, c, d_v in (
            (v_sw_b, v_se_b, v_se_0, v_sw_0),
            (v_nw_b, v_sw_b, v_sw_0, v_nw_0),
            (v_ne_b, v_nw_b, v_nw_0, v_ne_0),
            (v_se_b, v_ne_b, v_ne_0, v_se_0),
        ):
            bm_add_face_safe(bm, (a, b, c, d_v), wall_mat, outward_ref=vol_center)
    else:
        v_sw_0, v_se_0, v_ne_0, v_nw_0 = v_sw_b, v_se_b, v_ne_b, v_nw_b

    v_sw_1 = bm.verts.new((x0, y0, z1))
    v_se_1 = bm.verts.new((x1, y0, z1))
    v_ne_1 = bm.verts.new((x1, y1, z1))
    v_nw_1 = bm.verts.new((x0, y1, z1))

    # Determine which cardinal wall matches `front_dir = (fx, fy)`
    fx = front_dir[0] if front_dir else 0.0
    fy = front_dir[1] if front_dir else 0.0

    mat_south = front_photo_mat if (front_photo_mat is not None and fy < -0.5) else wall_mat
    mat_north = front_photo_mat if (front_photo_mat is not None and fy > 0.5) else wall_mat
    mat_east = front_photo_mat if (front_photo_mat is not None and fx > 0.5) else wall_mat
    mat_west = front_photo_mat if (front_photo_mat is not None and fx < -0.5) else wall_mat

    # Each wall ordered (Bottom-Left, Bottom-Right, Top-Right, Top-Left) as seen from outside!
    # 1. South wall (-Y normal): viewed looking +Y => Left is x0 (West), Right is x1 (East)
    bm_add_face_safe(
        bm,
        (v_sw_0, v_se_0, v_se_1, v_sw_1),
        mat_south,
        uv_layer,
        {v_sw_0: (0.0, 0.0), v_se_0: (1.0, 0.0), v_se_1: (1.0, 1.0), v_sw_1: (0.0, 1.0)},
        vol_center,
    )
    # 2. North wall (+Y normal): viewed looking -Y => Left is x1 (East), Right is x0 (West)
    bm_add_face_safe(
        bm,
        (v_ne_0, v_nw_0, v_nw_1, v_ne_1),
        mat_north,
        uv_layer,
        {v_ne_0: (0.0, 0.0), v_nw_0: (1.0, 0.0), v_nw_1: (1.0, 1.0), v_ne_1: (0.0, 1.0)},
        vol_center,
    )
    # 3. East wall (+X normal): viewed looking -X => Left is y0 (South), Right is y1 (North)
    bm_add_face_safe(
        bm,
        (v_se_0, v_ne_0, v_ne_1, v_se_1),
        mat_east,
        uv_layer,
        {v_se_0: (0.0, 0.0), v_ne_0: (1.0, 0.0), v_ne_1: (1.0, 1.0), v_se_1: (0.0, 1.0)},
        vol_center,
    )
    # 4. West wall (-X normal): viewed looking +X => Left is y1 (North), Right is y0 (South)
    bm_add_face_safe(
        bm,
        (v_nw_0, v_sw_0, v_sw_1, v_nw_1),
        mat_west,
        uv_layer,
        {v_nw_0: (0.0, 0.0), v_sw_0: (1.0, 0.0), v_sw_1: (1.0, 1.0), v_nw_1: (0.0, 1.0)},
        vol_center,
    )

    # -------------------------------------------------------------------------
    # 7 Authentic Roof Geometries
    # -------------------------------------------------------------------------
    ex0, ex1 = x0 - overhang, x1 + overhang
    ey0, ey1 = y0 - overhang, y1 + overhang
    roof_ref = Vector((cx, cy, z1 - 0.08))

    # Flat / Art Moderne / Pueblo Parapet Roof (`shape == 'box'` or `roof_h <= 0.005`)
    if shape == "box" or roof_h <= 0.005:
        e_sw = bm.verts.new((ex0, ey0, z1))
        e_se = bm.verts.new((ex1, ey0, z1))
        e_ne = bm.verts.new((ex1, ey1, z1))
        e_nw = bm.verts.new((ex0, ey1, z1))
        bm_add_face_safe(bm, (e_sw, e_se, e_ne, e_nw), roof_mat, outward_ref=vol_center)
        return

    e_sw = bm.verts.new((ex0, ey0, z1))
    e_se = bm.verts.new((ex1, ey0, z1))
    e_ne = bm.verts.new((ex1, ey1, z1))
    e_nw = bm.verts.new((ex0, ey1, z1))

    # Under-eave soffit cap when overhang > 0
    if overhang > 0.005:
        bm_add_face_safe(bm, (e_sw, e_nw, e_ne, e_se), wall_mat, outward_ref=Vector((cx, cy, z1 + 0.2)))

    if shape == "pyramid":
        apex = bm.verts.new((cx, cy, z2))
        bm_add_face_safe(bm, (e_sw, e_se, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_se, e_ne, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_ne, e_nw, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_nw, e_sw, apex), roof_mat, outward_ref=roof_ref)

    elif shape == "gableNS":
        # Ridge runs along Y (North-South); gable ends on South (y0) and North (y1)
        r_s = bm.verts.new((cx, ey0, z2))
        r_n = bm.verts.new((cx, ey1, z2))
        gw_s = bm.verts.new((cx, y0, z2))
        gw_n = bm.verts.new((cx, y1, z2))
        bm_add_face_safe(bm, (v_sw_1, v_se_1, gw_s), wall_mat, outward_ref=vol_center)
        bm_add_face_safe(bm, (v_ne_1, v_nw_1, gw_n), wall_mat, outward_ref=vol_center)
        bm_add_face_safe(bm, (e_sw, r_s, r_n, e_nw), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_se, e_ne, r_n, r_s), roof_mat, outward_ref=roof_ref)

    elif shape == "gableEW":
        # Ridge runs along X (East-West); gable ends on West (x0) and East (x1)
        r_w = bm.verts.new((ex0, cy, z2))
        r_e = bm.verts.new((ex1, cy, z2))
        gw_w = bm.verts.new((x0, cy, z2))
        gw_e = bm.verts.new((x1, cy, z2))
        bm_add_face_safe(bm, (v_nw_1, v_sw_1, gw_w), wall_mat, outward_ref=vol_center)
        bm_add_face_safe(bm, (v_se_1, v_ne_1, gw_e), wall_mat, outward_ref=vol_center)
        bm_add_face_safe(bm, (e_sw, e_se, r_e, r_w), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_ne, e_nw, r_w, r_e), roof_mat, outward_ref=roof_ref)

    elif shape == "gambrelNS":
        # 2-Pitch Dutch Colonial Gambrel (Ridge runs North-South)
        kx = hw * 0.64
        kz = z1 + roof_h * 0.64
        k_sw = bm.verts.new((cx - kx, ey0, kz))
        k_se = bm.verts.new((cx + kx, ey0, kz))
        k_ne = bm.verts.new((cx + kx, ey1, kz))
        k_nw = bm.verts.new((cx - kx, ey1, kz))
        r_s = bm.verts.new((cx, ey0, z2))
        r_n = bm.verts.new((cx, ey1, z2))
        # Gable end polygons at y0 and y1
        w_ksw = bm.verts.new((cx - kx, y0, kz))
        w_kse = bm.verts.new((cx + kx, y0, kz))
        w_rs = bm.verts.new((cx, y0, z2))
        bm_add_face_safe(bm, (v_sw_1, v_se_1, w_kse, w_rs, w_ksw), wall_mat, outward_ref=vol_center)
        w_knw = bm.verts.new((cx - kx, y1, kz))
        w_kne = bm.verts.new((cx + kx, y1, kz))
        w_rn = bm.verts.new((cx, y1, z2))
        bm_add_face_safe(bm, (v_ne_1, v_nw_1, w_knw, w_rn, w_kne), wall_mat, outward_ref=vol_center)
        # 4 Gambrel roof slopes (steep lower + shallow upper on West & East)
        bm_add_face_safe(bm, (e_sw, k_sw, k_nw, e_nw), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (k_sw, r_s, r_n, k_nw), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_se, e_ne, k_ne, k_se), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (k_se, k_ne, r_n, r_s), roof_mat, outward_ref=roof_ref)

    elif shape == "gambrelEW":
        # 2-Pitch Dutch Colonial Gambrel (Ridge runs East-West)
        ky = hd * 0.64
        kz = z1 + roof_h * 0.64
        k_sw = bm.verts.new((ex0, cy - ky, kz))
        k_nw = bm.verts.new((ex0, cy + ky, kz))
        k_ne = bm.verts.new((ex1, cy + ky, kz))
        k_se = bm.verts.new((ex1, cy - ky, kz))
        r_w = bm.verts.new((ex0, cy, z2))
        r_e = bm.verts.new((ex1, cy, z2))
        # Gable end polygons at x0 and x1
        w_ksw = bm.verts.new((x0, cy - ky, kz))
        w_knw = bm.verts.new((x0, cy + ky, kz))
        w_rw = bm.verts.new((x0, cy, z2))
        bm_add_face_safe(bm, (v_nw_1, v_sw_1, w_ksw, w_rw, w_knw), wall_mat, outward_ref=vol_center)
        w_kse = bm.verts.new((x1, cy - ky, kz))
        w_kne = bm.verts.new((x1, cy + ky, kz))
        w_re = bm.verts.new((x1, cy, z2))
        bm_add_face_safe(bm, (v_se_1, v_ne_1, w_kne, w_re, w_kse), wall_mat, outward_ref=vol_center)
        # 4 Gambrel roof slopes
        bm_add_face_safe(bm, (e_sw, e_se, k_se, k_sw), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (k_sw, k_se, r_e, r_w), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_ne, e_nw, k_nw, k_ne), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (k_ne, k_nw, r_w, r_e), roof_mat, outward_ref=roof_ref)

    elif shape == "mansard":
        # Second Empire Curbed Double-Pitch Mansard Roof
        inset = min(hw, hd) * 0.34
        mz = z1 + roof_h * 0.74
        m_sw = bm.verts.new((x0 + inset, y0 + inset, mz))
        m_se = bm.verts.new((x1 - inset, y0 + inset, mz))
        m_ne = bm.verts.new((x1 - inset, y1 - inset, mz))
        m_nw = bm.verts.new((x0 + inset, y1 - inset, mz))
        bm_add_face_safe(bm, (e_sw, e_se, m_se, m_sw), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_se, e_ne, m_ne, m_se), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_ne, e_nw, m_nw, m_ne), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (e_nw, e_sw, m_sw, m_nw), roof_mat, outward_ref=roof_ref)
        # Upper deck hip cap rising from `mz` to `z2`
        apex = bm.verts.new((cx, cy, z2))
        bm_add_face_safe(bm, (m_sw, m_se, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (m_se, m_ne, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (m_ne, m_nw, apex), roof_mat, outward_ref=roof_ref)
        bm_add_face_safe(bm, (m_nw, m_sw, apex), roof_mat, outward_ref=roof_ref)

    else:
        # Default 'hip' Roof (Prairie School, Four Square, Italianate, Mansions)
        span_x = ex1 - ex0
        span_y = ey1 - ey0
        if abs(span_x - span_y) < 0.08:
            apex = bm.verts.new((cx, cy, z2))
            bm_add_face_safe(bm, (e_sw, e_se, apex), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_se, e_ne, apex), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_ne, e_nw, apex), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_nw, e_sw, apex), roof_mat, outward_ref=roof_ref)
        elif span_x > span_y:
            half_ridge = max(0.04, (span_x - span_y) * 0.5)
            r_w = bm.verts.new((cx - half_ridge, cy, z2))
            r_e = bm.verts.new((cx + half_ridge, cy, z2))
            bm_add_face_safe(bm, (e_sw, e_se, r_e, r_w), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_ne, e_nw, r_w, r_e), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_nw, e_sw, r_w), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_se, e_ne, r_e), roof_mat, outward_ref=roof_ref)
        else:
            half_ridge = max(0.04, (span_y - span_x) * 0.5)
            r_s = bm.verts.new((cx, cy - half_ridge, z2))
            r_n = bm.verts.new((cx, cy + half_ridge, z2))
            bm_add_face_safe(bm, (e_sw, r_s, r_n, e_nw), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_se, e_ne, r_n, r_s), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_sw, e_se, r_s), roof_mat, outward_ref=roof_ref)
            bm_add_face_safe(bm, (e_ne, e_nw, r_n), roof_mat, outward_ref=roof_ref)


def bm_add_parapet_coping(bm, uv_layer, cx, cy, z_top, w, d, wall_h=0.055, thick=0.04, mat_idx=2):
    """Adds 4 raised 3D Art Moderne / Commercial parapet walls around a flat roof."""
    hw, hd = w * 0.5, d * 0.5
    # North & South coping bars
    bm_add_architectural_volume(
        bm, uv_layer, cx, cy - hd + thick * 0.5, z_top, w, thick, wall_h, 0.0, 0.0, "box", mat_idx, mat_idx, skirt_drop=0.0
    )
    bm_add_architectural_volume(
        bm, uv_layer, cx, cy + hd - thick * 0.5, z_top, w, thick, wall_h, 0.0, 0.0, "box", mat_idx, mat_idx, skirt_drop=0.0
    )
    # West & East coping bars
    bm_add_architectural_volume(
        bm, uv_layer, cx - hw + thick * 0.5, cy, z_top, thick, max(0.05, d - 2 * thick), wall_h, 0.0, 0.0, "box", mat_idx, mat_idx, skirt_drop=0.0
    )
    bm_add_architectural_volume(
        bm, uv_layer, cx + hw - thick * 0.5, cy, z_top, thick, max(0.05, d - 2 * thick), wall_h, 0.0, 0.0, "box", mat_idx, mat_idx, skirt_drop=0.0
    )


# =============================================================================
# 5. KEYFRAMED 1847-2026 HISTORICAL GROWTH ANIMATION (`frame = year - 1846`)
# =============================================================================


def animate_historical_growth(obj, year_built, year_end=9999, static_year=None):
    """
    Keyframes Z-scale and viewport/render visibility across frames 1..180
    (`frame = year - 1846`, so 1847 -> frame 1, 2026 -> frame 180).
    """
    yb = int(year_built)
    ye = int(year_end) if year_end is not None else 9999

    if static_year is not None:
        visible = (yb <= static_year <= ye)
        obj.hide_viewport = not visible
        obj.hide_render = not visible
        obj.scale = (1.0, 1.0, 1.0 if visible else 0.001)
        return visible

    f_start = clamp(yb - 1846, 1, 180)
    if f_start <= 1:
        obj.scale = (1.0, 1.0, 1.0)
        obj.hide_viewport = False
        obj.hide_render = False
        if ye < 2026:
            obj.keyframe_insert(data_path="scale", frame=1)
            obj.keyframe_insert(data_path="hide_viewport", frame=1)
            obj.keyframe_insert(data_path="hide_render", frame=1)
    else:
        # Hidden prior to construction year
        f_pre = max(1, f_start - 1)
        obj.scale = (1.0, 1.0, 0.001)
        obj.hide_viewport = True
        obj.hide_render = True
        obj.keyframe_insert(data_path="scale", frame=f_pre)
        obj.keyframe_insert(data_path="hide_viewport", frame=f_pre)
        obj.keyframe_insert(data_path="hide_render", frame=f_pre)

        # Emerge at yearBuilt and rise to full height over 2 frames
        obj.hide_viewport = False
        obj.hide_render = False
        obj.scale = (1.0, 1.0, 0.08)
        obj.keyframe_insert(data_path="scale", frame=f_start)
        obj.keyframe_insert(data_path="hide_viewport", frame=f_start)
        obj.keyframe_insert(data_path="hide_render", frame=f_start)

        f_full = min(180, f_start + 2)
        obj.scale = (1.0, 1.0, 1.0)
        obj.keyframe_insert(data_path="scale", frame=f_full)

    # Demolished / replaced structures (e.g. 1853 Wall, 1884 Anderson's Tower, 1883 18th Ward, Streetcars)
    if ye < 2026:
        f_end = clamp(ye - 1846, f_start + 2, 178)
        obj.scale = (1.0, 1.0, 1.0)
        obj.hide_viewport = False
        obj.hide_render = False
        obj.keyframe_insert(data_path="scale", frame=f_end)
        obj.keyframe_insert(data_path="hide_viewport", frame=f_end)
        obj.keyframe_insert(data_path="hide_render", frame=f_end)

        f_gone = min(180, f_end + 2)
        obj.scale = (1.0, 1.0, 0.001)
        obj.hide_viewport = True
        obj.hide_render = True
        obj.keyframe_insert(data_path="scale", frame=f_gone)
        obj.keyframe_insert(data_path="hide_viewport", frame=f_gone)
        obj.keyframe_insert(data_path="hide_render", frame=f_gone)

    # Ensure non-demolished objects end in their 2026 visible state on original RNA data
    # so headless glTF 2.0 `use_visible=True` exports all standing 2026 houses & monuments!
    if ye >= 2026:
        obj.hide_viewport = False
        obj.hide_render = False
        obj.scale = (1.0, 1.0, 1.0)

    return True


# =============================================================================
# 6. SUBDIVIDED WASATCH & CITY CREEK TOPOGRAPHIC MESH BUILDER
# =============================================================================


def compute_terrain_vertex_color(east, north, elev_ft, slope_val):
    """Computes realistic 2026 Wasatch/Avenues terrain vertex color + road/sidewalk mask."""
    # Pseudo-noise for rich natural variation
    macro = 0.5 + 0.3 * math.sin(east * 0.23 + north * 0.19) + 0.2 * math.cos(east * 0.51 - north * 0.43)
    macro = clamp(macro, 0.0, 1.0)

    valley_earth = (0.64, 0.59, 0.48)
    dry_bench = (0.68, 0.60, 0.46)
    irrigated_lawn = (0.31, 0.48, 0.26)
    lush_clover = (0.25, 0.43, 0.22)
    canyon_green = (0.21, 0.41, 0.23)
    cemetery_green = (0.28, 0.50, 0.28)
    park_green = (0.26, 0.52, 0.28)
    foothill_sage = (0.51, 0.51, 0.38)
    red_butte = (0.59, 0.45, 0.37)
    wasatch_quartz = (0.57, 0.54, 0.50)
    alpine_snow = (0.91, 0.94, 0.97)

    t_bench = clamp((elev_ft - 4340.0) / 320.0, 0.0, 1.0)
    r = lerp(valley_earth[0], dry_bench[0], t_bench) * (0.92 + 0.16 * macro)
    g = lerp(valley_earth[1], dry_bench[1], t_bench) * (0.92 + 0.16 * macro)
    b = lerp(valley_earth[2], dry_bench[2], t_bench) * (0.92 + 0.16 * macro)

    lawn_r = lerp(irrigated_lawn[0], lush_clover[0], macro * 0.65)
    lawn_g = lerp(irrigated_lawn[1], lush_clover[1], macro * 0.65)
    lawn_b = lerp(irrigated_lawn[2], lush_clover[2], macro * 0.65)

    t_sage = smoothstep(4820.0, 5280.0, elev_ft)
    r = lerp(r, foothill_sage[0] * (0.9 + 0.2 * macro), t_sage)
    g = lerp(g, foothill_sage[1] * (0.9 + 0.2 * macro), t_sage)
    b = lerp(b, foothill_sage[2] * (0.9 + 0.2 * macro), t_sage)

    t_high = smoothstep(5580.0, 6100.0, elev_ft)
    r = lerp(r, wasatch_quartz[0], t_high)
    g = lerp(g, wasatch_quartz[1], t_high)
    b = lerp(b, wasatch_quartz[2], t_high)

    # Plat A Downtown & Plat D Avenues irrigated residential lawns
    if north <= 1.2 and -18.0 <= east <= 116.0:
        r = lerp(r, lawn_r, 0.66)
        g = lerp(g, lawn_g, 0.66)
        b = lerp(b, lawn_b, 0.66)
    elif east >= 15.5 and 1.2 < north <= 75.0 and not is_inside_canyon(east, north):
        bench_green = (1.0 - smoothstep(5080.0, 5220.0, elev_ft)) * 0.74
        r = lerp(r, lawn_r, bench_green)
        g = lerp(g, lawn_g, bench_green)
        b = lerp(b, lawn_b, bench_green)

    # Canyon, Cemetery & Historic Parks
    if is_inside_canyon(east, north):
        r = lerp(r, canyon_green[0], 0.84)
        g = lerp(g, canyon_green[1], 0.84)
        b = lerp(b, canyon_green[2], 0.84)
    elif is_inside_cemetery(east, north):
        r = lerp(r, cemetery_green[0], 0.82)
        g = lerp(g, cemetery_green[1], 0.82)
        b = lerp(b, cemetery_green[2], 0.82)
    elif is_inside_park(east, north) is not None:
        r = lerp(r, park_green[0], 0.84)
        g = lerp(g, park_green[1], 0.84)
        b = lerp(b, park_green[2], 0.84)

    # Plat D & Plat A Road / Sidewalk terrain mask
    if 17.5 <= east <= 105.0 and -0.5 <= north <= 46.5 and not is_inside_cemetery(east, north) and not is_inside_canyon(east, north):
        rem_e = abs(((east - 18.0) / 4.125 + 0.5) % 1.0 - 0.5) * 4.125
        rem_n = abs((north / 4.125 + 0.5) % 1.0 - 0.5) * 4.125
        d_grid = min(rem_e, rem_n)
        if d_grid < 0.26:
            # Asphalt roadbed
            r, g, b = lerp(r, 0.28, 0.65), lerp(g, 0.29, 0.65), lerp(b, 0.31, 0.65)
        elif d_grid < 0.38:
            # Concrete sidewalk ribbon
            r, g, b = lerp(r, 0.72, 0.52), lerp(g, 0.71, 0.52), lerp(b, 0.68, 0.52)

    # Steep Red Butte sandstone strata
    strata = 0.5 + 0.5 * math.sin(elev_ft * 0.22 + macro * 4.0)
    cliff_r = lerp(red_butte[0], wasatch_quartz[0], strata)
    cliff_g = lerp(red_butte[1], wasatch_quartz[1], strata)
    cliff_b = lerp(red_butte[2], wasatch_quartz[2], strata)
    rock_fac = smoothstep(0.14, 0.39, slope_val) * 0.82
    r = lerp(r, cliff_r, rock_fac)
    g = lerp(g, cliff_g, rock_fac)
    b = lerp(b, cliff_b, rock_fac)

    # High Twin Peaks alpine snow
    snow_fac = smoothstep(5880.0, 6220.0, elev_ft) * (1.0 - rock_fac * 0.5) * 0.58
    r = lerp(r, alpine_snow[0], snow_fac)
    g = lerp(g, alpine_snow[1], snow_fac)
    b = lerp(b, alpine_snow[2], snow_fac)

    return (clamp(r, 0.0, 1.0), clamp(g, 0.0, 1.0), clamp(b, 0.0, 1.0), 1.0)


def build_terrain_mesh(scene_data, collection, subdiv=2, y_south=False):
    meta = scene_data["meta"]
    t_info = scene_data["terrain"]
    base_elev_ft = float(meta["baseElevFt"])
    vert_scale = float(meta["vertScale"])

    east_min = float(t_info["eastMin"])
    east_max = float(t_info["eastMax"])
    north_min = float(t_info["northMin"])
    north_max = float(t_info["northMax"])

    base_cols = int(t_info["cols"])
    base_rows = int(t_info["rows"])
    cols = (base_cols - 1) * subdiv + 1
    rows = (base_rows - 1) * subdiv + 1

    dx = (east_max - east_min) / (cols - 1)
    dn = (north_max - north_min) / (rows - 1)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    col_layer = bm.loops.layers.color.new("Col")

    grid_verts = []
    grid_colors = []

    for r in range(rows):
        n = north_min + r * dn
        y_coord = map_north(n, y_south)
        row_v = []
        row_c = []
        for c in range(cols):
            e = east_min + c * dx
            # Use JSON pre-sampled value at exact grid nodes, analytical formula on subdivided midpoints
            if subdiv == 1 or (r % subdiv == 0 and c % subdiv == 0):
                jr = r // subdiv
                jc = c // subdiv
                idx = jr * base_cols + jc
                ft = float(t_info["elevFt"][idx])
            else:
                ft = get_elevation_feet(e, n)

            z = (ft - base_elev_ft) * vert_scale
            # Analytical slope for rock strata
            dz_de = ((get_elevation_feet(e + 0.5, n) - get_elevation_feet(e - 0.5, n)) * vert_scale)
            dz_dn = ((get_elevation_feet(e, n + 0.5) - get_elevation_feet(e, n - 0.5)) * vert_scale)
            n_len = math.sqrt(dz_de * dz_de + dz_dn * dz_dn + 1.0)
            slope_val = 1.0 - (1.0 / n_len)

            v = bm.verts.new((e, y_coord, z))
            row_v.append(v)
            row_c.append(compute_terrain_vertex_color(e, n, ft, slope_val))
        grid_verts.append(row_v)
        grid_colors.append(row_c)

    for r in range(rows - 1):
        v0_frac = r / (rows - 1)
        v1_frac = (r + 1) / (rows - 1)
        for c in range(cols - 1):
            u0_frac = c / (cols - 1)
            u1_frac = (c + 1) / (cols - 1)

            v00 = grid_verts[r][c]
            v10 = grid_verts[r][c + 1]
            v11 = grid_verts[r + 1][c + 1]
            v01 = grid_verts[r + 1][c]

            verts = (v00, v01, v11, v10) if y_south else (v00, v10, v11, v01)
            face = bm.faces.new(verts)
            face.smooth = True

            c_map = {
                v00: grid_colors[r][c],
                v10: grid_colors[r][c + 1],
                v11: grid_colors[r + 1][c + 1],
                v01: grid_colors[r + 1][c],
            }
            uv_map = {
                v00: (u0_frac, v0_frac),
                v10: (u1_frac, v0_frac),
                v11: (u1_frac, v1_frac),
                v01: (u0_frac, v1_frac),
            }
            for loop in face.loops:
                loop[uv_layer].uv = uv_map[loop.vert]
                loop[col_layer] = c_map[loop.vert]

    bm.normal_update()
    mesh = bpy.data.meshes.new("SLC_Wasatch_Terrain_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    terrain_mat = create_wasatch_terrain_material()
    mesh.materials.append(terrain_mat)

    obj = bpy.data.objects.new("SLC_Wasatch_Terrain", mesh)
    collection.objects.link(obj)
    return obj


# =============================================================================
# 7. STREETS, CITY CREEK, 1880 CANAL, 1853 WALL & Avenues STREETCARS
# =============================================================================


def subdivide_polyline(path, step=1.2):
    pts = []
    for i in range(len(path) - 1):
        p0, p1 = path[i], path[i + 1]
        dist = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        segs = max(1, int(math.ceil(dist / step)))
        for s in range(segs):
            t = s / segs
            pts.append((lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t)))
    pts.append((float(path[-1][0]), float(path[-1][1])))
    return pts


def bm_append_draped_ribbon(bm, uv_layer, path, width, z_lift, mat_idx, base_elev_ft, vert_scale, y_south=False, step=1.2):
    pts = subdivide_polyline(path, step=step)
    hw = width * 0.5
    for i in range(len(pts) - 1):
        e0, n0 = pts[i]
        e1, n1 = pts[i + 1]
        de, dn = e1 - e0, n1 - n0
        seg_len = math.hypot(de, dn)
        if seg_len < 1e-5:
            continue
        pe = (-dn / seg_len) * hw
        pn = (de / seg_len) * hw

        corners_en = [
            (e0 - pe, n0 - pn),
            (e1 - pe, n1 - pn),
            (e1 + pe, n1 + pn),
            (e0 + pe, n0 + pn),
        ]
        verts = []
        for ce, cn in corners_en:
            cz = (get_elevation_feet(ce, cn) - base_elev_ft) * vert_scale + z_lift
            verts.append(bm.verts.new((ce, map_north(cn, y_south), cz)))

        ref_pt = Vector((
            (e0 + e1) * 0.5,
            map_north((n0 + n1) * 0.5, y_south),
            verts[0].co.z - 1.0,
        ))
        bm_add_face_safe(
            bm,
            tuple(verts),
            mat_idx,
            uv_layer,
            {verts[0]: (0.0, 0.0), verts[1]: (1.0, 0.0), verts[2]: (1.0, 1.0), verts[3]: (0.0, 1.0)},
            outward_ref=ref_pt,
        )


def build_infrastructure_and_streetcars(scene_data, mat_lib, collection, static_year=None, y_south=False):
    meta = scene_data["meta"]
    infra = scene_data["infrastructure"]
    base_elev_ft = float(meta["baseElevFt"])
    vert_scale = float(meta["vertScale"])

    def terrain_z(e, n):
        return (get_elevation_feet(e, n) - base_elev_ft) * vert_scale

    # 1. Plat A & Plat D Complete Multi-Zone Street Cross-Section:
    #    Crowned Asphalt Roadway + Concrete Curbs/Gutters + Irrigated Park Strips + Concrete Sidewalks!
    mat_asphalt = mat_lib.get_pbr_material("Mat_Street_Asphalt", (0.23, 0.24, 0.26), roughness=0.74, bump_kind="stone")
    mat_blvd = mat_lib.get_pbr_material("Mat_Streetcar_Boulevard", (0.26, 0.26, 0.28), roughness=0.68, bump_kind="stone")
    mat_trail = mat_lib.get_pbr_material("Mat_Dirt_Trail", (0.56, 0.48, 0.37), roughness=0.90)
    mat_curb = mat_lib.get_pbr_material("Mat_Concrete_Curb_&_Sidewalk", (0.76, 0.75, 0.71), roughness=0.80, bump_kind="stone")
    mat_parkstrip = mat_lib.get_pbr_material("Mat_Boulevard_ParkStrip_Turf", (0.28, 0.48, 0.23), roughness=0.88)

    bm_roads = bmesh.new()
    uv_roads = bm_roads.loops.layers.uv.new("UVMap")
    for rd in infra["roads"]:
        yr = int(rd.get("yearBuilt", 1847))
        if static_year is not None and yr > static_year:
            continue
        rtype = rd.get("type", "platD")
        full_w = float(rd["width"])
        is_dirt = rtype in ("trail", "cemeteryLane", "canyon")
        if is_dirt:
            bm_append_draped_ribbon(
                bm_roads, uv_roads, rd["path"], full_w, 0.018, 2, base_elev_ft, vert_scale, y_south, step=1.35
            )
        else:
            m_idx = 1 if rtype in ("southTemple", "avenueBlvd") else 0
            lift = 0.024 if rtype == "southTemple" else 0.020
            # Outer sidewalk base slab (full right-of-way width: concrete sidewalks on outer edges)
            bm_append_draped_ribbon(
                bm_roads, uv_roads, rd["path"], full_w * 1.18, lift - 0.005, 3, base_elev_ft, vert_scale, y_south, step=1.35
            )
            # Irrigated green tree-lawn park strip inside the sidewalks
            bm_append_draped_ribbon(
                bm_roads, uv_roads, rd["path"], full_w * 0.92, lift - 0.002, 4, base_elev_ft, vert_scale, y_south, step=1.35
            )
            # Concrete curb & drainage gutter lip
            bm_append_draped_ribbon(
                bm_roads, uv_roads, rd["path"], full_w * 0.70, lift + 0.001, 3, base_elev_ft, vert_scale, y_south, step=1.35
            )
            # Crowned weathered asphalt roadway bed
            bm_append_draped_ribbon(
                bm_roads, uv_roads, rd["path"], full_w * 0.62, lift + 0.004, m_idx, base_elev_ft, vert_scale, y_south, step=1.35
            )

    mesh_roads = bpy.data.meshes.new("SLC_Street_Grid_Mesh")
    bm_roads.to_mesh(mesh_roads)
    bm_roads.free()
    mesh_roads.materials.append(mat_asphalt)
    mesh_roads.materials.append(mat_blvd)
    mesh_roads.materials.append(mat_trail)
    mesh_roads.materials.append(mat_curb)
    mesh_roads.materials.append(mat_parkstrip)
    obj_roads = bpy.data.objects.new("SLC_PlatA_PlatD_Streets", mesh_roads)
    collection.objects.link(obj_roads)

    # 2. City Creek, Pioneer Ditches & 1880-1884 6th Avenue Canal
    mat_water = mat_lib.get_pbr_material("Mat_City_Creek_Water", (0.14, 0.42, 0.62), roughness=0.14, bump_kind="water")
    for wl in infra["waterLines"]:
        yb = int(wl["yearBuilt"])
        ye = int(wl.get("yearEnd", 9999))
        if static_year is not None and not (yb <= static_year <= ye):
            continue
        bm_w = bmesh.new()
        uv_w = bm_w.loops.layers.uv.new("UVMap")
        bm_append_draped_ribbon(
            bm_w, uv_w, wl["path"], float(wl["width"]), 0.028, 0, base_elev_ft, vert_scale, y_south, step=1.1
        )
        m_w = bpy.data.meshes.new(f"Water_{wl['name']}_Mesh")
        bm_w.to_mesh(m_w)
        bm_w.free()
        m_w.materials.append(mat_water)
        o_w = bpy.data.objects.new(f"Water_{wl['name']}", m_w)
        collection.objects.link(o_w)
        animate_historical_growth(o_w, yb, ye, static_year)

    # 3. Brigham Young's 1853-1854 City Adobe Wall (4th Ave & N St with D St Cattle Gate)
    mat_adobe = mat_lib.get_pbr_material("Mat_1853_Adobe_Wall", (0.76, 0.63, 0.47), roughness=0.88, bump_kind="stone")
    for wi, wall in enumerate(infra["walls"]):
        yb = int(wall["yearBuilt"])
        ye = int(wall.get("yearEnd", 1886))
        if static_year is not None and not (yb <= static_year <= ye):
            continue
        pts = subdivide_polyline(wall["path"], step=1.4)
        e_ref, n_ref = pts[0]
        z_ref = terrain_z(e_ref, n_ref)
        y_ref = map_north(n_ref, y_south)

        bm_wall = bmesh.new()
        uv_wall = bm_wall.loops.layers.uv.new("UVMap")
        wh = float(wall["height"])
        ww = float(wall["width"])
        for i in range(len(pts) - 1):
            e0, n0 = pts[i]
            e1, n1 = pts[i + 1]
            em, nm = (e0 + e1) * 0.5, (n0 + n1) * 0.5
            seg_len = math.hypot(e1 - e0, n1 - n0)
            if abs(e1 - e0) >= abs(n1 - n0):
                bw, bd = seg_len, ww
            else:
                bw, bd = ww, seg_len
            zm = terrain_z(em, nm) - z_ref
            bm_add_architectural_volume(
                bm_wall,
                uv_wall,
                em - e_ref,
                map_north(nm, y_south) - y_ref,
                zm,
                bw,
                bd,
                wh,
                roof_h=0.05,
                overhang=0.01,
                shape="gableEW" if bw >= bd else "gableNS",
                wall_mat=0,
                roof_mat=0,
                skirt_drop=0.08,
            )
        m_wall = bpy.data.meshes.new(f"Adobe_Wall_{wi}_Mesh")
        bm_wall.to_mesh(m_wall)
        bm_wall.free()
        m_wall.materials.append(mat_adobe)
        o_wall = bpy.data.objects.new(wall["name"], m_wall)
        o_wall.location = (e_ref, y_ref, z_ref)
        collection.objects.link(o_wall)
        animate_historical_growth(o_wall, yb, ye, static_year)

    # 4. 1872-1945 Streetcar / Trolley Steel Rails + Detailed 3D Streetcar Vehicles!
    mat_rail = mat_lib.get_pbr_material("Mat_Trolley_Steel_Rail", (0.46, 0.44, 0.40), roughness=0.40, metallic=0.82)
    mat_trolley_ochre = mat_lib.get_pbr_material("Mat_Streetcar_Ochre", (0.89, 0.58, 0.14), roughness=0.38)
    mat_trolley_red = mat_lib.get_pbr_material("Mat_Streetcar_Crimson", (0.68, 0.19, 0.16), roughness=0.40)
    mat_trolley_roof = mat_lib.get_pbr_material("Mat_Streetcar_CanvasRoof", (0.30, 0.31, 0.33), roughness=0.72)
    mat_trolley_glass = mat_lib.get_pbr_material(
        "Mat_Streetcar_WarmGlass", (0.85, 0.90, 0.94), roughness=0.12, emission=(1.0, 0.85, 0.52), emission_strength=0.35
    )

    for ti, tr in enumerate(infra["trolleyRoutes"]):
        yb = int(tr["yearBuilt"])
        ye = int(tr.get("yearEnd", 1945))
        if static_year is not None and not (yb <= static_year <= ye):
            continue

        # Twin steel track ribbons
        bm_tr = bmesh.new()
        uv_tr = bm_tr.loops.layers.uv.new("UVMap")
        bm_append_draped_ribbon(
            bm_tr, uv_tr, tr["path"], 0.16, 0.032, 0, base_elev_ft, vert_scale, y_south, step=1.0
        )
        m_tr = bpy.data.meshes.new(f"TrolleyTrack_{ti}_Mesh")
        bm_tr.to_mesh(m_tr)
        bm_tr.free()
        m_tr.materials.append(mat_rail)
        o_tr = bpy.data.objects.new(f"TrolleyTrack_{tr['name']}", m_tr)
        collection.objects.link(o_tr)
        animate_historical_growth(o_tr, yb, ye, static_year)

        # Place an authentic 3D Vintage Streetcar along each historic trolley corridor!
        pts = subdivide_polyline(tr["path"], step=0.8)
        mid_idx = min(len(pts) - 2, max(1, int(len(pts) * 0.52)))
        ce, cn = pts[mid_idx]
        ne, nn = pts[mid_idx + 1]
        cz = terrain_z(ce, cn)
        cy = map_north(cn, y_south)
        ny = map_north(nn, y_south)
        yaw = math.atan2(ny - cy, ne - ce)

        is_mule = yb < 1885
        car_len = 0.52 if is_mule else 0.78
        car_w = 0.24 if is_mule else 0.27
        car_h = 0.24 if is_mule else 0.28

        bm_car = bmesh.new()
        uv_car = bm_car.loops.layers.uv.new("UVMap")
        # Steel wheel truck chassis
        bm_add_architectural_volume(
            bm_car, uv_car, 0.0, 0.0, 0.03, car_len * 0.80, car_w * 0.84, 0.05, 0.0, 0.0, "box", 3, 3, skirt_drop=0.01
        )
        # Lower painted body
        bm_add_architectural_volume(
            bm_car, uv_car, 0.0, 0.0, 0.08, car_len, car_w, car_h * 0.52, 0.0, 0.0, "box", 0, 1, skirt_drop=0.0
        )
        # Upper clerestory window ribbon
        bm_add_architectural_volume(
            bm_car, uv_car, 0.0, 0.0, 0.08 + car_h * 0.52, car_len * 0.94, car_w * 0.96, car_h * 0.44, 0.04, 0.02, "hip", 2, 1, skirt_drop=0.0
        )
        # Raised monitor clerestory & angled electric trolley pole (for 1889+ electric cars!)
        if not is_mule:
            bm_add_architectural_volume(
                bm_car, uv_car, 0.0, 0.0, 0.08 + car_h + 0.02, car_len * 0.62, car_w * 0.54, 0.045, 0.02, 0.01, "hip", 0, 1, skirt_drop=0.0
            )
            bm_add_architectural_volume(
                bm_car, uv_car, -0.10, 0.0, 0.08 + car_h + 0.07, 0.34, 0.022, 0.14, 0.0, 0.0, "box", 3, 3, skirt_drop=0.0
            )

        m_car = bpy.data.meshes.new(f"Streetcar_Vehicle_{ti}_Mesh")
        bm_car.to_mesh(m_car)
        bm_car.free()
        m_car.materials.append(mat_trolley_red if (ti % 2 == 1) else mat_trolley_ochre)
        m_car.materials.append(mat_trolley_roof)
        m_car.materials.append(mat_trolley_glass)
        m_car.materials.append(mat_rail)

        car_label = f"Streetcar_{yb}_{tr['name'][:28].replace(' ', '_')}"
        o_car = bpy.data.objects.new(car_label, m_car)
        o_car.location = (ce, cy, cz)
        o_car.rotation_euler = (0.0, 0.0, yaw)
        collection.objects.link(o_car)
        animate_historical_growth(o_car, yb, ye, static_year)


# =============================================================================
# 8. ALL 720 DOCUMENTED HISTORIC BOOK HOUSES (3D bmesh + Photo UV Facades)
# =============================================================================

DARK_ROOFS = [
    (0.29, 0.31, 0.35),  # Charcoal slate
    (0.37, 0.29, 0.26),  # Weathered cedar shake
    (0.26, 0.34, 0.32),  # Moss green shingle
    (0.44, 0.31, 0.26),  # Russet shingle
    (0.34, 0.35, 0.38),  # Pewter slate
]

CLAPBOARD_CHOICES = [
    (0.60, 0.69, 0.60),
    (0.85, 0.74, 0.49),
    (0.89, 0.86, 0.76),
    (0.57, 0.65, 0.74),
]


_PHOTO_PALETTES_CACHE = None


def load_photo_palettes():
    """Loads per-house [wR,wG,wB, rR,rG,rB, tR,tG,tB] sampled from photos/house_000..719.jpg."""
    global _PHOTO_PALETTES_CACHE
    if _PHOTO_PALETTES_CACHE is not None:
        return _PHOTO_PALETTES_CACHE
    _PHOTO_PALETTES_CACHE = []
    pal_js = os.path.normpath(os.path.join(SCRIPT_DIR, "..", "src", "photo_palettes.js"))
    if os.path.isfile(pal_js):
        try:
            with open(pal_js, "r", encoding="utf-8") as f:
                txt = f.read()
            for m in re.finditer(r"\[([0-9.,\s]+)\]", txt):
                nums = [float(x.strip()) for x in m.group(1).split(",") if x.strip()]
                if len(nums) == 9:
                    _PHOTO_PALETTES_CACHE.append(nums)
            print(f"[Palettes] Loaded {len(_PHOTO_PALETTES_CACHE)} photo-extracted house palettes from {pal_js}")
        except Exception as exc:
            print(f"[WARN] Could not parse photo_palettes.js: {exc}")
    return _PHOTO_PALETTES_CACHE


def resolve_house_palette(bh):
    hid = int(bh["id"])
    mat_code = int(bh["mat"])
    yr = int(bh["yr"])
    style = bh["style"]
    flags = int(bh["flags"])
    has_cobble = (flags & 1) != 0

    h_seed = ((hid * 2654435761) & 0xFFFFFFFF) % 997
    jitter = (h_seed / 997.0) - 0.5

    bump_kind = "brick"
    if mat_code in (4, 8):
        bump_kind = None
    elif mat_code in (3, 5):
        bump_kind = "stone"
    elif mat_code == 6:
        bump_kind = "shingle"
    elif mat_code == 7:
        bump_kind = "clapboard"

    pals = load_photo_palettes()
    if 0 <= hid < len(pals):
        p = pals[hid]
        wall_col = (clamp(p[0], 0.08, 0.96), clamp(p[1], 0.08, 0.96), clamp(p[2], 0.08, 0.95))
        roof_col = (clamp(p[3], 0.12, 0.80), clamp(p[4], 0.12, 0.78), clamp(p[5], 0.12, 0.78))
        trim_col = (clamp(p[6], 0.45, 0.97), clamp(p[7], 0.45, 0.97), clamp(p[8], 0.42, 0.96))
        if any(k in style for k in ("Spanish", "Mediterranean", "Mission")):
            roof_col = (0.69, 0.33, 0.22)
        if bh["addr"] == "157 B Street":
            plinth_col = (0.78, 0.78, 0.81)
        elif has_cobble:
            plinth_col = (0.56, 0.53, 0.49)
        elif yr < 1910:
            plinth_col = (0.66, 0.55, 0.49)
        else:
            plinth_col = (0.69, 0.69, 0.67)
        porch_col = (0.58, 0.55, 0.50) if has_cobble else trim_col
        return wall_col, roof_col, plinth_col, porch_col, bump_kind

    if mat_code == 8:
        wall_col = (0.92, 0.91, 0.88)
        bump_kind = None
    elif mat_code == 1:
        wall_col = (0.85 + jitter * 0.04, 0.75 + jitter * 0.04, 0.52 + jitter * 0.04)
    elif mat_code == 2:
        wall_col = (0.51 + jitter * 0.04, 0.30 + jitter * 0.03, 0.24 + jitter * 0.03)
    elif mat_code == 3:
        wall_col = (0.82 + jitter * 0.04, 0.72 + jitter * 0.04, 0.57 + jitter * 0.04)
        bump_kind = "stone"
    elif mat_code == 4:
        wall_col = (0.82, 0.67, 0.53) if "Pueblo" in style else (0.89 + jitter * 0.03, 0.84 + jitter * 0.03, 0.74 + jitter * 0.03)
        bump_kind = None
    elif mat_code == 5:
        wall_col = (0.75 + jitter * 0.04, 0.63 + jitter * 0.04, 0.55 + jitter * 0.04)
        bump_kind = "stone"
    elif mat_code == 6:
        wall_col = (0.60 + jitter * 0.05, 0.49 + jitter * 0.04, 0.37 + jitter * 0.04)
        bump_kind = "shingle"
    elif mat_code == 7:
        wall_col = CLAPBOARD_CHOICES[hid % len(CLAPBOARD_CHOICES)]
        bump_kind = "clapboard"
    else:
        wall_col = (0.70 + jitter * 0.06, 0.32 + jitter * 0.04, 0.26 + jitter * 0.03)

    wall_col = tuple(clamp(c, 0.05, 0.98) for c in wall_col)

    if any(k in style for k in ("Spanish", "Mediterranean", "Mission")):
        roof_col = (0.69, 0.33, 0.22)
    elif bh["roof"] == 5:
        roof_col = (0.46, 0.47, 0.49)
    else:
        roof_col = DARK_ROOFS[hid % len(DARK_ROOFS)]

    if bh["addr"] == "157 B Street":
        plinth_col = (0.78, 0.78, 0.81)  # Salt Lake Temple quarry granite!
    elif has_cobble:
        plinth_col = (0.56, 0.53, 0.49)  # Wasatch river cobblestone
    elif yr < 1910:
        plinth_col = (0.66, 0.55, 0.49)  # Red Butte sandstone plinth
    else:
        plinth_col = (0.69, 0.69, 0.67)

    porch_col = (0.58, 0.55, 0.50) if has_cobble else (0.91, 0.89, 0.84)
    return wall_col, roof_col, plinth_col, porch_col, bump_kind


def build_single_book_house(bh, mat_lib, era_collections, static_year=None, y_south=False):
    hid = int(bh["id"])
    yr = int(bh["yr"])
    if static_year is not None and yr > static_year:
        return None

    he = float(bh["east"])
    hn = float(bh["north"])
    base_z = float(bh["baseY"])
    hy = map_north(hn, y_south)

    orient = bh["orient"]
    is_ew = orient in ("E", "W")
    fx = 1.0 if orient == "E" else (-1.0 if orient == "W" else 0.0)
    fn_raw = 1.0 if orient == "N" else (-1.0 if orient == "S" else 0.0)
    fy = -fn_raw if y_south else fn_raw
    rx = 0.0 if is_ew else 1.0
    ry = (1.0 if not y_south else -1.0) if is_ew else 0.0

    stories = float(bh["stories"])
    roof_code = int(bh["roof"])
    turret_code = int(bh["turret"])
    flags = int(bh["flags"])
    mat_code = int(bh["mat"])
    ls = float(bh.get("lotScale", 1.0)) or 1.0
    style = bh["style"]

    is_apt = (flags & 64) != 0 or stories >= 3.0
    is_store = (flags & 32) != 0
    is_duplex = (flags & 16) != 0
    has_cobble = (flags & 1) != 0
    has_two_story_porch = (flags & 4) != 0
    has_dormer = (flags & 8) != 0

    wall_col, roof_col, plinth_col, porch_col, bump_kind = resolve_house_palette(bh)

    # Use exact photo-matched PBR material colors per house (MaterialLibrary automatically deduplicates by rounded RGB!)
    mat_wall = mat_lib.get_pbr_material(f"Mat_HouseWall_m{mat_code}", wall_col, roughness=0.78, bump_kind=bump_kind)
    mat_roof = mat_lib.get_pbr_material("Mat_HouseRoof", roof_col, roughness=0.58, bump_kind="shingle")
    mat_plinth = mat_lib.get_pbr_material(f"Mat_HousePlinth_{'Cobble' if has_cobble else 'Stone'}", plinth_col, roughness=0.85, bump_kind="stone")
    mat_porch = mat_lib.get_pbr_material(f"Mat_HouseTrim_{'Cobble' if has_cobble else 'Wood'}", porch_col, roughness=0.68)
    mat_chimney = mat_lib.get_pbr_material("Mat_Chimney_Brick", (0.62, 0.27, 0.22), roughness=0.82, bump_kind="brick")
    mat_photo = mat_lib.get_house_photo_material(hid, bh["photoFile"], wall_col)

    # Material Slots on each house mesh:
    #   0 = Wall, 1 = Roof, 2 = Plinth, 3 = Street-Facing Photo Facade, 4 = Porch Trim, 5 = Chimney Brick
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    front_dir = (fx, fy)
    h_seed = ((hid * 2654435761) & 0xFFFFFFFF) % 997

    if is_apt:
        # Multi-story Historic Walk-Up / Courtyard Apartment Building
        apt_w = (0.68 if is_ew else 0.96) * max(0.82, ls)
        apt_d = (0.96 * max(0.82, ls)) if is_ew else 0.68
        apt_h = 0.20 + stories * 0.185
        bm_add_architectural_volume(
            bm, uv_layer, 0.0, 0.0, 0.0, apt_w, apt_d, 0.07, 0.0, 0.0, "box", 2, 2, skirt_drop=0.10
        )
        bm_add_architectural_volume(
            bm,
            uv_layer,
            0.0,
            0.0,
            0.07,
            apt_w * 0.98,
            apt_d * 0.98,
            apt_h,
            roof_h=0.14 if roof_code == 2 else 0.0,
            overhang=0.06 if roof_code == 2 else 0.03,
            shape="hip" if roof_code == 2 else "box",
            wall_mat=0,
            roof_mat=1,
            front_dir=front_dir,
            front_photo_mat=3,
            skirt_drop=0.0,
        )
        if roof_code != 2:
            bm_add_parapet_coping(bm, uv_layer, 0.0, 0.0, 0.07 + apt_h, apt_w * 0.98, apt_d * 0.98, 0.055, 0.04, 4)
        if mat_code == 8:
            # Art Moderne curved glass-block stair tower (e.g. Wymer Apts 603-607 1st Ave)
            bm_add_architectural_volume(
                bm,
                uv_layer,
                fx * (apt_w * 0.38) - rx * 0.22,
                fy * (apt_d * 0.38) - ry * 0.22,
                0.07,
                0.26,
                0.26,
                apt_h + 0.09,
                0.0,
                0.0,
                "cylinder",
                4,
                1,
                skirt_drop=0.0,
            )
        else:
            for sgn in (-1.0, 1.0):
                bm_add_architectural_volume(
                    bm,
                    uv_layer,
                    fx * 0.16 + rx * sgn * 0.26,
                    fy * 0.16 + ry * sgn * 0.26,
                    0.07,
                    0.38 if is_ew else 0.30,
                    0.30 if is_ew else 0.38,
                    apt_h * 0.98,
                    0.0,
                    0.025,
                    "box",
                    0,
                    1,
                    skirt_drop=0.0,
                )

    elif is_store:
        # Historic Avenues Corner Grocery Store & Mercantile (stepped false-front commercial parapet)
        st_front = 0.58 * ls
        st_depth = 0.72
        w = st_depth if is_ew else st_front
        d = st_front if is_ew else st_depth
        h = 0.18 + stories * 0.175
        bm_add_architectural_volume(bm, uv_layer, 0.0, 0.0, 0.0, w + 0.03, d + 0.03, 0.06, 0.0, 0.0, "box", 2, 2, skirt_drop=0.10)
        bm_add_architectural_volume(
            bm, uv_layer, 0.0, 0.0, 0.06, w, d, h, 0.0, 0.035, "box", 0, 1, front_dir=front_dir, front_photo_mat=3, skirt_drop=0.0
        )
        bm_add_architectural_volume(
            bm,
            uv_layer,
            fx * (st_depth * 0.44),
            fy * (st_depth * 0.44),
            0.06 + h,
            0.10 if is_ew else st_front * 0.96,
            st_front * 0.96 if is_ew else 0.10,
            0.09,
            0.0,
            0.025,
            "box",
            4,
            1,
            skirt_drop=0.0,
        )

    else:
        # Standard & Mansion Documented Historic Residence
        front_span = (0.68 if is_duplex else (0.54 + (h_seed % 11) * 0.01)) * ls
        depth_span = 0.66 + (h_seed % 9) * 0.012
        w = depth_span if is_ew else front_span
        d = front_span if is_ew else depth_span
        h = 0.15 + stories * 0.165

        main_shape = "gableEW" if is_ew else "gableNS"
        cross_shape = "gableNS" if is_ew else "gableEW"
        roof_h = 0.23
        ov = 0.055

        if roof_code == 3:
            # 2-Pitch Dutch Colonial Gambrel Roof
            main_shape = ("gambrelEW" if is_ew else "gambrelNS") if (hid % 2 == 0) else ("gambrelNS" if is_ew else "gambrelEW")
            roof_h = 0.25
            ov = 0.05
        elif roof_code == 4:
            # Curbed Second Empire Mansard Roof
            main_shape = "mansard"
            roof_h = 0.24
            ov = 0.05
        elif roof_code == 5:
            # Flat Art Moderne / Pueblo Revival Parapet Roof
            main_shape = "box"
            roof_h = 0.0
            ov = 0.02 if mat_code == 8 else 0.035
        elif roof_code == 6:
            # Steep Tudor / Gothic Revival Gable
            main_shape = "gableNS" if is_ew else "gableEW"
            roof_h = 0.31
            ov = 0.042
        elif roof_code == 2:
            # Hip Roof (Prairie School / American Four Square / Italianate)
            main_shape = "hip"
            is_prairie = "Prairie" in style
            roof_h = 0.14 if is_prairie else 0.21
            ov = 0.092 if is_prairie else 0.068
        elif roof_code == 0:
            # Craftsman Bungalow / Pioneer Vernacular Cottage
            main_shape = ("gableEW" if is_ew else "gableNS") if (hid % 3 == 0) else ("gableNS" if is_ew else "gableEW")
            roof_h = 0.18
            ov = 0.076 if yr >= 1905 else 0.045

        # 1. Foundation Plinth
        bm_add_architectural_volume(
            bm, uv_layer, 0.0, 0.0, 0.0, w + 0.035, d + 0.035, 0.075, 0.0, 0.0, "box", 2, 2, skirt_drop=0.11
        )

        # 2. Main Architectural Volume (with street-facing front facade UV-mapped to `../photos/house_XXX.jpg`!)
        bm_add_architectural_volume(
            bm,
            uv_layer,
            0.0,
            0.0,
            0.075,
            w,
            d,
            h,
            roof_h=roof_h,
            overhang=ov,
            shape=main_shape,
            wall_mat=0,
            roof_mat=1,
            front_dir=front_dir,
            front_photo_mat=3,
            skirt_drop=0.0,
        )

        side_sign = 1.0 if (hid % 2 == 0) else -1.0

        # 3. Raised 3D Parapet Coping + Art Moderne Curved Bay / Pueblo Tower (`roof == 5`)
        if roof_code == 5:
            bm_add_parapet_coping(bm, uv_layer, 0.0, 0.0, 0.075 + h, w, d, 0.05, 0.038, 4)
            if mat_code == 8:
                bm_add_architectural_volume(
                    bm,
                    uv_layer,
                    fx * (depth_span * 0.42) + rx * side_sign * (front_span * 0.25),
                    fy * (depth_span * 0.42) + ry * side_sign * (front_span * 0.25),
                    0.075,
                    0.25,
                    0.25,
                    h * 0.94,
                    0.0,
                    0.0,
                    "cylinder",
                    0,
                    1,
                    skirt_drop=0.0,
                )
            elif "Pueblo" in style:
                bm_add_architectural_volume(
                    bm,
                    uv_layer,
                    fx * 0.10 + rx * (front_span * 0.24),
                    fy * 0.10 + ry * (front_span * 0.24),
                    0.075,
                    0.28,
                    0.28,
                    h + 0.18,
                    0.0,
                    0.0,
                    "box",
                    0,
                    1,
                    skirt_drop=0.0,
                )

        # 4. Cross-Gable Wing on Victorian, Queen Anne, Gothic & Tudor homes
        if roof_code in (1, 6):
            wing_shape = ("gableEW" if is_ew else "gableNS") if roof_code == 6 else cross_shape
            bm_add_architectural_volume(
                bm,
                uv_layer,
                -fx * 0.04 + rx * side_sign * 0.09 * ls,
                -fy * 0.04 + ry * side_sign * 0.09 * ls,
                0.075,
                w * 0.62 if is_ew else (w + 0.15 * ls),
                (d + 0.15 * ls) if is_ew else d * 0.62,
                h * 0.96,
                roof_h=roof_h * 0.90,
                overhang=ov * 0.9,
                shape=wing_shape,
                wall_mat=0,
                roof_mat=1,
                skirt_drop=0.0,
            )

        # 5. Street-Facing Front Porch with 3D Columns, Roof Canopy & Entry Steps!
        if roof_code != 5:
            p_depth = 0.21
            p_span = front_span * (0.88 if roof_code == 2 else 0.74)
            p_h = min(h * 0.92, 0.44) if has_two_story_porch else 0.20
            p_shape = ("gableEW" if is_ew else "gableNS") if (roof_code == 0 and yr >= 1905) else "hip"
            pcx = fx * (depth_span * 0.5 + p_depth * 0.48)
            pcy = fy * (depth_span * 0.5 + p_depth * 0.48)
            pw = p_depth if is_ew else p_span
            pd = p_span if is_ew else p_depth

            # Porch masonry deck + stepped front stair leading toward sidewalk
            bm_add_architectural_volume(
                bm, uv_layer, pcx, pcy, 0.0, pw, pd, 0.06, 0.0, 0.0, "box", 2, 2, skirt_drop=0.09
            )
            bm_add_architectural_volume(
                bm,
                uv_layer,
                pcx + fx * (p_depth * 0.5 + 0.055),
                pcy + fy * (p_depth * 0.5 + 0.055),
                0.0,
                0.11 if is_ew else min(0.18, p_span * 0.32),
                min(0.18, p_span * 0.32) if is_ew else 0.11,
                0.038,
                0.0,
                0.0,
                "box",
                2,
                2,
                skirt_drop=0.08,
            )
            # 3D Porch Columns along street-facing edge (keep center view of photo facade open!)
            col_thick = 0.056 if (has_cobble or (roof_code == 0 and yr >= 1906)) else 0.036
            col_offsets = (-0.43, 0.43) if p_span < 0.52 else (-0.44, -0.17, 0.17, 0.44)
            col_front_x = pcx + fx * (p_depth * 0.40)
            col_front_y = pcy + fy * (p_depth * 0.40)
            for frac in col_offsets:
                bm_add_architectural_volume(
                    bm,
                    uv_layer,
                    col_front_x + rx * (p_span * frac),
                    col_front_y + ry * (p_span * frac),
                    0.06,
                    col_thick,
                    col_thick,
                    p_h - 0.02,
                    0.0,
                    0.0,
                    "box",
                    4,
                    4,
                    skirt_drop=0.0,
                )
            # Porch entablature & hipped/gabled canopy roof
            bm_add_architectural_volume(
                bm,
                uv_layer,
                pcx,
                pcy,
                0.06 + p_h - 0.02,
                pw,
                pd,
                0.028,
                roof_h=0.075,
                overhang=0.035,
                shape=p_shape,
                wall_mat=4,
                roof_mat=1,
                skirt_drop=0.0,
            )

        # 6. Attic Dormers (Gambrel shed dormers, Mansard dormers, Four Square hipped dormer, Bungalow gable dormer)
        if has_dormer or roof_code in (3, 4) or (roof_code == 2 and stories >= 1.8):
            dorm_shape = "hip" if roof_code == 2 else ("gableEW" if is_ew else "gableNS")
            bm_add_architectural_volume(
                bm,
                uv_layer,
                fx * 0.13,
                fy * 0.13,
                0.075 + h * 0.88,
                0.24 if is_ew else front_span * 0.40,
                front_span * 0.40 if is_ew else 0.24,
                0.12,
                roof_h=0.08,
                overhang=0.025,
                shape=dorm_shape,
                wall_mat=0,
                roof_mat=1,
                skirt_drop=0.0,
            )

        # 7. Corner Queen Anne, Onion-Domed, Mansard & Octagonal Eastlake Turrets (`turret == 1..4`)
        if turret_code > 0:
            tx = fx * (depth_span * 0.38) + rx * side_sign * (front_span * 0.40)
            ty = fy * (depth_span * 0.38) + ry * side_sign * (front_span * 0.40)
            tw = (0.25 if turret_code == 3 else 0.27) * max(0.82, ls)
            th = h + 0.13

            if turret_code == 2:
                # Octagonal drum + Curved Onion / Bell Dome (e.g. 1037 1st Ave Coffin Mansion!) + Spire Finial
                bm_add_architectural_volume(
                    bm, uv_layer, tx, ty, 0.075, tw, tw, th, 0.0, 0.025, "octagon", 0, 1, skirt_drop=0.10
                )
                bm_add_architectural_volume(
                    bm, uv_layer, tx, ty, 0.075 + th, tw * 1.06, tw * 1.06, 0.23, 0.05, 0.0, "onion_dome", 1, 1, skirt_drop=0.0
                )
                bm_add_architectural_volume(
                    bm, uv_layer, tx, ty, 0.075 + th + 0.27, 0.032, 0.032, 0.03, 0.12, 0.0, "pyramid", 4, 1, skirt_drop=0.0
                )
            elif turret_code == 3:
                # Square Projecting Entry / Mansard Bell Tower
                etx = fx * (depth_span * 0.42)
                ety = fy * (depth_span * 0.42)
                bm_add_architectural_volume(
                    bm,
                    uv_layer,
                    etx,
                    ety,
                    0.075,
                    tw,
                    tw,
                    th + 0.05,
                    roof_h=0.25,
                    overhang=0.03,
                    shape="mansard" if roof_code == 4 else "pyramid",
                    wall_mat=0,
                    roof_mat=1,
                    skirt_drop=0.10,
                )
            else:
                # Conical Witch's-Hat (1) or 8-Sided Octagonal Eastlake Spire (4) + Finial
                t_shape = "octagon" if turret_code == 4 else "cylinder"
                bm_add_architectural_volume(
                    bm, uv_layer, tx, ty, 0.075, tw, tw, th, roof_h=0.27, overhang=0.035, shape=t_shape, wall_mat=0, roof_mat=1, skirt_drop=0.10
                )
                bm_add_architectural_volume(
                    bm, uv_layer, tx, ty, 0.075 + th + 0.26, 0.03, 0.03, 0.03, 0.11, 0.0, "pyramid", 4, 1, skirt_drop=0.0
                )

        # 8. Corbelled Brick Chimney + Terra-Cotta Chimney Pot (or 20th Ward Classical Steeple on 107 G St!)
        if bh["addr"] == "107 G Street":
            bm_add_architectural_volume(
                bm, uv_layer, fx * 0.14, fy * 0.14, 0.075 + h, 0.22, 0.22, 0.42, roof_h=0.38, overhang=0.02, shape="pyramid", wall_mat=4, roof_mat=4, skirt_drop=0.0
            )
        else:
            ch_x = -fx * 0.08 - rx * side_sign * (front_span * 0.34)
            ch_y = -fy * 0.08 - ry * side_sign * (front_span * 0.34)
            ch_top = 0.075 + h + roof_h + 0.12
            bm_add_architectural_volume(
                bm, uv_layer, ch_x, ch_y, 0.075, 0.095, 0.095, ch_top - 0.075, 0.0, 0.01, "box", 5, 5, skirt_drop=0.0
            )
            bm_add_architectural_volume(
                bm, uv_layer, ch_x, ch_y, ch_top, 0.048, 0.048, 0.055, 0.0, 0.0, "cylinder", 5, 5, skirt_drop=0.0
            )

    bm.normal_update()
    safe_addr = "".join(ch if ch.isalnum() else "_" for ch in bh["addr"]).strip("_")
    obj_name = f"House_{hid:03d}_{safe_addr}"
    mesh = bpy.data.meshes.new(f"{obj_name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    mesh.materials.append(mat_wall)
    mesh.materials.append(mat_roof)
    mesh.materials.append(mat_plinth)
    mesh.materials.append(mat_photo)
    mesh.materials.append(mat_porch)
    mesh.materials.append(mat_chimney)

    obj = bpy.data.objects.new(obj_name, mesh)
    obj.location = (he, hy, base_z)

    # Rich historical metadata custom properties directly inspectable in Blender
    obj["house_id"] = hid
    obj["address"] = bh["addr"]
    obj["year_built"] = yr
    obj["style"] = style
    obj["style_group"] = bh.get("styleGroup", "")
    obj["architect"] = bh.get("arch", "")
    obj["builder"] = bh.get("bldr", "")
    obj["owner"] = bh.get("owner", "")
    obj["orient"] = orient
    obj["stories"] = stories
    obj["photo_file"] = bh["photoFile"]

    # Place into Era sub-collection
    if yr <= 1869:
        target_col = era_collections["pioneer"]
    elif yr <= 1888:
        target_col = era_collections["canal"]
    elif yr <= 1909:
        target_col = era_collections["streetcars"]
    elif yr <= 1939:
        target_col = era_collections["craftsman"]
    else:
        target_col = era_collections["modern"]

    target_col.objects.link(obj)
    animate_historical_growth(obj, yr, 9999, static_year)
    return obj


# =============================================================================
# 9. ICONIC 3D SALT LAKE MONUMENTS, CHURCHES & DOWNTOWN SKYLINE
# =============================================================================


def build_monument_from_parts(name, origin_en, parts, mat_lib, collection, year_built, year_end=9999, landmark_meta=None, static_year=None, y_south=False, base_elev_ft=4290.0, vert_scale=0.0138):
    if static_year is not None and not (int(year_built) <= static_year <= int(year_end)):
        return None

    oe, on = origin_en
    oz = (get_elevation_feet(oe, on) - base_elev_ft) * vert_scale
    oy = map_north(on, y_south)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    mats = []
    mat_index_map = {}

    def get_slot(m_name, col, rough=0.72, metal=0.0, bump=None):
        key = (m_name, round(col[0], 3), round(col[1], 3), round(col[2], 3), round(rough, 2), round(metal, 2))
        if key not in mat_index_map:
            m = mat_lib.get_pbr_material(m_name, col, roughness=rough, metallic=metal, bump_kind=bump)
            mat_index_map[key] = len(mats)
            mats.append(m)
        return mat_index_map[key]

    for p in parts:
        pe, pn = float(p["e"]), float(p["n"])
        lx = pe - oe
        ly = map_north(pn, y_south) - oy
        p_base_z = ((get_elevation_feet(pe, pn) - base_elev_ft) * vert_scale - oz) if p.get("drape", False) else 0.0
        lz = p_base_z + float(p.get("z", 0.0))

        w_slot = get_slot(
            p.get("w_mat", f"Mat_{name}_Wall"),
            p["w_col"],
            rough=p.get("w_rough", 0.72),
            metal=p.get("w_metal", 0.0),
            bump=p.get("bump", "stone"),
        )
        r_col = p.get("r_col", p["w_col"])
        r_slot = get_slot(
            p.get("r_mat", f"Mat_{name}_Roof"),
            r_col,
            rough=p.get("r_rough", 0.55),
            metal=p.get("r_metal", 0.0),
            bump=p.get("r_bump", None),
        )

        bm_add_architectural_volume(
            bm,
            uv_layer,
            lx,
            ly,
            lz,
            float(p["w"]),
            float(p["d"]),
            float(p["h"]),
            roof_h=float(p.get("roofH", 0.0)),
            overhang=float(p.get("ov", 0.0)),
            shape=p.get("shape", "box"),
            wall_mat=w_slot,
            roof_mat=r_slot,
            skirt_drop=float(p.get("skirt", 0.08 if lz <= 0.02 else 0.0)),
        )

    bm.normal_update()
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)

    obj = bpy.data.objects.new(name, mesh)
    obj.location = (oe, oy, oz)
    obj["year_built"] = int(year_built)
    if year_end < 9999:
        obj["year_end"] = int(year_end)
    if landmark_meta is not None:
        obj["landmark_id"] = landmark_meta["id"]
        obj["landmark_name"] = landmark_meta["name"]
        obj["address"] = landmark_meta["address"]
        obj["style"] = landmark_meta["style"]

    collection.objects.link(obj)
    animate_historical_growth(obj, year_built, year_end, static_year)
    return obj


def build_iconic_monuments_and_skyline(scene_data, mat_lib, collection, static_year=None, y_south=False):
    meta = scene_data["meta"]
    base_elev_ft = float(meta["baseElevFt"])
    vert_scale = float(meta["vertScale"])
    lm_by_id = {lm["id"]: lm for lm in scene_data["landmarks"]}

    def add_mon(name, origin_en, parts, yb, ye=9999, lm_id=None):
        return build_monument_from_parts(
            name,
            origin_en,
            parts,
            mat_lib,
            collection,
            yb,
            ye,
            landmark_meta=lm_by_id.get(lm_id),
            static_year=static_year,
            y_south=y_south,
            base_elev_ft=base_elev_ft,
            vert_scale=vert_scale,
        )

    # 1. Meridian Marker (1847) & Ensign Peak Survey Obelisk (1847)
    add_mon(
        "Landmark_Meridian_Marker",
        (0.2, -0.2),
        [{"e": 0.2, "n": -0.2, "w": 0.30, "d": 0.30, "h": 0.42, "roofH": 0.18, "shape": "pyramid", "w_col": (0.85, 0.82, 0.76), "r_col": (0.90, 0.74, 0.30), "r_metal": 0.8}],
        1847,
        lm_id="meridian",
    )
    add_mon(
        "Landmark_Ensign_Peak_Monument",
        (3.5, 74.0),
        [
            {"e": 3.5, "n": 74.0, "w": 0.72, "d": 0.72, "h": 0.36, "shape": "box", "w_col": (0.58, 0.54, 0.49)},
            {"e": 3.5, "n": 74.0, "z": 0.36, "w": 0.38, "d": 0.38, "h": 0.95, "roofH": 0.32, "shape": "pyramid", "w_col": (0.78, 0.74, 0.67), "r_col": (0.88, 0.80, 0.60)},
        ],
        1847,
        lm_id="ensign-peak",
    )

    # 2. Temple Square: Salt Lake Temple (6 Gothic spires + Moroni), Domed Tabernacle, Gothic Assembly Hall & Perimeter Wall
    granite = (0.82, 0.82, 0.84)
    granite_roof = (0.56, 0.58, 0.62)
    temple_parts = [
        {"e": -2.35, "n": 4.25, "w": 2.12, "d": 1.28, "h": 0.22, "shape": "box", "w_col": (0.73, 0.73, 0.76)},
        {"e": -2.35, "n": 4.25, "z": 0.22, "w": 1.94, "d": 1.18, "h": 1.08, "roofH": 0.20, "shape": "hip", "w_col": granite, "r_col": granite_roof},
    ]
    for bp in (-3.05, -2.70, -2.35, -2.00, -1.65):
        temple_parts.append({"e": bp, "n": 4.25, "w": 0.14, "d": 1.28, "h": 1.34, "shape": "box", "w_col": (0.86, 0.86, 0.88)})
    for s_idx, tx in enumerate((-1.44, -3.26)):
        is_east = s_idx == 0
        for dz in (-0.44, 0.0, 0.44):
            is_ctr = abs(dz) < 0.05
            th = (1.86 if is_east else 1.76) if is_ctr else (1.56 if is_east else 1.50)
            sh = (0.58 if is_east else 0.50) if is_ctr else 0.40
            tw = 0.38 if is_ctr else 0.31
            temple_parts.append({"e": tx, "n": 4.25 + dz, "w": tw, "d": tw, "h": th, "roofH": sh, "shape": "pyramid", "w_col": (0.85, 0.85, 0.87), "r_col": granite_roof})
    # Golden Angel Moroni finial atop East Central Spire
    temple_parts.append({"e": -1.44, "n": 4.25, "z": 2.42, "w": 0.10, "d": 0.10, "h": 0.16, "roofH": 0.12, "shape": "pyramid", "w_col": (0.96, 0.82, 0.26), "r_col": (0.98, 0.86, 0.32), "w_metal": 0.92, "r_metal": 0.92, "w_rough": 0.24})
    add_mon("Landmark_Salt_Lake_Temple", (-2.35, 4.25), temple_parts, 1893, lm_id="temple-square")

    # 1867 Salt Lake Tabernacle (Elliptical colonnade + smooth aluminum turtle dome)
    add_mon(
        "Landmark_Salt_Lake_Tabernacle",
        (-5.35, 4.35),
        [
            {"e": -5.35, "n": 4.35, "w": 1.54, "d": 2.52, "h": 0.34, "shape": "cylinder", "w_col": (0.75, 0.70, 0.63)},
            {"e": -5.35, "n": 4.35, "z": 0.34, "w": 1.60, "d": 2.58, "h": 0.46, "shape": "dome", "w_col": (0.84, 0.86, 0.89), "r_col": (0.86, 0.88, 0.91), "r_metal": 0.65, "r_rough": 0.34},
        ],
        1867,
        lm_id="temple-square",
    )

    # 1882 Gothic Assembly Hall & 1852 Temple Square Wall
    add_mon(
        "Landmark_Assembly_Hall_&_Wall",
        (-5.85, 1.65),
        [
            {"e": -5.85, "n": 1.65, "w": 0.68, "d": 1.24, "h": 0.48, "roofH": 0.26, "ov": 0.04, "shape": "gableNS", "w_col": (0.62, 0.63, 0.66), "r_col": (0.36, 0.38, 0.42)},
            {"e": -5.85, "n": 1.65, "w": 1.12, "d": 0.56, "h": 0.46, "roofH": 0.24, "ov": 0.04, "shape": "gableEW", "w_col": (0.64, 0.65, 0.68), "r_col": (0.36, 0.38, 0.42)},
            {"e": -5.85, "n": 1.65, "z": 0.65, "w": 0.24, "d": 0.24, "h": 0.32, "roofH": 0.36, "shape": "pyramid", "w_col": (0.94, 0.94, 0.96), "r_col": (0.95, 0.95, 0.97)},
            {"e": -3.95, "n": 0.62, "w": 6.7, "d": 0.16, "h": 0.22, "shape": "box", "w_col": (0.74, 0.71, 0.66)},
            {"e": -3.95, "n": 7.28, "w": 6.7, "d": 0.16, "h": 0.22, "shape": "box", "w_col": (0.74, 0.71, 0.66)},
            {"e": -7.28, "n": 3.95, "w": 0.16, "d": 6.7, "h": 0.22, "shape": "box", "w_col": (0.74, 0.71, 0.66)},
            {"e": -0.62, "n": 3.95, "w": 0.16, "d": 6.7, "h": 0.22, "shape": "box", "w_col": (0.74, 0.71, 0.66)},
        ],
        1882,
        lm_id="temple-square",
    )

    # 3. 2000 LDS Conference Center
    add_mon(
        "Monument_LDS_Conference_Center",
        (-3.96, 11.4),
        [
            {"e": -3.96, "n": 11.4, "w": 6.1, "d": 4.6, "h": 0.68, "shape": "box", "w_col": (0.82, 0.80, 0.77), "r_col": (0.36, 0.54, 0.35)},
            {"e": -3.96, "n": 11.7, "z": 0.68, "w": 4.6, "d": 3.3, "h": 0.44, "shape": "box", "w_col": (0.84, 0.82, 0.79), "r_col": (0.34, 0.52, 0.34)},
            {"e": -1.35, "n": 9.4, "w": 0.48, "d": 0.48, "h": 1.45, "roofH": 0.36, "shape": "pyramid", "w_col": (0.86, 0.84, 0.81), "r_col": (0.74, 0.84, 0.88)},
        ],
        2000,
    )

    # 4. Beehive House, Lion House & Eagle Gate (1854-1859)
    beehive_parts = [
        {"e": 5.25, "n": 1.45, "w": 0.56, "d": 1.28, "h": 0.46, "roofH": 0.24, "ov": 0.045, "shape": "gableNS", "w_col": (0.89, 0.82, 0.68), "r_col": (0.42, 0.36, 0.31)},
        {"e": 6.45, "n": 1.38, "w": 0.98, "d": 0.90, "h": 0.32, "roofH": 0.08, "ov": 0.04, "shape": "hip", "w_col": (0.95, 0.93, 0.88), "r_col": (0.50, 0.45, 0.40)},
        {"e": 6.45, "n": 1.38, "w": 0.80, "d": 0.74, "h": 0.56, "roofH": 0.20, "ov": 0.05, "shape": "hip", "w_col": (0.92, 0.85, 0.70), "r_col": (0.45, 0.38, 0.32)},
        {"e": 6.45, "n": 1.38, "z": 0.74, "w": 0.24, "d": 0.24, "h": 0.20, "roofH": 0.14, "shape": "dome", "w_col": (0.96, 0.93, 0.84), "r_col": (0.88, 0.72, 0.24), "r_metal": 0.75},
        {"e": 7.34, "n": 0.68, "drape": True, "w": 0.20, "d": 0.22, "h": 0.58, "shape": "box", "w_col": (0.76, 0.71, 0.63)},
        {"e": 8.50, "n": 0.68, "drape": True, "w": 0.20, "d": 0.22, "h": 0.58, "shape": "box", "w_col": (0.76, 0.71, 0.63)},
        {"e": 7.92, "n": 0.68, "drape": True, "z": 0.52, "w": 1.32, "d": 0.18, "h": 0.14, "roofH": 0.20, "shape": "pyramid", "w_col": (0.78, 0.65, 0.32), "r_col": (0.88, 0.73, 0.26), "r_metal": 0.82},
    ]
    for dn in (1.0, 1.3, 1.6, 1.9):
        beehive_parts.append({"e": 5.25, "n": dn, "z": 0.36, "w": 0.62, "d": 0.18, "h": 0.12, "roofH": 0.15, "shape": "gableEW", "w_col": (0.89, 0.82, 0.68), "r_col": (0.42, 0.36, 0.31)})
    add_mon("Landmark_Beehive_Lion_EagleGate", (6.45, 1.35), beehive_parts, 1856, lm_id="beehive-eagle-gate")

    # 5. Utah State Capitol (1916 — Corinthian Granite Colonnade, Classical Drum & Patinated Copper Dome)
    cap_granite = (0.87, 0.87, 0.89)
    cap_copper = (0.40, 0.63, 0.55)
    add_mon(
        "Landmark_Utah_State_Capitol",
        (7.92, 26.5),
        [
            {"e": 7.92, "n": 26.5, "w": 4.55, "d": 1.95, "h": 0.40, "shape": "box", "w_col": (0.80, 0.80, 0.82)},
            {"e": 7.92, "n": 25.35, "w": 1.65, "d": 0.55, "h": 0.26, "shape": "box", "w_col": (0.83, 0.83, 0.85)},
            {"e": 7.92, "n": 26.5, "z": 0.40, "w": 4.12, "d": 1.52, "h": 0.88, "roofH": 0.14, "ov": 0.06, "shape": "hip", "w_col": cap_granite, "r_col": (0.74, 0.75, 0.77)},
            {"e": 7.92, "n": 25.68, "z": 0.40, "w": 1.42, "d": 0.34, "h": 0.88, "roofH": 0.22, "ov": 0.05, "shape": "gableNS", "w_col": (0.91, 0.91, 0.93), "r_col": (0.74, 0.75, 0.77)},
            {"e": 7.92, "n": 26.5, "z": 1.28, "w": 1.22, "d": 1.22, "h": 0.68, "shape": "cylinder", "w_col": cap_granite},
            {"e": 7.92, "n": 26.5, "z": 1.96, "w": 1.18, "d": 1.18, "h": 0.74, "shape": "dome", "w_col": cap_copper, "r_col": cap_copper, "r_metal": 0.52, "r_rough": 0.36},
            {"e": 7.92, "n": 26.5, "z": 2.68, "w": 0.24, "d": 0.24, "h": 0.20, "roofH": 0.14, "shape": "dome", "w_col": cap_granite, "r_col": cap_copper, "r_metal": 0.52},
        ],
        1916,
        lm_id="utah-state-capitol",
    )

    # 6. Cathedral of the Madeleine (1909 — Twin 220-ft Spanish Gothic Spires at C St & South Temple)
    sandstone = (0.80, 0.74, 0.65)
    cat_slate = (0.31, 0.34, 0.39)
    add_mon(
        "Landmark_Cathedral_of_the_Madeleine",
        (24.45, 1.85),
        [
            {"e": 24.45, "n": 0.65, "w": 1.12, "d": 0.36, "h": 0.16, "shape": "box", "w_col": (0.76, 0.71, 0.63)},
            {"e": 24.45, "n": 1.98, "w": 0.98, "d": 2.18, "h": 0.88, "roofH": 0.42, "ov": 0.04, "shape": "gableNS", "w_col": sandstone, "r_col": cat_slate},
            {"e": 24.45, "n": 2.38, "w": 1.66, "d": 0.78, "h": 0.84, "roofH": 0.38, "ov": 0.04, "shape": "gableEW", "w_col": sandstone, "r_col": cat_slate},
            {"e": 24.45, "n": 3.16, "w": 0.78, "d": 0.66, "h": 0.72, "roofH": 0.28, "shape": "cylinder", "w_col": sandstone, "r_col": cat_slate},
            {"e": 24.45, "n": 2.38, "z": 1.18, "w": 0.18, "d": 0.18, "h": 0.20, "roofH": 0.32, "shape": "pyramid", "w_col": cat_slate, "r_col": cat_slate},
            {"e": 23.95, "n": 0.95, "w": 0.42, "d": 0.42, "h": 1.56, "roofH": 0.68, "ov": 0.02, "shape": "pyramid", "w_col": (0.83, 0.77, 0.68), "r_col": cat_slate},
            {"e": 24.95, "n": 0.95, "w": 0.42, "d": 0.42, "h": 1.56, "roofH": 0.68, "ov": 0.02, "shape": "pyramid", "w_col": (0.83, 0.77, 0.68), "r_col": cat_slate},
        ],
        1909,
        lm_id="cathedral-madeleine",
    )

    # 7. First Presbyterian Church (1905 — Red Butte Sandstone Scottish Gothic opposite Cathedral)
    pres_red = (0.69, 0.33, 0.27)
    pres_slate = (0.29, 0.32, 0.36)
    add_mon(
        "Landmark_First_Presbyterian_Church",
        (27.95, 2.05),
        [
            {"e": 28.05, "n": 2.05, "w": 0.88, "d": 1.56, "h": 0.72, "roofH": 0.38, "ov": 0.04, "shape": "gableNS", "w_col": pres_red, "r_col": pres_slate},
            {"e": 28.15, "n": 2.15, "w": 1.44, "d": 0.78, "h": 0.68, "roofH": 0.34, "ov": 0.04, "shape": "gableEW", "w_col": pres_red, "r_col": pres_slate},
            {"e": 27.42, "n": 1.36, "w": 0.48, "d": 0.48, "h": 1.34, "ov": 0.03, "shape": "box", "w_col": (0.72, 0.35, 0.28), "r_col": pres_slate},
        ],
        1905,
        lm_id="first-presbyterian",
    )

    # 8. Anderson's Observation Tower ("Anderson's Folly", 1884-1932 at 6th Ave & A St Promontory)
    add_mon(
        "Landmark_Andersons_Observation_Tower",
        (17.55, 24.75),
        [
            {"e": 17.55, "n": 24.75, "w": 0.56, "d": 0.56, "h": 0.16, "shape": "octagon", "w_col": (0.62, 0.57, 0.51)},
            {"e": 17.55, "n": 24.75, "z": 0.16, "w": 0.44, "d": 0.44, "h": 0.82, "roofH": 0.10, "ov": 0.04, "shape": "cylinder", "w_col": (0.74, 0.68, 0.59), "r_col": (0.42, 0.38, 0.35)},
            {"e": 17.55, "n": 24.75, "z": 0.98, "w": 0.24, "d": 0.24, "h": 0.18, "roofH": 0.14, "shape": "dome", "w_col": (0.84, 0.79, 0.70), "r_col": (0.36, 0.39, 0.42)},
        ],
        1884,
        1932,
        lm_id="anderson-tower",
    )

    # 9. Original 18th Ward Gothic Chapel (1883-1973 at 2nd & A) + Rebuilt White Memorial Chapel (1979 near Capitol)
    add_mon(
        "Landmark_18th_Ward_Original_Chapel",
        (19.1, 9.1),
        [
            {"e": 19.1, "n": 9.1, "w": 0.58, "d": 0.98, "h": 0.44, "roofH": 0.26, "ov": 0.04, "shape": "gableNS", "w_col": (0.93, 0.93, 0.90), "r_col": (0.34, 0.36, 0.40)},
            {"e": 19.1, "n": 8.62, "w": 0.26, "d": 0.26, "h": 0.84, "roofH": 0.44, "shape": "pyramid", "w_col": (0.95, 0.95, 0.92), "r_col": (0.34, 0.36, 0.40)},
        ],
        1883,
        1973,
        lm_id="white-chapel",
    )
    add_mon(
        "Landmark_White_Memorial_Chapel_Rebuilt",
        (11.4, 23.6),
        [
            {"e": 11.4, "n": 23.6, "w": 0.58, "d": 0.98, "h": 0.44, "roofH": 0.26, "ov": 0.04, "shape": "gableNS", "w_col": (0.94, 0.94, 0.92), "r_col": (0.34, 0.36, 0.40)},
            {"e": 11.4, "n": 23.12, "w": 0.26, "d": 0.26, "h": 0.84, "roofH": 0.44, "shape": "pyramid", "w_col": (0.95, 0.95, 0.93), "r_col": (0.34, 0.36, 0.40)},
        ],
        1979,
        lm_id="white-chapel",
    )

    # 10. Mansions, Churches, Schools & Medical Campuses across South Temple, Capitol Hill & The Avenues
    add_mon(
        "Landmark_McCune_Mansion",
        (1.45, 16.4),
        [
            {"e": 1.45, "n": 16.4, "w": 1.18, "d": 0.98, "h": 0.62, "roofH": 0.28, "ov": 0.08, "shape": "hip", "w_col": (0.68, 0.34, 0.29), "r_col": (0.64, 0.25, 0.20)},
            {"e": 0.95, "n": 15.95, "w": 0.44, "d": 0.44, "h": 0.76, "roofH": 0.28, "ov": 0.06, "shape": "cylinder", "w_col": (0.68, 0.34, 0.29), "r_col": (0.64, 0.25, 0.20)},
            {"e": 1.45, "n": 15.75, "w": 0.65, "d": 0.45, "h": 0.30, "roofH": 0.14, "ov": 0.05, "shape": "hip", "w_col": (0.68, 0.34, 0.29), "r_col": (0.64, 0.25, 0.20)},
        ],
        1901,
        lm_id="mccune-mansion",
    )
    add_mon(
        "Landmark_Kearns_Governors_Mansion",
        (45.4, 1.65),
        [
            {"e": 45.4, "n": 1.65, "w": 1.20, "d": 1.02, "h": 0.72, "roofH": 0.36, "ov": 0.05, "shape": "hip", "w_col": (0.89, 0.86, 0.80), "r_col": (0.31, 0.35, 0.41)},
            {"e": 44.82, "n": 1.14, "w": 0.42, "d": 0.42, "h": 0.94, "roofH": 0.46, "ov": 0.03, "shape": "cylinder", "w_col": (0.91, 0.88, 0.82), "r_col": (0.31, 0.35, 0.41)},
            {"e": 45.95, "n": 1.18, "w": 0.44, "d": 0.48, "h": 0.76, "roofH": 0.32, "ov": 0.04, "shape": "gableNS", "w_col": (0.89, 0.86, 0.80), "r_col": (0.31, 0.35, 0.41)},
        ],
        1902,
        lm_id="kearns-mansion",
    )
    add_mon(
        "Landmark_Alta_Club",
        (9.25, -1.35),
        [{"e": 9.25, "n": -1.35, "w": 1.15, "d": 0.98, "h": 0.64, "roofH": 0.18, "ov": 0.06, "shape": "hip", "w_col": (0.82, 0.76, 0.66), "r_col": (0.42, 0.34, 0.30)}],
        1898,
        lm_id="alta-club",
    )
    add_mon(
        "Landmark_Lowell_School",
        (32.5, 10.3),
        [
            {"e": 32.5, "n": 10.3, "w": 1.52, "d": 1.12, "h": 0.76, "roofH": 0.30, "ov": 0.05, "shape": "hip", "w_col": (0.68, 0.32, 0.26), "r_col": (0.31, 0.32, 0.36), "bump": "brick"},
            {"e": 32.5, "n": 9.70, "w": 0.44, "d": 0.44, "h": 1.16, "roofH": 0.42, "ov": 0.03, "shape": "pyramid", "w_col": (0.71, 0.34, 0.28), "r_col": (0.29, 0.31, 0.35), "bump": "brick"},
        ],
        1892,
        lm_id="lowell-school",
    )
    add_mon(
        "Landmark_Hillcrest_Apartments_1916",
        (16.55, 5.35),
        [
            {"e": 16.55, "n": 5.75, "w": 1.68, "d": 0.48, "h": 1.02, "ov": 0.04, "shape": "box", "w_col": (0.71, 0.33, 0.27), "r_col": (0.38, 0.38, 0.40), "bump": "brick"},
            {"e": 15.95, "n": 5.20, "w": 0.48, "d": 0.92, "h": 1.02, "ov": 0.04, "shape": "box", "w_col": (0.71, 0.33, 0.27), "r_col": (0.38, 0.38, 0.40), "bump": "brick"},
            {"e": 17.15, "n": 5.20, "w": 0.48, "d": 0.92, "h": 1.02, "ov": 0.04, "shape": "box", "w_col": (0.71, 0.33, 0.27), "r_col": (0.38, 0.38, 0.40), "bump": "brick"},
        ],
        1916,
        lm_id="plat-d-origin",
    )
    add_mon(
        "Landmark_Masonic_Temple",
        (50.2, -1.85),
        [
            {"e": 50.2, "n": -1.15, "w": 1.32, "d": 0.44, "h": 0.22, "shape": "box", "w_col": (0.81, 0.76, 0.67)},
            {"e": 50.2, "n": -1.95, "w": 1.76, "d": 1.56, "h": 0.88, "ov": 0.05, "shape": "box", "w_col": (0.84, 0.78, 0.67), "r_col": (0.56, 0.52, 0.47)},
            {"e": 50.2, "n": -2.10, "z": 0.88, "w": 1.32, "d": 1.12, "h": 0.26, "shape": "box", "w_col": (0.82, 0.76, 0.65), "r_col": (0.52, 0.48, 0.44)},
        ],
        1927,
        lm_id="masonic-temple",
    )
    add_mon(
        "Landmark_Memory_Grove_Pagoda",
        (16.0, 19.5),
        [
            {"e": 16.0, "n": 19.5, "w": 0.54, "d": 0.54, "h": 0.44, "roofH": 0.24, "shape": "dome", "w_col": (0.93, 0.92, 0.89), "r_col": (0.85, 0.74, 0.52)},
            {"e": 15.6, "n": 17.4, "drape": True, "w": 0.64, "d": 0.84, "h": 0.40, "roofH": 0.22, "ov": 0.04, "shape": "gableNS", "w_col": (0.91, 0.89, 0.85), "r_col": (0.46, 0.36, 0.32)},
        ],
        1920,
        lm_id="memory-grove",
    )
    add_mon(
        "Landmark_LDS_Hospital_Campus",
        (28.3, 34.8),
        [
            {"e": 28.3, "n": 33.85, "w": 2.25, "d": 0.86, "h": 0.90, "roofH": 0.26, "ov": 0.05, "shape": "hip", "w_col": (0.76, 0.42, 0.34), "r_col": (0.38, 0.34, 0.34), "bump": "brick"},
            {"e": 28.3, "n": 33.36, "w": 0.64, "d": 0.26, "h": 0.86, "roofH": 0.18, "ov": 0.04, "shape": "gableNS", "w_col": (0.91, 0.88, 0.82), "r_col": (0.38, 0.34, 0.34)},
            {"e": 28.3, "n": 33.85, "z": 1.12, "w": 0.26, "d": 0.26, "h": 0.22, "roofH": 0.14, "shape": "dome", "w_col": (0.92, 0.90, 0.85), "r_col": (0.43, 0.60, 0.54), "r_metal": 0.45},
            {"e": 28.3, "n": 35.1, "w": 2.65, "d": 1.15, "h": 1.42, "shape": "box", "w_col": (0.84, 0.79, 0.72), "r_col": (0.64, 0.64, 0.62)},
            {"e": 27.0, "n": 35.5, "w": 1.18, "d": 1.72, "h": 1.78, "shape": "box", "w_col": (0.80, 0.77, 0.73), "r_col": (0.58, 0.60, 0.63)},
        ],
        1905,
        lm_id="lds-hospital",
    )
    add_mon(
        "Landmark_Shriners_Hospital",
        (103.0, 46.8),
        [
            {"e": 103.0, "n": 46.5, "w": 2.35, "d": 1.15, "h": 0.84, "roofH": 0.22, "ov": 0.06, "shape": "hip", "w_col": (0.87, 0.78, 0.70), "r_col": (0.32, 0.54, 0.52)},
            {"e": 103.0, "n": 47.7, "w": 1.85, "d": 1.05, "h": 1.06, "roofH": 0.24, "ov": 0.05, "shape": "hip", "w_col": (0.89, 0.82, 0.75), "r_col": (0.30, 0.52, 0.50)},
        ],
        1951,
        lm_id="shriners-hospital",
    )

    # Fort Douglas Garrison (1862)
    fd_parts = []
    for b in range(5):
        fe, fn = 115.5 + b * 1.45, 15.2 + b * 0.45
        fd_parts.append({"e": fe, "n": fn, "drape": True, "w": 1.06, "d": 0.64, "h": 0.44, "roofH": 0.20, "ov": 0.05, "shape": "gableEW", "w_col": (0.73, 0.45, 0.36), "r_col": (0.34, 0.33, 0.35)})
        fd_parts.append({"e": fe, "n": fn - 0.36, "drape": True, "w": 0.96, "d": 0.16, "h": 0.24, "roofH": 0.07, "ov": 0.03, "shape": "hip", "w_col": (0.90, 0.88, 0.83), "r_col": (0.38, 0.36, 0.36)})
    add_mon("Landmark_Fort_Douglas_Garrison", (117.5, 16.0), fd_parts, 1862, lm_id="fort-douglas")

    # 11. Downtown Salt Lake City Skyline (Hotel Utah, Walker Center, COB, Wells Fargo, 111 Main, 95 State, City Creek, Astra Tower!)
    hu_white = (0.93, 0.91, 0.86)
    add_mon(
        "Landmark_Hotel_Utah",
        (1.95, 1.70),
        [
            {"e": 1.95, "n": 2.15, "w": 2.10, "d": 0.85, "h": 1.72, "ov": 0.05, "shape": "box", "w_col": hu_white, "r_col": (0.48, 0.49, 0.52)},
            {"e": 1.12, "n": 1.38, "w": 0.46, "d": 0.86, "h": 1.72, "ov": 0.04, "shape": "box", "w_col": hu_white},
            {"e": 1.95, "n": 1.38, "w": 0.46, "d": 0.86, "h": 1.72, "ov": 0.04, "shape": "box", "w_col": hu_white},
            {"e": 2.78, "n": 1.38, "w": 0.46, "d": 0.86, "h": 1.72, "ov": 0.04, "shape": "box", "w_col": hu_white},
            {"e": 1.95, "n": 1.85, "z": 1.72, "w": 0.48, "d": 0.48, "h": 0.30, "roofH": 0.18, "shape": "dome", "w_col": hu_white, "r_col": (0.92, 0.78, 0.34), "r_metal": 0.7},
        ],
        1911,
        lm_id="hotel-utah",
    )

    add_mon(
        "Landmark_Walker_Center",
        (1.75, -13.6),
        [
            {"e": 1.75, "n": -13.6, "w": 1.36, "d": 1.24, "h": 2.20, "ov": 0.04, "shape": "box", "w_col": (0.87, 0.81, 0.70), "r_col": (0.46, 0.44, 0.42)},
            {"e": 1.75, "n": -13.6, "z": 2.20, "w": 0.64, "d": 0.64, "h": 0.24, "shape": "box", "w_col": (0.85, 0.79, 0.68)},
            {"e": 1.75, "n": -13.6, "z": 2.44, "w": 0.16, "d": 0.16, "h": 0.64, "roofH": 0.18, "shape": "pyramid", "w_col": (0.28, 0.68, 0.96), "r_col": (0.45, 0.84, 1.0), "w_rough": 0.2},
        ],
        1912,
        lm_id="walker-center",
    )

    add_mon(
        "Skyline_Boston_Newhouse_&_Kearns",
        (3.85, -17.5),
        [
            {"e": 3.85, "n": -17.5, "drape": True, "w": 1.12, "d": 0.98, "h": 1.55, "ov": 0.04, "shape": "box", "w_col": (0.74, 0.46, 0.37), "bump": "brick"},
            {"e": 5.35, "n": -17.5, "drape": True, "w": 1.12, "d": 0.98, "h": 1.55, "ov": 0.04, "shape": "box", "w_col": (0.80, 0.72, 0.62)},
            {"e": -1.65, "n": -10.6, "drape": True, "w": 1.45, "d": 1.35, "h": 1.45, "ov": 0.04, "shape": "box", "w_col": (0.90, 0.88, 0.83)},
        ],
        1911,
    )

    add_mon(
        "Skyline_Church_Office_Building",
        (3.95, 5.15),
        [
            {"e": 3.95, "n": 5.15, "w": 2.38, "d": 1.06, "h": 4.20, "shape": "box", "w_col": (0.87, 0.86, 0.84), "r_col": (0.68, 0.68, 0.70)},
            {"e": 3.95, "n": 5.15, "z": 4.20, "w": 1.55, "d": 0.68, "h": 0.36, "shape": "box", "w_col": (0.84, 0.83, 0.81)},
            {"e": 1.85, "n": 5.15, "w": 1.45, "d": 1.65, "h": 0.58, "shape": "box", "w_col": (0.86, 0.85, 0.83)},
            {"e": 6.05, "n": 5.15, "w": 1.45, "d": 1.65, "h": 0.58, "shape": "box", "w_col": (0.86, 0.85, 0.83)},
        ],
        1972,
    )

    add_mon(
        "Skyline_KeyBank_&_EagleGate_Towers",
        (6.2, -3.4),
        [
            {"e": 6.2, "n": -3.4, "w": 1.38, "d": 1.28, "h": 3.05, "shape": "box", "w_col": (0.38, 0.36, 0.35), "w_rough": 0.32, "w_metal": 0.35, "bump": None},
            {"e": 5.6, "n": -1.7, "drape": True, "w": 1.45, "d": 1.25, "h": 2.85, "shape": "box", "w_col": (0.74, 0.68, 0.63), "w_rough": 0.40},
        ],
        1975,
    )

    add_mon(
        "Skyline_One_Utah_Center",
        (1.80, -17.0),
        [{"e": 1.80, "n": -17.0, "w": 1.38, "d": 1.26, "h": 3.22, "roofH": 0.34, "shape": "pyramid", "w_col": (0.68, 0.58, 0.56), "r_col": (0.38, 0.62, 0.58), "w_rough": 0.35, "r_metal": 0.5}],
        1991,
    )

    add_mon(
        "Skyline_Wells_Fargo_Center",
        (1.85, -19.6),
        [
            {"e": 1.85, "n": -19.6, "w": 1.48, "d": 1.34, "h": 3.78, "shape": "box", "w_col": (0.62, 0.68, 0.76), "w_rough": 0.22, "w_metal": 0.42, "bump": None},
            {"e": 1.85, "n": -19.6, "z": 3.78, "w": 1.44, "d": 1.30, "h": 0.10, "roofH": 0.42, "shape": "gableNS", "w_col": (0.52, 0.70, 0.86), "r_col": (0.50, 0.68, 0.86), "w_rough": 0.14, "r_rough": 0.14, "w_metal": 0.55, "r_metal": 0.55, "bump": None},
        ],
        1998,
    )

    add_mon(
        "Skyline_City_Creek_&_Skybridge",
        (0.0, -3.6),
        [
            {"e": 1.95, "n": -3.6, "drape": True, "w": 1.85, "d": 2.35, "h": 1.12, "shape": "box", "w_col": (0.82, 0.78, 0.72)},
            {"e": -1.85, "n": -3.6, "drape": True, "w": 1.95, "d": 2.35, "h": 0.96, "shape": "box", "w_col": (0.80, 0.75, 0.68)},
            {"e": -5.8, "n": -1.65, "drape": True, "w": 1.55, "d": 1.10, "h": 3.25, "shape": "box", "w_col": (0.64, 0.72, 0.78), "w_rough": 0.22, "w_metal": 0.45, "bump": None},
            {"e": 0.0, "n": -3.6, "z": 0.34, "w": 1.90, "d": 0.32, "h": 0.22, "roofH": 0.08, "shape": "gableEW", "w_col": (0.62, 0.78, 0.86), "r_col": (0.54, 0.70, 0.80), "w_rough": 0.15, "w_metal": 0.4, "bump": None},
        ],
        2012,
    )

    add_mon(
        "Skyline_111_Main_&_95_State",
        (1.75, -9.2),
        [
            {"e": 1.75, "n": -9.2, "w": 1.46, "d": 1.32, "h": 3.87, "shape": "box", "w_col": (0.48, 0.66, 0.79), "w_rough": 0.16, "w_metal": 0.52, "bump": None},
            {"e": 6.25, "n": -6.6, "drape": True, "w": 1.48, "d": 1.26, "h": 3.95, "shape": "box", "w_col": (0.42, 0.61, 0.76), "w_rough": 0.15, "w_metal": 0.54, "bump": None},
        ],
        2021,
    )

    # 2024 Astra Tower (41 Stories, 450 ft — Utah's Tallest Skyscraper)
    add_mon(
        "Landmark_Astra_Tower_2024",
        (6.35, -14.6),
        [
            {"e": 6.35, "n": -14.6, "w": 1.52, "d": 1.42, "h": 0.75, "shape": "box", "w_col": (0.62, 0.56, 0.50), "w_rough": 0.55},
            {"e": 6.35, "n": -14.6, "z": 0.75, "w": 1.22, "d": 1.16, "h": 3.35, "shape": "box", "w_col": (0.48, 0.58, 0.66), "r_col": (0.58, 0.52, 0.46), "w_rough": 0.18, "w_metal": 0.52, "bump": None},
            {"e": 6.35, "n": -14.5, "z": 4.10, "w": 0.94, "d": 0.90, "h": 0.42, "shape": "box", "w_col": (0.56, 0.64, 0.70), "r_col": (0.46, 0.56, 0.62), "w_rough": 0.16, "w_metal": 0.55, "bump": None},
        ],
        2024,
        lm_id="astra-downtown-skyline",
    )


# =============================================================================
# 10. URBAN FOREST CANOPY (City Creek Cottonwoods, Cemetery Conifers & Elms)
# =============================================================================


def make_foliage_atlas_material(script_dir):
    """Creates an Alpha-Clip botanical material bound to ../textures/blender_foliage_atlas.png."""
    mat = bpy.data.materials.new(name="Mat_Blender_Botanical_Foliage_Atlas")
    mat.use_nodes = True
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "CLIP"
        except Exception:
            pass
    if hasattr(mat, "surface_render_method"):
        try:
            mat.surface_render_method = "DITHERED"
        except Exception:
            pass
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (380, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    set_bsdf_input(bsdf, "Roughness", 0.56)
    set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.35)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    atlas_path = os.path.normpath(os.path.join(script_dir, "..", "textures", "blender_foliage_atlas.png"))
    if os.path.isfile(atlas_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-240, 20)
        tex.image = bpy.data.images.load(atlas_path, check_existing=True)
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.location = (-460, 20)
        uv.uv_map = "UVMap"
        nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if "Alpha" in bsdf.inputs:
            nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        set_bsdf_input(bsdf, "Base Color", (0.24, 0.46, 0.22, 1.0))
    return mat


def build_urban_forest(scene_data, mat_lib, collection, y_south=False):
    meta = scene_data["meta"]
    base_elev_ft = float(meta["baseElevFt"])
    vert_scale = float(meta["vertScale"])

    mat_foliage = make_foliage_atlas_material(SCRIPT_DIR)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    seed = 18470724

    def next_rand():
        nonlocal seed
        seed = (seed * 1664525 + 1013904223) & 0xFFFFFFFF
        return seed / 4294967296.0

    def add_tapered_limb(p0, p1, r0, r1, segs=6):
        axis = p1 - p0
        if axis.length < 1e-4:
            return
        z_dir = axis.normalized()
        ref = Vector((0.0, 0.0, 1.0)) if abs(z_dir.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        x_dir = z_dir.cross(ref).normalized()
        y_dir = z_dir.cross(x_dir).normalized()
        ring0, ring1 = [], []
        for i in range(segs):
            ang = (i / segs) * math.pi * 2.0
            off = x_dir * math.cos(ang) + y_dir * math.sin(ang)
            ring0.append(bm.verts.new(p0 + off * r0))
            ring1.append(bm.verts.new(p1 + off * r1))
        # Bark UV quadrant in Blender image coords (u: 0.52..0.98, v_blender: 0.02..0.48)
        for i in range(segs):
            ni = (i + 1) % segs
            u0 = 0.52 + 0.46 * (i / segs)
            u1 = 0.52 + 0.46 * ((i + 1) / segs)
            bm_add_face_safe(
                bm,
                (ring0[i], ring0[ni], ring1[ni], ring1[i]),
                0,
                uv_layer,
                {ring0[i]: (u0, 0.02), ring0[ni]: (u1, 0.02), ring1[ni]: (u1, 0.48), ring1[i]: (u0, 0.48)},
                smooth=True,
            )

    def add_bough_card(base_pt, dir_vec, width, height, roll, quad_uv):
        u0, u1, v0, v1 = quad_uv
        fwd = dir_vec.normalized()
        ref = Vector((0.0, 0.0, 1.0)) if abs(fwd.z) < 0.94 else Vector((1.0, 0.0, 0.0))
        side0 = fwd.cross(ref).normalized()
        up0 = side0.cross(fwd).normalized()
        side = (side0 * math.cos(roll) + up0 * math.sin(roll)) * (width * 0.5)
        vb_l = bm.verts.new(base_pt - side)
        vb_r = bm.verts.new(base_pt + side)
        vt_r = bm.verts.new(base_pt + fwd * height + side)
        vt_l = bm.verts.new(base_pt + fwd * height - side)
        bm_add_face_safe(
            bm,
            (vb_l, vb_r, vt_r, vt_l),
            0,
            uv_layer,
            {vb_l: (u0, v0), vb_r: (u1, v0), vt_r: (u1, v1), vt_l: (u0, v1)},
        )

    # Blender UV origin is bottom-left (0,0):
    # Top-Left Elm = (0.01..0.49, 0.51..0.99), Top-Right Cottonwood = (0.51..0.99, 0.51..0.99),
    # Bottom-Left Pine = (0.01..0.49, 0.01..0.49)
    UV_ELM = (0.01, 0.49, 0.51, 0.99)
    UV_COTTON = (0.51, 0.99, 0.51, 0.99)
    UV_PINE = (0.01, 0.49, 0.01, 0.49)

    def append_tree(e, n, scale, is_conifer, is_cottonwood=False):
        if not (-19.0 <= e <= 123.0 and -21.0 <= n <= 103.0):
            return
        z = (get_elevation_feet(e, n) - base_elev_ft) * vert_scale
        y = map_north(n, y_south)
        root = Vector((e, y, z - 0.03))
        rot0 = next_rand() * math.pi * 2.0

        if is_conifer:
            top = Vector((e, y, z + 0.54 * scale))
            add_tapered_limb(root, top, 0.032 * scale, 0.008 * scale, segs=5)
            for tier in range(3):
                tf = tier / 3.0
                zb = z + (0.09 + tf * 0.22) * scale
                span = (0.34 - tf * 0.08) * scale
                h_card = (0.36 - tf * 0.06) * scale
                n_cards = 4 if tier < 2 else 3
                for ci in range(n_cards):
                    az = rot0 + tier * 0.7 + (ci / n_cards) * math.pi * 2.0
                    dvec = Vector((math.cos(az) * 0.52, math.sin(az) * 0.52, 0.85))
                    add_bough_card(Vector((e, y, zb)), dvec, span, h_card, (next_rand() - 0.5) * 0.35, UV_PINE)
        else:
            q_uv = UV_COTTON if is_cottonwood else UV_ELM
            fork = Vector((e, y, z + 0.20 * scale))
            add_tapered_limb(root, fork, 0.036 * scale, 0.022 * scale, segs=6)
            for li in range(3):
                laz = rot0 + (li / 3.0) * math.pi * 2.0 + (next_rand() - 0.5) * 0.3
                lend = fork + Vector((math.cos(laz) * 0.11 * scale, math.sin(laz) * 0.11 * scale, 0.14 * scale))
                add_tapered_limb(fork, lend, 0.018 * scale, 0.008 * scale, segs=5)
                # Radiating botanical leaf-spray bough cards from each primary limb
                for bi in range(3):
                    baz = laz + (bi - 1) * 0.72
                    pitch = 0.42 + bi * 0.22
                    dvec = Vector((math.cos(baz) * math.cos(pitch), math.sin(baz) * math.cos(pitch), math.sin(pitch)))
                    add_bough_card(
                        lend - Vector((0.0, 0.0, 0.04 * scale)),
                        dvec,
                        0.34 * scale,
                        0.32 * scale,
                        (next_rand() - 0.5) * 0.5,
                        q_uv,
                    )
            # Crown-top crossed vertical boughs for full 3D silhouette from all angles
            for ci in range(2):
                caz = rot0 + ci * (math.pi * 0.5)
                dvec = Vector((math.cos(caz) * 0.12, math.sin(caz) * 0.12, 0.98))
                add_bough_card(fork, dvec, 0.38 * scale, 0.36 * scale, 0.0, q_uv)

    # City Creek Canyon riparian cottonwoods & conifers
    n = 3.5
    while n <= 96.0:
        ce = canyon_center_east(n)
        hw = canyon_half_width(n)
        for _ in range(3 if n < 40.0 else 2):
            te = ce + (next_rand() - 0.5) * hw * 1.2
            tn = n + (next_rand() - 0.5) * 1.4
            is_c = next_rand() < 0.35
            append_tree(te, tn, 0.85 + next_rand() * 0.45, is_c, is_cottonwood=not is_c)
        n += 1.8

    # City Cemetery heritage conifers & elms
    for _ in range(130):
        te = 72.5 + next_rand() * 27.0
        tn = 17.2 + next_rand() * 27.2
        if is_inside_cemetery(te, tn):
            append_tree(te, tn, 0.82 + next_rand() * 0.48, next_rand() < 0.65)

    # Avenues Boulevard Elms & Maples along South Temple, 1st, 3rd, 6th, 9th & 11th Avenues
    for ave in (0, 1, 3, 6, 9, 11):
        an = ave * 4.125
        e = 18.8
        while e <= 103.5:
            if not is_inside_cemetery(e, an) and not is_inside_canyon(e, an):
                side = 0.46 if next_rand() < 0.5 else -0.46
                append_tree(e + (next_rand() - 0.5) * 0.4, an + side, 0.78 + next_rand() * 0.36, False)
            e += 3.2

    bm.normal_update()
    mesh = bpy.data.meshes.new("SLC_Urban_Forest_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat_foliage)
    obj = bpy.data.objects.new("SLC_Urban_Forest_Canopy", mesh)
    collection.objects.link(obj)
    return obj


# =============================================================================
# 11. NISHITA PHYSICAL SKY, DIRECTIONAL SUN & 8 HISTORICAL ERA CAMERA PRESETS
# =============================================================================


def configure_world_sky_and_cameras(scene, scene_data, env_collection, static_year=None, y_south=False):
    meta = scene_data["meta"]
    base_elev_ft = float(meta["baseElevFt"])
    vert_scale = float(meta["vertScale"])

    # Render Engine & Color Management
    for engine_name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine_name
            break
        except Exception:
            continue

    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.fps = 12

    # World Shader with Nishita Physical Sky at Salt Lake City Altitude (1,310 m = 4,300 ft)
    world = bpy.data.worlds.new("SLC_Wasatch_Physical_Sky")
    scene.world = world
    world.use_nodes = True
    w_nt = world.node_tree
    w_nt.nodes.clear()

    w_out = w_nt.nodes.new("ShaderNodeOutputWorld")
    w_out.location = (360, 0)
    w_bg = w_nt.nodes.new("ShaderNodeBackground")
    w_bg.location = (120, 0)
    w_bg.inputs["Strength"].default_value = 0.85

    sky = w_nt.nodes.new("ShaderNodeTexSky")
    sky.location = (-180, 0)
    if hasattr(sky, "sky_type"):
        for st in ("NISHITA", "PREETHAM", "HOSEK_WILKIE"):
            try:
                sky.sky_type = st
                break
            except Exception:
                continue
    if hasattr(sky, "altitude"):
        sky.altitude = 1310.0
    if hasattr(sky, "sun_elevation"):
        sky.sun_elevation = math.radians(40.0)
    if hasattr(sky, "sun_rotation"):
        sky.sun_rotation = math.radians(225.0)
    if hasattr(sky, "air_density"):
        sky.air_density = 1.0
    if hasattr(sky, "dust_density"):
        sky.dust_density = 0.65
    if hasattr(sky, "ozone_density"):
        sky.ozone_density = 1.2

    w_nt.links.new(sky.outputs["Color"], w_bg.inputs["Color"])
    w_nt.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])

    # Warm Afternoon Southwest Wasatch Sun Light
    sun_data = bpy.data.lights.new(name="Wasatch_Afternoon_Sun", type="SUN")
    sun_data.energy = 3.8
    sun_data.color = (1.0, 0.96, 0.89)
    if hasattr(sun_data, "angle"):
        sun_data.angle = math.radians(0.53)
    sun_obj = bpy.data.objects.new(name="Wasatch_Afternoon_Sun", object_data=sun_data)
    sun_obj.location = (-40.0, map_north(-35.0, y_south), 85.0)
    sun_dir = Vector((45.0, map_north(25.0, y_south), 4.0)) - sun_obj.location
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    env_collection.objects.link(sun_obj)

    # 8 Curated Historical Era Camera Presets (1847 Founding -> 2026 Today)
    active_cam = None
    for era in scene_data.get("eras", []):
        c_spec = era["camera"]
        te = float(c_spec["targetEast"])
        tn = float(c_spec["targetNorth"])
        tz = (get_elevation_feet(te, tn) - base_elev_ft) * vert_scale + 0.6
        ty = map_north(tn, y_south)
        target = Vector((te, ty, tz))

        yaw = float(c_spec["yaw"])
        pitch = float(c_spec["pitch"])
        dist = float(c_spec["distance"])

        # Camera sits South-Southwest of target looking across Downtown & up The Avenues bench
        cam_e = te - math.sin(yaw) * math.cos(pitch) * dist
        cam_n = tn - math.cos(yaw) * math.cos(pitch) * dist
        cam_z = tz + math.sin(pitch) * dist
        cam_pos = Vector((cam_e, map_north(cam_n, y_south), cam_z))

        cam_label = f"Cam_{era['defaultYear']}_{era['id'].replace('-', '_')}"
        cam_data = bpy.data.cameras.new(name=cam_label)
        cam_data.lens = 34.0
        cam_data.clip_start = 0.15
        cam_data.clip_end = 900.0

        cam_obj = bpy.data.objects.new(name=cam_label, object_data=cam_data)
        cam_obj.location = cam_pos
        look_vec = target - cam_pos
        cam_obj.rotation_euler = look_vec.to_track_quat("-Z", "Y").to_euler()
        cam_obj["era_id"] = era["id"]
        cam_obj["era_title"] = era["title"]
        cam_obj["default_year"] = int(era["defaultYear"])
        env_collection.objects.link(cam_obj)

        if era["id"] == "today" or (
            static_year is not None and int(era["startYear"]) <= static_year <= int(era["endYear"])
        ):
            active_cam = cam_obj

    if active_cam is not None:
        scene.camera = active_cam

    # Timeline frames 1..180 (`frame = year - 1846`, 1847 -> 1, 2026 -> 180) + Historical Markers
    scene.frame_start = 1
    scene.frame_end = 180
    milestones = [
        (1847, "1847_Pioneer_Arrival"),
        (1857, "1857_Plat_D_Survey"),
        (1867, "1867_Tabernacle"),
        (1880, "1880_6th_Ave_Canal"),
        (1889, "1889_Electric_Trolleys"),
        (1893, "1893_Salt_Lake_Temple"),
        (1909, "1909_Cathedral_Madeleine"),
        (1916, "1916_State_Capitol"),
        (1972, "1972_Church_Office_Bldg"),
        (1978, "1978_Historic_District"),
        (2024, "2024_Astra_Tower"),
        (2026, "2026_Modern_Heritage"),
    ]
    scene.timeline_markers.clear()
    for myr, mlabel in milestones:
        scene.timeline_markers.new(name=mlabel, frame=clamp(myr - 1846, 1, 180))

    eval_year = static_year if static_year is not None else 2026
    scene.frame_set(clamp(eval_year - 1846, 1, 180))


# =============================================================================
# 12. VERSION-AGNOSTIC BLENDER 3.6 / 4.x glTF 2.0 (.GLB) EXPORTER
# =============================================================================


def export_glb_safe(glb_path, include_animations=False, y_south=False):
    os.makedirs(os.path.dirname(os.path.abspath(glb_path)), exist_ok=True)

    # Note: .blend has ALREADY been saved before export_glb_safe() runs.
    # For static .GLB export, bake frame-180 (2026) visibility & full scale onto RNA objects
    # so Blender 5.x glTF exporter does not reset keyframed objects back to frame 1 (1847)!
    if not include_animations:
        scene = bpy.context.scene
        scene.frame_set(scene.frame_end)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        for obj in list(bpy.data.objects):
            eval_obj = obj.evaluated_get(depsgraph)
            eval_hidden = bool(eval_obj.hide_render) or (eval_obj.scale.z < 0.05)
            obj.animation_data_clear()
            if eval_hidden:
                obj.hide_viewport = True
                obj.hide_render = True
            else:
                obj.hide_viewport = False
                obj.hide_render = False
                obj.scale = (1.0, 1.0, 1.0)
        bpy.context.view_layer.update()

    rna_props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())

    desired = {
        "filepath": glb_path,
        "export_format": "GLB",
        "export_yup": not y_south,
        "use_visible": True,
        "export_apply": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_colors": True,          # Blender 3.6
        "export_attributes": True,      # Blender 4.x
        "export_animations": bool(include_animations),
    }
    if "export_vertex_color" in rna_props:
        desired["export_vertex_color"] = "MATERIAL"

    valid_kwargs = {k: v for k, v in desired.items() if k in rna_props}
    print(f"[GLB] Exporting glTF 2.0 binary to: {glb_path}")
    bpy.ops.export_scene.gltf(**valid_kwargs)


# =============================================================================
# 13. MAIN PIPELINE ORCHESTRATOR
# =============================================================================


def reset_clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "SLC_Avenues_1847_2026"
    # Set metric scale where 1 Blender unit = 30.48 m (100 ft)
    scene.unit_settings.system = "IMPERIAL"
    return scene


def make_collection(name, parent):
    col = bpy.data.collections.new(name)
    parent.children.link(col)
    return col


def main():
    opts = parse_cli_args(sys.argv)
    json_path = opts["json_path"]
    if not os.path.isfile(json_path):
        raise FileNotFoundError(
            f"Cannot find {json_path}. Run `powershell -ExecutionPolicy Bypass -File blender/extract_scene_json.ps1` first."
        )

    print(f"[1/7] Loading historical dataset: {json_path}")
    with open(json_path, "r", encoding="utf-8") as f:
        scene_data = json.load(f)

    landmarks_count = len(scene_data.get("landmarks", []))
    houses_list = scene_data.get("bookHouses", [])
    print(f"      Loaded {landmarks_count} landmarks and {len(houses_list)} documented historic book houses.")

    print("[2/7] Initializing clean Blender scene & hierarchical Era Collections ...")
    scene = reset_clean_scene()
    root_col = scene.collection

    col_env = make_collection("01_Terrain_&_Environment", root_col)
    col_infra = make_collection("02_Streets_&_Infrastructure", root_col)
    col_mon = make_collection("03_Monuments_&_Skyline", root_col)
    col_houses_root = make_collection("04_Book_Houses_1847_2026", root_col)
    era_cols = {
        "pioneer": make_collection("Era_1_1847_1869_Pioneer_&_Plat_D", col_houses_root),
        "canal": make_collection("Era_2_1870_1888_Canal_&_Early_Victorian", col_houses_root),
        "streetcars": make_collection("Era_3_1889_1909_Streetcars_&_Queen_Anne", col_houses_root),
        "craftsman": make_collection("Era_4_1910_1939_Capitol_&_Craftsman", col_houses_root),
        "modern": make_collection("Era_5_1940_2026_Modern_&_Preservation", col_houses_root),
    }
    col_trees = make_collection("05_Urban_Forest_Canopy", root_col)

    mat_lib = MaterialLibrary(SCRIPT_DIR, pack_photos=opts["pack_photos"])

    print(f"[3/7] Constructing subdivided Wasatch & City Creek topographic mesh (subdiv={opts['subdiv']}) ...")
    build_terrain_mesh(scene_data, col_env, subdiv=opts["subdiv"], y_south=opts["y_south"])

    print("[4/7] Building Plat A/D streets, City Creek, 1880 Canal, 1853 Adobe Wall & 3D Streetcars ...")
    build_infrastructure_and_streetcars(
        scene_data, mat_lib, col_infra, static_year=opts["static_year"], y_south=opts["y_south"]
    )

    print(f"[5/7] Modeling all {len(houses_list)} historic LeSieur houses with UV-mapped front facade photos ...")
    built_houses = 0
    for bh in houses_list:
        obj_h = build_single_book_house(
            bh, mat_lib, era_cols, static_year=opts["static_year"], y_south=opts["y_south"]
        )
        if obj_h is not None:
            built_houses += 1
    print(f"      Constructed {built_houses} 3D historic house models.")

    print("[6/7] Modeling 3D Salt Lake monuments, cathedrals, Capitol dome, Downtown skyline & urban forest ...")
    build_iconic_monuments_and_skyline(
        scene_data, mat_lib, col_mon, static_year=opts["static_year"], y_south=opts["y_south"]
    )
    if opts["build_trees"]:
        build_urban_forest(scene_data, mat_lib, col_trees, y_south=opts["y_south"])

    configure_world_sky_and_cameras(
        scene, scene_data, col_env, static_year=opts["static_year"], y_south=opts["y_south"]
    )
    bpy.context.view_layer.update()

    print("[7/7] Saving Blender project & exporting glTF 2.0 binary (.GLB) ...")
    if opts["save_blend"]:
        blend_out = opts["blend_out"]
        os.makedirs(os.path.dirname(os.path.abspath(blend_out)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend_out)
        print(f"      Saved native Blender file: {blend_out}")

    if opts["export_glb"]:
        export_glb_safe(
            opts["glb_out"],
            include_animations=opts["glb_animations"],
            y_south=opts["y_south"],
        )
        print(f"      Exported glTF 2.0 binary:  {opts['glb_out']}")

    print("===============================================================================")
    print("SUCCESS: Salt Lake City & The Avenues (1847-2026) 3D Blender scene complete!")
    print("===============================================================================")


if __name__ == "__main__":
    main()
