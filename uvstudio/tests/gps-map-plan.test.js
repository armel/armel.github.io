'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const planApi = require('../js/gps-map-plan.js');

test('budgets balanced v13 bitstreams for every 128x64 tile', () => {
  const plan = planApi.calculatePlan({ widthKm: 25, heightKm: 15, metersPerPixel: 10 });
  assert.equal(plan.columns, 20);
  assert.equal(plan.rows, 24);
  assert.equal(plan.tileCount, 480);
  assert.equal(plan.tileBytes, 120);
  assert.equal(plan.rawBytes, 480 * 120);
  assert.equal(plan.indexBytes, 480 * 2 + 24 * 4);
  assert.equal(plan.pageMetadataBytes, 0);
  assert.equal(planApi.ESTIMATED_PAGE_DATA_RATIO, 1);
  assert.equal(plan.estimatedPageBytes, 480 * 120);
  assert.equal(plan.totalBytes, 4096 + 480 * 2 + 24 * 4 + 480 * 120);
  assert.equal(plan.actualWidthMeters, 25600);
  assert.equal(plan.actualHeightMeters, 15360);
  assert.equal(plan.screenWidthMeters, 1280);
  assert.equal(plan.screenHeightMeters, 640);
  assert.equal(plan.fits, true);
});

test('reports plans that exceed the 640 KiB map region at the end of the first 2 MiB', () => {
  const plan = planApi.calculatePlan({ widthKm: 100, heightKm: 100, metersPerPixel: 5 });
  assert.equal(plan.fits, false);
  assert.ok(plan.capacityRatio > 1);
  assert.equal(plan.capacityBytes, 0x0A0000);
});

test('combines five zoom levels and accounts for physical flash sectors', () => {
  const plan = planApi.calculatePyramid({ widthKm: 25, heightKm: 15 });
  assert.deepEqual(plan.levels.map(level => level.metersPerPixel), [10, 20, 50, 100, 250]);
  assert.deepEqual(plan.levels.map(level => level.tileBytes), [120, 120, 120, 120, 120]);
  assert.deepEqual(plan.levels.map(level => level.tileCount), [480, 480, 480, 480, 480]);
  assert.deepEqual(plan.levels.map(level => level.coverageScale), [1, 2, 5, 10, 25]);
  assert.deepEqual(plan.levels.map(level => level.actualWidthMeters),
    [25600, 51200, 128000, 256000, 640000]);
  assert.equal(plan.totalTileCount, 2400);
  assert.equal(plan.rawBytes, 2400 * 120);
  assert.equal(plan.dataBytes, 294912);
  assert.equal(plan.totalBytes, 299008);
  assert.equal(plan.capacityBytes, 0x0A0000);
  assert.equal(plan.fits, true);
});

test('builds a selectable zoom pyramid including the 5 m level', () => {
  const plan = planApi.calculatePyramid({
    widthKm: 5,
    heightKm: 3,
    resolutions: [100, 5, 10]
  });
  assert.deepEqual(plan.levels.map(level => level.metersPerPixel), [5, 10, 100]);
  assert.deepEqual(plan.levels.map(level => level.tileCount), [80, 80, 80]);
  assert.deepEqual(plan.levels.map(level => level.actualWidthMeters), [5120, 10240, 102400]);
  assert.equal(plan.totalTileCount, 240);
  assert.equal(plan.totalBytes, 9 * 4096);
  assert.equal(plan.fits, true);
});

test('builds a street-detail pyramid starting at 2 m per pixel', () => {
  const plan = planApi.calculatePyramid({
    widthKm: 1,
    heightKm: 1,
    resolutions: [2, 5, 10]
  });
  assert.deepEqual(plan.levels.map(level => level.metersPerPixel), [2, 5, 10]);
  assert.deepEqual(plan.levels.map(level => level.tileCount), [32, 15, 32]);
  assert.deepEqual(plan.levels.map(level => level.actualWidthMeters), [1024, 1920, 5120]);
  assert.deepEqual(plan.levels.map(level => level.tileBytes), [175, 120, 120]);
  assert.equal(plan.totalBytes, 4 * 4096);
  assert.equal(plan.fits, true);
});

