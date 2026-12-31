'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'js');
const profileSource = fs.readFileSync(path.join(root, 'radio-profiles.js'), 'utf8');
const tk11Source = fs.readFileSync(path.join(root, 'tk11-firmware.js'), 'utf8');
const protocolSource = fs.readFileSync(path.join(root, 'bootloader-protocol.js'), 'utf8');

function loadModules() {
  const events = [];
  class TestCustomEvent {
    constructor(type, options) {
      this.type = type;
      this.detail = options?.detail;
    }
  }
  const context = {
    window: { dispatchEvent: event => events.push(event) },
    CustomEvent: TestCustomEvent,
    TextDecoder,
    TextEncoder
  };
  vm.runInNewContext(profileSource, context);
  vm.runInNewContext(tk11Source, context);
  vm.runInNewContext(protocolSource, context);
  return {
    profiles: context.window.UVStudioRadioProfiles,
    protocol: context.window.UVStudioBootloaderProtocol,
    events
  };
}

function commandPayload(type, data) {
  const bytes = data || new Uint8Array(0);
  const payload = new Uint8Array(4 + bytes.length);
  const view = new DataView(payload.buffer);
  view.setUint16(0, type, true);
  view.setUint16(2, bytes.length, true);
  payload.set(bytes, 4);
  return payload;
}

function beaconData(version) {
  const data = new Uint8Array(32);
  data.set(Uint8Array.from({ length: 16 }, (_, index) => index));
  data.set(new TextEncoder().encode(version), 16);
  return data;
}

test('maps each bootloader beacon to one central radio profile', () => {
  const { profiles } = loadModules();
  assert.equal(profiles.fromBootloaderBeacon(0x0518).id, 'k1k5v3');
  assert.equal(profiles.fromBootloaderBeacon(0x02c0).id, 'k10pro');
  assert.equal(profiles.fromBootloaderBeacon(0xffff), null);
});

test('confirms the model family with the bootloader major version', () => {
  const { profiles } = loadModules();
  assert.equal(profiles.matchesBootloaderVersion('k1k5v3', '7.03.01'), true);
  assert.equal(profiles.matchesBootloaderVersion('k1k5v3', '8.02.05'), false);
  assert.equal(profiles.matchesBootloaderVersion('k10pro', '8.02.05'), true);
  assert.equal(profiles.matchesBootloaderVersion('k10pro', '9.00.00'), true);
  assert.equal(profiles.matchesBootloaderVersion('k10pro', '7.03.01'), false);
});

test('uses the established CRC for each radio family', () => {
  const { profiles, protocol } = loadModules();
  const canonical = new TextEncoder().encode('123456789');
  assert.equal(protocol.calculateCrc(profiles.profiles.k1k5v3, canonical), 0x31c3);
  assert.equal(protocol.calculateCrc(profiles.profiles.k10pro, canonical), 0x906e);
});

test('auto-detects UV-K1 and UV-K5 V3 beacons', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k1k5v3;
  const packet = protocol.encodePacket(
    profile,
    commandPayload(profile.bootloader.commands.beacon, beaconData('7.00.07'))
  );
  const buffer = [0x00, 0x55, ...packet];
  const message = protocol.consumePacket(buffer);
  const beacon = protocol.parseBeacon(message);
  assert.equal(message.profile.id, 'k1k5v3');
  assert.equal(message.msgType, 0x0518);
  assert.equal(new TextDecoder().decode(message.data.slice(16, 23)), '7.00.07');
  assert.equal(beacon.version, '7.00.07');
  assert.equal(buffer.length, 0);
});

test('auto-detects UV-K1 and UV-K5 V3 beacons without a CRC, over USB-C and the cable', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k1k5v3;
  const packet = protocol.encodePacket(
    profile,
    commandPayload(profile.bootloader.commands.beacon, beaconData('7.02.02'))
  );
  assert.equal(packet.length, 44);
  // Bootloader 7.02.02: 0xffff obfuscated over USB-C, as is over the UART.
  const footers = { usb: [0xff ^ 0x2e, 0xff ^ 0x91], uart: [0xff, 0xff] };
  for (const [link, footer] of Object.entries(footers)) {
    const frame = Array.from(packet);
    frame.splice(40, 2, ...footer);
    const message = protocol.consumePacket(frame);
    assert.equal(message?.profile.id, 'k1k5v3', link);
    assert.equal(message.placeholderCrc, true, link);
    assert.equal(protocol.parseBeacon(message).version, '7.02.02', link);
  }
  // Any other CRC is still refused.
  const damaged = Array.from(packet);
  damaged.splice(40, 2, 0x12, 0x34);
  assert.equal(protocol.consumePacket(damaged), null);
});

