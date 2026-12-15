// ============================================================================
// Salt Lake City & The Avenues — Historical Timeline Player & UI Controller
// ============================================================================

(function (global) {
  'use strict';

  const Geo = global.SLCGeography;

  const CAMERA_PRESETS = {
    overview: {
      label: 'Avenues Panorama',
      targetEast: 46,
      targetNorth: 18,
      yaw: -0.23,
      pitch: 0.66,
      distance: window.innerWidth < 760 ? 52 : 65
    },
    trolleyCorridor: {
      label: '3rd & E Trolley Corridor',
      targetEast: 36,
      targetNorth: 12.375,
      yaw: -0.52,
      pitch: 0.40,
      distance: 28
    },
    platCompare: {
      label: 'Plat A vs. Plat D Grid',
      targetEast: 24,
      targetNorth: 4,
      yaw: -0.12,
      pitch: 0.86,
      distance: 84,
      enablePlatOverlay: true
    },
    canyonCapitol: {
      label: 'Capitol & City Creek',
      targetEast: 17,
      targetNorth: 24,
      yaw: 0.24,
      pitch: 0.46,
      distance: 66
    },
    southTemple: {
      label: 'South Temple Monuments',
      targetEast: 28,
      targetNorth: 2.5,
      yaw: -0.36,
      pitch: 0.38,
      distance: 54
    },
    upperFoothills: {
      label: '18th Ave & Twin Peaks',
      targetEast: 64,
      targetNorth: 62,
      yaw: -0.48,
      pitch: 0.47,
      distance: 82
    }
  };

  function getEraForYear(year) {
    const yr = Math.floor(year);
    for (let i = 0; i < Geo.HISTORICAL_ERAS.length; i++) {
      const e = Geo.HISTORICAL_ERAS[i];
      if (yr >= e.startYear && yr <= e.endYear) return e;
    }
    return Geo.HISTORICAL_ERAS[Geo.HISTORICAL_ERAS.length - 1];
  }

  function initApp() {
    const glCanvas = document.getElementById('glCanvas');
    const labelCanvas = document.getElementById('labelCanvas');
    const worldData = Geo.generateWorldData();
    const renderer = new global.SLCRenderer(glCanvas, labelCanvas, worldData);

    // Playback state
    let isPlaying = false;
    let playSpeed = 4.5; // years per second at 1x
    let speedMultiplier = 1;
    let guidedCameraOnPlay = true;
    let lastEraIdDuringPlay = null;
    let activeTab = 'story';
    let panelOpen = false;

    // DOM Elements
    const elYearReadout = document.getElementById('yearReadout');
    const elEraBadge = document.getElementById('eraBadge');
    const elBuildingCount = document.getElementById('buildingCount');
    const elTransitStatus = document.getElementById('transitStatus');
    const elYearSlider = document.getElementById('yearSlider');
    const elPlayBtn = document.getElementById('playBtn');
    const elPlayBtnLabel = document.getElementById('playBtnLabel');
    const elPlayIcon = document.getElementById('playIcon');
    const elSpeedBtn = document.getElementById('speedBtn');
    const elReset1847Btn = document.getElementById('reset1847Btn');
    const elEraStrip = document.getElementById('eraStrip');

    const elShadingMode = document.getElementById('shadingModeSelect');
    const elColorMode = document.getElementById('colorModeSelect');
    const elAtmosphere = document.getElementById('atmosphereSelect');
    const elPresetSelect = document.getElementById('cameraPresetSelect');
    const elEraLegend = document.getElementById('eraColorLegend');

    // Blender 3D / .GLB Studio Modal DOM
    const elOpenBlenderModalBtn = document.getElementById('openBlenderModalBtn');
    const elBlenderModal = document.getElementById('blenderStudioModal');
    const elCloseBlenderModalBtn = document.getElementById('closeBlenderModalBtn');
    const elGlbDropZone = document.getElementById('glbDropZone');
    const elGlbFileInput = document.getElementById('glbFileInput');
    const elBrowseGlbBtn = document.getElementById('browseGlbBtn');
    const elGlbReplace = document.getElementById('glbReplaceToggle');
    const elClearGlbBtn = document.getElementById('clearGlbBtn');
    const elGlbStatusText = document.getElementById('glbStatusText');
    const elCopyBlenderCmdBtn = document.getElementById('copyBlenderCmdBtn');
    const elBlenderCliCmdText = document.getElementById('blenderCliCommandText');
    const elRenderQuality = document.getElementById('renderQualitySelect');

    const elInspectorPanel = document.getElementById('inspectorPanel');
    const elTogglePanelBtn = document.getElementById('togglePanelBtn');
    const elTabButtons = document.querySelectorAll('[data-tab]');
    const elTabPanes = document.querySelectorAll('[data-pane]');

    // Story Pane DOM
    const elStoryTitle = document.getElementById('storyTitle');
    const elStorySubtitle = document.getElementById('storySubtitle');
    const elStoryPop = document.getElementById('storyPop');
    const elStoryHomes = document.getElementById('storyHomes');
    const elStoryNarrative = document.getElementById('storyNarrative');
    const elStoryHighlights = document.getElementById('storyHighlights');
    const elFrameEraBtn = document.getElementById('frameEraBtn');
    const elGuidedTourToggle = document.getElementById('guidedTourToggle');

    // Landmarks Pane DOM
    const elLandmarkCard = document.getElementById('selectedLandmarkCard');
    const elLandmarkList = document.getElementById('landmarkList');

    // 720 Book Houses Directory Pane DOM
    const elHouseCard = document.getElementById('selectedHouseCard');
    const elHouseSearch = document.getElementById('houseSearchInput');
    const elHouseStreet = document.getElementById('houseStreetFilter');
    const elHouseStyle = document.getElementById('houseStyleFilter');
    const elHouseMatchCount = document.getElementById('houseMatchCount');
    const elHouseList = document.getElementById('houseList');
    const elHouseMoreBtn = document.getElementById('houseMoreBtn');
    let houseDisplayLimit = 75;

    // Trolley Evolution Live Showcase Buttons
    const elTrolley1872Btn = document.getElementById('trolley1872Btn');
    const elTrolley1889Btn = document.getElementById('trolley1889Btn');
    const elTrolley1925Btn = document.getElementById('trolley1925Btn');
    const elOpenWalkingToursBtn = document.getElementById('openWalkingToursBtn');

    // Floating 3D House / Building Popup DOM
    const elHousePopup = document.getElementById('housePopupCard');
    const elPopupBadge = document.getElementById('popupBadge');
    const elPopupBody = document.getElementById('popupBody');
    const elPopupFooter = document.getElementById('popupFooter');
    const elClosePopupBtn = document.getElementById('closeHousePopupBtn');

    // Walking Tours Pane DOM
    const elTourSelect = document.getElementById('tourSelect');
    const elTourSummary = document.getElementById('tourSummary');
    const elTourMetaBar = document.getElementById('tourMetaBar');
    const elTourOverviewBtn = document.getElementById('tourOverviewBtn');
    const elTourClearBtn = document.getElementById('tourClearBtn');
    const elTourPrevBtn = document.getElementById('tourPrevBtn');
    const elTourPlayBtn = document.getElementById('tourPlayBtn');
    const elTourNextBtn = document.getElementById('tourNextBtn');
    const elTourActiveStopCard = document.getElementById('tourActiveStopCard');
    const elTourStopList = document.getElementById('tourStopList');
    let isTourAutoWalking = false;
    let tourAutoWalkTimer = 0;
    const TOUR_STEP_SECONDS = 5.4;

    // Grid Finder Pane DOM
    const elAveSelect = document.getElementById('finderAveSelect');
    const elStreetSelect = document.getElementById('finderStreetSelect');
    const elFinderGoBtn = document.getElementById('finderGoBtn');
    const elFinderWalkBtn = document.getElementById('finderWalkBtn');
    const elFinderClearBtn = document.getElementById('finderClearBtn');
    const elFinderResult = document.getElementById('finderResult');

    // First-Person Street-Walk Mode & Book Photo Lightbox DOM
    const elWalkModeBtn = document.getElementById('walkModeBtn');
    const elWalkHudBar = document.getElementById('walkHudBar');
    const elWalkLocationText = document.getElementById('walkLocationText');
    const elWalkPhotosToggleBtn = document.getElementById('walkPhotosToggleBtn');
    const elWalkNearestPhotoBar = document.getElementById('walkNearestPhotoBar');
    const elWalkExitHudBtn = document.getElementById('walkExitHudBtn');
    const elWalkTurnLeftBtn = document.getElementById('walkTurnLeftBtn');
    const elWalkFwdBtn = document.getElementById('walkFwdBtn');
    const elWalkBackBtn = document.getElementById('walkBackBtn');
    const elWalkTurnRightBtn = document.getElementById('walkTurnRightBtn');
    const elWalkSpotSelect = document.getElementById('walkSpotSelect');
    const elNavHintText = document.getElementById('navHintText');
    const elPhotoLightbox = document.getElementById('photoLightboxModal');
    const elLightboxBadge = document.getElementById('lightboxBadge');
    const elLightboxBody = document.getElementById('lightboxBody');
    const elCloseLightboxBtn = document.getElementById('closeLightboxBtn');

    // Layer Checkboxes
    const layerMap = {
      layerBuildings: 'showBuildings',
      layerTrees: 'showTrees',
      layerWaterTransit: 'showWaterTransit',
      layerContours: 'showContours',
      layerPlatOverlay: 'showPlatOverlay',
      layerLabels: 'showLabels',
      layerHousePins: 'showHousePins',
      layerStreetPhotos: 'showStreetPhotos',
      layerTourRoute: 'showTourRoute'
    };

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\x22/g, '&quot;');
    }

    function syncStreetPhotosButtons() {
      const on = !!renderer.state.showStreetPhotos;
      if (elWalkPhotosToggleBtn) {
        elWalkPhotosToggleBtn.textContent = on ? '3D Photos: On' : '3D Photos: Off';
        elWalkPhotosToggleBtn.className = on
          ? 'btn-3d-primary px-2 py-0.5 rounded-md text-[11px] font-bold'
          : 'btn-3d px-2 py-0.5 rounded-md text-[11px] font-bold text-[var(--muted-foreground)] hover:text-[var(--foreground)]';
      }
      const spCheckbox = document.getElementById('layerStreetPhotos');
      if (spCheckbox) spCheckbox.checked = on;
    }

    function openPhotoLightbox(house) {
      if (!house || !elPhotoLightbox || !elLightboxBody) return;
      const photoUrl = renderer.getBookPhotoUrl(house.id);
      if (!photoUrl) return;
      const elevFt = Math.round(Geo.getElevationFeet(house.east, house.north));
      const gainFt = elevFt - Math.round(Geo.getElevationFeet(0, 0));
      if (elLightboxBadge) {
        elLightboxBadge.textContent = 'LeSieur Book Site #' + (house.id + 1) + ' of 720 · ' + house.addr + ' (' + house.yr + ')';
      }
      const credits = [];
      if (house.owner) credits.push('<span><strong class="text-[var(--foreground)]">Original Owner:</strong> ' + house.owner + '</span>');
      if (house.arch) credits.push('<span><strong class="text-[var(--foreground)]">Architect:</strong> ' + house.arch + '</span>');
      if (house.bldr) credits.push('<span><strong class="text-[var(--foreground)]">Builder:</strong> ' + house.bldr + '</span>');

      elLightboxBody.innerHTML =
        '<div class="well-3d photo-lens-3d relative rounded-xl overflow-hidden flex items-center justify-center">' +
          '<img src="' + photoUrl + '" alt="' + house.addr + '" class="w-full max-h-[420px] object-contain block" />' +
        '</div>' +
        '<div>' +
          '<div class="flex items-baseline justify-between gap-2">' +
            '<h3 class="text-base font-extrabold text-[var(--foreground)]">' + house.addr + '</h3>' +
            '<span class="font-mono text-xs font-semibold text-[var(--primary)]">Built ' + house.yr + ' · ' + elevFt.toLocaleString() + ' ft (+' + gainFt + ' ft)</span>' +
          '</div>' +
          '<div class="text-xs font-semibold text-[var(--primary)] mt-0.5">' + house.style + ' · ' + house.stories + '-Story</div>' +
          '<div class="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--muted-foreground)] mt-1">' + credits.join(' · ') + '</div>' +
        '</div>' +
        '<p class="text-xs text-[var(--foreground)] leading-relaxed border-t border-[var(--border)] pt-2">' + house.desc + '</p>';
      elPhotoLightbox.classList.remove('hidden');
    }

    function closePhotoLightbox() {
      if (elPhotoLightbox) elPhotoLightbox.classList.add('hidden');
    }

    if (elCloseLightboxBtn) {
      elCloseLightboxBtn.addEventListener('click', closePhotoLightbox);
    }
    if (elPhotoLightbox) {
      elPhotoLightbox.addEventListener('click', function (e) {
        if (e.target === elPhotoLightbox) closePhotoLightbox();
      });
    }

    // ------------------------------------------------------------------------
    // Blender 3D & glTF 2.0 (.GLB) Pipeline Studio Modal Controller
    // ------------------------------------------------------------------------
    let lastLoadedGlbBuffer = null;
    let lastLoadedGlbName = '';

    function openBlenderModal() {
      if (elBlenderModal) elBlenderModal.classList.remove('hidden');
    }

    function closeBlenderModal() {
      if (elBlenderModal) elBlenderModal.classList.add('hidden');
    }

    if (elOpenBlenderModalBtn) {
      elOpenBlenderModalBtn.addEventListener('click', openBlenderModal);
    }
    if (elCloseBlenderModalBtn) {
      elCloseBlenderModalBtn.addEventListener('click', closeBlenderModal);
    }
    if (elBlenderModal) {
      elBlenderModal.addEventListener('click', function (e) {
        if (e.target === elBlenderModal) closeBlenderModal();
      });
    }

    function renderGlbLoadedStatus(fileName, res, replaceProc) {
      if (!elGlbStatusText) return;
      const vCount = (res && typeof res.vertexCount === 'number')
        ? res.vertexCount
        : (renderer.customGlbBatch && typeof renderer.customGlbBatch.count === 'number' ? renderer.customGlbBatch.count : 0);
      const mCount = (res && typeof res.meshCount === 'number')
        ? res.meshCount
        : (renderer.customGlbBatch && typeof renderer.customGlbBatch.meshCount === 'number' ? renderer.customGlbBatch.meshCount : 1);
      elGlbStatusText.innerHTML =
        '<span class="text-[var(--primary)] font-bold">Loaded ' + escapeHtml(fileName) + ':</span> ' +
        '<span class="text-[var(--foreground)] font-semibold">' +
          vCount.toLocaleString() + ' vertices · ' + mCount.toLocaleString() + (mCount === 1 ? ' mesh' : ' meshes') +
        '</span> ' +
        '<span class="text-[var(--muted-foreground)]">(' + (replaceProc ? 'full-scene .GLB mode' : 'overlaid on procedural scene') + ')</span>';
    }

    function handleGlbFile(file) {
      if (!file) return;
      const kb = Math.max(1, Math.round(file.size / 1024));
      if (elGlbStatusText) {
        elGlbStatusText.textContent = 'Reading ' + file.name + ' (' + kb.toLocaleString() + ' KB)...';
      }
      const reader = new FileReader();
      reader.onerror = function () {
        if (elGlbStatusText) {
          elGlbStatusText.textContent = 'Error reading file: ' + file.name;
        }
      };
      reader.onload = function (ev) {
        const buffer = ev.target && ev.target.result;
        if (!buffer) return;
        try {
          if (typeof renderer.loadCustomGLB !== 'function') {
            throw new Error('renderer.loadCustomGLB is not initialized yet.');
          }
          const replaceProc = !!(elGlbReplace && elGlbReplace.checked);
          const res = renderer.loadCustomGLB(buffer, { replaceProceduralBuildings: replaceProc });
          lastLoadedGlbBuffer = buffer;
          lastLoadedGlbName = file.name;
          renderGlbLoadedStatus(file.name, res, replaceProc);
        } catch (err) {
          if (elGlbStatusText) {
            elGlbStatusText.textContent =
              'GLB Import Error: ' + (err && err.message ? err.message : String(err)) + ' (Export from Blender as glTF Binary .glb).';
          }
        }
      };
      reader.readAsArrayBuffer(file);
    }

    if (elBrowseGlbBtn && elGlbFileInput) {
      elBrowseGlbBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        elGlbFileInput.click();
      });
    }

    if (elGlbDropZone && elGlbFileInput) {
      elGlbDropZone.addEventListener('click', function (e) {
        if (e.target === elClearGlbBtn || (elClearGlbBtn && elClearGlbBtn.contains(e.target))) return;
        if (e.target === elBrowseGlbBtn || (elBrowseGlbBtn && elBrowseGlbBtn.contains(e.target))) return;
        elGlbFileInput.click();
      });
      ['dragenter', 'dragover'].forEach(function (evtName) {
        elGlbDropZone.addEventListener(evtName, function (e) {
          e.preventDefault();
          e.stopPropagation();
          elGlbDropZone.classList.add('border-[var(--primary)]');
        });
      });
      ['dragleave', 'drop'].forEach(function (evtName) {
        elGlbDropZone.addEventListener(evtName, function (e) {
          e.preventDefault();
          e.stopPropagation();
          elGlbDropZone.classList.remove('border-[var(--primary)]');
        });
      });
      elGlbDropZone.addEventListener('drop', function (e) {
        const files = e.dataTransfer && e.dataTransfer.files;
        if (files && files.length > 0) {
          handleGlbFile(files[0]);
        }
      });
    }

    if (elGlbFileInput) {
      elGlbFileInput.addEventListener('change', function (e) {
        const files = e.target.files;
        if (files && files.length > 0) {
          handleGlbFile(files[0]);
        }
      });
    }

    if (elGlbReplace) {
      elGlbReplace.addEventListener('change', function () {
        const replaceProc = !!elGlbReplace.checked;
        if (lastLoadedGlbBuffer && typeof renderer.loadCustomGLB === 'function') {
          try {
            const res = renderer.loadCustomGLB(lastLoadedGlbBuffer, { replaceProceduralBuildings: replaceProc });
            renderGlbLoadedStatus(lastLoadedGlbName, res, replaceProc);
          } catch (err) {
            if (renderer.state) renderer.state.hideProceduralForGlb = replaceProc;
          }
        } else if (renderer.state && renderer.customGlbBatch) {
          renderer.state.hideProceduralForGlb = replaceProc;
        }
      });
    }

    if (elClearGlbBtn) {
      elClearGlbBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        lastLoadedGlbBuffer = null;
        lastLoadedGlbName = '';
        if (typeof renderer.clearCustomGLB === 'function') {
          renderer.clearCustomGLB();
        } else {
          renderer.customGlbBatch = null;
          if (renderer.state) renderer.state.hideProceduralForGlb = false;
        }
        if (elGlbFileInput) elGlbFileInput.value = '';
        if (elGlbStatusText) {
          elGlbStatusText.textContent =
            'Active scene: Built-in WebGL procedural architecture + Blender-grade 3D porch, bay, finial & streetlamp meshes.';
        }
      });
    }

    if (elCopyBlenderCmdBtn) {
      elCopyBlenderCmdBtn.addEventListener('click', function () {
        const cmd = (elBlenderCliCmdText && elBlenderCliCmdText.textContent)
          ? elBlenderCliCmdText.textContent.trim()
          : 'blender --background --python blender/build_avenues_3d_blender.py';
        function showCopied() {
          elCopyBlenderCmdBtn.textContent = 'Copied!';
          setTimeout(function () {
            elCopyBlenderCmdBtn.textContent = 'Copy Command';
          }, 1800);
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(cmd).then(showCopied).catch(function () {
            const ta = document.createElement('textarea');
            ta.value = cmd;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (ignore) {}
            document.body.removeChild(ta);
            showCopied();
          });
        } else {
          const ta = document.createElement('textarea');
          ta.value = cmd;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (ignore) {}
          document.body.removeChild(ta);
          showCopied();
        }
      });
    }

    // Zoom buttons (in Walk Mode, + / - step forward / back along the street!)
    document.getElementById('zoomInBtn').addEventListener('click', function () {
      if (renderer.state.walkMode) {
        renderer._stepWalker(Math.sin(renderer.walker.yaw) * 1.4, Math.cos(renderer.walker.yaw) * 1.4);
      } else {
        renderer.flyTo({ distance: renderer.camera.goalDistance * 0.72 });
      }
    });
    document.getElementById('zoomOutBtn').addEventListener('click', function () {
      if (renderer.state.walkMode) {
        renderer._stepWalker(-Math.sin(renderer.walker.yaw) * 1.4, -Math.cos(renderer.walker.yaw) * 1.4);
      } else {
        renderer.flyTo({ distance: renderer.camera.goalDistance * 1.32 });
      }
    });
    document.getElementById('resetViewBtn').addEventListener('click', function () {
      renderer.exitWalkMode(true);
      renderer.flyTo(CAMERA_PRESETS.overview);
    });

    // Populate Era Chapter Strip (if walking the streets, stay at street level while time-traveling!)
    Geo.HISTORICAL_ERAS.forEach(function (era) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.eraId = era.id;
      btn.className =
        'era-pill btn-3d px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer';
      const chapterYear = parseInt(era.shortLabel, 10);
      btn.textContent = era.shortLabel.replace('1890s', '1890');
      btn.addEventListener('click', function () {
        setPlaying(false);
        setYear(chapterYear, true);
        if (!renderer.state.walkMode) {
          renderer.flyTo(era.camera);
        }
      });
      elEraStrip.appendChild(btn);
    });

    // Populate Intersection Finder Dropdowns
    for (let ave = 0; ave <= 18; ave++) {
      const opt = document.createElement('option');
      opt.value = String(ave);
      opt.textContent = ave === 0 ? 'South Temple (0 N)' : Geo.formatAvenueName(ave, 2026);
      if (ave === 6) opt.selected = true;
      elAveSelect.appendChild(opt);
    }
    Geo.PLAT_D_LETTERS.forEach(function (letter, idx) {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = letter === 'Virginia' ? 'Virginia Street (1325 E)' : letter + ' Street';
      if (idx === 4) opt.selected = true; // E Street default
      elStreetSelect.appendChild(opt);
    });

    function inspectIntersection(flyCamera) {
      const aveIdx = parseInt(elAveSelect.value, 10);
      const letIdx = parseInt(elStreetSelect.value, 10);
      const east = Geo.letterEast(letIdx);
      const north = Geo.avenueNorth(aveIdx);
      const elevFt = Math.round(Geo.getElevationFeet(east, north));
      const baseOriginFt = Math.round(Geo.getElevationFeet(0, 0));
      const gainFt = elevFt - baseOriginFt;
      const slopePct = Geo.getSlopePercent(east, north).toFixed(1);

      const modernLabel = Geo.formatAvenueName(aveIdx, 2026) + ' & ' + Geo.formatLetterName(letIdx, 2026);
      const pioneerLabel = Geo.formatAvenueName(aveIdx, 1870) + ' & ' + Geo.formatLetterName(letIdx, 1870);

      let zoneNote = 'Plat D Residential Hillside Grid (2.5-acre block pattern)';
      if (Geo.isInsideCanyon(east, north) || !Geo.isBuildableAvenuesPoint(east, north, Math.max(1, aveIdx))) {
        zoneNote = 'Beyond street grid — drops into City Creek Canyon / Wasatch Foothill spur';
      } else if (Geo.isInsideCemetery(east, north)) {
        zoneNote = 'Inside Salt Lake City Cemetery grounds (founded 1848)';
      } else if (Geo.isInsidePark(east, north)) {
        zoneNote = 'Municipal Parkland (Lindsey Gardens / 11th Ave / Reservoir Park)';
      } else if (aveIdx === 3 || aveIdx === 6 || aveIdx === 9) {
        zoneNote = 'Historic Electric Streetcar Boulevard (engineered wider in 1889–1906)';
      }

      renderer.state.beacon = {
        east: east,
        north: north,
        label: modernLabel,
        sublabel: elevFt.toLocaleString() + ' ft ASL (+' + gainFt + ' ft above Main & S. Temple) · ' + slopePct + '% grade'
      };

      elFinderResult.innerHTML =
        '<div class="space-y-1.5">' +
          '<div class="font-semibold text-xs text-[var(--foreground)]">' + modernLabel + '</div>' +
          '<div class="text-xs text-[var(--muted-foreground)]">1857 Plat D Name: <span class="text-[var(--foreground)]">' + pioneerLabel + '</span></div>' +
          '<div class="grid grid-cols-2 gap-1.5 pt-1">' +
            '<div class="well-3d p-1.5 rounded-lg">' +
              '<div class="text-xs text-[var(--muted-foreground)]">Elevation</div>' +
              '<div class="text-xs font-mono font-semibold">' + elevFt.toLocaleString() + ' ft</div>' +
            '</div>' +
            '<div class="well-3d p-1.5 rounded-lg">' +
              '<div class="text-xs text-[var(--muted-foreground)]">Above Downtown</div>' +
              '<div class="text-xs font-mono font-semibold">+' + gainFt + ' ft (' + slopePct + '%)</div>' +
            '</div>' +
          '</div>' +
          '<div class="text-xs text-[var(--muted-foreground)] pt-0.5">' + zoneNote + '</div>' +
        '</div>';

      if (flyCamera) {
        renderer.flyTo({
          targetEast: east,
          targetNorth: north,
          pitch: 0.52,
          distance: 38
        });
      }
    }

    elFinderGoBtn.addEventListener('click', function () {
      inspectIntersection(true);
    });
    if (elFinderWalkBtn) {
      elFinderWalkBtn.addEventListener('click', function () {
        inspectIntersection(false);
        const aveIdx = parseInt(elAveSelect.value, 10);
        const letIdx = parseInt(elStreetSelect.value, 10);
        renderer.enterWalkMode({
          east: Geo.letterEast(letIdx),
          north: Geo.avenueNorth(aveIdx),
          yaw: aveIdx >= 5 ? Math.PI : Math.PI * 0.5,
          pitch: 0.04,
          instant: true
        });
      });
    }
    elFinderClearBtn.addEventListener('click', function () {
      renderer.state.beacon = null;
      elFinderResult.innerHTML =
        '<p class="text-xs text-[var(--muted-foreground)]">Choose any Avenue and Lettered Street above to drop a 3D elevation beacon on the hillside.</p>';
    });

    // Render Landmark Dossier & List
    function renderLandmarkInspector() {
      const yr = Math.floor(renderer.state.currentYear);
      const sel = Geo.LANDMARKS.find(function (l) {
        return l.id === renderer.state.selectedLandmarkId;
      }) || Geo.LANDMARKS[0];

      let selEast = sel.east, selNorth = sel.north;
      if (sel.id === 'white-chapel' && yr >= 1979) { selEast = 11.4; selNorth = 23.6; }
      const elevFt = Math.round(Geo.getElevationFeet(selEast, selNorth));
      const gainFt = elevFt - Math.round(Geo.getElevationFeet(0, 0));
      const isBuilt = yr >= sel.yearBuilt;

      elLandmarkCard.innerHTML =
        '<div class="space-y-2">' +
          '<div class="flex items-start justify-between gap-2">' +
            '<div>' +
              '<div class="text-xs font-mono text-[var(--primary)] font-semibold">' +
                'Est. ' + sel.yearBuilt + (sel.yearEnd ? '–' + sel.yearEnd : '') +
                (isBuilt ? '' : ' · Not yet built in ' + yr) +
              '</div>' +
              '<h4 class="text-sm font-bold leading-snug text-[var(--foreground)]">' + sel.name + '</h4>' +
            '</div>' +
            '<button id="flySelectedLandmarkBtn" type="button" class="btn-3d-primary px-2.5 py-1 rounded-md text-xs font-bold shrink-0">' +
              'Fly To' +
            '</button>' +
          '</div>' +
          '<div class="text-xs text-[var(--muted-foreground)]">' + sel.address + ' · <span class="font-mono">' + elevFt.toLocaleString() + ' ft</span> (' + (gainFt >= 0 ? '+' : '') + gainFt + ' ft)</div>' +
          '<div class="text-xs font-medium text-[var(--foreground)]">' + sel.style + '</div>' +
          '<p class="text-xs text-[var(--muted-foreground)] leading-relaxed">' + sel.summary + '</p>' +
        '</div>';

      const flyBtn = document.getElementById('flySelectedLandmarkBtn');
      if (flyBtn) {
        flyBtn.addEventListener('click', function () {
          if (renderer.state.currentYear < sel.yearBuilt) {
            setYear(sel.yearBuilt, true);
          }
          renderer.focusLandmark(sel);
        });
      }

      // List all 23 landmarks chronologically
      elLandmarkList.innerHTML = '';
      Geo.LANDMARKS.forEach(function (lm) {
        const builtNow = yr >= lm.yearBuilt;
        const isCurrent = lm.id === sel.id;
        const item = document.createElement('button');
        item.type = 'button';
        item.className =
          'btn-3d w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 text-[var(--foreground)] ' +
          (isCurrent ? 'btn-3d-active' : '') +
          (builtNow ? '' : ' opacity-60');

        item.innerHTML =
          '<span class="truncate font-medium">' + lm.name + '</span>' +
          '<span class="font-mono text-xs shrink-0 text-[var(--muted-foreground)]">' + lm.yearBuilt + '</span>';

        item.addEventListener('click', function () {
          renderer.state.selectedLandmarkId = lm.id;
          if (renderer.state.currentYear < lm.yearBuilt) {
            setYear(lm.yearBuilt, true);
          }
          renderer.focusLandmark(lm);
          renderLandmarkInspector();
        });
        elLandmarkList.appendChild(item);
      });
    }

    renderer.onSelectLandmark = function (lm) {
      renderer.state.selectedLandmarkId = lm.id;
      if (renderer.state.currentYear < lm.yearBuilt) {
        setYear(lm.yearBuilt, true);
      }
      renderLandmarkInspector();
      openBuildingPopup({ kind: 'landmark', item: lm });
    };

    // ------------------------------------------------------------------------
    // 720 Documented Historic Houses Directory (LeSieur Book Catalog)
    // ------------------------------------------------------------------------
    const allHouses = Geo.BOOK_HOUSES || [];
    // Default selected house: 157 B Street (1865 William Bell Barton House — oldest surviving home) or index 0
    let currentSelectedHouse = allHouses.find(function (h) { return h.addr === '157 B Street'; }) || allHouses[0] || null;

    if (elHouseStreet && allHouses.length > 0) {
      const streetOrder = [
        'Canyon Road',
        'A Street', 'B Street', 'C Street', 'D Street', 'E Street', 'F Street', 'G Street',
        'H Street', 'I Street', 'J Street', 'K Street', 'L Street', 'M Street', 'N Street',
        'O Street', 'P Street', 'Q Street', 'R Street', 'S Street', 'T Street', 'U Street',
        'First Avenue', 'Second Avenue', 'Third Avenue', 'Fourth Avenue', 'Fifth Avenue',
        'Sixth Avenue', 'Seventh Avenue', 'Eighth Avenue', 'Tenth Avenue', 'Eleventh Avenue'
      ];
      const countsByStreet = {};
      allHouses.forEach(function (h) {
        countsByStreet[h.street] = (countsByStreet[h.street] || 0) + 1;
      });
      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = 'All Streets (' + allHouses.length + ')';
      elHouseStreet.appendChild(allOpt);
      streetOrder.forEach(function (st) {
        if (!countsByStreet[st]) return;
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st + ' (' + countsByStreet[st] + ')';
        elHouseStreet.appendChild(opt);
      });
    }

    if (elHouseStyle && Geo.BOOK_STYLE_GROUPS) {
      Geo.BOOK_STYLE_GROUPS.forEach(function (sg) {
        const opt = document.createElement('option');
        opt.value = sg === 'All Styles' ? '' : sg;
        opt.textContent = sg;
        elHouseStyle.appendChild(opt);
      });
    }

    function renderSelectedHouseCard() {
      if (!elHouseCard || !currentSelectedHouse) return;
      const h = currentSelectedHouse;
      const yr = Math.floor(renderer.state.currentYear);
      const elevFt = Math.round(Geo.getElevationFeet(h.east, h.north));
      const gainFt = elevFt - Math.round(Geo.getElevationFeet(0, 0));
      const isBuilt = yr >= h.yr;

      const metaRows = [];
      metaRows.push('<div><span class="text-[var(--muted-foreground)]">Original Owner:</span> <span class="font-medium text-[var(--foreground)]">' + h.owner + '</span></div>');
      if (h.arch) {
        metaRows.push('<div><span class="text-[var(--muted-foreground)]">Architect:</span> <span class="text-[var(--foreground)]">' + h.arch + '</span></div>');
      }
      if (h.bldr) {
        metaRows.push('<div><span class="text-[var(--muted-foreground)]">Builder:</span> <span class="text-[var(--foreground)]">' + h.bldr + '</span></div>');
      }

      const photoUrl = renderer.getBookPhotoUrl(h.id);
      const photoHtml = photoUrl
        ? '<div class="photo-lens-3d relative rounded-xl overflow-hidden border border-[var(--border)] cursor-pointer group" id="selectedHousePhotoWrap" title="Click to enlarge book photograph">' +
            '<img src="' + photoUrl + '" alt="' + h.addr + '" class="w-full h-36 object-cover block" />' +
            '<span class="glass-3d absolute bottom-1.5 right-1.5 z-10 px-2 py-0.5 rounded-md text-[10px] font-semibold text-[var(--foreground)]">Enlarge Photo ⤢</span>' +
          '</div>'
        : '';

      elHouseCard.innerHTML =
        '<div class="space-y-1.5">' +
          photoHtml +
          '<div class="flex items-start justify-between gap-2">' +
            '<div>' +
              '<div class="text-xs font-mono text-[var(--primary)] font-semibold">' +
                'Built ' + h.yr + ' · ' + h.stories + '-Story' +
                (isBuilt ? '' : ' · Not yet built in ' + yr) +
              '</div>' +
              '<h4 class="text-sm font-bold leading-snug text-[var(--foreground)]">' + h.addr + '</h4>' + locationCaption(h) +
            '</div>' +
            '<div class="flex items-center gap-1 shrink-0">' +
              '<button id="flySelectedHouseBtn" type="button" class="btn-3d-primary px-2 py-1 rounded-md text-[11px] font-bold">' +
                'Fly' +
              '</button>' +
              '<button id="porchSelectedHouseBtn" type="button" class="btn-3d px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--foreground)]">' +
                'Porch' +
              '</button>' +
              '<button id="walkSelectedHouseBtn" type="button" class="btn-3d px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--primary)]">' +
                'Walk' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div class="text-xs font-medium text-[var(--foreground)]">' + h.style + ' · <span class="font-mono text-[var(--muted-foreground)]">' + elevFt.toLocaleString() + ' ft (+' + gainFt + ' ft)</span></div>' +
          '<div class="text-xs space-y-0.5 pt-0.5">' + metaRows.join('') + '</div>' +
          '<p class="text-xs text-[var(--muted-foreground)] leading-relaxed pt-0.5">' + h.desc + '</p>' +
        '</div>';

      const flyHouseBtn = document.getElementById('flySelectedHouseBtn');
      const porchHouseBtn = document.getElementById('porchSelectedHouseBtn');
      const walkHouseBtn = document.getElementById('walkSelectedHouseBtn');
      const selPhotoWrap = document.getElementById('selectedHousePhotoWrap');
      if (selPhotoWrap) {
        selPhotoWrap.addEventListener('click', function () {
          openPhotoLightbox(h);
        });
      }
      if (flyHouseBtn) {
        flyHouseBtn.addEventListener('click', function () {
          if (renderer.state.currentYear < h.yr) {
            setYear(h.yr, true);
          }
          renderer.focusHouse(h);
          openBuildingPopup({ kind: 'house', item: h });
        });
      }
      if (porchHouseBtn) {
        porchHouseBtn.addEventListener('click', function () {
          if (renderer.state.currentYear < h.yr) {
            setYear(h.yr, true);
          }
          renderer.state.selectedHouseId = h.id;
          renderer.porchZoomHouse(h);
          openBuildingPopup({ kind: 'house', item: h });
        });
      }
      if (walkHouseBtn) {
        walkHouseBtn.addEventListener('click', function () {
          renderer.state.selectedHouseId = h.id;
          const spot = renderer._streetSpotInFrontOf(h, 0.88);
          renderer.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.10 });
          openBuildingPopup({ kind: 'house', item: h });
        });
      }
    }

    function renderHouseList() {
      if (!elHouseList) return;
      const q = (elHouseSearch ? elHouseSearch.value : '').trim().toLowerCase();
      const stFilter = elHouseStreet ? elHouseStreet.value : '';
      const sgFilter = elHouseStyle ? elHouseStyle.value : '';
      const yr = Math.floor(renderer.state.currentYear);

      const matches = [];
      for (let i = 0; i < allHouses.length; i++) {
        const h = allHouses[i];
        if (stFilter && h.street !== stFilter) continue;
        if (sgFilter && h.styleGroup !== sgFilter) continue;
        if (q) {
          const hay = (h.addr + ' ' + h.shortAddr + ' ' + h.yr + ' ' + h.style + ' ' + h.owner + ' ' + h.arch + ' ' + h.bldr + ' ' + h.desc).toLowerCase();
          if (hay.indexOf(q) < 0) continue;
        }
        matches.push(h);
      }

      let builtInYear = 0;
      for (let m = 0; m < matches.length; m++) {
        if (yr >= matches[m].yr) builtInYear++;
      }

      if (elHouseMatchCount) {
        elHouseMatchCount.textContent =
          matches.length.toLocaleString() + ' matching sites (' + builtInYear.toLocaleString() + ' standing in ' + yr + ')';
      }

      elHouseList.innerHTML = '';
      const showCount = Math.min(matches.length, houseDisplayLimit);
      for (let k = 0; k < showCount; k++) {
        const bh = matches[k];
        const isCurrent = currentSelectedHouse && bh.id === currentSelectedHouse.id;
        const isBuilt = yr >= bh.yr;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'btn-3d w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--foreground)] ' +
          (isCurrent ? 'btn-3d-active' : '') +
          (isBuilt ? '' : ' opacity-55');

        const rowThumbUrl = renderer.getBookPhotoUrl(bh.id);
        btn.innerHTML =
          '<div class="flex items-center gap-2">' +
            (rowThumbUrl
              ? '<img src="' + rowThumbUrl + '" alt="" loading="lazy" class="w-11 h-8 rounded object-cover border border-[var(--border)] shrink-0" />'
              : '') +
            '<div class="min-w-0 flex-1">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<span class="font-semibold truncate">' + bh.addr + '</span>' +
                '<span class="font-mono text-[11px] shrink-0 text-[var(--primary)]">' + bh.yr + '</span>' +
              '</div>' +
              '<div class="text-[11px] text-[var(--muted-foreground)] truncate">' +
                bh.style + ' · ' + bh.owner +
              '</div>' +
            '</div>' +
          '</div>';

        btn.addEventListener('click', function () {
          visitHome(bh);
        });
        elHouseList.appendChild(btn);
      }

      if (elHouseMoreBtn) {
        if (matches.length > showCount) {
          elHouseMoreBtn.classList.remove('hidden');
          elHouseMoreBtn.textContent = 'Show More (' + (matches.length - showCount) + ' remaining)';
        } else {
          elHouseMoreBtn.classList.add('hidden');
        }
      }
    }

    if (elHouseSearch) {
      elHouseSearch.addEventListener('input', function () {
        houseDisplayLimit = 75;
        renderHouseList();
      });
    }
    if (elHouseStreet) {
      elHouseStreet.addEventListener('change', function () {
        houseDisplayLimit = 75;
        renderHouseList();
      });
    }
    if (elHouseStyle) {
      elHouseStyle.addEventListener('change', function () {
        houseDisplayLimit = 75;
        renderHouseList();
      });
    }
    if (elHouseMoreBtn) {
      elHouseMoreBtn.addEventListener('click', function () {
        houseDisplayLimit += 100;
        renderHouseList();
      });
    }

    // ------------------------------------------------------------------------
    // Floating 3D House & Building Information Popup Controller
    // ------------------------------------------------------------------------
    // Group all 720 book houses by street sorted by house number for instant neighbor-hopping!
    const housesByStreetSorted = {};
    allHouses.forEach(function (h) {
      if (!housesByStreetSorted[h.street]) housesByStreetSorted[h.street] = [];
      housesByStreetSorted[h.street].push(h);
    });
    Object.keys(housesByStreetSorted).forEach(function (stKey) {
      housesByStreetSorted[stKey].sort(function (a, b) {
        const na = parseInt(a.addr, 10) || 0;
        const nb = parseInt(b.addr, 10) || 0;
        return na !== nb ? na - nb : a.id - b.id;
      });
    });

    function getPioneerStreetHint(streetName) {
      if (!streetName) return '';
      const aveNames = {
        'First Avenue': '1st Ave · 1857 Plat D "Fruit Street"',
        'Second Avenue': '2nd Ave · 1857 Plat D "Garden Street"',
        'Third Avenue': '3rd Ave · 1857 Plat D "Bluff Street" (1889 Trolley Blvd)',
        'Fourth Avenue': '4th Ave · 1857 Plat D "Wall Street" (1853 Adobe Wall)',
        'Fifth Avenue': '5th Ave · 1857 Plat D "Prospect Street"',
        'Sixth Avenue': '6th Ave · 1857 Plat D "High Street" (1880 Canal & Trolley)',
        'Seventh Avenue': '7th Ave · 1857 Plat D "Mountain Street"'
      };
      if (aveNames[streetName]) return aveNames[streetName];
      const m = streetName.match(/^([A-U])\s+Street$/);
      if (m) {
        const li = Geo.PLAT_D_LETTERS.indexOf(m[1]);
        if (li >= 0 && li <= 16) {
          return '1857 Plat D Pioneer Name: ' + Geo.formatLetterName(li, 1870);
        }
      }
      return '';
    }

    function closeBuildingPopup() {
      if (elHousePopup) elHousePopup.classList.add('hidden');
      renderer.state.selectedHouseId = null;
      renderer.state.selectedLot = null;
    }

    if (elClosePopupBtn) {
      elClosePopupBtn.addEventListener('click', closeBuildingPopup);
    }
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (elBlenderModal && !elBlenderModal.classList.contains('hidden')) {
          closeBlenderModal();
        } else if (elPhotoLightbox && !elPhotoLightbox.classList.contains('hidden')) {
          closePhotoLightbox();
        } else if (elHousePopup && !elHousePopup.classList.contains('hidden')) {
          closeBuildingPopup();
        }
      }
    });

    function visitHome(bh) {
      setPlaying(false);
      if (isTourAutoWalking) setTourAutoWalk(false);
      if (renderer.state.walkMode) renderer.exitWalkMode(false);
          currentSelectedHouse = bh;
          renderer.state.selectedHouseId = bh.id;
          if (renderer.state.currentYear < bh.yr) {
            setYear(bh.yr, true);
          }
          renderer.focusHouse(bh);
          if (bh.footprint) renderer.flyTo({pitch:0.58,distance:bh.stories>=2?3.25:2.55});
          renderSelectedHouseCard();
          renderHouseList();
          openBuildingPopup({ kind: 'house', item: bh });
    }
    const guide = document.getElementById('blockGuide');
    const choose = document.getElementById('blockAddress');
    const drawing = document.getElementById('blockDrawing');
    const historic = Geo.BOOK_HOUSES.filter(h => h.footprint).sort((a,b)=>a.street.localeCompare(b.street)||parseInt(a.addr)-parseInt(b.addr));
    function showBlock(addr) {
      setPlaying(false);
      if (isTourAutoWalking) setTourAutoWalk(false);
      document.getElementById('mapSettings').open = false;
      choose.value = addr || '326 K Street';
      selectBlockHome();
      if (!guide.open) guide.showModal();
    }
    function selectBlockHome() {
      const h = historic.find(b => b.addr===choose.value);
      if (!h) return;
      drawing.querySelectorAll('.house').forEach(el=>el.classList.toggle('chosen',Number(el.dataset.home)===h.id));
      document.getElementById('blockStory').textContent = h.yr+' · '+h.style+' · '+h.desc.split('. ')[0].replace(/[.]?$/,'.');
    }
    if (guide && Geo.blockPlan && historic.length) {
      const svg = (tag,props,label) => {
        const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
        for(const key in props)node.setAttribute(key,props[key]);
        if(label)node.textContent=label;
        drawing.appendChild(node);
        return node;
      };
      for(const h of historic) choose.add(new Option(h.addr+' · '+h.yr,h.addr));
      for(const [i,x] of [0,412.5,825].entries()){
        const road={stroke:'#fffdf8','stroke-width':42};
        svg('line',{...road,x1:x,x2:x,y1:-25,y2:850});
        svg('line',{...road,y1:x,y2:x,x1:-22,x2:847});
      }
      for(const [addr,ring] of Geo.blockPlan){
        const h=historic.find(b=>b.addr===addr);
        const poly=svg('polygon',{points:ring.map(([x,y])=>x+','+(825-y)).join(' '),fill:'#c3bdb0'});
        if(!h)continue;
        poly.dataset.home=h.id;
        poly.setAttribute('class','house');
        const title=document.createElementNS('http://www.w3.org/2000/svg','title');
        title.textContent=addr;
        poly.appendChild(title);
        poly.addEventListener('click',()=>{choose.value=addr;selectBlockHome()});
        svg('text',{x:(h.east-55.125)*100,y:825-(h.north-20.625)*100+5,'text-anchor':'middle','font-size':17,'font-weight':700,fill:'white','pointer-events':'none'},String(parseInt(addr)));
      }
      for(const [i,x] of [0,412.5,825].entries()){
        const label={fill:'#3b5151','text-anchor':'middle','font-size':23,'font-weight':600};
        svg('text',{...label,x:412.5,y:x+8},['7th Avenue','6th Avenue','5th Avenue'][i]);
        for (const y of [206,619])svg('text',{...label,transform:'translate('+x+' '+y+') rotate(-90)',y:8},'JKL'[i]+' Street');
      }
      choose.onchange=selectBlockHome;
      document.getElementById('blockOpen').onclick=()=>showBlock();
      document.getElementById('blockClose').onclick=()=>guide.close();
      document.getElementById('blockVisit').onclick=()=>{
        guide.close();
        panelOpen=false;
        syncPanelVisibility();
        visitHome(historic.find(h=>h.addr===choose.value));
      };
      document.addEventListener('click',e=>{
        const link=e.target.closest('[data-block-home]');
        if(link)showBlock(Geo.BOOK_HOUSES[Number(link.dataset.blockHome)].addr);
      });
      if(location.hash==='#k-street')showBlock();
    }
    function locationCaption(h) {
      const side = h.street === 'Canyon Road' ? '' :
        ({W:'East', E:'West', S:'North', N:'South'})[h.orient] + ' side of ' + h.street + ' · ';
      return '<div class="text-[11px] mt-1">' + side +
        (h.footprint ? 'Model fitted to a modern Utah building outline' : h.estimatedLocation ? 'Estimated location' : 'Approximate placement from county address points') + '</div>' +
        (h.footprint ? '<button class="blockRef" data-block-home="'+h.id+'">Block map</button>' : '') +
        '<a class="blockRef" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(h.addr+', Salt Lake City, UT 84103')+'">Google Maps</a>' +
        '<a class="blockRef" target="_blank" rel="noopener" href="https://earth.google.com/web/search/'+encodeURIComponent(h.addr+', Salt Lake City, UT 84103')+'">Google Earth</a>';
    }
    function openBuildingPopup(payload) {
      if (!elHousePopup || !elPopupBody || !elPopupFooter || !payload) return;
      // On narrow mobile screens, collapse the bottom drawer so the 3D house & popup card aren't overlapped
      if (window.innerWidth <= 850 && panelOpen) {
        panelOpen = false;
        syncPanelVisibility();
      }
      elHousePopup.classList.remove('hidden');
      const baseOriginFt = Math.round(Geo.getElevationFeet(0, 0));

      if (payload.kind === 'house') {
        const h = payload.item;
        const elevFt = Math.round(Geo.getElevationFeet(h.east, h.north));
        const gainFt = elevFt - baseOriginFt;
        const pioneerHint = getPioneerStreetHint(h.street);

        elPopupBadge.textContent = 'LeSieur Book Site #' + (h.id + 1) + ' of 720 · Built ' + h.yr;

        const details = [];
        details.push(
          '<div class="well-3d p-1.5 rounded-lg">' +
            '<div class="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">Original Owner</div>' +
            '<div class="font-semibold text-[var(--foreground)] mt-0.5">' + h.owner + '</div>' +
          '</div>'
        );
        details.push(
          '<div class="well-3d p-1.5 rounded-lg">' +
            '<div class="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">Bench Elevation</div>' +
            '<div class="font-mono font-semibold text-[var(--foreground)] mt-0.5">' + elevFt.toLocaleString() + ' ft (+' + gainFt + ' ft)</div>' +
          '</div>'
        );
        if (h.arch) {
          details.push(
            '<div class="well-3d p-1.5 rounded-lg col-span-2">' +
              '<div class="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">Architect</div>' +
              '<div class="font-medium text-[var(--foreground)] mt-0.5">' + h.arch + (h.bldr ? ' · <span class="text-[var(--muted-foreground)]">Builder:</span> ' + h.bldr : '') + '</div>' +
            '</div>'
          );
        } else if (h.bldr) {
          details.push(
            '<div class="well-3d p-1.5 rounded-lg col-span-2">' +
              '<div class="text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">Builder</div>' +
              '<div class="font-medium text-[var(--foreground)] mt-0.5">' + h.bldr + '</div>' +
            '</div>'
          );
        }

        const popupPhotoUrl = renderer.getBookPhotoUrl(h.id);
        const popupPhotoHtml = popupPhotoUrl
          ? '<div id="popupHousePhotoBanner" class="photo-lens-3d relative rounded-xl overflow-hidden border border-[var(--border)] cursor-pointer" title="Click to view full photograph from LeSieur book">' +
              '<img src="' + popupPhotoUrl + '" alt="' + h.addr + '" class="w-full h-40 object-cover block" />' +
              '<div class="glass-3d absolute inset-x-1.5 bottom-1.5 z-10 px-2 py-1 rounded-lg flex items-center justify-between text-[10px] text-[var(--foreground)]">' +
                '<span class="font-medium truncate">Book Photograph · The Avenues of SLC</span>' +
                '<span class="font-bold text-[var(--primary)] shrink-0">Enlarge ⤢</span>' +
              '</div>' +
            '</div>'
          : '';

        elPopupBody.innerHTML =
          popupPhotoHtml +
          '<div>' +
            '<h3 class="text-base font-extrabold text-[var(--foreground)] leading-tight">' + h.addr + '</h3>' + locationCaption(h) +
            '<div class="text-xs font-semibold text-[var(--primary)] mt-0.5">' + h.style + ' · ' + h.stories + '-Story</div>' +
            (pioneerHint ? '<div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">' + pioneerHint + '</div>' : '') +
          '</div>' +
          '<div class="grid grid-cols-2 gap-1.5">' + details.join('') + '</div>' +
          '<p class="text-xs text-[var(--foreground)] leading-relaxed pt-0.5">' + h.desc + '</p>';

        const elPopupPhotoBanner = document.getElementById('popupHousePhotoBanner');
        if (elPopupPhotoBanner) {
          elPopupPhotoBanner.addEventListener('click', function () {
            openPhotoLightbox(h);
          });
        }

        // Street Neighbor Navigation buttons!
        const siblings = housesByStreetSorted[h.street] || [h];
        const curPos = siblings.findIndex(function (x) { return x.id === h.id; });
        const prevH = siblings.length > 1 ? siblings[(curPos - 1 + siblings.length) % siblings.length] : null;
        const nextH = siblings.length > 1 ? siblings[(curPos + 1) % siblings.length] : null;

        elPopupFooter.innerHTML =
          '<button id="popupPrevNeighborBtn" type="button" class="btn-3d px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--foreground)] truncate' + (prevH ? '' : ' opacity-50 cursor-not-allowed') + '" ' + (prevH ? '' : 'disabled') + '>' +
            (prevH ? '← ' + prevH.shortAddr : '←') +
          '</button>' +
          '<button id="popupCloserBtn" type="button" class="btn-3d-primary px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0">' +
            'Porch Zoom' +
          '</button>' +
          '<button id="popupWalkHereBtn" type="button" class="btn-3d px-2.5 py-1 rounded-md text-[11px] font-bold text-[var(--primary)] shrink-0">' +
            'Walk Street' +
          '</button>' +
          '<button id="popupNextNeighborBtn" type="button" class="btn-3d px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--foreground)] truncate' + (nextH ? '' : ' opacity-50 cursor-not-allowed') + '" ' + (nextH ? '' : 'disabled') + '>' +
            (nextH ? nextH.shortAddr + ' →' : '→') +
          '</button>';

        const btnPrev = document.getElementById('popupPrevNeighborBtn');
        const btnNext = document.getElementById('popupNextNeighborBtn');
        const btnCloseUp = document.getElementById('popupCloserBtn');
        const btnWalkHere = document.getElementById('popupWalkHereBtn');
        if (btnPrev && prevH) {
          btnPrev.addEventListener('click', function () {
            if (renderer.state.currentYear < prevH.yr) setYear(prevH.yr, true);
            renderer.focusHouse(prevH);
            renderer.onSelectHouse(prevH);
          });
        }
        if (btnNext && nextH) {
          btnNext.addEventListener('click', function () {
            if (renderer.state.currentYear < nextH.yr) setYear(nextH.yr, true);
            renderer.focusHouse(nextH);
            renderer.onSelectHouse(nextH);
          });
        }
        if (btnCloseUp) {
          btnCloseUp.addEventListener('click', function () {
            renderer.porchZoomHouse(h);
          });
        }
        if (btnWalkHere) {
          btnWalkHere.addEventListener('click', function () {
            const spot = renderer._streetSpotInFrontOf(h, 0.88);
            renderer.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.10 });
          });
        }
        return;
      }

      if (payload.kind === 'landmark') {
        const lm = payload.item;
        let lmE = lm.east, lmN = lm.north;
        if (lm.id === 'white-chapel' && renderer.state.currentYear >= 1979) { lmE = 11.4; lmN = 23.6; }
        const elevFt = Math.round(Geo.getElevationFeet(lmE, lmN));
        const gainFt = elevFt - baseOriginFt;

        elPopupBadge.textContent = 'Historic Salt Lake Monument · Est. ' + lm.yearBuilt + (lm.yearEnd ? '–' + lm.yearEnd : '');
        elPopupBody.innerHTML =
          '<div>' +
            '<h3 class="text-base font-extrabold text-[var(--foreground)] leading-tight">' + lm.name + '</h3>' +
            '<div class="text-xs font-semibold text-[var(--primary)] mt-0.5">' + lm.style + '</div>' +
            '<div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">' + lm.address + ' · <span class="font-mono">' + elevFt.toLocaleString() + ' ft (' + (gainFt >= 0 ? '+' : '') + gainFt + ' ft)</span></div>' +
          '</div>' +
          '<p class="text-xs text-[var(--foreground)] leading-relaxed pt-1">' + lm.summary + '</p>';

        elPopupFooter.innerHTML =
          '<div class="flex items-center gap-1.5 w-full">' +
            '<button id="popupCloserBtn" type="button" class="btn-3d-primary flex-1 py-1.5 px-2.5 rounded-md text-xs font-bold">' +
              'Close-Up Zoom' +
            '</button>' +
            '<button id="popupWalkHereBtn" type="button" class="btn-3d flex-1 py-1.5 px-2.5 rounded-md text-xs font-bold text-[var(--primary)]">' +
              'Walk Street Here' +
            '</button>' +
          '</div>';
        const btnCloseUp = document.getElementById('popupCloserBtn');
        const btnWalkLm = document.getElementById('popupWalkHereBtn');
        if (btnCloseUp) {
          btnCloseUp.addEventListener('click', function () {
            renderer.focusLandmark(lm);
            renderer.flyTo({ distance: 6.5, pitch: 0.16 });
          });
        }
        if (btnWalkLm) {
          btnWalkLm.addEventListener('click', function () {
            const spot = renderer._streetSpotInFrontOf({ east: lmE, north: lmN, orient: 'S' }, 1.55);
            renderer.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.16 });
          });
        }
        return;
      }

      if (payload.kind === 'lot') {
        const lot = payload.item;
        const elevFt = Math.round(Geo.getElevationFeet(lot.east, lot.north));
        const gainFt = elevFt - baseOriginFt;
        const nearH = (lot.nearestHouseId !== undefined && allHouses[lot.nearestHouseId]) ? allHouses[lot.nearestHouseId] : null;

        elPopupBadge.textContent = (lot.isNamedCivic ? 'Salt Lake Landmark Tower' : 'Contextual Neighborhood Lot') + ' · Built ' + lot.yr;
        elPopupBody.innerHTML =
          '<div>' +
            '<h3 class="text-base font-extrabold text-[var(--foreground)] leading-tight">' + (lot.title || lot.addr) + '</h3>' +
            '<div class="text-xs font-semibold text-[var(--primary)] mt-0.5">' + lot.style + '</div>' +
            '<div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">' + (lot.title ? lot.addr + ' · ' : '') + lot.neighborhood + ' · <span class="font-mono">' + elevFt.toLocaleString() + ' ft (' + (gainFt >= 0 ? '+' : '') + gainFt + ' ft)</span></div>' +
          '</div>' +
          '<p class="text-xs text-[var(--foreground)] leading-relaxed pt-1">' + lot.desc + '</p>';

        if (nearH && !lot.isNamedCivic) {
          elPopupFooter.innerHTML =
            '<button id="popupNearestBookBtn" type="button" class="btn-3d-primary w-full py-1.5 px-2.5 rounded-md text-[11px] font-bold truncate">' +
              'Nearest Book Site: ' + nearH.addr + ' (' + lot.nearestDistFt + ' ft) →' +
            '</button>';
          const btnNear = document.getElementById('popupNearestBookBtn');
          if (btnNear) {
            btnNear.addEventListener('click', function () {
              if (renderer.state.currentYear < nearH.yr) setYear(nearH.yr, true);
              renderer.focusHouse(nearH);
              renderer.onSelectHouse(nearH);
            });
          }
        } else {
          elPopupFooter.innerHTML =
            '<div class="flex items-center gap-1.5 w-full">' +
              '<button id="popupCloserBtn" type="button" class="btn-3d-primary flex-1 py-1.5 px-2.5 rounded-md text-xs font-bold">' +
                'Porch Zoom' +
              '</button>' +
              '<button id="popupWalkHereBtn" type="button" class="btn-3d flex-1 py-1.5 px-2.5 rounded-md text-xs font-bold text-[var(--primary)]">' +
                'Walk Street' +
              '</button>' +
            '</div>';
          const btnCloseUp = document.getElementById('popupCloserBtn');
          const btnWalkLot = document.getElementById('popupWalkHereBtn');
          if (btnCloseUp) {
            btnCloseUp.addEventListener('click', function () {
              renderer.porchZoomHouse(lot);
            });
          }
          if (btnWalkLot) {
            btnWalkLot.addEventListener('click', function () {
              const spot = renderer._streetSpotInFrontOf(lot, lot.stories >= 8 ? 1.8 : 0.92);
              renderer.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.10 });
            });
          }
        }
      }
    }

    renderer.onSelectHouse = function (house) {
      currentSelectedHouse = house;
      renderer.state.selectedHouseId = house.id;
      if (renderer.state.currentYear < house.yr) {
        setYear(house.yr, true);
      }
      renderSelectedHouseCard();
      if (activeTab === 'houses') {
        renderHouseList();
      }
      openBuildingPopup({ kind: 'house', item: house });
    };

    // ------------------------------------------------------------------------
    // First-Person Street-Walk Mode UI & Corner Teleporters (Works in ANY Year!)
    // ------------------------------------------------------------------------
    const WALK_CORNERS = {
      '3rdAveE':       { east: 34.5,   north: 12.375, yaw: Math.PI * 0.5, pitch: 0.05 },
      'bartonB':       { east: 22.125, north: 12.6,   yaw: 0.55,          pitch: 0.08 },
      'cathedralC':    { east: 26.25,  north: 0.0,    yaw: -0.35,         pitch: 0.18 },
      'darlington1st': { east: 88.125, north: 4.125,  yaw: 0.45,          pitch: 0.08 },
      'canyonRim6th':  { east: 18.0,   north: 24.75,  yaw: -2.25,         pitch: -0.06 },
      'downtownVistaE':{ east: 34.5,   north: 33.0,   yaw: Math.PI,       pitch: -0.08 },
      'meridian00':    { east: 0.0,    north: 0.0,    yaw: -0.55,         pitch: 0.14 },
      'eleventhE':     { east: 34.5,   north: 45.375, yaw: Math.PI * 0.5, pitch: 0.05 }
    };

    function formatCompass(yaw) {
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      let a = yaw % (Math.PI * 2);
      if (a < 0) a += Math.PI * 2;
      const idx = Math.round((a / (Math.PI * 2)) * 8) % 8;
      return dirs[idx];
    }

    function describeWalkPosition(east, north, yaw, yr) {
      const yrInt = Math.floor(yr);
      const elevFt = Math.round(Geo.getElevationFeet(east, north));
      const compass = formatCompass(yaw);
      if (east >= 14.0 && east <= 106.5 && north >= -1.2 && north <= 75.5) {
        const aveIdx = Math.max(0, Math.min(18, Math.round(north / 4.125)));
        const letIdx = Math.max(0, Math.min(21, Math.round((east - 18.0) / 4.125)));
        const aveName = Geo.formatAvenueName(aveIdx, yrInt);
        const stName = Geo.formatLetterName(letIdx, yrInt);
        return aveName + ' & ' + stName + ' · ' + compass + ' · ' + elevFt.toLocaleString() + ' ft (' + yrInt + ')';
      }
      if (north < 1.5 && east >= -17 && east <= 16) {
        return 'Downtown Plat A Grid · ' + compass + ' · ' + elevFt.toLocaleString() + ' ft (' + yrInt + ')';
      }
      if (east < 15 && north >= 8) {
        return 'Capitol Hill / City Creek · ' + compass + ' · ' + elevFt.toLocaleString() + ' ft (' + yrInt + ')';
      }
      return 'East Bench Foothills · ' + compass + ' · ' + elevFt.toLocaleString() + ' ft (' + yrInt + ')';
    }

    let lastWalkNearKey = '';

    function updateWalkNearestPhotoHUD(yr) {
      if (!elWalkNearestPhotoBar) return;
      const found = renderer.findNearestVisibleBookHouse(3.8);
      const yrInt = Math.floor(yr);
      if (!found) {
        const emptyKey = 'none-' + yrInt;
        if (lastWalkNearKey !== emptyKey) {
          lastWalkNearKey = emptyKey;
          elWalkNearestPhotoBar.innerHTML =
            '<div class="text-[11px] text-[var(--muted-foreground)] py-0.5">' +
              'No standing LeSieur book house immediately ahead in <span class="font-mono font-semibold text-[var(--foreground)]">' + yrInt + '</span> — walk down the block or scrub the timeline forward!' +
            '</div>';
        }
        return;
      }

      const nh = found.house;
      const nextKey = 'house-' + nh.id;
      if (lastWalkNearKey !== nextKey) {
        lastWalkNearKey = nextKey;
        const pUrl = renderer.getBookPhotoUrl(nh.id);
        elWalkNearestPhotoBar.innerHTML =
          '<div class="flex items-center gap-2">' +
            (pUrl
              ? '<div id="walkNearThumbImg" title="Click to enlarge book photograph" class="photo-lens-3d relative w-20 h-14 rounded-lg overflow-hidden border border-[var(--primary)] cursor-pointer shrink-0">' +
                  '<img src="' + pUrl + '" alt="' + nh.addr + '" class="w-full h-full object-cover block" />' +
                '</div>'
              : '') +
            '<div class="min-w-0 flex-1">' +
              '<div class="flex items-center justify-between gap-1">' +
                '<span class="text-[10px] font-mono uppercase tracking-wider text-[var(--primary)] font-bold">Ahead · <span id="walkNearDistTxt">' + found.distFt + ' ft</span></span>' +
                '<span class="text-[10px] font-mono text-[var(--muted-foreground)]">Built ' + nh.yr + '</span>' +
              '</div>' +
              '<div class="text-xs font-bold text-[var(--foreground)] truncate">' + nh.addr + '</div>' +
              '<div class="text-[11px] text-[var(--muted-foreground)] truncate">' + nh.style + '</div>' +
              '<div class="flex items-center gap-1.5 mt-1">' +
                '<button id="walkNearInspectBtn" type="button" class="btn-3d px-2 py-0.5 rounded-md text-[10px] font-bold text-[var(--foreground)]">Story Card</button>' +
                '<button id="walkNearZoomPhotoBtn" type="button" class="btn-3d px-2 py-0.5 rounded-md text-[10px] font-bold text-[var(--primary)]">Photo ⤢</button>' +
              '</div>' +
            '</div>' +
          '</div>';

        const thumbEl = document.getElementById('walkNearThumbImg');
        const inspectEl = document.getElementById('walkNearInspectBtn');
        const zoomPhEl = document.getElementById('walkNearZoomPhotoBtn');
        if (thumbEl) thumbEl.addEventListener('click', function () { openPhotoLightbox(nh); });
        if (zoomPhEl) zoomPhEl.addEventListener('click', function () { openPhotoLightbox(nh); });
        if (inspectEl) {
          inspectEl.addEventListener('click', function () {
            renderer.onSelectHouse(nh);
          });
        }
      } else {
        const distSpan = document.getElementById('walkNearDistTxt');
        if (distSpan) distSpan.textContent = found.distFt + ' ft';
      }
    }

    renderer.onWalkModeChange = function (walking) {
      if (elWalkHudBar) elWalkHudBar.classList.toggle('hidden', !walking);
      if (walking) {
        lastWalkNearKey = '';
        syncStreetPhotosButtons();
        updateWalkNearestPhotoHUD(renderer.state.currentYear);
      }
      if (elWalkModeBtn) {
        elWalkModeBtn.textContent = walking ? 'Exit Walk' : 'Walk Streets';
        elWalkModeBtn.className = walking
          ? 'btn-3d btn-3d-active px-2.5 py-1 rounded-md font-bold text-[var(--primary)]'
          : 'btn-3d-primary px-2.5 py-1 rounded-md font-bold';
      }
      if (elNavHintText) {
        elNavHintText.innerHTML = walking
          ? 'Click the street to move · Drag to look around · Select a house for its story'
          : 'Drag to rotate · Shift + drag to pan · Scroll to zoom';
      }
    };

    renderer.onWalkerUpdate = function (east, north, yaw, yr) {
      if (elWalkLocationText) {
        elWalkLocationText.textContent = describeWalkPosition(east, north, yaw, yr);
      }
      updateWalkNearestPhotoHUD(yr);
    };

    if (elWalkPhotosToggleBtn) {
      elWalkPhotosToggleBtn.addEventListener('click', function () {
        renderer.state.showStreetPhotos = !renderer.state.showStreetPhotos;
        syncStreetPhotosButtons();
      });
    }

    if (elWalkModeBtn) {
      elWalkModeBtn.addEventListener('click', function () {
        if (renderer.state.walkMode) {
          renderer.exitWalkMode(false);
        } else {
          setTourAutoWalk(false);
          renderer.enterWalkMode({});
        }
      });
    }
    if (elWalkExitHudBtn) {
      elWalkExitHudBtn.addEventListener('click', function () {
        renderer.exitWalkMode(false);
      });
    }

    function bindHoldButton(btn, field, val) {
      if (!btn) return;
      function startHold(e) {
        e.preventDefault();
        renderer.walker.moveInput[field] = val;
      }
      function endHold() {
        if (renderer.walker.moveInput[field] === val) {
          renderer.walker.moveInput[field] = 0;
        }
      }
      btn.addEventListener('mousedown', startHold);
      btn.addEventListener('touchstart', startHold, { passive: false });
      window.addEventListener('mouseup', endHold);
      window.addEventListener('touchend', endHold);
      btn.addEventListener('mouseleave', endHold);
    }

    bindHoldButton(elWalkFwdBtn, 'fwd', 1);
    bindHoldButton(elWalkBackBtn, 'fwd', -1);
    bindHoldButton(elWalkTurnLeftBtn, 'turn', -1);
    bindHoldButton(elWalkTurnRightBtn, 'turn', 1);

    if (elWalkSpotSelect) {
      elWalkSpotSelect.addEventListener('change', function (e) {
        const sp = WALK_CORNERS[e.target.value];
        if (!sp) return;
        renderer.enterWalkMode({ east: sp.east, north: sp.north, yaw: sp.yaw, pitch: sp.pitch, instant: true });
        e.target.value = '';
      });
    }

    renderer.onSelectLot = function (lot) {
      if (renderer.state.currentYear < lot.yr) {
        setYear(lot.yr, true);
      }
      openBuildingPopup({ kind: 'lot', item: lot });
    };

    // Live 3D Trolley Evolution Jump & Ride Controls (1872 Mule Car -> 1889 Green Trolley -> 1928 UL&T Car #607)
    function rideTrolleyEra(targetYr) {
      setPlaying(false);
      renderer.state.showWaterTransit = true;
      const wtBox = document.getElementById('layerWaterTransit');
      if (wtBox) wtBox.checked = true;
      setYear(targetYr, true);
      // Render once or jump to trolley corridor, then enable live followTrolley tracking!
      renderer.flyTo({
        targetEast: 36.0,
        targetNorth: 12.375,
        yaw: -0.46,
        pitch: 0.37,
        distance: 19
      });
      renderer.state.followTrolley = true;
    }
    if (elTrolley1872Btn) elTrolley1872Btn.addEventListener('click', function () { rideTrolleyEra(1878); });
    if (elTrolley1889Btn) elTrolley1889Btn.addEventListener('click', function () { rideTrolleyEra(1896); });
    if (elTrolley1925Btn) elTrolley1925Btn.addEventListener('click', function () { rideTrolleyEra(1928); });

    // ------------------------------------------------------------------------
    // 5 Curated 3D Historic Walking Tours Controller
    // ------------------------------------------------------------------------
    const allTours = Geo.WALKING_TOURS || [];
    let currentTour = allTours[0] || null;
    let currentTourStopIdx = 0;

    if (elTourSelect && allTours.length > 0) {
      allTours.forEach(function (t) {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.title + ' (' + t.stops.length + ' stops)';
        elTourSelect.appendChild(opt);
      });
    }

    function setTourAutoWalk(nextWalk) {
      isTourAutoWalking = nextWalk;
      tourAutoWalkTimer = 0;
      if (elTourPlayBtn) {
        elTourPlayBtn.textContent = isTourAutoWalking ? '❚❚ Pause Walk' : '▶ Auto-Walk Tour';
      }
      if (isTourAutoWalking) {
        setPlaying(false);
        goToTourStop(currentTourStopIdx, true);
      }
    }

    function ensureStopVisibleInTimeline(stop) {
      if (!stop) return;
      const yr = renderer.state.currentYear;
      if (stop.yrEnd && stop.yrEnd < 9000 && (yr < stop.yr || yr > stop.yrEnd)) {
        // e.g. Anderson's Tower (1884–1932) -> jump into its active era so the stone tower stands tall!
        setYear(Math.min(stop.yrEnd - 4, Math.max(stop.yr + 2, 1905)), true);
      } else if (yr < stop.yr) {
        setYear(stop.yr, true);
      }
    }

    function renderTourUI() {
      if (!currentTour || !elTourActiveStopCard) return;
      if (elTourSelect) elTourSelect.value = currentTour.id;
      if (elTourSummary) elTourSummary.textContent = currentTour.summary;
      if (elTourMetaBar) {
        elTourMetaBar.innerHTML =
          '<span>' + currentTour.stops.length + ' Stops</span>' +
          '<span>·</span>' +
          '<span>' + currentTour.distanceMiles + ' mi walk</span>' +
          '<span>·</span>' +
          '<span>+' + currentTour.climbFt + ' ft climb</span>' +
          '<span>·</span>' +
          '<span>' + currentTour.eraSpan + '</span>';
      }
      if (elTourClearBtn) {
        elTourClearBtn.textContent = renderer.state.showTourRoute && renderer.state.activeTourId ? 'Hide Path' : 'Show Path';
      }

      const st = currentTour.stops[currentTourStopIdx] || currentTour.stops[0];
      const baseFt = Math.round(Geo.getElevationFeet(0, 0));
      const gainFt = st.elevFt - baseFt;

      const tourPhotoUrl = st.house ? renderer.getBookPhotoUrl(st.house.id) : null;
      const tourPhotoHtml = tourPhotoUrl
        ? '<div id="tourStopPhotoBanner" class="photo-lens-3d relative rounded-xl overflow-hidden border border-[var(--border)] cursor-pointer" title="Click to enlarge book photograph">' +
            '<img src="' + tourPhotoUrl + '" alt="' + st.addr + '" class="w-full h-36 object-cover block" />' +
            '<span class="glass-3d absolute bottom-1.5 right-1.5 z-10 px-2 py-0.5 rounded-md text-[10px] font-semibold text-[var(--foreground)]">Enlarge Photo ⤢</span>' +
          '</div>'
        : '';

      elTourActiveStopCard.innerHTML =
        '<div class="space-y-1.5">' +
          tourPhotoHtml +
          '<div class="flex items-center justify-between gap-2">' +
            '<span class="px-2 py-0.5 rounded text-[11px] font-bold text-white" style="background:' + currentTour.hexColor + '">' +
              'Stop ' + (currentTourStopIdx + 1) + ' of ' + currentTour.stops.length +
            '</span>' +
            '<span class="text-xs font-mono text-[var(--muted-foreground)]">Built ' + st.yr + (st.yrEnd < 9000 ? '–' + st.yrEnd : '') + ' · ' + st.elevFt.toLocaleString() + ' ft (+' + gainFt + ' ft)</span>' +
          '</div>' +
          '<div>' +
            '<h4 class="text-sm font-bold text-[var(--foreground)] leading-snug">' + st.addr + '</h4>' +
            '<div class="text-xs font-medium text-[var(--primary)]">' + st.title + ' · ' + st.style + '</div>' +
            (st.creator ? '<div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">' + st.creator + '</div>' : '') +
          '</div>' +
          '<p class="text-xs text-[var(--foreground)] leading-relaxed">' + st.note + '</p>' +
          '<p class="text-[11px] text-[var(--muted-foreground)] leading-relaxed border-t border-[var(--border)] pt-1.5">' + st.bookDesc + '</p>' +
        '</div>';

      const elTourPhotoBanner = document.getElementById('tourStopPhotoBanner');
      if (elTourPhotoBanner && st.house) {
        elTourPhotoBanner.addEventListener('click', function () {
          openPhotoLightbox(st.house);
        });
      }

      if (elTourStopList) {
        elTourStopList.innerHTML = '';
        currentTour.stops.forEach(function (stopItem, idx) {
          const isCur = idx === currentTourStopIdx;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className =
            'btn-3d w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 text-[var(--foreground)] ' +
            (isCur ? 'btn-3d-active' : '');

          btn.innerHTML =
            '<span class="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ' +
              (isCur ? 'text-white' : 'bg-[var(--secondary)] border border-[var(--border)] text-[var(--muted-foreground)]') +
              '"' + (isCur ? ' style="background:' + currentTour.hexColor + '"' : '') + '>' +
              (idx + 1) +
            '</span>' +
            '<div class="min-w-0 flex-1">' +
              '<div class="flex items-center justify-between gap-1">' +
                '<span class="font-semibold truncate">' + stopItem.addr + '</span>' +
                '<span class="font-mono text-[11px] text-[var(--muted-foreground)] shrink-0">' + stopItem.yr + '</span>' +
              '</div>' +
              '<div class="text-[11px] text-[var(--muted-foreground)] truncate">' + stopItem.title + ' · ' + stopItem.style + '</div>' +
            '</div>';

          btn.addEventListener('click', function () {
            setTourAutoWalk(false);
            goToTourStop(idx, true);
          });
          elTourStopList.appendChild(btn);
        });
      }
    }

    function goToTourStop(stopIdx, flyCamera) {
      if (!currentTour) return;
      currentTourStopIdx = (stopIdx + currentTour.stops.length) % currentTour.stops.length;
      renderer.state.activeTourId = currentTour.id;
      renderer.state.activeTourStopIdx = currentTourStopIdx;
      renderer.state.showTourRoute = true;
      const trCheckbox = document.getElementById('layerTourRoute');
      if (trCheckbox) trCheckbox.checked = true;

      const st = currentTour.stops[currentTourStopIdx];
      ensureStopVisibleInTimeline(st);
      if (st.house) {
        currentSelectedHouse = st.house;
      }
      if (flyCamera) {
        renderer.focusTourStop(currentTour, currentTourStopIdx);
      }
      renderTourUI();
    }

    if (elTourSelect) {
      elTourSelect.addEventListener('change', function (e) {
        setTourAutoWalk(false);
        const next = allTours.find(function (t) { return t.id === e.target.value; });
        if (!next) return;
        currentTour = next;
        currentTourStopIdx = 0;
        renderer.state.activeTourId = currentTour.id;
        renderer.state.activeTourStopIdx = 0;
        renderer.state.showTourRoute = true;
        renderer.overviewTour(currentTour);
        renderTourUI();
      });
    }

    if (elTourOverviewBtn) {
      elTourOverviewBtn.addEventListener('click', function () {
        setTourAutoWalk(false);
        if (!currentTour) return;
        renderer.state.showTourRoute = true;
        renderer.overviewTour(currentTour);
        renderTourUI();
      });
    }

    if (elTourClearBtn) {
      elTourClearBtn.addEventListener('click', function () {
        setTourAutoWalk(false);
        if (renderer.state.activeTourId && renderer.state.showTourRoute) {
          renderer.state.showTourRoute = false;
        } else if (currentTour) {
          renderer.state.activeTourId = currentTour.id;
          renderer.state.showTourRoute = true;
        }
        const trCheckbox = document.getElementById('layerTourRoute');
        if (trCheckbox) trCheckbox.checked = renderer.state.showTourRoute;
        renderTourUI();
      });
    }

    if (elTourPrevBtn) {
      elTourPrevBtn.addEventListener('click', function () {
        setTourAutoWalk(false);
        goToTourStop(currentTourStopIdx - 1, true);
      });
    }

    if (elTourNextBtn) {
      elTourNextBtn.addEventListener('click', function () {
        setTourAutoWalk(false);
        goToTourStop(currentTourStopIdx + 1, true);
      });
    }

    if (elTourPlayBtn) {
      elTourPlayBtn.addEventListener('click', function () {
        setTourAutoWalk(!isTourAutoWalking);
      });
    }

    if (elOpenWalkingToursBtn) {
      elOpenWalkingToursBtn.addEventListener('click', function () {
        switchTab('tours');
        if (currentTour) {
          renderer.state.activeTourId = currentTour.id;
          renderer.state.showTourRoute = true;
          renderer.overviewTour(currentTour);
          renderTourUI();
        }
      });
    }

    renderer.onSelectTourStop = function (tour, stopIdx) {
      setTourAutoWalk(false);
      currentTour = tour;
      currentTourStopIdx = stopIdx;
      ensureStopVisibleInTimeline(tour.stops[stopIdx]);
      switchTab('tours');
      if (!panelOpen) {
        panelOpen = true;
        syncPanelVisibility();
      }
      renderTourUI();
    };

    // Update UI whenever currentYear changes
    let lastRenderedEraId = null;
    let lastStatsYearInt = -1;

    function updateYearUI(year, forceFull) {
      const yrInt = Math.floor(year);
      elYearReadout.textContent = String(yrInt);
      elYearSlider.value = String(year);

      const era = getEraForYear(yrInt);
      elEraBadge.textContent = era.title;

      if (yrInt !== lastStatsYearInt || forceFull) {
        lastStatsYearInt = yrInt;
        // Count active distinct buildings/structures in this year
        let activeCount = 0;
        const blds = worldData.buildings;
        for (let i = 0; i < blds.length; i++) {
          if ((blds[i].primary || blds[i].landmarkId) && yrInt >= blds[i].yearBuilt && yrInt <= blds[i].yearEnd) {
            activeCount++;
          }
        }
        elBuildingCount.textContent = activeCount.toLocaleString() + ' modeled buildings';

        if (yrInt < 1872) {
          elTransitStatus.textContent = 'Ox Wagon & Foot · Dry Bench';
        } else if (yrInt < 1889) {
          elTransitStatus.textContent = '1872 Mule-Drawn Streetcar Active';
        } else if (yrInt < 1916) {
          elTransitStatus.textContent = '1889 Green Electric Trolleys Active';
        } else if (yrInt <= 1945) {
          elTransitStatus.textContent = 'UL&T Steel Car #607 · 3rd/6th/9th Ave';
        } else if (yrInt < 1978) {
          elTransitStatus.textContent = 'Bus & Auto Foothill Era';
        } else {
          elTransitStatus.textContent = 'Historic District & Trails';
        }

        // Highlight active era pill
        const pills = elEraStrip.querySelectorAll('.era-pill');
        pills.forEach(function (p) {
          const active = p.dataset.eraId === era.id;
          p.className = active
            ? 'era-pill btn-3d-primary px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer'
            : 'era-pill btn-3d px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer';
        });

        if (activeTab === 'landmarks') {
          renderLandmarkInspector();
        } else if (activeTab === 'houses') {
          renderSelectedHouseCard();
          renderHouseList();
        }
      }

      if (era.id !== lastRenderedEraId || forceFull) {
        lastRenderedEraId = era.id;
        elStoryTitle.textContent = era.title;
        elStorySubtitle.textContent = era.subtitle;
        elStoryPop.textContent = era.populationEst;
        elStoryHomes.textContent = era.avenuesHomesEst;
        elStoryNarrative.textContent = era.narrative;
        elStoryHighlights.innerHTML = era.highlights.map(function (h) {
          return '<li class="flex items-start gap-1.5"><span class="text-[var(--primary)] font-bold">•</span><span>' + h + '</span></li>';
        }).join('');
      }
    }

    function setYear(yr, forceFull) {
      const clamped = Math.max(1847, Math.min(2026, yr));
      renderer.state.currentYear = clamped;
      updateYearUI(clamped, forceFull);
    }

    function setPlaying(nextPlaying) {
      if (nextPlaying && isTourAutoWalking) {
        setTourAutoWalk(false);
      }
      isPlaying = nextPlaying;
      elPlayBtnLabel.textContent = isPlaying ? 'Pause' : 'Play history';
      elPlayIcon.textContent = isPlaying ? '❚❚' : '▶';
      if (isPlaying) {
        if (renderer.state.currentYear >= 2025.8) {
          setYear(1847, true);
        }
        lastEraIdDuringPlay = getEraForYear(renderer.state.currentYear).id;
        if (guidedCameraOnPlay && !renderer.state.walkMode) {
          renderer.flyTo(getEraForYear(renderer.state.currentYear).camera);
        }
      }
    }

    // Controls bindings
    elPlayBtn.addEventListener('click', function () {
      setPlaying(!isPlaying);
    });

    elSpeedBtn.addEventListener('click', function () {
      speedMultiplier = speedMultiplier === 1 ? 2 : speedMultiplier === 2 ? 4 : 1;
      elSpeedBtn.textContent = speedMultiplier + '×';
    });

    elReset1847Btn.addEventListener('click', function () {
      setPlaying(false);
      setYear(1847, true);
      if (!renderer.state.walkMode) {
        renderer.flyTo(Geo.HISTORICAL_ERAS[0].camera);
      }
    });

    elYearSlider.addEventListener('input', function (e) {
      setPlaying(false);
      setYear(parseFloat(e.target.value), false);
    });

    elFrameEraBtn.addEventListener('click', function () {
      const era = getEraForYear(renderer.state.currentYear);
      renderer.flyTo(era.camera);
    });

    elGuidedTourToggle.addEventListener('change', function (e) {
      guidedCameraOnPlay = e.target.checked;
    });

    if (elShadingMode) {
      elShadingMode.addEventListener('change', function (e) {
        const mode = parseInt(e.target.value, 10) || 0;
        if (typeof renderer.setShadingMode === 'function') {
          renderer.setShadingMode(mode);
        } else {
          renderer.state.shadingMode = mode;
        }
      });
    }

    elColorMode.addEventListener('change', function (e) {
      const val = parseInt(e.target.value, 10);
      renderer.state.colorMode = val;
      elEraLegend.classList.toggle('hidden', val !== 1);
      if (val === 2) {
        renderer.state.showPlatOverlay = true;
        document.getElementById('layerPlatOverlay').checked = true;
      }
    });

    elAtmosphere.addEventListener('change', function (e) {
      renderer.state.atmosphere = parseInt(e.target.value, 10);
    });

    if (elRenderQuality) {
      elRenderQuality.value = String(renderer.state.renderQuality);
      elRenderQuality.addEventListener('change', function (e) {
        const q = parseInt(e.target.value, 10);
        if (typeof renderer.setRenderQuality === 'function') {
          renderer.setRenderQuality(isNaN(q) ? 2 : q);
        } else {
          renderer.state.renderQuality = isNaN(q) ? 2 : q;
        }
      });
    }

    elPresetSelect.addEventListener('change', function (e) {
      const preset = CAMERA_PRESETS[e.target.value];
      if (!preset) return;
      renderer.flyTo(preset);
      if (preset.enablePlatOverlay) {
        renderer.state.showPlatOverlay = true;
        document.getElementById('layerPlatOverlay').checked = true;
      }
    });

    Object.keys(layerMap).forEach(function (domId) {
      const checkbox = document.getElementById(domId);
      if (!checkbox) return;
      checkbox.checked = !!renderer.state[layerMap[domId]];
      checkbox.addEventListener('change', function (e) {
        renderer.state[layerMap[domId]] = e.target.checked;
        if (domId === 'layerStreetPhotos') syncStreetPhotosButtons();
      });
    });

    // Tabs & Collapsible Side Drawer
    function switchTab(tabName) {
      activeTab = tabName;
      elTabButtons.forEach(function (btn) {
        const active = btn.dataset.tab === tabName;
        btn.className =
          'flex-1 py-1.5 px-1 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap ' +
          (active
            ? 'border-[var(--primary)] text-[var(--foreground)]'
            : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]');
      });
      elTabPanes.forEach(function (pane) {
        pane.classList.toggle('hidden', pane.dataset.pane !== tabName);
      });
      if (tabName === 'landmarks') {
        renderLandmarkInspector();
      } else if (tabName === 'houses') {
        renderSelectedHouseCard();
        renderHouseList();
      } else if (tabName === 'tours') {
        if (currentTour && !renderer.state.activeTourId) {
          renderer.state.activeTourId = currentTour.id;
          renderer.state.activeTourStopIdx = currentTourStopIdx;
          renderer.state.showTourRoute = true;
        }
        renderTourUI();
      }
    }

    elTabButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.tab);
      });
    });

    function syncPanelVisibility() {
      elInspectorPanel.classList.toggle('hidden', !panelOpen);
      elTogglePanelBtn.textContent = panelOpen ? 'Hide Guide' : 'Open Guide';
    }

    const findHome = document.getElementById('findHome');
    if (findHome) findHome.addEventListener('click', function () {
      setPlaying(false);
      closeBuildingPopup();
      panelOpen = true;
      syncPanelVisibility();
      switchTab('houses');
      elHouseSearch.focus({ preventScroll: true });
    });
    elTogglePanelBtn.addEventListener('click', function () {
      panelOpen = !panelOpen;
      syncPanelVisibility();
    });

    window.addEventListener('resize', function () {
      renderer.resize();
    });
    window.addEventListener('themechange', function () {
      // Renderer reads document.documentElement.classList ('light') live each frame
    });

    // Initialize starting view at 1909 (Trolleys, Mansions, Cathedral & Plat D flourishing) or 1847?
    // Starting at 2026 Today or 1909? Wait: let's start at 2026 so the full 3D Avenues map is immediately rich and recognizable, with a prominent "Play 1847→2026 Build" button right at the bottom!
    syncPanelVisibility();
    switchTab('story');
    setYear(2026, true);
    renderLandmarkInspector();
    renderSelectedHouseCard();
    renderHouseList();
    renderer.flyTo(CAMERA_PRESETS.overview);

    // Main 60-FPS Animation Loop
    let prevTime = performance.now();
    function tick(now) {
      const dt = document.hidden ? 0 : Math.min(0.35, (now - prevTime) * 0.001);
      prevTime = now;

      if (isPlaying) {
        const nextYear = renderer.state.currentYear + dt * playSpeed * speedMultiplier;
        if (nextYear >= 2026) {
          setYear(2026, true);
          setPlaying(false);
        } else {
          setYear(nextYear, false);
          const curEra = getEraForYear(nextYear);
          if (guidedCameraOnPlay && !renderer.state.walkMode && curEra.id !== lastEraIdDuringPlay) {
            lastEraIdDuringPlay = curEra.id;
            renderer.flyTo(curEra.camera);
          }
        }
      }

      if (isTourAutoWalking && currentTour) {
        tourAutoWalkTimer += dt;
        if (tourAutoWalkTimer >= TOUR_STEP_SECONDS) {
          tourAutoWalkTimer = 0;
          if (currentTourStopIdx + 1 < currentTour.stops.length) {
            goToTourStop(currentTourStopIdx + 1, true);
          } else {
            setTourAutoWalk(false);
            renderer.overviewTour(currentTour);
          }
        }
      }

      renderer.renderFrame(now);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
