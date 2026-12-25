# Selfish Gene Lab

Simulate the survival strategies described in *The Selfish Gene*, write your own in JavaScript, and change the world they live in.

**Live site:** https://4330cfheliochrome.github.io/selfish-gene-lab/

## Models

| Model | Chapter | Built-in strategies |
|---|---|---|
| Hawk–Dove | 5 | Hawk, Dove, Retaliator, Bully, Prober-Retaliator, Bourgeois, Paradoxical, Mixer |
| War of Attrition | 5 | Quitter, Waits 15, Waits 30, Break-Even, Poker Face, Any Time |
| Battle of the Sexes | 9 | Females: Coy, Fast, Hasty. Males: Faithful, Philanderer, Deceiver, Short Suitor |
| Reciprocal Altruism | 10 | Sucker, Cheat, Grudger, Forgiver, Sly Cheat, Wary |
| Prisoner's Dilemma | 12 | Tit for Tat, Always Defect, Always Cooperate, Grudger, Tit for Two Tats, Naive Prober, Remorseful Prober, Suspicious Tit for Tat, Random, Generous Tit for Tat, Pavlov, Gradual, Majority, Detective, Backstabber |

Some strategies come from later research or were made for this project rather than taken from the book.

Up to 8 strategies can compete at once.

## How it works

1. Every pair of strategies plays a match. Pairs that involve chance play 80 to 600 matches, and the scores are averaged into a payoff table.
2. Each generation, strategies that score better leave more offspring.
3. The page draws every individual and each strategy's share over time. The interface is monochrome: each strategy has its own creature shape, grey tone and line pattern, and light or dark follows the system.

Default payoffs follow the book, except Reciprocal Altruism and War of Attrition, where the numbers are ours. With them, Hawk–Dove settles at 7/12 (58%) Hawks, and the sexes circle around 5/6 Coy females and 5/8 Faithful males.

## Features

- **Scenarios:** ready-made setups, each with a note on what to watch for.
- **Living population:** every individual is a small creature that blinks, wanders and watches the pointer. A replaced one shrinks away and the newcomer pops in. On a grid they stay in their cells. If your system asks for reduced motion, everything stays still.
- **Map of every mix:** with random meetings and three strategies, or two in each sex, a map shows where selection pushes from any mix and the path taken so far. Select a point to move the population there.
- **Release:** add 5% or 25% of any active strategy while the simulation runs. With grid meetings, draw on the field.
- **Payoff table:** shows tournament averages and whether each strategy can be invaded. Results within the sampling error are marked "Too close to call".
- **Watch a match:** two creatures act out every move on a small stage, with a strip of all moves below. Select a number in the payoff table to open that match.
- **Average payoff:** shows how well the whole population is doing, not just who is winning.
- **CSV:** open **Show the numbers** to save every generation (the last 5,000 or so on long runs).
- **Keyboard:** Space plays or pauses, the right arrow steps, and R restarts.

## Write a strategy

Select **Write a strategy**, or **Copy and edit code** on a built-in one. A strategy is one function that returns a move:

```js
function decide(ctx) {
  if (ctx.turn === 1) return "cooperate";
  return ctx.theirs.at(-1); // copy the other player's last move
}
```

| Field | Meaning |
|---|---|
| `ctx.turn` | 1 on the first turn |
| `ctx.mine`, `ctx.theirs` | Earlier moves, oldest first |
| `ctx.memory` | An object to keep notes in during a match |
| `ctx.random()` | A number from 0 to 1, repeatable with the same seed |
| `ctx.rules` | The current payoffs (read only) |
| `ctx.resident` | `true` if you were here first (Hawk–Dove only) |
| `ctx.phase` | `"courtship"` or `"parenting"` (Battle of the Sexes only) |

The editor lists the moves each model allows. **Test** plays your code against every built-in strategy.

Strategies are saved in your browser. **Copy link** puts your settings and code in a link you can share.

### Safety

Strategy code runs in a Web Worker (a background thread). The page's Content Security Policy blocks its network access, and it is stopped after 4 seconds without progress. Code from a shared link runs only after you agree.

## Environment settings

- Payoffs and match length
- Population: 100 to 3,600 individuals
- Meetings: anyone, or only eight neighbours on a grid
- Chance of meeting your own kind
- Strength of selection, mutation, mistaken moves
- Chance: random births, or none. On a grid without chance, each cell copies its best neighbour.
- Random seed

## Development

Needs Node.js 22 or later.

```bash
npm install
npm run dev
```

| Command | Purpose |
|---|---|
| `npm test` | Run the engine tests |
| `npm run build` | Type-check and build into `dist/` |

| Path | Contents |
|---|---|
| `src/engine/` | Models, matches, evolution, analysis, links. No page code. |
| `src/worker.ts`, `src/runner.ts` | Run strategy code outside the page |
| `src/ui/`, `src/main.ts` | Interface |
| `.github/workflows/deploy.yml` | Tests, builds and deploys on every push to `main` |

## Deployment

One-time setup: repository **Settings → Pages → Source → GitHub Actions**. After that, every push to `main` publishes the site.

## License

[MIT](LICENSE)
