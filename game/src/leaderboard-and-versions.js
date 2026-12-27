// Leaderboard (round-robin) and version comparison, both computed live
// from the real duel engine — no hard-coded results anywhere.

import { runDuel } from './duel-engine.js';

/** Seeds every league duel is played on, fixed so tables are stable. */
export const LEAGUE_SEEDS = [11, 42, 97];

/**
 * Round-robin of all built-in bots: every pair meets on every league
 * seed, and each duel already plays the order sequence in both seat
 * orders (seats swapped, capacity reset). Returns one row per bot with
 * wins, draws, losses, league points (3 per win, 1 per draw) and the
 * average duel score, sorted by points then average score.
 */
export function roundRobinLeaderboard(bots, seeds = LEAGUE_SEEDS) {
  const rows = new Map(bots.map((b) => [b.id, {
    botId: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        const a = rows.get(bots[i].id);
        const b = rows.get(bots[j].id);
        a.played++; b.played++;
        a.scoreFor += log.totals[bots[i].id];
        a.scoreAgainst += log.totals[bots[j].id];
        b.scoreFor += log.totals[bots[j].id];
        b.scoreAgainst += log.totals[bots[i].id];
        if (log.draw) {
          a.draws++; b.draws++; a.points += 1; b.points += 1;
        } else if (log.winnerBotId === bots[i].id) {
          a.wins++; b.losses++; a.points += 3;
        } else {
          b.wins++; a.losses++; b.points += 3;
        }
      }
    }
  }
  const table = [...rows.values()].map((r) => ({
    ...r,
    averageScore: r.played ? r.scoreFor / r.played : 0,
  }));
  table.sort((x, y) => y.points - x.points || y.averageScore - x.averageScore);
  return { table, duels, seeds };
}

/**
 * Version comparison: version X and version Y each face the same three
 * opponents on the same seeds. Reports per-opponent totals for both
 * versions, the difference, and every single order whose result changed
 * between the X duel and the Y duel (same opponent, seed, playing and
 * order — only the version under test differs).
 */
export function compareBotVersions(versionX, versionY, opponents, seeds = LEAGUE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  let draws = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(versionX, opponent, seed);
      const duelY = runDuel(versionY, opponent, seed);
      scoreX += duelX.totals[versionX.id];
      scoreY += duelY.totals[versionY.id];
      if (duelX.winnerBotId === versionX.id) winsX++;
      else if (duelX.draw) draws++;
      if (duelY.winnerBotId === versionY.id) winsY++;
      else if (duelY.draw) draws++;

      for (let p = 0; p < 2; p++) {
        const roundsX = duelX.playings[p].rounds;
        const roundsY = duelY.playings[p].rounds;
        for (let r = 0; r < roundsX.length; r++) {
          const rx = roundsX[r];
          const ry = roundsY[r];
          // Compare from the tested version's point of view: did the
          // version win this order, and for how many points?
          const xWon = rx.winnerBotId === versionX.id;
          const yWon = ry.winnerBotId === versionY.id;
          const xPoints = xWon ? rx.points : 0;
          const yPoints = yWon ? ry.points : 0;
          if (xWon !== yWon || xPoints !== yPoints) {
            changedOrders.push({
              opponentId: opponent.id,
              seed,
              playing: p + 1,
              order: rx.order,
              size: rx.size,
              ceiling: rx.ceiling,
              xBid: rx.bids.find((b) => b.botId === versionX.id)?.bid,
              yBid: ry.bids.find((b) => b.botId === versionY.id)?.bid,
              xWon, yWon, xPoints, yPoints,
              swing: yPoints - xPoints,
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponentId: opponent.id,
      opponentName: opponent.name,
      scoreX, scoreY, difference: scoreY - scoreX,
    });
  }

  return {
    versionX: versionX.id,
    versionY: versionY.id,
    seeds,
    perOpponent,
    totalX, totalY,
    difference: totalY - totalX,
    winsX, winsY, draws,
    changedOrders,
  };
}
