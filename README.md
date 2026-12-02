# ANTHILL

A living ant colony you keep. Browser-only, deterministic, and it never scrolls.

The full blueprint (strategy, UX, simulation spec, roadmap, engineering brief) is the
"ANTHILL — Master Product Strategy & UX Architecture" document. `GATES.md` records what has
been built and measured; `DECISIONS.md` records every deviation from the blueprint.

```sh
pnpm install
pnpm dev                 # run the app
pnpm test                # engine: determinism, save transparency, invariants, emergence
pnpm check:rules         # no scroll containers; pure engine
pnpm build && pnpm test:layout && pnpm test:determinism   # browser checks (need Playwright + Chromium)
pnpm bench               # ticks per second at 500 / 2,000 / 10,000 ants
pnpm gate                # Phase 1 emergence numbers over 200 seeds
```

URL parameters for now: `?seed=123&workers=2000`.

Layout: `packages/engine` (pure simulation, zero dependencies), `packages/protocol` (message
types), `apps/web` (worker host, WebGL renderer, React shell).
