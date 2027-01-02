# Performance budget

What a frame costs today, what each part of it is allowed to cost, and what to fix first. Every number here was measured on `aaa-audit` (which is `main` 086cd8f plus the profiler) with `tools/check-gfx.py --profile`. Where a number could not be measured reliably, it says so.

## Read this first: how far to trust the numbers

**Counts are exact. Times are noisy.** Three other sessions were running browsers on the same machine during every measurement. The same configuration, run twice, gave frame rates that differed by up to a factor of three (the street at Balanced: 145 fps, then 42 fps).

- **Draw calls, triangles, objects, textures, programs and memory** do not depend on load. They repeated to within a few percent and can be relied on.
- **Frame rate, script time and GPU time** are given as the two values measured, not an average. Treat the better of the two as "what the game can do on this machine" and the worse as "what happened under load".
- **Ratios inside one run** (shadows cost about half as much script time as the scene) are more trustworthy than differences between runs, because both halves saw the same load.
- These numbers should be taken again on a quiet machine before they are used to accept or reject a change of less than about 30%.

## Machine and method

| | |
| --- | --- |
| GPU | NVIDIA GeForce RTX 2060, through ANGLE on Direct3D 11 |
| CPU and memory | 12 logical cores; 32 GB as the browser reports it |
| System | Windows 11, Node 26.7 |
| Browser | Chrome, headless, driven by Playwright, 1280 x 720, device pixel ratio 1 |
| Frame cap | lifted (`--uncapped`: `--disable-frame-rate-limit --disable-gpu-vsync`) |
| View | the chase camera at the spawn point, car standing still, four seconds after the level is set |
| Conditions | noon, clear, started dry (`--time noon --weather clear --query weather=clear`) unless stated |
| Repeats | two of everything |
| Command | `python tools/check-gfx.py <dir> [--place ID] --level L --time noon --weather clear --query weather=clear --uncapped --profile` |

`--query weather=clear` matters. Without it the game starts in its automatic weather, which was raining, and the road is still drying when the measurement is taken.

What the profiler reports, and how:

| Figure | Source |
| --- | --- |
| Frame time and rate | Intervals between the frames the game loop ran, mean of the last 120 |
| Script time (CPU) | From the start of the frame's work to the end of its last draw call, median of 120 |
| GPU time | `EXT_disjoint_timer_query_webgl2` around the whole frame, median of 40. Shown as "not supported" where the extension is missing; it was present here |
| Draw calls, triangles | `renderer.info`, accumulated over all passes of the frame and split by pass |
| Memory | An estimate, stated as one: uploaded scene textures (width x height x texel bytes, a third more with mipmaps), all vertex and index buffers in the scene graph, and each render target bound in the last ten seconds. It leaves out the canvas, shader programs and driver overhead |
| People, vehicles | The lengths of the simulation's own lists |
| Physics, city update | `performance.now()` around the existing calls in `animate()` |

The cost of the profiler itself while it is on was not measured. Off, it creates no element, loads no stylesheet, writes no attribute and leaves the renderer's methods untouched; a test checks the last point.

## Baseline

Frame rate, script time and GPU time are "first run / second run".

### Asan Street (hand-built, default address)

| Level | fps | Script ms | GPU ms | Draw calls | Triangles | Memory est. |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 165 / 118 | 6.3 / 7.0 | 4.3 / 4.8 | 213 | 261 k | 547 MB |
| Balanced | 145 / 42 | 7.4 / 20.4 | 5.2 / 9.7 | 222 | 262 k | 538 to 554 MB |
| Detail | 97 / 81 | 10.2 / 11.0 | 8.1 / 6.7 | 450 | 673 k | 610 to 618 MB |
| Cinematic | 149 / 85 | 6.2 / 11.9 | 5.7 / 9.9 | 461 | 669 k | 654 MB |

### Thamel (`?place=kathmandu-thamel`)

