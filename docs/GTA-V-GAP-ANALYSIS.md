# What separates GalliBound V4 from GTA V?

**The biggest gap is what happens between destinations.** In Asan, you can meet someone, earn their trust, take a fare, get into trouble and come back to a different greeting. Drive to another district and much of that social world falls away. Improving the graphics would make the change of scenery more convincing. It would still leave the player asking what to do next.

This is a review of the V4 working build. It covers gameplay, presentation, technology and production. The [roadmap](ROADMAP.md) tracks individual features. This review explains which gaps affect the player most and how to tell when they have been closed.

## The comparison

The main reference is **GTA V Story Mode**. Rockstar describes an [interwoven campaign, city and countryside, planned heists and optional activities](https://www.rockstargames.com/newswire/article/o349k552518949/grand-theft-auto-v-now-available.html). The [Enhanced PC edition](https://store.steampowered.com/app/3240220/Grand_Theft_Auto_V_Enhanced/) also sets a high bar for lighting, spatial sound and loading. [GTA Online](https://www.rockstargames.com/gta-v) raises separate questions about operating a shared world. Those are covered separately below.

The proposals here are original design choices for GalliBound. The goal is to give players the same confidence that they can go somewhere, find something worth doing, improvise and see consequences. We can do that with our own characters, languages, roads and stories.

## Where V4 stands

| What we can verify | What the number leaves out |
| --- | --- |
| [34 areas and 68 signed gates](../visual-v4/WORLD.md) | The [32 mapped districts](../visual-v4/PLACES.md) are each 560 m square. Their combined footprint is about **9.72 km²** before accounting for overlaps, buildings or inaccessible terrain. This excludes Asan and Pipal Danda. It measures separate squares, not a continuous playable region. |
| [21 named characters](../visual-v4/public/walk-state.js) with [stories and local memory](../visual-v4/public/street-stories.js) | Their relationships and activities are concentrated in Asan. Pedestrians in mapped districts mainly provide street activity. |
| [10 mission definitions](../visual-v4/public/missions.js) in the reviewed working tree | Three are courier errands. Taxi logic already includes pickups, tips and passenger comfort. These short activities have yet to form a connected campaign. |
| [13 vehicle presets](../README.md#what-works-today), driving physics, damage, walking and pursuits | A vehicle preset does not guarantee distinctive handling, passenger behavior, visible damage or a reason to own and maintain the vehicle. |
| [Local multiplayer](../visual-v4/MULTIPLAYER.md) with rooms, vehicle contact, weather and chat | Players can meet while seeing different traffic, pedestrians and police pursuits. |

## 1. The five gaps players feel first

| Priority | What breaks the experience | What would close the gap |
| --- | --- | --- |
| 1. Continuous travel | Gates make every area reachable, but the player skips the changing landscape, junctions and decisions between them. | Build a playable road between two neighboring districts. Load approaching streets, traffic, terrain and collisions in the background. Keep the car, camera, passengers, weather, GPS route and pursuit intact across the boundary. |
| 2. Reasons to explore | Many buildings are scenery. Arriving in another town often changes the view more than the available actions. | Give each neighborhood a recognizable landmark, enterable spaces, a local job, a surprise encounter and people who react to a return visit. Check this on foot as well as at driving speed. |
| 3. Story and consequence | Short missions and personal backstories rarely build toward a larger decision. | Write a multi-part story with recurring characters, different ways to solve a problem, playable transitions, checkpoints and consequences that appear later. Let a failed delivery change who will hire the player. |
| 4. Movement and physical contact | A player can drive, walk, sprint and fight, yet a curb, steep slope, vehicle door or crowd can reveal limited movement and animation. | Improve foot placement, turning, braking, impact recovery, stairs, vaulting and camera collision. Blend between actions so hands meet doors, feet stay planted and the camera preserves visibility. |
| 5. A world that reacts consistently | A witness, a patrol, a passenger and another driver can each respond to different parts of the same incident. | Give them a shared account of the event. A crash should interrupt the fare, divert traffic, trigger appropriate witness reactions and create a coherent response even after the player leaves the car. |

## 2. Gameplay and simulation

| Area | What still needs work |
| --- | --- |
| Road design and navigation | The [atlas and GPS](../visual-v4/public/atlas.js) already route along roads. Improve lane guidance, recognizable junctions, alternate paths, walking directions and rerouting around obstructions. Make routes legible from signs and landmarks without constant map checks. |
| Traffic | Extend [existing traffic rules](../visual-v4/TRAFFIC_SIMULATION.md) to more varied intersections, merges, passing, overtaking on hills and yielding to emergency vehicles. Handle blocked lanes and gridlock without vehicles disappearing in view. |
| Pedestrians and crowds | Connect home, work, transit and leisure through actual paths. Give people destinations, group behavior, queues, reactions to rain and believable ways to escape danger. Keep important people consistent when they leave view. |
| Conversation | The [public game](../visual-v4/NPC_WALK_VOICE.md) uses scripted replies and optional device voices. Build richer follow-ups tied to a character's goals, relationships, location and recent events. Make promises affect missions. If live AI is enabled, keep game rules authoritative and provide local fallbacks for delays and outages. |
| Police and emergency services | [Wanted stars, patrols, arrest and hospital recovery](../visual-v4/POLICE.md) exist. Improve sight lines, last-known positions, searching on foot, coordinated pursuit, roadblocks, surrender and emergency responses. Show players why they were spotted and when they have escaped. |
| Combat and damage | Expand timing, dodges, readable attacks, hit reactions, falls, recovery and opportunities to retreat. Decide whether ranged combat and cover serve the story. Either choice needs consistent collision, sound and animation. |
| Vehicle handling | Tune grip loss and recovery, weight transfer, hill starts, wet braking, motorcycle balance, steering feedback and suspension for each class. Test the same mountain descent in a taxi, motorcycle and loaded minibus. |
| Vehicle ownership | Add garages, saved vehicle condition, meaningful repair costs, modifications, storage and recovery of abandoned vehicles. Make dents, broken lights, glass and loose parts reflect actual impacts. |
| Traversal and transport | Improve slopes and steps, then add jumping, climbing and swimming where the map supports them. Make buses and tempos usable as a passenger. Boats, trains and aircraft would need destinations, routes and gameplay of their own. |
| Economy and progression | Earnings, health, respect and tea purchases are a start. Add useful things to save for, recurring costs, route unlocks, new contacts, homes and reasons to revisit old neighborhoods. Test whether one easy job makes all other work pointless. |
| Activities and replay | Mix authored missions with chance encounters, races, local sports, deliveries, festivals and quiet discoveries. Offer different outcomes, mission replay and reasons to return after the main story. |
| Saving and recovery | [Browser storage](../visual-v4/public/street-stories.js) already keeps relationship and mission data. Restore the whole journey together, including position, vehicle, passengers, timers and task stage. Handle corrupt saves, updates, unavailable storage and duplicate rewards. |

## 3. Art, animation, sound and usability

| Area | What still needs work |
| --- | --- |
| Regional identity | Turn approximate building footprints into recognizable streets. Give Kathmandu, Pokhara, Dhangadhi and Indian districts distinct architecture, signs, wiring, surfaces, vegetation, clothing and sounds. Ask local residents to review routes and details. |
| Interiors and objects | Start with a tea shop, workshop, garage and home. Give each a purpose, usable doors, furniture, lighting, camera clearance and characters who move between inside and outside. Add props that respond to touch and impact. |
| Terrain and water | Improve transitions between elevation samples, roads, steps, retaining walls, bridges, riverbanks and buildings. Water is currently visual. Decide where a person or vehicle can enter it and how recovery works. |
| Lighting and materials | Build on the [cinematic mode](../visual-v4/public/cinematic.js) with contact shadows, night lighting, believable glass, wet reflections, headlight response and consistent materials. Check visibility in rain and darkness on lower graphics settings. |
| Characters and performance | More varied faces, bodies, clothing, hair and silhouettes would make people recognizable. Add eye contact, facial expressions, lip sync, gestures and reactions while listening. Direct important scenes with camera placement, timing and editing. |
| Soundscape | Engine and [weather effects](../visual-v4/WEATHER.md) need a surrounding street scene. Add spatial footsteps, horns, markets, workshops, temple bells, indoor acoustics and distance cues. Mix dialogue so it remains clear in traffic. Record original performances and clear rights for any radio programming. |
| Interface and onboarding | Teach controls through a playable first job. Keep the current objective, destination, passenger and wanted state clear. Offer a contact list, messages and mission history. Explain why an interaction is unavailable. |
| Language and accessibility | Complete Nepali and Hindi stories and menus with native review. Test Devanagari line breaks, subtitle size and contrast, speaker labels, remappable controls, gamepads, touch layouts, reduced camera movement and cues that work without color or sound. |

## 4. Technology and production

| Area | What could prevent the game from scaling |
| --- | --- |
| Loading and memory | Larger regions require advance loading, reusable model variants, texture budgets, distant simplified scenery and reliable disposal. Drive back and forth repeatedly to find leaks, blank terrain, late collisions and visible changes in detail. |
| Frame pacing | [Earlier profiling](../visual-v4/PERFORMANCE.md) recorded stalls under specific browser conditions. Those results cannot establish current performance across devices. Measure cold start, slow frames, memory and input delay on named phones, integrated graphics and desktop GPUs. |
| Simulation cost | A crowded district cannot update every distant person at full detail. Use simplified schedules away from the player and restore nearby people without changing their identity, destination or relationships. |
| Game architecture | [Driving](../visual-v4/public/drive.js) and [walking](../visual-v4/public/walking.js) coordinate many systems. Establish who owns actor identity, time, mission events and save data. Test transitions such as arrest during a fare or switching cars during a pursuit. |
| Content tools | Give contributors a preview for placing routes, characters, dialogue, triggers and checkpoints. Validate unreachable objectives, broken references, missing translations, budgets and asset credits before accepting a district. |
| Quality assurance | Automated rules tests are valuable. Add repeatable full journeys, long play sessions, save upgrades, accessibility checks, device testing and independent playtests. Record where players get stuck, lose progress or stop having fun. |
| Team and scope | Sustained work needs writers, level designers, environment and character artists, animators, audio producers, engineers, testers and regional reviewers. Measure how long one finished neighborhood takes before estimating a whole country. |
| Distribution and rights | Maintain [asset provenance](../visual-v4/ASSET_PROVENANCE.md), map credits, permissions for voices and photos, release builds, update rollback and a dependable public deployment. Budget separately for hosting and any optional AI usage. |

## 5. The additional gap to GTA Online

A strong single-player release can stand on its own. Public multiplayer introduces another set of commitments.

- **Shared reality.** Synchronize people on foot, traffic, police, vehicle ownership, damage and mission outcomes. Test two players approaching the same intersection from different directions.
- **Fair progression.** Have the server validate important actions and rewards. Handle reconnects, delayed packets, duplicate requests, interrupted trades and conflicting claims to a vehicle.
- **Playing together.** Add parties, invitations, co-op job roles, shared checkpoints, fair payouts and a way to finish after a teammate leaves.
- **Community safety.** Provide mute, block, reporting, moderation, privacy controls and clear rules for chat and optional voice. Plan for griefing before inviting strangers into public rooms.
- **Operations.** Public servers need capacity planning, monitoring, backups, recovery, version compatibility and people responsible for incidents and player support.

## What to build first

**Make one 15-minute journey worth playing twice.** Use Asan for the story and Pokhara Lakeside and Mahendra Pul for the first connected driving route. Keep longer-distance travel explicit while building the local road between the two Pokhara districts.

1. Anita asks the player to deliver a fragile package. The player can ask why, negotiate payment or decline. A previous favor changes her offer.
2. The player travels to Pokhara, meets a named contact and chooses between two routes. Rain, traffic and vehicle condition affect the choice.
3. A blocked road creates a decision. Wait, reroute or park and finish on foot. A collision can bring witnesses and police. A careful driver can finish without a pursuit.
4. The recipient reacts to the package condition and timing. The player spends earnings at a garage, saves and reloads. Anita remembers the result when the player returns.

### Proposed acceptance tests

These are targets for the first route. They are not measured results.

- At least 8 of 10 first-time players finish without a developer explaining the controls.
- Both routes are viable. At least one meaningful decision changes a later conversation, payment or job offer.
- Cross the local district boundary 20 times with no missing road, lost passenger, reset pursuit or duplicated reward. Verify checkpoint recovery during pickup, transit and delivery.
- On each declared minimum device, at least 95% of frames finish within 33.3 ms during the same ten-minute route. Record every stall longer than 100 ms and compare memory after repeated runs.
- Complete the job with audio muted, the mic denied and external AI unavailable. Repeat with a controller and with touch controls before claiming support for those inputs.

**Expansion rule.** Once this works, repeat it in Dhangadhi with a different local story, streets and job. Track how much code and art had to be rebuilt. That result will tell us whether the team can bring the same depth to all 34 areas.
