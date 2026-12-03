/* Pure geometry and capacity model for the UV-K10 Pro GPS-map selector. */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.UVStudioGPSMapPlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const TILE_WIDTH = 128;
    const TILE_HEIGHT = 64;
    const TILE_BYTES = (TILE_WIDTH * TILE_HEIGHT) / 8;
    const INDEX_BYTES_PER_TILE = 0; // v3 level payloads are contiguous, row-major
    const HEADER_BYTES = 4096;
    const FLASH_CAPACITY = 0x0A0000; // 640 KiB: 0x160000..0x1FFFFF
    const PYRAMID_RESOLUTIONS = Object.freeze([10, 20, 50, 100, 250]);
    const EARTH_RADIUS = 6378137;
    const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;
    const MAX_LATITUDE = 85.05112878;

    function clamp(value, minimum, maximum) {
        return Math.min(maximum, Math.max(minimum, value));
    }

    function normalizeLongitude(longitude) {
        return ((longitude + 180) % 360 + 360) % 360 - 180;
    }

    function calculatePlan(options) {
        const widthKm = clamp(Number(options?.widthKm) || 1, 0.1, 1000);
        const heightKm = clamp(Number(options?.heightKm) || 1, 0.1, 1000);
        const metersPerPixel = clamp(Number(options?.metersPerPixel) || 10, 1, 1000);
        const requestedWidthPixels = Math.ceil(widthKm * 1000 / metersPerPixel);
        const requestedHeightPixels = Math.ceil(heightKm * 1000 / metersPerPixel);
        const columns = Math.max(1, Math.ceil(requestedWidthPixels / TILE_WIDTH));
        const rows = Math.max(1, Math.ceil(requestedHeightPixels / TILE_HEIGHT));
        const tileCount = columns * rows;
        const rawBytes = tileCount * TILE_BYTES;
        const indexBytes = tileCount * INDEX_BYTES_PER_TILE;
        const totalBytes = HEADER_BYTES + indexBytes + rawBytes;
        const actualWidthMeters = columns * TILE_WIDTH * metersPerPixel;
        const actualHeightMeters = rows * TILE_HEIGHT * metersPerPixel;

        return Object.freeze({
            widthKm,
            heightKm,
            metersPerPixel,
            requestedWidthPixels,
            requestedHeightPixels,
            columns,
            rows,
            tileCount,
            rawBytes,
            indexBytes,
            headerBytes: HEADER_BYTES,
            totalBytes,
            actualWidthMeters,
            actualHeightMeters,
            screenWidthMeters: TILE_WIDTH * metersPerPixel,
            screenHeightMeters: TILE_HEIGHT * metersPerPixel,
            capacityBytes: FLASH_CAPACITY,
            capacityRatio: totalBytes / FLASH_CAPACITY,
            fits: totalBytes <= FLASH_CAPACITY
        });
    }

    function calculatePyramid(options) {
        const levels = PYRAMID_RESOLUTIONS.map(metersPerPixel =>
            calculatePlan({ ...options, metersPerPixel })
        );
        const rawBytes = levels.reduce((sum, level) => sum + level.rawBytes, 0);
        const dataBytes = Math.ceil(rawBytes / HEADER_BYTES) * HEADER_BYTES;
        const totalBytes = HEADER_BYTES + dataBytes;
        return Object.freeze({
            widthKm: levels[0].widthKm,
            heightKm: levels[0].heightKm,
            levels: Object.freeze(levels),
            totalTileCount: levels.reduce((sum, level) => sum + level.tileCount, 0),
            rawBytes,
            dataBytes,
            headerBytes: HEADER_BYTES,
            totalBytes,
            capacityBytes: FLASH_CAPACITY,
            capacityRatio: totalBytes / FLASH_CAPACITY,
            fits: totalBytes <= FLASH_CAPACITY
        });
    }

    function fitPyramid(options) {
        const requestedWidthKm = clamp(Number(options?.widthKm) || 1, 1, 1000);
        const requestedHeightKm = clamp(Number(options?.heightKm) || 1, 1, 1000);
        const requested = calculatePyramid({
            widthKm: requestedWidthKm,
            heightKm: requestedHeightKm
        });
        if (requested.fits) {
            return Object.freeze({
                plan: requested,
                widthKm: requestedWidthKm,
                heightKm: requestedHeightKm,
                limited: false
            });
        }

        let minimum = 0;
        let maximum = 1;
        let widthKm = 1;
        let heightKm = 1;
        let plan = calculatePyramid({ widthKm, heightKm });
        for (let iteration = 0; iteration < 32; iteration += 1) {
            const scale = (minimum + maximum) / 2;
            const candidateWidthKm = Math.max(1, requestedWidthKm * scale);
            const candidateHeightKm = Math.max(1, requestedHeightKm * scale);
            const candidate = calculatePyramid({
                widthKm: candidateWidthKm,
                heightKm: candidateHeightKm
            });
            if (candidate.fits) {
                minimum = scale;
                widthKm = candidateWidthKm;
                heightKm = candidateHeightKm;
                plan = candidate;
            } else {
                maximum = scale;
            }
        }
        return Object.freeze({ plan, widthKm, heightKm, limited: true });
    }

    function boundsFromCenter(latitude, longitude, widthMeters, heightMeters) {
        const lat = clamp(Number(latitude) || 0, -MAX_LATITUDE, MAX_LATITUDE);
        const lon = normalizeLongitude(Number(longitude) || 0);
        const latitudeDelta = heightMeters / (2 * 111320);
        const longitudeScale = Math.max(0.01, Math.cos(lat * Math.PI / 180));
        const longitudeDelta = widthMeters / (2 * 111320 * longitudeScale);
        return Object.freeze({
            north: clamp(lat + latitudeDelta, -MAX_LATITUDE, MAX_LATITUDE),
            south: clamp(lat - latitudeDelta, -MAX_LATITUDE, MAX_LATITUDE),
            west: normalizeLongitude(lon - longitudeDelta),
            east: normalizeLongitude(lon + longitudeDelta)
        });
    }

    function project(latitude, longitude, zoom) {
        const lat = clamp(Number(latitude) || 0, -MAX_LATITUDE, MAX_LATITUDE);
        const lon = normalizeLongitude(Number(longitude) || 0);
        const scale = 256 * Math.pow(2, zoom);
        const sine = Math.sin(lat * Math.PI / 180);
        return {
            x: (lon + 180) / 360 * scale,
            y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * scale
        };
    }

    function unproject(x, y, zoom) {
        const scale = 256 * Math.pow(2, zoom);
        const longitude = x / scale * 360 - 180;
        const n = Math.PI - 2 * Math.PI * y / scale;
        const latitude = 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
        return {
            latitude: clamp(latitude, -MAX_LATITUDE, MAX_LATITUDE),
            longitude: normalizeLongitude(longitude)
        };
    }

    function groundResolution(latitude, zoom) {
        const lat = clamp(Number(latitude) || 0, -MAX_LATITUDE, MAX_LATITUDE);
        return Math.cos(lat * Math.PI / 180) * EARTH_CIRCUMFERENCE /
            (256 * Math.pow(2, zoom));
    }

    function zoomForBounds(latitude, widthMeters, heightMeters, widthPixels, heightPixels) {
        const requiredResolution = Math.max(
            widthMeters / Math.max(1, widthPixels),
            heightMeters / Math.max(1, heightPixels)
        );
        const numerator = Math.cos(clamp(latitude, -MAX_LATITUDE, MAX_LATITUDE) * Math.PI / 180) *
            EARTH_CIRCUMFERENCE;
        return clamp(Math.floor(Math.log2(numerator / (256 * requiredResolution))), 1, 19);
    }

    function zoomForResolution(latitude, metersPerPixel) {
        const numerator = Math.cos(clamp(latitude, -MAX_LATITUDE, MAX_LATITUDE) * Math.PI / 180) *
            EARTH_CIRCUMFERENCE;
        return clamp(Math.round(Math.log2(numerator / (256 * metersPerPixel))), 1, 19);
    }

    return Object.freeze({
        TILE_WIDTH,
        TILE_HEIGHT,
        TILE_BYTES,
        INDEX_BYTES_PER_TILE,
        HEADER_BYTES,
        FLASH_CAPACITY,
        PYRAMID_RESOLUTIONS,
        MAX_LATITUDE,
        calculatePlan,
        calculatePyramid,
        fitPyramid,
        boundsFromCenter,
        project,
        unproject,
        groundResolution,
        zoomForBounds,
        zoomForResolution,
        normalizeLongitude
    });
});
