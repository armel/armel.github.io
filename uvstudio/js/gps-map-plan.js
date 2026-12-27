/* Pure geometry and capacity model for the UV-K10 Pro GPS-map selector. */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.UVStudioGPSMapPlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const TILE_WIDTH = 128;
    const TILE_HEIGHT = 64;
    // Conservative v13 bitstream estimates derived from the measured v12
    // profiles and the 26.9-27.6% lossless gain on real Annecy packages. They
    // only seed the plan: the
    // generator grows an under-filled map and crops an over-full one with the
    // real encoded bytes, so the detail value stays on the cautious side.
    const QUALITY_TILE_BYTES = Object.freeze({
        surface: Object.freeze({ detail: 132, coarse: 88 }),
        balanced: Object.freeze({ detail: 175, coarse: 120 }),
        faithful: Object.freeze({ detail: 226, coarse: 157 })
    });
    const TILE_BYTES = QUALITY_TILE_BYTES.balanced.coarse;
    const DETAIL_TILE_BYTES = QUALITY_TILE_BYTES.balanced.detail;
    const INDEX_BYTES_PER_TILE = 2;
    const PAGE_METADATA_BYTES_PER_TILE = 0;
    const LEVEL_DIRECTORY_END_BYTES = 0;
    const INDEX_BYTES_PER_ROW = 4;
    // The generator enforces the resolution-specific maximum for every tile.
    const ESTIMATED_PAGE_DATA_RATIO = 1;
    const HEADER_BYTES = 4096;
    const FLASH_CAPACITY = 0x0A0000; // 640 KiB: 0x160000..0x1FFFFF
    const MAX_LEVELS = 5;
    const AVAILABLE_RESOLUTIONS = Object.freeze([1, 2, 5, 10, 20, 50, 100, 250]);
    const DEFAULT_RESOLUTIONS = Object.freeze([10, 20, 50, 100, 250]);
    const PYRAMID_RESOLUTIONS = DEFAULT_RESOLUTIONS;
    // On a map with buildings (finest level of 1 or 2 m), the 5 m level only
    // covers this part of its natural width: the Flash it gives back goes to
    // the detail level. The coarser levels are cheap and keep the full reach.
    const DETAIL_MAX_RESOLUTION = 2;
    const REDUCED_RESOLUTION = 5;
    const REDUCED_REACH = 0.6;
    const EARTH_RADIUS = 6378137;
    const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;
    const MAX_LATITUDE = 85.05112878;

    function clamp(value, minimum, maximum) {
        return Math.min(maximum, Math.max(minimum, value));
    }

    function normalizeLongitude(longitude) {
        return ((longitude + 180) % 360 + 360) % 360 - 180;
    }

    function normalizeQuality(value) {
        return Object.prototype.hasOwnProperty.call(QUALITY_TILE_BYTES, value) ? value : "balanced";
    }

    function tileBytesForResolution(metersPerPixel, quality) {
        const sizes = QUALITY_TILE_BYTES[normalizeQuality(quality)];
        return metersPerPixel <= 2 ? sizes.detail : sizes.coarse;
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
        const quality = normalizeQuality(options?.quality);
        const tileBytes = tileBytesForResolution(metersPerPixel, quality);
        const rawBytes = tileCount * tileBytes;
        const indexBytes = tileCount * INDEX_BYTES_PER_TILE + rows * INDEX_BYTES_PER_ROW;
        const pageMetadataBytes = tileCount * PAGE_METADATA_BYTES_PER_TILE;
        const estimatedPageBytes = Math.ceil(rawBytes * ESTIMATED_PAGE_DATA_RATIO);
        const estimatedPayloadBytes = indexBytes + pageMetadataBytes + estimatedPageBytes;
        const totalBytes = HEADER_BYTES + estimatedPayloadBytes;
        const actualWidthMeters = columns * TILE_WIDTH * metersPerPixel;
        const actualHeightMeters = rows * TILE_HEIGHT * metersPerPixel;

        return Object.freeze({
            widthKm,
            heightKm,
            quality,
            metersPerPixel,
            requestedWidthPixels,
            requestedHeightPixels,
            columns,
            rows,
            tileCount,
            tileBytes,
            rawBytes,
            indexBytes,
            pageMetadataBytes,
            estimatedPageBytes,
            estimatedPayloadBytes,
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

    function normalizeResolutions(values) {
        const source = values == null ? DEFAULT_RESOLUTIONS : Array.from(values);
        const resolutions = [...new Set(source.map(Number).filter(value =>
            Number.isInteger(value) && AVAILABLE_RESOLUTIONS.includes(value)
        ))].sort((first, second) => first - second);
        if (!resolutions.length || resolutions.length > MAX_LEVELS) {
            throw new RangeError(`GPS map requires between 1 and ${MAX_LEVELS} zoom levels.`);
        }
        return resolutions;
    }

    // How much wider than the detail level an overview level may be. Infinity
    // keeps the historical pyramid, where every level stores as many tiles as
    // the detail one; 1 makes every overview cover just the detail area.
    function normalizeSpread(value) {
        const spread = Number(value);
        return Number.isFinite(spread) && spread >= 1 ? spread : Infinity;
    }

    function naturalReach(metersPerPixel, detailResolution) {
        const scale = metersPerPixel / detailResolution;
        return detailResolution <= DETAIL_MAX_RESOLUTION && metersPerPixel === REDUCED_RESOLUTION ?
            scale * REDUCED_REACH : scale;
    }

    function calculatePyramid(options) {
        const resolutions = normalizeResolutions(options?.resolutions);
        const detailWidthKm = clamp(Number(options?.widthKm) || 1, 0.1, 1000);
        const detailHeightKm = clamp(Number(options?.heightKm) || 1, 0.1, 1000);
        const detailResolution = resolutions[0];
        const spread = normalizeSpread(options?.spread);
        const detail = calculatePlan({ ...options, widthKm: detailWidthKm,
            heightKm: detailHeightKm, metersPerPixel: detailResolution });
        const levels = resolutions.map(metersPerPixel => {
            const coverageScale = Math.min(naturalReach(metersPerPixel, detailResolution), spread);
            // A capped overview measures from the stored (tile-rounded) detail
            // area, so zooming out never shows a blank strip around it.
            const capped = coverageScale < metersPerPixel / detailResolution;
            const plan = calculatePlan({
                ...options,
                widthKm: (capped ? detail.actualWidthMeters / 1000 : detailWidthKm) * coverageScale,
                heightKm: (capped ? detail.actualHeightMeters / 1000 : detailHeightKm) * coverageScale,
                metersPerPixel
            });
            return Object.freeze({ ...plan, coverageScale });
        });
        const rawBytes = levels.reduce((sum, level) => sum + level.rawBytes, 0);
        const indexBytes = levels.reduce((sum, level) => sum + level.indexBytes, 0);
        const pageMetadataBytes = levels.reduce((sum, level) => sum + level.pageMetadataBytes, 0);
        const estimatedPayloadBytes = levels.reduce((sum, level) => sum + level.estimatedPayloadBytes, 0);
        const dataBytes = Math.ceil(estimatedPayloadBytes / HEADER_BYTES) * HEADER_BYTES;
        const totalBytes = HEADER_BYTES + dataBytes;
        return Object.freeze({
            widthKm: detailWidthKm,
            heightKm: detailHeightKm,
            spread,
            levels: Object.freeze(levels),
            totalTileCount: levels.reduce((sum, level) => sum + level.tileCount, 0),
            rawBytes,
            indexBytes,
            pageMetadataBytes,
            estimatedPayloadBytes,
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
        const resolutions = normalizeResolutions(options?.resolutions);
        const quality = normalizeQuality(options?.quality);
        const spread = normalizeSpread(options?.spread);
        const requested = calculatePyramid({
            widthKm: requestedWidthKm,
            heightKm: requestedHeightKm,
            resolutions,
            quality,
            spread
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
        let plan = calculatePyramid({ widthKm, heightKm, resolutions, quality, spread });
        for (let iteration = 0; iteration < 32; iteration += 1) {
            const scale = (minimum + maximum) / 2;
            const candidateWidthKm = Math.max(1, requestedWidthKm * scale);
            const candidateHeightKm = Math.max(1, requestedHeightKm * scale);
            const candidate = calculatePyramid({
                widthKm: candidateWidthKm,
                heightKm: candidateHeightKm,
                resolutions,
                quality,
                spread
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

    function maximizePyramid(options) {
        const requestedWidthKm = clamp(Number(options?.widthKm) || 1, 1, 1000);
        const requestedHeightKm = clamp(Number(options?.heightKm) || 1, 1, 1000);
        const resolutions = normalizeResolutions(options?.resolutions);
        const quality = normalizeQuality(options?.quality);
        const spread = normalizeSpread(options?.spread);
        const fitted = fitPyramid({
            widthKm: requestedWidthKm,
            heightKm: requestedHeightKm,
            resolutions,
            quality,
            spread
        });
        const maximumScale = Math.min(1000 / fitted.widthKm, 1000 / fitted.heightKm);
        let minimum = 1;
        let maximum = Math.max(1, maximumScale);
        let widthKm = fitted.widthKm;
        let heightKm = fitted.heightKm;
        let plan = fitted.plan;
        for (let iteration = 0; iteration < 40 && maximum - minimum > 1e-9; iteration += 1) {
            const scale = (minimum + maximum) / 2;
            const candidateWidthKm = fitted.widthKm * scale;
            const candidateHeightKm = fitted.heightKm * scale;
            const candidate = calculatePyramid({
                widthKm: candidateWidthKm,
                heightKm: candidateHeightKm,
                resolutions,
                quality,
                spread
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
        return Object.freeze({
            plan,
            widthKm,
            heightKm,
            limited: widthKm < requestedWidthKm - 1e-6 || heightKm < requestedHeightKm - 1e-6,
            expanded: widthKm > requestedWidthKm + 1e-6 || heightKm > requestedHeightKm + 1e-6
        });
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
        DETAIL_TILE_BYTES,
        INDEX_BYTES_PER_TILE,
        PAGE_METADATA_BYTES_PER_TILE,
        LEVEL_DIRECTORY_END_BYTES,
        INDEX_BYTES_PER_ROW,
        ESTIMATED_PAGE_DATA_RATIO,
        HEADER_BYTES,
        FLASH_CAPACITY,
        MAX_LEVELS,
        AVAILABLE_RESOLUTIONS,
        DEFAULT_RESOLUTIONS,
        PYRAMID_RESOLUTIONS,
        MAX_LATITUDE,
        calculatePlan,
        calculatePyramid,
        fitPyramid,
        maximizePyramid,
        boundsFromCenter,
        project,
        unproject,
        groundResolution,
        zoomForBounds,
        zoomForResolution,
        tileBytesForResolution, normalizeQuality, normalizeSpread, QUALITY_TILE_BYTES,
        normalizeLongitude
    });
});
