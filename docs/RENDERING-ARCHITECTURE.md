# How GalliBound draws a frame

This describes the renderer as it is in the code at `main` 086cd8f, plus the profiler added on `aaa-audit`. It is a map for anyone adding a rendering feature: where a frame is built, in what order, what switches each part on, and what happens when a part fails. Costs are in [PERFORMANCE-BUDGET.md](PERFORMANCE-BUDGET.md).

## The short version

- **Engine.** Three.js r188 on WebGL2, forward rendering, no build step. One `WebGLRenderer`, one scene, one perspective camera (`visual-v4/public/drive.js`).
- **Lights.** One hemisphere light, one directional sun (or moon), two point lights that jump to the two nearest street lamps, one headlight spot. Rooms add their own point lights. Everything else that glows is emissive material, a painted pool of light on the ground, or the image-based light from the sky.
- **Two ways to the screen.** Low, Balanced and Detail draw the scene straight to the canvas with Three's ACES tone mapping. Cinematic draws it into a half-float HDR buffer and runs a post chain (`cinematic.js`).
- **One exit.** `present()` in `drive.js` is the only place a game frame reaches the screen. Driving, walking and door transitions all call it.
- **One switchboard.** `gfx.js` decides which optional features run. Each feature has its own module, a key, a quality level, and a report that checks can read from `#scene[data-gfx]`.

## A frame, in order

`animate()` in `drive.js` runs once per display frame. The order below is the driving path; on foot, `walking.update()` takes the place of the vehicle physics step.

| Step | Where | What it does |
| --- | --- | --- |
| 1. Lighting set-up | `visualLighting()` | Places the sun from the sky state (or the clock when the sky feature is off). Decides who draws shadows this frame. Marks the single shadow map for redraw when the viewer has moved 6 to 13 m or the sun has moved. |
| 2. City | `cityFrame()` | Advances the clock, steps traffic and pedestrians (`traffic-sim.js`, or `place-mode.js` in a mapped district) and moves their models. |
| 3. Weather and sky | `weatherFrame()` | `skyFrame` updates the dome, fog, light colours and exposure, and re-bakes the image-based light (PMREM) only when the sky has visibly moved. `weatherStep` moves rain and wetness. `shadowFrame` runs the cascaded sun when it is on. |
| 4. Physics | `sim.step()` | Rapier vehicle simulation at a fixed 120 Hz, interpolated for drawing. |
| 5. Camera and car art | in `animate()` | Chase, bonnet or cockpit camera; wheel and body pose. |
| 6. Draw | `present()` | See below. |
| 7. Overlay | `drawDrivingView()` | Speed streaks and, in the cockpit view, the cabin and hands, drawn over the finished frame. |

### Inside `present()`

1. `scatterFx.frame()`: subsurface scattering finds new skin, leaf and cloth materials and patches them (`gfx-sss.js`). No pass of its own.
2. `lightStreet()`: moves the two pooled lamp lights to the nearest lamps. Off at Low.
3. `renderReflection()`: the planar mirror (`gfx-reflect.js`). When the road is wet, or the camera is beside still water, the whole scene is drawn once more from below a horizontal plane into a half-resolution buffer (at most 960 px wide). It skips the shadow maps, and drops to every other frame when its own cost passes 3 ms.
4. `particles.frame()`: steps the particle pool and uploads it. One instanced draw call in the main pass (`gfx-particles.js`).
5. The scene itself: straight to the canvas, or through the cinematic chain.

### Shadow passes

Shadows are drawn inside the scene's own render call, by Three's shadow-map code.

