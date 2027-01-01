# GalliBound: the road from here to a living, photoreal world

This is the plan for the twelve phases the owner set out, written from what is in the code at `main` 086cd8f and from measurements taken on it. For each phase it says what exists, what is partly there, what is missing, and what order makes sense. It is honest about what a browser game on Three.js and WebGL2 can reach.

Related documents: [how a frame is drawn](RENDERING-ARCHITECTURE.md), [what it costs](PERFORMANCE-BUDGET.md), [what is done and where to continue](IMPLEMENTATION-PROGRESS.md), the [gameplay gap review](GTA-V-GAP-ANALYSIS.md) and the [feature checklist](ROADMAP.md).

## Where the project stands

GalliBound today is a working driving and walking game with 34 separate maps, 13 vehicle presets, 21 named characters with saved memory, a small economy, police, weather and a four-level renderer with an optional HDR post chain. It is not photoreal, and the world is not continuous: each map is rebuilt from scratch when you drive through a gate.

Three facts from the audit shape everything below:

1. **The game is limited by the main thread, not the graphics card.** On the test machine, script time was higher than GPU time in all 26 baseline runs, and most of that script time is Three.js walking the scene and issuing draw calls. More shader work is affordable; more objects and more passes over the scene are not.
2. **Each extra pass over the scene costs about as much as the scene.** Cascaded shadows and the planar mirror each redraw most of the district: a full Thamel frame at Detail is about 800 draw calls and 2 million triangles, of which the camera's own view is 290 and 0.56 million. Anything new that needs its own view of the world (a reflection probe, a second shadow light) has the same price.
3. **Memory is dominated by two character models.** Every person in the game is one of two rigged bodies carrying 2048 px colour, normal and roughness maps per body part. That is 520 to 690 MB of uncompressed texture on the GPU, at every quality level, before a single building is textured.

Two smaller findings matter for players today: the planar mirror redraws the district for ponds hidden behind buildings, and the first switch to Detail or Cinematic freezes the game for several seconds. Both are in [the budget](PERFORMANCE-BUDGET.md).

## What a browser game can and cannot reach

GTA VI is the quality benchmark the owner named. It is useful as a direction, not as a target a browser tab can hit.

| Goal | In reach on WebGL2 | Out of reach, and why |
| --- | --- | --- |
| Materials | Full PBR, clearcoat, procedural detail, parallax, wetness | Film-quality scanned material libraries: download size and memory |
| Lighting | One shadowed sun, image-based sky light, screen-space occlusion, volumetric shafts, baked or probe-based local light | Ray-traced or fully dynamic global illumination; shadows from every lamp |
| Reflections | Planar mirror, screen-space reflections, one low-rate cube probe | Ray-traced reflections; many live probes |
| Density | Hundreds of instanced props and a few dozen animated people near the player | Thousands of unique animated characters and vehicles in view |
| Characters | Good rigged models with blended clips, simple IK, cloth-like shading | Motion-matched animation, muscle and cloth simulation, performance capture at scale |
| World | District-by-district streaming with background loading | A seamless country-sized world held in memory |
| Post | Bloom, tone mapping, grading, depth of field, camera motion blur | Temporal upscaling and antialiasing comparable to console engines, without a large rewrite |

WebGPU would lift some of these ceilings (compute shaders, better instancing, lower draw-call cost). Moving to it is a renderer migration, not a feature, and is deliberately outside this plan until the content justifies it.

The other limit is people, not technology. A photoreal Thamel needs modelled buildings, signs, props, characters and animation. Code can generate plausible streets; it cannot generate a recognisable one. Where this plan says "needs art", no amount of shader work substitutes for it.

## In progress right now

Three other work streams are running in parallel with this audit. None is merged, so none is counted as done below.

| Branch | Work | Phase |
| --- | --- | --- |
| `aaa-paint` | Car paint with clearcoat, metallic flakes, dirt and rain beads, plus a dynamic reflection probe | 1 |
| `aaa-road` | Road surfaces with parallax, cracks, potholes, puddles with ripples, and wetness that builds and dries | 1, 8 |
| `aaa-milestone` | "Thamel After Rain", a playable sequence | 2, 9 |

