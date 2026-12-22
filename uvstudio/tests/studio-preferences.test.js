'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadPreferences(localStorage) {
  const context = { localStorage, window: {} };
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'js', 'studio-preferences.js'),
    'utf8'
  );
  vm.runInNewContext(source, context);
  return context.window.UVStudioPreferences;
}

test('persists values when localStorage is available', () => {
  const values = new Map();
  const preferences = loadPreferences({
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  });

  assert.equal(preferences.get('theme', 'light'), 'light');
  assert.equal(preferences.set('theme', 'dark'), true);
  assert.equal(preferences.get('theme', 'light'), 'dark');
  assert.equal(preferences.remove('theme'), true);
  assert.equal(preferences.get('theme', 'light'), 'light');
});

test('falls back to session memory when storage access is denied', () => {
  const denied = new Error('storage denied');
  const preferences = loadPreferences({
    getItem() { throw denied; },
    setItem() { throw denied; },
    removeItem() { throw denied; }
  });

  assert.equal(preferences.get('kbdModel', 'K1'), 'K1');
  assert.equal(preferences.set('kbdModel', 'K5'), false);
  assert.equal(preferences.get('kbdModel', 'K1'), 'K5');
  assert.equal(preferences.remove('kbdModel'), false);
  assert.equal(preferences.get('kbdModel', 'K1'), 'K1');
});

test('reads both firmware repositories from the development branch in developer mode', () => {
  const values = new Map();
  const preferences = loadPreferences({
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  });
  // The branches of the K1 then the K10 sources, in the app and flash catalogs.
  const branches = () => ['app-catalog.js', 'flash-catalog.js'].flatMap(file => {
    const context = { UVStudioPreferences: preferences };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), context);
    const { UVStudioAppCatalog: apps, UVStudioFlashCatalog: flash } = context;
    return ['k1k5v3', 'k10pro'].map(id =>
      (apps ? apps.catalogSourceFor(id) : flash.sourceFor(id)).branch);
  });

  assert.equal(preferences.catalogBranch(), 'main');
  assert.deepEqual(branches(), Array(4).fill('main'));
  preferences.setDevCatalog(true);
  assert.match(preferences.catalogBranch(), /^feature_update_v\d+$/);
  assert.deepEqual(branches(), Array(4).fill(preferences.catalogBranch()));
  preferences.setDevCatalog(false);
  assert.deepEqual(branches(), Array(4).fill('main'));
});
