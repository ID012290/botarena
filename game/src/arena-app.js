// BotArena app shell: five screens driven by the real duel engine.
//   1. Arena live duel    2. Replay    3. Leaderboard
//   4. Version comparison 5. Developer page (bot interface, log JSON)
// No network requests, no external fonts or scripts: everything on this
// page is computed locally from the seed by duel-engine.js. The seed and
// the duel-log hash are set in large type on the Arena and Replay
// screens so they stay readable in screenshots.

import {
  runDuel, explainRound, START_CAPACITY, SEAT_PRIORITY,
} from './duel-engine.js';
import { referenceBots, botById, botName } from './reference-bots.js';
import {
  roundRobinLeaderboard, compareBotVersions, LEAGUE_SEEDS,
} from './leaderboard-and-versions.js';
import {
  botInterfaceExample, visibleStateFields,
  exportDuelLogJson, importDuelLogJson,
} from './developer-interface.js';

const params = new URLSearchParams(location.search);
const state = {
  tab: params.get('shot') || 'arena',
  arena: {
    a: params.get('a') || 'taktik-v2',
    b: params.get('b') || 'marge',
    seed: params.get('seed') || '123',
    step: Number(params.get('step') || 12),
    playing: false,
    timer: null,
  },
  replay: {
    a: params.get('a') || 'taktik-v2',
    b: params.get('b') || 'marge',
    seed: params.get('seed') || '123',
    step: Number(params.get('rstep') || 41),
    importedLog: null,
  },
  version: { x: 'taktik-v1', y: 'taktik-v2' },
  dev: { importText: '', message: '' },
};
state.arena.log = runDuel(botById(state.arena.a), botById(state.arena.b), state.arena.seed);
state.replay.log = runDuel(botById(state.replay.a), botById(state.replay.b), state.replay.seed);
let leaderboardCache = null;

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

// ---------- shared pieces ----------

function seedHashBanner(log, note) {
  return `<div class="seedhash">
    <div class="big">SEED <em>${esc(log.seed)}</em></div>
    <div class="big hash">#${esc(log.hash)}</div>
    <div class="note">${note}<br>duel-log hash · seat priority: <b>seat 1</b> wins equal bids</div>
  </div>`;
}