## The twelve phases

### 1. Graphics engine

| Part | Today |
| --- | --- |
| PBR materials | **Exists.** Three's standard material throughout; procedural normal and roughness detail, large-scale tone and grime variation (`gfx-surface.js`, `gfx-noise.js`). |
| Car paint | **Partly.** Vehicle bodies already use Three's physical material with a clearcoat layer (`traffic-render.js`), and paint dulls with damage. Metallic flakes, dirt and rain beads are **in progress** on `aaa-paint`. |
| Reflections | **Partly.** Planar mirror for wet road and ponds (`gfx-reflect.js`); screen-space bounce on wet road in Cinematic; sky image-based light. No probe for dry-weather reflections on cars and glass; the probe is in progress on `aaa-paint`. |
| Roads | **Partly.** Procedural asphalt and paving detail, a wet film. Parallax, cracks, potholes and rippling puddles are in progress on `aaa-road`. |
| Vegetation | **Partly.** Simple trees and flora (`place-flora.js`) with light passing through leaves (`gfx-sss.js`). No wind, no grass, no variety to speak of. |
| Shadows | **Exists** for the sun: two soft cascades redrawn every frame. **Missing** for lamps, headlights and rooms. |
| Water | **Partly.** Ponds mirror the scene. Visual only; no waves, flow, foam or interaction. |
| Smoke and particles | **Exists.** One pooled, lit, instanced draw for exhaust, dust, spray, leaves, smoke, steam and sparks (`gfx-particles.js`). Not soft against geometry, no collisions beyond the ground. |
| Heat haze | **Missing.** |
| Volumetrics | **Exists.** Sun shafts cut by the shadow map, lamp and headlight cones (`gfx-shafts.js`). |
| Per-object motion blur | **Missing.** Blur follows the camera only; the driven car is masked sharp. Needs a velocity buffer, which the forward renderer does not have. |
| Post | **Exists.** HDR chain with occlusion, bloom, ACES-fit tone curve, graded looks by hour and weather, vignette, grain. **Missing:** depth of field, exposure adaptation driven by the picture, antialiasing beyond 2x MSAA. |

**Order.** Land paint, probe and roads (in progress). Then cut the cost of the extra scene passes, because every later feature depends on that headroom: see [the budget](PERFORMANCE-BUDGET.md). After that: lit windows and emissive signs at night, a velocity buffer (enables per-object blur and temporal antialiasing together), heat haze as a cheap distortion pass, wind in vegetation.

**Ceiling.** One shadowed sun, one probe, one mirror. Convincing local lighting at night has to come from baked or painted light, not more real-time lights.

### 2. Photoreal Kathmandu: Thamel and Asan

- **Exists.** Real road layouts from OpenStreetMap; Thamel at 1 km across with 2,984 building footprints, Asan at 560 m; terrain from elevation data; pitched and flat roofs; hand-placed landmarks at their mapped positions; the Kanti Path junction as hand-built scenery; a separate hand-built Asan street as the starting area.
- **Partly.** Façades are procedural boxes with generated shopfronts and signs. Heights are approximate. Street furniture is sparse outside the hand-built street.
- **Missing.** Modelled buildings, real shopfront variety, overhead wiring, temples modelled from reference, street clutter at walking density, any level-of-detail system, façade photography.
- **Order.** One block first, not the district. Pick 150 m of Thamel and build it to walking quality: façade kit of parts (doors, shutters, balconies, signboards, cables, water tanks), instanced. Measure how long that block takes and what it costs per frame. Only then decide how far to spread it. `aaa-milestone` is the first step in this direction.
- **Ceiling.** A generated street can look plausible and dense. Looking like the real Thamel needs reference photography and modelling time. Real business names never appear.

### 3. Vehicle simulation

