# GalliBound · A town that lives while you’re away

**Design proposal.** The current game remembers encounters and offers personal favours. The economy, elections and unscripted life histories below are planned features.

Imagine coming back to the bazaar after a week away. The taxi rank has moved. The road outside Anita’s shop is quiet enough for tables. Dinesh is paying more for fuel, and he wants your help getting a loading bay back. Ask why, and you can trace the change to a vote, the traders who proposed it and a delivery you made last week.

That is one possible outcome. Nobody is assigned to win, lose, open a business or fall out with a friend.

## What creates a story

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
