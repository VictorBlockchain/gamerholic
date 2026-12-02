export const VERSION = 1;
export const DIRECTIONS = ['West', 'East', 'North', 'South'];
export const TILES = Array.from({length: 7}, (_, a) =>
  Array.from({length: 7 - a}, (_, offset) => [a, a + offset])).flat();

export const validGoal = goal => Number.isSafeInteger(goal) && goal > 0 && goal % 5 === 0;
const pips = id => TILES[id][0] + TILES[id][1];
export const exposed = state => state.ends.map((end, lane) => ({ ...end, lane }))
  .filter(end => end.open && end.tile !== null &&
    (end.tile !== state.spinner || state.mainUsed < 2))
  .map(end => ({ ...end, value: end.pip * (end.double ? 2 : 1) }))
  .filter((end, index, ends) => !end.double || ends.findIndex(other => other.tile === end.tile) === index);
export const exposedTotal = state => exposed(state).reduce((sum, end) => sum + end.value, 0);

export function moves(state, tile) {
  if (!TILES[tile]) return [];
  if (!state.board.length) return [-1];
  return state.ends.flatMap((end, lane) => end.open && TILES[tile].includes(end.pip) ? [lane] : []);
}

export function newMatch(count, goal, random = Math.random) {
  if (![2, 3, 4].includes(count) || !validGoal(goal)) throw new Error('Choose a positive multiple of five.');
  const state = { count, goal, scores: Array(count).fill(0), round: 0, sequence: 0 };
  deal(state, Math.floor(random() * count), random);
  return state;
}

function deal(state, lead, random) {
  const yard = TILES.map((_, id) => id);
  for (let i = yard.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [yard[i], yard[j]] = [yard[j], yard[i]];
  }
  const size = {2: 9, 3: 7, 4: 5}[state.count];
  Object.assign(state, {
    round: state.round + 1, turn: lead, hands: Array.from({length: state.count}, () => yard.splice(0, size)),
    yard, board: [], ends: [], spinner: null, mainUsed: 0, passes: 0, phase: 'play', last: null
  });
}

export function availability(state, seat) {
  const turn = state.phase === 'play' && state.turn === seat;
  const stuck = turn && !state.hands[seat].some(tile => moves(state, tile).length);
  return { draw: stuck && state.yard.length > 0, pass: stuck && !state.yard.length };
}

function place(state, tile, lane) {
  const [a, b] = TILES[tile];
  const double = a === b;
  const target = state.ends[lane];
  const next = target?.pip === a ? b : a;
  state.board.push({ tile, lane, pips: lane === -1 ? [a, b] : [target.pip, next], parent: target?.tile ?? null });
  if (lane === -1) {
    state.ends = [a, b].map(pip => ({ tile, pip, double, open: true }));
  } else {
    if (target.tile === state.spinner && lane < 2) state.mainUsed++;
    state.ends[lane] = {tile, pip: next, double, open: true};
  }
  if (double && state.spinner === null) {
    state.spinner = tile;
    state.mainUsed = lane === -1 ? 0 : 1;
    state.ends.push(...[2, 3].map(() => ({tile, pip: a, double: true, open: false})));
  }
  if (state.mainUsed === 2) {
    state.ends[2].open = true;
    state.ends[3].open = true;
  }
}

function finish(state, out) {
  const totals = state.hands.map(hand => hand.reduce((sum, tile) => sum + pips(tile), 0));
  const minimum = Math.min(...totals);
  const lowest = totals.flatMap((total, seat) => total === minimum ? [seat] : []);
  const winner = out ?? (lowest.length === 1 ? lowest[0] : null);
  const bonus = winner === null ? 0 : Math.round((totals.reduce((a, b) => a + b) - totals[winner]) / 5) * 5;
  if (winner !== null) state.scores[winner] += bonus;
  state.last.round = { winner, bonus, totals, blocked: out === null };
  state.phase = 'between';
}

