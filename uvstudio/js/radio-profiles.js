/* UV Studio hardware profiles.
   A detected profile is the single source of truth for model-specific
   protocols, memory maps, UI capabilities and safety rules. */
;(function () {
    "use strict";

    const profiles = Object.freeze({
        k1k5v3: Object.freeze({
            id: "k1k5v3",
            label: "UV-K1 / UV-K5 V3",
            runtimeModelId: 1,
            bootloader: Object.freeze({
                crc: "ccitt",
                appBase: 0x08002800,
                flashEnd: 0x08020000,
                blockSize: 0x100,
                minVersion: "7.00.07",
                versionMajorMin: 7,
                versionMajorMax: 7,
                validateFirmware: false,
                commands: Object.freeze({
                    beacon: 0x0518,
                    unlock: 0x0530,
                    write: 0x0519,
                    writeAck: 0x051a
                })
            }),
            storage: Object.freeze({
                externalFlashSize: 0x200000,
                appRegionBase: 0x102000,
                protectedRanges: Object.freeze([
                    Object.freeze({ start: 0x010000, end: 0x011000 })
                ])
            }),
            logo: Object.freeze({
                transport: "eeprom",
                formatId: 1,
                logicalOffset: 0x00c000,
                physicalBase: 0x011000,
                headerSize: 0x08,
                bitmapSize: 0x0400,
                chunkSize: 0x10,
                width: 128,
                height: 64,
                downloadName: "logo.png"
            }),
            calibration: Object.freeze({
                transport: "eeprom",
                formatId: 1,
                size: 0x0200,
                chunkSize: 0x10,
                downloadName: "calibration.dat",
                descriptionKey: "dumpDescription",
                downloadTextKey: "downloadText"
            }),
            features: Object.freeze({
                firmwareFlash: true,
                calibrationDump: true,
                calibrationRestore: true,
                logoDump: true,
                logoUpload: true,
                externalFlash: true,
                factoryRestore: true
            })
        }),
        k10pro: Object.freeze({
            id: "k10pro",
            label: "UV-K10 Pro",
            runtimeModelId: 2,
            bootloader: Object.freeze({
                crc: "x25",
                appBase: 0x08002000,
                flashEnd: 0x08020000,
                fullFlashSize: 0x20000,
                blockSize: 0x100,
                minVersion: null,
                versionMajorMin: 8,
                versionMajorMax: null,
                validateFirmware: true,
                // The only sequence validated on the factory K10 bootloader
                // transfers all 480 pages. A shorter image is padded with
                // erased bytes so the bootloader also receives the physical
                // end of the application region before it jumps to the app.
                writeFullRegion: true,
                commands: Object.freeze({
                    beacon: 0x02c0,
                    unlock: 0x02d8,
                    write: 0x02c1,
                    writeAck: 0x02c2
                })
            }),
            storage: Object.freeze({
                externalFlashSize: 0x400000,
                // Fusion keeps the K1/K5 layout but moves its shared regions
                // into the upper half of the 4 MiB BY25Q32 (+0x200000).
                appRegionBase: 0x302000,
                // RFPARA occupies 0x020000..0x0221ff. Protect every erase
                // sector touched by it; only the journalled restore may write it.
                protectedRanges: Object.freeze([
                    Object.freeze({ start: 0x020000, end: 0x023000 })
                ])
            }),
            logo: Object.freeze({
                transport: "eeprom",
                formatId: 1,
                // Fusion maps the historical 16-bit EEPROM window onto the
                // K10 logo sector in the upper half of its 4 MiB flash.
                logicalOffset: 0x00c000,
                physicalBase: 0x211000,
                headerSize: 0x08,
                bitmapSize: 0x0400,
                chunkSize: 0x10,
                width: 128,
                height: 64,
                downloadName: "uv-k10pro-logo.png"
            }),
            calibration: Object.freeze({
                transport: "k10-rfpara",
                formatId: 2,
                physicalBase: 0x020000,
                size: 0x002200,
                sectorSpan: 0x003000,
                chunkSize: 0x80,
                downloadName: "uv-k10pro-calibration.dat",
                descriptionKey: "dumpDescription",
                downloadTextKey: "downloadText"
            }),
            features: Object.freeze({
                firmwareFlash: true,
                calibrationDump: true,
                calibrationRestore: true,
                logoDump: true,
                logoUpload: true,
                externalFlash: false,
                factoryRestore: false
            })
        })
    });
    const profileList = Object.freeze(Object.values(profiles));
    let activeProfile = null;

    function resolve(profile) {
        if (typeof profile === "string") profile = profiles[profile];
        if (!profile || !profile.id || profiles[profile.id] !== profile) {
            throw new Error("Unknown radio profile.");
        }
        return profile;
    }

    function fromBootloaderBeacon(messageType) {
        return profileList.find(profile =>
            profile.bootloader.commands.beacon === messageType
        ) || null;
    }

    function matchesBootloaderVersion(profile, version) {
        const selected = resolve(profile);
        const match = String(version || "").match(/^(\d+)/);
        if (!match) return false;
        const major = Number(match[1]);
        const bootloader = selected.bootloader;
        return major >= bootloader.versionMajorMin &&
            (bootloader.versionMajorMax === null || major <= bootloader.versionMajorMax);
    }

    function fromRuntimeDeviceInfo(data) {
        if (!data || data.length < 20) return null;
        const modelId = data[18];
        const calibrationFormat = data[19];
        if (modelId === profiles.k10pro.runtimeModelId &&
            calibrationFormat === profiles.k10pro.calibration.formatId) {
            return profiles.k10pro;
        }
        if (modelId === profiles.k1k5v3.runtimeModelId &&
            calibrationFormat === profiles.k1k5v3.calibration.formatId) {
            return profiles.k1k5v3;
        }
        return null;
    }

    function activate(profile, source) {
        const selected = resolve(profile);
        if (activeProfile === selected) return selected;
        activeProfile = selected;
        if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
            window.dispatchEvent(new CustomEvent("uvstudio:radioprofiledetected", {
                detail: Object.freeze({ profile: selected, source: source || "unknown" })
            }));
        }
        return selected;
    }

    function clear(source) {
        if (!activeProfile) return;
        activeProfile = null;
        if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
            window.dispatchEvent(new CustomEvent("uvstudio:radioprofiledetected", {
                detail: Object.freeze({ profile: null, source: source || "unknown" })
            }));
        }
    }

    window.UVStudioRadioProfiles = Object.freeze({
        profiles,
        list: profileList,
        resolve,
        fromBootloaderBeacon,
        fromRuntimeDeviceInfo,
        matchesBootloaderVersion,
        activate,
        clear,
        active() { return activeProfile; }
    });
})();