- **Exists.** Rapier raycast vehicles at a fixed 120 Hz; engine torque curve and six automatic gears; single-speed electric drive with regeneration; a separate motorcycle model with lean; 13 presets; damage across 31 parts that changes steering, braking and power; doors with clearance checks; four cameras including a cockpit view with hands; self-drive; synthesised engine sound per powertrain.
- **Partly.** Tyre grip is two states, dry and wet, with slip-angle penalties. Only the sedan has a detailed model; the other twelve bodies are procedural.
- **Missing.** Visible deformation, broken glass and detachable parts; a tyre model with load sensitivity; surfaces beyond dry and wet (gravel, mud, standing water); manual gears; fuel; horn; passengers; indicators and working instruments in a modelled cabin.
- **Order.** Tyre model and surface types first, because `aaa-road` is about to give the road potholes and puddles the physics cannot feel. Then visible damage on the one detailed car. Then detailed models for the three vehicles seen most: taxi, motorcycle, microbus.
- **Ceiling.** Believable arcade-to-sim handling is fully in reach. Soft-body deformation is not; damage will be swapped or morphed parts.

### 4. Human characters

- **Exists.** Two rigged bodies, one male and one female, with idle, walk, talk and run clips; scale, clothing colour, headwear, glasses and hair variation; skin shading with light passing through ears and fingers.
- **Partly.** Fights and falls are posed in code: arm bones are rotated for punches, the whole body tilts for a fall. Being hit by a car is a 2D tumble.
- **Missing.** More than two bodies and faces; age and build variety; foot placement and IK; ragdoll; facial animation and lip sync; clothing variety beyond recolouring; carried objects.
- **Order.** This is the largest visible gap in the game and it is an art problem first. Get six to eight original bodies with shared skeleton and 1024 px textures (this also fixes the memory problem). Then a proper clip set: turn, start, stop, sit, carry, react. Then foot IK on slopes and steps. Ragdoll after that, using Rapier, which is already loaded.
- **Ceiling.** Good game characters, not film ones. Lip sync can be driven from audio loudness cheaply; real facial performance cannot be done at this scale.

### 5. Autonomous characters with memory

- **Exists.** 21 named characters in Asan with hour-by-hour schedules, personalities, relationships to each other, and memory of meetings, favours and fights saved in the browser; conversation memory of the last four exchanges per character for 30 days; scripted replies in English, Nepali and Hindi; follow, wait and guide requests; 938 further residents with stable names and biographies across the mapped districts.
- **Partly.** Only two to four named characters are shown at once, within 27 m. Residents outside Asan have an identity but no schedule. A live language model is wired for the Thamel sub-app only, off by default, and needs a key supplied at start.
- **Missing.** Anything that happens while the player is away; needs, money or goals that drive behaviour; characters reacting to one shared account of an event; memory that survives clearing the browser.
- **Order.** Give the existing 21 a simulated day that runs off-screen at low rate (position along a schedule, a few state variables), so returning to Asan finds a changed street. Then shared events: a crash becomes one record that witnesses, police and passengers all read. Keep the game rules authoritative and the language model optional.
- **Ceiling.** Rule-based lives with scripted or locally generated speech are in reach and free to run. Open-ended conversation for every resident needs a paid model; the owner's rule is no required paid services, so that stays optional.

### 6. Interactive interiors

- **Exists.** Nine room layouts (café, shop, tailor, hotel, home, clinic, bank, office, garage) reused for ten Asan venues and 269 mapped businesses in 32 places; buying food and headwear, resting, banking, shifts and courier work, property. The Thamel sub-app has four hand-built interiors with their own sounds.
- **Partly.** Rooms are coloured boxes placed 40 m under the street and reached by a cut, so nothing outside is visible from inside. The Thamel interiors are a separate application that pauses the main game.
- **Missing.** Rooms at street level seen through their own doors and windows; furniture you can use; people who move between inside and outside; props with physics.
- **Order.** One real interior at street level in the Thamel block from phase 2: a tea shop with a door you walk through, a window you can see the street through, and a keeper who serves. Then fold the Thamel sub-app's rooms into the main game.
- **Ceiling.** Fully in reach. The cost is modelling and the draw calls of a second lit space.

### 7. Living city and traffic

