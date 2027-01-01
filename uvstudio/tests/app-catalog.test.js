'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const catalog = require('../js/app-catalog.js');

test('discovers only semantic v-prefixed app archive directories', () => {
  const versions = catalog.listVersions([
    { type: 'dir', name: 'v6.0.0', path: 'archive/apps/v6.0.0' },
    { type: 'dir', name: 'v6.10.0', path: 'archive/apps/v6.10.0' },
    { type: 'dir', name: 'draft', path: 'archive/apps/draft' },
    { type: 'file', name: 'v7.0.0', path: 'archive/apps/v7.0.0' }
  ]);

  assert.deepEqual(versions, [
    { version: '6.10.0', directory: 'v6.10.0', path: 'archive/apps/v6.10.0' },
    { version: '6.0.0', directory: 'v6.0.0', path: 'archive/apps/v6.0.0' }
  ]);
});

test('lists app files alphabetically and ignores unrelated archive entries', () => {
  const apps = catalog.listApps([
    { type: 'file', name: 'FoxHunt.app', size: 2112, download_url: 'https://x/FoxHunt.app' },
    { type: 'file', name: 'Beacon.app', size: 1024, download_url: 'https://x/Beacon.app' },
    { type: 'file', name: 'notes.txt', size: 10, download_url: 'https://x/notes.txt' },
    { type: 'dir', name: 'Breakout.app', size: 0, download_url: null }
  ]);

  assert.deepEqual(apps.map(app => app.label), ['Beacon', 'Fox Hunt']);
  // The listing size counts header + code + assets: no size until the header is parsed.
  assert.equal(catalog.formatAppLabel(apps[0]), 'Beacon');
  assert.equal(catalog.formatAppLabel(apps[0], { codeSize: 3584, assetSize: 384 }), 'Beacon · 3.5 KB');
});

test('points every official app to its manual', () => {
  assert.equal(catalog.appManualURL('cwdecode'), 'https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/App-CW-Decode');
  assert.equal(catalog.appManualURL('broadcastfm'), 'https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/FM-broadcast-radio-receiver');
  assert.equal(catalog.appManualURL('aprs'), 'https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/App-APRS');
  assert.equal(catalog.appManualURL('scan406'), 'https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/App-Scan-406');
  assert.equal(
    catalog.appManualURL('badapple', 'armel/uv-k10pro-firmware-custom'),
    'https://github.com/armel/uv-k10pro-firmware-custom/wiki/App-Bad-Apple'
  );
  assert.equal(catalog.appManualURL('aprsdigi'), '');
  assert.equal(catalog.appManualURL('futureapp'), '');
});

