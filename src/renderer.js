// ============================================================================
// Salt Lake City & The Avenues — Accurate WebGL 3D Architectural Engine
// ============================================================================

(function (global) {
  'use strict';

  const Geo = global.SLCGeography;

  function mat4Identity() {
    const m = new Float32Array(16);
    m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
    return m;
  }

  function mat4Perspective(fovyRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovyRad * 0.5);
    const nf = 1.0 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
  }

  function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const out = new Float32Array(16);
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4 + 0];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function projectToScreen(vp, wx, wy, wz, width, height) {
    const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
    const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
    const cz = vp[2] * wx + vp[6] * wy + vp[10] * wz + vp[14];
    const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
    if (cw <= 0.05) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    if (ndcZ < -1.0 || ndcZ > 1.0) return null;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (0.5 - ndcY * 0.5) * height,
      depth: cw
    };
  }

  // --------------------------------------------------------------------------
  // Physical 3D Atmospheric Sky Dome, Cumulus Clouds & Starfield Shaders
  // --------------------------------------------------------------------------
  const SKY_VS = `
    attribute vec2 aQuad;
    varying vec2 vScreen;
    void main() {
      vScreen = aQuad;
      gl_Position = vec4(aQuad, 0.9999, 1.0);
    }
  `;

  const SKY_FS = `
    precision highp float;
    varying vec2 vScreen;

    uniform vec3 uCamFwd;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform float uTanHalfFov;
    uniform float uAspect;
    uniform vec3 uSunDir;
    uniform int uAtmosphere;
    uniform int uShadingMode;
    uniform float uTime;

    float shash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float snoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = shash(i);
      float b = shash(i + vec2(1.0, 0.0));
      float c = shash(i + vec2(0.0, 1.0));
      float d = shash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float cloudFbm(vec2 p) {
      float v = 0.0;
      float amp = 0.52;
      for (int i = 0; i < 4; i++) {
        v += amp * snoise(p);
        p = p * 2.07 + vec2(13.7, 7.3);
        amp *= 0.50;
      }
      return v;
    }

    vec3 acesSky(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 rd = normalize(
        uCamFwd +
        uCamRight * (vScreen.x * uAspect * uTanHalfFov) +
        uCamUp * (vScreen.y * uTanHalfFov)
      );
      vec3 sun = normalize(uSunDir);
      float sunDot = max(dot(rd, sun), 0.0);
      float y = rd.y;
      float up = clamp(y, 0.0, 1.0);

      if (uShadingMode == 1) {
        // Blender Material Preview — Blurred 3-Point Studio HDRI Dome
        vec3 k1 = normalize(vec3(-0.52, 0.76, 0.39));
        vec3 k2 = normalize(vec3(0.68, 0.44, -0.58));
        vec3 studioSky = mix(vec3(0.80, 0.82, 0.85), vec3(0.55, 0.63, 0.74), pow(up, 0.65));
        vec3 studioGround = mix(vec3(0.42, 0.40, 0.38), vec3(0.68, 0.67, 0.65), smoothstep(-0.45, 0.02, y));
        vec3 sCol = y >= 0.0 ? studioSky : studioGround;
        sCol += vec3(0.22, 0.20, 0.17) * pow(max(dot(rd, k1), 0.0), 6.0);
        sCol += vec3(0.11, 0.14, 0.19) * pow(max(dot(rd, k2), 0.0), 5.0);
        gl_FragColor = vec4(acesSky(sCol), 1.0);
        return;
      }

      if (uShadingMode == 2) {
        // Blender Workbench Solid / Clay Cavity — Sculptural Studio Charcoal Backdrop
        float vGrad = clamp(vScreen.y * 0.5 + 0.5, 0.0, 1.0);
        float radVig = clamp(length(vScreen) * 0.55, 0.0, 1.0);
        vec3 wbCol = mix(vec3(0.15, 0.145, 0.14), vec3(0.24, 0.23, 0.22), smoothstep(0.0, 0.75, vGrad));
        wbCol = mix(wbCol, vec3(0.28, 0.265, 0.25), (1.0 - smoothstep(0.0, 0.35, abs(y))) * 0.32);
        wbCol *= (1.0 - radVig * 0.20);
        gl_FragColor = vec4(wbCol, 1.0);
        return;
      }

      if (uShadingMode == 3) {
        // Blender Architectural Wire-Relief / Blueprint — Deep Cyan-Navy Drafting Dome
        vec3 bpCol = mix(vec3(0.055, 0.135, 0.235), vec3(0.022, 0.062, 0.125), pow(up, 0.60));
        if (y < 0.0) {
          bpCol = mix(vec3(0.024, 0.066, 0.130), bpCol, smoothstep(-0.25, 0.0, y));
        } else {
          float altGrid = 1.0 - smoothstep(0.0, 0.028, abs(fract(y * 9.0 + 0.5) - 0.5));
          bpCol += vec3(0.08, 0.25, 0.40) * altGrid * smoothstep(0.01, 0.15, y) * 0.30;
        }
        gl_FragColor = vec4(bpCol, 1.0);
        return;
      }

      vec3 col;
      if (uAtmosphere == 0) {
        // High-altitude Wasatch Daylight Rayleigh + Mie sky
        vec3 zenith = vec3(0.16, 0.39, 0.76);
        vec3 midSky = vec3(0.40, 0.64, 0.90);
        vec3 horizon = vec3(0.77, 0.87, 0.96);
        col = mix(horizon, midSky, pow(up, 0.42));
        col = mix(col, zenith, pow(up, 1.15));
        // Atmospheric sun corona & solar disc
        col += vec3(1.0, 0.92, 0.76) * pow(sunDot, 7.0) * 0.24;
        col += vec3(1.15, 1.05, 0.92) * pow(sunDot, 160.0) * 0.85;
        col += vec3(1.4, 1.35, 1.25) * smoothstep(0.9992, 0.99985, sunDot);
      } else if (uAtmosphere == 1) {
        // Great Salt Lake Golden Hour Sunset
        vec3 zenith = vec3(0.14, 0.17, 0.36);
        vec3 midSky = vec3(0.56, 0.34, 0.42);
        vec3 horizon = vec3(0.96, 0.62, 0.36);
        col = mix(horizon, midSky, pow(up, 0.48));
        col = mix(col, zenith, pow(up, 1.22));
        col += vec3(1.15, 0.60, 0.26) * pow(sunDot, 5.0) * 0.45;
        col += vec3(1.35, 0.88, 0.50) * pow(sunDot, 90.0) * 0.95;
        col += vec3(1.5, 1.25, 0.90) * smoothstep(0.9988, 0.9998, sunDot);
      } else {
        // Starlight Wasatch Night + Valley City Horizon Glow
        vec3 zenith = vec3(0.02, 0.035, 0.08);
        vec3 horizon = vec3(0.08, 0.12, 0.22);
        col = mix(horizon, zenith, pow(up, 0.58));
        col += vec3(0.16, 0.22, 0.36) * pow(sunDot, 14.0) * 0.25;
        if (y > 0.02) {
          vec2 starUV = rd.xz / (y + 0.35) * 140.0;
          vec2 sc = floor(starUV);
          vec2 sf = fract(starUV) - 0.5;
          float rnd = shash(sc);
          if (rnd > 0.972) {
            float twinkle = 0.72 + 0.28 * sin(uTime * 2.3 + rnd * 90.0);
            float d = length(sf);
            float star = (1.0 - smoothstep(0.02, 0.24, d)) * twinkle * smoothstep(0.02, 0.24, y);
            col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.92, 0.80), fract(rnd * 31.0)) * star * 0.95;
          }
        }
      }

      // Soft Volumetric Cumulus Clouds above horizon
      if (y > 0.015) {
        vec2 cuv = rd.xz / (y + 0.19) * 1.15 + vec2(uTime * 0.0045, uTime * 0.0022);
        float n1 = cloudFbm(cuv);
        float n2 = cloudFbm(cuv * 2.15 + vec2(2.4, -1.7));
        float density = smoothstep(0.50, 0.82, n1 * 0.72 + n2 * 0.28);
        float horizonFade = smoothstep(0.015, 0.18, y) * (1.0 - smoothstep(0.78, 1.0, up) * 0.25);
        density *= horizonFade;

        if (density > 0.002) {
          float sunEdge = clamp(0.45 + 0.55 * sunDot + (n2 - 0.45) * 0.6, 0.0, 1.0);
          vec3 cloudLit = uAtmosphere == 0 ? vec3(1.03, 1.01, 0.99) :
                          uAtmosphere == 1 ? vec3(1.08, 0.72, 0.48) :
                                             vec3(0.14, 0.18, 0.28);
          vec3 cloudShade = uAtmosphere == 0 ? vec3(0.60, 0.69, 0.81) :
                            uAtmosphere == 1 ? vec3(0.36, 0.25, 0.36) :
                                               vec3(0.05, 0.07, 0.13);
          vec3 cCol = mix(cloudShade, cloudLit, sunEdge);
          col = mix(col, cCol, density * (uAtmosphere == 2 ? 0.52 : 0.86));
        }
      } else {
        // Below-horizon Great Salt Lake / Valley atmospheric distance mist
        vec3 mist = uAtmosphere == 0 ? vec3(0.72, 0.82, 0.92) :
                    uAtmosphere == 1 ? vec3(0.68, 0.44, 0.34) :
                                       vec3(0.06, 0.09, 0.16);
        col = mix(col, mist, 1.0 - smoothstep(-0.14, 0.015, y));
      }

      gl_FragColor = vec4(acesSky(col), 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // Soft Directional Sun Drop-Shadow & Foundation Contact AO Shaders
  // --------------------------------------------------------------------------
  const SHADOW_VS = `
    attribute vec3 aAnchor;     // east, baseY, north
    attribute vec3 aCorner;     // sideSign (-1..1), alongT (0..1 or -1..1), mode (0=AO pad, 1=sun cast)
    attribute vec3 aShadowMeta; // height, yearBuilt, yearEnd
    attribute vec2 aSlope;      // dY/dEast, dY/dNorth

    uniform mat4 uViewProj;
    uniform float uCurrentYear;
    uniform vec3 uSunDir;
    uniform vec3 uEyePos;

    varying vec2 vShadowUV;
    varying float vMode;
    varying float vDistFade;

    void main() {
      float yrStart = aShadowMeta.y;
      float yrEnd = aShadowMeta.z;
      if (uCurrentYear < yrStart || uCurrentYear > yrEnd + 1.2) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      float grow = clamp((uCurrentYear - yrStart + 0.75) / 2.4, 0.0, 1.0);
      grow = 1.0 - pow(1.0 - grow, 3.0);
      float fadeOut = yrEnd < 9000.0 ? 1.0 - clamp((uCurrentYear - yrEnd) / 1.2, 0.0, 1.0) : 1.0;
      float scale = grow * fadeOut;
      if (scale <= 0.01) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      // Cull shadows far from camera so distant valley stays crisp & fast
      vec3 anchorWorld = vec3(aAnchor.x, aAnchor.y, -aAnchor.z);
      float camDist = distance(anchorWorld, uEyePos);
      if (camDist > 125.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      float mode = aCorner.z;
      float halfSpan = abs(aCorner.x);
      float side = aCorner.x >= 0.0 ? 1.0 : -1.0;
      vec2 dEN;

      if (mode < 0.5) {
        // Omnidirectional soft foundation Ambient Occlusion pad
        dEN = vec2(aCorner.x, aCorner.y) * (0.65 + 0.35 * scale);
        vShadowUV = vec2(side, aCorner.y >= 0.0 ? 1.0 : -1.0);
      } else if (mode > 1.5) {
        // Warm heritage cast-iron streetlamp ground illumination pool
        dEN = vec2(aCorner.x, aCorner.y) * scale;
        vShadowUV = vec2(side, aCorner.y >= 0.0 ? 1.0 : -1.0);
      } else {
        // Directional sun-cast ground shadow skewed along -uSunDir
        vec2 sunHoriz = vec2(-uSunDir.x, uSunDir.z);
        float shSlope = 1.0 / max(0.36, uSunDir.y);
        float shLen = min(2.35, aShadowMeta.x * scale * shSlope * 0.92);
        vec2 dirEN = normalize(sunHoriz + vec2(0.0001));
        vec2 perpEN = vec2(-dirEN.y, dirEN.x);
        float along = aCorner.y; // 0.0 at base, 1.0 at shadow tip
        float widthSpread = halfSpan * (1.0 + along * 0.18);
        dEN = perpEN * (side * widthSpread) + dirEN * (along * shLen);
        vShadowUV = vec2(side, along);
      }

      vec2 worldEN = vec2(aAnchor.x, aAnchor.z) + dEN;
      float yLift = mode > 1.5 ? 0.074 : 0.063;
      float y = aAnchor.y + dEN.x * aSlope.x + dEN.y * aSlope.y + yLift;

      vMode = mode;
      vDistFade = 1.0 - smoothstep(82.0, 125.0, camDist);
      gl_Position = uViewProj * vec4(worldEN.x, y, -worldEN.y, 1.0);
    }
  `;

  const SHADOW_FS = `
    precision highp float;
    varying vec2 vShadowUV;
    varying float vMode;
    varying float vDistFade;

    uniform float uShadowStrength;

    void main() {
      if (vMode > 1.5) {
        float r = length(vShadowUV);
        float falloff = 1.0 - smoothstep(0.0, 1.0, r);
        float glow = falloff * falloff * 0.44 * uShadowStrength * vDistFade;
        if (glow < 0.004) discard;
        gl_FragColor = vec4(1.0, 0.76, 0.34, glow);
        return;
      }
      float alpha;
      if (vMode < 0.5) {
        float r = length(vShadowUV);
        alpha = (1.0 - smoothstep(0.28, 1.0, r)) * 0.34;
      } else {
        float edgeX = 1.0 - smoothstep(0.55, 1.0, abs(vShadowUV.x));
        float tipFade = (1.0 - smoothstep(0.15, 1.0, vShadowUV.y)) * smoothstep(-0.02, 0.14, vShadowUV.y);
        alpha = edgeX * tipFade * 0.32;
      }
      alpha *= uShadowStrength * vDistFade;
      if (alpha < 0.006) discard;
      gl_FragColor = vec4(0.04, 0.07, 0.14, alpha);
    }
  `;

  // --------------------------------------------------------------------------
  // GLSL Terrain & Architectural PBR-Inspired Shaders
  // --------------------------------------------------------------------------
  const TERRAIN_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aMeta;

    uniform mat4 uViewProj;

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vMeta;

    void main() {
      vWorldPos = aPos;
      vNormal = aNormal;
      vMeta = aMeta;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const TERRAIN_FS = `
    precision highp float;

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vMeta;

    uniform float uCurrentYear;
    uniform float uShowContours;
    uniform float uShowPlatOverlay;
    uniform int uAtmosphere;
    uniform int uShadingMode;
    uniform vec3 uSunDir;
    uniform vec3 uSkyColor;
    uniform vec3 uFogColor;
    uniform vec3 uEyePos;

    const float T_PI = 3.14159265359;

    float thash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float tnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(thash(i), thash(i + vec2(1.0, 0.0)), f.x),
        mix(thash(i + vec2(0.0, 1.0)), thash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float tfbm(vec2 p) {
      float v = 0.0;
      v += 0.55 * tnoise(p);
      v += 0.30 * tnoise(p * 2.3 + vec2(5.2, 1.3));
      v += 0.15 * tnoise(p * 5.4 + vec2(9.1, 3.7));
      return v;
    }

    float tD_GGX(float NdotH, float roughness) {
      float a = roughness * roughness;
      float a2 = a * a;
      float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
      return a2 / max(0.0001, T_PI * d * d);
    }

    vec3 acesTerrain(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 geomN = normalize(vNormal);
      float elevFt = vMeta.x;
      float zone = vMeta.y;
      float platMask = vMeta.z;
      float slope = 1.0 - clamp(geomN.y, 0.0, 1.0);
      vec3 viewVec = uEyePos - vWorldPos;
      float dist = length(viewVec);
      vec3 viewDir = viewVec / max(0.0001, dist);

      // Multi-scale procedural ground detail (fades smoothly at macro distance to prevent shimmering)
      float macroGrain = tfbm(vWorldPos.xz * 0.42);
      float microGrain = tnoise(vWorldPos.xz * 9.5);
      float microFade = 1.0 - smoothstep(18.0, 75.0, dist);

      float rockFactor = smoothstep(0.14, 0.39, slope);
      float snowMask = smoothstep(5880.0, 6220.0, elevFt) * (1.0 - rockFactor * 0.55) * smoothstep(0.35, 0.75, macroGrain + 0.25);

      // Perturb terrain surface normal with analytical turf & Wasatch rock strata micro-relief
      float gEx = tnoise((vWorldPos.xz + vec2(0.045, 0.0)) * 9.5) - microGrain;
      float gEz = tnoise((vWorldPos.xz + vec2(0.0, 0.045)) * 9.5) - microGrain;
      float strataWave = cos(elevFt * 0.22 + macroGrain * 5.0) * rockFactor * 0.14;
      vec3 N = normalize(geomN + vec3(-gEx * 0.85 * microFade, strataWave, -gEz * 0.85 * microFade));

      // Mode 2: Blender Workbench Clay / Cavity Architectural Maquette Site Board
      if (uShadingMode == 2) {
        vec3 clayBase = mix(vec3(0.70, 0.65, 0.58), vec3(0.62, 0.56, 0.49), rockFactor * 0.85);
        if (zone > 0.5 && zone < 3.5) {
          clayBase = mix(clayBase, vec3(0.66, 0.64, 0.56), 0.45);
        }
        clayBase *= (0.96 + 0.08 * macroGrain + (microGrain - 0.5) * 0.05 * microFade);

        // Laser-cut architectural maquette contour terrace steps (every 50 ft & 200 ft)
        float minorPhase = abs(fract(elevFt / 50.0 + 0.5) - 0.5);
        float majorPhase = abs(fract(elevFt / 200.0 + 0.5) - 0.5);
        float minorStep = 1.0 - smoothstep(0.009, 0.032, minorPhase);
        float majorStep = 1.0 - smoothstep(0.007, 0.025, majorPhase);
        float stepFade = 1.0 - smoothstep(85.0, 235.0, dist);
        float cavity = 1.0 - (minorStep * 0.10 + majorStep * 0.22) * stepFade - rockFactor * 0.08;
        float ridge = (1.0 - smoothstep(0.020, 0.048, majorPhase)) * 0.07 * stepFade + pow(1.0 - max(dot(N, viewDir), 0.0), 2.4) * 0.16;

        vec3 camFwd = -viewDir;
        vec3 camRight = normalize(cross(camFwd, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
        vec3 camUp = cross(camRight, camFwd);
        vec3 nView = vec3(dot(N, camRight), dot(N, camUp), dot(N, viewDir));

        float mcKey = max(dot(nView, normalize(vec3(-0.38, 0.62, 0.68))), 0.0);
        float mcFill = max(dot(nView, normalize(vec3(0.52, -0.28, 0.80))), 0.0);
        vec3 clayLit = clayBase * cavity * (0.34 + 0.68 * mcKey + 0.22 * mcFill) + vec3(0.95, 0.90, 0.84) * ridge;
        float clayFog = smoothstep(140.0, 320.0, dist);
        clayLit = mix(clayLit, vec3(0.22, 0.21, 0.20), clayFog * 0.58);
        gl_FragColor = vec4(acesTerrain(clayLit), 1.0);
        return;
      }

      // Mode 3: Blender Architectural Wire-Relief / Cyan Engineering Blueprint
      if (uShadingMode == 3) {
        float elevNorm = clamp((elevFt - 4260.0) / 1950.0, 0.0, 1.0);
        vec3 bpSheet = mix(vec3(0.038, 0.102, 0.188), vec3(0.075, 0.185, 0.320), elevNorm);

        // Salt Lake Survey Grid: Plat D 4.125-unit blocks + 0.825-unit (82.5 ft) lot sub-grid
        float blockE = abs(fract((vWorldPos.x - 18.0) / 4.125 + 0.5) - 0.5) * 4.125;
        float blockN = abs(fract((-vWorldPos.z) / 4.125 + 0.5) - 0.5) * 4.125;
        float blockDist = min(blockE, blockN);
        float lotE = abs(fract((vWorldPos.x - 18.0) / 0.825 + 0.5) - 0.5) * 0.825;
        float lotN = abs(fract((-vWorldPos.z) / 0.825 + 0.5) - 0.5) * 0.825;
        float lotDist = min(lotE, lotN);

        float blockLine = (1.0 - smoothstep(0.0, 0.052, blockDist)) * (1.0 - smoothstep(90.0, 240.0, dist));
        float lotLine = (1.0 - smoothstep(0.0, 0.022, lotDist)) * (1.0 - smoothstep(28.0, 115.0, dist));

        // Crisp 25-ft minor & 100-ft major cyan-white topographic elevation isolines
        float bpMinorP = abs(fract(elevFt / 25.0 + 0.5) - 0.5);
        float bpMajorP = abs(fract(elevFt / 100.0 + 0.5) - 0.5);
        float bpMinor = (1.0 - smoothstep(0.008, 0.030, bpMinorP)) * (1.0 - smoothstep(65.0, 195.0, dist));
        float bpMajor = (1.0 - smoothstep(0.006, 0.024, bpMajorP)) * (1.0 - smoothstep(125.0, 290.0, dist));
        float bstDatum = exp(-pow((elevFt - 5175.0) / 14.0, 2.0));

        vec3 sunDirBP = normalize(vec3(-0.52, 0.72, 0.46));
        float rimSlope = pow(1.0 - max(dot(N, viewDir), 0.0), 2.3) * (0.25 + 0.75 * rockFactor);
        float shadeBP = 0.68 + 0.44 * max(dot(N, sunDirBP), 0.0);

        vec3 bpCol = bpSheet * shadeBP;
        bpCol = mix(bpCol, vec3(0.16, 0.48, 0.74), clamp(lotLine * 0.30 + blockLine * 0.62, 0.0, 1.0));
        bpCol = mix(bpCol, vec3(0.32, 0.74, 0.96), bpMinor * 0.42);
        bpCol = mix(bpCol, vec3(0.74, 0.94, 1.00), clamp(bpMajor * 0.78 + bstDatum * 0.52, 0.0, 1.0));
        bpCol += vec3(0.30, 0.76, 1.00) * rimSlope * 0.48;

        if (uShowPlatOverlay > 0.5) {
          if (platMask > 0.5) bpCol += vec3(0.22, 0.14, 0.03);
          else if (platMask < -0.5) bpCol += vec3(0.04, 0.16, 0.22);
        }

        float bpFog = smoothstep(130.0, 320.0, dist);
        bpCol = mix(bpCol, vec3(0.04, 0.10, 0.19), bpFog * 0.65);
        gl_FragColor = vec4(clamp(bpCol, 0.0, 1.0), 1.0);
        return;
      }

      vec3 valleyEarth = vec3(0.66, 0.61, 0.50);
      vec3 dryBench = vec3(0.70, 0.62, 0.47);
      vec3 irrigatedLawn = vec3(0.35, 0.43, 0.25);
      vec3 lushClover = vec3(0.23, 0.35, 0.20);
      vec3 canyonGreen = vec3(0.21, 0.41, 0.23);
      vec3 cemeteryGreen = vec3(0.29, 0.50, 0.29);
      vec3 parkGreen = vec3(0.27, 0.52, 0.28);
      vec3 foothillSage = vec3(0.51, 0.51, 0.38);
      vec3 redButteRock = vec3(0.59, 0.46, 0.38);
      vec3 wasatchQuartz = vec3(0.57, 0.54, 0.50);
      vec3 alpineSnow = vec3(0.90, 0.93, 0.96);

      vec3 lawnTex = mix(irrigatedLawn, lushClover, macroGrain * 0.65 + (microGrain - 0.5) * 0.35 * microFade);
      vec3 baseCol = mix(valleyEarth, dryBench, clamp((elevFt - 4340.0) / 320.0, 0.0, 1.0));
      baseCol *= (0.82 + 0.30 * macroGrain + 0.09 * tnoise(vWorldPos.xz * 0.095) + (microGrain - 0.5) * 0.10 * microFade);
      baseCol = mix(baseCol, foothillSage * (0.88 + 0.24 * macroGrain), smoothstep(4820.0, 5280.0, elevFt));
      baseCol = mix(baseCol, wasatchQuartz * (0.88 + 0.22 * macroGrain), smoothstep(5580.0, 6100.0, elevFt));

      if (platMask < 0.0) {
        float downtownGreen = smoothstep(1848.0, 1885.0, uCurrentYear) * 0.68;
        baseCol = mix(baseCol, lawnTex, downtownGreen * smoothstep(0.0, 1.0, -platMask));
      } else if (platMask > 0.0) {
        float maxGreenElev = 4460.0 + smoothstep(1879.0, 1930.0, uCurrentYear) * 440.0
                           + smoothstep(1948.0, 1980.0, uCurrentYear) * 260.0;
        float benchGreen = smoothstep(1865.0, 1915.0, uCurrentYear) *
                           (1.0 - smoothstep(maxGreenElev - 80.0, maxGreenElev + 70.0, elevFt));
        baseCol = mix(baseCol, lawnTex, benchGreen * (0.52 + 0.32 * macroGrain) * smoothstep(0.0, 1.0, platMask));
      }

      if (zone > 0.5 && zone < 1.5) {
        baseCol = mix(baseCol, canyonGreen * (0.86 + 0.28 * macroGrain), 0.79 * smoothstep(0.50, 0.98, zone));
      } else if (zone > 1.5 && zone < 2.5) {
        float cemFactor = smoothstep(1848.0, 1875.0, uCurrentYear);
        baseCol = mix(baseCol, cemeteryGreen * (0.90 + 0.20 * macroGrain), 0.80 * cemFactor);
      } else if (zone > 2.5 && zone < 3.5) {
        float pkFactor = smoothstep(1885.0, 1928.0, uCurrentYear);
        baseCol = mix(baseCol, parkGreen * (0.90 + 0.20 * macroGrain), 0.84 * pkFactor);
      }

      // Stratified Red Butte / Wasatch rock outcrops on steep benches & canyon walls
      float strata = 0.5 + 0.5 * sin(elevFt * 0.22 + macroGrain * 5.0);
      vec3 cliffCol = mix(redButteRock, wasatchQuartz, strata);
      baseCol = mix(baseCol, cliffCol, rockFactor * 0.82);

      // High Wasatch Twin Peaks ridge snow-dusting on north/upper slopes
      baseCol = mix(baseCol, alpineSnow, snowMask * 0.55);

      if (uShowPlatOverlay > 0.5) {
        if (platMask > 0.5) {
          baseCol = mix(baseCol, vec3(0.93, 0.63, 0.20), 0.28);
        } else if (platMask < -0.5) {
          baseCol = mix(baseCol, vec3(0.22, 0.64, 0.76), 0.26);
        }
      }

      if (uShowContours > 0.5) {
        float minorPhase = abs(fract(elevFt / 50.0 + 0.5) - 0.5);
        float majorPhase = abs(fract(elevFt / 200.0 + 0.5) - 0.5);
        float minorLine = 1.0 - smoothstep(0.011, 0.036, minorPhase);
        float majorLine = 1.0 - smoothstep(0.009, 0.028, majorPhase);
        vec3 contourCol = (uAtmosphere == 2 && uShadingMode == 0) ? vec3(0.45, 0.62, 0.82) : vec3(0.26, 0.21, 0.16);
        float contourFade = clamp(dist / 18.0, 0.25, 1.0);
        baseCol = mix(baseCol, contourCol, (minorLine * 0.11 + majorLine * 0.26) * contourFade);
      }

      // Lake Bonneville Shoreline bench terrace trace (~5,175 ft)
      float bstBand = exp(-pow((elevFt - 5175.0) / 26.0, 2.0));
      baseCol = mix(baseCol, baseCol * 1.10 + vec3(0.04, 0.03, 0.01), bstBand * 0.35);

      float terrainRough = mix(0.86, 0.66, rockFactor);
      terrainRough = mix(terrainRough, 0.44, snowMask * 0.65);

      // Mode 1: Blender Material Preview (Balanced 3-Point Studio HDRI + GGX Specular + Zero Fog)
      if (uShadingMode == 1) {
        vec3 L1 = normalize(vec3(-0.52, 0.76, 0.39));
        vec3 L2 = normalize(vec3(0.68, 0.44, -0.58));
        vec3 L3 = normalize(vec3(0.15, 0.58, 0.80));
        vec3 H1 = normalize(viewDir + L1);
        float ndl1 = max(dot(N, L1), 0.0);
        float ndl2 = max(dot(N, L2), 0.0);
        float ndl3 = max(dot(N, L3), 0.0);
        float spec1 = tD_GGX(max(dot(N, H1), 0.0), terrainRough) * 0.045 * ndl1;
        float studioHemi = 0.48 + 0.52 * clamp(N.y, 0.0, 1.0);
        vec3 studioLit = baseCol * (vec3(0.42, 0.44, 0.48) * studioHemi
                       + vec3(0.82, 0.80, 0.76) * ndl1
                       + vec3(0.26, 0.31, 0.38) * ndl2
                       + vec3(0.20, 0.19, 0.17) * ndl3)
                       + vec3(1.0, 0.98, 0.94) * spec1;
        gl_FragColor = vec4(acesTerrain(studioLit), 1.0);
        return;
      }

      // Mode 0: EEVEE Rendered PBR Terrain (GGX Rock/Snow Microfacet Sheen + Sky Hemisphere IBL + Fog)
      vec3 sunN = normalize(uSunDir);
      float ndl = max(dot(N, sunN), 0.0);
      float skyHemi = 0.42 + 0.58 * clamp(N.y, 0.0, 1.0);
      float bounce = max(dot(N, normalize(vec3(-sunN.x, 0.25, -sunN.z))), 0.0) * 0.14;
      vec3 Ht = normalize(viewDir + sunN);
      float ggxSpec = tD_GGX(max(dot(N, Ht), 0.0), terrainRough) * 0.042 * ndl;

      vec3 sunCol = uAtmosphere == 0 ? vec3(1.22, 1.14, 1.02) :
                    uAtmosphere == 1 ? vec3(1.38, 0.78, 0.42) :
                                       vec3(0.22, 0.29, 0.48);
      float ambStrength = uAtmosphere == 2 ? 0.34 : 0.50;
      float sunStrength = uAtmosphere == 2 ? 0.36 : 0.78;

      vec3 lit = baseCol * (uSkyColor * (ambStrength * skyHemi + bounce) + sunCol * (sunStrength * ndl))
               + sunCol * ggxSpec;
      if (uAtmosphere == 2) lit *= 0.52;

      float fog = smoothstep(48.0, 238.0, dist);
      lit = mix(lit, uFogColor, fog * 0.76);

      gl_FragColor = vec4(acesTerrain(lit), 1.0);
    }
  `;

  // Architectural Building & Infrastructure Shader (15 floats per vertex)
  const OBJECT_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute vec2 aYearSpan;   // x = yearBuilt, y = yearEnd
    attribute vec4 aBuildMeta;  // x = baseY, y = eraCat, z = flags (1=wall,0=roof,+2=platD), w = facadeStyle (0..5)

    uniform mat4 uViewProj;
    uniform float uCurrentYear;
    uniform float uRiseDuration;

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying float vBuildProgress;
    varying float vBaseY;
    varying float vEraCat;
    varying float vFlags;
    varying float vFacade;

    void main() {
      float yrStart = aYearSpan.x;
      float yrEnd = aYearSpan.y;

      if (uCurrentYear < yrStart || uCurrentYear > yrEnd + 1.4) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      float growIn = clamp((uCurrentYear - yrStart + 0.75) / max(0.15, uRiseDuration), 0.0, 1.0);
      float easedIn = 1.0 - pow(1.0 - growIn, 3.0);
      float fadeOut = yrEnd < 9000.0 ? 1.0 - clamp((uCurrentYear - yrEnd) / 1.4, 0.0, 1.0) : 1.0;
      float scaleY = easedIn * fadeOut;

      if (scaleY <= 0.002) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      float baseY = aBuildMeta.x;
      vec3 pos = aPos;
      pos.y = baseY + (aPos.y - baseY) * scaleY;

      vWorldPos = pos;
      vNormal = aNormal;
      vColor = aColor;
      vBuildProgress = growIn;
      vBaseY = baseY;
      vEraCat = aBuildMeta.y;
      vFlags = aBuildMeta.z;
      vFacade = aBuildMeta.w;

      gl_Position = uViewProj * vec4(pos, 1.0);
    }
  `;

  const OBJECT_FS = `
    precision highp float;

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying float vBuildProgress;
    varying float vBaseY;
    varying float vEraCat;
    varying float vFlags;
    varying float vFacade;

    uniform int uColorMode;   // 0 = Realistic, 1 = Era Heatmap, 2 = Plat A vs Plat D, 3 = 720 Book Highlight
    uniform int uAtmosphere;  // 0 = Day, 1 = Sunset, 2 = Night
    uniform int uShadingMode; // 0 = EEVEE PBR, 1 = Studio HDRI, 2 = Clay Cavity, 3 = Blueprint
    uniform int uBatchKind;   // 0 = Road, 1 = Infra/Water/Rails, 2 = Building, 3 = Tree, 4 = Dynamic
    uniform float uCurrentYear;
    uniform vec3 uSunDir;
    uniform vec3 uSkyColor;
    uniform vec3 uFogColor;
    uniform vec3 uEyePos;
    uniform float uIsBuilding;
    uniform sampler2D uMaterialsTex;
    uniform float uMaterialsReady;

    const float PI = 3.14159265359;

    vec3 eraPalette(float cat) {
      if (cat < 0.5) return vec3(0.88, 0.67, 0.24);
      if (cat < 1.5) return vec3(0.82, 0.34, 0.27);
      if (cat < 2.5) return vec3(0.32, 0.66, 0.49);
      if (cat < 3.5) return vec3(0.30, 0.56, 0.84);
      if (cat < 4.5) return vec3(0.62, 0.45, 0.82);
      return vec3(0.95, 0.86, 0.55);
    }

    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    // Cook-Torrance GGX Microfacet Specular Distribution, Smith Geometry & Schlick Fresnel
    float D_GGX(float NdotH, float roughness) {
      float a = roughness * roughness;
      float a2 = a * a;
      float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
      return a2 / max(0.0001, PI * d * d);
    }

    float G_SchlickGGX(float NdotV, float roughness) {
      float r = roughness + 1.0;
      float k = (r * r) / 8.0;
      return NdotV / max(0.0001, NdotV * (1.0 - k) + k);
    }

    float G_Smith(float NdotV, float NdotL, float roughness) {
      return G_SchlickGGX(NdotV, roughness) * G_SchlickGGX(NdotL, roughness);
    }

    vec3 F_Schlick(float cosTheta, vec3 F0) {
      return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
    }

    vec3 F_SchlickRoughness(float cosTheta, vec3 F0, float roughness) {
      return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
    }

    vec3 evalPrincipledLight(
      vec3 N, vec3 V, vec3 L,
      vec3 albedo, float roughness, float metallic, vec3 F0, vec3 radiance
    ) {
      float NdotL = max(dot(N, L), 0.0);
      if (NdotL <= 0.0001) return vec3(0.0);
      float NdotV = max(dot(N, V), 0.001);
      vec3 H = normalize(V + L);
      float NdotH = max(dot(N, H), 0.0);
      float HdotV = max(dot(H, V), 0.0);

      float D = D_GGX(NdotH, roughness);
      float G = G_Smith(NdotV, NdotL, roughness);
      vec3 F = F_Schlick(HdotV, F0);

      // Clamp microfacet peak gently so ultra-smooth 0.08 window glass blooms cleanly through ACES
      vec3 spec = min(vec3(10.0), (D * G * F) / max(0.001, 4.0 * NdotV * NdotL));
      vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
      vec3 diff = kD * albedo / PI;
      return (diff + spec) * radiance * NdotL;
    }

    vec3 acesObj(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 evalGlassWindow(vec3 viewDir, vec3 N, float wy, vec3 tint, vec3 envSkyTop) {
      vec3 refl = reflect(-viewDir, N);
      float fresnel = 0.24 + 0.70 * pow(clamp(1.0 - max(dot(viewDir, N), 0.0), 0.0, 1.0), 4.0);
      float skyGrad = clamp(refl.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 envSky = mix(tint, envSkyTop * 1.06, 0.30 + 0.52 * skyGrad * fresnel);
      // Subtle top sash drop-shadow inside recessed window opening
      float lintelShade = mix(1.0, 0.68, smoothstep(0.56, 0.76, wy));
      return envSky * lintelShade;
    }

    void main() {
      vec3 geomN = normalize(vNormal);
      vec3 N = geomN;
      vec3 sunN = normalize(uSunDir);
      vec3 viewVec = uEyePos - vWorldPos;
      float dist = length(viewVec);
      vec3 viewDir = viewVec / max(0.0001, dist);
      float detailFade = 1.0 - smoothstep(14.0, 56.0, dist);

      vec3 baseCol = vColor;
      float fFlags = floor(vFlags + 0.5);
      float isWall = mod(fFlags, 2.0);
      float isPlatD = mod(floor(fFlags / 2.0), 2.0);
      float isBook = step(3.5, fFlags);
      float fStyle = floor(vFacade + 0.5);
      float hRel = max(0.0, vWorldPos.y - vBaseY);

      // Principled BSDF material parameters
      float roughness = 0.78;
      float metallic = 0.0;
      float glassMask = 0.0;
      float trimRidge = 0.0;
      float mortarCavity = 0.0;

      vec3 envSkyRef = uShadingMode == 1 ? vec3(0.76, 0.82, 0.90) : uSkyColor;

      // Batch 0: Complete Physical Salt Lake Avenues Street Cross-Section (Blender-Baked Materials):
      // Crowned Weathered Asphalt -> Concrete Drainage Gutter & Raised 3D Curb -> Irrigated Green Park Strip -> Scored Concrete Sidewalks!
      if (uBatchKind == 0) {
        float paveEra = smoothstep(1904.0, 1926.0, uCurrentYear);
        float lawnEra = smoothstep(1882.0, 1906.0, uCurrentYear);
        float walkEra = smoothstep(1898.0, 1916.0, uCurrentYear);
        float roadKind = vFlags; // 0 = unpaved trail/cemetery lane, 1 = Plat D/A residential street, 2 = Streetcar/Grand Boulevard
        float uLat = vFacade;    // signed cross-street coordinate -1.0 .. +1.0
        float absLat = abs(uLat);
        float sAlong = vEraCat;  // cumulative along-street distance (1 unit = 100 ft)

        float grit = vnoise(vWorldPos.xz * 22.0);
        float gritX = vnoise((vWorldPos.xz + vec2(0.02, 0.0)) * 22.0) - grit;
        float gritZ = vnoise((vWorldPos.xz + vec2(0.0, 0.02)) * 22.0) - grit;
        float macroWear = vnoise(vWorldPos.xz * 2.2);
        vec3 dirtRoad = vec3(0.56, 0.48, 0.37) * (0.88 + 0.22 * macroWear + (grit - 0.5) * 0.15 * detailFade);

        if (roadKind < 0.5) {
          // Canyon trails & cemetery unpaved gravel lanes
          float wheelRut = exp(-pow((absLat - 0.32) / 0.16, 2.0));
          baseCol = dirtRoad * (1.0 - 0.10 * wheelRut);
          roughness = 0.88;
          N = normalize(N + vec3(-gritX, 0.0, -gritZ) * (1.35 * detailFade));
        } else {
          // Sample Blender 5.3 Cycles-baked Asphalt (Top-Left) & Broom-Finished Concrete (Top-Right)
          vec2 asphUV = vec2(0.03 + fract(vWorldPos.x * 1.55) * 0.44, 0.03 + fract(-vWorldPos.z * 1.55) * 0.44);
          vec2 concUV = vec2(0.53 + fract(vWorldPos.x * 2.15) * 0.44, 0.03 + fract(-vWorldPos.z * 2.15) * 0.44);
          vec3 blAsph = uMaterialsReady > 0.5 ? texture2D(uMaterialsTex, asphUV).rgb : vec3(0.26, 0.27, 0.29);
          vec3 blConc = uMaterialsReady > 0.5 ? texture2D(uMaterialsTex, concUV).rgb : vec3(0.77, 0.76, 0.72);

          // 1. Crowned Weathered Asphalt Roadbed (|uLat| < 0.51)
          float tireTrack = exp(-pow((absLat - 0.23) / 0.10, 2.0));
          float oilStreak = exp(-pow((absLat - 0.08) / 0.06, 2.0)) * 0.08;
          vec3 asphalt = mix(blAsph, baseCol * 0.72, 0.28) * (0.94 + 0.14 * macroWear) * (1.0 - 0.13 * tireTrack - oilStreak);

          // Centerline stripe on major boulevards (South Temple, 1st, 3rd, 6th, 9th Ave, State, Main) from 1938+
          if (roadKind > 1.5 && uCurrentYear >= 1938.0) {
            float dash = (1.0 - smoothstep(0.0, 0.022, absLat)) * step(0.32, fract(sAlong * 2.8));
            asphalt = mix(asphalt, vec3(0.85, 0.70, 0.26), dash * 0.72 * paveEra);
          }

          // 2. Concrete Drainage Gutter + Raised 3D Curb Bevel (0.50 .. 0.575)
          float curbMask = smoothstep(0.485, 0.512, absLat) * (1.0 - smoothstep(0.562, 0.588, absLat));
          float gutterCrevice = exp(-pow((absLat - 0.505) / 0.016, 2.0));
          float curbTopHighlight = exp(-pow((absLat - 0.548) / 0.018, 2.0));
          vec3 curbCol = blConc * (1.0 + 0.10 * curbTopHighlight - 0.34 * gutterCrevice);

          // 3. Irrigated Green Grass Tree-Lawn Park Strip (0.575 .. 0.785) where street trees & streetlamps stand!
          float parkMask = smoothstep(0.562, 0.588, absLat) * (1.0 - smoothstep(0.772, 0.798, absLat));
          float turfBlade = vnoise(vWorldPos.xz * 42.0);
          vec3 lushTurf = mix(vec3(0.22, 0.43, 0.17), vec3(0.35, 0.56, 0.24), turfBlade) * (0.88 + 0.22 * macroWear);
          vec3 parkEdgeAO = vec3(1.0 - 0.14 * exp(-pow((absLat - 0.585) / 0.022, 2.0)));
          vec3 parkCol = mix(dirtRoad * 0.94, lushTurf * parkEdgeAO, lawnEra);

          // 4. Scored Broom-Finished Concrete Sidewalks (0.785 .. 1.00) with crisp 5-ft expansion joints!
          float walkMask = smoothstep(0.772, 0.798, absLat);
          float jointDist = abs(fract(sAlong * 18.0 + 0.5) - 0.5);
          float slabJoint = 1.0 - smoothstep(0.0, 0.072, jointDist);
          vec3 plankWalk = vec3(0.58, 0.48, 0.36) * (0.90 + 0.16 * grit) * (1.0 - 0.16 * slabJoint);
          vec3 concWalk = blConc * (1.03 - 0.30 * slabJoint * detailFade);
          vec3 walkCol = mix(plankWalk, concWalk, walkEra);

          // Historical evolution: pioneer dirt center + emerging park strips/boardwalks -> full paved Avenues street
          vec3 centerRoad = mix(dirtRoad * (1.0 - 0.08 * tireTrack), asphalt, paveEra);
          vec3 fullStreet = mix(centerRoad, curbCol, curbMask * paveEra);
          fullStreet = mix(fullStreet, parkCol, parkMask);
          fullStreet = mix(fullStreet, walkCol, walkMask * smoothstep(1868.0, 1892.0, uCurrentYear));
          baseCol = fullStreet;

          // Physical roughness & 3D micro-normals (road crown + 3D curb face + turf grain + sidewalk joints)
          float rRoad = mix(0.88, 0.64 - 0.08 * tireTrack, paveEra);
          roughness = mix(rRoad, 0.76, curbMask * paveEra);
          roughness = mix(roughness, 0.88, parkMask);
          roughness = mix(roughness, 0.74, walkMask);

          float curbSlope = (exp(-pow((absLat - 0.520) / 0.014, 2.0)) * -0.45) * sign(uLat) * paveEra;
          float crownSlope = -uLat * 0.12 * (1.0 - step(0.50, absLat));
          trimRidge = (curbMask * 0.72 * paveEra) + (walkMask * (1.0 - slabJoint) * 0.25);
          mortarCavity = (gutterCrevice * 0.45 * paveEra) + (walkMask * slabJoint * 0.38 * detailFade);
          N = normalize(N + vec3(-gritX * 1.2 + (crownSlope + curbSlope) * 0.5, 0.0, -gritZ * 1.2 + (crownSlope + curbSlope) * 0.5) * detailFade);
        }
      } else if (uBatchKind == 1) {
        // City Creek, 1880 Canal, 1853 Adobe Wall & Trolley Railbeds
        if (baseCol.b > baseCol.r + 0.18) {
          float ripple = vnoise(vWorldPos.xz * 18.0);
          float ripX = vnoise((vWorldPos.xz + vec2(0.03, 0.0)) * 18.0) - ripple;
          float ripZ = vnoise((vWorldPos.xz + vec2(0.0, 0.03)) * 18.0) - ripple;
          baseCol *= (0.90 + 0.22 * ripple);
          N = normalize(N + vec3(-ripX * 1.4, 0.0, -ripZ * 1.4));
          roughness = 0.12;
        } else {
          roughness = 0.78;
        }
      } else if (uBatchKind == 3) {
        // Urban Forest & Canyon Foliage (roughness = 0.85)
        roughness = 0.85;
      } else if (uBatchKind == 4) {
        // Historic Streetcars & Trolley Enamel Paint (roughness = 0.38)
        roughness = 0.38;
        metallic = 0.08;
      }

      if (uIsBuilding > 0.5) {
        if (isWall < 0.5) {
          // Slate, Cedar & Copper Architectural Roofs (roughness = 0.38)
          roughness = 0.38;
          // Detect copper verdigris domes (Capitol) & gilded spires/finials (Moroni / turrets)
          if (baseCol.g > baseCol.r + 0.05 && baseCol.b > baseCol.r * 0.82) {
            metallic = 0.36;
            roughness = 0.36;
          } else if (baseCol.r > 0.78 && baseCol.g > 0.58 && baseCol.b < 0.36) {
            metallic = 0.72;
            roughness = 0.28;
          }
        } else {
          // Cast-iron / dark bronze heritage streetlamp posts vs masonry/stucco walls
          if (fStyle < 0.5 && baseCol.r < 0.26 && baseCol.g < 0.26 && baseCol.b < 0.29) {
            roughness = 0.38;
            metallic = 0.58;
          } else if (fStyle > 5.5) {
            roughness = 0.85;
          } else {
            roughness = 0.78;
          }
        }

        if (uColorMode == 1) {
          vec3 eCol = eraPalette(vEraCat);
          baseCol = isWall > 0.5 ? eCol : eCol * 0.74;
        } else if (uColorMode == 2) {
          vec3 zCol = isPlatD > 0.5 ? vec3(0.92, 0.56, 0.22) : vec3(0.26, 0.62, 0.78);
          if (vEraCat > 4.5) zCol = vec3(0.95, 0.85, 0.48);
          baseCol = isWall > 0.5 ? zCol : zCol * 0.75;
        } else if (uColorMode == 3) {
          if (isBook < 0.5) {
            vec3 muted = vec3(0.56, 0.58, 0.62);
            baseCol = isWall > 0.5 ? muted : muted * 0.80;
          } else {
            baseCol = clamp(baseCol * 1.10 + vec3(0.04, 0.02, 0.0), 0.0, 1.0);
          }
        }
      }

      // Procedural Daytime & Nighttime Architectural Facades + Analytical Micro-Normal Perturbation!
      float nightEmit = 0.0;
      vec3 emitCol = vec3(1.0, 0.78, 0.38);

      if (uIsBuilding > 0.5 && isWall < 0.5 && geomN.y > 0.15) {
        // Staggered architectural cedar / slate roof shingle courses + Blender-raytraced shingle relief!
        float uRoof = abs(geomN.x) > abs(geomN.z) ? vWorldPos.z : vWorldPos.x;
        float rowF = vWorldPos.y * 58.0;
        float rowId = floor(rowF);
        float rowFrac = fract(rowF);
        float tabFrac = abs(fract(uRoof * 16.0 + mod(rowId, 2.0) * 0.5) - 0.5);
        float courseShadow = smoothstep(0.0, 0.22, rowFrac);
        float tabJoint = smoothstep(0.0, 0.12, tabFrac);
        float shingleTex = mix(1.0, (0.86 + 0.18 * courseShadow) * (0.93 + 0.07 * tabJoint), detailFade);
        if (uMaterialsReady > 0.5 && uColorMode == 0) {
          vec2 shUV = vec2(0.53 + fract(uRoof * 3.2) * 0.44, 0.53 + fract(vWorldPos.y * 6.5) * 0.44);
          vec3 blShingle = texture2D(uMaterialsTex, shUV).rgb;
          baseCol *= mix(vec3(1.0), clamp(blShingle / 0.73, 0.66, 1.24), detailFade * 0.76);
        } else {
          baseCol *= shingleTex;
        }

        // Perturb roof normal at shingle butt-steps so raking sunlight catches every course!
        float stepBevelY = mix(-0.24, 0.07, courseShadow);
        float tabBevel = (1.0 - tabJoint) * 0.11;
        N = normalize(N + vec3(tabBevel * detailFade, stepBevelY * detailFade, tabBevel * detailFade));
        trimRidge = max(trimRidge, (1.0 - courseShadow) * 0.52 * detailFade);
        mortarCavity = max(mortarCavity, (1.0 - courseShadow) * 0.35 * detailFade);
      }

      // Close-range Running-Bond Brick Mortar Grooves / Clapboard Lap Bevels / Stucco Relief on Walls!
      if (uIsBuilding > 0.5 && isWall > 0.5 && abs(geomN.y) < 0.32 && detailFade > 0.01) {
        float uW = abs(geomN.x) > 0.5 ? vWorldPos.z : vWorldPos.x;
        vec3 T_wall = normalize(vec3(-geomN.z, 0.0, geomN.x) + vec3(0.0001, 0.0, 0.0));
        bool isBrickLike = (vColor.r > vColor.b + 0.06) && (fStyle < 3.5 || fStyle > 6.5);

        if (isBrickLike) {
          roughness = 0.78;
          float bRow = floor(hRel * 74.0);
          float bCol = floor(uW * 32.0 + mod(bRow, 2.0) * 0.5);
          float fy = fract(hRel * 74.0);
          float fx = fract(uW * 32.0 + mod(bRow, 2.0) * 0.5);
          float mortarY = smoothstep(0.0, 0.18, fy) * (1.0 - smoothstep(0.88, 1.0, fy) * 0.35);
          float mortarX = smoothstep(0.0, 0.14, fx) * (1.0 - smoothstep(0.88, 1.0, fx) * 0.35);
          float mortar = mortarX * mortarY;
          float brickRand = hash21(vec2(bCol, bRow));

          if (uColorMode == 0) {
            float brickVar = (brickRand - 0.5) * 0.11;
            vec3 brickTone = clamp(baseCol * (1.0 + brickVar), 0.0, 1.0);
            if (uMaterialsReady > 0.5) {
              vec2 brUV = vec2(0.03 + fract(uW * 4.8) * 0.44, 0.53 + fract(hRel * 5.8) * 0.44);
              vec3 blBrick = texture2D(uMaterialsTex, brUV).rgb;
              brickTone = clamp(brickTone * mix(vec3(1.0), blBrick / 0.72, 0.65), 0.0, 1.0);
            }
            vec3 mortarCol = vec3(0.80, 0.77, 0.71);
            baseCol = mix(baseCol, mix(mortarCol, brickTone, 0.35 + 0.65 * mortar), detailFade * 0.85);
          }

          // Analytical 3D mortar groove normal bevels + subtle hand-fired brick face tilt
          float bevelY = (1.0 - smoothstep(0.0, 0.18, fy)) * -0.26 + smoothstep(0.84, 1.0, fy) * 0.22 + (brickRand - 0.5) * 0.06;
          float bevelX = (1.0 - smoothstep(0.0, 0.14, fx)) * -0.20 + smoothstep(0.86, 1.0, fx) * 0.18;
          N = normalize(N + (T_wall * bevelX + vec3(0.0, bevelY, 0.0)) * detailFade);
          mortarCavity = (1.0 - mortar) * 0.42 * detailFade;
          trimRidge = max(trimRidge, (1.0 - mortar) * 0.34 * detailFade);
        } else if (fStyle > 0.5 && fStyle < 2.5) {
          // Painted wood clapboard lap-siding bevels or dressed stone ashlar courses
          roughness = 0.76;
          float lapPhase = fract(hRel * 46.0);
          if (uColorMode == 0) {
            float lap = 0.92 + 0.13 * smoothstep(0.0, 0.35, lapPhase);
            baseCol = mix(baseCol, baseCol * lap, detailFade * 0.85);
          }
          float lapTiltY = mix(-0.28, 0.08, smoothstep(0.0, 0.24, lapPhase));
          N = normalize(N + vec3(0.0, lapTiltY * detailFade, 0.0));
          mortarCavity = (1.0 - smoothstep(0.0, 0.24, lapPhase)) * 0.32 * detailFade;
          trimRidge = max(trimRidge, (1.0 - smoothstep(0.0, 0.20, lapPhase)) * 0.36 * detailFade);
        } else if (fStyle > 5.5) {
          // Fine stucco / plaster trowel micro-grain (roughness = 0.85)
          roughness = 0.85;
          float stG = vnoise(vec2(uW, hRel) * 65.0) - 0.5;
          N = normalize(N + (T_wall * stG + vec3(0.0, stG, 0.0)) * (0.18 * detailFade));
        }
      }

      if (uIsBuilding > 0.5 && isWall > 0.5 && abs(geomN.y) < 0.28 && fStyle > 0.5) {
        // Horizontal coordinate along whichever axis the wall faces
        float uWall = abs(geomN.x) > 0.5 ? vWorldPos.z : vWorldPos.x;

        if (fStyle < 1.5) {
          // Style 1: Historic Residential Sash Windows + Clapboard/Brick Courses + Cream Sills
          float siding = sin(hRel * 155.0) * 0.024;
          baseCol *= (1.0 + siding);

          if (hRel > 0.065) {
            float colIdx = floor(uWall / 0.165);
            float rowIdx = floor((hRel - 0.05) / 0.175);
            float wx = fract(uWall / 0.165);
            float wy = fract((hRel - 0.05) / 0.175);

            float frame = step(0.24, wx) * step(wx, 0.76) * step(0.20, wy) * step(wy, 0.82);
            float pane = step(0.29, wx) * step(wx, 0.71) * step(0.26, wy) * step(wy, 0.76);
            float muntin = (step(0.475, wx) * step(wx, 0.525)) + (step(0.49, wy) * step(wy, 0.54));
            float glass = pane * clamp(1.0 - muntin, 0.0, 1.0);
            float trim = clamp(frame - glass, 0.0, 1.0);

            glassMask = glass;
            trimRidge = max(trimRidge, trim * 0.90);
            N = normalize(mix(N + vec3(0.0, trim * 0.22 * detailFade, 0.0), geomN, glass));
            roughness = mix(roughness, 0.08, glass);

            if (uColorMode == 0) {
              vec3 trimCol = vec3(0.93, 0.91, 0.86);
              vec3 dayGlass = evalGlassWindow(viewDir, geomN, wy, vec3(0.09, 0.15, 0.22), envSkyRef);
              baseCol = mix(baseCol, trimCol, trim * 0.80);
              baseCol = mix(baseCol, dayGlass, glass * 0.92);
            } else {
              baseCol = mix(baseCol, baseCol * 0.55, glass * 0.55);
            }

            if (uAtmosphere >= 1 && uShadingMode == 0) {
              float litRoom = step(uAtmosphere == 2 ? 0.44 : 0.72, hash21(vec2(colIdx, rowIdx)));
              nightEmit = glass * litRoom * (uAtmosphere == 2 ? 0.88 : 0.42);
            }
          }
        } else if (fStyle < 2.5) {
          // Style 2: Grand Victorian Mansion / Romanesque Arched Stonework & Belt Courses
          float belt = step(0.90, fract(hRel / 0.22));
          if (uColorMode == 0) baseCol = mix(baseCol, baseCol * 1.14 + vec3(0.05), belt * 0.55);
          trimRidge = max(trimRidge, belt * 0.75);

          if (hRel > 0.07) {
            float colIdx = floor(uWall / 0.185);
            float rowIdx = floor((hRel - 0.06) / 0.22);
            float wx = fract(uWall / 0.185);
            float wy = fract((hRel - 0.06) / 0.22);

            float archR = length(vec2((wx - 0.5) * 2.15, max(0.0, wy - 0.56) * 2.45));
            float archPane = step(0.27, wx) * step(wx, 0.73) * step(0.20, wy) * step(archR, 0.50);
            float archTrim = clamp(step(0.22, wx) * step(wx, 0.78) * step(0.15, wy) * step(archR, 0.60) - archPane, 0.0, 1.0);

            glassMask = archPane;
            trimRidge = max(trimRidge, archTrim * 0.92);
            N = normalize(mix(N + vec3(0.0, (archTrim + belt) * 0.22 * detailFade, 0.0), geomN, archPane));
            roughness = mix(roughness, 0.08, archPane);

            if (uColorMode == 0) {
              baseCol = mix(baseCol, vec3(0.91, 0.88, 0.81), archTrim * 0.74);
              baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, wy, vec3(0.09, 0.15, 0.22), envSkyRef), archPane * 0.92);
            } else {
              baseCol = mix(baseCol, baseCol * 0.55, archPane * 0.55);
            }

            if (uAtmosphere >= 1 && uShadingMode == 0) {
              float litRoom = step(uAtmosphere == 2 ? 0.40 : 0.68, hash21(vec2(colIdx + 3.0, rowIdx)));
              nightEmit = archPane * litRoom * (uAtmosphere == 2 ? 0.88 : 0.45);
            }
          }
        } else if (fStyle < 3.5) {
          // Style 3: Multi-Story Brick Walk-Up Apartments & Early 1900s Beaux-Arts Commercial
          float groundBand = 1.0 - step(0.16, hRel);
          if (uColorMode == 0) baseCol = mix(baseCol, baseCol * 0.86 + vec3(0.04), groundBand * 0.6);

          float colIdx = floor(uWall / 0.145);
          float rowIdx = floor(hRel / 0.148);
          float wx = fract(uWall / 0.145);
          float wy = fract(hRel / 0.148);
          float pane = step(0.25, wx) * step(wx, 0.75) * step(0.24, wy) * step(wy, 0.78) * step(0.06, hRel);
          float sill = step(0.22, wx) * step(wx, 0.78) * step(0.18, wy) * step(wy, 0.24) * step(0.06, hRel);

          glassMask = pane;
          trimRidge = max(trimRidge, sill * 0.90);
          N = normalize(mix(N + vec3(0.0, sill * 0.26 * detailFade, 0.0), geomN, pane));
          roughness = mix(roughness, 0.08, pane);

          if (uColorMode == 0) {
            baseCol = mix(baseCol, vec3(0.89, 0.86, 0.80), sill * 0.78);
            baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, wy, vec3(0.09, 0.15, 0.22), envSkyRef), pane * 0.90);
          } else {
            baseCol = mix(baseCol, baseCol * 0.58, pane * 0.50);
          }

          if (uAtmosphere >= 1 && uShadingMode == 0) {
            float litRoom = step(uAtmosphere == 2 ? 0.38 : 0.66, hash21(vec2(colIdx + 7.0, rowIdx)));
            nightEmit = pane * litRoom * (uAtmosphere == 2 ? 0.86 : 0.40);
          }
        } else if (fStyle < 4.5) {
          // Style 4: Modern Reflective Glass Curtainwall Skyscraper (Astra, 111 Main, 95 State, Wells Fargo)
          float colIdx = floor(uWall / 0.105);
          float rowIdx = floor(hRel / 0.128);
          float wx = fract(uWall / 0.105);
          float wy = fract(hRel / 0.128);

          float mullion = 1.0 - (step(0.10, wx) * step(wx, 0.90));
          float spandrel = 1.0 - (step(0.16, wy) * step(wy, 0.88));
          float glassPanel = (1.0 - mullion) * (1.0 - spandrel);
          float frameMask = clamp(mullion + spandrel, 0.0, 1.0);

          glassMask = glassPanel;
          trimRidge = max(trimRidge, frameMask * 0.85);
          metallic = mix(0.62, 0.04, glassPanel);
          roughness = mix(0.34, 0.08, glassPanel);
          N = normalize(mix(N + vec3(0.0, spandrel * 0.18 * detailFade, 0.0), geomN, glassPanel));

          if (uColorMode == 0) {
            vec3 reflDir = reflect(-viewDir, geomN);
            float skyGrad = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 glassRefl = mix(baseCol * 0.55, envSkyRef * 0.96, 0.44 + 0.36 * skyGrad);
            vec3 frameMetal = baseCol * 0.74 + vec3(0.10);
            baseCol = mix(frameMetal, glassRefl, glassPanel);
          } else {
            baseCol = mix(baseCol * 0.78, baseCol * 1.06, glassPanel);
          }

          if (uAtmosphere >= 1 && uShadingMode == 0) {
            float officeBand = step(uAtmosphere == 2 ? 0.34 : 0.62, hash21(vec2(floor(colIdx * 0.5), rowIdx)));
            emitCol = mix(vec3(0.86, 0.93, 1.0), vec3(1.0, 0.82, 0.48), hash21(vec2(rowIdx, 3.0)));
            nightEmit = glassPanel * officeBand * (uAtmosphere == 2 ? 0.84 : 0.36);
          }
        } else if (fStyle < 5.5) {
          // Style 5: Sacred Gothic Lancet Stained Glass & Monumental Colonnades
          float wx = fract(uWall / 0.19);
          float wy = fract(hRel / 0.34);
          float lancet = step(0.28, wx) * step(wx, 0.72) * step(0.14, wy) *
                         step(length(vec2((wx - 0.5) * 2.2, max(0.0, wy - 0.62) * 2.1)), 0.48) * step(0.06, hRel);

          glassMask = lancet;
          roughness = mix(roughness, 0.08, lancet);
          N = normalize(mix(N, geomN, lancet));

          if (uColorMode == 0 || (uColorMode == 3 && isBook > 0.5)) {
            baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, wy, vec3(0.16, 0.19, 0.26), envSkyRef), lancet * 0.84);
          } else {
            baseCol = mix(baseCol, baseCol * 0.60, lancet * 0.55);
          }

          if (uAtmosphere >= 1 && uShadingMode == 0) {
            emitCol = vec3(1.0, 0.72, 0.32);
            nightEmit = lancet * (uAtmosphere == 2 ? 0.90 : 0.48);
          }
        } else if (fStyle < 6.5) {
          // Style 6: Half-Timber Tudor Revival & Swiss Craftsman (stucco roughness = 0.85, glass = 0.08)
          float upperMask = step(0.21, hRel);
          float colIdx = floor(uWall / 0.16);
          float rowIdx = floor((hRel - 0.04) / 0.18);
          float wx = fract(uWall / 0.16);
          float wy = fract((hRel - 0.04) / 0.18);
          float stud = 1.0 - (step(0.08, wx) * step(wx, 0.92));
          float beam = step(0.195, hRel) * (1.0 - step(0.225, hRel));
          float brace = (1.0 - smoothstep(0.0, 0.07, abs(wx - wy))) * step(0.5, mod(colIdx, 2.0));
          float timber = clamp((stud + brace) * upperMask + beam, 0.0, 1.0);
          float pane = step(0.28, wx) * step(wx, 0.72) * step(0.24, wy) * step(wy, 0.78) * step(0.06, hRel);

          glassMask = pane;
          trimRidge = max(trimRidge, timber * 0.85);
          roughness = mix(0.85, 0.68, timber);
          roughness = mix(roughness, 0.08, pane);
          N = normalize(mix(N + vec3(0.0, beam * 0.22 * detailFade, 0.0), geomN, pane));

          if (uColorMode == 0 || (uColorMode == 3 && isBook > 0.5)) {
            vec3 stuccoCol = vec3(0.91, 0.87, 0.79);
            vec3 woodTimber = vec3(0.27, 0.19, 0.15);
            baseCol = mix(baseCol, stuccoCol, upperMask * 0.88);
            baseCol = mix(baseCol, woodTimber, timber * 0.88);
            baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, wy, vec3(0.12, 0.18, 0.25), envSkyRef), pane * 0.88);
          } else {
            baseCol = mix(baseCol, baseCol * 0.60, pane * 0.55);
          }
          if (uAtmosphere >= 1 && uShadingMode == 0) {
            float litRoom = step(uAtmosphere == 2 ? 0.42 : 0.70, hash21(vec2(colIdx + 5.0, rowIdx)));
            nightEmit = pane * litRoom * (uAtmosphere == 2 ? 0.88 : 0.42);
          }
        } else if (fStyle < 7.5) {
          // Style 7: Historic Avenues Corner Grocery Storefront
          if (hRel < 0.24) {
            float sx = fract(uWall / 0.24);
            float frieze = step(0.20, hRel);
            float displayGlass = step(0.12, sx) * step(sx, 0.88) * step(0.05, hRel) * (1.0 - frieze);
            glassMask = displayGlass;
            trimRidge = max(trimRidge, frieze * 0.80);
            roughness = mix(roughness, 0.08, displayGlass);
            N = normalize(mix(N, geomN, displayGlass));
            if (uColorMode == 0 || (uColorMode == 3 && isBook > 0.5)) {
              baseCol = mix(baseCol, vec3(0.22, 0.28, 0.24), frieze * 0.82);
              baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, hRel * 3.2, vec3(0.14, 0.21, 0.27), envSkyRef), displayGlass * 0.90);
            } else {
              baseCol = mix(baseCol, baseCol * 0.58, displayGlass * 0.55);
            }
            if (uAtmosphere >= 1 && uShadingMode == 0) {
              emitCol = vec3(1.0, 0.84, 0.46);
              nightEmit = displayGlass * (uAtmosphere == 2 ? 0.92 : 0.54);
            }
          } else {
            float colIdx = floor(uWall / 0.16);
            float rowIdx = floor(hRel / 0.17);
            float wx = fract(uWall / 0.16);
            float wy = fract(hRel / 0.17);
            float pane = step(0.26, wx) * step(wx, 0.74) * step(0.24, wy) * step(wy, 0.78);
            glassMask = pane;
            roughness = mix(roughness, 0.08, pane);
            N = normalize(mix(N, geomN, pane));
            if (uColorMode == 0 || (uColorMode == 3 && isBook > 0.5)) {
              baseCol = mix(baseCol, evalGlassWindow(viewDir, geomN, wy, vec3(0.11, 0.17, 0.24), envSkyRef), pane * 0.88);
            }
            if (uAtmosphere >= 1 && uShadingMode == 0) {
              float litRoom = step(uAtmosphere == 2 ? 0.44 : 0.70, hash21(vec2(colIdx + 9.0, rowIdx)));
              nightEmit = pane * litRoom * (uAtmosphere == 2 ? 0.85 : 0.40);
            }
          }
        } else {
          // Style 8: Streamlined Art Moderne Stucco & Glass-Block Banding
          float speedLine = step(0.86, fract(hRel / 0.09));
          float ribbon = step(0.32, fract(hRel / 0.19)) * step(fract(hRel / 0.19), 0.74) * step(0.14, fract(uWall / 0.26)) * step(fract(uWall / 0.26), 0.88) * step(0.06, hRel);
          float glassBlockGrid = step(0.15, fract(uWall / 0.045)) * step(0.18, fract(hRel / 0.045));
          float blockPane = ribbon * glassBlockGrid;
          glassMask = blockPane;
          trimRidge = max(trimRidge, speedLine * 0.75);
          roughness = mix(0.85, 0.08, blockPane);
          if (uColorMode == 0 || (uColorMode == 3 && isBook > 0.5)) {
            baseCol = mix(baseCol, baseCol * 0.90, speedLine * 0.45);
            baseCol = mix(baseCol, mix(vec3(0.36, 0.54, 0.64), envSkyRef * 0.92, 0.52), blockPane * 0.88);
          }
          if (uAtmosphere >= 1 && uShadingMode == 0) {
            emitCol = vec3(0.82, 0.94, 1.0);
            nightEmit = blockPane * (uAtmosphere == 2 ? 0.86 : 0.45);
          }
        }
      }

      // Ground-contact Ambient Occlusion + Organic Leafy Canopy Normal & Translucency on Urban Forest Trees
      float groundAO = uIsBuilding > 0.5 ? mix(0.66, 1.0, smoothstep(0.0, 0.24, hRel)) : 1.0;
      vec3 treeTranslucency = vec3(0.0);

      if (uBatchKind == 3) {
        float leafNoise = vnoise(vWorldPos.xz * 26.0 + vWorldPos.y * 19.0);
        float leafNX = vnoise((vWorldPos.xz + vec2(0.03, 0.0)) * 26.0 + vWorldPos.y * 19.0) - leafNoise;
        float leafNZ = vnoise((vWorldPos.xz + vec2(0.0, 0.03)) * 26.0 + vWorldPos.y * 19.0) - leafNoise;
        baseCol *= (0.82 + 0.34 * leafNoise);
        N = normalize(N + vec3(-leafNX, (leafNoise - 0.5) * 0.35, -leafNZ) * (0.95 * detailFade));
        groundAO = mix(0.66, 1.05, smoothstep(0.06, 0.48, hRel));
        if (geomN.y > -0.25 && baseCol.g > baseCol.r && uShadingMode == 0) {
          float backSun = pow(max(dot(viewDir, -sunN), 0.0), 3.0);
          treeTranslucency = vec3(0.36, 0.50, 0.12) * backSun * (uAtmosphere == 2 ? 0.05 : 0.42);
        }
      }

      // ======================================================================
      // Mode 2: Blender Workbench Clay / Cavity Architectural Maquette
      // ======================================================================
      if (uShadingMode == 2) {
        vec3 clayCol = vec3(0.81, 0.75, 0.68);
        if (uBatchKind == 0) {
          clayCol = mix(vec3(0.62, 0.58, 0.53), vec3(0.74, 0.70, 0.64), trimRidge);
        } else if (uBatchKind == 1) {
          clayCol = (vColor.b > vColor.r + 0.18) ? vec3(0.51, 0.57, 0.62) : vec3(0.73, 0.59, 0.48);
        } else if (uBatchKind == 3) {
          clayCol = vec3(0.67, 0.67, 0.57);
        } else if (uBatchKind == 4) {
          clayCol = vec3(0.89, 0.67, 0.45);
        } else if (uIsBuilding > 0.5) {
          if (isBook > 0.5 || vEraCat > 4.5) {
            // Warm Siena Terracotta Clay for the 720 Documented Book Houses, Monuments & Custom .GLB
            clayCol = isWall > 0.5 ? vec3(0.84, 0.59, 0.44) : vec3(0.74, 0.50, 0.37);
          } else {
            // Sculptural Plaster / Travertine Bisque for Contextual Neighborhood Massing
            clayCol = isWall > 0.5 ? vec3(0.83, 0.77, 0.70) : vec3(0.74, 0.68, 0.61);
          }
        }

        // Screen-free camera view-space normal for authentic Blender Clay MatCap lighting
        vec3 camFwd = -viewDir;
        vec3 camRight = normalize(cross(camFwd, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
        vec3 camUp = cross(camRight, camFwd);
        vec3 nView = vec3(dot(N, camRight), dot(N, camUp), dot(N, viewDir));

        vec3 mcKeyDir = normalize(vec3(-0.40, 0.58, 0.71));
        vec3 mcFillDir = normalize(vec3(0.55, -0.34, 0.76));
        float mcKey = max(dot(nView, mcKeyDir), 0.0);
        float mcFill = max(dot(nView, mcFillDir), 0.0);
        vec3 mcHalf = normalize(vec3(0.0, 0.0, 1.0) + mcKeyDir);
        float claySheen = D_GGX(max(dot(nView, mcHalf), 0.0), 0.50) * 0.065 * mcKey;

        // World-normal ridge highlights + foundation/window/mortar crevice cavity shading
        float baseCavity = uIsBuilding > 0.5 ? mix(0.50, 1.0, smoothstep(0.0, 0.22, hRel)) : groundAO;
        float windowCavity = 1.0 - glassMask * 0.24;
        float creviceCavity = 1.0 - mortarCavity * 0.48;
        float cavity = baseCavity * windowCavity * creviceCavity;

        float silhouetteRim = pow(1.0 - max(dot(N, viewDir), 0.0), 2.5);
        float ridge = silhouetteRim * 0.22 + trimRidge * 0.16 + max(0.0, geomN.y) * 0.05;

        vec3 clayLit = clayCol * cavity * (0.30 + 0.72 * mcKey + 0.24 * mcFill)
                     + vec3(0.98, 0.91, 0.84) * (claySheen + ridge);

        if (uIsBuilding > 0.5 && vBuildProgress > 0.01 && vBuildProgress < 0.88) {
          clayLit = mix(clayLit, vec3(0.98, 0.74, 0.36), sin(vBuildProgress * PI) * 0.38);
        }
        float clayFog = smoothstep(140.0, 320.0, dist);
        clayLit = mix(clayLit, vec3(0.22, 0.21, 0.20), clayFog * 0.55);
        gl_FragColor = vec4(acesObj(clayLit), 1.0);
        return;
      }

      // ======================================================================
      // Mode 3: Blender Architectural Wire-Relief / Cyan Engineering Blueprint
      // ======================================================================
      if (uShadingMode == 3) {
        vec3 bpBody = vec3(0.055, 0.150, 0.275);
        if (uBatchKind == 0) {
          bpBody = vec3(0.045, 0.122, 0.225);
        } else if (uBatchKind == 1) {
          bpBody = (vColor.b > vColor.r + 0.18) ? vec3(0.08, 0.34, 0.56) : vec3(0.07, 0.19, 0.33);
        } else if (uBatchKind == 3) {
          bpBody = vec3(0.048, 0.145, 0.245);
        } else if (uBatchKind == 4) {
          bpBody = vec3(0.12, 0.38, 0.62);
        } else if (uIsBuilding > 0.5) {
          if (isBook > 0.5 || vEraCat > 4.5) {
            bpBody = isWall > 0.5 ? vec3(0.085, 0.235, 0.410) : vec3(0.110, 0.285, 0.485);
          } else {
            bpBody = isWall > 0.5 ? vec3(0.055, 0.150, 0.275) : vec3(0.072, 0.190, 0.335);
          }
        }

        // Architectural elevation & structural bay wire-relief lines
        float storyWire = (1.0 - smoothstep(0.0, 0.045, abs(fract(hRel / 0.16 + 0.5) - 0.5))) * detailFade;
        float uCoord = abs(geomN.x) > 0.5 ? vWorldPos.z : vWorldPos.x;
        float bayWire = (1.0 - smoothstep(0.0, 0.038, abs(fract(uCoord / 0.18 + 0.5) - 0.5))) * detailFade * isWall;
        float baseDatum = uIsBuilding > 0.5 ? (1.0 - smoothstep(0.0, 0.032, hRel)) : 0.0;

        float ndlBP = max(dot(N, normalize(vec3(-0.52, 0.72, 0.46))), 0.0);
        float edgeRim = pow(1.0 - max(dot(N, viewDir), 0.0), 2.0);
        float wireMask = clamp(trimRidge * 0.95 + glassMask * 0.42 + storyWire * 0.34 + bayWire * 0.26 + baseDatum * 0.65, 0.0, 1.0);

        vec3 bpLit = bpBody * (0.64 + 0.52 * ndlBP);
        bpLit = mix(bpLit, vec3(0.46, 0.86, 1.00), wireMask * 0.76);
        bpLit += vec3(0.58, 0.92, 1.00) * edgeRim * (uIsBuilding > 0.5 ? 0.68 : 0.38);

        if (uBatchKind == 4 || vEraCat > 8.5) {
          bpLit += vec3(0.28, 0.72, 0.95) * 0.35;
        }
        float bpFog = smoothstep(130.0, 320.0, dist);
        bpLit = mix(bpLit, vec3(0.04, 0.10, 0.19), bpFog * 0.65);
        gl_FragColor = vec4(clamp(bpLit, 0.0, 1.0), 1.0);
        return;
      }

      // ======================================================================
      // Modes 0 & 1: Blender Principled BSDF (Cook-Torrance GGX Microfacet PBR)
      // ======================================================================
      vec3 F0 = mix(vec3(mix(0.04, 0.068, glassMask)), baseCol, metallic);
      float NdotV = max(dot(N, viewDir), 0.001);
      vec3 F_ibl = F_SchlickRoughness(NdotV, F0, roughness);
      vec3 kD_ibl = (vec3(1.0) - F_ibl) * (1.0 - metallic);
      vec3 R = reflect(-viewDir, N);

      if (uShadingMode == 1) {
        // Mode 1: Blender Material Preview (Balanced 3-Point Studio HDRI + Crisp GGX + Zero Fog)
        vec3 L_key  = normalize(vec3(-0.52, 0.76, 0.39));
        vec3 L_fill = normalize(vec3(0.68, 0.44, -0.58));
        vec3 L_rim  = normalize(vec3(0.15, 0.58, 0.80));

        vec3 direct1 = evalPrincipledLight(N, viewDir, L_key,  baseCol, roughness, metallic, F0, vec3(2.45, 2.38, 2.26));
        vec3 direct2 = evalPrincipledLight(N, viewDir, L_fill, baseCol, roughness, metallic, F0, vec3(0.92, 1.04, 1.22));
        vec3 direct3 = evalPrincipledLight(N, viewDir, L_rim,  baseCol, roughness, metallic, F0, vec3(0.76, 0.72, 0.66));

        float hemiUp = 0.48 + 0.52 * clamp(N.y, 0.0, 1.0);
        vec3 studioIrr = mix(vec3(0.32, 0.30, 0.28), vec3(0.56, 0.60, 0.68), hemiUp);
        vec3 studioEnv = mix(vec3(0.36, 0.35, 0.33), vec3(0.84, 0.88, 0.95), clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 ibl = (kD_ibl * baseCol * studioIrr + F_ibl * studioEnv * (1.0 - roughness * 0.72)) * groundAO;

        vec3 studioLit = ibl + (direct1 + direct2 + direct3) * (0.35 + 0.65 * groundAO);
        if (uBatchKind == 4) {
          studioLit += baseCol * 0.22;
        } else if (vEraCat > 8.5) {
          studioLit = mix(studioLit, baseCol * 1.15, 0.55);
        }
        if (uIsBuilding > 0.5 && vBuildProgress > 0.01 && vBuildProgress < 0.88) {
          studioLit = mix(studioLit, vec3(1.0, 0.82, 0.36), sin(vBuildProgress * PI) * 0.40);
        }
        gl_FragColor = vec4(acesObj(studioLit), 1.0);
        return;
      }

      // Mode 0: EEVEE Rendered PBR (Directional Sun GGX + Atmospheric Sky/Ground IBL + Night Lamps + Fog)
      vec3 sunRadiance = uAtmosphere == 0 ? vec3(3.15, 2.92, 2.60) :
                         uAtmosphere == 1 ? vec3(3.55, 1.95, 1.05) :
                                            vec3(0.46, 0.60, 1.02);
      vec3 directSun = evalPrincipledLight(N, viewDir, sunN, baseCol, roughness, metallic, F0, sunRadiance);

      float skyHemi = 0.42 + 0.58 * max(N.y, 0.0);
      float backBounce = max(dot(N, normalize(vec3(-sunN.x, 0.24, -sunN.z))), 0.0) * 0.18;
      float ambStrength = uAtmosphere == 2 ? 0.22 : 0.48;

      vec3 groundEnv = uAtmosphere == 0 ? vec3(0.34, 0.31, 0.26) :
                       uAtmosphere == 1 ? vec3(0.38, 0.22, 0.16) :
                                          vec3(0.04, 0.06, 0.10);
      vec3 envRefl = mix(groundEnv, uSkyColor * (uAtmosphere == 2 ? 0.55 : 1.08), clamp(R.y * 0.5 + 0.5, 0.0, 1.0));

      vec3 iblDiff = kD_ibl * baseCol * uSkyColor * (ambStrength * skyHemi + backBounce);
      vec3 iblSpec = F_ibl * envRefl * (1.0 - roughness * 0.74) * (uAtmosphere == 2 ? 0.35 : 0.88);

      vec3 lit = (iblDiff + iblSpec) * groundAO
               + directSun * (0.28 + 0.72 * groundAO)
               + treeTranslucency;

      if (uAtmosphere == 2) lit *= 0.72;

      // Dusk & Night Heritage Boulevard Streetlamp Bounce on Lower Facades, Porch Columns & Sidewalks!
      if (uAtmosphere >= 1 && hRel < 0.62 && uCurrentYear >= 1906.0) {
        float northPos = -vWorldPos.z;
        float eastPos = vWorldPos.x;
        // 1906 Downtown/South Temple lamps + 1912 Avenues 1st/3rd/6th/9th Ave & B/E/I St boulevard lamps
        float stDist = min(abs(northPos), min(abs(eastPos), abs(eastPos - 7.92)));
        float aveLamp = uCurrentYear >= 1912.0
          ? min(
              min(abs(northPos - 4.125), abs(northPos - 12.375)),
              min(min(abs(northPos - 24.75), abs(northPos - 37.125)),
                  min(abs(eastPos - 22.125), min(abs(eastPos - 34.50), abs(eastPos - 51.00))))
            )
          : 99.0;
        float blvdDist = min(stDist, aveLamp);
        float lampSpacing = 0.55 + 0.45 * cos(eastPos * 1.52) * cos(northPos * 1.52);
        float blvdPool = (1.0 - smoothstep(0.0, 1.45, blvdDist)) * (1.0 - smoothstep(0.0, 0.62, hRel)) * lampSpacing;
        float lampStrength = uAtmosphere == 2 ? 0.42 : 0.20;
        lit += baseCol * vec3(1.12, 0.78, 0.36) * blvdPool * lampStrength;
      }

      if (nightEmit > 0.001) {
        lit = mix(lit, emitCol * 1.20, nightEmit);
      }

      if (uIsBuilding > 0.5 && vBuildProgress > 0.01 && vBuildProgress < 0.88) {
        float pulse = sin(vBuildProgress * PI) * 0.42;
        lit = mix(lit, vec3(1.0, 0.82, 0.36), pulse);
      }

      if (vEraCat > 8.5) {
        if (uBatchKind == 4) {
          // Streetcars & dynamic markers keep GGX 0.38 enamel sheen + crisp visibility lift!
          float isGlowPart = step(2.40, baseCol.r + baseCol.g + baseCol.b);
          lit = mix(lit + baseCol * 0.28, baseCol * 1.24, isGlowPart * 0.78);
        } else {
          // Cast-iron streetlamp glass lantern globes: frosted glass by day, warm incandescent lantern at dusk/night!
          if (uAtmosphere >= 1) {
            lit = mix(lit, baseCol * vec3(1.38, 1.12, 0.74), uAtmosphere == 2 ? 0.95 : 0.80);
          } else {
            lit = lit * 0.52 + baseCol * 0.68;
          }
        }
      }

      float fog = smoothstep(48.0, 238.0, dist);
      lit = mix(lit, uFogColor, fog * 0.74);

      gl_FragColor = vec4(acesObj(lit), 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // Geometry Buffer Builder (15 floats per vertex for OBJECT_VS)
  // --------------------------------------------------------------------------
  function createVertexCollector(initialFloats) {
    let data = new Float32Array(initialFloats || 131072);
    let len = 0;

    function ensure(extra) {
      if (len + extra <= data.length) return;
      let nextSize = data.length * 2;
      while (nextSize < len + extra) nextSize *= 2;
      const next = new Float32Array(nextSize);
      next.set(data);
      data = next;
    }

    function pushVertex(px, py, pz, nx, ny, nz, r, g, b, yStart, yEnd, baseY, eraCat, flags, facade) {
      ensure(15);
      data[len++] = px;
      data[len++] = py;
      data[len++] = pz;
      data[len++] = nx;
      data[len++] = ny;
      data[len++] = nz;
      data[len++] = r;
      data[len++] = g;
      data[len++] = b;
      data[len++] = yStart;
      data[len++] = yEnd;
      data[len++] = baseY;
      data[len++] = eraCat;
      data[len++] = flags;
      data[len++] = facade || 0;
    }

    function pushTriOutward(cx, cy, cz, ax, ay, az, bx, by, bz, dx, dy, dz, col, yStart, yEnd, baseY, eraCat, flags, facade) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = dx - ax, vy = dy - ay, vz = dz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;

      const mx = (ax + bx + dx) / 3 - cx;
      const my = (ay + by + dy) / 3 - cy;
      const mz = (az + bz + dz) / 3 - cz;
      if (nx * mx + ny * my + nz * mz < 0) {
        nx = -nx; ny = -ny; nz = -nz;
        pushVertex(ax, ay, az, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
        pushVertex(dx, dy, dz, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
        pushVertex(bx, by, bz, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
      } else {
        pushVertex(ax, ay, az, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
        pushVertex(bx, by, bz, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
        pushVertex(dx, dy, dz, nx, ny, nz, col[0], col[1], col[2], yStart, yEnd, baseY, eraCat, flags, facade);
      }
    }

    function pushQuadOutward(cx, cy, cz, p0, p1, p2, p3, col, yStart, yEnd, baseY, eraCat, flags, facade) {
      pushTriOutward(cx, cy, cz, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], col, yStart, yEnd, baseY, eraCat, flags, facade);
      pushTriOutward(cx, cy, cz, p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], col, yStart, yEnd, baseY, eraCat, flags, facade);
    }

    return {
      pushVertex: pushVertex,
      pushTriOutward: pushTriOutward,
      pushQuadOutward: pushQuadOutward,
      finish: function () {
        return {
          array: data.subarray(0, len),
          vertexCount: Math.floor(len / 15)
        };
      }
    };
  }

  // Append a 3D architectural building part with overhanging roof eaves & cornice caps!
  function appendBuildingGeometry(col, b) {
    const cx = b.east;
    const cz = -b.north;
    const y0 = b.baseY + (b.yOffset || 0) - (b.yOffset ? 0.0 : 0.15);
    const y1 = b.baseY + (b.yOffset || 0) + b.h;
    const y2 = y1 + (b.roofH || 0);
    const midY = (y0 + y1) * 0.5;
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    const ov = b.overhang || 0;

    const bookBit = (b.isBookSite || b.landmarkId) ? 4.0 : 0.0;
    const wallFlags = 1.0 + (b.isPlatD ? 2.0 : 0.0) + bookBit;
    const roofFlags = 0.0 + (b.isPlatD ? 2.0 : 0.0) + bookBit;
    const ys = b.yearBuilt;
    const ye = b.yearEnd;
    const base = b.baseY;
    const ec = b.eraCat;
    const fac = b.facade !== undefined ? b.facade : 1;

    if (b.shape === 'cylinder' || b.shape === 'octagon' || b.shape === 'dome') {
      const segs = b.shape === 'octagon' ? 8 : 12;
      if (b.shape === 'cylinder' || b.shape === 'octagon') {
        const rhw = hw + ov, rhd = hd + ov;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          const x0 = cx + c0 * hw, z0 = cz + s0 * hd;
          const x1 = cx + c1 * hw, z1 = cz + s1 * hd;
          col.pushQuadOutward(cx, midY, cz, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], b.wallColor, ys, ye, base, ec, wallFlags, fac);
          if (b.roofH > 0.01) {
            const ex0 = cx + c0 * rhw, ez0 = cz + s0 * rhd;
            const ex1 = cx + c1 * rhw, ez1 = cz + s1 * rhd;
            col.pushTriOutward(cx, y1 - 0.05, cz, ex0, y1, ez0, ex1, y1, ez1, cx, y2, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
          } else {
            col.pushTriOutward(cx, midY, cz, x0, y1, z0, x1, y1, z1, cx, y1, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
          }
        }
      } else {
        const yMid = y0 + (y1 - y0) * 0.62;
        const rMid = 0.76;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          col.pushQuadOutward(
            cx, y0 - 0.1, cz,
            [cx + c0 * hw, y0, cz + s0 * hd],
            [cx + c1 * hw, y0, cz + s1 * hd],
            [cx + c1 * hw * rMid, yMid, cz + s1 * hd * rMid],
            [cx + c0 * hw * rMid, yMid, cz + s0 * hd * rMid],
            b.roofColor, ys, ye, base, ec, roofFlags, 0
          );
          col.pushTriOutward(
            cx, y0 - 0.1, cz,
            cx + c0 * hw * rMid, yMid, cz + s0 * hd * rMid,
            cx + c1 * hw * rMid, yMid, cz + s1 * hd * rMid,
            cx, y1 + (b.roofH || 0), cz,
            b.roofColor, ys, ye, base, ec, roofFlags, 0
          );
        }
      }
      return;
    }

    // Rectangular 4-wall body
    const xL = cx - hw, xR = cx + hw;
    const zN = cz - hd, zS = cz + hd;

    const bSW = [xL, y0, zS], bSE = [xR, y0, zS], bNE = [xR, y0, zN], bNW = [xL, y0, zN];
    const tSW = [xL, y1, zS], tSE = [xR, y1, zS], tNE = [xR, y1, zN], tNW = [xL, y1, zN];

    col.pushQuadOutward(cx, midY, cz, bSW, bSE, tSE, tSW, b.wallColor, ys, ye, base, ec, wallFlags, fac);
    col.pushQuadOutward(cx, midY, cz, bSE, bNE, tNE, tSE, b.wallColor, ys, ye, base, ec, wallFlags, fac);
    col.pushQuadOutward(cx, midY, cz, bNE, bNW, tNW, tNE, b.wallColor, ys, ye, base, ec, wallFlags, fac);
    col.pushQuadOutward(cx, midY, cz, bNW, bSW, tSW, tNW, b.wallColor, ys, ye, base, ec, wallFlags, fac);

    // Overhanging eave corners
    const exL = xL - ov, exR = xR + ov;
    const ezN = zN - ov, ezS = zS + ov;
    const eSW = [exL, y1, ezS], eSE = [exR, y1, ezS], eNE = [exR, y1, ezN], eNW = [exL, y1, ezN];

    if (!b.roofH || b.roofH < 0.02 || b.shape === 'box') {
      if (ov > 0.01) {
        // Projecting classical cornice / parapet cap for flat-roofed masonry buildings!
        const cy0 = y1 - 0.032, cy1 = y1 + 0.022, cMid = y1;
        const cCol = [
          Math.min(1, b.wallColor[0] * 1.08 + 0.05),
          Math.min(1, b.wallColor[1] * 1.08 + 0.05),
          Math.min(1, b.wallColor[2] * 1.08 + 0.05)
        ];
        const cbSW = [exL, cy0, ezS], cbSE = [exR, cy0, ezS], cbNE = [exR, cy0, ezN], cbNW = [exL, cy0, ezN];
        const ctSW = [exL, cy1, ezS], ctSE = [exR, cy1, ezS], ctNE = [exR, cy1, ezN], ctNW = [exL, cy1, ezN];
        col.pushQuadOutward(cx, cMid, cz, cbSW, cbSE, ctSE, ctSW, cCol, ys, ye, base, ec, roofFlags, 0);
        col.pushQuadOutward(cx, cMid, cz, cbSE, cbNE, ctNE, ctSE, cCol, ys, ye, base, ec, roofFlags, 0);
        col.pushQuadOutward(cx, cMid, cz, cbNE, cbNW, ctNW, ctNE, cCol, ys, ye, base, ec, roofFlags, 0);
        col.pushQuadOutward(cx, cMid, cz, cbNW, cbSW, ctSW, ctNW, cCol, ys, ye, base, ec, roofFlags, 0);
        col.pushQuadOutward(cx, cy0, cz, ctSW, ctSE, ctNE, ctNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      } else {
        col.pushQuadOutward(cx, midY, cz, tSW, tSE, tNE, tNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      }
      return;
    }

    // Closed underside soffit when overhanging eaves project outward
    if (ov > 0.008) {
      const soffitCol = [b.roofColor[0] * 0.78, b.roofColor[1] * 0.78, b.roofColor[2] * 0.78];
      const sy = y1 - 0.004;
      col.pushQuadOutward(cx, y2, cz, [exL, sy, ezS], [exL, sy, ezN], [exR, sy, ezN], [exR, sy, ezS], soffitCol, ys, ye, base, ec, roofFlags, 0);
    }

    if (b.shape === 'pyramid') {
      col.pushTriOutward(cx, y1 - 0.05, cz, eSW[0], eSW[1], eSW[2], eSE[0], eSE[1], eSE[2], cx, y2, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushTriOutward(cx, y1 - 0.05, cz, eSE[0], eSE[1], eSE[2], eNE[0], eNE[1], eNE[2], cx, y2, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushTriOutward(cx, y1 - 0.05, cz, eNE[0], eNE[1], eNE[2], eNW[0], eNW[1], eNW[2], cx, y2, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushTriOutward(cx, y1 - 0.05, cz, eNW[0], eNW[1], eNW[2], eSW[0], eSW[1], eSW[2], cx, y2, cz, b.roofColor, ys, ye, base, ec, roofFlags, 0);
    } else if (b.shape === 'gableNS') {
      const rS = [cx, y2, ezS];
      const rN = [cx, y2, ezN];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNW, eSW, rS, rN, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSE, eNE, rN, rS, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      // Flush gable wall triangles beneath overhanging rake eaves
      col.pushTriOutward(cx, midY, cz, tSW[0], tSW[1], tSW[2], tSE[0], tSE[1], tSE[2], cx, y2 - 0.005, zS, b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, tNE[0], tNE[1], tNE[2], tNW[0], tNW[1], tNW[2], cx, y2 - 0.005, zN, b.wallColor, ys, ye, base, ec, wallFlags, 0);
    } else if (b.shape === 'gableEW') {
      const rW = [exL, y2, cz];
      const rE = [exR, y2, cz];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSW, eSE, rE, rW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNE, eNW, rW, rE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushTriOutward(cx, midY, cz, tSE[0], tSE[1], tSE[2], tNE[0], tNE[1], tNE[2], xR, y2 - 0.005, cz, b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, tNW[0], tNW[1], tNW[2], tSW[0], tSW[1], tSW[2], xL, y2 - 0.005, cz, b.wallColor, ys, ye, base, ec, wallFlags, 0);
    } else if (b.shape === 'gambrelNS') {
      // Authentic Dutch Colonial Revival 2-pitch Gambrel Roof (ridge runs N-S)
      const yK = y1 + (y2 - y1) * 0.64;
      const kxL = cx - hw * 0.72, kxR = cx + hw * 0.72;
      const kNW = [kxL, yK, ezN], kSW = [kxL, yK, ezS], kSE = [kxR, yK, ezS], kNE = [kxR, yK, ezN];
      const rS = [cx, y2, ezS], rN = [cx, y2, ezN];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNW, eSW, kSW, kNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, kNW, kSW, rS, rN, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSE, eNE, kNE, kSE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, kSE, kNE, rN, rS, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      // 5-sided South & North gambrel end walls
      col.pushQuadOutward(cx, midY, cz, tSW, tSE, [kxR, yK - 0.004, zS], [kxL, yK - 0.004, zS], b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, kxL, yK - 0.004, zS, kxR, yK - 0.004, zS, cx, y2 - 0.005, zS, b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushQuadOutward(cx, midY, cz, tNE, tNW, [kxL, yK - 0.004, zN], [kxR, yK - 0.004, zN], b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, kxR, yK - 0.004, zN, kxL, yK - 0.004, zN, cx, y2 - 0.005, zN, b.wallColor, ys, ye, base, ec, wallFlags, 0);
    } else if (b.shape === 'gambrelEW') {
      // Authentic Dutch Colonial Revival 2-pitch Gambrel Roof (ridge runs E-W)
      const yK = y1 + (y2 - y1) * 0.64;
      const kzN = cz - hd * 0.72, kzS = cz + hd * 0.72;
      const kSW = [exL, yK, kzS], kSE = [exR, yK, kzS], kNE = [exR, yK, kzN], kNW = [exL, yK, kzN];
      const rW = [exL, y2, cz], rE = [exR, y2, cz];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSW, eSE, kSE, kSW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, kSW, kSE, rE, rW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNE, eNW, kNW, kNE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, kNE, kNW, rW, rE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      // 5-sided East & West gambrel end walls
      col.pushQuadOutward(cx, midY, cz, tSE, tNE, [xR, yK - 0.004, kzN], [xR, yK - 0.004, kzS], b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, xR, yK - 0.004, kzS, xR, yK - 0.004, kzN, xR, y2 - 0.005, cz, b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushQuadOutward(cx, midY, cz, tNW, tSW, [xL, yK - 0.004, kzS], [xL, yK - 0.004, kzN], b.wallColor, ys, ye, base, ec, wallFlags, 0);
      col.pushTriOutward(cx, midY, cz, xL, yK - 0.004, kzN, xL, yK - 0.004, kzS, xL, y2 - 0.005, cz, b.wallColor, ys, ye, base, ec, wallFlags, 0);
    } else if (b.shape === 'mansard') {
      // Authentic Second Empire Double-Pitched Curbed Mansard Roof
      const yM = y1 + (y2 - y1) * 0.80;
      const inM = Math.min(hw, hd) * 0.24;
      const mNW = [xL + inM, yM, zN + inM], mNE = [xR - inM, yM, zN + inM];
      const mSE = [xR - inM, yM, zS - inM], mSW = [xL + inM, yM, zS - inM];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSW, eSE, mSE, mSW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSE, eNE, mNE, mSE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNE, eNW, mNW, mNE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNW, eSW, mSW, mNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      const crestCol = [b.roofColor[0] * 1.12, b.roofColor[1] * 1.12, b.roofColor[2] * 1.12];
      const inT = Math.min(hw, hd) * 0.46;
      const cNW = [xL + inT, y2, zN + inT], cNE = [xR - inT, y2, zN + inT];
      const cSE = [xR - inT, y2, zS - inT], cSW = [xL + inT, y2, zS - inT];
      col.pushQuadOutward(cx, y1 - 0.05, cz, mSW, mSE, cSE, cSW, crestCol, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, mSE, mNE, cNE, cSE, crestCol, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, mNE, mNW, cNW, cNE, crestCol, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, mNW, mSW, cSW, cNW, crestCol, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, cSW, cSE, cNE, cNW, crestCol, ys, ye, base, ec, roofFlags, 0);
    } else {
      // Hip roof with overhanging eaves
      const insetX = Math.min((hw + ov) * 0.45, (hd + ov) * 0.45);
      const rNW = [exL + insetX, y2, ezN + insetX];
      const rNE = [exR - insetX, y2, ezN + insetX];
      const rSE = [exR - insetX, y2, ezS - insetX];
      const rSW = [exL + insetX, y2, ezS - insetX];
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSW, eSE, rSE, rSW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eSE, eNE, rNE, rSE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNE, eNW, rNW, rNE, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, eNW, eSW, rSW, rNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
      col.pushQuadOutward(cx, y1 - 0.05, cz, rSW, rSE, rNE, rNW, b.roofColor, ys, ye, base, ec, roofFlags, 0);
    }
  }

  function appendTerrainRibbon(col, path, width, yLift, color, yearBuilt, yearEnd, subdivideStep, roadKindArg) {
    const step = subdivideStep || 1.1;
    const roadKind = roadKindArg !== undefined ? roadKindArg : 0;
    const pts = [];
    for (let i = 0; i < path.length - 1; i++) {
      const p0 = path[i], p1 = path[i + 1];
      const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const segs = Math.max(1, Math.ceil(dist / step));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        pts.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
      }
    }
    pts.push(path[path.length - 1]);

    const hw = width * 0.5;
    let sAlong = 0.0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dn = b[1] - a[1];
      const len = Math.hypot(dx, dn) || 1;
      const px = (-dn / len) * hw, pn = (dx / len) * hw;

      const e0L = a[0] + px, n0L = a[1] + pn;
      const e0R = a[0] - px, n0R = a[1] - pn;
      const e1L = b[0] + px, n1L = b[1] + pn;
      const e1R = b[0] - px, n1R = b[1] - pn;

      const y0L = Geo.getTerrainY(e0L, n0L) + yLift;
      const y0R = Geo.getTerrainY(e0R, n0R) + yLift;
      const y1L = Geo.getTerrainY(e1L, n1L) + yLift;
      const y1R = Geo.getTerrainY(e1R, n1R) + yLift;
      const baseY = Math.min(y0L, y0R, y1L, y1R) - yLift;
      const s0 = sAlong;
      const s1 = sAlong + len;
      sAlong = s1;

      // Pack sAlong in eraCat (aBuildMeta.y), roadKind in flags (aBuildMeta.z), signed cross-street uLat (-1..+1) in facade (aBuildMeta.w)
      col.pushVertex(e0L, y0L, -n0L, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s0, roadKind, -1.0);
      col.pushVertex(e0R, y0R, -n0R, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s0, roadKind,  1.0);
      col.pushVertex(e1R, y1R, -n1R, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s1, roadKind,  1.0);

      col.pushVertex(e0L, y0L, -n0L, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s0, roadKind, -1.0);
      col.pushVertex(e1R, y1R, -n1R, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s1, roadKind,  1.0);
      col.pushVertex(e1L, y1L, -n1L, 0, 1, 0, color[0], color[1], color[2], yearBuilt, yearEnd, baseY, s1, roadKind, -1.0);
    }
  }

  function appendExtrudedWall(col, wall) {
    const pts = [];
    for (let i = 0; i < wall.path.length - 1; i++) {
      const p0 = wall.path[i], p1 = wall.path[i + 1];
      const segs = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 1.5));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        pts.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
      }
    }
    pts.push(wall.path[wall.path.length - 1]);

    const hw = wall.width * 0.5;
    const adobeSide = [0.74, 0.59, 0.43];
    const adobeTop = [0.81, 0.67, 0.50];

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dn = b[1] - a[1];
      const len = Math.hypot(dx, dn) || 1;
      const px = (-dn / len) * hw, pn = (dx / len) * hw;

      const ya = Geo.getTerrainY(a[0], a[1]);
      const yb = Geo.getTerrainY(b[0], b[1]);
      const cx = (a[0] + b[0]) * 0.5;
      const cz = -(a[1] + b[1]) * 0.5;
      const cy = (ya + yb) * 0.5 + wall.height * 0.4;

      const b0L = [a[0] + px, ya - 0.08, -(a[1] + pn)];
      const b0R = [a[0] - px, ya - 0.08, -(a[1] - pn)];
      const b1L = [b[0] + px, yb - 0.08, -(b[1] + pn)];
      const b1R = [b[0] - px, yb - 0.08, -(b[1] - pn)];

      const t0L = [a[0] + px, ya + wall.height, -(a[1] + pn)];
      const t0R = [a[0] - px, ya + wall.height, -(a[1] - pn)];
      const t1L = [b[0] + px, yb + wall.height, -(b[1] + pn)];
      const t1R = [b[0] - px, yb + wall.height, -(b[1] - pn)];

      col.pushQuadOutward(cx, cy, cz, b0L, b1L, t1L, t0L, adobeSide, wall.yearBuilt, wall.yearEnd, ya, 0, 0, 0);
      col.pushQuadOutward(cx, cy, cz, b1R, b0R, t0R, t1R, adobeSide, wall.yearBuilt, wall.yearEnd, ya, 0, 0, 0);
      col.pushQuadOutward(cx, cy, cz, t0L, t1L, t1R, t0R, adobeTop, wall.yearBuilt, wall.yearEnd, ya, 0, 0, 0);
    }
  }

  // Helper: Emit an 8-sided organic 3D ellipsoidal foliage cluster lobe for botanical trees
  function appendFoliageEllipsoid(col, lx, ly, lz, rx, ry, rz, baseCol, ys, treeBaseY) {
    const SEG = 8;
    const yBot = ly - ry * 0.82;
    const yLow = ly - ry * 0.28;
    const yHigh = ly + ry * 0.36;
    const yTop = ly + ry;

    const cShade = [baseCol[0] * 0.78, baseCol[1] * 0.80, baseCol[2] * 0.82];
    const cMid   = baseCol;
    const cCrown = [Math.min(1.0, baseCol[0] * 1.13 + 0.02), Math.min(1.0, baseCol[1] * 1.12 + 0.02), Math.min(1.0, baseCol[2] * 1.06)];

    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * Math.PI * 2.0;
      const a1 = ((i + 1) / SEG) * Math.PI * 2.0;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const pLow0  = [lx + c0 * rx * 0.94, yLow,  lz + s0 * rz * 0.94];
      const pLow1  = [lx + c1 * rx * 0.94, yLow,  lz + s1 * rz * 0.94];
      const pHigh0 = [lx + c0 * rx * 0.82, yHigh, lz + s0 * rz * 0.82];
      const pHigh1 = [lx + c1 * rx * 0.82, yHigh, lz + s1 * rz * 0.82];

      // Lower underside skirt
      col.pushTriOutward(lx, ly, lz, pLow1[0], pLow1[1], pLow1[2], pLow0[0], pLow0[1], pLow0[2], lx, yBot, lz, cShade, ys, 9999, treeBaseY, 0, 0, 0);
      // Mid equatorial leafy band
      col.pushQuadOutward(lx, ly, lz, pLow0, pLow1, pHigh1, pHigh0, cMid, ys, 9999, treeBaseY, 0, 0, 0);
      // Sunlit upper crown dome
      col.pushTriOutward(lx, ly, lz, pHigh0[0], pHigh0[1], pHigh0[2], pHigh1[0], pHigh1[1], pHigh1[2], lx, yTop, lz, cCrown, ys, 9999, treeBaseY, 0, 0, 0);
    }
  }

  function appendTreeGeometry(col, t) {
    const cx = t.east, cz = -t.north, base = t.baseY, s = t.scale, ys = t.yearBuilt;
    const seed = Math.abs(Math.sin(t.east * 17.31 + t.north * 31.77));
    const rot = seed * Math.PI * 2.0;

    // Tapered 6-sided furrowed bark trunk
    const TR_SEG = 6;
    const rBot = (t.kind === 'conifer' ? 0.044 : 0.052) * s;
    const rTop = rBot * 0.62;
    const th = (t.kind === 'conifer' ? 0.17 : 0.21) * s;
    const trunkCol = t.kind === 'cottonwood' ? [0.43, 0.36, 0.28] : [0.38, 0.27, 0.19];

    for (let i = 0; i < TR_SEG; i++) {
      const a0 = (i / TR_SEG) * Math.PI * 2.0;
      const a1 = ((i + 1) / TR_SEG) * Math.PI * 2.0;
      const b0 = [cx + Math.cos(a0) * rBot, base - 0.04, cz + Math.sin(a0) * rBot];
      const b1 = [cx + Math.cos(a1) * rBot, base - 0.04, cz + Math.sin(a1) * rBot];
      const t0 = [cx + Math.cos(a0) * rTop, base + th,   cz + Math.sin(a0) * rTop];
      const t1 = [cx + Math.cos(a1) * rTop, base + th,   cz + Math.sin(a1) * rTop];
      col.pushQuadOutward(cx, base + th * 0.5, cz, b0, b1, t1, t0, trunkCol, ys, 9999, base, 0, 0, 0);
    }

    const hueShift = (seed - 0.5) * 0.05;
    if (t.kind === 'conifer') {
      // 4-Tiered Alpine Spruce / Pine Bough Skirts
      const pineBase = [0.16 + hueShift * 0.4, 0.35 + hueShift, 0.21 + hueShift * 0.4];
      const tiers = 4;
      for (let tier = 0; tier < tiers; tier++) {
        const tf = tier / (tiers - 1);
        const rad = (0.22 - tf * 0.125) * s;
        const y0 = base + (0.12 + tier * 0.125) * s;
        const yPeak = y0 + (0.23 - tf * 0.035) * s;
        const ySkirt = y0 - 0.025 * s;
        const shade = 0.84 + tf * 0.26;
        const tierCol = [pineBase[0] * shade, pineBase[1] * shade, pineBase[2] * shade];
        const SEG = 8;
        for (let i = 0; i < SEG; i++) {
          const a0 = rot + tier * 0.38 + (i / SEG) * Math.PI * 2.0;
          const a1 = rot + tier * 0.38 + ((i + 1) / SEG) * Math.PI * 2.0;
          const x0 = cx + Math.cos(a0) * rad, z0 = cz + Math.sin(a0) * rad;
          const x1 = cx + Math.cos(a1) * rad, z1 = cz + Math.sin(a1) * rad;
          col.pushTriOutward(cx, y0 + 0.05 * s, cz, x0, y0, z0, x1, y0, z1, cx, yPeak, cz, tierCol, ys, 9999, base, 0, 0, 0);
          col.pushTriOutward(cx, y0 + 0.02 * s, cz, x1, y0, z1, x0, y0, z0, cx, ySkirt, cz, [tierCol[0] * 0.72, tierCol[1] * 0.72, tierCol[2] * 0.75], ys, 9999, base, 0, 0, 0);
        }
      }
      return;
    }

    // Lush Multi-Lobe Deciduous Boulevard Elms, Maples & Canyon Cottonwoods!
    const leafBase = t.kind === 'cottonwood'
      ? [0.30 + hueShift, 0.51 + hueShift * 0.9, 0.24 + hueShift * 0.4]
      : [0.24 + hueShift, 0.47 + hueShift * 0.9, 0.25 + hueShift * 0.4];

    // Two angled primary fork limbs reaching into the canopy
    for (let b = 0; b < 2; b++) {
      const ba = rot + b * Math.PI + 0.35;
      const bx = cx + Math.cos(ba) * 0.095 * s;
      const bz = cz + Math.sin(ba) * 0.095 * s;
      const bw = 0.022 * s;
      col.pushQuadOutward(cx, base + th, cz,
        [cx - bw, base + th * 0.82, cz - bw], [cx + bw, base + th * 0.82, cz + bw],
        [bx + bw, base + th * 1.48, bz + bw], [bx - bw, base + th * 1.48, bz - bw],
        trunkCol, ys, 9999, base, 0, 0, 0);
    }

    // Core central canopy + 2 asymmetrical lateral bough lobes + sunlit upper crown lobe
    appendFoliageEllipsoid(col, cx, base + 0.36 * s, cz, 0.24 * s, 0.18 * s, 0.23 * s, leafBase, ys, base);
    const l1x = cx + Math.cos(rot) * 0.115 * s, l1z = cz + Math.sin(rot) * 0.115 * s;
    const l2x = cx + Math.cos(rot + 2.25) * 0.11 * s, l2z = cz + Math.sin(rot + 2.25) * 0.11 * s;
    const l3x = cx + Math.cos(rot + 4.35) * 0.09 * s, l3z = cz + Math.sin(rot + 4.35) * 0.09 * s;
    appendFoliageEllipsoid(col, l1x, base + 0.33 * s, l1z, 0.165 * s, 0.145 * s, 0.165 * s, [leafBase[0] * 0.94, leafBase[1] * 0.96, leafBase[2] * 0.95], ys, base);
    appendFoliageEllipsoid(col, l2x, base + 0.35 * s, l2z, 0.160 * s, 0.140 * s, 0.155 * s, [leafBase[0] * 1.03, leafBase[1] * 1.02, leafBase[2] * 0.98], ys, base);
    appendFoliageEllipsoid(col, l3x * 0.4 + cx * 0.6, base + 0.47 * s, l3z * 0.4 + cz * 0.6, 0.175 * s, 0.145 * s, 0.170 * s, [leafBase[0] * 1.08, leafBase[1] * 1.07, leafBase[2] * 1.02], ys, base);
  }

  // --------------------------------------------------------------------------
  // Blender 5.3 Cycles Alpha-Cutout Botanical Tree Shader (Foliage Boughs & Furrowed Bark)
  // --------------------------------------------------------------------------
  const TREE_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec2 aUV;
    attribute vec4 aTreeMeta; // x = yearBuilt, y = baseY, z = hueVar, w = swayWeight (0 = bark, >0 = foliage)

    uniform mat4 uViewProj;
    uniform float uCurrentYear;
    uniform float uTime;

    varying vec3 vNormal;
    varying vec2 vUV;
    varying vec3 vWorldPos;
    varying float vHueVar;
    varying float vIsBark;
    varying float vHeightRel;

    void main() {
      float yrBuilt = aTreeMeta.x;
      if (uCurrentYear < yrBuilt) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float grow = clamp((uCurrentYear - yrBuilt) / 3.2, 0.25, 1.0);
      grow = 1.0 - pow(1.0 - grow, 2.5);

      vec3 pos = aPos;
      float baseY = aTreeMeta.y;
      pos.y = baseY + (aPos.y - baseY) * grow;

      float swayW = aTreeMeta.w;
      if (swayW > 0.01) {
        float breeze = sin(uTime * 1.45 + pos.x * 1.9 + pos.z * 1.7) * 0.013
                     + cos(uTime * 2.35 - pos.z * 2.6) * 0.006;
        pos.x += breeze * swayW * grow;
        pos.z += breeze * 0.65 * swayW * grow;
      }

      vNormal = aNormal;
      vUV = aUV;
      vWorldPos = pos;
      vHueVar = aTreeMeta.z;
      vIsBark = swayW < 0.005 ? 1.0 : 0.0;
      vHeightRel = max(0.0, pos.y - baseY);
      gl_Position = uViewProj * vec4(pos, 1.0);
    }
  `;

  const TREE_FS = `
    precision highp float;

    varying vec3 vNormal;
    varying vec2 vUV;
    varying vec3 vWorldPos;
    varying float vHueVar;
    varying float vIsBark;
    varying float vHeightRel;

    uniform sampler2D uFoliageTex;
    uniform int uAtmosphere;
    uniform int uShadingMode;
    uniform vec3 uSunDir;
    uniform vec3 uSkyColor;
    uniform vec3 uFogColor;
    uniform vec3 uEyePos;

    vec3 acesTree(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec4 tex = texture2D(uFoliageTex, vUV);
      if (vIsBark < 0.5 && tex.a < 0.36) discard;

      vec3 viewVec = uEyePos - vWorldPos;
      float dist = length(viewVec);
      vec3 viewDir = viewVec / max(0.0001, dist);
      vec3 N = normalize(vNormal);
      // Flip two-sided foliage card normal gently toward viewer while preserving spherical crown shading
      if (vIsBark < 0.5 && dot(N, viewDir) < -0.25) {
        N = normalize(mix(N, -N, 0.45));
      }
      vec3 sunN = normalize(uSunDir);

      // Mode 2: Blender Workbench Clay
      if (uShadingMode == 2) {
        vec3 clayBase = vIsBark > 0.5 ? vec3(0.58, 0.50, 0.43) : vec3(0.68, 0.69, 0.58);
        float ndlC = 0.42 + 0.58 * max(dot(N, normalize(vec3(-0.45, 0.72, 0.52))), 0.0);
        float aoC = mix(0.68, 1.04, smoothstep(0.05, 0.42, vHeightRel));
        vec3 clayOut = clayBase * (0.78 + 0.36 * tex.g) * ndlC * aoC;
        float fogC = smoothstep(140.0, 320.0, dist);
        gl_FragColor = vec4(acesTree(mix(clayOut, vec3(0.22, 0.21, 0.20), fogC * 0.55)), 1.0);
        return;
      }

      // Mode 3: Architectural Blueprint
      if (uShadingMode == 3) {
        float lumB = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
        vec3 bpCol = mix(vec3(0.045, 0.145, 0.255), vec3(0.38, 0.80, 0.96), clamp(lumB * 1.15, 0.0, 1.0));
        float fogB = smoothstep(130.0, 320.0, dist);
        gl_FragColor = vec4(clamp(mix(bpCol, vec3(0.04, 0.10, 0.19), fogB * 0.65), 0.0, 1.0), 1.0);
        return;
      }

      // Natural botanical chlorophyll / autumn / species hue modulation on foliage
      vec3 albedo = tex.rgb;
      if (vIsBark < 0.5) {
        albedo.r = clamp(albedo.r * (1.0 + vHueVar * 1.5), 0.02, 1.0);
        albedo.g = clamp(albedo.g * (1.0 + vHueVar * 0.55), 0.04, 1.0);
        albedo.b = clamp(albedo.b * (1.0 - vHueVar * 0.45), 0.02, 1.0);
      }

      float canopyAO = mix(0.64, 1.06, smoothstep(0.04, 0.46, vHeightRel));

      // Mode 1: Studio HDRI Material Preview
      if (uShadingMode == 1) {
        float k1 = max(dot(N, normalize(vec3(-0.52, 0.76, 0.39))), 0.0);
        float k2 = max(dot(N, normalize(vec3(0.68, 0.44, -0.58))), 0.0);
        vec3 stLit = albedo * canopyAO * (0.58 + 0.64 * k1 + 0.24 * k2);
        gl_FragColor = vec4(acesTree(stLit), 1.0);
        return;
      }

      // Mode 0: EEVEE Rendered PBR + Botanical Subsurface Sun Translucency
      float ndl = max(dot(N, sunN), 0.0);
      float wrapNdl = clamp((dot(N, sunN) + 0.38) / 1.38, 0.0, 1.0);
      vec3 sunCol = uAtmosphere == 0 ? vec3(1.42, 1.35, 1.22) :
                    uAtmosphere == 1 ? vec3(1.62, 0.96, 0.58) :
                                       vec3(0.24, 0.32, 0.54);
      float skyHemi = 0.46 + 0.54 * clamp(N.y, 0.0, 1.0);
      float ambMul = uAtmosphere == 2 ? 0.28 : 0.56;

      vec3 diffLight = uSkyColor * (ambMul * skyHemi) + sunCol * (vIsBark > 0.5 ? ndl : wrapNdl * 0.86);
      vec3 lit = albedo * diffLight * canopyAO;

      // Golden-green leaf subsurface backlighting when looking toward the Wasatch sun
      if (vIsBark < 0.5 && uAtmosphere != 2) {
        float backSun = pow(max(dot(viewDir, -sunN), 0.0), 2.8);
        float rimUp = smoothstep(0.10, 0.48, vHeightRel);
        vec3 sssTint = uAtmosphere == 1 ? vec3(0.62, 0.48, 0.14) : vec3(0.38, 0.56, 0.13);
        lit += albedo * sssTint * backSun * rimUp * 0.85;
      }

      if (uAtmosphere == 2) lit *= 0.76;

      float fog = smoothstep(48.0, 238.0, dist);
      lit = mix(lit, uFogColor, fog * 0.74);
      gl_FragColor = vec4(acesTree(lit), 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // Flush 3D Architectural House Facade Photograph Shader (All 720 LeSieur Book Photos)
  // Mounted directly on each 3D house's front wall behind open 3D porch columns & under 3D eaves!
  // --------------------------------------------------------------------------
  const PHOTO_VS = `
    attribute vec3 aPos;
    attribute vec2 aAtlasUV;
    attribute vec2 aLocalUV;
    attribute vec3 aPhotoMeta; // x = yearBuilt, y = baseY, z = houseId
    attribute vec2 aNormalXZ;  // outward street-facing normal (nx, nz)
    attribute vec3 aWallCol;   // photo-sampled [wallR, wallG, wallB] of this exact house

    uniform mat4 uViewProj;
    uniform float uCurrentYear;
    uniform vec3 uEyePos;
    uniform float uMaxDist;

    varying vec2 vAtlasUV;
    varying vec2 vLocalUV;
    varying float vHouseId;
    varying float vDist;
    varying vec2 vNormalXZ;
    varying vec3 vWorldPos;
    varying vec3 vWallCol;

    void main() {
      float yrBuilt = aPhotoMeta.x;
      if (uCurrentYear < yrBuilt) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float grow = clamp((uCurrentYear - yrBuilt) / 2.4, 0.0, 1.0);
      grow = 1.0 - pow(1.0 - grow, 3.0);

      vec3 pos = aPos;
      pos.y = aPhotoMeta.y + (aPos.y - aPhotoMeta.y) * grow;

      float dist = distance(pos, uEyePos);
      if (dist > uMaxDist + 4.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }

      vAtlasUV = aAtlasUV;
      vLocalUV = aLocalUV;
      vHouseId = aPhotoMeta.z;
      vDist = dist;
      vNormalXZ = aNormalXZ;
      vWorldPos = pos;
      vWallCol = aWallCol;
      gl_Position = uViewProj * vec4(pos, 1.0);
    }
  `;

  const PHOTO_FS = `
    precision highp float;

    varying vec2 vAtlasUV;
    varying vec2 vLocalUV;
    varying float vHouseId;
    varying float vDist;
    varying vec2 vNormalXZ;
    varying vec3 vWorldPos;
    varying vec3 vWallCol;

    uniform sampler2D uPhotoTex;
    uniform vec2 uAtlasTexel;
    uniform float uCurrentYear;
    uniform float uMaxDist;
    uniform float uSelectedHouseId;
    uniform int uAtmosphere;
    uniform int uShadingMode;
    uniform vec3 uSunDir;
    uniform vec3 uSkyColor;
    uniform vec3 uEyePos;
    uniform vec3 uFogColor;

    // 5-Tap GPU Contrast-Adaptive Sharpening (CAS) on the 8192x4096 Anisotropic Photo Atlas
    vec3 samplePhotoCAS(vec2 uv, float sharpAmt) {
      vec3 c = texture2D(uPhotoTex, uv).rgb;
      if (sharpAmt <= 0.01) return c;
      vec3 n = texture2D(uPhotoTex, uv + vec2(0.0, -uAtlasTexel.y)).rgb;
      vec3 s = texture2D(uPhotoTex, uv + vec2(0.0,  uAtlasTexel.y)).rgb;
      vec3 w = texture2D(uPhotoTex, uv + vec2(-uAtlasTexel.x, 0.0)).rgb;
      vec3 e = texture2D(uPhotoTex, uv + vec2( uAtlasTexel.x, 0.0)).rgb;
      vec3 mn = min(c, min(min(n, s), min(w, e)));
      vec3 mx = max(c, max(max(n, s), max(w, e)));
      vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0));
      vec3 weight = -amp / mix(vec3(8.0), vec3(5.0), sharpAmt);
      vec3 outCol = (c + (n + s + w + e) * weight) / (1.0 + 4.0 * weight);
      return clamp(outCol, mn, mx);
    }

    void main() {
      if (vDist > uMaxDist) discard;

      float casFade = 1.0 - smoothstep(8.0, 34.0, vDist);
      vec3 texCol = samplePhotoCAS(vAtlasUV, 0.70 * casFade);

      // Key out residual upper-corner blue or overcast sky pixels in the book snapshot
      // so the 3D house's real pitched roof, eaves, dormers & turrets frame the roofline seamlessly!
      if (vLocalUV.y > 0.52) {
        bool isBlueSky = (texCol.b > texCol.r * 1.15) && (texCol.b > texCol.g * 1.04) && (texCol.b > 0.36);
        float maxC = max(texCol.r, max(texCol.g, texCol.b));
        float minC = min(texCol.r, min(texCol.g, texCol.b));
        bool isBrightSky = (vLocalUV.y > 0.72) && (minC > 0.74) && ((maxC - minC) < 0.09) && (texCol.b >= texCol.r);
        if (isBlueSky || isBrightSky) discard;
      }

      // Softly blend outer 4.5% left/right & top 4% facade margins into the house's photo-sampled 3D wall color
      // so there is zero hard sticker edge where the front elevation meets the 3D side brick/clapboard walls!
      float edgeX = min(smoothstep(0.0, 0.045, vLocalUV.x), smoothstep(0.0, 0.045, 1.0 - vLocalUV.x));
      float edgeY = smoothstep(0.0, 0.04, 1.0 - vLocalUV.y);
      float photoMask = edgeX * edgeY;
      // Smoothly fade far-distance facades into the matching 3D wall color near uMaxDist
      float distBlend = 1.0 - smoothstep(uMaxDist * 0.78, uMaxDist, vDist);
      texCol = mix(vWallCol, texCol, photoMask * distBlend);

      bool isSel = abs(vHouseId - uSelectedHouseId) < 0.25;
      vec3 col;

      if (uShadingMode == 3) {
        float luma = dot(texCol, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(0.04, 0.15, 0.30), vec3(0.80, 0.95, 1.00), clamp(luma * 1.12, 0.0, 1.0));
        if (isSel) col += vec3(0.14, 0.24, 0.30);
      } else if (uShadingMode == 2) {
        float luma = dot(texCol, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(0.42, 0.29, 0.22), vec3(0.94, 0.80, 0.68), clamp(luma * 1.06, 0.0, 1.0));
        if (isSel) col += vec3(0.12, 0.08, 0.04);
      } else {
        float sepiaMix = clamp((1935.0 - uCurrentYear) / 68.0, 0.0, 0.24);
        vec3 sepiaCol = vec3(
          dot(texCol, vec3(0.393, 0.769, 0.189)),
          dot(texCol, vec3(0.349, 0.686, 0.168)),
          dot(texCol, vec3(0.272, 0.534, 0.131))
        );
        col = mix(texCol, sepiaCol, sepiaMix);

        // Directional 3D street-face sun & Wasatch sky hemisphere lighting + subtle window glass glint
        vec3 pNorm = normalize(vec3(vNormalXZ.x, 0.16, vNormalXZ.y));
        vec3 sunN = normalize(uSunDir);
        vec3 viewDir = normalize(uEyePos - vWorldPos);
        float ndl = max(dot(pNorm, sunN), 0.0);
        vec3 envLight = uShadingMode == 1
          ? vec3(1.03)
          : (uAtmosphere == 0 ? mix(vec3(0.84, 0.88, 0.95), vec3(1.10, 1.06, 1.01), ndl) :
             uAtmosphere == 1 ? mix(vec3(0.74, 0.66, 0.72), vec3(1.18, 0.95, 0.78), ndl) :
                                mix(vec3(0.46, 0.52, 0.68), vec3(0.68, 0.74, 0.88), ndl));
        vec3 halfV = normalize(viewDir + sunN);
        float specGlint = pow(max(dot(pNorm, halfV), 0.0), 30.0) * (uAtmosphere == 2 ? 0.02 : 0.08);
        float groundShade = mix(0.86, 1.0, smoothstep(0.0, 0.16, vLocalUV.y));
        col = col * envLight * groundShade + vec3(1.0, 0.97, 0.90) * specGlint;

        if (isSel) {
          col = col * 1.09 + vec3(0.07, 0.05, 0.015);
        }
      }

      if (uShadingMode == 0) {
        float fog = smoothstep(95.0, 275.0, vDist);
        col = mix(col, uFogColor, fog * 0.74);
      } else if (uShadingMode == 2) {
        float fog2 = smoothstep(140.0, 320.0, vDist);
        col = mix(col, vec3(0.22, 0.21, 0.20), fog2 * 0.55);
      } else if (uShadingMode == 3) {
        float fog3 = smoothstep(130.0, 320.0, vDist);
        col = mix(col, vec3(0.04, 0.10, 0.19), fog3 * 0.65);
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  // --------------------------------------------------------------------------
  // Supersampled Offscreen Post-Processing Shader (CAS Sharpening + Optical Bloom + DSLR Grade)
  // --------------------------------------------------------------------------
  const POST_VS = `
    attribute vec2 aQuad;
    varying vec2 vUV;
    void main() {
      vUV = aQuad * 0.5 + 0.5;
      gl_Position = vec4(aQuad, 0.0, 1.0);
    }
  `;

  const POST_FS = `
    precision highp float;
    varying vec2 vUV;

    uniform sampler2D uSceneTex;
    uniform vec2 uTexelSize;
    uniform float uSharpness;
    uniform float uBloomStrength;
    uniform int uShadingMode;

    vec3 extractBright(vec3 c) {
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float knee = smoothstep(0.70, 0.98, lum);
      return c * knee;
    }

    void main() {
      // 1. 5-Tap AMD FidelityFX-style Contrast-Adaptive Sharpening (CAS)
      vec3 c = texture2D(uSceneTex, vUV).rgb;
      vec3 n = texture2D(uSceneTex, vUV + vec2(0.0, -uTexelSize.y)).rgb;
      vec3 s = texture2D(uSceneTex, vUV + vec2(0.0,  uTexelSize.y)).rgb;
      vec3 w = texture2D(uSceneTex, vUV + vec2(-uTexelSize.x, 0.0)).rgb;
      vec3 e = texture2D(uSceneTex, vUV + vec2( uTexelSize.x, 0.0)).rgb;

      vec3 mn = min(c, min(min(n, s), min(w, e)));
      vec3 mx = max(c, max(max(n, s), max(w, e)));
      vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0));
      vec3 weight = -amp / mix(vec3(8.0), vec3(5.0), uSharpness);
      vec3 sharpCol = clamp((c + (n + s + w + e) * weight) / (1.0 + 4.0 * weight), 0.0, 1.0);

      // 2. Dual-Ring Soft Optical Sun, Window-Glint & Streetlamp Bloom
      if (uBloomStrength > 0.005) {
        vec2 r1 = uTexelSize * 2.5;
        vec2 r2 = uTexelSize * 6.0;
        vec3 bloom = vec3(0.0);
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2( r1.x,  r1.y)).rgb);
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2(-r1.x,  r1.y)).rgb);
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2( r1.x, -r1.y)).rgb);
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2(-r1.x, -r1.y)).rgb);
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2( r2.x,  0.0)).rgb) * 0.75;
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2(-r2.x,  0.0)).rgb) * 0.75;
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2( 0.0,  r2.y)).rgb) * 0.75;
        bloom += extractBright(texture2D(uSceneTex, vUV + vec2( 0.0, -r2.y)).rgb) * 0.75;
        sharpCol += (bloom / 7.0) * uBloomStrength;
      }

      // 3. Subtle DSLR Architectural Micro-Contrast, Vibrance & Natural Optical Lens Vignette
      if (uShadingMode <= 1) {
        vec3 sCurve = sharpCol * sharpCol * (3.0 - 2.0 * sharpCol);
        sharpCol = mix(sharpCol, sCurve, 0.11);
        float lum = dot(sharpCol, vec3(0.2126, 0.7152, 0.0722));
        float sat = max(sharpCol.r, max(sharpCol.g, sharpCol.b)) - min(sharpCol.r, min(sharpCol.g, sharpCol.b));
        sharpCol = lum + (sharpCol - lum) * (0.97 - 0.12 * sat);
      }

      vec2 vigUV = vUV - 0.5;
      float vig = 1.0 - dot(vigUV, vigUV) * 0.13;
      sharpCol *= vig;

      // Sub-LSB dither to eliminate 8-bit sky gradient banding
      float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      sharpCol += dither / 255.0;

      gl_FragColor = vec4(clamp(sharpCol, 0.0, 1.0), 1.0);
    }
  `;

  function compileProgram(gl, vsSrc, fsSrc) {
    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error('GLSL Error: ' + gl.getShaderInfoLog(s));
      }
      return s;
    }
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program Link Error: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  // --------------------------------------------------------------------------
  // SLCRenderer Class
  // --------------------------------------------------------------------------
  function SLCRenderer(glCanvas, labelCanvas, worldData) {
    this.glCanvas = glCanvas;
    this.labelCanvas = labelCanvas;
    this.ctx2d = labelCanvas.getContext('2d');
    this.worldData = worldData;

    const gl = glCanvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    if (!gl) throw new Error('WebGL is not supported in this browser environment.');
    this.gl = gl;
    this.anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      null;
    this.maxAniso = this.anisoExt ? Math.min(16, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;
    this.maxRbSize = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096);

    this.state = {
      currentYear: 2026,
      colorMode: 0,
      atmosphere: 0,
      shadingMode: 0,
      renderQuality: window.innerWidth < 760 ? 0 : 1, // 2 = Ultra Photoreal (Supersampled SSAA + CAS + Bloom), 1 = High HD, 0 = Standard Fast
      hideProceduralForGlb: false,
      showBuildings: true,
      showTrees: true,
      showWaterTransit: true,
      showContours: false,
      showPlatOverlay: false,
      showLabels: true,
      showHousePins: false,
      selectedLandmarkId: 'cathedral-madeleine',
      hoveredLandmarkId: null,
      selectedHouseId: null,
      hoveredHouseId: null,
      selectedLot: null,
      hoveredLot: null,
      activeTourId: null,
      activeTourStopIdx: 0,
      hoveredTourStopIdx: -1,
      showTourRoute: true,
      showStreetPhotos: false,
      followTrolley: false,
      walkMode: false,
      beacon: null
    };

    this.camera = {
      targetEast: 40.0,
      targetNorth: 18.0,
      yaw: -0.44,
      pitch: 0.50,
      distance: 92.0,
      goalEast: 40.0,
      goalNorth: 18.0,
      goalYaw: -0.44,
      goalPitch: 0.50,
      goalDistance: 92.0
    };

    // First-Person Street-Walk state (yaw: 0=North, PI/2=East, PI=South, -PI/2=West)
    this.walker = {
      east: 34.5,
      north: 12.375,
      goalEast: 34.5,
      goalNorth: 12.375,
      yaw: 0.0,
      pitch: 0.06,
      goalYaw: 0.0,
      goalPitch: 0.06,
      eyeHeight: 0.145,
      moveInput: { fwd: 0, turn: 0, strafe: 0 }
    };

    this.screenPins = [];
    this.screenHousePins = [];
    this.screenTourPins = [];
    this._lastRayFrame = null;
    this._hoverCursor = null;
    this._prevFrameMs = performance.now();
    this.keysDown = {};
    this.startTime = performance.now();
    this._photoImageCache = {};
    this.photoAtlasReady = false;
    this.photoPanels = [];
    this.customGlbBatch = null;
    this._blenderAugment = null;
    this.lampPoolVbo = null;
    this.lampPoolVertexCount = 0;
    this.postFbo = null;
    this.postColorTex = null;
    this.postDepthRb = null;
    this.postFboW = 0;
    this.postFboH = 0;
    this.postFboReady = false;
    this.atlasWidth = 8192;
    this.atlasHeight = 4096;
    this.foliageAtlasTex = null;
    this.foliageAtlasReady = false;
    this.materialsAtlasTex = null;
    this.materialsAtlasReady = false;
    this.botanicalTreesBatch = null;

    this._initShaders();
    this._initBlenderBakedTextures();
    this._buildTerrainBuffer();
    this._buildWorldBuffers();
    this._buildPhotoBatch();
    // The optional facade texture is allocated on first use.
    this._bindInteractions();
    this.resize();
  }

  SLCRenderer.prototype._initShaders = function () {
    const gl = this.gl;
    this.terrainProg = compileProgram(gl, TERRAIN_VS, TERRAIN_FS);
    this.objectProg = compileProgram(gl, OBJECT_VS, OBJECT_FS);
    this.treeProg = compileProgram(gl, TREE_VS, TREE_FS);
    this.photoProg = compileProgram(gl, PHOTO_VS, PHOTO_FS);
    this.skyProg = compileProgram(gl, SKY_VS, SKY_FS);
    this.shadowProg = compileProgram(gl, SHADOW_VS, SHADOW_FS);
    this.postProg = compileProgram(gl, POST_VS, POST_FS);

    this.treeLocs = {
      aPos: gl.getAttribLocation(this.treeProg, 'aPos'),
      aNormal: gl.getAttribLocation(this.treeProg, 'aNormal'),
      aUV: gl.getAttribLocation(this.treeProg, 'aUV'),
      aTreeMeta: gl.getAttribLocation(this.treeProg, 'aTreeMeta'),
      uViewProj: gl.getUniformLocation(this.treeProg, 'uViewProj'),
      uCurrentYear: gl.getUniformLocation(this.treeProg, 'uCurrentYear'),
      uTime: gl.getUniformLocation(this.treeProg, 'uTime'),
      uFoliageTex: gl.getUniformLocation(this.treeProg, 'uFoliageTex'),
      uAtmosphere: gl.getUniformLocation(this.treeProg, 'uAtmosphere'),
      uShadingMode: gl.getUniformLocation(this.treeProg, 'uShadingMode'),
      uSunDir: gl.getUniformLocation(this.treeProg, 'uSunDir'),
      uSkyColor: gl.getUniformLocation(this.treeProg, 'uSkyColor'),
      uFogColor: gl.getUniformLocation(this.treeProg, 'uFogColor'),
      uEyePos: gl.getUniformLocation(this.treeProg, 'uEyePos')
    };

    this.postLocs = {
      aQuad: gl.getAttribLocation(this.postProg, 'aQuad'),
      uSceneTex: gl.getUniformLocation(this.postProg, 'uSceneTex'),
      uTexelSize: gl.getUniformLocation(this.postProg, 'uTexelSize'),
      uSharpness: gl.getUniformLocation(this.postProg, 'uSharpness'),
      uBloomStrength: gl.getUniformLocation(this.postProg, 'uBloomStrength'),
      uShadingMode: gl.getUniformLocation(this.postProg, 'uShadingMode')
    };

    this.skyLocs = {
      aQuad: gl.getAttribLocation(this.skyProg, 'aQuad'),
      uCamFwd: gl.getUniformLocation(this.skyProg, 'uCamFwd'),
      uCamRight: gl.getUniformLocation(this.skyProg, 'uCamRight'),
      uCamUp: gl.getUniformLocation(this.skyProg, 'uCamUp'),
      uTanHalfFov: gl.getUniformLocation(this.skyProg, 'uTanHalfFov'),
      uAspect: gl.getUniformLocation(this.skyProg, 'uAspect'),
      uSunDir: gl.getUniformLocation(this.skyProg, 'uSunDir'),
      uAtmosphere: gl.getUniformLocation(this.skyProg, 'uAtmosphere'),
      uShadingMode: gl.getUniformLocation(this.skyProg, 'uShadingMode'),
      uTime: gl.getUniformLocation(this.skyProg, 'uTime')
    };

    this.shadowLocs = {
      aAnchor: gl.getAttribLocation(this.shadowProg, 'aAnchor'),
      aCorner: gl.getAttribLocation(this.shadowProg, 'aCorner'),
      aShadowMeta: gl.getAttribLocation(this.shadowProg, 'aShadowMeta'),
      aSlope: gl.getAttribLocation(this.shadowProg, 'aSlope'),
      uViewProj: gl.getUniformLocation(this.shadowProg, 'uViewProj'),
      uCurrentYear: gl.getUniformLocation(this.shadowProg, 'uCurrentYear'),
      uSunDir: gl.getUniformLocation(this.shadowProg, 'uSunDir'),
      uEyePos: gl.getUniformLocation(this.shadowProg, 'uEyePos'),
      uShadowStrength: gl.getUniformLocation(this.shadowProg, 'uShadowStrength')
    };

    this.skyQuadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

    this.terrainLocs = {
      aPos: gl.getAttribLocation(this.terrainProg, 'aPos'),
      aNormal: gl.getAttribLocation(this.terrainProg, 'aNormal'),
      aMeta: gl.getAttribLocation(this.terrainProg, 'aMeta'),
      uViewProj: gl.getUniformLocation(this.terrainProg, 'uViewProj'),
      uCurrentYear: gl.getUniformLocation(this.terrainProg, 'uCurrentYear'),
      uShowContours: gl.getUniformLocation(this.terrainProg, 'uShowContours'),
      uShowPlatOverlay: gl.getUniformLocation(this.terrainProg, 'uShowPlatOverlay'),
      uAtmosphere: gl.getUniformLocation(this.terrainProg, 'uAtmosphere'),
      uShadingMode: gl.getUniformLocation(this.terrainProg, 'uShadingMode'),
      uSunDir: gl.getUniformLocation(this.terrainProg, 'uSunDir'),
      uSkyColor: gl.getUniformLocation(this.terrainProg, 'uSkyColor'),
      uFogColor: gl.getUniformLocation(this.terrainProg, 'uFogColor'),
      uEyePos: gl.getUniformLocation(this.terrainProg, 'uEyePos')
    };

    this.objectLocs = {
      aPos: gl.getAttribLocation(this.objectProg, 'aPos'),
      aNormal: gl.getAttribLocation(this.objectProg, 'aNormal'),
      aColor: gl.getAttribLocation(this.objectProg, 'aColor'),
      aYearSpan: gl.getAttribLocation(this.objectProg, 'aYearSpan'),
      aBuildMeta: gl.getAttribLocation(this.objectProg, 'aBuildMeta'),
      uViewProj: gl.getUniformLocation(this.objectProg, 'uViewProj'),
      uCurrentYear: gl.getUniformLocation(this.objectProg, 'uCurrentYear'),
      uRiseDuration: gl.getUniformLocation(this.objectProg, 'uRiseDuration'),
      uColorMode: gl.getUniformLocation(this.objectProg, 'uColorMode'),
      uAtmosphere: gl.getUniformLocation(this.objectProg, 'uAtmosphere'),
      uShadingMode: gl.getUniformLocation(this.objectProg, 'uShadingMode'),
      uSunDir: gl.getUniformLocation(this.objectProg, 'uSunDir'),
      uSkyColor: gl.getUniformLocation(this.objectProg, 'uSkyColor'),
      uFogColor: gl.getUniformLocation(this.objectProg, 'uFogColor'),
      uEyePos: gl.getUniformLocation(this.objectProg, 'uEyePos'),
      uIsBuilding: gl.getUniformLocation(this.objectProg, 'uIsBuilding'),
      uBatchKind: gl.getUniformLocation(this.objectProg, 'uBatchKind'),
      uMaterialsTex: gl.getUniformLocation(this.objectProg, 'uMaterialsTex'),
      uMaterialsReady: gl.getUniformLocation(this.objectProg, 'uMaterialsReady')
    };

    this.photoLocs = {
      aPos: gl.getAttribLocation(this.photoProg, 'aPos'),
      aAtlasUV: gl.getAttribLocation(this.photoProg, 'aAtlasUV'),
      aLocalUV: gl.getAttribLocation(this.photoProg, 'aLocalUV'),
      aPhotoMeta: gl.getAttribLocation(this.photoProg, 'aPhotoMeta'),
      aNormalXZ: gl.getAttribLocation(this.photoProg, 'aNormalXZ'),
      aWallCol: gl.getAttribLocation(this.photoProg, 'aWallCol'),
      uViewProj: gl.getUniformLocation(this.photoProg, 'uViewProj'),
      uCurrentYear: gl.getUniformLocation(this.photoProg, 'uCurrentYear'),
      uEyePos: gl.getUniformLocation(this.photoProg, 'uEyePos'),
      uMaxDist: gl.getUniformLocation(this.photoProg, 'uMaxDist'),
      uSelectedHouseId: gl.getUniformLocation(this.photoProg, 'uSelectedHouseId'),
      uAtmosphere: gl.getUniformLocation(this.photoProg, 'uAtmosphere'),
      uShadingMode: gl.getUniformLocation(this.photoProg, 'uShadingMode'),
      uSunDir: gl.getUniformLocation(this.photoProg, 'uSunDir'),
      uSkyColor: gl.getUniformLocation(this.photoProg, 'uSkyColor'),
      uFogColor: gl.getUniformLocation(this.photoProg, 'uFogColor'),
      uPhotoTex: gl.getUniformLocation(this.photoProg, 'uPhotoTex'),
      uAtlasTexel: gl.getUniformLocation(this.photoProg, 'uAtlasTexel')
    };

    this.dynamicVbo = gl.createBuffer();
  };

  SLCRenderer.prototype._buildTerrainBuffer = function () {
    const gl = this.gl;
    // 264 x 244 = 64,416 vertices (2.2x higher-definition Wasatch & City Creek mesh within fast Uint16 indices!)
    const nx = 264, nz = 244;
    const B = Geo.WORLD_BOUNDS;
    const verts = new Float32Array(nx * nz * 9);
    let ptr = 0;

    for (let j = 0; j < nz; j++) {
      const north = B.northMin + (j / (nz - 1)) * (B.northMax - B.northMin);
      for (let i = 0; i < nx; i++) {
        const east = B.eastMin + (i / (nx - 1)) * (B.eastMax - B.eastMin);
        const elevFt = Geo.getElevationFeet(east, north);
        const y = (elevFt - Geo.BASE_ELEV_FT) * Geo.VERT_SCALE;

        const eps = 0.38;
        const dx = (Geo.getTerrainY(east + eps, north) - Geo.getTerrainY(east - eps, north)) / (2 * eps);
        const dz = (Geo.getTerrainY(east, north - eps) - Geo.getTerrainY(east, north + eps)) / (2 * eps);
        let normX = -dx, normY = 1.0, normZ = -dz;
        const nLen = Math.hypot(normX, normY, normZ) || 1;
        normX /= nLen; normY /= nLen; normZ /= nLen;

        let zone = 0.0;
        if (Geo.isInsideCanyon(east, north)) zone = 1.0;
        else if (Geo.isInsideCemetery(east, north)) zone = 2.0;
        else if (Geo.isInsidePark(east, north)) zone = 3.0;
        // Unzoned slopes use the base terrain, avoiding false park bands.

        let platMask = 0.0;
        if (north >= 0.0 && north <= 75.5 && Geo.isBuildableAvenuesPoint(east, north, Math.max(1, Math.round(north / 4.125)))) {
          platMask = 1.0;
        } else if (north <= 0.0 && east >= -16.5 && east <= 112.0) {
          platMask = -1.0;
        } else if (north > 0.0 && north <= 14.5 && east >= -16.0 && east <= 10.5) {
          platMask = -1.0;
        }

        verts[ptr++] = east;
        verts[ptr++] = y;
        verts[ptr++] = -north;
        verts[ptr++] = normX;
        verts[ptr++] = normY;
        verts[ptr++] = normZ;
        verts[ptr++] = elevFt;
        verts[ptr++] = zone;
        verts[ptr++] = platMask;
      }
    }

    const indices = new Uint16Array((nx - 1) * (nz - 1) * 6);
    let ip = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        indices[ip++] = a; indices[ip++] = b; indices[ip++] = d;
        indices[ip++] = a; indices[ip++] = d; indices[ip++] = c;
      }
    }

    this.terrainVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

    this.terrainIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    this.terrainIndexCount = indices.length;
  };

  SLCRenderer.prototype._uploadStaticBatch = function (collector) {
    const gl = this.gl;
    const res = collector.finish();
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, res.array, gl.STATIC_DRAW);
    return { vbo: vbo, count: res.vertexCount };
  };

  SLCRenderer.prototype._buildWorldBuffers = function () {
    const wd = this.worldData;

    if (global.SLCBlenderMeshes && typeof global.SLCBlenderMeshes.augmentWorldWithBlenderDetails === 'function') {
      if (!wd._blenderAugmented) {
        wd._blenderAugmented = true;
        this._blenderAugment = global.SLCBlenderMeshes.augmentWorldWithBlenderDetails(wd, Geo);
      }
    }

    const roadCol = createVertexCollector(131072);
    wd.roads.forEach(function (r) {
      let col = [0.40, 0.39, 0.38], lift = 0.045, roadKind = 1, widthMul = 1.48;
      if (r.type === 'southTemple') { col = [0.34, 0.34, 0.37]; lift = 0.055; roadKind = 2; widthMul = 1.38; }
      else if (r.type === 'platA') { col = [0.38, 0.38, 0.40]; lift = 0.05; roadKind = 2; widthMul = 1.40; }
      else if (r.type === 'avenueBlvd') { col = [0.36, 0.36, 0.39]; lift = 0.052; roadKind = 2; widthMul = 1.44; }
      else if (r.type === 'cemeteryLane') { col = [0.54, 0.52, 0.47]; lift = 0.042; roadKind = 0; widthMul = 1.0; }
      else if (r.type === 'trail') { col = [0.76, 0.63, 0.44]; lift = 0.055; roadKind = 0; widthMul = 1.0; }
      appendTerrainRibbon(roadCol, r.path, r.width * widthMul, lift, col, r.yearBuilt, 9999, 0.95, roadKind);
    });
    this.roadsBatch = this._uploadStaticBatch(roadCol);

    const infraCol = createVertexCollector(65536);
    wd.waterLines.forEach(function (w) {
      const col = w.type === 'canal' ? [0.16, 0.62, 0.88] : w.type === 'ditch' ? [0.24, 0.58, 0.80] : [0.18, 0.52, 0.78];
      appendTerrainRibbon(infraCol, w.path, w.width, 0.068, col, w.yearBuilt, w.yearEnd, 0.9);
    });
    wd.walls.forEach(function (wall) { appendExtrudedWall(infraCol, wall); });
    wd.trolleyRoutes.forEach(function (tr) {
      // Twin steel railbed ribbon + center track bed
      appendTerrainRibbon(infraCol, tr.path, 0.26, 0.072, [0.32, 0.30, 0.29], tr.yearBuilt, tr.yearEnd, 1.0);
      appendTerrainRibbon(infraCol, tr.path, 0.14, 0.079, tr.color, tr.yearBuilt, tr.yearEnd, 1.0);
      // Roadside wooden electric trolley catenary poles & cross-arms (1889–1945)!
      if (tr.yearBuilt >= 1889) {
        for (let i = 0; i < tr.path.length - 1; i++) {
          const p0 = tr.path[i], p1 = tr.path[i + 1];
          const dx = p1[0] - p0[0], dn = p1[1] - p0[1];
          const segLen = Math.hypot(dx, dn);
          if (segLen < 1.5) continue;
          const nx = -dn / segLen, nn = dx / segLen;
          const steps = Math.floor(segLen / 3.4);
          for (let s = 1; s <= steps; s++) {
            const t = s / (steps + 1);
            const pe = p0[0] + dx * t + nx * 0.36;
            const pn = p0[1] + dn * t + nn * 0.36;
            if (pe < 15.5) continue; // Focus poles on The Avenues streets
            const py = Geo.getTerrainY(pe, pn);
            // Vertical wooden pole
            appendBuildingGeometry(infraCol, {
              east: pe, north: pn, baseY: py, w: 0.055, d: 0.055, h: 0.56, shape: 'box',
              wallColor: [0.40, 0.29, 0.20], roofColor: [0.40, 0.29, 0.20],
              yearBuilt: tr.yearBuilt, yearEnd: tr.yearEnd, eraCat: 0, isPlatD: 1, facade: 0
            });
            // Top wooden cross-arm overhanging track
            const isEW = Math.abs(dx) >= Math.abs(dn);
            appendBuildingGeometry(infraCol, {
              east: pe - nx * 0.14, north: pn - nn * 0.14, baseY: py, yOffset: 0.51,
              w: isEW ? 0.05 : 0.32, d: isEW ? 0.32 : 0.05, h: 0.035, shape: 'box',
              wallColor: [0.44, 0.32, 0.22], roofColor: [0.44, 0.32, 0.22],
              yearBuilt: tr.yearBuilt, yearEnd: tr.yearEnd, eraCat: 0, isPlatD: 1, facade: 0
            });
          }
        }
      }
    });
    this.infraBatch = this._uploadStaticBatch(infraCol);

    const bldCol = createVertexCollector(1048576);
    wd.buildings.forEach(function (b) { appendBuildingGeometry(bldCol, b); });
    this.buildingsBatch = this._uploadStaticBatch(bldCol);

    const treeCol = createVertexCollector(2097152);
    wd.trees.forEach(function (t) { appendTreeGeometry(treeCol, t); });
    this.treesBatch = this._uploadStaticBatch(treeCol);
    this.botanicalTreesBatch = this._buildBotanicalTreesBatch(wd.trees);

    this._buildOcclusionGrid();
    this._buildShadowBatch();
  };

  // Upload Blender 5.3.1 Cycles-baked 1024x1024 RGBA Botanical Foliage/Bark Atlas & RGB Street/Masonry Atlas
  SLCRenderer.prototype._initBlenderBakedTextures = function () {
    const gl = this.gl;
    const assets = global.SLCBlenderAssets || null;
    const self = this;

    this.foliageAtlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.foliageAtlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([64, 122, 58, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.materialsAtlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.materialsAtlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    if (!assets) return;

    if (assets.foliageAtlas) {
      const fImg = new Image();
      fImg.onload = function () {
        gl.bindTexture(gl.TEXTURE_2D, self.foliageAtlasTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fImg);
        const isPot = (fImg.naturalWidth & (fImg.naturalWidth - 1)) === 0 && (fImg.naturalHeight & (fImg.naturalHeight - 1)) === 0;
        if (isPot) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        } else {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (self.anisoExt && self.maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, self.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, self.maxAniso);
        }
        self.foliageAtlasReady = true;
      };
      fImg.src = assets.foliageAtlas;
    }

    if (assets.materialsAtlas) {
      const mImg = new Image();
      mImg.onload = function () {
        gl.bindTexture(gl.TEXTURE_2D, self.materialsAtlasTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mImg);
        // Use LINEAR + 16x anisotropy without hardware mipmaps so sub-quadrant fract() tiling never bleeds across quadrant borders!
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (self.anisoExt && self.maxAniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, self.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, self.maxAniso);
        }
        self.materialsAtlasReady = true;
      };
      mImg.src = assets.materialsAtlas;
    }
  };

  // Build 3D Alpha-Cutout Botanical Trees (Furrowed Bark Trunks, Forked Limbs & Multi-Angle Blender Leaf-Spray Boughs!)
  SLCRenderer.prototype._buildBotanicalTreesBatch = function (trees) {
    const gl = this.gl;
    if (!trees || !trees.length) return { vbo: null, count: 0 };

    let data = new Float32Array(Math.max(65536, trees.length * 160 * 12));
    let ptr = 0;

    function ensure(extra) {
      if (ptr + extra <= data.length) return;
      let nextLen = data.length * 2;
      while (nextLen < ptr + extra) nextLen *= 2;
      const next = new Float32Array(nextLen);
      next.set(data);
      data = next;
    }

    function pushTV(px, py, pz, nx, ny, nz, u, v, yr, baseY, hueVar, swayW) {
      ensure(12);
      data[ptr++] = px;
      data[ptr++] = py;
      data[ptr++] = pz;
      data[ptr++] = nx;
      data[ptr++] = ny;
      data[ptr++] = nz;
      data[ptr++] = u;
      data[ptr++] = v;
      data[ptr++] = yr;
      data[ptr++] = baseY;
      data[ptr++] = hueVar;
      data[ptr++] = swayW;
    }

    // Add a tapered 3D cylindrical bark trunk or primary limb UV-mapped to Blender Furrowed Bark quadrant (0.52..0.98, 0.52..0.98)
    function addBarkLimb(x0, y0, z0, x1, y1, z1, r0, r1, segs, yr, baseY) {
      let ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
      const aLen = Math.hypot(ax, ay, az);
      if (aLen < 1e-4) return;
      ax /= aLen; ay /= aLen; az /= aLen;

      // Orthogonal basis around limb axis
      let rx = Math.abs(ay) < 0.92 ? -az : 0.0;
      let ry = Math.abs(ay) < 0.92 ? 0.0 : -az;
      let rz = Math.abs(ay) < 0.92 ? ax : ay;
      let rLen = Math.hypot(rx, ry, rz) || 1.0;
      rx /= rLen; ry /= rLen; rz /= rLen;
      const ux = ay * rz - az * ry;
      const uy = az * rx - ax * rz;
      const uz = ax * ry - ay * rx;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2.0;
        const a1 = ((i + 1) / segs) * Math.PI * 2.0;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);

        const n0x = rx * c0 + ux * s0, n0y = ry * c0 + uy * s0, n0z = rz * c0 + uz * s0;
        const n1x = rx * c1 + ux * s1, n1y = ry * c1 + uy * s1, n1z = rz * c1 + uz * s1;

        const b0x = x0 + n0x * r0, b0y = y0 + n0y * r0, b0z = z0 + n0z * r0;
        const b1x = x0 + n1x * r0, b1y = y0 + n1y * r0, b1z = z0 + n1z * r0;
        const t0x = x1 + n0x * r1, t0y = y1 + n0y * r1, t0z = z1 + n0z * r1;
        const t1x = x1 + n1x * r1, t1y = y1 + n1y * r1, t1z = z1 + n1z * r1;

        const u0 = 0.52 + 0.46 * (i / segs);
        const u1 = 0.52 + 0.46 * ((i + 1) / segs);
        const vBot = 0.98, vTop = 0.52;

        pushTV(b0x, b0y, b0z, n0x, n0y, n0z, u0, vBot, yr, baseY, 0.0, 0.0);
        pushTV(b1x, b1y, b1z, n1x, n1y, n1z, u1, vBot, yr, baseY, 0.0, 0.0);
        pushTV(t1x, t1y, t1z, n1x, n1y, n1z, u1, vTop, yr, baseY, 0.0, 0.0);

        pushTV(b0x, b0y, b0z, n0x, n0y, n0z, u0, vBot, yr, baseY, 0.0, 0.0);
        pushTV(t1x, t1y, t1z, n1x, n1y, n1z, u1, vTop, yr, baseY, 0.0, 0.0);
        pushTV(t0x, t0y, t0z, n0x, n0y, n0z, u0, vTop, yr, baseY, 0.0, 0.0);
      }
    }

    // Add a 3D angled botanical leaf-spray bough card with smooth spherical outward crown normals
    // Note: WebGL default UNPACK_FLIP_Y_WEBGL=false => image top is vTop (0.01/0.51), image bottom stem is vBot (0.49/0.99)!
    function addBoughCard(bx, by, bz, dx, dy, dz, cardW, cardH, roll, crownX, crownY, crownZ, uvRect, yr, baseY, hueVar, swayScale) {
      const dLen = Math.hypot(dx, dy, dz) || 1.0;
      const fx = dx / dLen, fy = dy / dLen, fz = dz / dLen;

      // Horizontal right vector perpendicular to bough growth direction
      let sx0 = -fz, sy0 = 0.0, sz0 = fx;
      let sLen = Math.hypot(sx0, sy0, sz0);
      if (sLen < 1e-4) { sx0 = 1.0; sy0 = 0.0; sz0 = 0.0; sLen = 1.0; }
      sx0 /= sLen; sy0 /= sLen; sz0 /= sLen;

      const ux0 = sy0 * fz - sz0 * fy;
      const uy0 = sz0 * fx - sx0 * fz;
      const uz0 = sx0 * fy - sy0 * fx;

      const cr = Math.cos(roll), sr = Math.sin(roll);
      const hw = cardW * 0.5;
      const sx = (sx0 * cr + ux0 * sr) * hw;
      const sy = (sy0 * cr + uy0 * sr) * hw;
      const sz = (sz0 * cr + uz0 * sr) * hw;

      const tx = bx + fx * cardH;
      const ty = by + fy * cardH;
      const tz = bz + fz * cardH;

      const pBL = [bx - sx, by - sy, bz - sz];
      const pBR = [bx + sx, by + sy, bz + sz];
      const pTR = [tx + sx, ty + sy, tz + sz];
      const pTL = [tx - sx, ty - sy, tz - sz];

      function crownNorm(p) {
        let nx = p[0] - crownX;
        let ny = (p[1] - crownY) * 1.15 + 0.14;
        let nz = p[2] - crownZ;
        const nl = Math.hypot(nx, ny, nz) || 1.0;
        return [nx / nl, ny / nl, nz / nl];
      }

      const nBL = crownNorm(pBL), nBR = crownNorm(pBR), nTR = crownNorm(pTR), nTL = crownNorm(pTL);
      const u0 = uvRect[0], u1 = uvRect[1], vTop = uvRect[2], vBot = uvRect[3];

      pushTV(pBL[0], pBL[1], pBL[2], nBL[0], nBL[1], nBL[2], u0, vBot, yr, baseY, hueVar, 0.18 * swayScale);
      pushTV(pBR[0], pBR[1], pBR[2], nBR[0], nBR[1], nBR[2], u1, vBot, yr, baseY, hueVar, 0.18 * swayScale);
      pushTV(pTR[0], pTR[1], pTR[2], nTR[0], nTR[1], nTR[2], u1, vTop, yr, baseY, hueVar, 1.00 * swayScale);

      pushTV(pBL[0], pBL[1], pBL[2], nBL[0], nBL[1], nBL[2], u0, vBot, yr, baseY, hueVar, 0.18 * swayScale);
      pushTV(pTR[0], pTR[1], pTR[2], nTR[0], nTR[1], nTR[2], u1, vTop, yr, baseY, hueVar, 1.00 * swayScale);
      pushTV(pTL[0], pTL[1], pTL[2], nTL[0], nTL[1], nTL[2], u0, vTop, yr, baseY, hueVar, 1.00 * swayScale);
    }

    // UV quadrants in 1024x1024 PNG (top-left origin):
    // Elm/Maple: Top-Left (0.01..0.49, vTop=0.01..vBot=0.49)
    // Cottonwood: Top-Right (0.51..0.99, vTop=0.01..vBot=0.49)
    // Pine/Spruce: Bottom-Left (0.01..0.49, vTop=0.51..vBot=0.99)
    const UV_ELM    = [0.012, 0.488, 0.012, 0.488];
    const UV_COTTON = [0.512, 0.988, 0.012, 0.488];
    const UV_PINE   = [0.012, 0.488, 0.512, 0.988];

    for (let ti = 0; ti < trees.length; ti++) {
      const t = trees[ti];
      const cx = t.east, cz = -t.north, base = t.baseY, s = t.scale || 1.0, ys = t.yearBuilt;
      const seed = Math.abs(Math.sin(t.east * 17.31 + t.north * 31.77));
      const seed2 = Math.abs(Math.cos(t.east * 29.13 - t.north * 13.91));
      const rot = seed * Math.PI * 2.0;
      const hueVar = (seed2 - 0.46) * 0.13;

      if (t.kind === 'conifer') {
        // Tall tapered Wasatch / Cemetery Blue Spruce & Ponderosa Pine
        const trunkTop = base + 0.58 * s;
        const crownY = base + 0.26 * s;
        addBarkLimb(cx, base - 0.04, cz, cx, trunkTop, cz, 0.038 * s, 0.008 * s, 5, ys, base);

        // 3 conical whorls of angled outward-ascending pine needle bough sprays + 2 crossed spire leader planes
        const tiers = 3;
        for (let tr = 0; tr < tiers; tr++) {
          const tf = tr / tiers;
          const yNode = base + (0.08 + tf * 0.24) * s;
          const cardW = (0.37 - tf * 0.09) * s;
          const cardH = (0.39 - tf * 0.07) * s;
          const nCards = tr < 2 ? 4 : 3;
          for (let ci = 0; ci < nCards; ci++) {
            const az = rot + tr * 0.78 + (ci / nCards) * Math.PI * 2.0;
            const pitch = 0.58 + tf * 0.34;
            const dx = Math.cos(az) * Math.cos(pitch);
            const dy = Math.sin(pitch);
            const dz = Math.sin(az) * Math.cos(pitch);
            const roll = ((ci % 2) === 0 ? 0.16 : -0.16);
            addBoughCard(cx, yNode, cz, dx, dy, dz, cardW, cardH, roll, cx, crownY, cz, UV_PINE, ys, base, hueVar * 0.6, 0.55 + tf * 0.35);
          }
        }
        // 2 crossed vertical axial pine spire cards so conifer crown is dense & feathery from every azimuth
        for (let vp = 0; vp < 2; vp++) {
          const vaz = rot + vp * (Math.PI * 0.5) + 0.35;
          addBoughCard(
            cx, base + 0.11 * s, cz,
            Math.cos(vaz) * 0.04, 0.998, Math.sin(vaz) * 0.04,
            0.40 * s, 0.56 * s, 0.0, cx, crownY, cz, UV_PINE, ys, base, hueVar * 0.6, 0.75
          );
        }
      } else {
        // Mature Spreading Avenues Boulevard Elm / Norway Maple / City Creek Fremont Cottonwood
        const uvQ = t.kind === 'cottonwood' ? UV_COTTON : UV_ELM;
        const forkY = base + 0.20 * s;
        const crownY = base + 0.34 * s;
        addBarkLimb(cx, base - 0.04, cz, cx, forkY, cz, 0.046 * s, 0.029 * s, 6, ys, base);

        // 3 diverging primary 3D bark limbs + 9 radiating leaf-spray boughs + 3 upper umbrella boughs + 2 crossed interior boughs
        for (let li = 0; li < 3; li++) {
          const laz = rot + (li / 3.0) * Math.PI * 2.0 + (seed2 - 0.5) * 0.28;
          const lRad = 0.115 * s;
          const lx = cx + Math.cos(laz) * lRad;
          const ly = forkY + 0.135 * s;
          const lz = cz + Math.sin(laz) * lRad;
          addBarkLimb(cx, forkY - 0.02 * s, cz, lx, ly, lz, 0.022 * s, 0.010 * s, 5, ys, base);

          for (let bi = 0; bi < 3; bi++) {
            const baz = laz + (bi - 1) * 0.68;
            const pitch = 0.34 + bi * 0.22;
            const dx = Math.cos(baz) * Math.cos(pitch);
            const dy = Math.sin(pitch);
            const dz = Math.sin(baz) * Math.cos(pitch);
            const roll = (bi - 1) * 0.24;
            addBoughCard(
              lx * 0.75 + cx * 0.25, ly - 0.05 * s, lz * 0.75 + cz * 0.25,
              dx, dy, dz,
              0.38 * s, 0.36 * s, roll, cx, crownY, cz, uvQ, ys, base, hueVar, 0.85
            );
          }
        }

        // 2 crossed full-crown interior bough planes for lush silhouette density from street-walk & aerial orbit
        for (let cp = 0; cp < 2; cp++) {
          const caz = rot + cp * (Math.PI * 0.5) + 0.4;
          addBoughCard(
            cx, forkY - 0.02 * s, cz,
            Math.cos(caz) * 0.08, 0.995, Math.sin(caz) * 0.08,
            0.46 * s, 0.44 * s, 0.0, cx, crownY, cz, uvQ, ys, base, hueVar, 0.95
          );
        }
      }
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, ptr), gl.STATIC_DRAW);
    return { vbo: vbo, count: Math.floor(ptr / 12) };
  };

  // Build GPU sun-cast ground drop-shadows & foundation contact AO pads for all primary buildings & trees
  SLCRenderer.prototype._buildShadowBatch = function () {
    const gl = this.gl;
    const wd = this.worldData;
    const casters = [];

    for (let i = 0; i < wd.buildings.length; i++) {
      const b = wd.buildings[i];
      if (!b.primary && !b.landmarkId) continue;
      const rad = Math.max(0.20, Math.min(2.2, Math.max(b.w, b.d) * 0.56));
      const effH = Math.min(3.4, (b.yOffset || 0) + b.h + (b.roofH || 0) * 0.75);
      casters.push({
        east: b.east,
        north: b.north,
        baseY: b.baseY,
        radE: Math.max(0.20, b.w * 0.64),
        radN: Math.max(0.20, b.d * 0.64),
        span: rad,
        h: effH,
        yr0: b.yearBuilt,
        yr1: b.yearEnd
      });
    }

    for (let t = 0; t < wd.trees.length; t++) {
      const tr = wd.trees[t];
      const s = tr.scale || 1.0;
      casters.push({
        east: tr.east,
        north: tr.north,
        baseY: tr.baseY,
        radE: 0.27 * s,
        radN: 0.27 * s,
        span: 0.25 * s,
        h: 0.52 * s,
        yr0: tr.yearBuilt,
        yr1: 9999
      });
    }

    // 12 vertices per caster (6 contact AO pad + 6 directional sun-cast shadow) * 11 floats
    const verts = new Float32Array(casters.length * 12 * 11);
    let ptr = 0;

    function pushSV(e, by, n, cx, cy, mode, h, y0, y1, ge, gn) {
      verts[ptr++] = e;
      verts[ptr++] = by;
      verts[ptr++] = n;
      verts[ptr++] = cx;
      verts[ptr++] = cy;
      verts[ptr++] = mode;
      verts[ptr++] = h;
      verts[ptr++] = y0;
      verts[ptr++] = y1;
      verts[ptr++] = ge;
      verts[ptr++] = gn;
    }

    for (let k = 0; k < casters.length; k++) {
      const c = casters[k];
      const ge = (Geo.getTerrainY(c.east + 0.75, c.north) - Geo.getTerrainY(c.east - 0.75, c.north)) / 1.5;
      const gn = (Geo.getTerrainY(c.east, c.north + 0.75) - Geo.getTerrainY(c.east, c.north - 0.75)) / 1.5;
      const re = c.radE, rn = c.radN, sp = c.span;

      // Quad 1: Soft omnidirectional foundation contact AO pad (mode = 0)
      pushSV(c.east, c.baseY, c.north, -re, -rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  re, -rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  re,  rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north, -re, -rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  re,  rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north, -re,  rn, 0.0, c.h, c.yr0, c.yr1, ge, gn);

      // Quad 2: Directional sun-cast shadow ribbon (mode = 1)
      pushSV(c.east, c.baseY, c.north, -sp, 0.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  sp, 0.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  sp, 1.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north, -sp, 0.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north,  sp, 1.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
      pushSV(c.east, c.baseY, c.north, -sp, 1.0, 1.0, c.h, c.yr0, c.yr1, ge, gn);
    }

    this.shadowVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.shadowVertexCount = ptr / 11;

    // Build dusk/night heritage streetlamp ground illumination pools from SLCBlenderMeshes.streetLamps
    const lamps = (this._blenderAugment && Array.isArray(this._blenderAugment.streetLamps))
      ? this._blenderAugment.streetLamps
      : [];
    if (lamps.length > 0) {
      const lVerts = new Float32Array(lamps.length * 6 * 11);
      let lPtr = 0;
      const lr = 0.95;
      function pushLV(e, by, n, cx, cy, y0, ge, gn) {
        lVerts[lPtr++] = e;
        lVerts[lPtr++] = by;
        lVerts[lPtr++] = n;
        lVerts[lPtr++] = cx;
        lVerts[lPtr++] = cy;
        lVerts[lPtr++] = 2.0; // mode = 2 (streetlamp pool)
        lVerts[lPtr++] = 0.45;
        lVerts[lPtr++] = y0;
        lVerts[lPtr++] = 9999;
        lVerts[lPtr++] = ge;
        lVerts[lPtr++] = gn;
      }
      for (let li = 0; li < lamps.length; li++) {
        const lp = lamps[li];
        const lBaseY = Geo.getTerrainY(lp.east, lp.north);
        const lge = (Geo.getTerrainY(lp.east + 0.75, lp.north) - Geo.getTerrainY(lp.east - 0.75, lp.north)) / 1.5;
        const lgn = (Geo.getTerrainY(lp.east, lp.north + 0.75) - Geo.getTerrainY(lp.east, lp.north - 0.75)) / 1.5;
        const lYr = lp.yearBuilt || 1912;
        pushLV(lp.east, lBaseY, lp.north, -lr, -lr, lYr, lge, lgn);
        pushLV(lp.east, lBaseY, lp.north,  lr, -lr, lYr, lge, lgn);
        pushLV(lp.east, lBaseY, lp.north,  lr,  lr, lYr, lge, lgn);
        pushLV(lp.east, lBaseY, lp.north, -lr, -lr, lYr, lge, lgn);
        pushLV(lp.east, lBaseY, lp.north,  lr,  lr, lYr, lge, lgn);
        pushLV(lp.east, lBaseY, lp.north, -lr,  lr, lYr, lge, lgn);
      }
      this.lampPoolVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lampPoolVbo);
      gl.bufferData(gl.ARRAY_BUFFER, lVerts, gl.STATIC_DRAW);
      this.lampPoolVertexCount = lPtr / 11;
    } else {
      this.lampPoolVertexCount = 0;
    }
  };

  // Switch Blender Viewport Shading Mode:
  // 0 = EEVEE Rendered PBR, 1 = Blender Material Preview (Studio HDRI),
  // 2 = Blender Workbench Clay / Cavity Maquette, 3 = Blender Architectural Wire-Relief / Blueprint
  SLCRenderer.prototype.setShadingMode = function (mode) {
    const m = mode | 0;
    this.state.shadingMode = (m >= 0 && m <= 3) ? m : 0;
  };

  // Load any binary glTF 2.0 (.glb) exported from Blender into the live 3D Salt Lake City map!
  SLCRenderer.prototype.loadCustomGLB = function (arrayBuffer, opts) {
    if (!global.SLCBlenderMeshes || typeof global.SLCBlenderMeshes.parseGLBBuffer !== 'function') {
      throw new Error('SLCBlenderMeshes.parseGLBBuffer is not available.');
    }
    const rawBuf = (arrayBuffer && arrayBuffer.buffer instanceof ArrayBuffer)
      ? arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength)
      : arrayBuffer;
    const parsed = global.SLCBlenderMeshes.parseGLBBuffer(rawBuf);
    if (!parsed || !parsed.vertexCount || parsed.vertexCount <= 0 || !parsed.positions) {
      throw new Error('No triangle mesh vertices found in .GLB buffer.');
    }

    const gl = this.gl;
    if (this.customGlbBatch && this.customGlbBatch.vbo) {
      gl.deleteBuffer(this.customGlbBatch.vbo);
      this.customGlbBatch = null;
    }

    const vCount = parsed.vertexCount;
    const pos = parsed.positions;
    const nrm = parsed.normals;
    const col = parsed.colors;
    const colorStride = (col && col.length === vCount * 4) ? 4 : 3;

    const sb = parsed.bounds || { minX: -0.5, maxX: 0.5, minY: 0.0, maxY: 1.0, minZ: -0.5, maxZ: 0.5 };
    const spanX = sb.maxX - sb.minX;
    const spanY = sb.maxY - sb.minY;
    const spanZ = sb.maxZ - sb.minZ;

    // Detect if the imported .glb is already in Salt Lake City world coordinates
    const isWorldScene = (spanX > 40.0 && sb.maxX < 200.0);

    let scale = 1.0;
    let srcCX = 0.0, srcMinY = 0.0, srcCZ = 0.0;
    let dstX = 0.0, dstY = 0.0, dstZ = 0.0;
    let worldBounds;

    if (isWorldScene) {
      worldBounds = {
        minX: sb.minX,
        maxX: sb.maxX,
        minY: sb.minY,
        maxY: sb.maxY,
        minZ: sb.minZ,
        maxZ: sb.maxZ
      };
    } else {
      const maxDim = Math.max(0.0001, spanX, spanY, spanZ);
      scale = 1.8 / maxDim;
      srcCX = (sb.minX + sb.maxX) * 0.5;
      srcMinY = sb.minY;
      srcCZ = (sb.minZ + sb.maxZ) * 0.5;
      dstX = this.camera.targetEast;
      dstZ = -this.camera.targetNorth;
      dstY = Geo.getTerrainY(this.camera.targetEast, this.camera.targetNorth);
      worldBounds = {
        minX: dstX + (sb.minX - srcCX) * scale,
        maxX: dstX + (sb.maxX - srcCX) * scale,
        minY: dstY,
        maxY: dstY + spanY * scale,
        minZ: dstZ + (sb.minZ - srcCZ) * scale,
        maxZ: dstZ + (sb.maxZ - srcCZ) * scale
      };
    }

    const baseMinY = worldBounds.minY;
    const interleaved = new Float32Array(vCount * 15);
    let ptr = 0;

    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      let px, py, pz;
      if (isWorldScene) {
        px = pos[i3];
        py = pos[i3 + 1];
        pz = pos[i3 + 2];
      } else {
        px = dstX + (pos[i3] - srcCX) * scale;
        py = dstY + (pos[i3 + 1] - srcMinY) * scale;
        pz = dstZ + (pos[i3 + 2] - srcCZ) * scale;
      }

      let nx = nrm ? nrm[i3] : 0.0;
      let ny = nrm ? nrm[i3 + 1] : 1.0;
      let nz = nrm ? nrm[i3 + 2] : 0.0;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-6) {
        nx /= nLen; ny /= nLen; nz /= nLen;
      } else {
        nx = 0.0; ny = 1.0; nz = 0.0;
      }

      const ic = i * colorStride;
      const cr = col ? col[ic] : 0.80;
      const cg = col ? col[ic + 1] : 0.77;
      const cb = col ? col[ic + 2] : 0.72;

      interleaved[ptr++] = px;
      interleaved[ptr++] = py;
      interleaved[ptr++] = pz;
      interleaved[ptr++] = nx;
      interleaved[ptr++] = ny;
      interleaved[ptr++] = nz;
      interleaved[ptr++] = cr;
      interleaved[ptr++] = cg;
      interleaved[ptr++] = cb;
      interleaved[ptr++] = 1847.0;
      interleaved[ptr++] = 9999.0;
      interleaved[ptr++] = baseMinY;
      interleaved[ptr++] = 5.0;
      interleaved[ptr++] = 1.0;
      interleaved[ptr++] = 0.0;
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

    const meshCount = parsed.meshCount || 1;
    this.customGlbBatch = {
      vbo: vbo,
      count: vCount,
      bounds: worldBounds,
      meshCount: meshCount
    };

    this.state.hideProceduralForGlb = Boolean(opts && opts.replaceProceduralBuildings);

    const focusEast = (worldBounds.minX + worldBounds.maxX) * 0.5;
    const focusNorth = -(worldBounds.minZ + worldBounds.maxZ) * 0.5;
    if (isWorldScene) {
      const horizSpan = Math.hypot(worldBounds.maxX - worldBounds.minX, worldBounds.maxZ - worldBounds.minZ);
      this.flyTo({
        targetEast: focusEast,
        targetNorth: focusNorth,
        yaw: -0.42,
        pitch: 0.48,
        distance: Math.max(12.0, Math.min(135.0, horizSpan * 0.65))
      });
    } else {
      this.flyTo({
        targetEast: focusEast,
        targetNorth: focusNorth,
        yaw: this.camera.goalYaw,
        pitch: 0.34,
        distance: 4.8
      });
    }

    return {
      vertexCount: vCount,
      meshCount: meshCount,
      bounds: worldBounds
    };
  };

  SLCRenderer.prototype.clearCustomGLB = function () {
    if (this.customGlbBatch && this.customGlbBatch.vbo) {
      this.gl.deleteBuffer(this.customGlbBatch.vbo);
    }
    this.customGlbBatch = null;
    this.state.hideProceduralForGlb = false;
  };

  // Build 4x4 world-unit spatial grid of building AABBs so 2D pins/points behind houses never float in front of closer houses!
  SLCRenderer.prototype._buildOcclusionGrid = function () {
    const CELL = 4.0, E_MIN = -24.0, N_MIN = -26.0, GX = 40, GZ = 36;
    const cells = new Array(GX * GZ);
    const blds = this.worldData.buildings;

    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (b.h < 0.14) continue;
      const hw = b.w * 0.5 + (b.overhang || 0) * 0.5;
      const hd = b.d * 0.5 + (b.overhang || 0) * 0.5;
      const minE = b.east - hw, maxE = b.east + hw;
      const minN = b.north - hd, maxN = b.north + hd;
      const box = {
        minX: minE,
        maxX: maxE,
        minY: b.baseY + (b.yOffset || 0),
        maxY: b.baseY + (b.yOffset || 0) + b.h + (b.roofH || 0) * 0.85,
        minZ: -maxN,
        maxZ: -minN,
        yearBuilt: b.yearBuilt,
        yearEnd: b.yearEnd,
        houseId: b.houseId !== undefined ? b.houseId : null,
        landmarkId: b.landmarkId || null,
        seenStamp: 0
      };
      const gx0 = Math.max(0, Math.min(GX - 1, Math.floor((minE - E_MIN) / CELL)));
      const gx1 = Math.max(0, Math.min(GX - 1, Math.floor((maxE - E_MIN) / CELL)));
      const gz0 = Math.max(0, Math.min(GZ - 1, Math.floor((minN - N_MIN) / CELL)));
      const gz1 = Math.max(0, Math.min(GZ - 1, Math.floor((maxN - N_MIN) / CELL)));
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const idx = gz * GX + gx;
          if (!cells[idx]) cells[idx] = [];
          cells[idx].push(box);
        }
      }
    }
    this._occGrid = { cells: cells, CELL: CELL, E_MIN: E_MIN, N_MIN: N_MIN, GX: GX, GZ: GZ, stamp: 1 };
  };

  // True 3D line-of-sight check: returns true if an active 3D building stands between camera eye and (wx, wy, wz)
  SLCRenderer.prototype._isWorldPointOccluded = function (wx, wy, wz, ignoreHouseId, ignoreLandmarkId) {
    if (!this.state.showBuildings || !this._occGrid || !this._lastRayFrame) return false;
    const eye = this._lastRayFrame.eye;
    const ox = eye[0], oy = eye[1], oz = eye[2];
    let dx = wx - ox, dy = wy - oy, dz = wz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.65) return false;

    dx /= dist; dy /= dist; dz /= dist;
    const maxT = dist - 0.52;
    if (maxT <= 0.20) return false;

    const invDx = Math.abs(dx) > 1e-7 ? 1.0 / dx : 1e7;
    const invDy = Math.abs(dy) > 1e-7 ? 1.0 / dy : 1e7;
    const invDz = Math.abs(dz) > 1e-7 ? 1.0 / dz : 1e7;

    const G = this._occGrid;
    const stamp = ++G.stamp;
    const yr = this.state.currentYear;
    let lastCell = -1;

    for (let t = 0.22; t < maxT; t += 0.55) {
      const pe = ox + dx * t;
      const pn = -(oz + dz * t);
      const gx = Math.floor((pe - G.E_MIN) / G.CELL);
      const gz = Math.floor((pn - G.N_MIN) / G.CELL);
      if (gx < 0 || gx >= G.GX || gz < 0 || gz >= G.GZ) continue;
      const cIdx = gz * G.GX + gx;
      if (cIdx === lastCell) continue;
      lastCell = cIdx;

      const list = G.cells[cIdx];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const box = list[i];
        if (box.seenStamp === stamp) continue;
        box.seenStamp = stamp;
        if (yr < box.yearBuilt || yr > box.yearEnd) continue;
        if (ignoreHouseId !== null && ignoreHouseId !== undefined && box.houseId === ignoreHouseId) continue;
        if (ignoreLandmarkId && box.landmarkId === ignoreLandmarkId) continue;

        let t1 = (box.minX - ox) * invDx, t2 = (box.maxX - ox) * invDx;
        let tmin = t1 < t2 ? t1 : t2;
        let tmax = t1 > t2 ? t1 : t2;

        t1 = (box.minY - oy) * invDy; t2 = (box.maxY - oy) * invDy;
        if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
        else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
        if (tmin > tmax || tmax < 0.16 || tmin > maxT) continue;

        t1 = (box.minZ - oz) * invDz; t2 = (box.maxZ - oz) * invDz;
        if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
        else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
        if (tmin > tmax || tmax < 0.16 || tmin > maxT) continue;

        return true;
      }
    }
    return false;
  };

  // Return base64 JPEG URL for any of the 720 LeSieur book houses
  SLCRenderer.prototype.getBookPhotoUrl = function (houseId) {
    const photos = global.SLCBookPhotos;
    if (!photos || houseId === null || houseId === undefined || houseId < 0 || houseId >= photos.length) {
      return null;
    }
    return photos[houseId];
  };

  // Lazy-decoded HTMLImageElement cache for Canvas2D hover previews & UI cards
  SLCRenderer.prototype.getBookPhotoImage = function (houseId) {
    const url = this.getBookPhotoUrl(houseId);
    if (!url) return null;
    if (this._photoImageCache[houseId]) return this._photoImageCache[houseId];
    const img = new Image();
    img.src = url;
    this._photoImageCache[houseId] = img;
    return img;
  };

  // Build 720 flush architectural house facade photo quads mounted directly on each 3D house's front wall
  // (standing right behind the open 3D porch columns and beneath the 3D porch canopy & overhanging roof eaves!)
  SLCRenderer.prototype._buildPhotoBatch = function () {
    const gl = this.gl;
    const houses = Geo.BOOK_HOUSES || [];
    const palettes = global.SLCBookPalettes || [];
    const COLS = 32;
    const ATLAS_W = 8192.0, ATLAS_H = 4096.0;
    const CELL_W = 256.0, CELL_H = 178.0;

    // 6 vertices per house (flush front architectural elevation quad) * 15 floats (pos3 + atlasUV2 + localUV2 + meta3 + normXZ2 + wallCol3)
    const verts = new Float32Array(houses.length * 6 * 15);
    let ptr = 0;
    this.photoPanels = [];

    function pushVert(x, y, z, au, av, lu, lv, yr, baseY, hid, nx, nz, wr, wg, wb) {
      verts[ptr++] = x;
      verts[ptr++] = y;
      verts[ptr++] = z;
      verts[ptr++] = au;
      verts[ptr++] = av;
      verts[ptr++] = lu;
      verts[ptr++] = lv;
      verts[ptr++] = yr;
      verts[ptr++] = baseY;
      verts[ptr++] = hid;
      verts[ptr++] = nx;
      verts[ptr++] = nz;
      verts[ptr++] = wr;
      verts[ptr++] = wg;
      verts[ptr++] = wb;
    }

    for (let i = 0; i < houses.length; i++) {
      const bh = houses[i];
      const orient = bh.orient || 'S';
      const isEW = orient === 'E' || orient === 'W';
      let nx = 0, nz = 1, fx = 0, fn = -1;
      if (orient === 'N') { nx = 0; nz = -1; fx = 0; fn = 1; }
      else if (orient === 'W') { nx = -1; nz = 0; fx = -1; fn = 0; }
      else if (orient === 'E') { nx = 1; nz = 0; fx = 1; fn = 0; }

      const rx = nz, rz = -nx;
      const ls = bh.lotScale || 1.0;
      const hSeed = ((bh.id * 2654435761) >>> 0) % 997;
      const flags = bh.flags | 0;
      const isApt = (flags & 64) !== 0 || bh.stories >= 3.0;
      const isStore = (flags & 32) !== 0;
      const isDuplex = (flags & 16) !== 0;
      const baseY = Geo.getTerrainY(bh.east, bh.north);

      // Compute exact 3D house front wall plane & facade dimensions matching Geo.buildBookHouse!
      let frontOffset, panelW, y0, y1;
      if (isApt) {
        const aptScale = Math.max(0.82, ls);
        const aptFront = 0.96 * aptScale;
        const aptDepth = 0.68 * (isEW ? aptScale : 1.0);
        const aptH = 0.20 + bh.stories * 0.185;
        frontOffset = aptDepth * 0.5 + (bh.mat === 8 ? 0.022 : 0.055);
        panelW = aptFront * 0.94;
        y0 = baseY + 0.05;
        y1 = baseY + aptH + 0.02;
      } else if (isStore) {
        const stFront = 0.58 * ls;
        const stDepth = 0.72;
        const stH = 0.18 + bh.stories * 0.175;
        frontOffset = stDepth * 0.5 + 0.018;
        panelW = stFront * 0.96;
        y0 = baseY + 0.045;
        y1 = baseY + stH + 0.065;
      } else {
        const frontSpan = (isDuplex ? 0.68 : (0.54 + (hSeed % 11) * 0.01)) * ls;
        const depthSpan = 0.66 + (hSeed % 9) * 0.012;
        const h = 0.15 + bh.stories * 0.165;
        const roofH = bh.roof === 5 ? 0.0 : (bh.roof === 6 ? 0.31 : (bh.roof === 0 ? 0.18 : 0.23));
        // If central square entry tower (turret === 3), step flush to tower face; otherwise sit right on main front wall behind open 3D porch!
        if (bh.turret === 3) {
          const tw = 0.25 * Math.max(0.82, ls);
          frontOffset = depthSpan * 0.42 + tw * 0.5 + 0.018;
        } else {
          frontOffset = depthSpan * 0.5 + 0.018;
        }
        panelW = frontSpan * 0.98;
        y0 = baseY + 0.062;
        y1 = baseY + 0.075 + h + (bh.roof === 5 ? 0.01 : Math.min(0.145, roofH * 0.52));
      }

      let cx = bh.east + fx * frontOffset;
      let cn = bh.north + fn * frontOffset;
      const fit = bh.footprint;
      if (fit && fit.east && fit.north) {
        cx = bh.east + (cx-fit.east.center)*fit.east.scale;
        cn = bh.north + (cn-fit.north.center)*fit.north.scale;
        panelW *= fx ? fit.north.scale : fit.east.scale;
        if (bh.addr === '326 K Street') {
          cx=bh.east-0.182; cn=bh.north+0.07; panelW=0.39;
        }
      }
      const cz = -cn;
      const hw = panelW * 0.5;

      const pal = palettes[bh.id];
      const wr = (pal && pal.length >= 3) ? pal[0] : 0.70;
      const wg = (pal && pal.length >= 3) ? pal[1] : 0.36;
      const wb = (pal && pal.length >= 3) ? pal[2] : 0.30;

      const col = bh.id % COLS;
      const row = Math.floor(bh.id / COLS);
      const innerW = CELL_W - 6.0;
      const innerH = CELL_H - 6.0;
      // Crop foreground street/lawn (bottom 13%) and overhead sky margin (top 7%) so architectural facade fills the 3D wall!
      const u0 = (col * CELL_W + 3.0 + innerW * 0.03) / ATLAS_W;
      const u1 = (col * CELL_W + CELL_W - 3.0 - innerW * 0.03) / ATLAS_W;
      const vTop = (row * CELL_H + 3.0 + innerH * 0.07) / ATLAS_H;
      const vBot = (row * CELL_H + CELL_H - 3.0 - innerH * 0.13) / ATLAS_H;

      const blX = cx - rx * hw, blZ = cz - rz * hw;
      const brX = cx + rx * hw, brZ = cz + rz * hw;

      pushVert(blX, y0, blZ, u0, vBot, 0.0, 0.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);
      pushVert(brX, y0, brZ, u1, vBot, 1.0, 0.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);
      pushVert(brX, y1, brZ, u1, vTop, 1.0, 1.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);

      pushVert(blX, y0, blZ, u0, vBot, 0.0, 0.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);
      pushVert(brX, y1, brZ, u1, vTop, 1.0, 1.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);
      pushVert(blX, y1, blZ, u0, vTop, 0.0, 1.0, bh.yr, baseY, bh.id, nx, nz, wr, wg, wb);

      this.photoPanels.push({
        houseId: bh.id,
        yearBuilt: bh.yr,
        minX: Math.min(blX, brX) - 0.04,
        maxX: Math.max(blX, brX) + 0.04,
        minY: y0 - 0.02,
        maxY: y1 + 0.02,
        minZ: Math.min(blZ, brZ) - 0.04,
        maxZ: Math.max(blZ, brZ) + 0.04
      });
    }

    this.photoVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.photoVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.photoVertexCount = ptr / 15;
  };

  // Progressively decode all 720 super-resolved book photos into an 8192x4096 POT 16x-anisotropic WebGL atlas
  SLCRenderer.prototype._initPhotoAtlas = function () {
    const gl = this.gl;
    const photos = global.SLCBookPhotos;
    this.photoAtlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.photoAtlasTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([220, 212, 198, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    if (!photos || photos.length === 0) return;

    const maxGpuTex = Math.min(this.cssWidth < 760 ? 4096 : 8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096);
    const scale = maxGpuTex >= 8192 ? 1.0 : (maxGpuTex >= 4096 ? 0.5 : 0.25);
    const atlasW = Math.round(8192 * scale);
    const atlasH = Math.round(4096 * scale);
    this.atlasWidth = atlasW;
    this.atlasHeight = atlasH;
    const cellW = 256 * scale;
    const cellH = 178 * scale;
    const COLS = 32;

    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = atlasW;
    atlasCanvas.height = atlasH;
    const actx = atlasCanvas.getContext('2d');
    actx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in actx) actx.imageSmoothingQuality = 'high';
    actx.fillStyle = '#2d2620';
    actx.fillRect(0, 0, atlasW, atlasH);

    const self = this;
    let nextIdx = 0;
    const total = Math.min(720, photos.length);

    function uploadAtlasToGpu() {
      gl.bindTexture(gl.TEXTURE_2D, self.photoAtlasTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (self.anisoExt && self.maxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D, self.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, self.maxAniso);
      }
      self.photoAtlasReady = true;
    }

    function decodeNextChunk() {
      const chunkEnd = Math.min(total, nextIdx + 90);
      let pendingInChunk = chunkEnd - nextIdx;
      if (pendingInChunk <= 0) {
        uploadAtlasToGpu();
        return;
      }
      for (let idx = nextIdx; idx < chunkEnd; idx++) {
        (function (houseId) {
          const img = self.getBookPhotoImage(houseId);
          function drawCell() {
            if (img && img.naturalWidth > 0) {
              const c = houseId % COLS;
              const r = Math.floor(houseId / COLS);
              const pad = Math.max(1, Math.round(2 * scale));
              actx.drawImage(img, c * cellW + pad, r * cellH + pad, cellW - pad * 2, cellH - pad * 2);
            }
            pendingInChunk--;
            if (pendingInChunk === 0) {
              nextIdx = chunkEnd;
              if (nextIdx === 180 || nextIdx === total) {
                uploadAtlasToGpu();
              }
              if (nextIdx < total) {
                requestAnimationFrame(decodeNextChunk);
              }
            }
          }
          if (img.complete && img.naturalWidth > 0) {
            drawCell();
          } else {
            img.onload = drawCell;
            img.onerror = drawCell;
          }
        })(idx);
      }
    }

    requestAnimationFrame(decodeNextChunk);
  };

  // Find the closest standing LeSieur book house in front of the walker during Walk Streets mode
  SLCRenderer.prototype.findNearestVisibleBookHouse = function (maxDist) {
    const houses = Geo.BOOK_HOUSES;
    if (!houses || !this.state.walkMode) return null;
    const yr = this.state.currentYear;
    const we = this.walker.east, wn = this.walker.north;
    const fE = Math.sin(this.walker.yaw), fN = Math.cos(this.walker.yaw);
    const limit = maxDist || 3.6;

    let bestScore = Infinity;
    let bestHouse = null;
    let bestDist = 0;

    for (let i = 0; i < houses.length; i++) {
      const bh = houses[i];
      if (yr < bh.yr) continue;
      const de = bh.east - we;
      const dn = bh.north - wn;
      const dist = Math.hypot(de, dn);
      if (dist > limit || dist < 0.15) continue;
      const dot = (de * fE + dn * fN) / dist;
      if (dot < -0.15) continue; // Ignore houses already behind the walker
      const score = dist / (0.45 + Math.max(0, dot));
      if (score < bestScore) {
        bestScore = score;
        bestHouse = bh;
        bestDist = dist;
      }
    }
    return bestHouse ? { house: bestHouse, distFt: Math.round(bestDist * 100) } : null;
  };

  SLCRenderer.prototype._buildDynamicFrame = function (timeSec) {
    const col = createVertexCollector(4096);
    const yr = this.state.currentYear;

    this.activeTrolleyMarkers = [];
    if (this.state.showWaterTransit && yr >= 1872 && yr <= 1945) {
      const self = this;
      this.worldData.trolleyRoutes.forEach(function (route, rIdx) {
        if (yr < route.yearBuilt || yr > route.yearEnd) return;
        const segLens = [];
        let totalLen = 0;
        for (let i = 0; i < route.path.length - 1; i++) {
          const d = Math.hypot(route.path[i + 1][0] - route.path[i][0], route.path[i + 1][1] - route.path[i][1]);
          segLens.push(d);
          totalLen += d;
        }
        const isMuleEra = yr < 1889;
        const isEarlyElectric = yr >= 1889 && yr < 1916;
        const speed = isMuleEra ? 0.032 : isEarlyElectric ? 0.048 : 0.058;
        const numCars = isMuleEra ? 2 : 2;

        for (let car = 0; car < numCars; car++) {
          const rawPhase = ((timeSec * speed + car * 0.5 + rIdx * 0.23) % 2.0);
          const goingForward = rawPhase <= 1.0;
          let targetDist = (goingForward ? rawPhase : 2.0 - rawPhase) * totalLen;
          let se = route.path[0][0], sn = route.path[0][1], dirE = 1, dirN = 0;
          for (let i = 0; i < segLens.length; i++) {
            if (targetDist <= segLens[i] || i === segLens.length - 1) {
              const t = segLens[i] > 0 ? Math.min(1, targetDist / segLens[i]) : 0;
              se = route.path[i][0] + (route.path[i + 1][0] - route.path[i][0]) * t;
              sn = route.path[i][1] + (route.path[i + 1][1] - route.path[i][1]) * t;
              dirE = (route.path[i + 1][0] - route.path[i][0]) * (goingForward ? 1 : -1);
              dirN = (route.path[i + 1][1] - route.path[i][1]) * (goingForward ? 1 : -1);
              break;
            }
            targetDist -= segLens[i];
          }
          const dLen = Math.hypot(dirE, dirN) || 1;
          const ux = dirE / dLen, un = dirN / dLen; // Forward travel unit vector
          const rx = -un, rn = ux;                  // Right-hand lateral unit vector
          const isEW = Math.abs(ux) >= Math.abs(un);
          const baseCarY = Geo.getTerrainY(se, sn) + 0.08;

          if (isMuleEra) {
            // 1872–1888: SALT LAKE STREET RAILWAY MULE-DRAWN STREETCAR + PAIR OF TROTTING MULES!
            const carL = 0.56, carW = 0.28;
            // Underframe & open front driver platform
            appendBuildingGeometry(col, {
              east: se + ux * 0.05, north: sn + un * 0.05, baseY: baseCarY, yOffset: 0.02,
              w: isEW ? carL + 0.14 : carW, d: isEW ? carW : carL + 0.14, h: 0.05, shape: 'box',
              wallColor: [0.26, 0.21, 0.17], roofColor: [0.26, 0.21, 0.17], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Warm varnished wood cabin + cream window belt
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.07,
              w: isEW ? carL : carW, d: isEW ? carW : carL, h: 0.12, shape: 'box',
              wallColor: [0.64, 0.42, 0.22], roofColor: [0.54, 0.35, 0.18], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.19,
              w: isEW ? carL * 0.96 : carW * 0.96, d: isEW ? carW * 0.96 : carL * 0.96, h: 0.09, roofH: 0.04, overhang: 0.02, shape: 'hip',
              wallColor: [0.89, 0.82, 0.65], roofColor: [0.45, 0.32, 0.21], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Raised clerestory monitor roof
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.31,
              w: isEW ? carL * 0.62 : carW * 0.56, d: isEW ? carW * 0.56 : carL * 0.62, h: 0.045, shape: 'box',
              wallColor: [0.52, 0.36, 0.22], roofColor: [0.38, 0.27, 0.18], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Pair of hitched brown mules trotting ahead of the streetcar!
            [-0.085, 0.085].forEach(function (lat, mIdx) {
              const trot = Math.abs(Math.sin(timeSec * 8.5 + mIdx * 1.6)) * 0.022;
              const me = se + ux * 0.56 + rx * lat;
              const mn = sn + un * 0.56 + rn * lat;
              const my = Geo.getTerrainY(me, mn) + 0.08 + trot;
              // Mule torso
              appendBuildingGeometry(col, {
                east: me, north: mn, baseY: my, yOffset: 0.05,
                w: isEW ? 0.22 : 0.09, d: isEW ? 0.09 : 0.22, h: 0.11, shape: 'box',
                wallColor: [0.46, 0.30, 0.19], roofColor: [0.46, 0.30, 0.19], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
              });
              // Mule neck, head & tall ears forward
              appendBuildingGeometry(col, {
                east: me + ux * 0.11, north: mn + un * 0.11, baseY: my, yOffset: 0.13,
                w: isEW ? 0.09 : 0.07, d: isEW ? 0.07 : 0.09, h: 0.09, roofH: 0.04, shape: 'pyramid',
                wallColor: [0.40, 0.26, 0.16], roofColor: [0.34, 0.22, 0.14], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
              });
            });
            if (car === 0) self.activeTrolleyMarkers.push({ east: se, north: sn, y: baseCarY + 0.52, label: '1872 Mule Streetcar' });
          } else if (isEarlyElectric) {
            // 1889–1915: SALT LAKE CITY RAILROAD CO. GREEN & CREAM EARLY ELECTRIC TROLLEY (AUG 1889)!
            const carL = 0.70, carW = 0.32;
            // Dark iron truck & cowcatcher fender
            appendBuildingGeometry(col, {
              east: se + ux * 0.03, north: sn + un * 0.03, baseY: baseCarY, yOffset: 0.015,
              w: isEW ? carL + 0.10 : carW * 0.92, d: isEW ? carW * 0.92 : carL + 0.10, h: 0.05, shape: 'box',
              wallColor: [0.20, 0.22, 0.22], roofColor: [0.20, 0.22, 0.22], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Heritage forest-green lower body panels
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.065,
              w: isEW ? carL : carW, d: isEW ? carW : carL, h: 0.13, shape: 'box',
              wallColor: [0.15, 0.43, 0.28], roofColor: [0.15, 0.43, 0.28], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Cream window band + curved olive-tan roof
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.195,
              w: isEW ? carL * 0.94 : carW * 0.98, d: isEW ? carW * 0.98 : carL * 0.94, h: 0.11, roofH: 0.05, overhang: 0.02, shape: 'hip',
              wallColor: [0.94, 0.91, 0.80], roofColor: [0.56, 0.53, 0.44], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Raised monitor clerestory deck
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.34,
              w: isEW ? carL * 0.64 : carW * 0.56, d: isEW ? carW * 0.56 : carL * 0.64, h: 0.05, shape: 'box',
              wallColor: [0.22, 0.48, 0.32], roofColor: [0.48, 0.46, 0.38], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Stepped diagonal overhead trolley pole reaching up to catenary wire!
            for (let p = 0; p < 3; p++) {
              appendBuildingGeometry(col, {
                east: se - ux * (0.06 + p * 0.08), north: sn - un * (0.06 + p * 0.08),
                baseY: baseCarY, yOffset: 0.39 + p * 0.055,
                w: 0.035, d: 0.035, h: 0.06, shape: 'box',
                wallColor: [0.75, 0.72, 0.66], roofColor: [0.85, 0.82, 0.76], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
              });
            }
            if (car === 0 && rIdx <= 1) self.activeTrolleyMarkers.push({ east: se, north: sn, y: baseCarY + 0.62, label: '1889 Electric Trolley' });
          } else {
            // 1916–1945: UTAH LIGHT & TRACTION CO. ENCLOSED YELLOW STEEL CAR #607!
            const carL = 0.86, carW = 0.35;
            // Dual steel bogie trucks & underframe
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.015,
              w: isEW ? carL * 0.86 : carW * 0.88, d: isEW ? carW * 0.88 : carL * 0.86, h: 0.055, shape: 'box',
              wallColor: [0.22, 0.22, 0.24], roofColor: [0.22, 0.22, 0.24], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Signature Utah Light & Traction yellow-gold steel body
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.07,
              w: isEW ? carL : carW, d: isEW ? carW : carL, h: 0.15, shape: 'box',
              wallColor: [0.96, 0.70, 0.15], roofColor: [0.96, 0.70, 0.15], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Upper window band + warm brown arched steel roof
            appendBuildingGeometry(col, {
              east: se, north: sn, baseY: baseCarY, yOffset: 0.22,
              w: isEW ? carL * 0.98 : carW * 0.98, d: isEW ? carW * 0.98 : carL * 0.98, h: 0.10, roofH: 0.065, overhang: 0.015, shape: 'hip',
              wallColor: [0.85, 0.64, 0.20], roofColor: [0.44, 0.27, 0.18], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            // Glowing front brass headlight + overhead trolley pole
            appendBuildingGeometry(col, {
              east: se + ux * (carL * 0.51), north: sn + un * (carL * 0.51), baseY: baseCarY, yOffset: 0.14,
              w: 0.05, d: 0.05, h: 0.05, shape: 'box',
              wallColor: [1.0, 0.96, 0.74], roofColor: [1.0, 0.96, 0.74], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
            });
            for (let p = 0; p < 3; p++) {
              appendBuildingGeometry(col, {
                east: se - ux * (0.08 + p * 0.09), north: sn - un * (0.08 + p * 0.09),
                baseY: baseCarY, yOffset: 0.37 + p * 0.055,
                w: 0.035, d: 0.035, h: 0.06, shape: 'box',
                wallColor: [0.72, 0.70, 0.66], roofColor: [0.85, 0.82, 0.76], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
              });
            }
            if (car === 0 && rIdx === 0) self.activeTrolleyMarkers.push({ east: se, north: sn, y: baseCarY + 0.62, label: 'UL&T Steel Car #607' });
          }
        }
      });
    }

    // Render Active 3D Street-Routed Historic Walking Tour Path & Animated Walker!
    if (this.state.activeTourId && this.state.showTourRoute && Geo.WALKING_TOURS) {
      let activeTour = null;
      for (let ti = 0; ti < Geo.WALKING_TOURS.length; ti++) {
        if (Geo.WALKING_TOURS[ti].id === this.state.activeTourId) {
          activeTour = Geo.WALKING_TOURS[ti];
          break;
        }
      }
      if (activeTour && activeTour.fullPath.length >= 2) {
        appendTerrainRibbon(col, activeTour.fullPath, 0.24, 0.092, activeTour.themeColor, 1847, 9999, 0.7);
        const legIdx = this.state.activeTourStopIdx > 0
          ? Math.min(activeTour.legs.length - 1, this.state.activeTourStopIdx - 1)
          : 0;
        const activeLeg = activeTour.legs[legIdx];
        if (activeLeg && activeLeg.length >= 2) {
          appendTerrainRibbon(col, activeLeg, 0.13, 0.104, [1.0, 0.93, 0.52], 1847, 9999, 0.6);
          // Animated glowing walker marker moving along the current walking leg toward the active stop!
          let legLen = 0;
          const segs = [];
          for (let s = 0; s < activeLeg.length - 1; s++) {
            const d = Math.hypot(activeLeg[s + 1][0] - activeLeg[s][0], activeLeg[s + 1][1] - activeLeg[s][1]);
            segs.push(d);
            legLen += d;
          }
          let rem = ((timeSec * 0.36) % 1.0) * legLen;
          let we = activeLeg[0][0], wn = activeLeg[0][1];
          for (let s = 0; s < segs.length; s++) {
            if (rem <= segs[s] || s === segs.length - 1) {
              const t = segs[s] > 0 ? Math.min(1, rem / segs[s]) : 0;
              we = activeLeg[s][0] + (activeLeg[s + 1][0] - activeLeg[s][0]) * t;
              wn = activeLeg[s][1] + (activeLeg[s + 1][1] - activeLeg[s][1]) * t;
              break;
            }
            rem -= segs[s];
          }
          appendBuildingGeometry(col, {
            east: we, north: wn, baseY: Geo.getTerrainY(we, wn) + 0.11,
            w: 0.18, d: 0.18, h: 0.18, roofH: 0.10, shape: 'octagon',
            wallColor: [1.0, 0.96, 0.68], roofColor: activeTour.themeColor,
            yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
          });
        }
      }
    }

    const selectedTarget =
      (this.state.selectedHouseId !== null && Geo.BOOK_HOUSES && Geo.BOOK_HOUSES[this.state.selectedHouseId])
        ? Geo.BOOK_HOUSES[this.state.selectedHouseId]
        : this.state.selectedLot;

    if (selectedTarget) {
      const pulse = Math.sin(timeSec * 3.6) * 0.07;
      const stStories = selectedTarget.stories || 1.5;
      const hLift = 0.48 + stStories * 0.24;
      const baseSelY = Geo.getTerrainY(selectedTarget.east, selectedTarget.north);
      // Only show the tall aerial rooftop pointer from aerial view (not while walking the street or zoomed onto the porch)
      if (!this.state.walkMode && this.camera.distance >= 8.0) {
        appendBuildingGeometry(col, {
          east: selectedTarget.east, north: selectedTarget.north, baseY: baseSelY, yOffset: hLift + pulse,
          w: 0.22, d: 0.22, h: 0.55, roofH: 0.24, shape: 'octagon',
          wallColor: [0.99, 0.76, 0.18], roofColor: [1.0, 0.92, 0.52], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
        });
      }
      // Glowing 4-sided golden property-lot boundary frame on terrain!
      const rx = stStories >= 6 ? 0.85 : 0.44;
      const rn = stStories >= 6 ? 0.85 : 0.44;
      const e0 = selectedTarget.east - rx, e1 = selectedTarget.east + rx;
      const n0 = selectedTarget.north - rn, n1 = selectedTarget.north + rn;
      appendTerrainRibbon(col, [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]], 0.085, 0.095, [1.0, 0.82, 0.24], 1847, 9999, 0.45);
    }

    if (this.state.beacon) {
      const b = this.state.beacon;
      appendBuildingGeometry(col, {
        east: b.east, north: b.north, baseY: Geo.getTerrainY(b.east, b.north), yOffset: 0.05,
        w: 0.36, d: 0.36, h: 2.2 + Math.sin(timeSec * 3.2) * 0.12, roofH: 0.45, shape: 'pyramid',
        wallColor: [0.20, 0.82, 0.96], roofColor: [0.55, 0.94, 1.0], yearBuilt: 1847, yearEnd: 9999, eraCat: 9, isPlatD: 1, facade: 0
      });
    }

    return col.finish();
  };

  SLCRenderer.prototype.flyTo = function (opts) {
    if (!opts) return;
    if (this.state.walkMode && !opts.keepWalkMode) {
      this.exitWalkMode(true);
    }
    if (opts.targetEast !== undefined) this.camera.goalEast = opts.targetEast;
    if (opts.targetNorth !== undefined) this.camera.goalNorth = opts.targetNorth;
    if (opts.yaw !== undefined) this.camera.goalYaw = opts.yaw;
    if (opts.pitch !== undefined) this.camera.goalPitch = Math.max(0.04, Math.min(1.38, opts.pitch));
    if (opts.distance !== undefined) this.camera.goalDistance = Math.max(1.5, Math.min(195, opts.distance));
  };

  // Snap (east, north) onto the nearest Plat D or Plat A street centerline
  SLCRenderer.prototype._snapToNearestStreet = function (east, north) {
    if (east >= 15.0 && east <= 106.0 && north >= -0.5 && north <= 75.5) {
      const nearAveIdx = Math.max(0, Math.min(18, Math.round(north / 4.125)));
      const aveN = nearAveIdx * 4.125;
      const nearLetIdx = Math.max(0, Math.min(21, Math.round((east - 18.0) / 4.125)));
      const letE = 18.0 + nearLetIdx * 4.125;
      if (Math.abs(north - aveN) <= Math.abs(east - letE)) {
        return { east: east, north: aveN, defaultYaw: Math.PI * 0.5 };
      }
      return { east: letE, north: north, defaultYaw: Math.PI };
    }
    const platAE = Math.round(east / 7.92) * 7.92;
    const platAN = Math.round(north / 7.92) * 7.92;
    if (Math.abs(north - platAN) <= Math.abs(east - platAE)) {
      return { east: east, north: platAN, defaultYaw: Math.PI * 0.5 };
    }
    return { east: platAE, north: north, defaultYaw: 0.0 };
  };

  SLCRenderer.prototype._streetSpotInFrontOf = function (target, distFromCenter) {
    const d = distFromCenter || 0.86;
    const orient = target.orient || 'S';
    let se = target.east, sn = target.north, lookYaw = 0.0;
    if (orient === 'S') { sn = target.north - d; lookYaw = 0.0; }            // Stand south on Avenue, look North at porch
    else if (orient === 'N') { sn = target.north + d; lookYaw = Math.PI; }   // Stand north on Avenue, look South at porch
    else if (orient === 'W') { se = target.east - d; lookYaw = Math.PI * 0.5; }  // Stand west on Street, look East at porch
    else if (orient === 'E') { se = target.east + d; lookYaw = -Math.PI * 0.5; } // Stand east on Street, look West at porch
    return { east: se, north: sn, yaw: lookYaw };
  };

  SLCRenderer.prototype.enterWalkMode = function (opts) {
    const o = opts || {};
    this.state.followTrolley = false;
    let startE, startN, startYaw, startPitch = o.pitch !== undefined ? o.pitch : 0.06;

    if (o.east !== undefined && o.north !== undefined) {
      startE = o.east;
      startN = o.north;
      startYaw = o.yaw !== undefined ? o.yaw : 0.0;
    } else if (this.state.selectedHouseId !== null && Geo.BOOK_HOUSES && Geo.BOOK_HOUSES[this.state.selectedHouseId]) {
      const spot = this._streetSpotInFrontOf(Geo.BOOK_HOUSES[this.state.selectedHouseId], 0.88);
      startE = spot.east; startN = spot.north; startYaw = spot.yaw; startPitch = 0.09;
    } else if (this.state.selectedLot) {
      const spot2 = this._streetSpotInFrontOf(this.state.selectedLot, 0.96);
      startE = spot2.east; startN = spot2.north; startYaw = spot2.yaw; startPitch = 0.09;
    } else {
      const snapped = this._snapToNearestStreet(this.camera.targetEast, this.camera.targetNorth);
      startE = snapped.east;
      startN = snapped.north;
      startYaw = o.yaw !== undefined ? o.yaw : snapped.defaultYaw;
    }

    const wasWalking = this.state.walkMode;
    this.state.walkMode = true;
    this.walker.goalEast = Math.max(-18, Math.min(121, startE));
    this.walker.goalNorth = Math.max(-20, Math.min(96, startN));
    if (!wasWalking || o.instant) {
      this.walker.east = this.walker.goalEast;
      this.walker.north = this.walker.goalNorth;
      this.walker.yaw = startYaw;
      this.walker.pitch = startPitch;
    } else {
      while (startYaw - this.walker.goalYaw > Math.PI) startYaw -= Math.PI * 2;
      while (startYaw - this.walker.goalYaw < -Math.PI) startYaw += Math.PI * 2;
    }
    this.walker.goalYaw = startYaw;
    this.walker.goalPitch = startPitch;
    if (typeof this.onWalkModeChange === 'function') this.onWalkModeChange(true);
  };

  SLCRenderer.prototype.exitWalkMode = function (silentCamera) {
    if (!this.state.walkMode) return;
    this.state.walkMode = false;
    this.walker.moveInput.fwd = 0;
    this.walker.moveInput.turn = 0;
    this.walker.moveInput.strafe = 0;
    if (!silentCamera) {
      this.camera.targetEast = this.walker.east;
      this.camera.targetNorth = this.walker.north;
      this.camera.goalEast = this.walker.east;
      this.camera.goalNorth = this.walker.north;
      this.camera.yaw = Math.PI - this.walker.yaw;
      this.camera.goalYaw = this.camera.yaw;
      this.camera.pitch = 0.24;
      this.camera.goalPitch = 0.44;
      this.camera.distance = 6.0;
      this.camera.goalDistance = 24.0;
    }
    if (typeof this.onWalkModeChange === 'function') this.onWalkModeChange(false);
  };

  SLCRenderer.prototype.porchZoomHouse = function (target) {
    if (!target) return;
    this.state.followTrolley = false;
    if (this.state.walkMode) {
      const spot = this._streetSpotInFrontOf(target, 0.85);
      this.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.11 });
      return;
    }
    const orient = target.orient || 'S';
    let fx = 0, fn = -1, yaw = -0.16;
    if (orient === 'N') { fx = 0; fn = 1; yaw = Math.PI - 0.16; }
    else if (orient === 'W') { fx = -1; fn = 0; yaw = -1.42; }
    else if (orient === 'E') { fx = 1; fn = 0; yaw = 1.42; }
    while (yaw - this.camera.goalYaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.camera.goalYaw < -Math.PI) yaw += Math.PI * 2;
    const porchShift = (target.stories && target.stories >= 6) ? 0.55 : 0.24;
    this.flyTo({
      targetEast: target.east + fx * porchShift,
      targetNorth: target.north + fn * porchShift,
      yaw: yaw,
      pitch: 0.08,
      distance: (target.stories && target.stories >= 6) ? 5.2 : (target.stories && target.stories >= 3) ? 2.85 : 1.85
    });
  };

  SLCRenderer.prototype.focusHouse = function (house) {
    if (!house) return;
    this.state.followTrolley = false;
    this.state.selectedHouseId = house.id;
    this.state.selectedLot = null;
    if (this.state.walkMode) {
      const spot = this._streetSpotInFrontOf(house, 0.88);
      this.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.09 });
      return;
    }
    let yaw = -0.24;
    if (house.orient === 'N') yaw = 2.90;
    else if (house.orient === 'W') yaw = -1.26;
    else if (house.orient === 'E') yaw = 1.26;
    while (yaw - this.camera.goalYaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.camera.goalYaw < -Math.PI) yaw += Math.PI * 2;
    this.flyTo({
      targetEast: house.east,
      targetNorth: house.north,
      yaw: yaw,
      pitch: 0.28,
      distance: house.stories >= 3 ? 9.5 : 5.4
    });
  };

  SLCRenderer.prototype.focusLot = function (lot) {
    if (!lot) return;
    this.state.followTrolley = false;
    this.state.selectedHouseId = null;
    this.state.selectedLot = lot;
    if (this.state.walkMode) {
      const spot = this._streetSpotInFrontOf(lot, lot.stories >= 6 ? 1.8 : 0.92);
      this.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: lot.stories >= 6 ? 0.24 : 0.09 });
      return;
    }
    let yaw = -0.26;
    if (lot.orient === 'N') yaw = 2.88;
    else if (lot.orient === 'W') yaw = -1.26;
    else if (lot.orient === 'E') yaw = 1.26;
    while (yaw - this.camera.goalYaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.camera.goalYaw < -Math.PI) yaw += Math.PI * 2;
    this.flyTo({
      targetEast: lot.east,
      targetNorth: lot.north,
      yaw: yaw,
      pitch: lot.stories >= 8 ? 0.36 : 0.30,
      distance: lot.stories >= 15 ? 36 : lot.stories >= 4 ? 16 : 6.2
    });
  };

  SLCRenderer.prototype.focusTourStop = function (tour, stopIdx) {
    if (!tour || !tour.stops || !tour.stops[stopIdx]) return;
    this.state.followTrolley = false;
    this.state.activeTourId = tour.id;
    this.state.activeTourStopIdx = stopIdx;
    const st = tour.stops[stopIdx];
    if (st.kind === 'house' && st.house) {
      this.focusHouse(st.house);
    } else if (st.kind === 'landmark' && st.landmark) {
      this.state.selectedHouseId = null;
      this.focusLandmark(st.landmark);
    }
  };

  SLCRenderer.prototype.overviewTour = function (tour) {
    if (!tour || !tour.stops || tour.stops.length === 0) return;
    this.state.followTrolley = false;
    this.state.activeTourId = tour.id;
    let minE = 999, maxE = -999, minN = 999, maxN = -999;
    for (let i = 0; i < tour.stops.length; i++) {
      const s = tour.stops[i];
      if (s.east < minE) minE = s.east;
      if (s.east > maxE) maxE = s.east;
      if (s.north < minN) minN = s.north;
      if (s.north > maxN) maxN = s.north;
    }
    const span = Math.hypot(maxE - minE, maxN - minN);
    this.flyTo({
      targetEast: (minE + maxE) * 0.5,
      targetNorth: (minN + maxN) * 0.5,
      yaw: -0.38,
      pitch: 0.54,
      distance: Math.max(32, Math.min(108, span * 1.18 + 18))
    });
  };

  SLCRenderer.prototype.focusLandmark = function (lm) {
    if (!lm) return;
    this.state.followTrolley = false;
    this.state.selectedLandmarkId = lm.id;
    this.state.selectedHouseId = null;
    this.state.selectedLot = null;
    const cam = lm.camera || {};
    let tEast = lm.east, tNorth = lm.north;
    if (lm.id === 'white-chapel' && this.state.currentYear >= 1979) {
      tEast = 11.4;
      tNorth = 23.6;
    }
    if (this.state.walkMode) {
      const spot = this._streetSpotInFrontOf({ east: tEast, north: tNorth, orient: 'S' }, 1.65);
      this.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.18 });
      return;
    }
    this.flyTo({
      targetEast: tEast,
      targetNorth: tNorth,
      yaw: cam.yaw !== undefined ? cam.yaw : this.camera.goalYaw,
      pitch: cam.pitch !== undefined ? cam.pitch : 0.44,
      distance: cam.distance !== undefined ? cam.distance : 34
    });
  };

  SLCRenderer.prototype._bindInteractions = function () {
    const self = this;
    const surface = this.labelCanvas;
    let dragging = false, dragButton = 0, lastX = 0, lastY = 0, movedDist = 0, prevTouches = [];

    surface.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    surface.addEventListener('mousedown', function (e) {
      dragging = true; dragButton = e.button; lastX = e.clientX; lastY = e.clientY; movedDist = 0;
      self.state.followTrolley = false;
    });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) { self._handleHover(e.clientX, e.clientY); return; }
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY; movedDist += Math.hypot(dx, dy);
      if (self.state.walkMode) {
        self.walker.goalYaw -= dx * 0.0046;
        self.walker.goalPitch = Math.max(-0.52, Math.min(0.75, self.walker.goalPitch + dy * 0.0042));
      } else if (dragButton === 2 || dragButton === 1 || e.shiftKey) {
        self._panByPixels(dx, dy);
      } else {
        self.camera.goalYaw -= dx * 0.0062;
        self.camera.goalPitch = Math.max(0.04, Math.min(1.38, self.camera.goalPitch + dy * 0.0055));
      }
    });
    window.addEventListener('mouseup', function (e) {
      if (!dragging) return;
      dragging = false;
      if (movedDist < 6 && dragButton === 0) self._handleClick(e.clientX, e.clientY);
    });
    surface.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (self.state.walkMode) {
        // Scroll wheel walks forward / backward along the street!
        const step = -e.deltaY * 0.0045;
        self._stepWalker(Math.sin(self.walker.yaw) * step, Math.cos(self.walker.yaw) * step);
      } else {
        self.camera.goalDistance = Math.max(1.5, Math.min(195, self.camera.goalDistance * Math.exp(e.deltaY * 0.0011)));
      }
    }, { passive: false });

    surface.addEventListener('touchstart', function (e) {
      self.state.followTrolley = false;
      if (e.touches.length > 1) movedDist = Infinity;
      if (e.touches.length === 1) { lastX = e.touches[0].clientX; lastY = e.touches[0].clientY; movedDist = 0; }
      prevTouches = Array.from(e.touches).map(function (t) { return { x: t.clientX, y: t.clientY }; });
    }, { passive: true });

    surface.addEventListener('touchmove', function (e) {
      e.preventDefault();
      if (e.touches.length === 1 && prevTouches.length === 1) {
        const dx = e.touches[0].clientX - prevTouches[0].x, dy = e.touches[0].clientY - prevTouches[0].y;
        lastX = e.touches[0].clientX; lastY = e.touches[0].clientY;
        movedDist += Math.hypot(dx, dy);
        if (self.state.walkMode) {
          self.walker.goalYaw -= dx * 0.0052;
          self.walker.goalPitch = Math.max(-0.52, Math.min(0.75, self.walker.goalPitch + dy * 0.0046));
        } else {
          self.camera.goalYaw -= dx * 0.0065;
          self.camera.goalPitch = Math.max(0.04, Math.min(1.38, self.camera.goalPitch + dy * 0.0058));
        }
      } else if (e.touches.length >= 2 && prevTouches.length >= 2) {
        const curMidX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5, curMidY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;
        const prevMidX = (prevTouches[0].x + prevTouches[1].x) * 0.5, prevMidY = (prevTouches[0].y + prevTouches[1].y) * 0.5;
        if (!self.state.walkMode) {
          self._panByPixels(curMidX - prevMidX, curMidY - prevMidY);
        }
        const curSpan = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        const prevSpan = Math.hypot(prevTouches[0].x - prevTouches[1].x, prevTouches[0].y - prevTouches[1].y);
        if (prevSpan > 8 && curSpan > 8) {
          if (self.state.walkMode) {
            const wStep = (curSpan - prevSpan) * 0.015;
            self._stepWalker(Math.sin(self.walker.yaw) * wStep, Math.cos(self.walker.yaw) * wStep);
          } else {
            self.camera.goalDistance = Math.max(1.5, Math.min(195, self.camera.goalDistance * (prevSpan / curSpan)));
          }
        }
      }
      prevTouches = Array.from(e.touches).map(function (t) { return { x: t.clientX, y: t.clientY }; });
    }, { passive: false });

    surface.addEventListener('touchcancel', function () { movedDist = Infinity; prevTouches = []; });
    surface.addEventListener('touchend', function (e) {
      if (e.cancelable) e.preventDefault(); // Suppress synthesized mouse clicks.
      if (e.touches.length === 0 && movedDist < 8) self._handleClick(lastX, lastY);
      prevTouches = Array.from(e.touches).map(function (t) { return { x: t.clientX, y: t.clientY }; });
    });

    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      self.keysDown[e.key.toLowerCase()] = true;
    });
    window.addEventListener('keyup', function (e) { self.keysDown[e.key.toLowerCase()] = false; });
  };

  SLCRenderer.prototype._panByPixels = function (dx, dy) {
    const cam = this.camera, scale = cam.distance * 0.00145;
    const cosY = Math.cos(cam.yaw), sinY = Math.sin(cam.yaw);
    cam.goalEast = Math.max(-16, Math.min(120, cam.goalEast - (cosY * dx + sinY * dy) * scale));
    cam.goalNorth = Math.max(-19, Math.min(96, cam.goalNorth - (sinY * dx - cosY * dy) * scale));
  };

  // True 3D Ray-vs-AABB Building Picker: click ANY 3D house, porch, turret, or monument at ANY zoom level!
  SLCRenderer.prototype._pickBuilding3D = function (localX, localY) {
    if ((!this.state.showBuildings && !this.customGlbBatch) || !this._lastRayFrame || !this.cssWidth || !this.cssHeight) return null;
    const rf = this._lastRayFrame;
    const eye = rf.eye, ctr = rf.center;

    let fx = ctr[0] - eye[0], fy = ctr[1] - eye[1], fz = ctr[2] - eye[2];
    const fLen = Math.hypot(fx, fy, fz) || 1;
    fx /= fLen; fy /= fLen; fz /= fLen;

    // right = normalize(fwd x worldUp(0,1,0)) = normalize(-fz, 0, fx)
    let rx = -fz, ry = 0, rz = fx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen; ry /= rLen; rz /= rLen;

    // camUp = right x fwd
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const ndcX = (localX / this.cssWidth) * 2.0 - 1.0;
    const ndcY = 1.0 - (localY / this.cssHeight) * 2.0;
    const tanHalf = Math.tan(rf.fovyRad * 0.5);
    const sx = ndcX * rf.aspect * tanHalf;
    const sy = ndcY * tanHalf;

    let dx = fx + rx * sx + ux * sy;
    let dy = fy + ry * sx + uy * sy;
    let dz = fz + rz * sx + uz * sy;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dx /= dLen; dy /= dLen; dz /= dLen;

    const invDx = Math.abs(dx) > 1e-7 ? 1.0 / dx : 1e7;
    const invDy = Math.abs(dy) > 1e-7 ? 1.0 / dy : 1e7;
    const invDz = Math.abs(dz) > 1e-7 ? 1.0 / dz : 1e7;

    const ox = eye[0], oy = eye[1], oz = eye[2];
    const yr = this.state.currentYear;
    const blds = this.worldData.buildings;
    let bestT = Infinity;
    let bestPart = null;

    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (yr < b.yearBuilt || yr > b.yearEnd) continue;

      const pad = 0.045;
      const hw = b.w * 0.5 + (b.overhang || 0) + pad;
      const hd = b.d * 0.5 + (b.overhang || 0) + pad;
      const minX = b.east - hw, maxX = b.east + hw;
      const minZ = -b.north - hd, maxZ = -b.north + hd;
      const minY = b.baseY + (b.yOffset || 0) - 0.04;
      const maxY = b.baseY + (b.yOffset || 0) + b.h + (b.roofH || 0) + pad;

      let t1 = (minX - ox) * invDx, t2 = (maxX - ox) * invDx;
      let tmin = t1 < t2 ? t1 : t2;
      let tmax = t1 > t2 ? t1 : t2;

      t1 = (minY - oy) * invDy; t2 = (maxY - oy) * invDy;
      if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
      else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
      if (tmin > tmax || tmax < 0.2) continue;

      t1 = (minZ - oz) * invDz; t2 = (maxZ - oz) * invDz;
      if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
      else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
      if (tmin > tmax || tmax < 0.2) continue;

      const tHit = tmin > 0.2 ? tmin : tmax;
      if (tHit < bestT) {
        bestT = tHit;
        bestPart = b;
      }
    }

    // Also test active 3D Street-View Book Photo Panels so clicking any 3D house facade photo selects its house!
    if (this.state.showStreetPhotos && this.photoAtlasReady && (this.state.walkMode || this.camera.distance < 92.0)) {
      const panels = this.photoPanels;
      for (let p = 0; p < panels.length; p++) {
        const pn = panels[p];
        if (yr < pn.yearBuilt) continue;
        let t1 = (pn.minX - ox) * invDx, t2 = (pn.maxX - ox) * invDx;
        let tmin = t1 < t2 ? t1 : t2;
        let tmax = t1 > t2 ? t1 : t2;
        t1 = (pn.minY - oy) * invDy; t2 = (pn.maxY - oy) * invDy;
        if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
        else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
        if (tmin > tmax || tmax < 0.15) continue;
        t1 = (pn.minZ - oz) * invDz; t2 = (pn.maxZ - oz) * invDz;
        if (t1 < t2) { if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2; }
        else { if (t2 > tmin) tmin = t2; if (t1 < tmax) tmax = t1; }
        if (tmin > tmax || tmax < 0.15) continue;
        const tHitP = tmin > 0.15 ? tmin : tmax;
        if (tHitP < bestT) {
          bestT = tHitP;
          bestPart = { houseId: pn.houseId };
        }
      }
    }

    if (!bestPart) return null;
    if (bestPart.houseId !== null && bestPart.houseId !== undefined && Geo.BOOK_HOUSES && Geo.BOOK_HOUSES[bestPart.houseId]) {
      return { kind: 'house', item: Geo.BOOK_HOUSES[bestPart.houseId] };
    }
    if (bestPart.landmarkId && Geo.LANDMARKS) {
      for (let k = 0; k < Geo.LANDMARKS.length; k++) {
        if (Geo.LANDMARKS[k].id === bestPart.landmarkId) {
          return { kind: 'landmark', item: Geo.LANDMARKS[k] };
        }
      }
    }
    if (bestPart.lotInfo) {
      return { kind: 'lot', item: bestPart.lotInfo };
    }
    return null;
  };

  SLCRenderer.prototype._pickPinAt = function (clientX, clientY) {
    const rect = this.labelCanvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null;

    // Priority 1: Active Walking Tour numbered stop pins
    let bestTour = null, bestTourDist = 19;
    for (let t = 0; t < this.screenTourPins.length; t++) {
      const tp = this.screenTourPins[t], d = Math.hypot(x - tp.x, y - tp.y);
      if (d < bestTourDist) { bestTourDist = d; bestTour = { kind: 'tourStop', tour: tp.tour, stopIdx: tp.stopIdx }; }
    }
    if (bestTour) return bestTour;

    // Priority 2: Direct click on visible 2D Landmark or House pin badges
    let bestPin = null, bestPinDist = 15;
    for (let i = 0; i < this.screenPins.length; i++) {
      const p = this.screenPins[i], d = Math.hypot(x - p.x, y - p.y);
      if (d < bestPinDist) { bestPinDist = d; bestPin = { kind: 'landmark', item: p.landmark }; }
    }
    for (let j = 0; j < this.screenHousePins.length; j++) {
      const hp = this.screenHousePins[j], d = Math.hypot(x - hp.x, y - hp.y);
      if (d < bestPinDist) { bestPinDist = d; bestPin = { kind: 'house', item: hp.house }; }
    }
    if (bestPin) return bestPin;

    // Priority 3: True 3D Raycast against ALL 3D houses, porches, turrets, apartments & monuments!
    return this._pickBuilding3D(x, y);
  };

  SLCRenderer.prototype._handleHover = function (clientX, clientY) {
    const rect = this.labelCanvas.getBoundingClientRect();
    const lx = clientX - rect.left, ly = clientY - rect.top;
    if (lx < 0 || ly < 0 || lx > rect.width || ly > rect.height) {
      this._hoverCursor = null;
      return;
    }
    const hit = this._pickPinAt(clientX, clientY);
    const nextLmId = hit && hit.kind === 'landmark' ? hit.item.id : null;
    const nextHouseId = hit && hit.kind === 'house' ? hit.item.id : null;
    const nextLot = hit && hit.kind === 'lot' ? hit.item : null;
    const nextTourIdx = hit && hit.kind === 'tourStop' ? hit.stopIdx : -1;

    if (hit) {
      let title = '', sub = '', photoHouseId = -1;
      if (hit.kind === 'house') {
        title = hit.item.addr + ' (' + hit.item.yr + ')';
        sub = hit.item.style + ' · Click for book photo & history';
        photoHouseId = hit.item.id;
      } else if (hit.kind === 'landmark') {
        title = hit.item.name;
        sub = 'Est. ' + hit.item.yearBuilt + ' · Click to visit';
      } else if (hit.kind === 'lot') {
        title = (hit.item.title || hit.item.addr) + ' (' + hit.item.yr + ')';
        sub = hit.item.style + ' · Click to inspect';
      } else if (hit.kind === 'tourStop') {
        const st = hit.tour.stops[hit.stopIdx];
        title = 'Tour Stop ' + (hit.stopIdx + 1) + ' · ' + st.addr;
        sub = st.title;
        if (st.house) photoHouseId = st.house.id;
      }
      this._hoverCursor = { x: lx, y: ly, title: title, sub: sub, kind: hit.kind, houseId: photoHouseId };
    } else {
      this._hoverCursor = null;
    }

    if (
      nextLmId !== this.state.hoveredLandmarkId ||
      nextHouseId !== this.state.hoveredHouseId ||
      nextLot !== this.state.hoveredLot ||
      nextTourIdx !== this.state.hoveredTourStopIdx
    ) {
      this.state.hoveredLandmarkId = nextLmId;
      this.state.hoveredHouseId = nextHouseId;
      this.state.hoveredLot = nextLot;
      this.state.hoveredTourStopIdx = nextTourIdx;
      this.labelCanvas.style.cursor = hit ? 'pointer' : 'grab';
    }
  };

  SLCRenderer.prototype._isInsideActiveWall = function (east, north) {
    const yr = this.state.currentYear;
    const blds = this.worldData.buildings;
    for (let i = 0; i < blds.length; i++) {
      const b = blds[i];
      if (!b.primary && !b.landmarkId) continue;
      if (yr < b.yearBuilt || yr > b.yearEnd) continue;
      if (Math.abs(east - b.east) < b.w * 0.5 + 0.08 && Math.abs(north - b.north) < b.d * 0.5 + 0.08) {
        return true;
      }
    }
    return false;
  };

  SLCRenderer.prototype._stepWalker = function (dEast, dNorth) {
    const nextE = Math.max(-18.5, Math.min(121.5, this.walker.goalEast + dEast));
    const nextN = Math.max(-20.5, Math.min(97.0, this.walker.goalNorth + dNorth));
    if (!this._isInsideActiveWall(nextE, nextN)) {
      this.walker.goalEast = nextE;
      this.walker.goalNorth = nextN;
    } else if (!this._isInsideActiveWall(nextE, this.walker.goalNorth)) {
      this.walker.goalEast = nextE;
    } else if (!this._isInsideActiveWall(this.walker.goalEast, nextN)) {
      this.walker.goalNorth = nextN;
    }
  };

  // Ray-march 3D street terrain so clicking on the street ahead in Walk Mode walks you right to that spot!
  SLCRenderer.prototype._pickGround3D = function (localX, localY) {
    if (!this._lastRayFrame || !this.cssWidth || !this.cssHeight) return null;
    const rf = this._lastRayFrame;
    const eye = rf.eye, ctr = rf.center;
    let fx = ctr[0] - eye[0], fy = ctr[1] - eye[1], fz = ctr[2] - eye[2];
    const fLen = Math.hypot(fx, fy, fz) || 1;
    fx /= fLen; fy /= fLen; fz /= fLen;
    let rx = -fz, ry = 0, rz = fx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen; ry /= rLen; rz /= rLen;
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const ndcX = (localX / this.cssWidth) * 2.0 - 1.0;
    const ndcY = 1.0 - (localY / this.cssHeight) * 2.0;
    const tanHalf = Math.tan(rf.fovyRad * 0.5);
    let dx = fx + rx * (ndcX * rf.aspect * tanHalf) + ux * (ndcY * tanHalf);
    let dy = fy + ry * (ndcX * rf.aspect * tanHalf) + uy * (ndcY * tanHalf);
    let dz = fz + rz * (ndcX * rf.aspect * tanHalf) + uz * (ndcY * tanHalf);
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dx /= dLen; dy /= dLen; dz /= dLen;

    let prevT = 0.25;
    for (let step = 1; step <= 44; step++) {
      const t = 0.25 + step * 0.48;
      const px = eye[0] + dx * t;
      const py = eye[1] + dy * t;
      const pz = eye[2] + dz * t;
      const e = px, n = -pz;
      if (e < -19 || e > 122 || n < -21 || n > 98) break;
      const ty = Geo.getTerrainY(e, n) + 0.05;
      if (py <= ty) {
        const midT = (prevT + t) * 0.5;
        return { east: eye[0] + dx * midT, north: -(eye[2] + dz * midT) };
      }
      prevT = t;
    }
    return null;
  };

  SLCRenderer.prototype._handleClick = function (clientX, clientY) {
    const hit = this._pickPinAt(clientX, clientY);
    if (!hit) {
      // In Walk Mode, clicking on open street pavement walks smoothly to that spot!
      if (this.state.walkMode) {
        const rect = this.labelCanvas.getBoundingClientRect();
        const gHit = this._pickGround3D(clientX - rect.left, clientY - rect.top);
        if (gHit && !this._isInsideActiveWall(gHit.east, gHit.north)) {
          this.walker.goalEast = gHit.east;
          this.walker.goalNorth = gHit.north;
        }
      }
      return;
    }
    if (hit.kind === 'tourStop') {
      this.focusTourStop(hit.tour, hit.stopIdx);
      if (typeof this.onSelectTourStop === 'function') this.onSelectTourStop(hit.tour, hit.stopIdx);
    } else if (hit.kind === 'landmark') {
      if (this.state.walkMode) {
        const lm = hit.item;
        const spot = this._streetSpotInFrontOf({ east: lm.east, north: lm.north, orient: 'S' }, 1.6);
        this.enterWalkMode({ east: spot.east, north: spot.north, yaw: spot.yaw, pitch: 0.20 });
      } else {
        this.focusLandmark(hit.item);
      }
      if (typeof this.onSelectLandmark === 'function') this.onSelectLandmark(hit.item);
    } else if (hit.kind === 'house') {
      // Always fly/walk right to the clicked house AND pop up its historical dossier!
      this.focusHouse(hit.item);
      if (typeof this.onSelectHouse === 'function') this.onSelectHouse(hit.item);
    } else if (hit.kind === 'lot') {
      this.focusLot(hit.item);
      if (typeof this.onSelectLot === 'function') this.onSelectLot(hit.item);
    }
  };

  SLCRenderer.prototype.setRenderQuality = function (qualityInt) {
    const q = Math.max(0, Math.min(2, qualityInt | 0));
    if (this.state.renderQuality !== q) {
      this.state.renderQuality = q;
      this.resize();
    }
  };

  SLCRenderer.prototype._ensurePostFbo = function (targetW, targetH) {
    const gl = this.gl;
    if (this.state.renderQuality <= 0) {
      this.postFboReady = false;
      return;
    }
    if (this.postFbo && this.postFboReady && this.postFboW === targetW && this.postFboH === targetH) {
      return;
    }
    if (this.postFbo) gl.deleteFramebuffer(this.postFbo);
    if (this.postColorTex) gl.deleteTexture(this.postColorTex);
    if (this.postDepthRb) gl.deleteRenderbuffer(this.postDepthRb);

    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    const rb  = gl.createRenderbuffer();

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, targetW, targetH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    // Strict WebGL 1.0 NPOT FBO texture parameters (CLAMP_TO_EDGE + LINEAR, no mipmaps)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, targetW, targetH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);

    if (status === gl.FRAMEBUFFER_COMPLETE) {
      this.postFbo = fbo;
      this.postColorTex = tex;
      this.postDepthRb = rb;
      this.postFboW = targetW;
      this.postFboH = targetH;
      this.postFboReady = true;
    } else {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(rb);
      this.postFbo = null;
      this.postColorTex = null;
      this.postDepthRb = null;
      this.postFboReady = false;
    }
  };

  SLCRenderer.prototype.resize = function () {
    const rect = this.glCanvas.parentElement.getBoundingClientRect();
    const nativeDpr = window.devicePixelRatio || 1;
    const w = Math.max(300, Math.floor(rect.width)), h = Math.max(260, Math.floor(rect.height));
    const q = this.state.renderQuality;

    // Canvas output DPR + Supersampled Offscreen Render Scale
    const outDpr = q >= 2 ? Math.min(2.5, Math.max(1.5, nativeDpr * 1.25)) :
                   q === 1 ? Math.min(2.0, Math.max(1.25, nativeDpr)) :
                             Math.min(1.5, nativeDpr);
    const maxSafeSide = Math.min(3840, this.maxRbSize || 4096);
    const maxScale = Math.min(1.0, maxSafeSide / Math.max(1, Math.max(w * outDpr, h * outDpr)));
    const effOutDpr = outDpr * maxScale;

    this.cssWidth = w;
    this.cssHeight = h;
    this.dpr = Math.min(nativeDpr, 2);
    this.glCanvas.width = Math.max(300, Math.floor(w * effOutDpr));
    this.glCanvas.height = Math.max(260, Math.floor(h * effOutDpr));
    this.labelCanvas.width = Math.floor(w * this.dpr);
    this.labelCanvas.height = Math.floor(h * this.dpr);
    if (this.ctx2d) {
      this.ctx2d.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in this.ctx2d) this.ctx2d.imageSmoothingQuality = 'high';
    }

    // Supersample FBO 1.28x above backbuffer in Ultra Photoreal mode (q == 2) for true SSAA anti-aliasing!
    const ssMul = q >= 2 ? 1.28 : 1.0;
    const fboScale = Math.min(ssMul, maxSafeSide / Math.max(1, Math.max(this.glCanvas.width, this.glCanvas.height)));
    const fboW = Math.max(300, Math.floor(this.glCanvas.width * fboScale));
    const fboH = Math.max(260, Math.floor(this.glCanvas.height * fboScale));
    this._ensurePostFbo(fboW, fboH);
  };

  SLCRenderer.prototype._drawObjectBuffer = function (vbo, count, isBuilding, riseDuration, batchKind) {
    if (count <= 0) return;
    const gl = this.gl, L = this.objectLocs, stride = 15 * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(L.aNormal); gl.vertexAttribPointer(L.aNormal, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(L.aColor); gl.vertexAttribPointer(L.aColor, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(L.aYearSpan); gl.vertexAttribPointer(L.aYearSpan, 2, gl.FLOAT, false, stride, 36);
    gl.enableVertexAttribArray(L.aBuildMeta); gl.vertexAttribPointer(L.aBuildMeta, 4, gl.FLOAT, false, stride, 44);
    gl.uniform1f(L.uIsBuilding, isBuilding ? 1.0 : 0.0);
    gl.uniform1f(L.uRiseDuration, riseDuration);
    gl.uniform1i(L.uBatchKind, batchKind !== undefined ? batchKind : 4);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  };

  SLCRenderer.prototype.renderFrame = function (nowMs) {
    if (this.state.showStreetPhotos && !this.photoAtlasTex) this._initPhotoAtlas();
    const gl = this.gl, cam = this.camera, timeSec = (nowMs - this.startTime) * 0.001;
    const dt = Math.min(0.08, Math.max(0.001, (nowMs - (this._prevFrameMs || nowMs)) * 0.001));
    this._prevFrameMs = nowMs;

    let eyeX, safeEyeY, eyeZ, lookX, lookY, lookZ;

    if (this.state.walkMode) {
      const w = this.walker;
      const fast = (this.keysDown['shift'] ? 2.25 : 1.0);
      const walkSpeed = 3.8 * fast * dt; // ~380 ft/sec brisk stroll (~2.6 blocks/10 sec, shift = 2.25x!)
      const turnSpeed = 1.65 * dt;

      let fwdIn = w.moveInput.fwd || 0;
      let strIn = w.moveInput.strafe || 0;
      let trnIn = w.moveInput.turn || 0;

      if (this.keysDown['w'] || this.keysDown['arrowup']) fwdIn += 1;
      if (this.keysDown['s'] || this.keysDown['arrowdown']) fwdIn -= 1;
      if (this.keysDown['a']) strIn -= 1;
      if (this.keysDown['d']) strIn += 1;
      if (this.keysDown['arrowleft'] || this.keysDown['q']) trnIn -= 1;
      if (this.keysDown['arrowright'] || this.keysDown['e']) trnIn += 1;

      if (trnIn !== 0) {
        w.goalYaw += trnIn * turnSpeed;
      }
      if (fwdIn !== 0 || strIn !== 0) {
        const fE = Math.sin(w.yaw), fN = Math.cos(w.yaw);
        const rE = Math.cos(w.yaw), rN = -Math.sin(w.yaw);
        this._stepWalker((fE * fwdIn + rE * strIn) * walkSpeed, (fN * fwdIn + rN * strIn) * walkSpeed);
      }

      const wDamp = 0.22;
      w.east += (w.goalEast - w.east) * wDamp;
      w.north += (w.goalNorth - w.north) * wDamp;
      w.yaw += (w.goalYaw - w.yaw) * wDamp;
      w.pitch += (w.goalPitch - w.pitch) * wDamp;

      // Keep aerial camera synced underneath walker
      cam.targetEast = cam.goalEast = w.east;
      cam.targetNorth = cam.goalNorth = w.north;

      eyeX = w.east;
      safeEyeY = Geo.getTerrainY(w.east, w.north) + w.eyeHeight;
      eyeZ = -w.north;

      const cosP = Math.cos(w.pitch);
      lookX = eyeX + Math.sin(w.yaw) * cosP * 4.0;
      lookY = safeEyeY + Math.sin(w.pitch) * 4.0;
      lookZ = eyeZ - Math.cos(w.yaw) * cosP * 4.0;

      if (typeof this.onWalkerUpdate === 'function') {
        this.onWalkerUpdate(w.east, w.north, w.yaw, this.state.currentYear);
      }
    } else {
      const keySpeed = Math.max(0.25, cam.distance * 0.012);
      if (this.keysDown['w'] || this.keysDown['arrowup']) this._panByPixels(0, keySpeed * 12);
      if (this.keysDown['s'] || this.keysDown['arrowdown']) this._panByPixels(0, -keySpeed * 12);
      if (this.keysDown['a'] || this.keysDown['arrowleft']) this._panByPixels(keySpeed * 12, 0);
      if (this.keysDown['d'] || this.keysDown['arrowright']) this._panByPixels(-keySpeed * 12, 0);
      if (this.keysDown['q']) cam.goalYaw -= 0.022;
      if (this.keysDown['e']) cam.goalYaw += 0.022;

      if (this.state.followTrolley && this.activeTrolleyMarkers && this.activeTrolleyMarkers.length > 0) {
        cam.goalEast = this.activeTrolleyMarkers[0].east;
        cam.goalNorth = this.activeTrolleyMarkers[0].north;
      }

      const damp = 0.15;
      cam.targetEast += (cam.goalEast - cam.targetEast) * damp;
      cam.targetNorth += (cam.goalNorth - cam.targetNorth) * damp;
      cam.yaw += (cam.goalYaw - cam.yaw) * damp;
      cam.pitch += (cam.goalPitch - cam.pitch) * damp;
      cam.distance += (cam.goalDistance - cam.distance) * damp;

      // Smoothly lower look-height & ground clearance as you zoom in to Porch level (distance ~ 2.0)!
      const lookLift = Math.max(0.21, Math.min(0.60, 0.21 + (cam.distance - 2.0) * 0.016));
      const minClear = Math.max(0.13, Math.min(1.50, 0.13 + (cam.distance - 2.0) * 0.042));

      const targetY = Geo.getTerrainY(cam.targetEast, cam.targetNorth) + lookLift;
      const horizDist = Math.cos(cam.pitch) * cam.distance;
      eyeX = cam.targetEast + Math.sin(cam.yaw) * horizDist;
      const eyeY = targetY + Math.sin(cam.pitch) * cam.distance;
      eyeZ = -cam.targetNorth + Math.cos(cam.yaw) * horizDist;
      const groundAtEye = Geo.getTerrainY(Math.max(-20, Math.min(124, eyeX)), Math.max(-22, Math.min(104, -eyeZ)));
      safeEyeY = Math.max(eyeY, groundAtEye + minClear);

      lookX = cam.targetEast;
      lookY = targetY;
      lookZ = -cam.targetNorth;
    }

    const aspect = this.glCanvas.width / Math.max(1, this.glCanvas.height);
    const fovyRad = (this.state.walkMode ? 52 : 42) * Math.PI / 180;
    const nearPlane = (this.state.walkMode || cam.distance < 12.0) ? 0.10 : 0.85;
    const farPlane = (this.state.walkMode || cam.distance < 12.0) ? 260.0 : 460.0;

    this._lastRayFrame = {
      eye: [eyeX, safeEyeY, eyeZ],
      center: [lookX, lookY, lookZ],
      aspect: aspect,
      fovyRad: fovyRad
    };
    const viewProj = mat4Multiply(
      mat4Perspective(fovyRad, aspect, nearPlane, farPlane),
      mat4LookAt([eyeX, safeEyeY, eyeZ], [lookX, lookY, lookZ], [0, 1, 0])
    );

    const atm = this.state.atmosphere;
    const shadingMode = this.state.shadingMode | 0;
    let clearCol, fogCol, skyCol, sunDir;

    if (atm === 0) {
      clearCol = [0.74, 0.85, 0.95];
      fogCol = [0.74, 0.84, 0.94];
      skyCol = [0.74, 0.85, 0.97];
      sunDir = [-0.52, 0.74, 0.42];
    } else if (atm === 1) {
      clearCol = [0.78, 0.48, 0.36];
      fogCol = [0.74, 0.46, 0.36];
      skyCol = [0.88, 0.63, 0.52];
      sunDir = [-0.82, 0.34, 0.46];
    } else {
      clearCol = [0.04, 0.06, 0.12];
      fogCol = [0.06, 0.09, 0.17];
      skyCol = [0.24, 0.33, 0.52];
      sunDir = [-0.45, 0.65, 0.58];
    }

    if (shadingMode === 1) {
      clearCol = [0.74, 0.77, 0.81];
      sunDir = [-0.52, 0.76, 0.39];
    } else if (shadingMode === 2) {
      clearCol = [0.19, 0.18, 0.17];
    } else if (shadingMode === 3) {
      clearCol = [0.04, 0.10, 0.19];
    }

    const usePostPass = this.postFboReady && this.postFbo && this.state.renderQuality >= 1;
    const sceneW = usePostPass ? this.postFboW : this.glCanvas.width;
    const sceneH = usePostPass ? this.postFboH : this.glCanvas.height;

    if (usePostPass) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.postFbo);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.viewport(0, 0, sceneW, sceneH);
    gl.clearColor(clearCol[0], clearCol[1], clearCol[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Render Physical 3D Atmospheric Sky Dome, Studio HDRI, Clay Studio, or Blueprint Backdrop!
    let cFx = lookX - eyeX, cFy = lookY - safeEyeY, cFz = lookZ - eyeZ;
    const cFLen = Math.hypot(cFx, cFy, cFz) || 1;
    cFx /= cFLen; cFy /= cFLen; cFz /= cFLen;
    let cRx = -cFz, cRy = 0, cRz = cFx;
    const cRLen = Math.hypot(cRx, cRy, cRz) || 1;
    cRx /= cRLen; cRy /= cRLen; cRz /= cRLen;
    const cUx = cRy * cFz - cRz * cFy, cUy = cRz * cFx - cRx * cFz, cUz = cRx * cFy - cRy * cFx;

    for (let attr = 0; attr < 6; attr++) gl.disableVertexAttribArray(attr);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    const SK = this.skyLocs;
    gl.uniform3f(SK.uCamFwd, cFx, cFy, cFz);
    gl.uniform3f(SK.uCamRight, cRx, cRy, cRz);
    gl.uniform3f(SK.uCamUp, cUx, cUy, cUz);
    gl.uniform1f(SK.uTanHalfFov, Math.tan(fovyRad * 0.5));
    gl.uniform1f(SK.uAspect, aspect);
    gl.uniform3fv(SK.uSunDir, sunDir);
    gl.uniform1i(SK.uAtmosphere, atm);
    gl.uniform1i(SK.uShadingMode, shadingMode);
    gl.uniform1f(SK.uTime, timeSec);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadVbo);
    gl.enableVertexAttribArray(SK.aQuad);
    gl.vertexAttribPointer(SK.aQuad, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // 2. Render Photorealistic Wasatch Terrain
    for (let attr = 0; attr < 6; attr++) gl.disableVertexAttribArray(attr);
    gl.useProgram(this.terrainProg);
    const TL = this.terrainLocs;
    gl.uniformMatrix4fv(TL.uViewProj, false, viewProj);
    gl.uniform1f(TL.uCurrentYear, this.state.currentYear);
    gl.uniform1f(TL.uShowContours, this.state.showContours ? 1.0 : 0.0);
    gl.uniform1f(TL.uShowPlatOverlay, this.state.showPlatOverlay ? 1.0 : 0.0);
    gl.uniform1i(TL.uAtmosphere, atm);
    gl.uniform1i(TL.uShadingMode, shadingMode);
    gl.uniform3fv(TL.uSunDir, sunDir);
    gl.uniform3fv(TL.uSkyColor, skyCol);
    gl.uniform3fv(TL.uFogColor, fogCol);
    gl.uniform3f(TL.uEyePos, eyeX, safeEyeY, eyeZ);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.enableVertexAttribArray(TL.aPos); gl.vertexAttribPointer(TL.aPos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(TL.aNormal); gl.vertexAttribPointer(TL.aNormal, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(TL.aMeta); gl.vertexAttribPointer(TL.aMeta, 3, gl.FLOAT, false, 36, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.drawElements(gl.TRIANGLES, this.terrainIndexCount, gl.UNSIGNED_SHORT, 0);

    // 3. Render Streets (with Blender-baked Asphalt/Concrete/Park-Strip Cross-Section), Water, Canal & Trolley Rails
    for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
    gl.useProgram(this.objectProg);
    const OL = this.objectLocs;
    gl.uniformMatrix4fv(OL.uViewProj, false, viewProj);
    gl.uniform1f(OL.uCurrentYear, this.state.currentYear);
    gl.uniform1i(OL.uColorMode, this.state.colorMode);
    gl.uniform1i(OL.uAtmosphere, atm);
    gl.uniform1i(OL.uShadingMode, shadingMode);
    gl.uniform3fv(OL.uSunDir, sunDir);
    gl.uniform3fv(OL.uSkyColor, skyCol);
    gl.uniform3fv(OL.uFogColor, fogCol);
    gl.uniform3f(OL.uEyePos, eyeX, safeEyeY, eyeZ);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.materialsAtlasTex);
    gl.uniform1i(OL.uMaterialsTex, 1);
    gl.uniform1f(OL.uMaterialsReady, this.materialsAtlasReady ? 1.0 : 0.0);

    gl.disable(gl.CULL_FACE);
    this._drawObjectBuffer(this.roadsBatch.vbo, this.roadsBatch.count, false, 1.2, 0);
    if (this.state.showWaterTransit) {
      this._drawObjectBuffer(this.infraBatch.vbo, this.infraBatch.count, false, 1.5, 1);
    }

    // 4. Render Soft Directional Sun Drop-Shadows, Contact AO & Dusk/Night Streetlamp Pools!
    if ((this.state.showBuildings || this.state.showTrees || this.customGlbBatch) && this.shadowVertexCount > 0) {
      for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
      gl.useProgram(this.shadowProg);
      const SH = this.shadowLocs;
      const shStrength = shadingMode === 1 ? 0.58 :
                         shadingMode === 2 ? 0.76 :
                         shadingMode === 3 ? 0.34 :
                         (atm === 2 ? 0.45 : atm === 1 ? 1.15 : 1.0);
      gl.uniformMatrix4fv(SH.uViewProj, false, viewProj);
      gl.uniform1f(SH.uCurrentYear, this.state.currentYear);
      gl.uniform3fv(SH.uSunDir, sunDir);
      gl.uniform3f(SH.uEyePos, eyeX, safeEyeY, eyeZ);
      gl.uniform1f(SH.uShadowStrength, shStrength);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);

      const shStride = 11 * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowVbo);
      gl.enableVertexAttribArray(SH.aAnchor); gl.vertexAttribPointer(SH.aAnchor, 3, gl.FLOAT, false, shStride, 0);
      gl.enableVertexAttribArray(SH.aCorner); gl.vertexAttribPointer(SH.aCorner, 3, gl.FLOAT, false, shStride, 12);
      gl.enableVertexAttribArray(SH.aShadowMeta); gl.vertexAttribPointer(SH.aShadowMeta, 3, gl.FLOAT, false, shStride, 24);
      gl.enableVertexAttribArray(SH.aSlope); gl.vertexAttribPointer(SH.aSlope, 2, gl.FLOAT, false, shStride, 36);
      gl.drawArrays(gl.TRIANGLES, 0, this.shadowVertexCount);

      if (shadingMode === 0 && atm >= 1 && this.lampPoolVbo && this.lampPoolVertexCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.uniform1f(SH.uShadowStrength, atm === 2 ? 1.0 : 0.48);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lampPoolVbo);
        gl.enableVertexAttribArray(SH.aAnchor); gl.vertexAttribPointer(SH.aAnchor, 3, gl.FLOAT, false, shStride, 0);
        gl.enableVertexAttribArray(SH.aCorner); gl.vertexAttribPointer(SH.aCorner, 3, gl.FLOAT, false, shStride, 12);
        gl.enableVertexAttribArray(SH.aShadowMeta); gl.vertexAttribPointer(SH.aShadowMeta, 3, gl.FLOAT, false, shStride, 24);
        gl.enableVertexAttribArray(SH.aSlope); gl.vertexAttribPointer(SH.aSlope, 2, gl.FLOAT, false, shStride, 36);
        gl.drawArrays(gl.TRIANGLES, 0, this.lampPoolVertexCount);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // Restore objectProg for buildings, custom .GLB meshes, and dynamic trolleys/markers
      for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
      gl.useProgram(this.objectProg);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.materialsAtlasTex);
      gl.uniform1i(OL.uMaterialsTex, 1);
      gl.uniform1f(OL.uMaterialsReady, this.materialsAtlasReady ? 1.0 : 0.0);
    }

    gl.enable(gl.CULL_FACE);

    if (this.state.showBuildings && !this.state.hideProceduralForGlb) {
      this._drawObjectBuffer(this.buildingsBatch.vbo, this.buildingsBatch.count, true, 2.4, 2);
    }
    if (this.customGlbBatch && this.customGlbBatch.vbo && this.customGlbBatch.count > 0) {
      gl.disable(gl.CULL_FACE);
      this._drawObjectBuffer(this.customGlbBatch.vbo, this.customGlbBatch.count, true, 0.2, 2);
      gl.enable(gl.CULL_FACE);
    }

    const dyn = this._buildDynamicFrame(timeSec);
    if (dyn.vertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicVbo);
      gl.bufferData(gl.ARRAY_BUFFER, dyn.array, gl.DYNAMIC_DRAW);
      this._drawObjectBuffer(this.dynamicVbo, dyn.vertexCount, false, 0.2, 4);
    }

    // Draw Flush 3D Architectural House Facade Photographs behind open 3D porches & under 3D roof eaves!
    if (
      this.state.showBuildings &&
      !this.state.hideProceduralForGlb &&
      this.state.showStreetPhotos &&
      this.photoAtlasReady &&
      this.photoVertexCount > 0 &&
      (this.state.walkMode || cam.distance < 92.0)
    ) {
      for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
      gl.useProgram(this.photoProg);
      const PL = this.photoLocs;
      const maxPhotoDist = this.state.walkMode ? 62.0 : 92.0;
      gl.uniformMatrix4fv(PL.uViewProj, false, viewProj);
      gl.uniform1f(PL.uCurrentYear, this.state.currentYear);
      gl.uniform3f(PL.uEyePos, eyeX, safeEyeY, eyeZ);
      gl.uniform1f(PL.uMaxDist, maxPhotoDist);
      gl.uniform1f(PL.uSelectedHouseId, this.state.selectedHouseId !== null ? this.state.selectedHouseId : -1.0);
      gl.uniform1i(PL.uAtmosphere, atm);
      gl.uniform1i(PL.uShadingMode, shadingMode);
      gl.uniform3fv(PL.uSunDir, sunDir);
      gl.uniform3fv(PL.uSkyColor, skyCol);
      gl.uniform3fv(PL.uFogColor, fogCol);
      gl.uniform2f(PL.uAtlasTexel, 1.0 / Math.max(1, this.atlasWidth), 1.0 / Math.max(1, this.atlasHeight));

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.photoAtlasTex);
      gl.uniform1i(PL.uPhotoTex, 0);

      const pStride = 15 * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.photoVbo);
      gl.enableVertexAttribArray(PL.aPos); gl.vertexAttribPointer(PL.aPos, 3, gl.FLOAT, false, pStride, 0);
      gl.enableVertexAttribArray(PL.aAtlasUV); gl.vertexAttribPointer(PL.aAtlasUV, 2, gl.FLOAT, false, pStride, 12);
      gl.enableVertexAttribArray(PL.aLocalUV); gl.vertexAttribPointer(PL.aLocalUV, 2, gl.FLOAT, false, pStride, 20);
      gl.enableVertexAttribArray(PL.aPhotoMeta); gl.vertexAttribPointer(PL.aPhotoMeta, 3, gl.FLOAT, false, pStride, 28);
      gl.enableVertexAttribArray(PL.aNormalXZ); gl.vertexAttribPointer(PL.aNormalXZ, 2, gl.FLOAT, false, pStride, 40);
      if (PL.aWallCol >= 0) {
        gl.enableVertexAttribArray(PL.aWallCol);
        gl.vertexAttribPointer(PL.aWallCol, 3, gl.FLOAT, false, pStride, 48);
      }
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.drawArrays(gl.TRIANGLES, 0, this.photoVertexCount);
    }

    // 5. Render Alpha-Cutout Blender 5.3 Botanical Trees (Furrowed Bark Trunks, Forked Limbs & Lacy Leaf-Spray Boughs!)
    if (this.state.showTrees) {
      if (this.foliageAtlasReady && this.botanicalTreesBatch && this.botanicalTreesBatch.count > 0) {
        for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
        gl.useProgram(this.treeProg);
        const TR = this.treeLocs;
        gl.uniformMatrix4fv(TR.uViewProj, false, viewProj);
        gl.uniform1f(TR.uCurrentYear, this.state.currentYear);
        gl.uniform1f(TR.uTime, timeSec);
        gl.uniform1i(TR.uAtmosphere, atm);
        gl.uniform1i(TR.uShadingMode, shadingMode);
        gl.uniform3fv(TR.uSunDir, sunDir);
        gl.uniform3fv(TR.uSkyColor, skyCol);
        gl.uniform3fv(TR.uFogColor, fogCol);
        gl.uniform3f(TR.uEyePos, eyeX, safeEyeY, eyeZ);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.foliageAtlasTex);
        gl.uniform1i(TR.uFoliageTex, 0);

        const trStride = 12 * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.botanicalTreesBatch.vbo);
        gl.enableVertexAttribArray(TR.aPos); gl.vertexAttribPointer(TR.aPos, 3, gl.FLOAT, false, trStride, 0);
        gl.enableVertexAttribArray(TR.aNormal); gl.vertexAttribPointer(TR.aNormal, 3, gl.FLOAT, false, trStride, 12);
        gl.enableVertexAttribArray(TR.aUV); gl.vertexAttribPointer(TR.aUV, 2, gl.FLOAT, false, trStride, 24);
        gl.enableVertexAttribArray(TR.aTreeMeta); gl.vertexAttribPointer(TR.aTreeMeta, 4, gl.FLOAT, false, trStride, 32);

        gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES, 0, this.botanicalTreesBatch.count);
        gl.enable(gl.CULL_FACE);
      } else {
        for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
        gl.useProgram(this.objectProg);
        this._drawObjectBuffer(this.treesBatch.vbo, this.treesBatch.count, false, 3.0, 3);
      }
    }

    // 6. Resolve Supersampled Scene FBO through Contrast-Adaptive Sharpening (CAS), Optical Sun Bloom & DSLR Film Grade!
    if (usePostPass) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
      for (let attr = 0; attr < 7; attr++) gl.disableVertexAttribArray(attr);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(this.postProg);

      const PO = this.postLocs;
      const q = this.state.renderQuality;
      const sharp = q >= 2 ? 0.42 : 0.24;
      const bloomAmt = shadingMode >= 2 ? 0.06 : (atm === 2 ? 0.28 : atm === 1 ? 0.14 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.postColorTex);
      gl.uniform1i(PO.uSceneTex, 0);
      gl.uniform2f(PO.uTexelSize, 1.0 / Math.max(1, sceneW), 1.0 / Math.max(1, sceneH));
      gl.uniform1f(PO.uSharpness, sharp);
      gl.uniform1f(PO.uBloomStrength, bloomAmt);
      gl.uniform1i(PO.uShadingMode, shadingMode);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadVbo);
      gl.enableVertexAttribArray(PO.aQuad);
      gl.vertexAttribPointer(PO.aQuad, 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    this._renderLabelsOverlay(viewProj);
  };

  SLCRenderer.prototype._drawHoverTooltip = function (ctx, w) {
    if (!this._hoverCursor) return;
    const hc = this._hoverCursor;
    const hoverImg = (hc.houseId !== undefined && hc.houseId >= 0) ? this.getBookPhotoImage(hc.houseId) : null;
    const hasThumb = !!(hoverImg && hoverImg.complete && hoverImg.naturalWidth > 0);
    const thumbW = hasThumb ? 68 : 0;
    const thumbH = hasThumb ? 51 : 0;

    ctx.save();
    ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
    const w1 = ctx.measureText(hc.title).width;
    ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
    const w2 = ctx.measureText(hc.sub).width;
    const textW = Math.max(w1, w2);
    const bw = textW + (hasThumb ? thumbW + 26 : 18);
    const bh2 = hasThumb ? 61 : 34;
    const tx = Math.max(8, Math.min(w - bw - 8, hc.x - bw * 0.5));
    const ty = Math.max(8, hc.y - bh2 - 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = hc.kind === 'house' ? '#f59e0b' : hc.kind === 'landmark' ? '#a855f7' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(tx, ty, bw, bh2, 7);
    else ctx.rect(tx, ty, bw, bh2);
    ctx.fill();
    ctx.stroke();

    let textLeft = tx + 9;
    if (hasThumb) {
      ctx.drawImage(hoverImg, tx + 6, ty + 5, thumbW, thumbH);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.0;
      ctx.strokeRect(tx + 6, ty + 5, thumbW, thumbH);
      textLeft = tx + thumbW + 14;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(hc.title, textLeft, ty + (hasThumb ? 21 : 11.5));
    ctx.fillStyle = hc.kind === 'house' ? '#fcd34d' : '#94a3b8';
    ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(hc.sub, textLeft, ty + (hasThumb ? 39 : 25));
    ctx.restore();
  };

  SLCRenderer.prototype._renderLabelsOverlay = function (viewProj) {
    const ctx = this.ctx2d, dpr = this.dpr || 1, w = this.cssWidth, h = this.cssHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.screenPins = [];
    this.screenHousePins = [];
    this.screenTourPins = [];
    if (!this.state.showLabels) {
      this._drawHoverTooltip(ctx, w);
      return;
    }

    const yr = this.state.currentYear;
    const sm = this.state.shadingMode | 0;
    const isDarkScene = (sm === 2 || sm === 3)
      ? true
      : (sm === 1)
        ? false
        : (this.state.atmosphere >= 1 || !document.documentElement.classList.contains('light'));

    const geoMarkers = [
      { text: 'SOUTH TEMPLE', east: 14.0, north: 0.0, minYr: 1847, kind: 'axis' },
      { text: 'MAIN ST (0 E)', east: 0.0, north: -11.2, minYr: 1847, kind: 'axis' },
      { text: 'STATE ST', east: 7.92, north: -11.2, minYr: 1847, kind: 'axis' },
      { text: yr < 1907 ? '1ST (FRUIT ST)' : '1ST AVE', east: 15.2, north: Geo.avenueNorth(1), minYr: 1857, kind: 'ave' },
      { text: yr < 1907 ? '3RD (BLUFF ST)' : '3RD AVE', east: 16.4, north: Geo.avenueNorth(3), minYr: 1857, kind: 'ave' },
      { text: '6TH AVE', east: 19.5, north: Geo.avenueNorth(6), minYr: 1869, kind: 'ave' },
      { text: '9TH AVE', east: 25.5, north: Geo.avenueNorth(9), minYr: 1882, kind: 'ave' },
      { text: '11TH AVE', east: 33.5, north: Geo.avenueNorth(11), minYr: 1890, kind: 'ave' },
      { text: '15TH AVE', east: 46.5, north: Geo.avenueNorth(15), minYr: 1954, kind: 'ave' },
      { text: '18TH AVE', east: 55.5, north: Geo.avenueNorth(18), minYr: 1960, kind: 'ave' },
      { text: 'A ST', east: Geo.letterEast(0), north: -0.9, minYr: 1857, kind: 'st' },
      { text: 'C ST', east: Geo.letterEast(2), north: -0.9, minYr: 1857, kind: 'st' },
      { text: 'E ST', east: Geo.letterEast(4), north: -0.9, minYr: 1857, kind: 'st' },
      { text: 'I ST', east: Geo.letterEast(8), north: -0.9, minYr: 1857, kind: 'st' },
      { text: 'N ST', east: Geo.letterEast(13), north: -0.9, minYr: 1862, kind: 'st' },
      { text: 'VIRGINIA ST', east: Geo.letterEast(21), north: -0.9, minYr: 1875, kind: 'st' },
      { text: 'CITY CREEK CANYON', east: Geo.canyonCenterEast(42), north: 42, minYr: 1847, kind: 'nature' },
      { text: 'AVENUES TWIN PEAKS · 6,289 ft', east: 90, north: 99, minYr: 1847, kind: 'nature' },
      { text: 'PLAT A · 10-ACRE BLOCKS', east: -8.0, north: -11.8, minYr: 1847, kind: 'plat' },
      { text: 'PLAT D · 2.5-ACRE BLOCKS', east: 49.0, north: 18.5, minYr: 1857, kind: 'plat' }
    ];

    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const checkOcclusion = this.state.walkMode || this.camera.distance < 48.0 || this.camera.pitch < 0.36;

    geoMarkers.forEach(function (m) {
      if (yr < m.minYr || (m.kind === 'plat' && !this.state.showPlatOverlay)) return;
      const y = Geo.getTerrainY(m.east, m.north) + (m.kind === 'nature' ? 0.9 : 0.35);
      const sp = projectToScreen(viewProj, m.east, y, -m.north, w, h);
      if (!sp || sp.x < 30 || sp.x > w - 30 || sp.y < 30 || sp.y > h - 30) return;
      if (sp.depth > 185 && m.kind !== 'nature' && m.kind !== 'plat') return;
      if (checkOcclusion && m.kind !== 'nature' && this._isWorldPointOccluded(m.east, y, -m.north, null, null)) return;

      ctx.save();
      ctx.globalAlpha = m.kind === 'plat' ? 0.95 : Math.max(0.35, Math.min(0.88, 1.35 - sp.depth / 180));
      const tw = ctx.measureText(m.text).width + 10;
      ctx.fillStyle = isDarkScene ? 'rgba(12, 18, 28, 0.66)' : 'rgba(255, 255, 255, 0.76)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(sp.x - tw * 0.5, sp.y - 9, tw, 18, 4);
      else ctx.rect(sp.x - tw * 0.5, sp.y - 9, tw, 18);
      ctx.fill();
      ctx.fillStyle = m.kind === 'nature' ? (isDarkScene ? '#86efac' : '#166534') : m.kind === 'plat' ? (isDarkScene ? '#fcd34d' : '#92400e') : (isDarkScene ? '#cbd5e1' : '#1e293b');
      ctx.fillText(m.text, sp.x, sp.y);
      ctx.restore();
    }, this);

    if (this.activeTrolleyMarkers && this.activeTrolleyMarkers.length > 0 && (this.state.walkMode || this.camera.distance < 62)) {
      this.activeTrolleyMarkers.forEach(function (tm) {
        const tsp = projectToScreen(viewProj, tm.east, tm.y, -tm.north, w, h);
        if (!tsp || tsp.depth > 64 || tsp.x < 24 || tsp.x > w - 24 || tsp.y < 24 || tsp.y > h - 24) return;
        if (checkOcclusion && this._isWorldPointOccluded(tm.east, tm.y, -tm.north, null, null)) return;
        ctx.save();
        ctx.font = '700 11px system-ui, -apple-system, sans-serif';
        const tw = ctx.measureText(tm.label).width + 14;
        ctx.fillStyle = 'rgba(20, 83, 45, 0.90)';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(tsp.x - tw * 0.5, tsp.y - 10, tw, 18, 5);
        else ctx.rect(tsp.x - tw * 0.5, tsp.y - 10, tw, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef9c3';
        ctx.fillText(tm.label, tsp.x, tsp.y - 1);
        ctx.restore();
      }, this);
    }

    if (this.state.beacon) {
      const b = this.state.beacon;
      const bsp = projectToScreen(viewProj, b.east, Geo.getTerrainY(b.east, b.north) + 2.85, -b.north, w, h);
      if (bsp) {
        ctx.save();
        ctx.font = '700 12px system-ui, -apple-system, sans-serif';
        const w1 = ctx.measureText(b.label).width;
        ctx.font = '500 12px system-ui, -apple-system, sans-serif';
        const w2 = ctx.measureText(b.sublabel).width;
        const boxW = Math.max(w1, w2) + 20, boxH = 38;
        ctx.fillStyle = 'rgba(8, 47, 73, 0.92)'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bsp.x - boxW * 0.5, bsp.y - boxH - 6, boxW, boxH, 8);
        else ctx.rect(bsp.x - boxW * 0.5, bsp.y - boxH - 6, boxW, boxH);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e0f2fe'; ctx.font = '700 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(b.label, bsp.x, bsp.y - boxH + 8);
        ctx.fillStyle = '#7dd3fc'; ctx.font = '500 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(b.sublabel, bsp.x, bsp.y - boxH + 25);
        ctx.restore();
      }
    }

    const activeLandmarks = [];
    for (let i = 0; i < Geo.LANDMARKS.length; i++) {
      const lm = Geo.LANDMARKS[i];
      if (yr < lm.yearBuilt) continue;
      if (lm.yearEnd && yr > lm.yearEnd + 5 && this.state.selectedLandmarkId !== lm.id) continue;
      // Dynamic relocation of 18th Ward / White Memorial Chapel pin after 1979 reconstruction!
      let lmEast = lm.east, lmNorth = lm.north;
      if (lm.id === 'white-chapel' && yr >= 1979) {
        lmEast = 11.4; lmNorth = 23.6;
      }
      const pinLift = lm.id === 'astra-downtown-skyline' ? 4.75 : lm.id === 'walker-center' ? 3.25 : lm.id === 'utah-state-capitol' ? 2.85 : lm.id === 'temple-square' ? 2.65 : lm.id === 'cathedral-madeleine' ? 2.35 : 1.35;
      const wy = Geo.getTerrainY(lmEast, lmNorth) + pinLift;
      const sp = projectToScreen(viewProj, lmEast, wy, -lmNorth, w, h);
      if (!sp || sp.x < 16 || sp.x > w - 16 || sp.y < 16 || sp.y > h - 16) continue;
      if (checkOcclusion && this._isWorldPointOccluded(lmEast, wy, -lmNorth, null, lm.id)) continue;
      activeLandmarks.push({ landmark: lm, x: sp.x, y: sp.y, depth: sp.depth });
    }

    activeLandmarks.sort(function (a, b) {
      const aPri = (a.landmark.id === this.state.selectedLandmarkId || a.landmark.id === this.state.hoveredLandmarkId) ? -1000 : a.depth;
      const bPri = (b.landmark.id === this.state.selectedLandmarkId || b.landmark.id === this.state.hoveredLandmarkId) ? -1000 : b.depth;
      return aPri - bPri;
    }.bind(this));

    const occupiedBoxes = [];
    activeLandmarks.forEach(function (item) {
      const isFocus = item.landmark.id === this.state.selectedLandmarkId || item.landmark.id === this.state.hoveredLandmarkId;
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      const labelW = ctx.measureText(item.landmark.name).width + 16;
      const box = { x0: item.x - labelW * 0.5, y0: item.y - 30, x1: item.x + labelW * 0.5, y1: item.y + 10 };
      let collides = false;
      if (!isFocus) {
        for (let k = 0; k < occupiedBoxes.length; k++) {
          const ob = occupiedBoxes[k];
          if (!(box.x1 < ob.x0 || box.x0 > ob.x1 || box.y1 < ob.y0 || box.y0 > ob.y1)) { collides = true; break; }
        }
      }
      item.showFullText = isFocus || (!collides && item.depth < 145 && occupiedBoxes.length < Math.max(2, Math.floor(w * h / 160000)) && box.x0 > 4 && box.x1 < w - 4 && box.y0 > 75 && box.y1 < h - 104);
      if (item.showFullText) occupiedBoxes.push(box);
    }, this);

    activeLandmarks.sort(function (a, b) { return b.depth - a.depth; });
    const catColors = { founding: '#f59e0b', sacred: '#a855f7', civic: '#3b82f6', infrastructure: '#06b6d4', medical: '#ef4444', park: '#22c55e', neighborhood: '#f97316' };

    activeLandmarks.forEach(function (item) {
      const lm = item.landmark, isSel = lm.id === this.state.selectedLandmarkId, isHov = lm.id === this.state.hoveredLandmarkId;
      const accent = catColors[lm.category] || '#f59e0b';
      this.screenPins.push({ x: item.x, y: item.y, landmark: lm });

      ctx.save();
      ctx.strokeStyle = isSel || isHov ? '#ffffff' : accent; ctx.lineWidth = isSel ? 2.2 : 1.3;
      ctx.beginPath(); ctx.moveTo(item.x, item.y); ctx.lineTo(item.x, item.y + 12); ctx.stroke();

      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(item.x, item.y, isSel ? 8.5 : isHov ? 7.5 : 5.8, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = isSel || isHov ? 2.4 : 1.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();

      if (item.showFullText) {
        ctx.font = (isSel || isHov ? '700 ' : '600 ') + '12px system-ui, -apple-system, sans-serif';
        const tw = ctx.measureText(lm.name).width + 16, pillY = item.y - 24;
        ctx.fillStyle = isSel ? 'rgba(15, 23, 42, 0.94)' : (isDarkScene ? 'rgba(15, 23, 42, 0.84)' : 'rgba(255, 255, 255, 0.92)');
        ctx.strokeStyle = isSel || isHov ? accent : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = isSel ? 1.8 : 1.0;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(item.x - tw * 0.5, pillY - 10, tw, 20, 6);
        else ctx.rect(item.x - tw * 0.5, pillY - 10, tw, 20);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = isSel ? '#ffffff' : (isDarkScene ? '#f8fafc' : '#0f172a');
        ctx.fillText(lm.name, item.x, pillY);
      }
      ctx.restore();
    }, this);

    // Render interactive pins & street-level address badges for LeSieur's 720 Documented Avenues Houses
    // (Occluded by foreground 3D houses so points never float in front of closer houses!)
    if (Geo.BOOK_HOUSES && (this.state.showHousePins || this.state.selectedHouseId !== null)) {
      const closeStreetView = this.state.walkMode || this.camera.distance < 12.0;
      const showNearby = this.state.showHousePins && !closeStreetView && (this.camera.distance < 78 || this.state.colorMode === 3);
      const maxDepth = this.state.colorMode === 3 ? 115 : 75;
      const visibleHouses = [];
      for (let i = 0; i < Geo.BOOK_HOUSES.length; i++) {
        const bh = Geo.BOOK_HOUSES[i];
        const isFocus = bh.id === this.state.selectedHouseId;
        if (!isFocus && !showNearby) continue;
        if (yr < bh.yr && !isFocus) continue;
        const pinH = 0.36 + (bh.stories || 1.5) * 0.21;
        const wy = Geo.getTerrainY(bh.east, bh.north) + pinH;
        const sp = projectToScreen(viewProj, bh.east, wy, -bh.north, w, h);
        if (!sp || sp.x < 12 || sp.x > w - 12 || sp.y < 12 || sp.y > h - 12) continue;
        if (!isFocus && sp.depth > maxDepth) continue;
        if (this._isWorldPointOccluded(bh.east, wy, -bh.north, bh.id, null)) continue;
        visibleHouses.push({ house: bh, x: sp.x, y: sp.y, depth: sp.depth, isFocus: isFocus });
      }

      visibleHouses.sort(function (a, b) {
        if (a.isFocus !== b.isFocus) return a.isFocus ? -1 : 1;
        return a.depth - b.depth;
      });

      let houseLabelsShown = 0;
      visibleHouses.forEach(function (vh) {
        if (vh.isFocus) {
          vh.showAddr = true;
          return;
        }
        if (vh.depth < 35 && houseLabelsShown < 16) {
          const shortAddr = vh.house.shortAddr || vh.house.addr;
          ctx.font = '600 11px system-ui, -apple-system, sans-serif';
          const lw = ctx.measureText(shortAddr).width + 12;
          const box = { x0: vh.x - lw * 0.5, y0: vh.y - 24, x1: vh.x + lw * 0.5, y1: vh.y + 6 };
          let hit = false;
          for (let k = 0; k < occupiedBoxes.length; k++) {
            const ob = occupiedBoxes[k];
            if (!(box.x1 < ob.x0 || box.x0 > ob.x1 || box.y1 < ob.y0 || box.y0 > ob.y1)) { hit = true; break; }
          }
          if (!hit) {
            vh.showAddr = true;
            occupiedBoxes.push(box);
            houseLabelsShown++;
          }
        }
      });

      visibleHouses.sort(function (a, b) { return b.depth - a.depth; });
      visibleHouses.forEach(function (vh) {
        const bh = vh.house;
        const isSel = bh.id === this.state.selectedHouseId;
        const isHov = bh.id === this.state.hoveredHouseId;
        this.screenHousePins.push({ x: vh.x, y: vh.y, house: bh });

        ctx.save();
        const r = isSel ? 7.2 : isHov ? 6.2 : vh.depth < 38 ? 4.4 : 3.4;
        ctx.fillStyle = isSel ? '#f59e0b' : isHov ? '#fbbf24' : '#d97706';
        ctx.globalAlpha = isSel || isHov ? 1.0 : Math.max(0.45, Math.min(0.90, 1.25 - vh.depth / 95));
        ctx.beginPath();
        ctx.arc(vh.x, vh.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = isSel || isHov ? 2.0 : 1.1;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        if (vh.showAddr) {
          const txt = isSel || isHov ? (bh.addr + ' · ' + bh.yr) : (bh.shortAddr || bh.addr);
          ctx.font = (isSel || isHov ? '700 11.5px ' : '600 10.5px ') + 'system-ui, -apple-system, sans-serif';
          const tw = ctx.measureText(txt).width + 12;
          const py = vh.y - (isSel || isHov ? 20 : 16);
          ctx.fillStyle = isSel ? 'rgba(120, 53, 15, 0.95)' : (isDarkScene ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 251, 235, 0.93)');
          ctx.strokeStyle = isSel || isHov ? '#fbbf24' : 'rgba(217, 119, 6, 0.55)';
          ctx.lineWidth = isSel ? 1.8 : 1.0;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(vh.x - tw * 0.5, py - 9, tw, 18, 5);
          else ctx.rect(vh.x - tw * 0.5, py - 9, tw, 18);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isSel ? '#fef3c7' : (isDarkScene ? '#fde68a' : '#78350f');
          ctx.fillText(txt, vh.x, py);
        }
        ctx.restore();
      }, this);
    }

    // Render Numbered Walking Tour Stop Pins (1..N) on top when a Walking Tour is active!
    if (this.state.activeTourId && this.state.showTourRoute && Geo.WALKING_TOURS) {
      let activeTour = null;
      for (let ti = 0; ti < Geo.WALKING_TOURS.length; ti++) {
        if (Geo.WALKING_TOURS[ti].id === this.state.activeTourId) {
          activeTour = Geo.WALKING_TOURS[ti];
          break;
        }
      }
      if (activeTour) {
        const projectedStops = [];
        for (let si = 0; si < activeTour.stops.length; si++) {
          const st = activeTour.stops[si];
          const lift = st.kind === 'landmark' ? 1.35 : (0.48 + ((st.house && st.house.stories) || 1.5) * 0.21);
          const wy = Geo.getTerrainY(st.east, st.north) + lift;
          const sp = projectToScreen(viewProj, st.east, wy, -st.north, w, h);
          if (!sp || sp.x < 14 || sp.x > w - 14 || sp.y < 14 || sp.y > h - 14) continue;
          if (checkOcclusion && this._isWorldPointOccluded(st.east, wy, -st.north, st.house ? st.house.id : null, st.landmark ? st.landmark.id : null)) continue;
          projectedStops.push({ stop: st, stopIdx: si, x: sp.x, y: sp.y, depth: sp.depth });
        }
        projectedStops.sort(function (a, b) { return b.depth - a.depth; });
        projectedStops.forEach(function (ps) {
          const isCur = ps.stopIdx === this.state.activeTourStopIdx;
          const isHov = ps.stopIdx === this.state.hoveredTourStopIdx;
          this.screenTourPins.push({ x: ps.x, y: ps.y, stopIdx: ps.stopIdx, tour: activeTour });

          ctx.save();
          // Vertical stem down to rooftop
          ctx.strokeStyle = isCur || isHov ? '#ffffff' : activeTour.hexColor;
          ctx.lineWidth = isCur ? 2.4 : 1.5;
          ctx.beginPath();
          ctx.moveTo(ps.x, ps.y);
          ctx.lineTo(ps.x, ps.y + 14);
          ctx.stroke();

          // Numbered circular stop badge
          const rad = isCur ? 12.5 : isHov ? 11.5 : 9.8;
          ctx.fillStyle = isCur ? '#0f172a' : activeTour.hexColor;
          ctx.beginPath();
          ctx.arc(ps.x, ps.y, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = isCur ? 2.6 : 1.8;
          ctx.strokeStyle = isCur ? activeTour.hexColor : '#ffffff';
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.font = '700 11px system-ui, -apple-system, sans-serif';
          ctx.fillText(String(ps.stopIdx + 1), ps.x, ps.y + 0.5);

          // Caption pill above active or hovered tour stop (or nearby non-overlapping stops)
          if (isCur || isHov || ps.depth < 42) {
            const cap = 'Stop ' + (ps.stopIdx + 1) + ' · ' + (ps.stop.house ? ps.stop.house.shortAddr : ps.stop.title);
            ctx.font = (isCur || isHov ? '700 11.5px ' : '600 10.5px ') + 'system-ui, -apple-system, sans-serif';
            const tw = ctx.measureText(cap).width + 14;
            const py = ps.y - rad - 13;
            ctx.fillStyle = isCur ? 'rgba(15, 23, 42, 0.95)' : (isDarkScene ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.94)');
            ctx.strokeStyle = activeTour.hexColor;
            ctx.lineWidth = isCur ? 2.0 : 1.2;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(ps.x - tw * 0.5, py - 9.5, tw, 19, 6);
            else ctx.rect(ps.x - tw * 0.5, py - 9.5, tw, 19);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isCur ? '#ffffff' : (isDarkScene ? '#f8fafc' : '#0f172a');
            ctx.fillText(cap, ps.x, py);
          }
          ctx.restore();
        }, this);
      }
    }

    // Selected Contextual Lot Badge + Floating Cursor Hover Tooltip!
    if (this.state.selectedLot) {
      const sl = this.state.selectedLot;
      const slLift = 0.45 + (sl.stories || 1.5) * 0.21;
      const slY = Geo.getTerrainY(sl.east, sl.north) + slLift;
      const lsp = projectToScreen(viewProj, sl.east, slY, -sl.north, w, h);
      if (lsp && lsp.x > 16 && lsp.x < w - 16 && lsp.y > 16 && lsp.y < h - 16 && !this._isWorldPointOccluded(sl.east, slY, -sl.north, null, null)) {
        ctx.save();
        const capTxt = (sl.title || sl.addr) + ' · ' + sl.yr;
        ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
        const tw = ctx.measureText(capTxt).width + 14;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(lsp.x - tw * 0.5, lsp.y - 26, tw, 19, 5);
        else ctx.rect(lsp.x - tw * 0.5, lsp.y - 26, tw, 19);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.fillText(capTxt, lsp.x, lsp.y - 16.5);
        ctx.restore();
      }
    }

    this._drawHoverTooltip(ctx, w);
  };

  global.SLCRenderer = SLCRenderer;
})(window);
