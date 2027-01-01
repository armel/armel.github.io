'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const studioVersionSource = fs.readFileSync(path.join(root, 'js', 'studio-version.js'), 'utf8');
const flashSource = fs.readFileSync(path.join(root, 'js', 'flash.js'), 'utf8');
const viewerSource = fs.readFileSync(path.join(root, 'js', 'k5viewer.js'), 'utf8');
const serialSource = fs.readFileSync(path.join(root, 'js', 'studio-serial.js'), 'utf8');
const studioSource = fs.readFileSync(path.join(root, 'js', 'studio.js'), 'utf8');
const appCatalogSource = fs.readFileSync(path.join(root, 'js', 'app-catalog.js'), 'utf8');
const studioCss = fs.readFileSync(path.join(root, 'css', 'studio.css'), 'utf8');
const toolsCss = fs.readFileSync(path.join(root, 'css', 'tools.css'), 'utf8');
const coreCss = fs.readFileSync(path.join(root, 'css', 'core.css'), 'utf8');

test('derives any multiboot edition from the canonical firmware filename', () => {
  const start = flashSource.indexOf('function slotEditionFromFilename');
  const end = flashSource.indexOf('\n\nfunction slotVersionFromFilename', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.extractEdition = slotEditionFromFilename;`,
    context
  );

  assert.equal(context.extractEdition('f4hwn.fusion.bin'), 'Fusion');
  assert.equal(context.extractEdition('f4hwn.expedition.bin'), 'Expedition');
  assert.equal(context.extractEdition('f4hwn.fieldops.bin'), 'FieldOps');
  assert.equal(context.extractEdition('f4hwn.future-profile.bin'), 'Future Profile');
  assert.equal(context.extractEdition('f4hwn.k1.fusion.v5.9.0.bin'), 'Fusion');
  assert.equal(context.extractEdition('f4hwn.compact.usb.v50.bin'), 'Compact');
  assert.equal(context.extractEdition('unrelated-firmware.bin'), '');
});

test('accepts compact and dotted versions in multiboot firmware metadata', () => {
  const start = flashSource.indexOf('function slotEditionFromFilename');
  const end = flashSource.indexOf('\n\nfunction slotBuildHeader', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.extractMeta = slotExtractMeta;`,
    context
  );

  const compact = context.extractMeta(
    Array.from(Buffer.from('\0RADIO v50\0', 'ascii')),
    'f4hwn.compact.usb.v50.bin'
  );
  assert.equal(compact.name, 'Compact');
  assert.equal(compact.fwVersion, 'v50');

  const dotted = context.extractMeta(
    Array.from(Buffer.from('\0F4HWN v5.9.0\0', 'ascii')),
    'f4hwn.fusion.v5.9.0.bin'
  );
  assert.equal(dotted.name, 'Fusion');
  assert.equal(dotted.fwVersion, 'v5.9.0');

  const legacy = context.extractMeta(
    Array.from(Buffer.from('\0F4HWN v5.9.0\0', 'ascii')),
    'f4hwn.fusion.bin'
  );
  assert.equal(legacy.name, 'Fusion');
  assert.equal(legacy.fwVersion, 'v5.9.0');

  const compactFallback = context.extractMeta(
    Array.from(Buffer.from('\0RADIO v50\0', 'ascii')),
    'f4hwn.compact.bin'
  );
  assert.equal(compactFallback.fwVersion, 'v50');
});

test('stores a custom display name in the multiboot header', () => {
  const start = flashSource.indexOf('function slotNormalizeName');
  const end = flashSource.indexOf('\n\nfunction slotParseHeader', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(
    `const SLOT_HDR_SIZE = 64;
     const SLOT_MAGIC = 0x31424D46;
     const SLOT_HDR_VERSION = 1;
     const SLOT_FLAG_COMMITTED = 1;
     ${flashSource.slice(start, end)};
     this.normalizeName = slotNormalizeName;
     this.buildHeader = slotBuildHeader;`,
    context
  );

  assert.equal(context.normalizeName('  Été   France  '), 'Ete France');
  assert.equal(context.normalizeName('12345678901234567890'), '123456789012345');
  const header = context.buildHeader(1234, 0xAABBCCDD, { name: 'France', fwVersion: 'v5.9.0' });
  const name = Buffer.from(header.slice(16, 32)).toString('ascii').replace(/\0.*$/, '');
  assert.equal(name, 'France');
});

test('offers the custom slot name before writing', () => {
  assert.match(html, /id="slotName"[^>]*maxlength="15"[^>]*disabled/);
  assert.ok(html.indexOf('id="slotName"') < html.indexOf('id="slotWriteBtn"'));
});

test('keeps the public version and its cache key aligned', () => {
  const version = studioVersionSource.match(/UVSTUDIO_VERSION = "([^"]+)"/)?.[1];
  assert.ok(version);
  assert.match(html, new RegExp(`js/studio-version\\.js\\?v=${version.replaceAll('.', '\\.')}`));
});

test('exposes the third-party project page through the shell router', () => {
  assert.match(html, /data-route="community" data-app="community"/);
  assert.match(html, /id="communityNav"[\s\S]*?aria-controls="communitySubnav"/);
  assert.match(html, /data-community-route="community\/projects" data-community-section="projects"/);
  assert.match(html, /data-community-route="community\/firmwares" data-community-section="firmwares"/);
  assert.match(html, /data-i18n="community_firmware_title">Firmwares<\/span>/);
  assert.match(html, /id="community-projects"/);
  assert.match(html, /id="community-firmwares"/);
  assert.match(html, /id="pane-community"/);
  assert.match(studioSource, /paneCommunity\.classList\.toggle\("active", app === "community"\)/);
  assert.match(studioSource, /\^community\\\/\(projects\|firmwares\)\$/);
  assert.match(studioSource, /target\.scrollIntoView\(\{ behavior: behavior \|\| "auto", block: "start" \}\)/);
  assert.match(studioSource, /paneCommunity\.scrollIntoView\(\{ behavior: "auto", block: "start" \}\)/);
  assert.match(studioSource, /window\.addEventListener\("load", restoreInitialCommunityAnchor, \{ once: true \}\)/);
  assert.match(studioSource, /let communitySubnavExpanded = false/);
  assert.match(studioSource, /const expanded = active && communitySubnavExpanded/);
  assert.match(studioSource, /communitySubnavExpanded = !communitySubnavExpanded/);
  assert.match(studioSource, /communitySubnavExpanded = item === communityNav/);
  assert.match(studioCss, /\.nav-subitem\.active/);
  assert.match(html, /https:\/\/dobrishinov\.github\.io\/uvk1-app-bench\/web\//);
  assert.match(html, /https:\/\/github\.com\/SmartReFleX\/UV-Studio-Mobile\/releases/);
  assert.match(html, /https:\/\/github\.com\/briand\/uv-k1-k5v3-firmware-custom\/releases/);
  assert.match(html, /https:\/\/github\.com\/Gogu-Qs\/GOGUFW-UV-K1-Messenger\/releases/);
  assert.match(html, /https:\/\/github\.com\/Gogu-Qs\/GOGUFW-UV-K1-Messenger\/wiki/);
  assert.match(html, /https:\/\/github\.com\/Robby69400\/Sonic\/tree\/main\/\.DOWNLOAD_HERE/);
  assert.match(html, /https:\/\/github\.com\/EthanYan6\/Dondji\/releases/);
  assert.match(html, /https:\/\/github\.com\/N7SIX\/UV-K1Series_ApeX-Edition_v7\.6\.0\/releases/);
  assert.equal((html.match(/class="community-firmware-feature" data-feature="multiboot"/g) || []).length, 4);
  assert.equal((html.match(/class="community-firmware-feature" data-feature="overlay"/g) || []).length, 3);
  assert.match(html, /community-project-icon-sonic[\s\S]*?viewBox="0 0 48 48"/);
  assert.doesNotMatch(html, /M3 12h2c1\.5 0 1\.5-6 3-6s1\.5 12 3 12/);
  assert.match(html, /community-project-icon-apex[\s\S]*?viewBox="0 0 100 100"[\s\S]*?<rect x="10" y="10" width="80" height="80" rx="10">/);
  assert.doesNotMatch(html, /community-project-icon-apex[\s\S]*?opacity=/);
  assert.doesNotMatch(html, /M3 18h18M5 15V9M9 15V6/);
  const firmwareCards = html.match(/<article class="community-project community-firmware[\s\S]*?<\/article>/g) || [];
  assert.equal(firmwareCards.length, 5);
  firmwareCards.forEach(card => {
    assert.match(card, /community-project-copy[\s\S]*?F4HWN/);
    assert.equal((card.match(/class="community-firmware-model" data-model="uv-k1"/g) || []).length, 1);
    assert.equal((card.match(/class="community-firmware-model" data-model="uv-k5-v3"/g) || []).length, 1);
  });
  assert.equal((html.match(/class="community-firmware-model"/g) || []).length, 10);
  assert.match(html, /<h3>ApeXLabs<\/h3>/);
  assert.doesNotMatch(html, /<h3>ApeX · ApeXLabs<\/h3>/);
  assert.doesNotMatch(html, /community-feature-scope/);
  assert.equal((html.match(/rel="noopener noreferrer"/g) || []).length, 19);
});

test('reconnects every runtime tool and refreshes device inventories', () => {
  assert.ok(flashSource.includes("navigator.serial.addEventListener('disconnect'"));
  assert.ok(serialSource.includes('navigator.serial.addEventListener("connect"'));
  assert.ok(serialSource.includes('navigator.serial.getPorts()'));
  assert.ok(flashSource.includes("toolsSerial.setState('reconnecting'"));
  assert.ok(flashSource.includes("toolsRefreshPending = activeToolsView === 'slots' || activeToolsView === 'apps'"));
  assert.ok(flashSource.includes('void slotRefreshFlow()'));
  assert.ok(flashSource.includes('void appRefreshFlow()'));
  assert.match(flashSource, /function toolsViewUsesRuntimeSerial[\s\S]*return view !== 'flash'/);
  assert.match(flashSource, /UVStudioSerial\.createReconnectManager/);
  assert.match(viewerSource, /UVStudioSerial\.createReconnectManager/);
  assert.doesNotMatch(flashSource, /slotAutoReconnecting|reconnectSlotPort|handleSlotHardwareDisconnect/);
  assert.match(html, /class="slots-list-toolbar">\s*<button[^>]+id="slotsRefreshBtn"[^>]+class="btn primary compact-toolbar-action slots-refresh"/);
  assert.match(toolsCss, /\.compact-toolbar-action\s*\{[^}]*height:\s*32px[^}]*font-size:\s*11px/s);
});

test('loads the shared RF Log protocol before both consumers', () => {
  const runtime = html.indexOf('js/runtime-protocol.js');
  const rf = html.indexOf('js/rf-log.js');
  const viewer = html.indexOf('js/k5viewer.js');
  const tools = html.indexOf('js/flash.js');
  assert.ok(runtime > 0 && runtime < rf && rf < viewer && viewer < tools);
});

test('loads radio profiles and bootloader detection before firmware tools', () => {
  const profiles = html.indexOf('js/radio-profiles.js');
  const bootloader = html.indexOf('js/bootloader-protocol.js');
  const tools = html.indexOf('js/flash.js');
  assert.ok(profiles > 0 && profiles < bootloader && bootloader < tools);
});

test('selects a dedicated K10 flash path without replacing the K1 implementation', () => {
  assert.match(flashSource, /async function flashFirmware\(fw, options = \{\}\)[\s\S]*detectBootloaderRadioProfile\(\)[\s\S]*radioProfile\.id === 'k10pro'[\s\S]*flashFirmwareK10[\s\S]*flashFirmwareK1/);
  assert.match(flashSource, /async function flashFirmwareK1[\s\S]*await waitForDeviceInfo\(\)[\s\S]*await performHandshake\(devInfo\.blVersion\)[\s\S]*await programFirmware\(fw/);
  assert.match(flashSource, /async function flashFirmwareK10[\s\S]*waitForK10DeviceInfo[\s\S]*prepareFirmware[\s\S]*performK10Handshake[\s\S]*programK10Firmware/);
  // Both hide the previous CHIRP driver; the Flash button offers the new one.
  for (const name of ['flashFirmwareK1', 'flashFirmwareK10']) {
    const start = flashSource.indexOf(`async function ${name}(`);
    const body = flashSource.slice(start, flashSource.indexOf('\n}\n', start));
    assert.match(body, /hideChirpDriverOffer\(\);/, name);
    assert.doesNotMatch(body, /maybeOfferChirpDriver/, name);
  }
  assert.match(flashSource, /matchesBootloaderVersion\(beacon\.profile, beacon\.version\)/);
});

test('shows the detected radio model and selects model-specific calibration', () => {
  assert.match(html, /id="studioRadioModel"[^>]*hidden[\s\S]*id="studioRadioModelText"/);
  assert.match(studioCss, /\.studio-radio-model\[hidden\] \{ display: none; \}/);
  assert.doesNotMatch(html, /studio-radio-model-icon/);
  assert.doesNotMatch(studioCss, /\.studio-radio-model::before/);
  assert.match(studioSource, /uvstudio:radioprofiledetected[\s\S]*renderRadioModel\(event\.detail\?\.profile\)/);
  assert.match(studioSource, /radioModelText\.textContent = label/);
  assert.match(flashSource, /function activeRadioSupports\(feature\)/);
  assert.doesNotMatch(flashSource, /radioProfileRegistry\?\.clear\('serial-disconnect'\)/);
  assert.match(flashSource, /activeRadioSupports\('calibrationDump'\)/);
  assert.match(flashSource, /activeRadioSupports\('calibrationRestore'\)/);
  assert.match(flashSource, /readK10Calibration/);
  assert.match(flashSource, /response\.data\.length < 7 \+ len/);
  assert.match(flashSource, /response\.data\.slice\(7, 7 \+ len\)/);
  assert.match(flashSource, /detectCalibrationProfile/);
  assert.match(flashSource, /fromRuntimeDeviceInfo/);
  assert.match(flashSource, /MSG_K10_CAL_COMMIT = 0x0778/);
  assert.doesNotMatch(html, /calibrationProfileNotice/);
  assert.match(flashSource, /activeRadioSupports\('externalFlash'\)/);
  assert.match(flashSource, /activeRadioSupports\('factoryRestore'\)/);
});

test('loads the app catalog after the installer API and exposes both selectors', () => {
  const flash = html.indexOf('js/flash.js');
  const catalog = html.indexOf('js/app-catalog.js');
  assert.ok(flash > 0 && catalog > flash);
  assert.match(html, /id="appCatalogVersionSelect"/);
  assert.match(html, /id="appCatalogSelect"/);
  assert.match(html, /id="appCatalogFallback"[^>]+role="status"[^>]+hidden/);
  assert.match(html, /id="appCatalogRetry"[^>]+data-i18n="appCatalogRetry"/);
  assert.match(appCatalogSource, /retryButton\.addEventListener\('click'.*load\(true\)/);
  assert.match(flashSource, /loadAppFromURL,/);
  assert.match(flashSource, /uvstudio:appselect/);
});

test('exposes 160 app slots only for K10 while retaining K1 and legacy capacities', () => {
  assert.match(flashSource, /const APP_SLOT_COUNT = 64/);
  assert.match(flashSource, /const APP_V6_SLOT_COUNT = 48/);
  assert.match(flashSource, /const APP_LEGACY_SLOT_COUNT = 16/);
  assert.match(flashSource, /appCompareVersions\(version, '7\.0\.0'\) >= 0/);
  assert.match(flashSource, /appCompareVersions\(version, '6\.1\.0'\) > 0/);
  assert.match(flashSource, /profile\?\.storage\?\.appActiveSlotCount/);
  assert.match(flashSource, /const storageProfile = appSelectStorageProfile\(fw\);\s*appSetSlotCount\(appSlotCountForFirmware\(fw\.name, storageProfile\)\)/);
  assert.match(html, /class="slots-table-wrap apps-table-wrap">\s*<table class="slots-table" id="appsTable"/);
  assert.match(toolsCss, /\.apps-table-wrap\s*\{[^}]*max-height:\s*442px[^}]*overflow:\s*auto/s);
  assert.match(toolsCss, /\.apps-table-wrap \.slots-table thead th\s*\{[^}]*position:\s*sticky/s);
  assert.match(toolsCss, /\.apps-table-wrap \.slots-table tbody tr\s*\{[^}]*height:\s*50px/s);
  assert.match(toolsCss, /\.apps-table-wrap \.slots-table tbody td\s*\{[^}]*height:\s*50px[^}]*padding-top:\s*8px/s);
});

test('selects the physical overlay-app region from the detected radio profile', () => {
  const start = flashSource.indexOf('let appStorageProfile =');
  const end = flashSource.indexOf('\n\nconst MSG_APP_INFO', start);
  assert.ok(start >= 0 && end > start);

  const k1 = { id: 'k1k5v3', storage: {
    appRegionBase: 0x102000,
    appSlotRegions: [
      { kind: 'standard', first: 0, count: 64, base: 0x102000,
        slotSize: 0x2000, codeMax: 0x1000, direction: 1 },
      { kind: 'super', first: 64, count: 16, top: 0x1ca000,
        slotSize: 0x4000, codeMax: 0x3000, direction: -1 }
    ]
  } };
  const k10 = { id: 'k10pro', storage: {
    appRegionBase: 0x2ec000,
    appSlotRegions: [
      { kind: 'standard', first: 0, count: 192, base: 0x2ec000,
        slotSize: 0x1000, codeMax: 0x40000, direction: 1 }
    ],
    appPool: { pages: 384, slots: 192, sectorSize: 0x1000, mapOffset: 0x64, mapMax: 64, hdrVersion: 2 }
  } };
  const radioProfileRegistry = {
    profiles: { k1k5v3: k1, k10pro: k10 },
    current: null,
    active() { return this.current; }
  };
  const context = {
    radioProfileRegistry,
    APP_SLOT_FIRST: 0,
    APP_SLOT_COUNT: 64,
    APP_SLOT_STRIDE: 0x2000,
    APP_CODE_MAX: 0x1000
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)};
     this.selectProfile = appSelectStorageProfile;
     this.slotAddress = appSlotAddress;
     this.slotSize = appSlotSize;
     this.slotKind = appSlotKind;
     this.pool = appPool;`,
    context
  );

  context.selectProfile({ runtimeProfile: k10 });
  // The K10 app pool: header page n of slot n, in the low region.
  assert.equal(context.slotAddress(0), 0x2ec000);
  assert.equal(context.slotAddress(128), 0x36c000);
  assert.equal(context.slotAddress(191), 0x3ab000);
  assert.equal(context.slotSize(128), 0x1000);
  assert.equal(context.slotKind(128), 'standard');
  assert.ok(context.pool());

  context.selectProfile({ runtimeProfile: k1 });
  assert.equal(context.slotAddress(0), 0x102000);
  assert.equal(context.slotAddress(63), 0x180000);
  assert.equal(context.slotAddress(64), 0x1c6000);
  assert.equal(context.slotAddress(79), 0x18a000);
  assert.equal(context.slotSize(64), 0x4000);
  assert.equal(context.slotKind(64), 'super');

  assert.equal(context.pool(), null);

  radioProfileRegistry.current = k10;
  context.selectProfile({ runtimeProfile: null });
  assert.equal(context.slotAddress(128), 0x36c000);

  radioProfileRegistry.current = null;
  context.selectProfile({ runtimeProfile: null });
  assert.equal(context.slotAddress(0), 0x102000);
  assert.match(flashSource, /appInfo\(APP_SUPER_SLOT_FIRST, 1500\)/);
  assert.match(flashSource, /radioProfileRegistry\.activate\(profile, 'runtime-app-capacity'\)/);
  assert.match(flashSource, /slotCount !== appActiveSlotCount \|\| storageProfileChanged \|\| poolChanged/);
  assert.match(flashSource, /appSetSlotCount\(slotCount, storageProfileChanged \|\| poolChanged\)/);
});

test('routes only large paged images to K1 super slots, and sizes pool apps in pages', () => {
  const start = flashSource.indexOf('function appParseHeader');
  const end = flashSource.indexOf('\n\nasync function appInfo', start);
  const needsStart = flashSource.indexOf('function appPoolNeeds');
  const needsEnd = flashSource.indexOf('\n\nfunction appSlotAddress', needsStart);
  assert.ok(start >= 0 && end > start && needsStart >= 0 && needsEnd > needsStart);
  const context = {
    APP_HDR_SIZE: 64,
    APP_CODE_MAX: 0x1000,
    APP_SUPER_CODE_MAX: 0x3000,
    APP_ASSET_MAX: 0x0f00,
    APP_FLAG_PAGED: 0x1000,
    APP_FLAG_BIG_SLOT: 0x2000,
    APP_FLAG_LOG_SHIFT: 4,
    APP_FLAG_LOG_MASK: 0x00f0
  };
  vm.runInNewContext(
    `${flashSource.slice(needsStart, needsEnd)};
     ${flashSource.slice(start, end)};
     this.parse = appParseHeader;
     this.plan = appImagePlan;
     this.convert = appConvertToPool;`,
    context
  );

  const header = new Uint8Array(64);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x31504146, true);
  view.setUint16(4, 1, true);   // fixed slots: header version 1
  header[6] = 1;
  header[7] = 5;
  view.setUint32(8, 10899, true);
  view.setUint16(18, 0x1001, true);
  header.set(Buffer.from('Spectrum\0', 'ascii'), 20);
  header.set(Buffer.from('1.0\0', 'ascii'), 36);
  const parsed = context.parse(header);
  assert.equal(parsed.apiMin, 5);
  assert.equal(parsed.flags, 0x1001);
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.plan(parsed, 64 + 10899))),
    { codeEnd: 64 + 10899, slotKind: 'super', slotKinds: ['super'], errorKey: null }
  );
  parsed.flags = 1;
  assert.equal(context.plan(parsed, 64 + 10899).errorKey, 'appPagedRequired');
  parsed.codeSize = 4096;
  assert.equal(context.plan(parsed, 64 + 4096).slotKind, 'standard');
  assert.deepEqual([...context.plan(parsed, 64 + 4096).slotKinds], ['standard']);
  // An app that keeps a record log (POCSAG RX) prefers a super slot.
  parsed.flags = 0x2001;
  assert.deepEqual([...context.plan(parsed, 64 + 4096).slotKinds], ['super', 'standard']);
  assert.equal(context.plan(parsed, 64 + 4096).errorKey, null);

  // Header version 2: the K10 app pool. No slot class, a size in pages: the
  // code, the assets past the header page and the log sectors (flags 4..7).
  const pooled = { ...parsed, hdrVersion: 2, codeSize: 20000, assetSize: 5000, flags: 0x1021 };
  const pool = context.plan(pooled, 64 + 20000 + 5000);
  assert.equal(pool.errorKey, null);
  assert.equal(pool.pool, true);
  assert.equal(pool.slotKind, 'super');
  assert.equal(pool.pages, 5 + 1 + 2);
  assert.equal(context.plan({ ...pooled, flags: 0x0001 }, 64 + 25000).errorKey, 'appPagedRequired');
  assert.equal(context.plan({ ...pooled, codeSize: 65 * 4096 }, 64 + 65 * 4096 + 5000).errorKey, 'appTooBig');
  assert.equal(context.plan({ ...pooled, hdrVersion: 3 }, 64 + 25000).pool, undefined);
  assert.equal(context.plan({ ...pooled, hdrVersion: 3 }, 64 + 25000).errorKey, 'appBadFile');

  // A standard fixed-slot app converts for the pool: header version 2, the
  // big-slot preference becomes 2 log sectors, code and assets untouched.
  const fixedImage = new Uint8Array(64 + 4000 + 100);
  fixedImage.set(header);
  const fixedView = new DataView(fixedImage.buffer);
  fixedView.setUint32(8, 4000, true);
  fixedView.setUint16(18, 0x2101, true);   // committed, shortcut 1, big slot
  fixedView.setUint16(60, 100, true);
  fixedImage.fill(0xA5, 64);
  const converted = context.convert(fixedImage);
  const convertedHeader = context.parse(converted);
  assert.equal(convertedHeader.hdrVersion, 2);
  assert.equal(convertedHeader.flags, 0x0121);
  assert.deepEqual([...converted.subarray(64)], [...fixedImage.subarray(64)]);
  assert.equal(context.parse(fixedImage).hdrVersion, 1, 'the original bytes are kept');
  const convertedPlan = context.plan(convertedHeader, converted.length);
  assert.equal(convertedPlan.pool, true);
  assert.equal(convertedPlan.pages, 1 + 2);
  fixedView.setUint16(18, 0x0001, true);
  assert.equal(context.parse(context.convert(fixedImage)).flags, 0x0001);
  // A paged fixed-slot app (FLV1 leaf directory) and a pool app do not.
  fixedView.setUint16(18, 0x1001, true);
  assert.equal(context.convert(fixedImage), null);
  fixedView.setUint16(18, 0x0001, true);
  fixedView.setUint16(4, 2, true);
  assert.equal(context.convert(fixedImage), null);
  assert.match(flashSource, /if \(!appMatchImageToRadio\(pool\)\) \{/);
});

test('detects K10 app capacity when runtime device info lacks model identity', async () => {
  const start = flashSource.indexOf('async function appsProbe(fw)');
  const end = flashSource.indexOf('\n\nfunction appParseHeader', start);
  assert.ok(start >= 0 && end > start);

  const k1 = { id: 'k1k5v3', storage: { appActiveSlotCount: 64, appSlotRegions: [
    { kind: 'standard', first: 0, count: 64 }, { kind: 'super', first: 64, count: 16 }
  ] } };
  const k10 = { id: 'k10pro', storage: { appActiveSlotCount: 192, appPool: { slots: 192 } } };
  let active = null;
  const logs = [];
  const activations = [];
  const slotCounts = [];
  const context = {
    APP_SLOT_FIRST: 0,
    APP_SUPER_SLOT_FIRST: 128,
    port: {},
    sleep: async () => {},
    t: key => key,
    log(message) { logs.push(message); },
    radioProfileRegistry: {
      profiles: { k1k5v3: k1, k10pro: k10 },
      active: () => active,
      activate(profile, source) {
        active = profile;
        activations.push([profile.id, source]);
      }
    },
    appInfo: async slot => ({ slot, status: slot === 128 ? 2 : 0 }),
    appStorageProfile: k1,
    appSelectStorageProfile({ runtimeProfile }) {
      const selected = runtimeProfile || active || k1;
      context.appStorageProfile = selected;
      return selected;
    },
    appSlotCountForFirmware: (_name, profile) => profile.storage.appActiveSlotCount,
    appSlotRegions: profile => profile?.storage?.appSlotRegions || [],
    // As in flash.js: an optional pool (the K1's) once the probe found it.
    appPoolFirmware: '',
    appPool: profile => {
      const pool = profile?.storage?.appPool || null;
      if (!pool?.optional) return pool;
      return context.appPoolFirmware === profile?.id ? pool : null;
    },
    appActiveSlotCount: 64,
    appSetSlotCount(count) {
      context.appActiveSlotCount = count;
      slotCounts.push(count);
    }
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.probe = appsProbe;`,
    context
  );

  const first = await context.probe({ name: 'F4HWN Fusion', runtimeProfile: null });
  assert.equal(first.slot, 0);
  assert.equal(active, k10);
  assert.deepEqual(activations, [['k10pro', 'runtime-app-capacity']]);
  assert.deepEqual(slotCounts, [192]);

  // A K1 firmware before API level 5 has no slot 64 either: classic slots only.
  context.appInfo = async slot => ({ slot, status: slot >= 64 ? 1 : 0 });
  context.appActiveSlotCount = 192;
  activations.length = 0;
  slotCounts.length = 0;
  await context.probe({ name: 'F4HWN Fusion', runtimeProfile: null });
  assert.equal(active, k1);
  assert.deepEqual(activations, [['k1k5v3', 'runtime-app-capacity']]);
  assert.deepEqual(slotCounts, [64]);

  // From API level 5 a K1 answers for slot 64: its 16 super slots follow.
  context.appInfo = async slot => ({ slot, status: slot === 128 ? 1 : (slot === 64 ? 2 : 0) });
  context.appActiveSlotCount = 64;
  activations.length = 0;
  slotCounts.length = 0;
  await context.probe({ name: 'F4HWN Fusion', runtimeProfile: k1 });
  assert.deepEqual(activations, []);
  assert.deepEqual(slotCounts, [80]);

  // A K10 firmware of the fixed slots (160 at most) has no slot 191: the
  // pool's layout differs, so nothing goes on before any erase.
  context.appInfo = async slot => ({ slot, status: slot >= 160 ? 1 : 0 });
  context.appActiveSlotCount = 192;
  activations.length = 0;
  slotCounts.length = 0;
  logs.length = 0;
  assert.equal(await context.probe({ name: 'F4HWN Fusion', runtimeProfile: k10 }), null);
  assert.deepEqual(activations, []);
  assert.deepEqual(slotCounts, []);
  assert.deepEqual(logs, ['appPoolOldFirmware']);

  // The K1's pool is optional: a firmware of the fixed slots (80 at most)
  // has no slot 95 and keeps them; one with the pool answers for it.
  const k1Pool = { id: 'k1k5v3', storage: { appActiveSlotCount: 64, appSlotRegions: [
    { kind: 'standard', first: 0, count: 64 }, { kind: 'super', first: 64, count: 16 }
  ], appPool: { slots: 96, optional: true } } };
  context.radioProfileRegistry.profiles.k1k5v3 = k1Pool;
  context.appInfo = async slot => ({ slot, status: slot >= 80 ? 1 : (slot === 64 ? 2 : 0) });
  context.appActiveSlotCount = 64;
  activations.length = 0;
  slotCounts.length = 0;
  logs.length = 0;
  await context.probe({ name: 'F4HWN Fusion', runtimeProfile: k1Pool });
  assert.equal(context.appPoolFirmware, '');
  assert.deepEqual(slotCounts, [80]);
  assert.deepEqual(logs, []);

  context.appInfo = async slot => ({ slot, status: slot >= 96 ? 1 : 2 });
  slotCounts.length = 0;
  await context.probe({ name: 'F4HWN Fusion', runtimeProfile: k1Pool });
  assert.equal(context.appPoolFirmware, 'k1k5v3');
  assert.deepEqual(slotCounts, [96]);
  assert.deepEqual(logs, []);
});

