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
  assert.match(html, /gps-map-plan\.js\?v=8/);
  assert.match(html, /gps-map-package\.js\?v=6/);
  assert.doesNotMatch(html, /1,384 KiB/);
});

test('starts the GPS-map selector at the requested reference position', () => {
  assert.match(html, /id="gpsMapLatitude"[^>]+value="46\.03107"/);
  assert.match(html, /id="gpsMapLongitude"[^>]+value="0\.19801"/);
});

test('uses a taller physical ratio and a thin black frame for the radio preview', () => {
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

test('uses compact UVStudio cards and zoom badges instead of POC step markers', () => {
  assert.match(html, /class="gps-map-zoom-list"/);
  assert.equal((html.match(/class="gps-map-zoom"/g) || []).length, 5);
  assert.doesNotMatch(html, /class="gps-map-step"/);
  assert.doesNotMatch(html, /10 m\/pixel · 20 m\/pixel/);
  assert.match(css, /\.gps-map-zoom\s*\{/);
});

test('automatically constrains zoomed areas to the physical 640 KiB limit', () => {
  assert.match(source, /planApi\.fitPyramid/);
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
  assert.match(source, /way\["waterway"\]/);
  assert.match(source, /class VectorPreview/);
  assert.doesNotMatch(source, /luminance|crossOrigin/);
  assert.match(source, /forceOneBit/);
  assert.match(source, /FONT_3X5/);
  assert.match(source, /placeLabels/);
  assert.match(source, /rectanglesOverlap/);
  assert.match(source, /node\["place"/);
  assert.match(source, /node\["amenity"/);
  assert.match(source, /denseRoadNetwork/);
  assert.match(source, /importantPaths/);
  assert.match(source, /simplify\(/);
  assert.match(html, /gps-map-region\.js\?v=1/);
  assert.match(html, /gps-map-poc\.js\?v=18/);
  assert.match(html, /<strong>10<\/strong><small>m\/px<\/small>/);
});

test('installs the generated native preview through the external-flash service', () => {
  const flash = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
  assert.match(source, /framebufferFromRgba/);
  assert.match(source, /installGpsMap/);
  assert.match(source, /ensureReady/);
  assert.match(source, /buildTileGrid/);
  assert.match(source, /createPyramid/);
  assert.match(source, /plan\.metersPerPixel,\s*false/);
  assert.match(flash, /beginToolsOperation\('gps-map-install', true\)/);
  assert.match(flash, /profile\?\.id !== 'k10pro'/);
  assert.match(flash, /MSG_GPS_MAP_INFO = 0x0762/);
  assert.match(flash, /probeGpsMapStorage/);
  assert.match(flash, /gps_map_install_firmware_update/);
  assert.match(flash, /\[10, 20, 50, 100, 250\]/);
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
  assert.ok(click.indexOf('prepareGpsMapInstall') < click.indexOf('buildTileGrid'));
});
