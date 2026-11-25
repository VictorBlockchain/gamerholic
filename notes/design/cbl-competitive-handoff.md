# CBL competitive handoff

**Status as of November 25, 2026.** Crypto Ballers League is fully wired into the Gamerholic High Score Arcade: a paid Arcade Run cabinet, Heads Up launched from platform challenges, platform tournaments with a CBL fixture bracket, and XFT-backed players with collection attributes that drive the simulation. Records live in two places by design: the **court service** owns the authoritative match result, and the **platform** owns the challenge, arcade board, tournament and lineup records.

Deep design, review notes and the remaining hardening plan: [`cbl-arcade-integration.md`](./cbl-arcade-integration.md).
Court/cabinet setup: [`../../integrations/cbl/README.md`](../../integrations/cbl/README.md).

---

## 1. What shipped

| Mode | Platform behaviour | Record of truth |
| --- | --- | --- |
| **High Score Arcade** | `/arcade/cbl/` is a paid cabinet in the arcade catalog. Insert is **$0.25 priced in USD, paid in ICP** (amount derived on-chain). Five-minute server-run CPU game; the score is submitted manually ("Submit score now") or automatically at the horn. Board pays the **top ten players whose score you did not beat** (ties count), declining weights 37/24/15/9/6/4/2/1/1/1; a new high score refunds the insert. | Court result read back by attempt id (`GET /result?attempt=`); settlement in the platform arcade ledger |
| **Heads Up** | Challenge detail has **Play in CBL**. The cabinet seats the two players (creator = home seat 0), runs the match, reads the court result and reports it through the existing participant **submit → confirm** flow. | Platform challenge for invitation/membership/outcome; court result for score + winner |
| **Tournys** | Tournament → Bracket shows a **CBL Tourny bracket**. Host starts it (4 or 8 players, join order); each fixture is a heads-up challenge played in CBL; **Record result** derives the winner from the settled fixture challenge and advances exactly one round, one fixture at a time. | Platform tournament roster + CBL fixture layer on the canister; fixture challenge for the match |
| **Players** | Admin sets a Dexsta Lead Label name/id. The cabinet loads that collection from the signed-in player's Afta wallet, shows XFT art + minted attributes, and the player picks **two ballers** before any arcade insert, Heads Up or Tourny fixture. | Wallet ownership for eligibility (client-verified today); lineup cards drive the court simulation |
| **Demo mode** | No collection label set (or unreadable): the cabinet offers only a free **Demo run vs CPU** with random demo ballers. Paid inserts, Heads Up and Tournys are unavailable. Demo results are tagged and never rank. | — |

Everything else in CBL still works: standalone CPU practice, invite rooms, ranked queue, cup codes, replays, reconnect (45 s server-side absence forfeit), rematches.

---

## 2. How the pieces connect

```
Challenge / tournament fixture ──► ?challenge=<id> ──► cabinet ──► cbl:challenge ──► court room (seats pinned)
Arcade: platform session (attempt id) ─► USD→ICP debit ─► cabinet ─► cbl:insert ───► court Arcade Run (server clock)
                                                                          │
                                          final / manual submit ──────────┤
                                                                          ▼
                       GET /result?attempt=|challenge=|match=  ──► verify ──► platform record
                                                                          ├─ arcade: settle + top-10 payout
                                                                          └─ challenge: report → confirm → settle
```

- **Attempts.** A platform secure session id is the arcade attempt; a challenge id is the Heads Up attempt. The court refuses a second run for a spent arcade attempt and serves only the latest meeting for a challenge.
- **Seats.** A challenge room's code is derived from the challenge id, so both principals meet without exchanging a code. Seats are positional (`seat 0 = creator`), pinned server-side.
- **Lineups.** Two cards per seat travel with the launch, are re-clamped by the court (1–99, exactly two distinct players), and drive the simulation: Shoot = makes, Speed = stride + burst, Dunk = finishes, Block = rim contests, Jump = reach, Attack/Defense = steals.
- **Demo.** Without a collection the cabinet skips the insert and starts a free CPU demo with random ballers; demo results are excluded from the CBL board.

---

## 3. Canister surface added for this integration

