# Places: many real locations in Nepal and India

Pick a place in the menu (**Place** dropdown, or open `/?place=<id>`). The car, Rapier physics, damage, sound and camera are the normal V4 ones; places use their own traffic, pedestrians and ground surface.
`Respawn elsewhere` moves the car to another clear road spawn in the same place. Choosing **Asan street** returns to the original hand-built street with its traffic and pedestrians.

## Places (22)
Nepal: Thamel, Basantapur Durbar Sq., Boudhanath, New Road (Kathmandu); Patan Durbar Sq.; Bhaktapur Durbar Sq.; Lakeside and Mahendra Pul (Pokhara); Butwal; Janakpur; Biratnagar; Sauraha (Chitwan).
India: Chandni Chowk and Connaught Place (Delhi); Colaba (Mumbai); Dashashwamedh Ghat (Varanasi); Hawa Mahal (Jaipur); Park Street (Kolkata); MG Road (Bengaluru); Chowk Bazaar (Darjeeling); Taj Ganj (Agra); City Palace (Udaipur).
Each is a 560 m square of real OpenStreetMap roads, footpaths, buildings, water, parks and trees.

## How it works
- `tools/build-places.mjs` (one-off import, no runtime network) -> `data/geo/places/*.json` (ODbL, attribution shown in-game).
- `public/places.js` pure logic: validation, footprint -> tight oriented collision boxes (non-rectangular footprints are split so they do not block neighbouring roads), clear spawn picking, road names, minimap transform.
- `public/place-world.js` Three.js builder: ambientCG CC0 photographed PBR asphalt/plaster/brick/concrete/ground, canvas-drawn window bays and shopfronts, lamps that light at night, instanced trees, water, minimap with cached static layer.
- `public/place-mode.js` swaps the street out and back, loaded on demand so it cannot break the original boot.
- `vehicle-physics.js` now accepts a yaw per obstacle and up to 4096 obstacles. Existing behaviour is unchanged (all earlier tests pass).

## Traffic and pedestrians

All 22 places generate routes from the local map. Cars follow left-side lanes and marked one-way directions, slow for bends, wet roads, walkers and other vehicles, and use the same vehicle collision system as the Asan fleet. They can turn back onto an available opposite lane or stop at route ends. Off-camera vehicles are recycled. People use paths and clear road shoulders, turn back at obstacles and pause for vehicles. They are ambient characters with no conversation or player impact simulation. The minimap shows vehicles in amber and walkers in green.

The daytime budget is 16 vehicles and 28 pedestrians. Fewer spawn at night or when routes are sparse. Only the nearest four to six walking rigs within 42 m are animated. Changing place, resetting or respawning clears the local population around the spawn. The Asan population stays separate.

## Hills

Eleven maps use offline Mapzen elevation grids. These cover Darjeeling, Udaipur, both Pokhara maps, Butwal, Thamel, Basantapur, Boudhanath, New Road, Patan and Bhaktapur. Other places retain flat ground. The HUD displays approximate elevation before any vertical compression. The relief figure describes the playable surface across the full 640 m grid.

Run `node tools/build-terrain.mjs` from the project root to regenerate `visual-v4/public/assets/elevation.json`. The importer reads or downloads the five Skadi HGT tiles in `backups/terrain/`. It smooths the source samples and resamples them at 20 m spacing. The runtime caps grades at 18% by applying one vertical scale per map. Rendering and Rapier use the same triangles. Roads and paths are split along their edges, buildings have level roofs, and traffic aligns with the ground.

## Tests
`test/place-life.test.js` (traffic, pedestrians, terrain and suspension), `test/places.test.js` (data, geometry, spawns, physics), `test/places-integration.test.mjs` (real server: every file served, traversal refused, CSP unchanged, import graph complete, drive.js hooks). Run: `node --test "test/*.test.js" "test/*.test.mjs"`.

## Honest limits
- Terrain uses smoothed regional elevation samples. Road cuts, bridges and retaining walls are unresolved. The steepest gradients are reduced for driving. Water remains a visual overlay.
- **Heights partly estimated**, facades are generic art, not the real buildings.
- **Generated infill**: where OSM has fewer than 400 mapped buildings (several Indian old-city areas) lots are generated along roads. They are labelled `inf` in the data and the HUD says "generated infill (not real footprints)".
- Footprints over 6,000 m^2 (district-sized relation outlines) are skipped; courtyards and holes are not modelled.
- Walking as the player, talking to the ambient pedestrians, and self-drive are still Asan-only. Traffic is local to each player. Local road users do not represent measured counts or schedules.
- Frame rate was not measured on a real GPU (headless software rendering only). The performance HUD reports the current scene’s draw calls.
- Multiplayer has its own controls and limitations in MULTIPLAYER.md. These maps run without Google imagery or keys.
