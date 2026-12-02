# Decisions log

Deviations from the blueprint and choices it left open. Newest last.

| # | Decision | Reason | Alternative, and when to revisit |
| --- | --- | --- | --- |
| 1 | Phases 0 and 1 were built together in one 90-minute session, at the keeper's request ("make it quick"). | Time limit. | The gate reports below are written separately; anything not finished is listed as open, not passed. |
| 2 | `noUncheckedIndexedAccess` is off; `strict` is on. | Typed-array hot loops would need a non-null assertion on every read. | Turn on for `apps/web` only, in Phase 5. |
| 3 | The instanced-mesh path in PixiJS 8.23 is confirmed and used. Ants are one draw call; interpolation runs in the vertex shader. | Phase 0 spike succeeded in Chromium (WebGL 2). | The particle-container fallback was not needed. |
| 4 | Ants are drawn by a procedural signed-distance shader, not from a generated sprite atlas. | No texture, no atlas step, resolution-independent, still fully procedural. | An atlas if the fragment cost shows on phones. |
| 5 | The surface texture (stone, trail, food) is re-uploaded whole, four times a second, not as dirty tiles. | 1 MB at 4 Hz is small; dirty-tile upload is an optimisation. | Implement dirty tiles when a second scent layer is drawn (Phase 2). |
| 6 | Path integration is exact: a returning ant steers to the entrance with turn noise, but no accumulated position error. | Simplest correct behaviour for Phase 1. | Add distance-dependent error in Phase 3 tuning. |
| 7 | Outbound ants discount trail readings that point toward the nest. | A trail has no direction of its own; real foragers know which way home is. Without this, recruits oscillate. | None planned. |
| 8 | Recruitment by contact: a forager that returns with food rouses two resting nestmates. | Stands in for the zone stimulus of Phase 3, so trails recruit now. | Replaced by threshold task allocation in Phase 3. |
| 9 | Engine purity and the overflow ban are enforced by `scripts/check-rules.mjs`, not yet by ESLint and Stylelint plugins. | Same guarantee, a tenth of the setup time. | Port to lint plugins in Phase 5. |
| 10 | Zod is not installed yet. | Nothing crosses a trust boundary until save files exist. | Phase 4, with the save container. |
| 11 | Alarm scent, occupancy and spatial buckets are not allocated yet. | Nothing reads them before predators and crowding exist. | Phases 2 and 6. |
| 12 | The colony name is fixed ("Ember Hollow") and the colony restarts on reload. | Founding is Phase 3; persistence is Phase 4. | As planned. |
| 13 | Text tabs for Observatory and Chronicle are not shown. | They do not exist yet; a disabled tab would be decoration. | Phase 5. |
