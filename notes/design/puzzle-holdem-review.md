# Puzzle Hold'em — implementation review

**Updated 26 Nov 2026.** The game source is now available in
[`integrations/puzzle-holdem/puzzle-holdem-src.tar.gz`](../integrations/puzzle-holdem/puzzle-holdem-src.tar.gz),
the cabinet is embedded at `/arcade/puzzle-poker`, and the platform money paths
are unchanged. This review audits the game as shipped, and the platform code it
would need for challenges and payouts.

Citations prefixed `src/` are paths inside the game source archive; `main.mo`
and `src/lib/...` are this repository.

---

## 1. What is actually wired today

- **Playable:** `/arcade/puzzle-poker` embeds the single-file build. It mounts
  with `createLocalAdapter` (`src/main.tsx`), i.e. free CPU play. No buy-in,
  challenge, room, or payout code runs in the embedded cabinet.
- **Game source:** the archive contains the engine, UI, host adapter, tests and
  the Saloon deck. It does **not** contain the integration files the handoff
  mentions (`src/lib/puzzle-holdem/config.ts`, `view.ts`, `local-table.ts`, or
  `PuzzleReferee`), and it has no emotes/chat (the last game-repo commit listed
  in the handoff), so it is not the game repo's HEAD. Pin the commit when
  integrating.
- **Platform:** challenges, rooms, tournaments and payouts exist, but none is
  connected to this game. The review below therefore separates *engine
  fairness* from *platform settlement*.

**Bottom line:** the platform authorization holes, room result trust, tournament
order and fee inconsistencies are fixed, and host-mode picks/views are now
enforced. The remaining gap is the **authoritative game server**: host mode
builds the evidence (offer, per-seat views, transcript) but no server process
holds the deck and signs the result. Free CPU play until that service exists.

## 0. Hardening landed — 26 Nov 2026

| Area | Status |
| --- | --- |
| Challenge scores (`submitScoreEx`, `confirmScore`) | **Fixed** — caller must own the recorded seat (or be admin); monitor/official reports require admin. |
| Challenge disputes | **Fixed** — participant, monitor principal or admin only. |
| Room winner reporting | **Fixed** — caller must be the recorded table creator, room creator or admin; the public `reporter` address is no longer trusted. |
| Room start | **Fixed** — caller must be the recorded table creator, room creator or admin. |
| Room seat funding | **Fixed** — the debit must equal the published entry fee and a paid join requires the caller to have funded that table; the creator sentinel cannot be claimed by a player. |
| Tournament distribution | **Fixed** — host/admin only, winner bps must total 100%. |
| Local game seed | **Fixed** — `crypto.getRandomValues` instead of `saloon-${Date.now()}`; a host seed is still required for paid tables. |
| Game parent messaging | **Fixed** — `postMessage` uses the page origin (or `parentOrigin`), not `"*"`. |
| Game snapshots | **Fixed** — `HYDRATE` is ignored unless `allowHydrate: true`. |
| Pick validation / per-seat views | **Fixed in host mode** — `PICK` must be in the 12-card `offer`, and `viewFor`/`getView` strip the deck, other holes and the transcript. Local free play keeps the full rail. |
| Authoritative game server | **Open** — there is still no server process; a host can fabricate state or views. |
| Room host result trust | **Fixed** — seated players can confirm the recorded winner, or dispute it inside a window; after the window (default 1 h) the winner can claim without unanimity, so an absent player cannot freeze the pot. Admins can resolve a disputed table. |
| Tournament finishing order | **Fixed (host-authored)** — `recordTournamentFinishingOrder` stores the order on-chain; distribution reads it and ignores a mismatched caller list. |
| `hostFeeBps`, room fee bookkeeping, mod payee | **Fixed** — tournament/team payouts use `hostFeeBps`; room bookkeeping uses the native split; moderator cuts are admin-only. |
| Admin/service fee | **Open** — the platform fee is the service fee; there is no separate admin leg. |

