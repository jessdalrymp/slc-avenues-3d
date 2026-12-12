# ============================================================================
# Salt Lake City & The Avenues (1847-2026) - Scene JSON Extractor for Blender
# Parses ..\src\geography.js and exports UTF-8 (no BOM) avenues_scene_data.json
# ============================================================================
$ErrorActionPreference = 'Stop'
$Inv = [System.Globalization.CultureInfo]::InvariantCulture

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$geoPath   = Join-Path (Split-Path -Parent $scriptDir) 'src\geography.js'
$outPath   = Join-Path $scriptDir 'avenues_scene_data.json'

if (-not (Test-Path $geoPath)) {
    throw "Cannot find geography.js at: $geoPath"
}

Write-Host "[1/5] Reading $geoPath ..."
$geoText = [System.IO.File]::ReadAllText($geoPath, [System.Text.Encoding]::UTF8)

# ----------------------------------------------------------------------------
# 1. Extract core constants from geography.js
# ----------------------------------------------------------------------------
function Get-JsNumber([string]$text, [string]$pattern, [double]$fallback) {
    $m = [regex]::Match($text, $pattern)
    if ($m.Success) {
        return [double]::Parse($m.Groups[1].Value, [System.Globalization.CultureInfo]::InvariantCulture)
    }
    return $fallback
}

$eastMin    = Get-JsNumber $geoText 'eastMin:\s*([-\d\.]+)' -20.0
$eastMax    = Get-JsNumber $geoText 'eastMax:\s*([-\d\.]+)' 124.0
$northMin   = Get-JsNumber $geoText 'northMin:\s*([-\d\.]+)' -22.0
$northMax   = Get-JsNumber $geoText 'northMax:\s*([-\d\.]+)' 104.0
$baseElevFt = Get-JsNumber $geoText 'const\s+BASE_ELEV_FT\s*=\s*([-\d\.]+)' 4290.0
$vertScale  = Get-JsNumber $geoText 'const\s+VERT_SCALE\s*=\s*([-\d\.]+)' 0.0138

# ----------------------------------------------------------------------------
# 2. Exact Wasatch & City Creek elevation formulas from geography.js
# ----------------------------------------------------------------------------
function Clamp-Val([double]$v, [double]$lo, [double]$hi) {
    if ($v -lt $lo) { return $lo }
    if ($v -gt $hi) { return $hi }
    return $v
}

function Smoothstep-Val([double]$edge0, [double]$edge1, [double]$x) {
    $t = Clamp-Val (($x - $edge0) / ($edge1 - $edge0)) 0.0 1.0
    return $t * $t * (3.0 - 2.0 * $t)
}

function Lerp-Val([double]$a, [double]$b, [double]$t) {
    return $a + ($b - $a) * $t
}

function Get-CanyonCenterEast([double]$north) {
    if ($north -le 2.0) {
        return 12.2 + ($north - 2.0) * 0.22
    }
    $n = $north - 2.0
    return (
        12.2 +
        0.16 * $n +
        0.0039 * $n * $n -
        0.000013 * $n * $n * $n +
        1.6 * [Math]::Sin($n * 0.095)
    )
}

function Get-CanyonHalfWidth([double]$north) {
    if ($north -lt 1.0) { return 2.4 }
    return (Clamp-Val (3.2 + $north * 0.085) 3.2 11.5)
}

