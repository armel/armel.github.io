'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const zlib = require('node:zlib');

const catalog = require('../js/app-catalog.js');
const submit = require('../js/app-submit.js');

function makeApp({
  name = 'Sky Watch', version = '1.0', code = Buffer.alloc(1200, 0xbf), assets = Buffer.from('asset'.repeat(20)),
  abi = 1, api = 3, caps = 0, entry = 0, vma = 0x20000280, codeCrc = null, hdr = 1, flags = 1
} = {}) {
  const header = Buffer.alloc(64);
  header.writeUInt32LE(0x31504146, 0);
  header.writeUInt16LE(hdr, 4);
  header[6] = abi;
  header[7] = api;
  header.writeUInt32LE(code.length, 8);
  header.writeUInt32LE(codeCrc === null ? submit.crc32(code) : codeCrc, 12);
  header.writeUInt16LE(entry, 16);
  header.writeUInt16LE(flags, 18);
  header.write(name, 20, 'latin1');
  header.write(version, 36, 'latin1');
  header.writeUInt32LE(vma, 52);
  header.writeUInt32LE(caps, 56);
  header.writeUInt16LE(assets.length, 60);
  header.writeUInt16LE(submit.crc32(assets) & 0xFFFF, 62);
  return new Uint8Array(Buffer.concat([header, code, assets]));
}

// The code area of a paged app, as pack_app.py lays it out: the leaf
// directory, its table, the root, the leaves.
function pagedCode({ root = Buffer.alloc(800, 0xbf), leaves = [Buffer.alloc(3000, 1), Buffer.alloc(2500, 2)],
  winOff = 0x400, winSize = 0xC00, rootCrc = null } = {}) {
  const table = 20 + leaves.length * 12;
  const head = Buffer.alloc(table);
  head.writeUInt32LE(0x32564C46, 0);
  head.writeUInt32LE(rootCrc === null ? submit.crc32(root) : rootCrc, 4);
  head.writeUInt16LE(table, 8);
  head.writeUInt16LE(root.length, 10);
  head.writeUInt16LE(winOff, 12);
  head.writeUInt16LE(winSize, 14);
  head[16] = leaves.length;
  let off = table + root.length;
  leaves.forEach((leaf, n) => {
    head.writeUInt32LE(off, 20 + n * 12);
    head.writeUInt16LE(leaf.length, 24 + n * 12);
    head.writeUInt32LE(submit.crc32(leaf), 28 + n * 12);
    off += leaf.length;
  });
  return Buffer.concat([head, root, ...leaves]);
}

// A box around the screen, a diagonal and a filled block, in LCD pages.
function sampleFrame() {
  const frame = new Uint8Array(1024);
  const set = (x, y) => { frame[(y >> 3) * 128 + x] |= 1 << (y & 7); };
  for (let x = 0; x < 128; x++) { set(x, 0); set(x, 63); }
  for (let y = 0; y < 64; y++) { set(0, y); set(127, y); set((y * 2) % 128, y); }
  for (let y = 20; y < 30; y++) for (let x = 90; x < 110; x++) set(x, y);
  return frame;
}

const deflate = async bytes => new Uint8Array(zlib.deflateRawSync(Buffer.from(bytes), { level: 9 }));

test('computes the CRC32 the radio and the community check use', () => {
  assert.equal(submit.crc32(Buffer.from('123456789')), 0xCBF43926);
});

test('accepts a well-built app and reads its header', () => {
  const { app, error } = submit.checkApp(makeApp({ caps: 0x21, api: 4 }));
  assert.equal(error, null);
  assert.deepEqual(app, { name: 'Sky Watch', version: '1.0', api: 4, caps: 0x21, codeSize: 1200, assetSize: 100,
    hdr: 1, flags: 1, pages: 2, id: 'skywatch' });
});

