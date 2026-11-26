# CBL competitive handoff

**Status as of November 25, 2026.** Crypto Ballers League is fully wired into the Gamerholic High Score Arcade: a paid Arcade Run cabinet, Heads Up launched from platform challenges, platform tournaments with a CBL fixture bracket, and XFT-backed players with collection attributes that drive the simulation. Records live in two places by design: the **court service** owns the authoritative match result, and the **platform** owns the challenge, arcade board, tournament and lineup records.

Deep design, review notes and the remaining hardening plan: [`cbl-arcade-integration.md`](./cbl-arcade-integration.md).
Court/cabinet setup: [`../../integrations/cbl/README.md`](../../integrations/cbl/README.md).

---

## 1. What shipped

| Mode | Platform behaviour | Record of truth |
| --- | --- | --- |
| **High Score Arcade** | `/arcade/cbl/` is a paid cabinet in the arcade catalog. Insert is **$0.25 priced in USD, paid in ICP** (amount derived on-chain). Five-minute server-run CPU game; the score is submitted manually ("Submit score now") or automatically at the horn. Board pays the **top ten players whose score you did not beat** (ties count), declining weights 37/24/15/9/6/4/2/1/1/1; a new high score refunds the insert. | Court result read back by attempt id (`GET /result?attempt=`); settlement in the platform arcade ledger |
| **Heads Up** | Challenge detail has **Play in CBL**. The cabinet seats the two players (creator = home seat 0), runs the match, reads the court result and reports it through the existing participant **submit → confirm** flow. | Platform challenge for invitation/membership/outcome; court result for score + winner |
| **Tournys** | Tournament → Bracket shows a **CBL Tourny bracket**. Host starts it (4 or 8 players, join order); each fixture is a heads-up challenge played in CBL; **Record result** derives the winner from the settled fixture challenge and advances exactly one round, one fixture at a time. | Platform tournament roster + CBL fixture layer on the canister; fixture challenge for the match |
| **Players** | Admin sets a Dexsta Lead Label name/id. The cabinet loads that collection from the signed-in player's Afta wallet, shows XFT art + minted attributes, and the player picks **two ballers** before any arcade insert, Heads Up or Tourny fixture. | Wallet ownership for eligibility (client-verified today); lineup cards drive the court simulation |
| **Demo mode** | No collection label set (or unreadable): the cabinet offers only a free **Demo run vs CPU** with random demo ballers. Paid inserts, Heads Up and Tournys are unavailable. Demo results are tagged and never rank. | — |

Everything else in CBL still works: standalone CPU practice, invite rooms, ranked queue, cup codes, replays, reconnect (45 s server-side absence forfeit), rematches.

---

## 2. How the pieces connect

```
Challenge / tournament fixture ──► ?challenge=<id> ──► cabinet ──► cbl:challenge ──► court room (seats pinned)
Arcade: platform session (attempt id) ─► USD→ICP debit ─► cabinet ─► cbl:insert ───► court Arcade Run (server clock)
                                                                          │
                                          final / manual submit ──────────┤
                                                                          ▼
                       GET /result?attempt=|challenge=|match=  ──► verify ──► platform record
                                                                          ├─ arcade: settle + top-10 payout
                                                                          └─ challenge: report → confirm → settle
```

- **Attempts.** A platform secure session id is the arcade attempt; a challenge id is the Heads Up attempt. The court refuses a second run for a spent arcade attempt and serves only the latest meeting for a challenge.
- **Seats.** A challenge room's code is derived from the challenge id, so both principals meet without exchanging a code. Seats are positional (`seat 0 = creator`), pinned server-side.
- **Lineups.** Two cards per seat travel with the launch, are re-clamped by the court (1–99, exactly two distinct players), and drive the simulation: Shoot = makes, Speed = stride + burst, Dunk = finishes, Block = rim contests, Jump = reach, Attack/Defense = steals.
- **Demo.** Without a collection the cabinet skips the insert and starts a free CPU demo with random ballers; demo results are excluded from the CBL board.

---

## 3. Canister surface added for this integration

| Function | Purpose |
| --- | --- |
| `debitCblInsertNativeICP(gameId)` | Paid insert; ICP amount derived on-chain, not client-supplied |
| `getCblInsertPolicy()` | USD price, ICP/USD rate, derived e8s, paused flag |
| `setArcadeInsertUsdMicros` / `setArcadeIcpUsdMicros` | Admin: insert price (USD) and ICP/USD rate (0 pauses) |
| `getCblPlayerLabel` / `setCblPlayerLabel` | Admin: player collection ("" = demo mode) |
| `getTournamentParticipants(id)` | Roster in join order (seeding + eligibility) |
| `openCblBracket(id)` | Host/admin: create round-1 fixtures for a 4/8-player tournament |
| `reportCblFixture(id, round, position, matchId)` | Derived winner from the settled fixture challenge; idempotent; advances once |
| `getCblBracket(id)` | Rounds of fixtures + champion |