function Get-ElevationFeet([double]$east, [double]$north) {
    $elev = 4324.0 + (Clamp-Val ($east + 16.0) 0.0 145.0) * 1.42 + (Clamp-Val $north -22.0 0.0) * 0.85

    if ($north -gt -2.0) {
        $lowerBluff = 48.0 * (Smoothstep-Val 0.0 7.5 $north)
        $steadySlope = [Math]::Max(0.0, $north) * 8.15
        $eastBenchBoost = (Smoothstep-Val 14.0 115.0 $east) * (Smoothstep-Val -2.0 28.0 $north) * 115.0
        $elev += $lowerBluff + $steadySlope + $eastBenchBoost

        $shelfFlatten = -46.0 * [Math]::Exp(-[Math]::Pow(($north - 77.0) / 6.5, 2.0)) * (Smoothstep-Val 25.0 65.0 $east)
        $elev += $shelfFlatten

        if ($north -gt 70.0) {
            $fh = $north - 70.0
            $surge = [Math]::Pow($fh, 1.58) * 3.85 * (0.65 + 0.55 * (Smoothstep-Val 15.0 95.0 $east))
            $ridges =
                58.0 * [Math]::Sin($east * 0.135 + $north * 0.04) * (Smoothstep-Val 72.0 92.0 $north) +
                34.0 * [Math]::Cos($east * 0.24 - $north * 0.09) * (Smoothstep-Val 74.0 96.0 $north)
            $elev += $surge + $ridges
        }
    }

    $dxW = ($east - 83.0) * 0.92
    $dnW = ($north - 98.5) * 1.08
    $dPeakWSq = $dxW * $dxW + $dnW * $dnW

    $dxE = ($east - 98.0) * 0.90
    $dnE = ($north - 99.5) * 1.08
    $dPeakESq = $dxE * $dxE + $dnE * $dnE

    $elev += 440.0 * [Math]::Exp(-$dPeakWSq / 185.0)
    $elev += 485.0 * [Math]::Exp(-$dPeakESq / 205.0)

    $capMask =
        (1.0 - (Smoothstep-Val 9.5 15.0 $east)) *
        (Smoothstep-Val -2.0 16.0 $east) *
        (Smoothstep-Val 8.5 17.5 $north) *
        (1.0 - (Smoothstep-Val 35.0 48.0 $north))
    $capTarget = 4536.0 + ($north - 24.0) * 1.6
    $elev = Lerp-Val $elev ([Math]::Max($elev, $capTarget)) ($capMask * 0.85)

    $dxEn = ($east - 3.5) * 0.88
    $dnEn = ($north - 74.0) * 0.85
    $dEnsignSq = $dxEn * $dxEn + $dnEn * $dnEn
    $ensignRidge =
        235.0 *
        [Math]::Exp(-[Math]::Pow(($east - 4.8) / 11.5, 2.0)) *
        (Smoothstep-Val 28.0 58.0 $north) *
        (1.0 - (Smoothstep-Val 78.0 98.0 $north))
    $elev += $ensignRidge + 490.0 * [Math]::Exp(-$dEnsignSq / 145.0)

    if ($north -gt 0.5) {
        $cEast = Get-CanyonCenterEast $north
        $halfW = Get-CanyonHalfWidth $north
        $dist = [Math]::Abs($east - $cEast)
        if ($dist -lt ($halfW * 2.4)) {
            $creekBedFt = 4338.0 + [Math]::Max(0.0, $north - 1.0) * 7.65
            $profile = [Math]::Exp(-[Math]::Pow($dist / ($halfW * 0.82), 2.15))
            $canyonInfluence = (Smoothstep-Val 0.5 6.5 $north) * $profile
            if ($elev -gt $creekBedFt) {
                $elev = Lerp-Val $elev $creekBedFt ($canyonInfluence * 0.93)
            }
        }
    }

    $dryGulchDist = [Math]::Abs($east - (107.0 + ($north - 35.0) * 0.16))
    if ($north -gt 34.0 -and $dryGulchDist -lt 9.0) {
        $elev -= 52.0 * [Math]::Exp(-[Math]::Pow($dryGulchDist / 4.2, 2.0)) * (Smoothstep-Val 34.0 54.0 $north)
    }

    return $elev
}

function Get-TerrainY([double]$east, [double]$north) {
    return ((Get-ElevationFeet $east $north) - $baseElevFt) * $vertScale
}

function Get-TerrainZone([double]$east, [double]$north) {
    # 1 = Canyon, 2 = City Cemetery, 3 = Park, 0 = Bench / Valley
    if ($east -ge 71.8 -and $east -le 100.3 -and $north -ge 16.7 -and $north -le 45.2) {
        if (-not ($east -le 79.7 -and $north -ge 28.9 -and $north -le 37.2)) {
            return 2
        }
    }
    if (($east -ge 67.6 -and $east -le 79.7 -and $north -ge 28.9 -and $north -le 37.1) -or
        ($north -ge 9.0 -and $north -le 34.0 -and [Math]::Abs($east - (Get-CanyonCenterEast $north)) -lt 2.9) -or
        ($east -ge 51.2 -and $east -le 59.1 -and $north -ge 45.5 -and $north -le 49.4) -or
        ($east -ge 100.4 -and $east -le 104.6 -and $north -ge 0.2 -and $north -le 4.0) -or
        ($east -ge 105.0 -and $east -le 114.5 -and $north -ge 39.5 -and $north -le 48.5) -or
        ($east -ge 4.5 -and $east -le 11.3 -and $north -ge 21.5 -and $north -le 30.5)) {
        return 3
    }
    if ($north -ge 3.0 -and [Math]::Abs($east - (Get-CanyonCenterEast $north)) -lt ((Get-CanyonHalfWidth $north) * 0.92)) {
        return 1
    }
    return 0
}

# ----------------------------------------------------------------------------
# 3. Sample 121 x 105 Elevation Grid across WORLD_BOUNDS
# ----------------------------------------------------------------------------
Write-Host "[2/5] Sampling 121 x 105 Wasatch & City Creek elevation grid ..."
$gridCols = 121
$gridRows = 105
$eastStep = ($eastMax - $eastMin) / ($gridCols - 1)
$northStep = ($northMax - $northMin) / ($gridRows - 1)

$elevFtFlat  = New-Object 'System.Collections.Generic.List[double]' ($gridCols * $gridRows)
$terrainYFlat = New-Object 'System.Collections.Generic.List[double]' ($gridCols * $gridRows)
$zoneFlat    = New-Object 'System.Collections.Generic.List[int]' ($gridCols * $gridRows)
$minElevFt = 99999.0
$maxElevFt = -99999.0

for ($r = 0; $r -lt $gridRows; $r++) {
    $n = $northMin + $r * $northStep
    for ($c = 0; $c -lt $gridCols; $c++) {
        $e = $eastMin + $c * $eastStep
        $ft = Get-ElevationFeet $e $n
        if ($ft -lt $minElevFt) { $minElevFt = $ft }
        if ($ft -gt $maxElevFt) { $maxElevFt = $ft }
        $ty = ($ft - $baseElevFt) * $vertScale
        $zn = Get-TerrainZone $e $n
        $elevFtFlat.Add([Math]::Round($ft, 2))
        $terrainYFlat.Add([Math]::Round($ty, 4))
        $zoneFlat.Add($zn)
    }
}

