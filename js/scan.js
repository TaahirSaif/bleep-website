// BLEEPscan. Pages read the explorer's index (/api/*, see explorer/). Only the balance check asks the node directly.
import { $, ADDRESS, HASH, ago, bleep, checkBalance, connection, copy, createWorker, decimal, esc, get, keyed, live, num, short, when } from './net.js';
import { CAPABILITIES, CHAINS, ECONOMICS, ENDPOINTS, EXECUTOR_TIERS, FUTURE_CHAINS, ROUTES } from './connect.js';

const view = $('#scan'), PULSE = 90, PAGE = 25;
const api = (path) => get(`/api/${path}`), found = (p) => p.catch((e) => { if (e.status === 404) return null; throw e; });
const link = { block: (id, t = num(id)) => `<a class="a" href="#/block/${id}">${t}</a>`, tx: (h, t = short(h, 10, 8)) => `<a class="a mono" href="#/tx/${h}">${t}</a>`, address: (a, t = short(a, 12, 6)) => `<a class="a mono" href="#/address/${encodeURIComponent(a)}">${esc(t)}</a>` };
const etherscan = (kind, id, t = short(id, 10, 8)) => `<a class="a mono" href="https://sepolia.etherscan.io/${kind}/${encodeURIComponent(id)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const count = (n) => (n === 0 ? 'Empty' : `${num(n)} transaction${n === 1 ? '' : 's'}`);
const loading = '<p class="scan-wait">Loading.</p>';
const CHAIN = { bleep: 'BLEEP', ethereum: 'Ethereum Sepolia' }, chain = (c) => (c ? CHAIN[c] ?? esc(c) : 'Not known');
const amountOn = (c, v) => (v == null ? 'Not known' : c === 'bleep' ? `${bleep(v)} BLEEP` : c === 'ethereum' ? `${decimal(v, 18)} ETH` : esc(v));
const date = (t) => new Date(t * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'medium' });

/* rows */
const blockRow = (b) => `<li><a class="row" href="#/block/${b.height}"><b>${num(b.height)}</b><span class="${b.tx_count ? 'has' : ''}">${count(b.tx_count)}</span>${when(b.timestamp)}</a></li>`;
const txRow = (own) => (t) => {
  const out = t.sender === own, other = own ? (out ? t.receiver : t.sender) : null;
  return `<li class="tx-row"><b>${own ? (out ? '−' : '+') : ''}${bleep(t.amount)} <small>BLEEP</small></b>
    <span>${own ? `${out ? 'To' : 'From'} ${link.address(other)}` : `${link.address(t.sender)} to ${link.address(t.receiver)}`}</span>
    <span class="end">${link.tx(t.hash, 'Details')} ${when(t.timestamp)}</span></li>`;
};
const TONE = { completed: 'ok', verified: 'ok', failed: 'bad', expired: 'bad', refunded: 'bad' };
const SAID = { submitted: 'Submitted', pending: 'Pending', confirmed: 'Confirmed on BLEEP', verified: 'Proof accepted by BLEEP', relayed: 'Relayed', completed: 'Completed', failed: 'Failed', expired: 'Expired', refunded: 'Refunded' };
const msgRow = (m) => `<li class="tx-row"><b>${amountOn(m.source.chain ?? 'bleep', m.amount)}</b><span><a class="a mono" href="#/interchain/${m.id}">${short(m.id, 10, 8)}</a> from ${chain(m.source.chain)} to ${chain(m.destination.chain)}</span><span class="end"><b class="${TONE[m.status] ?? ''}">${SAID[m.status]}</b> ${when(m.first_seen_at)}</span></li>`;
const facts = (rows) => `<dl class="facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const mono = (s) => `<span class="mono full">${esc(s)}</span>`;
const copyable = (s) => `${mono(s)} <button class="link" data-copy="${esc(s)}">Copy</button>`;
const list = (id) => `<ul class="scan-list" id="${id}"></ul>`;
const none = (title, text) => `<h2>${title}</h2><p class="lead">${text}</p>`;
const pick = (label, at, options) => `<div class="scan-pick" role="group" aria-label="${label}">${options.map(([to, text, on]) => `<a href="#/${at}${to}"${on ? ' aria-current="true"' : ''}>${text}</a>`).join('')}</div>`;
const chip = (status, text) => `<span class="cx-chip ${status}">${esc(text)}</span>`;

/** A list with an "Older" link. Only the newest page keeps updating. */
async function paged({ alive, path, at, cursor, row, key, head, empty }) {
  const load = () => api(`${path}${path.includes('?') ? '&' : '?'}limit=${PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`), first = await load();
  if (!alive()) return;
  if (head !== null) view.innerHTML = head;
  view.insertAdjacentHTML('beforeend', `${list('l')}<p class="lead" id="none">${empty}</p><div class="acts">${cursor ? `<a class="btn btn-2" href="#/${at}">Newest</a>` : ''}<a class="btn btn-2" id="older">Older</a></div>`);
  const show = ({ data, next }) => { keyed($('#l'), data, key, row); $('#none').hidden = data.length > 0; $('#l').hidden = !data.length; const o = $('#older'); o.hidden = !next; if (next) o.href = `#/${at}/${next}`; };
  show(first);
  return cursor ? null : async () => { const d = await load(); if (alive()) show(d); };
}
const noTransfers = 'No transactions yet. <a class="a" href="haven-app.html">Send the first one from Haven.</a>';
const unwatched = 'This BLEEPscan isn’t watching Ethereum Sepolia yet, so it can’t confirm deliveries there.';