Also fixed: challenge ids are now unique within a message (`chal-<ns>-<n>`). Previously every fixture created in one message shared an id and overwrote the previous fixture.

Bracket state (`cblBracketRounds`, `cblFixtureWinners`, `cblFixtureReceipts`) is mirrored across upgrades. The legacy `advanceTournament`/`getCurrentBracketMatches` path was left untouched — it still cannot represent rounds and is intentionally unused by CBL.

---

## 4. Operating it

**Admin (Moderator → Fees).**
1. **CBL collection** — Lead Label name (or numeric id). Empty = demo mode. Save.
2. **CBL insert price (USD)** — default $0.25; **ICP/USD rate** — refresh when ICP moves. 0 pauses paid inserts.
3. Existing arcade knobs still apply: platform cut bps (default 1.5%) and cabinet submit fee.

**Deploy checklist.** Nothing from this work is deployed yet.
1. `dfx deploy gh_backend --network ic` — new methods above; no state migration needed (all new state).
2. Rebuild/deploy `gh_assets` with `NEXT_PUBLIC_CBL_SERVICE_URL=https://<court-host>`.
3. Run the court service with `CBL_ORIGINS=https://gamerholic.fun`, durable `CBL_DATA`, `CBL_LEDGER=off` (no CBL ledger in use) behind WSS; it must be reachable from the browser for `/result`.
4. Smoke: one paid Arcade Run, one two-account Heads Up, one 4-player Tourny, and a demo-mode run with the label cleared.

> **Deployed 2026-11-25** (`c116d44`): `gh_backend` upgraded to `0xdfe1f874…` and `gh_assets` re-uploaded with the showcase. The court service is **not hosted yet** and `NEXT_PUBLIC_CBL_SERVICE_URL` was not baked, so production currently only supports the cabinet's local CPU practice. Host the court service, rebuild assets with that env, then set the collection label and ICP rate. Details: [`HANDOFF-deploy-status.md` §0](./HANDOFF-deploy-status.md#0-cbl-competitive-integration--deployed-2026-11-25).

---

## 5. What remains

| # | Item | Why it matters |
| --- | --- | --- |
| 1 | **Seat credentials.** `bindCblPlayer` + a canister-issued, short-lived launch credential verified by the court service. | Today the court trusts the `principal` string the cabinet sends. A third party can claim a seat (denial, not theft); the platform's confirm/dispute gate still protects money. |
| 2 | **Challenge auth.** `submitScoreEx`, `confirmScore` and `disputeChallenge` accept caller-supplied identities. | Without `caller == principal`, no service-authenticated auto-final is meaningfully stronger than a participant claim. |
| 3 | **Lineup attestation.** Lineups (ownership + attributes) are platform-supplied; the court only clamps. | A crafted payload could field better numbers than the wallet owns. Sign the card set (or verify ownership server-side) before seating. |
| 4 | **Legacy bracket.** `getCurrentBracketMatches` misreads rounds and `advanceTournament` is unguarded. | Non-CBL tournaments show a broken bracket in the platform UI. Retire or fix it. |
| 5 | **Forfeit-aware winner.** The challenge winner is derived from the score, so a forfeit where the leaver led can settle the wrong way. | The cabinet flags the conflict before reporting; add an explicit winner or a forfeit-aware report. |
| 6 | **Local escrow bookkeeping.** Local credited escrow exceeds on-chain escrow by the platform cut. | Claims are capped on-chain, so they can fail. Reconcile from treasury events or move prize accounting on-chain. |
| 7 | **Collection publishing.** Host the final card art and metadata and verify a minted XFT end to end. | Preserve `game_character_id` and rarity fields through minting. The Afta generative-pack importer currently rebuilds metadata and needs a preservation check. See §8. |
| 8 | **Cross-application acceptance** against staging with two real sessions (secure WSS, persistent SQLite, allowed origins). | The automated suites are game/service-level; the two-browser flows have not been run. |

---

## 6. Verification

**Automated (green in this session).**