test('adds presentation metadata without changing the app binary format', () => {
  assert.deepEqual(catalog.appDetails('CWDecode.app'), {
    id: 'cwdecode',
    category: 'radio',
    description: 'Decode Morse code in real time.',
    descriptionKey: 'appDescription_cwdecode',
    author: 'armel',
    label: 'CW Decode'
  });
  assert.deepEqual(catalog.appDetails('APRS.app'), {
    id: 'aprs',
    category: 'radio',
    description: 'Receive and decode APRS packets, configure and transmit beacons, and relay packets as a digipeater — all in one app.',
    descriptionKey: 'appDescription_aprs',
    author: 'armel',
    label: 'APRS'
  });
  assert.deepEqual(catalog.appDetails('Aircopy.app'), {
    id: 'aircopy',
    category: 'tools',
    description: 'Copy memory channels, radio settings or the external flash between compatible radios, over the air or through a direct cable.',
    descriptionKey: 'appDescription_aircopy',
    author: 'armel',
    label: 'AirCopy'
  });
  assert.equal(catalog.appManualURL('aircopy'), 'https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/AirCopy');
  assert.deepEqual(catalog.appDetails('Debug.app'), {
    id: 'debug',
    category: 'tools',
    description: 'Display live diagnostic information for firmware development and troubleshooting.',
    descriptionKey: 'appDescription_debug',
    author: 'armel',
    label: 'Debug'
  });
  assert.equal(catalog.appDetails('Tetris.app').category, 'games');
  assert.equal(catalog.appDetails('Spectrum3D.app').category, 'radio');
  assert.equal(catalog.appDetails('FoxHunt.app').category, 'radio');
  assert.equal(catalog.appDetails('EPIRB406.app').category, 'radio');
  assert.equal(catalog.appDetails('SigFinder.app').category, 'radio');
  assert.deepEqual(catalog.appDetails('ChannelBook.app'), {
    id: 'channelbook',
    category: 'tools',
    description: 'Browse the active Multiconfig bank by scan list, name or memory number.',
    descriptionKey: 'appDescription_channelbook',
    author: 'armel',
    label: 'Channel Book'
  });
  assert.equal(catalog.appDetails('FutureApp.app').category, 'other');
  assert.equal(catalog.appDetails('FutureApp.app').author, '');
  assert.equal(catalog.appDetails('Snake.app').author, 'mrkusypl');
  assert.equal(catalog.appDetails('Minesweeper.app').author, 'Sarijen');
  assert.equal(catalog.appDetails('EPIRB406.app').author, 'jdenoy');
  assert.equal(catalog.appDetails('SigFinder.app').author, 'jdenoy');
  assert.deepEqual(catalog.appDetails('CWKeyer.app'), {
    id: 'cwkeyer',
    category: 'radio',
    description: "Morse keyer using the radio's PTT and side keys.",
    descriptionKey: 'appDescription_cwkeyer',
    author: 'armel',
    label: 'CW Keyer'
  });
  assert.deepEqual(catalog.appDetails('CWMem.app'), {
    id: 'cwmem',
    category: 'radio',
    description: 'Send reusable Morse messages from CW Keyer or CW USB.',
    descriptionKey: 'appDescription_cwmem',
    author: 'jdenoy',
    label: 'CW Mem'
  });
  assert.deepEqual(catalog.appDetails('CWMemEdit.app'), {
    id: 'cwmemedit',
    category: 'radio',
    description: 'Edit the callsign and custom messages used by CW Mem.',
    descriptionKey: 'appDescription_cwmemedit',
    author: 'jdenoy',
    label: 'CW Mem Edit'
  });
  assert.deepEqual(catalog.appDetails('CWQSOAuto.app'), {
    id: 'cwqsoauto',
    category: 'radio',
    description: 'Send and automatically repeat 16 customizable Morse messages for CW contacts.',
    descriptionKey: 'appDescription_cwqsoauto',
    author: 'lemiller-dev',
    label: 'CW QSO Auto'
  });
  assert.deepEqual(catalog.appDetails('CWTrainer.app'), {
    id: 'cwtrainer',
    category: 'radio',
    description: 'Learn and practice Morse code: free keying with live decoding, copy drills and listen-and-repeat exercises.',
    descriptionKey: 'appDescription_cwtrainer',
    author: 'lemiller-dev',
    label: 'CW Trainer'
  });
  assert.deepEqual(catalog.appDetails('CWUSB.app'), {
    id: 'cwusb',
    category: 'radio',
    description: 'Morse keyer for an external paddle connected through USB-C.',
    descriptionKey: 'appDescription_cwusb',
    author: 'jdenoy',
    label: 'CW USB'
  });
  assert.deepEqual(catalog.appDetails('SondeM10.app'), {
    id: 'sondem10',
    category: 'radio',
    description: 'Decode Meteomodem M10 radiosondes: ID, position, altitude, temperature.',
    descriptionKey: 'appDescription_sondem10',
    author: 'armel',
    label: 'Sonde M10'
  });
  assert.deepEqual(catalog.appDetails('Sonde.app'), {
    id: 'sonde',
    category: 'radio',
    description: 'Decode M10, M20, MRZ and RS41 radiosondes in one app, with automatic type detection.',
    descriptionKey: 'appDescription_sonde',
    author: 'armel',
    label: 'Sonde'
  });
  assert.deepEqual(catalog.appDetails('Spectrum.app'), {
    id: 'spectrum',
    category: 'radio',
    description: "Scan and visualize the RF spectrum, listen to detected signals and inspect a frequency's level.",
    descriptionKey: 'appDescription_spectrum',
    author: 'armel',
    label: 'Spectrum'
  });
  assert.deepEqual(catalog.appDetails('SondeMRZ.app'), {
    id: 'sondemrz',
    category: 'radio',
    description: 'Decode MRZ-N1 / MP3-H1 radiosondes: ID, position, altitude, temperature, humidity, speed and heading.',
    descriptionKey: 'appDescription_sondemrz',
    author: 'armel',
    label: 'Sonde MRZ'
  });
  assert.deepEqual(catalog.appDetails('SondeRS41.app'), {
    id: 'sonders41',
    category: 'radio',
    description: 'Decode Vaisala RS41 radiosondes: ID, position, altitude, vertical speed, satellite count.',
    descriptionKey: 'appDescription_sonders41',
    author: 'armel',
    label: 'Sonde RS41'
  });
  assert.equal(catalog.appIconSVG('sondemrz'), catalog.appIconSVG('sondem10'));
  assert.equal(catalog.appIconSVG('sonders41'), catalog.appIconSVG('sondem10'));
  assert.deepEqual(catalog.appDetails('ToneCall.app'), {
    id: 'tonecall',
    category: 'radio',
    description: 'Send configurable ZVEI or CCIR selective calling tone sequences.',
    descriptionKey: 'appDescription_tonecall',
    author: 'jdenoy',
    label: 'Tone Call'
  });
  const dscDetails = {
    id: 'atisdscrx',
    category: 'radio',
    description: 'Receive marine DSC calls on channel 70: distress, urgency, sender and position.',
    descriptionKey: 'appDescription_atisdscrx',
    author: 'jdenoy',
    label: 'DSC RX'
  };
  assert.deepEqual(catalog.appDetails('DSCRX.app'), dscDetails);
  assert.deepEqual(catalog.appDetails('ATISDSCRX.app'), dscDetails);
  assert.equal(catalog.appDetails('ACARSRX.app').author, 'armel');
  assert.deepEqual(catalog.appDetails('FlashMap.app'), {
    id: 'flashmap',
    category: 'tools',
    description: 'Browse the external flash map: firmware slots, apps, active state, security registers and a hex viewer.',
    descriptionKey: 'appDescription_flashmap',
    author: 'armel',
    label: 'Flash Map'
  });
  assert.deepEqual(catalog.appDetails('GeoNav.app'), {
    id: 'geonav',
    category: 'tools',
    description: 'Azimuth, distance and elevation from the APRS position to a radiosonde or an APRS station, opened from Sonde M10, M20, MRZ, RS41 or APRS RX.',
    descriptionKey: 'appDescription_geonav',
    author: 'armel'
  });
  assert.deepEqual(catalog.appDetails('GPSMap.app'), {
    id: 'gpsmap',
    category: 'tools',
    description: 'Browse offline maps installed from UVStudio, with up to five selectable zoom levels and smooth keypad navigation.',
    descriptionKey: 'appDescription_gpsmap',
    author: 'armel',
    label: 'GPS Map'
  });
  assert.deepEqual(catalog.appDetails('GPSInfo.app'), {
    id: 'gpsinfo',
    category: 'tools',
    description: 'Local date and time, position and altitude from the UV-K10 Pro GNSS, then the satellites: sky dial, signal bars and the satellites of the fix.',
    descriptionKey: 'appDescription_gpsinfo',
    author: 'armel',
    label: 'GPS Info'
  });
  assert.deepEqual(catalog.appDetails('BadApple.app'), {
    id: 'badapple',
    category: 'demos',
    description: 'The whole Bad Apple!! shadow-art video at 15 fps on the full 128 x 64 screen.',
    descriptionKey: 'appDescription_badapple',
    author: 'armel',
    label: 'Bad Apple'
  });
  assert.deepEqual(catalog.appDetails('broadcastradio.app'), {
    id: 'broadcastradio',
    category: 'radio',
    description: 'FM and AM broadcast radio on the UV-K10 Pro: FM on the BK1080 or the Si4732 with RDS, AM in LW, MW and SW on the Si4732, 48 memories each.',
    descriptionKey: 'appDescription_broadcastradio',
    author: 'jdenoy',
    label: 'Broadcast Radio'
  });
  assert.deepEqual(catalog.appDetails('HFRTTY.app'), {
    id: 'hfrtty',
    category: 'radio',
    description: 'Receive and decode radioteletype (RTTY) on the UV-K10 Pro, 150 kHz to 26.1 MHz on the Si4732: German weather service and amateur presets, 45 and 50 baud, audio spectrum.',
    descriptionKey: 'appDescription_hfrtty',
    author: 'jdenoy',
    label: 'HF RTTY'
  });
  assert.deepEqual(catalog.appDetails('KISSBT.app'), {
    id: 'kissbt',
    category: 'tools',
    description: 'Use the UV-K10 Pro as a KISS TNC over Bluetooth, without a cable: APRS on a phone with APRS Vector, 1200-baud AFSK.',
    descriptionKey: 'appDescription_kissbt',
    author: 'jdenoy',
    label: 'KISS BT'
  });
  // The names of their headers, as the radio lists them.
  assert.equal(catalog.appCatalogId('HF RTTY'), 'hfrtty');
  assert.equal(catalog.appCatalogId('KISS BT'), 'kissbt');
  const k10 = 'armel/uv-k10pro-firmware-custom';
  assert.equal(catalog.appManualURL('hfrtty', k10), 'https://github.com/armel/uv-k10pro-firmware-custom/wiki/App-HF-RTTY');
  assert.equal(catalog.appManualURL('kissbt', k10), 'https://github.com/armel/uv-k10pro-firmware-custom/wiki/App-KISS-BT');
  // The radio lists it under the name of its header.
  assert.equal(catalog.appCatalogId('FM/AM Radio'), 'broadcastradio');
  assert.deepEqual(catalog.appDetails('HF.app'), {
    id: 'hf',
    category: 'radio',
    description: 'AM, SSB and CW shortwave receiver on the UV-K10 Pro, 150 kHz to 26.1 MHz on the Si4732: S-meter, band names, adjustable bandwidth and tuning down to 10 Hz.',
    descriptionKey: 'appDescription_hf',
    author: 'jdenoy',
    label: 'HF'
  });
  assert.deepEqual(catalog.appDetails('PMR446.app'), {
    id: 'pmr446',
    category: 'radio',
    description: 'The 16 analog PMR446 channels: listen, scan and talk, with a CTCSS or DCS code per channel and detection of the received code.',
    descriptionKey: 'appDescription_pmr446',
    author: 'jdenoy',
    label: 'PMR 446'
  });
  assert.deepEqual(catalog.appDetails('RFLog.app'), {
    id: 'rflog',
    category: 'tools',
    description: "Browse the radio's RX/TX log: channel or frequency, duration, S-meter peak or TX power and battery voltage, filtered by RX or TX.",
    descriptionKey: 'appDescription_rflog',
    author: 'armel',
    label: 'RF Log'
  });
  assert.deepEqual(catalog.appDetails('QRMap.app'), {
    id: 'qrmap',
    category: 'tools',
    description: 'Show a position received from another app as a QR code that a phone can scan to open it on a map.',
    descriptionKey: 'appDescription_qrmap',
    author: 'jdenoy',
    label: 'QR Map'
  });
  assert.equal(catalog.appDetails('APRSDIGI.app').label, 'APRS DIGI');
  assert.equal(catalog.appCatalogId('Spectrum-3D.app'), 'spectrum3d');
});

