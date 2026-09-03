# Fix tranche 4 — betable sync hardening (gamerholic + betable)

**Status:** implemented · `dfx build gh_backend` clean · FE `tsc --noEmit` clean ·
betable TS clean on changed files · betable `market_resolution` build blocked only by
pre-existing stale local declarations (no new errors from the changed block)
**Branches:** gamerholic `fix/canister-payout-hardening` (this repo) · betable repo working tree
**Audit basis:** `notes/design/audit-payouts-progression-betable-sync.md` §7

## gamerholic changes

1. **Market creation now uses `market_factory.create_esports_market` (creator = host).**
   - `canisters/backend/main.mo` `BetableMarketFactory` type gains
     `create_esports_market(host, …, fixed_split_recipient, fixed_split_subaccount)`.
   - `createTournamentBetableMarket` / `createChallengeBetableMarket` call it with
     `hostP` (the host's Betable primary) as **market.creator** — so creator fees and
     early `stop_bets` rights belong to the host, not to the gh_backend canister — while
     the fixed split recipient stays gh_backend + the tournament/match escrow subaccount.
     (The old `create_market` path set `creator = gh_backend` and is rejected by current
     betable for `external_outcomes && split_with_winner`.)
   - `createChallengeBetableMarket` is now `shared({caller})` and checks the caller is
     the recorded creator/opponent principal (or admin).
2. **FE never treats a status-only resolution as "settled".**
   - `src/lib/ic/betable-service.ts` `settleEsportsMarket` returns `ok:false` when the
     betable route answers via the factory-status-only fallback
     (`via === 'factory.esports_resolve_multi'`), so tournament/challenge claim flows
     stay gated.
   - `src/lib/ic/challenge-service.ts` `confirmScore` only calls
     `markBetableSettled(...true)` when the market was really settled through resolution
     (it was previously unlocked unconditionally even when the settle failed).

## betable changes (sibling repo, working tree)

3. **`src/app/api/esports/settle/route.ts`** — removed the factory-status-only fallback
   that reported `success:true` while traders/escrow were unpaid; a non-resolution settle
   now returns 502 so gamerholic never unlocks its pot on an unsettled market.
4. **`src/canisters/market_resolution/main.mo` `settle_esports`** — only falls back to a
   factory `#resolved` status when the trading book is empty
   (`MarketTrading.has_market_bets` is false); if trading settlement genuinely failed
   with volume on the book, the market is left unresolved and `success=false` is returned.
5. **`src/lib/icp-server.ts`** — optional server identity: when
   `ICP_SERVER_PRIVATE_KEY_HEX` (64 hex chars, Ed25519 seed) is set, route calls sign as
   that principal (`getServerIdentity`, attached in `createAgentForHost`); add
   `getServerAgentPrincipalText()` for registration/logging. The principal must be
   registered on betable via `market_factory.add_esports_operator` (or admin) or esports
   route mutations still fail on-chain.

## Deployment / ops steps that still require on-chain action

- Register the server agent principal as an esports operator on `market_factory`
  (`list_esports_operators` to confirm; `add_esports_operator(<principal>)` by an admin).
- Set `ICP_SERVER_PRIVATE_KEY_HEX` on the betable host; keep it out of the repo.
- Re-deploy `market_resolution` after the source change (repo build currently blocked by
  stale local generated declarations — refresh with a clean `dfx build`/deploy in the
  betable project before shipping).
- **On-chain resolution proof implemented:** `markBetableSettled(...true)` now calls the
  betable factory’s new update accessor `esports_market_resolved(marketId)` and only sets
  the claim-gate flag when the market is actually `#resolved` on-chain (a host flag alone
  can no longer unlock a prize pot). The market_factory method was added on the betable
  side; cross-canister calls cannot use the factory’s `get_market` query, which is why an
  update accessor was required. If the factory is unreachable the gate stays closed.
  Betable canister redeploys are required for both `market_resolution` and
  `market_factory` (repo-local `dfx build` in this environment is blocked by stale
  generated declarations unrelated to these edits — refresh before shipping).
