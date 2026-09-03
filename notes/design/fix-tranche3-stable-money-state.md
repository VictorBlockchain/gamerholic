# Fix tranche 3 — stable (upgrade-safe) money-critical state

**Status:** implemented · `dfx build gh_backend` clean · FE `tsc --noEmit` clean
**Branch:** `fix/canister-payout-hardening`
**Audit basis:** `notes/design/audit-payouts-progression-betable-sync.md` §6 (all money-critical
state was `transient` — wiped on upgrade while escrow funds survive)

## What changed (`canisters/backend/main.mo`)

The canister is a Motoko `persistent actor`: any variable with a stable type that is NOT
marked `transient` is automatically persisted across upgrades by the runtime. This tranche
moves every **safety-critical / policy** value onto that auto-stable path — no manual
pre/post-upgrade hooks (their interplay with persistent-actor auto-save is ambiguous), no
`stable region` plumbing. Access is via small helper functions over list-backed state.

1. **Fee/policy scalars now auto-stable** (were `transient`, silently resetting to defaults
   after every upgrade): `platformFeeRate`, `headsUpPlatformFeeBps`,
   `tournamentPlatformFeeBps`, `arcadePlatformFeeBps`, `arcadeSubmitFeeE8s`,
   `minimumEntryFee`, `feeRecipient`, `settlementIdCounter`.
2. **Payout/refund idempotency ledger** (`nativePayoutDone`) is now an auto-stable
   `[(Text, Bool)]` with `isPayoutDone(key)` / `markPayoutDone(key)` helpers. A pot paid
   (or refunded) before an upgrade can never be paid again after it. All call sites
   (challenge / tournament solo / tournament team / room distribute, both refund paths,
   dispute finalize) migrated.
3. **Betable claim-gate flags** (`betableSettledByEntity`) are now an auto-stable
   `[(Text, Bool)]` with `betableSettledGet/Put/Delete` helpers. Resolved-market flags and
   "open market" blocks survive upgrades.
4. **Payout-authorization registries** are now auto-stable list-backed (access via helpers;
   previously transient HashMaps whose loss broke winner validation / refunds / host payees
   after any upgrade):
   - `escrowFundersList` (escrow funders) — `escrowFundersOf/Set`, `addUniquePrincipal`,
     `hasPrincipalIn`
   - `tournamentJoinedList` (tournament joiners) — `joinersOf/Set`, `addUniqueJoined`,
     `hasJoined`
   - `tournamentCreatorList`, `challengeCreatorList`, `challengeOpponentList`,
     `roomCreatorList` (single seat/host principals) — `tourCreatorGet/Put`,
     `challengeCreatorGet/Put`, `challengeOpponentGet/Put`, `roomCreatorGet/Put`
   - `roomSeatList` (room table seats) — `seatsOf/Set`, `recordRoomSeat`,
     `roomSeatPrincipal`
   - `teamMemberList` (team member principals) — `teamMembersOf/Set`, `teamMemberPut`,
     `teamMemberPrincipalOf`

## Trade-offs / scope notes

- **Large entity maps remain `transient`** (challenges, tournaments, rooms, brackets,
  stats, teams/roster bodies, chat, alerts, etc.). Their loss after an upgrade is an
  *availability* problem (records/participants disappear; escrows of wiped entities are
  only reachable by admin ops), not a double-pay/policy-reset safety hole — which this
  tranche eliminates for the payout path. Full entity-state persistence is a larger
  follow-up (would need pre/post-upgrade snapshots of ~30 maps + buffers).
- List-backed access is O(n) per read/write; payouts, joins and refunds are low-frequency
  and the lists stay small relative to message limits. Can move to a stable trie
  implementation later if entity counts grow large.
- Legacy (pre-deploy) entities still have no records in these lists; their handling
  remains admin-mediated as before (documented in tranches 1–2 notes).