| Level | fps | Script ms | GPU ms | Draw calls | Triangles | Memory est. |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 115 / 46 | 8.0 / 19.9 | 5.9 / 7.8 | 286 to 289 | 550 to 558 k | 693 to 735 MB |
| Balanced | 104 / 89 | 7.4 / 10.7 | 6.3 / 6.6 | 289 | 563 k | 685 to 701 MB |
| Detail | 60 / 33 | 17.1 / 28.4 | 12.9 / 18.2 | 788 with every pass | 2.07 M with every pass | 770 MB |
| Cinematic | 36 / 56 | 26.2 / 17.0 | 17.0 / 12.4 | 802 with every pass | 2.07 M with every pass | 823 to 848 MB |

### Asan, the mapped district (`?place=kathmandu-asan`)

| Level | fps | Script ms | GPU ms | Draw calls | Triangles | Memory est. |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 113 / 151 | 8.1 / 6.8 | 4.6 / 4.2 | 220 | 338 k | 668 to 682 MB |
| Balanced | 125 / 189 | 7.6 / 4.5 | 5.1 / 4.0 | 224 | 343 k | 674 to 690 MB |
| Detail | 53 / 37 | 17.9 / 22.7 | 12.3 / 13.4 | 607 with every pass | 1.31 M with every pass | 750 to 758 MB |
| Cinematic | 65 / 109 | 13.4 / 8.4 | 10.7 / 6.9 | 619 with every pass | 1.31 M with every pass | 796 to 804 MB |

### Heavy case: Thamel, evening, rain, wet road, Cinematic

| fps | Script ms | GPU ms | Draw calls | Triangles | Memory est. |
| --- | --- | --- | --- | --- | --- |
| 62 / 34 | 15.3 / 27.6 | 11.8 / 17.5 | about 800 with every pass | 2.07 M with every pass | 823 MB |

"With every pass" means a frame in which the shadow cascades and the mirror are both redrawn. Under load the game redraws the cascades every second or third frame and the mirror every other frame, so many frames issue fewer calls. In Thamel at Detail and Cinematic the shadow cadence had dropped to every second or third frame in most runs.

What the tables show:

- **Low and Balanced hold well over 60 fps** everywhere measured, on this desktop. Halving the render scale (Low) barely changes script time, which says the resolution is not what limits them.
- **Detail and Cinematic do not reliably hold 60 fps in Thamel or mapped Asan** on this machine under load. The better runs sit at 53 to 65 fps, with nothing to spare.
- **Cinematic is not slower than Detail.** In five of the six pairs it was faster. The post chain is cheap; the expensive parts are the scene passes both levels share.
- **Script time was higher than GPU time in all 26 runs.** The frame interval tracks script time closely. The game is limited by the main thread.

## Where a frame goes

Thamel with every pass drawn (counts are exact; times are the range seen across runs):

| Pass | Draw calls | Triangles | Script ms | Notes |
| --- | --- | --- | --- | --- |
| Scene | 286 to 299 | 550 to 571 k | 4.3 to 14 | What the camera sees |
| Sun shadows | 199 to 239 | 975 k | 2.2 to 4.8 | Two cascades. More triangles than the scene itself |
| Reflections | 259 to 262 | 524 to 536 k | 3.8 to 9.3 | The planar mirror: nearly the whole scene again |
| Post and overlays | 14 | 28 | 0.2 to 0.6 | All full-screen passes together |
| **Total** | **about 800** | **about 2.07 M** | | |

The same on the street: scene 213 to 224 calls and 261 to 266 k triangles; shadows 214 to 226 calls and 407 k; no mirror when dry; post 13. In mapped Asan: scene 220 to 225 and 338 to 343 k; shadows 180 and 639 k; mirror 202 and 330 k; post 13.

On foot in Thamel at Detail the fullest frame reached 986 draw calls.

The rest of the frame's script time (Thamel, driving):

| Part | ms | Notes |
| --- | --- | --- |
| City update: traffic, pedestrians, clock | 1.4 to 2.9 | 36 people and 16 vehicles. 0.3 to 0.5 on the street, 0.5 to 1.4 in mapped Asan. 3.6 on foot |
| Vehicle physics | 0.8 to 5.5 | Fixed 120 Hz steps, so a slower frame runs more of them, up to 12. 0.3 to 0.6 on the street |
| On-foot step | 2.4 | One measurement, walking in Thamel |
| Camera and car art | 0.6 to 1.6 | |
| Lighting set-up, weather, sky, network, police, input | under 0.3 together | |

