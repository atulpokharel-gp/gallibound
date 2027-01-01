# Talking to residents in GalliBound

Before driving, you can enter your fictional name and choose **Character voices** if a supported local voice is installed. **Test mic** checks the input level for four seconds without saving or sending audio. The check releases the microphone when it finishes, when you cancel or when you start the game. You can drive and type even if access is denied. Browser permissions may expire or be requested again.

On a server with the optional voice provider, a successful mic check lets you opt into live voice for your first walk. Hold **V** near a character and release to send. The check alone never opts you in. You can turn live voice off under **H → Drive → Conversation & voice**.

Stop the car and press **F** to step out. Use a fictional display name and walk to a character. At about three metres, press **E** to talk. Try asking for directions to the market. In Asan, street task controls also support following, waiting and stopping.

The public game uses scripted local replies. Choose **Enable local voice** for speech from an available local browser voice. If the browser has no suitable voice, follow the subtitles.

The standard server launches without a voice provider and ignores any OpenAI key in the environment. The external microphone and AI conversation controls stay disabled. The optional provider adapter remains available for development with explicit dependency injection. Its automated tests use simulated responses. Do not put credentials in browser code, map files, configuration files or commits.

All 31 mapped districts and Pipal Danda support meeting people, story questions, driving memories, local contacts, check-ins and personal favors. The new life stories use English templates. Check-ins support English, Hindi and Nepali. Drivers who step out of vehicles in Asan have local scripted interactions and journal entries. Human multiplayer participants keep their own identities.

Use the same fictional name, browser and game address when returning. The street journal stores game events separately from optional conversation text. **H → Missions** shows the home district and relationship history. Clearing the journal clears that profile’s progress. Optional text history has its own controls. The local save keeps up to 12 fictional profiles.

## Lives, memory, beef and fights

Every named character has a fictional life: where they grew up, how they ended up on this street, their family, what they are saving for, and one thing they keep back. Ask "how did you end up here?", "tell me about your family" or "what is your dream?", or use **Ask how they ended up here** in the menu. The story comes out in order. The dream needs some trust and the last secret needs you to come back another day. Characters greet you differently when they know you: after a few hours, after a few days, after a fight. This is stored in the browser under your fictional display name (`gallibound.street.v1`); **Missions → Forget this name's street history** clears it.

On foot in Asan: **X** punch, **Z** heavy punch, hold **Space** to block, **T** talk beef at the nearest person, **G** play guess who, **B** buy tea from Anita or Kamala. Trash talk heats people up at different rates. Some swing, some back off and shout, and Biraj will pick the fight himself if you loiter on his corner. Throwing the first punch, or hitting someone who has given up, is reported to the police and remembered by that person. Fighting back is not. A knockout ends at the hospital with a bill. Ask a character "who do you have beef with?" for gossip about their rival, or about the drivers currently online. In the car and online, **T** sends a taunt to the nearest driver over the existing proximity chat.

The **Missions** page has the board (guess who, three timed errands, road trips to a neighbouring town, listening to three life stories, winning a fight you did not start, being recognised on a later day), your money and respect, and a journal of the people you know. One mission runs at a time.

## Voices, manner and working a crowd

With **Enable local voice** on, a woman is spoken by a female system voice and a man by a male one, chosen by the voice's name because browsers do not report gender. Where the device has only one voice for the language, the pitch is shifted instead. Nepali falls back to a Hindi voice when no Nepali voice is installed. Only on-device voices are used.

Type in Nepali and scripted replies, beef, fight shouts, pitches and crowd chants come back in Nepali. Life stories are still English only. Replies also copy the way you wrote: polite gets a warm opener and a softer voice, shouting gets capitals and volume, slang gets slang, one-word questions get one-sentence answers. Polite talk earns a little respect and rudeness loses it.

**Work the crowd** (Missions page) asks you to talk three people into breaking the law together. The plan depends on the zone you start it in: an illegal bandh in the market, a walkout in the office quarter, a sit-down in the road by the old homes, an unofficial toll by the river. Press **Q** beside someone and choose an argument: money, pride, fairness or family. What works is in that person's life story, and a refusal hints at it. Money costs रू30. Two failed pitches and they stop listening; people you hit will not come; Maya and Arjun never join and report a second attempt. Recruits walk with you to the red ring, hold the road for 15 seconds, then the police are called and you are paid.

Rules live in `public/street-fight.js`, `public/street-stories.js`, `public/street-voice.js` and `public/missions.js` and are covered by `test/street.test.js`. `python tools/check-street-life.py` plays it through in a real browser on a disposable port.