test('supports 1 m per pixel as the optional finest detail level', () => {
  const plan = planApi.calculatePyramid({
    widthKm: 1,
    heightKm: 1,
    resolutions: [5, 1, 2]
  });
  assert.deepEqual(plan.levels.map(level => level.metersPerPixel), [1, 2, 5]);
  assert.deepEqual(plan.levels.map(level => level.coverageScale), [1, 2, 3]);
  assert.equal(plan.levels[0].tileBytes, 175);
});

test('limits selectable pyramids to five supported levels', () => {
  assert.throws(() => planApi.calculatePyramid({
    widthKm: 5,
    heightKm: 3,
    resolutions: [2, 5, 10, 20, 50, 100]
  }), /between 1 and 5/);
});

test('automatically scales an oversized area to the largest fitting pyramid', () => {
  const fitted = planApi.fitPyramid({ widthKm: 100, heightKm: 60 });
  assert.equal(fitted.limited, true);
  assert.equal(fitted.plan.fits, true);
  assert.ok(fitted.plan.totalBytes <= planApi.FLASH_CAPACITY);
  assert.ok(fitted.widthKm < 100);
  assert.ok(fitted.heightKm < 60);
  assert.ok(Math.abs(fitted.widthKm / fitted.heightKm - 100 / 60) < 1e-9);
  const next = planApi.calculatePyramid({
    widthKm: fitted.widthKm * 1.001,
    heightKm: fitted.heightKm * 1.001
  });
  assert.equal(next.fits, false);
});

test('fits the selected levels instead of charging for unselected zooms', () => {
  const fitted = planApi.fitPyramid({
    widthKm: 20,
    heightKm: 12,
    resolutions: [5, 10, 100]
  });
  assert.deepEqual(fitted.plan.levels.map(level => level.metersPerPixel), [5, 10, 100]);
  assert.equal(fitted.plan.fits, true);
});

test('expands a single selected level to use almost all map Flash', () => {
  const maximized = planApi.maximizePyramid({
    widthKm: 1,
    heightKm: 1,
    resolutions: [2]
  });
  assert.equal(maximized.expanded, true);
  assert.equal(maximized.limited, false);
  assert.equal(maximized.plan.fits, true);
  assert.ok(maximized.plan.capacityRatio >= 0.96);
  assert.equal(maximized.plan.levels[0].tileCount, 3655);
  assert.deepEqual(
    [maximized.plan.levels[0].actualWidthMeters, maximized.plan.levels[0].actualHeightMeters],
    [11008, 10880]
  );
});

test('maximizes several nested levels while preserving the requested ratio', () => {
  const maximized = planApi.maximizePyramid({
    widthKm: 2,
    heightKm: 1,
    resolutions: [2, 10, 100]
  });
  assert.equal(maximized.plan.fits, true);
  assert.ok(maximized.plan.capacityRatio >= 0.93);
  assert.ok(Math.abs(maximized.widthKm / maximized.heightKm - 2) < 1e-9);
  assert.deepEqual(maximized.plan.levels.map(level => level.tileCount), [1521, 1521, 1521]);
  assert.deepEqual(maximized.plan.levels.map(level => level.tileBytes), [175, 120, 120]);
});

test('trades stored coverage against feature fidelity', () => {
  const surface = planApi.maximizePyramid({
    widthKm: 1, heightKm: 1, resolutions: [2], quality: 'surface'
  });
  const faithful = planApi.maximizePyramid({
    widthKm: 1, heightKm: 1, resolutions: [2], quality: 'faithful'
  });
  assert.ok(surface.plan.levels[0].tileCount > faithful.plan.levels[0].tileCount);
  assert.equal(surface.plan.levels[0].quality, 'surface');
  assert.equal(faithful.plan.levels[0].quality, 'faithful');
});