The sections below retain the pre-fix audit; items above supersede the matching
findings. The game changes are in `integrations/puzzle-holdem/hardening.patch`
and are already in the shipped `public/puzzle-poker/index.html`.

---

## 2. Card randomization

**How it works.** `hashSeed` (FNV-1a) seeds xorshift128 (`src/engine/rng.ts`).
Each hand shuffles the full 52-card deck with Fisher–Yates
(`src/engine/reducer.ts:299`), stores it in `state.deck`, and derives per-card
puzzles from the deck. The state records `seed`, `rng`, `deck` and a per-hand
`transcript`, and the engine is deterministic and replayable.

**Findings.**

| Severity | Finding |
| --- | --- |
| **P0 — fixed (local)** | **The seed was predictable.** `freshTable` used `saloon-${Date.now().toString(36)}`; it now uses 128 bits from `crypto.getRandomValues` (`newSeed`). A **hosted/paid** table must still pass a canister-generated, committed seed — the local fallback is not a fairness source. |
| **P0** | **The client knows the deck.** `GameState.deck` holds all 52 cards (`src/engine/types.ts:226`) and every seat's `hole` cards are in state (`:119`). The README is explicit: “The client currently knows the real deck… Treat v1 results as host-reported” (README:265). |
| **P1** | **No commit–reveal.** A host-supplied `seed` (`src/engine/types.ts:189`) is accepted verbatim; nothing prevents the host choosing a seed that favours a seat. No commitment hash, no player entropy, no reveal. |
| **P1** | **Non-cryptographic PRNG.** xorshift128 is fine for a local game but not a source of wagering randomness; `nextInt` uses `% max`, which is biased (`src/engine/rng.ts:40–44`). |
| **P2** | **Seed is broadcast.** `puzzle-holdem:start` posts the seed to the parent with `targetOrigin: "*"` (`src/ui/GameApp.tsx:44`, `:449`), and the hand event includes `seed` and the full transcript (`:243`, `:1134–1148`). Any embedding origin receives them. |

**Required for wagering:** a canister-generated per-hand seed from `raw_rand`
plus player entropy, a commitment published before dealing, a reveal at hand
end, a deterministic unbiased shuffle, and clients that verify. The canister
must deal and never send the deck or another seat's hole cards.

---

## 3. Card picks and the puzzle skill

`PICK` is the game’s defining action: a player grabs a card from a moving rail
and, on later streets, the card is a visual puzzle they must solve.

**Finding (P0).** `applyPick` only checks that the card is still in the deck:

```ts
// src/engine/reducer.ts:375
if (state.phase !== "deal_hole" && state.phase !== "deal_board") return state;
if (!state.deck.includes(cardId)) return state;
```

It does **not** check that the card is in the visible rail window, that the
pick happened while the rail was under the reticle, that the picker’s timer was
running, or that the puzzle was solved. The UI computes `clean`/`puzzle` meta
(`src/ui/Slider.tsx`) and uses it for Puzzle IQ, but the reducer never sees it;
the transcript records only `{ type: "PICK", seat, cardId }`. Any client that
can dispatch an action (or a host relaying actions) can name the best remaining
card — including the ace of the suit it wants — and skip the puzzle entirely.
The README acknowledges the root cause: “The browser is the authority for which
puzzle is which card” (README:342).

**Consequence:** the skill claim (“you only learn what you put on the board
when it flips”) is enforced by UI only. A replay-based referee would validate
the *result* of an illegal pick, not reject it, because the transcript has no
evidence of the puzzle or timing.

**Required:** validate picks against a server-held rail state (or a commitment
to the offer set and a signed pick), validate the puzzle answer, and record the
puzzle/timing proof in the transcript.

---

## 4. Action validation and state injection

