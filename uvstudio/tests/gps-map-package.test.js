'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const format = require('../js/gps-map-package.js');

test('uses the five-level v5 map header', () => {
  assert.equal(format.VERSION, 5);
  assert.equal(format.HEADER_SIZE, 240);
  assert.equal(format.MAX_LEVELS, 5);
});

test('packs a committed GPS preview into deterministic flash sectors', () => {
  const tile = new Uint8Array(format.TILE_SIZE);
  tile[0] = 0x81;
  tile[1023] = 0x42;
  const image = format.create({
    tile,
    latitude: 48.8566,
    longitude: 2.3522,
    metersPerPixel: 10
  });
  assert.equal(image.address, 0x160000);
  assert.equal(image.headerSector.length, 4096);
  assert.equal(image.dataSectors.length, 1);
  assert.deepEqual(image.dataSectors[0].subarray(0, 1024), tile);
  assert.ok(image.dataSectors[0].subarray(1024).every(value => value === 0xff));

  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.ok(Math.abs(parsed.latitude - 48.8566) < 1 / 360000);
  assert.ok(Math.abs(parsed.longitude - 2.3522) < 1 / 360000);
  assert.equal(parsed.metersPerPixel, 10);
  assert.equal(parsed.tilesCrc32, format.crc32(tile));
  assert.equal(parsed.columns, 1);
  assert.equal(parsed.rows, 1);
});

test('packs five row-major zoom levels across sectors', () => {
  const makeLevel = (metersPerPixel, columns, rows, marker) => {
    const tiles = new Uint8Array(columns * rows * format.TILE_SIZE);
    tiles[0] = marker;
    return {
      tiles, columns, rows, metersPerPixel,
      bounds: { north: 46.1, west: 0.1, south: 46.0, east: 0.3 }
    };
  };
  const levels = [makeLevel(10, 3, 2, 1), makeLevel(20, 2, 1, 2),
    makeLevel(50, 1, 1, 3), makeLevel(100, 1, 1, 4),
    makeLevel(250, 1, 1, 5)];
  const image = format.createPyramid({
    levels, latitude: 46.03107, longitude: 0.19801
  });
  assert.equal(image.dataSectors.length, 3);
  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.deepEqual(parsed.levels.map(level => level.metersPerPixel), [10, 20, 50, 100, 250]);
  assert.deepEqual(parsed.levels.map(level => level.tileCount), [6, 2, 1, 1, 1]);
  assert.equal(parsed.columns, 3);
  assert.equal(parsed.rows, 2);
  assert.equal(parsed.tileCount, 11);
  assert.equal(parsed.payloadSize, 11 * format.TILE_SIZE);
});

test('converts RGBA pixels to the native ST7565 page layout', () => {
  const rgba = new Uint8ClampedArray(128 * 64 * 4).fill(255);
  const black = (y, x) => {
    const offset = (y * 128 + x) * 4;
    rgba[offset] = rgba[offset + 1] = rgba[offset + 2] = 0;
  };
  black(0, 0);
  black(7, 0);
  black(8, 1);
  const tile = format.framebufferFromRgba(rgba);
  assert.equal(tile[0], 0x81);
  assert.equal(tile[128 + 1], 0x01);
  assert.equal(tile.length, 1024);
});

test('rejects a damaged committed header', () => {
  const image = format.create({
    tile: new Uint8Array(format.TILE_SIZE),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 20
  });
  image.headerSector[12] ^= 0x01;
  assert.equal(format.parse(image.headerSector).valid, false);
});
