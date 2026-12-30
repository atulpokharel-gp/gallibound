# V4 multiplayer

Choose **Go online** under Multiplayer or open `/?mp=1`. The Asan street and each of the 22 places have separate rooms. Changing place reconnects to the matching room. The local server binds to 127.0.0.1, so two tabs on the same computer can play together.

## Driving together

- Translucent cars have spawn protection. Cars become solid after two seconds and only once their footprints have separated. This protects two players starting on the same spot. Resetting, changing cars, rejoining or jumping to another position restarts protection.
- Solid cars can block, push and damage each other. A ram needs at least 3.5 m/s of closing speed. The higher approach speed along the contact normal determines who scores. The hit message gives closing speed in km/h. Sustained contact scores once. A second hit requires separation and a 1.5 second cooldown.
- Proximity chat reaches drivers within 120 m. Messages are limited to 120 characters and one every 0.7 seconds. The clock synchronizes at join and corrects drift beyond three game minutes.

## Implementation

The server accepts bounded poses over a same-origin WebSocket at `/mp` and calculates velocity from position changes. It retains up to 200 ms of relative movement so it can measure closing speed before the local physics engines slow both cars. At 20 Hz it tests the swept horizontal footprints and vertical overlap of active drivers. Vehicle size and mass come from the shared presets. The server sends a mass-dependent impulse and target velocity to each participant and broadcasts qualifying hits to the room. Clients cannot submit hit, damage or impulse events.

The browser predicts remote poses for at most 100 ms. Rapier simulates nearby solid cars as dynamic bodies with the corresponding preset mass. They only collide with the local chassis. The server confirmation applies missing knockback and records directional damage through the existing vehicle damage system. Unconfirmed physical contact alone cannot charge a second round of player damage. Stale peers stop participating after 500 ms. A room change, disconnect or reset clears remote bodies.

## Limits

Clients own their vehicle simulation and report poses. Server validation governs contact events and scoring, but cannot prevent all cheating or keep every car perfectly aligned over a delayed connection. Footprint tests approximate rotation between samples. Remote cars have generic models scaled to the vehicle dimensions. Walking players leave their car parked and do not simulate incoming damage while on foot. Ambient traffic, pedestrians and surface conditions are local to each client.

## Checks

From `visual-v4`, run `node --test test/multiplayer.test.mjs test/player-contact.test.mjs` for hub, WebSocket and two-car physics tests. From the project root, `python tools/check-player-contact.py` runs two browser clients with real sockets, Three.js objects and Rapier on an ephemeral loopback port. It requires Python Playwright and Chrome. Pass a release directory as the first argument to check a packaged build.
