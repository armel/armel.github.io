'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'gps-map-poc.js'), 'utf8');
const regionSource = fs.readFileSync(path.join(root, 'js', 'gps-map-region.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'gps-map.css'), 'utf8');

test('reserves the final 640 KiB of the first 2 MiB for offline maps', () => {
  assert.match(html, /0x160000–0x1FFFFF · 640 KiB/);
  assert.match(html, /gps-map-plan\.js\?v=20/);
  assert.match(html, /gps-map-package\.js\?v=17/);
  assert.doesNotMatch(html, /1,384 KiB/);
});

test('starts the GPS-map selector at the requested reference position', () => {
  assert.match(html, /id="gpsMapLatitude"[^>]+value="46\.03107"/);
  assert.match(html, /id="gpsMapLongitude"[^>]+value="0\.19801"/);
});

test('uses a taller physical ratio and a thin black frame for the radio preview', () => {
  assert.match(html, /css\/gps-map\.css\?v=22/);
  assert.match(css, /aspect-ratio:\s*3 \/ 2/);
  assert.match(css, /border:\s*4px solid #111/);
  assert.doesNotMatch(css, /\.gps-radio-preview\s*\{[^}]*height:\s*192px/s);
  assert.doesNotMatch(css, /\.gps-radio-preview\s*\{[^}]*aspect-ratio:\s*2 \/ 1/s);
  assert.doesNotMatch(css, /border:\s*10px/);
});

test('uses the neutral grey palette from the Live Viewer G option', () => {
  assert.match(source, /this\.light = "#e5e0ec"/);
  assert.match(source, /this\.dark = "#2a213f"/);
  assert.match(css, /background:\s*#e5e0ec/);
  assert.match(css, /color:\s*#2a213f/);
  assert.doesNotMatch(source, /#adb989|#182614/);
});

test('offers selectable zoom levels from 1 to 250 m per pixel', () => {
  assert.match(html, /class="gps-map-zoom-list"/);
  assert.equal((html.match(/class="gps-map-zoom"/g) || []).length, 8);
  assert.match(html, /name="gpsMapZoomLevel" value="1"/);
  assert.match(html, /name="gpsMapZoomLevel" value="2" checked/);
  assert.match(html, /name="gpsMapZoomLevel" value="5"/);
  assert.doesNotMatch(html, /name="gpsMapZoomLevel" value="(?:1|5|10|20|50|100|250)" checked/);
  assert.match(source, /selectedResolutions/);
  assert.match(source, /resolutions/);
  assert.doesNotMatch(html, /class="gps-map-step"/);
  assert.doesNotMatch(html, /10 m\/pixel · 20 m\/pixel/);
  assert.match(css, /\.gps-map-zoom\s*\{/);
});

test('previews every selected stored zoom level', () => {
  assert.match(html, /id="gpsMapPreviewLevel"/);
  assert.match(css, /\.gps-map-preview-level-picker select\s*\{/);
  assert.match(css, /height:\s*24px/);
  assert.match(source, /previewMetersPerPixel/);
  assert.match(source, /updatePreviewLevelControls/);
  assert.match(source, /document\.createElement\("option"\)/);
  assert.match(source, /elements\.previewLevel\.addEventListener\("change"/);
});

test('draws nested coverage areas that expand with each zoom level', () => {
  assert.match(html, /id="gpsMapCoverages"/);
  assert.match(css, /\.gps-map-level-coverage\s*\{/);
  assert.match(source, /level\.actualWidthMeters \/ mainResolution/);
  assert.match(source, /: `\$\{formatDistance\(level\.actualWidthMeters\)\} × \$\{formatDistance\(level\.actualHeightMeters\)\}`;/);
  // After generation, the stored levels are outlined from their real bounds.
  assert.match(css, /\.gps-map-installed-coverage\s*\{/);
  assert.match(source, /const installed = packageActive\(\) \? installedLevels\(center\) : \[\];/);
  assert.match(source, /currentPackage\.image\.levels\.map\(\(\{ metersPerPixel, bounds \}\) =>/);
  assert.match(source, /eastMeters: \(\(bounds\.east \+ bounds\.west\) \/ 2 - center\.longitude\) \* 111320 \* cosine/);
  assert.match(source, /currentLevelBounds\[currentLevelBounds\.length - 1\]/);
  assert.match(source, /const overview = currentPlan\.levels\[currentPlan\.levels\.length - 1\]/);
});

test('redraws the geographical coverage after fitting the basemap zoom', () => {
  assert.match(source, /function renderCoverageOverlay/);
  const fitSelection = source.slice(
    source.indexOf('function fitSelection'),
    source.indexOf('function applyCoordinateInputs')
  );
  assert.ok(fitSelection.indexOf('mainMap.setZoom(zoom, false)') >= 0);
  assert.ok(
    fitSelection.indexOf('mainMap.setZoom(zoom, false)') <
    fitSelection.indexOf('renderCoverageOverlay(center)')
  );
});

test('automatically constrains zoomed areas to the physical 640 KiB limit', () => {
  assert.match(source, /planApi\.fitPyramid/);
  assert.match(source, /planApi\.maximizePyramid/);
  assert.match(source, /fitSelection\(true\)/);
  assert.match(source, /gps_map_capacity_maximized/);
  assert.match(source, /gps_map_capacity_limited/);
  assert.match(source, /floorAreaValue/);
});

test('uses the public OSM France basemap instead of the blocked OSMF tile service', () => {
  assert.match(source, /https:\/\/a\.tile\.openstreetmap\.fr\/osmfr/);
  assert.doesNotMatch(source, /https:\/\/tile\.openstreetmap\.org/);
  assert.match(html, />OpenStreetMap<\/a> · <a[^>]+>OSM France<\/a>/);
});

test('draws the ST7565 preview from selected vector features instead of thresholding raster tiles', () => {
  assert.match(regionSource, /https:\/\/ovp\.dresel\.systems\/api\/interpreter/);
  assert.match(regionSource, /api-na\/interpreter/);
  assert.match(regionSource, /api-ca\/interpreter/);
  assert.match(regionSource, /api-sa\/interpreter/);
  assert.match(regionSource, /api-as\/interpreter/);
  assert.match(regionSource, /api-af\/interpreter/);
  assert.match(regionSource, /api-oc\/interpreter/);
  assert.match(source, /regionApi\.regionForBounds\(bounds\)/);
  assert.match(source, /fetch\(regionApi\.endpointForRegion\(region\)/);
  assert.match(source, /way\["highway"/);
  assert.match(source, /way\["waterway"~"\$\{profile\.waterways\}"\]/);
  assert.match(source, /class VectorPreview/);
  assert.doesNotMatch(source, /luminance|crossOrigin/);
  assert.match(source, /forceOneBit/);
  assert.match(source, /FONT_3X5/);
  assert.match(source, /placeLabels/);
  assert.match(source, /rectanglesOverlap/);
  assert.match(source, /node\["place"/);
  assert.match(source, /node\["amenity"/);
  assert.match(source, /const LEVEL_PROFILES = Object\.freeze/);
  for (const resolution of [1, 2, 5, 10, 20, 50, 100, 250]) {
    assert.match(source, new RegExp(`\\n\\s*${resolution}: \\{`));
  }
  assert.match(source, /labelBytes: 90/);
  assert.match(source, /simplify: 2, maxLabels: 3/);
  assert.match(source, /minorMode: "named-service"/);
  assert.match(source, /pathMode: "important"/);
  assert.match(source, /preferRef: true/);
  assert.match(source, /villageFallback: true/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "label", labelBudget\)/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "building", buildingBudget\)/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "polyline", geometryBudget\)/);
  assert.match(source, /packageApi\.stitchPolylines\(pieces\)/);
  assert.match(source, /chainedSize < pieceSize \? chains : pieces/);
  assert.match(source, /VECTOR_OPCODE_POLYLINE_BASE/);
  assert.match(source, /VECTOR_POLYLINE_ESCAPE/);
  assert.match(source, /VECTOR_LABEL_ROAD_BASE/);
  assert.match(source, /VECTOR_LABEL_PLACE_BASE/);
  assert.match(source, /primary_link\|secondary\|secondary_link/);
  assert.match(source, /city\|town\|village/);
  assert.match(source, /addRoads\(groups\.mediumRoads, profile\.roadLabels\[1\]\)/);
  assert.match(source, /addRoads\(groups\.minorRoads, profile\.roadLabels\[2\]\)/);
  assert.match(source, /relevantFeatures/);
  assert.match(source, /roadLabel\(tags, profile\)/);
  assert.match(source, /buildings: "all", tileBytes: 480, queryChunkMeters: 3000/);
  assert.equal((source.match(/queryChunkMeters: /g) || []).length, 8);
  assert.match(source, /tileBytes: 273, queryChunkMeters: 12000/);
  assert.match(source, /tileBytes: 273, queryChunkMeters: 80000/);
  assert.match(source, /buildingSimplify: 0\.6/);
  assert.match(source, /buildingSimplify: 0\.9/);
  assert.match(source, /buildingBytes: 220/);
  assert.match(source, /buildingBytes: 160/);
  assert.match(source, /const tileBudget = Math\.min/);
  assert.match(source, /way\["building"\]\(\$\{bbox\}\)/);
  assert.match(source, /chunkBounds\(bounds, maximumMeters\)/);
  assert.match(source, /loadFeaturesForArea\(bounds, key, metersPerPixel\)/);
  assert.match(source, /new Map\(\)/);
  assert.match(source, /return request\(1\)/);
  assert.match(source, /if \(parsed\?\.remark\)/);
  assert.match(source, /this\.chunkBounds\(bounds, profile\.queryChunkMeters\)/);
  assert.match(source, /payload\.trimStart\(\)\.startsWith\("<"\)/);
  assert.match(source, /setTimeout\(resolve, 200\)/);
  assert.match(source, /profile\.limits\[5\], false/);
  assert.match(source, /profile\.buildingSimplify \|\| profile\.simplify/);
  assert.match(source, /addPolygon\(points, priority, kind = "building"\)/);
  assert.match(source, /clipPolygon\(points\)/);
  assert.match(source, /VECTOR_OPCODE_BUILDING/);
  assert.match(source, /fillBuildings\(visibleLandmarks/);
  assert.match(source, /drawHatchedPolygon\(points\)/);
  assert.match(source, /\(\(x \+ y\) & 3\) === 0/);
  assert.match(source, /kind: "building"/);
  assert.match(source, /const HIGHWAYS_REGIONAL_LOCAL/);
  assert.match(source, /50: \{ highways: HIGHWAYS_REGIONAL_LOCAL/);
  assert.match(source, /placesPriority: \[116, 111, 102, 92\]/);
  assert.doesNotMatch(source, /denseRoadNetwork|relevantNamedRoads/);
  assert.match(source, /living_street\|pedestrian\|service/);
  assert.match(source, /enableHighAccuracy: true, timeout: 15000, maximumAge: 0/);
  assert.match(source, /simplify\(/);
  assert.match(html, /gps-map-region\.js\?v=1/);
  assert.match(html, /gps-map-plan\.js\?v=20/);
  assert.match(html, /gps-map-poc\.js\?v=58/);
  assert.match(html, /gps-map-package\.js\?v=17/);
  assert.match(html, /id="gpsMapQuality"/);
  assert.doesNotMatch(html, /id="gpsMapPreviewBuildings"/);
  assert.doesNotMatch(html, /id="gpsMapPreviewNetwork"/);
  assert.doesNotMatch(html, /id="gpsMapPreviewLabels"/);
  assert.match(html, /id="gpsRadioPreview"[^>]+tabindex="0"/);
  assert.match(source, /movePreviewByPixels/);
  assert.match(source, /resetPreviewPosition/);
  assert.match(source, /previewOffsetEast/);
  assert.match(source, /dataset\.offsetEast/);
  assert.doesNotMatch(source, /togglePreviewTileMode|drawTinyTextHalf|dataset\.tileMode/);
  assert.doesNotMatch(html, /aria-keyshortcuts="[^"]*\bA\b/);
  assert.match(source, /previewElement\.addEventListener\("pointerdown"/);
  assert.match(source, /previewElement\.addEventListener\("keydown"/);
  assert.match(css, /\.gps-radio-preview\.is-dragging/);
  assert.match(html, /<strong>5<\/strong><small>m\/px<\/small>/);
});

test('installs the generated native preview through the external-flash service', () => {
  const flash = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
  assert.match(source, /VectorTileWriter/);
  assert.match(source, /VECTOR_TILE_MAX/);
  assert.match(source, /drawVectorCommands/);
  assert.match(source, /drawVectorPreview/);
  assert.match(source, /installGpsMap/);
  assert.match(source, /ensureReady/);
  assert.match(source, /buildVectorTileGrid/);
  assert.match(source, /createPyramid/);
  assert.match(source, /plan\.metersPerPixel,\s*false/);
  assert.match(flash, /beginToolsOperation\('gps-map-install', true\)/);
  assert.match(flash, /profile\?\.id !== 'k10pro'/);
  assert.match(flash, /MSG_GPS_MAP_INFO = 0x0762/);
  assert.match(flash, /probeGpsMapStorage/);
  assert.match(flash, /gps_map_install_firmware_update/);
  assert.match(flash, /supportedResolutions = \[1, 2, 5, 10, 20, 50, 100, 250\]/);
  assert.match(flash, /image\.levels\.length > format\.MAX_LEVELS/);
  const install = flash.slice(flash.indexOf('async function installGpsMap'));
  assert.ok(
    install.indexOf('eraseExternalFlashSector(format.MAP_BASE') <
    install.indexOf('image.dataSectors[index]')
  );
  assert.ok(install.indexOf('image.dataSectors[index]') < install.indexOf('image.headerSector,'));
});

test('selects the serial port from the install click before generating map tiles', () => {
  const flash = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
  const click = source.slice(source.indexOf('elements.confirm.addEventListener'));
  const prepare = flash.slice(
    flash.indexOf('function prepareGpsMapInstall'),
    flash.indexOf('\n\nasync function connect')
  );
  assert.match(flash, /prepareGpsMapInstall,/);
  assert.match(prepare, /navigator\.serial\.requestPort\(\)/);
  assert.match(prepare, /connect\(\{ port: selectedPort, reuse: false \}\)/);
  assert.ok(click.indexOf('ensurePackage(') > 0);
  assert.ok(click.indexOf('prepareGpsMapInstall') < click.indexOf('ensurePackage('));
  const ensure = source.slice(source.indexOf('async function ensurePackage'),
    source.indexOf('function showProgress'));
  // A package generated in this visit for the same selection is reused.
  assert.match(ensure, /if \(packageActive\(\)\) return currentPackage;/);
  assert.match(ensure, /currentPackage = \{ image: fitted\.image, signature \};/);
  assert.match(ensure, /await generateFittedMap\(currentPlan, currentLevelBounds, readCoordinates\(\)/);
});

test('previews the selection without a radio simulator or a package cache', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!fs.existsSync(path.join(root, 'js', 'gps-map-sim.js')));
  assert.doesNotMatch(html, /gps-map-sim\.js|gpsMapSim|gpsMapSaturation|gpsMapPreviewMode|data-sim-key/);
  assert.doesNotMatch(html, /gpsMapGenerate|gpsMapExport|gpsMapImport/);
  assert.doesNotMatch(source, /simApi|UVStudioGPSMapSim|indexedDB|drawSaturation|GENERATOR_VERSION/);
  // The level picker of the quick preview follows every new plan.
  assert.match(source, /if \(!busy\) elements\.confirm\.disabled = !\(packageActive\(\) \|\| currentPlan\?\.fits\);\n\s+updatePreviewLevelControls\(\);/);
  assert.doesNotMatch(css, /gps-map-keypad|gps-map-saturation|is-simulated/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    assert.match(text, /"gps_map_generated_summary": "/);
    for (const key of ['gps_map_keypad', 'gps_map_saturation_aria', 'gps_map_cached_summary',
      'gps_map_sim_mode', 'gps_map_live_mode', 'gps_map_saturation', 'gps_map_sim_error'])
      assert.doesNotMatch(text, new RegExp(`"${key}":`));
  }
});

test('offers an overview spread slider that feeds every plan', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<input id="gpsMapSpread" type="range" min="0" max="4" step="1" value="4"/);
  assert.match(html, /<output id="gpsMapSpreadValue" for="gpsMapSpread">/);
  assert.match(source, /const SPREAD_STEPS = Object\.freeze\(\[1, 2, 4, 8, Infinity\]\);/);
  assert.match(source, /quality: elements\.quality\?\.value,\n\s+spread\n/);
  assert.match(source, /quality: elements\.quality\?\.value, spread \}\);/);
  assert.match(source, /elements\.spread\?\.addEventListener\("change", \(\) => fitSelection\(true\)\);/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    for (const key of ['gps_map_spread', 'gps_map_spread_full', 'gps_map_spread_hint'])
      assert.match(text, new RegExp(`"${key}": "`));
  }
});

test('stores a name once around each tile seam of a level', () => {
  assert.match(source, /labelSeenNearby\(text, x, y\) \{/);
  assert.match(source, /Math\.abs\(place\.x - levelX\) < planApi\.TILE_WIDTH &&\n\s+Math\.abs\(place\.y - levelY\) < planApi\.TILE_HEIGHT/);
  assert.match(source, /candidate\.kind !== "poi" &&\n\s+this\.labelSeenNearby\(candidate\.text, x, y\)\) return false;/);
  // Only labels kept by the byte budget are registered, after finish().
  assert.match(source, /this\.emittedLabels = selected\.filter\(candidate => candidate\.kind === "label"\)/);
  assert.match(source, /tiles\[index\] = writer\.finish\(\);\n\s+for \(const label of writer\.emittedLabels\)/);
  // Growth keeps the registry of the inner tiles, shifted by the ring.
  assert.match(source, /x: place\.x \+ extraColumns \* planApi\.TILE_WIDTH/);
  assert.match(source, /levels\.push\(\{ \.\.\.level, bounds: levelBounds\[index\], tiles, labels \}\);/);
});

test('gives every place name a tile and places village names before streets', () => {
  // A place on a tile edge belongs to the tile that contains it.
  assert.match(source, /point\.x < 0 \|\| point\.x >= this\.canvas\.width \|\|\n\s+point\.y < 0 \|\| point\.y >= this\.canvas\.height\) continue;/);
  assert.doesNotMatch(source, /point\.x < 2 \|\| point\.x > this\.canvas\.width - 2/);
  // Stored tiles keep no free box for the position cross.
  assert.match(source, /const occupied = this\.vectorWriter \? \[\]\n\s+: \[\{ x: this\.canvas\.width \/ 2 - 5/);
  // Place names that outrank every road name come before the road quota.
  const placeFirst = source.indexOf('const topRoad = Math.max(0, ...profile.roadLabels);');
  assert.ok(placeFirst > 0 && placeFirst < source.indexOf('const roadCandidates = candidates.filter'));
  assert.match(source, /candidate\.kind === "place" && candidate\.priority > topRoad\) tryPlace\(candidate\);/);
  const profiles = source.slice(source.indexOf('const LEVEL_PROFILES'),
    source.indexOf('function levelProfile'));
  for (const line of profiles.split('\n').filter(line => /^\s+\d+: \{/.test(line))) {
    const roads = JSON.parse(line.match(/roadLabels: (\[[^\]]*\])/)[1]);
    const places = JSON.parse(line.match(/placesPriority: (\[[^\]]*\])/)[1]);
    if (places[2]) assert.ok(places[2] > Math.max(...roads), line.trim().slice(0, 12));
  }
});

test('applies the quality factor to the tile budget of every level', () => {
  const profiles = source.slice(source.indexOf('const LEVEL_PROFILES'),
    source.indexOf('function levelProfile'));
  const lines = profiles.split('\n').filter(line => /^\s+\d+: \{/.test(line));
  assert.equal(lines.length, 8);
  for (const line of lines) assert.match(line, /tileBytes: \d+,/);
  assert.equal((profiles.match(/tileBytes: 273,/g) || []).length, 5);
  assert.equal(Math.round(273 * 0.88), 240);
});

test('grows an under-filled map around its centre until the real bytes fill the Flash', () => {
  const generate = source.slice(source.indexOf('async function generateFittedMap'),
    source.indexOf('elements.confirm.addEventListener'));
  assert.match(generate, /buildVectorTileGrid\(/);
  assert.match(generate, /plan\.capacityRatio >= GROWTH_PLAN_RATIO/);
  assert.match(generate, /!fitted\.trimmed && fitted\.fillRatio < GROWTH_FILL_TARGET/);
  assert.match(generate, /extendVectorTileGrid\(/);
  assert.match(generate, /fitted = createFittedPyramid\(levels, center\)/);
  assert.match(source, /const GROWTH_PASSES = 3;/);
  assert.match(source, /async loadFeaturesForRing\(bounds, inner, metersPerPixel\)/);
  assert.match(source, /tiles\[index\] = reuse\.tiles\[innerRow \* reuse\.columns \+ innerColumn\]/);
  assert.match(source, /translate\("gps_map_installed_summary"/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    assert.match(text, /"gps_map_installed_summary": "[^"]*\{0\}[^"]*\{1\}/);
  }
});
