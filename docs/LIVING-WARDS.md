# GalliBound · A town that lives while you’re away

The first part says what runs today, in mapped Thamel only. Everything from "Proposal" on is still the design proposal: elections, road closures, shared servers and the other districts are planned, not built.

## What runs today

Open `?place=kathmandu-thamel` and step out of the car. Forty-two fictional residents live there. Walk up to one and a panel says who they are, what they are doing and why, and what they remember of you. **K** shows more, **J** takes their job, **U** buys from a seller. `?lives=1` adds the whole state of that person and a list of the district. `?lives=off` runs the street as it was before.

| File (`visual-v4/public/`) | What it holds |
| --- | --- |
| `lives.js` | Who people are, needs, decisions, plans, money, interruptions, the clock, saving. Pure rules. |
| `lives-nav.js` | The pavement network they walk on. |
| `lives-talk.js` | Memory of the player, trust, gossip, sentences, buying, jobs. |
| `lives-view.js`, `lives.css` | The panel and the debug view. They read state and hold none. |

**Who someone is.** Name, age, trade, a mapped building as home, workplace, family, friends, a three-line history whose years add up to their age, a savings goal and habits come from the district and roster number, so they never change. Cash, savings, arrears, tiredness, hunger, company, mood and food at home are state and are saved.

**Deciding.** Each possible goal (sleep, work, eat, tea, meet, shop, stroll, home) gets a score from needs, clock, working hours, cash and rain. The best wins and becomes a few steps: go there, do it, come back. The score and the reason are kept, and the panel shows the reason. Heavy rain sends walkers under the nearest shopfront and shuts open stalls. A horn is a glance; a crash, police, a knocked stall or a fight stops people near it and makes them decide again; a player who stands in the way makes them go round, then give up. Friends who pass stop for a word. Somebody on their way will stop for the player too, for about ten seconds, and makes room when walked into.

**Money.** Every rupee moves between two residents or is written in a ledger as coming from or leaving the district (wages, fares and passing custom in; stock, fuel, taxi hire and money sent home out). A test lives thirty days and checks the balance to the rupee each day.

**Out of sight.** Everybody runs the same rules. Beyond 78 to 96 m time passes in five-minute ticks and a walk is reckoned by the clock; nearer, the person walks the pavements frame by frame. People are drawn within 42 m. Nobody starts to be drawn closer than that while the camera is on the spot: they wait behind the door until you look away. If you keep watching a door 14 m off or more they come out after 20 seconds; closer than that, they leave another way and walk in from beyond the distance at which people are drawn. After a jump in time (loading, changing the hour) people are simply where they now are.

**What they know of you.** Passing memories last two days, strong ones are kept (eight per person). Trust is the `respect` number the street save already had. It moves when something happens: a job done or abandoned, a purchase, a collision, a stall driven into, standing in the way. Friends hear about it when they next talk, at most two people along, and for three days. Helping somebody on two different days, with trust at 16 or more, brings an introduction on a later day and work for that friend, tracked as a mission.

**Words.** Lines are written in `lives-talk.js` and filled from stored state, in English only. If the player has switched the optional language model on, it is sent the finished line and told to put it another way. Its answer is shown and read by nothing else. What you did in the street is sent only if you have ticked "share street history".

**Saving.** The district sits in the existing record `gallibound.street.v1`, under the player, in `lives`. The plan in hand is not saved; the same state decides again. Older saves load as they are.

### What emerges and what is written

- **From decisions and stored state:** where anybody is at any minute, who buys from whom, who meets whom, who has heard what, balances, arrears, savings, when a stall is open, how a day bends round rain or a crash, which friend you are introduced to, whether a job is on offer and for whom.
- **Written by hand:** the trades, price list and hours; the sentences and the order in which a greeting picks them; the four kinds of job; the rule for an introduction; the trust values; the size of a crowd's reaction. Passing custom and fares are seeded chance. No one changes trade, marries, moves or falls out, and savings goals are only paid for.

### Known limits

- Thamel only. The other passers-by in the crowd have no identity and remember nothing.
- Nobody can fight in mapped districts, so the reaction to a fight is tested but has nothing to set it off there.
- A driver's cab is not drawn. He waits at the kerb for the passenger and leaves when unobserved.
- The corner shop, employers and some landlords are outside the roster, so their side is only a line in the ledger.



Imagine coming back to the bazaar after a week away. The taxi rank has moved. The road outside Anita’s shop is quiet enough for tables. Dinesh is paying more for fuel, and he wants your help getting a loading bay back. Ask why, and you can trace the change to a vote, the traders who proposed it and a delivery you made last week.

That is one possible outcome. Nobody is assigned to win, lose, open a business or fall out with a friend.

## Proposal: what creates a story