# ----------------------------------------------------------------------------
# 4. Build Plat A & Plat D Streets, Waterways, 1880 Canal, 1853 Wall & Trolleys
# ----------------------------------------------------------------------------
Write-Host "[3/5] Building Plat A/D street centerlines, City Creek, 1880 Canal, 1853 Wall & trolley lines ..."
$platDLetters = @('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','Virginia')

function Get-LetterEast([int]$idx) { return 18.0 + $idx * 4.125 }
function Get-AvenueNorth([int]$aveIdx) { return $aveIdx * 4.125 }

$roads = New-Object 'System.Collections.Generic.List[object]'

# Plat A East-West streets
$roads.Add([ordered]@{ name = '200 South'; type = 'platA'; width = 0.88; yearBuilt = 1848; path = @(@(-18.0, -15.84), @(26.0, -15.84)) })
$roads.Add([ordered]@{ name = '100 South'; type = 'platA'; width = 0.88; yearBuilt = 1848; path = @(@(-18.0, -7.92), @(26.0, -7.92)) })
$roads.Add([ordered]@{ name = 'South Temple (Brigham St)'; type = 'southTemple'; width = 0.95; yearBuilt = 1847; path = @(@(-18.0, 0.0), @(116.0, 0.0)) })
$roads.Add([ordered]@{ name = 'North Temple'; type = 'platA'; width = 0.84; yearBuilt = 1848; path = @(@(-18.0, 7.92), @(11.5, 7.92)) })
$roads.Add([ordered]@{ name = '200 North'; type = 'platA'; width = 0.72; yearBuilt = 1852; path = @(@(-14.0, 15.84), @(11.8, 15.84)) })
$roads.Add([ordered]@{ name = '300 North (Capitol Approach)'; type = 'platA'; width = 0.70; yearBuilt = 1875; path = @(@(1.5, 22.0), @(12.5, 22.0)) })
$roads.Add([ordered]@{ name = 'Exchange Place'; type = 'platA'; width = 0.48; yearBuilt = 1908; path = @(@(0.0, -18.2), @(7.92, -18.2)) })
$roads.Add([ordered]@{ name = '100 South East Corridor'; type = 'platA'; width = 0.74; yearBuilt = 1872; path = @(@(26.0, -7.92), @(114.0, -7.92)) })
$roads.Add([ordered]@{ name = '200 South East Corridor'; type = 'platA'; width = 0.74; yearBuilt = 1878; path = @(@(26.0, -15.84), @(114.0, -15.84)) })

# Plat A North-South streets
$platANS = @(
    @{ name = '200 West'; e = -15.84; nMax = 18.0; yr = 1849 },
    @{ name = 'West Temple'; e = -7.92; nMax = 20.0; yr = 1847 },
    @{ name = 'Main Street (East Temple)'; e = 0.0; nMax = 22.0; yr = 1847 },
    @{ name = 'State Street (100 East)'; e = 7.92; nMax = 24.5; yr = 1847 },
    @{ name = '200 East'; e = 15.84; nMax = 0.2; yr = 1850 }
)
foreach ($st in $platANS) {
    $roads.Add([ordered]@{ name = $st.name; type = 'platA'; width = 0.88; yearBuilt = $st.yr; path = @(@($st.e, -21.0), @($st.e, $st.nMax)) })
}
for ($blk = 3; $blk -le 14; $blk++) {
    $e = [Math]::Round($blk * 7.92, 3)
    $roads.Add([ordered]@{ name = "$($blk * 100) East"; type = 'platA'; width = 0.74; yearBuilt = (1855 + $blk * 2); path = @(@($e, -21.0), @($e, 0.0)) })
}

# Canyon Road
$canyonPts = New-Object 'System.Collections.Generic.List[object]'
for ($n = 0.0; $n -le 82.0; $n += 2.5) {
    $ce = [Math]::Round((Get-CanyonCenterEast $n) + 0.85, 3)
    $canyonPts.Add(@($ce, [Math]::Round($n, 3)))
}
$roads.Add([ordered]@{ name = 'Canyon Road'; type = 'canyon'; width = 0.42; yearBuilt = 1855; path = $canyonPts })