- **Betting is validated.** `applyBet` (`src/engine/reducer.ts:545`) checks the
  actor, folded/eliminated seats, stack, to-call, minimum raise, short all-in
  reopening, and chip conservation. The engine’s hand evaluator is fuzz-tested
  against a brute-force reference (`tests/eval-fuzz.test.ts`), side pots and
  uncalled chips are covered, and replay determinism is tested
  (`tests/engine.test.ts`).
- **Picks are not** (see above).
- **`HYDRATE` accepts an arbitrary snapshot** with a matching state version
  (`src/engine/reducer.ts:217`). A host that applies client-supplied snapshots
  hands over stacks, cards and the whole table. Host mode should never accept
  `HYDRATE` from an untrusted client.
- **Turn order and timeout** are reducer state, not clock-enforced. The UI
  dispatches `TIMEOUT_PICK` after a timer; a host can dispatch it for any seat,
  at any time, and the reducer only checks that the seat is the actor.

---

## 5. Hidden information and the host model

The package is honest about its architecture: “The game never talks to a
network. A host implements this adapter” (`src/host/types.ts:1–6`); “Host mode
does not open a network. The integrator ships actions between clients and
should treat one process as the reducer” (README:341). There is **no per-player
view**: `getState()` returns the full `GameState`, and the only card hiding is
in the React rendering (face-down backs).

Consequences:

- A browser host that holds the engine sees every hole card and can dispatch any
  seat's action. For a 2–9 player room, that is the room host cheating.
- The handoff’s `view.ts` (per-player stripping) is not in the archive; it was
  never committed. Until a server-authoritative dealer exists, “opponents'
  devices can't read cards” is not true in any multi-client setup.
- `postMessage(..., "*")` (`src/ui/GameApp.tsx:44`) means any parent page that
  frames the build receives the seed/transcript events. Our cabinet is
  same-origin and ignores them, but the standalone build should be treated as a
  public document.

---

## 6. Challenges

**Not implemented in the game.** The package has a room-flavoured adapter
(`createGamerholicRoomAdapter`, `src/host/gamerholic.ts`) with
`joinTable`/`reportWinner`/`claimPrize` hooks, and `challengeId` fields on the
host events, but there is no heads-up challenge adapter, no challenge create or
accept flow, no bracket adapter and no sit-and-go table. The handoff’s
`PuzzleReferee`, `config.ts` and `view.ts` are absent.

**Platform challenge model (relevant when built).** A challenge is two-player
with an ICP entry fee, score submit → confirm → dispute, and a winner derived
from the recorded score. For poker a result has to be encoded as a score, and
the starting stack/blind schedule are only metadata (no on-chain validation).
The result path is now caller-authenticated:

- `submitScoreEx` requires the caller to own the recorded seat for `reporter`
  (or be admin); a non-player/monitor report is admin-only. `confirmScore`
  requires the confirming seat's principal. `disputeChallenge` is limited to a
  participant, the monitor principal or admin. Verified on a local replica:
  forged submissions and confirmations return false, the participants succeed.
- `debitChallengeEntryFeeNativeICP` still accepts a caller-chosen amount
  (`main.mo:2080`); the pool is bookkeeping and the payout uses the actual
  escrow balance, so underfunding only shrinks the pot.

The live CBL Heads Up flow already uses this path, so the issue is not
poker-specific.

---

## 7. Rooms and payouts

**Game side.** `createGamerholicRoomAdapter` (`src/host/gamerholic.ts`) asks the
host page to `joinTable(icp)`, `reportWinner(principal)` and
`claimPrize(principal)`. The ICP amount is informational — “The game does not
convert or transfer tokens” (`src/host/types.ts:21`). At game over the adapter
reports **one** winner: the chip leader, and only if that seat is human
(`src/ui/GameApp.tsx:1178`). If a CPU wins, `payoutPrincipal` is null and the
adapter skips report/claim — the room pot stays in escrow with no automatic
refund. The README confirms: “Room payouts are one winner” (README:345).

