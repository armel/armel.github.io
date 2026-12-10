# F4HWN external Flash maps

This directory contains the official, dependency-free and bilingual
(French/English) external-Flash maps for F4HWN. The switch in the page header
selects either:

- UV-K1 / UV-K5 V3: 2 MiB PY25Q16;
- UV-K10 Pro: 4 MiB BY25Q32ES, displayed as two 2 MiB rows.

The UV-K1 / UV-K5 V3 map keeps the coordinated Sonic 4K allocation. F4HWN
stops at `0x1DDFFF`, and Sonic 4K owns `0x1DE000` through `0x1FFFFF`.
Its 64 classic overlay-app slots of 8 KiB take `0x102000`–`0x181FFF`. From API
level 5, 16 big slots of 16 KiB sit right below the firmware assets, at
`0x18A000`–`0x1C9FFF` (slots 64 to 79, numbered downward as on the UV-K10
Pro), above the two sectors reserved for the APRS log, `0x188000`–`0x189FFF`;
`0x182000`–`0x187FFF` stays free.

The UV-K10 Pro map has no Sonic area. The blank end of its stock half reserves
the offline GPS map at `0x160000`–`0x1FFFFF` (640 KiB, five zoom levels) and,
right below it, 32 big overlay-app slots of 16 KiB at `0x0E0000`–`0x15FFFF`
(numbered downward, so that the area can grow without moving an installed
app; the APRS log below them would move). The firmware's APRS log takes the
two sectors right below them, `0x0DE000`–`0x0DFFFF`. The calibration restore
staging area takes `0x0B0000`–`0x0B1FFF` (the copy, then the recovery
marker).
Its upper 2 MiB half is compacted instead of reproducing the UV-K1 gaps:

- boot logo: `0x200000`–`0x200FFF`;
- RX/TX log: `0x201000`–`0x208FFF`;
- multiboot slots, config banks and state: `0x20A000`–`0x2EBFFF`;
- 128 active overlay-app slots: `0x2EC000`–`0x3EBFFF` (1 MiB);
- 5 firmware-asset areas: `0x3EC000`–`0x3FFFFF` (80 KiB).

Only one 4 KiB alignment sector remains unused in the upper half. The UV-K10
Pro exposes all 128 overlay slots of 8 KiB, and the firmware assets occupy the
physical end of the Flash. These addresses are used by both the K10 firmware
and UV Studio.

Open `index.html` directly, or serve the repository locally:

```sh
python3 -m http.server
```

Then open `http://localhost:8000/flash-map/`.

## Updating the maps

The UV-K1 / UV-K5 V3 data is in `FLASH_MAP_K1` in `flash-map.js`. The UV-K10
Pro data is in `FLASH_MAP_K10` in `flash-map-k10.js`. Shared UI strings and
model-specific introductions are in `I18N` in `flash-map.js`.

1. Check the source files listed in the page footer for the selected model.
2. Update the affected ranges and both `fr`/`en` descriptions.
3. Update the selected map's `meta.updated` value.
4. Run `node --check` on both JavaScript files.
5. Open the page and verify both models and both languages at desktop and
   mobile widths.

Ranges are inclusive. Sizes, slot boundaries, overview proportions and the
two-row K10 layout are calculated by JavaScript.