test('targets the stable versioned apps archive on GitHub', () => {
  assert.equal(
    catalog.contentsURL('archive/apps/v6.0.0'),
    'https://api.github.com/repos/armel/uv-k1-k5v3-firmware-custom/contents/archive/apps/v6.0.0?ref=main'
  );
});

test('reads the apps of the UV-K10 Pro from its own firmware repository', () => {
  const url = id => catalog.contentsURL('archive/apps', catalog.catalogSourceFor(id));
  const k1 = 'https://api.github.com/repos/armel/uv-k1-k5v3-firmware-custom/contents/archive/apps?ref=main';
  assert.equal(url('k10pro'), 'https://api.github.com/repos/armel/uv-k10pro-firmware-custom/contents/archive/apps?ref=main');
  assert.equal(url('k1k5v3'), k1);
  assert.equal(url(undefined), k1);
});

test('keeps the current app catalog available when the GitHub API is unavailable', () => {
  const apps = catalog.fallbackApps();
  assert.equal(apps.length, 49);
  assert.equal(apps[0].label, 'ACARS RX');
  assert.equal(apps.at(-1).label, 'Tone Call');
  assert.match(apps[0].url, /raw\.githubusercontent\.com\/.*\/v7\.0\.0\/ACARSRX\.app$/);
  assert.deepEqual(catalog.fallbackApps({ version: '6.1.0', path: 'archive/apps/v6.1.0' }), []);
});

