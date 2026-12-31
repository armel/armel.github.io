/* UV Studio bootloader framing and radio profiles.
   Runtime commands keep using runtime-protocol.js; this module is only for
   the factory bootloaders used while flashing internal firmware. */
;(function () {
    "use strict";

    const OBFUSCATION_TABLE = new Uint8Array([
        0x16, 0x6c, 0x14, 0xe6, 0x2e, 0x91, 0x0d, 0x40,
        0x21, 0x35, 0xd5, 0x40, 0x13, 0x03, 0xe9, 0x80
    ]);
    const FRAME_MAX_PAYLOAD = 0x7f8;
    const radioProfiles = window.UVStudioRadioProfiles;
    if (!radioProfiles) throw new Error("UV Studio radio profiles are unavailable.");
    const tk11Firmware = window.UVStudioTk11Firmware;
    if (!tk11Firmware) throw new Error("UV Studio TK11 firmware support is unavailable.");

    function resolveProfile(profile) {
        return radioProfiles.resolve(profile);
    }

    function profileForBeacon(messageType) {
        return radioProfiles.fromBootloaderBeacon(messageType);
    }

    function asBytes(input) {
        if (input instanceof Uint8Array) return input;
        if (input instanceof ArrayBuffer) return new Uint8Array(input);
        if (ArrayBuffer.isView(input)) {
            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        }
        return new Uint8Array(input || 0);
    }

    function viewOf(bytes) {
        return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    function xorInPlace(bytes) {
        for (let index = 0; index < bytes.length; index++) {
            bytes[index] ^= OBFUSCATION_TABLE[index & 0x0f];
        }
        return bytes;
    }

    function crc16Ccitt(bytes) {
        let crc = 0;
        for (const byte of bytes) {
            crc ^= byte << 8;
            for (let bit = 0; bit < 8; bit++) {
                crc = crc & 0x8000
                    ? ((crc << 1) ^ 0x1021) & 0xffff
                    : (crc << 1) & 0xffff;
            }
        }
        return crc;
    }

    function crc16X25(bytes) {
        let crc = 0xffff;
        for (const byte of bytes) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) {
                crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
            }
        }
        return (~crc) & 0xffff;
    }

    function calculateCrc(profile, bytes) {
        const selected = resolveProfile(profile);
        const data = asBytes(bytes);
        return selected.bootloader.crc === "x25" ? crc16X25(data) : crc16Ccitt(data);
    }

    function encodePacket(profile, message) {
        const selected = resolveProfile(profile);
        const payload = asBytes(message);
        const payloadLength = payload.length + (payload.length & 1);
        if (payloadLength > FRAME_MAX_PAYLOAD) {
            throw new RangeError("Bootloader payload is too large.");
        }

        const clearBody = new Uint8Array(payloadLength + 2);
        clearBody.set(payload);
        viewOf(clearBody).setUint16(
            payloadLength,
            calculateCrc(selected, clearBody.subarray(0, payloadLength)),
            true
        );
        xorInPlace(clearBody);

        const packet = new Uint8Array(payloadLength + 8);
        packet[0] = 0xab;
        packet[1] = 0xcd;
        viewOf(packet).setUint16(2, payloadLength, true);
        packet.set(clearBody, 4);
        packet[packet.length - 2] = 0xdc;
        packet[packet.length - 1] = 0xba;
        return packet;
    }

    function decodePacket(packet, expectedProfile) {
        const bytes = asBytes(packet);
        if (bytes.length < 8 || bytes[0] !== 0xab || bytes[1] !== 0xcd) return null;

        const payloadLength = viewOf(bytes).getUint16(2, true);
        if (payloadLength < 4 || payloadLength > FRAME_MAX_PAYLOAD ||
            bytes.length !== payloadLength + 8 ||
            bytes[bytes.length - 2] !== 0xdc || bytes[bytes.length - 1] !== 0xba) {
            return null;
        }

        const clearBody = xorInPlace(bytes.slice(4, 6 + payloadLength));
        const payload = clearBody.slice(0, payloadLength);
        const payloadView = viewOf(payload);
        const messageType = payloadView.getUint16(0, true);
        const selected = expectedProfile
            ? resolveProfile(expectedProfile)
            : profileForBeacon(messageType);
        if (!selected) return null;

        const receivedCrc = viewOf(clearBody).getUint16(payloadLength, true);
        const calculatedCrc = calculateCrc(selected, payload);
        // The bootloaders send 0xffff instead of a CRC. The UV-K1 / UV-K5 V3 one
        // obfuscates it over USB-C, but not over the programming cable (UART),
        // where it is FF FF on the wire.
        const placeholderCrc = receivedCrc === 0xffff ||
            (bytes[bytes.length - 4] === 0xff && bytes[bytes.length - 3] === 0xff);
        if (!placeholderCrc && receivedCrc !== calculatedCrc) return null;

        const dataLength = payloadView.getUint16(2, true);
        if (dataLength > payloadLength - 4) return null;
        return {
            profile: selected,
            msgType: messageType,
            data: payload.slice(4, 4 + dataLength),
            rawData: payload,
            receivedCrc,
            calculatedCrc,
            crcValid: receivedCrc === calculatedCrc,
            placeholderCrc
        };
    }

    // Consume one complete packet from the mutable byte array used by flash.js.
    // With no expected profile, only a known beacon can select the radio.
    function consumePacket(buffer, expectedProfile) {
        if (!Array.isArray(buffer) || buffer.length < 8) return null;

        let packetStart = -1;
        for (let index = 0; index < buffer.length - 1; index++) {
            if (buffer[index] === 0xab && buffer[index + 1] === 0xcd) {
                packetStart = index;
                break;
            }
        }
        if (packetStart < 0) {
            if (buffer[buffer.length - 1] === 0xab) buffer.splice(0, buffer.length - 1);
            else buffer.length = 0;
            return null;
        }
        if (buffer.length - packetStart < 4) return null;

        const payloadLength = buffer[packetStart + 2] | (buffer[packetStart + 3] << 8);
        if (payloadLength < 4 || payloadLength > FRAME_MAX_PAYLOAD) {
            buffer.splice(0, packetStart + 2);
            return null;
        }
        const packetLength = payloadLength + 8;
        if (buffer.length - packetStart < packetLength) return null;

        const packet = Uint8Array.from(buffer.slice(packetStart, packetStart + packetLength));
        buffer.splice(0, packetStart + packetLength);
        return decodePacket(packet, expectedProfile);
    }

    function firmwareError(code, message) {
        const error = new Error(message);
        error.code = code;
        return error;
    }

    function parseBeacon(message) {
        if (!message?.profile ||
            message.msgType !== message.profile.bootloader.commands.beacon ||
            message.data.length < 32) {
            return null;
        }
        const uid = message.data.slice(0, 16);
        const versionBytes = message.data.slice(16, 32);
        const terminator = versionBytes.indexOf(0);
        const version = new TextDecoder().decode(
            terminator < 0 ? versionBytes : versionBytes.slice(0, terminator)
        );
        return { profile: message.profile, uid, version };
    }

    function inspectApplication(input, profile) {
        const selected = resolveProfile(profile);
        const bytes = asBytes(input);
        if (bytes.length < 8) {
            throw firmwareError("BOOTLOADER_IMAGE_SHORT", "The firmware image is too short.");
        }
        const view = viewOf(bytes);
        const initialMsp = view.getUint32(0, true);
        const resetVector = view.getUint32(4, true);
        const resetAddress = resetVector & ~1;
        const mspValid = (initialMsp & 0x2ffc0000) === 0x20000000;
        const bootloader = selected.bootloader;
        const resetValid = (resetVector & 1) === 1 &&
            resetAddress >= bootloader.appBase && resetAddress < bootloader.flashEnd;
        return { initialMsp, resetVector, mspValid, resetValid, valid: mspValid && resetValid };
    }

    // The radio an image was linked for, from its vector table: each handler
    // address minus the profile's appBase is where that handler lies in the
    // image. The most frequent one is Default_Handler, "b ." (FE E7) in every
    // F4HWN and factory image of both radios. Linked for the other radio's
    // base (0x08002800 on the UV-K1, 0x08002000 on the UV-K10 Pro), that
    // place holds other code. A full UV-K10 Pro dump is read from its
    // application area. null when no profile matches, or more than one.
    const VECTOR_WORDS = 48;   // PY32F071: 16 Cortex-M0+ entries and 32 IRQs
    const DEFAULT_HANDLER = 0xe7fe;
    function linkedFor(bytes, bootloader) {
        let image = bytes;
        if (bootloader.fullFlashSize && image.length === bootloader.fullFlashSize) {
            image = image.subarray(bootloader.appBase - 0x08000000);
        }
        if (image.length < VECTOR_WORDS * 4) return false;
        const view = viewOf(image);
        const counts = new Map();
        for (let n = 2; n < VECTOR_WORDS; n++) {
            const address = view.getUint32(n * 4, true);
            if ((address & 1) && address !== 0xffffffff) {
                counts.set(address, (counts.get(address) || 0) + 1);
            }
        }
        let handler = 0, uses = 0;
        counts.forEach((count, address) => {
            if (count > uses) { handler = address; uses = count; }
        });
        const offset = (handler & ~1) - bootloader.appBase;
        return uses >= 4 && offset >= VECTOR_WORDS * 4 && offset + 2 <= image.length &&
            view.getUint16(offset, true) === DEFAULT_HANDLER;
    }

    function firmwareProfileFor(input) {
        const bytes = asBytes(input);
        // A TK11 file may be encrypted: its own header tells it, in any form.
        if (tk11Firmware.isProgram(bytes)) return radioProfiles.profiles.tk11;
        const matches = radioProfiles.list.filter(profile => linkedFor(bytes, profile.bootloader));
        return matches.length === 1 ? matches[0] : null;
    }

    function prepareFirmware(profile, input) {
        const selected = resolveProfile(profile);
        const source = asBytes(input);
        const bootloader = selected.bootloader;
        if (!bootloader.validateFirmware) {
            return {
                image: source,
                originalLength: source.length,
                totalBlocks: Math.ceil(source.length / bootloader.blockSize),
                slicedFullDump: false
            };
        }

        let application = source;
        let slicedFullDump = false;
        if (source.length === bootloader.fullFlashSize) {
            application = source.slice(bootloader.appBase - 0x08000000);
            slicedFullDump = true;
        }

        const appSize = bootloader.flashEnd - bootloader.appBase;
        if (application.length > appSize) {
            throw firmwareError(
                "BOOTLOADER_IMAGE_LARGE",
                `${selected.label}: the firmware exceeds the ${appSize}-byte application area.`
            );
        }
        const vectors = inspectApplication(application, selected);
        if (!vectors.valid) {
            const reasons = [];
            if (!vectors.mspValid) reasons.push("invalid initial stack pointer");
            if (!vectors.resetValid) reasons.push("reset vector outside the application area");
            throw firmwareError(
                "BOOTLOADER_IMAGE_VECTORS",
                `${selected.label}: incompatible firmware image (${reasons.join(", ")}).`
            );
        }

        const transferLength = bootloader.writeFullRegion
            ? appSize
            : Math.ceil(application.length / bootloader.blockSize) * bootloader.blockSize;
        const totalBlocks = transferLength / bootloader.blockSize;
        const image = new Uint8Array(transferLength);
        image.fill(0xff);
        image.set(application);
        return {
            image,
            originalLength: application.length,
            totalBlocks,
            slicedFullDump,
            ...vectors
        };
    }

    window.UVStudioBootloaderProtocol = Object.freeze({
        profiles: radioProfiles.profiles,
        profileForBeacon,
        calculateCrc,
        encodePacket,
        decodePacket,
        consumePacket,
        parseBeacon,
        inspectApplication,
        firmwareProfileFor,
        prepareFirmware
    });
})();
