/* Interactive UX proof of concept for choosing an offline UV-K10 Pro map. */
;(function () {
    "use strict";

    const planApi = window.UVStudioGPSMapPlan;
    const packageApi = window.UVStudioGPSMapPackage;
    const regionApi = window.UVStudioGPSMapRegion;
    const TILE_ENDPOINT = "https://a.tile.openstreetmap.fr/osmfr";
    // Exact 3x5 glyphs used by Fusion's gFont3x5 asset (columns, low bit on top).
    const FONT_3X5 = Object.freeze({
        " ": [0x00, 0x00, 0x00], "'": [0x00, 0x03, 0x00], "-": [0x04, 0x04, 0x04],
        ".": [0x00, 0x10, 0x00], "/": [0x18, 0x04, 0x03], ":": [0x00, 0x0A, 0x00],
        "0": [0x1E, 0x11, 0x0F], "1": [0x02, 0x1F, 0x00], "2": [0x19, 0x15, 0x12],
        "3": [0x11, 0x15, 0x0A], "4": [0x07, 0x04, 0x1F], "5": [0x17, 0x15, 0x09],
        "6": [0x1E, 0x15, 0x1D], "7": [0x19, 0x05, 0x03], "8": [0x1F, 0x15, 0x1F],
        "9": [0x17, 0x15, 0x0F], "A": [0x1E, 0x05, 0x1E], "B": [0x1F, 0x15, 0x0A],
        "C": [0x0E, 0x11, 0x11], "D": [0x1F, 0x11, 0x0E], "E": [0x1F, 0x15, 0x15],
        "F": [0x1F, 0x05, 0x05], "G": [0x0E, 0x15, 0x1D], "H": [0x1F, 0x04, 0x1F],
        "I": [0x11, 0x1F, 0x11], "J": [0x08, 0x10, 0x0F], "K": [0x1F, 0x04, 0x1B],
        "L": [0x1F, 0x10, 0x10], "M": [0x1F, 0x06, 0x1F], "N": [0x1F, 0x0E, 0x1F],
        "O": [0x0E, 0x11, 0x0E], "P": [0x1F, 0x05, 0x02], "Q": [0x0E, 0x19, 0x1E],
        "R": [0x1F, 0x0D, 0x16], "S": [0x12, 0x15, 0x09], "T": [0x01, 0x1F, 0x01],
        "U": [0x0F, 0x10, 0x1F], "V": [0x07, 0x18, 0x07], "W": [0x1F, 0x0C, 0x1F],
        "X": [0x1B, 0x04, 0x1B], "Y": [0x03, 0x1C, 0x03], "Z": [0x19, 0x15, 0x13]
    });
    const POI_GLYPHS = Object.freeze([0x0fb, 0x0ba, 0x05b, 0x1d5, 0x1ed, 0x17a]);
    const ROAD_PREFIXES = Object.freeze([
        [/^ROND[- ]POINT(?:\s+|$)/, "RP"],
        [/^BOULEVARD(?:\s+|$)/, "BD"],
        [/^AVENUE(?:\s+|$)/, "AV"],
        [/^IMPASSE(?:\s+|$)/, "IMP"],
        [/^CHEMIN(?:\s+|$)/, "CH"],
        [/^ROUTE(?:\s+|$)/, "RTE"],
        [/^PASSAGE(?:\s+|$)/, "PAS"],
        [/^ALLEE(?:\s+|$)/, "ALL"],
        [/^PLACE(?:\s+|$)/, "PL"],
        [/^SQUARE(?:\s+|$)/, "SQ"],
        [/^QUAI(?:\s+|$)/, "QU"],
        [/^COURS(?:\s+|$)/, "CRS"],
        [/^SENTIER(?:\s+|$)/, "SEN"],
        [/^VOIE(?:\s+|$)/, "VE"],
        [/^AUTOROUTE(?:\s+|$)/, "A"],
        [/^PROMENADE(?:\s+|$)/, "PRM"],
        [/^TRAVERSE(?:\s+|$)/, "TRV"],
        [/^MONTEE(?:\s+|$)/, "MTE"],
        [/^DESCENTE(?:\s+|$)/, "DTE"],
        [/^VENELLE(?:\s+|$)/, "VEN"],
        [/^LOTISSEMENT(?:\s+|$)/, "LOT"],
        [/^RESIDENCE(?:\s+|$)/, "RES"],
        [/^CHAUSSEE(?:\s+|$)/, "CHS"],
        [/^CARREFOUR(?:\s+|$)/, "CRF"],
        [/^ROCADE(?:\s+|$)/, "ROC"],
        [/^RUE(?:\s+|$)/, "R"],
        [/^BD\.?(?:\s+|$)/, "BD"],
        [/^AV\.?(?:\s+|$)/, "AV"],
        [/^IMP\.?(?:\s+|$)/, "IMP"],
        [/^CH\.?(?:\s+|$)/, "CH"],
        [/^RTE\.?(?:\s+|$)/, "RTE"],
        [/^PAS\.?(?:\s+|$)/, "PAS"],
        [/^ALL\.?(?:\s+|$)/, "ALL"],
        [/^PL\.?(?:\s+|$)/, "PL"],
        [/^SQ\.?(?:\s+|$)/, "SQ"]
    ]);

    function normalizeMapLabel(value) {
        if (!value) return "";
        return String(value)
            .replace(/[’‘`]/g, "'")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toUpperCase()
            .replace(/[^A-Z0-9 '\-./]/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function truncateMapLabel(text, maximumLength) {
        const maximum = Math.max(0, Math.floor(Number(maximumLength) || 0));
        if (!maximum) return "";
        if (text.length <= maximum) return text;
        if (maximum === 1) return ".";
        return `${text.slice(0, maximum - 1).trimEnd()}.`;
    }

    function formatMapLabel(value, maximumLength) {
        const text = normalizeMapLabel(value)
            .replace(/^BOULEVARD\s+/, "BD ")
            .replace(/^AVENUE\s+/, "AV ")
            .replace(/^CHEMIN\s+/, "CH ")
            .replace(/^ROUTE\s+/, "RTE ")
            .replace(/^RUE\s+/, "");
        return truncateMapLabel(text, maximumLength);
    }

    function formatRoadMapLabel(value, maximumLength) {
        let name = normalizeMapLabel(value);
        if (!name) return "";
        let prefix = "";
        let hasRoadPrefix = false;
        for (const [pattern, abbreviation] of ROAD_PREFIXES) {
            const match = name.match(pattern);
            if (!match) continue;
            name = name.slice(match[0].length);
            prefix = abbreviation;
            hasRoadPrefix = true;
            break;
        }
        if (hasRoadPrefix) {
            // The road type and its article are much less useful on a 12-cell
            // display than the distinctive part of the name.
            name = name.replace(/^(?:DE LA|DE L[' ]|DU|DES|D[' ]|DE|LE|LA|LES|L[' ])\s*/, "");
        }
        name = name
            .replace(/^GENERAL\s+/, "GAL ")
            .replace(/^MARECHAL\s+/, "MAL ")
            .replace(/^PRESIDENT\s+/, "PDT ")
            .replace(/^DOCTEUR\s+/, "DR ")
            .replace(/^SAINTE\s+/, "STE ")
            .replace(/^SAINT\s+/, "ST ")
            .trim();
        if (!name) return prefix;
        const typed = prefix ? `${prefix} ${name}` : name;
        // Keep the abbreviated type only when the complete useful name still
        // fits. Otherwise spend every cell on the distinguishing name.
        return truncateMapLabel(typed.length <= maximumLength ? typed : name, maximumLength);
    }

    window.UVStudioGPSMapLabels = Object.freeze({
        format: formatMapLabel,
        formatRoad: formatRoadMapLabel
    });

    function isClosedMapArea(element) {
        const geometry = element?.geometry || [];
        if (geometry.length < 4) return false;
        const first = geometry[0];
        const last = geometry[geometry.length - 1];
        return Number.isFinite(first?.lat) && Number.isFinite(first?.lon) &&
            Number.isFinite(last?.lat) && Number.isFinite(last?.lon) &&
            Math.abs(first.lat - last.lat) < 1e-7 &&
            Math.abs(first.lon - last.lon) < 1e-7;
    }

    function isMapTileBoundaryEdge(first, second) {
        return (first.x === 0 && second.x === 0) ||
            (first.x === 127 && second.x === 127) ||
            (first.y === 0 && second.y === 0) ||
            (first.y === 63 && second.y === 63);
    }

    function strokeMapPolygonOutline(context, points) {
        context.beginPath();
        for (let index = 0; index < points.length; index += 1) {
            const first = points[index];
            const second = points[(index + 1) % points.length];
            if (isMapTileBoundaryEdge(first, second)) continue;
            context.moveTo(first.x, first.y);
            context.lineTo(second.x, second.y);
        }
        context.stroke();
    }

    window.UVStudioGPSMapGeometry = Object.freeze({
        isClosedArea: isClosedMapArea,
        isTileBoundaryEdge: isMapTileBoundaryEdge
    });
    const canvas = document.getElementById("gpsMapCanvas");
    const previewElement = document.getElementById("gpsRadioPreview");
    const previewCanvas = document.getElementById("gpsRadioPreviewCanvas");
    if (!planApi || !packageApi || !regionApi || !canvas || !previewElement || !previewCanvas) return;

    const elements = {
        latitude: document.getElementById("gpsMapLatitude"),
        longitude: document.getElementById("gpsMapLongitude"),
        width: document.getElementById("gpsMapWidth"),
        height: document.getElementById("gpsMapHeight"),
        coverages: document.getElementById("gpsMapCoverages"),
        selection: document.getElementById("gpsMapSelection"),
        selectionBadge: document.getElementById("gpsMapSelectionBadge"),
        size: document.getElementById("gpsMapSize"),
        tiles: document.getElementById("gpsMapTiles"),
        alignedArea: document.getElementById("gpsMapAlignedArea"),
        screenArea: document.getElementById("gpsMapScreenArea"),
        bounds: document.getElementById("gpsMapBounds"),
        meter: document.getElementById("gpsMapMeterFill"),
        meterRoot: document.querySelector(".gps-map-meter"),
        capacityNote: document.getElementById("gpsMapCapacityNote"),
        previewLevel: document.getElementById("gpsMapPreviewLevel"),
        previewScale: document.getElementById("gpsMapPreviewScale"),
        quality: document.getElementById("gpsMapQuality"),
        confirmation: document.getElementById("gpsMapSelectionStatus"),
        confirm: document.getElementById("gpsMapConfirm"),
        exportMap: document.getElementById("gpsMapExport"),
        importMap: document.getElementById("gpsMapImport"),
        importFile: document.getElementById("gpsMapImportFile"),
        locate: document.getElementById("gpsMapLocate"),
        fit: document.getElementById("gpsMapFit"),
        zoomIn: document.getElementById("gpsMapZoomIn"),
        zoomOut: document.getElementById("gpsMapZoomOut"),
        zoomLevels: Array.from(document.querySelectorAll('input[name="gpsMapZoomLevel"]'))
    };

    function translate(key, ...values) {
        return window.uvStudioI18n ? window.uvStudioI18n.t(key, ...values) : key;
    }

    function language() {
        return window.uvStudioI18n?.lang || "en";
    }

    function decimal(value, digits) {
        return new Intl.NumberFormat(language(), {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits
        }).format(value);
    }

    function formatBytes(bytes) {
        if (bytes >= 1024 * 1024) return `${decimal(bytes / (1024 * 1024), 2)} MiB`;
        return `${decimal(bytes / 1024, bytes < 100 * 1024 ? 1 : 0)} KiB`;
    }

    function formatDistance(meters) {
        if (meters < 1000) return `${Math.round(meters)} m`;
        const km = meters / 1000;
        return `${decimal(km, km < 10 ? 2 : 1)} km`;
    }

    class SlippyMap {
        constructor(element, options) {
            this.element = element;
            this.tilePane = element.querySelector(".gps-map-tiles");
            this.center = { latitude: options.latitude, longitude: options.longitude };
            this.zoom = options.zoom || 10;
            this.interactive = Boolean(options.interactive);
            this.logicalMetersPerPixel = options.logicalMetersPerPixel || null;
            this.onChange = options.onChange || null;
            this.tiles = new Map();
            this.frame = 0;
            this.drag = null;

            if (this.interactive) this.bindInteraction();
            this.resizeObserver = new ResizeObserver(() => this.scheduleRender());
            this.resizeObserver.observe(element);
            this.scheduleRender();
        }

        bindInteraction() {
            this.element.addEventListener("pointerdown", event => {
                if (event.button !== 0) return;
                this.element.setPointerCapture(event.pointerId);
                this.element.classList.add("is-dragging");
                this.drag = {
                    x: event.clientX,
                    y: event.clientY,
                    world: planApi.project(this.center.latitude, this.center.longitude, this.zoom)
                };
            });

            this.element.addEventListener("pointermove", event => {
                if (!this.drag) return;
                const next = planApi.unproject(
                    this.drag.world.x - (event.clientX - this.drag.x),
                    this.drag.world.y - (event.clientY - this.drag.y),
                    this.zoom
                );
                this.center = next;
                this.scheduleRender(true);
            });

            const stopDragging = event => {
                if (!this.drag) return;
                this.drag = null;
                this.element.classList.remove("is-dragging");
                if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
            };
            this.element.addEventListener("pointerup", stopDragging);
            this.element.addEventListener("pointercancel", stopDragging);

            this.element.addEventListener("wheel", event => {
                event.preventDefault();
                this.setZoom(this.zoom + (event.deltaY < 0 ? 1 : -1));
            }, { passive: false });

            this.element.addEventListener("keydown", event => {
                const moves = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] };
                if (moves[event.key]) {
                    event.preventDefault();
                    const world = planApi.project(this.center.latitude, this.center.longitude, this.zoom);
                    const [dx, dy] = moves[event.key];
                    this.center = planApi.unproject(world.x + dx, world.y + dy, this.zoom);
                    this.scheduleRender(true);
                } else if (event.key === "+" || event.key === "=") {
                    event.preventDefault();
                    this.setZoom(this.zoom + 1);
                } else if (event.key === "-") {
                    event.preventDefault();
                    this.setZoom(this.zoom - 1);
                }
            });
        }

        setCenter(latitude, longitude, notify) {
            this.center = {
                latitude: Math.max(-planApi.MAX_LATITUDE, Math.min(planApi.MAX_LATITUDE, Number(latitude) || 0)),
                longitude: planApi.normalizeLongitude(Number(longitude) || 0)
            };
            this.scheduleRender(Boolean(notify));
        }

        setZoom(zoom, notify = true) {
            this.zoom = Math.max(1, Math.min(19, Math.round(zoom)));
            this.scheduleRender(notify);
        }

        setLogicalMetersPerPixel(value) {
            this.logicalMetersPerPixel = Number(value) || 10;
            this.scheduleRender();
        }

        scheduleRender(notify) {
            this.notifyAfterRender = this.notifyAfterRender || notify;
            if (this.frame) return;
            this.frame = requestAnimationFrame(() => {
                this.frame = 0;
                this.render();
                if (this.notifyAfterRender && this.onChange) this.onChange(this.center, this.zoom);
                this.notifyAfterRender = false;
            });
        }

        render() {
            const width = this.element.clientWidth;
            const height = this.element.clientHeight;
            if (!width || !height) return;

            let zoom = this.zoom;
            let displayScale = 1;
            if (this.logicalMetersPerPixel) {
                zoom = planApi.zoomForResolution(this.center.latitude, this.logicalMetersPerPixel);
                const targetMetersPerCssPixel = this.logicalMetersPerPixel * planApi.TILE_WIDTH / width;
                displayScale = planApi.groundResolution(this.center.latitude, zoom) / targetMetersPerCssPixel;
            }

            const world = planApi.project(this.center.latitude, this.center.longitude, zoom);
            const sourceHalfWidth = width / (2 * displayScale);
            const sourceHalfHeight = height / (2 * displayScale);
            const minimumX = Math.floor((world.x - sourceHalfWidth) / 256) - 1;
            const maximumX = Math.floor((world.x + sourceHalfWidth) / 256) + 1;
            const minimumY = Math.floor((world.y - sourceHalfHeight) / 256) - 1;
            const maximumY = Math.floor((world.y + sourceHalfHeight) / 256) + 1;
            const tileLimit = Math.pow(2, zoom);
            const active = new Set();

            for (let tileY = minimumY; tileY <= maximumY; tileY += 1) {
                if (tileY < 0 || tileY >= tileLimit) continue;
                for (let tileX = minimumX; tileX <= maximumX; tileX += 1) {
                    const wrappedX = ((tileX % tileLimit) + tileLimit) % tileLimit;
                    const key = `${zoom}/${tileX}/${tileY}`;
                    active.add(key);
                    let image = this.tiles.get(key);
                    if (!image) {
                        image = document.createElement("img");
                        image.alt = "";
                        image.draggable = false;
                        image.decoding = "async";
                        image.src = `${TILE_ENDPOINT}/${zoom}/${wrappedX}/${tileY}.png`;
                        this.tilePane.appendChild(image);
                        this.tiles.set(key, image);
                    }
                    const tileSize = 256 * displayScale;
                    image.style.width = `${tileSize}px`;
                    image.style.height = `${tileSize}px`;
                    image.style.transform = `translate(${(tileX * 256 - world.x) * displayScale + width / 2}px, ${(tileY * 256 - world.y) * displayScale + height / 2}px)`;
                }
            }

            for (const [key, image] of this.tiles) {
                if (active.has(key)) continue;
                image.remove();
                this.tiles.delete(key);
            }
        }
    }

    const VECTOR_STYLE = Object.freeze({
        water: 0,
        path: 1,
        railway: 2,
        minor: 3,
        medium: 4,
        major: 5
    });

    const HIGHWAYS_ALL = "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|pedestrian|service|track|path|footway|cycleway)$";
    const HIGHWAYS_REGIONAL = "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link)$";
    const HIGHWAYS_REGIONAL_LOCAL = "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential)$";
    const HIGHWAYS_OVERVIEW = "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$";
    // At 100/250 m the short *_link ways mostly become isolated interchange
    // stubs. Keep the through roads and spend the tiny screen on continuity.
    const HIGHWAYS_OVERVIEW_CORE = "^(motorway|trunk|primary|secondary)$";
    const HIGHWAYS_OVERVIEW_URBAN = "^(motorway|trunk|primary|secondary|tertiary)$";
    const MAX_INITIAL_QUERY_CHUNKS_PER_AXIS = 4;

    const LEVEL_PROFILES = Object.freeze({
        1: { highways: HIGHWAYS_ALL, waterways: "^(river|canal|stream|drain|ditch)$", railways: "^(rail|light_rail|tram)$", places: "^(city|town|village|hamlet)$", amenities: "^(bank|post_office|cafe|townhall|hospital|fuel)$", buildings: "all", tileBytes: 480, queryChunkMeters: 3000, buildingSimplify: 0.6, buildingBytes: 220, minorMode: "all", pathMode: "all", simplify: 0.45, maxLabels: 6, roadQuota: 3, labelBytes: 90, labelLength: 14, preferRef: false, limits: [24, 28, 40, 20, 12, 16], priorities: [16, 20, 30, 38, 34, 52, 64, 78], roadLabels: [90, 85, 80, 70], placesPriority: [108, 104, 100, 82], poiPriority: 76 },
        2: { highways: HIGHWAYS_ALL, waterways: "^(river|canal|stream|drain|ditch)$", railways: "^(rail|light_rail|tram)$", places: "^(city|town|village|hamlet)$", amenities: "^(bank|post_office|cafe|townhall|hospital|fuel)$", buildings: "all", tileBytes: 480, queryChunkMeters: 3000, buildingSimplify: 0.9, buildingBytes: 160, minorMode: "all", pathMode: "all", simplify: 0.55, maxLabels: 5, roadQuota: 3, labelBytes: 84, labelLength: 14, preferRef: false, limits: [22, 26, 36, 18, 11, 10], priorities: [16, 20, 29, 37, 33, 51, 64, 78], roadLabels: [90, 84, 79, 68], placesPriority: [108, 104, 100, 82], poiPriority: 74 },
        5: { highways: HIGHWAYS_ALL, waterways: "^(river|canal|stream|drain|ditch)$", railways: "^(rail|light_rail|tram)$", places: "^(city|town|village|hamlet)$", amenities: "^(post_office|townhall|hospital|fuel)$", buildings: "", tileBytes: 240, queryChunkMeters: 12000, minorMode: "named-service", pathMode: "important", simplify: 0.75, maxLabels: 5, roadQuota: 3, labelBytes: 76, labelLength: 14, preferRef: false, limits: [20, 22, 28, 12, 9, 0], priorities: [16, 20, 0, 34, 32, 50, 64, 79], roadLabels: [91, 83, 76, 62], placesPriority: [108, 104, 100, 80], poiPriority: 72 },
        10: { highways: HIGHWAYS_ALL, waterways: "^(river|canal|stream)$", railways: "^(rail|light_rail|tram)$", places: "^(city|town|village)$", amenities: "^(hospital|fuel)$", buildings: "", tileBytes: 273, queryChunkMeters: 4000, minorMode: "named", pathMode: "named", simplify: 0.9, maxLabels: 3, roadQuota: 2, labelBytes: 54, labelLength: 12, preferRef: false, limits: [20, 22, 24, 10, 9, 0], priorities: [16, 20, 0, 29, 31, 47, 66, 80], roadLabels: [92, 82, 72, 58], placesPriority: [106, 102, 98, 0], poiPriority: 74 },
        20: { highways: HIGHWAYS_ALL, waterways: "^(river|canal|stream)$", railways: "^(rail|light_rail)$", places: "^(city|town|village)$", amenities: "", buildings: "", tileBytes: 273, queryChunkMeters: 16000, minorMode: "named", pathMode: "named", simplify: 1, maxLabels: 3, roadQuota: 1, labelBytes: 48, labelLength: 12, preferRef: false, spreadNetwork: true, limits: [22, 24, 14, 6, 8, 0], priorities: [17, 22, 0, 20, 29, 38, 68, 82], roadLabels: [88, 78, 60, 0], placesPriority: [112, 108, 100, 0], poiPriority: 0 },
        50: { highways: HIGHWAYS_REGIONAL_LOCAL, waterways: "^(river|canal)$", railways: "^rail$", places: "^(city|town|village)$", amenities: "", buildings: "", tileBytes: 273, queryChunkMeters: 30000, minorMode: "named", pathMode: "none", simplify: 1.25, maxLabels: 3, roadQuota: 1, labelBytes: 44, labelLength: 12, preferRef: true, spreadNetwork: true, limits: [24, 22, 12, 0, 8, 0], priorities: [18, 24, 0, 0, 31, 40, 68, 84], roadLabels: [86, 72, 58, 0], placesPriority: [116, 111, 102, 92], poiPriority: 0 },
        100: { highways: HIGHWAYS_OVERVIEW_URBAN, waterways: "^(river|canal)$", railways: "^rail$", mainRailways: true, places: "^(city|town|village)$", amenities: "", buildings: "", tileBytes: 480, queryChunkMeters: 8000, minorMode: "none", pathMode: "none", simplify: 1.5, maxLabels: 2, roadQuota: 1, labelBytes: 32, labelLength: 12, preferRef: true, spreadNetwork: true, routeAware: true, separateArterials: true, minRoadPixels: 3, limits: [80, 120, 0, 0, 5, 0], priorities: [19, 26, 0, 0, 27, 0, 72, 84], roadLabels: [84, 66, 0, 0], placesPriority: [122, 114, 104, 0], poiPriority: 0 },
        250: { highways: HIGHWAYS_OVERVIEW_CORE, waterways: "^(river|canal)$", railways: "", places: "^(city|town|village)$", amenities: "", buildings: "", tileBytes: 420, queryChunkMeters: 16000, minorMode: "none", pathMode: "none", simplify: 2, maxLabels: 2, roadQuota: 1, labelBytes: 28, labelLength: 12, preferRef: true, spreadNetwork: true, routeAware: true, separateArterials: true, minRoadPixels: 4, villageFallback: true, limits: [100, 80, 0, 0, 0, 0], priorities: [20, 28, 0, 0, 0, 0, 68, 88], roadLabels: [80, 58, 0, 0], placesPriority: [126, 118, 92, 0], poiPriority: 0 }
    });

    // Every profile names its own tile budget so the quality factor applies to
    // all levels: 273 × 0.88 keeps balanced overview tiles at 240 bytes, while
    // Surface (186) and Faithful (322) really change them.
    function levelProfile(metersPerPixel) {
        const resolutions = Object.keys(LEVEL_PROFILES).map(Number).sort((a, b) => a - b);
        const base = LEVEL_PROFILES[resolutions.find(value => metersPerPixel <= value) ||
            resolutions[resolutions.length - 1]];
        const quality = planApi.normalizeQuality(elements.quality?.value);
        const factor = quality === "surface" ? 0.68 : quality === "faithful" ? 1.18 : 0.88;
        const scale = value => Math.max(0, Math.round((value || 0) * factor));
        const tileBytes = Math.min(packageApi.VECTOR_TILE_MAX, scale(base.tileBytes));
        const labelBytes = scale(base.labelBytes);
        const waterBytes = quality === "surface" ? 24 : quality === "faithful" ? 48 : 36;
        const poiBytes = quality === "surface" ? 8 : quality === "faithful" ? 24 : 16;
        // Keep at least 28% for the navigational network. Rich buildings and
        // labels must never crowd the actual roads out of a faithful tile.
        const reservedLimit = Math.max(0, tileBytes - 1 - Math.round(tileBytes * 0.28));
        const buildingBytes = Math.min(scale(base.buildingBytes),
            Math.max(0, reservedLimit - labelBytes - waterBytes - poiBytes));
        return {
            ...base,
            quality,
            tileBytes,
            buildingBytes,
            labelBytes,
            waterBytes,
            poiBytes,
            maxLabels: Math.max(1, base.maxLabels + (quality === "faithful" ? 1 :
                quality === "surface" ? -1 : 0)),
            limits: base.limits.map(value => scale(value)),
            buildingSimplify: (base.buildingSimplify || base.simplify) *
                (quality === "faithful" ? 0.75 : quality === "surface" ? 1.35 : 1)
        };
    }

    class VectorTileWriter {
        constructor(profile) {
            this.polylines = [];
            this.polygons = [];
            this.waterPolygons = [];
            this.pois = [];
            this.labels = [];
            this.profile = profile;
        }

        clipSegment(start, end) {
            let x0 = start.x;
            let y0 = start.y;
            let x1 = end.x;
            let y1 = end.y;
            const code = (x, y) => (x < 0 ? 1 : x > 127 ? 2 : 0) |
                (y < 0 ? 4 : y > 63 ? 8 : 0);
            for (;;) {
                const first = code(x0, y0);
                const second = code(x1, y1);
                if (!(first | second)) break;
                if (first & second) return null;
                const outside = first || second;
                let x;
                let y;
                if (outside & 8) {
                    x = x0 + (x1 - x0) * (63 - y0) / (y1 - y0);
                    y = 63;
                } else if (outside & 4) {
                    x = x0 + (x1 - x0) * -y0 / (y1 - y0);
                    y = 0;
                } else if (outside & 2) {
                    y = y0 + (y1 - y0) * (127 - x0) / (x1 - x0);
                    x = 127;
                } else {
                    y = y0 + (y1 - y0) * -x0 / (x1 - x0);
                    x = 0;
                }
                if (outside === first) {
                    x0 = x;
                    y0 = y;
                } else {
                    x1 = x;
                    y1 = y;
                }
            }
            return [x0, y0, x1, y1].map((value, index) =>
                Math.max(0, Math.min(index % 2 ? 63 : 127, Math.round(value)))
            );
        }

        storePolyline(points, style, priority, routeKey = "") {
            if (points.length < 2) return;
            // Selection budgets each piece as if stored alone. finish() then
            // stitches the selected pieces, so the tile only gets smaller.
            this.polylines.push({
                style,
                priority,
                routeKey,
                points,
                size: packageApi.polylineSize(points),
                order: this.polylines.length
            });
        }

        addPolyline(points, style, priority, routeKey = "") {
            let chain = [];
            let chainPriority = priority;
            const flush = () => {
                this.storePolyline(chain, style, chainPriority, routeKey);
                chain = [];
                chainPriority = priority;
            };
            for (let index = 1; index < points.length; index += 1) {
                const clipped = this.clipSegment(points[index - 1], points[index]);
                if (!clipped || (clipped[0] === clipped[2] && clipped[1] === clipped[3])) continue;
                const distance = Math.hypot((clipped[0] + clipped[2]) / 2 - 64,
                    (clipped[1] + clipped[3]) / 2 - 32);
                // At overview scales the selected network is already spread
                // across the screen. A second centre bonus here used to throw
                // its outer roads away again and made 50, 100 and 250 m/px
                // display almost the same central fragments.
                const proximity = this.profile?.spreadNetwork
                    ? 0 : Math.max(0, 4 - Math.floor(distance / 20));
                const start = { x: clipped[0], y: clipped[1] };
                const end = { x: clipped[2], y: clipped[3] };
                const previous = chain[chain.length - 1];
                if (!previous || previous.x !== start.x || previous.y !== start.y) {
                    flush();
                    chain = [start, end];
                } else if (chain.length >= packageApi.VECTOR_POLYLINE_POINTS_MAX) {
                    flush();
                    chain = [start, end];
                } else {
                    chain.push(end);
                }
                chainPriority = Math.max(chainPriority, priority + proximity);
            }
            flush();
        }

        clipPolygon(points) {
            let output = points.map(point => ({ x: point.x, y: point.y }));
            if (output.length > 1 && output[0].x === output[output.length - 1].x &&
                output[0].y === output[output.length - 1].y) output.pop();
            const boundaries = [
                { inside: point => point.x >= 0, intersect: (start, end) => ({
                    x: 0, y: start.y + (end.y - start.y) * (0 - start.x) / (end.x - start.x)
                }) },
                { inside: point => point.x <= 127, intersect: (start, end) => ({
                    x: 127, y: start.y + (end.y - start.y) * (127 - start.x) / (end.x - start.x)
                }) },
                { inside: point => point.y >= 0, intersect: (start, end) => ({
                    x: start.x + (end.x - start.x) * (0 - start.y) / (end.y - start.y), y: 0
                }) },
                { inside: point => point.y <= 63, intersect: (start, end) => ({
                    x: start.x + (end.x - start.x) * (63 - start.y) / (end.y - start.y), y: 63
                }) }
            ];
            for (const boundary of boundaries) {
                const input = output;
                output = [];
                if (!input.length) break;
                let start = input[input.length - 1];
                for (const end of input) {
                    const startInside = boundary.inside(start);
                    const endInside = boundary.inside(end);
                    if (endInside) {
                        if (!startInside) output.push(boundary.intersect(start, end));
                        output.push(end);
                    } else if (startInside) output.push(boundary.intersect(start, end));
                    start = end;
                }
            }
            return output;
        }

        compactPolygon(points, maximum = 16) {
            const compact = [];
            for (const point of points) {
                const rounded = {
                    x: Math.max(0, Math.min(127, Math.round(point.x))),
                    y: Math.max(0, Math.min(63, Math.round(point.y)))
                };
                const previous = compact[compact.length - 1];
                if (!previous || previous.x !== rounded.x || previous.y !== rounded.y)
                    compact.push(rounded);
            }
            if (compact.length > 1 && compact[0].x === compact[compact.length - 1].x &&
                compact[0].y === compact[compact.length - 1].y) compact.pop();
            while (compact.length > maximum) {
                let remove = 0;
                let smallest = Infinity;
                for (let index = 0; index < compact.length; index += 1) {
                    const previous = compact[(index + compact.length - 1) % compact.length];
                    const point = compact[index];
                    const next = compact[(index + 1) % compact.length];
                    const area = Math.abs((point.x - previous.x) * (next.y - previous.y) -
                        (point.y - previous.y) * (next.x - previous.x));
                    if (area < smallest) {
                        smallest = area;
                        remove = index;
                    }
                }
                compact.splice(remove, 1);
            }
            return compact;
        }

        addPolygon(points, priority, kind = "building") {
            const clipped = this.compactPolygon(this.clipPolygon(points));
            if (clipped.length < 3) return;
            let area = 0;
            let centerX = 0;
            let centerY = 0;
            for (let index = 0; index < clipped.length; index += 1) {
                const point = clipped[index];
                const next = clipped[(index + 1) % clipped.length];
                area += point.x * next.y - next.x * point.y;
                centerX += point.x;
                centerY += point.y;
            }
            if (Math.abs(area) < 2) return;
            centerX /= clipped.length;
            centerY /= clipped.length;
            const distance = Math.hypot(centerX - 64, centerY - 32);
            const proximity = Math.max(0, 4 - Math.floor(distance / 20));
            const target = kind === "water" ? this.waterPolygons : this.polygons;
            let compactSize = 4;
            for (let index = 1; index < clipped.length; index += 1) {
                const dx = clipped[index].x - clipped[index - 1].x;
                const dy = clipped[index].y - clipped[index - 1].y;
                compactSize += dx >= -7 && dx <= 7 && dy >= -7 && dy <= 7 ? 1 : 3;
            }
            target.push({ points: clipped, priority: priority + proximity,
                compact: kind === "building" && compactSize < 2 + clipped.length * 2,
                size: kind === "building" ? Math.min(compactSize, 2 + clipped.length * 2) :
                    2 + clipped.length * 2, order: target.length });
        }

        addWaterPolygon(points, priority) {
            this.addPolygon(points, priority, "water");
        }

        addPoi(type, x, y, priority) {
            if (!Number.isInteger(type) || type < 1 || type > packageApi.VECTOR_POI_TYPE_MAX) return;
            this.pois.push({ type, x: Math.max(0, Math.min(127, Math.round(x))),
                y: Math.max(0, Math.min(63, Math.round(y))), priority, order: this.pois.length });
        }

        addLabel(text, x, y, priority, category = "place") {
            const value = String(text || "").slice(0, 16);
            if (!value) return;
            this.labels.push({
                text: value,
                x: Math.max(0, Math.min(127, Math.round(x))),
                y: Math.max(0, Math.min(63, Math.round(y))),
                priority: priority + 30,
                category: category === "road" ? "road" : "place",
                order: this.labels.length
            });
        }

        finish() {
            if (this.profile?.routeAware) {
                const routes = new Map();
                for (const polyline of this.polylines) {
                    if (!polyline.routeKey) continue;
                    const route = routes.get(polyline.routeKey) || {
                        polylines: [], length: 0, cells: new Set()
                    };
                    route.polylines.push(polyline);
                    for (let index = 1; index < polyline.points.length; index += 1) {
                        const start = polyline.points[index - 1];
                        const end = polyline.points[index];
                        route.length += Math.hypot(end.x - start.x, end.y - start.y);
                        const x = (start.x + end.x) / 2;
                        const y = (start.y + end.y) / 2;
                        route.cells.add(Math.max(0, Math.min(3, Math.floor(x / 32))) +
                            Math.max(0, Math.min(1, Math.floor(y / 32))) * 4);
                    }
                    routes.set(polyline.routeKey, route);
                }
                for (const route of routes.values()) {
                    const bonus = Math.min(12, Math.floor(route.length / 16) +
                        route.cells.size + Math.min(4, route.polylines.length));
                    for (const polyline of route.polylines) polyline.priority += bonus;
                }
            }
            const candidates = [
                ...this.polylines.map(polyline => ({
                    kind: "polyline",
                    size: polyline.size,
                    priority: polyline.priority,
                    value: polyline
                })),
                ...this.polygons.map(polygon => ({
                    kind: "building",
                    size: polygon.size,
                    priority: polygon.priority,
                    value: polygon
                })),
                ...this.waterPolygons.map(polygon => ({
                    kind: "water",
                    size: polygon.size,
                    priority: polygon.priority,
                    value: polygon
                })),
                ...this.pois.map(poi => ({
                    kind: "poi", size: 4, priority: poi.priority, value: poi
                })),
                ...this.labels.map(label => ({
                    kind: "label",
                    size: 3 + label.text.length,
                    priority: label.priority,
                    value: label
                }))
            ].sort((first, second) => second.priority - first.priority ||
                first.value.order - second.value.order);
            const selected = [];
            const selectedCandidates = new Set();
            let size = 1; // terminating zero opcode
            const tileBudget = Math.min(packageApi.VECTOR_TILE_MAX,
                this.profile?.tileBytes || 240);
            const labelBudget = this.profile?.labelBytes || 72;
            const buildingBudget = this.profile?.buildingBytes || 0;
            const waterBudget = this.profile?.waterBytes || 36;
            const poiBudget = this.profile?.poiBytes || 16;
            const geometryBudget = tileBudget - 1 - labelBudget - buildingBudget -
                waterBudget - poiBudget;
            const reserve = (predicate, budget) => {
                let used = 0;
                for (const candidate of candidates) {
                    if (!predicate(candidate) || used + candidate.size > budget ||
                        size + candidate.size > tileBudget) continue;
                    selected.push(candidate);
                    selectedCandidates.add(candidate);
                    size += candidate.size;
                    used += candidate.size;
                }
            };
            const reserveNetwork = budget => {
                const buckets = Array.from({ length: 8 }, () => []);
                for (const candidate of candidates) {
                    if (candidate.kind !== "polyline") continue;
                    const points = candidate.value.points;
                    const center = points.reduce((sum, point) => ({
                        x: sum.x + point.x,
                        y: sum.y + point.y
                    }), { x: 0, y: 0 });
                    center.x /= points.length;
                    center.y /= points.length;
                    const column = Math.max(0, Math.min(3, Math.floor(center.x / 32)));
                    const row = Math.max(0, Math.min(1, Math.floor(center.y / 32)));
                    buckets[row * 4 + column].push(candidate);
                }
                for (const bucket of buckets) bucket.sort((first, second) =>
                    second.priority - first.priority || first.value.order - second.value.order);
                let used = 0;
                while (buckets.some(bucket => bucket.length)) {
                    let added = false;
                    for (const bucket of buckets) {
                        while (bucket.length) {
                            const candidate = bucket.shift();
                            if (used + candidate.size > budget ||
                                size + candidate.size > tileBudget) continue;
                            selected.push(candidate);
                            selectedCandidates.add(candidate);
                            size += candidate.size;
                            used += candidate.size;
                            added = true;
                            break;
                        }
                    }
                    if (!added) break;
                }
            };
            reserve(candidate => candidate.kind === "label", labelBudget);
            reserve(candidate => candidate.kind === "water", waterBudget);
            reserve(candidate => candidate.kind === "building", buildingBudget);
            reserve(candidate => candidate.kind === "poi", poiBudget);
            if (this.profile?.routeAware) reserveNetwork(geometryBudget);
            else reserve(candidate => candidate.kind === "polyline", geometryBudget);
            for (const candidate of candidates) {
                if (selectedCandidates.has(candidate) ||
                    size + candidate.size > tileBudget) continue;
                selected.push(candidate);
                size += candidate.size;
            }
            // Only the labels that survive the byte budget count as placed.
            this.emittedLabels = selected.filter(candidate => candidate.kind === "label")
                .map(candidate => candidate.value);
            selected.sort((first, second) => {
                const rank = { water: 0, building: 1, polyline: 2, poi: 3, label: 4 };
                if (rank[first.kind] !== rank[second.kind]) return rank[first.kind] - rank[second.kind];
                if (first.kind === "polyline" && first.value.style !== second.value.style)
                    return first.value.style - second.value.style;
                return first.value.order - second.value.order;
            });
            const bytes = [];
            const network = new Map();
            for (const candidate of selected) {
                if (candidate.kind !== "polyline") continue;
                const pieces = network.get(candidate.value.style) || [];
                pieces.push(candidate.value.points);
                network.set(candidate.value.style, pieces);
            }
            let networkWritten = false;
            for (const candidate of selected) {
                if (candidate.kind === "polyline") {
                    if (networkWritten) continue;
                    networkWritten = true;
                    // Same edges, same direction, same pixels: keep the
                    // stitched chains only when they are actually smaller.
                    for (const style of [...network.keys()].sort((first, second) => first - second)) {
                        const pieces = network.get(style);
                        const chains = packageApi.stitchPolylines(pieces);
                        const chainedSize = chains.reduce((sum, points) =>
                            sum + packageApi.polylineSize(points), 0);
                        const pieceSize = pieces.reduce((sum, points) =>
                            sum + packageApi.polylineSize(points), 0);
                        for (const points of chainedSize < pieceSize ? chains : pieces)
                            packageApi.appendPolyline(bytes, points, style);
                    }
                    continue;
                }
                if (candidate.kind === "label") {
                    const base = candidate.value.category === "road"
                        ? packageApi.VECTOR_LABEL_ROAD_BASE
                        : packageApi.VECTOR_LABEL_PLACE_BASE;
                    bytes.push(base + candidate.value.text.length,
                        candidate.value.x, candidate.value.y);
                    for (const character of candidate.value.text) bytes.push(character.charCodeAt(0) & 0x7f);
                    continue;
                }
                if (candidate.kind === "building") {
                    const polygon = candidate.value;
                    if (!polygon.compact) {
                        bytes.push(packageApi.VECTOR_OPCODE_BUILDING, polygon.points.length);
                        for (const point of polygon.points) bytes.push(point.x, point.y);
                    } else {
                        bytes.push(packageApi.VECTOR_OPCODE_BUILDING_DELTA, polygon.points.length,
                            polygon.points[0].x, polygon.points[0].y);
                        for (let index = 1; index < polygon.points.length; index += 1) {
                            const point = polygon.points[index];
                            const previous = polygon.points[index - 1];
                            const dx = point.x - previous.x;
                            const dy = point.y - previous.y;
                            if (dx >= -7 && dx <= 7 && dy >= -7 && dy <= 7)
                                bytes.push((dx + 7) * 16 + dy + 7);
                            else bytes.push(packageApi.VECTOR_POLYLINE_ESCAPE, point.x, point.y);
                        }
                    }
                    continue;
                }
                if (candidate.kind === "water") {
                    bytes.push(packageApi.VECTOR_OPCODE_WATER_AREA, candidate.value.points.length);
                    for (const point of candidate.value.points) bytes.push(point.x, point.y);
                    continue;
                }
                if (candidate.kind === "poi") {
                    bytes.push(packageApi.VECTOR_OPCODE_POI, candidate.value.type,
                        candidate.value.x, candidate.value.y);
                }
            }
            bytes.push(0);
            return Uint8Array.from(bytes);
        }
    }

    class VectorPreview {
        constructor(target) {
            this.canvas = target;
            this.context = target.getContext("2d");
            this.cache = new Map();
            this.generation = 0;
            this.timer = 0;
            this.controller = null;
            this.vectorWriter = null;
            // Same neutral LCD palette as the Live Viewer's G option.
            this.light = "#e5e0ec";
            this.dark = "#2a213f";
            this.ready = false;
            this.drawEmpty();
        }

        drawEmpty() {
            this.context.fillStyle = this.light;
            this.context.fillRect(0, 0, this.canvas.width, this.canvas.height);
            this.drawPosition();
        }

        schedule(latitude, longitude, metersPerPixel) {
            const generation = ++this.generation;
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                void this.render(latitude, longitude, metersPerPixel, generation);
            }, 450);
        }

        async ensureReady(latitude, longitude, metersPerPixel) {
            if (this.ready) return true;
            clearTimeout(this.timer);
            const generation = ++this.generation;
            await this.render(latitude, longitude, metersPerPixel, generation);
            return this.ready;
        }

        makeQuery(bounds, metersPerPixel) {
            const bbox = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
            const profile = levelProfile(metersPerPixel);
            const namedKeys = `^(name|name:${language().toLowerCase().split(/[-_]/)[0]}|` +
                "short_name|official_name|ref)$";
            const named = `[~"${namedKeys}"~"."]`;
            const highway = pattern => `way["highway"~"${pattern}"](${bbox});`;
            const namedHighway = pattern =>
                `way["highway"~"${pattern}"]${named}(${bbox});`;
            let highways;
            if (profile.minorMode === "all" && profile.pathMode === "all") {
                highways = highway(profile.highways);
            } else {
                const regionalBase = profile.highways === HIGHWAYS_OVERVIEW_CORE ||
                    profile.highways === HIGHWAYS_OVERVIEW_URBAN
                    ? profile.highways
                    : profile.highways === HIGHWAYS_OVERVIEW
                        ? HIGHWAYS_OVERVIEW : HIGHWAYS_REGIONAL;
                const clauses = [highway(regionalBase)];
                if (profile.minorMode === "named-service") {
                    clauses.push(highway("^(unclassified|residential|living_street|pedestrian)$"));
                    clauses.push(namedHighway("^service$"));
                } else if (profile.minorMode === "named") {
                    clauses.push(highway("^unclassified$"));
                    clauses.push(namedHighway("^(residential|living_street|pedestrian|service)$"));
                }
                if (profile.pathMode === "important") {
                    clauses.push(highway("^(track|cycleway)$"));
                    clauses.push(namedHighway("^(path|footway)$"));
                } else if (profile.pathMode === "named") {
                    clauses.push(namedHighway("^(track|path|footway|cycleway)$"));
                }
                highways = clauses.join("\n");
            }
            const amenities = profile.amenities
                ? `node["amenity"~"${profile.amenities}"](${bbox});` : "";
            const buildings = profile.buildings === "all"
                ? `way["building"](${bbox});`
                : profile.buildings
                    ? `way["building"]["amenity"~"${profile.buildings}"](${bbox});`
                    : "";
            const railways = !profile.railways ? ""
                : profile.mainRailways
                    ? `way["railway"~"${profile.railways}"]["usage"="main"](${bbox});`
                    : `way["railway"~"${profile.railways}"](${bbox});`;
            return `[out:json][timeout:25];(
${highways}
${railways}
way["waterway"~"${profile.waterways}"](${bbox});
way["natural"~"^(water|coastline)$"](${bbox});
way["water"](${bbox});
way["landuse"="reservoir"](${bbox});
node["place"~"${profile.places}"](${bbox});
${amenities}
${buildings}
);out tags geom;`;
        }

        async loadFeatures(latitude, longitude, metersPerPixel) {
            const bounds = planApi.boundsFromCenter(
                latitude,
                longitude,
                this.canvas.width * metersPerPixel,
                this.canvas.height * metersPerPixel
            );
            const key = `${latitude.toFixed(4)}/${longitude.toFixed(4)}/${metersPerPixel}`;
            return this.loadFeaturesForBounds(bounds, key, metersPerPixel);
        }

        async loadFeaturesForBounds(bounds, key, metersPerPixel, onStatus = null) {
            const region = regionApi.regionForBounds(bounds);
            const cacheKey = `${region}/${key}`;
            if (this.cache.has(cacheKey)) return this.cache.get(cacheKey);

            this.controller?.abort();
            const controller = new AbortController();
            this.controller = controller;
            const request = async (attempt = 0) => {
                const response = await fetch(regionApi.endpointForRegion(region), {
                    method: "POST",
                    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
                    body: new URLSearchParams({ data: this.makeQuery(bounds, metersPerPixel) }),
                    signal: controller.signal
                });
                if (!response.ok) {
                    if (response.status === 504) {
                        const runtime = new Error("Overpass HTTP 504");
                        runtime.code = "UVSTUDIO_OVERPASS_DENSE";
                        throw runtime;
                    }
                    if (attempt === 0 && [429, 502, 503].includes(response.status)) {
                        onStatus?.({ phase: "retrying", metersPerPixel });
                        await new Promise(resolve => setTimeout(resolve, 900));
                        return request(1);
                    }
                    throw new Error(`Overpass HTTP ${response.status}`);
                }
                const payload = await response.text();
                try {
                    const parsed = JSON.parse(payload);
                    // Overpass can return HTTP 200 with a runtime error in
                    // `remark`; treating it as an empty successful result used
                    // to install completely blank overview levels.
                    if (parsed?.remark) {
                        const runtime = new Error(`Overpass: ${parsed.remark}`);
                        // Retrying the identical dense query costs another
                        // minute and fails again. The area loader catches this
                        // marker and recursively subdivides the offending box.
                        runtime.code = "UVSTUDIO_OVERPASS_DENSE";
                        throw runtime;
                    }
                    return parsed;
                } catch (error) {
                    if (String(error?.message || error).startsWith("Overpass:")) throw error;
                    // Gateways occasionally answer HTTP 200 with an empty,
                    // HTML or truncated body. One quick retry absorbs a
                    // transient response; if it repeats, subdivide this box
                    // exactly like an explicit Overpass timeout.
                    if (attempt === 0) {
                        onStatus?.({ phase: "retrying", metersPerPixel });
                        await new Promise(resolve => setTimeout(resolve, 900));
                        return request(1);
                    }
                    const invalid = new Error("Overpass returned an invalid response.",
                        { cause: error });
                    invalid.code = "UVSTUDIO_OVERPASS_DENSE";
                    throw invalid;
                }
            };
            const promise = request().then(result => (result.elements || []).map(element => {
                const coordinates = element.geometry?.length ? element.geometry :
                    (Number.isFinite(element.lat) && Number.isFinite(element.lon) ? [element] : []);
                if (coordinates.length) {
                    element._uvBounds = coordinates.reduce((box, coordinate) => ({
                        north: Math.max(box.north, coordinate.lat),
                        south: Math.min(box.south, coordinate.lat),
                        east: Math.max(box.east, coordinate.lon),
                        west: Math.min(box.west, coordinate.lon)
                    }), { north: -90, south: 90, east: -180, west: 180 });
                }
                return element;
            }));
            this.cache.set(cacheKey, promise);
            if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value);
            try {
                return await promise;
            } catch (error) {
                this.cache.delete(cacheKey);
                throw error;
            }
        }

        chunkBounds(bounds, maximumMeters) {
            if (!maximumMeters) return [bounds];
            const middleLatitude = (bounds.north + bounds.south) / 2;
            const latitudeMeters = Math.max(0, bounds.north - bounds.south) * 111320;
            const rows = Math.max(1, Math.ceil(latitudeMeters / maximumMeters));
            const longitudeRanges = bounds.east >= bounds.west
                ? [[bounds.west, bounds.east]]
                : [[bounds.west, 180], [-180, bounds.east]];
            const chunks = [];
            for (let row = 0; row < rows; row += 1) {
                const north = bounds.north - row / rows * (bounds.north - bounds.south);
                const south = bounds.north - (row + 1) / rows *
                    (bounds.north - bounds.south);
                for (const [rangeWest, rangeEast] of longitudeRanges) {
                    const longitudeMeters = Math.max(0, rangeEast - rangeWest) * 111320 *
                        Math.max(0.01, Math.cos(middleLatitude * Math.PI / 180));
                    const columns = Math.max(1, Math.ceil(longitudeMeters / maximumMeters));
                    for (let column = 0; column < columns; column += 1) {
                        chunks.push({
                            north,
                            south,
                            west: rangeWest + column / columns * (rangeEast - rangeWest),
                            east: rangeWest + (column + 1) / columns * (rangeEast - rangeWest)
                        });
                    }
                }
            }
            return chunks;
        }

        initialQueryChunkMeters(bounds, minimumMeters) {
            const middleLatitude = (bounds.north + bounds.south) / 2;
            const latitudeMeters = Math.max(0, bounds.north - bounds.south) * 111320;
            let longitudeDegrees = bounds.east - bounds.west;
            if (longitudeDegrees < 0) longitudeDegrees += 360;
            const longitudeMeters = longitudeDegrees * 111320 *
                Math.max(0.01, Math.cos(middleLatitude * Math.PI / 180));
            // A 4 km urban selection should be queried directly, but a very
            // large rural selection must not start with hundreds of requests.
            // Start with at most 4 × 4 areas; only a dense area that Overpass
            // rejects is recursively split into smaller requests.
            return Math.max(minimumMeters,
                latitudeMeters / MAX_INITIAL_QUERY_CHUNKS_PER_AXIS,
                longitudeMeters / MAX_INITIAL_QUERY_CHUNKS_PER_AXIS);
        }

        async loadFeaturesForArea(bounds, key, metersPerPixel, onStatus = null) {
            const profile = levelProfile(metersPerPixel);
            // Every level is bounded. Overview levels cover much wider areas
            // than the detail level and were formerly sent as one enormous
            // Overpass query, which could time out into an empty HTTP-200
            // response. Fine levels use smaller chunks because they include
            // every building; coarse road-only levels can safely use more.
            const initialChunkMeters = this.initialQueryChunkMeters(
                bounds, profile.queryChunkMeters
            );
            const chunks = this.chunkBounds(bounds, initialChunkMeters);
            const unique = new Map();
            const merge = elements => {
                for (const element of elements) {
                    const elementKey = `${element.type}/${element.id}`;
                    if (!unique.has(elementKey)) unique.set(elementKey, element);
                }
            };
            const loadChunk = async (chunk, chunkKey, maximumMeters, depth = 0) => {
                try {
                    return await this.loadFeaturesForBounds(
                        chunk, chunkKey, metersPerPixel, onStatus
                    );
                } catch (error) {
                    if (error?.code !== "UVSTUDIO_OVERPASS_DENSE" || depth >= 4) throw error;
                    const smaller = this.chunkBounds(chunk, maximumMeters / 2);
                    if (smaller.length < 2) throw error;
                    onStatus?.({ phase: "splitting", metersPerPixel, depth: depth + 1 });
                    const elements = new Map();
                    for (let index = 0; index < smaller.length; index += 1) {
                        const part = await loadChunk(smaller[index],
                            `${chunkKey}/split-${index}`, maximumMeters / 2, depth + 1);
                        for (const element of part)
                            elements.set(`${element.type}/${element.id}`, element);
                        if (index + 1 < smaller.length)
                            await new Promise(resolve => setTimeout(resolve, 100));
                    }
                    return Array.from(elements.values());
                }
            };
            for (let index = 0; index < chunks.length; index += 1) {
                onStatus?.({
                    phase: "downloading",
                    metersPerPixel,
                    chunk: index + 1,
                    chunks: chunks.length
                });
                const elements = await loadChunk(chunks[index], `${key}/chunk-${index}`,
                    initialChunkMeters);
                merge(elements);
                if (index + 1 < chunks.length) {
                    await new Promise(resolve => setTimeout(resolve, 200));
                }
            }
            return Array.from(unique.values());
        }

        featuresForBounds(elements, bounds) {
            return elements.filter(element => {
                const box = element._uvBounds;
                return !box || (box.south <= bounds.north && box.north >= bounds.south &&
                    box.west <= bounds.east && box.east >= bounds.west);
            });
        }

        // labels: level-wide registry of the names already placed, by text, in
        // level pixels. It keeps a name from being stored again in a nearby
        // tile, where both copies would show at once around the tile seam.
        async buildVectorTileGrid(plan, bounds, center, onProgress, reuse = null,
                                  labels = new Map(), onStatus = null) {
            const key = `area/${bounds.north.toFixed(5)}/${bounds.west.toFixed(5)}/` +
                `${bounds.south.toFixed(5)}/${bounds.east.toFixed(5)}/${plan.metersPerPixel}`;
            const allFeatures = reuse
                ? await this.loadFeaturesForRing(bounds, reuse, plan.metersPerPixel, onStatus)
                : await this.loadFeaturesForArea(bounds, key, plan.metersPerPixel, onStatus);
            const tiles = new Array(plan.tileCount);
            const pending = plan.tileCount - (reuse ? reuse.columns * reuse.rows : 0);
            let generated = 0;
            onProgress?.(0, pending);
            let longitudeSpan = bounds.east - bounds.west;
            if (longitudeSpan < 0) longitudeSpan += 360;
            for (let row = 0; row < plan.rows; row += 1) {
                const latitude = bounds.north - (row + 0.5) / plan.rows *
                    (bounds.north - bounds.south);
                for (let column = 0; column < plan.columns; column += 1) {
                    const index = row * plan.columns + column;
                    const innerRow = row - (reuse?.extraRows || 0);
                    const innerColumn = column - (reuse?.extraColumns || 0);
                    if (reuse && innerRow >= 0 && innerRow < reuse.rows &&
                        innerColumn >= 0 && innerColumn < reuse.columns) {
                        tiles[index] = reuse.tiles[innerRow * reuse.columns + innerColumn];
                        continue;
                    }
                    let longitude = bounds.west + (column + 0.5) / plan.columns * longitudeSpan;
                    longitude = planApi.normalizeLongitude(longitude);
                    const tileBounds = planApi.boundsFromCenter(
                        latitude,
                        longitude,
                        plan.screenWidthMeters * 1.08,
                        plan.screenHeightMeters * 1.16
                    );
                    const writer = new VectorTileWriter(levelProfile(plan.metersPerPixel));
                    this.vectorWriter = writer;
                    this.labelRegistry = { labels, x: column * planApi.TILE_WIDTH,
                        y: row * planApi.TILE_HEIGHT };
                    try {
                        this.draw(
                            this.featuresForBounds(allFeatures, tileBounds),
                            latitude,
                            longitude,
                            plan.metersPerPixel,
                            false
                        );
                    } finally {
                        this.vectorWriter = null;
                        this.labelRegistry = null;
                    }
                    tiles[index] = writer.finish();
                    for (const label of writer.emittedLabels) {
                        const place = { x: column * planApi.TILE_WIDTH + label.x,
                            y: row * planApi.TILE_HEIGHT + label.y };
                        const places = labels.get(label.text);
                        if (places) places.push(place);
                        else labels.set(label.text, [place]);
                    }
                    generated += 1;
                    onProgress?.(generated, pending);
                    if ((generated & 7) === 7) await new Promise(resolve => requestAnimationFrame(resolve));
                }
            }
            if (!reuse) {
                this.drawVectorPreview(allFeatures, center.latitude, center.longitude,
                    plan.metersPerPixel);
                this.ready = true;
            }
            return tiles;
        }

        // Features for the ring added around an already generated grid: four
        // strips, each overlapping the previous area by a quarter tile so the
        // margins of the new edge tiles are complete.
        async loadFeaturesForRing(bounds, inner, metersPerPixel, onStatus = null) {
            const latitudeMargin = (inner.bounds.north - inner.bounds.south) / inner.rows / 4;
            let innerSpan = inner.bounds.east - inner.bounds.west;
            if (innerSpan < 0) innerSpan += 360;
            const longitudeMargin = innerSpan / inner.columns / 4;
            const north = inner.bounds.north - latitudeMargin;
            const south = inner.bounds.south + latitudeMargin;
            const west = planApi.normalizeLongitude(inner.bounds.west + longitudeMargin);
            const east = planApi.normalizeLongitude(inner.bounds.east - longitudeMargin);
            const strips = [];
            if (inner.extraRows) {
                strips.push({ north: bounds.north, south: north, west: bounds.west, east: bounds.east });
                strips.push({ north: south, south: bounds.south, west: bounds.west, east: bounds.east });
            }
            if (inner.extraColumns) {
                const top = inner.extraRows ? north : bounds.north;
                const bottom = inner.extraRows ? south : bounds.south;
                strips.push({ north: top, south: bottom, west: bounds.west, east: west });
                strips.push({ north: top, south: bottom, west: east, east: bounds.east });
            }
            const unique = new Map();
            for (const strip of strips) {
                const key = `ring/${strip.north.toFixed(5)}/${strip.west.toFixed(5)}/` +
                    `${strip.south.toFixed(5)}/${strip.east.toFixed(5)}/${metersPerPixel}`;
                for (const element of await this.loadFeaturesForArea(
                    strip, key, metersPerPixel, onStatus
                )) {
                    const elementKey = `${element.type}/${element.id}`;
                    if (!unique.has(elementKey)) unique.set(elementKey, element);
                }
            }
            return Array.from(unique.values());
        }

        // Grow a generated level by whole tiles on every side. The inner tiles
        // keep their exact centres, so they are reused and only the ring is
        // fetched and drawn.
        async extendVectorTileGrid(level, extraColumns, extraRows, onProgress, onStatus = null) {
            const latitudeStep = (level.bounds.north - level.bounds.south) / level.rows;
            let longitudeSpan = level.bounds.east - level.bounds.west;
            if (longitudeSpan < 0) longitudeSpan += 360;
            const longitudeStep = longitudeSpan / level.columns;
            const rowRoom = Math.floor(Math.min(planApi.MAX_LATITUDE - level.bounds.north,
                level.bounds.south + planApi.MAX_LATITUDE) / latitudeStep);
            const columnRoom = Math.floor((360 - longitudeSpan) / (2 * longitudeStep));
            extraRows = Math.max(0, Math.min(extraRows, rowRoom));
            extraColumns = Math.max(0, Math.min(extraColumns, columnRoom));
            if (!extraRows && !extraColumns) return level;
            const columns = level.columns + extraColumns * 2;
            const rows = level.rows + extraRows * 2;
            const bounds = {
                north: level.bounds.north + extraRows * latitudeStep,
                south: level.bounds.south - extraRows * latitudeStep,
                west: planApi.normalizeLongitude(level.bounds.west - extraColumns * longitudeStep),
                east: planApi.normalizeLongitude(level.bounds.east + extraColumns * longitudeStep)
            };
            const grown = {
                ...level, columns, rows, tileCount: columns * rows, bounds,
                actualWidthMeters: columns * planApi.TILE_WIDTH * level.metersPerPixel,
                actualHeightMeters: rows * planApi.TILE_HEIGHT * level.metersPerPixel
            };
            // The registry follows the inner tiles to their new position.
            grown.labels = new Map();
            for (const [text, places] of level.labels || []) {
                grown.labels.set(text, places.map(place => ({
                    x: place.x + extraColumns * planApi.TILE_WIDTH,
                    y: place.y + extraRows * planApi.TILE_HEIGHT
                })));
            }
            grown.tiles = await this.buildVectorTileGrid(grown, bounds, null, onProgress,
                { ...level, extraColumns, extraRows }, grown.labels, onStatus);
            return grown;
        }

        point(coordinate, latitude, longitude, metersPerPixel) {
            const latitudeRadians = latitude * Math.PI / 180;
            let longitudeDelta = coordinate.lon - longitude;
            if (longitudeDelta > 180) longitudeDelta -= 360;
            if (longitudeDelta < -180) longitudeDelta += 360;
            return {
                x: this.canvas.width / 2 + longitudeDelta * 111320 * Math.cos(latitudeRadians) / metersPerPixel,
                y: this.canvas.height / 2 - (coordinate.lat - latitude) * 111320 / metersPerPixel
            };
        }

        simplify(points, tolerance) {
            if (points.length <= 2) return points;
            const squareTolerance = tolerance * tolerance;

            function squareSegmentDistance(point, start, end) {
                let x = start.x;
                let y = start.y;
                let dx = end.x - x;
                let dy = end.y - y;
                if (dx !== 0 || dy !== 0) {
                    const position = ((point.x - x) * dx + (point.y - y) * dy) / (dx * dx + dy * dy);
                    if (position > 1) {
                        x = end.x;
                        y = end.y;
                    } else if (position > 0) {
                        x += dx * position;
                        y += dy * position;
                    }
                }
                dx = point.x - x;
                dy = point.y - y;
                return dx * dx + dy * dy;
            }

            function reduce(source, first, last, output) {
                let maximumDistance = squareTolerance;
                let index = 0;
                for (let cursor = first + 1; cursor < last; cursor += 1) {
                    const distance = squareSegmentDistance(source[cursor], source[first], source[last]);
                    if (distance > maximumDistance) {
                        index = cursor;
                        maximumDistance = distance;
                    }
                }
                if (!index) return;
                if (index - first > 1) reduce(source, first, index, output);
                output.push(source[index]);
                if (last - index > 1) reduce(source, index, last, output);
            }

            const output = [points[0]];
            reduce(points, 0, points.length - 1, output);
            output.push(points[points.length - 1]);
            return output;
        }

        trace(element, latitude, longitude, metersPerPixel, tolerance = 0.75) {
            const geometry = element.geometry || [];
            if (geometry.length < 2) return null;
            const context = this.context;
            const points = this.simplify(
                geometry.map(coordinate => this.point(coordinate, latitude, longitude, metersPerPixel)),
                tolerance
            );
            context.beginPath();
            points.forEach((point, index) => {
                if (index === 0) context.moveTo(Math.round(point.x), Math.round(point.y));
                else context.lineTo(Math.round(point.x), Math.round(point.y));
            });
            return points;
        }

        visibleSegmentLength(start, end) {
            let x0 = start.x;
            let y0 = start.y;
            let x1 = end.x;
            let y1 = end.y;
            const code = (x, y) => (x < 0 ? 1 : x > this.canvas.width - 1 ? 2 : 0) |
                (y < 0 ? 4 : y > this.canvas.height - 1 ? 8 : 0);
            for (;;) {
                const first = code(x0, y0);
                const second = code(x1, y1);
                if (!(first | second)) return Math.hypot(x1 - x0, y1 - y0);
                if (first & second) return 0;
                const outside = first || second;
                let x;
                let y;
                if (outside & 8) {
                    x = x0 + (x1 - x0) * (this.canvas.height - 1 - y0) / (y1 - y0);
                    y = this.canvas.height - 1;
                } else if (outside & 4) {
                    x = x0 + (x1 - x0) * -y0 / (y1 - y0);
                    y = 0;
                } else if (outside & 2) {
                    y = y0 + (y1 - y0) * (this.canvas.width - 1 - x0) / (x1 - x0);
                    x = this.canvas.width - 1;
                } else {
                    y = y0 + (y1 - y0) * -x0 / (x1 - x0);
                    x = 0;
                }
                if (outside === first) {
                    x0 = x;
                    y0 = y;
                } else {
                    x1 = x;
                    y1 = y;
                }
            }
        }

        stroke(elements, latitude, longitude, metersPerPixel, width, dash, style, priority,
               tolerance, minimumPixels = 0) {
            const context = this.context;
            context.strokeStyle = this.dark;
            context.lineWidth = width;
            context.lineCap = "round";
            context.lineJoin = "round";
            context.setLineDash(dash || []);
            for (const element of elements) {
                const points = this.trace(element, latitude, longitude, metersPerPixel, tolerance);
                if (!points) continue;
                const visibleLength = points.slice(1).reduce((sum, point, index) =>
                    sum + this.visibleSegmentLength(points[index], point), 0);
                if (visibleLength < minimumPixels) continue;
                const namedBonus = this.featureName(element.tags) ? 2 : 0;
                const tags = element.tags || {};
                const identity = tags.ref || this.featureName(tags);
                const routeKey = this.vectorWriter?.profile?.routeAware &&
                    style >= VECTOR_STYLE.minor
                    ? `${style}/${String(identity || `${tags.highway || "road"}/${element.id}`)
                        .trim().toUpperCase()}` : "";
                this.vectorWriter?.addPolyline(points, style, priority + namedBonus, routeKey);
                context.stroke();
            }
            context.setLineDash([]);
        }

        drawHatchedPolygon(points) {
            if (points.length < 3) return;
            const context = this.context;
            const path = () => {
                context.beginPath();
                points.forEach((point, index) => {
                    if (index) context.lineTo(point.x, point.y);
                    else context.moveTo(point.x, point.y);
                });
                context.closePath();
            };
            const minimumX = Math.max(0, Math.floor(Math.min(...points.map(point => point.x))));
            const maximumX = Math.min(127, Math.ceil(Math.max(...points.map(point => point.x))));
            const minimumY = Math.max(0, Math.floor(Math.min(...points.map(point => point.y))));
            const maximumY = Math.min(63, Math.ceil(Math.max(...points.map(point => point.y))));
            context.save();
            path();
            context.clip();
            context.fillStyle = this.dark;
            for (let y = minimumY; y <= maximumY; y += 1) {
                for (let x = minimumX; x <= maximumX; x += 1) {
                    if (((x + y) & 3) === 0) context.fillRect(x, y, 1, 1);
                }
            }
            context.restore();
            context.strokeStyle = this.dark;
            context.lineWidth = 1;
            context.setLineDash([]);
            strokeMapPolygonOutline(context, points);
        }

        fillBuildings(elements, latitude, longitude, metersPerPixel, profile) {
            for (const element of elements) {
                if (!isClosedMapArea(element)) continue;
                const points = this.trace(element, latitude, longitude, metersPerPixel,
                    profile.buildingSimplify || profile.simplify);
                if (!points) continue;
                const namedBonus = this.featureName(element.tags) ? 2 : 0;
                this.vectorWriter?.addPolygon(points, profile.priorities[2] + namedBonus);
                this.drawHatchedPolygon(points);
            }
        }

        fillWater(elements, latitude, longitude, metersPerPixel, profile) {
            const context = this.context;
            const patternCanvas = document.createElement("canvas");
            patternCanvas.width = 6;
            patternCanvas.height = 6;
            const patternContext = patternCanvas.getContext("2d");
            patternContext.fillStyle = this.dark;
            patternContext.fillRect(0, 0, 1, 1);
            patternContext.fillRect(3, 3, 1, 1);
            const pattern = context.createPattern(patternCanvas, "repeat");
            for (const element of elements) {
                if (!isClosedMapArea(element)) continue;
                const points = this.trace(element, latitude, longitude, metersPerPixel,
                    profile.simplify);
                if (!points) continue;
                this.vectorWriter?.addWaterPolygon(points,
                    profile.priorities[0]);
                context.fillStyle = pattern;
                context.fill();
                context.strokeStyle = this.dark;
                context.lineWidth = 1;
                context.stroke();
            }
        }

        featurePoint(element, latitude, longitude, metersPerPixel) {
            const coordinate = Number.isFinite(element.lat) && Number.isFinite(element.lon)
                ? element
                : element.center;
            if (coordinate) return this.point(coordinate, latitude, longitude, metersPerPixel);
            const geometry = element.geometry || [];
            if (!geometry.length) return null;
            const center = geometry.reduce((sum, point) => ({
                lat: sum.lat + point.lat,
                lon: sum.lon + point.lon
            }), { lat: 0, lon: 0 });
            center.lat /= geometry.length;
            center.lon /= geometry.length;
            return this.point(center, latitude, longitude, metersPerPixel);
        }

        featureName(tags) {
            if (!tags) return "";
            const locale = language().toLowerCase().split(/[-_]/)[0];
            return tags[`name:${locale}`] || tags.name || tags.short_name || tags.official_name || tags.ref || "";
        }

        roadLabel(tags, profile) {
            // Overview screens need route identifiers, not a random central
            // street name that consumes half of the 128-pixel display.
            if (profile.preferRef) return tags?.ref || "";
            const name = this.featureName(tags);
            const shortName = tags?.short_name || "";
            return shortName && shortName.length < name.length ? shortName : name;
        }

        labelText(value, maximumLength) {
            return formatMapLabel(value, maximumLength);
        }

        roadLabelText(value, maximumLength) {
            return formatRoadMapLabel(value, maximumLength);
        }

        textWidth(text) {
            return Math.max(0, text.length * 4 - 1);
        }

        drawTinyText(text, x, y, priority = 0, category = "place") {
            this.vectorWriter?.addLabel(text, x, y, priority, category);
            const context = this.context;
            const width = this.textWidth(text);
            context.fillStyle = this.light;
            context.fillRect(x - 1, y - 1, width + 2, 7);
            context.fillStyle = this.dark;
            for (let characterIndex = 0; characterIndex < text.length; characterIndex += 1) {
                const glyph = FONT_3X5[text[characterIndex]] || FONT_3X5[" "];
                for (let column = 0; column < 3; column += 1) {
                    for (let row = 0; row < 5; row += 1) {
                        if (glyph[column] & (1 << row)) context.fillRect(x + characterIndex * 4 + column, y + row, 1, 1);
                    }
                }
            }
        }

        roadAnchor(element, latitude, longitude, metersPerPixel) {
            const geometry = element.geometry || [];
            const centerX = this.canvas.width / 2;
            const centerY = this.canvas.height / 2;
            let best = null;
            for (let index = 1; index < geometry.length; index += 1) {
                const start = this.point(geometry[index - 1], latitude, longitude, metersPerPixel);
                const end = this.point(geometry[index], latitude, longitude, metersPerPixel);
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const squareLength = dx * dx + dy * dy;
                const position = squareLength > 0
                    ? Math.max(0, Math.min(1, ((centerX - start.x) * dx + (centerY - start.y) * dy) / squareLength))
                    : 0;
                const x = start.x + dx * position;
                const y = start.y + dy * position;
                if (x < 3 || x > this.canvas.width - 3 || y < 3 || y > this.canvas.height - 3) continue;
                const length = Math.sqrt(squareLength);
                const centerDistance = Math.hypot(x - centerX, y - centerY);
                // A nearby named road is more useful on a GPS screen than a
                // long road near the edge. Length remains a small tie-breaker.
                const score = Math.min(length, this.canvas.width) * 0.35 - centerDistance;
                if (!best || score > best.score) best = { x, y, score };
            }
            return best;
        }

        relevantFeatures(elements, latitude, longitude, metersPerPixel, limit,
                         preferNamed = true) {
            if (!limit) return [];
            if (elements.length <= limit) return elements;
            const profile = levelProfile(metersPerPixel);
            const candidates = elements.map(element => ({
                element,
                name: this.featureName(element.tags),
                ref: element.tags?.ref || "",
                anchor: this.roadAnchor(element, latitude, longitude, metersPerPixel)
            })).filter(candidate => candidate.anchor);
            const score = candidate => (preferNamed && candidate.ref ? 36 : 0) +
                (preferNamed && candidate.name ? 18 : 0) + candidate.anchor.score;
            if (!profile.spreadNetwork) {
                return candidates.sort((first, second) => score(second) - score(first))
                    .slice(0, limit).map(candidate => candidate.element);
            }

            if (profile.routeAware) {
                // OSM splits a through road at junctions, bridges and tagging
                // changes. Ranking those ways independently creates isolated
                // strokes at 100/250 m. Rank the whole named/ref route first,
                // then keep adjacent pieces together within the feature cap.
                const endpointKeys = candidate => {
                    const geometry = candidate.element.geometry || [];
                    if (!geometry.length) return [];
                    const key = point => `${Number(point.lat).toFixed(5)}/${Number(point.lon).toFixed(5)}`;
                    return [key(geometry[0]), key(geometry[geometry.length - 1])];
                };
                const groups = new Map();
                for (const candidate of candidates) {
                    const routeName = (candidate.ref || candidate.name).trim().toUpperCase();
                    const key = routeName || `${candidate.element.type}/${candidate.element.id}`;
                    const group = groups.get(key) || { candidates: [], cells: new Set(), ref: false,
                        name: false };
                    group.candidates.push(candidate);
                    group.ref ||= Boolean(candidate.ref);
                    group.name ||= Boolean(candidate.name);
                    const column = Math.max(0, Math.min(3,
                        Math.floor(candidate.anchor.x / (this.canvas.width / 4))));
                    const row = Math.max(0, Math.min(1,
                        Math.floor(candidate.anchor.y / (this.canvas.height / 2))));
                    group.cells.add(row * 4 + column);
                    groups.set(key, group);
                }
                const routeScore = group => (preferNamed && group.ref ? 44 : 0) +
                    (preferNamed && group.name ? 20 : 0) + group.cells.size * 50 +
                    Math.min(60, group.candidates.length * 4) +
                    Math.max(...group.candidates.map(score)) * 0.25;
                const orderedGroups = Array.from(groups.values())
                    .sort((first, second) => routeScore(second) - routeScore(first));
                const selected = [];
                const leftovers = [];
                const routeShares = [0.38, 0.24, 0.14, 0.09, 0.08, 0.07];
                for (let groupIndex = 0; groupIndex < orderedGroups.length; groupIndex += 1) {
                    const group = orderedGroups[groupIndex];
                    const remaining = group.candidates.slice()
                        .sort((first, second) => score(second) - score(first));
                    const connected = [];
                    const endpoints = new Set();
                    while (remaining.length) {
                        let index = 0;
                        if (connected.length) {
                            const adjacent = remaining.findIndex(candidate =>
                                endpointKeys(candidate).some(key => endpoints.has(key)));
                            if (adjacent >= 0) index = adjacent;
                        }
                        const candidate = remaining.splice(index, 1)[0];
                        connected.push(candidate);
                        for (const key of endpointKeys(candidate)) endpoints.add(key);
                    }
                    const firstPassLimit = groupIndex < routeShares.length
                        ? Math.max(2, Math.ceil(limit * routeShares[groupIndex])) : 0;
                    if (firstPassLimit) {
                        selected.push(...connected.slice(0, firstPassLimit));
                        leftovers.push(...connected.slice(firstPassLimit));
                    } else leftovers.push(...connected);
                    if (selected.length >= limit || groupIndex + 1 >= routeShares.length) break;
                }
                if (selected.length < limit) {
                    leftovers.sort((first, second) => score(second) - score(first));
                    selected.push(...leftovers.slice(0, limit - selected.length));
                }
                return selected.slice(0, limit).map(candidate => candidate.element);
            }

            // Overview maps must reveal the surrounding network. Take the
            // best road from every 32 x 32 screen cell in rounds instead of
            // filling the whole budget with ways nearest the position cross.
            const bucketColumns = 4;
            const bucketRows = 2;
            const buckets = Array.from({ length: bucketColumns * bucketRows }, () => []);
            for (const candidate of candidates) {
                const column = Math.max(0, Math.min(bucketColumns - 1,
                    Math.floor(candidate.anchor.x / (this.canvas.width / bucketColumns))));
                const row = Math.max(0, Math.min(bucketRows - 1,
                    Math.floor(candidate.anchor.y / (this.canvas.height / bucketRows))));
                buckets[row * bucketColumns + column].push(candidate);
            }
            for (const bucket of buckets) bucket.sort((first, second) => score(second) - score(first));
            const order = buckets.map((bucket, index) => ({ bucket, index }))
                .sort((first, second) => {
                    const distance = item => {
                        const column = item.index % bucketColumns;
                        const row = Math.floor(item.index / bucketColumns);
                        return Math.hypot(column + 0.5 - bucketColumns / 2,
                            row + 0.5 - bucketRows / 2);
                    };
                    return distance(first) - distance(second);
                }).map(item => item.bucket);
            const selected = [];
            while (selected.length < limit && order.some(bucket => bucket.length)) {
                for (const bucket of order) {
                    if (bucket.length) selected.push(bucket.shift());
                    if (selected.length >= limit) break;
                }
            }
            return selected.map(candidate => candidate.element);
        }

        rectanglesOverlap(first, second) {
            return first.x < second.x + second.width + 1 && first.x + first.width + 1 > second.x &&
                first.y < second.y + second.height + 1 && first.y + first.height + 1 > second.y;
        }

        // True when the same name already sits in this level close enough for
        // both copies to share one 128 x 64 radio screen.
        labelSeenNearby(text, x, y) {
            const registry = this.labelRegistry;
            const levelX = registry.x + x;
            const levelY = registry.y + y;
            return Boolean(registry.labels.get(text)?.some(place =>
                Math.abs(place.x - levelX) < planApi.TILE_WIDTH &&
                Math.abs(place.y - levelY) < planApi.TILE_HEIGHT));
        }

        placeLabels(groups, points, latitude, longitude, metersPerPixel, profile) {
            const maximumLabels = profile.maxLabels;
            const roadQuota = profile.roadQuota;
            const candidatesByName = new Map();
            const addRoads = (elements, priority) => {
                if (!priority) return;
                for (const element of elements) {
                    const text = this.roadLabelText(this.roadLabel(element.tags, profile),
                        profile.labelLength);
                    if (!text) continue;
                    const anchor = this.roadAnchor(element, latitude, longitude, metersPerPixel);
                    if (!anchor) continue;
                    const candidate = { text, point: anchor, priority, kind: "road" };
                    const previous = candidatesByName.get(text);
                    if (!previous || anchor.score > previous.point.score) candidatesByName.set(text, candidate);
                }
            };

            addRoads(groups.majorRoads, profile.roadLabels[0]);
            addRoads(groups.mediumRoads, profile.roadLabels[1]);
            addRoads(groups.minorRoads, profile.roadLabels[2]);
            addRoads(groups.importantPaths, profile.roadLabels[3]);

            const candidates = Array.from(candidatesByName.values());
            const hasLargePlace = points.some(element =>
                element.tags?.place === "city" || element.tags?.place === "town");
            for (const element of points) {
                const tags = element.tags || {};
                const point = this.featurePoint(element, latitude, longitude, metersPerPixel);
                // A place or POI belongs to the one tile that contains its
                // point, edges included: a 2-pixel margin used to leave the
                // points along every seam to no tile at all, such as a village
                // the map was centred on.
                if (!point || point.x < 0 || point.x >= this.canvas.width ||
                    point.y < 0 || point.y >= this.canvas.height) continue;
                point.score = -Math.hypot(point.x - this.canvas.width / 2, point.y - this.canvas.height / 2);
                if (tags.place) {
                    const placeIndex = { city: 0, town: 1, village: 2, hamlet: 3 }[tags.place];
                    const priority = profile.placesPriority[placeIndex] || 0;
                    if (!priority || (profile.villageFallback && hasLargePlace &&
                        tags.place === "village")) continue;
                    // Roads stay compact, but place names may use the complete
                    // 16-character on-radio field on every zoom level.
                    const text = this.labelText(this.featureName(tags),
                        packageApi.VECTOR_LABEL_LENGTH_MAX);
                    if (text) candidates.push({ text, point, priority, kind: "place" });
                } else if (tags.amenity && profile.poiPriority) {
                    const types = { fuel: 1, hospital: 2, parking: 3,
                        post_office: 4, cafe: 5, townhall: 6, bank: 6 };
                    this.vectorWriter?.addPoi(types[tags.amenity] || 0, point.x, point.y,
                        profile.poiPriority);
                }
            }

            candidates.sort((first, second) => second.priority - first.priority ||
                (Number(second.point.score) || 0) - (Number(first.point.score) || 0));
            // Only the screen preview keeps its centre free for the position
            // cross: on the radio the cross follows the screen, not the tiles.
            const occupied = this.vectorWriter ? []
                : [{ x: this.canvas.width / 2 - 6, y: this.canvas.height / 2 - 6, width: 13, height: 13 }];
            let placed = 0;
            let roadsPlaced = 0;
            const placedCandidates = new Set();
            const tryPlace = candidate => {
                if (!candidate.text || placed >= maximumLabels) return false;
                const width = this.textWidth(candidate.text);
                const centeredX = candidate.point.x - width / 2;
                const positions = candidate.kind === "road" ? [
                    { x: centeredX, y: candidate.point.y - 9 },
                    { x: centeredX, y: candidate.point.y + 4 },
                    { x: candidate.point.x + 4, y: candidate.point.y - 3 },
                    { x: candidate.point.x - width - 4, y: candidate.point.y - 3 }
                ] : candidate.kind === "poi" ? [
                    { x: candidate.point.x + 3, y: candidate.point.y - 3 },
                    { x: centeredX, y: candidate.point.y - 9 }
                ] : [
                    { x: centeredX, y: candidate.point.y - 9 },
                    { x: centeredX, y: candidate.point.y + 4 },
                    { x: candidate.point.x + 4, y: candidate.point.y - 3 },
                    { x: candidate.point.x - width - 4, y: candidate.point.y - 3 }
                ];
                let placement = null;
                for (const position of positions) {
                    const x = Math.max(1, Math.min(this.canvas.width - width - 1, Math.round(position.x)));
                    const y = Math.max(1, Math.min(this.canvas.height - 6, Math.round(position.y)));
                    const rectangle = { x: x - 1, y: y - 1, width: width + 2, height: 7 };
                    if (!occupied.some(other => this.rectanglesOverlap(rectangle, other))) {
                        placement = { x, y, rectangle };
                        break;
                    }
                }
                if (!placement) return false;
                const { x, y, rectangle } = placement;
                if (this.labelRegistry && candidate.kind !== "poi" &&
                    this.labelSeenNearby(candidate.text, x, y)) return false;
                this.drawTinyText(candidate.text, x, y, candidate.priority,
                    candidate.kind === "road" ? "road" : "place");
                if (candidate.kind === "poi") {
                    this.context.fillStyle = this.dark;
                    this.context.fillRect(Math.round(candidate.point.x) - 1, Math.round(candidate.point.y) - 1, 3, 3);
                }
                occupied.push(rectangle);
                placed += 1;
                placedCandidates.add(candidate);
                return true;
            };

            // Place names that outrank every road name of the level (city,
            // town and village; hamlets too from 20 m/px) are placed first:
            // each is stored once per level, in the tile that contains it.
            const topRoad = Math.max(0, ...profile.roadLabels);
            for (const candidate of candidates) {
                if (placed >= maximumLabels) break;
                if (candidate.kind === "place" && candidate.priority > topRoad) tryPlace(candidate);
            }
            // Reserve room for nearby roads before the other place and POI
            // labels consume the tiny 128 x 64 display.
            const roadCandidates = candidates.filter(candidate => candidate.kind === "road")
                .sort((first, second) => (Number(second.point.score) || 0) -
                    (Number(first.point.score) || 0) || second.priority - first.priority);
            for (const candidate of roadCandidates) {
                if (roadsPlaced >= roadQuota || placed >= maximumLabels) break;
                if (tryPlace(candidate)) roadsPlaced += 1;
            }
            for (const candidate of candidates) {
                if (placed >= maximumLabels) break;
                if (!placedCandidates.has(candidate)) tryPlace(candidate);
            }
        }

        drawPosition() {
            const context = this.context;
            const centerX = this.canvas.width / 2;
            const centerY = this.canvas.height / 2;
            // Thin four-part reticle with a one-pixel light halo. The previous
            // boxed plus looked like a heavy # glyph and hid too much map.
            context.fillStyle = this.light;
            context.fillRect(centerX - 5, centerY - 1, 4, 3);
            context.fillRect(centerX + 2, centerY - 1, 4, 3);
            context.fillRect(centerX - 1, centerY - 5, 3, 4);
            context.fillRect(centerX - 1, centerY + 2, 3, 4);
            context.fillRect(centerX - 1, centerY - 1, 3, 3);
            context.fillStyle = this.dark;
            context.fillRect(centerX - 4, centerY, 2, 1);
            context.fillRect(centerX + 3, centerY, 2, 1);
            context.fillRect(centerX, centerY - 4, 1, 2);
            context.fillRect(centerX, centerY + 3, 1, 2);
            context.fillRect(centerX, centerY, 1, 1);
        }

        forceOneBit() {
            const context = this.context;
            const image = context.getImageData(0, 0, this.canvas.width, this.canvas.height);
            for (let offset = 0; offset < image.data.length; offset += 4) {
                const dark = image.data[offset] + image.data[offset + 1] + image.data[offset + 2] < 330;
                image.data[offset] = dark ? 42 : 229;
                image.data[offset + 1] = dark ? 33 : 224;
                image.data[offset + 2] = dark ? 63 : 236;
                image.data[offset + 3] = 255;
            }
            context.putImageData(image, 0, 0);
        }

        drawWaterPolygon(points) {
            const context = this.context;
            context.save();
            context.beginPath();
            points.forEach((point, index) => index ? context.lineTo(point.x, point.y) :
                context.moveTo(point.x, point.y));
            context.closePath();
            context.clip();
            context.fillStyle = this.dark;
            for (let y = 0; y < 64; y += 3)
                for (let x = (y & 1) ? 2 : 0; x < 128; x += 6) context.fillRect(x, y, 1, 1);
            context.restore();
            context.strokeStyle = this.dark;
            strokeMapPolygonOutline(context, points);
        }

        drawPoi(type, x, y) {
            const context = this.context;
            context.fillStyle = this.light;
            context.fillRect(x - 3, y - 3, 7, 7);
            context.strokeStyle = this.dark;
            context.strokeRect(x - 2.5, y - 2.5, 5, 5);
            context.fillStyle = this.dark;
            // Same 3x3 glyphs as the radio (leaf3.c poi_glyphs), bit 0 at
            // the top left: fuel, hospital, parking, post, cafe, town hall.
            let glyph = POI_GLYPHS[type - 1] || 0x010;
            for (let row = -1; row <= 1; row += 1) {
                for (let column = -1; column <= 1; column += 1, glyph >>= 1) {
                    if (glyph & 1) context.fillRect(x + column, y + row, 1, 1);
                }
            }
        }

        drawVectorCommands(commands, showPosition = true, options = {}) {
            const context = this.context;
            context.fillStyle = this.light;
            context.fillRect(0, 0, this.canvas.width, this.canvas.height);
            context.strokeStyle = this.dark;
            context.lineCap = "butt";
            context.lineJoin = "round";
            let cursor = 0;
            while (cursor < commands.length) {
                const opcode = commands[cursor++];
                if (!opcode) break;
                if (opcode >= 1 && opcode <= 6) {
                    if (cursor + 4 > commands.length) break;
                    const x0 = commands[cursor++];
                    const y0 = commands[cursor++];
                    const x1 = commands[cursor++];
                    const y1 = commands[cursor++];
                    const style = opcode - 1;
                    const hidden = (options.network === "R" && style === VECTOR_STYLE.path) ||
                        (options.network === "E" && (style === VECTOR_STYLE.path ||
                            style === VECTOR_STYLE.minor));
                    if (!hidden) {
                        context.lineWidth = style === VECTOR_STYLE.major ? 2 : 1;
                        context.setLineDash(style === VECTOR_STYLE.path ? [2, 3] :
                            style === VECTOR_STYLE.railway ? [3, 2] : []);
                        context.beginPath();
                        context.moveTo(x0, y0);
                        context.lineTo(x1, y1);
                        context.stroke();
                    }
                    continue;
                }
                if (opcode === packageApi.VECTOR_OPCODE_BUILDING) {
                    if (cursor >= commands.length) break;
                    const count = commands[cursor++];
                    if (count < 3 || count > 16 || cursor + count * 2 > commands.length) break;
                    const points = [];
                    for (let index = 0; index < count; index += 1) {
                        points.push({ x: commands[cursor++], y: commands[cursor++] });
                    }
                    if (options.buildings !== false) this.drawHatchedPolygon(points);
                    continue;
                }
                if (opcode === packageApi.VECTOR_OPCODE_BUILDING_DELTA) {
                    if (cursor + 3 > commands.length) break;
                    const count = commands[cursor++];
                    let x = commands[cursor++];
                    let y = commands[cursor++];
                    const points = [{ x, y }];
                    let valid = count >= 3 && count <= 16;
                    for (let index = 1; valid && index < count; index += 1) {
                        if (cursor >= commands.length) { valid = false; break; }
                        const delta = commands[cursor++];
                        if (delta === packageApi.VECTOR_POLYLINE_ESCAPE) {
                            if (cursor + 2 > commands.length) { valid = false; break; }
                            x = commands[cursor++]; y = commands[cursor++];
                        } else {
                            x += (delta >> 4) - 7;
                            y += (delta & 15) - 7;
                        }
                        if (x < 0 || x > 127 || y < 0 || y > 63) valid = false;
                        points.push({ x, y });
                    }
                    if (!valid) break;
                    if (options.buildings !== false) this.drawHatchedPolygon(points);
                    continue;
                }
                if (opcode === packageApi.VECTOR_OPCODE_WATER_AREA) {
                    if (cursor >= commands.length) break;
                    const count = commands[cursor++];
                    if (count < 3 || count > 16 || cursor + count * 2 > commands.length) break;
                    const points = [];
                    for (let index = 0; index < count; index += 1)
                        points.push({ x: commands[cursor++], y: commands[cursor++] });
                    this.drawWaterPolygon(points);
                    continue;
                }
                if (opcode >= packageApi.VECTOR_OPCODE_POLYLINE_BASE &&
                    opcode <= packageApi.VECTOR_OPCODE_POLYLINE_LAST) {
                    if (cursor + 3 > commands.length) break;
                    const count = commands[cursor++];
                    let x = commands[cursor++];
                    let y = commands[cursor++];
                    const style = opcode - packageApi.VECTOR_OPCODE_POLYLINE_BASE;
                    context.lineWidth = style === VECTOR_STYLE.major ? 2 : 1;
                    context.setLineDash(style === VECTOR_STYLE.path ? [2, 3] :
                        style === VECTOR_STYLE.railway ? [3, 2] : []);
                    const points = [{ x, y }];
                    let valid = count >= 2 && count <= packageApi.VECTOR_POLYLINE_POINTS_MAX;
                    for (let index = 1; valid && index < count; index += 1) {
                        if (cursor >= commands.length) { valid = false; break; }
                        const delta = commands[cursor++];
                        if (delta === packageApi.VECTOR_POLYLINE_ESCAPE) {
                            if (cursor + 2 > commands.length) { valid = false; break; }
                            x = commands[cursor++];
                            y = commands[cursor++];
                        } else {
                            const encodedX = delta >> 4;
                            const encodedY = delta & 0x0f;
                            if (encodedX > 14 || encodedY > 14) { valid = false; break; }
                            x += encodedX - 7;
                            y += encodedY - 7;
                        }
                        if (x < 0 || x > 127 || y < 0 || y > 63) { valid = false; break; }
                        points.push({ x, y });
                    }
                    if (!valid) break;
                    const hidden = (options.network === "R" && style === VECTOR_STYLE.path) ||
                        (options.network === "E" && (style === VECTOR_STYLE.path ||
                            style === VECTOR_STYLE.minor));
                    for (let index = 1; !hidden && index < points.length; index += 1) {
                        context.beginPath();
                        context.moveTo(points[index - 1].x, points[index - 1].y);
                        context.lineTo(points[index].x, points[index].y);
                        context.stroke();
                    }
                    continue;
                }
                if (opcode === packageApi.VECTOR_OPCODE_POI) {
                    if (cursor + 3 > commands.length) break;
                    const type = commands[cursor++];
                    const x = commands[cursor++];
                    const y = commands[cursor++];
                    if (options.labels !== "-") this.drawPoi(type, x, y);
                    continue;
                }
                if (opcode === packageApi.VECTOR_OPCODE_LABEL_ROAD_REF ||
                    opcode === packageApi.VECTOR_OPCODE_LABEL_PLACE_REF) {
                    if (cursor + 4 > commands.length) break;
                    const id = commands[cursor++] | commands[cursor++] << 8;
                    const x = commands[cursor++];
                    const y = commands[cursor++];
                    const text = options.dictionary?.[id] || "";
                    const road = opcode === packageApi.VECTOR_OPCODE_LABEL_ROAD_REF;
                    const visible = options.labels !== "-" &&
                        (options.labels !== "V" || !road) && (options.labels !== "R" || road);
                    if (text && visible) this.drawTinyText(text, x, y, 0, road ? "road" : "place");
                    continue;
                }
                const roadLabel = opcode >= packageApi.VECTOR_LABEL_ROAD_BASE + 1 &&
                    opcode <= packageApi.VECTOR_LABEL_ROAD_BASE +
                        packageApi.VECTOR_LABEL_LENGTH_MAX;
                const placeLabel = opcode >= packageApi.VECTOR_LABEL_PLACE_BASE + 1 &&
                    opcode <= packageApi.VECTOR_LABEL_PLACE_BASE +
                        packageApi.VECTOR_LABEL_LENGTH_MAX;
                const length = roadLabel ? opcode - packageApi.VECTOR_LABEL_ROAD_BASE :
                    placeLabel ? opcode - packageApi.VECTOR_LABEL_PLACE_BASE : 0;
                if (!length || cursor + 2 + length > commands.length) break;
                const x = commands[cursor++];
                const y = commands[cursor++];
                let text = "";
                for (let index = 0; index < length; index += 1) {
                    text += String.fromCharCode(commands[cursor++]);
                }
                const visible = options.labels !== "-" &&
                    (options.labels !== "V" || placeLabel) && (options.labels !== "R" || roadLabel);
                if (visible) this.drawTinyText(text, x, y, 0, roadLabel ? "road" : "place");
            }
            context.setLineDash([]);
            if (showPosition) this.drawPosition();
            this.forceOneBit();
        }

        drawVectorPreview(features, latitude, longitude, metersPerPixel, showPosition = true) {
            const writer = new VectorTileWriter(levelProfile(metersPerPixel));
            this.vectorWriter = writer;
            try {
                this.draw(features, latitude, longitude, metersPerPixel, false);
            } finally {
                this.vectorWriter = null;
            }
            const commands = writer.finish();
            this.drawVectorCommands(commands, showPosition);
            return commands;
        }

        draw(elements, latitude, longitude, metersPerPixel, showPosition = true) {
            const context = this.context;
            const profile = levelProfile(metersPerPixel);
            context.imageSmoothingEnabled = false;
            context.fillStyle = this.light;
            context.fillRect(0, 0, this.canvas.width, this.canvas.height);

            const waterAreas = [];
            const waterways = [];
            const paths = [];
            const railways = [];
            const minorRoads = [];
            const mediumRoads = [];
            const majorRoads = [];
            const landmarks = [];
            const points = [];
            const amenityPattern = profile.amenities ? new RegExp(profile.amenities) : null;

            for (const element of elements) {
                const tags = element.tags || {};
                const highway = tags.highway || "";
                if (element.type === "node" && (tags.place || tags.amenity)) points.push(element);
                else if (tags.building) {
                    if (isClosedMapArea(element)) landmarks.push(element);
                    if (tags.amenity && amenityPattern?.test(tags.amenity)) points.push(element);
                }
                else if (tags.natural === "coastline") waterways.push(element);
                else if (tags.natural === "water" || tags.water || tags.landuse === "reservoir") {
                    if (isClosedMapArea(element)) waterAreas.push(element);
                    else waterways.push(element);
                }
                else if (tags.waterway) waterways.push(element);
                else if (tags.railway) railways.push(element);
                else if (/^(track|path|footway|cycleway)$/.test(highway)) {
                    const named = Boolean(this.featureName(tags));
                    if (profile.pathMode === "all" ||
                        (profile.pathMode === "important" &&
                            (highway === "track" || highway === "cycleway" || named)) ||
                        (profile.pathMode === "named" && named)) paths.push(element);
                }
                else if (profile.separateArterials && /^(motorway|trunk)$/.test(highway))
                    majorRoads.push(element);
                else if (profile.separateArterials && /^(primary|secondary|tertiary)$/.test(highway))
                    mediumRoads.push(element);
                else if (/^(motorway|trunk|primary)/.test(highway)) majorRoads.push(element);
                else if (/^(secondary|tertiary)/.test(highway)) mediumRoads.push(element);
                else if (/^(unclassified|residential|living_street|pedestrian|service)$/.test(highway)) {
                    const named = Boolean(this.featureName(tags));
                    if (profile.minorMode === "all" ||
                        (profile.minorMode === "named-service" &&
                            (highway !== "service" || named)) ||
                        (profile.minorMode === "named" &&
                            (highway === "unclassified" || named))) minorRoads.push(element);
                }
            }

            const visibleMajorRoads = this.relevantFeatures(majorRoads, latitude, longitude,
                metersPerPixel, profile.limits[0]);
            const visibleMediumRoads = this.relevantFeatures(mediumRoads, latitude, longitude,
                metersPerPixel, profile.limits[1]);
            const visibleMinorRoads = this.relevantFeatures(minorRoads, latitude, longitude,
                metersPerPixel, profile.limits[2]);
            const visiblePaths = this.relevantFeatures(paths, latitude, longitude,
                metersPerPixel, profile.limits[3]);
            const visibleRailways = this.relevantFeatures(railways, latitude, longitude,
                metersPerPixel, profile.limits[4]);
            const visibleLandmarks = this.relevantFeatures(landmarks, latitude, longitude,
                metersPerPixel, profile.limits[5], false);

            this.fillWater(waterAreas, latitude, longitude, metersPerPixel, profile);
            this.stroke(waterways, latitude, longitude, metersPerPixel, 1, null,
                VECTOR_STYLE.water, profile.priorities[1], profile.simplify);
            this.fillBuildings(visibleLandmarks, latitude, longitude, metersPerPixel, profile);
            this.stroke(visiblePaths, latitude, longitude, metersPerPixel, 1, [2, 3],
                VECTOR_STYLE.path, profile.priorities[3], profile.simplify);
            this.stroke(visibleRailways, latitude, longitude, metersPerPixel, 1,
                [3, 2], VECTOR_STYLE.railway, profile.priorities[4], profile.simplify);
            this.stroke(visibleMinorRoads, latitude, longitude, metersPerPixel, 1, null,
                VECTOR_STYLE.minor, profile.priorities[5], profile.simplify,
                profile.routeAware ? 0 : profile.minRoadPixels);
            this.stroke(visibleMediumRoads, latitude, longitude, metersPerPixel, 1, null,
                VECTOR_STYLE.medium, profile.priorities[6], profile.simplify,
                profile.routeAware ? 0 : profile.minRoadPixels);
            this.stroke(visibleMajorRoads, latitude, longitude, metersPerPixel,
                profile.majorStyle === VECTOR_STYLE.medium ? 1 : 2, null,
                profile.majorStyle || VECTOR_STYLE.major, profile.priorities[7], profile.simplify,
                profile.routeAware ? 0 : profile.minRoadPixels);
            this.placeLabels({
                majorRoads: visibleMajorRoads,
                mediumRoads: visibleMediumRoads,
                minorRoads: visibleMinorRoads,
                importantPaths: visiblePaths
            }, points, latitude, longitude, metersPerPixel, profile);
            if (showPosition) this.drawPosition();
            this.forceOneBit();
        }

        async render(latitude, longitude, metersPerPixel, generation) {
            try {
                const bounds = planApi.boundsFromCenter(
                    latitude,
                    longitude,
                    this.canvas.width * metersPerPixel,
                    this.canvas.height * metersPerPixel
                );
                const key = `${latitude.toFixed(4)}/${longitude.toFixed(4)}/${metersPerPixel}`;
                // Use the same chunking and dense-query fallback as package
                // generation. A single 250 m Paris preview can otherwise time
                // out, leave the previous level visible and finally show DATA?.
                const elements = await this.loadFeaturesForArea(bounds, key, metersPerPixel);
                if (generation !== this.generation) return;
                this.drawVectorPreview(elements, latitude, longitude, metersPerPixel);
                this.ready = true;
                this.canvas.closest(".gps-radio-preview")?.classList.remove("is-unavailable");
            } catch (error) {
                if (error.name === "AbortError" || generation !== this.generation) return;
                this.drawEmpty();
                this.ready = false;
                this.canvas.closest(".gps-radio-preview")?.classList.add("is-unavailable");
                console.warn("UVStudio GPS vector preview unavailable:", error);
            }
        }
    }

    const mainMap = new SlippyMap(canvas, {
        latitude: Number(elements.latitude.value),
        longitude: Number(elements.longitude.value),
        zoom: 10,
        interactive: true,
        onChange(center) {
            elements.latitude.value = center.latitude.toFixed(5);
            elements.longitude.value = center.longitude.toFixed(5);
            syncAreaFromMap();
            updatePlan();
        }
    });

    const vectorPreview = new VectorPreview(previewCanvas);

    let currentPlan;
    // Conservative starting plan and the pyramid ceiling derived from the
    // requested finest-level area are distinct: real encoded density decides
    // how far generation can grow between them.
    let currentMaximumPlan;
    // The package generated for the current selection: { image, signature }.
    let currentPackage = null;
    // A validated backup waits for a second, explicit click before replacing
    // the map on the radio. That click preserves the Web Serial user gesture.
    let pendingImportedMap = null;
    let pendingImportedName = "";
    // True while a map is generated or installed: buttons stay disabled.
    let busy = false;
    let currentBounds;
    let currentLevelBounds;
    let previewMetersPerPixel;
    let previewOffsetEast = 0;
    let previewOffsetSouth = 0;
    let previewOriginKey = "";

    function readCoordinates() {
        return {
            latitude: Math.max(-planApi.MAX_LATITUDE, Math.min(planApi.MAX_LATITUDE, Number(elements.latitude.value) || 0)),
            longitude: planApi.normalizeLongitude(Number(elements.longitude.value) || 0)
        };
    }

    function syncAreaFromMap() {
        if (!canvas.clientWidth || !canvas.clientHeight) return;
        const center = readCoordinates();
        const resolution = planApi.groundResolution(center.latitude, mainMap.zoom);
        const resolutions = selectedResolutions();
        const coverageScale = resolutions[resolutions.length - 1] / resolutions[0];
        const widthKm = canvas.clientWidth * 0.72 * resolution / (1000 * coverageScale);
        const heightKm = canvas.clientHeight * 0.64 * resolution / (1000 * coverageScale);
        elements.width.value = widthKm.toFixed(widthKm < 10 ? 2 : 1);
        elements.height.value = heightKm.toFixed(heightKm < 10 ? 2 : 1);
    }

    function selectedResolutions() {
        return elements.zoomLevels.filter(input => input.checked)
            .map(input => Number(input.value))
            .sort((first, second) => first - second);
    }

    function syncZoomLevelControls() {
        const selectedCount = selectedResolutions().length;
        for (const input of elements.zoomLevels) {
            input.disabled = !input.checked && selectedCount >= packageApi.MAX_LEVELS;
        }
    }

    function previewLevels() {
        if (!packageActive()) return currentPlan?.levels || [];
        return currentPackage.image.levels.map((stored, index) => ({
            ...currentPlan.levels[index],
            columns: stored.columns,
            rows: stored.rows,
            actualWidthMeters: stored.columns * planApi.TILE_WIDTH * stored.metersPerPixel,
            actualHeightMeters: stored.rows * planApi.TILE_HEIGHT * stored.metersPerPixel
        }));
    }

    function selectedPreviewLevel() {
        return previewLevels().find(level =>
            level.metersPerPixel === previewMetersPerPixel
        ) || previewLevels()[0];
    }

    function syncPreviewOrigin(center) {
        const key = `${center.latitude.toFixed(7)}/${center.longitude.toFixed(7)}`;
        if (key === previewOriginKey) return;
        previewOriginKey = key;
        previewOffsetEast = 0;
        previewOffsetSouth = 0;
    }

    function clampPreviewOffset(level) {
        const maximumEast = Math.max(0,
            (level.actualWidthMeters - level.screenWidthMeters) / 2);
        const maximumSouth = Math.max(0,
            (level.actualHeightMeters - level.screenHeightMeters) / 2);
        previewOffsetEast = Math.max(-maximumEast, Math.min(maximumEast, previewOffsetEast));
        previewOffsetSouth = Math.max(-maximumSouth, Math.min(maximumSouth, previewOffsetSouth));
    }

    function previewCenter(level) {
        const origin = readCoordinates();
        syncPreviewOrigin(origin);
        clampPreviewOffset(level);
        const cosine = Math.max(0.01, Math.cos(origin.latitude * Math.PI / 180));
        return {
            latitude: Math.max(-planApi.MAX_LATITUDE, Math.min(planApi.MAX_LATITUDE,
                origin.latitude - previewOffsetSouth / 111320)),
            longitude: planApi.normalizeLongitude(
                origin.longitude + previewOffsetEast / (111320 * cosine)
            )
        };
    }

    function movePreviewByPixels(x, y) {
        const level = selectedPreviewLevel();
        if (!level) return;
        previewOffsetEast += x * level.metersPerPixel;
        previewOffsetSouth += y * level.metersPerPixel;
        clampPreviewOffset(level);
        updatePreview();
    }

    function resetPreviewPosition() {
        previewOffsetEast = 0;
        previewOffsetSouth = 0;
        updatePreview();
    }

    function updatePreview() {
        const level = selectedPreviewLevel();
        if (!level) return;
        previewMetersPerPixel = level.metersPerPixel;
        elements.previewLevel.value = String(previewMetersPerPixel);
        elements.previewScale.textContent = translate(
            "gps_map_preview_scale",
            level.metersPerPixel,
            formatDistance(level.screenWidthMeters),
            formatDistance(level.screenHeightMeters)
        );
        const center = previewCenter(level);
        previewElement.dataset.offsetEast = String(Math.round(previewOffsetEast));
        previewElement.dataset.offsetSouth = String(Math.round(previewOffsetSouth));
        vectorPreview.schedule(center.latitude, center.longitude, level.metersPerPixel);
    }

    function updatePreviewLevelControls() {
        const fragment = document.createDocumentFragment();
        for (const level of previewLevels()) {
            const option = document.createElement("option");
            option.value = String(level.metersPerPixel);
            option.textContent = `${level.metersPerPixel} m/px`;
            fragment.appendChild(option);
        }
        elements.previewLevel.replaceChildren(fragment);
        updatePreview();
    }

    function renderCoverageOverlay(center = readCoordinates()) {
        if (!currentPlan) return;
        const detail = currentPlan.levels[0];
        const maximumDetail = currentMaximumPlan?.levels[0] || detail;
        const adaptive = maximumDetail.columns > detail.columns ||
            maximumDetail.rows > detail.rows;
        const mainResolution = planApi.groundResolution(center.latitude, mainMap.zoom);
        const selectionWidth = Math.min(30000, detail.actualWidthMeters / mainResolution);
        const selectionHeight = Math.min(30000, detail.actualHeightMeters / mainResolution);
        const tileWidth = planApi.TILE_WIDTH * detail.metersPerPixel / mainResolution;
        const tileHeight = planApi.TILE_HEIGHT * detail.metersPerPixel / mainResolution;
        elements.selection.style.width = `${selectionWidth}px`;
        elements.selection.style.height = `${selectionHeight}px`;
        elements.selection.style.backgroundSize = `${Math.max(1, tileWidth)}px ${Math.max(1, tileHeight)}px`;
        elements.selection.classList.toggle("too-large", !currentPlan.fits);
        elements.selectionBadge.hidden = true;

        const maximumNode = document.createElement("div");
        maximumNode.className = "gps-map-maximum-coverage";
        maximumNode.hidden = !adaptive;
        maximumNode.style.width = `${Math.min(30000,
            maximumDetail.actualWidthMeters / mainResolution)}px`;
        maximumNode.style.height = `${Math.min(30000,
            maximumDetail.actualHeightMeters / mainResolution)}px`;

        const colors = ["#7c3aed", "#0891b2", "#059669", "#d97706"];
        const coverageNodes = currentPlan.levels.slice(1).reverse().map((level, reverseIndex) => {
            const index = currentPlan.levels.length - 2 - reverseIndex;
            const node = document.createElement("div");
            node.className = "gps-map-level-coverage";
            node.style.width = `${Math.min(30000, level.actualWidthMeters / mainResolution)}px`;
            node.style.height = `${Math.min(30000, level.actualHeightMeters / mainResolution)}px`;
            node.style.backgroundSize = `${Math.max(1, planApi.TILE_WIDTH * level.metersPerPixel / mainResolution)}px ${Math.max(1, planApi.TILE_HEIGHT * level.metersPerPixel / mainResolution)}px`;
            node.style.setProperty("--gps-level-color", colors[index % colors.length]);
            return node;
        });
        // Once generated, the real stored levels replace the estimate: solid
        // outlines placed from their bounds, so the final crop is visible.
        const installed = packageActive() ? installedLevels(center) : [];
        const installedNodes = installed.map((level, index) => {
            const node = document.createElement("div");
            node.className = "gps-map-installed-coverage";
            node.style.width = `${Math.min(30000, level.widthMeters / mainResolution)}px`;
            node.style.height = `${Math.min(30000, level.heightMeters / mainResolution)}px`;
            node.style.left = `calc(50% + ${Math.max(-30000, Math.min(30000, level.eastMeters / mainResolution))}px)`;
            node.style.top = `calc(50% + ${Math.max(-30000, Math.min(30000, level.southMeters / mainResolution))}px)`;
            node.style.setProperty("--gps-level-color", index === 0 ? "#2563eb" : colors[(index - 1) % colors.length]);
            return node;
        });
        const legend = document.createElement("div");
        legend.className = "gps-map-coverage-legend";
        legend.classList.toggle("is-installed", installed.length > 0);
        (installed.length ? installed : currentPlan.levels).forEach((level, index) => {
            const chip = document.createElement("span");
            const text = document.createElement("span");
            const resolution = document.createElement("strong");
            const area = document.createElement("small");
            chip.className = "gps-map-coverage-chip";
            chip.style.setProperty("--gps-level-color", index === 0 ? "#2563eb" : colors[(index - 1) % colors.length]);
            resolution.textContent = `${level.metersPerPixel} m/px`;
            const maximum = currentMaximumPlan?.levels[index];
            area.textContent = installed.length
                ? `${formatDistance(level.widthMeters)} × ${formatDistance(level.heightMeters)} ✓`
                : maximum && (maximum.columns > level.columns || maximum.rows > level.rows)
                    ? `${formatDistance(level.actualWidthMeters)} × ${formatDistance(level.actualHeightMeters)} → ${
                        formatDistance(maximum.actualWidthMeters)} × ${formatDistance(maximum.actualHeightMeters)}`
                    : `${formatDistance(level.actualWidthMeters)} × ${formatDistance(level.actualHeightMeters)}`;
            text.append(resolution, area);
            chip.appendChild(text);
            legend.appendChild(chip);
        });
        elements.coverages.replaceChildren(...coverageNodes, maximumNode, elements.selection,
            ...installedNodes, legend);
        elements.coverages.classList.toggle("too-large", !currentPlan.fits);
    }

    function updatePlan() {
        const center = readCoordinates();
        const resolutions = selectedResolutions();
        // The finest selected resolution is always the detail reference. The
        // requested dimensions cap that level; every coarser level may cover
        // proportionally farther, with real tile density deciding how much of
        // that natural zoom pyramid fits in the radio's flash budget.
        const spread = Infinity;
        const options = {
            widthKm: elements.width.value,
            heightKm: elements.height.value,
            resolutions,
            quality: elements.quality?.value,
            spread
        };
        currentMaximumPlan = planApi.calculatePyramid(options);
        const fitted = planApi.fitPyramid(options);
        currentPlan = fitted.plan;
        currentLevelBounds = currentPlan.levels.map(level => planApi.boundsFromCenter(
            center.latitude, center.longitude, level.actualWidthMeters, level.actualHeightMeters
        ));
        const maximumOverview = currentMaximumPlan.levels[currentMaximumPlan.levels.length - 1];
        currentBounds = planApi.boundsFromCenter(center.latitude, center.longitude,
            maximumOverview.actualWidthMeters, maximumOverview.actualHeightMeters);
        renderCoverageOverlay(center);

        elements.size.textContent = formatBytes(currentPlan.totalBytes);
        elements.tiles.textContent = currentPlan.levels.map(level =>
            `${formatDistance(level.metersPerPixel)}/px: ${level.columns} × ${level.rows}`
        ).join(" · ");
        elements.alignedArea.textContent = currentPlan.levels.map(level =>
            `${formatDistance(level.metersPerPixel)}/px: ${formatDistance(level.actualWidthMeters)} × ${formatDistance(level.actualHeightMeters)}`
        ).join(" · ");
        elements.screenArea.textContent = currentPlan.levels.map(level =>
            `${formatDistance(level.metersPerPixel)}/px: ${formatDistance(level.screenWidthMeters)} × ${formatDistance(level.screenHeightMeters)}`
        ).join(" · ");
        elements.bounds.textContent = `${currentBounds.north.toFixed(4)} / ${currentBounds.west.toFixed(4)} / ${currentBounds.south.toFixed(4)} / ${currentBounds.east.toFixed(4)}`;

        const percentage = currentPlan.capacityRatio * 100;
        elements.meter.style.width = `${Math.min(100, percentage)}%`;
        elements.meter.classList.toggle("too-large", !currentPlan.fits);
        elements.meterRoot.setAttribute("aria-valuenow", String(Math.round(Math.min(100, percentage))));
        elements.capacityNote.classList.toggle("too-large", !currentPlan.fits);
        elements.capacityNote.classList.toggle("is-limited", fitted.limited);
        const detail = currentPlan.levels[0];
        const maximumDetail = currentMaximumPlan.levels[0];
        elements.capacityNote.textContent = fitted.limited
            ? translate("gps_map_capacity_adaptive",
                formatDistance(detail.actualWidthMeters),
                formatDistance(detail.actualHeightMeters),
                formatDistance(maximumDetail.actualWidthMeters),
                formatDistance(maximumDetail.actualHeightMeters))
            : currentPlan.fits
            ? translate("gps_map_capacity_ok", Math.round(percentage))
            : translate("gps_map_capacity_over", formatBytes(currentPlan.totalBytes - currentPlan.capacityBytes));
        if (!elements.confirmation.hidden && !busy && !packageActive())
            elements.confirmation.hidden = true;
        refreshPackageUi();
        if (packageActive() && elements.confirmation.hidden && !busy) showPackageSummary();
    }

    function fitSelection() {
        updatePlan();
        const center = readCoordinates();
        const overview = currentMaximumPlan.levels[currentMaximumPlan.levels.length - 1];
        const zoom = planApi.zoomForBounds(
            center.latitude,
            overview.actualWidthMeters,
            overview.actualHeightMeters,
            Math.max(120, canvas.clientWidth * 0.72),
            Math.max(120, canvas.clientHeight * 0.64)
        );
        mainMap.setCenter(center.latitude, center.longitude);
        mainMap.setZoom(zoom, false);
        // updatePlan() initially measures the coverage against the previous map
        // zoom. Redraw it now that the fitted zoom is effective so the rectangle
        // represents the announced geographical dimensions on screen.
        renderCoverageOverlay(center);
    }

    function applyCoordinateInputs() {
        const center = readCoordinates();
        mainMap.setCenter(center.latitude, center.longitude);
        updatePlan();
    }

    [elements.width, elements.height].forEach(input => {
        input.addEventListener("input", () => updatePlan());
        input.addEventListener("change", () => fitSelection());
    });
    elements.zoomLevels.forEach(input => input.addEventListener("change", () => {
        if (!selectedResolutions().length) input.checked = true;
        syncZoomLevelControls();
        fitSelection();
    }));
    elements.quality?.addEventListener("change", () => fitSelection());
    elements.previewLevel.addEventListener("change", () => {
        previewMetersPerPixel = Number(elements.previewLevel.value);
        updatePreview();
    });
    let previewDrag = null;
    previewElement.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        previewElement.focus({ preventScroll: true });
        previewElement.setPointerCapture(event.pointerId);
        previewElement.classList.add("is-dragging");
        previewDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        event.preventDefault();
    });
    previewElement.addEventListener("pointerup", event => {
        if (!previewDrag || event.pointerId !== previewDrag.pointerId) return;
        const x = event.clientX - previewDrag.x;
        const y = event.clientY - previewDrag.y;
        previewDrag = null;
        previewElement.classList.remove("is-dragging");
        if (Math.abs(x) + Math.abs(y) < 3) return;
        const bounds = previewElement.getBoundingClientRect();
        movePreviewByPixels(
            -x * previewCanvas.width / Math.max(1, bounds.width),
            -y * previewCanvas.height / Math.max(1, bounds.height)
        );
    });
    previewElement.addEventListener("pointercancel", () => {
        previewDrag = null;
        previewElement.classList.remove("is-dragging");
    });
    previewElement.addEventListener("dblclick", event => {
        event.preventDefault();
        resetPreviewPosition();
    });
    previewElement.addEventListener("keydown", event => {
        const horizontal = event.shiftKey ? 64 : 32;
        const vertical = event.shiftKey ? 32 : 16;
        if (event.key === "ArrowLeft") movePreviewByPixels(-horizontal, 0);
        else if (event.key === "ArrowRight") movePreviewByPixels(horizontal, 0);
        else if (event.key === "ArrowUp") movePreviewByPixels(0, -vertical);
        else if (event.key === "ArrowDown") movePreviewByPixels(0, vertical);
        else if (event.key === "Home") resetPreviewPosition();
        else return;
        event.preventDefault();
    });
    elements.latitude.addEventListener("change", applyCoordinateInputs);
    elements.longitude.addEventListener("change", applyCoordinateInputs);
    elements.zoomIn.addEventListener("click", () => mainMap.setZoom(mainMap.zoom + 1));
    elements.zoomOut.addEventListener("click", () => mainMap.setZoom(mainMap.zoom - 1));
    elements.fit.addEventListener("click", () => fitSelection());

    elements.locate.addEventListener("click", () => {
        if (!navigator.geolocation) {
            elements.capacityNote.textContent = translate("gps_map_location_unavailable");
            elements.capacityNote.classList.add("too-large");
            return;
        }
        elements.locate.disabled = true;
        navigator.geolocation.getCurrentPosition(position => {
            elements.locate.disabled = false;
            elements.latitude.value = position.coords.latitude.toFixed(5);
            elements.longitude.value = position.coords.longitude.toFixed(5);
            applyCoordinateInputs();
            fitSelection();
        }, () => {
            elements.locate.disabled = false;
            elements.capacityNote.textContent = translate("gps_map_location_denied");
            elements.capacityNote.classList.add("too-large");
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });

    function cropGeneratedLevelDimensions(level, requestedColumns, requestedRows) {
        const columns = Math.max(1, Math.min(level.columns, Math.floor(requestedColumns)));
        const rows = Math.max(1, Math.min(level.rows, Math.floor(requestedRows)));
        if (columns === level.columns && rows === level.rows) return level;
        const firstColumn = Math.floor((level.columns - columns) / 2);
        const firstRow = Math.floor((level.rows - rows) / 2);
        const tiles = [];
        for (let row = 0; row < rows; row += 1) {
            const start = (firstRow + row) * level.columns + firstColumn;
            tiles.push(...level.tiles.slice(start, start + columns));
        }
        const latitudeStep = (level.bounds.north - level.bounds.south) / level.rows;
        const longitudeStep = (level.bounds.east - level.bounds.west) / level.columns;
        const bounds = {
            north: level.bounds.north - firstRow * latitudeStep,
            south: level.bounds.north - (firstRow + rows) * latitudeStep,
            west: level.bounds.west + firstColumn * longitudeStep,
            east: level.bounds.west + (firstColumn + columns) * longitudeStep
        };
        return { ...level, columns, rows, tileCount: columns * rows, bounds, tiles };
    }

    function cropGeneratedLevel(level, scale) {
        return cropGeneratedLevelDimensions(level, level.columns * scale, level.rows * scale);
    }

    // Growth of an under-filled map: at most three passes, each aiming
    // slightly past capacity, but never beyond the natural pyramid derived
    // from the requested finest-level area. The real encoded density, not an
    // urban/rural label, decides where the final coverage stops.
    const GROWTH_FILL_TARGET = 0.97;
    const GROWTH_OVERSHOOT = 1.03;
    const GROWTH_PASSES = 3;

    // Rings to add around every level, sized from the real bytes of each
    // level's outer tiles: the new tiles continue that border, not the centre.
    function growthRings(levels, image, maximumLevels) {
        const missing = packageApi.MAP_CAPACITY * GROWTH_OVERSHOOT -
            packageApi.TILE_OFFSET - image.payloadSize;
        let bytesPerScale = 0;
        for (let levelIndex = 0; levelIndex < levels.length; levelIndex += 1) {
            const level = levels[levelIndex];
            const packedBits = image.levels[levelIndex]?.packedTileBits;
            let border = 0;
            let count = 0;
            level.tiles.forEach((tile, index) => {
                const row = Math.floor(index / level.columns);
                const column = index % level.columns;
                if (row && column && row < level.rows - 1 && column < level.columns - 1) return;
                border += (packedBits ? Math.ceil(packedBits[index] / 8) :
                    Math.ceil(tile.length * 0.73)) + 2;
                count += 1;
            });
            bytesPerScale += level.tileCount * border / count;
        }
        const scale = Math.min(2, Math.sqrt(1 + Math.max(0, missing) / Math.max(1, bytesPerScale)));
        return levels.map((level, index) => {
            const maximum = maximumLevels[index];
            const columnRoom = Math.max(0, Math.floor((maximum.columns - level.columns) / 2));
            const rowRoom = Math.max(0, Math.floor((maximum.rows - level.rows) / 2));
            return {
                columns: Math.min(columnRoom,
                    Math.max(1, Math.ceil(level.columns * (scale - 1) / 2))),
                rows: Math.min(rowRoom,
                    Math.max(1, Math.ceil(level.rows * (scale - 1) / 2)))
            };
        });
    }

    function createFittedPyramid(levels, center) {
        const create = candidate => packageApi.createPyramid({
            levels: candidate,
            latitude: center.latitude,
            longitude: center.longitude
        });
        try {
            const image = create(levels);
            return { image, levels, trimmed: false,
                fillRatio: (packageApi.TILE_OFFSET + image.payloadSize) / packageApi.MAP_CAPACITY };
        } catch (error) {
            if (!String(error?.message || error).includes("external-Flash")) throw error;
        }
        let minimum = 0;
        let maximum = 1;
        let fittedLevels = levels.map(level => cropGeneratedLevel(level, 0));
        let image = create(fittedLevels);
        for (let iteration = 0; iteration < 32; iteration += 1) {
            const scale = (minimum + maximum) / 2;
            const candidate = levels.map(level => cropGeneratedLevel(level, scale));
            try {
                const candidateImage = create(candidate);
                minimum = scale;
                fittedLevels = candidate;
                image = candidateImage;
            } catch (error) {
                if (!String(error?.message || error).includes("external-Flash")) throw error;
                maximum = scale;
            }
        }
        // Integer tile dimensions leave steps between two binary-search scales.
        // Re-add the best fitting centered row or column on any level until no
        // real encoded tile block fits. This uses actual v13 bytes, including
        // the global label dictionary, rather than a statistical estimate.
        for (let iteration = 0; iteration < 96; iteration += 1) {
            let best = null;
            for (let index = 0; index < fittedLevels.length; index += 1) {
                const fitted = fittedLevels[index];
                const original = levels[index];
                const dimensions = [];
                if (fitted.columns < original.columns)
                    dimensions.push([fitted.columns + 1, fitted.rows]);
                if (fitted.rows < original.rows)
                    dimensions.push([fitted.columns, fitted.rows + 1]);
                for (const [columns, rows] of dimensions) {
                    const candidate = fittedLevels.slice();
                    candidate[index] = cropGeneratedLevelDimensions(original, columns, rows);
                    try {
                        const candidateImage = create(candidate);
                        if (!best || candidateImage.payloadSize > best.image.payloadSize)
                            best = { levels: candidate, image: candidateImage };
                    } catch (error) {
                        if (!String(error?.message || error).includes("external-Flash")) throw error;
                    }
                }
            }
            if (!best) break;
            fittedLevels = best.levels;
            image = best.image;
        }
        return { image, levels: fittedLevels, trimmed: true,
            fillRatio: (packageApi.TILE_OFFSET + image.payloadSize) / packageApi.MAP_CAPACITY };
    }

    // Generate every planned level, then fit the real bytes into the Flash.
    async function generateFittedMap(plan, maximumPlan, levelBounds, center,
                                     onProgress, onStatus) {
        let levels = [];
        let completed = 0;
        let total = plan.totalTileCount;
        const progress = done => onProgress?.(completed + done, total);
        for (let index = 0; index < plan.levels.length; index += 1) {
            const level = plan.levels[index];
            const labels = new Map();
            const tiles = await vectorPreview.buildVectorTileGrid(
                level, levelBounds[index], center, progress, null, labels, onStatus
            );
            levels.push({ ...level, bounds: levelBounds[index], tiles, labels });
            completed += level.tileCount;
        }
        onStatus?.({ phase: "packaging" });
        await new Promise(resolve => requestAnimationFrame(resolve));
        let fitted = createFittedPyramid(levels, center);
        // The conservative plan can only estimate tile sizes. Grow it toward
        // the requested ceiling with real border-tile bytes: dense urban data
        // stops early, while sparse rural data earns wider coverage.
        for (let pass = 0; pass < GROWTH_PASSES && !fitted.trimmed &&
            fitted.fillRatio < GROWTH_FILL_TARGET; pass += 1) {
            const rings = growthRings(levels, fitted.image, maximumPlan.levels);
            if (rings.every(ring => !ring.columns && !ring.rows)) break;
            onStatus?.({ phase: "optimizing", pass: pass + 1, passes: GROWTH_PASSES });
            total = completed + levels.reduce((sum, level, index) => sum +
                (level.columns + rings[index].columns * 2) * (level.rows + rings[index].rows * 2) -
                level.tileCount, 0);
            try {
                const grown = [];
                for (let index = 0; index < levels.length; index += 1) {
                    const level = await vectorPreview.extendVectorTileGrid(
                        levels[index], rings[index].columns, rings[index].rows, progress, onStatus
                    );
                    completed += level.tileCount - levels[index].tileCount;
                    grown.push(level);
                }
                levels = grown;
            } catch (error) {
                // Overpass may refuse a wider area: keep the map that fits.
                console.warn("UVStudio GPS map growth stopped:", error);
                break;
            }
            onStatus?.({ phase: "packaging" });
            await new Promise(resolve => requestAnimationFrame(resolve));
            fitted = createFittedPyramid(levels, center);
        }
        return fitted;
    }

    // ---- Generated package ----

    // Everything that changes the generated bytes.
    function planSignature() {
        if (!currentPlan) return "";
        const center = readCoordinates();
        return JSON.stringify({
            latitude: center.latitude.toFixed(5),
            longitude: center.longitude.toFixed(5),
            levels: currentPlan.levels.map(level => [level.metersPerPixel, level.columns, level.rows]),
            maximumLevels: currentMaximumPlan.levels.map(level =>
                [level.metersPerPixel, level.columns, level.rows]),
            quality: planApi.normalizeQuality(elements.quality?.value),
            spread: String(currentPlan.spread),
            language: language()
        });
    }

    // A package stays in use while the selection still matches it.
    function packageActive() {
        return Boolean(currentPackage && currentPackage.signature === planSignature());
    }

    function refreshPackageUi() {
        renderCoverageOverlay();
        if (!busy) elements.confirm.disabled = !(packageActive() || currentPlan?.fits);
        updatePreviewLevelControls();
    }

    function setBusy(value) {
        busy = value;
        elements.confirm.disabled = value;
        if (elements.exportMap) elements.exportMap.disabled = value;
        if (elements.importMap) elements.importMap.disabled = value;
        elements.confirm.setAttribute("aria-busy", String(value));
        if (value) elements.confirmation.dataset.busy = "true";
        else delete elements.confirmation.dataset.busy;
        if (!value) refreshPackageUi();
    }

    // Size and centre offset (east, south) in metres of every stored level,
    // from the bounds written in the package header.
    function installedLevels(center) {
        const cosine = Math.max(0.01, Math.cos(center.latitude * Math.PI / 180));
        return currentPackage.image.levels.map(({ metersPerPixel, bounds }) => ({
            metersPerPixel,
            widthMeters: (bounds.east - bounds.west) * 111320 * cosine,
            heightMeters: (bounds.north - bounds.south) * 111320,
            eastMeters: ((bounds.east + bounds.west) / 2 - center.longitude) * 111320 * cosine,
            southMeters: (center.latitude - (bounds.north + bounds.south) / 2) * 111320
        }));
    }

    function packageAreas(levels) {
        return levels.map(level => `${level.metersPerPixel} m/px: ${formatDistance(
            level.columns * planApi.TILE_WIDTH * level.metersPerPixel)} × ${formatDistance(
            level.rows * planApi.TILE_HEIGHT * level.metersPerPixel)}`).join(" · ");
    }

    function packageFill(image) {
        return Math.round((packageApi.TILE_OFFSET + image.payload.length) /
            packageApi.MAP_CAPACITY * 100);
    }

    function updateImportButton() {
        if (!elements.importMap) return;
        elements.importMap.textContent = translate(pendingImportedMap
            ? "gps_map_import_install" : "gps_map_import");
        elements.importMap.dataset.ready = String(Boolean(pendingImportedMap));
    }

    function clearPendingImport() {
        pendingImportedMap = null;
        pendingImportedName = "";
        if (elements.importFile) elements.importFile.value = "";
        updateImportButton();
    }

    function downloadGpsMapBackup(bytes) {
        const blob = new Blob([bytes], { type: "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `gps-map-${new Date().toISOString().slice(0, 10)}.uvmap`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function showPackageSummary() {
        elements.confirmation.textContent = translate("gps_map_generated_summary",
            packageAreas(currentPackage.image.levels), packageFill(currentPackage.image));
        elements.confirmation.hidden = false;
    }

    // The package to install: the one generated earlier in this visit for
    // the same selection (an install retried after a radio error), else a
    // new one from fresh OpenStreetMap data.
    async function ensurePackage(onProgress, onStatus) {
        if (packageActive()) return currentPackage;
        const signature = planSignature();
        const fitted = await generateFittedMap(currentPlan, currentMaximumPlan,
            currentLevelBounds, readCoordinates(), onProgress, onStatus);
        currentPackage = { image: fitted.image, signature };
        refreshPackageUi();
        return currentPackage;
    }

    function showProgress(done, total) {
        elements.confirmation.textContent = translate("gps_map_generating", done, total);
    }

    function showGenerationStatus(status) {
        if (status.phase === "downloading") {
            elements.confirmation.textContent = translate("gps_map_downloading",
                status.metersPerPixel, status.chunk, status.chunks);
        } else if (status.phase === "retrying") {
            elements.confirmation.textContent = translate("gps_map_retrying",
                status.metersPerPixel);
        } else if (status.phase === "splitting") {
            elements.confirmation.textContent = translate("gps_map_splitting",
                status.metersPerPixel);
        } else if (status.phase === "optimizing") {
            elements.confirmation.textContent = translate("gps_map_optimizing",
                status.pass, status.passes);
        } else if (status.phase === "packaging") {
            elements.confirmation.textContent = translate("gps_map_packaging");
        }
    }

    function showInstallStatus(status) {
        if (status.phase === "checking-radio") {
            elements.confirmation.textContent = translate("gps_map_checking_radio");
        } else if (status.phase === "checking-flash") {
            elements.confirmation.textContent = translate("gps_map_checking_flash");
        } else if (status.phase === "erasing") {
            elements.confirmation.textContent = translate("gps_map_erasing");
        } else if (status.phase === "writing") {
            elements.confirmation.textContent = translate("gps_map_writing",
                status.sector, status.sectors, status.percent);
        } else if (status.phase === "committing") {
            elements.confirmation.textContent = translate("gps_map_committing");
        } else if (status.phase === "reading") {
            elements.confirmation.textContent = translate("gps_map_reading", status.percent);
        }
    }

    elements.exportMap?.addEventListener("click", async () => {
        if (!window.UVStudioFlash?.exportGpsMap || busy) return;
        setBusy(true);
        elements.confirmation.textContent = translate("gps_map_connecting");
        elements.confirmation.hidden = false;
        try {
            await window.UVStudioFlash.prepareGpsMapInstall();
            const backup = await window.UVStudioFlash.exportGpsMap({
                onStatus: showInstallStatus
            });
            downloadGpsMapBackup(backup.bytes);
            elements.confirmation.textContent = translate("gps_map_exported_summary",
                packageAreas(backup.image.levels), packageFill(backup.image));
        } catch (error) {
            elements.confirmation.textContent = translate(
                "gps_map_export_error", error?.message ?? String(error)
            );
        } finally {
            setBusy(false);
        }
    });

    // Import is deliberately two-stage: choose and validate the backup first,
    // then click again to select the serial port and overwrite the map zone.
    elements.importMap?.addEventListener("click", async () => {
        if (busy) return;
        if (!pendingImportedMap) {
            if (elements.importFile) {
                elements.importFile.value = "";
                elements.importFile.click();
            }
            return;
        }
        setBusy(true);
        elements.confirmation.textContent = translate("gps_map_connecting");
        elements.confirmation.hidden = false;
        try {
            await window.UVStudioFlash.prepareGpsMapInstall();
            await window.UVStudioFlash.installGpsMap(pendingImportedMap, {
                onStatus: showInstallStatus
            });
            elements.confirmation.textContent = `${translate("gps_map_installed_summary",
                packageAreas(pendingImportedMap.levels), packageFill(pendingImportedMap))} ${
                translate("gps_map_installed")}`;
            clearPendingImport();
        } catch (error) {
            elements.confirmation.textContent = translate(
                "gps_map_import_error", error?.message ?? String(error)
            );
        } finally {
            setBusy(false);
        }
    });

    elements.importFile?.addEventListener("change", async event => {
        const file = event.target.files?.[0];
        if (!file || !window.UVStudioFlash?.parseGpsMapBackup) return;
        setBusy(true);
        elements.confirmation.hidden = false;
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            pendingImportedMap = window.UVStudioFlash.parseGpsMapBackup(bytes);
            pendingImportedName = file.name;
            updateImportButton();
            elements.confirmation.textContent = translate("gps_map_import_ready",
                pendingImportedName, packageAreas(pendingImportedMap.levels));
        } catch (error) {
            clearPendingImport();
            elements.confirmation.textContent = translate(
                "gps_map_import_error", error?.message ?? String(error)
            );
        } finally {
            setBusy(false);
        }
    });

    elements.confirm.addEventListener("click", async () => {
        if (!window.UVStudioFlash?.installGpsMap || (!packageActive() && !currentPlan?.fits)) return;
        setBusy(true);
        elements.confirmation.textContent = translate("gps_map_connecting");
        elements.confirmation.hidden = false;
        try {
            // requestPort() must run directly from this click. Generating the
            // vector pyramid first would make Chrome discard the user gesture.
            await window.UVStudioFlash.prepareGpsMapInstall();
            const target = await ensurePackage(showProgress, showGenerationStatus);
            elements.confirmation.textContent = translate("gps_map_checking_radio");
            await window.UVStudioFlash.installGpsMap(target.image, {
                onStatus: showInstallStatus
            });
            elements.confirmation.textContent = `${translate("gps_map_installed_summary",
                packageAreas(target.image.levels), packageFill(target.image))} ${
                translate("gps_map_installed")}`;
        } catch (error) {
            elements.confirmation.textContent = translate(
                "gps_map_install_error",
                error?.message ?? String(error)
            );
        } finally {
            setBusy(false);
        }
    });

    window.addEventListener("uvstudio:languagechange", () => {
        updatePlan();
        updateImportButton();
    });
    syncZoomLevelControls();
    updateImportButton();
    updatePlan();
    requestAnimationFrame(() => fitSelection());

    window.UVStudioGPSMapPOC = Object.freeze({
        getPlan: () => currentPlan,
        getBounds: () => currentBounds,
        getPreviewCenter: () => previewCenter(selectedPreviewLevel()),
        getTile: () => packageApi.framebufferFromRgba(
            vectorPreview.context.getImageData(0, 0, 128, 64).data
        ),
        fitSelection
    });
})();
