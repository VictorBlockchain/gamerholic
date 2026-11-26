# Puzzle Hold'em — on-chain referee design

**Status:** single-table FFA sit-and-go implemented in `gh_backend` for 2–9
players: 10,000-chip stacks, 52-card offers, arbitrary ICP buy-in, randomized
time-blind escalation, side pots, issue reports. This is the canister-dealer
path that replaces host-reported results and player confirmations. See "Phase 1
implementation" below for what is and is not live.

---

## 0.1 Phase 1 implementation

The canister now owns a free heads-up table:

| Piece | Where |
| --- | --- |
| 2–9 seat table / seat / hand state, side pots, eliminations | `canisters/backend/main.mo`, `PokerTable` |
| `raw_rand` shuffle, Fisher–Yates with `Random.Finite` | `pokerShuffle`, `pokerBegin` |
| Opaque full-deck offer with tally puzzles (no card id in the view) | `pokerMakeOffer`, `getPokerTableView` |
| Hole/board picks, turn order, 5-minute prototype clock | `submitPokerPick`, `claimPokerTimeout` |
| Preflop/flop/turn/river betting, fold/check/call/bet/raise/all-in | `submitPokerBet` |
| Standard all-in; unmatched excess is returned at showdown | `pokerApplyBet`, `pokerEndHand` |
| All-in run-out: board picks continue, betting is skipped | `pokerApplyPick`, `pokerAdvance` |
| 7-card evaluator, split pots | `pokerBest`, `pokerEval5`, `pokerEndHand` |
| Arbitrary ICP buy-in per player; match payout only when one player owns all chips | `createPokerTable`, `joinPokerTable`, `claimPokerTablePrize` |
| 10,000 chips, 50/100 base blinds, +25–50% every 4–7 minutes (randomized per table) | `pokerCurrentBlinds`, `blindGrowthBps`, `blindIntervalNs` |
| Game id + paid-table issue report; admin console queue | `reportPokerIssue`, `getPokerIssues`, `PokerIssuesPanel` |
| Presence heartbeat, offline badges and one 2-minute reconnect grace | `checkInPokerTable`, `lastSeen`, `graceUsed` |
| Cancel/refund before the match starts | `cancelPokerTable` |
| Client page | `/arcade/puzzle-poker/onchain` |

Tested on a local replica with two identities: two complete hands, a fold, a
3 ICP-shaped buy-in path (free-mode local), an all-in/call with 5,000-chip
stacks and a run-out to a 10,000/0 match, a third principal receiving `null`
views, and a one-shot winner claim. The action clock is 5 minutes in the
prototype.

**Paid staging:** a local mock ICP ledger (`canisters/mockledger`) was used to
exercise the 3 ICP buy-in/6 ICP pot path end to end: create/join debited each
play subaccount, the winner claimed once, the winner received 89%, the platform
10% and the vault 1%, and a second claim returned "Already paid out". The
ledger principal is now admin-only, and the legacy admin setters are bound to
`msg.caller` as well as the admin address text (a spoofed admin address is
rejected).

**Presence model:** the canister cannot see WebSocket disconnects. Clients send
`checkInPokerTable` every 20 s (and on tab focus); a seat is offline after 45 s
of silence. If an offline seat is on the clock, `claimPokerTimeout` grants one
2-minute reconnect grace before auto-acting; the view shows offline seats and
the grace state. A reconnecting client keeps its seat and can resume from the
on-chain state; no re-buy is needed. If every client leaves, the table waits
until someone pokes it (a keeper process is the remaining liveness piece).

**Bracket tournaments:** a 2/4/8/16-player single-elimination bracket creates
one free two-seat table per match, records winners from finished tables, creates
the next round when both feeders are known, and pays the champion from the
tournament escrow. Tested locally for a 2-player free and a 2-player 3 ICP paid
bracket (champion claim 89%, platform 10%, vault 1%). Nine-player group play is
still the single-table FFA, not a bracket.

**Browser E2E:** `npm run test:e2e:poker` drives two independent browser
contexts (separate local Ed25519 identities) against a local static build served
on 127.0.0.1:8899: sign in, create a free table, join, deal and make four hole
picks. It caught a real bug: `PokerTableSummary` declared `online`/`graceUsed`
fields the canister does not return, so the summary query failed to decode and
the second browser never saw the Join button. Fixed.

**Not built yet / production blockers:** full Saloon puzzle art, external audit,
mainnet deploy, and a real (non-mock) ledger staging run
orchestration, the paid path exercised against a live ICP ledger (no ledger in
the local replica), per-action or per-table cycle billing, the full Saloon
puzzle art (offers are tally pips), commit–reveal, browser end-to-end tests, an
external audit, and a mainnet deploy. The single-table 2–9 FFA is implemented;
multi-table tournament mode is not.

