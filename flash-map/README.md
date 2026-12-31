# F4HWN external Flash maps

This directory contains the official, dependency-free and bilingual
(French/English) Flash maps for F4HWN. The buttons in the page header select
one of the three radios (`?model=k1`, `k10` or `tk11` in the address):

- UV-K1 / UV-K5 V3: 2 MiB PY25Q16;
- UV-K10 Pro: 4 MiB BY25Q32ES, displayed as two 2 MiB rows;
- Quansheng TK11: the 2 MiB Flash of the AP8048, which also holds the
  bootloader and the running program.

The UV-K1 / UV-K5 V3 map keeps the coordinated Sonic 4K allocation. F4HWN
stops at `0x1DDFFF`, and Sonic 4K owns `0x1DE000` through `0x1FFFFF`.
Overlay apps live in a pool of 192 pages of 4 KiB (768 KiB, 96 apps at most),
as on the UV-K10 Pro: pages 0 to 127 at `0x102000`–`0x181FFF`, and pages 128
to 191 right below the firmware assets, at `0x18A000`–`0x1C9FFF` (numbered
downward), above the two sectors reserved for the APRS log,
`0x188000`–`0x189FFF`; `0x182000`–`0x187FFF` stays free. Slot n is the app
whose header is page n; the page map in that header lists the app's other
pages, anywhere in the pool.

The UV-K10 Pro map has no Sonic area. The blank end of its stock half reserves
the offline GPS map at `0x160000`–`0x1FFFFF` (640 KiB, five zoom levels).
Overlay apps live in a pool of 384 pages of 4 KiB (1.5 MiB, 192 apps at most):
pages 256 to 383 right below the GPS map at `0x0E0000`–`0x15FFFF` (numbered
downward, so that the pool can grow without moving an installed app; the APRS
log below it would move), and pages 0 to 255 at `0x2EC000`–`0x3EBFFF`. Slot n
is the app whose header is page n; the page map in that header lists the
app's other pages (code, assets past the header page, record log), anywhere
in the pool. UV Studio picks the free pages; nothing is ever moved. The
firmware's APRS log takes the two sectors right below the pool,
`0x0DE000`–`0x0DFFFF`. The calibration restore staging area takes
`0x0B0000`–`0x0B1FFF` (the copy, then the recovery marker).
Its upper 2 MiB half is compacted instead of reproducing the UV-K1 gaps:

- boot logo: `0x200000`–`0x200FFF`;
- RX/TX log: `0x201000`–`0x208FFF`;
- multiboot slots, config banks and state: `0x20A000`–`0x2EBFFF`;
- app pool, pages 0 to 255: `0x2EC000`–`0x3EBFFF` (1 MiB);
- 5 firmware-asset areas: `0x3EC000`–`0x3FFFFF` (80 KiB).

Only one 4 KiB sector remains unused in the upper half, and the firmware
assets occupy the physical end of the Flash. These addresses are used by both
the K10 firmware and UV Studio.

The TK11 map follows `App/driver/flash_layout.h` (`LAYOUT_VERSION` 2). The
program is executed in place at `0x008000` (188 KiB at most), and every update
over the cable erases up to `0x07FFFF`. The data of the original firmware stays
where it is (`0x080000`–`0x0A0FFF`, `0x0C5000`–`0x0C8FFF` and from `0x1FC000`);
its logo, at `0x156000`, gives way to slot 2. F4HWN takes the rest:

- directory, calibration, logo and multiboot state: `0x0B0000`–`0x0B4FFF`;
- RX/TX log (reserved), APRS log and workspace: `0x0B5000`–`0x0BFFFF`;
- 3 slots of 192 KiB, M, 1 and 2: `0x0C9000`–`0x158FFF`;
- 3 configs of 44 KiB, M, 1 and 2: `0x159000`–`0x179FFF`;
- app pool, 129 pages of 4 KiB (516 KiB, 96 apps at most):
  `0x17A000`–`0x1FAFFF`, then the resume journal of the apps, one sector.

There is no firmware-asset area: the fonts, menus and QR codes are in the
program. Only `0x0C0000`–`0x0C4FFF` (20 KiB) is free.

Open `index.html` directly, or serve the repository locally:

```sh
python3 -m http.server
```

Then open `http://localhost:8000/flash-map/`.

## Updating the maps

The UV-K1 / UV-K5 V3 data is in `FLASH_MAP_K1` in `flash-map.js`. The UV-K10
Pro data is in `FLASH_MAP_K10` in `flash-map-k10.js`, and the TK11 data in
`FLASH_MAP_TK11` in `flash-map-tk11.js`. Shared UI strings and model-specific
introductions are in `I18N` in `flash-map.js`, and the source files in
`SOURCE_LINKS`: those of the TK11 have no link until its repository is public.

1. Check the source files listed in the page footer for the selected model.
2. Update the affected ranges and both `fr`/`en` descriptions.
3. Update the selected map's `meta.updated` value.
4. Run `node --check` on the three JavaScript files.
5. Open the page and verify the three models and both languages at desktop
   and mobile widths.

Ranges are inclusive. Sizes, slot boundaries, overview proportions and the
two-row K10 layout are calculated by JavaScript.