| Function | Purpose |
| --- | --- |
| `debitCblInsertNativeICP(gameId)` | Paid insert; ICP amount derived on-chain, not client-supplied |
| `getCblInsertPolicy()` | USD price, ICP/USD rate, derived e8s, paused flag |
| `setArcadeInsertUsdMicros` / `setArcadeIcpUsdMicros` | Admin: insert price (USD) and ICP/USD rate (0 pauses) |
| `getCblPlayerLabel` / `setCblPlayerLabel` | Admin: player collection ("" = demo mode) |
| `getTournamentParticipants(id)` | Roster in join order (seeding + eligibility) |
| `openCblBracket(id)` | Host/admin: create round-1 fixtures for a 4/8-player tournament |
| `reportCblFixture(id, round, position, matchId)` | Derived winner from the settled fixture challenge; idempotent; advances once |
| `getCblBracket(id)` | Rounds of fixtures + champion |

Also fixed: challenge ids are now unique within a message (`chal-<ns>-<n>`). Previously every fixture created in one message shared an id and overwrote the previous fixture.

Bracket state (`cblBracketRounds`, `cblFixtureWinners`, `cblFixtureReceipts`) is mirrored across upgrades. The legacy `advanceTournament`/`getCurrentBracketMatches` path was left untouched — it still cannot represent rounds and is intentionally unused by CBL.

---

## 4. Operating it

**Admin (Moderator → Fees).**
1. **CBL collection** — Lead Label name (or numeric id). Empty = demo mode. Save.
2. **CBL insert price (USD)** — default $0.25; **ICP/USD rate** — refresh when ICP moves. 0 pauses paid inserts.
3. Existing arcade knobs still apply: platform cut bps (default 1.5%) and cabinet submit fee.

**Deploy checklist.** Nothing from this work is deployed yet.
1. `dfx deploy gh_backend --network ic` — new methods above; no state migration needed (all new state).
2. Rebuild/deploy `gh_assets` with `NEXT_PUBLIC_CBL_SERVICE_URL=https://<court-host>`.
3. Run the court service with `CBL_ORIGINS=https://gamerholic.fun`, durable `CBL_DATA`, `CBL_LEDGER=off` (no CBL ledger in use) behind WSS; it must be reachable from the browser for `/result`.
4. Smoke: one paid Arcade Run, one two-account Heads Up, one 4-player Tourny, and a demo-mode run with the label cleared.

> **Deployed 2026-11-25** (`c116d44`): `gh_backend` upgraded to `0xdfe1f874…` and `gh_assets` re-uploaded with the showcase. The court service is **not hosted yet** and `NEXT_PUBLIC_CBL_SERVICE_URL` was not baked, so production currently only supports the cabinet's local CPU practice. Host the court service, rebuild assets with that env, then set the collection label and ICP rate. Details: [`HANDOFF-deploy-status.md` §0](./HANDOFF-deploy-status.md#0-cbl-competitive-integration--deployed-2026-11-25).

---

## 5. What remains

| # | Item | Why it matters |
| --- | --- | --- |
| 1 | **Seat credentials.** `bindCblPlayer` + a canister-issued, short-lived launch credential verified by the court service. | Today the court trusts the `principal` string the cabinet sends. A third party can claim a seat (denial, not theft); the platform's confirm/dispute gate still protects money. |
| 2 | **Challenge auth.** `submitScoreEx`, `confirmScore` and `disputeChallenge` accept caller-supplied identities. | Without `caller == principal`, no service-authenticated auto-final is meaningfully stronger than a participant claim. |
| 3 | **Lineup attestation.** Lineups (ownership + attributes) are platform-supplied; the court only clamps. | A crafted payload could field better numbers than the wallet owns. Sign the card set (or verify ownership server-side) before seating. |
| 4 | **Legacy bracket.** `getCurrentBracketMatches` misreads rounds and `advanceTournament` is unguarded. | Non-CBL tournaments show a broken bracket in the platform UI. Retire or fix it. |
| 5 | **Forfeit-aware winner.** The challenge winner is derived from the score, so a forfeit where the leaver led can settle the wrong way. | The cabinet flags the conflict before reporting; add an explicit winner or a forfeit-aware report. |
| 6 | **Local escrow bookkeeping.** Local credited escrow exceeds on-chain escrow by the platform cut. | Claims are capped on-chain, so they can fail. Reconcile from treasury events or move prize accounting on-chain. |
| 7 | **Image hosting / sprite assets.** Player art must be hotlink-friendly `http(s)`; `data:` URLs are stripped (4 KB WS frame cap). The collection should publish background-free sprites — spec and validation checklist in §8. | Today the card image is still drawn as the body. Once the consumer lands, the court will prefer `sprite`, then a trait-rendered baller, then a cropped headshot. |
| 8 | **Cross-application acceptance** against staging with two real sessions (secure WSS, persistent SQLite, allowed origins). | The automated suites are game/service-level; the two-browser flows have not been run. |

