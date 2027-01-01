# GalliBound original character and environment plan

## What works today

All 33 playable areas have residents you can meet on foot. Asan has 21 authored characters. The other 32 mapped districts and Pipal Danda have 938 possible residents built from local story and wardrobe components. A district normally draws from 28 identities, or 42 in Thamel. Only a subset appear at once. The same person can return on another stretch of pavement.

A resident's ID belongs to a home district. It determines the name, story, occupation, close contact and appearance. A player’s fictional name determines the first-pass body proportions and clothing colours. Only in-game events change trust. These records stay in the current browser at the same game address. The public build uses scripted dialogue. Voice-provider development builds can share a small set of relationship facts with explicit permission.

The existing two human base models still limit facial variety. The new daypack, clothing choices and population rules were created here. No additional art packs are required. Multiplayer currently shows other drivers through their vehicles.

## Art rule

Create every new mesh, rig, animation, material, texture, decal, type treatment and sound in the project. Keep editable source and the generator or export recipe alongside each runtime asset. Use original drawings, our own measurements and consented recordings as references. Avoid stock models, downloaded scans, texture libraries, extracted game files and traced likenesses. Keep a record of author, source, units, revision, export settings and runtime cost for each asset.

## Build order and review gates

| Pass | Work | What must be true before expanding |
| --- | --- | --- |
| 1. Identity | Keep the district and roster number stable as stories and art change. Persist an appearance version and explicit choices alongside a player profile. Add a creator with an in-game preview, randomize, undo and save. | Travel away, reload and return. The same resident has the same face, clothing details, voice choice and history. A name change never transfers someone else's history. |
| 2. Original bodies | Sculpt adult bodies in Blender at metre scale. Build joint loops, hands, feet, teeth, eyelids and an original skeleton. Paint weights and corrective shapes for elbows, knees, shoulders, hips and sitting. | Check a full turn, walking, crouching and entering both sides of every vehicle. Soles meet sloped ground and hands reach the steering wheel without stretching. |
| 3. Faces and hair | Author head shapes and independent controls for jaw, cheeks, brow, nose, eye spacing, ears, hairline, complexion, age detail and asymmetry. Build hair from our own curves and cut cards. Add optional glasses, scars, facial hair and jewellery. | A contact sheet of 20 unlabelled people stays distinguishable in the same plain outfit under neutral light. Names, jobs and places never impose a skin tone or facial shape. |
| 4. Clothing | Draft original garments from panels, seams and folds. Build shirt, kurta, jacket, shawl, trousers, sari, footwear, helmets and workwear variations. Give each garment fit rules, weather states and wear at cuffs, soles and straps. | People remain recognisable in silhouette at 20 m. Check clipping during walking, sitting, speaking and riding. Test a wet night and dry noon. |
| 5. Acting | Hand-key body weight shifts, walk cycles, gestures, braking reactions, conversation turns, gaze, blinks and breathing. Layer mouth shapes for Nepali, Hindi and English over the dialogue timing. Give people distinct stride lengths, pauses and habitual gestures. | Watch a shopkeeper meet a returning friend and a driver they distrust. With sound off, posture and personal space should communicate the difference. |
| 6. Multiplayer | Save an opaque player ID and transmit only a validated, versioned set of appearance options. Render nearby people on foot and in vehicles. Keep private chat, journal and relationship state on the owner's device. | Two players with identical names can choose different faces. Both clients show the same choices after reconnecting. |
| 7. Streets and vehicles | Model original buses, taxis, bikes and interiors. Build modular shop shutters, steps, wiring, signs, drainage, masonry and roofs. Author brick, plaster, wood, paint, glass and asphalt procedurally. Use physical scale, contact shadows, wetness masks, reflection probes and consistent exposure. | Review a walk from a shop to a taxi at eye level in Thamel, Doti and Delhi. Check door heights, tyre contact, reflected signs, shadow direction and puddles. Remove visible repetition before reusing a kit. |
| 8. Asset replacement and performance | Audit the legacy files listed below. Replace each external art dependency with an original source and export. Create lower-detail meshes, shared materials and animation budgets. Track frame time, draw calls and memory during repeated district changes. | An offline build loads only allowlisted project art. Compare screenshots at 2, 10 and 40 m, measure on target phones and desktops and verify that changing detail level preserves identity. |

## First playable review

Build one original character from start to finish. Meet them in Thamel, ask about their family, help their friend and return after a rainy drive. Record the encounter at noon and night with the same camera distance. Compare the face, gait, fabric, eye contact, recognition and journal. Repeat the same route with a different player profile. Once the character works at conversation distance and at street scale, expand the kit across the other districts.

## Existing dependencies to replace

Start with the [human models and animations](../visual-v3/ASSET_PROVENANCE.md), [vehicles and environment](../visual-v4/ASSET_PROVENANCE.md), [materials](../asset-staging/PROVENANCE.md) and the satellite ground layer in mapped districts. Keep existing attribution while any of these files remain in use. Replace photographic ground imagery with generated lane surfaces, courtyards, gardens and terrain materials.

Keep a separate inventory for code libraries and the geography that locates roads and elevations. The current game uses Three.js, Rapier, OpenStreetMap and elevation data. A fully self-authored geography option would need independently surveyed or fictional layouts. Pipal Danda is the starting point for that option.