Scene size, Thamel: 2,934 objects in the scene graph, of which 127 are skinned meshes, for about 290 draw calls. The renderer walks every one of those objects each frame, and again for each extra pass.

Memory, Thamel at Cinematic: textures 662 to 688 MB, vertex data 25 MB, render targets 135 MB. The five largest textures in every scene measured are 2048 x 2048 character maps (head and body colour, normal and roughness) at 21 MB each once mipmapped. A further 430 to 460 MB of character textures sat in the scene graph not yet uploaded. Render targets are 72 to 82 MB at Detail (the 4096 x 2048 shadow atlas and the mirror) and 117 to 135 MB at Cinematic.

## What each feature costs

### Measured

| Feature | Added work | Added script time |
| --- | --- | --- |
| Soft shadows (`shadows`) | 180 to 239 draw calls; 407 k (street), 639 k (Asan), 975 k (Thamel) triangles | About half the scene pass: 2.2 to 4.8 ms in Thamel |
| Planar mirror (`reflect`) | 202 to 262 draw calls; 330 k (Asan), 527 k (Thamel) triangles | About 0.6 to 0.9 of the scene pass: 3.8 to 9.3 ms in Thamel |
| Screen-space occlusion (`ao`) at Cinematic | 3 full-screen passes | Inside the 0.2 to 0.6 ms of all post passes |
| Volumetric light (`shafts`) | 4 full-screen passes | As above |
| Motion blur (`blur`) | 1 full-screen pass, only while moving | As above |
| Bloom, tone curve, grade (`grade` and the fixed chain) | 6 full-screen passes | As above |
| Particles (`particles`) | 1 draw call | Not resolved |
| Whole post chain on the GPU | 13 to 14 passes | Under 1 ms of GPU time: Cinematic minus Detail, cycled inside one page, was +0.4 ms in Thamel and within noise on the street |

### Not resolved

Each of the eleven features was switched off in turn with `?gfx=-key`, twice, in Thamel at noon and in the heavy case (48 runs). For the features that add no pass of their own (`sss`, `maps`, `noise`, `sky`, `particles`) and for the individual post effects, the change in frame time was smaller than the difference between two runs of the same configuration: the unchanged full configuration gave 50 and 33 fps at noon. Their individual costs in milliseconds are therefore **not known** from this audit. What can be said is that together they fit inside the Balanced frame (about 7 to 8 ms of script, 5 to 6 ms of GPU in Thamel) and the post chain.

To resolve them: a quiet machine, ten repeats a side, and the profiler's GPU time rather than frame rate.

### Two costs that are not per-frame

**The mirror draws for water nobody can see.** In Thamel and in mapped Asan, on a dry day, at the spawn point, with no water on screen, the planar mirror was running in `water` mode (plane 4.2 m below the road in Thamel): 259 draw calls and 527 k triangles, every frame or every other frame. The pond is within 130 m and inside the view frustum, and the code does not know buildings hide it. This is the largest avoidable cost found.

**Switching to Detail or Cinematic for the first time freezes the game.** Measured inside one page, in Thamel and on the street, with and without the profiler:

| Switch | Longest gap between frames | Shader programs after |
| --- | --- | --- |
| Balanced to Detail, first time | 17.7 to 20.0 s | 99 |
| Detail to Cinematic, first time | 18.6 to 19.8 s | 160 to 170 |
| Cinematic back to Balanced, first time | 9.0 to 10.0 s | 215 to 231 |
| Any of these, second time | 0.06 to 0.43 s | unchanged |

The number of shader programs roughly doubles at each first switch, so shader compilation is the likely cause, along with one-off set-up such as merging shadow casters. The two were not separated. The absolute times are inflated by the load on the machine and by Direct3D shader translation; the fact of a multi-second freeze is not.

## Budgets

Targets for 1280 x 720 on a desktop of this class, 60 fps, which is 16.7 ms a frame. Script time is the limit, so that is what is budgeted. The budget is set at 13 ms to leave a fifth of the frame for the browser, garbage collection and a slower machine.

