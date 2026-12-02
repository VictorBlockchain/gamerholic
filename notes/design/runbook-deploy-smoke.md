# Runbook — deploy + smoke-test the hardened canisters

**Scope:** gamerholic `gh_backend`/`gh_assets` (branch `fix/canister-payout-hardening`) and
the betable `market_factory` / `market_resolution` / frontend changes (betable repo).
**Audit/fix docs:** `notes/design/audit-payouts-progression-betable-sync.md` and
`fix-tranche{1..5}-*.md`.
**Do this first in a staging environment, then repeat on mainnet.**

**How to deploy gamerholic to mainnet:** follow [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md).
That guide supersedes any older `dfx deploy gh_assets` or `npm run deploy:ic` step in this
runbook. Those commands rebuild `out/` from `.env.local` and can ship a site pointed at the
local replica. `npm run deploy:ic` would also try to create `mockledger` on mainnet.

---

## 0. Preconditions

- Checkout `fix/canister-payout-hardening` in gamerholic (commits `805ce49` … `c4b1ca7`).
- gamerholic canister ids (mainnet): gh_backend `u2in7-tiaaa-aaaab-qc2jq-cai`, gh_media
  `ubnr2-jqaaa-aaaab-qc2la-cai`, gh_assets `u5jll-6qaaa-aaaab-qc2ja-cai`.
- betable market_factory id: `n5nod-dqaaa-aaaau-ag5ba-cai` (both repos agree).
- Betable repo local `dfx build` previously failed on **stale generated declarations**
  (`field ... does not exist in actor`). Refresh before deploying:

  ```bash
  cd <betable>
  dfx stop 2>/dev/null; dfx start --background
  dfx deploy market_factory market_resolution market_trading user_manager category_manager app_config canister_registry --network local
  ```
  (A fresh deploy regenerates the `canister:…` interfaces. On mainnet use
  `--network ic` with your deploy identity.)

---

## 1. gamerholic canister deploy