# Plat D Numbered Avenues (1st..18th)
for ($ave = 1; $ave -le 18; $ave++) {
    $n = [Math]::Round((Get-AvenueNorth $ave), 3)
    $suffix = if ($ave -eq 1) { 'st' } elseif ($ave -eq 2) { 'nd' } elseif ($ave -eq 3) { 'rd' } else { 'th' }
    $aveName = "$ave$suffix Avenue"
    $isTransit = ($ave -eq 3 -or $ave -eq 6 -or $ave -eq 9)
    $rimE = (Get-CanyonCenterEast $n) + (Get-CanyonHalfWidth $n) * 0.96 + 0.8
    $startE = if ($ave -eq 1) { 15.6 } else { [Math]::Max(18.0, $rimE) }
    $endE = 104.625
    if ($ave -ge 12) {
        $shrink = ($ave - 11) * 1.45
        $startE = [Math]::Max($rimE, 41.0 + $shrink * 0.85)
        $endE = 82.5 - $shrink * 0.95
    }
    $startE = [Math]::Round($startE, 3)
    $endE   = [Math]::Round($endE, 3)

    $yr = if ($ave -le 4) { 1857 } elseif ($ave -le 7) { 1865 + ($ave - 4) * 4 } elseif ($ave -le 11) { 1882 + ($ave - 7) * 4 } else { 1948 + ($ave - 11) * 3 }

    if ($ave -ge 5 -and $ave -le 10 -and $endE -gt 71.625) {
        $roads.Add([ordered]@{ name = $aveName; type = $(if ($isTransit) { 'avenueBlvd' } else { 'platD' }); width = $(if ($isTransit) { 0.68 } else { 0.48 }); yearBuilt = $yr; path = @(@($startE, $n), @(71.625, $n)) })
        $roads.Add([ordered]@{ name = "$aveName (Cemetery Lane)"; type = 'cemeteryLane'; width = 0.26; yearBuilt = (1865 + $ave); path = @(@(71.625, $n), @(100.5, $n)) })
        $roads.Add([ordered]@{ name = "$aveName (East)"; type = 'platD'; width = $(if ($isTransit) { 0.62 } else { 0.48 }); yearBuilt = ($yr + 6); path = @(@(100.5, $n), @($endE, $n)) })
    } else {
        $rtype = if ($isTransit) { 'avenueBlvd' } elseif ($ave -ge 12) { 'upperAves' } else { 'platD' }
        $rwidth = if ($isTransit) { 0.68 } elseif ($ave -ge 12) { 0.42 } else { 0.48 }
        $roads.Add([ordered]@{ name = $aveName; type = $rtype; width = $rwidth; yearBuilt = $yr; path = @(@($startE, $n), @($endE, $n)) })
    }
}

# Plat D Lettered Streets (A..Virginia)
for ($i = 0; $i -lt $platDLetters.Count; $i++) {
    $e = [Math]::Round((Get-LetterEast $i), 3)
    $ltr = $platDLetters[$i]
    $stName = if ($ltr -eq 'Virginia') { 'Virginia Street' } else { "$ltr Street" }
    $isMajor = ($i -eq 1 -or $i -eq 4 -or $i -eq 8 -or $i -eq 13 -or $i -eq 21)
    $maxAve = 11
    if ($i -ge 6 -and $i -le 15) {
        $maxAve = [int][Math]::Round((Clamp-Val (18.5 - [Math]::Abs($i - 10.5) * 1.35) 11.0 18.0))
    }
    $maxN = Get-AvenueNorth $maxAve
    for ($testN = 4.0; $testN -le $maxN; $testN += 1.0) {
        if ($e -lt ((Get-CanyonCenterEast $testN) + (Get-CanyonHalfWidth $testN) * 0.96 + 0.7)) {
            $maxN = [Math]::Max(0.0, $testN - 1.0)
            break
        }
    }
    if ($maxN -le 0.5) { continue }
    $maxN = [Math]::Round($maxN, 3)
    $yr = if ($i -le 7) { 1857 } elseif ($i -le 13) { 1862 + ($i - 7) * 2 } else { 1875 + ($i - 13) * 2 }

    if ($i -ge 14 -and $i -le 19) {
        $n4  = [Math]::Round((Get-AvenueNorth 4), 3)
        $n11 = [Math]::Round((Get-AvenueNorth 11), 3)
        $roads.Add([ordered]@{ name = $stName; type = 'platD'; width = 0.48; yearBuilt = $yr; path = @(@($e, 0.0), @($e, $n4)) })
        $roads.Add([ordered]@{ name = "$stName (Cemetery Lane)"; type = 'cemeteryLane'; width = 0.25; yearBuilt = 1870; path = @(@($e, $n4), @($e, $n11)) })
    } else {
        $rwidth = if ($i -eq 21) { 0.72 } elseif ($isMajor) { 0.58 } else { 0.48 }
        $roads.Add([ordered]@{ name = $stName; type = $(if ($isMajor) { 'avenueBlvd' } else { 'platD' }); width = $rwidth; yearBuilt = $yr; path = @(@($e, 0.0), @($e, $maxN)) })
    }
}

# East Bench & Bonneville Shoreline Trail
$roads.Add([ordered]@{ name = 'Fort Douglas Military Road'; type = 'platD'; width = 0.55; yearBuilt = 1864; path = @(@(104.625, 12.375), @(112.0, 13.5), @(120.0, 17.5)) })
$roads.Add([ordered]@{ name = 'Federal Heights Boulevard'; type = 'platD'; width = 0.46; yearBuilt = 1918; path = @(@(104.625, 24.75), @(116.0, 26.0)) })

$bstPts = New-Object 'System.Collections.Generic.List[object]'
for ($e = 12.0; $e -le 118.0; $e += 3.0) {
    if ([Math]::Abs($e - (Get-CanyonCenterEast 78.0)) -lt 7.0) { continue }
    $bn = 78.5 + 3.2 * [Math]::Sin($e * 0.065) + $(if ($e -gt 75.0) { ($e - 75.0) * 0.12 } else { 0.0 })
    $bstPts.Add(@([Math]::Round($e, 3), [Math]::Round($bn, 3)))
}
$roads.Add([ordered]@{ name = 'Bonneville Shoreline Trail'; type = 'trail'; width = 0.30; yearBuilt = 1990; path = $bstPts })