| Script time, ms | Low | Balanced | Detail | Cinematic |
| --- | --- | --- | --- | --- |
| Simulation: city, physics, camera | 3.0 | 3.0 | 3.0 | 3.0 |
| Scene pass | 5.0 | 5.5 | 5.5 | 5.5 |
| Sun shadows | 0 | 0.5 | 2.5 | 2.5 |
| Reflections: mirror and probe together | 0 | 0 | 2.0 | 1.5 |
| Post and overlays | 0 | 0 | 0 | 0.5 |
| **Total** | **8.0** | **9.0** | **13.0** | **13.0** |
| Measured today, Thamel, better run | 8.0 | 7.4 | 17.1 | 17.0 |
| Verdict | on budget | on budget | **4 ms over** | **4 ms over** |

| Other limits | Low | Balanced | Detail | Cinematic |
| --- | --- | --- | --- | --- |
| GPU time, ms | 6 | 7 | 10 | 12 |
| Measured today, Thamel, better run | 5.9 | 6.3 | 12.9 | 12.4 |
| Draw calls, all passes | 300 | 300 | 600 | 620 |
| Measured today, Thamel, fullest frame | 289 | 289 | 788 | 802 |
| Triangles, all passes | 0.6 M | 0.6 M | 1.5 M | 1.5 M |
| Measured today, Thamel, fullest frame | 0.56 M | 0.56 M | 2.07 M | 2.07 M |
| Memory estimate | 300 MB | 450 MB | 700 MB | 800 MB |
| Measured today, Thamel | 693 to 735 MB | 685 to 701 MB | 770 MB | 823 to 848 MB |

How to read the verdicts:

- **Detail and Cinematic are over on script time, draw calls and triangles** in Thamel. The reflections row is the reason: the budget allows 2 ms for the mirror and the probe together, and today the mirror alone takes 4 to 9 ms. The reflection probe being built on `aaa-paint` has to fit in the same row.
- **Low and Balanced are far over on memory.** These are the levels meant for phones and integrated graphics, and they carry the same 2048 px character textures as Cinematic. The 300 and 450 MB limits are a judgement about what such devices tolerate, not a measurement; no phone was tested.
- The Low and Balanced script budgets are met on this desktop only. A phone's processor is several times slower per thread. Those budgets are unverified on the devices they exist for.

### Rules for new work

1. **A new pass over the game scene must pay for itself.** Each one costs about as much as the scene: roughly 250 draw calls and 4 ms of script in Thamel. A reflection probe, a second shadowed light or a depth pre-pass each count. Redraw it at a low rate, with a reduced object set, or not at all.
2. **Full-screen passes are cheap here.** Fourteen of them cost under a millisecond of script and under a millisecond of GPU time on this card. Post effects are the affordable way to add to the picture. This needs re-checking on integrated graphics, where fill rate is the limit.
3. **Measure before and after, same camera, same weather, with `--query weather=clear`, at least twice.** Report the counts as well as the times.
4. **Nothing added to Low or Balanced may raise their draw calls or memory.**

## What to fix first

In order of return for effort. Savings are the measured cost of the thing removed, in Thamel.

