"use strict";

/*
 * F4HWN external-flash map.
 *
 * Maintenance rule: physical ranges are inclusive. Update the selected map's
 * meta.updated value,
 * the constants/ranges below, and the bilingual labels together. The UI, sizes,
 * slot boundaries and overview proportions are generated from this data.
 */

const FLASH_MAP_K1 = {
  meta: {
    updated: "2026-12-15",
    flashSize: 0x200000,
    eraseSize: 0x1000,
    programSize: 0x100,
    ticks: [0x000000, 0x080000, 0x100000, 0x180000, 0x1FFFFF],
  },
  multiboot: {
    slotBase: 0x020000,
    slotStride: 0x020000,
    slotCount: 5,
    imageOffset: 0x001000,
    maxImageSize: 0x01D800,
    headerSize: 64,
    internalDestination: 0x08002800,
  },
  overview: [
    { id: "profile-0", start: 0x000000, end: 0x00FFFF, kind: "profile", target: "radio-data", short: { fr: "PM", en: "PM" } },
    { id: "cal-logo", start: 0x010000, end: 0x011FFF, kind: "shared", target: "calibration-logo", short: { fr: "Cal/Logo", en: "Cal/Logo" } },
    { id: "gap-low", start: 0x012000, end: 0x017FFF, kind: "free", target: "unused", short: { fr: "Libre", en: "Free" } },
    { id: "log", start: 0x018000, end: 0x01FFFF, kind: "log", target: "rxtx-log", short: { fr: "Log", en: "Log" } },
    { id: "slot-0", start: 0x020000, end: 0x03FFFF, kind: "slot", target: "slots", short: { fr: "SM", en: "SM" } },
    { id: "slot-1", start: 0x040000, end: 0x05FFFF, kind: "slot", target: "slots", short: { fr: "S1", en: "S1" } },
    { id: "slot-2", start: 0x060000, end: 0x07FFFF, kind: "slot", target: "slots", short: { fr: "S2", en: "S2" } },
    { id: "slot-3", start: 0x080000, end: 0x09FFFF, kind: "slot", target: "slots", short: { fr: "S3", en: "S3" } },
    { id: "slot-4", start: 0x0A0000, end: 0x0BFFFF, kind: "slot", target: "slots", short: { fr: "S4", en: "S4" } },
    { id: "profile-1", start: 0x0C0000, end: 0x0CFFFF, kind: "profile", target: "profiles", short: { fr: "P1", en: "P1" } },
    { id: "profile-2", start: 0x0D0000, end: 0x0DFFFF, kind: "profile", target: "profiles", short: { fr: "P2", en: "P2" } },
    { id: "profile-3", start: 0x0E0000, end: 0x0EFFFF, kind: "profile", target: "profiles", short: { fr: "P3", en: "P3" } },
    { id: "profile-4", start: 0x0F0000, end: 0x0FFFFF, kind: "profile", target: "profiles", short: { fr: "P4", en: "P4" } },
    { id: "mb-state", start: 0x100000, end: 0x101FFF, kind: "shared", target: "profiles", short: { fr: "États A/B", en: "States A/B" } },
    { id: "apps", start: 0x102000, end: 0x181FFF, kind: "apps", target: "apps", short: { fr: "Pool apps 0–127", en: "App pool 0–127" } },
    { id: "gap-apps", start: 0x182000, end: 0x187FFF, kind: "free", target: "unused", short: { fr: "Libre", en: "Free" } },
    { id: "aprs-log", start: 0x188000, end: 0x189FFF, kind: "log", target: "aprs-log", short: { fr: "APRS", en: "APRS" } },
    { id: "app-pool-high", start: 0x18A000, end: 0x1C9FFF, kind: "apps", target: "app-pool-high", short: { fr: "Pool apps 128–191", en: "App pool 128–191" } },
    { id: "fw-assets", start: 0x1CA000, end: 0x1DDFFF, kind: "assets", target: "fw-assets", short: { fr: "Assets FW", en: "FW assets" } },
    { id: "sonic-4k", start: 0x1DE000, end: 0x1FFFFF, kind: "sonic", target: "sonic-4k", short: { fr: "Sonic 4K", en: "Sonic 4K" } },
  ],
  sections: [
    {
      id: "radio-data", wide: true, range: [0x000000, 0x00FFFF],
      title: { fr: "Profil Main — canaux & paramètres", en: "Profile Main — channels & settings" },
      rows: [
        [0x000000, 0x003FFF, { fr: "1024 canaux mémoire × 16 octets", en: "1024 memory channels × 16 bytes" }],
        [0x004000, 0x007FFF, { fr: "Noms des 1024 canaux × 16 octets ; 10 caractères utilisés", en: "1024 channel names × 16 bytes; 10 characters used" }],
        [0x008000, 0x00880D, { fr: "Attributs de 1024 canaux + 7 VFO × 2 octets : bande, compander, listes de scan…", en: "Attributes for 1024 channels + 7 VFOs × 2 bytes: band, compander, scan lists…" }],
        [0x00880E, 0x00886D, { fr: "Noms des 24 listes de scan × 4 caractères", en: "Names of 24 scan lists × 4 characters" }],
        [0x00886E, 0x008FFF, { fr: "Non attribué dans le mapping actuel", en: "Unallocated in the current mapping" }],
        [0x009000, 0x0090DF, { fr: "7 bandes × 2 VFO × 16 octets", en: "7 bands × 2 VFOs × 16 bytes" }],
        [0x0090E0, 0x0090E6, { fr: "Configuration Fox Hunt", en: "Fox Hunt configuration" }],
        [0x0090E7, 0x009FFF, { fr: "Non attribué", en: "Unallocated" }],
        [0x00A000, 0x00A16F, { fr: "Paramètres F4HWN détaillés ci-dessous", en: "F4HWN settings detailed below" }],
        [0x00A170, 0x00A18D, { fr: "Non attribué / réserve", en: "Unallocated / reserved" }],
        [0x00A18E, 0x00A18F, { fr: "Réglage AprsRx (APRS RX en arrière-plan), détaillé ci-dessous", en: "AprsRx setting (background APRS RX), detailed below" }],
        [0x00A190, 0x00FFFF, { fr: "Non attribué / réserve", en: "Unallocated / reserved" }],
      ],
      record: [
        ["+00…03", { fr: "Fréquence RX", en: "RX frequency" }],
        ["+04…07", { fr: "Offset TX", en: "TX offset" }],
        ["+08", { fr: "Code RX", en: "RX code" }],
        ["+09", { fr: "Code TX", en: "TX code" }],
        ["+0A", { fr: "Types de codes", en: "Code types" }],
        ["+0B", { fr: "Modulation / shift", en: "Modulation / shift" }],
        ["+0C", { fr: "Puissance / BW / locks", en: "Power / BW / locks" }],
        ["+0D…0F", { fr: "DTMF / pas / réserve", en: "DTMF / step / reserved" }],
      ],
      recordTitle: { fr: "Structure d’un canal mémoire (16 octets)", en: "Memory-channel record layout (16 bytes)" },
      note: { fr: "Même structure pour tous les profils ; les profils 1 à 3 en sont des copies (0x0A0000+). La calibration et le logo restent partagés.", en: "Same layout for every profile; profiles 1 to 3 are copies of it (0x0A0000+). Calibration and logo stay shared." },
    },
    {
      id: "settings", range: [0x00A000, 0x00AFFF],
      title: { fr: "Paramètres F4HWN", en: "F4HWN settings" },
      rows: [
        [0x00A000, 0x00A00F, { fr: "Audio, SQL, TOT, locks, VOX, rétroéclairage, dual watch, état courant…", en: "Audio, SQL, TOT, locks, VOX, backlight, dual watch, current state…" }],
        [0x00A010, 0x00A01F, { fr: "Index des canaux/VFO affichés pour A et B, index NOAA", en: "Displayed channel/VFO indexes for A and B, NOAA indexes" }],
        [0x00A020, 0x00A027, { fr: "État du récepteur FM", en: "FM receiver state" }],
        [0x00A028, 0x00A087, { fr: "48 mémoires FM × 2 octets", en: "48 FM memories × 2 bytes" }],
        [0x00A088, 0x00A0A7, { fr: "Réservé", en: "Reserved" }],
        [0x00A0A8, 0x00A0C7, { fr: "Touches, scan, mot de passe, voix, correction RSSI, alarmes, Roger, VFO TX…", en: "Keys, scan, password, voice, RSSI correction, alarms, Roger, TX VFO…" }],
        [0x00A0C8, 0x00A0E7, { fr: "Deux lignes d’accueil de 16 octets ; la première sert aussi d’indicatif Fox Hunt", en: "Two 16-byte welcome lines; the first is also used as the Fox Hunt callsign" }],
        [0x00A0E8, 0x00A0F7, { fr: "Réglages et temporisations DTMF", en: "DTMF settings and timings" }],
        [0x00A0F8, 0x00A12F, { fr: "ANI, kill/revive et séquences DTMF up/down", en: "ANI, kill/revive and DTMF up/down sequences" }],
        [0x00A130, 0x00A137, { fr: "Liste de scan active, priorités, canal d’appel", en: "Active scan list, priorities, call channel" }],
        [0x00A138, 0x00A147, { fr: "Clé AES personnalisée", en: "Custom AES key" }],
        [0x00A148, 0x00A14F, { fr: "Réglages Spectrum", en: "Spectrum settings" }],
        [0x00A150, 0x00A157, { fr: "Restrictions TX, DTMF live, batterie, barre micro, rétroéclairage RX/TX", en: "TX restrictions, live DTMF, battery, microphone bar, RX/TX backlight" }],
        [0x00A158, 0x00A15F, { fr: "Options de build et paramètres spécifiques F4HWN", en: "Build options and F4HWN-specific settings" }],
        [0x00A160, 0x00A16F, { fr: "Chaîne de version du firmware", en: "Firmware version string" }],
        [0x00A18E, 0x00A18F, { fr: "AprsRx : écoute APRS dès la mise sous tension (0 / 1), puis le marqueur de format 0xA7 ; sans marqueur, le réglage vaut OFF", en: "AprsRx: APRS listening from power-on (0 / 1), then the format marker 0xA7; without the marker, the setting reads OFF" }],
      ],
      note: { fr: "AprsRx est lu et écrit directement par app/aprs.c (Fusion), hors du mapping EEPROM : la programmation par câble ne le voit pas. Chaque profil de config a le sien. Le reste du secteur 0x00A000 est actuellement réservé.", en: "AprsRx is read and written directly by app/aprs.c (Fusion), outside the EEPROM mapping: cable programming does not see it. Each config profile has its own. The remainder of sector 0x00A000 is currently reserved." },
    },
    {
      id: "calibration-logo", range: [0x010000, 0x011FFF],
      title: { fr: "Calibration et logo", en: "Calibration and logo" },
      rows: [
        [0x010000, 0x0100BF, { fr: "Tables de squelch UHF et VHF", en: "UHF and VHF squelch tables" }],
        [0x0100C0, 0x0100CF, { fr: "Calibration RSSI", en: "RSSI calibration" }],
        [0x0100D0, 0x01013F, { fr: "Calibration de puissance TX : 7 bandes × 16 octets (low/mid/high + réserve)", en: "TX power calibration: 7 bands × 16 bytes (low/mid/high + spare)" }],
        [0x010140, 0x01014B, { fr: "Calibration batterie", en: "Battery calibration" }],
        [0x010150, 0x010163, { fr: "Seuils VOX1, niveaux 0 à 9", en: "VOX1 thresholds, levels 0 to 9" }],
        [0x010168, 0x01017B, { fr: "Seuils VOX0, niveaux 0 à 9", en: "VOX0 thresholds, levels 0 to 9" }],
        [0x010188, 0x01018F, { fr: "Correction quartz, valeurs BK4819, gains volume et DAC", en: "Crystal correction, BK4819 values, volume and DAC gains" }],
        [0x011000, 0x011007, { fr: "En-tête du logo, réservé", en: "Reserved logo header" }],
        [0x011008, 0x011407, { fr: "Bitmap 128 × 64 monochrome au format ST7565", en: "128 × 64 monochrome bitmap in ST7565 format" }],
        [0x011408, 0x011FFF, { fr: "Reste du secteur logo, réservé", en: "Remainder of the logo sector, reserved" }],
      ],
      note: { fr: "Fenêtre de calibration réservée : 0x010000–0x0101FF (512 octets). Le logo actuel occupe le secteur 0x011000.", en: "Reserved calibration window: 0x010000–0x0101FF (512 bytes). The current logo occupies sector 0x011000." },
    },
    {
      id: "slots", wide: true, range: [0x020000, 0x0BFFFF],
      title: { fr: "Slots firmware multiboot", en: "Multiboot firmware slots" },
      slotSection: true,
      rows: [
        ["slot + 0x0000", "0x003F", { fr: "En-tête FMB1 de 64 octets : magic, version, flags, taille, CRC32, nom et version", en: "64-byte FMB1 header: magic, version, flags, size, CRC32, name and version" }],
        ["slot + 0x1000", "0x1E7FF", { fr: "Image binaire, 118 Kio maximum, destinée à la Flash interne 0x08002800", en: "Binary image, up to 118 KiB, targeting internal Flash at 0x08002800" }],
        ["slot + 0x1E800", "0x1FFFF", { fr: "Marge de 6 Kio après l’image maximale", en: "6 KiB spare area after the maximum image" }],
      ],
      note: { fr: "Slot 0 = backup du firmware « Main », écrit par le firmware (auto-sauvegarde au 1er boot après un flash normal) et protégé en écriture ; slots 1-4 gérés depuis UV Studio.", en: "Slot 0 = backup of the “Main” firmware, written by the firmware (self-backup on the first boot after a normal flash) and write-protected; slots 1-4 are managed from UV Studio." },
    },
    {
      id: "rxtx-log", range: [0x018000, 0x01FFFF],
      title: { fr: "Journal RX/TX", en: "RX/TX log" },
      rows: [
        [0x018000, 0x01FFFF, { fr: "Journal circulaire RX/TX : 1024 entrées × 32 octets", en: "Circular RX/TX log: 1024 entries × 32 bytes" }],
      ],
      note: { fr: "Depuis les versions strictement supérieures à v6.1.0, le journal est placé juste avant le slot Main afin de préserver une réserve Apps continue. Les versions v6.1.0 et antérieures utilisent 0x1E0000–0x1E7FFF.", en: "Firmware versions strictly newer than v6.1.0 place the log immediately before the Main slot to preserve a contiguous app reserve. Versions v6.1.0 and earlier use 0x1E0000–0x1E7FFF." },
    },
    {
      id: "profiles", range: [0x0C0000, 0x101FFF],
      title: { fr: "Banks de config — profils 1 à 4", en: "Config banks — profiles 1 to 4" },
      rows: [
        [0x0C0000, 0x0CFFFF, { fr: "Profil 1 : copie privée des canaux et paramètres (64 Kio ; empreinte réelle ~44 Kio)", en: "Profile 1: private copy of channels and settings (64 KiB; ~44 KiB used)" }],
        [0x0D0000, 0x0DFFFF, { fr: "Profil 2 : canaux et paramètres", en: "Profile 2: channels and settings" }],
        [0x0E0000, 0x0EFFFF, { fr: "Profil 3 : canaux et paramètres", en: "Profile 3: channels and settings" }],
        [0x0F0000, 0x0FFFFF, { fr: "Profil 4 : canaux et paramètres", en: "Profile 4: channels and settings" }],
        [0x100000, 0x100FFF, { fr: "Marqueur multiboot A « FMP3 » (24 octets) : génération, identité attendue du firmware (taille + CRC32), slot firmware et bank de config actifs, CRC32", en: "Multiboot marker A “FMP3” (24 bytes): generation, expected firmware identity (size + CRC32), active firmware slot and config bank, CRC32" }],
        [0x101000, 0x101FFF, { fr: "Marqueur multiboot B : même format, écrit en alternance avec A ; le plus récent valide fait foi", en: "Multiboot marker B: same format, written alternately with A; the newest valid one wins" }],
      ],
      note: { fr: "Le profil 0 réutilise la zone historique 0x000000 (aucune migration). Chaque slot est lié à son profil (slot 0 → profil 0, « Main »). La calibration reste partagée. Frontière du banking : tout accès physique < 0x010000 est redirigé dans la bank active. Un nouveau marqueur est vérifié dans le secteur inactif avant de remplacer l’ancien : une coupure laisse toujours un marqueur valide.", en: "Profile 0 reuses the historical region at 0x000000 (no migration). Each slot is bound to its profile (slot 0 → profile 0, “Main”). Calibration stays shared. Banking boundary: every physical access below 0x010000 is redirected into the active bank. A new marker is verified in the inactive sector before it supersedes the old one: a power loss always leaves a valid marker." },
    },
    {
      id: "apps", range: [0x102000, 0x181FFF],
      title: { fr: "Apps Overlay : pool de pages (pages 0 à 127)", en: "Overlay apps: page pool (pages 0 to 127)" },
      rows: [
        [0x102000, 0x161FFF, { fr: "Pages 0 à 95 : la page n est la page d’en-tête du slot n (96 apps au plus), ou une page d’une autre app quand ce slot est libre", en: "Pages 0 to 95: page n is the header page of slot n (96 apps at most), or a page of another app while that slot is free" }],
        [0x162000, 0x181FFF, { fr: "Pages 96 à 127 : pages des apps (code, assets, journal), page p en 0x102000 + p × 4 Kio", en: "Pages 96 to 127: app pages (code, assets, log), page p at 0x102000 + p × 4 KiB" }],
        ["en-tête + 0x0000", "0x003F", { fr: "En-tête FAP1 de 64 octets, version 2 : magic, versions hdr/ABI, taille code, CRC32, offset d’entrée, flags, nom, version, VMA de link (une version 1, celle des anciens slots fixes, n’est pas une app)", en: "64-byte FAP1 header, version 2: magic, hdr/ABI versions, code size, CRC32, entry offset, flags, name, version, link VMA (a version 1, from the former fixed slots, is no app)" }],
        ["en-tête + 0x0040", "0x004F", { fr: "Config de l’app (16 octets max), préservée entre lancements et écrite par le firmware à la sortie", en: "App config (up to 16 bytes), kept across launches and written by the firmware on exit" }],
        ["en-tête + 0x0050", "0x005F", { fr: "Nom de l’app propriétaire de la config (16 octets), conservé lors d’une mise à jour", en: "Name of the app owning the config (16 bytes), kept across an update" }],
        ["en-tête + 0x0060", "0x0063", { fr: "Position de l’app dans le menu Apps (0xFF : pas encore attribuée), puis réservé", en: "App position in the Apps menu (0xFF: not assigned yet), then reserved" }],
        ["en-tête + 0x0064", "0x00E7", { fr: "Table des pages (app_map_t) : CRC 16 bits, nombre de pages, puis les numéros des pages de l’app (64 au plus)", en: "Page map (app_map_t): 16-bit CRC, page count, then the numbers of the app’s pages (64 at most)" }],
        ["en-tête + 0x00E8", "0x00FF", { fr: "Réservé", en: "Reserved" }],
        ["en-tête + 0x0100", "0x0FFF", { fr: "Premiers assets de l’app (3840 octets, API niveau 2) : lus via asset_read, contrôlés par CRC au lancement", en: "First app assets (3840 bytes, API level 2): read through asset_read, CRC-checked at launch" }],
      ],
      note: { fr: "768 Kio en pages de 4 Kio : 128 pages ici (les 64 anciens slots classiques), 64 en 0x18A000–0x1C9FFF (les 16 anciens big slots, section suivante). Une app occupe sa page d’en-tête et les pages que liste sa table, n’importe où dans le pool et dans n’importe quel ordre : rien n’est jamais déplacé, le pool n’a pas besoin de défragmentation. UV Studio choisit les pages libres ; le firmware suit la table. Supprimer une app efface sa page d’en-tête : ses autres pages sont libres dès lors. Les anciennes données vocales de 0x102000–0x1C9FFF peuvent être restaurées par UV Studio si un retour au firmware d’origine l’exige.", en: "768 KiB in 4 KiB pages: 128 pages here (the 64 former classic slots), 64 at 0x18A000–0x1C9FFF (the 16 former big slots, next section). An app takes its header page and the pages its map lists, anywhere in the pool and in any order: nothing is ever moved, the pool never needs defragmenting. UV Studio picks the free pages; the firmware follows the map. Removing an app erases its header page: its other pages are free from then on. Legacy voice data in 0x102000–0x1C9FFF can be restored by UV Studio if returning to the factory firmware requires it." },
    },
    {
      id: "app-pool-high", range: [0x18A000, 0x1C9FFF],
      title: { fr: "Apps Overlay : pool de pages (pages 128 à 191)", en: "Overlay apps: page pool (pages 128 to 191)" },
      rows: [
        [0x18A000, 0x1C9FFF, { fr: "Pages 128 à 191, numérotées vers le bas : page 128 en 0x1C9000, page 191 en 0x18A000", en: "Pages 128 to 191, numbered downward: page 128 at 0x1C9000, page 191 at 0x18A000" }],
        ["app + 0x0000", "0x0FFF", { fr: "Offsets logiques d’une app, page par page à travers sa table : la page d’en-tête", en: "Logical offsets of an app, page by page through its map: the header page" }],
        ["app + 0x1000", "…", { fr: "Code : celui d’une app classique (4 Kio, copié dans l’overlay RAM) ou d’une app paginée comme Spectrum (racine + feuilles chargées une à une, 64 feuilles au plus)", en: "Code: that of a classic app (4 KiB, copied into the RAM overlay) or of a paged app such as Spectrum (root + leaves loaded one at a time, 64 leaves at most)" }],
        ["après le code", "…", { fr: "Assets au-delà des 3840 premiers octets (64 Kio au plus en tout)", en: "Assets past the first 3840 bytes (64 KiB at most in all)" }],
        ["à la fin", "…", { fr: "Journal rec_log de l’app : de 0 à 15 secteurs utilisés en anneau (flags bits 4 à 7)", en: "The app’s rec_log record log: 0 to 15 sectors used as a ring (flags bits 4 to 7)" }],
      ],
      note: { fr: "Juste sous les assets firmware. La numérotation descendante permet d’agrandir le pool vers le bas sans déplacer une app installée, en déplaçant le journal APRS qui le borde en 0x188000. Une app compte au plus 64 pages après sa page d’en-tête. Le journal rec_log est effacé à chaque installation ou mise à jour de l’app.", en: "Right below the firmware assets. Numbering downward lets the pool grow downward without moving an installed app, by moving the APRS log that borders it at 0x188000. An app has at most 64 pages past its header page. The rec_log record log is erased whenever the app is installed or updated." },
    },
    {
      id: "aprs-log", range: [0x188000, 0x189FFF],
      title: { fr: "Journal APRS", en: "APRS log" },
      rows: [
        [0x188000, 0x188FFF, { fr: "Secteur A : mot de génération (4 octets), puis les trames reçues à la suite", en: "Sector A: generation word (4 bytes), then the frames received, one after another" }],
        [0x189000, 0x189FFF, { fr: "Secteur B : même format. Le secteur de génération la plus haute reçoit les nouvelles trames ; une fois plein, l’autre est effacé et prend la génération suivante", en: "Sector B: same format. The sector with the higher generation takes the new frames; once it is full, the other one is erased and takes the next generation" }],
      ],
      note: { fr: "Journal de l’APRS RX résident de Fusion (app/aprs.c), au même format que sur l’UV-K10 Pro, alimenté en arrière-plan quand AprsRx est actif et pendant que l’app APRS RX tourne ; l’app le parcourt via aprs_ctl (API niveau 5). Chaque trame est un mot de début (0xA5, −RSSI en dBm, longueur), un mot de fin mis à 0 une fois la trame écrite, puis la trame AX.25 telle que reçue, FCS compris (330 octets max), complétée à un multiple de 4 octets ; environ 100 trames, conservées à l’extinction. Placé juste sous la page 191 du pool d’apps : étendre le pool vers le bas impose de le déplacer.", en: "Log of Fusion’s resident APRS RX (app/aprs.c), in the same format as on the UV-K10 Pro, fed in the background while AprsRx is on and while the APRS RX app runs; the app browses it through aprs_ctl (API level 5). Each frame is a start word (0xA5, −RSSI in dBm, length), a done word set to 0 once the frame is written, then the AX.25 frame as received, FCS included (330 bytes at most), padded to a multiple of 4 bytes; about 100 frames, kept across a switch-off. Placed right below page 191 of the app pool: growing the pool downward means moving it." },
    },
    {
      id: "fw-assets", range: [0x1CA000, 0x1DDFFF],
      title: { fr: "Assets firmware — polices, menus, QR", en: "Firmware assets — fonts, menus, QR" },
      rows: [
        [0x1CA000, 0x1CDFFF, { fr: "Zone du slot Main (slot 0)", en: "Zone of the Main slot (slot 0)" }],
        [0x1CE000, 0x1D1FFF, { fr: "Zone du slot 1", en: "Zone of slot 1" }],
        [0x1D2000, 0x1D5FFF, { fr: "Zone du slot 2", en: "Zone of slot 2" }],
        [0x1D6000, 0x1D9FFF, { fr: "Zone du slot 3", en: "Zone of slot 3" }],
        [0x1DA000, 0x1DDFFF, { fr: "Zone du slot 4", en: "Zone of slot 4" }],
        ["zone + 0x0000", "0x001F", { fr: "En-tête FWA1 de 32 octets, détaillé ci-dessous", en: "32-byte FWA1 header, detailed below" }],
        ["zone + 0x0020", "0x3FFF", { fr: "Section .fw_assets du firmware, octet pour octet (16352 octets max ; ~5,3 Kio en v7, la marge accueille par exemple d’autres polices)", en: "The firmware .fw_assets section, byte for byte (up to 16352 bytes; ~5.3 KiB in v7, the margin leaves room for e.g. more fonts)" }],
      ],
      recordTitle: { fr: "En-tête FWA1 (little endian) :", en: "FWA1 header (little endian):" },
      record: [
        ["+00", { fr: "magic « FWA1 »", en: "magic “FWA1”" }],
        ["+04", { fr: "version (1)", en: "version (1)" }],
        ["+06", { fr: "taille de l’en-tête (32)", en: "header size (32)" }],
        ["+08", { fr: "taille de la charge utile", en: "payload size" }],
        ["+0C", { fr: "CRC32 (zlib) de la charge utile", en: "payload CRC32 (zlib)" }],
        ["+10", { fr: "build-id GNU (MD5, 16 octets) du firmware", en: "GNU build-id (MD5, 16 bytes) of the firmware" }],
      ],
      note: { fr: "Depuis la v7, les polices, les noms de menus, les valeurs des sous-menus et les QR codes ne sont plus en Flash interne : chaque firmware lit ceux de son slot, seulement si l’en-tête, le CRC et le build-id correspondent exactement à sa build (écran vide sinon). UV Studio les écrit après le flash (commandes UART 0x0750–0x0757), en écrivant l’en-tête en dernier. La release .bin contient l’image suivie de ce pack et d’un trailer « FWAT » de 16 octets.", en: "Since v7, fonts, menu names, submenu values and QR codes are no longer in internal Flash: each firmware reads those of its slot, only if the header, CRC and build-id exactly match its build (blank screen otherwise). UV Studio writes them after flashing (UART commands 0x0750–0x0757), header last. The release .bin holds the image followed by this pack and a 16-byte “FWAT” trailer." },
    },
    {
      id: "sonic-4k", range: [0x1DE000, 0x1FFFFF],
      title: { fr: "Réservation d’interopérabilité — Sonic 4K", en: "Interoperability reservation — Sonic 4K" },
      rows: [
        [0x1DE000, 0x1EDFFF, { fr: "4096 canaux mémoire × 16 octets", en: "4096 memory channels × 16 bytes" }],
        [0x1EE000, 0x1FDFFF, { fr: "Noms des 4096 canaux × 16 octets", en: "4096 channel names × 16 bytes" }],
        [0x1FE000, 0x1FFFFF, { fr: "Attributs des 4096 canaux × 2 octets", en: "Attributes for 4096 channels × 2 bytes" }],
      ],
      note: { fr: "Zone réservée à Sonic 4K à la suite d’un accord de coordination avec Robby. F4HWN ne doit ni l’allouer à ses apps overlay ni y écrire. Le dernier segment contient exactement 4096 attributs : d’éventuels enregistrements supplémentaires, notamment ceux des VFO, doivent rester ailleurs afin de ne pas dépasser 0x1FFFFF.", en: "Area reserved for Sonic 4K following a coordination agreement with Robby. F4HWN must neither allocate it to overlay apps nor write to it. The final segment holds exactly 4096 attributes: any additional records, including VFO records, must remain elsewhere to avoid crossing 0x1FFFFF." },
    },
    {
      id: "unused", multiRange: true, range: [0x012000, 0x187FFF],
      title: { fr: "Zones non attribuées", en: "Unallocated areas" },
      rows: [
        [0x012000, 0x017FFF, { fr: "Non attribué (24 Kio)", en: "Unallocated (24 KiB)" }],
        [0x182000, 0x187FFF, { fr: "Non attribué (24 Kio), entre les pages 0 à 127 du pool d’apps et le journal APRS", en: "Unallocated (24 KiB), between pages 0 to 127 of the app pool and the APRS log" }],
      ],
      note: { fr: "Deux zones non contiguës, 48 Kio au total, libres dans l’allocation coordonnée.", en: "Two non-contiguous areas, 48 KiB in total, free in the coordinated allocation." },
    },
  ],
};