---

## 0. The privacy boundary (read first)

On ICP, canister state is **not** a public blockchain ledger like Ethereum.
There is no explorer that lists canister memory, and data is only exposed by the
methods the canister implements. A caller-scoped `getTableView` can keep one
player from reading another player's hole cards.

But “on-chain” is not confidential either:

- Every subnet node holds a replica of the canister's memory. Node providers can
  read plaintext hole cards while the hand is live.
- The canister's controllers can upgrade it to expose state. In a
  platform-operated game, the operator is already trusted with the game; the
  node providers are an additional set of infrastructure operators.
- A commit–reveal at showdown proves the deck after the fact; it does **not**
  hide cards during the hand. Hiding live cards from node providers requires
  cryptography (mental poker / threshold encryption), a trusted off-chain
  dealer, or confidential hardware — none of which is a drop-in feature here.

So there are two honest options:

| Model | Who can see hole cards during the hand | Trust assumption | Complexity |
| --- | --- | --- | --- |
| Canister dealer, plaintext state, caller-scoped views | Players see their own; other players cannot (via methods); subnet nodes and the operator can | Subnet/operator honesty (stronger than a random host, weaker than cryptography) | Medium |
| Off-chain dealer + on-chain commitments/escrow | Only the dealer and each player; nodes see commitments/ciphertexts | Dealer honesty + commit/reveal verification | Medium |
| Mental poker / threshold encryption | No single party | Cryptographic protocol | Research-grade |

For a platform-run game with normal stakes, the first model is a reasonable
step up from a host browser. For high-stakes or trustless play, keep the cards
off-chain or use a cryptographic protocol; do not put plaintext hole cards in
canister state and call it private.

---

## 1. Verdict

The instinct is right: a turn-based card game can run on ICP with the canister
as the authority. Each player submits their own action; the canister owns the
deck, validates the action, updates the table and computes the winner. Payout
can then be automatic and no seated player needs to confirm anything.

There are three important corrections to the sketch:

1. **Players submit actions, never game state.** A full-state submission lets a
   client rewrite stacks, cards, pot or turn. The canister keeps the state; the
   client sends `{ table, hand, seq, pick(cardId) }` or `{ …, bet(kind, amount) }`.
2. **The canister deals and offers the cards.** If a player may submit any card
   id, they will submit the ace they want. The canister holds a shuffled deck
   and a per-turn offer; a pick is legal only if it is in that offer.
3. **Don't debit ICP per action through the ledger.** A ledger transfer costs
   0.0001 ICP and an update round-trip; one action's compute is far cheaper.
   Charge a table/entry fee or an internal action credit, then top up cycles in
   batches. Cycles are not ICP; the canister converts ICP to cycles through the
   CMC (`deposit_cycles`).

---

## 2. What the canister owns

Per active table:

- seats: principal, stack, committed, folded/all-in, hole cards;
- full shuffled deck (private), board, burn cards;
- the current per-turn offer (the only cards a pick may name);
- pot, current bet, min-raise, actor, action deadline;
- hand number, street, phase, version/seq;
- transcript of actions for audit/replay;
- buy-in escrow subaccount and payout markers.

The client's `GameState` becomes a **view** of this, not the authority. The local
React engine stays useful for CPU practice and for rendering a view, but a paid
table runs the Motoko state machine.

---

## 3. Action API sketch

```motoko
type TableId = Text;
type Seat = Nat8;

// Buy-in: deposit to the table escrow (or debit the user's play subaccount).
joinTable(tableId : TableId, seat : Seat) : async Result;
startHand(tableId : TableId) : async Result;            // raw_rand shuffle, first offer
submitPick(tableId, hand : Nat32, seq : Nat32, offerIndex : Nat8) : async Result;
submitBet(tableId, hand, seq, kind : BetKind, amount : ?Nat) : async Result;
claimTimeout(tableId, seat : Seat) : async Result;      // permissionless poke
settle(tableId) : async PayoutResult;                   // canister computes winner
getTableView(tableId) : async TableView;                // caller-scoped query
```

- `offerIndex` is better than `cardId`: the view shows a puzzle per offered
  card without revealing which card it is; the canister maps the index to the
  card. A modified client still has to solve the puzzle to know what it is
  picking, same as a human.
- `seq` (or `version`) rejects duplicate/stale actions after retries.
- Each action is one update call; the canister checks `msg.caller` against the
  acting seat, the turn, the deadline and the action's legality.

---

## 4. Hidden information

