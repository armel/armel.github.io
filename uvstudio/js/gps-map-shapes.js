/* Pure shape work of the GPS Map generator: sorting OpenStreetMap ways, merging
 * buildings into blocks, cleaning the street network, and drawing the vector
 * commands with the very pixels of the radio (GPS Map 1.1). */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.UVStudioGPSMapShapes = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const WIDTH = 128;
    const HEIGHT = 64;
    const POLYGON_POINTS_MAX = 16;
    // Two parts of 16 points, minus the first point each part repeats and the
    // two ends of the edge they share.
    const OUTLINE_POINTS_MAX = 28;

    // ---- Selection of the ways ----

    // Sidewalks and crossings only repeat the street they follow. Underground
    // and indoor corridors have nothing to do on an outdoor map either.
    const CLUTTER_FOOTWAYS = "^(sidewalk|crossing|traffic_island|access_aisle|link)$";
    const clutterFootway = new RegExp(CLUTTER_FOOTWAYS);

    function isClutterPath(tags) {
        if (!tags || !/^(footway|path|cycleway)$/.test(tags.highway || "")) return false;
        if ([tags.footway, tags.path, tags.cycleway].some(value => clutterFootway.test(value || "")))
            return true;
        if (tags.indoor && tags.indoor !== "no") return true;
        return tags.tunnel === "yes" && Number(tags.layer) < 0 && !tags.name;
    }

    // Names that describe a door or a stair instead of a place to go.
    function isUsefulName(name) {
        const text = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        return !/^\s*((issue|sortie) de secours|emergency exit|escaliers?\b|stairs?\b|ascenseur|elevator|couloir|corridor|local (velo|poubelle))/i
            .test(text);
    }

    // ---- Buildings ----

    function dilate(source, width, height, radius, value) {
        const across = source.slice();
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                if (source[y * width + x] !== value) continue;
                const first = Math.max(0, x - radius);
                const last = Math.min(width - 1, x + radius);
                for (let column = first; column <= last; column += 1) across[y * width + column] = value;
            }
        }
        const output = across.slice();
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                if (across[y * width + x] !== value) continue;
                const first = Math.max(0, y - radius);
                const last = Math.min(height - 1, y + radius);
                for (let row = first; row <= last; row += 1) output[row * width + x] = value;
            }
        }
        return output;
    }

    // Even-odd fill of all the edges of one building, courtyards included.
    function fillShape(mask, width, height, rings) {
        const edges = [];
        let top = Infinity;
        let bottom = -Infinity;
        for (const ring of rings) {
            for (let index = 1; index < ring.length; index += 1) {
                const first = ring[index - 1];
                const second = ring[index];
                if (first.y === second.y) continue;
                edges.push(first.y < second.y ? [first, second] : [second, first]);
                top = Math.min(top, first.y, second.y);
                bottom = Math.max(bottom, first.y, second.y);
            }
        }
        for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(height - 1, bottom); y += 1) {
            const hits = [];
            for (const [first, second] of edges) {
                if (first.y > y || second.y <= y) continue;
                hits.push(first.x + (y - first.y) * (second.x - first.x) / (second.y - first.y));
            }
            hits.sort((first, second) => first - second);
            for (let index = 0; index + 1 < hits.length; index += 2) {
                const last = Math.min(width - 1, Math.floor(hits[index + 1]));
                for (let x = Math.max(0, Math.ceil(hits[index])); x <= last; x += 1)
                    mask[y * width + x] = 1;
            }
        }
    }

    // Clear a street and its sidewalks, so two blocks never join across it.
    function cutStreet(mask, width, height, points, reach) {
        for (let index = 1; index < points.length; index += 1) {
            const start = points[index - 1];
            const end = points[index];
            const outside = (first, second, limit) =>
                (first < -reach && second < -reach) || (first > limit + reach && second > limit + reach);
            if (outside(start.x, end.x, width) || outside(start.y, end.y, height)) continue;
            const steps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y)));
            for (let step = 0; step <= steps; step += 1) {
                const x = Math.round(start.x + (end.x - start.x) * step / steps);
                const y = Math.round(start.y + (end.y - start.y) * step / steps);
                if (x < -reach || x > width + reach || y < -reach || y > height + reach) continue;
                for (let row = Math.max(0, y - reach); row <= Math.min(height - 1, y + reach); row += 1)
                    for (let column = Math.max(0, x - reach);
                        column <= Math.min(width - 1, x + reach); column += 1)
                        mask[row * width + column] = 0;
            }
        }
    }

    // Replace every small area of `value` that does not reach the mask border.
    function dropSmallAreas(mask, width, height, value, minimum) {
        const seen = new Uint8Array(mask.length);
        // The cells of a building join by their sides, courtyards also by
        // their corners: the same choice as the outline tracing below.
        const neighbours = value
            ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
            : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (let start = 0; start < mask.length; start += 1) {
            if (seen[start] || mask[start] !== value) continue;
            const cells = [start];
            let open = false;
            seen[start] = 1;
            for (let cursor = 0; cursor < cells.length; cursor += 1) {
                const x = cells[cursor] % width;
                const y = Math.floor(cells[cursor] / width);
                for (const [dx, dy] of neighbours) {
                    if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) {
                        open = true;
                        continue;
                    }
                    const next = (y + dy) * width + x + dx;
                    if (seen[next] || mask[next] !== value) continue;
                    seen[next] = 1;
                    cells.push(next);
                }
            }
            if (!open && cells.length < minimum)
                for (const cell of cells) mask[cell] = 1 - value;
        }
    }

    // Outlines of a width x height mask, on the centre of the border cells.
    // Clockwise around a building (positive area), counterclockwise around a
    // courtyard. `keep` marks where an outline meets the edge of the tile.
    function traceOutlines(inside, width, height) {
        const edges = new Map();
        const vertex = (x, y) => y * (width + 1) + x;
        const add = (x0, y0, x1, y1) => {
            const key = vertex(x0, y0);
            if (!edges.has(key)) edges.set(key, []);
            edges.get(key).push([x1, y1]);
        };
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                if (!inside(x, y)) continue;
                if (!inside(x, y - 1)) add(x, y, x + 1, y);
                if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
                if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
                if (!inside(x - 1, y)) add(x, y + 1, x, y);
            }
        }
        const outlines = [];
        for (const [key, pending] of edges) {
            while (pending.length) {
                const corners = [[key % (width + 1), Math.floor(key / (width + 1))]];
                let current = pending.pop();
                while (current[0] !== corners[0][0] || current[1] !== corners[0][1]) {
                    const previous = corners[corners.length - 1];
                    corners.push(current);
                    const choices = edges.get(vertex(current[0], current[1]));
                    const dx = current[0] - previous[0];
                    const dy = current[1] - previous[1];
                    // Two buildings touching by a corner stay apart: turn
                    // around the same cell.
                    const turn = choices.length > 1 ? Math.max(0, choices.findIndex(next =>
                        dx * (next[1] - current[1]) - dy * (next[0] - current[0]) > 0)) : 0;
                    current = choices.splice(turn, 1)[0];
                }
                outlines.push(corners);
            }
        }
        return outlines.map(corners => {
            let area = 0;
            const points = [];
            corners.forEach((corner, index) => {
                const previous = corners[(index + corners.length - 1) % corners.length];
                const next = corners[(index + 1) % corners.length];
                area += corner[0] * next[1] - next[0] * corner[1];
                const before = [corner[0] - previous[0], corner[1] - previous[1]];
                const after = [next[0] - corner[0], next[1] - corner[1]];
                if (before[0] === after[0] && before[1] === after[1]) return;
                // The building is on the right of the outline: half a cell
                // towards it on both sides of the corner gives its cell.
                const edge = ([x, y], direction) => direction[0]
                    ? y === 0 || y === height : x === 0 || x === width;
                points.push({
                    x: corner[0] - (before[1] + after[1]) / 2 - 0.5,
                    y: corner[1] + (before[0] + after[0]) / 2 - 0.5,
                    keep: edge(corner, before) || edge(corner, after)
                });
            });
            return { area: area / 2, points };
        });
    }

    function segmentDistance(point, start, end) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = dx * dx + dy * dy;
        const position = length ? Math.max(0, Math.min(1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
        return Math.hypot(point.x - start.x - dx * position, point.y - start.y - dy * position);
    }

    function simplifyLine(points, tolerance) {
        const kept = new Set([0, points.length - 1]);
        const pending = [[0, points.length - 1]];
        while (pending.length) {
            const [first, last] = pending.pop();
            let farthest = tolerance;
            let split = -1;
            for (let index = first + 1; index < last; index += 1) {
                const distance = segmentDistance(points[index], points[first], points[last]);
                if (distance > farthest) {
                    farthest = distance;
                    split = index;
                }
            }
            if (split < 0) continue;
            kept.add(split);
            pending.push([first, split], [split, last]);
        }
        return points.filter((point, index) => kept.has(index));
    }

    // Simplify a closed outline. The points on the tile edge stay in place, so
    // both sides of a seam still meet.
    function simplifyOutline(points, tolerance, honourKeep) {
        const anchors = [];
        points.forEach((point, index) => { if (honourKeep && point.keep) anchors.push(index); });
        if (anchors.length < 2) {
            const start = anchors.length ? anchors[0] : 0;
            let opposite = start;
            let farthest = -1;
            points.forEach((point, index) => {
                const distance = Math.hypot(point.x - points[start].x, point.y - points[start].y);
                if (distance > farthest) {
                    farthest = distance;
                    opposite = index;
                }
            });
            anchors.splice(0, anchors.length, Math.min(start, opposite), Math.max(start, opposite));
        }
        const output = [];
        anchors.forEach((anchor, index) => {
            const next = anchors[(index + 1) % anchors.length];
            const run = next > anchor ? points.slice(anchor, next + 1)
                : [...points.slice(anchor), ...points.slice(0, next + 1)];
            output.push(...simplifyLine(run, tolerance).slice(0, -1));
        });
        return output;
    }

    // Whole tile pixels, without repeated or aligned points.
    function roundOutline(points, cells) {
        let output = points.map(point => ({
            x: Math.max(0, Math.min(WIDTH - 1, Math.round(point.x / cells))),
            y: Math.max(0, Math.min(HEIGHT - 1, Math.round(point.y / cells)))
        }));
        for (let changed = true; changed && output.length > 2;) {
            const before = output.length;
            output = output.filter((point, index) => {
                const next = output[(index + 1) % output.length];
                return point.x !== next.x || point.y !== next.y;
            });
            output = output.filter((point, index, all) => {
                if (all.length !== output.length) return true;
                const previous = all[(index + all.length - 1) % all.length];
                const next = all[(index + 1) % all.length];
                return (point.x - previous.x) * (next.y - previous.y) !==
                    (point.y - previous.y) * (next.x - previous.x);
            });
            changed = output.length !== before;
        }
        return output;
    }

    function outlineArea(points) {
        return Math.abs(points.reduce((sum, point, index) => {
            const next = points[(index + 1) % points.length];
            return sum + point.x * next.y - next.x * point.y;
        }, 0)) / 2;
    }

    function fitOutline(points, cells, tolerance, maximum) {
        let output = [];
        for (let step = 0; step < 16; step += 1) {
            output = roundOutline(simplifyOutline(points, tolerance, step < 12), cells);
            if (output.length <= maximum) break;
            tolerance *= 1.35;
        }
        return output.length >= 3 && output.length <= maximum && outlineArea(output) >= 1 ? output : null;
    }

    // An outline of 17 to 28 points takes two polygons that share one edge.
    // Each repeats its first point: the radio leaves the closing edge open.
    function splitOutline(points) {
        if (points.length <= POLYGON_POINTS_MAX) return [points];
        const turn = POLYGON_POINTS_MAX - 2;
        return [
            [points[0], ...points.slice(0, turn + 1)],
            [points[turn], ...points.slice(turn), points[0]]
        ];
    }

    function insideOutline(point, outline) {
        let inside = false;
        outline.forEach((first, index) => {
            const second = outline[(index + 1) % outline.length];
            if ((first.y > point.y) !== (second.y > point.y) &&
                point.x < first.x + (point.y - first.y) * (second.x - first.x) / (second.y - first.y))
                inside = !inside;
        });
        return inside;
    }

    /* Merge the buildings of one tile into blocks.
     * shapes: one list of rings per building, in tile pixels.
     * streets: { points, reach }, reach in metres on each side of the axis.
     * Returns { area, outlines, simple }: the block and its courtyards, and a
     * lighter version for a tile without room for the first one. */
    function mergeBuildings(shapes, streets, options) {
        const cells = Math.max(1, Math.round(options.metersPerPixel));
        const gap = options.gap ?? 5;
        const margin = gap + 4;
        const width = WIDTH * cells + margin * 2;
        const height = HEIGHT * cells + margin * 2;
        const place = point => ({ x: point.x * cells + margin, y: point.y * cells + margin });
        let mask = new Uint8Array(width * height);
        let filled = false;
        for (const rings of shapes) {
            fillShape(mask, width, height, rings.map(ring => ring.map(place)));
            filled = true;
        }
        if (!filled) return [];
        mask = dilate(dilate(mask, width, height, gap, 1), width, height, gap, 0);
        for (const street of streets)
            cutStreet(mask, width, height, street.points.map(place), street.reach);
        dropSmallAreas(mask, width, height, 0, options.minimumCourtyard ?? 400);
        dropSmallAreas(mask, width, height, 1, options.minimumArea ?? 60);

        const innerWidth = WIDTH * cells;
        const innerHeight = HEIGHT * cells;
        const inside = (x, y) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight &&
            mask[(y + margin) * width + x + margin] === 1;
        const outlines = traceOutlines(inside, innerWidth, innerHeight);
        const blocks = outlines.filter(outline => outline.area > 0)
            .map(outline => ({ ...outline, holes: [] }));
        for (const hole of outlines) {
            if (hole.area > 0) continue;
            const owner = blocks.filter(block => insideOutline(
                { x: hole.points[0].x + 0.01, y: hole.points[0].y + 0.02 }, block.points
            )).sort((first, second) => first.area - second.area)[0];
            owner?.holes.push(hole);
        }
        const tolerance = options.tolerance ?? 1.2 * cells;
        const result = [];
        for (const block of blocks) {
            const outer = fitOutline(block.points, cells, tolerance, OUTLINE_POINTS_MAX);
            if (!outer) continue;
            const holes = block.holes.map(hole =>
                fitOutline(hole.points, cells, tolerance, OUTLINE_POINTS_MAX)).filter(Boolean);
            const simple = fitOutline(block.points, cells, tolerance * 2, POLYGON_POINTS_MAX);
            const largeHoles = block.holes.filter(hole => -hole.area >= 400).map(hole =>
                fitOutline(hole.points, cells, tolerance * 2, 8)).filter(Boolean);
            result.push({
                area: outlineArea(outer),
                outlines: [outer, ...holes],
                simple: simple ? [simple, ...largeHoles] : null
            });
        }
        return result;
    }

    // ---- Street network ----

    /* Remove the short dead ends and the isolated bits which only make noise
     * once a level is too coarse to follow them.
     * roads: { element, minor }, element.geometry in degrees.
     * options.areas: the loaded areas. Nothing is known past their edges, so a
     * street that leaves them is never seen as a dead end.
     * Returns the elements to draw, cut where needed. */
    function pruneNetwork(roads, options) {
        const stub = options.stub ?? 10 * options.metersPerPixel;
        const island = options.island ?? 30 * options.metersPerPixel;
        const meters = 111320;
        const cosine = Math.max(0.01, Math.cos((options.latitude || 0) * Math.PI / 180));
        const length = (first, second) => Math.hypot((second.lat - first.lat) * meters,
            (second.lon - first.lon) * meters * cosine);
        const known = point => options.areas.some(area =>
            point.lat < area.north - stub / meters && point.lat > area.south + stub / meters &&
            point.lon > area.west + stub / (meters * cosine) &&
            point.lon < area.east - stub / (meters * cosine));
        const nodeOf = point => `${point.lat},${point.lon}`;

        const degree = new Map();
        for (const { element } of roads) {
            element.geometry.forEach((point, index) => {
                const edges = (index ? 1 : 0) + (index + 1 < element.geometry.length ? 1 : 0);
                const node = nodeOf(point);
                degree.set(node, (degree.get(node) || 0) + edges);
            });
        }
        const runs = [];
        for (const road of roads) {
            const geometry = road.element.geometry;
            let start = 0;
            let total = 0;
            let complete = true;
            for (let index = 1; index < geometry.length; index += 1) {
                total += length(geometry[index - 1], geometry[index]);
                if (!known(geometry[index - 1]) || !known(geometry[index])) complete = false;
                if (index + 1 < geometry.length && degree.get(nodeOf(geometry[index])) === 2) continue;
                runs.push({ road, start, end: index, length: total, complete, alive: true,
                    ends: [geometry[start], geometry[index]],
                    nodes: [nodeOf(geometry[start]), nodeOf(geometry[index])] });
                start = index;
                total = 0;
                complete = true;
            }
        }

        const parent = new Map();
        const find = node => {
            while (parent.get(node) !== node) {
                parent.set(node, parent.get(parent.get(node)));
                node = parent.get(node);
            }
            return node;
        };
        for (const run of runs) for (const node of run.nodes) if (!parent.has(node)) parent.set(node, node);
        for (const run of runs) parent.set(find(run.nodes[0]), find(run.nodes[1]));
        const groups = new Map();
        for (const run of runs) {
            const key = find(run.nodes[0]);
            const group = groups.get(key) || { length: 0, complete: true };
            group.length += run.length;
            group.complete &&= run.complete;
            groups.set(key, group);
        }
        for (const run of runs) {
            const group = groups.get(find(run.nodes[0]));
            if (group.complete && group.length < island) run.alive = false;
        }

        // Removing a dead end can leave another one behind it.
        for (let pass = 0; pass < 3; pass += 1) {
            const at = new Map();
            for (const run of runs) {
                if (!run.alive) continue;
                for (const node of run.nodes) {
                    if (!at.has(node)) at.set(node, []);
                    at.get(node).push(run);
                }
            }
            let removed = false;
            for (const run of runs) {
                if (!run.alive || !run.road.minor) continue;
                const free = run.nodes.findIndex((node, side) =>
                    at.get(node).length === 1 && known(run.ends[side]));
                if (free < 0) continue;
                const chain = [run];
                let total = run.length;
                let node = run.nodes[1 - free];
                while (total <= stub && at.get(node).length === 2) {
                    const next = at.get(node).find(other => !chain.includes(other));
                    if (!next || !next.road.minor) break;
                    chain.push(next);
                    total += next.length;
                    node = next.nodes[0] === node ? next.nodes[1] : next.nodes[0];
                }
                if (total > stub) continue;
                for (const piece of chain) piece.alive = false;
                removed = true;
            }
            if (!removed) break;
        }

        const pieces = new Map();
        for (const run of runs) {
            const list = pieces.get(run.road) || [];
            pieces.set(run.road, list);
            const last = list[list.length - 1];
            if (!run.alive) continue;
            if (last && last.end === run.start) last.end = run.end;
            else list.push({ start: run.start, end: run.end });
        }
        const output = [];
        for (const road of roads) {
            const { element } = road;
            for (const { start, end } of pieces.get(road) || []) {
                output.push(start === 0 && end === element.geometry.length - 1 ? element
                    : { ...element, geometry: element.geometry.slice(start, end + 1) });
            }
        }
        return output;
    }

    // ---- Radio screen ----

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
    // leaf3.c poi_glyphs, bit 0 at the top left: fuel, hospital, parking, post
    // office, cafe, town hall or bank.
    const POI_GLYPHS = Object.freeze([0x0fb, 0x0ba, 0x05b, 0x1d5, 0x1ed, 0x17a]);
    const SCALE_LENGTHS = Object.freeze([10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]);

    // The features of an expanded tile, in the order of its commands.
    function readCommands(commands, dictionary = []) {
        const features = [];
        let cursor = 0;
        const delta = count => {
            let x = commands[cursor++];
            let y = commands[cursor++];
            const points = [{ x, y }];
            for (let index = 1; index < count; index += 1) {
                const token = commands[cursor++];
                if (token === 0xff) {
                    x = commands[cursor++];
                    y = commands[cursor++];
                } else {
                    x += (token >> 4) - 7;
                    y += (token & 15) - 7;
                }
                points.push({ x, y });
            }
            return points;
        };
        const absolute = count => Array.from({ length: count },
            () => ({ x: commands[cursor++], y: commands[cursor++] }));
        while (cursor < commands.length) {
            const opcode = commands[cursor++];
            if (!opcode) break;
            if (opcode <= 6) features.push({ kind: "line", style: opcode, points: absolute(2) });
            else if (opcode === 7) features.push({ kind: "building", points: absolute(commands[cursor++]) });
            else if (opcode <= 13)
                features.push({ kind: "line", style: opcode - 7, points: delta(commands[cursor++]) });
            else if (opcode <= 15) {
                const id = commands[cursor++] | commands[cursor++] << 8;
                const [{ x, y }] = absolute(1);
                features.push({ kind: "label", road: opcode === 14, text: dictionary[id] || "", x, y });
            } else if (opcode === 16)
                features.push({ kind: "building", points: delta(commands[cursor++]) });
            else if (opcode === 17) {
                const type = commands[cursor++];
                features.push({ kind: "poi", type, ...absolute(1)[0] });
            } else if (opcode === 18)
                features.push({ kind: "water", points: absolute(commands[cursor++]) });
            else {
                const [{ x, y }] = absolute(1);
                const length = opcode & 31;
                features.push({ kind: "label", road: opcode < 0xa0, x, y,
                    text: String.fromCharCode(...commands.slice(cursor, cursor + length)) });
                cursor += length;
            }
        }
        return features;
    }

    /* The map screen of GPS Map 1.1 as 128 x 64 values, 1 for a dark pixel.
     * tiles: { commands, left, top }, bottom right first as on the radio; left
     * and top place the tile corner on the screen. shift 1 draws the level at
     * twice its scale. */
    function renderScreen(tiles, options = {}) {
        const { shift = 0, merged = true, metersPerPixel = 0, marker = true, buildings = true,
            network = "C", labels = "A", dictionary = [] } = options;
        const screen = new Uint8Array(WIDTH * HEIGHT);
        const set = (x, y, ink = 1) => {
            if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) screen[y * WIDTH + x] = ink;
        };
        const scale = (value, edge) => shift ? value * 2 + (value === edge ? 1 : 0) : value;
        const line = (start, end, visit) => {
            let { x, y } = start;
            const width = Math.abs(end.x - x);
            const height = Math.abs(end.y - y);
            const stepX = x < end.x ? 1 : -1;
            const stepY = y < end.y ? 1 : -1;
            let error = width - height;
            for (;;) {
                visit(x, y, width >= height);
                if (x === end.x && y === end.y) return;
                const twice = error * 2;
                if (twice >= -height) { error -= height; x += stepX; }
                if (twice <= width) { error += width; y += stepY; }
            }
        };
        const text = (value, x, y) => {
            for (const character of value) {
                (FONT_3X5[character] || FONT_3X5[" "]).forEach((column, index) => {
                    for (let row = 0; row < 5; row += 1) if (column >> row & 1) set(x + index, y + row);
                });
                x += 4;
            }
        };

        for (const tile of tiles) {
            const features = readCommands(tile.commands, dictionary);
            const place = point => ({ x: tile.left + scale(point.x, WIDTH - 1),
                y: tile.top + scale(point.y, HEIGHT - 1) });
            const areas = features.filter(feature => feature.kind === "water" ||
                (feature.kind === "building" && buildings));
            for (const { kind, points } of areas) {
                const water = kind === "water";
                const edges = points.map((point, index) => {
                    const first = place(point);
                    const second = place(points[(index + 1) % points.length]);
                    return first.y <= second.y ? [first, second] : [second, first];
                });
                for (let y = 0; y < HEIGHT; y += 1) {
                    const row = y - tile.top;
                    if (!water && row & 1) continue;
                    const hits = edges.filter(([first, second]) => first.y <= y && second.y > y)
                        .map(([first, second]) => first.x + Math.trunc((y - first.y) *
                            (second.x - first.x) / (second.y - first.y)))
                        .sort((first, second) => first - second);
                    for (let index = 0; index + 1 < hits.length; index += 2) {
                        const end = Math.min(WIDTH, hits[index + 1] + (water ? 1 : 0));
                        for (let x = Math.max(0, hits[index]); x < end; x += 1) {
                            const column = x - tile.left;
                            if (water) {
                                if (((column + row * 2) & 7) === 0) set(x, y);
                            } else if (!(column & 1) && !((column + row) & 2)) {
                                set(x, y, merged ? 1 - screen[y * WIDTH + x] : 1);
                            }
                        }
                    }
                }
            }
            for (const { points } of areas) {
                const open = points[0].x === points[1].x && points[0].y === points[1].y;
                points.forEach((first, index) => {
                    if (open && index === points.length - 1) return;
                    const second = points[(index + 1) % points.length];
                    if (isTileBoundaryEdge(first, second)) return;
                    line(place(first), place(second), (x, y) => set(x, y));
                });
            }

            const lines = features.filter(feature => feature.kind === "line" &&
                !(feature.style === 2 && network !== "C") && !(feature.style === 4 && network === "E"));
            const right = tile.left + (WIDTH << shift);
            const bottom = tile.top + (HEIGHT << shift);
            const brush = (x, y, offset, width, flat, ink) => {
                for (let index = offset; index < offset + width; index += 1) {
                    const column = flat ? x : x + index;
                    const row = flat ? y + index : y;
                    // The light border stops at the edge of its tile.
                    if (ink || (column >= tile.left && column < right && row >= tile.top && row < bottom))
                        set(column, row, ink);
                }
            };
            const walk = (feature, visit) => {
                for (let index = 1; index < feature.points.length; index += 1)
                    line(place(feature.points[index - 1]), place(feature.points[index]), visit);
            };
            const widthOf = style => style > 4 ? style - 3 : 1;
            for (const feature of lines) {
                const width = widthOf(feature.style) + 2;
                walk(feature, (x, y, flat) => brush(x, y, -(width >> 1), width, flat, 0));
            }
            for (const feature of lines) {
                const { style } = feature;
                const width = widthOf(style);
                const period = style === 2 ? 5 : style === 1 ? 8 : 4;
                let phase = 0;
                for (let index = 1; index < feature.points.length; index += 1) {
                    const end = place(feature.points[index]);
                    line(place(feature.points[index - 1]), end, (x, y, flat) => {
                        if (style >= 4) brush(x, y, -(width >> 1), width, flat, 1);
                        else if (style === 1) brush(x, y, [0, -1, 0, 1][phase >> 1], 1, flat, 1);
                        else if (style === 3 && !phase) brush(x, y, -1, 3, flat, 1);
                        else if (style === 3 || phase < 2) set(x, y);
                        if (x !== end.x || y !== end.y) phase = (phase + 1) % period;
                    });
                }
            }

            for (const feature of features) {
                if (feature.kind === "poi") {
                    if (labels === "R" || labels === "-") continue;
                    const x = tile.left + (feature.x << shift);
                    const y = tile.top + (feature.y << shift);
                    for (let row = -3; row <= 3; row += 1) {
                        for (let column = -3; column <= 3; column += 1) {
                            const ring = Math.max(Math.abs(row), Math.abs(column));
                            const glyph = POI_GLYPHS[feature.type - 1] || 0;
                            set(x + column, y + row, ring === 2 ||
                                (ring < 2 && glyph >> ((row + 1) * 3 + column + 1) & 1) ? 1 : 0);
                        }
                    }
                } else if (feature.kind === "label") {
                    if (labels === "-" || (labels === "V" && feature.road) ||
                        (labels === "R" && !feature.road)) continue;
                    const width = feature.text.length * 4;
                    const x = tile.left + (shift ? feature.x * 2 + (width >> 1) : feature.x);
                    const y = tile.top + (shift ? feature.y * 2 + 2 : feature.y);
                    // Whole names only, clear of the scale bar and the marker.
                    if (x < 1 || x + width > 127 || y < 1 || y > 58 || (y > 50 && x < 55) ||
                        (x <= 68 && x + width >= 62 && y >= 24 && y <= 36)) continue;
                    for (let row = y - 1; row <= y + 5; row += 1)
                        for (let column = x - 1; column < x + width; column += 1) set(column, row, 0);
                    text(feature.text, x, y);
                }
            }
        }

        if (metersPerPixel) {
            const length = SCALE_LENGTHS.filter(value =>
                Math.floor((value << shift) / metersPerPixel) <= 32).pop() || SCALE_LENGTHS[0];
            const end = 2 + Math.floor((length << shift) / metersPerPixel);
            const label = length >= 1000 ? `${length / 1000}KM` : `${length}M`;
            for (let y = 56; y < HEIGHT; y += 1)
                for (let x = 0; x <= end + 3 + label.length * 4; x += 1) set(x, y, 0);
            for (let x = 2; x <= end; x += 1) set(x, 61);
            for (let y = 58; y <= 61; y += 1) { set(2, y); set(end, y); }
            text(label, end + 3, 57);
        }
        if (marker) {
            for (let y = -4; y <= 4; y += 1) {
                for (let x = -4; x <= 4; x += 1) {
                    const distance = x * x + y * y;
                    if (distance <= 17)
                        set(WIDTH / 2 + x, HEIGHT / 2 + y,
                            distance <= 1 || (distance >= 7 && distance <= 11) ? 1 : 0);
                }
            }
        }
        return screen;
    }

    // Clipping an area to its tile leaves edges along the tile border which
    // are not part of the real feature.
    function isTileBoundaryEdge(first, second) {
        return (first.x === 0 && second.x === 0) ||
            (first.x === WIDTH - 1 && second.x === WIDTH - 1) ||
            (first.y === 0 && second.y === 0) ||
            (first.y === HEIGHT - 1 && second.y === HEIGHT - 1);
    }

    // The radio also shows a level at twice its scale when that fills a gap:
    // same rule as gpsmap_load_map() in the firmware (leaf5.c).
    function magnifies(resolutions, index) {
        return resolutions[index] >= (index ? resolutions[index - 1] * 3 : 2);
    }

    return Object.freeze({
        CLUTTER_FOOTWAYS, FONT_3X5, OUTLINE_POINTS_MAX, POI_GLYPHS, isClutterPath,
        isTileBoundaryEdge, isUsefulName, magnifies, mergeBuildings, pruneNetwork, readCommands,
        renderScreen, simplifyLine, splitOutline
    });
});
