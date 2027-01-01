# Places: many real locations in Nepal and India

Pick a place in the menu (**Place** dropdown, or open `/?place=<id>`). The car, Rapier physics, damage, sound and camera are the normal V4 ones; places use their own traffic, pedestrians and ground surface.
`Respawn elsewhere` moves the car to another clear road spawn in the same place. Choosing **Asan street** returns to the original hand-built street with its traffic and pedestrians.

## Mapped areas (32)
Nepal: Asan Bazaar (the real market square and its lanes), Thamel, Basantapur Durbar Sq., Boudhanath, New Road (Kathmandu); Patan Durbar Sq.; Bhaktapur Durbar Sq.; Lakeside and Mahendra Pul (Pokhara); Butwal; Janakpur; Biratnagar; Sauraha (Chitwan).

Far-Western Nepal includes Dhangadhi, Mahendranagar, Amargadhi, Dipayal Silgadhi, Mangalsen, Martadi, Chainpur, Gothalapani and Khalanga. See [the driving circuit](WORLD.md) for the route.

India: Chandni Chowk and Connaught Place (Delhi); Colaba (Mumbai); Dashashwamedh Ghat (Varanasi); Hawa Mahal (Jaipur); Park Street (Kolkata); MG Road (Bengaluru); Chowk Bazaar (Darjeeling); Taj Ganj (Agra); City Palace (Udaipur).
Thamel spans 1,000 × 1,000 m. Each other district spans 560 × 560 m. All use OpenStreetMap roads, footpaths, buildings, water, parks and trees.

## Kanti Path junction

