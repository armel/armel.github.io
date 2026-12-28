/* Binary format shared by UVStudio and the Fusion GPS Map overlay. */
;(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.UVStudioGPSMapPackage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const MAGIC = 0x504d5655;
    const VERSION = 13;
    const FLAGS_COMMITTED = 1;
    // The buildings are merged blocks: a polygon inside another one is a
    // courtyard. GPS Map 1.0 ignores the flag and still opens the map.
    const FLAGS_MERGED_BUILDINGS = 2;
    const FORMAT_VECTOR_COMMANDS = 2;
    const HEADER_SIZE = 262;
    const SECTOR_SIZE = 0x1000;
    const MAP_BASE = 0x160000;
    const MAP_CAPACITY = 0x0a0000;
    const TILE_OFFSET = SECTOR_SIZE;
    const TILE_SIZE = 128 * 8;
    const VECTOR_TILE_MAX = 480;
    const PAGE_SIZE = 128;
    const PAGES_PER_TILE = 8;
    const COMPRESSION_VECTOR_COMMANDS = 4;
    const VECTOR_OPCODE_BUILDING = 7;
    const VECTOR_OPCODE_POLYLINE_BASE = 8;
    const VECTOR_OPCODE_POLYLINE_LAST = 13;
    const VECTOR_POLYLINE_POINTS_MAX = 12;
    const VECTOR_POLYLINE_ESCAPE = 0xff;
    const VECTOR_LABEL_ROAD_BASE = 0x80;
    const VECTOR_LABEL_PLACE_BASE = 0xa0;
    const VECTOR_LABEL_LENGTH_MAX = 16;
    const VECTOR_OPCODE_LABEL_ROAD_REF = 14;
    const VECTOR_OPCODE_LABEL_PLACE_REF = 15;
    const VECTOR_OPCODE_BUILDING_DELTA = 16;
    const VECTOR_OPCODE_POI = 17;
    const VECTOR_OPCODE_WATER_AREA = 18;
    const VECTOR_POI_TYPE_MAX = 6;
    const PAGE_DESCRIPTOR_RAW = 0x80;
    const PAGE_DESCRIPTOR_BIT_RUN_BASE = 0x80;
    const HEADER_CRC_OFFSET = 40;
    const LEVELS_OFFSET = 80;
    const LEVEL_RECORD_SIZE = 32;
    const MAX_LEVELS = 5;
    const HUFFMAN_OFFSET = 240;
    const OPCODE_SYMBOLS = 20;
    const POINT_COUNT_MIN = 2;
    const POINT_COUNT_MAX = 16;
    const POINT_COUNT_SYMBOLS = POINT_COUNT_MAX - POINT_COUNT_MIN + 1;
    const OPCODE_LENGTH_BYTES = 10;
    const POINT_COUNT_LENGTH_BYTES = 8;
    const DICTIONARY_ID_BITS_OFFSET = HUFFMAN_OFFSET + OPCODE_LENGTH_BYTES +
        POINT_COUNT_LENGTH_BYTES;
    const CHARACTER_CODEC_OFFSET = DICTIONARY_ID_BITS_OFFSET + 1;
    const DICTIONARY_COUNT_OFFSET = CHARACTER_CODEC_OFFSET + 1;
    const CHARACTER_CODEC_6BIT = 1;
    const PACKED_CHARACTER_ALPHABET = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'-./";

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

    function packBitsEncode(source) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        const output = [];
        let offset = 0;
        while (offset < bytes.length) {
            let run = 1;
            while (offset + run < bytes.length && bytes[offset + run] === bytes[offset] && run < 128) {
                run += 1;
            }
            if (run >= 3) {
                output.push(257 - run, bytes[offset]);
                offset += run;
                continue;
            }
            const start = offset;
            offset += run;
            while (offset < bytes.length && offset - start < 128) {
                run = 1;
                while (offset + run < bytes.length && bytes[offset + run] === bytes[offset] && run < 128) {
                    run += 1;
                }
                if (run >= 3 || offset - start + run > 128) break;
                offset += run;
            }
            output.push(offset - start - 1);
            for (let index = start; index < offset; index += 1) output.push(bytes[index]);
        }
        return Uint8Array.from(output);
    }

    function packBitsDecode(source, expectedLength = PAGE_SIZE) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        const output = new Uint8Array(expectedLength);
        let input = 0;
        let cursor = 0;
        while (input < bytes.length && cursor < output.length) {
            const control = bytes[input++];
            if (control <= 127) {
                const count = control + 1;
                if (input + count > bytes.length || cursor + count > output.length) {
                    throw new Error("Invalid GPS map PackBits literal.");
                }
                output.set(bytes.subarray(input, input + count), cursor);
                input += count;
                cursor += count;
            } else if (control >= 129) {
                const count = 257 - control;
                if (input >= bytes.length || cursor + count > output.length) {
                    throw new Error("Invalid GPS map PackBits run.");
                }
                output.fill(bytes[input++], cursor, cursor + count);
                cursor += count;
            } else {
                throw new Error("Invalid GPS map PackBits control byte.");
            }
        }
        if (input !== bytes.length || cursor !== output.length) {
            throw new Error("Incomplete GPS map PackBits page.");
        }
        return output;
    }

    function appendVarUint(output, value) {
        let remaining = value >>> 0;
        do {
            let byte = remaining & 0x7f;
            remaining >>>= 7;
            if (remaining) byte |= 0x80;
            output.push(byte);
        } while (remaining);
    }

    // Encode the 128 x 8 page as runs of monochrome pixels in display-row
    // order. This complements byte-oriented PackBits: diagonal roads and text
    // often contain few pixel transitions even when adjacent ST7565 column
    // bytes are all different.
    function bitRunEncode(source) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        if (bytes.length !== PAGE_SIZE) throw new Error("GPS map bit-run page must contain 128 bytes.");
        const first = bytes[0] & 1;
        const output = [first];
        let current = first;
        let run = 0;
        for (let row = 0; row < 8; row += 1) {
            const mask = 1 << row;
            for (let column = 0; column < PAGE_SIZE; column += 1) {
                const pixel = (bytes[column] & mask) !== 0 ? 1 : 0;
                if (pixel !== current) {
                    appendVarUint(output, run);
                    current = pixel;
                    run = 1;
                } else {
                    run += 1;
                }
            }
        }
        appendVarUint(output, run);
        return Uint8Array.from(output);
    }

    function bitRunDecode(source) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        if (bytes.length < 2 || bytes[0] > 1) throw new Error("Invalid GPS map bit-run page.");
        const output = new Uint8Array(PAGE_SIZE);
        let input = 1;
        let pixel = 0;
        let value = bytes[0];
        while (input < bytes.length && pixel < PAGE_SIZE * 8) {
            let run = 0;
            let shift = 0;
            let byte;
            do {
                if (input >= bytes.length || shift > 14) {
                    throw new Error("Invalid GPS map bit-run length.");
                }
                byte = bytes[input++];
                run |= (byte & 0x7f) << shift;
                shift += 7;
            } while (byte & 0x80);
            if (!run || pixel + run > PAGE_SIZE * 8) {
                throw new Error("Invalid GPS map bit-run length.");
            }
            if (value) {
                const end = pixel + run;
                while (pixel < end) {
                    const row = pixel >> 7;
                    const column = pixel & 0x7f;
                    const count = Math.min(end - pixel, PAGE_SIZE - column);
                    for (let offset = 0; offset < count; offset += 1) {
                        output[column + offset] |= 1 << row;
                    }
                    pixel += count;
                }
            } else {
                pixel += run;
            }
            value ^= 1;
        }
        if (input !== bytes.length || pixel !== PAGE_SIZE * 8) {
            throw new Error("Incomplete GPS map bit-run page.");
        }
        return output;
    }

    function pageStoredSize(descriptor) {
        if (descriptor === 0) return 0;
        if (descriptor === PAGE_DESCRIPTOR_RAW) return PAGE_SIZE;
        if (descriptor > PAGE_DESCRIPTOR_RAW) return descriptor - PAGE_DESCRIPTOR_BIT_RUN_BASE;
        return descriptor;
    }

    function compressTile(tile) {
        const bytes = tile instanceof Uint8Array ? tile : new Uint8Array(tile || []);
        if (bytes.length !== TILE_SIZE) throw new Error("GPS map tile must contain 1024 bytes.");
        const descriptors = new Uint8Array(PAGES_PER_TILE);
        const pages = [];
        let size = PAGES_PER_TILE;
        for (let page = 0; page < PAGES_PER_TILE; page += 1) {
            const raw = bytes.subarray(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
            if (raw.every(value => value === 0)) {
                descriptors[page] = 0;
                pages.push(null);
                continue;
            }
            const packed = packBitsEncode(raw);
            const bitRuns = bitRunEncode(raw);
            let stored = raw;
            let descriptor = PAGE_DESCRIPTOR_RAW;
            if (packed.length < stored.length) {
                stored = packed;
                descriptor = packed.length;
            }
            if (bitRuns.length < stored.length && bitRuns.length < PAGE_SIZE) {
                stored = bitRuns;
                descriptor = PAGE_DESCRIPTOR_BIT_RUN_BASE + bitRuns.length;
            }
            descriptors[page] = descriptor;
            pages.push(stored);
            size += stored.length;
        }
        const block = new Uint8Array(size);
        block.set(descriptors);
        let cursor = PAGES_PER_TILE;
        for (const page of pages) {
            if (!page) continue;
            block.set(page, cursor);
            cursor += page.length;
        }
        return block;
    }

    function decompressTile(block) {
        const bytes = block instanceof Uint8Array ? block : new Uint8Array(block || []);
        if (bytes.length < PAGES_PER_TILE) throw new Error("GPS map tile block is incomplete.");
        const tile = new Uint8Array(TILE_SIZE);
        let cursor = PAGES_PER_TILE;
        for (let page = 0; page < PAGES_PER_TILE; page += 1) {
            const descriptor = bytes[page];
            const length = pageStoredSize(descriptor);
            if (cursor + length > bytes.length) throw new Error("GPS map tile page is incomplete.");
            if (descriptor === PAGE_DESCRIPTOR_RAW) {
                tile.set(bytes.subarray(cursor, cursor + PAGE_SIZE), page * PAGE_SIZE);
            } else if (descriptor > PAGE_DESCRIPTOR_RAW) {
                tile.set(bitRunDecode(bytes.subarray(cursor, cursor + length)), page * PAGE_SIZE);
            } else if (descriptor > 0) {
                tile.set(packBitsDecode(bytes.subarray(cursor, cursor + length)), page * PAGE_SIZE);
            }
            cursor += length;
        }
        if (cursor !== bytes.length) throw new Error("GPS map tile block has trailing bytes.");
        return tile;
    }

    function createLevelBlob(level, packed) {
        level.compression = COMPRESSION_VECTOR_COMMANDS;
        const count = level.columns * level.rows;
        const blocks = level.tiles.map(tile => {
            const block = encodeBitPackedTile(tile, packed.dictionaryCount, packed.codebooks);
            if (block.bits > 0xffff) throw new Error("GPS map packed tile is too large.");
            const decoded = decodeBitPackedTile(block.data, block.bits,
                packed.dictionaryCount, packed.codebooks);
            if (decoded.length !== tile.length || decoded.some((value, index) => value !== tile[index]))
                throw new Error("GPS map packed tile failed its lossless verification.");
            return block;
        });
        level.packedTileBits = blocks.map(block => block.bits);
        const directorySize = level.rows * 4 + count * 2;
        let size = directorySize;
        for (const block of blocks) size += block.data.length;
        const blob = new Uint8Array(size);
        const view = new DataView(blob.buffer);
        let cursor = directorySize;
        for (let index = 0; index < count; index += 1) {
            if (index % level.columns === 0)
                view.setUint32(Math.floor(index / level.columns) * 4, cursor, true);
            view.setUint16(level.rows * 4 + index * 2, blocks[index].bits, true);
            blob.set(blocks[index].data, cursor);
            cursor += blocks[index].data.length;
        }
        return blob;
    }

    function validVectorTile(source) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        if (!bytes.length || bytes.length > VECTOR_TILE_MAX) return false;
        let cursor = 0;
        let buildingsAllowed = true;
        while (cursor < bytes.length) {
            const opcode = bytes[cursor++];
            if (opcode === 0) return cursor === bytes.length;
            if (opcode >= 1 && opcode <= 6) {
                buildingsAllowed = false;
                if (cursor + 4 > bytes.length) return false;
                cursor += 4;
                continue;
            }
            if (opcode === VECTOR_OPCODE_BUILDING) {
                if (!buildingsAllowed || cursor >= bytes.length) return false;
                const count = bytes[cursor++];
                if (count < 3 || count > 16 || cursor + count * 2 > bytes.length) return false;
                for (let index = 0; index < count; index += 1) {
                    if (bytes[cursor] > 127 || bytes[cursor + 1] > 63) return false;
                    cursor += 2;
                }
                continue;
            }
            if (opcode === VECTOR_OPCODE_BUILDING_DELTA) {
                if (!buildingsAllowed || cursor + 3 > bytes.length) return false;
                const count = bytes[cursor++];
                let x = bytes[cursor++];
                let y = bytes[cursor++];
                if (count < 3 || count > 16 || x > 127 || y > 63) return false;
                for (let index = 1; index < count; index += 1) {
                    if (cursor >= bytes.length) return false;
                    const delta = bytes[cursor++];
                    if (delta === VECTOR_POLYLINE_ESCAPE) {
                        if (cursor + 2 > bytes.length) return false;
                        x = bytes[cursor++];
                        y = bytes[cursor++];
                    } else {
                        const encodedX = delta >> 4;
                        const encodedY = delta & 0x0f;
                        if (encodedX > 14 || encodedY > 14) return false;
                        x += encodedX - 7;
                        y += encodedY - 7;
                    }
                    if (x < 0 || x > 127 || y < 0 || y > 63) return false;
                }
                continue;
            }
            if (opcode === VECTOR_OPCODE_WATER_AREA) {
                if (!buildingsAllowed || cursor >= bytes.length) return false;
                const count = bytes[cursor++];
                if (count < 3 || count > 16 || cursor + count * 2 > bytes.length) return false;
                for (let index = 0; index < count; index += 1) {
                    if (bytes[cursor] > 127 || bytes[cursor + 1] > 63) return false;
                    cursor += 2;
                }
                continue;
            }
            if (opcode >= VECTOR_OPCODE_POLYLINE_BASE &&
                opcode <= VECTOR_OPCODE_POLYLINE_LAST) {
                buildingsAllowed = false;
                if (cursor + 3 > bytes.length) return false;
                const count = bytes[cursor++];
                let x = bytes[cursor++];
                let y = bytes[cursor++];
                if (count < 2 || count > VECTOR_POLYLINE_POINTS_MAX || x > 127 || y > 63)
                    return false;
                for (let index = 1; index < count; index += 1) {
                    if (cursor >= bytes.length) return false;
                    const delta = bytes[cursor++];
                    if (delta === VECTOR_POLYLINE_ESCAPE) {
                        if (cursor + 2 > bytes.length) return false;
                        x = bytes[cursor++];
                        y = bytes[cursor++];
                    } else {
                        const encodedX = delta >> 4;
                        const encodedY = delta & 0x0f;
                        if (encodedX > 14 || encodedY > 14) return false;
                        x += encodedX - 7;
                        y += encodedY - 7;
                    }
                    if (x < 0 || x > 127 || y < 0 || y > 63) return false;
                }
                continue;
            }
            if (opcode === VECTOR_OPCODE_POI) {
                buildingsAllowed = false;
                if (cursor + 3 > bytes.length || bytes[cursor] < 1 ||
                    bytes[cursor] > VECTOR_POI_TYPE_MAX || bytes[cursor + 1] > 127 ||
                    bytes[cursor + 2] > 63) return false;
                cursor += 3;
                continue;
            }
            if (opcode === VECTOR_OPCODE_LABEL_ROAD_REF ||
                opcode === VECTOR_OPCODE_LABEL_PLACE_REF) {
                buildingsAllowed = false;
                if (cursor + 4 > bytes.length || bytes[cursor + 2] > 127 ||
                    bytes[cursor + 3] > 63) return false;
                cursor += 4;
                continue;
            }
            buildingsAllowed = false;
            const length = opcode >= VECTOR_LABEL_ROAD_BASE + 1 &&
                opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX
                ? opcode - VECTOR_LABEL_ROAD_BASE
                : opcode >= VECTOR_LABEL_PLACE_BASE + 1 &&
                    opcode <= VECTOR_LABEL_PLACE_BASE + VECTOR_LABEL_LENGTH_MAX
                    ? opcode - VECTOR_LABEL_PLACE_BASE : 0;
            if (!length || cursor + 2 + length > bytes.length) return false;
            cursor += 2;
            for (let index = 0; index < length; index += 1) {
                const character = bytes[cursor++];
                if (!PACKED_CHARACTER_ALPHABET.includes(String.fromCharCode(character))) return false;
            }
        }
        return false;
    }

    function shortPolylineDelta(start, end) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        return dx >= -7 && dx <= 7 && dy >= -7 && dy <= 7;
    }

    // Stored size of one chain: the relative command, or one absolute segment
    // command per edge when that is not larger (the overlay accepts both).
    function polylineSize(points) {
        if (!points || points.length < 2) return 0;
        let compact = 4;
        for (let index = 1; index < points.length; index += 1) {
            compact += shortPolylineDelta(points[index - 1], points[index]) ? 1 : 3;
        }
        return Math.min(compact, (points.length - 1) * 5);
    }

    function appendPolyline(output, points, style) {
        if (!points || points.length < 2) return;
        let compact = 4;
        for (let index = 1; index < points.length; index += 1) {
            compact += shortPolylineDelta(points[index - 1], points[index]) ? 1 : 3;
        }
        if (compact >= (points.length - 1) * 5) {
            for (let index = 1; index < points.length; index += 1) {
                const start = points[index - 1];
                const end = points[index];
                output.push(style + 1, start.x, start.y, end.x, end.y);
            }
            return;
        }
        output.push(VECTOR_OPCODE_POLYLINE_BASE + style, points.length, points[0].x, points[0].y);
        for (let index = 1; index < points.length; index += 1) {
            const point = points[index];
            const previous = points[index - 1];
            if (shortPolylineDelta(previous, point)) {
                output.push((point.x - previous.x + 7) * 16 + point.y - previous.y + 7);
            } else {
                output.push(VECTOR_POLYLINE_ESCAPE, point.x, point.y);
            }
        }
    }

    // OSM ways are short and the tile clip cuts them again, so most of a
    // tile's network arrives as separate two-point pieces. Join every piece of
    // one line style that starts where another ends into the fewest chains.
    // Each edge keeps its stored direction and identical edges are drawn once,
    // so the overlay's Bresenham pass sets exactly the same pixels.
    function stitchPolylines(lines, maximumPoints = VECTOR_POLYLINE_POINTS_MAX) {
        const vertexKey = point => point.x * 64 + point.y;
        const outgoing = new Map();
        const balance = new Map();
        const seen = new Set();
        for (const line of lines || []) {
            for (let index = 1; index < line.length; index += 1) {
                const from = vertexKey(line[index - 1]);
                const to = vertexKey(line[index]);
                if (from === to || seen.has(from * 8192 + to)) continue;
                seen.add(from * 8192 + to);
                if (!outgoing.has(from)) outgoing.set(from, []);
                outgoing.get(from).push(to);
                balance.set(from, (balance.get(from) || 0) + 1);
                balance.set(to, (balance.get(to) || 0) - 1);
            }
        }
        const used = new Map();
        const pending = vertex => (used.get(vertex) || 0) < (outgoing.get(vertex)?.length || 0);
        const point = vertex => ({ x: Math.floor(vertex / 64), y: vertex % 64 });
        const chains = [];
        const walk = start => {
            let vertex = start;
            while (pending(vertex)) {
                const chain = [point(vertex)];
                while (chain.length < maximumPoints && pending(vertex)) {
                    const index = used.get(vertex) || 0;
                    const next = outgoing.get(vertex)[index];
                    used.set(vertex, index + 1);
                    balance.set(vertex, balance.get(vertex) - 1);
                    balance.set(next, balance.get(next) + 1);
                    vertex = next;
                    chain.push(point(vertex));
                }
                chains.push(chain);
            }
        };
        // Open trails must start where more edges leave than arrive; whatever
        // remains afterwards is made of closed loops.
        for (const vertex of outgoing.keys()) {
            while (balance.get(vertex) > 0) walk(vertex);
        }
        for (const vertex of outgoing.keys()) walk(vertex);
        return chains;
    }

    function walkVectorTile(source, visitor) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        let cursor = 0;
        while (cursor < bytes.length) {
            const start = cursor;
            const opcode = bytes[cursor++];
            if (opcode === 0) {
                visitor({ opcode, start, end: cursor });
                return;
            }
            if (opcode >= 1 && opcode <= 6) cursor += 4;
            else if (opcode === VECTOR_OPCODE_BUILDING || opcode === VECTOR_OPCODE_WATER_AREA) {
                const count = bytes[cursor++];
                cursor += count * 2;
            } else if (opcode === VECTOR_OPCODE_BUILDING_DELTA ||
                (opcode >= VECTOR_OPCODE_POLYLINE_BASE && opcode <= VECTOR_OPCODE_POLYLINE_LAST)) {
                const count = bytes[cursor++];
                cursor += 2;
                for (let index = 1; index < count; index += 1) {
                    const delta = bytes[cursor++];
                    if (delta === VECTOR_POLYLINE_ESCAPE) cursor += 2;
                }
            } else if (opcode === VECTOR_OPCODE_POI) cursor += 3;
            else if (opcode === VECTOR_OPCODE_LABEL_ROAD_REF ||
                opcode === VECTOR_OPCODE_LABEL_PLACE_REF) cursor += 4;
            else {
                const road = opcode >= VECTOR_LABEL_ROAD_BASE + 1 &&
                    opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX;
                const place = opcode >= VECTOR_LABEL_PLACE_BASE + 1 &&
                    opcode <= VECTOR_LABEL_PLACE_BASE + VECTOR_LABEL_LENGTH_MAX;
                const length = road ? opcode - VECTOR_LABEL_ROAD_BASE :
                    place ? opcode - VECTOR_LABEL_PLACE_BASE : 0;
                cursor += 2 + length;
            }
            visitor({ opcode, start, end: cursor });
        }
    }

    function dictionaryIdBits(count) {
        return Math.max(1, Math.ceil(Math.log2(Math.max(2, Number(count) || 0))));
    }

    function packedCharacterCode(character) {
        const code = PACKED_CHARACTER_ALPHABET.indexOf(character);
        if (code < 0) throw new Error(`Unsupported GPS map label character: ${character}`);
        return code;
    }

    function packedCharacter(code) {
        if (!Number.isInteger(code) || code < 0 || code >= PACKED_CHARACTER_ALPHABET.length)
            throw new Error("Invalid GPS map packed label character.");
        return PACKED_CHARACTER_ALPHABET[code];
    }

    function writeSixBit(bytes, bitOffset, value) {
        for (let bit = 0; bit < 6; bit += 1) {
            if (value & (1 << bit)) bytes[(bitOffset + bit) >> 3] |=
                1 << ((bitOffset + bit) & 7);
        }
    }

    function readSixBit(bytes, bitOffset) {
        let value = 0;
        for (let bit = 0; bit < 6; bit += 1)
            value |= ((bytes[(bitOffset + bit) >> 3] >> ((bitOffset + bit) & 7)) & 1) << bit;
        return value;
    }

    function buildLabelDictionary(levels) {
        const counts = new Map();
        for (const level of levels) {
            for (const tile of level.tiles) {
                walkVectorTile(tile, command => {
                    const road = command.opcode >= VECTOR_LABEL_ROAD_BASE + 1 &&
                        command.opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX;
                    const place = command.opcode >= VECTOR_LABEL_PLACE_BASE + 1 &&
                        command.opcode <= VECTOR_LABEL_PLACE_BASE + VECTOR_LABEL_LENGTH_MAX;
                    if (!road && !place) return;
                    const length = command.opcode - (road ? VECTOR_LABEL_ROAD_BASE : VECTOR_LABEL_PLACE_BASE);
                    let text = "";
                    for (let index = command.end - length; index < command.end; index += 1)
                        text += String.fromCharCode(tile[index]);
                    counts.set(text, (counts.get(text) || 0) + 1);
                });
            }
        }
        const source = Array.from(counts, ([text, count]) => ({ text, count }));
        let best = { entries: [], gain: 0 };
        for (let bits = 1; bits <= 16; bits += 1) {
            const candidates = source.map(candidate => ({
                ...candidate,
                // Coordinates and the Huffman opcode are common to both forms.
                // Inline adds a four-bit length and six bits per character;
                // a reference adds only the exact-width dictionary id.
                gain: candidate.count * (4 + candidate.text.length * 6 - bits) -
                    (16 + candidate.text.length * 6)
            })).filter(candidate => candidate.gain > 0)
                .sort((first, second) => second.gain - first.gain ||
                    second.count - first.count || first.text.localeCompare(second.text));
            const entries = [];
            let characters = 0;
            const maximum = Math.min(0xffff, 2 ** bits);
            for (const candidate of candidates) {
                const nextCharacters = characters + candidate.text.length;
                const nextSize = 2 + (entries.length + 2) * 2 +
                    Math.ceil(nextCharacters * 6 / 8);
                if (entries.length >= maximum || nextCharacters > 0xffff || nextSize > 0xffff)
                    continue;
                entries.push(candidate.text);
                characters = nextCharacters;
            }
            if (!entries.length) continue;
            const actualBits = dictionaryIdBits(entries.length);
            const gain = entries.reduce((sum, text) => sum +
                counts.get(text) * (4 + text.length * 6 - actualBits) -
                (16 + text.length * 6), -32);
            if (gain > best.gain) best = { entries, gain };
        }
        const entries = best.entries;
        if (!entries.length || best.gain <= 0)
            return { bytes: new Uint8Array(), ids: new Map(), entries: [] };

        const characterCount = entries.reduce((sum, text) => sum + text.length, 0);
        const textOffset = 2 + (entries.length + 1) * 2;
        const bytes = new Uint8Array(textOffset + Math.ceil(characterCount * 6 / 8));
        const view = new DataView(bytes.buffer);
        view.setUint16(0, entries.length, true);
        let offset = 0;
        entries.forEach((text, index) => {
            view.setUint16(2 + index * 2, offset, true);
            for (const character of text) {
                writeSixBit(bytes, textOffset * 8 + offset * 6, packedCharacterCode(character));
                offset += 1;
            }
        });
        view.setUint16(2 + entries.length * 2, offset, true);
        return { bytes, ids: new Map(entries.map((text, index) => [text, index])), entries };
    }

    function referenceTileLabels(tile, dictionary) {
        if (!dictionary.ids.size) return tile;
        const output = [];
        walkVectorTile(tile, command => {
            const road = command.opcode >= VECTOR_LABEL_ROAD_BASE + 1 &&
                command.opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX;
            const place = command.opcode >= VECTOR_LABEL_PLACE_BASE + 1 &&
                command.opcode <= VECTOR_LABEL_PLACE_BASE + VECTOR_LABEL_LENGTH_MAX;
            if (!road && !place) {
                for (let index = command.start; index < command.end; index += 1)
                    output.push(tile[index]);
                return;
            }
            const length = command.opcode - (road ? VECTOR_LABEL_ROAD_BASE : VECTOR_LABEL_PLACE_BASE);
            let text = "";
            for (let index = command.end - length; index < command.end; index += 1)
                text += String.fromCharCode(tile[index]);
            const id = dictionary.ids.get(text);
            if (id == null) {
                for (let index = command.start; index < command.end; index += 1)
                    output.push(tile[index]);
                return;
            }
            output.push(road ? VECTOR_OPCODE_LABEL_ROAD_REF : VECTOR_OPCODE_LABEL_PLACE_REF,
                id & 0xff, id >> 8, tile[command.start + 1], tile[command.start + 2]);
        });
        const referenced = Uint8Array.from(output);
        return referenced.length <= VECTOR_TILE_MAX && validVectorTile(referenced)
            ? referenced : tile;
    }

    function readLabelDictionary(payload, dictionarySize) {
        const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload || []);
        const size = Number(dictionarySize) || 0;
        if (!size) return [];
        if (size > bytes.length || size < 4) throw new Error("Invalid GPS map label dictionary.");
        const view = new DataView(bytes.buffer, bytes.byteOffset, size);
        const count = view.getUint16(0, true);
        const textOffset = 2 + (count + 1) * 2;
        const characterCount = view.getUint16(2 + count * 2, true);
        if (textOffset > size || textOffset + Math.ceil(characterCount * 6 / 8) !== size)
            throw new Error("Invalid GPS map label dictionary.");
        const entries = [];
        for (let index = 0; index < count; index += 1) {
            const start = view.getUint16(2 + index * 2, true);
            const end = view.getUint16(4 + index * 2, true);
            if (start > end || end > characterCount) throw new Error("Invalid GPS map label dictionary.");
            let text = "";
            for (let cursor = start; cursor < end; cursor += 1)
                text += packedCharacter(readSixBit(bytes, textOffset * 8 + cursor * 6));
            entries.push(text);
        }
        return entries;
    }

    function packedCommandSymbol(opcode) {
        if (opcode > VECTOR_LABEL_ROAD_BASE &&
            opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX) return 19;
        if (opcode > VECTOR_LABEL_PLACE_BASE &&
            opcode <= VECTOR_LABEL_PLACE_BASE + VECTOR_LABEL_LENGTH_MAX) return 20;
        return opcode;
    }

    function addFrequency(frequencies, symbol) {
        frequencies.set(symbol, (frequencies.get(symbol) || 0) + 1);
    }

    function huffmanLengths(frequencies) {
        const nodes = Array.from(frequencies, ([symbol, weight]) => ({ symbol, weight }));
        if (!nodes.length) return new Map();
        if (nodes.length === 1) return new Map([[nodes[0].symbol, 1]]);
        while (nodes.length > 1) {
            nodes.sort((first, second) => first.weight - second.weight);
            const first = nodes.shift();
            const second = nodes.shift();
            nodes.push({ weight: first.weight + second.weight, first, second });
        }
        const lengths = new Map();
        const visit = (node, depth) => {
            if (node.symbol != null) lengths.set(node.symbol, depth);
            else { visit(node.first, depth + 1); visit(node.second, depth + 1); }
        };
        visit(nodes[0], 0);
        if (Math.max(...lengths.values()) > 15) {
            const fixed = Math.max(1, Math.ceil(Math.log2(lengths.size)));
            return new Map(Array.from(lengths.keys(), symbol => [symbol, fixed]));
        }
        return lengths;
    }

    function canonicalCodes(lengths) {
        const entries = Array.from(lengths, ([symbol, length]) => ({ symbol, length }))
            .filter(entry => entry.length > 0)
            .sort((first, second) => first.length - second.length || first.symbol - second.symbol);
        const codes = new Map();
        let code = 0;
        let previousLength = 0;
        for (const entry of entries) {
            if (!Number.isInteger(entry.length) || entry.length < 1 || entry.length > 15)
                throw new Error("Invalid GPS map Huffman code length.");
            code <<= entry.length - previousLength;
            if (code >= 2 ** entry.length) throw new Error("Oversubscribed GPS map Huffman table.");
            codes.set(entry.symbol, { code, length: entry.length });
            code += 1;
            previousLength = entry.length;
        }
        return codes;
    }

    class BitWriter {
        constructor() { this.bytes = []; this.bitLength = 0; }
        writeBit(value) {
            const offset = this.bitLength & 7;
            if (!offset) this.bytes.push(0);
            if (value) this.bytes[this.bytes.length - 1] |= 1 << offset;
            this.bitLength += 1;
        }
        writeBits(value, count) {
            for (let bit = 0; bit < count; bit += 1) this.writeBit((value >> bit) & 1);
        }
        writeHuffman(symbol, codes) {
            const entry = codes.get(symbol);
            if (!entry) throw new Error(`Missing GPS map Huffman symbol ${symbol}.`);
            for (let bit = entry.length - 1; bit >= 0; bit -= 1)
                this.writeBit((entry.code >> bit) & 1);
        }
        finish() { return Uint8Array.from(this.bytes); }
    }

    class BitReader {
        constructor(source, bitLength) {
            this.bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
            this.bitLength = Number(bitLength);
            this.position = 0;
            if (!Number.isInteger(this.bitLength) || this.bitLength < 0 ||
                this.bitLength > this.bytes.length * 8)
                throw new Error("Invalid GPS map packed tile length.");
        }
        readBit() {
            if (this.position >= this.bitLength) throw new Error("Truncated GPS map packed tile.");
            const value = (this.bytes[this.position >> 3] >> (this.position & 7)) & 1;
            this.position += 1;
            return value;
        }
        readBits(count) {
            let value = 0;
            for (let bit = 0; bit < count; bit += 1) value |= this.readBit() << bit;
            return value;
        }
        readHuffman(codes) {
            const decode = new Map(Array.from(codes, ([symbol, entry]) =>
                [`${entry.length}/${entry.code}`, symbol]));
            let code = 0;
            for (let length = 1; length <= 15; length += 1) {
                code = code * 2 + this.readBit();
                const symbol = decode.get(`${length}/${code}`);
                if (symbol != null) return symbol;
            }
            throw new Error("Invalid GPS map Huffman code.");
        }
    }

    function writeCodeLengths(bytes, offset, firstSymbol, count, lengths) {
        for (let index = 0; index < count; index += 2) {
            const low = lengths.get(firstSymbol + index) || 0;
            const high = index + 1 < count ? lengths.get(firstSymbol + index + 1) || 0 : 0;
            bytes[offset + (index >> 1)] = low | (high << 4);
        }
    }

    function readCodeLengths(bytes, offset, firstSymbol, count) {
        const lengths = new Map();
        for (let index = 0; index < count; index += 1) {
            const packed = bytes[offset + (index >> 1)];
            const length = index & 1 ? packed >> 4 : packed & 15;
            if (length) lengths.set(firstSymbol + index, length);
        }
        canonicalCodes(lengths);
        return lengths;
    }

    function collectPackedFrequencies(levels) {
        const opcodes = new Map();
        const pointCounts = new Map();
        for (const level of levels || []) for (const tile of level.tiles || []) {
            if (!validVectorTile(tile)) throw new Error("Invalid GPS map vector tile.");
            walkVectorTile(tile, command => {
                if (!command.opcode) return; // the tile length replaces the zero terminator
                addFrequency(opcodes, packedCommandSymbol(command.opcode));
                if (command.opcode === VECTOR_OPCODE_BUILDING ||
                    command.opcode === VECTOR_OPCODE_WATER_AREA ||
                    command.opcode === VECTOR_OPCODE_BUILDING_DELTA ||
                    (command.opcode >= VECTOR_OPCODE_POLYLINE_BASE &&
                        command.opcode <= VECTOR_OPCODE_POLYLINE_LAST))
                    addFrequency(pointCounts, tile[command.start + 1]);
            });
        }
        return { opcodeLengths: huffmanLengths(opcodes), countLengths: huffmanLengths(pointCounts) };
    }

    function encodeBitPackedTile(source, dictionaryCount = 0, codebooks = null) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        if (!validVectorTile(bytes)) throw new Error("Invalid GPS map vector tile.");
        const books = codebooks || collectPackedFrequencies([{ tiles: [bytes] }]);
        const opcodeCodes = canonicalCodes(books.opcodeLengths);
        const countCodes = canonicalCodes(books.countLengths);
        const idBits = dictionaryIdBits(dictionaryCount);
        const writer = new BitWriter();
        let commands = 0;
        let deltaCount = 0;
        let absoluteDeltas = 0;
        const deltaClasses = [0, 0, 0, 0];
        walkVectorTile(bytes, command => {
            if (!command.opcode) return;
            writer.writeHuffman(packedCommandSymbol(command.opcode), opcodeCodes);
            commands += 1;
            if (command.opcode >= 1 && command.opcode <= 6) {
                writer.writeBits(bytes[command.start + 1], 7);
                writer.writeBits(bytes[command.start + 2], 6);
                writer.writeBits(bytes[command.start + 3], 7);
                writer.writeBits(bytes[command.start + 4], 6);
                return;
            }
            if (command.opcode === VECTOR_OPCODE_BUILDING ||
                command.opcode === VECTOR_OPCODE_WATER_AREA) {
                const count = bytes[command.start + 1];
                writer.writeHuffman(count, countCodes);
                let cursor = command.start + 2;
                for (let index = 0; index < count; index += 1) {
                    writer.writeBits(bytes[cursor++], 7);
                    writer.writeBits(bytes[cursor++], 6);
                }
                return;
            }
            if (command.opcode === VECTOR_OPCODE_BUILDING_DELTA ||
                (command.opcode >= VECTOR_OPCODE_POLYLINE_BASE &&
                    command.opcode <= VECTOR_OPCODE_POLYLINE_LAST)) {
                const count = bytes[command.start + 1];
                writer.writeHuffman(count, countCodes);
                let cursor = command.start + 4;
                let x = bytes[command.start + 2], y = bytes[command.start + 3];
                writer.writeBits(x, 7);
                writer.writeBits(y, 6);
                for (let index = 1; index < count; index += 1) {
                    const token = bytes[cursor++];
                    let nextX, nextY;
                    deltaCount += 1;
                    if (token === VECTOR_POLYLINE_ESCAPE) {
                        nextX = bytes[cursor++]; nextY = bytes[cursor++];
                        absoluteDeltas += 1;
                    } else {
                        nextX = x + (token >> 4) - 7;
                        nextY = y + (token & 15) - 7;
                    }
                    const dx = nextX - x, dy = nextY - y;
                    const magnitude = Math.max(Math.abs(dx), Math.abs(dy));
                    const deltaClass = magnitude <= 3 ? 0 : magnitude <= 7 ? 1 :
                        magnitude <= 31 ? 2 : 3;
                    writer.writeBits(deltaClass, 2);
                    if (deltaClass < 3) {
                        const fieldBits = [3, 4, 6][deltaClass];
                        const bias = [3, 7, 31][deltaClass];
                        writer.writeBits(dx + bias, fieldBits);
                        writer.writeBits(dy + bias, fieldBits);
                    } else {
                        writer.writeBits(nextX, 7);
                        writer.writeBits(nextY, 6);
                    }
                    deltaClasses[deltaClass] += 1;
                    x = nextX; y = nextY;
                }
                return;
            }
            if (command.opcode === VECTOR_OPCODE_POI) {
                writer.writeBits(bytes[command.start + 1] - 1, 3);
                writer.writeBits(bytes[command.start + 2], 7);
                writer.writeBits(bytes[command.start + 3], 6);
                return;
            }
            if (command.opcode === VECTOR_OPCODE_LABEL_ROAD_REF ||
                command.opcode === VECTOR_OPCODE_LABEL_PLACE_REF) {
                const id = bytes[command.start + 1] | bytes[command.start + 2] << 8;
                if (id >= dictionaryCount) throw new Error("Invalid GPS map dictionary reference.");
                writer.writeBits(id, idBits);
                writer.writeBits(bytes[command.start + 3], 7);
                writer.writeBits(bytes[command.start + 4], 6);
                return;
            }
            const road = command.opcode > VECTOR_LABEL_ROAD_BASE &&
                command.opcode <= VECTOR_LABEL_ROAD_BASE + VECTOR_LABEL_LENGTH_MAX;
            const length = command.opcode - (road ? VECTOR_LABEL_ROAD_BASE : VECTOR_LABEL_PLACE_BASE);
            writer.writeBits(length - 1, 4);
            writer.writeBits(bytes[command.start + 1], 7);
            writer.writeBits(bytes[command.start + 2], 6);
            for (let index = 0; index < length; index += 1)
                writer.writeBits(packedCharacterCode(String.fromCharCode(
                    bytes[command.start + 3 + index])), 6);
        });
        return { data: writer.finish(), bytes: Math.ceil(writer.bitLength / 8),
            bits: writer.bitLength, commands, deltaCount, absoluteDeltas, deltaClasses,
            codebooks: books };
    }

    function decodeBitPackedTile(source, bitLength, dictionaryCount = 0, codebooks) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        const books = codebooks || { opcodeLengths: new Map(), countLengths: new Map() };
        const opcodeCodes = canonicalCodes(books.opcodeLengths);
        const countCodes = canonicalCodes(books.countLengths);
        const idBits = dictionaryIdBits(dictionaryCount);
        const reader = new BitReader(bytes, bitLength);
        const output = [];
        const append = (...values) => {
            if (output.length + values.length >= VECTOR_TILE_MAX)
                throw new Error("Decoded GPS map tile exceeds its command buffer.");
            output.push(...values);
        };
        while (reader.position < reader.bitLength) {
            const symbol = reader.readHuffman(opcodeCodes);
            const opcode = symbol === 19 ? VECTOR_LABEL_ROAD_BASE :
                symbol === 20 ? VECTOR_LABEL_PLACE_BASE : symbol;
            if (symbol >= 1 && symbol <= 6) {
                append(symbol, reader.readBits(7), reader.readBits(6),
                    reader.readBits(7), reader.readBits(6));
                continue;
            }
            if (symbol === VECTOR_OPCODE_BUILDING || symbol === VECTOR_OPCODE_WATER_AREA) {
                const count = reader.readHuffman(countCodes);
                append(symbol, count);
                for (let index = 0; index < count; index += 1)
                    append(reader.readBits(7), reader.readBits(6));
                continue;
            }
            if (symbol === VECTOR_OPCODE_BUILDING_DELTA ||
                (symbol >= VECTOR_OPCODE_POLYLINE_BASE && symbol <= VECTOR_OPCODE_POLYLINE_LAST)) {
                const count = reader.readHuffman(countCodes);
                let x = reader.readBits(7), y = reader.readBits(6);
                append(symbol, count, x, y);
                for (let index = 1; index < count; index += 1) {
                    const deltaClass = reader.readBits(2);
                    let nextX, nextY;
                    if (deltaClass < 3) {
                        const fieldBits = [3, 4, 6][deltaClass];
                        const bias = [3, 7, 31][deltaClass];
                        nextX = x + reader.readBits(fieldBits) - bias;
                        nextY = y + reader.readBits(fieldBits) - bias;
                    } else {
                        nextX = reader.readBits(7);
                        nextY = reader.readBits(6);
                    }
                    if (nextX < 0 || nextX > 127 || nextY < 0 || nextY > 63)
                        throw new Error("Invalid GPS map packed coordinate.");
                    const dx = nextX - x, dy = nextY - y;
                    if (deltaClass <= 1) append((dx + 7) * 16 + dy + 7);
                    else append(VECTOR_POLYLINE_ESCAPE, nextX, nextY);
                    x = nextX; y = nextY;
                }
                continue;
            }
            if (symbol === VECTOR_OPCODE_POI) {
                const type = reader.readBits(3) + 1;
                append(symbol, type, reader.readBits(7), reader.readBits(6));
                continue;
            }
            if (symbol === VECTOR_OPCODE_LABEL_ROAD_REF ||
                symbol === VECTOR_OPCODE_LABEL_PLACE_REF) {
                const id = reader.readBits(idBits);
                if (id >= dictionaryCount) throw new Error("Invalid GPS map packed dictionary id.");
                append(symbol, id & 255, id >> 8, reader.readBits(7), reader.readBits(6));
                continue;
            }
            if (symbol === 19 || symbol === 20) {
                const length = reader.readBits(4) + 1;
                append(opcode + length, reader.readBits(7), reader.readBits(6));
                for (let index = 0; index < length; index += 1)
                    append(packedCharacter(reader.readBits(6)).charCodeAt(0));
                continue;
            }
            throw new Error("Invalid GPS map packed opcode.");
        }
        output.push(0);
        const tile = Uint8Array.from(output);
        if (!validVectorTile(tile)) throw new Error("Invalid decoded GPS map vector tile.");
        return tile;
    }

    function bitPackedTileSize(source, dictionaryCount = 0, codebooks = null) {
        return encodeBitPackedTile(source, dictionaryCount, codebooks);
    }

    function analyzeBitPackedPyramid(levels, dictionarySize = 0, dictionaryEntries = []) {
        const books = collectPackedFrequencies(levels);
        const entries = Array.isArray(dictionaryEntries) ? dictionaryEntries : [];
        const dictionaryCount = entries.length || Number(dictionaryEntries) || 0;
        const dictionaryTextBytes = entries.reduce((sum, text) => sum + String(text).length, 0);
        const packedDictionarySize = entries.length
            ? 2 + (entries.length + 1) * 2 + Math.ceil(dictionaryTextBytes * 6 / 8)
            : Number(dictionarySize) || 0;
        let currentBytes = Number(dictionarySize) || 0;
        let bitPackedBytes = packedDictionarySize;
        let tileCount = 0;
        let commandCount = 0;
        let deltaCount = 0;
        let absoluteDeltas = 0;
        const deltaClasses = [0, 0, 0, 0];
        for (const level of levels || []) {
            const tiles = Array.from(level.tiles || []);
            const rows = Math.max(1, Number(level.rows) || 1);
            currentBytes += (tiles.length + 1) * 4;
            bitPackedBytes += rows * 4 + tiles.length * 2;
            tileCount += tiles.length;
            for (const tile of tiles) {
                currentBytes += tile.length;
                const packed = bitPackedTileSize(tile, dictionaryCount, books);
                bitPackedBytes += packed.bytes;
                commandCount += packed.commands;
                deltaCount += packed.deltaCount;
                absoluteDeltas += packed.absoluteDeltas;
                packed.deltaClasses.forEach((count, index) => deltaClasses[index] += count);
            }
        }
        const savedBytes = currentBytes - bitPackedBytes;
        return Object.freeze({ currentBytes, bitPackedBytes, savedBytes,
            savingRatio: currentBytes ? savedBytes / currentBytes : 0,
            surfaceRatio: bitPackedBytes ? currentBytes / bitPackedBytes : 1,
            tileCount, commandCount, deltaCount, absoluteDeltas, deltaClasses,
            absoluteDeltaRatio: deltaCount ? absoluteDeltas / deltaCount : 0,
            dictionarySize: Number(dictionarySize) || 0, packedDictionarySize,
            opcodeCodeLengths: Object.fromEntries(books.opcodeLengths),
            pointCountCodeLengths: Object.fromEntries(books.countLengths) });
    }

    function readLevelTile(payload, level, tileIndex) {
        const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload || []);
        const count = Number(level?.tileCount ?? (level?.columns * level?.rows));
        const index = Number(tileIndex);
        const base = Number(level?.dataOffset) - TILE_OFFSET;
        const storedSize = Number(level?.storedSize);
        const columns = Number(level?.columns);
        const rows = Number(level?.rows);
        const directorySize = rows * 4 + count * 2;
        if (!Number.isInteger(index) || index < 0 || index >= count ||
            !Number.isInteger(base) || base < 0 || !Number.isInteger(storedSize) ||
            !Number.isInteger(columns) || columns < 1 || !Number.isInteger(rows) || rows < 1 ||
            storedSize < directorySize || base + storedSize > bytes.length) {
            throw new Error("Invalid GPS map vector tile index.");
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset + base, storedSize);
        const row = Math.floor(index / columns);
        const column = index % columns;
        const rowStart = view.getUint32(row * 4, true);
        let start = rowStart;
        for (let before = 0; before < column; before += 1) {
            const bits = view.getUint16(rows * 4 + (row * columns + before) * 2, true);
            start += Math.ceil(bits / 8);
        }
        const bitLength = view.getUint16(rows * 4 + index * 2, true);
        const end = start + Math.ceil(bitLength / 8);
        const rowEnd = row + 1 < rows ? view.getUint32((row + 1) * 4, true) : storedSize;
        if (rowStart < directorySize || start < rowStart || end > rowEnd || rowEnd > storedSize) {
            throw new Error("Invalid GPS map vector tile offsets.");
        }
        const packed = level?.packed;
        if (!packed) throw new Error("Missing GPS map packed-code tables.");
        return decodeBitPackedTile(bytes.slice(base + start, base + end), bitLength,
            packed.dictionaryCount, packed.codebooks);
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
        const tiles = Array.from(source?.tiles || [], tile =>
            tile instanceof Uint8Array ? tile : new Uint8Array(tile || [])
        );
        const columns = Math.round(Number(source?.columns));
        const rows = Math.round(Number(source?.rows));
        const metersPerPixel = Math.round(Number(source?.metersPerPixel));
        const bounds = source?.bounds || {};
        if (!Number.isInteger(columns) || columns < 1 || columns > 65535 ||
            !Number.isInteger(rows) || rows < 1 || rows > 65535 ||
            tiles.length !== columns * rows ||
            tiles.some(tile => !validVectorTile(tile)) ||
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
        const rawBytes = levels.reduce((sum, level) =>
            sum + level.tiles.reduce((levelSum, tile) => levelSum + tile.length, 0), 0);
        const dictionary = buildLabelDictionary(levels);
        levels.forEach(level => {
            level.tiles = level.tiles.map(tile => referenceTileLabels(tile, dictionary));
        });
        const codebooks = collectPackedFrequencies(levels);
        const packed = {
            dictionaryCount: dictionary.entries.length,
            dictionaryIdBits: dictionaryIdBits(dictionary.entries.length),
            codebooks
        };
        levels.forEach(level => { level.packed = packed; });
        const blobs = levels.map(level => createLevelBlob(level, packed));
        const payloadSize = dictionary.bytes.length + blobs.reduce((sum, blob) => sum + blob.length, 0);
        if (TILE_OFFSET + payloadSize > MAP_CAPACITY) {
            throw new Error("GPS map pyramid exceeds its external-Flash region.");
        }
        const payload = new Uint8Array(payloadSize);
        payload.set(dictionary.bytes, 0);
        let payloadOffset = dictionary.bytes.length;
        levels.forEach((level, index) => {
            level.dataOffset = TILE_OFFSET + payloadOffset;
            level.storedSize = blobs[index].length;
            payload.set(blobs[index], payloadOffset);
            payloadOffset += blobs[index].length;
        });

        const headerSector = new Uint8Array(SECTOR_SIZE).fill(0xff);
        const dataSectors = [];
        for (let offset = 0; offset < payload.length; offset += SECTOR_SIZE) {
            const sector = new Uint8Array(SECTOR_SIZE).fill(0xff);
            sector.set(payload.subarray(offset, Math.min(offset + SECTOR_SIZE, payload.length)));
            dataSectors.push(sector);
        }

        const primary = levels[0];
        const view = new DataView(headerSector.buffer);
        view.setUint32(0, MAGIC, true);
        view.setUint16(4, VERSION, true);
        view.setUint16(6, HEADER_SIZE, true);
        view.setUint32(8, FLAGS_COMMITTED |
            (options.mergedBuildings ? FLAGS_MERGED_BUILDINGS : 0), true);
        view.setInt32(12, Math.round(latitude * 360000), true);
        view.setInt32(16, Math.round(longitude * 360000), true);
        view.setUint16(20, primary.metersPerPixel, true);
        view.setUint16(22, 128, true);
        view.setUint16(24, 64, true);
        view.setUint16(26, FORMAT_VECTOR_COMMANDS, true);
        view.setUint32(28, TILE_OFFSET, true);
        view.setUint32(32, VECTOR_TILE_MAX, true);
        view.setUint32(36, crc32(payload), true);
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
        view.setUint16(74, dictionary.bytes.length, true);
        view.setUint16(76, LEVELS_OFFSET, true);
        view.setUint16(78, LEVEL_RECORD_SIZE, true);
        levels.forEach((level, index) => {
            const offset = LEVELS_OFFSET + index * LEVEL_RECORD_SIZE;
            view.setUint16(offset, level.metersPerPixel, true);
            view.setUint16(offset + 2, level.columns, true);
            view.setUint16(offset + 4, level.rows, true);
            view.setUint16(offset + 6, level.compression, true);
            view.setUint32(offset + 8, level.dataOffset, true);
            view.setUint32(offset + 12, level.columns * level.rows, true);
            view.setInt32(offset + 16, Math.round(level.bounds.north * 360000), true);
            view.setInt32(offset + 20, Math.round(level.bounds.west * 360000), true);
            view.setInt32(offset + 24, Math.round(level.bounds.south * 360000), true);
            view.setInt32(offset + 28, Math.round(level.bounds.east * 360000), true);
        });
        writeCodeLengths(headerSector, HUFFMAN_OFFSET, 1, OPCODE_SYMBOLS,
            codebooks.opcodeLengths);
        writeCodeLengths(headerSector, HUFFMAN_OFFSET + OPCODE_LENGTH_BYTES,
            POINT_COUNT_MIN, POINT_COUNT_SYMBOLS, codebooks.countLengths);
        headerSector[DICTIONARY_ID_BITS_OFFSET] = packed.dictionaryIdBits;
        headerSector[CHARACTER_CODEC_OFFSET] = CHARACTER_CODEC_6BIT;
        view.setUint16(DICTIONARY_COUNT_OFFSET, dictionary.entries.length, true);
        view.setUint32(HEADER_CRC_OFFSET, 0, true);
        view.setUint32(HEADER_CRC_OFFSET, crc32(headerSector.subarray(0, HEADER_SIZE)), true);
        return {
            headerSector, dataSectors, payload, levels, address: MAP_BASE,
            rawBytes, payloadSize, compressionRatio: payloadSize / rawBytes, formatVersion: VERSION,
            dictionary: dictionary.entries, dictionarySize: dictionary.bytes.length,
            packed
        };
    }

    function createMap(options) {
        return createPyramid({ latitude: options?.latitude, longitude: options?.longitude, levels: [options] });
    }

    function create(options) {
        const tile = options?.tile instanceof Uint8Array
            ? options.tile : new Uint8Array(options?.tile || []);
        if (!validVectorTile(tile)) {
            throw new Error(`GPS map vector tile must contain between 1 and ${VECTOR_TILE_MAX} bytes.`);
        }
        const latitude = Number(options.latitude);
        const longitude = Number(options.longitude);
        const metersPerPixel = Number(options.metersPerPixel);
        const halfHeight = 32 * metersPerPixel / 111320;
        const halfWidth = 64 * metersPerPixel /
            (111320 * Math.max(0.01, Math.cos(latitude * Math.PI / 180)));
        return createMap({
            tiles: [tile], columns: 1, rows: 1, latitude, longitude, metersPerPixel,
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
        const dictionarySize = view.getUint16(74, true);
        const dictionaryCount = view.getUint16(DICTIONARY_COUNT_OFFSET, true);
        const payloadSize = view.getUint32(68, true);
        const payloadEnd = TILE_OFFSET + payloadSize;
        let codebooks = { opcodeLengths: new Map(), countLengths: new Map() };
        let validCodebooks = true;
        try {
            codebooks = {
                opcodeLengths: readCodeLengths(copy, HUFFMAN_OFFSET, 1, OPCODE_SYMBOLS),
                countLengths: readCodeLengths(copy, HUFFMAN_OFFSET + OPCODE_LENGTH_BYTES,
                    POINT_COUNT_MIN, POINT_COUNT_SYMBOLS)
            };
        } catch (_) {
            validCodebooks = false;
        }
        const packed = { dictionaryCount, dictionaryIdBits: dictionaryIdBits(dictionaryCount),
            codebooks };
        const levels = [];
        let totalTiles = 0;
        let validLevels = levelCount >= 1 && levelCount <= MAX_LEVELS &&
            payloadSize > 0 && payloadEnd <= MAP_CAPACITY &&
            view.getUint16(76, true) === LEVELS_OFFSET &&
            view.getUint16(78, true) === LEVEL_RECORD_SIZE;
        for (let index = 0; validLevels && index < levelCount; index += 1) {
            const offset = LEVELS_OFFSET + index * LEVEL_RECORD_SIZE;
            const level = {
                metersPerPixel: view.getUint16(offset, true),
                columns: view.getUint16(offset + 2, true),
                rows: view.getUint16(offset + 4, true),
                compression: view.getUint16(offset + 6, true),
                dataOffset: view.getUint32(offset + 8, true),
                tileCount: view.getUint32(offset + 12, true),
                bounds: {
                    north: view.getInt32(offset + 16, true) / 360000,
                    west: view.getInt32(offset + 20, true) / 360000,
                    south: view.getInt32(offset + 24, true) / 360000,
                    east: view.getInt32(offset + 28, true) / 360000
                }
            };
            validLevels = level.metersPerPixel >= 1 && level.columns > 0 && level.rows > 0 &&
                level.compression === COMPRESSION_VECTOR_COMMANDS &&
                level.tileCount === level.columns * level.rows &&
                level.dataOffset >= TILE_OFFSET && level.dataOffset < payloadEnd &&
                (index === 0 ? level.dataOffset === TILE_OFFSET + dictionarySize :
                    level.dataOffset > levels[index - 1].dataOffset &&
                    level.metersPerPixel > levels[index - 1].metersPerPixel) &&
                level.bounds.north > level.bounds.south &&
                level.bounds.east > level.bounds.west;
            totalTiles += level.tileCount;
            level.packed = packed;
            levels.push(level);
        }
        for (let index = 0; validLevels && index < levels.length; index += 1) {
            const end = index + 1 < levels.length ? levels[index + 1].dataOffset : payloadEnd;
            levels[index].storedSize = end - levels[index].dataOffset;
            validLevels = levels[index].storedSize >= levels[index].rows * 4 +
                levels[index].tileCount * 2;
        }
        const valid = view.getUint32(0, true) === MAGIC && view.getUint16(4, true) === VERSION &&
            view.getUint16(6, true) === HEADER_SIZE &&
            (view.getUint32(8, true) & FLAGS_COMMITTED) !== 0 &&
            view.getUint16(22, true) === 128 && view.getUint16(24, true) === 64 &&
            view.getUint16(26, true) === FORMAT_VECTOR_COMMANDS &&
            view.getUint32(28, true) === TILE_OFFSET && view.getUint32(32, true) === VECTOR_TILE_MAX &&
            validLevels && validCodebooks &&
            view.getUint8(DICTIONARY_ID_BITS_OFFSET) === packed.dictionaryIdBits &&
            view.getUint8(CHARACTER_CODEC_OFFSET) === CHARACTER_CODEC_6BIT &&
            (dictionarySize > 0) === (dictionaryCount > 0) &&
            view.getUint32(64, true) === totalTiles &&
            levels.length > 0 && view.getUint16(20, true) === levels[0].metersPerPixel &&
            view.getUint16(44, true) === levels[0].columns &&
            view.getUint16(46, true) === levels[0].rows &&
            crc32(copy) === expectedHeaderCrc;
        return {
            valid,
            mergedBuildings: (view.getUint32(8, true) & FLAGS_MERGED_BUILDINGS) !== 0,
            latitude: view.getInt32(12, true) / 360000,
            longitude: view.getInt32(16, true) / 360000,
            metersPerPixel: view.getUint16(20, true),
            payloadCrc32: view.getUint32(36, true),
            columns: view.getUint16(44, true), rows: view.getUint16(46, true),
            levels, tileCount: totalTiles, payloadSize, dictionarySize, dictionaryCount, packed
        };
    }

    function parseBackup(source) {
        const bytes = source instanceof Uint8Array ? source : new Uint8Array(source || []);
        if (bytes.length < TILE_OFFSET) throw new Error("GPS map backup is incomplete.");
        const headerSector = bytes.slice(0, TILE_OFFSET);
        const parsed = parse(headerSector);
        if (!parsed.valid || parsed.payloadSize < 1 ||
            bytes.length !== TILE_OFFSET + parsed.payloadSize) {
            throw new Error("Invalid GPS map backup.");
        }
        const payload = bytes.slice(TILE_OFFSET);
        if (crc32(payload) !== parsed.payloadCrc32) {
            throw new Error("Damaged GPS map backup payload.");
        }
        const dataSectors = [];
        for (let offset = 0; offset < payload.length; offset += SECTOR_SIZE) {
            const sector = new Uint8Array(SECTOR_SIZE).fill(0xff);
            sector.set(payload.subarray(offset, Math.min(offset + SECTOR_SIZE, payload.length)));
            dataSectors.push(sector);
        }
        return {
            headerSector, dataSectors, payload, levels: parsed.levels,
            address: MAP_BASE, payloadSize: payload.length, formatVersion: VERSION
        };
    }

    function createBackup(image) {
        const headerSector = image?.headerSector;
        const payload = image?.payload;
        if (!(headerSector instanceof Uint8Array) || headerSector.length !== TILE_OFFSET ||
            !(payload instanceof Uint8Array)) {
            throw new Error("Invalid GPS map image for backup.");
        }
        const bytes = new Uint8Array(TILE_OFFSET + payload.length);
        bytes.set(headerSector, 0);
        bytes.set(payload, TILE_OFFSET);
        // One validation path for freshly exported and user-selected files.
        parseBackup(bytes);
        return bytes;
    }

    return Object.freeze({
        MAGIC, VERSION, FLAGS_COMMITTED, FLAGS_MERGED_BUILDINGS, FORMAT_VECTOR_COMMANDS, HEADER_SIZE,
        SECTOR_SIZE, MAP_BASE, MAP_CAPACITY, TILE_OFFSET, TILE_SIZE, VECTOR_TILE_MAX, PAGE_SIZE,
        PAGES_PER_TILE, COMPRESSION_VECTOR_COMMANDS, VECTOR_OPCODE_BUILDING,
        VECTOR_OPCODE_POLYLINE_BASE, VECTOR_OPCODE_POLYLINE_LAST,
        VECTOR_POLYLINE_POINTS_MAX, VECTOR_POLYLINE_ESCAPE,
        VECTOR_LABEL_ROAD_BASE, VECTOR_LABEL_PLACE_BASE, VECTOR_LABEL_LENGTH_MAX,
        VECTOR_OPCODE_LABEL_ROAD_REF, VECTOR_OPCODE_LABEL_PLACE_REF,
        VECTOR_OPCODE_BUILDING_DELTA, VECTOR_OPCODE_POI, VECTOR_OPCODE_WATER_AREA,
        VECTOR_POI_TYPE_MAX,
        PAGE_DESCRIPTOR_RAW, PAGE_DESCRIPTOR_BIT_RUN_BASE,
        LEVELS_OFFSET, LEVEL_RECORD_SIZE, MAX_LEVELS,
        HUFFMAN_OFFSET, DICTIONARY_ID_BITS_OFFSET, CHARACTER_CODEC_OFFSET,
        DICTIONARY_COUNT_OFFSET, CHARACTER_CODEC_6BIT, PACKED_CHARACTER_ALPHABET, crc32,
        packBitsEncode, packBitsDecode, bitRunEncode, bitRunDecode,
        compressTile, decompressTile, validVectorTile, readLevelTile, readLabelDictionary,
        encodeBitPackedTile, decodeBitPackedTile, bitPackedTileSize, analyzeBitPackedPyramid,
        polylineSize, appendPolyline, stitchPolylines,
        framebufferFromRgba, create, createMap, createPyramid, parse, createBackup, parseBackup
    });
});
