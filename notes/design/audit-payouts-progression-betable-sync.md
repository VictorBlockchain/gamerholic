# Audit — heads-up / tournament / room payouts, progression & betable sync

**Type:** read-only code audit (no files modified by the audit itself)
**Scope:** `canisters/backend/main.mo` (9,473 lines, full-file ×4 reviewers + lead line-reads of every money path), `gh_media`, FE wiring under `src/lib/ic/*` + claim panels, and the sibling `../betable` repo: `src/canisters/market_factory/main.mo`, `market_resolution/main.mo`, `market_trading/main.mo`, `src/app/api/esports/{outcomes,settle}/route.ts`, `src/lib/icp-server.ts`.
**Design notes cross-checked:** `notes/design/betable-integration.md`, `platform-fees-and-dexsta-bag.md`, `canister-review.md`, `concept.md`, `icrc1-transfers-and-errors.md`.

Line refs: `main.mo:NNN` = this repo's `canisters/backend/main.mo`; `factory:NNN` / `res:NNN` / `trading:NNN` = betable canisters; `route.ts:NNN` = betable esports API route; service files are named inline.

---

## TL;DR

The per-engine payout *arithmetic* is internally consistent, but the canister has **critical authorization gaps on the functions that actually move ICP**, every cancel/refund path is **bookkeeping-only** (funds stranded), the tournament lifecycle has a **seconds-vs-nanoseconds deadline bug** that makes most tournaments effectively un-joinable/un-advancable, and the **gamerholic↔betable sync** has contract-level breaks (market-create guard conflict, market creator = gh_backend instead of host, status-only "settlement" treated as resolved, anonymous betable server agent, host-settled flag with no on-chain resolution proof). None of these are caught by the FE; funded escrows should be considered at risk until the payout auth is fixed on-chain.

---

## 1. CRITICAL — ICP-moving payout functions are drainable by any caller

All three native distribution wrappers authenticate with **caller-supplied principals** and skip every check when the caller names themselves:

- `main.mo:2105-2171` `distributeChallengePrizeNativeICP(challengeId, winnerPrincipal, moderator)` — auth at 2110–2143 runs only `if (caller != winnerPrincipal)`. Naming yourself as `winnerPrincipal` bypasses status / participant / funding / betable gates; winner never validated vs players or score.
- `main.mo:2174-2262` `distributeTournamentPrizesNativeICP(tournamentId, winners, hostPrincipal, moderator)` — same pattern (2180–2193); passing yourself as `hostPrincipal` skips even existence/status checks. `winners`, each `pctBps`, and `hostPrincipal` are unvalidated (no participant/winner check, no Σ bps ≤ 10000 check).
- `main.mo:2265-2315` `distributeRoomChallengePrizeNativeICP(roomId, challengeId, winnerPrincipal, hostPrincipal, moderator)` — same (2272–2287).

They read the live escrow balance (2153–2158, 2203–2208, 2297–2302) and pay via `payUserPlaySub` (1863–1886). Entities are enumerable via public `listChallenges`/`listTournaments`/`listRooms`. Any principal can drain any funded challenge (~89% after 10% platform + 1% vault), tournament (~94% as self-host + self-winner), or room escrow. The only guard, `nativePayoutDone` (2146/2196/2290), stops a second fire, not the first — and it is `transient` (§6).

Legacy twins are equally open: `transferChallengePrizeICP/ICRC` (main.mo:5220–5251, 5253–5316) and `transferTournamentPrizeICP/ICRC` (5955–6051) are public, unauthenticated, ungated (no status/betable/claimed check), trust caller `winner`/`amount`, ignore the ledger result (return `true` even on error — 5247, 5982, 6041), and `*PrizeICP` pays `principalToAccountIdentifier` (5343–5354), which is **not** a real ICP account-id (no crc32+sha224) → unrecoverable destination. `claimArcadeWinningsNativeICP` (2318–2340) lets the first caller withdraw the whole shared `arcade:<gameId>` escrow (no per-caller credit).

Fix: `shared({caller})` everywhere; bind winner/host to recorded on-chain winner/participants/host; require settled status + both seats funded + `requireBetableSettled`; pay only the recorded winner; delete or gate legacy `transfer*`.

## 2. HIGH — refunds/cancels never move funds; status codes overloaded