# Waterways & Canals
$waterLines = New-Object 'System.Collections.Generic.List[object]'
$creekPts = New-Object 'System.Collections.Generic.List[object]'
for ($n = 100.0; $n -ge 1.5; $n -= 1.8) {
    $creekPts.Add(@([Math]::Round((Get-CanyonCenterEast $n), 3), [Math]::Round($n, 3)))
}
$creekPts.Add(@(10.5, 0.2))
$creekPts.Add(@(5.5, -3.5))
$creekPts.Add(@(-2.0, -9.0))
$creekPts.Add(@(-12.0, -16.0))
$waterLines.Add([ordered]@{ name = 'City Creek'; type = 'creek'; width = 0.65; yearBuilt = 1847; yearEnd = 9999; path = $creekPts })
$waterLines.Add([ordered]@{ name = '1847 Pioneer Irrigation Ditch'; type = 'ditch'; width = 0.32; yearBuilt = 1847; yearEnd = 1912; path = @(@(11.2, 2.5), @(7.92, 0.3), @(0.2, 0.3), @(0.2, -16.0)) })
$waterLines.Add([ordered]@{
    name = '1854 Twentieth Ward Ditch (4th Ave)'; type = 'ditch'; width = 0.28; yearBuilt = 1854; yearEnd = 1906;
    path = @(@([Math]::Round((Get-CanyonCenterEast 17.0), 3), 17.0), @(18.0, 16.30), @(59.25, 16.30))
})
$canalStartE = (Get-CanyonCenterEast 27.0) + 0.6
$waterLines.Add([ordered]@{
    name = '1880-1884 6th Avenue Pipeline & Canal'; type = 'canal'; width = 0.42; yearBuilt = 1880; yearEnd = 9999;
    path = @(@([Math]::Round((Get-CanyonCenterEast 32.0), 3), 32.0), @([Math]::Round($canalStartE + 1.8, 3), 26.5), @(20.0, 24.95), @(45.0, 24.95), @(75.0, 24.95))
})

# 1853 Adobe Wall
$walls = @(
    [ordered]@{ name = '1853 Adobe Wall (West of D St Cattle Gate)'; height = 0.28; width = 0.22; yearBuilt = 1853; yearEnd = 1886; path = @(@(17.5, 16.5), @(29.85, 16.5)) },
    [ordered]@{ name = '1853 Adobe Wall (D St to N St & South Temple)'; height = 0.28; width = 0.22; yearBuilt = 1853; yearEnd = 1886; path = @(@(30.90, 16.5), @(53.0, 16.5), @(71.625, 16.5), @(71.625, 8.0), @(71.625, 0.4)) }
)

# 1872-1945 Streetcar / Trolley Lines
$trolleyRoutes = @(
    [ordered]@{
        name = '1872 Mule-Drawn Streetcar (E St & 3rd Ave)'; yearBuilt = 1872; yearEnd = 1888; color = @(0.78, 0.56, 0.26);
        path = @(@(0.0, 0.0), @(34.5, 0.0), @(34.5, 12.375), @(55.0, 12.375))
    },
    [ordered]@{
        name = '3rd Avenue - Fort Douglas Line'; yearBuilt = 1889; yearEnd = 1945; color = @(0.96, 0.65, 0.14);
        path = @(@(0.0, -16.0), @(0.0, 0.0), @(34.5, 0.0), @(34.5, 12.375), @(70.0, 12.375), @(104.625, 12.375), @(118.0, 17.2))
    },
    [ordered]@{
        name = '6th Avenue Hillside Line (2nd Ave / B St / 6th Ave to N St)'; yearBuilt = 1890; yearEnd = 1943; color = @(0.94, 0.48, 0.18);
        path = @(@(0.0, 0.0), @(18.0, 8.25), @(22.125, 8.25), @(22.125, 24.75), @(48.0, 24.75), @(71.625, 24.75))
    },
    [ordered]@{
        name = '9th Avenue - LDS Hospital & K St Line'; yearBuilt = 1906; yearEnd = 1941; color = @(0.90, 0.74, 0.22);
        path = @(@(22.125, 24.75), @(22.125, 37.125), @(59.25, 37.125), @(59.25, 24.75))
    },
    [ordered]@{
        name = '1st Avenue - Popperton Rapid Transit Line'; yearBuilt = 1891; yearEnd = 1939; color = @(0.88, 0.56, 0.24);
        path = @(@(15.84, 0.0), @(18.0, 4.125), @(96.375, 4.125))
    }
)

