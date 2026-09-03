# Fix tranche 1 — payout authorization hardening (canister only)

**Status:** implemented + `dfx build gh_backend` clean (compiles)
**File:** `canisters/backend/main.mo`
**Audit basis:** `notes/design/audit-payouts-progression-betable-sync.md` (§1 Critical, §2/§4/§5 partial, §7.5)

## Problem fixed

The three native ICP distribution wrappers were drainable by any caller: they
authenticated via caller-supplied winner/host **principals** and skipped every
check when the caller named themselves (`main.mo:2105-2315` pre-fix). Stored
addresses on this canister are display identifiers (usernames), not principals,
so validation is now bound to **principals captured from `msg.caller`** when a
user creates / joins / funds an entity — never to client-supplied strings.

## Changes

1. **New principal registries** (transient; keyed by entity):
   - `escrowFunders` — who paid native ICP entry into `chal:`/`tour:`/`room:` escrow (recorded in the three `debit*EntryFeeNativeICP` on ledger `#Ok`).
   - `tournamentJoinedPrincipals` — who joined a tournament (recorded in `joinTournament`, msg.caller).
   - `challengeCreatorPrincipal` / `challengeOpponentPrincipal` — heads-up seats (recorded in `createChallengeEx` / `joinChallengeEx`, msg.caller).
   - `roomCreatorPrincipal` — room host (recorded in `createRoom`, msg.caller).
   - `roomSeatPrincipals` — room-challenge seat → principal (recorded in `joinRoomChallenge`, msg.caller).
2. **`distributeChallengePrizeNativeICP`** now requires: challenge settled (`status==4` + `scoreIsFinal`), `requireBetableSettled`, the winner = the higher-score side (player1 = creator, player2 = opponent; ties pay nothing), `winnerPrincipal` == that side's recorded principal (legacy fallback: winning-side address is principal-shaped), and `caller == winnerPrincipal` (self-claim) or admin.
3. **`distributeTournamentPrizesNativeICP`** now requires: tournament status 2/3, `requireBetableSettled`, caller = recorded host principal / a joined-or-funded player / admin (legacy: creator text match), every winner ∈ joined/funders (admin exempt), Σ winner bps ≤ 10000. Host cut is paid to the **recorded creator principal** (legacy falls back to the supplied `hostPrincipal`) so the FE username→winner fallback can no longer divert the host cut.
4. **`distributeRoomChallengePrizeNativeICP`** now requires: challenge belongs to the room, room game settled (`status==3`, winner recorded), `winnerPrincipal` == the recorded principal of the winning seat (legacy fallback: funder + self-claim), caller == winnerPrincipal or admin. Host cut goes to the recorded room creator principal. Payout is **capped at the table's booked pot** (`chal.prizePool`) so other tables sharing the room escrow are not swept.
5. **Legacy `transferChallengePrizeICP/ICRC` and `transferTournamentPrizeICP/ICRC`** (public, unauthenticated, wrong destination account, unused by this FE) are now admin-only with a DEPRECATED marker — prefer the `distribute*` path.
6. **`markBetableSettled`** is now `shared({caller})` and requires the recorded creator principal (challenge: creator **or** opponent) or admin; legacy entities keep the text fallback.
7. **`createTournamentBetableMarket`** (the betable market-open entry) now requires the recorded host principal when present (legacy: creator text); it links via a new caller-agnostic internal writer (`setTournamentBetableInternal`), avoiding self-call `caller` ambiguity. `createChallengeBetableMarket` keeps its participant-text gate (creator/opponent of the match).
8. **Tournament deadline units fixed** (`createTournamentEx`): `+86400*7` / `+86400*30` seconds were added to a nanosecond clock (deadline ≈ now+2.6 ms for unscheduled tournaments). Now uses ns (`+604_800_000_000_000` / `+2_592_000_000_000_000`).
9. **Room settle trap fixed** (`recordRoomChallengeWinner`): loser net-earnings `0 − entryFee` Nat underflow trapped every paid table; now clamped to 0.
10. **`joinRoomChallenge`** now enforces the `maxPlayers` seat cap (was unbounded on-chain).

## Behavior notes / remaining tranches

- Payout validation relies on the new registries, which only fill **after this deploy**. Entities created/joined/funded before the upgrade fall back to: admin-mediated payouts (tournaments/rooms/challenges whose stored addresses are usernames) or principal-shaped address matches. In-progress legacy pots with username participants need admin payout or re-registration.
- The record-only claim functions (`claimChallenge`, `claimTournament`, `claimTournamentTeam`) still accept caller-supplied `winner`/`pot` and set state/status; they move no ICP and are now decoupled from the (hardened) money movers. Aligning them + adding real refunds + dispute payouts is Tranche 2.
- Rooms still share one escrow subaccount per room; the booked-pot cap prevents cross-table sweeps but the ideal is per-challenge subaccounts (Tranche 2).
- Score entry (`submitScoreEx`/`confirmScore`) still trusts caller-supplied reporter/confirmer strings; binding to seat principals + capturing monitor principals is Tranche 2 (needs FE flow confirmation for monitors).
- Team-entry tournament payouts are not wired by the FE (no `distribute` call in the team claim flow) — Tranche 2/3 feature work.
- All new registries are `transient` like the rest of the canister state; stable-storage migration of money-critical maps is a separate task (audit §6).
