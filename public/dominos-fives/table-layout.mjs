const EAST = [1, 0];
const add = (point, vector, distance = 1) => [point[0] + vector[0] * distance, point[1] + vector[1] * distance];
const reverse = ([x, y]) => [-x, -y];
const right = ([x, y]) => [-y, x];
const angle = ([x, y]) => Math.atan2(y, x) * 180 / Math.PI;

function geometry(center, flow, double, run) {
  const axis = double ? right(flow) : flow;
  const [x, y] = center;
  const w = axis[0] ? 2 : 1;
  const h = axis[1] ? 2 : 1;
  return {center, flow, axis, double, run, angle: angle(axis),
    left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2};
}

function ports(parent, placement, spinner) {
  let forward = parent.flow;
  if (placement.parent === spinner && placement.lane >= 2) {
    const direction = placement.lane === 2 ? reverse(parent.axis) : parent.axis;
    return [{ point: add(parent.center, direction), direction, run: 1 }];
  }
  if (parent.lane === -1 && placement.lane === 0) forward = reverse(forward);
  const straight = { point: add(parent.center, forward, parent.double ? .5 : 1), direction: forward, run: parent.run + 1 };
  if (parent.double) return [straight];
  const corner = add(straight.point, forward, .5);
  const sides = [right(forward), reverse(right(forward))];
  if ((placement.lane + Math.abs(parent.center[0] + parent.center[1])) % 2 >= 1) sides.reverse();
  const bends = sides.map(direction => {
    const point = add(corner, direction, .5);
    return {point, direction, run: 1, elbow: [straight.point, corner, point]};
  });
  return straight.run > 3 ? [...bends, straight] : [straight, ...bends];
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function sharesEdge(a, b) {
  return ((a.left === b.right || a.right === b.left) && a.top < b.bottom && a.bottom > b.top) ||
    ((a.top === b.bottom || a.bottom === b.top) && a.left < b.right && a.right > b.left);
}

function footprint(tile) {
  return [tile, ...(tile.elbow?.slice(1).map(([x, y], index) => {
    const [u, v] = tile.elbow[index];
    const padding = .065;
    return {left: Math.min(x, u) - (x === u ? padding : 0), right: Math.max(x, u) + (x === u ? padding : 0),
      top: Math.min(y, v) - (y === v ? padding : 0), bottom: Math.max(y, v) + (y === v ? padding : 0)};
  }) ?? [])];
}

export function layoutTable(board, spinner) {
  if (!board.length) return [];
  const placed = new Map();
  let budget = 900;
  function build(index, straightOnly) {
    if (index === board.length) return true;
    if (!straightOnly && --budget < 0) return false;
    const placement = board[index];
    const double = placement.pips[0] === placement.pips[1];
    const parent = placed.get(placement.parent);
    const choices = parent ? ports(parent, placement, spinner) : [{ point: [0, 0], direction: EAST, run: 1 }];
    for (const {point, direction, run, elbow} of straightOnly ? choices.filter(choice => !choice.elbow) : choices) {
      const center = parent ? add(point, direction, double ? .5 : 1) : point;
      const tile = {...placement, ...geometry(center, direction, double, run), joint: parent ? point : null, elbow};
      const shape = footprint(tile);
      if ([...placed.values()].some(other =>
        shape.some(part => footprint(other).some(existing => overlaps(part, existing))) ||
        (!straightOnly && other !== parent && sharesEdge(other, tile)))) continue;
      placed.set(placement.tile, tile);
      if (build(index + 1, straightOnly)) return true;
      placed.delete(placement.tile);
    }
    return false;
  }
  if (!build(0, false)) build(0, true);
  return [...placed.values()];
}

export function tableBounds(tiles) {
  return {
    left: Math.min(...tiles.map(tile => tile.left)),
    right: Math.max(...tiles.map(tile => tile.right)),
    top: Math.min(...tiles.map(tile => tile.top)),
    bottom: Math.max(...tiles.map(tile => tile.bottom))
  };
}

export function endPort(tiles, spinner, end) {
  const parent = tiles.find(tile => tile.tile === end.tile);
  if (!parent) return { point: [0, 0], direction: [0, 0] };
  return ports(parent, { parent: end.tile, lane: end.lane }, spinner).find(port => !port.elbow);
}
