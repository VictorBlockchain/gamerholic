# Deploy gamerholic to IC mainnet

**Last updated:** 2026-12-01 (America/New_York)  
**Scope:** the live gamerholic canisters only. Do not use this for vyral — vyral is not authorized for mainnet.  
**This is the canonical asset-deploy procedure.** Older commands in the runbook, handoff, or `package.json` (`deploy:ic`, plain `dfx deploy gh_assets`) are superseded by this file.

Real ICP is at stake. Do not deploy without an explicit ask. Do not move user funds or run paid-table smoke tests with real ICP as part of a routine deploy.

---

## Canister IDs

These IDs are fixed in `canister_ids.json`. Do not create new mainnet canisters.

| Canister     | Mainnet ID                    | Notes |
|--------------|-------------------------------|--------|
| `gh_backend` | `u2in7-tiaaa-aaaab-qc2jq-cai` | Motoko backend. Upgrade only when the wasm changed. |
| `gh_media`   | `ubnr2-jqaaa-aaaab-qc2la-cai` | Motoko media. Upgrade only when the wasm changed. |
| `gh_assets`  | `u5jll-6qaaa-aaaab-qc2ja-cai` | Frontend static export (`out/`). Most deploys are this canister. |

Live URLs:

- `https://u5jll-6qaaa-aaaab-qc2ja-cai.icp0.io/`
- `https://gamerholic.fun/` (custom domain on the same canister)

---

## Prerequisites

- `dfx` 0.29.0 (or the version already used on this machine).
- The deploy identity must be a controller of the three canisters. On this machine that identity is named `mainnet`, principal:

  `2lfkw-3ji4l-77nxm-xmgh2-eugyo-q7r5w-vk7hq-5pmwc-yho5r-rcldv-cae`

  Confirm before any upload:

  ```bash
  cd /Users/jl1013/Documents/NIT/ICP/gamerholic
  export DFX_WARNING=-mainnet_plaintext_identity
  dfx identity whoami                  # expect: mainnet
  dfx identity get-principal
  dfx canister --network ic info gh_assets   # Controllers must include that principal
  dfx canister --network ic info gh_backend
  dfx canister --network ic info gh_media
  ```

- Check cycles and that the canisters are Running. If a canister is low, stop and ask for a top-up — do not deploy a canister that cannot finish the install.

  ```bash
  dfx canister --network ic status gh_assets
  dfx canister --network ic status gh_backend
  dfx canister --network ic status gh_media
  ```

  Record the **module hash** of each canister before you change anything. After an assets-only deploy, `gh_backend` and `gh_media` hashes must be unchanged, and `gh_assets` may keep the same wasm hash (only the files inside change).

- Branch is `fix/canister-payout-hardening`. Never `git push`. Commit locally only if useful, and never sweep in unrelated working-tree files.

---

## Why `next build` stalls on the Mac

The stall at `Creating an optimized production build` is **host overload, not a code bug**. This is an 8 GB Mac. When TikTok LIVE Studio, Avast real-time scanning, DeepSeek Harness, and similar apps are running, load average can sit at 100–150 with almost no free memory, and a production Next export that finishes in about 30 seconds on a quiet Linux box can hang for many minutes (or look hung) on the Mac.

The same tree, including the wallet UI, has been shown to build cleanly once the host is not thrashing.

**Before a Mac build:** quit TikTok LIVE Studio, Avast (or at least its real-time scanner), DeepSeek Harness, and other heavy apps. Check `uptime` and Activity Monitor. If free memory is still tight, reboot, then `rm -rf .next` and build again. A known flake: a first `next/font` export failure sometimes succeeds on retry.

If the Mac cannot be unloaded, use Path A below.

---

## Do not use these commands

