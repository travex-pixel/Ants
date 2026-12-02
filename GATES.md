# Gate reports

## Phase 0: Walking skeleton — partly passed

| Criterion | Measured | Result |
| --- | --- | --- |
| No-scroll test at 12 viewports | 12 viewports x 4 states (rest, inspector, tools, confirm): no scrollable overflow, no control outside the viewport, no text under 12 px, no small touch target | Pass |
| Both text sizes | The Large text setting does not exist yet | Open |
| Identical hashes in Node, Chromium and Firefox | Node and Chromium identical after 5,000 ticks (hash 1359889038). Firefox is not installed in the build container. | Pass for two of three; Firefox open |
| Hashes over 100,000 ticks | Tested to 10,000 ticks in the suite | Open: extend in CI |
| Save, restore and continue matches an uninterrupted run | Identical hash after restore at tick 3,217 plus 4,000 ticks | Pass |
| 10,000 dots at 60 frames a second on the reference laptop | Not measurable here: the container renders with a software rasteriser (5 to 20 fps at 2x density). Tick cost is measured below. | Open: needs a real GPU |
| Instanced path confirmed | PixiJS 8.23 instanced geometry works; no console or shader errors | Pass |
| Installs and opens offline on Android | The service worker and manifest are not added yet | Open |
| Zero-allocation test on the tick | The tick loop allocates nothing by construction; the automated heap test is not written | Open |

## Phase 1: Surface foraging — automated criteria passed; awaiting the keeper's review

| Criterion | Target | Measured | Result |
| --- | --- | --- | --- |
| First trail within three minutes at 1x | 90% of 200 seeds | 200 of 200. First food reaches the nest at a median of 299 ticks (30 s); 90th percentile 393 ticks. | Pass |
| Traffic moves on after a source ends | Within one colony-day | 200 of 200 colonies still gather over 100 units on colony-day 3, after the starter insect is gone | Pass (proxy) |
| Short route preferred on a two-route world | Over 80% of traffic | The two-route test world is not built | Open |
| Tick at 2,000 ants | 2 ms or less | 0.077 ms headless on the build container (4 cores); 12,900 ticks a second | Pass, with the caveat below |
| Tick at 10,000 ants | 8 ms or less | 0.254 ms headless; 3,900 ticks a second | Pass, with the caveat below |
| Tick on the reference phone | 6 ms or less | Not measured: no phone | Open |
| Frame budgets | 60 fps laptop, 30 fps phone | Not measurable without a GPU | Open |
| Food conserved; no ant in stone | Always | Property tests pass over 12,000 and 8,000 ticks | Pass |
| WebAssembly decision | By benchmark | Not needed: the 10,000-ant tick is 30 times under budget | Decided: no |

Caveat on the tick numbers: this is Phase 1 only. There is no nest, brood, task allocation or
weather yet, and each will add cost. The headroom is large, but the budget is not yet proven
for the full simulation.

**Stop for the keeper's review.** Open the app on a laptop and a phone and judge: do trails
read, with the Trails lens and without it?

### What exists

- Deterministic engine: seeded streams, committed integer tables, 16.16 fixed-point movement,
  typed-array pools, state hash, serialise and restore.
- Real foraging: scouting, trail following with noise, loading, returning with a stamped trail,
  recruitment, renewable sugar plants, insects that fall and expire.
- Scent: active 16 x 16 tiles, time-sliced integer decay, a quarter-resolution footprint grid.
- Worker host with transferred snapshot buffers that are skipped, never queued.
- Renderer: procedural ground, stones, food, entrance; instanced ants with interpolation; Trails lens.
- Shell: five layout modes, full-bleed canvas, vitals from engine counters, time control,
  one-sentence inspector with Follow, three tools behind the Wild confirmation, keyboard map.

### Not built yet

The nest and the Below view (Phase 2); queen, brood, nutrition, roles, seasons (Phase 3); saves,
catch-up and the Recap (Phase 4); Observatory, Chronicle, marking, onboarding, light-theme
verification, accessibility pass (Phase 5); weather, predator, genetics, dynasty (Phase 6).
Offline install is also outstanding from Phase 0.