test('plans K10 app-pool pages like install_app.py and writes the firmware page map', async () => {
  const slice = (from, to) => {
    const start = flashSource.indexOf(from);
    const end = flashSource.indexOf(to, start);
    assert.ok(start >= 0 && end > start, from);
    return flashSource.slice(start, end);
  };
  const pool = { pages: 384, slots: 192, sectorSize: 0x1000, mapOffset: 0x64, mapMax: 64 };
  const rows = new Map();
  const context = {
    APP_ASSET_MAX: 0x0f00,
    APP_FLAG_PAGED: 0x1000,
    APP_FLAG_LOG_SHIFT: 4,
    APP_FLAG_LOG_MASK: 0x00f0,
    APP_READ_CHUNK: 128,
    appPool: () => pool,
    appSlotStatuses: new Map(Array.from({ length: 192 }, (_, slot) => [slot, 2])),
    appSlotPages: new Map(),
    appsTableBody: {
      querySelector: selector => rows.get(Number(/data-slot="(\d+)"/.exec(selector)[1])) || null
    },
    flash: new Map()
  };
  context.appReadChunk = async (slot, offset, _ts, length) =>
    (context.flash.get(slot) || new Uint8Array(0x1000).fill(0xff)).slice(offset, offset + length);
  vm.runInNewContext(
    `${slice('function crc32Bytes', '\n\n')}
     ${slice('function appPoolNeeds', '\n\nfunction appSlotAddress')}
     ${slice('function appPoolAppPages', '\n\n// App pool: the space left counts')}
     ${slice('function appPoolMapBytes', '\n// The pages the slot')}
     ${slice('async function appReadPoolMap', '\nasync function appWriteChunk')}
     ${slice('function appCatalogKey', '\n}\n')}\n}
     ${slice('function appPoolPlan', '\n\n// App pool install')}
     this.plan = appPoolPlan; this.mapBytes = appPoolMapBytes;
     this.readMap = appReadPoolMap; this.usage = appPoolUsage;`,
    context
  );
  const install = (slot, name, pages, flags = 0, codeSize = 0) => {
    rows.set(slot, { dataset: { appName: name, appFlags: String(flags), appCodeSize: String(codeSize), appAssetSize: '0' } });
    context.appSlotStatuses.set(slot, 0);
    context.appSlotPages.set(slot, pages);
  };

  // An empty pool: the first header page, then the pages past the slots.
  const first = context.plan('Test', 7);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), { slot: 0, pages: [192, 193, 194, 195, 196, 197, 198] });
  install(0, 'Test', first.pages, 0x1020, 0x4000);
  assert.deepEqual(JSON.parse(JSON.stringify(context.plan('Plain', 1))), { slot: 1, pages: [199] });
  // An update keeps its slot and may take its own pages again.
  assert.deepEqual(JSON.parse(JSON.stringify(context.plan('Test', 7))), { slot: 0, pages: [192, 193, 194, 195, 196, 197, 198] });
  // The name compares as the catalog's: spaces and case aside ("GPS Map" and "GPSMap").
  assert.equal(context.plan('T E S T', 7).slot, 0);
  // Past the slots' pages, the free header pages from the last one down.
  install(1, 'Big', Array.from({ length: 64 }, (_, index) => 199 + index), 0, 0x3F001);
  install(2, 'Big2', Array.from({ length: 64 }, (_, index) => 263 + index), 0, 0x40000);
  const late = context.plan('Late', 60);
  assert.equal(late.slot, 3);
  // 327..383 are left past the slots: 57 pages, then 191, 190, 189.
  assert.deepEqual([...late.pages.slice(55)], [382, 383, 191, 190, 189]);
  const usage = context.usage();
  assert.equal(usage.used, 8 + 65 + 65);
  assert.equal(usage.free, 384 - 138);
  // Apps by code size, in whole 4 KiB pages: 16 KB, then 256 KB twice.
  assert.deepEqual(JSON.parse(JSON.stringify([...usage.sizes])), [[16, 1], [256, 2]]);
  // The used space split: code; header pages and assets; record logs (KiB).
  assert.deepEqual({ ...usage.parts }, { code: 16 + 256 * 2, overhead: 8 + 4 + 4, log: 8 });
  assert.equal(context.plan('Huge', 300).errorKey, 'appPoolNoSpace');
  assert.deepEqual([...context.plan('Huge', 300).args], [4 * 301, 4 * 246]);
  // A header page another app's map lists is no free slot.
  install(3, 'Odd', [4]);
  assert.equal(context.plan('Next', 1).slot, 5);
  // A damaged map: its pages are unknown, nothing is installed until it goes.
  context.appSlotPages.set(3, null);
  assert.equal(context.plan('Next', 1).errorKey, 'appPoolBadMap');

  // The map (app_map_t): low 16 bits of the CRC32 over count, reserved, pages,
  // the firmware's and install_app.py's (zlib) CRC.
  const map = context.mapBytes([192, 193, 300]);
  const body = Buffer.from([3, 0, 192, 0, 193, 0, 0x2c, 1]);
  assert.deepEqual([...map.subarray(2)], [...body]);
  assert.equal(map[0] | (map[1] << 8), require('node:zlib').crc32(body) & 0xffff);
  const sector = new Uint8Array(0x1000).fill(0xff);
  sector.set(map, 0x64);
  context.flash.set(10, sector);
  assert.deepEqual([...await context.readMap(10, 0)], [192, 193, 300]);
  context.flash.set(193, sector);   // a map listing its own header page
  assert.equal(await context.readMap(193, 0), null);
  sector[0x64] ^= 1;                // a damaged CRC
  assert.equal(await context.readMap(10, 0), null);
});

