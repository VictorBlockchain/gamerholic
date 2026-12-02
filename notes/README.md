# Gamerholic notes

Local design and handoff notes for this repo. Code, `.git`, env, and `.dfx` are not updated from these files.

## Urgent (pending)

- [Wallet account ID fix](design/URGENT-wallet-account-id-fix.md) — backend and the real wallet UI are live as of 2026-12-01. Still pending: a signed-in mainnet check that the shown deposit Account ID matches `dfx ledger account-id`. PRs only against `fix/canister-payout-hardening`; never push to the user's branch.

## Deploy

- [Deploy gamerholic to IC mainnet](design/DEPLOY-mainnet.md) — canonical build and upload procedure for `gh_assets` (and a backend upgrade when needed). Supersedes `dfx deploy gh_assets` and `npm run deploy:ic`.

## Handoffs

- [Puzzle Hold'em handoff](puzzle-holdem-handoff.md)
- [Hardening program / deploy status](design/HANDOFF-deploy-status.md) — also the index for `notes/design/`.

## Design docs

All other design, audit, tranche, and runbook notes live in [`design/`](design/).
