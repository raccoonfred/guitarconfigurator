# Guitar configurator

A web page where a client designs a custom electric guitar and sees it change as they choose, in 3D, front and back, with a live estimated price and a quote request at the end.

It is a static site with no build step. Host the folder anywhere that serves files.

```
npm start     # http://localhost:8080 (needs Python 3)
npm test      # needs Node 20 or later
```

## Where things are

| File | What it holds |
| --- | --- |
| `src/catalog.js` | The parts list, **placeholder prices**, starting guitars, title, currency and where quotes go |
| `src/rules.js` | Which parts fit together, price, and saved links |
| `src/text.js` | Every sentence on the page, for translation |
| `src/shapes.js` | Body and headstock outlines, in millimetres |
| `src/model.js` | Turns a design into a list of solids |
| `src/render3d.js` | Draws the solids in 3D (WebGL 2) |
| `src/flat.js` | Draws the same solids as flat front and back pictures, for devices without 3D |
| `src/textures.js` | Wood, pearl and tortoise, generated in code |
| `src/app.js` | The page |

## Common changes

- **Price or part:** edit its line in `src/catalog.js`. Never rename an `id`, because saved links use it. A new part that should look different also needs drawing in `src/model.js`.
- **Quote requests:** set `quoteEndpoint` (receives JSON by POST) or `quoteEmail` in `SETTINGS`. With neither, the page says sending is not connected and offers the request as text.
- **Currency and title:** `SETTINGS` in `src/catalog.js`. **Language:** `src/text.js`, plus the names in `catalog.js` and the messages in `rules.js`.

## Libraries

`vendor/` holds three.js 0.180.0 (MIT) and delaunator 5.0.1 (ISC), unmodified, with their licences.