[Drive south from the Tridevi Sadak junction](http://127.0.0.1:8793/?place=kathmandu-thamel&view=kanti&weather=clear&hour=12) or open the atlas with **M** in Thamel and search for **Kanti Path**. The first **Respawn elsewhere** from the normal travel stop also takes you to the junction.

![In-game view south along Kanti Path](../docs/thamel-kanti-path.jpg)

The local road centreline anchors the scene. The gate, plaza, fences, lamps, street furniture and vegetation are original approximations based on the October 2023 panorama supplied for reference. The plaza and boundary walls have collision shapes. A green bus shares the road with ordinary traffic. The bus schedule, traffic, building dimensions and interiors are fictional. Google imagery is not part of the game.

## Street details

Each mapped district and Pipal Danda has a palette, local trades and a shopfront style. Look for woodwork in Patan, balconies in Lakeside and timber eaves in the Far-Western hills. Banners hang from street lamps. The shops are fictional scenery. The markers on the map show which businesses you can enter.

Nearby signs, rails, textiles, lamps and ledges share geometry or textures. The game checks nearby grid cells after six metres of movement or a change in detail level. Low graphics reduces the distance for shop fittings from 87 to 48 metres and skips fine carving and textile displays. The same setting kicks in automatically under sustained frame pressure.

To check the routes in headless Chrome, install Python Playwright and run `python tools/check-graphics.py` from the repository root with `DISTRICT_TOUR=1`. This also checks wet roads, night lighting and walking.

## Thamel after dark

[Start in Thamel at 22:00](http://127.0.0.1:8793/?place=kathmandu-thamel&hour=22&graphics=cinematic&weather=clear). Press **F** at a standstill to walk. Look for pairs who stop to face one another, shoppers turning to browse and people giving a motorcycle space. Approach a pedestrian and press **E** to meet them. Their story, contacts and relationship follow their resident ID whenever you return.

The [Friday Nightlife in Thamel reference](https://www.youtube.com/watch?v=_-ohZvJvWnA) informed the lighting, storefronts and mix of people and motorcycles. The pilot uses original, procedurally placed scenery. Overhead lights connect opposing buildings and projecting signs face the street. Shop names and clothing displays are fictional.

To rebuild from the project root, run `node tools/build-places.mjs kathmandu-thamel --force`, then `node tools/build-terrain.mjs` and `python tools/build-satellite.py kathmandu-thamel`. Thamel has a separate 500 m half-extent cache entry. The elevation mesh extends 40 m past each edge.

## How it works
- `tools/build-places.mjs` (one-off import, no runtime network) -> `data/geo/places/*.json` (ODbL, attribution shown in-game).
- `public/places.js` pure logic: validation, footprint -> tight oriented collision boxes (non-rectangular footprints are split so they do not block neighbouring roads), clear spawn picking, road names, minimap transform.
- `public/place-world.js` Three.js builder: ambientCG CC0 photographed PBR asphalt/plaster/brick/concrete/ground, canvas-drawn window bays and shopfronts, lamps that light at night, instanced trees, water, minimap with cached static layer.
- `public/place-mode.js` swaps the street out and back, loaded on demand so it cannot break the original boot.
- `vehicle-physics.js` now accepts a yaw per obstacle and up to 4096 obstacles. Existing behaviour is unchanged (all earlier tests pass).

## Traffic and pedestrians

All 32 mapped areas generate routes from the local map. Cars follow left-side lanes and marked one-way directions, slow for bends, wet roads, walkers and other vehicles, and use the same vehicle collision system as the Asan fleet. They can turn back onto an available opposite lane or stop at route ends. Off-camera vehicles are recycled. People use paths and clear road shoulders, turn back at obstacles and pause for vehicles. Residents stop to talk and remember the vehicle you drove, speeding and reported impacts. The minimap shows vehicles in amber and walkers in green.

Most districts allow 16 vehicles and 28 pedestrians by day, with fewer at night. Thamel simulates up to 36 walkers by day and 42 at night. The renderer animates up to ten nearby Thamel characters within 42 m and reduces the budget under load. Changing place, resetting or respawning clears the local population around the spawn. The Asan population stays separate. The journal persists across travel. A personal mission contact can join a smaller crowd off camera.

## Hills

Twenty maps use offline Mapzen elevation grids. These cover all nine Far-Western locations plus Darjeeling, Udaipur, both Pokhara maps, Butwal, Thamel, Basantapur, Boudhanath, New Road, Patan and Bhaktapur. Other places retain flat ground. The HUD displays approximate elevation before any vertical compression. The relief figure describes the playable surface across the full grid (1,080 m in Thamel, 640 m elsewhere).

Run `node tools/build-terrain.mjs` from the project root to regenerate `visual-v4/public/assets/elevation.json`. The importer reads or downloads the eight Skadi HGT tiles in `backups/terrain/`. It smooths the source samples and resamples them at 20 m spacing. The runtime caps grades at 18% by applying one vertical scale per map. Rendering and Rapier use the same triangles. Roads and paths are split along their edges, buildings have level roofs, and traffic aligns with the ground.

## Tests
`test/place-life.test.js` (traffic, pedestrians, terrain and suspension), `test/places.test.js` (data, geometry, spawns, physics), `test/places-integration.test.mjs` (real server: every file served, traversal refused, CSP unchanged, import graph complete, drive.js hooks). Run: `node --test "test/*.test.js" "test/*.test.mjs"`.

## Honest limits
- Terrain uses smoothed regional elevation samples. Road cuts, bridges and retaining walls are unresolved. The steepest gradients are reduced for driving. Water remains a visual overlay.
- **Heights partly estimated**, facades are generic art, not the real buildings.
- **Generated infill**: where OSM has fewer than 400 mapped buildings (several Indian old-city areas) lots are generated along roads. They are labelled `inf` in the data and the HUD says "generated infill (not real footprints)".
- Footprints over 6,000 m^2 (district-sized relation outlines) are skipped; courtyards and holes are not modelled.
- Press **F** at a full stop to explore any district on foot. Return to the parked vehicle before changing districts or respawning. Conversations work in every district. Changing vehicles and self-drive remain in Asan. Traffic is local to each player. Local road users do not represent measured counts or schedules.
- Frame rate was not measured on a real GPU (headless software rendering only). The performance HUD reports the current scene’s draw calls.
- Multiplayer has its own controls and limitations in MULTIPLAYER.md. These maps run without Google imagery or keys.

## Look: satellite ground, trees, roofs, cars

- **Ground colour** comes from Sentinel-2 cloudless imagery (EOX, CC BY-NC-SA 4.0, about 4 m per pixel) cropped per place by `tools/build-satellite.py` into `public/assets/satellite/<id>.jpg`, with a photographed soil layer on top for close-up detail. It is display only: roads, buildings, collision and navigation stay OSM/DEM. Resolution is coarse, so it gives land colour (soil, green, built-up), not a photo of your street. For sharper imagery set `SAT_TILE_URL` (a `{z}/{x}/{y}` template) to a source you are licensed for, then rerun the tool. Google imagery is never fetched or traced. Licence and attribution: `/satellite-credits`.
- **Trees** (`place-flora.js`): broadleaf, conifer and palm, instanced with per-tree size and tint. Hill places (relief) get conifers, plains get palms. Trees snapped onto a carriageway by OSM are dropped.
- **Roofs** (`place-roofs.js`): small houses get pitched terracotta, slate or corrugated tin roofs; flat roofs get parapets and rooftop water tanks. Deterministic per place.
- **Cars**: stronger sky reflections, glossy glass and metallic paint on SUV/van. The sedan model is unchanged.

## Landmarks

Models are original procedural geometry (`landmark-models.js`); placement is pure maths (`place-landmarks.js`). Types: **stupa**, Newar **pagoda**, **shikhara** temple, mosque/gurdwara **dome**, **church**, gateway **arch**, **palace** facade, clock **tower**.

- **Curated sites** (12, each at the centre of its OpenStreetMap element): Boudhanath Stupa, Maju Deval, Nyatapola, Vatsala, Krishna Mandir (Patan), Janaki Mandir, Kashi Vishwanath, Gateway of India, Hawa Mahal, City Palace Udaipur, Sis Ganj Sahib, The Asiatic Society. `node tools/check-alignment.mjs` measures how far each sits from its mapped position. The first run found seven of fourteen 40-360 m out; they were moved. Ghantaghar and St Patrick's Church turned out to stand outside the New Road and MG Road squares and are no longer drawn there.
- **OSM-derived sites**: `tools/build-landmarks.mjs` queries places of worship, temple/mosque/church buildings and named towers in each map and writes `data/geo/places/landmarks.json` (ODbL). Up to 3 per map, religion decides the model (Hindu/Jain: pagoda in the Kathmandu Valley, shikhara elsewhere; Buddhist: stupa or pagoda; Muslim and Sikh: dome; Christian: church). Statues, trees, water spouts and unnamed wayside points are filtered out.
- Each point snaps to the nearest OSM footprint within 22 m or stands free, mapped buildings under it are removed so nothing is drawn twice, and it is never grown over a road. Collision: stupa is an octagon of two boxes, everything else one box.
- Coverage is limited by OSM: 19 of 32 maps have at least one landmark. Maps with no mapped worship place or monument in their 560 m square (Pokhara, Chitwan, most of the Far West, Darjeeling, Agra Taj Ganj) have none, and I did not invent any. Mapping a site in OSM and re-running the tool adds it.
- Curated positions now match OpenStreetMap; that is agreement with the map, not a survey. Sizes are nominal and OSM names are shown as mapped.
- **Named places**: up to 12 real hotels, clinics, eateries, banks, shops and garages per district carry their mapped name on a door you can walk through. See [docs/ECONOMY.md](../docs/ECONOMY.md).
