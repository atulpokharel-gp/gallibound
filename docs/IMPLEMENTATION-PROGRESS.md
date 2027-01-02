# Implementation progress

What is built, what is being built, and where to pick up. Kept current at the end of each work cycle.

- **Baseline:** `main` at 086cd8f.
- **This cycle:** four branches cut from that commit, worked in parallel: `aaa-audit` (this audit, the profiler and these documents), `aaa-paint`, `aaa-road`, `aaa-milestone`. None is merged into `main` and nothing is deployed.
- **Plan:** [AAA-ROADMAP.md](AAA-ROADMAP.md). **Frame:** [RENDERING-ARCHITECTURE.md](RENDERING-ARCHITECTURE.md). **Costs:** [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md).

## Done as of `main` 086cd8f

Grouped by the twelve phases of the roadmap. "Done" means it is in the game and covered by tests or browser checks; it does not mean finished to the benchmark.

| Phase | Done |
| --- | --- |
| 1. Graphics engine | Feature switchboard with four levels (`gfx.js`). Procedural surface detail and variation. One sky model driving dome, fog, lights and image-based light. Two-cascade soft sun shadows. Planar mirror for wet roads and ponds, with wetness that builds and dries. Subsurface scattering on skin, leaves and cloth. Pooled lit particles. HDR post chain: screen-space occlusion, volumetric light, camera motion blur, bloom, tone curve, graded looks, vignette, grain. A fallback for every optional shader path. |
| 2. Kathmandu | Thamel (1 km across, 2,984 footprints) and Asan from OpenStreetMap with terrain, roofs, landmarks and the Kanti Path junction. The hand-built Asan starting street. |
| 3. Vehicles | Rapier raycast vehicles at 120 Hz. Thirteen presets. Engine, gears, electric drive, motorcycle lean. Damage over 31 parts that changes handling. Doors, four cameras, self-drive. |
| 4. Characters | Two rigged bodies with idle, walk, talk and run. Wardrobe, headwear, glasses, hair. Posed punches and falls. |
| 5. AI characters | 21 named characters with schedules, relationships and saved memory. 938 residents with fixed identities. Scripted speech in three languages. Follow, wait and guide requests. |
| 6. Interiors | Nine generic room layouts serving ten Asan venues and 269 mapped businesses. Four hand-built rooms in the separate Thamel application. |
| 7. City and traffic | Signed traffic loop in Asan. Road-graph traffic and pedestrians in mapped districts within 160 m. Police with wanted levels. |
| 8. Weather and time | Five weather modes with transitions, rain, lightning, fog. Day and night in about 53 minutes. Wet-road grip. |
| 9. Gameplay | Ten missions. Wallet, savings, shifts, property, stakes. Fist fights. Saved money, respect and health. |
| 10. World | 34 maps joined by 68 gates, rebuilt on crossing. |
| 11. Audio | Synthesised engine, road, weather, impact and crowd sounds. Browser speech. |
| 12. Performance | Adaptive render scale, city pressure, shadow and mirror cadence. A telemetry sampler (`frame-profiler.js`). |

## Done in this cycle on `aaa-audit`

| Item | Where |
| --- | --- |
| Live performance overlay: frame rate, script time, GPU time from a timer query, draw calls and triangles split by pass, object, texture and program counts, a stated estimate of GPU memory, people and vehicles, physics and city-update time, district and level | `visual-v4/public/gfx-profiler.js`, `gfx-profiler.css` |
| The same numbers as JSON on `#scene[data-profile]`, and `--profile` in the check tool | `tools/check-gfx.py` |
| Tests for the sizes, pass naming, statistics, and that switching it off restores the renderer | `visual-v4/test/gfx-profiler.test.js` |
| A measured baseline for the street, Thamel and Asan at all four levels, a heavy case, and per-feature costs | [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md) |
| The four documents in this set | `docs/` |

Shared-file edits, all small:

- `visual-v4/public/drive.js`: one import, one `createProfiler(...)` call, and `prof.begin` / `prof.lap` / `prof.end` calls in `animate()`.
- `visual-v4/public/frame-profiler.js`: `begin()` stands back while the overlay holds the one GPU timer query WebGL allows.
- `visual-v4/serve.mjs`: two routes, for the module and its stylesheet.

## Merged into `aaa-upgrade` in cycle 1

All four branches are merged on `aaa-upgrade` (not on `main`, not deployed). After the last merge: unit tests pass except the one known failure, `tools/check-estate.py` passes, and `tools/check-milestone.py` passes 20 of 20 steps.