**Platform side** (auth now hardened; line refs are `canisters/backend/main.mo`):

| Severity | Finding |
| --- | --- |
| **P0 — fixed** | `recordRoomChallengeWinner` now requires the caller to be the recorded table creator, room creator or admin; the `reporter` address is ignored for auth. Remaining: an authorized host can still name any participant, so the host must be trusted or replaced by a referee. |
| **P0 — fixed** | Seat funding is verified: `debitRoomChallengeEntryFeeNativeICP` must match `entryFee` (`:2167`), and a paid `joinRoomChallenge` requires the caller to have funded that table (`:7728`). An unfunded or underfunded join is rejected. |
| **P0 — partial** | `startRoomChallenge` now requires the table/room creator or admin; `joinRoom` and `joinRoomChallenge` still take address strings. A spoofed join costs a seat but pays the caller's own principal, and paid seats need funding, so the remaining exposure is roster griefing rather than theft. |
| **P1** | Two fee models: `recordRoomChallengeWinner` books 5% platform / 2% host / 1% treasury in WICP (`:7789–7796`), while the native distribution uses `splitBps`: 5% host, 5% platform, 1% vault, optional 2% mod (`:2895–2904`). |
| **P1** | The host cut is fixed at 500 bps by `splitBps` (`:2353–2356`); the creator-set `hostFeeBps` (cap 1000, `:4541`) is ignored on this path and only used by legacy `claimTournament` (`:6558`). |
| **P1** | `moderatorPrincipal` is caller-supplied on challenge, room and tournament distributions; the caller chooses where the 2% mod cut goes. |
| **P2** | The frontend room wrappers pass the current user’s principal as `reporter` (`src/lib/ic/room-service.ts:639`); the canister now ignores that for auth. A non-winner host calling `claimRoomGamePrize` is still rejected by the winner-only check, and a CPU win is still never reported. |

---

## 8. Tournaments and sit-and-go

- **Bracket:** the legacy `advanceTournament`/`getCurrentBracketMatches` are
  still unguarded/broken; CBL’s separate fixture layer is the pattern to reuse.
- **Sit-and-go:** `distributeTournamentPrizesNativeICP` supports multiple
  winners by bps and now admits only the host or an admin, requires 100% splits,
  and reads the order stored by `recordTournamentFinishingOrder` instead of a
  caller-supplied list. The order is host-authored (auditable, not trustless),
  and the game adapter still emits one `payoutPrincipal`, so top-finisher
  payouts are recorded/settled but the game UI does not produce them yet.
- Team payouts (`distributeTournamentTeamNativeICP`, `:2686`) are the safer
  pattern: host/admin-only, splits must total 10000, every member principal is
  resolved first.

---

## 9. Actual payout and fee matrix

`splitBps` (`main.mo:2353`): host 500 bps when a host exists, mod 200 when
supplied, vault 100 fixed, platform = configured bps (≤2000), winner = rest.

| Flow | Winner | Host | Platform | Vault | Mod | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Heads-up challenge | 87–89% | 0 | 10% (`headsUpPlatformFeeBps`) | 1% | 2% if supplied | `distributeChallengePrizeNativeICP` |
| Room game (native) | 85–87% | 5% | 5% (`tournamentPlatformFeeBps`) | 1% | 2% if supplied | `distributeRoomChallengePrizeNativeICP`; cap at `min(balance, prizePool)` |
| Tournament (native) | 87% pool split by caller bps | 5% fixed | 5% | 1% | 2% if supplied | `hostFeeBps` ignored |
| Team tournament | 87% pool by team splits | 5% | 5% | 1% | 2% if supplied | splits must total 10000 |
| Legacy tournament claim | rake via `computeSettlement` | `hostFeeBps` | `platformFeeRate` | legacy 60/25/15 | 0 | bookkeeping only |

