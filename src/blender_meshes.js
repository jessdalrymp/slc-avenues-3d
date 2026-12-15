// ============================================================================
// Salt Lake City & The Avenues (1847-2026) - Blender 3D Meshes & GLB Pipeline
// Zero-dependency browser module attaching window.SLCBlenderMeshes:
//   1. augmentWorldWithBlenderDetails(worldData, Geo)
//      - Adds fine 3D architectural detailing onto the 720 documented LeSieur
//        historic book houses (porch columns/cobble piers, stepped entry
//        stairs, projecting octagonal bay windows, wrought-iron/copper turret
//        finials, and corbelled chimney caps with terra-cotta chimney pots),
//        all tagged with houseId so 3D raycast picking selects the house.
//      - Places ~140 heritage cast-iron boulevard streetlamps (1906 on South
//        Temple, Main & State; 1912 along 1st, 3rd, 6th, 9th Ave & B, E, I St)
//        with dark-bronze fluted posts and glowing glass globes (eraCat: 9),
//        returning streetLamps coordinates for dusk/night sidewalk lighting.
//   2. parseGLBBuffer(arrayBuffer)
//      - Standalone binary glTF 2.0 (.glb) parser, hierarchy transform
//        composer, normal solver, vertex-color/PBR-factor combiner, and
//        triangulator in pure JavaScript.
// ============================================================================