- `getTableView` is caller-scoped: the acting caller sees its own hole cards,
  the board, the pot, its offer and public seat state; other hole cards and the
  deck are omitted. A non-seated caller sees only public state.
- Never expose the deck, the burn cards or future offers in any query.
- The puzzle params for the offer are sent without card ids; the canister maps
  `offerIndex -> cardId` after the pick.
- Queries are for display; all money decisions use update-call state. A query
  response from one replica is not a settlement authority.
- Subnet node providers and the operator can read canister memory (see §0).
  Caller-scoped views hide cards from other players, not from infrastructure.
  For high-stakes tables, use the hybrid model: cards stay off-chain, with a
  per-hand deck commitment and a showdown reveal the canister verifies.

---

## 5. Randomness

- `RawRand` from the management canister inside `startHand`; never a client seed.
- Fisher–Yates with rejection sampling (unbiased), fresh per hand.
- Optional commit–reveal: publish `H(seed)` before hole cards, reveal at
  showdown, store the seed for replay. The canister can also mix player entropy
  so the operator cannot pick a favourable deck.
- Puzzles: generate deterministically from the card + hand seed, or store a
  template and fill parameters. The generator must be deterministic and cheap.

---

## 6. Timers and absence

Canisters do not wake themselves. Options, in order of simplicity:

1. **Lazy timeout:** any participant (or the winner) calls `claimTimeout`; the
   canister checks `now > deadline`, applies a fold/auto-pick, and continues.
   A stalled table only moves when someone pokes it, which is enough because
   the remaining players have an incentive to poke.
2. **Keeper service:** a small off-chain process calls `claimTimeout` for
   expired seats. It cannot change state; it only supplies liveness. Cheap and
   reliable.
3. **Heartbeat:** the canister scans active tables on a timer. Continuous
   cycles, and it must be bounded so a few slow tables cannot burn the balance.

A timeout during a pick auto-takes a random offered card (or folds, depending on
the rule); a timeout during betting folds the seat. A player who leaves never
freezes the pot: after the deadline the table resolves.

---

## 7. Winner and payout

- The canister evaluates the seven-card hands at showdown, builds side pots from
  `totalCommitted`, and determines the winner. No host report, no confirmation.
- Payout reads the table's escrow subaccount and pays winner/host/platform/vault
  with the existing native ICP helpers. The winner is a principal the canister
  derived, not a caller-supplied address.
- Disputes become software-bug/admin cases, not a normal settlement path.
- A refund path handles a table that cannot start or is cancelled before the
  first hand.

---

## 8. Cost and cycles

- An update call for one action is a fraction of a cent in cycles; a whole hand
  is small. A ledger transfer per action is not: it adds 0.0001 ICP and an
  extra async round-trip, and makes every pick feel slow.
- Recommended: **table entry fee** (or buy-in rake) covers the table's cycles;
  the canister's cycles are topped up in batches. If per-action billing is a
  product requirement, keep an internal credit per principal and debit that,
  then settle/convert periodically.
- Storage is the other cost: active table state is small; completed tables
  should be archived to a compact result row and dropped from the hot map.
- Add a maximum table duration/actions and a stale-table sweeper.

---

## 9. UX changes

- The moving 30 Hz rail becomes a **turn-based offer**: the canister publishes
  8–12 cards (opaque puzzle faces), the player picks one within a deadline
  (e.g., 20 s). This is a deliberate trade: on-chain finality is ~1–2 s.
- Betting is turn-based with a visible clock. Disconnects auto-fold or auto-pick
  at the deadline.
- Optimistic UI can animate the chosen card immediately, then reconcile with
  the update result; a rejected action snaps back.
- The existing `offer`/`viewFor`/`getView` primitives are the right protocol
  shape; the paid mode would talk to the canister instead of the local reducer.

---

## 10. Comparison with CBL

CBL cannot run a 30 Hz simulation on-chain; it uses a trusted Node court service
that computes the score, and the canister trusts the relayed score plus the
opponent's confirmation. Puzzle Hold'em is turn-based, so it can move the rules
themselves on-chain and remove that trust anchor. That is the main advantage of
this game for a wagered mode.

---

## 11. Phased build

1. **Table skeleton:** create/join table, seat principals, escrow, `raw_rand`
   shuffle, deal hole cards, offer, `submitPick`, timeout, `getTableView`.
   No betting yet; prove seat auth, views and picks.
2. **Betting + evaluator:** preflop/flop/turn/river state machine, min-raise and
   all-in rules, side pots, Motoko hand evaluator, showdown winner. Port the
   existing TS engine's tests as Motoko tests or a replay harness.
3. **Money:** buy-in debit, payout, rake/fee split, cancellation/refund,
   idempotency, upgrade migration.