- **Admin/service fee:** there is no admin fee leg. Admins set the rates; the
  platform fee goes to `platformFeePrincipal` (50% to the platform XFT bag when
  configured). If “service fees to admins” is a requirement, it needs a
  deliberate, bounded payee — not a caller-supplied address.
- **Room hosts:** 5% on the native path, but the game’s own payout request has
  no fee fields and the room’s recorded bookkeeping uses 2%. Expect mismatches.
- **Tournament hosts:** 5% regardless of the host’s configured `hostFeeBps`.
- **CPU win:** no report, no claim, escrow stranded (game side).
- **Idempotency/refunds:** `isPayoutDone`/`markPayoutDone`, the betable gate,
  winner self-claim and refunds are solid and should be preserved.

---

## 10. Readiness

| Mode | Status | Blockers |
| --- | --- | --- |
| Free CPU play (current `/arcade/puzzle-poker`) | **Fine** | None; no money |
| Room table, 1 human + CPUs, paid | **Not safe** | No authoritative game server; the host is still the reducer |
| Room table, 2–9 humans | **Not built** | No sync; views/offers exist but need a server to hold the deck |
| Heads-up challenge | **Not built** | No challenge adapter; game referee missing (score auth fixed) |
| Bracket | **Not built** | No bracket adapter; legacy bracket unsafe |
| Sit-and-go (3–9) | **Not built** | No adapter; host-supplied winners, no finishing order |

---

## 11. Before enabling any buy-in

**Game engine**

1. Generate the seed on the canister (per hand) from `raw_rand` + player
   entropy; commit before dealing; reveal at hand end; deterministic unbiased
   shuffle; clients verify.
2. Validate every `PICK` against a server-held rail offer, timer and puzzle
   answer; put the proof in the transcript.
3. Never expose the deck or other seats' hole cards; implement per-player views
   (finish the `view.ts` the handoff describes) or run the reducer server-side.
4. ~~Drop `HYDRATE` from any network path; restrict the parent `postMessage`
   origin instead of `"*"`.~~ **Done** for the game build (`allowHydrate`,
   origin-scoped messages).
5. Add a transcript verifier (replay from seed + actions, including picks).
6. Enforce turn clocks on the authoritative side.

**Platform**

7. ~~`msg.caller` on `submitScoreEx`, `confirmScore`, `disputeChallenge`,
   `recordRoomChallengeWinner`, `startRoomChallenge`, `createRoomChallenge`~~
   **Done**, with forged-caller checks on a local replica. `joinRoom` /
   `joinRoomChallenge` still take display addresses but paid seats require the
   caller's own funding.
8. ~~Per-seat room funding (amount == entryFee, funded caller required)~~
   **Done**. Per-table escrow subaccounts are still advisable for isolation.
9. ~~Sit-and-go finishing order on-chain~~ **Done (host-authored)** via
   `recordTournamentFinishingOrder`; distribution reads it. A *verified* order
   still needs the game referee.
10. One fee policy: make the native path honour `hostFeeBps` (or remove it),
    retire the legacy bookkeeping, and define any admin fee explicitly.
11. Handle CPU wins and aborts (refund/rollover) instead of stranding escrow.

**Integration**

12. Recover and commit the integration files from the paused agent, pin the
    game commit, and wire `/arcade/puzzle-poker` as a *free* table until the
    referee exists. Host-mode offers/views are done; the authoritative server
    is still the missing piece.

---

## 12. What to verify in the integration PR

- A pick outside the rail window, early, or with a wrong puzzle is rejected —
  not just replayed.
- A seed chosen by a player cannot be used; the commitment/reveal verifies.
- No API returns another seat's hole cards or the deck; test as each seat.
- `HYDRATE`/actions from non-authoritative sources are rejected.
- Forged callers cannot submit, confirm, dispute, record, join, start or claim.
- Winner list for a sit-and-go comes from recorded finishing order; bps sum and
  participants are enforced.