const I18N = {
  fr: {
    models: {
      k1: {
        eyebrow: "F4HWN · UV-K1 / UV-K5 V3 · Référence développeur",
        title: "Carte de la Flash externe UV-K1 / UV-K5 V3",
        subtitle: "PY25Q16 · 2 Mio · offsets physiques 0x000000 à 0x1FFFFF",
        sourceIntro: "cette carte est dérivée des constantes et des accès physiques du firmware.",
        mappingWarning: "Cette carte décrit l’allocation de la v7 : 0x012000–0x017FFF reste libre, le journal RX/TX occupe 0x018000–0x01FFFF, les apps forment un pool de 192 pages de 4 Kio (768 Kio, 96 apps au plus) : pages 0 à 127 jusqu’à 0x181FFF, 0x182000–0x187FFF reste libre, le journal APRS occupe 0x188000–0x189FFF, les pages 128 à 191 occupent 0x18A000–0x1C9FFF, les assets firmware occupent 0x1CA000–0x1DDFFF, puis Sonic 4K occupe 0x1DE000–0x1FFFFF.",
      },
      k10: {
        eyebrow: "F4HWN · UV-K10 Pro · Référence développeur",
        title: "Carte de la Flash externe UV-K10 Pro",
        subtitle: "BY25Q32ES · 4 Mio · offsets physiques 0x000000 à 0x3FFFFF",
        sourceIntro: "cette carte officielle est issue d’un travail collaboratif entre Armel (F4HWN) et Johan (F4WAT), consolidant le portage F4HWN UV-K10 Pro et le relevé de la Flash d’origine.",
        mappingWarning: "Allocation officielle UV-K10 Pro compactée : la banque de config 0 reste en 0x000000 et la calibration usine en 0x020000 reste protégée. La carte GPS hors ligne occupe 640 Kio en 0x160000–0x1FFFFF. Les apps forment un pool de 384 pages de 4 Kio (1,5 Mio, 192 apps au plus) : 128 pages juste sous la carte, en 0x0E0000–0x15FFFF, au-dessus du journal APRS (0x0DE000–0x0DFFFF), et 256 pages en 0x2EC000–0x3EBFFF, après le logo (0x200000), les journaux, le multiboot et les profils de la moitié F4HWN. Les assets terminent la Flash en 0x3EC000–0x3FFFFF et aucune zone Sonic n’est réservée. Le firmware K10 et UV Studio utilisent ces adresses.",
      },
      tk11: {
        eyebrow: "F4HWN · Quansheng TK11 · Référence développeur",
        title: "Carte de la Flash TK11",
        subtitle: "Flash SPI de l’AP8048 · 2 Mio · offsets physiques 0x000000 à 0x1FFFFF",
        sourceIntro: "cette carte est dérivée des constantes du portage F4HWN TK11 et du relevé de la Flash d’origine.",
        mappingWarning: "Cette carte décrit l’allocation numéro 2 de F4HWN Fusion pour le TK11 : la Flash porte aussi le bootloader et le programme actif, exécuté sur place en 0x008000. Trois slots de 192 Kio occupent 0x0C9000–0x158FFF, trois configs de 44 Kio 0x159000–0x179FFF, et les apps un pool de 129 pages de 4 Kio (516 Kio, 96 apps au plus) en 0x17A000–0x1FAFFF. Les données et la calibration d’usine, le son d’origine et la fin de la Flash, à partir de 0x1FC000, restent en place.",
      },
    },
    overviewTitle: "Vue globale",
    overviewSubtitle: "Effacement par secteurs de 4 Kio · programmation par pages de 256 octets",
    updated: "Mise à jour :",
    sourceTitle: "Sources :",
    address: "Adresses inclusives",
    size: "Taille",
    content: "Contenu",
    record: "Enregistrement",
    slot: "Slot",
    header: "Secteur header",
    image: "Image",
    spare: "Réserve",
    legend: { boot: "Bootloader", program: "Firmware actif", erased: "Effacé à chaque mise à jour", cal: "Calibration usine", stock: "Données stock", shared: "Données partagées", profile: "Config par profil", slot: "Images multiboot", apps: "Apps actives", "apps-reserve": "Extension Apps réservée", assets: "Assets firmware", sonic: "Réservé Sonic 4K", log: "Journaux", free: "Non attribué" },
  },
  en: {
    models: {
      k1: {
        eyebrow: "F4HWN · UV-K1 / UV-K5 V3 · Developer reference",
        title: "UV-K1 / UV-K5 V3 external Flash map",
        subtitle: "PY25Q16 · 2 MiB · physical offsets 0x000000 to 0x1FFFFF",
        sourceIntro: "this map is derived from the firmware constants and physical accesses.",
        mappingWarning: "This map describes the v7 allocation: 0x012000–0x017FFF remains free, the RX/TX log occupies 0x018000–0x01FFFF, apps form a pool of 192 pages of 4 KiB (768 KiB, 96 apps at most): pages 0 to 127 end at 0x181FFF, 0x182000–0x187FFF remains free, the APRS log occupies 0x188000–0x189FFF, pages 128 to 191 occupy 0x18A000–0x1C9FFF, firmware assets occupy 0x1CA000–0x1DDFFF, then Sonic 4K occupies 0x1DE000–0x1FFFFF.",
      },
      k10: {
        eyebrow: "F4HWN · UV-K10 Pro · Developer reference",
        title: "UV-K10 Pro external Flash map",
        subtitle: "BY25Q32ES · 4 MiB · physical offsets 0x000000 to 0x3FFFFF",
        sourceIntro: "this official map is the result of a collaboration between Armel (F4HWN) and Johan (F4WAT), consolidating the UV-K10 Pro F4HWN port and the factory Flash survey.",
        mappingWarning: "Official compacted UV-K10 Pro allocation: config bank 0 stays at 0x000000 and factory calibration at 0x020000 remains protected. The offline GPS map occupies 640 KiB at 0x160000–0x1FFFFF. Apps form a pool of 384 pages of 4 KiB (1.5 MiB, 192 apps at most): 128 pages right below the map, at 0x0E0000–0x15FFFF, above the APRS log (0x0DE000–0x0DFFFF), and 256 pages at 0x2EC000–0x3EBFFF, after the logo (0x200000), the logs, the multiboot and the profiles of the F4HWN half. Assets end the Flash at 0x3EC000–0x3FFFFF and no Sonic area is reserved. The K10 firmware and UV Studio use these addresses.",
      },
      tk11: {
        eyebrow: "F4HWN · Quansheng TK11 · Developer reference",
        title: "TK11 Flash map",
        subtitle: "AP8048 SPI Flash · 2 MiB · physical offsets 0x000000 to 0x1FFFFF",
        sourceIntro: "this map is derived from the constants of the F4HWN TK11 port and from the survey of the original Flash.",
        mappingWarning: "This map describes allocation number 2 of F4HWN Fusion for the TK11: the Flash also holds the bootloader and the running program, executed in place at 0x008000. Three slots of 192 KiB occupy 0x0C9000–0x158FFF, three configs of 44 KiB 0x159000–0x179FFF, and apps a pool of 129 pages of 4 KiB (516 KiB, 96 apps at most) at 0x17A000–0x1FAFFF. The factory data and calibration, the original sound and the end of the Flash, from 0x1FC000, stay in place.",
      },
    },
    overviewTitle: "Overview",
    overviewSubtitle: "4 KiB erase sectors · 256-byte program pages",
    updated: "Updated:",
    sourceTitle: "Sources:",
    address: "Inclusive addresses",
    size: "Size",
    content: "Contents",
    record: "Record",
    slot: "Slot",
    header: "Header sector",
    image: "Image",
    spare: "Spare",
    legend: { boot: "Bootloader", program: "Running firmware", erased: "Erased by every update", cal: "Factory calibration", stock: "Stock data", shared: "Shared data", profile: "Per-profile config", slot: "Multiboot images", apps: "Active apps", "apps-reserve": "Reserved app expansion", assets: "Firmware assets", sonic: "Reserved for Sonic 4K", log: "Logs", free: "Unallocated" },
  },
};

