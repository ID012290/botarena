// BotArena duel engine: the sealed-bid delivery-order discipline.
//
// Rules implemented exactly as the brief states them:
//   * a duel is exactly 30 delivery orders;
//   * each order needs 1-5 capacity units and pays at most 8-28 points
//     (the price ceiling);
//   * each bot starts each playing with 24 capacity units;
//   * on every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid
//     or pass;
//   * a bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the ceiling, and the bot still has
//     enough capacity for the order;
//   * the lowest valid bid wins the order; on equal bids the fixed seat
//     priority decides (seat 1, shown on every screen);
//   * the winner spends the capacity and earns its own bid minus cost;
//   * an order with no valid bid goes to nobody;
//   * the same order sequence is played twice with the seats swapped,
//     each bot starting again from 24 units; the higher total score
//     wins the duel and equal totals are a draw.
//
// Everything here is deterministic: the same seed and the same two bots
// always produce exactly the same duel log, byte for byte.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'seat-1'; // fixed: seat 1 wins equal bids

/** Hash any seed (number or string) to a uint32. */
export function seedToUint32(seed) {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small deterministic PRNG, identical in every browser. */
export function seededRng(seed) {
  let a = seedToUint32(seed);
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, generated from the seed alone. */
export function generateOrders(seed) {
  const rng = seededRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rng() * 5), // 1-5 capacity units
      ceiling: 8 + Math.floor(rng() * 21), // pays at most 8-28 points
    });
  }
  return orders;
}

export function orderCost(order) {
  return order.size * COST_PER_UNIT;
}

/**
 * Judge one submitted bid. Returns { valid, reason } where reason is a
 * stable machine-readable code the replay screen turns into words.
 */
export function validateBid(bid, order, capacityLeft) {
  if (bid === 'pass' || bid === null || bid === undefined) {
    return { valid: false, reason: 'pass' };
  }
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-integer' };
  if (capacityLeft < order.size) return { valid: false, reason: 'no-capacity' };
  if (bid <= orderCost(order)) return { valid: false, reason: 'at-or-below-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  return { valid: true, reason: 'valid' };
}

/**
 * The visible state a bot receives. It contains only what the rules let
 * a bot see: the order size, the price ceiling, its own remaining
 * capacity (plus public bookkeeping: which order this is, how many are
 * left, its seat and the duel seed, so a seeded bot stays replayable).
 * It never contains the opponent's bid or capacity.
 */
export function visibleStateForBot({ seed, playing, seat, order, capacityLeft, score }) {
  return {
    seed,
    playing,
    seat,
    orderIndex: order.index,
    ordersLeft: ORDERS_PER_DUEL - order.index + 1,
    orderSize: order.size,
    ceiling: order.ceiling,
    costPerUnit: COST_PER_UNIT,
    cost: orderCost(order),
    capacityLeft,
    score,
  };
}

/** Play one pass through the order sequence with fixed seats. */
export function playSequence({ seed, playing, orders, seat1Bot, seat2Bot }) {
  const seats = [
    { seat: 1, bot: seat1Bot, capacityLeft: START_CAPACITY, score: 0 },
    { seat: 2, bot: seat2Bot, capacityLeft: START_CAPACITY, score: 0 },
  ];
  const rounds = [];
  for (const order of orders) {
    const submissions = seats.map((s) => {
      const state = visibleStateForBot({
        seed, playing, seat: s.seat, order,
        capacityLeft: s.capacityLeft, score: s.score,
      });
      let bid;
      try {
        bid = s.bot.bid(state);
      } catch {
        bid = 'pass'; // a crashing bot passes; the duel stays replayable
      }
      const verdict = validateBid(bid, order, s.capacityLeft);
      return { seat: s.seat, botId: s.bot.id, bid: bid ?? 'pass', ...verdict };
    });

    const valid = submissions.filter((s) => s.valid);
    let winner = null;
    let decidedBy = 'no-valid-bid';
    if (valid.length > 0) {
      const lowest = Math.min(...valid.map((s) => s.bid));
      const tied = valid.filter((s) => s.bid === lowest);
      // Fixed seat priority: on equal bids seat 1 wins.
      winner = tied.find((s) => s.seat === 1) ?? tied[0];
      decidedBy = tied.length > 1 ? 'seat-priority' : 'lowest-bid';
    }

    let points = 0;
    if (winner) {
      const seatState = seats[winner.seat - 1];
      points = winner.bid - orderCost(order);
      seatState.capacityLeft -= order.size;
      seatState.score += points;
    }

    rounds.push({
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bids: submissions.map((s) => ({
        seat: s.seat, botId: s.botId, bid: s.bid, valid: s.valid, reason: s.reason,
      })),
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      decidedBy,
      points,
      capacityAfter: seats.map((s) => s.capacityLeft),
      scoreAfter: seats.map((s) => s.score),
    });
  }
  return {
    playing,
    seat1BotId: seat1Bot.id,
    seat2BotId: seat2Bot.id,
    rounds,
    scoreBySeat: seats.map((s) => s.score),
    capacityLeftBySeat: seats.map((s) => s.capacityLeft),
  };
}

/**
 * Run a full duel: the order sequence twice, seats swapped, capacity
 * reset to 24 for the second playing. Returns the complete duel log.
 */
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = playSequence({ seed, playing: 1, orders, seat1Bot: botA, seat2Bot: botB });
  const second = playSequence({ seed, playing: 2, orders, seat1Bot: botB, seat2Bot: botA });

  const totalA = first.scoreBySeat[0] + second.scoreBySeat[1];
  const totalB = first.scoreBySeat[1] + second.scoreBySeat[0];
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    seatPriority: SEAT_PRIORITY,
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
    },
    orders,
    playings: [first, second],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
    draw: totalA === totalB,
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Canonical JSON: stable key order, so hashes never depend on layout. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).filter((k) => k !== 'hash').sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** Short hash of a duel log (FNV-1a 64-bit style, 12 hex chars shown). */
export function duelLogHash(log) {
  const text = canonicalJson(log);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return (hex(h1) + hex(h2)).slice(0, 12);
}

