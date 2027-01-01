// Overlay-app catalog: discovers versioned .app archives from
// archive/apps/v<firmware-version>/ on the connected radio's firmware repository.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.UVStudioAppCatalog = api;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => api.boot());
    } else {
      api.boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const REPO = 'armel/uv-k1-k5v3-firmware-custom';
  // main, or the development branch when the hidden developer switch is on.
  const BRANCH = (typeof globalThis !== 'undefined' && globalThis.UVStudioPreferences &&
    typeof globalThis.UVStudioPreferences.catalogBranch === 'function')
    ? globalThis.UVStudioPreferences.catalogBranch()
    : 'main';
  const APPS_PATH = 'archive/apps';
  // Each radio reads the official apps of its own firmware repository; the
  // K1's until a radio is detected. The development branch has the same name
  // in both.
  const K1_SOURCE = Object.freeze({ repo: REPO, branch: BRANCH });
  const K10_SOURCE = Object.freeze({ repo: 'armel/uv-k10pro-firmware-custom', branch: BRANCH });

  // The TK11 reads its own repository, as the other radios do. standIn is only
  // for the time when that one cannot be read or has no archive/apps yet: to be
  // removed, with assets/apps/tk11, once its apps are published. The apps of the
  // K1 then stand in, which the TK11 runs as they are, but those of without: they
  // use the registers of the K1's chip or a function its firmware does not have,
  // or decode the received audio, which does not reach its microcontroller. Flash
  // Map is one of them: the TK11 has its own, for its own flash, and refuses the
  // K1's. ATIS RX, DSC RX and POCSAG RX do work: its firmware feeds them from the
  // data modem of the radio chip. builds: made for the TK11, in the place of the
  // K1's.
  const TK11_SOURCE = Object.freeze({
    repo: 'armel/uv-tk11-firmware-custom', branch: BRANCH,
    manuals: REPO,
    standIn: Object.freeze({
      repo: REPO, branch: BRANCH,
      without: Object.freeze(new Set([
        'cwkeyer', 'cwmem', 'cwmemedit', 'cwtrainer', 'cwusb', 'epirb406', 'hellmaze', 'scan406',
        'cwqsoauto', 'aircopy', 'flashmap', 'kisstnc', 'pmr446', 'sstv', 'systeminfo',
        'acarsrx', 'afscope', 'afspectro', 'aisrx', 'sigfinder',
        'sonde', 'sondem10', 'sondem20', 'sondemrz', 'sonders41'
      ])),
      builds: Object.freeze([
        { type: 'file', name: 'ACARSRX.app', size: 3826, download_url: 'assets/apps/tk11/ACARSRX.app' }
      ])
    })
  });

  function catalogSourceFor(profileId) {
    if (profileId === 'tk11') return TK11_SOURCE;
    return profileId === 'k10pro' ? K10_SOURCE : K1_SOURCE;
  }

  // The apps of a listing that the radio of this catalog can use.
  function appsFor(source, apps) {
    const usable = source.without ? apps.filter(app => !source.without.has(app.id)) : apps;
    return source.builds ? [...usable, ...listApps(source.builds)].sort(byLabel) : usable;
  }

  // The app versions of a radio, and the repository that gave them: its own, or
  // the one that stands in for it.
  async function readVersions(source, read) {
    try {
      return { source, versions: await read(source) };
    } catch (error) {
      if (!source.standIn) throw error;
      return { source: source.standIn, versions: await read(source.standIn) };
    }
  }

  const RAW_ROOT = `https://raw.githubusercontent.com/${REPO}/${BRANCH}`;
  // Embedded listing of the K1 repository, shown to every radio when its live
  // catalog cannot be read.
  const FALLBACK_VERSION = {
    version: '7.0.0',
    directory: 'v7.0.0',
    path: 'archive/apps/v7.0.0'
  };
  // This immutable v7.0.0 archive still contains ATISDSCRX.app. The catalog
  // identity alias below presents it as DSC RX and also accepts DSCRX.app.
  const FALLBACK_APP_FILES = [
    ['ACARSRX.app', 4032], ['AFScope.app', 5566], ['AFSpectro.app', 4324],
    ['AISRX.app', 4487], ['APRSDIGI.app', 3552], ['APRSEdit.app', 7102],
    ['APRSRX.app', 7840], ['APRSTX.app', 7321], ['ATISDSCRX.app', 5522],
    ['ATISRX.app', 3492], ['Beacon.app', 4107], ['Beam.app', 1404],
    ['Breakout.app', 3043], ['BroadcastFM.app', 2435], ['ChannelBook.app', 4946],
    ['Cube3D.app', 3744], ['CWDecode.app', 4651], ['CWKeyer.app', 3935],
    ['CWMem.app', 4846], ['CWMemEdit.app', 1971], ['CWQSOAuto.app', 6434],
    ['CWTrainer.app', 6883], ['CWUSB.app', 4519], ['EPIRB406.app', 5022],
    ['FlashMap.app', 4935], ['FoxHunt.app', 3269], ['GeoNav.app', 3963],
    ['HellMaze.app', 5086], ['KISSTNC.app', 4027], ['Minesweeper.app', 3926],
    ['POCSAGRX.app', 4184], ['Plasma.app', 2389], ['QRMap.app', 2931],
    ['RapidRoll.app', 3559], ['Resistor.app', 3205], ['Scan406.app', 4564],
    ['SigFinder.app', 3669], ['Snake.app', 3102], ['Sokoban.app', 4396],
    ['SondeM10.app', 4580], ['SondeM20.app', 4674], ['SondeMRZ.app', 4434],
    ['SondeRS41.app', 4510], ['SpaceImpact.app', 4485], ['Spectrum3D.app', 4275],
    ['SSTV.app', 6466], ['SystemInfo.app', 5316], ['Tetris.app', 3968],
    ['ToneCall.app', 2912]
  ];

  // Presentation metadata deliberately lives in UV Studio, not in the radio or
  // the FAP1 binary header. It can later be replaced by a generated catalog
  // manifest without changing the firmware protocol.
  const APP_DETAILS = {
    acarsrx:     ['radio', 'Receive and decode ACARS aircraft messages.'],
    afscope:     ['tools', 'Oscilloscope and tuner for the received audio: waveform, frequency counter and tone needle.'],
    afspectro:   ['tools', 'Spectrum and sonogram of the received audio: main peaks and the level difference between two tones.'],
    aircopy:     ['tools', 'Copy memory channels, radio settings or the external flash between compatible radios, over the air or through a direct cable.'],
    aisrx:       ['radio', 'Receive AIS ship reports: name, position, speed, course, destination and Inland data.'],
    aprs:        ['radio', 'Receive and decode APRS packets, configure and transmit beacons, and relay packets as a digipeater — all in one app.'],
    aprsdigi:    ['radio', 'Relay APRS packets as a digipeater.'],
    aprsedit:    ['radio', 'Edit the APRS TX beacon: callsign, position, symbol and comment.'],
    aprsrx:      ['radio', 'Receive and decode APRS packets.'],
    aprstx:      ['radio', 'Transmit APRS beacons from the radio.'],
    atisdscrx:   ['radio', 'Receive marine DSC calls on channel 70: distress, urgency, sender and position.'],
    atisrx:      ['radio', 'Identify inland-waterway boats from their ATIS signal.'],
    badapple:    ['demos', 'The whole Bad Apple!! shadow-art video at 15 fps on the full 128 x 64 screen.'],
    beacon:      ['radio', 'Send a configurable radio beacon.'],
    beam:        ['tools', 'Transfer a channel between compatible radios.'],
    breakout:    ['games', 'A compact version of the classic arcade game.'],
    broadcastfm: ['radio', 'Listen to broadcast FM stations.'],
    broadcastradio: ['radio', 'FM and AM broadcast radio on the UV-K10 Pro: FM on the BK1080 or the Si4732 with RDS, AM in LW, MW and SW on the Si4732, 48 memories each.'],
    channelbook: ['tools', 'Browse the active Multiconfig bank by scan list, name or memory number.'],
    cwdecode:    ['radio', 'Decode Morse code in real time.'],
    cwkeyer:     ['radio', "Morse keyer using the radio's PTT and side keys."],
    cwmem:       ['radio', 'Send reusable Morse messages from CW Keyer or CW USB.'],
    cwmemedit:   ['radio', 'Edit the callsign and custom messages used by CW Mem.'],
    cwqsoauto:   ['radio', 'Send and automatically repeat 16 customizable Morse messages for CW contacts.'],
    cwtrainer:   ['radio', 'Learn and practice Morse code: free keying with live decoding, copy drills and listen-and-repeat exercises.'],
    cwusb:       ['radio', 'Morse keyer for an external paddle connected through USB-C.'],
    cube3d:      ['demos', 'Animated 3D graphics demonstration.'],
    debug:       ['tools', 'Display live diagnostic information for firmware development and troubleshooting.'],
    epirb406:    ['radio', 'Analyze and decode 406 MHz beacon frames.'],
    flashmap:    ['tools', 'Browse the external flash map: firmware slots, apps, active state, security registers and a hex viewer.'],
    foxhunt:     ['radio', 'Assist with radio direction finding.'],
    geonav:      ['tools', 'Azimuth, distance and elevation from the APRS position to a radiosonde or an APRS station, opened from Sonde M10, M20, MRZ, RS41 or APRS RX.'],
    gpsinfo:     ['tools', 'Local date and time, position and altitude from the UV-K10 Pro GNSS, then the satellites: sky dial, signal bars and the satellites of the fix.'],
    gpsmap:      ['tools', 'Browse offline maps installed from UVStudio, with up to five selectable zoom levels and smooth keypad navigation.'],
    hellmaze:    ['games', 'First-person shooter in a demon-haunted maze.'],
    hf:          ['radio', 'AM, SSB and CW shortwave receiver on the UV-K10 Pro, 150 kHz to 26.1 MHz on the Si4732: S-meter, band names, adjustable bandwidth and tuning down to 10 Hz.'],
    hfrtty:      ['radio', 'Receive and decode radioteletype (RTTY) on the UV-K10 Pro, 150 kHz to 26.1 MHz on the Si4732: German weather service and amateur presets, 45 and 50 baud, audio spectrum.'],
    kissbt:      ['tools', 'Use the UV-K10 Pro as a KISS TNC over Bluetooth, without a cable: APRS on a phone with APRS Vector, 1200-baud AFSK.'],
    kisstnc:     ['tools', 'Use the radio as a KISS TNC over USB-C: APRSdroid or any KISS client, 1200-baud AFSK.'],
    minesweeper: ['games', 'The classic mine-clearing puzzle.'],
    plasma:      ['demos', 'Animated plasma graphics demonstration.'],
    pmr446:      ['radio', 'The 16 analog PMR446 channels: listen, scan and talk, with a CTCSS or DCS code per channel and detection of the received code.'],
    pocsagrx:    ['radio', 'Receive POCSAG pager messages (DAPNET).'],
    qrmap:       ['tools', 'Show a position received from another app as a QR code that a phone can scan to open it on a map.'],
    rapidroll:   ['games', 'Fast vertical arcade game.'],
    rflog:       ['tools', "Browse the radio's RX/TX log: channel or frequency, duration, S-meter peak or TX power and battery voltage, filtered by RX or TX."],
    resistor:    ['tools', 'Read resistor color codes: value, tolerance and temperature coefficient (3 to 6 bands).'],
    scan406:     ['radio', 'Scan every Cospas-Sarsat 406 MHz channel and hand detected first-generation beacon bursts to EPIRB 406.'],
    sigfinder:   ['radio', 'Find signal direction and strength.'],
    snake:       ['games', 'Classic Snake for the radio keypad.'],
    sokoban:     ['games', 'The classic box-pushing puzzle.'],
    sonde:       ['radio', 'Decode M10, M20, MRZ and RS41 radiosondes in one app, with automatic type detection.'],
    sondem10:    ['radio', 'Decode Meteomodem M10 radiosondes: ID, position, altitude, temperature.'],
    sondem20:    ['radio', 'Decode Meteomodem M20 radiosondes: ID, position, altitude, temperature.'],
    sondemrz:    ['radio', 'Decode MRZ-N1 / MP3-H1 radiosondes: ID, position, altitude, temperature, humidity, speed and heading.'],
    sonders41:   ['radio', 'Decode Vaisala RS41 radiosondes: ID, position, altitude, vertical speed, satellite count.'],
    spaceimpact: ['games', 'Side-scrolling space arcade game.'],
    spectrum:    ['radio', 'Scan and visualize the RF spectrum, listen to detected signals and inspect a frequency\'s level.'],
    spectrum3d:  ['radio', 'Experimental 3D spectrum visualization.'],
    sstv:        ['radio', 'Receive SSTV images on the radio display.'],
    systeminfo:  ['tools', 'Inspect firmware, memory and device information.'],
    tetris:      ['games', 'The classic falling-block puzzle.'],
    tonecall:    ['radio', 'Send configurable ZVEI or CCIR selective calling tone sequences.']
  };
  const APP_DISPLAY_NAMES = {
    acarsrx: 'ACARS RX', afscope: 'AF Scope', afspectro: 'AF Spectro', aircopy: 'AirCopy', aisrx: 'AIS RX', aprs: 'APRS', aprsdigi: 'APRS DIGI', aprsedit: 'APRS Edit',
    aprsrx: 'APRS RX', aprstx: 'APRS TX', atisdscrx: 'DSC RX', atisrx: 'ATIS RX', badapple: 'Bad Apple', broadcastfm: 'Broadcast FM', broadcastradio: 'Broadcast Radio', channelbook: 'Channel Book',
    cwdecode: 'CW Decode', cwkeyer: 'CW Keyer', cwmem: 'CW Mem', cwmemedit: 'CW Mem Edit', cwqsoauto: 'CW QSO Auto', cwtrainer: 'CW Trainer', cwusb: 'CW USB', cube3d: 'Cube 3D', debug: 'Debug',
    epirb406: 'EPIRB 406', flashmap: 'Flash Map', gpsinfo: 'GPS Info', gpsmap: 'GPS Map', hellmaze: 'Hell Maze', hf: 'HF', hfrtty: 'HF RTTY', kissbt: 'KISS BT', kisstnc: 'KISS TNC', pmr446: 'PMR 446', pocsagrx: 'POCSAG RX', qrmap: 'QR Map', rflog: 'RF Log', scan406: 'Scan 406', sigfinder: 'Signal Finder', sonde: 'Sonde', sondem10: 'Sonde M10', sondem20: 'Sonde M20', sondemrz: 'Sonde MRZ', sonders41: 'Sonde RS41',
    spaceimpact: 'Space Impact',
    spectrum: 'Spectrum', spectrum3d: 'Spectrum 3D', systeminfo: 'System Info', tonecall: 'Tone Call'
  };
  // Each app's manual: a page of the firmware Wiki, or the author's own README
  // for the apps the Wiki does not cover yet. An app without one gets no link.
  const APP_MANUALS = {
    acarsrx: 'App-ACARS-RX', afscope: 'App-AF-Scope', afspectro: 'App-AF-Spectro', aircopy: 'AirCopy', aisrx: 'App-AIS-RX',
    aprs: 'App-APRS', atisdscrx: 'App-ATIS-DSC-RX', atisrx: 'App-ATIS-RX', badapple: 'App-Bad-Apple',
    beacon: 'Beacon', beam: 'App-Beam', breakout: 'App-Breakout', broadcastfm: 'FM-broadcast-radio-receiver',
    broadcastradio: 'App-Broadcast-Radio', channelbook: 'App-ChannelBook', cwdecode: 'App-CW-Decode',
    cwkeyer: 'App-CW-Keyer', cwmem: 'App-CW-Mem', cwmemedit: 'App-CW-Mem-Edit',
    cwqsoauto: 'App-CW-QSO-Auto', cwtrainer: 'App-CW-Trainer', cwusb: 'App-CW-USB', cube3d: 'App-Cube3D',
    debug: 'App-Debug', epirb406: 'App-EPIRB-406', flashmap: 'App-Flash-Map', foxhunt: 'Fox-Hunt',
    geonav: 'App-GeoNav', gpsinfo: 'App-GPS-Info', gpsmap: 'App-GPS-Map',
    hellmaze: 'App-Hell-Maze',
    hfrtty: 'App-HF-RTTY', kissbt: 'App-KISS-BT',
    kisstnc: 'App-KISS-TNC', minesweeper: 'App-Minesweeper', plasma: 'App-Plasma',
    pocsagrx: 'App-POCSAG-RX', qrmap: 'App-QR-Map', rapidroll: 'App-Rapid-Roll', resistor: 'App-Resistor',
    rflog: 'App-RF-Log', scan406: 'App-Scan-406', sigfinder: 'App-Sig-Finder', snake: 'App-Snake',
    sokoban: 'App-Sokoban', sonde: 'App-Sonde', sondem10: 'App-Sonde-M10',
    sondem20: 'App-Sonde-M20', sondemrz: 'App-Sonde-MRZ', sonders41: 'App-Sonde-RS41',
    spaceimpact: 'App-Space-Impact', spectrum: 'Spectrum-analyzer', spectrum3d: 'App-Spectrum3D',
    sstv: 'App-SSTV', systeminfo: 'App-SystemInfo', tetris: 'App-Tetris', tonecall: 'App-ToneCall'
  };

  function appManualURL(id, repo = REPO) {
    const page = APP_MANUALS[id];
    if (!page) return '';
    return /^https:/.test(page) ? page : `https://github.com/${repo}/wiki/${page}`;
  }

  const APP_ACTION_ICONS = {
    install: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    update: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v6h-6"/>',
    delete: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>'
  };
  const APP_ICONS = {
    acarsrx: '<path d="M12 3v16m0-11 7 5v1.5l-7-2.5m0-4-7 5v1.5l7-2.5m-3 8.5 3-1.5 3 1.5"/>',
    afscope: '<rect x="3" y="4" width="18" height="13" rx="1.5"/><path d="M5.5 10.5c1.1-3.2 2.3-3.2 3.4 0s2.3 3.2 3.4 0 2.3-3.2 3.4 0 1.7 2.4 2.8 1.6M8 21h8M12 17v4"/>',
    afspectro: '<path d="M3 10.5c1.5 0 2-5.5 3.5-5.5s1.6 4 3 4 1.7-6 3.2-6 1.8 6 3.3 6S18.5 8 21 8M3 14h18M3 17h6.5m3 0H21M3 20h3.5m3 0h4m3 0H21"/>',
    aircopy: '<rect x="3" y="6" width="6" height="13" rx="1.2"/><path d="M5 6V3.5M5 9h2M6 16h.1"/><rect x="15" y="6" width="6" height="13" rx="1.2"/><path d="M19 6V3.5M17 9h2M18 16h.1M10.5 9h3m-1.2-1.2L13.5 9l-1.2 1.2M13.5 15h-3m1.2-1.2L10.5 15l1.2 1.2"/>',
    aisrx: '<path d="M9 18 12 9l3 9-3-1.6zM12 9V3.5M8.7 4.5a4.5 4.5 0 0 0 0 6M15.3 4.5a4.5 4.5 0 0 1 0 6M3 21.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>',
    aprs: '<path d="M8 20v-8m-3 8h6m-5-4 2-4 2 4M3.5 12a4.8 4.8 0 0 1 9 0M17.5 4v16m-3-13 3-3 3 3m0 10-3 3-3-3"/>',
    aprsdigi: '<path d="M8 20v-8m-3 8h6m-5-4 2-4 2 4M3.5 12a4.8 4.8 0 0 1 9 0M15 14V4m-2 2.5 2-2.5 2 2.5M19.5 4v10m-2-2.5 2 2.5 2-2.5"/>',
    aprsedit: '<path d="M8 20v-8m-3 8h6m-5-4 2-4 2 4M3.5 12a4.8 4.8 0 0 1 9 0M19.5 4 21 5.5l-5 5-2 .5.5-2zM14 14h7"/>',
    aprsrx: '<path d="M8 20v-8m-3 8h6m-5-4 2-4 2 4M3.5 12a4.8 4.8 0 0 1 9 0M17.5 4v10m-3-3 3 3 3-3"/>',
    aprstx: '<path d="M8 20v-8m-3 8h6m-5-4 2-4 2 4M3.5 12a4.8 4.8 0 0 1 9 0M17.5 14V4m-3 3 3-3 3 3"/>',
    atisdscrx: '<circle cx="9" cy="15" r="6"/><circle cx="9" cy="15" r="2.6"/><path d="M10.8 13.2l2.4-2.4M7.2 13.2 4.8 10.8M7.2 16.8l-2.4 2.4M10.8 16.8l2.4 2.4M16 4.5a3.5 3.5 0 0 1 3.5 3.5M16 1.5a6.5 6.5 0 0 1 6.5 6.5"/><circle cx="16" cy="8" r="1.1" fill="currentColor" stroke="none"/>',
    atisrx: '<path d="M3 13.5h18l-2.5 4.5h-13zM7.5 13.5v-4h6l2.5 4M10.5 9.5V4.5M13.5 3.5a3.5 3.5 0 0 1 0 4M16 2a6.5 6.5 0 0 1 0 7M3 21.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0"/>',
    badapple: '<path d="M12 7.5c-1.4-1.2-3.4-1.6-5-.8-2.4 1.2-3.2 4.3-2.4 7.3.8 3.2 3 6.5 5.4 6.5.8 0 1.3-.4 2-.4s1.2.4 2 .4c2.4 0 4.6-3.3 5.4-6.5.8-3 0-6.1-2.4-7.3-1.6-.8-3.6-.4-5 .8zM12 7.5c0-2 .6-3.5 2-4.5"/><path d="M12.8 5.2c1.6-1.6 3.7-1.8 5.2-1.2-.6 1.6-2.4 2.8-5.2 1.2z" fill="currentColor" stroke="none"/>',
    beacon: '<path d="M12 20V10m-4 10h8m-6-4 2-6 2 6M8.2 9a5.2 5.2 0 0 1 7.6 0M5.5 6.5a9 9 0 0 1 13 0"/><circle cx="12" cy="7.5" r="1.2"/>',
    beam: '<rect x="3.5" y="6" width="5" height="12" rx="1.2"/><rect x="15.5" y="6" width="5" height="12" rx="1.2"/><path d="M5 9h2m10 0h2M10 10h4m-2-2 2 2-2 2m2 2h-4m2 2-2-2 2-2"/>',
    breakout: '<rect x="3" y="4" width="4.5" height="3" rx=".4"/><rect x="9.75" y="4" width="4.5" height="3" rx=".4"/><rect x="16.5" y="4" width="4.5" height="3" rx=".4"/><rect x="6.4" y="9" width="4.5" height="3" rx=".4"/><rect x="13.1" y="9" width="4.5" height="3" rx=".4"/><circle cx="12" cy="15" r="1.2"/><path d="M7.5 20h9v-2h-9z"/>',
    broadcastfm: '<rect x="3.5" y="7.5" width="17" height="11.5" rx="2"/><path d="m7 7.5 9-4M7 11h7m-7 3h5"/><circle cx="17" cy="13" r="2.2"/><path d="M17 16.5v.1"/>',
    broadcastradio: '<rect x="3.5" y="9" width="17" height="11" rx="2"/><path d="m7 9 8-4.5M7 12.5h6m-6 3h4"/><circle cx="16.5" cy="14.5" r="2.2"/><path d="M17.6 2.6a3.4 3.4 0 0 1 2.6 2.6M18.1.4a6 6 0 0 1 4.3 4.3"/>',
    channelbook: '<path d="M4 4.5h5.5A3 3 0 0 1 12 5.9v14a3 3 0 0 0-2.5-1.4H4zm16 0h-5.5A3 3 0 0 0 12 5.9v14a3 3 0 0 1 2.5-1.4H20zM6.5 8h3m-3 3h3m5-3h3m-3 3h3"/>',
    cwdecode: '<circle cx="4" cy="5.5" r="1"/><path d="M7 5.5h4"/><circle cx="14" cy="5.5" r="1"/><path d="M17 5.5h4M12 9v4m-2-2 2 2 2-2M5 16h14M7 19h10M9 22h6"/>',
    cwkeyer: '<path d="M3 20h18M10 20v-6M6 11.5l12 2M17.5 20v-5"/><circle cx="4.5" cy="11.2" r="1.7"/><circle cx="10" cy="14" r="1.15"/><circle cx="17.5" cy="14" r=".8"/>',
    cwmem: '<path d="M5 3.5h14a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2zM6.3 8.25h2.3m6.8 0h2.3m-7.4 4h3.4"/><circle cx="12" cy="8.25" r="1" fill="currentColor" stroke="none"/><circle cx="7" cy="12.25" r="1" fill="currentColor" stroke="none"/><circle cx="17" cy="12.25" r="1" fill="currentColor" stroke="none"/>',
    cwmemedit: '<path d="M12.5 17H11l-4.5 3.5V17H5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2V9M6.3 8.25h2.3m1.7 4h2.4M19.6 11.6l2.3 2.3-7.4 7.4-3 .7.7-3zM18 13.2l2.3 2.3"/><circle cx="12" cy="8.25" r="1" fill="currentColor" stroke="none"/><circle cx="7" cy="12.25" r="1" fill="currentColor" stroke="none"/>',
    cwqsoauto: '<path d="m17 2.5 3.5 3.5-3.5 3.5M3.5 11v-1a4 4 0 0 1 4-4h13M7 21.5 3.5 18 7 14.5M20.5 13v1a4 4 0 0 1-4 4h-13M10.8 12h2.4"/><circle cx="7.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="12" r="1" fill="currentColor" stroke="none"/>',
    cwtrainer: '<path d="M4.5 13.5V11a7.5 7.5 0 0 1 15 0v2.5"/><rect x="3" y="13" width="4" height="6.5" rx="1.2"/><rect x="17" y="13" width="4" height="6.5" rx="1.2"/><circle cx="9.6" cy="16.25" r="1" fill="currentColor" stroke="none"/><path d="M12.2 16.25h3"/>',
    cwusb: '<path d="M3 20h18M10 20v-6M6 11.5l12 2M17.5 20v-5"/><circle cx="4.5" cy="11.2" r="1.7"/><circle cx="10" cy="14" r="1.15"/><circle cx="17.5" cy="14" r=".8"/><path d="M9.6 6h11M13.3 6l3.2-3.2h.4M13.3 6l3.2 3.2h1.3"/><circle cx="8.2" cy="6" r="1.45" fill="currentColor" stroke="none"/><circle cx="18" cy="2.8" r="1.1" fill="currentColor" stroke="none"/><rect x="17.8" y="8.1" width="2.2" height="2.2" rx=".15" fill="currentColor" stroke="none"/><path d="m23 6-3-2v4z" fill="currentColor" stroke="none"/>',
    cube3d: '<path d="m12 3.5 7 4v8l-7 4-7-4v-8zm0 0v8m7-4-7 4-7-4m7 4v8"/>',
    debug: '<path d="M8 9V7a4 4 0 0 1 8 0v2M6 9h12v5a6 6 0 0 1-12 0zM3 11h3m12 0h3M3 16h4m10 0h4M8 5 6 3m10 2 2-2M12 9v11"/>',
    epirb406: '<path d="M12 6V2M8.5 7.5A5.5 5.5 0 0 0 6 11m9.5-3.5A5.5 5.5 0 0 1 18 11M10 7h4l2 5v5a4 4 0 0 1-8 0v-5zM8 13h8M10 10h4M4 21c1.3-1 2.7-1 4 0s2.7 1 4 0 2.7-1 4 0 2.7 1 4 0"/>',
    flashmap: '<rect x="4" y="3" width="10" height="18" rx="1.5"/><path d="M4 8h10M4 12.5h10M4 16.5h10M17 5.5h3.5M17 10.2h2.5M17 14.5h3.5M17 18.8h2"/><path d="M6 5h6v1.4H6zM6 14.1h6v.9H6z" fill="currentColor" stroke="none"/>',
    foxhunt: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v3m0 13v3m-9.5-9.5h3m13 0h3m-7-2.5L18 6l-3.5 3.5z"/>',
    geonav: '<circle cx="12" cy="12" r="8.5"/><path d="M12 18.5v2m-8.5-8.5h2m13 0h2M17 7l-3.6 6.4L7 17l3.6-6.4z"/><path d="M12 3.6l1.4 2.4h-2.8zM17 7l-3.6 6.4-2.8-2.8z" fill="currentColor" stroke="none"/>',
    gpsinfo: '<rect x="10" y="5.5" width="4" height="4" rx=".6"/><rect x="3.5" y="5.7" width="5" height="3.6" rx=".4"/><rect x="15.5" y="5.7" width="5" height="3.6" rx=".4"/><path d="M6 5.7v3.6M18 5.7v3.6M8.5 7.5H10M14 7.5h1.5M12 9.5v1.3M10 12.1a2.2 2.2 0 0 0 4 0zM8 16.5a5.5 5.5 0 0 0 8 0M5.5 19.2a9 9 0 0 0 13 0"/>',
    gpsmap: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v5"/><path d="M18 9.5a3 3 0 0 0-3 3c0 2.1 3 5 3 5s3-2.9 3-5a3 3 0 0 0-3-3z"/><circle cx="18" cy="12.5" r=".8" fill="currentColor" stroke="none"/>',
    hellmaze: '<path d="M4 16V4h16M20 8v12H4M8 4v8m4-4h8m-8 0v8m-4 0h8m0-4v8"/>',
    hf: '<path d="M2.5 6.5c5.2-3.8 13.8-3.8 19 0M2.5 20.5c5.2-2 13.8-2 19 0M4.8 19.5v-6m-2-2.2 2 2.2 2-2.2M9 13.3l3.3-7.4 4.9 11.6m-3.1-1 3.1 1 1-3.1"/>',
    hfrtty: '<path d="M3 4h18M3 8h12M3 20h3.3c1 0 1-8 1.9-8s.9 8 1.9 8h3.8c1 0 1-8 1.9-8s.9 8 1.9 8H21"/>',
    kissbt: '<rect x="3" y="8" width="7" height="13" rx="1.3"/><path d="M5 8V3M5 12h3M5 14.5h3M14 8.5l6.5 6.5-3.2 3V5.5l3.2 3L14 15"/>',
    kisstnc: '<rect x="3" y="8" width="7" height="13" rx="1.3"/><path d="M5 8V3M5 12h3M5 14.5h3M10 17h2.5a1.5 1.5 0 0 0 1.5-1.5v-3A1.5 1.5 0 0 1 15.5 11"/><rect x="15.5" y="4" width="6" height="12" rx="1.3"/><path d="M17.8 14h1.4"/>',
    minesweeper: '<path d="M4.5 4.5h15v15h-15zm5 0v15m5-15v15m-10-10h15m-15 5h15"/><circle cx="12" cy="12" r="1.65"/><path d="M12 8.8v1m0 4.4v1m-3.2-3.2h1m4.4 0h1"/>',
    plasma: '<path d="M3 7c2.2-3 4.5-3 6.7 0s4.5 3 6.7 0S20 5 21 6M3 12c2.2-3 4.5-3 6.7 0s4.5 3 6.7 0S20 10 21 11M3 17c2.2-3 4.5-3 6.7 0s4.5 3 6.7 0S20 15 21 16"/>',
    pmr446: '<rect x="3" y="8" width="8" height="13" rx="1.4"/><path d="M5.3 8V3M5.5 11.5h3M5.5 14h3M5.5 17.8h.1M8.5 17.8h.1M13.5 13.5V5A1.5 1.5 0 0 1 15 3.5h5A1.5 1.5 0 0 1 21.5 5v4a1.5 1.5 0 0 1-1.5 1.5h-3.5zM16 7h3"/>',
    pocsagrx: '<rect x="3.5" y="9" width="17" height="11.5" rx="2"/><rect x="6.5" y="11.5" width="11" height="4" rx=".6"/><path d="M7 18h2.5m2 0h2.5M17 18h.1M8.8 6.2a4.6 4.6 0 0 1 6.4 0M6.3 3.6a8.2 8.2 0 0 1 11.4 0"/>',
    qrmap: '<path d="M3 8V4.2C3 3.5 3.5 3 4.2 3H8m8 0h3.8c.7 0 1.2.5 1.2 1.2V8m0 8v3.8c0 .7-.5 1.2-1.2 1.2H16m-8 0H4.2C3.5 21 3 20.5 3 19.8V16"/><path d="M12 6.5a4 4 0 0 1 4 4c0 2.9-4 6.5-4 6.5s-4-3.6-4-6.5a4 4 0 0 1 4-4z"/><circle cx="12" cy="10.5" r="1.3" fill="currentColor" stroke="none"/>',
    rapidroll: '<circle cx="12" cy="5.5" r="2.2"/><path d="M3.5 10.5h7m3 4h7m-13 4h8M10 9l2 2 2-2"/>',
    resistor: '<path d="M1.5 12h2m17 0h2"/><path d="M3.5 10A2.5 2.5 0 0 1 6 7.5h1.5L9 9h6l1.5-1.5H18a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-2.5 2.5h-1.5L15 15H9l-1.5 1.5H6A2.5 2.5 0 0 1 3.5 14z"/><path d="M6.5 7.5v9m4-7.5v6m2.5-6v6m4.5-7.5v9"/>',
    rflog: '<rect x="3.5" y="3.5" width="11" height="17" rx="1.5"/><path d="M6.5 8h5M6.5 12h5M6.5 16h3M18 4v7m-2.3-4.7L18 4l2.3 2.3M18 13v7m-2.3-2.3L18 20l2.3-2.3"/>',
    scan406: '<circle cx="12" cy="12" r="8.5"/><path d="M12 12l6.3-3.6M12 3.5v2M3.5 12h2M12 18.5v2M18.5 12h2M8.2 15.8a5.4 5.4 0 0 1 0-7.6"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="17.3" cy="9" r=".9" fill="currentColor" stroke="none"/>',
    sigfinder: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v2m0 13v2m-8.5-8.5h2m13 0h2M12 5l2 7-2 7-2-7z"/><path d="m12 5 2 7h-4z" fill="currentColor" stroke="none"/>',
    snake: '<path d="M5 17h5a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2h3"/><circle cx="18.3" cy="8" r="1.9"/><circle cx="18.8" cy="7.5" r=".3" fill="currentColor" stroke="none"/><path d="M5 17l-1.5-1.5M5 17l-1.5 1.5"/>',
    sokoban: '<circle cx="6.8" cy="5.9" r="1.8"/><path d="M6.3 8.2 5 14l-2 5.5M5 14l2.6 5.5M6 10.5l4.5 1.3"/><rect x="10.5" y="9.5" width="10" height="10" rx=".8"/><rect x="13.25" y="12.25" width="4.5" height="4.5" rx=".4"/>',
    sonde: '<path d="M12 2.5A4.5 4.5 0 0 1 16.5 7c0 2.7-2.6 4.6-4.5 5.5-1.9-.9-4.5-2.8-4.5-5.5A4.5 4.5 0 0 1 12 2.5zm0 10v4"/><rect x="10" y="16.5" width="4" height="4" rx=".5"/><path d="M16.5 16a3 3 0 0 1 0 5M19 14.5a6 6 0 0 1 0 8M7.5 16a3 3 0 0 0 0 5M5 14.5a6 6 0 0 0 0 8"/>',
    sondem10: '<path d="M12 2.5A4.5 4.5 0 0 1 16.5 7c0 2.7-2.6 4.6-4.5 5.5-1.9-.9-4.5-2.8-4.5-5.5A4.5 4.5 0 0 1 12 2.5zm0 10v4"/><rect x="10" y="16.5" width="4" height="4" rx=".5"/><path d="M16.5 16a3 3 0 0 1 0 5M19 14.5a6 6 0 0 1 0 8M7.5 16a3 3 0 0 0 0 5M5 14.5a6 6 0 0 0 0 8"/>',
    sondem20: '<path d="M12 2.5A4.5 4.5 0 0 1 16.5 7c0 2.7-2.6 4.6-4.5 5.5-1.9-.9-4.5-2.8-4.5-5.5A4.5 4.5 0 0 1 12 2.5zm0 10v4"/><rect x="10" y="16.5" width="4" height="4" rx=".5"/><path d="M16.5 16a3 3 0 0 1 0 5M19 14.5a6 6 0 0 1 0 8M7.5 16a3 3 0 0 0 0 5M5 14.5a6 6 0 0 0 0 8"/>',
    sondemrz: '<path d="M12 2.5A4.5 4.5 0 0 1 16.5 7c0 2.7-2.6 4.6-4.5 5.5-1.9-.9-4.5-2.8-4.5-5.5A4.5 4.5 0 0 1 12 2.5zm0 10v4"/><rect x="10" y="16.5" width="4" height="4" rx=".5"/><path d="M16.5 16a3 3 0 0 1 0 5M19 14.5a6 6 0 0 1 0 8M7.5 16a3 3 0 0 0 0 5M5 14.5a6 6 0 0 0 0 8"/>',
    sonders41: '<path d="M12 2.5A4.5 4.5 0 0 1 16.5 7c0 2.7-2.6 4.6-4.5 5.5-1.9-.9-4.5-2.8-4.5-5.5A4.5 4.5 0 0 1 12 2.5zm0 10v4"/><rect x="10" y="16.5" width="4" height="4" rx=".5"/><path d="M16.5 16a3 3 0 0 1 0 5M19 14.5a6 6 0 0 1 0 8M7.5 16a3 3 0 0 0 0 5M5 14.5a6 6 0 0 0 0 8"/>',
    spaceimpact: '<path d="M3.5 12 9 8.2l7 .8 4.5 3-4.5 3-7 .8zM9 8.2 7 5.5m2 10.3L7 18.5M16 9v6"/><path d="M2.5 8h2m-2 8h2"/>',
    spectrum: '<path d="M3 17h18M4 14l3-3 3 2 4-7 3 5 3-2"/><path d="M6 20v-3m4 3v-3m4 3v-3m4 3v-3"/>',
    spectrum3d: '<path d="m4 18 5 2 11-5-5-2zM6 16V9m3 8V6m3 9V4m3 10V8m3 7v-5M4 18l5 2m0 0 11-5"/>',
    sstv: '<rect x="3.5" y="7" width="17" height="12" rx="2"/><path d="m8 7-3-4m11 4 3-4M7 16l3-3 2.5 2 2.5-3 2 2.5M8 21h8"/><circle cx="16.5" cy="10.5" r="1"/>',
    systeminfo: '<rect x="7" y="7" width="10" height="10" rx="1.2"/><rect x="10" y="10" width="4" height="4" rx=".5"/><path d="M9 3v4m3-4v4m3-4v4M9 17v4m3-4v4m3-4v4M3 9h4m-4 3h4m-4 3h4m10-6h4m-4 3h4m-4 3h4"/>',
    tetris: '<path d="M5 5h4v4H5zm4 0h4v4H9zm0 4h4v4H9zm4 4h4v4h-4zm4 0h4v4h-4zm-4 4h4v4h-4z"/>',
    tonecall: '<rect x="3.5" y="4" width="9" height="16" rx="1.5"/><path d="M6 7h4M6 17h4M15 8.5c2 1.8 2 5.2 0 7M18 5.5c4 3.5 4 9.5 0 13"/><circle cx="8" cy="12" r="1.5"/>'
  };
  // Card screenshots: the raw LCD of each app (js/app-screens.js, made by
  // App/apps/app_screenshot.py --catalog in the firmware repository), drawn in
  // a canvas in the Live Viewer colors. No image file to load: UV Studio also
  // runs from file://, where the browser refuses images used as CSS masks.
  const APP_SCREEN_BYTES = 1024;
  const APP_SCREENSHOTS_PREFERENCE = 'uvstudio.appCatalogScreens';
  const appScreenFrames = new Map();

  function appCatalogId(filename) {
    const id = String(filename).replace(/\.app$/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    // DSC RX was previously shipped as ATIS DSC RX. Keep one catalog identity
    // so the renamed package updates an installed legacy copy in place.
    if (id === 'dscrx') return 'atisdscrx';
    // broadcastradio.app is "FM/AM Radio" on the radio.
    return id === 'fmamradio' ? 'broadcastradio' : id;
  }

  function appIconSVG(id) {
    return APP_ICONS[String(id)] || '';
  }

  function appScreenFrame(id) {
    const key = String(id);
    if (appScreenFrames.has(key)) return appScreenFrames.get(key);
    const screens = typeof globalThis !== 'undefined' ? globalThis.UVStudioAppScreens : null;
    if (!screens || !Object.prototype.hasOwnProperty.call(screens, key) || typeof atob !== 'function') return null;
    const binary = atob(screens[key]);
    if (binary.length !== APP_SCREEN_BYTES) return null;
    const frame = new Uint8Array(APP_SCREEN_BYTES);
    for (let i = 0; i < APP_SCREEN_BYTES; i++) frame[i] = binary.charCodeAt(i);
    appScreenFrames.set(key, frame);
    return frame;
  }

  // The Live Viewer's pixel view with its LCD effect (k5viewer.js drawFrame
  // at pixel size 7): each LCD pixel is a 6 x 7 cell, as the glass has taller
  // than wide pixels, drawn 5 x 6 so a one-pixel gap shows between them, lit
  // in the ink color, unlit at 5 % of it. 768 x 448: 384 CSS px on a 2x display.
  const APP_SCREEN_CELL_W = 6;
  const APP_SCREEN_CELL_H = 7;
  const APP_SCREEN_WIDTH = 128 * APP_SCREEN_CELL_W;
  const APP_SCREEN_HEIGHT = 64 * APP_SCREEN_CELL_H;
  const APP_SCREEN_UNLIT = 0.05;

  function mixColor(paper, ink, ratio) {
    const rgb = hex => {
      const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex).trim());
      return match ? match.slice(1).map(part => parseInt(part, 16)) : null;
    };
    const from = rgb(paper);
    const to = rgb(ink);
    if (!from || !to) return paper;
    return `rgb(${from.map((value, i) => Math.round(value + (to[i] - value) * ratio)).join(', ')})`;
  }

  // Bit b of byte x of page p is the pixel (x, 8p + b), page 0 the status line.
  function paintAppScreen(canvas, frame, ink, paper) {
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = paper;
    context.fillRect(0, 0, APP_SCREEN_WIDTH, APP_SCREEN_HEIGHT);
    [[false, mixColor(paper, ink, APP_SCREEN_UNLIT)], [true, ink]].forEach(([lit, color]) => {
      context.fillStyle = color;
      context.beginPath();
      for (let y = 0; y < 64; y++) {
        const page = (y >> 3) * 128;
        const bit = 1 << (y & 7);
        for (let x = 0; x < 128; x++) {
          if (((frame[page + x] & bit) !== 0) === lit) {
            context.rect(x * APP_SCREEN_CELL_W, y * APP_SCREEN_CELL_H, APP_SCREEN_CELL_W - 1, APP_SCREEN_CELL_H - 1);
          }
        }
      }
      context.fill();
    });
  }

  // `sizers` are every label an action button can show in the current
  // language, stacked invisibly under the real one: all buttons then share the
  // width of the longest label, so the action column is identical on every card.
  function setCatalogActionContent(button, icon, label, sizers = []) {
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${APP_ACTION_ICONS[icon] || ''}</svg>`;
    const labels = document.createElement('span');
    labels.className = 'app-catalog-action-label';
    const text = document.createElement('span');
    text.textContent = label;
    labels.appendChild(text);
    sizers.forEach(value => {
      const sizer = document.createElement('span');
      sizer.className = 'app-catalog-action-sizer';
      sizer.setAttribute('aria-hidden', 'true');
      sizer.textContent = value;
      labels.appendChild(sizer);
    });
    button.appendChild(labels);
  }

  // Apps listed in APP_DETAILS are by DEFAULT_APP_AUTHOR unless stated here;
  // unknown apps get no author rather than a guessed one.
  const DEFAULT_APP_AUTHOR = 'armel';
  const APP_AUTHORS = {
    atisdscrx:   'jdenoy',
    broadcastradio: 'jdenoy',
    cwmem:       'jdenoy',
    cwmemedit:   'jdenoy',
    cwqsoauto:   'lemiller-dev',
    cwtrainer:   'lemiller-dev',
    cwusb:       'jdenoy',
    epirb406:    'jdenoy',
    hellmaze:    'jdenoy',
    hf:          'jdenoy',
    hfrtty:      'jdenoy',
    kissbt:      'jdenoy',
    kisstnc:     'jdenoy',
    minesweeper: 'Sarijen',
    pmr446:      'jdenoy',
    qrmap:       'jdenoy',
    scan406:     'jdenoy',
    sigfinder:   'jdenoy',
    snake:       'mrkusypl',
    sokoban:     'BI8SYN',
    sondem20:    'laurentneg',
    tonecall:    'jdenoy'
  };

  // Ids taken by the official apps, released or coming: a community app
  // cannot use one (app-submit.js).
  function isOfficialApp(id) {
    return Object.prototype.hasOwnProperty.call(APP_DETAILS, String(id));
  }

  // Community apps: shared by their authors through the fusion-community
  // repository and published there by its maintainers (apps.json, format 1).
  const COMMUNITY_REPO = 'armel/fusion-community';
  const COMMUNITY_ROOT = `https://raw.githubusercontent.com/${COMMUNITY_REPO}/main`;
  const COMMUNITY_MANIFEST_URL = `${COMMUNITY_ROOT}/apps.json`;
  // GitHub serves apps.json from a 5-minute cache: reading it more often
  // than once a minute would bring nothing new.
  const COMMUNITY_REFRESH_MS = 60 * 1000;
  const APP_COMMUNITY_WARNED_PREFERENCE = 'uvstudio.appCommunityWarned';
  const APP_SORT_PREFERENCE = 'uvstudio.appCatalogSort';
  // Cards shown at first in a tab, and added by "Show more".
  const CARDS_PAGE = 24;
  // Each version in apps.json names the radios it works on, by profile id, as
  // its author declares them in the submission form. The apps published before
  // the form asked name none: they are for these two.
  const COMMUNITY_FIRST_RADIOS = ['k1k5v3', 'k10pro'];
  const COMMUNITY_CATEGORIES = new Set(['radio', 'tools', 'games', 'demos']);
  const STANDARD_APP_CODE_MAX = 0x1000;
  // APP_FLAG_BIG_SLOT (app_overlay.h): the code fits a classic slot, but the
  // app keeps a record log, which only a big ("super") slot holds.
  const APP_FLAG_BIG_SLOT = 0x2000;

  function appSlotKindForCodeSize(codeSize) {
    if (!Number.isFinite(codeSize) || codeSize <= 0) return null;
    return codeSize > STANDARD_APP_CODE_MAX ? 'super' : 'standard';
  }

  // The slot kinds an app may go to, the one it prefers first: an app with
  // APP_FLAG_BIG_SLOT takes a super slot when one is free, else a standard one.
  function appSlotKindsFor(codeSize, flags = 0) {
    const kind = appSlotKindForCodeSize(codeSize);
    if (!kind) return [];
    return kind === 'standard' && (flags & APP_FLAG_BIG_SLOT) ? ['super', 'standard'] : [kind];
  }

  // K10 app pool (header version 2): the 4 KiB pages an app takes, its header
  // page included: code, assets past the header page (3840 B), record log
  // sectors (flags bits 4..7). The same count as flash.js appPoolNeeds.
  function appPoolPagesFor(metadata, sector = 0x1000) {
    if (!Number.isFinite(metadata?.codeSize) || metadata.codeSize <= 0) return null;
    const sectors = bytes => Math.ceil(Math.max(0, bytes) / sector);
    return 1 + sectors(metadata.codeSize) + sectors((metadata.assetSize || 0) - 0xF00) +
      (((metadata.flags || 0) & 0x00F0) >> 4);
  }

  // With fixed slots (a UV-K1 without the app pool), the size of the slot an
  // app takes, its preferred one first: a classic slot of 8 KiB, a big one of
  // 16 KiB (radio-profiles.js k1AppSlotRegions). Shown as the pool shows an
  // app's pages, never as a slot class.
  const FIXED_SLOT_BYTES = { standard: 0x2000, super: 0x4000 };

  function appFixedSlotKib(metadata) {
    const kind = metadata?.slotKinds?.[0] || metadata?.slotKind;
    return FIXED_SLOT_BYTES[kind] ? FIXED_SLOT_BYTES[kind] / 1024 : null;
  }

  // The pages an app takes in the pool as it is installed there: a fixed-slot
  // app (header version 1) is converted first (flash.js appConvertToPool), its
  // big-slot preference (APP_FLAG_BIG_SLOT: POCSAG RX, ACARS RX) becoming 2 log
  // sectors, which the pages must count.
  function appPoolPagesAsInstalled(metadata, sector = 0x1000) {
    if (metadata?.hdrVersion === 1 && (metadata.flags & APP_FLAG_BIG_SLOT)) {
      metadata = { ...metadata, flags: (metadata.flags & ~0x00F0) | (2 << 4) };
    }
    return appPoolPagesFor(metadata, sector);
  }

  // Install all: the official apps not on the radio yet, by name, each taken
  // while it fits in what the apps before it leave; one that does not fit is
  // passed over, so that a big app does not hold back the small ones after
  // it. inventory: { pool: { freePages, freeSlots, sectorSize } } for the
  // app pool, else { freeByKind: { standard, super } } for fixed slots.
  // { install: [app], kib, freeKib (pool only), skipped: [{ app, reason }] },
  // reason being 'space' (pages or slots) or 'pool' (an app built for the
  // pool, on fixed slots), or 'unknown' (no readable header).
  function planInstallAll(apps, metadataFor, installedIds, inventory) {
    const sorted = [...apps].sort((a, b) =>
      String(a.label || a.name).localeCompare(String(b.label || b.name), undefined,
        { sensitivity: 'base', numeric: true }));
    const pool = inventory?.pool || null;
    const sector = pool?.sectorSize || 0x1000;
    let freePages = Number(pool?.freePages || 0);
    let freeSlots = Number(pool?.freeSlots || 0);
    const freeByKind = { standard: 0, super: 0, ...(inventory?.freeByKind || {}) };
    const install = [];
    const skipped = [];
    let kib = 0;
    sorted.forEach(app => {
      if (installedIds.has(appCatalogId(app.name))) return;
      const metadata = metadataFor(app);
      if (!metadata) { skipped.push({ app, reason: 'unknown' }); return; }
      if (pool) {
        const pages = appPoolPagesAsInstalled(metadata, sector);
        if (!pages) { skipped.push({ app, reason: 'unknown' }); return; }
        if (!freeSlots || pages > freePages) { skipped.push({ app, reason: 'space' }); return; }
        freePages -= pages;
        freeSlots -= 1;
        kib += pages * sector / 1024;
        install.push(app);
        return;
      }
      if (metadata.hdrVersion === 2) { skipped.push({ app, reason: 'pool' }); return; }
      const kinds = metadata.slotKinds || (metadata.slotKind ? [metadata.slotKind] : []);
      if (!kinds.length) { skipped.push({ app, reason: 'unknown' }); return; }
      const kind = kinds.find(candidate => Number(freeByKind[candidate] || 0) > 0);
      if (!kind) { skipped.push({ app, reason: 'space' }); return; }
      freeByKind[kind] -= 1;
      kib += FIXED_SLOT_BYTES[kind] / 1024;
      install.push(app);
    });
    return { install, kib, freeKib: pool ? freePages * sector / 1024 : null, skipped };
  }

  // An app's size in flash, in KiB: in the pool, its pages (header page and
  // log sectors included); an app built for the pool (header version 2) is
  // sized so on any radio, as it only installs there. With fixed slots, the
  // size of the slot it takes.
  function appFlashKib(metadata, poolSector = 0) {
    const sector = poolSector || (metadata?.hdrVersion === 2 ? 0x1000 : 0);
    if (!sector) return appFixedSlotKib(metadata);
    const pages = appPoolPagesAsInstalled(metadata, sector);
    return pages ? pages * sector / 1024 : null;
  }

  // An app's code, in KiB, rounded up to whole 4 KiB pages: what the catalog
  // calls the app's size (a 4 KB app, a paged app of 8 or 12 KB). The header
  // page, the assets and the record log come on top (appFlashKib).
  function appCodeKib(metadata) {
    if (!Number.isFinite(metadata?.codeSize) || metadata.codeSize <= 0) return null;
    return Math.ceil(metadata.codeSize / 0x1000) * 4;
  }

  // The record log an app keeps, in KiB (0 without one): its log sectors, or,
  // for a fixed-slot app with APP_FLAG_BIG_SLOT, the 2 sectors it gets in the
  // pool (appPoolPagesAsInstalled).
  function appLogKib(metadata) {
    const flags = Number(metadata?.flags || 0);
    if (metadata?.hdrVersion === 1 && (flags & APP_FLAG_BIG_SLOT)) return 8;
    return ((flags & 0x00F0) >> 4) * 4;
  }

  // One installable version of a community entry: the entry itself, or the
  // header version 1 version it keeps for the firmwares without the app pool
  // ("legacy"). Null when malformed. An entry without "hdr" predates header
  // version 2: it is a version 1 app.
  function communityVariant(id, name, variant, hdrRequired = 0) {
    const text = value => (typeof value === 'string' ? value : '');
    const hdr = variant?.hdr === undefined ? 1 : variant.hdr;
    if (!variant || (hdr !== 1 && hdr !== 2) || (hdrRequired && hdr !== hdrRequired) || !text(variant.version) ||
        !/^[0-9a-f]{64}$/.test(text(variant.sha256)) ||
        !new RegExp(`^apps/${id}/[\\w.-]+/[A-Za-z0-9]+\\.app$`).test(text(variant.file))) return null;
    const flags = Number.isInteger(variant.flags) ? variant.flags : 0;
    return {
      name: variant.file.split('/').pop(),
      url: `${COMMUNITY_ROOT}/${variant.file}`,
      size: variant.size,
      sha256: variant.sha256,
      published: Date.parse(text(variant.published)) || 0,   // this version, not the app's first one
      radios: Array.isArray(variant.radios) ? variant.radios : COMMUNITY_FIRST_RADIOS,
      metadata: { name, version: variant.version, codeSize: variant.codeSize,
        assetSize: variant.assetSize, flags, hdrVersion: hdr,
        apiMin: Number.isInteger(variant.api) ? variant.api : 0,
        slotKind: appSlotKindForCodeSize(variant.codeSize),
        slotKinds: appSlotKindsFor(variant.codeSize, flags) }
    };
  }

  // The cards of a community manifest, entry by entry: a malformed entry is
  // left out, and an official app id is never taken over. Each card carries
  // its installable versions (variants), newest first; it shows the first one
  // until the radio is known (communityAppFor).
  function listCommunityApps(manifest) {
    const entries = manifest && manifest.format === 1 && Array.isArray(manifest.apps) ? manifest.apps : [];
    const text = value => (typeof value === 'string' ? value : '');
    return entries
      .filter(entry => entry && /^[a-z0-9]+$/.test(text(entry.id)) && !isOfficialApp(entry.id) &&
        text(entry.name) && communityVariant(entry.id, entry.name, entry))
      .map(entry => {
        const variants = [communityVariant(entry.id, entry.name, entry),
          communityVariant(entry.id, entry.name, entry.legacy, 1)].filter(Boolean);
        return {
          id: entry.id,
          ...variants[0],
          label: entry.name,
          category: COMMUNITY_CATEGORIES.has(entry.category) ? entry.category : 'other',
          description: text(entry.description),
          descriptionKey: '',   // shown as its author wrote it
          author: text(entry.author),
          source: /^https:\/\/\S+$/.test(text(entry.source)) ? entry.source : '',
          screen: text(entry.screen),
          community: true,
          variants
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }

  // The order of the cards: the last published first, a new version counting
  // as much as a new app, or by name, as both lists come (which also orders
  // the apps of a same date).
  function sortApps(apps, order, dateOf = app => app.published) {
    if (order === 'name') return apps;
    return [...apps].sort((a, b) => {
      const [dateA, dateB] = [dateOf(a), dateOf(b)];
      return dateA === dateB ? 0 : (dateB > dateA ? 1 : -1);
    });
  }

  // When this version of an official app was published (js/app-dates.js, made
  // by tools/app-dates.mjs). A version that file does not know came out after
  // it was made: Infinity, the newest. Without a version, its header not read
  // yet, the date of the newest one known, most often the right one.
  function officialAppDate(id, version) {
    const dates = typeof globalThis !== 'undefined' ? globalThis.UVStudioAppDates : null;
    if (!dates) return 0;
    const versions = dates[id] || {};
    const noon = day => Date.parse(`${day}T12:00Z`);   // the same day all around the world
    if (version) return noon(versions[String(version).replace(/^v/i, '')]) || Infinity;
    const known = Object.values(versions).map(noon);
    return known.length ? Math.max(...known) : Infinity;
  }

  // The community app as the radio takes it: its newest version that runs
  // there. With the app pool, any header version (a version 1 one is
  // converted at install), up to the pool firmware's API level; with the
  // fixed slots, header version 1 only, never converted. Null when it has
  // none for that radio. storage: null while the radio is unknown (the newest
  // version is shown), else { pool, apiLevel } (apiLevel 0: not known).
  // radio: its profile id, null while unknown.
  function communityAppFor(app, storage, radio = null) {
    const variant = app.variants.find(item => (!radio || item.radios.includes(radio)) &&
      (!storage || ((storage.pool || item.metadata.hdrVersion === 1) &&
        !(storage.apiLevel && item.metadata.apiMin > storage.apiLevel))));
    return variant ? { ...app, ...variant } : null;
  }

  // A community app's screen joins the catalog screens, by its id.
  function registerCommunityScreen(app) {
    if (!app.screen || typeof atob !== 'function') return;
    try {
      const frame = Uint8Array.from(atob(app.screen), char => char.charCodeAt(0));
      if (frame.length === APP_SCREEN_BYTES) appScreenFrames.set(app.id, frame);
    } catch (error) {
      /* Not base64: the card keeps its icon. */
    }
  }

  function appDetails(filename) {
    const id = appCatalogId(filename);
    const detail = APP_DETAILS[id] || ['other', 'Overlay app for F4HWN Fusion.'];
    return {
      id,
      category: detail[0],
      description: detail[1],
      descriptionKey: APP_DETAILS[id] ? `appDescription_${id}` : 'appDescription_other',
      author: APP_AUTHORS[id] || (APP_DETAILS[id] ? DEFAULT_APP_AUTHOR : ''),
      ...(APP_DISPLAY_NAMES[id] ? { label: APP_DISPLAY_NAMES[id] } : {})
    };
  }

  function contentsURL(path, source = K1_SOURCE) {
    const encodedPath = String(path).split('/').map(encodeURIComponent).join('/');
    return `https://api.github.com/repos/${source.repo}/contents/${encodedPath}?ref=${encodeURIComponent(source.branch)}`;
  }

  function fallbackApps(versionEntry = FALLBACK_VERSION) {
    if (versionEntry.version !== FALLBACK_VERSION.version) return [];
    return listApps(FALLBACK_APP_FILES.map(([name, size]) => ({
      type: 'file',
      name,
      size,
      download_url: `${RAW_ROOT}/${versionEntry.path}/${encodeURIComponent(name)}`
    })));
  }

  function compareVersionsDesc(a, b) {
    const pa = String(a).split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const delta = (pb[i] || 0) - (pa[i] || 0);
      if (delta) return delta;
    }
    return 0;
  }

  // The order of app versions: numbers, then an optional pre-release suffix,
  // a release coming after its pre-releases (1.0-rc1 < 1.0 = 1.0.0 < 1.0.1).
  // The same rule as flash.js appCompareVersions and the community repository's
  // check (tools/check_submission.py compare_versions), so that a version the
  // community publishes as newer shows as an update. -1, 0 or 1; null when
  // either is not a version.
  function appVersionParts(value) {
    const match = String(value || '').trim().match(/^v?(\d+(?:\.\d+)*)(?:[-_]?([a-z][0-9a-z.-]*))?$/i);
    return match ? { numbers: match[1].split('.').map(Number), suffix: (match[2] || '').toLowerCase() } : null;
  }

  function compareAppVersions(current, available) {
    const a = appVersionParts(current);
    const b = appVersionParts(available);
    if (!a || !b) return null;
    const length = Math.max(a.numbers.length, b.numbers.length);
    for (let i = 0; i < length; i++) {
      const delta = (a.numbers[i] || 0) - (b.numbers[i] || 0);
      if (delta) return Math.sign(delta);
    }
    if (a.suffix === b.suffix) return 0;
    if (!a.suffix) return 1;
    if (!b.suffix) return -1;
    return Math.sign(a.suffix.localeCompare(b.suffix, undefined, { numeric: true }));
  }

  function catalogAppState(installed, available) {
    if (!installed) return 'install';
    const comparison = compareAppVersions(installed.version, available?.version);
    return comparison !== null && comparison < 0 ? 'update' : 'current';
  }

  function parseVersionDirectory(item) {
    if (!item || item.type !== 'dir' || typeof item.name !== 'string') return null;
    const match = item.name.match(/^v(\d+(?:\.\d+){2})$/i);
    if (!match) return null;
    return {
      version: match[1],
      directory: item.name,
      path: item.path || `${APPS_PATH}/${item.name}`
    };
  }

  function listVersions(items) {
    return (Array.isArray(items) ? items : [])
      .map(parseVersionDirectory)
      .filter(Boolean)
      .sort((a, b) => compareVersionsDesc(a.version, b.version));
  }

  function displayAppName(filename) {
    return String(filename)
      .replace(/\.app$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  function byLabel(a, b) {
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  }

  function listApps(items) {
    return (Array.isArray(items) ? items : [])
      .filter(item => item && item.type === 'file' && /\.app$/i.test(item.name) && item.download_url)
      .map(item => ({
        name: item.name,
        label: displayAppName(item.name),
        size: item.size,
        url: item.download_url,
        ...appDetails(item.name)
      }))
      .sort(byLabel);
  }

  function formatByteSize(size) {
    const bytes = Number.isFinite(size) && size > 0 ? size : 0;
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
  }

  // The listing's file size counts header + code + assets; the binary is the
  // header's code_size alone, so sizes wait for the parsed header.
  function formatAppLabel(app, metadata) {
    if (!Number.isFinite(metadata?.codeSize)) return app.label;
    return `${app.label} · ${formatByteSize(metadata.codeSize)}`;
  }

  function parseAppHeader(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.byteLength < 64) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== 0x31504146) return null; // "FAP1"
    const readString = (offset, length) => {
      let value = '';
      for (let i = 0; i < length; i++) {
        const char = bytes[offset + i];
        if (!char) break;
        value += String.fromCharCode(char);
      }
      return value;
    };
    return {
      name: readString(20, 16),
      version: readString(36, 16),
      codeSize: view.getUint32(8, true),
      assetSize: view.getUint16(60, true),
      flags: view.getUint16(18, true),
      hdrVersion: view.getUint16(4, true),
      slotKind: appSlotKindForCodeSize(view.getUint32(8, true)),
      slotKinds: appSlotKindsFor(view.getUint32(8, true), view.getUint16(18, true))
    };
  }

  async function readAppMetadata(app) {
    const response = await fetch(app.url, {
      cache: 'no-cache',
      headers: { Range: 'bytes=0-63' }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const header = parseAppHeader(await response.arrayBuffer());
    if (!header || !header.name || !header.version) throw new Error('Invalid app header');
    return { ...header, url: app.url, filename: app.name };
  }

  function boot() {
    const section = document.getElementById('appCatalogSection');
    const divider = document.getElementById('appCatalogOr');
    const versionSelect = document.getElementById('appCatalogVersionSelect');
    const appSelect = document.getElementById('appCatalogSelect');
    const cardsEl = document.getElementById('appCatalogCards');
    const searchEl = document.getElementById('appCatalogSearch');
    const filtersEl = document.getElementById('appCategoryFilters');
    const resultCountEl = document.getElementById('appCatalogResultCount');
    const firmwareHintEl = document.getElementById('appCatalogFirmwareHint');
    const emptyEl = document.getElementById('appCatalogEmpty');
    const fallbackNoticeEl = document.getElementById('appCatalogFallback');
    const fallbackMessageEl = document.getElementById('appCatalogFallbackMessage');
    const retryButton = document.getElementById('appCatalogRetry');
    const catalogTabEl = document.getElementById('appCatalogTab');
    const catalogTabCountEl = document.getElementById('appCatalogTabCount');
    const localBuildEl = document.getElementById('appCatalogLocalBuild');
    const localBuildButton = document.getElementById('appCatalogLocalBuildButton');
    const localBuildChangeButton = document.getElementById('appCatalogLocalBuildChange');
    const screensToggles = ['appCatalogScreensToggle', 'appCommunityScreensToggle']
      .map(id => document.getElementById(id)).filter(Boolean);
    const communityTabEl = document.getElementById('appCommunityTab');
    const communitySummaryEl = document.getElementById('appCommunitySummary');
    const communityNoneEl = document.getElementById('appCommunityNone');
    const communityNoticeEl = document.getElementById('appCommunityNotice');
    const communityHintEl = document.getElementById('appCommunityResultHint');
    const communityModal = document.getElementById('appCommunityModal');
    const communityBodyEl = document.getElementById('appCommunityBody');
    const sortSelects = ['appCatalogSort', 'appCommunitySort']
      .map(id => document.getElementById(id)).filter(Boolean);
    if (!section || !versionSelect || !appSelect) return;

    let radioId = window.UVStudioRadioProfiles?.active()?.id || null;   // the last radio detected
    let catalogSource = catalogSourceFor(radioId);
    let listingSource = catalogSource;   // the repository that answered for it
    let versions = [];
    let loaded = false;
    let loading = false;
    let fallbackActive = false;
    let appLoadSeq = 0;
    let metadataLoadSeq = 0;
    let compatibilityLoadSeq = 0;
    let requestedFirmwareVersion = '';
    let currentVersionEntry = null;
    let currentApps = [];
    let currentMetadata = new Map();
    let inventoryReady = false;
    let freeSlotsByKind = { standard: 0, super: 0 };
    let slotCapacityByKind = { standard: 0, super: 0 };
    let inventoryProfileId = '';
    let inventorySuperRegion = false;   // the radio model has super slots at all
    let inventoryPool = null;           // K10 app pool: { freePages, freeSlots, ... }
    let installedApps = new Map();
    let catalogOperationPending = false;
    let catalogProgress = null;   // { id, percent, shown, ... } while a card installs/updates
    const metadataCache = new Map();
    const preferences = window.UVStudioPreferences;
    // Screenshots are shown unless the user hid them (one choice for every card).
    let showScreens = !preferences || typeof preferences.get !== 'function' ||
      preferences.get(APP_SCREENSHOTS_PREFERENCE, '1') !== '0';
    // The newest first unless the user chose otherwise (one choice for both tabs).
    let appSort = preferences?.get?.(APP_SORT_PREFERENCE, 'recent') === 'name' ? 'name' : 'recent';
    let communityApps = [];
    let communityState = 'idle';   // then 'loaded' or 'failed'
    let communityReading = false;
    let communityReadAt = 0;       // the last successful read
    let communitySignature = '';   // what the cards show, to skip a redraw
    let communityGone = new Set();  // files found removed since the list was read
    let communityNotice = null;     // [key, ...values] above the community cards
    let communityResolve = null;
    let communityFocusOrigin = null;
    // The app storage of the radio last read, null before any: { pool }. It
    // stays through a refresh, so that the cards do not come and go meanwhile.
    let communityStorage = null;

    // The two card lists, drawn by the same code: the official apps of the
    // chosen firmware (Catalog tab) and the community's (Community tab).
    const officialView = {
      cards: cardsEl,
      search: searchEl,
      filters: filtersEl,
      resultCount: resultCountEl,
      empty: emptyEl,
      countKey: 'appManagerResultCount',
      category: 'all',
      limit: CARDS_PAGE,   // the cards shown, of those the search and the category keep
      more: document.getElementById('appCatalogMore'),
      moreCount: document.getElementById('appCatalogMoreCount'),
      apps: () => sortApps(currentApps, appSort, app => officialAppDate(app.id, appMetadata(app)?.version))
    };
    const communityView = {
      cards: document.getElementById('appCommunityCards'),
      search: document.getElementById('appCommunitySearch'),
      filters: document.getElementById('appCommunityFilters'),
      resultCount: document.getElementById('appCommunityResultCount'),
      empty: document.getElementById('appCommunityEmpty'),
      countKey: 'appCommunityResultCount',   // not sorted by firmware: no "compatible"
      category: 'all',
      limit: CARDS_PAGE,
      more: document.getElementById('appCommunityMore'),
      moreCount: document.getElementById('appCommunityMoreCount'),
      apps: () => sortApps(shownCommunityApps(), appSort)
    };
    const views = [officialView, communityView];

    function appMetadata(app) {
      return app.community ? app.metadata : currentMetadata.get(appCatalogId(app.name));
    }

    function t(key, ...values) {
      return window.uvStudioI18n ? window.uvStudioI18n.t(key, ...values) : key;
    }

    function resetSelect(select, key) {
      select.textContent = '';
      const option = document.createElement('option');
      option.value = '';
      option.disabled = true;
      option.selected = true;
      option.textContent = t(key);
      select.appendChild(option);
    }

    function hideCatalog() {
      section.hidden = true;
      if (divider) divider.hidden = true;
    }

    function showCatalog() {
      section.hidden = false;
      if (divider) divider.hidden = false;
    }

    function updateFallbackNotice() {
      if (!fallbackNoticeEl) return;
      fallbackNoticeEl.hidden = !fallbackActive;
      if (fallbackMessageEl) {
        fallbackMessageEl.textContent = t('appCatalogFallback', FALLBACK_VERSION.version);
      }
    }

    function categoryLabel(category) {
      return t({
        radio: 'appCategoryRadio',
        tools: 'appCategoryTools',
        games: 'appCategoryGames',
        demos: 'appCategoryDemos',
        other: 'appCategoryOther'
      }[category] || 'appCategoryTools');
    }

    function appMonogram(label) {
      const words = String(label).trim().split(/\s+/).filter(Boolean);
      if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
      return String(label).replace(/\s/g, '').slice(0, 2).toUpperCase();
    }

    function createAppIcon(app) {
      const icon = document.createElement('div');
      icon.className = 'app-catalog-icon';
      const graphic = appIconSVG(app.id);
      if (!graphic) {
        icon.textContent = appMonogram(app.label);
        return icon;
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      svg.innerHTML = graphic;
      icon.classList.add('has-svg');
      icon.appendChild(svg);
      return icon;
    }

    // The Live Viewer colors (k5viewer.js publishes them): pixels on glass.
    function lcdColors() {
      const style = getComputedStyle(document.documentElement);
      return {
        ink: style.getPropertyValue('--k5-lcd-fg').trim() || '#2a213f',
        paper: style.getPropertyValue('--k5-lcd-bg').trim() || '#e5e0ec'
      };
    }

    // The app's screen under the card details, in the Live Viewer colors. An
    // app without a screenshot keeps the same footprint, with its icon.
    function createAppScreen(app) {
      const screen = document.createElement('div');
      screen.className = 'app-catalog-screen';
      const frame = appScreenFrame(app.id);
      if (frame) {
        const canvas = document.createElement('canvas');
        canvas.className = 'app-catalog-screen-pixels';
        canvas.width = APP_SCREEN_WIDTH;
        canvas.height = APP_SCREEN_HEIGHT;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', t('appScreenshotAlt', app.label));
        canvas.dataset.appId = app.id;
        const colors = lcdColors();
        paintAppScreen(canvas, frame, colors.ink, colors.paper);
        screen.appendChild(canvas);
      } else {
        screen.classList.add('is-empty');
        const pixels = document.createElement('div');
        pixels.className = 'app-catalog-screen-pixels';
        const icon = createAppIcon(app);
        icon.setAttribute('aria-hidden', 'true');
        pixels.appendChild(icon);
        screen.appendChild(pixels);
      }
      return screen;
    }

    // Where a card's install / update gauge goes: just above the screenshot,
    // or at the card's bottom edge while the screenshots are hidden.
    function progressHost(card) {
      return (showScreens && card.querySelector('.app-catalog-screen')) || card;
    }

    // The gauge of the card being installed or updated, in either list.
    function catalogProgressBar() {
      for (const view of views) {
        const bar = view.cards?.querySelector('.app-catalog-progress');
        if (bar) return bar;
      }
      return null;
    }

    function applyScreensVisibility() {
      views.forEach(view => view.cards?.classList.toggle('hide-screens', !showScreens));
      const bar = catalogProgressBar();
      const card = bar && bar.closest('.app-catalog-card');
      if (card) progressHost(card).appendChild(bar);
      screensToggles.forEach(toggle => toggle.setAttribute('aria-pressed', String(showScreens)));
    }

    // The Community tab without cards says why: still reading, unreadable, or
    // nothing published yet. Search and filters wait for the first card; its
    // two shortcuts (local install, submission) are always there.
    // The community apps still published. GitHub serves apps.json from a
    // 5-minute cache that no request can bypass, so an app removed meanwhile
    // may still be listed: once its file is found gone, its card goes too.
    function listedCommunityApps() {
      return communityGone.size
        ? communityApps.filter(app => !app.variants.some(variant => communityGone.has(variant.url)))
        : communityApps;
    }

    // The community apps the radio last read can run, each as it takes it
    // (communityAppFor): on a firmware without the app pool, the header
    // version 1 ones only, never converted. All of them until a radio is read;
    // the others are counted in a notice.
    function shownCommunityApps() {
      return listedCommunityApps().map(app => communityAppFor(app, communityStorage, radioId)).filter(Boolean);
    }

    function applyCommunityState() {
      const listed = shownCommunityApps();
      const hidden = listedCommunityApps().length - listed.length;
      const undeclared = listedCommunityApps().filter(app => !communityAppFor(app, null, radioId)).length;
      // A firmware update first, when it would show more: the user can do it.
      const hiddenKey = hidden > undeclared && !communityStorage?.pool ? 'appCommunityNeedsPool'
        : (undeclared ? 'appCommunityNotDeclared' : 'appCommunityNotForRadio');
      const hasApps = listed.length > 0;
      [communityView.search?.closest('label'), communityView.filters, communitySummaryEl].forEach(element => {
        if (element) element.hidden = !hasApps;
      });
      if (communityNoneEl) {
        const key = communityState === 'failed' ? 'appCommunityUnavailable'
          : (communityState === 'loaded' ? 'appCommunityNone' : 'appCommunityLoading');
        communityNoneEl.hidden = hasApps || hidden > 0;
        communityNoneEl.dataset.i18n = key;
        communityNoneEl.textContent = t(key);
      }
      // Only the apps of this radio: said beside their number, or in the notice
      // when there is none to count.
      const hinted = hasApps && hidden > 0 && hiddenKey === 'appCommunityNotDeclared';
      if (communityHintEl) communityHintEl.textContent = hinted ? t('appCommunityResultHint') : '';
      if (communityNoticeEl) {
        const notice = communityNotice || (hidden > 0 && !hinted ? [hiddenKey] : null);
        communityNoticeEl.hidden = !notice;
        communityNoticeEl.textContent = notice ? t(...notice) : '';
        // Nothing wrong there, nothing to do either: not in the warning color.
        communityNoticeEl.classList.toggle('is-info', notice?.[0] === 'appCommunityNotDeclared');
      }
      const tabCount = document.getElementById('appCommunityTabCount');
      if (tabCount) tabCount.textContent = communityState === 'loaded' ? String(listed.length) : '—';
    }

    function publishCommunity() {
      window.dispatchEvent(new CustomEvent('uvstudio:appcommunity', {
        detail: {
          apps: shownCommunityApps().map(app => ({
            name: app.metadata.name,
            version: app.metadata.version,
            url: app.url,
            filename: app.name,
            sha256: app.sha256,
            author: app.author
          }))
        }
      }));
    }

    // Before a community install or update: an app removed from the catalog
    // within GitHub's cache delay is still listed, but its file answers 404.
    // Its card then goes, with a word, instead of a failed download.
    async function whenStillListed(app, action) {
      if (app.community) {
        let gone = false;
        try {
          gone = (await fetch(app.url, { method: 'HEAD', cache: 'no-cache' })).status === 404;
        } catch (error) {
          /* Offline: the download reports it itself. */
        }
        if (gone) {
          communityGone.add(app.url);
          communityNotice = ['appCommunityGone', app.label];
          publishCommunity();
          renderCatalogCards();
          return;
        }
      }
      action();
    }

    // Read on entering the Apps view or the Community tab, once a minute at
    // most, whatever the official catalog does: the Installed tab marks the
    // community apps on the radio and offers their updates. The cards are only
    // drawn again when the list changed.
    async function loadCommunity() {
      if (communityReading || Date.now() - communityReadAt < COMMUNITY_REFRESH_MS) return;
      communityReading = true;
      let apps = communityApps;
      let state = communityState;
      try {
        const response = await fetch(COMMUNITY_MANIFEST_URL, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        apps = listCommunityApps(await response.json());
        state = 'loaded';
        communityReadAt = Date.now();
      } catch (error) {
        // A failed read keeps the list already shown; the official catalog
        // stays usable without any.
        if (state !== 'loaded') state = 'failed';
      } finally {
        communityReading = false;
      }
      const signature = JSON.stringify(apps);
      if (state === communityState && signature === communitySignature) return;
      communityApps = apps;
      communityState = state;
      communitySignature = signature;
      communityGone = new Set();
      communityNotice = null;
      communityApps.forEach(registerCommunityScreen);
      publishCommunity();
      renderCatalogCards();
    }

    function applyCatalogFilter(view) {
      if (!view.cards) return;
      const query = String(view.search?.value || '').trim().toLocaleLowerCase();
      let found = 0;
      view.cards.querySelectorAll('.app-catalog-card').forEach(card => {
        const categoryMatches = view.category === 'all' ||
          card.dataset.category === view.category;
        const queryMatches = !query || String(card.dataset.search || '').includes(query);
        const matches = categoryMatches && queryMatches;
        if (matches) found++;
        card.hidden = !matches || found > view.limit;
      });
      if (view.resultCount) view.resultCount.textContent = t(view.countKey, found);
      if (view.empty) view.empty.hidden = found !== 0 || view.apps().length === 0;
      if (view.more) view.more.hidden = found <= view.limit;
      if (view.moreCount) view.moreCount.textContent = `${Math.min(view.limit, found)} / ${found}`;
    }

    // Another search, category or order starts again from the first cards; a
    // redraw (an install, a refreshed list) keeps those already shown.
    function restartCatalogView(view) {
      view.limit = CARDS_PAGE;
      applyCatalogFilter(view);
    }

    function showMoreCards(view) {
      const shown = view.limit;
      view.limit += CARDS_PAGE;
      applyCatalogFilter(view);
      // The keyboard goes on from the first card added, not from a button
      // now further down, or gone.
      const next = view.cards.querySelectorAll('.app-catalog-card:not([hidden])')[shown];
      if (!next) return;
      next.tabIndex = -1;
      next.focus({ preventScroll: true });
    }

    // "27 Dec", with the year when it is not this one; all of it in the tooltip.
    function createPublishedDate(published) {
      const date = new Date(published);
      const lang = window.uvStudioI18n?.lang || 'en';
      const element = document.createElement('time');
      element.className = 'app-catalog-date';
      element.dateTime = date.toISOString();
      element.textContent = date.toLocaleDateString(lang, { day: 'numeric', month: 'short',
        ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
      element.title = t('appCatalogPublished', date.toLocaleDateString(lang, { dateStyle: 'long' }));
      return element;
    }

    async function runCatalogOperation(operation, progressApp) {
      if (catalogOperationPending) return;
      catalogOperationPending = true;
      const progressId = progressApp ? appCatalogId(progressApp.name) : '';
      const installedSnapshot = progressId ? installedApps.get(progressId) : null;
      catalogProgress = progressApp ? {
        id: progressId,
        percent: 0,
        shown: 0,
        installedSnapshot: installedSnapshot ? { ...installedSnapshot } : null,
        operationDone: false,
        fillDone: false,
        holdTimer: 0
      } : null;
      renderCatalogCards();
      let succeeded = false;
      try {
        await operation();
        succeeded = true;
      } finally {
        const progress = catalogProgress;
        if (!succeeded || !progress || progress.percent !== 100) {
          catalogProgress = null;
          catalogOperationPending = false;
        } else {
          progress.operationDone = true;
          finishCatalogProgress(progress);
        }
        renderCatalogCards();
      }
    }

    function setCatalogProgressValue(bar, percent) {
      bar.setAttribute('aria-valuenow', String(Math.round(percent)));
      bar.firstElementChild.style.width = `${percent}%`;
    }

    function createCatalogProgress(percent) {
      const bar = document.createElement('div');
      bar.className = 'app-catalog-progress';
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      bar.appendChild(document.createElement('div')).className = 'app-catalog-progress-fill';
      setCatalogProgressValue(bar, percent);
      return bar;
    }

    // Apps are written in well under a second and cards are rebuilt during an
    // operation (inventory events), so the displayed value is eased here rather
    // than with a CSS transition: it survives rebuilds and always fills steadily.
    const CATALOG_PROGRESS_FILL_MS = 900;
    const CATALOG_PROGRESS_HOLD_MS = 700;

    function finishCatalogProgress(progress) {
      if (!progress.operationDone || !progress.fillDone || progress.holdTimer) return;
      progress.holdTimer = setTimeout(() => {
        if (catalogProgress !== progress) return;
        catalogProgress = null;
        catalogOperationPending = false;
        renderCatalogCards();
      }, CATALOG_PROGRESS_HOLD_MS);
    }

    function animateCatalogProgress(progress, last) {
      requestAnimationFrame(now => {
        if (catalogProgress !== progress) return;
        const step = ((now - last) / CATALOG_PROGRESS_FILL_MS) * 100;
        progress.shown = Math.min(progress.percent, progress.shown + Math.max(0, step));
        const bar = catalogProgressBar();
        if (bar) setCatalogProgressValue(bar, progress.shown);
        if (progress.shown >= 100) {
          progress.animating = false;
          progress.fillDone = true;
          finishCatalogProgress(progress);
        } else if (progress.shown < progress.percent) {
          animateCatalogProgress(progress, now);
        } else {
          progress.animating = false;
        }
      });
    }

    function updateCatalogProgress(percent) {
      const progress = catalogProgress;
      if (!progress) return;
      progress.percent = percent;
      if (progress.animating || progress.shown >= percent) return;
      progress.animating = true;
      animateCatalogProgress(progress, performance.now());
    }

    function closeCommunityModal(confirmed) {
      if (!communityModal?.classList.contains('show')) return;
      const resolve = communityResolve;
      const focusTarget = communityFocusOrigin;
      communityResolve = null;
      communityFocusOrigin = null;
      communityModal.classList.remove('show');
      communityModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (focusTarget && document.contains(focusTarget)) focusTarget.focus({ preventScroll: true });
      if (resolve) resolve(Boolean(confirmed));
    }

    // The first community install is confirmed, once: the app comes from its
    // author, not from F4HWN, as the Community tab's banner keeps saying.
    function confirmCommunityInstall(app) {
      if (preferences && typeof preferences.get === 'function' &&
          preferences.get(APP_COMMUNITY_WARNED_PREFERENCE, '0') === '1') return Promise.resolve(true);
      if (!communityModal || communityResolve) return Promise.resolve(false);
      communityFocusOrigin = document.activeElement;
      if (communityBodyEl) communityBodyEl.textContent = t('appCommunityWarningBody', app.label, app.author || '?');
      communityModal.classList.add('show');
      communityModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => document.getElementById('appCommunityCancelBtn')?.focus());
      return new Promise(resolve => { communityResolve = resolve; });
    }

    function installCatalogApp(app) {
      const option = [...appSelect.options].find(item => item.value === app.url);
      if (option) appSelect.value = app.url;
      const flash = window.UVStudioFlash;
      if (flash && typeof flash.installAppFromURL === 'function') {
        void runCatalogOperation(
          () => flash.installAppFromURL(app.url, app.name, { onProgress: updateCatalogProgress, sha256: app.sha256 }),
          app
        );
      } else if (flash && typeof flash.loadAppFromURL === 'function') {
        flash.loadAppFromURL(app.url, app.name, app.sha256);
      }
    }

    function selectCatalogApp(app) {
      if (!app.community) {
        installCatalogApp(app);
        return;
      }
      void whenStillListed(app, () => confirmCommunityInstall(app).then(confirmed => {
        if (!confirmed) return;
        if (preferences && typeof preferences.set === 'function') {
          preferences.set(APP_COMMUNITY_WARNED_PREFERENCE, '1');
        }
        installCatalogApp(app);
      }));
    }

    // Install all: the official apps of the shown firmware not on the radio
    // yet (planInstallAll), one after the other through a card's own install.
    // Nothing is erased, so it starts at once; Stop is taken between two apps
    // and an app that fails stops the run. Delete all, next to it, is the
    // Installed tab's (with its confirmation): the two make a clean reinstall,
    // the radio menu then following the alphabet.
    const installAllBtn = document.getElementById('appCatalogInstallAllBtn');
    const deleteAllBtn = document.getElementById('appCatalogDeleteAllBtn');
    const installAllText = document.getElementById('appCatalogInstallAllText');
    const installAllBar = document.getElementById('appCatalogInstallAllBar');
    let installAll = null;     // { index, total, label, percent, stop } while it runs
    let installAllNote = '';   // how the last run ended, and what it passed over

    function installAllReady() {
      return inventoryReady && currentApps.length > 0 &&
        currentApps.every(app => currentMetadata.has(appCatalogId(app.name)));
    }

    function currentInstallPlan() {
      return planInstallAll(currentApps, app => currentMetadata.get(appCatalogId(app.name)),
        new Set(installedApps.keys()),
        inventoryPool ? { pool: inventoryPool } : { freeByKind: freeSlotsByKind });
    }

    // What a plan passes over and why, in one line per reason.
    function installAllSkippedText(plan) {
      const names = reason => plan.skipped.filter(item => item.reason === reason)
        .map(item => item.app.label || item.app.name).join(', ');
      return [['space', 'appInstallAllNoRoom'], ['pool', 'appInstallAllPoolOnly'],
        ['unknown', 'appInstallAllUnreadable']]
        .map(([reason, key]) => (names(reason) ? t(key, names(reason)) : ''))
        .filter(Boolean)
        .join(' ');
    }

    function renderInstallAll() {
      if (!installAllBtn) return;
      if (installAll) {
        installAllBtn.textContent = t('appInstallAllStop');
        installAllBtn.disabled = installAll.stop;
        installAllBtn.title = '';
        if (deleteAllBtn) deleteAllBtn.disabled = true;
        // The whole run, so that it only goes forward and ends full: the apps
        // done and the one being written. The app's name and its own progress
        // are on its card; the counter keeps its width (figure spaces pad it
        // to the total's digits), so the line does not move as it counts.
        const digits = String(installAll.total).length;
        const counter = String(installAll.index + 1).padStart(digits, '\u2007');
        setInstallAllStatus(t('appInstallAllProgress', counter, installAll.total),
          ((installAll.index + installAll.percent / 100) / installAll.total) * 100);
        return;
      }
      const plan = installAllReady() ? currentInstallPlan() : null;
      installAllBtn.textContent = t('appInstallAll');
      installAllBtn.disabled = catalogOperationPending || !plan || plan.install.length === 0;
      installAllBtn.title = !inventoryReady ? t('appManagerScanBeforeInstall')
        : (!plan ? '' : (plan.install.length
          ? [t('appInstallAllHint', plan.install.length, plan.kib), installAllSkippedText(plan)].filter(Boolean).join('\n')
          : t('appInstallAllNone')));
      if (deleteAllBtn) {
        deleteAllBtn.disabled = catalogOperationPending || !inventoryReady || installedApps.size === 0;
        deleteAllBtn.title = !inventoryReady ? t('appManagerScanBeforeInstall') : '';
      }
      setInstallAllStatus(installAllNote, null);
    }

    // The line left of the buttons: its text, whole on hover when cut, and
    // while an app is written its progress in the bar (percent; null hides it).
    function setInstallAllStatus(text, percent) {
      if (installAllText) {
        if (installAllText.textContent !== text) installAllText.textContent = text;
        installAllText.title = text;
      }
      if (!installAllBar) return;
      installAllBar.hidden = percent === null;
      if (percent === null) return;
      installAllBar.setAttribute('aria-valuenow', String(Math.round(percent)));
      installAllBar.firstElementChild.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }

    async function runInstallAll() {
      if (installAll || catalogOperationPending || !installAllReady()) return;
      const flash = window.UVStudioFlash;
      if (!flash || typeof flash.installAppFromURL !== 'function') return;
      const plan = currentInstallPlan();
      if (!plan.install.length) return;
      installAll = { index: 0, total: plan.install.length, label: '', percent: 0, stop: false };
      installAllNote = '';
      catalogOperationPending = true;
      let done = 0;
      let failed = '';
      try {
        // One operation for all the apps, not one each.
        const started = await flash.withAppsInstallOperation(async operation => {
          for (const app of plan.install) {
            if (installAll.stop) break;
            Object.assign(installAll, { index: done, label: app.label || app.name, percent: 0 });
            // The card being written shows its progress, as with its own button.
            catalogProgress = { id: appCatalogId(app.name), percent: 0, shown: 0, installedSnapshot: null,
              operationDone: false, fillDone: false, holdTimer: 0 };
            const option = [...appSelect.options].find(item => item.value === app.url);
            if (option) appSelect.value = app.url;
            renderCatalogCards();
            const installed = await flash.installAppFromURL(app.url, app.name, {
              sha256: app.sha256,
              operation,
              onProgress: percent => {
                installAll.percent = percent;
                updateCatalogProgress(percent);
                renderInstallAll();
              }
            });
            if (!installed) { failed = installAll.label; break; }
            done++;
          }
        });
        if (!started) failed = plan.install[0].label || plan.install[0].name;
        // Every app written: the bar shown full a moment before the result.
        if (done === plan.install.length) {
          installAll.percent = 100;
          renderInstallAll();
          await new Promise(resolve => setTimeout(resolve, 600));
        }
      } catch (error) {
        failed = installAll.label;
      } finally {
        const total = plan.install.length;
        const stopped = !failed && done < total;
        installAll = null;
        catalogProgress = null;
        catalogOperationPending = false;
        const result = failed ? t('appInstallAllFailed', failed, done, total)
          : (stopped ? t('appInstallAllStopped', done, total) : t('appInstallAllDone', done));
        installAllNote = [result, installAllSkippedText(plan)].filter(Boolean).join(' ');
        renderCatalogCards();
      }
    }

    async function runDeleteAll() {
      const flash = window.UVStudioFlash;
      if (installAll || catalogOperationPending || !flash || typeof flash.deleteAllApps !== 'function') return;
      catalogOperationPending = true;
      installAllNote = '';
      renderCatalogCards();
      try {
        await flash.deleteAllApps();
      } finally {
        catalogOperationPending = false;
        renderCatalogCards();
      }
    }

    function renderCatalogCards() {
      views.forEach(renderCardView);
      renderInstallAll();
      if (catalogTabCountEl) catalogTabCountEl.textContent = String(currentApps.length);
      if (firmwareHintEl) firmwareHintEl.textContent = currentVersionEntry
        ? t('appManagerForFirmware', currentVersionEntry.version)
        : '';
      applyCommunityState();
    }

    function renderCardView(view) {
      if (!view.cards) return;
      const otherFilter = view.filters?.querySelector('[data-category="other"]');
      const apps = view.apps();
      // Every app shows its size in flash. In the app pool (the K10's, the
      // K1's with a firmware that has it), its pages, header page included
      // (appPoolPagesFor); with fixed slots, the size of its slot.
      const poolSector = inventoryPool?.sectorSize ||
        (inventoryProfileId === 'k10pro' ? 0x1000 : 0);
      const hasOtherApps = apps.some(app => app.category === 'other');
      if (otherFilter) otherFilter.hidden = !hasOtherApps;
      if (!hasOtherApps && view.category === 'other') {
        view.category = 'all';
        view.filters?.querySelectorAll('[data-category]').forEach(item => {
          item.classList.toggle('active', item.dataset.category === 'all');
        });
      }
      view.cards.textContent = '';
      const longestVersion = apps
        .map(app => String(appMetadata(app)?.version || '').replace(/^v/i, ''))
        .reduce((longest, version) => (version.length > longest.length ? version : longest), '0.0');
      const actionSizers = [
        t('appInstallBtn'),
        t('appDelete'),
        `${t('appUpdateShort')} → ${longestVersion}`
      ];
      apps.forEach(app => {
        const appId = appCatalogId(app.name);
        const metadata = appMetadata(app);
        const progressState = catalogProgress?.id === appId ? catalogProgress : null;
        const installed = progressState
          ? progressState.installedSnapshot
          : installedApps.get(appId);
        const state = catalogAppState(installed, metadata);
        const card = document.createElement('article');
        card.className = 'app-catalog-card';
        card.dataset.category = app.category;
        const codeKib = appCodeKib(metadata);
        const sizeText = codeKib ? `${codeKib} KB` : '';
        const flashKib = appFlashKib(metadata, poolSector);
        const logKib = appLogKib(metadata);
        card.dataset.state = state;
        const translatedDescription = t(app.descriptionKey);
        const descriptionText = translatedDescription === app.descriptionKey
          ? app.description
          : translatedDescription;
        card.dataset.search = `${app.label} ${descriptionText} ${app.description} ${app.category} ${sizeText} ${app.author ? '@' + app.author : ''}`.toLocaleLowerCase();

        const icon = createAppIcon(app);

        const content = document.createElement('div');
        content.className = 'app-catalog-content';
        const title = document.createElement('div');
        title.className = 'app-catalog-title';
        const name = document.createElement('strong');
        name.textContent = app.label;
        name.title = app.label;
        const tag = document.createElement('span');
        tag.className = 'app-catalog-tag';
        tag.textContent = categoryLabel(app.category);
        const badges = document.createElement('span');
        badges.className = 'app-catalog-badges';
        badges.appendChild(tag);
        // Its size: its code (4 KB, 8 or 12 KB for a paged app); the
        // tooltip gives what it takes in flash, header page, assets and
        // record log included. A record log gets a tag of its own.
        if (sizeText) {
          const sizeTag = document.createElement('span');
          sizeTag.className = 'app-catalog-tag app-catalog-size-tag';
          sizeTag.textContent = sizeText;
          if (flashKib) sizeTag.title = t('appSizeTagTitle', sizeText, flashKib);
          badges.appendChild(sizeTag);
        }
        if (logKib) {
          const logTag = document.createElement('span');
          logTag.className = 'app-catalog-tag app-catalog-log-tag';
          logTag.textContent = t('appLogTag', `${logKib} KB`);
          logTag.title = t('appLogTagTitle', `${logKib} KB`);
          badges.appendChild(logTag);
        }
        title.append(name, badges);
        if (installed && state === 'current') {
          const installedTag = document.createElement('span');
          installedTag.className = 'app-catalog-status';
          installedTag.textContent = t('updateCurrent');
          title.appendChild(installedTag);
        }
        const description = document.createElement('p');
        description.className = 'app-catalog-description';
        description.textContent = descriptionText;
        description.title = descriptionText;
        const meta = document.createElement('div');
        meta.className = 'app-catalog-meta';
        const version = document.createElement('span');
        version.textContent = installed?.version && metadata?.version && state === 'update'
          ? `v${installed.version.replace(/^v/i, '')} → v${metadata.version.replace(/^v/i, '')}`
          : (metadata?.version ? `v${metadata.version.replace(/^v/i, '')}` : currentVersionEntry?.version || '—');
        const size = document.createElement('span');
        size.className = 'app-catalog-size';
        const hasCode = Number.isFinite(metadata?.codeSize);
        const hasAssets = Number.isFinite(metadata?.assetSize) && metadata.assetSize > 0;
        const assets = hasAssets ? ` (+${formatByteSize(metadata.assetSize)})` : '';
        size.textContent = hasCode ? `${formatByteSize(metadata.codeSize)}${assets}` : '—';
        version.title = t('slotColVersion');
        size.title = hasCode
          ? [t('appSizeCode', formatByteSize(metadata.codeSize)),
             hasAssets ? t('appSizeAssets', formatByteSize(metadata.assetSize)) : ''
            ].filter(Boolean).join(' · ')
          : t('appColSize');
        meta.append(version, size);
        if (app.author) {
          // Official authors are GitHub logins; a community author is a free
          // nickname or callsign, so it stays plain text.
          const author = document.createElement(app.community ? 'span' : 'a');
          author.className = 'app-catalog-author';
          author.textContent = `@${app.author}`;
          author.title = t('studio_about_author');
          if (!app.community) {
            author.href = `https://github.com/${encodeURIComponent(app.author)}`;
            author.target = '_blank';
            author.rel = 'noopener noreferrer';
          }
          meta.appendChild(author);
        }
        const manualURL = app.community ? app.source : appManualURL(app.id, catalogSource.manuals || catalogSource.repo);
        if (manualURL) {
          const manual = document.createElement('a');
          manual.className = 'app-catalog-source';
          manual.href = manualURL;
          manual.target = '_blank';
          manual.rel = 'noopener noreferrer';
          manual.textContent = t('appManual');
          manual.title = manualURL;
          meta.appendChild(manual);
        }
        const published = app.community ? app.published : (metadata?.version && officialAppDate(app.id, metadata.version));
        if (published && Number.isFinite(published)) meta.appendChild(createPublishedDate(published));
        const actions = document.createElement('div');
        actions.className = 'app-catalog-actions';
        if (!installed) {
          const install = document.createElement('button');
          install.type = 'button';
          install.className = 'btn app-catalog-action app-catalog-install';
          setCatalogActionContent(install, 'install', t('appInstallBtn'), actionSizers);
          // Every kind the app may take counts; the messages name the last
          // one tried (an app that prefers a super slot falls back on standard).
          const slotKinds = metadata?.slotKinds || (metadata?.slotKind ? [metadata.slotKind] : []);
          const slotKind = slotKinds.length ? slotKinds[slotKinds.length - 1] : null;
          const freeForKind = slotKinds.reduce((sum, kind) => sum + Number(freeSlotsByKind[kind] || 0), 0);
          const capacityForKind = slotKinds.reduce((sum, kind) => sum + Number(slotCapacityByKind[kind] || 0), 0);
          // The app pool: the free space counts, and a free header page.
          const poolPages = inventoryPool ? appPoolPagesAsInstalled(metadata, inventoryPool.sectorSize) : null;
          const poolKib = pages => pages * (inventoryPool?.sectorSize || 0x1000) / 1024;
          const poolBlock = !inventoryPool ? ''
            : (poolPages === null ? t('appBadFile')
              : (inventoryPool.freeSlots === 0 ? t('appPoolNoSlot', inventoryPool.slots)
                : (poolPages > inventoryPool.freePages
                  ? t('appPoolNoSpace', poolKib(poolPages), poolKib(inventoryPool.freePages)) : '')));
          install.disabled = catalogOperationPending || !inventoryReady ||
            (inventoryPool ? Boolean(poolBlock) : (!slotKind || freeForKind === 0));
          install.title = inventoryPool && inventoryReady ? poolBlock : !inventoryReady
            ? t('appManagerScanBeforeInstall')
            : (!slotKind ? t('appBadFile')
              : (freeForKind === 0
                ? t(slotKind === 'super'
                  ? (!inventorySuperRegion ? 'appNoLargeSlots'
                    : (capacityForKind === 0 ? 'appLargeSlotsUnsupportedFirmware' : 'appNoFreeLargeSlot'))
                  : 'appManagerNoFreeSlot', `${FIXED_SLOT_BYTES.super / 1024} KB`)
                : ''));
          install.addEventListener('click', () => selectCatalogApp(app));
          actions.appendChild(install);
        } else {
          if (state === 'update') {
            const update = document.createElement('button');
            update.type = 'button';
            update.className = 'btn app-catalog-action app-catalog-update';
            const updateVersion = metadata.version.replace(/^v/i, '');
            setCatalogActionContent(update, 'update', `${t('appUpdateShort')} → ${updateVersion}`, actionSizers);
            update.title = t('appUpdateAction', updateVersion);
            update.disabled = catalogOperationPending || !inventoryReady;
            update.addEventListener('click', () => void whenStillListed(app, () => {
              const flash = window.UVStudioFlash;
              if (flash && typeof flash.updateAppFromURL === 'function') {
                void runCatalogOperation(
                  () => flash.updateAppFromURL(installed.slot, app.url, app.name,
                    { onProgress: updateCatalogProgress, sha256: app.sha256 }),
                  app
                );
              }
            }));
            actions.appendChild(update);
          }
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'btn app-catalog-action app-catalog-delete';
          setCatalogActionContent(remove, 'delete', t('appDelete'), actionSizers);
          remove.disabled = catalogOperationPending || !inventoryReady;
          remove.addEventListener('click', () => {
            const flash = window.UVStudioFlash;
            if (flash && typeof flash.deleteAppSlot === 'function') {
              void runCatalogOperation(() => flash.deleteAppSlot(installed.slot));
            }
          });
          actions.appendChild(remove);
        }
        /* The action column starts below the title: keeping it inside content
         * lets the title use the whole card width above the buttons. */
        content.append(title, description, meta, actions);
        card.append(icon, content, createAppScreen(app));
        // Same layout for every state: the gauge rides the screenshot's top
        // edge, or the card's bottom edge when the screenshots are hidden.
        if (progressState) {
          card.classList.add('is-busy');
          progressHost(card).appendChild(createCatalogProgress(progressState.shown));
        }
        view.cards.appendChild(card);
      });
      applyCatalogFilter(view);
    }

    // Developer mode: a local build folder (build/Apps) offered separately
    // from released versions, so freshly compiled apps install without a push.
    const LOCAL_VERSION = { version: 'local', directory: 'local', path: '', local: true };
    const LOCAL_DIRECTORY_DB = 'uvstudio-app-catalog';
    const LOCAL_DIRECTORY_STORE = 'directories';
    const LOCAL_DIRECTORY_KEY = 'local-build';
    let localDirectory = null;
    let localItems = [];

    function openLocalDirectoryDB() {
      if (!window.indexedDB) return Promise.resolve(null);
      return new Promise((resolve, reject) => {
        const request = window.indexedDB.open(LOCAL_DIRECTORY_DB, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(LOCAL_DIRECTORY_STORE)) {
            request.result.createObjectStore(LOCAL_DIRECTORY_STORE);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    async function localDirectoryStore(mode, operation) {
      const db = await openLocalDirectoryDB();
      if (!db) return null;
      try {
        return await new Promise((resolve, reject) => {
          const transaction = db.transaction(LOCAL_DIRECTORY_STORE, mode);
          const request = operation(transaction.objectStore(LOCAL_DIRECTORY_STORE));
          request.onsuccess = () => resolve(request.result || null);
          request.onerror = () => reject(request.error);
          transaction.onabort = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }
    }

    function restoreLocalDirectory() {
      return localDirectoryStore('readonly', store => store.get(LOCAL_DIRECTORY_KEY))
        .then(handle => { localDirectory = handle; updateLocalBuildButton(); })
        .catch(() => {});
    }

    function rememberLocalDirectory(handle) {
      return localDirectoryStore('readwrite', store => store.put(handle, LOCAL_DIRECTORY_KEY))
        .catch(() => {});
    }

    async function allowLocalDirectory(handle, requestAccess) {
      if (!handle || typeof handle.queryPermission !== 'function') return true;
      const options = { mode: 'read' };
      let permission = await handle.queryPermission(options);
      if (permission !== 'granted' && requestAccess && typeof handle.requestPermission === 'function') {
        permission = await handle.requestPermission(options);
      }
      return permission === 'granted';
    }

    function updateLocalBuildButton(active = currentVersionEntry?.local === true) {
      if (!localBuildButton) return;
      localBuildButton.textContent = t('appLocalBuild');
      localBuildButton.classList.toggle('active', active);
      if (localBuildChangeButton) localBuildChangeButton.hidden = !localDirectory;
    }

    // The embedded listing is the K1's
    const embeddedApps = (source, versionEntry) => appsFor(source.standIn || source, fallbackApps(versionEntry));

    async function fetchApps(versionEntry, allowEmbeddedFallback = true, source = listingSource) {
      if (versionEntry.local) return listApps(localItems);
      try {
        const response = await fetch(contentsURL(versionEntry.path, source), { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return appsFor(source, listApps(await response.json()));
      } catch (error) {
        const fallback = allowEmbeddedFallback ? embeddedApps(source, versionEntry) : [];
        if (fallback.length) return fallback;
        throw error;
      }
    }

    function loadAppMetadata(versionEntry, knownApps) {
      if (metadataCache.has(versionEntry.version)) return metadataCache.get(versionEntry.version);
      const request = (async () => {
        const apps = knownApps || await fetchApps(versionEntry);
        const settled = await Promise.allSettled(apps.map(readAppMetadata));
        if (settled.some(result => result.status === 'rejected')) {
          throw new Error('Incomplete app metadata');
        }
        return settled
          .filter(result => result.status === 'fulfilled')
          .map(result => result.value);
      })();
      metadataCache.set(versionEntry.version, request);
      request.catch(() => { metadataCache.delete(versionEntry.version); });
      return request;
    }

    async function publishLatestAppVersions(versionEntry, knownApps) {
      const seq = ++metadataLoadSeq;
      try {
        const metadata = await loadAppMetadata(versionEntry, knownApps);
        if (seq !== metadataLoadSeq) return;
        if (currentVersionEntry?.version === versionEntry.version) {
          currentMetadata = new Map(metadata.map(app => [appCatalogId(app.filename || app.name), app]));
          refreshAppOptionLabels();
          renderCatalogCards();
        }
        window.dispatchEvent(new CustomEvent('uvstudio:appcatalogversions', {
          detail: { firmwareVersion: versionEntry.version, apps: metadata }
        }));
      } catch (error) {
        // Update information is supplementary; keep the catalog usable.
      }
    }

    async function publishCompatibleAppVersions() {
      const requested = requestedFirmwareVersion;
      if (!requested) return;
      const seq = ++compatibilityLoadSeq;
      const versionEntry = versions.find(entry => entry.version === requested);
      if (!versionEntry) {
        window.dispatchEvent(new CustomEvent('uvstudio:appcatalogcompatibility', {
          detail: { firmwareVersion: requested, found: false, apps: [] }
        }));
        return;
      }
      try {
        const metadata = await loadAppMetadata(versionEntry);
        if (seq !== compatibilityLoadSeq || requested !== requestedFirmwareVersion) return;
        window.dispatchEvent(new CustomEvent('uvstudio:appcatalogcompatibility', {
          detail: { firmwareVersion: requested, found: true, apps: metadata }
        }));
      } catch (error) {
        // Compatibility information is supplementary; keep the radio scan usable.
      }
    }

    function refreshAppOptionLabels() {
      appSelect.querySelectorAll('option[data-app-name]').forEach(option => {
        const app = currentApps.find(item => item.name === option.dataset.appName);
        if (app) option.textContent = formatAppLabel(app, currentMetadata.get(appCatalogId(app.name)));
      });
    }

    async function loadApps(versionEntry, knownApps) {
      const seq = ++appLoadSeq;
      resetSelect(appSelect, 'app_catalog_app_placeholder');
      appSelect.disabled = true;
      const apps = knownApps === undefined ? await fetchApps(versionEntry) : knownApps;
      if (seq !== appLoadSeq) return;
      currentVersionEntry = versionEntry;
      currentApps = apps;
      currentMetadata = new Map();
      officialView.limit = CARDS_PAGE;
      apps.forEach(app => {
        const option = document.createElement('option');
        option.value = app.url;
        option.dataset.appName = app.name;
        option.textContent = formatAppLabel(app);
        appSelect.appendChild(option);
      });
      appSelect.disabled = apps.length === 0;
      renderCatalogCards();
      return apps;
    }

    async function load(force = false) {
      if (loading || (loaded && !force)) return;
      loading = true;
      const source = catalogSource;
      if (retryButton) retryButton.disabled = true;
      try {
        let initial;
        let initialApps;
        let usingFallback = false;
        let answered = source;
        try {
          ({ source: answered, versions } = await readVersions(source, async from => {
            const response = await fetch(contentsURL(APPS_PATH, from), { cache: 'no-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const list = listVersions(await response.json());
            if (!list.length) throw new Error('No app versions');
            return list;
          }));
          // The version of the radio already read, else the latest.
          initial = versions.find(entry => entry.version === requestedFirmwareVersion) || versions[0];
          initialApps = await fetchApps(initial, false, answered);
        } catch (error) {
          console.warn('The live app catalog is unavailable; using the embedded fallback.', error);
          usingFallback = true;
          versions = [{ ...FALLBACK_VERSION }];
          initial = versions[0];
          initialApps = embeddedApps(source, initial);
        }
        // Another radio was detected meanwhile: its catalog is read below.
        if (source !== catalogSource) return;
        listingSource = answered;

        resetSelect(versionSelect, 'app_catalog_version_placeholder');
        versions.forEach(entry => {
          const option = document.createElement('option');
          option.value = entry.directory;
          option.textContent = entry.version;
          versionSelect.appendChild(option);
        });
        // Changing radio must not take the developer away from the local build.
        const keepLocal = currentVersionEntry?.local === true;
        versionSelect.value = keepLocal ? '' : initial.directory;
        if (!keepLocal) await loadApps(initial, initialApps);
        fallbackActive = usingFallback;
        updateFallbackNotice();
        showCatalog();
        loaded = true;
        if (!keepLocal) void publishLatestAppVersions(initial, initialApps);
        void publishCompatibleAppVersions();
      } catch (error) {
        fallbackActive = false;
        updateFallbackNotice();
        hideCatalog();
      } finally {
        loading = false;
        if (retryButton) retryButton.disabled = false;
        if (source !== catalogSource) void load(true);
      }
    }

    // The radio detected decides the repository. A catalog already on screen
    // is replaced; otherwise the right one is read when the Apps view opens.
    function followRadio(profileId) {
      if (!profileId || profileId === radioId) return;
      radioId = profileId;
      // The community apps, and their updates in the Installed tab, follow at once.
      if (communityState === 'loaded') publishCommunity();
      renderCardView(communityView);
      applyCommunityState();
      const source = catalogSourceFor(profileId);
      if (source === catalogSource) return;
      catalogSource = source;
      listingSource = source;
      metadataCache.clear();
      ++metadataLoadSeq;        // drop what the other repository still has to answer
      ++compatibilityLoadSeq;
      ++appLoadSeq;
      if (!loaded) return;      // a load in progress starts again by itself
      loaded = false;
      if (!currentVersionEntry?.local) window.UVStudioFlash?.clearAppFromCatalog?.();
      void load(true);
    }

    // Read (again) every .app of the chosen folder; File objects are snapshots,
    // so each scan picks up the latest build.
    async function scanLocalBuild(choose) {
      if (choose || !localDirectory) {
        localDirectory = await window.showDirectoryPicker({ id: 'uvstudio-apps', mode: 'read' });
        await rememberLocalDirectory(localDirectory);
      } else if (!await allowLocalDirectory(localDirectory, true)) {
        throw new Error('Local build folder access was not granted');
      }
      updateLocalBuildButton();
      const items = [];
      for await (const entry of localDirectory.values()) {
        if (entry.kind !== 'file' || !/\.app$/i.test(entry.name)) continue;
        const file = await entry.getFile();
        items.push({ type: 'file', name: entry.name, size: file.size,
                     download_url: URL.createObjectURL(file) });
      }
      localItems.forEach(item => URL.revokeObjectURL(item.download_url));
      localItems = items;
      metadataCache.delete(LOCAL_VERSION.version);
      if (!loaded) await load();
      versionSelect.value = '';
      const flash = window.UVStudioFlash;
      if (flash && typeof flash.clearAppFromCatalog === 'function') flash.clearAppFromCatalog();
      const apps = await loadApps(LOCAL_VERSION);
      updateLocalBuildButton(true);
      showCatalog();
      if (apps) void publishLatestAppVersions(LOCAL_VERSION, apps);
    }

    if (preferences && typeof preferences.devCatalog === 'function' && preferences.devCatalog() &&
        typeof window.showDirectoryPicker === 'function' && localBuildEl && localBuildButton && localBuildChangeButton) {
      localBuildEl.hidden = false;
      localBuildButton.title = 'Rescan the selected local build folder.';
      localBuildChangeButton.title = 'Choose another local build folder.';
      const localRestore = restoreLocalDirectory();
      localBuildButton.addEventListener('click', () => {
        localRestore.then(() => scanLocalBuild(false)).catch(error => {
          if (!error || error.name !== 'AbortError') console.error('Local build folder:', error);
        });
      });
      localBuildChangeButton.addEventListener('click', () => {
        localRestore.then(() => scanLocalBuild(true)).catch(error => {
          if (!error || error.name !== 'AbortError') console.error('Local build folder:', error);
        });
      });
    }

    versionSelect.addEventListener('change', () => {
      const selected = versions.find(entry => entry.directory === versionSelect.value);
      if (!selected) return;
      updateLocalBuildButton(false);
      const flash = window.UVStudioFlash;
      if (flash && typeof flash.clearAppFromCatalog === 'function') flash.clearAppFromCatalog();
      loadApps(selected).then(apps => {
        if (apps) void publishLatestAppVersions(selected, apps);
      }).catch(() => {
        resetSelect(appSelect, 'app_catalog_app_placeholder');
        appSelect.disabled = true;
      });
    });

    views.forEach(view => {
      if (view.search) view.search.addEventListener('input', () => restartCatalogView(view));
      if (view.filters) view.filters.addEventListener('click', event => {
        const button = event.target.closest('[data-category]');
        if (!button) return;
        view.category = button.dataset.category || 'all';
        view.filters.querySelectorAll('[data-category]').forEach(item => {
          item.classList.toggle('active', item === button);
        });
        restartCatalogView(view);
      });
      view.more?.querySelector('button')?.addEventListener('click', () => showMoreCards(view));
    });
    sortSelects.forEach(select => {
      select.value = appSort;
      select.addEventListener('change', () => {
        appSort = select.value === 'name' ? 'name' : 'recent';
        preferences?.set?.(APP_SORT_PREFERENCE, appSort);
        sortSelects.forEach(other => { other.value = appSort; });
        views.forEach(view => { view.limit = CARDS_PAGE; });
        views.forEach(renderCardView);
      });
    });
    applyScreensVisibility();
    applyCommunityState();
    installAllBtn?.addEventListener('click', () => {
      if (installAll) {
        installAll.stop = true;   // taken once the app being written is done
        renderInstallAll();
        return;
      }
      void runInstallAll();
    });
    deleteAllBtn?.addEventListener('click', () => { void runDeleteAll(); });
    document.getElementById('appCommunityClose')?.addEventListener('click', () => closeCommunityModal(false));
    document.getElementById('appCommunityCancelBtn')?.addEventListener('click', () => closeCommunityModal(false));
    document.getElementById('appCommunityConfirmBtn')?.addEventListener('click', () => closeCommunityModal(true));
    if (communityModal) {
      communityModal.addEventListener('click', event => {
        if (event.target === communityModal) closeCommunityModal(false);
      });
      communityModal.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeCommunityModal(false);
      });
    }
    screensToggles.forEach(toggle => toggle.addEventListener('click', () => {
      showScreens = !showScreens;
      if (preferences && typeof preferences.set === 'function') {
        preferences.set(APP_SCREENSHOTS_PREFERENCE, showScreens ? '1' : '0');
      }
      applyScreensVisibility();
    }));
    window.addEventListener('uvstudio:lcdcolors', () => {
      const colors = lcdColors();
      views.forEach(view => view.cards?.querySelectorAll('canvas.app-catalog-screen-pixels').forEach(canvas => {
        const frame = appScreenFrame(canvas.dataset.appId);
        if (frame) paintAppScreen(canvas, frame, colors.ink, colors.paper);
      }));
    });
    // The shortcuts at the top of the Community tab open their panel, below
    // the cards, and bring it into view.
    [['appCommunityLocalBtn', 'appLocalInstall'], ['appCommunitySubmitBtn', 'appSubmit']].forEach(([buttonId, panelId]) => {
      const button = document.getElementById(buttonId);
      const panel = document.getElementById(panelId);
      if (!button || !panel) return;
      button.addEventListener('click', () => {
        panel.open = true;
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        panel.querySelector('summary')?.focus({ preventScroll: true });
      });
    });
    if (catalogTabEl) catalogTabEl.addEventListener('click', () => { void load(); });
    if (retryButton) retryButton.addEventListener('click', () => { void load(true); });
    if (communityTabEl) communityTabEl.addEventListener('click', openApps);

    appSelect.addEventListener('change', () => {
      const option = appSelect.options[appSelect.selectedIndex];
      const url = appSelect.value;
      if (!url || !option) return;
      const flash = window.UVStudioFlash;
      if (flash && typeof flash.loadAppFromURL === 'function') {
        flash.loadAppFromURL(url, option.dataset.appName || 'application.app');
      }
    });

    window.addEventListener('uvstudio:appselect', event => {
      if (event.detail && event.detail.source === 'local' && appSelect.options.length) {
        appSelect.selectedIndex = 0;
      }
    });

    window.addEventListener('uvstudio:appinventory', event => {
      inventoryReady = event.detail?.ready === true;
      freeSlotsByKind = {
        standard: Number(event.detail?.freeByKind?.standard || 0),
        super: Number(event.detail?.freeByKind?.super || 0)
      };
      slotCapacityByKind = {
        standard: Number(event.detail?.capacityByKind?.standard || 0),
        super: Number(event.detail?.capacityByKind?.super || 0)
      };
      inventoryProfileId = String(event.detail?.profileId || '');
      inventorySuperRegion = event.detail?.superRegion === true ||
        inventoryProfileId === 'k10pro';
      inventoryPool = event.detail?.pool || null;
      const apps = Array.isArray(event.detail?.apps) ? event.detail.apps : [];
      installedApps = new Map(apps
        .filter(app => app && Number.isInteger(app.slot) && app.name)
        .map(app => [appCatalogId(app.name), app]));
      const storage = { pool: Boolean(inventoryPool), apiLevel: Number(inventoryPool?.apiLevel || 0) };
      if (inventoryReady && (storage.pool !== communityStorage?.pool || storage.apiLevel !== communityStorage?.apiLevel)) {
        communityStorage = storage;
        // The Installed tab's update offers follow: the version this radio takes.
        if (communityState === 'loaded') publishCommunity();
      }
      renderCatalogCards();
    });

    window.addEventListener('uvstudio:radioprofiledetected', event => {
      followRadio(event.detail?.profile?.id);
    });

    window.addEventListener('uvstudio:appfirmwareversion', event => {
      requestedFirmwareVersion = String(event.detail?.firmwareVersion || '');
      if (loaded) {
        const matching = versions.find(entry => entry.version === requestedFirmwareVersion);
        // A radio scan must not take the developer away from the local build.
        if (matching && versionSelect.value !== matching.directory && !currentVersionEntry?.local) {
          versionSelect.value = matching.directory;
          loadApps(matching).then(apps => {
            if (apps) void publishLatestAppVersions(matching, apps);
          }).catch(() => {});
        }
        void publishCompatibleAppVersions();
      }
    });

    window.addEventListener('uvstudio:languagechange', () => {
      const selectedVersion = versionSelect.value;
      const selectedApp = appSelect.value;
      const versionPlaceholder = versionSelect.options[0];
      const appPlaceholder = appSelect.options[0];
      if (versionPlaceholder) versionPlaceholder.textContent = t('app_catalog_version_placeholder');
      if (appPlaceholder) appPlaceholder.textContent = t('app_catalog_app_placeholder');
      if (selectedVersion) versionSelect.value = selectedVersion;
      if (selectedApp) appSelect.value = selectedApp;
      updateLocalBuildButton();
      updateFallbackNotice();
      renderCatalogCards();
    });

    // The Apps view or the Community tab opens: the official catalog, read
    // once, and the community list, read again when a minute has passed.
    function openApps() {
      void load();
      void loadCommunity();
    }

    window.addEventListener('uvstudio:toolviewchange', event => {
      if (event.detail && event.detail.view === 'apps') openApps();
    });
    window.addEventListener('online', () => {
      void load(fallbackActive);
      void loadCommunity();
    });

    const paneTools = document.getElementById('pane-tools');
    const appsView = document.getElementById('apps-content');
    if (paneTools && paneTools.classList.contains('active') &&
        appsView && appsView.classList.contains('active')) {
      openApps();
    }
  }

  return {
    boot,
    appCatalogId,
    appDetails,
    appManualURL,
    appIconSVG,
    appScreenFrame,
    paintAppScreen,
    APP_SCREEN_WIDTH,
    APP_SCREEN_HEIGHT,
    isOfficialApp,
    communityAppFor,
    COMMUNITY_MANIFEST_URL,
    listCommunityApps,
    sortApps,
    officialAppDate,
    catalogAppState,
    compareAppVersions,
    compareVersionsDesc,
    catalogSourceFor,
    appsFor,
    readVersions,
    contentsURL,
    displayAppName,
    formatAppLabel,
    formatByteSize,
    fallbackApps,
    listApps,
    listVersions,
    parseAppHeader,
    appPoolPagesFor,
    appPoolPagesAsInstalled,
    planInstallAll,
    appFlashKib,
    appCodeKib,
    appLogKib,
    appSlotKindForCodeSize,
    appSlotKindsFor,
    parseVersionDirectory,
    readAppMetadata
  };
});