test('reads the app identity and version from a FAP1 header', () => {
  const header = Buffer.alloc(64);
  header.writeUInt32LE(0x31504146, 0);
  header.writeUInt32LE(3584, 8);
  header.write('Beacon', 20, 'ascii');
  header.write('1.4.2', 36, 'ascii');
  header.writeUInt16LE(384, 60);

  assert.deepEqual(catalog.parseAppHeader(header), {
    name: 'Beacon',
    version: '1.4.2',
    codeSize: 3584,
    assetSize: 384,
    flags: 0,
    hdrVersion: 0,
    slotKind: 'standard',
    slotKinds: ['standard']
  });
  // The K10 app pool counts pages: header, code, assets past 3840 B, log.
  assert.equal(catalog.appPoolPagesFor({ codeSize: 3584, assetSize: 384, flags: 0 }), 2);
  assert.equal(catalog.appPoolPagesFor({ codeSize: 9000, assetSize: 9000, flags: 0x1031 }), 1 + 3 + 2 + 3);
  assert.equal(catalog.appPoolPagesFor({ codeSize: 0 }), null);
  // POCSAG RX / ACARS RX: 4 KiB of code and a record log of two sectors.
  // Built for the pool (header version 2, --log-sectors 2): 16 KB, on a radio
  // with the pool, with fixed slots or not detected yet.
  const pooledLog = { hdrVersion: 2, codeSize: 4000, assetSize: 900, flags: 0x0021,
    slotKinds: ['standard'] };
  assert.equal(catalog.appFlashKib(pooledLog, 0x1000), 16);
  assert.equal(catalog.appFlashKib(pooledLog, 0), 16);
  // Built for fixed slots (header version 1, APP_FLAG_BIG_SLOT): the big slot
  // it prefers, 16 KB, and in the pool the 2 log sectors of its conversion.
  const fixedLog = { hdrVersion: 1, codeSize: 4000, assetSize: 900, flags: 0x2001,
    slotKinds: ['super', 'standard'] };
  assert.equal(catalog.appFlashKib(fixedLog, 0), 16);
  assert.equal(catalog.appFlashKib(fixedLog, 0x1000), 16);
  assert.equal(catalog.appPoolPagesAsInstalled(fixedLog, 0x1000), 4);
  // Without a log: a classic slot, one code page in the pool.
  const plain = { hdrVersion: 1, codeSize: 4000, assetSize: 900, flags: 0x0001,
    slotKinds: ['standard'] };
  assert.equal(catalog.appFlashKib(plain, 0), 8);
  assert.equal(catalog.appFlashKib(plain, 0x1000), 8);
  // The size the catalog names an app by: its code, in whole 4 KiB pages,
  // and its record log apart.
  assert.equal(catalog.appCodeKib(pooledLog), 4);
  assert.equal(catalog.appCodeKib({ codeSize: 9000 }), 12);
  assert.equal(catalog.appCodeKib({ codeSize: 0 }), null);
  assert.equal(catalog.appLogKib(pooledLog), 8);
  assert.equal(catalog.appLogKib(fixedLog), 8);
  assert.equal(catalog.appLogKib(plain), 0);
  header.writeUInt16LE(0x2001, 18);   // APP_FLAG_BIG_SLOT: a super slot first
  assert.deepEqual(catalog.parseAppHeader(header).slotKinds, ['super', 'standard']);
  header.writeUInt32LE(10899, 8);
  assert.equal(catalog.parseAppHeader(header).slotKind, 'super');
  assert.deepEqual(catalog.parseAppHeader(header).slotKinds, ['super']);
  assert.deepEqual(catalog.appSlotKindsFor(4096, 0), ['standard']);
  assert.deepEqual(catalog.appSlotKindsFor(0, 0x2000), []);
  assert.equal(catalog.appSlotKindForCodeSize(4096), 'standard');
  assert.equal(catalog.appSlotKindForCodeSize(4097), 'super');
  assert.equal(catalog.parseAppHeader(Buffer.alloc(64)), null);
});