| Branch | Work | Known gaps |
| --- | --- | --- |
| `aaa-road` | Potholes and heaves drawn and felt by the player's wheels from one height function (`road-relief.js`); cracks, patches, stains, parallax (`gfx-road.js`); wetness that builds and dries; puddles, rain rings, wheel spray; tyre marks; grip loss in standing water. | Traffic does not react to potholes. Low and Balanced draw water only in potholes. No wheelspin marks. Speckle along the road edge at night in Thamel. |
| `aaa-paint` | Solid, metallic and pearl paint with flakes; dust, mud, chips and rain beads from real state (`gfx-paint.js`); a cube probe at the player's car (`gfx-probe.js`). | No screen-space reflections. Traffic glass is opaque. Multiplayer cars are not coated. Chips are not placed at the impact. |
| `aaa-milestone` | `?scenario=thamel-after-rain`: ignition, a clock that runs into night, the Loom gate, the lane with shared wallet and memory, and a save that restores the car, clock, money, purchases and errand (`scenario.js`, `trip.js`, `tools/check-milestone.py`). | The Loom gate exists only in the scenario and has no collision. Entering the lane is a scene cut. Vendors have no stalls. Traffic queues behind a parked player car. |

## Cycle 2 on `aaa-perf`: frame cost and hitches

Merged into `aaa-upgrade`; not on `main`, not deployed. Numbers and how they were taken are in [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md), "Cycle 2".

| Item | What changed | Where |
| --- | --- | --- |
| Mirror for hidden water | A pond claims the planar mirror only while an occlusion query on its own outline has seen it on screen in the last 0.7 s. Thamel on a dry day: the mirror pass (262 draw calls, 534 k triangles) is gone; from a camera that can see the pond it still runs. In mapped Asan the pond is in view from the spawn point, so the pass stays. | `gfx-reflect.js` |
| Level switch without a freeze | A new level is applied for three frames that compile instead of drawing, its build requests are held back, the old level is drawn again behind a "Preparing … graphics" line while the builds go out four at a time, and the switch happens when they are ready. Shadow-pass depth shaders are built ahead the same way. First switch in Thamel: longest frame 13.8 s to 0.4 s (Detail), 12.9 s to 0.5 s (Cinematic), 5.1 s to 0.07 s (back to Balanced); the wait behind the notice is about 7 s. | `gfx-warm.js`, hooks in `drive.js` |
| Fewer shaders | Leaving Detail no longer draws one frame without shadows (72 shaders were built for that one frame). A feature that is off no longer marks the shader key (`gfx-sss.js`, `gfx-paint.js`, `gfx-reflect.js`), so unchanged shaders are not built twice. | as named |
| Character textures | 43 maps sized at load: 512 px at Low, 1024 px at Balanced, Detail and Cinematic, heads and hair 2048 px at Cinematic. Estimated GPU memory in Thamel: Low 693 to 226 MB, Balanced 685 to 333, Detail 773 to 409, Cinematic 819 to 575. | `rig-textures.js`, one hook in `visual-v3/public/rigged.js` |
| Sun shadows | Merged scenery cut into 80 m squares; static instanced scenery (trees, roof tanks, canopies) merged into them; near casters left out of the far cascade. Shadow pass in Thamel: 255 draw calls and 1.01 M triangles to 180 and 0.42 M. | `gfx-shadows.js` |
| Road-edge map | Baked in the road worker: 130 to 385 ms on the main thread became about 1 ms. | `gfx-road.js`, `gfx-road-worker.js`, `road-relief.js` |
| Reflection probe | Faces draw only the copies of instanced scenery within 60 m. Triangles a face: Thamel 296 k to 74 k, the street 89 k to 24 k. Draw calls and script time per face did not change. | `gfx-probe.js` |
| Truthful report | `blur` and `grade` report `ready: false` after Cinematic is left. | `gfx-post.js` |

Shared-file edits: `drive.js` (two imports; `configureRigTextures(...)` and `createLevelWarm(...)`; `levelWarm.take(mode)` and the stop of soft shadows when leaving Detail in `setVisualQuality`; `levelWarm.frame()` in `animate()`; `levelWarm.present(camera)` in `present()`; `||levelWarm.dry` on the sky's `busy`), `cinematic.js` (one flag on the post chain's scene), `serve.mjs` (routes for `gfx-warm.js` and `rig-textures.js`), `tools/check-gfx.py` (waits for a picked level to be in force).

Checks at the end of the cycle: unit tests 494 of 495 (the one known failure); `tools/check-milestone.py` 20 of 20; `tools/check-estate.py` stopped on "The AudioContext encountered an error from the audio device", which the unchanged `aaa-upgrade` build did too on the same machine at the same time, and passed with that one console message ignored.

Known gaps: the first frame after a switch still takes 0.4 to 1.1 s on a loaded machine (what is in it was not separated); loading the game or entering a district directly at Detail or Cinematic still builds its shaders as it draws; the mirror costs what it did whenever water or a wet road really is in view; nothing was measured on a quiet machine, a phone or integrated graphics.