test('selects boot-logo storage from the detected radio profile', () => {
  const start = flashSource.indexOf('function logoStorageForDevice');
  const end = flashSource.indexOf('\n\n// RF Log export timings', start);
  assert.ok(start >= 0 && end > start);

  const common = {
    transport: 'eeprom', logicalOffset: 0xc000,
    headerSize: 8, bitmapSize: 1024, chunkSize: 16,
    width: 128, height: 64
  };
  const k1 = { id: 'k1k5v3', logo: { ...common, physicalBase: 0x011000 } };
  const k10 = { id: 'k10pro', logo: { ...common, physicalBase: 0x200000 } };
  const context = {
    radioProfileRegistry: { profiles: { k1k5v3: k1 } },
    LOGO_HEADER_SIZE: 8,
    LOGO_BITMAP_SIZE: 1024,
    LOGO_WIDTH: 128,
    LOGO_HEIGHT: 64
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)};
     this.selectLogo = logoStorageForDevice;
     this.transferSize = logoTransferSize;`,
    context
  );

  assert.equal(context.selectLogo({ runtimeProfile: k10 }).physicalBase, 0x200000);
  assert.equal(context.selectLogo({ runtimeProfile: k1 }).physicalBase, 0x011000);
  assert.equal(context.selectLogo({ runtimeProfile: null }).physicalBase, 0x011000);
  assert.equal(context.transferSize(k10.logo), 1040);
  assert.doesNotMatch(flashSource, /const LOGO_EEPROM_OFFSET/);
  assert.equal((flashSource.match(/logoStorageForDevice\(devInfo\)/g) || []).length, 2);
  assert.match(flashSource, /let offset = logoStorage\.logicalOffset/);
  assert.match(flashSource, /logoDumpLink\.download = logoStorage\.downloadName/);
});

test('provides a catalog and compact installed-app manager', () => {
  assert.match(html, /id="appInstalledTab"/);
  assert.match(html, /id="appCatalogTab"/);
  assert.doesNotMatch(html, /id="appShowEmptySlots"/);
  assert.match(html, /class="btn primary compact-toolbar-action app-refresh-button" id="appRefreshBtn"[^>]+data-i18n="appsRefresh"/);
  assert.match(html, /class="btn danger compact-toolbar-action" id="appDeleteAllBtn"[^>]+data-i18n="appDeleteAll"[^>]+disabled/);
  assert.match(html, /id="appDeleteAllModal"[^>]+role="dialog"[^>]+aria-modal="true"/);
  assert.ok(html.indexOf('id="appRenumberBtn"') < html.indexOf('id="appRefreshBtn"'));
  assert.ok(html.indexOf('id="appOrderActions"') < html.indexOf('id="appRefreshBtn"'));
  assert.doesNotMatch(html, /id="appEmptyCatalogBtn"/);
  assert.match(html, /id="appCatalogSearch"/);
  assert.ok(html.indexOf('id="appCatalogLocalBuild"') < html.indexOf('id="appCatalogVersionSelect"'));
  assert.match(html, /id="appCatalogLocalBuildButton">Custom<\/button>/);
  assert.doesNotMatch(html, /id="appCatalogLocalBuildButton"[^>]+data-i18n/);
  assert.match(html, /id="appCatalogLocalBuildChange"[^>]+data-i18n="appLocalBuildChange"[^>]+hidden/);
  assert.match(appCatalogSource, /localBuildButton\.textContent = t\('appLocalBuild'\)/);
  assert.doesNotMatch(appCatalogSource, /t\('appLocalBuildFolder'/);
  assert.match(html, /id="appCategoryFilters"/);
  // No slot class in the catalog: every app shows its size in flash.
  assert.doesNotMatch(html, /data-category="super"/);
  assert.match(html, /data-category="other"[^>]*hidden/);
  assert.match(appCatalogSource, /APP_DETAILS\[id\] \|\| \['other'/);
  assert.match(appCatalogSource, /indexedDB\.open\(LOCAL_DIRECTORY_DB, 1\)/);
  assert.match(appCatalogSource, /store\.put\(handle, LOCAL_DIRECTORY_KEY\)/);
  assert.doesNotMatch(appCatalogSource, /versions\.push\(LOCAL_VERSION\)/);
  assert.match(appCatalogSource, /localBuildChangeButton\.addEventListener\('click'.*scanLocalBuild\(true\)/s);
  assert.match(flashSource, /appSelectFirstEmptySlot/);
  assert.match(flashSource, /appSlotStatuses\.size !== appActiveSlotCount/);
  assert.match(flashSource, /detail: \{ ready, installed, free, freeByKind, capacityByKind,/);
  assert.match(appCatalogSource, /freeByKind\?\.super/);
  assert.match(appCatalogSource, /const FIXED_SLOT_BYTES = \{ standard: 0x2000, super: 0x4000 \}/);
  assert.doesNotMatch(appCatalogSource, /appSuperBadge|dataset\.super/);
  assert.match(appCatalogSource, /className = 'app-catalog-tag app-catalog-size-tag'/);
  assert.doesNotMatch(flashSource, /appSuperBadge|appStandardBadge/);
  assert.match(flashSource, /group\.label = t\('appSlotSizeGroup', appSlotKindSize\(region\.kind\)\)/);
  // Fixed slots: the summary gives the app area's memory, as the pool's does.
  assert.match(flashSource, /appRenderCapacity\(\(totalBytes - usedBytes\) \/ 1024, totalBytes \/ 1024, sizes, parts\)/);
  assert.match(flashSource, /appRenderCapacity\(kib\(usage\.free\), kib\(pool\.pages\), usage\.sizes, usage\.parts\)/);
  assert.match(flashSource, /t\('appPoolCapacity', freeKib, totalKib\)/);
  // Apps are named by their code (4 KB, 8 or 12 KB paged); the header page,
  // assets and record log show in the summary's split bar and legend.
  assert.match(html, /id="appCapacityDetail"/);
  assert.match(html, /<span class="app-capacity-code"><\/span><span class="app-capacity-overhead"><\/span><span class="app-capacity-log"><\/span><span class="app-capacity-unused"><\/span>/);
  assert.match(appCatalogSource, /className = 'app-catalog-tag app-catalog-log-tag'/);
  assert.doesNotMatch(flashSource, /appManagerCapacity/);
  assert.match(appCatalogSource, /freeForKind === 0/);
  assert.doesNotMatch(flashSource, /appEmptyCatalogBtn/);
  assert.match(flashSource, /updateAppFromURL,/);
  assert.match(flashSource, /deleteAppSlot,/);
  assert.match(flashSource, /async function appDeleteAllFlow\(\)/);
  assert.match(flashSource, /await confirmAppDeleteAll\(slots\.length\)/);
  // The Catalog tab's Delete all, next to Install all, keeps its confirmation
  assert.match(flashSource, /deleteAllApps: \(\) => appDeleteAllFlow\(\),/);
  assert.match(flashSource, /for \(let index = 0; index < slots\.length; index\+\+\)/);
  assert.match(flashSource, /appDeleteAllBtn\.disabled = !serialSupported \|\| busy \|\| orderDirty \|\| !installed/);
  assert.match(flashSource, /class="slot-size"><span class="slot-code-size">—<\/span><span class="slot-asset-size"><\/span>/);
  assert.match(flashSource, /appSizeCode.*appFormatBytes\(Number\(row\.dataset\.appCodeSize\)\)/s);
  assert.match(flashSource, /appSizeAssets.*appFormatBytes\(Number\(row\.dataset\.appAssetSize\)\)/s);
  assert.match(appCatalogSource, /catalogAppState\(installed, metadata\)/);
  assert.match(appCatalogSource, /` \(\+\$\{formatByteSize\(metadata\.assetSize\)\}\)`/);
  assert.match(appCatalogSource, /appSizeAssets.*formatByteSize\(metadata\.assetSize\)/s);
  assert.match(toolsCss, /\.app-catalog-meta\s*\{[^}]*height:\s*14px[^}]*white-space:\s*nowrap/s);
  assert.match(appCatalogSource, /flash\.updateAppFromURL\(installed\.slot/);
  assert.match(appCatalogSource, /flash\.deleteAppSlot\(installed\.slot\)/);
  assert.match(appCatalogSource, /className = 'btn app-catalog-action app-catalog-install'/);
  assert.match(appCatalogSource, /setCatalogActionContent\(install, 'install', t\('appInstallBtn'\), actionSizers\)/);
  assert.match(appCatalogSource, /setCatalogActionContent\(update, 'update', `\$\{t\('appUpdateShort'\)\} → \$\{updateVersion\}`, actionSizers\)/);
  assert.match(appCatalogSource, /const actionSizers = \[\s*t\('appInstallBtn'\),\s*t\('appDelete'\),\s*`\$\{t\('appUpdateShort'\)\} → \$\{longestVersion\}`/);
  assert.match(toolsCss, /\.app-catalog-action-sizer\s*\{\s*visibility:\s*hidden/);
  assert.match(appCatalogSource, /update\.title = t\('appUpdateAction', updateVersion\)/);
  assert.match(appCatalogSource, /progressHost\(card\)\.appendChild\(createCatalogProgress\(progressState\.shown\)\)/);
  assert.doesNotMatch(appCatalogSource, /primarySlot|secondarySlot/);
  assert.match(appCatalogSource, /setCatalogActionContent\(remove, 'delete', t\('appDelete'\), actionSizers\)/);
  assert.match(html, /id="appOrderNotice"[^>]*hidden data-i18n="appOrderApplyFirst"/);
  assert.ok(html.indexOf('id="appCatalogTab"') < html.indexOf('id="appOrderNotice"'));
  assert.ok(html.indexOf('id="appOrderNotice"') < html.indexOf('id="appInstalledPanel"'));
  assert.match(toolsCss, /\.app-manager-tabs-row\s*\{[^}]*display:\s*flex/);
  assert.match(flashSource, /\[\[appCatalogTab, 'catalog'\], \[appCommunityTab, 'community'\]\]\.forEach\(\(\[tab, name\]\) => \{\s*if \(tab\) tab\.addEventListener\('click', \(\) => \{\s*if \(appOrderIsDirty\(\)\) \{\s*if \(appOrderNotice\) appOrderNotice\.hidden = false;\s*return;/);
  assert.match(flashSource, /if \(appOrderNotice && !dirty\) appOrderNotice\.hidden = true/);
  assert.match(flashSource, /async function installAppFromURL\([^)]*\) \{\s*if \(appOrderIsDirty\(\)\)/);
  assert.doesNotMatch(appCatalogSource, /orderPending|uvstudio:apporder/);
  assert.match(toolsCss, /\.app-catalog-card \.app-catalog-action svg\s*\{[^}]*width:\s*17px[^}]*stroke-width:\s*2/s);
  assert.match(toolsCss, /\.app-catalog-progress\s*\{[^}]*position:\s*absolute[^}]*right:\s*14px[^}]*bottom:\s*6px[^}]*left:\s*14px/s);
  assert.match(toolsCss, /\.app-catalog-card\s*\{[^}]*position:\s*relative[^}]*grid-template-columns:\s*38px minmax\(0, 1fr\)/s);
  assert.match(toolsCss, /\.app-catalog-content\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto/s);
  assert.match(toolsCss, /\.app-catalog-title\s*\{[^}]*grid-column:\s*1 \/ -1/s);
  assert.match(toolsCss, /\.app-catalog-actions\s*\{[^}]*grid-column:\s*2[^}]*grid-row:\s*2;/s);
  assert.match(appCatalogSource, /content\.append\(title, description, meta, actions\);\s*card\.append\(icon, content, createAppScreen\(app\)\)/);
  assert.match(toolsCss, /\.app-catalog-actions\s*\{[^}]*flex-direction:\s*column/s);
  assert.match(toolsCss, /\.app-catalog-description\s*\{[^}]*height:\s*calc\(2 \* 1\.45em\)[^}]*-webkit-line-clamp:\s*2/s);
  assert.doesNotMatch(toolsCss, /\.app-catalog-delete\.btn\s*\{[^}]*linear-gradient/s);
  assert.match(toolsCss, /\.app-catalog-icon\s*\{[^}]*color:\s*var\(--text-secondary\)[^}]*background:\s*color-mix\(in oklab, currentColor 5%/s);
  assert.match(toolsCss, /\.app-catalog-card\[data-category="radio"\]\s*\{\s*--app-category-color:\s*#3b82f6/);
  assert.match(toolsCss, /\.app-catalog-card\[data-category="games"\]\s*\{\s*--app-category-color:\s*#f59e0b/);
  assert.match(toolsCss, /\.app-catalog-tag\s*\{[^}]*color:\s*color-mix\(in oklab, var\(--app-category-color\) 78%[^}]*background:\s*color-mix\(in oklab, var\(--app-category-color\) 12%/s);
  assert.match(toolsCss, /\.app-catalog-size-tag\s*\{\s*--app-category-color:\s*var\(--accent\)/);
  assert.match(toolsCss, /\.app-category\.btn\[data-category="radio"\]\s*\{\s*--app-category-color:\s*#3b82f6/);
  assert.match(toolsCss, /\.app-category\.btn\.active\s*\{[^}]*var\(--app-category-color\) 84%[^}]*var\(--app-category-color\) 14%/s);
  assert.match(appCatalogSource, /catalogTabEl\.addEventListener\('click', \(\) => \{ void load\(\); \}\)/);
  assert.match(appCatalogSource, /communityTabEl\.addEventListener\('click', openApps\)/);
  assert.match(toolsCss, /\.apps-table-wrap tr\.app-slot-empty\s*\{\s*display:\s*none/);
  assert.doesNotMatch(html, /id="appEmptyReadBtn"/);
  assert.match(flashSource, /appRefreshBtn\.disabled = !serialSupported \|\| busy \|\| orderDirty/);
  assert.match(flashSource, /appRefreshBtn\.addEventListener\('click', \(\) => \{ void appRefreshFlow\(\); \}\)/);
  assert.match(flashSource, /const MSG_APP_ORDER = 0x076A, MSG_APP_ORDER_RESP = 0x076B/);
  assert.match(flashSource, /order: data\.length > 2 \+ APP_HDR_SIZE \? data\[2 \+ APP_HDR_SIZE\] : APP_ORDER_NONE/);
});

test('uses logical K10 app order and keeps physical reorder for the other radios', () => {
  assert.match(html, /id="appOrderActions" hidden/);
  assert.match(html, /id="appOrderCancelBtn"[^>]+data-i18n="appOrderCancel"/);
  assert.match(html, /id="appOrderApplyBtn"[^>]+data-i18n="appOrderApply"/);
  assert.match(html, /id="appRenumberBtn"[^>]+data-i18n="appRenumber"[^>]+hidden/);
  assert.doesNotMatch(flashSource, /const APP_REGION_BASE/);
  assert.match(flashSource, /function appSlotAddress\(slot\)[\s\S]*region\.direction < 0/);
  assert.match(flashSource, /function appSlotSize\(slot/);
  assert.match(flashSource, /const APP_SLOT_STRIDE = 0x2000/);
  assert.match(flashSource, /const MSG_APP_READ = 0x0760, MSG_APP_READ_RESP = 0x0761/);
  assert.match(flashSource, /async function appSetLogicalOrder/);
  assert.match(flashSource, /async function appReadSlotImage/);
  assert.match(flashSource, /async function appWriteSlotImage/);
  assert.match(flashSource, /function appOrderDragStart\(slot, event\)/);
  assert.match(flashSource, /function appOrderDragOver\(targetSlot, event\)/);
  assert.match(flashSource, /!appUsesLogicalOrder\(\) && appSlotKind\(targetSlot\) !== appSlotKind\(appOrderDragSlot\)/);
  assert.match(flashSource, /appOrderDraft\.splice\(appOrderDropIndex, 0, slot\)/);
  assert.match(flashSource, /String\(index \+ 1\)\.padStart\(3, '0'\)/);
  assert.match(flashSource, /appsTableWrap\.scrollTop \+= 14/);
  assert.match(flashSource, /row\.draggable = visible && !busy/);
  assert.match(flashSource, /await appReadChunk\(slot, offset, timestamp, length\)/);
  assert.match(flashSource, /await appErase\(slot, timestamp, true\)/);
  assert.match(flashSource, /await appWriteChunkRetry\(slot, offset, timestamp, chunk\)/);
  assert.match(flashSource, /await appVerifySlotImage\(slot, image, timestamp\)/);
  assert.match(flashSource, /async function appReadSlotImageRaw/);
  assert.match(flashSource, /async function appWriteSlotImageRaw/);
  assert.match(flashSource, /for \(const target of validateTargets\)[\s\S]*await appValidate\(target\)/);
  assert.match(toolsCss, /\.app-order-actions\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(toolsCss, /\.app-renumber-button\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(toolsCss, /\.apps-table-wrap\s*\{[^}]*overflow-anchor:\s*none/s);
  assert.match(toolsCss, /tr\.app-order-drop-before td\s*\{[^}]*box-shadow/s);
  assert.match(html, /css\/tools\.css\?v=103/);
  assert.match(html, /js\/flash\.js\?v=163/);
  assert.doesNotMatch(flashSource, /app-order-(?:up|down)/);
  assert.doesNotMatch(flashSource, /function appMoveInOrder/);
  const rewriteStart = flashSource.indexOf('async function appRewriteOrderFlow');
  const rewriteEnd = flashSource.indexOf('\n\nasync function appApplyOrderFlow', rewriteStart);
  const rewriteSource = flashSource.slice(rewriteStart, rewriteEnd);
  assert.match(rewriteSource, /const scopedSlotAccess = await hasAppSlotReadSupport/);
  assert.match(rewriteSource, /if \(!scopedSlotAccess && !\(await hasExternalFlashSupport/);
  assert.match(rewriteSource, /scopedSlotAccess[\s\S]*appReadSlotImageRaw/);
  assert.match(rewriteSource, /scopedSlotAccess[\s\S]*appWriteSlotImageRaw/);
  assert.ok(rewriteSource.indexOf('await appReadSlotImage(slot') <
    rewriteSource.indexOf('await appWriteSlotImage(move.target'));

  const start = flashSource.indexOf('function appOrderIsDirty');
  const end = flashSource.indexOf('\n\nfunction appCanReorder', start);
  const context = {
    appStorageProfile: { id: 'k10pro' },
    appSlotOrders: new Map([[0, 0], [128, 1], [1, 2]])
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)};
     this.moves = appOrderMoves;
     this.assignments = appLogicalOrderAssignments;`,
    context
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.moves([0, 4, 9], [4, 9, 0]))),
    [{ target: 0, source: 4 }, { target: 4, source: 9 }, { target: 9, source: 0 }]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.assignments([0, 128, 1]))),
    []
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.assignments([0, 1, 128]))),
    [{ slot: 1, order: 1 }, { slot: 128, order: 2 }]
  );

  const renumberStart = flashSource.indexOf('function appRenumberMoves');
  const renumberEnd = flashSource.indexOf('\n\nfunction appCanRenumber', renumberStart);
  const renumberContext = {
    appUsesLogicalOrder: () => false,
    appSlotRegions: () => [
      { kind: 'standard', first: 0, count: 128 },
      { kind: 'super', first: 128, count: 32 }
    ]
  };
  vm.runInNewContext(
    `${flashSource.slice(renumberStart, renumberEnd)}; this.moves = appRenumberMoves;`,
    renumberContext
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(renumberContext.moves([0, 1, 3, 4, 5]))),
    [
      { target: 2, source: 3 },
      { target: 3, source: 4 },
      { target: 4, source: 5 },
      { target: 5, source: 2 }
    ]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(renumberContext.moves([0, 2, 128, 130]))),
    [
      { target: 1, source: 2 },
      { target: 2, source: 1 },
      { target: 129, source: 130 },
      { target: 130, source: 129 }
    ]
  );
});

test('offers one-click updates for outdated multiboot firmware slots', () => {
  const slotsStart = html.indexOf('id="slotsTable"');
  const slotsEnd = html.indexOf('</table>', slotsStart);
  const slotsTable = html.slice(slotsStart, slotsEnd);
  assert.doesNotMatch(slotsTable, /data-i18n="appColUpdate"/);
  assert.ok(slotsTable.indexOf('data-i18n="slotColState"') < slotsTable.indexOf('data-i18n="appColActions"'));
  assert.match(flashSource, /className = 'btn table-icon-action is-primary slot-update-button'/);
  assert.match(flashSource, /eraseBtn\.hidden = true/);
  assert.match(flashSource, /resetBtn\.hidden = true/);
  assert.match(flashSource, /button\.hidden = !committed/);
  assert.match(flashSource, /actions\.appendChild\(updateBtn\);\s*actions\.appendChild\(eraseBtn\);\s*actions\.appendChild\(resetBtn\);/);
  assert.match(flashSource, /class="slot-actions"><div class="slot-actions-group"><\/div><\/td>/);
  assert.match(flashSource, /async function slotUpdateFlow/);
  assert.match(flashSource, /await slotWriteFlow\(\)/);
  assert.match(flashSource, /uvstudio:slotcatalogversions/);
  assert.match(toolsCss, /\.slot-update-button/);
});

