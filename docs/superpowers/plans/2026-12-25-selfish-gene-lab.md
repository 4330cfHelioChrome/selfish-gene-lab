# Selfish Gene Lab Implementation Plan

**Goal:** build and deploy the simulator in the design doc.
**Architecture:** pure engine (`src/engine`) with no DOM; a worker that plays strategies and returns a payoff table; UI (`src/ui`) that evolves and draws.
**Tech stack:** TypeScript, Vite, Vitest, CodeMirror, Playwright for browser checks.
**Spec:** `docs/superpowers/specs/2026-12-25-selfish-gene-lab-design.md`

## Review focus
- Infinite loop in user code: stopped and named, page stays usable.
- Misspelled move or missing `decide`: message says which strategy, which turn and what is allowed.
- Shared link with code: nothing runs before consent.
- Broken or truncated link: defaults load with a notice.
- All sliders at zero: treated as equal shares.

## Tasks
- [x] 1. `engine/rng.ts`, `engine/types.ts`, `engine/models.ts`: models, rules, built-in strategies. Tests: book payoffs for Hawk–Dove (-25/50/0/15) and the sexes.
- [x] 2. `engine/payoff.ts`: `compile`, `buildTable`. Tests: error messages, seeded repeatability.
- [x] 3. `engine/evolve.ts`: `createPopulation`, `step`. Tests: settles at 7/12 hawks; sexes orbit 5/6 and 5/8; grid keeps size.
- [x] 4. `engine/analysis.ts`, `engine/share.ts`. Tests: stability verdicts; link round trip and rejection of bad input.
- [x] 5. `worker.ts`, `runner.ts`, `ui/*`, `index.html`: interface. Browser check: every review-focus line.
- [x] 6. `deploy.yml`, `README.md`: test, build, deploy on push to `main`.
