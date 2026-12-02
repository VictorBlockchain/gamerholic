import { actionPresentationMs, advanceClock, availability, cpuMove, DIRECTIONS, moves, newMatch, previewPoints, ROUND_BREAK_MS, snapshot, startClock, timedAction, TILES, TURN_MS } from './rules.mjs';
import { endPort, layoutTable, tableBounds } from './table-layout.mjs';

const $ = id => document.getElementById(id);
const seatCard = seat => document.querySelector(`.score[data-seat="${seat}"]`);
const params = new URLSearchParams(location.search);
const positions = [[], [5], [1,9], [1,5,9], [1,3,7,9], [1,3,5,7,9], [1,3,4,6,7,9]];
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function tileNode(pips, button = false) {
  const tile = element(button ? 'button' : 'span', undefined, 'domino');
  if (button) tile.type = 'button';
  tile.setAttribute('aria-label', pips.join(' and '));
  for (const pip of pips) {
    const face = element('span', undefined, 'face');
    face.setAttribute('aria-hidden', 'true');
    face.dataset.pips = pip;
    for (const position of positions[pip]) {
      const dot = element('i', undefined, 'pip');
      dot.style.gridArea = `${Math.ceil(position / 3)} / ${(position - 1) % 3 + 1}`;
      face.append(dot);
    }
    tile.append(face);
  }
  return tile;
}
document.querySelector('.hero-tiles').append(tileNode([2, 3]), tileNode([5, 5]));

let practice, view, table, socket, selected, cpuTimer, reconnectTimer, pending;
let muted = localStorage.getItem('fives:sound') !== 'on';
let reduced = localStorage.getItem('fives:motion') === 'reduced';
let audio;
let presenting = false;
let remoteDeadline;
let localDeadline;
let playbackTimer;
let scoreTimer;
let queuedViews = [];
let drawFlight;
const moving = () => !reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches;
let configuredEndpoint;
let profile;
let recordRequest = 0;
let recordTimeout;

function portrait(username, url, kind = '') {
  const face = element('span', kind === 'cpu' ? '▦' : [...username][0]?.toUpperCase(), `portrait ${kind}`);
  face.setAttribute('aria-hidden', 'true');
  if (!url) return face;
  try {
    const source = new URL(url, location.origin);
    if (!['https:', 'http:'].includes(source.protocol)) return face;
    const img = element('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove(), {once: true});
    img.src = source.href;
    face.append(img);
  } catch { /* Keep the player's initial. */ }
  return face;
}

function updateProfile() {
  const username = profile?.username ?? 'Guest';
  const button = $('profile-button');
  button.replaceChildren(portrait(username, profile?.avatar, 'player'), element('span', username));
  button.setAttribute('aria-label', `Open player record for ${username}`);
}

function loadRecord() {
  const request = ++recordRequest;
  clearTimeout(recordTimeout);
  const username = profile?.username ?? 'Guest';
  const heading = element('h2', username);
  heading.id = 'player-name';
  $('record-heading').replaceChildren(portrait(username, profile?.avatar, 'player'), heading);
  $('record-grid').hidden = true;
  $('record-grid').replaceChildren();
  $('record-status').textContent = profile ? 'Loading arena record…' : 'Connect your Gamerholic profile to see your arena record.';
  if (!profile || parent === window) return;
  parent.postMessage({type: 'dominos-fives:record', request}, location.origin);
  recordTimeout = setTimeout(() => {
    if (request === recordRequest) $('record-status').textContent = 'Arena records are unavailable right now.';
  }, 10000);
}

function openRecord() {
  loadRecord();
  if (!$('profile-dialog').open) $('profile-dialog').showModal();
}

function showRecord(record) {
  clearTimeout(recordTimeout);
  $('record-status').textContent = record ? '' : 'Arena records are unavailable right now.';
  if (!record) return;
  const format = ({wins, losses}) => `${wins} W · ${losses} L`;
  const winnings = new Intl.NumberFormat(undefined, {maximumFractionDigits: 8}).format(record.winnings);
  const entries = [
    ['Overall win–loss', record.overall],
    ['Competitive · Heads-up', format(record.competitive)],
    ['Tournament', format(record.tournament)],
    ['Total arena winnings', `${winnings} ICP`],
    ['Best win streak', String(record.bestStreak)],
  ];
  $('record-grid').replaceChildren(...entries.map(([label, value]) => {
    const row = element('div');
    row.append(element('dt', label), element('dd', value));
    return row;
  }));
  $('record-grid').hidden = false;
}

updateProfile();
$('profile-button').onclick = openRecord;
$('profile-dialog').addEventListener('close', () => {
  clearTimeout(recordTimeout);
  recordRequest++;
});
window.addEventListener('message', event => {
  if (parent === window || event.source !== parent || event.origin !== location.origin) return;
  if (event.data?.type === 'dominos-fives:record-result' && event.data.request === recordRequest) {
    showRecord(event.data.record);
  }
  if (event.data?.type !== 'dominos-fives:config') return;
  configuredEndpoint = event.data.endpoint;
  const previous = profile;
  profile = event.data.profile;
  if (previous?.username === profile?.username && previous?.avatar === profile?.avatar) return;
  updateProfile();
  if (view) render();
  if ($('profile-dialog').open) loadRecord();
});
const seatKey = 'fives:seat';
const savedSeat = () => {
  try { return JSON.parse(sessionStorage.getItem(seatKey) ?? localStorage.getItem(seatKey)); }
  catch { return null; }
};
const saveSeat = value => {
  const data = JSON.stringify(value);
  sessionStorage.setItem(seatKey, data);
  localStorage.setItem(seatKey, data);
  $('resume').hidden = false;
};
$('resume').hidden = !savedSeat();
$('code').value = (params.get('code') ?? '').slice(0, 10);

function audioContext() {
  if (!muted && 'AudioContext' in window) {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }
}
function sound(points, win, round) {
  if (muted || !audio || audio.state !== 'running') return;
  const frequencies = win ? [130, 262, 392, 523, 784] : round ? [110, 220, 330] : [330, 440, 660, 880].slice(0, points >= 15 ? 4 : 3);
  frequencies.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + index * .07;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.075, start);
    gain.gain.exponentialRampToValueAtTime(.001, start + .17);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + .18);
  });
}