test('formats catalog asset sizes without rounding small assets to zero', () => {
  assert.equal(catalog.formatByteSize(240), '240 B');
  assert.equal(catalog.formatByteSize(1536), '1.5 KB');
});

test('derives catalog actions from the installed and available versions', () => {
  assert.equal(catalog.catalogAppState(null, { version: '1.2.0' }), 'install');
  assert.equal(
    catalog.catalogAppState({ version: '1.1.0' }, { version: '1.2.0' }),
    'update'
  );
  assert.equal(
    catalog.catalogAppState({ version: '1.2.0' }, { version: '1.2.0' }),
    'current'
  );
  assert.equal(
    catalog.catalogAppState({ version: '1.3.0' }, { version: '1.2.0' }),
    'current'
  );
});

// The order of app versions, shared by the catalog cards, the Installed tab
// (flash.js appCompareVersions) and the community check (fusion-community
// tools/check_submission.py compare_versions, tested on the same table).
const VERSION_ORDER = [
  ['1.9', '1.10', -1], ['v0.7', '0.7.1', -1], ['1.0', '1.0.0', 0], ['1.0-rc1', '1.0', -1],
  ['1.0-rc2', '1.0-rc10', -1], ['1.0_beta', '1.0-alpha', 1], ['2.0', '1.9.9', 1], ['1.0', 'release', null]
];

test('compares app versions numerically and treats a release as newer than its prerelease', () => {
  assert.equal(catalog.compareAppVersions('0.9', '0.10'), -1);
  assert.equal(catalog.compareAppVersions('1.0-rc1', '1.0'), -1);
  assert.equal(catalog.compareAppVersions('1.0', '1.0.0'), 0);
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'flash.js'), 'utf8');
  const start = source.indexOf('function appVersionParts');
  const context = {};
  vm.runInNewContext(`${source.slice(start, source.indexOf('\n\nfunction appCatalogKey', start))};
    this.compare = appCompareVersions;`, context);
  VERSION_ORDER.forEach(([a, b, expected]) => {
    assert.equal(catalog.compareAppVersions(a, b), expected, `catalog ${a} ${b}`);
    const flash = context.compare(a, b);
    assert.equal(flash === null ? null : Math.sign(flash), expected, `flash.js ${a} ${b}`);
  });
});

test('provides dedicated SVG pictograms for every catalog app and keeps a monogram fallback', () => {
  [
    'acarsrx', 'aircopy', 'aisrx', 'aprs', 'aprsdigi', 'aprsedit', 'aprsrx', 'aprstx', 'atisdscrx', 'atisrx', 'badapple', 'beacon', 'beam', 'breakout', 'broadcastfm', 'broadcastradio', 'channelbook',
    'cwdecode', 'cwkeyer', 'cwmem', 'cwmemedit', 'cwqsoauto', 'cwtrainer', 'cwusb', 'cube3d', 'debug', 'epirb406', 'flashmap', 'foxhunt', 'gpsinfo', 'gpsmap', 'hellmaze', 'hf', 'hfrtty', 'kissbt', 'minesweeper',
    'plasma', 'pmr446', 'pocsagrx', 'qrmap', 'rapidroll', 'resistor', 'rflog', 'scan406', 'sigfinder', 'snake', 'sokoban', 'sonde', 'sondem10', 'sondem20', 'sondemrz', 'sonders41', 'spaceimpact',
    'spectrum', 'spectrum3d', 'sstv', 'systeminfo', 'tetris', 'tonecall'
  ].forEach(id => {
    assert.match(catalog.appIconSVG(id), /<(?:path|circle)/);
  });
  assert.ok(catalog.appIconSVG('cwusb').startsWith(catalog.appIconSVG('cwkeyer')));
  assert.equal(catalog.appIconSVG('futureapp'), '');
});

