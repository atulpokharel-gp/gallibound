# Buildings you can enter, and money that lasts

Ten buildings on Asan street have a door with a hanging sign and a green ring on the pavement. Walk up to one on foot and press **E** to go in. Inside, the amber ring marks the counter (press **E**, then click or press **1–9**); the green ring by the doorway takes you back out.

Everything is saved in the browser with the rest of the street save, per player name. All venues and names are fictional.

| Venue | Zone | What you can do |
| --- | --- | --- |
| Rented room | Old Town Homes | A bed for रू30 (full health) |
| Himal Guest House | Old Town Homes | Bed रू80 · night-desk shifts · buy for रू5200 |
| Asan Chiya Pasal | Market | Tea and sel roti · serve-tea shifts · buy for रू900 |
| Bhandari Kirana | Market | Snacks · buy for रू1600 |
| New Fashion Tailors | Market | Topi, cap or sun hat that your character then wears · shifts · buy for रू2400 |
| Sajha Courier | Office quarter | Parcel runs: carry to a far door, come back for pay |
| Civic Health Post | Office quarter | Treatment रू60 (full health) · porter shifts |
| Asan Saving Cooperative | Office quarter | Savings with interest · back a character's dream |
| Tin Roof Auto Works | Riverside Homes | Helper shifts · buy for रू4200 |
| Riverside flat | Riverside Homes | Buy for रू3000: free rest, and it earns rent |

## Real places in the mapped districts

In the 32 mapped districts, up to 12 real places per district carry their mapped name on a board: hotels, clinics and pharmacies, places to eat, banks, shops, tailors and garages (Himalayan Java in Thamel, Bir Hospital on New Road, Leopold Cafe in Colaba, and so on). Walk to the green ring under the board and press **E**.

- Names and positions come from OpenStreetMap (ODbL) via `node tools/build-pois.mjs`, which writes `data/geo/places/pois.json`. 30 of 32 districts have at least one; Mangalsen and Chainpur have none mapped.
- The door is put on the kerb of the nearest mapped street, so it can always be walked to. It marks where the place is, not where its real entrance is.
- Hotels sell a bed, clinics treat you, cafes and shops sell food, tailors sell headwear, banks are a branch of your savings account. Real businesses cannot be bought and offer no jobs. The game is not affiliated with any of them.
- Check: `python tools/check-district-places.py [screenshot-dir] [place-id]`.

## Rules

- **Trading days.** One trading day passes every real hour, also while the browser is closed. A business you own fills its till at its daily rate for up to 24 trading days; come back and empty it.
- **Respect pays.** Daily income rises with your street respect, up to +50%.
- **Refits.** Each business has three levels (×1, ×1.5, ×2.1 income). Selling returns 70% of what you spent plus the till.
- **Work.** Counter shifts pay after 20 seconds spent inside that venue; leaving pauses the clock. One shift per venue every five minutes. Every third shift raises the wage 15%, four times. Some employers want a minimum respect. You cannot draw a wage from a place you own.
- **Savings.** 1.2% per whole trading day, capped at रू50,000.
- **Backing a dream.** Six characters have a plan you can put money into, but only after they have told you their dream (the fourth part of their life story). It settles after 4–8 trading days as thrived (×1.7), steady (×1.15) or struggled (×0.45). The more that character respects you, the better the odds. Backing someone raises their respect for you.
- **Indoors.** Street characters, fights, traffic and rain stay outside. Officers chasing you on foot cannot follow you in; they pick up again when you step out.

## Code

- `public/economy.js` rules (pure, no DOM): venues, ownership, shifts, savings, ventures, counter menus.
- `public/interiors.js` room layouts, collision and camera limits (pure).
- `public/interior-view.js` Three.js rooms and door signs.
- `public/estate.js` + `estate.css` doors, entering, the counter menu.
- Tests: `test/economy.test.js`, `test/interiors.test.js`. Browser playthrough: `python tools/check-estate.py [screenshot-dir]`.

## Limits

- Rooms are simple furnished boxes kept below the street, not the insides of the facades you see. There is no staff figure behind the counter yet.
- In the mapped districts only the signed places (up to 12 per district) can be entered, and their rooms are generic stand-ins.
- The garage does not repair or respray your car yet.
- Prices and odds are a first balance pass and have not been play-tested for long sessions.