test('auto-detects UV-K10 Pro beacons', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k10pro;
  const packet = protocol.encodePacket(
    profile,
    commandPayload(profile.bootloader.commands.beacon, beaconData('8.02.05'))
  );
  const message = protocol.consumePacket(Array.from(packet));
  const beacon = protocol.parseBeacon(message);
  assert.equal(message.profile.id, 'k10pro');
  assert.equal(message.msgType, 0x02c0);
  assert.equal(message.crcValid, true);
  assert.equal(beacon.version, '8.02.05');
});

test('rejects a beacon whose payload no longer matches its CRC', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k10pro;
  const packet = protocol.encodePacket(
    profile,
    commandPayload(profile.bootloader.commands.beacon, beaconData('8.02.05'))
  );
  packet[8] ^= 0x01;
  assert.equal(protocol.consumePacket(Array.from(packet)), null);
});

test('normalizes and validates a UV-K10 Pro application image', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k10pro;
  const image = new Uint8Array(1025).fill(0xff);
  const view = new DataView(image.buffer);
  view.setUint32(0, 0x20003e00, true);
  view.setUint32(4, profile.bootloader.appBase + 0xd5, true);

  const prepared = protocol.prepareFirmware(profile, image);
  assert.equal(prepared.originalLength, 1025);
  assert.equal(prepared.totalBlocks, 480);
  assert.equal(prepared.image.length, 0x1e000);
  assert.equal(prepared.image[1024], 0xff);
  assert.equal(prepared.image.at(-1), 0xff);
});

test('extracts the K10 application from a full internal-flash dump', () => {
  const { profiles, protocol } = loadModules();
  const profile = profiles.profiles.k10pro;
  const dump = new Uint8Array(0x20000).fill(0xff);
  const view = new DataView(dump.buffer);
  view.setUint32(0x2000, 0x20003e00, true);
  view.setUint32(0x2004, profile.bootloader.appBase + 0xd5, true);

  const prepared = protocol.prepareFirmware(profile, dump);
  assert.equal(prepared.slicedFullDump, true);
  assert.equal(prepared.image.length, 0x1e000);
});

