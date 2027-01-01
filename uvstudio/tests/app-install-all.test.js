// Install all: the real run of app-catalog.js, the real installation of flash.js
// and the real owner of the port, with a radio that accepts everything.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const flashSource = read('js/flash.js');
const catalogSource = read('js/app-catalog.js');

function sourceBetween(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

// broken: an app the radio refuses. onInstalled: called after each app.
async function studio({ broken = '', onInstalled = () => {} } = {}) {
  const operations = [];
  const written = [];
  const window = {
    dispatchEvent(event) {
      const { reason, operation } = event.detail;
      if (reason === 'operation-started') operations.push(`start ${operation.name}`);
      if (reason === 'operation-ended') operations.push('end');
    }
  };
  const image = new Uint8Array(0x20).fill(1);
  const context = {
    window, Uint8Array, setTimeout: callback => callback(), clearTimeout,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    t: (key, ...values) => [key, ...values].join('|'), log() {},
    // flash.js
    port: {}, readBuffer: [], progressContainer: null, appTargetSelect: { value: '0' },
    activeOperationToken: null, activeOperationName: null,
    appImage: null, appMeta: null, appSlotStatuses: new Map([[0, 2]]), appActiveSlotCount: 1,
    APP_SLOT_FIRST: 0, APP_HDR_SIZE: 0x10, APP_IMG_OFFSET: 0x1000, APP_ASSET_OFFSET: 0x100,
    APP_ASSET_MAX: 0x100, APP_WRITE_CHUNK: 0x10, APP_STATUS_INCOMPATIBLE: new Set(),
    updateActionButtons() {}, updateAppButtons() {}, runPendingToolsRefresh() {}, updateProgress() {},
    appOrderIsDirty: () => false, appPool: () => null, appMatchImageToRadio: () => true,
    appSlotKind: () => 'standard', appSlotCodeMax: () => 0x1000, appSlotLabel: String, appStatusText: String,
    appSelectFirstEmptySlot: () => true, appRenderRow() {}, appResetOrder() {}, appUpdateManagerSummary() {},
    connect: async () => {}, sleep: async () => {}, waitForProgressPaint: async () => {},
    requestDeviceInfo: async () => ({ timestamp: 1 }), appsProbe: async () => true,
    appErase: async () => 0, appWriteChunkRetry: async () => 0, appInfo: async () => ({}),
    appValidate: async () => (context.loading === broken ? 5 : 0),
    loadAppFromURL: async (url, name) => {
      context.loading = name;
      context.appImage = image;
      context.appMeta = { name, codeSize: 0x10, assetSize: 0, slotKind: 'standard', slotKinds: ['standard'] };
      return true;
    },
    // app-catalog.js
    installAll: null, installAllNote: '', catalogOperationPending: false, catalogProgress: null,
    appSelect: { options: [], value: '' }, appCatalogId: name => name, installAllReady: () => true,
    currentInstallPlan: () => ({
      install: ['one', 'two', 'three'].map(name => ({ name, url: `https://example.org/${name}.app` })),
      skipped: []
    }),
    installAllSkippedText: () => '', renderCatalogCards() {}, renderInstallAll() {}, updateCatalogProgress() {}
  };
  vm.createContext(context);
  vm.runInContext(read('js/studio-serial.js'), context);
  vm.runInContext([
    "const toolsSerial = window.UVStudioSerial.register('tools', {});",
    sourceBetween(flashSource, 'function beginToolsOperation', "\nwindow.addEventListener('beforeunload'"),
    sourceBetween(flashSource, 'async function finishAppOperation', '\nasync function appRefreshFlow'),
    sourceBetween(flashSource, 'async function withAppsInstallOperation', '\nfunction appUpdateOrderControls'),
    sourceBetween(flashSource, 'async function installAppFromURL', '\nasync function updateAppFromURL'),
    sourceBetween(catalogSource, 'async function runInstallAll', '\n    async function runDeleteAll')
  ].join('\n'), context);
  window.UVStudioFlash = {
    withAppsInstallOperation: context.withAppsInstallOperation,
    installAppFromURL: async (...args) => {
      const installed = await context.installAppFromURL(...args);
      if (installed) { written.push(args[1]); onInstalled(context, written); }
      return installed;
    }
  };
  return { context, operations, written, serial: window.UVStudioSerial };
}

test('installs every app in one operation, so the connection label stays still', async () => {
  const { context, operations, written, serial } = await studio();
  await context.runInstallAll();
  assert.deepEqual(written, ['one', 'two', 'three']);
  assert.deepEqual(operations, ['start apps-install', 'end']);
  assert.equal(context.installAllNote, 'appInstallAllDone|3');
  assert.equal(serial.isNavigationBlocked(), false);
});

test('frees the port when the run stops or fails', async () => {
  const stopped = await studio({ onInstalled: context => { context.installAll.stop = true; } });
  await stopped.context.runInstallAll();
  assert.deepEqual(stopped.written, ['one']);
  assert.deepEqual(stopped.operations, ['start apps-install', 'end']);
  assert.equal(stopped.context.installAllNote, 'appInstallAllStopped|1|3');

  const failed = await studio({ broken: 'two' });
  await failed.context.runInstallAll();
  assert.deepEqual(failed.written, ['one']);
  assert.deepEqual(failed.operations, ['start apps-install', 'end']);
  assert.equal(failed.context.installAllNote, 'appInstallAllFailed|two|1|3');
  assert.equal(failed.context.activeOperationToken, null);
});

test('starts nothing while another operation is in progress', async () => {
  const { context, operations, written } = await studio();
  const other = context.beginToolsOperation('dump-flash', false);
  await context.runInstallAll();
  assert.deepEqual(written, []);
  assert.equal(context.installAllNote, 'appInstallAllFailed|one|0|3');
  // The operation in progress is left alone.
  assert.equal(context.activeOperationToken, other);
  assert.deepEqual(operations, ['start dump-flash']);
});

test('an app installed by its own button keeps its own operation', async () => {
  const { context, operations } = await studio();
  assert.equal(await context.installAppFromURL('https://example.org/one.app', 'one', {}), true);
  assert.deepEqual(operations, ['start apps-install', 'end']);
  // An operation that is over is not taken for the one in progress.
  const old = context.beginToolsOperation('apps-install', true);
  context.endToolsOperation(old);
  operations.length = 0;
  assert.equal(await context.installAppFromURL('https://example.org/one.app', 'one', { operation: old }), true);
  assert.deepEqual(operations, ['start apps-install', 'end']);
});