test('decodes the raw catalog screens and draws their lit pixels', () => {
  require('../js/app-screens.js');
  const ids = Object.keys(globalThis.UVStudioAppScreens);
  assert.ok(ids.length > 40);
  ids.forEach(id => {
    const frame = catalog.appScreenFrame(id);
    assert.equal(frame.length, 1024, id);
    assert.ok(frame.some(byte => byte), `${id} is blank`);
  });
  ['aircopy', 'aprs', 'badapple', 'debug', 'foxhunt', 'geonav', 'gpsinfo', 'gpsmap', 'hf', 'hfrtty', 'kissbt', 'pmr446', 'breakout', 'systeminfo', 'sigfinder', 'broadcastfm', 'broadcastradio', 'beam', 'rflog', 'sonde', 'spectrum'].forEach(id => {
    assert.ok(ids.includes(id), id);
  });
  // No picture: the card keeps its footprint with the app icon.
  assert.equal(catalog.appScreenFrame('futureapp'), null);

  // Bit 2 of byte 3 of page 1 is the pixel (3, 10): the Live Viewer pixel
  // view, 6 x 7 cells drawn 5 x 6, unlit pixels at 5 % of the ink.
  const frame = new Uint8Array(1024);
  frame[128 + 3] = 0x04;
  const passes = [];
  const context = {
    fillRect() {},
    beginPath() { passes.push({ color: this.fillStyle, rects: [] }); },
    rect(...rect) { passes[passes.length - 1].rects.push(rect); },
    fill() {}
  };
  catalog.paintAppScreen({ getContext: () => context }, frame, '#000000', '#ffffff');
  assert.deepEqual(passes.map(pass => pass.color), ['rgb(242, 242, 242)', '#000000']);
  assert.equal(passes[0].rects.length, 128 * 64 - 1);
  assert.deepEqual(passes[1].rects, [[18, 70, 5, 6]]);
});

test('lists the community apps of apps.json, never in place of an official one', () => {
  assert.equal(catalog.COMMUNITY_MANIFEST_URL, 'https://raw.githubusercontent.com/armel/fusion-community/main/apps.json');
  const screen = Buffer.alloc(1024, 0x11).toString('base64');
  const entry = (id, more = {}) => ({
    id, name: 'Sky Watch', version: '1.2', file: `apps/${id}/1.2/SkyWatch.app`, size: 1500, codeSize: 1200,
    assetSize: 236, sha256: 'a'.repeat(64), category: 'tools', author: 'F4XYZ', owner: 'f4xyz',
    description: 'Track satellite passes.', source: 'https://github.com/f4xyz/skywatch', screen, ...more
  });
  const apps = catalog.listCommunityApps({ format: 1, apps: [
    entry('skywatch'),
    entry('alpha', { name: 'Alpha', file: 'apps/alpha/0.1/Alpha.app', category: 'weird', source: 'javascript:alert(1)' }),
    entry('foxhunt', { file: 'apps/foxhunt/1.2/FoxHunt.app' }),   // an official id
    entry('bad', { file: '../../etc/passwd' }),
    entry('nohash', { file: 'apps/nohash/1.2/NoHash.app', sha256: 'xyz' }),
    null
  ] });
  assert.deepEqual(apps.map(app => app.id), ['alpha', 'skywatch']);
  const [alpha, sky] = apps;
  assert.equal(alpha.category, 'other');
  assert.equal(alpha.source, '');
  assert.deepEqual({ ...sky, screen: undefined }, {
    id: 'skywatch', name: 'SkyWatch.app', label: 'Sky Watch',
    url: 'https://raw.githubusercontent.com/armel/fusion-community/main/apps/skywatch/1.2/SkyWatch.app',
    size: 1500, category: 'tools', description: 'Track satellite passes.', descriptionKey: '', author: 'F4XYZ',
    source: 'https://github.com/f4xyz/skywatch', sha256: 'a'.repeat(64), screen: undefined, community: true,
    published: 0,   // no date in this entry
    radios: ['k1k5v3', 'k10pro'],   // published before the form asked
    metadata: { name: 'Sky Watch', version: '1.2', codeSize: 1200, assetSize: 236, flags: 0, hdrVersion: 1,
      apiMin: 0, slotKind: 'standard', slotKinds: ['standard'] },
    variants: sky.variants
  });
  assert.equal(sky.variants.length, 1);
  // The installed copy of a community app is found by the same id.
  assert.equal(catalog.appCatalogId(sky.name), sky.id);
  assert.equal(catalog.catalogAppState({ version: '1.1' }, sky.metadata), 'update');
  assert.deepEqual(catalog.listCommunityApps({ format: 2, apps: [entry('skywatch')] }), []);
  assert.deepEqual(catalog.listCommunityApps(null), []);
});

