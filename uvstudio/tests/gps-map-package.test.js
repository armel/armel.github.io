'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const format = require('../js/gps-map-package.js');

test('uses the lossless bit-packed five-level v13 map header', () => {
  assert.equal(format.VERSION, 13);
  assert.equal(format.HEADER_SIZE, 262);
  assert.equal(format.MAX_LEVELS, 5);
  assert.equal(format.VECTOR_TILE_MAX, 480);
});

test('packs a committed vector tile into deterministic flash sectors', () => {
  const tile = Uint8Array.from([6, 0, 0, 127, 63, 0]);
  const image = format.create({
    tile,
    latitude: 48.8566,
    longitude: 2.3522,
    metersPerPixel: 10
  });
  assert.equal(image.address, 0x160000);
  assert.equal(image.headerSector.length, 4096);
  assert.equal(image.dataSectors.length, 1);
  assert.deepEqual(image.dataSectors[0].subarray(0, image.payload.length), image.payload);
  assert.ok(image.dataSectors[0].subarray(image.payload.length).every(value => value === 0xff));
  assert.ok(image.payload.length < 8 + tile.length);
  assert.deepEqual(format.readLevelTile(image.payload, image.levels[0], 0), tile);

  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.ok(Math.abs(parsed.latitude - 48.8566) < 1 / 360000);
  assert.ok(Math.abs(parsed.longitude - 2.3522) < 1 / 360000);
  assert.equal(parsed.metersPerPixel, 10);
  assert.equal(parsed.payloadCrc32, format.crc32(image.payload));
  assert.equal(parsed.levels[0].compression, format.COMPRESSION_VECTOR_COMMANDS);
  assert.equal(parsed.columns, 1);
  assert.equal(parsed.rows, 1);
});

test('marks the maps whose buildings are merged blocks', () => {
  const level = { metersPerPixel: 2, columns: 1, rows: 1,
    bounds: { north: 1, south: 0.99, west: 0, east: 0.01 },
    tiles: [Uint8Array.from([6, 0, 0, 127, 63, 0])] };
  const parse = options => format.parse(format.createPyramid({
    levels: [level], latitude: 0.995, longitude: 0.005, ...options
  }).headerSector);
  assert.equal(parse({ mergedBuildings: true }).valid, true);
  assert.equal(parse({ mergedBuildings: true }).mergedBuildings, true);
  assert.equal(parse({}).mergedBuildings, false);
});

test('round-trips a compact validated GPS-map backup', () => {
  const image = format.create({
    tile: Uint8Array.from([6, 0, 0, 127, 63, 0]),
    latitude: 48.8566,
    longitude: 2.3522,
    metersPerPixel: 1
  });
  const backup = format.createBackup(image);
  assert.equal(backup.length, format.TILE_OFFSET + image.payload.length);
  const restored = format.parseBackup(backup);
  assert.deepEqual(restored.headerSector, image.headerSector);
  assert.deepEqual(restored.payload, image.payload);
  assert.equal(restored.levels[0].metersPerPixel, 1);
  assert.ok(restored.dataSectors[0].subarray(restored.payload.length)
    .every(value => value === 0xff));

  const damaged = backup.slice();
  damaged[damaged.length - 1] ^= 1;
  assert.throws(() => format.parseBackup(damaged), /Damaged GPS map backup payload/);
});