test('refuses an app the radio would refuse, with a translatable reason', () => {
  const cases = [
    [new Uint8Array(10), ['appSubmitNotApp']],
    [new Uint8Array(64), ['appSubmitNotApp']],
    [makeApp({ abi: 2 }), ['appSubmitAbi', 2]],
    [makeApp({ api: 5 }), ['appSubmitTooNew', 5, 4]],
    [makeApp({ hdr: 3 }), ['appSubmitNotApp']],
    [makeApp({ flags: 0 }), ['appSubmitDamaged', 'flags']],
    [makeApp({ flags: 0x1001 }), ['appSubmitDamaged', 'flags']],
    [makeApp({ flags: 0x21 }), ['appSubmitDamaged', 'flags']],
    [makeApp({ flags: 0x9 }), ['appSubmitDamaged', 'saved screen']],
    [makeApp({ api: 0 }), ['appSubmitTooNew', 0, 4]],
    [makeApp({ caps: 0x84 }), ['appSubmitCaps', '84']],
    [makeApp({ name: '' }), ['appSubmitDamaged', 'name, version']],
    [makeApp({ version: 'beta' }), ['appSubmitDamaged', 'version']],
    [makeApp({ version: '1.0-rc.1' }), ['appSubmitDamaged', 'version']],
    [makeApp({ vma: 0x20000000 }), ['appSubmitDamaged', 'link address']],
    [makeApp({ code: Buffer.alloc(4098) }), ['appSubmitDamaged', 'code size']],
    [makeApp({ entry: 3 }), ['appSubmitDamaged', 'entry point']],
    [makeApp({ assets: Buffer.alloc(3841) }), ['appSubmitDamaged', 'asset size']],
    [makeApp().subarray(0, 1300), ['appSubmitDamaged', 'file size']],
    [makeApp({ codeCrc: 1 }), ['appSubmitDamaged', 'code CRC']]
  ];
  cases.forEach(([bytes, error]) => {
    assert.deepEqual(submit.checkApp(bytes), { app: null, error }, error.join(' '));
  });
});

test('accepts the apps of the app pool (header version 2) within 260 KiB', () => {
  let { app, error } = submit.checkApp(makeApp({ hdr: 2, api: 5, assets: Buffer.alloc(5000, 7) }));
  assert.equal(error, null);
  assert.deepEqual([app.hdr, app.pages], [2, 3]);
  ({ app, error } = submit.checkApp(makeApp({ hdr: 2, api: 5, code: pagedCode(), flags: 0x1021 })));
  assert.equal(error, null);
  assert.equal(app.pages, 5);
  const maxCode = pagedCode({
    root: Buffer.alloc(2), leaves: Array.from({ length: 64 }, () => Buffer.alloc(4080)), winOff: 4, winSize: 4092
  });
  assert.equal(submit.checkApp(makeApp({ hdr: 2, api: 5, code: maxCode, flags: 0x1001 })).app.pages, 65);
  const cases = [
    [makeApp({ hdr: 2, api: 5, code: maxCode, flags: 0x1001, assets: Buffer.alloc(3841) }), ['appSubmitTooBig', 264, 260]],
    [makeApp({ hdr: 2, api: 6 }), ['appSubmitTooNew', 6, 5]],
    [makeApp({ hdr: 2, flags: 0x4001 }), ['appSubmitSilentService']],
    [makeApp({ hdr: 2, code: Buffer.alloc(4098) }), ['appSubmitDamaged', 'code size']],
    [makeApp({ hdr: 2, api: 4, code: pagedCode(), flags: 0x1001 }), ['appSubmitDamaged', 'API level of a paged app']],
    [makeApp({ hdr: 2, api: 5, code: Buffer.alloc(5000), flags: 0x1001 }), ['appSubmitDamaged', 'leaf directory']],
    [makeApp({ hdr: 2, api: 5, code: pagedCode({ rootCrc: 1 }), flags: 0x1001 }), ['appSubmitDamaged', 'root CRC']],
    [makeApp({ hdr: 2, api: 5, code: pagedCode({ winSize: 0x400 }), flags: 0x1001 }), ['appSubmitDamaged', 'leaf directory']],
    [makeApp({ hdr: 2, api: 5, code: pagedCode({ leaves: [Buffer.alloc(3000, 1), Buffer.alloc(0)] }), flags: 0x1001 }),
      ['appSubmitDamaged', 'leaf directory']]
  ];
  cases.forEach(([bytes, expected]) => {
    assert.deepEqual(submit.checkApp(bytes), { app: null, error: expected }, expected.join(' '));
  });
});

test('takes the Live Viewer screen in the catalog LCD layout', () => {
  // The radio sends row-major bits (k5viewer.js getBit); the catalog keeps pages.
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'k5viewer.js'), 'utf8');
  const block = source.match(/let viewerFrameReceived = false;\nwindow\.UVStudioViewer = \{[\s\S]*?\n\};/)[0];
  const pages = sampleFrame();
  const rows = new Uint8Array(1024);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      if (pages[(y >> 3) * 128 + x] >> (y & 7) & 1) rows[(y * 128 + x) >> 3] |= 1 << ((y * 128 + x) & 7);
    }
  }
  const context = { window: {}, Uint8Array, FRAME_SIZE: 1024, WIDTH: 128, HEIGHT: 64,
    getBit: index => (rows[index >> 3] >> (index & 7)) & 1 };
  vm.runInNewContext(`${block}\nthis.before = window.UVStudioViewer.lastFrame();\nviewerFrameReceived = true;`, context);
  assert.equal(context.before, null);
  assert.deepEqual(context.window.UVStudioViewer.lastFrame(), pages);
});