Give every resident a starting situation, values, obligations and people they care about. Keep existing biographies as optional history for the original cast. New residents can generate their past by running the same simulation before the player arrives. Once play begins, every claim about a changed life must follow from an event.

A resident has a home, skills, available hours, a livelihood, cash, savings, debt, needs, a goal and a few social ties. Work includes running a stall, accepting fares, taking shifts, studying for a trade, looking for paid work and caring for family. People can lose work, turn down an offer, change jobs or help someone at a cost to themselves.

At each decision, compare the actions this person knows about and can afford. Consider urgency, risk, travel time, trust, personal values and the value of reaching a goal. Record why the chosen action won. Someone who turns down a lucrative trip to care for a relative should be able to explain that choice.

## Start with one decision players can see

**Should the market street close to through traffic for two hours each morning?**

- Traders gain walking customers but may pay more for supplies. Drivers lose a shortcut but might earn more from deliveries at the edge of the market.
- Residents and human players can propose a rule, speak for it, suggest a compromise, stand for ward chair or abstain. Give each eligible resident one private ballot. Players choose one home ward. Changing vehicles or display names grants no extra votes.
- Candidates publish their positions and costs. A published tie rule and a runoff settle close contests. A chair can implement only approved measures the ward can fund. A later election or repeal can reverse them.
- A closure changes the route planner, barriers, traffic, travel times, delivery costs and footfall. It applies to the player and simulated drivers alike. Keep an accessible route for emergency vehicles.
- Publish the count, budget and implementation date. People can discuss their own vote or what they observed. Nobody gets to read everyone else’s ballot.

These are fictional game rules. Local institutions and terminology for Nepal and India need separate research and review before representing real civic systems.

## Follow the money

Every rupee needs a source and a destination. A customer pays a shop, the shop pays suppliers and wages, a driver pays for fuel and a permit fee goes into the ward account. Record outside trade explicitly. A loan transfers cash from an actual lender and records the same amount owed by the borrower. A failed payment creates a choice about what to postpone or renegotiate.

**Example with fictional prices.** Dinesh has रू900 saved toward a रू1,000 permit. A delivery pays रू160. The usual trip costs रू50 in fuel, leaving him with रू1,010. A diversion costing रू90 leaves him with रू970. If the player offers a रू40 top-up from their own wallet, he can afford the permit again. He may still send money home instead.

The delivery, vote and permit use independent rules. There is no mission that requires Dinesh to fail or the player to rescue him. Another driver can take the job. The customer can cancel. If a resident fills the order, the player’s copy of the job disappears.

## Make the history playable

1. Save significant events with a unique ID, time, location, participants, costs, witnesses and links to earlier causes. Keep the financial ledger separate from what each person knows.
2. Let witnesses pass news through real conversations. Preserve who heard it from whom. Private debts and family problems stay private until someone chooses to talk.
3. Build opportunities from unsolved needs. A late shipment can produce a courier job, a missing payment can prompt a negotiation and a long detour can generate a petition. Close opportunities when circumstances change.
4. On return, show a short local bulletin and a map change. Let the player ask “What changed?”, “Why?” and “Can I help?” A resident can say they do not know.
5. Use the same event record for dialogue in Nepali, Hindi and English. The offline version can present facts directly. An optional language model can express those facts in character. Only the simulation can authorize spending, employment, votes or rewards.

## Delivery plan

| Milestone | Playable result | Test before expanding |
| --- | --- | --- |
| Household economy | Run a week across Asan and Thamel with residents, employers, shops and a public account. | Money balances, a job pays once, and an unaffordable purchase fails. |
| Unscripted stories | Residents make decisions, remember consequences, exchange news and create work. | Run two copies of one save. Change a delivery in one. Trace any differences to recorded events. |
| Local democracy | Hold an election and a vote on the market street. Implement the result in traffic and trade. | Both outcomes are possible. An unpopular chair can lose. Rules change journeys for humans and agents. |
| Time away | Advance in fixed game-time steps, use cheaper summaries for distant wards and resume from saved checkpoints. | Compare three days of continuous play with three days of catch-up. Reloading never repeats wages, bills or votes. |
| Shared world | Move the clock, accounts, job claims and ballots to a shared server before treating a multiplayer ward as persistent. | Two human players see the same results. Reconnecting cannot duplicate a payment or a ballot. |
| All 34 areas | Apply the same rules to all 959 resident identities, with local costs, industries and transport links. | A change in one town affects another through an actual trip, shipment or conversation. No resident needs to be visible to earn, spend or act. |

**First success criterion.** A player returns, sees a changed street, hears two honest but conflicting opinions about it, and can discover exactly what caused it. The world reaches a valid outcome even if the player never gets involved.
