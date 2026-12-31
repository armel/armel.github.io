/* Editable raw calibration backup codec.
   UV-K1 / UV-K5 V3, UV-K10 Pro and TK11 backups are .dat payloads whose
   distinct sizes select the model-specific restore path. */
;(function () {
    "use strict";

    const LEGACY_K1_SIZE = 0x0200;
    const K10_RFPARA_SIZE = 0x1000;
    const K10_MODEL_ID = 2;
    const K10_FORMAT_ID = 2;
    const K10_PHYSICAL_BASE = 0x020000;
    // TK11: the 512 bytes Fusion works with, then a copy of the 68 KiB the
    // factory wrote, which stays in the radio and is never written back.
    const TK11_SIZE = 0x11200;
    const TK11_MODEL_ID = 3;
    const TK11_FORMAT_ID = 3;

    function bytes(value) {
        return value instanceof Uint8Array ? value : new Uint8Array(value || 0);
    }

    function crc32(value) {
        const data = bytes(value);
        let crc = 0xffffffff;
        for (const byte of data) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) {
                crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
            }
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function create(profile, value) {
        const data = bytes(value);
        const calibration = profile?.calibration;
        if (!calibration || data.length !== calibration.size) {
            throw new Error("Calibration payload size does not match the radio profile.");
        }
        // Calibration backups are deliberately raw and editable. The radio
        // model is selected from the detected hardware and the unambiguous
        // payload size (512 bytes for K1/K5, 4096 bytes for K10). The CRC needed by
        // the K10 restore protocol is recalculated from the edited bytes.
        return data.slice();
    }

    function parse(value) {
        const data = bytes(value);
        if (data.length === LEGACY_K1_SIZE) {
            const payload = data.slice();
            return Object.freeze({
                version: 0,
                modelId: 1,
                formatId: 1,
                physicalBase: null,
                payload,
                payloadCrc32: crc32(payload),
                legacy: true
            });
        }
        if (data.length === K10_RFPARA_SIZE) {
            const payload = data.slice();
            return Object.freeze({
                version: 0,
                modelId: K10_MODEL_ID,
                formatId: K10_FORMAT_ID,
                physicalBase: K10_PHYSICAL_BASE,
                payload,
                payloadCrc32: crc32(payload),
                legacy: false,
                raw: true
            });
        }
        if (data.length === TK11_SIZE) {
            const payload = data.slice();
            return Object.freeze({
                version: 0,
                modelId: TK11_MODEL_ID,
                formatId: TK11_FORMAT_ID,
                physicalBase: null,
                payload,
                payloadCrc32: crc32(payload),
                legacy: false,
                raw: true
            });
        }
        throw new Error("Unknown calibration backup format.");
    }

    window.UVStudioCalibrationPackage = Object.freeze({
        crc32,
        create,
        parse
    });
})();