test('packs five row-major zoom levels across sectors', () => {
  const makeLevel = (metersPerPixel, columns, rows, marker) => {
    const tiles = Array.from({ length: columns * rows }, (_, index) =>
      Uint8Array.from([marker, index & 0x7f, 0, 127, 63, 0])
    );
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
  assert.equal(image.dataSectors.length, 1);
  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.deepEqual(parsed.levels.map(level => level.metersPerPixel), [10, 20, 50, 100, 250]);
  assert.deepEqual(parsed.levels.map(level => level.tileCount), [6, 2, 1, 1, 1]);
  assert.equal(parsed.columns, 3);
  assert.equal(parsed.rows, 2);
  assert.equal(parsed.tileCount, 11);
  assert.equal(parsed.payloadSize, image.payload.length);
  assert.equal(parsed.payloadSize, image.payload.length);
  levels.forEach((source, index) => {
    assert.deepEqual(
      format.readLevelTile(image.payload, image.levels[index], 0),
      source.tiles[0]
    );
  });
});

test('accepts 1 m per pixel as the finest pyramid level', () => {
  const makeLevel = metersPerPixel => ({
    tiles: [Uint8Array.from([0])],
    columns: 1,
    rows: 1,
    metersPerPixel,
    bounds: { north: 46.1, west: 0.1, south: 46.0, east: 0.3 }
  });
  const image = format.createPyramid({
    levels: [makeLevel(1), makeLevel(2), makeLevel(5)],
    latitude: 46.03107,
    longitude: 0.19801
  });
  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.deepEqual(parsed.levels.map(level => level.metersPerPixel), [1, 2, 5]);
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

test('keeps the previous bitmap codec as a standalone migration utility', () => {
  const tile = new Uint8Array(format.TILE_SIZE);
  for (let index = 0; index < format.PAGE_SIZE; index += 1) tile[index] = index;
  tile.fill(0xff, format.PAGE_SIZE, format.PAGE_SIZE * 2);
  const block = format.compressTile(tile);
  assert.equal(block[0], format.PAGE_SIZE);
  assert.ok(block[1] < format.PAGE_SIZE);
  assert.deepEqual(format.decompressTile(block), tile);
});

test('round-trips PackBits literals and runs', () => {
  const page = new Uint8Array(format.PAGE_SIZE);
  page.set([1, 2, 3, 4, 5]);
  page.fill(0xaa, 5, 80);
  for (let index = 80; index < page.length; index += 1) page[index] = index;
  const packed = format.packBitsEncode(page);
  assert.ok(packed.length < page.length);
  assert.deepEqual(format.packBitsDecode(packed), page);
});

test('uses binary pixel runs when they beat byte-oriented PackBits', () => {
  const page = new Uint8Array(format.PAGE_SIZE);
  for (let row = 0; row < 8; row += 1) page[12 + row * 11] = 1 << row;
  const bitRuns = format.bitRunEncode(page);
  const packed = format.packBitsEncode(page);
  assert.ok(bitRuns.length < packed.length);
  assert.deepEqual(format.bitRunDecode(bitRuns), page);

  const tile = new Uint8Array(format.TILE_SIZE);
  tile.set(page);
  const block = format.compressTile(tile);
  assert.ok(block[0] > format.PAGE_DESCRIPTOR_RAW);
  assert.equal(block[0] - format.PAGE_DESCRIPTOR_BIT_RUN_BASE, bitRuns.length);
  assert.deepEqual(format.decompressTile(block), tile);
});

test('rejects malformed binary pixel runs', () => {
  assert.throws(() => format.bitRunDecode(Uint8Array.from([0, 0])), /bit-run length/);
  assert.throws(() => format.bitRunDecode(Uint8Array.from([2, 0x80, 0x08])), /bit-run page/);
  assert.throws(() => format.bitRunDecode(Uint8Array.from([0, 0x80])), /bit-run length/);
});

test('round-trips varied adaptive pages without exceeding the previous codec', () => {
  let state = 0x6d2b79f5;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  for (let sample = 0; sample < 200; sample += 1) {
    const tile = new Uint8Array(format.TILE_SIZE);
    for (let index = 0; index < tile.length; index += 1) {
      const value = random();
      tile[index] = sample % 4 === 0 ? value : value % (sample % 4 === 1 ? 8 : 32);
    }
    let previousSize = format.PAGES_PER_TILE;
    for (let page = 0; page < format.PAGES_PER_TILE; page += 1) {
      const raw = tile.subarray(page * format.PAGE_SIZE, (page + 1) * format.PAGE_SIZE);
      if (!raw.every(value => value === 0)) {
        previousSize += Math.min(format.PAGE_SIZE, format.packBitsEncode(raw).length);
      }
    }
    const block = format.compressTile(tile);
    assert.ok(block.length <= previousSize);
    assert.deepEqual(format.decompressTile(block), tile);
  }
});

test('rejects a damaged committed header', () => {
  const image = format.create({
    tile: Uint8Array.from([0]),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 20
  });
  image.headerSector[12] ^= 0x01;
  assert.equal(format.parse(image.headerSector).valid, false);
});

test('rejects the previous v12 format without a compatibility path', () => {
  const image = format.create({
    tile: Uint8Array.from([0]),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 20
  });
  const view = new DataView(image.headerSector.buffer);
  view.setUint16(4, 12, true);
  view.setUint32(40, 0, true);
  view.setUint32(40, format.crc32(image.headerSector.subarray(0, format.HEADER_SIZE)), true);
  assert.equal(format.parse(image.headerSector).valid, false);
});

test('rejects vector tiles larger than the fixed planner budget', () => {
  assert.throws(() => format.create({
    tile: new Uint8Array(format.VECTOR_TILE_MAX + 1),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 2
  }), /between 1 and 480 bytes/);
});

test('rejects malformed vector command streams before installation', () => {
  assert.equal(format.validVectorTile(Uint8Array.from([6, 0, 0, 127, 63, 0])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_BUILDING, 4, 1, 1, 20, 1, 20, 10, 1, 10, 0
  ])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_WATER_AREA, 3, 1, 1, 20, 1, 20, 10,
    format.VECTOR_OPCODE_BUILDING_DELTA, 3, 1, 1, 0x97, 0x78,
    format.VECTOR_OPCODE_POI, 2, 20, 20, 0
  ])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_POLYLINE_BASE + 5, 4, 10, 10,
    0x98, 0x87, format.VECTOR_POLYLINE_ESCAPE, 30, 20, 0
  ])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_LABEL_ROAD_BASE + 3, 1, 1, 82, 85, 69, 0
  ])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_LABEL_PLACE_BASE + 4, 1, 1, 84, 79, 87, 78, 0
  ])), true);
  assert.equal(format.validVectorTile(Uint8Array.from([0, 1])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([6, 0, 0])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_BUILDING, 2, 1, 1, 20, 1, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_BUILDING, 3, 1, 1, 20, 1, 20, 80, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_POLYLINE_BASE, 2, 10, 10, 0xf0, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_OPCODE_POLYLINE_BASE, 2, 127, 63, 0x88, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    format.VECTOR_LABEL_PLACE_BASE + 17, 1, 1, 65, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([
    6, 0, 0, 127, 63,
    format.VECTOR_OPCODE_BUILDING, 3, 1, 1, 20, 1, 20, 10, 0
  ])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([0x83, 1, 1, 65, 66, 0])), false);
  assert.equal(format.validVectorTile(Uint8Array.from([0x81, 1, 1, 64, 0])), false);
  assert.throws(() => format.create({
    tile: Uint8Array.from([6, 0, 0]),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 2
  }), /between 1 and 480 bytes/);
});

