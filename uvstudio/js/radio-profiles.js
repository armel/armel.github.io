/* UV Studio hardware profiles.
   A detected profile is the single source of truth for model-specific
   protocols, memory maps, UI capabilities and safety rules. */
;(function () {
    "use strict";

    // UV-K10 Pro: the app pool (App/apps/app_overlay.h, header version 2).
    // 384 pages of 4 KiB: 0..255 upward from 0x2EC000, 256..383 downward from
    // 0x160000. Slot n is the app whose header is page n (0..191); the page
    // map in its header lists the further pages it takes (code, assets past
    // the header page, record log), which UV Studio picks among the free ones.
    // The single region below only gives the header pages' addresses.
    // apiLevel: APP_API_LEVEL of the firmwares with the pool (App/apps/app_api.h),
    // which the radio does not report: an app that needs more is refused at
    // launch, so the Community tab offers another version of it, or none.
    // Raise it with the firmware.
    const k10AppPool = Object.freeze({
        pages: 384,
        slots: 192,
        sectorSize: 0x001000,
        mapOffset: 0x064,
        mapMax: 64,
        hdrVersion: 2,
        apiLevel: 5
    });
    // UV-K1 / UV-K5 V3 firmware with the app pool (header version 2): 192
    // pages of 4 KiB, 0..127 upward from 0x102000 (the former classic slots),
    // 128..191 downward from the firmware assets at 0x1CA000 (the former big
    // slots). Slot n is the app whose header is page n (0..95). Optional: an
    // older K1 firmware keeps the fixed slots of k1AppSlotRegions, and UV
    // Studio uses the pool only once the radio answers for slot 95, whose
    // header page then stands for these regions.
    const k1AppPool = Object.freeze({
        pages: 192,
        slots: 96,
        sectorSize: 0x001000,
        mapOffset: 0x064,
        mapMax: 64,
        hdrVersion: 2,
        apiLevel: 5,
        optional: true,
        slotRegions: Object.freeze([
            Object.freeze({
                kind: "standard",
                first: 0,
                count: 96,
                base: 0x102000,
                slotSize: 0x001000,
                codeMax: 0x040000,
                direction: 1
            })
        ])
    });
    const k10AppSlotRegions = Object.freeze([
        Object.freeze({
            kind: "standard",
            first: 0,
            count: 192,
            base: 0x2ec000,
            slotSize: 0x001000,
            codeMax: 0x040000,
            direction: 1
        })
    ]);

    // UV-K1 / UV-K5 V3: the 64 classic slots, then, from API level 5, 16 big
    // ("super") slots numbered downward from the firmware assets (0x1CA000),
    // above the 8 KiB resident APRS log (0x188000). appActiveSlotCount is left
    // out on purpose: the firmware version and a probe of slot 64 decide how
    // many slots the connected radio exposes (16, 48, 64 or 80).
    const k1AppSlotRegions = Object.freeze([
        Object.freeze({
            kind: "standard",
            first: 0,
            count: 64,
            base: 0x102000,
            slotSize: 0x002000,
            codeMax: 0x001000,
            direction: 1
        }),
        Object.freeze({
            kind: "super",
            first: 64,
            count: 16,
            top: 0x1ca000,
            slotSize: 0x004000,
            codeMax: 0x003000,
            direction: -1
        })
    ]);

    // Quansheng TK11 (MVSilicon AP8048). One 2 MiB flash memory holds
    // everything: the bootloader, the program, the data of the original
    // firmware, which Fusion only reads, then what Fusion adds from 0x0B0000
    // up (App/driver/flash_layout.h). 129 pages for the apps from 0x17A000: the
    // header of an app goes in one of the first 96, as on the UV-K1. survey:
    // Fusion may keep settings in free pages of this area, so the radio is
    // asked what each page holds before an app goes there.
    const tk11AppPool = Object.freeze({
        pages: 129,
        slots: 96,
        sectorSize: 0x001000,
        mapOffset: 0x064,
        mapMax: 64,
        hdrVersion: 2,
        apiLevel: 5,
        survey: true
    });
    const tk11AppSlotRegions = Object.freeze([
        Object.freeze({
            kind: "standard",
            first: 0,
            count: 96,
            base: 0x17a000,
            slotSize: 0x001000,
            codeMax: 0x040000,
            direction: 1
        })
    ]);

    const k10Storage = Object.freeze({
        externalFlashSize: 0x400000,
        externalFlashDownloadName: "uv-k10pro-external-flash.bin",
        managedRegionBase: 0x200000,
        bootLogoBase: 0x200000,
        bootLogoSize: 0x001000,
        rxtxLogBase: 0x201000,
        rxtxLogSize: 0x008000,
        alignmentBase: 0x209000,
        alignmentSize: 0x001000,
        firmwareSlotBase: 0x20a000,
        firmwareSlotStride: 0x020000,
        firmwareSlotCount: 5,
        configBankBase: 0x2aa000,
        configBankStride: 0x010000,
        configBankCount: 4,
        stateBase: 0x2ea000,
        stateSectorSize: 0x001000,
        stateCopyCount: 2,
        appRegionBase: 0x2ec000,
        appActiveSlotCount: 192,
        appSlotRegions: k10AppSlotRegions,
        appPool: k10AppPool,
        assetRegionBase: 0x3ec000,
        assetSlotSize: 0x004000,
        assetSlotCount: 5,
        // Preserve the complete 4 KiB RFPARA erase sector. Only the dedicated,
        // journalled calibration restore may write it.
        protectedRanges: Object.freeze([
            Object.freeze({ start: 0x020000, end: 0x021000 })
        ])
    });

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
                externalFlashDownloadName: "external-flash.bin",
                appRegionBase: 0x102000,
                appSlotRegions: k1AppSlotRegions,
                appPool: k1AppPool,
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
            storage: k10Storage,
            logo: Object.freeze({
                transport: "eeprom",
                formatId: 1,
                // Fusion maps the historical 16-bit EEPROM window onto the
                // first sector of the compact K10 managed region.
                logicalOffset: 0x00c000,
                physicalBase: k10Storage.bootLogoBase,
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
                size: 0x001000,
                sectorSpan: 0x001000,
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
                externalFlash: true,
                factoryRestore: true
            })
        }),
        tk11: Object.freeze({
            id: "tk11",
            label: "TK11",
            runtimeModelId: 3,
            // What Fusion reports after the model. The number of the backup
            // format below is another one: that file holds more.
            runtimeCalibrationFormat: 0,
            bootloader: Object.freeze({
                crc: "ccitt",
                appBase: 0x8000,
                flashEnd: 0x80000,
                blockSize: 0x100,
                minVersion: null,
                // Any version is recognised, so that a radio with an unknown
                // one is refused by its name: tk11-firmware.js knows 5.x and 6.x.
                versionMajorMin: 1,
                versionMajorMax: null,
                validateFirmware: false,
                commands: Object.freeze({
                    beacon: 0x01f8,
                    connect: 0x0210,
                    connected: 0x0212,
                    write: 0x01f9,
                    writeAck: 0x01fa,
                    restart: 0x05dd
                })
            }),
            storage: Object.freeze({
                externalFlashSize: 0x200000,
                externalFlashDownloadName: "tk11-flash.bin",
                // One reply of Fusion holds twice as much as on the other radios.
                externalFlashChunk: 0x100,
                // The number of the flash layout below, as the radio gives it.
                layoutVersion: 2,
                // Slot M, then slots 1 and 2.
                firmwareSlotCount: 3,
                // A multiboot slot, less the header sector.
                firmwareImageMax: 0x02f000,
                appRegionBase: 0x17a000,
                appActiveSlotCount: 96,
                appSlotRegions: tk11AppSlotRegions,
                appPool: tk11AppPool,
                // The bootloader, the running program and the data of the
                // original firmware, the calibration made in the factory included.
                protectedRanges: Object.freeze([
                    Object.freeze({ start: 0x000000, end: 0x0b0000 })
                ])
            }),
            logo: Object.freeze({
                transport: "eeprom",
                formatId: 1,
                logicalOffset: 0x00c000,
                physicalBase: 0x0b2000,
                headerSize: 0x08,
                bitmapSize: 0x0400,
                chunkSize: 0x10,
                width: 128,
                height: 64,
                downloadName: "tk11-logo.png"
            }),
            // The 512 bytes Fusion works with, then a copy of what the factory
            // wrote. Only the first part can be written back: Fusion never
            // writes over the data of the original firmware.
            calibration: Object.freeze({
                transport: "tk11",
                formatId: 3,
                size: 0x011200,
                restoreSize: 0x0200,
                factoryBase: 0x090000,
                factorySize: 0x011000,
                chunkSize: 0x10,
                downloadName: "tk11-calibration.dat",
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
                // Fusion only accepts writes to the places that are not its own.
                externalFlashRestore: false,
                factoryRestore: true,
                // The RX/TX log is not a part of the TK11 firmware.
                rfLog: false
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
        if (modelId === profiles.tk11.runtimeModelId &&
            calibrationFormat === profiles.tk11.runtimeCalibrationFormat) {
            return profiles.tk11;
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