test('defines the dedicated K10 RFPARA calibration profile', () => {
  const { profiles } = loadModules();
  const profile = profiles.profiles.k10pro;
  assert.equal(profile.features.firmwareFlash, true);
  assert.equal(profile.features.calibrationDump, true);
  assert.equal(profile.features.calibrationRestore, true);
  assert.equal(profile.features.logoDump, true);
  assert.equal(profile.features.logoUpload, true);
  assert.equal(profile.features.externalFlash, true);
  assert.equal(profile.features.factoryRestore, true);
  assert.equal(profile.runtimeModelId, 2);
  assert.equal(profile.calibration.transport, 'k10-rfpara');
  assert.equal(profile.calibration.formatId, 2);
  assert.equal(profile.calibration.physicalBase, 0x020000);
  assert.equal(profile.calibration.size, 0x1000);
  assert.equal(profile.calibration.sectorSpan, 0x1000);
  assert.equal(profile.calibration.chunkSize, 128);
  assert.equal(profile.storage.externalFlashSize, 0x400000);
  assert.equal(profile.storage.externalFlashDownloadName, 'uv-k10pro-external-flash.bin');
  assert.equal(profile.storage.managedRegionBase, 0x200000);
  assert.equal(profile.storage.bootLogoBase, 0x200000);
  assert.equal(profile.storage.bootLogoSize, 0x1000);
  assert.equal(profile.storage.rxtxLogBase, 0x201000);
  assert.equal(profile.storage.rxtxLogSize, 0x8000);
  assert.equal(profile.storage.alignmentBase, 0x209000);
  assert.equal(profile.storage.alignmentSize, 0x1000);
  assert.equal(profile.storage.firmwareSlotBase, 0x20a000);
  assert.equal(profile.storage.firmwareSlotStride, 0x20000);
  assert.equal(profile.storage.firmwareSlotCount, 5);
  assert.equal(profile.storage.configBankBase, 0x2aa000);
  assert.equal(profile.storage.configBankStride, 0x10000);
  assert.equal(profile.storage.configBankCount, 4);
  assert.equal(profile.storage.stateBase, 0x2ea000);
  assert.equal(profile.storage.stateSectorSize, 0x1000);
  assert.equal(profile.storage.stateCopyCount, 2);
  assert.equal(profile.storage.appRegionBase, 0x2ec000);
  assert.equal(profile.storage.appActiveSlotCount, 192);
  // The app pool: slot n is the app whose header is page n (0x2EC000 + n * 4 KiB).
  assert.deepEqual(
    Array.from(profile.storage.appSlotRegions, region => ({ ...region })),
    [
      { kind: 'standard', first: 0, count: 192, base: 0x2ec000,
        slotSize: 0x1000, codeMax: 0x40000, direction: 1 }
    ]
  );
  assert.deepEqual({ ...profile.storage.appPool }, {
    pages: 384, slots: 192, sectorSize: 0x1000, mapOffset: 0x64, mapMax: 64, hdrVersion: 2, apiLevel: 5
  });
  assert.equal(profile.storage.assetRegionBase, 0x3ec000);
  assert.equal(profile.storage.assetSlotSize, 0x4000);
  assert.equal(profile.storage.assetSlotCount, 5);
  assert.equal(profile.logo.transport, 'eeprom');
  assert.equal(profile.logo.logicalOffset, 0xc000);
  assert.equal(profile.logo.physicalBase, 0x200000);
  assert.equal(profile.logo.headerSize, 8);
  assert.equal(profile.logo.bitmapSize, 1024);
  assert.equal(profile.logo.chunkSize, 16);
  assert.equal(profile.logo.downloadName, 'uv-k10pro-logo.png');
  assert.deepEqual(
    Array.from(profile.storage.protectedRanges, range => [range.start, range.end]),
    [[0x020000, 0x021000]]
  );
  assert.equal(profile.storage.bootLogoBase + profile.storage.bootLogoSize,
    profile.storage.rxtxLogBase);
  assert.equal(profile.storage.rxtxLogBase + profile.storage.rxtxLogSize,
    profile.storage.alignmentBase);
  assert.equal(profile.storage.alignmentBase + profile.storage.alignmentSize,
    profile.storage.firmwareSlotBase);
  assert.equal(profile.storage.firmwareSlotBase +
    profile.storage.firmwareSlotCount * profile.storage.firmwareSlotStride,
    profile.storage.configBankBase);
  assert.equal(profile.storage.configBankBase +
    profile.storage.configBankCount * profile.storage.configBankStride,
    profile.storage.stateBase);
  assert.equal(profile.storage.stateBase +
    profile.storage.stateCopyCount * profile.storage.stateSectorSize,
    profile.storage.appRegionBase);
  // The app pool: 256 pages up to the firmware assets, 128 down from the
  // offline maps (0x160000) to 0x0E0000; the header pages in the low region.
  const pool = profile.storage.appPool;
  const lowPages = 256;
  assert.equal(profile.storage.appRegionBase + lowPages * pool.sectorSize,
    profile.storage.assetRegionBase);
  assert.equal(0x160000 - (pool.pages - lowPages) * pool.sectorSize, 0x0e0000);
  assert.ok(pool.slots <= lowPages);
  assert.equal(profile.storage.assetRegionBase +
    profile.storage.assetSlotCount * profile.storage.assetSlotSize,
    profile.storage.externalFlashSize);
});

