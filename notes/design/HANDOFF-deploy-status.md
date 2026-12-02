# Handoff — gamerholic hardening program (audit → fixes → mainnet deploy)

**Status:** code complete + `gh_backend` **deployed to mainnet**. Betable canisters
changed but **not yet deployed** (separate repo/ops). The CBL competitive integration
(arcade/Heads Up/Tournys/XFT players) is code-complete but **not deployed** — see §0.
**Branch:** `fix/canister-payout-hardening` (gamerholic repo)
**Mainnet deploy:** [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md) — canonical procedure (build `out/`, upload `gh_assets`, backend upgrade only when needed). Supersedes `dfx deploy gh_assets` and `npm run deploy:ic`.
**Docs index:** [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md) · [`URGENT-wallet-account-id-fix.md`](./URGENT-wallet-account-id-fix.md) · `audit-payouts-progression-betable-sync.md` · `fix-tranche{1..5}-*.md` ·
`runbook-deploy-smoke.md` (all under `notes/design/`)

---

## URGENT (pending) — Wallet account ID fix

**Status:** backend fix live (`0x263ec2c5…`); wallet UI with the real Account ID deployed 2026-12-01 (§0b). Still pending: a signed-in mainnet check of the shown Account ID.
**Note:** [`URGENT-wallet-account-id-fix.md`](./URGENT-wallet-account-id-fix.md) (also listed in `notes/README.md`).

Motoko `principalToAccountIdentifier` (`canisters/backend/main.mo:6576–6588`) does **not** produce a real ICP Account Identifier (missing CRC32 + SHA-224 of `\x0aaccount-id` || owner || 32-byte sub). The wallet UI (`src/lib/wallet.ts`, `wallet-view.tsx`) still uses demo data. Deposits sent to a wrong account ID can be lost or unreachable — real-ICP safety issue. Correct reference: betable `src/lib/icp.ts` (`icpAccountIdentifierHex`). Standing rules still apply: no mainnet deploy, PR only against `fix/canister-payout-hardening`, never push to the user's branch.

## 0b. Wallet UI asset deploy — deployed 2026-12-01 (6:30 PM ET)