test('round-trips Web Mercator coordinates', () => {
  const source = { latitude: 48.8566, longitude: 2.3522 };
  const point = planApi.project(source.latitude, source.longitude, 12);
  const result = planApi.unproject(point.x, point.y, 12);
  assert.ok(Math.abs(result.latitude - source.latitude) < 1e-8);
  assert.ok(Math.abs(result.longitude - source.longitude) < 1e-8);
});

test('creates geographic bounds around the selected aligned coverage', () => {
  const bounds = planApi.boundsFromCenter(48.8566, 2.3522, 25600, 15360);
  assert.ok(bounds.north > 48.8566);
  assert.ok(bounds.south < 48.8566);
  assert.ok(bounds.east > 2.3522);
  assert.ok(bounds.west < 2.3522);
});

test('limits how far overview levels reach around the detail area', () => {
  const full = planApi.calculatePyramid({ widthKm: 4, heightKm: 2, resolutions: [2, 10, 50] });
  assert.equal(full.spread, Infinity);
  assert.deepEqual(full.levels.map(level => level.coverageScale), [1, 5, 25]);
  const narrow = planApi.calculatePyramid({ widthKm: 4, heightKm: 2, resolutions: [2, 10, 50], spread: 2 });
  assert.deepEqual(narrow.levels.map(level => level.coverageScale), [1, 2, 2]);
  assert.ok(narrow.levels[2].actualWidthMeters >= narrow.levels[0].actualWidthMeters * 2);
  assert.ok(narrow.levels[2].tileCount < full.levels[2].tileCount);
  assert.equal(planApi.normalizeSpread(0.5), Infinity);
  assert.equal(planApi.normalizeSpread('4'), 4);
});

test('gives part of the 5 m reach to the level with buildings', () => {
  const scales = resolutions => planApi.calculatePyramid({ widthKm: 6, heightKm: 4, resolutions })
    .levels.map(level => level.coverageScale);
  assert.deepEqual(scales([2, 5]), [1, 1.5]);
  assert.deepEqual(scales([1, 5]), [1, 3]);
  // Only 5 m gives way, and only to a finer level.
  assert.deepEqual(scales([2, 5, 20]), [1, 1.5, 10]);
  assert.deepEqual(scales([2, 10]), [1, 5]);
  assert.deepEqual(scales([5, 10]), [1, 2]);
  const plan = planApi.calculatePyramid({ widthKm: 6, heightKm: 4, resolutions: [2, 5] });
  assert.ok(plan.levels[1].actualWidthMeters >= plan.levels[0].actualWidthMeters * 1.5);
  assert.ok(plan.levels[1].actualHeightMeters >= plan.levels[0].actualHeightMeters * 1.5);
});

test('uses the finest selected resolution as the detail reference', () => {
  const plan = planApi.calculatePyramid({
    widthKm: 4,
    heightKm: 2,
    resolutions: [100, 10, 50]
  });
  assert.deepEqual(plan.levels.map(level => level.metersPerPixel), [10, 50, 100]);
  assert.deepEqual(plan.levels.map(level => level.coverageScale), [1, 5, 10]);
  assert.ok(plan.levels[1].actualWidthMeters >= plan.levels[0].actualWidthMeters * 5);
  assert.ok(plan.levels[2].actualWidthMeters >= plan.levels[0].actualWidthMeters * 10);
});

test('gives the detail level more room when overviews only cover it', () => {
  const options = { widthKm: 25, heightKm: 15, resolutions: [2, 5, 10, 50, 250] };
  const full = planApi.maximizePyramid(options);
  const narrow = planApi.maximizePyramid({ ...options, spread: 1 });
  assert.equal(narrow.plan.fits, true);
  assert.equal(narrow.plan.spread, 1);
  for (const level of narrow.plan.levels.slice(1)) {
    assert.ok(level.actualWidthMeters >= narrow.plan.levels[0].actualWidthMeters);
    assert.ok(level.actualHeightMeters >= narrow.plan.levels[0].actualHeightMeters);
  }
  const area = plan => plan.levels[0].actualWidthMeters * plan.levels[0].actualHeightMeters;
  assert.ok(area(narrow.plan) > area(full.plan) * 2.5);
});
