# Crypto Ballers League cabinet

The Arcade catalog links to /arcade/cbl/. The cabinet uses public/cbl for rendering and the Node service in this directory for online matches and the CBL leaderboard. Gamerholic’s existing arcade fee and prize flows are separate.

## Local play

Run Gamerholic with npm run dev from the repository root. In this directory, use Node 22.13 or newer and run:

```sh
npm ci
npm test
PORT=8520 CBL_ORIGINS=http://localhost:3020,http://127.0.0.1:3020 CBL_LEDGER=off npm start
```

Visit http://127.0.0.1:3020/arcade/cbl/. In a phone browser the match fills the viewport, with touch controls over the court. Desktop uses keyboard controls and an on-screen key guide.

- **Arcade Run** plays a five-minute server-controlled bot match with equal base movement and shot ratings. When the cabinet is opened from Gamerholic (`?host=arcade`), the in-game button asks the platform for a paid insert instead of starting a free run: the platform debits `$0.25` of ICP at the on-chain USD rate, opens an attempt, and starts the run with that attempt id. The setup below still allows free practice from a standalone cabinet.
- **Authoritative results** are served at `GET /result?attempt=<id>` (or `?match=<id>`) for Arcade Run rooms only, with a same-host/`CBL_ORIGINS` CORS check. Gamerholic reads this instead of trusting a browser-posted score. A run ends at the horn (`final`) or by an explicit `arcadeSubmit` from the cabinet (`manual`); forfeits and disconnects never qualify. One attempt can play once — replaying an attempt that already has a result is refused. Tap **Burst** or press **Shift** for a sprint. Higher Speed increases sprint strength and duration, with a four-second recharge per baller. Completed runs rank by points scored, then point differential, then earliest submission. The free CBL board appears in League. CPU practice runs locally.
- **Heads Up** lets two players create or join an invite room in the game. Both ready up before tip-off. Opened from a Gamerholic challenge (`?challenge=`) or a tournament fixture, the cabinet transmits `challengeRoom` instead: the room code is derived from the challenge id, seat 0 is the challenge creator, seat 1 the opponent, and the result carries `challenge` plus `seatPrincipals`. `GET /result?challenge=<id>` returns the latest meeting for that challenge so the platform can report it.
- **Cups** creates four- or eight-player free elimination tournaments. Share the cup code, join, then open a matchup when both opponents are online. Both teams ready up. A winner advances automatically, including on a forfeit. A tied fixture can be replayed. A filled bracket locks its roster.
- **Lineups** are XFT players. The platform admin sets a Dexsta Lead Label name (Moderator → Fees → CBL collection); the cabinet loads that collection from the signed-in player's linked Afta wallet, shows each XFT's art and minted attributes, and the player picks two before an insert or a Heads Up/Tourny fixture. The cards travel to the court service with the match, are re-clamped there, and drive the simulation: Shoot = makes, Speed = stride + burst, Dunk = finishes, Block = rim contests, Jump = reach, Attack/Defense = steals. No label configured = demo mode (CPU only, random demo ballers).
- **Locker** still asks the same-origin Gamerholic parent to read the linked portfolio and resolve minted attributes for display. To show wallet skill balances, set NEXT_PUBLIC_CBL_ATTRIBUTE_LEDGERS at frontend build time to a JSON object mapping lowercase skill names (jump, shoot, dunk, block, speed, attack, defense) to their ICRC ledger canister IDs; gameplay uses the minted traits, not the ledger balances. Standalone play (no platform lineup) keeps the loaner roster.
- **Profile** tracks matches under the CBL account. Gamerholic’s session supplies the portfolio view. CBL does not treat a principal sent by a browser as proof of account identity.

## Tourny bracket

Platform tournaments with exactly four or eight players get a CBL bracket: the host calls `openCblBracket(id)` from the tournament page, which creates one heads-up challenge per round-1 fixture in join order. Players accept their fixture challenge and play it in the cabinet. `reportCblFixture(id, round, position, matchId)` then derives the winner from the settled challenge and advances the round exactly once; the final completes the tournament. `getCblBracket(id)` is the read used by both surfaces. Verify the whole flow locally with:

```sh
dfx start --background
./integrations/cbl/scripts/bracket-smoke.sh
```

## Hosting

Serve the cabinet as part of the normal Gamerholic static build. Route /court to the separately hosted WebSocket service over WSS, or set a cbl-service meta tag in public/cbl/index.html to its secure URL. Configure CBL_ORIGINS for the exact Gamerholic origin, CBL_DATA for durable SQLite storage and run a single match service against that database. Without the service, CPU practice is available. The iframe header exception applies only to cbl/index.html and permits same-origin framing.

Match results are stored locally even if optional ICP ledger settlement is disabled. To enable settlement, configure the ledger canister, network and authorized dfx identity for the service before enabling the worker.