test('marks an installed app only when the catalog has a newer version', () => {
  const start = flashSource.indexOf('function appVersionParts');
  const end = flashSource.indexOf('\n\nfunction appCatalogKey', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.compare = appCompareVersions;`,
    context
  );

  assert.ok(context.compare('1.2.9', '1.3.0') < 0);
  assert.equal(context.compare('v1.3', '1.3.0'), 0);
  assert.ok(context.compare('2.0.0', '1.9.9') > 0);
  assert.equal(context.compare('development', '1.0.0'), null);
  const keyStart = flashSource.indexOf('function appCatalogKey');
  const keyEnd = flashSource.indexOf('\n\nfunction appFirmwareVersionFromName', keyStart);
  assert.ok(keyStart >= 0 && keyEnd > keyStart);
  const keyContext = {};
  vm.runInNewContext(
    `${flashSource.slice(keyStart, keyEnd)}; this.catalogKey = appCatalogKey;`,
    keyContext
  );
  assert.equal(keyContext.catalogKey('DSC RX'), 'atisdscrx');
  assert.equal(keyContext.catalogKey('ATIS DSC RX'), 'atisdscrx');
  assert.equal(keyContext.catalogKey('DSCRX.app'), 'atisdscrx');
  assert.equal(keyContext.catalogKey('FM/AM Radio'), 'broadcastradio');
  assert.equal(keyContext.catalogKey('broadcastradio.app'), 'broadcastradio');
  assert.match(flashSource, /uvstudio:appcatalogversions/);
  assert.match(flashSource, /className = 'btn table-icon-action is-primary app-update-button'/);
  assert.match(flashSource, /className = 'btn table-icon-action is-danger app-act-delete'/);
  assert.match(flashSource, /className = 'btn table-icon-action is-danger slot-act-erase'/);
  assert.match(flashSource, /actions\.appendChild\(update\);\s*actions\.appendChild\(del\);/);
  assert.match(flashSource, /setTableActionIcon\(button, 'update', detail, targetVersion\)/);
  assert.match(flashSource, /await appInstallFlow\(\)/);
  const appsTable = html.slice(html.indexOf('id="appsTable"'), html.indexOf('</table>', html.indexOf('id="appsTable"')));
  assert.doesNotMatch(appsTable, /data-i18n="appColUpdate"/);
  assert.ok(appsTable.indexOf('data-i18n="slotColState"') < appsTable.indexOf('data-i18n="appColActions"'));
  assert.match(toolsCss, /\.app-update-button/);
  assert.match(toolsCss, /\.slot-actions\s*\{[^}]*width:\s*1%[^}]*text-align:\s*right/s);
  assert.match(toolsCss, /\.slot-actions-group\s*\{[^}]*display:\s*inline-flex/s);
  assert.match(toolsCss, /button\.table-icon-action\s*\{[^}]*width:\s*32px[^}]*background:\s*transparent/s);
  assert.match(toolsCss, /button\.table-icon-action svg\s*\{[^}]*width:\s*20px[^}]*stroke-width:\s*1\.9/s);
  assert.match(toolsCss, /button\.table-icon-action\.has-detail\s*\{[^}]*width:\s*auto[^}]*gap:\s*5px/s);
  assert.match(toolsCss, /\.table-action-detail\s*\{[^}]*font-family:\s*var\(--font-mono\)/s);
  assert.doesNotMatch(toolsCss, /table-icon-action\.is-(?:primary|danger)\s*\{\s*color:/);
  assert.match(flashSource, /function tableActionVersionLabel\(version\)/);
  assert.match(flashSource, /querySelector\('\.slot-version'\)\.textContent = committed \? \(tableActionVersionLabel\(hdr\.fwVersion\) \|\| '—'\)/);
  const labelStart = flashSource.indexOf('function tableActionVersionLabel');
  const labelEnd = flashSource.indexOf('\n\nfunction setTableActionIcon', labelStart);
  const labelContext = {};
  vm.runInNewContext(
    `${flashSource.slice(labelStart, labelEnd)}; this.label = tableActionVersionLabel;`,
    labelContext
  );
  assert.equal(labelContext.label('v1.8'), '1.8');
  assert.equal(labelContext.label('1.8'), '1.8');
  assert.match(flashSource, /update: '<svg class="table-action-update-icon"[^']+M21 12a9 9 0 1 1-3-6\.7[^']+M21 4v6h-6/);
  assert.match(toolsCss, /svg\.table-action-update-icon,\s*[^\{]*svg\.table-action-reset-icon\s*\{[^}]*stroke-width:\s*2/s);
  assert.match(flashSource, /reset: '<svg class="table-action-reset-icon"[^']+m7 21-4\.3-4\.3[^']+m5 11 9 9[^']+M7 21h15/);
  assert.match(flashSource, /delete: '<svg[^']+<path d="M3 6h18"/);
  assert.doesNotMatch(flashSource, /class="(?:app|slot)-update-cell"/);
});

test('checks installed apps against the detected Fusion catalog', () => {
  const start = flashSource.indexOf('function appVersionParts');
  const end = flashSource.indexOf('\n\nconst appFileInput', start);
  assert.ok(start >= 0 && end > start);
  const context = {
    APP_SLOT_COUNT: 64,
    APP_V6_SLOT_COUNT: 48,
    APP_LEGACY_SLOT_COUNT: 16
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.extract = appFirmwareVersionFromName; this.slotCount = appSlotCountForFirmware;`,
    context
  );

  assert.equal(context.extract('F4HWN Labs v6.0.0'), '6.0.0');
  assert.equal(context.extract('F4HWN Labs v6.0'), '6.0.0');
  assert.equal(context.extract('F4HWN v6.1.0 beta'), '6.1.0');
  assert.equal(context.extract('unknown firmware'), '');
  assert.equal(context.slotCount('F4HWN Labs v6.1.0'), 16);
  assert.equal(context.slotCount('F4HWN Fusion v6.1.1'), 48);
  assert.equal(context.slotCount('F4HWN Fusion v6.2.0'), 48);
  assert.equal(context.slotCount('F4HWN Fusion v6.99.0'), 48);
  assert.equal(context.slotCount('F4HWN Fusion v7.0'), 64);
  assert.equal(context.slotCount('F4HWN Fusion v7.0', {
    id: 'k10pro', storage: { appActiveSlotCount: 160 }
  }), 160);
  assert.equal(context.slotCount('F4HWN Fusion v7.0.0'), 64);
  assert.equal(context.slotCount('F4HWN Fusion v7.1.0'), 64);
  assert.equal(context.slotCount('unknown firmware'), 16);
  assert.match(flashSource, /uvstudio:appfirmwareversion/);
  assert.match(flashSource, /uvstudio:appcatalogcompatibility/);
  assert.match(flashSource, /appStateFirmwareMismatch/);
});

test('downloads a catalog app and forwards its filename to the installer', async () => {
  const start = flashSource.indexOf('async function loadAppFromURL');
  const end = flashSource.indexOf('\n\nif (appFileInput)', start);
  assert.ok(start >= 0 && end > start);
  const expected = Uint8Array.from([0x46, 0x41, 0x50, 0x31]);
  const loaded = {};
  const context = {
    AbortController,
    URL,
    fetch: async url => {
      assert.equal(String(url), 'https://example.test/archive/apps/v6.0.0/Beacon.app');
      return { ok: true, arrayBuffer: async () => expected.buffer };
    },
    beginAppImageLoad: source => {
      assert.equal(source, 'catalog');
      return 1;
    },
    appImageLoadSeq: 1,
    appImageLoadAbort: null,
    setAppImageBuffer: (buf, name) => {
      loaded.bytes = new Uint8Array(buf);
      loaded.name = name;
      return true;
    },
    clearAppImage() {},
    log() {},
    t: key => key
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.load = loadAppFromURL;`,
    context
  );

  const loadedOk = await context.load(
    'https://example.test/archive/apps/v6.0.0/Beacon.app',
    'Beacon.app'
  );
  assert.deepEqual(Array.from(loaded.bytes), Array.from(expected));
  assert.equal(loaded.name, 'Beacon.app');
  assert.equal(loadedOk, true);
});

test('loads resilient preferences before i18n and application consumers', () => {
  const preferences = html.indexOf('js/studio-preferences.js');
  const i18n = html.indexOf('js/studio-i18n.js');
  const viewer = html.indexOf('js/k5viewer.js');
  const studio = html.indexOf('js/studio.js');
  assert.ok(preferences > 0 && preferences < i18n && i18n < viewer && viewer < studio);
});

test('keeps live-view-only controls out of the RF Log toolbar', () => {
  ['keyboardToggleBtn', 'keyboardDetachBtn', 'helpBtn'].forEach(id => {
    assert.match(html, new RegExp(`class="[^"]*viewer-live-only[^"]*" id="${id}"`));
  });
  assert.match(html, /id="pane-viewer" data-viewer-mode="live"/);
});

test('exposes the responsive sidebar toggle to assistive technologies', () => {
  assert.match(html, /id="hamburgerMenu"[^>]*data-i18n-aria-label="toggle_menu"/);
  assert.match(html, /id="hamburgerMenu"[^>]*aria-controls="studioSidebar"/);
  assert.match(html, /id="hamburgerMenu"[^>]*aria-expanded="true"/);
  assert.match(html, /<aside class="sidebar" id="studioSidebar">/);
});

test('groups paired maintenance actions into resource views', () => {
  const views = [...html.matchAll(/data-tool-view="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(views, ['flash', 'slots', 'apps', 'external-flash', 'gps-map', 'factory-reset', 'calibration', 'logo', 'rf-log']);
  views.forEach(view => assert.match(html, new RegExp(`id="${view}-content"`)));
  ['dump', 'restore', 'logo-upload', 'logo-dump', 'flash-dump', 'flash-restore'].forEach(action => {
    assert.match(html, new RegExp(`id="${action}-content"[^>]+data-action-panel=`));
  });
});

test('keeps Fusion-only tools together in the sidebar', () => {
  const apps = html.indexOf('data-route="apps"');
  const externalFlash = html.indexOf('data-route="external-flash"');
  const factoryReset = html.indexOf('data-route="factory-reset"');
  const calibration = html.indexOf('data-route="calibration"');
  assert.ok(apps >= 0 && externalFlash > apps && factoryReset > externalFlash && calibration > factoryReset);
  assert.match(html, /class="nav-item nav-item-fusion" data-route="apps"[^>]+data-name="Apps \(Fusion only\)"/);
  assert.match(html, /class="nav-item nav-item-fusion" data-route="external-flash"[^>]+data-name="External Flash \(Fusion only\)"/);
  assert.match(html, /class="nav-item nav-item-fusion" data-route="factory-reset"[^>]+data-name="Factory Reset \(Fusion only\)"/);
  assert.equal((html.match(/class="tag" data-i18n="studio_nav_fusion_only"/g) || []).length, 3);
  assert.equal((html.match(/class="tag" data-i18n="studio_nav_fusion_only" hidden/g) || []).length, 3);
  assert.match(studioCss, /\.nav-item-fusion\s*\{[^}]*gap:\s*8px/);
  assert.match(studioCss, /\.nav-item-fusion \.tag\s*\{[^}]*margin-left:\s*auto/);
  assert.match(studioCss, /\.nav-item-fusion \.tag\s*\{[^}]*margin-right:\s*0/);
  assert.match(studioCss, /\.nav-item:disabled > svg,\s*\.nav-item:disabled \.nav-item-label\s*\{[^}]*opacity:\s*0\.5/s);
  assert.match(studioCss, /\.nav-item:disabled \.tag\s*\{[^}]*opacity:\s*1[^}]*filter:\s*none/s);
  assert.match(html, /css\/studio\.css\?v=42/);
});

test('adapts tool badges to the connected firmware generation', () => {
  const start = flashSource.indexOf('function firmwareUsesServiceNavigation');
  const end = flashSource.indexOf('\n\n// ========== UI UPDATE ==========', start);
  assert.ok(start >= 0 && end > start);

  const makeTag = () => ({
    hidden: false,
    textContent: '',
    setAttribute(name, value) { this[name] = value; }
  });
  const makeItem = () => ({
    dataset: {},
    title: '',
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; }
  });
  const events = [];
  const context = {
    connectedFirmwareName: '',
    connectedRadioProfileId: '',
    firmwareNavigationConnected: false,
    navigationCapabilities: null,
    appsNavigationTag: makeTag(),
    externalFlashNavigationTag: makeTag(),
    factoryResetNavigationTag: makeTag(),
    appsNavigationItem: makeItem(),
    externalFlashNavigationItem: makeItem(),
    factoryResetNavigationItem: makeItem(),
    gpsMapNavigationItem: makeItem(),
    gpsMapNavigationTag: makeTag(),
    t(key) { return key; },
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    window: { dispatchEvent(event) { events.push(event.type); } }
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.applyPolicy = applyFirmwareNavigationPolicy; this.applyCapabilities = applyNavigationCapabilities; this.isService = firmwareUsesServiceNavigation; this.keepProfile = shouldKeepFirmwareNavigationProfile; this.clearOnSerialState = shouldClearFirmwareNavigationOnSerialState;`,
    context
  );

  assert.equal(context.isService('F4HWN v6.9.9'), false);
  assert.equal(context.isService('F4HWN v50'), false);
  assert.equal(context.isService('F4HWN v7.0.0'), true);
  assert.equal(context.isService('F4HWN v70'), true);
  assert.equal(context.isService('unknown'), false);
  assert.equal(context.keepProfile({ reason: 'navigation', nextOwner: 'viewer' }), true);
  assert.equal(context.keepProfile({ reason: 'handoff', nextOwner: 'tools' }), true);
  assert.equal(context.keepProfile({ reason: 'navigation', nextOwner: null }), false);
  assert.equal(context.keepProfile({ reason: 'user', nextOwner: 'viewer' }), false);
  assert.equal(context.clearOnSerialState({ state: 'disconnected', previousOwner: 'viewer', reason: 'navigation', nextOwner: 'tools' }), false);
  assert.equal(context.clearOnSerialState({ state: 'disconnected', previousOwner: 'viewer', reason: 'user' }), true);
  assert.equal(context.clearOnSerialState({ state: 'reconnecting', owner: 'viewer', reason: 'hardware-disconnect' }), true);

  context.applyPolicy('', false);
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);

  context.applyPolicy('F4HWN v6.9.9');
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);
  context.applyCapabilities({ apps: true, externalFlash: true });
  assert.equal(context.appsNavigationItem.dataset.capabilityKnown, 'true');
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityKnown, 'true');
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityKnown, 'true');
  assert.equal(context.appsNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);
  context.applyCapabilities({ apps: true, externalFlash: false });
  assert.equal(context.appsNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.appsNavigationTag.hidden, false);
  assert.equal(context.appsNavigationTag['data-i18n'], 'studio_nav_labs_only');
  assert.equal(context.externalFlashNavigationTag.hidden, false);
  assert.equal(context.externalFlashNavigationTag['data-i18n'], 'studio_nav_labs_only');
  assert.equal(context.factoryResetNavigationTag.hidden, false);
  assert.equal(context.factoryResetNavigationTag['data-i18n'], 'studio_nav_labs_only');
  // An unrecognized firmware is pointed to Fusion, the current edition.
  context.applyPolicy('unknown');
  assert.equal(context.appsNavigationTag.hidden, false);
  assert.equal(context.appsNavigationTag['data-i18n'], 'studio_nav_fusion_only');
  context.applyPolicy('F4HWN v6.9.9');
  context.applyCapabilities({ apps: false, externalFlash: true });
  assert.equal(context.appsNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityDisabled, 'true');
  context.applyCapabilities(null);
  assert.equal(context.appsNavigationItem.dataset.capabilityKnown, 'false');
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityKnown, 'false');
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityKnown, 'false');
  events.length = 0;

  context.applyPolicy('F4HWN v7.0.0');
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);
  context.applyCapabilities({ apps: true, externalFlash: false });
  assert.equal(context.appsNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.externalFlashNavigationTag.hidden, false);
  assert.equal(context.externalFlashNavigationTag['data-i18n'], 'studio_nav_service_only');
  assert.equal(context.factoryResetNavigationTag.hidden, false);
  assert.equal(context.factoryResetNavigationTag['data-i18n'], 'studio_nav_service_only');
  assert.equal(context.externalFlashNavigationItem['data-i18n-title'], 'studio_nav_unavailable_edition');
  assert.deepEqual(events, ['uvstudio:navigationcapabilitieschange']);
  context.applyCapabilities({ apps: false, externalFlash: true });
  assert.equal(context.appsNavigationItem.dataset.capabilityDisabled, 'true');
  assert.equal(context.appsNavigationTag.hidden, false);
  assert.equal(context.appsNavigationTag['data-i18n'], 'studio_nav_fusion_only');
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);
  context.applyCapabilities(null);
  assert.equal(context.externalFlashNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.factoryResetNavigationItem.dataset.capabilityDisabled, undefined);
  assert.equal(context.appsNavigationTag.hidden, true);
  assert.equal(context.externalFlashNavigationTag.hidden, true);
  assert.equal(context.factoryResetNavigationTag.hidden, true);

  // GPS Map needs a UV-K10 Pro. The K1 / K5 V3 report no model.
  // Without a radio, or before it is probed, the page waits for one.
  const k10 = { id: 'k10pro' };
  const gpsMap = (name, connected, profile) => {
    context.applyPolicy(name, connected, profile);
    context.applyCapabilities(connected ? { apps: true, externalFlash: true } : null);
    const { dataset, 'data-i18n-title': title } = context.gpsMapNavigationItem;
    assert.equal(context.gpsMapNavigationTag.hidden, false);
    return [dataset.capabilityKnown, dataset.capabilityDisabled,
      context.gpsMapNavigationTag['data-i18n'], title];
  };
  const available = ['true', undefined, 'gps_map_poc', undefined];
  const waiting = ['false', undefined, 'gps_map_poc', undefined];
  for (const name of ['F4HWN v8.0.0', 'F4HWN v10.0.0'])
    assert.deepEqual(gpsMap(name, true, k10), available, name);
  for (const name of ['F4HWN v50', 'F4HWN v6.3.0', 'F4HWN v7.0.0', 'F4HWN v8.0.0', 'unknown'])
    for (const profile of [null, { id: 'k1k5v3' }])
      assert.deepEqual(gpsMap(name, true, profile),
        ['true', 'true', 'studio_nav_k10_required', 'gps_map_install_k10_only'], name);
  gpsMap('F4HWN v8.0.0', true, null);
  assert.deepEqual(gpsMap('', false), waiting);
  assert.match(studioSource, /editionSensitiveRoutes = new Set\(\["apps", "external-flash", "gps-map", "factory-reset"\]\)/);

  assert.match(flashSource, /await requestDeviceInfo\(\{ timeoutMs: 1500 \}\)/);
  assert.match(flashSource, /const name = logDeviceInfo\(resp\.data\);[\s\S]*fromRuntimeDeviceInfo\(resp\.data\)[\s\S]*applyFirmwareNavigationPolicy\(name, undefined, runtimeProfile\)/);
  assert.match(flashSource, /appInfo\(APP_SLOT_FIRST, NAVIGATION_PROBE_TIMEOUT_MS\)/);
  assert.match(flashSource, /deviceInfo\.timestamp, NAVIGATION_PROBE_TIMEOUT_MS, 0/);
  assert.match(studioSource, /item\.dataset\.capabilityDisabled === "true"/);
  assert.match(studioSource, /uvstudio:navigationcapabilitieschange/);

  const localeDir = path.join(root, 'locales');
  fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file)).forEach(file => {
    const localeContext = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), localeContext);
    const dictionary = localeContext.window.UVSTUDIO_LOCALES[file.slice(0, 2)];
    assert.ok(dictionary.studio_nav_service_only, `${file}: service-only badge`);
    assert.ok(dictionary.studio_nav_fusion_only, `${file}: Fusion-only badge`);
    assert.ok(dictionary.studio_nav_unavailable_edition, `${file}: unavailable edition title`);
    assert.ok(dictionary.studio_nav_k10_required, `${file}: K10 Pro badge`);
    assert.ok(dictionary.gps_map_install_k10_only, `${file}: K10 Pro title`);
  });
});

