# Puzzle Hold'em: Handoff Note
_Updated Nov 26, 2026, 2:00 PM ET. All work paused here to save weekly usage._

## Links
- Game build agent: https://cursor.com/agents/bc-91990126-2379-537d-8c7b-9d74fde37da5 (game source in its own repo, main branch)
- Gamerholic integration agent: https://cursor.com/agents/bc-b365acd5-25e0-53d3-92ce-a5a6b5cba36a (opens a PR against `fix/canister-payout-hardening`)
- Latest standalone build: `puzzle-holdem.html`
- Vendor source archive: `puzzle-holdem-src.tar.gz`

## Done
- [x] Texas Hold'em engine for 2 to 9 seats: blinds, side pots, all-ins, showdown, seedable and replayable state
- [x] Animated card slider: plain and easy puzzle cards mixed on the hole-card deal; flop, turn, and river picked in turns from puzzle cards that get harder each street
- [x] Full betting rounds: preflop, then 3 picks for the flop, bet, turn pick, bet, river pick, final bet (fixed CPUs going all-in preflop)
- [x] CPU opponents with personalities and a skill rating (they can misread puzzles)
- [x] Saloon Classic deck with one consistent art style, plus a pluggable deck system for future decks
- [x] Clear pick-turn banner, glowing seat for the picker, dimmed slider when it isn't your pick, picked card flies to the table
- [x] Opponents' hole cards fly face-down and stay hidden until showdown (new card back)
- [x] Bet panel redesign: Fold, Call, and Raise; the Raise sheet has −/amount/+, a slider, and Min, ½ Pot, Pot, All-in. Stays above host overlays, and the table no longer squishes
- [x] Showdown review panel (winner banner, best 5 highlighted, one pot line per player) and hand history (H button)
- [x] Card zoom for board cards, hole cards, and review cards; press-and-hold peek
- [x] Hand scoring audited (8,000 random hands matched a reference scorer)
- [x] Chips animate to the bet spot, sweep into the pot pile, and side pots get their own piles
- [x] Starting chip option (1k/2k/5k/10k, auto-scaled blinds, blind schedule) and host-driven multiplayer API
- [x] Gamerholic-ready packaging: mount API, React wrapper, host adapter, ICP asset-canister friendly build
- [x] Puzzle IQ stat and "You grabbed X" feedback

## In progress
- [x] Bigger pot-to-winner animation: chips arc to the winner, stack rolls up, glow and sparkle, split and side pots in order, plays before the review panel
- [ ] Gamerholic integration PR _(paused before any commit or PR; resume the integration agent to finish it)_:
  - [ ] Heads-up battles and challenges with an ICP buy-in plus a creator-set starting stack (1,000 / 5,000 / ...)
  - [ ] Game room battles (2 to 9 real players)
  - [ ] Bracket tournaments using heads-up matches
  - [ ] NEW group tournament format: single-table sit-and-go (3 to 9 players), rising blinds, top-finisher payouts if the backend supports them
  - [ ] Real-time sync, hidden-card fairness (opponents' devices can't read cards), secure winner reporting
  - [ ] Review the PR, test locally, then deploy (nothing deploys to mainnet automatically)

## Gamerholic integration: what was done per mode (paused, uncommitted)
Everything below exists only on the integration agent's machine. None of it is committed or pushed, and there's no PR. Resume that agent to keep it.

**Built, shared by every mode**
- [x] Game vendored into `src/games/puzzle-holdem/` (with the latest pot animation), with multiplayer action hooks added to `GameApp` and the React wrapper
- [x] `src/lib/puzzle-holdem/config.ts`: match settings encoder (starting chips, opening blinds, rising blind schedule, payout split in basis points)
- [x] `src/lib/puzzle-holdem/view.ts`: per-player view that strips opponents' hole cards before anything is synced, a public action log, a timeout action for players who don't act, and the finishing order
- [x] `src/lib/puzzle-holdem/local-table.ts`: a local demo table for testing without the canister
- [x] `logic.test.ts` unit tests (imports being fixed when paused)

**Designed but not built yet**
- [ ] `canisters/backend/PuzzleReferee` Motoko module (it was being written when paused). The canister acts as dealer and keeps the deck seed private behind a commitment hash. Every action is signed by the acting player's principal and logged on-chain. A payout needs every seated player to agree on the finishing order and the transcript hash of the canister's own log, so one client can't fake a win. Known gap: the canister doesn't replay the poker itself, so two players colluding could still lie.
- [ ] Wiring in `main.mo` through new, upgrade-safe methods (open match, commit seed, submit action, settle), keeping match settings in a separate stable map so `ChallengeInfo` doesn't change
- [ ] Registering Puzzle Hold'em in the games list, plus the create forms and play pages

**Heads-up battles and challenges**
- [x] Settings designed: the creator sets the ICP buy-in and, separately, the chip stack (1,000 / 5,000 / ...). Blinds scale to the stack. The config encoder is written.
- [ ] Challenge create form and play page not built. Payout would use the existing challenge flow once the referee is wired in.

**Game room battles (2 to 9 players)**
- [x] The same engine, per-player card hiding, and timeout handling cover 2 to 9 seats
- [ ] Room create form, room play page, and the room join and report hooks not built. Payout stays winner-take-all through the existing room flow.

**Bracket tournaments**
- [x] Plan: each bracket match is a Puzzle Hold'em heads-up match, using the existing heads-up bracket flow
- [ ] Nothing bracket-specific built yet

**Group tournament (new sit-and-go, 3 to 9 players)**
- [x] The agent found that Gamerholic already has `group_pot` tournaments, and that `distributeTournamentPrizesNativeICP` already pays several winners by basis points, so top-finisher payouts can reuse it without a new payout path
- [x] Rising blind schedule and payout split helpers written. Busted-player detection is designed.
- [ ] Sit-and-go create form, table page, and settlement into the multi-winner payout not built

## Suggested enhancements
- [x] 1. Picture puzzles back in the new style (clover, golf bag, juggler, "FORE!" scenes as real illustrations in the Saloon Classic frame)
- [ ] 3. Puzzle IQ ranks and leaderboards (accuracy and reaction time, ranks like Greenhorn, Sheriff, Card Sharp)
- [ ] 4. Daily puzzle run: free 60-second solve mode with a daily leaderboard
- [x] 5. Tutorial table: one guided hand teaching each puzzle type
- [x] 6. Emotes and quick table chat
- [ ] 7. More decks _(Neon deck started, not committed)_ (Neon/Cyber, Pirate, Gamerholic-branded) with their own puzzles and art
- [ ] 8. Spectator mode and shareable replays

## Future update (on hold)
- [ ] 2. Choose 1 of 2 for board picks. The picker first locks one of two slider cards, so picking becomes a strategic and bluffable choice. Parked until it's clearer how it should feel.

## Where things stand (paused Nov 26, 1:58 PM ET)
- Game repo main has 3 new commits: `854cc57` turn and river scene pictures, `20b50a7` guided practice hand, `6c85eb7` seat emotes and canned chat.
- The standalone `puzzle-holdem.html` and the source archive predate those 3 commits. Rebuild them when work resumes.
- The integration agent had built the Puzzle Hold'em config, view, and test files and was writing `PuzzleTable.mo`. None of it was committed or pushed, and no PR exists yet.
- Not started: 3 ranks and leaderboards, 4 daily puzzle run, 8 spectator and replays. 2 is still on hold.

## Known gaps
- Real ICP wagering needs the integration's hidden-card and result-reporting design reviewed before mainnet.
- Room payouts are winner-take-all unless the backend gains multi-winner payouts.