test('orders the community apps by the date of the version shown, or by name', () => {
  const entry = (name, published, more = {}) => {
    const id = name.toLowerCase();
    return { id, name, version: '2.0', file: `apps/${id}/2.0/${name}.app`, size: 1500, codeSize: 1200,
      assetSize: 236, sha256: 'a'.repeat(64), category: 'tools', author: 'F4XYZ', description: '', published, ...more };
  };
  const apps = catalog.listCommunityApps({ format: 1, apps: [
    entry('Old', '2026-10-30T15:34:45Z'),
    entry('Wrong', 'yesterday'),
    entry('Updated', '2026-12-26T02:16:30Z', { hdr: 2, legacy: { version: '1.0', file: 'apps/updated/1.0/Updated.app',
      size: 1500, codeSize: 1200, assetSize: 236, sha256: 'b'.repeat(64), hdr: 1, published: '2026-10-01T08:00:00Z' } }),
    entry('Missing', undefined),
    entry('New', '2026-12-26T05:24:08Z')
  ] });
  const names = list => list.map(app => app.label);
  const byName = ['Missing', 'New', 'Old', 'Updated', 'Wrong'];
  assert.deepEqual(names(catalog.sortApps(apps, 'name')), byName);
  // An app without a readable date comes last, by name.
  assert.deepEqual(names(catalog.sortApps(apps, 'recent')), ['New', 'Updated', 'Old', 'Missing', 'Wrong']);
  assert.deepEqual(names(apps), byName);   // the list itself is left as it was
  // A radio that takes the earlier version sees that one's date.
  const fixed = apps.map(app => catalog.communityAppFor(app, { pool: false, apiLevel: 0 })).filter(Boolean);
  assert.deepEqual(names(catalog.sortApps(fixed, 'recent')), ['New', 'Old', 'Updated', 'Missing', 'Wrong']);
});

test('orders the official apps by the date of their version', () => {
  assert.equal(catalog.officialAppDate('foxhunt', '1.3'), 0);   // no dates file: by name
  require('../js/app-dates.js');
  const dates = globalThis.UVStudioAppDates;
  Object.entries(dates).forEach(([id, versions]) => {
    assert.equal(catalog.appCatalogId(id), id);
    Object.entries(versions).forEach(([version, date]) => assert.match(date, /^20\d\d-\d\d-\d\d$/, `${id} ${version}`));
  });
  assert.ok(Object.keys(dates).length > 50);
  catalog.fallbackApps().forEach(app => assert.ok(dates[app.id], `${app.id} has no date`));
  assert.equal(catalog.officialAppDate('flashmap', '1.6'), Date.parse(`${dates.flashmap['1.6']}T12:00Z`));
  assert.equal(catalog.officialAppDate('flashmap', 'v1.6'), Date.parse(`${dates.flashmap['1.6']}T12:00Z`));
  // Its header not read yet: the newest version known.
  assert.equal(catalog.officialAppDate('flashmap'), Math.max(...Object.values(dates.flashmap).map(date => Date.parse(`${date}T12:00Z`))));
  // Published after the file was made, a new version or a new app: the newest.
  assert.equal(catalog.officialAppDate('flashmap', '99.0'), Infinity);
  assert.equal(catalog.officialAppDate('futureapp', '1.0'), Infinity);
  assert.equal(catalog.officialAppDate('futureapp'), Infinity);
  const apps = [['beam', '1.3'], ['flashmap', '1.6'], ['foxhunt', '99.0'], ['futureapp', '1.0'], ['geonav', '0.3']]
    .map(([id, version]) => ({ id, version }));
  assert.deepEqual(catalog.sortApps(apps, 'recent', app => catalog.officialAppDate(app.id, app.version)).map(app => app.id),
    ['foxhunt', 'futureapp', 'flashmap', 'geonav', 'beam']);
});

test('gives each radio the community version it takes, a header version 1 one without the app pool', () => {
  const file = (id, version, name) => `apps/${id}/${version}/${name}.app`;
  const base = { name: 'Sky Watch', category: 'tools', author: 'F4XYZ', description: 'Track satellite passes.',
    size: 1500, codeSize: 1200, assetSize: 236, sha256: 'b'.repeat(64) };
  const [plain, legacy, poolOnly] = catalog.listCommunityApps({ format: 1, apps: [
    { ...base, id: 'alpha', name: 'Alpha', version: '1.0', file: file('alpha', '1.0', 'Alpha') },
    { ...base, id: 'beta', name: 'Beta', version: '2.0', file: file('beta', '2.0', 'Beta'), hdr: 2, flags: 0x1021,
      codeSize: 9000,
      legacy: { version: '1.4', file: file('beta', '1.4', 'Beta'), size: 1500, codeSize: 1200, assetSize: 236,
        sha256: 'c'.repeat(64), hdr: 1, flags: 1 } },
    { ...base, id: 'gamma', name: 'Gamma', version: '1.0', file: file('gamma', '1.0', 'Gamma'), hdr: 2,
      legacy: { version: '0.9', file: '../evil.app', sha256: 'c'.repeat(64) } }   // a malformed legacy is dropped
  ] });
  assert.deepEqual([plain, legacy, poolOnly].map(app => app.variants.length), [1, 2, 1]);
  // Radio unknown: the newest version of each.
  assert.equal(catalog.communityAppFor(legacy, null).metadata.version, '2.0');
  // The app pool: the newest version, whatever its header.
  const pool = { pool: true };
  assert.deepEqual([plain, legacy, poolOnly].map(app => catalog.communityAppFor(app, pool).metadata.version),
    ['1.0', '2.0', '1.0']);
  assert.equal(catalog.communityAppFor(legacy, pool).metadata.hdrVersion, 2);
  assert.equal(catalog.appPoolPagesAsInstalled(catalog.communityAppFor(legacy, pool).metadata), 1 + 3 + 2);
  // Fixed slots: header version 1 only, the kept one for an app gone to version 2.
  const fixed = { pool: false };
  assert.equal(catalog.communityAppFor(plain, fixed).url, plain.url);
  const kept = catalog.communityAppFor(legacy, fixed);
  assert.deepEqual([kept.metadata.version, kept.metadata.hdrVersion, kept.sha256, kept.name],
    ['1.4', 1, 'c'.repeat(64), 'Beta.app']);
  assert.equal(kept.url, 'https://raw.githubusercontent.com/armel/fusion-community/main/apps/beta/1.4/Beta.app');
  assert.equal(kept.label, 'Beta');
  assert.equal(catalog.communityAppFor(poolOnly, fixed), null);
});