| Command | Why it is unsafe |
| --- | --- |
| `dfx deploy gh_assets` or `dfx deploy gh_assets --network ic` | dfx rebuilds the asset canister with `npm run build` (not `build:ic`). That rebuild reads `.env.local`, overwrites the good `out/`, and ships a site pointed at the **local** backend (`lqy7q-dh777-77777-aaaaq-cai`) and `http://127.0.0.1:4943`. A 2026-12-01 deploy did this for a few minutes; the live site could not reach mainnet. |
| `npm run deploy:ic` (`dfx deploy --network ic`) | Same asset rebuild, and it would also try to create `mockledger` on mainnet. Never run it. |
| `dfx canister install … --mode reinstall` or `--mode=reinstall` | Wipes canister state. Forbidden on mainnet. Always `--mode upgrade`. |
| Upgrading `gh_backend` / `gh_media` when only the frontend changed | Unnecessary risk to live state. Assets-only is the default. |

`dfx deploy gh_backend --network ic` (backend only) does not have the `.env.local` asset-rebuild bug, but still never pass `--mode reinstall`.

---

## IC build env vs `.env.local`

`.env.local` is for the local replica. It must not be baked into a mainnet export. Typical local values:

```
NEXT_PUBLIC_IC_HOST=http://127.0.0.1:4943
NEXT_PUBLIC_GH_BACKEND_CANISTER_ID=lqy7q-dh777-77777-aaaaq-cai
NEXT_PUBLIC_GH_MEDIA_CANISTER_ID=lz3um-vp777-77777-aaaba-cai
```

`scripts/build-ic-static.sh` (`npm run build:ic`) forces the mainnet public env, parks `.env.local` for the duration of the build, and restores it afterwards. It keeps only the Supabase public keys from `.env.local`. Required IC values:

```
NEXT_EXPORT=1
NEXT_PUBLIC_IC_NETWORK=ic
NEXT_PUBLIC_IC_HOST=https://icp0.io
NEXT_PUBLIC_GH_BACKEND_CANISTER_ID=u2in7-tiaaa-aaaab-qc2jq-cai
NEXT_PUBLIC_GH_MEDIA_CANISTER_ID=ubnr2-jqaaa-aaaab-qc2la-cai
NEXT_PUBLIC_II_URL=https://identity.ic0.app
NEXT_PUBLIC_APP_URL=https://gamerholic.fun
NEXT_PUBLIC_II_DERIVATION_ORIGIN=https://gamerholic.fun
NEXT_PUBLIC_SUPABASE_URL=…          # from .env.local / .env.production
NEXT_PUBLIC_SUPABASE_ANON_KEY=…     # public anon key only
```

Optional, bake only when that feature is meant to go live:

```
NEXT_PUBLIC_BETABLE_MARKET_FACTORY_ID=n5nod-dqaaa-aaaau-ag5ba-cai
NEXT_PUBLIC_BETABLE_APP_URL=https://betable.fun
NEXT_PUBLIC_BETABLE_ESCROW_SPLIT_PCT=100
NEXT_PUBLIC_BETABLE_ESPORTS_CATEGORY=Esports
```

`GAMERHOLIC_API_SECRET` is server-side only. It must never be a `NEXT_PUBLIC_` variable and is not used in the static export.

After any build, **before upload**, confirm the export is an IC build:

```bash
# Must print nothing:
grep -l lqy7q out/_next/static/chunks/*.js
# Must find the mainnet backend:
grep -l u2in7-tiaaa-aaaab-qc2jq-cai out/_next/static/chunks/*.js
# Must not contain the old demo deposit string:
grep -r rdmx6-jaaaa out/wallet | head
```

If `lqy7q` appears, do not upload. The build used `.env.local`.

---

## Path A — build on Linux (or another quiet machine), copy `out/`

Use this when the Mac is overloaded, or whenever you want a fast, reliable export. This is the method that landed the 2026-12-01 wallet UI.

1. On the Mac, pack the tree you intend to ship (include uncommitted frontend files only if they should go live). Skip `node_modules`, `.next`, `out`, `.dfx`, `.env*`, and `.git`:

   ```bash
   cd /Users/jl1013/Documents/NIT/ICP/gamerholic
   COPYFILE_DISABLE=1 tar --exclude=./node_modules --exclude=./.next \
     --exclude=./out --exclude=./.dfx --exclude='./.env*' --exclude=./.git \
     -czf /tmp/gamerholic-src.tgz .
   shasum -a 256 /tmp/gamerholic-src.tgz
   ```

   Copy the archive (and, separately, the two `NEXT_PUBLIC_SUPABASE_*` lines — not the service-role key) to the build machine. Keep secrets out of the tarball.