test('rebuilds the radio screen from the K5Viewer frames of the tools connection', () => {
  // flash.js keeps these two functions next to its serial read loop.
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'flash.js'), 'utf8');
  const code = ['K5VIEWER_FULL_FRAME', 'function trackScreenBytes', 'function screenPagesFromRows'].map(start => {
    const at = source.indexOf(start);
    return start.startsWith('function') ? source.slice(at, source.indexOf('\n}\n', at) + 2) : source.slice(source.lastIndexOf('const', at), source.indexOf('\n', at));
  }).join('\n');
  const context = { Uint8Array, toolsSerialSession: 1 };
  vm.runInNewContext(`${code}\nthis.track = trackScreenBytes; this.pages = screenPagesFromRows;`, context);
  const pages = sampleFrame();
  const rows = new Uint8Array(1024);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      if (pages[(y >> 3) * 128 + x] >> (y & 7) & 1) rows[(y * 128 + x) >> 3] |= 1 << ((y * 128 + x) & 7);
    }
  }
  const frame = chunks => [0xF0, 0xAA, 0x55, 0x02, (chunks.length * 9) >> 8, (chunks.length * 9) & 0xFF,
    ...chunks.flatMap(index => [index, ...rows.subarray(index * 8, index * 8 + 8)]), 0x0A];
  const full = frame([...Array(128).keys()]);
  const screenTrack = { session: 1, rows: new Uint8Array(1024), known: new Uint8Array(128), bytes: [], full: false };
  vm.runInNewContext('screenTrack = shared', Object.assign(context, { shared: screenTrack }));
  // Split across reads, with tools traffic in front.
  context.track(Uint8Array.of(0xAB, 0xCD, 0x01, ...full.slice(0, 500)));
  assert.equal(screenTrack.full, false);
  context.track(Uint8Array.from(full.slice(500)));
  assert.equal(screenTrack.full, true);
  assert.deepEqual(context.pages(screenTrack.rows), pages);
  assert.equal(screenTrack.bytes.length, 0);
  // A later diff changes only its chunks.
  rows.fill(0xFF, 5 * 8, 6 * 8);
  screenTrack.full = false;
  context.track(Uint8Array.from(frame([5])));
  assert.equal(screenTrack.full, false);
  assert.deepEqual(screenTrack.rows, rows);
});