`contractBalance` is initialized 0 (main.mo:4215) and never incremented → every "refund" logs `#Withdrawal` of 0 and transfers nothing:

- `cancelTournament` (4088–4090): no auth, no status gate; no refund; no betable market stop.
- `cancelTournamentByMod` (4091–4153): no moderator/auth check; computes `totalRefunded` but executes no ledger refund.
- `cancelChallenge` (7122–7153), `acceptMutualCancel` (7193–7220; refund logged to accepter only), `disputeMutualCancel` (7223–7244): status changes + zero-value logs only.
- `autoResolveExpiredChallenge` (4308–4337) sets status 4 = "cancelled" (4320) — the **same** code as "confirmed/settled" (4495) → an expired/cancelled match is then legacy-claimable (4566) and natively drainable (§1).
- `claimChallenge` (4562–4626) marks "claimed" by setting **status 5 = "disputed"** (4622), which re-enables the native payout's 4/5 branch (2119, 2132).
- `finalizeDispute` (7331–7442) only writes penalties; never pays/refunds → dispute is cosmetic.

## 3. HIGH — two payout engines with different fee math, both reachable

- Native engine (`splitBps` 1979–1999 + `distribute*`) — host **hard-coded 500 bps (5%)**, ignoring host-chosen `t.hostFeeBps` (0–1000, stored 3745/4082); platform knob; vault 100; mod 200; winner = remainder; applied to the **full escrow balance** (2216–2220). FE/UI and `previewTeamTournamentClaim` describe "host fee first, platform rake on remainder" (claim-payout-panel.tsx:359–378) — the money engine does not do that.
- Legacy engine (`claimTournament` 5570–5656, `claimTournamentTeam` 5702–5790) honors `t.hostFeeBps` and rakes the remainder (record-only). Rake booked as 60% cycles/25% treasury/15% platform (4505–4517) — no longer in docs; double-counts in treasury balances (5614–5615 + 5587–5607). `claimTournament` is **repeatable** (no `claimed` re-check, unlike team path 5714–5717), trusts caller `pot`, accepts arbitrary `winner`, allows status 2 (in-progress).
- Team money never reads `teamWinSplits`: the payer takes caller-supplied principals. `claimTournamentTeam` also never checks the team entered the tournament (`teamTournaments` only populated at createTeam 6864) nor `team.isActive`, so any team can claim/lock any team-entry tournament (front-run real winner via `settlementsT.claimed` 5785).
- Team split bookkeeping bugs: duplicate pending invites double-processed in one accept (6921–6994) and unreserved pending offers (6899) can push splits >10000 and permanently block `claimTournamentTeam` (5724).

## 4. HIGH — tournament lifecycle: units bug + unauthenticated bracket mutation

- **Deadline units bug** main.mo:3730: `deadline = scheduledAt + 86400*7` (or `now + 86400*30`) adds **seconds** to a nanosecond clock (compare ns usage at 3771, 4216, 4439). Unscheduled tournaments (scheduledAt=0, incl. default `createTournament` 3706; FE may create without date — host-create-view.tsx:347–400) → deadline ≈ now+2.6 ms: `joinTournament` (4050) and `advanceTournament` (6161) reject almost immediately. Scheduled ones close registration/advancement ~0.6 ms after start.
- `advanceTournament` (6148–6258): public, no caller auth; caller-supplied `winners` unvalidated (membership/duplicates/settled child matches); `winners.size()==1` force-completes (6195) even mid-bracket.
- Byes never work: `startTournament` pads to power-of-two (6092–6112) but `createInitialPairings` (6125–6146) pairs the **unpadded** participant array — odd fields lose a player; `tournamentRounds` shape inconsistent (initial round per-match `[[c1],[c2]]` 6138 vs later rounds flat 6239–6240); `generateTournamentBracket` seed order (833–921) ignored by actual pairings; `tournamentBracketProgression` cleared to `[]` (6113) and never used by advance.
- `isFFA` stored but never consulted — FFA "tournaments" run through the 1v1 bracket funcs.

## 5. HIGH — rooms: paid-table settle traps; shared escrow across challenges

