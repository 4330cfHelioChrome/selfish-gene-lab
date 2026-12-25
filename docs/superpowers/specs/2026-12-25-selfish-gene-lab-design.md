# Selfish Gene Lab: design

**Intent:** let anyone run the survival-strategy models described in *The Selfish Gene* and watch which strategies last. Users can write strategies in JavaScript and set the environment.

**Goals**
- Five models: Hawk–Dove and War of Attrition (ch. 5), Battle of the Sexes (ch. 9), Reciprocal Altruism (ch. 10), Prisoner's Dilemma (ch. 12).
- Every strategy, built-in or custom, is a `decide(ctx)` function. Built-ins can be copied and edited.
- Environment: payoffs, population size, well-mixed or grid neighbours, kin meeting, selection strength, mutation, mistakes, chance, seed.
- Show individuals, shares over time, the payoff table, and which strategies resist invasion.
- Show single matches move by move, let users release or draw strategies mid-run, and explain each scenario.
- Share a setup as a link. Host as a static site on GitHub Pages through Actions.

**Non-goals:** accounts, server storage, quoting the book.

**Constraints:** interface text in English. Custom code never freezes the page and never reaches the network. Code from a shared link runs only after the user agrees.

**Approaches**
1. Strategies meet in every generation, individual by individual. Faithful but slow with user code.
2. Play every pair once up front (repeated if random), then evolve from the payoff table. Fast, and the table itself is worth showing. **Chosen.**
3. Pure equations. Fast but cannot run user code.

**Decisions**
- TypeScript + Vite, no UI framework, CodeMirror for the editor.
- The interface and favicon are monochrome. Shape, tone and line pattern identify strategies.
- Individuals are drawn as creatures with eyes. They wander only where meetings are random, because position means nothing there. Reduced-motion settings stop all of it.
- User code runs in an inline Web Worker, which inherits the page's Content Security Policy (`connect-src 'none'`). It is stopped after 4 seconds without progress.
- Growth is exponential in payoff, divided by the payoff spread. The two sexes update alternately, so their cycle neither grows nor shrinks artificially.
- Book payoffs where the book gives them (win 50, injury 100, time 10; offspring 15, raising 20, courtship 3; tournament 5/3/1/0). Reciprocal Altruism and War of Attrition numbers are ours.
- Hawk–Dove pairs play once in each seat, so strategies can depend on who was there first.
- Invasion verdicts allow three standard errors when payoffs are sampled.
