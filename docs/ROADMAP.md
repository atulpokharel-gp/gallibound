# The road to a GTA-scale GalliBound

Read the [GalliBound V4 comparison with GTA V](GTA-V-GAP-ANALYSIS.md) for the biggest gameplay gaps, production needs and a proposed first playable route.

People ask how far GalliBound is from a game like GTA 6. Honestly: a very long way. That game is the work of thousands of people over many years. GalliBound is a small open project that runs in a browser tab.

We are not trying to match its budget. We are trying to match what makes that kind of game feel alive, in our own streets: people with lives, a city that reacts to you, and vehicles that feel right. This list is what stands between today's prototype and that. Tick marks show what already works.

Want something on this list, or something that is missing from it? [Suggest it](https://github.com/atulpokharel-gp/gallibound/issues/new/choose). We build from this list and from what the community asks for.

## 1. People with lives (our first priority)

- [x] 21 named characters in Asan with a life story told over several meetings
- [x] Characters remember you across days: visits, favours, fights
- [x] Characters talk back in the manner you use, in English or Nepali
- [x] Female and male characters use matching voices
- [x] Life stories in Nepali (draft translation, not yet reviewed by a native speaker)
- [ ] Life stories in Hindi, and a native-speaker review of both
- [x] 938 additional resident identities across the 32 mapped districts and Pipal Danda
- [ ] Daily routines you can follow: home, work, tea, the bus home
- [x] Characters who know each other and react to what you did to their friends
- [ ] Recorded voice acting for the main characters
- [ ] Resident wallets, work, household expenses, loans and savings
- [ ] Jobs and stories that emerge from residents’ decisions, including while the player is away
- [ ] Ward elections, public budgets and rules that change actual traffic and trade
- [ ] Shared multiplayer wards with persistent accounts and one ballot per eligible voter

See [A town that lives while you’re away](LIVING-WARDS.md) for the first experiment in Asan and Thamel. Run the same week twice, change one delivery and see what follows.

## 2. Things to do

- [x] Guess who, timed errands, road trips, listening missions
- [x] Work the crowd: talk people into a bandh, walkout, sit-down or toll
- [x] Money, respect and health saved in the browser
- [x] Taxi fares with tips for smooth driving, and courier errands on foot
- [ ] Bus routes, fuel and fares outside Asan
- [x] Shops you walk into: food and headwear ([how it works](ECONOMY.md))
- [x] Businesses and a flat to own, shifts and parcel runs to work, savings, and stakes in characters' dreams
- [ ] Shops: phone and vehicle parts
- [ ] Garages and a home to store vehicles
- [ ] Rival crews and territory that changes hands
- [ ] Heists planned with the people you have befriended
- [ ] Side activities: carrom, football, kite fights, street food stalls
- [ ] A phone with map, contacts, messages and camera

## 3. Fights, crime and police

- [x] Punch, heavy punch, block, stamina, knockouts
- [x] Characters fight back, give up or run, each in their own way
- [x] Trash talk that can start a fight
- [x] Police respond to assault, speeding, red lights and crowd crimes
- [x] Eased knock-downs and get-ups, and bodies that lean into punches
- [x] Bystanders who run, and officers who step in when a fight starts
- [ ] Proper fight animations (motion capture) instead of posed arms
- [x] Dodge: a quick step back that makes the next punch miss
- [ ] Grabs, and weapons picked up from the street (sticks, bottles)
- [ ] Police on foot who chase, search and arrest
- [ ] Wanted levels with roadblocks, and ways to lose them (respray, bribes, hiding)
- [x] Witnesses who call it in, and crimes nobody saw going unreported
- [ ] Players fighting each other on foot online

## 4. How it looks

- [x] Real road layouts from OpenStreetMap, terrain from elevation data
- [x] Weather, wet roads, day and night
- [x] Optional cinematic finish: bloom, film grade, vignette
- [ ] Detailed building models with real shopfronts, signs and wiring
- [ ] Street-level photos for façades from an open source (Mapillary or our own)
- [x] Headwear by role: caps, Dhaka topi, nurse's cap, helmet, sun hat
- [ ] High-quality character models with faces, clothes and hair variety
- [x] Interiors: ten venues on Asan street and up to 12 real named places per mapped district (generic rooms)
- [x] Hand-placed landmarks moved to their mapped positions (`tools/check-alignment.mjs`)
- [ ] Interiors modelled on the real buildings; temples
- [ ] Dynamic shadows, reflections in puddles and glass, lit windows at night
- [ ] Crowds of hundreds, not dozens, with level-of-detail
- [ ] Vegetation, animals, prayer flags, festival decorations

## 5. How it moves

- [x] Vehicle suspension, collisions and damage that changes handling
- [x] Thirteen vehicle types, wet-road grip
- [ ] Tyre model with proper slip, drifting and hill starts
- [ ] Visible crash deformation, broken glass, doors and bumpers that come off
- [ ] Ragdoll falls for people hit or knocked out
- [x] Running on foot
- [x] Jumping on foot
- [ ] Climbing and swimming on foot
- [ ] Motorcycle and bicycle riding you balance yourself
- [ ] Buses and tempos you can ride as a passenger

## 6. One world

- [x] 34 places linked by gates and travel stops
- [ ] Continuous roads between towns with no loading screen
- [ ] Highways, mountain passes and border crossings
- [ ] Larger map tiles streamed in as you drive
- [ ] Trains, domestic flights and long-distance buses

## 7. Sound

- [x] Engine, road, rain and thunder sounds
- [ ] Radio stations with licensed Nepali and Indian music and talk shows
- [ ] Street ambience per place: temple bells, hawkers, traffic
- [x] Synthesised fight, payout and crowd sounds
- [ ] Recorded effects for fights, crashes and crowds

## 8. Playing together

- [x] Local rooms, shared weather, chat, ramming and taunts
- [ ] Hosted public servers
- [ ] Shared traffic, pedestrians and missions
- [ ] Co-op jobs and crew missions
- [ ] Accounts, cloud saves and protection against cheating

## 9. Getting it to players

- [x] Runs in a desktop browser with no install
- [ ] A public website anyone can open
- [ ] Phone and tablet performance
- [ ] Gamepad support
- [ ] Accessibility: remappable keys, subtitle sizes, colour-safe HUD
- [ ] Translations of the whole interface

## How the remaining work breaks down

Every open item above falls into one of three groups. We work down the first group in order and push each one as it is finished.

### A. Code we can build now, in this order

1. ✅ Sprint on foot, limited by stamina (hold Shift)
2. ✅ Witnesses: a crime nobody saw is not reported
3. ✅ Characters who react to what you did to their friends and rivals
4. Pay a fine to clear a low wanted level
5. Gamepad support
6. ✅ Taxi fares: pick up, drive, drop off, get paid and tipped (Asan street)
7. Subtitle size setting
8. ✅ Dodge in fights (Ctrl). Still open: things to pick up and swing
9. A phone: contacts, messages, map shortcut
10. Shops with more than tea, and vehicle parts
11. Named characters and stories in a second town (Pokhara Lakeside first)
12. Police officers on foot who chase and arrest
13. Roadblocks at higher wanted levels, respray to lose them
14. Garages and a saved home vehicle
15. Co-op missions and on-foot players online
16. Remappable keys and interface translations
17. Tyre slip model, hill starts and drifting
18. Lit windows at night, puddle reflections, dynamic shadows
19. Street ambience per place generated in the browser
20. Streaming larger map tiles and continuous roads between towns

### B. Needs people with other skills

- Building, shopfront and interior models; character faces, clothes and hair
- Motion-captured fight, run, climb and swim animations; ragdoll tuning
- Recorded voice acting and recorded sound effects
- A native-speaker review of the Nepali life stories in `visual-v4/public/street-stories-ne.js`, and a Hindi version
- Story missions with cutscenes, written as one plot
- Street photographs for real façades (Mapillary or our own)

### C. Needs money, hosting or licences

- A public website and hosted multiplayer servers
- Accounts, cloud saves and anti-cheat
- Licensed radio music and talk shows
- Phone and tablet performance work across real devices

## What we need most

Code is the smaller part of this list. The biggest gaps are art, animation, voices, music and writing. If you can model a building, record a voice, translate a story or photograph your street, that moves this faster than anything else.
