# Puzzle Hold'em — vendor source

`puzzle-holdem-src.tar.gz` is the standalone source archive delivered for the
Gamerholic integration (Vite + React, engine, UI, tests, and the Saloon deck).

The playable cabinet build lives at `public/puzzle-poker/index.html`; it is a
self-contained static bundle, copied from the same delivery, so the arcade page
`/arcade/puzzle-poker/` can embed it without a build step in this repo.

To ship a newer game build:

1. Extract the archive and `npm ci && npm run build` in it.
2. Copy the generated `dist/index.html` to `public/puzzle-poker/index.html`.
3. Copy `dist/icon.svg` and `dist/manifest.webmanifest` alongside it.
4. Rebuild the site (`npm run build:ic` / `npm run deploy:ic:assets`).

The cabinet route is `src/app/arcade/puzzle-poker/page.tsx`; the shell and its
mobile portrait full-screen behaviour live in
`src/components/arcade/puzzle-poker-cabinet.tsx` and its `.module.css`.
`public/.ic-assets.json5` must keep the `SAMEORIGIN` framing exception for
`puzzle-poker/index.html`.

## Hardening patch

`hardening.patch` applies to the source archive above. It is already reflected
in the shipped `public/puzzle-poker/index.html` build.

```bash
tar -xzf puzzle-holdem-src.tar.gz -C /tmp/puzzle-holdem
cd /tmp/puzzle-holdem
git init -q .        # patch needs a git index for --check; or use `patch -p1`
git apply /path/to/hardening.patch
npm ci && npm test && npm run build
```

What it changes:

- Local tables seed from `crypto.getRandomValues` (`newSeed`), not
  `saloon-${Date.now()}`. A funded/hosted table must still pass a seed that the
  authoritative host generated and committed; this patch only fixes local play.
- Host `postMessage` events go to `options.parentOrigin` (default: the page's own
  origin) instead of `"*"`, so the seed/transcript are not broadcast to an
  arbitrary embedding site.
- `HYDRATE` is ignored unless the host opts in with `allowHydrate: true`;
  snapshots replace stacks and cards wholesale.
- Host mode (`driver: "host"`) rejects any `PICK` outside the 12-card rail
  `offer`; local free play keeps the full rail. `viewFor(state, seat)` and the
  mount handle's `getView(seat)` return a per-seat snapshot with the deck,
  opponents' hole cards, the pick transcript and non-offer puzzles removed.
- Adds tests for fresh 128-bit seeds, forged off-offer picks in host mode and
  seat-view masking.

It does **not** add a referee, per-seat views, or pick validation — those need
the server-authoritative dealer described in the review.