function botOptions(selected) {
  return referenceBots.map((b) =>
    `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function roundAt(log, step) {
  // step = rounds revealed so far, 0..60 across the two playings.
  if (step <= 0) return null;
  const playing = step <= 30 ? 0 : 1;
  return { playing: log.playings[playing], round: log.playings[playing].rounds[(step - 1) % 30] };
}

function scoreSoFar(log, step) {
  // Running totals for botA / botB after `step` revealed rounds.
  let a = 0;
  let b = 0;
  for (let s = 1; s <= step; s++) {
    const { round } = roundAt(log, s);
    if (round.winnerBotId === log.botA) a += round.points;
    if (round.winnerBotId === log.botB) b += round.points;
  }
  return { a, b };
}

function botPanel(log, seat, current) {
  const playing = current ? current.playing : log.playings[0];
  const botId = seat === 1 ? playing.seat1BotId : playing.seat2BotId;
  const bot = botById(botId);
  const bidInfo = current?.round.bids.find((x) => x.seat === seat);
  const capacity = current ? current.round.capacityAfter[seat - 1] : START_CAPACITY;
  const isWinner = current && current.round.winnerSeat === seat;
  const bidHtml = !current
    ? '<div class="bid">—</div>'
    : bidInfo.bid === 'pass'
      ? '<div class="bid">PASS</div>'
      : `<div class="bid">${bidInfo.bid}<small> pts bid</small></div>`;
  const validity = !current ? ''
    : bidInfo.valid
      ? (isWinner ? '<div class="pos">★ wins this order</div>' : '<div>valid bid</div>')
      : bidInfo.reason === 'pass'
        ? '<div style="color:var(--muted)">passed this order</div>'
        : `<div class="invalid">invalid: ${esc(bidInfo.reason.replaceAll('-', ' '))}</div>`;
  return `<section class="card${isWinner ? ' winner' : ''}">
    <div class="seat">Seat ${seat}${seat === 1 ? ' · tie priority' : ''}</div>
    <div class="botname">${esc(bot.name)}</div>
    <div class="strategy">${esc(bot.strategy)}</div>
    ${bidHtml}${validity}
    <div class="bar"><i style="width:${(capacity / START_CAPACITY) * 100}%"></i></div>
    <div class="nums"><span>capacity left <b>${capacity}</b> / ${START_CAPACITY}</span>
    <span>playing score <b>${current ? current.round.scoreAfter[seat - 1] : 0}</b></span></div>
  </section>`;
}

function orderCard(log, step, current) {
  const scores = scoreSoFar(log, step);
  if (!current) {
    return `<section class="card order"><div class="ono">Ready</div>
      <div class="size">30 orders</div>
      <div class="ceil">${esc(botName(log.botA))} vs ${esc(botName(log.botB))}</div>
      <div class="verdict">Press play or step forward.</div></section>`;
  }
  const r = current.round;
  const verdict = r.winnerBotId
    ? `${esc(botName(r.winnerBotId))} wins +${r.points} pts` +
      (r.decidedBy === 'seat-priority' ? ' (equal bids → seat 1)' : '')
    : 'No valid bid — order goes to nobody';
  return `<section class="card order">
    <div class="ono">Playing ${current.playing.playing} of 2 · seats ${current.playing.playing === 1 ? 'as drawn' : 'swapped'} · order ${r.order} / 30</div>
    <div class="size">${r.size} unit${r.size > 1 ? 's' : ''}</div>
    <div class="ceil">ceiling <b>${r.ceiling} pts</b> · cost ${r.cost} pts</div>
    <div class="verdict">${verdict}</div>
    <div class="nums"><span>${esc(botName(log.botA))} <b>${scores.a}</b></span>
    <span>duel total</span><span><b>${scores.b}</b> ${esc(botName(log.botB))}</span></div>
  </section>`;
}

function recentLog(log, step) {
  const rows = [];
  for (let s = Math.max(1, step - 7); s <= Math.min(60, step + 0); s++) {
    const { playing, round: r } = roundAt(log, s);
    const bids = r.bids.map((b) => `${botName(b.botId)} ${b.bid}`).join(' vs ');
    rows.push(`<div class="${s === step ? 'cur' : ''}">P${playing.playing} #${r.order} ` +
      `(${r.size}u, ceil ${r.ceiling}) ${esc(bids)} → ` +
      `${r.winnerBotId ? `${esc(botName(r.winnerBotId))} +${r.points}` : 'nobody'}</div>`);
  }
  return `<div class="log"><h3>Duel log — latest orders</h3>
    <div class="logrows">${rows.join('') || '<div>No orders revealed yet.</div>'}</div></div>`;
}

function duelControls(kind, s) {
  return `<div class="controls">
    <label>Bot A <select data-${kind}="a">${botOptions(s.a)}</select></label>
    <label>Bot B <select data-${kind}="b">${botOptions(s.b)}</select></label>
    <label>Seed <input data-${kind}="seed" type="text" size="8" value="${esc(s.seed)}"></label>
    <button class="btn primary" data-action="${kind}-load">Load duel</button>
  </div>`;
}

// ---------- screen 1: arena live duel ----------

function renderArena() {
  const s = state.arena;
  const current = roundAt(s.log, s.step);
  const finished = s.step >= 60;
  const finalLine = finished
    ? `<div class="verdict" style="text-align:center;font-size:24px">` +
      (s.log.draw
        ? `Draw ${s.log.totals[s.log.botA]}–${s.log.totals[s.log.botB]}`
        : `${esc(botName(s.log.winnerBotId))} wins the duel ` +
          `${s.log.totals[s.log.botA]}–${s.log.totals[s.log.botB]}`) + '</div>'
    : '';
  app.innerHTML = `
    ${seedHashBanner(s.log, 'live duel · deterministic replay')}
    ${duelControls('arena', s)}
    <div class="grid">${botPanel(s.log, 1, current)}${orderCard(s.log, s.step, current)}${botPanel(s.log, 2, current)}</div>
    <div class="playback">
      <button class="btn" data-action="arena-back">⏮ Step back</button>
      <button class="btn primary" data-action="arena-play">${s.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button class="btn" data-action="arena-fwd">Step forward ⏭</button>
      <button class="btn" data-action="arena-reset">Reset</button>
      <input type="range" min="0" max="60" value="${s.step}" data-action-range="arena" style="width:280px">
      <span>${s.step} / 60 orders</span>
    </div>
    ${finalLine}
    ${recentLog(s.log, s.step)}
    <div class="devstrip"><span>Developer interface:</span>
      <code>bid(state) → integer | 'pass'</code>
      <span>state = order size, ceiling, cost, own capacity, orders left, seat, seed.</span>
      <span>Full duel-log JSON export / import lives on the Developer tab.</span></div>`;
}

