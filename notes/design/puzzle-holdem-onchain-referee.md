# Puzzle Hold'em — on-chain referee design

**Status:** design note, not implemented. This is the canister-dealer path that
would replace host-reported results and player confirmations.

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
