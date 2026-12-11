# Decision model: qualification and playoffs

Before the last regular-season week the acquisition plan optimizes qualification through week 14; from week 14 on, the decision horizon runs through week 17 (see « Playoff gains in the decision » below). Each displayed candidate also exports independent `objectiveFits` for qualification, the full playoffs (15–17), and each playoff week. Each fit compares legal roster alternatives on that window with the same lineup optimizer and cut costs. These future scenarios are not executable plans: locks, acquisitions, role and availability must be revalidated. Their gains are never added to qualification gains or interpreted as playoff odds. Missing weekly projections leave the window unpriced. Sleeper projections are fetched through week 17; regular-season coverage remains reported separately.

## Confirmed injury evidence

Use the existing private `DECISION_EVIDENCE_FILE`, version 1, scoped to league, season and target week. An `eventsById` injury entry may contain `outThroughWeek` (inclusive) or `seasonEndingConfirmed: true`, together with `type: "INJURY"`, source, observedAt and expiresAt. Existing event-group fields (`nflTeam`, `positions`) still apply. Only current, scoped evidence counts. The model never infers a four-week absence from the IR label and never equates the end of a confirmed absence window with a confirmed return. Confirmed absences override stale weekly projections. An injured player's unknown return produces an unpriced strategic score and INJURED_STASH, rather than BREAKOUT; confirmed absence throughout qualification gives zero qualification upside.

## Cut uncertainty and handcuffs

Normalized missing usage is null. Skill players with unknown usage, and RBs identified as possible handcuffs from a better-ranked same-team RB, have an unpriced option: they cannot win a quantitative cut comparison. They remain visible with UNKNOWN regret; if no covered alternative exists, the model designates no cut and blocks the claim. This is deliberately conservative: a handcuff's contingent value is not calibrated. It does not invent injury probabilities or fantasy points. Legacy callers should normalize missing usage to null. QB/K/DEF do not require skill-position usage coverage.

Trade recommendations export the total lost bench asset value as `rosterConsequences.{mine,theirs}.cutCost`, in TRADE_VALUE units, and subtract both sides' cut costs from ranking. This depth cost is separate from lineup points and never subtracted from lineup deltas again. Missing candidate cuts degrade calculation reliability. Platform locks and the actual ability to drop remain unverified.

## Passing participation

Usage evidence now includes target share, air-yards share, and optional published `rec_routes` divided by team dropbacks (attempts + sacks), plus targets per route. Route metrics require coverage of every sampled game and are never reconstructed from offensive snaps. Missing routes stay null. BUY_LOW retains its production-versus-xFP definition and exports these participation diagnostics; route coverage is not predictive validation.

## Verification

Regression checks cover injured usage surges, dated/stale absence evidence, independent playoff coverage, missing usage, possible handcuffs, published/missing route counts, and trade cut costs. Existing snapshot replay tests must reproduce the live objective fits from archived source inputs.

## Playoff cut guard (10/12/2026, ADIN-20)

Qualification is still optimized through week 14, but a cut is permanent. With `playoffEndWeek` (17) in the live fit context, `evaluateRosterFit` computes each cut's net playoff lineup loss over weeks 15–17 (candidate kept, his own playoff value never credited; without a projection he counts 0). The loss is charged to `selectionScore` only — `netGainTotal` keeps its definition — and is exported as `playoffCutLossTotal` / `playoffCutGuard` (`PLAYOFF_LOSS_CHARGED`, `NO_PLAYOFF_LOSS`, `UNPRICED` when a roster projection is missing; unpriced cuts rank after priced ones). A loss of 3 pts or more sets `regretRisk: HIGH`. Case: Brandon Aubrey, on bye in week 14 (0 that week), was the designated cut on 30 of 39 rows of the S14 board. Archived decision inputs without `playoffEndWeek` replay unchanged.

Coach and AI SOS lines also print the explanatory `FANTASY_PLAYOFFS` window with each week's opponent and adjusted score (S15, S16, S17), never as a projection.

## Handcuffs and lineup movements (10/12/2026, ADIN-21)

- `public/assets/handcuff-value.js`, AI context section « HANDCUFFS ». Roster pairs (two RBs of one NFL team): standalone lineup gain vs gain if the starter is out (S15–17, no bye). Outside backups of each starting RB: holder (rival = trade only, or free agent) and the same conditional gain. A same-team RB rated above my starter is `LEAD_BACK` (shared backfield), never insurance. All values use the player's current rate: lower bound, no injury probability, never added to a gain, bid or cut cost.
- `groupLineupMovements` drops pure slot permutations (same starters, e.g. WR1 ↔ WR2: the total cannot change). A movement that starts a Questionable player names the benched starter as the fallback.