// ---------- screen 2: replay ----------

function renderReplay() {
  const s = state.replay;
  const log = s.importedLog || s.log;
  const step = Math.max(1, Math.min(60, s.step));
  const current = roundAt(log, step);
  app.innerHTML = `
    ${seedHashBanner(log, s.importedLog ? 'imported duel log · hash verified' : 'replay · open any duel from its seed')}
    ${duelControls('replay', s)}
    <div class="grid">${botPanel(log, 1, current)}${orderCard(log, step, current)}${botPanel(log, 2, current)}</div>
    <div class="playback">
      <button class="btn" data-action="replay-back">⏮ Previous order</button>
      <input type="range" min="1" max="60" value="${step}" data-action-range="replay" style="width:340px">
      <button class="btn" data-action="replay-fwd">Next order ⏭</button>
      <span>order ${step} / 60</span>
    </div>
    <div class="log"><h3>Why this order was ${current.round.winnerBotId ? 'won' : 'lost by both'}</h3>
      <div class="why">${esc(explainRound(current.round, botName))}</div>
      <p style="color:var(--muted)">Same seed + same two bots always rebuild this exact log —
      hash <b style="color:var(--accent2)">#${esc(log.hash)}</b> proves it. ` +
      `Final: ${esc(botName(log.botA))} ${log.totals[log.botA]} – ${log.totals[log.botB]} ${esc(botName(log.botB))}` +
      `${log.draw ? ' (draw)' : `, ${esc(botName(log.winnerBotId))} wins`}.</p></div>`;
}

// ---------- screen 3: leaderboard ----------