Found and not fixed: building colliders intrude into Amrit Marg near (33, 25) and (77, -90); mapped districts show real business names from the map on doors (the rule is that real businesses are never for sale or hiring in the game; whether their names should show at all is the owner's call).

## Cycle 2 on `aaa-drive`: driving feel and traffic

The physics still takes fixed 120 Hz steps in Rapier; its raycast wheels are kept and fed by a tyre model.

- **Tyres** (`tyre-model.js`): each wheel has its own spin, so slip ratio is real. Force follows a curve that peaks at 12% slip and falls to a sliding share; surfaces are asphalt, stone paving and dirt, dry or wet (`road-surface.js` maps them from the road list: narrow lanes and footways are stone, tracks and open ground are dirt); standing water aquaplanes above a speed set by its depth (54 km/h in 30 mm, 84 km/h in 10 mm); grip falls a little with load; grip used along the tyre is taken from what is left across it. Tyre marks now come from that slip: wheelspin and locked wheels mark, a stop under ABS does not.
- **Drivetrains** (`powertrain.js`): torque curve, gears, final drive, layout (front, rear or all wheels), drag area, rolling resistance and tank for each of the 13 drivable types. Automatic gearbox with throttle-dependent shift points, manual mode, rev limiter, engine braking. Top speed is where pull meets drag, or the limiter for the single-gear electric cars. The old speed governor and body damping are gone (reverse is still governed).
- **Aids and controls**: ABS and traction control (on by default, switchable), handbrake that locks the rear wheels, hill hold, fuel that drains with engine work (`sim.refuel()` exists; no place in the game sells fuel yet), a bent wheel that drags the car to its side.
- **Cockpit and switches** (`driver-aids.js`, `driving-view.js`): the panel reads real revs against the type's own redline, gear, fuel and tell-tales; wipers sweep the glass in rain; indicators (self-cancelling), hazards, reversing lamps and a headlight switch on the car; a horn.
- **Traffic** (`traffic-passing.js`, `place-life.js`): in mapped districts a vehicle stopped behind a standing car waits 1.6 s, then passes on the right if the road is wide enough and the oncoming lane is clear, and returns to its lane; motorcycles filter past anything slower than 9 km/h; an oncoming vehicle tucks in to let a passer by; drivers stop for a person about to step off a crossing path; a boxed-in driver sounds the horn. Traffic and police sit on the road relief (`traffic-ground.js`) and traffic throws spray from puddles. Vehicles are no longer spawned or cleared anywhere inside the camera's view.

Keys added (none was bound while driving): Shift handbrake, `,` `.` indicators, `/` hazards, `O` headlights, `U` wipers, `Y` horn, `'` manual or automatic, `[` `]` gear down and up, `-` ABS, `=` traction control.

Measured in the 120 Hz simulation on flat dry asphalt unless stated (`0-60` in seconds, speeds in km/h, braking in metres from 50 km/h, cornering in g on a full-lock circle). "2 km" is the speed reached on the 2 km test strip, where the faster cars were still gaining; "balance" is the drivetrain's own figure.

| Type | Drive | 0-60 | Top: 2 km / balance | Brake dry / wet | Corner dry / wet |
| --- | --- | --- | --- | --- | --- |
| Sedan | front | 3.7 | 206 / 218 | 8.9 / 18.3 | 1.72 / 0.60 |
| Hatchback | front | 4.6 | 170 / 180 | 8.9 / 18.2 | 1.99 / 0.59 |
| Taxi | front | 4.5 | 175 / 185 | 8.7 / 18.2 | 1.95 / 0.59 |
| SUV | all | 4.0 | 177 / 187 | 10.1 / 18.3 | 1.85 / 0.72 |
| Van | rear | 6.1 | 141 / 152 | 10.5 / 18.1 | 1.69 / 0.72 |
| Mini-bus | rear | 12.4 | 103 / 108 | 8.2 / 17.8 | 0.93 / 0.78 |
| Motorcycle | rear | 7.5 | 101 / 112 | 9.4 / 16.3 | 0.32 / 0.22 |
| Tempo | rear | 21.1 | 73 / 74 | 10.4 / 17.8 | 1.31 / 0.48 |
| Auto-rickshaw | rear | 17.4 | 69 / 73 | 10.0 / 17.7 | 1.37 / 0.48 |
| Electric sedan | rear | 3.4 | 175 / 177 (limiter) | 8.1 / 17.3 | 1.52 / 0.77 |
| Electric SUV | all | 3.6 | 177 / 179 (limiter) | 7.9 / 16.8 | 1.66 / 0.76 |
| Sports coupe | rear | 2.6 | 259 / 287 | 7.3 / 15.6 | 1.80 / 0.85 |
| Luxury saloon | rear | 3.2 | 216 / 244 | 8.4 / 17.7 | 1.58 / 0.75 |

Known gaps:

- Sideways grip is still the game's earlier, generous setting (about 1.7 g for the sedan on dry asphalt), kept so the car stays easy on a keyboard. Only the longitudinal side has realistic limits.
- The motorcycle's collision box brushes the road under power, which costs it about 10 km/h of top speed. Lifting the box changed how the bike recovers from a lean, so it was left.
- On the hand-built Asan loop traffic hoots at a car left in its lane but cannot go round it: those vehicles run on a fixed line.
- The district crowd is still drawn only within 42 m, so a person can appear at that distance in view. The spawn and clearing rules no longer cause it; the crowd renderer needs a fade.
- No fuel station, no scooter, pickup, cargo truck or microbus model. The indicator and reversing lamps are on the player's car only. Traffic and police follow the relief as a rigid body (drop and tilt from the ground under their four tyres); they have no suspension of their own, and leave no ripples in the water. No touch buttons for the new switches.
- A pedestrian does not react to the player's horn.

Shared-file edits: `drive.js` (one import; the `createDriverAids(...)` call; `...driverAids?.input()` in the physics step; `driverAids?.frame(...)` after it and `driverAids?.hide()` on foot; the headlamp level in two places), `serve.mjs` (seven routes), `police-view.js` (one import, the pothole dip), `place-life.js` (vehicle loop and the spawn and clearing rules), `traffic-sim.js` (the horn), `road-relief.js` (`roadGround.surface`, tyre marks from real slip).

## Cycle 2 on `aaa-block`: one street at walking distance

Merged into `aaa-upgrade`; not on `main`, not deployed. Feature switch `block` (`?gfx=-block` gives the stock fronts back).

The stretch is Amrit Marg in mapped Thamel from (29.5, 43) to (80.5, -158): 212 m, 32 mapped footprints, the whole route of `?scenario=thamel-after-rain`. The rest of Thamel and every other district look as before.

| Item | Where |
| --- | --- |
| The plan, from seeds, with no drawing code: storeys, window and shop bays, balconies, shop hours, roof clutter; poles and the cables between them; kerb and drain; parked motorcycles; three stalls and their keepers; a shrine; a building site; a crossing; prayer flags; litter; where pigeons feed and dogs may walk. Every placement is tested against the real footprints and the centre line | `visual-v4/public/street-block.js` |
| The drawing: walls with real recesses (three merged meshes), detail in chunks along the street, one mesh each for openings, signs, sheet metal, cables, flags and night glow; shutters and lit rooms follow the clock | `visual-v4/public/place-block.js` |
| Pigeons that fly up to a parapet when the car or the player comes close, and two dogs that keep to the footways and cross only when nothing is coming | `visual-v4/public/street-fauna.js` |
| 96 invented shop names in Nepali and English, checked against every road, place, landmark and business name in the map data | `fictionalNames`, `clashes` in `street-block.js`; the check is a test |
| Vendors at the stalls are residents with the vendor trade, so they keep their memory and speech | `place-life.js` |
| The Loom doorway is part of a house front in mapped Thamel, in or out of the scenario, with solid posts; the scenario adds only its gold ring | `place-block.js`, `trip.js` |
| House corners mapped inside a road ribbon are trimmed back to the road edge on entering any district (541 of 2,984 footprints in Thamel). The worst clearance from the centre line of Amrit Marg to a collider went from 0.21 m to 1.77 m | `clearCarriageways` in `places.js` |
| Ten tests | `visual-v4/test/street-block.test.js` |

Cost, measured at the scenario's start, noon, clear, 1280 x 720, frame cap lifted, block on against block off in the same build (counts are exact; frame rates were taken with two other sessions running browsers and are given as measured):

| Level | Draw calls, on / off | Triangles, on / off | fps on | fps off |
| --- | --- | --- | --- | --- |
| Balanced | 379 / 381 | 634 k / 569 k | 116, 84 | 101, 102 |
| Detail, every pass | 992 / 996 | 2.31 M / 2.14 M | 32, 45, 45, 34, 58 | 62, 55, 53, 54, 42 |
| Cinematic, every pass | 1005 / 1016 | 2.31 M / 2.14 M | 46, 54 | 51, 46 |

Balanced stays well above 60 fps either way. Detail and Cinematic did not hold 60 fps here with the block or without it (the audit found the same before this work); over five pairs Detail's median was 45 fps with the block and 54 without, while the two Cinematic pairs showed no difference, so the cost at Detail is somewhere between nothing and about a sixth and needs measuring on a quiet machine.

The block adds about 82,000 triangles to the scene (walls 16 k, shadow-casting detail 25 k, fine detail 35 k, the rest 6 k) and no draw calls: the 32 houses no longer take part in the stock shop fittings, which pays for the 19 new meshes.

Not done, or not checked:

- Only this one stretch. Nothing was applied to the rest of Thamel or to Asan: Thamel is already over its budget at Detail.
- Window interiors are a recessed picture with a lit version at night, not a parallax room.
- Walkers still follow the stock line along the kerb and do not stop at the stalls. Vendors do not sell anything.
- Outside the scenario the Loom door is scenery; the lane still opens with N as before.
- Colliders on Amrit Marg now clear the centre line by at least 1.77 m, but the boxes still overhang L-shaped footprints in places (`decomposeFootprint`).
- The trimming of footprints was looked at in Thamel only; other districts were covered by the unit tests alone.

## After the cycle 2 merge on `aaa-fix`: the parked car that moved

On the merged build the playthrough failed 2 runs in 3 at step 17 ("Car exactly where it was parked"). Two faults, both only visible once traffic could pass a stopped car:

- **Stale traffic bodies** (`vehicle-physics.js`, `drive.js`). On foot the car's physics world is not stepped, but local traffic drives on. Back in the seat, every kinematic traffic body was dragged in one frame from where it stood at parking time to where its vehicle is now (4 to 35 m, 16 bodies in the traced run), through whatever lay between; the car was thrown 12 m within 40 ms of the first frame. A body further from its vehicle than a frame of driving (`trafficSweepLimit`, 45 m/s plus a metre) is now placed, not swept, and `sim.syncTraffic()` places them all on re-entering the car. The car's height of about -2.5 there is the terrain, not a fall.
- **Traffic round the standing car** (`place-life.js`, `traffic-passing.js`). A motorcycle meeting a vehicle that was out passing went round it on the kerb side and slid sideways into the parked car (0.2 to 0.6 m shove on return, then a jam the player could not leave). Sideways moves are now checked against the player's car and other vehicles; oncoming traffic is placed from the lane where it is, so a bend no longer hides it; a vehicle meeting one that is out of its lane stays back and backs away until it is through; a pass carries on past the next thing standing in the lane; a U-turn at a lane's end waits while the other lane is taken.

Measured: 6 consecutive runs of `tools/check-milestone.py` at 20 of 20, the car 0 cm and 0.000 rad from where it was left each time; `tools/check-estate.py` passes. On sixteen synthetic narrow streets (5 to 7 m, straight and bending, driver away or in the seat) the old rules left traffic standing for good in 9, the new ones in none, with no contact in either.

Left as it is: on Amrit Marg the southbound lane's route ends a few metres behind where the scenario parks, so while the car stands there a queue forms on both sides of it (nobody can pass a standing oncoming queue on a 5 m street). It clears when the player drives off.

## Cycle 3 on `aaa-polish`: faults in the picture, and the lens

Merged into `aaa-upgrade`; not on `main`, not deployed.

| Item | What changed | Where |
| --- | --- | --- |
| Wet road from the driver's seat | Where no mirror is drawn, a wet road reflected the open sky and turned white at a low angle. The sky map is now dimmed towards the horizon, and in rain the whole road is damp, not only its puddles. | `gfx-reflect.js`, `gfx-road.js`, `roadFinish` in `cinematic.js` |
| Speckle along the kerbs at night | The gravel at the edge was a hard cut through a texture finer than a pixel. The cut is now as wide as a pixel sees, and wet stones are darker. | `gfx-road.js` |
| Street-block walls | Grime, bleaching, contact shade, rain streaks and lost render, all in the shader. Draw calls unchanged. | `gfx-surface.js`, `place-block.js` |
| Low-sun shadows | A shadow also takes 12 to 52% of the sky's light, most under a low sun. Instanced traffic is judged by its largest copy, so parked taxis and motorbikes cast. | `gfx-shadows.js` |
| Profiler overlay | On the right, under the clock, clear of the trackers and the "Speaking" line. | `gfx-profiler.css` |
| Starting weather | The day starts in its weather, and a clear day picked by hand is dry at once. A loaded save starts in its own weather too. | `weather.js`, `road-relief.js`, `gfx-road.js` |
| Heat haze (`haze`) | One pass bends the picture over the driven car's exhaust and warm bonnet, steam and smoke sources, and distant dry asphalt around noon. Off indoors and under reduced motion. | `gfx-lens.js` |
| Depth of field (`dof`) | Only with the car at rest and the view turned by more than about 14 degrees, or standing still while someone on foot speaks to you. The car, or both people, stay sharp. | `gfx-lens.js`, `partner` in `walking.js` |
| Eye adaptation (`adapt`) | Exposure eases between 0.80 and 1.38 times what the hour sets. | `gfx-lens.js` |
| Fallbacks that did not work | A shader rehearsed by `gfx-warm.js` was asked once, before it had been built, whether it compiled. With a shader broken on purpose the screen went black and the report said "drawn". Every optional pass and the finishing pass are now asked after each draw. Checked with haze, focus, light meter, occlusion, shafts, motion blur, grade and the finishing shader broken in turn or together: the picture stays and the report says why. | `gfx-lens.js`, `gfx-post.js`, `gfx-ao.js`, `gfx-shafts.js`, `cinematic.js` |
| Creases drawn twice | With motion blur on, the finishing pass added its own crease shading on top of occlusion already applied. It no longer does. | `cinematic.js` |

GPU time of the lens passes at 1280 x 720 on an RTX 2060, from timer queries round each pass, median: haze 0.07 ms, focus 0.19 ms plus 0.06 ms to lay occlusion on first, light meter 0.01 ms every fourth frame. Low, Balanced and Detail run none of them.

Against `aaa-upgrade`, both builds open in one browser and the scene render timed on the GPU 20 times per query, taking turns for 16 rounds (minimum / median ms; the machine was busy with other sessions, so read medians as plus or minus 10% or more):

| Scene render | Before | After |
| --- | --- | --- |
| Street, Low | 1.46 / 1.72 | 1.42 / 1.88 |
| Street, Balanced | 1.84 / 2.59 | 1.72 / 2.58 |
| Street, Detail | 4.81 / 5.42 | 4.51 / 5.35 |
| Thamel block, Low | 4.00 / 4.70 | 3.69 / 5.07 |
| Thamel block, Balanced | 3.65 / 4.48 | 3.72 / 4.85 |
| Thamel block, Detail | 7.14 / 9.60 | 6.69 / 8.19 |
| Asan, Low | 2.57 / 2.99 | 2.42 / 3.19 |
| Asan, Balanced | 3.29 / 4.57 | 3.02 / 4.42 |

Draw calls at Low and Balanced are the same in both builds (street 213 and 222, Thamel 366 and 378, Asan 215 at Low; Asan at Balanced was not counted). No slowdown stands out of the noise.

Known gaps: name labels over people write no depth, so they blur with the street behind them while the focus is on. Haze does not bend the picture over other vehicles' exhausts. The brightness an interior is expected to have is an estimate, not a measurement.

## Cycle 3 on `aaa-people`: how people look and move

Two feature keys: `people` (every level) and `alive` (Detail and up, the nearest 4 people, 6 at Cinematic). No model, texture file or clip was added: everything is made from the two rigged bodies, their thirteen clips and the run clip.

| Item | What it does | Where |
| --- | --- | --- |
| Looks | From a person's id: age, height, build, seven skin tones matched across head and arms, hair colour, greying, beard, moustache or stubble, hair loose, in a bun or a braid. Daura suruwal with waistcoat and topi, kurta, sari, shawl, dupatta, school uniform, suit, jacket, shirts, apron. | `people-look.js` |
| Clothing | Apron, shawl, pallu, dupatta, waistcoat and tie are regions of the garment's own surface, coloured and lifted in its shader, so they bend with the body and add no draw call. Tunic hems, skirts and apron fronts are instanced shapes that the shader opens round the knees and shins. At most one draw call per kind of piece (32 of a kind). | `people.js` |
| Walking | Measured stride speed per clip; idle, walk and run share one cycle; turning on the spot; short steps in a sari. | `people-motion.js` |
| Near faces and feet | Blinking, eyes and head on whoever they are with, breathing, weight shift, expressions, lips, two-bone leg IK on the ground height under each foot. | `people.js` |
| Activities | Read from a plain `activity` string; unknown or absent changes nothing. Clips (chest, arms and head over the legs): talk, argue, laugh, drink or tea, phone, browse or think, shrug, wave, clap, cheer. Procedural poses: work or vend, sit, rest, sleep, eat, carry, shelter, umbrella, dance, yield, drive, getting in and out. | `ACTIVITY`, `POSES` |
| Reactions | Knocked over by the player's car, carried clear of it, lying still, getting up, walking back; stepping back from a close pass; flinching at a horn; looking at a crash; umbrella or a hunch in rain. No injury is shown. | `people-motion.js` |
| The player | Same walking and footing. Sits into and out of the car through its real separate door. From outside, the starting car has a driver with both hands on the rim that follow the steering (Detail and up). | `walking.js`, `people.js` |
| Cost | Bone positions read from local values, not rebuilt matrices; the garments of a person share one skeleton (each had its own copy, uploaded every frame); people further off are posed 18 to 45 times a second. | `people.js` |

Approximations, stated plainly: lips are timed from the text (corrected by the speech engine's word events where the browser sends them), not from sound. A fall is one stiff body tipping over plus limb poses, not a ragdoll. Cloth does not simulate. All faces are two faces: age, hair and colour vary, features do not. The driver figure is only in the starting sports car (its one middle seat is low, so he is drawn at 85 %); other cars have opaque glass. Nobody hurries in rain: walking speed belongs to the resident system.

Known gaps: for an instant at impact the person is inside the bonnet; other walkers do not step round someone lying down; walkers and the steps of the hand-built street were not filmed; hands can pass through the side of a wide hem; the phone is hidden behind the hand from some sides.

Shared-file edits: `visual-v3/public/rigged.js` (drops tracks that never change, keeps hip sway in the walk, run clip on both bodies, hands over clips), `drive.js` (import, `createPeople`, one block in `present()`, `peopleFx?.group` in `keep`, steering wheel in the cabin parts, `rideAlong` calls), `gfx.js` (two keys), `place-life.js` (someone knocked over stays put), `place-mode.js` (dress and animate walkers, pack on the back bone, fallen people stay drawn, horns), `walk-state.js` (`seat` in the door motion), `walking.js` (dress and animate, lips, `rideAlong`), `serve.mjs` (three routes).

Checking: `python tools/check-people.py <shots-dir> --scene crowd|face|side|stall|impact|rain|horn|foot|door|doing [--off]`. Tests: `visual-v4/test/people.test.js`.

Measured in Thamel with 10 people on screen, switched on and off in turn, frame rate uncapped, on a machine other sessions were loading (so compare within a level only):

| Level | On | Off |
| --- | --- | --- |
| Low | 91, 71, 61 fps | 80, 62, 53 fps |
| Balanced | 70, 67 fps | 53, 65 fps |
| Detail, first set | 25, 24 fps | 32, 27 fps |
| Detail, second set | 52, 47 fps | 30, 41 fps |

Script time at Detail: looks, poses and pieces 0.34 to 0.69 ms for all ten people, faces and footing of the nearest 0.11 to 0.23 ms; playing the clips (0.4 to 0.8 ms) is separate and was there before. Pieces cost 4 to 6 draw calls for 14 to 21 pieces. Estimated GPU memory in that view at Detail: 587 MB against 485 MB, because garments the two models already carried are now worn and uploaded. The two Detail sets disagree, so at Detail the difference is smaller than the noise; repeat on a quiet machine.

Foot sliding, the drift of a planted foot: 0.05 to 0.14 m/s with it on, 0.10 to 0.15 m/s with it off. The walk clips had their hips flattened in place, which made every planted foot slide to and fro; `rigged.js` now keeps the sway and surge inside each step. Feet are steadier, not perfectly planted.

## Cycle 3 on `aaa-lives`: residents with lives of their own

Mapped Thamel only. How it works, what emerges and what is written by hand: [LIVING-WARDS.md](LIVING-WARDS.md).

- **New:** `lives.js` (rules), `lives-nav.js` (pavement network), `lives-talk.js` (memory, trust, gossip, sentences, jobs), `lives-view.js` and `lives.css` (panel, `?lives=1`), `test/lives.test.js`, `tools/check-lives.py`.
- **Replaced in Thamel:** residents used to be names handed to whichever walker was near, and stall keepers stood at their stalls day and night. Each of the 42 is now one person in one place with a day of their own.
- **For the animator:** everyone in `frame.people` with `life` set, and every entry of `lives.residents`, has `activity`: walking, working, sitting, eating, talking, phone, carrying, sheltering, sleeping, and two more, watching and waiting. The anonymous crowd keeps its old words.
- **Worked example:** `python tools/check-lives.py <shots-dir>` plays it with real keys and clicks. Its only shortcut is a debug skip by whole days through the same coarse tick.
- **Found by playing it, and fixed:** most residents greeted in Nepali or Hindi from the stock phrases, so what they remembered was never said; a driver coming back from a fare waited for ever while the player looked at the kerb; residents crossing the road looked out for traffic but not for the player's car; a shift cut short by a crash went unpaid; someone on their way to work stood facing the player for as long as the player stood there; a jam of honking traffic kept people looking round for hours; a resident by the parked car kept its door from opening.
- **Language model:** it now gets the finished line and may only rephrase it; the check answers in its place with false promises and compares wallet, respect, trust, memories and missions before and after. No real model was called.

Cost in the browser (Thamel, Balanced, 1280x720, on foot at the default start, uncapped; two runs each):

| Residents | Their own step, ms per frame | Whole AI step (traffic, crowd, residents) | fps |
| --- | --- | --- | --- |
| none (`lives=off`) | 0 | 2.1, 2.1 | 101, 105 |
| 50 | 0.07, 0.06 | 2.2, 2.1 | 97, 101 |
| 200 | 0.14, 0.14 | 2.0, 2.1 | 104, 103 |
| 500 | 0.32, 0.30 | 2.5, 2.4 | 101, 100 |

Off and on in alternating pairs with the usual 42: 101/102, 105/101, 99/103, 101/104 fps. Only 3 to 8 residents were near enough there to be simulated in full. Standing among the stalls, with 14, 26 and 43 in full, a Node run gives 0.03, 0.10 and 0.21 ms (median). Other levels were not measured. The save grows by 12.4 KB for 200 residents, 62 bytes each.

`tools/check-milestone.py` is not reliable on this branch alone: passers-by with no identity walk in front of the car on the opening drive, with residents on (5 of 10 drives) or off (3 of 9). With the walker fix from `aaa-upgrade` in a throwaway combined copy it passed 20 of 20 four times running, and `check-lives.py` 11 of 11.

## After the cycle 3 merge on `aaa-upgrade`

Polish, people and lives are all merged on `aaa-upgrade` (not on `main`, not deployed). Two faults appeared only once they were together:

- **Passers-by walked in front of the player's moving car**, which counts as hitting a pedestrian and ends the drive. They now wait at the kerb and step out of its way (`carStrip`, `mindCar` in `place-life.js`). In 60 simulated drives of the scenario route nobody is hit; before the walker rule and the residents it was 8 of 30.
- **The parked car's door could not be opened while people stood beside it.** In 30 simulated waits at the door, 2 lasted over 8 seconds. Whoever is in the door's space now steps out while the player stands at it, and nobody walks in (`doorRoom`, `clearDoor` in `place-life.js`, `ctx.room` in `lives.js`). In 150 waits the longest is now 0.8 seconds. Traffic queueing beside the car can still block the road-side door; the button then says to try the other side, and either side works. That message has not been seen in a browser run.

Also found by looking at the pictures and logs, and fixed: residents remembered a crash after hard braking or an uneven frame (they now go by the car's own count of what it struck); the driver introduced someone the player already knew when a stranger was available; male nurses wore a box-shaped cap that cut through the head; the speech box covered the health bars.

`tools/check-milestone.py` and `tools/check-lives.py` need the machine to themselves: with three browsers open one run lost its page.

## Not started

The large missing pieces, in the order the roadmap recommends starting them:

1. Level of detail and cheaper shadow casters.
2. A Thamel block built to walking quality, with one street-level interior.
3. More than two character bodies; a full clip set; foot IK; ragdoll.
4. The in-game phone, and a save that restores position, vehicle and task.
5. Positioned sound, horns, footsteps, ambience.
6. Overtaking and horns in traffic; vendors and groups.
7. Character lives that continue off-screen: done in Thamel (see `aaa-lives` above), not elsewhere.
8. A tyre model with surfaces; visible damage.
9. Background loading and two districts in memory.
10. The Ultra preset, a velocity buffer, temporal antialiasing. (Heat haze and depth of field were added in cycle 3.)

## Continue here

The next session should start with these, in this order. Each is small enough to finish and measure in one sitting.

1. **All three cycles are merged.** Re-measure the merged build on a quiet machine with `--profile`; nothing has been measured with people, lives and the lens passes together.
2. **Done in cycle 2** (see above): the mirror for hidden water, level switches without a freeze, smaller character textures, fewer shadow casters.
3. **Find what is in the first frame after a level switch.** It is 0.4 to 1.1 s under load with no shader left to build. Candidates, none separated: the driver compiling a shader's last stage on first draw, render targets and the 4096 x 2048 shadow atlas being allocated, shadow scenery being merged again, one-off bakes (skin thickness, contact shade, the colour table).
4. **Fewer draw calls in the scene pass and the probe.** Script time is still the limit. The scene is about 300 calls and 3,270 objects in Thamel; building cells are split by material (about 40 of a probe face's 58 to 65 calls).
5. **Shaders when a district loads at Detail or Cinematic.** `gfx-warm.js` rehearses a change of level, not a change of world.
6. **Add the Ultra preset** as described in the roadmap, once the three branches are merged.
7. **Measure on a quiet machine, a phone and integrated graphics.** Three other sessions were running browsers during this audit, so times varied up to threefold between identical runs; counts are exact. Every number in the budget comes from one desktop with a discrete GPU. The budgets for Low and Balanced are unverified on the devices they exist for.

How to measure, for whoever continues:

```
cd visual-v4 && OPENAI_API_KEY="" node --test "test/*.test.js" "test/*.test.mjs"
python tools/check-gfx.py <shots-dir> --place kathmandu-thamel --level cinematic --time noon --weather clear --query weather=clear --uncapped --profile
python tools/check-gfx.py <shots-dir> --place kathmandu-thamel --level cinematic --uncapped --profile --gfx=-reflect
```

One test is known to fail on this machine and is unrelated: "the release builder sees the Places catalog in the static route table".
