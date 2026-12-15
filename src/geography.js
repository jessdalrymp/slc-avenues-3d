// ============================================================================
// Salt Lake City & The Avenues (1847–2026) — Accurate 3D Architectural Dataset
// Coordinate System:
//   Origin (0, 0) = Brigham Young Meridian Marker (Main St & South Temple)
//   1 world unit = 100 feet (30.48 m)
//   +east  = East  (range: -20 to +124 => 250 West to ~1550 East / Fort Douglas)
//   +north = North (range: -22 to +104 => 300 South to Twin Peaks foothills)
// ============================================================================

(function (global) {
  'use strict';

  const WORLD_BOUNDS = {
    eastMin: -20,
    eastMax: 124,
    northMin: -22,
    northMax: 104
  };

  const BASE_ELEV_FT = 4290;
  const VERT_SCALE = 0.0138; // 100 ft vertical = 1.38 world units

  const PLAT_D_LETTERS = [
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K',
    'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'Virginia'
  ];

  // Exact 1857/1860 Plat D original tree names per LeSieur (p. 4 & p. 355 n.5)
  const HISTORIC_STREET_TREE_NAMES = [
    'Walnut', 'Chestnut', 'Pine', 'Spruce', 'Fir', 'Oak', 'Elm', 'Maple',
    'Locust', 'Ash', 'Beech', 'Cherry', 'Cedar', 'Birch', 'Hickory',
    'Larch', 'Box Elder', 'R (East Bench)', 'S (East Bench)', 'T (Butcherville)', 'U (Butcherville)', 'Virginia (V)'
  ];

  const HISTORIC_AVENUE_NAMES = {
    0: 'Brigham Street (South Temple)',
    1: 'Fruit Street (1st)',
    2: 'Garden Street (2nd)',
    3: 'Bluff Street (3rd)',
    4: 'Wall Street (4th)',
    5: 'Prospect Street (5th)',
    6: 'High Street (6th)',
    7: 'Mountain Street (7th)'
  };

  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function letterEast(idx) {
    return 18.0 + idx * 4.125;
  }

  function avenueNorth(aveIdx) {
    return aveIdx * 4.125;
  }

  function formatAvenueName(aveIdx, year) {
    if (aveIdx === 0) {
      return year && year < 1907 ? 'South Temple (Brigham St)' : 'South Temple';
    }
    const suffix = aveIdx === 1 ? 'st' : aveIdx === 2 ? 'nd' : aveIdx === 3 ? 'rd' : 'th';
    const modern = aveIdx + suffix + ' Avenue';
    if (year && year < 1885 && HISTORIC_AVENUE_NAMES[aveIdx]) {
      return modern + ' · ' + HISTORIC_AVENUE_NAMES[aveIdx];
    }
    if (year && year < 1907) {
      return aveIdx + suffix + ' North (Plat D)';
    }
    return modern;
  }

  function formatLetterName(idx, year) {
    const name = PLAT_D_LETTERS[idx];
    const modern = name === 'Virginia' ? 'Virginia Street' : name + ' Street';
    if (year && year < 1885 && HISTORIC_STREET_TREE_NAMES[idx]) {
      return modern + ' (' + HISTORIC_STREET_TREE_NAMES[idx] + ')';
    }
    return modern;
  }

  // Approximate street alignment from the two rows of county address points.
  const lowerCanyon = [[8,0],[8,11.5],[8.5,12.5],[10.35,15],[11.75,17.5],[11.65,20],[11.9,22.5],[12.4,25],[12.6,32],[13.5,37],[16,42]];
  function canyonRoadEast(n) {
    for (let i=1; i<lowerCanyon.length; i++) {
      const a=lowerCanyon[i-1], b=lowerCanyon[i];
      if (n<=b[1]) return lerp(a[0],b[0],(n-a[1])/(b[1]-a[1]));
    }
    return lerp(16,upperCanyonEast(n)+0.85,smoothstep(42,75,n));
  }
  function canyonCenterEast(north) {
    return canyonRoadEast(north) - lerp(2.35,0.85,smoothstep(25,55,north));
  }
  function upperCanyonEast(north) {
    if (north <= 2) {
      return 12.2 + (north - 2) * 0.22;
    }
    const n = north - 2;
    return (
      12.2 +
      0.16 * n +
      0.0039 * n * n -
      0.000013 * n * n * n +
      1.6 * Math.sin(n * 0.095)
    );
  }

  function canyonHalfWidth(north) {
    if (north < 1) return 2.4;
    return clamp(3.2 + north * 0.085, 3.2, 11.5);
  }

  function getElevationFeet(east, north) {
    let elev = 4324 + clamp(east + 16, 0, 145) * 1.42 + clamp(north, -22, 0) * 0.85;

    if (north > -2) {
      const lowerBluff = 48 * smoothstep(0, 7.5, north);
      const steadySlope = Math.max(0, north) * 8.15;
      const eastBenchBoost = smoothstep(14, 115, east) * smoothstep(-2, 28, north) * 115;
      elev += lowerBluff + steadySlope + eastBenchBoost;

      const shelfFlatten = -46 * Math.exp(-Math.pow((north - 77) / 6.5, 2)) * smoothstep(25, 65, east);
      elev += shelfFlatten;

      if (north > 70) {
        const fh = north - 70;
        const surge = Math.pow(fh, 1.58) * 3.85 * (0.65 + 0.55 * smoothstep(15, 95, east));
        const ridges =
          58 * Math.sin(east * 0.135 + north * 0.04) * smoothstep(72, 92, north) +
          34 * Math.cos(east * 0.24 - north * 0.09) * smoothstep(74, 96, north);
        elev += surge + ridges;
      }
    }

    const dPeakW = Math.hypot((east - 83) * 0.92, (north - 98.5) * 1.08);
    const dPeakE = Math.hypot((east - 98) * 0.90, (north - 99.5) * 1.08);
    elev += 440 * Math.exp(-(dPeakW * dPeakW) / 185);
    elev += 485 * Math.exp(-(dPeakE * dPeakE) / 205);

    const capMask =
      (1 - smoothstep(9.5, 15.0, east)) *
      smoothstep(-2, 16, east) *
      smoothstep(8.5, 17.5, north) *
      (1 - smoothstep(35, 48, north));
    const capTarget = 4536 + (north - 24) * 1.6;
    elev = lerp(elev, Math.max(elev, capTarget), capMask * 0.85);

    const dEnsign = Math.hypot((east - 3.5) * 0.88, (north - 74.0) * 0.85);
    const ensignRidge =
      235 *
      Math.exp(-Math.pow((east - 4.8) / 11.5, 2)) *
      smoothstep(28, 58, north) *
      (1 - smoothstep(78, 98, north));
    elev += ensignRidge + 490 * Math.exp(-(dEnsign * dEnsign) / 145);

    if (north > 0.5) {
      const cEast = canyonCenterEast(north);
      const halfW = canyonHalfWidth(north);
      const dist = Math.abs(east - cEast);
      if (dist < halfW * 2.4) {
        const creekBedFt = 4338 + Math.max(0, north - 1) * 7.65;
        const profile = Math.exp(-Math.pow(dist / (halfW * 0.82), 2.15));
        const canyonInfluence = smoothstep(0.5, 6.5, north) * profile;
        if (elev > creekBedFt) {
          elev = lerp(elev, creekBedFt, canyonInfluence * 0.93);
        }
      }
    }

    const dryGulchDist = Math.abs(east - (107 + (north - 35) * 0.16));
    if (north > 34 && dryGulchDist < 9) {
      elev -= 52 * Math.exp(-Math.pow(dryGulchDist / 4.2, 2)) * smoothstep(34, 54, north);
    }

    return elev;
  }

  function getTerrainY(east, north) {
    return (getElevationFeet(east, north) - BASE_ELEV_FT) * VERT_SCALE;
  }

  function getSlopePercent(east, north) {
    const step = 0.5;
    const dzDe = (getElevationFeet(east + step, north) - getElevationFeet(east - step, north)) / (2 * step * 100);
    const dzDn = (getElevationFeet(east, north + step) - getElevationFeet(east, north - step)) / (2 * step * 100);
    return Math.hypot(dzDe, dzDn) * 100;
  }

  function isInsideCemetery(east, north) {
    if (east >= 71.8 && east <= 100.3 && north >= 16.7 && north <= 45.2) {
      if (east <= 79.7 && north >= 28.9 && north <= 37.2) return false;
      return true;
    }
    return false;
  }

  function isInsidePark(east, north) {
    if (east >= 67.6 && east <= 79.7 && north >= 28.9 && north <= 37.1) return 'lindsey';
    if (north >= 9.0 && north <= 34.0 && Math.abs(east - canyonCenterEast(north)) < 2.9) return 'memoryGrove';
    if (east >= 51.2 && east <= 59.1 && north >= 45.5 && north <= 49.4) return 'eleventhAve';
    if (east >= 100.4 && east <= 104.6 && north >= 0.2 && north <= 4.0) return 'reservoir';
    if (east >= 105.0 && east <= 114.5 && north >= 39.5 && north <= 48.5) return 'popperton';
    if (east >= 4.5 && east <= 11.3 && north >= 21.5 && north <= 30.5) return 'capitol';
    return null;
  }

  function isInsideCanyon(east, north) {
    if (north < 3.0) return false;
    return Math.abs(east - canyonCenterEast(north)) < canyonHalfWidth(north) * 0.92;
  }

  function isBuildableAvenuesPoint(east, north, aveIdx) {
    const minSafeEast = canyonCenterEast(north) + canyonHalfWidth(north) * 0.98 + 1.1;
    if (east < minSafeEast) return false;
    if (aveIdx <= 11) return east >= 17.5 && east <= 104.5;
    const shrink = (aveIdx - 11) * 1.45;
    const westEdge = Math.max(minSafeEast, 41.0 + shrink * 0.85);
    const eastEdge = 82.5 - shrink * 0.95;
    return east >= westEdge && east <= eastEdge;
  }

  // ==========================================================================
  // 8 Curated Historical Eras (1847 -> 2026)
  // ==========================================================================
  const HISTORICAL_ERAS = [
    {
      id: 'founding',
      startYear: 1847,
      endYear: 1852,
      defaultYear: 1849,
      shortLabel: '1847 · Founding',
      title: 'Pioneer Arrival & The Plat of Zion',
      subtitle: '1847–1852 · Meridian Marker, City Creek Irrigation & The Dry Bench',
      populationEst: '~1,800',
      avenuesHomesEst: '0 (Unplatted Bench)',
      narrative:
        'In July 1847, pioneers climbed Ensign Peak to survey the Salt Lake Valley, dammed City Creek to irrigate their first crops, and staked the city grid from the Meridian Marker at South Temple & Main Street. Downtown Plat A used giant 10-acre blocks and 132-foot streets, while the steep, waterless hillside to the northeast remained the sagebrush "Dry Bench," save for the hilltop City Cemetery established in 1848.',
      highlights: [
        'July 26, 1847: Survey from 5,415-ft Ensign Peak aligns Temple Square & Meridian Marker (0,0)',
        'Plat A establishes 10-acre blocks (660 ft) & 132-ft streets wide enough to turn an ox team',
        '1848–1849: Salt Lake City Cemetery founded high on the northeast bench'
      ],
      camera: { targetEast: 16, targetNorth: 12, yaw: -0.45, pitch: 0.58, distance: 108 }
    },
    {
      id: 'plat-d',
      startYear: 1853,
      endYear: 1869,
      defaultYear: 1863,
      shortLabel: '1857 · Plat D',
      title: 'Plat D Survey & Brigham Young’s Wall',
      subtitle: '1853–1869 · Breaking the 10-Acre Grid for Artisans on the Hillside',
      populationEst: '~12,000',
      avenuesHomesEst: '~65 Pioneer Cottages',
      narrative:
        'Needing compact home lots near downtown for tradesmen, masons, and artisans, surveyors recorded Plat D in 1857 (legalized 1860)—deliberately breaking from the 10-acre Plat of Zion into quarter-sized 2.5-acre blocks (330 ft) and 82.5-foot streets initially named after trees (Walnut, Chestnut, Pine). Early adobe hall-and-parlor cottages hugged 1st–3rd Avenues behind the 1853 Adobe Wall because water had to be hauled uphill.',
      highlights: [
        '1853–1856: Temple groundbreaking, Beehive House, Lion House & 4th Ave / N St Adobe Wall',
        '1857–1860: Plat D carves 2.5-acre blocks—four Avenues blocks fit inside one Downtown block',
        '1862 & 1867: Fort Douglas overlooks the east bench; domed Tabernacle rises on Temple Square'
      ],
      camera: { targetEast: 36, targetNorth: 11, yaw: -0.35, pitch: 0.62, distance: 86 }
    },
    {
      id: 'water-boom',
      startYear: 1870,
      endYear: 1888,
      defaultYear: 1884,
      shortLabel: '1880 · Canal',
      title: 'The 6th Avenue Canal & Victorian Awakening',
      subtitle: '1870–1888 · Diverting City Creek Unlocks the Dry Bench',
      populationEst: '~38,000',
      avenuesHomesEst: '~480 Victorian Homes',
      narrative:
        'For two decades, lack of water beyond the early 4th Avenue Twentieth Ward Ditch kept the upper bench barren. In 1880–1884, citizens’ protests led the city to lay 12,000 feet of City Creek pipeline and canal along 6th Avenue to the City Cemetery. Orchards and brickyards flourished, Robert Anderson built his 3-story circular stone observation tower at 6th Ave & A Street (1884), and mule-drawn streetcars began climbing E Street to 3rd Avenue.',
      highlights: [
        '1872–1884: Mule-drawn trolley climbs E St to 3rd Ave; 12,000-ft 6th Ave water main reaches Cemetery',
        '1883–1884: 18th Ward Gothic Chapel on A St & Anderson’s Stone Observation Tower at 6th Ave & A St',
        'Second Empire mansards, Italianate brick homes, and Queen Anne turrets rise across Lower Avenues'
      ],
      camera: { targetEast: 42, targetNorth: 20, yaw: -0.42, pitch: 0.54, distance: 78 }
    },
    {
      id: 'streetcars',
      startYear: 1889,
      endYear: 1909,
      defaultYear: 1909,
      shortLabel: '1890s · Trolleys',
      title: 'Electric Streetcars & Grand Monuments',
      subtitle: '1889–1909 · Trolley Lines, Mansion Row, LDS Hospital & Twin C-Street Spires',
      populationEst: '~92,000',
      avenuesHomesEst: '~1,450 Homes',
      narrative:
        'Electric streetcars began climbing E Street to 3rd Avenue and B Street to 6th Avenue in 1889. Mining fortunes lined South Temple and Capitol Hill with the Alta Club (1898), McCune Mansion (1901), and Kearns Governor’s Mansion (1902). At C Street & South Temple, red-sandstone First Presbyterian Church (1905) and the twin-spired Cathedral of the Madeleine (1909) framed the gateway to the newly renamed "Avenues" (1907).',
      highlights: [
        '1889–1906: Electric streetcars engineer wide, level boulevards along 3rd, 6th, and 9th Avenues',
        '1901–1905: McCune Mansion, Kearns Mansion, 27th Ward, First Presbyterian & LDS Hospital',
        '1907 & 1909: Official "Avenues" street naming; Cathedral of the Madeleine dedicated'
      ],
      camera: { targetEast: 30, targetNorth: 11, yaw: -0.42, pitch: 0.44, distance: 66 }
    },
    {
      id: 'capitol-craftsman',
      startYear: 1910,
      endYear: 1939,
      defaultYear: 1928,
      shortLabel: '1916 · Capitol',
      title: 'Capitol Crown, Early Skyscrapers & Craftsman Boom',
      subtitle: '1910–1939 · Utah State Capitol, Hotel Utah, Walker Center & Bungalows',
      populationEst: '~145,000',
      avenuesHomesEst: '~2,650 Homes & Walk-Ups',
      narrative:
        'Downtown gained its classic early skyline with Hotel Utah (1911) and the 16-story Walker Center (1912), while Kletting’s copper-domed Utah State Capitol (1916) crowned Capitol Hill across Memory Grove. In The Avenues, U-shaped brick courtyard apartments like the Hillcrest (1916), the 20th Ward Chapel (1924), Masonic Temple (1927), and hundreds of broad-eaved Craftsman bungalows and American Foursquares completed Plat D up to 11th Avenue.',
      highlights: [
        '1911–1916: Hotel Utah, Walker Center, Ladies Literary Club, Hillcrest Apts & State Capitol',
        '1920–1927: Memory Grove WWI Pagoda, 20th Ward Colonial Steeple & Masonic Temple on S. Temple',
        'Deep-porched Craftsman bungalows, Foursquares & Tudor cottages fill 6th–11th Avenues'
      ],
      camera: { targetEast: 26, targetNorth: 18, yaw: 0.30, pitch: 0.46, distance: 84 }
    },
    {
      id: 'postwar',
      startYear: 1940,
      endYear: 1977,
      defaultYear: 1973,
      shortLabel: '1960 · Foothills',
      title: 'Automobile Shift & Upper Foothill Climb',
      subtitle: '1940–1977 · 12th–18th Avenues, Shriners Hospital & Church Office Tower',
      populationEst: '~185,000',
      avenuesHomesEst: '~3,350 Homes & Apts',
      narrative:
        'Buses and automobiles replaced the streetcars in the 1940s. L-shaped mid-century ranch homes with attached garages climbed the northern spurs from 12th to 18th Avenues (Terrace Hills) above Ensign Elementary, while Shriners Hospital opened at 11th & Virginia and the 28-story Church Office Building (1972) transformed the downtown skyline. The 1973 demolition of the 18th Ward Chapel galvanized residents to save historic Avenues architecture.',
      highlights: [
        '1951–1970: Shriners Hospital, Ensign Elementary & L-plan ranch homes on 12th–18th Avenues',
        '1972: 420-foot Church Office Building & KeyBank Tower usher in modern high-rise Salt Lake',
        '1960s–1973: Lower Avenues teardowns & 18th Ward loss spark the Historic District movement'
      ],
      camera: { targetEast: 52, targetNorth: 36, yaw: -0.46, pitch: 0.51, distance: 96 }
    },
    {
      id: 'preservation',
      startYear: 1978,
      endYear: 1999,
      defaultYear: 1998,
      shortLabel: '1978 · Historic',
      title: 'Historic District, White Chapel & Modern Skyline',
      subtitle: '1978–1999 · National Register Protection, Wells Fargo Crown & Shoreline Trail',
      populationEst: '~178,000',
      avenuesHomesEst: '~3,550 Restored Homes',
      narrative:
        'In 1978, nearly 100 square blocks won National Register protection as the Avenues Historic District, and the salvaged 18th Ward rose anew as White Memorial Chapel beside the Capitol (1979). Along the 5,180-foot Ice Age bench of Lake Bonneville, hikers gained the Bonneville Shoreline Trail, while One Utah Center (1991) and the gable-crowned Wells Fargo Center (1998) punctuated the downtown view.',
      highlights: [
        '1978–1979: Avenues Historic District designated; White Memorial Chapel rebuilt near Capitol',
        '1991–1998: Copper-topped One Utah Center & 422-ft Wells Fargo Center rise along Main Street',
        '1990s: Bonneville Shoreline Trail & Madeleine Choir School campus enrich the neighborhood'
      ],
      camera: { targetEast: 44, targetNorth: 24, yaw: -0.40, pitch: 0.49, distance: 106 }
    },
    {
      id: 'today',
      startYear: 2000,
      endYear: 2026,
      defaultYear: 2026,
      shortLabel: '2026 · Today',
      title: 'Modern Living Heritage & 21st-Century Skyline',
      subtitle: '2000–2026 · Restored Victorian Amphitheater Overlooking a Soaring Downtown',
      populationEst: '~215,000',
      avenuesHomesEst: '~3,740 Structures',
      narrative:
        'Today The Avenues forms an unmistakable historic hillside tapestry of restored Queen Anne turrets, Craftsman porches, and century-old elms and maples—looking directly out over the terraced Conference Center (2000), City Creek Center skybridge (2012), 111 Main (2016), 95 State (2021), and Utah’s tallest skyscraper, the 450-foot Astra Tower (2024), framed by Ensign Peak and the 6,289-foot Avenues Twin Peaks.',
      highlights: [
        '2000–2012: Terraced Conference Center, Capitol seismic restoration & City Creek skybridge',
        '2016–2024: 111 Main, 95 State & 41-story Astra Tower (450 ft) reshape the downtown skyline',
        'Vibrant Avenues community hubs at 1st & I, 3rd & E, 6th & E, and protected foothill trails'
      ],
      camera: { targetEast: 42, targetNorth: 22, yaw: -0.44, pitch: 0.48, distance: 110 }
    }
  ];

  // ==========================================================================
  // 29 Accurate Historical Landmarks
  // ==========================================================================
  const LANDMARKS = [
    {
      id: 'meridian',
      name: 'Brigham Young Meridian Marker (0, 0)',
      yearBuilt: 1847,
      category: 'founding',
      east: 0.2,
      north: -0.2,
      address: 'Main Street & South Temple (SE Corner of Temple Square)',
      style: '1847 Survey Baseline Stone & Bronze Telescope Monument',
      summary: 'Exact origin (0 East, 0 North) of Salt Lake City’s street grid, staked by Orson Pratt and Brigham Young in July 1847.',
      camera: { yaw: -0.4, pitch: 0.50, distance: 30 }
    },
    {
      id: 'ensign-peak',
      name: 'Ensign Peak (5,415 ft)',
      yearBuilt: 1847,
      category: 'founding',
      east: 3.5,
      north: 74.0,
      address: 'North Foothills above Capitol Hill',
      style: 'Historic Survey Promontory & Stone Monument',
      summary: 'Climbed July 26, 1847—two days after pioneer arrival—to survey the Great Salt Lake valley and align Temple Square and the city grid below.',
      camera: { yaw: 0.28, pitch: 0.44, distance: 54 }
    },
    {
      id: 'city-creek-diversion',
      name: 'City Creek Pioneer Diversion',
      yearBuilt: 1847,
      category: 'infrastructure',
      east: 11.8,
      north: 4.5,
      address: 'Mouth of City Creek Canyon',
      style: '1847 Gravity Irrigation Dam & Valley Ditches',
      summary: 'Dammed July 23, 1847 to flood-irrigate hard valley soil for pioneer crops, launching modern community irrigation in the American West.',
      camera: { yaw: -0.32, pitch: 0.52, distance: 36 }
    },
    {
      id: 'city-cemetery',
      name: 'Salt Lake City Cemetery',
      yearBuilt: 1848,
      category: 'park',
      east: 85.0,
      north: 29.0,
      address: '200 N Street (N–U St, 4th–11th Ave)',
      style: '150-Acre Victorian Rural Garden Cemetery',
      summary: 'Begun with a family burial in 1848 and surveyed in 1849, spanning over 9 miles of internal lanes across the upper eastern Avenues bench.',
      camera: { yaw: -0.48, pitch: 0.54, distance: 52 }
    },
    {
      id: 'pioneer-wall',
      name: 'Brigham Young’s 1853 Adobe Wall',
      yearBuilt: 1853,
      yearEnd: 1888,
      category: 'infrastructure',
      east: 52.0,
      north: 16.5,
      address: '4th Avenue (originally Wall Street) & N Street',
      style: 'Earthen Mud-Mortar & Cobble Rampart',
      summary: 'Constructed in 1853–1854 as an immigrant public-works fortification; 4th Avenue bore the name "Wall Street" for decades in its memory.',
      camera: { yaw: -0.35, pitch: 0.55, distance: 42 }
    },
    {
      id: 'temple-square',
      name: 'Temple Square (Temple, Tabernacle & Assembly Hall)',
      yearBuilt: 1853,
      category: 'sacred',
      east: -3.96,
      north: 3.96,
      address: '50 N West Temple (Plat A Centerpiece)',
      style: '6-Spired Granite Temple (1893), Domed Tabernacle (1867) & Gothic Assembly Hall (1882)',
      summary: 'Features the 210-foot granite Salt Lake Temple built over 40 years (1853–1893), the oval turtle-domed Tabernacle, and rough-granite Assembly Hall.',
      camera: { yaw: -0.48, pitch: 0.44, distance: 36 }
    },
    {
      id: 'beehive-eagle-gate',
      name: 'Beehive House, Lion House & Eagle Gate',
      yearBuilt: 1854,
      category: 'founding',
      east: 6.45,
      north: 1.35,
      address: '63–67 E South Temple & State Street',
      style: 'Greek Revival & Gothic-Dormer Adobe Mansions + 1859 Street Arch',
      summary: 'Truman O. Angell’s 1854 cupola-topped Beehive House and multi-gabled 1856 Lion House sit beside Eagle Gate spanning State Street.',
      camera: { yaw: -0.32, pitch: 0.42, distance: 28 }
    },
    {
      id: 'plat-d-origin',
      name: 'Plat D Gateway (1st Ave & A Street)',
      yearBuilt: 1857,
      category: 'neighborhood',
      east: 18.0,
      north: 4.125,
      address: '1st Avenue & A Street (Hillcrest Rim)',
      style: '1857 Compact 2.5-Acre Hillside Grid & 1916 Hillcrest Court',
      summary: 'Where 10-acre downtown blocks shift abruptly into 330-foot artisan blocks climbing the Dry Bench; anchored by the U-shaped 1916 Hillcrest Apartments.',
      camera: { yaw: -0.3, pitch: 0.50, distance: 34 }
    },
    {
      id: 'fort-douglas',
      name: 'Fort Douglas Historic Post',
      yearBuilt: 1862,
      category: 'civic',
      east: 117.5,
      north: 18.0,
      address: 'East Bench beyond Virginia Street',
      style: '1862–1876 Red-Sandstone U.S. Army Garrison & Parade Ground',
      summary: 'Established in October 1862 high on the east bench overlooking the city and later served as the eastern terminus of the 3rd Avenue trolley.',
      camera: { yaw: 0.55, pitch: 0.48, distance: 44 }
    },
    {
      id: 'barton-house',
      name: 'William Bell Barton House (Oldest Home)',
      yearBuilt: 1865,
      category: 'founding',
      east: 21.285,
      north: 13.357,
      address: '157 B Street',
      style: '1865 Pioneer Gothic Revival Cross-Gable on Temple Granite Foundation',
      summary: 'Oldest documented surviving home in The Avenues, built in 1865 by merchant William Bell Barton upon cut granite blocks hauled from the Salt Lake Temple quarry.',
      camera: { yaw: 1.26, pitch: 0.38, distance: 20 }
    },
    {
      id: 'sixth-ave-canal',
      name: '1880–1884 6th Avenue Pipeline & Canal',
      yearBuilt: 1880,
      category: 'infrastructure',
      east: 38.5,
      north: 24.75,
      address: '6th Avenue (High Street) from City Creek to City Cemetery',
      style: '12,000-Foot Gravity Water Main & High-Line Aqueduct',
      summary: 'Diverted City Creek water across 6th Avenue to the Cemetery in 1880–1884, ending decades of water hauling and igniting the Avenues’ Victorian housing boom.',
      camera: { yaw: -0.45, pitch: 0.52, distance: 40 }
    },
    {
      id: 'anderson-tower',
      name: 'Anderson’s Tower ("Anderson’s Folly")',
      yearBuilt: 1884,
      yearEnd: 1932,
      category: 'civic',
      east: 17.55,
      north: 24.75,
      address: '6th Avenue & A Street Promontory (1884–1932)',
      style: '3-Story Circular Stone Valley Observation Tower',
      summary: 'Erected in 1884 by Robert Anderson on the canyon-rim bluff at 6th Ave & A St to offer 10-cent panoramic views; stood as a famous Avenues landmark until 1932.',
      camera: { yaw: 0.32, pitch: 0.42, distance: 24 }
    },
    {
      id: 'white-chapel',
      name: '18th Ward / White Memorial Chapel',
      yearBuilt: 1883,
      category: 'sacred',
      east: 19.1,
      north: 9.1,
      address: '2nd Ave & A St (1883–1973) · Rebuilt at 150 E 300 N (1979)',
      style: 'Victorian Gothic Steeple Meetinghouse',
      summary: 'Built on A Street in 1883; its 1973 teardown galvanized Avenues preservationists, and its salvaged Gothic steeple was reconstructed near the Capitol in 1979.',
      camera: { yaw: -0.35, pitch: 0.45, distance: 30 }
    },
    {
      id: 'streetcar-corridor',
      name: '3rd Avenue & E Street Trolley Junction',
      yearBuilt: 1889,
      category: 'infrastructure',
      east: 34.5,
      north: 12.375,
      address: '3rd Avenue & E Street',
      style: 'Electric Streetcar Boulevard (1889–1940s)',
      summary: 'Major junction where electric streetcars climbed E Street onto wide, re-graded 3rd Avenue to carry commuters east to Virginia Street and Fort Douglas.',
      camera: { yaw: -0.42, pitch: 0.48, distance: 34 }
    },
    {
      id: 'lowell-school',
      name: 'Historic Lowell School Block',
      yearBuilt: 1892,
      category: 'civic',
      east: 32.5,
      north: 10.3,
      address: '2nd–3rd Avenue & D–E Streets',
      style: 'Richardsonian Romanesque Red-Brick Schoolhouse',
      summary: 'Opened in 1892 with arched brick masonry and a tall central bell tower to serve the rapidly growing Victorian families of the Lower Avenues.',
      camera: { yaw: -0.4, pitch: 0.45, distance: 30 }
    },
    {
      id: 'alta-club',
      name: 'Alta Club',
      yearBuilt: 1898,
      category: 'civic',
      east: 9.25,
      north: -1.35,
      address: '100 E South Temple (SE Corner of State & S. Temple)',
      style: 'Italian Renaissance Revival Stone Clubhouse',
      summary: 'Designed by Frederick Albert Hale on the south side of South Temple in 1898 as a premier gathering place for Utah mining and civic leaders.',
      camera: { yaw: -0.25, pitch: 0.42, distance: 28 }
    },
    {
      id: 'ottinger-hall',
      name: 'Ottinger Hall (Volunteer Firemen’s Hall)',
      yearBuilt: 1900,
      category: 'civic',
      east: 10.82,
      north: 19.59,
      address: '233 Canyon Road',
      style: '1900 Victorian Eclectic Brick Social Hall & Belfry Tower',
      summary: 'Built in 1900 by the Veteran Volunteer Firemen’s Association (named for Fire Chief George M. Ottinger) with a Roman-arched portal and parapet bell tower.',
      camera: { yaw: 1.15, pitch: 0.40, distance: 22 }
    },
    {
      id: 'mccune-mansion',
      name: 'Alfred McCune Mansion',
      yearBuilt: 1901,
      category: 'civic',
      east: 1.45,
      north: 16.4,
      address: '200 N Main Street (Capitol Hill Brow)',
      style: 'Red Sandstone & Red-Tile Shingle/Rajput Mansion',
      summary: 'Completed in 1901 by architect S.C. Dallas for railroad millionaire Alfred McCune using Red Butte sandstone, Dutch clay roof tiles, and sweeping turrets.',
      camera: { yaw: -0.35, pitch: 0.42, distance: 28 }
    },
    {
      id: 'kearns-mansion',
      name: 'Thomas Kearns (Utah Governor’s) Mansion',
      yearBuilt: 1902,
      category: 'civic',
      east: 45.4,
      north: 1.65,
      address: '603 E South Temple (North Side at G–H St)',
      style: 'French Châteauesque Oolitic Limestone Palace',
      summary: 'Built in 1900–1902 by Carl M. Neuhausen for silver king Sen. Thomas Kearns; donated in 1937 by Jennie Kearns as Utah’s Governor’s Mansion.',
      camera: { yaw: -0.25, pitch: 0.40, distance: 28 }
    },
    {
      id: 'first-presbyterian',
      name: 'First Presbyterian Church',
      yearBuilt: 1905,
      category: 'sacred',
      east: 27.95,
      north: 2.05,
      address: '12 C Street (NE Corner of C St & South Temple)',
      style: 'Red Butte Sandstone Scottish Gothic Revival (1903–1905)',
      summary: 'Designed by Walter E. Ware after Carlisle Cathedral in England, pairing a massive crenelated red-sandstone corner tower directly opposite the Cathedral.',
      camera: { yaw: -0.32, pitch: 0.40, distance: 28 }
    },
    {
      id: 'lds-hospital',
      name: 'Dr. W.H. Groves LDS Hospital',
      yearBuilt: 1905,
      category: 'medical',
      east: 28.3,
      north: 34.8,
      address: '8th–9th Avenue & C–D Streets',
      style: '1905 Classical Pavilion & Stepped Modern Medical Campus',
      summary: 'Opened in January 1905 from dentist Dr. William H. Groves’s bequest and expanded across a century into the signature medical anchor of the Upper Avenues.',
      camera: { yaw: -0.38, pitch: 0.46, distance: 36 }
    },
    {
      id: 'danish-lutheran',
      name: 'Danish Evangelical Lutheran Church',
      yearBuilt: 1907,
      category: 'sacred',
      east: 33.321,
      north: 4.965,
      address: '379–389 First Avenue (NW Corner of 1st Ave & E St)',
      style: '1907–1911 Red-Brick Gothic Revival Chapel & Corner Spire',
      summary: 'Designed by Theodore Lauridsen for Utah’s Danish Lutheran congregation (dedicated 1911), featuring steep lancet gables and a corner Gothic bell spire.',
      camera: { yaw: -0.34, pitch: 0.40, distance: 22 }
    },
    {
      id: 'cathedral-madeleine',
      name: 'Cathedral of the Madeleine',
      yearBuilt: 1909,
      category: 'sacred',
      east: 24.45,
      north: 1.85,
      address: '331 E South Temple (NW Corner of C St & South Temple)',
      style: 'Sandstone Romanesque Exterior & Spanish Gothic Spires (1900–1909)',
      summary: 'Dedicated in 1909 under Bishop Lawrence Scanlan; its twin 220-foot gray-tan sandstone towers and Choir School campus anchor the Lower Avenues.',
      camera: { yaw: -0.28, pitch: 0.38, distance: 30 }
    },
    {
      id: 'hotel-utah',
      name: 'Hotel Utah (Joseph Smith Memorial Bldg)',
      yearBuilt: 1911,
      category: 'civic',
      east: 1.95,
      north: 1.70,
      address: '15 E South Temple (NE Corner of Main & South Temple)',
      style: '1911 White Glazed Terracotta Beaux-Arts Palace',
      summary: 'Opened in June 1911 with 10 stories of white terracotta, three south wings, corner rooftop cupolas, and an illuminated central beehive crown.',
      camera: { yaw: -0.38, pitch: 0.42, distance: 30 }
    },
    {
      id: 'walker-center',
      name: 'Walker Center Historic Skyscraper',
      yearBuilt: 1912,
      category: 'civic',
      east: 1.75,
      north: -13.6,
      address: '175 S Main Street (at 200 South)',
      style: '1912 16-Story Early Skyscraper & 1953 Weather Beacon Spire',
      summary: 'Tallest building between Denver and the Pacific Coast when completed in December 1912; topped since 1953 by its beloved glowing weather-forecast tower.',
      camera: { yaw: -0.45, pitch: 0.42, distance: 38 }
    },
    {
      id: 'utah-state-capitol',
      name: 'Utah State Capitol',
      yearBuilt: 1916,
      category: 'civic',
      east: 7.92,
      north: 26.5,
      address: '350 N State Street (Capitol Hill)',
      style: 'Neoclassical Corinthian Granite Colonnade & Copper Dome (1912–1916)',
      summary: 'Richard K.A. Kletting’s monumental granite capitol overlooking City Creek Canyon and The Avenues, seismically restored on base isolators in 2004–2008.',
      camera: { yaw: 0.35, pitch: 0.40, distance: 42 }
    },
    {
      id: 'memory-grove',
      name: 'Memory Grove Memorial Park',
      yearBuilt: 1920,
      category: 'park',
      east: 13.27,
      north: 24.72,
      address: '300 N Canyon Road (City Creek Gorge)',
      style: 'WWI Marble Memorial Pagoda, Chapel & Creekside Gardens',
      summary: 'Created in 1920 in the lush floor of City Creek Canyon directly beneath the dramatic western rim of A and B Streets.',
      camera: { yaw: 0.15, pitch: 0.48, distance: 36 }
    },
    {
      id: 'twentieth-ward',
      name: 'Historic 20th Ward Meetinghouse',
      yearBuilt: 1924,
      category: 'sacred',
      east: 41.91,
      north: 9.32,
      address: '489 E 2nd Avenue (Corner of G Street & 2nd Ave)',
      style: '1924 Red-Brick Colonial Revival Steeple Chapel',
      summary: 'Built in 1924–1927 at 2nd Avenue and G Street, its crisp white classical steeple rising above red-brick gables epitomizes Avenues neighborhood grace.',
      camera: { yaw: -0.36, pitch: 0.44, distance: 28 }
    },
    {
      id: 'lindsey-gardens',
      name: 'Lindsey Gardens Park',
      yearBuilt: 1925,
      category: 'park',
      east: 73.6,
      north: 33.0,
      address: '7th–9th Avenue & M–P Streets',
      style: '1865 Hillside Pleasure Resort Turned Terraced City Park',
      summary: 'Opened in 1865 by Mark Lindsey as Utah’s first pleasure garden and bathhouse resort before becoming a beloved terraced Avenues park.',
      camera: { yaw: -0.45, pitch: 0.50, distance: 38 }
    },
    {
      id: 'masonic-temple',
      name: 'Salt Lake Masonic Temple',
      yearBuilt: 1927,
      category: 'civic',
      east: 50.2,
      north: -1.85,
      address: '650 E South Temple (South Side opposite H–I St)',
      style: '1927 Egyptian-Neoclassical Revival Monument',
      summary: 'Dedicated in 1927 on the south side of South Temple with a grand raised stone staircase, monumental lotus columns, and 1,500-seat auditorium.',
      camera: { yaw: 0.22, pitch: 0.42, distance: 30 }
    },
    {
      id: 'shriners-hospital',
      name: 'Shriners Children’s Salt Lake City',
      yearBuilt: 1951,
      category: 'medical',
      east: 103.0,
      north: 46.8,
      address: '11th Avenue & Virginia Street (Fairfax Rd)',
      style: '1951 & 1995 Terracotta-Roofed Pediatric Campus',
      summary: 'Anchors the northeastern crest of the Avenues at 11th Avenue & Virginia Street overlooking Popperton Park and Federal Heights.',
      camera: { yaw: 0.42, pitch: 0.46, distance: 38 }
    },
    {
      id: 'terrace-hills-18th',
      name: 'Upper Avenues Crest (18th Avenue)',
      yearBuilt: 1962,
      category: 'neighborhood',
      east: 60.5,
      north: 73.2,
      address: '18th Avenue & Terrace Hills Drive',
      style: 'L-Plan Mid-Century Ranch & Contemporary Hillside Homes',
      summary: 'Highest numbered avenue (~5,050 ft—over 720 ft above downtown), developed in the 1950s–1970s directly beneath the Bonneville Shoreline bench.',
      camera: { yaw: -0.5, pitch: 0.48, distance: 44 }
    },
    {
      id: 'astra-downtown-skyline',
      name: 'Astra Tower & Modern Downtown Skyline',
      yearBuilt: 2024,
      category: 'civic',
      east: 6.35,
      north: -14.6,
      address: '89 E 200 South & Main/State Corridor',
      style: '41-Story (450-ft) Bronze-Glass Tower & Contemporary High-Rises',
      summary: 'Completed in 2024 as Utah’s tallest building (450 ft), crowning a downtown skyline alongside Wells Fargo Center (422 ft), 95 State, and 111 Main.',
      camera: { yaw: -0.52, pitch: 0.38, distance: 46 }
    }
  ];

  // ==========================================================================
  // Procedural World & Multi-Part Architectural Builder
  // ==========================================================================
  function generateWorldData() {
    const rng = createRng(18470724);
    const roads = [];
    const waterLines = [];
    const walls = [];
    const trolleyRoutes = [];
    const buildings = [];
    const trees = [];
    const reservedFootprints = [];

    function reserveArea(east, north, rx, rn) {
      reservedFootprints.push({ east: east, north: north, rx: rx, rn: rn });
    }

    function overlapsReserved(east, north, pad) {
      const p = pad || 0;
      for (let i = 0; i < reservedFootprints.length; i++) {
        const r = reservedFootprints[i];
        if (Math.abs(east - r.east) < r.rx + p && Math.abs(north - r.north) < r.rn + p) {
          return true;
        }
      }
      return false;
    }

    // facade: 0=Plain/Trim/Plinth/Chimney (no windows), 1=Residential Sash/Clapboard,
    //         2=Victorian/Classical Arched Stone, 3=Multi-Story Brick Commercial/Apt,
    //         4=Modern Reflective Glass Curtainwall, 5=Sacred Stained-Glass/Colonnade
    let activeTagHouseId = null;
    let activeTagLandmarkId = null;
    let activeTagLot = null;
    let contextualLots = [];

    function makeContextualLot(he, hn, orient, yr, yrEnd, style, stories, neighborhood, desc) {
      let addr = neighborhood;
      if (he >= 17.0 && he <= 105.5 && hn >= 2.2 && hn <= 76.0) {
        const aveIdx = clamp(Math.round(hn / 4.125), 1, 18);
        const aveLabel = formatAvenueName(aveIdx, 2026);
        let approxNum = Math.round(200 + ((he - 18.0) / 4.125) * 50);
        approxNum = Math.max(130, approxNum);
        const wantOdd = orient === 'S';
        if ((approxNum % 2 !== 0) !== wantOdd) approxNum += 1;
        addr = '~' + approxNum + ' ' + aveLabel;
      } else if (Math.abs(hn) < 2.6 && he >= -10) {
        const eNum = Math.max(10, Math.round((he / 7.92) * 100));
        addr = '~' + eNum + (he >= 0 ? ' E South Temple' : ' W South Temple');
      } else if (he > 105.5) {
        addr = 'Federal Heights Bench Lot';
      } else if (hn > 8.5 && he < 14.0) {
        addr = 'Capitol Hill / Marmalade Lot';
      } else {
        const sNum = Math.max(25, Math.round((Math.abs(hn) / 7.92) * 100));
        addr = '~' + sNum + ' South Downtown Block';
      }

      // Find nearest documented LeSieur Book House so user can hop next door in 1 click!
      let nearestId = 0, nearestDist = 9999;
      for (let bi = 0; bi < BOOK_HOUSES.length; bi++) {
        const bh = BOOK_HOUSES[bi];
        const d = Math.hypot(bh.east - he, bh.north - hn);
        if (d < nearestDist) { nearestDist = d; nearestId = bh.id; }
      }

      const lot = {
        id: 'lot-' + contextualLots.length,
        isContextual: true,
        addr: addr,
        shortAddr: makeShortAddr(addr),
        yr: yr,
        yrEnd: yrEnd || 9999,
        style: style,
        neighborhood: neighborhood,
        east: he,
        north: hn,
        orient: orient || 'S',
        stories: stories || 1.5,
        desc: desc,
        nearestHouseId: nearestId,
        nearestDistFt: Math.round(nearestDist * 100)
      };
      contextualLots.push(lot);
      return lot;
    }

    function addPart(opts) {
      const baseFt = opts.baseY !== undefined ? null : getElevationFeet(opts.east, opts.north);
      const baseY = opts.baseY !== undefined ? opts.baseY : (baseFt - BASE_ELEV_FT) * VERT_SCALE;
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
        isPlatD: opts.isPlatD ? 1 : 0,
        isBookSite: opts.isBookSite ? 1 : 0,
        facade: opts.facade !== undefined ? opts.facade : 1,
        primary: opts.primary ? 1 : 0,
        houseId: opts.houseId !== undefined ? opts.houseId : activeTagHouseId,
        landmarkId: opts.landmarkId || activeTagLandmarkId || null,
        lotInfo: opts.lotInfo || activeTagLot || null
      });
    }

    // ------------------------------------------------------------------------
    // 1. ROADS & STREET NETWORK
    // ------------------------------------------------------------------------
    [-15.84, -7.92, 0].forEach(function (n, idx) {
      const maxE = idx === 2 ? 116 : 26;
      roads.push({
        path: [[-18, n], [maxE, n]],
        width: idx === 2 ? 0.95 : 0.88,
        yearBuilt: idx === 2 ? 1847 : 1848,
        type: idx === 2 ? 'southTemple' : 'platA'
      });
    });

    roads.push({ path: [[-18, 7.92], [11.5, 7.92]], width: 0.84, yearBuilt: 1848, type: 'platA' });
    roads.push({ path: [[-14, 15.84], [11.8, 15.84]], width: 0.72, yearBuilt: 1852, type: 'platA' });
    roads.push({ path: [[1.5, 22.0], [12.5, 22.0]], width: 0.70, yearBuilt: 1875, type: 'platA' });

    [
      { e: -15.84, nMax: 18, yr: 1849 },
      { e: -7.92, nMax: 20, yr: 1847 },
      { e: 0.0, nMax: 22, yr: 1847 },
      { e: 7.92, nMax: 24.5, yr: 1847 },
      { e: 15.84, nMax: 0.2, yr: 1850 }
    ].forEach(function (st) {
      roads.push({ path: [[st.e, -21], [st.e, st.nMax]], width: 0.88, yearBuilt: st.yr, type: 'platA' });
    });

    // Exchange Place historic street (between Main & State at ~350 South)
    roads.push({ path: [[0.0, -18.2], [7.92, -18.2]], width: 0.48, yearBuilt: 1908, type: 'platA' });

    for (let blk = 3; blk <= 14; blk++) {
      roads.push({ path: [[blk * 7.92, -21], [blk * 7.92, 0]], width: 0.74, yearBuilt: 1855 + blk * 2, type: 'platA' });
    }
    roads.push({ path: [[26, -7.92], [114, -7.92]], width: 0.74, yearBuilt: 1872, type: 'platA' });
    roads.push({ path: [[26, -15.84], [114, -15.84]], width: 0.74, yearBuilt: 1878, type: 'platA' });

    const canyonRdPts = [];
    for (let n = 0; n <= 82; n += 0.5) canyonRdPts.push([canyonRoadEast(n), n]);
    roads.push({ path: canyonRdPts, width: 0.42, yearBuilt: 1855, type: 'canyon' });

    // Plat D Numbered Avenues (1st..18th)
    for (let ave = 1; ave <= 18; ave++) {
      const n = avenueNorth(ave);
      const isTransitBlvd = ave === 3 || ave === 6 || ave === 9;
      const rimE = canyonCenterEast(n) + canyonHalfWidth(n) * 0.96 + 0.8;
      let startE = ave <= 3 ? 10.65 : ave === 4 ? 15.6 : ave <= 9 ? 18 : Math.max(18.0, rimE);
      let endE = 104.625;

      if (ave >= 12) {
        const shrink = (ave - 11) * 1.45;
        startE = Math.max(rimE, 41.0 + shrink * 0.85);
        endE = 82.5 - shrink * 0.95;
      }

      const yr =
        ave <= 4 ? 1857 :
        ave <= 7 ? 1865 + (ave - 4) * 4 :
        ave <= 11 ? 1882 + (ave - 7) * 4 :
        1948 + (ave - 11) * 3;

      if (ave >= 5 && ave <= 10 && endE > 71.625) {
        roads.push({ path: [[startE, n], [71.625, n]], width: isTransitBlvd ? 0.68 : 0.48, yearBuilt: yr, type: isTransitBlvd ? 'avenueBlvd' : 'platD' });
        roads.push({ path: [[71.625, n], [100.5, n]], width: 0.26, yearBuilt: 1865 + ave, type: 'cemeteryLane' });
        roads.push({ path: [[100.5, n], [endE, n]], width: isTransitBlvd ? 0.62 : 0.48, yearBuilt: yr + 6, type: 'platD' });
      } else {
        roads.push({ path: [[startE, n], [endE, n]], width: isTransitBlvd ? 0.68 : ave >= 12 ? 0.42 : 0.48, yearBuilt: yr, type: isTransitBlvd ? 'avenueBlvd' : ave >= 12 ? 'upperAves' : 'platD' });
      }
    }

    // Plat D Lettered Streets (A..Virginia)
    for (let i = 0; i < PLAT_D_LETTERS.length; i++) {
      const e = letterEast(i);
      const isMajor = i === 1 || i === 4 || i === 8 || i === 13 || i === 21;
      let maxAve = 11;
      if (i >= 6 && i <= 15) {
        maxAve = Math.round(clamp(18.5 - Math.abs(i - 10.5) * 1.35, 11, 18));
      }
      let maxN = avenueNorth(maxAve);
      for (let testN = 4.0; testN <= maxN; testN += 1.0) {
        if (e < canyonCenterEast(testN) + canyonHalfWidth(testN) * 0.96 + 0.7) {
          maxN = Math.max(0, testN - 1.0);
          break;
        }
      }
      // A road cannot end before the last documented frontage on that street.
      const frontages = BOOK_HOUSES.filter(h => h.street === PLAT_D_LETTERS[i] + ' Street');
      for (const h of frontages) maxN = Math.max(maxN, 4.125 * Math.ceil(h.north / 4.125));
      if (maxN <= 0.5) continue;
      const yr = i <= 7 ? 1857 : i <= 13 ? 1862 + (i - 7) * 2 : 1875 + (i - 13) * 2;
      if (i >= 14 && i <= 19) {
        roads.push({ path: [[e, 0], [e, avenueNorth(4)]], width: 0.48, yearBuilt: yr, type: 'platD' });
        roads.push({ path: [[e, avenueNorth(4)], [e, avenueNorth(11)]], width: 0.25, yearBuilt: 1870, type: 'cemeteryLane' });
      } else {
        roads.push({ path: [[e, 0], [e, maxN]], width: i === 21 ? 0.72 : isMajor ? 0.58 : 0.48, yearBuilt: yr, type: isMajor ? 'avenueBlvd' : 'platD' });
      }
    }

    roads.push({ path: [[104.625, 12.375], [112, 13.5], [120, 17.5]], width: 0.55, yearBuilt: 1864, type: 'platD' });
    roads.push({ path: [[104.625, 24.75], [116, 26.0]], width: 0.46, yearBuilt: 1918, type: 'platD' });

    const bstPts = [];
    for (let e = 12; e <= 118; e += 3.0) {
      if (Math.abs(e - canyonCenterEast(78)) < 7) continue;
      bstPts.push([e, 78.5 + 3.2 * Math.sin(e * 0.065) + (e > 75 ? (e - 75) * 0.12 : 0)]);
    }
    roads.push({ path: bstPts, width: 0.30, yearBuilt: 1990, type: 'trail' });

    // ------------------------------------------------------------------------
    // 2. WATERWAYS, 1880 CANAL, 1853 WALL & STREETCAR LINES
    // ------------------------------------------------------------------------
    const creekPts = [];
    for (let n = 100; n >= 1.5; n -= 1.8) creekPts.push([canyonCenterEast(n), n]);
    creekPts.push([10.5, 0.2], [5.5, -3.5], [-2.0, -9.0], [-12.0, -16.0]);
    waterLines.push({ path: creekPts, width: 0.65, yearBuilt: 1847, yearEnd: 9999, type: 'creek' });
    waterLines.push({ path: [[11.2, 2.5], [7.92, 0.3], [0.2, 0.3], [0.2, -16.0]], width: 0.32, yearBuilt: 1847, yearEnd: 1912, type: 'ditch' });

    const canalStartE = canyonCenterEast(27.0) + 0.6;
    // Early Twentieth Ward Ditch along 4th Avenue from Sudbury Mill in City Creek to K Street (LeSieur p. 5)
    waterLines.push({
      path: [[canyonCenterEast(17.0), 17.0], [18.0, 16.30], [59.25, 16.30]],
      width: 0.28, yearBuilt: 1854, yearEnd: 1906, type: 'ditch'
    });
    // 1880–1884 12,000-ft 6th Avenue Water Pipeline & Canal from City Creek to City Cemetery
    waterLines.push({
      path: [[canyonCenterEast(32.0), 32.0], [canalStartE + 1.8, 26.5], [20.0, 24.95], [45.0, 24.95], [75.0, 24.95]],
      width: 0.42, yearBuilt: 1880, yearEnd: 9999, type: 'canal'
    });

    // 1853–1854 City Adobe Wall (12 ft high, 6 ft base) along 4th Ave to N St, with Cattle Gate opening at D Street (30.375)!
    walls.push({
      path: [[17.5, 16.5], [29.85, 16.5]],
      height: 0.28, width: 0.22, yearBuilt: 1853, yearEnd: 1886
    });
    walls.push({
      path: [[30.90, 16.5], [53.0, 16.5], [71.625, 16.5], [71.625, 8.0], [71.625, 0.4]],
      height: 0.28, width: 0.22, yearBuilt: 1853, yearEnd: 1886
    });

    // 1872–1888 Pioneer Mule-Drawn Rail Line (South Temple -> E St -> 3rd Ave, LeSieur p. 7)
    trolleyRoutes.push({
      name: '1872 Mule-Drawn Streetcar (E St & 3rd Ave)', yearBuilt: 1872, yearEnd: 1888, color: [0.78, 0.56, 0.26],
      path: [[0.0, 0.0], [34.5, 0.0], [34.5, 12.375], [55.0, 12.375]]
    });
    // 1889–1945 Electric Streetcar System (Utah Light & Traction routes per LeSieur map p. 20)
    trolleyRoutes.push({
      name: '3rd Avenue – Fort Douglas Line', yearBuilt: 1889, yearEnd: 1945, color: [0.96, 0.65, 0.14],
      path: [[0.0, -16.0], [0.0, 0.0], [34.5, 0.0], [34.5, 12.375], [70.0, 12.375], [104.625, 12.375], [118.0, 17.2]]
    });
    trolleyRoutes.push({
      name: '6th Avenue Hillside Line (2nd Ave / B St / 6th Ave to N St)', yearBuilt: 1890, yearEnd: 1943, color: [0.94, 0.48, 0.18],
      path: [[0.0, 0.0], [18.0, 8.25], [22.125, 8.25], [22.125, 24.75], [48.0, 24.75], [71.625, 24.75]]
    });
    trolleyRoutes.push({
      name: '9th Avenue – LDS Hospital & K St Line', yearBuilt: 1906, yearEnd: 1941, color: [0.90, 0.74, 0.22],
      path: [[22.125, 24.75], [22.125, 37.125], [59.25, 37.125], [59.25, 24.75]]
    });
    trolleyRoutes.push({
      name: '1st Avenue – Popperton Rapid Transit Line', yearBuilt: 1891, yearEnd: 1939, color: [0.88, 0.56, 0.24],
      path: [[15.84, 0.0], [18.0, 4.125], [96.375, 4.125]]
    });

    // ------------------------------------------------------------------------
    // 3. ACCURATE BESPOKE MONUMENTS, CHURCHES, SCHOOLS, MANSIONS & TOWERS
    // ------------------------------------------------------------------------

    // (1) Meridian Marker (1847) & Ensign Peak Obelisk (1847)
    addPart({ east: 0.2, north: -0.2, w: 0.30, d: 0.30, h: 0.42, roofH: 0.18, shape: 'pyramid', wallColor: [0.85, 0.82, 0.76], roofColor: [0.90, 0.74, 0.30], yearBuilt: 1847, eraCat: 5, facade: 0, landmarkId: 'meridian' });

    const ensignBaseY = getTerrainY(3.5, 74.0);
    addPart({ east: 3.5, north: 74.0, baseY: ensignBaseY, w: 0.72, d: 0.72, h: 0.36, shape: 'box', wallColor: [0.58, 0.54, 0.49], yearBuilt: 1847, eraCat: 5, facade: 0 });
    addPart({ east: 3.5, north: 74.0, baseY: ensignBaseY, yOffset: 0.36, w: 0.38, d: 0.38, h: 0.95, roofH: 0.32, shape: 'pyramid', wallColor: [0.78, 0.74, 0.67], roofColor: [0.88, 0.80, 0.60], yearBuilt: 1847, eraCat: 5, facade: 0 });

    // (2) TEMPLE SQUARE (-7.92..0, 0..7.92) + CONFERENCE CENTER (60 N West Temple)
    reserveArea(-3.96, 3.96, 3.8, 3.8);
    const tsBaseY = getTerrainY(-3.96, 3.96);
    // 1847 Pioneer Bowery
    addPart({ east: -2.5, north: 2.0, baseY: tsBaseY, w: 1.55, d: 1.05, h: 0.30, roofH: 0.14, overhang: 0.05, shape: 'gableEW', wallColor: [0.56, 0.44, 0.30], roofColor: [0.44, 0.36, 0.24], yearBuilt: 1847, yearEnd: 1868, eraCat: 0, facade: 0 });
    // 1852 15-ft Granite & Sandstone Perimeter Wall
    const tsWallCol = [0.74, 0.71, 0.66];
    addPart({ east: -3.95, north: 0.62, baseY: tsBaseY, w: 6.7, d: 0.16, h: 0.22, shape: 'box', wallColor: tsWallCol, yearBuilt: 1852, eraCat: 5, facade: 0 });
    addPart({ east: -3.95, north: 7.28, baseY: tsBaseY, w: 6.7, d: 0.16, h: 0.22, shape: 'box', wallColor: tsWallCol, yearBuilt: 1852, eraCat: 5, facade: 0 });
    addPart({ east: -7.28, north: 3.95, baseY: tsBaseY, w: 0.16, d: 6.7, h: 0.22, shape: 'box', wallColor: tsWallCol, yearBuilt: 1852, eraCat: 5, facade: 0 });
    addPart({ east: -0.62, north: 3.95, baseY: tsBaseY, w: 0.16, d: 6.7, h: 0.22, shape: 'box', wallColor: tsWallCol, yearBuilt: 1852, eraCat: 5, facade: 0 });

    // 1867 Salt Lake Tabernacle (150 x 250 ft oval sandstone colonnade + silver aluminum dome)
    addPart({ east: -5.35, north: 4.35, baseY: tsBaseY, w: 1.54, d: 2.52, h: 0.34, shape: 'cylinder', wallColor: [0.75, 0.70, 0.63], roofColor: [0.80, 0.82, 0.86], yearBuilt: 1867, eraCat: 5, facade: 5 });
    addPart({ east: -5.35, north: 4.35, baseY: tsBaseY, yOffset: 0.34, w: 1.60, d: 2.58, h: 0.44, shape: 'dome', wallColor: [0.82, 0.84, 0.88], roofColor: [0.85, 0.87, 0.90], yearBuilt: 1867, eraCat: 5, facade: 0 });

    // 1882 Assembly Hall (SW quadrant of Temple Square — Victorian Gothic rough granite + white spires!)
    addPart({ east: -5.85, north: 1.65, baseY: tsBaseY, w: 0.68, d: 1.24, h: 0.48, roofH: 0.26, overhang: 0.04, shape: 'gableNS', wallColor: [0.62, 0.63, 0.66], roofColor: [0.36, 0.38, 0.42], yearBuilt: 1882, eraCat: 5, facade: 5 });
    addPart({ east: -5.85, north: 1.65, baseY: tsBaseY, w: 1.12, d: 0.56, h: 0.46, roofH: 0.24, overhang: 0.04, shape: 'gableEW', wallColor: [0.64, 0.65, 0.68], roofColor: [0.36, 0.38, 0.42], yearBuilt: 1882, eraCat: 5, facade: 5 });
    addPart({ east: -5.85, north: 1.65, baseY: tsBaseY, yOffset: 0.65, w: 0.24, d: 0.24, h: 0.32, roofH: 0.36, shape: 'pyramid', wallColor: [0.93, 0.93, 0.95], roofColor: [0.95, 0.95, 0.97], yearBuilt: 1882, eraCat: 5, facade: 0 });

    // 1853–1893 Salt Lake Temple (Granite buttresses, 186x118 ft body, 6 Gothic towers + gold Moroni pinnacle)
    const granite = [0.81, 0.81, 0.83], graniteRoof = [0.58, 0.60, 0.64];
    addPart({ east: -2.35, north: 4.25, baseY: tsBaseY, w: 2.12, d: 1.28, h: 0.22, shape: 'box', wallColor: [0.73, 0.73, 0.76], yearBuilt: 1853, eraCat: 5, facade: 0 });
    addPart({ east: -2.35, north: 4.25, baseY: tsBaseY, yOffset: 0.22, w: 1.94, d: 1.18, h: 0.56, shape: 'box', wallColor: granite, yearBuilt: 1874, eraCat: 5, facade: 5 });
    addPart({ east: -2.35, north: 4.25, baseY: tsBaseY, yOffset: 0.78, w: 1.88, d: 1.14, h: 0.52, roofH: 0.20, shape: 'hip', wallColor: granite, roofColor: graniteRoof, yearBuilt: 1891, eraCat: 5, facade: 5 });
    // Buttress crenellation piers along north & south walls
    for (let bp = -3.05; bp <= -1.65; bp += 0.35) {
      addPart({ east: bp, north: 4.25, baseY: tsBaseY, w: 0.14, d: 1.28, h: 1.34, shape: 'box', wallColor: [0.85, 0.85, 0.87], yearBuilt: 1892, eraCat: 5, facade: 0 });
    }
    [-1.44, -3.26].forEach(function (tx, sideIdx) {
      const isEast = sideIdx === 0;
      [-0.44, 0.0, 0.44].forEach(function (dz) {
        const isCenter = Math.abs(dz) < 0.05;
        const towerH = isCenter ? (isEast ? 1.86 : 1.76) : (isEast ? 1.56 : 1.50);
        const spireH = isCenter ? (isEast ? 0.58 : 0.50) : 0.40;
        addPart({
          east: tx, north: 4.25 + dz, baseY: tsBaseY,
          w: isCenter ? 0.38 : 0.31, d: isCenter ? 0.38 : 0.31,
          h: towerH, roofH: spireH, shape: 'pyramid',
          wallColor: [0.84, 0.84, 0.86], roofColor: graniteRoof,
          yearBuilt: 1893, eraCat: 5, facade: 5
        });
      });
    });
    // Gold Angel Moroni finial atop East Central Spire (210+ ft)
    addPart({ east: -1.44, north: 4.25, baseY: tsBaseY, yOffset: 2.42, w: 0.09, d: 0.09, h: 0.16, roofH: 0.10, shape: 'pyramid', wallColor: [0.96, 0.82, 0.28], roofColor: [0.98, 0.86, 0.34], yearBuilt: 1893, eraCat: 5, facade: 0 });

    // 2000 LDS Conference Center (north of Temple Square across North Temple: east -7.2..-0.7, north 8.8..14.6)
    reserveArea(-3.96, 11.6, 3.8, 3.2);
    const ccBase = getTerrainY(-3.96, 11.4);
    addPart({ east: -3.96, north: 11.4, baseY: ccBase, w: 6.1, d: 4.6, h: 0.68, shape: 'box', wallColor: [0.82, 0.80, 0.77], roofColor: [0.38, 0.56, 0.37], yearBuilt: 2000, eraCat: 4, facade: 5 });
    addPart({ east: -3.96, north: 11.7, baseY: ccBase, yOffset: 0.68, w: 4.6, d: 3.3, h: 0.44, shape: 'box', wallColor: [0.84, 0.82, 0.79], roofColor: [0.35, 0.54, 0.36], yearBuilt: 2000, eraCat: 4, facade: 5 });
    addPart({ east: -1.35, north: 9.4, baseY: ccBase, w: 0.48, d: 0.48, h: 1.45, roofH: 0.36, shape: 'pyramid', wallColor: [0.86, 0.84, 0.81], roofColor: [0.76, 0.84, 0.88], yearBuilt: 2000, eraCat: 4, facade: 0 });

    // (3) HISTORIC CHURCH ADMIN BLOCK (Main 0 to State 7.92, South Temple 0 to North Temple 7.92)
    reserveArea(3.96, 3.96, 3.8, 3.8);
    // 1911 Hotel Utah / Joseph Smith Memorial Building (15 E South Temple — E-shaped Beaux-Arts palace!)
    const huBase = getTerrainY(1.95, 1.70);
    const huWhite = [0.93, 0.91, 0.86];
    addPart({ east: 1.95, north: 2.15, baseY: huBase, w: 2.10, d: 0.85, h: 1.72, overhang: 0.05, shape: 'box', wallColor: huWhite, roofColor: [0.48, 0.49, 0.52], yearBuilt: 1911, eraCat: 5, facade: 3, landmarkId: 'hotel-utah' });
    // Three southward wings facing South Temple
    [1.12, 1.95, 2.78].forEach(function (wx) {
      addPart({ east: wx, north: 1.38, baseY: huBase, w: 0.46, d: 0.86, h: 1.72, overhang: 0.04, shape: 'box', wallColor: huWhite, roofColor: [0.48, 0.49, 0.52], yearBuilt: 1911, eraCat: 5, facade: 3 });
    });
    // Rooftop corner pergolas + central Beehive cupola
    addPart({ east: 1.95, north: 1.85, baseY: huBase, yOffset: 1.72, w: 0.48, d: 0.48, h: 0.30, roofH: 0.18, shape: 'dome', wallColor: huWhite, roofColor: [0.92, 0.78, 0.34], yearBuilt: 1911, eraCat: 5, facade: 0 });

    // 1917 Church Administration Building (47 E South Temple)
    const caBase = getTerrainY(3.95, 1.45);
    addPart({ east: 3.95, north: 1.45, baseY: caBase, w: 1.18, d: 0.92, h: 0.82, overhang: 0.04, shape: 'box', wallColor: [0.85, 0.84, 0.82], roofColor: [0.58, 0.58, 0.60], yearBuilt: 1917, eraCat: 2, facade: 5 });

    // 1856 Lion House (63 E South Temple — long adobe hall with multiple Gothic cross-dormers!)
    const bhBase = getTerrainY(6.2, 1.35);
    addPart({ east: 5.25, north: 1.45, baseY: bhBase, w: 0.56, d: 1.28, h: 0.46, roofH: 0.24, overhang: 0.045, shape: 'gableNS', wallColor: [0.89, 0.82, 0.68], roofColor: [0.42, 0.36, 0.31], yearBuilt: 1856, eraCat: 5, facade: 1, landmarkId: 'beehive-eagle-gate' });
    for (let dn = 1.0; dn <= 1.9; dn += 0.30) {
      addPart({ east: 5.25, north: dn, baseY: bhBase, yOffset: 0.36, w: 0.62, d: 0.18, h: 0.12, roofH: 0.15, shape: 'gableEW', wallColor: [0.89, 0.82, 0.68], roofColor: [0.42, 0.36, 0.31], yearBuilt: 1856, eraCat: 5, facade: 0 });
    }

    // 1854 Beehive House (67 E South Temple — 2-story buff adobe + wraparound porch + widow's walk + beehive cupola)
    addPart({ east: 6.45, north: 1.38, baseY: bhBase, w: 0.98, d: 0.90, h: 0.32, overhang: 0.04, shape: 'hip', roofH: 0.08, wallColor: [0.95, 0.93, 0.88], roofColor: [0.50, 0.45, 0.40], yearBuilt: 1854, eraCat: 5, facade: 0 }); // Porch colonnade skirt
    addPart({ east: 6.45, north: 1.38, baseY: bhBase, w: 0.80, d: 0.74, h: 0.56, roofH: 0.20, overhang: 0.05, shape: 'hip', wallColor: [0.92, 0.85, 0.70], roofColor: [0.45, 0.38, 0.32], yearBuilt: 1854, eraCat: 5, facade: 1, landmarkId: 'beehive-eagle-gate' });
    addPart({ east: 6.45, north: 1.38, baseY: bhBase, yOffset: 0.74, w: 0.24, d: 0.24, h: 0.20, roofH: 0.14, shape: 'dome', wallColor: [0.96, 0.93, 0.84], roofColor: [0.88, 0.72, 0.24], yearBuilt: 1854, eraCat: 5, facade: 0 });

    // 1859 / 1891 Eagle Gate Arch spanning State Street (east = 7.92, north = 0.68)
    const egBase = getTerrainY(7.92, 0.68);
    addPart({ east: 7.34, north: 0.68, baseY: egBase, w: 0.20, d: 0.22, h: 0.58, shape: 'box', wallColor: [0.76, 0.71, 0.63], yearBuilt: 1859, eraCat: 5, facade: 0 });
    addPart({ east: 8.50, north: 0.68, baseY: egBase, w: 0.20, d: 0.22, h: 0.58, shape: 'box', wallColor: [0.76, 0.71, 0.63], yearBuilt: 1859, eraCat: 5, facade: 0 });
    addPart({ east: 7.92, north: 0.68, baseY: egBase, yOffset: 0.52, w: 1.32, d: 0.18, h: 0.14, roofH: 0.20, shape: 'pyramid', wallColor: [0.78, 0.65, 0.32], roofColor: [0.88, 0.73, 0.26], yearBuilt: 1859, eraCat: 5, facade: 0 });

    // 1972 Church Office Building (50 E North Temple — 28 floors = 420 ft = 4.20 units + 4-story flanking wings!)
    const cobBase = getTerrainY(3.95, 5.15);
    addPart({ east: 3.95, north: 5.15, baseY: cobBase, w: 2.38, d: 1.06, h: 4.20, shape: 'box', wallColor: [0.87, 0.86, 0.84], roofColor: [0.68, 0.68, 0.70], yearBuilt: 1972, eraCat: 3, facade: 3 });
    addPart({ east: 3.95, north: 5.15, baseY: cobBase, yOffset: 4.20, w: 1.55, d: 0.68, h: 0.36, shape: 'box', wallColor: [0.84, 0.83, 0.81], roofColor: [0.64, 0.64, 0.66], yearBuilt: 1972, eraCat: 3, facade: 0 });
    addPart({ east: 1.85, north: 5.15, baseY: cobBase, w: 1.45, d: 1.65, h: 0.58, shape: 'box', wallColor: [0.86, 0.85, 0.83], roofColor: [0.65, 0.68, 0.66], yearBuilt: 1972, eraCat: 3, facade: 3 });
    addPart({ east: 6.05, north: 5.15, baseY: cobBase, w: 1.45, d: 1.65, h: 0.58, shape: 'box', wallColor: [0.86, 0.85, 0.83], roofColor: [0.65, 0.68, 0.66], yearBuilt: 1972, eraCat: 3, facade: 3 });

    // (4) REAL DOWNTOWN SALT LAKE SKYLINE (Main St, State St, West Temple, South Temple to 300 S)
    // 1898 Alta Club (100 E South Temple — SE corner of State & S Temple)
    reserveArea(9.25, -1.35, 1.1, 1.0);
    addPart({ east: 9.25, north: -1.35, w: 1.15, d: 0.98, h: 0.64, roofH: 0.18, overhang: 0.06, shape: 'hip', wallColor: [0.82, 0.76, 0.66], roofColor: [0.42, 0.34, 0.30], yearBuilt: 1898, eraCat: 5, facade: 2, landmarkId: 'alta-club' });

    // 1986 Eagle Gate Plaza & Tower (60 E South Temple — South side)
    reserveArea(5.6, -1.7, 1.4, 1.3);
    addPart({ east: 5.6, north: -1.7, w: 1.45, d: 1.25, h: 2.85, shape: 'box', wallColor: [0.74, 0.68, 0.63], roofColor: [0.54, 0.52, 0.50], yearBuilt: 1986, eraCat: 4, facade: 4 });

    // 2012 99 West on South Temple (99 W South Temple — South side)
    reserveArea(-5.8, -1.65, 1.4, 1.2);
    addPart({ east: -5.8, north: -1.65, w: 1.55, d: 1.10, h: 3.25, shape: 'box', wallColor: [0.66, 0.72, 0.77], roofColor: [0.48, 0.54, 0.58], yearBuilt: 2012, eraCat: 4, facade: 4 });

    // 1876 ZCMI Historic Cast-Iron Store & 2012 City Creek Center + Skybridge over Main Street!
    reserveArea(1.85, -3.6, 1.5, 1.8);
    reserveArea(-1.85, -3.6, 1.5, 1.8);
    addPart({ east: 1.75, north: -3.6, w: 1.85, d: 2.35, h: 0.58, shape: 'box', wallColor: [0.88, 0.87, 0.85], roofColor: [0.52, 0.52, 0.54], yearBuilt: 1876, eraCat: 1, facade: 2 });
    addPart({ east: 2.15, north: -3.6, yOffset: 0.58, w: 1.55, d: 2.15, h: 0.72, shape: 'box', wallColor: [0.78, 0.73, 0.67], roofColor: [0.42, 0.54, 0.44], yearBuilt: 2012, eraCat: 4, facade: 3 });
    addPart({ east: -1.85, north: -3.6, w: 1.95, d: 2.35, h: 0.96, shape: 'box', wallColor: [0.80, 0.75, 0.68], roofColor: [0.42, 0.54, 0.44], yearBuilt: 2012, eraCat: 4, facade: 3 });
    // Iconic Glass Pedestrian Skybridge spanning Main Street (east = 0.0)!
    addPart({ east: 0.0, north: -3.6, baseY: getTerrainY(0.0, -3.6), yOffset: 0.34, w: 1.90, d: 0.32, h: 0.22, roofH: 0.08, shape: 'gableEW', wallColor: [0.62, 0.78, 0.86], roofColor: [0.54, 0.70, 0.80], yearBuilt: 2012, eraCat: 4, facade: 4 });

    // 1975 KeyBank Tower (36 S State St — 305 ft)
    reserveArea(6.2, -3.4, 1.4, 1.3);
    addPart({ east: 6.2, north: -3.4, w: 1.38, d: 1.28, h: 3.05, shape: 'box', wallColor: [0.38, 0.36, 0.35], roofColor: [0.28, 0.28, 0.30], yearBuilt: 1975, eraCat: 3, facade: 4 });

    // 2021 95 State at City Creek (95 S State St — 395 ft sleek blue glass curtainwall!)
    reserveArea(6.25, -6.6, 1.4, 1.3);
    addPart({ east: 6.25, north: -6.6, w: 1.48, d: 1.26, h: 3.95, shape: 'box', wallColor: [0.44, 0.62, 0.76], roofColor: [0.36, 0.52, 0.66], yearBuilt: 2021, eraCat: 4, facade: 4 });

    // 2016 111 Main (111 S Main St — 387 ft crystalline glass cube-top tower!)
    reserveArea(1.75, -9.2, 1.4, 1.3);
    addPart({ east: 1.75, north: -9.2, w: 1.46, d: 1.32, h: 3.87, shape: 'box', wallColor: [0.50, 0.67, 0.79], roofColor: [0.42, 0.58, 0.70], yearBuilt: 2016, eraCat: 4, facade: 4 });

    // 1911 Kearns Building (136 S Main St — 10-story white terracotta Beaux-Arts office)
    reserveArea(-1.65, -10.6, 1.3, 1.2);
    addPart({ east: -1.65, north: -10.6, w: 1.45, d: 1.35, h: 1.45, overhang: 0.04, shape: 'box', wallColor: [0.90, 0.88, 0.83], roofColor: [0.52, 0.52, 0.54], yearBuilt: 1911, eraCat: 2, facade: 3 });

    // 1912 Walker Center (175 S Main St — 220 ft cream brick/stone + 1953 glowing weather tower spire!)
    reserveArea(1.75, -13.6, 1.3, 1.2);
    const wcBase = getTerrainY(1.75, -13.6);
    addPart({ east: 1.75, north: -13.6, baseY: wcBase, w: 1.36, d: 1.24, h: 2.20, overhang: 0.04, shape: 'box', wallColor: [0.87, 0.81, 0.70], roofColor: [0.46, 0.44, 0.42], yearBuilt: 1912, eraCat: 5, facade: 3, landmarkId: 'walker-center' });
    addPart({ east: 1.75, north: -13.6, baseY: wcBase, yOffset: 2.20, w: 0.64, d: 0.64, h: 0.24, shape: 'box', wallColor: [0.85, 0.79, 0.68], yearBuilt: 1912, eraCat: 5, facade: 0 });
    addPart({ east: 1.75, north: -13.6, baseY: wcBase, yOffset: 2.44, w: 0.16, d: 0.16, h: 0.64, roofH: 0.18, shape: 'pyramid', wallColor: [0.28, 0.68, 0.96], roofColor: [0.45, 0.84, 1.0], yearBuilt: 1953, eraCat: 5, facade: 0 });

    // 2024 Astra Tower (89 E 200 South — 41 stories, 450 ft = Utah's tallest building!)
    reserveArea(6.35, -14.6, 1.3, 1.3);
    const asBase = getTerrainY(6.35, -14.6);
    addPart({ east: 6.35, north: -14.6, baseY: asBase, w: 1.52, d: 1.42, h: 0.75, shape: 'box', wallColor: [0.62, 0.56, 0.50], yearBuilt: 2024, eraCat: 5, facade: 3, landmarkId: 'astra-downtown-skyline' });
    addPart({ east: 6.35, north: -14.6, baseY: asBase, yOffset: 0.75, w: 1.22, d: 1.16, h: 3.35, shape: 'box', wallColor: [0.48, 0.58, 0.66], roofColor: [0.58, 0.52, 0.46], yearBuilt: 2024, eraCat: 5, facade: 4, landmarkId: 'astra-downtown-skyline' });
    addPart({ east: 6.35, north: -14.5, baseY: asBase, yOffset: 4.10, w: 0.94, d: 0.90, h: 0.42, shape: 'box', wallColor: [0.56, 0.64, 0.70], roofColor: [0.46, 0.56, 0.62], yearBuilt: 2024, eraCat: 5, facade: 4 });

    // 1991 One Utah Center (201 S Main St — 350 ft rose granite + copper pyramid crown!)
    reserveArea(1.80, -17.0, 1.3, 1.2);
    addPart({ east: 1.80, north: -17.0, w: 1.38, d: 1.26, h: 3.22, roofH: 0.34, shape: 'pyramid', wallColor: [0.68, 0.58, 0.56], roofColor: [0.38, 0.62, 0.58], yearBuilt: 1991, eraCat: 4, facade: 4 });

    // 1909 Boston & Newhouse Twin Historic Skyscrapers on Exchange Place (east 3.8 & 5.4, north -18.2)
    reserveArea(4.6, -18.2, 1.8, 1.2);
    addPart({ east: 3.85, north: -17.5, w: 1.12, d: 0.98, h: 1.55, overhang: 0.04, shape: 'box', wallColor: [0.74, 0.46, 0.37], roofColor: [0.44, 0.42, 0.42], yearBuilt: 1909, eraCat: 2, facade: 3 });
    addPart({ east: 5.35, north: -17.5, w: 1.12, d: 0.98, h: 1.55, overhang: 0.04, shape: 'box', wallColor: [0.80, 0.72, 0.62], roofColor: [0.44, 0.42, 0.42], yearBuilt: 1909, eraCat: 2, facade: 3 });

    // 1998 Wells Fargo Center (299 S Main St — 422 ft granite/blue-glass tower with gabled glass crown!)
    reserveArea(1.85, -19.6, 1.4, 1.3);
    const wfBase = getTerrainY(1.85, -19.6);
    addPart({ east: 1.85, north: -19.6, baseY: wfBase, w: 1.48, d: 1.34, h: 3.78, shape: 'box', wallColor: [0.66, 0.68, 0.74], roofColor: [0.46, 0.60, 0.74], yearBuilt: 1998, eraCat: 4, facade: 4 });
    addPart({ east: 1.85, north: -19.6, baseY: wfBase, yOffset: 3.78, w: 1.44, d: 1.30, h: 0.10, roofH: 0.42, shape: 'gableNS', wallColor: [0.56, 0.72, 0.86], roofColor: [0.52, 0.70, 0.86], yearBuilt: 1998, eraCat: 4, facade: 4 });

    // (5) CAPITOL HILL & MEMORY GROVE LANDMARKS
    // 1901 Alfred McCune Mansion (200 N Main St — Red Butte sandstone & red clay tile Rajput palace!)
    reserveArea(1.45, 16.4, 1.3, 1.3);
    const mcBase = getTerrainY(1.45, 16.4);
    const redSandstone = [0.68, 0.34, 0.29], redTile = [0.64, 0.25, 0.20];
    addPart({ east: 1.45, north: 16.4, baseY: mcBase, w: 1.18, d: 0.98, h: 0.62, roofH: 0.28, overhang: 0.08, shape: 'hip', wallColor: redSandstone, roofColor: redTile, yearBuilt: 1901, eraCat: 5, facade: 2, landmarkId: 'mccune-mansion' });
    addPart({ east: 0.95, north: 15.95, baseY: mcBase, w: 0.44, d: 0.44, h: 0.76, roofH: 0.28, overhang: 0.06, shape: 'cylinder', wallColor: redSandstone, roofColor: redTile, yearBuilt: 1901, eraCat: 5, facade: 2 });
    addPart({ east: 1.45, north: 15.75, baseY: mcBase, w: 0.65, d: 0.45, h: 0.30, roofH: 0.14, overhang: 0.05, shape: 'hip', wallColor: redSandstone, roofColor: redTile, yearBuilt: 1901, eraCat: 5, facade: 0 });

    // 1912–1916 Utah State Capitol (350 N State St)
    reserveArea(7.92, 26.8, 3.8, 3.2);
    const capBase = getTerrainY(7.92, 26.5);
    const capGranite = [0.87, 0.87, 0.89];
    addPart({ east: 7.92, north: 26.5, baseY: capBase, w: 4.55, d: 1.95, h: 0.40, shape: 'box', wallColor: [0.80, 0.80, 0.82], yearBuilt: 1914, eraCat: 5, facade: 0, landmarkId: 'utah-state-capitol' });
    // South grand steps
    addPart({ east: 7.92, north: 25.35, baseY: capBase, w: 1.65, d: 0.55, h: 0.26, shape: 'box', wallColor: [0.83, 0.83, 0.85], yearBuilt: 1915, eraCat: 5, facade: 0 });
    addPart({ east: 7.92, north: 26.5, baseY: capBase, yOffset: 0.40, w: 4.12, d: 1.52, h: 0.88, roofH: 0.14, overhang: 0.06, shape: 'hip', wallColor: capGranite, roofColor: [0.74, 0.75, 0.77], yearBuilt: 1915, eraCat: 5, facade: 5 });
    // Central south pediment portico
    addPart({ east: 7.92, north: 25.68, baseY: capBase, yOffset: 0.40, w: 1.42, d: 0.34, h: 0.88, roofH: 0.22, overhang: 0.05, shape: 'gableNS', wallColor: [0.91, 0.91, 0.93], roofColor: [0.74, 0.75, 0.77], yearBuilt: 1915, eraCat: 5, facade: 5 });
    addPart({ east: 7.92, north: 26.5, baseY: capBase, yOffset: 1.28, w: 1.22, d: 1.22, h: 0.68, shape: 'cylinder', wallColor: capGranite, yearBuilt: 1916, eraCat: 5, facade: 5 });
    addPart({ east: 7.92, north: 26.5, baseY: capBase, yOffset: 1.96, w: 1.18, d: 1.18, h: 0.72, shape: 'dome', wallColor: [0.43, 0.62, 0.56], roofColor: [0.46, 0.66, 0.59], yearBuilt: 1916, eraCat: 5, facade: 0 });
    addPart({ east: 5.5, north: 28.8, baseY: capBase, w: 1.8, d: 0.95, h: 0.60, roofH: 0.14, overhang: 0.05, shape: 'hip', wallColor: capGranite, roofColor: [0.70, 0.72, 0.74], yearBuilt: 2005, eraCat: 4, facade: 5 });
    addPart({ east: 10.3, north: 28.8, baseY: capBase, w: 1.8, d: 0.95, h: 0.60, roofH: 0.14, overhang: 0.05, shape: 'hip', wallColor: capGranite, roofColor: [0.70, 0.72, 0.74], yearBuilt: 2005, eraCat: 4, facade: 5 });

    // Reconstructed White Memorial Chapel (1979–present at 150 E 300 N beside Capitol Hill!)
    reserveArea(11.4, 23.6, 0.8, 0.9);
    const wmcCapBase = getTerrainY(11.4, 23.6);
    addPart({ east: 11.4, north: 23.6, baseY: wmcCapBase, w: 0.58, d: 0.98, h: 0.44, roofH: 0.26, overhang: 0.04, shape: 'gableNS', wallColor: [0.94, 0.94, 0.92], roofColor: [0.34, 0.36, 0.40], yearBuilt: 1979, eraCat: 4, facade: 5 });
    addPart({ east: 11.4, north: 23.12, baseY: wmcCapBase, w: 0.26, d: 0.26, h: 0.84, roofH: 0.44, shape: 'pyramid', wallColor: [0.95, 0.95, 0.93], roofColor: [0.34, 0.36, 0.40], yearBuilt: 1979, eraCat: 4, facade: 0 });

    // Memory Grove WWI Memorial Pagoda & Meditation Chapel (1920s)
    const mgBase = getTerrainY(13.27, 24.72);
    addPart({ east: 13.27, north: 24.72, baseY: mgBase, w: 0.54, d: 0.54, h: 0.44, roofH: 0.24, shape: 'dome', wallColor: [0.93, 0.92, 0.89], roofColor: [0.85, 0.74, 0.52], yearBuilt: 1924, eraCat: 5, facade: 5, landmarkId: 'memory-grove' });
    addPart({ east: 13.45, north: 26.1, baseY: getTerrainY(13.45, 26.1), w: 0.64, d: 0.84, h: 0.40, roofH: 0.22, overhang: 0.04, shape: 'gableNS', wallColor: [0.91, 0.89, 0.85], roofColor: [0.46, 0.36, 0.32], yearBuilt: 1926, eraCat: 2, facade: 5 });

    // (6) SOUTH TEMPLE & THE AVENUES — EXACT REAL BUILDINGS & CHURCHES & SCHOOLS

    // 1884–1932 Anderson's Observation Tower ("Anderson's Folly" at 6th Ave & A St bluff, LeSieur p. 65!)
    reserveArea(17.55, 24.75, 0.65, 0.65);
    const atBase = getTerrainY(17.55, 24.75);
    addPart({ east: 17.55, north: 24.75, baseY: atBase, w: 0.56, d: 0.56, h: 0.16, shape: 'octagon', wallColor: [0.62, 0.57, 0.51], yearBuilt: 1884, yearEnd: 1932, eraCat: 1, isPlatD: 1, isBookSite: 1, facade: 0 });
    addPart({ east: 17.55, north: 24.75, baseY: atBase, yOffset: 0.16, w: 0.44, d: 0.44, h: 0.82, roofH: 0.10, overhang: 0.04, shape: 'cylinder', wallColor: [0.74, 0.68, 0.59], roofColor: [0.42, 0.38, 0.35], yearBuilt: 1884, yearEnd: 1932, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 2, primary: 1, landmarkId: 'anderson-tower' });
    addPart({ east: 17.55, north: 24.75, baseY: atBase, yOffset: 0.98, w: 0.24, d: 0.24, h: 0.18, roofH: 0.14, shape: 'dome', wallColor: [0.84, 0.79, 0.70], roofColor: [0.36, 0.39, 0.42], yearBuilt: 1884, yearEnd: 1932, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 0 });

    // 1900 Ottinger Hall (233 Canyon Road — Veteran Volunteer Firemen's 2-story brick hall + central belfry tower!)
    reserveArea(10.82, 19.59, 0.70, 0.65);
    const ohBase = getTerrainY(10.82, 19.59);
    addPart({ east: 10.82, north: 19.59, baseY: ohBase, w: 0.88, d: 0.66, h: 0.58, roofH: 0.20, overhang: 0.04, shape: 'gableEW', wallColor: [0.71, 0.32, 0.26], roofColor: [0.32, 0.34, 0.38], yearBuilt: 1900, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 2, primary: 1, landmarkId: 'ottinger-hall' });
    addPart({ east: 11.21, north: 19.59, baseY: ohBase, w: 0.26, d: 0.26, h: 0.94, roofH: 0.30, overhang: 0.03, shape: 'pyramid', wallColor: [0.74, 0.35, 0.28], roofColor: [0.30, 0.33, 0.37], yearBuilt: 1900, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 2 });

    // 1907–1911 Danish Evangelical Lutheran Church (379–389 First Avenue — NW corner of 1st Ave & E St!)
    reserveArea(33.321, 4.965, 0.72, 0.72);
    const dlBase = getTerrainY(33.321, 4.965);
    addPart({ east: 33.321, north: 5.02, baseY: dlBase, w: 0.62, d: 0.96, h: 0.48, roofH: 0.30, overhang: 0.04, shape: 'gableNS', wallColor: [0.70, 0.31, 0.25], roofColor: [0.30, 0.33, 0.37], yearBuilt: 1907, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 5, primary: 1, landmarkId: 'danish-lutheran' });
    addPart({ east: 33.611, north: 4.62, baseY: dlBase, w: 0.26, d: 0.26, h: 0.86, roofH: 0.42, overhang: 0.02, shape: 'pyramid', wallColor: [0.73, 0.33, 0.27], roofColor: [0.28, 0.31, 0.35], yearBuilt: 1907, eraCat: 5, isPlatD: 1, isBookSite: 1, facade: 5 });

    // 1900 / 1940 Engine House No. 4 Historic Fire Station (222 I Street — remodeled 1940 Art Moderne!)
    reserveArea(51.84, 18.726, 0.58, 0.54);
    const fh4Base = getTerrainY(51.84, 18.726);
    addPart({ east: 51.84, north: 18.726, baseY: fh4Base, w: 0.82, d: 0.64, h: 0.54, overhang: 0.03, shape: 'box', wallColor: [0.91, 0.90, 0.87], roofColor: [0.42, 0.43, 0.45], yearBuilt: 1900, eraCat: 2, isPlatD: 1, isBookSite: 1, facade: 8, primary: 1 });
    addPart({ east: 51.52, north: 18.476, baseY: fh4Base, w: 0.22, d: 0.22, h: 0.72, shape: 'box', wallColor: [0.87, 0.86, 0.83], roofColor: [0.40, 0.41, 0.43], yearBuilt: 1900, eraCat: 2, isPlatD: 1, isBookSite: 1, facade: 8 });

    // 1916 Hillcrest Apartments (189 E 1st Avenue — U-shaped 4-story brick courtyard palace on Canyon Rim!)
    reserveArea(16.55, 5.35, 1.3, 1.1);
    const hcBase = getTerrainY(16.55, 5.35);
    const hcBrick = [0.71, 0.33, 0.27], hcRoof = [0.38, 0.38, 0.40];
    addPart({ east: 16.55, north: 5.75, baseY: hcBase, w: 1.68, d: 0.48, h: 1.02, overhang: 0.04, shape: 'box', wallColor: hcBrick, roofColor: hcRoof, yearBuilt: 1916, eraCat: 2, isPlatD: 1, facade: 3 });
    addPart({ east: 15.95, north: 5.20, baseY: hcBase, w: 0.48, d: 0.92, h: 1.02, overhang: 0.04, shape: 'box', wallColor: hcBrick, roofColor: hcRoof, yearBuilt: 1916, eraCat: 2, isPlatD: 1, facade: 3 });
    addPart({ east: 17.15, north: 5.20, baseY: hcBase, w: 0.48, d: 0.92, h: 1.02, overhang: 0.04, shape: 'box', wallColor: hcBrick, roofColor: hcRoof, yearBuilt: 1916, eraCat: 2, isPlatD: 1, facade: 3 });

    // Original 18th Ward Gothic Chapel (1883–1973 at 2nd Ave & A St! Replaced by mid-rise apts in 1974!)
    reserveArea(19.1, 9.1, 0.95, 0.95);
    const w18Base = getTerrainY(19.1, 9.1);
    addPart({ east: 19.1, north: 9.1, baseY: w18Base, w: 0.58, d: 0.98, h: 0.44, roofH: 0.26, overhang: 0.04, shape: 'gableNS', wallColor: [0.93, 0.93, 0.90], roofColor: [0.34, 0.36, 0.40], yearBuilt: 1883, yearEnd: 1973, eraCat: 5, isPlatD: 1, facade: 5, landmarkId: 'white-chapel' });
    addPart({ east: 19.1, north: 8.62, baseY: w18Base, w: 0.26, d: 0.26, h: 0.84, roofH: 0.44, shape: 'pyramid', wallColor: [0.95, 0.95, 0.92], roofColor: [0.34, 0.36, 0.40], yearBuilt: 1883, yearEnd: 1973, eraCat: 5, isPlatD: 1, facade: 0 });
    addPart({ east: 19.1, north: 9.1, baseY: w18Base, w: 1.25, d: 1.05, h: 1.05, overhang: 0.03, shape: 'box', wallColor: [0.74, 0.48, 0.39], roofColor: [0.40, 0.40, 0.42], yearBuilt: 1975, eraCat: 3, isPlatD: 1, facade: 3 });

    // Madeleine Choir School / Historic Erbin Hall Campus (205 E 1st Ave — between A & B St, 1st–2nd Ave)
    reserveArea(20.1, 5.75, 1.6, 1.3);
    const mcsBase = getTerrainY(20.1, 5.75);
    addPart({ east: 19.5, north: 5.55, baseY: mcsBase, w: 1.05, d: 0.78, h: 0.66, roofH: 0.28, overhang: 0.05, shape: 'gableEW', wallColor: [0.70, 0.33, 0.27], roofColor: [0.33, 0.35, 0.39], yearBuilt: 1894, eraCat: 1, isPlatD: 1, facade: 2 });
    addPart({ east: 20.75, north: 5.95, baseY: mcsBase, w: 1.15, d: 0.82, h: 0.62, roofH: 0.26, overhang: 0.05, shape: 'gableNS', wallColor: [0.73, 0.36, 0.29], roofColor: [0.33, 0.35, 0.39], yearBuilt: 2002, eraCat: 4, isPlatD: 1, facade: 2 });

    // 1900–1909 Cathedral of the Madeleine (331 E South Temple — NW corner of C St & South Temple: east 24.45, north 1.85)
    reserveArea(24.45, 1.95, 1.75, 1.75);
    const catBase = getTerrainY(24.45, 1.85);
    const sandstone = [0.80, 0.74, 0.65], catSlate = [0.32, 0.35, 0.40];
    // Raised south grand entry steps
    addPart({ east: 24.45, north: 0.65, baseY: catBase, w: 1.12, d: 0.36, h: 0.16, shape: 'box', wallColor: [0.76, 0.71, 0.63], yearBuilt: 1906, eraCat: 5, isPlatD: 1, facade: 0 });
    // Main Cruciform Nave, Clerestory, Transept & Northern Apse
    addPart({ east: 24.45, north: 1.98, baseY: catBase, w: 0.98, d: 2.18, h: 0.88, roofH: 0.42, overhang: 0.04, shape: 'gableNS', wallColor: sandstone, roofColor: catSlate, yearBuilt: 1906, eraCat: 5, isPlatD: 1, facade: 5, landmarkId: 'cathedral-madeleine' });
    addPart({ east: 24.45, north: 2.38, baseY: catBase, w: 1.66, d: 0.78, h: 0.84, roofH: 0.38, overhang: 0.04, shape: 'gableEW', wallColor: sandstone, roofColor: catSlate, yearBuilt: 1907, eraCat: 5, isPlatD: 1, facade: 5 });
    addPart({ east: 24.45, north: 3.16, baseY: catBase, w: 0.78, d: 0.66, h: 0.72, roofH: 0.28, shape: 'cylinder', wallColor: sandstone, roofColor: catSlate, yearBuilt: 1907, eraCat: 5, isPlatD: 1, facade: 5 });
    // Crossing flèche spirelet
    addPart({ east: 24.45, north: 2.38, baseY: catBase, yOffset: 1.18, w: 0.18, d: 0.18, h: 0.20, roofH: 0.32, shape: 'pyramid', wallColor: catSlate, roofColor: catSlate, yearBuilt: 1909, eraCat: 5, isPlatD: 1, facade: 0 });
    // Twin 220-ft Gothic Bell Towers & Spires flanking South Portal
    [23.95, 24.95].forEach(function (tx) {
      addPart({ east: tx, north: 0.95, baseY: catBase, w: 0.42, d: 0.42, h: 1.56, roofH: 0.68, overhang: 0.02, shape: 'pyramid', wallColor: [0.83, 0.77, 0.68], roofColor: catSlate, yearBuilt: 1909, eraCat: 5, isPlatD: 1, facade: 5 });
    });

    // 1903–1905 First Presbyterian Church (12 C Street — NE corner of C St & South Temple: east 27.95, north 2.05)
    reserveArea(28.05, 2.0, 1.65, 1.65);
    const fpBase = getTerrainY(27.95, 2.05);
    const presRed = [0.69, 0.33, 0.27], presSlate = [0.29, 0.32, 0.36];
    addPart({ east: 28.05, north: 2.05, baseY: fpBase, w: 0.88, d: 1.56, h: 0.72, roofH: 0.38, overhang: 0.04, shape: 'gableNS', wallColor: presRed, roofColor: presSlate, yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 5, landmarkId: 'first-presbyterian' });
    addPart({ east: 28.15, north: 2.15, baseY: fpBase, w: 1.44, d: 0.78, h: 0.68, roofH: 0.34, overhang: 0.04, shape: 'gableEW', wallColor: presRed, roofColor: presSlate, yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 5 });
    // Iconic massive crenelated SW square Red Butte sandstone Bell Tower facing C Street & South Temple!
    addPart({ east: 27.42, north: 1.36, baseY: fpBase, w: 0.48, d: 0.48, h: 1.32, overhang: 0.03, shape: 'box', wallColor: [0.72, 0.35, 0.28], roofColor: presSlate, yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 5 });

    // 1910 Enos Wall Mansion / Thomas S. Monson Center (411 E South Temple — North side between D & E St)
    reserveArea(32.5, 1.55, 1.2, 1.1);
    const ewBase = getTerrainY(32.5, 1.55);
    addPart({ east: 32.5, north: 1.60, baseY: ewBase, w: 1.16, d: 0.92, h: 0.64, roofH: 0.22, overhang: 0.06, shape: 'hip', wallColor: [0.89, 0.85, 0.77], roofColor: [0.38, 0.36, 0.35], yearBuilt: 1910, eraCat: 2, isPlatD: 1, facade: 2 });
    addPart({ east: 32.5, north: 1.06, baseY: ewBase, w: 0.56, d: 0.28, h: 0.58, roofH: 0.14, overhang: 0.04, shape: 'gableNS', wallColor: [0.95, 0.94, 0.91], roofColor: [0.38, 0.36, 0.35], yearBuilt: 1910, eraCat: 2, isPlatD: 1, facade: 5 });

    // 1892 Lowell Historic School (2nd–3rd Ave & D–E St)
    reserveArea(32.5, 10.3, 1.6, 1.5);
    const lwBase = getTerrainY(32.5, 10.3);
    addPart({ east: 32.5, north: 10.3, baseY: lwBase, w: 1.52, d: 1.12, h: 0.76, roofH: 0.30, overhang: 0.05, shape: 'hip', wallColor: [0.68, 0.32, 0.26], roofColor: [0.31, 0.32, 0.36], yearBuilt: 1892, eraCat: 1, isPlatD: 1, facade: 2, landmarkId: 'lowell-school' });
    addPart({ east: 32.5, north: 9.70, baseY: lwBase, w: 0.44, d: 0.44, h: 1.16, roofH: 0.42, overhang: 0.03, shape: 'pyramid', wallColor: [0.71, 0.34, 0.28], roofColor: [0.29, 0.31, 0.35], yearBuilt: 1892, eraCat: 1, isPlatD: 1, facade: 2 });

    // 1924 Historic 20th Ward Meetinghouse (489 E 2nd Ave — NW corner of G St [42.75] & 2nd Ave [8.25])
    reserveArea(41.91, 9.32, 1.1, 1.1);
    const w20Base = getTerrainY(41.91, 9.32);
    addPart({ east: 41.91, north: 9.35, baseY: w20Base, w: 0.76, d: 1.28, h: 0.50, roofH: 0.26, overhang: 0.05, shape: 'gableNS', wallColor: [0.71, 0.34, 0.28], roofColor: [0.33, 0.35, 0.38], yearBuilt: 1924, eraCat: 5, isPlatD: 1, facade: 5, landmarkId: 'twentieth-ward' });
    addPart({ east: 41.91, north: 8.68, baseY: w20Base, w: 0.46, d: 0.24, h: 0.46, roofH: 0.16, overhang: 0.04, shape: 'gableNS', wallColor: [0.94, 0.93, 0.90], roofColor: [0.33, 0.35, 0.38], yearBuilt: 1924, eraCat: 5, isPlatD: 1, facade: 5 });
    addPart({ east: 41.91, north: 8.88, baseY: w20Base, yOffset: 0.50, w: 0.24, d: 0.24, h: 0.56, roofH: 0.48, shape: 'pyramid', wallColor: [0.95, 0.95, 0.93], roofColor: [0.92, 0.92, 0.90], yearBuilt: 1924, eraCat: 5, isPlatD: 1, facade: 0 });

    // 1902 Thomas Kearns Governor's Mansion (603 E South Temple — North side at G–H St)
    reserveArea(45.4, 1.65, 1.5, 1.3);
    const kmBase = getTerrainY(45.4, 1.65);
    const kmStone = [0.89, 0.86, 0.80], kmSlate = [0.31, 0.35, 0.41];
    addPart({ east: 45.4, north: 1.65, baseY: kmBase, w: 1.20, d: 1.02, h: 0.72, roofH: 0.36, overhang: 0.05, shape: 'hip', wallColor: kmStone, roofColor: kmSlate, yearBuilt: 1902, eraCat: 5, isPlatD: 1, facade: 2, landmarkId: 'kearns-mansion' });
    addPart({ east: 44.82, north: 1.14, baseY: kmBase, w: 0.42, d: 0.42, h: 0.94, roofH: 0.46, overhang: 0.03, shape: 'cylinder', wallColor: [0.91, 0.88, 0.82], roofColor: kmSlate, yearBuilt: 1902, eraCat: 5, isPlatD: 1, facade: 2 });
    addPart({ east: 45.95, north: 1.18, baseY: kmBase, w: 0.44, d: 0.48, h: 0.76, roofH: 0.32, overhang: 0.04, shape: 'gableNS', wallColor: kmStone, roofColor: kmSlate, yearBuilt: 1902, eraCat: 5, isPlatD: 1, facade: 2 });
    // Rear Carriage House
    addPart({ east: 45.4, north: 2.65, baseY: getTerrainY(45.4, 2.65), w: 0.76, d: 0.52, h: 0.40, roofH: 0.22, overhang: 0.04, shape: 'hip', wallColor: kmStone, roofColor: kmSlate, yearBuilt: 1902, eraCat: 5, isPlatD: 1, facade: 1 });

    // 1927 Salt Lake Masonic Temple (650 E South Temple — SOUTH side of South Temple opposite H–I St!)
    reserveArea(50.2, -1.85, 1.7, 1.6);
    const mtBase = getTerrainY(50.2, -1.85);
    addPart({ east: 50.2, north: -1.15, baseY: mtBase, w: 1.32, d: 0.44, h: 0.22, shape: 'box', wallColor: [0.81, 0.76, 0.67], yearBuilt: 1927, eraCat: 5, isPlatD: 0, facade: 0 });
    addPart({ east: 50.2, north: -1.95, baseY: mtBase, w: 1.76, d: 1.56, h: 0.88, overhang: 0.05, shape: 'box', wallColor: [0.84, 0.78, 0.67], roofColor: [0.56, 0.52, 0.47], yearBuilt: 1927, eraCat: 5, isPlatD: 0, facade: 5, landmarkId: 'masonic-temple' });
    addPart({ east: 50.2, north: -2.10, baseY: mtBase, yOffset: 0.88, w: 1.32, d: 1.12, h: 0.26, shape: 'box', wallColor: [0.82, 0.76, 0.65], roofColor: [0.52, 0.48, 0.44], yearBuilt: 1927, eraCat: 5, isPlatD: 0, facade: 0 });

    // 1913 Ladies Literary Club (850 E South Temple — SOUTH side opposite M St, Prairie School!)
    reserveArea(66.8, -1.45, 1.1, 1.0);
    const llBase = getTerrainY(66.8, -1.45);
    addPart({ east: 66.8, north: -1.45, baseY: llBase, w: 0.96, d: 1.16, h: 0.44, roofH: 0.10, overhang: 0.09, shape: 'hip', wallColor: [0.74, 0.64, 0.48], roofColor: [0.36, 0.34, 0.32], yearBuilt: 1913, eraCat: 2, isPlatD: 0, facade: 2 });

    // 1902 Historic 27th Ward Meetinghouse (185 N P Street — SW corner of 4th Ave & P St)
    reserveArea(78.7, 15.4, 1.1, 1.0);
    const w27Base = getTerrainY(78.7, 15.4);
    addPart({ east: 78.7, north: 15.4, baseY: w27Base, w: 0.82, d: 1.16, h: 0.50, roofH: 0.28, overhang: 0.04, shape: 'gableNS', wallColor: [0.69, 0.34, 0.27], roofColor: [0.32, 0.34, 0.38], yearBuilt: 1902, eraCat: 1, isPlatD: 1, facade: 5 });
    addPart({ east: 79.12, north: 14.95, baseY: w27Base, w: 0.30, d: 0.30, h: 0.88, roofH: 0.36, shape: 'pyramid', wallColor: [0.71, 0.36, 0.29], roofColor: [0.32, 0.34, 0.38], yearBuilt: 1902, eraCat: 1, isPlatD: 1, facade: 0 });

    // Wasatch Elementary School (30 R Street — 1894 Victorian brick school -> 1978 modern terraced school)
    reserveArea(90.1, 2.1, 1.7, 1.5);
    const wsBase = getTerrainY(90.1, 2.1);
    addPart({ east: 90.1, north: 2.1, baseY: wsBase, w: 1.38, d: 1.05, h: 0.78, roofH: 0.30, overhang: 0.05, shape: 'hip', wallColor: [0.70, 0.33, 0.27], roofColor: [0.33, 0.34, 0.38], yearBuilt: 1894, yearEnd: 1976, eraCat: 1, isPlatD: 1, facade: 2 });
    addPart({ east: 90.1, north: 2.1, baseY: wsBase, w: 1.95, d: 1.35, h: 0.48, overhang: 0.05, shape: 'box', wallColor: [0.75, 0.46, 0.36], roofColor: [0.46, 0.46, 0.48], yearBuilt: 1978, eraCat: 4, isPlatD: 1, facade: 3 });

    // Avenues Commercial Hubs: 6th Ave & E St (Smith's & Avenues Proper block) + 1st Ave & I St Corner Store
    reserveArea(36.4, 23.2, 1.6, 1.3);
    const smBase = getTerrainY(36.4, 23.2);
    addPart({ east: 36.5, north: 23.0, baseY: smBase, w: 2.15, d: 1.35, h: 0.44, overhang: 0.04, shape: 'box', wallColor: [0.78, 0.72, 0.64], roofColor: [0.54, 0.54, 0.56], yearBuilt: 1961, eraCat: 3, isPlatD: 1, facade: 3 });
    addPart({ east: 35.2, north: 24.1, baseY: getTerrainY(35.2, 24.1), w: 0.76, d: 0.88, h: 0.42, overhang: 0.03, shape: 'box', wallColor: [0.71, 0.35, 0.28], roofColor: [0.36, 0.36, 0.38], yearBuilt: 1946, eraCat: 3, isPlatD: 1, facade: 3 });

    // 1905–2006 Dr. W.H. Groves LDS Hospital (8th–9th Ave, C–D St)
    reserveArea(28.3, 35.1, 2.5, 2.1);
    const ldsBase = getTerrainY(28.3, 35.0);
    // 1905 Historic Pavilion + Classical Portico + Cupola
    addPart({ east: 28.3, north: 33.85, baseY: ldsBase, w: 2.25, d: 0.86, h: 0.90, roofH: 0.26, overhang: 0.05, shape: 'hip', wallColor: [0.76, 0.42, 0.34], roofColor: [0.38, 0.34, 0.34], yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 2, landmarkId: 'lds-hospital' });
    addPart({ east: 28.3, north: 33.36, baseY: ldsBase, w: 0.64, d: 0.26, h: 0.86, roofH: 0.18, overhang: 0.04, shape: 'gableNS', wallColor: [0.91, 0.88, 0.82], roofColor: [0.38, 0.34, 0.34], yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 5 });
    addPart({ east: 28.3, north: 33.85, baseY: ldsBase, yOffset: 1.12, w: 0.26, d: 0.26, h: 0.22, roofH: 0.14, shape: 'dome', wallColor: [0.92, 0.90, 0.85], roofColor: [0.43, 0.60, 0.54], yearBuilt: 1905, eraCat: 5, isPlatD: 1, facade: 0 });
    // Stepped 1954, 1982 & 2004 Clinical Wings
    addPart({ east: 28.3, north: 35.1, baseY: ldsBase, w: 2.65, d: 1.15, h: 1.42, shape: 'box', wallColor: [0.84, 0.79, 0.72], roofColor: [0.64, 0.64, 0.62], yearBuilt: 1954, eraCat: 3, isPlatD: 1, facade: 3 });
    addPart({ east: 27.0, north: 35.5, baseY: ldsBase, w: 1.18, d: 1.72, h: 1.78, shape: 'box', wallColor: [0.80, 0.77, 0.73], roofColor: [0.58, 0.60, 0.63], yearBuilt: 1982, eraCat: 4, isPlatD: 1, facade: 3 });
    addPart({ east: 29.6, north: 34.9, baseY: ldsBase, w: 1.12, d: 1.58, h: 1.28, shape: 'box', wallColor: [0.82, 0.77, 0.71], roofColor: [0.56, 0.60, 0.63], yearBuilt: 2004, eraCat: 4, isPlatD: 1, facade: 4 });

    // 1957 Ensign Elementary School (12th Ave & J–K St)
    reserveArea(57.2, 47.6, 1.8, 1.4);
    const enBase = getTerrainY(57.2, 47.6);
    addPart({ east: 57.2, north: 47.6, baseY: enBase, w: 2.15, d: 0.92, h: 0.42, overhang: 0.05, shape: 'box', wallColor: [0.76, 0.48, 0.38], roofColor: [0.48, 0.48, 0.50], yearBuilt: 1957, eraCat: 3, isPlatD: 1, facade: 3 });
    addPart({ east: 56.3, north: 48.2, baseY: enBase, w: 0.85, d: 1.05, h: 0.52, overhang: 0.04, shape: 'box', wallColor: [0.78, 0.52, 0.40], roofColor: [0.48, 0.48, 0.50], yearBuilt: 1957, eraCat: 3, isPlatD: 1, facade: 3 });

    // 1951 / 1995 Shriners Children's Hospital (11th Ave & Virginia St)
    reserveArea(103.0, 46.8, 2.0, 1.8);
    const shBase = getTerrainY(103.0, 46.8);
    addPart({ east: 103.0, north: 46.5, baseY: shBase, w: 2.35, d: 1.15, h: 0.84, roofH: 0.22, overhang: 0.06, shape: 'hip', wallColor: [0.87, 0.78, 0.70], roofColor: [0.32, 0.54, 0.52], yearBuilt: 1951, eraCat: 5, isPlatD: 1, facade: 3, landmarkId: 'shriners-hospital' });
    addPart({ east: 103.0, north: 47.7, baseY: shBase, w: 1.85, d: 1.05, h: 1.06, roofH: 0.24, overhang: 0.05, shape: 'hip', wallColor: [0.89, 0.82, 0.75], roofColor: [0.30, 0.52, 0.50], yearBuilt: 1995, eraCat: 4, isPlatD: 1, facade: 3 });

    // 1862 Fort Douglas Historic Garrison on East Bench
    for (let b = 0; b < 5; b++) {
      const fe = 115.5 + b * 1.45, fn = 15.2 + b * 0.45;
      const fdBase = getTerrainY(fe, fn);
      addPart({ east: fe, north: fn, baseY: fdBase, w: 1.06, d: 0.64, h: 0.44, roofH: 0.20, overhang: 0.05, shape: 'gableEW', wallColor: [0.73, 0.45, 0.36], roofColor: [0.34, 0.33, 0.35], yearBuilt: 1862 + (b > 2 ? 12 : 0), eraCat: 0, facade: 1, landmarkId: 'fort-douglas' });
      addPart({ east: fe, north: fn - 0.36, baseY: fdBase, w: 0.96, d: 0.16, h: 0.24, roofH: 0.07, overhang: 0.03, shape: 'hip', wallColor: [0.90, 0.88, 0.83], roofColor: [0.38, 0.36, 0.36], yearBuilt: 1862 + (b > 2 ? 12 : 0), eraCat: 0, facade: 0 });
    }

    // ------------------------------------------------------------------------
    // 4. COMPOUND ARCHITECTURAL HOUSE & APARTMENT GENERATOR FOR PLAT D & CITY
    // ------------------------------------------------------------------------
    const victorianWalls = [
      [0.72, 0.33, 0.27], // Salt Lake red brick
      [0.66, 0.29, 0.25], // Deep pressed terracotta brick
      [0.87, 0.82, 0.69], // Cream sandstone / painted clapboard
      [0.61, 0.69, 0.60], // Victorian heritage sage
      [0.82, 0.69, 0.46], // Queen Anne ochre gold
      [0.57, 0.64, 0.72], // Slate blue clapboard
      [0.78, 0.55, 0.44]  // Warm salmon brick
    ];
    const craftsmanWalls = [
      [0.65, 0.54, 0.42], // Cedar shingle taupe
      [0.78, 0.74, 0.64], // Prairie cream stucco
      [0.57, 0.36, 0.28], // Clinker brick
      [0.54, 0.61, 0.50], // Bungalow moss green
      [0.83, 0.77, 0.65], // Warm ivory clapboard
      [0.69, 0.45, 0.34]  // Tapestry russet brick
    ];
    const midCenturyWalls = [
      [0.80, 0.75, 0.67], // Blonde Roman brick
      [0.72, 0.52, 0.43], // Red-tan ranch brick
      [0.75, 0.76, 0.73], // Wasatch stone gray
      [0.84, 0.80, 0.73]  // Desert sandstone ranch
    ];
    const darkRoofs = [
      [0.29, 0.31, 0.35], // Charcoal slate
      [0.37, 0.29, 0.26], // Weathered cedar shake
      [0.26, 0.34, 0.32], // Moss green shingle
      [0.44, 0.31, 0.26], // Russet shingle
      [0.34, 0.35, 0.38]  // Pewter slate
    ];
    const chimneyBrick = [0.64, 0.28, 0.23];
    const porchTrim = [0.91, 0.89, 0.84];

    // Emit a multi-part historically accurate house or walk-up apartment at (he, hn)
    // faceSign: -1 = faces South toward lower Avenue, +1 = faces North toward upper Avenue
    function buildAuthenticResidence(he, hn, faceSign, yearBuilt, yearEnd, isPlatD, scaleBoost) {
      const s = scaleBoost || 1.0;
      const baseY = getTerrainY(he, hn);
      const stonePlinthCol = yearBuilt < 1912 ? [0.65, 0.56, 0.50] : [0.68, 0.68, 0.67];
      const orient = faceSign < 0 ? 'S' : 'N';
      const nbhd = isPlatD
        ? (hn >= 48 ? 'Upper Avenues Foothills (Terrace Hills)' : 'The Avenues (Plat D Historic Grid)')
        : (he > 105 ? 'Federal Heights' : hn > 8 ? 'Capitol Hill / Marmalade' : 'Historic Salt Lake Grid (Plat A)');
      const autoStyle =
        yearBuilt <= 1869 ? 'Pioneer Adobe Hall-and-Parlor Cottage' :
        yearBuilt <= 1906 ? 'Victorian Cross-Gable Residence' :
        yearBuilt <= 1939 ? 'Early 20th-Century Arts & Crafts / Period Home' :
        yearBuilt <= 1977 ? 'Mid-Century Foothill L-Plan Ranch' :
                            'Contemporary Hillside Infill Residence';
      const autoStories = yearBuilt <= 1869 ? 1.0 : yearBuilt <= 1906 ? 2.0 : yearBuilt <= 1939 ? 1.5 : yearBuilt <= 1977 ? 1.0 : 2.0;
      const prevLot = activeTagLot;
      activeTagLot = makeContextualLot(
        he, hn, orient, yearBuilt, yearEnd, autoStyle, autoStories, nbhd,
        'Contextual ' + yearBuilt + ' residential parcel within ' + nbhd + ', illustrating how neighborhood massing evolved around the 720 individually catalogued sites in LeSieur’s survey.'
      );
      try {

      // 1) Pioneer Adobe / Brick Hall-and-Parlor Cottage (1847–1869)
      if (yearBuilt <= 1869) {
        const w = (0.56 + rng() * 0.14) * s;
        const d = (0.48 + rng() * 0.12) * s;
        const h = (0.28 + rng() * 0.08) * s;
        const wallCol = rng() < 0.58 ? [0.80, 0.69, 0.55] : [0.70, 0.39, 0.31];
        const roofCol = [0.41, 0.34, 0.27];

        // Stone foundation plinth
        addPart({ east: he, north: hn, baseY: baseY, w: w + 0.03, d: d + 0.03, h: 0.07, shape: 'box', wallColor: stonePlinthCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 0, isPlatD: isPlatD, facade: 0 });
        // Main side-gabled cottage with overhanging eaves
        addPart({ east: he, north: hn, baseY: baseY, yOffset: 0.07, w: w, d: d, h: h, roofH: 0.18 * s, overhang: 0.045, shape: 'gableEW', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 0, isPlatD: isPlatD, facade: 1, primary: 1 });
        // Street-facing front porch
        addPart({ east: he, north: hn + faceSign * (d * 0.5 + 0.09), baseY: baseY, yOffset: 0.05, w: w * 0.68, d: 0.18, h: 0.18, roofH: 0.06, overhang: 0.03, shape: 'hip', wallColor: porchTrim, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 0, isPlatD: isPlatD, facade: 0 });
        // End brick chimney
        addPart({ east: he + w * 0.42, north: hn, baseY: baseY, w: 0.09, d: 0.09, h: h + 0.31 * s, shape: 'box', wallColor: chimneyBrick, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 0, isPlatD: isPlatD, facade: 0 });
        return;
      }

      // 2) Queen Anne / Victorian Cross-Gable & Italianate (1870–1906)
      if (yearBuilt <= 1906) {
        const w = (0.58 + rng() * 0.16) * s;
        const d = (0.72 + rng() * 0.18) * s;
        const h = (0.44 + rng() * 0.18) * s;
        const roofH = (0.26 + rng() * 0.10) * s;
        const wallCol = victorianWalls[Math.floor(rng() * victorianWalls.length)];
        const roofCol = darkRoofs[Math.floor(rng() * darkRoofs.length)];
        const sideSign = rng() < 0.5 ? -1 : 1;

        // Red-sandstone foundation plinth
        addPart({ east: he, north: hn, baseY: baseY, w: w + 0.04, d: d + 0.04, h: 0.08, shape: 'box', wallColor: stonePlinthCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: 0 });
        // Tall steep front-to-back main gable
        addPart({ east: he, north: hn, baseY: baseY, yOffset: 0.08, w: w, d: d, h: h, roofH: roofH, overhang: 0.055, shape: 'gableNS', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: s > 1.08 ? 2 : 1, primary: 1 });
        // Perpendicular projecting cross-gable bay wing!
        addPart({ east: he + sideSign * 0.11 * s, north: hn + faceSign * 0.05, baseY: baseY, yOffset: 0.08, w: w + 0.22 * s, d: d * 0.54, h: h * 0.96, roofH: roofH * 0.88, overhang: 0.05, shape: 'gableEW', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: 1 });
        // Street-facing covered Victorian porch
        addPart({ east: he - sideSign * 0.05, north: hn + faceSign * (d * 0.5 + 0.11), baseY: baseY, yOffset: 0.06, w: w * 0.78, d: 0.22, h: 0.23, roofH: 0.08, overhang: 0.04, shape: 'hip', wallColor: porchTrim, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: 0 });
        // Tall Victorian corbeled red-brick chimney
        addPart({ east: he - sideSign * (w * 0.32), north: hn - faceSign * 0.08, baseY: baseY, w: 0.10, d: 0.10, h: h + roofH + 0.16, shape: 'box', wallColor: chimneyBrick, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: 0 });
        // Cylindrical/octagonal Queen Anne witch's-hat corner turret on ~36% of larger Victorians!
        if (h > 0.48 && rng() < 0.38) {
          addPart({
            east: he + sideSign * (w * 0.46), north: hn + faceSign * (d * 0.40), baseY: baseY, yOffset: 0.08,
            w: 0.28 * s, d: 0.28 * s, h: h + 0.12, roofH: 0.27 * s, overhang: 0.035,
            shape: 'cylinder', wallColor: wallCol, roofColor: roofCol,
            yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 1, isPlatD: isPlatD, facade: 2
          });
        }
        return;
      }

      // 3) Craftsman Bungalow, American Foursquare & Tudor Revival (1907–1939)
      if (yearBuilt <= 1939) {
        const roll = rng();
        const wallCol = craftsmanWalls[Math.floor(rng() * craftsmanWalls.length)];
        const roofCol = darkRoofs[Math.floor(rng() * darkRoofs.length)];

        if (roll < 0.54) {
          // Authentic Craftsman Bungalow: wide low-slung overhanging roof + deep gabled front porch + dormer + clinker chimney
          const w = (0.64 + rng() * 0.16) * s;
          const d = (0.68 + rng() * 0.16) * s;
          const h = (0.31 + rng() * 0.08) * s;
          addPart({ east: he, north: hn, baseY: baseY, w: w + 0.04, d: d + 0.04, h: 0.07, shape: 'box', wallColor: stonePlinthCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
          addPart({ east: he, north: hn, baseY: baseY, yOffset: 0.07, w: w, d: d, h: h, roofH: 0.18 * s, overhang: 0.075, shape: 'gableEW', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 1, primary: 1 });
          // Wide front bungalow porch under its own projecting low gable
          addPart({ east: he, north: hn + faceSign * (d * 0.5 + 0.12), baseY: baseY, yOffset: 0.06, w: w * 0.82, d: 0.25, h: 0.21, roofH: 0.11, overhang: 0.055, shape: 'gableNS', wallColor: porchTrim, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
          // Front attic dormer
          addPart({ east: he, north: hn + faceSign * 0.12, baseY: baseY, yOffset: 0.07 + h * 0.85, w: w * 0.42, d: 0.26, h: 0.11, roofH: 0.08, overhang: 0.03, shape: 'gableNS', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
          // Broad side clinker-brick chimney
          addPart({ east: he + w * 0.48, north: hn, baseY: baseY, w: 0.11, d: 0.16, h: h + 0.28, shape: 'box', wallColor: [0.54, 0.31, 0.25], yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
        } else if (roll < 0.82) {
          // American Foursquare / Prairie Box: 2-story square hip-roof + hipped attic dormer + full-width front porch
          const w = (0.66 + rng() * 0.14) * s;
          const d = (0.68 + rng() * 0.14) * s;
          const h = (0.48 + rng() * 0.10) * s;
          addPart({ east: he, north: hn, baseY: baseY, w: w + 0.04, d: d + 0.04, h: 0.08, shape: 'box', wallColor: stonePlinthCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
          addPart({ east: he, north: hn, baseY: baseY, yOffset: 0.08, w: w, d: d, h: h, roofH: 0.22 * s, overhang: 0.068, shape: 'hip', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 1, primary: 1 });
          addPart({ east: he, north: hn + faceSign * (d * 0.5 + 0.11), baseY: baseY, yOffset: 0.06, w: w * 0.92, d: 0.22, h: 0.23, roofH: 0.08, overhang: 0.045, shape: 'hip', wallColor: porchTrim, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
          addPart({ east: he, north: hn + faceSign * 0.16, baseY: baseY, yOffset: 0.08 + h * 0.95, w: 0.28, d: 0.26, h: 0.11, roofH: 0.09, overhang: 0.03, shape: 'hip', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
        } else {
          // English Tudor Revival Cottage: steep main roof + sharp asymmetric front entry gable + prominent front brick chimney!
          const w = (0.64 + rng() * 0.15) * s;
          const d = (0.62 + rng() * 0.14) * s;
          const h = (0.38 + rng() * 0.10) * s;
          addPart({ east: he, north: hn, baseY: baseY, w: w, d: d, h: h, roofH: 0.29 * s, overhang: 0.04, shape: 'gableEW', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 1, primary: 1 });
          addPart({ east: he + 0.12, north: hn + faceSign * 0.14, baseY: baseY, w: w * 0.46, d: d * 0.85, h: h * 0.95, roofH: 0.28 * s, overhang: 0.035, shape: 'gableNS', wallColor: [0.85, 0.81, 0.72], roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 1 });
          addPart({ east: he - 0.06, north: hn + faceSign * (d * 0.5 + 0.04), baseY: baseY, w: 0.12, d: 0.12, h: h + 0.34, shape: 'box', wallColor: chimneyBrick, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 2, isPlatD: isPlatD, facade: 0 });
        }
        return;
      }

      // 4) Mid-Century L-Plan Ranch & Split-Level with Attached Garage (1940–1977)
      if (yearBuilt <= 1977) {
        const w = (0.82 + rng() * 0.22) * s;
        const d = (0.56 + rng() * 0.14) * s;
        const h = (0.28 + rng() * 0.09) * s;
        const wallCol = midCenturyWalls[Math.floor(rng() * midCenturyWalls.length)];
        const roofCol = [0.40, 0.40, 0.41];
        const sideSign = rng() < 0.5 ? -1 : 1;

        addPart({ east: he, north: hn, baseY: baseY, w: w, d: d, h: h, roofH: 0.12, overhang: 0.075, shape: rng() < 0.65 ? 'hip' : 'gableEW', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 3, isPlatD: isPlatD, facade: 1, primary: 1 });
        // Attached perpendicular 2-car garage wing forming classic L-plan ranch!
        addPart({ east: he + sideSign * (w * 0.32), north: hn + faceSign * (d * 0.45), baseY: baseY, w: 0.42, d: 0.46, h: h * 0.88, roofH: 0.10, overhang: 0.06, shape: 'hip', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 3, isPlatD: isPlatD, facade: 0 });
        return;
      }

      // 5) Preservation Infill & Contemporary Foothill Multi-Volume Residence (1978–2026)
      const w = (0.68 + rng() * 0.20) * s;
      const d = (0.68 + rng() * 0.18) * s;
      const h = (0.46 + rng() * 0.16) * s;
      const wallCol = rng() < 0.5 ? [0.75, 0.46, 0.36] : [0.83, 0.80, 0.75];
      const roofCol = [0.30, 0.33, 0.37];
      const isModernFlat = hn > 48 && rng() < 0.5;
      addPart({ east: he, north: hn, baseY: baseY, w: w, d: d, h: h, roofH: isModernFlat ? 0.04 : 0.24, overhang: 0.06, shape: isModernFlat ? 'box' : 'gableNS', wallColor: wallCol, roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 4, isPlatD: isPlatD, facade: 1, primary: 1 });
      addPart({ east: he + 0.22, north: hn + faceSign * 0.18, baseY: baseY, w: w * 0.58, d: d * 0.62, h: h * 0.78, roofH: isModernFlat ? 0.03 : 0.18, overhang: 0.05, shape: isModernFlat ? 'box' : 'gableEW', wallColor: [0.64, 0.58, 0.52], roofColor: roofCol, yearBuilt: yearBuilt, yearEnd: yearEnd, eraCat: 4, isPlatD: isPlatD, facade: 1 });
      } finally {
        activeTagLot = prevLot;
      }
    }

    // Emit a U-shaped Historic or Mid-Century Brick Courtyard Walk-Up Apartment Building
    function buildCourtyardApartment(he, hn, faceSign, yearBuilt, eraCat, isPlatD) {
      const prevLot = activeTagLot;
      activeTagLot = makeContextualLot(
        he, hn, faceSign < 0 ? 'S' : 'N', yearBuilt, 9999,
        eraCat <= 2 ? 'Streetcar-Era Brick Courtyard Walk-Up Apartments' : 'Mid-Century Brick Multifamily Apartment Court',
        3.0, isPlatD ? 'Lower Avenues Apartment Corridor' : 'South Temple / Central City Corridor',
        eraCat <= 2
          ? 'Three-story U-shaped brick walk-up apartment court built along early electric streetcar corridors during Salt Lake City’s 1910–1930 apartment boom.'
          : 'Mid-century multifamily brick apartment block; similar 1960s Lower Avenues redevelopments galvanized residents to establish the 1978 Avenues Historic District.'
      );
      const baseY = getTerrainY(he, hn);
      const brickCol = eraCat <= 2
        ? (rng() < 0.65 ? [0.69, 0.32, 0.26] : [0.82, 0.75, 0.63])
        : (rng() < 0.6 ? [0.72, 0.44, 0.35] : [0.79, 0.74, 0.66]);
      const roofCol = [0.37, 0.37, 0.39];
      const h = 0.78 + rng() * 0.36; // 3 to 4 stories

      // Rear connecting bar + two street-facing courtyard wings (U-plan!)
      addPart({ east: he, north: hn - faceSign * 0.24, baseY: baseY, w: 1.24, d: 0.42, h: h, overhang: 0.035, shape: 'box', wallColor: brickCol, roofColor: roofCol, yearBuilt: yearBuilt, eraCat: eraCat, isPlatD: isPlatD, facade: 3, primary: 1 });
      addPart({ east: he - 0.41, north: hn + faceSign * 0.14, baseY: baseY, w: 0.42, d: 0.68, h: h, overhang: 0.035, shape: 'box', wallColor: brickCol, roofColor: roofCol, yearBuilt: yearBuilt, eraCat: eraCat, isPlatD: isPlatD, facade: 3 });
      addPart({ east: he + 0.41, north: hn + faceSign * 0.14, baseY: baseY, w: 0.42, d: 0.68, h: h, overhang: 0.035, shape: 'box', wallColor: brickCol, roofColor: roofCol, yearBuilt: yearBuilt, eraCat: eraCat, isPlatD: isPlatD, facade: 3 });
      activeTagLot = prevLot;
    }

    // ------------------------------------------------------------------------
    // 5. ALL 720 REAL HISTORIC HOUSES FROM LESIEUR'S BOOK + CONTEXTUAL INFILL
    // ------------------------------------------------------------------------
    const BESPOKE_BOOK_ADDRS = {
      '233 Canyon Road': 1,
      '189 First Avenue': 1,
      '205 First Avenue': 1,
      '379 First Avenue': 1,
      '107 G Street': 1,
      '222 I Street': 1,
      '187 P Street': 1,
      '30 R Street': 1
    };

    function buildBookHouse(bh) {
      const he = bh.east, hn = bh.north;
      const isEW = bh.orient === 'E' || bh.orient === 'W'; // Faces East (+E) or West (-E) toward Lettered Street!
      const fx = bh.orient === 'E' ? 1 : bh.orient === 'W' ? -1 : 0;
      const fn = bh.orient === 'N' ? 1 : bh.orient === 'S' ? -1 : 0;
      const rx = isEW ? 0 : 1;
      const rn = isEW ? 1 : 0;

      const isApt = (bh.flags & 64) !== 0 || bh.stories >= 3.0;
      const isStore = (bh.flags & 32) !== 0;
      const isDuplex = (bh.flags & 16) !== 0;
      const hasCobble = (bh.flags & 1) !== 0;
      const hasHalfTimber = (bh.flags & 2) !== 0;
      const hasTwoStoryPorch = (bh.flags & 4) !== 0;
      const hasDormer = (bh.flags & 8) !== 0;

      // Reserve exact lot footprint so procedural fill never touches this documented house
      const padE = isApt ? 0.56 : 0.34;
      const padN = isApt ? 0.56 : 0.34;
      reserveArea(he, hn, padE, padN);

      if (BESPOKE_BOOK_ADDRS[bh.addr]) return;

      const baseY = getTerrainY(he, hn);
      const ls = bh.lotScale || 1.0;
      const hSeed = ((bh.id * 2654435761) >>> 0) % 997;
      const jitter = (hSeed / 997.0) - 0.5;
      const eraCat = bh.yr <= 1869 ? 0 : bh.yr <= 1906 ? 1 : bh.yr <= 1939 ? 2 : 3;

      // Authentic wall, roof & trim palette sampled directly from each house's real book photograph (SLCBookPalettes)
      const photoPal = (global.SLCBookPalettes && global.SLCBookPalettes[bh.id]) || null;
      let wallCol;
      if (photoPal && photoPal.length >= 9) {
        wallCol = [photoPal[0], photoPal[1], photoPal[2]];
      } else if (bh.mat === 8) wallCol = [0.92, 0.91, 0.88]; // Crisp Art Moderne white stucco
      else if (bh.mat === 1) wallCol = [0.85 + jitter * 0.04, 0.75 + jitter * 0.04, 0.52 + jitter * 0.04]; // Yellow/buff brick
      else if (bh.mat === 2) wallCol = [0.51 + jitter * 0.04, 0.30 + jitter * 0.03, 0.24 + jitter * 0.03]; // Clinker brick
      else if (bh.mat === 3) wallCol = [0.82 + jitter * 0.04, 0.72 + jitter * 0.04, 0.57 + jitter * 0.04]; // Pioneer adobe
      else if (bh.mat === 4) {
        wallCol = bh.style.indexOf('Pueblo') >= 0 ? [0.82, 0.67, 0.53] : [0.89 + jitter * 0.03, 0.84 + jitter * 0.03, 0.74 + jitter * 0.03];
      } else if (bh.mat === 5) wallCol = [0.75 + jitter * 0.04, 0.63 + jitter * 0.04, 0.55 + jitter * 0.04]; // Sandstone / stone / concrete block
      else if (bh.mat === 6) wallCol = [0.60 + jitter * 0.05, 0.49 + jitter * 0.04, 0.37 + jitter * 0.04]; // Wood shingle
      else if (bh.mat === 7) {
        const clapChoices = [[0.60, 0.69, 0.60], [0.85, 0.74, 0.49], [0.89, 0.86, 0.76], [0.57, 0.65, 0.74]];
        wallCol = clapChoices[bh.id % clapChoices.length];
      } else {
        wallCol = [0.70 + jitter * 0.06, 0.32 + jitter * 0.04, 0.26 + jitter * 0.03]; // Classic Salt Lake red brick
      }

      let roofCol = (photoPal && photoPal.length >= 9)
        ? [photoPal[3], photoPal[4], photoPal[5]]
        : darkRoofs[bh.id % darkRoofs.length];
      if (bh.style.indexOf('Spanish') >= 0 || bh.style.indexOf('Mediterranean') >= 0 || bh.style.indexOf('Mission') >= 0) {
        roofCol = [0.69, 0.33, 0.22]; // Spanish terracotta tile roof
      }

      const trimFromPhoto = (photoPal && photoPal.length >= 9)
        ? [photoPal[6], photoPal[7], photoPal[8]]
        : porchTrim;
      const plinthCol = hasCobble ? [0.56, 0.53, 0.49] : (bh.yr < 1910 ? [0.66, 0.55, 0.49] : [0.69, 0.69, 0.67]);
      const porchCol = hasCobble ? [0.58, 0.55, 0.50] : trimFromPhoto;

      // Multi-story Historic Apartment Blocks (e.g. 86 B St Riter-Caithness, 35 F St 6-story McGregor, 603 1st Ave Wymer, 265 1st Ave Villa Andrea)
      if (isApt) {
        const aptW = (isEW ? 0.68 : 0.96) * Math.max(0.82, ls);
        const aptD = isEW ? 0.96 * Math.max(0.82, ls) : 0.68;
        const aptH = 0.20 + bh.stories * 0.185;
        const aptFac = bh.mat === 8 ? 8 : 3;
        addPart({
          east: he, north: hn, baseY: baseY, w: aptW, d: aptD, h: aptH,
          roofH: bh.roof === 2 ? 0.14 : 0, overhang: bh.roof === 2 ? 0.06 : 0.035,
          shape: bh.roof === 2 ? 'hip' : 'box',
          wallColor: wallCol, roofColor: bh.mat === 8 ? [0.50, 0.52, 0.55] : roofCol,
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: aptFac, primary: 1
        });
        if (bh.mat === 8) {
          // Streamlined Art Moderne rounded glass-block stair towers (e.g. Wymer Apts 603-607 1st Ave!)
          addPart({
            east: he + fx * (aptW * 0.38) - rx * 0.22, north: hn + fn * (aptD * 0.38) - rn * 0.22,
            baseY: baseY, w: 0.26, d: 0.26, h: aptH + 0.08, shape: 'cylinder',
            wallColor: [0.95, 0.94, 0.91], roofColor: [0.55, 0.58, 0.62],
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 8
          });
        } else {
          // Projecting front courtyard wings / entry portico
          addPart({
            east: he + fx * 0.18 - rx * 0.26, north: hn + fn * 0.18 - rn * 0.26,
            baseY: baseY, w: isEW ? 0.42 : 0.32, d: isEW ? 0.32 : 0.42, h: aptH, overhang: 0.03, shape: 'box',
            wallColor: wallCol, roofColor: roofCol, yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 3
          });
          addPart({
            east: he + fx * 0.18 + rx * 0.26, north: hn + fn * 0.18 + rn * 0.26,
            baseY: baseY, w: isEW ? 0.42 : 0.32, d: isEW ? 0.32 : 0.42, h: aptH, overhang: 0.03, shape: 'box',
            wallColor: wallCol, roofColor: roofCol, yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 3
          });
        }
        return;
      }

      // Historic Avenues Corner Grocery Store & Mercantile (e.g. Stoneman's, Peoples Market, Murdoch's, Myron Jensen, Castleton Bros, Sixth Ave Drug)
      if (isStore) {
        const stFront = 0.58 * ls;
        const stDepth = 0.72;
        const w = isEW ? stDepth : stFront;
        const d = isEW ? stFront : stDepth;
        const h = 0.18 + bh.stories * 0.175;
        addPart({
          east: he, north: hn, baseY: baseY, w: w, d: d, h: h, overhang: 0.04, shape: 'box',
          wallColor: wallCol, roofColor: [0.36, 0.36, 0.38],
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 7, primary: 1
        });
        // Stepped false-front commercial parapet cornice facing the street
        addPart({
          east: he + fx * (stDepth * 0.44), north: hn + fn * (stDepth * 0.44), baseY: baseY, yOffset: h,
          w: isEW ? 0.10 : stFront * 0.96, d: isEW ? stFront * 0.96 : 0.10, h: 0.08, overhang: 0.025, shape: 'box',
          wallColor: wallCol, roofColor: [0.82, 0.78, 0.70],
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
        });
        return;
      }

      // Standard & Mansion Documented Historic Residences
      const frontSpan = (isDuplex ? 0.68 : (0.54 + (hSeed % 11) * 0.01)) * ls;
      const depthSpan = 0.66 + (hSeed % 9) * 0.012;
      const w = isEW ? depthSpan : frontSpan;
      const d = isEW ? frontSpan : depthSpan;
      const h = 0.15 + bh.stories * 0.165;

      // Determine exact 3D roof shape oriented to the house's real street face!
      let mainShape = isEW ? 'gableEW' : 'gableNS';
      let crossShape = isEW ? 'gableNS' : 'gableEW';
      let roofH = 0.23;
      let ov = 0.055;
      let mainFacade = hasHalfTimber ? 6 : (bh.mat === 8 ? 8 : (bh.stories >= 2.0 && bh.yr <= 1904 && (bh.id % 3 === 0) ? 2 : 1));

      if (bh.roof === 3) {
        // Authentic Dutch Colonial Revival 2-Pitch Gambrel Roof!
        mainShape = (bh.id % 2 === 0) ? (isEW ? 'gambrelEW' : 'gambrelNS') : (isEW ? 'gambrelNS' : 'gambrelEW');
        roofH = 0.25;
        ov = 0.05;
      } else if (bh.roof === 4) {
        // Authentic Second Empire Double-Pitched Mansard Roof!
        mainShape = 'mansard';
        roofH = 0.24;
        ov = 0.05;
      } else if (bh.roof === 5) {
        // Flat / Parapet Roof (Art Moderne & Pueblo Revival like 330 A St, 442 A St, 253 L St, 711 10th Ave!)
        mainShape = 'box';
        roofH = 0;
        ov = bh.mat === 8 ? 0.02 : 0.035;
      } else if (bh.roof === 6) {
        // Steep Tudor Revival / Gothic Revival (e.g. 157 B St Barton House, 111 O St Charles Read, 125 H St SL College, 283 B St)
        mainShape = isEW ? 'gableNS' : 'gableEW';
        roofH = 0.31;
        ov = 0.042;
      } else if (bh.roof === 2) {
        // Hip Roof (American Four Square, Prairie School like 381 11th Ave Keyser House & 86 H St, Italianate)
        mainShape = 'hip';
        const isPrairie = bh.style.indexOf('Prairie') >= 0;
        roofH = isPrairie ? 0.14 : 0.21;
        ov = isPrairie ? 0.092 : 0.068;
      } else if (bh.roof === 0) {
        // Side-gabled or low-gabled Craftsman Bungalow & Pioneer Vernacular Cottage
        mainShape = (bh.id % 3 === 0) ? (isEW ? 'gableEW' : 'gableNS') : (isEW ? 'gableNS' : 'gableEW');
        roofH = 0.18;
        ov = bh.yr >= 1905 ? 0.076 : 0.045;
      }

      // Foundation Plinth (cut Temple granite on 157 B St, Red Butte sandstone on Victorians, cobblestone on Onderdonk/Dart bungalows)
      addPart({
        east: he, north: hn, baseY: baseY, w: w + 0.035, d: d + 0.035, h: 0.075, shape: 'box',
        wallColor: bh.addr === '157 B Street' ? [0.78, 0.78, 0.81] : plinthCol,
        yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
      });

      // Main Architectural Volume
      addPart({
        east: he, north: hn, baseY: baseY, yOffset: 0.075, w: w, d: d, h: h,
        roofH: roofH, overhang: ov, shape: mainShape,
        wallColor: wallCol, roofColor: roofCol,
        yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: mainFacade, primary: 1
      });

      const sideSign = (bh.id % 2 === 0) ? 1 : -1;

      // Cross-Gable Wing on Victorian Eclectic, Queen Anne, Gothic & Tudor homes
      if (bh.roof === 1 || bh.roof === 6) {
        const wingShape = bh.roof === 6 ? (isEW ? 'gableEW' : 'gableNS') : crossShape;
        addPart({
          east: he + fx * 0.06 + rx * sideSign * 0.09 * ls,
          north: hn + fn * 0.06 + rn * sideSign * 0.09 * ls,
          baseY: baseY, yOffset: 0.075,
          w: isEW ? w * 0.62 : w + 0.16 * ls,
          d: isEW ? d + 0.16 * ls : d * 0.62,
          h: h * 0.96, roofH: roofH * 0.90, overhang: ov * 0.9, shape: wingShape,
          wallColor: hasHalfTimber ? [0.90, 0.86, 0.78] : wallCol, roofColor: roofCol,
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: mainFacade
        });
      }

      // Pueblo Stepped Tower (330 A St) or Art Moderne Curved Front Bay (442 A St, 253 L St, 711 10th Ave)
      if (bh.roof === 5) {
        if (bh.mat === 8) {
          addPart({
            east: he + fx * (depthSpan * 0.42) + rx * sideSign * (frontSpan * 0.25),
            north: hn + fn * (depthSpan * 0.42) + rn * sideSign * (frontSpan * 0.25),
            baseY: baseY, yOffset: 0.075, w: 0.26, d: 0.26, h: h * 0.94, shape: 'cylinder',
            wallColor: wallCol, roofColor: [0.52, 0.54, 0.56],
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 8
          });
        } else if (bh.style.indexOf('Pueblo') >= 0) {
          addPart({
            east: he + fx * 0.12 + rx * (frontSpan * 0.24), north: hn + fn * 0.12 + rn * (frontSpan * 0.24),
            baseY: baseY, yOffset: 0.075, w: 0.28, d: 0.28, h: h + 0.18, shape: 'box',
            wallColor: wallCol, roofColor: [0.62, 0.48, 0.36],
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 1
          });
        }
      }

      // Open 3D Street-Facing Front Porch (3D porch deck slab + open colonnade space + overhanging 3D porch roof canopy!)
      // Keeping the porch cavity open lets 3D columns in SLCBlenderMeshes stand freely in front of the flush house facade photo!
      if (bh.roof !== 5) {
        const pDepth = 0.21;
        const pSpan = frontSpan * (bh.roof === 2 ? 0.88 : 0.74);
        const pH = hasTwoStoryPorch ? Math.min(h * 0.92, 0.44) : 0.21;
        const pShape = (bh.roof === 0 && bh.yr >= 1905) ? (isEW ? 'gableEW' : 'gableNS') : 'hip';
        const pCenterE = he + fx * (depthSpan * 0.5 + pDepth * 0.48);
        const pCenterN = hn + fn * (depthSpan * 0.5 + pDepth * 0.48);
        // 1. Stone / concrete porch deck floor platform
        addPart({
          east: pCenterE,
          north: pCenterN,
          baseY: baseY, yOffset: 0.0,
          w: isEW ? pDepth + 0.02 : pSpan + 0.02,
          d: isEW ? pSpan + 0.02 : pDepth + 0.02,
          h: 0.058, overhang: 0.008, shape: 'box',
          wallColor: plinthCol, roofColor: plinthCol,
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
        });
        // 2. Overhanging 3D porch roof frieze & pitched canopy (supported at corners by 3D columns!)
        addPart({
          east: pCenterE,
          north: pCenterN,
          baseY: baseY, yOffset: 0.055 + pH,
          w: isEW ? pDepth : pSpan,
          d: isEW ? pSpan : pDepth,
          h: 0.026, roofH: 0.076, overhang: 0.042, shape: pShape,
          wallColor: porchCol, roofColor: roofCol,
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
        });
        // Optional 2-story sleeping-porch mid-deck balcony beam
        if (hasTwoStoryPorch) {
          addPart({
            east: pCenterE,
            north: pCenterN,
            baseY: baseY, yOffset: 0.055 + pH * 0.50,
            w: isEW ? pDepth : pSpan,
            d: isEW ? pSpan : pDepth,
            h: 0.024, overhang: 0.012, shape: 'box',
            wallColor: porchCol, roofColor: porchCol,
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
          });
        }
      }

      // Attic Dormers (Gambrel shed dormers, Mansard paired dormers, Four Square hipped dormer, Bungalow gable dormer)
      if (hasDormer || bh.roof === 3 || bh.roof === 4 || (bh.roof === 2 && bh.stories >= 1.8)) {
        const dormShape = bh.roof === 2 ? 'hip' : (isEW ? 'gableEW' : 'gableNS');
        addPart({
          east: he + fx * 0.13, north: hn + fn * 0.13,
          baseY: baseY, yOffset: 0.075 + h * 0.90,
          w: isEW ? 0.24 : frontSpan * 0.42,
          d: isEW ? frontSpan * 0.42 : 0.24,
          h: 0.12, roofH: 0.08, overhang: 0.025, shape: dormShape,
          wallColor: wallCol, roofColor: roofCol,
          yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
        });
      }

      // Queen Anne, Eastlake & Second Empire Corner Turrets & Towers!
      if (bh.turret > 0) {
        const tx = he + fx * (depthSpan * 0.38) + rx * sideSign * (frontSpan * 0.40);
        const tn = hn + fn * (depthSpan * 0.38) + rn * sideSign * (frontSpan * 0.40);
        const tw = (bh.turret === 3 ? 0.25 : 0.27) * Math.max(0.82, ls);
        const th = h + 0.13;
        if (bh.turret === 2) {
          // Onion / Bell-Domed Turret (e.g. 1037 1st Ave Coffin Mansion, 66 D St Cahoon, 73 G St Murdoch, 424 2nd Ave Bateman, 559 3rd Ave Galligan!)
          addPart({
            east: tx, north: tn, baseY: baseY, yOffset: 0.075, w: tw, d: tw, h: th, roofH: 0.02, overhang: 0.03,
            shape: 'octagon', wallColor: wallCol, roofColor: roofCol,
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 2
          });
          addPart({
            east: tx, north: tn, baseY: baseY, yOffset: 0.075 + th, w: tw * 1.06, d: tw * 1.06, h: 0.22, roofH: 0.08,
            shape: 'dome', wallColor: roofCol, roofColor: bh.addr === '1037 First Avenue' ? [0.34, 0.56, 0.49] : roofCol,
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
          });
        } else if (bh.turret === 3) {
          // Square Entry / Mansard Tower (e.g. 33 C St Culmer, 175 A St Richards, 1087 1st Ave Newcomb)
          addPart({
            east: he + fx * (depthSpan * 0.42), north: hn + fn * (depthSpan * 0.42),
            baseY: baseY, yOffset: 0.075, w: tw, d: tw, h: th + 0.04, roofH: 0.25, overhang: 0.03,
            shape: bh.roof === 4 ? 'mansard' : 'pyramid', wallColor: wallCol, roofColor: roofCol,
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 2
          });
        } else {
          // Conical Witch's-Hat (1) or 8-Sided Octagonal Eastlake/Queen Anne Spire (4) (e.g. 30 J St Beattie Eastlake, 236 I St, 129 G St)
          addPart({
            east: tx, north: tn, baseY: baseY, yOffset: 0.075, w: tw, d: tw, h: th, roofH: 0.27, overhang: 0.035,
            shape: bh.turret === 4 ? 'octagon' : 'cylinder', wallColor: wallCol, roofColor: roofCol,
            yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 2
          });
        }
      }

      // Corbelled Brick or Clinker Chimney
      addPart({
        east: he - fx * 0.08 - rx * sideSign * (frontSpan * 0.34),
        north: hn - fn * 0.08 - rn * sideSign * (frontSpan * 0.34),
        baseY: baseY, w: 0.095, d: 0.095, h: 0.075 + h + roofH + 0.13, shape: 'box',
        wallColor: bh.mat === 2 ? [0.48, 0.28, 0.23] : chimneyBrick,
        yearBuilt: bh.yr, eraCat: eraCat, isPlatD: 1, isBookSite: 1, facade: 0
      });
    }

    // Build all 720 documented historic houses from LeSieur's book FIRST!
    for (let bhi = 0; bhi < BOOK_HOUSES.length; bhi++) {
      activeTagHouseId = BOOK_HOUSES[bhi].id;
      const home = BOOK_HOUSES[bhi];
      const startPart = buildings.length;
      buildBookHouse(home);
      if (home.footprint) {
        const parts = buildings.slice(startPart);
        // Adapt the historical architecture to modern extents without
        // changing heights, photo IDs, chronology or facade orientation.
        for (const [axis,dim,size] of [['east','w',home.footprint.width],['north','d',home.footprint.depth]]) {
          const lo = Math.min(...parts.map(p => p[axis]-p[dim]/2));
          const hi = Math.max(...parts.map(p => p[axis]+p[dim]/2));
          const scale = size / (hi-lo);
          home.footprint[axis] = {scale,center:(lo+hi)/2};
          for (const part of parts) {
            part[axis] = home[axis]+(part[axis]-(lo+hi)/2)*scale;
            part[dim] *= scale;
          }
        }
        for (const part of parts) part.overhang = Math.min(part.overhang,0.014);
        // The Caldwell cottage description records an L and a south wing.
        // Fit the two gables inside the stepped outline, keeping the porch.
        if (home.addr === '326 K Street') {
          const main = parts.find(p => p.primary);
          const base = parts[0];
          if (main && base !== main) {
            for (const part of [base,main]) {
              part.east = home.east - 0.02;
              part.north = home.north + 0.07;
              part.w = 0.31; part.d = 0.41;
              buildings.push({...part,east:home.east+0.085,north:home.north-0.055,
                w:0.36,d:0.44,primary:0,shape:part===main?'gableEW':'box'});
            }
            for (const part of parts.slice(2,4)) {
              part.east = home.east - 0.22; part.w=0.09;
              part.north=home.north+0.07; part.d=0.34;
            }
          }
        }
      }
    }
    activeTagHouseId = null;

    // Fill remaining uncatalogued Plat D lots (and Upper Avenues 12th–18th Ave) without overlapping any book house!
    for (let li = 0; li < 21; li++) {
      const e0 = letterEast(li) + 0.50;
      const e1 = letterEast(li + 1) - 0.50;

      for (let ai = 0; ai < 18; ai++) {
        const n0 = avenueNorth(ai) + 0.50;
        const n1 = avenueNorth(ai + 1) - 0.50;
        const cE = (e0 + e1) * 0.5;
        const cN = (n0 + n1) * 0.5;

        if (!isBuildableAvenuesPoint(cE, cN, ai + 1)) continue;
        if (isInsideCemetery(cE, cN) || isInsidePark(cE, cN) || isInsideCanyon(cE, cN)) continue;

        // South Temple Mansion & Historic Walk-Up Row (ai === 0)
        if (ai === 0) {
          for (let col = 0; col < 2; col++) {
            const he = lerp(e0 + 0.55, e1 - 0.55, col);
            const hn = n0 + 0.62;
            if (overlapsReserved(he, hn, 0.35)) continue;
            const mansionYr = Math.round(1885 + li * 1.25 + rng() * 22);
            if (rng() < 0.28 && li < 12) {
              buildCourtyardApartment(he, hn, -1, Math.max(1914, mansionYr + 16), 2, 1);
            } else {
              buildAuthenticResidence(he, hn, -1, mansionYr, 9999, 1, 1.32);
            }
          }
          // North half of block facing 1st Avenue
          for (let col = 0; col < 3; col++) {
            const he = lerp(e0 + 0.38, e1 - 0.38, col / 2);
            const hn = n1 - 0.52;
            if (overlapsReserved(he, hn, 0.25)) continue;
            // Historic corner cafe/market at 1st Ave & I St (li === 8, col === 0)
            if (li === 8 && col === 0) {
              addPart({ east: he, north: hn, w: 0.78, d: 0.84, h: 0.44, overhang: 0.04, shape: 'box', wallColor: [0.71, 0.33, 0.26], roofColor: [0.35, 0.35, 0.38], yearBuilt: 1906, eraCat: 2, isPlatD: 1, facade: 3 });
              continue;
            }
            const yr = Math.round(1866 + li * 1.4 + rng() * 24);
            buildAuthenticResidence(he, hn, 1, yr, 9999, 1, 1.04);
          }
          continue;
        }

        // Standard Plat D Residential Blocks (ai = 1..17)
        const cols = ai >= 12 ? 2 : 3;
        for (let r = 0; r < 2; r++) {
          const faceSign = r === 0 ? -1 : 1; // South lots face lower Avenue (-1), North lots face upper Avenue (+1)
          for (let c = 0; c < cols; c++) {
            const u = cols === 1 ? 0.5 : c / (cols - 1);
            const v = r === 0 ? 0.22 : 0.78;
            const he = lerp(e0 + 0.38, e1 - 0.38, u) + (rng() - 0.5) * 0.10;
            const hn = lerp(n0 + 0.14, n1 - 0.14, v) + (rng() - 0.5) * 0.08;

            if (!isBuildableAvenuesPoint(he, hn, ai + 1) || isInsideCanyon(he, hn)) continue;
            if (overlapsReserved(he, hn, 0.28)) continue;

            let yearBuilt;
            if (ai >= 12) {
              yearBuilt = Math.round(1949 + (ai - 12) * 4.2 + Math.abs(li - 10) * 1.1 + rng() * 11);
            } else if (ai <= 3 && li <= 6 && rng() < 0.35) {
              yearBuilt = Math.round(1858 + ai * 2.5 + li * 1.4 + rng() * 11);
            } else {
              const transitBonus = (ai === 2 || ai === 3 || ai === 5 || ai === 6) ? -7 : 0;
              yearBuilt = Math.round(1877 + ai * 2.45 + li * 1.42 + transitBonus + (rng() - 0.35) * 18);
              if (ai >= 4 && yearBuilt < 1880) {
                yearBuilt = Math.round(1880 + (ai - 4) * 1.8 + rng() * 9);
              }
              if (rng() < 0.06) {
                yearBuilt = Math.round(1979 + rng() * 44);
              }
            }
            yearBuilt = clamp(yearBuilt, 1858, 2024);

            // Classic 1915–1930 brick walk-up apartment courts along 1st–3rd Ave streetcar routes
            if (ai <= 3 && li <= 7 && c === 1 && r === 0 && rng() < 0.18) {
              buildCourtyardApartment(he, hn, faceSign, Math.round(1912 + rng() * 18), 2, 1);
              continue;
            }

            // 1960s Lower Avenues mid-rise brick apartment replacements (sparked 1978 Historic District!)
            const replacedByMidRise = ai <= 3 && li <= 4 && c === 1 && rng() < 0.28 && yearBuilt < 1908;
            const replaceYear = replacedByMidRise ? Math.round(1959 + rng() * 14) : 9999;

            buildAuthenticResidence(he, hn, faceSign, yearBuilt, replaceYear, 1, 1.0);

            if (replacedByMidRise) {
              buildCourtyardApartment(he, hn, faceSign, replaceYear + 1, 3, 1);
            }
          }
        }
      }
    }

    // Federal Heights stately homes east of Virginia St (1914–1965)
    for (let fhE = 106.6; fhE <= 116.6; fhE += 2.6) {
      for (let fhN = 2.0; fhN <= 34.0; fhN += 2.8) {
        if (isInsidePark(fhE, fhN) || overlapsReserved(fhE, fhN, 0.4)) continue;
        const yr = Math.round(1914 + fhN * 0.9 + rng() * 26);
        buildAuthenticResidence(fhE + (rng() - 0.5) * 0.4, fhN + (rng() - 0.5) * 0.4, -1, yr, 9999, 0, 1.20);
      }
    }

    // Capitol Hill & Marmalade District historic homes west of City Creek (1856–1928)
    for (let chE = -12.5; chE <= 11.2; chE += 2.15) {
      for (let chN = 9.2; chN <= 21.0; chN += 2.05) {
        if (isInsideCanyon(chE, chN) || isInsidePark(chE, chN)) continue;
        if (Math.abs(chE - 7.92) < 0.9 || Math.abs(chE) < 0.85 || Math.abs(chE + 7.92) < 0.85) continue;
        if (overlapsReserved(chE, chN, 0.35)) continue;
        const yr = Math.round(1856 + Math.max(0, chN - 8) * 3.1 + rng() * 28);
        buildAuthenticResidence(chE + (rng() - 0.5) * 0.3, chN + (rng() - 0.5) * 0.3, -1, yr, 9999, 0, 0.96);
      }
    }

    // ------------------------------------------------------------------------
    // 6. PLAT A — DOWNTOWN & EAST SOUTH TEMPLE CORRIDOR FILL (Around Real Towers)
    // ------------------------------------------------------------------------
    for (let bi = -2; bi <= 2; bi++) {
      const bE0 = bi * 7.92 + 0.85, bE1 = (bi + 1) * 7.92 - 0.85;
      for (let bj = -3; bj <= -1; bj++) {
        const bN0 = Math.max(-20.6, bj * 7.92 + 0.85);
        const bN1 = (bj + 1) * 7.92 - 0.85;
        if (bN1 <= bN0 + 1.0) continue;

        // Generation 1 (1847–1896): Pioneer adobe homesteads & barns inside 10-acre blocks
        for (let p = 0; p < 4; p++) {
          const pe = lerp(bE0 + 0.6, bE1 - 0.6, rng());
          const pn = lerp(bN0 + 0.6, bN1 - 0.6, rng());
          const pYr = Math.round(1847 + Math.abs(bi) * 1.5 + Math.abs(bj + 1) * 2 + rng() * 9);
          const pEnd = Math.round(1890 + rng() * 22);
          buildAuthenticResidence(pe, pn, -1, pYr, pEnd, 0, 0.95);
        }

        // Generation 2 & 3: Historic masonry commercial blocks & mid-rises around the named flagship towers
        for (let gx = 0; gx < 3; gx++) {
          for (let gz = 0; gz < 2; gz++) {
            const ce = lerp(bE0 + 0.9, bE1 - 0.9, gx / 2);
            const cn = lerp(bN0 + 0.9, bN1 - 0.9, gz);
            if (overlapsReserved(ce, cn, 0.45)) continue;

            const cYr = Math.round(1891 + Math.abs(bi) * 4 + rng() * 34);
            const redeveloped = (bi === -1 || bi === 0) && rng() < 0.36;
            const cEnd = redeveloped ? Math.round(1974 + rng() * 34) : 9999;

            addPart({
              east: ce, north: cn,
              w: 1.45 + rng() * 0.40, d: 1.35 + rng() * 0.40,
              h: 0.72 + rng() * 0.88, overhang: 0.035,
              shape: 'box',
              wallColor: rng() < 0.52 ? [0.72, 0.44, 0.36] : [0.81, 0.77, 0.69],
              roofColor: [0.40, 0.40, 0.42],
              yearBuilt: cYr, yearEnd: cEnd,
              eraCat: cYr <= 1906 ? 1 : 2, isPlatD: 0, facade: 3, primary: 1
            });

            if (redeveloped) {
              const tYr = cEnd + 1;
              addPart({
                east: ce, north: cn,
                w: 1.48 + rng() * 0.30, d: 1.36 + rng() * 0.30,
                h: 1.85 + rng() * 1.45,
                shape: 'box',
                wallColor: tYr >= 2000 ? [0.48, 0.60, 0.70] : [0.76, 0.74, 0.71],
                roofColor: [0.50, 0.54, 0.58],
                yearBuilt: tYr,
                eraCat: 4, isPlatD: 0, facade: tYr >= 1995 ? 4 : 3, primary: 1
              });
            }
          }
        }
      }
    }

    // East South Temple & Central City Plat A Blocks (300 E to 1300 E, south of South Temple)
    for (let bi = 3; bi <= 13; bi++) {
      const bE0 = bi * 7.92 + 0.85, bE1 = (bi + 1) * 7.92 - 0.85;
      for (let bj = -2; bj <= -1; bj++) {
        const bN0 = bj * 7.92 + 0.85, bN1 = (bj + 1) * 7.92 - 0.85;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            if (r === 1 && c === 1 && rng() < 0.65) continue;
            const pe = lerp(bE0 + 0.65, bE1 - 0.65, c / 2) + (rng() - 0.5) * 0.35;
            const pn = lerp(bN0 + 0.65, bN1 - 0.65, r / 2) + (rng() - 0.5) * 0.35;
            if (overlapsReserved(pe, pn, 0.45)) continue;

            const yr = Math.round(1878 + bi * 2.5 + rng() * 34);
            // South side of South Temple (bj === -1 && r === 2): grand mansions & classic walk-up apartments!
            if (bj === -1 && r === 2) {
              if (rng() < 0.42) {
                buildCourtyardApartment(pe, pn, 1, Math.max(1914, yr + 18), 2, 0);
              } else {
                buildAuthenticResidence(pe, pn, 1, yr, 9999, 0, 1.28);
              }
            } else {
              buildAuthenticResidence(pe, pn, r === 0 ? -1 : 1, yr, 9999, 0, 1.05);
            }
          }
        }
      }
    }

    // Cemetery Memorial Obelisks & Mausoleums inside Salt Lake City Cemetery
    for (let m = 0; m < 65; m++) {
      const me = 73.0 + rng() * 26.2, mn = 17.5 + rng() * 26.8;
      if (!isInsideCemetery(me, mn)) continue;
      addPart({
        east: me, north: mn,
        w: 0.20 + rng() * 0.14, d: 0.20 + rng() * 0.14,
        h: 0.24 + rng() * 0.22, roofH: 0.14,
        shape: rng() < 0.65 ? 'pyramid' : 'box',
        wallColor: [0.87, 0.86, 0.84], roofColor: [0.82, 0.81, 0.79],
        yearBuilt: Math.round(1850 + rng() * 85), eraCat: 5, isPlatD: 1, facade: 0
      });
    }

    // ------------------------------------------------------------------------
    // 7. URBAN FOREST CANOPY, CANYON COTTONWOODS & CEMETERY CONIFERS
    // ------------------------------------------------------------------------
    function addTree(east, north, yearBuilt, scale, kind) {
      if (east < WORLD_BOUNDS.eastMin + 1 || east > WORLD_BOUNDS.eastMax - 1) return;
      if (north < WORLD_BOUNDS.northMin + 1 || north > WORLD_BOUNDS.northMax - 1) return;
      trees.push({ east: east, north: north, baseY: getTerrainY(east, north), scale: scale, yearBuilt: yearBuilt, kind: kind });
    }

    for (let n = 3.0; n <= 98.0; n += 1.15) {
      const cE = canyonCenterEast(n), count = n < 38 ? 4 : 2;
      for (let k = 0; k < count; k++) {
        addTree(cE + (rng() - 0.5) * canyonHalfWidth(n) * 1.25, n + (rng() - 0.5) * 1.4, 1847, 0.85 + rng() * 0.55, rng() < 0.35 ? 'conifer' : 'cottonwood');
      }
    }

    for (let t = 0; t < 240; t++) {
      const te = 72.2 + rng() * 27.8, tn = 17.0 + rng() * 27.8;
      if (isInsideCemetery(te, tn)) addTree(te, tn, Math.round(1852 + rng() * 75), 0.8 + rng() * 0.55, rng() < 0.62 ? 'conifer' : 'street');
    }

    for (let t = 0; t < 180; t++) {
      const te = 4.0 + rng() * 112.0, tn = 0.2 + rng() * 52.0, pk = isInsidePark(te, tn);
      if (pk) {
        addTree(te, tn, pk === 'lindsey' ? 1872 + Math.round(rng() * 55) : pk === 'capitol' ? 1916 + Math.round(rng() * 15) : 1905 + Math.round(rng() * 65), 0.85 + rng() * 0.45, rng() < 0.3 ? 'conifer' : 'street');
      }
    }

    for (let ave = 0; ave <= 17; ave++) {
      const n = avenueNorth(ave), isBlvd = ave === 0 || ave === 3 || ave === 6 || ave === 9, step = isBlvd ? 1.85 : 3.1;
      for (let e = 18.5; e <= 104.2; e += step) {
        if (!isBuildableAvenuesPoint(e, n, Math.max(1, ave)) || isInsideCemetery(e, n) || isInsideCanyon(e, n)) continue;
        const offset = (rng() < 0.5 ? 1 : -1) * (isBlvd ? 0.52 : 0.44);
        const yr = ave >= 12 ? Math.round(1955 + (ave - 12) * 3.5 + rng() * 25) : Math.round(1881 + ave * 2.6 + ((e - 18) / 86) * 24 + rng() * 28);
        addTree(e + (rng() - 0.5) * 0.6, n + offset, clamp(yr, 1856, 2018), 0.72 + rng() * 0.48, 'street');
      }
    }

    for (let e = -16; e <= 16; e += 2.2) {
      addTree(e, 0.52, Math.round(1858 + rng() * 35), 0.85 + rng() * 0.35, 'street');
      addTree(e, -0.52, Math.round(1862 + rng() * 40), 0.85 + rng() * 0.35, 'street');
    }

    // Ensure EVERY single bespoke monument sub-part & downtown tower is clickable in 3D!
    const NAMED_CIVIC_SPOTS = [
      { east: -3.96, north: 11.5, rad: 3.9, addr: '60 N West Temple', title: 'LDS Conference Center', yr: 2000, style: 'Terraced Granite Civic Auditorium & Rooftop Meadow', stories: 5, desc: 'Completed in 2000 across North Temple from Temple Square with a 21,000-seat auditorium and 4-acre native alpine rooftop garden.' },
      { east: 3.95, north: 5.15, rad: 2.8, addr: '50 E North Temple', title: 'Church Office Building', yr: 1972, style: '28-Story (420-ft) International Style Quartz Tower', stories: 28, desc: 'Completed in 1972 by George Cannon Young; stood for 26 years as Utah’s tallest skyscraper overlooking City Creek and The Avenues.' },
      { east: 3.95, north: 1.45, rad: 0.9, addr: '47 E South Temple', title: 'Church Administration Building', yr: 1917, style: 'Neoclassical Granite Ionic Colonnade', stories: 5, desc: 'Completed in 1917 between Hotel Utah and Lion House from Little Cottonwood quartz monzonite.' },
      { east: 0.0, north: -3.6, rad: 3.2, addr: '50 S Main Street', title: 'ZCMI Cast-Iron Facade & City Creek Center', yr: 1876, style: '1876 Cast-Iron Department Store & 2012 Retractable-Roof Glass Skybridge', stories: 6, desc: 'Integrates America’s historic 1876 ZCMI cast-iron storefront with the 2012 City Creek Center pedestrian skybridge spanning Main Street.' },
      { east: 5.6, north: -1.7, rad: 1.3, addr: '60 E South Temple', title: 'Eagle Gate Plaza & Tower', yr: 1986, style: '22-Story Postmodern Granite Office Tower', stories: 22, desc: 'Anchors the south side of Eagle Gate at State Street and South Temple.' },
      { east: -5.8, north: -1.65, rad: 1.3, addr: '99 W South Temple', title: '99 West on South Temple', yr: 2012, style: '30-Story Residential Glass High-Rise', stories: 30, desc: 'Residential tower framing the southwest corner of Temple Square.' },
      { east: 6.2, north: -3.4, rad: 1.3, addr: '36 S State Street', title: 'KeyBank Tower', yr: 1975, style: '27-Story Mid-Century Modern Office Tower (305 ft)', stories: 27, desc: 'Built in 1975 during downtown Salt Lake City’s first modern high-rise boom.' },
      { east: 6.25, north: -6.6, rad: 1.3, addr: '95 S State Street', title: '95 State at City Creek', yr: 2021, style: '25-Story Crystalline Blue Glass Curtainwall (395 ft)', stories: 25, desc: 'Opened in 2021 along State Street with an angled glass crown.' },
      { east: 1.75, north: -9.2, rad: 1.3, addr: '111 S Main Street', title: '111 Main Tower & Eccles Theater Block', yr: 2016, style: '24-Story Suspended-Truss Glass Skyscraper (387 ft)', stories: 24, desc: 'Designed by Skidmore, Owings & Merrill in 2016 atop a hat-truss structural frame.' },
      { east: -1.65, north: -10.6, rad: 1.2, addr: '136 S Main Street', title: 'Historic Kearns Building', yr: 1911, style: '10-Story White Glazed Terracotta Beaux-Arts Office', stories: 10, desc: 'Commissioned by Sen. Thomas Kearns in 1911 on Main Street.' },
      { east: 1.80, north: -17.0, rad: 1.2, addr: '201 S Main Street', title: 'One Utah Center', yr: 1991, style: '24-Story Rose Granite & Copper Pyramid Tower (350 ft)', stories: 24, desc: 'Completed in 1991 at 200 South & Main Street.' },
      { east: 4.6, north: -17.6, rad: 1.6, addr: 'Exchange Place (350 S)', title: '1909 Boston & Newhouse Twin Skyscrapers', yr: 1909, style: '11-Story Early Commercial Style Twin Towers', stories: 11, desc: 'Built in 1909 by mining magnate Samuel Newhouse to anchor the Exchange Place financial district.' },
      { east: 1.85, north: -19.6, rad: 1.3, addr: '299 S Main Street', title: 'Wells Fargo Center', yr: 1998, style: '26-Story Granite & Gabled Blue-Glass Tower (422 ft)', stories: 26, desc: 'Completed in 1998 ahead of the 2002 Winter Olympics; Utah’s second-tallest building.' },
      { east: 32.5, north: 1.55, rad: 1.2, addr: '411 E South Temple', title: 'Enos Wall Mansion (Monson Center)', yr: 1910, style: 'Neoclassical Colonnaded Limestone Mansion', stories: 2.5, desc: 'Built for copper pioneer Enos A. Wall on South Temple’s Mansion Row.' },
      { east: 66.8, north: -1.45, rad: 1.1, addr: '850 E South Temple', title: 'Ladies Literary Club Clubhouse', yr: 1913, style: 'Treganza & Ware Prairie School Landmark', stories: 2, desc: 'Designed in 1913 by Ware & Treganza on South Temple opposite M Street.' },
      { east: 36.1, north: 23.4, rad: 1.7, addr: '6th Avenue & E Street', title: 'Avenues Commercial Plaza (Smith’s Block)', yr: 1961, style: 'Mid-Century Neighborhood Market Block', stories: 1.5, desc: 'Developed in the 1960s between E–F Streets and 5th–6th Avenues along the former 6th Avenue streetcar hub.' },
      { east: 57.0, north: 47.8, rad: 1.8, addr: '12th Avenue & J–K Street', title: 'Upper Ensign Elementary School', yr: 1957, style: 'Mid-Century Brick Foothill Elementary Campus', stories: 2, desc: 'Built above 11th Avenue Park to serve families moving into the post-WWII 12th–18th Avenue subdivisions.' }
    ];

    const bespokeAddrSpots = [
      { addr: '233 Canyon Road', east: 10.82, north: 19.59, rad: 0.85 },
      { addr: '189 First Avenue', east: 16.55, north: 5.35, rad: 1.45 },
      { addr: '205 First Avenue', east: 20.10, north: 5.75, rad: 1.55 },
      { addr: '379 First Avenue', east: 33.321, north: 4.965, rad: 0.85 },
      { addr: '107 G Street', east: 41.91, north: 9.32, rad: 1.20 },
      { addr: '222 I Street', east: 51.84, north: 18.726, rad: 0.75 },
      { addr: '187 P Street', east: 78.70, north: 15.40, rad: 1.20 },
      { addr: '30 R Street', east: 90.10, north: 2.10, rad: 1.80 }
    ];

    for (let bi = 0; bi < buildings.length; bi++) {
      const b = buildings[bi];
      if (b.houseId !== null && b.houseId !== undefined) continue;
      // Check if part belongs to one of the 8 bespoke book addresses!
      for (let ba = 0; ba < bespokeAddrSpots.length; ba++) {
        const sp = bespokeAddrSpots[ba];
        if (Math.hypot(b.east - sp.east, b.north - sp.north) <= sp.rad && houseByAddr[sp.addr]) {
          b.houseId = houseByAddr[sp.addr].id;
          break;
        }
      }
      if ((b.houseId !== null && b.houseId !== undefined) || b.landmarkId || b.lotInfo) continue;

      // Check named civic & downtown spots
      for (let ns = 0; ns < NAMED_CIVIC_SPOTS.length; ns++) {
        const cs = NAMED_CIVIC_SPOTS[ns];
        if (Math.hypot(b.east - cs.east, b.north - cs.north) <= cs.rad) {
          b.lotInfo = {
            id: 'civic-' + ns,
            isContextual: false,
            isNamedCivic: true,
            title: cs.title,
            addr: cs.addr,
            shortAddr: cs.title,
            yr: cs.yr,
            yrEnd: 9999,
            style: cs.style,
            neighborhood: 'Salt Lake City Landmark Structure',
            east: cs.east,
            north: cs.north,
            orient: 'S',
            stories: cs.stories,
            desc: cs.desc
          };
          break;
        }
      }
      if (b.lotInfo) continue;

      // Link remaining bespoke monument parts (Temple spires, Cathedral towers, Capitol dome, Hospital wings, etc.) to their parent LANDMARK
      let bestLm = null, bestD = 3.9;
      for (let li3 = 0; li3 < LANDMARKS.length; li3++) {
        const lm = LANDMARKS[li3];
        const d = Math.hypot(b.east - lm.east, b.north - lm.north);
        if (d < bestD) { bestD = d; bestLm = lm; }
      }
      if (bestLm) {
        b.landmarkId = bestLm.id;
      } else {
        b.lotInfo = makeContextualLot(
          b.east, b.north, 'S', b.yearBuilt, b.yearEnd,
          'Historic Masonry Commercial Block', Math.max(2, Math.round(b.h / 0.18)),
          'Downtown Salt Lake City (Plat A)',
          'Historic commercial masonry structure within Salt Lake City’s original 10-acre Plat A downtown grid.'
        );
      }
    }

    return {
      roads: roads,
      waterLines: waterLines,
      walls: walls,
      trolleyRoutes: trolleyRoutes,
      buildings: buildings,
      trees: trees
    };
  }

  // All 720 Documented Historic Sites from 'The Avenues of Salt Lake City' (Haglund, Notarianni & LeSieur)
  // Compact tuple: [addr, yr, style, arch, bldr, owner, east, north, orient, stories, mat, roof, turret, flags, lotScale, desc]
  // 2026-12-14: Salt Lake County AddressPoints, ZIP 84103, via UGRC
  // https://services1.arcgis.com/99lidPhWCzftIe9K/ArcGIS/rest/services/SaltLake_County_Addresses/FeatureServer/0
  // Median address points (same-parity numbers for ranges) projected to
  // fractions of the Plat D grid. Setbacks and spacing are illustrative.
  // Letter streets: even on east, odd on west. Avenues: even south, odd north.
  // Orientation denotes the direction the front faces, opposite the side.
  const estimatedLocations = new Set(["233 Canyon Road","251 B Street","340 M Street","40 S Street","84 S Street","301 Second Avenue","559 Fifth Avenue","775 Fifth Avenue"]);
  const BOOK_HOUSES_RAW = [
    ['233 Canyon Road',1900,'Victorian Eclectic','','','Veteran Volunteer Fireman\'s Association',10.82,19.59,'E',2,0,1,3,128,1,'A bell tower set on a parapet gable dominates this two-story brick building. The Roman-arched entry includes a fanlight transom. The facade is enlivened by corbelled brick and raised segmental arched window openings. The northern section of the building is a later addition. Ottinger Hall was constructed by members of the Veteran Volunteer Fireman\'s Association as a social hall in 1900.'],
    ['207 Canyon Road',1892,'Victorian Eclectic/Eastlake','H. H. Anderson','','H. H. Anderson',10.48,17.55,'E',1,7,2,0,0,1,'Excellent Eastlake detailing characterizes this one-story frame cottage. The front gable and bay window retain most of the original trim, but a balustrade along the edge of the hip roof has been removed and the front porch altered. H. H. (Herman Holstein) Anderson, a native of Denmark, came to Utah as a member of the LDS Church in 1881. He initially worked as a laborer and carpenter before becoming an architect and builder. Anderson designed more than seventy buildings and homes in the city including several in the Avenues between 1891 and 1897.'],
    ['183 Canyon Road',1888,'Victorian Eclectic','','','George Blair',8.91,14.92,'E',2,0,1,0,0,1,'This two-story, stone-and-brick Victorian home includes a large arched window on the second floor. The segmented arched windows, Eastlake trim around the windows, and gable roof exhibit excellent design and craftsmanship. A massive porch added in the early twentieth century dominates the facade. Real Estate investor George E. Blair, who worked as a deputy county clerk and a manager of the White Star Oil Company, originally owned this home. According to family tradition, his wife, Nellie May Thatcher, designed the house in consultation with her uncle, Salt Lake City LDS Temple architect Truman Angell.'],
    ['252 Canyon Road',1880,'Second Empire','','','Helaman Pratt',12.62,21.34,'S',1.5,4,4,0,8,1,'Built before the construction of Canyon Road, this early one-and-one-half-story home faces downtown Salt Lake City. The Mansard roof, paired gabled dormers, wide-bracketed frieze, and Roman-arched window bays are characteristic of the Second Empire style. Helaman Pratt acquired this property from Joseph I. Kinsburg who ran a mill in City Creek Canyon. Pratt had helped settle the Muddy River area of Arizona and the Sevier area of Utah. In 1883 he left to serve on an LDS Church mission in Mexico.'],
    ['174 A Street',1883,'Italianate','','Charles J. Brain','Charles J. Brain',18.84,14.732,'W',1.5,0,2,0,0,1,'This home shows Italianate-style influence in its massing and decoration. The windows on the first floor have elaborate, round-topped pediments with carved panels. The second story has fish-scale-patterned shingles. The porch appears to be a later addition as it awkwardly cuts off the top of one of the window pediments. This home was built by Charles J. Brain, who built several properties in the Avenues.'],
    ['165 A Street',1903,'Classical Revival','John A. Headlund','','Joseph T. Richards',17.16,14.012,'E',1.5,0,1,0,0,1,'This is a good example of a shingle-sided, Classical Revival style home. It has a front pedimented gable with flared ends and a Palladian window. There is a curved, first-floor, front bay window, and a front porch with paired Ionic columns that extends out the south side of the house under a conical roof. This home was designed by noted Utah architect John A. Headlund and built for prominent Salt Lake City attorney Joseph T. Richards. Richards was an assistant United States attorney for the Utah Territory.'],
    ['140 A Street',1889,'Victorian Eclectic','','','Hannah Wells',18.84,11.589,'W',2,0,1,0,16,1,'This two-story brick Victorian home has a complex gable roof. Each gable is faced with patterned-wood shingles. The front porch is supported by Doric columns. Hannah Wells was the sixth plural wife of Salt Lake City mayor and LDS Church leader Daniel H. Wells when she had this home built. Initially her son Victor P. Wells resided in the home.'],
    ['183 A Street',1913,'Bungalow','','G. H. Adamson','Walter T. and Della Pyper',17.16,15.387,'E',1.5,0,0,0,8,1,'This is a one-and-one-half-story brick bungalow with a gable roof. The noncompatible addition to the original dormer adversely affects the architectural integrity of the home. This bungalow was built for Walter and Della Pyper. Pyper was the assistant secretary-treasurer of the Utah and Idaho Sugar Company. He also served as the Salt Lake County auditor.'],
    ['178 A Street',1885,'Queen Anne','H. H. Andersen','Charles E. Brain','James M. and Jane F. Barlow',18.84,15.321,'W',1.5,0,1,1,0,1,'This Queen Anne style home features a southwest tower with carving and dentil molding in the tower cornice. Later additions blend well with the original structure. The original Crager Iron Works fence surrounds the property. This home was designed by H. H. Andersen and built by Charles E. Brain for James and Jane Barlow. Brain built several homes in the Avenues.'],
    ['175 A Street',1884,'Queen Anne','','','Franklin D. and Emily\'s. Richards',17.16,14.798,'E',2,0,6,1,0,1,'This is a two-story, brick Queen Anne Victorian style home. A center tower over the entry has a steep gable roof, heavy cornice, and fish-scale, wood-shingle siding. The one-story, flat-roofed porch, with paired Ionic columns on brick piers, has been partially enclosed. This home was built for Franklin and Emily Richards. Richards was the general counsel for the LDS Church from 1880 until 1934.'],
    ['224 A Street',1911,'Bungalow','','Bettilyon Home Building Company','George D. and Emmaretta W. Pyper',18.84,18.99,'W',1,0,0,0,8,1,'This is a one-story, gable-roofed bungalow with a hip-roofed, front-center dormer. The wide front porch has been partially enclosed. Dense front foliage makes the home difficult to see. The first resident owners of this property were George and Emmaretta Pyper. Pyper, a well-known arts promoter in Salt Lake City, was manager of the Salt Lake Theater and the Mormon Tabernacle Choir.'],
    ['220 A Street',1912,'Craftsman Bungalow','Charles B. Onderdonk','J. M. Selmas','Frank M. and Eva Whitney',18.84,18.46,'W',1,0,0,0,9,1,'This gable-roofed Craftsman bungalow has a hip-roofed center dormer. The wide front porch has heavy corner columns of corbelled brick with wooden decoration at the tops. This home was designed by Charles Onderdonk and built as part of the Cobble Knoll development. The development was named after the cobblestones used for various exterior elements in the homes. It was sold to Frank M. and Eva Whitney.'],
    ['214 A Street',1912,'Craftsman Bungalow','Charles B. Onderdonk','Frank Schuyler','Daniel J. Lang',18.84,17.93,'W',1.5,0,0,0,9,1,'This one-and-one-half-story, gable-roofed Craftsman bungalow has an extended, shedroofed center dormer. The wide front porch has large, wood-paneled corner columns on a cobblestone railing wall. The small perch atop the roof is not original to the home. This home was designed by Charles B. Onderdonk and built as part of the Cobble Knoll development, named after the cobblestones used for various exterior elements in the homes. The stones were taken from Salt Lake City streets.'],
    ['238 A Street',1909,'Bungalow','','B. G. Smith','Henry F. and Gertrude Kimball',18.84,20.05,'W',1.5,0,0,0,0,1,'This one-and-one-half-story bungalow has a bay window on the front gable. The art glass in the window next to the front door and in the north windows is probably original to the home. A small gable on the porch marks the entry. This bungalow was built for Henry and Gertrude Kimball for three thousand dollars. Kimball was an art glass designer for the Bennett Glass Company for sixty-two years.'],
    ['235 A Street',1924,'Period Revival','Georgius Y. Cannon','','Alfred and Elizabeth McCune',17.16,19.839,'E',1.5,6,1,0,0,1,'This Period Revival style home has a unique, random-course wood-shingle roof. There is an elaborate terracotta sculpture relief around the front door featuring owls, flowers, and leaves. Georgius Cannon designed this home for Alfred and Elizabeth McCune. Can non, a great-grandson of Brigham Young, had a long and successful career as a residential architect. The McCunes never lived in this home as Elizabeth died before its completion.'],
    ['232 A Street',1911,'Bungalow','','','Sidney G. and Hattie Saville',18.84,19.52,'W',1.5,0,0,0,8,1,'This one-and-one-half-story, gable-roofed bun ow has a shed-roofed, front center dormer. The noncompatible dormer ridge was added in the mid-1970s. This bungalow was built for Sidney and Hattie Saville. Hattie was the sister of Emaretta Whitney Pyper, who lived next door at 224 A Street. Saville worked for twenty years with McCornick and Company bankers.'],
    ['420 A Street',1915,'Spanish Colonial Revival/Bungalow','','Grant and Bower Building Company','Mary Grant Judd',18.84,34.899,'W',1,4,0,0,0,1,'This one-story bungalow exhibits elements of Spanish Colonial Revival style. For many years the building was covered in siding that hid many of the original architectural elements. The siding was removed and the exterior restored in the late 1990s. Heber J. Grant\'s Grant and Bower Building Company built this home for Mary Grant Judd, Mr. Grant\'s daughter.'],
    ['370 A Street',1916,'Spanish Colonial Revival','','','Grant and Catherine Hampton',18.84,30.97,'W',2,4,1,0,0,1,'This two-story, hip-roofed, stucco home has Spanish Colonial Revival design elements. The symmetrical front facade includes fan lights over the first-floor windows and fan patterns in the second-floor transoms. This home was built for a successful Salt Lake City investment broker, Grant A. Hampton. Hampton worked for nearly thirtyfive years for the Consolidated Wagon and Machine Company before joining the investment firm of Ross Beason and Company. He was also a member of the Rotary Club, the Salt Lake Country Club, and the University Club.'],
    ['330 A Street',1911,'Pueblo Revival','Nils E. Liljenberg and Alvin F.','','',18.84,27.435,'W',1,4,5,1,0,1,'Sundberg original owner: Benjamin F. and Ardella Tibby This home is a rare example of Pueblo Revival style for Utah. The battered stucco walls, parapeted flat roof, and stepped-back upper-story tower are typical of this style. The firm of Liljenberg and Sundberg designed this home for Benjamin and Ardella Tibby. Tibby was a teacher at the Latter-day Saints College and later became a prominent educator in Southern California. Herbert Z. and Emma J. Lund purchased the home in 1920.'],
    ['442 A Street',1923,'Art Moderne/Bungalow','','','Alfred C. and Vera T. Callister',18.84,36.47,'W',1,8,5,0,0,1,'This is a one-story, hip-roofed bungalow with an Art Moderne front addition. There is a projecting gable over the entrance. This home was built for Alfred and Vera Callister. Callister was a prominent physician and surgeon in Salt Lake City and the founder of the Salt Lake Board of Plastic Surgery. He practiced at both LDS Hospital and Primary Children\'s Hospital.'],
    ['86 B Street',1908,'Prairie Style','Walter E. Ware and Alberto O.','','',22.965,7.202,'W',1.5,2,5,0,64,1,'Treganza builder: E. R. W. Terrion original owner: Lynville C. and Isabella M. Riter This apartment block is one of the best examples of Prairie-style architecture in Utah. The clinker brick exterior adds to the unique presence of this structure. The projecting eaves, flat roofline, and bands of art glass windows are typical of the style. A roof garden graced the building until 1964. Most of the interior architectural details have been removed over the past century.'],
    ['76 B Street',1905,'Craftsman','Walter E. Ware and Alberto O.','','',22.965,6.417,'W',2,0,2,0,0,1,'Treganza original owner: Levi Riter This two-story home has hip roofs with broad eaves supported by oversized brackets. The building is similar to 87 U Street, having been designed by the same architects during the same time period. Levi Riter, a mining engineer, hired the prominent Salt Lake City architectural firm of Ware and Treganza to design this home. Riter assisted in developing the adjacent Riter-Caithness Apartments. In 1932 the home was purchased by Harold C. and Elsie Brandley.'],
    ['67 B Street',1888,'Victorian Eclectic','','','Joseph E Caine',21.285,7.071,'E',1.5,0,1,0,128,1,'Composed of a small, main, hip-roofed block with three projecting two-story bays and a gabled, one-and-one-half-story rear wing, this house is notable for its unusual brick and stone decorations. A corbelled brick parapet runs around the edge of the roof. At the peak of the gables, the cornice rises into a single corbelled step above the ridgeline of the roof with checkerboard-pattern brickwork. This home was built for Joseph E. Caine. He was the manager of the Caine and Hooper Company, an insurance firm.'],
    ['119 B Street',1881,'Vernacular/Bungalow','','Joseph Chapman','Joseph Chapman',21.285,10.083,'E',1,0,0,0,0,1,'This home was originally a one-story vernacular cottage. It was remodeled into its current architectural style in the early 1920s. Brick mason and builder Joseph Chapman built this home for himself. In 1887 he sold the property to Jane A. Young Robbins, the niece of Brigham Young, who had been renting 129 B Street. She had a frame addi tion put on the home that year.'],
    ['116 B Street',1891,'Victorian Eclectic','','','John Cornelius Edwards',22.965,10.018,'W',1,0,1,0,16,1,'Several early renovations changed the street face of this Victorian home. Originally built as a one-story structure, a second story and the front bay window were added in 1896. Portions of the original one-story home can be seen in the changing tone of exterior brick. A 1924 remodel converted the home into a duplex and added the Bungalow-style porch. This home was built for John Cornelius and Frances Woodmansee Edwards.'],
    ['87 B Street',1900,'Colonial Revival','','','Priscilla Paul Jennings',21.285,7.601,'E',3,4,1,0,128,1,'Three gabled bays and three chimneys project from the main hip-roofed block of this three-story home. The gables are finished with stucco and decorative wood framing. The pediments are ornamented with modillion brackets. Two porches extend from the building. Priscilla Paul Jennings had this house built fourteen years after the death of her husband, businessman and former mayor William Jennings.'],
    ['129 B Street',1890,'Victorian Eclectic','','','Enos Daugherty Hoge',21.285,11.143,'E',2,0,1,0,0,1,'This two-story Victorian home has a gabled front bay window and a wood-paneled south-side bay window . The upper portion of the home is covered in patterned wood-shingle siding which flares out over the brick first story. This home was built for a prominent early Utah attorney. Enos Daugherty Hoge came to Utah after serving in the Union Army during the Civil War. In 1868 he was appointed associate justice of the Utah Territory. In 1874 he was one of the defense lawyers for accused and convicted director of the Mountain Meadow Massacre, John D. Lee.'],
    ['126-128 B Street',1883,'American Four Square','','Oscar M. Engdahl','Lewis and Elizabeth Martin',22.965,10.869,'W',2,0,2,0,16,1,'The Four Square type duplex incorporates an earlier 1883 vernacular structure. The earlier structure can be clearly seen from the side of the building. A broad, reconstructed porch covers the front facade. The oldest portion of this home was built for Lewis and Elizabeth Martin. Martin was vice president of the Cane Spring Consolidated Gold Mining Company operating in Tooele County.'],
    ['121 B Street',1887,'Victorian Eclectic','','','Ellen Brooke Ferguson',21.285,10.613,'E',1,4,1,0,0,1,'This Victorian cottage has a three-sided front bay window. Alterations have been made to the front entrance porch. The stucco finish is most likely not original to the home. Ellen Brooke Ferguson settled in St. George, Utah, with her husband, William Ferguson, in the late 1870s.'],
    ['167-169 B Street',1900,'Victorian Eclectic','David C. Dart','','Robert and Rachel Patrick',21.285,14.077,'E',2,0,1,0,16,1,'This two-story Victorian duplex building has two projecting bays with a recessed entry section. The front porch has dentil molding and Doric columns. Early Avenues merchant Robert Patrick hired prolific Avenues architect David C. Dart to design this duplex. Patrick lived on one side while he rented out the other. He also served as a city alderman and was in charge of early public tree plantings including those in the City Cemetery.'],
    ['157 B Street',1865,'Gothic/Vernacular','','','William Bell Barton',21.285,13.357,'E',1.5,3,6,0,0,1,'This rare, well-preserved example of Gothic Revival style pioneer architecture is the oldest remaining home in the A venues. The house is also known as the oldest remaining home in the city that could boast of argon gas lighting and indoor plumbing. The building has a steeply pitched roof and a protruding bay window supported by brackets. The foundation is granite left over from the Salt Lake LDS Temple construction. Stucco covers the original adobe walls, and several additions have been made to the structure.'],
    ['140 B Street',1892,'Victorian Eclectic','Samuel C. Dallas and William S.','','',22.965,11.589,'W',1.5,0,1,0,0,1,'Hedges builder: Shaw and Roakidge original owner: Henrietta D. Ellerbeck This home has a main hip-roofed block with two large chimneys. There is a projecting, rectangular center bay on the west side and an octagonal northwest corner bay. The home\'s original cast-iron fence runs along the street. This home was built for Henrietta D. Ellerbeck, a plural wife during the end of the polygamy period in Utah history. Her husband, Thomas W. Ellerbeck, was Brigham Young\'s chief clerk.'],
    ['216 B Street',1908,'Bungalow','','','Orvin Morris',22.965,18.202,'W',1.5,0,2,0,8,1,'This one-and-one-half-story bungalow exhibits elements of both the Craftsman and Neoclassical styles. The rafter ends are left exposed for decorative effect. The low, hip roof has two front dormers as well as two south-side dormers. Orvin Morris, an employee of the UtahIdaho Sugar Company, built this home on speculation but chose to live in the residence until 1918. The lower level was a separate apartment and rented out for most of the home\'s existence.'],
    ['181 B Street',1899,'Victorian Eclectic','Richard K. A. Kletting','William Crabbe','William Beer',21.285,15.321,'E',1.5,5,1,2,8,1,'This large, sandstone-and-brick Victorian home has complex roof geometry includ ing multiple dormers, metal ornamentation, and a fish-scale domed partial turret. Some of the home\'s extensive original art glass is still present. William Beer hired prominent Utah architect Richard Kletting to design this home. Kletting was the architect of the Utah State Capitol building. Beer was an influential Utah physician but also had mining interests.'],
    ['174 B Street',1889,'Queen Anne','Richard K. A. Kletting','','John A. and Florence N. Evans',22.965,14.732,'W',1,0,1,2,16,1,'A central tower is the main feature of this one-story Queen Anne home. The tower has a four-sided bell-shaped roof. John and Florence Evans had Utah Capitol architect Richard Kletting design their home. Evans was the general manager of the Deseret News . Two of the vans\'s children achieved prominence in Utah. David L. vans founded Evans Advertising while Richard L. Evans was a member of the Quorum of the Twelve Apostles for the LDS Church.'],
    ['251 B Street',1911,'Italian Classical','John H. Magdiels','John H. Magdiels','Mary A. and William J. Robinson',21.285,21.3,'E',1.5,0,5,0,0,1,'This home was one the first large, pouredconcrete residences built in Utah. The home alludes to the Italian Renaissance style. A balustrade rings the nearly flat roof, and the broad eaves have modillion brackets for decoration. The enclosed east porch has a tile roof and cornice with elaborate cast ornament. Mary and William Robinson had this home built at a cost of $4,500.'],
    ['238 B Street',1911,'Craftsman Bungalow','','Modern Home Building Company','Modern Home Building Company',22.965,20.05,'W',1,0,2,0,8,1,'This one-story home exhibits the classic low profile of a bungalow. The hip roof has a front center dormer, and the rafter ends are left exposed for decorative effect. The Modern Home Building Company built this home as an investment for $4,500. It was initially leased to John D. and Clarissa Y. Spencer, who bought the home five years later. Spencer worked for the New York Life Insurance Company and was the first manager of the Salt Lake Symphony.'],
    ['226-228 B Street',1907,'Victorian Commercial','','','William and Louise Stoneman',22.965,19.119,'W',1.5,0,5,0,32,1,'This commercial structure and residence are typical of those found in early twentieth-century neighborhoods throughout Utah. Unlike this building, most of these stores were located on corner lots in the A venues. The residential wing is set back from the street on the south side. Both structures have corbelled brick parapets around their flat roofs. English immigrants William and Louise Stoneman opened this store after initially operating a similar business at 444 West Fourth North.'],
    ['280 B Street',1883,'Italianate','','','Elizabeth Allredge Evans',22.965,23.571,'W',2,0,2,0,0,1,'This is a large, two-story, early Avenues home with Italianate detailing. A cornice with paired brackets runs under the eaves. The central front porch has been altered but retains a similar cornice. A widow, Elizabeth Allredge Evans, had this home built. Her husband, David W. Evans, had been an employee of the Deseret News.'],
    ['271 B Street',1915,'American Four Square/Prairie','','Young and Son','Olaf Thommasen',21.285,22.988,'E',2,0,2,0,0,1,'This two-story, Four Square type home shows Prairie-style influence in its massing and decoration. It has a low-pitch hip roof with projecting eaves. The front porch is supported by brick columns. Most of the front porch has been enclosed. Olaf Thommasen, an accountant for the Singer Sewing Machine Company, was killed in an automobile accident soon after moving into this home.'],
    ['269 B Street',1908,'Transitional Bungalow','','Carmon Brothers Builders','Winslow F. and Emily Smith',21.285,22.458,'E',1,0,0,0,0,1,'This home was built during a period when architectural styles in Utah were transitioning from Victorian Eclectic to the various bungalow styles. The Doric columns and small gable above the front porch carry forward some earlier architectural elements into this bungalow layout. Winslow and Emily Smith had this home built in 1908. Smith was the president of the LDS Ensign Stake for seventeen years. He spent most of his professional life as a life insurance agent for the Equitable Life Assurance Society.'],
    ['377 B Street',1926,'Cape Cod','','Vincent and Peterson Company','Christian L. Schettler',21.285,31.625,'E',1,0,0,0,0,1,'This one-story, brick, Cape Cod style home is unique to both the Avenues and Salt Lake City. During the 1920s small Tudor-style homes were more commonly built in the area. This home was built for Christian Schet tler, whose brother lived next door at 385 B Street. Several members of the Schettler family lived in this portion of the Avenues. Schettler was a member of the Salt Lake City Police Department and later served as deputy sheriff for Salt Lake County.'],
    ['301 B Street',1912,'Prairie','','','Murray C. and Alta Y. Godbe',21.285,25.798,'E',1.5,0,2,0,0,1,'The rectangular plan and hip roof has the general lines of a Prairie-style home. Over the front door is a curvilinear pedimented hood. The south end porch has been enclosed, and the northern attached garage is not original to the home. Murray and Alta Godbe had this home built on land originally owned by Robert Russell Anderson and Elizabeth Holland. Godbe was the general manager of the Ophir Mono Mining Company in Tooele County.'],
    ['283 B Street',1929,'Tudor Revival','','Noall Building Company','Loren W. and Mary Godbe Cibbs',21.285,23.768,'E',1.5,0,6,0,2,1,'This Tudor-style residence features a steepgabled entry bay. The arched front casement window has diamond panes of leaded glass. A chimney dominates the southeast corner of the home. The built-up front porch is a late-1950s addition. Loren and Mary Godbe Cibbs had this home and 277 B Street built as rental prop erties by the Noall Building Company.'],
    ['421 B Street',1911,'Bungalow','','','Karl L. Schettler',21.285,34.964,'E',1,0,2,0,8,1,'This one-story bungalow has a hip roof and front center dormer window typical of the style found throughout Utah. The paneledwood columns supporting the full-faced front porch have diamond-shaped decoration at the tops. Karl L. Schettler purchased this lot from Elizabeth Holland Anderson in 1908 and built this home for himself in 1911. He moved here from his family home at 215 B Street. Several members of the Schettler family lived in this portion of the Avenues.'],
    ['407 B Street',1909,'Craftsman Bungalow','','Effie R. Maddison','Lucian Ray',21.285,34.048,'E',1,0,2,0,8,1,'This one-story home with hip roof and front center dormer window is typical of the Bungalow style found throughout Utah. The roof flares out at the eaves. The full-faced front porch is supported by square wood columns. The rafter ends are left exposed for decorative effect, a typical feature found in Craftsman bungalows. Heber J. Grant, president of the LDS Church and a real estate developer, sold this lot and 403 B Street to Effie R. Maddison.'],
    ['385 B Street',1909,'Bungalow','David C. Dart','George Gray','G. Hermann Schettler',21.285,32.155,'E',1.5,0,2,0,8,1,'This one-and-one-half-story bungalow has a hip roof and front center dormer. The front porch is supported by wood-paneled columns. The window pattern in the dormer is a recent alteration. Notable Salt Lake City and Avenues architect David C. Dart designed this home, which was built by George Gray for Herman and Nettie Schettler. Several members of the Schettler family lived in this portion of the Avenues.'],
    ['75 C Street',1903,'American Four Square','','','Emma Spence Ellerbeck',25.41,6.351,'E',2,0,2,0,8,1,'This residence is a Four Square type home with some Craftsman details. The home has a hip roof with a front center dormer and exposed rafter tails. The front porch columns were replaced by iron posts in the 1960s. The front bay window has also been altered. The window shutters are not original to the home.'],
    ['68 C Street',1908,'Bungalow','','John W. A. Timms','Joseph M. and Clarissa Howell',27.09,5.958,'W',1,0,0,0,0,1,'This hip-roofed bungalow is a common Utah design. The original front windows have been removed and replaced with large picture windows. The front porch columns have been replaced by iron posts. John W. A. Timms built several homes in the Avenues. Joseph and Clarissa Howell were the first owners of this residence.'],
    ['33 C Street',1881,'Second Empire','','','William Harrison Culmer',25.41,3.274,'E',1.5,5,4,1,0,1,'Ornate details, such as the bell-curved Man sard roof, the mahogany entrance doors with hand-etched panes, and the carved sandstone lintels and pediments, characterize this home. The interior includes stencils and murals by artist Henry L. A. Culmer, the brother of the first owner. The ironwork on the towers and porches was added in the early 1900s. This home was built for William H. Culmer. He and his brothers were successful entrepreneurs in a variety of fields includ ing retail distribution of paints, oils, var nishes, ironwork, and art glass.'],
    ['86 C Street',1876,'Vernacular','','','Charles F. and Mary Ann Sansom',27.09,7.464,'W',2,3,1,0,0,1,'This adobe home has several additions. The two-story north wing has a simple, built-up cornice on the gable roof. Its massing is typical of the Federal style which is rare in Salt Lake City. The second-floor windows have Italianate pedimented lintels. The south wing has a Victorian Eclectic, projecting second-story bay window . The oldest portion of this residence was built for Charles F. and Mary Ann Sansom.'],
    ['85 C Street',1904,'American Four Square','','','Alphonso H. Snow',25.41,7.411,'E',2,0,2,0,8,1,'This residence is a good example of an American Four Square type home. The home has a hip roof with a front center dormer. The full-faced front porch has paired wooden columns. The second floor has a unique open corner porch which has since been enclosed. This home was built for Alphonso H. Snow, son of LDS Church president Lorenzo Snow . Mr.'],
    ['77-79 C Street',1903,'Dutch Colonial Revival','','','Brigham H. Roberts',25.41,6.881,'E',2,4,3,0,20,1,'This well-preserved two-story home has a hip roof and front gable with a unique stepped-up facade. There is also a two-story front porch supported by Doric columns. The exterior brick has been stripped and restored. This residence was built for Brigham H. Roberts. Roberts moved into this home, he was a General Authority for the LDS Church.'],
    ['122 C Street',1887,'Victorian Eclectic','','Joseph V. Brain','Heber J. and Vilate E. Romney',27.09,10.476,'W',2,0,1,0,0,1,'A two-story front bay with segmented roof is found on this Victorian home. Dentil molding runs under the eaves of the roof. The first-story windows have brick arches with projecting drip molding. Polygamist Heber J. Romney built this home for the first of his three wives, Vilate Ellen Romney. Originally the home was one story.'],
    ['117 C Street',1872,'Vernacular','','Samuel F. Neslen','Samuel F. and Eunice F. Neslen',25.41,10.024,'E',2,3,1,0,0,1,'This Vernacular home is one of the oldest standing structures in the Avenues. The one-story south wing and two-story north wing were most likely built at different times. Stucco covers the original adobe walls, and the current porch railings and supports are not original to the home. Samuel F. and Eunice F. Neslen were LDS converts from England. A skilled carpenter, Mr.'],
    ['111 C Street',1900,'Victorian Eclectic','','George Morrow','William H. and Eunice Neslen Foster',24.915,9.659,'E',1.5,0,1,0,0,1,'This pattern-book design is common in two-story , Victorian-style Avenues homes. The gable has fish-scale-pattern, wood-shingle siding and is supported at the corners by large decorative brackets. There is a diamond-shaped window above the front porch. The home was built for William H. Foster, renowned as a highly skilled wood-worker. A convert to the LDS Church, Mr.'],
    ['161 C Street',1878,'Vernacular','','','John H. Rumel Jr.',25.41,13.815,'E',1,0,0,0,0,1,'This is a Vernacular cottage with several additions. The original home is one story with two gable-roofed wings forming an L-shaped pattern. John H. Rumel Jr. built this cottage for himself. Rumel was originally a carpenter for the Union Pacific Railroad but later became a teller for the Deseret National Bank. From 1890 until 1901, several members of the Beatie family resided here.'],
    ['153 C Street',1895,'Queen Anne','Richard K. A. Kletting','Wright and Bonnerud','William T. Dinwoodey',25.41,13.095,'E',1,0,1,1,0,1,'The massing of this home is typical of the Queen Anne style. A one-story turret on the southeast corner of the building dominates the facade. Utah Capitol architect Richard K. A. Kletting designed this home for William T. Dinwoodey, who was the son of Henry Dinwoodey, the founder of Dinwoodey Furniture. William worked for his father for many years before starting a mining brokerage firm. In 1900, he sold the home to Joseph Enzensperger, who operated the Oxford Saloon.'],
    ['138 C Street',1926,'Tudor Revival','','Thomas L. Newton','John and Barbara Rosell',27.09,11.72,'W',1,1,6,0,2,1,'This Tudor cottage is a good example of in-fill development in the Avenues in the late 1920s. The home has a small, gabled, arched entry. The walls are covered in random red and yellow bricks. Salt Lake City contractor Thomas L. Newton built this cottage, along with 130 and 134 C Street, on speculation. He sold this home to John and Barbara Rosell.'],
    ['176 C Street',1873,'Vernacular/Greek Revival','','','John Wardrobe Jr.',27.09,14.667,'W',1,3,0,0,0,1,'This is a heavily remodeled vernacular cottage. The gable roof has returns on the ends. The rear adobe structure was built in 1887. A 1970s remodel is responsible for the aluminum siding, metal windows, rock facade, and front door. John Wardrobe Jr. built this home for himself.'],
    ['175 C Street',1906,'Dutch Colonial Revival','','','Andrew M. Gordon',25.41,14.875,'E',1,0,3,0,0,1,'The gambrel roof of this one-and-one-half-story cottage is typical of the Dutch Colonial Revival style. There is unusual stick work in the gable. Andrew M. Gordon, a tailor, was the first resident of this home. Upon his death, the property was sold to Richard H. Jones in 1916. Jones was an executive with the Utah Power and Light Company for forty-two years.'],
    ['167 C Street',1873,'Vernacular','','','Edward E. Shoebridge',25.41,14.345,'E',1.5,0,0,0,0,1,'This is a simple Vernacular structure. The off-center front porch with Doric columns was a later addition to the home. The glass block sidelights date to the 1940s. The oldest portion of the home was built for Edward Shoebridge, an English immigrant who was successful in local business and in the mining industry. He added the 1887 addition to the rear of the home.'],
    ['218 C Street',1889,'Vernacular','','','Esther F. N. Dean',27.09,18.333,'W',1,0,0,0,0,1,'This small, adobe vernacular cottage is a good example of the earliest housing type in the Avenues. The windows have arched openings with corbelled drip molding. The original porch columns have been replaced by iron posts. This home was built for Esther Dean, the widow of Samuel Dean. Dean had been a convert to the LDS Church and came to Utah in 1853.'],
    ['217 C Street',1905,'Victorian Eclectic','','Goddard Investment Company','William and Hannah Hardy',25.41,18.399,'E',1,0,1,0,0,1,'The design of this Victorian cottage was mostly likely taken from a pattern book. The home is similar in style to many other Avenues cottages from this time period. This home and 215 C Street were built by the Goddard Investment Company for William and Hannah Hardy, who had the homes built for their two sons. The Hardy family lived at a now-demolished adobe home at 281 Fourth Avenue. These homes are an example of the breaking up of the original quarter-blocks in the Avenues.'],
    ['177-181 C Street',1873,'Vernacular','','William Robinson','William Robinson',25.41,15.405,'E',1.5,0,0,0,0,1,'These attached vernacular structures were heavily remodeled in 1910, including the addition of the casement windows and heavy columned porch. Carpenter William Robinson was responsible for some of the interior woodwork of the Salt Lake City LDS Temple. Robinson, a polygamist, built this residence for himself and his two wives. Frank and Elizabeth Sugden bought the property in 1905. Sugden made several changes to the home in 1910 and split the building into apartments in 1923.'],
    ['268 C Street',1909,'Classical Revival','Joseph Jensen','George Trobridge','Washington W. Taylor',27.09,22.458,'W',2,0,1,0,64,1,'This flat-roofed, two-story apartment block shows Classical Revival decoration. The front facade is topped by a brick parapet and has modillion brackets. The central entry is flanked by two heavy, one-story porches. An early example of apartment construction in the Avenues, this building also represents the shift to multifamily housing in the area. Washington W. Taylor developed this apartment block as an investment.'],
    ['265 C Street',1903,'Victorian Eclectic','','','Richard and Emma Latimer',25.41,22.524,'E',2,6,1,0,0,1,'This two-story Victorian home has a projecting, gabled front bay. The front gable has wood-shingle siding and a half-round window. The front porch, which had been severely modified, has been recently restored. This home was built for Richard and Emma Latimer. Latimer was an employee of the ZCMI department store for fifty-three years.'],
    ['229 C Street',1896,'Italianate','','','Brigham J. and Edith Hyde Clayton',25.41,19.446,'E',2,0,2,0,0,1,'This two-story home is a good example of Italianate architecture. The hip roof has a bracketed cornice with dentil molding. This residence was built for Brigham J. and Edith Hyde Clayton, who maintained ownership of the property until 1903. Arthur and Hannah Winter purchased the home in 1906. Winter was a clerk for the LDS Church and later in life served on boards of several church-owned businesses.'],
    ['327 C Street',1893,'Victorian Eclectic','','William S. Glade','William\'s. and Annie Glade',25.41,27.107,'E',1,0,1,0,0,1,'This home is an example of an early Avenues remodel. The residence was originally built as a Victorian cottage. The jerkin-head roof was added in 1910 to try to give the home a Dutch Colonial bungalow look. William\'s. Glade built this home for his family.'],
    ['317 C Street',1898,'Victorian Eclectic','','','Henry C. and Emma C. Barrell',25.41,26.256,'E',1,0,1,0,0,1,'This one-story Victorian cottage was heavily remodeled in the mid-twentieth century. The exterior is covered in asbestos siding and the windows have been replaced. This home was built for Henry and Emma Barrell. Barrell was the bodyguard for LDS Church president John Taylor. He later worked as a foreman for the Utah Central Railroad and a security guard at the Denver and Rio Grande Railroad shops.'],
    ['272 C Street',1895,'Victorian Eclectic','','Pacific Lumber Company','Edward L. and Mary E. Sloan',27.09,22.988,'W',1.5,6,1,0,0,1,'A 1917 Prairie-style porch dominates the faade of this one-and-one-half-story Victorian home. The front gable has wood-shingle siding and a round window. The home was built for Edward and Mary Sloan. Sloan, a prominent insurance executive in Salt Lake City, worked for several companies before starting the Sloan Insurance Agency. He also served as secretary of the first Independent Telephone Company in Utah.'],
    ['453 C Street',1909,'Craftsman/American Four Square','','Salt Lake Security and Trust Company','Elof N. Engberg',25.41,37.78,'E',2,0,2,1,0,1,'This Four Square home exhibits detailing typical of the Craftsman style. The unique second-story corner bay windows are a common design element found in Craftsman homes in the northwestern part of the United States. The home at 1176 Second Avenue is similar in design. Elof Engberg, a framing carpenter, bought this home from the Salt Lake Security and Trust Company, which built this home and the two heavily altered homes immediately to the north. A rare tornado that passed through the neighborhood in 1999 severely damaged this building.'],
    ['337 C Street',1905,'Victorian Eclectic','','','Hyrum H. and Margaret E. Derrick',25.41,28.3,'E',1.5,6,2,0,8,1,'This one-and-one-half-story Victorian house has a main hip roof with a gabled front dormer. The front porch has barge boards covered in wood-shingle siding and is supported by Doric columns. This Victorian cottage was built for Hyrum and Margaret Derrick. Derrick was a clerk for the ZCMI department store. Margaret Derrick was a member of the Glade family, which built several homes in this area including 321, 323, 329, and 337 C Street.'],
    ['331 C Street',1879,'Eclectic','','James Glade','James Glade',25.41,27.77,'E',2,5,1,0,0,1,'This structure incorporates an 1879 vernacular home set back from the street. A 1921 ad dition converted the home into apartments. Behind the brick, two-story enclosed porch is an early concrete block wall with large, plain-faced blocks and panel-faced quoins at the corners. At least ten homes in this portion of the Avenues are partially or completely built of concrete blocks. This may in dicate an early manufacturer of this material may have lived in the area.'],
    ['69 D Street',1908,'Craftsman Bungalow','David C. Dart','Jacob Jensen','Culbert L. Olson',29.535,6.024,'E',1,0,0,0,0,1,'This Craftsman bungalow has a porch supported by wooden columns. Rafter tails are left exposed as is typical of this style. Noted architect David C. Dart designed this home for Culbert L. Olson, an attorney and political activist. From 1916 until 1920, Mr. Olson served in the Utah State Senate as a Democrat and fought for many Progressive causes.'],
    ['66 D Street',1892,'Queen Anne','Vin Crola','Warren Brothers','John Farrington Cahoon',31.215,5.893,'W',2,0,1,2,0,1,'This large, ornate, Queen Anne home features a second-story turret. The domed roof was restored in the late 1990s. Art glass can be found in several transoms and on a first-floor window under the porch. Contractor John F. Cahoon was the home\'s first owner. His father had also been a contractor and worked on the LDS Temple in Nauvoo, Illinois.'],
    ['38 D Street',1904,'American Four Square','John A. Headlund','Salt Lake Building Company','Joseph John Daynes',31.215,3.47,'W',2,0,2,0,16,1,'This is a brick, Four Square type home. At the corners of the home, every fourth brick course has been corbelled out suggesting pilasters. They are topped by carved wooden capitals. John A. Headlund designed this home for Joseph John Daynes, a prominent early Utah musician. He became the first organist for the Mormon Tabernacle Choir at the age of sixteen.'],
    ['86 D Street',1905,'Victorian Eclectic','','','William D. and Susan D. Ritter',31.215,7.53,'W',2,0,1,0,0,1,'This is a two-story, late Victorian home most likely of pattern-book design. A two-story segmental bay projects from the front faade. There is a small bay window on the second story. The front porch has been removed from the structure. This home was built for William and Susan Ritter.'],
    ['83 D Street',1922,'Bungalow','','T. L. Newton','Niels Anthon',29.535,7.145,'E',1,0,0,0,16,1,'This brick bungalow has a main jerkin-head roof and jerkin-head front porch. The front porch is supported by paired brick columns. It was built as an over-under duplex. This home was built for Niels Anthon, a cabinetmaker. About 1942, the home was rented and eventually purchased by Henry Kasai, who came to Utah to work for the New York Life Insurance Company.'],
    ['80 D Street',1871,'Italianate','','','Charles R. Savage',31.215,6.94,'W',1.5,3,2,0,0,1,'This home shows elements of Italianate design. It has the characteristic rectangular massing, low roof pitch, and a strong paneled and bracketed cornice of wood. This home began as a small adobe vernacular structure. Charles R. Savage sold his oxen when he arrived in Utah in 1860 to buy this lot near the corner of Second Avenue and D Street. Eleven years later he built his home here, adding on to the original structure as his wealth grew.'],
    ['167 D Street',1883,'Victorian Eclectic','','','Margaret A. T. and George Romney',29.535,14.208,'E',2,0,1,0,0,1,'This home has a two-story, gable-roofed main section with the gable facing the street. Much of the home\'s decoration was covered in asbestos siding in the 1950s. The siding has since been removed and the exterior restored. The wooden front bay window retains its Victorian detailing. Prominent Avenues leader and businessman George Romney built this home for Margaret Ann Thomas Romney, one of his plural wives.'],
    ['121 D Street',1890,'Victorian Eclectic','','','George L. Savage',29.535,10.345,'E',1,0,2,0,0,1,'This Victorian cottage has a truncated hip roof and a projecting front bay. The bay has a bracketed cornice and bay window. This home was built for George L. Savage, who was the son of Salt Lake City\'s leading early photographers, Charles R. and Annie A. Savage. He eventually worked in the family business. Savage remained in the home until 1900.'],
    ['89 D Street',1890,'Commercial','','','Romney Brothers and Company',29.535,7.675,'E',1.5,0,5,0,32,1,'This commercial structure is representative of many small grocery stores that served the Avenues from the late nineteenth cen tury until the 1950s. This building has remained open as some type of store since its construction. Romney Brothers and Company opened this general store about 1890. The company was led by three brothers, Heber J., George J., and Miles A. Romney, and family friend, Nephi Y. Scofield. In 1898 the Romney family sold the store.'],
    ['214 D Street',1908,'American Four Square','','W. J. Dean','George F. and Susannah Hill Evans',31.215,17.875,'W',2,0,2,0,0,1,'This two-story, Four Square type home exhibits Neoclassical influences. Doric columns support the front porch that covers the face of the home. George F. and Susannah Hill Evans hired W. J. Dean to build this home soon after they were married. The land was acquired from Mr. Evans\'s father.'],
    ['188 D Street',1908,'Craftsman Bungalow','David C. Dart','','James P. Sharp',31.215,15.845,'W',1,0,0,0,10,1,'This Craftsman bungalow has a center balcony dormer and half-timber decoration on both the north and south gables. The first-floor porch is supported by paired wooden columns and has exposed brackets that are typical of the style. The home was designed by noted architect David C. Dart for James P. Sharp, a Utah historian and authority on the Pony Express. Sharp served as director for several companies including the Pleasant Grove Canning Company, Standard Furniture, and the State Bank of Park City. He was also an early and long-time leader of the Boy Scouts in the state.'],
    ['176 D Street',1888,'American Four Square','','James Sabine','James Sabine',31.215,14.863,'W',2,0,2,0,0,1,'This large, two-story Avenues home has a hip roof and broad eaves. The upper walls have wood-shingle siding while the first story is red brick. The second story of the current structure was added in 1902. A local contractor, James Sabine, built this home for his family. He sold the property in 1897 to John F. Bennett.'],
    ['231 D Street',1912,'Bungalow','Lewis Telle Cannon and John Fetzer','J. R. Singleton','Edwin Quayle Cannon',29.535,19.387,'E',1,0,2,0,8,1,'This bungalow has a hip roof and front center dormer typical of the style. The front porch is supported by brick pillars and square columns with Prairie-style decoration on top. The home was built for Edwin Quayle Cannon, son of LDS Church president George Q. Cannon. Edwin was the president of the Salt Lake Stamp Company and also served as director of the Utah Manufacturers Association and president of the Salt Lake Exchange Club. His brother, Lewis Telle Cannon, who designed the home, was a prominent architect in the city.'],
    ['225 D Street',1905,'Victorian Eclectic','','Anderson Realty Company','William P. and Florence Fowler',29.535,18.857,'E',1,0,2,0,8,1,'This Victorian cottage has a hip roof that flares out at the eaves. A segmental dormer projects from the front of the roof. The front porch is supported by Doric columns. The Anderson Realty Company constructed and sold numerous homes throughout the Avenues. This home was sold to William and Florence Fowler.'],
    ['215-217 D Street',1885,'Greek Revival','','','George Reynolds',29.535,18.268,'E',1.5,3,1,0,0,1,'The heavy cornice and returns on the gables of this adobe house show the influence of the Greek Revival style. Additions were made to this home in 1905 and 1920. The home\'s first owner was George Reynolds, who served as secretary to LDS president Brigham Y oung. Amelia Jane Schofield became Mr. Reynolds\'s second wife in 1874, and this marriage became a test case for the 1862 federal antibigamy law.'],
    ['275 D Street',1906,'Victorian Eclectic','','William D. Pinney','William D. and Sophia Pinney',29.535,23.375,'E',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home is of pattern-book design. The small, projecting front gable has large returns with a carved sunburst panel above framing a small window. The original wood front porch columns were replaced with wrought iron ones in the 1960s. The porch has now been restored. William D. Pinney was a patternmaker at Silver Brothers Iron Works Company when this home was built.'],
    ['254-256 D Street',1913,'Second Renaissance Revival','','','Clayton T. Thatcher and Martha J. Hines',31.215,21.607,'W',2,0,5,0,80,1,'This is a two-story apartment block representing the early trend toward multifamily housing in the neighborhood. The flat roof has a brick parapet. The second story has narrow, corbelled-brick belt courses resembling rustications, and a wider belt course separates the first and second stories. Clayton Thatcher was secretary-trea surer of Clayton Piano Company and Martha Hines was the wife of Frank Hines. They built this building as a joint investment project.'],
    ['236 D Street',1866,'Vernacular','','','Henry and Ann\'s. Puzey',31.215,19.905,'W',2,3,1,0,0,1,'This vernacular structure may contain an earlier adobe home. The one-story, stuccocovered wing is most likely the 1866 portion of the home. The two-story portion of the home was covered in aluminum siding in the 1950s. The siding has been removed and stucco covers the original adobe. Henry and Ann Puzey came to Utah as Mormon converts in 1866 and acquired a quarter of this block.'],
    ['289 D Street',1909,'Craftsman Bungalow','William J. Cannonville','W. Scott Weiler','William D. and Alice N. Harris',29.535,24.175,'E',1,0,0,0,0,1,'A scalloped cornice runs along the front of the main roof on this one-story Craftsman bungalow. Developer W. Scott Weiler built this home and 287 D Street as investments. This home was sold to William D. Harris, who was a clerk for the Oregon Short Line Railroad and later a controller for the Portland Cement Company. The Harris family remained in the home until 1962. e street.'],
    ['78 E Street',1874,'Vernacular','','','John Squires',35.34,6.875,'W',1,0,0,0,0,1,'This plain, one-story vernacular cottage is devoid of almost all stylistic ornament with the exception of the Greek Revival returns on the gables. The shutters on the facade and the columned entrance pergola are not original to the home. John Squires was deeded this property from the mayor\'s office in 1870. Squires was a barber, serving as Brigham Young\'s personal barber. He had four wives.'],
    ['77 E Street',1911,'Craftsman/Tudor Revival','Lewis Telle Cannon and John Fetzer','','Martha T. Cannon',33.66,6.947,'E',1.5,0,6,0,2,1,'The design of this gable-roofed home is a mix of popular styles. The front facade includes half-timbered gable decoration typical of the Tudor Revival style. The front porch is supported by Craftsman-style, battered wood columns. Lewis Telle Cannon\'s architecture firm designed this home for his mother, Martha Telle Cannon. She was a widow and fourth wife of former LDS Church president George Q. Cannon.'],
    ['75 E Street',1906,'Craftsman/American Four Square','','','Thomas Marioneaux',33.66,6.417,'E',2,5,2,0,0,1,'This home is one of the earliest in the Avenues to show Craftsman detailing. The roof of the house flares out to form broad eaves which are supported by oversized exposed brackets. The front porch has paired wood columns on a sandstone foundation. This home was built for Thomas Marioneaux, a prominent attorney in Salt Lake City who served briefly as district attorney. Ralph D. Pomeroy purchased the property in 1917.'],
    ['162 E Street',1911,'Victorian Eclectic/Bungalow','','Henry Luff','Henry and Lovina Luff',35.34,13.75,'W',1,0,0,0,0,1,'This one-story, gable-roofed cottage was built as a bungalow with Victorian detailing. The year 1911 was very late to be adding Victorian style to a home. The front porch has been altered. Henry Luff built this home for his family. Luff was a carpenter and had worked on the Salt Lake City LDS Temple and Tabernacle.'],
    ['87 E Street',1890,'Queen Anne','','','Parley L. Williams',33.66,7.477,'E',1.5,0,1,0,4,1,'When this home was built, it was one of the largest mansions in the Avenues. It has extensive carved stonework and an elaborate wraparound porch with knob-and-spindle balustrades. Leaded glasswork can be found in the major windows. The home was condemned in the late 1980s due to an advanced state of disrepair but has since been restored. The first owner of this mansion was Parley L. Williams, a general counsel for the Oregon Short Line Railroad.'],
    ['82 E Street',1909,'Commercial','','','Thomas G. Allen',35.34,7.405,'W',2,0,5,0,32,1,'This is a two-story commercial structure that has had residential use. An older adobe section at the rear of the building most likely dates back to the 1870s. Thomas G. Allen was a contracting electrician who did a variety of electrical wiring repair and installations. He is known to have installed some of the original wiring for the Salt Lake LDS Temple. This building housed the T. G. Allen Electric Supply Company until 1934 when William O. Bennett purchased this building and the home at 78 E Street.'],
    ['178 E Street',1873,'Queen Anne','','','William and Martha Lambourne',35.34,14.863,'W',1.5,0,1,1,0,1,'A tall, rectangular tower with pyramidal roof is the main architectural feature of this Queen Anne mansion. The elaborate front gable has a metal finial, carved-panel fascia boards, and a large sunburst panel. It took five years to complete construc tion of this home for William and Martha Lambourne, who came to Utah in 1866. Lambourne was a wallpaper hanger and designer. Joseph J. Daynes, the first LDS Tabernacle organist, lived here briefly in 1889 before moving to 38 D Street.'],
    ['168 E Street',1903,'Victorian Eclectic','','','William W. and Hermia P. Rogers',35.34,14.28,'W',1.5,6,1,0,0,1,'This is a one-and-one-half-story Victorian cottage. The complex roof massing shows the influence of the Queen Anne style. The multiple gables are covered in wood-shingle siding. The front porch is supported by Doric columns. The original fencing from Salt Lake City\'s Crager Iron Works runs along the street.'],
    ['167 E Street',1903,'Victorian Eclectic','','','George E. and Elizabeth O. Romney',33.66,14.077,'E',1.5,6,1,0,0,1,'This is a Victorian home with a projecting front bay. The front gable is covered in wood-shingle siding. The front porch has been removed from the home. George E. and Elizabeth O. Romney moved from 359 Third Avenue to this new home upon its completion in 1903. He was a son of prominent Avenues businessman and church leader George Romney.'],
    ['206 E Street',1881,'Second Empire','','Brice W. Sainsbury','Brice W. and Martha Z. Sainsbury',35.34,17.286,'W',1.5,0,4,0,0,1,'The mansard roof of this home is a common trait of the Second Empire style. Homes with large mansard roofs are rare in the Avenues. The design of this home was taken from a popular pattern book of the period, A. J. Bicknell\'s The Village Builder. The original fence by Crager Iron Works of Salt Lake City runs along the street. Music is a common theme running through the history of this home.'],
    ['188 E Street',1889,'Victorian Eclectic','','','Martha Wernham Lambourne',35.34,15.78,'W',1,0,2,0,0,1,'This one-story Victorian cottage has multi-ple hip roofs. Several additions have been made to the home. The first resident of this home was Martha Wernham Lambourne, widow of William Lambourne and the mother of thirteen children. She lived here until her death in 1912. Eugene A. Lambourne inherited the home from his mother.'],
    ['185-187 E Street',1875,'Italianate/Commercial','','','William W. Salmon',33.66,15.78,'E',2,0,5,0,48,1,'This is a two-story, gable-roofed house in the Italianate style. The house has heavy, bracketed cornices with returns. The one-story, wooden front bay has pilasters, dentil molding, and delicate brackets. The north side of the home is cut off by the adjoining commercial structure which was added in 1909. William W. Salmon lived in this residence and operated a meat market from a frame building on the corner of the block.'],
    ['321 E Street',1907,'Victorian Eclectic','','','Van D. and Elizabeth Spalding',33.66,26.649,'E',2.5,6,1,0,16,1,'This two-and-one-half-story late Victorian home has two projecting gables, each faced with wood-shingle siding. A projecting belt course runs around the house at the top of the second story. Built in 1907, this home was one of the last Victorian-style residences built in the Avenues. Van D. and Elizabeth Spalding had the home built for four thousand dollars. Spalding was involved in mining, real estate, and the manufacturing of farm equipment.'],
    ['307 E Street',1890,'Victorian Eclectic','','Taylor, Romney, and Armstrong','James W. Wright',33.66,25.798,'E',1,0,1,0,0,1,'This one-story Victorian cottage is most likely from a pattern-book design. The bay has a large front window with elaborate Italianate decoration and a sunburst carving. The house is covered with aluminum siding and the porch columns have been replaced by iron posts. 303 E Street was built by the same developer. James W. Wright was a carpenter employed by the Taylor, Romney, and Armstrong construction firm. He had done a lot of carpentry work on the Salt Lake City LDS Temple.'],
    ['277 E Street',1908,'Bungalow','William J. Cannonville','Goddard Investment Company','Orson D. Romney',33.66,23.375,'E',1,0,2,0,8,1,'This bungalow has a hip roof and a front center dormer. The front porch is supported by square wooden columns. It is similar to 279 E Street which was built by the same developer. Architect William J. Cannonville designed this home and several others on this block for Orson D. Romney and the Goddard Investment Company. Romney, part of the prominent Romney family of Avenues business and church leaders, owned the George Romney Lumber Company.'],
    ['337 E Street',1905,'Victorian Eclectic','','','Edward R. and Bertha P. Phelps',33.66,27.827,'E',1,0,1,0,0,1,'This one-story Victorian cottage has been heavily remodeled. An oversized picture window has replaced the original bay window. The home\'s original entry has also been glassed in. This home was built for Edward and Bertha Phelps. Phelps was the traffic manager and assistant manager for the Continental Oil Company, freight and passenger agent for the Oregon Short Line Railroad, and manager for the Tooele County Railroad.'],
    ['322 E Street',1888,'Victorian Eclectic','','','Andrew J. Clift',35.34,27.369,'W',2,7,1,0,0,1,'The rear, two-story, gable-roofed section was added in 1914 to this Victorian cottage. The home is covered in shiplap wood siding. The original front porch columns have been replaced by iron posts. This home was built for Andrew J. Clift, who was the first Caucasian child born at Cove Fort, Utah. At age fourteen he became a stage driver, and later drove the first mule-drawn streetcars in Salt Lake City.'],
    ['64 F Street',1883,'Victorian Eclectic','','','Charles W. and Fanny Steed Stayner',39.465,5.631,'W',1.5,4,1,0,16,1,'Several additions to the front of this home\'s facade have obscured the home\'s original appearance. Charles W. Stayner returned from an LDS Church mission in 1883 and moved into this home. He was a practicing attorney and one of the founders of the Utah and Idaho Sugar Company. He lived in this home only briefly before moving to the now-demolished 465 First Avenue. He maintained this home as a rental until it was sold to Mary V. Hempstead in 1894.'],
    ['35 F Street',1928,'Mediterranean','','McGregor Brothers Construction','',37.785,3.274,'E',6,4,1,0,64,1,'Company original owner: Charles R. McGregor This six-story apartment building exhibits elements of Mediterranean style. It has a broken parapet with a red tile cornice. The attached garage was one of the first such structures built in Utah. Charles R. McGregor built this apartment block at a time when multifamily residential construction was accelerating in the Avenues. The brick exterior of the structure has been well maintained.'],
    ['34-40 F Street',1901,'Victorian Eclectic','','','Rebecca B. Daynes',39.465,3.405,'W',1.5,6,1,0,16,1,'This duplex features a U-shaped gable roof. The front facade\'s two gables have fishscale, wood-shingle siding. The duplex was built in 1901 for Rebecca B. Daynes, a plural wife of John Daynes. Daynes, a pioneer music and jewelry dealer, was the founder of the Daynes Jewelry and Optical Store. Daynes lived on one side of the duplex.'],
    ['118 F Street',1905,'American Four Square','','Anderson Realty Company','Lillias Staines',39.465,10.083,'W',2,0,2,0,8,1,'This Four Square type home has a main hip roof with a front center dormer. A corbelled belt course of rough-faced brick runs along the bottom of the second-story windows, with another course running along the top of the first-story windows. The front porch has Doric columns. The Anderson Realty Company was one of the largest developers of Avenues homes. They built this home and several others nearby.'],
    ['78 F Street',1902,'American Four Square','','','Perry J. Anson',39.465,6.744,'W',2,0,2,0,0,1,'This classic Four Square home replaced an earlier adobe structure. The home has had its original porch removed, and the entrance details and shutters are later additions. Perry J. Anson, owner of Anson Real Estate, was the first owner of the home. William Murdoch, owner of the adjacent Murdoch Grocery, purchased the residence in 1923. He was also active in the Utah Retail Grocers Association and the Salt Lake Chamber of Commerce.'],
    ['70 F Street',1908,'Commercial','','','David L. and William Murdoch',39.465,6.161,'W',1,0,5,0,32,1,'This one-story commercial building was built as a neighborhood grocery store. The facade remains in original condition with the exception of some mid-twentieth-century stone veneer on the lower wall. The building is representative of many small stores built throughout Salt Lake Valley in residential areas prior to the advent of the supermarket. David L. and William Murdoch opened the Murdoch Grocery here in 1908. The grocery, known to be popular with the owners of the large mansions on nearby South Temple, operated until 1942.'],
    ['129 F Street',1911,'Craftsman Bungalow','','','William J. and Inez Leaker',37.785,10.869,'E',1,2,0,0,0,1,'This Craftsman bungalow has walls covered in wood-shingle siding. There is clinker brickwork on the chimney and lower facade. The extensive original woodwork remains on the interior of the home. William and Inez Leaker replaced an older frame cottage with this home. Leaker was a real estate agent.'],
    ['121 F Street',1904,'Victorian Eclectic','','Anderson Realty Company','Fred A. Price',37.785,10.22,'E',1.5,6,1,0,0,1,'The roofline of this home flares out over the boxed eaves. The front gable has patterned, wood-shingle siding. There is a wood segmental bay window above the Doric-columned front porch. The Anderson Realty Company, owned by John G. and James M. Anderson, was a prolific development company in the Avenues, building several homes in this area. Fred A. Price purchased this home upon completion and maintained it as a rental property.'],
    ['119 F Street',1905,'American Four Square','','Anderson Realty Company','Ella and Milton E. Price',37.785,9.69,'E',2,1,2,0,8,1,'This yellow brick, Four Square type home has a main hip roof with a front center dormer. Corbelled brick quoin topped with carved wooden Ionic capitals grace the corners. The Anderson Realty Company, owned by John G. and James M. Anderson, was a prolific development company in the Avenues. Ella and Milton Price purchased the home upon completion. Horace H. Walker, city editor for the Deseret News , purchased the property in 1921.'],
    ['174 F Street',1909,'American Four Square','G. W. Eldredge','J. G. Briggs','Charles A. and Emma Lambourne',39.465,14.865,'W',2,0,2,0,8,1,'This is a two-story, brick Four Square with a hip roof and front center dormer. The front porch is supported by wood Doric columns. The home was built for Charles and Emma Lambourne. Lambourne was an employee of the U.S. Postal Service. Several homes in the Avenues were built for members of the Lambourne family.'],
    ['170 F Street',1880,'Vernacular','','','Amanda M. Worthen',39.465,14.335,'W',1,0,0,0,0,1,'This small cottage has an L-shaped floor plan with extensions across the rear of the building. The front windows are framed by raised brick arches, and the arch keystones are ornamented with a star design. This home was built for Amanda Worthen, the widow of John Worthen. They had previously lived at 170 D Street. In 1923 Thomas Latimer, a metallurgist, purchased the property and constructed the rear additions.'],
    ['134 F Street',1909,'American Four Square','John A. Headlund','Hess Builders','Mary L. Parke',39.465,10.942,'W',2,0,2,0,8,1,'The hip roof of this classic Four Square flares out at the eaves. The front center dormer is also typical of the style. A corbelled brick course separates the first and second floors. Prominent Salt Lake City architect John A. Headlund designed this home for Mary L. Parke, the widow of William H. Parke, a farmer. She lived here with her children until 1919 when she started renting out the home.'],
    ['188 F Street',1922,'Prairie Bungalow','','','Leonard J. and Mabel Bratager',39.465,15.925,'W',1,0,2,0,0,1,'This brick, one-story bungalow is typical of the Prairie design commonly found throughout Utah. Leonard and Mabel Bratager were the first owners of this home. Bratager was a clerk at Woolworth\'s and Mrs. Bratager was an assistant manager at Auerbachs Department Store. They only lived here briefly before selling the property to Edward Hughes Miller, manager of the Tracy Loan and Trust Company.'],
    ['186 F Street',1902,'Victorian Eclectic','','','Richard Royal Romney',39.465,15.395,'W',1.5,1,1,0,8,1,'This one-and-one-half-story, yellow brick Victorian home has a gable roof with a front dormer window and a projecting front bay. The dormer and side gables are covered in wood-shingle siding. This home was built for Richard Royal Romney, who was the secretary of the Daynes and Romney Piano Company. Romney also worked on a design for an automobile wheel and organized a company called the Ellis Resilient Wheel Company. He died three days after he was to begin production of the wheels.'],
    ['179 F Street',1904,'Victorian Eclectic','','Fred S. Luff','Fred\'s. Luff',37.785,15.06,'E',1.5,6,1,0,0,1,'The circular porch with conical roof is the prominent feature of this Victorian home. The front gable has fish-scale, wood-shingle siding. The home is nearly identical to 187 F Street. Fred Luff tore down his family home and built this house and 187 F Street as in vestments. John and Irene Pursell were the first resident owners.'],
    ['238 F Street',1906,'Dutch Colonial Revival','','Midgley-Boedel Company','Etta F. and Rufus C. Hill',39.465,19.97,'W',1.5,0,3,0,0,1,'This Dutch Colonial Revival home has elaborate Classical Revival ornament on the gable of the gambrel roof. The porch has egg-anddart molding under the front eaves. The three-part window has a leaded glass transom. The adjacent home at 234 F Street is identical but was stripped of its details in the 1950s or 1960s. The Midgley-Boedel Company built this home and 234 F Street.'],
    ['218 F Street',1889,'Victorian Eclectic','','','Walter Reynolds',39.465,18.071,'W',1,0,2,0,0,1,'This Victorian cottage has a hip roof and a large, segmental, projecting front bay. The bay has corbelled brickwork, including arched drip molding above the windows. This modest home is an example of the many residences built for working-class families in the area during the late nineteenth century. The first owner, Walter Reynolds, was a janitor for the Zion\'s Savings Bank and Trust. Richard T. and Caroline Haag purchased the home in 1892.'],
    ['217-219 F Street',1902,'American Four Square','','','Alfred H. Meredith',37.785,18.464,'E',2,0,2,0,80,1,'This unique Four Square was an early Avenues duplex signaling the beginning of the trend toward multifamily residences in the neighborhood. The front corners of the home are notched out for the entries. Alfred H. Meredith was partners with J. William Guthrie in a bicycle business. He later opened and managed the Meredith Automobile Company at 68 West 300 South in Salt Lake City. After he had this duplex built, he and his wife, Anna, lived in one side of it and rented out the other.'],
    ['320 F Street',1893,'Victorian Eclectic','','','Lucius L. Woodruff',39.465,26.583,'W',1.5,0,1,0,0,1,'This Victorian home of pattern-book design is similar to many other homes of the period in the Avenues. The gabled front porch has been partially enclosed. The original Doric porch columns have been replaced by iron posts. This home was maintained as a rental property from 1893 until 1907. Among the owners during this period was Aaron Keyser of A. Fisher Brewing Company.'],
    ['274 F Street',1922,'Prairie Bungalow','','','Edward R. Johnson',39.465,22.917,'W',1,4,2,0,0,1,'This one-story, hip-roofed, Prairie bungalow was built in a style commonly found throughout Utah neighborhoods from the late 1910s through the early 1920s. The walls are brick below the windows and stucco above. The lava rock on the lower front porch and the iron rails on the lower part of the windows are noncompatible modifications made to the home. This home, built for Edward R. Johnson, replaced a pre-1898 Vernacular structure owned and occupied by George D. and Sarah Luff. Johnson was a tinsmith and treasurer for the J. A. Johnson and Sons tin company.'],
    ['68 G Street',1888,'Victorian Eclectic','','Lewis P. Kelsey','Charles M. and Minnie Priscilla Bell',43.59,5.893,'W',1.5,0,1,0,0,1,'This home is a good example of Victorian architecture influenced by the Shingle style. The front gable has an elaborate, curved, wood-shingle fascia and gable end. The second-story, shingle-covered walls flare out over the brick first story. The home was built by Lewis P. Kelsey of the Kelsey, Gillespie, and Pomeroy Company. The home had numerous owners during its first twenty years.'],
    ['25 G Street',1896,'Victorian Eclectic','Samuel C. Dallas','Salt Lake Building Company','John W. Jenkins',41.91,2.494,'E',2,0,2,0,0,1,'This two-story Victorian home has a low, main hip roof and two-story ornate porch. The heavy cornice has modillion brackets and dentil molding. Leaded glass windows can be found around the home. Salt Lake City architect Samuel C. Dallas designed this home for John W. Jenkins, a harness maker who ran a shop at 76 East 200 South. The store became one of the first sporting goods stores in the region.'],
    ['21 G Street',1911,'American Four Square','','','Richard D. Millet',41.91,1.964,'E',2,0,2,0,8,1,'This is a popular Four Square type home with some unique detailing. The cornice is decorated with heavy modillion brackets. Brick piers set on the diagonal support the front porch and dormer window. Richard D. Millet, a mining engineer, lived at 559 South Temple and owned this portion of the block. He built a corral on this lot in 1889, then replaced the corral with a home in 1911 and maintained it as a rental property.'],
    ['77 G Street',1880,'Vernacular/Tudor Revival','','','Janet Barnard',41.91,6.615,'E',1,0,6,0,2,1,'This one-story vernacular cottage was heavily remodeled in the 1930s. A steeply pitched, Tudor Revival style entry gable was added, reflecting features found in period cottages that were popular at the time. This home was built for Janet Barnard, a widow. She sold it in 1887 to her sons, Joseph and James. It was sold in 1928 to Richmond Young who worked for Mountain States Telephone. 76 G Street.'],
    ['76 G Street',1891,'Victorian Eclectic','','A. Wade and Company','Jeanette Gibson',43.59,6.744,'W',1,0,2,0,0,1,'This is a Victorian cottage with a truncated hip roof. The small front porch is supported by Doric columns. This home was built for Jeanette Gib son, the widow of John Gibson. She only remained in the home for five years. The residence changed hands several times and was maintained as a rental unit until 1949.'],
    ['73 G Street',1892,'Victorian Eclectic','H. H. Anderson','William Aspen and Company','David Lennox Murdoch',41.91,6.085,'E',1.5,0,1,2,64,1,'This house with its projecting towers, gabled bay, and ornate front porch is an elaborate example of Victorian eclecticism. Fascia boards with rosettes and ornately carved lin tels on the windows fill the northwest gabled bay. The southeast tower has a four-sided, bell-shaped roof. Much of the original wood-work in the interior remains today. This home was built for Scottish immigrant David Lennox Murdoch.'],
    ['107 G Street',1924,'Neoclassical','Lewis Telle Cannon and John Fetzer','','Church of Jesus Christ of',41.91,9.32,'E',1.5,0,1,0,0,1,'Latter-day Saints This Neoclassical-style church building also exhibits Renaissance Mannerist influences, found in the double gable, discontinuous cornice, and Palladian-style entry. The Twentieth LDS Ward\'s original meet inghouse was on Second Avenue between D and E Streets. They moved to this new, larger facility in 1924. Lewis Telle Cannon and ward member John Fetzer were hired to design the building, which was dedicated by LDS Church president and Avenues resident Heber J. Grant on April 17, 1927. Several additions have been made over the years to the basic L-shaped plan.'],
    ['89 G Street',1914,'Bungalow','Monson and Price','H. Henderson','Thomas Richard Robins',41.91,7.675,'E',1,0,0,0,8,1,'The large front dormer dominates this brick bungalow. The front porch is supported by paired brick columns. The original main front window and dormer windows have been replaced. The home was designed by Joseph Monson and Arthur Price. Monson was supervising architect for Utah state schools for many years, and Arthur Price was known for his work on the Utah State Capitol, the Walker Bank Building, and the Alta Club.'],
    ['83 G Street',1914,'Prairie Style Bungalow','','H. Henderson','Thomas Richard Robins',41.91,7.145,'E',1,0,2,0,0,1,'The design of this one-story, hip-roofed bungalow is commonly found throughout neighborhoods built in Utah between 1910 and 1925. The home was built for Thomas Richard Robins as an investment. A prominent local businessman and broker, Mr. Robins was president of the Fabian Brokerage Company and vice president of the Robins Canning Company of Roy, Utah. He sold the home in 1917 to James H. Dunkley, who worked for the Decker and Patrick Dry Goods Company.'],
    ['168 G Street',1902,'Victorian Eclectic','','','Albert H. and Laura W. Adkison',43.59,14.274,'W',1.5,0,2,0,8,1,'This Victorian home is most likely a patternbook design. It has a tall main hip roof, a gabled front dormer window, and a hip-roofed, three-sided front bay. The original porch columns have been replaced by iron posts, and the trim around the front door is not original. This home was built for Laura and Albert Adkison. Adkison was a cashier at Western Loan and Savings Company.'],
    ['129 G Street',1894,'Queen Anne','','E. T. Ashton','Orvin Morris',41.91,10.869,'E',1.5,6,2,4,8,1,'An octagonal tower with a segmental hip roof can be found on the southeast corner of this Queen Anne style home. The dormer window and third story of the tower have wood-shingle siding. A dentiled cornice runs under the eaves. Orvin Morris was the chief rate clerk for the Oregon Short Line Railroad and an Avenues property speculator when he moved into this home upon completion. Morris lost the home in a tax sale in 1904 and it was purchased by Arthur E. Snow, who was then secretary-treasurer of the Columbus Consoli dated Mining Company. 115 G Street.'],
    ['115 G Street',1909,'American Four Square','','Coulan and White','Alexander Ryan',41.91,10.155,'E',2,0,2,0,0,1,'This is a two-story Four Square with a hip roof. The one-story front porch is supported by Doric wood columns. The Coulan and White Construction Company built this home for Alexander Ryan, who was a partner in Lyon and Richards Groceries. He later opened his own store on 400 South. In 1924 the home was sold to Glenn Logan, treasurer of the Kinney Coal Company.'],
    ['182 G Street',1889,'Victorian Eclectic','','','Heber M. Wells',43.59,15.334,'W',1,0,2,0,16,1,'This is a rambling, one-story Victorian home. The north wing has a hip roof and an unusual chimney, while the south wing has a transverse gable roof. The home was built for Heber M. Wells, who became Utah\'s first governor after statehood. He also held several elected positions with the Salt Lake City government after serving as governor. He moved from this home in 1897, and his brother Joseph\'s.'],
    ['176 G Street',1890,'Victorian Eclectic/Bungalow','','','Joseph\'s. Wells',43.59,14.804,'W',1,0,0,0,0,1,'This home was originally built as a Victorian cottage. It was remodeled in the early twentieth century into a bungalow-style home. Another attempt to modernize the home in the 1950s resulted in the replacement of the front windows and removal of the original porch posts. This home was built for Joseph\'s. Wells, brother of Utah\'s first state governor, Heber M. Wells.'],
    ['175 G Street',1903,'Victorian Eclectic','','James Sabine','John A. and Selina Maynes',41.91,14.798,'E',2,4,1,0,0,1,'This large Victorian home has a two-story bay on the southeast corner. The northeast front corner has a round bay window faced in rough brick. There is an oval window at the front entrance. Iron posts have replaced the original porch columns. John Sabine built this home for his sonin-law and daughter, John A. and Selina Maynes.'],
    ['267 G Street',1902,'Victorian Eclectic','','William H. Clayton','Georgianna and James Mickelson',41.91,22.595,'E',1.5,6,1,0,0,1,'This is a one-and-one-half-story, gable-roofed Victorian home. The front gable is covered in wood-shingle siding and has a Palladian window. The original front porch columns had been replaced by iron posts in the 1960s but have since been restored. William H. Clayton built this home as an investment property. Georgianna and James Mickelson became the first resident owners in 1903.'],
    ['263 G Street',1898,'Victorian Eclectic','','William H. Clayton','William H. Clayton',41.91,22.065,'E',1,0,1,0,0,1,'This structure was originally a one-story Victorian cottage. It has been heavily remodeled several times over the past hundred years. William H. Clayton, a member of the Volunteer Fireman\'s Association, built several homes on this block. In 1905 he sold the home to Oliver G. Workman, who was also a fireman. From 1916 until 1926 the residence was owned by David A. Straasbach, a watchmaker for various jewelers in Salt Lake City.'],
    ['229 G Street',1892,'Victorian Eclectic','','Oliver B. Greene','Oliver B. Greene',41.91,19.185,'E',1,0,1,0,0,1,'This one-story Victorian cottage features excellent exterior woodwork. There was a large rear addition made to the home in the 1970s. Oliver B. Greene was a carpenter and built this home for his family. He lived here only briefly before selling the residence to Eleanor Rebecca Keep in 1896. Keep, a seamstress, lived in the home with her mother, Susannah B. Keep, and brother Alfred J. Keep.'],
    ['283 G Street',1911,'Craftsman Bungalow','','','Albert M. and Serena Olson',41.91,23.307,'E',1,0,0,0,24,1,'This gable-roofed Craftsman bungalow has a second-story dormer that shelters a small balcony. Large, square wood columns support the first-floor front porch. The home was built for Albert M. and Serena Olson, who also owned the Sixth Avenue Grocery Store which stood at 480 Sixth Avenue. Olson was the founder of the Builder\'s and Grocer\'s Association and the Associated Retail Credit Organization. He was also a Salt Lake City schoolteacher.'],
    ['280 G Street',1892,'Victorian Eclectic','','','Thomas Emanuel Harper',43.59,23.31,'W',2,0,1,0,16,1,'The design of this two-story Victorian home was commonly found throughout the Avenues for this time period. The front gable has a lattice-work panel supported by scrollsawn brackets. The house was covered in asbestos shingles in the mid-twentieth cen tury, but the siding has since been removed. The original owner, Thomas E. Harper, was a grocer with the Harper Brothers Store and established the first delicatessen in Utah. He was also a long-time music teacher and choir leader at Saint Mark\'s Episcopal Church.'],
    ['270 G Street',1905,'Victorian Eclectic','','','Thomas Emanuel Harper',43.59,22.458,'W',1,6,2,0,8,1,'This one-story Victorian cottage has a hip roof, side dormers, and a gabled front bay. The front gable has wood-shingle siding. This home was an early Avenues restoration project. The porch was completely restored in 1977. Thomas E. Harper lived at 280 G Street and built this home as a rental property.'],
    ['328 G Street',1893,'Victorian Eclectic','Richard K. A. Kletting','','Ernest Alonzo and Georgianna Kitz Tripp',43.59,27.435,'W',1.5,5,1,0,0,1,'This Victorian home has a large bay window and a continuous band of sandstone extending across the width of the house. The hipped roof features two eyebrow windows looking south and west. The original stone front porch was removed in the 1950s. The home was designed by prominent Utah architect Richard K. A. Kletting, who was also the architect of the Utah State Capitol. It is very similar to his own now-demolished home that stood on A Street.'],
    ['67 H Street',1908,'Craftsman Bungalow','Bernard O. Mecklenberg','Eardley and Ball','Hoffmar H. and Nellie H. Bitner',46.035,5.958,'E',1.5,0,0,0,0,1,'This one-and-one-half-story Craftsman bungalow has overhanging eaves supported with large brackets in the gables. Rafter ends are left exposed for decorative effect. The gabled front porch is supported by heavy wood columns. Prominent Salt Lake City architect Bernard O. Mecklenberg designed this bungalow for Hoffmar and Nellie Bitner. Bitner was involved in livestock.'],
    ['36 H Street',1899,'Victorian Eclectic','Richard K. A. Kletting','','George H. Dern',47.715,3.536,'W',1.5,0,1,0,0,1,'This Victorian home shows the influence of the Colonial Revival style popular at the beginning of the twentieth century. The front porch has paired Doric columns on wood-paneled posts. Utah State Capitol architect Richard K. A. Kletting designed this home for George H. Dern. Dern was a well-known Utah mining figure, governor of Utah from 1925 until 1933, and U.S. Secretary of War from 1936 until 1940. In 1922 Mr.'],
    ['22 H Street',1912,'Craftsman Bungalow','David C. Dart','','Daniel W. Lipman',47.715,2.292,'W',1,0,0,0,1,1,'Cobblestone columns support the porch of this gable-roofed Craftsman bungalow. The rear section of the home has clipped gables. The porch has been partially enclosed. Prominent Avenues and Salt Lake City architect David C. Dart designed this bungalow for Daniel W. Lipman, who was president of a wholesale grocery business. Jane M. Skolfield bought the home in 1920.'],
    ['80 H Street',1894,'Victorian Eclectic','','','Harry\'s. Joseph',47.715,7.145,'W',2,0,1,0,0,1,'This Victorian home has a large, arched first-floor front window with corbelled drip molding. There is a heavy, two-story northwest front porch supported on the first story by heavy square columns. The home was built for Harry\'s. Joseph, a well-known mining man, civil engineer, and politician. He was initially employed by his uncle and eventual Utah governor, Simon Bamberger.'],
    ['78 H Street',1899,'Victorian Eclectic','','','Harry\'s. Joseph',47.715,6.615,'W',1.5,0,2,0,8,1,'This Victorian has a main hip roof with front-and south-side gabled wall dormers and a projecting, gable-roofed front bay. The gables are covered in patterned, wood-shingle siding. The original front porch columns had been replaced by iron posts in the 1960s. The porch has since been restored. Original owner Harry\'s.'],
    ['75 H Street',1904,'American Four Square','','William H. Jones','William H. Jones',46.035,6.744,'E',2,0,2,0,8,1,'This two-story, Four Square type home has a hip roof and front center dormer window. The original front porch had been removed in the 1960s but was restored in the past ten years. William H. Jones built this home for three thousand dollars. In 1907 Annie McMurray became the home\'s owner, maintaining the property as a rental unit. From 1921 until 1923 the First Methodist Episco pal Church used the home as a rectory.'],
    ['115 H Street',1915,'Prairie/American Four Square','','M. Kjergaard','Lorenzo and Hattie Jensen',46.035,10.083,'E',2,0,2,0,0,1,'This two-story Four Square exhibits elements of Prairie-style architecture. The home has a low hip roof, two second-story belt courses of brick, and casement windows. The porch columns have Prairie-style stone decorations. The plaque between the second-floor front windows has a monogram J for the original owner. Lorenzo and Hattie Jensen had this home built.'],
    ['86 H Street',1911,'Prairie','Lewis Telle Cannon and John Fetzer','F. W. Carpenter','Radcliffe Q. Cannon',47.715,7.675,'W',1.5,4,2,0,0,1,'Designed by the architectural firm of Cannon and Fetzer in the second year of their partnership, this hip-roofed house is stuccoed on the second story. The influence of the Prairie style is found in the stucco-brick split, the leaded art glass with geometric patterns, and horizontal bands of casement windows. The two planters are replicas of a Frank Lloyd Wright design. This home is one of the better examples of Prairie style in the area. Radcliffe Q. Cannon was a son of George Q. Cannon, a counselor to the LDS Church\'s first presidency during the late nineteenth century.'],
    ['83 H Street',1905,'American Four Square','','Aaron Keyser','Sarah J. Wilson',46.035,7.274,'E',2,0,2,0,8,1,'This is a two-story, Four Square type home with a hip roof, front center dormer window, and side chimneys. A corbelled brick belt course runs below the second-floor windows. The original front porch had been removed in the 1950s but was restored in the past ten years. Avenues property developer Aaron Keyser built this home on speculation. Upon completion it was purchased by Sarah J. Wil son, widow of Patrick Judge and mother-inlaw of mining millionaire Thomas Kearns.'],
    ['132-134 H Street',1903,'Victorian Eclectic','Walter E. Ware','George A. Fisher','George and Clare Cameron',47.715,11.203,'W',1.5,0,1,0,24,1,'This Victorian duplex has a main gable roof with a front dormer and two projecting gable front bays, creating a symmetrical, U-shaped plan. The large front porch was enclosed and covered in Permastone during the 1960s. The exterior has since been restored. This home was designed by prominent architect Walter E. Ware just before he formed his partnership with Alberto O. Treganza. The home was built by George A. Fisher for George and Clare Cameron.'],
    ['126 H Street',1883,'Victorian Eclectic','','','George and Clare Cameron',47.715,10.673,'W',1,0,2,0,0,1,'This one-story Victorian cottage has a truncated hip roof and projecting, gabled front bay. The front porch has turned wood columns. The exterior of the home was covered in asbestos shingles and imitation brick during the 1960s, but those modifications have since been removed. The home was built for George and Clare Cameron. Cameron found success in Utah mining, owning the Calumet and Utah Queen mines.'],
    ['125 H Street',1896,'Tudor Revival','','','Salt Lake College',46.035,10.738,'E',1.5,0,6,0,2,1,'This large home exhibits elements of the udor Revival style. It has a one-and-one-half-story wing with a long, sloping gable roof that covers porches on the north and south sides. Behind the front wing is a two-and-one-half-story wing that runs east to west giving the house a T shape. The structure was built for the Salt Lake College operated by the Congregational New West Education Committee as rental housing. The college was located on Third South between Third and Fourth East.'],
    ['177 H Street',1883,'Italianate','','','Alfred A. Isom',46.035,15.06,'E',2,0,2,0,21,1,'The facade of this home is dominated by a unique, two-story front porch supported by cobblestone columns. The porch, which may have been added in the early twentieth cen tury, hides the simple Italianate form and detailing of the original home. The home was built for Alfred A. Isom. He and other members of his family worked for the Salt Lake Mattress and Manufacturing Company. The family moved from the home in 1904 but continued to own the property until 1952.'],
    ['176 H Street',1891,'Victorian Eclectic','','','John and Sarah Sheriff',47.715,14.863,'W',2,0,1,0,0,1,'This two-story home is an example of a cube-shaped Victorian that was a forerunner of the popular American Four Square type home. The front porch is supported by Doric columns. This home was built for John Sheriff, a pioneer stonecutter and builder who may have also been the builder. Among the projects he worked on were the Salt Lake Temple, the Salt Lake City and County Building, and the LDS Church\'s Cardston Temple in Alberta, Canada. He lived here until his death in 1932.'],
    ['168 H Street',1884,'Victorian Eclectic','','','Frederick O. Webb',47.715,14.143,'W',1,0,1,0,0,1,'This single-story cottage was completely covered in aluminum siding in the 1950s. Other changes included metal awnings, iron porch posts, and new windows, all typical of mid-twentieth-century attempts to mod ernize Avenues homes. Some of these alterations have since been removed from the structure. This house had six different owners between 1884 and 1940. It was originally built for Frederick O. Webb, a long-time clerk for the Oregon Short Line Railroad and the Union Pacific Railroad.'],
    ['275 H Street',1880,'Vernacular','','Charles L. Castleton','William J. Castleton',46.035,22.982,'E',1,0,0,0,0,1,'This well-preserved, one-story vernacular cottage has an early twentieth-century addi tion. The wide front porch is supported by square wood columns. Charles L. Castleton built this home for his brother William, who was a clerk for several mercantile businesses in Salt Lake City. He later worked with his brothers in a dry goods business at 736 Second Avenue. In 1890 he moved to 735 Third Avenue and maintained this home as a rental property until 1903.'],
    ['270 H Street',1906,'Dutch Colonial Revival','','Davis M. Leland','Davis M. Leland',47.715,22.524,'W',1.5,4,3,0,0,1,'The gambrel roof of this home is typical of the Dutch Colonial Revival style. The front porch is supported by square wood columns. The stucco railing is most likely not original. Davis M. Leland, a contractor, built this home for himself. Five years later he sold the property to William F. Jacobson.'],
    ['187 H Street',1903,'Victorian Eclectic','','','William A. Isom',46.035,15.911,'E',1.5,1,1,0,0,1,'This well-preserved, one-and-one-half-story, gable-roofed Victorian home has a small, Doric-columned front porch. The upper walls are covered in patterned, wood-shingle siding. The lower walls are yellow brick. This home was built for William A. Isom, who was a foreman for several furniture companies while he lived here. In 1932 he moved to Portland, Oregon, and sold the property to Truman Burke, a physiotherapist for the Veterans Administration.'],
    ['323 H Street',1899,'Victorian Eclectic','','','Zion\'s Benefit Building Company',46.035,26.976,'E',1,0,1,0,0,1,'This is a brick Victorian cottage of patternbook design. The front gable has patterned, wood-shingle siding and a three-part Palladian window. The original front porch has been removed from the home. This home was built as an investment property by the Zion\'s Benefit Building Company. They maintained the home as a rental unit until John F. Gunn, who had rented the house since it was built, purchased it in 1906 for one thousand dollars.'],
    ['283 H Street',1880,'Vernacular','','Charles L. Castleton','Charles L. Castleton',46.035,24.03,'E',1,6,0,0,0,1,'This one-story vernacular cottage has had several early additions. The gabled roof has wood-shingle siding and fascias. The southeast front porch has unusual square wooden columns with curving, tapered tops. Charles L. Castleton, a carpenter and builder, built this home for himself. He is known to have also worked on the Salt Lake LDS Tabernacle and LDS Temple.'],
    ['78 I Street',1899,'Victorian Eclectic','','','Harry C. Edwards',51.84,7.209,'W',2,0,1,0,0,1,'This two-story Victorian home has a Prairiestyle front porch which was added around 1910. The front gable has returns and curved bargeboards. The corners of the home are accented by rough-faced brick. The home was built for a Salt Lake City lawyer named Harry C. Edwards, who sold the home in 1903 to Gustof Schulte. Schulte was the United States deputy mineral surveyor for Utah.'],
    ['76 I Street',1891,'Victorian Eclectic','','','David W. Teachenor',51.84,6.679,'W',2,0,1,0,0,1,'This two-story Victorian home has a front bay with unique, rounded corner windows. David W. Teachenor built a brick Victorian cottage here for twelve hundred dollars. George Q. Coray bought the cottage from him in 1896 and expanded it to the size of the present home. He was the head librarian from 1892 until 1906 at the University of Utah. He founded the economics department in 1917 and also was responsible for introducing the seminar method of instruc tion in the sociology and anthropology departments.'],
    ['75 I Street',1908,'American Four Square','','B. G. Smith','Walter A. Wallace',50.16,6.744,'E',2,0,2,0,8,1,'This is a two-story, American Four Square type home with a hip roof and front center dormer. The front porch has been removed from the home. All the front windows have been replaced in the past hundred years. This home was built for Walter A. Wallace, who lived here until 1956. He was a long-time office manager for the National Biscuit Company, and also sang in the Mormon Tabernacle Choir.'],
    ['156-168 I Street',1917,'Prairie','','','State Loan and Trust Company',51.84,13.554,'W',3,0,2,0,64,1,'These are three-story apartment buildings with Prairie-style decoration. The fa ades of all three structures are dominated by the enclosed front porches. Arched pediments mark the center front entryways. These apartment blocks help document the trend toward multifamily housing in the Avenues. Each block was built for twelve thousand dollars by the State Loan and Trust Company.'],
    ['128 I Street',1901,'American Four Square','','','Walter G. Tuttle',51.84,10.804,'W',2,0,2,0,0,1,'This home was originally located at 368 First Avenue. It was moved to this location when several homes on that block were demolished for a parking lot in the 1970s. An iron rail tops the front porch, and cresting still remains on the truncated hip roof. The chimney was originally brick before the house was moved. Walter G. Tuttle sold this house to Governor William and Mary Spry in 1911.'],
    ['118 I Street',1890,'Victorian Eclectic','','','Joseph V. and Harriet\'s. Smith',51.84,9.952,'W',1.5,0,2,0,0,1,'This is a well-preserved, small Victorian home with multiple hip roofs. There are front-and south-side bay windows with small decorative gables above. The rounded front porch has a dentiled cornice. The original iron fence and gate, produced by Crager Wire and Iron Works of Salt Lake City, graces the front of the home. Joseph V. Smith was the assistant depot ticket agent for the Union Pacific Railroad when this home was built.'],
    ['186 I Street',1895,'Victorian Eclectic','','','Claudius V. Wheeler',51.84,15.583,'W',1,4,1,0,0,1,'This one-story Victorian home with projecting, gabled front bay is most likely a patternbook design. Asbestos shingles were added in the 1950s to cover the original exterior. Currently the home is covered in stucco. The front porch has also been removed from the structure. Claudius V. Wheeler was president of the South Swansea Mining Company in Silver Reef, Utah, when this home was built.'],
    ['183 I Street',1900,'Victorian Eclectic','','Elijah B. Burt','Elijah B. Burt',50.16,15.459,'E',1.5,6,2,0,0,1,'This Victorian has a main hip roof and a projecting, gabled front bay. The gable has carved rope molding in the cornice. Fishscale-pattern, wood-shingle siding covers the gable. The original front porch has been removed from the home. Elijah Burt built this home as an investment.'],
    ['175 I Street',1889,'Vernacular','','','Isadore E. Greenwald',50.16,14.929,'E',1,0,0,0,0,1,'This one-story, simple, gable-roofed home has a Greek Revival frame and pedimented entrance which was most likely added at a later date. Next to the door is a wooden, segmental bay window with a bracketed cornice. This home was built for Isadore E. Greenwald, whose husband owned and managed the Brooks Arcade building at State Street and Third South. She maintained this home as a rental property. Enoch A. Nock, a clerk for the Rio Grande Western Railroad, became the first resident owner of this property in 1901.'],
    ['222 I Street',1900,'Art Moderne','','','Salt Lake City Fire Department',51.84,18.726,'W',1.5,8,5,0,128,1,'This fire station was remodeled in 1940 into the Art Moderne style. Scalloped sheetmetal trim runs along the cornice, above the original garage door, and along the edge of the entrance canopy. There is glass brick in the front window. From 1900 until the 1980s this building served as the Salt Lake City fire station for the Avenues neighborhood. Salt Lake City fire Chief James Devine lived around the corner from this building when the station, designated Engine House No. 4, was built.'],
    ['219 I Street',1903,'Victorian Eclectic','','Joseph G. Wilkes','Joseph G. and Elizabeth W. Wilkes',50.16,18.333,'E',1.5,6,1,0,0,1,'This pattern-book-designed Victorian home has a high gabled roof with wood-shingle siding and curved fascia boards. The front porch is supported by Doric columns. This home was built by early trade union organizer Joseph G. Wilkes. He was the first secretary of the Building Trades Council in Salt Lake City and eventually served as president of the Utah State Federation of Labor. The family maintained ownership of this home until Elizabeth Wilkes\'s death in 1959.'],
    ['206 I Street',1899,'Victorian Eclectic','','E. W. Druce','Deseret Savings and Loan Company',51.84,17.351,'W',1.5,6,1,0,0,1,'A wide cornice runs around this Victorian home of pattern-book design. The front gable is covered in patterned, wood-shingle siding. The current porch is supported by iron posts from the 1960s. The same developer also built 210 and 214 I Street. The Deseret Savings and Loan Company built this home and maintained the property as a rental home until 1932.'],
    ['236 I Street',1892,'Victorian Eclectic','H. H. Anderson','H. H. Anderson','John Burt',51.84,20.042,'W',2,0,1,4,0,1,'Well-preserved Eastlake ornamentation, such as the carved panels and elaborate woodwork of the porch, characterizes this two-story brick house. The house includes much decorative wood and brickwork along with multiple roofs and an octagonal corner tower. Builder-architect Herman H. Anderson was responsible for numerous Salt Lake City buildings in the late nineteenth century. In addition to this home, he also designed 73 G Street. This home was built for John Burt, a well-known plasterer who worked on major building projects.'],
    ['234 I Street',1895,'Federal/Colonial Revival','','Alonzo Heber Worthen','Elizabeth Sholes and Alonzo Heber Worthen',51.84,19.512,'W',2,0,1,0,0,1,'This brick, gable-roofed, two-story house was significantly altered in 1925 and now exhibits elements of Federal style that is rare in Salt Lake City. Its tall, narrow windows are framed with stone sills and lintels. The front porch has a gable roof with arched cutout supported by slender, paired columns. The home was built by contractor Alonzo Heber Worthen, and he and his wife, Elizabeth, were the first owners of the property. Celestia J. Grace Hudson and Frank A. Gregory each owned the house for thirty years.'],
    ['227 I Street',1888,'Vernacular/Bungalow','','','William J. and Maria Burnett',50.16,19.185,'E',1.5,0,0,0,0,1,'This home was built originally as a small, one-story vernacular cottage with a gable roof, end chimneys, and modified saltbox at the rear. A one-and-one-half-story, Bungalow-style addition was added to the front of the building in 1912. This building represents an example of an early remodel and style change for an Avenues home. William and Maria Burnett were emi grants from England. This home was built for them in 1888.'],
    ['288 I Street',1905,'Bungalow','','','Thomas M. Mumford and John W. Moore',51.84,24.095,'W',1,0,0,0,0,1,'This is an early, one-story brick bungalow. Rafter ends are exposed at the eaves for decorative effect. The front porch is supported by Doric columns. The same developers built 286 I Street at the same time, and the two homes may be the oldest bungalows showing Craftsman detailing in the Avenues. Thomas M. Mumford and John W. Moore built this home and 286 I Street as investment properties.'],
    ['280 I Street',1891,'Victorian Eclectic','','','Sarah Barton',51.84,23.375,'W',2,0,1,0,0,1,'This two-story Victorian home is a type known as a central block with projecting bays. At the front of the house is a paired second-story window with a brick, first-story bay window. The original porch has been removed. Sarah Barton was the first owner of the home and lived here until 1911. From 1912 until 1921 George and Ruth Eldredge owned the home.'],
    ['273 I Street',1890,'Victorian Eclectic','','','Henry C. Hoffman',50.16,23.113,'E',1,0,1,0,0,1,'Scroll-sawn brackets and turned wooden columns are the Victorian characteristics of this cottage. Imitation brick siding added in the 1950s once covered the first floor exterior but has since been removed. Henry C. Hoffman built this home, along with 271 and 275 I Street, as an investment property. George Dent, a motorman for the Salt Lake City Railroad, became the first resident owner of the home. Annie L. Bayliss purchased the property in 1908 and maintained it as a rental for the next forty years.'],
    ['568 I Street',1915,'Tudor Revival Bungalow','','Enoch Smith','Enoch Smith',51.84,47.208,'W',1.5,0,6,0,10,1,'This one-and-one-half-story bungalow exhibits elements of the Tudor Revival style. The large dormer and south-side bay window exhibit half-timbering typical of the style. The front porch was partially enclosed with glass in the 1970s. There is a large addition off the rear of the home. This home was built by developer Enoch Smith, who maintained the property as a rental unit until 1920.'],
    ['565 I Street',1915,'Craftsman Bungalow','','Enoch Smith','Enoch Smith',50.16,47.274,'E',1.5,0,6,0,2,1,'The exposed rafter ends and heavy, bracketed gables of this one-and-one-half-story home are characteristic elements of the Craftsman Bungalow style. The steep gables are covered in half-timbering. Short, square, tapered wooden columns on high brick posts frame the recessed front porch. Contractor Enoch Smith built this bungalow high in the Avenues for the time period. It was held as a rental property until 1921 when it was purchased by Mr.'],
    ['333 I Street',1901,'Victorian Eclectic','','','William M. and Ella J. McConahy',50.16,27.827,'E',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian cottage of pattern-book design was heavily remodeled in an attempt to modernize it in the early 1970s. The front of the house was covered with vertical siding and a large picture window. William and Ella McConahy were the first resident owners of this property. McConahy was a jeweler in partnership with John Sharp. Harwood M. and Daisy Cushing purchased the home in 1930.'],
    ['114 J Street',1903,'Victorian Eclectic','','William J. Tuddenham','William J. Tuddenham Jr.',55.965,9.625,'W',1.5,0,1,0,0,1,'The front gable of this Victorian home covers a projecting segmental bay and is supported at the corners by scroll-sawn brackets. A corbelled brick cornice runs along the bottom of the second-floor windows. Contractor and builder William J. Tuddenham built this home for his son, who lived at the now-demolished 665 Second Avenue and maintained this home as a rental property. George N. Curtis, a physician and surgeon, bought this residence and 120 J Street in 1918. In 1936 he was secretary of the Utah State Medical Association and the following year served as its president.'],
    ['77 J Street',1875,'Victorian Eclectic','','William J. Tuddenham','George W. Reed',54.285,6.679,'E',1.5,0,2,0,8,1,'This one-and-one-half-story Victorian home has a truncated hip roof, front dormer window, and projecting, gabled front bay. The front gable has returns and a circular win dow. Floral designs adorn the arched lintels on the first-story windows. This home was held by one family from construction until 1982. George W. Reed was the first business manager of the Deseret News and one of the earliest owners of the rival Salt Lake Tribune.'],
    ['30 J Street',1892,'Eastlake','','','Jeremiah Beattie',55.965,2.75,'W',1.5,7,1,4,0,1,'This home is the only complete example of Eastlake style in the Avenues. The house is decorated with turned ornamental wood-work that is the style\'s hallmark. This home may also be the largest wood-framed house in the historic district. Wood framing was a necessity in achieving the three-dimensional feel of the style. An octagonal tower with sunburst panels and a tapered conical roof stands over the gabled front entry.'],
    ['123 J Street',1873,'Vernacular','','Thomas Goodman','Thomas Goodman',54.285,10.542,'E',1,0,0,0,0,1,'This one-story vernacular home has a Tshaped plan and gable roofs. The small front porch is supported by turned-wood columns. Thomas Goodman and his wife, Harriett, came to Utah from England in 1866 and built this small home in 1873. Thomas was a carpenter. After his death, Harriet Good man remained in this home until 1912 when it was sold to John C. Eaby, a gardener.'],
    ['122 J Street',1888,'Victorian Eclectic','','','William\'s. Owens',55.965,10.476,'W',1,0,1,0,0,1,'This one-story Victorian cottage has turnedwood columns supporting the front porch and a bracketed, wood-paneled, south-side bay window. The paired front windows have corbelled brick arches with stone keystones that are carved with abstract designs recalling faces. William\'s. Owens, a salesman, purchased this land from his father and had the home built. In 1903 he sold the house to his father, William D. Owens Jr., who was a salesman for the ZCMI department store from its inception in 1869 until his death in 1916. 115 J Street.'],
    ['115 J Street',1901,'Victorian Eclectic','David C. Dart','','Frances J. Pascoe',54.285,9.68,'E',1.5,0,1,0,8,1,'This is a one-and-one-half-story Victorian cottage with a front dormer window and gabled front porch with wood Doric columns. A corbelled brick belt course runs around the house at the tops of the windows. The home was built for Frances J. Pascoe, who was a clerk for the Oregon Short Line Railroad. He lived in this home until his death in 1950. The home\'s architect, David C. Dart, designed numerous homes in the Avenues of varying styles over a fifteen-year period.'],
    ['183 J Street',1907,'Craftsman Bungalow','','Lee Christopher','Lee and Melissa Christopher',54.285,15.59,'E',1,6,0,0,8,1,'This home is one of the earliest Craftsman bungalows in the Avenues. The gabled dormer shelters a second-floor porch with triple wooden columns. The dormer gable and the main side gables have bracketed barge boards and wood-shingle siding. The recessed front porch has wooden, arched openings with paneled corner columns. Lee Christopher, a contractor, built this home for his family.'],
    ['175 J Street',1891,'Victorian Eclectic','','','Alexander Lyon',54.285,15.06,'E',1,0,1,0,0,1,'This pattern-book-designed Victorian cottage has a front porch supported by Doric columns and a front gable covered in wood-shingle siding. Alexander Lyon operated a grocery store at the corner of 400 South and West Temple when this home was built for him. In 1908 he sold the residence to James Barton, a machinist at Silver Brother Iron Works. Thomas Snedden, owner of the Hyland Bakery, bought the home in 1922. 166 J Street.'],
    ['166 J Street',1898,'Victorian Eclectic','Edgar Druce','Orville E. Hartwell','Geneva A. Kimball',55.965,14.47,'W',1.5,0,1,0,0,1,'This Victorian home has a segmental, two-story bay window. Rough-faced brick accents the corners of the house and forms a belt course across the front facade. The original porch columns were replaced by iron posts in the 1960s but have since been restored. This home was built as a rental property, documenting the shift to absentee ownership of homes in the Avenues. Geneva A. Kimball, widow of Edwin Kimball, had this home and 172 J Street built.'],
    ['227 J Street',1889,'Dutch Colonial Revival','','','John F. Gunn',54.285,19.119,'E',1.5,0,3,0,0,1,'This one-and-one-half-story house with gambrel roof was originally built as a one-story Victorian cottage. The home was originally built for John F. Gunn, an employee of the Utah Light and Traction Company. He maintained this property as a rental house and lived at the now-demolished 237 J Street. Anna T. Piercy purchased the home in 1906 and expanded it into its current size and design. A champion of women\'s rights, Mrs.'],
    ['220 J Street',1892,'Commercial','','','A. G. Gardiner',55.965,18.47,'W',1,0,5,0,32,1,'This one-story commercial structure set close to the street has several gable-roofed rear wings. The building was remodeled with a new porch, windows, aluminum siding, and Permastone decoration in the 1950s. This building was constructed by A. G. Gardiner for the Utah Candy Factory. He and his father-in-law, Richard James, operated the business together. Gardiner lived at 723 Fifth Avenue.'],
    ['218 J Street',1924,'Prairie Bungalow','','','Harry James',55.965,17.94,'W',1,0,2,0,0,1,'This one-story, brick, hip-roofed bungalow is of the Prairie style, a common design found throughout Utah. The square posts supporting the porch eaves are a recent addition. Harry James, the former owner of the market at 220 J Street, had this home built. The James family had originally owned most of this block. James was an employee of the Salt Lake Streets Department at the time of the home\'s construction.'],
    ['262 J Street',1903,'Victorian Eclectic','','Charles W. Midgley','Charles W. Midgley',55.965,21.804,'W',1.5,6,1,0,0,1,'This pattern-book-designed Victorian home has a front gable covered in wood-shingle siding. The front porch\'s tapered wood columns have recently been replaced by round Greek columns. Charles W. Midgley built this home and four others on the block as investment properties. This home is nearly identical to 252, 258, 264, and 270 J Street. Midgley, one of Salt Lake City\'s first theatre operators, owned the American Theater Company.'],
    ['236 J Street',1904,'Dutch Colonial Revival','','Louis Kjergard','Joseph W. Townsend',55.965,19.78,'W',1.5,0,3,0,0,1,'The gambrel roof on this home is characteristic of the Dutch Colonial Revival style. The front end of the roof is covered in wood-shingle siding. The recessed front porch is supported by Doric wood columns. Louis and Anna Kjergard developed several homes in the Avenues. They completed this residence in 1904 and sold it to Joseph W. Townsend, a clerk at the Walker Brothers Department Store and A. Cohn and Company.'],
    ['230 J Street',1900,'Victorian Eclectic','','','John M. Reinsimars',55.965,19.25,'W',1.5,0,1,0,0,1,'A corbelled brick course separates the first and second floors of this Victorian home. There is a large, arched first-floor front window. The front porch has been partially enclosed. John M. Reinsimars, a manager at the Davis Shoe Company, was the original owner of this property. After his death in 1933, his wife, Nettie, continued to reside here until 1937.'],
    ['281 J Street',1904,'Victorian Eclectic','','','Lorenzo and Althea Jensen',54.285,22.786,'E',1.5,6,1,0,8,1,'The pronounced gable roof of this Victorian home extends down to cover the front porch. The dormers and side gables have wood-shingle siding. Lorenzo Jensen opened a grocery store in the commercial block at 285 J Street the same year he moved into this home. He lived here from 1904 until 1915. From 1922 until 1938 the home was owned by Fred Pinbourough, a butcher employed by the Palace Meat Market, Utah Packing Company, and Hoskisson and Swell\'s Market. 270 J Street.'],
    ['270 J Street',1903,'Victorian Eclectic','','Charles W. Midgley','Charles W. Midgley',55.965,22.864,'W',1.5,0,1,0,0,1,'This pattern-book-designed Victorian home\'s front gable had been covered in aluminum siding. The original porch columns have been recently restored, replacing 1960s iron posts. Charles W. Midgley built this home and four others on the block as investment properties. 252, 258, 262, and 270 are nearly identical houses. Midgley, one of Salt Lake City\'s first theatre operators, owned the American Theater Company. He never lived in this home but maintained it as a rental property.'],
    ['264 J Street',1903,'Victorian Eclectic','','Charles W. Midgley','Charles W. Midgley',55.965,22.334,'W',1.5,6,1,0,0,1,'This pattern-book-designed Victorian home features a front gable covered in wood-shingle siding. The front porch is supported by tapered wood columns. Charles W. Midgley built this home and four others on the block as investment properties. The home is nearly identical to the other four, which are 252, 258, 262, and 270 J Street. Midgley was one of Salt Lake City\'s first theatre operators, owning the American Theater Company.'],
    ['334 J Street',1901,'Victorian Eclectic','John A. Headlund','','Alfred F. and Anne B. Oliver',55.965,27.637,'W',1.5,0,1,0,0,1,'A diamond-shaped pattern can be found in the second-story brick of this Victorian home. A corbelled belt course separates the first and second stories. The wide front porch is supported by Doric columns. Salt Lake City architect John A. Headlund designed this home for Alfred F. Oliver, a tailor, and his wife, Anne. Oliver owned this property until 1925.'],
    ['326 J Street',1880,'Victorian Eclectic','','','Alfred F. and Anne B. Oliver',55.965,27.107,'W',1,0,1,0,0,1,'Originally this house was built as a modest Victorian cottage. In 1913 a second story was added to the home. The Doric-columned front porch had a second story and stairwell added to it in the 1970s. The front bay has a triangular gable window, a three-part, second-story bay window with leaded glass, and a pair of first-story windows that have corbelled brick arches and carved keystones. Alfred and Anne Oliver, who also owned 334 J Street, were the first owners of this property.'],
    ['285 J Street',1903,'Victorian Eclectic/Commercial','','','Myron Jensen',54.285,23.316,'E',2,0,5,0,32,1,'This large, two-story commercial block has a wooden cornice with decorative panels and a band of double-hung windows across the second story. Myron Jensen built this structure to house a grocery store. Lorenzo Jensen, possibly Myron\'s brother, operated the store and owned the building from 1904 until 1910. That year Leo Dykes purchased the property for four thousand dollars and added living quarters for his family. He operated a meat market from this site.'],
    ['335 J Street',1898,'Victorian Eclectic','','C. Larson','John W. and Sarah E. Kenar',54.285,27.631,'E',1,0,1,0,0,1,'This one-story Victorian cottage was heavily remodeled in an attempt to modernize the home in the 1950s. The rectangular window in the bay and the pipe porch supports were added at that time. John W. Kenar was an electrician for the Salt Lake Light and Traction Company when this home was built for him and his wife. In 1911 he added an additional two rooms to the home. Kenar began a twenty-five-year career as chief engineer for the ZCMI department store in 1922 and lived in this home until his death in 1947.'],
    ['68 K Street',1899,'Victorian Eclectic/Commercial','','','Herbert J. Foulger',60.09,6.095,'W',1.5,0,5,0,32,1,'This Victorian commercial building has a flat roof with a corbelled brick cornice on top. The original four second-story windows were bricked in and two horizontal windows added in the 1950s. The first-floor facade retains much of its original detailing. This building originally housed the Peoples Equitable Institution, a general merchandise store. Herbert J. Foulger, the store manager, had previously been a construction manager for Brigham Young.'],
    ['62 K Street',1890,'Victorian Eclectic','','','Arthur Foulger',60.09,5.565,'W',1.5,0,1,0,8,1,'This Victorian home has a jerkin-head roof with hip-roofed, side-dormer windows. The front gable is covered in fish-scale, wood-shingle siding. At the lower corners of the gable are elaborate beam-and-bracket deco rations with sunburst panels. A second-story fire escape has been added to the home. This home was built as a rental property for Arthur Foulger, who was variously employed as a druggist, a salesman at the ZCMI department store, a grocer, a root beer manufacturer, and an office manager at the Fisher Brewing Company.'],
    ['27 K Street',1922,'Spanish Revival','','C. R. Houghton','John A. Houghton',58.41,2.705,'E',1.5,4,1,0,0,1,'This home\'s red tile roof, stucco finish, arched entryway, and wide, overhanging eaves are characteristics of the Spanish Revival style. John A. Houghton owned this home for one year but did not live in it. Jesse Jay Thompson owned the property from 1923 until 1935. Thompson was a member of the Salt Lake City Chamber of Commerce and the founder of the Hunter-Thompson Shoe and Hosiery Company, which operated until his retirement in 1943. 188 K Street.'],
    ['188 K Street',1908,'Bungalow','J. A. Headlund and Nord','W. C. Hawley','Eugene B. Palmer',60.09,15.845,'W',1,6,0,0,0,1,'This transitional bungalow exhibits elements of the Victorian design at a time when the Craftsman style was gaining popularity. The Doric columns and gabled front facade with fish-scale, wood-shingle siding are more commonly found on Victorian cottages. The home was designed by the firm of Headlund and Nord and constructed by W. C. Hawley for Eugene B. Palmer. Palmer, a realtor, lived in the home until 1928 but maintained ownership of the property until 1938. 187 K Street.'],
    ['187 K Street',1908,'Bungalow','','Dorius and Erickson','Austin and Son\'s Livestock Company',58.41,15.78,'E',1,0,2,0,8,1,'This one-story bungalow features a hip roof with a front center dormer. The rafter ends were originally left exposed for decorative effect, but the eaves have since been covered with aluminum siding. The wide front porch is supported by brick columns with corbelled decorations. The real estate firm of Dorius and Erickson built this house and 183 K Street. They sold this one upon completion to the Aus tin and Sons Livestock Company as a residence for the company\'s president, George Austin, who lived here until 1910.'],
    ['133 K Street',1902,'Victorian Eclectic','','','Harrison A. Hull',58.41,11.327,'E',1.5,6,2,0,0,1,'The complex roof massing on this Victorian home shows the influence of the Queen Anne style. The tall, main hip roof flares out at the eaves. All the walls above the first story are covered in wood-shingle siding. Real estate developer Harrison A. Hull had this home, 125, 127, and 139 K Street built as investments. The first resident owner was Albert H. King in 1907.'],
    ['223 K Street',1909,'Craftsman Bungalow','','','Frank M. Houghton',58.41,18.798,'E',1.5,0,0,0,8,1,'This is a one-and-one-half-story, hip-roofed bungalow with a front center dormer. The recessed front porch is supported by heavy wood columns. The home has exposed rafter tails typical of the Craftsman style. Although there is no architect of record for this home, the residence may have been designed by David Dart, as it is very similar to a home he designed at 69 D Street. This house replaced an earlier structure and was built for Frank M. and Adelia T. Houghton.'],
    ['222 K Street',1893,'Victorian Eclectic','','','Thomas A. Mulholland',60.09,17.94,'W',1.5,7,1,0,0,1,'This well-preserved, wood-frame Victorian home has an unusual H-shaped floor plan. A wood-columned front porch runs along the facade of the house, and a wrought-iron balustrade above the porch creates a second-floor balcony. The Mulholland family owned a large portion of this lot in the nineteenth century. Thomas A. Mulholland acquired this property from his mother in 1893 and built the home. The manager of the Wheeler Publishing Company, he lived in this home until 1900 and maintained ownership until 1912.'],
    ['219 K Street',1900,'Victorian Eclectic','','','Franklin H. Pickering',58.41,18.268,'E',1.5,0,2,0,0,1,'This is a one-and-one-half-story Victorian cottage of pattern-book design. It has a hip roof and a gable-roofed front bay. The front gable has a Palladian window. The original porch columns were removed from the home in the early 1970s. Franklin Pickering had this home built on land originally owned by his father, Simeon Pickering.'],
    ['284 K Street',1878,'Vernacular','','','Henry F. Clark',60.09,23.964,'W',1.5,0,0,0,0,1,'This is a vernacular home with an L-shaped floor plan. A box cornice runs under the eaves. A one-room addition was made in 1889. The garage addition is not original to the home. Henry F. Clark came to Utah from England in 1852 and operated a tailor shop at 69 State Street from 1886 until 1926.'],
    ['278 K Street',1910,'Bungalow','Liljenberg and Sundberg','Quinn and Schmierer','John B. Quinn',60.09,23.244,'W',1,0,2,0,8,1,'This one-story bungalow has a recessed front porch supported by heavy brick columns. The hip roof has a front center dormer. Contractors John B. Quinn and William Schmierer built the home, and Mr. Quinn assumed ownership after completion. Quinn lived here with his son Leo.'],
    ['268 K Street',1923,'Tudor Revival Bungalow','','Walter Romney','Thomas E. and Laura Steele',60.09,22.327,'W',1.5,4,6,0,10,1,'This one-and-one-half-story bungalow exhibits elements of the Tudor Revival style popular in the 1920s. The stuccoed gable ends and dormers have half-timber decoration typical of the style. The front bay window has been altered. This home and 707 Fifth Avenue were built for Thomas and Laura Steele the same year. They rented out this home until 1928.'],
    ['317 K Street',1923,'Bungalow','','P. T. Harmon','Jacob P. and Emma C. Sorenson',58.41,26.452,'E',1,0,0,0,0,1,'Heavy brick columns support the recessed front porch of this hip-roofed bungalow. The home was built for Jacob and Emma Sorenson. Sorenson was a postal clerk. He died at this address in 1947. Emma lived in the home until her death in 1958.'],
    ['314 K Street',1902,'Queen Anne','','Harrison Hull','Harrison and Mary E. Hull',60.09,26.17,'W',1,6,1,0,0,1,'Excellent decorative elements are found on this Queen Anne cottage. The front gable is covered in bands of fish-scale, wood-shingle siding and latticework. Below the bay gable is a large, arched front window with small decorative border panes around the upper sash. Harrison Hull built this home as an investment and sold it to John and Mary Napper soon after completion. Napper was a shipping clerk at the National Biscuit Company.'],
    ['287 K Street',1898,'Victorian Eclectic','','M. D. Kearns','Thomas W. and Millicent Halliday',58.41,23.637,'E',1,0,1,0,0,1,'The front gable of this Victorian cottage was covered in aluminum siding in the 1960s. The shingle exterior has been restored along with the front porch columns. A corbelled brick belt course runs around the arched lintels of the first-story windows. This home was built for Thomas and Millicent Halliday. Halliday was a civil engineer.'],
    ['337 K Street',1907,'Dutch Colonial Revival','','','Burton J. and Sarah Ann Hardy',58.41,27.77,'E',1,5,3,0,0,1,'This home was originally built as a one story Victorian cottage. At a later date it was remodeled in the Dutch Colonial Revival style. It has a main gambrel roof and a small, decorative front gambrel bay. The first floor is built from concrete blocks, an early example of this type of construction. This home was built for Burton J. and Sarah Ann Hardy.'],
    ['334 K Street',1889,'Victorian Eclectic','','Charles Caldwell','Charles and Emily Caldwell',60.09,27.572,'W',1,0,2,0,0,1,'This is a one-story Victorian cottage with a main hip roof and a projecting, gabled front bay. The gable is covered in asbestos shingles dating to the 1940s or 1950s. Charles Caldwell, a carpenter, built this home for his family. His son, also named Charles, built his house at 326 K Street. The elder Mr.'],
    ['326 K Street',1888,'Vernacular','','Charles Caldwell','Charles Caldwell',60.09,27.042,'W',1,0,0,0,0,1,'This is a vernacular cottage with an L-shaped floor plan and an addition on the south side. The front porch, windows, and siding were changed in the 1950s. The exterior has since been restored. Charles Caldwell, a carpenter, built this home for himself. He lived in the home until 1898 but maintained ownership until 1905.'],
    ['339 K Street',1907,'Bungalow','','William Mantle','William Mantle',58.41,28.3,'E',1,6,0,0,0,1,'This is a transitional bungalow, exhibiting the floor plan of the Bungalow style while still carrying some Victorian detailing. The front gable has returns, wood-shingle siding, and a Palladian window. The original Crager Wire and Iron Works fence runs along the street. Iron posts have replaced the original porch columns. William Mantle, a contractor, built this home and resided in it for one year.'],
    ['70 L Street',1897,'Victorian Eclectic','','','Herbert J. and Charlotte M. Foulger',64.215,5.827,'W',1.5,0,1,0,0,1,'A decorative, corbelled brick arch in the gable and two corbelled brick belt courses around the house are features of this well-preserved Victorian home. The first-story front porch has a dentiled cornice and is supported by Doric wood columns. The home was built for Herbert and Charlotte Foulger. Foulger began as a carpenter and rose to be supervising carpenter on the construction of the Salt Lake LDS Temple and original ZCMI department store. He later opened several grocery stores including the Twentieth Ward Co-op, Peoples Equitable Cooperative Store, and the Foulger Brothers General Store.'],
    ['63 L Street',1891,'Victorian Eclectic','Joseph J. Paul','G. Trobridge','William J. Heckman',62.535,5.5,'E',1,0,2,0,0,1,'This one-story Victorian cottage has a main hip roof with a gable and a projecting, front gabled bay. William J. Heckman built this home in two stages. The rear section was built for two hundred fifty dollars in 1891. The front brick section was added in 1899. Heckman served in the U.S. Army at Fort Douglas and stayed in Salt Lake City after leaving the army.'],
    ['24 L Street',1888,'American Four Square/Craftsman','','','John W. and Catherine M. King',64.215,2.488,'W',2,0,2,0,0,1,'This Four Square home, originally built as a brick Victorian cottage, was heavily remodeled in 1909. The wide, one-story front porch is supported by heavy square columns. The exposed rafter tails are typical of the Craftsman style. The 1909 alterations to this home are representative of modifications made to early Avenues houses to meet the needs of subsequent owners. John and Catherine King were the first owners of this home.'],
    ['125 L Street',1900,'Victorian Eclectic','John A. Headlund','','John R. Hardman',62.535,10.935,'E',1.5,0,2,0,0,1,'This Victorian home, designed by prominent architect John A. Headlund, has complex roof massing. There is a main gable roof with an added front gable, a projecting front bay window with a segmental hip roof, and a hip-roofed front porch. This home was built for John R. Hardman, who was a clerk at the ZCMI department store. He lived here only briefly. From 1901 until 1925 the home was a rental property.'],
    ['75 L Street',1890,'Vernacular','','','Frank M. and Eleanor H. Castleton',62.535,6.947,'E',1,0,0,0,0,1,'This is a small, hip-roofed vernacular cottage with some Victorian detailing. The sim ple front porch is supported by Doric wood columns. This home was built for Frank M. and Eleanor H. Castleton. Castleton was part of the prominent Avenues family of retailers and operated the Castleton Brothers Gen eral Merchandise Store on corner of L Street and Second Avenue. His brother and sister in-law, Wallace C. and Alice B. Castleton, lived in this house prior to the construction of their home at 73 L Street.'],
    ['73 L Street',1901,'Victorian Eclectic','','','Wallace C. and Alice B. Castleton',62.535,6.417,'E',1,0,5,0,32,1,'This is a pattern-book-designed Victorian cottage. The front porch is supported by Doric wood columns. This home was built for Wallace C. and Alice Bitner Castleton. Castleton served for several years as Brigham Young\'s personal gardener. He later operated the Castleton Brothers General Merchandise store on the corner of L Street and Second Avenue with his brothers.'],
    ['174 L Street',1897,'Victorian Eclectic','','','John W. and Laura Smith Walker',64.215,14.667,'W',1,4,2,0,0,1,'This is a one-story Victorian home with a main hip roof and a hip-roofed front bay. The original front porch columns have been replaced by iron posts. This home was built for John W. Walker the year he married Laura Smith, daughter of LDS Church president Joseph F. Smith. Walker was in the insurance business for many years and served a four-year term as insurance commissioner for Utah. Hans Christensen purchased the property in 1915 and maintained it as a rental property.'],
    ['168 L Street',1907,'Bungalow','','William C. Steers','William C. Steers',64.215,13.815,'W',1,0,0,0,0,1,'This is a one-story, gable-roofed bungalow. The front gable has fascia boards supported by heavy purlins and wood-shingle siding. The recessed front porch is supported by brick columns. The home was most likely built by William C. Steers. He was the owner of a good portion of this block and owned this property until 1919.'],
    ['128 L Street',1910,'Bungalow','','','Thomas H. Lawson',64.215,10.935,'W',1,0,0,0,8,1,'This bungalow has a long gabled roof with a front, center shed-roofed dormer. Heavy wood columns support the recessed front porch. Thomas H. Lawson, the home\'s original owner, was a clerk for Auerbach\'s Department Store when this home was built. He lived here until 1925 when John\'s. and Nellie Pasey purchased the residence. Pasey worked as a clerk for the Strevell Paterson Hardware Company.'],
    ['187 L Street',1890,'Victorian Eclectic','','Alma Caffall','Alma and Annie Caffall',62.535,15.925,'E',1.5,0,1,0,0,1,'This Victorian home has a small, projecting, gabled front bay from a central block, a design that was popular in the Avenues. The tall, narrow paired windows in the bay have corbelled brick arches. The wood front porch is supported by Doric wood columns. Alma Caffall built this home for his family. Caffall was a mason and emigrated from England as a convert to the LDS Church.'],
    ['183 L Street',1890,'Victorian Eclectic','','Alma Caffall','Charles G. Lutz',62.535,15.395,'E',1.5,0,1,0,0,1,'This Victorian home has a projecting front bay. The tall, narrow paired windows in the bay have corbelled brick arches. The existing front porch is not original to the home. Alma Caffall built this home and 187 Street. He sold this residence upon com pletion to Charles G. Lutz.'],
    ['177 L Street',1900,'Victorian Eclectic','','','Arthur and Gertrude E. Hulbert',62.535,14.865,'E',2,0,2,0,0,1,'A truncated hip roof and boxed cornice are found on this two-story Victorian home. There is a wood-paneled, one-story front bay window. The original front porch had been removed and replaced by a canopy, but the porch has since been restored. Arthur and Gertrude Hulbert were the first owners of this property. Hulbert, who came to Utah from England as an LDS convert in 1888, was a trunk manufacturer.'],
    ['268 L Street',1927,'Period Revival','Swen Hansen','Henry B. Whitman','Henry B. Whitman',64.215,22.393,'W',1,0,1,0,0,1,'This is a Period Revival cottage with a small, gable-roofed front porch. The original porch columns had been replaced by iron posts, but they were recently restored. The bay window on the north end of the facade was added in the 1950s. Henry B. Whitman, a contractor, built this house and maintained it as rental property until 1933. Howard A. and Dora C. Hanks purchased the home that year.'],
    ['253 L Street',1935,'Art Moderne','','Carl W. Buehner','Ervin N. and Ruth B. Dahl',62.535,21.214,'E',1,8,5,0,0,1,'This home is an excellent and rare example of streamlined Art Moderne design in the Avenues. Glass brick, steel sash corner windows, rounded exterior corners, and a flat roof are common features. It was originally built as a one-story, one-bedroom home. Carl W. Buehner used concrete blocks covered in stucco to build this home. Erwin and Ruth Dahl purchased the home upon completion.'],
    ['230 L Street',1894,'Victorian Eclectic','','','Arthur and Ellen VanMeter',64.215,19.185,'W',1,0,1,0,0,1,'This one-story, gable-roofed Victorian cottage was heavily remodeled in the 1970s. Few of the original architectural details re main on the home. This home was built for Arthur and Ellen V anMeter, who moved from 24 H Street in 1894. VanMeter was employed by the Utah Nursery Company and was later a partner in VanMeter, Harness, and Com pany Nursery. Mr. and Mrs.'],
    ['338 L Street',1910,'Bungalow','','L. S. Hoglund','John K. Hardy',64.215,28.155,'W',1,0,0,0,8,1,'This is a gable-roofed bungalow with a front center dormer. The gable ends and dormer are covered in wood-shingle siding. The recessed front porch is supported by brick columns. John K. Hardy was a prominent banker and Utah state official when he had this bungalow built. Hardy had been appointed deputy U.S. Marshal for the state of Utah at the age of seventeen in 1897.'],
    ['319 L Street',1902,'Victorian Eclectic','','','Willard H. Lyman',62.535,26.976,'E',1.5,0,1,0,0,1,'An unusual gabled roof characterizes this Victorian home. The roof of the south-side wing is higher than that on the front wing. Gables are covered in patterned, wood-shingle siding. The corners of the home are accented with rough-faced brick. An addition was added to the home in 1921.'],
    ['274 L Street',1915,'Bungalow','','','Peter N. Rourke',64.215,22.923,'W',1,4,0,0,0,1,'The front gable on this bungalow has plain fascia boards supported by purlins. The home was originally covered in wood siding, but has recently been resurfaced in stucco. George A. Cooke purchased the north half of this block in 1888 and it became known as Cooke\'s Subdivision. Peter N. Rourke bought the property in 1911 and built 274, 278, and 282 L Street. Henry and Leona Schranz purchased this home upon completion in 1915.'],
    ['75 M Street',1891,'Victorian Eclectic','','','John J. Daly',66.66,6.488,'E',2,0,1,0,0,1,'This large, brick, two-story Victorian home has a projecting, hip-roofed front bay. The front porch is not original to the home. The home was built for John J. Daly, president of the Daly West Mining Company and the First National Bank of Park City. It was held as a rental property and is an example of early absentee ownership in the Avenues. The first resident owners were Paul and Annie D. Hammer.'],
    ['71 M Street',1902,'Victorian Eclectic','','Harrison A. Hull','William\'s. and Edith Jones',66.66,5.958,'E',2,0,2,0,0,1,'This two-story Victorian home has a projecting front bay that has a segmental hip roof. There are two corbelled belt courses, one at the top of the second-story windows and the other separating the first and second stories. The front porch has square wooden columns. Real estate developer Harrison A. Hull built this home and sold it for $3,850 to William and Edith Jones. Jones operated the Jones Hammer Advertising Agency with his next door neighbor, Paul Hammer.'],
    ['70 M Street',1891,'Victorian Eclectic','','','Rachel McMaster',68.34,5.958,'W',2,6,1,0,0,1,'This large, two-story Victorian home has a gabled, segmental front bay. The gable is faced with patterned, wood-shingle siding. The two-story enclosed front porch was added in the 1950s. This home was built for Rachel McMaster, a conductor on the Salt Lake City Railway. In 1901 the residence was sold to real estate agent Charles A. Groeber, who owned the property briefly before selling it to Charles H. and Lillian Reilley.'],
    ['128 M Street',1900,'Victorian Eclectic','','','James A. Alcorn',68.34,10.804,'W',1,0,2,0,0,1,'This one-story Victorian home has a hip roof and a front gable with Palladian window. The front porch was added around 1915. This home is more typical of the Bungalow style popular during that time. The home was built for English immigrant and carpenter James A. Alcorn. When he moved to Midvale in 1904 to operate the West Jordan Lumber Company, the home was purchased by Alfred E. Pritchard, a longtime employee of the U.S. Postal Service.'],
    ['123 M Street',1887,'Victorian Eclectic','','','John H. Miller Jr.',66.66,10.476,'E',1.5,6,1,0,16,1,'This one-and-one-half-story Victorian home has a gable roof. The face of the gable is covered in wood-shingle siding and has two diamond-shaped windows. The original front porch had been replaced by a noncompatible metal shed porch in the 1950s, but it has since been restored. This home was built for John H. Miller Jr., a barber who operated his shop out of the home after 1897. The home was purchased in 1900 by Hugo D. E. Peterson, a Swedish immigrant to Utah.'],
    ['89 M Street',1908,'Bungalow','','','Louis M. Smith',66.66,7.53,'E',1.5,0,2,0,8,1,'This one-and-one-half-story bungalow has a hip roof with front and side dormers. The front porch is supported by tapered wood columns. This home was built as an investment property for Louis M. Smith, president of the Smith Jewelry Manufacturing Company. The home was held as a rental property until 1921 when Hans and Adna Flo bought and occupied the home. Flo was a clerk for the Federal Reserve Bank while Adna Flo was a well-known voice teacher in Salt Lake City.'],
    ['204 M Street',1906,'Victorian Eclectic','','Angus McKellar','William L. Squier',68.34,17.482,'W',1,0,1,0,0,1,'This Victorian cottage is probably a patternbook design. The home has a large, gable-roofed front bay. The gabled porch has a decorative oval-shaped window. The porch was restored in 1996. Angus McKellar built this home as well as 803 Fourth Avenue, 214 M Street, and 216 M Street for investment purposes.'],
    ['163 M Street',1910,'Bungalow','','Joseph R. Walker','Joseph R. Walker',66.66,14.667,'E',1,0,2,0,8,1,'This bungalow has a high hip roof with front and side dormers. The front porch has its original iron balustrades and tapered wooden columns. Noncompatible stairs were added to the north side of the home to access an upstairs apartment. Joseph R. Walker built this home as well as 165 M Street. Walker was the grand son of one of the four Walker brothers who founded Walker Brothers Department Store and the Walker Bank Company.'],
    ['135-137 M Street',1909,'Victorian Eclectic','Richard K. A. Kletting','Tako Company','Tako Company',66.66,11.786,'E',2,0,5,0,80,1,'This two-story duplex apartment building was built in a Victorian row-house style, a style that is rare in Salt Lake City. The building has a parapet roof with a corbelled cor nice in front. The front porch has its original wood Doric columns. The development of this building by a real estate firm known as the Tako Company represents the increase in multifamily housing during the early part of the twentieth century. Prominent Utah architect Rich ard K. A. Kletting designed this building.'],
    ['229 M Street',1905,'Victorian Eclectic','','Theodore Bussman','Frank W. and Lena C. Olmstead',66.66,19.256,'E',1,0,1,0,0,1,'This is a common Victorian cottage design found throughout the Avenues. There is a boarded-up lunette window in the main ga ble, while the front porch gable has returns and is supported by tapered wood columns. This cottage was built by Theodore Bussman for Frank and Lena Olmstead. Olmstead worked for the Fidelity Casualty Company in Salt Lake City. From 1915 until 1967 the home was owned by the Straup family.'],
    ['224 M Street',1921,'Prairie Bungalow','W. A. Stumm','Roscoe M. Tew','George B. Gudgell',68.34,18.46,'W',1,0,2,0,0,1,'Prairie-style bungalows such as this home are commonly found throughout Utah\'s early twentieth-century neighborhoods. This home has a hip roof and offset front porch. Building contractor and stone mason Roscoe M. Tew built this home as an investment. In 1924 George B. Gudgell became the first resident owner. Gudgell was a clerk at the R. E. Price Grocery Store at 700 South and 700 East in Salt Lake City.'],
    ['221 M Street',1907,'Victorian Eclectic','','Theodore Bussman','Theodore Bussman',66.66,18.726,'E',1,0,1,0,0,1,'The design of this Victorian cottage is commonly found throughout the Avenues. There is a lunette window in the main gable. The front porch gable has returns and is sup ported by iron posts that replaced the original columns. This home is similar to the adjacent 217 and 229 M Street. The cottage was built by Theodore Bussman, who lived in the home for one year.'],
    ['234 M Street',1905,'Victorian Eclectic','','James P. Kjergard','Burton O. and Missie E. Curtis',68.34,20.05,'W',2,6,1,0,0,1,'This two-story Victorian home has a projecting, gabled front bay. The one-story front porch has wood-shingle siding in the gable and wood Doric columns. James P. Kjergard built several homes in this portion of the Avenues including the adjacent 232 M Street. Upon comple tion of this home, it was purchased by Burton O. and Missie E. Curtis. Curtis was an assistant engineer for the Oregon Short Line Railroad.'],
    ['232 M Street',1903,'Victorian Eclectic','','James P. Kjergard','James P. and Thora Kjergard',68.34,19.52,'W',1.5,6,1,0,136,1,'This one-and-one-half-story, gable-roofed home has large side dormers. The gables have returns and the upper walls of the house are covered in wood-shingle siding. There is a small gable above the entrance to the Doric-columned front porch. James and Thora Kjergard were Danish immigrants who came to Utah in 1895. Kjergard was a contractor who built several homes in this portion of the Avenues.'],
    ['230 M Street',1890,'Victorian Eclectic','','','Richard B. Whitemore and William H. Shearman',68.34,18.99,'W',2,4,2,0,0,1,'This Victorian home has a main hip roof and a projecting, two-story, gabled front bay. A unique triangular window is found in the gable. The upper walls are covered in patterned, wood-shingle siding which flares out over the first floor. The stucco finish of the first floor may not be original to the home. The large, first-floor picture window replaced the original detailed front window.'],
    ['312 M Street',1890,'Victorian Eclectic','','','Harry E. and Fanny. Bailey',68.34,26.06,'W',1,0,1,0,0,1,'This small Victorian cottage with several rear additions has a gabled roof with chimneys at each end. The small front porch has turned columns and scroll-sawn brackets and trim. This home is typical of the older remaining Avenues homes built by new residents to Salt Lake City late in the nineteenth cen tury. Harry E. Bailey and his wife Fanny came to Utah in 1887 after converting to the Mormon faith in England. They built this home in 1890.'],
    ['307 M Street',1879,'Craftsman','','','Ephraim Caffall',66.66,25.863,'E',1.5,6,1,0,0,1,'This Craftsman-style home is covered in wood-shingle siding. The gable roof has supporting brackets at the ends. The cob blestone chimney, front porch railing, street wall, and pergola supports bring in natural elements important to the Craftsman style. This home most likely incorporates an 1879 vernacular structure built by Ephraim Caffall. In 1910, Rachel McMaster, a real estate speculator, purchased the property and expanded the home to its present proportions.'],
    ['280 M Street',1918,'Prairie Bungalow','H. McKean','Joshua M. Worthen','Joshua M. and Alfreda F. Worthen',68.34,23.179,'W',1,0,2,0,0,1,'This brick, one-story bungalow exhibits the horizontal lines of Prairie-style architecture. It has a low hip roof and front porch supported by paired brick columns. Joshua M. Worthen, a contractor, built this home for his family at a cost of two thousand dollars. In 1920 he sold the home to Olaf and Edna Erickson. Erickson was employed as a freight and passenger agent for the Southern Pacific Railroad.'],
    ['340 M Street',1898,'Victorian Eclectic','','Croxford Brothers','Joseph M. Lindsey',68.34,27.899,'W',1.5,0,4,0,0,1,'This historic Avenues home, originally Victorian Eclectic, has been extensively remodeled twice in its history. Few architectural elements remain from the original home. A dominating, shingle-covered mansard roof was added to the home in the 1960s. In 2002 the home\'s exterior was changed to a French Country style. Joseph M. and Rose A. Lindsey had this home built on the corner across from his family\'s former resort.'],
    ['328 M Street',1903,'Victorian Eclectic','','Brewster and Oakley','Charles J. and Alice Dangerfield',68.34,27.369,'W',1.5,0,1,0,0,1,'This well-preserved, brick Victorian home has a small, gabled front porch supported by wooden Doric columns. Under this front porch is a decorative leaded-glass oval window. The home was built for Charles J. and Alice Dangerfield. Dangerfield, an immigrant from England and a tinsmith, was the foreman for the David James Company of tinners. The Dangerfield family remained in the home until 1930 when it became a rental property.'],
    ['83 N Street',1890,'Victorian Eclectic','','Henry A. Ferguson','Alexander and Ivy Cowie',70.785,7.145,'E',1.5,7,1,0,0,1,'This one-and-one-half-story, ornate Victorian cottage was most likely built from a patternbook design. The front porch has a small gable over the entrance and turned columns, and the first floor is covered in shiplap siding. A carpenter, Henry A. Ferguson, built this home and immediately sold it to Alexander and Ivy Cowie. Cowie was also a carpenter. In 1932 the home was sold to Ole L. and Mary C. Shumway, who had rented the residence since 1930.'],
    ['78 N Street',1909,'Bungalow','','Agatha P. Schettler','Grace C. Stratton',72.465,6.81,'W',1.5,0,0,0,8,1,'This one-and-one-half-story bungalow has a gable roof with a large, front center dormer window. The full-faced front porch has wooden columns and the front entrance is marked by a small gable. Agatha P. Schettler built this home and the nearly identical 74 N Street for invest ment purposes. Upon completion the property was purchased by Grace C. Stratton, an osteopathic physician. She served in the Utah State Legislature in 1916 and 1918.'],
    ['25 N Street',1909,'Bungalow','Bernard O. Mecklenburg','','Edward A. Althoff',70.785,2.619,'E',1,0,0,0,0,1,'This one-story bungalow has been stripped of most of its original architectural details. This home and the adjacent 21 N Street were designed by prominent Salt Lake City architect Bernard O. Mecklenburg, who was known for several large homes designed on South Temple Street. The home was built as a rental property for realtor Edward A. Althoff. In 1912 Archibald E. Tomlinson, vice president and director of the Smith Faus Drug Company, bought and occupied the house. In 1920 the home was purchased by H. Eugene Glenn, a printer for the Salt Lake Tribune newspaper.'],
    ['123 N Street',1890,'Victorian Eclectic','','Frank E. McGurrin and Elmer E. Darling','Charles H. Brink',70.785,10.345,'E',2,6,2,0,0,1,'This two-story Victorian home has a hip roof and gabled front bay. The gable is covered in patterned, wood-shingle siding. A first-floor, front bay window projects from the facade. The original wood porch columns were replaced by iron posts in the 1960s and have been recently restored. Avenues developers Frank E. McGurrin and Elmer E. Darling built this home and the now demolished 125 N Street.'],
    ['118 N Street',1895,'Victorian Eclectic','Daniel H. Bero','Daniel H. Bero','Grant Swan',72.465,9.56,'W',2,0,1,0,0,1,'This two-story, brick Victorian home has a projecting, front, three-sided gable. The front windows have rough-faced stone sills and lintels. An arched opening graces the small, one-story front porch. Architect and builder Daniel H. Bero built this home as an investment. Soon after completion, it was purchased by Grant Swan, a livestock dealer.'],
    ['89 N Street',1889,'Dutch Colonial Revival','','','Amos Cardwell',70.785,7.675,'E',1,4,3,0,0,1,'This Dutch Colonial Revival cottage has a gambrel roof. The front facade of the roof is covered in wood-shingle siding and the small front porch has wood Doric columns. The stucco finish covers brick and may not be original to the home. This residence was built for Amos Cardwell, a shoemaker who practiced his trade on the premises. The home is representative of the numerous neighborhood commercial services found in the Avenues in the late nineteenth century.'],
    ['273 N Street',1905,'Victorian Eclectic','','','Albert E. Buckwell',70.785,22.917,'E',1.5,6,1,0,0,1,'This is a one-and-one-half-story, gable-roofed Victorian home. The main gable and porch gable have patterned, wood-shingle siding. Albert E. Buckwell, a clerk at the ZCMI department store, was the first resident owner of the property. Buckwell was a member of the Mormon Tabernacle Choir and sang at the dedication of the Salt Lake City Temple. His wife lived in this home until her death in 1964.'],
    ['182 N Street',1898,'Victorian Eclectic','','','Carl O. Johnson',72.465,15.06,'W',2,7,1,0,0,1,'This two-story Victorian home is covered in shiplap wood siding. The front gable has returns, and a simple wood cornice runs under the eaves. The original front porch and a second-story door have been removed from the home. Carl O. Johnson, owner of the adjacent Salt Lake Monument Company, had this home built as an investment. In 1915 he moved from the building that housed his business into this home and lived here until his death in 1940.'],
    ['167 N Street',1892,'Queen Anne','','Miller and Miller','Charles E. Stevens',70.785,14.143,'E',1.5,0,1,0,0,1,'This Queen Anne Victorian home has an irregular plan, complex roof shape, an asymmetrical facade, and detailed exterior woodwork. The Miller and Miller Mortgage Company built this home and sold it to Charles E. Stevens, who held on to the property as a rental home. Successive owners up until 1935 both occupied and rented out the home. At that time, Holger P. V. and Anna Hansen purchased the property. Hansen was a Salt Lake City policeman and security guard at the University of Utah.'],
    ['325 N Street',1918,'Prairie Style Bungalow','','','Carl A. Miller',70.785,26.911,'E',1,0,2,0,0,1,'This hip-roofed bungalow is one of the most common bungalow designs found throughout Utah. The low hip roof is typical of the Prairie style of architecture. This home was built at a cost of three thousand dollars for Carl A. Miller, a stone-cutter and long-time partner in the nearby Salt Lake Monument Works. A leader in the LDS Church\'s Twenty-seventh Ward, he laid the cornerstone of their building in 1902 and the cornerstone of the recreation hall in 1927. Miller lived in this home until his death in 1943.'],
    ['275 N Street',1890,'Victorian Eclectic','','','Walter C. Farrow',70.785,23.447,'E',1,7,1,0,0,1,'This frame cottage has a front gable with returns. The large front window has wooden lintel decoration with dentil molding. The house is covered in shiplap siding. Walter C. Farrow, a motorman for the Salt Lake City Railroad, sold this home soon after completion to Samuel J. and Ann E. Coombs. Coombs was a painter who lived at the adjacent 277 N Street.'],
    ['75 O Street',1898,'Victorian Eclectic','Walter E. Ware','A. L. Namlin','Henry C. Phipps Jr.',74.91,6.085,'E',1.5,0,1,0,8,1,'This large Victorian home has patterned, wood-shingle siding on its dormer and gables. A corbelled brick belt course separates the first and second stories. The wide, Doriccolumned front porch has a center gable. Prominent Salt Lake City architect Walter E. Ware designed this home as well as 77, 79, and 81 O Street. The four homes were built for Henry C. Phipps Jr. as investment properties.'],
    ['69 O Street',1902,'Victorian Eclectic','','Anderson Realty Company','Edgar R. Wood',74.91,5.555,'E',1.5,0,1,0,0,1,'This home is among a number of similar residences developed by the Anderson Realty Company in this portion of the Avenues. Under the cornice is a corbelled brick belt course that surrounds the second-floor window arches. The porch has a gable roof and wooden Doric columns. Edgar R. Wood, a teller for Wells Fargo Bank, purchased the residence upon completion. In 1903 he sold the home to Belle and Frank Browning.'],
    ['20 O Street',1909,'American Four Square','','','Charles A. and Matilda J. Herman',76.59,1.964,'W',2,0,2,0,8,1,'This two-story, Four Square type home has a hip roof with a center dormer. A contemporary remodel of this home occurred in the 1960s, stripping the building of its original detailing and including the removal of the original front porch. The front porch has since been rebuilt. This home was built at a cost of four thousand dollars for Charles and Matilda Herman. Herman was a U.S. deputy land surveyor.'],
    ['79 O Street',1898,'Victorian Eclectic','Walter E. Ware','A. L. Namlin','Henry C. Phipps, Jr.',74.91,7.145,'E',1.5,4,1,0,8,1,'This Victorian home has patterned, wood-shingle siding on its dormer and gables. A corbelled brick belt course separates the first and second stories. The wide, Doric-columned front porch has a center gable. Prominent architect Walter E. Ware designed this home as well as 75, 77, and 81 O Street for Henry C. Phipps Jr., who had the homes built as investments. The house was leased to Ernest Bamberger.'],
    ['78 O Street',1884,'Vernacular','','','Alice Williams',76.59,6.613,'W',1,0,0,0,0,1,'This one-story Vernacular cottage is one of the older homes standing in this portion of the Avenues. It has an L-shaped floor plan with two gable-roofed wings. The small front casement windows are not original to the home. Ownership of this property changed frequently until 1890 when Zealous and Emma Wormuth purchased the home. Wormuth was the proprietor of the Manitou Ho tel located at 125 East Third South in Salt Lake City.'],
    ['77 O Street',1898,'Victorian Eclectic','Walter E. Ware','A. L. Namlin','Henry C. Phipps, Jr.',74.91,6.615,'E',1.5,0,1,0,8,1,'This Victorian home has patterned, wood-shingle siding on its dormer and gables. A corbelled brick belt course separates the first and second stories. The wide, Doric-columned front porch has a center gable. Prominent architect Walter E. Ware designed this home as well as 75, 79, and 81 O Street for Henry C. Phipps Jr. as invest ment properties. The building was initially leased to Casper L. Robertson, secretary of the Diamond Mining Company.'],
    ['116 O Street',1896,'Victorian Eclectic','','','James K. Shaw',76.59,9.952,'W',2,0,2,0,4,1,'This two-story, brick Victorian home has a hip roof and a two-story porch on the southwest corner supported by wood columns. The upper portion of the porch is enclosed and the windows are not original to the home. This home was built for a realtor named James K. Shaw. It was held as a rental property by three different realtors until 1913. Stanley W. Wade purchased the home that year and became the first resident owner.'],
    ['111 O Street',1906,'Craftsman','Walter E. Ware and Alberto O.','','',74.91,8.97,'E',1.5,0,1,0,2,1,'Treganza original owner: Charles Read This home, designed by prominent architects Walter E. Ware and Alberto O. Treganza, is the best example of English Arts and Crafts design in the Avenues. The art glass windows, heavy, rounded exposed joints, and doubled or tripled porch posts are typical of the style. The half-timbered gable and steep roof are Tudor or English Arts and Crafts elements. The interior woodwork has been well preserved. The exterior wood shingle siding was covered by asbestos shingles for several decades but has since been restored.'],
    ['81 O Street',1898,'Victorian Eclectic','Walter E. Ware','A. L. Namlin','Henry C. Phipps, Jr.',74.91,7.675,'E',1.5,0,1,0,8,1,'This Victorian home has patterned, wood-shingle siding on its dormer and gables. A corbelled brick belt course separates the first and second stories. The wide front porch has paired Doric columns and a small center gable. Prominent architect Walter E. Ware designed this home as well as 75, 77, and 79 O Street for Henry C. Phipps Jr., who had the homes built as investments. The house was initially leased to David\'s.'],
    ['120 O Street',1907,'Bungalow','','James Mulyran','Anna\'s. and N. Edward Liljenberg',76.59,11.012,'W',1,4,0,0,0,1,'This one-story bungalow has been significantly altered through the decades to reflect the Mission style with its stucco finish and arched front windows. This small home was most likely built by James Mulyran. He and his wife, Mary, sold the property to Anna and Edward Liljenberg for $1,950. Liljenberg, a Salt Lake City architect, designed several prominent residences and schools including some of the original buildings at Westminster College. In 1912 the home was sold to Albert E. and Emma T. Bennett, who maintained the home as a rental property for several decades.'],
    ['119 O Street',1890,'Victorian Eclectic','','Thomas Allen','Thomas Allen',74.91,10.476,'E',1,7,1,0,0,1,'This one-story Victorian cottage is most likely a pattern-book design. The home is covered in wooden, shiplap siding with the gable covered in shingles. The front porch has wood Doric columns. This small home was built by Thomas Allen, a carpenter, who lived here until 1923. At that time the home was purchased by Isabel M. Sears, the widow of prominent Salt Lake City businessman Septimus W. Sears.'],
    ['118 O Street',1895,'Victorian Eclectic','','','Oscar Eliason',76.59,10.482,'W',1,0,1,0,0,1,'This is a plain Victorian cottage covered in asbestos shingle siding. The porch is supported by metal porch posts from the 1960s. While the front bay window is not original, it adds character to the facade. Oscar Eliason, a jeweler, purchased this home upon completion for two thousand dollars. In 1898 Patrick E. and Annie M. Connor owned the property.'],
    ['68 P Street',1891,'Victorian Eclectic','','Frank E. McGurrin and Elmer E. Darling','Frank E. McGurrin and Elmer E. Darling',80.715,6.024,'W',1.5,4,4,0,0,1,'This home has been heavily remodeled and stripped of its historic detailing. The front porch is enclosed with a mansard roof, and the exterior is covered in aluminum siding. The home is an example of the modernization of Avenues properties which took place in the 1950s, 1960s, and 1970s. Frank McGurrin and Elmer Darling built this home as part of the Darlington Place development, and it was maintained as a rental property by several owners. Clem C. and May H. Carhart bought the home in 1920.'],
    ['67 P Street',1896,'Queen Anne','S. W. Druce','','John R. and Nellie J. Foulks',79.035,6.024,'E',1.5,0,1,1,0,1,'This well-preserved Queen Anne style home has a tower on the southeast corner covered in wood-shingle siding and topped with a conical roof. A corbelled brick cornice runs under the eaves. This home was built for John and Nellie Foulks. Foulks was a mining entrepreneur who had previously worked for the American Falls Canal Company and the Lyman Seed Company. After 1900, the home was briefly held as a rental property by Charles O. Merrill.'],
    ['38-40 P Street',1909,'American Four Square','W. Pack','','Daniel F. and Agnes H. Morgan',80.715,3.536,'W',2,0,2,0,24,1,'This two-story brick duplex has a front center dormer window projecting from the hip roof. The one-story front porch has square, tapered wood columns. The duplex stands as an example of the trend away from single-family residences in the Avenues during the first half of the twentieth century. The building was built for Dan iel and Agnes Morgan, who lived for several decades in one side of the building while renting out the other side. Morgan was a postmaster.'],
    ['75 P Street',1891,'Victorian Eclectic','','Frank E. McGurrin and Elmer E. Darling','Frank E. McGurrin and Elmer E. Darling',79.035,6.554,'E',1,0,1,0,0,1,'This single-story Victorian cottage has a unique, large arched window with corbelled brick molding above and decorative panes in the transom. The front porch has wooden Doric columns. Avenues developers Frank McGurrin and Elmer Darling built this home as part of their Darlington Place development. Initially it was held as a rental property until 1894 when Francis E. and Emily Shafer became the first resident owners. Shafer was the chief clerk for the Utah Central Railroad.'],
    ['74 P Street',1893,'Victorian Eclectic','','John C. Shipp','J. C. Elliot King',80.715,7.084,'W',2,0,2,0,16,1,'This two-story, shingle-sided Victorian home has a main hip roof and projecting, hip-roofed front bay. The arched front porch may be an early twentieth-century modification. John C. Shipp, deputy clerk of the Utah Supreme Court, built this home and 70 P Street. He sold this property to J. C. Elliot King. A prominent Salt Lake City physician and surgeon, Mr.'],
    ['70 P Street',1893,'Queen Anne','','John C. Shipp','Charles L. Rood',80.715,6.554,'W',2,0,1,4,8,1,'This home exhibits massing and detailing typical of the Queen Anne style. A large gable-roofed dormer and two-story corner bay project from the front of the home. The front porch is supported by turned wood columns. For many years in the twentieth cen tury the house was covered in aluminum siding. John C. Shipp, deputy clerk of the Utah Supreme Court, built this home and 74 P Street as investment properties.'],
    ['131 P Street',1904,'Victorian Eclectic','','','D. William and Anna H. McAllister',79.035,10.74,'E',1.5,6,1,0,0,1,'This well-preserved, one-and-one-half-story Victorian home has complex roof massing. The front gable is covered in patterned, wood-shingle siding. The large, first-floor front window in the bay has a leaded-glass transom. The front porch columns were recently restored, replacing 1950s iron posts. The home is similar to 125 P Street, and both homes were most likely built by the same developer.'],
    ['79 P Street',1901,'Victorian Eclectic','','','Mary A. Craig',79.035,7.614,'E',2,0,1,0,0,1,'This two-story Victorian home is covered in multicolored bricks. Two front windows have leaded-glass transoms, and there is a second-story, oval front window. The front porch has wooden Doric columns. This home was built for Mary A. Craig as an investment rental property. In 1905 Walter B. and Lucy N. Wingate purchased the home.'],
    ['77 P Street',1890,'Queen Anne','','Frank E. McGurrin and Elmer E. Darling','Frank E. McGurrin and Elmer E. Darling',79.035,7.084,'E',2,4,1,4,0,1,'The mixed material and massing of this home shows influence of both the Queen Anne and Shingle styles. The southeast corner of the home is dominated by an octagonal bay, while the northeast corner features a two-story, recessed porch with an enclosed second story. Several first-floor windows have been replaced with aluminum windows. Frank McGurrin and Elmer Darling built this home as part of the Darlington Place development. The home was maintained as a rental property by several owners until 1901 when it was bought by John A. Reeves, a freight agent for the Oregon Short Line Railroad.'],
    ['170 P Street',1891,'Queen Anne','','','Eli B. Kelsey',80.715,14.274,'W',2,7,1,1,0,1,'This two-story home shows the influence of the Queen Anne style. There is a southeast corner tower, and the one-story front porch curves in to meet the tower. The home is covered in shiplap siding. Real estate developer Eli B. Kelsey had this home built as an investment. It was held as a rental property by several owners including Russel L. Tracy, president of Tracy Loan and Trust, until 1904.'],
    ['149 P Street',1903,'American Four Square','','Adolf and Lucy Richter','Adolf and Lucy Richter',79.035,11.8,'E',2,0,2,0,0,1,'This brick, Four Square type home has a small, one-story front porch with a gable roof and returns. It is supported by wood Doric columns. The home was restored in 2005. Avenues developers Adolf and Lucy Richter built this home for investment purposes and maintained it as a rental until 1910. At that time Albert and Nellie Weber, the current tenants, purchased the home.'],
    ['133 P Street',1903,'Dutch Colonial Revival Bungalow','','Adolf and Lucy Richter','Hattie V. Trunnell',79.035,11.27,'E',1,0,3,0,8,1,'This Dutch Colonial Revival bungalow has a gambrel roof, typical of the style, and two front dormer windows. The porch stretches across the front of the home and is supported by Doric columns. Avenues developers Adolf and Lucy Richter built this home. Upon completion it was sold to Hattie V. Trunnell for $4,400. The home changed hands several times until 1917 when it was purchased by Annie L. Sands.'],
    ['180 P Street',1891,'Victorian Eclectic','','','John H. and Rosaline G. Woodmansee',80.715,15.125,'W',1,0,2,0,0,1,'This is a Victorian cottage with a main hip roof and a projecting, gabled front bay. Elaborate, cut-wood brackets support the wood-shingle-sided gable. The original front porch has been removed from the home. This home was built for John H. Wood-mansee, who came to Utah in 1874 and found success in the mining industry. He was also an active leader of the LDS Church, serving on the Quorum of the Seventy.'],
    ['27 Q Street',1897,'Victorian Eclectic','','','Robert E. McConaughy',83.16,2.685,'E',2,0,2,0,0,1,'This two-story Victorian home has a main hip roof with a gabled front bay. The front porch is supported by square, tapered wooden columns and has a wood-paneled bay window above. The home was built for Robert McConaughy as an investment property. He and his wife resided at the now-demolished 25 Q Street. McConaughy was involved in the lumber industry as well as mining and land investment.'],
    ['26 Q Street',1909,'Bungalow','','George C. Greene','Arthur D. and Linda M. Smith',84.84,2.822,'W',1.5,0,0,0,2,1,'This one-and-one-half-story bungalow has half-timber decoration on the front gable. The full-faced front porch is supported by square, tapered columns. A compatible addition was made to the second story of the home in 2008. Developer and builder George C. Greene built this home and 22 Q Street. Arthur D. and Linda M. Smith became the first resident owners in 1911.'],
    ['22 Q Street',1909,'Bungalow','','George C. Greene','Michael and Anna Ryan',84.84,2.292,'W',1,0,0,0,0,1,'This bungalow\'s facade was heavily remodeled in the 1960s altering its original architectural character. It is a remaining example of attempts to modernize Avenues homes during the long period of neighborhood decline. The general layout of the home is typical of many common middle-class bungalows built in Utah between 1908 and 1925. Developer George C. Greene built this home and 26 Q Street. Michael and Anna Ryan were the first resident owners.'],
    ['88 Q Street',1898,'Commercial','','','Augusta and Andrew Mortenson',84.84,7.399,'W',1.5,0,5,0,32,1,'This well-preserved, flat-roofed, brick commercial structure is similar to many other corner markets found in the Avenues. It is attached to the house at 82 Q Street. Augusta and Andrew Mortenson opened their grocery business here in 1898. The Mortenson family added the adjacent home in 1902. In 1909 Maria Moench purchased the property.'],
    ['87 Q Street',1897,'Victorian Eclectic','','Bothwell and McConaughy','Adolf and Lucy Richter',83.16,7.53,'E',2,0,2,0,0,1,'This two-story Victorian home has a main hip roof and projecting, hip-roofed front bay. A Doric-columned front porch runs the length of the house, and the original Crager Iron Works fence still runs along Q Street. The construction firm of Bothwell and McConaughy built this home along with the nearly identical homes at 79 and 83 Q Street. Adolf and Lucy Richter occupied the home upon completion. The Richters owned the A. Richter Real Estate Company.'],
    ['73 Q Street',1900,'American Four Square','','Joseph G. Jacobs','Joseph G. Jacobs',83.16,6.351,'E',2,6,2,0,0,1,'This two-story home is an early version of the popular Four Square type residence. The second floor is covered by wood-shingle siding. A small Victorian cottage can be found in the rear of the home. Joseph G. Jacobs owned this entire block and built several homes on the property. This house was built in 1900 and held as a rental property.'],
    ['175 Q Street',1891,'Victorian Eclectic','','Frank A. Grant','Luther B. Sutton',83.16,15.06,'E',2,0,1,0,0,1,'This is a two-story, gable-roofed Victorian home. The full-faced front porch with Craftsman-style columns replaced the original porch around 1920. The large shingles used for siding are not the original exterior finish. Frank A. Grant built this home and several others on the block. Upon completion the property was purchased by Luther B. Sutton, who worked as a streetcar conduc tor for thirty years.'],
    ['166 Q Street',1916,'Prairie Bungalow','','Avery N. Timms','Avery N. Timms',84.84,14.208,'W',1,0,2,0,0,1,'This is an excellent example of a one-story, brick, hip-roofed Prairie-style bungalow. The cement belt course on the exterior emphasizes the horizontal aspects of this style. The front porch is supported by paired brick columns. Avery N. Timms built this home for himself. Timms came from a family of builders that built several homes in the Avenues.'],
    ['110 Q Street',1921,'Bungalow','','Adolf and Lucy Richter','William A. Hilton',84.84,9.672,'W',1,0,0,0,0,1,'This bungalow has a jerkin-head roof, half-timbered decorative framing, and battered wood columns supporting the front porch. The home is similar to a typical bungalow design found in architectural pattern books. Avenues developers Adolf and Lucy Richter built this home and 116 Q Street as in vestments. William A. Hilton was the first resident owner. From 1910 until 1941 Mr.'],
    ['198 Q Street',1896,'Victorian Eclectic','','Frank A. Grant','John P. Eckers',84.84,15.845,'W',2,0,2,0,8,1,'This two-story Victorian home features a hip roof and a front, gabled, attic-vent dormer. The small front porch has a jerkin head roof and wooden columns. The house was covered with asbestos siding in the 1950s but the exterior has been recently restored. Real estate developer Frank A. Grant built this home and several others on the block. John P. Eckers, who worked at Smith\'s Drug Store, purchased the property upon completion.'],
    ['180 Q Street',1896,'Victorian Eclectic','','Frank A. Grant','Albion W. Caine',84.84,14.738,'W',1.5,0,1,0,0,1,'This Victorian home has a high gable roof. The Colonial-style trim around the front door and second-story window shutters was added in the mid-twentieth century. The front porch has been restored to replicate the original structure removed from the home in the 1960s. Developer Frank A. Grant built this home and several others on the block. Albion W. Caine became the first resident owner.'],
    ['72 R Street',1891,'Victorian Eclectic','','Frank McGurrin and Elmer Darling','William E. Firman',88.965,6.351,'W',2,0,2,0,16,1,'This two-story Victorian home has a main hip roof and a projecting, gabled front bay. The front windows were changed and the porch altered in the 1950s. This home was built as part of Frank McGurrin and Elmer Darling\'s Darlington Place development and was sold upon completion to William E. Firman, vice president of the Salt Lake City Soda Water Company. He lived in the home until the mid-1890s when the property became a rental unit. In 1890 Alan T. Sanford purchased the home and continued to rent it to Mr.'],
    ['69 R Street',1899,'Victorian Eclectic','','N. W. Baysinger','William and Mary Craig',87.285,6.351,'E',1,6,2,0,0,1,'This Victorian cottage has hip roofs and a gabled front porch. The porch gable has wood-shingled fascias and siding. Iron posts replaced the original, slim, paired Doric columns in the 1970s. This home is similar to the adjacent 77 R Street. The home was built for William and Mary Craig as an investment and rental property.'],
    ['25 R Street',1892,'Victorian Eclectic','Frederick A. Hale','Elmer E. Darling','Joseph P. Bache',87.285,2.226,'E',1.5,7,1,0,0,1,'This well-preserved Victorian home has scroll-sawn cutouts on the gables. The second floor\'s siding flares out over the clapboard-sided first story. The front bay window was added in 1936. The front porch was also altered in the 1936 remodel. This home, designed by prominent architect Frederick A. Hale for Elmer E. Darling, was most likely part of Elmer Darling and Frank McGurrin\'s Darlington Place development.'],
    ['187 R Street',1897,'Victorian Eclectic','','Frank A. Grant','Peter W. Madsen',87.285,15.321,'E',1.5,0,1,0,8,1,'This one-and-one-half-story Victorian home has a tall gable roof. Patterned wood shingles cover the front and rear gable ends. The arched opening of the front porch may not be original to the design. A large dormer has been added on the south side. Avenues developer Frank A. Grant built this home along with 185 and 189 R Street.'],
    ['131 R Street',1903,'Victorian Eclectic','David C. Dart','Aaron Keyser','David C. Dart',87.285,11.262,'E',1.5,0,1,0,0,1,'This Victorian home has gable roofs, with the gable ends covered in wood-shingle siding. A projecting brick belt course runs around the house at the tops of the windows. The front porch is supported by wood columns. Avenues developer Aaron Keyser built this home. It was most likely designed by noted Salt Lake City architect David C. Dart, who was the first owner of the home.'],
    ['40 S Street',1895,'Victorian Eclectic','','','William H. Dale',93.09,3.55,'W',1,6,2,0,0,1,'This heavily altered Victorian home has a main hip roof and a small, gabled front bay. While the upper walls have their original wood-shingle siding, the first story was covered in large-shingle siding in the 1970s. The Bungalow-style front porch was most likely added in the 1920s. William H. Dale, manager of the Middlesex Banking Company, was the original resident owner of this property. Dale served as Salt Lake County treasurer and was a member of the Salt Lake City Council.'],
    ['36 S Street',1899,'Victorian Eclectic','David C. Dart','Rachel McMaster','Rachel McMaster',93.09,3.02,'W',1.5,6,2,0,8,1,'This small Victorian home has a hip roof, a front dormer window, and a gabled front porch. The dormer and porch gables have wood-shingled fascias and siding. The home was designed by prominent architect David C. Dart, who designed homes of varying styles for several years in the Avenues. Developer Rachel McMaster built this home and lived in it briefly before renting it out. In 1908, Walter C. Shipp became the owner.'],
    ['30 S Street',1900,'Shingle Style','Frederick A. Hale','','Charles B. Markland',93.09,2.49,'W',1.5,6,1,0,0,1,'This Shingle-style building was the carriage house for the Markland Mansion at 1205 South Temple. The carriage entry was in the center of the west facade, and the second story served as a hay loft. The carriage house was built around 1900 and possibly designed by prominent architect Frederick A. Hale, who also designed the Markland Mansion. The carriage house was converted into a dwelling in 1931 by Margaret Wicks, the daughter of Joseph Walker who owned the adjacent mansion. Wicks brought paneling, flooring, and a fireplace mantel from her grandfather\'s mansion on Main Street.'],
    ['77 S Street',1891,'Victorian Eclectic','F. H. Perkins','F. H. Perkins','William B. and Ella Andrew',91.41,6.875,'E',1.5,0,2,0,0,1,'This Victorian home has a main hip roof and projecting front and north gabled bays. The front gable has unique lattice and bargeboard siding. A bracketed cornice with dentil molding runs under the eaves. The first-floor front porch was partially enclosed for several decades. Architect and builder F. H. Perkins built this home and 81 S Street.'],
    ['76 S Street',1898,'Victorian Eclectic','Daniel H. Bero','Daniel H. Bero','Sumner Washburn',93.09,6.351,'W',1.5,0,1,0,0,1,'This Victorian home has projecting front and north gabled bays. A corbelled brick cornice runs under the eaves. At the bottom of the windows are stone sills with corbelled brick dentils. The front porch is not original to the home. Architect and builder Daniel H. Bero built this home as well as 78, 80, and 86 S Street.'],
    ['69 S Street',1904,'Victorian Eclectic','Bernard O. Mecklenburg','','Bernard O. Mecklenburg',91.41,6.024,'E',1.5,0,2,0,8,1,'This well-preserved Victorian home has a main hip roof, front dormer window, and a gabled front bay with a lunette window and returns. Upper walls have wood-shingled siding while the first floor is brick. The adjacent garage is a recent structure that replaced a smaller Victorian home. This home was designed by and built for prominent Utah architect Bernard O. Mecklenburg. Mecklenburg\'s most important work was the completion of the Cathedral of the Madeleine.'],
    ['84 S Street',1898,'Victorian Eclectic','Daniel H. Bero','Daniel H. Bero','John Brown',93.09,7.675,'W',2,0,2,0,0,1,'This two-story Victorian home has a main hip roof and a projecting, hip-roofed front bay. The front porch is not original to the home. Architect and builder Daniel H. Bero built this home along with 76, 78, and 80 S Street. He transferred ownership to carpen ter John Brown. The home was maintained as a rental property by several owners until 1925 when Edward and Sarah Taylor purchased the home.'],
    ['80 S Street',1897,'Victorian Eclectic','Daniel H. Bero','Daniel H. Bero','Austin H. and Lena H. Bemis',93.09,7.145,'W',2,0,2,0,0,1,'This two-story Victorian home has a main hip roof and a projecting, hip-roofed front bay. Upper walls are covered in patterned, wood-shingle siding. The main floor is buffcolored brick which is now painted. The full-face front porch has Doric columns. Architect and builder Daniel H. Bero built this home along with 76, 78, and 86 S Street.'],
    ['79 S Street',1892,'Victorian Eclectic','F. H. Perkins','F. H. Perkins','F. H. Perkins',91.41,7.405,'E',2,0,1,0,0,1,'This two-story Victorian home has a mix of hip and gable roofs. The front gable has paneled bargeboards and a horizontal cornice with shamrock-like ornament. The upper portion of the home has been covered in asbestos siding, and the front windows are not original to the home. Architect and builder F. H. Perkins built this home along with 77 and 81 S Street. Ti tle to the home passed through several owners until 1898.'],
    ['190 S Street',1897,'Victorian Eclectic','','Frank A. Grant','Edwin L. Carpenter',93.09,15.845,'W',2,7,1,0,0,1,'This is a two-story Victorian home with a main jerkin-head roof and a projecting, gabled front bay. The front gables have bargeboard and bull\'s-eye molding. Asbestos siding covers the original shiplap wood siding. Avenues developer Frank A. Grant built this home along with 176, 180, and 184 S Street. He sold the home to Edwin L. Car penter, a sales agent for the Pleasant Valley Coal Company.'],
    ['176 S Street',1897,'Victorian Eclectic','','Frank A. Grant','James X. Ferguson',93.09,14.601,'W',1.5,7,1,0,0,1,'This Victorian home has a main gable and projecting, front gabled bay. The upper portion of the house is covered in patterned wood siding while the first floor is covered in shiplap siding. A sunburst design adorns the gable on the front porch. Avenues developer Frank A. Grant built this home along with 180, 184, and 190 S Street. He sold the home to James X. Fer guson for $3,500.'],
    ['107 T Street',1909,'Craftsman','','','George E. Airis',95.535,8.905,'E',1.5,0,1,0,0,1,'This Craftsman-style home has large, faceted brackets and unique geometric pat terns in the windows. Unlike most Avenues homes on corner lots, the main entrance faces the side of the lot on T Street. This home may have been designed by Walter Ware and Alberto Treganza as it appears to be a more modest, smaller version of 111 O Street. This home replaced an older, pre-1898 dwelling. George E. Airis had this residence built and moved into it from 1047 Third Avenue.'],
    ['82 T Street',1889,'Vernacular/Craftsman','','','Jacob and Katie Ann Chatterton',97.215,7.202,'W',1,7,0,0,0,1,'This cottage incorporates an older vernacular structure. The front porch exhibits characteristics of the Craftsman style. Jacob and Katie Ann Chatterton built a frame home on the land holdings of Benjamin and Mary Ann Guiver, who built several homes on this block. In 1892, William H. Guiver bought the two-room house and property for $1,750. He lived at 96 T Street and maintained this house as a rental.'],
    ['68 T Street',1895,'Victorian Eclectic','','E. W. Druce','George and Amanda Guiver',97.215,5.958,'W',1.5,0,1,0,16,1,'This one-and-one-half-story Victorian cottage has a front gable with patterned, wood-shingle siding. It is similar to many small Avenues Victorian homes of pattern-book design. The original front porch columns have been replaced by iron posts, and there is evidence that a second door may have existed in place of the south front window. This would indicate that the home may have been split into a duplex at one time. E. W. Druce built the home for George and Amanda Guiver at a cost of $950.'],
    ['168 T Street',1911,'Craftsman Bungalow','','C. W. Heastrup','Charles R. Pike',97.215,14.143,'W',1,6,0,0,0,1,'This is a one-story Craftsman Bungalow style home. Vinyl siding covers the front gable and its original wood-shingle siding. The heavy, decorative support brackets and raf ter ends have also been covered in siding. The wide front porch rests on wood-paneled corner columns. This bungalow was built by C. W. Heastrup for Charles R. Pike.'],
    ['132 T Street',1896,'Victorian Eclectic','','Herbert G. Button','Herbert G. Button',97.215,10.941,'W',2,0,1,0,0,1,'This two-story Victorian home has a unique, projecting, hip-roofed front bay. The front porch is supported by Doric columns. Herbert G. Button built this home and 124 T Street for investment purposes. Button rented out the home for ten years. It is an example of the increasing amount of absentee ownership in the Avenues during this period.'],
    ['124 T Street',1896,'Victorian Eclectic','','Herbert G. Button','Robert N. Pipes',97.215,10.411,'W',2,0,2,0,8,1,'This two-story Victorian home has a main hip roof, a south-side dormer window, and a projecting gable front. A corbelled brick course separates the first and second floors. Herbert G. Button built this home and 132 T Street for investment purposes. Rob ert N. Pipes, an insurance salesman, was the first resident owner. In 1907 he sold the home to another insurance salesman named Alfred H. Ensign.'],
    ['185 T Street',1916,'American Four Square/Prairie Style','','Orson A. Allen','Orson A. and Edith\'s. Allen',95.535,15.714,'E',2,0,2,0,0,1,'This brick, two-story, Four Square type home shows the influence of the Prairie style with its low hip roof and wide, projecting eaves. There were originally horizontal bands of casement windows on the second floor. The one-story front porch has a hip roof that echoes the main one. This home and the adjacent 179 T Street were built by Orson A. Allen, a prominent contractor in Salt Lake City. He kept this home for his family, and his wife, Edith, remained in the home until the early 1970s.'],
    ['179 T Street',1916,'Bungalow','','Orson Allen','Sterling B. Talmage',95.535,15.131,'E',1,0,0,0,8,1,'This brick bungalow with its front center dormer is a common home design built throughout Utah during this time period. Orson Allen built this home and the adjacent 185 T Street. Sterling B. Talmage pur chased the property from Mr. From 1915 until 1918, he was a mining consultant for many Intermountain West refining and mining companies. He received a Master\'s degree from Lehi University and a PhD from Harvard University in the 1920s.'],
    ['173 T Street',1902,'Victorian Eclectic','','','Julius E. and Eleanora A. Anderson',95.535,14.601,'E',1.5,6,1,0,0,1,'This small Victorian home is most likely a pattern-book design. The front gable has fish-scale-patterned, wood-shingle siding. The front porch is supported by square, tapered wood columns. This home was built for Julius E. and Eleanora A. Anderson. Anderson was a salesman.'],
    ['76 U Street',1911,'Eclectic','W. J. Cannonville','George S. Smith','George\'s. Smith',101.34,6.351,'W',2,0,1,0,4,1,'This unique, two-story home has a gable roof and two-story porch supported by heavy square columns typical of the Craftsman style. Half of the first-floor porch has been enclosed. This home was designed by W. J. Cannonville and built by George\'s. Smith, a prominent builder at that time in Salt Lake City. He lived in the home briefly before selling it to Agatha P. Schettler, who held it as a rental property.'],
    ['30 U Street',1898,'American Four Square','','','David A. and Martha A. Coombs',101.34,2.671,'W',2,7,2,0,8,1,'This large home has a hip roof with a front center dormer window. The exterior walls are covered with beveled wood siding. The wide, one-story front porch that runs the length of the house has been restored to represent the original structure. The building incorporates an earlier frame home. David and Martha Coombs had a small frame structure built on this site in 1898 for a rental property.'],
    ['18 U Street',1908,'Craftsman Bungalow','Joseph Don Carlos Young and Don','','',101.34,1.899,'W',1,0,0,0,8,1,'Carlos Young original owner: William and Elizabeth Dern Cunningham This bungalow has unusual and elaborate decoration. The dormer opens up onto a second-floor balcony with scroll-sawn inserts reminiscent of designs by architects Louis Sullivan and George Elmslie. The front porch has paired tapered columns. This home was designed by Joseph Don Carlos Young and his son, Don Carlos Young. Joseph would later become the LDS Church\'s head architect.'],
    ['115 U Street',1904,'Victorian Eclectic','','Houston Real Estate Investment','',99.66,10.018,'E',1,0,1,0,0,1,'Company original owner: Charles J. Brown This one-story Victorian cottage has a front porch with Doric columns and a small gable over the entry. The cottage was built on speculation by the Houston Real Estate Investment Company. The home passed through several owners that did not live in the residence. Around 1909, William B. Fisher purchased the property and moved into the house. Fisher was the manager of the Utah Copper Company, which figured prominently in the development of the Bingham Copper Mine.'],
    ['98 U Street',1890,'Vernacular','','','James H. Taylor',101.34,7.464,'W',1.5,0,0,0,8,1,'This home is a vernacular structure with several later additions. The home incorporates a log structure built before 1890. The second-story dormers are a late 1970s addition. James H. T aylor, a motorman for one of the city\'s streetcar companies, is the first listed owner of the home. He sold the property in 1903 to William J. Heckman, who owned a small grocery store.'],
    ['87 U Street',1904,'Craftsman','Walter E. Ware and Alberto Treganza','','Charles T. and Nan Little',99.66,7.464,'E',2,0,2,0,0,1,'This two-story home exhibits elements of both the Craftsman and Prairie styles. The horizontal bands that separate the different exterior surfaces and the hip roof are typical of Prairie-style architecture. The heavy brackets that support the eaves belong more to the Craftsman tradition. Charles and Nan Little hired the prominent architectural firm of Ware and Treganza to design this home. Little was a realtor.'],
    ['136 U Street',1907,'Victorian Eclectic','','','John R. and Annie R. Sands',101.34,11.589,'W',2,0,1,0,0,1,'This two-story, late Victorian home has a restored porch supported by paired Doric columns. There is a two-story curved bay on the north side of the home. This home was built for John and Annie Sands. Sands was the owner of the Walker Hotel in downtown Salt Lake City. He later became involved in mining interests and was also the local representative of the P. F. Collier and Son Publishing Company.'],
    ['124 U Street',1909,'Craftsman Bungalow','David C. Dart','','Sarah H. Taylor',101.34,10.411,'W',1,6,2,0,8,1,'This one-story bungalow is covered in wood-shingle siding. It has a main hip roof and front center dormer window typical of the Bungalow style. The home was designed by notable Salt Lake City architect David C. Dart and is similar to 123 and 129 U Street. The front porch has an arching, wood-shingled cornice supported by paired square columns. This home was built for Sarah H. Taylor.'],
    ['116 U Street',1908,'Bungalow','','','Wesley E. King',101.34,9.68,'W',1,0,2,0,8,1,'This one-story bungalow has a main hip roof and front center dormer window typical of the style. The home is covered in wood-shingle siding. It may have been designed by notable architect David C. Dart as it is similar to other Dart-designed bungalows in the area, including 123, 124, and 129 U Street. This home was built for Wesley E. King. A prominent Salt Lake City lawyer and businessman, Mr.'],
    ['172 U Street',1904,'Victorian Eclectic','','Thomas J. Armstrong','Sarah E. Farrell',101.34,14.607,'W',1.5,4,1,0,0,1,'The gable on this Victorian home has wood-shingle siding and returns. The front porch has a bracketed cornice and a small gable over the entry. This home and 168 U Street were built by Thomas Armstrong. It was sold upon completion to James J. and Sarah E. Far rell. The Farrells deeded the property back to Mr.'],
    ['168 U Street',1904,'Victorian Eclectic','','Thomas J. Armstrong','Sarah E. Farrell',101.34,14.077,'W',1.5,4,1,0,0,1,'This one-and-one-half-story, brick Victorian home has partial cornice returns and a shin gled gable. This home and 172 U Street were built by Thomas Armstrong and sold upon completion to James J. and Sarah E. Farrell. Farrell owned his own plumbing company. The Farrell family remained in the home until 1928. From then until 1945 the house had several owners, one of whom was George P. Delury, an engineer for the Union Pacific Railroad and a local union leader.'],
    ['265-269 First Avenue',1928,'Spanish Colonial Revival','Slack Winburn','Sidney E. Mulcock','H. J. Stewart',24.94,4.965,'S',3,4,1,0,64,1,'This three-story apartment block was built in the Spanish Colonial Revival style, a style not common in Salt Lake City. The columned entries with their broken pediments are inspired by Spanish Baroque architecture. Builder Sidney E. Mulcock was chairman of Prudential Federal Savings and Loan, director of Granite Furniture Company, and director of the Foothills Development Company. A real estate pioneer in the Salt Lake Valley, he built this building at a time when the Avenues transition to multifamily residences was accelerating.'],
    ['218 First Avenue',1918,'Craftsman/Prairie','','McCormick Company','Stephen L. Richards',19.964,3.285,'N',1.5,0,2,0,0,1,'This unique home exhibits elements of Prairie-style design late in that architectural time period. The house has a low hip roof with projecting eaves, a band of windows on the first-floor bay, and a front porch with large corner piers. This home appears to be architecturally designed but no architect of record has been found. Stephen Richards, a member of the Quorum of the Twelve Apostles for the LDS Church, bought this house from the McCormick Company and lived here until 1925. Fred H. Worsley, who held high-level positions in Salt Lake City for several railroads, lived in the home from 1932 until 1956.'],
    ['136 First Avenue',1905,'American Four Square with Victorian','','','',11.649,3.285,'N',2,0,2,0,0,1,'Elements original owner: John A. Groesbeck This Victorian house with a distinct curved bay window on the front retains its original architectural character. John A. Groesbeck was an employee of the Studebaker Company in Salt Lake City for many years. He also held positions as secretary-treasurer of the Utah Fire Clay Company, Jordan Fur and Reclamation, and the Alta Club. From 1908 to 1912 he served as Salt Lake County treasurer. Groesbeck married Tessi Clawson, a granddaughter of Brigham Young.'],
    ['360 First Avenue',1897,'American Four Square','','','Edward H. Airis',31.795,3.285,'N',2,0,2,0,0,1,'Edward H. Airis, secretary of the Mercur Gold Mining and Mineral Company and president of Northern Light Mining and Mineral Company, took out a building permit for this house in 1897. Architecturally, this home reflects more of an early twentieth-century style. It may have been built later than the permit or altered early in its history. Airis sold the home in 1904 to William C. McDonald, head salesman for the J. G. McDonald Chocolate Company. The home passed through numerous owners until it was converted into apartments in 1944.'],
    ['320 First Avenue',1906,'Victorian Eclectic','','','E. Curtis Warren',28.28,3.285,'N',1,0,1,0,64,1,'This small Victorian cottage is most likely a pattern-book design and is a good example of early 1900s middle-class housing in the Avenues. Lydia D. Alder purchased this house from E. C. Warren soon after construction. Alder was active in the international women\'s movement. She was the first president of the National Women\'s Suffrage Association and spoke at the 1904 International Conference of Women. She was also a writer who spent time in the Holy Land writing a book on the region.'],
    ['315 First Avenue',1904,'American Four Square','','','John Clark',27.821,4.965,'S',2,0,2,0,0,1,'This Four Square has a distinct projecting bay window on the second story, quoined corners with capitals, and paired columns with ionic capitals. This home and the one next door at 317 First Avenue were built as investment properties by prominent Salt Lake City business and political leader John Clark. It is an example of the investment rental properties that became common in the Avenues during this time period. Clark was treasurer and assistant Manager of ZCMI, and went on to serve on the Salt Lake City Council from 1869 until 1888.'],
    ['422-424 First Avenue',1903,'Row House','Dallas and Hedges','','George F. Gibbs',36.923,3.285,'N',1,0,1,0,16,1,'This apartment block is similar to row houses found in other cities. This design is not typically found in Salt Lake City. Two-story bay windows project from the facade, with a one-story porch between them. Brick quoins emphasize the first-floor corners. George F. Gibbs, originally from South Wales, built this duplex row house.'],
    ['418-420 First Avenue',1906,'American Four Square','','','John C. Sharp',36.333,3.285,'N',2,0,2,0,24,1,'This two-story home with a low hip roof, projecting eaves, and a front center dormer window is a typical box design popular in the early twentieth century. The home is unique in that it was built as a duplex. It is representative of the advent of investment and rental property in the Avenues. John C. Sharp, a member of the High Council of the Ensign Ward, built this home solely as a rental unit. Subsequent owners have rarely lived on either side of the duplex. irst venue.'],
    ['379 First Avenue',1907,'Gothic Revival','','','United Danish Evangelical Lutheran Church',33.321,4.965,'S',1.5,4,6,3,128,1,'The narrow arched windows, corner bell tower, stained-glass windows, and vertical massing of this neighborhood church indicates a Gothic Revival style. In 1902 the United Danish Evangelical Lutheran Church in Denmark sent missionaries to Utah in order to convert Mormon Danes back to their original faith. The church was built in stages and not dedicated until 1911. The congregation was led by Danish Pastor Harold Jensen, who built the Victorian home at 61 E Street connected to the rear of the church.'],
    ['465-467 First Avenue',1901,'Victorian Eclectic','','','James P. Sharp',40.393,4.965,'S',1,0,1,0,0,1,'This home and the home to the rear are typical examples of the many small Victorian cottages built in the Avenues between 1890 and 1905. These cottages were most likely pattern-book designs. The front gable with patterned wood shingles and small attic window at 465 First Avenue is a common feature. The original front porch has been partially enclosed. James P. Sharp, a stockman, built the homes in 1901.'],
    ['427 First Avenue',1907,'Craftsman/Bungalow','','','Joseph H. Patrick',37.387,4.965,'S',1,0,0,0,72,1,'This is an excellent example of a one-andone-half-story Craftsman-style bungalow. The paired wooden columns, knee braces, large projecting dormer, and exposed rafters are typical of this style. Joseph H. Patrick, a teller for the McCormick Company, built this house in 1907, adding the garage in 1914. Patrick later became treasurer of the Decker-Patrick Company, a wholesale dry goods and clothing store. Patrick lived in the home until 1919.'],
    ['423 First Avenue',1904,'Victorian Eclectic/Bungalow','Walter E. Ware and Alberto O.','','',36.857,4.965,'S',1.5,0,0,0,0,1,'Treganza builder: Allen and Rocnisek original owner: Arthur Lynn This is a one-and-one-half-story home designed by prominent Salt Lake City architects Alberto Treganza and Walter E. Ware. Originally built as a Victorian cottage, a 1920s remodel added a Craftsman-influenced, low-gabled, full-width porch. Arthur Lynn, the original owner, was president of the Sierra Nevada Mill Company. The company was one of the pioneer lumber companies in Salt Lake City and was established in 1871. In 1912, the home was sold to Hermann Harms, the state chemist and proprietor of the Brigham Street Phar macy.'],
    ['535 First Avenue',1903,'Victorian Eclectic','','','Wilson I. Snyder',46.155,4.965,'S',2.5,0,1,4,0,1,'This well-preserved, two-and-one-half-story Victorian home shows the transition between Victorian flamboyance and the restraint of Colonial Revival architecture. The octagonal hip-roofed tower is a holdover from Queen Anne style. The entrance porch has a pedimented gable and square, fluted columns. William I. Snyder purchased the property in 1901 and two years later replaced the existing 1860 home. Snyder was a well-known Salt Lake City and Park City attorney who served as president of the Utah Bar Association in 1908.'],
    ['531 First Avenue',1900,'American Four Square','','','David Miner',45.5,4.965,'S',2,0,2,0,0,1,'This is a well-preserved example of an American Four Square type home in the Avenues. The second story is decorated with bands of rough-faced brick. The front entry has a Federal-style carved oval fan panel which may not be original to the home. The front porch, which had been removed for many years, was restored in the late 1990s. Salt Lake City physician David Miner had this home built in 1900.'],
    ['503 First Avenue',1903,'Originally a Victorian Four Square','','','Obed A. Palmer',43.536,4.965,'S',2,0,2,0,64,1,'The present appearance of this apartment block dates to its extensive 1940s renovation. Originally this building was a Victorian mansion. A third story and a large east-side addition have completely altered the origi nal features of the building. The apartments serve as an example of the accelerating transition from single-resident housing to multifamily housing in the Avenues after World War II. A store existed on this lot until 1903 when Obed A. Palmer replaced it with the residence. He sold the home to prominent Salt Lake City businessman James A. Hogle, a fellow mining engineer and broker, in 1913.'],
    ['615 First Avenue',1889,'Italianate','','','John J. Duke',52.571,4.965,'S',2,0,2,0,0,1,'This two-story home is an excellent example of Italianate-style architecture. It has low hip roofs that most likely once had a balustraded widow\'s walk. Above the windows are corbelled brick arches with drip-molding decoration. The one-story front porch is not original and is missing architectural details. The house was built in 1889 for John J. Duke, who ran a millinery goods business and later became a policeman.'],
    ['603-607 First Avenue',1937,'Art Moderne','','','Charles E. Wymer',51.851,4.965,'S',1.5,8,5,1,64,1,'The small Wymer apartment building is one of Salt Lake City\'s best examples of Art Moderne architecture. This streamlined modern design was popular in parts of the United States from the mid-1920s until World War II. Art Moderne was not a common style in Salt Lake City. Rounded stairwell towers with glass-block windows project from the front of the building. The moldings above the doors sweep around the building accentuating the streamlined design. The apartment building retains its industrial, sash-metal horizontal windows.'],
    ['587 First Avenue',1909,'American Four Square','','','William H. Nutting',50.345,4.965,'S',2,0,2,0,0,1,'William H. Nutting built this Four Square type home around 1909. It is a large and well-preserved example of this popular type of home. Nutting was a mining entrepreneur and secretary-treasurer of the Green River Development Company. Around 1919 Mr. Nutting sold the home to the Lucy D. Parkinson family.'],
    ['751 First Avenue',1897,'American Four Square','','','Hubbard W. Reed',64.095,4.965,'S',2,0,2,0,64,1,'This Four Square home is a pattern-book design popular in the late nineteenth and early twentieth centuries. Note the quoin-like pan els of corbelled brick decorating the edges of the front windows and the corners of the house that give the house architectural character. The home was built by real estate speculator Hubbard W. Reed around 1897. Reed also built the homes at 757, 763, and 769 First Avenue. In 1920, the home was sold to Lehi E. Cluff, a Salt Lake City attorney who served several years as assistant state attorney general.'],
    ['723 First Avenue',1882,'Greek Revival','','','Angus L. Davis',61.607,4.965,'S',1,0,1,0,0,1,'This Greek Revival cottage is historically significant for two reasons. The home stands as one of the oldest remaining structures in this part of the Avenues, and the home\'s second resident was the owner of a landmark Salt Lake City restaurant. The front porch of this residence has been partially enclosed and wire porch posts have replaced the original posts. Teamster Angus L. Davis was the original owner and builder of the cottage. After Angus died, his son Art took ownership of the house.'],
    ['688 First Avenue',1901,'Victorian Eclectic','','','Daniel Eyer',58.661,3.285,'N',1.5,0,1,0,0,1,'This brick home is typical of late-Victorian design. The gables have strong window cornices with classical-type returns. The east front gable has a brick, arched attic window, while the west front gable has wood-shingle siding. The home was built by mining professional Daniel Eyer. In 1906, Eyer\'s son sold the home to John J. McClellan, an internationally known musician and organist.'],
    ['810 First Avenue',1905,'Victorian Eclectic','','','Peter N. Rourke',68.613,3.285,'N',1.5,0,1,0,0,1,'This small Victorian home was built as a speculation property by Peter N. Rourke. Its design was most likely taken from a pattern book. The front of the home is covered by a wide front porch with Doric columns. The two large front windows have leadedglass transoms and oval leaded-glass windowpanes. In 1905 Claud W. Mills sold this property to speculator Peter N. Rourke.'],
    ['801-805 First Avenue',1880,'Vernacular and Commercial','','','Richard Tilt',68.155,4.965,'S',1,0,5,0,32,1,'This one-story cottage with an attached two-story commercial wing is one of the few stone homes built in the Avenues. There is no confirmation on the original construction date of the home. Richard Tilt was listed as a resident at this property beginning in 1869. However, the vernacular style of the cottage was popular in the Avenues in the 1880s. The commercial wing was added in the 1890s.'],
    ['760 First Avenue',1890,'Victorian Cottage','','','Danish Lutheran Church',64.488,3.285,'N',1,4,1,0,0,1,'This small cottage documents the presence of organized non-Mormon religious groups in the Avenues. It was originally built as a chapel and parsonage for a small Danish Lutheran congregation, with F. W. Blohm listed as the first pastor. Apparently by 1895 the congregation had disbanded. A new Danish Evangelical Lutheran mission would establish a church and parsonage at 387 First Avenue in 1902. The building has been much altered.'],
    ['860 First Avenue',1895,'Tudor Revival','','','Samual E. Woodmansee',73.065,3.285,'N',2,0,6,0,2,1,'This two-story home was built from a pattern-book Victorian design in 1895. In the 1920s it was remodeled into an English Tudor style home. European styles of architecture gained popularity after World War I, and this home is a rare example of a complete remodel for the early twentieth century. The home passed through five owners during its first fifteen years. It was continually maintained as a rental property by those early owners.'],
    ['823 First Avenue',1888,'Victorian Eclectic','','','Hyrum Covey',69.857,4.965,'S',1,0,1,0,0,1,'This one-story Victorian home has a front porch with brick columns added between 1910 and 1920. The home was built by Hyrum Covey, a teamster who had previously lived at 829 First Avenue (now demolished). The home passed through several owners before being purchased by Royal Daynes in 1910. His father was a musician and watchmaker who brought musical instruments to Salt Lake City by ox cart and established the first music and jewelry store in Utah. Royal Daynes was a trained ophthalmologist and practiced in the city until 1908 when he joined his father\'s business.'],
    ['815 First Avenue',1891,'Victorian Eclectic','','Betts and Horton','John Connelly',69.268,4.965,'S',2.5,0,4,0,92,1,'This large Victorian building is an example of early multifamily housing in the Avenues. Built originally as a two-and-one-half-story duplex, it now contains multiple units. On the top story are mansard dormers with wrought-iron cresting flanking a central hipped dormer. The two-story front porch is an addition to the original building. The style indicates that it was most likely added in the early twentieth century.'],
    ['877 First Avenue',1901,'Victorian Eclectic','','Anderson Realty Company','Emerson F. Root',73.982,4.965,'S',1.5,0,1,0,0,1,'This home is among a number of similar residences developed by the Anderson Realty Company in this area of the Avenues. The pedimented front gable features wood-shingled siding. Under the gable is a two-story brick bay window. The center window on the second story of the large bay has corbelled decoration of rough-hewn bricks. Emerson F. Root was the first resident owner in 1902.'],
    ['868 First Avenue',1895,'Victorian Eclectic','','E. G. Woodmansee','James M. Easton',73.595,3.285,'N',1.5,0,1,0,0,1,'This Victorian home is a pattern-book design built in 1895. The front bay is decorated by extending the bricks beyond the corners of the walls to emphasize the edges. James M. Easton purchased the residence from the builder in 1895. He is listed as a manufacturer\'s agent and lived in the home until 1899. Milton E. Lipman became the second resident owner.'],
    ['861 First Avenue',1903,'American Four Square','','John Dorius Jr.','John Dorius Jr.',73.131,4.965,'S',2,0,2,0,0,1,'This two-story home is a fine example of American Four Square type, popular in home building across America in the first two decades of the twentieth century. The oval window on the second-floor faade reflects the late-Victorian period of architecture. John Dorius Jr. built this home in 1903 as an investment. The property was sold to Henry Arthur Schweikart, a sales manager for the Salt Lake Hardware Company, in 1905 for $6,500. Dorius built a number of homes on the east end of First Avenue, including those at 853, 857, and 867 First Avenue. ir venue 223 irst venue.'],
    ['914 First Avenue',1896,'Victorian Eclectic','','Woodmansee Brothers','Daniel H. Bero',77.256,3.285,'N',2,1,1,0,0,1,'This two-story Victorian house exhibits ornate woodwork in the front gable. The yellow brick walls have window arches and quoin-like corner decoration of dark brown brick. The wood-paneled front door\'s design matches that in the gable. The house was built in 1896 for Daniel H. Bero, a Salt Lake City architect. He had the house built as an investment property by the Woodmansee Brothers, whose firm built several homes in the area.'],
    ['903 First Avenue',1893,'Victorian Eclectic','','','Madison B. Whitney',76.405,4.965,'S',1.5,5,2,0,0,1,'This Victorian home has a truncated hip roof and some unique carved sandstone work. Metal awnings once covered the windows on the west side and front porch but have since been removed. The home\'s original porch inside the south and west arches has been enclosed. The home was built in 1893 for Madison B. Whitney, secretary-treasurer of the Utah Implement Company and founder of both the Mount Nebo Irrigation Project and the Utah Lake, Land, Water, and Power Company. In 1912 he sold the house to Dr.'],
    ['881 First Avenue',1902,'Victorian Eclectic','','Anderson Realty Company','Lawrence F. Harr',74.512,4.965,'S',1.5,0,1,0,0,1,'This home is among a number of similar residences developed by the Anderson Realty Company in this part of the Avenues. This Victorian\'s decorative facade includes corbelling and partially dentiled brickwork between the first and second stories. Former army officer Lawrence F. Harr was the first resident owner of this property. He became a well-known cigar dealer. In the early 1920s, he sold the home to Alexander G. Rizos, a Greek immigrant who came to Salt Lake City in 1910 to establish a drugstore serving Utah\'s Greek community.'],
    ['928 First Avenue',1922,'Bungalow','','Joseph A. Adamson','Sidney E. Mulcock',78.435,3.285,'N',1,0,0,0,0,1,'This small brick bungalow is typical of many small homes built in Salt Lake City around 1920. The home was built by real estate speculator Sidney E. Mulcock in 1922. Mulcock also built 932 First Avenue, 938 First Avenue, and 23 P Street. All four homes are very similar in design. Carroll C. Hummell, a clerk with the Oregon Short Line Railroad, was the first resident owner. irst venue.'],
    ['925 First Avenue',1910,'American Four Square','David C. Dart','McCormick and Gray','Milton E. Lipman',78.107,4.965,'S',2,0,2,0,3,1,'This large home is a good example of the popular American Four Square type. It exhibits Craftsman and Tudor architectural features, including half-timbering on the second story. The foundation and chimney are made of cobblestones. The home\'s architect, David C. Dart, designed many homes in the Avenues in the late nineteenth and early twentieth centu ries. This residence was built for Milton E. Lipman.'],
    ['915 First Avenue',1895,'Victorian Eclectic','','Andrew Boyle','Madison B. Whitney',77.19,4.965,'S',2,0,1,0,4,1,'This two-story house exhibits many of the typical Victorian elements found throughout the Avenues. The home also has a two-story porch. The upper level was once enclosed and most likely used as a summer sleeping porch. This residence and 919 First Avenue were constructed in 1895 by Andrew Boyle. Madison B. Whitney purchased the home soon after construction.'],
    ['957 First Avenue',1891,'Shingle','','','V. M. C. Silva',81.125,4.965,'S',2,6,1,0,0,1,'This two-story Shingle-style home is most likely a pattern-book design. The front gable has an oval window and wavy-patterned shingles that continue down to shade the second-floor window. Under the bell-cast hipped-roof porch is a large window with a semicircular transom. The rebuilt front porch is missing its original detailing. The home was built in 1891 for V. M. C. Silva, an agent for the Red Line Transit Company.'],
    ['953 First Avenue',1890,'Victorian Eclectic','','','Cyrus L. Hawley',80.595,4.965,'S',2,0,1,1,0,1,'This two-story home retains much of its Vic torian detailing. Upper walls are covered in patterned wood-shingle siding and are flared out over the brick first floor. The restored front porch has Victorian millwork and turned columns. The original finials can still be found on the home\'s gables and corner turret. This home was built for Cyrus L. Hawley, chief teller at the Utah National Bank.'],
    ['931 First Avenue',1890,'Victorian Eclectic','','','Ferdinand Beyle',79.155,4.965,'S',2,4,1,0,0,1,'This two-story Victorian home is covered in stucco on the first level and shingles on the upper exterior walls. This home has unusual details and massing. It is unknown if this is by design or from alterations during the home\'s history. The home was built in 1890 for Ferdinand Beyle, a partner in the F. Beyle and Company real estate firm. Later Mr.'],
    ['974 First Avenue',1898,'Victorian Eclectic','','Anderson Realty Company','George H. Reynolds',82.238,3.285,'N',1,0,1,0,0,1,'This Victorian cottage is one of four consecutive homes on First Avenue built by John G. Anderson in 1898, all of which were most likely pattern-book designs. The corner window near the porch was added in the 1930s. John Anderson built this home as well as 976, 978, and the demolished 980 First Avenue. The first resident owner of this property was George H. Reynolds, president of the Reynolds-Harwood Mining Company. In 1905 the home was purchased by James H. Knowles, an engineer for the Union Pacific Railroad.'],
    ['970 First Avenue',1900,'Victorian Eclectic','','','James E. Talmage',81.708,3.285,'N',2,0,1,0,0,1,'This two-story Victorian home has wood-shingled siding on the front gables. The corners of the bay windows are emphasized with rough-faced brick. The front porch\'s original columns were replaced by iron posts most likely in the 1960s. This residence was built for James E. Talmage, an internationally known scientist, prominent Utah educator, and leading member of the LDS Church. Talmage was president of the Latter-day Saints College in Salt Lake City and president of the University of Utah from 1894 until 1897.'],
    ['961 First Avenue',1900,'Victorian Eclectic','','Anderson Realty Company','Anna H. Calder',81.655,4.965,'S',2,0,1,0,0,1,'This home is a well-preserved, two-story Victorian cottage of pattern-book design. The home retains its original detailing includ ing the large first-floor window with transom and broad front porch. John G. Anderson built this home in 1897 as an investment and quickly sold the property to Anna H. Calder. Anderson built many houses in this portion of the Avenues.'],
    ['1007 First Avenue',1893,'Shingle','Ware and Cornell','F. E. McGurrin','Newell Beeman',85.048,4.965,'S',1.5,4,1,0,0,1,'This large residence is a good and rare example of Shingle style in the Avenues. The home was built as part of Frank McGurrin and Elmer Darling\'s Darlington Place development for Newell Beeman, who owned the Salt Lake Photo Supply Company. Railroad executive Hoyt Sherman purchased the residence in 1902. He served on the Utah Commission, which was established by the federal government to suppress the practice of polygamy. In 1916, the home was sold to Claud W. Freed, known as the father of golf in Utah and a founding member of the Salt Lake Country Club.'],
    ['1002 First Avenue',1920,'Prairie Bungalow','','','John H. Johnson',84.786,3.395,'N',1,0,2,0,0,1,'This is a one-story, hip-roofed, Prairie-style bungalow, the most common type of middleclass housing built in Utah between 1910 and 1920. The two concrete belt courses below and above the window line accentuate the horizontal elements of the home\'s architecture. The attached garage is very rare for a home of this age. The unusual second story above the garage may not be original to the home. This home was built in 1920 by John H. Johnson as an investment and held as a rental property for many decades.'],
    ['975 First Avenue',1899,'Victorian Eclectic','','','Lucius Hayes Curtis',82.494,4.965,'S',2,6,1,0,2,1,'This two-story home retains many Victorian architectural details. The front gable has curved fascia with a sunburst carving, a round attic vent, and half-timber detail ing. The upper walls are covered with patterned wood-shingle siding that flares out at the bottom. This residence was built in 1899 for Lucius Hayes Curtis. Curtis worked in the mining industry until his death in 1920.'],
    ['1024 First Avenue',1892,'Victorian Eclectic','','Elmer E. Darling','Joseph P. Bache',86.429,3.285,'N',1.5,0,1,0,0,1,'This Victorian home was part of the Darlington Place development. The home\'s detail ing was once covered in asbestos shingles from the 1950s. The columns on the second-story porch are an example of what once was found on the first story of the porch. Joseph P. Bache, the Utah territorial librarian and Supreme Court clerk, owned this home until 1894 when it was sold to Russel L. Tracy, founder of the Tracy Loan and Trust Company. Portions of his banking enterprises would survive into the 1980s.'],
    ['1022 First Avenue',1905,'American Four Square','T. J. Stringer','Oscar Engdahl/Salt Lake Security and','',85.899,3.285,'N',2,4,2,0,0,1,'Trust Company original owner: James J. Burke This Four Square type home has a full-face front porch with a railing on top. The stone porch columns are unique but have unfortunately been painted. The Salt Lake Security and Trust Company built this home on speculation in 1905. James J. Burke became the first resident owner. Burke was a successful industrial engineer and contractor during the first three decades of the twentieth century in Salt Lake City.'],
    ['1015 First Avenue',1893,'Victorian Eclectic','','','John T. Donnellan',85.578,4.965,'S',1,0,1,1,0,1,'This well-preserved Victorian home has a unique one-story turret-roofed front porch with wooden balustrades and Doric columns. The home was built in 1893 for John T. Donnellan, a partner in the insurance and loan company, Conway and Donnellan. In 1898, the home was purchased by Henry P. Henderson. Henderson came to Utah in 1866 when he was appointed chief justice of the Supreme Court for the Utah Territory. After his term, he remained in Salt Lake City and practiced law.'],
    ['1055 First Avenue',1890,'Queen Anne','','Elmer E. Darling','Elmer E. Darling',88.911,4.965,'S',2,0,1,2,0,1,'This two-story Queen Anne style home is distinguished by its tall, thin tower with a bell-cast pyramidal roof. A broad first-floor porch wraps around the front of the home. A 1908 addition extended the length of the building on its west side. Much of the home\'s ornate detailing is covered by asbes tos siding, most likely added in the 1950s. This residence was one of the first homes built in Frank E. McGurrin and Elmer Darling\'s Darlington Place development.'],
    ['1037 First Avenue',1896,'Queen Anne','','','Edwin C. Coffin',87.411,4.965,'S',1.5,0,1,2,0,1,'This residence is one of the most elaborate Queen Anne designs in the Avenues. Three projecting bays on the house are articulated and roofed differently. A sweeping curved porch with paired Doric columns covers the southeast corner of the home. Another prominent feature is the onion-domed turret with its pressed metal roof and iron finial in tact. The original iron fencing surrounds the property as well.'],
    ['1031 First Avenue',1892,'Shingle','','Elmer E. Darling','Elmer E. Darling',86.881,4.965,'S',1.5,6,1,0,0,1,'This architecturally unique home was built as part of the Darlington Place development by Elmer E. Darling, who chose to retain the home for himself. Underneath the asbestos siding are the original wood shingles, which flare out over the stone foundation. In addition to home building, Elmer E. Darling held interest in over twenty companies in Utah. During his later years, he devoted most of his attention to his Motor Mercantile Automobile Company. In 1925, Mr.'],
    ['1087 First Avenue',1903,'Queen Anne','','','Marvin W. Newcomb',91.675,4.965,'S',2,0,1,3,0,1,'This two-story Queen Anne home is dominated by the square tower on the southeast corner. The home retains its architectural details. Marvin W. Newcomb, a commercial photographer, had this home built in 1903. Two years later he sold the residence to James Christiansen, who was the Utah state treasurer at the time. In 1914, Glenn Miller became the owner.'],
    ['1083 First Avenue',1914,'Prairie','','Charles A. Newton','Herbert P. Megeath',91.145,4.965,'S',1,0,2,0,0,1,'This hipped-roof Prairie-style bungalow is an example of the most common type of middle-class home built in Utah between 1915 and 1925. The brick exterior has been painted, and the front door is a recent replacement. 1077 First Avenue was built by the same builder at the same time. The home was built for Joseph P. Megeath who sold the home to Herbert M. Chamberlain the same year. Chamberlain was an employee of the Walker Bank Company for fifty years. He started as a messenger boy at the age of fifteen and retired as executive vice president.'],
    ['1063 First Avenue',1891,'Victorian Eclectic','','Elmer E. Darling and Frank McGurrin','John H. Hughes',89.696,4.965,'S',2,0,1,4,0,1,'This two-story home was part of the Darlington Place development. The front segmental bay window is capped by an octagonal tent roof with overhanging eaves and brackets creating the appearance of a large turret. The home was covered in asbestos shingles in the 1950s, which have since been removed. The porch posts and decorative trim have been replaced by iron posts. John H. Hughes purchased the home and rented out the house, an early example of absentee ownership in the Avenues.'],
    ['1128 First Avenue',1908,'American Four Square','','John Dorius','Albert E. Kimball',94.935,3.285,'N',2,0,2,0,0,1,'This two-story home has a low hip roof and the typical lines of a Four Square type home. The building is missing its original front porch. John Dorius built numerous homes in the Avenues, and this home is identical to the adjacent 1122 First Avenue. Albert E. Kimball was the first resident owner. President of the Utah Fire Clay Company, Mr.'],
    ['1119 First Avenue',1913,'Eclectic','','','Albert H. Walsh',94.018,4.965,'S',3,0,1,0,68,1,'This three-story apartment block exhibits mixed architectural elements. The two-story front porch has four large Doric columns that support a decorated entablature. Unique lattice-work columns support the entablature\'s roof. Built in 1913, the Emma apartment building is an example of the growing number of multifamily residences built in the Avenues in the early twentieth century. The original owner, Albert H. Walsh, was founder of the A. H. Walsh Plumbing Company.'],
    ['1105 First Avenue',1903,'Victorian Eclectic','','','Orson Howard',92.839,4.965,'S',1.5,0,1,0,8,1,'This Victorian home has a gable roof with a front dormer window and a projecting segmental front bay with gable roof. The original porch was removed, most likely during the 1960s, and parts of the exterior decorated with Colonial-style trim. In 2000, a historically compatible front porch and front door were restored to the home. A small addition was added to the building\'s rear. Orson Howard had this home built in 1903.'],
    ['1180 First Avenue',1908,'Craftsman Bungalow','David C. Dart','','Oran W. Ott',99.125,3.285,'N',1,0,0,0,0,1,'This is a small, hip-roofed, one-story bungalow. It may originally have had a side porch on the east side. This small home was designed by noted Salt Lake City architect David C. Dart for Oran W. Ott in 1908. Ott was a draftsman for the U.S. Smelting, Refining, and Mining Company. In 1920, the home was sold to Francis B. Critchlow, a Salt Lake City attorney.'],
    ['1171 First Avenue',1893,'Victorian Eclectic','','O. C. Brown','Morris L. Ritchie',98.601,4.965,'S',2,0,1,0,0,1,'This Victorian home is nearly identical to the adjacent 1177 First Avenue. They were built the same year by the same developer, O. C. Brown. The home has a two-story segmental bay window with decorative brickwork. The current porch is not original to the home. This residence was built for Morris L. Ritchie, an attorney who served from 1896 until 1915 as Salt Lake City\'s Third Judicial District judge.'],
    ['1136 First Avenue',1907,'American Four Square','','John Dorius','John Dorius',95.524,3.285,'N',2,0,2,0,0,1,'This two-story home has a low hip roof and the typical lines of a Four Square type home. A massive front porch dominates the building. Avenues builder and developer John Dorius built this home for himself in 1907. He only lived in the home for two years prior to renting it. In the early 1920s, the home was sold to Edgar L. Newhouse, the manager of the American Smelting and Refining Company in Murray, which operated the state\'s largest smelter.'],
    ['1216 First Avenue',1866,'Vernacular','','','John H. Picknell',102.202,3.285,'N',1.5,0,0,0,0,1,'This vernacular structure is one of the oldest homes remaining in the Avenues. This section of the neighborhood was once known as Butcherville as the city\'s slaughter yards were in this area. John H. Picknell was a butcher and set tled in this area to be near the new slaughter yards. Picknell was also an active member of the Church of Jesus Christ of Latterday Saints and a member of the Quorum of the Seventies. He originally arrived in Utah in 1862 as a member of the Homer Duncan handcart company.'],
    ['1204 First Avenue',1901,'Victorian Eclectic','J. A. Headlund','','Charles M. Bell',101.22,3.285,'N',2,0,1,0,0,1,'This two-story Victorian house has a projecting front bay with pilasters at the corners and a curved front of rough-faced brick. The home\'s original front porch is missing. The home, designed by Salt Lake architect J. A. Headlund, was built for Charles M. Bell, a traveling salesman. In 1938, he sold the home to Sherman B. Neff, who was the chairman of the English Department at the University of Utah from 1926 until 1952. irst venue.'],
    ['1184 First Avenue',1906,'Dutch Colonial Revival','Walter E. Ware','','Walter E. Ware',99.655,3.285,'N',1.5,4,3,0,0,1,'This well-preserved home stands as one of the best examples of Dutch Colonial architecture in the Avenues. The house has a gambrel roof and large front porch with paired square columns. Prominent Salt Lake City architect Walter E. Ware designed this home for himself. Ware came to Salt Lake City in 1891 after practicing architecture for the Union Pacific Railroad. In 1901, he began a successful partnership with Alberto Treganza.'],
    ['215-217 Second Avenue',1901,'Victorian Eclectic','David C. Dart','','Lutie T. Lynch',19.768,9.09,'S',2,0,1,0,16,1,'This two-story Victorian home was an early design by prolific Avenues architect David C. Dart. While the home retains elements of its original Victorian design, some of the late 1930s additions such as the second-story bay window can be clearly identified. This home\'s original owner was Lutie . Lynch. She financed a number of properties in the Avenues and was one of several women who speculated in Avenues real estate early in the twentieth century. In 1907 the home was purchased by James Rogers, president of the Utah State Association of Fire Insurance Agents and manager of the Garrick Theatre.'],
    ['205 Second Avenue',1930,'Gothic and Jacobethan Revival','','Larson Building Company','Paul E. Keyser',18.786,9.09,'S',3,0,6,0,66,1,'This three-story apartment block shows the influence of both the Gothic and Jacobethan Revival styles popular during this period. The truncated hip roof has a steep center gable with half-timber decoration. The entrance is framed in carved stone with a flamboyant Gothic arch. This apartment building was built during the period of accelerating shift from single-to multifamily dwellings in the Avenues. Paul E. Keyser, a prominent Salt Lake City business and civic leader, developed the property replacing a pre-1900s two-story building.'],
    ['169 Second Avenue',1890,'Victorian Eclectic','','','Henry P. Richards',15.839,9.09,'S',2,4,1,0,0,1,'This two-story home is one of the older large Victorian homes in the Avenues. Its front gable has decorative wood trim and a triple attic window. A large, two-story wing has been added at the southeast corner of the house. The addition can be identified by the change in brick texture. Henry P. Richards had this residence built around 1890.'],
    ['261 Second Avenue',1889,'Italianate','','','George Curley',23.369,9.09,'S',2,0,2,0,0,1,'This two-story home reflects Italianate styling, which is rare in the Avenues. The eaves of the hip roof have been left open to expose decorated rafter tails. Windows are topped with brick arches and the double front doors have arched transoms. George Curley, a brick and stone contractor, built this home for himself in 1889 and the Curley family lived here briefly. In 1901 Emily Grant, wife of Avenues real estate developer and LDS church leader Heber J. Grant, purchased this home.'],
    ['257 Second Avenue',1907,'American Four Square','','Heber J. Grant','Joseph\'s. Wells',22.78,9.09,'S',2,0,2,0,8,1,'This two-story home has a hip roof with a center dormer window. The first-floor front has a curved brick bay window. The original large front porch remains intact. Heber J. Grant, who would later become president of the LDS Church, built this home. He was president of Heber J. Grant and Company, which built several homes in the Avenues.'],
    ['221 Second Avenue',1906,'Dutch Colonial Revival','','','Elbridge L. Thomas',20.298,9.09,'S',1.5,6,3,0,0,1,'This home is a fine example of the Dutch Colonial Revival style in the Avenues. The large gambrel roof has a wood-shingled facade. A broad porch with square columns covers the front of the home. Adjacent to the sidewalk is the original Crager Iron Works fence. The house is similar to others designed by prominent Salt Lake City architect Walter Ware.'],
    ['272 Second Avenue',1907,'Victorian Eclectic','','','Harriet Price',24.417,7.41,'N',2,0,2,0,8,1,'This Victorian home has a two-story front bay with a hip roof. There is a small second-story bay window below the off-center dormer window. The front porch has a cornice with dentil molding and is supported by paired Doric columns. Harriet Price bought the home in 1907 for three thousand dollars. Price was the wife of Well L. Price, a grocer and store clerk.'],
    ['271 Second Avenue',1911,'American Four Square','Walter E. Ware and Alberto O.','','',24.554,9.09,'S',2,0,2,0,0,1,'Treganza builder: Schuyler Building original owner: Henry Wallace This well-preserved, two-story brick Four Square type home has a broad front porch with brick arched openings. The hip roof has exposed rafter tails consistent with Craftsman architecture. This home replaced an older frame structure in 1911. Salt Lake City architects Alberto O. Treganza and Walter E. Ware designed this residence for Henry Wallace, founder of the Utah Cracker Company. He eventually sold the company to the American Biscuit Manufacturing Company and served as manager of American Biscuit and the National Biscuit Company until 1915.'],
    ['267 Second Avenue',1886,'Victorian Eclectic','','','Robert Patrick Jr.',24.024,9.09,'S',2,0,1,0,0,1,'This Victorian home has unusual massing. A single-story hipped-roof section is joined to a dominating two-story east bay. The building exhibits classic Victorian detailing. The east bay has decorative brick work including a corbelled belt course and a large, round, arched first-floor front window. Robert Patrick Jr., manager of the ZCMI department store, built this home in 1886.'],
    ['307-309 Second Avenue',1886,'Victorian Eclectic','','Edward and Charles J. Brain','Charles J. Brain',27.429,9.09,'S',1.5,4,1,0,2,1,'This home has a stucco-covered front gable with half-timbering. A small, enclosed en trance, also with half-timbering, projects from the front of the structure. The residence was remodeled with additions in 1910 and again in the 1930s. Charles J. Brain and his father, Edward, built this home in 1886, and Charles was its first resident. He was the builder of the nowdemolished Eighteenth Ward amusement hall and the Lafayette School.'],
    ['301 Second Avenue',1902,'American Four Square','','','Union Worthington',26.88,9.09,'S',2,0,2,0,10,1,'This tall, Four Square type home features a hip roof with dormer windows and a wood-framed and half-timbered bay window on the first floor. The side porch has been enclosed, and the east third-floor dormer is not original to the home. This home was built by one of Utah\'s early prominent physicians. Union Worth ington was a member of the staff of Saint Mark\'s Hospital. He formed a medical partnership with Albert L. Castleman in 1907 and together they worked to modernize medical practices in Utah.'],
    ['299 Second Avenue',1907,'American Four Square/Colonial Revival','','','Willard Young',25.595,9.09,'S',2,0,2,0,0,1,'This home shows some Colonial Revival influence in the paired modillion brackets un der the broad eaves, the oval front window, and the curved, first-floor bay windows. The front porch has been enclosed. Willard Young, a son of Brigham Young, built this home, which may have been designed by the architectural firm Cannon and Fetzer. Willard Young was a prominent LDS Church educator and served as superintendent of LDS Church building activities. Anthony W. Ivins purchased the home in 1913.'],
    ['323 Second Avenue',1891,'Victorian Eclectic/Italianate','','','Lydia and Susan Alley Wells',28.673,9.09,'S',1,0,2,0,0,1,'This Victorian cottage has a projecting front gabled bay. The cornice on this bay has returns and paired brackets typical of the Ital ianate style. A wooden bay window projects out from the main bay with brackets, thin pi lasters, and arched windows. The attached garage is a late-twentieth-century addition. This home was built for the plural wives of prominent civic and ecclesiastical leader Daniel H. Wells.'],
    ['318 Second Avenue',1890,'Victorian Eclectic/Italianate','','C. N. Christiansen and Charles Worthin','Charles F. Sansom',28.083,7.41,'N',1.5,0,2,0,16,1,'This Victorian home has tall, narrow windows with brick arched openings and carved wooden frames. A prominent feature is the flat-roofed, segmental front bay. The small porch has Doric columns. Charles F. Sansom owned homes at 86 Street and 316 Second Avenue. He sold both properties to build this residence.'],
    ['315 Second Avenue',1877,'Victorian Eclectic','','Edward Brain','William F. Nelson',27.959,9.09,'S',1,3,1,0,0,1,'This one-story Victorian cottage has an oval window on the front gable and dentiled, raking cornices. There is a segmental front bay window. This home faced demolition in 1993 due to structural failure. As one of the oldest standing structures in the Avenues, the adobe walls had seriously deteriorated. The home was structurally rebuilt and retains its historic character.'],
    ['405 Second Avenue',1893,'Queen Anne','','','Emanuel A. Hartenstein',35.286,9.09,'S',2.5,0,1,1,0,1,'This two-and-one-half-story home has a conical tower on the southwest corner with its original metal finial. The upper gable and the tower share a bracketed cornice. The second story of the home has patterned wood shingles that flare out over the brick first story. Emanuel A. Hartenstein built this Queen Anne style home in 1893. Hartenstein was an active member of the early Jewish community in Salt Lake City.'],
    ['376 Second Avenue',1920,'English Cottage','Lewis Telle Cannon','','Martha H. Cannon',32.667,7.41,'N',1,0,6,1,4,1,'This bungalow, inspired by the English cottage, has a long, sloping roof with a notch cut out on the northeast corner for the entry. There is a small, semicircular porch roof. Some of the home\'s original front casement windows have been covered by siding. The garage and sleeping porch are original to the home. The home was built for Martha H. Cannon, wife of Lewis Telle Cannon, senior partner of the prominent Salt Lake City architecture firm Cannon and Fetzer.'],
    ['337 Second Avenue',1899,'Victorian Eclectic','','','William Lloyd',29.72,9.09,'S',1,6,2,0,0,1,'This one-story Victorian home of patternbook design is typical of many workingclass homes in the Avenues. The home has a main hip roof with south and east gabled bays. The gables are shingled, and the east gable has a Palladian-style window. The small front porch has turned columns. William Lloyd, a retired local and pro fessional baseball player, built this modest home in 1899 for $1,050.'],
    ['424 Second Avenue',1891,'Queen Anne','','','William Bateman',36.929,7.41,'N',3,7,1,2,64,1,'This residence is a good example of Queen Anne architecture in the Avenues. At the northeast corner is a three-story octagonal tower with a high, domed roof topped with a small finial. The upper part of the building is covered in patterned shingles that flare out over the shiplap siding of the first floor. William Bateman had this home built at a cost of five thousand dollars. Bateman was an officer in several local companies, including the Spencer-Bateman Company, Sears Glass and Paint, the Saltair Railway Company, and Western Hardware.'],
    ['420 Second Avenue',1900,'Victorian Eclectic','','','Charles H. and Susan R. Wells',36.399,7.41,'N',2,0,1,0,0,1,'This Victorian home has front and side gables faced with fish-scale shingle siding. Below each gable is a shallow, projecting two-story bay. From the mid-1950s until the late 1990s, permastone brick covered the entry. The original porch was replaced by a metal shed porch in the 1950s. An awning currently covers the porch.'],
    ['411 Second Avenue',1892,'Victorian Eclectic','','Thompson and Wegal','William C. Dunbar',35.816,9.09,'S',1.5,7,1,0,0,1,'This Victorian home has a projecting front gabled bay, wood shingles on the second story, and shiplap siding on the first story. Most of the original front porch columns were replaced by iron posts in the early 1970s. Two of the original Doric columns are found along the house. This residence was built for William C. Dunbar, a successful businessman who was cofounder and manager of the Salt Lake Herald newspaper. He was also a well-known bagpipe player, sketch reader, and singer.'],
    ['514 Second Avenue',1900,'Victorian Eclectic','David C. Dart','','Wilford\'s. Barnes',44.125,7.41,'N',2,0,1,0,0,1,'This is a two-story Victorian home designed by notable Salt Lake City architect David C. Dart. The home\'s one-story porch has paired Doric columns on brick piers. Wilford\'s. Barnes, a bookkeeper for the ZCMI department store for twenty-five years, had this home built in 1900. In 1924 Henry W. Blake, a postal inspector, purchased the home.'],
    ['474 Second Avenue',1888,'Victorian Eclectic','','','Howe C. Wallace',41.113,7.41,'N',1,0,2,0,0,1,'This is a one-story ornate Victorian cottage with bell-cast, truncated hip roofs. The corners of the front bay have been cut out. The roof is supported by elaborate, built-up, scroll-sawn brackets with turned pendants. Howe C. Wallace, a carpenter, pharmacist, and building contractor in Salt Lake City, built this cottage in 1888. In 1912 he sold the home to Katherine and Henry Meyer.'],
    ['461 Second Avenue',1892,'Victorian Eclectic','Walter E. Ware','H. E. Redfield','William C. and Lillias T. Staines',40,9.09,'S',1.5,0,1,0,0,1,'This Victorian home shows influence of Romanesque style. The front gable has a decorated bargeboard with floral pinwheel carvings. A dentiled belt course separates the first and second floors. This motif is repeated above the large, arched, first-floor front window with its ornate, art glass top panel. William C. and Lillias Staines built this home.'],
    ['535 Second Avenue',1905,'American Four Square','Walter E. Ware and Alberto O.','','',46.155,9.09,'S',2,0,2,0,0,1,'Treganza original owner: Clarence Warnock This two-story Four Square type home has classical detailing. The corners of the house are accented with brick quoins topped by carved Ionic capitals. From the 1950s into the 1980s the large front porch was enclosed with vertical siding that destroyed the original character of the home. The building has since been restored and is in excellent condition. This home, designed by the notable Salt Lake City firm of Ware and Treganza, was built for Clarence Warnock, an accountant and partner in the Knight and Warnock Company.'],
    ['517 Second Avenue',1909,'Bungalow','C. B. Onderdonk','Merrill and J. B. Nibley','Merrill and Belua Nibley',44.518,9.09,'S',1.5,4,0,0,8,1,'This unique one-and-one-half-story bungalow has a large, front dormer window with wood-shingle siding. The dormer cornice and main cornice below both have dentil molding. The broad front porch is stuccoed with arched openings. Merrill and J. F. Nibley, partners in a wholesale lumber company, built this home. Nibley and his wife, Belua, lived in the house until 1922.'],
    ['516 Second Avenue',1898,'Victorian Eclectic','David C. Dart','Baysinger and Jenkins','John Kelly',44.655,7.41,'N',1.5,0,1,0,0,1,'This Victorian home was designed by noted architect David C. Dart. The Craftsman-style front porch with exposed wooden roof structure replaced the original porch around 1915. This home had three owners before the first resident owner purchased the property in 1903. Among the home\'s early owners were Albert Fisher and Aaron Keyser, who owned the Fisher Brewing Company. James and Lillian Marshall became the resident owners in 1903.'],
    ['627 Second Avenue',1898,'Dutch Colonial Revival','','','William H. Nutting',53.554,9.09,'S',1.5,0,3,0,0,1,'This one-and-one-half-story home is a well-preserved example of Dutch Colonial Revival style architecture in the Avenues. The building\'s gambrel roofs are typical of this style. Although the recorded date of construction of this home is 1898, the interior reflects a later Craftsman style. William H. Nutting, an owner of numerous mining properties in northern Utah, was the home\'s original owner. In 1920 Joseph H. W einer purchased the property.'],
    ['624 Second Avenue',1888,'Victorian Eclectic','','','George W. Reed Jr.',53.357,7.41,'N',1,0,2,0,0,1,'This one-story Victorian cottage with hip roofs is similar to many small, Victorian middle-class homes in the Avenues. The heavy front porch was an early twentieth-century addition. The residence was constructed for George W. and Clara T. Reed. Reed was a long-time employee of the ZCMI department store and ultimately became manager of the drug department. The home\'s second owner, Roy E. Cline, remained in the house until the early 1970s.'],
    ['607 Second Avenue',1906,'Georgian Revival','Walter E. Ware and Alberto O.','','',51.917,9.09,'S',1.5,0,1,0,0,1,'Treganza original owner: Adrian C. Ellis Jr. The design of this large residence reflects the Georgian Revival style. Pronounced modillions mark the Classical cornice, pediment, and portico. The home\'s style is unique for the architectural firm of Ware and Treganza. The home was built for lawyer Adrian C. Ellis Jr., who specialized in mining law and owned numerous mining properties.'],
    ['669 Second Avenue',1899,'Victorian Eclectic','','','James E. Darmer',57.292,9.09,'S',2,0,1,0,0,1,'This two-story Victorian home has a heavy cornice that runs around the house under the eaves. The large, first-floor front window has a transom. The home was restored in 2007. This pattern-book-designed residence was built for James E. Darmer, who was active in the American Political Party and served as its chairman in 1909. The American Party was organized by powerful nonMormon Utah residents including former U.S. senator Thomas Kearns.'],
    ['663 Second Avenue',1880,'Greek Revival','','William J. Tuddenham','William J. and Mary Ann Tuddenham',56.762,9.09,'S',1,0,1,0,0,1,'This home is a one story L plan Greek Revival cottage. The home has been covered with siding and stripped of many of its original details including the porch columns. William J. Tuddenham built this home for his family in the early 1880s. He was one of Salt Lake City\'s best-known building contractors. During his partnership with Charles Brain, he built the Hotel Utah, LDS Hospital, Deseret Gymnasium, Deseret National Bank, and numerous school buildings.'],
    ['637 Second Avenue',1880,'Victorian Eclectic','','','Amos J. Lucas',54.143,9.09,'S',1,3,1,0,0,1,'This well-preserved Victorian cottage was built in two stages. The original adobe home was built in 1880, with a Victorian brick addition in 1891. Over the windows there are arched stone lintels. Amos J. Lucas was the home\'s original owner. Lucas was a butcher who later operated the A. J. Lucas Company Meat Market at 633 Second Avenue with Thomas A. Mulholland of 218 K Street.'],
    ['728 Second Avenue',1925,'Bungalow','','','Sidney G. Saville',61.955,7.41,'N',1,4,0,0,0,1,'This is a late-period Bungalow-style home. As most of this area of the Avenues had been built up by the mid-1920s, this home filled in a remaining small empty lot. It is representative of common middle-class housing in the lower Avenues. The porch has paired Doric columns on brick bases. The home\'s original owner, Sidney G. Saville, was an employee of the Utah State Tax Commission.'],
    ['711 Second Avenue',1903,'Victorian Eclectic','','Robert E. McConaughy','Anne H. Perkins',60.756,9.09,'S',2,0,1,0,0,1,'This Victorian home has a two-story front bay of rough-faced brick. The home\'s front porch has been removed and the Colonial Revival entry is not original. The center second-story window has been filled in with bricks. Anne H. Perkins purchased this home from mining entrepreneur Robert E. McConaughy. He built four similar homes on this block.'],
    ['687 Second Avenue',1908,'American Four Square','','','Jeremiah E. Langford',58.399,9.09,'S',2,0,2,0,8,1,'This distinguished residence has a front porch topped with a metal balustrade, a brick round corner bay, and paired roof dormers. The home has been altered to accommodate multiple apartments. An intrusive stairwell cuts through the front eave. This home was built for Jeremiah E. Langford. Langford developed a procedure to produce commercial salt from the Great Salt Lake and became an executive of the Inland Crystal Salt Company.'],
    ['803 Second Avenue',1889,'Victorian Eclectic','','','John Henry Miller',68.22,9.09,'S',1,0,1,0,0,1,'This pattern-book-designed Victorian cottage has a rectangular, front bay window built of brick. The front porch is not original. This cottage was built for John Henry Miller, who was a circulator for the Salt Lake Tribune. In 1903 the home was sold to James Reilley. He and his brother Charles owned the Buffalo Bar and the Elks Saloon in Salt Lake City.'],
    ['768 Second Avenue',1903,'Victorian Eclectic','','','Issac Montegomery Fisher',65.143,7.41,'N',2,0,1,0,0,1,'This two-story Victorian home of patternbook design features corbelled brick detailing under the eaves. A large first-floor window has corbelled drip molding. The current porch is not original to the home. This home was built for Salt Lake County auditor Issac Montegomery Fisher. In 1920 a salesman named Orson J. Hyde purchased the property.'],
    ['740 Second Avenue',1891,'Victorian Eclectic/Commercial','','','Castleton Brothers',62.786,7.52,'N',2,0,5,0,32,1,'This corner commercial block is representative of the many neighborhood stores found in the Avenues. After remaining empty for nearly fifty years, the building and west-wing addition have been preserved and converted into a residence. The Castleton Brothers General Mer chandise Store operated from 1891 until 1940, first in the two-story building and later also in the 1905 west addition. During the later years of operation, the store narrowed sales to meat and groceries. Most of the six Castleton brothers lived in the Avenues near the store. 248 venue 870 Second venue.'],
    ['870 Second Avenue',1898,'Victorian Eclectic','','Henry C. Phipps Jr.','Henry C. Phipps Jr.',74.119,7.41,'N',2,0,1,0,0,1,'This two-story Victorian home is similar to 75, 77, and 79 D Street. All four homes were built by the same builder, Henry C. Phipps Jr., for investment purposes. This home features an off-center window and front gable. A corbelled brick course separates the first and second floors. The original front porch has been removed from the building and the Colonial Revival trim around the front door is not original decoration.'],
    ['868 Second Avenue',1900,'American Four Square','','','John W. Delano',73.589,7.41,'N',2,0,2,0,0,1,'This two-story Four Square type home replaced an earlier adobe structure. The front porch is not original and the garage is a nonhistoric addition. This home has had several significant owners including Ernest Van Cott, who practiced as a physician in Salt Lake City and for the Oregon Short Line Railroad. George H. and Alice Merrill Horne purchased the property in 1924. She was one of the founders of the LDS Church\'s children\'s organization, The Primary Association.'],
    ['863 Second Avenue',1906,'Victorian Eclectic','','','Glenn R. Bothwell',73.065,9.09,'S',1,0,1,0,0,1,'This one-story Victorian cottage features a gabled front bay with patterned wood-shingle siding in the gable. This is a com mon design for Victorian cottages found in Salt Lake City. Gleen R. Bothwell acquired the south half of Avenues lot 2 from Timothy Egan in 1902. He broke it up into four sections for investment purposes, building homes on two of the sections and selling the other two sections. This home and 859 Second Avenue were maintained as rental properties.'],
    ['903 Second Avenue',1887,'Victorian Eclectic','','','Samuel J. Coombs',76.33,9.09,'S',1.5,0,2,0,8,0.87,'This large Victorian home dominates the corner lot. Multiple hip roofs, gables, and dormers express the architectural style of this house. The home suffered from many years of neglect before being fully restored back to a single-family residence in 2009. The restoration included the stripping of multiple layers of paint from the exterior of the home. The porch was rebuilt to represent the original porch demolished in the 1950s.'],
    ['881 Second Avenue',1892,'Victorian Eclectic','Harrison and Nichols','Salt Lake Building and Manufacturing','',74.709,9.585,'S',2,5,1,0,0,1,'Company original owner: Orson P. Miles This two-story brick Victorian home has a front gable supported by decorative brackets. The porch is a 1920 addition to the home. The property\'s original iron fencing is found atop sandstone blocks. This home was built for Orson P. Miles at a cost of $3,500. Miles was a clerk for a grocery and hardware firm known as the Cunnington Company.'],
    ['879 Second Avenue',1897,'Victorian Eclectic','','Albert B. Farley','Joseph E. Frick',74.179,9.09,'S',1.5,4,1,0,0,1,'This is a Victorian home dominated by its front porch, which has octagonal columns. There are gables on the south and west sides. A carpenter and contractor, Albert B. Farley built this home for Joseph E. Frick, who founded the law firm of Frick and Edwards in 1897. In 1906 he was appointed to the Utah State Supreme Court, where he served for eighteen years. Following his death in 1930, William H. Hassard purchased the property.'],
    ['918 Second Avenue',1884,'Bungalow','','','David Fields',77.583,7.41,'N',2,0,3,0,0,1,'This two-story residence has been significantly altered twice in its history. The home was originally built as a small, Vernacularstyle home. It was remodeled in 1916 into a bungalow. In the late 1970s a gambrelroofed second story was added. The front of the house has two wood-paneled bays with casement windows.'],
    ['917 Second Avenue',1891,'Victorian Eclectic','','','Alfred F. Kendell',77.32,9.09,'S',2,1,1,0,0,0.87,'This two-story, hip-roofed Victorian home has a brick first floor. Shingle siding on the second story flares out over the first floor. The front porch of the home has been rebuilt to represent the original porch. In 2007 multiple layers of paint were stripped from the soft yellow brick walls. Alfred F. Kendell, a veterinarian, was the home\'s original owner.'],
    ['909 Second Avenue',1908,'Craftsman Bungalow','David C. Dart','F. E. Thatcher','Frank E. Dole',76.825,9.09,'S',1.5,0,0,0,8,0.87,'This well-preserved, one-and-one-half-story bungalow has a gable roof and shed dormer. The home is clad in shingle siding. The front porch is one broad, arched opening supported by paneled wooden posts. The home was designed by noted Salt Lake City architect David C. Dart and built by F. E. Thatcher for Frank E. Dole. Dole was a member of the board of directors of the First Security Bank, operator of the Palace Laundry Company, and vice president of the People\'s Finance and Thrift.'],
    ['925 Second Avenue',1906,'Dutch Colonial Revival','','','Howard\'s. Stowe',78.31,9.09,'S',1,0,3,0,8,0.87,'This Dutch Colonial Revival bungalow has two front dormers and a front porch covering the face of the home. The house has been covered in aluminum siding and asbestos shingles. Howard\'s. Stowe, a real estate salesman, built this home and occupied it for just one year. Samuel R. Neil, a stockbroker, owned the home from 1907 until 1925.'],
    ['924 Second Avenue',1897,'Victorian Eclectic','','','William F. Hilton',78.113,7.41,'N',1,0,2,0,8,1,'This one-story Victorian cottage has a truncated hip roof with a small dormer and large front gable. In the gable is a plaque with the words Myrtle Cottage. The origin of the sign is not known. The original front porch wrapped around the northwest front corner of the home. The porch posts are not original but most likely match those of the original porch.'],
    ['921 Second Avenue',1907,'American Four Square','','Adolf and Lucy Richter','H. S. Scott',77.815,9.09,'S',2,0,2,0,0,0.87,'This two-story home is an American Four Square type design which was popular throughout America between 1895 and 1920. The wide eaves of the hip roof and those of the first-floor front porch have modillion brackets. On the west side of the house is a curved, wooden bay window. Adolf and Lucy Richter built this home on speculation. A surgeon, H. S. Scott, was the first resident owner.'],
    ['951 Second Avenue',1890,'Vernacular','','','John and Isabella Gibson',80.595,9.09,'S',1,7,0,0,0,1,'These frame buildings are two of the few wood-frame structures built in the Avenues. The L-plan cottage was extensively restored in 2006 and included a complete rebuilding of the home\'s foundation. A compatible addition and garage were added to the rear of the original home. Current homeowners Jim and Jennifer Levy received a Utah Heritage Foundation Preservation Award for the restoration and addition. The buildings were most likely built for Scottish immigrant John Gibson, who purchased the property in 1890 for one thousand dollars.'],
    ['937 Second Avenue',1902,'Victorian Eclectic','','','Hugh L. Thomas',79.3,9.09,'S',1.5,4,1,0,0,0.87,'This Victorian home has wood-shingle siding that flares out over the brick first floor. The original wraparound front porch was stuccoed in a Mission style in the 1920s. The home\'s exterior was in a state of extensive deterioration by the late 1970s but has since been restored. This home was built for Hugh L. Thomas, an executive with the Rocky Mountain Bell Telephone Company. He sold the property to Herbert J. Westmore in 1907.'],
    ['933 Second Avenue',1903,'Dutch Colonial Revival','','','Elliott Kelly',78.805,9.09,'S',1,7,3,0,0,0.87,'This Dutch Colonial Revival bungalow has a large gambrel roof typical of the style. There is shiplap wood siding on the first floor and wood shingles above. A cut in the siding on the west end of the first-story facade reveals the location of a second door that existed when the home was split into apartments. The exterior of this home remains in good condition. This property had multiple owners during construction.'],
    ['1009 Second Avenue',1914,'American Four Square','David C. Dart','Adolf and Lucy Richter','Adolf and Lucy Richter Company',84.655,9.09,'S',2,0,2,0,8,1,'This Four Square type home has a hip roof with a front center dormer. A small porch with iron balustrade is on the south side. The original porch on the building\'s west side has been enclosed. A noncompatible addition has been added on top of the westside porch. This home was built as and has remained a rental property through most of its history.'],
    ['979 Second Avenue',1911,'American Four Square','','Adolf and Lucy Richter','William K. and Estella D. Mordock',82.756,9.09,'S',2,0,2,0,0,1,'This large, Four Square type home has a hip roof with a pedimented front center window. Between the large, double-hung sec ond-floor windows is a small window with art glass. A broad front porch with Doric columns covers the facade. The home\'s entrance is on the west side instead of the more common front porch entrance. The current porch exactly replicates the original one that collapsed in 2005.'],
    ['965 Second Avenue',1905,'Victorian Eclectic','David C. Dart','Adolf and Lucy Richter','William D. and Elizabeth MacLean',81.315,9.09,'S',1.5,0,1,0,0,1,'This home was designed by noted architect David C. Dart. The front facade has a projecting center gabled bay. The roof is flared out at the ends to cover broad eaves. The original front porch once covered the full width of the home. Elizabeth and William Maclean pur chased this home for $6,300 from Adolf and Lucy Richter.'],
    ['1029 Second Avenue',1891,'Victorian Eclectic','','Elmer E. Darling and Frank McGurrin','John A. Barker',86.953,9.09,'S',2,6,2,0,0,1,'This two-story Victorian house has a hip roof and a fish-scale-shingled front gable. A band of vertical boards separates the first and second floors. The home no longer has its original front porch. In 1890 Elmer Darling and Frank McGurrin acquired this section of the Avenues for their Darlington Place development. 1029, 1033, and 1037 Second Avenue were part of this development. John A. Barker purchased the home for $4,800 in 1891.'],
    ['1025 Second Avenue',1891,'Victorian Eclectic','','','Fred A. Rowe',86.423,9.09,'S',1.5,4,1,0,16,1,'This Victorian home is most likely a pattern-book design. The dominating rock front porch was added in the 1920s replacing the original Victorian porch. Fred A. Rowe, a clerk, had the home built in 1891. In 1900 I. Montgomery Fisher purchased the property. Fisher was active in Utah politics as a member of the Liberal Party, an anti-Mormon party formed to challenge Mormon political, social, and economic domination.'],
    ['1012-1014 Second Avenue',1898,'Victorian Eclectic','','','Andrew Mortenson',85.454,7.41,'N',1.5,0,1,0,16,1,'This Victorian duplex is dominated by a two-story gabled porch. The building\'s original detailing is well preserved. The duplex was built by Andrew Mortenson, who operated the small grocery next door at 88 Q Street. The grocery was known as the Table Supply Company. In 1906 he sold the building to Henry J. Plumhoff, a secretary for the Oregon Short Line Railroad.'],
    ['1077 Second Avenue',1909,'Craftsman Bungalow','','','Fred W. Meakin',90.887,9.09,'S',1,0,0,0,0,1,'This is a one-story, gable-roofed brick bungalow with broad eaves supported by brackets. The front of the home is dominated by a large, wood-shingle-sided gable covering a porch with square wooden columns and balustrades. The home was built for a prominent Utah dentist and businessman, Fred W. Meakin. During his life, Mr. Meakin was president of the Utah State Dental Supply Association and founder of the Western Dental Supply Company.'],
    ['1073 Second Avenue',1909,'Bungalow','Headlund and Wood','','Elmer E. Casady',90.357,9.09,'S',1.5,0,0,0,0,1,'This is a one-and-one-half-story, gable-roofed bungalow. The front gable has patterned wood shingles and a unique, projecting three-part window. The home\'s original porch posts were replaced by iron posts most likely in the 1960s. Elmer E. Casady had this home built as an investment property. It is an early example of absentee ownership in the Avenues.'],
    ['1065 Second Avenue',1909,'Craftsman Bungalow','','','Eugene Giles',89.827,9.09,'S',1,0,0,0,2,1,'This is an excellent example of a one-story, gable-roofed Craftsman bungalow. The front gable has broad, projecting eaves supported by heavy brackets. Half-timbering is found on the front of the gable. The large porch rests on three brick columns, and the front of the home features a wooden bay window. The home was built for Eugene Giles.'],
    ['1119 Second Avenue',1906,'Dutch Colonial Revival','','','Louis A. Bailey',94.214,9.09,'S',1.5,0,3,0,0,1,'Gambrel roofs are typical of the style of this one-and-one-half-story Dutch Colonial Revival cottage. The original front porch posts were replaced by iron posts in the late 1960s. This home is nearly identical to 1121 Second Avenue. The two houses were most likely built by the same developer. Louis A. Bailey, a well-known local businessman, was the first resident owner of this home.'],
    ['1103 Second Avenue',1900,'Victorian Eclectic','','','Donald Rose',92.905,9.09,'S',1.5,4,1,4,0,1,'This one-and-one-half-story Victorian cottage has an octagonal tower on the southwest corner. On the west side there is a small, second-floor balcony cut into the wall behind the tower. The home\'s stucco finish may not be original. Stucco was not a common exterior finish in Utah when this home was built. Donald Rose, a commercial agent for the Illinois Central Railroad, was the first resident owner of this property.'],
    ['1089 Second Avenue',1908,'Bungalow','','','Lilith A. Pinkerton',91.661,9.09,'S',1,0,2,0,8,1,'This one-story bungalow features a hip roof and front center dormer window, a common bungalow design found in Utah. Real estate broker Edward M. West built three houses on property owned by his wife. 1081 and 1085 Second Avenue are similar in design. Lylith A. Pinkerton purchased the home from Mr. West for $5,750 in 1908. Pinkerton was the consulting physician to the Standard Coal Company and the Peerless Coal Company.'],
    ['1135 Second Avenue',1908,'Bungalow','','','Fred R. and Francis O. Davis',95.465,9.475,'S',1,4,0,0,8,1,'This stuccoed, hip-roof bungalow features a front center dormer window and full-width porch. The original resident owners of this home were Fred and Francis Davis. Davis was the president of the Davis, Short, and Elliot Company. The property was sold in 1910 to Fred A. Conely, a clerk at a national plumbing supplier called the Crane Company. Lonis B. Felt purchased the home in 1920.'],
    ['1127 Second Avenue',1909,'American Four Square','Bernard O. Mecklenburg','','Benjamin A. and Grace Stewart McMillan',94.935,9.09,'S',2,0,2,0,1,1,'This home is a Four Square type residence with Craftsman detailing. The paired squared columns, exposed rafter tails, cobblestone porch foundation, and broad eaves are typical details of the Craftsman style. Benjamin and Grace McMillan had this home built in 1909. The architect, Bernard O. Mecklenburg, was the architect of the Cathedral of the Madeleine. The McMillans owned the McMillan Paper and School Supply Company.'],
    ['1120 Second Avenue',1892,'Victorian Eclectic','','','Henry A. Ferguson',94.476,7.41,'N',1.5,0,1,0,64,1,'This home is an ornate and well-preserved one-and-one-half-story Victorian cottage. A carved sunburst adorns the front gable. On the first floor, the corners of the bay are cut away to form a bay window. The whole bay is covered with a variety of patterned wood-shingle siding. First restored in 1977, this home is an early example of Avenues restoration.'],
    ['1172 Second Avenue',1912,'Craftsman Bungalow','','Anson Lee','Edgar M. West',98.601,7.41,'N',1.5,0,0,0,0,1,'This is a one-and-one-half-story, gable-roofed brick bungalow. The porch gable has fascia boards supported by brackets and wood-shingle siding. The frame garage was built in 1921. The home has a compatible upper-story addition. A real estate broker, Edgar M. West, built this home.'],
    ['1163 Second Avenue',1912,'Bungalow','','Quinn and Schmeirer','Hyrum and Minerva Woolley',97.881,9.09,'S',1,0,2,0,8,1,'This one-story bungalow has a hip roof with a front center dormer window, a common bungalow style found in Salt Lake City. Jack Quinn and Walter Schmeirer built this home on speculation. The residence is an example of the growing number of homes built for investment purposes. Hyrum and Minerva Woolley were the first resident owners of the property. Little is known of Mr.'],
    ['1153 Second Avenue',1905,'American Four Square','S. W. Sears','L. W. Ritter','Noble Warrum',97.03,9.09,'S',2,4,2,0,8,1,'This home is an excellent example of the popular Four Square type home. The building has a hip roof with a center dormer. Doric columns support a wide front porch. This house is associated with two prominent, politically active Utahns. The home\'s first owner, Noble Warrum, served on the editorial board of the Salt Lake Herald and Salt Lake Tribune.'],
    ['1205 Second Avenue',1901,'Classical Revival/Shingle','','','William C. and Martha H. Jennings',101.286,9.09,'S',2,6,1,0,0,1,'This large, two-story home shows influence of both Classical Revival and Shingle styles. Both styles are rare in the Avenues. The gabled west end of the home has a cornice with modillions, and returns in the Classical manner. There is an oval window on the gable. The porch, which wraps around the west and south sides of the home, has a dentiled cornice, Doric columns, and a wooden balustrade.'],
    ['1187 Second Avenue',1909,'Bungalow','W. H. Lepper','John Allen','Karl Spinner',99.714,9.09,'S',1.5,0,0,0,8,1,'This is a one-and-one-half-story, gable-roofed brick bungalow. There is a large, gabled, front dormer window with wood-shingle siding. Heavy brick columns support the front porch. There is a curved bay window with art glass windows on the east side of the home. The west end of the porch has been enclosed.'],
    ['1175 Second Avenue',1902,'Shingle','Alberto O. Treganza','','James H. Taylor',99.06,9.09,'S',1.5,6,1,0,0,1,'This large home includes a gable roof, a wood-shingled hood over the second-floor windows, and an indented front porch. The casement windows are grouped to form horizontal bands. The house has gone through considerable remodeling throughout its history. The home was built for James H. and Susan O. Taylor as a rental property. George Steiner purchased the residence in 1911.'],
    ['1235 Second Avenue',1890,'Victorian Eclectic','','','William Hoffman',103.315,9.09,'S',2,0,1,0,0,1,'This two-story Victorian home\'s exterior is in excellent condition. On the front of the building are a decorated cornice with brackets and a projecting gabled bay with curved, paneled fascia boards. The house is covered in wood shingles which flare out over the wooden novelty siding on the first floor. The front porch has square wooden columns, a scroll-sawn baluster panel, and lattice work underneath. The garage was built in 1922.'],
    ['1225 Second Avenue',1903,'Victorian Eclectic','','','Earl T. Harvey',102.726,9.09,'S',2,0,2,0,8,1,'This two-story home features Victorian and Classical detailing on the exterior. The hip roof has front and side dormers, and modillion brackets are found in the eaves. On the southwest second floor, there is a curved brick corner window. Bay windows are found on the front and west sides of the home. The porch is supported by Ionic columns.'],
    ['152 Third Avenue',1922,'Prairie Bungalow','','Carl F. Buehner','Ezra T. Stevenson',14.661,11.535,'N',1,0,2,0,0,1,'This is a Prairie-style brick bungalow. Such bungalows were commonly built in Utah between 1910 and 1925. As this home is built on a hill, there is an additional front basement entrance. Ezra T. Stevenson, an agent for Western State Life, had this home built as an investment property. He lived at 125 A Street at the time of construction.'],
    ['142 Third Avenue',1888,'Victorian Eclectic','','','George D. Pyper',13.024,11.535,'N',2,0,2,0,0,1,'This is a two-story Victorian home with a one-story west wing. The main section of the home has a projecting three-sided front bay with segmental hip roof. The front porch columns have been restored to their original design. George D. Pyper had this home built in 1888. Pyper, a prominent Salt Lake City citizen in the fields of art literature, drama, and music, was a long-time general superintendent of the LDS Sunday School Program.'],
    ['131-135 Third Avenue',1890,'Victorian Eclectic','','','Seldon Irwin Clawson, Mary A.',11.321,13.215,'S',2,0,1,0,16,1,'Sears, and J. Wash Young Buildings such as this two-story row house of Victorian design are rare in Salt Lake City. It has a stamped metal cornice with corbelled brickwork below. Corbelled brick pilasters separate the three sections of the building and mark the corners. The structure was built in three sections over a six-year period. Seldon Irwin Clawson, a grandson of Brigham Young, built the first section in 1890.'],
    ['223 Third Avenue',1910,'Classical Revival','Charles. B. Onderdonk','O. M. Engdahl','Joseph\'s. Peery',20.357,13.215,'S',1.5,0,5,0,64,1,'This apartment block is representative of the growing number of rental properties built in the Avenues during the second decade of the twentieth century. It has a parapet roof with a broad, Classical Revival style cornice supported by paired brackets and den til molding. The original exterior detailing of the building remains intact. The tall porches were enclosed by siding from the 1950s until the 1990s. The adjacent Wesley Apartment building is similar in design but has been stripped of architectural details.'],
    ['183 Third Avenue',1870,'Vernacular/Bungalow','','','Abbie Wells Young',17.149,13.215,'S',1,0,0,0,1,1,'The original portion of this home is one of the oldest remaining structures in the Avenues. A simple vernacular cottage is surrounded by a Craftsman-style porch. The porch with cobblestone columns was added between 1910 and 1920. The first resident of this home was Emmeline Free Young, who had married Brigham Young in 1845. She died a few years after moving into this home.'],
    ['158 Third Avenue',1929,'Tudor','','Gaskett Romney','Charles and Caroline Hatch',15.191,11.535,'N',1,0,6,0,2,1,'This is an example of a small, brick, Tudorstyle home, a common home style built in Salt Lake City in the 1920s. It represents the transition away from the Bungalow style. Contractor Gaskett Romney built this home for Charles and Caroline Hatch. Hatch was known as a prominent sheepman. His wife, Caroline, was a long-time Salt Lake Temple ordinance worker.'],
    ['267 Third Avenue',1882,'American Four Square','','','John Dull',24.03,13.215,'S',2,0,2,0,0,1,'This two-story, cube-shaped home could be considered an early version of the popular Four Square type residence. John Dull had this home built on a piece of Avenues property that had been recently subdivided from its original owners. Dull worked for the Hanauer Smelting Works. Members of his family lived in the house until about 1896. The home passed through several owners until 1931 and was maintained continuously as a rental property during that period.'],
    ['261 Third Avenue',1907,'American Four Square','','','Hyrum L. Nelson',23.5,13.215,'S',2,1,2,0,0,1,'The square porch columns, broad overhanging eaves, and decorations of this yellow brick home are all typically found in Craftsman or Prairie-style design. This home was built for Salt Lake City business leader Hyrum L. Nelson. Among the many businesses that Mr. Nelson was involved with were the New York Life Insurance Company, the Utah-Idaho Sugar Company, and the Utah Oil Refinery Company. In 1923 he sold the home to Downie D. Muir Jr., who was vice president and general manager of the Utah State Refining, Smelting, and Mining Company.'],
    ['253 Third Avenue',1888,'Victorian Eclectic','','','Ichel Watters',22.845,13.215,'S',2,0,1,0,0,1,'This two-story home has had several additions and was heavily remodeled in the 1930s or early 1940s. Ichel Watters, a leading early Jewish merchant in Salt Lake City, was the first resident owner of this home. Ichel and his brother Abraham set up a jewelry store in Salt Lake City in 1866, where Ichel also trained artisans. He served as the grand master of the Independent Order of Odd Fellows in Utah. His wife, Augusta Graupe, was president of the Ladies Hebrew Benevolent Society.'],
    ['333 Third Avenue',1922,'Bungalow','','Jesse H. Newton','Robert H. Wallis',29.27,13.215,'S',1,0,0,0,0,1,'This home is a good example of a common, early 1920s Bungalow-style built in Utah. Similar in style to 339 Third Avenue, both homes were built by the same builder, Jesse H. Newton. The first owner of the home was Robert H. Wallis, a lawyer in Salt Lake City. Two years after purchasing the home, Mr. Wallis sold the property to Thomas M. Douglas Jr., who owned the Yellowstone Specialty Company.'],
    ['305 Third Avenue',1873,'Eclectic','','','Levi Richards',26.97,13.215,'S',2,3,1,0,0,1,'This large, two-story stucco structure has a double-gabled wing with unusual tapered pilasters. The 1909 building incorporates an 1873 adobe home, but none of the nineteenth-century elements are visible. The original adobe structure was most likely built by Levi Richards, a physician. His son, Levi W. Richards, inherited the property in 1877. A real estate entrepreneur, Mr.'],
    ['275 Third Avenue',1916,'Bungalow','','Eardley and Elkins','Lucy M. Branning',24.56,13.215,'S',1,5,0,0,2,1,'This unique, one-story bungalow is a rare early example of concrete block construc tion. The front gable has half-timbering decoration created by using precast aggregate beams. Lucy M. Branning had this house built in 1916, then immediately sold it to William B. Sage, who was the secretary-treasurer for the Utah Oil Refining Company. In 1927 the home was purchased by Oscar W. Rawlings, a deputy sheriff for Salt Lake County. In 1932 Earl Wagner Pierce became owner of the property.'],
    ['367 Third Avenue',1890,'Victorian Eclectic','','Taylor, Romney, Armstrong Company','William\'s. Romney',32.345,13.215,'S',1,0,1,0,0,1,'This one-story Victorian cottage is similar in design to the adjacent 359 Third Avenue. The large front porch retains its dentiled cor nice. The original porch posts have been replaced by 1960s iron posts. William\'s. Romney built the home and maintained it as a rental property while he continued to live at the now-demolished Romney family home.'],
    ['361 Third Avenue',1890,'Victorian Eclectic','','Taylor, Romney, Armstrong Company','George E. Romney',31.815,13.215,'S',1,0,1,0,0,1,'This one-story Victorian cottage is similar in design to the adjacent 367 Third Avenue. The front porch was recently restored. The large front window on the projecting bay has been altered. George E. Romney built this home for himself in 1890 at a cost of $2,500. Romney was secretary-treasurer of the Taylor, Romney, Armstrong Construction Company.'],
    ['339 Third Avenue',1922,'Bungalow','','Jesse H. Newton','Ernest N. Carlquist',29.8,13.215,'S',1,0,0,0,0,1,'This one-story bungalow is similar to 333 Third Avenue, and both homes were built by contractor Jesse H. Newton. This home is representative of the Bungalow style commonly built in Utah in the early 1920s. The first resident owner of this property was Ernest N. Carlquist, a real estate salesman for several companies including the Ashton-Jenkins Company and the American Land Company. Carlquist was an active member of the Salt Lake Masonic Lodge. In 1931 John W. Lawson purchased the home.'],
    ['409 Third Avenue',1870,'Vernacular','','Henry Luff','Henry Luff',35.81,13.16,'S',1,0,0,0,0,1,'The frame portion of this cottage was built in 1870 with an addition completed in 1888. This home is one of the oldest standing residences in the Avenues. Henry Luff built the home for himself and maintained it mostly as a rental property until he sold it in 1907. Luff was deeded this section of the Avenues by Brigham Young. This home was the first structure built by Henry Luff on this block.'],
    ['401 Third Avenue',1891,'Victorian Eclectic','','Henry Luff','Henry Luff',35.155,13.16,'S',1,0,2,0,0,1,'This is a small Victorian cottage of patternbook design. The home has truncated hip roofs, corbelled brick arches with drip molding around the windows, and a projecting front bay. Henry Luff, a carpenter, built this home for himself. He both resided in this residence and rented it to tenants between 1891 and 1913. Luff was a carpenter on the Salt Lake City LDS Temple and LDS Tabernacle, as well as many nineteenth-century Salt Lake City residences.'],
    ['375 Third Avenue',1902,'Victorian Eclectic','','Robert Rogers','James Rogers',33.06,13.215,'S',1,0,1,0,0,1,'This Victorian cottage is probably a patternbook design and is typical of many small Victorian homes in the Avenues. The original front porch columns were replaced by iron posts most likely in the 1960s. The porch columns have since been restored. Robert Rogers built this home for his brother James, who was president of the Rogers and Evans Insurance Company and the Utah State Association of Fire Insurance. In 1907, James moved to 215 Second Avenue.'],
    ['437 Third Avenue',1902,'Victorian Eclectic','John Alfred Headlund','','Louis A. Amsden',38.05,13.215,'S',2,1,2,0,8,1,'This two-story Victorian home is built of buff brick, with hip roofs and a front eyelid dormer window. The front porch has Doric columns and square posts on the corners. There is a decorative carving under the bay\'s second-story window. Louis A. Amsden, secretary of the Black bird Copper-Gold Mining Company, financed and built this home as well as three others on the block. Salt Lake City architect John A. Headlund designed all four homes.'],
    ['434 Third Avenue',1898,'Victorian Eclectic','','','Lillias Hilton Staines',37.774,11.535,'N',1.5,0,5,0,64,1,'This unique Victorian building has a flat parapet roof. There is an ornamental wooden cornice and wide segmental bays on the front and north sides. Lillias Hilton Staines inherited this property in 1892. She had the multifamily home built a few years later and maintained it as a rental property. Staines was the daughter of pioneers Allan and Annie Lyon Hilton.'],
    ['431 Third Avenue',1902,'Victorian Eclectic','John Alfred Headlund','','Louis A. Amsden',37.52,13.215,'S',1.5,4,6,0,0,1,'This Victorian home with its steep gable roofs shows influence from the Gothic style. The front porch has broad eaves and is supported by Doric columns. The stucco finish may not be original to the home. Louis A. Amsden, secretary of the Black bird Copper-Gold Mining Company, built this home as well as three others on the block. Salt Lake City architect John A. Headlund designed all four homes.'],
    ['465 Third Avenue',1880,'Vernacular/Victorian Eclectic','','','Harry G. Naisbitt',40.465,13.215,'S',1.5,6,5,0,32,1,'This one-and-one-half-story Victorian home incorporates an older vernacular structure. The front gable has decorative fishscale wood-shingle siding. The front porch wooden columns have an unusual square convex shape. Harry G. Naisbitt, the manager of the LDS Twentieth Ward Co-op, converted a small vernacular structure into this Victorian home and lived here until 1923. Hogan Michael Hearley purchased the home in 1925.'],
    ['459 Third Avenue',1895,'Vernacular/Bungalow','','','Robert H. Irvine',39.935,13.215,'S',1,4,5,0,40,1,'This stucco bungalow incorporates an older adobe structure. The building has a large front dormer window with a combination of shed and gable roofs. The front porch has a curved central entry. The internal chimneys are most likely from the original adobe structure. An additional apartment entrance has been added to the east side of the home.'],
    ['454-458 Third Avenue',1913,'Eclectic','','J. M. Morris','Ernest N. Hill and Lorenzo Price',39.411,11.535,'N',3,0,5,0,64,1,'This three-story brick building is a well-preserved apartment block. The flat roof is surrounded by a brick parapet. Below the parapet is a cornice with dentil molding and paired modillions. A stone belt course separates the second and third floors. Ernest N. Hill and Lorenzo Price financed the construction of this apartment build ing.'],
    ['505 Third Avenue',1899,'Victorian Eclectic','Walter E. Ware','Salt Lake Building Company','John R. Tierman',43.667,13.215,'S',1.5,6,1,0,8,1,'This Victorian home has elaborate Colonial Revival detailing. The front gable has an oval window and patterned wood-shingle siding. The porch gable has an ornate carved panel. A swan\'s neck pediment adorns the front dormer. The original Crager Iron Works fencing remains across the front of the yard.'],
    ['479 Third Avenue',1903,'Queen Anne','','','Charles E. Madsen',41.375,13.215,'S',1.5,0,1,1,0,1,'This one-and-one-half-story, well-preserved, Queen Anne style cottage features a prominent round tower on the southeast corner. The tower has a conical roof and retains its original metal finial. Charles E. Madsen was the original owner of the property. He was a clerk who worked at various Salt Lake City department stores including ZCMI, Auerbach Brothers, and Brown, Terry, and Woodruff. He died in this home in 1913, and Earnest Quayle purchased the home from Madsen\'s estate.'],
    ['468 Third Avenue',1907,'American Four Square','','','Charles J. Fowlger',40.458,11.535,'N',2,0,2,0,0,1,'This two-story home is representative of the popular Four Square type found across the United States in the early twentieth century. The hip roof flares out at the eaves, and corbelled brick quoins accent the corners of the house. The original wooden columns of the front porch have been replaced. This home represents the trend toward absentee ownership of properties in the Avenues. It has been owner occupied for only a brief period of time.'],
    ['521 Third Avenue',1909,'American Four Square','','Hartwell and Godd','Heber K. Burton',45.257,13.215,'S',2,0,2,0,0,1,'This is a two-story Four Square type home. Under the broad eaves there are modillion brackets. The original front porch that cov ered the full width of the home was removed from the facade and replaced by an aluminum awning in the 1950s. The current porch was placed on the footprint of the 1950s porch. Heber K. Burton was the first owner of this residence.'],
    ['515 Third Avenue',1895,'Victorian/Bungalow','','Orson D. Romney','Nicholas W. and Annie M. Miller',44.727,13.215,'S',1,4,0,0,2,1,'This home was originally built as a Victorian cottage. In 1915 the exterior was remodeled into a bungalow style. The front gable is supported by heavy beams with curved ends. Similar beams are found below the second-story window. Octagonal columns support the front porch.'],
    ['509 Third Avenue',1899,'Victorian Eclectic','Edgar W. Bruce','Salt Lake Building Company','William G. Phillips',44.197,13.215,'S',1.5,0,1,0,0,1,'This Victorian home is a common design found throughout the Avenues. The original Crager Iron Works fence runs along the sidewalk. The home\'s first two owners lived here briefly before Anton Pederson purchased the property in 1904. He was the director of the Salt Lake Philharmonic Orchestra and founded the first symphony in Utah. His wife, Mary Olive, was a member of the Mormon T abernacle Choir.'],
    ['566-568 Third Avenue',1888,'Vernacular','','','Isabella M. Jones',48.708,11.535,'N',1,0,0,0,16,1,'This is a small vernacular cottage with a modified saltbox roof at the rear. A small commercial structure was added to the front. A large window has been cut out of the facade of the west unit. This small home was built as a duplex for Isabella M. Jones. She lived on one side of the home and rented out the other.'],
    ['559 Third Avenue',1894,'Queen Anne','H. H. Anderson','J. J. Chapman','Edwin E. and Florence B. Wilcox',48.185,13.215,'S',3,0,2,4,0,1,'This ornate Queen Anne Victorian home has at the southeast corner a three-story octagonal tower with a bell-curved hip roof, wood-shingle siding, and round windows on the third floor. The second floor of the gable once had a balcony. The front facade on the second floor has a carved stone plaque. The home\'s porch has been restored to its original condition. This home was built for Joseph Johnson, who managed the accounting department at the Consolidated Wagon and Machinery Company.'],
    ['531 Third Avenue',1909,'Bungalow','','','Edwin E. and Florence B. Wilcox',45.787,13.215,'S',2,0,1,0,0,1,'This is a well-preserved one-and-one-half-story bungalow. The upper walls have heavy stick-style framing while the first floor is brick. On the east side of the house is an unusual two-story bay window. Edwin E. Wilcox was the first owner of this property. Wilcox was a surgeon in Salt Lake City from 1903 until 1936.'],
    ['633 Third Avenue',1898,'Victorian Eclectic','','','Albert M. Cherry',54.077,13.215,'S',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home is most likely a pattern-book design. The home has a three-sided, hip-roofed front bay. This home was built for Alfred M. Cherry, who served as judge in Salt Lake City\'s Third Judicial District from 1897 until 1901. In 1904 he sold the home to Walter C. Orem, founder of the Salt Lake and Utah Railway Company. Orem had mining interests in Bingham Canyon, Carbone County, and Nevada.'],
    ['624 Third Avenue',1908,'American Four Square','','','David A. Affleck',53.226,11.535,'N',2,4,2,0,0,1,'This two-story home is a restored Four Square type residence. The front windows have decorative glass transoms. There are prominent side chimneys with wrought-iron braces. This home was built for David A. Affleck, who operated a grocery store at 801 First Avenue for many years. During the Great Depression he left the grocery business and became a purchasing agent for the Salt Lake City government.'],
    ['613 Third Avenue',1888,'Victorian Eclectic','','','Marcellus\'s. Woolley',52.44,13.215,'S',1.5,0,4,0,8,1,'This one-and-one-half-story Victorian home exhibits elements of French Second Empire style. The home has a Mansard-like roof, and there is a front dormer window with a small pediment. The exterior of the home including the porch has been restored. This home was built for Marcellus\'s. Woolley, a local LDS Church leader and realtor who was also a member of the Salt Lake City Board of Education and Salt Lake City Council.'],
    ['668 Third Avenue',1899,'Victorian Eclectic','David C. Dart','G. Arnold','John D. Owen',57.024,11.535,'N',1,6,1,0,0,1,'This one-story Victorian cottage has a gabled front bay and a hip-roofed west bay. The front gable has patterned wood-shingle siding and is supported at the corners by brackets and scroll-sawn decoration. This small home was designed by noted Salt Lake City and Avenues architect David C. Dart and built for John D. Owen. Owen was an active member of several Salt Lake City musical groups, including the Mormon Tabernacle Choir and the Harmony Glee Club. The home remained in the Owen family until 1947. hird venue.'],
    ['654 Third Avenue',1890,'Victorian Eclectic','','','Samuel Woolf',55.78,11.535,'N',1,7,1,0,0,1,'This is a well-preserved wood-frame Victorian home. The walls have wide shiplap siding with corner boards. A one-story porch wraps around the north and west sides of the house. Small gables mark the entry on the northwest corner. This home and 658 Third Avenue were built for Samuel Woolf.'],
    ['653 Third Avenue',1906,'American Four Square','','','J. Fewson Smith Jr.',55.78,13.215,'S',2,0,2,0,0,1,'This is a Four Square type home with elements of Victorian decoration. The building was significantly altered for multiple apartments starting in the 1930s. It was restored to a single-family residence in 2000. The first-floor decorative glass was added during the recent restoration. The home was built for mining engineer J. Fewson Smith Jr., who worked for the U.S. Smelting, Mining, and Refining Company for thirty-eight years.'],
    ['681 Third Avenue',1896,'Victorian Eclectic','','John G. Anderson','John G. Anderson',57.615,13.215,'S',2,0,1,0,0,1,'This two-story Victorian home has a projecting, gabled front bay similar to many of the Avenues homes of this era. The front gable has dentiled raking cornices, paneled barge boards, and returns. The front porch columns were replaced by iron posts in the late 1960s but have since been restored. This home\'s builder, John G. Anderson, built several similar homes in this portion of the Avenues. Anderson kept this home for himself and lived here until 1899.'],
    ['676 Third Avenue',1899,'Queen Anne','David C. Dart','William Asper','Rachel McMaster',57.554,11.535,'N',1.5,0,2,4,0,1,'This Queen Anne style home has a main hip roof with small front and east-side gables. There is an octagonal tower on the northeast corner. The upper level of the home is covered in wood shingles and the main floor in brick. This home was designed by noted Salt Lake City architect David C. Dart and built on speculation for Rachel McMaster, a draftsman for the Oregon Short Line Railroad. McMaster sold the property to Ernest F. and Grace Ashby Hawch in 1900.'],
    ['673 Third Avenue',1884,'Victorian Eclectic','','','Oliver\'s. and Mary Ann Walsh',57.085,13.215,'S',1,4,1,0,0,1,'This one-story Victorian cottage has gable roofs and a projecting front bay. The window in the bay has a wooden Italianate pediment. The home\'s front porch, eave treatment, and stucco finish are later alterations. This home was built for Oliver and Mary Ann Walsh. Walsh ran a tin and hardware shop at 77 West 100 South.'],
    ['729 Third Avenue',1904,'Victorian Eclectic','','','Frank M. Castleton',62.065,13.215,'S',2,0,1,0,0,1,'This two-story Victorian home has a shallow, two-story curved bay front. The front porch has modillion brackets and Doric columns. This residence was built for Frank M. Castleton. He and five of his brothers oper ated the Castleton Brothers General Store on Second Avenue. The Frank Castleton family lived in the home until the late 1940s when it was converted into apartments.'],
    ['687 Third Avenue',1896,'Victorian Eclectic','','','Stephen O. Snyder',58.675,13.215,'S',2,0,1,0,0,1,'This two-story Victorian home has a curved second-floor bay window of rough-faced brick with unusual curved brick corbelling below the window. All corners of the house are accented with rough-faced brick. The garage was built in 1923. This home was built for Stephen O. Snyder, the assistant superintendent for the Denver and Rio Grande Western Railroad. He later became president of the Swanisea Mining Company in Utah\'s Tintic Mining District.'],
    ['683 Third Avenue',1897,'Victorian Eclectic','','John G. Anderson','Charles O. Veness',58.145,13.215,'S',2,6,1,0,0,1,'This two-story Victorian home has projecting front and west-side gabled bays. The front gable has ogee-arched fascia with wood-shingle siding. The front porch has been restored. The home\'s builder, John G. Anderson, built several similar homes, including 681 Third Avenue, in this portion of the Avenues. Charles O. Veness, who was in the livestock business, purchased the property upon completion for $3,500.'],
    ['759 Third Avenue',1901,'Victorian Eclectic','','William C. Steers','William C. Steers',64.554,13.215,'S',2,0,1,0,0,1,'This Victorian home of pattern-book design has a two-story brick front bay. The original wooden front porch columns have been replaced with iron posts. Mason and contractor William C. Steers built this home for himself. He and his wife Ann lived the balance of their lives here until 1929. At that time Archie and Susie John De St.'],
    ['735 Third Avenue',1890,'American Four Square','','','William J. Castleton',62.595,13.215,'S',2,0,2,0,8,1,'This two-story brick home has a front center dormer window. The one-story front porch has Doric columns with a small gable to mark the entrance. The brick exterior was sandblasted in the late 1970s. This home incorporates an earlier 1890 structure built for William J. Castleton. Castleton operated the Castleton Brothers General Store with five of his brothers on Second Avenue.'],
    ['730 Third Avenue',1899,'Dutch Colonial Revival','Edgar Druce','William C. Steers','William C. Steers',62,11.535,'N',1,0,3,0,0,1,'This Dutch Colonial Revival cottage has a gambrel roof and a curved, wooden front bay window with a leaded glass transom. The home is similar to 728 Third Avenue which was built at the same time by the same developer. William C. Steers built this home as a rental property. He held several homes in the Avenues as investment rental homes. In 1905, he sold this residence to Henry M. McCune, a conductor for the Utah Light and Railway Company.'],
    ['821 Third Avenue',1892,'Victorian Eclectic','','Miller and Miller Investment Company','Paul Hawther Jr.',69.726,13.215,'S',1.5,0,1,0,0,1,'This is a one-and-one-half-story Victorian home. The gable that faces the street has dentil molding and curved fascia boards. The front porch has dentil molding and turned columns. The home was covered in asbestos siding in the 1950s. This residence is one of four homes built on this block by the Miller and Miller Investment Company.'],
    ['787 Third Avenue',1906,'American Four Square','','Anna K. and Louis P. Kjergard','William M. and Sarah A. Havenor',66.925,13.215,'S',2,0,2,0,8,1,'This home has a hip roof and front center dormer window that are typical of the American Four Square type. The house is nearly identical to the adjacent 783 Third Avenue. The home is one of five built on this block by Anna K. and Louis P. Kjergard. Upon completion, it was sold to William and Sarah Havenor. Havenor was a member of the Salt Lake Stock Exchange and former employee of the Denver and Rio Grande Railroad.'],
    ['765 Third Avenue',1905,'Bungalow','Erkine and Liljenberg','J. L. Eckert','George H. and Euphemia Smith',65.339,13.215,'S',1,0,0,0,8,1,'This bungalow has unique Classical Revival styling in its decoration. The front dormer has a large broken pediment, a lunette win dow, and Ionic columns. This early bungalow was built for George and Euphemia Smith. Smith was a lawyer for the Oregon Short Line Railroad. They lived in the home until 1915 when it was sold to Jacob H. and Eva L. Provol.'],
    ['903 Third Avenue',1908,'Dutch Colonial Revival/Bungalow','','Adolf and Lucy Richter','Hezekiah E. Van Housen',76.325,13.215,'S',1,0,3,0,8,1,'This bungalow exhibits elements of the Dutch Colonial Revival style. The main portion of the home has a gambrel roof typical of the style. The front dormer, which covers the second-story balcony, has a gable roof with returns and a lunette window. The front porch has a gable similar to that found on the dormer. The windows on each side of the chimney have been altered.'],
    ['888 Third Avenue',1901,'Victorian Eclectic','','Bothwell and McConaughy','William\'s. Higham',75.161,11.535,'N',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home features a high gable roof covered in fishscale siding. The original front porch posts have been removed. The construction firm of Bothwell and McConaughy built this home for investment purposes. William\'s. Higham was the first resident owner.'],
    ['881 Third Avenue',1895,'Victorian Eclectic','','Herbert North','John T. Dick',74.702,13.215,'S',1.5,6,1,0,0,1,'This is a one-and-one-half-story, gable-roofed Victorian home. The home retains much of its decorative exterior woodwork including scroll-sawn applied trim, lattice-like wood paneling above the attic window, and fish-scale wood-shingle siding. Herbert North built three houses on this block. John T. Dick purchased the home for $2,500 and became the first resident owner. Dick was a partner in the blacksmith and wagon repair firm of Jones and Dick.'],
    ['915 Third Avenue',1905,'American Four Square','David C. Dart','Adolf and Lucy Richter','Adolf and Lucy Richter',77.915,13.215,'S',2,0,2,0,0,1,'This two-story Four Square type home is representative of a popular home style found across the United States in the early twentieth century. Adolf and Lucy Richter developed this portion of Third Avenue. Upon completion of this home, the Richters rented out the property. In 1915 the home\'s tenant, Ellen P. Ferris, purchased the home. James J. Ravanaugh bought the residence in 1918.'],
    ['911 Third Avenue',1906,'Dutch Colonial Revival/Bungalow','','Adolf and Lucy Richter','Imogene J. and James A. Melville',77.385,13.215,'S',1.5,0,3,0,0,1,'This is a one-and-one-half-story Dutch Colonial Revival bungalow. The home has a gambrel roof typical of the style. Adolf and Lucy Richter built this home as they developed this portion of Third Avenue and sold it to Imogene and James Melville. James was the manager of the Irrigated Lands Company. They sold the home in 1908 to Alice E. Houghton, who practiced medicine from 1905 until 1955.'],
    ['907 Third Avenue',1906,'Victorian Eclectic','','Adolf and Lucy Richter','Adolf and Lucy Richter',76.855,13.215,'S',2,0,4,0,64,1,'This two-story, late-Victorian home was built during the transition from Victorian to Craftsman style. The front gable has classic returns and wood siding. The front porch has Doric columns and an unusual mansard roof. Adolf and Lucy Richter developed a large portion of this section of the Avenues. The Richters rented out the property until 1915.'],
    ['927 Third Avenue',1906,'American Four Square','','Adolf and Lucy Richter','Sidney W. Nicholle',78.975,13.215,'S',2,0,2,0,16,1,'This two-story, brick Four Square type home has a full-width front porch. The porch was restored to the home after 2000. This home may have been designed by noted Salt Lake City architect David C. Dart for developers Lucy and Adolf and Lucy Richter. The Richters developed numerous properties in this portion of the Avenues. Upon its completion, they sold the property to Sidney W. Nicholle, an employee of the Mine and Smelting Supply Company.'],
    ['923 Third Avenue',1906,'Bungalow','David C. Dart','Adolf and Lucy Richter','Joseph W. and Isabel Gates',78.445,13.215,'S',1,0,0,0,8,1,'This home has a large, gabled front dormer and a front porch with tapered columns. The residence is an early example of the Bungalow style in the Avenues. This home was designed by noted architect David C. Dart for developers Lucy and Adolf and Lucy Richter. The Richters developed numerous properties in this portion of the Avenues. Joseph W. and Isabel Gates rented the home until 1911 when they became the owners.'],
    ['918 Third Avenue',1907,'American Four Square','','','Benjamin and Elizabeth Snyder',77.452,11.535,'N',2,0,2,0,0,1,'This two-story, Four Square type home is representative of a popular home style found across the United States in the early twentieth century. The wide front porch has Doric columns. Benjamin and Elizabeth Snyder pur chased the home upon its completion in 1907. He worked for the Consolidated Wagon and Machinery Company for fifty years, ultimately becoming foreman of the company. In 1934 Bryan E. Blackwell purchased the home.'],
    ['986 Third Avenue',1891,'Victorian Eclectic','','','Edward D. Woodruff',83.149,11.535,'N',2,0,1,0,4,1,'This large, well-preserved, brick Victorian home has gable roofs with patterned wood-shingle siding in the gables. There is a wooden, two-story wraparound porch, a one-story brick bay window on the east, and a third-floor enclosed porch on the west. Edward D. Woodruff came to Salt Lake City in 1890 and moved into this home the following year. He was a former physician, part owner of the Troy Laundry Company, and president of the Salt Lake Savings and Trust Company. In 1906 the home was sold to Peter A. and Martha J. Dronbay.'],
    ['983 Third Avenue',1904,'American Four Square','','','Lafayette Hanchett',83.083,13.215,'S',2,0,2,0,0,1,'This Avenues mansion can best be described as a large American Four Square. It has a hip roof with exposed rafters. The front porch and southwest second-story balcony were enclosed for many years. The home was built for Lafayette Hanchett, who came to Utah in 1904 to manage the Boston Consolidated Mining Company. In 1910 he began his involvement in the power industry, eventually serving as president and chairman of the Utah Power and Light Company.'],
    ['967 Third Avenue',1891,'Queen Anne','','Frank A. Grant','Joseph P. Bache',81.839,13.215,'S',2.5,6,2,1,0,1,'This two-and-one-half-story, Queen Anne style home features a southwest corner tower with a high hip roof. The front gable and top walls of the tower have wood-shingle siding. The home was built by Frank A. Grant, who developed this block face. He sold the home upon completion to Joseph P. Bache for $4,300. Bache was the Utah territorial librarian and clerk of the Utah Supreme Court.'],
    ['1014 Third Avenue',1898,'Victorian Eclectic','John M. Anderson','John G. Anderson','Francis M. Lyman',85.97,11.535,'N',2,0,2,0,0,1,'This two-story brick Victorian home has a hip roof and projecting front bay. There is a corbelled belt course separating the first and second stories. The home\'s front porch was recently rebuilt. Francis M. Lyman, a member of the LDS Church\'s Council of the Twelve Apostles, purchased this home from the builder, John G. Anderson. Lyman was a prominent political and church leader in central Utah before moving to Salt Lake City in the 1880s.'],
    ['1010 Third Avenue',1898,'Victorian Eclectic','John M. Anderson','John G. Anderson','William H. Needham',85.44,11.535,'N',2,0,1,0,0,1,'This two-story brick Victorian home has shingle-faced gables. There is a small, one-story front porch with Doric columns. This home is similar to 1006 and 1014 Third Avenue. All the homes were built by John G. Anderson. William H. Needham was the first resident owner of this property.'],
    ['1006 Third Avenue',1898,'Victorian Eclectic','John M. Anderson','John G. Anderson','William H. Tibbals',84.655,11.535,'N',2,0,1,0,0,1,'This two-story Victorian home has a one-story front porch with wooden Doric columns. Beneath the front gable is a three-sided bay and beneath the west gable is a curved bay. This home is similar to 1010 and 1014 Third Avenue. All three homes were built by John G. Anderson. This home\'s first resident owner was William H. Tibbals.'],
    ['1084 Third Avenue',1898,'Victorian Eclectic','','Frank A. Grant','Frank A. Grant',91.145,11.535,'N',1,0,2,0,0,1,'This Victorian home has a hip roof and a three-sided, hip-roofed front bay. The bungalow-style front porch replaced the original porch around 1915. Frank A. Grant built this home along with 1083, 1087, and 1088 Third Avenue. He lived at 1103 Third Avenue. Charles Felt became the first resident owner in 1900.'],
    ['1059 Third Avenue',1895,'Queen Anne','','','Arthur O. Clark',89.173,13.215,'S',1,0,1,2,0,1,'This home is an excellent example of a Queen Anne Victorian cottage. The home has a small tower with a domical roof and original metal finial. Fish-scale-patterned wood siding covers the tower and gables. The gables have ornate fascia and bracketed returns. This home was built for Arthur O. Clark, the principal at Salt Lake City High School.'],
    ['1018 Third Avenue',1903,'Victorian Eclectic','','','John G. Klink',86.5,11.535,'N',2,0,1,0,8,1,'This two-story Victorian house has a hip-roofed front dormer window. Upper walls have wood-shingle siding above a brick first story. The front porch roof is a sweeping extension of the main roof and is supported with wooden Doric columns. The first resident owner of this property was John G. Klink, co-owner of the F. E. Schoppe and Company hardware store. Following his death in the 1920s, the M. H. Walker Realty Company purchased the home and maintained it as a rental property.'],
    ['1105 Third Avenue',1894,'Queen Anne','','','William R. and Anna Hutchinson',93.566,13.215,'S',1.5,0,1,1,0,1,'This Queen Anne Victorian home has a small southwest corner tower with a pyramidal roof flared out at the eaves. The second story walls are covered in patterned wood shingles. The home was built for William and Anna Hutchinson. Hutchinson was a lawyer in Salt Lake City and an active local member of the Republican Party and Presbyterian Church. William Hutchinson died in 1934 and Anna continued to live in the home until 1939.'],
    ['1103 Third Avenue',1893,'Victorian Eclectic','','Frank A. Grant','Frank A. Grant',93.036,13.215,'S',1.5,0,1,0,0,1,'This Victorian home has a cross-gable roof. An indented porch wraps around the side of the home. Recent exterior restoration includes the replacement of mid-century metal posts and the removal of metal awnings. The home was built for prominent real estate developer Frank A. Grant, who lived at this property until 1900. Grant built several homes in this part of the Avenues.'],
    ['1088 Third Avenue',1895,'Victorian Eclectic','','Frank A. Grant','Frank A. Grant',91.675,11.535,'N',2,0,2,0,0,1,'This two-story brick Victorian home has a hip roof and projecting north gable. The broad front porch with brick piers is more typical of Bungalow style. It most likely replaced the original porch around 1915. Frank A. Grant built this home along with 1083, 1087, and 1084 Third Avenue. He lived at 1103 Third Avenue.'],
    ['1124 Third Avenue',1897,'Victorian Eclectic','','Avery W. J. Timms','Alfred H. Ensign',94.476,11.535,'N',1,0,1,0,0,1,'This one-story Victorian cottage exhibits excellent exterior detailing. The home is simi lar to 1128 Third Avenue. Both homes were built by the same developer. For most of the second half of the twentieth century, the two homes were covered in aluminum siding. In the late 1990s the removal of the siding revealed the original detailing.'],
    ['1115 Third Avenue',1892,'Victorian Eclectic','','','Emmett G. Hunt',94.626,13.215,'S',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home has been stripped of much of its original detailing. The home is similar to the elabo rately decorated 1111 Third Avenue. The two homes, along with 167 N Street, were most likely built by the same developer. Emmett G. Hunt, the pastor of the Lib erty Park Methodist Episcopal Church, was the first owner of this property. He maintained it as a rental property until 1901 when James G. Buswell became the first resident owner.'],
    ['1111 Third Avenue',1894,'Victorian Eclectic','','','Harry C. Burnett',94.096,13.215,'S',1.5,6,1,0,0,1,'This well-preserved, ornate, one-and-one-half-story Victorian home retains its elabo rate woodwork. The front gable has curved bargeboards, curved wood trim in the peak, and latticework. Below the cornice is a wide band of patterned, wood-shingle siding and additional lattice framing. The first floor is covered in shiplap siding. Harry C. Burnett, Salt Lake City general agent for the Atchison, Topeka, and Santa Fe Railroad, was the first resident of this home.'],
    ['1156 Third Avenue',1906,'Victorian Eclectic','','Peterson Real Estate Company','Edwin C. Penrose',97.357,11.535,'N',1,6,1,0,0,1,'This one-story Victorian cottage is similar to many pattern-book homes in the Avenues. The front gable has wood-shingle siding and rests on a segmental bay. The front porch has Doric columns. This home, along with 1152, 1160, and 1164 Third Avenue, were built by the Peter son Real Estate Company speculatively and sold upon completion. Edwin C. Penrose, a well-known reporter for the Deseret News , purchased the completed home in 1906.'],
    ['1153 Third Avenue',1910,'Dutch Colonial Revival','','','Larett\'s. Wilson',96.964,13.215,'S',1.5,0,3,0,0,1,'This home has a cross-gambrel roof typical of the Dutch Colonial Revival style. The first story is covered in brick. The front porch was enclosed for much of the twentieth century. There is a large addition off the rear of the house dating to the 1950s. Larett\'s.'],
    ['1129 Third Avenue',1904,'Victorian Eclectic','','Abner F. Callison','Edward W. Delano',95.156,13.215,'S',1,0,1,0,0,1,'This one-story cottage was built at the end of the Victorian period in the Avenues. The house is similar to 1133 Third Avenue and built by the same developer. Abner F. Callison built this home and 1133 Third Avenue as investments. Upon completion he sold the home to Edward W. Delano, a salesman for the A. H. Boxrud Company. In 1918 Stephen\'s.'],
    ['1177 Third Avenue',1920,'Prairie Bungalow','','Samuel Campbell','Charles T. Worley',99.06,13.215,'S',1,0,2,0,0,1,'This one-story bungalow is a common Prairiestyle design found throughout Utah. It features a dominating hip roof and wide porch supported by paired brick columns. This home and 1171 Third Avenue were built by Samuel Campbell as speculative properties. Upon completion, the house was purchased by Charles T. Worley, the manager of the Standard Fuel Company and later president of the MacLean Coal Company. Hector R. Sindait, a travel agent for the Milwaukee Road Railroad, purchased the home in 1925.'],
    ['1169 Third Avenue',1922,'Prairie Bungalow','','John F. Miller','Fred M. and Grace M. Francis',98.411,13.215,'S',1,0,2,0,0,1,'This one-story bungalow is typical of the Prairie-style design found throughout Utah. There is a dominating hip roof and full-width porch. This home was built by John F. Miller as a speculative property. Fred and Grace Francis purchased the house for $5,750 in 1922. Francis was an accountant for the Continental Oil Company.'],
    ['1165 Third Avenue',1910,'American Four Square','','','Theodore A. Bussman',97.881,13.215,'S',2,0,2,0,0,1,'This is a good example of a two-story, American Four Square type home. The second story has three-part bowed windows set into the walls. The front porch has large, square, wood-paneled columns. Theodore A. Bussman, a carpenter, built this home for himself and lived in it until 1918. Harry Coombs then owned the property until 1940.'],
    ['1225 Third Avenue',1910,'Craftsman Bungalow','','','Eugene Walter Baysinger',102.792,13.215,'S',1,0,2,0,0,1,'This is a one-story Craftsman-style bungalow. The home has a hip roof with exposed rafter tails. The full-width front porch is supported by brick columns. This small bungalow was built for Eugene Walter Baysinger, who was the deputy Salt Lake City auditor. Vera I. Felt purchased the property in 1918.'],
    ['1218 Third Avenue',1909,'Bungalow','W. J. Cannonville','William M. Kronner','James E. and Fannie M. Woodard',102.53,11.535,'N',1.5,0,0,0,0,1,'This one-and-one-half-story home is a bungalow with some Victorian design elements. By 1909, most bungalows were being built in the Craftsman style. Thus, this home may be one of the last homes built in the Avenues with Victorian details. William M. Kronner built this home for James and Fannie Woodward. Kronner built his own home a block away.'],
    ['1203 Third Avenue',1908,'Craftsman','Alberto O. Treganza and Walter E.','','',101.351,13.215,'S',1.5,0,1,0,4,1,'Ware original owner: Wiggo F. Jensen This is a large, shingle-sided home with Craftsman detailing. There are brackets un der the eaves. On the west side of the house is a porte cochere with wood-paneled columns and a sleeping porch above. This home was designed by the prominent architectural firm of Treganza and Ware and built for Wiggo F. Jensen, founder of the Jensen Creamery Company and the Mutual Creamery. He was the Utah State Food Administrator during World War I. Gibon A. Marr purchased the property in 1924.'],
    ['184 Fourth Avenue',1913,'Prairie Style','Walter Ware and Alberto Treganza','','Alexander R. Irvine',16.599,15.66,'N',1.5,4,2,0,0,1,'This is a brick Prairie-style home. The stucco found on the second floor creates a horizontal band around the building and is typical of this style. The enclosed east porch was originally open. This home was built for Dr. Alexander R. Irvine for seven thousand dollars.'],
    ['181 Fourth Avenue',1902,'Classical Revival','','','Matthew and Rose Noall',16.697,17.34,'S',1.5,5,1,0,0,1,'This sandstone-and-brick house has neoclassical features such as the portico, symmetrical fenestration on the facade, and cornices. The front porch was extended in 1912 and a second tier was added. The corners of the home are rounded and extend out from the main frame. The rear barn was constructed in 1903. This home was built by Matthew and Rose Noall.'],
    ['175 Fourth Avenue',1909,'Craftsman/American Four Square','Joseph Don Carlos Young and Don','','',16.167,17.34,'S',2,0,2,0,0,1,'Carlos Young original owner: Alonzo and Mary Young This is a two-story, Four Square type home with Craftsman detailing. The rafter ends are left exposed and treated as decoration. The front porch has paired wooden square columns set on brick posts. The east side of the house has a bay window and a brick, arched stair window. The home was designed by Joseph Don Carlos Young and his son, Don Carlos Young.'],
    ['211 Fourth Avenue',1919,'Prairie Bungalow','','J. E. Roberts','Nathaniel Wolfe',19.78,17.34,'S',1,0,2,0,0,1,'The low hip roof, broad eaves, and band of casement windows on this one-story bungalow are characteristic of the Prairie style. Prominent merchant Nathaniel Wolfe purchased this home upon completion. He was president of the Utah Surplus Army Goods Store at the time. He had also established the Wolfe Grand Leader Store and N. Wolfe and Company. In 1926 O. Fredrick and Agnes Hansen purchased the home.'],
    ['207 Fourth Avenue',1909,'Classical Revival','','','Peter and Frank Evans',19.25,17.34,'S',2,4,1,0,16,1,'The design of this two-story duplex is rare for Salt Lake City. The two front corners of the home are rounded. The symmetrical brick-and-stucco facade is divided horizontally by continuous bands of sandstone. Attorneys Peter and Frank Evans pur chased two adjoining lots in 1907. Their intent was to build two homes, but neighbors prevented the construction of the second home.'],
    ['203 Fourth Avenue',1909,'Craftsman Bungalow','','','Roscoe M. and Molly\'s. Breeden',18.72,17.34,'S',1,0,0,0,0,1,'This excellent example of a Craftsman bungalow is clad in wood shingles. The front porch is supported by large wooden posts. Exposed rafter tails and brackets are typical of the style. This home replaced an earlier brick structure owned by the Schettler family, who had several homes on this block. Roscoe and Molly Breeden were the first residents of the bungalow.'],
    ['237 Fourth Avenue',1898,'Victorian Eclectic','','','Cornelius D. Schettler',21.536,17.34,'S',1.5,0,1,0,0,1,'The gable of this one-and-one-half-story Victorian home has a Palladian window and fish-scale, wood-shingle siding. The brick cottage was built for Cornelius D. Schettler. The Schettler family owned sev eral houses on this block. Schettler was a music teacher and prize-winning guitarist. His wife Florence Adler remained in the home after his death. ourth venue.'],
    ['223 Fourth Avenue',1911,'Prairie','C. B. Onderdonk','J. M. Silver','Horace B. and Rebecca Nibley Whitney',20.84,17.34,'S',1.5,0,2,0,0,1,'The low hip roof and broad eaves of this home are typical of the Prairie style. The wide, first-story front porch has rusticated brick columns and a dentiled wooden cornice. Stone walls from the Cobble Knoll development run along the street. The home, designed by C. B. Onderdonk, replaced an earlier adobe brick structure oc cupied by Elizabeth Perry Schettler, one of the wives of Bernard H. Schettler. Horace and Rebecca Whitney had the home built.'],
    ['219 Fourth Avenue',1910,'Craftsman Bungalow','W. J. Cannonville','Eardley and Ball','Hugh W. Dougall',20.31,17.34,'S',1.5,0,0,0,9,1,'This one-and-one-half-story bungalow has a large dormer and recessed front porch supported by paneled wood columns. Rafter tails and brackets are left exposed as is typ ical of the Craftsman style. The cobblestone wall along the street and stairs was part of the Cobble Knoll development. This home was designed by W. J. Cannonville and built by the firm of Eardley and Ball for Hugh W. Dougall, an instructor at the Utah Conservatory of Music. After 1919 the Laker family maintained the property as a rental unit.'],
    ['303 Fourth Avenue',1890,'Victorian Eclectic','','','Henry E. Phelps',26.905,17.34,'S',1.5,4,1,0,0,1,'This tall Victorian home has been stripped of much of its original details. The front porch, scalloped window trim, and stucco finish are not original. The home was built for Henry E. Phelps, a blacksmith, merchant, and employee of the LDS Church Historian\'s office. In 1895 the Phelps family lost the property in a tax sale. Brigham\'s.'],
    ['271 Fourth Avenue',1891,'Victorian Eclectic','','','William G. Romney',24.351,17.34,'S',1.5,0,1,0,0,1,'A prominent front bay window with a dentiled cornice characterizes this hip-roofed Victorian home. The front porch is supported by Doric columns. The home was built for William and Carrie Romney. Romney had spent part of his youth in a polygamy colony in Mexico. A printer by trade, Mr.'],
    ['253 Fourth Avenue',1908,'Dutch Colonial Revival','David C. Dart','','Sarah E. Karrick',22.845,17.34,'S',1.5,0,3,0,0,1,'The gambrel roof of this home is typical of the Dutch Colonial Revival style. The enclosed addition on top of the porch is not original to the home. The porch posts have been recently restored, replacing 1950s iron posts. This home was designed by noted architect David C. Dart. Thomas and Mary Shannon were the first residents of this home.'],
    ['369 Fourth Avenue',1899,'American Four Square','','B. E. Smith','Joseph C. and Jane Bennett Sharp',32.274,17.34,'S',2,0,2,0,0,1,'The large, one-story front porch dominates the facade of this American Four Square type home. The home incorporates an earlier Victorian cottage. Jane Bennett Sharp received the lot from her father, Richard Bennett, in 1899. She and her husband, Joseph Sharp, had a Victorian home similar to 371 Fourth Avenue built by B. E. Smith that year. They expanded the residence to its present size in 1912.'],
    ['329 Fourth Avenue',1904,'Victorian Eclectic','','','Sidney and Maude Reynolds',29.268,17.34,'S',1,6,1,0,0,1,'This Victorian cottage has a central block with a projecting front bay. The gables are covered in wood-shingle siding. This house was built on a portion of land acquired in the land grants of 1866 by Sidney Reynolds\'s father, George, who was a secretary to Brigham Young. Sidney and Maude Reynolds lived in this home for nearly thirty years. They were prominent in local politics, and Sidney served as Salt Lake County sheriff. ourth venue.'],
    ['319 Fourth Avenue',1897,'Victorian Eclectic','','J. O. Taft','Nancy Williams',28.738,17.34,'S',1.5,0,1,0,0,1,'This home is more elaborately decorated than typical Avenues Victorians. There is a pedimented front gable with wood-shingle siding and a cornice with modillion brackets under the broad eaves. Beneath the ga ble is a recessed second-story window above a first-story brick segmental bay window. The pedimented front porch has triplicate turned columns of a unique shape. Nancy Williams, the widow of Moses Williams, had this home built as a rental property.'],
    ['385-389 Fourth Avenue',1910,'Craftsman Bungalow','T. Hirst','E. M. Mauer','John J. Hicks',33.923,17.34,'S',1,0,0,0,64,1,'This is a multifamily structure built in the Craftsman Bungalow style. The broad gable roof is supported by brackets on the front gable end. Rafter ends are left exposed for decorative effect. The front porches have paired wood columns on brick posts. The building was covered in asbestos shingles in the 1950s.'],
    ['381 Fourth Avenue',1898,'Victorian Eclectic','','','Hanna\'s. Capish',33.393,17.34,'S',1,0,1,0,0,1,'This brick Victorian home has detailed woodwork and brickwork. The front gable has diamond-shaped, wood-shingle siding. The front porch has octagonal wood columns, brackets with scroll-sawn decoration, and a wood-shingled railing wall. Capish moved into this home from Salina, Utah, and lived there with her three children. She was a leader of the Women\'s Suffrage movement in Utah, serving as a Suffrage delegate from Utah at both national and international conventions.'],
    ['371 Fourth Avenue',1902,'Victorian Eclectic','','','Richard and Maria F. Bennett',32.863,17.34,'S',1,0,1,0,0,1,'The complex roof massing of this Victorian cottage is typical of the Queen Anne style. Scroll-sawn brackets support the front gable. The curved front porch is supported by Doric wood columns. This was the second home built on this lot for Richard and Maria F. Bennett. Rich ard was an engineer for the Taylor, Romney, and Armstrong Company.'],
    ['422-426 Fourth Avenue',1901,'Victorian Eclectic','','George T. Luff','George T. Luff',36.994,15.66,'N',1.5,0,1,0,64,1,'This Victorian apartment block has minimal detailing except for the dentiled cornice and square porch columns. George T. Luff built this apartment block for three thousand dollars in 1901. It is an early example of the transition to multifamily housing in the Avenues. Luff was a prominent late-nineteenth-century contrac tor in Salt Lake City. ourth venue.'],
    ['414-416 Fourth Avenue',1902,'Victorian Eclectic','','','Ernest A. Lambourne',36.464,15.66,'N',1.5,0,1,0,16,1,'The irregular roof massing of this Victorian home shows the influence of the Queen Anne style. The home also features an oval entry window and square front porch columns. Ernest A. Lambourne owned a floral shop when he became the first owner of this home. He also worked nights as a doorkeeper at the Salt Lake Theater. He and his wife, Belle, lived here until 1907.'],
    ['413 Fourth Avenue',1889,'Victorian Eclectic','','','Albert W. Felt',36.006,17.34,'S',1,0,1,0,16,1,'This Victorian cottage has a front porch supported by turned-wood columns. Portions of this structure may have been built as early as the mid-1870s. The residence was remodeled in 1889 by Albert W. Felt, a traveling salesman and then a manufacturing agent for M. D. Wells and Company, which produced and sold shoes. Felt remained in the home until 1903 when he moved to 113 Second Avenue. Theron J. and Josephine Smith purchased the property that year.'],
    ['457 Fourth Avenue',1894,'Vernacular','','','Harriet Belle',39.542,17.34,'S',1,4,0,0,0,1,'This vernacular cottage in adobe covered in stucco features the popular L-shaped floor plan. A serious fire in 1977 nearly destroyed the home. The front porch is a late 1970s addition. Harriet Belle was the widow of Millard P. Belle when this home was built. She was one of many widowed women living in the Avenues in the late nineteenth century.'],
    ['435 Fourth Avenue',1904,'Victorian Eclectic','','','William Broadbent',37.715,17.34,'S',1.5,6,1,0,0,1,'This is a Victorian home of pattern-book design. The front porch is supported by wooden Doric columns, and there is a diamond-shaped window next to the front door. The gables are faced with wood-shingle siding. This home is nearly identical to 437 Fourth Avenue and was built by the same developer. William and Florence Broadbent purchased the home upon completion.'],
    ['423-425 Fourth Avenue',1884,'Vernacular/Mission','','','William Willes',37.185,17.34,'S',1,4,0,0,0,1,'This is a one-story vernacular cottage combined with a commercial structure nearer to the street. The storefront was most likely re modeled into a Mission style in the 1920s. William and Elizabeth Willes had the cot tage built about 1884. The store was added possibly in 1887 and operated by the Willes family as the W. and E. Willes Grocery Store. After 1899 the operators and owners of the store changed numerous times.'],
    ['522 Fourth Avenue',1901,'Victorian Eclectic','','','Alfred A. Isom',44.911,15.66,'N',2,6,1,0,0,1,'This two-story Victorian home\'s gable faces the street and is covered in diamondshaped, wood-shingle siding. The balance of the home was covered in asbestos shingles in the 1950s which have since been removed. This home is similar to 524 Fourth Avenue. Alfred A. Isom and members of his family worked for the Salt Lake Mattress and Manufacturing C ompany. He lived at 177 H Street before he moved to this house in about 1904.'],
    ['501 Fourth Avenue',1889,'Victorian Eclectic','','','Mary J. and Brigham Young Hampton',43.601,17.34,'S',1.5,0,1,0,0,1,'A wooden cornice runs under the eaves with returns and bargeboards in the front ga ble of this home. Projecting drip molding is found around the windows. There is a one-story, segmental front bay window. This home was built for Mary J. and Brigham Young Hampton. Hampton served the LDS Church as a detective in vestigating federal officials for sexual corruption in an effort to counter their antipolygamy activities.'],
    ['467 Fourth Avenue',1924,'Prairie Bungalow','','Thomas L. Newton','Henry T. McEwen',40.458,17.34,'S',1,0,2,0,0,1,'This brick bungalow is a common design found throughout Utah. The low hip roof and overall profile of the home show the influence of the Prairie style of architecture. Thomas L. Newton built several homes in the Avenues in the early 1920s. Henry T. McEwen purchased this property upon completion and lived here until he retired in 1932. He had lived next door at 473 Fourth Avenue.'],
    ['675 Fourth Avenue',1885,'Victorian Eclectic','','','Vashni H. Pease',57.482,17.34,'S',1,0,1,0,0,1,'This Victorian home was built in two stages between 1885 and 1889. The home has a pro jecting front bay, and patterned wood siding covers the front of the gable. The Bungalow-style front porch was added around 1915. The rear section of the home was built in 1885 for Vashni H. Pease. Pease had been a postal carrier over numerous stage coach routes around the West.'],
    ['560 Fourth Avenue',1902,'Victorian Eclectic','','','Vashni H. Pease',48.577,15.66,'N',1,0,2,0,0,1,'This one-story Victorian home has a hip roof and a square, projecting front bay. The front porch of the home has been enclosed. This is one of several homes built for Vashni H. Pease in the Avenues. Pease had been a mail carrier over stagecoach routes throughout the West. He held this home as a rental property until 1914, when it was purchased by Oliver M. Holding, a prominent resort director in Utah.'],
    ['531 Fourth Avenue',1890,'Queen Anne','','','Joseph Johnson',45.762,17.34,'S',2.5,0,1,4,0,1,'Although this two-and-one-half-story brick home is similar to other large Avenues residences built during the period, it is distinguished by fine detailing. There are brick dentil ornaments on the octagonal corner tower. Eastlake molding decorates the corners of the main gable and the pediment over the porch. A decorative panel on the second floor is surrounded by brick laid on edge. Joseph Johnson, who had recently moved to Salt Lake City from Logan with his wife, Emma Cope, built this house next to his brother-in-law\'s home at 535 Fourth Avenue.'],
    ['763 Fourth Avenue',1907,'Victorian Eclectic','','Salt Lake Security and Trust Company','Jessie G. Smith',64.881,17.34,'S',1,0,1,0,0,1,'This cottage was built at the end of the Victorian design period in the Avenues. Just one year later, most homes built in the area were Craftsman bungalows. The porch is supported by Doric wood columns. Jessie G. Smith purchased this home from the Salt Lake Security and Trust Company upon completion. He maintained the home as a rental property until 1925.'],
    ['758 Fourth Avenue',1921,'Prairie Bungalow','','Edward A. Johnston','Edward A. and Jane I. Welch',64.554,15.66,'N',1,0,2,0,0,1,'This hip-roofed brick bungalow is a common design found throughout Utah. The Prairie style was prevalent from 1910 to 1925. Developer Edward A. Johnston built this home along with 754, 764, and 768 Fourth Avenue. Edward and Jane Welch purchased the property upon completion. Welch was a long-time employee of the Denver and Rio Grande Western Railroad.'],
    ['715 Fourth Avenue',1891,'Prairie/American Four Square','','','Cornelius West',61.018,17.34,'S',2,4,2,0,0,1,'The broad projecting eaves, low hip roof, and horizontal banding are characteristics of the Prairie style of architecture. The home\'s exterior is covered in stucco. A wooden belt course separates the smooth and rough surfaces. Cornelius West built a Victorian home on this site in 1891. Around 1909 the original home was either heavily remodeled in the Prairie style or demolished.'],
    ['777 Fourth Avenue',1908,'Bungalow','','Salt Lake Security and Trust Company','Charles V. Worthington',66.395,17.34,'S',1,0,2,0,8,1,'This is a one-story bungalow with a hip roof and front center dormer. Most of the front porch has been enclosed. The Salt Lake Security and Trust Company built numerous homes in the Avenues, including nearly all the homes on this block face. Charles V. Worthington purchased the home upon completion. Worthington had been a political cartoonist for the Chicago Tribune and Salt Lake Tribune.'],
    ['768 Fourth Avenue',1921,'Prairie Bungalow','','Edward A. Johnston','Thomas and Anastasia Vaughan',65.614,15.66,'N',1,0,2,0,0,1,'This brick bungalow is a common design built throughout Utah between 1910 and 1925. Developer Edward A. Johnston built this home along with 754, 758, and 764 Fourth Avenue. Upon completion this home was purchased by Thomas Vaughan, who was the superintendent of the Catholic Church\'s Mount Cavalry Cemetery for fifty-two years. He was an active member of the Cathedral of the Madeleine. Two of his sons became Catholic priests.'],
    ['764 Fourth Avenue',1921,'Prairie Bungalow','','Edward A. Johnston','Orson F. Whitney',65.084,15.66,'N',1,0,2,0,0,1,'This hip-roofed brick bungalow is a common design found throughout Utah. These homes were built between 1910 and 1925. Angled iron posts added in the 1960s support the center of the porch. Developer Edward A. Johnston built this home along with 754, 758, and 768 Fourth Avenue. Orson F. Whitney purchased the property upon completion.'],
    ['816-818 Fourth Avenue',1905,'Victorian Eclectic/Commercial','','','Joseph J. Paul',69.399,15.66,'N',2,0,5,0,32,1,'This two-story Victorian home has a commercial-style, one-story east wing. The home has a gable roof with returns and a Palla dian-style window in the front gable. The exterior of the store and home have been altered from their original condition. Joseph J. and Sarah Ann Paul lived in the residence and operated a grocery store at this location starting in 1905. Paul was also a contracting carpenter and active leader of the LDS Twenty-seventh Ward.'],
    ['803 Fourth Avenue',1906,'Victorian Eclectic','','Angus McKellar','Walter Manning Williams',68.933,17.34,'S',1.5,0,2,0,0,1,'This is a rambling Victorian home on a corner lot. It has a truncated hip roof and projecting, gable-roofed bay on the west. The original front porch columns were replaced by iron posts and the home covered in asbestos shingles in the 1950s. In 1985 the porch was restored. The first resident owner was Walter Manning Williams, who owned a garden supply store in Salt Lake City named Vogelers Inc.'],
    ['779 Fourth Avenue',1910,'American Four Square','','','James C. and Jennie W. Climo',66.925,17.34,'S',2,0,2,0,8,1,'This brick, two-story, Four Square type home has a hip roof and front center dormer. The corners of the home have quoinlike decoration. The front porch is supported by brick corner columns and wood Doric columns. This home was built for James and Jennie Climo. Climo was the director of the Meteor Electric Company.'],
    ['837 Fourth Avenue',1909,'American Four Square','Edward N. Liljenberg and Emil Maeser','National Real Estate Investment','',71.042,17.34,'S',2,0,2,0,0,1,'Company original owner: William T. Atkin This is a two-story, brick American Four Square. The porch is supported by paired Doric columns, and its original iron balustrade remains. The interior of the home maintains much of its original character. William T. Atkin, owner of the National Real Estate Investment Company, built this home designed by Emil Maeser and Edward N. Liljenberg for himself. Between 1928 and 1937 the house was owned by Zion\'s Bank.'],
    ['833 Fourth Avenue',1909,'Bungalow','Edward N. Liljenberg and Emil Maeser','National Real Estate Investment','',70.512,17.34,'S',1.5,0,0,0,0,1,'Company and Emil Maeser original owner: William T. Atkin This is a one-and-one-half-story, hip-roofed bungalow. The front porch is supported by brick columns, and there is a large addition on the rear of the home. The National Real Estate Investment Company built this home designed by Emil Maeser and Edward N. Liljenberg. The firm also built 825, 829, and 837 Fourth Avenue. William T. Atkin, manager of the firm, owned the home as a rental property until 1917.'],
    ['825 Fourth Avenue',1909,'Bungalow','N. Edward Liljenberg and Emil Maesar','National Real Estate Investment','',69.726,17.34,'S',1,0,0,0,8,1,'Company original owner: John N. and Dora A. Taggart This is a rather plain, one-story, hip-roof bungalow with front center dormer. The original front window has been replaced by a picture window. The National Real Estate Investment Company built this home as well as 829, 833, and 837 Fourth Avenue, and all four homes were designed by N. Edward Liljenberg and Emil Maeser. John N. and Dora A. Taggart purchased the property from the company in 1912. Taggart, a professional piano tuner, was often called upon when a major artist appeared in Salt Lake City.'],
    ['1128 Fourth Avenue',1898,'Victorian Eclectic','','','Hames Maxwell',94.935,15.66,'N',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home has a tall gable roof. The original shingles on the gable have been covered in siding. A shed roof covers the front porch. Hames Maxwell, the first owner of this property, came to Utah as part of the first group of Mormon converts to travel entirely by rail to the state. He was employed as a brick maker and was awarded a prize at the 1894 World\'s Fair in Chicago for making the world\'s best red brick.'],
    ['976 Fourth Avenue',1934,'Commercial','','','Spiker Tile and Pottery Company',82.232,15.66,'N',2,0,5,0,32,1,'The front facade of this two-story commercial building is covered with brick and tile. The large center window has replaced the original sliding door. This structure was built for the Spiker Tile and Pottery Company. Owned by John E. Spiker, the company operated at this address as a leading tile producer in the state until 1945. Bronze Craft Memorial Company, maker of graveyard plaques, moved into the building at that time.'],
    ['870 Fourth Avenue',1891,'Victorian Eclectic','','','John D. and Julia Ford',73.458,15.66,'N',1.5,0,1,0,0,1,'This Victorian home was built in several stages starting in 1891. A smaller front bay and gable covers the east facade of the home. The front porch is supported by Doric wood columns. The home was built for John D. and Julia Ford, who would maintain ownership until 1950. Ford was a long-term employee of the Deseret News . He worked for the paper from the time he was eighteen until he was eighty-three years old.'],
    ['1212 Fourth Avenue',1903,'Victorian Eclectic','','Thomas J. Armstrong','Thomas J. Armstrong',101.875,15.66,'N',2,6,1,0,0,1,'This is a two-story, gable-roofed Victorian home. The gable is covered in wood-shingle siding. The original front porch columns have been replaced by iron posts. Contractor Thomas J. Armstrong built this home as an investment property. He rented out the house until 1907 when he sold it to Louis O. and Ida H. Dick.'],
    ['1203 Fourth Avenue',1903,'American Four Square','','William Kronner','William Kronner',101.22,17.34,'S',2,0,2,0,8,1,'This Four Square type home has a hip roof with a front center dormer. A one-story porch runs across the front of the home. The porch is supported by Doric columns and decorated with dentil molding. There is a small gable over the entrance to the porch. Contractor William Kronner built this home for himself.'],
    ['1202 Fourth Avenue',1908,'Bungalow','David C. Dart','Thomas J. Armstrong','Thomas J. Armstrong',101.155,15.66,'N',1.5,6,6,0,0,1,'This one-and-one-half-story bungalow also exhibits elements of Colonial Revival style. The steeply pitched gable roof is faced with wood-shingle siding. Doric columns support the front porch. Noted architect David C. Dart designed this home for builder Thomas J. Armstrong, who maintained the property as a rental unit until 1921. Christian N. and Mary L. Jensen purchased the home that year.'],
    ['1227 Fourth Avenue',1901,'Victorian Eclectic','','','Charles M. Freed',103.25,17.34,'S',1.5,6,1,0,0,1,'This Victorian home was most likely a patternbook design. The front gables have wood-shingle siding and returns. The origi nal wooden porch columns and balustrades have been replaced by iron posts. This home was built as a speculative rental property. The first owner, Charles M. Freed, was a prominent businessman and owner of the Freed Furniture and Carpet Company.'],
    ['225 Fifth Avenue',1902,'Victorian Eclectic','','','Simon Grieve',20.226,21.465,'S',1.5,6,1,0,0,1,'This Victorian home has a large gable roof that faces the street. The gable is covered in patterned wood-shingle siding. The first floor has a bay window on the front. The entrance is on the east side of the home. Simon Grieve was a carpenter and patternmaker for the Silver Brothers Iron Works Company when this home was built.'],
    ['216 Fifth Avenue',1907,'Victorian Eclectic','','','Ella\'s. Sears',19.702,19.785,'N',2,0,1,0,0,1,'This late Victorian home has a two-story gabled front bay. The front porch is supported by Doric wood columns. This was one of the last Victorian homes built in the Avenues before the Bungalow style became popular. Sears had this home built along with 214 and 218 Fifth Avenue as investment properties. Six other property owners held this home as a rental property until 1918 when Brigham Spencer Young Jr., a son of Brigham Young, purchased the home.'],
    ['207 Fifth Avenue',1913,'American Four Square','','','Robert R. Anderson',18.786,21.465,'S',2,0,2,0,0,1,'This is a large Four Square type home. Brick pattern work at the corners of the house resembles quoins. There are two wooden second-floor bay windows above the front porch. The porch has a wooden cornice with modillion brackets and square wooden columns. Robert R. Anderson was one of the original settlers on the north bench of Salt Lake City.'],
    ['363 Fifth Avenue',1899,'Victorian Eclectic','Edgar Druce','Edgar Druce','George W. Lambourne',31.805,21.465,'S',1,6,1,0,0,1,'This Victorian home has a projecting two-story front bay. The front gable has a lunette window, fish-scale wood-shingle siding, and a dentiled cornice. The Bungalow-style front porch was most likely added in the early 1920s. Architect Edgar Druce built this home for George W. Lambourne. Lambourne was active in mining and banking in Park City, holding positions as vice president of the Judge Mining and Smelting Company and vice president of the State Bank of Park City.'],
    ['335 Fifth Avenue',1888,'Queen Anne','','John Larsen','R. D. Winters',29.458,21.465,'S',1.5,0,1,1,0,1,'This mansion shows the influence of the Queen Anne style. The home has a pyramidal tower on the southeast corner. The exterior is covered with decorative brickwork and ornamental woodwork. The original Crager Iron Works fence runs along the perimeter of the property. The home\'s horse hitch also is found near Fifth Avenue.'],
    ['323 Fifth Avenue',1902,'Victorian Eclectic','David C. Dart','','Robert R. and Nettie Anderson',28.542,21.465,'S',1.5,0,1,0,16,1,'The upper walls of this home are covered in decorative wood-shingle siding while the first floor is brick. Corbelled drip molding is found around the first-floor windows. The porch was rebuilt with iron columns and concrete floor in the early 1970s. Turned porch columns have been recently added to replicate the original porch. Robert R. Anderson was a plumber when he took out a building permit to construct this home.'],
    ['379 Fifth Avenue',1874,'Vernacular','','','Henrietta Woolley Simmons',33.395,21.465,'S',1,0,0,0,0,1,'The symmetrical facade, gable roof, and brick exterior end chimneys of this small, one-story house are typical of the Vernacular design. The Georgian Revival front door frame is not original. The home\'s exterior has been recently restored. This house was built for Henrietta Sim mons by her father, Edwin D. Woolley, two years after the death of her husband, Joseph Marcellus Simmons. Her sister, Rachel, also one of Simmons\'s plural wives, lived next door at 385 Fifth Avenue.'],
    ['373 Fifth Avenue',1902,'Victorian Eclectic','','','George E. and Mary Ann Wareing',32.865,21.465,'S',1.5,6,1,0,8,1,'This Victorian home has an L-shaped floor plan. The front gable is faced with patterned wood-shingle siding. The roof has a hip-roofed dormer. The front porch columns have been replaced by iron posts. This home was built for George E. and Mary Ann Wareing.'],
    ['369 Fifth Avenue',1899,'Victorian Eclectic','Edgar Druce','Edgar Druce','Orson P. Arnold',32.335,21.465,'S',1.5,6,1,0,16,1,'This Victorian home has a projecting front bay. The front gable has a lunette window, fish-scale wood-shingle siding, and a dentiled cornice. The Craftsman-style front porch was added in the early 1920s. The glass-block window on the facade is not original to the home. Architect Edgar Druce built this home for Orson P. Arnold, superintendent of the Salt Lake City Railroad.'],
    ['475 Fifth Avenue',1905,'Victorian Eclectic','','George Paul','Frank J. Lucas',41.244,21.465,'S',1.5,6,1,0,0,1,'This one-and-one-half-story Victorian home is of pattern-book design. Both front gables have patterned wood-shingle siding. The home is similar to 473 Fifth Avenue which was built by the same developer. Frank J. Lucas was a grocer when he became this home\'s first owner. Eventually he would own a chain of twelve stores.'],
    ['453 Fifth Avenue',1921,'Prairie Bungalow','','T. A. Bussman','Marcellus Simmons Woolley',39.28,21.465,'S',1,4,2,0,0,1,'This home has a low hip roof, horizontal banding, and a brick exterior. Its Prairie design is typical of many bungalows built in Utah between 1910 and 1925. Marcellus Simmons Woolley took out a building permit for this home in 1921. Woolley was heavily involved in local government, serving on the Salt Lake County Commission, as chief deputy sheriff, and as a member of the Utah State Board of Education. He was also involved in real estate development.'],
    ['385 Fifth Avenue',1874,'Vernacular/Georgian Revival','','','Rachel Woolley Simmons',33.925,21.465,'S',1.5,7,0,0,0,1,'Covered in shiplap siding, this vernacular house runs five bays wide with double-hung windows framed by wide plain trim. Between 1898 and the 1930s, several different porches were added to the home. Originally the home appeared similar to the adjacent 379 Fifth Avenue. Since the original vernacular form was derived from eighteenth-century Georgian architecture, the remodeling shows the same style revived in a more elaborate form. Edwin D. Woolley built this home for his daughter Rachel two years after the death of her husband, Joseph M. Simmons.'],
    ['535 Fifth Avenue',1906,'Victorian Eclectic','','James G. McDonald','William G. Williams',46.292,21.465,'S',1.5,0,1,0,0,1,'This late Victorian home shows elements of the Shingle style on the second floor. There is a projecting front bay. The garage was added to the home in 1916. William G. Williams purchased this home after it was constructed by James G. McDonald. McDonald also built 531 Fifth Avenue.'],
    ['531 Fifth Avenue',1905,'Victorian Eclectic','','James G. McDonald','John\'s. and Nellie E. Gardner',45.762,21.465,'S',2,1,2,0,0,1,'This two-story Victorian home has a main hip roof and front gabled bay. The gable has wood-shingle siding while the main walls are yellow brick. A one-story front porch runs the length of the house. James G. McDonald built this home along with 535 Fifth Avenue and 271 H Street as investments. John and Nellie Gardner purchased the property upon completion.'],
    ['528 Fifth Avenue',1936,'Tudor Revival','','','Joseph A. and Anna Falsetti',45.5,19.785,'N',1,0,6,0,2,1,'This brick cottage was built in the Tudor Revival style popular in Utah neighborhoods between 1925 and 1940. The home has steep gables and is covered in dark red brick. The arched front door is also typical of this style. The main front window has been altered. Joseph A. and Anna Falsetti moved from 235 H Street into this cottage when it was completed and lived here until Anna\'s death in 1941.'],
    ['559 Fifth Avenue',1904,'Victorian Eclectic','','','Hyrum and Ida Nelson',48.445,21.465,'S',1.5,6,2,0,8,0.87,'The design of this Victorian home was most likely chosen from a pattern book. An enlarged dormer protrudes from the hip roof of the structure. There is a gabled, projecting front bay covered in wood-shingle siding. The front porch was removed in the 1960s. The dormer windows are not original to the home.'],
    ['557 Fifth Avenue',1913,'Prairie Bungalow','','Burt and Carlquist','Daniel C. and Lucille Coulham',47.95,21.465,'S',1,0,2,0,0,0.87,'This one-story brick bungalow with its low hipped roof is a design commonly found throughout Utah. Homes such as this were built between 1910 and 1925 in the state. Daniel and Lucille Coulham owned this home from the time it was built until 1953. The Coulham family lived in the residence until 1934 when they maintained it as a rental property. Coulham was employed as the manager of the insurance division of Burt and Carlquist, the real estate development company that built this home. ifth venue.'],
    ['553 Fifth Avenue',1913,'Craftsman Bungalow','','H. Henderson','Harold G. Reynolds',47.455,21.465,'S',1,4,0,0,1,0.87,'Cobblestone frames the main walls below the windows and supports the porch of this excellent one-story Craftsman bungalow. The gable has projecting eaves supported by large purlins. Harold G. Reynolds owned this house from the time of its construction until his death in 1940. Reynolds was active in LDS Church administration. As missionary secretary and transportation agent for the church, he was in charge of the transportation of the church\'s thirty thousand missionaries.'],
    ['573 Fifth Avenue',1899,'Dutch Colonial Revival','Edgar W. Druce','Edgar W. Druce','John K. Nicholson',49.435,21.465,'S',1.5,0,3,0,0,0.87,'This large home has gambrel roofs that are typical of Dutch Colonial Revival style. The wide front porch is supported by octagonal columns. The porch shelters a three-sided, brick bay window with a decorative glass transom. John K. Nicholson, a department manager at the ZCMI department store, lived in this home until 1903. The next resident owner, Michael Ryan, was employed by Salt Lake City as a carpenter.'],
    ['567 Fifth Avenue',1905,'American Four Square','Barber and Klatz','Asper Noall and Company','Joseph Johnson',48.94,21.465,'S',2,0,2,0,8,0.87,'This two-story, Four Square type home shows Colonial Revival influence in its decoration. It has a gabled front dormer with returns and a Palladian window. Corners of the structure are accented with brick quoins. The wide front porch is supported by Doric columns. The original owner, Joseph Johnson, was the manager of the accounting department of the Consolidated Wagon and Machine Company.'],
    ['566 Fifth Avenue',1924,'Bungalow','','H. J. McKean','Julia Ann and Rebecca Almond',48.512,19.785,'N',1,0,2,0,0,1,'This small bungalow has a hip roof, front casement windows, and a bracketed canopy over the entry. H. J. McKean built this home and 560 Fifth Avenue for the Ellerby Searle Company. Upon completion it was sold to Julia Ann Almond and her sister, Rebecca. Rebecca was a teacher at the McCune School of Music. They lived here for two years and then rented out the home.'],
    ['588 Fifth Avenue',1916,'Prairie Bungalow','','H. J. McKean','Thomas Parry Billings',50.28,19.785,'N',1,0,2,0,0,1,'The low hip roof, brick exterior, and heavy brick columns are characteristics of this bungalow with Prairie-style influences. Mining pioneer and executive Thomas Parry Billings had this home built for his family. Billings was instrumental in developing new methods of recovering copper in Bingham Canyon. He eventually became the general manager of the Bingham Copper Mines, and in 1952 he was appointed head of the lead and zinc department at the Department of the Interior. The Billings family lived in this home until 1950. ifth venue.'],
    ['587 Fifth Avenue',1905,'Victorian Eclectic','','Peter G. Hoffman','Peter G. Hoffman',50.425,21.465,'S',1.5,7,1,0,0,0.87,'Italianate influences can be seen in this home\'s boxed massing and bracketed cor nice. There is a curved, front bay window with stone sills. The porch has been partially enclosed. Peter G. Hoffman replaced an older adobe-and-frame home which his parents had owned with this structure. Hoffman was a contractor and had built several homes in the neighborhood.'],
    ['575 Fifth Avenue',1898,'Victorian Eclectic','','','Emanuel R. and Ada R. Lundquist',49.93,21.465,'S',1.5,0,1,0,16,0.87,'This one-and-one-half-story Victorian cottage has an attached commercial structure. The cottage features a main gable roof with a small gable over the front entry. Emanuel R. Lundquist operated a store from the commercial structure from 1898 until 1925. His wife, Ada, kept the store open until 1933. The Lundquist family lived in the attached home while owning the store.'],
    ['678 Fifth Avenue',1902,'Victorian Eclectic','','William G. McGinty','Lucian A. Ray',57.679,19.785,'N',1.5,6,1,0,0,1,'This one-and-one-half-story, gable-roofed Victorian home is most likely of patternbook design. The main gable and the gable over the front porch have wood-shingle siding. The original porch columns have been replaced by iron posts. The windows in the front gable have been altered. William G. McGinty built this home along with 674 and 680 Fifth Avenue.'],
    ['620 Fifth Avenue',1892,'Victorian Eclectic','','James Devine','James and Annie Devine',52.833,19.785,'N',1,0,1,0,8,1,'This is a decorated Victorian cottage with complex roof shapes that show the influence of the Queen Anne style. The dormers all have different ornate trim. In the 1960s an aluminum awning replaced the original ornate porch structure. The awning has been removed but the porch has not been rebuilt. James Devine built this home for his family.'],
    ['611 Fifth Avenue',1892,'Queen Anne','','','John and Caroline Flowers',52.244,21.465,'S',1.5,6,1,0,0,1,'This one-and-one-half-story Queen Anne home features a front gable with an arched opening. The gable is covered in fish-scale, wood-shingle siding. There is a pilaster-like decoration on the front corner of the structure. The front porch is supported by turned wood columns. This home was built for John and Caroline Flowers.'],
    ['753 Fifth Avenue',1907,'Craftsman Bungalow','','','Albert R. Burns',64.095,21.465,'S',1,0,0,0,0,1,'This is one of the first homes built in the Craftsman Bungalow style. The gable roof is supported by brackets. Square, tapered columns support the front porch. The home was built for Albert R. Barnes, a prominent lawyer in Salt Lake City. He served as Utah\'s attorney general from 1908 until 1917.'],
    ['711 Fifth Avenue',1893,'Victorian Eclectic','','J. L. Bicknell','Mathew H. and Amy W. Barnes',60.69,21.465,'S',1,0,1,0,0,1,'This Victorian home has an L-shaped floor plan. The front gable has patterned wood-shingle siding. The front porch has turned columns. W. C. Staines had J. L. Bicknell build this cottage for five hundred dollars. He sold the home to Mathew and Amy Barnes upon completion.'],
    ['704 Fifth Avenue',1890,'Victorian Eclectic','','','Emily Woodmansee',60.167,19.785,'N',1,7,1,0,0,1,'This simple, frame cottage is covered in shiplap siding with corner boards. There are plain Italianate wood pediments above the front windows. Emily Woodmansee had this house built in phases starting in 1890. Woodmansee, a renowned poet, held this as a rental property. After the home was enlarged in 1897 it was sold to Charles P. and Caroline R. Ringwood.'],
    ['775 Fifth Avenue',1893,'Victorian Eclectic','','','Edward Orson Howard',66.393,21.465,'S',2,0,1,0,0,1,'This two-story Victorian home\'s facade is dominated by a Bungalow-style front porch added around 1915. The front gables of the home have carved sunburst panels. Edward O. Howard was a bookkeeper at the Walker Brothers Bank when he moved into this home. He would eventually become director of the bank and of the Salt Lake branch of the Federal Reserve Bank. Other positions held by Mr.'],
    ['771 Fifth Avenue',1908,'Craftsman','H. Sidney Fredrickson','H. Bittner','Oscar H. Jensen',65.863,21.465,'S',1.5,0,1,0,2,1,'This unique Craftsman home has half-timber work on the facade typical of the Tudor Revival style. There is a small bay window projecting from that facade. The small front porch has bargeboards, brackets, exposed framing, and paired square columns. Oscar H. Jensen was a clerk with the U.S. Post Office when he moved into this home. He later worked as an accountant for the firm of Haskins and Sells.'],
    ['266-268 Sixth Avenue',1914,'Prairie Bungalow','','','Aldridge N. Evans',23.958,23.91,'N',1,0,2,0,16,1,'This is a low, hip-roofed, Prairie-style bungalow duplex. The bungalow design was commonly built throughout Utah during this time period. This duplex was built in 1914 for Aldridge N. Evans, secretary and assistant manager of the Keeley Ice Cream Company. He would eventually be vice president of the restaurant company known as Keeley\'s. Evans lived on one side of the house until his death in 1950.'],
    ['259 Sixth Avenue',1890,'Victorian Eclectic','','John W. A. Timms','John W. A. Timms',23.31,25.59,'S',1,0,1,0,0,1,'This small Victorian cottage has extensive exterior decorations. The gable has a wood-paneled sunburst decoration, and the paired front windows are surrounded by ornate trim. The southwest front porch is now enclosed. John W. A. Timms built this home and 263 Sixth Avenue as rental properties. He lived at 253 Sixth Avenue.'],
    ['253 Sixth Avenue',1900,'Victorian Eclectic','','John W. A. Timms','John W. A. Timms',22.78,25.59,'S',1.5,0,1,0,0,1,'The complex massing of this Victorian home is typical of the Queen Anne style. Below each large gable is a curved, paneled, brick bay. The front porch has a dentiled wooden cornice and squat, paired wood columns. Contractor John W. A. Timms built this home for his family. Timms was a member of a family of builders in the Avenues.'],
    ['283 Sixth Avenue',1900,'Victorian Eclectic','Richard K. A. Kletting','','William G. and Margaret N. Patrick',25.145,25.59,'S',2,0,1,0,0,1,'This two-story, brick Victorian home has a corbelled belt course that runs along the top of the exterior. The wide front porch is supported by Doric wood columns. All front windows have leaded glass transoms. This home was built for William G. and Margaret N. Patrick. Patrick was vice president and cofounder of the Decker Patrick Dry Goods Company and served as president of the Western Garment Manufacturing Company.'],
    ['273 Sixth Avenue',1897,'Victorian Eclectic','Richard K. A. Kletting','','Constance M. Kletting',24.554,25.59,'S',1,0,1,0,0,1,'This is a one-story Victorian cottage with an eyelid window in the front roof. Both the round front and large front windows have colored art glass. The recessed front porch has turned wood columns. This small home was designed by prominent Utah architect Richard K. A. Kletting for Constance Kletting. Kletting, known as the dean of Utah architects, had been the architect of the Utah State Capitol, the original Salt Palace, the original Saltair Pavilion, and several other prominent Utah buildings.'],
    ['267 Sixth Avenue',1917,'Prairie Bungalow','','Sidney E. Mulcock','B. Spencer and Edna B. Young',24.024,25.59,'S',1,4,2,0,0,1,'This low, hip-roofed, Prairie-style bungalow is a common design built throughout Utah between 1910 and 1925. The upper walls are covered in stucco while the lower portion is dark brown brick. Developer Sidney E. Mulcock built several homes in the Avenues between 1917 and 1925. He sold this property to Spencer and Edna Young. Young was a great-grandson of Brigham Young.'],
    ['353 Sixth Avenue',1890,'Victorian Eclectic','','','Oliver A. and Georgia Jennings',31.03,25.59,'S',2,0,1,0,0,1,'This two-story Victorian home had been covered by aluminum siding and stripped of much of its detailing in the 1950s. In 2001 the exterior of the home was restored. This home was built for $4,500 for Oliver and Georgia Jennings, who held it as a rental property for the next twenty years. Mr. and Mrs. Jennings also had 361 and 367 Sixth Avenue and 320 D Street as investments.'],
    ['322 Sixth Avenue',1909,'Craftsman Bungalow','','C. N. Christensen','Milton W. Snow',28.476,23.91,'N',1,0,0,0,0,1,'This is a one-story bungalow with Craftsman details. The eave brackets are left exposed as is typical of the style. The large front window has been replaced by a picture window. Iron posts replaced the front porch\'s original columns in the 1960s. This home was built for Milton W. Snow, son of LDS Church president Lorenzo Snow.'],
    ['287 Sixth Avenue',1912,'American Four Square','David C. Dart','Adolph and Lucy Richter','Ezra J. and Nellie B. Howell',25.675,25.59,'S',2,0,2,0,0,1,'This brick Four Square has wide eaves and a broad front porch. The porch gable has a unique spindled facade. The second story windows have been replaced. Prolific Avenues developers Adolf and Lucy Richter had David C. Dart design this home. Ezra and Nellie Howell purchased the property upon completion.'],
    ['453 Sixth Avenue',1909,'Craftsman Bungalow','H. S. Fredrickson','H. S. Fredrickson','William J. Leaker',39.28,25.59,'S',1,0,0,0,9,1,'This Craftsman home was extensively damaged by fire in 2006. The home was rebuilt to look nearly like the original structure. The cobblestone chimney and exposed rafters are typical of the Craftsman style. The original posts supporting the porch and gabled entry were square and paneled. The new posts are smaller.'],
    ['403 Sixth Avenue',1875,'Victorian Eclectic','','','Olof A. T. Forssell',35.155,25.59,'S',1.5,4,5,0,32,1,'The frame portion of this home was built around 1875 as a vernacular structure. The stucco exterior, small front porch, and front windows are later alterations. In 1887 Olof Forssell added the brick section to the older frame home. Forssell had been a teamster and later a janitor at McCornick and Company. The Forssell family lived here until 1909.'],
    ['374 Sixth Avenue',1898,'Victorian Eclectic','','','Orson D. Romney',32.601,23.91,'N',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian house is probably of pattern-book design. It has a main gable roof and a smaller, gabled front bay. The front porch is supported by wood Doric columns. Orson D. Romney, assistant manager and secretary-treasurer of the Taylor, Rom ney, and Armstrong Company, had this home built as a rental property. Romney was part of the prominent Romney family of builders and lumber company owners.'],
    ['504 Sixth Avenue',1904,'Bungalow','','Sidney E. Mulcock','Earl B. Wixcey',43.405,23.91,'N',1,4,0,0,0,1,'This one-story brick bungalow is typical of those built in the early 1920s in Salt Lake City. The porch has fascia boards, returns, and decorative wood framing. Sidney E. Mulcock built this home and 508 Sixth Avenue. He sold it upon completion to Earl B. Wixcey. A reporter for the Salt Lake Tribune, Mr.'],
    ['480 Sixth Avenue',1905,'Commercial','','','Albert and Serena Olson',41.768,23.91,'N',1.5,7,5,0,32,1,'This wood-frame commercial structure retains most of its original character. The main building had a small addition added in 1908. Albert and Serena Olson had this store built for their grocery store and operated the business for thirty-five years. They also built a home behind the store at 283 G Street. This building remained a grocery store under various names and owners until 1967.'],
    ['474 Sixth Avenue',1926,'Tudor Revival','','','Louisa Lofgren Larson',40.917,23.91,'N',1.5,0,6,0,2,1,'The half-timber decoration on the gable ends of this home\'s facade is typical of the Tudor Revival style. This style was popular in the 1920s in the United States. At the northeast corner of the house is a recessed porch with a heavy brick corner column. The home was built for Louisa Lofgren Larson, an immigrant from Sweden and convert to the LDS Church. She lived in the home until 1933 and then maintained it as a rental property.'],
    ['537 Sixth Avenue',1902,'Victorian Eclectic','','','Harry L. and Jean R. Finch',46.286,25.59,'S',1.5,4,2,0,8,1,'This one-and-one-half-story Victorian cottage on a corner lot has a main hip roof with a front dormer window and east-side gabled bays. The gables, together with their barge boards and returns, are covered in wood-shingle siding. The original front porch columns have been replaced by iron posts. Harry L. Finch had this home built for his family. Finch was partnered with Richard E. Rogers in the ownership of Finch\'s Caf at 20 East 200 South.'],
    ['529 Sixth Avenue',1899,'Victorian Eclectic','David C. Dart','Brice W. Sainsbury','David J. and Mary Elizabeth Watts',45.435,25.59,'S',1.5,0,1,0,0,1,'The front gable on this Victorian home has a bracketed hood over what were originally three tiny double-hung windows. The number of windows has been reduced to two. Below the wooden cornice is a corbelled brick belt course. The front porch is supported by slender columns. This home was built for David and Mary Elizabeth Watts.'],
    ['524 Sixth Avenue',1908,'Bungalow','','Andrew Samuelson','Andrew Samuelson',44.976,23.91,'N',1,6,0,0,0,1,'This one-story bungalow has arched openings across its wide front porch. The home is covered in wood-shingle siding. Andrew Samuelson, a builder with the firm of Schumann and Samuelson, lived in this home until 1914. In 1922 another contractor, Henry Schravens, purchased the property. Schravens built a number of schools and several prominent Salt Lake City buildings including the old Salt Lake Public Library and the Mountain States Telephone and Telegraph building.'],
    ['609 Sixth Avenue',1890,'Victorian Eclectic','','','Emanuel Olbrick',52.179,25.59,'S',2,0,1,0,4,1,'The facade of this large structure is dominated by a two-story porch added in 1913. The building was originally a large Victorian home and is an example of an early apartment conversion in the Avenues. The heavy tapered wood porch columns and cornice make the building look larger than its actual size. The original Victorian home was built for Emanuel Olbrick, a realtor. His wife, Nellie, was the matron of the Ladies Turkish Bath Department at the Salt Lake Hot Springs Sanitarium Company. 564 Sixth venue.'],
    ['564 Sixth Avenue',1908,'Victorian Eclectic','','Elmer E. Casady','Frank F. Phelps Jr.',48.774,23.91,'N',1,0,1,0,0,1,'This late-Victorian home could also be described as a transitional bungalow as it has a bungalow layout and Victorian detailing. Elmer E. Casady built this house and the adjacent 566 Sixth Avenue. Frank F. Phelps Jr., who ran a printing shop, purchased the property upon completion. In 1928, Ada and Jed G. Woolley bought the house. Woolley, a prominent engineer, had surveyed the Washington Heights area of Ogden and the Ogden Golf and Country Club.'],
    ['554 Sixth Avenue',1908,'Victorian Eclectic','','William McCartney','Hattie J. Selay',47.53,23.91,'N',1,0,1,0,0,1,'This late-Victorian home could be described as a transitional bungalow as it has a bungalow layout with Victorian detailing. Iron posts replaced the original porch posts in the mid-1970s. The front porch was recently restored. The window in the front gable has been altered. William McCartney built this home along with 558 and 562 Sixth Avenue.'],
    ['634 Sixth Avenue',1898,'Victorian Eclectic','','','Joseph J. Coles',54.077,23.91,'N',1.5,0,1,0,8,1,'This one-and-one-half-story Victorian home has a gable roof and a large, gabled west dormer. In the mid-1950s asbestos shingles covered the original exterior of the gables. The siding has since been removed to reveal the original shingle work. There is a small transom over the entry, and the front porch is supported by Doric wood columns. This home was built for Joseph J. Coles, who worked for the Salt Lake City Railway Company.'],
    ['622 Sixth Avenue',1900,'Victorian Eclectic','','Frank G. Shepherd','Frank G. Shepherd',53.292,23.91,'N',1.5,0,1,0,0,1,'This one-and-one-half-story Victorian home has a gable roof covered in shingles. The home also features a three-sided hip-roofed porch supported by Doric columns. Frank G. Shepherd built this home as a rental property. He lived next door at 626 Sixth Avenue. Annie Bywater bought the property in 1909.'],
    ['621 Sixth Avenue',1899,'Victorian Eclectic','Richard K. A. Kletting','N. J. Dean','Fred M. and Emily W. Stockdale',53.226,25.59,'S',1,0,1,0,0,1,'This one-story Victorian cottage has a projecting bay. The front porch is supported by turned wood columns and decorative corner brackets. Richard K. A. Kletting designed this home for Fred and Emily Stockdale. Kletting is known as the dean of Utah ar chitects and was the architect of the Utah State Capitol. Stockdale was a clerk for the R. K. Thomas Dry Goods Company.'],
    ['709 Sixth Avenue',1908,'Victorian Eclectic','','S. Lester Jr.','Russell Collins Trust Company',60.435,25.59,'S',1,0,1,0,0,1,'The style of this Victorian cottage is more typical of homes built in Salt Lake City between 1890 and 1905. However, property records indicate that this home and 703 Sixth Avenue were built in 1908. By then the Craftsman style was more prevalent in the Avenues. William P. Hemphill and James W. Collins of the Russell Collins Trust Company built this home as an investment. The first residents were tenants Fred D. and Elizabeth Ulmer.'],
    ['703 Sixth Avenue',1908,'Victorian Eclectic','','S. Lester Jr.','James Tate',59.905,25.59,'S',1,0,1,0,0,1,'The style of this Victorian cottage is more typical of homes built in Salt Lake City between 1890 and 1905. However, property records indicate that this home and 709 Sixth Avenue were built in 1908. By then Craftsman-style homes were more commonly being built in the Avenues. The original porch columns have been replaced by iron posts. William P. Hemphill and James W. Collins of the Russell Collins Trust Company built this home as an investment.'],
    ['687 Sixth Avenue',1922,'Prairie Bungalow','','Charles A. Peterson and Company','Paul Walton',58.675,25.59,'S',1,0,2,0,0,1,'This home\'s low hip roof, brick exterior, and heavy brick porch columns are typical of the common Prairie bungalows built throughout Utah between 1910 and 1924. Charles A. Peterson and Company built this home along with 681 and 683 Sixth Avenue for the Cannon Real Estate Investment Company. Upon its completion, it was sold to Paul Walton, a rancher from Wyoming and employee of the Baldwin and Utah Radio Company. In 1935 the home was purchased by Ortis L. Skaife, who was a traffic manager at the American Smelting and Mining Company. 330 venue 718 Sixth venue.'],
    ['718 Sixth Avenue',1910,'Bungalow','','Quinn and Son','Orodio C. Hart',61.214,23.91,'N',1,6,0,0,0,1,'This one-story bungalow has a front gable supported by heavy purlins. It is covered in wood-shingle siding and has a dentiled, horizontal cornice. Contractors John B. Quinn and Marcus Shumann built this home and sold it to Orodio C. Hart, a chemist at the Portland Cement Company. He lived here until 1918 when the residence became a rental property. In 1927 James J. and Hilda\'s.'],
    ['715 Sixth Avenue',1904,'Victorian Eclectic','','','John H. Richards',61.495,25.59,'S',1,0,1,0,0,1,'The front gable of this Victorian cottage was covered in wood siding in the 1970s. A corbelled brick belt course runs along the house at the top of the windows. The original porch columns have been replaced by iron posts. John H. Richards was the first resident owner of this property. He was a cashier with the Consolidated Wagon and Machine Company.'],
    ['711 Sixth Avenue',1903,'Victorian Eclectic','','','Mary Hull',60.965,25.59,'S',1,0,1,0,0,1,'This Victorian home had a major porch alteration in 1913. That year the Bungalow-style porch covered the entire front facade. This home was owned by several investors until 1908 when George F. and Carrie G. Strickley bought the property. They had lived in the home as tenants from the time it was built. Strickley owned the Strickley Candy Company.'],
    ['738 Sixth Avenue',1910,'Bungalow','','','Edward\'s. Harvey',62.786,23.91,'N',1,0,2,0,8,1,'This one-story bungalow has a low hip roof and front center dormer. The wide front porch is supported by heavy wood columns on brick posts. Rafter ends were originally left exposed in the eaves for decorative effect. They are now covered in bead-board siding. This home was built for Edward\'s.'],
    ['727 Sixth Avenue',1903,'Victorian Eclectic','','Walter G. Schmierer','Walter G. Schmierer',62.555,25.59,'S',1.5,6,2,0,0,1,'This Victorian home has a main hip roof and a projecting, gabled front bay. The front gable has bargeboards and is covered in patterned wood-shingle siding. Triangular window cutouts were added to the gables in the 1980s. Contractor Walter G. Schmierer built this home and sold it one year later to James William Collins, who was vice president of the Tracy Loan and Trust Company at the time. He worked for the company for fifty-five years, moving up from office boy at age fifteen to chairman of the board.'],
    ['723 Sixth Avenue',1922,'Prairie Bungalow','','Jesse H. Newton','Rufus K. and Annie E. Hardy',62.025,25.59,'S',1,0,2,0,0,1,'This one-story brick bungalow has an elongated front window to emphasize the horizontal character of the home. Developer Jesse H. Newton built this home for four thousand dollars and sold it to Rufus and Annie Hardy. Hardy was the supervisor of the Western States Life Insurance Company. He was also a leader in the LDS Church, serving on the First Council of Seventy. He lived in this residence until his death in 1945. 332 venue 813 Sixth venue.'],
    ['813 Sixth Avenue',1907,'Victorian Eclectic','','','Ephraim Allen',69.006,25.59,'S',1.5,6,1,0,0,1,'Both front gables on this one-and-one-half-story Victorian home are covered in patterned wood-shingle siding. The porch columns were replaced by iron posts in the 1960s. This late-Victorian home was built for Ephraim Allen. Allen, who was employed by the Utah Ore Sampling Company, lived in this home until 1936. The Allen family then maintained the residence as a rental property for the next forty years. 761 Sixth venue.'],
    ['761 Sixth Avenue',1899,'Victorian Eclectic','Edgar W. Druce','Edgar W. Druce','Edgar W. Druce',64.881,25.59,'S',1.5,0,1,0,0,1,'This Victorian residence is the largest home in this portion of the Avenues. The large front porch has thin, tapered wood columns with decorative brackets at the top. A sand stone wall runs along the street, and the original iron fence sits atop the wall. Edgar W. Druce designed and built several homes in the Avenues as investment properties. He built this large residence for himself and lived here until 1908.'],
    ['752 Sixth Avenue',1925,'Commercial','','B. A. Rudd','Angus McKellar',64.095,23.91,'N',1.5,0,5,0,32,1,'This corner commercial structure is typical of the neighborhood markets found throughout Salt Lake City between 1890 and 1950. Angus McKellar of the McKellar Real Estate Company built this building and leased it to Arnisson Hoskisson, who opened the A. Hoskisson Grocery Store. There were a number of Hoskisson stores in Salt Lake City. This store, No. 8, only operated for three years. The Brimley Brothers Cash Market was located here from 1929 until 1932.'],
    ['817 Sixth Avenue',1905,'Victorian Eclectic','J. P. Stinger','Oscar Engdahl','Louis H. Stohr',69.536,25.59,'S',1.5,0,1,0,0,1,'This Victorian home has a front porch with Doric columns. The west side of the home has a curved, brick bay window. The gables are covered in wood-shingle siding and there is a small triangular window in the porch gable. Oscar Engdahl built several homes including this one in this portion of Sixth Avenue. Louis Stohr purchased the property upon completion.'],
    ['259 Seventh Avenue',1896,'Classical Revival','Walter E. Ware','','Gill\'s. Peyton',23.304,29.715,'S',2,0,1,0,0,1,'This Classical Revival mansion is elevated by a stone platform decorated by iron fencing. Four Corinthian columns support the two-story entrance portico. The front doorway is surrounded by a columned pediment shelter and there is a semielliptical porch above. Semicircular bays on each side of the house originally included open, second-story porches. Known as the McIntyre Mansion, this large residence was built for Gill\'s.'],
    ['254 Seventh Avenue',1905,'Colonial Revival','Richard K. A. Kletting','','Isaac A. Clayton',23.042,28.035,'N',1.5,0,2,0,0,1,'This Colonial Revival home has a hip roof and pairs of tall chimneys. There is an eyelid window in the roof. The small west porch has been enclosed and the eaves are covered in aluminum siding. Utah State Capitol architect Richard K. A. Kletting designed this home for Isaac A. Clayton. Clayton was the cofounder of the Inland Crystal Salt Company, the first salt manufacturing company in the state.'],
    ['229 Seventh Avenue',1920,'Prairie','H. J. McKean','H. J. McKean','Hyrum and Claire Bergstrom',20.815,29.715,'S',1.5,0,2,0,0,1,'This home\'s horizontal massing with low, hip roof and dark brick are characteristic of the Prairie style. The house was built for Hyrum and Claire Bergstrom. Bergstrom, a prominent dentist, worked for the Salt Lake Clinic until 1924 before opening his own practice. He was president of the Utah State Dental Association and the State Board of Dental Examiners. Bergstrom was also active in the Alta Club and Salt Lake Country Club.'],
    ['369 Seventh Avenue',1905,'Victorian Eclectic','','','Curtis B. Hawley',32.208,29.715,'S',1.5,0,1,0,128,1,'The front gable of this house was covered in glass in the 1970s. The original art glass transoms above the first-floor door and windows remain. The porch is supported by Doric wood columns. This home was built for Curtis B. Hawley at a cost of $2,400. Hawley was secretary and manager of the Utah Electric Company, a large, early electrical supply business for the Intermountain West.'],
    ['361 Seventh Avenue',1905,'American Four Square','Fred A. Hall','Peter Anderson','George H. and Calaveras M. Davis',31.619,29.715,'S',2,0,2,0,0,1,'This Four Square type home has Classical Revival decoration on the exterior. Brick quoins accent the corners of the house and are topped by Ionic capitals. The second story has an off-center bay window. The large front porch is supported by Doric columns and square corner posts. This home was built for George and Calaveras Davis.'],
    ['351 Seventh Avenue',1904,'Victorian Eclectic','','','William J. Bennett',31.03,29.715,'S',1.5,4,2,0,0,1,'The first floor of this home was part of the original Victorian structure. In 1916 heavy remodeling of the second story included the addition of a Prairie-style hip roof. The second floor was originally wood frame with casement windows. It has since been covered in stucco and the casements have been replaced by large picture windows. William J. Bennett replaced a pre-1898 frame home with this structure and moved here from 371 Fourth Avenue.'],
    ['407 Seventh Avenue',1906,'Transitional Bungalow','','','Heber C. Wilkes',35.351,29.715,'S',1,0,2,0,0,1,'This is one of the first bungalows in the Avenues, built during a time when Victorian cottages were still being constructed there. The low, hip roof and exposed rafter tails are more typical of the Craftsman style. The home is set farther back on the property, as a frame-structured store once stood near the street. James E. Wilkes, an emigrant from England and an LDS Church convert, owned the southwest portion of this block. His three sons built homes here.'],
    ['383 Seventh Avenue',1904,'Victorian Eclectic','','','George E. and Nettie C. Calder',33.518,29.715,'S',2,4,1,0,0,1,'This Victorian home has a two-story, curved front bay and a three-sided east-side bay. The front porch has been rebuilt to replicate the original structure. George and Nettie Calder purchased this home upon completion and lived here un til 1911. Calder was a clerk at the ZCMI department store. John and Eliza James acquired the property in 1929.'],
    ['371 Seventh Avenue',1906,'American Four Square','','','Rhoda Welcher',32.738,29.715,'S',2,0,2,0,8,1,'This Four Square type home has a broad porch with paired, slender square columns standing on paneled posts. The hip roof has a front center dormer window. Rafter tails in the eaves are left exposed as is typical of the Craftsman style. Alexander and Florence Watson had this home built as an investment and sold it to Rhoda Welker. James Cash and Berta Penney purchased the property in 1909 for seven thousand dollars.'],
    ['587 Seventh Avenue',1909,'Dutch Colonial Revival','','','William W. Riter',49.952,29.715,'S',1.5,0,3,0,0,1,'This is a good example of Dutch Colonial Revival design in the Avenues. The cross gambrel roofs of the home are typical of the style. The front porch has Doric columns. Avenues developer John Dorius built this home and sold it to William W. Riter, the president of Deseret Savings Bank. He transferred the property to his brother Levi Riter, a mining engineer and manager of the Dragon Consolidated Mining Company.'],
    ['539 Seventh Avenue',1924,'Tudor Revival','','Elijah Thompson','Edward R. Callister',46.155,29.715,'S',1.5,0,6,0,10,1,'This one-and-one-half-story Tudor Revival home has a half-timber and brick exterior typical of the style. There is an elongated, south-facing shed dormer above a first-story three-sided bay. The second-floor railing is a recent addition. Contractor Elijah Thompson built this home for Edward R. Callister, a prominent Salt Lake City attorney. He had lived at 519 Seventh Avenue before moving into this home.'],
    ['471 Seventh Avenue',1890,'Victorian Eclectic','','','John T. Axton',40.917,29.715,'S',1,6,1,0,0,1,'This one-story, wood-frame Victorian cottage has more ornate detailing than is typi cal of small Avenues homes of this style. The east-side gable has diamond-pattern shingles, and the front porch originally had a small, diamond-shingled gable over the entry. The bulbous, turned porch columns with heavy ornate brackets at the top replicate the original design. The main body of the home is covered in shiplap siding and corner boards. John T. Axton, whose father lived next door at 473 Seventh Avenue, had this home built.'],
    ['757 Seventh Avenue',1905,'Victorian Eclectic','David C. Dart','','William G. Farrell',64.56,29.715,'S',1,6,1,0,0,1,'The front gable of this Victorian cottage has a Palladian window with wood-shingle siding. The front porch is supported by Doric columns. This home was part of what was originally called Pratt\'s subdivision. Notable Salt Lake City architect David C. Dart designed this home for William G. Farrell. Dart designed numerous homes in the Avenues of varying styles.'],
    ['751 Seventh Avenue',1904,'Victorian Eclectic','','','Lorenzo D. and Dora W. Young',64.03,29.715,'S',1,0,1,0,0,1,'This is a one-story Victorian home probably of pattern-book design. Asbestos shingles from the 1960s covered the original siding. The asbestos shingles have been removed from the gables. This home was part of what was originally called Pratt\'s subdivision. Lorenzo and Dora Young were the first resident owners of the property.'],
    ['602-620 Seventh Avenue',1907,'Victorian Eclectic','','','Lucy Watkins',52.375,28.035,'N',1,0,1,0,64,1,'This long, one-story Victorian structure is a unique multifamily apartment building. Each of the six units has its own door facing the street. Small round vents are found above each of the brick, arched windows. The small, gable-roofed porches have been rebuilt to look similar to the original ones. Some of the original Victorian details have been stripped from the building.'],
    ['767 Seventh Avenue',1909,'Craftsman Bungalow','','','John Q. Ryan',65.62,29.715,'S',1.5,0,0,0,8,1,'This is a one-and-one-half-story Craftsman bungalow with a gable roof and gabled front entry. Brackets support the eaves. The porch columns show Craftsman decoration. The shed-roof dormers perched atop the home were added in the mid-1970s. John Q. Ryan was the first resident owner of this home.'],
    ['761 Seventh Avenue',1903,'Transitional Bungalow','','','Arthur Pratt Jr.',65.09,29.715,'S',1,0,2,0,8,1,'This one-story home, with its hip roof and front center dormer, shows early Bungalow influence. The porch is supported by Doric columns. This home is one of several residences built as part of Pratt\'s subdivision. The home was most likely designed by prolific Avenues architect David C. Dart. The first resident owner of the property was Arthur Pratt Jr., who worked for the Salt Lake City Police Department and at the state prison.'],
    ['765 Eighth Avenue',1919,'Period Revival','Carl W. Scott','','Carl W. Scott',65.012,33.84,'S',2,0,1,0,0,1,'The unusual design of this house results from its complex roof massing. Two wings with clipped gable roofs flank the two-story, hip-roofed block. Their separation from the main body is emphasized by the diagonal extension of the center section roof line. Ionic columns frame the gabled entrance. Architect Carl W. Scott graduated as a mining engineer in 1907 from the University of Utah.'],
    ['206 Eighth Avenue',1910,'Prairie','Walter E. Ware and Alberto O.','','',18.917,32.16,'N',2,4,2,0,24,1,'Treganza original owner: Samuel H. Allen The horizontal emphasis of this two-story, Prairie-style building is created by the rusticated dark brick courses, stucco second story, and grouped casement windows. The hip roof includes broad eaves and a small, front center dormer window. Heavy brick columns, railing walls, and paired, exposed rafters ornament the front porch. As in other Prairie-style residences of Ware and Treganza, the architects employed a traditional central hall plan. This house was one of several fine homes built for Dr.'],
    ['201 Eighth Avenue',1915,'Craftsman Bungalow','','','Mary Grant Judd',18.589,33.84,'S',1,7,0,0,0,1,'The brick first story of this residence is topped with wood-frame gables. Craftsman detailing can be seen in the exposed purlins on the full-width front porch and also on the large, faceted bracket on the gables and dor mer. All the current windows were installed in 2010. While of the Craftsman style, they are not replicas of the original windows. Heber J. Grant, president of the LDS Church from 1918 until 1945, lived in this home until his death in 1945.'],
    ['533 Eleventh Avenue',1918,'Swiss Craftsman','','','Joseph Nelson',46.024,46.215,'S',1.5,0,6,0,2,1,'The materials and detailing of this large house follow a Swiss variation of the Craftsman style. Cut-out balcony panels on the first and second floors, as well as the octagonal pattern in the east belt course between the two floors, are among its unique decorative details. Joseph Nelson, the president of a plumbing supply firm, lived in this house until 1927 when he sold it to Alvin A. and Ruby Pratt Beesley. Alvin Beesley was a director and executive board member of the Hotel Utah.'],
    ['381 Eleventh Avenue',1913,'Prairie','Hyrum C. Pope and Harold W. Burton','','Malcolm A. Keyser',33.518,46.215,'S',1.5,0,2,0,0,1,'This home is the best realization of a Prairiestyle residence in the Avenues and perhaps all of Utah. The horizontal emphasis of the design results from the long, overhanging eaves. The house is integrated with a series of garden terraces on the sloping lot. Architects Pope and Burton are best known for several Prairie-style LDS Church structures including the Cardston, Alberta, temple. This home was built for Malcolm A. Keyser, who was president of the M. A. Keyser Fireproof Storage Company, vice president of the Aaron Keyser Realty Insurance Company, and vice president of the Utah Paper Box Company.'],
    ['711 Tenth Avenue',1936,'Art Moderne','','','James Rex and Florence Clark Miller',60.56,42.09,'S',2,8,5,0,128,1,'The projecting forms and modern materials of this now two-story stucco house set it apart as one of the few examples of Art Moderne architecture in the Avenues. Originally, metal sash windows that continued around the front corners of the home emphasized the design\'s freedom from historical restraint. Those windows have been replaced. The arched front door is set in a receding, round arch opening. The door features a circular window with an abstract, leaded-glass pattern.']
  ];

  const BOOK_STYLE_GROUPS = [
    'All Styles',
    'Victorian & Queen Anne',
    'Bungalow & Craftsman',
    'American Four Square',
    'Prairie School',
    'Dutch Colonial',
    'Tudor & Period Revival',
    'Pioneer Vernacular',
    'Classical & Colonial',
    'Spanish, Pueblo & Moderne',
    'Commercial & Apartments'
  ];

  function classifyStyleGroup(style, flags) {
    const s = (style || '').toLowerCase();
    if ((flags & 32) !== 0 || (flags & 64) !== 0 || s.indexOf('commercial') >= 0 || s.indexOf('row house') >= 0) {
      return 'Commercial & Apartments';
    }
    if (s.indexOf('dutch colonial') >= 0) return 'Dutch Colonial';
    if (s.indexOf('prairie') >= 0) return 'Prairie School';
    if (s.indexOf('four square') >= 0) return 'American Four Square';
    if (s.indexOf('moderne') >= 0 || s.indexOf('pueblo') >= 0 || s.indexOf('spanish') >= 0 || s.indexOf('mission') >= 0 || s.indexOf('mediterranean') >= 0) {
      return 'Spanish, Pueblo & Moderne';
    }
    if (s.indexOf('tudor') >= 0 || s.indexOf('english') >= 0 || s.indexOf('jacobethan') >= 0 || s.indexOf('swiss') >= 0 || s.indexOf('period') >= 0) {
      return 'Tudor & Period Revival';
    }
    if (s.indexOf('classical') >= 0 || s.indexOf('colonial') >= 0 || s.indexOf('georgian') >= 0 || s.indexOf('federal') >= 0 || s.indexOf('cape cod') >= 0 || s.indexOf('renaissance') >= 0) {
      return 'Classical & Colonial';
    }
    if (s.indexOf('bungalow') >= 0 || s.indexOf('craftsman') >= 0) return 'Bungalow & Craftsman';
    if (s.indexOf('vernacular') >= 0 || s.indexOf('greek revival') >= 0) return 'Pioneer Vernacular';
    return 'Victorian & Queen Anne';
  }

  function makeShortAddr(addr) {
    return addr
      .replace(' First Avenue', ' 1st Ave')
      .replace(' Second Avenue', ' 2nd Ave')
      .replace(' Third Avenue', ' 3rd Ave')
      .replace(' Fourth Avenue', ' 4th Ave')
      .replace(' Fifth Avenue', ' 5th Ave')
      .replace(' Sixth Avenue', ' 6th Ave')
      .replace(' Seventh Avenue', ' 7th Ave')
      .replace(' Eighth Avenue', ' 8th Ave')
      .replace(' Ninth Avenue', ' 9th Ave')
      .replace(' Tenth Avenue', ' 10th Ave')
      .replace(' Eleventh Avenue', ' 11th Ave')
      .replace(' Street', ' St')
      .replace(' Canyon Road', ' Canyon Rd');
  }

  // Utah SGID Buildings, Microsoft and OpenStreetMap contributors, accessed 2026-12-15.
  // https://gis.utah.gov/products/sgid/location/building-footprints/
  // Local feet from J and Fifth. Current outlines, not historic surveys.
  // Source bounds WGS84 [-111.870079,40.775116,-111.867112,40.777391].
  const blockPlan = [
    ["",[[294,698],[355,699],[355,666],[306,666],[306,683],[294,683]]],
    ["",[[61,600],[116,599],[116,584],[107,585],[106,574],[60,574]]],
    ["",[[251,771],[251,694],[235,694],[235,708],[217,708],[217,750],[224,750],[224,771]]],
    ["",[[567,225],[543,225],[543,249],[567,249]]],
    ["",[[307,463],[277,463],[277,514],[307,514]]],
    ["",[[124,266],[55,265],[55,295],[71,295],[70,308],[91,308],[90,295],[96,295],[96,293],[101,293],[101,305],[124,305]]],
    ["262 J Street",[[107,102],[52,101],[52,131],[100,132],[100,117],[107,117]]],
    ["",[[230,234],[263,234],[263,203],[231,202]]],
    ["",[[105,533],[105,559],[125,559],[125,546],[132,546],[132,536],[124,536],[124,532]]],
    ["",[[208,539],[211,539],[211,559],[262,560],[262,557],[266,557],[266,542],[261,542],[261,531],[237,531],[237,518],[250,518],[250,503],[264,503],[265,464],[208,464]]],
    ["",[[164,465],[134,465],[133,502],[136,502],[136,524],[145,524],[145,534],[163,534]]],
    ["",[[665,629],[690,629],[691,609],[665,609]]],
    ["",[[255,681],[281,682],[282,672],[280,672],[280,657],[286,657],[287,645],[266,644],[266,657],[256,656]]],
    ["",[[262,759],[271,760],[272,742],[262,741]]],
    ["",[[354,325],[285,325],[285,355],[318,355],[318,358],[334,358],[334,356],[350,356],[350,342],[354,342]]],
    ["",[[706,583],[725,583],[725,572],[706,572]]],
    ["287 K Street",[[349,322],[349,297],[341,297],[341,289],[322,289],[322,298],[301,298],[301,316],[314,316],[314,322]]],
    ["",[[679,194],[694,194],[693,149],[679,149]]],
    ["",[[170,558],[207,558],[206,540],[170,540]]],
    ["326 J Street",[[58,670],[97,669],[97,664],[107,664],[107,635],[96,635],[96,631],[92,631],[92,623],[57,623]]],
    ["",[[171,773],[171,725],[142,725],[141,773]]],
    ["",[[52,98],[100,99],[100,68],[52,68]]],
    ["",[[173,506],[202,507],[203,475],[196,475],[196,471],[183,471],[183,474],[173,474]]],
    ["337 K Street",[[355,705],[303,705],[303,708],[297,708],[297,732],[303,732],[303,735],[323,735],[323,739],[335,739],[335,737],[355,737]]],
    ["",[[354,617],[284,617],[284,637],[296,637],[296,645],[302,645],[302,649],[353,650]]],
    ["",[[124,518],[123,467],[109,467],[109,461],[92,461],[93,506],[96,505],[96,514],[103,514],[103,518]]],
    ["",[[299,204],[299,236],[360,236],[360,207],[351,207],[351,204]]],
    ["",[[280,541],[306,541],[306,516],[291,516],[291,519],[280,519]]],
    ["",[[105,36],[52,36],[52,65],[98,65],[98,49],[105,49]]],
    ["",[[313,59],[283,58],[283,52],[263,51],[263,59],[257,59],[256,115],[313,116]]],
    ["",[[206,354],[206,323],[188,322],[188,316],[171,316],[170,322],[169,322],[169,354]]],
    ["",[[263,698],[263,710],[278,710],[278,698]]],
    ["270 J Street",[[107,168],[53,169],[53,198],[100,197],[100,185],[107,185]]],
    ["",[[143,572],[166,573],[167,541],[143,541]]],
    ["",[[127,51],[126,126],[150,127],[150,130],[174,130],[174,122],[194,122],[194,52]]],
    ["",[[670,718],[670,762],[697,762],[697,740],[692,740],[692,718]]],
    ["",[[746,546],[746,564],[764,564],[764,546]]],
    ["",[[733,289],[731,277],[718,279],[720,290]]],
    ["709 Sixth Avenue",[[503,463],[503,514],[531,514],[531,463]]],
    ["",[[480,606],[519,606],[519,578],[480,578]]],
    ["",[[637,264],[637,201],[622,201],[622,264]]],
    ["334 K Street",[[474,679],[474,708],[515,708],[515,679]]],
    ["",[[120,353],[159,353],[159,322],[120,322]]],
    ["",[[53,323],[53,345],[60,345],[60,355],[95,355],[95,352],[104,352],[104,325],[95,325],[94,323]]],
    ["",[[621,548],[621,566],[642,566],[642,548]]],
    ["284 K Street",[[484,360],[532,360],[532,304],[484,304]]],
    ["715 Sixth Avenue",[[612,463],[584,463],[584,510],[612,510]]],
    ["",[[273,271],[348,271],[348,243],[298,243],[298,258],[273,258]]],
    ["314 K Street",[[536,558],[536,536],[481,536],[481,558]]],
    ["727 Sixth Avenue",[[671,461],[671,510],[699,510],[699,461]]],
    ["339 K Street",[[357,773],[357,744],[325,744],[325,773]]],
    ["",[[459,52],[459,105],[488,105],[488,52]]],
    ["687 Sixth Avenue",[[370,519],[370,465],[313,465],[313,519]]],
    ["",[[679,59],[679,130],[714,130],[714,59]]],
    ["",[[664,663],[654,663],[654,692],[664,692]]],
    ["",[[672,667],[692,667],[692,654],[672,654]]],
    ["",[[67,246],[124,247],[124,229],[104,229],[104,211],[64,212],[64,228],[67,228]]],
    ["",[[56,739],[112,739],[112,712],[56,712]]],
    ["",[[772,689],[772,662],[717,662],[717,689]]],
    ["264 J Street",[[52,164],[101,164],[101,135],[52,135]]],
    ["",[[56,772],[117,772],[117,742],[57,742]]],
    ["334 J Street",[[59,706],[111,705],[111,675],[78,676],[78,674],[55,675],[56,701],[59,701]]],
    ["",[[218,144],[254,144],[253,55],[217,56]]],
    ["",[[769,735],[707,735],[707,776],[769,776]]],
    ["317 K Street",[[357,567],[301,567],[301,584],[306,584],[306,596],[357,597]]],
    ["",[[320,141],[359,140],[358,53],[320,53]]],
    ["",[[294,569],[280,569],[280,591],[294,591]]],
    ["",[[208,773],[208,726],[206,726],[206,719],[196,719],[196,727],[181,726],[181,773]]],
    ["",[[87,461],[48,461],[50,542],[88,541]]],
    ["738 Sixth Avenue",[[780,292],[741,292],[741,352],[780,352]]],
    ["",[[219,356],[233,356],[233,351],[246,351],[246,309],[243,309],[243,302],[225,302],[225,309],[219,309]]],
    ["",[[553,708],[554,761],[582,760],[581,707]]],
    ["",[[538,235],[538,205],[479,205],[479,235]]],
    ["",[[472,728],[472,763],[521,763],[521,728]]],
    ["",[[771,584],[733,584],[733,610],[771,610]]],
    ["",[[497,47],[497,101],[534,101],[534,47]]],
    ["268 K Street",[[515,200],[515,151],[470,151],[470,200]]],
    ["",[[158,197],[157,207],[178,209],[179,199]]],
    ["",[[588,713],[588,760],[615,760],[615,713]]],
    ["319 L Street",[[711,619],[711,651],[768,651],[768,619]]],
    ["",[[684,356],[684,290],[655,290],[655,356]]],
    ["",[[758,270],[741,270],[741,287],[758,287]]],
    ["",[[725,346],[725,314],[709,314],[709,307],[691,307],[691,346]]],
    ["711 Fifth Avenue",[[541,65],[541,140],[560,140],[560,112],[574,112],[574,65]]],
    ["",[[709,464],[709,499],[738,499],[738,464]]],
    ["",[[783,471],[748,471],[748,513],[783,513]]],
    ["253 L Street",[[776,86],[776,49],[734,49],[734,86]]],
    ["",[[624,355],[649,355],[649,286],[624,286]]],
    ["",[[577,302],[547,302],[547,354],[577,354]]],
    ["",[[653,711],[620,711],[620,756],[653,757]]],
    ["326 K Street",[[491,619],[491,633],[474,633],[474,674],[514,674],[514,663],[527,663],[527,619]]],
    ["703 Sixth Avenue",[[459,464],[459,509],[489,509],[489,464]]],
    ["718 Sixth Avenue",[[587,290],[587,357],[618,357],[618,290]]],
    ["723 Sixth Avenue",[[621,463],[621,524],[653,524],[653,463]]],
    ["",[[592,54],[593,178],[669,178],[669,54]]],
    ["",[[731,96],[732,133],[773,133],[773,96]]],
    ["",[[773,730],[773,694],[706,694],[706,730]]],
    ["278 K Street",[[530,282],[530,252],[468,252],[468,282]]],
    ["",[[533,138],[533,119],[504,119],[504,138]]],
    ["711 Sixth Avenue",[[545,458],[545,509],[573,509],[573,458]]],
    ["",[[774,252],[773,219],[750,219],[749,205],[773,205],[773,169],[724,169],[724,205],[742,205],[742,219],[669,219],[669,252]]]
  ];
  const BOOK_HOUSES = BOOK_HOUSES_RAW.map(function (r, idx) {
    const streetMatch = r[0].match(/^[0-9\-\s\/]+\s+(.+)$/);
    return {
      id: idx,
      addr: r[0],
      shortAddr: makeShortAddr(r[0]),
      estimatedLocation: estimatedLocations.has(r[0]),
      street: streetMatch ? streetMatch[1] : '',
      yr: r[1],
      style: r[2],
      styleGroup: classifyStyleGroup(r[2], r[13]),
      arch: r[3],
      bldr: r[4],
      owner: r[5],
      east: r[6],
      north: r[7],
      orient: r[8],
      stories: r[9],
      mat: r[10],
      roof: r[11],
      turret: r[12],
      flags: r[13],
      lotScale: r[14],
      desc: r[15]
    };
  });

  // ==========================================================================
  // 5 Curated Historic Avenues Walking Tours (Street-Routed along Plat D Grid)
  // ==========================================================================
  // Position before constructing tours, picking geometry or building reserves.
  for (const [addr, ring] of blockPlan) {
    if (!addr) continue;
    const h = BOOK_HOUSES.find(b => b.addr === addr);
    if (!h) continue;
    const x = ring.map(p => p[0]), y = ring.map(p => p[1]);
    h.east = 55.125 + (Math.min(...x) + Math.max(...x)) / 200;
    h.north = 20.625 + (Math.min(...y) + Math.max(...y)) / 200;
    h.footprint = { width:(Math.max(...x)-Math.min(...x))/100, depth:(Math.max(...y)-Math.min(...y))/100 };
  }
  const WALKING_TOURS_SPEC = [
    {
      id: 'pioneer-canyon',
      title: 'Pioneer Roots & Canyon Rim',
      eraSpan: '1865–1900',
      themeColor: [0.95, 0.65, 0.18],
      hexColor: '#f59e0b',
      defaultYear: 1905,
      summary: 'Trace the earliest surviving adobe, granite, and mansard homes from City Creek Canyon up B, C, and D Streets to Robert Anderson’s lost 1884 stone observation tower.',
      stops: [
        { addr: '233 Canyon Road', note: 'Begin in lower City Creek Canyon at Ottinger Hall (1900), built by Veteran Volunteer Firemen with a Roman-arched entry and central parapet bell tower.' },
        { addr: '252 Canyon Road', note: 'Just uphill stands Helaman Pratt’s 1880 Second Empire cottage—built before Canyon Road existed, facing downtown under a curbed Mansard roof.' },
        { addr: '157 B Street', note: 'Climb onto Plat D to the 1865 William Bell Barton House—the oldest surviving home in The Avenues, resting on cut granite blocks from the Temple quarry.' },
        { addr: '117 C Street', note: 'Cross to C Street (originally Pine Street) to see Samuel F. Neslen’s 1872 stuccoed-adobe pioneer residence.' },
        { addr: '176 C Street', note: 'Walk north to the 1873 boyhood home of sculptor Mahonri Young (grandson of Brigham Young and creator of the Seagull & This Is the Place monuments).' },
        { addr: '80 D Street', note: 'Head down D Street (Spruce Street) to the 1871 Italianate-adobe home of frontier photographer Charles R. Savage, who photographed the 1869 Golden Spike.' },
        { addr: '236 D Street', note: 'Climb past 4th Avenue (site of the 1853 Adobe Wall cattle gate) to Henry Puzey’s 1866 pioneer stuccoed-adobe cottage.' },
        { landmarkId: 'anderson-tower', note: 'Finish on the dramatic 6th Avenue & A Street promontory at Anderson’s Tower (1884–1932), a 3-story circular stone lookout offering 10-cent valley views.' }
      ]
    },
    {
      id: 'kletting-ware',
      title: 'Master Architects: Kletting & Ware',
      eraSpan: '1889–1908',
      themeColor: [0.22, 0.78, 0.68],
      hexColor: '#14b8a6',
      defaultYear: 1915,
      summary: 'Tour nine signature Avenues commissions by Utah State Capitol architect Richard K. A. Kletting and prolific First Presbyterian / Arts & Crafts master Walter E. Ware.',
      stops: [
        { addr: '76 B Street', note: 'Start on lower B Street at Ware & Treganza’s 1905 Levi Riter House, showcasing broad bracketed Craftsman eaves.' },
        { addr: '86 B Street', note: 'Next door rises Ware & Treganza’s 1908 Riter-Caithness Apartments, famous for dark clinker-brick masonry and Prairie horizontality.' },
        { addr: '174 B Street', note: 'Walk north to 4th Ave & B St for Richard K. A. Kletting’s whimsical 1889 John A. Evans Queen Anne cottage with its central bell-roofed tower.' },
        { addr: '181 B Street', note: 'Across B Street stands Kletting’s monumental 1899 sandstone-and-brick mansion for physician and vigilante chronicler Dr. William Beer.' },
        { addr: '153 C Street', note: 'One block east on C Street is Kletting’s 1895 Queen Anne residence for furniture merchant William T. Dinwoodey, anchored by a corner turret.' },
        { addr: '607 Second Avenue', note: 'Continue east along 2nd Avenue to I Street for Ware & Treganza’s grand 1906 Georgian Revival mansion built for attorney Adrian C. Ellis Jr.' },
        { addr: '111 O Street', note: 'At 2nd Avenue & O Street stands Ware & Treganza’s 1906 Charles Read House—the Avenues’ premier steep half-timbered English Arts & Crafts residence.' },
        { addr: '1007 First Avenue', note: 'Drop to 1st Avenue & Q Street to admire Ware & Cornell’s 1893 Shingle-style turreted mansion in Darlington Place.' },
        { addr: '1184 First Avenue', note: 'Conclude at U Street before Walter E. & Florence Ware’s own 1906 residence—a cross-gambrel shingle Dutch Colonial masterpiece.' }
      ]
    },
    {
      id: 'turrets-mansions',
      title: 'Queen Anne Turrets, Mansards & Eastlake',
      eraSpan: '1881–1896',
      themeColor: [0.88, 0.44, 0.68],
      hexColor: '#ec4899',
      defaultYear: 1912,
      summary: 'Experience the most flamboyant Victorian towers, onion domes, bell-curved mansards, and scroll-sawn Eastlake woodwork from C Street to Darlington Place.',
      stops: [
        { addr: '33 C Street', note: 'Begin half a block above South Temple at William H. Culmer’s 1881 Second Empire residence with its ornate bell-curved Mansard entry tower.' },
        { addr: '66 D Street', note: 'One block east on D Street rises John F. Cahoon’s 1892 brick Queen Anne home, crowned by an overhanging domed second-story turret.' },
        { addr: '87 E Street', note: 'On the E Street trolley climb stands attorney Parley L. Williams’s imposing 1890 brick-and-sandstone Queen Anne mansion.' },
        { addr: '73 G Street', note: 'Continue to G Street for H. H. Anderson’s exuberant 1892 Queen Anne home for David Lennox Murdoch, sporting a bell-roofed southeast tower.' },
        { addr: '559 Third Avenue', note: 'Climb to 3rd Avenue & H Street to view the 1894 Johnson-Galligan Mansion and its three-story bell-domed octagonal corner tower.' },
        { addr: '30 J Street', note: 'Descend J Street to Dr. Jeremiah Beattie’s 1892 George F. Barber pattern-book residence—the only complete Eastlake house in The Avenues.' },
        { addr: '1037 First Avenue', note: 'Walk east into Darlington Place for Frederick A. Hale’s 1896 Edwin C. Coffin Mansion, celebrated for its copper-clad onion-domed turret and curved porch.' },
        { addr: '1055 First Avenue', note: 'Finish next door at developer Elmer E. Darling’s own 1890 Queen Anne showpiece with its slender bell-cast pyramidal spire.' }
      ]
    },
    {
      id: 'corner-markets',
      title: 'Streetcar Corner Groceries & Firehouse',
      eraSpan: '1880–1909',
      themeColor: [0.34, 0.72, 0.96],
      hexColor: '#38bdf8',
      defaultYear: 1928,
      summary: 'Walk the neighborhood commercial corners where grocers lived above plate-glass markets alongside trolley stops, plus historic Engine House No. 4.',
      stops: [
        { addr: '226-228 B Street', note: 'Start at 5th Ave & B St (on the 6th Ave trolley climb) at Stoneman’s 1907 two-story brick corner grocery and upstairs family residence.' },
        { addr: '89 D Street', note: 'Head to 2nd Ave & D St to visit the 1890 Romney Brothers Store / Peoples Market, a classic Victorian corner mercantile.' },
        { addr: '82 E Street', note: 'One block east on the busy E Street trolley line stands the 1909 brick commercial block housing T. G. Allen Electric and Bennett’s Market.' },
        { addr: '70 F Street', note: 'Cross to F Street for the 1908 one-story brick Murdoch Grocery, scaled intimately into its residential block.' },
        { addr: '222 I Street', note: 'Climb I Street above 4th Avenue to Engine House No. 4—built in 1900 for horse-drawn fire wagons and streamlined in 1940 Art Moderne stucco.' },
        { addr: '285 J Street', note: 'At 6th Avenue & J Street stands Myron Jensen’s substantial 1903 two-story brick Grocery & Meat Market along the 6th Avenue trolley.' },
        { addr: '740 Second Avenue', note: 'Drop down L Street to 2nd Avenue for the 1891 Castleton Brothers General Merchandise Store, anchoring the middle Avenues.' },
        { addr: '801-805 First Avenue', note: 'Finish at 1st Avenue & M Street at Richard Tilt’s rare 1880 pioneer stone residence paired with a two-story corner grocery store.' }
      ]
    },
    {
      id: 'modern-prairie',
      title: 'Cobblestone, Prairie, Pueblo & Moderne',
      eraSpan: '1911–1937',
      themeColor: [0.68, 0.52, 0.96],
      hexColor: '#a855f7',
      defaultYear: 1938,
      summary: 'Explore early 20th-century innovation—from Cobble Knoll bungalows and Utah’s finest Prairie home on 11th Avenue to rare Pueblo Revival and streamlined Art Moderne.',
      stops: [
        { addr: '214 A Street', note: 'Start at 4th Ave & A St in Charles B. Onderdonk’s 1912 "Cobble Knoll" enclave, framed by heavy Wasatch river-cobblestone porch piers.' },
        { addr: '330 A Street', note: 'Climb A Street to 7th Avenue for Benjamin Tibby’s 1911 Pueblo Revival residence—unique in the Avenues for battered stucco walls and a stepped tower.' },
        { addr: '442 A Street', note: 'Two blocks higher at 9th Ave & A St, Dr. Alfred Callister’s 1923 home introduces a sweeping curved Art Moderne front bay.' },
        { addr: '381 Eleventh Avenue', note: 'Ascend to 11th Ave & E St for Pope & Burton’s 1913 Malcolm A. Keyser House—hailed by LeSieur as the finest Prairie-style residence in Utah.' },
        { addr: '533 Eleventh Avenue', note: 'Walk east along 11th Avenue to H Street to see Joseph Nelson’s 1918 Swiss Craftsman chalet with cut-out Alpine balcony balustrades.' },
        { addr: '711 Tenth Avenue', note: 'Continue to 10th Ave & K St for the 1936 Miller House, a bold white stucco Art Moderne design with corner windows and an abstract leaded-glass oculus.' },
        { addr: '86 H Street', note: 'Descend H Street to 2nd Avenue to inspect Cannon & Fetzer’s 1911 Radcliffe Q. Cannon Prairie School landmark.' },
        { addr: '253 L Street', note: 'Cross to 5th Ave & L St for Carl W. Buehner’s 1935 Ervin N. Dahl House—streamlined white stucco with rounded corners and flat parapet roof.' },
        { addr: '603-607 First Avenue', note: 'Conclude at 1st Ave & I St before the 1937 Wymer Apartments, twin streamlined Art Moderne blocks with curved glass-block stair towers.' }
      ]
    }
  ];

  function streetCurbPoint(stop) {
    if (stop.house) {
      if (stop.house.street === 'Canyon Road') return [canyonRoadEast(stop.north),stop.north];
      if (/^[A-U] Street$/.test(stop.house.street)) return [letterEast(stop.house.street.charCodeAt(0)-65),stop.north];
      if (stop.house.street.endsWith(' Avenue')) return [stop.east, avenueNorth(Math.round(stop.north/4.125))];
    }
    if (stop.orient === 'W') return [stop.east - 0.84, stop.north];
    if (stop.orient === 'E') return [stop.east + 0.84, stop.north];
    if (stop.orient === 'S') return [stop.east, stop.north - 0.84];
    if (stop.orient === 'N') return [stop.east, stop.north + 0.84];
    return [stop.east, stop.north];
  }

  function routePlatDStreetLeg(stopA, stopB) {
    const cA = streetCurbPoint(stopA);
    const cB = streetCurbPoint(stopB);
    const pts = [[stopA.east, stopA.north], cA];

    const dE = Math.abs(cB[0] - cA[0]);
    const dN = Math.abs(cB[1] - cA[1]);
    if (dE > 0.25 && dN > 0.25) {
      const aIsLetter = stopA.orient === 'E' || stopA.orient === 'W';
      if (aIsLetter) {
        // Walk along Stop A's Lettered Street to nearest Plat D Avenue of Stop B, then turn along that Avenue
        const snapAveN = clamp(Math.round(cB[1] / 4.125) * 4.125, 0, 49.5);
        pts.push([cA[0], snapAveN]);
        pts.push([cB[0], snapAveN]);
      } else {
        // Walk along Stop A's Avenue to nearest Plat D Lettered Street of Stop B, then turn along that Street
        const snapLetE = cB[0] < 17.6 ? cB[0] : (18.0 + clamp(Math.round((cB[0] - 18.0) / 4.125), 0, 21) * 4.125);
        pts.push([snapLetE, cA[1]]);
        pts.push([snapLetE, cB[1]]);
      }
    }
    pts.push(cB, [stopB.east, stopB.north]);
    return pts;
  }

  const houseByAddr = {};
  for (let hi = 0; hi < BOOK_HOUSES.length; hi++) {
    houseByAddr[BOOK_HOUSES[hi].addr] = BOOK_HOUSES[hi];
  }
  const landmarkById = {};
  for (let li2 = 0; li2 < LANDMARKS.length; li2++) {
    landmarkById[LANDMARKS[li2].id] = LANDMARKS[li2];
  }

  const WALKING_TOURS = WALKING_TOURS_SPEC.map(function (spec) {
    const hydratedStops = spec.stops.map(function (st, idx) {
      if (st.landmarkId) {
        const lm = landmarkById[st.landmarkId];
        return {
          index: idx,
          kind: 'landmark',
          landmark: lm,
          house: null,
          title: lm.name,
          addr: lm.address,
          yr: lm.yearBuilt,
          yrEnd: lm.yearEnd || 9999,
          style: lm.style,
          creator: '',
          east: lm.east,
          north: lm.north,
          orient: 'S',
          elevFt: Math.round(getElevationFeet(lm.east, lm.north)),
          note: st.note,
          bookDesc: lm.summary
        };
      }
      const bh = houseByAddr[st.addr];
      const creators = [];
      if (bh.arch) creators.push('Arch: ' + bh.arch);
      if (bh.bldr) creators.push('Bldr: ' + bh.bldr);
      return {
        index: idx,
        kind: 'house',
        house: bh,
        landmark: null,
        title: bh.owner + ' House',
        addr: bh.addr,
        yr: bh.yr,
        yrEnd: 9999,
        style: bh.style,
        creator: creators.join(' · '),
        east: bh.east,
        north: bh.north,
        orient: bh.orient,
        elevFt: Math.round(getElevationFeet(bh.east, bh.north)),
        note: st.note,
        bookDesc: bh.desc
      };
    });

    const legs = [];
    const fullPath = [];
    let totalUnits = 0;
    let totalClimbFt = 0;

    for (let s = 0; s < hydratedStops.length - 1; s++) {
      const leg = routePlatDStreetLeg(hydratedStops[s], hydratedStops[s + 1]);
      legs.push(leg);
      for (let p = 0; p < leg.length; p++) {
        if (s > 0 && p === 0) continue;
        fullPath.push(leg[p]);
      }
      for (let p = 0; p < leg.length - 1; p++) {
        totalUnits += Math.hypot(leg[p + 1][0] - leg[p][0], leg[p + 1][1] - leg[p][1]);
      }
      const dElev = hydratedStops[s + 1].elevFt - hydratedStops[s].elevFt;
      if (dElev > 0) totalClimbFt += dElev;
    }

    return {
      id: spec.id,
      title: spec.title,
      eraSpan: spec.eraSpan,
      themeColor: spec.themeColor,
      hexColor: spec.hexColor,
      defaultYear: spec.defaultYear,
      summary: spec.summary,
      stops: hydratedStops,
      legs: legs,
      fullPath: fullPath,
      distanceMiles: (totalUnits * 100 / 5280).toFixed(2),
      climbFt: totalClimbFt
    };
  });

  global.SLCGeography = {
    WORLD_BOUNDS: WORLD_BOUNDS,
    BASE_ELEV_FT: BASE_ELEV_FT,
    VERT_SCALE: VERT_SCALE,
    PLAT_D_LETTERS: PLAT_D_LETTERS,
    HISTORICAL_ERAS: HISTORICAL_ERAS,
    LANDMARKS: LANDMARKS,
    BOOK_HOUSES: BOOK_HOUSES,
    blockPlan: blockPlan,
    BOOK_STYLE_GROUPS: BOOK_STYLE_GROUPS,
    WALKING_TOURS: WALKING_TOURS,
    letterEast: letterEast,
    avenueNorth: avenueNorth,
    formatAvenueName: formatAvenueName,
    formatLetterName: formatLetterName,
    canyonCenterEast: canyonCenterEast,
    canyonHalfWidth: canyonHalfWidth,
    getElevationFeet: getElevationFeet,
    getTerrainY: getTerrainY,
    getSlopePercent: getSlopePercent,
    isInsideCemetery: isInsideCemetery,
    isInsidePark: isInsidePark,
    isInsideCanyon: isInsideCanyon,
    isBuildableAvenuesPoint: isBuildableAvenuesPoint,
    generateWorldData: generateWorldData
  };
})(window);