## Playoff gains in the decision and season-over absences (11/12/2026)

- `decisionEndWeek(week)` (`waiver-model.js`): week 14 (the last regular week) or later → 17, otherwise 14. The live fit context carries `endWeek`, so the net gain, the cut, the personal ceiling and the action count playoff lineup gains. Playoff weeks have full weight: assumption `PLAYOFF_WEEKS_ASSUME_QUALIFICATION` on the fit (no playoff-probability discount). Once the horizon reaches 17 the separate playoff cut guard is `NOT_APPLICABLE`: the loss is already in the gross gain. Archived inputs without `endWeek` replay on week 14.
- An open-ended role (`BREAKOUT`/`SEASON_LONG` without confirmed role evidence) is no longer cut at week 14 by its `roleWeeks`; short or confirmed windows still are (a one-week rental stays one week).
- A positive covered net gain with no target-week gain (gain only in the playoffs) is `WATCH`, never `IGNORE`.
- `nextUnlockScenario` uses the same horizon: a player locked in week 14 is re-evaluated from week 15 (`NO_DECISION_WEEK_LEFT` only after the final).
- Availability: `availabilityWindow` exports `returnStatus` (`SEASON_ENDING_CONFIRMED` / `OUT_THROUGH_WEEK` / `RETURN_UNCONFIRMED` / `NO_PLATFORM_ALERT`); `seasonEndingConfirmed` is `true` or `null`, never `false`. The waiver class reads `decisionAvailability` (qualification + playoffs windows when the horizon covers them), so a player out through week 14 but back for the playoffs is not "unavailable".
- A confirmed season-ending injury, or a confirmed absence through week 17, is `IGNORE` (`FANTASY_SEASON_OVER`); an unknown return stays `INJURED_STASH`/`WATCH`. The IR label alone never ends a season.
- Waiver report: an absent player prints `S{n} 0 (IR, Sleeper x)` and an unknown ROS (`n/d`, Sleeper value in brackets), and his BUY_LOW signal is hidden. Case: David Montgomery (IR, season over per the Texans on 9/12) printed `S14 7.9 · ROS 7.9 · BUY_LOW` while the engine counted 0.

## Automatic season-ending evidence from ESPN (11/12/2026)

`POST /api/player-intelligence/collect-injuries` (bearer `PLAYER_INTELLIGENCE_TOKEN`, 50 min server cooldown; also run by the existing hourly n8n `/collect` call, whose response carries `injuries` and whose `shouldRecompute` includes an ESPN change, so no extra n8n node — an ESPN failure never blocks the Sleeper snapshot) reads ESPN's keyless league-wide injury report (`site.api.espn.com/apis/site/v2/sports/football/nfl/injuries`, `scripts/espn-injuries.js`). The source was chosen because Sleeper's `injury_status` only says IR and carries no return date or note. A QB/RB/WR/TE/K becomes a CONFIRMED `INJURY` with `seasonEndingConfirmed: true` only when all three conditions hold:
- ESPN lists him as Injured Reserve or Out;
- ESPN's `returnDate` is after the last week-17 kickoff + 6 h (from the nflverse schedule);
- a sentence names him (or starts with He/His), states the season is over, and contains no hedge or negation.

A teammate's note that mentions his injury fails the status test. Matching uses Sleeper's `espn_id`, otherwise the same full name on the same NFL team with exactly one candidate, never a name alone. Each run re-issues the observation, which expires 7 days after the last one. The engine then sets him Out and `IGNORE` (`FANTASY_SEASON_OVER`), with no review needed in the Coach.

ESPN's return date alone never sets `outThroughWeek`: for an IR player it is often the earliest possible return. On 11/12 the collector confirmed 7 players: Montgomery, Hurts, Price, Dike, Penix, Lohner and Lock. Fixture: `test/fixtures/espn-injuries-2026-12-11.json`.

**Blocked in production (11/12/2026):** ESPN's Akamai edge returns 403 to datacenter IPs, both the OVH server and n8n (Hostinger), while the same code works from a home connection. The production collector therefore returns `injuries.status: INJURY_SOURCE_UNAVAILABLE` and changes nothing; confirm a season-ending absence in the Coach until another source exists. No header spoofing or proxy to get around the block.
