# URGENT — Wallet account ID fix (pending)

**Status:** code complete and locally verified (2026-11-30). **Backend deployed
to mainnet 2026-12-01** at the user's explicit request (module
`0x263ec2c5…`). The asset/wallet UI deploy is still blocked by the Next build
stall described below; the live `/wallet` page is still the old demo UI, so do
not use its deposit address.

**Logged:** 2026-11-30 (America/New_York). Notes only; no code change in this pass.

**Standing rules (unchanged):**
- No mainnet deploy.
- PRs only against `fix/canister-payout-hardening`.
- Never push to the user's branch.

Verified read-only against current `canisters/backend/main.mo`, `src/lib/wallet.ts`, `src/components/wallet/wallet-view.tsx`, and betable's `src/lib/icp.ts`.

---

## 1. Motoko `principalToAccountIdentifier` is not a real ICP Account Identifier

Location: `canisters/backend/main.mo` lines 6576–6588.

What it does today: concatenates `Principal.toBlob(principal)` with a 32-byte subaccount (or 32 zero bytes) and then takes / pads that to 32 bytes. There is no domain separator, no SHA-224, and no CRC32.

The correct Account Identifier (64 hex characters) is:

```
CRC32 (4 bytes) || SHA-224( "\x0aaccount-id" || owner principal bytes || 32-byte subaccount )
```

That is the NNS / most wallets "Account ID" field. It is not the same as raw subaccount hex, and it is not a principal text.

**Correct reference (do not re-invent):**  
`/Users/jl1013/Documents/NIT/ICP/betable/src/lib/icp.ts`

- `deriveUserSubaccount` (lines 747–752) — same zero-padded principal blob as gamerholic's `subaccountForPrincipal`.
- `icpAccountIdentifierHex` (lines 762–779) — the real algorithm (`sha224` from `@noble/hashes/sha2`, `getCrc32` from `@dfinity/principal`).

For a user's **play / deposit** address, owner is the **gamerholic backend canister** (`Principal.fromActor(Gamerholic)` / `gh_backend`), and the subaccount is `subaccountForPrincipal(user)`. That is:

```
icpAccountIdentifierHex(gh_backend, deriveUserSubaccount(user))
```

`getUserDepositSubaccount` (lines 1710–1713) only returns the 32-byte subaccount blob, with the comment "for frontend to derive account ID". The frontend never calls it (IDL only, `src/lib/ic/idl.ts:895`) and has no derivation helper.

A commented `// import SHA224 "mo:sha2/SHA224";` sits at `main.mo:19`, but there is no `mops.toml` / `mo:sha2` wiring and the function was never corrected.

### Risk (real ICP)

Deposits or payouts sent to a wrong 32-byte value can land in an Account Identifier that no principal + subaccount maps to. Those funds can be **lost or unreachable**. This is a real-ICP safety issue, not just a display bug.

The 2026-09 audit already flagged this (`notes/design/audit-payouts-progression-betable-sync.md`, §1): `*PrizeICP` pays `principalToAccountIdentifier`, which is **not** a real account-id (no crc32+sha224) → unrecoverable destination. Line numbers in that audit are stale (then ~5343–5354; now 6576–6588). Tranche 1 made the legacy paths admin-only; it did **not** fix the function itself.

### Where it is used

| Location | What |
| --- | --- |
| `main.mo:6576–6588` | Function definition (wrong algorithm). |
| `main.mo:6467` in `transferChallengePrizeICP` (6448–6483) | Builds `winnerAccount` and passes it to the legacy `icpLedgerActor().transfer({ to = winnerAccount, ... })`. Marked DEPRECATED / admin-only; prefer `distributeChallengePrizeNativeICP`. Still ignores the ledger result (`true` even on error). |
| `main.mo:7299` in `transferTournamentPrizeICP` (7280–7315) | Same pattern. Prefer `distributeTournamentPrizesNativeICP`. |

No frontend caller of `principalToAccountIdentifier` was found. The live money paths use ICRC-1 `{ owner, subaccount }` (see §3) and do not depend on this helper. The danger is (a) an admin still firing the legacy `*PrizeICP` methods, and (b) wiring the wallet deposit address from this function or from raw subaccount / demo text.

### What to change (when we come back)