export function act(previous, seat, action, random = Math.random) {
  if (!action || !Number.isInteger(seat) || seat < 0 || seat >= previous.count) throw new Error('Invalid action.');
  const state = structuredClone(previous);
  state.sequence++;
  if (action.type === 'next' && state.phase === 'between') {
    deal(state, state.last.round.winner ?? Math.floor(random() * state.count), random);
    return state;
  }
  if (state.phase !== 'play' || seat !== state.turn) throw new Error('Wait for your turn.');
  const available = availability(state, seat);
  state.last = { type: action.type, seat };
  if (action.type === 'draw' && available.draw) {
    state.hands[seat].push(state.yard.pop());
    return state;
  }
  if (action.type === 'pass' && available.pass) {
    if (++state.passes === state.count) finish(state, null);
  } else if (action.type === 'play' && state.hands[seat].includes(action.tile) &&
             moves(state, action.tile).includes(action.lane)) {
    place(state, action.tile, action.lane);
    state.hands[seat] = state.hands[seat].filter(tile => tile !== action.tile);
    state.passes = 0;
    const total = exposedTotal(state);
    const points = total > 0 && total % 5 === 0 ? total : 0;
    Object.assign(state.last, { tile: action.tile, lane: action.lane, points, ends: exposed(state) });
    state.scores[seat] += points;
    if (!state.hands[seat].length) finish(state, seat);
  } else {
    throw new Error('That move is unavailable.');
  }
  const winner = state.scores.findIndex(score => score >= state.goal);
  if (winner !== -1) {
    state.phase = 'final';
    state.winner = winner;
  }
  state.turn = (seat + 1) % state.count;
  return state;
}

export function snapshot(state, seat) {
  const { hands, yard, ...visible } = state;
  const hand = hands[seat];
  return { ...visible, seat, hand, counts: hands.map(tiles => tiles.length), yardCount: yard.length,
    available: availability(state, seat) };
}

export function previewPoints(view, tile, lane) {
  const trial = { ...view, board: [...view.board], ends: structuredClone(view.ends) };
  place(trial, tile, lane);
  const sum = exposedTotal(trial);
  return sum % 5 === 0 ? sum : 0;
}

export function cpuMove(view) {
  const candidates = view.hand.flatMap(tile => moves(view, tile).map(lane => ({
    type: 'play', tile, lane, rank: previewPoints(view, tile, lane) * 3 + pips(tile)
  })));
  candidates.sort((a, b) => b.rank - a.rank);
  return candidates[0] ?? { type: view.available.draw ? 'draw' : 'pass' };
}

export const TURN_MS = 15000;
export const ROUND_BREAK_MS = 5000;

export function actionPresentationMs(last, phase) {
  if (last.type === 'play') return phase === 'final' ? 2520 : last.points || last.round ? 1920 : 1050;
  return last.type === 'draw' ? 890 : 480;
}

export function startClock(state, now, leadIn = 0) {
  return { ...state, deadline: state.phase === 'final' ? null :
    now + (state.phase === 'between' ? ROUND_BREAK_MS : TURN_MS + leadIn) };
}

export function timedAction(state, seat, action, now, random = Math.random) {
  if (state.phase !== 'play' || now >= state.deadline || !['play', 'draw', 'pass'].includes(action?.type)) {
    throw new Error('That timed action is unavailable.');
  }
  const next = act(state, seat, action, random);
  return action.type === 'draw' ? next : startClock(next, now, actionPresentationMs(next.last, next.phase));
}

export function advanceClock(state, now, random = Math.random) {
  if (!state?.deadline || now < state.deadline || state.phase === 'final') return state;
  if (state.phase === 'between') return startClock(act(state, 0, {type: 'next'}, random), now);
  const seat = state.turn;
  let next = state;
  for (;;) {
    const tile = next.hands[seat].find(id => moves(next, id).length);
    if (tile !== undefined) {
      next = act(next, seat, {type: 'play', tile, lane: moves(next, tile)[0]}, random);
      break;
    }
    const action = next.yard.length ? 'draw' : 'pass';
    next = act(next, seat, {type: action}, random);
    if (action === 'pass') break;
  }
  next.last.timedOut = true;
  return startClock(next, now, actionPresentationMs(next.last, next.phase));
}