| # | Change | Expected saving | Confidence |
| --- | --- | --- | --- |
| 1 | Do not draw the mirror for water that is hidden | 259 draw calls, 527 k triangles, 4 to 9 ms of script on every dry frame in Thamel and mapped Asan | High: the pass is counted directly |
| 2 | Compile shaders for the new level without blocking (Three's `compileAsync`), behind a short "preparing" notice | Removes a freeze of several seconds on first switch | High that it freezes; the fix is untried |
| 3 | Resize character textures to 1024 px (all levels) or 512 px (Low) | About 75% of 520 to 690 MB of texture memory | High: sizes are read from the textures |
| 4 | Fewer shadow casters: a simplified caster mesh for buildings, and the far cascade redrawn less often | Up to about half of 975 k triangles and 2 to 5 ms | Medium: needs trying |
| 5 | Fewer objects for the renderer to walk: 2,934 objects for 290 draw calls; freeze matrices of static objects, merge the parts of each character | Unknown; script time in the scene pass is the largest single cost | Low: not profiled below the pass level |
| 6 | Level of detail for buildings and people beyond about 80 m | Unknown until tried | Low |

Items 1 to 3 need no new art and no design decisions. Item 1 alone brings Detail in Thamel back to about the budget on a dry day.

## Cycle 2: measured after the fixes (`aaa-perf`)

The first four rows of "What to fix first" were worked through, with the road bake and the probe. Same machine, same method, same caveat: two other sessions ran browsers throughout, so **counts are exact and times are noisy**. Every time below is a pair of runs taken alternately, before (`aaa-upgrade` at b2d072a) then after, written "first / second". A single pair is given where only one was taken.

### Thamel, standing at the spawn point, everything on

| Case | | fps | Script ms | GPU ms | Draw calls, fullest frame | Triangles, fullest frame | Memory est. |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Detail, noon, dry | before | 49 / 52 | 16.9 / 15.9 | 23.2 / 11.4 | 930 / 822 | 2.45 M / 2.15 M | 773 MB |
| | after | 67 / 81 | 15.3 / 11.4 | 11.7 / 7.8 | 490 / 490 | 1.02 M / 1.02 M | 409 MB |
| Cinematic, noon, dry | before | 80 / 74 | 12.6 / 13.5 | 9.1 / 10.4 | 835 / 938 | 2.15 M / 2.44 M | 819 to 827 MB |
| | after | 80 / 87 | 11.1 / 11.4 | 7.8 / 7.7 | 496 / 496 | 1.01 M / 1.01 M | 575 MB |
| Cinematic, night, rain, wet road | before | 78 / 83 | 13.0 / 11.5 | 10.6 / 9.7 | 836 / 836 | 2.14 M / 2.15 M | 819 to 827 MB |
| | after | 73 / 69 | 13.2 / 14.6 | 11.1 / 11.5 | 753 / 753 | 1.57 M / 1.57 M | 578 to 642 MB |
| Balanced, noon | before | 125 / 125 | 7.1 / 7.1 | 5.5 / 5.0 | 289 | 0.56 M | 686 MB |
| | after | 130 / 129 | 6.5 / 6.6 | 5.0 / 4.8 | 289 | 0.56 M | 333 MB |
| Low, noon | before | 140 / 141 | 6.1 / 6.0 | 4.5 / 4.7 | 286 | 0.55 M | 693 MB |
| | after | 137 / 142 | 6.6 / 6.2 | 5.0 / 4.7 | 286 | 0.55 M | 226 MB |

Elsewhere, Detail at noon, one pair each: the street 158 to 153 fps, 480 to 414 draw calls, 740 k to 588 k triangles, 612 to 244 MB; mapped Asan 120 to 106 fps, 640 to 437 draw calls, 1.39 M to 0.72 M triangles, 753 to 394 MB. In the Asan run every pass was slower by the same factor, including the shadow pass with a third fewer calls, which is what load from outside looks like.

Reading it:

- **Dry Thamel at Detail and Cinematic is at 67 to 87 fps** in these runs, from 49 to 80. Other single runs during the work, under heavier load, read 58 to 72.
- **The wet night case did not get faster.** There the mirror is needed and is drawn as before (263 draw calls, 535 k triangles); only the shadow pass shrank. Both after-runs were slower than both before-runs (69 to 73 against 78 to 83 fps), with fewer calls and triangles. One of the before-runs was redrawing its shadows every second or third frame. Whether the difference is real was not resolved.
- **Low and Balanced are not slower**, and hold a third to a half of the memory.
- **The scene pass read about 1 ms more script time at Detail and Cinematic in four of six pairs** (for example 3.8 / 3.8 before, 4.6 / 5.6 after, Cinematic at noon) and not at Low or Balanced. The scene graph grew from 2,935 to 3,270 objects (shadow squares, probe stand-ins, pond outlines). Not resolved: it is inside the spread between two runs of one build.

### Step by step

Counts from Thamel at Detail, noon, dry, unless stated.

| Step | Measure | Before | After |
| --- | --- | --- | --- |
| 1. Mirror only for water in view | Mirror pass, pond hidden behind houses | 262 calls, 534 k triangles | none |
| | Mirror pass, pond in view (camera 150 m up) | 275 calls, 544 k | 275 calls, 541 k |
| 2. Shaders built before the switch | Longest frame, first switch (next table) | 5.1 to 13.8 s | 0.07 to 0.56 s |
| | Shaders built when coming back to Balanced | 69 to 72 | 2 |
| 3. Character textures by level | Uploaded textures, Low / Balanced / Detail / Cinematic | 657 / 663 / 663 / 663 MB | 197 / 295 / 301 / 413 MB |
| | Held but not uploaded | 458 MB | 59 / 140 / 133 / 133 MB |
| 4. Shadow casters | Shadow pass, Thamel | 255 to 257 calls, 1.01 M | 180 to 185 calls, 0.42 M |
| | Shadow pass, the street | 244 calls, 445 k | 178 calls, 291 k |
| | Shadow pass, mapped Asan | 198 calls, 677 k | 135 calls, 280 k |
| 5. Road-edge map in the worker | Main-thread time, once per world | 130 to 385 ms | about 1 ms (384 ms in the worker) |
| 6. Probe draws nearby copies only | One face, Thamel | 56 calls, 297 k triangles, 1.3 ms | 60 calls, 74 k, 1.3 ms |
| | One face, the street | 59 calls, 89 k, 1.2 ms | 58 calls, 24 k, 0.9 to 1.4 ms |
| 7. Report | `blur.ready`, `grade.ready` after Cinematic to Balanced | true, true | false, false |

The probe's script time is its draw calls (building cells, one mesh per material), which were left as they are because they are what the reflection shows. Its triangle count fell; its cost in milliseconds did not.

### Changing level

Longest gap between two frames, measured in one page with `requestAnimationFrame`, Thamel, driving view, each switch for the first time. Two runs each.

| Switch | Before | After | Waiting behind the notice, after |
| --- | --- | --- | --- |
| Balanced to Detail | 13.8 / 13.7 s | 0.41 / 0.39 s | 7.5 s |
| Detail to Cinematic | 12.9 / 13.0 s | 0.52 / 0.56 s | 6.8 s |
| Cinematic to Balanced | 5.1 / 5.1 s | 0.06 / 0.07 s | 0.3 s |

In the after-runs no frame during the wait was longer than 0.17 s. The longest frame is the first one drawn at the new level, or one within a second of it. Other sequences, one run each, on a more heavily loaded machine: Balanced straight to Cinematic 0.89 to 0.91 s; Cinematic to Low 0.87 to 1.06 s; Low to Detail 1.11 s; a second visit to any level 0.03 to 0.15 s. What fills that first frame was not separated (see "Continue here" in the progress file).

`?gfxwarm=off` applies levels directly, as before, for comparing.

### The budgets again

| | Low | Balanced | Detail | Cinematic |
| --- | --- | --- | --- | --- |
| Script ms, budget | 8.0 | 9.0 | 13.0 | 13.0 |
| Script ms, measured after, Thamel dry | 6.6 / 6.2 | 6.5 / 6.6 | 15.3 / 11.4 | 11.1 / 11.4 |
| Draw calls, budget | 300 | 300 | 600 | 620 |
| Draw calls, fullest frame after, Thamel dry | 286 | 289 | 490 | 496 |
| Draw calls, fullest frame after, Thamel wet | | | | 753 |
| Triangles, budget | 0.6 M | 0.6 M | 1.5 M | 1.5 M |
| Triangles, fullest frame after, Thamel dry / wet | 0.55 M | 0.56 M | 1.02 M | 1.01 M / 1.57 M |
| Memory, budget | 300 MB | 450 MB | 700 MB | 800 MB |
| Memory, measured after, Thamel | 226 MB | 333 MB | 409 MB | 575 MB |

Met: memory at every level; draw calls and triangles when the road is dry; script time at Low, Balanced and Cinematic. Not met: draw calls and triangles with the mirror drawing (a wet road, or water in view), by 133 calls and 0.07 M triangles; script time at Detail in one run of two.

## Not measured

- Any phone, tablet or integrated GPU.
- Driving at speed. Every figure is from a standing car at the spawn point; streaming in new pedestrians and vehicles while moving, and motion blur, were not timed.
- Night, and districts other than the three listed.
- Long sessions: memory growth, leaks on district change.
- Per-feature cost of the features listed under "Not resolved".
- The profiler's own cost while it is on.
