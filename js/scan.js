// BLEEPscan. Every figure comes from the node behind the gateway (/rpc/explorer/* and friends).
import { $, ADDRESS, HASH, ago, bleep, copy, createWorker, esc, get, keyed, net, num, onNet, short, start, when } from './net.js';

const view = $('#scan'), PULSE = 90;
const link = { block: (id, t = num(id)) => `<a class="a" href="#/block/${id}">${t}</a>`, tx: (h, t = short(h, 10, 8)) => `<a class="a mono" href="#/tx/${h}">${t}</a>`, address: (a, t = short(a, 12, 6)) => `<a class="a mono" href="#/address/${encodeURIComponent(a)}">${esc(t)}</a>` };
const count = (n) => (n === 0 ? 'Empty' : `${num(n)} transaction${n === 1 ? '' : 's'}`);
const loading = '<p class="scan-wait">Loading.</p>';

/* rows */
const blockRow = (b) => `<li><a class="row" href="#/block/${b.height}"><b>${num(b.height)}</b><span class="${b.tx_count ? 'has' : ''}">${count(b.tx_count)}</span>${when(b.timestamp)}</a></li>`;
const txRow = (own) => (t) => {
  const out = t.sender === own, other = own ? (out ? t.receiver : t.sender) : null;
  return `<li class="tx-row"><b>${own ? (out ? '−' : '+') : ''}${bleep(t.amount)} <small>BLEEP</small></b>
    <span>${own ? `${out ? 'To' : 'From'} ${link.address(other)}` : `${link.address(t.sender)} to ${link.address(t.receiver)}`}</span>
    <span class="end">${link.tx(t.hash, 'Details')} ${when(t.timestamp)}</span></li>`;
};
const facts = (rows) => `<dl class="facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const mono = (s) => `<span class="mono full">${esc(s)}</span>`;
const copyable = (s) => `${mono(s)} <button class="link" data-copy="${esc(s)}">Copy</button>`;
const list = (id) => `<ul class="scan-list" id="${id}"></ul>`;
const none = (title, text) => `<h2>${title}</h2><p class="lead">${text}</p>`;

/* Each page returns an optional function that runs again whenever a new block lands. */
const pages = {
  async home(_, alive) {
    view.innerHTML = `<div class="scan-two"><section><div class="scan-h"><h2>Blocks</h2><a class="a" href="#/blocks">All blocks</a></div>${list('l-b')}</section><section><div class="scan-h"><h2>Transactions</h2><a class="a" href="#/transactions">All transactions</a></div>${list('l-t')}<p id="no-t" class="small" hidden>No transactions yet. <a class="a" href="haven-app.html">Send the first one from Haven.</a></p></section></div>`;
    const run = async () => {
      const [{ blocks }, { transactions }] = await Promise.all([get('/rpc/explorer/blocks?limit=10'), get('/rpc/explorer/transactions?limit=8')]);
      if (!alive()) return;
      keyed($('#l-b'), blocks, (b) => b.hash, blockRow);
      keyed($('#l-t'), transactions, (t) => t.hash, txRow());
      $('#no-t').hidden = transactions.length > 0;
    };
    await run(); return run;
  },
  async blocks([before], alive) {
    const size = 25, top = /^\d+$/.test(before || '') ? Number(before) : 0;
    const load = () => get(`/rpc/explorer/blocks?limit=${size}${top ? `&before=${top}` : ''}`);
    const first = await load();
    if (!alive()) return;
    const last = first.blocks.at(-1)?.height ?? 0;
    view.innerHTML = `<h2>Blocks</h2>${list('l-b')}<div class="acts">${top ? '<a class="btn btn-2" href="#/blocks">Newest</a>' : ''}${last > 0 ? `<a class="btn btn-2" id="older" href="#/blocks/${last}">Older</a>` : ''}</div>`;
    const show = ({ blocks }) => { keyed($('#l-b'), blocks, (b) => b.hash, blockRow); const o = $('#older'); if (o && blocks.length) o.href = `#/blocks/${blocks.at(-1).height}`; };
    show(first);
    return top ? null : async () => { const d = await load(); if (alive()) show(d); };
  },
  async transactions(_, alive) {
    view.innerHTML = `<h2>Transactions</h2>${list('l-t')}<p id="no-t" class="small" hidden>No transactions yet. <a class="a" href="haven-app.html">Send the first one from Haven.</a></p><p class="small" id="cap" hidden>These are the latest 100. For older ones, search for an address or open a block.</p>`;
    const run = async () => {
      const { transactions } = await get('/rpc/explorer/transactions?limit=100');
      if (!alive()) return;
      keyed($('#l-t'), transactions, (t) => t.hash, txRow());
      $('#no-t').hidden = transactions.length > 0; $('#cap').hidden = transactions.length < 100;
    };
    await run(); return run;
  },
  async block([id], alive) {
    const data = await get(`/rpc/explorer/block/${encodeURIComponent(id)}`).catch((e) => { if (e.status === 404) return null; throw e; });
    if (!alive()) return;
    if (!data) { view.innerHTML = none('No such block', /^\d+$/.test(id) && Number(id) > (net.health?.height ?? 0) ? `The chain hasn’t reached block ${num(id)} yet.` : 'Nothing on this chain has that height or hash.'); return; }
    const b = data.block ?? data, txs = data.transactions ?? b.transactions ?? [];
    view.innerHTML = `<div class="scan-h"><h2>Block ${num(b.height)}</h2><div class="acts">${b.height > 0 ? `<a class="btn btn-2 btn-s" href="#/block/${b.height - 1}">Previous</a>` : ''}<a class="btn btn-2 btn-s" id="next" href="#/block/${b.height + 1}">Next</a></div></div>
      ${facts([['Finalised', b.timestamp ? `${when(b.timestamp)}, ${new Date(b.timestamp * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'medium' })}` : 'At launch'], ['Transactions', count(b.tx_count ?? txs.length)], ['Hash', copyable(b.hash)],
        b.height > 0 && ['Previous block', `<a class="a mono full" href="#/block/${b.height - 1}">${esc(b.previous_hash)}</a>`], b.proposer && ['Proposed by', mono(short(b.proposer, 16, 8))],
        b.merkle_root && ['Merkle root', mono(b.merkle_root)], ['Epoch', num(b.epoch)], ['Shard', num(b.shard_id)], ['Protocol version', b.protocol_version], b.consensus_mode && ['Consensus', b.consensus_mode === 'PosNormal' ? 'Proof of stake' : esc(b.consensus_mode)]])}
      ${txs.length ? `<h3>Transactions</h3>${list('l-t')}` : ''}`;
    if (txs.length) keyed($('#l-t'), txs, (t) => t.hash, txRow());
    const next = () => { const n = $('#next'); if (n) n.hidden = b.height >= (net.health?.height ?? b.height); }; next();
    return next;
  },
  async tx([hash], alive) {
    if (!HASH.test(hash || '')) { view.innerHTML = none('Not a transaction ID', 'A transaction ID is 64 characters, using 0 to 9 and a to f.'); return; }
    hash = hash.toLowerCase();
    let drawn = '';
    const run = async () => {
      const r = await get(`/rpc/tx/receipt/${hash}`).catch((e) => { if (e.status === 404) return null; throw e; });
      const pending = r ? null : await get(`/rpc/tx/status/${hash}`);
      if (!alive()) return true;
      const state = r ? 'final' : pending.status;
      if (state === drawn) { if (r) $('#conf').textContent = num(r.confirmations); return; }
      drawn = state;
      if (!r) { view.innerHTML = pending.status === 'pending' ? `<h2>Waiting for a block</h2><p class="lead">The node has this transaction and will put it in one of the next blocks. This page updates by itself.</p>${facts([['Transaction', copyable(hash)]])}` : `${none('No such transaction', 'This chain has no transaction with that ID. If you just sent it, it may have been dropped before reaching a block.')}`; return; }
      const t = r.transaction;
      view.innerHTML = `<h2 class="big">${bleep(t.amount)} <small>BLEEP</small></h2>
        <div class="route-line"><div><span>From</span>${link.address(t.sender, t.sender)}</div><div><span>To</span>${link.address(t.receiver, t.receiver)}</div></div>
        ${facts([['Status', `<b class="ok">Finalised</b> in block ${link.block(r.block_height)}`], ['Confirmations', `<span id="conf">${num(r.confirmations)}</span>`], ['Signed', `${when(t.timestamp)}`], ['Transaction', copyable(hash)], ['Block hash', mono(r.block_hash)], ['Place in block', num(r.transaction_index + 1)], ['Sender’s nonce', num(t.nonce)], ['Chain', esc(t.chain_id)], r.state_root && ['State root after', mono(r.state_root)]])}`;
    };
    await run(); return run;
  },
  async address([raw], alive) {
    const address = decodeURIComponent(raw || '');
    if (!address) { location.hash = '#/'; return; }
    const path = encodeURIComponent(address);
    const known = { 'bleep:treasury:transaction-fees': 'Transaction fee treasury' }[address];
    view.innerHTML = `<h2>${known || (net.faucet === address ? 'Test faucet' : 'Address')}</h2><p class="addr-line">${copyable(address)}</p>
      <p class="big"><b id="bal">–</b> <small>BLEEP</small></p>${facts([['Transactions sent', '<span id="sent">–</span>'], ['Proof', '<button class="link" id="prove">Check this balance yourself</button><span id="proof" role="status"></span>']])}
      <h3>Activity</h3>${list('l-t')}<p id="no-t" class="small" hidden>Nothing has moved in or out of this address yet.</p>`;
    const run = async () => {
      const [a, { transactions }] = await Promise.all([get(`/rpc/explorer/address/${path}`), get(`/rpc/explorer/transactions?limit=100&address=${path}`)]);
      if (!alive()) return;
      $('#bal').textContent = bleep(a.balance); $('#sent').textContent = num(a.nonce);
      keyed($('#l-t'), transactions, (t) => t.hash, txRow(address));
      $('#no-t').hidden = transactions.length > 0;
    };
    $('#prove').addEventListener('click', () => prove(path));
    await run(); return run;
  },
  async validators(_, alive) {
    const run = async () => {
      const v = await get('/rpc/explorer/validators');
      if (!alive()) return true;
      const html = `<h2>Validators</h2><p class="lead">${v.count === 1 ? 'One validator is' : `${num(v.count)} validators are`} finalising blocks, with ${bleep(v.total_stake)} BLEEP staked.</p>
        <div class="tbl wide"><table><thead><tr><th>Validator</th><th>Stake</th><th>Share</th><th>Status</th><th>Slashed</th><th>Joined in epoch</th></tr></thead><tbody>${v.validators.map((x) => `<tr><th class="mono">${esc(x.id)}</th><td>${bleep(x.stake)}</td><td>${(Number(x.stake) / Math.max(1, Number(v.total_stake)) * 100).toFixed(1)}%</td><td>${esc(x.status)}${x.can_participate ? '' : ', not voting'}</td><td>${bleep(x.total_slashed)}</td><td>${num(x.joined_epoch)}</td></tr>`).join('')}</tbody></table></div>`;
      if (run.last !== html) view.innerHTML = run.last = html;
    };
    await run(); return run;
  },
};

