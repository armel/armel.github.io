'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'js', 'calibration-package.js'), 'utf8'
);

function loadPackage() {
  const context = { window: {}, Uint8Array, DataView };
  vm.runInNewContext(source, context);
  return context.window.UVStudioCalibrationPackage;
}

test('keeps legacy K1 calibration backups as raw 512-byte files', () => {
  const format = loadPackage();
  const profile = {
    id: 'k1k5v3', runtimeModelId: 1,
    calibration: { size: 512, formatId: 1, physicalBase: 0 }
  };
  const payload = new Uint8Array(512).fill(0x5a);
  const file = format.create(profile, payload);
  const parsed = format.parse(file);

  assert.equal(file.length, 512);
  assert.equal(parsed.legacy, true);
  assert.equal(parsed.modelId, 1);
  assert.deepEqual(Array.from(parsed.payload), Array.from(payload));
});

test('keeps K10 RFPARA backups raw, editable and model-selectable by size', () => {
  const format = loadPackage();
  const profile = {
    id: 'k10pro', runtimeModelId: 2,
    calibration: { size: 0x1000, formatId: 2, physicalBase: 0x20000 }
  };
  const payload = Uint8Array.from({ length: 0x1000 }, (_, index) => index & 0xff);
  const file = format.create(profile, payload);
  file[0] ^= 0x5a;
  file[file.length - 1] ^= 0xa5;
  const parsed = format.parse(file);

  assert.equal(file.length, 0x1000);
  assert.equal(parsed.legacy, false);
  assert.equal(parsed.raw, true);
  assert.equal(parsed.modelId, 2);
  assert.equal(parsed.formatId, 2);
  assert.equal(parsed.physicalBase, 0x20000);
  assert.equal(parsed.payloadCrc32, format.crc32(file));
  assert.deepEqual(Array.from(parsed.payload), Array.from(file));
});

test('rejects calibration files that are not one of the two raw .dat sizes', () => {
  const format = loadPackage();
  assert.throws(() => format.parse(new Uint8Array(0x1000 + 32)), /Unknown calibration backup format/);
  assert.throws(() => format.parse(new Uint8Array(1024)), /Unknown calibration backup format/);
});
