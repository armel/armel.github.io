/* Binary format shared by UVStudio and the Fusion GPS Map overlay. */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.UVStudioGPSMapPackage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const MAGIC = 0x504d5655;
    const VERSION = 5;
    const FLAGS_COMMITTED = 1;
    const FORMAT_ST7565 = 1;
    const HEADER_SIZE = 240;
    const SECTOR_SIZE = 0x1000;
    const MAP_BASE = 0x160000;
    const MAP_CAPACITY = 0x0a0000;
    const TILE_OFFSET = SECTOR_SIZE;
    const TILE_SIZE = 128 * 8;
    const HEADER_CRC_OFFSET = 40;
    const LEVELS_OFFSET = 80;
    const LEVEL_RECORD_SIZE = 32;
    const MAX_LEVELS = 5;

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let index = 0; index < bytes.length; index += 1) {
            crc ^= bytes[index];
            for (let bit = 0; bit < 8; bit += 1) {
                crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
            }
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function framebufferFromRgba(rgba, width = 128, height = 64) {
        if (!(rgba instanceof Uint8ClampedArray || rgba instanceof Uint8Array) ||
            width !== 128 || height !== 64 || rgba.length !== width * height * 4) {
            throw new Error("GPS map preview must be a 128 x 64 RGBA image.");
        }
        const output = new Uint8Array(TILE_SIZE);
        for (let page = 0; page < 8; page += 1) {
            for (let x = 0; x < width; x += 1) {
                let value = 0;
                for (let bit = 0; bit < 8; bit += 1) {
                    const pixel = ((page * 8 + bit) * width + x) * 4;
                    if (rgba[pixel] + rgba[pixel + 1] + rgba[pixel + 2] < 330) value |= 1 << bit;
                }
                output[page * width + x] = value;
            }
        }
        return output;
    }

    function validCoordinate(value, minimum, maximum) {
        return Number.isFinite(value) && value >= minimum && value <= maximum;
    }

    function normalizeLevel(source) {
        const tiles = source?.tiles instanceof Uint8Array
            ? source.tiles : new Uint8Array(source?.tiles || []);
        const columns = Math.round(Number(source?.columns));
        const rows = Math.round(Number(source?.rows));
        const metersPerPixel = Math.round(Number(source?.metersPerPixel));
        const bounds = source?.bounds || {};
        if (!Number.isInteger(columns) || columns < 1 || columns > 65535 ||
            !Number.isInteger(rows) || rows < 1 || rows > 65535 ||
            tiles.length !== columns * rows * TILE_SIZE ||
            !Number.isInteger(metersPerPixel) || metersPerPixel < 1 || metersPerPixel > 65535 ||
            !validCoordinate(Number(bounds.north), -90, 90) ||
            !validCoordinate(Number(bounds.south), -90, 90) ||
            !validCoordinate(Number(bounds.west), -180, 180) ||
            !validCoordinate(Number(bounds.east), -180, 180) ||
            Number(bounds.north) <= Number(bounds.south) ||
            Number(bounds.east) <= Number(bounds.west)) {
            throw new Error("Invalid GPS map pyramid level.");
        }
        return { tiles, columns, rows, metersPerPixel, bounds };
    }

    function createPyramid(options) {
        const latitude = Number(options?.latitude);
        const longitude = Number(options?.longitude);
        const levels = Array.from(options?.levels || [], normalizeLevel);
        if (!levels.length || levels.length > MAX_LEVELS ||
            !validCoordinate(latitude, -90, 90) || !validCoordinate(longitude, -180, 180)) {
            throw new Error("Invalid GPS map pyramid or metadata.");
        }
        const payloadSize = levels.reduce((sum, level) => sum + level.tiles.length, 0);
        if (TILE_OFFSET + payloadSize > MAP_CAPACITY) {
            throw new Error("GPS map pyramid exceeds its external-Flash region.");
        }
        const tiles = new Uint8Array(payloadSize);
        let payloadOffset = 0;
        for (const level of levels) {
            level.dataOffset = TILE_OFFSET + payloadOffset;
            tiles.set(level.tiles, payloadOffset);
            payloadOffset += level.tiles.length;
        }

        const headerSector = new Uint8Array(SECTOR_SIZE).fill(0xff);
        const dataSectors = [];
        for (let offset = 0; offset < tiles.length; offset += SECTOR_SIZE) {
            const sector = new Uint8Array(SECTOR_SIZE).fill(0xff);
            sector.set(tiles.subarray(offset, Math.min(offset + SECTOR_SIZE, tiles.length)));
            dataSectors.push(sector);
        }

        const primary = levels[0];
        const view = new DataView(headerSector.buffer);
        view.setUint32(0, MAGIC, true);
        view.setUint16(4, VERSION, true);
        view.setUint16(6, HEADER_SIZE, true);
        view.setUint32(8, FLAGS_COMMITTED, true);
        view.setInt32(12, Math.round(latitude * 360000), true);
        view.setInt32(16, Math.round(longitude * 360000), true);
        view.setUint16(20, primary.metersPerPixel, true);
        view.setUint16(22, 128, true);
        view.setUint16(24, 64, true);
        view.setUint16(26, FORMAT_ST7565, true);
        view.setUint32(28, TILE_OFFSET, true);
        view.setUint32(32, TILE_SIZE, true);
        view.setUint32(36, crc32(tiles), true);
        view.setUint16(44, primary.columns, true);
        view.setUint16(46, primary.rows, true);
        view.setInt32(48, Math.round(primary.bounds.north * 360000), true);
        view.setInt32(52, Math.round(primary.bounds.west * 360000), true);
        view.setInt32(56, Math.round(primary.bounds.south * 360000), true);
        view.setInt32(60, Math.round(primary.bounds.east * 360000), true);
        view.setUint32(64, levels.reduce((sum, level) => sum + level.columns * level.rows, 0), true);
        view.setUint32(68, payloadSize, true);
        headerSector.fill(0, 72, HEADER_SIZE);
        view.setUint16(72, levels.length, true);
        view.setUint16(76, LEVELS_OFFSET, true);
        view.setUint16(78, LEVEL_RECORD_SIZE, true);
        levels.forEach((level, index) => {
            const offset = LEVELS_OFFSET + index * LEVEL_RECORD_SIZE;
            view.setUint16(offset, level.metersPerPixel, true);
            view.setUint16(offset + 2, level.columns, true);
            view.setUint16(offset + 4, level.rows, true);
            view.setUint32(offset + 8, level.dataOffset, true);
            view.setUint32(offset + 12, level.columns * level.rows, true);
            view.setInt32(offset + 16, Math.round(level.bounds.north * 360000), true);
            view.setInt32(offset + 20, Math.round(level.bounds.west * 360000), true);
            view.setInt32(offset + 24, Math.round(level.bounds.south * 360000), true);
            view.setInt32(offset + 28, Math.round(level.bounds.east * 360000), true);
        });
        view.setUint32(HEADER_CRC_OFFSET, 0, true);
        view.setUint32(HEADER_CRC_OFFSET, crc32(headerSector.subarray(0, HEADER_SIZE)), true);
        return { headerSector, dataSectors, tiles, levels, address: MAP_BASE };
    }

    function createMap(options) {
        return createPyramid({ latitude: options?.latitude, longitude: options?.longitude, levels: [options] });
    }

    function create(options) {
        const tile = options?.tile instanceof Uint8Array
            ? options.tile : new Uint8Array(options?.tile || []);
        if (tile.length !== TILE_SIZE) throw new Error("GPS map tile must contain 1024 bytes.");
        const latitude = Number(options.latitude);
        const longitude = Number(options.longitude);
        const metersPerPixel = Number(options.metersPerPixel);
        const halfHeight = 32 * metersPerPixel / 111320;
        const halfWidth = 64 * metersPerPixel /
            (111320 * Math.max(0.01, Math.cos(latitude * Math.PI / 180)));
        return createMap({
            tiles: tile, columns: 1, rows: 1, latitude, longitude, metersPerPixel,
            bounds: {
                north: latitude + halfHeight, south: latitude - halfHeight,
                west: longitude - halfWidth, east: longitude + halfWidth
            }
        });
    }

    function parse(header) {
        const bytes = header instanceof Uint8Array ? header : new Uint8Array(header || []);
        if (bytes.length < HEADER_SIZE) throw new Error("GPS map header is incomplete.");
        const copy = bytes.slice(0, HEADER_SIZE);
        const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
        const expectedHeaderCrc = view.getUint32(HEADER_CRC_OFFSET, true);
        view.setUint32(HEADER_CRC_OFFSET, 0, true);
        const levelCount = view.getUint16(72, true);
        const levels = [];
        let expectedOffset = TILE_OFFSET;
        let totalTiles = 0;
        let validLevels = levelCount >= 1 && levelCount <= MAX_LEVELS &&
            view.getUint16(76, true) === LEVELS_OFFSET &&
            view.getUint16(78, true) === LEVEL_RECORD_SIZE;
        for (let index = 0; validLevels && index < levelCount; index += 1) {
            const offset = LEVELS_OFFSET + index * LEVEL_RECORD_SIZE;
            const level = {
                metersPerPixel: view.getUint16(offset, true),
                columns: view.getUint16(offset + 2, true),
                rows: view.getUint16(offset + 4, true),
                dataOffset: view.getUint32(offset + 8, true),
                tileCount: view.getUint32(offset + 12, true),
                bounds: {
                    north: view.getInt32(offset + 16, true) / 360000,
                    west: view.getInt32(offset + 20, true) / 360000,
                    south: view.getInt32(offset + 24, true) / 360000,
                    east: view.getInt32(offset + 28, true) / 360000
                }
            };
            validLevels = level.metersPerPixel > 0 && level.columns > 0 && level.rows > 0 &&
                level.tileCount === level.columns * level.rows &&
                level.dataOffset === expectedOffset && level.bounds.north > level.bounds.south &&
                level.bounds.east > level.bounds.west;
            expectedOffset += level.tileCount * TILE_SIZE;
            totalTiles += level.tileCount;
            levels.push(level);
        }
        const payloadSize = view.getUint32(68, true);
        const valid = view.getUint32(0, true) === MAGIC && view.getUint16(4, true) === VERSION &&
            view.getUint16(6, true) === HEADER_SIZE &&
            (view.getUint32(8, true) & FLAGS_COMMITTED) !== 0 &&
            view.getUint16(22, true) === 128 && view.getUint16(24, true) === 64 &&
            view.getUint16(26, true) === FORMAT_ST7565 &&
            view.getUint32(28, true) === TILE_OFFSET && view.getUint32(32, true) === TILE_SIZE &&
            validLevels && view.getUint32(64, true) === totalTiles &&
            payloadSize === totalTiles * TILE_SIZE && expectedOffset === TILE_OFFSET + payloadSize &&
            expectedOffset <= MAP_CAPACITY && crc32(copy) === expectedHeaderCrc;
        return {
            valid,
            latitude: view.getInt32(12, true) / 360000,
            longitude: view.getInt32(16, true) / 360000,
            metersPerPixel: view.getUint16(20, true),
            tilesCrc32: view.getUint32(36, true),
            columns: view.getUint16(44, true), rows: view.getUint16(46, true),
            levels, tileCount: totalTiles, payloadSize
        };
    }

    return Object.freeze({
        MAGIC, VERSION, FLAGS_COMMITTED, FORMAT_ST7565, HEADER_SIZE,
        SECTOR_SIZE, MAP_BASE, MAP_CAPACITY, TILE_OFFSET, TILE_SIZE,
        LEVELS_OFFSET, LEVEL_RECORD_SIZE, MAX_LEVELS, crc32,
        framebufferFromRgba, create, createMap, createPyramid, parse
    });
});