4. **Privacy hardening:** per-hand deck commitment, showdown reveal, encrypted
   transport of hole cards to each player, and a decision on whether the
   canister may hold plaintext cards at all. If not, move the deal to a trusted
   dealer and keep only commitments/escrow on-chain.
5. **Product:** puzzle offer rendering, clocks, reconnect, table list, admin
   tools, load/cost tests, audit. Then wire `/arcade/puzzle-poker` paid tables.

The first phase is the one to build next; it answers the "can the canister deal
and validate a pick" question with real code before porting the whole engine.

---

## 12. Database-backed alternative

A database is **storage, not an authority**. Storing the table in Postgres or
Supabase does not by itself make the game fair; the rules still have to run in a
server that validates actions and decides what each player may see. The useful
architecture is:

```
clients ── WebSocket ──> authoritative game service ──> Postgres/Supabase
                              │
                              └── referee principal / result report ──> canister escrow
```

- The **service** owns the deck, turn order, timers and validation. It can run
  the moving rail at 30 Hz and accept a pick at a server timestamp, so the
  current reflex feel can be preserved.
- The **database** persists tables, hands, actions, deadlines, results and
  audit events; it lets the service restart/reconnect without losing a hand.
- The **canister** holds buy-ins and pays out. The service reports the result as
  a registered referee principal (or the canister accepts a result only after a
  challenge window); it should not hold the pot.
- Clients never write game state directly. If Supabase RLS lets a client write
  `hands` or `seats`, that client can cheat. All writes go through the service;
  the DB is service-role only.

### What this buys

| Property | DB-backed service | Canister dealer |
| --- | --- | --- |
| Real-time rail / reflex | Yes (server can simulate) | No (turn-based offer) |
| Latency per action | Milliseconds | ~1–2 s update call |
| Cards visible to other players | No (per-player views) | No (caller-scoped queries) |
| Cards visible to infrastructure | Service/DB admins, cloud provider | Subnet node providers, operator |
| Cost per action | DB + server | Cycles |
| Settlement trust | Service/operator | Canister rules |
| Audit | Event log; optional on-chain commitments | On-chain state |

A DB server can also encrypt hole cards at rest and keep them out of logs, but
the service must decrypt them to deal and evaluate, so the operator/cloud admin
is still in the trust set. That is the same class of trust as a casino's dealer,
not cryptographic privacy.

### Settlement and audit

- Keep the money on-chain: buy-in debits to a table escrow; the service reports
  the winner; the canister pays. A compromised service key can misreport a
  result, so use a dedicated referee principal, caps, monitoring, and an admin
  pause/refund path.
- Anchor each hand's deck commitment and transcript hash on-chain (or in a
  public append-only log). The service reveals the deck at showdown; anyone can
  verify the commitment and replay the transcript. This does not make the
  service trustless, but it makes cheating detectable and disputes evidence-based.
- If the service disappears, the canister still holds the escrow; an admin
  timeout/refund path returns funds. The DB is not the money authority.

### Timers and abandonment

The service owns deadlines: `setTimeout` plus a persisted `deadline_at`, and a
worker that auto-folds or auto-picks expired turns. Reconnect reads the latest
view. A player who leaves is folded by the service, not blocked on a
confirmation. This is the CBL court pattern.

### Risks

- Service compromise or a leaked referee key can forge results.
- DB compromise exposes hands (encrypt at rest, restrict access, rotate keys).
- Operational complexity: WebSocket scaling, reconnect, idempotency, worker
  leases, migrations.
- It is not trustless; players trust the operator. That is acceptable for a
  platform-run game, not for a "provably fair" claim.

### Recommendation

For a paid Puzzle Hold'em that keeps the current real-time rail, the DB-backed
service is the best fit: it preserves gameplay, keeps hands off-chain, and is
far cheaper/faster than per-action canister calls. Use the canister for escrow,
payout and an on-chain commitment/audit trail, with a registered referee
principal reporting results. Choose the canister dealer only if you are willing
to make card selection turn-based and accept node-provider visibility. Choose
mental poker only if trustless privacy is a hard requirement.

---

## 15. Privacy decision (v1)

For the platform-operated version, the canister is trusted with the deck. Views
are caller-scoped, so other players cannot read a seat's hole cards through the
API; subnet node providers and the operator can read live canister memory. That
is an explicit, documented trust assumption, not cryptographic privacy.

Commit–reveal at showdown is useful for audit but does not hide cards during
play. If trustless privacy becomes a requirement, the options are an encrypted
off-chain dealer with on-chain commitments, or mental poker / threshold
encryption; neither is in this version. Do not market v1 as provably private or
suitable for high-stakes untrusted operation.
