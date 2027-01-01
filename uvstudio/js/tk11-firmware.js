/* UV Studio: the programs of the Quansheng TK11.
   Tells them from the images of the other radios, and gives them the form the
   bootloader of the radio needs: encrypted for a 4.x or a 5.x, whose AP8048
   decrypts its flash memory as it reads it, plain for the later ones. Also
   what the bootloader asks for while it writes: each block is encrypted again,
   with a session key.
   The same rules as flash.py, code_key.py and check_image.py of the TK11
   firmware. Encryption of the programs: Daniel-Mor,
   https://github.com/fagci/tk11-fw/issues/2.
   Pure helpers: nothing here talks to the radio nor to the page. */
;(function () {
    "use strict";

    const BASE = 0x8000;            // where the program starts in the flash memory
    const END = 0x60000;            // the encryption is known up to here
    const BLOCK = 256;
    const MAGIC = 0xb0bebdc9;       // at 0x9C of every program
    const MAGIC_OFFSET = 0x9c;
    const IMAGE_MAX = 0x2f000;      // of a F4HWN image: a multiboot slot
    const RAM_START = 0x20000000;
    const RAM_END = 0x20008000;
    const MULTIBOOT_MARK = "F4HWN MULTIBOOT";
    // A F4HWN image says which flash layout it uses. One with another layout
    // would take the slots, configs and apps of the radio for something else.
    // Up to the end of the text: layout 20 is not layout 2.
    const LAYOUT_MARK = "F4HWN TK11 LAYOUT 2\0";
    // What each bootloader version needs in the flash memory. 5 and 6 were tried
    // on real radios.
    const WANTED = Object.freeze({ 4: "encrypted", 5: "encrypted", 6: "plain", 7: "plain", 8: "plain" });

    function viewOf(bytes) {
        return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    function fromHex(text) {
        return Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16));
    }

    function tk11Error(code, ...values) {
        return Object.assign(new Error(`${code}${values.length ? ": " + values.join(", ") : ""}`),
            { code, values });
    }

    // ---------------------------------------------
    // The encryption of a program: each 32-bit word depends on its address
    // ---------------------------------------------
    const WORD_KEYS = [0x7696cb25, 0xe4a1ae04, 0x61c5fc30, 0x57ed7866];

    // Key, then what is reversed or inverted: key bytes, key bits, address
    // bytes, bytes of the word.
    const MODES = [
        [0, 1, 0, 1, 1], [1, 0, 1, 1, 1], [2, 1, 1, 1, 0], [1, 0, 0, 0, 1],
        [0, 0, 1, 1, 0], [3, 0, 1, 1, 1], [3, 1, 0, 1, 1], [0, 1, 0, 0, 0],
        [1, 1, 0, 1, 1], [2, 0, 1, 1, 0], [2, 0, 0, 1, 1], [2, 1, 1, 0, 1],
        [0, 0, 0, 0, 1], [2, 0, 1, 0, 1], [0, 0, 0, 1, 1]
    ];

    // For each of the 32 words of a 128-byte line: the address bits that
    // choose the mode, highest weight first, then the modes in that order.
    // -1: not seen in the official firmware.
    const RULES = [
        [[], [0]], [[], [1]], [[], [2]], [[], [2]], [[], [3]], [[], [3]], [[], [4]],
        [[18], [5, 1]], [[], [6]], [[], [7]], [[], [7]], [[], [0]], [[], [3]], [[], [5]],
        [[], [7]], [[], [0]], [[9, 12], [4, 0, 3, 2]], [[9], [3, 1]], [[7, 9], [9, 3, 12, 4]],
        [[7, 9], [13, 5, 0, 4]], [[7], [4, 12]], [[7], [11, 10]], [[], [8]], [[], [0]],
        [[17, 18], [10, 9, 14, -1]], [[16, 17, 18], [0, 11, 2, -1, 13, 6, 0, -1]],
        [[16, 17, 18], [2, 3, 7, -1, 0, 1, 11, -1]],
        [[14, 16, 17], [4, 0, 12, 8, 3, 2, 9, 7]], [[13, 14, 16], [3, 2, 1, 0, 4, 0, 5, 13]],
        [[12, 13, 14], [10, 1, 9, 3, 14, 5, 12, 4]],
        [[12, 13, 14], [2, 3, 7, 9, 0, 1, 11, 10]], [[12, 13], [3, 2, 9, 7]]
    ];

    function swap(word) {
        return ((word << 24) | ((word & 0xff00) << 8) |
            ((word >>> 8) & 0xff00) | (word >>> 24)) >>> 0;
    }

    function modeAt(address) {
        const [bits, modes] = RULES[(address >>> 2) & 31];
        let index = 0;
        for (const bit of bits) index = (index << 1) | ((address >>> bit) & 1);
        if (address < 0 || address >= END || modes[index] < 0) {
            throw tk11Error("TK11_ADDRESS", "0x" + address.toString(16));
        }
        return MODES[modes[index]];
    }

    function convert(input, encrypting, base) {
        if (input.length % 4) throw tk11Error("TK11_WORDS");
        const output = new Uint8Array(input.length);
        const source = viewOf(input);
        const target = viewOf(output);
        for (let offset = 0; offset < input.length; offset += 4) {
            const address = base + offset;
            const [key, keyBytes, keyBits, addressBytes, wordBytes] = modeAt(address);
            let mask = keyBytes ? swap(WORD_KEYS[key]) : WORD_KEYS[key];
            if (keyBits) mask = ~mask;
            mask ^= addressBytes ? swap(address) : address;
            let word = source.getUint32(offset, true);
            if (encrypting) word = (wordBytes ? swap(word) : word) ^ mask;
            else word = wordBytes ? swap((word ^ mask) >>> 0) : word ^ mask;
            target.setUint32(offset, word >>> 0, true);
        }
        return output;
    }

    function encrypt(program, base = BASE) {
        return convert(program, true, base);
    }

    function decrypt(program, base = BASE) {
        return convert(program, false, base);
    }

    // "plain" or "encrypted" for a program of the TK11, null for anything else.
    function kind(program) {
        if (!program || program.length < 0x100) return null;
        const header = program.slice(0, 0x100);
        if (viewOf(header).getUint32(MAGIC_OFFSET, true) === MAGIC) return "plain";
        return viewOf(decrypt(header)).getUint32(MAGIC_OFFSET, true) === MAGIC ? "encrypted" : null;
    }

    // ---------------------------------------------
    // The official .bin files of Quansheng: DES-CBC, then a CRC
    // ---------------------------------------------
    const OFFICIAL_KEY = fromHex("cc1a41dd919d3044");
    const OFFICIAL_START = fromHex("857dcc6d32096162");

    const IP = [
        58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
        62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
        57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
        61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7
    ];
    const FP = [
        40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
        38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
        36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
        34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25
    ];
    const P = [
        16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
        2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25
    ];
    const PC1 = [
        57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18,
        10, 2, 59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36,
        63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22,
        14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 28, 20, 12, 4
    ];
    const PC2 = [
        14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10,
        23, 19, 12, 4, 26, 8, 16, 7, 27, 20, 13, 2,
        41, 52, 31, 37, 47, 55, 30, 40, 51, 45, 33, 48,
        44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32
    ];
    const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
    // One digit per output of each box, row after row.
    const S = [
        "e4d12fb83a6c59070f74e2d1a6cb953841e8d62bfc973a50fc8249175b3ea06d",
        "f18e6b34972dc05a3d47f28ec01a69b50e7ba4d158c6932fd8a13f42b67c05e9",
        "a09e63f51dc7b428d709346a285ecbf1d6498f30b12c5ae71ad069874fe3b52c",
        "7de3069a1285bc4fd8b56f03472c1ae9a690cb7df13e52843f06a1d8945bc72e",
        "2c417ab6853fd0e9eb2c47d150fa3986421bad78f9c5630eb8c71e2d6f09a453",
        "c1af92680d34e75baf427c9561de0b389ef528c3704a1db6432c95fabe17608d",
        "4b2ef08d3c975a61d0b7491ae35c2f8614bdc37eaf6805926bd814a7950fe23c",
        "d2846fb1a93e50c71fd8a374c56b0e927b419ce206adf35821e74a8dfc90356b"
    ];

    // Bits of a pair of 32-bit words, numbered from 1 at the top, as in the
    // tables of the standard.
    function pick(high, low, table) {
        const words = [0, 0];
        table.forEach((position, index) => {
            const bit = position <= 32
                ? (high >>> (32 - position)) & 1
                : (low >>> (64 - position)) & 1;
            if (bit) words[index >> 5] |= 1 << (31 - (index & 31));
        });
        return words;
    }

    let boxes = null;
    function desBoxes() {
        if (boxes) return boxes;
        boxes = S.map((digits, box) => Array.from({ length: 64 }, (_, value) => {
            const row = ((value >> 4) & 2) | (value & 1);
            const nibble = parseInt(digits[row * 16 + ((value >> 1) & 15)], 16);
            return pick(nibble << (28 - 4 * box), 0, P)[0];
        }));
        return boxes;
    }

    // The 16 round keys, each as eight 6-bit values.
    function desRoundKeys(key) {
        const bits = PC1.map(position =>
            (key[(position - 1) >> 3] >> (7 - ((position - 1) & 7))) & 1);
        let left = bits.slice(0, 28);
        let right = bits.slice(28);
        return SHIFTS.map(shift => {
            left = left.slice(shift).concat(left.slice(0, shift));
            right = right.slice(shift).concat(right.slice(0, shift));
            const all = left.concat(right);
            return Array.from({ length: 8 }, (_, box) => PC2.slice(box * 6, box * 6 + 6)
                .reduce((value, position) => (value << 1) | all[position - 1], 0));
        });
    }

    function desCbcDecrypt(input, key, start) {
        const sp = desBoxes();
        const roundKeys = desRoundKeys(key).reverse();
        const output = new Uint8Array(input.length);
        const source = viewOf(input);
        const target = viewOf(output);
        const first = viewOf(start);
        let chainHigh = first.getUint32(0), chainLow = first.getUint32(4);
        for (let offset = 0; offset < input.length; offset += 8) {
            const high = source.getUint32(offset), low = source.getUint32(offset + 4);
            let [left, right] = pick(high, low, IP);
            for (const roundKey of roundKeys) {
                let mixed = 0;
                for (let box = 0; box < 8; box++) {
                    const turn = (4 * box + 5) & 31;
                    const six = ((right << turn) | (right >>> (32 - turn))) & 63;
                    mixed ^= sp[box][six ^ roundKey[box]];
                }
                [left, right] = [right, left ^ mixed];
            }
            const [clearHigh, clearLow] = pick(right, left, FP);
            target.setUint32(offset, (clearHigh ^ chainHigh) >>> 0);
            target.setUint32(offset + 4, (clearLow ^ chainLow) >>> 0);
            chainHigh = high;
            chainLow = low;
        }
        return output;
    }

    function crc16(bytes) {
        let crc = 0;
        for (const byte of bytes) {
            crc ^= byte << 8;
            for (let bit = 0; bit < 8; bit++) {
                crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
            }
        }
        return crc;
    }

    // 32 bytes in the header and 16 after it are not a part of the program.
    function officialParts(clear) {
        const parts = [clear.subarray(0, 0x80), clear.subarray(0xa0, 0x100), clear.subarray(0x110)];
        const program = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
        let offset = 0;
        for (const part of parts) {
            program.set(part, offset);
            offset += part.length;
        }
        return program;
    }

    // The start of the program in an official file, or null: enough to tell
    // which radio the file is for, without decrypting all of it.
    function officialKind(bytes) {
        if (!bytes || bytes.length % 8 || bytes.length < 0x200) return null;
        return kind(officialParts(desCbcDecrypt(bytes.slice(0, 0x130), OFFICIAL_KEY, OFFICIAL_START)));
    }

    // The program inside an official file. Throws on a damaged one.
    function official(bytes) {
        const clear = desCbcDecrypt(bytes, OFFICIAL_KEY, OFFICIAL_START);
        const extra = clear[clear.length - 1];
        if (extra < 1 || extra > 8 ||
            !clear.subarray(clear.length - extra).every(value => value === extra)) {
            throw tk11Error("TK11_DAMAGED", "padding");
        }
        const end = clear.length - extra - 2;
        if (crc16(clear.subarray(0, end)) !== viewOf(clear).getUint16(end, true)) {
            throw tk11Error("TK11_DAMAGED", "CRC");
        }
        return officialParts(clear.subarray(0, end));
    }

    // ---------------------------------------------
    // The files
    // ---------------------------------------------

    // The file is meant for a TK11, whatever its form.
    function isProgram(bytes) {
        return Boolean(kind(bytes) || officialKind(bytes));
    }

    // What is wrong in a plain F4HWN image, or null: the parts of it the
    // bootloaders and the radio rely on. An official program has other values.
    function check(plain) {
        if (plain.length < 0x100) return "header";
        if (plain.length > IMAGE_MAX) return `size ${plain.length} > ${IMAGE_MAX}`;
        const view = viewOf(plain);
        const stack = view.getUint32(0, true);
        if (stack <= RAM_START || stack > RAM_END) return "stack pointer";
        for (let number = 1; number < 32; number++) {
            if ((number >= 7 && number <= 10) || number === 13) continue;   // reserved by the Cortex-M3
            const vector = view.getUint32(number * 4, true);
            const address = (vector & ~1) >>> 0;
            if (!(vector & 1) || address < BASE + 0x100 || address >= BASE + plain.length) {
                return `vector ${number}`;
            }
        }
        const blank = (from, to) => plain.subarray(from, to).every(value => value === 0xff);
        if (!blank(0x80, 0x8c) || !blank(0x98, 0x9c)) return "header 0x80";
        const fixed = fromHex("0000100000001a0012020001");
        if (!fixed.every((value, index) => plain[0x8c + index] === value)) return "header 0x8C";
        return null;
    }

    function contains(bytes, text) {
        return new TextDecoder("latin1").decode(bytes).includes(text);
    }

    // The program of a file: { data, kind, official }. Throws when the file is
    // damaged, or is not for a TK11.
    function read(bytes) {
        const form = kind(bytes);
        if (form) {
            if (form === "encrypted" && bytes.length % 4) throw tk11Error("TK11_DAMAGED", "size");
            const plain = form === "plain" ? bytes : decrypt(bytes);
            const problem = check(plain);
            if (problem) throw tk11Error("TK11_DAMAGED", problem);
            if (contains(plain, "F4HWN") && !contains(plain, LAYOUT_MARK)) throw tk11Error("TK11_LAYOUT");
            return { data: bytes, kind: form, official: false };
        }
        if (!officialKind(bytes)) throw tk11Error("TK11_NOT_PROGRAM");
        const data = official(bytes);
        return { data, kind: kind(data), official: true };
    }

    function padded(data) {
        const whole = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK).fill(0xff);
        whole.set(data);
        return whole;
    }

    // The file in the form this bootloader needs, in whole blocks. An official
    // file that the user gives is never converted: it is made for one version of
    // the radio. Only the one of the factory restore is (factory), which is known,
    // but was never tried behind a 4.x.
    function forBootloader(bytes, major, { factory = false } = {}) {
        const wanted = WANTED[major];
        if (!wanted) throw tk11Error("TK11_BOOTLOADER", major);
        if (factory && major === 4) throw tk11Error("TK11_FACTORY_UNTRIED", major);
        const program = read(bytes);
        const converted = program.kind !== wanted;
        if (converted && program.official && !factory) throw tk11Error("TK11_OFFICIAL_MISMATCH", major);
        let data = program.data;
        if (converted) data = wanted === "plain" ? decrypt(data) : encrypt(padded(data));
        return { data: padded(data), form: wanted, converted, official: program.official };
    }

    // The image for a multiboot slot. The slots hold plain images, also on a
    // radio that runs an encrypted program: the firmware encrypts while it copies.
    function forSlot(bytes) {
        const program = read(bytes);
        if (program.official) throw tk11Error("TK11_NO_MULTIBOOT");
        const plain = program.kind === "plain" ? program.data : decrypt(program.data);
        if (!contains(plain, MULTIBOOT_MARK)) throw tk11Error("TK11_NO_MULTIBOOT");
        return plain;
    }

    // ---------------------------------------------
    // The session with the bootloader
    // ---------------------------------------------

    // One of these, chosen by the computer: the AES key, then what the random
    // code of the radio is combined with.
    const SESSION_KEYS = [
        "e16e0d29e0c83418987f9433f5ff620e14b7a2be0223e259b2066d8886977e36",
        "a8ef4f917688c5c1487f2a6a811e554d32c860dfce65ca302ec534aa5f88884b",
        "1357cc24d138a57799dd0eec5b9a18f9fb149d4c45e7d7a95aa64bc22765a8c0",
        "67ec7c38cefa9edb38bb89b58986eb1a2f9a34bcec302bc6c5b6bc552c166dc9",
        "734dd8ac84c0c422cbca28fec88564734bfe35582436578014e970ed8dab9ea0",
        "97a387567b234b55c921cd82f65f0087e8ab4e0e344cb5a0b1e7db7a05d468c3",
        "08ea3a7dc8a6e961b7061f7e52ec8e6d5f6f2ecd835d760b5c1e78f0be1a8787",
        "4fd9d7243916543c23ad995937e4bb7ca10be7032960c6d5dcbdc6b4ecfbe31a",
        "7f67480570ba5254d7cee59ca2a483b596858cdf59454a5fa84faa3663748b8d",
        "4e324c565e32be8a6aaf26d9ff37ee873d680b15a6274c72bc3313a183f1372b",
        "a1d6c61c8c5c2281dc7e371ca3c3f168925eb778232e8b4b1f06a582498b2149",
        "11e065ed3f9e8b96bae61f79a7d8a3178b67978471fbd371dcf44ed92f56562d",
        "f0240e02ed5da965539d815306f2d34bc6116bd5bea38673746205ee534d589f",
        "c4636958e1830f23c6d9ce15b2ddc35a5b7237ddb9c5290e15519018ceacba76",
        "bf9862d680f948195f5c90545e1d85788172ea14916b606855ff2aabe52e993c",
        "b0d93af7761a50cacb966eb8a805bcbb916c50fb9e480693b155b2e555cb780a"
    ].map(fromHex);

    // What the connection message carries: a mark that comes back in every
    // block, the version as the bootloader announced it, and the key chosen.
    function connection(rawVersion) {
        const random = crypto.getRandomValues(new Uint8Array(5));
        const mark = random.slice(0, 4);
        const key = random[4] % SESSION_KEYS.length;
        const data = new Uint8Array(24);
        data.set(mark);
        data.set(rawVersion.subarray(0, 16), 4);
        data[20] = key;
        return { mark, key, data };
    }

    // A 4.00.03 speaks an older protocol, described by troilus, who flashed a
    // radio with it: https://github.com/armel/uv-tk11-firmware-custom/issues/1.
    // Its connection is shorter and has no key. Which other 4.x speak it is not
    // known, so they are asked in both ways. This one needs no answer to that.
    const OLDER_KNOWN = "4.00.03";

    function olderConnection(rawVersion) {
        const data = new Uint8Array(20);
        viewOf(data).setUint32(0, 0x1234, true);
        data.set(rawVersion.subarray(0, 16), 4);
        return data;
    }

    // The program as it goes through the cable: AES-128-CBC over all of its
    // blocks. Web Crypto adds one block of padding, which is left out.
    async function sessionEncrypt(data, key, radioCode) {
        const secret = SESSION_KEYS[key];
        const start = Uint8Array.from(secret.subarray(16), (value, index) => value ^ radioCode[index]);
        const aes = await crypto.subtle.importKey(
            "raw", secret.slice(0, 16), { name: "AES-CBC" }, false, ["encrypt"]);
        const output = await crypto.subtle.encrypt({ name: "AES-CBC", iv: start }, aes, data);
        return new Uint8Array(output).subarray(0, data.length);
    }

    window.UVStudioTk11Firmware = Object.freeze({
        BLOCK,
        IMAGE_MAX,
        kind,
        isProgram,
        encrypt,
        decrypt,
        official,
        check,
        read,
        forBootloader,
        forSlot,
        connection,
        olderConnection,
        OLDER_KNOWN,
        sessionEncrypt
    });
})();
