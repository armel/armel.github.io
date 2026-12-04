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
    const canvas = document.getElementById("gpsMapCanvas");
    const previewElement = document.getElementById("gpsRadioPreview");
    const previewCanvas = document.getElementById("gpsRadioPreviewCanvas");
    if (!planApi || !packageApi || !regionApi || !canvas || !previewElement || !previewCanvas) return;

    const elements = {
        latitude: document.getElementById("gpsMapLatitude"),
        longitude: document.getElementById("gpsMapLongitude"),
        width: document.getElementById("gpsMapWidth"),
        height: document.getElementById("gpsMapHeight"),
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
        previewScale: document.getElementById("gpsMapPreviewScale"),
        confirmation: document.getElementById("gpsMapSelectionStatus"),
        confirm: document.getElementById("gpsMapConfirm"),
        locate: document.getElementById("gpsMapLocate"),
        fit: document.getElementById("gpsMapFit"),
        zoomIn: document.getElementById("gpsMapZoomIn"),
        zoomOut: document.getElementById("gpsMapZoomOut")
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

        setZoom(zoom) {
            this.zoom = Math.max(1, Math.min(19, Math.round(zoom)));
            this.scheduleRender(true);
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

    class VectorPreview {
        constructor(target) {
            this.canvas = target;
            this.context = target.getContext("2d");
            this.cache = new Map();
            this.generation = 0;
            this.timer = 0;
            this.controller = null;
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
            const highways = metersPerPixel >= 250
                ? "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link)$"
                : metersPerPixel >= 100
                    ? "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link)$"
                : metersPerPixel >= 50
                    ? "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified)$"
                    : "^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|pedestrian|service|track|path|footway|cycleway)$";
            const places = metersPerPixel >= 250
                ? "^(city|town)$" : metersPerPixel >= 100
                    ? "^(city|town|village)$" : "^(city|town|village|hamlet)$";
            const amenities = metersPerPixel <= 10
                ? `node["amenity"~"^(bank|post_office|cafe|townhall|hospital|fuel)$"](${bbox});`
                : "";
            return `[out:json][timeout:60];(
way["highway"~"${highways}"](${bbox});
way["railway"~"^(rail|light_rail|tram)$"](${bbox});
way["waterway"](${bbox});
way["natural"~"^(water|coastline)$"](${bbox});
way["water"](${bbox});
way["landuse"="reservoir"](${bbox});
node["place"~"${places}"](${bbox});
${amenities}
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

        async loadFeaturesForBounds(bounds, key, metersPerPixel) {
            const region = regionApi.regionForBounds(bounds);
            const cacheKey = `${region}/${key}`;
            if (this.cache.has(cacheKey)) return this.cache.get(cacheKey);

            this.controller?.abort();
            this.controller = new AbortController();
            const promise = fetch(regionApi.endpointForRegion(region), {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
                body: new URLSearchParams({ data: this.makeQuery(bounds, metersPerPixel) }),
                signal: this.controller.signal
            }).then(response => {
                if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
                return response.json();
            }).then(result => (result.elements || []).map(element => {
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

        featuresForBounds(elements, bounds) {
            return elements.filter(element => {
                const box = element._uvBounds;
                return !box || (box.south <= bounds.north && box.north >= bounds.south &&
                    box.west <= bounds.east && box.east >= bounds.west);
            });
        }

        async buildTileGrid(plan, bounds, center, onProgress) {
            const key = `area/${bounds.north.toFixed(5)}/${bounds.west.toFixed(5)}/` +
                `${bounds.south.toFixed(5)}/${bounds.east.toFixed(5)}/${plan.metersPerPixel}`;
            const allFeatures = await this.loadFeaturesForBounds(bounds, key, plan.metersPerPixel);
            const tiles = new Uint8Array(plan.tileCount * packageApi.TILE_SIZE);
            let longitudeSpan = bounds.east - bounds.west;
            if (longitudeSpan < 0) longitudeSpan += 360;
            for (let row = 0; row < plan.rows; row += 1) {
                const latitude = bounds.north - (row + 0.5) / plan.rows *
                    (bounds.north - bounds.south);
                for (let column = 0; column < plan.columns; column += 1) {
                    let longitude = bounds.west + (column + 0.5) / plan.columns * longitudeSpan;
                    longitude = planApi.normalizeLongitude(longitude);
                    const tileBounds = planApi.boundsFromCenter(
                        latitude,
                        longitude,
                        plan.screenWidthMeters * 1.08,
                        plan.screenHeightMeters * 1.16
                    );
                    this.draw(
                        this.featuresForBounds(allFeatures, tileBounds),
                        latitude,
                        longitude,
                        plan.metersPerPixel,
                        false
                    );
                    const rgba = this.context.getImageData(0, 0, 128, 64).data;
                    const tile = packageApi.framebufferFromRgba(rgba);
                    const index = row * plan.columns + column;
                    tiles.set(tile, index * packageApi.TILE_SIZE);
                    onProgress?.(index + 1, plan.tileCount);
                    if ((index & 7) === 7) await new Promise(resolve => requestAnimationFrame(resolve));
                }
            }
            this.draw(allFeatures, center.latitude, center.longitude, plan.metersPerPixel);
            this.ready = true;
            return tiles;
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

        trace(element, latitude, longitude, metersPerPixel) {
            const geometry = element.geometry || [];
            if (geometry.length < 2) return false;
            const context = this.context;
            const points = this.simplify(
                geometry.map(coordinate => this.point(coordinate, latitude, longitude, metersPerPixel)),
                0.75
            );
            context.beginPath();
            points.forEach((point, index) => {
                if (index === 0) context.moveTo(Math.round(point.x), Math.round(point.y));
                else context.lineTo(Math.round(point.x), Math.round(point.y));
            });
            return true;
        }

        stroke(elements, latitude, longitude, metersPerPixel, width, dash) {
            const context = this.context;
            context.strokeStyle = this.dark;
            context.lineWidth = width;
            context.lineCap = "round";
            context.lineJoin = "round";
            context.setLineDash(dash || []);
            for (const element of elements) {
                if (this.trace(element, latitude, longitude, metersPerPixel)) context.stroke();
            }
            context.setLineDash([]);
        }

        fillWater(elements, latitude, longitude, metersPerPixel) {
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
                if (!this.trace(element, latitude, longitude, metersPerPixel)) continue;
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
            return coordinate ? this.point(coordinate, latitude, longitude, metersPerPixel) : null;
        }

        labelText(value, maximumLength) {
            if (!value) return "";
            let text = String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
            text = text
                .replace(/^BOULEVARD\s+/, "BD ")
                .replace(/^AVENUE\s+/, "AV ")
                .replace(/^CHEMIN\s+/, "CH ")
                .replace(/^ROUTE\s+/, "RTE ")
                .replace(/^RUE\s+/, "")
                .replace(/[^A-Z0-9 '\-./]/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            if (text.length > maximumLength) text = text.slice(0, maximumLength).trimEnd();
            return text;
        }

        textWidth(text) {
            return Math.max(0, text.length * 4 - 1);
        }

        drawTinyText(text, x, y) {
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
            let best = null;
            for (let index = 1; index < geometry.length; index += 1) {
                const start = this.point(geometry[index - 1], latitude, longitude, metersPerPixel);
                const end = this.point(geometry[index], latitude, longitude, metersPerPixel);
                const x = (start.x + end.x) / 2;
                const y = (start.y + end.y) / 2;
                if (x < 3 || x > this.canvas.width - 3 || y < 3 || y > this.canvas.height - 3) continue;
                const length = Math.hypot(end.x - start.x, end.y - start.y);
                const centerDistance = Math.hypot(x - this.canvas.width / 2, y - this.canvas.height / 2);
                const score = length - centerDistance * 0.05;
                if (!best || score > best.score) best = { x, y, score };
            }
            return best;
        }

        rectanglesOverlap(first, second) {
            return first.x < second.x + second.width + 1 && first.x + first.width + 1 > second.x &&
                first.y < second.y + second.height + 1 && first.y + first.height + 1 > second.y;
        }

        placeLabels(groups, points, latitude, longitude, metersPerPixel) {
            const maximumLabels = metersPerPixel <= 10 ? 4 : metersPerPixel <= 100 ? 3 : 2;
            const candidatesByName = new Map();
            const addRoads = (elements, priority) => {
                for (const element of elements) {
                    const text = this.labelText(element.tags?.name || element.tags?.ref, 16);
                    if (!text) continue;
                    const anchor = this.roadAnchor(element, latitude, longitude, metersPerPixel);
                    if (!anchor) continue;
                    const candidate = { text, point: anchor, priority, kind: "road" };
                    const previous = candidatesByName.get(text);
                    if (!previous || anchor.score > previous.point.score) candidatesByName.set(text, candidate);
                }
            };

            addRoads(groups.majorRoads, 80);
            if (metersPerPixel <= 100) addRoads(groups.mediumRoads, 60);
            if (metersPerPixel <= 10 && !groups.denseRoadNetwork) addRoads(groups.minorRoads, 40);

            const candidates = Array.from(candidatesByName.values());
            for (const element of points) {
                const tags = element.tags || {};
                const point = this.featurePoint(element, latitude, longitude, metersPerPixel);
                if (!point || point.x < 2 || point.x > this.canvas.width - 2 || point.y < 2 || point.y > this.canvas.height - 2) continue;
                point.score = -Math.hypot(point.x - this.canvas.width / 2, point.y - this.canvas.height / 2);
                if (tags.place) {
                    const priorities = { city: 110, town: 105, village: 100, hamlet: 90 };
                    const text = this.labelText(tags.name, 16);
                    if (text) candidates.push({ text, point, priority: priorities[tags.place] || 85, kind: "place" });
                } else if (tags.amenity && metersPerPixel <= 10) {
                    const labels = { bank: "BANK", post_office: "POST", cafe: "CAFE", townhall: "TOWN", hospital: "HOSP", fuel: "FUEL" };
                    candidates.push({ text: labels[tags.amenity] || "", point, priority: 70, kind: "poi" });
                }
            }

            candidates.sort((first, second) => second.priority - first.priority ||
                (Number(second.point.score) || 0) - (Number(first.point.score) || 0));
            const occupied = [{ x: this.canvas.width / 2 - 5, y: this.canvas.height / 2 - 5, width: 11, height: 11 }];
            let placed = 0;
            for (const candidate of candidates) {
                if (!candidate.text || placed >= maximumLabels) break;
                const width = this.textWidth(candidate.text);
                let x = candidate.kind === "poi" ? Math.round(candidate.point.x + 3) : Math.round(candidate.point.x - width / 2);
                let y = Math.round(candidate.point.y - 3);
                x = Math.max(1, Math.min(this.canvas.width - width - 1, x));
                y = Math.max(1, Math.min(this.canvas.height - 6, y));
                const rectangle = { x: x - 1, y: y - 1, width: width + 2, height: 7 };
                if (occupied.some(other => this.rectanglesOverlap(rectangle, other))) continue;
                this.drawTinyText(candidate.text, x, y);
                if (candidate.kind === "poi") {
                    this.context.fillStyle = this.dark;
                    this.context.fillRect(Math.round(candidate.point.x) - 1, Math.round(candidate.point.y) - 1, 3, 3);
                }
                occupied.push(rectangle);
                placed += 1;
            }
        }

        drawPosition() {
            const context = this.context;
            const centerX = this.canvas.width / 2;
            const centerY = this.canvas.height / 2;
            context.fillStyle = this.light;
            context.fillRect(centerX - 4, centerY - 4, 9, 9);
            context.fillStyle = this.dark;
            context.fillRect(centerX - 3, centerY, 7, 1);
            context.fillRect(centerX, centerY - 3, 1, 7);
            context.strokeStyle = this.dark;
            context.strokeRect(centerX - 2.5, centerY - 2.5, 5, 5);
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

        draw(elements, latitude, longitude, metersPerPixel, showPosition = true) {
            const context = this.context;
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
            const points = [];

            for (const element of elements) {
                const tags = element.tags || {};
                if (element.type === "node" && (tags.place || tags.amenity)) points.push(element);
                else if (tags.natural === "water" || tags.natural === "coastline" || tags.water || tags.landuse === "reservoir") waterAreas.push(element);
                else if (tags.waterway) waterways.push(element);
                else if (tags.railway) railways.push(element);
                else if (/^(track|path|footway|cycleway)$/.test(tags.highway || "")) paths.push(element);
                else if (/^(motorway|trunk|primary)/.test(tags.highway || "")) majorRoads.push(element);
                else if (/^(secondary|tertiary)/.test(tags.highway || "")) mediumRoads.push(element);
                else if (/^(unclassified|residential|living_street)$/.test(tags.highway || "")) minorRoads.push(element);
            }

            const structuralCount = majorRoads.length + mediumRoads.length;
            const denseRoadNetwork = structuralCount > 25 || minorRoads.length > 50;
            const importantPaths = paths.filter(element => {
                const tags = element.tags || {};
                return tags.highway === "track" || Boolean(tags.name || tags.ref);
            });

            this.fillWater(waterAreas, latitude, longitude, metersPerPixel);
            this.stroke(waterways, latitude, longitude, metersPerPixel, 1);
            if (!denseRoadNetwork) {
                this.stroke(railways, latitude, longitude, metersPerPixel, 1, [3, 2]);
                this.stroke(importantPaths, latitude, longitude, metersPerPixel, 1, [2, 3]);
                this.stroke(minorRoads, latitude, longitude, metersPerPixel, 1);
            }
            this.stroke(mediumRoads, latitude, longitude, metersPerPixel, 1);
            this.stroke(majorRoads, latitude, longitude, metersPerPixel, 2);
            this.placeLabels({
                majorRoads,
                mediumRoads,
                minorRoads,
                importantPaths,
                denseRoadNetwork
            }, points, latitude, longitude, metersPerPixel);
            if (showPosition) this.drawPosition();
            this.forceOneBit();
        }

        async render(latitude, longitude, metersPerPixel, generation) {
            try {
                const elements = await this.loadFeatures(latitude, longitude, metersPerPixel);
                if (generation !== this.generation) return;
                this.draw(elements, latitude, longitude, metersPerPixel);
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
    let currentBounds;
    let currentLevelBounds;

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
        const widthKm = canvas.clientWidth * 0.72 * resolution / 1000;
        const heightKm = canvas.clientHeight * 0.64 * resolution / 1000;
        elements.width.value = widthKm.toFixed(widthKm < 10 ? 2 : 1);
        elements.height.value = heightKm.toFixed(heightKm < 10 ? 2 : 1);
    }

    function floorAreaValue(value) {
        const precision = value < 10 ? 100 : 10;
        return Math.max(1, Math.floor(value * precision + 1e-7) / precision);
    }

    function writeAreaValue(input, value) {
        input.value = value.toFixed(value < 10 ? 2 : 1);
    }

    function updatePlan() {
        const center = readCoordinates();
        const fitted = planApi.fitPyramid({
            widthKm: elements.width.value,
            heightKm: elements.height.value
        });
        if (fitted.limited) {
            const widthKm = floorAreaValue(fitted.widthKm);
            const heightKm = floorAreaValue(fitted.heightKm);
            writeAreaValue(elements.width, widthKm);
            writeAreaValue(elements.height, heightKm);
            currentPlan = planApi.calculatePyramid({ widthKm, heightKm });
        } else {
            currentPlan = fitted.plan;
        }
        currentLevelBounds = currentPlan.levels.map(level => planApi.boundsFromCenter(
            center.latitude, center.longitude, level.actualWidthMeters, level.actualHeightMeters
        ));
        const detail = currentPlan.levels[0];
        currentBounds = currentLevelBounds[0];

        const mainResolution = planApi.groundResolution(center.latitude, mainMap.zoom);
        const selectionWidth = Math.min(30000, detail.actualWidthMeters / mainResolution);
        const selectionHeight = Math.min(30000, detail.actualHeightMeters / mainResolution);
        const tileWidth = planApi.TILE_WIDTH * detail.metersPerPixel / mainResolution;
        const tileHeight = planApi.TILE_HEIGHT * detail.metersPerPixel / mainResolution;
        elements.selection.style.width = `${selectionWidth}px`;
        elements.selection.style.height = `${selectionHeight}px`;
        elements.selection.style.backgroundSize = `${Math.max(1, tileWidth)}px ${Math.max(1, tileHeight)}px`;
        elements.selection.classList.toggle("too-large", !currentPlan.fits);
        elements.selectionBadge.textContent = `${formatDistance(detail.actualWidthMeters)} × ${formatDistance(detail.actualHeightMeters)} · ${formatBytes(currentPlan.totalBytes)}`;

        elements.size.textContent = formatBytes(currentPlan.totalBytes);
        elements.tiles.textContent = currentPlan.levels.map(level =>
            `${formatDistance(level.metersPerPixel)}/px: ${level.columns} × ${level.rows}`
        ).join(" · ");
        elements.alignedArea.textContent = `${formatDistance(detail.actualWidthMeters)} × ${formatDistance(detail.actualHeightMeters)}`;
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
        elements.capacityNote.textContent = fitted.limited
            ? translate("gps_map_capacity_limited", Math.round(percentage))
            : currentPlan.fits
            ? translate("gps_map_capacity_ok", Math.round(percentage))
            : translate("gps_map_capacity_over", formatBytes(currentPlan.totalBytes - currentPlan.capacityBytes));
        elements.confirm.disabled = !currentPlan.fits;

        elements.previewScale.textContent = translate(
            "gps_map_preview_scale",
            detail.metersPerPixel,
            formatDistance(detail.screenWidthMeters),
            formatDistance(detail.screenHeightMeters)
        );
        vectorPreview.schedule(center.latitude, center.longitude, detail.metersPerPixel);

        if (!elements.confirmation.hidden) elements.confirmation.hidden = true;
    }

    function fitSelection() {
        updatePlan();
        const center = readCoordinates();
        const zoom = planApi.zoomForBounds(
            center.latitude,
            currentPlan.levels[0].actualWidthMeters,
            currentPlan.levels[0].actualHeightMeters,
            Math.max(120, canvas.clientWidth * 0.72),
            Math.max(120, canvas.clientHeight * 0.64)
        );
        mainMap.setCenter(center.latitude, center.longitude);
        mainMap.setZoom(zoom);
        updatePlan();
    }

    function applyCoordinateInputs() {
        const center = readCoordinates();
        mainMap.setCenter(center.latitude, center.longitude);
        updatePlan();
    }

    [elements.width, elements.height].forEach(input => {
        input.addEventListener("input", updatePlan);
        input.addEventListener("change", fitSelection);
    });
    elements.latitude.addEventListener("change", applyCoordinateInputs);
    elements.longitude.addEventListener("change", applyCoordinateInputs);
    elements.zoomIn.addEventListener("click", () => mainMap.setZoom(mainMap.zoom + 1));
    elements.zoomOut.addEventListener("click", () => mainMap.setZoom(mainMap.zoom - 1));
    elements.fit.addEventListener("click", fitSelection);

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
        }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
    });

    elements.confirm.addEventListener("click", async () => {
        if (!currentPlan?.fits || !window.UVStudioFlash?.installGpsMap) return;
        elements.confirm.disabled = true;
        elements.confirmation.textContent = translate("gps_map_installing");
        elements.confirmation.hidden = false;
        try {
            // requestPort() must run directly from this click. Generating the
            // vector pyramid first would make Chrome discard the user gesture.
            await window.UVStudioFlash.prepareGpsMapInstall();
            const center = readCoordinates();
            const plan = currentPlan;
            const levels = [];
            let completed = 0;
            for (let index = 0; index < plan.levels.length; index += 1) {
                const level = plan.levels[index];
                const bounds = currentLevelBounds[index];
                const tiles = await vectorPreview.buildTileGrid(
                    level, bounds, center, done => {
                        elements.confirmation.textContent = translate(
                            "gps_map_generating", completed + done, plan.totalTileCount
                        );
                    }
                );
                levels.push({ ...level, bounds, tiles });
                completed += level.tileCount;
            }
            const image = packageApi.createPyramid({
                levels,
                latitude: center.latitude,
                longitude: center.longitude
            });
            vectorPreview.schedule(center.latitude, center.longitude, plan.levels[0].metersPerPixel);
            elements.confirmation.textContent = translate("gps_map_installing");
            await window.UVStudioFlash.installGpsMap(image);
            elements.confirmation.textContent = translate("gps_map_installed");
        } catch (error) {
            elements.confirmation.textContent = translate(
                "gps_map_install_error",
                error?.message ?? String(error)
            );
        } finally {
            elements.confirm.disabled = !currentPlan?.fits;
        }
    });

    window.addEventListener("uvstudio:languagechange", updatePlan);
    updatePlan();
    requestAnimationFrame(fitSelection);

    window.UVStudioGPSMapPOC = Object.freeze({
        getPlan: () => currentPlan,
        getBounds: () => currentBounds,
        getTile: () => packageApi.framebufferFromRgba(
            vectorPreview.context.getImageData(0, 0, 128, 64).data
        ),
        fitSelection
    });
})();