function settings() {
  $('sound').textContent = muted ? 'Sound off' : 'Sound on';
  $('sound').setAttribute('aria-pressed', String(!muted));
  $('motion').setAttribute('aria-pressed', String(reduced));
  document.documentElement.toggleAttribute('data-reduce', reduced);
}
settings();
$('sound').onclick = () => {
  muted = !muted;
  localStorage.setItem('fives:sound', muted ? 'off' : 'on');
  settings();
  audioContext();
};
$('motion').onclick = () => {
  reduced = !reduced;
  localStorage.setItem('fives:motion', reduced ? 'reduced' : 'system');
  settings();
};
$('rules').onclick = () => $('rules-dialog').showModal();

function screen(live) {
  if ($('match').hidden === live) {
    $('match').hidden = !live;
    $('lobby').hidden = live;
    document.body.classList.toggle('playing', live);
    window.scrollTo(0, 0);
    if (parent !== window) parent.postMessage({type: 'dominos-fives:match', live}, location.origin);
  }
}
const name = seat => seat === view.seat ? 'You' : practice ? 'CPU' : `Seat ${seat + 1}`;
function updateClock() {
  if (!view) return;
  const between = view.phase === 'between';
  const own = between || view.turn === view.seat;
  const clock = $(own ? 'clock' : 'opponent-clock');
  $(own ? 'opponent-clock' : 'clock').hidden = true;
  const deadline = practice ? view.deadline : view.localDeadline;
  clock.hidden = !Number.isFinite(deadline);
  if (clock.hidden) return;
  const total = between ? ROUND_BREAK_MS : TURN_MS;
  const remaining = Math.min(total, Math.max(0, deadline - performance.now()));
  const seconds = Math.ceil(remaining / 1000);
  const display = `${between ? 'Deal ' : ''}00:${String(seconds).padStart(2, '0')}`;
  if (clock.textContent !== display) {
    clock.textContent = display;
    clock.setAttribute('aria-label', between ? `Next round in ${seconds} seconds` : `${seconds} seconds left this turn`);
  }
  clock.classList.toggle('urgent', !between && seconds <= 5);
  clock.style.setProperty('--clock-fill', `${remaining / total * 100}%`);
}

setInterval(() => {
  if (practice) {
    const next = advanceClock(practice, performance.now());
    if (next !== practice) {
      practice = next;
      update(snapshot(practice, 0));
    }
  }
  updateClock();
}, 100);