/* account proof, recomputed in the browser */
let worker;
async function prove(path) {
  const out = $('#proof'), button = $('#prove');
  button.hidden = true; out.textContent = 'Fetching the proof.';
  try {
    worker ??= createWorker();
    for (let i = 0; i < 5; i++) { // the balance and the proof must come from the same block
      const [state, proof] = await Promise.all([get(`/rpc/state/${path}`), get(`/rpc/proof/${path}`)]);
      if (state.state_root !== proof.root) continue;
      const { ok, root } = await worker('proof', { account: state, proof });
      out.innerHTML = ok ? `<b class="ok">It checks out.</b> Your browser hashed ${proof.exists ? `a balance of ${bleep(state.balance)} BLEEP` : 'an empty account'} up through 256 levels and got the chain’s state root, ${mono(short(root, 10, 8))}, at block ${num(state.block_height)}.` : '<b class="bad">It doesn’t match.</b> This balance does not lead to the state root the node reported.';
      return;
    }
    throw new Error('The chain moved while checking.');
  } catch (e) { out.textContent = `${e.message} `; button.hidden = false; button.textContent = 'Try again'; }
}

/* routing */
let visit = 0, refresh = null, busy = false;
async function route() {
  const mine = ++visit, alive = () => mine === visit;
  const [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const page = Object.hasOwn(pages, name) ? name : 'home';
  document.querySelectorAll('.scan-tabs a').forEach((a) => { const on = a.getAttribute('href') === (page === 'home' ? '#/' : `#/${page}`); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  document.body.classList.toggle('scan-inner', page !== 'home');
  refresh = null; view.innerHTML = loading;
  try { const again = await pages[page](args, alive); if (alive()) refresh = typeof again === 'function' ? again : null; }
  catch (e) { if (alive()) view.innerHTML = net.online === false ? offline() : none('That didn’t load', `${esc(e.message)} <button class="link" id="again">Try again</button>`); }
}
const offline = () => `<h2>No node connected</h2><p class="lead">This site can’t reach a BLEEP node right now, so there’s nothing to show. It will fill in by itself when one answers. You can also run your own.</p><div class="acts"><a class="btn" href="developers.html#connect">Run a node and connect it</a></div>`;
addEventListener('hashchange', () => { route(); if (visit > 1) scrollTo({ top: Math.min(scrollY, view.getBoundingClientRect().top + scrollY - 170) }); });
view.addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) copy(c, c.dataset.copy); if (e.target.id === 'again') route(); });