/* Each page returns an optional function that runs again whenever the index moves. */
const pages = {
  async home(_, alive) {
    view.innerHTML = `<div class="scan-two"><section><div class="scan-h"><h2>Blocks</h2><a class="a" href="#/blocks">All blocks</a></div>${list('l-b')}</section><section><div class="scan-h"><h2>Transactions</h2><a class="a" href="#/transactions">All transactions</a></div>${list('l-t')}<p id="no-t" class="small" hidden>${noTransfers}</p></section></div>
      <section class="scan-below"><div class="scan-h"><h2>Interchain</h2><span class="cx-links"><a class="a" href="#/interchain">All messages</a><a class="a" href="#/connect">About BLEEP Connect</a></span></div>${list('l-m')}<p id="no-m" hidden></p></section>`;
    const run = async () => {
      const [b, t, m] = await Promise.all([api('blocks?limit=10'), api('transactions?limit=8'), api('interchain?limit=5')]);
      if (!alive()) return;
      keyed($('#l-b'), b.data, (x) => x.hash, blockRow); keyed($('#l-t'), t.data, (x) => x.hash, txRow()); keyed($('#l-m'), m.data, (x) => x.id + x.status, msgRow);
      $('#no-t').hidden = t.data.length > 0; $('#l-m').hidden = !m.data.length; $('#no-m').hidden = m.data.length > 0;
      $('#no-m').textContent = 'No transfers have gone through BLEEP Connect on this chain yet.';
    };
    await run(); return run;
  },
  blocks([filled, cursor], alive) {
    if (filled !== 'filled') [filled, cursor] = ['', filled];
    return paged({ alive, cursor, path: `blocks${filled ? '?filled=1' : ''}`, at: `blocks${filled ? '/filled' : ''}`, row: blockRow, key: (b) => b.hash, empty: 'No blocks here.', head: `<div class="scan-h"><h2>Blocks</h2>${pick('Show', 'blocks', [['', 'All', !filled], ['/filled', 'With transactions', filled]])}</div>` });
  },
  transactions: ([cursor], alive) => paged({ alive, cursor, path: 'transactions', at: 'transactions', row: txRow(), key: (t) => t.hash, empty: noTransfers, head: '<h2>Transactions</h2>' }),
  async block([id = ''], alive) {
    const r = await found(api(`blocks/${encodeURIComponent(id)}`));
    if (!alive()) return;
    if (!r) { const ahead = /^\d+$/.test(id) && Number(id) > (head?.height ?? 0); view.innerHTML = none('No such block', ahead ? `The chain hasn’t reached block ${num(id)} yet.` : 'BLEEPscan has no block with that height or hash.'); return; }
    const b = r.data, txs = b.transactions;
    view.innerHTML = `<div class="scan-h"><h2>Block ${num(b.height)}</h2><div class="acts">${b.height > 0 ? `<a class="btn btn-2 btn-s" href="#/block/${b.height - 1}">Previous</a>` : ''}<a class="btn btn-2 btn-s" id="next" href="#/block/${b.height + 1}">Next</a></div></div>
      ${facts([['Finalised', b.timestamp ? `${when(b.timestamp)}, ${date(b.timestamp)}` : 'At launch'], ['Transactions', count(b.tx_count)], ['Hash', copyable(b.hash)],
        b.height > 0 && ['Previous block', `<a class="a mono full" href="#/block/${b.height - 1}">${esc(b.previous_hash)}</a>`], b.proposer && ['Proposed by', mono(short(b.proposer, 16, 8))],
        b.merkle_root && ['Merkle root', mono(b.merkle_root)], ['Epoch', num(b.epoch)], ['Shard', num(b.shard_id)], ['Protocol version', esc(b.protocol_version)], b.consensus_mode && ['Consensus', b.consensus_mode === 'PosNormal' ? 'Proof of stake' : esc(b.consensus_mode)]])}
      ${txs.length ? `<h3>Transactions</h3>${list('l-t')}` : ''}`;
    if (txs.length) keyed($('#l-t'), txs, (t) => t.hash, txRow());
    const next = () => { const n = $('#next'); if (n) n.hidden = b.height >= (head?.height ?? b.height); }; next();
    return next;
  },
  async tx([hash = ''], alive) {
    if (!HASH.test(hash)) { view.innerHTML = none('Not a transaction ID', 'A transaction ID is 64 characters, using 0 to 9 and a to f.'); return; }
    hash = hash.toLowerCase();
    let drawn = '';
    const run = async () => {
      const r = await found(api(`transactions/${hash}`)), t = r?.data;
      const waiting = t ? null : (await get(`/rpc/tx/status/${hash}`).catch(() => ({ status: 'unknown' }))).status; // not in the index, so ask the node
      if (!alive()) return;
      const state = t ? `in ${Boolean(t.receipt)}` : waiting;
      if (state === drawn) { if (t) $('#conf').textContent = num(t.confirmations); return; }
      drawn = state;
      if (!t) {
        view.innerHTML = waiting === 'pending' ? `<h2>Waiting for a block</h2><p class="lead">The node has this transaction but no block includes it yet. This page updates by itself.</p>${facts([['Transaction', copyable(hash)]])}`
          : waiting === 'finalized' ? none('Just finalised', 'The node has put this transaction in a block. BLEEPscan is about to read it, and this page will update by itself.')
          : waiting === 'unknown' ? none('Not in the index', 'BLEEPscan has no transaction with that ID, and the node isn’t answering, so it can’t say whether one is waiting.')
          : none('No such transaction', 'This chain has no transaction with that ID. If you just sent it, it may have been dropped before reaching a block.');
        return;
      }
      view.innerHTML = `<h2 class="big">${bleep(t.amount)} <small>BLEEP</small></h2>
        <div class="route-line"><div><span>From</span>${link.address(t.sender, t.sender)}</div><div><span>To</span>${link.address(t.receiver, t.receiver)}</div></div>
        ${facts([['Status', `<b class="ok">Finalised</b> in block ${link.block(t.block_height)}`], ['Execution', t.receipt ? (t.receipt.execution_status === 'success' ? 'Succeeded' : esc(t.receipt.execution_status)) : 'No receipt from the node yet'], ['Fee', t.fee === null ? 'The node doesn’t report it' : `${bleep(t.fee)} BLEEP`], ['Confirmations', `<span id="conf">${num(t.confirmations)}</span>`], ['Block time', date(t.block.timestamp)], ['Signed', when(t.timestamp)],
          ['Transaction', copyable(hash)], ['ID check', t.id_checked ? 'BLEEPscan hashed these details again and got the same ID' : 'Not checked'], ['Block hash', mono(t.block.hash)], ['Place in block', num(t.index + 1)], ['Sender’s nonce', num(t.nonce)], ['Chain', esc(t.chain_id)], t.receipt?.state_root && ['State root after', mono(t.receipt.state_root)]])}`;
    };
    await run(); return run;
  },
  async address([raw = '', way, cursor], alive) {
    const address = decodeURIComponent(raw);
    if (!address) { location.hash = '#/'; return; }
    if (!['in', 'out'].includes(way)) [way, cursor] = ['all', way];
    const path = encodeURIComponent(address), at = `address/${path}`, title = { 'bleep:treasury:transaction-fees': 'Transaction fee treasury', [faucet]: 'Test faucet' }[address] ?? 'Address';
    const load = () => api(`accounts/${path}`), first = await load();
    if (!alive()) return;
    view.innerHTML = `<h2>${title}</h2><p class="addr-line">${copyable(address)}</p><p class="big"><b id="bal"></b> <small id="unit">BLEEP</small></p><p id="bal-from" class="small"></p><div id="acc"></div>
      <div class="scan-h"><h3>Activity</h3>${pick('Show', at, [['', 'All', way === 'all'], ['/in', 'Received', way === 'in'], ['/out', 'Sent', way === 'out']])}</div>`;
    let facted = '';
    const show = ({ data: a }) => {
      const b = a.balance, live = b?.source === 'node';
      $('#bal').textContent = b ? bleep(b.amount) : 'Unavailable'; $('#unit').hidden = !b;
      $('#bal-from').textContent = !b ? 'The node isn’t answering, and BLEEPscan has never seen this address.' : live ? '' : `As of block ${num(b.height)}, ${ago(b.observed_at).toLowerCase()}. The node isn’t answering, so this may be out of date.`;
      const html = facts([['Sent', count(a.sent)], ['Received', count(a.received)], a.first_height !== null && ['First seen', `Block ${link.block(a.first_height)}`], ...a.tokens.map((t) => [esc(t.name), `${decimal(t.balance, t.decimals)} ${esc(t.symbol)}`]), live && ADDRESS.test(address) && ['Proof', '<button class="link" id="prove">Check this balance yourself</button><span id="proof" role="status"></span>']]).replaceAll('Empty', 'None');
      if (html !== facted) { $('#acc').innerHTML = facted = html; $('#prove')?.addEventListener('click', () => prove(address)); }
    };
    show(first);
    const more = await paged({ alive, cursor, path: `accounts/${path}/transactions${way === 'all' ? '' : `?direction=${way}`}`, at: `${at}${way === 'all' ? '' : `/${way}`}`, row: txRow(address), key: (t) => t.hash, head: null, empty: way === 'all' ? 'Nothing has moved in or out of this address yet.' : way === 'in' ? 'Nothing received yet.' : 'Nothing sent yet.' });
    return async () => { const [a] = await Promise.all([load(), more?.()]); if (alive()) show(a); };
  },
  async validators(_, alive) {
    const run = async () => {
      const { data: v, total_stake } = await api('validators');
      if (!alive()) return;
      const voting = v.filter((x) => x.can_participate).length, pc = (n) => `${(n * 100).toFixed(1)}%`;
      const html = `<h2>Validators</h2><p class="lead">${voting === 1 ? 'One validator is' : `${num(voting)} of ${num(v.length)} validators are`} able to vote, with ${bleep(total_stake)} BLEEP staked in all.</p>
        <div class="tbl wide"><table><thead><tr><th>Validator</th><th>Status</th><th>Stake</th><th>Share of stake</th><th>Blocks proposed</th><th>Last proposed</th><th>Slashed</th><th>Joined in epoch</th></tr></thead><tbody>${v.map((x) => `<tr><th class="mono">${esc(x.id)}</th><td>${esc(x.status)}${x.can_participate ? '' : ', not voting'}</td><td class="n">${bleep(x.stake)}</td><td class="n">${pc(x.stake_share)}</td><td class="n">${num(x.blocks_proposed)}, ${pc(x.block_share)}</td><td class="n">${x.last_block === null ? 'Never' : link.block(x.last_block)}</td><td class="n">${bleep(x.total_slashed)}</td><td class="n">${num(x.joined_epoch)}</td></tr>`).join('')}</tbody></table></div>`;
      if (run.last !== html) view.innerHTML = run.last = html;
    };
    await run(); return run;
  },
  async tokens(_, alive) {
    const run = async () => {
      const { data: [b, ...pats] } = await api('tokens');
      if (!alive()) return;
      const some = (v) => (v === null ? 'Not known' : `${bleep(v)} BLEEP`);
      const html = `<h2>Tokens</h2>${facts([['Native token', 'BLEEP'], ['In circulation', some(b.circulating_supply)], ['Most there can ever be', some(b.maximum_supply)], ['Burned so far', some(b.total_burned)], ['Smallest unit', '0.00000001 BLEEP']])}
        <h3>Programmable asset tokens</h3>${pats.length ? `<div class="tbl wide"><table><thead><tr><th>Token</th><th>In circulation</th><th>Cap</th><th>Burned</th><th>Status</th><th>Owner</th></tr></thead><tbody>${pats.map((t) => `<tr><th>${esc(t.name)} (${esc(t.symbol)})</th><td class="n">${decimal(t.circulating_supply, t.decimals)}</td><td class="n">${decimal(t.maximum_supply, t.decimals)}</td><td class="n">${decimal(t.total_burned, t.decimals)}</td><td>${t.frozen ? 'Frozen' : 'Active'}</td><td>${ADDRESS.test(t.owner) ? link.address(t.owner) : esc(t.owner)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Nobody has created one on this chain yet.</p>'}`;
      if (run.last !== html) view.innerHTML = run.last = html;
    };
    await run(); return run;
  },
  async interchain([first, cursor], alive) {
    if (HASH.test(first ?? '')) return message(first.toLowerCase(), alive);
    const status = Object.hasOwn(SAID, first ?? '') ? first : ''; if (!status) cursor = first;
    const n = (await api('network')).data.sepolia;
    if (!alive()) return;
    return paged({ alive, cursor, path: `interchain${status ? `?status=${status}` : ''}`, at: `interchain${status ? `/${status}` : ''}`, row: msgRow, key: (m) => m.id + m.status, empty: status ? 'No messages with that status.' : 'No transfers have gone through BLEEP Connect on this chain yet.',
      head: `<h2>Interchain</h2><p class="lead">Transfers between BLEEP and Ethereum Sepolia. One counts as completed only when BLEEP reports it settled and BLEEPscan has seen the delivery succeed on Sepolia itself.</p>${n.watched ? '' : `<p class="scan-warn">${unwatched}</p>`}${pick('Status', 'interchain', [['', 'All', !status], ...Object.entries(SAID).filter(([k]) => ['pending', 'confirmed', 'verified', 'relayed', 'completed', 'failed', 'expired', 'refunded'].includes(k)).map(([k]) => [`/${k}`, k[0].toUpperCase() + k.slice(1), status === k])])}` });
  },
  async connect(_, alive) {
    const settled = (p) => p.then((v) => v, () => null);
    const run = async () => {
      const [n, st, pend, msgs] = await Promise.all([settled(api('network')), settled(api('stats')), settled(get('/rpc/connect/intents/pending')), settled(api('interchain?limit=5'))]);
      if (!alive()) return;
      const sep = n?.data?.sepolia ?? {}, counts = st?.data?.interchain, waiting = pend ? pend.count ?? pend.intents?.length ?? null : null;
      const card = (head, body, foot = '') => `<article class="cx-card">${head}<p>${body}</p>${foot}</article>`;
      const cardHead = (title, status, text) => `<div class="cx-card-h"><h4>${esc(title)}</h4>${chip(status, text)}</div>`;
      const html = `<h2>BLEEP Connect</h2><p class="lead">BLEEP Connect moves value between BLEEP and other blockchains with no permanently privileged operator and no trusted multisig. Four routes trade speed against certainty. This page shows what each can do, which networks are coming soon, and the transfers BLEEPscan has actually seen.</p>
        <p class="scan-warn">Testnet prototype. BLEEP Connect is unaudited testnet code, and no production Sepolia contract address is published here — be suspicious of any address you’re sent.</p>
        ${facts([['Ethereum Sepolia', sep.watched ? `Deliveries being read${sep.block != null ? `, up to block ${num(sep.block)}` : ''}` : 'Not being read yet — the contract address isn’t set'],
          ['Transfers followed here', counts ? `${num(counts.total)} in all · ${num(counts.by_status?.completed ?? 0)} completed` : 'Not known'],
          ['Waiting for an executor', waiting === null ? 'Not reported by the node' : `${num(waiting)} right now`],
          ['Protocol fee', '0.1% of the transfer'], ['Missed deadline', '30% of the executor’s bond is slashed']])}
        <h3>Four routes across</h3>
        <div class="cx-grid">${ROUTES.map((r) => card(cardHead(r.name, r.status.startsWith('Prototype') ? 'live' : 'soon', r.status) + `<p class="cx-sub">${esc(r.kind)} · ${esc(r.time)}</p>`, `${esc(r.detail)}</p><p class="cx-trust"><b>You trust</b> ${esc(r.trust)}.`)).join('')}</div>
        <h3>Networks</h3>
        <div class="cx-grid">${CHAINS.map((c) => card(cardHead(c.name, c.status, c.statusText), esc(c.note), `<p class="cx-meta">Finality ${esc(c.finality)} · ${c.decimals} decimals</p>`)).join('')}
          ${card(cardHead(FUTURE_CHAINS.join(' · '), 'soon', 'Coming soon'), 'Named in the protocol’s chain types, with no adapter written yet. Each arrives the same way: an adapter, a delivery contract to read, and a watcher here.')}</div>
        <p class="small" style="margin-top:18px">An adapter in the code is not a live bridge. Only Ethereum Sepolia has deliveries BLEEPscan can read and check today, so every other network stays “coming soon” until it has the same.</p>
        <h3>Recent transfers</h3>
        ${msgs === null ? '<p>BLEEPscan’s index isn’t answering right now.</p>' : msgs.data.length ? `<ul class="scan-list">${msgs.data.map(msgRow).join('')}</ul><div class="acts"><a class="btn btn-2" href="#/interchain">All transfers</a></div>` : '<p>No transfers have gone through BLEEP Connect on this chain yet.</p>'}
        <h3>How executors earn it</h3>
        <p class="lead">Someone else fronts the money on the destination chain, then gets paid back on BLEEP. The bond keeps them honest, and the bond they must post shrinks as their record grows.</p>
        <div class="tbl wide"><table><thead><tr><th>Tier</th><th>Bond posted</th><th>Coded cap</th><th>Successful transfers first</th><th>Failure limit</th></tr></thead><tbody>${EXECUTOR_TIERS.map((t) => `<tr><th>${esc(t.name)}</th><td class="n">${esc(t.bond)}</td><td class="n">${esc(t.cap)}</td><td class="n">${esc(t.successes)}</td><td class="n">${esc(t.failure)}</td></tr>`).join('')}</tbody></table></div>
        <p class="small">Caps are the protocol’s own dollar equivalents. The auction runs ${ECONOMICS.auctionSecs} seconds, the winner has ${ECONOMICS.timeoutSecs} seconds to deliver, intents expire after ${ECONOMICS.intentExpirySecs / 60} minutes, and no executor stakes less than ${esc(ECONOMICS.minStake)}.</p>
        <h3>Under the hood</h3>
        ${facts(CAPABILITIES.map(([t, x]) => [t, esc(x)]))}
        <h3>For developers</h3>
        ${facts(ENDPOINTS.map(([m, p, d]) => [`<span class="mono">${m}</span>`, `<span class="mono">${esc(p)}</span> ${esc(d)}`]))}
        <p class="small">Submitting needs a logged-in session and an escrow proof. The full endpoint list is on the <a class="a" href="developers.html#rpc">developers page</a>, and the source is the <a class="a" href="https://github.com/BleepEcosystem/BLEEP-v1/tree/main/crates/bleep-interop" target="_blank" rel="noopener">bleep-interop crate</a>.</p>`;
      if (run.last !== html) view.innerHTML = run.last = html;
    };
    await run(); return run;
  },
  async contracts([address], alive) {
    if (address) return contract(address, alive);
    const [{ data }, { data: n }] = await Promise.all([api('contracts'), api('network')]);
    if (!alive()) return;
    view.innerHTML = `<h2>Contracts</h2>${data.length ? `<p class="lead">BLEEPscan reads these directly from Ethereum Sepolia.</p>${data.map((c) => facts([['Contract', `<a class="a" href="#/contracts/${c.address}">${esc(c.name)}</a>. ${esc(c.about)}.`], ['Address', copyable(c.address)], ['Network', `${esc(c.network)}, chain ${c.chain_id}`], ['Events', num(c.events)], ['Calls', `${num(c.calls)}${c.reverted ? `, ${num(c.reverted)} reverted` : ''}`], ['Read up to block', c.indexed_to === null ? 'Not started' : num(c.indexed_to)]])).join('')}${n.sepolia.error ? `<p class="scan-warn">Sepolia isn’t answering at the moment. This is what was read before.</p>` : ''}` : `<p class="lead">${unwatched} The BLEEP Connect contract will appear here once its address on Sepolia is set.</p>`}`;
  },
};

const BY = { node: 'Reported by BLEEP', sepolia: 'Seen on Sepolia by BLEEPscan' }, STEP = { done: '', waiting: 'Not yet', pending: 'Submitted, not accepted yet', claimed: 'BLEEP says so. Not seen on Sepolia', unknown: 'Can’t be checked here', failed: 'Failed', stopped: 'Didn’t happen' };
async function message(id, alive) {
  const run = async () => {
    const r = await found(api(`interchain/${id}`));
    if (!alive()) return;
    if (!r) { view.innerHTML = none('No such message', 'BLEEPscan has no BLEEP Connect message with that ID.'); return; }
    const m = r.data, d = m.destination, tx = (h) => (h ? etherscan('tx', h, h) : 'None seen');
    const html = `<h2 class="big ${TONE[m.status] ?? ''}">${SAID[m.status]}</h2><p class="lead">${amountOn(m.source.chain ?? 'bleep', m.amount)}, from ${chain(m.source.chain)} to ${chain(d.chain)}</p>
      ${m.warning ? `<p class="scan-warn">${esc(m.warning)}</p>` : ''}${m.source.missing ? `<p class="scan-warn">${m.source.state ? 'The BLEEP node no longer knows this message. This is the last thing it said.' : 'BLEEP has never reported this message. It was only seen on Sepolia.'}</p>` : ''}${d.state === 'unwatched' ? `<p class="scan-warn">${unwatched}</p>` : ''}
      <div class="scan-msg"><ol class="scan-steps">${m.stages.map((s) => `<li class="s-${s.state}"><b>${esc(s.name)}</b><span>${[s.state === 'done' && s.by ? BY[s.by] : STEP[s.state], s.at && date(s.at)].filter(Boolean).join('. ')}</span></li>`).join('')}</ol>
      ${facts([['Message', copyable(m.id)], ['Sender', m.sender ? (ADDRESS.test(m.sender) ? link.address(m.sender, m.sender) : mono(m.sender)) : 'Not known'], ['Recipient', m.recipient ? (/^0x[0-9a-f]{40}$/i.test(m.recipient) ? etherscan('address', m.recipient, m.recipient) : mono(m.recipient)) : 'Not known'], ['Least to be delivered', amountOn(d.chain, m.minimum_amount)], ['Delivered', d.amount === null ? 'Nothing seen' : amountOn(d.chain, d.amount)],
        ['BLEEP’s state', m.source.state ? `${esc(m.source.state)}, last checked ${when(m.source.reported_at)}` : 'Never reported'], ['Sepolia transaction', tx(d.tx)], !d.tx && d.claimed_tx && ['Transaction BLEEP names', tx(d.claimed_tx)], d.block && ['Sepolia block', num(d.block)],
        m.source.detail?.escrow_tx && ['Escrow on BLEEP', HASH.test(m.source.detail.escrow_tx) ? link.tx(m.source.detail.escrow_tx) : mono(m.source.detail.escrow_tx)], ['Proof', { none: 'None yet', pending: 'Submitted, not accepted yet', reported: 'BLEEP reports it accepted. BLEEPscan doesn’t check the proof itself' }[m.verification]], m.created_at && ['Created', date(m.created_at)], m.expires_at && ['Expires', date(m.expires_at)], ['First seen here', date(m.first_seen_at)]])}</div>`;
    if (run.last !== html) view.innerHTML = run.last = html;
  };
  await run(); return run;
}
async function contract(address, alive) {
  const run = async () => {
    const r = await found(api(`contracts/${encodeURIComponent(address)}`));
    if (!alive()) return;
    if (!r) { view.innerHTML = none('Not followed', 'BLEEPscan only follows the BLEEP Connect contracts.'); return; }
    const c = r.data, msg = (id) => (id ? `<a class="a mono" href="#/interchain/${id}">${short(id, 8, 6)}</a>` : '');
    const value = (k, v) => `${esc(k)} ${k === 'amount' ? `${decimal(v, 18)} ETH` : /^0x[0-9a-f]{40}$/i.test(v) ? esc(short(v, 8, 6)) : esc(short(String(v), 10, 6))}`;
    const html = `<h2>${esc(c.name)}</h2><p class="lead">${esc(c.about)}.</p>${facts([['Address', `${etherscan('address', c.address, c.address)} <button class="link" data-copy="${c.address}">Copy</button>`], ['Network', `${esc(c.network)}, chain ${c.chain_id}`], ['Read up to block', c.indexed_to === null ? 'Not started' : num(c.indexed_to)]])}
      <h3>Events</h3>${c.recent_events.length ? `<div class="tbl wide"><table><thead><tr><th>Event</th><th>Message</th><th>Details</th><th>Transaction</th><th>Block</th><th>Time</th></tr></thead><tbody>${c.recent_events.map((e) => `<tr><th>${esc(e.name)}</th><td>${msg(e.message_id)}</td><td>${Object.entries(e.params).filter(([k]) => ['recipient', 'amount', 'owner'].includes(k)).map(([k, v]) => value(k, v)).join('<br>')}</td><td>${etherscan('tx', e.tx_hash)}</td><td class="n">${num(e.block_number)}</td><td class="n">${when(e.timestamp)}</td></tr>`).join('')}</tbody></table></div>` : '<p>None seen yet.</p>'}
      <h3>Calls</h3>${c.recent_calls.length ? `<div class="tbl wide"><table><thead><tr><th>Call</th><th>Result</th><th>Message</th><th>Sent by</th><th>Transaction</th><th>Block</th><th>Time</th></tr></thead><tbody>${c.recent_calls.map((e) => `<tr><th>${esc(e.method)}</th><td class="${e.status === 'success' ? 'yes' : 'bad'}">${e.status === 'success' ? 'Succeeded' : 'Reverted'}</td><td>${msg(e.message_id)}</td><td class="mono">${esc(short(e.sender, 8, 6))}</td><td>${etherscan('tx', e.tx_hash)}</td><td class="n">${num(e.block_number)}</td><td class="n">${when(e.timestamp)}</td></tr>`).join('')}</tbody></table></div>` : '<p>None seen yet.</p>'}`;
    if (run.last !== html) view.innerHTML = run.last = html;
  };
  await run(); return run;
}

/* account proof, recomputed in the browser */
let worker;
async function prove(address) {
  const out = $('#proof'), button = $('#prove');
  button.hidden = true; out.textContent = 'Fetching the proof.';
  try {
    worker ??= createWorker();
    const { ok, root, state, proof } = await checkBalance(worker, address);
    out.innerHTML = ok ? `<b class="ok">It checks out.</b> Your browser hashed ${proof.exists ? `a balance of ${bleep(state.balance)} BLEEP` : 'an empty account'} up through 256 levels and got the chain’s state root, ${mono(short(root, 10, 8))}, at block ${num(state.block_height)}.` : '<b class="bad">It doesn’t match.</b> This balance does not lead to the state root the node reported.';
  } catch (e) { out.textContent = `${e.message} `; button.hidden = false; button.textContent = 'Try again'; }
}

/* routing */
let visit = 0, refresh = null, failed = false, busy = false, head = null, online = null, faucet = '';
const TAB = { block: 'blocks', tx: 'transactions' };
async function route() {
  const mine = ++visit, alive = () => mine === visit;
  const [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const page = Object.hasOwn(pages, name) ? name : 'home';
  document.querySelectorAll('.scan-tabs a').forEach((a) => { const on = a.getAttribute('href') === (page === 'home' ? '#/' : `#/${TAB[page] ?? page}`); if (on) { a.setAttribute('aria-current', 'page'); a.parentNode.scrollTo?.({ left: a.offsetLeft - 60 }); } else a.removeAttribute('aria-current'); });
  document.body.classList.toggle('scan-inner', page !== 'home');
  refresh = null; failed = false; view.innerHTML = loading;
  try { const again = await pages[page](args, alive); if (alive()) refresh = typeof again === 'function' ? again : null; }
  catch (e) { if (!alive()) return; failed = !(e.status >= 400 && e.status < 500); view.innerHTML = online === false ? offline() : none('That didn’t load', `${esc(e.message)} <button class="link" id="again">Try again</button>`); }
}
const offline = () => `<h2>Not connected</h2><p class="lead">This site can’t reach BLEEPscan’s index right now, so there’s nothing to show. It will fill in by itself when it answers. You can also run your own.</p><div class="acts"><a class="btn" href="developers.html#connect">Run a node and connect it</a></div>`;
addEventListener('hashchange', () => { route(); if (visit > 1) scrollTo({ top: Math.min(scrollY, view.getBoundingClientRect().top + scrollY - 170) }); });
view.addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) copy(c, c.dataset.copy); if (e.target.id === 'again') route(); });