function update(next) {
  const latest = queuedViews.at(-1) ?? view;
  if (latest && next.sequence < latest.sequence) return;
  if (presenting) {
    if (next.sequence > latest.sequence) queuedViews.push(next);
    return;
  }

  const prior = view;
  view = next;
  const advanced = prior && next.sequence > prior.sequence;
  if (advanced || !prior) selected = null;
  if (advanced && prior.phase === 'final' && next.phase === 'play') {
    tableSignature = undefined;
    $('burst').className = 'burst';
  }
  screen(true);
  const action = advanced ? next.last : null;
  if (!action || !['play', 'draw', 'pass'].includes(action.type)) {
    render();
    tickCpu();
    return;
  }

  const play = action.type === 'play';
  const ownDraw = action.type === 'draw' && action.seat === next.seat;
  const tile = ownDraw ? next.hand.find(id => !prior.hand.includes(id)) : undefined;
  const animate = moving() && !document.hidden;
  const scored = action.points || action.round || next.phase === 'final';
  const impact = play && animate ? 430 : 0;
  presenting = true;
  render(play ? action.tile : null, animate ? tile : undefined);
  if (action.type === 'draw') {
    if (animate) animateDraw(action.seat, tile);
  }
  if (play) playImpactSound(impact);
  if (scored) {
    if (impact) scoreTimer = setTimeout(celebrate, impact);
    else celebrate();
  }
  const duration = animate ? actionPresentationMs(action, next.phase) : 170;
  playbackTimer = setTimeout(() => {
    presenting = false;
    if (queuedViews.length) {
      const [first, ...rest] = queuedViews;
      queuedViews = [];
      update(first);
      for (const queued of rest) update(queued);
    } else {
      render();
      tickCpu();
    }
  }, duration);
}

