[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ID012290/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ID012290/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the [make.fun bounty](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

# BotArena — a replayable duel arena for autonomous bots

BotArena is a complete, offline browser app where two bot strategies bid
on delivery orders in sealed-bid duels. Developers use it to watch a
duel live, replay a loss order by order, check a round-robin
leaderboard, and compare two versions of their own bot on identical
tasks. Every screen is driven by the real duel engine — nothing is
hard-coded or mocked.

## How to open the app

The app is plain static files under `game/` with no build step and no
network requests. Serve that folder with any static HTTP server and open
it in desktop Chrome:

```sh
node serve.ts            # then open http://localhost:8080
# or: python3 -m http.server -d game 8080
```

(Chrome does not load ES modules from a `file://` page opened by
double-click, so use a local server; once loaded, the app itself makes
no network requests and uses no external fonts or scripts.)

## The duel rules

- A duel has exactly **30 delivery orders**. Each order needs **1–5
  capacity units** and pays at most **8–28 points** (the price ceiling).
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and
  their own remaining capacity, then submit one hidden integer bid, or
  pass.
- A bid is valid only if it is **above the bot's cost (3 points per
  capacity unit)**, **not above the ceiling**, and the bot has enough
  capacity left.
- The **lowest valid bid wins** the order. On equal bids the fixed seat
  priority decides: **seat 1 wins ties** (shown on every screen). An
  order with no valid bid goes to nobody.
- The winner spends the capacity and earns **its own bid minus its
  cost**.
- The same order sequence is played **twice with the seats swapped**,
  each bot starting again from 24 units. The higher total score wins
  the duel; equal totals are a draw.
- **Determinism:** the same seed and the same two bots always produce
  exactly the same duel log. The seed and a short hash of the duel log
  are shown large on the Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play the duel
   order by order with both bids, the winner, capacity left and running
   score visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through
   every order, with a plain-words explanation of why each order was
   won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both
   seat orders, on fixed league seeds), with wins, draws, losses,
   league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y against the
   same three opponents on the same seeds; see the total difference and
   every order whose result changed.
5. **Developer page** — the bot interface, plus JSON export and import
   of a full duel log (the import verifies the log's hash).

## Built-in bots

Six deterministic reference bots ship with the app:

| Bot | Strategy |
| --- | --- |
| Sprint | Bids cost + 1 to win volume on a thin margin. |
| Marge | Bids 75% of the way from cost to ceiling, for margin. |
| Taktik v1 | First version: fixed markup, ignores scarcity. |
| Taktik v2 | Adapts price to remaining capacity and orders left. |
| Sparsam | Only bids on rich orders; hoards capacity. |
| Zufall-fix | Seeded pseudo-random bid (replayable). |

## The bot interface

A bot is a JavaScript object with a `bid(state)` function. It receives
only the visible state and returns an integer bid or the string
`'pass'`:

```js
export const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  strategy: 'One line about how it plays.',
  bid(state) {
    // state.orderSize     1-5 capacity units needed
    // state.ceiling       price ceiling, 8-28 points
    // state.cost          3 points per unit * orderSize
    // state.capacityLeft  your remaining capacity (starts at 24)
    // state.ordersLeft    orders still to come, this one included
    // state.seat          1 or 2 (seat 1 wins equal bids)
    // state.seed          the duel seed (for seeded bots)
    if (state.capacityLeft < state.orderSize) return 'pass';
    return state.cost + 2; // must be > cost and <= ceiling
  },
};
```

The opponent's bid and capacity are never part of the state. A bid at
or below cost, above the ceiling, non-integer, or beyond your remaining
capacity is invalid and loses the order (the replay screen says why).

## How to add a bot

1. Write your bot object in `game/src/reference-bots.js` (or a new
   module it imports), following the interface above.
2. Add it to the `referenceBots` array.
3. Reload: it appears in the Arena and Replay pickers, joins the
   round-robin leaderboard, and can be picked as version X or Y in the
   version comparison. Keep it deterministic — derive any randomness
   from `state.seed` (see Zufall-fix) so replays stay exact.

## Duel-log JSON

The Developer page exports the full duel log (seed, orders, both
playings with every bid, totals, winner and hash) as JSON and imports
one back, verifying the embedded hash before opening it in Replay. A
log whose hash does not match its content is refused.

## Repository layout

- `game/` — the app: `index.html` at its root, ES modules under
  `game/src/` (`duel-engine.js`, `reference-bots.js`,
  `leaderboard-and-versions.js`, `developer-interface.js`,
  `arena-app.js`).
- `main.ts` — Node 22 entry program: copies `game/` and `screenshots/`
  to `/output` and writes `dossier.json` with the kit's `buildDossier`.
- `vendor/makefun-game.ts` — make.fun's game library, vendored unchanged.
- `screenshots/` — real captures of the running app (cover first).
- `serve.ts` — tiny local static server for trying the app.
- `LICENSE` — MIT.

No third-party libraries are used; the app is original code written for
this bounty.

## License

MIT — see `LICENSE`.
