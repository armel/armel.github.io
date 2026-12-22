# F4HWN overlay apps, explained

Animated, bilingual (French/English) presentation of the overlay-app system for
people who do not program: the 4 KiB of RAM, the pool of pages, slots, paged
apps (root and leaves) and the record log. No dependency; the font comes from
Google Fonts, with a fallback when offline.

Serve the repository locally, then open `http://localhost:8000/overlay/`:

```sh
python3 -m http.server
```

`?lang=fr` or `?lang=en` forces a language, `#1` to `#8` opens a scene.

| File | Content |
| --- | --- |
| `strings.js` | every text, in both languages (same keys on both sides) |
| `overlay.js` | the scenes and their animations |
| `overlay.css` | the look; light and dark |
| `screens.js` | real radio screens, 1024 bytes each in base64 |

## Where the figures come from

UV-K10 Pro firmware, v8.0.0:

- pool, slots, page map, log: `App/apps/app_overlay.h`;
- order of the checks at launch: `app_launch()` in `App/apps/app_overlay.c`;
- choice of the pages: `appPoolPlan()` in `uvstudio/js/flash.js`;
- order of the APRS leaves: `App/apps/aprs/aprs_app.c`;
- sizes of the apps and of the APRS leaves: the built `.app` files. They change
  with each build: `APRS` and the `apps` lists in `overlay.js`, and the texts
  that quote them in `strings.js` (15 KiB, 2,596 bytes);
- UV-K1 / K5 V3 pool: `flash-map/README.md`.

The log scene shows 6 messages a page to stay readable; a real page holds about
60 POCSAG messages of 40 characters.
