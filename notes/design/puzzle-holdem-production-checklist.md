# Puzzle Hold'em — production checklist

**Last updated:** 26 Nov 2026. Status of the on-chain game, not the free practice
cabinet.

## Implemented and locally verified

| Area | Status |
| --- | --- |
| 2–9 seat FFA tables, side pots, eliminations, 10k chips | Implemented; 3-player and 2-player all-in run-outs tested |
| 2/4/8/16 single-elimination brackets, champion escrow payout | Implemented; 2-player free + 3 ICP paid bracket tested |
| Random time-blind escalation (4–7 min, +25–50%) | Implemented |
| Caller-scoped views, opaque full-deck tally offers | Implemented |
| Heartbeats, offline badge, one-shot 2-min reconnect grace | Implemented; online path tested, grace path compile-verified |
| Paid buy-in / match payout / bracket champion claim | Mock ledger + real-ICP 0.001 ICP mainnet table; winner paid, second claim rejected |
| Admin fee/ledger setters bound to `msg.caller` | Spoofed admin call rejected |
| Two-browser E2E: create, join, deal, 4 picks | Passing (`npm run test:e2e:poker`) |
| Mainnet deploy (free beta) | `gh_backend` + `gh_assets`, 2026-11-26 |
| Static export | Passing |

## Not ready

- **Full Saloon puzzle art** — on-chain offers use tally pips; the polished
  puzzle renderer lives in the game source and has not been ported to the
  on-chain page.
- **Real-ledger staging** — a 0.001 ICP mainnet table now passes end to end
  (real ledger memo limit exposed and fixed). A 3 ICP and bracket-champion
  real-ledger run is still recommended before high-stakes launch.
- **External audit** — not performed.
- **Mainnet deploy** — **done 2026-11-26** as a free beta (`gh_backend`
  `0x390e39…`, assets live), after the local mock-ledger and browser E2E.
  Mainnet paid tables remain disabled in practice until the real-ledger staging
  run and audit below are complete; the UI still exposes the free table path.
- **Keeper liveness** — if every client leaves, a table waits; a keeper must
  call `claimPokerTimeout`/`advancePokerTournament` for unattended operation.
- **Monitoring** — no alerts for stuck tables, failed payouts, or escrow drift.

## Deploy prerequisites

1. Real-ledger staging: point a staging backend at the ICP ledger, create a
   2-player 3 ICP table and a 2-player bracket with two real identities, and
   verify buy-in, match payout, champion payout, fees and idempotency.
2. External review of:
   - escrow subaccount derivation and refunds,
   - side-pot split/odd-chip behavior,
   - admin functions and upgrade migration,
   - presence/grace and timeout rules.
3. Browser E2E against the staging build for table and bracket flows.
4. Operational runbook: paused payouts, stuck table resolution, refunds,
   upgrade procedure, and a keeper process.
5. Then deploy `gh_backend` and `gh_assets`, verify `/arcade/puzzle-poker/onchain`
   and `/arcade/puzzle-poker/tournament`, and run one free table on mainnet.

## Test commands

```bash
# Local canister
dfx start --background
dfx deploy gh_backend --network local --yes
dfx deploy mockledger --network local --yes

# Game canister build
dfx build gh_backend

# Game unit tests (source archive)
cd /tmp/puzzle-holdem && npm test

# Browser E2E (needs a local-targeted static build served at 127.0.0.1:8899)
npm run test:e2e:poker
```

The E2E script needs a static export built with:

```bash
NEXT_EXPORT=1 \
NEXT_PUBLIC_IC_HOST=http://127.0.0.1:4943 \
NEXT_PUBLIC_IC_NETWORK=local \
NEXT_PUBLIC_DFX_NETWORK=local \
NEXT_PUBLIC_GH_BACKEND_CANISTER_ID=<local gh_backend id> \
npx next build
```

and served with `python3 -m http.server 8899` from `out/`.