test('keeps the legacy K1 and K5 V3 calibration format unchanged', () => {
  const { profiles } = loadModules();
  const profile = profiles.profiles.k1k5v3;
  assert.equal(profile.features.calibrationDump, true);
  assert.equal(profile.features.calibrationRestore, true);
  assert.equal(profile.features.logoDump, true);
  assert.equal(profile.features.logoUpload, true);
  assert.equal(profile.runtimeModelId, 1);
  assert.equal(profile.calibration.transport, 'eeprom');
  assert.equal(profile.calibration.size, 512);
  assert.equal(profile.calibration.chunkSize, 16);
  assert.equal(profile.calibration.downloadName, 'calibration.dat');
  assert.equal(profile.storage.externalFlashSize, 0x200000);
  assert.equal(profile.storage.appRegionBase, 0x102000);
  // The firmware version and a probe of slot 64 set the slot count.
  assert.equal(profile.storage.appActiveSlotCount, undefined);
  assert.deepEqual(
    Array.from(profile.storage.appSlotRegions, region => ({ ...region })),
    [
      { kind: 'standard', first: 0, count: 64, base: 0x102000,
        slotSize: 0x2000, codeMax: 0x1000, direction: 1 },
      { kind: 'super', first: 64, count: 16, top: 0x1ca000,
        slotSize: 0x4000, codeMax: 0x3000, direction: -1 }
    ]
  );
  const [standardApps, superApps] = profile.storage.appSlotRegions;
  // Classic slots end at 0x182000; 24 KiB free, the 8 KiB APRS log at
  // 0x188000, then the super slots up to the firmware assets (0x1CA000).
  assert.equal(standardApps.base + standardApps.count * standardApps.slotSize, 0x182000);
  assert.equal(superApps.top - superApps.count * superApps.slotSize, 0x18a000);
  // A firmware with the app pool takes those two regions as 192 pages of
  // 4 KiB: 128 up from 0x102000, 64 down from the firmware assets; slot n is
  // the app whose header is page n (0..95). Optional: older firmware keeps
  // the fixed slots above.
  const pool = profile.storage.appPool;
  assert.deepEqual({ ...pool, slotRegions: undefined }, {
    pages: 192, slots: 96, sectorSize: 0x1000, mapOffset: 0x64, mapMax: 64, hdrVersion: 2,
    apiLevel: 5, optional: true, slotRegions: undefined
  });
  assert.deepEqual(Array.from(pool.slotRegions, region => ({ ...region })), [
    { kind: 'standard', first: 0, count: 96, base: 0x102000,
      slotSize: 0x1000, codeMax: 0x40000, direction: 1 }
  ]);
  const lowPages = 128;
  assert.equal(0x102000 + lowPages * pool.sectorSize, 0x182000);
  assert.equal(superApps.top - (pool.pages - lowPages) * pool.sectorSize, 0x18a000);
  assert.ok(pool.slots <= lowPages);
  assert.equal(profile.logo.transport, 'eeprom');
  assert.equal(profile.logo.logicalOffset, 0xc000);
  assert.equal(profile.logo.physicalBase, 0x011000);
  assert.equal(profile.logo.headerSize, 8);
  assert.equal(profile.logo.bitmapSize, 1024);
  assert.equal(profile.logo.chunkSize, 16);
  assert.equal(profile.logo.downloadName, 'logo.png');
});

test('detects an explicit K10 runtime identity without using firmware version text', () => {
  const { profiles } = loadModules();
  const data = new Uint8Array(36);
  data[18] = 2;
  data[19] = 2;
  assert.equal(profiles.fromRuntimeDeviceInfo(data).id, 'k10pro');

  data[18] = 1;
  data[19] = 1;
  assert.equal(profiles.fromRuntimeDeviceInfo(data).id, 'k1k5v3');

  data[18] = 0;
  data[19] = 0;
  assert.equal(profiles.fromRuntimeDeviceInfo(data), null);
});

test('publishes the detected profile for every model-dependent consumer', () => {
  const { profiles, events } = loadModules();
  const selected = profiles.activate('k10pro', 'bootloader');
  assert.equal(profiles.active(), selected);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'uvstudio:radioprofiledetected');
  assert.equal(events[0].detail.profile.id, 'k10pro');
  assert.equal(events[0].detail.source, 'bootloader');

  profiles.clear('serial-disconnect');
  assert.equal(profiles.active(), null);
  assert.equal(events.length, 2);
  assert.equal(events[1].detail.profile, null);
  assert.equal(events[1].detail.source, 'serial-disconnect');
});

// An image linked at base: its vector table points 30 IRQs at a
// Default_Handler ("b ."), placed at offset 0x400 of the image.
function linkedImage(base, { length = 0x2000, handler = 0xe7fe } = {}) {
  const image = new Uint8Array(length);
  const view = new DataView(image.buffer);
  view.setUint32(0, 0x20004000, true);
  view.setUint32(4, (base + 0x300) | 1, true);
  for (let n = 2; n < 48; n++) view.setUint32(n * 4, n < 16 ? 0 : (base + 0x400) | 1, true);
  view.setUint16(0x400, handler, true);
  return image;
}

