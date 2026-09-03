# Fix tranche 2 — claim alignment, real refunds, team payouts

**Status:** implemented · `dfx build gh_backend` clean · FE `tsc --noEmit` clean
**Branch:** `fix/canister-payout-hardening`
**Audit basis:** `notes/design/audit-payouts-progression-betable-sync.md` (§2 refund fiction/status overload, §3 team/claim divergence)

## Changes (canister: `canisters/backend/main.mo`)

1. **Legacy claim functions aligned & caller-bound** (all record-only; money still moves via the hardened `distribute*` engine):
   - `claimChallenge` — `shared({caller})`; requires settled+score-final status, betable gate, single-shot (`Settlement.claimed`), winner must equal the higher-score side, caller must be that seat's recorded principal (or admin / legacy principal-shaped address), pot capped at the actual escrow balance. No longer flips status to 5 (= disputed) — the previous dual-use of status 5 is gone from the claim path.
   - `claimTournament` — `shared({caller})`; caller must be recorded host / joined player / admin (legacy creator text), single-shot, winner must be a registered participant, pot capped at escrow.
   - `claimTournamentTeam` — `shared({caller})`; caller must be recorded host or admin, winning team must exist and be **active**, splits 10000 with non-empty roster, pot capped at escrow.
2. **Refunds that actually move ICP** (previously all cancel/expire paths only logged a zero-value treasury entry):
   - `refundCancelledChallenge(id)` — real ledger legs from the challenge escrow back to the recorded funders (equal split); funder/admin auth; sets the payout-done marker so a cancelled challenge can never also be distributed as a prize.
   - `refundCancelledTournament(id)` — same for cancelled tournaments (funder | host | admin auth).
3. **Cancel/expire status & auth fixes:**
   - `autoResolveExpiredChallenge` now cancels to **status 6** (distinct from 4 = confirmed/settled) — previously an expired challenge was marked "confirmed" and became legacy-claimable.
   - `cancelTournament` is auth-bound (host principal/admin, open tournaments only) and **keeps the record at status 0** instead of deleting it — deletion previously made escrow refunds impossible.
   - `cancelTournamentByMod` admin-gated.
   - `cancelChallenge` creator-bound; `requestMutualCancel` / `withdrawMutualCancel` / `acceptMutualCancel` / `disputeMutualCancel` seat-bound (caller must be the recorded creator/opponent principal of the seat they act for).
4. **Dispute payouts unblocked:** `finalizeDispute` now mirrors the majority ruling into the challenge (winner side scores + status 4 + scoreIsFinal) so the dispute winner can claim via the normal, hardened `distributeChallengePrizeNativeICP`.
5. **Team-entry tournament payouts wired end-to-end:**
   - Member principals recorded on-chain at `createTeam` (captain) and `respondToTeamInvitation` (accept; also fixes duplicate-pending-invite double-processing which could push splits >10000 and brick claims).
   - New `distributeTournamentTeamNativeICP(tournamentId, winningTeamId, moderator?)` pays recorded host cut + platform/vault legs + each roster member's win-split from `teamWinSplits`, gated like solo payouts (host/admin, betable-settled, not already paid).

## Changes (FE)

- `src/lib/ic/idl.ts` — candid entries for `distributeTournamentTeamNativeICP`, `refundCancelledChallenge`, `refundCancelledTournament`.
- `src/lib/ic/settlement-service.ts` — `distributeTournamentTeamPrize(...)` wrapper.
- `src/lib/ic/tournament-service.ts` — `claimTournamentTeam` now triggers the native team distribution after the on-chain claim (best-effort, like solo).

## Behavior notes / remaining

- Refunds are equal-split across **recorded funders** (native ICP debits). Legacy entities without recorded funders need admin manual handling; WICP-funded pots are not covered (legacy path).
- Pre-deploy teams whose members never accepted invites after this deploy have no member principal record — team payouts for them require the admin path (`distributeTournamentPrizesNativeICP` with explicit winners) until members re-record.
- The record engine vs native engine fee-model divergence (fixed 5% host vs host-chosen `hostFeeBps`, rake-on-remainder vs bps-of-full-pot) still exists between `claim*` bookkeeping and `distribute*` money; unifying it is part of a later tranche. Host cut for solo/team payouts now goes to the **recorded host principal**.
- Score entry (`submitScoreEx`/`confirmScore`) still trusts caller-supplied reporter/confirmer strings; binding to seat principals + monitor principal capture is a follow-up (needs FE confirmation of the monitor flows).
- Rooms still share one escrow subaccount per room (booked-pot cap added in tranche 1); per-challenge subaccounts remain the structural fix.
