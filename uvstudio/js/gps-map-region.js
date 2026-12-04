/* Regional Overpass endpoint selection for the UV Studio GPS-map tool. */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.UVStudioGPSMapRegion = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const REGIONS = Object.freeze({
        EUROPE: "europe",
        NORTH_AMERICA: "north-america",
        CENTRAL_AMERICA: "central-america",
        SOUTH_AMERICA: "south-america",
        ASIA: "asia",
        AFRICA: "africa",
        OCEANIA: "oceania"
    });

    const ENDPOINTS = Object.freeze({
        [REGIONS.EUROPE]: "https://ovp.dresel.systems/api/interpreter",
        [REGIONS.NORTH_AMERICA]: "https://ovp.dresel.systems/api-na/interpreter",
        [REGIONS.CENTRAL_AMERICA]: "https://ovp.dresel.systems/api-ca/interpreter",
        [REGIONS.SOUTH_AMERICA]: "https://ovp.dresel.systems/api-sa/interpreter",
        [REGIONS.ASIA]: "https://ovp.dresel.systems/api-as/interpreter",
        [REGIONS.AFRICA]: "https://ovp.dresel.systems/api-af/interpreter",
        [REGIONS.OCEANIA]: "https://ovp.dresel.systems/api-oc/interpreter"
    });

    function normalizeLongitude(longitude) {
        return ((longitude + 180) % 360 + 360) % 360 - 180;
    }

    function isMexico(latitude, longitude) {
        return latitude >= 14 && latitude <= 33.5 &&
            longitude >= -118.5 && longitude <= -86.5 &&
            (latitude >= 18 || longitude <= -92);
    }

    function isHawaii(latitude, longitude) {
        return latitude >= 18 && latitude <= 23 &&
            longitude >= -161 && longitude <= -154;
    }

    function europeSouthBoundary(longitude) {
        if (longitude < -10) return 34;
        if (longitude < 0) return 36;
        if (longitude < 12) return 38;
        if (longitude < 20) return 34;
        if (longitude < 30) return 33;
        if (longitude < 42) return 35;
        return 45;
    }

    function regionForCoordinates(latitudeValue, longitudeValue) {
        const latitude = Number(latitudeValue);
        const longitudeNumber = Number(longitudeValue);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitudeNumber)) {
            return REGIONS.EUROPE;
        }
        const longitude = normalizeLongitude(longitudeNumber);

        // Australia, New Zealand and the Pacific islands. Hawaii remains in
        // the North America extract because it is part of the US dataset.
        if (!isHawaii(latitude, longitude) && latitude >= -55 && latitude <= 25 &&
            (longitude >= 130 || longitude <= -130)) {
            return REGIONS.OCEANIA;
        }
        if (latitude <= -10 && longitude >= 105) return REGIONS.OCEANIA;

        if (longitude <= -30) {
            if (isMexico(latitude, longitude)) return REGIONS.NORTH_AMERICA;

            // Panama and Costa Rica reach below the northern edge of South
            // America; the longitude test keeps Colombia and Venezuela in
            // the South America extract.
            if (latitude < 12.5) {
                if (latitude >= 7 && longitude <= -77) return REGIONS.CENTRAL_AMERICA;
                return REGIONS.SOUTH_AMERICA;
            }
            if (latitude < 28 && longitude > -100 && longitude < -58) {
                return REGIONS.CENTRAL_AMERICA;
            }
            return REGIONS.NORTH_AMERICA;
        }

        if (longitude >= -32 && longitude <= 45 &&
            latitude >= europeSouthBoundary(longitude)) {
            return REGIONS.EUROPE;
        }

        // Africa includes its Atlantic and Indian Ocean islands. East of the
        // Red Sea, positive latitudes belong to the Asia extract.
        if (longitude >= -26 && longitude <= 64 && latitude >= -40 && latitude <= 38 &&
            (longitude <= 34 || latitude <= 12 || latitude < 0)) {
            return REGIONS.AFRICA;
        }

        return REGIONS.ASIA;
    }

    function centerOfBounds(bounds) {
        const north = Number(bounds?.north);
        const south = Number(bounds?.south);
        const west = normalizeLongitude(Number(bounds?.west));
        const east = normalizeLongitude(Number(bounds?.east));
        const longitudeSpan = normalizeLongitude(east - west);
        return Object.freeze({
            latitude: (north + south) / 2,
            longitude: normalizeLongitude(west + longitudeSpan / 2)
        });
    }

    function regionForBounds(bounds) {
        const center = centerOfBounds(bounds);
        return regionForCoordinates(center.latitude, center.longitude);
    }

    function endpointForRegion(region) {
        return ENDPOINTS[region] || ENDPOINTS[REGIONS.EUROPE];
    }

    function endpointForCoordinates(latitude, longitude) {
        return endpointForRegion(regionForCoordinates(latitude, longitude));
    }

    function endpointForBounds(bounds) {
        return endpointForRegion(regionForBounds(bounds));
    }

    return Object.freeze({
        REGIONS,
        ENDPOINTS,
        normalizeLongitude,
        regionForCoordinates,
        centerOfBounds,
        regionForBounds,
        endpointForRegion,
        endpointForCoordinates,
        endpointForBounds
    });
});
