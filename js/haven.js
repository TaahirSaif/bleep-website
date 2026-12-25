// Haven: a BLEEP wallet. Keys live in js/wallet.worker.js. Balances and sending go to the node, history comes from BLEEPscan's index.
import { $, ADDRESS, ApiError, HASH, ago, bleep, chainNow, checkBalance, connection, copy, createWorker, esc, get, keyed, net, num, onNet, post, short, start, store, toUnits, when } from './net.js';
import { EXPIRES, isRefusal, label, open as unresolved, passport } from './passport.js';
import { CAPABILITIES, CHAINS, FUTURE_CHAINS, MESSAGE_LABELS, ROUTES } from './connect.js';

const view = $('#view'), worker = createWorker();
const VAULT = 'haven.vault', SENT = 'haven.sent', WATCH = 'haven.watch', CURRENT = 'haven.current', BACKUP = 'haven.backup', IDLE_MS = 15 * 60_000, MAX_U64 = 2n ** 64n - 1n;
const scan = (path) => `bleepscan.html#/${path}`;
const later = (ms) => new Promise((r) => setTimeout(r, ms));

const s = {
  vault: store.get(VAULT), open: false, // open: the worker holds the unlocked key
  watch: store.get(WATCH) || [], current: store.get(CURRENT), // watched addresses, and the one on screen
  account: null, accountAt: 0, history: null, faucet: null, connect: null, connectError: false, fee: 1000n, setup: null, signMs: store.get('haven.signMs') || 5000,
  sent: store.get(SENT) || [], // every transfer signed on this device, saved before it is sent so that nothing is lost if the connection drops
};
const saveSent = () => { const waiting = s.sent.filter(unresolved); s.sent = s.sent.filter((t, i) => i < 100 || waiting.includes(t)); store.set(SENT, s.sent); };
const mark = (id, change) => { const t = s.sent.find((x) => x.id === id); if (t) { Object.assign(t, change); saveSent(); } };
/** The account on screen: { address, watch, name } or null. */
const me = () => { const w = s.watch.find((x) => x.address === s.current); if (w) return { ...w, watch: true }; return s.vault ? { address: s.vault.address } : s.watch[0] ? { ...s.watch[0], watch: true } : null; };
const usable = () => { const a = me(); return a && (a.watch || s.open) ? a : null; };
const mine = () => s.sent.filter((t) => unresolved(t) && t.chain === net.health?.chain_id && t.sender === s.vault?.address);
const pendingOut = () => mine().reduce((sum, t) => sum + BigInt(t.amount) + BigInt(t.fee), 0n);
const spendable = () => { if (!s.account) return 0n; const left = BigInt(s.account.balance) - pendingOut() - s.fee; return left > 0n ? left : 0n; };
const forget = () => { s.account = null; s.accountAt = 0; s.history = null; s.balanceError = false; s.checked = null; };

/* ---- views ---- */
const field = (label, attrs, hint = '') => `<label class="f">${label}<input ${attrs}>${hint && `<small>${hint}</small>`}</label>`;
const error = '<p class="err" role="alert"></p>';
const setup = {
  start: () => `<div class="intro"><h1>${s.vault ? 'Use another wallet' : 'Your BLEEP wallet'}</h1><p class="lead">Your key is made in this browser and never leaves it. This is a test network, so nothing here has a price.</p>
    <div class="acts"><button class="btn" data-do="create">Create a wallet</button><button class="btn btn-2" data-do="restoring">I have a recovery phrase</button></div>${error}<p class="or">Or <button class="link" data-do="watching">watch an address</button> without a key.</p></div>`,
  watch: () => `<form class="intro" data-do="watch"><h1>Watch an address</h1><p class="lead">See what any BLEEP address holds and moves. Haven gets no key, so it can’t send from it.</p>
    ${field('Address', 'name="address" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="BLEEP2…"')}${field('A name for it, if you like', 'name="name" maxlength="24" autocomplete="off"', 'The address and name are kept on this device, unencrypted. You can remove them at any time.')}${error}
    <div class="acts"><button class="btn">Watch it</button><button type="button" class="btn btn-2" data-do="again">Back</button></div></form>`,
  words: () => `<div class="intro"><h1>Write these down</h1><p class="lead">These 24 words are the wallet. Anyone who has them can spend from it, and nobody can recover them for you.</p>
    <ol class="words">${s.setup.phrase.split(' ').map((w) => `<li>${w}</li>`).join('')}</ol>
    <div class="acts"><button class="btn" data-do="written">I’ve written them down</button><button class="btn btn-2" data-do="copyWords">Copy</button></div></div>`,
  check: () => `<form class="intro" data-do="check"><h1>Check your copy</h1><p class="lead">Type these three words from your list.</p>
    <div class="three">${s.setup.ask.map((i) => field(`Word ${i + 1}`, `name="w${i}" required autocomplete="off" autocapitalize="off" spellcheck="false"`)).join('')}</div>${error}
    <div class="acts"><button class="btn">Continue</button><button type="button" class="btn btn-2" data-do="${s.setup.again ? 'again' : 'back'}">${s.setup.again ? 'Cancel' : 'Show the words again'}</button></div></form>`,
  restore: () => `<form class="intro" data-do="restore"><h1>Restore a wallet</h1><p class="lead">Enter the recovery phrase from Haven or <code>bleep-cli</code>. It’s the same 24 words for both.</p>
    <label class="f">Recovery phrase<textarea name="words" rows="4" required autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></label>${error}
    <div class="acts"><button class="btn">Restore</button><button type="button" class="btn btn-2" data-do="again">Back</button></div></form>`,
  password: () => `<form class="intro" data-do="password"><h1>Choose a password</h1><p class="lead">It encrypts the wallet on this device. You’ll need it each time you open Haven.</p>
    <input type="text" name="username" autocomplete="username" value="${s.setup.address}" hidden>
    ${field('Password', 'type="password" name="pw" required minlength="10" autocomplete="new-password"', 'At least 10 characters.')}${field('Same again', 'type="password" name="pw2" required autocomplete="new-password"')}${error}
    <div class="acts"><button class="btn">Open my wallet</button></div></form>`,
};
const locked = () => `<form class="intro" data-do="unlock"><h1>Welcome back</h1><p class="lead"><code>${short(s.vault.address, 14, 8)}</code> is locked.</p>
  <input type="text" name="username" autocomplete="username" value="${s.vault.address}" hidden>
  ${field('Password', 'type="password" name="pw" required autocomplete="current-password"')}${error}
  <div class="acts"><button class="btn">Unlock</button><button type="button" class="btn btn-2" data-do="switch">Use another wallet</button></div></form>`;