**Deployed:** `gh_assets` `u5jll-6qaaa-aaaab-qc2ja-cai` asset contents only (static export of the
working tree at HEAD `56b07da` + the uncommitted arcade/Domino's Fives changes). Built on a Linux
box (Next 15.5.22, ~31 s), copied to `out/`, uploaded with
`dfx canister install gh_assets --network ic --mode upgrade --no-asset-upgrade`. Repeat this kind of deploy with [`DEPLOY-mainnet.md`](./DEPLOY-mainnet.md).

| Canister | Module hash before | After |
| --- | --- | --- |
| `gh_backend` `u2in7-tiaaa-aaaab-qc2jq-cai` | `0x263ec2c5130b283107843a13f2bcc82f0679b04799f876bba85e5c08c5fb3179` | unchanged (not redeployed) |
| `gh_media` `ubnr2-jqaaa-aaaab-qc2la-cai` | `0x55562bf300359f1293a72a4ba12b7abcea0ce52ffc3f8bd6f22cef92414b9328` | unchanged (not redeployed) |
| `gh_assets` `u5jll-6qaaa-aaaab-qc2ja-cai` | `0xf1036e852d2d27418d7b667a9783a38ba84271f5d9730380f1f20b1494d1da82` | same wasm; assets replaced |

**Root cause of the "stall":**
1. The Mac is overloaded (load average ~100–150 on 8 GB, ~60 MB free; TikTok LIVE Studio,
   Avast real-time scanning, DeepSeek Harness). `next build` sits at "Creating an optimized
   production build" for many minutes; it is extremely slow, not a code problem. The same tree
   builds in ~31 s on Linux.
2. Hidden second bug: `dfx deploy gh_assets` re-runs `npm run build` for the asset canister. That
   rebuild uses `.env.local` (`lqy7q-…` backend, `http://127.0.0.1:4943`) and overwrites the
   `out/` that `build:ic` just produced. A first deploy attempt this way briefly served a
   local-pointing build (about 6:25–6:30 PM ET); it was replaced within minutes.

**Fix:** `deploy:ic:assets` now runs `build:ic` and then `dfx canister install … --mode upgrade
--no-asset-upgrade` (no dfx rebuild). The runbook was updated to match. `deploy:ic`
(`dfx deploy --network ic`) has the same rebuild problem and would also try to create
`mockledger` on mainnet; do not use it.

**Verified live (gamerholic.fun and the icp0.io URL):**
- [x] 200 on `/`, `/wallet/`, `/arcade/`, `/arcade/puzzle-poker/` (+ `onchain/`, `tournament/`),
  `/arcade/dominos-fives/`, `/arcade/cbl/`, `/shop/`, `/tournaments/`, `/teams/`, `/dashboard/`,
  and `/.well-known/ii-alternative-origins`.
- [x] `/wallet/` serves the new UI (`Connect wallet`, chunk calls `getMyDepositAccount`); the
  demo address `rdmx6-…-suba-…` is gone.
- [x] 33 live JS chunks were checked: none contain the local canister ID; the backend ID is
  `u2in7-…`.
- [x] `getIcpLedgerPrincipal` → `ryjl3-tyaaa-aaaaa-aaaba-cai` (real ledger).
- [ ] A signed-in II check of the deposit Account ID on mainnet against `dfx ledger account-id`
  is still to do (read-only; no funds sent).

---

## 0a. On-chain Puzzle Hold'em — deployed 2026-11-26 (free beta)

**Deployed** (source commit `cb51120`, "Add the Puzzle Hold'em production checklist"):

| Canister | ID | Result |
| --- | --- | --- |
| `gh_backend` | `u2in7-tiaaa-aaaab-qc2jq-cai` | Upgraded `0xdfe1f874…` → `0x22be9e80ae8fcfcd86cddcbf520e3cdb695287e27e8d8d875c0df084f2d1016a` (memo fix) |
| `gh_assets` | `u5jll-6qaaa-aaaab-qc2ja-cai` | Asset contents re-uploaded; `/arcade/puzzle-poker/`, `/arcade/puzzle-poker/onchain/` and `/arcade/puzzle-poker/tournament/` verified live |

Post-deploy checks:
- Live pages returned 200 and contained `On-chain Puzzle Hold’em` and `Puzzle Hold’em · bracket`.
- `getIcpLedgerPrincipal` → `ryjl3-tyaaa-aaaaa-aaaba-cai` (real ICP ledger).
- Free mainnet table `poker-1795730987387706364-1`: created, second identity joined, hand started; view showed `phase=pickingHole`, stacks 9,950/9,900, `maxPlayers=2`, both seats `online=true`.
- **Real-ICP paid table** `poker-1795731133490751401-3`: 0.001 ICP buy-in each (0.002 ICP pot), two funded play subaccounts, played to a 20,000-chip showdown, winner claimed once. Winner play balance `90,000 → 258,000` e8s; second claim `Already paid out`.
- The first real-ICP create trapped in the ICP ledger: `memo field is too large` (`"Poker buy-in: …"` exceeds 8 bytes). Fixed by clamping every ledger memo to 8 bytes (`ledgerMemo`); redeployed.
- `next/font` export failure recurred on the first assets attempt and succeeded on the second; the deploy loop retried automatically.
- **Assets UI update (source `9f6ebd1`)**: home + logged-in dashboard now show a
  Puzzle Poker spotlight directly under CBL using
  `/art/puzzle-poker/puzzle-poker-hero.png`; the game landing page opens a
  styled beta notice with an 18+/beta checkbox and a disabled-until-accepted
  "Enter the table" button (acceptance in
  `localStorage["gh_puzzle_poker_beta_v1"]`). Verified live: section present,
  hero image 1080×1080 loads, modal present and button disabled before accept.

**Caveats:** the real-ICP paid path is verified at 0.001 ICP (same code path as
3 ICP), but there is no external audit and the full Saloon puzzle art is still
tally pips. The bracket page has not had a two-browser mainnet test with II
sign-in. Treat high-stakes paid tables as beta until the audit is complete.

---

## 0. CBL competitive integration — deployed 2026-11-25

**Deployed** (commit `c116d44`, "Ship CBL competitive integration with home + dashboard showcase"):

| Canister | ID | Result |
| --- | --- | --- |
| `gh_backend` | `u2in7-tiaaa-aaaab-qc2jq-cai` | Upgraded `0xcbc950f2…` → `0xdfe1f874c61d96c02f3f335f572a1730df54714840729a7ecb1af3a1b2f141e2` |
| `gh_assets` | `u5jll-6qaaa-aaaab-qc2ja-cai` | Asset contents re-uploaded (standard asset canister module unchanged, `0xf1036e85…`); home + dashboard showcase and `/arcade/cbl/` bundle verified live on the raw gateway |

Post-deploy checks: `getCblPlayerLabel` → `""` (demo mode), `getCblInsertPolicy` → **$0.25 / $5.00-per-ICP / 0.05 ICP (5,000,000 e8s), not paused**, `getCblBracket("nope")` → empty bracket. The new home showcase copy and the cabinet's picker/demo bundle are present in the deployed chunks.

**Practice-gameplay update — 2026-11-26 00:12 EST** (commit `18e2e13`, assets only; `gh_backend` unchanged)
- `gh_assets` redeployed: reverse layup (U / Moves), free-throw-line dunk, six dunk styles, practice dunk contests and steals gated on beside-the-attacker positioning, free-throw-line court markings, tighter Rookie/Pro CPU spacing, Burst in the defensive row.
- Verified live: `/cbl/index.html` (`Reverse layup`, `data-action="reverse"`), `/cbl/game.js` (`practiceDunkBlockOdds`, `REVERSE LAYUP`, `CRADLE SLAM`, `freeThrowLine`), `/cbl/court.css` reverse-button placement, cabinet 200.

**Practice-polish update — 2026-11-25 23:20 EST** (commit `3fcc9f0`, assets only; `gh_backend` unchanged)
- `gh_assets` redeployed: split defensive controls (Space Shoot, X Block, F Steal, Q Switch, G Trick Pass), travelling `passFlight` with interceptions, rebound by movement, CPU rematch in the pause menu, and the supporting touch layouts/CSS.
- Verified live: `/cbl/index.html` (`Trick Pass`, `X · Block`, `F · Steal`, `cpu-rematch`), `/cbl/game.js` (`passFlight`, `trickpass`), `/cbl/mobile.js` (`actionButtons.block`, `cpu-rematch`, `passFlight`), `/cbl/court.css` rematch styling, and `/arcade/cbl/` 200.

**Practice-launch update — 2026-11-25 22:55 EST** (commit `75199a1`, assets only; `gh_backend` unchanged)
- `gh_assets` rebuilt and redeployed: practice-only court client (competitive actions disabled, no court WebSocket, practice notice), CPU difficulty Rookie/Pro/All-Star, Rebound control, shot/inbound clock warnings, layout-aware touch controls and the rotated portrait court; showcase gains the Assets-As-Attributes wallet demo, "Choose your court" and roster sections.
- Verified live: `/arcade/cbl/about/` markers (`Inside a baller’s wallet`, `Choose your court`, `Attribute tokens`), `/cbl/index.html` (`CPU difficulty`, `practice-notice`, rebound control), `/cbl/mobile.js` (`rotatedCourt`), and the showcase chunk in the deployed bundle.
- The `next/font` export failure recurred on the first attempt and succeeded on the second; the deploy loop retried automatically. This is now the second observed occurrence — if it becomes frequent, self-host the three Google fonts with `next/font/local`.

**Collection-launch update — 2026-11-25 22:18 EST** (commit `812d5a8`, assets only; `gh_backend` unchanged)
- `gh_assets` rebuilt and redeployed: `/arcade/cbl/` now serves the **practice cabinet** (`CBL · CPU Demo`) while the collection launches; `/arcade/cbl/about/` is new; home + dashboard use the rewritten showcase with local collection portraits (`/art/cbl/*`).
- Paid Arcade Run, Heads Up and Tournys are intentionally paused in the launch UI. The court-service prerequisite below still applies before they can be re-enabled.
- The IC static build intermittently fails in `next/font` (`Cannot read properties of null (reading '1')`) and succeeds on retry; the deploy script was re-run and succeeded on the first attempt this time. If it fails, re-run `npm run deploy:ic:assets` before investigating.
- Verified live: `/arcade/cbl/` (practice nav marker), `/arcade/cbl/about/`, `/art/cbl/0017.jpg`, production backend id `u2in7-…` in the served chunk, and the showcase copy (`Practice vs CPU`, `Crypto Ballers`) in the served page chunk.

**Still required before paid/Heads Up/Tourny play works in production:**

1. **Court service is not hosted.** There is no live `/court` or `/result` host; `gamerholic.fun/court` and `/health` fall through to the assets canister's SPA HTML, and no `cbl.*` / `court.*` host resolves. The cabinet therefore can only run its **local CPU practice** in production. Host the Node service (`integrations/cbl`, `CBL_ORIGINS=https://gamerholic.fun`, durable `CBL_DATA`, WSS, `/result` reachable), then **rebuild/redeploy `gh_assets` with `NEXT_PUBLIC_CBL_SERVICE_URL=https://<court-host>`** — the URL is baked at build time.
2. **Collection label is empty**, so the cabinet is in demo mode (random demo ballers). Set Moderator → Fees → **CBL collection** (Dexsta Lead Label name or id) once the collection is minted.
3. **Refresh the ICP/USD rate** (defaults to $5.00) before enabling inserts.

The original deploy checklist (kept for reference): See [`cbl-competitive-handoff.md`](./cbl-competitive-handoff.md) for the product handoff and [`cbl-arcade-integration.md`](./cbl-arcade-integration.md) for the design. Deploy order:

1. **`gh_backend`** — redeploy for additive methods only; no state migration:
   `debitCblInsertNativeICP`, `getCblInsertPolicy`, `setArcadeInsertUsdMicros`,
   `setArcadeIcpUsdMicros`, `getCblPlayerLabel`, `setCblPlayerLabel`,
   `getTournamentParticipants`, `getCblBracket`, `openCblBracket`, `reportCblFixture`.
   Challenge ids now carry a monotonic suffix (`chal-<ns>-<n>`) so fixtures created in one message no longer collide; the id is still opaque Text.
2. **Court service** (separate Node process, `integrations/cbl`): deploy with
   `CBL_ORIGINS=https://gamerholic.fun`, durable `CBL_DATA`, `CBL_LEDGER=off`, exposed over WSS.
   The browser calls `GET /result?attempt|challenge|match=` on the same host, so it must be
   reachable from the page origin.
3. **`gh_assets`** — rebuild after the other two with
   `NEXT_PUBLIC_CBL_SERVICE_URL=https://<court-host>`; the cabinet route is `/arcade/cbl/`.
4. **Admin config after deploy** (Moderator → Fees): set **CBL collection** (Dexsta Lead Label
   name or id; empty = demo mode), then **CBL insert price / ICP-USD rate**. Confirm with
   `getCblPlayerLabel` and `getCblInsertPolicy`.
5. **Smoke**: one paid Arcade Run settled and visible on the board, a two-account Heads Up,
   a 4-player Tourny through `openCblBracket` → play → record, and a demo-mode run with the
   label cleared.
6. **Rollback**: reinstall the previous wasm. All new canister state is additive; clearing
   `cblPlayerLabel` and setting the insert price to 0 disables the paid path without a redeploy.

## 1. What shipped (commits on `fix/canister-payout-hardening`)

| Commit | Tranche | Scope |
|---|---|---|
| `805ce49` | T1 | Caller-bound payout auth (`distribute*`), admin-gated legacy transfers, principal-bound betable settle-flag + market-open, tournament deadline units fix, room settle underflow/cap/booked-pot fixes |
| `de4a7e0` | T2 | Claim alignment (shared/caller, single-shot, winner=participant, pot≤escrow), real escrow refunds (`refundCancelledChallenge/Tournament`), distinct cancel statuses, dispute rulings mirrored, team payouts wired |
| `4256809` | T3 | Money-critical state auto-stable (fees, payout/refund ledger, settled flags, all payout registries) |
| `697a17d`, `80a71e3` | T4 (gamerholic) | Betable markets via `create_esports_market` (creator=host); FE rejects status-only settlement; challenge gate unlocks only on real settlement; on-chain `#resolved` proof in `markBetableSettled` |
| `2376fdb`, `26bc852` | T4 (betable repo, **unshipped to mainnet**) | Settle route: no factory-only fallback; `settle_esports` leaves markets unresolved on trading failure; server identity (`ICP_SERVER_PRIVATE_KEY_HEX`); `market_factory.esports_market_resolved` accessor |
| `c4b1ca7` (+`16e1124`, `d2c1be2`) | T5 + docs | Full entity-state persistence (50 maps + treasury log) via `pre/post-upgrade` snapshots; `.auditlab` ignored; deploy/smoke runbook |

## 2. Mainnet deployment log (this session)

**`gh_backend`** `u2in7-tiaaa-aaaab-qc2jq-cai` — **UPGRADED (done)**
- Controller identity used: `mainnet` = `2lfkw-3ji4l-77nxm-xmgh2-eugyo-q7r5w-vk7hq-5pmwc-yho5r-rcldv-cae` (verified controller).
- Module hash before: `0xb9064b0211e4474ec2c6c5ca338c86ed0d48303b8010a4dbc8aba62f046b9323`
- Module hash after: `0xcbc950f22cf5d7189edfbe664f1b1eaec028c58f704a69ec6e10a95c227c4d64`
- Post-deploy verification: `refundCancelledChallenge` / `distributeTournamentTeamNativeICP` respond (methods live); ledger `ryjl3-…`, factory `n5nod-…`, `listAdmins`, `listTournaments` healthy; cycles ~4.35T.
- This closed the previously-live critical escrow-drain paths.

**Not deployed:**
- `gh_assets` (FE): old build still serving — backend interface is compatible, but bake the betable env vars before rebuild (runbook §1).
- betable `market_factory` / `market_resolution` / host (T4): see §4.
- `gh_media`: untouched.

## 3. Behavioral notes after this upgrade (operators should know)

- Payouts now require principals recorded from `msg.caller` at create/join/fund. Entities created **before** this deploy have no records → their escrow payouts/refunds require **admin-mediated** calls (`distribute*` admin path) or re-registration. No double-pay risk; some legacy pots are claim-frozen until an admin acts.
- `markBetableSettled(id, who, true)` now requires the linked betable market to be `#resolved` **on-chain** (`market_factory.esports_market_resolved`). Until betable factory is upgraded, betable-linked claims stay **gated** (safe direction). The FE claim panel already required `status === "resolved"`.
- Fee knobs, payout ledger, settled flags and registries now survive upgrades (T3/T5). Fee policy no longer silently resets.
- A canister upgrade with this code is state-preserving; pre/post upgrade hooks were validated on a local replica (auto-save + hooks coexist; transient HashMaps reset and are rebuilt from stable snapshots).

## 4. Remaining ops (ordered; details + exact commands in `runbook-deploy-smoke.md`)

1. **Betable**: refresh its local `dfx` build state (stale `canister:` declarations), then mainnet-deploy `market_factory` + `market_resolution` (controller identity; separate repo). Gate stays closed until then — schedule soon after gh_backend.
2. **Betable host**: set `ICP_SERVER_PRIVATE_KEY_HEX` (Ed25519, 64 hex) + `GAMERHOLIC_API_SECRET`; register the server principal: `market_factory.add_esports_operator(<principal>)` → confirm `list_esports_operators`.
3. **gamerholic FE**: rebuild `gh_assets` with
   `NEXT_PUBLIC_BETABLE_MARKET_FACTORY_ID=n5nod-dqaaa-aaaau-ag5ba-cai`,
   `NEXT_PUBLIC_BETABLE_APP_URL`, `NEXT_PUBLIC_BETABLE_ESCROW_SPLIT_PCT`, category,
   server-only `GAMERHOLIC_API_SECRET`.
4. **Mainnet smoke** (runbook §4–5) with a tiny pot: drain attempts rejected; legitimate
   heads-up / tournament solo / team claims pay; cancel → `refundCancelled*` returns
   funds; one betable tournament settles end-to-end; then a real upgrade re-run to confirm
   persistence.

## 5. Rollback

- gh_backend: old module hash recorded above; reinstall with `--mode=upgrade` from the
  pre-T1 code only if necessary. Do NOT deploy a version of `markBetableSettled` that
  lacks the resolution-proof check while the old FE is out — safest is to keep this build
  and finish §4.
- Betable: if `esports_market_resolved` is ever removed, gh_backend betable claims stay
  gated (no unsafe unlock).

## 6. Residual/known limits (by design, documented in tranche docs)

- System metrics/alerts/user-activity logs + device-sync maps remain transient (diagnostic / client-side).
- Rooms still share one escrow subaccount per room (booked-pot cap protects tables).
- Legacy engines (`computeSettlement` rake split 60/25/15) remain for bookkeeping only;
  money moves through the native `distribute*` paths.
- **URGENT / pending:** `principalToAccountIdentifier` is still not a real Account ID, and
  the wallet UI is demo-only. See [`URGENT-wallet-account-id-fix.md`](./URGENT-wallet-account-id-fix.md).
