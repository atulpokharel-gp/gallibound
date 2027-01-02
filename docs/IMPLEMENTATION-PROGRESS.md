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

Found and not fixed: building colliders intrude into Amrit Marg near (33, 25) and (77, -90); mapped districts show real business names from the map on doors (the rule is that real businesses are never for sale or hiring in the game; whether their names should show at all is the owner's call).

## Cycle 2 on `aaa-block`: one street at walking distance

Cut from `aaa-upgrade`. Not merged, not deployed. Feature switch `block` (`?gfx=-block` gives the stock fronts back).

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

## Not started

The large missing pieces, in the order the roadmap recommends starting them:

1. Level of detail and cheaper shadow casters.
2. A Thamel block built to walking quality, with one street-level interior.
3. More than two character bodies; a full clip set; foot IK; ragdoll.
4. The in-game phone, and a save that restores position, vehicle and task.
5. Positioned sound, horns, footsteps, ambience.
6. Overtaking and horns in traffic; vendors and groups.
7. Character lives that continue off-screen.
8. A tyre model with surfaces; visible damage.
9. Background loading and two districts in memory.
10. The Ultra preset, a velocity buffer, temporal antialiasing, heat haze, depth of field.

## Continue here

The next session should start with these, in this order. Each is small enough to finish and measure in one sitting.

1. **Merges are done** (audit, road, paint, milestone, in that order). Re-measure the merged build on a quiet machine with `--profile`.
2. **Stop mirroring water nobody can see.** In Thamel and mapped Asan the planar mirror runs in `water` mode on a dry day from the spawn point, redrawing about 260 draw calls and half a million triangles for a pond that is not in view. `nearestWater()` in `gfx-reflect.js` accepts any pond within 130 m whose bounding sphere touches the view frustum; it does not know that buildings hide it. It should require the water to have been drawn to the screen (a short occlusion query on the pond's own mesh, or a much shorter reach in built-up districts). This is the cheapest large win found. It was not changed in this cycle because `aaa-road` is changing wetness and puddles at the same time and may be editing the same file.
3. **Compile shaders without blocking.** The first switch to Detail or Cinematic froze the page for 18 to 20 seconds in the measurements (under load; the number of shader programs roughly doubles). Three's `renderer.compileAsync(scene, camera)` before the switch takes effect, behind a short notice, is the first thing to try. The mirror already warms its own programs a few milliseconds at a time (`gfx-reflect.js`); the same idea applies.
4. **Shrink the character textures.** The two bodies ship 2048 px colour, normal and roughness maps per part, about 21 MB each on the GPU once mipmapped. Resize to 1024 px at load for Low and Balanced at least, and measure memory with the overlay. The source files live in `visual-v3/public/assets/`.
5. **Fewer shadow casters.** The cascades draw as many triangles as the scene, or more. Buildings beyond the near cascade can cast from a merged, simplified mesh.
6. **Add the Ultra preset** as described in the roadmap, once the three branches are merged.
7. **Measure on a quiet machine, a phone and integrated graphics.** Three other sessions were running browsers during this audit, so times varied up to threefold between identical runs; counts are exact. Every number in the budget comes from one desktop with a discrete GPU. The budgets for Low and Balanced are unverified on the devices they exist for.

How to measure, for whoever continues:

```
cd visual-v4 && OPENAI_API_KEY="" node --test "test/*.test.js" "test/*.test.mjs"
python tools/check-gfx.py <shots-dir> --place kathmandu-thamel --level cinematic --time noon --weather clear --query weather=clear --uncapped --profile
python tools/check-gfx.py <shots-dir> --place kathmandu-thamel --level cinematic --uncapped --profile --gfx=-reflect
```

One test is known to fail on this machine and is unrelated: "the release builder sees the Places catalog in the static route table".