const accounts = () => { const all = [...(s.vault ? [{ address: s.vault.address, name: 'My wallet' }] : []), ...s.watch.map((w) => ({ ...w, watch: true, name: w.name || short(w.address, 10, 4) }))], at = me()?.address;
  return all.length > 1 ? `<div class="pick" role="group" aria-label="Account">${all.map((a) => `<button data-do="select" data-to="${a.address}" ${a.address === at ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${esc(a.name)}${a.watch ? ' <small>Watch only</small>' : ''}</button>`).join('')}</div>` : ''; };
const holding = (a) => `${accounts()}<div class="bal">${a.watch ? '<p class="tag">Watch only</p>' : ''}<b id="bal">–</b><span><span id="unit">test BLEEP</span> <span id="moving"></span></span><p id="bal-from" class="small" role="status"></p>
    <div class="addr"><code>${a.address}</code><button class="link" data-do="copyAddress">Copy address</button><button class="link" data-do="receive">${a.watch ? 'Show QR code' : 'Receive'}</button></div></div>`;
const activity = (more = '') => `<div class="col"><div class="col-h"><h2>Activity</h2><a class="a" href="#activity">All activity</a></div><ul id="log"></ul><p id="empty" class="small" hidden></p>${more}</div>`;

const views = {
  wallet: () => `${holding(me())}
    <div class="two"><form class="pane" data-do="send" novalidate><h2>Send</h2>
      ${field('To', `name="to" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="BLEEP2…"`)}<button type="button" class="link sub" data-do="toFaucet" id="to-faucet" hidden>Use the faucet’s address, to try it out</button>
      ${field('Amount in BLEEP', 'name="amt" required inputmode="decimal" autocomplete="off" placeholder="0"')}<button type="button" class="link sub" data-do="max">Send everything</button>${error}<button class="btn">Review</button></form>
    ${activity()}</div>`,
  watched: () => `${holding(me())}<div class="two">${activity()}<div class="col"><h2>Only watching</h2><p>Haven has no key for this address, so it can’t send from it. Watching it doesn’t mean it’s yours.</p><div class="acts"><button class="btn btn-2 btn-s" data-do="unwatch">Stop watching</button></div></div></div>`,
  activity: () => `${accounts()}<h1>Activity</h1><div class="pick" role="group" aria-label="Show">${[['all', 'All'], ['in', 'Received'], ['out', 'Sent'], ['waiting', 'Not settled']].filter(([k]) => k !== 'waiting' || !me().watch).map(([k, t]) => `<button data-do="filter" data-to="${k}" aria-pressed="${k === filter.way}">${t}</button>`).join('')}</div>
    <p id="a-from" class="small" role="status"></p><ul id="a-log" class="long"></ul><p id="a-none" hidden></p><div class="acts"><button class="btn btn-2" id="a-more" data-do="more" hidden>Older</button></div>`,
  tx: () => `<a class="a" href="#activity">Activity</a><div id="pass"><p class="lead">Looking it up.</p></div>`,
  faucet: () => `<h1>Test faucet</h1><p class="lead">Free BLEEP for trying things out. It’s a normal signed transfer, so you can follow it into a block like any other.</p>
    <div class="two"><div class="pane"><p class="drip"><b id="f-drip">–</b> test BLEEP</p><p id="f-note" role="status"></p><button class="btn" id="f-go" data-do="drip" disabled>Send it to my wallet</button></div>
    <div class="col"><h2>About this faucet</h2><dl class="kv" id="f-kv"></dl></div></div>`,
  connect: () => `<h1>BLEEP Connect</h1><p class="lead">Move BLEEP to other blockchains — and back — with no permanently privileged bridge operator. Four routes trade speed against certainty, and each one says what you are trusting.</p>
    <p class="warn" id="c-note" role="status">Sending across chains isn’t switched on in Haven yet. This page shows what BLEEP Connect can do, and what is moving on the network right now.</p>
    <div class="two"><div class="pane"><h2>Bridge</h2>
      ${field('From', 'value="BLEEP — this wallet" disabled')}
      <label class="f">To<select disabled><option>Ethereum Sepolia (testnet prototype)</option>${CHAINS.filter((c) => c.status === 'soon').map((c) => `<option>${esc(c.name)} — coming soon</option>`).join('')}<option>${FUTURE_CHAINS.join(' · ')} — coming soon</option></select><small>Every other network is coming soon. Each joins the list when its deliveries can be checked here.</small></label>
      ${field('Amount in BLEEP', 'name="amt" inputmode="decimal" disabled placeholder="0"')}
      <button class="btn" disabled>Coming soon in Haven</button>
      <p class="small gap">Haven switches this on only when a transfer can carry the same evidence trail as a BLEEP one: escrow locked, delivery seen on the other chain, proof state — each step labelled with who reported it.</p></div>
    <div class="col"><h2>On the network now</h2><ul id="c-list"></ul><p id="c-none" class="small" hidden></p><p id="c-from" class="small" role="status"></p>
      <div class="acts"><a class="btn btn-2 btn-s" href="${scan('interchain')}" target="bleepscan">All transfers</a><a class="btn btn-2 btn-s" href="${scan('connect')}" target="bleepscan">How BLEEP Connect works</a></div></div></div>
    <h2 class="next">Four routes</h2>
    ${ROUTES.map((r) => `<div class="set"><h3>${esc(r.name)} <small>${esc(r.kind)} · ${esc(r.time)}</small></h3><p>${esc(r.detail)}</p><p>You trust ${esc(r.trust)}. <b>${esc(r.status)}.</b></p></div>`).join('')}
    <h2 class="next">Networks</h2>
    <dl class="kv">${CHAINS.map((c) => `<div><dt>${esc(c.name)}</dt><dd>${esc(c.statusText)}</dd></div>`).join('')}<div><dt>${FUTURE_CHAINS.map(esc).join(' · ')}</dt><dd>Coming soon</dd></div></dl>
    <p class="small gap">Sepolia is the only destination with a delivery contract BLEEPscan reads today. An adapter in the code is not a live bridge — each network stays “coming soon” until its deliveries can be checked the same way.</p>
    <h2 class="next">Under the hood</h2>
    ${CAPABILITIES.map(([t, x]) => `<div class="set"><p><b>${esc(t)}.</b> ${esc(x)}</p></div>`).join('')}`,
  explorer: () => `<div class="col-h"><h1>Live chain</h1><a class="a" href="${scan('')}" target="bleepscan">Open BLEEPscan</a></div>
    <div class="two"><div class="col"><h2>Transactions</h2><ul id="x-t"></ul><p id="x-none" class="small" hidden>No transactions yet.</p></div><div class="col"><h2>Blocks</h2><ul id="x-b"></ul></div></div>`,
  settings: () => `<h1>Settings</h1><div class="two">
    <div class="col"><h2>This wallet</h2>${s.vault ? `<div class="set"><p id="backup">${backupText()}</p><div class="acts"><button class="btn btn-2 btn-s" data-do="showReveal" data-to="show">Show recovery phrase</button><button class="btn btn-2 btn-s" data-do="showReveal" data-to="check">Check my copy</button></div><form id="reveal" data-do="reveal" hidden>${field('Password', 'type="password" name="pw" required autocomplete="current-password"')}${error}<button class="btn btn-s">Continue</button></form></div>
      <div class="set"><p>Haven locks itself after 15 quiet minutes.</p><button class="btn btn-2 btn-s" data-do="lock" ${s.open ? '' : 'disabled'}>Lock now</button></div>
      <div class="set"><p>Remove it from this device. Its BLEEP stays on the chain, and only the 24 words can bring the wallet back.</p><button class="btn btn-2 btn-s" data-do="remove">Remove wallet</button></div>` : '<p class="small">No wallet on this device. <button class="link" data-do="newWallet">Create or restore one</button></p>'}
      <h2 class="next">Watched addresses</h2>${s.watch.map((w) => `<div class="set row-set"><p>${w.name ? `<b>${esc(w.name)}</b> ` : ''}<code>${short(w.address, 14, 6)}</code></p><button class="link" data-do="unwatch" data-to="${w.address}">Remove</button></div>`).join('')}<div class="set"><button class="btn btn-2 btn-s" data-do="watching">Watch an address</button></div></div>
    <div class="col"><h2>Network</h2><dl class="kv" id="n-kv"></dl><form data-do="connect" novalidate>${field('Gateway address', `name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://" value="${esc(connection.custom ? connection.base : '')}"`, 'Leave it empty to use this site’s own.')}${error}<button class="btn btn-2 btn-s">Connect</button></form>
      <h2 class="next">Privacy</h2><p>Haven has no accounts, tracking or analytics. Your key and password never leave this device. The gateway above can see your IP address and which addresses you look up, and it may keep its own logs.</p>
      <p class="gap">Your key is stored encrypted. The addresses you watch and the list of transfers you’ve sent are stored unencrypted.</p><div class="acts"><button class="btn btn-2 btn-s" data-do="clear">Clear everything on this device</button></div></div></div>`,
};

const day = (t) => new Date(t * 1000).toLocaleString('en', { dateStyle: 'long' }), clock = (t) => new Date(t * 1000).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'medium' });
const backupText = () => { const b = store.get(BACKUP); if (b?.address !== s.vault.address) return '<b>Backup not checked.</b> Make sure your copy of the 24 words is right. They’re the only way back in if you lose this device.'; return `<b>${b.how === 'restored' ? `Restored from its words on ${day(b.at)}.` : `You checked your copy on ${day(b.at)}.`}</b> Haven can’t tell whether you still have it.`; };

let shown = '', activeRoute = '', arg = '';
const filter = { way: 'all', next: null, extra: [] };
function render() {
  const [want, id = ''] = location.hash.slice(1).split('/'), r = Object.hasOwn(views, want) && want !== 'watched' ? want : 'wallet', a = me();
  activeRoute = r; arg = id;
  document.querySelectorAll('.rail nav a').forEach((a) => (a.hash === `#${r === 'tx' ? 'activity' : r}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const own = r === 'wallet' || r === 'activity'; // these need an account that isn't locked
  shown = s.setup && own ? s.setup.step : own && !a ? 'start' : own && !a.watch && !s.open ? 'locked' : r === 'wallet' && a.watch ? 'watched' : r;
  document.title = `${{ activity: 'Activity', tx: 'Transaction', faucet: 'Faucet', connect: 'BLEEP Connect', explorer: 'Explorer', settings: 'Settings' }[r] ?? 'Wallet'} | Haven`;
  view.innerHTML = (setup[shown] || views[shown] || locked)();
  paint();
}
const text = (sel, value) => { const e = $(sel); if (e && e.textContent !== value) e.textContent = value; };
const fail = (form, message) => { const e = $('.err', form); if (e) e.textContent = message; };
const kv = (sel, rows) => { const e = $(sel), html = rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(''); if (e && e.dataset.v !== html) { e.innerHTML = html; e.dataset.v = html; } };

const cName = (c) => ({ bleep: 'BLEEP', ethereum: 'Ethereum Sepolia' })[c] ?? c;
const cRow = (m) => `<li class="li"><a href="${scan(`interchain/${m.id}`)}" target="bleepscan">${bleep(m.amount)} BLEEP to ${esc(cName(m.destination.chain))}<small>From ${esc(cName(m.source.chain ?? 'bleep'))}, ${when(m.first_seen_at)}</small></a><b class="${m.status === 'completed' ? 'you' : ['failed', 'expired', 'refunded'].includes(m.status) ? 'gone' : ''}">${esc(MESSAGE_LABELS[m.status] ?? m.status)}</b></li>`;
const entry = (own) => (t) => { const out = t.sender === own, other = out ? t.receiver : t.sender, who = other === s.faucet?.address ? 'the faucet' : short(other, 10, 6);
  return `<li class="li"><a href="#tx/${t.hash}">${out ? 'To' : 'From'} ${who}<small>${t.local ? label(t) : `Block ${num(t.block_height)}, ${when(t.timestamp)}`}</small></a><b class="${t.refused || t.lost_at ? 'gone' : ''}">${out ? '−' : '+'}${bleep(t.amount)}</b></li>`; };
const localRow = (t) => ({ ...t, hash: t.id, local: true }), rowKey = (t) => t.hash + (t.local ? label(t) : '');
/** This device's transfers that no block has included. `all` adds the ones that were refused or never arrived. */
const unsettled = (all) => { const own = me(); return own?.watch ? [] : s.sent.filter((t) => t.sender === own?.address && t.chain === net.health?.chain_id && !t.seen && (all || unresolved(t)) && !s.history?.rows.some((h) => h.hash === t.id)).map(localRow); };
/* Writes the current data into whichever view is open, without rebuilding it. */
function paint() {
  const h = net.health;
  if (shown === 'wallet' || shown === 'watched') {
    const a = me(), out = a.watch ? 0n : pendingOut(), late = s.account && (net.online === false || chainNow() - s.accountAt > 20);
    text('#bal', s.account ? bleep(s.account.balance) : net.online === false || s.balanceError ? 'Unavailable' : '–'); $('#unit').hidden = !s.account; $('#bal').style.setProperty('--len', $('#bal').textContent.length); $('#bal').classList.toggle('unknown', !s.account);
    text('#moving', out ? `with ${bleep(out)} on its way out` : '');
    const from = $('#bal-from');
    if (!s.account) text('#bal-from', net.online === false || s.balanceError ? 'The node hasn’t given a balance, so Haven can’t say what’s here.' : '');
    else if (late) text('#bal-from', `The node isn’t answering. This was the balance at block ${num(s.account.block_height)}, read ${ago(s.accountAt).toLowerCase()}.`);
    else if (s.checked) { if (from.innerHTML !== s.checked) from.innerHTML = s.checked; }
    else if (!from.querySelector('button')) from.innerHTML = 'Reported by the node. <button class="link" data-do="checkBalance">Check it on this device</button>';
    if ($('#to-faucet')) $('#to-faucet').hidden = !s.faucet?.address;
    if (s.history) {
      const items = [...unsettled(false), ...s.history.rows].slice(0, 12);
      keyed($('#log'), items, rowKey, entry(a.address)); $('#empty').hidden = items.length > 0;
      if (!items.length && !$('#empty').innerHTML) $('#empty').innerHTML = a.watch ? 'Nothing has moved in or out of this address yet.' : 'Nothing yet. <a class="a" href="#faucet">Get some test BLEEP</a> to start.';
    } else if (s.historyError) { $('#empty').hidden = false; text('#empty', 'Activity is unavailable right now.'); }
  }
  if (shown === 'activity') {
    const own = me().address, x = s.history, waiting = filter.way === 'waiting';
    const items = waiting ? unsettled(true) : [...(filter.way === 'in' ? [] : unsettled(true)), ...(x?.rows ?? []), ...filter.extra];
    if (x || waiting) keyed($('#a-log'), items, rowKey, entry(own));
    $('#a-none').hidden = items.length > 0 || !(x || waiting || s.historyError);
    text('#a-none', s.historyError && !x ? 'Activity is unavailable right now.' : waiting ? 'Everything you’ve sent from this device has settled.' : 'Nothing here yet.');
    text('#a-from', waiting || !x ? '' : `${x.source === 'node' ? 'From the node, latest 100 only.' : `From BLEEPscan${x.behind > 5 ? `, which is ${num(x.behind)} blocks behind the node` : ''}${x.status === 'stale' ? '. It isn’t reading new blocks at the moment' : ''}.`}${s.historyError ? ' It isn’t answering, so this may be out of date.' : ''}`);
    $('#a-more').hidden = waiting || !filter.next;
  }
  if (shown === 'faucet') {
    const f = s.faucet, go = $('#f-go'), wait = f?.next_drip_in_secs || 0;
    text('#f-drip', f ? bleep(f.drip_amount_micro) : '–');
    if (!go.dataset.busy) {
      go.disabled = !net.online || !f?.enabled || (s.vault && wait > 0);
      go.textContent = s.vault ? 'Send it to my wallet' : 'Create a wallet first';
      if (s.vault && wait > 0) $('#f-note').innerHTML = `You’ve had today’s. You can ask again in ${span(wait)}.${f.last_tx_id ? ` <a class="a" href="${scan(`tx/${f.last_tx_id}`)}" target="bleepscan">See the last one</a>` : ''}`;
      else text('#f-note', net.online === false ? 'Not connected to a node.' : s.faucetError || (f && !f.enabled ? 'This faucet has run out. Please try later.' : ''));
    }
    kv('#f-kv', f ? [['One request every', span(f.cooldown_secs)], ['Left in the faucet', `${bleep(f.balance_micro)} BLEEP`], ['Requests so far', num(f.total_drips)], f.address && ['Its address', `<a class="a" href="${scan(`address/${f.address}`)}" target="bleepscan">${short(f.address, 12, 6)}</a>`]] : []);
  }
  if (shown === 'explorer' && s.chain) {
    const yours = s.vault?.address;
    keyed($('#x-t'), s.chain.transactions, (t) => t.hash, (t) => `<li class="li"><a href="${scan(`tx/${t.hash}`)}" target="bleepscan">${short(t.sender, 9, 3)} to ${short(t.receiver, 9, 3)}<small>${t.sender === yours || t.receiver === yours ? '<b class="you">Yours</b>, ' : ''}block ${num(t.block_height)}, ${when(t.timestamp)}</small></a><b>${bleep(t.amount)}</b></li>`);
    keyed($('#x-b'), s.chain.blocks, (b) => b.hash, (b) => `<li class="li"><a href="${scan(`block/${b.height}`)}" target="bleepscan">${num(b.height)}<small>${when(b.timestamp)}</small></a><b class="${b.tx_count ? 'you' : 'quiet'}">${b.tx_count ? `${b.tx_count} transaction${b.tx_count > 1 ? 's' : ''}` : 'Empty'}</b></li>`);
    $('#x-none').hidden = s.chain.transactions.length > 0;
  }
  if (shown === 'connect') {
    const c = s.connect;
    keyed($('#c-list'), c?.messages ?? [], (m) => m.id + m.status, cRow);
    const none = $('#c-none');
    none.hidden = Boolean(c?.messages?.length);
    if (!none.hidden) text('#c-none', s.connectError && !c ? 'BLEEPscan isn’t answering, so recent transfers can’t be shown.' : 'No transfers have gone through BLEEP Connect on this chain yet.');
    text('#c-from', c ? `${num(c.total)} transfer${c.total === 1 ? '' : 's'} followed · ${num(c.completed)} completed. From BLEEPscan.` : '');
    const note = $('#c-note');
    if (note && c && c.watched === false && !note.dataset.watched) { note.dataset.watched = '1'; note.textContent += ' BLEEPscan isn’t watching Sepolia deliveries yet, so it can say only what BLEEP reported.'; }
  }
  if (shown === 'settings') {
    const x = s.index, off = net.online === false;
    kv('#n-kv', [h && ['Chain', esc(h.chain_id)], net.gateway?.label && ['Connected to', esc(net.gateway.label)], ['Kind', 'Test network'],
      ['BLEEP node', off ? 'Not answering' : h ? `Answering, at block ${num(h.height)}` : 'Connecting'], h && ['Node version', esc(h.version)],
      ['BLEEPscan', !x ? 'Checking' : x.error ? 'Not answering' : x.height === null ? 'Reading the chain for the first time' : x.status === 'stale' || x.status === 'stopped' ? `Stopped at block ${num(x.height)}` : x.behind > 5 ? `${num(x.behind)} blocks behind the node` : `Up to date, at block ${num(x.height)}`],
      ['Last refreshed', s.refreshedAt ? when(s.refreshedAt) : 'Not yet'], h && ['Sending', off ? 'Not until the node answers' : net.gateway?.submit ? 'Available' : 'Not available, read only']]);
  }
}
const span = (sec) => { const h = Math.floor(sec / 3600), m = Math.ceil((sec % 3600) / 60); return h ? `${h} hour${h > 1 ? 's' : ''}${m && h < 24 ? ` ${m} min` : ''}` : `${Math.max(1, m)} minute${m > 1 ? 's' : ''}`; };

/* ---- live data ---- */
let loading = false, again = false;
async function refresh() {
  if (loading) { again = true; return; }
  loading = true;
  try {
    const a = usable()?.address, own = s.vault?.address, jobs = [], still = () => usable()?.address === a;
    if (a && ['wallet', 'activity'].includes(activeRoute)) {
      const way = activeRoute === 'activity' && filter.way !== 'waiting' ? filter.way : 'all';
      jobs.push(get(`/rpc/state/${a}`).then((v) => { if (still()) { s.account = v; s.accountAt = chainNow(); s.balanceError = false; } }, () => { s.balanceError = true; }));
      jobs.push(history(a, way).then((v) => { if (still() && way === (activeRoute === 'activity' && filter.way !== 'waiting' ? filter.way : 'all')) { s.history = v; s.historyError = false; if (!filter.extra.length) filter.next = v.next; } }, () => { s.historyError = true; }));
      jobs.push(get('/rpc/economics/fee').then((v) => { const f = BigInt(v.current_base_fee); s.fee = f > 0n ? f : 1n; }, () => {}));
    }
    if (activeRoute === 'settings') jobs.push(get('/api/network').then(({ data, meta }) => { s.index = { ...data.index, behind: meta.index.behind }; }, () => { s.index = { error: true }; }));
    if (activeRoute === 'tx') jobs.push(inspect());
    if (activeRoute !== 'explorer') jobs.push(get(`/faucet/status${own ? `?address=${own}` : ''}`).then((v) => { s.faucet = v; s.faucetError = ''; }, (e) => { s.faucetError = e.status ? 'This network has no faucet.' : 'Not connected to a node.'; }));
    if (activeRoute === 'explorer') jobs.push(Promise.all([get('/rpc/explorer/transactions?limit=12'), get('/rpc/explorer/blocks?limit=12')]).then(([t, b]) => { s.chain = { ...t, ...b }; }));
    if (activeRoute === 'connect') jobs.push((async () => {
      const [m, st, nw] = await Promise.allSettled([get('/api/interchain?limit=5'), get('/api/stats'), get('/api/network')]).then((rs) => rs.map((r) => (r.status === 'fulfilled' ? r.value : null)));
      if (m) s.connect = { messages: m.data, total: st?.data?.interchain?.total ?? m.data.length, completed: st?.data?.interchain?.by_status?.completed ?? 0, watched: nw?.data?.sepolia?.watched ?? false };
      s.connectError = !m;
    })());
    await Promise.all(jobs);
    await settle();
    if (net.online) s.refreshedAt = chainNow();
    paint();
  } catch { /* the banner already says the node isn't answering; the next block retries */ }
  loading = false;
  if (again) { again = false; refresh(); }
}
/** What an address has moved. BLEEPscan's index has all of it. The node has only the latest 100, so it's the fallback. */
async function history(address, way, cursor = '') {
  try {
    const { data, next, meta } = await get(`/api/accounts/${address}/transactions?limit=25${way === 'all' ? '' : `&direction=${way}`}${cursor && `&cursor=${cursor}`}`);
    return { rows: data, next, source: 'index', behind: meta.index.behind, status: meta.index.status };
  } catch (e) {
    if (e.status && e.status < 500) throw e;
    const { transactions } = await get(`/rpc/explorer/transactions?limit=100&address=${address}`);
    return { rows: transactions.filter((t) => way === 'all' || (way === 'out') === (t.sender === address)), next: null, source: 'node' };
  }
}
/* Finds out what became of each unfinished transfer. Only evidence moves one on: silence leaves it as it is. */
async function settle() {
  for (const t of s.sent.filter((x) => unresolved(x) && x.chain === net.health?.chain_id)) {
    const row = s.history?.rows.find((h) => h.hash === t.id);
    if (row) { mark(t.id, { seen: { block: row.block_height, at: chainNow() } }); continue; }
    if (chainNow() - t.timestamp < 45) continue; // follow() is on it
    const { receipt, status } = await evidence(t.id);
    if (receipt.value) mark(t.id, { seen: { block: receipt.value.block_height, at: chainNow() } });
    else if (status.ok && receipt.ok && status.value === 'not_found' && chainNow() - t.timestamp > EXPIRES) mark(t.id, { lost_at: chainNow() });
  }
}
/** Asks the node about an ID. A 404 is an answer. No reply isn't. */
async function evidence(id) {
  const ask = (p) => p.then((value) => ({ ok: true, value, at: chainNow() }), (e) => ({ ok: e.status === 404, value: null, at: chainNow() }));
  const [receipt, status] = await Promise.all([ask(get(`/rpc/tx/receipt/${id}`)), ask(get(`/rpc/tx/status/${id}`))]);
  return { receipt, status: { ...status, value: status.value?.status ?? (status.ok ? 'not_found' : null) } };
}

/* ---- the transaction passport ---- */
const STATE = { waiting: 'Not seen yet', unavailable: 'Unavailable', failed: 'Failed' };
async function inspect() {
  const id = arg.toLowerCase(), box = $('#pass');
  if (!HASH.test(id)) { box.innerHTML = '<h1>Not a transaction ID</h1><p class="lead">A transaction ID is 64 characters, using 0 to 9 and a to f.</p>'; return; }
  const ask = get(`/api/transactions/${id}`).then(({ data }) => ({ ok: true, value: data, at: chainNow() }), (e) => ({ ok: e.status === 404, value: null, at: chainNow() }));
  const [{ receipt, status }, indexed] = await Promise.all([evidence(id), ask]);
  if (activeRoute !== 'tx' || arg.toLowerCase() !== id) return;
  const local = s.sent.find((t) => t.id === id) ?? null, now = chainNow();
  // The details come from the device that signed them, or from the chain. The fee is only known to this device or BLEEPscan.
  const t = local ? { ...local, chain_id: local.chain } : receipt.value?.transaction ? { ...receipt.value.transaction, fee: indexed.value?.fee ?? null } : indexed.value;
  const check = t?.fee != null && t.nonce != null ? (await worker('txid', { expect: id, tx: { chain_id: t.chain_id, sender: t.sender, receiver: t.receiver, amount: t.amount, fee: t.fee, timestamp: t.timestamp, nonce: t.nonce } }).catch(() => ({ ok: null }))).ok : null;
  const p = passport({ local, status, receipt, indexed, check, now });
  if (p.block !== null && local && !local.seen) mark(id, { seen: { block: p.block, at: now }, lost_at: null });
  const own = [s.vault?.address, ...s.watch.map((w) => w.address)], name = (a) => `<code>${a}</code>${a === s.vault?.address ? ' <small>This wallet</small>' : own.includes(a) ? ' <small>Watched</small>' : a === s.faucet?.address ? ' <small>The faucet</small>' : ''}`;
  const confirmations = receipt.value?.confirmations ?? indexed.value?.confirmations;
  const key = JSON.stringify([p.state, p.warning, p.items.map((i) => [i.kind, i.state, i.source])]);
  if (box.dataset.key === key) { const c = $('#p-conf'); if (c && confirmations) c.textContent = num(confirmations); return; } // same evidence as before, so leave the page alone
  box.dataset.key = key;
  box.innerHTML = `<h1 class="${{ final: 'good', refused: 'bad', failed: 'bad', lost: 'bad' }[p.state] ?? ''}">${p.title}</h1>${p.text ? `<p class="lead">${esc(p.text)}</p>` : ''}${p.warning ? `<p class="warn">${esc(p.warning)}</p>` : ''}
    <div class="two">${t ? `<div class="col"><h2>${bleep(t.amount)} BLEEP</h2><dl class="kv stack"><div><dt>From</dt><dd>${name(t.sender)}</dd></div><div><dt>To</dt><dd>${name(t.receiver)}</dd></div></dl>
      <dl class="kv">${[['Fee', t.fee == null ? 'Not reported' : `${bleep(t.fee)} BLEEP`], confirmations && ['Confirmations', `<span id="p-conf">${num(confirmations)}</span>`], ['Nonce', num(t.nonce)], ['Chain', esc(t.chain_id)]].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p class="small id"><code>${id}</code> <button class="link" data-do="copyText" data-to="${id}">Copy ID</button></p></div>` : `<div class="col"><h2>ID</h2><p class="id"><code>${id}</code></p></div>`}
    <div class="col"><h2>What’s known</h2><ol class="trail">${p.items.map((i) => `<li class="s-${i.state}"><b>${esc(i.title)}</b><span>${[i.state !== 'observed' && STATE[i.state], i.source, i.at && clock(i.at)].filter(Boolean).join('. ')}</span>${i.note ? `<p>${esc(i.note)}</p>` : ''}</li>`).join('') || '<li class="s-waiting"><b>Nothing yet</b></li>'}</ol>
      <div class="acts"><button class="btn btn-2 btn-s" data-do="recheck">Check again</button><a class="btn btn-2 btn-s" href="${scan(`tx/${id}`)}" target="bleepscan">BLEEPscan</a>${p.block !== null ? `<a class="btn btn-2 btn-s" href="${scan(`block/${p.block}`)}" target="bleepscan">Block ${num(p.block)}</a>` : ''}${local && ['refused', 'lost'].includes(p.state) ? '<button class="btn btn-2 btn-s" data-do="forgetTx">Remove from my list</button>' : ''}</div></div></div>`;
}
let tip = '';
onNet(({ online, health }, changed) => {
  const bar = $('#alert');
  bar.hidden = online; if (!online) text('#alert', 'Not connected to a BLEEP node. Trying again.');
  text('#chain', online ? health.chain_id : 'Offline'); text('#tip', online ? `Test network, block ${num(health.height)}` : '');
  if (online && health.tip_hash !== tip) { tip = health.tip_hash; refresh(); } else if (changed) { if (!online && ['tx', 'settings', 'activity'].includes(activeRoute)) refresh(); paint(); }
});

/* ---- review, sign, follow ---- */
const dlg = $('#sheet'), go = $('#sh-go'), no = $('#sh-no'), cv = $('#sh-c'), steps = $('#sh-l');
let run = null, turn = 0; // turn: which use of the sheet this is, so work that outlives it stays quiet
const STOPS = [[23, 17, 95], [16, 92, 116], [30, 148, 112], [78, 200, 84], [160, 236, 84], [255, 236, 140]];
function draw(bytes) {
  const c = cv.getContext('2d'), im = c.createImageData(304, 164);
  bytes.forEach((v, i) => { const t = v / 255 * 4.999, k = t | 0; for (let j = 0; j < 3; j++) im.data[i * 4 + j] = STOPS[k][j] + (STOPS[k + 1][j] - STOPS[k][j]) * (t - k); im.data[i * 4 + 3] = 255; });
  c.putImageData(im, 0, 0);
}
const say = (html) => { $('#sh-s').innerHTML = html; };
const rowsHtml = (rows) => rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
function sheet({ title, rows = [], note = '', action, cancel = 'Cancel', onGo }) {
  $('#sh-t').textContent = title; $('#sh-d').innerHTML = rowsHtml(rows); say(note);
  cv.hidden = steps.hidden = true; steps.innerHTML = ''; go.hidden = !action; go.textContent = action || ''; go.disabled = false; no.textContent = cancel; no.disabled = false; run = onGo; turn++;
  if (!dlg.open) dlg.showModal();
}
function step(label) {
  steps.hidden = false;
  const last = steps.lastElementChild, now = performance.now();
  if (last?.classList.contains('on')) { last.classList.remove('on'); $('span', last).textContent = `${((now - last.t0) / 1000).toFixed(1)} s`; }
  if (label) { steps.insertAdjacentHTML('beforeend', `<li class="on">${label}<span></span></li>`); steps.lastElementChild.t0 = now; }
}
go.onclick = async () => {
  if (!run) return dlg.close();
  const job = run, mineTurn = turn; run = null; go.disabled = no.disabled = true;
  try { await job(); } catch (e) { if (turn !== mineTurn) return refresh(); steps.querySelector('.on')?.classList.replace('on', 'bad'); $('#sh-t').textContent = 'It wasn’t sent'; say(esc(explain(e))); go.hidden = true; no.textContent = 'Close'; }
  if (turn === mineTurn) go.disabled = no.disabled = false;
};
no.onclick = () => dlg.close();
dlg.addEventListener('cancel', (e) => { if (no.disabled) e.preventDefault(); });
dlg.addEventListener('close', () => { turn++; $('#sh-d').innerHTML = ''; say(''); });

function explain(e) {
  if (!(e instanceof ApiError)) return e.message;
  const m = String(e.data?.error || '').toLowerCase();
  if (!e.status) return 'The node isn’t answering. Nothing was sent.';
  if (m.includes('timestamp')) return 'Signing took too long for the node to accept. Nothing was sent. Try again.';
  if (m.includes('nonce')) return 'Another transfer from this wallet got there first. Nothing was sent. Try again.';
  if (m.includes('balance') || m.includes('funds')) return 'There isn’t enough BLEEP for this transfer. Nothing was sent.';
  return `${e.message}${/[.!?]$/.test(e.message) ? '' : '.'}`;
}
const b64 = (bytes) => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t); };

