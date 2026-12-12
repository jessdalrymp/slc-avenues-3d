# The Avenues · Salt Lake City 3D Historical Build (1847–2026)

**Live Interactive 3D Map:** https://jessdalrymp.github.io/slc-avenues-3d/

An interactive, zero-dependency WebGL + Blender 5.3.1 3D topographic and architectural atlas tracing the development of **Salt Lake City** and **The Avenues (Plat D)** from pioneer arrival in July 1847 to today, incorporating all **720 documented historic properties** from *The Avenues of Salt Lake City* (Karl T. Haglund, Philip F. Notarianni & Cevan J. LeSieur) and the **1872–1945 Evolution of the Avenues Trolleys**.

## Features

- **All 720 Documented Historic Avenues Houses & Sites**:
  - Every site from LeSieur's *The Avenues of Salt Lake City* (Canyon Road, A–U Streets, and 1st–11th Avenues) placed at its real Plat D street lot and street-facing orientation (`N / S / E / W`).
  - Style-accurate multi-part 3D massing: **Dutch Colonial Revival 2-pitch gambrel roofs**, **Second Empire curbed Mansard roofs**, **Queen Anne witch's-hat & onion/bell-domed turrets**, **8-sided Eastlake octagonal towers**, **Tudor & Swiss Craftsman half-timbering**, **Onderdonk/Dart cobblestone bungalow porches**, **Prairie overhanging eaves**, **Pueblo Revival & streamlined Art Moderne glass-block facades**, and **19 historic Avenues corner grocery stores**.
  - Searchable & filterable **720 Houses** directory (filter by street, architectural style group, owner, architect, builder, or keyword) plus direct 3D house pin clicking and street-level address badges.
- **Evolution of the Avenues Trolleys (1872–1945) in Live 3D**:
  1. **1872–1889 · Mule-Drawn Streetcar** (*Salt Lake Street Railway* wooden clerestory car pulled by a pair of trotting brown mules up E Street & 3rd Avenue).
  2. **1889–1915 · Early Electric Trolley** (*Salt Lake City Railroad Co.* August 1889 forest-green & cream open-platform car with cowcatcher, overhead trolley pole, and roadside wooden catenary poles).
  3. **1916–1945 · Utah Light & Traction Steel Car #607** (enclosed traction-yellow steel streetcar climbing 3rd, 6th, and 9th Avenues until retirement in 1945).
  - Click any of the three **Click to Ride 3D** buttons in the Story tab to jump to that era and track alongside the live moving streetcar.
- **5 Curated 3D Historic Walking Tours (42 Stops)**:
  1. **Pioneer Roots & Canyon Rim (1865–1900)**: Ottinger Hall, Helaman Pratt Mansard Cottage, 1865 Barton House, Neslen, Mahonri Young & C. R. Savage Pioneer Homes, Puzey Adobe, and Anderson's Stone Observation Tower.
  2. **Master Architects: Kletting & Ware (1889–1908)**: Riter House, Riter-Caithness Apartments, Evans, Beer & Dinwoodey Kletting commissions, Ellis Georgian Mansion, Read English Arts & Crafts, Beeman Mansion, and Walter Ware's own Dutch Colonial residence.
  3. **Queen Anne Turrets, Mansards & Eastlake (1881–1896)**: Culmer Mansard Tower, Cahoon, Williams, Murdoch & Johnson-Galligan Mansions, Beattie Eastlake House, Coffin Onion-Domed Mansion, and Darling Spire.
  4. **Streetcar Corner Groceries & Firehouse (1880–1909)**: Stoneman's, Peoples Market, Bennett's, Murdoch's, Engine House No. 4, Myron Jensen Market, Castleton Brothers, and Richard Tilt Stone House & Grocery.
  5. **Cobblestone, Prairie, Pueblo & Moderne (1911–1937)**: Cobble Knoll Bungalow, Tibby Pueblo Revival, Callister Curved Bay, Keyser Prairie Residence, Nelson Swiss Craftsman, Miller & Dahl Art Moderne Houses, Cannon Prairie Landmark, and Wymer Glass-Block Apartments.
  - Features orthogonal Plat D street-routed 3D walking paths, animated active-leg walker, numbered clickable 3D stop pins, and **Auto-Walk Tour** playback.
- **33 Key Historical Monuments (1847–2024)**:
  - Includes **William Bell Barton House (1865, oldest surviving home at 157 B St)**, **Anderson's Observation Tower ("Anderson's Folly", 1884–1932 at 6th Ave & A St)**, **Ottinger Hall (1900)**, **Danish Evangelical Lutheran Church (1907)**, **Cathedral of the Madeleine**, **First Presbyterian**, **18th/20th/27th Wards**, **Kearns & McCune Mansions**, **LDS & Shriners Hospitals**, **Temple Square**, **Utah State Capitol**, and the **Downtown Skyline up to Astra Tower (2024)**.
- **Ultra Photorealistic Image Quality Pipeline (SSAA + CAS + 2× Photo Super-Resolution)**:
  - All **720 book photographs** (`photos/house_000.jpg`–`house_719.jpg` and `src/photos.js`) are restored via 5×5 bilateral JPEG de-blocking, separable Lanczos-3 2× super-resolution, luminance Contrast-Adaptive Sharpening (CAS), and dynamic-range recovery, then uploaded to an `8192×4096` `16×` anisotropic WebGL atlas with 3D directional Wasatch sun/sky shading.
  - Offscreen supersampled FBO post-processing (`Ultra Photoreal (SSAA)`, `High HD (CAS + Bloom)`, `Standard Fast`) resolves the scene through 5-tap AMD FidelityFX-style Contrast-Adaptive Sharpening, dual-ring optical sun/window/streetlamp bloom, DSLR micro-contrast grading, 2.2× denser `264×244` Wasatch terrain, and multi-lobe 3D botanical trees.