/** Human words for why a round ended the way it did (replay screen). */
export function explainRound(round, nameOf) {
  const [b1, b2] = round.bids;
  const label = (b) => `${nameOf(b.botId)} (seat ${b.seat})`;
  const bidText = (b) => (b.bid === 'pass' ? 'passed' : `bid ${b.bid}`);
  const invalidWhy = {
    pass: 'passed',
    'not-integer': 'bid was not an integer',
    'no-capacity': `had less than ${round.size} capacity left`,
    'at-or-below-cost': `bid at or below cost ${round.cost}`,
    'above-ceiling': `bid above the ceiling ${round.ceiling}`,
  };
  if (!round.winnerBotId) {
    return `Nobody wins order ${round.order}: ${label(b1)} ${invalidWhy[b1.reason]}, ` +
      `${label(b2)} ${invalidWhy[b2.reason]}. No valid bid, so the order goes to nobody ` +
      `and no capacity is spent.`;
  }
  const winner = round.bids.find((b) => b.seat === round.winnerSeat);
  const loser = round.bids.find((b) => b.seat !== round.winnerSeat);
  const margin = `earns ${winner.bid} − cost ${round.cost} = ${round.points} points ` +
    `and spends ${round.size} capacity`;
  if (round.decidedBy === 'seat-priority') {
    return `Equal bids at ${winner.bid}: fixed seat priority gives the order to ` +
      `${label(winner)} in seat 1. ${nameOf(winner.botId)} ${margin}.`;
  }
  if (!loser.valid) {
    return `${label(winner)} ${bidText(winner)}, the only valid bid ` +
      `(${label(loser)} ${invalidWhy[loser.reason]}), so ${nameOf(winner.botId)} ` +
      `wins and ${margin}.`;
  }
  return `${label(winner)} ${bidText(winner)} undercuts ${label(loser)} at ${loser.bid}: ` +
    `the lowest valid bid wins, so ${nameOf(winner.botId)} ${margin}.`;
}
