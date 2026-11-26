# CBL in the High Score Arcade — paid Arcade Run, Heads Up, Tournys

> The current launch cabinet is CPU demo only. This note records the earlier competitive implementation. See the [competitive handoff](./cbl-competitive-handoff.md#9-current-cpu-demo-layout-and-court-controls) for active behavior and verification.

**Status:** paid Arcade Run, Heads Up, CBL Tourny bracket, and XFT player lineups are implemented.  
**Updated:** 2026-11-25  
**Supersedes (for the arcade + multiplayer decisions):** [`cbl-competitive-handoff.md`](./cbl-competitive-handoff.md)  
**Code:** `src/lib/arcade/cbl.ts`, `src/components/arcade/cbl-cabinet.tsx`, `src/app/arcade/cbl/page.tsx`, `integrations/cbl/server/*`, `canisters/backend/main.mo` (arcade insert policy)

---

## 0. Product rules this implements

| Rule | Decision |
| --- | --- |
| Playing the computer | **CBL Arcade Run** vs `cbl-cpu`, five minutes of live game time, run by the court service. Local "CPU practice" stays free and never ranks. |
| Insert | **$0.25, priced in USD, paid in ICP.** The canister derives the ICP amount from an admin-set ICP/USD rate, so the quarter stays a quarter. |
| Score submission | **Manual** ("Submit score now", recorded as `manual`) or **automatic** at the regulation horn (`final`). Anything else (forfeit, disconnect, abandoned) does not rank. |
| Board payout | The insert splits across the **top ten players whose score the run did not beat** (strictly higher **or tied**), in declining rank order. New high score → insert refunded. |
| Multi-player | Heads Up uses the **platform challenge** as the invitation/membership/outcome record; Tournys use the **platform tournament** roster, seeds and bracket. CBL-only rooms, ranked queue and CBL-only cup codes remain CBL records. |

---

## 1. Review of the handoff doc

The handoff is directionally right and its three build steps are the correct spine. What changes after reading the code:

**Accurate.** CBL records live in the match service; a CBL room has no platform challenge id; the cabinet bypasses the generic play view; storage/wire still say `cups`/`cupPlay`; the canister's `advanceTournament(id, winners)` is round-level and appends without a fixture or result id.

**Stale / wrong.**
1. "The generic iframe score listener and local demo fallback should never write official CBL scores" is right, but the doc implies the fix is a policy. It is actually an **architecture** gap: `play-view.tsx` accepts `{type:"gamerholic:score"}` from any same-origin frame and no component verifies a score. The CBL cabinet therefore cannot reuse `play-view`; it needs its own result path. This doc closes that with a service-read result (§3).
2. "A CBL room has no Gamerholic challenge ID" understates the binding problem: **CBL player ids are service-local UUIDs**, and the platform never persists a principal → CBL player mapping. Seat assignment cannot be recovered on a second device today.
3. The doc says results should be delivered "durably" into SQLite and acknowledged. For the arcade that is unnecessary and slower: the court service already has the authoritative row; the platform only needs a **read** it can trust more than the iframe (§3).
4. It assumes the platform's arcade session can own the run clock. It cannot: CBL stops the clock for inbounds, so a wall-clock session would cut runs short. The platform session is used only as an **idempotency/attempt key**, never as the CBL clock (§3.2).
5. It treats "top 10" as a new rule. `prize.ts` already implements *players above your score, best-per-player, declining weights, up to `payoutTopN` = 1–10*. The CBL board only needs `payoutTopN: 10` plus one opt-in rule — ties count as "didn't beat" (`payoutIncludeTies`) — not new payout math (§2.4).
6. It does not mention that several relevant canister methods are **unauthenticated** (`submitScoreEx`, `confirmScore`, `advanceTournament(id, winners)`, `disputeChallenge`). Any CBL result path that lands on those is spoofable regardless of how good the launch binding is. This is the real blocker for Head Up/Tournys (§4.1, §5).

**Under-specified.** Whether the platform board shows every qualifying run or one row per principal (decision: **one row per principal, personal best**); tie-break order on the platform board (decision: **points, then earliest insertion**, matching the court board's insertion tie-break, since the platform does not store margin); and what a paid run does when the court service is unreachable (decision: **cannot start and cannot submit** — a paid run is never settled from the frame).

---

## 2. What was implemented

### 2.1 Cabinet registration

`src/lib/arcade/cbl.ts` defines `CBL_ARCADE_GAME` (id `cbl`, `payoutTopN: 10`, `playTimeSec: 300`, creator `Gamerholic`, escrow label `gh-arcade-escrow-cbl`). `store.ts` merges it into `listCachedGames()`, so it appears in `/arcade` and `getArcadeGame("cbl")` resolves for settlement. A Supabase row with id `cbl` wins over the built-in.

The catalog card links to `/arcade/cbl/` (`arcade-view.tsx`, `ArcadeGameCard`), the existing static route — no new deep-link path, so the static-export fallback gotcha in `high-score-arcade.md §8` does not apply.

### 2.2 USD-pegged insert (on-chain amount)

| Layer | Change |
| --- | --- |
| Canister state | `arcadeInsertUsdMicros = 250_000` ($0.25), `arcadeIcpUsdMicros = 5_000_000` ($5.00/ICP). Both are `var`, so the persistent actor keeps them across upgrades. |
| Derivation | `cblInsertFeeE8s()` = `ceil(usdMicros × 1e8 / icpUsdMicros)`; 0 pauses inserts. |
| Debit | `debitCblInsertNativeICP(gameId)` computes the amount itself and reuses the play-fee escrow split (`arcadePlatformFeeBps`, default 1.5% to platform, remainder to the `arcade:cbl` subaccount). **A client cannot choose the amount.** |
| Query | `getCblInsertPolicy()` → `{ usdMicros, icpUsdMicros, feeE8s, paused }`. |
| Admin | `setArcadeInsertUsdMicros` (cap $10), `setArcadeIcpUsdMicros` (0 or $0.001–$1,000), wired into Moderator → Fees → *CBL paid insert*. |
| Client | `fees-service.getCblInsertPolicy()` (falls back to the mirror, labelled `source: "fallback"`), `settlement-service.debitCblInsert()`, IDL entries in `src/lib/ic/idl.ts`. |

At $5.00/ICP a $0.25 insert is **0.05 ICP** (5,000,000 e8s): 0.00075 ICP platform cut at debit, 0.04925 ICP into the cabinet escrow. A $10.00 ICP price makes it 0.025 ICP automatically; no redeploy.

**Known money defect inherited, not fixed here:** the local (off-chain) ledger credits the *full* fee to escrow and accrues `platformCut` again at settle, while the chain moved `amount − platformCut` into escrow. `submitScore` therefore overstates local escrow by the platform cut. This affects all paid cabinets, not just CBL; fixing it means moving prize accounting on-chain or reconciling from treasury events. Tracked in §5.

### 2.3 Authoritative result, bound to one attempt

```
platform session (startSecureSession, sessionId = attempt)
        │
        ├── debitCblInsert (amount derived on-chain) ──→ escrow + platform cut
        │
        └── postMessage { type:"cbl:insert", attempt }
        ▼
CBL iframe ── WS "arcade" {attempt} ──→ court service (server-run game, 5:00 live clock)
        │                                   │
        │  final (manual or horn)            ├── result row { attempt, mode:"arcade", score, reason }
        ▼                                   ▼
{cbl:final} ──→ GET /result?attempt=… ──→ verifyCblArcadeRun() ──→ finalizeSecureSession()
```

* `service.cjs` stores `attempt` on the room, emits it on the result, refuses a second run for an attempt that already has a result (`This insert has already been played.`), and adds `arcadeSubmit` for a deliberate manual end (`reason: "manual"`).
* `GET /result?attempt=<id>` / `?match=<id>` returns only `mode === "arcade"` rows, `no-store`, CORS restricted to the same host, `CBL_ORIGINS`, or the local replica origin; 404 for unknown/non-arcade, 429 over 120 req/min/IP.
* `verifyCblArcadeRun()` requires: `attempt === sessionId`, `mode === "arcade"`, seats `[human, cbl-cpu]`, `reason ∈ {final, manual}`, non-negative integer points. Any failure → no official score, with a specific message.
* The platform **never reads a score from the frame**. `{cbl:final}` only triggers the fetch and carries the match id for the fast path.
* Manual submit posts `{cbl:submit}`; the service finalizes with `manual`; the normal fetch/settle path runs. A silent 20-second poll while the run is live recovers a lost `final` message (iframe reload) without disturbing the run bar.
* Before any debit the cabinet answers a `cbl:probe` with `{free}`. Insert is refused when the cabinet is in a room/queue, still connecting, or silent — so a quarter is never charged for a run that cannot start.
* `cblCabinetSrc()` passes `host=arcade` (enables the insert gate), optional `?room=` and `court=<ws url>`; `online.js` sends `{cbl:insertRequest}` instead of `arcade` when hosted, and honours `cbl:insert` / `cbl:submit` / `cbl:lobby`.

### 2.4 Settlement and board

Order is deliberate: the attempt is reserved **before** the debit, so a session failure can never leave a charged player without a run. The reverse failure (debit declined) charges nothing and only costs a short cooldown, because the RPC auto-rejects the stale open session after `t_end + grace + 30 s`.

* `finalizeSecureSession({ session, finalScore: run.playerPoints, endReason })` → `submitScore` with `sessionId`, actual paid ICP, `endReason: "timer" | "manual"`. Idempotent per session (`SETTLED_SESSIONS_KEY`), so a retry never double-pays.
* `settlePaidPlay` uses `payoutTopN = 10` and a new `includeTies` flag (from `ArcadeGame.payoutIncludeTies`, set on the CBL cabinet) → defenders = best-per-principal scores **at or above** the run (a player who matched your score did not lose to you), excluding your own earlier runs, capped at 10, weights `payoutWeights(10)` (geometric 0.62, normalized to 100: **37 / 24 / 15 / 9 / 6 / 4 / 2 / 1 / 1 / 1**), re-normalized over however many defenders actually exist.
* Board display: personal best per principal, **points desc, then earliest insertion** (the component re-sorts; `listLeaderboardWithEarningsAsync` gives later-first). Rows at or above the run's score are highlighted as the ones that shared the insert.
* Earnings accrue to `PlayerGameEarnings` and are claimed with `claimGameEarnings` + `claimArcadeWinningsNativeICP` (claim button in the cabinet).

### 2.5 UI surface

`/arcade/cbl` is now the paid cabinet: chrome with live fee/rate, insert button with balance pre-check (`requiredIcpForArcadeInsert` = fee + 2 ledger fees), run bar with "Submit score now", result card with the exact split (creator / platform / each defender), board sheet, payout-rules sheet, claim button, and the preserved Afta portfolio bridge for the locker. Free CPU practice is still reachable inside the cabinet and is never scored.

---

## 3. Heads Up via the platform challenge service — implemented (v1)

**The platform challenge is the invitation, membership and outcome record. CBL is the game engine and result source.**

### 3.1 Launch

* The challenge page shows **Play in CBL** when the viewer is a seated player and the match is playable, linking `/arcade/cbl/?challenge=<id>`; the tournament bracket exposes the same link per fixture.
* The cabinet loads the challenge (`loadChallenge`), maps the viewer to a seat — **seat 0 = creator, seat 1 = opponent** — and refuses anyone who is not a participant or whose opponent has not accepted.
* It sends `{type:"cbl:challenge", challenge, seat, principal}` to the cabinet, which transmits `challengeRoom` over the court socket. The room code is `sha256("cbl-challenge:"+challengeId).slice(0,8)`, so both principals reach the same court without exchanging a code, and the re-post on reload resumes the same room (the court returns the existing seat).
* Seats are positional: `seatIds[seat]`/`seatPrincipals[seat]` are pinned server-side and the room's player array is rebuilt in seat order, so an opponent who joins first is still the away seat. The result carries `challenge`, `seatPrincipals` and the usual scores, winner, reason and input digest.

### 3.2 Result

* On the court's `final`, the cabinet reads `GET /result?challenge=<id>` (latest meeting), verifies it against the challenge it launched (`verifyCblChallengeRun`: mode, challenge id, both seats claimed, integer scores) and shows HOME/AWAY scores with the finish reason.
* Reporting uses the existing platform flow: **Report final score** calls `submitScoreEx` as the signed-in player with the court's scores; the opponent **confirms** (`confirmScore`) to settle. Forfeits/disconnects are surfaced explicitly; because `submitScoreEx` derives the winner from the score, a forfeit where the leaver led is flagged in the cabinet with a "agree the score or dispute" warning rather than silently misc credited.
* Casual question: if the recorded seat principal does not match the viewer, the cabinet refuses to report and tells the player to reopen from the challenge.

### 3.3 Trust boundary and what is still missing

Seat assignment is **advisory**: the court service trusts the `principal` string passed by the cabinet, because it cannot yet verify a platform-issued credential. The platform's own participant report + opponent confirm (and dispute) flow is the authority for money, so a swapped seat cannot settle a challenge by itself. The hardening path is unchanged from the earlier plan:

1. `bindCblPlayer(principal → cblPlayerId)` and a single-use, short-lived `issueCblLaunch(challengeId, seat)` credential verified by the court service before seating.
2. A service-authenticated reporter (`cbl-service`) so a verified result settles without an opponent confirm, with a dispute window that freezes payout.
3. **Auth blocker:** `submitScoreEx`, `confirmScore` and `disputeChallenge` still accept caller-supplied identities. Until `caller == principal` is enforced, no service result path is meaningfully stronger than a participant claim.

**Files:** `cbl-cabinet.tsx` (Heads Up panel + result card), `cbl.ts` (`verifyCblChallengeRun`, `fetchCblChallengeResult`), `service.cjs` (`challengeRoom`, `/result?challenge=`), `challenge-detail-view.tsx` (Play in CBL), `online.js` (`cbl:challenge`).

---

## 4. Tournys via the platform tournament service — implemented (v1)

**Platform tournament ID, roster and join order are the source of truth. Fixtures are the tournament's own heads-up challenges; the bracket is a fixture layer on the canister that derives every winner from those challenges.**

### 4.1 Why a separate bracket layer

The legacy bracket cannot represent a round:

* `tournamentRounds` mixes rounds and matches (`createInitialPairings` stores `[[c1],[c2]]`, `advanceTournament` appends `[nextRound]`).
* `getCurrentBracketMatches` uses `rounds.size() - 1` as a round index, so a four-player tournament exposes only one semifinal.
* `advanceTournament(id, winners)` trusts caller-supplied winners and appends unconditionally.

So CBL Tournys use additive state (`cblBracketRounds`, `cblFixtureWinners`, `cblFixtureReceipts`) with an explicit rounds model, and do not touch the legacy path.

### 4.2 Canister surface

| Function | Behaviour |
| --- | --- |
| `openCblBracket(id)` | Host or admin, tournament open, exactly 4 or 8 participants. Creates one heads-up challenge per round-1 fixture in join order, stores the round, sets the tournament live. One-shot: refuses an existing bracket or a busy lock. |
| `reportCblFixture(id, round, position, matchId)` | Derives the winner with `scoreWinnerAddress` from the **settled** fixture challenge (never from the caller), records it once per fixture (a conflicting re-report is refused), and stores the court match id as a receipt. When the round is complete it creates the next round's challenges exactly once (await-safe round lock, post-await size check) or, for the final, sets the tournament completed. A tie leaves the fixture open for a replay. |
| `getCblBracket(id)` | Rounds of `{challengeId, player1, player2, winner, status}` plus champion. |
| `getTournamentParticipants(id)` | Roster in join order (seeding + UI eligibility). |

Bracket state is mirrored into stable arrays on upgrade. `reportCblFixture` is permissionless by design: the outcome is a pure function of settled challenges, and permissionless reporting means the bracket advances even if the host is offline.

**Bug fixed on the way:** `createChallengeEx` derived ids from `Time.now()`, which is constant inside one message — so every fixture created by `createInitialPairings` or `openCblBracket` in the same message got the same challenge id and overwrote the previous fixture. Ids now carry a monotonic suffix (`chal-<ns>-<n>`).

### 4.3 Platform surface

* Tournament → Bracket tab renders a **CBL Tourny bracket** panel above the legacy bracket: round labels, fixture cards with live status, **Play CBL →** for seated fixtures, **Record result** for settled-but-unrecorded fixtures, champion banner, and refresh.
* The host sees **Start CBL bracket** when the tournament is open with 4 or 8 players; other viewers see who starts it and why it is unavailable otherwise.
* Fixture cards link to the fixture's challenge, whose **Play in CBL** button opens the Heads Up path from §3; both players accept the fixture challenge first (existing challenge flow), then the cabinet seats them.

### 4.4 Evidence

`integrations/cbl/scripts/bracket-smoke.sh` (local replica, 22 assertions) passes: unique fixture ids, four-player semis → final → champion, eight-player quarterfinals, duplicate report no-op, out-of-range refusal, tie stays open, and a 2-player bracket refused.

### 4.5 What is left

1. Fix or retire the legacy bracket reads/writes (`getCurrentBracketMatches`, `advanceTournament`) so non-CBL tournaments do not show a broken bracket.
2. Show the same bracket inside the cabinet's Tournys tab (today the cabinet shows the court and the platform shows the bracket).
3. Forfeit-aware winners: `submitScoreEx` still derives the winner from the score, so a forfeit where the leaver led is flagged in the cabinet but could settle the wrong way (see risk 8).
4. Seat credentials (§3.3) before treating fixture seats as authoritative.

---

## 5. XFT players and pre-match lineups — implemented

### 5.1 One collection, set by an admin

Moderator → Fees → **CBL collection** stores a Dexsta Lead Label **name** (or its numeric id) on `gh_backend` (`cblPlayerLabel`). Every XFT under that label is a playable baller. Empty (or an unreadable collection) switches the cabinet to demo mode.

### 5.2 Wallet → lineup

1. The platform lists the signed-in player's linked Afta wallet XFTs (type 8 and editions).
2. Label resolution: a numeric value is the label id; a name is matched by resolving each owned XFT's `linkedLabelId` through Dexsta `getLabelTextById` (case-insensitive). The picker reports exactly when nothing matches.
3. Each XFT in the collection becomes a card: court id = token id, name from metadata (fallback to the XFT name), image from metadata (fallback to the XFT image), and **minted traits → seven attributes**.
4. Attribute aliases (normalized, punctuation stripped): jump/vertical/leap, shoot/shooting/shot/accuracy, dunk/finishing/inside, block/rimprotect, speed/velocity/agility, attack/offense/handle, defense/defence/steal. Numeric values parse from strings; 0–1 floats are scaled to 0–100; everything clamps to 1–99.
5. Cards with no usable traits get deterministic values derived from the token id (the same formula legacy roster ids used) and the picker labels them "attributes generated".
6. Up to 12 cards load at once, metadata fetched four at a time.

### 5.3 Attributes drive the simulation

The court service re-clamps every value (1–99), refuses a lineup that is not exactly two distinct cards, and stores the cards per seat.

| Attribute | Mechanic | Where |
| --- | --- | --- |
| Speed | Base stride **and** sprint strength/duration | `match.cjs` `move()`, `court-rules.js` `boostFactor`/`burst` |
| Shoot | Shot make probability (distance still matters) | `Match.release()` |
| Dunk | Rim-finish conversion | `Match.release()` |
| Block | Rim contest odds vs the attacker's Dunk | `court-rules.dunkBlockOdds` |
| Jump | Loose-ball / rebound reach | `court-rules.withinReach` |
| Attack | Strip success | `Match.command()` steal branch |
| Defense | Resist being stripped | `Match.command()` steal branch |

### 5.4 Lineup flow

* The picker opens before **inserting a quarter**, before **opening a Heads Up court**, and therefore before every tournament fixture (fixtures launch through Heads Up). Selection is persisted per principal + collection in `localStorage`.
* The chosen cards travel with `cbl:insert` / `cbl:challenge` to the court, appear in the room payload, and the cabinet draws the XFT art as the player's on-court sprite. Room and result views show the ballers by name.
* A malformed lineup is refused by the service before a room or match is created.

### 5.5 Demo mode

With no label configured (or a collection that cannot be read) the cabinet exposes **Demo run vs CPU** only: a free arcade run against the All-Stars using a random set of demo ballers. Paid inserts, Heads Up and Tournys are unavailable; the standalone CPU practice inside the cabinet is unchanged. Demo results are tagged `demo` and excluded from the CBL high-score board, so practice can never outrank a real run.

### 5.6 Limits

* Lineups are **platform-supplied**: the court clamps values and shape but cannot verify wallet ownership, so a hand-crafted payload could field better numbers. Hardening: a canister-issued lineup attestation (or a server-side Dexsta ownership check) before the court accepts a seat.
* Images must be hosted `http(s)` URLs — the court's WebSocket frame cap is 4 KB, so `data:` art is stripped and the player falls back to generated art. The card image is not drawn as the court body; the collection should publish background-free sprites per token. The sprite contract, naming/hosting rules and validation checklist are in [`cbl-competitive-handoff.md` §8](./cbl-competitive-handoff.md#8-player-sprite-brief--for-the-collection-art-pipeline).
* Traits outside the alias map are ignored; a card with no recognized traits shows the generated-attribute badge.

---

## 6. Risks and follow-ups

| # | Risk / gap | Impact | Next step |
| --- | --- | --- | --- |
| 1 | Court service is trusted over HTTPS; the iframe is same-origin and can write the app's localStorage (`sandbox="allow-scripts allow-same-origin"`). | A determined player can write a fake leaderboard row locally, but not a verified payout, because payout keys off the service result and the canister debit. | Serve the cabinet from the court origin (or drop `allow-same-origin` + relax the origin check), then remove client-side settle after the service confirms. |
| 2 | Local escrow credits the full fee; chain escrow receives `fee − platformCut`. | Local escrow/earnings overstate by 1.5%; claims are capped by the on-chain balance so they can fail. | Move prize accounting on-chain, or reconcile local escrow from treasury events. |
| 3 | `debitCblInsertNativeICP` is not idempotent per attempt. | A double-click could double-charge (UI guards with a phase lock and a `cbl:probe`; not a chain guarantee). | Add `attempt` to the canister call and an `arcadeInsertPaid` map (mirrors `arcadeSubmitPaid`). |
| 3b | A WebSocket drop between the readiness probe and `cbl:insert` can leave a paid attempt with no run. | Insert spent, no score; no automatic refund path. | Operator refund now; add `refundCblInsert(attempt)` on the canister and retry the launch from the attempt record. |
| 4 | Platform session TTL is wall-clock 300 s while CBL stops the clock. | Session may look expired while the run is still live. | Only used as an attempt key today; when the platform starts enforcing clocks for CBL, store the CBL live clock instead. |
| 5 | No test harness for TS prize/settlement logic. | Regressions in weights/settlement are caught only by review. | Add a unit runner (node --test with a tiny TS loader or move `prize.ts` math to pure JS under test). |
| 6 | Rate is admin-set, not an oracle. | A stale rate misprices the insert in USD terms. | Add an admin reminder in the Fees panel or wire an XRC/price feed later. |
| 7 | Challenge seats are advisory: the court stores the `principal` the cabinet sent. | A third party can claim a seat (denial, not theft), and a match could be attributed to the wrong seat. | `bindCblPlayer` + `issueCblLaunch` verified by the court service; until then the platform's submit/confirm/dispute gate protects the money. |
| 8 | `submitScoreEx` derives the winner from the score, so a forfeit where the leaver led would settle the wrong way. | The court's forfeit winner can disagree with the reported score. | The cabinet flags the conflict before reporting; add an explicit `winner` on the challenge result (canister) or a forfeit-aware report path. |
| 9 | Lineup cards (ownership + attributes) are supplied by the platform client; the court only clamps them. | A crafted payload can field better attributes than the wallet owns. | Canister-issued lineup attestation (bind players + sign the card set) or a server-side Dexsta ownership read before seating. |
| 10 | Player art depends on hotlink-friendly XFT hosts; `data:` URLs cannot travel to the court. | Some collections show generated art instead of their image. | Allow a platform image proxy for the collection, or raise the court frame cap plus a signed asset reference. |

---

## 7. Verification

**Automated**

* `npx tsc --noEmit` — clean.
* `npm run build` — clean, `/arcade/cbl` prerendered.
* `NEXT_EXPORT=1 npm run build` fails in `next/font` (`Cannot read properties of null`). Confirmed **pre-existing**: the same failure reproduces on a pristine `HEAD` worktree. Not caused by this change; the IC build script needs a separate look.
* `cd integrations/cbl && npm test` — 19 tests pass, including five new ones:
  * challenge rooms pin seats by the platform's seat order (away seat joining first still maps correctly), refuse a third claimant, resume the same room on reconnect, and serve the latest meeting via `/result?challenge=` after a rematch;
  * a free room cannot be created while seated in a challenge room, and arcade results never carry a challenge id;
  * manual submit records the attempt, `/result?attempt=` and `/result?match=` return the same row, and a second run for the same attempt is refused;
  * a forfeited CPU run produces a result row but no board entry;
  * unknown attempts 404, foreign origins 403, non-arcade matches 404.
* `dfx build gh_backend` — compiles (pre-existing warnings only).
* `integrations/cbl/scripts/bracket-smoke.sh` against a local replica — 22 assertions pass (4- and 8-player brackets, unique fixture ids, duplicate/out-of-range reports, tie, unsupported size, champion and completion).
* CBL service suite now also proves the player model: lineup validation (wrong count, duplicate ids, unsafe image URLs, attribute clamping), legacy id compatibility, shooting (low vs high make rate), dunk/block contests, jump reach, speed sprinting, attack-vs-defense steals, and lineups surviving from the insert/challenge room into the recorded result.

**Manual acceptance for this slice**

1. Fabricate a table above your score, insert, and finish at the horn: the exact top-10 lines should appear on both the result card and `listPayoutEvents`.
2. Post a score **equal** to an existing row: that row must be paid (tie counts), and a strictly better score must not be paid.
3. Press **Submit score now** mid-run: result reason `manual`, same settlement path, one row.
4. Kill the page right after the horn, reopen, press Board: the run must not appear twice.
5. Set the ICP rate to $10 and confirm the insert button shows 0.025 ICP and the canister debits exactly that.
6. Set the USD price to 0 and confirm inserts pause with the correct copy.
7. With the court service stopped, confirm the insert button refuses and no score is written.
8. Forge `{type:"gamerholic:score"}` / `{type:"cbl:final", result:{score:999}}` from the frame and confirm no leaderboard row appears.
9. Heads Up: two signed-in accounts open the same accepted challenge from opposite surfaces, ready up, play to the horn, report, confirm — one settled challenge, one court row.
10. Heads Up recovery: reload one player mid-match, reopen from the challenge, and confirm the seat resumes rather than creating a second room; a third account opening the same link is refused.
11. Tournament fixture: both assigned players open a fixture from the bracket, play it through the Heads Up path, and the result lands on the fixture's challenge.
12. Players: with a collection label set, the picker lists only that collection's XFTs with their minted attributes and art; a chosen low-Shoot baller visibly misses more than a high-Shoot one, and a low-Speed baller's burst barely closes ground.
13. Demo mode: clear the label and confirm the cabinet offers only "Demo run vs CPU" with random demo ballers, and that insert / Heads Up are unavailable.

---

## 8. Rollout order

1. Deploy the canister policy + `/result` endpoint + cabinet (this change).
2. One completed paid Arcade Run on staging with a real ledger.
3. Challenge auth hardening (`caller == principal`, service reporter) — prerequisite for Heads Up.
4. `bindCblPlayer` + `issueCblLaunch`/`verifyCblLaunch`, two-account Heads Up from opposite surfaces.
5. Fixture-aware `reportFixture`, then a full four-player and eight-player Tourny.