- Payout preview equals the actual transfer for challenge, room, bracket and
  sit-and-go; host cut matches `hostFeeBps`; platform/vault/mod recipients are
  fixed.
- CPU wins, disconnects, timeouts, cancellation and refunds are exercised;
  match state and payout markers survive an upgrade.

---

*This review is code-grounded but not a certification. The game archive is not
the game repo's HEAD (no emotes/chat), the platform integration is absent, and
the two-browser wagering flow has not been run.*

---

## 13. Deploy notes — not deployed

This commit contains the hardening and the rebuilt cabinet, but nothing has been
sent to mainnet. Before upgrading `gh_backend`:

- **Smoke-test the live flows after the upgrade:** create/join a free CBL or
  Puzzle challenge, submit/confirm as each participant, start/report a room
  table, and run one tournament payout as the host.
- **Open paid room tables created before this change** have no
  `rchal-funded` record and no `__table_creator__` seat. Their host may not be
  able to start or report unless they are the room creator or admin; close or
  refund them before the upgrade.
- **Legacy challenges and tournaments with username-only creators** (no recorded
  principal) will reject participant score calls and host-only payouts. Handle
  them with an admin, or add a migration that backfills the principal.
- **Room settlement is optimistic:** seated players can confirm the recorded
  winner (fast path) or dispute it within `roomResultWindowNs` (default 1 h,
  admin-adjustable). Without a dispute, the winner can claim after the window,
  so a player who leaves does not freeze the pot. A dispute moves the table to
  status 5 and requires `adminResolveRoomChallenge`. The group hub has both
  "Confirm result" and "Dispute result" actions.
- **Tournament order:** the host can call `recordTournamentFinishingOrder`
  before distributing (the distribution also records a host-supplied order on
  the fly). Re-recording is allowed until the payout marker is set.
- **Migration setters** `adminSetChallengeSeatPrincipal`,
  `adminSetRoomTableCreator` and `adminSetTournamentHost` can backfill legacy
  records before retrying a payout.
- **The tournament host-only payout** matches the claim panel's "only the host
  can run claim" copy, but a winner can no longer trigger the native transfer
  themselves; confirm the host UX before enabling more tournaments.
- The game build (`public/puzzle-poker`) is committed; `/arcade/puzzle-poker`
  still needs the normal assets deploy to go live.


---

## 14. Trust model: CBL vs Puzzle Hold'em

**CBL.** The Node court service (`integrations/cbl/server/service.cjs`) is the
authority: clients send inputs, the server steps the 30 Hz simulation, computes
the score and serves it at `GET /result`. The cabinet checks the result belongs
to the attempt it launched (`verifyCblChallengeRun`), then submits it on-chain
with `submitScoreEx`; the opponent confirms, or a monitor reports. The canister
does **not** verify the court payload — the trust anchor is the court service
plus the second player's confirmation. The court also resolves forfeits (an
absent player cannot stall the match). The court service is not currently
hosted, which is why paid CBL is paused.

**Puzzle Hold'em today.** There is no equivalent server. The host browser is the
reducer, which is why a host-reported winner cannot be trusted on its own. The
all-confirm rule was a workaround; the optimistic dispute window keeps the
safety property while allowing an absent player to forfeit by silence.

**What on-chain hosting does and does not fix.** Hosting the built game on an
ICP asset canister only makes the *files* immutable and authenticated; the
JavaScript still runs on the player's device, so a modified client can change
timers, reveal cards or dispatch arbitrary actions. To make score/timer hacking
hard, the **rules** must run in a canister: update-call actions, canister
timestamps for turn clocks, `raw_rand` for the deck, `msg.caller` for seat
identity, and per-caller views. That is practical for turn-based poker (one
update call per action), not for a 30 Hz game like CBL. Even then, collusion and
multi-accounting remain policy problems, not code problems.