function animateDraw(seat, tile) {
  const own = tile !== undefined;
  const target = own ? $('hand').querySelector(`[data-focus="tile-${tile}"]`) : seatCard(seat);
  if (!target) return;
  if (own) {
    const tray = $('hand');
    const slot = target.getBoundingClientRect();
    const bounds = tray.getBoundingClientRect();
    tray.scrollLeft += Math.max(0, slot.right - bounds.right + 6) + Math.min(0, slot.left - bounds.left - 6);
  }
  const from = $('yard').getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const flyer = own ? tileNode(TILES[tile]) : element('span', '⁙', 'domino draw-back');
  flyer.classList.add('draw-flight');
  flyer.setAttribute('aria-hidden', 'true');
  flyer.style.left = `${to.left + to.width / 2}px`;
  flyer.style.top = `${to.top + to.height / 2}px`;
  document.body.append(flyer);
  drawFlight = flyer;
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  const animation = flyer.animate([
    {transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(-18deg) scale(.55)`, opacity: 0, offset: 0},
    {transform: `translate(-50%, -50%) translate(${x * .82 - 24}px, ${y * .85 - 28}px) rotate(-13deg) scale(1.18)`, opacity: 1, offset: .23},
    {transform: 'translate(-50%, -50%) rotate(4deg) scale(.96)', opacity: 1, offset: .82},
    {transform: 'translate(-50%, -50%) rotate(0) scale(1)', opacity: own ? 1 : 0, offset: 1}
  ], {duration: 810, easing: 'cubic-bezier(.2,.62,.3,1)'});
  animation.onfinish = () => {
    target.classList.remove('arriving');
    flyer.remove();
    if (drawFlight === flyer) drawFlight = null;
  };
}

const UNIT = 48;
let layout = [];
let tableSignature;
let markers = [];

function fitTable() {
  const width = $('board').clientWidth;
  const height = $('board').clientHeight;
  if (!width || !height) return;
  const {left, right, top, bottom} = layout.length ? tableBounds(layout) : {left: -1, right: 1, top: -.5, bottom: .5};
  const pad = width < 500 ? 37 : 51;
  const rim = $('scores');
  const badgeFloor = rim.offsetTop + rim.offsetHeight;
  const topPad = Math.max(badgeFloor + 9, Math.min(pad, height * .26));
  const bottomPad = Math.min(29, height * .18);
  const scale = Math.max(.01, Math.min(1.25, (width - pad * 2) / ((right - left) * UNIT),
    (height - topPad - bottomPad) / ((bottom - top) * UNIT)));
  const spinner = layout.find(tile => tile.tile === view?.spinner);
  const frame = (min, max, span, before, after, focus) => {
    const center = (min + max) / 2;
    const anchor = focus === undefined ? center : center + (focus - center) * .34;
    const proposed = (span + before - after) / 2 - anchor * UNIT * scale;
    return Math.max(before - min * UNIT * scale, Math.min(span - after - max * UNIT * scale, proposed));
  };
  const x = frame(left, right, width, pad, pad, spinner?.center[0]);
  const y = frame(top, bottom, height, topPad, bottomPad, spinner?.center[1]);
  $('scene').style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  const occupied = [];
  for (const {button, guide, point, direction} of markers) {
    const anchorX = x + point[0] * UNIT * scale;
    const anchorY = y + point[1] * UNIT * scale;
    const clamp = (value, span) => Math.max(25, Math.min(span - 25, value));
    const across = [-direction[1], direction[0]];
    let spot;
    for (const offset of [0, 49, -49, 98, -98]) {
      spot = [clamp(anchorX + direction[0] * 26 + across[0] * offset, width),
        Math.max(badgeFloor + 25, clamp(anchorY + direction[1] * 26 + across[1] * offset, height))];
      if (occupied.every(([u, v]) => Math.hypot(u - spot[0], v - spot[1]) >= 43)) break;
    }
    const [mx, my] = spot;
    occupied.push(spot);
    button.style.left = `${mx}px`;
    button.style.top = `${my}px`;
    guide.style.left = `${anchorX}px`;
    guide.style.top = `${anchorY}px`;
    guide.style.width = `${Math.hypot(mx - anchorX, my - anchorY)}px`;
    guide.style.transform = `rotate(${Math.atan2(my - anchorY, mx - anchorX)}rad)`;
  }
}
new ResizeObserver(fitTable).observe($('board'));

function renderTable(contributors, legal, landed) {
  const signature = `${view.round}:${view.board.map(tile => `${tile.tile}/${tile.lane}`).join(',')}`;
  if (signature !== tableSignature) {
    tableSignature = signature;
    layout = layoutTable(view.board, view.spinner);
    const existing = new Map([...$('scene').querySelectorAll('.table-tile')].map(node => [Number(node.dataset.tile), node]));
    for (const link of $('scene').querySelectorAll('.elbow-link')) link.remove();
    for (const {elbow} of layout) if (elbow) {
      for (const [index, [x, y]] of elbow.slice(1).entries()) {
        const [u, v] = elbow[index];
        const link = element('i', undefined, 'elbow-link');
        link.style.left = `${u * UNIT}px`;
        link.style.top = `${v * UNIT}px`;
        link.style.width = `${Math.hypot(x - u, y - v) * UNIT + 2}px`;
        link.style.transform = `rotate(${Math.atan2(y - v, x - u)}rad)`;
        link.setAttribute('aria-hidden', 'true');
        $('scene').prepend(link);
      }
    }
    const nodes = layout.map(placement => {
      const holder = existing.get(placement.tile) ?? element('div', undefined, 'table-tile');
      if (!holder.firstChild || holder.firstChild.getAttribute('aria-label') !== placement.pips.join(' and ')) {
        const face = tileNode(placement.pips);
        face.classList.add('played');
        holder.replaceChildren(face);
      }
      holder.dataset.tile = placement.tile;
      holder.style.left = `${placement.center[0] * UNIT}px`;
      holder.style.top = `${placement.center[1] * UNIT}px`;
      holder.style.setProperty('--angle', `${placement.angle}deg`);
      holder.firstChild.classList.toggle('spinner', placement.tile === view.spinner);
      holder.classList.toggle('spinner-tile', placement.tile === view.spinner);
      if (placement.tile === landed && moving() && !document.hidden) {
        const hit = element('span', undefined, 'impact');
        hit.setAttribute('aria-hidden', 'true');
        holder.append(hit);
        holder.firstChild.classList.add('landing');
        const face = holder.firstChild;
        setTimeout(() => {
          face.classList.remove('landing');
          hit.remove();
        }, 1010);
      }
      return holder;
    });
    for (const node of existing.values()) if (!nodes.includes(node)) node.remove();
    for (const node of nodes) if (!node.isConnected) $('scene').append(node);
  }
  for (const node of $('scene').querySelectorAll('.table-tile')) {
    const id = Number(node.dataset.tile);
    node.firstChild.classList.toggle('recent', view.last?.tile === id);
    node.firstChild.classList.toggle('scored', contributors.some(end => end.tile === id) || Boolean(view.last?.points && view.last.tile === id));
  }
  $('felt-logo').classList.toggle('in-play', layout.length > 0 || legal.includes(-1));
  const ends = layout.length ? view.ends.flatMap((end, lane) => end.open ? [{...end, lane}] : []) : [];
  const oldTargets = new Map(markers.map(marker => [marker.lane, marker]));
  markers = ends.map(end => {
    const available = legal.includes(end.lane);
    const contributor = contributors.find(other => other.lane === end.lane);
    const potential = available ? previewPoints(view, selected, end.lane) : 0;
    const old = oldTargets.get(end.lane);
    oldTargets.delete(end.lane);
    const button = old?.button ?? element('button');
    button.textContent = end.lane < 0 ? 'Lead here' : String(end.pip);
    button.dataset.focus = `end-${end.lane}`;
    button.disabled = !available;
    button.classList.toggle('legal', available);
    button.classList.toggle('contributes', Boolean(contributor));
    button.classList.toggle('lead-target', end.lane < 0);
    button.hidden = end.lane < 0 && !available;
    const points = available ? potential : contributor?.value;
    if (points) button.append(element('small', `+${points}`));
    if (end.lane >= 0) button.setAttribute('aria-label', `${DIRECTIONS[end.lane]}, ${end.pip} pips${points ? `, plus ${points}` : ''}`);
    button.onclick = () => submit({type: 'play', tile: selected, lane: end.lane});
    const guide = old?.guide ?? element('i', undefined, 'end-guide');
    guide.classList.toggle('legal', available);
    guide.hidden = end.lane < 0;
    if (!old) $('ends').append(guide, button);
    return {lane: end.lane, button, guide, ...endPort(layout, view.spinner, end)};
  });
  for (const {button, guide} of oldTargets.values()) {
    button.remove();
    guide.remove();
  }
  fitTable();
}

function playImpactSound(delay) {
  if (muted || !audio || audio.state !== 'running') return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const impact = audio.currentTime + delay / 1000;
  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(155, impact);
  oscillator.frequency.exponentialRampToValueAtTime(54, impact + .085);
  gain.gain.setValueAtTime(.12, impact);
  gain.gain.exponentialRampToValueAtTime(.001, impact + .10);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(impact);
  oscillator.stop(impact + .11);
}

function canAct() {
  return !presenting && view.phase === 'play' && view.turn === view.seat && (practice || (socket?.readyState === WebSocket.OPEN && !pending));
}
function render(landed = null, drawn) {
  const focused = document.activeElement?.dataset.focus;
  const active = canAct();
  const last = view.last;
  const contributors = last?.points ? last.ends : [];
  const legal = active && selected != null ? moves(view, selected) : [];
  const cards = view.scores.map((score, seat) => {
    const card = element('div', undefined, `score${view.phase === 'play' && seat === view.turn ? ' active' : ''}`);
    const meter = element('progress');
    meter.max = view.goal;
    meter.value = score;
    meter.setAttribute('aria-label', `${name(seat)} progress to ${view.goal}`);
    const own = seat === view.seat;
    const position = (seat - view.seat + view.count) % view.count;
    const slots = view.count === 2 ? ['self','center'] : view.count === 3 ? ['self','left','right'] : ['self','left','center','right'];
    card.dataset.position = slots[position];
    card.dataset.seat = seat;
    const username = own ? profile?.username ?? 'You' : name(seat);
    const label = element('span', undefined, 'seat-name');
    label.append(element('span', username, 'seat-username'), element('small', `${view.counts[seat]} ${view.counts[seat] === 1 ? 'tile' : 'tiles'}`));
    const player = element(own ? 'button' : 'div', undefined, 'seat-player');
    if (own) {
      label.querySelector('small').prepend('Your hand · ');
      player.setAttribute('aria-haspopup', 'dialog');
      player.setAttribute('aria-label', `Open player record for ${username}`);
      player.dataset.focus = 'player-record';
      player.onclick = openRecord;
    }
    player.append(portrait(username, own ? profile?.avatar : null, own ? 'player' : practice ? 'cpu' : 'guest'), label);
    card.append(player, element('b', score), meter);
    return card;
  });
  $('your-seat').replaceChildren(cards[view.seat]);
  $('scores').replaceChildren(...cards.filter((_, seat) => seat !== view.seat));
  const spinner = $('spinner-info');
  spinner.hidden = view.spinner == null;
  if (!spinner.hidden) {
    const [pip] = TILES[view.spinner];
    spinner.textContent = `Spinner ${pip}–${pip}`;
    spinner.title = view.mainUsed < 2 ? 'Fill both main sides to unlock the spinner arms' : 'Both spinner arms are open or in play';
    spinner.classList.toggle('unlocked', view.mainUsed === 2);
  }
  $('round').textContent = `Round ${view.round} · Goal ${view.goal}`;
  $('yard').textContent = `Yard ${view.yardCount}`;
  $('turn').textContent = view.phase === 'play' ? (view.turn === view.seat ? 'Your turn' : `${name(view.turn)} to play`) : view.phase === 'final' ? 'Match complete' : 'Round complete';

  if (presenting && last) {
    const verb = last.type === 'draw' ? 'drawing' : last.type === 'pass' ? 'passing' : 'playing';
    $('turn').textContent = last.seat === view.seat ? `You’re ${verb}` : `${name(last.seat)} ${verb}`;
  }
  $('turn').classList.toggle('current-player', active);
  renderTable(contributors, legal, landed);
  const hand = $('hand');
  const handScroll = hand.scrollLeft;
  hand.replaceChildren(...[...view.hand].sort((a, b) => a - b).map(id => {
    const tile = tileNode(TILES[id], true);
    const playable = moves(view, id).length > 0;
    tile.disabled = !active || !playable;
    tile.classList.toggle('playable', active && playable);
    tile.classList.toggle('arriving', id === drawn);
    tile.dataset.focus = `tile-${id}`;
    tile.setAttribute('aria-pressed', String(selected === id));
    tile.onclick = event => {
      if (!view.board.length) {
        submit({type: 'play', tile: id, lane: -1});
        return;
      }
      selected = selected === id ? null : id;
      render();
      if (event.detail === 0 && selected !== null) $('ends').querySelector('button:not(:disabled)')?.focus();
    };
    return tile;
  }));
  hand.scrollLeft = handScroll;
  $('draw').hidden = !(view.available.draw || (presenting && last?.type === 'draw' && last.seat === view.seat));
  $('draw').disabled = !active;
  $('pass').hidden = !(active && view.available.pass);
  updateClock();
  const rematch = $('rematch');
  const ready = view.rematch ?? [];
  rematch.hidden = view.phase !== 'final';
  rematch.disabled = presenting || Boolean(!practice && (pending || ready.includes(view.seat) || socket?.readyState !== WebSocket.OPEN));
  rematch.textContent = ready.includes(view.seat) ? `Ready ${ready.length}/${view.count}` : 'Rematch';
  const breakdown = last?.round;
  const announcement = $('announcement');
  announcement.hidden = !breakdown && view.phase !== 'final' && !last?.points;
  const events = [];
  if (view.phase === 'final') events.push(view.winner === view.seat ? 'You win!' : `${name(view.winner)} wins!`);
  if (breakdown) {
    events.push(breakdown.blocked ? 'Blocked round.' : 'DOMINO!');
    if (breakdown.winner === null) events.push('Lowest pip count tied. No bonus.');
    else events.push(`${name(breakdown.winner)} +${breakdown.bonus} round bonus.`);
    events.push(`Pips: ${breakdown.totals.map((total, seat) => `${name(seat)} ${total}`).join(' · ')}.`);
  }
  if (last?.points) events.push(`${name(last.seat)} +${last.points} (${contributors.map(end => `${DIRECTIONS[end.lane]} ${end.value}`).join(' + ')}).`);
  announcement.replaceChildren(element('strong', events.join(' ')));
  if (!practice && socket?.readyState !== WebSocket.OPEN) status('Reconnecting to your table…');
  else if (presenting && last?.timedOut) status(last.seat === view.seat ? 'Time’s up. The table finished your turn.' : `${name(last.seat)} timed out. The table finished their turn.`);
  else if (presenting) status(last?.type === 'draw' ? 'Drawing from the boneyard…' : '');
  else if (selected !== null) status('Tap a highlighted end. Point previews show the score for that play.');
  else if (view.phase !== 'play') status(view.phase === 'between' ? (breakdown?.winner == null ? 'New lead drawn for the next round.' : breakdown.winner === view.seat ? 'You lead the next round.' : `${name(breakdown.winner)} leads the next round.`) : ready.length && !practice ? `${ready.length}/${view.count} ready for a rematch.` : '');
  else if (active && view.available.draw) status('No matching tiles. Draw from the boneyard.');
  else if (active && view.available.pass) status('The boneyard is empty. Pass your turn.');
  else status(active ? (view.board.length ? 'Select a playable tile.' : 'Select a tile to open the round.') : '');
  if (focused) {
    const replacement = document.querySelector(`[data-focus="${focused}"]:not(:disabled)`);
    if (replacement) replacement.focus({preventScroll: true});
    else (hand.querySelector('button:not(:disabled)') ?? document.querySelector('.actions button:not([hidden]):not(:disabled)'))?.focus();
  }
}
function status(message) {
  const output = view ? $('status') : $('lobby-status');
  if (output.textContent !== message) output.textContent = message;
}

function celebrate() {
  const last = view.last;
  const win = view.phase === 'final';
  if (!last || (!last.points && !last.round && !win)) return;
  const burst = $('burst');
  burst.className = 'burst';
  void burst.offsetWidth;
  const tableBounds = burst.parentElement.getBoundingClientRect();
  const scoreBounds = seatCard(last.seat).getBoundingClientRect();
  burst.style.setProperty('--fly-x', `${scoreBounds.right - 23 - (tableBounds.left + tableBounds.width / 2)}px`);
  burst.style.setProperty('--fly-y', `${scoreBounds.top + scoreBounds.height / 2 - (tableBounds.top + tableBounds.height / 2)}px`);
  burst.style.setProperty('--power', Math.min(1.55, 1 + (last.points ?? 0) / 55));
  burst.textContent = win ? (last.round?.blocked ? `+${last.round.bonus} · WIN` : 'WINNING TILE!') :
    last.round ? (last.round.blocked ? 'BLOCKED' : 'DOMINO!') : `+${last.points}`;
  if (last.points && (win || last.round)) {
    burst.append(element('small', `+${last.points}`, 'slam-points'));
  }
  burst.classList.add(win ? 'win' : last.round ? 'slam' : 'points');
  sound(last.points, win, Boolean(last.round));
}

function submit(action) {
  if (presenting) return;
  audioContext();
  if (practice) {
    try {
      practice = timedAction(practice, 0, action, performance.now());
      update(snapshot(practice, 0));
    } catch (error) { status(error.message); }
  } else if (!pending && socket?.readyState === WebSocket.OPEN) {
    pending = true;
    socket.send(JSON.stringify({type: 'action', sequence: view.sequence, action}));
    render();
  }
}
function tickCpu() {
  clearTimeout(cpuTimer);
  if (presenting || practice?.phase !== 'play' || practice.turn !== 1) return;
  cpuTimer = setTimeout(() => {
    const cpu = snapshot(practice, 1);
    const now = performance.now();
    practice = now >= practice.deadline ? advanceClock(practice, now) : timedAction(practice, 1, cpuMove(cpu), now);
    update(snapshot(practice, 0));
  }, availability(practice, 1).draw ? 950 : 1250);
}

function goBack() {
  clearTimeout(cpuTimer);
  clearTimeout(reconnectTimer);
  clearTimeout(playbackTimer);
  clearTimeout(scoreTimer);
  presenting = false;
  queuedViews = [];
  drawFlight?.remove();
  drawFlight = null;
  const priorSocket = socket;
  socket = practice = table = view = selected = null;
  pending = false;
  remoteDeadline = localDeadline = undefined;
  tableSignature = undefined;
  $('scene').replaceChildren();
  $('ends').replaceChildren();
  markers = [];
  priorSocket?.close();
  $('options').hidden = false;
  $('waiting').hidden = true;
  $('burst').className = 'burst';
  status('');
  screen(false);
  $('practice').focus();
}
function goal() {
  const input = $('goal');
  if (!input.reportValidity() || !Number.isSafeInteger(input.valueAsNumber)) {
    status('Choose a positive multiple of five within the supported range.');
    return null;
  }
  return input.valueAsNumber;
}

$('practice').onclick = () => {
  const limit = goal();
  if (limit === null) return;
  audioContext();
  goBack();
  practice = startClock(newMatch(2, limit), performance.now());
  update(snapshot(practice, 0));
  ($('hand').querySelector('button:not(:disabled)') ?? $('board')).focus();
};
$('rematch').onclick = () => {
  if (view?.phase !== 'final' || presenting || pending) return;
  audioContext();
  if (practice) {
    const sequence = practice.sequence + 1;
    practice = startClock(newMatch(practice.count, practice.goal), performance.now());
    practice.sequence = sequence;
    update(snapshot(practice, 0));
    ($('hand').querySelector('button:not(:disabled)') ?? $('board')).focus();
  } else if (socket?.readyState === WebSocket.OPEN) {
    pending = true;
    socket.send(JSON.stringify({type: 'rematch', sequence: view.sequence}));
    render();
  }
};
$('draw').onclick = () => submit({type: 'draw'});
$('pass').onclick = () => submit({type: 'pass'});
$('back').onclick = $('leave').onclick = goBack;

function endpoint() {
  if (configuredEndpoint) {
    const configured = new URL(configuredEndpoint);
    if (configured.protocol === 'wss:') return configured.href;
    if (configured.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(location.hostname) &&
      ['localhost', '127.0.0.1'].includes(configured.hostname)) return configured.href;
    throw new Error('Invite service requires a secure WebSocket URL.');
  }
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return `ws://${location.hostname}:8789/match`;
  if (location.protocol === 'https:') return `wss://${location.host}/match`;
  throw new Error('Invite service requires HTTPS.');
}
function connect(intent, retry = false) {
  clearTimeout(reconnectTimer);
  let url;
  try { url = endpoint(); } catch (error) { status(error.message); return; }
  const old = socket;
  socket = new WebSocket(url);
  const connection = socket;
  old?.close();
  pending = false;
  status(retry ? 'Reconnecting to your table…' : 'Connecting to invite service…');
  connection.onopen = () => connection.send(JSON.stringify(intent));
  connection.onmessage = event => {
    if (connection !== socket) return;
    const message = JSON.parse(event.data);
    pending = false;
    if (message.type === 'seat') saveSeat(message);
    if (message.type === 'error') {
      if (view) render();
      status(message.message);
      return;
    }
    if (message.type !== 'table') return;
    table = message;
    if (table.view) {
      if (table.view.deadline !== remoteDeadline) {
        remoteDeadline = table.view.deadline;
        localDeadline = Number.isFinite(remoteDeadline)
          ? performance.now() + (remoteDeadline - (Number.isFinite(table.now) ? table.now : Date.now()))
          : undefined;
      }
      table.view.localDeadline = localDeadline;
      const entering = !view;
      update(table.view);
      if (entering) ($('hand').querySelector('button:not(:disabled)') ?? $('board')).focus();
      return;
    }
    $('options').hidden = true;
    $('waiting').hidden = false;
    $('invite-code').textContent = table.code;
    $('waiting-info').textContent = `${table.connected.filter(Boolean).length}/${table.capacity} connected · Goal ${table.goal}`;
    $('start').hidden = table.seat !== 0;
    $('start').disabled = table.connected.filter(Boolean).length !== table.capacity;
    status(table.seat === 0 ? 'Share the invite code or link.' : 'Waiting for the host to deal.');
  };
  connection.onclose = event => {
    if (connection !== socket) return;
    if (event.code === 4000) {
      table = null;
      if (view) render();
      status('This seat reconnected in another window.');
    } else if (table && savedSeat()?.code === table.code) {
      if (view) render();
      status('Reconnecting to your table…');
      reconnectTimer = setTimeout(() => connect({...savedSeat(), type: 'resume'}, true), 1500);
    } else {
      status('Invite service unavailable. Try again or play CPU practice.');
    }
  };
}
$('create').onclick = () => {
  const limit = goal();
  if (limit !== null) { audioContext(); connect({type: 'create', goal: limit, capacity: Number($('capacity').value)}); }
};
$('join').onsubmit = event => {
  event.preventDefault();
  audioContext();
  const code = $('code').value.trim().toUpperCase();
  if (!/^[A-F0-9]{10}$/.test(code)) { status('Enter the 10-character invite code.'); return; }
  connect({type: 'join', code});
};
$('resume').onclick = () => {
  audioContext();
  const saved = savedSeat();
  if (saved) connect({...saved, type: 'resume'});
};
$('start').onclick = () => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type: 'start'}));
};
$('copy').onclick = async () => {
  const url = new URL(params.has('arcade') ? '/arcade/dominos-fives/' : location.pathname, location.origin);
  url.searchParams.set('code', table.code);
  try { await navigator.clipboard.writeText(url.href); status('Invite link copied.'); }
  catch { status(`Share invite code ${table.code}.`); }
};