- **All 720 Book Photographs Integrated Into 3D Street View**:
  - Every photograph from LeSieur's *The Avenues of Salt Lake City* (`720 / 720` sites, aligned 1-to-1 by PDF page and column coordinates) is saved under `photos/house_000.jpg`–`house_719.jpg` and embedded in `src/photos.js`.
  - **3D Street-Facing Architectural Photo Panels**: When walking the streets or zoomed in close (`distance < 34`), a `4096×4096` trilinear-mipmapped WebGL atlas renders each house's real photograph directly on its street-facing front (`N / S / E / W`), rising dynamically in its construction year (`1865–1940+`) with subtle archival sepia warmth in pre-1935 eras. Toggle anytime via **3D Photos: On/Off** in the Walk HUD or **Layers**.
  - **Live Street-Walk "Ahead" Photo Card, Hover Thumbnails & Lightbox**: As you walk down any Avenue or Lettered Street, the Walk HUD automatically previews the book photograph of the nearest standing historic house ahead of you; hovering any house shows a live canvas photo thumbnail, and clicking any house or photo opens its full historical dossier and enlarged lightbox view.
- **First-Person Street-Walk Mode (1847–2026) & True Porch Zoom**:
  - Click **Walk Streets** in the header (or **Walk Street** on any house popup card, or **Walk Corner** in the Grid Finder) to drop down to human eye height (~6.5 ft above the pavement) and stroll any Avenue or Lettered Street at **any year in the 1847–2026 timeline**.
  - Move with `W / A / S / D` or `Arrow` keys (`Shift` for brisk pace), `Scroll` wheel, on-screen walk buttons, or by clicking directly on the street pavement ahead; drag to look 360° up at turrets, gables, trolleys, and the Wasatch/downtown skyline while scrubbing or playing the timeline around you.
  - **Porch Zoom** on any clicked 3D house or monument flies directly down to front-sidewalk curb height facing the building's street-oriented front porch (`N / S / E / W`) without distance or elevation clipping.
- **Plat D Intersection Finder**:
  - Compare modern Avenues intersections with their exact 1857/1860 pioneer tree and descriptive names (`Walnut` through `Box Elder`; `Fruit`, `Garden`, `Bluff`, `Wall`, `Prospect`, `High`, `Mountain`), elevation in feet ASL, gain above downtown, and slope grade.
- **Blender EEVEE-Grade PBR Shading Modes & 3D Architectural Detailing**:
  - **4 Real-Time Blender Viewport Shading Modes** (switchable anytime from the **Shading** menu in the top 3D glass command deck):
    1. **EEVEE Photoreal PBR**: Cook-Torrance GGX microfacet specular, Schlick Fresnel, analytical brick/clapboard/shingle/asphalt micro-bump normals, directional Wasatch sun & hemisphere sky IBL, ground shadows, and warm dusk/night window & cast-iron boulevard streetlamp pools.
    2. **Blender Material HDRI**: Balanced 3-point studio HDRI dome lighting with crisp GGX material speculars and zero distance fog for close-up architectural inspection.
    3. **Clay Cavity Maquette**: Sculptural terracotta/plaster architectural clay matcap with ridge highlights and foundation/crevice cavity shading.
    4. **Architectural Blueprint**: Cyan-slate engineering blueprint with world-grid & elevation isolines and bright architectural edge rim lighting.
  - **Fine 3D Architectural Detailing (`src/blender_meshes.js`)**: Adds 3D classical/cobblestone front porch columns, front entry steps, projecting polygonal bay windows, turret spire finials, chimney pots on the 720 documented historic houses, plus ~140 heritage cast-iron Avenues & South Temple boulevard streetlamps.
- **Live glTF 2.0 (`.GLB`) Importer & Native Blender 3.6 / 4.x Pipeline**:
  - **Drag-and-Drop Live `.GLB` Importer**: Click **Blender / .GLB** in the header to drop or load any binary `.glb` exported from Blender directly into the live WebGL map (zero external libraries). Full-city exports align automatically to Salt Lake world coordinates (with an option to overlay or replace procedural buildings), while individual custom Blender house or monument `.glb` models auto-scale onto the active terrain target.
  - **Native Blender 3.6 / 4.x Scene Builder (`blender/build_avenues_3d_blender.py`)**: Reads `blender/avenues_scene_data.json` and procedurally builds `blender/slc_avenues_1847_2026.blend` + `blender/slc_avenues_3d.glb` with subdivided Wasatch/City Creek terrain, Principled BSDF materials, all **720 houses UV-mapped to `photos/house_000.jpg`–`house_719.jpg`**, 33 civic monuments, 1872–1945 streetcars, Nishita physical sky, and keyframed **1847–2026 growth animation** across frames `1–180`:
    ```powershell
    blender --background --python blender/build_avenues_3d_blender.py
    ```
    (On Windows, `blender\build_in_blender.bat` auto-detects `blender.exe`; optional flags after `--` include `--no-blend`, `--glb-out <path>`, and `--StaticYear 2026`; see `blender/README_BLENDER.md` for full details.)

## Running Locally

Open `index.html` directly in any modern browser (Chrome, Edge, Firefox, Safari) — no build step or local server required.