# 8 Curated Historical Eras & Camera Presets
$eras = @(
    [ordered]@{ id = 'founding'; startYear = 1847; endYear = 1852; defaultYear = 1849; shortLabel = '1847 Founding'; title = 'Pioneer Arrival & The Plat of Zion'; camera = [ordered]@{ targetEast = 16.0; targetNorth = 12.0; yaw = -0.45; pitch = 0.58; distance = 108.0 } },
    [ordered]@{ id = 'plat-d'; startYear = 1853; endYear = 1869; defaultYear = 1863; shortLabel = '1857 Plat D'; title = 'Plat D Survey & Brigham Young Wall'; camera = [ordered]@{ targetEast = 36.0; targetNorth = 11.0; yaw = -0.35; pitch = 0.62; distance = 86.0 } },
    [ordered]@{ id = 'water-boom'; startYear = 1870; endYear = 1888; defaultYear = 1884; shortLabel = '1880 Canal'; title = 'The 6th Avenue Canal & Victorian Awakening'; camera = [ordered]@{ targetEast = 42.0; targetNorth = 20.0; yaw = -0.42; pitch = 0.54; distance = 78.0 } },
    [ordered]@{ id = 'streetcars'; startYear = 1889; endYear = 1909; defaultYear = 1909; shortLabel = '1890s Trolleys'; title = 'Electric Streetcars & Grand Monuments'; camera = [ordered]@{ targetEast = 30.0; targetNorth = 11.0; yaw = -0.42; pitch = 0.44; distance = 66.0 } },
    [ordered]@{ id = 'capitol-craftsman'; startYear = 1910; endYear = 1939; defaultYear = 1928; shortLabel = '1916 Capitol'; title = 'Capitol Crown, Early Skyscrapers & Craftsman Boom'; camera = [ordered]@{ targetEast = 26.0; targetNorth = 18.0; yaw = 0.30; pitch = 0.46; distance = 84.0 } },
    [ordered]@{ id = 'postwar'; startYear = 1940; endYear = 1977; defaultYear = 1973; shortLabel = '1960 Foothills'; title = 'Automobile Shift & Upper Foothill Climb'; camera = [ordered]@{ targetEast = 52.0; targetNorth = 36.0; yaw = -0.46; pitch = 0.51; distance = 96.0 } },
    [ordered]@{ id = 'preservation'; startYear = 1978; endYear = 1999; defaultYear = 1998; shortLabel = '1978 Historic'; title = 'Historic District, White Chapel & Modern Skyline'; camera = [ordered]@{ targetEast = 44.0; targetNorth = 24.0; yaw = -0.40; pitch = 0.49; distance = 106.0 } },
    [ordered]@{ id = 'today'; startYear = 2000; endYear = 2026; defaultYear = 2026; shortLabel = '2026 Today'; title = 'Modern Living Heritage & 21st-Century Skyline'; camera = [ordered]@{ targetEast = 42.0; targetNorth = 22.0; yaw = -0.44; pitch = 0.48; distance = 110.0 } }
)

# ----------------------------------------------------------------------------
# 5. Parse all 33 LANDMARKS from geography.js
# ----------------------------------------------------------------------------
Write-Host "[4/5] Parsing 33 LANDMARKS and 720 BOOK_HOUSES from geography.js ..."

