'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const shapes = require('../js/gps-map-shapes.js');

// A closed rectangle, in tile pixels.
const box = (left, top, right, bottom) => [
  { x: left, y: top }, { x: right, y: top }, { x: right, y: bottom },
  { x: left, y: bottom }, { x: left, y: top }
];
const merge = (buildings, streets = [], options = {}) =>
  shapes.mergeBuildings(buildings, streets, { metersPerPixel: 2, ...options });
const inkAt = (screen, x, y) => screen[y * 128 + x];
const inkIn = (screen, left, top, right, bottom) => {
  let ink = 0;
  for (let y = top; y <= bottom; y += 1)
    for (let x = left; x <= right; x += 1) ink += inkAt(screen, x, y);
  return ink;
};
// Commands of an absolute polygon, line or place name.
const polygon = points => [7, points.length, ...points.flatMap(point => [point.x, point.y])];
const label = (text, x, y) => [0xa0 + text.length, x, y, ...Buffer.from(text)];
const bare = { marker: false, metersPerPixel: 0 };
const render = (commands, options = {}) => shapes.renderScreen(
  [{ commands: [...commands, 0], left: 0, top: 0 }], { ...bare, ...options });

test('leaves sidewalks, crossings and corridors out of the map', () => {
  assert.equal(shapes.isClutterPath({ highway: 'footway', footway: 'sidewalk' }), true);
  assert.equal(shapes.isClutterPath({ highway: 'cycleway', cycleway: 'crossing' }), true);
  assert.equal(shapes.isClutterPath({ highway: 'footway', indoor: 'yes' }), true);
  assert.equal(shapes.isClutterPath({ highway: 'footway', tunnel: 'yes', layer: '-1' }), true);
  assert.equal(shapes.isClutterPath({ highway: 'footway', tunnel: 'yes', layer: '-1',
    name: 'Passage' }), false);
  assert.equal(shapes.isClutterPath({ highway: 'footway' }), false);
  assert.equal(shapes.isClutterPath({ highway: 'residential', footway: 'sidewalk' }), false);
});

test('ignores names which describe a door instead of a place', () => {
  for (const name of ['Issue de secours', 'SORTIE DE SECOURS', 'Emergency exit', 'Escalier B'])
    assert.equal(shapes.isUsefulName(name), false, name);
  for (const name of ['Rue de la Paix', 'Rue des Escaliers', 'Mairie'])
    assert.equal(shapes.isUsefulName(name), true, name);
});

test('merges the houses of a block but never across a street', () => {
  const houses = [[box(10, 10, 20, 20)], [box(22, 10, 32, 20)]];
  const joined = merge(houses);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].outlines.length, 1);
  assert.equal(joined[0].outlines[0].length, 4);
  const street = { points: [{ x: 21, y: 0 }, { x: 21, y: 63 }], reach: 3 };
  assert.equal(merge(houses, [street]).length, 2);
});

test('drops the sheds, keeps the large courtyards and fills the small ones', () => {
  assert.equal(merge([[box(10, 10, 12, 12)]]).length, 0);
  const large = merge([[box(10, 10, 50, 50), box(20, 20, 40, 40)]]);
  assert.equal(large.length, 1);
  assert.equal(large[0].outlines.length, 2);
  const small = merge([[box(10, 10, 50, 50), box(26, 26, 32, 32)]]);
  assert.equal(small[0].outlines.length, 1);
});

test('keeps every block inside two polygons of the radio', () => {
  // A comb: far more corners than one command can hold.
  const comb = [{ x: 4, y: 60 }];
  for (let tooth = 0; tooth < 10; tooth += 1) {
    const x = 4 + tooth * 12;
    comb.push({ x, y: 8 + tooth }, { x: x + 5, y: 8 + tooth },
      { x: x + 5, y: 48 }, { x: x + 12, y: 48 });
  }
  comb.push({ x: 124, y: 60 }, comb[0]);
  const blocks = merge([[comb]], [], { gap: 0 });
  assert.ok(blocks.length);
  for (const outline of blocks.flatMap(block => block.outlines)) {
    assert.ok(outline.length <= shapes.OUTLINE_POINTS_MAX);
    for (const part of shapes.splitOutline(outline)) assert.ok(part.length <= 16);
  }
});