const FLASH_MAPS = { k1: FLASH_MAP_K1, k10: FLASH_MAP_K10, tk11: FLASH_MAP_TK11 };

// A source without a link is a file of a repository that is not public yet.
const SOURCE_LINKS = {
  k1: [
    ["App/driver/eeprom_compat.c", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/driver/eeprom_compat.c"],
    ["App/settings.c", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/settings.c"],
    ["App/driver/mb_flash.h", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/driver/mb_flash.h"],
    ["App/apps/app_overlay.h", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/apps/app_overlay.h"],
    ["App/fw_assets.h", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/fw_assets.h"],
    ["App/ui/welcome.c", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/ui/welcome.c"],
    ["App/app/rxtx_log.c", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/app/rxtx_log.c"],
    ["App/app/aprs.c", "https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/feature_update_v7/App/app/aprs.c"],
    ["Sonic/App/radio.h", "https://github.com/Robby69400/Sonic/blob/main/App/radio.h"],
  ],
  k10: [
    ["Portage F4HWN UV-K10 Pro", "https://github.com/armel/uv-k10pro-firmware-custom"],
    ["App/driver/eeprom_compat.c", "https://github.com/armel/uv-k10pro-firmware-custom/blob/main/App/driver/eeprom_compat.c"],
    ["App/driver/mb_flash.h", "https://github.com/armel/uv-k10pro-firmware-custom/blob/main/App/driver/mb_flash.h"],
    ["App/apps/app_overlay.h", "https://github.com/armel/uv-k10pro-firmware-custom/blob/main/App/apps/app_overlay.h"],
    ["App/fw_assets.h", "https://github.com/armel/uv-k10pro-firmware-custom/blob/main/App/fw_assets.h"],
    ["K10 Pro teardown · flash_mapping.md", "https://github.com/jdenoy/k10pro-teardown/blob/main/flash_mapping.md"],
  ],
  tk11: [
    ["App/driver/flash_layout.h"],
    ["App/driver/py25q16.c"],
    ["App/driver/mb_flash.h"],
    ["App/apps/app_overlay.h"],
    ["tk11/docs/tk11-factory-data.md"],
    ["fagci/tk11-fw · tk11-hardware.md", "https://github.com/fagci/tk11-fw/blob/HEAD/docs/tk11-hardware.md"],
  ],
};

let model;
let FLASH_MAP;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const text = (value, language) => typeof value === "string" ? value : value[language];
const rangeSize = (start, end) => end - start + 1;

function hex(value, width = 6) {
  if (typeof value === "string") return value;
  return `0x${value.toString(16).toUpperCase().padStart(width, "0")}`;
}

function formatSize(bytes, language) {
  if (bytes >= 1024 && bytes % 1024 === 0) return `${bytes / 1024} ${language === "fr" ? "Kio" : "KiB"}`;
  return `${bytes} ${language === "fr" ? "o" : bytes === 1 ? "byte" : "bytes"}`;
}

function make(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function getInitialLanguage() {
  const query = new URLSearchParams(window.location.search).get("lang");
  if (query === "fr" || query === "en") return query;
  let stored = null;
  try {
    stored = window.localStorage.getItem("f4hwn-flash-map-language");
  } catch (_) {
    // Some browsers restrict storage for file:// pages; language selection still works.
  }
  if (stored === "fr" || stored === "en") return stored;
  return navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
}

function getInitialModel() {
  const query = new URLSearchParams(window.location.search).get("model");
  if (Object.hasOwn(FLASH_MAPS, query)) return query;
  let stored = null;
  try {
    stored = window.localStorage.getItem("f4hwn-flash-map-model");
  } catch (_) {
    // The selector still works when storage is unavailable on file:// pages.
  }
  return Object.hasOwn(FLASH_MAPS, stored) ? stored : "k1";
}

function validateFlashMap(map, mapName) {
  let expectedStart = 0;
  for (const zone of map.overview) {
    if (zone.start !== expectedStart || zone.end < zone.start) {
      throw new Error(`Invalid ${mapName} overview range near ${zone.id}: expected ${hex(expectedStart)}, found ${hex(zone.start)}–${hex(zone.end)}`);
    }
    expectedStart = zone.end + 1;
  }
  if (expectedStart !== map.meta.flashSize) {
    throw new Error(`${mapName} overview covers ${hex(expectedStart)} bytes instead of ${hex(map.meta.flashSize)}`);
  }
}

function renderOverview(language) {
  const mapContainer = $("#memory-bar");
  mapContainer.replaceChildren();

  const rowSize = 0x200000;
  const rowCount = FLASH_MAP.meta.flashSize / rowSize;
  const narrowBelow = FLASH_MAP.meta.narrowBelow ?? 0;
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const rowStart = rowIndex * rowSize;
    const rowEnd = rowStart + rowSize - 1;
    const group = make("div", "memory-row-group");
    const row = make("div", narrowBelow ? "memory-row scaled" : "memory-row");

    for (const zone of FLASH_MAP.overview.filter((entry) => entry.start >= rowStart && entry.end <= rowEnd)) {
      const bytes = rangeSize(zone.start, zone.end);
      const button = make("button", `memory-segment kind-${zone.kind}`);
      button.type = "button";
      if (bytes < narrowBelow) button.classList.add("narrow");
      else button.style.flexGrow = String(bytes);
      button.dataset.target = zone.target;
      button.title = `${text(zone.short, language)} · ${hex(zone.start)}–${hex(zone.end)} · ${formatSize(bytes, language)}`;
      button.append(make("strong", "", text(zone.short, language)), make("span", "", formatSize(bytes, language)));
      row.append(button);
    }

    const ticks = make("div", "address-ticks mono");
    for (const offset of [0, 0x080000, 0x100000, 0x180000, 0x1FFFFF]) {
      ticks.append(make("span", "", hex(rowStart + offset)));
    }
    group.append(row, ticks);
    mapContainer.append(group);
  }

  const legend = $("#map-legend");
  legend.replaceChildren();
  const kindsInMap = new Set(FLASH_MAP.overview.map((zone) => zone.kind));
  for (const kind of ["boot", "program", "erased", "cal", "stock", "shared", "profile", "slot", "apps", "apps-reserve", "assets", "sonic", "log", "free"].filter((entry) => kindsInMap.has(entry))) {
    const item = make("span", "legend-item");
    item.append(make("i", `legend-swatch kind-${kind}`), document.createTextNode(I18N[language].legend[kind]));
    legend.append(item);
  }
}

function renderTable(section, language) {
  const table = make("table", "map-table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of [I18N[language].address, I18N[language].size, I18N[language].content]) {
    headRow.append(make("th", "", label));
  }
  head.append(headRow);
  table.append(head);

  const body = document.createElement("tbody");
  for (const [start, end, description] of section.rows) {
    const row = document.createElement("tr");
    row.append(make("td", "mono", `${typeof start === "object" ? text(start, language) : hex(start)}–${hex(end)}`));
    row.append(make("td", "", typeof start === "number" ? formatSize(rangeSize(start, end), language) : "—"));
    row.append(make("td", "", text(description, language)));
    body.append(row);
  }
  table.append(body);
  return table;
}

function renderSlots(panel, language) {
  const slots = make("div", "slot-grid");
  const mb = FLASH_MAP.multiboot;
  for (let index = 0; index < mb.slotCount; index += 1) {
    const start = mb.slotBase + index * mb.slotStride;
    const headerEnd = start + mb.imageOffset - 1;
    const imageStart = start + mb.imageOffset;
    const imageEnd = imageStart + mb.maxImageSize - 1;
    const end = start + mb.slotStride - 1;
    const isMain = index === 0;
    const card = make("article", isMain ? "slot-card slot-card-main" : "slot-card");
    const label = isMain ? `${I18N[language].slot} Main` : `${I18N[language].slot} ${index}`;
    card.append(make("h4", "", `${label} · ${hex(start)}–${hex(end)}`));
    const list = document.createElement("dl");
    const parts = [
      [I18N[language].header, `${hex(start)}–${hex(headerEnd)}`],
      [I18N[language].image, `${hex(imageStart)}–${hex(imageEnd)}`],
    ];
    if (imageEnd < end) parts.push([I18N[language].spare, `${hex(imageEnd + 1)}–${hex(end)}`]);
    for (const [label, value] of parts) {
      list.append(make("dt", "", `${label}:`), make("dd", "", value));
    }
    card.append(list);
    slots.append(card);
  }
  panel.append(slots);
}

function renderRecord(panel, section, language) {
  panel.append(make("p", "panel-note", text(section.recordTitle, language)));
  const layout = make("div", "record-layout");
  for (const [offset, description] of section.record) {
    const field = make("div", "record-field");
    field.append(make("b", "", offset), document.createTextNode(text(description, language)));
    layout.append(field);
  }
  panel.append(layout);
}

function renderSections(language) {
  const container = $("#detail-sections");
  container.replaceChildren();
  for (const section of FLASH_MAP.sections) {
    const panel = make("section", `detail-panel${section.wide ? " wide" : ""}`);
    panel.id = section.id;

    const heading = make("div", "panel-heading");
    const titleGroup = make("div", "");
    titleGroup.append(make("h3", "", text(section.title, language)));
    const rangeLabel = section.multiRange
      ? `${section.rows.length} ${language === "fr" ? "zones" : "areas"} · ${formatSize(section.rows.reduce((sum, [start, end]) => sum + rangeSize(start, end), 0), language)}`
      : `${hex(section.range[0])}–${hex(section.range[1])}`;
    heading.append(titleGroup, make("span", "panel-range", rangeLabel));
    panel.append(heading);

    if (section.slotSection) renderSlots(panel, language);
    panel.append(renderTable(section, language));
    if (section.record) renderRecord(panel, section, language);
    if (section.note) panel.append(make("p", "panel-note", text(section.note, language)));
    container.append(panel);
  }
}

function bindSegmentNavigation() {
  $$(".memory-segment").forEach((segment) => {
    segment.addEventListener("click", () => {
      $$(".detail-panel").forEach((panel) => panel.classList.remove("focused"));
      const target = document.getElementById(segment.dataset.target);
      if (!target) return;
      target.classList.add("focused");
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => target.classList.remove("focused"), 1800);
    });
  });
}

function applyTranslations(language) {
  document.documentElement.lang = language;
  const modelCopy = I18N[language].models[model];
  document.title = modelCopy.title;
  $$('[data-i18n]').forEach((element) => {
    const key = element.dataset.i18n;
    element.textContent = modelCopy[key] ?? I18N[language][key];
  });
  $$("[data-language]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.language === language));
  });
  $$("[data-model]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.model === model));
  });
  $("#map-updated").dateTime = FLASH_MAP.meta.updated;
  $("#map-updated").textContent = FLASH_MAP.meta.updated;

  const sources = $("#source-links");
  sources.replaceChildren();
  for (const [label, href] of SOURCE_LINKS[model]) {
    const item = document.createElement("li");
    const link = make(href ? "a" : "span", "", label);
    if (href) link.href = href;
    item.append(link);
    sources.append(item);
  }
}

function render(language) {
  applyTranslations(language);
  renderOverview(language);
  renderSections(language);
  bindSegmentNavigation();
}

let language = getInitialLanguage();
model = getInitialModel();
FLASH_MAP = FLASH_MAPS[model];
for (const [mapName, map] of Object.entries(FLASH_MAPS)) validateFlashMap(map, mapName);
render(language);

$$("[data-language]").forEach((button) => {
  button.addEventListener("click", () => {
    language = button.dataset.language;
    try {
      window.localStorage.setItem("f4hwn-flash-map-language", language);
    } catch (_) {
      // Keep the selected language for this page even if persistence is unavailable.
    }
    render(language);
  });
});

$$("[data-model]").forEach((button) => {
  button.addEventListener("click", () => {
    model = button.dataset.model;
    FLASH_MAP = FLASH_MAPS[model];
    try {
      window.localStorage.setItem("f4hwn-flash-map-model", model);
    } catch (_) {
      // Keep the selected model for this page even if persistence is unavailable.
    }
    const url = new URL(window.location.href);
    url.searchParams.set("model", model);
    window.history.replaceState(null, "", url);
    render(language);
  });
});
