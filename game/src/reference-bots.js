// The built-in reference bots. A bot is a plain object with an id, a
// display name, a one-line strategy note and a bid(state) function.
// bid receives the visible state (see visibleStateForBot in
// duel-engine.js) and returns an integer bid or the string 'pass'.
// Every bot here is deterministic: same state, same bid, every time.

import { seededRng } from './duel-engine.js';

function clampBid(state, wanted) {
  if (state.capacityLeft < state.orderSize) return 'pass';
  const bid = Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : 'pass';
}

/** Sprint: bids the lowest profitable price to win volume. */
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  strategy: 'Bids cost + 1 on every order it can carry — wins volume, thin margin.',
  bid(state) {
    return clampBid(state, state.cost + 1);
  },
};

/** Marge: bids for margin, close to the ceiling. */
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  strategy: 'Bids 75% of the way from cost to ceiling — fat margin, wins rarely.',
  bid(state) {
    return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.75);
  },
};

/** Sparsam: hoards capacity for small, rich orders. */
export const sparsamBot = {
  id: 'sparsam',
  name: 'Sparsam',
  strategy: 'Only bids when margin per unit is high; saves capacity for rich orders.',
  bid(state) {
    const marginPerUnit = (state.ceiling - state.cost) / state.orderSize;
    if (marginPerUnit < 2.2) return 'pass';
    return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.45);
  },
};

/**
 * Taktik v1: the first version — one fixed markup, no sense of scarcity.
 * Kept in the roster so the version comparison has a real before/after.
 */
export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik v1',
  strategy: 'Version 1: fixed markup of cost + 3, ignores capacity and orders left.',
  bid(state) {
    return clampBid(state, state.cost + 3);
  },
};

/**
 * Taktik v2: adapts to remaining capacity and orders left. When capacity
 * is plentiful relative to the orders remaining it bids low to keep
 * winning; when capacity is scarce it only spends it on rich orders and
 * asks a higher price for them.
 */
export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik v2',
  strategy: 'Version 2: adapts price to capacity scarcity and orders left.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0) return 'pass';
    // Average capacity we could spend per remaining order.
    const pace = state.capacityLeft / Math.max(1, state.ordersLeft);
    const scarce = pace < 0.9;
    if (scarce && headroom / state.orderSize < 1.6) return 'pass';
    const share = scarce ? 0.55 : pace > 1.6 ? 0.12 : 0.3;
    return clampBid(state, state.cost + Math.max(1, headroom * share));
  },
};

/**
 * Zufall-fix: seeded pseudo-random. The randomness comes only from the
 * duel seed, the playing, the seat and the order index, so a replay
 * reproduces every bid exactly.
 */
export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  strategy: 'Seeded pseudo-random bid between cost + 1 and the ceiling.',
  bid(state) {
    if (state.capacityLeft < state.orderSize) return 'pass';
    if (state.ceiling <= state.cost) return 'pass';
    const rng = seededRng(
      `zufall:${state.seed}:${state.playing}:${state.seat}:${state.orderIndex}`,
    );
    const span = state.ceiling - state.cost;
    return state.cost + 1 + Math.floor(rng() * span);
  },
};

/** Every built-in bot, in roster order. */
export const referenceBots = [
  sprintBot,
  margeBot,
  taktikV1Bot,
  taktikV2Bot,
  sparsamBot,
  zufallFixBot,
];

export function botById(id) {
  return referenceBots.find((b) => b.id === id) ?? referenceBots[0];
}

export function botName(id) {
  return referenceBots.find((b) => b.id === id)?.name ?? id;
}