- `npx tsc --noEmit` — clean.
- `npm run build` — clean; `/arcade/cbl` prerenders.
- `dfx build gh_backend` — compiles (pre-existing warnings only).
- `cd integrations/cbl && npm test` — **30/30**, including challenge rooms (seat pinning, third claimant refused, reconnect, rematch latest result), paid arcade attempt binding, manual submit, lineup validation, and attribute effects (Shoot makes, Speed sprint, Dunk/Block contest, Jump reach, Attack/Defense steals), plus demo runs staying off the board.
- `integrations/cbl/scripts/bracket-smoke.sh` against a local replica — **22 assertions**: 4- and 8-player brackets, unique fixture ids, duplicate/out-of-range reports, tie stays open, 2-player bracket refused, champion and completion.

**Mobile cabinet.** Verified on the local Gamerholic route with Chromium touch emulation at 320 × 650 and 393 × 852 in portrait and 852 × 393 in landscape. Starting CPU practice expands the game iframe to the full viewport and hides the cabinet header and run bar. The in-game scoreboard, pause button, joystick, Shoot and Dunk controls fit inside the viewport, and the pause menu opens. The browser's own controls are managed by the browser. Physical iPhone Safari and production verification remain open.

**Cross-application browser checks still open.** Signed-in XFT picker and attributes, the platform insert flow, two-account Heads Up, and a full Tourny in the UI. Manual acceptance steps are listed in [cbl-arcade-integration.md §7](./cbl-arcade-integration.md).

---

## 7. File map

| Area | Where |
| --- | --- |
| Cabinet + paid arcade + Heads Up UI + picker | `src/components/arcade/cbl-cabinet.tsx`, `cbl-lineup-picker.tsx`, `src/app/arcade/cbl/page.tsx` |
| CBL client transport, collection, result verification | `src/lib/arcade/cbl.ts`, `cbl-players.ts` |
| Admin config | `src/lib/ic/cbl-config.ts`, `src/lib/ic/fees-service.ts`, `src/components/moderator/moderator-console-view.tsx` |
| Challenge / tournament launch points | `src/components/challenges/challenge-detail-view.tsx`, `src/components/tournaments/tournament-detail-view.tsx`, `src/lib/ic/tournament-service.ts` |
| Court service | `integrations/cbl/server/service.cjs` (`challengeRoom`, `arcade`, `/result`), `match.cjs`, `lineup.cjs`, `arcade.cjs` |
| CBL game client | `public/cbl/online.js`, `game.js`, `court-rules.js` |
| Canister | `canisters/backend/main.mo` (arcade policy, label, CBL bracket, unique challenge ids), `src/lib/ic/idl.ts`, `src/lib/ic/canisters.ts` |
| Tests / smoke | `integrations/cbl/server/*.test.cjs`, `integrations/cbl/scripts/bracket-smoke.sh` |

---

## 8. CBL artwork and rarity metadata

The local pre-mint export contains 10,000 unique 768 × 768 portraits and matching JSON files. It uses the original CBL bot style with uniform character height in both portraits and gameplay. Defense still affects play. The catalog can fill 5,000 distinct two-baller lineups without reusing a character.

The XFT `image` is the composed collectible artwork used in the picker and Locker. The court draws an animated bot from `game_character_id` or the `Game Character ID` trait. These identify the design independently of its mint number. The lineup passes the appearance ID as `characterId` and the court normalizes it to the supported range. Older cards without an appearance ID use a roster-based fallback. The earlier transparent-sprite proposal has been superseded for the CBL collection by the shared renderer.

Each exported JSON includes `rarity_score` and `rarity_rank` at the top level. Each visual trait includes its `trait_count` and `rarity_pct` across the 10,000 editions. The score sums 10,000 divided by each trait's count. Rank 1 is rarest, equal scores share a rank, and the character ID is excluded from scoring. Counts, scores, and ranks were independently checked across all 10,000 files.

- Local export folder. `/Users/jl1013/Documents/Codex/2026-11-24/yo/outputs/CBL Generative Collection`
- Before publishing, replace relative image paths with hosted URIs. Verify that a minted token's URI returns the stored rarity fields and that the cabinet maps it to the correct animated design. Include a test where the mint number differs from the character ID.
- Check Afta's generative-pack import and metadata rebuild before minting. It currently normalizes traits to names and values and constructs fresh JSON. Preserve the character ID and both per-trait and top-level rarity fields in the published JSON.

[Cabinet wrapper](../../src/components/arcade/cbl-cabinet.tsx) · [Lineup mapping](../../src/lib/arcade/cbl-players.ts) · [Court renderer](../../public/cbl/game.js)

---

*This document replaces the original gap analysis. That analysis is preserved in [`cbl-arcade-integration.md` §1](./cbl-arcade-integration.md), which also carries the design rationale and per-mode decisions.*