test('tells the radio a firmware image was linked for', () => {
  const { profiles, protocol } = loadModules();
  assert.equal(protocol.firmwareProfileFor(linkedImage(0x08002800)), profiles.profiles.k1k5v3);
  assert.equal(protocol.firmwareProfileFor(linkedImage(0x08002000)), profiles.profiles.k10pro);
  // a full K10 dump: the bootloader, then the application
  const dump = new Uint8Array(0x20000).fill(0xff);
  dump.set(linkedImage(0x08002000), 0x2000);
  assert.equal(protocol.firmwareProfileFor(dump), profiles.profiles.k10pro);
  // no Default_Handler where it should be, or too short: no verdict
  assert.equal(protocol.firmwareProfileFor(linkedImage(0x08002800, { handler: 0x4770 })), null);
  assert.equal(protocol.firmwareProfileFor(new Uint8Array(100)), null);
  assert.equal(protocol.firmwareProfileFor(new Uint8Array(0x2000).fill(0xff)), null);
});

test('tells the radio of each factory firmware UV Studio restores', () => {
  const { protocol } = loadModules();
  const factory = path.join(__dirname, '..', 'assets', 'factory');
  for (const [file, id] of [
    ['quansheng.k1.stock.firmware.v7.03.01.bin', 'k1k5v3'],
    ['quansheng.k5v3.stock.firmware.v7.00.11.bin', 'k1k5v3'],
    ['quansheng.uv-k10pro.stock.application.bin', 'k10pro'],
    ['quansheng.tk11.stock.firmware.v5.00.19.bin', 'tk11']
  ]) {
    const profile = protocol.firmwareProfileFor(fs.readFileSync(path.join(factory, file)));
    assert.equal(profile && profile.id, id, file);
  }
});

test('refuses before any write a firmware linked for the other radio', () => {
  const flash = fs.readFileSync(path.join(root, 'flash.js'), 'utf8');
  const body = flash.slice(flash.indexOf('async function flashFirmware('), flash.indexOf('async function detectBootloaderRadioProfile('));
  const check = body.indexOf('refuseOtherRadioFirmware(fw, radioProfile)');
  assert.ok(check > 0);
  assert.ok(check < body.indexOf('flashFirmwareK10('), 'checked before the K10 write');
  assert.ok(check < body.indexOf('flashFirmwareK1('), 'checked before the K1 write');
});

test('refuses before the erase a multiboot slot image linked for the other radio', async () => {
  const { profiles, protocol } = loadModules();
  const { k1k5v3, k10pro } = profiles.profiles;
  const flash = fs.readFileSync(path.join(root, 'flash.js'), 'utf8');
  const source = name => {
    const start = flash.search(new RegExp(`(async )?function ${name}\\(`));
    return flash.slice(start, flash.indexOf('\n}\n', start) + 3);
  };
  // Runs the real flow up to the erase, which the stub reports then stops.
  const write = async (image, runtimeProfile) => {
    const events = [];
    const scope = {
      bootloaderProtocol: protocol, radioProfileRegistry: profiles, slotImage: image,
      slotAssets: null, slotMeta: { name: 'X' }, slotTargetSelect: null, slotNameInput: null,
      SLOT_FIRST: 1, SLOT_END: 5, SLOT_IMG_MAX: 0x20000, progressContainer: null, port: {},
      readBuffer: [], slotNormalizeName: name => name, beginToolsOperation: () => ({}),
      updateProgress() {}, sleep: async () => {}, crc32Bytes: () => 0,
      requestDeviceInfo: async () => ({ timestamp: 1, name: '', runtimeProfile }),
      slotErase: async () => { events.push('erase'); throw new Error('stop'); },
      slotStatusText: String, finishSlotOperation: async () => {},
      t: (key, ...values) => [key, ...values].join('|'),
      log: (text, level) => { if (level === 'error') events.push(text); }
    };
    await new Function(...Object.keys(scope),
      `${['refuseOtherRadioFirmware', 'slotEnd', 'checkFlashLayout', 'tk11MakeRoom', 'slotWriteFlow'].map(source).join('\n')}
       return slotWriteFlow();`
    )(...Object.values(scope));
    return events;
  };
  const k1Image = linkedImage(0x08002800);
  const k10Image = linkedImage(0x08002000);
  const refused = (image, radio) =>
    [`slotsError|fwWrongRadio|${image.label}|${radio.label}`];
  const erased = ['erase', 'slotsError|stop'];
  assert.deepEqual(await write(k1Image, k10pro), refused(k1k5v3, k10pro));
  assert.deepEqual(await write(k10Image, k1k5v3), refused(k10pro, k1k5v3));
  assert.deepEqual(await write(k10Image, null), refused(k10pro, k1k5v3)); // old K1 firmware
  assert.deepEqual(await write(k1Image, k1k5v3), erased);
  assert.deepEqual(await write(k1Image, null), erased);
  assert.deepEqual(await write(k10Image, k10pro), erased);
});
