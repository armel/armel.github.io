// The TK11: the conversion of its programs, and the parts of flash.js that are
// its own, run against a simulated bootloader and a simulated radio. The
// programs are made up here: none of the files of the radio is needed.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const flashSource = read('js/flash.js');

function loadModules() {
  const window = { dispatchEvent() {} };
  const context = {
    window, crypto: crypto.webcrypto, TextDecoder, TextEncoder,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } }
  };
  for (const name of ['radio-profiles', 'tk11-firmware', 'bootloader-protocol', 'calibration-package']) {
    vm.runInNewContext(read(`js/${name}.js`), context);
  }
  return {
    profiles: window.UVStudioRadioProfiles,
    firmware: window.UVStudioTk11Firmware,
    protocol: window.UVStudioBootloaderProtocol,
    calibration: window.UVStudioCalibrationPackage
  };
}

const { profiles, firmware, protocol, calibration } = loadModules();
const tk11 = profiles.profiles.tk11;
const hex = bytes => Buffer.from(bytes).toString('hex');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const code = fn => { try { fn(); } catch (error) { return error.code; } return null; };

// A F4HWN image for the TK11, as check_image.py wants it.
function image(size = 20 * 256 - 40, mark = 'F4HWN MULTIBOOT', layout = 'F4HWN TK11 LAYOUT 2\0') {
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < size; i++) bytes[i] = (i * 7 + (i >> 8)) & 0xff;
  bytes.writeUInt32LE(0x20003280, 0);
  for (let vector = 1; vector < 32; vector++) bytes.writeUInt32LE(0x8000 + 0x149 + 4 * vector, 4 * vector);
  bytes.fill(0xff, 0x80, 0x100);
  Buffer.from('0000100000001a0012020001', 'hex').copy(bytes, 0x8c);
  bytes.writeUInt32LE(0xb0bebdc9, 0x9c);
  bytes.write(mark, 0x200, 'latin1');
  bytes.write(layout, 0x240, 'latin1');
  return new Uint8Array(bytes);
}

function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

// An official file around a program. Triple DES with three equal keys is DES.
function officialFile(program) {
  const body = Buffer.concat([program.subarray(0, 0x80), Buffer.alloc(32, 1), program.subarray(0x80, 0xe0),
    Buffer.alloc(16, 2), program.subarray(0xe0)]);
  const tail = Buffer.alloc(2);
  tail.writeUInt16LE(crc16(body));
  const key = Buffer.from('cc1a41dd919d3044', 'hex');
  const cipher = crypto.createCipheriv('des-ede3-cbc', Buffer.concat([key, key, key]),
    Buffer.from('857dcc6d32096162', 'hex'));
  return new Uint8Array(Buffer.concat([cipher.update(Buffer.concat([body, tail])), cipher.final()]));
}

const PLAIN = image();
const PADDED = new Uint8Array(20 * 256).fill(0xff);
PADDED.set(PLAIN);
const ENCRYPTED = firmware.encrypt(PADDED);
const OFFICIAL_5 = officialFile(firmware.encrypt(PADDED));
const OFFICIAL_6 = officialFile(PADDED);

test('encrypts a program for a 5.x bootloader as code_key.py does', () => {
  const words = Buffer.alloc(0x2f000);   // the largest program
  for (let i = 0; i < words.length / 4; i++) {
    words.writeUInt32LE((Math.imul(i, 0x9e3779b1) + 0x12345678) >>> 0, 4 * i);
  }
  const encrypted = firmware.encrypt(new Uint8Array(words));
  assert.equal(zlib.crc32(encrypted), 0x62d23d0e);
  assert.equal(sha(firmware.decrypt(encrypted)), sha(words));
});

test('gives each bootloader the program it needs, and refuses what does not suit it', () => {
  assert.equal(firmware.kind(PLAIN), 'plain');
  assert.equal(firmware.kind(ENCRYPTED), 'encrypted');
  const given = (file, major) => hex(firmware.forBootloader(file, major).data);
  assert.equal(given(PLAIN, 6), hex(PADDED));
  assert.equal(given(PLAIN, 5), hex(ENCRYPTED));
  assert.equal(given(ENCRYPTED, 6), hex(PADDED));
  assert.equal(given(ENCRYPTED, 5), hex(ENCRYPTED));
  assert.equal(given(OFFICIAL_5, 5), hex(ENCRYPTED));
  assert.equal(given(OFFICIAL_6, 6), hex(PADDED));

  assert.equal(code(() => firmware.forBootloader(OFFICIAL_5, 6)), 'TK11_OFFICIAL_MISMATCH');
  assert.equal(code(() => firmware.forBootloader(OFFICIAL_6, 5)), 'TK11_OFFICIAL_MISMATCH');
  assert.equal(given(PLAIN, 4), hex(ENCRYPTED));
  for (const major of [7, 8]) assert.equal(given(PLAIN, major), hex(PADDED));
  for (const major of [3, 9]) assert.equal(code(() => firmware.forBootloader(PLAIN, major)), 'TK11_BOOTLOADER');
  assert.equal(code(() => firmware.forBootloader(new Uint8Array(4096), 6)), 'TK11_NOT_PROGRAM');
  assert.equal(code(() => firmware.forBootloader(new Uint8Array(0), 6)), 'TK11_NOT_PROGRAM');
  const wrongVector = PLAIN.slice();
  wrongVector.fill(0, 4, 8);
  assert.equal(code(() => firmware.forBootloader(wrongVector, 6)), 'TK11_DAMAGED');
  assert.equal(code(() => firmware.forBootloader(image(0x2f004), 6)), 'TK11_DAMAGED');
  assert.equal(code(() => firmware.forBootloader(image(0x2f000), 6)), null);
  const cut = OFFICIAL_5.slice(0, OFFICIAL_5.length - 8);
  assert.equal(code(() => firmware.forBootloader(cut, 5)), 'TK11_DAMAGED');
  const changed = OFFICIAL_5.slice();
  changed[0x800] ^= 1;
  assert.equal(code(() => firmware.forBootloader(changed, 5)), 'TK11_DAMAGED');
});

test('a slot takes a plain F4HWN image, decrypted when needed', () => {
  assert.equal(hex(firmware.forSlot(PLAIN)), hex(PLAIN));
  assert.equal(hex(firmware.forSlot(ENCRYPTED)), hex(PADDED));
  assert.equal(code(() => firmware.forSlot(OFFICIAL_5)), 'TK11_NO_MULTIBOOT');
  assert.equal(code(() => firmware.forSlot(image(5120, 'no way back'))), 'TK11_NO_MULTIBOOT');
});

test('refuses a build of Fusion made for another flash layout, whatever its form', () => {
  for (const layout of ['', 'F4HWN TK11 LAYOUT 1\0', 'F4HWN TK11 LAYOUT 3\0', 'F4HWN TK11 LAYOUT 20\0']) {
    const other = image(20 * 256, 'F4HWN MULTIBOOT', layout);
    for (const file of [other, firmware.encrypt(other)]) {
      assert.equal(code(() => firmware.forBootloader(file, 5)), 'TK11_LAYOUT');
      assert.equal(code(() => firmware.forBootloader(file, 6)), 'TK11_LAYOUT');
      assert.equal(code(() => firmware.forSlot(file)), 'TK11_LAYOUT');
    }
  }
  // The programs of others do not say anything, and keep out of these zones or not.
  assert.equal(code(() => firmware.forBootloader(image(20 * 256, 'another one', ''), 6)), null);
});