test('deduplicates repeated road and place names in the v13 packed dictionary', () => {
  const text = 'MAIN STREET';
  const tile = [];
  for (let index = 0; index < 8; index += 1) {
    tile.push(format.VECTOR_LABEL_ROAD_BASE + text.length, 10, 12,
      ...Buffer.from(text, 'ascii'));
  }
  tile.push(0);
  const source = Uint8Array.from(tile);
  const image = format.createPyramid({
    levels: [{
      tiles: Array(16).fill(source), columns: 4, rows: 4, metersPerPixel: 2,
      bounds: { north: 1, west: 0, south: 0, east: 1 }
    }],
    latitude: 0.5,
    longitude: 0.5
  });
  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  assert.deepEqual(format.readLabelDictionary(image.payload, parsed.dictionarySize), [text]);
  const stored = format.readLevelTile(image.payload, parsed.levels[0], 0);
  assert.equal(stored[0], format.VECTOR_OPCODE_LABEL_ROAD_REF);
  assert.ok(stored.length < source.length / 2);
});

test('round-trips every v13 command family across indexed rows', () => {
  const tile = Uint8Array.from([
    format.VECTOR_OPCODE_BUILDING, 3, 1, 1, 20, 1, 20, 10,
    format.VECTOR_OPCODE_WATER_AREA, 3, 30, 2, 45, 2, 40, 12,
    format.VECTOR_OPCODE_BUILDING_DELTA, 4, 50, 20, 0x98, 0x87,
      format.VECTOR_POLYLINE_ESCAPE, 70, 30,
    6, 0, 0, 127, 63,
    format.VECTOR_OPCODE_POLYLINE_BASE + 4, 4, 10, 10, 0x98,
      format.VECTOR_POLYLINE_ESCAPE, 40, 30, 0x77,
    format.VECTOR_OPCODE_POI, 2, 20, 20,
    format.VECTOR_LABEL_ROAD_BASE + 4, 3, 40, ...Buffer.from('MAIN'),
    format.VECTOR_LABEL_PLACE_BASE + 4, 70, 50, ...Buffer.from('TOWN'),
    0
  ]);
  const image = format.createPyramid({
    levels: [{
      tiles: [tile, tile, tile, tile], columns: 2, rows: 2, metersPerPixel: 2,
      bounds: { north: 1, west: 0, south: 0, east: 1 }
    }],
    latitude: 0.5,
    longitude: 0.5
  });
  const parsed = format.parse(image.headerSector);
  assert.equal(parsed.valid, true);
  for (let index = 0; index < 4; index += 1) {
    assert.deepEqual(format.readLevelTile(image.payload, parsed.levels[0], index),
      image.levels[0].tiles[index]);
  }
  assert.deepEqual(format.readLabelDictionary(image.payload, parsed.dictionarySize),
    image.dictionary);
});

