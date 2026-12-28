'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'gps-map-poc.js'), 'utf8');
const regionSource = fs.readFileSync(path.join(root, 'js', 'gps-map-region.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'gps-map.css'), 'utf8');

test('reserves the final 640 KiB of the first 2 MiB for offline maps', () => {
  assert.match(html, /0x160000–0x1FFFFF · 640 KiB/);
  assert.match(html, /gps-map-plan\.js\?v=21/);
  assert.match(html, /gps-map-package\.js\?v=19/);
  assert.doesNotMatch(html, /1,384 KiB/);
});

test('starts the GPS-map selector in central Poitiers', () => {
  assert.match(html, /id="gpsMapLatitude"[^>]+value="46\.58028"/);
  assert.match(html, /id="gpsMapLongitude"[^>]+value="0\.34013"/);
});

test('uses a taller physical ratio and a thin black frame for the radio preview', () => {
  assert.match(html, /css\/gps-map\.css\?v=24/);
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
  assert.doesNotMatch(html, /name="gpsMapZoomLevel" value="(?:5|10|20|50|100|250)" checked/);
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
  assert.match(source, /function previewLevels\(\)/);
  // The radio also shows some levels at twice their scale.
  assert.match(source, /shapesApi\.magnifies\(resolutions, index\)/);
  assert.match(html, /data-i18n="gps_map_zoom_hint"/);
  // Older versions of the app have no enlarged view.
  assert.match(html, /data-i18n="gps_map_zoom_hint">With GPS Map 1\.1 or later,/);
  assert.match(html, /data-i18n="gps_map_preview_zoom"/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    for (const key of ['gps_map_zoom_hint', 'gps_map_preview_zoom'])
      assert.match(text, new RegExp(`"${key}": "`));
  }
  assert.match(source, /actualWidthMeters: stored\.columns \* planApi\.TILE_WIDTH/);
  assert.match(source, /actualHeightMeters: stored\.rows \* planApi\.TILE_HEIGHT/);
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
  assert.match(source, /const maximumOverview = currentMaximumPlan\.levels\[currentMaximumPlan\.levels\.length - 1\]/);
  assert.match(source, /const overview = currentMaximumPlan\.levels\[currentMaximumPlan\.levels\.length - 1\]/);
  assert.match(css, /\.gps-map-maximum-coverage\s*\{/);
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

test('keeps the requested finest-level area as an adaptive ceiling', () => {
  assert.match(source, /planApi\.fitPyramid/);
  assert.match(source, /currentMaximumPlan = planApi\.calculatePyramid\(options\)/);
  assert.match(source, /currentPlan = fitted\.plan/);
  assert.doesNotMatch(source, /fitSelection\(true\)/);
  assert.match(source, /requestAnimationFrame\(\(\) => fitSelection\(\)\)/);
  assert.match(source, /gps_map_capacity_adaptive/);
  assert.doesNotMatch(source, /floorAreaValue/);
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
  // The preview goes through the renderer of the radio, never the canvas text.
  assert.match(source, /shapesApi\.renderScreen\(\[\{\n\s+commands,/);
  assert.doesNotMatch(source, /fillText|strokeText|createPattern/);
  assert.match(source, /placeLabels/);
  assert.match(source, /rectanglesOverlap/);
  assert.match(source, /node\["place"/);
  assert.match(source, /node\["amenity"/);
  assert.match(source, /const LEVEL_PROFILES = Object\.freeze/);
  for (const resolution of [1, 2, 5, 10, 20, 50, 100, 250]) {
    assert.match(source, new RegExp(`\\n\\s*${resolution}: \\{`));
  }
  assert.match(source, /labelBytes: 78/);
  assert.match(source, /simplify: 2, maxLabels: 2/);
  assert.match(source, /minorMode: "named-service"/);
  assert.match(source, /pathMode: "tracks"/);
  assert.match(source, /preferRef: true/);
  assert.match(source, /villageFallback: true/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "label", labelBudget\)/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "building", buildingBudget\)/);
  assert.match(source, /reserve\(candidate => candidate\.kind === "polyline", geometryBudget\)/);
  assert.match(source, /packageApi\.stitchPolylines\(pieces\)/);
  assert.match(source, /chainedSize < pieceSize \? chains : pieces/);
  assert.match(source, /packageApi\.stitchPolylines/);
  assert.match(source, /VECTOR_POLYLINE_ESCAPE/);
  assert.match(source, /VECTOR_LABEL_ROAD_BASE/);
  assert.match(source, /VECTOR_LABEL_PLACE_BASE/);
  assert.match(source, /primary_link\|secondary\|secondary_link/);
  assert.match(source, /city\|town\|village/);
  assert.match(source, /addRoads\(groups\.mediumRoads, profile\.roadLabels\[1\]\)/);
  assert.match(source, /addRoads\(groups\.minorRoads, profile\.roadLabels\[2\]\)/);
  assert.match(source, /relevantFeatures/);
  assert.match(source, /roadLabel\(tags, profile\)/);
  assert.match(source, /buildings: "all", tileBytes: 546, queryChunkMeters: 3000/);
  assert.equal((source.match(/queryChunkMeters: /g) || []).length, 8);
  assert.match(source, /tileBytes: 273, queryChunkMeters: 4000/);
  assert.match(source, /tileBytes: 420, queryChunkMeters: 16000/);
  assert.match(source, /buildingSimplify: 1\.6/);
  assert.match(source, /buildingBytes: 220/);
  assert.match(source, /const tileBudget = Math\.min/);
  assert.match(source, /way\["building"\]\(\$\{bbox\}\)/);
  assert.match(source, /chunkBounds\(bounds, maximumMeters\)/);
  assert.match(source, /async loadFeaturesForArea\(bounds, key, metersPerPixel, onStatus = null\)/);
  assert.match(source, /new Map\(\)/);
  assert.match(source, /return request\(busyRetries \+ 1, garbledRetries\)/);
  assert.match(source, /if \(parsed\?\.remark\)/);
  assert.match(source, /const MAX_INITIAL_QUERY_CHUNKS_PER_AXIS = 4;/);
  assert.match(source, /initialQueryChunkMeters\(bounds, minimumMeters\)/);
  assert.match(source, /latitudeMeters \/ MAX_INITIAL_QUERY_CHUNKS_PER_AXIS/);
  assert.match(source, /longitudeMeters \/ MAX_INITIAL_QUERY_CHUNKS_PER_AXIS/);
  assert.match(source, /this\.chunkBounds\(bounds, initialChunkMeters\)/);
  assert.match(source, /runtime\.code = "UVSTUDIO_OVERPASS_DENSE"/);
  assert.match(source, /\[out:json\]\[timeout:25\]/);
  assert.match(source, /response\.status === 504/);
  assert.match(source, /maximumMeters \/ 2, depth \+ 1/);
  assert.match(source, /depth >= 4/);
  assert.match(source, /profile\.minorMode === "named"/);
  assert.match(source, /namedHighway\("\^\(path\|footway\|cycleway\)\$"\)/);
  assert.match(source, /\["footway"!~"\$\{shapesApi\.CLUTTER_FOOTWAYS\}"\]/);
  assert.match(source, /Overpass returned an invalid response/);
  assert.match(source, /invalid\.code = "UVSTUDIO_OVERPASS_DENSE"/);
  assert.match(source, /setTimeout\(resolve, 200\)/);
  // No street of a continuous network is cut because its tile has too many.
  assert.equal((source.match(/continuous: true, (?:prune: true, )?simplify/g) || []).length, 4);
  assert.match(source, /this\.prepareFeatures\(/);
  assert.match(source, /shapesApi\.pruneNetwork\(roads/);
  assert.match(source, /tolerance: profile\.buildingSimplify \* metersPerPixel/);
  assert.match(source, /addBlock\(block, priority\)/);
  assert.match(source, /addWaterPolygon\(points, priority\)/);
  assert.match(source, /clipPolygon\(points\)/);
  assert.match(source, /VECTOR_OPCODE_BUILDING/);
  assert.match(source, /shapesApi\.mergeBuildings\(/);
  // Without their members, the buildings with a courtyard have no shape.
  assert.match(source, /relation\["building"\]\["type"="multipolygon"\]\(\$\{bbox\}\);out body geom;/);
  assert.match(source, /\);out tags geom;\$\{courtyards\}`;/);
  assert.match(source, /kind: "building"/);
  assert.match(source, /const HIGHWAYS_REGIONAL_LOCAL/);
  assert.match(source, /50: \{ highways: HIGHWAYS_REGIONAL_LOCAL/);
  assert.match(source, /placesPriority: \[116, 111, 102, 92\]/);
  assert.match(source, /if \(profile\.preferRef\) return tags\?\.ref \|\| "";/);
  assert.match(source, /spreadNetwork: true/);
  assert.match(source, /const HIGHWAYS_OVERVIEW_CORE/);
  assert.match(source, /routeAware: true/);
  assert.match(source, /separateArterials: true/);
  assert.match(source, /profile\.mainRailways/);
  assert.match(source, /visibleSegmentLength\(start, end\)/);
  assert.match(source, /reserveNetwork\(geometryBudget\)/);
  assert.match(source, /loadFeaturesForArea\(bounds, key, metersPerPixel\)/);
  assert.match(source, /const bucketColumns = 4;/);
  assert.match(source, /const bucketRows = 2;/);
  assert.match(source, /while \(selected\.length < limit && order\.some\(bucket => bucket\.length\)\)/);
  assert.match(source, /candidate\.point\.y - 9/);
  assert.doesNotMatch(source, /denseRoadNetwork|relevantNamedRoads/);
  assert.match(source, /living_street\|pedestrian\|service/);
  assert.match(source, /enableHighAccuracy: true, timeout: 15000, maximumAge: 0/);
  assert.match(source, /simplify\(/);
  assert.match(html, /gps-map-region\.js\?v=1/);
  assert.match(html, /gps-map-plan\.js\?v=21/);
  assert.match(html, /gps-map-poc\.js\?v=67/);
  assert.match(html, /gps-map-shapes\.js\?v=1\"><\/script>\n<script src=\"js\/gps-map-poc\.js/);
  assert.match(html, /gps-map-package\.js\?v=19/);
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
  assert.match(source, /mergedBuildings: true/);
  assert.match(source, /installGpsMap/);
  assert.match(source, /ensureReady/);
  assert.match(source, /buildVectorTileGrid/);
  assert.match(source, /createPyramid/);
  assert.match(flash, /beginToolsOperation\('gps-map-install', true\)/);
  assert.match(flash, /profile\?\.id !== 'k10pro'/);
  assert.match(flash, /MSG_GPS_MAP_INFO = 0x0762/);
  assert.match(flash, /MSG_GPS_MAP_READ = 0x076C/);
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
  assert.match(ensure, /if \(packageActive\(\) && !currentPackage\.stopped\) return currentPackage;/);
  assert.match(ensure, /currentPackage = \{ image: fitted\.image, signature, stopped: fitted\.stopped \};/);
  assert.match(ensure, /await generateFittedMap\(currentPlan, currentMaximumPlan,/);
  assert.match(source, /maximumLevels: currentMaximumPlan\.levels\.map/);
});

test('reports every long GPS-map generation and installation phase', () => {
  const flash = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="gpsMapSelectionStatus" role="status" aria-live="polite"/);
  for (const phase of ['downloading', 'retrying', 'splitting', 'optimizing', 'packaging']) {
    assert.match(source, new RegExp(`phase: "${phase}"`));
  }
  for (const phase of ['checking-radio', 'checking-flash', 'erasing', 'writing', 'committing']) {
    assert.match(flash, new RegExp(`reportStatus\\('${phase}'`));
  }
  assert.match(source, /dataset\.busy = "true"/);
  assert.match(source, /installGpsMap\(target\.image, \{\n\s+onStatus: showInstallStatus/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    for (const key of ['gps_map_connecting', 'gps_map_downloading', 'gps_map_retrying',
      'gps_map_splitting', 'gps_map_optimizing', 'gps_map_packaging',
      'gps_map_checking_radio', 'gps_map_checking_flash', 'gps_map_erasing',
      'gps_map_writing', 'gps_map_committing']) {
      assert.match(text, new RegExp(`"${key}": "`));
    }
  }
});

test('previews the selection without a radio simulator or a package cache', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!fs.existsSync(path.join(root, 'js', 'gps-map-sim.js')));
  assert.doesNotMatch(html, /gps-map-sim\.js|gpsMapSim|gpsMapSaturation|gpsMapPreviewMode|data-sim-key/);
  assert.doesNotMatch(html, /gpsMapGenerate/);
  assert.match(html, /id="gpsMapExport"/);
  assert.match(html, /id="gpsMapImport"/);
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

test('uses the finest selected level as the automatic detail reference', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /gpsMapSpread|gps-map-spread-block/);
  assert.doesNotMatch(source, /SPREAD_STEPS|selectedSpread|updateSpreadLabel|elements\.spread/);
  assert.match(source, /const spread = Infinity;/);
  assert.match(source, /quality: elements\.quality\?\.value,\n\s+spread\n/);
  assert.match(source, /currentMaximumPlan = planApi\.calculatePyramid\(options\);/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    for (const key of ['gps_map_spread', 'gps_map_spread_full', 'gps_map_spread_hint'])
      assert.doesNotMatch(text, new RegExp(`"${key}":`));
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
  assert.match(source, /const occupied = \[\];/);
  // Place names that outrank every road name come before the road quota.
  const placeFirst = source.indexOf('const topRoad = Math.max(0, ...profile.roadLabels);');
  assert.ok(placeFirst > 0 && placeFirst < source.indexOf('const roadCandidates = candidates.filter'));
  assert.match(source, /candidate\.kind === "place" && candidate\.priority > topRoad\) tryPlace\(candidate\);/);
  assert.match(source, /packageApi\.VECTOR_LABEL_LENGTH_MAX\);/);
  assert.match(source, /text\.slice\(0, maximum - 1\)\.trimEnd\(\)/);
  const profiles = source.slice(source.indexOf('const LEVEL_PROFILES'),
    source.indexOf('function levelProfile'));
  for (const line of profiles.split('\n').filter(line => /^\s+\d+: \{/.test(line))) {
    const roads = JSON.parse(line.match(/roadLabels: (\[[^\]]*\])/)[1]);
    const places = JSON.parse(line.match(/placesPriority: (\[[^\]]*\])/)[1]);
    if (places[2]) assert.ok(places[2] > Math.max(...roads), line.trim().slice(0, 12));
  }
});

test('keeps the distinctive part of short road labels', () => {
  const sandbox = {
    window: {},
    document: { getElementById: () => null }
  };
  vm.runInNewContext(source, sandbox);
  const labels = sandbox.window.UVStudioGPSMapLabels;
  assert.equal(labels.formatRoad('Impasse du Château', 12), 'IMP CHATEAU');
  assert.equal(labels.formatRoad('Imp. du Château', 12), 'IMP CHATEAU');
  assert.equal(labels.formatRoad('Impasse du Vieux Moulin', 12), 'VIEUX MOULIN');
  assert.equal(labels.formatRoad('Rue de la Paix', 12), 'R PAIX');
  assert.equal(labels.formatRoad('Chemin de l’Église', 12), 'CH EGLISE');
  assert.equal(labels.formatRoad('Avenue du Général de Gaulle', 12), 'GAL DE GAUL.');
  assert.equal(labels.formatRoad('Impasse du 8 Mai 1945', 12), '8 MAI 1945');
  const prefixes = new Map([
    ['Rue', 'R'], ['Impasse', 'IMP'], ['Boulevard', 'BD'], ['Route', 'RTE'],
    ['Chemin', 'CH'], ['Avenue', 'AV'], ['Passage', 'PAS'], ['Allée', 'ALL'],
    ['Place', 'PL'], ['Square', 'SQ'], ['Quai', 'QU'], ['Cours', 'CRS'],
    ['Sentier', 'SEN'], ['Voie', 'VE'], ['Promenade', 'PRM'],
    ['Traverse', 'TRV'], ['Montée', 'MTE'], ['Lotissement', 'LOT']
  ]);
  for (const [type, prefix] of prefixes) {
    assert.ok(prefix.length <= 3);
    assert.equal(labels.formatRoad(`${type} du Lac`, 16), `${prefix} LAC`);
  }
});

test('never closes an open coastline into a false water band', () => {
  const sandbox = {
    window: {},
    document: { getElementById: () => null }
  };
  vm.runInNewContext(source, sandbox);
  const { isClosedArea } = sandbox.window.UVStudioGPSMapGeometry;
  assert.equal(isClosedArea({ geometry: [
    { lat: 1, lon: 2 }, { lat: 1, lon: 3 }, { lat: 2, lon: 3 }
  ] }), false);
  assert.equal(isClosedArea({ geometry: [
    { lat: 1, lon: 2 }, { lat: 1, lon: 3 }, { lat: 2, lon: 3 }, { lat: 1, lon: 2 }
  ] }), true);
  assert.match(source, /tags\.natural === "coastline"\) waterways\.push\(element\)/);
  assert.match(source, /if \(!isClosedMapArea\(element\)\) continue;/);
});

test('does not outline artificial polygon edges along tile boundaries', () => {
  const { isTileBoundaryEdge } = require('../js/gps-map-shapes.js');
  assert.equal(isTileBoundaryEdge({ x: 0, y: 8 }, { x: 0, y: 42 }), true);
  assert.equal(isTileBoundaryEdge({ x: 12, y: 63 }, { x: 90, y: 63 }), true);
  assert.equal(isTileBoundaryEdge({ x: 0, y: 8 }, { x: 20, y: 42 }), false);
});

test('exports and imports a validated GPS-map Flash backup', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const flash = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
  assert.match(html, /id="gpsMapExport"[^>]+data-i18n="gps_map_export"/);
  assert.match(html, /id="gpsMapImport"[^>]+data-i18n="gps_map_import"/);
  assert.match(html, /id="gpsMapImportFile"[^>]+accept="\.uvmap,\.bin,application\/octet-stream"/);
  assert.match(source, /elements\.exportMap\?\.addEventListener\("click"/);
  assert.match(source, /elements\.importMap\?\.addEventListener\("click"/);
  assert.match(source, /pendingImportedMap = window\.UVStudioFlash\.parseGpsMapBackup\(bytes\)/);
  assert.match(source, /download = `gps-map-\$\{new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\}\.uvmap`/);
  assert.match(flash, /parseGpsMapBackup,/);
  assert.match(flash, /exportGpsMap,/);
  assert.match(flash, /format\.parseBackup\(source\)/);
  assert.match(flash, /beginToolsOperation\('gps-map-export', false\)/);
  assert.match(flash, /format\.MAP_BASE \+ flashOffset \+ offset/);
  assert.match(flash, /scopedStorage\?\.protocol >= 2/);
  assert.match(flash, /readScopedGpsMapChunk/);
  assert.match(flash, /readExternalFlashChunk/);
  assert.match(flash, /gps_map_export_unsupported/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    for (const key of ['gps_map_export', 'gps_map_import', 'gps_map_import_install',
      'gps_map_import_ready', 'gps_map_reading', 'gps_map_exported_summary',
      'gps_map_export_error', 'gps_map_import_error', 'gps_map_export_empty',
      'gps_map_export_unsupported']) assert.match(text, new RegExp(`"${key}": "`));
  }
});

test('applies the quality factor to the tile budget of every level', () => {
  const profiles = source.slice(source.indexOf('const LEVEL_PROFILES'),
    source.indexOf('function levelProfile'));
  const lines = profiles.split('\n').filter(line => /^\s+\d+: \{/.test(line));
  assert.equal(lines.length, 8);
  for (const line of lines) assert.match(line, /tileBytes: \d+,/);
  assert.equal((profiles.match(/tileBytes: 273,/g) || []).length, 3);
  assert.match(profiles, /100: \{[^\n]*tileBytes: 480,/);
  assert.match(profiles, /250: \{[^\n]*tileBytes: 420,/);
  assert.equal(Math.round(273 * 0.88), 240);
});

test('lets a countryside map grow until the Flash is full by default', () => {
  // At 25 x 15 km, 2 m/px of open country stopped at 177 KiB.
  assert.match(html, /id="gpsMapWidth"[^>]*value="100"/);
  assert.match(html, /id="gpsMapHeight"[^>]*value="60"/);
  // Looking closer at the page's map must not lower that limit.
  assert.doesNotMatch(source, /elements\.(width|height)\.value = /);
});

test('waits for a busy map server and says when the map could be larger', () => {
  assert.match(source, /const BUSY_RETRY_DELAYS_MS = Object\.freeze\(\[1000, 5000, 15000, 30000\]\);/);
  assert.match(source, /busyRetries < BUSY_RETRY_DELAYS_MS\.length &&\s+\[429, 502, 503\]\.includes\(response\.status\)/);
  assert.match(source, /stopped = true;\s+break;/);
  assert.match(source, /return \{ \.\.\.fitted, stopped \};/);
  assert.match(source, /mapPackage\.stopped \? ` \$\{translate\("gps_map_growth_stopped"\)\}`/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    assert.match(text, /"gps_map_growth_stopped": "[^"]+"/);
  }
});

test('grows an under-filled map up to the requested density-aware ceiling', () => {
  const generate = source.slice(source.indexOf('async function generateFittedMap'),
    source.indexOf('elements.confirm.addEventListener'));
  assert.match(generate, /buildVectorTileGrid\(/);
  assert.match(generate, /!fitted\.trimmed &&\s+fitted\.fillRatio < GROWTH_FILL_TARGET/);
  assert.match(generate, /growthRings\(levels, fitted\.image, maximumPlan\.levels\)/);
  assert.match(generate, /rings\.every\(ring => !ring\.columns && !ring\.rows\)/);
  assert.match(generate, /extendVectorTileGrid\(/);
  assert.match(generate, /fitted = createFittedPyramid\(levels, center\)/);
  assert.match(source, /const GROWTH_PASSES = 3;/);
  assert.match(source, /maximum\.columns - level\.columns/);
  assert.match(source, /maximum\.rows - level\.rows/);
  assert.match(source, /async loadFeaturesForRing\(bounds, inner, metersPerPixel, onStatus = null\)/);
  assert.match(source, /tiles\[index\] = reuse\.tiles\[innerRow \* reuse\.columns \+ innerColumn\]/);
  assert.match(source, /translate\("gps_map_installed_summary"/);
  assert.match(source, /`\$\{level\.metersPerPixel\} m\/px: \$\{formatDistance\(/);
  for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh']) {
    const text = fs.readFileSync(path.join(root, 'locales', `${locale}.js`), 'utf8');
    assert.match(text, /"gps_map_installed_summary": "[^"]*\{0\}[^"]*\{1\}/);
  }
});