---

## 6. Verification

**Automated (green in this session).**

- `npx tsc --noEmit` — clean.
- `npm run build` — clean; `/arcade/cbl` prerenders.
- `dfx build gh_backend` — compiles (pre-existing warnings only).
- `cd integrations/cbl && npm test` — **30/30**, including challenge rooms (seat pinning, third claimant refused, reconnect, rematch latest result), paid arcade attempt binding, manual submit, lineup validation, and attribute effects (Shoot makes, Speed sprint, Dunk/Block contest, Jump reach, Attack/Defense steals), plus demo runs staying off the board.
- `integrations/cbl/scripts/bracket-smoke.sh` against a local replica — **22 assertions**: 4- and 8-player brackets, unique fixture ids, duplicate/out-of-range reports, tie stays open, 2-player bracket refused, champion and completion.

**Not yet run.** Browser-level flows (picker art/attributes, insert, two-account Heads Up, a full Tourny in the UI). Manual acceptance steps are listed in [`cbl-arcade-integration.md` §7](./cbl-arcade-integration.md).

---

## 7. File map

| Area | Where |
| --- | --- |
| Cabinet + paid arcade + Heads Up UI + picker | `src/components/arcade/cbl-cabinet.tsx`, `cbl-lineup-picker.tsx`, `src/app/arcade/cbl/page.tsx` |
| CBL client transport, collection, result verification | `src/lib/arcade/cbl.ts`, `cbl-players.ts` |
| Admin config | `src/lib/ic/cbl-config.ts`, `src/lib/ic/fees-service.ts`, `src/components/moderator/moderator-console-view.tsx` |
| Challenge / tournament launch points | `src/components/challenges/challenge-detail-view.tsx`, `src/components/tournaments/tournament-detail-view.tsx`, `src/lib/ic/tournament-service.ts` |
| Court service | `integrations/cbl/server/service.cjs` (`challengeRoom`, `arcade`, `/result`), `match.cjs`, `lineup.cjs`, `arcade.cjs` |
| CBL game client | `public/cbl/online.js`, `game.js`, `court-rules.js` |
| Canister | `canisters/backend/main.mo` (arcade policy, label, CBL bracket, unique challenge ids), `src/lib/ic/idl.ts`, `src/lib/ic/canisters.ts` |
| Tests / smoke | `integrations/cbl/server/*.test.cjs`, `integrations/cbl/scripts/bracket-smoke.sh` |

---

## 8. Player sprite brief — for the collection art pipeline

**Status.** Spec for the collection art pipeline. The platform consumer (metadata `sprite` + admin URL template + the fallback chain) is a follow-up code change; today the cabinet still draws the full card image as the body.

**Problem.** The XFT `image` is a composed card: background, scene, pattern, frame and often a full-body render at card scale. The court draws a ~58×82 px cutout anchored at the player's feet. Using the card image directly reads as a floating rectangle (that is what the current build does), and cropping cannot remove an illustrated background.

**Decision.** The collection art pipeline produces **one transparent, full-body sprite per token**, generated from the same layered renderer with the **Background, Scene and Pattern layers disabled**. The existing `image` stays as the card art (picker, result card, celebrations); the sprite is what runs on court.

Everything below is the contract the game will consume. If you can also emit the 16 trait values per token as JSON, tell us — the game can then render the same baller procedurally with no raster at all. For now, sprites are the deliverable.

### 8.1 Sprite spec

| Property | Requirement |
| --- | --- |
| Format | PNG with alpha (or WebP with alpha), sRGB, straight (not premultiplied) alpha |
| Canvas | **512 × 768** (4× the on-court draw box), transparent 4–8% margin on all sides |
| Camera | Full body, head to shoes, neutral idle stance, **facing screen-right** (the game mirrors the sprite for the left-hand team) |
| Scale | **Identical across the whole set** — same camera distance and character height, so two tokens side by side look like the same league. The Portrait Height Boost trait may vary height by at most ±5% |
| Anchor | Shoes touch the bottom of the trimmed content, horizontally centered |
| Exclude | Background, scene, pattern, ground/shadow, outer stroke/ring, card frame, name, rarity banner, watermark, text |
| Edges | Clean alpha with no white/black halo (check on both dark court `#17152e` and light `#f4f2ff`) |
| Weight | ≤ 150 KB per sprite after optimization; immutable filenames (token id or content hash) |
| Fidelity | Character must match the card exactly — shell/jersey/accent/shoes colours, hair, head module, eyewear, sleeve, wristbands, height |