test('gives a radio the newest community version its firmware API level runs', () => {
  // Version 1.0 (header version 1, API 4), then 2.0 (header version 2, API 5).
  const [app] = catalog.listCommunityApps({ format: 1, apps: [{
    id: 'delta', name: 'Delta', version: '2.0', file: 'apps/delta/2.0/Delta.app', size: 9000, codeSize: 8000,
    assetSize: 0, sha256: 'd'.repeat(64), api: 5, hdr: 2, flags: 0x1001, category: 'radio', author: 'F4XYZ',
    description: 'Something.',
    legacy: { version: '1.0', file: 'apps/delta/1.0/Delta.app', size: 4000, codeSize: 3900, assetSize: 0,
      sha256: 'e'.repeat(64), api: 4, hdr: 1, flags: 1 }
  }] });
  const version = storage => catalog.communityAppFor(app, storage)?.metadata.version || null;
  assert.equal(version({ pool: true, apiLevel: 5 }), '2.0');    // UV-K10 Pro
  assert.equal(version({ pool: true, apiLevel: 4 }), '1.0');    // a pool firmware of API level 4
  assert.equal(version({ pool: true, apiLevel: 0 }), '2.0');    // level unknown: the radio decides
  assert.equal(version({ pool: false, apiLevel: 0 }), '1.0');   // fixed slots
  app.variants.pop();   // without its version 1 app, nothing runs there
  assert.equal(version({ pool: true, apiLevel: 4 }), null);
});

test('plans Install all by name, passing over what does not fit', () => {
  // codeSize 4096 and no assets: a header page and a code page in the pool
  const small = { hdrVersion: 1, codeSize: 4096, assetSize: 0, flags: 0, slotKinds: ['standard'] };
  const big = { hdrVersion: 2, codeSize: 12 * 4096, assetSize: 0, flags: 0x1000, slotKinds: [] };
  const apps = ['tetris', 'Beam', 'APRS', 'Bad Apple', 'FM'].map(label => ({ name: `${label.replace(' ', '')}.app`, label }));
  const meta = { badapple: big };
  const metadataFor = app => meta[catalog.appCatalogId(app.name)] || small;

  // pool: 8 free pages; Bad Apple (13) does not fit, the small ones after it do
  let plan = catalog.planInstallAll(apps, metadataFor, new Set(['fm']),
    { pool: { freePages: 8, freeSlots: 10, sectorSize: 0x1000 } });
  assert.deepEqual(plan.install.map(app => app.label), ['APRS', 'Beam', 'tetris']);
  assert.deepEqual(plan.skipped.map(item => [item.app.label, item.reason]), [['Bad Apple', 'space']]);
  assert.equal(plan.kib, 24);
  assert.equal(plan.freeKib, 8);

  // the header pages count too: 2 free slots, then nothing fits
  plan = catalog.planInstallAll(apps, metadataFor, new Set(),
    { pool: { freePages: 100, freeSlots: 2, sectorSize: 0x1000 } });
  assert.deepEqual(plan.install.map(app => app.label), ['APRS', 'Bad Apple']);
  assert.deepEqual(plan.skipped.map(item => item.app.label), ['Beam', 'FM', 'tetris']);

  // fixed slots: an app built for the pool is passed over, the slots run out
  plan = catalog.planInstallAll(apps, metadataFor, new Set(), { freeByKind: { standard: 3, super: 0 } });
  assert.deepEqual(plan.install.map(app => app.label), ['APRS', 'Beam', 'FM']);
  assert.deepEqual(plan.skipped.map(item => [item.app.label, item.reason]),
    [['Bad Apple', 'pool'], ['tetris', 'space']]);
  assert.equal(plan.freeKib, null);

  // an app without a readable header
  plan = catalog.planInstallAll(apps.slice(0, 1), () => null, new Set(), { freeByKind: { standard: 3 } });
  assert.deepEqual(plan.skipped.map(item => item.reason), ['unknown']);
});