test('estimates a concrete independently decodable v13 bitstream per tile', () => {
  const tile = Uint8Array.from([
    6, 0, 0, 127, 63,
    format.VECTOR_OPCODE_POLYLINE_BASE + 5, 4, 10, 10,
    0x98, format.VECTOR_POLYLINE_ESCAPE, 40, 30, 0x77,
    format.VECTOR_OPCODE_POI, 2, 20, 20,
    format.VECTOR_OPCODE_LABEL_ROAD_REF, 3, 0, 30, 10,
    0
  ]);
  const packed = format.bitPackedTileSize(tile, 16);
  assert.ok(packed.bytes < tile.length);
  assert.equal(packed.deltaCount, 3);
  assert.equal(packed.absoluteDeltas, 1);
  const pyramid = format.analyzeBitPackedPyramid([{ tiles: [tile] }], 12, 16);
  assert.equal(pyramid.tileCount, 1);
  assert.equal(pyramid.currentBytes, 12 + 8 + tile.length);
  assert.equal(pyramid.bitPackedBytes, 12 + 6 + packed.bytes);
  assert.ok(pyramid.savingRatio > 0);
  assert.ok(pyramid.surfaceRatio > 1);
  assert.deepEqual(format.decodeBitPackedTile(packed.data, packed.bits, 16,
    packed.codebooks), tile);
});

test('rejects damaged vector directory offsets', () => {
  const image = format.create({
    tile: Uint8Array.from([6, 0, 0, 127, 63, 0]),
    latitude: 0,
    longitude: 0,
    metersPerPixel: 2
  });
  new DataView(image.payload.buffer).setUint32(0, image.payload.length + 1, true);
  assert.throws(() => format.readLevelTile(image.payload, image.levels[0], 0), /offsets/);
});