/* search */
const note = $('#find-note');
$('#find').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#q').value.trim(), number = q.replace(/[,\s]/g, '');
  note.textContent = '';
  const go = (h) => { $('#q').value = ''; $('#q').blur(); location.hash === h ? route() : (location.hash = h); };
  if (!q) return $('#q').focus();
  if (/^\d{1,15}$/.test(number)) return go(`#/block/${Number(number)}`);
  if (ADDRESS.test(q) || /^bleep:[\w:.-]{1,120}$/.test(q)) return go(`#/address/${encodeURIComponent(q)}`);
  if (!HASH.test(q)) { note.textContent = /^bleep/i.test(q) ? 'That address isn’t complete. It should be BLEEP2 followed by 40 characters.' : 'Enter a block number, a 64-character ID, or an address starting with BLEEP2.'; return; }
  const isBlock = await get(`/rpc/explorer/block/${q.toLowerCase()}`).then(() => true, () => false);
  go(isBlock ? `#/block/${q.toLowerCase()}` : `#/tx/${q.toLowerCase()}`);
});

/* the pulse: one bar per block, tall when it carries transactions */
const bars = $('.pulse-bars'); let tip = null;
async function pulse() {
  const [{ blocks }, supply] = await Promise.all([get(`/rpc/explorer/blocks?limit=${PULSE}`), get('/rpc/economics/supply').catch(() => null)]);
  const real = blocks.filter((b) => b.timestamp);
  $('#pulse').hidden = blocks.length < 2;
  keyed(bars, [...blocks].reverse(), (b) => b.hash, (b) => `<a href="#/block/${b.height}" tabindex="-1" title="Block ${num(b.height)}, ${count(b.tx_count).toLowerCase()}" class="${b.tx_count ? 'has' : ''}" style="--h:${b.tx_count ? Math.min(100, 34 + Math.log2(b.tx_count + 1) * 14) : 9}%"></a>`);
  if (real.length > 1) { $('#n-time').textContent = `${((real[0].timestamp - real.at(-1).timestamp) / (real.length - 1)).toFixed(1)} s`; $('#pulse-from').textContent = ago(real.at(-1).timestamp); }
  if (supply) $('#n-supply').textContent = num(BigInt(supply.circulating_supply) / 100_000_000n);
}
onNet(async ({ online, health, gateway }, changed) => {
  const line = $('#net');
  if (!online) { line.textContent = 'Not connected to a BLEEP node. Trying again.'; if (changed && !view.querySelector('dl,li')) { visit++; refresh = null; view.innerHTML = offline(); } tip = null; document.body.classList.add('scan-off'); return; }
  const back = document.body.classList.contains('scan-off'); document.body.classList.remove('scan-off');
  $('#n-height').textContent = num(health.height); $('#n-pool').textContent = num(health.pool_pending_count);
  const quiet = health.tip_age_secs > 60 && health.height > 0;
  line.textContent = `Connected to ${gateway?.label ? `${gateway.label}, chain ` : ''}${health.chain_id}.${quiet ? ` No new block for ${num(health.tip_age_secs)} seconds.` : ''}`;
  if (gateway?.faucet && !net.faucet) get('/faucet/status').then((f) => { net.faucet = f.address; }, () => {});
  if (back) route();
  if (health.tip_hash === tip || busy) return;
  tip = health.tip_hash; busy = true;
  try { await Promise.all([pulse(), refresh?.()]); } catch { tip = null; } finally { busy = false; }
});
route(); start();
