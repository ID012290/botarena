// Developer page support: the bot interface contract, plus JSON export
// and import of a full duel log.

import { duelLogHash } from './duel-engine.js';

/** The bot interface, as shown on the developer page. */
export const botInterfaceExample = `// A bot is a JavaScript object with a bid(state) function.
// It receives only the visible state and returns an integer
// bid, or the string 'pass'.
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
};`;

export const visibleStateFields = [
  ['orderSize', 'Capacity units this order needs (1-5).'],
  ['ceiling', 'Price ceiling: the most this order pays (8-28 points).'],
  ['cost', 'Your cost for this order: 3 points per unit. A bid must beat it.'],
  ['capacityLeft', 'Your remaining capacity. Each playing starts at 24.'],
  ['ordersLeft', 'Orders remaining in this playing, including this one.'],
  ['orderIndex', 'Which order this is, 1-30.'],
  ['seat', 'Your seat, 1 or 2. Equal bids go to seat 1 (fixed priority).'],
  ['playing', '1 or 2: the sequence is played twice, seats swapped.'],
  ['seed', 'The duel seed, so a pseudo-random bot stays replayable.'],
  ['score', 'Your running score in this playing.'],
];

/** Serialize a full duel log for export (stable, pretty-printed JSON). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/**
 * Parse and validate an imported duel log. Checks the format tag, the
 * 30-order / two-playing shape and that the embedded hash matches the
 * content, so a tampered or truncated log is refused with a reason.
 */
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not valid JSON.' };
  }
  if (!log || log.format !== 'botarena-duel-log/v1') {
    return { ok: false, error: 'Missing format tag "botarena-duel-log/v1".' };
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) {
    return { ok: false, error: 'A duel log must hold exactly 30 orders.' };
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2 ||
      log.playings.some((p) => !Array.isArray(p.rounds) || p.rounds.length !== 30)) {
    return { ok: false, error: 'A duel log must hold two playings of 30 rounds.' };
  }
  if (typeof log.hash !== 'string' || duelLogHash(log) !== log.hash) {
    return { ok: false, error: 'Hash mismatch: this log was edited or truncated.' };
  }
  return { ok: true, log };
}