/* Watches one transaction until it is in a block. Gives { receipt }, { lost: true } once the node clearly doesn't have it, or {} if time runs out. */
async function follow(id, expires = 0) {
  const until = Date.now() + 120_000; let missing = 0;
  while (Date.now() < until) {
    const { receipt, status } = await evidence(id);
    if (receipt.value) return { receipt: receipt.value };
    missing = status.ok && receipt.ok && status.value === 'not_found' ? missing + 1 : 0;
    if (missing > 12 && chainNow() > expires) return { lost: true };
    await later(600);
  }
  return {};
}
function finish({ receipt, lost }, id, started, title) {
  step();
  const link = `<a class="a" href="#tx/${id}" data-close>See its passport</a>`;
  if (receipt) { $('#sh-t').textContent = title; say(`Final in block ${num(receipt.block_height)}, ${((performance.now() - started) / 1000).toFixed(1)} seconds after you pressed the button. ${link}`); }
  else if (lost) { steps.lastElementChild?.classList.add('bad'); $('#sh-t').textContent = 'It didn’t go through'; say(`The node doesn’t have it and no block includes it, so nothing was spent. ${link}`); }
  else { $('#sh-t').textContent = 'Not settled yet'; say(`Haven can’t tell yet whether it went through, and will keep checking. Don’t send it again until this one is settled. ${link}`); }
  go.hidden = true; no.disabled = false; no.textContent = 'Done'; refresh();
}
/* Signs and sends exactly what was reviewed. The transfer is saved before it leaves, so a lost connection can't hide it. */
async function transfer({ to, amount, fee, chain }) {
  const started = performance.now(), mineTurn = turn, sender = s.vault.address;
  if (!s.open) throw new Error('The wallet locked itself. Unlock it and try again.');
  $('#sh-d').innerHTML = rowsHtml([['To', `<code>${to}</code>`], ['Total', `${bleep(amount + fee)} BLEEP`]]);
  step('Signing on this device'); say('');
  const [health, { nonce }] = await Promise.all([get('/rpc/health'), get(`/rpc/tx/nonce/${sender}`)]);
  if (health.chain_id !== chain) throw new Error(`The node is now on ${health.chain_id}, not the ${chain} you reviewed. Nothing was sent.`);
  const next = mine().reduce((n, t) => Math.max(n, t.nonce + 1), Number(nonce));
  // Dated for when signing should end, because the node allows 30 seconds either way.
  const tx = { chain_id: chain, sender, receiver: to, amount: amount.toString(), fee: fee.toString(), timestamp: chainNow() + Math.min(25, Math.round(s.signMs / 1000)), nonce: next };
  const { id, signature, signMs } = await worker('sign', { tx });
  s.signMs = signMs; store.set('haven.signMs', signMs);
  draw(signature.subarray(64)); cv.hidden = false;
  step('Sending 49,920 bytes to the node');
  // Amounts are 64-bit, so the numbers are written by hand and not through JSON.stringify.
  const body = `{"version":2,"chain_id":${JSON.stringify(tx.chain_id)},"sender":"${sender}","receiver":"${to}","amount":${tx.amount},"fee":${tx.fee},"timestamp":${tx.timestamp},"nonce":${tx.nonce},"signature":"${b64(signature)}"}`;
  s.sent.unshift({ id, chain, sender, receiver: to, amount: tx.amount, fee: tx.fee, nonce: next, timestamp: tx.timestamp, signed_at: chainNow(), submitted_at: chainNow() }); saveSent(); paint();
  try {
    const reply = await post('/rpc/tx', body);
    if (reply.tx_id && reply.tx_id !== id) throw new Error('The node reported a different transaction ID from the one you signed. Check its passport before sending again.');
    mark(id, { accepted_at: chainNow() });
    if (turn === mineTurn) step('Accepted. Waiting for a block');
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (isRefusal(e.status)) { mark(id, { refused: { at: chainNow(), reason: explain(e) } }); throw e; }
    if (turn === mineTurn) { step('No answer. Checking whether it arrived'); say('The connection failed before the node replied, so the transfer may have arrived. Haven is checking. It won’t send it again by itself.'); }
  }
  paint();
  if (turn === mineTurn) { go.hidden = true; no.disabled = false; no.textContent = 'Close, it will carry on'; }
  const result = await follow(id, s.sent.find((t) => t.id === id)?.accepted_at ? 0 : tx.timestamp + EXPIRES);
  if (result.receipt) mark(id, { seen: { block: result.receipt.block_height, at: chainNow() } });
  if (turn === mineTurn) finish(result, id, started, `Sent ${bleep(amount)} BLEEP`);
}

