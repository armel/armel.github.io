'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const planApi = require('../js/gps-map-plan.js');

test('calculates native 128x64 monochrome tile capacity', () => {
  const plan = planApi.calculatePlan({ widthKm: 25, heightKm: 15, metersPerPixel: 10 });
  assert.equal(plan.columns, 20);
  assert.equal(plan.rows, 24);
  assert.equal(plan.tileCount, 480);
  assert.equal(plan.rawBytes, 480 * 1024);
  assert.equal(plan.indexBytes, 0);
  assert.equal(plan.totalBytes, 4096 + 480 * 1024);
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
  assert.deepEqual(plan.levels.map(level => level.tileCount), [480, 120, 20, 6, 1]);
  assert.equal(plan.totalTileCount, 627);
  assert.equal(plan.rawBytes, 627 * 1024);
  assert.equal(plan.dataBytes, 628 * 1024);
  assert.equal(plan.totalBytes, 632 * 1024);
  assert.equal(plan.capacityBytes, 0x0A0000);
  assert.equal(plan.fits, true);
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