test('cuts a long outline in two parts which share an edge that is not a wall', () => {
  const outline = Array.from({ length: 28 }, (_, index) => ({
    x: Math.round(60 + 50 * Math.cos(index * Math.PI / 14)),
    y: Math.round(31 + 28 * Math.sin(index * Math.PI / 14))
  }));
  const parts = shapes.splitOutline(outline);
  assert.deepEqual(parts.map(part => part.length), [16, 16]);
  for (const part of parts) assert.deepEqual(part[0], part[1]);
  const covered = new Set(parts.flat().map(point => `${point.x},${point.y}`));
  assert.equal(covered.size, 28);
  assert.deepEqual(shapes.splitOutline(outline.slice(0, 16)), [outline.slice(0, 16)]);
  // The wall goes all around, and no line crosses the building.
  const screen = render(parts.flatMap(polygon));
  assert.ok(inkAt(screen, outline[0].x, outline[0].y));
  assert.ok(inkAt(screen, outline[20].x, outline[20].y));
  for (let y = 11; y < 51; y += 2) assert.equal(inkIn(screen, 40, y, 80, y), 0);
});

test('gives both sides of a tile seam the same walls', () => {
  const building = [box(100, 12.4, 150, 40.7)];
  const left = merge([building])[0].outlines[0];
  const right = merge([building.map(ring => ring.map(point =>
    ({ x: point.x - 128, y: point.y })))])[0].outlines[0];
  const edge = (outline, x) => outline.filter(point => point.x === x)
    .map(point => point.y).sort((first, second) => first - second);
  assert.deepEqual(edge(left, 127), edge(right, 0));
  assert.equal(edge(left, 127).length, 2);
});

test('removes short dead ends but keeps through streets and the edge of the map', () => {
  const metre = 1 / 111320;
  const way = (id, ...points) => ({ id, geometry: points.map(([x, y]) =>
    ({ lon: x * metre, lat: y * metre })) });
  const area = { north: 1000 * metre, south: -1000 * metre, east: 1000 * metre, west: -1000 * metre };
  const main = way(1, [-900, 0], [0, 0], [100, 0], [900, 0]);
  const stub = way(2, [0, 0], [0, 30]);
  const long = way(3, [100, 0], [100, 400]);
  const lost = way(4, [300, 300], [340, 300]);
  const leaving = way(5, [900, 0], [990, 0]);
  const ids = roads => roads.map(element => element.id);
  const prune = roads => shapes.pruneNetwork(roads,
    { areas: [area], latitude: 0, metersPerPixel: 5 });
  const kept = prune([{ element: main, minor: false }, ...[stub, long, lost, leaving]
    .map(element => ({ element, minor: true }))]);
  assert.deepEqual(ids(kept), [1, 3, 5]);
  assert.equal(kept[0], main);
  // A main road is never seen as a dead end.
  assert.deepEqual(ids(prune([{ element: main, minor: false },
    { element: stub, minor: false }])), [1, 2]);
});

test('fills merged buildings with dots and leaves their courtyards empty', () => {
  const outer = box(10, 10, 60, 50).slice(0, 4);
  const yard = box(24, 20, 46, 40).slice(0, 4);
  const screen = render([...polygon(outer), ...polygon(yard)]);
  assert.ok(inkIn(screen, 12, 12, 22, 48) > 0);
  assert.equal(inkIn(screen, 25, 21, 45, 39), 0);
  assert.equal(inkIn(screen, 0, 0, 9, 63), 0);
  // Maps made before the merged blocks keep plain overlapping buildings.
  const former = render([...polygon(outer), ...polygon(yard)], { merged: false });
  assert.ok(inkIn(former, 25, 21, 45, 39) > 0);
});

test('draws whole names only, clear of the marker and the scale bar', () => {
  assert.ok(inkIn(render(label('PARIS', 20, 10)), 0, 0, 127, 63) > 0);
  for (const [x, y] of [[112, 10], [55, 30], [4, 56], [20, 60]])
    assert.equal(inkIn(render(label('PARIS', x, y)), 0, 0, 127, 63), 0, `${x},${y}`);
});

test('draws a rounded scale bar at both zooms of a level', () => {
  const end = options => {
    const screen = shapes.renderScreen([], { marker: false, ...options });
    let x = 2;
    while (inkAt(screen, x + 1, 61)) x += 1;
    return x - 2;
  };
  assert.equal(end({ metersPerPixel: 2 }), 25);
  assert.equal(end({ metersPerPixel: 2, shift: 1 }), 20);
  assert.equal(end({ metersPerPixel: 10 }), 20);
});

test('offers the enlarged view exactly where it fills a gap between two levels', () => {
  const steps = resolutions => resolutions.flatMap((value, index) =>
    shapes.magnifies(resolutions, index) ? [value / 2, value] : [value]);
  assert.deepEqual(steps([2]), [1, 2]);
  assert.deepEqual(steps([1]), [1]);
  assert.deepEqual(steps([2, 5]), [1, 2, 5]);
  assert.deepEqual(steps([2, 10]), [1, 2, 5, 10]);
  assert.deepEqual(steps([1, 5]), [1, 2.5, 5]);
  assert.deepEqual(steps([1, 2, 5, 10, 20]), [1, 2, 5, 10, 20]);
});
