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

Cut from `aaa-upgrade`. Not merged, not deployed. Numbers and how they were taken are in [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md), "Cycle 2".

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