- **Exists.** Asan: up to 15 vehicles on a signed loop with a signal, a crosswalk, speed bumps and bus stops. Mapped districts: 16 vehicles and 28 to 42 pedestrians routed on the real road graph, thinning at night. Police with a five-star wanted level, pursuit, arrest and hospital.
- **Partly.** Everything lives in a bubble within 160 m of the player and is created out of sight. Pedestrians walk paths but have no destinations.
- **Missing.** Overtaking, lane changes, horns, signals in mapped districts, parked-vehicle turnover outside Asan, crowds beyond a few dozen, animals, street vendors, any simulation outside the bubble.
- **Order.** Horns and overtaking first: they are cheap and are most of what Kathmandu traffic sounds and feels like. Then vendors and standing groups as instanced, low-rate characters. Then a coarse off-screen model so the bubble is filled from a consistent state.
- **Ceiling.** A few dozen full characters and vehicles near the player, with cheaper stand-ins beyond. The limit is script time per animated body, measured in the budget.

### 8. Weather and time

- **Exists.** Clear, overcast, rain and monsoon with eased changes; an automatic mode that follows the clock; 2,200 rain streaks with splashes; lightning and thunder; fog; a sky whose sun, light and fog agree at every hour; a full day in about 53 minutes; street lamps; wet-road grip.
- **Partly.** Wetness builds and dries visually, but physics treats the road as either dry or wet. Puddles are a shader pattern. Both are being worked on in `aaa-road`.
- **Missing.** Wind as a shared value that moves trees, flags, rain and smoke together; seasons and festivals; people reacting to rain; mist in valleys; dust in the dry season.
- **Order.** After `aaa-road` lands: one wind value used everywhere, then people who take shelter and open umbrellas, then a winter-fog and a dusty pre-monsoon look built from the existing sky and grade tables.
- **Ceiling.** Fully in reach.

### 9. Gameplay, economy and an in-game phone

- **Exists.** Ten missions (guessing, three courier runs, a road trip, listening, a fight, taxi fares, crowd rallies in four forms, a familiar face); wallet, savings, shifts, property with income, stakes in characters' businesses; fist fights with stamina, block and dodge; witnesses; money, respect and health saved in the browser.
- **Partly.** Missions are separate errands, not a story. Car and parking state last only for the session.
- **Missing.** **The phone: there is none.** Also a connected story, fuel and running costs, garages, vehicle ownership, a complete save of position, vehicle and task state.
- **Order.** The phone is the right next piece because it gives the existing systems one front door: map (the atlas exists), contacts (the 21 characters exist), messages (mission offers exist), bank (the wallet exists). Build it as a DOM panel, not a 3D object, so it works on a real phone screen. Then a full save. Then the first connected story, as set out in the gap review.
- **Ceiling.** Fully in reach. This phase is design and writing, not technology.

### 10. Seamless world streaming

- **Exists.** 34 maps joined by 68 signed gates. Driving through a gate shows a veil, disposes the old district, builds the new one and advances the clock by the travel time. The car and its damage carry over.
- **Missing.** Everything that makes it seamless: background loading, neighbouring districts in memory together, level of detail, distant scenery, roads between districts.
- **Order.** First move district building off the main thread (geometry in a worker, handed over as buffers). Today only the surface maps are baked in a worker; a district is built on the main thread behind the veil. Then hold two adjacent districts at once with the far one at low detail. Then one real connecting road, as the gap review proposes for the two Pokhara districts. Memory has to come down first (phase 4 textures).
- **Ceiling.** Adjacent districts streaming in and out is in reach. A continuous Nepal is not: the data, the art and the memory are all out of scale for a browser.

### 11. Audio

- **Exists.** Everything is synthesised with WebAudio: engines by powertrain, tyres, wind, gear changes, doors, collisions, punches, coins, a crowd roar, rain and thunder. Browser speech for character voices. Clip recording.
- **Partly.** The Thamel sub-app has recorded street, footstep, club and bell sounds; the main game does not use them.
- **Missing.** Positioned sound: nothing uses a panner, so no sound comes from a place. Footsteps, horns, passing traffic, markets, temple bells, dogs, radio or music, room acoustics.
- **Order.** A small positional sound layer first (listener on the camera, a pool of panned sources). Then horns and pass-by engine sound for traffic, footsteps by surface, and three or four ambience beds by district type. Recorded sound needs original or CC0 sources, each noted in the provenance file.
- **Ceiling.** Fully in reach; WebAudio is capable. The constraint is sourcing original recordings.