- **Nat underflow trap** main.mo:6680: `netEarnings = playerEarnings - entryFeePerPlayer` → `0 - entryFee` for every loser when `entryFee > 0` → `recordRoomChallengeWinner` (6577) **reverts for every paid table**; legit settle can never reach status 3 (funds locked or only reachable via §1 drain).
- Fee mismatch: record-time fees (6602–6609) host 200 bps / treasury 100 / winner 92% with hard-coded labels "4%/2%/1%/93%" (6623/6634/6656) vs actual payer `distributeEscrowNative` (host 500 / platform knob / vault 100). Stored `RoomChallengeInfo` fee fields (1187–1191) never match real transfers.
- Shared room escrow: all buy-ins → `subaccountForRoom(roomId)` (1818); payer sweeps the whole room balance for one challenge (2297–2302); `nativePayoutDone` keyed per challenge (2289) → concurrent/recreated challenges cross-subsidize or strand each other.
- `joinRoomChallenge` (6518–6551) never enforces `maxPlayers`; seats decoupled from who paid (public debit 1815–1850 records nothing per player/challenge).

## 6. HIGH/systemic — money-critical state is `transient` (wiped on upgrade)

`tournaments`, `challenges`, `rooms`, `teamWinSplits`, `tournamentRounds/Winners`, `settlementsT/Ch`, `nativePayoutDone`, `betableSettledByEntity`, fee knobs (`headsUpPlatformFeeBps`, `tournamentPlatformFeeBps`, `arcadePlatformFeeBps`, `platformFeeRate`), `challengeFunding`, `tournamentPayments` are all `transient` (decls 1231–1310, 1860, 5357–5508) inside a `persistent actor`, while escrow funds live on the ledger and survive upgrades. Post-upgrade: payout guards vanish (double-pay on still-funded escrows), fee policy silently resets to defaults, settled flags reset, bracket/participant state disappears with no refund path. Already flagged in canister-review.md §1 — now critical because of §1.

## 7. Betable sync

**Verified correct:** escrow subaccount derivation matches byte-for-byte across repos (utf8-pad-to-32; main.mo:1566–1581 ↔ trading:1154–1163, 4541–4551); gh_backend default factory `n5nod-dqaaa-aaaau-ag5ba-cai` (main.mo:3828) == betable mainnet `market_factory`; trading-side split honors `fixed_split_recipient` + subaccount (res:1279–1294 → trading 4488–4551) so when settlement genuinely runs the escrow receives the creator-fee share (1% of volume × split%, default 100%).

