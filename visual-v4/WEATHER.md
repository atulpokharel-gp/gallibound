# V4 weather

Menu → **Weather**: Auto (follows the clock), Clear, Overcast, Rain, Monsoon downpour. `?weather=monsoon` also works.

* Auto is a pure function of (map id, clock) — `weatherAt(seedOf(room), minutes)` — so multiplayer players in the same room with a
  synced clock see the same weather. Each map has its own rain front per day plus slow cloud noise (tested: every map is both dry and wet during a day).
* Effects on **every** map (street and all places): rain streaks, denser fog, dimmer sun/sky/exposure, HUD label ("Evening · Downpour").
* Gameplay: rain above 0.3 makes the road **wet** — the same wet surface the physics step already used (less grip).
* Scales the clock code's lighting without editing it (detects external writes), so day/night keeps working.

**Added later:** rain sound and thunder (through the game's audio bus, so audible once you press *Enable sound*), lightning in heavy rain
(exposure flash, thunder follows after 0.4–3 s), road splashes, a day counter (weather differs each game day), and **shared presets**:
choosing a weather in multiplayer sets it for everyone in that room (any player can, one change per 2 s each; late joiners receive it;
it resets to Auto when the room empties).

Honest limits: no cloud mesh (clouds only dim and grey the sky), splashes are simple points, no puddles/wet-texture beyond the existing
wet-road look, thunder is mono, nothing is measured on a real GPU, the day counter is not saved between sessions.