/* ---- actions ---- */
const enter = (address) => { s.vault = store.get(VAULT) || s.vault; s.vault.address = address; s.open = true; s.setup = null; select(address); };
function select(address) { s.current = address; store.set(CURRENT, address); forget(); Object.assign(filter, { next: null, extra: [] }); render(); refresh(); }
const dropWatch = (address) => { s.watch = s.watch.filter((w) => w.address !== address); store.set(WATCH, s.watch.length ? s.watch : null); if (s.current === address) s.current = null; forget(); render(); refresh(); };
const busy = async (form, label, fn) => { const b = $('button:not([type=button])', form), t = b.textContent; b.disabled = true; b.textContent = label; fail(form, ''); try { await fn(); } catch (e) { fail(form, e.message); } finally { b.disabled = false; b.textContent = t; } };
const lock = async () => { await worker('lock'); s.open = false; if (!me()?.watch) forget(); dlg.open && !no.disabled && dlg.close(); render(); };
/** Moves to another view from code, keeping whatever step is set up. */
function show(hash) { if (location.hash !== hash) { moving = true; location.hash = hash; } render(); refresh(); }
let moving = false;
const threeWords = () => { const ask = new Set(); while (ask.size < 3) ask.add(crypto.getRandomValues(new Uint8Array(1))[0] % 24); return [...ask].sort((a, b) => a - b); };
const acts = {
  async create(_, b) { b.disabled = true; try { s.setup = { step: 'words', ...(await worker('create')) }; render(); } catch (e) { fail(view, e.message); b.disabled = false; } },
  restoring() { s.setup = { step: 'restore' }; render(); },
  again() { s.setup = s.setup?.again || !s.vault || s.setup?.step === 'watch' ? null : { step: 'start' }; render(); },
  newWallet() { s.setup = { step: 'start' }; show('#wallet'); },
  watching() { s.setup = { step: 'watch' }; show('#wallet'); $('input', view).focus(); },
  switch() { s.setup = { step: 'start' }; render(); },
  back() { s.setup.step = 'words'; render(); },
  copyWords(_, b) { copy(b, s.setup.phrase); },
  written() { s.setup.ask = threeWords(); s.setup.step = 'check'; render(); $('input', view).focus(); },
  check(f, form) {
    const words = s.setup.phrase.split(' '), wrong = s.setup.ask.filter((i) => f[`w${i}`].trim().toLowerCase() !== words[i]);
    if (wrong.length) return fail(form, `Word ${wrong[0] + 1} doesn’t match your list.`);
    if (s.setup.again) { store.set(BACKUP, { address: s.setup.address, at: chainNow(), how: 'checked' }); s.setup = null; return show('#settings'); }
    s.setup = { step: 'password', address: s.setup.address, how: 'checked' }; render();
  },
  restore(f, form) { return busy(form, 'Restoring', async () => { const { address } = await worker('restore', { words: f.words }); s.setup = { step: 'password', address, how: 'restored' }; render(); }); },
  watch(f, form) {
    const address = f.address.trim();
    if (!ADDRESS.test(address)) return fail(form, 'That isn’t a full BLEEP address. It should be BLEEP2 followed by 40 characters.');
    if (address === s.vault?.address) return fail(form, 'That’s your own wallet’s address, so it’s already here.');
    s.watch = [...s.watch.filter((w) => w.address !== address), { address, name: f.name.trim(), added: chainNow() }].slice(-20); store.set(WATCH, s.watch); s.setup = null; select(address);
  },
  unwatch(_, b) { dropWatch(b.dataset.to || me().address); },
  select(_, b) { s.setup = null; select(b.dataset.to); },
  filter(_, b) { Object.assign(filter, { way: b.dataset.to, next: null, extra: [] }); s.history = null; render(); refresh(); },
  async more(_, b) { b.disabled = true; try { const v = await history(me().address, filter.way, filter.next); filter.extra.push(...v.rows); filter.next = v.next; } catch { /* the button stays, to try again */ } b.disabled = false; paint(); },
  password(f, form) {
    if (f.pw.length < 10) return fail(form, 'Use at least 10 characters.');
    if (f.pw !== f.pw2) return fail(form, 'The two passwords don’t match.');
    if (s.vault && s.vault.address !== s.setup.address && !s.setup.sure) { s.setup.sure = true; return fail(form, `This replaces ${short(s.vault.address, 10, 6)} on this device. Press the button again if you have its 24 words.`); }
    return busy(form, 'Encrypting', async () => { const { vault } = await worker('seal', { password: f.pw }); s.vault = vault; s.unsaved = !store.set(VAULT, vault); store.set(BACKUP, { address: vault.address, at: chainNow(), how: s.setup.how }); enter(vault.address); if (s.unsaved) sheet({ title: 'It won’t be remembered', note: 'This browser is blocking storage, so the wallet goes away when you close the page. Keep your 24 words.', cancel: 'OK' }); });
  },
  unlock(f, form) { return busy(form, 'Unlocking', async () => { const { address } = await worker('unlock', { vault: s.vault, password: f.pw }); enter(address); }); },
  lock,
  copyAddress(_, b) { copy(b, me().address); },
  copyText(_, b) { copy(b, b.dataset.to); },
  async receive() {
    const a = me(), { qr } = await import('./qr.js');
    sheet({ title: a.watch ? 'Watched address' : 'Receive BLEEP', note: `${qr(a.address, `QR code for ${a.address}`)}<code class="full">${a.address}</code><span>${a.watch ? 'Haven has no key for this address, so it can’t spend what arrives there. ' : ''}Only send BLEEP on ${esc(net.health?.chain_id || 'this test network')} to it. Anything sent from another network may be lost for good.</span>`, action: 'Copy address', cancel: 'Close', onGo: async () => { try { await navigator.clipboard.writeText(a.address); go.textContent = 'Copied'; } catch { say(`<code class="full">${a.address}</code><span>This browser wouldn’t copy it. Select the address above and copy it yourself.</span>`); go.hidden = true; } } });
  },
  async checkBalance() {
    const a = me().address, set = (html) => { if (me()?.address === a) { s.checked = html; paint(); } };
    set('Checking.');
    try { const { ok, state } = await checkBalance(worker, a); set(ok ? `Checked on this device. ${bleep(state.balance)} BLEEP leads to the state root the node gave for block ${num(state.block_height)}.` : '<b class="bad">It doesn’t match.</b> This balance doesn’t lead to the state root the node gave.'); }
    catch (e) { set(`${esc(e.message)} <button class="link" data-do="checkBalance">Try again</button>`); }
  },
  recheck(_, b) { b.disabled = true; delete $('#pass').dataset.key; refresh(); },
  forgetTx() { s.sent = s.sent.filter((t) => t.id !== arg.toLowerCase()); saveSent(); location.hash = '#activity'; },
  toFaucet() { $('[name=to]', view).value = s.faucet.address; $('[name=amt]', view).focus(); },
  max() { $('[name=amt]', view).value = bleep(spendable()).replace(/,/g, ''); },
  send(f, form) {
    const to = f.to.trim(), amount = toUnits(f.amt); fail(form, '');
    if (!ADDRESS.test(to)) return fail(form, to ? 'That isn’t a full BLEEP address. It should be BLEEP2 followed by 40 characters.' : 'Enter an address to send to.');
    if (to === s.vault.address) return fail(form, 'That’s this wallet’s own address.');
    if (!amount || amount > MAX_U64) return fail(form, 'Enter an amount above zero, with up to 8 decimals.');
    if (!net.online) return fail(form, 'Haven isn’t connected to a node.');
    if (net.gateway?.submit === false) return fail(form, 'This gateway is read only, so it can’t send.');
    if (!s.account) return fail(form, 'Your balance is still loading.');
    if (amount > spendable()) return fail(form, `You can send up to ${bleep(spendable())} BLEEP after the fee.`);
    const fee = s.fee, total = amount + fee, chain = net.health.chain_id, has = BigInt(s.account.balance) - pendingOut();
    const unsure = mine().filter((t) => !t.accepted_at && t.receiver === to && t.amount === amount.toString()).length;
    sheet({ title: `Send ${bleep(amount)} BLEEP`, rows: [['To', `<code>${to}</code>`], ['Network', `${esc(chain)}, a test network`], ['Fee', `${bleep(fee)} BLEEP`], ['Total', `${bleep(total)} BLEEP`], ['You have', `${bleep(has)} BLEEP`], ['Left after', `${bleep(has - total)} BLEEP`]], note: `${unsure ? '<b class="bad">You sent the same transfer a moment ago and it isn’t settled yet. If you go on, both may go through.</b> ' : ''}A transfer can’t be undone once it’s in a block. The node has to accept it within about 30 seconds of signing.`, action: 'Sign and send', onGo: async () => { await transfer({ to, amount, fee, chain }); form.isConnected && form.reset(); } });
  },
  async drip(_, b) {
    if (!s.vault) { location.hash = '#wallet'; return; }
    const started = performance.now(); b.dataset.busy = 1; b.disabled = true; b.textContent = 'Asking';
    sheet({ title: 'Your test BLEEP', cancel: 'Close, it will carry on' }); step('The faucet is signing a transfer'); const mineTurn = turn;
    try {
      const { tx_id, amount_micro } = await post(`/faucet/${s.vault.address}`);
      if (turn === mineTurn) step('Waiting for a block');
      const result = await follow(tx_id);
      if (turn === mineTurn) finish(result, tx_id, started, `${bleep(amount_micro)} BLEEP is yours`);
    } catch (e) {
      if (turn === mineTurn) { steps.querySelector('.on')?.classList.replace('on', 'bad'); $('#sh-t').textContent = 'Not this time'; no.textContent = 'Close';
      say(esc(e.data?.code === 'cooldown' ? `This wallet has already had today’s. Ask again in ${span(e.data.retry_after_secs)}.` : e.data?.code === 'ip_limit' ? `Your network has reached today’s limit. Ask again in ${span(e.data.retry_after_secs)}.` : e.message)); }
    }
    delete b.dataset.busy; refresh(); paint();
  },
  showReveal(_, b) { const f = $('#reveal'), same = f.dataset.to === b.dataset.to; f.hidden = same && !f.hidden; f.dataset.to = b.dataset.to; if (!f.hidden) $('input', f).focus(); },
  reveal(f, form) { return busy(form, 'Checking', async () => { const { phrase } = await worker('reveal', { vault: s.vault, password: f.pw });
    if (form.dataset.to === 'check') { s.setup = { step: 'check', again: true, phrase, address: s.vault.address, ask: threeWords() }; show('#wallet'); $('input', view).focus(); return; }
    form.reset(); form.hidden = true; sheet({ title: 'Your 24 words', note: `<span class="words small-words">${phrase.split(' ').map((w, i) => `<span><i>${i + 1}</i>${w}</span>`).join('')}</span>`, cancel: 'Hide them' }); }); },
  remove() { sheet({ title: 'Remove this wallet?', note: `<code>${s.vault.address}</code> will be deleted from this device. Only its 24 words can bring it back.`, action: 'Remove it', cancel: 'Keep it', onGo: async () => { const { address } = s.vault; await worker('lock'); store.set(VAULT, null); store.set(BACKUP, null); s.sent = s.sent.filter((t) => t.sender !== address); saveSent(); s.vault = null; s.open = false; forget(); dlg.close(); location.hash = '#wallet'; render(); } }); },
  clear() { sheet({ title: 'Clear everything?', note: `${s.vault ? 'The wallet on this device goes too, and only its 24 words can bring it back. ' : ''}This also deletes watched addresses, the list of transfers you’ve sent and your settings. Nothing on the chain changes, and the gateway may keep its own logs.`, action: 'Clear it all', cancel: 'Keep it', onGo: async () => { await worker('lock'); try { Object.keys(localStorage).filter((k) => /^(haven|bleep)\./.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* storage is blocked, so there's nothing to clear */ } location.hash = ''; location.reload(); } }); },
  connect(f, form) { return busy(form, 'Connecting', () => connection.use(f.url.trim() || null)); },
};
view.addEventListener('submit', (e) => { e.preventDefault(); acts[e.target.dataset.do]?.(Object.fromEntries(new FormData(e.target)), e.target); });
view.addEventListener('click', (e) => { const b = e.target.closest('button[data-do]'); if (b) acts[b.dataset.do](null, b); });
dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); });
addEventListener('hashchange', () => { if (moving) { moving = false; return; } if (s.setup && me()) s.setup = null; if (activeRoute === 'activity') Object.assign(filter, { way: 'all', next: null, extra: [] }); s.history = null; render(); refresh(); view.scrollTop = 0; view.focus({ preventScroll: true }); });

/* lock after 15 quiet minutes */
let touched = Date.now();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = Date.now(); }, { passive: true });
setInterval(() => { if (s.open && !dlg.open && Date.now() - touched > IDLE_MS) lock(); }, 10_000);

render(); start();