Findings:
1. **[High] Create-contract conflict.** gh_backend always creates via `create_market` with `external_outcomes=true` **and** `split_with_winner=true` (main.mo:3911–3913; FE default split 100, tournament-service.ts:546–553). Betable's `create_market` **throws** on that combination — "Split with winner does not allow external/non-user outcomes" — and for multi+split requires member `username|principal` outcomes (factory:402–432). The partner entry `create_esports_market` (factory:615–703, `creator = host`) has no such guard but is referenced nowhere in gh_backend's actor type (main.mo:3803–3825) or the FE IDL. Repo sources and deployment must be reconciled.
2. **[High] Creator = gh_backend, not host.** market.creator = `msg.caller` = gh_backend (factory:356/570): 1% creator-fee remainder routes to the Esports category owner or market.creator (trading:4650–4680), not the host; host cannot `stop_bets` early (creator gate factory:1291 — FE signs the host identity, factory:1286–1304); design doc promises creator=host & fee→host (betable-integration.md:9).
3. **[High] "Settled" ≠ paid.** Settle route treats the factory-status-only fallback as success (`esports_stop_bets` + `esports_resolve_multi`, route.ts:168–189 — its own message admits trading settlement didn't run), and `settle_esports` falls back to `esports_resolve_multi` when trading returns null (res:1584–1586). gh's claim gate reads only factory `#resolved` (claim-payout-panel.tsx:75–76/152; betable-service.ts:133–135) → gamerholic pays its pot while betable traders stay unpaid and the creator-fee escrow top-up (trading:4541–4551) never runs.
4. **[High] Server agent is anonymous.** Plain `HttpAgent` with no identity (icp-server.ts:72–90). Every route mutation — `settle_esports` (auth admin|creator|operator, res:1554–1562), `link_esports_market`/`esports_add_outcome_ex`/`esports_remove_outcome`/`esports_resolve_multi` (factory:1331–1335), early `stop_bets` — fails on-chain as configured; `add_esports_operator` rejects anonymous (factory:1308–1314).
5. **[High] Claim gate is a host-controlled flag, no proof.** `markBetableSettled` (5522–5542), `setTournamentBetable` (3763–3783), claim funcs are `public func` (no `msg.caller`); auth = caller-supplied `who` string (3767/5526/5535). Anyone reading public tournament/challenge info can set the settled flag and unlock claims with zero on-chain proof of resolution (comment main.mo:5520–5521 concedes FE-enforced).
6. **[High] Challenge gate opens even when settle fails.** `confirmScore` settles best-effort then **unconditionally** marks settled (challenge-service.ts:515–523); the official monitor/auto-settle path (`submitScoreEx` 4466–4483) never triggers a betable settle; `claimChallengePrize` (no settle) has no UI caller.
7. **[Med] Outcome indices unstable.** `esports_add_outcome_ex` rewrites `market.outcomes` to compacted active labels (factory:1453–1459); `esports_remove_outcome` leaves `market.outcomes` stale (1465–1488); `esports_outcome_index` counts only active (1490–1505). Open bets pin an index at trade time; add-after-withdraw renumbers the public list → resolution can pay the wrong book. `[Withdrawn]` prefix stripping (route.ts:108) matches nothing written anywhere — dead logic that can hit a stale/withdrawn label.
8. **[Med] Identity mismatch on settle.** Outcomes seeded/added with betable principals, GH usernames, or `seed-N-…` strings (tournament-detail-view.tsx:238–245; challenge-detail-view.tsx:567–577; challenge-service.ts:744–754) while settle passes GH usernames/`winningTeamId` (tournament-service.ts:382–425; challenge-service.ts:508–513) → index/label miss → `Unknown winning_source_id` or wrong match.
9. **[Med/Low] Config gaps.** Neither `.env.production` nor `.env.local` sets `NEXT_PUBLIC_BETABLE_MARKET_FACTORY_ID` / `NEXT_PUBLIC_BETABLE_APP_URL` / `GAMERHOLIC_API_SECRET` → stock prod build has `BETABLE_FACTORY_ID=""` (betable-service.ts:25–28) → betable UI paths fall back to synthetic `${id}-market` links that can never reach `#resolved` (claims blocked); betable routes 503 without secret in prod.

## 8. Verified as correct (bounds the fix list)

- Native engine split math matches the published bps table (HU platform 10%, tournament/room 5%, mod 2%, vault 1%) — modulo the host-fee divergence (§3).
- `payPlatform` bag split 50/50 when `platformXftId > 0`, full-to-wallet otherwise, amount-too-small fallback (main.mo:1916–1949).
- Entry debit balance guards reserve ledger fees (1744/1790/1828; arcade 3×-fee reserve 2485–2487); native ICRC-1 `TransferError` typing matches the ledger (1470–1504).
- Per-leg net-of-fee handling in `payUserPlaySub`/`transferIcpFromSub` (1872–1878, 1899).
- Team split sum==10000 + roster checks at claim (5724) and `setTeamWinSplits` (7015) — record engine only.
- Betable fixed-split escrow top-up and byte-for-byte subaccount match (§7); betable close/stop/resolve status transitions (factory:1042–1241).

## 9. Recommended priority

1. Gate the three `distribute*NativeICP` + legacy `transfer*Prize*` on `shared({caller})` with winner/host bound to on-chain state + status + `requireBetableSettled` (§1, §3, §7.5). Treat funded escrows as at risk until deployed.
2. Real refund legs for cancel/expire/dispute; distinct status codes (§2); fix the room trap at 6680 and per-challenge room escrows (§5).
3. Fix deadline units; validate `advanceTournament` winners/byes (§4).
4. Persist money-critical maps across upgrades (§6).
5. Reconcile market creation with betable (`create_esports_market`, creator=host); make settle success mean trading settlement ran; run the server with a registered esports operator; add on-chain resolution proof to `markBetableSettled` (§7).

## 10. Requires on-chain verification (not provable from repo source)

- Deployed `market_factory` at `n5nod-dqaaa-aaaau-ag5ba-cai`: does the external+split guard (factory:402–407) exist there? Is gh_backend `u2in7-tiaaa-aaaab-qc2jq-cai` registered as esports operator?
- Does the betable Next server run with a keyed (non-anonymous) identity; is `market_resolution` an `app_config` settlement caller?
- Are betable env vars injected at prod build time (none in repo env files)?
- Live-data severity of the never-incremented `totalPrizePool` field (main.mo:3744).