### 12. Performance and presets

- **Exists.** Four levels (Low, Balanced, Detail, Cinematic); a feature switchboard with per-feature address switches; several adaptive controls; fallbacks for every optional shader path; now a live profiler and a measured budget.
- **Partly.** The adaptive controls assume a 60 Hz target, and render scale only ever steps down during a session.
- **Missing.** Level of detail, occlusion culling, texture compression, shader warm-up that does not block (the first switch to Detail or Cinematic freezes for seconds), a fifth preset, automatic preset choice from a measured start-up benchmark, tested budgets on a phone and on integrated graphics.
- **Order.** Set out under "What to do next" in [the budget](PERFORMANCE-BUDGET.md). In short: stop the mirror drawing for water nobody can see, compile shaders without blocking, shrink character textures, cut shadow casters, then add level of detail.

## Mapping four levels onto five presets

The owner asked for Low, Medium, High, Ultra and Cinematic. Today's levels are `low`, `balanced`, `detail` and `cinematic`. The names are not changed in code in this cycle, because the three parallel branches key their features to the current names.

| Asked for | Today | Verdict |
| --- | --- | --- |
| Low | `low` | Direct match. Half render scale, no optional features. |
| Medium | `balanced` | Direct match. Full scale, procedural surface detail, sky lighting, particles, one static shadow map. |
| High | `detail` | Direct match. Adds cascaded shadows, the planar mirror, contact occlusion, skin and leaf scattering. |
| Ultra | none | **Missing.** Needs defining. |
| Cinematic | `cinematic` | Direct match. Everything, plus the film finish. |

What Ultra should be: the HDR chain with screen-space occlusion, volumetric light and bloom, at full shadow and mirror quality, **without** the film-look effects (motion blur, heavy grade, vignette, grain). That is the setting for someone who wants the best picture while playing. Cinematic then becomes what its name says: Ultra plus the film look, for screenshots and footage, where a lower frame rate is acceptable.

How to introduce it without breaking the other branches:

1. Keep the four internal keys. Add `ultra` between `detail` and `cinematic` in `LEVELS` in `gfx.js`.
2. Move `shafts` to `ultra`. Leave `blur` and `grade` at `cinematic`.
3. Let the HDR chain run at `ultra` and above. Today `drive.js` decides this with `mode==='cinematic'`; it becomes "level is at least ultra". Vignette and grain in the final pass become part of `grade`.
4. Change only the labels in the menu: Low, Medium, High, Ultra, Cinematic. Keep accepting `?graphics=balanced` and `?graphics=detail` in addresses, since shared links use them.

The measurements support this split: the whole post chain is 14 full-screen passes costing under a millisecond on this machine, Cinematic was not slower than Detail in five of six paired runs, and the expensive parts of Cinematic are the same scene passes Detail already pays for. See the per-level table in [the budget](PERFORMANCE-BUDGET.md). This should be done in one small change after the three branches merge, not during them.

## Overall order

Phases are not done one after another. The order that gets the most visible result for the least risk:

1. **Merge the three branches in progress**, each checked against the budget with the profiler.
2. **Buy back frame time** (phase 12): water mirror, shader warm-up, character textures, shadow casters. Detail and Cinematic are already about 4 ms over budget in Thamel; without this, the merged work and everything after it will not hold 60 fps there.
3. **One Thamel block at walking quality** (phases 2 and 6 together), with one real interior.
4. **Characters** (phase 4): more bodies, a real clip set, foot IK.
5. **The phone and a full save** (phase 9).
6. **Sound that comes from places** (phase 11) and **traffic that honks and overtakes** (phase 7).
7. **Lives that continue off-screen** (phase 5).
8. **Tyres and visible damage** (phase 3).
9. **Two districts in memory at once** (phase 10).
10. **Ultra preset, velocity buffer, temporal antialiasing** (phases 1 and 12).

Each step should end the way this audit did: measured before and after with `tools/check-gfx.py --profile`, from the same camera, time and weather.
