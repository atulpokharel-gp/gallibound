# Thamel on foot

This solo side street adapts the GalliBound Thamel film into an interactive WebGL 2 scene. The four interiors and their characters are fictional. This is a separate hand-built lane in the game, with a stylized transition from evening to night towards Pulse. The driving map stays in its existing coordinate system.

## Start a walk

Run the normal V4 server from the project root as described in the README. For a walk-only preview with Node 24, run `node visual-v4/serve.mjs` and visit [the local game](http://127.0.0.1:8791/thamel). The walk has no third-party runtime dependencies. Use a current browser with hardware acceleration, WebGL 2 and gzip DecompressionStream support.

The start screen opens the street directly with the character name from setup. During solo play, use **H → World → Walk Thamel**, or **N** while on foot in mapped Thamel. This pauses the driving simulation. Choose **Menu → Return to drive** to resume. Direct entry returns to setup. End multiplayer and clip recording first.

| Control | Action |
| --- | --- |
| WASD, Shift | Walk, hold Shift to run |
| Mouse or touch drag, arrow keys | Look around |
| 1–4 or destination buttons | Follow a walking route and meet the host |
| E or the gold prompt | Talk, walk out, or use a nearby activity |
| Esc | Close chat, stop guidance, finish an activity or open the menu |
| Space in Pulse | Start or stop dancing |
| Wallet | View purchases and the current errand |

The touch arrows move the player. Moving manually cancels a guided walk. Use **Back to street** from the menu to reset position while keeping your purchases. Use **Sound on** for street ambience, footsteps and venue audio.

1. At Loom, meet Milan, ask for a discount or take his errand.
2. At Summit across the lane, deliver the ribbon to Nima and pick up the strap.
3. Return it to Tara at Padma. A hot stone session costs 40 game rupees. Choose **Walk to table** or go around the left end of the partition and press E by the bed. The session is a seated camera and sound effect.
4. Bring Tara’s request to Roshan in the DJ booth at Pulse. Earn 50 game rupees and two street cred once. Arjun, the door host, also talks to visitors.

## Thamel After Rain: one evening, one session

[Start the evening](http://127.0.0.1:8791/?scenario=thamel-after-rain), or choose **Thamel After Rain** on the start screen or under **H → World**. It is the mapped Thamel district and this lane played as one continuous session. The ordinary addresses behave as before.

1. You are in the driver's seat on Amrit Marg at 16:50 in steady rain. Press **E** to start the engine. The car does not move until you do.
2. Drive north, keeping left. The rain thins as evening falls and the shop lights come up with the clock. The road stays wet.
3. Stop by the **LOOM** board on the left kerb. Press **F** to step out. The engine switches off.
4. Walk to the gold ring under the board and press **E**. This opens the lane at Loom with your wallet and street memory.
5. Follow the errand from Milan to Nima, Tara and Roshan. **Menu → Return to drive** puts you back on the pavement where you went in. The clock has moved on by the time you spent inside.
6. Your car is where you parked it. Press **F** at the gold door marker, then **E** for the engine, and drive on.

The box at the top left names the next step. The evening clock runs 2.7 times faster than usual until 20:15, so afternoon to night takes about three minutes of play.

**Saving.** The game saves when you park, when you get back in, when you leave the lane and when the page closes. **H → World → Save game** saves on demand. The save holds the car's position, heading and part-by-part condition, the clock, the day and the step you are on. It sits in the same browser record as your money, purchases, errand and relationships, under your fictional name. Opening the scenario address again resumes it: you are in the parked car with the engine off. **Start this evening again** clears the trip and keeps your money and street memory. Saves made before this feature load unchanged.

`python tools/check-milestone.py [screenshot-dir]` plays all of this in headless Chrome with real keys and prints a pass or fail line for each of twenty steps. Rules and the save format are in `public/scenario.js`, covered by `test/scenario.test.js`. `public/trip.js` connects them to the game.

Limits: the lane is a separate scene, so entering it is a cut and not a walk through a door. The lane keeps its own evening light and does not show the district clock or weather. A save made on foot or in the lane resumes in the parked car. The gate has no collision shape. Spray comes from the whole wet road at speed, not from individual puddles.

## Character conversations

Type a message and press Enter. The default offline classifier matches words and character trigrams to example questions. Answers use authored character histories, previous purchases and the current errand. Try “Where are you from?”, “Tell me more”, “Do you remember me?” or “Where is the spa?”. Use the action buttons to transact. Free text cannot spend money or grant a reward.

The normal browser game shares StreetMemory with Asan, including wallet and reputation. It saves progress per character name to local browser storage when available. Local Thamel dialogue stores story position, visit history, discounts, quest and inventory state. It does not save raw chat. The single-file edition uses its own browser storage context and the Traveler profile. Local file save persistence varies by browser.

### Optional development voice

Standard startup and the offline build need no key. To test the existing Realtime adapter with Thamel only, a developer can explicitly supply a key by pipe to a separate handler. In Bash, from the repository root, with a key already available in the developer’s environment, run

```bash
printf '%s' "$OPENAI_API_KEY" | node visual-v4/serve.mjs --thamel-ai
```

Use the exact loopback address above. Checking **AI voice** in a conversation sends typed messages, the fictional player name, scene and recent conversation context through the local server to OpenAI. Generated dialogue and audio may incur provider charges. No microphone is used here. The existing server limits apply. The checkbox is off by default, quick choices stay local, and unavailable requests fall back to authored replies. The standard Asan endpoint remains local. Never put a key in the client or commit credentials.

## Build and verify

From `visual-v4`, run

```bash
node --test test/thamel.test.js test/npc-voice.test.mjs
node tools/thamel/standalone.mjs
```

The second command builds a portable HTML file with the scene, shaders, audio, WebP atlases and dialogue embedded. Open it directly in a compatible browser. The repository already contains the baked mesh. After editing the geometry headers, run `bash tools/thamel/build.sh` with GNU C++17 and gzip, then rebuild the HTML. Update the collision rules in `public/thamel/district.js` if doors or furniture move.

The compact mesh, textures and sound are adapted from the GalliBound Thamel sample. The renderer decodes each 16-byte vertex and uses an animated actor pass and a reduced-resolution reflection pass. World axes are X east, Y north and Z up. The north-up map shows the player in orange.