function renderLeaderboard() {
  leaderboardCache ??= roundRobinLeaderboard(referenceBots);
  const { table, duels } = leaderboardCache;
  const rows = table.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}">
    <td>${i + 1}. <b>${esc(r.name)}</b></td><td>${r.played}</td><td>${r.wins}</td>
    <td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td>
    <td>${r.averageScore.toFixed(1)}</td><td>${r.scoreFor}–${r.scoreAgainst}</td></tr>`).join('');
  app.innerHTML = `
    <div class="seedhash"><div class="big">LEADERBOARD</div>
      <div class="note">round-robin · every pair · seeds ${LEAGUE_SEEDS.join(', ')}<br>
      each duel plays both seat orders · ${duels.length} duels computed live</div></div>
    <section class="card"><table>
      <tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
      <th>League pts (3/1/0)</th><th>Avg score</th><th>For–against</th></tr>${rows}
    </table>
    <p style="color:var(--muted)">League points: 3 per duel win, 1 per draw. Average score is the
    mean duel total across both playings. The table is recomputed from the engine on every load —
    change a bot and the standings move.</p></section>
    <div class="devstrip"><span>Roster:</span>${referenceBots.map((b) =>
      `<span><b style="color:var(--ink)">${esc(b.name)}</b> — ${esc(b.strategy)}</span>`).join('')}</div>`;
}

// ---------- screen 4: version comparison ----------

function renderVersion() {
  const { x, y } = state.version;
  const opponents = referenceBots.filter((b) => b.id !== x && b.id !== y).slice(0, 3);
  const cmp = compareBotVersions(botById(x), botById(y), opponents);
  const rows = cmp.perOpponent.map((r) => `<tr><td>vs <b>${esc(r.opponentName)}</b></td>
    <td>${r.scoreX}</td><td>${r.scoreY}</td>
    <td class="${r.difference >= 0 ? 'pos' : 'neg'}">${r.difference >= 0 ? '+' : ''}${r.difference}</td></tr>`).join('');
  const changed = cmp.changedOrders.slice(0, 9).map((c) =>
    `<div>seed ${c.seed} · P${c.playing} order ${c.order} (${c.size}u, ceil ${c.ceiling}) vs ${esc(botName(c.opponentId))}: ` +
    `${esc(botName(x))} bid ${c.xBid} ${c.xWon ? `won +${c.xPoints}` : 'lost'} → ` +
    `${esc(botName(y))} bid ${c.yBid} ${c.yWon ? `won +${c.yPoints}` : 'lost'} ` +
    `<span class="${c.swing >= 0 ? 'pos' : 'neg'}">(${c.swing >= 0 ? '+' : ''}${c.swing})</span></div>`).join('');
  app.innerHTML = `
    <div class="seedhash"><div class="big">VERSION <em>X → Y</em></div>
      <div class="note">same three opponents · same seeds ${cmp.seeds.join(', ')}<br>
      only the version under test changes</div></div>
    <div class="controls">
      <label>Version X <select data-version="x">${botOptions(x)}</select></label>
      <label>Version Y <select data-version="y">${botOptions(y)}</select></label>
      <span style="color:var(--muted)">opponents: ${opponents.map((o) => esc(o.name)).join(', ')}</span>
    </div>
    <div class="cols">
      <section class="card"><h3>${esc(botName(x))} vs ${esc(botName(y))} — totals</h3>
        <table><tr><th>Opponent</th><th>${esc(botName(x))}</th><th>${esc(botName(y))}</th><th>Diff (Y−X)</th></tr>
        ${rows}
        <tr class="top"><td>Total</td><td>${cmp.totalX}</td><td>${cmp.totalY}</td>
        <td class="${cmp.difference >= 0 ? 'pos' : 'neg'}">${cmp.difference >= 0 ? '+' : ''}${cmp.difference}</td></tr></table>
        <div class="bigdiff ${cmp.difference >= 0 ? 'pos' : 'neg'}">${cmp.difference >= 0 ? '+' : ''}${cmp.difference} pts</div>
        <p style="color:var(--muted)">Duel wins of 9 each — ${esc(botName(x))}: ${cmp.winsX} · ${esc(botName(y))}: ${cmp.winsY} · draws across both sets: ${cmp.draws}.
        ${esc(botById(y).strategy)}</p></section>
      <section class="card"><h3>Orders where the result changed (${cmp.changedOrders.length})</h3>
        <div class="changed">${changed || '<div>No order changed.</div>'}</div>
        <p style="color:var(--muted)">Every order is compared like-for-like: same opponent, seed,
        playing and order. Showing the first 9 of ${cmp.changedOrders.length} changed orders.</p></section>
    </div>`;
}

// ---------- screen 5: developer page ----------

function renderDeveloper() {
  const log = state.arena.log;
  const fields = visibleStateFields.map(([f, d]) =>
    `<tr><td><code>${f}</code></td><td style="text-align:left">${esc(d)}</td></tr>`).join('');
  app.innerHTML = `
    <div class="seedhash"><div class="big">DEVELOPER</div>
      <div class="note">bot interface · duel-log JSON export / import<br>seat priority: ${SEAT_PRIORITY}</div></div>
    <div class="cols">
      <section class="card"><h3>The bot interface</h3>
        <p style="color:var(--muted)">A bot is a JavaScript function or module that receives the
        visible state and returns a bid or pass. Add one to <code>reference-bots.js</code> and it
        joins the arena, replay, leaderboard and version comparison automatically.</p>
        <pre>${esc(botInterfaceExample)}</pre></section>
      <section class="card"><h3>Visible state fields</h3>
        <table>${fields}</table>
        <p style="color:var(--muted)">A bid is valid only above cost, at or below the ceiling,
        with enough capacity left. The opponent's bid and capacity are never shown.</p></section>
    </div>
    <div class="cols" style="margin-top:16px">
      <section class="card"><h3>Export duel log (JSON)</h3>
        <p style="color:var(--muted)">Current arena duel: seed ${esc(log.seed)}, hash #${esc(log.hash)}.</p>
        <textarea readonly id="export-box">${esc(exportDuelLogJson(log))}</textarea>
        <div class="playback"><button class="btn" data-action="dev-download">Download JSON</button></div></section>
      <section class="card"><h3>Import duel log (JSON)</h3>
        <p style="color:var(--muted)">Paste an exported log; its hash is verified before it opens in Replay.</p>
        <textarea id="import-box" placeholder='{"format":"botarena-duel-log/v1", …}'>${esc(state.dev.importText)}</textarea>
        <div class="playback"><button class="btn primary" data-action="dev-import">Verify &amp; open in Replay</button></div>
        <p>${esc(state.dev.message)}</p></section>
    </div>`;
}

// ---------- wiring ----------

const tabs = [
  ['arena', 'Arena'], ['replay', 'Replay'], ['leaderboard', 'Leaderboard'],
  ['version', 'Version comparison'], ['developer', 'Developer'],
];
function render() {
  document.getElementById('tabs').innerHTML = tabs.map(([id, label]) =>
    `<button data-tab="${id}" class="${state.tab === id ? 'active' : ''}">${label}</button>`).join('');
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
     version: renderVersion, developer: renderDeveloper })[state.tab]();
}

function stopPlayback() {
  state.arena.playing = false;
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
}

document.addEventListener('click', (event) => {
  const tab = event.target.dataset?.tab;
  if (tab) { stopPlayback(); state.tab = tab; render(); return; }
  const action = event.target.dataset?.action;
  if (!action) return;
  const a = state.arena;
  const r = state.replay;
  if (action === 'arena-load' || action === 'replay-load') {
    const kind = action.split('-')[0];
    const s = state[kind];
    s.a = document.querySelector(`[data-${kind}="a"]`).value;
    s.b = document.querySelector(`[data-${kind}="b"]`).value;
    s.seed = document.querySelector(`[data-${kind}="seed"]`).value || '1';
    s.log = runDuel(botById(s.a), botById(s.b), s.seed);
    s.step = kind === 'arena' ? 0 : 1;
    if (kind === 'replay') s.importedLog = null;
    stopPlayback();
  } else if (action === 'arena-fwd') a.step = Math.min(60, a.step + 1);
  else if (action === 'arena-back') a.step = Math.max(0, a.step - 1);
  else if (action === 'arena-reset') { stopPlayback(); a.step = 0; }
  else if (action === 'arena-play') {
    if (a.playing) stopPlayback();
    else {
      if (a.step >= 60) a.step = 0;
      a.playing = true;
      a.timer = setInterval(() => {
        a.step = Math.min(60, a.step + 1);
        if (a.step >= 60) stopPlayback();
        render();
      }, 850);
    }
  } else if (action === 'replay-fwd') r.step = Math.min(60, r.step + 1);
  else if (action === 'replay-back') r.step = Math.max(1, r.step - 1);
  else if (action === 'dev-download') {
    const blob = new Blob([exportDuelLogJson(state.arena.log)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `botarena-duel-seed-${state.arena.log.seed}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    return;
  } else if (action === 'dev-import') {
    state.dev.importText = document.getElementById('import-box').value;
    const result = importDuelLogJson(state.dev.importText);
    if (result.ok) {
      state.replay.importedLog = result.log;
      state.replay.step = 1;
      state.dev.message = `Verified hash #${result.log.hash} — opening in Replay.`;
      state.tab = 'replay';
    } else {
      state.dev.message = `Import refused: ${result.error}`;
    }
  }
  render();
});

document.addEventListener('input', (event) => {
  const range = event.target.dataset?.actionRange;
  if (range === 'arena') { stopPlayback(); state.arena.step = Number(event.target.value); render(); }
  if (range === 'replay') { state.replay.step = Number(event.target.value); render(); }
  const versionField = event.target.dataset?.version;
  if (versionField) { state.version[versionField] = event.target.value; render(); }
});

render();
