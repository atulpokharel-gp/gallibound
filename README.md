# GalliBound

*Every lane has a story.*

**[Play GalliBound in your browser](https://gallibound.pokharelatul5.workers.dev/)** · [Start on Kanti Path](https://gallibound.pokharelatul5.workers.dev/?place=kathmandu-thamel&view=kanti&hour=12) · [Walk Thamel](https://gallibound.pokharelatul5.workers.dev/thamel/)

The Cloudflare build supports single-player exploration, typed conversations and optional on-device speech. Multiplayer and live AI voice need a separately configured Node server.

**A browser driving and street-life game set in Nepal and India.** Take a taxi through Thamel, follow the lakefront in Pokhara or try a hill start in Darjeeling. In the hand-built Asan district, park the car and step out. Ask the taxi driver how he ended up here. Come back a few days later and he remembers you.

**[Suggest something to build](https://github.com/atulpokharel-gp/gallibound/issues/new/choose)** · **[The road to a GTA-scale game](docs/ROADMAP.md)** · [Talk about ideas](https://github.com/atulpokharel-gp/gallibound/discussions)

**[Tea for a Friend](https://github.com/atulpokharel-gp/gallibound/releases/tag/tea-for-a-friend)** is a one-minute scripted film set at Anita’s tea stall in Asan. Download the film in [नेपाली](https://github.com/atulpokharel-gp/gallibound/releases/download/tea-for-a-friend/GalliBound-Nepali.mp4), [हिन्दी](https://github.com/atulpokharel-gp/gallibound/releases/download/tea-for-a-friend/GalliBound-Hindi.mp4) or [English](https://github.com/atulpokharel-gp/gallibound/releases/download/tea-for-a-friend/GalliBound-Tea-for-a-Friend.mp4). The story previews our plans for characters who remember returning players.

![Driving uphill past pedestrians and a three-wheeler in the Darjeeling district](docs/darjeeling.png)

*Darjeeling in V4. The road layout comes from OpenStreetMap, the slopes come from elevation data, and the buildings use a mix of mapped footprints and generated scenery.*

## Walk Thamel

Choose **Walk Thamel** at startup or **H → World → Walk Thamel** during solo play. On foot in mapped Thamel, press **N** to step into the hand-built lane. You can also [start the walk directly](http://127.0.0.1:8791/thamel) while the server is running.

For the whole evening in one session, choose **Thamel After Rain** at startup or [open it directly](http://127.0.0.1:8791/?scenario=thamel-after-rain): start the car in the rain, park by the Loom sign, walk the lane and drive on after dark, with the trip saved in your browser.

Walk into Loom, Summit, Padma Spa and Pulse Club. Talk to Milan about a delivery, bargain for a hat, or ask the DJ how he made his first beat. Use **WASD** to walk, drag to look and press **E** to interact. Keys **1–4** guide you through the doors. See the [Thamel controls and build guide](visual-v4/THAMEL.md).

## [Thamel after dark](https://gallibound.pokharelatul5.workers.dev/?place=kathmandu-thamel&hour=22&graphics=cinematic&weather=clear)

Explore 1 km² of Kathmandu with 194 road segments and 2,984 mapped buildings. Stop and press **F** to walk among shoppers. Watch for companions pausing to talk or moving aside for motorcycles. [See the street](docs/thamel-market.jpg) · [Explore on foot](docs/thamel-walk.jpg) · [How it works](visual-v4/PLACES.md#thamel-after-dark)

## Street details

The 32 mapped districts and Pipal Danda each have local shop signs, a colour palette and street fittings. Look for timber eaves in Dipayal, woodwork in Patan and lakefront balconies in Pokhara. Low graphics reduces the number of distant details. [How the streets are drawn](visual-v4/PLACES.md#street-details)

| [Dipayal, Far-Western Nepal](https://gallibound.pokharelatul5.workers.dev/?place=doti-dipayal&hour=12) | [Lakeside, Pokhara](https://gallibound.pokharelatul5.workers.dev/?place=pokhara-lakeside&hour=12) |
| --- | --- |
| ![Timber rails and market signs in Dipayal](docs/doti-dipayal.jpg) | ![Lakefront balconies and street banners in Pokhara](docs/pokhara-lakeside.jpg) |

## People across all 34 areas

Park, press **F** and approach a pedestrian. Press **E** to talk or use **Catch up**. Asan has 21 authored residents. The 32 mapped districts and Pipal Danda share a roster system with 938 additional identities. Residents keep their name, clothes, story progress, trust and personal contacts as the visible crowd changes. The new biographies draw from shared story components.

See the [original character and environment plan](docs/ORIGINAL-CHARACTERS.md) for the avatar creator, original rigs, faces, clothing, multiplayer appearance and replacement of legacy third-party art.

The part of this project we care most about is the characters and the stories behind them. Walk through Asan and meet a taxi driver. Ask how he ended up there. He tells you about leaving his village, the family he sends money to and the small business he wants to own one day. The shopkeeper, the police inspector, the thief and the snack vendor each have their own reasons for being on that street. When you return a few days later, they remember you.

![Three people you talked round follow you into the road for a sit-down protest](docs/street-crowd.jpg)

*Work the crowd in Old Town: Raju came for the money, Anita for her sons, Kamala because nobody calls her scared.*

- **Lives.** All 21 named characters have a life story that comes out over several meetings. The last part waits until you come back another day.
- **Memory.** Use the same fictional name in the same browser and at the same game address. Residents remember favors, vehicle impacts, the vehicle type they saw and whether you sped past. Asan residents also remember fights. Friends share news about your actions.
- **Personal favors.** Press **F** to get out in any area, approach a named resident, press **E** and ask how they ended up here. Open **H → Missions** to accept their favor. Meet them, visit their contact and return. Try Anita, Kiran or Kamala to build a friendship and unlock a business deal. Partners offer a paid order every 24 hours. If trust breaks down, look for **Make amends**.
- **Catch up.** Choose English, नेपाली or हिन्दी in the walking panel. Maya, Anita, Kiran and Kamala each have three story updates that advance with real time or your help. View **Missions → People you know** to revisit an encounter or clear this name’s street history. **Share street history with AI** is off by default and independent of conversation storage.
- **Your manner, your language.** Type politely and you get a warm answer. Shout and they shout back. Type in Nepali and replies, insults and chants come back in Nepali. Women and men speak with matching voices.
- **Beef and fights.** Talk trash with **T**. Some people answer back, some swing, some run. Punch with **X**, block with **Space**. Throw the first punch and the police come, and that person does not forget it. [See a fight](docs/street-fight.jpg).
- **Missions.** Play guess who with any character, run errands against the clock, take a road trip, or talk three people into an illegal bandh, walkout, sit-down or toll gate. What persuades each person is in their life story. [See a pitch](docs/street-pitch.jpg).

All characters and their biographies are fictional. Read more in [talking to residents](visual-v4/NPC_WALK_VOICE.md).

## What we want to build

We want the places to shape how you drive and what you do when you get out of the car. A motorcycle should get through a narrow bazaar lane more easily than a van. A loaded vehicle on a wet hill should demand careful braking. A passenger you meet on foot should be able to give you a job that takes you across town.

The long-term goal is a connected driving and exploration game. Pick up a passenger in Kathmandu, earn enough to repair your car, travel to Pokhara and keep the same vehicle, damage, money and progress. Friends should be able to join the trip and see the same road users and weather.

**Drive to Far-Western Nepal.** At the Asan start, reverse about eight metres with **S** to cross the Dhangadhi gate. After the fade, press **W** again and follow the gold road markings. Each gold arch on the minimap leads to a different map. The turquoise ring is the travel stop.

![Following the gold road arrows from Dhangadhi toward Dipayal Silgadhi](docs/dhangadhi-gate.jpg)

The [gate circuit](visual-v4/WORLD.md) runs through all nine districts of Sudurpashchim. Drive from Dhangadhi to Dipayal Silgadhi, Mangalsen, Martadi, Chainpur, Amargadhi, Gothalapani, Khalanga and Mahendranagar. You can also open **H → World → Place → Nepal · Far West (Sudurpashchim)**.

**Drive to Pipal Danda.** From Asan, drive straight past the turquoise stop. Follow the gold arrows through the gate marked **Pipal Danda · पीपल डाँडा**, 138 metres from the start. After a short transition, drive uphill to the market and turn by the pavilion for a lap around the lake. To return, head downhill and drive through the **Asan · असन** gate. Pipal Danda is a fictional village with an authored slope, separate from the 32 mapped districts.

![Gold arrows point through the bilingual Pipal Danda gate on Asan street](docs/pipal-danda-gate.jpg)

**Try a road trip.** Drive straight ahead from the Asan start for 56 metres. Brake inside the turquoise ring and press **E** or tap **Choose destination**. Pick a nearby district, or select **Other destinations** and press **Go**. You arrive at the next stop in the same vehicle. Use **Back to** for a return trip. The ring on the minimap marks the stop in each district.

**V4 is a playable prototype.** You can also use the menu to switch districts or drive out through a connected edge of a mapped district. Each district loads separately. Continuous roads between cities, persistent careers and hosted multiplayer are future work.

## Run locally

Use Node.js 22.14 or newer, npm and a desktop browser with WebGL 2. Run these commands from a terminal.

```sh
git clone https://github.com/atulpokharel-gp/gallibound.git
cd gallibound
npm run setup
npm start
```

Open [127.0.0.1:8791](http://127.0.0.1:8791/). The first command after cloning installs the pinned Three.js and Rapier packages. The game ships with its maps, elevation grids, models and textures. No API key or map download is needed to play.

### Try a first drive

Choose a fictional name, game sound and optional on-device character voices, then select **Start driving**. **Test mic** requests audio access only when you click it. Its four-second level check stays on your device. You can skip or stop the check, or play without a microphone. The public server supports typed dialogue and subtitles. Live AI voice requires a separately configured server and an explicit opt-in.

Press **H** or tap the menu icon to open **Drive**, **World** or **Settings**. The dial shows speed, gear and vehicle condition. For a clearer view, turn off **Show driving instruments** in Settings. Touchscreens have steering buttons on the left and reverse, brake and forward on the right. See the [desktop dashboard](docs/driving-hud.jpg) and [mobile controls](docs/mobile-drive.jpg).

1. Start on **Asan street**. Press **W** to accelerate, **Space** to brake and **C** to switch camera views. The vehicle simulation runs at 120 Hz. In a car, a hard turn at speed can send the rear tires sliding, especially on wet roads. Ease off and steer into the slide to recover. The cockpit has a live speed and gear display. Peripheral motion blur increases with speed and follows your device’s reduced-motion preference.
2. Stop, press **F** to leave the vehicle and approach a character. Press **E** and try `guide me to market`.
3. Return to the car, open the menu with **H** and pick **Chowk Bazaar, Darjeeling** under **World → Place**. Try **Respawn elsewhere** for a different stretch of road. You can also [start directly in Darjeeling](http://127.0.0.1:8791/?place=darjeeling-chowk).
4. To test multiplayer, open [two local tabs](http://127.0.0.1:8791/?mp=1) in the same place. Drive apart to clear spawn protection. Translucent cars become solid after two seconds and enough separation.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Drive or walk |
| Space | Brake |
| C | Cycle chase → hood → cockpit → wide movie view |
| Mouse drag or J, L, I, K | Look around |
| M or tap the minimap | Open navigation, search for a street or town and set a waypoint |
| H or Esc | Open or close the menu |
| R | Reset the starting vehicle |
| F | Get out or back in at a clear door in any district |
| E, P | Talk in any district with E, toggle self-drive in Asan with P |
| X, Z, Space | On foot in Asan: punch, heavy punch, hold to block |
| T | Talk beef at the nearest person. Online in the car, taunt the nearest driver |
| G, Q, B | Play guess who, pitch someone during Work the crowd, buy tea |

## What works today

- **Driving.** Thirteen vehicle presets include motorcycles, taxis, electric cars, vans, three-wheelers and a minibus. Rapier simulates suspension and collisions. Damage can affect steering, brakes and engine power. You can repair your vehicle.
- **Places.** Explore 21 mapped areas in Nepal and 10 in India. Thamel covers 1 km² and the other districts each cover a 560 m square. Twenty have elevation-based terrain. Traffic follows local road geometry, pedestrians use paths and shoulders, and the population changes with the clock.
- **Explore on foot.** Park in any of the 34 locations. Press **F** or choose **Exit car** in the Drive menu. Walk with the arrows, WASD or touch controls. The gold **P** tracks your vehicle. Walk back to a clear door and press **F** or tap **Enter vehicle**. [See walking in Darjeeling](docs/walk-darjeeling.jpg).
- **Life in Asan.** Turn at either of the two main crossroads to explore the [Asan neighborhood](docs/asan-navigation.jpg) and its ring road. The fictional Kathmandu-inspired starting street supports walking, changing vehicles, local dialogue and short follow, wait and guide tasks. Pedestrians in the other districts can tell you their stories and offer personal favors.
- **Street life.** Life stories, memory across days, trash talk, fist fights, a guessing game, errands and crowd missions on Asan street. Money, respect and health are saved in the browser. Open **H → Missions**.
- **Cinematic graphics.** Pick **Settings → Graphics → Cinematic** for contact shading, bloom and wet-road reflections. [Start in the rain](http://127.0.0.1:8791/?graphics=cinematic&weather=rain). The road reflects objects in the camera view, with sky lighting where the reflection leaves the screen. Use **Balanced** or **Low** for lighter rendering.
- **Police pursuits.** Stay under the posted 30 km/h limit. Police respond to sustained speeding, wrong-way driving on one-way roads, running Asan’s red light and hitting pedestrians. Open **M** to find the hospital or police station. See [the pursuit](docs/police-chase.jpg).
- **One connected world.** Drive through the 68 signed gates linking all 34 maps. You keep your vehicle and its damage. Mapped areas also have geographic shortcuts at the edges. See [the world](visual-v4/WORLD.md).
- **Weather.** Pick Auto, Clear, Overcast, Rain or Monsoon downpour in the menu. Auto follows the clock and differs each game day. Rain adds streaks, splashes, fog, sound, lightning and thunder, and wet roads reduce grip. In multiplayer the room shares the weather choice. See [weather](visual-v4/WEATHER.md).
- **Local multiplayer.** Each place has its own room for up to 16 drivers. Chat reaches players within 120 m. Vehicle mass affects knockback, and the server checks contact before awarding ram points. Player poses are client-reported. Each client simulates its own ambient traffic.
- **Sound and clips.** Enable procedural engine and road sounds, then record short gameplay clips locally. NPCs use scripted replies, subtitles and optional local browser speech. The public server ignores ambient OpenAI credentials and leaves external voice features disabled.

### Where you can drive

| Region | Mapped areas |
| --- | --- |
| Nepal | Thamel, Basantapur, Boudhanath, New Road, Patan, Bhaktapur, Lakeside and Mahendra Pul in Pokhara, Butwal, Janakpur, Biratnagar and Sauraha |
| Nepal · Far West | Dhangadhi, Dipayal Silgadhi, Mangalsen, Martadi, Chainpur, Amargadhi, Gothalapani, Khalanga and Mahendranagar |
| India | Chandni Chowk, Connaught Place, Colaba, Dashashwamedh Ghat, Hawa Mahal, Park Street, MG Road, Chowk Bazaar, Taj Ganj and Udaipur City Palace |

Building heights and façades are approximate. Sparse areas use generated frontage lots. Elevation is smoothed and steep grades are limited to 18% for playability. Water is visual only. These districts are intended for play and are unsuitable for navigation.

## Roadmap

**[A town that lives while you’re away](docs/LIVING-WARDS.md)** is our proposed next step for street life. Residents could earn money, support families, start businesses and vote alongside human players. A vote to close a market street could change taxi routes, shop income and the jobs available when you return. The simulation would produce the story through those decisions.

The full to-do list, including everything between this prototype and a GTA-scale game, is in **[docs/ROADMAP.md](docs/ROADMAP.md)**. The near-term priorities:

| Priority | What we plan to build | How we’ll know it works |
| --- | --- | --- |
| 1. Bring Asan gameplay to the mapped streets | Start in Kathmandu with walkable routes, safe parking, character schedules and local jobs. | Finish a market delivery on foot, return to the same vehicle and drive away. |
| 2. Connect districts | Add garages and saved journeys to the existing travel stops. Start with Kathmandu and Pokhara. | Travel between two districts and keep vehicle condition, earnings and active jobs after reloading. |
| 3. Make driving jobs distinct | Build taxi, courier and passenger routes with weather, hills, fuel and charging stops. | The same journey calls for different decisions in a motorcycle, van or electric car. |
| 4. Share a world | Synchronize traffic and weather, improve collision handling under latency and add hosted rooms. | Two drivers see the same traffic and can finish a cooperative trip without duplicate rewards. |
| 5. Take street life everywhere | Expand voiced local stories in Nepali and Hindi and connect friendship networks across district boundaries. | Meet someone in Pokhara who knows what you did in Asan. |
| 6. Expand and refine | Extend the Delhi and Uttar Pradesh routes, explore Lucknow and Hyderabad, and improve scenery, accessibility and performance. | New districts pass driving, walking and frame-time checks before wider rollout. |

## Suggest what we build next

This game is built in the open and we want to hear from you.

- **[Suggest something to build](https://github.com/atulpokharel-gp/gallibound/issues/new/choose)**: a character, a mission, your own town, a vehicle, anything. There is a short form. Nepali, Hindi and English are all welcome.
- **Vote** by adding 👍 to [existing suggestions](https://github.com/atulpokharel-gp/gallibound/issues?q=is%3Aissue+is%3Aopen+label%3Asuggestion+sort%3Areactions-%2B1-desc). We work from the most wanted first.
- **[Talk about ideas](https://github.com/atulpokharel-gp/gallibound/discussions)** if it is not a clear suggestion yet.
- **[Report a glitch](https://github.com/atulpokharel-gp/gallibound/issues/new/choose)** with what you did and where.

The same link is in the game under **H → Settings**. We need artists, animators, writers, translators and voices as much as programmers.

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run the V4 test suite, including physics, places, dialogue, multiplayer and release checks |
| `npm run inspect` | Check that the server can find the assets and browser modules |
| `npm run snapshot` | Create a separate local build with file hashes |

The game lives in [visual-v4](visual-v4/). The [visual-v2](visual-v2/) directory pins Three.js and [visual-v3](visual-v3/) supplies shared character models and loaders. Keep those folder names intact. Map import tools are optional. Run them only when rebuilding the bundled data.

For browser checks, install Python Playwright and Chrome and run `python tools/check-places.py`, `python tools/check-player-contact.py` or `python tools/check-street-life.py` from the root. The last one walks Asan, hears a life story, plays guess who, works a crowd, reloads to be remembered, then fights and buys tea. The game server binds to loopback. Do not expose it directly to the internet.

Read more about [places and terrain](visual-v4/PLACES.md), [multiplayer](visual-v4/MULTIPLAYER.md), [NPC dialogue](visual-v4/NPC_WALK_VOICE.md) and [local releases](visual-v4/LOCAL_RELEASE.md).

## Credits and data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [adapted map database](data/geo/places/README.md) is available under ODbL 1.0. Elevation uses [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) with data from USGS and NOAA.

See the [vehicle and environment credits](visual-v4/ASSET_PROVENANCE.md), [character notices](visual-v3/ASSET_PROVENANCE.md), [texture credits](asset-staging/PROVENANCE.md) and [Three.js license](docs/THREE-LICENSE.txt). Third-party materials retain their respective licenses.