/* search */
const note = $('#find-note'), WHERE = { block: 'block', transaction: 'tx', address: 'address', interchain: 'interchain', contract: 'contracts' };
$('#find').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#q').value.trim();
  note.textContent = '';
  if (!q) return $('#q').focus();
  const plain = q.replace(/[,\s]/g, '');
  if (!/^\d{1,15}$/.test(plain) && !ADDRESS.test(q) && !/^bleep:[\w:.-]{1,120}$/.test(q) && !/^0x[0-9a-f]{40}$/i.test(q) && !/^(0x)?[0-9a-f]{64}$/i.test(q)) { note.textContent = /^bleep/i.test(q) ? 'That address isn’t complete. It should be BLEEP2 followed by 40 characters.' : 'Enter a block number, a 64-character ID, an address starting with BLEEP2, or a contract address.'; return; }
  try {
    const { data: [hit] } = await api(`search?q=${encodeURIComponent(q)}`);
    if (!hit) { note.textContent = /^\d+$/.test(plain) ? `The chain hasn’t reached block ${num(plain)} yet.` : /^0x[0-9a-f]{40}$/i.test(q) ? 'BLEEPscan doesn’t follow that contract.' : 'Nothing on this chain has that ID.'; return; }
    const h = `#/${WHERE[hit.type]}/${encodeURIComponent(hit.id)}`;
    $('#q').value = ''; $('#q').blur(); location.hash === h ? route() : (location.hash = h);
  } catch (err) { note.textContent = err.message; }
});