**Superseded for assets, and for the detailed backend procedure:** use
[`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md). Do not run bare `dfx deploy --network ic`.
Upgrade `gh_backend` only when Motoko changed, after a stable-variable compatibility check,
and never with `--mode reinstall`.

```bash
cd <gamerholic>
export CI=1 TERM=xterm-256color DFX_WARNING=-mainnet_plaintext_identity
dfx identity use mainnet            # deploy identity == gh_backend controller
dfx deploy gh_backend --network ic --identity mainnet --yes
```

Expected: clean build (already verified locally: `dfx build gh_backend` → 0 errors).

### FE build env — REQUIRED or betable flows degrade

The following were **missing from repo env files** (audit finding). Bake them at build:

```bash
NEXT_PUBLIC_BETABLE_MARKET_FACTORY_ID=n5nod-dqaaa-aaaau-ag5ba-cai
NEXT_PUBLIC_BETABLE_APP_URL=https://betable.fun
# host keeps 0 of the creator fee (100% → escrow); set 0 to give host the full 1%
NEXT_PUBLIC_BETABLE_ESCROW_SPLIT_PCT=100
NEXT_PUBLIC_BETABLE_ESPORTS_CATEGORY=Esports
GAMERHOLIC_API_SECRET=<same as betable GAMERHOLIC_API_SECRET>   # server-side only, never NEXT_PUBLIC_
```

Asset upload is documented in [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md) (Path A: Linux
build + copy `out/`; Path B: `npm run build:ic` on an unloaded Mac). The install command is:

```bash
# After a verified IC out/ (no lqy7q in the JS). Do not use `dfx deploy gh_assets`.
dfx canister install gh_assets --network ic --identity mainnet --mode upgrade --no-asset-upgrade --yes
# or, when building on the Mac: npm run deploy:ic:assets
```

Note: `markBetableSettled(...true)` now requires the linked betable market to be
`#resolved` **on-chain** (calls `esports_market_resolved`); this needs the betable
`market_factory` from step 2 deployed first, and `gh_backend` needs cycles for the call.

---

## 2. Betable canister deploy (both changed canisters)

```bash
cd <betable>
# after the local refresh build above:
dfx identity use <admin/deploy>
dfx deploy market_factory  --network ic --identity <admin> --yes
dfx deploy market_resolution --network ic --identity <admin> --yes
# frontend: route + icp-server changes live in the Next app — rebuild/redeploy the host
# (betable.fun deployment of your choice) with:
#   ICP_SERVER_PRIVATE_KEY_HEX=<64 hex Ed25519 seed>     (server operator key)
#   GAMERHOLIC_API_SECRET=<same as gamerholic>
```

Verify the canisters expose the new accessor:

```bash
dfx canister call market_factory esports_market_resolved '("fake-id")' --network ic
# expect: (false)
```

---

## 3. Register the esports operator (betable server identity)

1. Create an Ed25519 keypair and print its principal (any IC tooling, e.g. `dfx identity
   new betable-server` then `dfx identity use betable-server && dfx identity get-principal`),
   or derive from the raw seed.
2. Set `ICP_SERVER_PRIVATE_KEY_HEX` on the betable host to the **same** seed so the server
   signs as that principal.
3. As a betable admin register it:

```bash
dfx identity use <betable-admin>
dfx canister call market_factory add_esports_operator '(principal "<server-principal>")' --network ic
dfx canister call market_factory list_esports_operators --network ic   # confirm it appears
```

Without this, `/api/esports/*` mutations (settle, outcome add/remove/link) still fail
on-chain; `POST /api/esports/settle` returns 502 with the “register server principal…”
hint.

---

## 4. Staging smoke tests (local `dfx`, best effort)

Use a local network with an ICP ledger the canister can be pointed at. gh_backend can be
repointed by an admin to a local/mock ledger:

```bash
# local ledger (mock_icp_ledger from betable or a deployed ICP ledger locally)
dfx canister call gh_backend setIcpLedgerPrincipal '(principal "<local-ledger>")'
dfx canister call gh_backend setAdmin '(principal "<your-identity>", true)'   # bootstrap admin
```

### 4a. Drain attempts must be rejected

**Heads-up challenge:** create + fund a challenge as player A and B, settle scores, then
call from an **unrelated identity** C:

```bash
# A creates (address = A's id string), B joins; A & B debit entry via their identities
dfx canister call gh_backend createChallengeEx '(...)'              # as A
dfx canister call gh_backend debitChallengeEntryFeeNativeICP '("chal-…", 10000000)'  # as A
dfx canister call gh_backend joinChallengeEx '("chal-…", "<B>", "")'                 # as B
dfx canister call gh_backend debitChallengeEntryFeeNativeICP '("chal-…", 10000000)'  # as B
dfx canister call gh_backend submitScoreEx '("chal-…", 3 : nat, 1 : nat, "<A>", false)'  # as A
dfx canister call gh_backend confirmScore '("chal-…", "<B>")'                          # as B

# Stranger C tries to drain by naming themselves winner:
dfx canister call gh_backend distributeChallengePrizeNativeICP '("chal-…", principal "<C>", null)'
# EXPECT ok=false, err contains "Winner principal does not match" / "only the match winner"
```

Same negative test for:
- `distributeTournamentPrizesNativeICP` from a non-host non-participant (expect
  “Unauthorized — only tournament host, a joined player, or admin…”) and with a winner
  who never joined (“Winner is not a tournament participant”).
- `distributeRoomChallengePrizeNativeICP` from a non-winner (expect winner-principal
  mismatch / “only the room winner or admin”).
- `transferChallengePrizeICP` / `transferTournamentPrizeICP` from a non-admin (expect
  `false`).

### 4b. Legit claims work

- Winner (the higher-scorer’s recorded principal) claims heads-up:
  `claimChallenge` then `distributeChallengePrizeNativeICP` as the winner → `ok=true`,
  winner play-sub balance increases, escrow drained. Repeat claim → “Already paid out”.
- Tournament solo (FFA): host (recorded creator principal) `claimTournament` + 
  `distributeTournamentPrizesNativeICP(winners=[winner], …)` → ok; host cut to host
  principal; platform/vault legs present.
- Team: invite members with `inviteToTeamEx`, they accept (principals recorded),
  `setTeamWinSplits` (total 10000), host `claimTournamentTeam` → FE calls
  `distributeTournamentTeamNativeICP` → each member paid per split.
- Refunds: cancel an open challenge/tournament (host/caller-bound), then
  `refundCancelledChallenge` / `refundCancelledTournament` as a funder → escrow returns to
  funder play subs; second call → “Already refunded / paid out”.

### 4c. Betable claim gate

- Non-betable entity: claims pass without a market.
- Betable entity: `markBetableSettled(id, who, true)` must return `false` while the market
  is not `#resolved` on betable (factory accessor). Resolve via
  `POST /api/esports/settle` (server key set) → market `#resolved` → mark succeeds → claim
  succeeds.

### 4d. Upgrade persistence

```bash
dfx deploy gh_backend                  # v1
# create data: a tournament w/ participants + a paid challenge + a completed claim/refund
dfx deploy gh_backend                  # v2 (code-change upgrade, same state expectations)
```
Then confirm: participants/rounds/teams still listed (`getParticipants`, `getTournamentRounds`),
a previously paid pot still reports “Already paid out”, a refunded pot stays refunded, and
fee knobs keep admin-set values (not defaults).

### 4e. Smoke quick-query sanity

```bash
dfx canister call gh_backend getIcpLedgerPrincipal            # mainnet ryjl3-… on ic
dfx canister call gh_backend getBetableMarketFactory          # n5nod-…
dfx canister call gh_backend listAdmins                       # deploy identity present
```

---

## 5. Mainnet deploy order (final)

1. betable `market_factory` (+ `market_resolution`) — new accessor + settle integrity.
2. gamerholic `gh_backend` (T1–T5) — after factory is live so `esports_market_resolved`
   responds.
3. Betable host redeploy with `ICP_SERVER_PRIVATE_KEY_HEX` + secret; register operator.
4. gamerholic `gh_assets` with the betable env vars baked, using
   [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md) (not `dfx deploy gh_assets`).
5. Re-run 4a/4b/4c against mainnet with a tiny pot (e.g. 0.01 ICP) before real volume.
   Paid-table checks need an explicit ask; they are not part of a routine asset deploy.

## 6. Rollback notes

Asset rollback (re-upload the previous `out/`) is in [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md).
Never `--mode reinstall`.

- gh_backend upgrade is state-preserving (T5) but a code revert still resets nothing that
  matters for safety (guards are auto-stable). If a payout gate misbehaves, revert code and
  redeploy — the stable state keeps participants/claims intact.
- betable `market_resolution`/`market_factory` reverts: keep `esports_market_resolved` in
  the interface or gamerholic `markBetableSettled` will start returning `false` (gate stays
  closed, no unsafe unlock).


---

## 7. Deployment log

**gh_backend (gamerholic, mainnet `u2in7-tiaaa-aaaab-qc2jq-cai`): DEPLOYED**
- Controller: `mainnet` identity `2lfkw-3ji4l-77nxm-xmgh2-eugyo-q7r5w-vk7hq-5pmwc-yho5r-rcldv-cae`
- Module hash before: `0xb9064b0211e4474ec2c6c5ca338c86ed0d48303b8010a4dbc8aba62f046b9323`
- Module hash after: `0xcbc950f22cf5d7189edfbe664f1b1eaec028c58f704a69ec6e10a95c227c4d64`
- Verified live: `refundCancelledChallenge`, `distributeTournamentTeamNativeICP`,
  `getIcpLedgerPrincipal` → ryjl3, `getBetableMarketFactory` → n5nod.

**gh_assets (2026-12-01):** wallet UI + current frontend uploaded. Procedure and
verification: [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md) and HANDOFF §0b. The line above
that said "`gh_assets` FE rebuild" still to deploy is **superseded**.

**Still to deploy:** betable `market_factory` + `market_resolution` + host identity
(§2–§3), then §4–§5 mainnet smoke tests (explicit ask; real ICP).
See `notes/design/HANDOFF-deploy-status.md` for the full handoff.