- Compute the Account Identifier correctly in Motoko (finish the `mo:sha2/SHA224` path, including CRC32) **or** in the frontend by reusing / copying betable's `icpAccountIdentifierHex`.
- Or expose ICRC-1 account text (owner principal + subaccount) and let wallets that support it use that, while still offering the 64-hex Account ID for NNS-style deposits.
- Do not use `principalToAccountIdentifier` for any deposit address or payout. Fix it or retire the legacy `transferChallengePrizeICP` / `transferTournamentPrizeICP` paths so they cannot pay to a garbage account even as admin.
- Add tests that the 64-hex output matches (1) betable's `icpAccountIdentifierHex` for the same owner + sub and (2) the ICP ledger's view of that account (a known deposit is visible via `icrc1_balance_of` on `{ owner = gh_backend, subaccount = ?userSub }`).

---

## 2. Wallet UI is still demo data

Files:

- `src/lib/wallet.ts` — `DEMO_WALLET`, `DEMO_ATTRIBUTE_BALANCES`, `DEMO_WALLET_TX`. The demo deposit string (`rdmx6-jaaaa-aaaaa-aaadq-cai-suba-a1b2c3d4e5f60718293a4b5c6d7e8f90`) is **not** a 64-hex Account Identifier.
- `src/components/wallet/wallet-view.tsx` — `depositAddress = DEMO_WALLET.subaccountAccount` (line 59), `icpBalance = DEMO_WALLET.subaccountIcp` (line 60, hard-coded `32.85`). The logged-out CTA is "Enter demo wallet". Transfers toast `(demo · II next)` and never call the canister (lines 71–97). The deposit QR / copy UI would show that fake address if used for real ICP.

`src/app/wallet/page.tsx` renders `WalletView` only.

**What it should do:**

- Balance: call `getUserICPBalance` (already wrapped as `getUserPlayIcpBalance` in `src/lib/ic/gamer-service.ts:278–296`). That helper is already used by shop checkout and challenge forms, but **not** by the wallet view.
- Deposit subaccount: call `getUserDepositSubaccount`.
- Deposit address shown / copied / QR-coded: the **correct** 64-hex Account Identifier for `owner = gh_backend`, `sub = getUserDepositSubaccount(user)` — never the demo string, never raw subaccount bytes, never `principalToAccountIdentifier`.
- Withdraw / transfer: `withdrawICP` is already wrapped as `withdrawPlayIcp` in `src/lib/ic/settlement-service.ts:416–451`, but `wallet-view.tsx` does not call it.

---

## 3. What is already correct — keep these

- `subaccountForPrincipal` (`main.mo:1652–1658`): 32-byte subaccount = principal blob, zero-padded. Same scheme as betable's `deriveUserSubaccount`. This part is right.
- Play / deposit sub usage via ICRC-1 `{ owner = Principal.fromActor(Gamerholic), subaccount = ?userSub }` is consistent in `getUserICPBalance` (1731–1739), `withdrawICP` (1774–1819), `debit*EntryFeeNativeICP`, `payUserPlaySub` (~2291) and the native `distribute*` / refund / arcade-claim paths that call it. Live payouts go to the play sub, not through `principalToAccountIdentifier`.
- `withdrawICP` fee handling: ledger fee is `10_000` e8s (0.0001 ICP); it rejects `amount > balance` and `amount <= fee`; it transfers `amount - fee` with `fee = ?fee`.

---

## 4. Fix approach (for the later PR)

