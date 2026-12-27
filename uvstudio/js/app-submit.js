// "Propose an app to the community": checks a .app the way the radio's loader
// does, captures its screen from the radio while it runs, shows the card
// as the catalog will draw it, then submits it through the Community Worker
// or opens the repository's inline issue form on sites without a Worker.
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
  // GitHub answers 414 above about 8 KiB of URL. Keep room for its sign-in
  // redirect, which carries the whole URL along.
  const URL_LIMIT = 7800;
  // What the firmwares accept, per app header version. tools/firmware.json of
  // the community repository holds the same limits for its submission check.
  // Header version 1: the fixed app slots of the firmwares up to v7.0.0, on
  // every firmware (converted for the app pool). Header version 2: the app
  // pool only, where a community app takes poolPagesMax pages of 4 KiB at most
  // (260 KiB: its header page plus 64 pages for code, assets and log).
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
  // The legacy issue path embeds the binary in the issue body.
  const LEGACY_FIRMWARE = { ...FIRMWARE, headers: { ...FIRMWARE.headers, 2: { apiLevel: 5, poolPagesMax: 8 } } };
  const DRAFT_KEY = 'uvstudio.community.draft';
  const SESSION_KEY = 'uvstudio.community.session';
  const LOGIN_TIMEOUT = 10 * 60 * 1000;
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
    // DSC RX is the official ATIS DSC RX (app-catalog.js appCatalogId).
    if (app.id === 'dscrx') app.id = 'atisdscrx';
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

  // The inline form of a file in the issue: "uvstudio-app:1:<base64url>".
  async function encodePayload(kind, bytes, deflate = deflateRaw) {
    return `uvstudio-${kind}:1:${base64url(await deflate(bytes))}`;
  }

  function oneLine(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  // The issue the submission form would make. Its text stays in English: the
  // community repository is read by everyone.
  function buildIssue(fields, app, appPayload, screenPayload) {
    const section = (label, value) => `### ${label}\n\n${value}`;
    const body = [
      section('App name', app.name),
      section('Author', oneLine(fields.author)),
      section('Category', fields.category),
      section('Description', oneLine(fields.description)),
      section('Firmware tested', oneLine(fields.firmware).slice(0, 40) || '_No response_'),
      section('Source code', oneLine(fields.source) || '_No response_'),
      section('Screenshot', '```text\n' + screenPayload + '\n```'),
      section('App binary', '```text\n' + appPayload + '\n```'),
      section('Checks', [
        '- [x] I tested this app on my radio.',
        '- [x] I may distribute this app and agree to its redistribution through UV Studio.',
        '- [x] I understand that the app can be removed from the catalog at any time.'
      ].join('\n'))
    ].join('\n\n');
    return { title: `[App] ${app.name} ${app.version}`, body: `${body}\n` };
  }

  // The GitHub page opening the issue: all of it in the link when it fits,
  // otherwise the title and a line asking for the body, pasted by the author.
  // The check reads only the '### ' sections: the line may stay above them.
  const PASTE_HINT = 'Paste here the submission UV Studio copied (Cmd+V or Ctrl+V), then click Create.\n\n';
  function issueLink(issue) {
    const full = `${NEW_ISSUE_URL}?${new URLSearchParams({ title: issue.title, body: issue.body })}`;
    if (full.length <= URL_LIMIT) return { url: full, paste: null };
    return { url: `${NEW_ISSUE_URL}?${new URLSearchParams({ title: issue.title, body: PASTE_HINT })}`, paste: issue.body };
  }

  function workerOrigin(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.href === url.origin + '/' ? url.origin : '';
    } catch (error) {
      return '';
    }
  }

  function takeLoginReturn() {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const id = fragment.get('community_draft');
    if (!id) return null;
    window.history.replaceState(null, '', '#apps');
    return {
      id,
      session: fragment.get('community_session'),
      error: fragment.get('community_error'),
      popup: fragment.get('community_popup') === '1'
    };
  }

  function loginChannel(id) {
    return new window.BroadcastChannel('uvstudio.community.login.' + id);
  }

  const loginReturn = typeof window !== 'undefined' ? takeLoginReturn() : null;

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
    const author = $('appSubmitAuthor');
    const category = $('appSubmitCategory');
    const description = $('appSubmitDescription');
    const descriptionCount = $('appSubmitDescriptionCount');
    const source = $('appSubmitSource');
    const previewSection = $('appSubmitPreviewSection');
    const preview = $('appSubmitPreview');
    const status = $('appSubmitStatus');
    const transfer = $('appSubmitTransfer');
    const transferStatus = $('appSubmitTransferStatus');
    const issueLinkEl = $('appSubmitIssueLink');
    const paste = $('appSubmitPaste');
    const retry = $('appSubmitRetry');
    const retryRow = $('appSubmitRetryRow');
    const send = $('appSubmitSend');
    const service = window.location.protocol === 'https:'
      ? workerOrigin(document.querySelector('meta[name="uvstudio-community-intake"]')?.content) : '';
    const preferences = window.UVStudioPreferences;
    const catalog = window.UVStudioAppCatalog;

    // Messages are kept as [key, ...values] to follow a language change.
    const state = {
      app: null, appMessage: null, appPayload: '', appSeq: 0,
      frame: null, screenMessage: null, screenPayload: '', screenSeq: 0,
      message: null, transferMessage: null, transferError: '', canRetry: false, busy: false
    };
    let activeDraft = null;
    let sentDraft;
    let signIn;
    let session;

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

    function refresh() {
      say(appStatus, state.appMessage, state.app ? 'ok' : 'error');
      say(screenStatus, state.screenMessage || ['appSubmitScreenHint'],
        state.frame ? 'ok' : (state.screenMessage ? 'error' : 'hint'));
      say(status, state.message, state.message && /^appSubmitNeed/.test(state.message[0]) ? 'error' : 'ok');
      transfer.hidden = !state.transferMessage;
      say(transferStatus, state.transferMessage, state.transferError ? 'error' : 'ok');
      if (state.transferError) transferStatus.append(' (' + state.transferError + ')');
      retryRow.hidden = !state.canRetry;
      descriptionCount.textContent = `${oneLine(description.value).length}/${DESCRIPTION_MAX}`;
      renderPreview();
    }

    fileInput.addEventListener('change', async () => {
      const seq = ++state.appSeq;
      const file = fileInput.files && fileInput.files[0];
      Object.assign(state, { app: null, appMessage: null, appPayload: '', message: null });
      paste.hidden = true;
      setFileName(fileName, fileLabel, file, 'fileNoFile');
      if (file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let { app, error } = checkApp(bytes, service ? FIRMWARE : LEGACY_FIRMWARE);
        if (app && catalog && catalog.isOfficialApp && catalog.isOfficialApp(app.id)) {
          error = ['appSubmitTaken', app.name];
          app = null;
        }
        const payload = app ? (service ? base64url(bytes) : await encodePayload('app', bytes)) : '';
        if (seq !== state.appSeq) return;
        Object.assign(state, {
          app,
          appPayload: payload,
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

    // Copy while the click still counts as the author's gesture; the text
    // also stays on screen, selected, in case the browser refused.
    function copy(text) {
      paste.value = text;
      paste.hidden = false;
      paste.focus();
      paste.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
      if (!copied && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    }

    function savedDraft() {
      if (activeDraft) return activeDraft;
      try {
        return JSON.parse(window.sessionStorage.getItem(DRAFT_KEY));
      } catch (error) {
        return null;
      }
    }

    function store(key, value) {
      try {
        if (value) window.sessionStorage.setItem(key, value);
        else window.sessionStorage.removeItem(key);
      } catch (error) {
        // The current tab can still complete the submission with its in-memory copy.
      }
    }

    function transferMessage(key, error = '', canRetry = false) {
      state.transferMessage = [key];
      state.transferError = /^[a-z0-9_]{1,48}$/.test(error) ? error : '';
      state.canRetry = canRetry;
      refresh();
    }

    function endSend() {
      state.busy = false;
      send.disabled = false;
    }

    function failSend(error) {
      endSend();
      transferMessage('appSubmitCloudFailed', error, Boolean(savedDraft()));
    }

    function openLogin(draft) {
      const channel = loginChannel(draft.id);
      const popup = window.open('about:blank', '_blank', 'popup');
      if (!popup) {
        channel.close();
        endSend();
        transferMessage('appSubmitCloudPopupBlocked', '', true);
        return;
      }
      popup.opener = null;
      const cleanup = () => {
        channel.close();
        window.clearTimeout(timeout);
        popup.close();
        signIn = null;
      };
      const timeout = window.setTimeout(() => {
        cleanup();
        failSend('login_timeout');
      }, LOGIN_TIMEOUT);
      signIn = cleanup;
      channel.onmessage = ({ data }) => {
        if (data?.id !== draft.id) return;
        cleanup();
        endSend();
        if (!data.session) {
          failSend(data.error || 'login_failed');
          return;
        }
        session = data.session;
        store(SESSION_KEY, session);
        void sendDraft(draft, false);
      };
      transferMessage('appSubmitCloudSignIn', '', true);
      popup.location.replace(service + '/login?' + new URLSearchParams({ draft: draft.id, popup: '1' }));
    }

    async function sendDraft(draft, allowLogin) {
      if (!draft || state.busy) return;
      state.busy = true;
      send.disabled = true;
      issueLinkEl.hidden = true;
      activeDraft = draft;
      store(DRAFT_KEY, JSON.stringify(draft));
      try {
        if (!session) {
          if (allowLogin) openLogin(draft);
          else failSend('login_required');
          return;
        }
        transferMessage('appSubmitCloudSending');
        const response = await fetch(service + '/submissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session },
          body: JSON.stringify(draft)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401) {
            session = null;
            store(SESSION_KEY, null);
          }
          failSend(result.error || 'http_' + response.status);
          return;
        }
        const issue = new URL(result.issue);
        if (issue.origin !== 'https://github.com' || !/^\/armel\/fusion-community\/issues\/[1-9]\d*$/.test(issue.pathname)) {
          throw new Error('Invalid issue URL');
        }
        activeDraft = null;
        sentDraft = draft;
        store(DRAFT_KEY, null);
        issueLinkEl.href = issue.href;
        issueLinkEl.hidden = false;
        endSend();
        transferMessage('appSubmitCloudSent');
      } catch (error) {
        if (signIn) signIn();
        failSend('service_error');
      }
    }

    if (service) {
      const label = send.querySelector('[data-i18n]');
      label.dataset.i18n = 'appSubmitCloudSend';
      label.textContent = t('appSubmitCloudSend');
      const intro = form.querySelector('[data-i18n="appSubmitIntro"]');
      intro.dataset.i18n = 'appSubmitCloudIntro';
      intro.textContent = t('appSubmitCloudIntro');
      $('appSubmitSignIn').remove();
      retry.addEventListener('click', () => {
        if (signIn) {
          signIn();
          endSend();
        }
        void sendDraft(savedDraft(), true);
      });
      try { session = window.sessionStorage.getItem(SESSION_KEY); } catch (error) { session = null; }
    }

    // Native validation has checked the fields. Copy, then open the window,
    // in the same gesture and before any await, or the browser refuses.
    form.addEventListener('submit', event => {
      event.preventDefault();
      paste.hidden = true;
      if (!state.app || !state.appPayload) {
        state.message = ['appSubmitNeedApp'];
        refresh();
        fileInput.focus();
        return;
      }
      if (!state.frame || !state.screenPayload) {
        state.message = ['appSubmitNeedScreen'];
        refresh();
        captureButton.focus();
        return;
      }
      // The firmware is the one UV Studio read from the radio, if any.
      const flash = window.UVStudioFlash;
      const fields = {
        author: author.value,
        category: category.value,
        description: description.value,
        firmware: flash && flash.radioFirmwareName ? flash.radioFirmwareName() : '',
        source: source.value
      };
      if (service) {
        const previous = savedDraft();
        const submission = {
          binary: state.appPayload, screen: state.screenPayload,
          fields: { ...fields, firmware: oneLine(fields.firmware).slice(0, 40) }, consent: true
        };
        if (sentDraft && Object.keys(submission).every(key => JSON.stringify(submission[key]) === JSON.stringify(sentDraft[key]))) {
          transfer.scrollIntoView({ block: 'nearest' });
          return;
        }
        const same = previous && Object.keys(submission).every(key => JSON.stringify(submission[key]) === JSON.stringify(previous[key]));
        void sendDraft({ ...submission, id: same ? previous.id : window.crypto.randomUUID() }, true);
        return;
      }
      const issue = buildIssue(fields, state.app, state.appPayload, state.screenPayload);
      const link = issueLink(issue);
      if (link.paste) copy(link.paste);
      window.open(link.url, '_blank', 'noopener');
      state.message = [link.paste ? 'appSubmitCopied' : 'appSubmitOpened'];
      refresh();
    });

    window.addEventListener('uvstudio:lcdcolors', renderPreview);
    window.addEventListener('uvstudio:languagechange', refresh);
    refresh();

    if (service && loginReturn?.popup) {
      const channel = loginChannel(loginReturn.id);
      channel.postMessage(loginReturn);
      transferMessage(loginReturn.session ? 'appSubmitCloudReturn' : 'appSubmitCloudFailed', loginReturn.error || '');
      channel.close();
      window.close();
    } else if (service) {
      const draft = savedDraft();
      if (draft && draft.id === loginReturn?.id) {
        if (loginReturn.session) {
          session = loginReturn.session;
          store(SESSION_KEY, session);
          void sendDraft(draft, false);
        } else {
          failSend(loginReturn.error || 'login_failed');
        }
      } else if (draft) {
        transferMessage('appSubmitCloudPending', '', true);
      }
    }
  }

  return {
    boot,
    buildIssue,
    checkApp,
    crc32,
    encodePayload,
    issueLink,
    workerOrigin,
    FIRMWARE,
    LEGACY_FIRMWARE,
    poolPages,
    URL_LIMIT
  };
});