- **Balanced (not on touch devices) and Detail when the cascades are unavailable:** one 1024 px map around the viewer, redrawn only when the viewer or the sun has moved. Static most frames.
- **Detail and Cinematic with `shadows` on:** two cascades of 2048 px each out to 130 m, redrawn every frame so cars and people cast moving shadows (`gfx-shadows.js`, built on Three's `SunLight`). Small moving parts do not cast; people cast only within 30 m. The sampler is the game's own: hardware-filtered compare with contact hardening.

### The cinematic chain

`createCinematic().render()` in `cinematic.js`. Every pass after the first is a full-screen triangle pair.

| Order | Pass | Resolution | On when |
| --- | --- | --- | --- |
| 1 | Scene into an HDR half-float target with a depth texture, 2x MSAA | full | always in Cinematic |
| 2 | Ambient occlusion, estimate then depth-aware blur (`gfx-ao.js`) | half | `ao` |
| 3 | Volumetric light: sun shafts and lamp and headlight cones, then blur and upsample onto the scene (`gfx-shafts.js`) | half | `shafts` |
| 4 | Camera motion blur from depth and last frame's camera; the driven car is kept sharp (`gfx-post.js`) | full | `blur`, and only while something moved |
| 4a | Light meter: the scene at 32 x 18 as log luminance, read back without waiting, every fourth frame (`gfx-lens.js`) | 32 x 18 | `adapt` |
| 4b | Heat haze: bends the picture up to 5 pixels (a typical ripple is one or two) over the driven car's exhaust and warm bonnet, over steam and smoke sources, and low over dry sunlit asphalt in the distance (`gfx-lens.js`) | full | `haze`, and only while something hot is in view |
| 4c | Depth of field: occlusion is laid on first, then a 28-tap gather blurs it with the rest. The car is sharp from end to end, or both people in a conversation (`gfx-lens.js`) | full | `dof`, and only at rest with the view turned, or in a conversation on foot |
| 5 | Bright pass for bloom, capped so a sun glint cannot wash the picture | quarter | always |
| 6 | Two rounds of separable blur (four passes) | quarter | always |
| 7 | Final: apply occlusion, screen-space bounce on wet road, add bloom, ACES-fit tone curve (exposure times the eye adaptation), colour grade table, contrast and split tone, vignette, grain | full | always; the grade needs `grade` |

Notes on the final pass:

- With `ao` off it still darkens creases with a small eight-tap depth test, so Cinematic never looks flatter than Detail. It is skipped when the picture arrives already occluded (motion blur, depth of field): from the sharp depth it would draw hard dashed lines over a soft street.
- Wet road reflection there is screen-space: a 21-step ray march, used only where the road shader wrote a wet film into the alpha channel. It can only reflect what is on screen. The planar mirror in step 3 of `present()` covers the rest.
- The grade is a 32-cubed table mixed from baked looks by hour, weather and indoors (`gfx-post.js`).
- Haze comes after motion blur and before focus: it is in the world, focus is in the lens, and both come before bloom so that a glow is of what is finally on screen. Haze is off indoors and whenever the system asks for reduced motion.
- Eye adaptation moves the exposure by a factor between 0.80 and 1.38 about what the hour already sets, easing over roughly 0.7 s towards dark and 1.5 s towards bright. It compares the frame with what that hour is expected to read (measured on the open street at noon and at 23:00), so night is not lifted towards day. From the driver's seat less is expected, because the dark dashboard fills the lower third.
- The tone curve is an ACES fit applied in the shader. The other levels use Three's built-in ACES tone mapping. The two are close, not identical.

## The switchboard

`gfx.js` holds the table. A feature runs when its level is reached and the address has not switched it off.

| Key | Module | First level | What it is |
| --- | --- | --- | --- |
| `noise` | `gfx-noise.js`, `gfx-surface.js` | Balanced | Large-scale tone, damp and grime variation in world space |
| `maps` | `gfx-noise.js`, `gfx-surface.js` | Balanced | Procedural normal and roughness detail, triplanar, baked in a worker |
| `sky` | `gfx-sky.js` | Balanced | One sun model for the dome, fog, lights and image-based light; two CC0 HDRIs for cloud structure |
| `particles` | `gfx-particles.js` | Balanced | Exhaust, dust, spray, leaves, smoke, steam, insects in one draw call; pool of 4500, 7000 or 9000 by level |
| `ao` | `gfx-ao.js` | Detail | Contact shade in the surface shaders at Detail; screen-space pass at Cinematic |
| `shadows` | `gfx-shadows.js` | Detail | Two-cascade soft sun shadows |
| `reflect` | `gfx-reflect.js` | Detail | Planar mirror for wet roads and ponds; wetness builds and dries |
| `sss` | `gfx-sss.js` | Detail | Light through skin, leaves and cloth |
| `shafts` | `gfx-shafts.js` | Cinematic | Volumetric light |
| `blur` | `gfx-post.js` | Cinematic | Camera motion blur |
| `grade` | `gfx-post.js` | Cinematic | Colour grade by hour and weather |
| `haze` | `gfx-lens.js` | Cinematic | Heat haze from real sources (`?gfxhaze=show` paints where, `?gfxhaze=hot` starts with a warm engine) |
| `dof` | `gfx-lens.js` | Cinematic | Depth of field for looking, never for getting about (`?gfxdof=on` forces it, `?gfxdof=show` paints the blur circle) |
| `adapt` | `gfx-lens.js` | Cinematic | Eye adaptation |

Address switches, for checks and for measuring one feature:

- `?gfx=-ao,-blur` runs everything the level allows except these.
- `?gfx=only:shafts` runs just one.
- `?gfx=off` runs none.
- `?profile=baseline` skips the surface, reflection, sky, shadow and particle set-up altogether, for comparing against the plain renderer.

Rules a new feature follows: its own key in `FEATURES`, its own module, a `gfx.report()` that says what it actually did, and material changes through `patch()` in `gfx-surface.js` so that shader patches chain instead of overwriting each other.

## Quality levels

Set by the menu, or `?graphics=low|balanced|detail|cinematic`. `setVisualQuality()` in `drive.js`.

| Level | Render scale | Shadows | Optional features | Path |
| --- | --- | --- | --- | --- |
| Low | 0.5, at most 1600 x 900 | none | none; lamp lights off; no particles | direct |
| Balanced | 1.0, at most 1600 x 900 | one 1024 map by day, not on touch devices | noise, maps, sky, particles | direct |
| Detail | up to 1.25, at most 1920 x 1080 | two 2048 cascades | adds ao (contact), shadows, reflect, sss | direct |
| Cinematic | as Detail | as Detail | adds shafts, blur, grade; ao becomes screen-space; bloom and film finish | HDR chain |

Render scale never exceeds the device pixel ratio, so a 1280 x 720 window on a standard display draws 1280 x 720 at Balanced, Detail and Cinematic, and 640 x 360 at Low. Antialiasing is the canvas's own MSAA on the direct path (off on touch devices) and 2x MSAA on the HDR target in Cinematic.

### Changing level

A new level needs new shaders for nearly every material, and the renderer builds a shader the first time something is drawn with it. `gfx-warm.js` rehearses the change instead of freezing on it:

1. The level is applied and three frames run dry: every draw of the game's scene, and anything headed for the screen, goes to `renderer.compile()` instead, which writes the shaders' source and draws nothing. The requests to build them are held back. The shadow pass's depth shaders, which `compile()` does not reach, are asked for through stand-in materials with the same cache key.
2. The old level is applied again and drawn as usual behind a "Preparing … graphics" line, while the held builds are sent four at a time (`KHR_parallel_shader_compile` builds them off the main thread).
3. When all are ready and each has been opened once, the new level is applied for good.

If nothing needed building the new level simply stays after step 1. Without the extension, with `?gfxwarm=off`, or if the game is not drawing frames, the level is applied directly. `#scene[data-warm]` says which phase it is in and what the last change cost. It covers a change of level, not a change of district.

Character texture maps follow the level too (`rig-textures.js`): 512 px at Low, 1024 px at Balanced, Detail and Cinematic, heads and hair 2048 px at Cinematic. They are scaled as the bodies load, and re-read from the model file a moment after a level that needs more.

## What adapts while you play

- **Render scale.** While the player is steering, if two seconds average under 24 fps the scale drops by 0.1, down to 0.5. It is not raised again until the level is set again.
- **City pressure.** Frames over 120 ms raise a counter, ordinary frames lower it. High pressure halves the city update budget, halves the shadow redraw rate at 4, and switches the cascades off at 8.
- **Shadow cadence.** When the smoothed frame time stays above 17.6 ms for a second, the cascades are redrawn every second or third frame, and retried at full rate later with a back-off. This threshold assumes a 60 Hz target.
- **Mirror cadence.** The planar reflection drops to every other frame when it costs more than 3 ms of script time, and gives its buffer back after four dry seconds.
- **Mirror for water.** A pond claims the mirror only while an occlusion query on its own outline has found it on screen in the last 0.7 s, so water behind buildings costs one tiny draw and no second pass.
- **Shadow casters.** Static scenery goes into the cascades as merged 80 m squares, which each cascade culls. A moving caster whose shadow cannot reach the depth where the far cascade is first read is drawn into the near one only.
- **Probe.** Instanced scenery of 32 copies or more is drawn into the probe's faces through a stand-in holding the copies within 60 m.
- **Sky bake.** The image-based light is re-baked only when the sky has moved enough to see, and put off during a slow frame.

## Fallbacks

Nothing optional is allowed to blank the screen. Each optional pass asks after every draw whether its shader was built, not only after the first: the first draw may be a rehearsal (`gfx-warm.js`) that has only sent the shader off, and a failure shows when it is first really used.

| If this fails | What happens |
| --- | --- |
| No float colour buffers, or any error in the chain | Cinematic draws the plain scene and the menu reports it is using Detail |
| Screen-space occlusion throws | `ao` falls back to contact shade in the surface shaders |
| Volumetric pass throws | The chain continues with the untouched scene colour |
| A lens shader does not compile, or a lens pass throws | Haze, focus or adaptation switches off by itself, the chain goes on with the colour it had, and the report says why |
| Sky shader does not compile, or HDRIs do not load | Fixed sky texture and the clock's own light values |
| Cascade shader does not compile, or `SunLight` does not load | The single shadow map |
| Mirror shader or pass fails | Road and water keep the sky reflection they had |
| Particles throw | The pool is disposed and the report says why |
| No occlusion queries (WebGL 1) | A pond claims the mirror whenever its bounding sphere is in the view, as before |
| No `KHR_parallel_shader_compile` | A level is applied at once and its shaders build as they are first drawn |
| No Web Worker | Surface maps bake on the main thread, one per turn of the event loop; until a map arrives its shader reads a flat 1 x 1 texture |

`renderer.debug.onShaderError` in `drive.js` works out which feature a failed program belongs to and fails only that one.

## Where things are

| World | Built by | Notes |
| --- | --- | --- |
| Asan Street (default) | `drive.js`, `asan-city.js` | Hand-built; merged and instanced geometry |
| Mapped districts (`?place=…`) | `place-mode.js`, `place-world.js`, `place-roofs.js`, `place-terrain.js`, `place-flora.js` | Extruded OpenStreetMap footprints on sampled terrain, 560 m square |
| Rooms | `interior-view.js` | Built 40 m under the ground; sky, cascades and the mirror switch off below y = -20 |
| Traffic and people | `traffic-render.js`, `walking.js`, `place-life.js` | Rigged GLB characters, GLB and procedural vehicles |

## Measuring it

- **Overlay.** Press the backquote key, or add `?profiler=1`. `gfx-profiler.js` shows frame rate, script time, GPU time from a timer query, draw calls and triangles split into scene, sun shadows, reflections and post, object and texture counts, an estimate of GPU memory, people and vehicles, and the time spent in physics and in the city update. Off, it wraps nothing and costs nothing.
- **From a script.** `python tools/check-gfx.py <shots-dir> --profile --uncapped …` prints the same numbers as JSON under `"profile"`. They are also on `#scene[data-profile]`.
- **How the split is made.** While the overlay is on it stands in front of `renderer.render`, `renderer.shadowMap.render` and `renderer.setRenderTarget`, and puts them back when it is switched off. A render of the game scene with the game camera is "scene"; the game scene with any other camera is "reflections" (today the mirror; a reflection probe will land here too); anything else is "post and overlays".

## What this renderer is not

Stated plainly so plans stay honest:

- Forward only. There is no G-buffer, so screen-space effects rebuild position and normal from depth.
- No ray tracing and no real-time global illumination. Indirect light is the sky's image-based light plus ambient occlusion.
- Only the sun casts shadows. Lamps, headlights and room lights do not.
- No per-object motion vectors. Motion blur follows the camera; moving traffic is not blurred on its own.
- No temporal antialiasing, and so no temporal upscaling.
- No occlusion culling beyond Three's frustum test, and no level-of-detail system for buildings.
- Textures are procedural or small CC0 maps. There is no texture streaming.