Do **not** replace the card `image` with the cutout: the picker and result views use the card art. Add the sprite as a separate URL.

### 8.2 Naming and delivery

Preferred — put the sprite URL in the token metadata next to the existing fields, keeping `image` as the card:

```json
{
  "name": "Baller #1234",
  "image": "https://…/card/1234.png",
  "sprite": "https://…/sprite/1234.png",
  "attributes": [ { "trait_type": "Shell", "value": "#a9dcff" }, … ]
}
```

Fallback — publish a predictable URL the admin can point at, e.g.
`https://cdn.example/cbl/sprites/{tokenId}.png` with `{tokenId}` substituted per token.

Hosting requirements: HTTPS, no auth, hotlink-friendly (IC raw gateways already send `access-control-allow-origin: *`), immutable cache headers. The game loads a sprite lazily only for the two chosen players, so a per-token file is fine; no manifest is required if the URL is in metadata or templated.

### 8.3 What the game will do with it (pending consumer change)

1. **Sprite** — if `sprite` (or the admin template) resolves, draw it at the player's position: height scaled by the height trait, width from the sprite's aspect ratio, **feet at the player's ground point**, mirrored for the left team. The game draws a soft shadow under the player and (optionally) a team-coloured ring at the feet — so the sprite must not include either.
2. **Trait-rendered body** — no sprite, but the card carries the art traits → the game reconstructs the baller with its own renderer (`Shell`, `Jersey`, `Accent`, `Shoes` matched by hex value; `Head Module`, `Eyes`, `Hair`, `Headband`, `Arm Sleeve`, `Shoe Cut`, `Eyewear`, `Wristbands` by name; height from the boost trait). Background-free by construction.
3. **Headshot medallion** — anything else: circular crop of the card image drawn as a badge/head, never the full card as the body.

Animation today is a pose bob and slam lean; a single static sprite is enough. A 2-frame run/dunk sheet can come later — keep the same canvas, facing direction and feet anchor so it drops in.

### 8.4 Validation checklist (run per sprite, then spot-check the set)

- [ ] Opening the PNG shows the baller with **transparent** surroundings; no background, scene, frame or text.
- [ ] No light/dark halo when drawn on `#17152e` and on `#f4f2ff`.
- [ ] Feet at the bottom edge of the content, body centered, full body visible, facing right.
- [ ] Same camera and scale as the other tokens; no token looks zoomed in or tiny.
- [ ] Colours and accessories match that token's card.
- [ ] Loads over HTTPS with CORS, ≤ 150 KB, correct `image/png` `Content-Type`.
- [ ] At actual court size (58×82 CSS px, 4× DPR) the character is still readable — squint test on a phone.

**Self-check harness.** Save one sprite locally and open this snippet; it draws the sprite at the exact on-court size on the court colour, plus a light-swatch row to spot halos:

```html
<body style="margin:0;background:#17152e">
<canvas id="c" width="360" height="200"></canvas>
<script>
  const img = new Image(); img.src = "sprite.png";
  img.onload = () => {
    const ctx = document.getElementById("c").getContext("2d");
    const h = 82, w = h * img.naturalWidth / img.naturalHeight;   // same rule as the game
    ctx.drawImage(img, 20, 100 - h, w, h);                        // feet at y=100
    ctx.fillStyle = "#f4f2ff"; ctx.fillRect(140, 100 - h, w, h);  // light backdrop
    ctx.drawImage(img, 140, 100 - h, w, h);
    ctx.fillStyle = "#d9ff68"; ctx.fillRect(20 + w/2, 0, 1, 200); // centre line
    ctx.fillStyle = "#9b96b8"; ctx.font = "11px sans-serif";
    ctx.fillText(`${img.naturalWidth}×${img.naturalHeight} → ${w.toFixed(1)}×${h} px`, 20, 120);
  };
</script></body>
```

Pass condition: the sprite sits on the ground line at y=100 with the shoes touching it, is vertically centred on the line, and shows no halo on either backdrop.

### 8.5 Why not remove backgrounds at runtime

It is technically possible for IC-hosted art (raw gateways send permissive CORS, so the canvas is not tainted), but it needs a segmentation model or service in the game frame on every match — megabytes, latency and variable quality. A one-off transparent render from the source generator is both cheaper and better. If the collection ever needs to ingest *third-party* art without sprites, do that removal as a batch job and cache the cutouts, never at play time.

*This document replaces the original gap analysis. That analysis is preserved in [`cbl-arcade-integration.md` §1](./cbl-arcade-integration.md), which also carries the design rationale and per-mode decisions.*
