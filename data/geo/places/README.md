# Places: OSM-derived maps for Nepal and India

Map data © OpenStreetMap contributors, licensed under the Open Database Licence (ODbL) 1.0.
https://www.openstreetmap.org/copyright · https://opendatacommons.org/licenses/odbl/1.0/

## What these files are
Each `<id>.json` covers a square of roads, footpaths, building footprints, water, green areas and mapped trees. Thamel covers 1,000 × 1,000 m (half-extent 500 m). The other districts cover 560 × 560 m (half-extent 280 m). The data is
projected into local metres (x east, z south, origin = the centre named in the file). They are an adapted database under ODbL 1.0:
if you publish them, keep this attribution and share them under the same licence. `index.json` lists every place.

## How they were made
`node tools/build-places.mjs [--force] [id ...]` runs a one-off Overpass API import per place (no network access at game runtime),
normalises it and writes the JSON. `source.rawSha256` in each file is the SHA-256 of the raw response used. Raw responses are kept
locally in `backups/osm-raw/`, are not served, and are not part of the published game.
Query data: ways tagged highway, building, natural=water, waterway, leisure/landuse/natural green, and tree nodes, plus building relations (outer rings only).

## Honest limits
- Place geometry stores horizontal coordinates. V4 adds a separate offline elevation layer in Darjeeling, Udaipur, Pokhara, Butwal, the Kathmandu Valley and all nine Far-Western locations. The other maps are flat.
- **Heights are partly estimated.** Real `height` / `building:levels` are used when mapped (`hs:1`); otherwise a labelled estimate (`hs:0`). Facade textures and windows are generic art, not photographs of the real buildings.
- **Coverage depends on what OSM contributors have mapped.** Several Indian old-city areas have few mapped building footprints, so they look sparse. Multipolygon holes, inner courtyards and split relation rings are omitted.
- **Water is visual only** (no collision). Bridges and tunnels are skipped.
- Collision includes both mapped footprints and generated frontage lots labelled `inf:1`. These lots fill sparse areas and do not represent actual buildings. No Google imagery or Google 3D Tiles data is used for collision, roads or navigation.
- Not a navigation or safety reference. Place names are OSM data.

## Terrain credits

Mapzen Terrain Tiles were accessed on 2026-12-30 from https://registry.opendata.aws/terrain-tiles/.
Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.
Source credits and terms are at https://github.com/tilezen/joerd/blob/master/docs/attribution.md.
The generated grids at /assets/elevation.json include the Skadi tile URLs and hashes. Heights are smoothed, then reduced where necessary to keep in-game slopes driveable. They are approximate and unsuitable for navigation.

`pois.json` lists up to 12 named places per map (hotels, clinics, eateries, banks, shops, garages) with their OpenStreetMap ids, built by `tools/build-pois.mjs`. Same licence and attribution: © OpenStreetMap contributors, ODbL 1.0. Interiors shown in the game are generic and not affiliated with these businesses.