test('detects the firmware profile when Live Viewer owns the serial port', () => {
  assert.match(html, /js\/runtime-protocol\.js\?v=2/);
  assert.match(html, /js\/k5viewer\.js\?v=42/);
  assert.match(viewerSource, /PROFILE_MSG_DEVICE_INFO_REQUEST = 0x0514/);
  assert.match(viewerSource, /PROFILE_MSG_APP_INFO = 0x0730/);
  assert.match(viewerSource, /PROFILE_MSG_EXTERNAL_FLASH_READ = 0x0738/);
  assert.match(viewerSource, /fromRuntimeDeviceInfo\(deviceInfo\)/);
  assert.match(viewerSource, /viewer-runtime-device-info/);
  assert.match(viewerSource, /void detectViewerFirmwareProfile\(connectionSession\)/);
  assert.match(viewerSource, /if \(reconnected\) \{\s*firstFrameAfterReconnect = false;\s*void detectViewerFirmwareProfile\(serialSession\)/);
  assert.doesNotMatch(viewerSource, /setState\('connected', \{ reason: 'auto-reconnect' \}\);\s*void detectViewerFirmwareProfile/);
  assert.match(viewerSource, /new CustomEvent\('uvstudio:firmwareprofiledetected'/);
  assert.match(flashSource, /addEventListener\('uvstudio:firmwareprofiledetected'/);
  assert.match(flashSource, /snapshot\?\.owner !== 'viewer'/);
  assert.match(flashSource, /applyFirmwareNavigationPolicy\(detail\.name, true, detail\.radioProfile\)/);
  assert.match(flashSource, /applyNavigationCapabilities\(detail\.capabilities\)/);
});

test('keeps edition-mismatched navigation disabled across serial state changes', () => {
  const start = studioSource.indexOf('function applyNavigationDisabledState');
  const end = studioSource.indexOf('\n\n    function applyBranding', start);
  assert.ok(start >= 0 && end > start);

  const makeItem = (unavailable, route) => {
    const classes = new Set();
    return {
      dataset: Object.assign({ route, capabilityKnown: 'true' }, unavailable ? { capabilityDisabled: 'true' } : {}),
      disabled: false,
      classList: {
        toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; }
    };
  };
  const unavailable = makeItem(true, 'apps');
  const current = makeItem(false, 'firmware-slots');
  const other = makeItem(false, 'external-flash');
  const context = {
    items: [unavailable, current, other],
    currentItem: current,
    lastSerialSnapshot: { state: 'disconnected', operation: null },
    editionSensitiveRoutes: new Set(['apps', 'external-flash', 'gps-map', 'factory-reset']),
    renderEditionContentState() {}
  };
  vm.runInNewContext(
    `${studioSource.slice(start, end)}; this.applyDisabledState = applyNavigationDisabledState;`,
    context
  );

  context.applyDisabledState();
  assert.equal(unavailable.disabled, true);
  assert.equal(current.disabled, false);
  assert.equal(other.disabled, false);
  assert.equal(unavailable.classList.contains('is-edition-disconnected'), true);
  assert.equal(current.classList.contains('is-edition-disconnected'), false);
  assert.equal(other.classList.contains('is-edition-disconnected'), true);

  context.lastSerialSnapshot = { state: 'connected', operation: { name: 'test' } };
  context.applyDisabledState();
  assert.equal(unavailable.disabled, true);
  assert.equal(current.disabled, false);
  assert.equal(other.disabled, true);
  assert.equal(unavailable.classList.contains('is-edition-disconnected'), false);
  assert.equal(other.classList.contains('is-edition-disconnected'), false);

  delete other.dataset.capabilityKnown;
  context.lastSerialSnapshot = { state: 'connected', operation: null };
  context.applyDisabledState();
  assert.equal(other.disabled, false);
  assert.equal(other.classList.contains('is-edition-disconnected'), true);
});

test('replaces stale edition-sensitive content with an inline connection state', () => {
  assert.match(html, /id="edition-state-content"[^>]+role="status"[^>]+aria-live="polite"/);
  assert.match(toolsCss, /#pane-tools \.edition-state\.active\s*\{[^}]*display:\s*flex/s);
  assert.match(toolsCss, /#pane-tools\.showing-edition-state \.log-container/);

  const start = studioSource.indexOf('function showToolView');
  const end = studioSource.indexOf('\n\n    async function ensureRuntimeSerial', start);
  assert.ok(start >= 0 && end > start);

  const makeClassList = initial => {
    const classes = new Set(initial || []);
    return {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); }
    };
  };
  const appsView = {
    id: 'apps-content', hidden: false, classList: makeClassList(['active'])
  };
  const editionStateView = {
    id: 'edition-state-content', hidden: true, dataset: {}, classList: makeClassList()
  };
  const paneTools = { classList: makeClassList() };
  const currentItem = {
    dataset: {
      app: 'tools', route: 'apps', toolView: 'apps', capabilityKnown: 'true', capabilityDisabled: 'true'
    }
  };
  const context = {
    toolViews: [appsView, editionStateView],
    paneTools,
    editionStateView,
    editionStateTitle: { textContent: '' },
    editionStateBody: { textContent: '' },
    currentItem,
    operationItem: null,
    lastSerialSnapshot: { state: 'connected' },
    editionSensitiveRoutes: new Set(['apps', 'external-flash', 'gps-map', 'factory-reset']),
    activateToolAction() {},
    translate(key) { return key; }
  };
  vm.runInNewContext(
    `${studioSource.slice(start, end)}; this.renderEditionState = renderEditionContentState;`,
    context
  );

  context.renderEditionState();
  assert.equal(appsView.hidden, true);
  assert.equal(editionStateView.hidden, false);
  assert.equal(editionStateView.dataset.state, 'unavailable');
  assert.equal(context.editionStateTitle.textContent, 'studio_nav_unavailable_edition');
  assert.equal(context.editionStateBody.textContent, 'studio_edition_unavailable_body');
  assert.equal(paneTools.classList.contains('showing-edition-state'), true);

  context.lastSerialSnapshot = { state: 'disconnected' };
  context.renderEditionState();
  assert.equal(editionStateView.dataset.state, 'disconnected');
  assert.equal(context.editionStateTitle.textContent, 'studio_serial_disconnected');
  assert.equal(context.editionStateBody.textContent, 'appManagerConnectHint');

  delete currentItem.dataset.capabilityDisabled;
  context.lastSerialSnapshot = { state: 'connected' };
  context.renderEditionState();
  assert.equal(appsView.hidden, false);
  assert.equal(editionStateView.hidden, true);
  assert.equal(paneTools.classList.contains('showing-edition-state'), false);

  delete currentItem.dataset.capabilityKnown;
  context.renderEditionState();
  assert.equal(editionStateView.dataset.state, 'disconnected');
  assert.equal(editionStateView.hidden, false);

  // The page an operation runs on stays, gauge and log included, while the
  // link drops and comes back without an edition (Factory reset in DFU).
  context.operationItem = currentItem;
  context.lastSerialSnapshot = { state: 'disconnected', operation: { owner: 'tools', name: 'factory-reset' } };
  context.renderEditionState();
  assert.equal(appsView.hidden, false);
  assert.equal(editionStateView.hidden, true);
  assert.equal(paneTools.classList.contains('showing-edition-state'), false);
  context.operationItem = null;
  context.renderEditionState();
  assert.equal(editionStateView.hidden, false);

  // Held from the start of an operation, through its end (its result stays),
  // released by the next link change or another page.
  assert.match(studioSource, /"uvstudio:serialstatechange", event => \{\s*if \(event\.detail\?\.operation\) operationItem = currentItem;\s*else if \(event\.detail\?\.reason !== "operation-ended"\) operationItem = null;/);
  assert.match(studioSource, /if \(item !== currentItem\) operationItem = null;/);
  assert.match(serialSource, /publish\(\{ reason: "operation-ended" \}\)/);
});

test('keeps compact app and firmware controls usable on narrow screens', () => {
  assert.match(toolsCss, /@media \(max-width:\s*640px\)[\s\S]*\.slots-table tbody tr[\s\S]*grid-template-areas/);
  assert.match(toolsCss, /\.apps-table-wrap \.slots-table tbody tr\.app-slot-pending[^{]*\{\s*display:\s*none/);
  assert.match(html, /<aside class="info-box" id="infoBox">/);
  assert.doesNotMatch(html, /<summary[^>]*data-i18n="studio_about_compatibility"/);
  assert.doesNotMatch(viewerSource, /showNotification\('app_loaded'/);
  assert.match(coreCss, /\[data-theme="dark"\] \.btn\.danger\s*\{[^}]*background:[^}]*#dc2626/s);
});

test('orders logo actions from radio read to radio write', () => {
  assert.match(html, /data-tool-view="logo" data-default-action="download"/);
  const start = html.indexOf('id="logo-content"');
  const end = html.indexOf('id="external-flash-content"', start);
  const routes = [...html.slice(start, end).matchAll(/class="btn action-tab[^"]*"[^>]*data-route="([^"]+)"/g)]
    .map(match => match[1]);
  assert.deepEqual(routes, ['download-logo', 'upload-logo']);
});

test('keeps generated-file downloads beside their read actions', () => {
  [
    ['dumpBtn', 'dumpDownload'],
    ['logoDumpBtn', 'logoDumpDownload'],
    ['flashDumpBtn', 'flashDumpDownload']
  ].forEach(([buttonId, downloadId]) => {
    assert.match(html, new RegExp(
      `<div class="output-actions">\\s*<button id="${buttonId}"[^>]*>[\\s\\S]*?</button>\\s*<div class="download-link" id="${downloadId}"`
    ));
  });
});

test('keeps full external flash transfers responsive and retryable', () => {
  const start = flashSource.indexOf('async function waitForExternalFlashResponse');
  const end = flashSource.indexOf('\n\n// Safety gate for External Flash', start);
  assert.ok(start >= 0 && end > start);
  const helpers = flashSource.slice(start, end);
  assert.match(helpers, /await waitForSerialRead\(/);
  assert.doesNotMatch(helpers, /await sleep\(5\)/);
  assert.match(helpers, /retries = FLASH_COMMAND_RETRIES/);
  assert.match(helpers, /attempt <= retries/);
  assert.match(flashSource, /activeOperationName === 'dump-flash'/);
  assert.match(flashSource, /activeOperationName === 'restore-flash'/);
  assert.match(flashSource, /externalFlashStorageForDevice\(devInfo\)/);
  assert.match(flashSource, /const flashSize = storage\.externalFlashSize/);
  assert.match(flashSource, /externalFlashSectorProtected\(sector, storage\)/);
  assert.match(flashSource, /storage\.externalFlashDownloadName/);
});

test('uses sector CRC32 to skip matching flash and accelerate verification', () => {
  assert.match(flashSource, /const MSG_CRC_FLASH = 0x073E/);
  assert.match(flashSource, /const MSG_CRC_FLASH_RESP = 0x073F/);
  assert.match(flashSource, /await detectExternalFlashCrcSupport\(devInfo\.timestamp\)/);
  assert.match(flashSource, /await externalFlashSectorMatches\(data, sector, sectorEnd/);
  assert.match(flashSource, /await verifyExternalFlashSector\(/);

  const start = flashSource.indexOf('function crc32Bytes');
  const end = flashSource.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start);
  const context = { Uint8Array };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.crc32 = crc32Bytes;`,
    context
  );
  assert.equal(context.crc32(new Uint8Array(Buffer.from('123456789'))), 0xCBF43926);
});

test('uses the shared modal UI to confirm external flash restoration', () => {
  assert.match(html, /id="flashRestoreConfirmModal"[^>]+role="dialog"[^>]+aria-modal="true"/);
  assert.match(html, /id="flashRestoreCancelBtn"[^>]+data-i18n="flashRestoreCancel"/);
  assert.match(html, /class="btn danger" id="flashRestoreConfirmBtn"/);
  assert.match(flashSource, /await confirmExternalFlashRestore\(\)/);
  assert.doesNotMatch(flashSource, /window\.confirm\(t\('flashRestoreConfirm'\)\)/);
});

test('provides verified two-stage factory restore workflows for K1, K5 V3 and K10 Pro', () => {
  assert.match(html, /class="nav-item nav-item-fusion"[^>]+data-route="factory-reset"[^>]+data-tool-view="factory-reset"/);
  assert.match(html, /data-section-i18n="studio_nav_factory_reset"[\s\S]+data-i18n="studio_nav_fusion_only"/);
  assert.match(html, /id="factory-reset-content"[^>]+role="region"/);
  assert.doesNotMatch(html, /id="factory-reset-tab"/);
  assert.match(html, /class="factory-reset-actions"/);
  assert.match(html, /id="factoryResetK1Btn"[^>]+data-factory-reset-target="k1"/);
  assert.match(html, /id="factoryResetK5V3Btn"[^>]+data-factory-reset-target="k5v3"/);
  assert.match(html, /id="factoryResetK10ProBtn"[^>]+data-factory-reset-target="k10pro"/);
  assert.match(html, /id="factoryResetModal"[^>]+role="dialog"[^>]+aria-modal="true"/);
  assert.match(flashSource, /factoryTargetSupportsActiveRadio\(button\.dataset\.factoryResetTarget\)/);
  assert.match(flashSource, /showFactoryResetModal\('unsupported', target\)/);
  assert.match(flashSource, /deferredSectors: Object\.freeze\(\[0x100000, 0x101000\]\)/);
  assert.match(flashSource, /label: 'UV-K1'[\s\S]+K1_External_Flash_Factory_Reconstructed\.bin[\s\S]+quansheng\.k1\.stock\.firmware\.v7\.03\.01\.bin/);
  assert.match(flashSource, /label: 'UV-K5 V3'[\s\S]+K5V3_External_Flash_Factory_Reconstructed\.bin[\s\S]+quansheng\.k5v3\.stock\.firmware\.v7\.00\.11\.bin/);
  assert.match(flashSource, /label: 'UV-K10 Pro'[\s\S]+K10Pro_External_Flash_Factory_Reconstructed\.bin[\s\S]+quansheng\.uv-k10pro\.stock\.application\.bin/);
  assert.match(flashSource, /deferredSectors: Object\.freeze\(\[0x2ea000, 0x2eb000\]\)/);
  assert.match(flashSource, /address < storage\.externalFlashSize/);
  assert.match(flashSource, /externalFlashSectorProtected\(address, storage\)/);
  assert.match(flashSource, /regularSectors\.concat\(\[\.\.\.deferred\]/);
  assert.match(flashSource, /await restoreFactoryExternalFlash\(factoryFlash, target, storage, devInfo\.timestamp, crcSupported\)/);
  assert.match(flashSource, /fetchVerifiedBinary\(target\.flashUrl, target\.flashSize, target\.flashSha256\)/);
  assert.match(flashSource, /fetchVerifiedBinary\(target\.firmwareUrl, target\.firmwareSize, target\.firmwareSha256\)/);
  assert.match(flashSource, /await showFactoryResetModal\('dfu'\)/);
  assert.match(flashSource, /await flashFirmware\(stockFirmware, \{ count: false \}\)/);
  const factoryWorkflow = flashSource.slice(
    flashSource.indexOf('// ========== GUIDED FACTORY SOFTWARE RESTORE'),
    flashSource.indexOf('// ========== DUMP FULL EXTERNAL FLASH')
  );
  assert.doesNotMatch(factoryWorkflow, /MSG_REBOOT/);
});

test('ships the verified UV-K1, UV-K5 V3 and UV-K10 Pro factory recovery images', () => {
  const factoryFlash = fs.readFileSync(path.join(root, 'assets', 'factory', 'K1_External_Flash_Factory_Reconstructed.bin'));
  const factoryK5V3Flash = fs.readFileSync(path.join(root, 'assets', 'factory', 'K5V3_External_Flash_Factory_Reconstructed.bin'));
  const factoryLogo = fs.readFileSync(path.join(root, 'assets', 'factory', 'quansheng.stock.logo.png'));
  const stockFirmware = fs.readFileSync(path.join(root, 'assets', 'factory', 'quansheng.k1.stock.firmware.v7.03.01.bin'));
  const stockK5V3Firmware = fs.readFileSync(path.join(root, 'assets', 'factory', 'quansheng.k5v3.stock.firmware.v7.00.11.bin'));
  const factoryK10Flash = fs.readFileSync(path.join(root, 'assets', 'factory', 'K10Pro_External_Flash_Factory_Reconstructed.bin'));
  const stockK10Firmware = fs.readFileSync(path.join(root, 'assets', 'factory', 'quansheng.uv-k10pro.stock.application.bin'));
  const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

  assert.equal(factoryFlash.length, 0x200000);
  assert.equal(sha256(factoryFlash), 'a2383aa050dc0963fee7b7c99692b8330d9455a6bbb2bb7498b2bba4174c9d55');
  assert.equal(sha256(factoryFlash.subarray(0, 0x10000)), '43b9b51e73bc793cfa921806d2a9d68cab3c4d7fafb1f3e555ee2d0bf92f6e43');
  assert.equal(sha256(factoryFlash.subarray(0x100000, 0x197000)), '415ea5e819c718db34d163751a10c6eaaabc498facf7dd48f9d342ed9948c017');
  assert.ok(factoryFlash.subarray(0x010000, 0x011000).every(byte => byte === 0xff));
  assert.equal(factoryFlash.readUInt32LE(0x011000), 0x9abc5a5a);
  assert.equal(factoryFlash.readUInt16LE(0x011004), 1024);
  assert.equal(factoryFlash.readUInt16LE(0x011006), 0);
  assert.equal(sha256(factoryFlash.subarray(0x011008, 0x011408)), '333fa3713f45bdcc5d375795dceeebf561e8a4ee8729fef7fe898fcfa5b8cbf7');
  assert.ok(factoryFlash.subarray(0x011408, 0x100000).every(byte => byte === 0xff));
  assert.ok(factoryFlash.subarray(0x197000).every(byte => byte === 0xff));

  assert.equal(factoryK5V3Flash.length, 0x200000);
  assert.equal(sha256(factoryK5V3Flash), 'b85c8066a1b0885d1cf3e430533f45c9c8ea91c8b936a94aba99221fd1bff79b');
  assert.equal(sha256(factoryLogo), 'a5b4277efb5f78986bcdb22e4132b62b68aee5f4637a1798164ecc230a935848');
  assert.equal(factoryFlash.subarray(0x7030, 0x7040).toString('ascii').replace(/\0+$/, ''), 'UV-K1');
  assert.equal(factoryK5V3Flash.subarray(0x7030, 0x7040).toString('ascii').replace(/\0+$/, ''), 'UV-K5');
  const k1WithoutModel = Buffer.from(factoryFlash);
  const k5WithoutModel = Buffer.from(factoryK5V3Flash);
  k1WithoutModel.fill(0, 0x7030, 0x7040);
  k5WithoutModel.fill(0, 0x7030, 0x7040);
  assert.deepEqual(k5WithoutModel, k1WithoutModel);

  assert.equal(stockFirmware.length, 71268);
  assert.equal(sha256(stockFirmware), '55ec0daffc5668bdb41dcc118475d7e6e23ad953d70f57a9bca64a6202734ba0');
  assert.equal(stockK5V3Firmware.length, 71712);
  assert.equal(sha256(stockK5V3Firmware), 'f4e5264a6f9a5436a6c75f7b217c60ba002cec04928f247392b9968c5c9458cb');
  assert.equal(factoryK10Flash.length, 0x400000);
  assert.equal(sha256(factoryK10Flash), 'e3049f7774440992f6149599b48b502394cf7fa4682220ecab6217923e5d1c75');
  assert.ok(factoryK10Flash.subarray(0x020000, 0x021000).every(byte => byte === 0xff));
  assert.equal(stockK10Firmware.length, 122880);
  assert.equal(sha256(stockK10Firmware), '73b3fda6ad0658ee5c5d15c587fb8e6f1174a89c7ef30ab5e33d2f321038d168');
});

test('every script of the page can be read by a browser', () => {
  for (const [, file] of html.matchAll(/<script src="((?:js|locales)\/[^"?]+)/g)) {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file }), file);
  }
});

test('provides an equivalent on-demand file protocol fallback', () => {
  const source = fs.readFileSync(path.join(root, 'assets', 'factory', 'factory-assets.js'), 'utf8');
  const context = { window: {} };
  vm.runInNewContext(source, context);

  for (const [url, filename] of [
    ['assets/factory/K1_External_Flash_Factory_Reconstructed.bin', 'K1_External_Flash_Factory_Reconstructed.bin'],
    ['assets/factory/K5V3_External_Flash_Factory_Reconstructed.bin', 'K5V3_External_Flash_Factory_Reconstructed.bin'],
    ['assets/factory/quansheng.k1.stock.firmware.v7.03.01.bin', 'quansheng.k1.stock.firmware.v7.03.01.bin'],
    ['assets/factory/quansheng.k5v3.stock.firmware.v7.00.11.bin', 'quansheng.k5v3.stock.firmware.v7.00.11.bin'],
    ['assets/factory/K10Pro_External_Flash_Factory_Reconstructed.bin', 'K10Pro_External_Flash_Factory_Reconstructed.bin'],
    ['assets/factory/quansheng.uv-k10pro.stock.application.bin', 'quansheng.uv-k10pro.stock.application.bin'],
    ['assets/factory/TK11_External_Flash_Factory_Reconstructed.bin', 'TK11_External_Flash_Factory_Reconstructed.bin'],
    ['assets/factory/quansheng.tk11.stock.firmware.v5.00.19.bin', 'quansheng.tk11.stock.firmware.v5.00.19.bin']
  ]) {
    const expected = fs.readFileSync(path.join(root, 'assets', 'factory', filename));
    const decoded = Buffer.from(context.window.UVStudioFactoryAssets[url], 'base64');
    assert.deepEqual(decoded, expected);
  }

  assert.match(flashSource, /window\.location\.protocol === 'file:'/);
  assert.match(flashSource, /script\.src = 'assets\/factory\/factory-assets\.js'/);
});

test('retries an external flash command after transient response timeouts', async () => {
  const start = flashSource.indexOf('async function waitForExternalFlashResponse');
  const end = flashSource.indexOf('\n\nasync function readExternalFlashChunk', start);
  assert.ok(start >= 0 && end > start);
  const context = { Uint8Array, DataView, performance: { now: () => 0 } };
  vm.runInNewContext(
    `const FLASH_COMMAND_RETRIES = 3;
     let toolsSerialSession = 1;
     let serialReadRevision = 0;
     let readBuffer = [];
     let sends = 0;
     const t = key => key;
     async function sendMessage() {
       sends++;
       if (sends === 3) {
         const data = new Uint8Array(4);
         new DataView(data.buffer).setUint32(0, 0x1234, true);
         readBuffer.push({ msgType: 0x0739, data });
       }
     }
     function fetchMessage(buffer) { return buffer.length ? buffer.shift() : null; }
     async function waitForSerialRead() { return false; }
     ${flashSource.slice(start, end)};
     this.exchange = () => exchangeExternalFlashMessage(
       new Uint8Array(), 0x0739, 0x1234, 2000
     );
     this.sendCount = () => sends;`,
    context
  );

  const response = await context.exchange();
  assert.equal(response.msgType, 0x0739);
  assert.equal(context.sendCount(), 3);
});

test('keeps all local script and stylesheet resources resolvable', () => {
  const resources = [
    ...html.matchAll(/<(?:script|link)\b[^>]+(?:src|href)="([^"]+)"/g)
  ].map(match => match[1].split('?')[0]).filter(resource => !resource.startsWith('data:'));
  resources.forEach(resource => {
    assert.equal(fs.existsSync(path.join(root, resource)), true, resource);
  });
});

test('keeps locale dictionaries on the same key set', () => {
  const localeDir = path.join(root, 'locales');
  const files = fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file));
  const dictionaries = files.map(file => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), context);
    return { file, dictionary: context.window.UVSTUDIO_LOCALES[file.slice(0, 2)] };
  });
  const expected = Object.keys(dictionaries[0].dictionary).sort();
  dictionaries.forEach(({ file, dictionary }) => {
    assert.deepEqual(Object.keys(dictionary).sort(), expected, file);
  });
});

test('keeps app management and catalog descriptions translated in every locale', () => {
  const localeDir = path.join(root, 'locales');
  const files = fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file));
  const dictionaries = Object.fromEntries(files.map(file => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), context);
    return [file.slice(0, 2), context.window.UVSTUDIO_LOCALES[file.slice(0, 2)]];
  }));
  const english = dictionaries.en;
  const languageInvariants = { de: new Set(['appColName']) };
  const required = [
    'appsDescription', 'appColName', 'appFileLabel', 'appTargetLabel',
    'appInstallBtn', 'appDelete', 'appDetected', 'appTooBig', 'appBadFile',
    'appsScanning', 'appsScanDone', 'appsError', 'appInstalling', 'appInstalled',
    'appInstalledIncompatible', 'appErasing', 'appErased', 'appVerifying',
    'appStateValid', 'appStateBadSlot', 'appStateEmpty', 'appStateAbi',
    'appStateIncomplete', 'appStateBadSize', 'appStateCrc', 'appStateVma',
    'appStateAuth', 'appStateCap', 'infoBoxApps', 'appManagerEyebrow',
    'appManagerRadioPending', 'appManagerConnectHint', 'appManagerTabsLabel',
    'appManagerInstalled', 'appManagerCatalog', 'appManagerOnRadio',
    'appManagerInstalledHint', 'appManagerCategories', 'appCategoryAll',
    'appCategoryRadio', 'appCategoryTools', 'appCategoryGames', 'appCategoryDemos',
    'appManagerSearch', 'appManagerNoResults', 'appManagerLocalInstall',
    'appManagerNoInstalled', 'appManagerInstalledCount', 'appPoolCapacity',
    'appManagerCheckingCompatibility', 'appManagerCatalogCompatible',
    'appManagerCatalogUnavailable', 'appManagerResultCount', 'appManagerForFirmware',
    'appManagerScanBeforeInstall', 'appManagerNoFreeSlot',
    ...Object.keys(english).filter(key => key.startsWith('appDescription_'))
  ];
  Object.entries(dictionaries).forEach(([language, dictionary]) => {
    if (language === 'en') return;
    required.forEach(key => {
      assert.ok(dictionary[key], `${language}:${key}`);
      if (!languageInvariants[language]?.has(key))
        assert.notEqual(dictionary[key], english[key], `${language}:${key} still English`);
    });
    Object.keys(english).forEach(key => {
      const placeholders = value => [...String(value).matchAll(/\{[^}]+\}/g)].map(match => match[0]).sort();
      assert.deepEqual(placeholders(dictionary[key]), placeholders(english[key]), `${language}:${key} placeholders`);
    });
  });
});

test('uses one consistent vocabulary for maintenance actions in every locale', () => {
  const localeDir = path.join(root, 'locales');
  const files = fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file));
  const legacyDumpKeys = [
    'tabDump',
    'labelCalibFile',
    'dumpBtn',
    'dumpDescription',
    'dumpingData',
    'dumpProgress',
    'dumpComplete',
    'studio_nav_dump_calib',
    'studio_nav_dump_flash',
    'flashDumpDescription',
    'flashDumpBtn',
    'dumpingFlash',
    'flashDumpComplete'
  ];

  files.forEach(file => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), context);
    const dictionary = context.window.UVSTUDIO_LOCALES[file.slice(0, 2)];

    assert.equal(dictionary.tabDump, dictionary.studio_nav_dump_flash, `${file}: backup action`);
    assert.equal(dictionary.tabRestore, dictionary.studio_nav_restore_flash, `${file}: restore action`);
    assert.equal(dictionary.tabLogoDump, dictionary.studio_nav_download_logo, `${file}: logo download action`);
    assert.equal(dictionary.tabLogoUpload, dictionary.studio_nav_upload_logo, `${file}: logo upload action`);
    assert.notEqual(dictionary.dumpBtn, dictionary.downloadText, `${file}: calibration read vs download`);
    assert.notEqual(dictionary.logoDumpBtn, dictionary.logoDumpDownloadText, `${file}: logo read vs download`);
    assert.notEqual(dictionary.flashDumpBtn, dictionary.flashDumpDownloadText, `${file}: flash read vs download`);
    assert.doesNotMatch(dictionary.studio_nav_apps, /Labs/, `${file}: compact Apps label`);
    assert.doesNotMatch(dictionary.studio_nav_external_flash, /Labs/, `${file}: compact flash label`);
    assert.match(dictionary.studio_nav_fusion_only, /Fusion/, `${file}: Fusion-only badge`);
    assert.notEqual(dictionary.studio_nav_fusion_only, 'Fusion', `${file}: explicit Fusion restriction`);
    // Labs is now Fusion, except in the badge shown for firmware before v7.
    assert.match(dictionary.studio_nav_labs_only, /Labs/, `${file}: Labs-only badge before v7`);
    assert.doesNotMatch(JSON.stringify({ ...dictionary, studio_nav_labs_only: '' }), /\bLabs\b/, `${file}: Labs is now Fusion`);
    assert.equal('factoryResetBtn' in dictionary, false, `${file}: obsolete single-model action`);
    assert.ok(dictionary.factoryResetK1Btn, `${file}: UV-K1 factory action`);
    assert.ok(dictionary.factoryResetK5V3Btn, `${file}: UV-K5 V3 factory action`);
    assert.ok(dictionary.factoryResetK10ProBtn, `${file}: UV-K10 Pro factory action`);
    assert.match(dictionary.factoryResetWrongModel, /\{0\}[\s\S]*\{1\}/, `${file}: model mismatch placeholders`);
    [
      'factoryResetTitle',
      'factoryResetConfirm',
      'factoryResetDfuTitle',
      'factoryResetDfuBody',
      'factoryResetDownloading',
      'factoryResetRestoringExternal',
      'factoryResetExternalComplete',
      'factoryResetWaitingDfu',
      'factoryResetComplete'
    ].forEach(key => assert.match(dictionary[key], /\{0\}/, `${file}:${key} model placeholder`));
    legacyDumpKeys.forEach(key => {
      assert.doesNotMatch(dictionary[key], /\bdump(?:ed|ing)?\b/i, `${file}:${key}`);
    });
  });
});

test('translates radio help and exposes every global serial status label', () => {
  const localeDir = path.join(root, 'locales');
  const files = fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file));
  const required = [
    'radio_navigate_k1_desc',
    'radio_short_desc',
    'radio_long_desc',
    'radio_led_state',
    'radio_ptt_unavailable',
    'studio_serial_disconnected',
    'studio_serial_connected',
    'studio_operation_flash',
    'studio_operation_restore_calibration',
    'studio_operation_dump_flash',
    'studio_operation_restore_flash',
    'studio_operation_factory_reset',
    'studio_nav_factory_reset',
    'factoryResetConfirm',
    'factoryResetDfuBody',
    'factoryResetUnsupported'
  ];
  files.forEach(file => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), context);
    const dictionary = context.window.UVSTUDIO_LOCALES[file.slice(0, 2)];
    required.forEach(key => assert.ok(dictionary[key], `${file}:${key}`));
    if (file !== 'en.js') {
      assert.notEqual(dictionary.radio_short_desc, 'Digit short press', file);
      assert.notEqual(dictionary.radio_long_desc, 'Digit long press', file);
    }
  });
  assert.match(html, /id="studioSerialStatus"/);
  assert.match(html, /id="studioSerialDisconnect"[^>]*\bhidden\b[^>]*data-i18n-title="disconnect"/);
  assert.match(html, /data-i18n-aria-label="radio_led_state"/);
});

test('opens Flash and Calibration before acquiring their operation-owned serial connection', () => {
  assert.match(studioSource, /const isFirmwareFlash = app === "tools" && toolView === "flash"/);
  assert.match(studioSource, /toolView === "flash" \|\| toolView === "calibration"/);
  assert.match(studioSource, /const requiresRuntimeSerial = Boolean\(serialOwner\) && !connectsOnAction/);
  assert.match(studioSource, /activate\(item, \{ ensureSerial: true \}\)/);
  assert.match(studioSource, /await ensureRuntimeSerial\("tools"\)/);
  assert.match(viewerSource, /uvstudio:serialrequired/);
  assert.match(flashSource, /uvstudio:serialrequired/);
  assert.match(flashSource, /connect\(\{ reuse: false, remember: false \}\)/);
  assert.match(flashSource, /hardwareDisconnect && activePort\) toolsSerial\.forgetPort\(activePort\)/);
  assert.match(viewerSource, /if \(port\) viewerSerial\.forgetPort\(port\)/);
  assert.match(flashSource, /nextView === 'slots' && port && writer &&[\s\S]{0,80}void slotRefreshFlow\(\)/);
  assert.match(serialSource, /ports\.filter\(matches\)/);
  assert.match(flashSource, /view === 'apps' && navigationCapabilities\?\.apps === true/);
  assert.match(flashSource, /canAttempt: \(\) => toolsViewUsesRuntimeSerial\(\) &&[\s\S]{0,100}!activeOperationToken/);

  const calibrationDump = flashSource.slice(
    flashSource.indexOf("beginToolsOperation('dump-calibration'"),
    flashSource.indexOf('\nfunction flashAddress')
  );
  assert.doesNotMatch(calibrationDump, /await disconnect\(\)/);
  assert.match(flashSource, /if \(type === 'error'\)[\s\S]{0,160}logDiv\.classList\.add\('visible'\)/);
});

function loadToolsHardwareDisconnect(state) {
  const start = flashSource.indexOf('async function handleToolsHardwareDisconnect');
  const end = flashSource.indexOf('\n\nasync function reconnectToolsPort', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const context = Object.assign({
    activeToolsView: 'apps',
    port: {},
    toolsLastPortInfo: {},
    toolsHardwareDisconnectPromise: null,
    toolsRefreshPending: false,
    toolsViewUsesRuntimeSerial() { return context.activeToolsView !== 'flash'; },
    async disconnectPort(details) {
      calls.push(['disconnect', details.reason]);
      context.port = null;
    },
    toolsReconnect: {
      start(info) { calls.push(['start', info]); }
    },
    log() {},
    t(key) { return key; }
  }, state);
  context.toolsSerial = {
    isOwner: () => true,
    async release(reason) { calls.push(['release', reason]); context.port = null; },
    setState(nextState) { calls.push(['state', nextState]); }
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.run = handleToolsHardwareDisconnect;`,
    context
  );
  return { run: context.run, calls };
}

function loadDisconnectPort() {
  const start = flashSource.indexOf('async function disconnectPort');
  const end = flashSource.indexOf('\n\nconst toolsSerial', start);
  assert.ok(start >= 0 && end > start);
  const lostPort = {};
  const calls = [];
  const context = {
    port: lostPort,
    reader: {},
    writer: {},
    isReading: true,
    toolsSerialSession: 0,
    toolsSerial: {
      forgetPort(value) { calls.push(['forget', value]); }
    },
    stopToolsReconnect() { calls.push(['stop']); },
    shouldKeepFirmwareNavigationProfile(context) {
      return (context?.reason === 'navigation' || context?.reason === 'handoff') &&
        (context?.nextOwner === 'tools' || context?.nextOwner === 'viewer');
    },
    clearFirmwareNavigationProfile() {
      calls.push(['policy', '', false], ['capabilities', null]);
    },
    notifySerialRead() {},
    log() {},
    t(key) { return key; },
    window: {
      UVStudioSerial: {
        async closeResources(resources) { calls.push(['close', resources.port]); }
      }
    }
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.run = disconnectPort;`,
    context
  );
  return { run: context.run, calls, lostPort };
}

test('forgets a reusable runtime port when the USB device is physically removed', async () => {
  const { run, calls, lostPort } = loadDisconnectPort();
  await run({ reason: 'hardware-disconnect' });
  assert.deepEqual(calls, [
    ['forget', lostPort],
    ['close', lostPort],
    ['policy', '', false],
    ['capabilities', null]
  ]);
});

test('keeps the detected edition while handing the runtime port to UV Viewer', async () => {
  const { run, calls, lostPort } = loadDisconnectPort();
  await run({ reason: 'navigation', nextOwner: 'viewer' });
  assert.deepEqual(calls, [
    ['stop'],
    ['close', lostPort]
  ]);
});

test('keeps UV Tools ownership and starts one reconnect loop after a runtime disconnect', async () => {
  const { run, calls } = loadToolsHardwareDisconnect();
  await Promise.all([run(), run()]);   // disconnect event + read loop ending
  assert.deepEqual(calls, [
    ['disconnect', 'hardware-disconnect'],
    ['state', 'reconnecting'],
    ['start', {}]
  ]);
});

test('uses the same reconnect path for Apps and Firmware Slots but excludes firmware flashing', async () => {
  const slots = loadToolsHardwareDisconnect({ activeToolsView: 'slots' });
  await slots.run();
  assert.deepEqual(slots.calls, [
    ['disconnect', 'hardware-disconnect'],
    ['state', 'reconnecting'],
    ['start', {}]
  ]);

  const flash = loadToolsHardwareDisconnect({ activeToolsView: 'flash' });
  await flash.run();
  assert.deepEqual(flash.calls, [['release', 'hardware-disconnect']]);
});

test('keeps compatibility gates silent and before destructive confirmations', () => {
  const localeDir = path.join(root, 'locales');
  fs.readdirSync(localeDir).filter(file => /^[a-z]{2}\.js$/.test(file)).forEach(file => {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(localeDir, file), 'utf8'), context);
    const dictionary = context.window.UVSTUDIO_LOCALES[file.slice(0, 2)];
    assert.ok(dictionary.studio_edition_unavailable_body, `${file}:inline unavailable state`);
    assert.equal('labsRequiredTitle' in dictionary, false, `${file}:obsolete modal title`);
    assert.equal('labsRequiredBody' in dictionary, false, `${file}:obsolete modal body`);
    assert.doesNotMatch(dictionary.flashUnsupported, /Labs|Fusion|Service/i, `${file}:generic guard log`);
  });
  assert.doesNotMatch(html, /id="labsRequiredModal"/);
  assert.doesNotMatch(flashSource, /showLabsRequiredModal|labsRequiredBody/);

  // Destructive restores ask for confirmation only once support is known.
  const gateThen = (from, confirm) => {
    const start = flashSource.indexOf(from);
    assert.ok(start >= 0, from);
    const gate = flashSource.indexOf('hasExternalFlashSupport(', start);
    const ask = flashSource.indexOf(confirm, start);
    assert.ok(gate > start && ask > gate, `${from}: gate before ${confirm}`);
  };
  gateThen('async function runFactoryReset', "showFactoryResetModal('confirm'");
  gateThen("beginToolsOperation('restore-flash'", 'confirmExternalFlashRestore()');
});

test('flashes the firmware image, then writes the asset pack of the package', () => {
  assert.ok(html.indexOf('js/firmware-package.js') < html.indexOf('js/flash.js'));
  assert.match(html, /<button id="flashAssetsBtn" disabled hidden>/);
  assert.match(toolsCss, /#pane-tools #flashAssetsBtn\[hidden\]/);
  // The v3.0.0 recovery button only exists for a pack left pending by a flash.
  assert.match(flashSource, /const assets = pendingFirmwareAssets;/);
  assert.match(flashSource, /flashAssetsBtn\.hidden = !pendingFirmwareAssets/);
  assert.match(flashSource, /navigator\.serial\.getPorts\(\)[\s\S]{0,300}FW_VCP_INFO/);
  // Under the Flash button, the three steps carry their own gauges.
  // The steps block opens with its title and the cable reminder.
  assert.match(html, /<button id="flashBtn"[^>]*>[^<]*<\/button>\s*<div class="flash-steps" id="flashSteps"[^>]*>\s*<div class="flash-steps-header">[\s\S]{0,2000}id="flashStepsHint" data-i18n="flash_unplug_warning"/);
  assert.match(flashSource, /setFlashStep\('assets', 'done', 'flash_step_done'\);\s*setFlashStepsComplete\(true\);/);
  assert.equal((html.match(/class="flash-step" data-step="(?:image|restart|assets)"/g) || []).length, 3);
  assert.match(flashSource, /flashSteps\.hidden = !firmwareAssets/);
  assert.match(flashSource, /await flashFirmware\(\s*fw,[\s\S]{0,180}setFlashStepProgress\('image', fraction\)/);
  assert.match(flashSource, /if \(!report\) hideProgressSoon\(\)/);
  assert.match(flashSource, /await flashFirmware\(\s*fw,[\s\S]{0,180}\);\s*if \(assets\)[\s\S]{0,120}await installAssetsAfterFlash\(assets\);/);
  assert.match(flashSource, /if \(assets\) await slotWriteAssets\(slot, assets, ts\);/);
  // A firmware with assets is not written into a slot the running firmware
  // cannot give them to: it would boot to a blank screen.
  assert.match(flashSource, /if \(assets && !await slotCanWriteAssets\(slot\)\) \{\s*const text = slotNeedsV7Text\(dev\.name\);\s*log\(text, 'error'\);/);
  assert.ok(flashSource.indexOf('slotCanWriteAssets(slot)') < flashSource.indexOf("log(t('slotErasing', slot)"));
  // Payload first, header last: an interrupted upload never validates.
  assert.match(flashSource, /for \(let off = header; off < pack\.length;[\s\S]{0,600}pack\.subarray\(0, header\)/);
});

function mockSerialPort(name, info, open = false) {
  const port = {
    name,
    opens: 0,
    readable: null,
    writable: null,
    getInfo() { return info; },
    async open() {
      port.opens++;
      port.readable = { getReader: () => ({}) };
      port.writable = { getWriter: () => ({}) };
    },
    async close() {
      port.readable = null;
      port.writable = null;
    }
  };
  if (open) {
    port.readable = {};
    port.writable = {};
  }
  return port;
}

// The wait for the new firmware after a bootloader flash, on a fake clock:
// answer(port) gives the device info, null (no reply within the request) or
// 'hang' (a write the browser never settles).
function loadAssetWait({ port = null, ports, answer, toolsSerial, requestPort }) {
  const start = flashSource.indexOf('const FW_VCP_INFO');
  const end = flashSource.indexOf('\n\n// Whether the running firmware can write the assets', start);
  assert.ok(start >= 0 && end > start);
  let clock = 0;
  const calls = [];
  const prompt = { hidden: true };
  const promptText = {
    attributes: { 'data-i18n': 'flash_select_radio_hint' },
    textContent: '',
    getAttribute(name) { return this.attributes[name] ?? null; },
    setAttribute(name, value) { this.attributes[name] = String(value); }
  };
  const selectButton = {
    hidden: false,
    listener: null,
    addEventListener(type, listener) { if (type === 'click') this.listener = listener; }
  };
  const context = {
    flashRadioPrompt: prompt,
    flashRadioPromptText: promptText,
    flashSelectRadioBtn: selectButton,
    logPortIdentity() {},
    port,
    reader: port ? {} : null,
    writer: port ? {} : null,
    readBuffer: [],
    toolsSerialSession: 0,
    pendingFirmwareAssets: null,
    BAUDRATE: 38400,
    ASSET_RUNNING_SLOT: 0xFF,
    performance: { now: () => clock },
    setTimeout(fn, ms, ...args) {
      return setTimeout(() => { clock += ms; fn(...args); }, 0);
    },
    clearTimeout,
    sleep(ms) {
      clock += ms;
      return new Promise(resolve => setImmediate(resolve));
    },
    navigator: {
      serial: {
        getPorts: async () => ports(),
        requestPort: async options => requestPort(options)
      }
    },
    window: {
      UVStudioSerial: {
        portMatchesInfo(candidate, info) {
          const own = candidate.getInfo();
          return Boolean(info) && own.usbVendorId === info.usbVendorId &&
            own.usbProductId === info.usbProductId;
        }
      }
    },
    toolsSerial: toolsSerial || { isOwner: () => true, async acquire() {}, setState() {} },
    startReading() {},
    async disconnectPort(details) {
      const dropped = context.port;
      calls.push(['disconnect', dropped?.name, details.reason]);
      context.port = null;
      context.reader = null;
      context.writer = null;
      if (dropped) await dropped.close();
    },
    requestDeviceInfo() {
      const reply = answer(context.port);
      if (reply === 'hang') return new Promise(() => {});
      if (!reply) {
        clock += 1000;
        return Promise.reject(new Error('timeoutNoDevice'));
      }
      return Promise.resolve(reply);
    },
    async writeFirmwareAssets(slot, pack, ts) { calls.push(['assets', context.port.name, ts]); },
    setFlashStep(step, state) { calls.push(['step', step, state]); },
    setFlashStepWaiting(step) { calls.push(['step', step, 'waiting']); },
    setFlashStepProgress() {},
    setFlashStepsComplete() {},
    log(message) { if (message === 'fwAssetsReopenPort') calls.push(['reopen']); },
    t(key) { return key; }
  };
  vm.runInNewContext(
    `${flashSource.slice(start, end)}; this.run = installAssetsAfterFlash;`,
    context
  );
  return {
    run: context.run,
    context,
    calls,
    prompt,
    clickSelectRadio: () => selectButton.listener(),
    // The prompt as shown: null when hidden, else its text key and whether
    // the "Select the radio" button is offered.
    promptState: () => prompt.hidden ? null : {
      text: promptText.getAttribute('data-i18n'),
      selectButton: !selectButton.hidden
    },
    now: () => clock
  };
}

const CABLE_INFO = { usbVendorId: 0x1A86, usbProductId: 0x7523 };
const BOOTLOADER_INFO = { usbVendorId: 0x36B7, usbProductId: 0x0001 };   // seen on a UV-K1 in DFU mode
const FIRMWARE_VCP_INFO = { usbVendorId: 0x36B7, usbProductId: 0xFFFF };

test('reopens a port the new firmware stays silent on, which raises DTR again', async () => {
  const cable = mockSerialPort('cable', CABLE_INFO, true);
  let probes = 0;
  const { run, calls } = loadAssetWait({
    port: cable,
    ports: () => [cable],
    answer: current => {
      probes++;
      return current === cable && cable.opens > 0 ? { timestamp: 42 } : null;
    }
  });
  await run(new Uint8Array(4));
  assert.equal(probes, 6);   // five silent requests, then the reopened port answers
  assert.deepEqual(calls, [
    ['step', 'restart', 'waiting'],
    ['reopen'],
    ['disconnect', 'cable', 'connection-error'],
    ['step', 'restart', 'done'],
    ['step', 'assets', 'active'],
    ['assets', 'cable', 42],
    ['step', 'assets', 'done']
  ]);
});

test('leaves a device-info request that never settles and tries the other port first', async () => {
  const bootloader = mockSerialPort('bootloader', BOOTLOADER_INFO, true);
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  const { run, calls } = loadAssetWait({
    port: bootloader,
    ports: () => [bootloader, firmware],
    answer: current => current === firmware ? { timestamp: 7 } : 'hang'
  });
  await run(new Uint8Array(4));
  assert.equal(bootloader.opens, 0);
  assert.equal(firmware.opens, 1);
  assert.deepEqual(calls, [
    ['step', 'restart', 'waiting'],
    ['reopen'],
    ['disconnect', 'bootloader', 'connection-error'],
    ['step', 'restart', 'done'],
    ['step', 'assets', 'active'],
    ['assets', 'firmware', 7],
    ['step', 'assets', 'done']
  ]);
});

test('ends the wait on time when taking the serial link never completes', async () => {
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  let owner = false;
  let acquires = 0;
  let grant;
  const granted = new Promise(resolve => { grant = resolve; });
  const pack = new Uint8Array(4);
  const { run, context, calls } = loadAssetWait({
    ports: () => [firmware],
    answer: () => ({ timestamp: 1 }),
    toolsSerial: {
      isOwner: () => owner,
      acquire() {
        acquires++;
        return granted.then(() => { owner = true; });
      },
      setState() {}
    }
  });
  await run(pack);
  assert.equal(acquires, 1);   // one opening at a time, even left behind
  assert.equal(context.pendingFirmwareAssets, pack);
  assert.deepEqual(calls.at(-1), ['step', 'restart', 'error']);
  // Granted after the wait: the opening left behind no longer takes the port.
  grant();
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(firmware.opens, 0);
  assert.equal(context.port, null);
});

test('asks to select the radio when the browser was never allowed its firmware port', async () => {
  assert.match(html, /<ol class="flash-steps-list">[\s\S]*<\/ol>\s*<div class="flash-radio-prompt" id="flashRadioPrompt" hidden>\s*<p id="flashRadioPromptText" data-i18n="flash_select_radio_hint">[\s\S]{0,300}<button type="button" class="btn primary" id="flashSelectRadioBtn" data-i18n="flash_select_radio">/);
  assert.match(toolsCss, /#pane-tools \.flash-radio-prompt\[hidden\],\s*#pane-tools \.flash-radio-prompt \.btn\[hidden\]/);

  // The bootloader's port is gone and the firmware's is not granted yet: the
  // page sees no port at all until the click.
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  const granted = [];
  const requests = [];
  const { run, calls, prompt, promptState, clickSelectRadio, now } = loadAssetWait({
    ports: () => granted,
    answer: current => current === firmware ? { timestamp: 9 } : null,
    requestPort: options => {
      requests.push(options);
      granted.push(firmware);
      return firmware;
    }
  });
  const done = run(new Uint8Array(4));
  for (let i = 0; i < 200 && prompt.hidden; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(promptState(), { text: 'flash_select_radio_hint', selectButton: true });
  assert.ok(now() >= 6000 && now() < 9000);   // after ASSET_SELECT_RADIO_MS, not before
  await clickSelectRadio();
  await done;
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [
    { filters: [{ usbVendorId: 0x36B7, usbProductId: 0xFFFF }] }
  ]);
  assert.equal(prompt.hidden, true);
  assert.equal(firmware.opens, 1);
  assert.deepEqual(calls.slice(-4), [
    ['step', 'restart', 'done'],
    ['step', 'assets', 'active'],
    ['assets', 'firmware', 9],
    ['step', 'assets', 'done']
  ]);
});

test('asks to switch the radio off and on while the flash port stays silent', async () => {
  // The bootloader's port never goes away and nothing answers on it. Once the
  // radio is switched off and on, that port is lost and the firmware's (already
  // granted) shows up.
  const bootloader = mockSerialPort('bootloader', BOOTLOADER_INFO, true);
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  let present = [bootloader];
  const { run, context, calls, prompt, promptState, now } = loadAssetWait({
    port: bootloader,
    ports: () => present,
    answer: current => current === firmware ? { timestamp: 5 } : null
  });
  const done = run(new Uint8Array(4));
  for (let i = 0; i < 400 && prompt.hidden; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(promptState(), { text: 'flash_restart_radio_hint', selectButton: false });
  assert.ok(now() >= 15000 && now() < 18000);   // after ASSET_RESTART_RADIO_MS, not before
  assert.ok(calls.some(call => call[0] === 'reopen'));   // reopening did not help

  // Switched off and on: the read loop sees the bootloader's port go.
  present = [firmware];
  await context.disconnectPort({ reason: 'hardware-disconnect' });
  await done;
  assert.equal(prompt.hidden, true);
  assert.equal(firmware.opens, 1);
  assert.deepEqual(calls.slice(-4), [
    ['step', 'restart', 'done'],
    ['step', 'assets', 'active'],
    ['assets', 'firmware', 5],
    ['step', 'assets', 'done']
  ]);
});

test('asks to switch off and on for any silent port, counting from the last one that came by itself', async () => {
  // The bootloader's port is already gone; the firmware's shows up at once
  // but never answers. Switched off and on, a new firmware port shows up: the
  // count starts again, so the prompt does not ask for what was just done.
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  const restarted = mockSerialPort('restarted', FIRMWARE_VCP_INFO);
  let present = [firmware];
  let restartedProbes = 0;
  let state = () => null;
  const seen = [];
  const { run, context, calls, prompt, promptState, now } = loadAssetWait({
    ports: () => present,
    answer: current => {
      seen.push([current.name, state()]);
      if (current !== restarted) return null;
      return ++restartedProbes >= 2 ? { timestamp: 3 } : null;
    }
  });
  state = promptState;
  const done = run(new Uint8Array(4));
  for (let i = 0; i < 400 && prompt.hidden; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(promptState(), { text: 'flash_restart_radio_hint', selectButton: false });
  assert.ok(now() >= 15000 && now() < 18000);
  assert.ok(calls.some(call => call[0] === 'reopen'));   // its own reopening does not restart the count

  present = [restarted];
  await context.disconnectPort({ reason: 'hardware-disconnect' });
  await done;
  // The first request to the new port runs with the prompt withdrawn.
  assert.deepEqual(seen.find(([name]) => name === 'restarted'), ['restarted', null]);
  assert.equal(prompt.hidden, true);
  assert.deepEqual(calls.slice(-2), [['assets', 'restarted', 3], ['step', 'assets', 'done']]);
});

test('does not count a port lost during a request as one it closed', async () => {
  // The radio is switched off and on while the fifth request waits on the
  // bootloader's port: that port went by itself, there is nothing to close.
  const bootloader = mockSerialPort('bootloader', BOOTLOADER_INFO, true);
  const firmware = mockSerialPort('firmware', FIRMWARE_VCP_INFO);
  let present = [bootloader];
  let probes = 0;
  let lose = () => {};
  const { run, context, calls } = loadAssetWait({
    port: bootloader,
    ports: () => present,
    answer: current => {
      if (current === firmware) return { timestamp: 4 };
      if (++probes === 5) lose();
      return null;
    }
  });
  lose = () => {
    present = [firmware];
    context.port = null;
    context.reader = null;
    context.writer = null;
  };
  await run(new Uint8Array(4));
  assert.equal(probes, 5);
  assert.equal(calls.some(call => call[0] === 'reopen' || call[0] === 'disconnect'), false);
  assert.deepEqual(calls.slice(-2), [['assets', 'firmware', 4], ['step', 'assets', 'done']]);
});

test('releases the serial link after a flash even when the wait closed its port', () => {
  const handler = flashSource.slice(
    flashSource.indexOf("flashBtn.addEventListener('click'"),
    flashSource.indexOf('\n\nasync function flashFirmware')
  );
  assert.match(handler, /await installAssetsAfterFlash\(assets\);/);
  assert.match(handler, /\} finally \{[\s\S]*if \(port \|\| toolsSerial\.isOwner\(\)\) await disconnect\(\);\s*endToolsOperation\(operation\);/);
});

// Runs the Flash and "Install assets" click handlers against stubs, and lists
// what they did in order.
function loadFlashHandlers({ assets = null, flashFails = false, installFails = false } = {}) {
  const calls = [];
  const handlers = {};
  const button = id => ({ addEventListener: (type, handler) => { handlers[id] = handler; } });
  const context = {
    calls,
    flashBtn: button('flash'),
    flashAssetsBtn: button('assets'),
    firmwareData: new Uint8Array(4),
    firmwareAssets: assets,
    firmwareFileName: 'f4hwn.fusion.v7.0.0.bin',
    pendingFirmwareAssets: null,
    chirpDriverPendingName: null,
    port: {},
    readBuffer: [],
    progressContainer: null,
    ASSET_RUNNING_SLOT: 0,
    toolsSerial: { isOwner: () => false },
    beginToolsOperation: () => ({}),
    endToolsOperation: () => calls.push('end'),
    connect: async () => {},
    disconnect: async () => {},
    sleep: async () => {},
    requestDeviceInfo: async () => ({ timestamp: 1 }),
    flashFirmware: async () => {
      if (flashFails) throw new Error('flash');
      calls.push('image');
    },
    installAssetsAfterFlash: async pack => {
      calls.push('assets');
      if (installFails) context.pendingFirmwareAssets = pack;
    },
    writeFirmwareAssets: async () => { calls.push('assets'); },
    maybeOfferChirpDriver: name => calls.push(`driver ${name}`),
    resetFlashSteps() {}, setFlashStep() {}, setFlashStepProgress() {}, setFlashStepsComplete() {},
    failActiveFlashStep() {}, hideProgressSoon() {}, updateProgress() {}, log() {}, t: key => key
  };
  const slice = (from, to) => {
    const start = flashSource.indexOf(from);
    const end = flashSource.indexOf(to, start);
    assert.ok(start >= 0 && end > start, from);
    return flashSource.slice(start, end);
  };
  vm.runInNewContext([
    slice("flashAssetsBtn.addEventListener('click'", '\n}\n'),
    slice("flashBtn.addEventListener('click'", '\n\n// Before any write')
  ].join('\n'), context);
  return { calls, flash: handlers.flash, installAssets: handlers.assets };
}

test('offers the CHIRP driver only once the whole flash is over', async () => {
  const driver = 'driver f4hwn.fusion.v7.0.0.bin';
  const pack = new Uint8Array(4);

  const plain = loadFlashHandlers();
  await plain.flash();
  assert.deepEqual(plain.calls, ['image', 'end', driver]);

  const withAssets = loadFlashHandlers({ assets: pack });
  await withAssets.flash();
  assert.deepEqual(withAssets.calls, ['image', 'assets', 'end', driver]);

  const failed = loadFlashHandlers({ flashFails: true });
  await failed.flash();
  assert.deepEqual(failed.calls, ['end']);

  // Assets missed: the driver waits until the button has written them.
  const retried = loadFlashHandlers({ assets: pack, installFails: true });
  await retried.flash();
  assert.deepEqual(retried.calls, ['image', 'assets', 'end']);
  await retried.installAssets();
  assert.deepEqual(retried.calls, ['image', 'assets', 'end', 'assets', 'end', driver]);
});

test('logs the USB identity of each opened port', () => {
  const start = flashSource.indexOf('function logPortIdentity');
  const end = flashSource.indexOf('\n\nasync function connect', start);
  assert.ok(start >= 0 && end > start);
  const lines = [];
  const context = { log(message, level) { lines.push([message, level]); } };
  vm.runInNewContext(`${flashSource.slice(start, end)}; this.run = logPortIdentity;`, context);
  context.run({ getInfo: () => ({ usbVendorId: 0x36B7, usbProductId: 0xFFFF }) });
  context.run({ getInfo: () => ({ usbVendorId: 0x1A86, usbProductId: 0x7523 }) });
  context.run({ getInfo: () => ({}) });
  assert.deepEqual(lines, [['USB 36b7:ffff', 'info'], ['USB 1a86:7523', 'info']]);
  assert.match(flashSource, /await port\.open\(\{ baudRate: BAUDRATE, bufferSize: 65536 \}\);\s*logPortIdentity\(port\);/);
  assert.match(flashSource, /port = candidate;\s*logPortIdentity\(port\);/);
});

test('shows each catalog app screenshot in the Live Viewer colors, with a persisted toggle', () => {
  assert.match(html, /<button type="button" class="btn app-catalog-screens-toggle" id="appCatalogScreensToggle" aria-pressed="true" data-i18n-title="appCatalogScreensHint"/);
  assert.match(html, /<span data-i18n="appCatalogScreens">Screenshots<\/span>/);
  // A script, not image files: it also loads from file://.
  assert.match(html, /<script src="js\/app-screens\.js\?v=\d+"><\/script>\n<script src="js\/app-catalog\.js/);
  assert.doesNotMatch(appCatalogSource, /mask-?image/i);
  assert.match(appCatalogSource, /content\.append\(title, description, meta, actions\);\s*card\.append\(icon, content, createAppScreen\(app\)\)/);
  assert.match(appCatalogSource, /canvas\.setAttribute\('aria-label', t\('appScreenshotAlt', app\.label\)\)/);
  assert.match(appCatalogSource, /preferences\.set\(APP_SCREENSHOTS_PREFERENCE, showScreens \? '1' : '0'\)/);
  assert.match(appCatalogSource, /window\.addEventListener\('uvstudio:lcdcolors'/);
  assert.match(viewerSource, /root\.setProperty\('--k5-lcd-fg', invertLcd \? theme\[2\] : theme\[1\]\);\s*root\.setProperty\('--k5-lcd-bg'[^;]+;\s*window\.dispatchEvent\(new CustomEvent\('uvstudio:lcdcolors'\)\)/);
  assert.match(viewerSource, /function toggleColors\(\) \{\s*invertLcd = 1 - invertLcd;\s*publishLcdColors\(\);/);
  // Its shortcuts (G, O, B, W, I change those colors) only act on the viewer
  // screen or from its detached keypad, never from the Apps view.
  assert.match(viewerSource, /if \(viewerPane && !viewerPane\.classList\.contains\('active'\) && document\.contains\(k1Keyboard\)\) return;/);
  assert.match(toolsCss, /\.app-catalog-screen-pixels\s*\{[^}]*max-width:\s*384px[^}]*aspect-ratio:\s*var\(--k5-lcd-aspect, 12 \/ 7\)/s);
  assert.match(appCatalogSource, /const APP_SCREEN_CELL_W = 6;\s*const APP_SCREEN_CELL_H = 7;/);
  assert.match(toolsCss, /\.app-catalog-screen\s*\{[^}]*background:\s*var\(--k5-lcd-bg, #e5e0ec\)/s);
  assert.match(toolsCss, /\.app-catalog-cards\.hide-screens \.app-catalog-screen \{ display: none; \}/);
  // The install / update gauge, 5 px, sits just above the screenshot when shown.
  assert.match(toolsCss, /\.app-catalog-progress\s*\{[^}]*height:\s*5px/s);
  assert.match(toolsCss, /\.app-catalog-screen \.app-catalog-progress\s*\{[^}]*top:\s*-9px[^}]*bottom:\s*auto/s);
  assert.match(appCatalogSource, /return \(showScreens && card\.querySelector\('\.app-catalog-screen'\)\) \|\| card;/);
  ['appCatalogScreens', 'appCatalogScreensHint', 'appScreenshotAlt'].forEach(key => {
    ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh'].forEach(lang => {
      const locale = fs.readFileSync(path.join(root, 'locales', `${lang}.js`), 'utf8');
      assert.match(locale, new RegExp(`"${key}": "[^"]+"`), `${lang} ${key}`);
    });
  });
});

test('gives the community apps their own tab, with a banner, one warning and a checked download', () => {
  // Installed, Catalog, Community: the community's apps, the local install and
  // the submission live in the third tab, never among the official apps.
  assert.match(html, /<button type="button" class="btn app-manager-tab" id="appCommunityTab" role="tab" aria-selected="false" aria-controls="appCommunityPanel" tabindex="-1">/);
  assert.match(html, /<section class="app-manager-panel" id="appCommunityPanel" role="tabpanel" aria-labelledby="appCommunityTab" hidden>/);
  const communityStart = html.indexOf('id="appCommunityPanel"');
  const catalogPanel = html.slice(html.indexOf('id="appCatalogPanel"'), communityStart);
  ['appCatalogCommunityToggle', 'id="appFile"', 'id="appSubmit"'].forEach(part => {
    assert.ok(!catalogPanel.includes(part), part);
  });
  ['data-i18n="appCommunityBanner"', 'id="appCommunityCards"', 'id="appCommunityNone"',
    'id="appFile"', 'id="appSubmit"'].forEach(part => {
    assert.ok(html.indexOf(part) > communityStart, part);
  });
  assert.match(flashSource, /community: \[appCommunityTab, document\.getElementById\('appCommunityPanel'\)\]/);
  // Two shortcuts at the top, there even without a card, open those panels.
  assert.match(html, /<div class="app-catalog-toolbar app-community-toolbar" id="appCommunityToolbar">/);
  assert.match(html, /id="appCommunityLocalBtn" aria-controls="appLocalInstall"/);
  assert.match(html, /id="appCommunitySubmitBtn" aria-controls="appSubmit"/);
  assert.match(html, /<details class="app-local-install" id="appLocalInstall">/);
  assert.ok(html.indexOf('id="appCommunitySubmitBtn"') < html.indexOf('id="appCommunityCards"'));
  assert.match(appCatalogSource, /\[\['appCommunityLocalBtn', 'appLocalInstall'\], \['appCommunitySubmitBtn', 'appSubmit'\]\]\.forEach/);
  assert.match(appCatalogSource, /panel\.open = true;\s*panel\.scrollIntoView/);
  assert.match(appCatalogSource, /\[communityView\.search\?\.closest\('label'\), communityView\.filters, communitySummaryEl\]/);
  assert.match(toolsCss, /\.app-community \.app-catalog-summary\[hidden\] \{ display: none; \}/);
  // Read on entering the Apps view or the Community tab, whatever the official
  // catalog does, once a minute at most, and drawn again only when it changed.
  assert.match(appCatalogSource, /function openApps\(\) \{\s*void load\(\);\s*void loadCommunity\(\);/);
  assert.match(appCatalogSource, /if \(event\.detail && event\.detail\.view === 'apps'\) openApps\(\);/);
  assert.match(appCatalogSource, /const COMMUNITY_REFRESH_MS = 60 \* 1000;/);
  assert.match(appCatalogSource, /if \(communityReading \|\| Date\.now\(\) - communityReadAt < COMMUNITY_REFRESH_MS\) return;/);
  assert.match(appCatalogSource, /if \(state === communityState && signature === communitySignature\) return;/);
  // A removed app still listed within GitHub's cache delay: its file answers
  // 404 before an install or update, and its card goes with a notice.
  assert.match(appCatalogSource, /gone = \(await fetch\(app\.url, \{ method: 'HEAD', cache: 'no-cache' \}\)\)\.status === 404;/);
  assert.match(appCatalogSource, /void whenStillListed\(app, \(\) => confirmCommunityInstall\(app\)/);
  assert.match(html, /<p class="app-community-notice" id="appCommunityNotice" role="status" hidden><\/p>/);
  assert.match(appCatalogSource, /fetch\(COMMUNITY_MANIFEST_URL, \{ cache: 'no-cache' \}\)/);
  assert.match(appCatalogSource, /const views = \[officialView, communityView\];/);
  assert.match(appCatalogSource, /const manualURL = app\.community \? app\.source : appManualURL\(app\.id, catalogSource\.manuals \|\| catalogSource\.repo\);/);
  assert.match(appCatalogSource, /manual\.rel = 'noopener noreferrer';/);
  // The Installed list marks a community app and offers its updates.
  assert.match(appCatalogSource, /new CustomEvent\('uvstudio:appcommunity'/);
  assert.match(flashSource, /window\.addEventListener\('uvstudio:appcommunity'/);
  assert.match(flashSource, /badge\.className = 'app-community-badge';/);
  assert.match(flashSource, /return appCommunityApps\.get\(key\) \|\| null;/);
  // The first install is confirmed, once; every file must match its entry.
  assert.match(html, /<div class="modal" id="appCommunityModal" role="dialog" aria-modal="true"/);
  assert.match(appCatalogSource, /preferences\.get\(APP_COMMUNITY_WARNED_PREFERENCE, '0'\) === '1'\) return Promise\.resolve\(true\);/);
  assert.match(appCatalogSource, /preferences\.set\(APP_COMMUNITY_WARNED_PREFERENCE, '1'\);\s*\}\s*installCatalogApp\(app\);/);
  assert.match(appCatalogSource, /flash\.installAppFromURL\(app\.url, app\.name, \{ onProgress: updateCatalogProgress, sha256: app\.sha256 \}\)/);
  assert.match(appCatalogSource, /\{ onProgress: updateCatalogProgress, sha256: app\.sha256 \}\),/);
  assert.match(flashSource, /if \(expectedSha256 && await sha256Hex\(buf\) !== expectedSha256\) \{\s*log\(t\('appCommunityHashMismatch'\), 'error'\);/);
  assert.equal((flashSource.match(/loadAppFromURL\(url, catalogName, options\.sha256\)/g) || []).length, 2);
  assert.match(flashSource, /loadAppFromURL\(latest\.url, latest\.filename \|\| `\$\{latest\.name\}\.app`, latest\.sha256 \|\| ''\)/);
  ['appManagerCommunity', 'appCommunityBadgeHint', 'appCommunityBanner', 'appCommunityLoading',
    'appCommunityNone', 'appCommunityUnavailable', 'appCommunityGone', 'appCommunityResultCount', 'appCommunityResultHint', 'appCommunityNotDeclared', 'appCommunityLocalButton',
    'appCommunitySubmitButton', 'appCommunityWarningTitle',
    'appCommunityWarningBody', 'appCommunityWarningConfirm', 'appCommunityHashMismatch'].forEach(key => {
    ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh'].forEach(lang => {
      const locale = fs.readFileSync(path.join(root, 'locales', `${lang}.js`), 'utf8');
      assert.match(locale, new RegExp(`"${key}": "[^"]+"`), `${lang} ${key}`);
    });
  });
});

test('shows the apps newest first, 24 at a time, in both tabs', () => {
  // The order: one choice for both tabs, kept from one visit to the next.
  ['appCatalogSort', 'appCommunitySort'].forEach(id => {
    const start = html.indexOf(`<select id="${id}" class="app-catalog-sort"`);
    const sort = html.slice(start, html.indexOf('</select>', start));
    assert.deepEqual([...sort.matchAll(/<option value="(\w+)"/g)].map(match => match[1]), ['recent', 'name'], id);
  });
  assert.match(appCatalogSource, /get\?\.\(APP_SORT_PREFERENCE, 'recent'\) === 'name' \? 'name' : 'recent';/);
  assert.match(appCatalogSource, /set\?\.\(APP_SORT_PREFERENCE, appSort\);\s*sortSelects\.forEach\(other => \{ other\.value = appSort; \}\);/);
  assert.match(appCatalogSource, /apps: \(\) => sortApps\(shownCommunityApps\(\), appSort\)/);
  assert.match(appCatalogSource, /apps: \(\) => sortApps\(currentApps, appSort, app => officialAppDate\(app\.id, appMetadata\(app\)\?\.version\)\)/);
  // The search and the categories look at every app; only the cards are limited.
  assert.match(appCatalogSource, /const CARDS_PAGE = 24;/);
  assert.equal((appCatalogSource.match(/limit: CARDS_PAGE,/g) || []).length, 2);
  assert.match(appCatalogSource, /if \(matches\) found\+\+;\s*card\.hidden = !matches \|\| found > view\.limit;/);
  assert.match(appCatalogSource, /view\.resultCount\.textContent = t\(view\.countKey, found\);/);
  assert.match(appCatalogSource, /if \(view\.more\) view\.more\.hidden = found <= view\.limit;/);
  ['appCatalogMore', 'appCommunityMore'].forEach(id => {
    assert.ok(html.includes(`<div class="app-catalog-more" id="${id}" hidden><button type="button" class="btn"><span data-i18n="appCatalogShowMore">`), id);
  });
  assert.match(toolsCss, /\.app-catalog-more\[hidden\] \{ display: none; \}/);
  // A redraw keeps the cards already shown; "Install all" takes every app, shown or not.
  assert.match(appCatalogSource, /view\.search\.addEventListener\('input', \(\) => restartCatalogView\(view\)\)/);
  assert.doesNotMatch(appCatalogSource.slice(appCatalogSource.indexOf('function renderCardView('),
    appCatalogSource.indexOf('// Developer mode: a local build folder')), /\.limit\b|restartCatalogView/);
  assert.match(appCatalogSource, /return planInstallAll\(currentApps, /);
  // The dates of the official apps, before the catalog that reads them.
  assert.match(html, /<script src="js\/app-dates\.js\?v=\d+"><\/script>\n<script src="js\/app-screens\.js/);
  ['appCatalogSort', 'appCatalogSortRecent', 'appCatalogSortName', 'appCatalogPublished', 'appCatalogShowMore'].forEach(key => {
    ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh'].forEach(lang => {
      const locale = fs.readFileSync(path.join(root, 'locales', `${lang}.js`), 'utf8');
      assert.match(locale, new RegExp(`"${key}": "[^"]+"`), `${lang} ${key}`);
      if (key === 'appCatalogPublished') assert.match(locale, /"appCatalogPublished": "[^"]*\{0\}/, lang);
    });
  });
});

test('lets a developer propose an app from the Community tab', () => {
  const submitSource = fs.readFileSync(path.join(root, 'js', 'app-submit.js'), 'utf8');
  assert.match(html, /<details class="app-local-install app-submit" id="appSubmit">/);
  assert.match(html, /<form class="app-local-install-body app-submit-body" id="appSubmitForm">/);
  assert.match(html, /<template id="appSubmitUploadPage">/);
  ['appSubmitFile', 'appSubmitCapture', 'appSubmitAuthor', 'appSubmitCategory',
    'appSubmitDescription', 'appSubmitSource', 'appSubmitPreview', 'appSubmitSend', 'appSubmitSignIn'].forEach(id => assert.match(html, new RegExp(`id="${id}"`), id));
  // The step to follow after opening GitHub is set in bold (say() reads **...**).
  assert.match(submitSource, /split\(\/\\\*\\\*\(\.\+\?\)\\\*\\\*\/\)/);
  ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh'].forEach(lang => {
    const locale = fs.readFileSync(path.join(root, 'locales', `${lang}.js`), 'utf8');
    assert.match(locale, /"appSubmitOpened": "[^"]*\*\*[^"*]+Create\*\*/, lang);
  });
  // No firmware field: the issue carries the firmware read from the radio.
  assert.doesNotMatch(html, /id="appSubmitFirmware"/);
  assert.match(submitSource, /firmware: flash && flash\.radioFirmwareName \? flash\.radioFirmwareName\(\) : ''/);
  assert.match(flashSource, /appCurrentFirmwareName = fw\.name \|\| '';/);
  // The screen comes over the tools connection, the Live Viewer only when it holds the radio.
  assert.match(flashSource, /radioConnected: \(\) => Boolean\(port && writer && toolsSerial\.isOwner\(\)\),\s*captureScreen: captureRadioScreen,/);
  assert.match(flashSource, /readBuffer\.push\(\.\.\.value\);\s*trackScreenBytes\(value\);/);
  assert.match(flashSource, /const K5VIEWER_PING = Uint8Array\.of\(0x55, 0xAA, 0x00, 0x00\);/);
  assert.match(flashSource, /const token = beginToolsOperation\('capture-screen', false\);/);
  assert.match(submitSource, /viewer\.connected && viewer\.connected\(\) \? viewer\.lastFrame\(\) : null/);
  assert.equal(html.match(/<input type="checkbox" id="appSubmit\w+" required \/>/g).length, 2);
  // Loaded after the catalog, whose painter and official ids it uses.
  assert.match(html, /<script src="js\/app-catalog\.js\?v=\d+"><\/script>\n<script src="js\/app-submit\.js\?v=\d+"><\/script>/);
  assert.match(appCatalogSource, /function isOfficialApp\(id\)/);
  // The Live Viewer hands over its last screen in the catalog's LCD layout.
  assert.match(viewerSource, /window\.UVStudioViewer = \{\s*connected: \(\) => isConnected,\s*lastFrame\(\)/);
  assert.match(viewerSource, /function updateFPS\(\) \{\s*frameCount\+\+;\s*viewerFrameReceived = true;/);
  // Every message key of the module and the panel (element ids aside) is translated.
  const keys = [...submitSource.matchAll(/(?<!\$\(|getElementById\()'(appSubmit\w+)'/g)].map(match => match[1])
    .concat([...html.matchAll(/data-i18n(?:-placeholder|-aria-label)?="(appSubmit\w+)"/g)].map(match => match[1]));
  new Set(keys).forEach(key => {
    ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'zh'].forEach(lang => {
      const locale = fs.readFileSync(path.join(root, 'locales', `${lang}.js`), 'utf8');
      assert.match(locale, new RegExp(`"${key}": "[^"]+"`), `${lang} ${key}`);
    });
  });
});
