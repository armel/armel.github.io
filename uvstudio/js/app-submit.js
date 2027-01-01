// "Propose an app to the community": checks a .app the way the radio's loader
// does, captures its screen from the radio while it runs, shows the card
// as the catalog will draw it, then opens a GitHub issue of the community
// repository already written: the author only clicks Create there. The issue
// is the one the repository's submission form makes, with the screen inline.
// The app itself, too large for a link, is uploaded to the Community Worker
// (worker/ of that repository); the issue names it by its SHA-256.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.UVStudioAppSubmit = api;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => api.boot());
    } else {
      api.boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUBMIT_REPO = 'armel/fusion-community';
  const NEW_ISSUE_URL = `https://github.com/${SUBMIT_REPO}/issues/new`;
  const UPLOAD_URL = 'https://uvstudio-community.armel-fauveau.workers.dev/apps';
  // What the firmwares accept, per app header version. tools/firmware.json of
  // the community repository holds the same limits for its submission check.
  // Header version 1: the fixed app slots of the firmwares up to v7.0.0, on
  // every firmware (converted for the app pool). Header version 2: the app
  // pool only, where a community app takes poolPagesMax pages of 4 KiB at most
  // (260 KiB: its header page, code, assets past the header page, record log).
  const FIRMWARE = {
    abiMajor: 1,
    linkVma: 0x20000280,
    // FLASH_RW (0x80, raw external-Flash writes: official service apps such
    // as AirCopy) is left out on purpose: a community app requiring it is
    // refused as an unknown capability.
    caps: { FM: 0x01, SYSINFO: 0x08, BEAM2: 0x10, CFG_PROXY: 0x20, SERIAL: 0x40 },
    headers: {
      1: { apiLevel: 4, codeMax: 4096, assetMax: 3840 },
      2: { apiLevel: 5, poolPagesMax: 65 }
    }
  };
  const APP_MAGIC = 0x31504146; // "FAP1"
  const APP_HDR_SIZE = 64;
  // The app format (App/apps/app_overlay.h), the same on every radio.
  const SECTOR = 0x1000;
  const OVERLAY_MAX = 0x1000;          // code copied into the overlay RAM
  const HEADER_ASSET_MAX = 0xF00;      // assets kept in the header page
  const MAP_MAX = 64;                  // pool pages past the header page
  const FLAG_COMMITTED = 0x0001;
  const FLAG_SAVE_SCREEN = 0x0008;
  const FLAG_LOG_MASK = 0x00F0;        // record log sectors (header version 2)
  const FLAG_PAGED = 0x1000;           // header version 2: a root and leaves
  const FLAG_SILENT_SERVICE = 0x4000;  // resident one-shot job: official apps only
  const FLAGS_ALLOWED = { 1: 0x0F0F, 2: 0x1FFF };
  const API_LEAVES = 5;
  const LEAF_MAGIC = 0x32564C46;       // "FLV2"
  const LEAF_DIR_SIZE = 20;
  const LEAF_SIZE = 12;
  const LEAF_MAX = 64;
  const SCREEN_SAVE_LEN = 1024;
  // The suffix is letters then digits (rc1, beta2): with punctuation in it
  // (rc.1, rc-2), the community check (check_submission.py) and
  // compareAppVersions (localeCompare) would not order versions alike.
  const VERSION = /^v?\d+(?:\.\d+)*(?:[-_]?[a-z]+\d*)?$/i;
  const SCREEN_BYTES = 1024;
  const DESCRIPTION_MAX = 140;
  const AUTHOR_PREFERENCE = 'uvstudio.submitAuthor';
  // The radios the author may have tested the app on, by profile id
  // (radio-profiles.js), with their names in the submission form: the community
  // check reads these.
  const RADIOS = { k1k5v3: 'UV-K1 / UV-K5 V3', k10pro: 'UV-K10 Pro', tk11: 'TK11' };
  const CATEGORY_LABELS = {
    Radio: 'appCategoryRadio',
    Tools: 'appCategoryTools',
    Games: 'appCategoryGames',
    Demos: 'appCategoryDemos'
  };

  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // A header string: printable ASCII up to its NUL, '' otherwise.
  function headerText(bytes, offset) {
    let text = '';
    for (let i = offset; i < offset + 16 && bytes[i]; i++) {
      if (bytes[i] < 0x20 || bytes[i] > 0x7E) return '';
      text += String.fromCharCode(bytes[i]);
    }
    return text;
  }

  // The 4 KiB pages an app takes in the app pool, its header page included
  // (app_overlay.c app_launch; flash.js appPoolNeeds).
  function poolPages(codeSize, assetSize, flags) {
    const sectors = bytes => Math.ceil(Math.max(0, bytes) / SECTOR);
    return 1 + sectors(codeSize) + sectors(assetSize - HEADER_ASSET_MAX) + ((flags & FLAG_LOG_MASK) >> 4);
  }

  // What app_leaf_open and leaf_load would refuse in the code area of a
  // paged app: null when it checks out, else the damaged part.
  function leafProblem(code, entry) {
    if (code.length < LEAF_DIR_SIZE) return 'leaf directory';
    const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const rootCrc = view.getUint32(4, true);
    const rootOff = view.getUint16(8, true);
    const rootSize = view.getUint16(10, true);
    const winOff = view.getUint16(12, true);
    const winSize = view.getUint16(14, true);
    const count = code[16];
    if (view.getUint32(0, true) !== LEAF_MAGIC || count > LEAF_MAX) return 'leaf directory';
    if (rootOff < LEAF_DIR_SIZE + count * LEAF_SIZE || rootSize < 2 || rootOff + rootSize > code.length ||
        entry > rootSize - 2 || winOff < rootSize || winOff > OVERLAY_MAX ||
        winSize > OVERLAY_MAX - winOff || ((winOff | winSize) & 3)) return 'leaf directory';
    if (crc32(code.subarray(rootOff, rootOff + rootSize)) !== rootCrc) return 'root CRC';
    for (let n = 0; n < count; n++) {
      const at = LEAF_DIR_SIZE + n * LEAF_SIZE;
      const off = view.getUint32(at, true);
      const size = view.getUint16(at + 4, true);
      // An empty leaf: the firmware refuses to load it (app_leaf_load).
      if (!size || size > winSize || off + size > code.length) return 'leaf directory';
      if (crc32(code.subarray(off, off + size)) !== view.getUint32(at + 8, true)) return 'leaf CRC';
    }
    return null;
  }

  // The hardware only the UV-K10 Pro has, as the code of an app shows it: the
  // operations of the radio_ctl service that read the GPS or switch the
  // Bluetooth on, and the address of the Si4732 on port B. It only warns the
  // author. The check of the community repository does the same
  // (tools/k10_hardware.py, which says more): change both together.
  const RADIO_CTL = 412;               // offsetof(app_api_t, radio_ctl), app_api.h
  const K10_OPERATIONS = { 8: 'GPS', 9: 'GPS', 10: 'Bluetooth' };
  const K10_HARDWARE = ['GPS', 'Si4732', 'Bluetooth'];

  // parts: the blocks of code loaded as one, the root and each leaf of a paged app.
  function k10Hardware(parts) {
    const found = new Set();
    parts.forEach(part => {
      const { operations, constants, bytesSet } = sweepCode(part);
      operations.forEach(n => { if (K10_OPERATIONS[n]) found.add(K10_OPERATIONS[n]); });
      // Its write and read addresses, or those with the acknowledge bit after them.
      if ([...constants].some(value => value >= 0x50000400 && value < 0x50000800) &&
          (bytesSet.has(0x22) || bytesSet.has(0x45)) && (bytesSet.has(0x23) || bytesSet.has(0x47))) found.add('Si4732');
    });
    return K10_HARDWARE.filter(name => found.has(name));
  }

  // One pass over a block of Thumb code, the constants followed in the
  // registers. A register holds a number; { at: n }, an unknown address plus n;
  // { service: n }, what was loaded from there; or null.
  function sweepCode(code) {
    const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const registers = new Array(16).fill(null);
    const operations = new Set();
    const constants = new Set();
    const bytesSet = new Set();
    const known = value => typeof value === 'number';
    const plus = (value, n) => (known(value) ? (value + n) >>> 0 : { at: n + (value?.at ?? 0) });
    const put = (register, value) => {
      registers[register] = value;
      if (known(value)) constants.add(value);
    };
    const load = (register, base, n) => put(register, known(base) ? null : { service: plus(base, n).at });
    const call = target => {
      if (registers[target]?.service === RADIO_CTL && known(registers[0])) operations.add(registers[0]);
    };
    const scratch = [0, 1, 2, 3, 12];   // what a called function may change
    const forget = names => names.forEach(register => { registers[register] = null; });
    for (let at = 0; at + 2 <= code.length; at += 2) {
      const op = view.getUint16(at, true);
      const [low, mid, high, byte] = [op & 7, (op >> 3) & 7, (op >> 8) & 7, op & 0xFF];
      const five = op >> 11;
      const seven = op >> 9;
      if (five === 0b00100) {                              // movs rd, #imm
        put(high, byte);
        bytesSet.add(byte);
      } else if (five === 0b00000) {                       // lsls rd, rm, #n (movs when 0)
        const n = (op >> 6) & 31;
        put(low, known(registers[mid]) ? (registers[mid] << n) >>> 0 : (n ? null : registers[mid]));
      } else if (five === 0b00110) {                       // adds rd, #imm
        put(high, plus(registers[high], byte));
      } else if (five === 0b00111) {                       // subs rd, #imm
        put(high, plus(registers[high], -byte));
      } else if (seven === 0b0001110) {                    // adds rd, rn, #imm
        put(low, plus(registers[mid], (op >> 6) & 7));
      } else if (seven === 0b0001100 || seven === 0b0101100) {   // adds rd, rn, rm; ldr rt, [rn, rm]
        let [a, b] = [registers[mid], registers[(op >> 6) & 7]];
        if (known(a)) [a, b] = [b, a];
        if (!known(b)) put(low, null);
        else if (seven === 0b0001100) put(low, plus(a, b));
        else load(low, a, b);
      } else if (five === 0b01001) {                       // ldr rd, [pc, #imm]
        const from = ((at + 4) & ~3) + byte * 4;
        put(high, from + 4 <= code.length ? view.getUint32(from, true) : null);
      } else if (five === 0b01101) {                       // ldr rt, [rn, #imm]
        load(low, registers[mid], ((op >> 6) & 31) * 4);
      } else if (op >> 8 === 0b01000110) {                 // mov rd, rm
        registers[low | ((op >> 4) & 8)] = registers[(op >> 3) & 15];
      } else if (op >> 7 === 0b010001111) {                // blx rm
        call((op >> 3) & 15);
        forget(scratch);
      } else if (op >> 7 === 0b010001110) {                // bx rm: a return, or a call in its place
        call((op >> 3) & 15);
        registers.fill(null);
      } else if (seven === 0b1011110) {                    // pop
        if (op & 0x100) registers.fill(null);
        else forget([0, 1, 2, 3, 4, 5, 6, 7].filter(n => (op >> n) & 1));
      } else if (five === 0b11110) {                       // bl, and the other 32-bit instructions
        forget(scratch);
        at += 2;
      } else if ([0b01000, 0b00001, 0b00010, 0b00011, 0b01011, 0b01111, 0b10001].includes(five) ||
                 seven === 0b0101011) {                    // a computation, or a load of another kind
        registers[low] = null;
      } else if (five === 0b10011 || five === 0b10100 || five === 0b10101) {   // ldr rd, [sp], add rd, pc or sp
        registers[high] = null;
      }
    }
    return { operations, constants, bytesSet };
  }

  // The blocks of a checked code area that are loaded as one.
  function codeParts(code, paged) {
    if (!paged) return [code];
    const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const part = (from, size) => code.subarray(from, from + size);
    return [part(view.getUint16(8, true), view.getUint16(10, true))].concat(Array.from({ length: code[16] }, (_, n) => {
      const at = LEAF_DIR_SIZE + n * LEAF_SIZE;
      return part(view.getUint32(at, true), view.getUint16(at + 4, true));
    }));
  }

  // The checks of the radio's loader (app_read_validated_header,
  // app_leaf_open), of the installer and of the community catalog.
  // { app, error }: error is [i18n key, ...values] or null.
  function checkApp(bytes, fw = FIRMWARE) {
    const refuse = (...error) => ({ app: null, error });
    if (!(bytes instanceof Uint8Array) || bytes.length < APP_HDR_SIZE) return refuse('appSubmitNotApp');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const hdr = view.getUint16(4, true);
    const limits = fw.headers[hdr];
    if (view.getUint32(0, true) !== APP_MAGIC || !limits) return refuse('appSubmitNotApp');
    const codeSize = view.getUint32(8, true);
    const entry = view.getUint16(16, true);
    const flags = view.getUint16(18, true);
    const assetSize = view.getUint16(60, true);
    const paged = hdr >= 2 && Boolean(flags & FLAG_PAGED);
    const app = {
      name: headerText(bytes, 20),
      version: headerText(bytes, 36),
      api: bytes[7],
      caps: view.getUint32(56, true),
      codeSize,
      assetSize,
      hdr,
      flags,
      pages: poolPages(codeSize, assetSize, flags)
    };
    app.id = app.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    // DSC RX is the official ATIS DSC RX, FM/AM Radio the official Broadcast
    // Radio (app-catalog.js appCatalogId).
    if (app.id === 'dscrx') app.id = 'atisdscrx';
    if (app.id === 'fmamradio') app.id = 'broadcastradio';
    const known = Object.values(fw.caps).reduce((all, bit) => all | bit, 0);
    const unknown = (app.caps & ~known) >>> 0;
    if (bytes[6] !== fw.abiMajor) return refuse('appSubmitAbi', bytes[6]);
    if (app.api < 1 || app.api > limits.apiLevel) return refuse('appSubmitTooNew', app.api, limits.apiLevel);
    if (unknown) return refuse('appSubmitCaps', unknown.toString(16).toUpperCase());
    if (flags & FLAG_SILENT_SERVICE) return refuse('appSubmitSilentService');
    const damaged = detail => refuse('appSubmitDamaged', detail);
    if (!app.version || !app.id) return damaged('name, version');
    // A version UV Studio can compare (app-catalog.js compareAppVersions),
    // or its updates would never show as such.
    if (!VERSION.test(app.version.trim())) return damaged('version');
    if (view.getUint32(52, true) !== fw.linkVma) return damaged('link address');
    if (!(flags & FLAG_COMMITTED) || (flags & ~FLAGS_ALLOWED[hdr])) return damaged('flags');
    if (paged && app.api < API_LEAVES) return damaged('API level of a paged app');
    const codeMax = limits.codeMax || (paged ? MAP_MAX * SECTOR : OVERLAY_MAX);
    if (codeSize < 2 || codeSize > codeMax) return damaged('code size');
    if ((entry & 1) || entry > codeSize - 2) return damaged('entry point');
    if (assetSize > (limits.assetMax ?? 0xFFFF)) return damaged('asset size');
    if ((flags & FLAG_SAVE_SCREEN) && (assetSize < SCREEN_SAVE_LEN || assetSize > HEADER_ASSET_MAX)) {
      return damaged('saved screen');
    }
    if (limits.poolPagesMax && app.pages > limits.poolPagesMax) {
      return refuse('appSubmitTooBig', app.pages * 4, limits.poolPagesMax * 4);
    }
    if (bytes.length !== APP_HDR_SIZE + codeSize + assetSize) return damaged('file size');
    const code = bytes.subarray(APP_HDR_SIZE, APP_HDR_SIZE + codeSize);
    if (crc32(code) !== view.getUint32(12, true)) return damaged('code CRC');
    const leaves = paged ? leafProblem(code, entry) : null;
    if (leaves) return damaged(leaves);
    if ((crc32(bytes.subarray(APP_HDR_SIZE + codeSize)) & 0xFFFF) !== view.getUint16(62, true)) return damaged('asset CRC');
    app.hardware = k10Hardware(codeParts(code, paged));
    return { app, error: null };
  }

  function base64url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // Raw deflate by the browser itself (CompressionStream, also on file://).
  async function deflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // The inline form of a file in the issue: "uvstudio-screen:1:<base64url>".
  async function encodePayload(kind, bytes, deflate = deflateRaw) {
    return `uvstudio-${kind}:1:${base64url(await deflate(bytes))}`;
  }

  function oneLine(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  // The issue the submission form would make. Its text stays in English: the
  // community repository is read by everyone.
  function buildIssue(fields, app, appId, screenPayload) {
    const section = (label, value) => `### ${label}\n\n${value}`;
    const body = [
      section('App name', app.name),
      section('Author', oneLine(fields.author)),
      section('Category', fields.category),
      section('Description', oneLine(fields.description)),
      section('Works on', Object.entries(RADIOS)
        .map(([id, label]) => `- [${fields.radios.includes(id) ? 'x' : ' '}] ${label}`).join('\n')),
      section('Firmware tested', oneLine(fields.firmware).slice(0, 40) || '_No response_'),
      section('Source code', oneLine(fields.source) || '_No response_'),
      section('Screenshot', '```text\n' + screenPayload + '\n```'),
      section('App binary', '```text\nuvstudio-upload:1:' + appId + '\n```'),
      section('Checks', [
        '- [x] I tested this app on my radio.',
        '- [x] I may distribute this app and agree to its redistribution through UV Studio.',
        '- [x] I understand that the app can be removed from the catalog at any time.'
      ].join('\n'))
    ].join('\n\n');
    return { title: `[App] ${app.name} ${app.version}`, body: `${body}\n` };
  }

  // The GitHub page opening the issue, all of it in the link: about 5 KiB at
  // most, where GitHub takes 8.
  function issueURL(issue) {
    return `${NEW_ISSUE_URL}?${new URLSearchParams({ title: issue.title, body: issue.body })}`;
  }

  // Uploads the .app; its SHA-256, by which the community check reads it back.
  // Sending the same app again is harmless: it is the same file.
  async function uploadApp(bytes) {
    const response = await fetch(UPLOAD_URL, { method: 'POST', body: bytes, signal: AbortSignal.timeout(60000) });
    const { id, error } = await response.json().catch(() => ({}));
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error(error || `HTTP ${response.status}`);
    return id;
  }

  function showUploadPage(tab, app, status, next) {
    const page = tab.document;
    const card = document.getElementById('appSubmitUploadPage').content.cloneNode(true);
    const logo = card.querySelector('.app-upload-logo');
    logo.src = new URL(logo.getAttribute('src'), document.baseURI).href;
    card.querySelector('.app-upload-status').textContent = status;
    card.querySelector('.app-upload-name').textContent = app.name + ' ' + app.version;
    card.querySelector('.app-upload-next').textContent = next;
    page.documentElement.lang = document.documentElement.lang;
    page.title = 'UV Studio · ' + status;
    page.body.classList.add('app-upload-page');
    page.body.dataset.theme = document.body.dataset.theme;
    page.head.appendChild(document.querySelector('meta[name="viewport"]').cloneNode(true));
    for (const selector of ['link[rel="icon"]', 'link[href^="css/core.css"]', 'link[href^="css/studio.css"]']) {
      const source = document.querySelector(selector);
      const link = page.createElement('link');
      link.rel = source.rel;
      link.href = source.href;
      page.head.appendChild(link);
    }
    page.body.replaceChildren(card);
  }

  function boot() {
    const form = document.getElementById('appSubmitForm');
    if (!form || form.dataset.ready) return;
    form.dataset.ready = 'true';
    const $ = id => document.getElementById(id);
    const fileInput = $('appSubmitFile');
    const fileLabel = $('appSubmitFileLabel');
    const fileName = $('appSubmitFileName');
    const appStatus = $('appSubmitAppStatus');
    const captureButton = $('appSubmitCapture');
    const screenStatus = $('appSubmitScreenStatus');
    const hardwareNote = $('appSubmitHardware');
    const author = $('appSubmitAuthor');
    const category = $('appSubmitCategory');
    const description = $('appSubmitDescription');
    const descriptionCount = $('appSubmitDescriptionCount');
    const source = $('appSubmitSource');
    const radioBoxes = Object.keys(RADIOS).map(id => [id, $(`appSubmitRadio-${id}`)]);
    let connectedRadio = null;            // the last one detected, ticked by default
    const answeredRadios = new Set();     // changed by the author, or the app was captured on it
    const previewSection = $('appSubmitPreviewSection');
    const preview = $('appSubmitPreview');
    const status = $('appSubmitStatus');
    const send = $('appSubmitSend');
    const preferences = window.UVStudioPreferences;
    const catalog = window.UVStudioAppCatalog;

    // Messages are kept as [key, ...values] to follow a language change.
    const state = {
      app: null, appMessage: null, appBytes: null, appSeq: 0,
      frame: null, screenMessage: null, screenPayload: '', screenSeq: 0,
      message: null
    };

    function t(key, ...values) {
      return window.uvStudioI18n ? window.uvStudioI18n.t(key, ...values) : key;
    }

    // Words between ** are set in bold: the step the author must not miss.
    function say(element, message, kind) {
      element.textContent = '';
      if (message) {
        t(...message).split(/\*\*(.+?)\*\*/).forEach((part, index) => {
          if (!part) return;
          if (index % 2) element.appendChild(document.createElement('strong')).textContent = part;
          else element.appendChild(document.createTextNode(part));
        });
      }
      element.dataset.kind = message ? kind : '';
    }

    function setFileName(name, label, file, emptyKey) {
      name.textContent = file ? file.name : t(emptyKey);
      if (file) name.removeAttribute('data-i18n');
      else name.setAttribute('data-i18n', emptyKey);
      name.classList.toggle('has-file', Boolean(file));
      label.classList.toggle('has-file', Boolean(file));
    }

    function lcdColors() {
      const style = getComputedStyle(document.documentElement);
      return {
        ink: style.getPropertyValue('--k5-lcd-fg').trim() || '#2a213f',
        paper: style.getPropertyValue('--k5-lcd-bg').trim() || '#e5e0ec'
      };
    }

    // The card as the catalog draws it, with the author's own words.
    function renderPreview() {
      const app = state.app;
      previewSection.hidden = !app;
      preview.textContent = '';
      if (!app) return;
      const card = document.createElement('article');
      card.className = 'app-catalog-card';
      card.dataset.category = category.value.toLowerCase();
      const icon = document.createElement('div');
      icon.className = 'app-catalog-icon';
      const words = app.name.trim().split(/\s+/);
      icon.textContent = (words.length > 1 ? words[0][0] + words[1][0] : app.name.replace(/\s/g, '').slice(0, 2)).toUpperCase();
      const content = document.createElement('div');
      content.className = 'app-catalog-content';
      const title = document.createElement('div');
      title.className = 'app-catalog-title';
      const name = document.createElement('strong');
      name.textContent = app.name;
      const tag = document.createElement('span');
      tag.className = 'app-catalog-tag';
      tag.textContent = t(CATEGORY_LABELS[category.value] || 'appCategoryTools');
      title.append(name, tag);
      const text = document.createElement('p');
      text.className = 'app-catalog-description';
      text.textContent = oneLine(description.value) || '—';
      const meta = document.createElement('div');
      meta.className = 'app-catalog-meta';
      const version = document.createElement('span');
      version.textContent = `v${app.version.replace(/^v/i, '')}`;
      const size = document.createElement('span');
      size.className = 'app-catalog-size';
      const bytes = value => (catalog && catalog.formatByteSize ? catalog.formatByteSize(value) : `${value} B`);
      size.textContent = bytes(app.codeSize) + (app.assetSize ? ` (+${bytes(app.assetSize)})` : '');
      meta.append(version, size);
      if (oneLine(author.value)) {
        const by = document.createElement('span');
        by.className = 'app-catalog-author';
        by.textContent = `@${oneLine(author.value)}`;
        meta.appendChild(by);
      }
      content.append(title, text, meta);
      const actions = document.createElement('div');
      actions.className = 'app-catalog-actions';
      const install = document.createElement('button');
      install.type = 'button';
      install.className = 'btn app-catalog-action app-catalog-install';
      install.disabled = true;
      install.textContent = t('appInstallBtn');
      actions.appendChild(install);
      const screen = document.createElement('div');
      screen.className = 'app-catalog-screen';
      const pixels = document.createElement('canvas');
      pixels.className = 'app-catalog-screen-pixels';
      if (state.frame && catalog && catalog.paintAppScreen) {
        pixels.width = catalog.APP_SCREEN_WIDTH;
        pixels.height = catalog.APP_SCREEN_HEIGHT;
        pixels.setAttribute('role', 'img');
        pixels.setAttribute('aria-label', t('appScreenshotAlt', app.name));
        const colors = lcdColors();
        catalog.paintAppScreen(pixels, state.frame, colors.ink, colors.paper);
      } else {
        screen.classList.add('is-empty');
      }
      screen.appendChild(pixels);
      card.append(icon, content, actions, screen);
      preview.appendChild(card);
    }

    const testedRadios = () => radioBoxes.filter(([, box]) => box.checked).map(([id]) => id);

    // One radio at least, whichever: no box is required by itself, so the first
    // one carries the browser's message.
    function checkRadios() {
      radioBoxes[0][1].setCustomValidity(testedRadios().length ? '' : t('appSubmitNeedRadio'));
    }

    // The radio connected is ticked by default. Another one takes its place,
    // unless its box is answered: a radio only plugged in was not tested.
    function followRadio(id) {
      if (!(id in RADIOS) || id === connectedRadio) return;
      const tick = (radio, checked) => {
        if (radio && !answeredRadios.has(radio)) $(`appSubmitRadio-${radio}`).checked = checked;
      };
      tick(connectedRadio, false);
      tick(id, true);
      connectedRadio = id;
      checkRadios();
    }

    function refresh() {
      say(appStatus, state.appMessage, state.app ? 'ok' : 'error');
      say(screenStatus, state.screenMessage || ['appSubmitScreenHint'],
        state.frame ? 'ok' : (state.screenMessage ? 'error' : 'hint'));
      say(hardwareNote, state.app?.hardware.length ? ['appSubmitHardware', state.app.hardware.join(', ')] : null, 'hint');
      say(status, state.message, state.message && !/^appSubmit(Opened|Uploading)$/.test(state.message[0]) ? 'error' : 'ok');
      descriptionCount.textContent = `${oneLine(description.value).length}/${DESCRIPTION_MAX}`;
      checkRadios();
      renderPreview();
    }

    // The community app of that name: the community check takes a newer version
    // only. Null without one, or when the catalog cannot be read: the check
    // has the last word.
    async function publishedApp(id) {
      try {
        const response = await fetch(catalog.COMMUNITY_MANIFEST_URL, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
        return (await response.json()).apps.find(entry => entry.id === id) || null;
      } catch (error) {
        return null;
      }
    }

    fileInput.addEventListener('change', async () => {
      const seq = ++state.appSeq;
      const file = fileInput.files && fileInput.files[0];
      Object.assign(state, { app: null, appMessage: null, appBytes: null, message: null });
      setFileName(fileName, fileLabel, file, 'fileNoFile');
      if (file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let { app, error } = checkApp(bytes);
        if (app && catalog && catalog.isOfficialApp && catalog.isOfficialApp(app.id)) {
          error = ['appSubmitTaken', app.name];
          app = null;
        }
        const published = app ? await publishedApp(app.id) : null;
        if (published && !(catalog.compareAppVersions(app.version, published.version) > 0)) {
          error = ['appSubmitNotNewer', app.version, published.version];
          app = null;
        }
        if (seq !== state.appSeq) return;
        Object.assign(state, {
          app,
          appBytes: app ? bytes : null,
          // A header version 2 app is for the firmwares with the app pool only.
          appMessage: error || (app.hdr >= 2
            ? ['appSubmitAppOkPool', app.name, app.version, app.api, app.pages * 4]
            : ['appSubmitAppOk', app.name, app.version, app.api])
        });
      }
      refresh();
    });

    async function setFrame(frame, message) {
      const seq = ++state.screenSeq;
      const payload = frame ? await encodePayload('screen', frame) : '';
      if (seq !== state.screenSeq) return;
      Object.assign(state, { frame, screenPayload: payload, screenMessage: message, message: null });
      refresh();
    }

    // The radio connected in the tools answers directly; while the Live Viewer
    // holds it instead, its current screen is taken from there.
    async function captureScreen() {
      const flash = window.UVStudioFlash;
      const viewer = window.UVStudioViewer;
      if (flash && flash.radioConnected && flash.radioConnected()) {
        const result = await flash.captureScreen();
        if (result.frame) return { frame: result.frame };
        return { error: [result.error === 'busy' ? 'appSubmitRadioBusy' : 'appSubmitCaptureFailed'] };
      }
      const frame = viewer && viewer.connected && viewer.connected() ? viewer.lastFrame() : null;
      return frame ? { frame } : { error: ['appSubmitNoRadio'] };
    }

    captureButton.addEventListener('click', async () => {
      captureButton.disabled = true;
      try {
        const result = await captureScreen();
        // The app has just run on that radio: its box stays ticked.
        const radio = result.frame && window.UVStudioRadioProfiles?.active()?.id;
        if (radio in RADIOS) {
          $(`appSubmitRadio-${radio}`).checked = true;
          answeredRadios.add(radio);
        }
        await setFrame(result.frame || null, result.frame ? ['appSubmitScreenOk'] : result.error);
      } catch (error) {
        await setFrame(null, ['appSubmitCaptureFailed']);
      } finally {
        captureButton.disabled = false;
      }
    });

    author.value = preferences ? preferences.get(AUTHOR_PREFERENCE, '') : '';
    author.addEventListener('input', () => {
      if (preferences) preferences.set(AUTHOR_PREFERENCE, oneLine(author.value));
      renderPreview();
    });
    [category, description].forEach(input => input.addEventListener('input', refresh));
    radioBoxes.forEach(([id, box]) => box.addEventListener('change', () => {
      answeredRadios.add(id);
      checkRadios();
    }));

    // Native validation has checked the fields. The tab opens in the click
    // itself, or the browser refuses it, and goes to GitHub after the upload.
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const { app, appBytes, frame, screenPayload } = state;
      if (!app || !appBytes) {
        state.message = ['appSubmitNeedApp'];
        refresh();
        fileInput.focus();
        return;
      }
      if (!frame || !screenPayload) {
        state.message = ['appSubmitNeedScreen'];
        refresh();
        captureButton.focus();
        return;
      }
      const tab = window.open('', '_blank');
      if (!tab) {
        state.message = ['appSubmitPopupBlocked'];
        refresh();
        return;
      }
      tab.opener = null;
      // The firmware is the one UV Studio read from the radio, if any.
      const flash = window.UVStudioFlash;
      const fields = {
        author: author.value,
        category: category.value,
        description: description.value,
        radios: testedRadios(),
        firmware: flash && flash.radioFirmwareName ? flash.radioFirmwareName() : '',
        source: source.value
      };
      send.disabled = true;
      state.message = ['appSubmitUploading'];
      refresh();
      try {
        showUploadPage(tab, app, t('appSubmitUploading'), t('appSubmitUploadNext'));
        tab.location.replace(issueURL(buildIssue(fields, app, await uploadApp(appBytes), screenPayload)));
        state.message = ['appSubmitOpened'];
      } catch (error) {
        tab.close();
        state.message = error.message === 'storage_full'
          ? ['appSubmitStorageFull']
          : ['appSubmitUploadFailed', error.message];
      }
      send.disabled = false;
      refresh();
    });

    window.addEventListener('uvstudio:radioprofiledetected', event => followRadio(event.detail?.profile?.id));
    window.addEventListener('uvstudio:lcdcolors', renderPreview);
    window.addEventListener('uvstudio:languagechange', refresh);
    followRadio(window.UVStudioRadioProfiles?.active()?.id);
    refresh();
  }

  return {
    boot,
    buildIssue,
    checkApp,
    crc32,
    encodePayload,
    issueURL,
    k10Hardware,
    FIRMWARE,
    poolPages,
    uploadApp
  };
});