1. Implement a correct Account Identifier helper (Motoko and/or frontend; betable's `icpAccountIdentifierHex` is the reference). Optionally also return ICRC-1 account text.
2. Wire `wallet-view.tsx` / `src/lib/wallet.ts` to `getUserICPBalance` and `getUserDepositSubaccount`, and show the correct deposit Account ID only.
3. Wire withdraw/transfer to `withdrawPlayIcp` / `withdrawICP`.
4. Fix or fully retire `principalToAccountIdentifier` and the admin-only `transfer*PrizeICP` callers.
5. Tests: gamerholic output == betable `icpAccountIdentifierHex` == ledger-visible account for a test deposit.
6. Open the PR against `fix/canister-payout-hardening` only. Do not push to the user's branch. Do not mainnet-deploy until this is reviewed and the user asks.


---

## 5. Fix implemented (2026-11-30)

- **Retired the broken Motoko helper.** `principalToAccountIdentifier` is gone.
  The admin-only legacy `transferChallengePrizeICP` and
  `transferTournamentPrizeICP` now use ICRC-1
  `icrc1_transfer({ owner = winner, subaccount = null })` instead of a fabricated
  account id. No money path constructs an Account Identifier in Motoko.
- Added caller-scoped `getMyDepositAccount()` (owner = gh_backend, subaccount =
  caller principal padded to 32) and `getMyICPBalance()`.
- `src/lib/ic/wallet-service.ts` derives the real 64-hex Account Identifier
  client-side:
  `CRC32 || SHA-224("\x0aaccount-id" || owner || subaccount)`.
  The SHA-224 is a local FIPS 180-4 implementation; no crypto package import.
- Rewrote `wallet-view.tsx` around real state:
  - real `getMyICPBalance` and `getMyDepositAccount`;
  - QR/copy use the correct Account Identifier only;
  - transfer calls `withdrawICP` through `withdrawPlayIcp`;
  - recent activity comes from `getUserActivity`, with an empty state;
  - removed `DEMO_WALLET`, `DEMO_ATTRIBUTE_BALANCES`, `DEMO_WALLET_TX` and the
    fake address / 32.85 ICP balance;
  - attribute balances are explicitly marked as not indexed in this wallet
    build rather than shown as demo numbers;
  - the logged-out CTA is now `Connect wallet`, not `Enter demo wallet`.

### Verified

- `npx tsc --noEmit` passes.
- `dfx build gh_backend` passes.
- Local `gh_backend` upgrade; `getMyDepositAccount` returns owner
  `uxrrr-q7777-77774-qaaaq-cai` and the expected 32-byte subaccount;
  `getMyICPBalance` returns the mock-ledger play balance.
- Account-id vectors match `dfx ledger account-id` exactly:
  - `u2in7…` + zero subaccount →
    `c5a3f851424886c7f3251bbd0f436d2e380fae52e9c2c45105e4cbd4d84182c6`
  - local `uxrrr…` + badpipe subaccount →
    `a2b2af3472b6b3f42fde6c017046388a5838494563d5e33b4ffb0014c8e122cb`

### Not verified / caveats

- The Next static export in this environment stalls at
  `Creating an optimized production build` even after the wallet code was
  typechecked; no production asset deploy was made.
- The wallet's `getUserActivity` log is transient and may be empty after an
  upgrade; it is real data, not a fake feed.
- Backend **was** mainnet-deployed 2026-12-01 (`gh_backend` module
  `0x263ec2c5…`): `getMyDepositAccount`, `getMyICPBalance` and the ICRC-1
  legacy-transfer fix are live.
- Asset deploy is blocked: `next build` stalls at `Creating an optimized
  production build` in this environment, so `gh_assets` was not updated and
  `/wallet` still shows the demo address. Treat the live wallet deposit address
  as unsafe until the asset deploy lands.

---

## 6. Asset-build stall diagnosis (2026-12-01)

The stall is **not caused by the wallet patch**. Isolation results in this
workspace:

- The last known-good commit `9f6ebd1` (before the wallet changes) also stalls
  at `Creating an optimized production build`.
- Replacing the new wallet UI with the pre-update demo wallet still stalls.
- Removing `next/font` and the custom webpack config still stalls.
- `npm ci` from the lockfile (249 packages, clean `node_modules`) still stalls.
- Node 20.19.5 and Node 24.3.0 both stall; `--experimental-build-mode compile`
  also stalls.
- `tsc --noEmit` and `dfx build gh_backend` pass.

Conclusion: the current host/toolchain is stuck before compilation — most
likely a stale/suspended Next/webpack worker, macOS resource pressure (many
Chrome/VS Code processes on an 8 GB machine, only ~60 MB free pages observed),
or filesystem/Spotlight slowness (Next reported a slow-filesystem warning).

Recommended recovery: reboot / free memory, `rm -rf .next out`, `npm ci`, then
build on CI or a Linux machine. The backend deploy is live; the asset deploy
must wait for a working build host.

---

## 7. Asset deploy landed (2026-12-01, 6:30 PM ET)

The wallet UI is now live on `gh_assets` (see HANDOFF §0b). It was built on Linux, and the Mac
stall was host overload. `/wallet/` no longer shows the demo address. Remaining: one signed-in
II read-only check that the shown Account ID matches `dfx ledger account-id --of-principal
u2in7-tiaaa-aaaab-qc2jq-cai --subaccount <user sub>`.