(function (global) {
  'use strict';

  var BESPOKE_BOOK_ADDRS = {
    '233 Canyon Road': 1,
    '189 First Avenue': 1,
    '205 First Avenue': 1,
    '379 First Avenue': 1,
    '107 G Street': 1,
    '222 I Street': 1,
    '187 P Street': 1,
    '30 R Street': 1
  };

  var DARK_ROOFS = [
    [0.29, 0.31, 0.35],
    [0.37, 0.29, 0.26],
    [0.26, 0.34, 0.32],
    [0.44, 0.31, 0.26],
    [0.34, 0.35, 0.38]
  ];

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function resolveBookWallColor(bh, jitter) {
    var pal = global.SLCBookPalettes && global.SLCBookPalettes[bh.id];
    if (pal && pal.length >= 9) {
      return [pal[0], pal[1], pal[2]];
    }
    if (bh.mat === 8) return [0.92, 0.91, 0.88];
    if (bh.mat === 1) return [0.85 + jitter * 0.04, 0.75 + jitter * 0.04, 0.52 + jitter * 0.04];
    if (bh.mat === 2) return [0.51 + jitter * 0.04, 0.30 + jitter * 0.03, 0.24 + jitter * 0.03];
    if (bh.mat === 3) return [0.82 + jitter * 0.04, 0.72 + jitter * 0.04, 0.57 + jitter * 0.04];
    if (bh.mat === 4) {
      return (bh.style && bh.style.indexOf('Pueblo') >= 0)
        ? [0.82, 0.67, 0.53]
        : [0.89 + jitter * 0.03, 0.84 + jitter * 0.03, 0.74 + jitter * 0.03];
    }
    if (bh.mat === 5) return [0.75 + jitter * 0.04, 0.63 + jitter * 0.04, 0.55 + jitter * 0.04];
    if (bh.mat === 6) return [0.60 + jitter * 0.05, 0.49 + jitter * 0.04, 0.37 + jitter * 0.04];
    if (bh.mat === 7) {
      var clapChoices = [
        [0.60, 0.69, 0.60],
        [0.85, 0.74, 0.49],
        [0.89, 0.86, 0.76],
        [0.57, 0.65, 0.74]
      ];
      return clapChoices[bh.id % clapChoices.length];
    }
    return [0.70 + jitter * 0.06, 0.32 + jitter * 0.04, 0.26 + jitter * 0.03];
  }

  function resolveBookRoofColor(bh) {
    var st = bh.style || '';
    if (st.indexOf('Spanish') >= 0 || st.indexOf('Mediterranean') >= 0 || st.indexOf('Mission') >= 0) {
      return [0.69, 0.33, 0.22];
    }
    var pal = global.SLCBookPalettes && global.SLCBookPalettes[bh.id];
    if (pal && pal.length >= 9) {
      return [pal[3], pal[4], pal[5]];
    }
    return DARK_ROOFS[bh.id % DARK_ROOFS.length];
  }

  function resolveBookTrimColor(bh, fallbackCol) {
    var pal = global.SLCBookPalettes && global.SLCBookPalettes[bh.id];
    if (pal && pal.length >= 9) {
      return [pal[6], pal[7], pal[8]];
    }
    return fallbackCol;
  }

  function resolveBookRoofHeight(bh) {
    if (bh.roof === 3) return 0.25;
    if (bh.roof === 4) return 0.24;
    if (bh.roof === 5) return 0.0;
    if (bh.roof === 6) return 0.31;
    if (bh.roof === 2) {
      return (bh.style && bh.style.indexOf('Prairie') >= 0) ? 0.14 : 0.21;
    }
    if (bh.roof === 0) return 0.18;
    return 0.23;
  }

  // ==========================================================================
  // 1. Procedural Blender-Grade Architectural Detailing & Heritage Streetlamps
  // ==========================================================================
  function augmentWorldWithBlenderDetails(worldData, GeoArg) {
    var Geo = GeoArg || global.SLCGeography;
    if (!worldData || !Array.isArray(worldData.buildings) || !Geo) {
      return { addedPartsCount: 0, streetLamps: [] };
    }

    // Idempotency guard (distinct from wd._blenderAugmented which callers may
    // set right before invoking augmentWorldWithBlenderDetails)
    if (worldData.__slcBlenderDetailsResult) {
      return worldData.__slcBlenderDetailsResult;
    }

    var buildings = worldData.buildings;
    var startCount = buildings.length;

    function pushDetailPart(opts) {
      // Apply the same local transform as the walls and roof.
      var owner = opts.houseId != null && Geo.BOOK_HOUSES[opts.houseId];
      var fit = owner && owner.footprint;
      if (fit && fit.east && fit.north) {
        opts.east = owner.east + (opts.east-fit.east.center)*fit.east.scale;
        opts.north = owner.north + (opts.north-fit.north.center)*fit.north.scale;
        opts.w *= fit.east.scale;
        opts.d *= fit.north.scale;
        if (owner.addr === '326 K Street' && opts.east < owner.east-0.15) {
          opts.north += 0.07;
          opts.east -= 0.005;
        }
      }
      var baseY = opts.baseY !== undefined ? opts.baseY : Geo.getTerrainY(opts.east, opts.north);
      buildings.push({
        east: opts.east,
        north: opts.north,
        baseY: baseY,
        yOffset: opts.yOffset || 0,
        w: opts.w,
        d: opts.d,
        h: opts.h,
        roofH: opts.roofH || 0,
        overhang: opts.overhang !== undefined ? opts.overhang : 0,
        shape: opts.shape || 'box',
        wallColor: opts.wallColor,
        roofColor: opts.roofColor || opts.wallColor,
        yearBuilt: opts.yearBuilt,
        yearEnd: opts.yearEnd || 9999,
        eraCat: opts.eraCat !== undefined ? opts.eraCat : 1,
        isPlatD: opts.isPlatD !== undefined ? (opts.isPlatD ? 1 : 0) : 1,
        isBookSite: opts.isBookSite ? 1 : 0,
        facade: opts.facade !== undefined ? opts.facade : 0,
        primary: 0,
        houseId: opts.houseId !== undefined ? opts.houseId : null,
        landmarkId: opts.landmarkId || null,
        lotInfo: null
      });
    }

    // ------------------------------------------------------------------------
    // A. Fine 3D Architectural Details on the 720 Documented Book Houses
    // ------------------------------------------------------------------------
    var bookHouses = Array.isArray(Geo.BOOK_HOUSES) ? Geo.BOOK_HOUSES : [];
    var creamColumnCol = [0.95, 0.93, 0.89];
    var sandstoneStepCol = [0.71, 0.60, 0.53];
    var concreteStepCol = [0.76, 0.75, 0.72];
    var cobblePierCol = [0.54, 0.51, 0.46];
    var masonryPierCol = [0.64, 0.57, 0.51];
    var copperPatinaCol = [0.33, 0.56, 0.49];
    var wroughtIronCol = [0.20, 0.21, 0.23];
    var giltBronzeTipCol = [0.78, 0.62, 0.30];
    var terraCottaPotCol = [0.76, 0.40, 0.27];
    var flueSootRimCol = [0.28, 0.21, 0.19];
    var stoneCapCol = [0.77, 0.73, 0.67];

    for (var i = 0; i < bookHouses.length; i++) {
      var bh = bookHouses[i];
      if (!bh || BESPOKE_BOOK_ADDRS[bh.addr]) continue;

      var he = bh.east;
      var hn = bh.north;
      var isEW = bh.orient === 'E' || bh.orient === 'W';
      var fx = bh.orient === 'E' ? 1 : bh.orient === 'W' ? -1 : 0;
      var fn = bh.orient === 'N' ? 1 : bh.orient === 'S' ? -1 : 0;
      var rx = isEW ? 0 : 1;
      var rn = isEW ? 1 : 0;

      var flags = bh.flags | 0;
      var isApt = (flags & 64) !== 0 || bh.stories >= 3.0;
      var isStore = (flags & 32) !== 0;
      var isDuplex = (flags & 16) !== 0;
      var hasCobble = (flags & 1) !== 0;
      var hasTwoStoryPorch = (flags & 4) !== 0;

      var baseY = Geo.getTerrainY(he, hn);
      var ls = bh.lotScale || 1.0;
      var hSeed = ((bh.id * 2654435761) >>> 0) % 997;
      var jitter = (hSeed / 997.0) - 0.5;
      var eraCat = bh.yr <= 1869 ? 0 : bh.yr <= 1906 ? 1 : bh.yr <= 1939 ? 2 : 3;
      var stepCol = hasCobble ? cobblePierCol : (bh.yr < 1908 ? sandstoneStepCol : concreteStepCol);

      // Corner Stores & Historic Apartments get a crisp street-facing entry stoop
      if (isApt || isStore) {
        var entryDist = isApt
          ? ((isEW ? 0.96 * Math.max(0.82, ls) : 0.68) * 0.5 + 0.055)
          : (0.72 * 0.5 + 0.055);
        pushDetailPart({
          east: he + fx * entryDist,
          north: hn + fn * entryDist,
          baseY: baseY,
          yOffset: 0,
          w: isEW ? 0.11 : 0.24,
          d: isEW ? 0.24 : 0.11,
          h: 0.055,
          shape: 'box',
          wallColor: stepCol,
          roofColor: stepCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: 0,
          houseId: bh.id
        });
        continue;
      }

      var frontSpan = (isDuplex ? 0.68 : (0.54 + (hSeed % 11) * 0.01)) * ls;
      var depthSpan = 0.66 + (hSeed % 9) * 0.012;
      var h = 0.15 + bh.stories * 0.165;
      var roofH = resolveBookRoofHeight(bh);
      var wallCol = resolveBookWallColor(bh, jitter);
      var roofCol = resolveBookRoofColor(bh);
      var sideSign = (bh.id % 2 === 0) ? 1 : -1;

      // 1) 3D Front Porch Columns / Cobble Piers + Stepped Front Entry Stairs
      if (bh.roof !== 5) {
        var pDepth = 0.21;
        var pSpan = frontSpan * (bh.roof === 2 ? 0.88 : 0.74);
        var pH = hasTwoStoryPorch ? Math.min(h * 0.92, 0.44) : 0.21;

        // Street-facing edge beneath overhanging porch eave
        var pFrontEdge = depthSpan * 0.5 + pDepth * 0.94;
        var isHeavyPier = (flags & 16) !== 0 || hasCobble;
        var colSize = isHeavyPier ? 0.058 : 0.038;
        var trimCol = resolveBookTrimColor(bh, creamColumnCol);
        var colColor = hasCobble ? cobblePierCol : ((flags & 16) !== 0 ? masonryPierCol : trimCol);
        var isTurnedClassical = !isHeavyPier && (
          bh.yr <= 1904 ||
          bh.styleGroup === 'Classical & Colonial' ||
          bh.styleGroup === 'Victorian & Queen Anne'
        );
        var colShape = isTurnedClassical ? 'cylinder' : 'box';
        var colOverhang = colShape === 'box' ? 0.011 : 0.005;

        var numCols = (pSpan >= 0.45 || isDuplex || bh.stories >= 2.0) ? 3 : 2;
        var halfColSpan = Math.max(0.12, pSpan * 0.45 - colSize * 0.35);

        for (var ci = 0; ci < numCols; ci++) {
          var latT = numCols === 2 ? (ci === 0 ? -1 : 1) : (ci - 1);
          var latOffset = latT * halfColSpan;
          pushDetailPart({
            east: he + fx * pFrontEdge + rx * latOffset,
            north: hn + fn * pFrontEdge + rn * latOffset,
            baseY: baseY,
            yOffset: 0.055,
            w: colSize,
            d: colSize,
            h: pH,
            overhang: colOverhang,
            shape: colShape,
            wallColor: colColor,
            roofColor: creamColumnCol,
            yearBuilt: bh.yr,
            eraCat: eraCat,
            isPlatD: 1,
            isBookSite: 1,
            facade: 0,
            houseId: bh.id
          });
        }

        // Stepped Stone / Concrete Front Entry Stair Block leading toward sidewalk
        var stairLateral = (numCols === 3 && !isDuplex) ? (halfColSpan * 0.5 * (-sideSign)) : 0.0;
        var stepSpan = Math.min(0.22, Math.max(0.14, pSpan * 0.36));

        // Lower broad sidewalk-level tread (yOffset: 0 anchors foundation into slope)
        var lowerDist = pFrontEdge + 0.068;
        pushDetailPart({
          east: he + fx * lowerDist + rx * stairLateral,
          north: hn + fn * lowerDist + rn * stairLateral,
          baseY: baseY,
          yOffset: 0,
          w: isEW ? 0.125 : stepSpan,
          d: isEW ? stepSpan : 0.125,
          h: 0.038,
          shape: 'box',
          wallColor: stepCol,
          roofColor: stepCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: 0,
          houseId: bh.id
        });

        // Upper riser tread stepping onto the porch deck
        var upperDist = pFrontEdge + 0.038;
        pushDetailPart({
          east: he + fx * upperDist + rx * stairLateral,
          north: hn + fn * upperDist + rn * stairLateral,
          baseY: baseY,
          yOffset: 0.036,
          w: isEW ? 0.072 : stepSpan * 0.88,
          d: isEW ? stepSpan * 0.88 : 0.072,
          h: 0.032,
          shape: 'box',
          wallColor: stepCol,
          roofColor: stepCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: 0,
          houseId: bh.id
        });
      } else {
        // Flat-roofed Pueblo Revival / Art Moderne front entry terrace step
        var modStepDist = depthSpan * 0.5 + 0.055;
        pushDetailPart({
          east: he + fx * modStepDist,
          north: hn + fn * modStepDist,
          baseY: baseY,
          yOffset: 0,
          w: isEW ? 0.11 : 0.21,
          d: isEW ? 0.21 : 0.11,
          h: 0.052,
          shape: 'box',
          wallColor: concreteStepCol,
          roofColor: concreteStepCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: 0,
          houseId: bh.id
        });
      }

      // 2) Projecting Octagonal Bay Windows, Turret Spire Finials & Chimney Pots
      if (bh.stories >= 1.8 || bh.turret > 0) {
        // a) Projecting polygonal / octagonal bay window on parlor/dining flank
        //    Placed opposite any corner turret and forward of the rear chimney
        var baySide = (bh.turret > 0 && bh.turret !== 3) ? -sideSign : sideSign;
        var bayForward = (bh.turret > 0 && bh.turret !== 3) ? (depthSpan * 0.20) : (depthSpan * 0.14);
        var bayLateral = frontSpan * 0.49;
        var baySize = 0.185 * Math.max(0.86, Math.min(1.16, ls));
        var bayH = Math.min(h * 0.86, 0.43);
        var bayRoofCol = (bh.yr <= 1904 && (bh.id % 4 === 0)) ? copperPatinaCol : roofCol;

        pushDetailPart({
          east: he + fx * bayForward + rx * baySide * bayLateral,
          north: hn + fn * bayForward + rn * baySide * bayLateral,
          baseY: baseY,
          yOffset: 0.075,
          w: baySize,
          d: baySize,
          h: bayH,
          roofH: 0.072,
          overhang: 0.022,
          shape: 'octagon',
          wallColor: wallCol,
          roofColor: bayRoofCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: bh.yr <= 1906 ? 2 : 1,
          houseId: bh.id
        });

        // b) Wrought-iron / verdigris copper spire finial atop Queen Anne / Eastlake / Mansard turrets
        if (bh.turret > 0) {
          var th = h + 0.13;
          var finE, finN, finYOffset;
          if (bh.turret === 3) {
            finE = he + fx * (depthSpan * 0.42);
            finN = hn + fn * (depthSpan * 0.42);
            finYOffset = 0.075 + th + 0.275;
          } else {
            finE = he + fx * (depthSpan * 0.38) + rx * sideSign * (frontSpan * 0.40);
            finN = hn + fn * (depthSpan * 0.38) + rn * sideSign * (frontSpan * 0.40);
            finYOffset = (bh.turret === 2) ? (0.075 + th + 0.285) : (0.075 + th + 0.255);
          }
          var useCopper = (bh.id % 2 === 0) || bh.addr === '1037 First Avenue';
          // h: 0.06 + roofH: 0.08 => total 0.14 height with true pyramid apex in renderer.js
          pushDetailPart({
            east: finE,
            north: finN,
            baseY: baseY,
            yOffset: finYOffset,
            w: 0.03,
            d: 0.03,
            h: 0.06,
            roofH: 0.08,
            overhang: 0.006,
            shape: 'pyramid',
            wallColor: useCopper ? copperPatinaCol : wroughtIronCol,
            roofColor: useCopper ? copperPatinaCol : giltBronzeTipCol,
            yearBuilt: bh.yr,
            eraCat: eraCat,
            isPlatD: 1,
            isBookSite: 1,
            facade: 0,
            houseId: bh.id
          });
        }

        // c) Corbelled stone chimney cap & fired terra-cotta chimney pots
        var chimE = he - fx * 0.08 - rx * sideSign * (frontSpan * 0.34);
        var chimN = hn - fn * 0.08 - rn * sideSign * (frontSpan * 0.34);
        var chimTop = 0.075 + h + roofH + 0.13;

        pushDetailPart({
          east: chimE,
          north: chimN,
          baseY: baseY,
          yOffset: chimTop - 0.016,
          w: 0.112,
          d: 0.112,
          h: 0.020,
          shape: 'box',
          wallColor: stoneCapCol,
          roofColor: stoneCapCol,
          yearBuilt: bh.yr,
          eraCat: eraCat,
          isPlatD: 1,
          isBookSite: 1,
          facade: 0,
          houseId: bh.id
        });

        var twinPots = bh.stories >= 2.0 || bh.turret > 0;
        if (twinPots) {
          for (var pi = -1; pi <= 1; pi += 2) {
            pushDetailPart({
              east: chimE + fx * (pi * 0.022),
              north: chimN + fn * (pi * 0.022),
              baseY: baseY,
              yOffset: chimTop + 0.002,
              w: 0.030,
              d: 0.030,
              h: 0.056,
              shape: 'octagon',
              wallColor: terraCottaPotCol,
              roofColor: flueSootRimCol,
              yearBuilt: bh.yr,
              eraCat: eraCat,
              isPlatD: 1,
              isBookSite: 1,
              facade: 0,
              houseId: bh.id
            });
          }
        } else {
          pushDetailPart({
            east: chimE,
            north: chimN,
            baseY: baseY,
            yOffset: chimTop + 0.002,
            w: 0.034,
            d: 0.034,
            h: 0.058,
            shape: 'octagon',
            wallColor: terraCottaPotCol,
            roofColor: flueSootRimCol,
            yearBuilt: bh.yr,
            eraCat: eraCat,
            isPlatD: 1,
            isBookSite: 1,
            facade: 0,
            houseId: bh.id
          });
        }
      }
    }

    // ------------------------------------------------------------------------
    // B. ~140 Historic Cast-Iron Avenues & Downtown Boulevard Streetlamps
    // ------------------------------------------------------------------------
    var streetLamps = [];
    var bronzeBaseCol = [0.16, 0.18, 0.17];
    var bronzePostCol = [0.19, 0.22, 0.20];
    var warmLanternGlassCol = [1.0, 0.89, 0.56];
    var warmLanternCrestCol = [1.0, 0.95, 0.74];

    function isNearExistingLamp(e, n, minDist) {
      var minSq = minDist * minDist;
      for (var k = 0; k < streetLamps.length; k++) {
        var de = streetLamps[k].east - e;
        var dn = streetLamps[k].north - n;
        if (de * de + dn * dn < minSq) return true;
      }
      return false;
    }

    function addStreetLamp(east, north, yearBuilt, isPlatD) {
      if (Geo.isInsideCanyon && Geo.isInsideCanyon(east, north)) return;
      if (Geo.isInsideCemetery && Geo.isInsideCemetery(east, north)) return;
      if (isNearExistingLamp(east, north, 0.85)) return;

      var groundY = Geo.getTerrainY(east, north);
      var lampLightY = groundY + 0.295;

      // Moulded octagonal cast-iron curb base
      pushDetailPart({
        east: east,
        north: north,
        baseY: groundY,
        yOffset: 0,
        w: 0.056,
        d: 0.056,
        h: 0.052,
        shape: 'octagon',
        wallColor: bronzeBaseCol,
        roofColor: bronzeBaseCol,
        yearBuilt: yearBuilt,
        eraCat: 2,
        isPlatD: isPlatD ? 1 : 0,
        isBookSite: 0,
        facade: 0
      });

      // Slender fluted dark-bronze cast-iron standard post
      pushDetailPart({
        east: east,
        north: north,
        baseY: groundY,
        yOffset: 0.050,
        w: 0.028,
        d: 0.028,
        h: 0.215,
        shape: 'octagon',
        wallColor: bronzePostCol,
        roofColor: bronzePostCol,
        yearBuilt: yearBuilt,
        eraCat: 2,
        isPlatD: isPlatD ? 1 : 0,
        isBookSite: 0,
        facade: 0
      });

      // Glowing heritage glass acorn lantern globe (eraCat: 9 self-illuminates)
      pushDetailPart({
        east: east,
        north: north,
        baseY: groundY,
        yOffset: 0.262,
        w: 0.054,
        d: 0.054,
        h: 0.058,
        roofH: 0.032,
        overhang: 0.005,
        shape: 'octagon',
        wallColor: warmLanternGlassCol,
        roofColor: warmLanternCrestCol,
        yearBuilt: yearBuilt,
        eraCat: 9,
        isPlatD: isPlatD ? 1 : 0,
        isBookSite: 0,
        facade: 0
      });

      streetLamps.push({
        east: east,
        north: north,
        y: lampLightY,
        yearBuilt: yearBuilt
      });
    }

    // 1) 1906 Heritage Downtown & Brigham Street (South Temple) Boulevard Lamps
    // Main Street (east = 0.0, width = 0.88 => curb at +/- 0.49)
    var mainNorthStops = [-19.2, -16.7, -13.2, -10.2, -6.8, -4.4, -1.3, 1.3, 4.4, 6.9, 10.2, 13.4, 17.2, 20.2];
    for (var mi = 0; mi < mainNorthStops.length; mi++) {
      var mSide = (mi % 2 === 0) ? -0.49 : 0.49;
      addStreetLamp(0.0 + mSide, mainNorthStops[mi], 1906, 0);
    }

    // State Street (east = 7.92, width = 0.88 => curb at 7.92 +/- 0.49) up to Capitol Hill
    var stateNorthStops = [-19.2, -16.7, -13.2, -10.2, -6.8, -4.4, -1.3, 1.4, 4.4, 6.9, 10.2, 13.4, 17.2, 20.8, 23.6];
    for (var si = 0; si < stateNorthStops.length; si++) {
      var sSide = (si % 2 === 0) ? 0.49 : -0.49;
      addStreetLamp(7.92 + sSide, stateNorthStops[si], 1906, 0);
    }

    // South Temple (north = 0.0, width = 0.95 => curb at +/- 0.52): Temple Sq to Virginia St
    var stDowntownEast = [-12.5, -9.2, -6.2, -2.6, 2.4, 5.6, 10.4, 14.2];
    for (var sdi = 0; sdi < stDowntownEast.length; sdi++) {
      var sdCurb = (sdi % 2 === 0) ? 0.52 : -0.52;
      addStreetLamp(stDowntownEast[sdi], sdCurb, 1906, 0);
    }
    for (var blkST = 0; blkST < 21; blkST++) {
      var stE = Geo.letterEast(blkST) + 2.0625;
      var stCurb = (blkST % 2 === 0) ? 0.52 : -0.52;
      addStreetLamp(stE, stCurb, 1906, 1);
    }

    // 2) 1912 Avenues Trolley Boulevards (1st, 3rd, 6th, 9th Ave) & B / E / I Streets
    // 1st Avenue (north = 4.125, width = 0.48 => curb at +/- 0.29), A St to U St
    for (var b1 = 0; b1 < 20; b1++) {
      var e1 = Geo.letterEast(b1) + 2.0625;
      var c1 = (b1 % 2 === 0) ? -0.29 : 0.29;
      addStreetLamp(e1, Geo.avenueNorth(1) + c1, 1912, 1);
    }

    // 3rd Avenue Boulevard (north = 12.375, width = 0.68 => curb at +/- 0.38), A St to Virginia St
    for (var b3 = 0; b3 < 21; b3++) {
      var e3 = Geo.letterEast(b3) + 2.0625;
      var c3 = (b3 % 2 === 0) ? 0.38 : -0.38;
      addStreetLamp(e3, Geo.avenueNorth(3) + c3, 1912, 1);
    }

    // 6th Avenue Boulevard (north = 24.75, width = 0.68 => curb at +/- 0.38), A St to N St (west of Cemetery)
    for (var b6 = 0; b6 < 13; b6++) {
      var e6 = Geo.letterEast(b6) + 2.0625;
      var c6 = (b6 % 2 === 0) ? -0.38 : 0.38;
      addStreetLamp(e6, Geo.avenueNorth(6) + c6, 1912, 1);
    }

    // 9th Avenue Boulevard (north = 37.125, width = 0.68 => curb at +/- 0.38), B St to L St
    for (var b9 = 1; b9 < 11; b9++) {
      var e9 = Geo.letterEast(b9) + 2.0625;
      var c9 = (b9 % 2 === 0) ? 0.38 : -0.38;
      addStreetLamp(e9, Geo.avenueNorth(9) + c9, 1912, 1);
    }

    // B Street (letterIdx = 1, east = 22.125, width = 0.58 => curb at +/- 0.33), S Temple to 10th Ave
    for (var ab = 0; ab < 10; ab++) {
      var nb = Geo.avenueNorth(ab) + 2.0625;
      var cb = (ab % 2 === 0) ? 0.33 : -0.33;
      addStreetLamp(Geo.letterEast(1) + cb, nb, 1912, 1);
    }

    // E Street Trolley Climb (letterIdx = 4, east = 34.5, width = 0.58 => curb at +/- 0.33), S Temple to 11th Ave
    for (var ae = 0; ae < 11; ae++) {
      var ne = Geo.avenueNorth(ae) + 2.0625;
      var ce = (ae % 2 === 0) ? -0.33 : 0.33;
      addStreetLamp(Geo.letterEast(4) + ce, ne, 1912, 1);
    }

    // I Street Boulevard (letterIdx = 8, east = 51.0, width = 0.58 => curb at +/- 0.33), S Temple to 11th Ave
    for (var ai = 0; ai < 11; ai++) {
      var ni = Geo.avenueNorth(ai) + 2.0625;
      var ci2 = (ai % 2 === 0) ? 0.33 : -0.33;
      addStreetLamp(Geo.letterEast(8) + ci2, ni, 1912, 1);
    }

    var result = {
      addedPartsCount: buildings.length - startCount,
      streetLamps: streetLamps
    };
    worldData.streetLamps = streetLamps;
    worldData.__slcBlenderDetailsResult = result;
    return result;
  }

  // ==========================================================================
  // 2. Standalone Binary glTF 2.0 (.glb) Parser, Transform Composer & Triangulator
  // ==========================================================================
  var GLB_MAGIC = 0x46546C67;      // 'glTF'
  var CHUNK_JSON = 0x4E4F534A;     // 'JSON'
  var CHUNK_BIN = 0x004E4942;      // 'BIN\0'

  var TYPE_COMPONENT_COUNTS = {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT2: 4,
    MAT3: 9,
    MAT4: 16
  };

  function componentByteSize(componentType) {
    switch (componentType) {
      case 5120: // BYTE
      case 5121: // UNSIGNED_BYTE
        return 1;
      case 5122: // SHORT
      case 5123: // UNSIGNED_SHORT
        return 2;
      case 5125: // UNSIGNED_INT
      case 5126: // FLOAT
        return 4;
      default:
        throw new Error('Unsupported glTF accessor componentType: ' + componentType);
    }
  }

  function decodeUtf8Bytes(uint8) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(uint8);
    }
    var out = '';
    var i = 0;
    var len = uint8.length;
    while (i < len) {
      var c = uint8[i++];
      if (c < 0x80) {
        out += String.fromCharCode(c);
      } else if ((c & 0xE0) === 0xC0 && i < len) {
        out += String.fromCharCode(((c & 0x1F) << 6) | (uint8[i++] & 0x3F));
      } else if ((c & 0xF0) === 0xE0 && i + 1 < len) {
        var c2 = uint8[i++];
        var c3 = uint8[i++];
        out += String.fromCharCode(((c & 0x0F) << 12) | ((c2 & 0x3F) << 6) | (c3 & 0x3F));
      } else if (i + 2 < len) {
        var u2 = uint8[i++];
        var u3 = uint8[i++];
        var u4 = uint8[i++];
        var cp = (((c & 0x07) << 18) | ((u2 & 0x3F) << 12) | ((u3 & 0x3F) << 6) | (u4 & 0x3F)) - 0x10000;
        out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      }
    }
    return out;
  }

  function decodeBase64DataUri(uri) {
    var commaIdx = uri.indexOf(',');
    if (commaIdx < 0 || typeof atob !== 'function') return null;
    var raw = atob(uri.slice(commaIdx + 1));
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) {
      bytes[i] = raw.charCodeAt(i);
    }
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  function mat4Identity() {
    return new Float64Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  function mat4Multiply(a, b) {
    var out = new Float64Array(16);
    for (var c = 0; c < 4; c++) {
      var bc0 = b[c * 4 + 0];
      var bc1 = b[c * 4 + 1];
      var bc2 = b[c * 4 + 2];
      var bc3 = b[c * 4 + 3];
      out[c * 4 + 0] = a[0] * bc0 + a[4] * bc1 + a[8] * bc2 + a[12] * bc3;
      out[c * 4 + 1] = a[1] * bc0 + a[5] * bc1 + a[9] * bc2 + a[13] * bc3;
      out[c * 4 + 2] = a[2] * bc0 + a[6] * bc1 + a[10] * bc2 + a[14] * bc3;
      out[c * 4 + 3] = a[3] * bc0 + a[7] * bc1 + a[11] * bc2 + a[15] * bc3;
    }
    return out;
  }

  function mat4FromNode(node) {
    if (Array.isArray(node.matrix) && node.matrix.length === 16) {
      return new Float64Array(node.matrix);
    }
    var t = Array.isArray(node.translation) ? node.translation : [0, 0, 0];
    var r = Array.isArray(node.rotation) ? node.rotation : [0, 0, 0, 1];
    var s = Array.isArray(node.scale) ? node.scale : [1, 1, 1];

    var qx = Number(r[0]) || 0;
    var qy = Number(r[1]) || 0;
    var qz = Number(r[2]) || 0;
    var qw = r[3] !== undefined ? Number(r[3]) : 1;
    var qLen = Math.hypot(qx, qy, qz, qw);
    if (qLen > 1e-12) {
      qx /= qLen; qy /= qLen; qz /= qLen; qw /= qLen;
    } else {
      qx = 0; qy = 0; qz = 0; qw = 1;
    }

    var sx = s[0] !== undefined ? Number(s[0]) : 1;
    var sy = s[1] !== undefined ? Number(s[1]) : 1;
    var sz = s[2] !== undefined ? Number(s[2]) : 1;

    var x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
    var xx = qx * x2, xy = qx * y2, xz = qx * z2;
    var yy = qy * y2, yz = qy * z2, zz = qz * z2;
    var wx = qw * x2, wy = qw * y2, wz = qw * z2;

    var out = new Float64Array(16);
    out[0] = (1 - (yy + zz)) * sx;
    out[1] = (xy + wz) * sx;
    out[2] = (xz - wy) * sx;
    out[3] = 0;

    out[4] = (xy - wz) * sy;
    out[5] = (1 - (xx + zz)) * sy;
    out[6] = (yz + wx) * sy;
    out[7] = 0;

    out[8] = (xz + wy) * sz;
    out[9] = (yz - wx) * sz;
    out[10] = (1 - (xx + yy)) * sz;
    out[11] = 0;

    out[12] = Number(t[0]) || 0;
    out[13] = Number(t[1]) || 0;
    out[14] = Number(t[2]) || 0;
    out[15] = 1;
    return out;
  }

  function readComponentValue(dv, bytePos, componentType, normalized) {
    var v;
    switch (componentType) {
      case 5126: // FLOAT
        return dv.getFloat32(bytePos, true);
      case 5121: // UNSIGNED_BYTE
        v = dv.getUint8(bytePos);
        return normalized ? (v / 255.0) : v;
      case 5123: // UNSIGNED_SHORT
        v = dv.getUint16(bytePos, true);
        return normalized ? (v / 65535.0) : v;
      case 5125: // UNSIGNED_INT
        v = dv.getUint32(bytePos, true);
        return normalized ? (v / 4294967295.0) : v;
      case 5120: // BYTE
        v = dv.getInt8(bytePos);
        return normalized ? Math.max(-1.0, v / 127.0) : v;
      case 5122: // SHORT
        v = dv.getInt16(bytePos, true);
        return normalized ? Math.max(-1.0, v / 32767.0) : v;
      default:
        return 0;
    }
  }

  function parseGLBBuffer(inputBuffer) {
    if (!inputBuffer) {
      throw new Error('GLB Loader: Expected a non-empty ArrayBuffer.');
    }

    var buf, baseOffset, byteLength;
    if (inputBuffer instanceof ArrayBuffer) {
      buf = inputBuffer;
      baseOffset = 0;
      byteLength = inputBuffer.byteLength;
    } else if (ArrayBuffer.isView(inputBuffer)) {
      buf = inputBuffer.buffer;
      baseOffset = inputBuffer.byteOffset;
      byteLength = inputBuffer.byteLength;
    } else {
      throw new Error('GLB Loader: Input must be an ArrayBuffer or TypedArray view.');
    }

    if (byteLength < 20) {
      throw new Error('GLB Loader: Buffer too small to be a valid glTF 2.0 .glb file (' + byteLength + ' bytes).');
    }

    var headerDv = new DataView(buf, baseOffset, byteLength);
    var magic = headerDv.getUint32(0, true);
    if (magic !== GLB_MAGIC) {
      throw new Error('GLB Loader: Invalid magic header 0x' + magic.toString(16) + ' (expected glTF 0x46546c67).');
    }

    var version = headerDv.getUint32(4, true);
    if (version !== 2) {
      throw new Error('GLB Loader: Unsupported glTF binary version ' + version + ' (expected version 2).');
    }

    var declaredLen = headerDv.getUint32(8, true);
    var totalLen = Math.min(byteLength, declaredLen > 0 ? declaredLen : byteLength);

    var gltf = null;
    var binChunkView = null;
    var offset = 12;

    while (offset + 8 <= totalLen) {
      var chunkLen = headerDv.getUint32(offset, true);
      var chunkType = headerDv.getUint32(offset + 4, true);
      var payloadStart = offset + 8;
      if (payloadStart + chunkLen > byteLength) {
        throw new Error('GLB Loader: Truncated chunk payload at byte ' + offset + '.');
      }

      if (chunkType === CHUNK_JSON && !gltf) {
        var jsonBytes = new Uint8Array(buf, baseOffset + payloadStart, chunkLen);
        var jsonText = decodeUtf8Bytes(jsonBytes).replace(/\0+$/, '');
        gltf = JSON.parse(jsonText);
      } else if (chunkType === CHUNK_BIN && !binChunkView) {
        binChunkView = new DataView(buf, baseOffset + payloadStart, chunkLen);
      }

      offset = payloadStart + chunkLen;
    }

    if (!gltf || typeof gltf !== 'object') {
      throw new Error('GLB Loader: Missing JSON chunk (0x4E4F534A) in .glb file.');
    }

    // Resolve buffer DataViews (chunk 0 BIN + optional base64 data URIs)
    var bufferDataViews = [];
    var buffersList = Array.isArray(gltf.buffers) ? gltf.buffers : [];
    for (var bi = 0; bi < Math.max(1, buffersList.length); bi++) {
      var bDef = buffersList[bi];
      if (bi === 0 && binChunkView && (!bDef || !bDef.uri)) {
        bufferDataViews[bi] = binChunkView;
      } else if (bDef && typeof bDef.uri === 'string' && bDef.uri.indexOf('data:') === 0) {
        bufferDataViews[bi] = decodeBase64DataUri(bDef.uri);
      } else {
        bufferDataViews[bi] = bi === 0 ? binChunkView : null;
      }
    }

    var accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
    var bufferViews = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];
    var meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
    var materials = Array.isArray(gltf.materials) ? gltf.materials : [];
    var nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];

    var accessorCache = new Array(accessors.length);

    function readAccessorArray(accIdx, forceNormalizeInt) {
      if (accIdx === undefined || accIdx === null || accIdx < 0 || accIdx >= accessors.length) {
        return null;
      }
      var cacheKey = forceNormalizeInt ? 'norm' : 'raw';
      if (accessorCache[accIdx] && accessorCache[accIdx][cacheKey]) {
        return accessorCache[accIdx][cacheKey];
      }

      var acc = accessors[accIdx];
      var numComps = TYPE_COMPONENT_COUNTS[acc.type];
      if (!numComps) {
        throw new Error('GLB Loader: Unknown accessor type ' + acc.type);
      }
      var count = acc.count | 0;
      var compType = acc.componentType;
      var compSize = componentByteSize(compType);
      var elemSize = compSize * numComps;
      var isNorm = !!acc.normalized || (!!forceNormalizeInt && compType !== 5126);

      var isIndexScalar = !isNorm && numComps === 1 && (compType === 5121 || compType === 5123 || compType === 5125);
      var out = isIndexScalar ? new Uint32Array(count) : new Float32Array(count * numComps);

      if (acc.bufferView !== undefined && acc.bufferView !== null) {
        var bv = bufferViews[acc.bufferView];
        if (!bv) {
          throw new Error('GLB Loader: Invalid bufferView index ' + acc.bufferView);
        }
        var dv = bufferDataViews[bv.buffer || 0];
        if (!dv) {
          throw new Error('GLB Loader: Missing BIN chunk data for bufferView ' + acc.bufferView);
        }

        var startByte = (bv.byteOffset || 0) + (acc.byteOffset || 0);
        var stride = (bv.byteStride && bv.byteStride > 0) ? bv.byteStride : elemSize;

        if (startByte + (count > 0 ? (count - 1) * stride + elemSize : 0) > dv.byteLength) {
          throw new Error('GLB Loader: Accessor ' + accIdx + ' exceeds binary buffer bounds.');
        }

        for (var i = 0; i < count; i++) {
          var itemByte = startByte + i * stride;
          for (var c = 0; c < numComps; c++) {
            out[i * numComps + c] = readComponentValue(dv, itemByte + c * compSize, compType, isNorm);
          }
        }
      }

      // Optional glTF 2.0 sparse accessor patch support
      if (acc.sparse && acc.sparse.count > 0 && acc.sparse.indices && acc.sparse.values) {
        var spCount = acc.sparse.count | 0;
        var idxInfo = acc.sparse.indices;
        var valInfo = acc.sparse.values;
        var idxBv = bufferViews[idxInfo.bufferView];
        var valBv = bufferViews[valInfo.bufferView];
        var idxDv = idxBv ? bufferDataViews[idxBv.buffer || 0] : null;
        var valDv = valBv ? bufferDataViews[valBv.buffer || 0] : null;
        if (idxDv && valDv) {
          var idxCompSize = componentByteSize(idxInfo.componentType);
          var idxStart = (idxBv.byteOffset || 0) + (idxInfo.byteOffset || 0);
          var valStart = (valBv.byteOffset || 0) + (valInfo.byteOffset || 0);
          var valStride = (valBv.byteStride && valBv.byteStride > 0) ? valBv.byteStride : elemSize;
          for (var s = 0; s < spCount; s++) {
            var targetIdx = readComponentValue(idxDv, idxStart + s * idxCompSize, idxInfo.componentType, false) | 0;
            if (targetIdx >= 0 && targetIdx < count) {
              var vByte = valStart + s * valStride;
              for (var sc = 0; sc < numComps; sc++) {
                out[targetIdx * numComps + sc] = readComponentValue(valDv, vByte + sc * compSize, compType, isNorm);
              }
            }
          }
        }
      }

      if (!accessorCache[accIdx]) accessorCache[accIdx] = {};
      accessorCache[accIdx][cacheKey] = {
        data: out,
        count: count,
        numComps: numComps
      };
      return accessorCache[accIdx][cacheKey];
    }

    // Dynamic Float32 output collectors (grow cleanly without intermediate objects)
    var capVerts = 16384;
    var outPos = new Float32Array(capVerts * 3);
    var outNrm = new Float32Array(capVerts * 3);
    var outCol = new Float32Array(capVerts * 3);
    var vertCount = 0;

    var minX = Infinity, maxX = -Infinity;
    var minY = Infinity, maxY = -Infinity;
    var minZ = Infinity, maxZ = -Infinity;

    function ensureVertices(extraVerts) {
      if (vertCount + extraVerts <= capVerts) return;
      while (capVerts < vertCount + extraVerts) capVerts *= 2;
      var np = new Float32Array(capVerts * 3);
      var nn = new Float32Array(capVerts * 3);
      var nc = new Float32Array(capVerts * 3);
      np.set(outPos.subarray(0, vertCount * 3));
      nn.set(outNrm.subarray(0, vertCount * 3));
      nc.set(outCol.subarray(0, vertCount * 3));
      outPos = np;
      outNrm = nn;
      outCol = nc;
    }

    function resolveMaterialColor(matIndex, hasVertexColor) {
      if (matIndex !== undefined && matIndex !== null && materials[matIndex]) {
        var mat = materials[matIndex];
        if (mat.pbrMetallicRoughness && Array.isArray(mat.pbrMetallicRoughness.baseColorFactor)) {
          var bcf = mat.pbrMetallicRoughness.baseColorFactor;
          return [
            bcf[0] !== undefined ? Number(bcf[0]) : 1.0,
            bcf[1] !== undefined ? Number(bcf[1]) : 1.0,
            bcf[2] !== undefined ? Number(bcf[2]) : 1.0
          ];
        }
        if (
          mat.extensions &&
          mat.extensions.KHR_materials_pbrSpecularGlossiness &&
          Array.isArray(mat.extensions.KHR_materials_pbrSpecularGlossiness.diffuseFactor)
        ) {
          var df = mat.extensions.KHR_materials_pbrSpecularGlossiness.diffuseFactor;
          return [
            df[0] !== undefined ? Number(df[0]) : 1.0,
            df[1] !== undefined ? Number(df[1]) : 1.0,
            df[2] !== undefined ? Number(df[2]) : 1.0
          ];
        }
        return [1.0, 1.0, 1.0];
      }
      return hasVertexColor ? [1.0, 1.0, 1.0] : [0.88, 0.87, 0.84];
    }

    var meshInstanceCount = 0;
    var visitedNodeCount = 0;

    function extractMeshInstance(mesh, worldMat) {
      if (!mesh || !Array.isArray(mesh.primitives)) return;
      meshInstanceCount++;

      // Upper-left 3x3 cofactor matrix for exact inverse-transpose normal transform
      var a00 = worldMat[0], a10 = worldMat[1], a20 = worldMat[2];
      var a01 = worldMat[4], a11 = worldMat[5], a21 = worldMat[6];
      var a02 = worldMat[8], a12 = worldMat[9], a22 = worldMat[10];
      var tx = worldMat[12], ty = worldMat[13], tz = worldMat[14];

      var c00 = a11 * a22 - a12 * a21;
      var c01 = a12 * a20 - a10 * a22;
      var c02 = a10 * a21 - a11 * a20;
      var c10 = a02 * a21 - a01 * a22;
      var c11 = a00 * a22 - a02 * a20;
      var c12 = a01 * a20 - a00 * a21;
      var c20 = a01 * a12 - a02 * a11;
      var c21 = a02 * a10 - a00 * a12;
      var c22 = a00 * a11 - a01 * a10;

      var det = a00 * c00 + a01 * c01 + a02 * c02;
      var flipWinding = det < 0;
      var nSign = det < 0 ? -1.0 : 1.0;

      var n00 = c00 * nSign, n01 = c01 * nSign, n02 = c02 * nSign;
      var n10 = c10 * nSign, n11 = c11 * nSign, n12 = c12 * nSign;
      var n20 = c20 * nSign, n21 = c21 * nSign, n22 = c22 * nSign;

      for (var pi = 0; pi < mesh.primitives.length; pi++) {
        var prim = mesh.primitives[pi];
        if (!prim || !prim.attributes || prim.attributes.POSITION === undefined) continue;

        var mode = prim.mode !== undefined ? prim.mode : 4; // Default 4 = TRIANGLES
        if (mode !== 4 && mode !== 5 && mode !== 6) continue;

        var posAcc = readAccessorArray(prim.attributes.POSITION, false);
        if (!posAcc || posAcc.count === 0 || posAcc.numComps < 3) continue;

        var nrmAcc = prim.attributes.NORMAL !== undefined
          ? readAccessorArray(prim.attributes.NORMAL, false)
          : null;
        if (nrmAcc && nrmAcc.numComps < 3) nrmAcc = null;

        var colAcc = prim.attributes.COLOR_0 !== undefined
          ? readAccessorArray(prim.attributes.COLOR_0, true)
          : null;
        if (colAcc && colAcc.numComps < 3) colAcc = null;

        var idxAcc = prim.indices !== undefined
          ? readAccessorArray(prim.indices, false)
          : null;

        var matFactor = resolveMaterialColor(prim.material, !!colAcc);
        var mfR = matFactor[0], mfG = matFactor[1], mfB = matFactor[2];

        var elemCount = idxAcc ? idxAcc.count : posAcc.count;
        var triCount = 0;
        if (mode === 4) {
          triCount = Math.floor(elemCount / 3);
        } else if (mode === 5 || mode === 6) {
          triCount = elemCount >= 3 ? (elemCount - 2) : 0;
        }
        if (triCount <= 0) continue;

        ensureVertices(triCount * 3);

        var posData = posAcc.data;
        var posStride = posAcc.numComps;
        var nrmData = nrmAcc ? nrmAcc.data : null;
        var nrmStride = nrmAcc ? nrmAcc.numComps : 0;
        var colData = colAcc ? colAcc.data : null;
        var colStride = colAcc ? colAcc.numComps : 0;
        var idxData = idxAcc ? idxAcc.data : null;
        var vLimit = posAcc.count;

        for (var t = 0; t < triCount; t++) {
          var e0, e1, e2;
          if (mode === 4) {
            e0 = t * 3;
            e1 = t * 3 + 1;
            e2 = t * 3 + 2;
          } else if (mode === 5) {
            if ((t & 1) === 0) {
              e0 = t; e1 = t + 1; e2 = t + 2;
            } else {
              e0 = t + 1; e1 = t; e2 = t + 2;
            }
          } else {
            e0 = 0; e1 = t + 1; e2 = t + 2;
          }

          var i0 = idxData ? idxData[e0] : e0;
          var i1 = idxData ? idxData[e1] : e1;
          var i2 = idxData ? idxData[e2] : e2;
          if (i0 >= vLimit || i1 >= vLimit || i2 >= vLimit) continue;

          if (flipWinding) {
            var tmp = i1; i1 = i2; i2 = tmp;
          }

          var p0Base = i0 * posStride;
          var p1Base = i1 * posStride;
          var p2Base = i2 * posStride;

          var lx0 = posData[p0Base], ly0 = posData[p0Base + 1], lz0 = posData[p0Base + 2];
          var lx1 = posData[p1Base], ly1 = posData[p1Base + 1], lz1 = posData[p1Base + 2];
          var lx2 = posData[p2Base], ly2 = posData[p2Base + 1], lz2 = posData[p2Base + 2];

          var wx0 = a00 * lx0 + a01 * ly0 + a02 * lz0 + tx;
          var wy0 = a10 * lx0 + a11 * ly0 + a12 * lz0 + ty;
          var wz0 = a20 * lx0 + a21 * ly0 + a22 * lz0 + tz;

          var wx1 = a00 * lx1 + a01 * ly1 + a02 * lz1 + tx;
          var wy1 = a10 * lx1 + a11 * ly1 + a12 * lz1 + ty;
          var wz1 = a20 * lx1 + a21 * ly1 + a22 * lz1 + tz;

          var wx2 = a00 * lx2 + a01 * ly2 + a02 * lz2 + tx;
          var wy2 = a10 * lx2 + a11 * ly2 + a12 * lz2 + ty;
          var wz2 = a20 * lx2 + a21 * ly2 + a22 * lz2 + tz;

          // Update global bounding box
          if (wx0 < minX) minX = wx0; if (wx0 > maxX) maxX = wx0;
          if (wy0 < minY) minY = wy0; if (wy0 > maxY) maxY = wy0;
          if (wz0 < minZ) minZ = wz0; if (wz0 > maxZ) maxZ = wz0;

          if (wx1 < minX) minX = wx1; if (wx1 > maxX) maxX = wx1;
          if (wy1 < minY) minY = wy1; if (wy1 > maxY) maxY = wy1;
          if (wz1 < minZ) minZ = wz1; if (wz1 > maxZ) maxZ = wz1;

          if (wx2 < minX) minX = wx2; if (wx2 > maxX) maxX = wx2;
          if (wy2 < minY) minY = wy2; if (wy2 > maxY) maxY = wy2;
          if (wz2 < minZ) minZ = wz2; if (wz2 > maxZ) maxZ = wz2;

          // Compute fallback geometric flat face normal
          var ux = wx1 - wx0, uy = wy1 - wy0, uz = wz1 - wz0;
          var vx = wx2 - wx0, vy = wy2 - wy0, vz = wz2 - wz0;
          var fnx = uy * vz - uz * vy;
          var fny = uz * vx - ux * vz;
          var fnz = ux * vy - uy * vx;
          var fnLen = Math.hypot(fnx, fny, fnz);
          if (fnLen > 1e-10) {
            fnx /= fnLen; fny /= fnLen; fnz /= fnLen;
          } else {
            fnx = 0; fny = 1; fnz = 0;
          }

          var dst = vertCount * 3;
          outPos[dst] = wx0; outPos[dst + 1] = wy0; outPos[dst + 2] = wz0;
          outPos[dst + 3] = wx1; outPos[dst + 4] = wy1; outPos[dst + 5] = wz1;
          outPos[dst + 6] = wx2; outPos[dst + 7] = wy2; outPos[dst + 8] = wz2;

          // Normals (transformed smooth normals or automatic flat face normals)
          var triIdx0 = i0, triIdx1 = i1, triIdx2 = i2;
          for (var vi = 0; vi < 3; vi++) {
            var vIdx = vi === 0 ? triIdx0 : (vi === 1 ? triIdx1 : triIdx2);
            var nDst = dst + vi * 3;
            if (nrmData && vIdx < nrmAcc.count) {
              var nb2 = vIdx * nrmStride;
              var lnx = nrmData[nb2], lny = nrmData[nb2 + 1], lnz = nrmData[nb2 + 2];
              var wnx = n00 * lnx + n01 * lny + n02 * lnz;
              var wny = n10 * lnx + n11 * lny + n12 * lnz;
              var wnz = n20 * lnx + n21 * lny + n22 * lnz;
              var wnLen = Math.hypot(wnx, wny, wnz);
              if (wnLen > 1e-8) {
                outNrm[nDst] = wnx / wnLen;
                outNrm[nDst + 1] = wny / wnLen;
                outNrm[nDst + 2] = wnz / wnLen;
              } else {
                outNrm[nDst] = fnx;
                outNrm[nDst + 1] = fny;
                outNrm[nDst + 2] = fnz;
              }
            } else {
              outNrm[nDst] = fnx;
              outNrm[nDst + 1] = fny;
              outNrm[nDst + 2] = fnz;
            }

            // Vertex COLOR_0 * material baseColorFactor
            if (colData && vIdx < colAcc.count) {
              var cb2 = vIdx * colStride;
              outCol[nDst] = clamp01(colData[cb2] * mfR);
              outCol[nDst + 1] = clamp01(colData[cb2 + 1] * mfG);
              outCol[nDst + 2] = clamp01(colData[cb2 + 2] * mfB);
            } else {
              outCol[nDst] = clamp01(mfR);
              outCol[nDst + 1] = clamp01(mfG);
              outCol[nDst + 2] = clamp01(mfB);
            }
          }

          vertCount += 3;
        }
      }
    }

    function traverseNode(nodeIdx, parentMat, activeStack) {
      if (nodeIdx === undefined || nodeIdx === null || nodeIdx < 0 || nodeIdx >= nodes.length) return;
      if (activeStack[nodeIdx]) return; // Cycle protection
      var node = nodes[nodeIdx];
      if (!node) return;

      visitedNodeCount++;
      activeStack[nodeIdx] = true;

      var localMat = mat4FromNode(node);
      var worldMat = mat4Multiply(parentMat, localMat);

      if (node.mesh !== undefined && node.mesh !== null && meshes[node.mesh]) {
        extractMeshInstance(meshes[node.mesh], worldMat);
      }

      if (Array.isArray(node.children)) {
        for (var ci = 0; ci < node.children.length; ci++) {
          traverseNode(node.children[ci], worldMat, activeStack);
        }
      }

      activeStack[nodeIdx] = false;
    }

    var rootIdentity = mat4Identity();
    var scenes = Array.isArray(gltf.scenes) ? gltf.scenes : [];

    if (scenes.length > 0) {
      var primarySceneIdx = (typeof gltf.scene === 'number' && scenes[gltf.scene]) ? gltf.scene : 0;
      var rootScene = scenes[primarySceneIdx];
      if (rootScene && Array.isArray(rootScene.nodes)) {
        for (var rni = 0; rni < rootScene.nodes.length; rni++) {
          traverseNode(rootScene.nodes[rni], rootIdentity, {});
        }
      }
      // Fallback: if primary scene had no triangles, check any secondary scenes
      if (vertCount === 0 && scenes.length > 1) {
        for (var sci = 0; sci < scenes.length; sci++) {
          if (sci === primarySceneIdx) continue;
          var altScene = scenes[sci];
          if (altScene && Array.isArray(altScene.nodes)) {
            for (var ani = 0; ani < altScene.nodes.length; ani++) {
              traverseNode(altScene.nodes[ani], rootIdentity, {});
            }
          }
        }
      }
    } else if (nodes.length > 0) {
      // Scene-less glTF fallback: traverse all unparented root nodes
      var isChild = new Uint8Array(nodes.length);
      for (var ni = 0; ni < nodes.length; ni++) {
        var ch = nodes[ni] && nodes[ni].children;
        if (Array.isArray(ch)) {
          for (var cj = 0; cj < ch.length; cj++) {
            if (ch[cj] >= 0 && ch[cj] < nodes.length) isChild[ch[cj]] = 1;
          }
        }
      }
      for (var rIdx = 0; rIdx < nodes.length; rIdx++) {
        if (!isChild[rIdx]) traverseNode(rIdx, rootIdentity, {});
      }
    }

    var finalBounds = vertCount > 0
      ? { minX: minX, maxX: maxX, minY: minY, maxY: maxY, minZ: minZ, maxZ: maxZ }
      : { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };

    return {
      vertexCount: vertCount,
      positions: outPos.slice(0, vertCount * 3),
      normals: outNrm.slice(0, vertCount * 3),
      colors: outCol.slice(0, vertCount * 3),
      bounds: finalBounds,
      meshCount: meshInstanceCount,
      nodeCount: visitedNodeCount
    };
  }

  global.SLCBlenderMeshes = {
    augmentWorldWithBlenderDetails: augmentWorldWithBlenderDetails,
    parseGLBBuffer: parseGLBBuffer
  };
})(typeof window !== 'undefined' ? window : this);
