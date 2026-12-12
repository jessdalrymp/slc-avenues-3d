# Salt Lake City & The Avenues (1847–2026) — Native Blender 3.6 / 4.x 3D Pipeline

This directory contains a standalone, zero-external-dependency **Blender 3.6 LTS & Blender 4.x** procedural 3D pipeline that builds the full **Salt Lake City & Avenues (1847–2026)** historical scene as both a native `.blend` project and a binary glTF 2.0 `.glb` ready to load straight into the interactive WebGL viewer.

---

## Directory Contents

| File | Description |
| :--- | :--- |
| `extract_scene_json.ps1` | Windows PowerShell 5.1 extractor that parses `../src/geography.js` and exports `avenues_scene_data.json` (UTF-8, no BOM). |
| `avenues_scene_data.json` | Pre-extracted historical dataset: `121 × 105` Wasatch & City Creek elevation grid, 88 Plat A & Plat D street centerlines, City Creek & 1880 6th Ave Canal, 1853 Adobe Wall, 5 historic streetcar lines, **33 landmarks**, and **all 720 documented LeSieur historic houses** (`id = 0..719`). |
| `build_avenues_3d_blender.py` | Procedural Blender Python (`bpy`, `bmesh`, `mathutils`) scene builder constructing the terrain shader, streets, waterways, 1872–1920s streetcars, 33 monuments/skyline towers, all 720 UV-mapped historic houses, 1847–2026 timeline keyframes, Nishita sky, 8 era cameras, `.blend`, and `.glb`. |
| `build_in_blender.bat` | One-click Windows launcher that auto-detects `blender.exe` in `PATH`, `C:\Program Files\Blender Foundation\Blender *`, `%LOCALAPPDATA%`, or Steam and runs headless scene generation. |

---

## Quick Start (Headless CLI Build)

### Option A — Windows Batch Launcher
Double-click `build_in_blender.bat` or run from Command Prompt / PowerShell:

```bat
blender\build_in_blender.bat
```

