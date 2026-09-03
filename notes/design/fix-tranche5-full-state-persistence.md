# Fix tranche 5 — full entity-state persistence (upgrade-safe canister state)

**Status:** implemented · `dfx build gh_backend` clean · FE unchanged (no interface change)
**Branch:** `fix/canister-payout-hardening`
**Audit basis:** `notes/design/audit-payouts-progression-betable-sync.md` §6 and
`fix-tranche3-stable-money-state.md` follow-up (the large entity maps were still transient)

## Empirical result that unlocked this

On a local `dfx` replica (scratch `persistent actor` with a non-transient counter, a
transient HashMap, and custom `system func preupgrade/postupgrade`):
- non-transient `var`s are auto-saved **and** custom upgrade hooks run — the journal
  markers `pre:12` / `post2-run:1` appeared while `counter` stayed `12` after a real
  code-change upgrade;
- `transient` HashMaps are reset (key lookup → `null`) — exactly the wipe we need to fix.

So a `persistent actor` can safely use `preupgrade` → stable-array snapshots +
`postupgrade` → HashMap rebuilds, beside the auto-saved scalars/lists from Tranche 3.

## What changed (`canisters/backend/main.mo`)

- Added 50 stable mirrors (`var st_* : [(K, V)] = []` — auto-stable) + 1 buffer mirror for
  the transient state, and `system func preupgrade` (snapshot `Iter.toArray(entries())` /
  `Buffer.toArray`) + `system func postupgrade` (rebuild `HashMap.HashMap<K,V>(…)` and
  `Buffer.fromArray`). Mirrors are populated/restored in the same order, so nothing is
  lost between upgrades.
- Covered maps now survive upgrades: games registry & rules/moderation, gamers/profiles,
  moderators, disputes & penalties, tournaments (+participants/actives/hosts/bracket/
  winners/child escrows/refunds/mod actions), teams (+members/win splits/invites/player
  mapping/tournaments/winning team), challenges (+participants), rooms (+challenges/
  challenge info/player stats/room lists/leaderboard), treasury transactions log,
  supported tokens, video evidences, challenge funding & tournament payment records,
  settlements, host earnings, all bracket-round/seed/position/progression state.
- Converted the affected `transient let …` declarations to `transient var` so
  `postupgrade` may reassign them (buffers and HashMap bindings).
- `betableMarketFactoryId` is now auto-stable (no longer resets the factory id on upgrade).

## Upgrade-safety guarantees

- Money paths keep their Tranche 1–3 hardening (registries + payout ledger + settled
  flags are auto-stable lists; fee policy scalars auto-stable).
- After any upgrade, records, brackets, participants, teams, disputes, gamers and the
  audit log survive, so escrow funds remain reachable through their original entities
  (no more “entity wiped → only admin can touch the pot” states).

## Residual transient state (intentionally excluded, low risk)

- `systemMetrics` / `performanceMetrics` / `systemAlerts`(+list) / `userActivityLog` /
  `systemStartTime` / challenge+room completion-time buffers — diagnostic/metrics only,
  safe to reset.
- `icrcLedgers` actor cache — rebuilt lazily from `supportedTokens`.
- device-sync maps (`devicePrimary`, `deviceAliases`, `syncCodes`, linked-Afta/Betable) —
  client-side pairing feature, out of the money path.

## Verification & deploy note

- Compile-clean with the full canister. For a production deploy, upgrade `gh_backend`
  once with this code (state survives); then verify a pre-upgrade tournament still lists
  participants and a settlement flag is unchanged.
- Local-replica semantics test artifacts live under `.auditlab/persist` (scratch dfx
  project; can be deleted — it is ignored from commits).
