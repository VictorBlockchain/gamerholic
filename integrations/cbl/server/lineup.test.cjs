'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {
  ATTRS,
  clampAttr,
  demoAttrs,
  normalizeCard,
  normalizeLineup,
  randomDemoLineup,
  publicCard,
} = require('./lineup.cjs');
const { Match } = require('./match.cjs');
const rules = require('../../../public/cbl/court-rules.js');

const card = (id, attrs = {}, extra = {}) => ({
  id,
  name: `P${id}`,
  image: 'https://example.test/p.png',
  attrs: Object.fromEntries(ATTRS.map((k) => [k, attrs[k] ?? 50])),
  ...extra,
});

test('lineup normalization clamps, strips and refuses bad payloads', () => {
  const one = normalizeLineup([card(1)]);
  assert.equal(one, null, 'a one-player lineup is refused');
  const three = normalizeLineup([card(1), card(2), card(3)]);
  assert.equal(three, null, 'a three-player lineup is refused');
  const dupe = normalizeLineup([card(7), card(7)]);
  assert.equal(dupe, null, 'the same player twice is refused');
  const bad = normalizeLineup([{ id: 1, attrs: {} }, { id: 2, attrs: {} }]);
  assert.ok(bad, 'missing attributes fall back to the card default');

  const c = normalizeCard(
    {
      id: 12,
      name: '  Very Long Baller Name That Is Too Long  ',
      image: 'javascript:alert(1)',
      attrs: { jump: 0, shoot: 150, dunk: 'x', block: 63.4 },
    },
    0,
  );
  assert.equal(c.name.length, 24);
  assert.equal(c.image, null, 'only http(s) images are accepted');
  assert.equal(c.attrs.jump, 1, 'attributes clamp to 1..99');
  assert.equal(c.attrs.shoot, 99);
  assert.equal(c.attrs.block, 63);
  assert.ok(Number.isFinite(c.attrs.dunk), 'non-numeric attribute falls back');
  const pub = publicCard(c);
  assert.deepEqual(Object.keys(pub.attrs).sort(), [...ATTRS].sort());
  assert.equal(pub.attrs.jump, 1);

  assert.ok(Number.isFinite(clampAttr('42')));
});

test('court cards preserve the appearance id independently of the mint id', () => {
  const lineup=normalizeLineup([card(42, {}, {characterId:10000}), card(10001, {}, {characterId:10001})]);
  assert.equal(publicCard(lineup[0]).id,42);
  assert.equal(publicCard(lineup[0]).characterId,10000);
  assert.equal(publicCard(lineup[1]).characterId,undefined);
});

test('legacy roster ids keep their deterministic attributes', () => {
  const a = demoAttrs(42);
  const b = demoAttrs(42);
  assert.deepEqual(a, b);
  for (const key of ATTRS) assert.ok(a[key] >= 1 && a[key] <= 99);
  // The Speed attribute matches the cabinet's legacy speedTokens formula.
  assert.equal(a.speed, rules.speedTokens(42));
  const demo = randomDemoLineup();
  assert.equal(demo.length, 2);
  assert.notEqual(demo[0].id, demo[1].id);
});

test('shooting attribute drives makes: low shoot clanks, high shoot hits', () => {
  const rate = (shoot) => {
    const players = [card(1, { shoot }), card(2, { shoot }), card(3, { shoot }), card(4, { shoot })];
    const g = new Match(players, 0x1a2b3c);
    g.opening = false;
    let made = 0;
    const shots = 500;
    for (let i = 0; i < shots; i++) {
      Object.assign(g, { holder: 0, control: [0, 2], flight: null, board: null, inbound: null, highlight: null, cool: [0, 0] });
      Object.assign(g.p[0], { x: 500, y: 265 });
      g.release(0, 'shoot');
      if (g.made) made += 1;
    }
    return made / shots;
  };
  const low = rate(1);
  const high = rate(99);
  assert.ok(low < 0.2, `low shoot should rarely score (got ${low})`);
  assert.ok(high > low + 0.2, `high shoot should beat low shoot (${high} vs ${low})`);
});

test('dunk and block attributes decide the rim contest', () => {
  const shot = { dunk: true, t: 0.45, x: 800, y: 265, hoop: { x: 842, y: 265 } };
  // 58px away: inside reach, outside the guaranteed block window.
  const at = (attrs) => ({ id: 9, x: 883, y: 265, attrs });
  const easy = rules.dunkBlockOdds(shot, at({ block: 1, jump: 50 }), at({ dunk: 99 }));
  const hard = rules.dunkBlockOdds(shot, at({ block: 99, jump: 99 }), at({ dunk: 10 }));
  assert.ok(hard > easy, `a great rim protector should contest more (${hard} vs ${easy})`);
});

test('jump attribute extends leaping reach', () => {
  // A ball at 60px height is out of reach for a low-jump baller and in reach
  // for an elite jumper standing the same distance away.
  const ball = { t: 0.4, z: 60, x: 100, y: 100 };
  const low = { x: 100, y: 110, attrs: { jump: 1 } };
  const high = { x: 100, y: 110, attrs: { jump: 99 } };
  assert.equal(rules.withinReach(low, ball, true), false);
  assert.equal(rules.withinReach(high, ball, true), true);
});

test('speed attribute scales sprint strength and duration', () => {
  const slow = { id: 1, burst: 0, recharge: 0, attrs: { speed: 1 } };
  const fast = { id: 2, burst: 0, recharge: 0, attrs: { speed: 99 } };
  rules.burst(slow);
  rules.burst(fast);
  assert.ok(fast.burst > slow.burst, 'faster ballers burst longer');
  assert.ok(
    rules.boostFactor({ burst: 1, attrs: { speed: 99 } }) >
      rules.boostFactor({ burst: 1, attrs: { speed: 1 } }),
    'faster ballers sprint harder',
  );
});

test('attack and defense drive steals', () => {
  const rate = (attack, defense) => {
    let steals = 0;
    const attempts = 240;
    for (let i = 0; i < attempts; i++) {
      const players = [
        card(1, { attack }),
        card(2, { defense }),
        card(3, { attack }),
        card(4, { defense }),
      ];
      // Spread the seeds and burn the first draws: sequential xorshift seeds
      // correlate on their first output.
      const g = new Match(players, (i * 2654435761) >>> 0);
      g.opening = false;
      g.give(2); // opponent (team 1) has the ball
      g.p[0].x = g.p[2].x;
      g.p[0].y = g.p[2].y;
      g.random();
      g.random();
      g.random();
      g.command(0, 'dunk');
      if (g.stats[0].steals > 0) steals += 1;
    }
    return steals / attempts;
  };
  const strong = rate(99, 1);
  const weak = rate(1, 99);
  assert.ok(strong > weak, `elite attack should strip more (${strong} vs ${weak})`);
});