test('keeps a worst-case maximized vector grid inside the 640 KiB region', () => {
  const tile = [];
  for (let index = 0; index < 95; index += 1) tile.push(1, 0, 0, 127, 63);
  tile.push(0x81, 1, 1, 65, 0);
  const commandTile = Uint8Array.from(tile);
  assert.equal(commandTile.length, format.VECTOR_TILE_MAX);
  const columns = 28;
  const rows = 48;
  const image = format.createPyramid({
    levels: [{
      tiles: Array(columns * rows).fill(commandTile),
      columns,
      rows,
      metersPerPixel: 2,
      bounds: { north: 46.1, west: 0.1, south: 46.0, east: 0.3 }
    }],
    latitude: 46.05,
    longitude: 0.2
  });
  assert.ok(format.SECTOR_SIZE + image.dataSectors.length * format.SECTOR_SIZE < 655360);
  assert.ok(format.TILE_OFFSET + image.payload.length <= format.MAP_CAPACITY);
});

function directedEdges(lines) {
  const edges = new Set();
  for (const line of lines) {
    for (let index = 1; index < line.length; index += 1) {
      const start = line[index - 1];
      const end = line[index];
      if (start.x !== end.x || start.y !== end.y) edges.add(`${start.x},${start.y}>${end.x},${end.y}`);
    }
  }
  return edges;
}

test('stitches connected road pieces without reversing an edge', () => {
  const p = (x, y) => ({ x, y });
  const pieces = [
    [p(10, 10), p(20, 10)],
    [p(30, 12), p(40, 20)],
    [p(20, 10), p(30, 12)],
    [p(50, 50), p(40, 20)],
    [p(20, 10), p(30, 12)]
  ];
  const chains = format.stitchPolylines(pieces);
  assert.deepEqual(chains, [
    [p(10, 10), p(20, 10), p(30, 12), p(40, 20)],
    [p(50, 50), p(40, 20)]
  ]);
  assert.deepEqual(directedEdges(chains), directedEdges(pieces));
});

test('splits stitched chains at the radio polyline point limit', () => {
  const pieces = [];
  for (let index = 0; index < 30; index += 1) {
    pieces.push([{ x: index * 4, y: 5 }, { x: index * 4 + 4, y: 5 }]);
  }
  const chains = format.stitchPolylines(pieces);
  assert.deepEqual(chains.map(chain => chain.length), [12, 12, 9]);
  assert.deepEqual(chains[1][0], chains[0][11]);
  assert.deepEqual(directedEdges(chains), directedEdges(pieces));
});

test('keeps every directed edge of random networks in valid commands', () => {
  let seed = 12345;
  const random = limit => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % limit;
  };
  for (let round = 0; round < 200; round += 1) {
    const grid = [];
    for (let index = 0; index < 12; index += 1) grid.push({ x: random(128), y: random(64) });
    const pieces = [];
    for (let index = 0; index < 2 + random(30); index += 1) {
      const piece = [grid[random(grid.length)]];
      for (let length = random(4); length >= 0; length -= 1) piece.push(grid[random(grid.length)]);
      pieces.push(piece);
    }
    const chains = format.stitchPolylines(pieces);
    assert.deepEqual(directedEdges(chains), directedEdges(pieces));
    assert.ok(chains.every(chain => chain.length >= 2 &&
      chain.length <= format.VECTOR_POLYLINE_POINTS_MAX));
    const bytes = [];
    for (const chain of chains) format.appendPolyline(bytes, chain, 3);
    bytes.push(0);
    assert.equal(bytes.length - 1, chains.reduce((sum, chain) => sum + format.polylineSize(chain), 0));
    assert.equal(format.validVectorTile(Uint8Array.from(bytes)), bytes.length <= format.VECTOR_TILE_MAX);
  }
});

test('stores a chain as segments when the relative command is not smaller', () => {
  const p = (x, y) => ({ x, y });
  const segment = [];
  format.appendPolyline(segment, [p(0, 0), p(3, 4)], 5);
  assert.deepEqual(segment, [6, 0, 0, 3, 4]);
  const chain = [];
  format.appendPolyline(chain, [p(0, 0), p(3, 4), p(100, 60)], 1);
  assert.deepEqual(chain, [9, 3, 0, 0, (3 + 7) * 16 + 4 + 7, 0xff, 100, 60]);
  assert.equal(format.polylineSize([p(0, 0), p(3, 4), p(100, 60)]), chain.length);
});