2. On the build machine: extract, `npm ci`, write those two Supabase public vars into the environment or a temporary `.env.production`, then:

   ```bash
   bash scripts/build-ic-static.sh
   # expect "Static export ready in out/" in roughly 30–60s
   tar czf out.tgz out
   sha256sum out.tgz
   ```

3. Copy `out.tgz` back to the Mac. Verify the checksum **before** extracting:

   ```bash
   cd /Users/jl1013/Documents/NIT/ICP/gamerholic
   shasum -a 256 out.tgz    # must match the build machine
   rm -rf out
   tar xzf out.tgz
   grep -l lqy7q out/_next/static/chunks/*.js   # must print nothing
   ```

4. Upload with the install command in [Asset upload](#asset-upload). **Do not** run `npm run deploy:ic:assets` after a Path A copy — that script starts with `npm run build:ic` and would overwrite the copied `out/` on the Mac.

---

## Path B — build on the Mac once it is unloaded

1. Unload the machine as in [Why `next build` stalls](#why-next-build-stalls-on-the-mac).
2. From the repo:

   ```bash
   cd /Users/jl1013/Documents/NIT/ICP/gamerholic
   rm -rf .next out
   npm run build:ic
   ```

   The script parks `.env.local` and restores it on exit (including failure). If a previous run was killed mid-build, check that `.env.local` is back and that no `.env.local.park-for-ic-export` file is left behind.

3. Run the `lqy7q` / `u2in7` / demo-address greps above.
4. Upload with `npm run deploy:ic:assets` (builds again, then installs) or, if `out/` is already good, the install-only command in the next section.

---

## Asset upload

Default path: update `gh_assets` only. Do not deploy `gh_backend` or `gh_media` unless their Motoko sources changed and a backend upgrade is required.

From a verified `out/` (Path A copy, or a finished Path B `build:ic`):

```bash
cd /Users/jl1013/Documents/NIT/ICP/gamerholic
export DFX_WARNING=-mainnet_plaintext_identity
# Confirm out/ is still the IC build (no lqy7q) immediately before this:
grep -l lqy7q out/_next/static/chunks/*.js
dfx canister install gh_assets --network ic --mode upgrade --no-asset-upgrade --yes
```

`--no-asset-upgrade` skips rebuilding and reinstalling the asset-canister wasm; it only syncs the files in `out/`. `--mode upgrade` is required so state is not wiped.

If you are building on the Mac (Path B) and want one command that builds then uploads:

```bash
npm run deploy:ic:assets
```

That script is `build:ic` followed by the same `dfx canister install … --mode upgrade --no-asset-upgrade`. It is safe only when the Mac can actually finish `build:ic`. It is not safe to run after a Path A copy, because it would rebuild.

Watch the install: it should not print a long `npm run build` of its own. After it finishes, confirm `out/` was not rewritten (wallet chunk hash and file mtimes should still match the build you verified). Then run the [post-deploy checklist](#post-deploy-verification).

---

## Backend upgrade (only when needed)

Use this only when `canisters/backend/main.mo` (or media) changed and an upgrade is actually required. Assets-only deploys skip this section.

1. **Stable-variable compatibility.** Diff the Motoko stable types against the version currently on mainnet. If the upgrade would drop, rename, or reshape stable variables incompatibly, **stop and report**. Do not install.
2. Build and typecheck locally first: `dfx build gh_backend` (local replica is fine; this does not touch mainnet).
3. Record module hashes:

   ```bash
   dfx canister --network ic info gh_backend   # hash before
   dfx canister --network ic info gh_media
   ```

4. Upgrade, never reinstall:

   ```bash
   export DFX_WARNING=-mainnet_plaintext_identity
   dfx deploy gh_backend --network ic --yes     # add gh_media only if it changed
   ```

   Do not run bare `dfx deploy --network ic`.
5. Record hashes after. Confirm `gh_assets` is unchanged if you did not mean to change it. Confirm `getIcpLedgerPrincipal` still returns the real ledger (`ryjl3-tyaaa-aaaaa-aaaba-cai`).
6. If something looks wrong, see [Rollback](#rollback). Do not reinstall to "fix" it.

---

## Post-deploy verification

Check both `https://u5jll-6qaaa-aaaab-qc2ja-cai.icp0.io` and `https://gamerholic.fun` (CDN / custom domain can lag).

- [ ] Key routes return 200: `/`, `/wallet/`, `/arcade/`, `/arcade/puzzle-poker/` (and `onchain/`, `tournament/` if those are in the build), plus any new arcade routes that shipped, `/shop/`, `/tournaments/`, `/teams/`, `/dashboard/`, `/.well-known/ii-alternative-origins`.
- [ ] Live JS does not contain the local backend id. From the box or any machine:

  ```bash
  B=https://u5jll-6qaaa-aaaab-qc2ja-cai.icp0.io
  curl -s "$B/wallet/" -o /tmp/w.html
  # download the /_next/static/chunks/*.js referenced by that page (and other routes)
  grep -l lqy7q /tmp/chunks/*.js    # must print nothing
  grep -l u2in7-tiaaa-aaaab-qc2jq-cai /tmp/chunks/*.js
  ```

- [ ] `getIcpLedgerPrincipal` is the real ICP ledger:

  ```bash
  dfx canister --network ic call gh_backend getIcpLedgerPrincipal --query
  # expect: (principal "ryjl3-tyaaa-aaaaa-aaaba-cai")
  ```

- [ ] `/wallet/` is the real wallet UI: page or chunk contains `Connect wallet` and `getMyDepositAccount`; the demo deposit string `rdmx6-jaaaa-aaaaa-aaadq-cai-suba-…` is absent.
- [ ] **Signed-in deposit address check** (read-only, no funds sent): sign in with Internet Identity on the live `/wallet/` page, copy the shown 64-hex Account ID, and confirm it matches

  ```bash
  dfx ledger account-id --of-principal u2in7-tiaaa-aaaab-qc2jq-cai --subaccount <user-subaccount-hex>
  ```

  for that user's deposit subaccount (owner = `gh_backend`, subaccount = the 32-byte padded caller principal). This check was still outstanding after the 2026-12-01 UI deploy.
- [ ] Record module hashes after, cycles remaining, and a short note in `HANDOFF-deploy-status.md`.

Do not run paid-table or withdrawal tests with real ICP as part of this checklist.

---

## Rollback

- **Assets:** keep the previous `out/` (or `out.tgz` + its sha256) from the last good deploy. Extract it over `out/`, verify it has no `lqy7q`, and re-run the install-only command (`dfx canister install gh_assets --network ic --mode upgrade --no-asset-upgrade`). That is a file-level rollback; the wasm hash may stay the same.
- **Backend / media:** install the previous wasm with `--mode upgrade` only. Do not reinstall. Stable state (balances, tables, claims) should survive a compatible code revert.
- If a bad asset build (local canister IDs) went live, treat it as urgent: re-upload a verified IC `out/` immediately. Users cannot reach the backend until that is fixed; funds are not moved by a broken frontend, but a confusing or unsafe wallet screen is still a real-ICP risk.

---

## Related notes

- [`HANDOFF-deploy-status.md`](./HANDOFF-deploy-status.md) — what is live, hashes, checklists from past deploys (§0b is the 2026-12-01 wallet UI deploy).
- [`runbook-deploy-smoke.md`](./runbook-deploy-smoke.md) — hardening / betable smoke tests. Its old `dfx deploy gh_assets` step is superseded by this file.
- [`URGENT-wallet-account-id-fix.md`](./URGENT-wallet-account-id-fix.md) — wallet Account ID background; the UI is live, the signed-in mainnet check is still open.
- [`mainnet-migration.md`](./mainnet-migration.md) — original canister IDs and II derivation env (historical). Use this file for how to deploy now.