test('writes files inline as raw deflate in base64url, as the community check reads them', async () => {
  const bytes = makeApp();
  const payload = await submit.encodePayload('screen', bytes, deflate);
  const match = payload.match(/^uvstudio-screen:1:([A-Za-z0-9_-]+)$/);
  assert.ok(match, payload.slice(0, 40));
  const packed = Buffer.from(match[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  assert.deepEqual(new Uint8Array(zlib.inflateRawSync(packed)), bytes);
});

test('writes the issue the submission form makes', async () => {
  const { app } = submit.checkApp(makeApp());
  const issue = submit.buildIssue(
    { author: '  F4XYZ ', category: 'Tools', description: 'Track satellite\npasses and show the next one.', firmware: 'v7.0.0 Fusion', source: '' },
    app, 'ab'.repeat(32), 'uvstudio-screen:1:BBBB'
  );
  assert.equal(issue.title, '[App] Sky Watch 1.0');
  const labels = [...issue.body.matchAll(/^### (.+)$/gm)].map(match => match[1]);
  // The labels of .github/ISSUE_TEMPLATE/submit-app.yml in the community repository.
  assert.deepEqual(labels, ['App name', 'Author', 'Category', 'Description', 'Firmware tested', 'Source code',
    'Screenshot', 'App binary', 'Checks']);
  assert.match(issue.body, /### Author\n\nF4XYZ\n/);
  assert.match(issue.body, /### Description\n\nTrack satellite passes and show the next one\.\n/);
  assert.match(issue.body, /### Firmware tested\n\nv7\.0\.0 Fusion\n/);
  assert.match(issue.body, /### Source code\n\n_No response_\n/);
  // No radio read: the firmware stays unanswered, as an empty form field.
  const offline = submit.buildIssue({ author: 'F4XYZ', category: 'Tools', description: 'Some app.', firmware: '', source: '' },
    app, 'ab'.repeat(32), 'uvstudio-screen:1:BBBB');
  assert.match(offline.body, /### Firmware tested\n\n_No response_\n/);
  assert.match(issue.body, /### App binary\n\n```text\nuvstudio-upload:1:(ab){32}\n```/);
  assert.equal(issue.body.match(/^- \[x\] /gm).length, 3);
});

test('puts the whole issue in the link, whatever the size of the app', async () => {
  const { app } = submit.checkApp(makeApp());
  // The longest answers, in letters that take the most room in a link, and a
  // screen that does not compress: GitHub answers 414 above about 8 KiB.
  const noise = Buffer.concat(Array.from({ length: 32 }, (_, n) => createHash('sha256').update(String(n)).digest()));
  const screen = await submit.encodePayload('screen', noise, deflate);
  assert.ok(screen.length > 1370, String(screen.length));
  const url = submit.issueURL(submit.buildIssue({ author: '电'.repeat(24), category: 'Radio', description: '电'.repeat(140),
    firmware: 'F4HWN v8.0.0 '.repeat(3), source: 'https://example.com/' + 'a/'.repeat(94) },
  app, 'ab'.repeat(32), screen));
  assert.ok(url.length < 7000, String(url.length));
  const link = new URL(url);
  assert.equal(link.origin + link.pathname, 'https://github.com/armel/fusion-community/issues/new');
  assert.equal(link.searchParams.get('title'), '[App] Sky Watch 1.0');
  assert.match(link.searchParams.get('body'), /uvstudio-upload:1:(ab){32}/);
});

// The form in a page reduced to what it uses, filled in and ready to send.
async function filledForm({ published = [], upload, blocked = false }) {
  function element() {
    const classes = new Set();
    return {
      value: '', dataset: {}, hidden: false, textContent: '', handlers: {}, style: {},
      classList: { add: value => classes.add(value), contains: value => classes.has(value), toggle() {} },
      addEventListener(name, callback) { this.handlers[name] = callback; },
      appendChild(child) { this.textContent += child.textContent; return child; },
      append() {}, setAttribute() {}, removeAttribute() {}, focus() {}
    };
  }
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const page = { $, tab: null, uploads: [] };
  const uploadCard = { querySelector: selector => $('upload' + selector) };
  $('appSubmitUploadPage').content = { cloneNode: () => uploadCard };
  $('upload.app-upload-logo').getAttribute = () => 'assets/uv-studio-radio.svg';
  const baseURI = 'https://armel.github.io/uvstudio/index.html';
  const assets = {
    'meta[name="viewport"]': { cloneNode: () => ({ name: 'viewport' }) },
    'link[rel="icon"]': { rel: 'icon', href: new URL('assets/uv-studio-radio.svg', baseURI).href },
    'link[href^="css/core.css"]': { rel: 'stylesheet', href: new URL('css/core.css?v=5', baseURI).href },
    'link[href^="css/studio.css"]': { rel: 'stylesheet', href: new URL('css/studio.css?v=42', baseURI).href }
  };
  const window = {
    UVStudioAppCatalog: { ...catalog, paintAppScreen: null },   // no canvas here
    UVStudioFlash: { radioConnected: () => true, captureScreen: async () => ({ frame: sampleFrame() }) },
    addEventListener() {},
    open() {
      if (blocked) return null;
      const body = element();
      body.replaceChildren = card => { body.card = card; };
      const addedToHead = [];
      const popup = { body, documentElement: {}, createElement: element,
        head: { appendChild: node => addedToHead.push(node), addedToHead } };
      page.tab = { opener: window, closed: false, url: null, document: popup,
        location: { replace: url => { page.tab.url = new URL(url); } }, close() { this.closed = true; } };
      return page.tab;
    }
  };
  const document = { readyState: 'complete', baseURI, documentElement: { lang: 'fr' }, body: { dataset: { theme: 'dark' } },
    getElementById: $, createElement: element, querySelector: selector => assets[selector],
    createTextNode: textContent => ({ textContent }) };
  const fetch = async (url, options) => {
    if (url === catalog.COMMUNITY_MANIFEST_URL) return Response.json({ format: 1, apps: published });
    assert.equal(url, 'https://uvstudio-community.armel-fauveau.workers.dev/apps');
    assert.equal(options.method, 'POST');
    // Neither headers nor credentials: the browser sends it without a preflight.
    assert.equal(options.headers, undefined);
    page.uploads.push(Buffer.from(options.body));
    return upload(options.body);
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'app-submit.js'), 'utf8'), {
    window, document, URL, URLSearchParams, fetch, btoa, Uint8Array, AbortSignal, Blob, Response, CompressionStream,
    getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  $('appSubmitFile').files = [{ name: 'SkyWatch.app', arrayBuffer: async () => makeApp().buffer }];
  await $('appSubmitFile').handlers.change();
  await $('appSubmitCapture').handlers.click();
  page.send = () => $('appSubmitForm').handlers.submit({ preventDefault() {} });
  return page;
}

test('uploads the app, then opens the issue already written', async () => {
  const id = 'cd'.repeat(32);
  const page = await filledForm({ upload: () => Response.json({ id }, { status: 201 }) });
  const sending = page.send();
  // The tab opens in the click itself: later, the browser would refuse it.
  assert.ok(page.tab);
  assert.equal(page.tab.opener, null);
  assert.equal(page.tab.url, null);
  const popup = page.tab.document;
  assert.equal(popup.documentElement.lang, 'fr');
  assert.equal(popup.body.dataset.theme, 'dark');
  assert.ok(popup.body.classList.contains('app-upload-page'));
  assert.deepEqual(popup.head.addedToHead.filter(node => node.rel === 'stylesheet').map(node => new URL(node.href).pathname),
    ['/uvstudio/css/core.css', '/uvstudio/css/studio.css']);
  assert.equal(popup.body.card.querySelector('.app-upload-status').textContent, 'appSubmitUploading');
  assert.equal(popup.body.card.querySelector('.app-upload-name').textContent, 'Sky Watch 1.0');
  assert.equal(popup.body.card.querySelector('.app-upload-next').textContent, 'appSubmitUploadNext');
  assert.equal(page.$('appSubmitSend').disabled, true);
  await sending;
  assert.deepEqual(page.uploads, [Buffer.from(makeApp())]);
  assert.match(page.tab.url.searchParams.get('body'), /uvstudio-upload:1:(cd){32}/);
  assert.equal(page.$('appSubmitStatus').textContent, 'appSubmitOpened');
  assert.equal(page.$('appSubmitSend').disabled, false);
});

test('says why an app was not sent, and lets the author try again', async () => {
  for (const upload of [() => Response.json({ error: 'rate_limited' }, { status: 429 }),
    () => new Response('<html>', { status: 503 }), () => { throw new TypeError('Failed to fetch'); }]) {
    const page = await filledForm({ upload });
    await page.send();
    assert.equal(page.tab.closed, true);
    assert.equal(page.tab.url, null);
    assert.equal(page.$('appSubmitStatus').textContent, 'appSubmitUploadFailed');
    assert.equal(page.$('appSubmitStatus').dataset.kind, 'error');
    assert.equal(page.$('appSubmitSend').disabled, false);
  }
  const page = await filledForm({ blocked: true });
  await page.send();
  assert.equal(page.$('appSubmitStatus').textContent, 'appSubmitPopupBlocked');
  assert.equal(page.uploads.length, 0);
});

test('reports when the shared temporary storage is full', async () => {
  const page = await filledForm({ upload: () => Response.json({ error: 'storage_full' }, { status: 507 }) });
  await page.send();
  assert.equal(page.tab.closed, true);
  assert.equal(page.$('appSubmitStatus').textContent, 'appSubmitStorageFull');
  assert.equal(page.$('appSubmitSend').disabled, false);
});

test('refuses a version that is not newer than the published one', async () => {
  const status = async version => {
    const page = await filledForm({ published: [{ id: 'skywatch', version }] });
    return page.$('appSubmitAppStatus').textContent;
  };
  assert.equal(await status('1.0'), 'appSubmitNotNewer');
  assert.equal(await status('1.0.1'), 'appSubmitNotNewer');
  assert.equal(await status('0.9'), 'appSubmitAppOk');
});

test('gives an official app its catalog id when its header has another name', () => {
  for (const [name, id] of [['DSC RX', 'atisdscrx'], ['FM/AM Radio', 'broadcastradio']]) {
    const { app } = submit.checkApp(makeApp({ name }));
    assert.equal(app.id, id);
    assert.equal(catalog.appCatalogId(name), id);
    assert.ok(catalog.isOfficialApp(app.id));   // refused as taken by the form
  }
});