### Option B — Direct Blender Command
From the project root (`slc-avenues-3d\`):

```bat
blender --background --python blender/build_avenues_3d_blender.py
```

This generates two files inside `blender\`:
1. **`slc_avenues_1847_2026.blend`** — Full native Blender scene with procedural Principled BSDF materials, 720 linked house facade photographs (`../photos/house_000.jpg` .. `house_719.jpg`), Nishita Physical Sky, 8 historical cameras, and keyframed 1847–2026 architectural growth (`frames 1..180`).
2. **`slc_avenues_3d.glb`** — Binary glTF 2.0 3D scene aligned 1-to-1 with the interactive WebGL map coordinate system.

---

## Optional CLI Flags (Passed After `--`)

You can customize the build by passing flags after `--` (either to `blender` directly or directly to `build_in_blender.bat`):

```bat
REM Export a single static historical snapshot (e.g., 1909 Electric Streetcar Era) to .GLB without saving .blend:
blender\build_in_blender.bat --StaticYear 1909 --no-blend --glb-out slc_avenues_1909.glb

REM Pack all 720 historic house JPEGs directly inside the .blend file for portable sharing:
blender\build_in_blender.bat --pack-photos

REM Higher-density 361x313 Wasatch & City Creek topographic mesh:
blender\build_in_blender.bat --subdiv 3
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--StaticYear <YYYY>` | *(Animated 1847–2026)* | Builds a static snapshot at `<YYYY>` (e.g. `1884`, `1909`, `1928`, `2026`) without timeline keyframes. |
| `--no-blend` | `False` | Skips saving `slc_avenues_1847_2026.blend` (useful for fast `.glb`-only runs). |
| `--no-glb` | `False` | Skips exporting `slc_avenues_3d.glb`. |
| `--blend-out <path>` | `blender/slc_avenues_1847_2026.blend` | Custom output path for the `.blend` file. |
| `--glb-out <path>` | `blender/slc_avenues_3d.glb` | Custom output path for the exported `.glb` binary. |
| `--subdiv <1..4>` | `2` (`241 × 209` grid) | Topographic terrain subdivision multiplier over the base `121 × 105` elevation grid. |
| `--pack-photos` | `False` | Packs all 720 `../photos/house_XXX.jpg` textures directly into the `.blend` file. |
| `--no-trees` | `False` | Omits the urban forest canopy mesh (`05_Urban_Forest_Canopy`). |
| `--glb-animations` | `False` | Includes the 180-frame historical growth keyframe tracks inside the `.glb`. |

---

## Exploring in Blender GUI

1. Open **`blender/slc_avenues_1847_2026.blend`** in Blender 3.6 LTS or Blender 4.x (or open a blank Blender session, switch to the **Scripting** workspace, open `build_avenues_3d_blender.py`, and click **Run Script**).
2. Switch the 3D Viewport shading mode (top-right spheres or `Z` pie menu) to **Material Preview** or **Rendered (EEVEE / Cycles)** to see:
   - The procedural **Wasatch & City Creek Principled BSDF terrain shader** (irrigated lawns, sagebrush foothill bench, Red Butte sandstone strata on steep canyon walls, and Twin Peaks snow ridges),
   - All **720 real historic house photographs** from LeSieur's *The Avenues of Salt Lake City* UV-projected upright onto each home's street-facing facade alongside 3D pitched gables, 2-pitch Dutch Colonial gambrels, curbed Second Empire Mansards, Prairie hips, Tudor cross-gables, Art Moderne parapets, 3D porch columns, chimneys, and Queen Anne / onion-domed turrets.
3. **Scrub 1847–2026 History (`Frames 1..180`)**:
   - Drag the bottom Timeline playhead from **Frame 1 (1847 Pioneer Arrival)** to **Frame 180 (2026 Modern Heritage)** (`year = frame + 1846`) or press `Spacebar` to watch 179 years of Salt Lake City & Avenues history grow up the hillside—including temporary historic landmarks like the **1853 Adobe Wall** (`1853–1886`), **Anderson's Observation Tower** (`1884–1932`), the original **18th Ward Chapel** (`1883–1973`), and **1872–1945 Streetcars**.
4. **Switch Historical Era Cameras**:
   - Expand `01_Terrain_&_Environment` in the Outliner and click the green camera icon next to any of the 8 preset cameras (`Cam_1849_founding` through `Cam_2026_today`), then press `Numpad 0`.
5. **Inspect LeSieur Historical Metadata**:
   - Select any `House_XXX_<Address>` object and open **Object Properties → Custom Properties** to view its documented `address`, `year_built`, `style`, `architect`, `builder`, `owner`, and `photo_file`.

---

## Loading `slc_avenues_3d.glb` into the Interactive Web Viewer

1. Open `index.html` in any modern browser.
2. Click the **`Blender / .GLB`** button in the top floating 3D header to open the **Blender 3D & `.GLB` Pipeline Studio** modal.
3. Drag and drop **`blender/slc_avenues_3d.glb`** (or any single custom Blender house or monument `.glb`!) onto the dropzone, or click **Load Blender .GLB File**:
   - **Full-Scene `.GLB`**: Because Blender uses Z-up right-handed ENU coordinates (`X = east`, `Y = north`, `Z = baseY`, `1 unit = 100 ft`), Blender's standard Y-up glTF 2.0 exporter automatically outputs `(X = east, Y = baseY, Z = -north)`—landing **1-to-1** on the exact terrain ridges and street intersections of the live WebGL map. Check *"Replace procedural buildings with full-scene .GLB"* to swap procedural WebGL buildings for your Blender mesh.
   - **Single Custom Building `.GLB`**: Any standalone building or monument `.glb` modeled around `(0, 0, 0)` in Blender is automatically scaled and placed directly on the terrain at your active camera target for instant inspection under all 4 viewport shading modes (**EEVEE Photoreal PBR**, **Blender Material HDRI**, **Clay Cavity Maquette**, and **Architectural Blueprint**).

---

## Re-Extracting `avenues_scene_data.json`

Whenever `src/geography.js` is updated, regenerate `avenues_scene_data.json` via PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File blender\extract_scene_json.ps1
```