/* the pulse: one bar per block, tall when it carries transactions */
const bars = $('.pulse-bars');
async function pulse() {
  const [{ data: blocks }, { data: s }] = await Promise.all([api(`blocks?limit=${PULSE}`), api('stats')]);
  $('#pulse').hidden = blocks.length < 2;
  keyed(bars, [...blocks].reverse(), (b) => b.hash, (b) => `<a href="#/block/${b.height}" tabindex="-1" title="Block ${num(b.height)}, ${count(b.tx_count).toLowerCase()}" class="${b.tx_count ? 'has' : ''}" style="--h:${b.tx_count ? Math.min(100, 34 + Math.log2(b.tx_count + 1) * 14) : 9}%"></a>`);
  const oldest = blocks.filter((b) => b.timestamp).at(-1); if (oldest) $('#pulse-from').textContent = ago(oldest.timestamp);
  $('#n-tx').textContent = num(s.transactions); $('#n-val').textContent = num(s.validators.voting);
  if (s.seconds_per_block) $('#n-time').textContent = `${s.seconds_per_block.toFixed(1)} s`;
  if (s.supply) $('#n-supply').textContent = num(BigInt(s.supply.circulating) / 100_000_000n);
}

/* live updates: the feed says when the index has moved, and the page reads again */
let feed = false, shown = '';
async function moved(h) {
  const back = online === false; head = h; online = true; document.body.classList.remove('scan-off');
  $('#n-height').textContent = h.height === null ? '–' : num(h.height); $('#n-pool').textContent = h.waiting === null ? '–' : num(h.waiting);
  const upTo = h.height === null ? '' : ` Showing everything up to block ${num(h.height)}.`;
  const line = $('#net'), text = h.status === 'stopped' ? `This chain has been replaced, so the index has stopped.${upTo}` : !h.node ? `The BLEEP node isn’t answering.${upTo}` : h.status === 'stale' ? `New blocks aren’t being read at the moment.${upTo}` : h.status === 'empty' ? 'Reading the chain for the first time.' : h.status === 'catching_up' ? `Catching up with the chain.${upTo}` : `Live from ${h.network ? `${h.network}, chain ` : ''}${h.chain_id}.`;
  if (line.textContent !== text) line.textContent = text;
  line.classList.toggle('scan-alert', !h.node || !['current', 'empty'].includes(h.status));
  $('#docs').hidden = false;
  if (back) route();
  const key = `${h.hash} ${h.interchain} ${h.node}`;
  if (key === shown || busy || document.hidden) return;
  shown = key; busy = true;
  try { await Promise.all([pulse(), refresh?.()]); if (failed) route(); } catch { shown = ''; } finally { busy = false; }
}
function lost() {
  $('#net').textContent = 'Not connected to BLEEPscan’s index. Trying again.'; document.body.classList.add('scan-off');
  if (online !== false && !view.querySelector('dl,li,table')) { visit++; refresh = null; view.innerHTML = offline(); }
  online = false; shown = '';
}
/** Asks instead of listening, for when a WebSocket can't get through. */
async function ask() {
  if (feed && !document.hidden) return;
  try {
    const [{ data: s, meta: m }, { data: n }] = await Promise.all([api('stats'), api('network')]);
    moved({ chain_id: m.chain_id, network: m.network, height: m.index.height, hash: m.index.height, interchain: s.interchain.total, status: m.index.status, node: n.node.reachable, waiting: n.node.waiting_transactions ?? null });
  } catch { if (!feed) lost(); }
}
live(moved, (on) => { feed = on; if (!on) ask(); });
setInterval(ask, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { shown = ''; if (head) moved(head); } });
get('/faucet/status').then((f) => { faucet = f.address; }, () => {});
$('#docs a').href = `${connection.base}/api/docs`;
route();
