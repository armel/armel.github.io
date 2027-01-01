# UV Studio

UV Studio is a unified browser-based workspace for compatible Quansheng UV-K1,
UV-K5 V3, UV-K10 Pro and TK11 radios. It combines the live display and remote control features of
K5Viewer with the firmware and maintenance tools of UVTools2 in one interface.
Communication with the radio is performed directly through the Web Serial API.
No installation, server, dependency, or build step is required.

[Open UV Studio](https://armel.github.io/uvstudio/)

## Features

- Real-time 128 × 64 radio display
- Virtual UV-K1 and UV-K5 keypads with short- and long-press support
- RF activity log with live entries, session markers, and analytics
- Firmware flashing from a local binary file or a URL
- Back up and restore model-specific calibration data (legacy 512-byte EEPROM
  format on UV-K1/K5 V3, full RFPARA container on UV-K10 Pro, both the settings
  of Fusion and the data of the original firmware on TK11)
- Upload and download custom 128 × 64 boot logos
- Export the latest RF Log activities as CSV
- Light and dark themes
- Global serial connection and operation status
- Interface translations for ten languages
- A single consistent interface for viewing, control, and maintenance

## Requirements

- A compatible Quansheng UV-K1, UV-K5 V3, UV-K10 Pro or TK11 radio
- A data-capable USB serial cable
- A desktop browser with Web Serial support, such as Chrome, Brave, Edge, Opera, or Firefox 151+

## Safety

Flashing an incompatible or corrupted firmware image may leave the radio
unusable. Verify that the firmware matches the radio model and bootloader,
back up the calibration data first, and keep the cable connected until every
write operation is complete. UV-K10 Pro calibration backups are bound to their
model, physical map and CRC; restore only a backup made from the same radio.

## Usage

### Live Viewer and RF Log

1. Connect the radio to the computer with the USB serial cable.
2. Open UV Studio and select Live Viewer.
3. Select Connect and choose the radio serial port.
4. Use the on-screen keypad or keyboard to control the radio.
5. Open RF Log to inspect live activity or analytics when supported by the firmware.
6. Select Disconnect before unplugging the cable.

### Firmware and maintenance tools

Use the navigation sidebar to flash firmware, manage calibration data,
manage the boot logo or external flash, restore a UV-K1 or UV-K5 V3 to its
reconstructed factory state while preserving calibration, or export the RF Log.
Follow the instructions
shown for the selected operation. Keep the radio in normal mode for maintenance
operations and use DFU mode only when flashing firmware.

### TK11

- **Experimental.** The support of the TK11 is experimental. Flashing it, or restoring
  its factory software, first asks the user to tick a box: at their own risk.
- **Flash.** The bootloaders 4.x and 5.x of the TK11 need an encrypted program, the
  6.x to 8.x a plain one. UV Studio reads which one answers and converts a F4HWN
  file when needed. Only 5.x and 6.x were tried on real radios with UV Studio. An official
  Quansheng file cannot be converted: choose the one made for the bootloader of the radio.
- **4.x bootloaders.** The 4.00.03 speaks an older update protocol. UV Studio asks a 4.x
  in both ways before it writes anything, and stops if none is answered. This follows the
  [report of a user](https://github.com/armel/uv-tk11-firmware-custom/issues/1) and was only
  tried on a simulated radio. The factory restore does not write its program to a 4.x.
- **Calibration.** The backup also holds the data of the original firmware, for
  safekeeping. A restore writes the 512 bytes Fusion uses, and never the rest.
- **Slots.** The TK11 has two besides slot M, of 188 KB each. The original
  firmware keeps its start-up picture in the place of slot 2. This picture, or
  whatever another firmware left in the way, is erased without a question, and the
  radio is restarted when Fusion needs it to make slot M or to bring its settings to
  their place.
- **Flash layout.** Fusion says how it shares the flash. UV Studio refuses a file
  or a radio with another layout than its own: it would write in the wrong place.
  Apps installed with an earlier layout cannot run any more: the next time an app
  is installed or removed, they go, with the pages that no app lists.
- **Apps.** The catalog reads the apps of the firmware repository of the TK11.
  While it cannot be read, it lists the apps of the UV-K1 that work on the TK11.
  The other ones use the chip of the UV-K1, or need the received audio. Flash Map
  has a version for each radio. Until then, the ACARS RX of the TK11 comes from
  `assets/apps/tk11/`: the UV-K1's receives nothing there. Once the repository of the
  TK11 is public, with its `archive/apps/v<version>/`, only that one is read, and
  `standIn` in `js/app-catalog.js` can go, with `assets/apps/tk11/`. The community
  apps are made for the other radios: only those declared to work on a TK11 are shown.
  A `.app` file can still be installed by hand.
- **RF Log.** As on the other radios, with Fusion and its RfLog menu set to ON. N/A
  in this menu means that another firmware left something in the place of the log.
- **Factory restore.** As on the other radios, the external flash comes first, then
  the original program. What Fusion stored is erased, but not its calibration nor
  the RF and APRS logs, and the original start-up picture is put back from the
  image in `assets/factory/`: Fusion has to run for that. The original program is the
  official 5.00.19, which comes with UV Studio: there is no file to choose. It is
  decrypted for the bootloaders that need a plain program. It starts on real radios
  with a 5.x and a 6.x bootloader. It also needs the data that the factory wrote in
  the radio: without them, UV Studio stops before it erases anything. Only Fusion
  can read them, so this is not checked when it does not run.
- **Not available.** The external flash can be backed up but not restored: the
  firmware of the TK11 does not offer it.

## Run locally

UV Studio is a static HTML, CSS, and JavaScript application. Open index.html
directly in a compatible browser. A local web server is not required.

## Project structure

- index.html — unified application markup
- css/core.css — shared design tokens, controls, and overlays
- css/studio.css — UV Studio shell and integration styles
- css/viewer.css — scoped live viewer, keypad, RF Log, and analytics styles
- css/tools.css — scoped firmware and maintenance tool styles
- js/studio-version.js — single public UV Studio version
- js/studio-preferences.js — resilient local and in-memory preference storage
- js/studio.js — navigation and application coordination
- js/studio-serial.js — exclusive serial-port ownership, operation locking, and connection state
- js/k5viewer.js — serial display protocol, keypad, RF Log, and analytics
- js/flash.js — firmware, calibration, and boot logo operations
- js/tk11-firmware.js — the forms of a TK11 program, and the session with its bootloader
- js/calibration-package.js — model-bound calibration backup container and CRC validation
- js/rf-log.js — RF Log packet parsing and CSV generation
- js/studio-i18n.js — shared translation engine and language preference
- js/app-dates.js — publication dates of the official apps, made by
  tools/app-dates.mjs from the firmware repositories
- locales/ — unified dictionaries for Studio, K5Viewer, and UVTools2
- tests/ — Node.js protocol, controller, locale, and static integration tests

Run the local test suite with `node --test tests/*.test.js`.

## Origin and attribution

UV Studio incorporates K5Viewer and UVTools2. Their original attribution notices
are retained in [NOTICE](NOTICE).

## License

Copyright 2026 Armel FAUVEAU.

UV Studio is licensed under the [Apache License 2.0](LICENSE). See
[NOTICE](NOTICE) for attribution information.