test('recognises the radio and the files of the TK11, and none of the other radios', () => {
  const info = new Uint8Array(36);
  info[18] = 3;
  assert.equal(profiles.fromRuntimeDeviceInfo(info), tk11);
  assert.equal(profiles.fromBootloaderBeacon(0x01f8), tk11);
  for (const file of [PLAIN, ENCRYPTED, OFFICIAL_5, OFFICIAL_6]) {
    assert.equal(protocol.firmwareProfileFor(file), tk11);
  }
  const factory = path.join(root, 'assets/factory');
  for (const name of fs.readdirSync(factory).filter(file => file.endsWith('.bin'))) {
    assert.equal(firmware.isProgram(new Uint8Array(fs.readFileSync(path.join(factory, name)))), name.startsWith('quansheng.tk11.'), name);
  }
});

test('the backup of the calibration is told by its size, and restores 512 bytes', () => {
  const { size, restoreSize, factorySize, formatId } = tk11.calibration;
  assert.equal(size, restoreSize + factorySize);
  const parsed = calibration.parse(calibration.create(tk11, new Uint8Array(size)));
  assert.equal(parsed.modelId, tk11.runtimeModelId);
  assert.equal(parsed.formatId, formatId);
  assert.equal(parsed.payload.length, size);
  assert.match(flashSource, /calibData\.payload\.subarray\(\s*0, profile\.calibration\.restoreSize/);
  // The place of the original firmware's data is never written.
  assert.ok(tk11.storage.protectedRanges.some(range =>
    range.start <= tk11.calibration.factoryBase && range.end >= tk11.calibration.factoryBase + factorySize));
});

// ---------------------------------------------
// The bootloader
// ---------------------------------------------
const SESSION_KEYS = [...read('js/tk11-firmware.js').match(/SESSION_KEYS = \[([\s\S]*?)\]/)[1]
  .matchAll(/"([0-9a-f]{64})"/g)].map(match => Buffer.from(match[1], 'hex'));

// Decrypts and keeps what it receives, with the rules of the 5.00.01 and
// 6.00.01 ones. always: a 5.x announces itself in front of its answers.
class Bootloader {
  constructor(version, { always = false, deaf = false, lost = [], late = false } = {}) {
    Object.assign(this, { version, always, deaf, late, lost: new Set(lost) });
    this.erased = 0;
    this.next = 0;
    this.image = Buffer.alloc(0);
    this.heard = [];
    this.restarted = false;
  }

  frame(type, data) {
    const message = Buffer.alloc(4 + data.length);
    message.writeUInt16LE(type, 0);
    message.writeUInt16LE(data.length, 2);
    data.copy(message, 4);
    const packet = Buffer.from(protocol.encodePacket(tk11, message));
    packet.fill(0xff, packet.length - 4, packet.length - 2);   // no CRC in its answers
    return packet;
  }

  ready() {
    const data = Buffer.alloc(32);
    data.write(this.version, 16);
    return this.frame(0x01f8, data);
  }

  answer(packet) {
    const message = protocol.decodePacket(packet, tk11);
    assert.ok(message?.crcValid, 'a valid packet');
    this.heard.push(message.msgType);
    const announced = this.always ? [this.ready(), this.ready()] : [];
    return Buffer.concat([...announced, ...this.reply(message)]);
  }

  reply(message) {
    const data = Buffer.from(message.data);
    if (message.msgType === 0x05dd) this.restarted = true;
    if (message.msgType === 0x0210 && data.length === 20) {
      assert.ok(this.version.startsWith('4.'), 'only a 4.x is asked in the older way');
      return [];
    }
    if (message.msgType === 0x0210 && !this.deaf) {
      assert.equal(data.length, 24);
      assert.equal(data.toString('latin1', 4, 11), this.version);
      const key = SESSION_KEYS[data[20]];
      const random = crypto.randomBytes(16);
      this.mark = data.subarray(0, 4);
      this.decipher = crypto.createDecipheriv('aes-128-cbc', key.subarray(0, 16),
        Buffer.from(random.map((value, index) => value ^ key[16 + index])));
      this.decipher.setAutoPadding(false);
      this.open = true;
      const body = Buffer.alloc(52);
      random.copy(body, 20);
      const answer = this.frame(0x0212, body);
      if (this.late) { this.late = false; this.held = answer; return []; }
      const answers = this.held ? [this.held, answer] : [answer];
      this.held = null;
      return answers;
    }
    if (message.msgType === 0x01f9) {
      const number = data.readUInt32LE(0), index = data.readUInt16LE(4), total = data.readUInt16LE(6);
      const refused = !this.open || !data.subarray(12, 16).equals(this.mark) ||
        data.readUInt16LE(8) !== 256 || data[10] !== this.version.charCodeAt(0) ||
        (index !== 0 && index !== this.next);
      if (!refused) {
        if (index === 0) { this.erased++; this.image = Buffer.alloc(0); }
        this.image = Buffer.concat([this.image, this.decipher.update(data.subarray(16))]);
        this.next = index + 1;
        if (this.next === total) this.open = false;
        if (this.lost.delete(index)) return [];
      } else this.open = false;
      const body = Buffer.alloc(8);
      body.writeUInt32LE(number, 0);
      body.writeUInt16LE(index, 4);
      body[6] = refused ? 1 : 0;
      return [this.frame(0x01fa, body)];
    }
    return [];
  }
}

// The older protocol, as https://github.com/armel/uv-tk11-firmware-custom/issues/1
// describes it: no key, shorter messages, and it restarts by itself. Its code was
// not read. answer: the size of its answer to a connection, 0 for none.
class Older extends Bootloader {
  constructor(version, answer, faults) {
    super(version, { always: true, ...faults });
    this.size = answer;
    this.raw = Buffer.concat([Buffer.from(version), Buffer.from('0002ffa501ff01ff01', 'hex')]);
  }

  ready() {
    return this.frame(0x01f8, Buffer.concat([Buffer.alloc(16), this.raw]));
  }

  reply(message) {
    const data = Buffer.from(message.data);
    if (this.restarted) return [];
    if (message.msgType === 0x0210 && data.length === 20) {
      assert.equal(hex(data), '34120000' + hex(this.raw));
      this.open = true;
      return this.size ? [this.frame(0x0212, Buffer.alloc(this.size))] : [];
    }
    if (message.msgType === 0x01f9 && data.length === 268 && this.open) {
      const index = data.readUInt16LE(4);
      assert.deepEqual([data.readUInt16LE(8), data.readUInt16LE(10)], [256, 0]);
      const refused = index !== 0 && index !== this.next;
      if (refused) this.open = false;
      else {
        if (index === 0) { this.erased++; this.image = Buffer.alloc(0); }
        this.image = Buffer.concat([this.image, data.subarray(12)]);
        this.next = index + 1;
        this.restarted = this.next === data.readUInt16LE(6);
        if (this.lost.delete(index)) return [];
      }
      const body = Buffer.alloc(8);
      data.copy(body, 0, 0, 6);
      body[6] = refused ? 1 : 0;
      return [this.frame(0x01fa, body)];
    }
    return [];
  }
}

function sourceBetween(from, to) {
  const start = flashSource.indexOf(from);
  const end = flashSource.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return flashSource.slice(start, end);
}

// The real flash code, with a port that is the bootloader above.
async function flash(boot, file, options = {}) {
  const events = [];
  const context = {
    bootloaderProtocol: protocol, radioProfileRegistry: profiles, tk11Firmware: firmware,
    crypto: crypto.webcrypto, performance, Uint8Array, Uint32Array, DataView,
    readBuffer: [], serialReadRevision: 0, serialLogQuiet: false, progressContainer: null,
    window: {}, hideChirpDriverOffer() {}, hideProgressSoon() {}, updateProgress() {},
    flashFirmwareK1: () => assert.fail('K1 path'), flashFirmwareK10: () => assert.fail('K10 path'),
    arrayToHex: hex,
    t: (key, ...values) => [key, ...values].join('|'),
    log: (text, level) => events.push([level, text])
  };
  const receive = bytes => {
    if (!bytes.length) return;
    context.readBuffer.push(...bytes);
    context.serialReadRevision++;
  };
  context.writer = { write: async packet => receive(boot.answer(packet)) };
  // It announces itself while nothing else happens, until it is connected.
  const pause = timeout => new Promise(resolve => setTimeout(() => {
    if (!boot.mark || boot.always) receive(boot.ready());
    resolve(true);
  }, Math.min(timeout, 2)));
  context.sleep = pause;
  context.waitForSerialRead = (revision, timeout) =>
    context.serialReadRevision !== revision ? Promise.resolve(true) : pause(timeout);
  const source = [
    sourceBetween('function refuseOtherRadioFirmware', '\n// Original UV-K1 / UV-K5 V3 implementation'),
    sourceBetween('const TK11_TRIES', '\nasync function waitForK10CalibrationResponse'),
    sourceBetween('function createMessage(', '\n}\n') + '\n}'
  ].join('\n').replace(/(const TK11_(?:ERASE|WRITE|CONNECT|OLDER)_TIMEOUT_MS =) \d+/g, '$1 60')
    .replace(/(const TK11_LATE_ANSWER_MS =) \d+/, '$1 20')
    .replaceAll('5000', '500');
  vm.runInNewContext(`${source}\nthis.run = flashFirmware;`, context);
  let error = null;
  try { await context.run(file, { count: false, ...options }); } catch (e) { error = e.message; }
  assert.equal(context.serialLogQuiet, false);
  return { error, events };
}

const v5 = faults => new Bootloader('5.00.01', { always: true, ...faults });
const v6 = faults => new Bootloader('6.00.01', faults);
const v4 = faults => new Bootloader('4.00.05', { always: true, ...faults });
const v7 = () => new Bootloader('7.00.01');
const v8 = () => new Bootloader('8.00.01');

test('flashes a TK11 through its bootloader', async t => {
  const written = {
    'Fusion, 6.x': [v6(), PLAIN, PADDED, 1],
    'Fusion, 5.x': [v5(), PLAIN, ENCRYPTED, 1],
    'encrypted Fusion, 6.x': [v6(), ENCRYPTED, PADDED, 1],
    'Fusion, 4.x': [v4(), PLAIN, ENCRYPTED, 1],
    'Fusion, 7.x': [v7(), PLAIN, PADDED, 1],
    'Fusion, 8.x': [v8(), PLAIN, PADDED, 1],
    'official file, 5.x': [v5(), OFFICIAL_5, ENCRYPTED, 1],
    'official file, 6.x': [v6(), OFFICIAL_6, PADDED, 1],
    'one answer lost, 6.x': [v6({ lost: [7] }), PLAIN, PADDED, 2],
    'two answers lost, 5.x': [v5({ lost: [3, 19] }), PLAIN, ENCRYPTED, 3],
    'connection answered late, 6.x': [v6({ late: true }), PLAIN, PADDED, 1],
    'connection answered late, 5.x': [v5({ late: true }), PLAIN, ENCRYPTED, 1],
    'connection answered late, 4.x': [v4({ late: true }), PLAIN, ENCRYPTED, 1],
    'older protocol, 4.00.03': [new Older('4.00.03', 8), PLAIN, ENCRYPTED, 1],
    'older protocol, 4.00.03, long answer': [new Older('4.00.03', 52), PLAIN, ENCRYPTED, 1],
    'older protocol, 4.00.03, silent': [new Older('4.00.03', 0), PLAIN, ENCRYPTED, 1],
    'older protocol, 4.00.03, one answer lost': [new Older('4.00.03', 8, { lost: [7] }), PLAIN, ENCRYPTED, 2],
    'older protocol, another 4.x': [new Older('4.01.02', 8), PLAIN, ENCRYPTED, 1]
  };
  for (const [name, [boot, file, expected, erased]] of Object.entries(written)) {
    await t.test(name, async () => {
      const { error } = await flash(boot, file);
      assert.equal(error, null);
      assert.equal(boot.image.toString('hex'), hex(expected));
      assert.equal(boot.erased, erased);
      assert.equal(boot.restarted, true);
    });
  }
});

test('sends nothing to a TK11 when the file does not suit it', async () => {
  const k1 = new Uint8Array(fs.readFileSync(path.join(root, 'assets/factory/quansheng.k1.stock.firmware.v7.03.01.bin')));
  for (const [boot, file, message] of [
    [v6(), k1, 'fwWrongRadio|UV-K1 / UV-K5 V3|TK11'],
    [v6(), new Uint8Array(4096).fill(7), 'tk11NotProgram'],
    [v6(), OFFICIAL_5, 'tk11OfficialMismatch|6'],
    [v5(), OFFICIAL_6, 'tk11OfficialMismatch|5'],
    [v5(), image(5120, 'F4HWN MULTIBOOT', ''), 'tk11FileLayout'],
    [v8(), OFFICIAL_5, 'tk11OfficialMismatch|8'],
    [new Bootloader('3.00.01'), PLAIN, 'tk11UnknownBootloader|3'],
    [new Bootloader('9.00.01'), PLAIN, 'tk11UnknownBootloader|9']
  ]) {
    const { error } = await flash(boot, file);
    assert.equal(error, message);
    assert.deepEqual(boot.heard, []);
  }
  // Nothing is written to a 4.x that does not answer, unless it is the known one.
  for (const silent of [v6({ deaf: true }), v4({ deaf: true }), new Older('4.01.02', 0)]) {
    assert.equal((await flash(silent, PLAIN)).error, 'tk11NoConnection');
    assert.ok(silent.heard.every(type => type === 0x0210));
    assert.equal(silent.erased, 0);
  }
  const lossy = v6({ lost: [1, 2, 3] });
  assert.equal((await flash(lossy, PLAIN)).error, 'tk11Incomplete');
  assert.equal(lossy.restarted, false);
});

// ---------------------------------------------
// The radio in normal use
// ---------------------------------------------
test('leaves alone the pages of the app pool that hold something else', async () => {
  const pool = tk11.storage.appPool;
  const counts = new Array(129).fill(0);
  counts[0] = 0x8000 | 900;     // settings of Fusion
  counts[1] = 300;              // an app, and its page 128, the last one
  counts[128] = 4000;
  counts[2] = 40;               // an install cut short, which had taken page 94
  counts[94] = 1200;
  counts[3] = 77;               // not known
  counts[100] = 900;            // nor this one, past the pages of the headers
  const blank = () => new Uint8Array(64).fill(0xff);
  const asked = [];
  const context = {
    appPool: () => pool, appSlotRegions: () => tk11.storage.appSlotRegions,
    appSlotStatuses: new Map([[1, 0], [2, 2], [3, 2]]), appSlotPages: new Map([[1, [128]]]),
    appPoolReserved: new Set(), appPoolUnknown: new Set(), MSG_FLASH_SURVEY: 0x0780, MSG_FLASH_SURVEY_RESP: 0x0781,
    FLASH_SURVEY_OURS: 0x8000, FLASH_SECTOR_SIZE: 0x1000, APP_HDR_SIZE: 64, flashAddress: String, t: key => key,
    slotCommand: async (type, request) => {
      const view = new DataView(request.buffer);
      const address = view.getUint32(0, true);
      assert.equal(view.getUint32(4, true), 1234);
      const first = (address - 0x17a000) / 0x1000;
      asked.push(first);
      const reply = Buffer.alloc(6 + 16 + 2);
      reply.writeUInt32LE(address, 0);
      reply[5] = 8;
      // After the last page come the journal and what is not ours.
      for (let i = 0; i < 8; i++) reply.writeUInt16LE(counts[first + i] ?? 5, 6 + 2 * i);
      return new Uint8Array(reply);
    },
    appReadChunk: async page => {
      if (page >= 96) throw new Error('bad slot');      // as the radio does
      return page === 2 ? blank() : new Uint8Array(64);
    },
    appReadPoolMap: async page => (page === 2 ? [94] : null)
  };
  vm.runInNewContext(`${sourceBetween('async function flashSurvey', '\nasync function slotInfo')}
    ${sourceBetween('async function appPoolSurvey', '\nasync function appCheckCompat')}
    this.survey = appPoolSurvey;`, context);
  await context.survey(1234);
  assert.equal(asked.length, 17);
  assert.deepEqual([...context.appPoolReserved], [0, 3, 100]);
  assert.deepEqual([...context.appPoolUnknown], [3, 100]);
});

// A radio with one app of 5000 bytes of code and 4000 of assets, whose map lists
// three pages; `content` is what these pages hold today.
function wholeCheck({ content = null, map = [128, 127, 126], status = 0, noisy = 0, refused = 0 } = {}) {
  const code = Uint8Array.from({ length: 5000 }, (_, index) => (index * 31) & 0xff);
  const assets = Uint8Array.from({ length: 4000 }, (_, index) => (index * 7 + 1) & 0xff);
  const image = new Uint8Array(4 * 0x1000).fill(0xff);
  image.set(assets.subarray(0, 0xf00), 0x100);
  image.set(code, 0x1000);
  image.set(assets.subarray(0xf00), 0x3000);
  content?.(image);
  const reads = [], writes = [];
  const context = {
    FLASH_SECTOR_SIZE: 0x1000, APP_IMG_OFFSET: 0x1000, APP_ASSET_OFFSET: 0x100,
    APP_ASSET_MAX: 0xf00, APP_READ_CHUNK: 128, APP_FLAG_LOG_MASK: 0xf0, APP_FLAG_LOG_SHIFT: 4,
    appInfo: async () => ({ status, hdr: { name: 'Earlier', codeSize: 5000, codeCrc32: zlib.crc32(code),
      assetSize: 4000, assetCrc16: zlib.crc32(assets) & 0xffff, flags: 1 } }),
    appReadPoolMap: async () => (writes.length ? null : map), appPool: () => tk11.storage.appPool,
    appWriteChunkRetry: async (slot, offset, ts, data) => { writes.push([slot, offset, hex(data)]); return 0; }, appSlotAddress: () => 0x17a000, flashAddress: String, log() {},
    appSlotLabel: slot => String(slot + 1), t: (key, ...values) => [key, ...values].join('|'),
    appReadChunk: async (slot, offset, ts, length) => {
      if (refused) throw Object.assign(new Error('status'), { appStatus: refused });
      reads.push(offset);
      const data = image.slice(offset, offset + length);
      if (reads.length <= noisy) data[0] ^= reads.length;
      return data;
    }
  };
  vm.runInNewContext(`${sourceBetween('function crc32Bytes', '\n// Derive the edition')}
    ${sourceBetween('function appPoolNeeds', '\nfunction appSlotAddress')}
    ${sourceBetween('async function appSpansMatch', '\nasync function appCheckCompat')}
    this.check = appDropWrongMap;`, context);
  return context.check(33, 1234).then(dropped => ({ dropped, error: null }), error => ({ error: error.message }))
    .then(result => ({ ...result, reads: reads.length, writes }));
}

test('voids the map of an app from an earlier flash layout before it is removed or replaced', async () => {
  const kept = async options => {
    const { error, writes, dropped } = await wholeCheck(options);
    assert.deepEqual({ error, writes, dropped }, { error: null, writes: [], dropped: false });
  };
  const voided = async options => {
    const { error, writes, dropped } = await wholeCheck(options);
    assert.deepEqual({ error, writes, dropped }, { error: null, writes: [[33, 0x64, '00000000']], dropped: true });
  };
  await kept();
  await voided({ content: image => image.fill(0xff, 0x1000) });
  await voided({ content: image => { image[0x3050] ^= 1; } });
  await voided({ map: [95] });
  await voided({ refused: 5 });
  // A cable that garbles an answer is not taken for a damaged app, nor any other refusal.
  await kept({ noisy: 45 });
  const lost = await wholeCheck({ refused: 8 });
  assert.deepEqual([lost.error, lost.writes], ['status', []]);
  // Without a map, only the header page goes: nothing to read.
  for (const options of [{ map: null }, { status: 2 }]) {
    const { error, reads, writes } = await wholeCheck({ content: image => image.fill(0), ...options });
    assert.deepEqual({ error, reads, writes }, { error: null, reads: 0, writes: [] });
  }
  // Asked before anything is erased.
  for (const [from, erase] of [['async function appDeleteFlow', 'await appErase('], ['async function appDeleteAllFlow', 'await appErase('],
    ['async function appInstallFlow', 'await appPoolWrite(']]) {
    const body = sourceBetween(from, '\n}\n');
    const steps = ['await appPoolSurvey(', 'await appPoolMakeRoom(', erase].map(step => body.indexOf(step));
    assert.ok(steps[0] > 0 && steps[0] < steps[1] && steps[1] < steps[2], from);
  }
});

test('removes the apps that cannot run any more, and the pages that no app lists', async () => {
  const run = async (unknown, broken = []) => {
    const steps = [];
    const context = {
      FLASH_SECTOR_SIZE: 0x1000, appPoolUnknown: new Set(unknown), appPoolReserved: new Set([0, ...unknown]),
      appSlotStatuses: new Map([[1, 0], [2, 2], [33, 0]]), appSlotRegions: () => tk11.storage.appSlotRegions,
      appDropWrongMap: async slot => { steps.push(`check ${slot}`); return broken.includes(slot); },
      appErase: async (slot, ts, exact) => { steps.push(`remove ${slot} ${exact}`); return 0; },
      appInfo: async () => ({}), appRenderRow() {}, appStatusText: String,
      appPoolSurvey: async () => { steps.push('survey'); },
      eraseExternalFlashSector: async address => { steps.push(address.toString(16)); },
      t: (key, ...values) => [key, ...values].join('|'), log: text => steps.push(text)
    };
    vm.runInNewContext(`${sourceBetween('async function appPoolMakeRoom', '\n// The radio erases the pages')}
      this.run = appPoolMakeRoom;`, context);
    await context.run(1234);
    return { steps, left: [...context.appPoolUnknown], reserved: [...context.appPoolReserved] };
  };
  assert.deepEqual(await run([]), { steps: [], left: [], reserved: [0] });
  assert.deepEqual(await run([3, 128]),
    { steps: ['check 1', 'check 33', 'tk11MakingRoom|8', '17d000', '1fa000'], left: [], reserved: [0] });
  assert.deepEqual((await run([3], [33])).steps, ['check 1', 'check 33', 'remove 33 true', 'survey', 'tk11MakingRoom|4', '17d000']);
});

const PICTURE = [0x5a, 0x5a, 0xbc, 0x9a, 0x00, 0x04, 1, 2, 3];
const sectors = (base, count, data) => Object.fromEntries(Array.from({ length: count }, (_, index) => [base + index * 0x1000, data]));
const FACTORY_FLASH = new Uint8Array(fs.readFileSync(path.join(root, 'assets/factory/TK11_External_Flash_Factory_Reconstructed.bin')));
// Fusion at its place: slot M, config M.
const SETTLED = { ...sectors(0x0c9000, 30, 'ours'), ...sectors(0x159000, 11, 'ours') };

// A radio that holds this, by address: bytes, or 'ours' for what Fusion lists.
function room(held, { runtimeProfile = tk11, slots = {}, mute = 0, running = 0 } = {}) {
  const steps = [];
  const context = {
    FLASH_SECTOR_SIZE: 0x1000, FLASH_SURVEY_OURS: 0x8000, MSG_REBOOT: 0x05dd, MSG_WRITE_EEPROM: 0x051d, MSG_WRITE_EEPROM_RESP: 0x051e,
    Uint8Array, sleep: async () => {}, performance: { now: () => 0 }, port: {}, readBuffer: [],
    toolsSerial: { isOwner: () => true }, slotEnd: () => 3, checkFlashLayout: async () => {},
    t: (key, ...values) => [key, ...values].join('|'), log: text => steps.push(text),
    createMessage: type => type, sendMessage: async type => { assert.equal(type, 0x05dd); steps.push('restart'); },
    connect: async ({ port }) => { steps.push('connect'); context.port = port; },
    requestDeviceInfo: async () => {
      if (mute-- > 0) { if (mute === 0) context.port = null; throw new Error('off'); }
      return { runtimeProfile, timestamp: 5678 };
    },
    slotInfo: async number => ({ status: slots[number] ?? 1 }),
    slotErase: async number => { steps.push(`slot ${number}`); return number === running ? 7 : 0; },
    slotStatusText: String, flashAddress: address => address.toString(16), updateProgress() {}, FLASH_WRITE_CHUNK: 128,
    slotWriteChunkRetry: async (number, offset, ts, data) => { steps.push(`write slot ${number} ${offset.toString(16)} ${data.length}`); return 0; },
    writeExternalFlashChunk: async (address, data) => { steps.push(`write ${address.toString(16)} ${data.length}`); },
    verifyExternalFlashSector: async (image, start, end) => { steps.push(`verify ${start.toString(16)}-${end.toString(16)}`); },
    slotProfileErase: async (number, ts) => { steps.push(`config ${number}`); return 0; },
    slotCommand: async (type, data) => { steps.push(`${type.toString(16)} ${hex(data)}`); },
    flashSurvey: async (base, count) => Array.from({ length: count }, (_, index) => {
      const data = held[base + index * 0x1000];
      return data === 'ours' ? 0x8000 : data?.length || 0;
    }),
    readExternalFlashChunk: async (address, length) => {
      const sector = new Uint8Array(0x1000).fill(0xff);
      sector.set(held[address & ~0xfff] || []);
      return sector.slice(address & 0xfff, (address & 0xfff) + length);
    },
    eraseExternalFlashSector: async address => { steps.push(address.toString(16)); }
  };
  vm.runInNewContext(`${sourceBetween('const TK11_SLOTS_BASE', '\nfunction clearSlotImage')}
    this.make = tk11MakeRoom; this.restore = restoreTk11Flash;`, context);
  const dev = { runtimeProfile, timestamp: 1234 };
  return { steps, make: async slot => (await context.make(slot, dev)).timestamp, restore: () => context.restore(FACTORY_FLASH, dev).then(() => null, error => error.message) };
}

test('makes room for a slot by itself, without a question', async () => {
  const makes = async (slot, held, options) => {
    const radio = room(held, options);
    return [await radio.make(slot), radio.steps];
  };
  // A new radio: nothing to do for slot 1; the picture of the original firmware goes for slot 2, without any file.
  const fresh = { ...SETTLED, 0x156000: PICTURE };
  assert.deepEqual((await makes(1, fresh)).slice(0, 2), [1234, []]);
  assert.deepEqual((await makes(2, fresh)).slice(0, 2), [1234, ['tk11MakingRoom|4', '156000']]);
  // Something in the place of slot M, or of config M: the radio restarts, and its new session goes on.
  const other = { ...sectors(0x159000, 11, 'ours'), 0x0d3000: [1], 0x0fa000: [2], 0x156000: PICTURE };
  assert.deepEqual((await makes(1, other)).slice(0, 2), [5678, ['tk11MakingRoom|8', 'd3000', 'fa000', 'rebooting', 'restart', 'rebootComplete']]);
  const moved = { ...sectors(0x0c9000, 30, 'ours'), ...sectors(0x164000, 11, 'ours'), 0x15a000: [1], 0x170000: [1] };
  assert.deepEqual((await makes(1, moved)).slice(0, 2), [5678, ['tk11MakingRoom|8', '15a000', '170000', 'rebooting', 'restart', 'rebootComplete']]);
  // Silent while it starts, and the cable lost once: the same port is opened again.
  assert.deepEqual((await makes(1, moved, { mute: 3 }))[1].slice(3), ['rebooting', 'restart', 'connect', 'rebootComplete']);
  // A whole slot, or a config of Fusion, that the radio no longer lists is not erased.
  assert.deepEqual((await makes(1, { ...SETTLED, 0x0f9000: [1] }, { slots: { 1: 0 } }))[1], []);
  const version = [...new Array(0x160).fill(0), ...Buffer.from('v8.0.0')];
  assert.deepEqual((await makes(1, { ...SETTLED, 0x16e000: version }))[1], []);
  // Nothing of Fusion is seen, or another radio: nothing is touched.
  assert.deepEqual((await makes(1, { 0x0f9000: [1], 0x156000: PICTURE })).slice(0, 2), [1234, []]);
  assert.deepEqual((await makes(1, { ...SETTLED, 0x0f9000: [1] }, { runtimeProfile: profiles.profiles.k10pro }))[1], []);
  assert.doesNotMatch(sourceBetween('const TK11_SLOTS_BASE', '\nfunction clearSlotImage'), /confirm\(|\.download|createElement/);
});

test('the factory restore of a TK11 empties what Fusion stored, and puts the original picture back', async () => {
  const reset = `51d 60a11000d2040000${'ff'.repeat(16)}`;
  const picture = to => Array.from({ length: 9 }, (_, index) => `write ${to(index * 128)} 128`);
  const run = async (held, options) => {
    const radio = room(held, options);
    return [await radio.restore(), radio.steps];
  };
  // Slot 2 was used: its place is the radio's, and the picture is written through it.
  const [error, steps] = await run({ ...SETTLED, 0x0f9000: 'ours', 0x129000: 'ours', 0x164000: 'ours', 0x17a000: [1], 0x1fa000: [1] });
  assert.equal(error, null);
  assert.deepEqual(steps, ['slot 2', 'slot 1', '17a000', '1fa000', 'config 1',
    ...picture(offset => `slot 2 ${(0x2d000 + offset).toString(16)}`), 'verify 156000-157000', reset]);
  // It never was: the sector is erased, whatever it holds, and written.
  assert.deepEqual((await run({ ...SETTLED, 0x12a000: [1], 0x156000: [1] }))[1],
    ['12a000', '156000', ...picture(offset => (0x156000 + offset).toString(16)), 'verify 156000-157000', reset]);
  // The radio keeps the slot that runs: slot 2 stops the restore before anything is erased, slot 1 does not.
  const both = { ...SETTLED, 0x0f9000: 'ours', 0x129000: 'ours', 0x17a000: [1] };
  assert.deepEqual(await run(both, { running: 2 }), ['tk11SlotRuns|2', ['slot 2']]);
  assert.equal((await run(both, { running: 1 }))[0], null);
  // Nothing of Fusion is seen: nothing is touched.
  assert.deepEqual(await run({ 0x0f9000: [1] }), ['flashReadError|c9000', []]);
});

test('the factory image of the TK11 only holds the original picture', () => {
  assert.equal(FACTORY_FLASH.length, tk11.storage.externalFlashSize);
  const filled = [];
  for (let address = 0; address < FACTORY_FLASH.length; address += 0x1000) {
    if (FACTORY_FLASH.subarray(address, address + 0x1000).some(value => value !== 0xff)) filled.push(address);
  }
  assert.deepEqual(filled, [0x156000]);
  assert.equal(hex(FACTORY_FLASH.subarray(0x156000, 0x156008)), '5a5abc9a00040000');
  assert.ok(FACTORY_FLASH.subarray(0x156408, 0x157000).every(value => value === 0xff));
});

const FACTORY_PROGRAM = new Uint8Array(fs.readFileSync(path.join(root, 'assets/factory/quansheng.tk11.stock.firmware.v5.00.19.bin')));

const FACTORY_TARGET = vm.runInNewContext(
  `${sourceBetween('const FACTORY_TARGETS', '\nfunction externalFlashStorageForDevice')} FACTORY_TARGETS.tk11;`);

test('comes with the official firmware of the TK11, in the form each bootloader needs', () => {
  for (const [data, size, sum] of [[FACTORY_FLASH, FACTORY_TARGET.flashSize, FACTORY_TARGET.flashSha256],
    [FACTORY_PROGRAM, FACTORY_TARGET.firmwareSize, FACTORY_TARGET.firmwareSha256]]) {
    assert.equal(data.length, size);
    assert.equal(sha(data), sum);
  }
  const forBoot = (major, options) => firmware.forBootloader(FACTORY_PROGRAM, major, options);
  const encrypted = forBoot(5, { factory: true });
  assert.deepEqual([encrypted.official, encrypted.form, encrypted.converted], [true, 'encrypted', false]);
  assert.deepEqual(forBoot(5).data, encrypted.data);
  const plain = forBoot(6, { factory: true });
  assert.deepEqual([plain.official, plain.form, plain.converted], [true, 'plain', true]);
  // The same program as the one code_key.py decrypts, then whole blocks.
  assert.equal(sha(plain.data.subarray(0, 358416)), '17a96e823fc24f50b3638c4ff48b0b4fb5c88a42549d73b17cf622b6de45c0c6');
  assert.ok(plain.data.length % 256 === 0 && plain.data.subarray(358416).every(value => value === 0xff));
  // A file that the user gives is still refused by the other bootloader.
  assert.throws(() => forBoot(6), { code: 'TK11_OFFICIAL_MISMATCH' });
  // It was never tried behind a 4.x. A file that the user gives for it is taken.
  assert.throws(() => forBoot(4, { factory: true }), { code: 'TK11_FACTORY_UNTRIED' });
  assert.deepEqual(forBoot(4).data, encrypted.data);
  for (const major of [7, 8]) assert.deepEqual(forBoot(major, { factory: true }).data, plain.data);
  for (const major of [3, 9]) assert.throws(() => forBoot(major, { factory: true }), { code: 'TK11_BOOTLOADER' });
});

test('writes the bundled official firmware through the bootloaders 5.x to 8.x', async () => {
  for (const boot of [v4(), new Older('4.00.03', 8)]) {
    assert.equal((await flash(boot, FACTORY_PROGRAM, { factory: true })).error, 'tk11FactoryUntried|4');
    assert.deepEqual(boot.heard, []);
  }
  for (const [boot, major] of [[v5(), 5], [v6(), 6], [v7(), 7], [v8(), 8]]) {
    const { error, events } = await flash(boot, FACTORY_PROGRAM, { factory: true });
    assert.equal(error, null);
    // The log names the bootloader that answered.
    assert.ok(events.some(([, text]) => text === `${major < 6 ? 'tk11FormEncrypted' : 'tk11FormPlain'}|${major}`));
    assert.equal(sha(boot.image), sha(firmware.forBootloader(FACTORY_PROGRAM, major, { factory: true }).data));
    assert.equal(boot.restarted, true);
  }
});

// The factory restore of a radio that runs Fusion or not.
async function factoryReset({ fusion = true, agrees = true, damaged = false, data = 'there' } = {}) {
  const steps = [];
  const context = {
    console: { warn() {} }, sleep: async () => {}, port: null, readBuffer: [],
    progressContainer: { style: {} }, updateProgress() {}, endToolsOperation: () => steps.push('end'),
    beginToolsOperation: () => ({}), connect: async () => { context.port = {}; }, disconnect: async () => { context.port = null; },
    t: (key, ...values) => [key, ...values].join('|'),
    log: (text, type) => { if (type === 'error') steps.push(text); },
    requestDeviceInfo: async () => {
      if (!fusion) throw new Error('timeout');
      return { runtimeProfile: tk11, timestamp: 1234 };
    },
    TK11_FACTORY_DATA: 0x1ff000, TK11_FACTORY_DATA_SIZE: 104,
    readExternalFlashChunk: async (address, length, timestamp) => {
      assert.deepEqual([address, length, timestamp], [0x1ff000, 104, 1234]);
      if (data === 'silent') throw new Error('no answer');
      return new Uint8Array(length).fill(data === 'blank' ? 0xff : 0x5a);
    },
    showFactoryResetModal: async step => { steps.push(step); return agrees; },
    fetchVerifiedBinary: async url => {
      if (damaged) throw new Error('damaged');
      steps.push(path.basename(url).slice(0, 14));
      return url.includes('stock.firmware') ? FACTORY_PROGRAM : FACTORY_FLASH;
    },
    restoreTk11Flash: async image => { assert.equal(image, FACTORY_FLASH); steps.push('erase and restore'); },
    flashFirmware: async (data, options) => {
      assert.equal(data, FACTORY_PROGRAM);
      assert.deepEqual({ ...options }, { count: false, factory: true });
      steps.push('flash');
    }
  };
  await vm.runInNewContext(`${sourceBetween('async function runTk11Reset', '\nfactoryResetButtons.forEach')}
    runTk11Reset(target);`, Object.assign(context, { target: FACTORY_TARGET }));
  assert.equal(steps.pop(), 'end');
  return steps;
}

test('the factory restore of a TK11 never asks for a file', async () => {
  const images = ['TK11_External_', 'quansheng.tk11'];
  // Everything is read and checked before the erase, the program comes last.
  assert.deepEqual(await factoryReset(), ['confirm', ...images, 'erase and restore', 'dfu', 'flash']);
  assert.deepEqual(await factoryReset({ fusion: false }), ['confirm', ...images, 'dfu', 'flash']);
  assert.deepEqual(await factoryReset({ agrees: false }), ['confirm']);
  assert.deepEqual(await factoryReset({ damaged: true }), ['confirm', 'factoryResetError|damaged']);
  // A radio without its factory data, or that does not show them, keeps Fusion: nothing is asked nor erased.
  assert.deepEqual(await factoryReset({ data: 'blank' }), ['factoryResetError|tk11NoFactoryData|TK11']);
  assert.deepEqual(await factoryReset({ data: 'silent' }), ['factoryResetError|no answer']);
  // They cannot be read without Fusion.
  assert.deepEqual(await factoryReset({ fusion: false, data: 'blank' }), ['confirm', ...images, 'dfu', 'flash']);
  assert.match(flashSource, /const TK11_FACTORY_DATA = 0x1ff000;/);
  assert.match(flashSource, /const TK11_FACTORY_DATA_SIZE = 104;/);
  const workflow = sourceBetween('// ========== GUIDED FACTORY SOFTWARE RESTORE', '\nfactoryResetButtons.forEach');
  assert.doesNotMatch(workflow, /createElement|arrayBuffer|\.files/);
  assert.match(sourceBetween('async function flashFirmwareTK11', '\n}\n'), /forBootloader\(fw, parseInt\(info\.version, 10\), \{ factory: options\.factory \}\)/);
});

// A button, a box or a text of the page.
function element(values = {}) {
  const listeners = {};
  const classes = new Set();
  return {
    hidden: false, disabled: false, checked: false, textContent: '', dataset: {}, listeners,
    classList: { add: name => classes.add(name), remove: name => classes.delete(name),
      toggle() {}, contains: name => classes.has(name) },
    setAttribute() {}, focus() {},
    addEventListener: (type, handler) => { listeners[type] = handler; },
    // As in a browser: a disabled button ignores the click.
    click() { if (!this.disabled) listeners.click(); },
    tick(checked) { this.checked = checked; listeners.change(); },
    ...values
  };
}

test('a TK11 is only flashed once its user has agreed, for each file', () => {
  const context = {
    bootloaderProtocol: protocol, firmwareData: null, firmwareForTk11: false,
    flashBtn: element(), flashTk11Agree: element(), flashTk11Agreement: element(),
    serialSupported: true, activeOperationToken: null, slotUpdateDownloadPending: false,
    toolsReconnect: { isActive: () => false, isAttempting: () => false },
    slotNormalizeName: () => '', slotNameInput: null, slotMeta: { name: '' }
  };
  const source = [
    sourceBetween('function updateFlashButton()', '\n// ========== CALIBRATION FILE INPUT'),
    `${sourceBetween('function updateActionButtons()', '\n  if (flashSteps)')}\n}`
  ].join('\n');
  vm.runInNewContext(`${source}\nthis.load = file => { firmwareData = file; updateFlashButton(); };`, context);
  const state = () => [!context.flashTk11Agreement.hidden, !context.flashBtn.disabled];   // box shown, button ready
  context.load(null);
  assert.deepEqual(state(), [false, false]);
  for (const file of [PLAIN, ENCRYPTED, OFFICIAL_5, FACTORY_PROGRAM]) {
    context.load(file);
    assert.deepEqual(state(), [true, false]);
    context.flashTk11Agree.tick(true);
    assert.deepEqual(state(), [true, true]);
  }
  context.flashTk11Agree.tick(false);
  assert.deepEqual(state(), [true, false]);
  // The other radios are not asked anything. A file nothing recognises is refused by a TK11.
  const k1 = new Uint8Array(fs.readFileSync(path.join(root, 'assets/factory/quansheng.k1.stock.firmware.v7.03.01.bin')));
  for (const file of [k1, new Uint8Array(4096).fill(7), new Uint8Array(3), new Uint8Array(0)]) {
    context.load(file);
    assert.deepEqual(state(), [false, true]);
  }
});

test('the factory restore of a TK11 only starts once its user has agreed', async () => {
  const names = ['Modal', 'Title', 'Body', 'Close', 'CancelBtn', 'ConfirmBtn', 'Agree', 'Agreement'];
  const page = Object.fromEntries(names.map(name => [`factoryReset${name}`, element()]));
  const context = {
    ...page, t: key => key, requestAnimationFrame() {},
    document: { activeElement: null, contains: () => false, body: { style: {} } }
  };
  vm.runInNewContext(`${sourceBetween('let factoryResetModalResolve', '\n// ========== GUIDED FACTORY SOFTWARE RESTORE')}
    this.show = showFactoryResetModal;`, context);
  const { factoryResetAgree: box, factoryResetAgreement: label, factoryResetConfirmBtn: go, factoryResetCancelBtn: cancel } = page;
  let answer = null;
  const show = (step, target) => { answer = null; context.show(step, target).then(value => { answer = value; }); };
  const settled = async () => { await null; await null; return answer; };

  show('confirm', FACTORY_TARGET);
  assert.deepEqual([label.hidden, go.disabled], [false, true]);
  go.click();
  assert.equal(await settled(), null);          // still waiting for the box
  box.tick(true);
  go.click();
  assert.equal(await settled(), true);
  // Asked only once in a restore, and again for the next one.
  show('dfu', FACTORY_TARGET);
  assert.deepEqual([label.hidden, go.disabled], [true, false]);
  go.click();
  assert.equal(await settled(), true);
  show('confirm', FACTORY_TARGET);
  assert.deepEqual([box.checked, go.disabled], [false, true]);
  cancel.click();
  assert.equal(await settled(), false);
  // The other radios are not asked anything, nor a browser that cannot do it.
  for (const [step, target] of [['confirm', { label: 'UV-K1', profileId: 'k1k5v3' }], ['unsupported', FACTORY_TARGET]]) {
    show(step, target);
    assert.deepEqual([label.hidden, go.disabled], [true, false]);
    go.click();
    assert.equal(await settled(), true);
  }
});

test('offers each radio the community versions that are for it', () => {
  const catalog = require('../js/app-catalog.js');
  const entry = (id, radios, more) => ({ id, name: id, version: '2.0', file: `apps/${id}/2.0/${id}.app`, category: 'tools',
    author: 'F4XYZ', description: 'Something.', size: 1500, codeSize: 1200, assetSize: 0, sha256: 'b'.repeat(64), radios, ...more });
  const legacy = radios => ({ hdr: 2, legacy: { version: '1.0', file: 'apps/kept/1.0/kept.app', size: 1500, codeSize: 1200,
    assetSize: 0, sha256: 'c'.repeat(64), hdr: 1, radios } });
  const apps = catalog.listCommunityApps({ format: 1, apps: [
    entry('before'),                                     // published before the form asked
    entry('both', ['k1k5v3', 'k10pro', 'tk11']),
    entry('gps', ['k10pro']),                            // uses the hardware of the UV-K10 Pro
    entry('kept', ['k10pro'], legacy(['k1k5v3', 'k10pro', 'tk11'])),   // its earlier version did not
    entry('only', ['tk11'])
  ] });
  const shown = (radio, storage = { pool: true, apiLevel: 5 }) => apps.map(app => catalog.communityAppFor(app, storage, radio))
    .filter(Boolean).map(app => `${app.id} ${app.metadata.version}`);
  assert.deepEqual(shown('tk11'), ['both 2.0', 'kept 1.0', 'only 2.0']);
  assert.deepEqual(shown('tk11', null), shown('tk11'));
  assert.deepEqual(shown('k1k5v3'), ['before 2.0', 'both 2.0', 'kept 1.0']);
  assert.deepEqual(shown('k10pro'), ['before 2.0', 'both 2.0', 'gps 2.0', 'kept 2.0']);
  assert.deepEqual(shown('k1k5v3', { pool: false, apiLevel: 0 }), ['before 2.0', 'both 2.0', 'kept 1.0']);
  // Before any radio, all of them.
  assert.equal(shown(null).length, apps.length);
  assert.equal(shown(null, null).length, apps.length);
  const page = read('js/app-catalog.js');
  assert.match(page, /communityAppFor\(app, communityStorage, radioId\)/);
  // The radio is known after the list was read: the updates of the Installed tab
  // follow too, also for a UV-K1, whose official catalog was already the one read.
  assert.match(page.slice(page.indexOf('function followRadio')),
    /^[\s\S]{0,200}radioId = profileId;[\s\S]{0,200}publishCommunity\(\);[\s\S]{0,200}if \(source === catalogSource\) return;/);
});

// The slots, the configs and the apps are at places that depend on the firmware.
function layoutCheck(answer, runtimeProfile = tk11) {
  const asked = [];
  const context = {
    MSG_FLASH_SURVEY: 0x0780, MSG_FLASH_SURVEY_RESP: 0x0781, FLASH_SURVEY_SIZES: 0xffffffff,
    SLOT_END: 5, t: (key, ...values) => [key, ...values].join('|'),
    slotCommand: async (type, request) => {
      asked.push(hex(request));
      const reply = Buffer.alloc(6 + 2 * answer.length);
      reply.writeUInt32LE(0xffffffff, 0);
      reply[4] = answer.length ? 0 : 8;
      reply[5] = answer.length;
      answer.forEach((value, index) => reply.writeUInt16LE(value, 6 + 2 * index));
      return new Uint8Array(reply);
    }
  };
  vm.runInNewContext(`${sourceBetween('function slotEnd', '\nasync function slotInfo')}
    this.check = checkFlashLayout; this.end = slotEnd;`, context);
  return context.check({ runtimeProfile, timestamp: 1234 })
    .then(() => null, error => error.message)
    .then(error => ({ error, asked, end: context.end(runtimeProfile) }));
}

test('only writes slots, configs and apps to a radio with the layout it knows', async () => {
  assert.equal(tk11.storage.layoutVersion, 2);
  assert.deepEqual(await layoutCheck([512, 20000, 2]), { error: null, asked: ['ffffffffd2040000'], end: 3 });
  assert.equal((await layoutCheck([512, 20000])).error, 'tk11RadioLayout|1|2');
  assert.equal((await layoutCheck([512, 20000, 3])).error, 'tk11RadioLayout|3|2');
  assert.equal((await layoutCheck([])).error, 'slotsTimeout');
  // The other radios are not asked anything, and keep their four slots.
  for (const profile of [profiles.profiles.k1k5v3, profiles.profiles.k10pro, null]) {
    assert.deepEqual(await layoutCheck([], profile), { error: null, asked: [], end: 5 });
  }
  // Asked before anything is erased.
  for (const [from, to, erase] of [
    ['async function slotEraseFlow', '\n}\n', 'await tk11MakeRoom('],
    ['async function slotResetConfigFlow', '\n}\n', 'await slotProfileErase('],
    ['async function slotWriteFlow', '\n}\n', 'await tk11MakeRoom('],
    ['async function appsProbe', '\n}\n', 'return firstInfo']
  ]) {
    const body = sourceBetween(from, to);
    const check = body.indexOf('await checkFlashLayout(');
    assert.ok(check > 0 && check < body.indexOf(erase), from);
  }
});

test('shows the two slots of a TK11, and the four of the other radios', () => {
  const rows = [1, 2, 3, 4].map(slot => ({ dataset: { slot: String(slot) }, hidden: false }));
  const options = [1, 2, 3, 4].map(slot => ({ value: String(slot), hidden: false, disabled: false }));
  let active = tk11;
  const context = {
    SLOT_FIRST: 1, SLOT_END: 5, slotStatuses: [null, 0, 0, 1, 1],
    radioProfileRegistry: { active: () => active },
    slotsTableBody: { querySelectorAll: () => rows }, slotTargetSelect: { value: '4', options }
  };
  vm.runInNewContext(`${sourceBetween('function slotEnd', '\n// TK11: the places of the slots')}
    ${sourceBetween('function slotFitRadio', '\nasync function slotRefreshFlow')}
    this.fit = slotFitRadio; this.pick = slotPickDefaultTarget;`, context);
  const shown = () => [rows, options].map(list => list.filter(item => !item.hidden && !item.disabled).length);
  context.fit();
  assert.deepEqual(shown(), [2, 2]);
  assert.equal(context.slotTargetSelect.value, '1');
  context.pick();                       // none is empty: never slot 3
  assert.equal(context.slotTargetSelect.value, '1');
  active = profiles.profiles.k10pro;
  context.fit();
  assert.deepEqual(shown(), [4, 4]);
  context.pick();
  assert.equal(context.slotTargetSelect.value, '3');
});

test('the zones of the TK11 are those of flash_layout.h', () => {
  const { appRegionBase, appPool, appSlotRegions, firmwareImageMax, protectedRanges } = tk11.storage;
  assert.equal(appSlotRegions[0].base, appRegionBase);
  assert.equal(appRegionBase + appPool.pages * appPool.sectorSize, 0x1fb000);   // the journal
  assert.equal(firmwareImageMax, firmware.IMAGE_MAX);
  assert.ok(protectedRanges[0].end <= 0x0b0000);
  // Slot M at 0x0C9000: the picture of the original firmware is in slot 2.
  const slots = Number(flashSource.match(/TK11_SLOTS_BASE = (0x\w+)/)[1]);
  assert.equal(slots, 0x0c9000);
  assert.equal(Math.floor((0x156000 - slots) / (firmwareImageMax + 0x1000)), 2);
});

test('the TK11 reads its own apps, or those of the UV-K1 that work on it', async () => {
  const catalog = require('../js/app-catalog.js');
  const own = catalog.catalogSourceFor('tk11');
  const k1 = catalog.catalogSourceFor('k1k5v3');
  assert.equal(own.repo, 'armel/uv-tk11-firmware-custom');
  assert.equal(catalog.appManualURL('rflog', own.manuals), catalog.appManualURL('rflog', k1.repo));

  const asked = [];
  const answers = repos => async ({ repo }) => {
    asked.push(repo);
    if (!repos.includes(repo)) throw new Error('HTTP 404');
    return [repo];
  };
  // Nothing is left out of its own repository, which has its own Flash Map.
  assert.deepEqual(await catalog.readVersions(own, answers([own.repo, k1.repo])), { source: own, versions: [own.repo] });
  assert.deepEqual(asked.splice(0), [own.repo]);
  assert.equal(catalog.appsFor(own, [{ id: 'flashmap' }]).length, 1);
  const { source } = await catalog.readVersions(own, answers([k1.repo]));
  assert.deepEqual(asked.splice(0), [own.repo, k1.repo]);
  assert.equal(source.repo, k1.repo);
  await assert.rejects(catalog.readVersions(own, answers([])), /404/);
  asked.length = 0;
  await assert.rejects(catalog.readVersions(k1, answers([own.repo])), /404/);
  assert.deepEqual(asked, [k1.repo]);

  const names = ['APRS', 'ATISRX', 'BroadcastFM', 'DSCRX', 'POCSAGRX', 'RFLog', 'Tetris', 'ACARSRX', 'AFScope', 'CWKeyer', 'FlashMap', 'SondeRS41', 'SSTV'];
  const apps = catalog.listApps(names.map(name => ({ type: 'file', name: `${name}.app`, download_url: 'https://x' })));
  assert.deepEqual(catalog.appsFor(source, apps).map(app => app.name).sort(),
    ['ACARSRX.app', 'APRS.app', 'ATISRX.app', 'BroadcastFM.app', 'DSCRX.app', 'POCSAGRX.app', 'RFLog.app', 'Tetris.app']);
  assert.equal(catalog.appsFor(catalog.catalogSourceFor('k1k5v3'), apps).length, names.length);
});

test('ACARS RX is the build of the TK11, for the TK11 only', () => {
  const catalog = require('../js/app-catalog.js');
  const own = catalog.catalogSourceFor('tk11');
  const k1 = catalog.listApps([{ type: 'file', name: 'ACARSRX.app', size: 4116, download_url: 'https://k1/ACARSRX.app' }]);
  for (const profile of ['k1k5v3', 'k10pro']) {
    assert.deepEqual(catalog.appsFor(catalog.catalogSourceFor(profile), k1), k1);
  }
  assert.deepEqual(catalog.appsFor(own, k1), k1);          // its own repository needs no help

  const [app, ...others] = catalog.appsFor(own.standIn, k1);
  assert.deepEqual(others, []);
  assert.equal(app.id, 'acarsrx');
  const file = fs.readFileSync(path.join(__dirname, '..', app.url));
  assert.equal(file.length, app.size);
  assert.equal(catalog.parseAppHeader(file).name, 'ACARS RX');
  assert.ok(file.readUInt32LE(56) & 0x80000000, 'APP_CAP_TK11: another radio refuses it');
});

test('the RF log of the TK11 can be read and exported', () => {
  assert.equal(tk11.features.rfLog, true);
});

test('nothing rewrites the flash of a TK11 but what its firmware accepts', () => {
  assert.equal(tk11.features.externalFlashRestore, false);
  const restore = sourceBetween('// ========== RESTORE EXTERNAL FLASH', '// ========== RESTORE CALIBRATION');
  assert.ok(restore.indexOf("activeRadioSupports('externalFlashRestore')") < restore.indexOf('eraseExternalFlashSector'));
  const reset = sourceBetween('async function runTk11Reset', '\nfactoryResetButtons.forEach');
  assert.doesNotMatch(reset, /eraseExternalFlashSector|writeExternalFlashChunk/);
});