function Unescape-JsSingleQuoted([string]$s) {
    $sb = New-Object System.Text.StringBuilder
    $i = 0
    while ($i -lt $s.Length) {
        $ch = $s[$i]
        if ($ch -eq '\' -and ($i + 1) -lt $s.Length) {
            $nx = $s[$i + 1]
            if ($nx -eq "'") { [void]$sb.Append("'"); $i += 2; continue }
            elseif ($nx -eq '"') { [void]$sb.Append('"'); $i += 2; continue }
            elseif ($nx -eq '\') { [void]$sb.Append('\'); $i += 2; continue }
            elseif ($nx -eq 'n') { [void]$sb.Append("`n"); $i += 2; continue }
        }
        [void]$sb.Append($ch)
        $i++
    }
    return $sb.ToString()
}

$lmStart = $geoText.IndexOf('const LANDMARKS = [')
if ($lmStart -lt 0) { throw "Could not locate 'const LANDMARKS = [' in geography.js" }
$lmEnd = $geoText.IndexOf('];', $lmStart)
$lmSection = $geoText.Substring($lmStart, $lmEnd - $lmStart + 2)

# Split into top-level { ... } blocks inside LANDMARKS
$landmarks = New-Object 'System.Collections.Generic.List[object]'
$lmObjMatches = [regex]::Matches($lmSection, '(?s)\{\s*id:\s*''[^'']+''.*?\n\s{4}\}')
foreach ($om in $lmObjMatches) {
    $blk = $om.Value
    $id      = ([regex]::Match($blk, "id:\s*'((?:\\'|[^'])*)'")).Groups[1].Value
    $name    = Unescape-JsSingleQuoted ([regex]::Match($blk, "name:\s*'((?:\\'|[^'])*)'")).Groups[1].Value
    $yrBuilt = [int]([regex]::Match($blk, "yearBuilt:\s*(\d+)")).Groups[1].Value
    $yrEndM  = [regex]::Match($blk, "yearEnd:\s*(\d+)")
    $yrEnd   = if ($yrEndM.Success) { [int]$yrEndM.Groups[1].Value } else { 9999 }
    $cat     = ([regex]::Match($blk, "category:\s*'((?:\\'|[^'])*)'")).Groups[1].Value
    $eastVal = [double]::Parse(([regex]::Match($blk, "east:\s*([-\d\.]+)")).Groups[1].Value, $Inv)
    $northVal= [double]::Parse(([regex]::Match($blk, "north:\s*([-\d\.]+)")).Groups[1].Value, $Inv)
    $addr    = Unescape-JsSingleQuoted ([regex]::Match($blk, "address:\s*'((?:\\'|[^'])*)'")).Groups[1].Value
    $style   = Unescape-JsSingleQuoted ([regex]::Match($blk, "style:\s*'((?:\\'|[^'])*)'")).Groups[1].Value
    $summary = Unescape-JsSingleQuoted ([regex]::Match($blk, "summary:\s*'((?:\\'|[^'])*)'")).Groups[1].Value

    $camYaw  = [double]::Parse(([regex]::Match($blk, "yaw:\s*([-\d\.]+)")).Groups[1].Value, $Inv)
    $camPitch= [double]::Parse(([regex]::Match($blk, "pitch:\s*([-\d\.]+)")).Groups[1].Value, $Inv)
    $camDist = [double]::Parse(([regex]::Match($blk, "distance:\s*([-\d\.]+)")).Groups[1].Value, $Inv)

    $elevFt  = Get-ElevationFeet $eastVal $northVal
    $baseY   = ($elevFt - $baseElevFt) * $vertScale

    $landmarks.Add([ordered]@{
        id        = $id
        name      = $name
        yearBuilt = $yrBuilt
        yearEnd   = $yrEnd
        category  = $cat
        east      = $eastVal
        north     = $northVal
        elevFt    = [Math]::Round($elevFt, 2)
        baseY     = [Math]::Round($baseY, 4)
        address   = $addr
        style     = $style
        summary   = $summary
        camera    = [ordered]@{ yaw = $camYaw; pitch = $camPitch; distance = $camDist }
    })
}

if ($landmarks.Count -ne 33) {
    throw "Expected 33 LANDMARKS, but parsed $($landmarks.Count)"
}

# ----------------------------------------------------------------------------
# 6. Parse all 720 BOOK_HOUSES_RAW tuples from geography.js
# ----------------------------------------------------------------------------
function Parse-JsTupleLine([string]$line) {
    $trimmed = $line.Trim()
    if ($trimmed.EndsWith(',')) { $trimmed = $trimmed.Substring(0, $trimmed.Length - 1).Trim() }
    if ($trimmed.StartsWith('[') -and $trimmed.EndsWith(']')) {
        $inner = $trimmed.Substring(1, $trimmed.Length - 2)
    } else {
        throw "Malformed tuple line: $line"
    }

    $fields = New-Object 'System.Collections.Generic.List[string]'
    $types  = New-Object 'System.Collections.Generic.List[string]'
    $sb = New-Object System.Text.StringBuilder
    $inStr = $false
    $wasStr = $false
    $len = $inner.Length
    $idx = 0

    while ($idx -lt $len) {
        $ch = $inner[$idx]
        if ($inStr) {
            if ($ch -eq '\' -and ($idx + 1) -lt $len) {
                $nx = $inner[$idx + 1]
                if ($nx -eq "'") { [void]$sb.Append("'") }
                elseif ($nx -eq '"') { [void]$sb.Append('"') }
                elseif ($nx -eq '\') { [void]$sb.Append('\') }
                elseif ($nx -eq 'n') { [void]$sb.Append("`n") }
                else { [void]$sb.Append($nx) }
                $idx += 2
                continue
            } elseif ($ch -eq "'") {
                $inStr = $false
                $idx++
                continue
            } else {
                [void]$sb.Append($ch)
                $idx++
                continue
            }
        } else {
            if ($ch -eq "'") {
                $inStr = $true
                $wasStr = $true
                $idx++
                continue
            } elseif ($ch -eq ',') {
                $val = if ($wasStr) { $sb.ToString() } else { $sb.ToString().Trim() }
                $fields.Add($val)
                $types.Add($(if ($wasStr) { 'str' } else { 'num' }))
                [void]$sb.Clear()
                $wasStr = $false
                $idx++
                continue
            } else {
                [void]$sb.Append($ch)
                $idx++
                continue
            }
        }
    }
    $lastVal = if ($wasStr) { $sb.ToString() } else { $sb.ToString().Trim() }
    $fields.Add($lastVal)
    $types.Add($(if ($wasStr) { 'str' } else { 'num' }))

    return ,$fields
}

function Get-StyleGroup([string]$style, [int]$flags) {
    $s = $style.ToLowerInvariant()
    if ((($flags -band 32) -ne 0) -or (($flags -band 64) -ne 0) -or $s.Contains('commercial') -or $s.Contains('row house')) {
        return 'Commercial & Apartments'
    }
    if ($s.Contains('dutch colonial')) { return 'Dutch Colonial' }
    if ($s.Contains('prairie')) { return 'Prairie School' }
    if ($s.Contains('four square')) { return 'American Four Square' }
    if ($s.Contains('moderne') -or $s.Contains('pueblo') -or $s.Contains('spanish') -or $s.Contains('mission') -or $s.Contains('mediterranean')) {
        return 'Spanish, Pueblo & Moderne'
    }
    if ($s.Contains('tudor') -or $s.Contains('english') -or $s.Contains('jacobethan') -or $s.Contains('swiss') -or $s.Contains('period')) {
        return 'Tudor & Period Revival'
    }
    if ($s.Contains('classical') -or $s.Contains('colonial') -or $s.Contains('georgian') -or $s.Contains('federal') -or $s.Contains('cape cod') -or $s.Contains('renaissance')) {
        return 'Classical & Colonial'
    }
    if ($s.Contains('bungalow') -or $s.Contains('craftsman')) { return 'Bungalow & Craftsman' }
    if ($s.Contains('vernacular') -or $s.Contains('greek revival')) { return 'Pioneer Vernacular' }
    return 'Victorian & Queen Anne'
}

$bhStart = $geoText.IndexOf('const BOOK_HOUSES_RAW = [')
if ($bhStart -lt 0) { throw "Could not locate 'const BOOK_HOUSES_RAW = [' in geography.js" }
$bhEnd = $geoText.IndexOf('];', $bhStart)
$bhSection = $geoText.Substring($bhStart, $bhEnd - $bhStart + 2)
$rawLines = ($bhSection -split "`r?`n") | Where-Object { $_ -match "^\s*\['" }

$bookHouses = New-Object 'System.Collections.Generic.List[object]' 720
$hid = 0
foreach ($line in $rawLines) {
    $f = Parse-JsTupleLine $line
    if ($f.Count -ne 16) {
        throw "House index $hid expected 16 tuple fields, got $($f.Count): $line"
    }
    $addr     = $f[0]
    $yr       = [int]::Parse($f[1], $Inv)
    $style    = $f[2]
    $arch     = $f[3]
    $bldr     = $f[4]
    $owner    = $f[5]
    $eastVal  = [double]::Parse($f[6], $Inv)
    $northVal = [double]::Parse($f[7], $Inv)
    $orient   = $f[8]
    $stories  = [double]::Parse($f[9], $Inv)
    $mat      = [int]::Parse($f[10], $Inv)
    $roof     = [int]::Parse($f[11], $Inv)
    $turret   = [int]::Parse($f[12], $Inv)
    $flags    = [int]::Parse($f[13], $Inv)
    $lotScale = [double]::Parse($f[14], $Inv)
    $desc     = $f[15]

    $elevFt = Get-ElevationFeet $eastVal $northVal
    $baseY  = ($elevFt - $baseElevFt) * $vertScale
    $photoFile = ('../photos/house_{0:D3}.jpg' -f $hid)

    $bookHouses.Add([ordered]@{
        id         = $hid
        addr       = $addr
        yr         = $yr
        style      = $style
        styleGroup = (Get-StyleGroup $style $flags)
        owner      = $owner
        arch       = $arch
        bldr       = $bldr
        east       = $eastVal
        north      = $northVal
        elevFt     = [Math]::Round($elevFt, 2)
        baseY      = [Math]::Round($baseY, 4)
        orient     = $orient
        stories    = $stories
        mat        = $mat
        roof       = $roof
        turret     = $turret
        flags      = $flags
        lotScale   = $lotScale
        photoFile  = $photoFile
        desc       = $desc
    })
    $hid++
}

if ($bookHouses.Count -ne 720) {
    throw "Expected 720 BOOK_HOUSES, but parsed $($bookHouses.Count)"
}

# ----------------------------------------------------------------------------
# 7. Assemble & write UTF-8 (no BOM) JSON
# ----------------------------------------------------------------------------
Write-Host "[5/5] Exporting UTF-8 (no BOM) JSON to $outPath ..."

$sceneData = [ordered]@{
    meta = [ordered]@{
        title            = 'Salt Lake City & The Avenues (1847-2026) - 3D Historical Dataset'
        source           = 'src/geography.js + LeSieur, The Avenues of Salt Lake City'
        worldUnitFeet    = 100.0
        worldUnitMeters  = 30.48
        baseElevFt       = $baseElevFt
        vertScale        = $vertScale
        minElevFt        = [Math]::Round($minElevFt, 2)
        maxElevFt        = [Math]::Round($maxElevFt, 2)
        coordinateNotes  = 'Blender Z-up ENU: (X = east, Y = north, Z = baseY). glTF 2.0 Y-up export maps automatically to WebGL (X = east, Y = baseY, Z = -north).'
        worldBounds      = [ordered]@{
            eastMin  = $eastMin
            eastMax  = $eastMax
            northMin = $northMin
            northMax = $northMax
        }
    }
    terrain = [ordered]@{
        cols      = $gridCols
        rows      = $gridRows
        eastMin   = $eastMin
        eastMax   = $eastMax
        northMin  = $northMin
        northMax  = $northMax
        eastStep  = [Math]::Round($eastStep, 6)
        northStep = [Math]::Round($northStep, 8)
        order     = 'row-major (r = 0..rows-1 from northMin to northMax, c = 0..cols-1 from eastMin to eastMax)'
        elevFt    = $elevFtFlat
        terrainY  = $terrainYFlat
        zone      = $zoneFlat
    }
    eras = $eras
    infrastructure = [ordered]@{
        roads         = $roads
        waterLines    = $waterLines
        walls         = $walls
        trolleyRoutes = $trolleyRoutes
    }
    landmarks  = $landmarks
    bookHouses = $bookHouses
}

$jsonText = $sceneData | ConvertTo-Json -Depth 12
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($outPath, $jsonText, $utf8NoBom)

$fileInfo = Get-Item $outPath
Write-Host ("SUCCESS: Wrote {0:N0} bytes to {1} (Landmarks: {2}, BookHouses: {3}, TerrainGrid: {4}x{5})" -f $fileInfo.Length, $outPath, $landmarks.Count, $bookHouses.Count, $gridCols, $gridRows)
