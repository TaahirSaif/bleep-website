// Haven: a BLEEP wallet. Keys live in js/wallet.worker.js. Balances, history and blocks come from the node.
import { $, ADDRESS, ApiError, bleep, chainNow, connection, copy, createWorker, esc, get, keyed, net, num, onNet, post, short, start, store, toUnits, when } from './net.js';

const view = $('#view'), worker = createWorker();
const VAULT = 'haven.vault', SENT = 'haven.sent', IDLE_MS = 15 * 60_000, MAX_U64 = 2n ** 64n - 1n;
const scan = (path) => `bleepscan.html#/${path}`;
const later = (ms) => new Promise((r) => setTimeout(r, ms));

const s = {
  vault: store.get(VAULT), open: false, // open: the worker holds the unlocked key
  account: null, history: null, faucet: null, fee: 1000n, setup: null, signMs: store.get('haven.signMs') || 5000,
  sent: store.get(SENT) || [], // transfers from this device that no block has included yet
};
const saveSent = () => { s.sent = s.sent.slice(0, 50); store.set(SENT, s.sent); };
const mine = () => s.sent.filter((t) => t.chain === net.health?.chain_id && t.sender === s.vault?.address);
const pendingOut = () => mine().reduce((sum, t) => sum + BigInt(t.amount) + BigInt(t.fee), 0n);
const spendable = () => { if (!s.account) return 0n; const left = BigInt(s.account.balance) - pendingOut() - s.fee; return left > 0n ? left : 0n; };

/* ---- views ---- */
const field = (label, attrs, hint = '') => `<label class="f">${label}<input ${attrs}>${hint && `<small>${hint}</small>`}</label>`;
const error = '<p class="err" role="alert"></p>';
const setup = {
  start: () => `<div class="intro"><h1>${s.vault ? 'Use another wallet' : 'Your BLEEP wallet'}</h1><p class="lead">Your key is made in this browser and never leaves it. This is a test network, so nothing here has a price.</p>
    <div class="acts"><button class="btn" data-do="create">Create a wallet</button><button class="btn btn-2" data-do="restoring">I have a recovery phrase</button></div>${error}</div>`,
  words: () => `<div class="intro"><h1>Write these down</h1><p class="lead">These 24 words are the wallet. Anyone who has them can spend from it, and nobody can recover them for you.</p>
    <ol class="words">${s.setup.phrase.split(' ').map((w) => `<li>${w}</li>`).join('')}</ol>
    <div class="acts"><button class="btn" data-do="written">I’ve written them down</button><button class="btn btn-2" data-do="copyWords">Copy</button></div></div>`,
  check: () => `<form class="intro" data-do="check"><h1>Check your copy</h1><p class="lead">Type these three words from your list.</p>
    <div class="three">${s.setup.ask.map((i) => field(`Word ${i + 1}`, `name="w${i}" required autocomplete="off" autocapitalize="off" spellcheck="false"`)).join('')}</div>${error}
    <div class="acts"><button class="btn">Continue</button><button type="button" class="btn btn-2" data-do="back">Show the words again</button></div></form>`,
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

const views = {
  wallet: () => `<div class="bal"><b id="bal">–</b><span>test BLEEP <span id="moving"></span></span><div class="addr"><code>${s.vault.address}</code><button class="link" data-do="copyAddress">Copy address</button></div></div>
    <div class="two"><form class="pane" data-do="send" novalidate><h2>Send</h2>
      ${field('To', `name="to" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="BLEEP2…"`)}<button type="button" class="link sub" data-do="toFaucet" id="to-faucet" hidden>Use the faucet’s address, to try it out</button>
      ${field('Amount in BLEEP', 'name="amt" required inputmode="decimal" autocomplete="off" placeholder="0"')}<button type="button" class="link sub" data-do="max">Send everything</button>${error}<button class="btn">Review</button></form>
    <div class="col"><div class="col-h"><h2>Activity</h2><a class="a" href="${scan(`address/${s.vault.address}`)}" target="bleepscan">All in BLEEPscan</a></div><ul id="log"></ul><p id="empty" class="small" hidden>Nothing yet. <a class="a" href="#faucet">Get some test BLEEP</a> to start.</p></div></div>`,
  faucet: () => `<h1>Test faucet</h1><p class="lead">Free BLEEP for trying things out. It’s a normal signed transfer, so you can follow it into a block like any other.</p>
    <div class="two"><div class="pane"><p class="drip"><b id="f-drip">–</b> test BLEEP</p><p id="f-note" role="status"></p><button class="btn" id="f-go" data-do="drip" disabled>Send it to my wallet</button></div>
    <div class="col"><h2>About this faucet</h2><dl class="kv" id="f-kv"></dl></div></div>`,
  explorer: () => `<div class="col-h"><h1>Live chain</h1><a class="a" href="${scan('')}" target="bleepscan">Open BLEEPscan</a></div>
    <div class="two"><div class="col"><h2>Transactions</h2><ul id="x-t"></ul><p id="x-none" class="small" hidden>No transactions yet.</p></div><div class="col"><h2>Blocks</h2><ul id="x-b"></ul></div></div>`,
  settings: () => `<h1>Settings</h1><div class="two">
    <div class="col"><h2>This wallet</h2>${s.vault ? `<div class="set"><p>Lock it, or see the 24 words you can restore it from.</p><div class="acts"><button class="btn btn-2 btn-s" data-do="lock" ${s.open ? '' : 'disabled'}>Lock</button><button class="btn btn-2 btn-s" data-do="showReveal">Show recovery phrase</button></div><form id="reveal" data-do="reveal" hidden>${field('Password', 'type="password" name="pw" required autocomplete="current-password"')}${error}<button class="btn btn-s">Show</button></form></div>
      <div class="set"><p>Remove it from this device. Without the 24 words it can’t be brought back.</p><button class="btn btn-2 btn-s" data-do="remove">Remove wallet</button></div>` : '<p class="small">No wallet on this device. <a class="a" href="#wallet">Create one</a></p>'}</div>
    <div class="col"><h2>Network</h2><dl class="kv" id="n-kv"></dl><form data-do="connect" novalidate>${field('Gateway address', `name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://" value="${esc(connection.custom ? connection.base : '')}"`, 'Leave it empty to use this site’s own.')}${error}<button class="btn btn-2 btn-s">Connect</button></form></div></div>`,
};

let shown = '', activeRoute = '';
function render() {
  const want = location.hash.slice(1), r = Object.hasOwn(views, want) ? want : 'wallet';
  activeRoute = r;
  document.querySelectorAll('.rail nav a').forEach((a) => (a.hash === `#${r}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  shown = s.setup && r === 'wallet' ? s.setup.step : r === 'wallet' && !s.vault ? 'start' : r === 'wallet' && !s.open ? 'locked' : r;
  view.innerHTML = (setup[shown] || views[shown] || locked)();
  paint();
}
const text = (sel, value) => { const e = $(sel); if (e && e.textContent !== value) e.textContent = value; };
const fail = (form, message) => { const e = $('.err', form); if (e) e.textContent = message; };
const kv = (sel, rows) => { const e = $(sel), html = rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(''); if (e && e.dataset.v !== html) { e.innerHTML = html; e.dataset.v = html; } };

const entry = (t) => { const out = t.sender === s.vault.address, other = out ? t.receiver : t.sender; const who = other === s.faucet?.address ? 'the faucet' : short(other, 10, 6);
  return `<li class="li"><a href="${scan(`tx/${t.hash}`)}" target="bleepscan">${out ? 'To' : 'From'} ${who}<small>${t.waiting ? 'Waiting for a block' : when(t.timestamp)}</small></a><b>${out ? '−' : '+'}${bleep(t.amount)}</b></li>`; };
/* Writes the current data into whichever view is open, without rebuilding it. */
function paint() {
  const h = net.health;
  if (shown === 'wallet') {
    text('#bal', s.account ? bleep(s.account.balance) : '–');
    const out = pendingOut(); text('#moving', out ? `with ${bleep(out)} on its way out` : '');
    $('#to-faucet').hidden = !s.faucet?.address;
    if (s.history) {
      const waiting = mine().map((t) => ({ ...t, hash: t.id, waiting: true }));
      const items = [...waiting, ...s.history].slice(0, 25);
      keyed($('#log'), items, (t) => t.hash + (t.waiting ? 'w' : ''), entry);
      $('#empty').hidden = items.length > 0;
    }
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
  if (shown === 'settings') kv('#n-kv', net.online && h ? [['Chain', esc(h.chain_id)], net.gateway?.label && ['Connected to', esc(net.gateway.label)], ['Node version', esc(h.version)], ['Latest block', num(h.height)], ['Sending', net.gateway?.submit ? 'Available' : 'Not available, read only']] : [['Status', 'Not connected']]);
}
const span = (sec) => { const h = Math.floor(sec / 3600), m = Math.ceil((sec % 3600) / 60); return h ? `${h} hour${h > 1 ? 's' : ''}${m && h < 24 ? ` ${m} min` : ''}` : `${Math.max(1, m)} minute${m > 1 ? 's' : ''}`; };

/* ---- live data ---- */
let loading = false, again = false;
async function refresh() {
  if (loading) { again = true; return; }
  loading = true;
  try {
    const a = s.vault?.address, jobs = [];
    if (a && s.open) jobs.push(get(`/rpc/state/${a}`).then((v) => { s.account = v; }), get(`/rpc/explorer/transactions?limit=25&address=${a}`).then((v) => { s.history = v.transactions; }), get('/rpc/economics/fee').then((v) => { const f = BigInt(v.current_base_fee); s.fee = f > 0n ? f : 1n; }, () => {}));
    if (activeRoute !== 'explorer') jobs.push(get(`/faucet/status${a ? `?address=${a}` : ''}`).then((v) => { s.faucet = v; s.faucetError = ''; }, (e) => { s.faucetError = e.status ? 'This network has no faucet.' : 'Not connected to a node.'; }));
    if (activeRoute === 'explorer') jobs.push(Promise.all([get('/rpc/explorer/transactions?limit=12'), get('/rpc/explorer/blocks?limit=12')]).then(([t, b]) => { s.chain = { ...t, ...b }; }));
    await Promise.all(jobs);
    await settle();
    paint();
  } catch { /* the banner already says the node isn't answering; the next block retries */ }
  loading = false;
  if (again) { again = false; refresh(); }
}
/* Drops a waiting transfer once the chain has it, or once the node has clearly forgotten it. */
async function settle() {
  const before = s.sent.length, seen = new Set((s.history || []).map((t) => t.hash));
  for (const t of mine()) {
    if (seen.has(t.id)) { s.sent = s.sent.filter((x) => x.id !== t.id); continue; }
    if (chainNow() - t.timestamp < 45) continue;
    const r = await get(`/rpc/tx/status/${t.id}`).catch(() => null);
    if (r && r.status !== 'pending') s.sent = s.sent.filter((x) => x.id !== t.id);
  }
  if (s.sent.length !== before) saveSent();
}
let tip = '';
onNet(({ online, health }, changed) => {
  const bar = $('#alert');
  bar.hidden = online; if (!online) text('#alert', 'Not connected to a BLEEP node. Trying again.');
  text('#chain', online ? health.chain_id : 'Offline'); text('#tip', online ? `Block ${num(health.height)}` : '');
  if (online && health.tip_hash !== tip) { tip = health.tip_hash; refresh(); } else if (changed) paint();
});

/* ---- review, sign, follow ---- */
const dlg = $('#sheet'), go = $('#sh-go'), no = $('#sh-no'), cv = $('#sh-c'), steps = $('#sh-l');
let run = null, turn = 0; // turn: which use of the sheet this is, so work that outlives it stays quiet
const STOPS = [[30, 24, 92], [70, 74, 226], [94, 146, 232], [112, 190, 222], [96, 206, 110], [150, 244, 104]];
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
  try { await job(); } catch (e) { if (turn !== mineTurn) return refresh(); steps.querySelector('.on')?.classList.replace('on', 'bad'); $('#sh-t').textContent = 'It didn’t go through'; say(esc(explain(e))); go.hidden = true; no.textContent = 'Close'; }
  if (turn === mineTurn) go.disabled = no.disabled = false;
};
no.onclick = () => dlg.close();
dlg.addEventListener('cancel', (e) => { if (no.disabled) e.preventDefault(); });
dlg.addEventListener('close', () => { turn++; $('#sh-d').innerHTML = ''; say(''); });

function explain(e) {
  if (!(e instanceof ApiError)) return e.message;
  const m = String(e.data?.error || '').toLowerCase();
  if (!e.status) return 'The network stopped answering. If the transfer went out, it will show in your activity.';
  if (m.includes('timestamp')) return 'Signing took too long for the node to accept. Nothing was sent. Try again.';
  if (m.includes('nonce')) return 'Another transfer from this wallet got there first. Nothing was sent. Try again.';
  if (m.includes('balance') || m.includes('funds')) return 'There isn’t enough BLEEP for this transfer. Nothing was sent.';
  return `${e.message}${/[.!?]$/.test(e.message) ? '' : '.'}`;
}
const b64 = (bytes) => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t); };

/* Watches one transaction until it is in a block. */
async function follow(id) {
  const until = Date.now() + 120_000; let missing = 0;
  while (Date.now() < until) {
    const r = await get(`/rpc/tx/receipt/${id}`).catch(() => null); // not in a block yet, or the node is away for a moment
    if (r) return r;
    const st = await get(`/rpc/tx/status/${id}`).catch(() => null);
    missing = st?.status === 'not_found' ? missing + 1 : 0;
    if (missing > 12) throw new Error('The node dropped this transfer before it reached a block. Nothing was sent.');
    await later(600);
  }
  return null;
}
function finish(receipt, id, started, title) {
  step();
  const link = `<a class="a" href="${scan(`tx/${id}`)}" target="bleepscan">See it in BLEEPscan</a>`;
  if (receipt) { $('#sh-t').textContent = title; say(`Final in block ${num(receipt.block_height)}, ${((performance.now() - started) / 1000).toFixed(1)} seconds after you pressed the button. ${link}`); }
  else { $('#sh-t').textContent = 'Still waiting'; say(`No block has picked it up yet. It will show in your activity when one does. ${link}`); }
  go.hidden = true; no.textContent = 'Done'; refresh();
}
async function transfer(to, amount) {
  const started = performance.now(), mineTurn = turn, sender = s.vault.address;
  if (!s.open) throw new Error('The wallet locked itself. Unlock it and try again.');
  step('Signing on this device'); say('');
  const [health, { nonce }] = await Promise.all([get('/rpc/health'), get(`/rpc/tx/nonce/${sender}`)]);
  const next = mine().reduce((n, t) => Math.max(n, t.nonce + 1), Number(nonce));
  // Dated for when signing should end, because the node allows 30 seconds either way.
  const tx = { chain_id: health.chain_id, sender, receiver: to, amount: amount.toString(), fee: s.fee.toString(), timestamp: chainNow() + Math.min(25, Math.round(s.signMs / 1000)), nonce: next };
  const { id, signature, signMs } = await worker('sign', { tx });
  s.signMs = signMs; store.set('haven.signMs', signMs);
  draw(signature.subarray(64)); cv.hidden = false;
  step('Sending 49,920 bytes to the node');
  // Amounts are 64-bit, so the numbers are written by hand and not through JSON.stringify.
  const body = `{"version":2,"chain_id":${JSON.stringify(tx.chain_id)},"sender":"${sender}","receiver":"${to}","amount":${tx.amount},"fee":${tx.fee},"timestamp":${tx.timestamp},"nonce":${tx.nonce},"signature":"${b64(signature)}"}`;
  const reply = await post('/rpc/tx', body);
  if (reply.tx_id && reply.tx_id !== id) throw new Error('The node reported a different transaction ID than the one you signed.');
  s.sent.unshift({ id, chain: tx.chain_id, sender, receiver: to, amount: tx.amount, fee: tx.fee, nonce: next, timestamp: tx.timestamp }); saveSent(); paint();
  step('Waiting for a block');
  no.disabled = false; no.textContent = 'Close, it will carry on';
  const receipt = await follow(id);
  if (turn === mineTurn) finish(receipt, id, started, `Sent ${bleep(amount)} BLEEP`);
}

/* ---- actions ---- */
const enter = (address) => { s.vault = store.get(VAULT) || s.vault; s.vault.address = address; s.open = true; s.setup = null; s.account = s.history = null; render(); refresh(); };
const busy = async (form, label, fn) => { const b = $('button:not([type=button])', form), t = b.textContent; b.disabled = true; b.textContent = label; fail(form, ''); try { await fn(); } catch (e) { fail(form, e.message); } finally { b.disabled = false; b.textContent = t; } };
const lock = async () => { await worker('lock'); s.open = false; s.account = s.history = null; dlg.open && !no.disabled && dlg.close(); render(); };
const acts = {
  async create(_, b) { b.disabled = true; try { s.setup = { step: 'words', ...(await worker('create')) }; render(); } catch (e) { fail(view, e.message); b.disabled = false; } },
  restoring() { s.setup = { step: 'restore' }; render(); },
  again() { s.setup = s.vault ? { step: 'start' } : null; render(); },
  switch() { s.setup = { step: 'start' }; render(); },
  back() { s.setup.step = 'words'; render(); },
  copyWords(_, b) { copy(b, s.setup.phrase); },
  written() { const ask = new Set(); while (ask.size < 3) ask.add(crypto.getRandomValues(new Uint8Array(1))[0] % 24); s.setup.ask = [...ask].sort((a, b) => a - b); s.setup.step = 'check'; render(); $('input', view).focus(); },
  check(f, form) {
    const words = s.setup.phrase.split(' '), wrong = s.setup.ask.filter((i) => f[`w${i}`].trim().toLowerCase() !== words[i]);
    if (wrong.length) return fail(form, `Word ${wrong[0] + 1} doesn’t match your list.`);
    s.setup = { step: 'password', address: s.setup.address }; render();
  },
  restore(f, form) { return busy(form, 'Restoring', async () => { const { address } = await worker('restore', { words: f.words }); s.setup = { step: 'password', address }; render(); }); },
  password(f, form) {
    if (f.pw.length < 10) return fail(form, 'Use at least 10 characters.');
    if (f.pw !== f.pw2) return fail(form, 'The two passwords don’t match.');
    if (s.vault && s.vault.address !== s.setup.address && !s.setup.sure) { s.setup.sure = true; return fail(form, `This replaces ${short(s.vault.address, 10, 6)} on this device. Press the button again if you have its 24 words.`); }
    return busy(form, 'Encrypting', async () => { const { vault } = await worker('seal', { password: f.pw }); s.vault = vault; s.unsaved = !store.set(VAULT, vault); enter(vault.address); if (s.unsaved) sheet({ title: 'It won’t be remembered', note: 'This browser is blocking storage, so the wallet goes away when you close the page. Keep your 24 words.', cancel: 'OK' }); });
  },
  unlock(f, form) { return busy(form, 'Unlocking', async () => { const { address } = await worker('unlock', { vault: s.vault, password: f.pw }); enter(address); }); },
  lock,
  copyAddress(_, b) { copy(b, s.vault.address); },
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
    const total = amount + s.fee;
    sheet({ title: `Send ${bleep(amount)} BLEEP`, rows: [['To', `<code>${to}</code>`], ['Fee', `${bleep(s.fee)} BLEEP`], ['Total', `${bleep(total)} BLEEP`]], note: 'A transfer can’t be undone once it’s in a block.', action: 'Sign and send', onGo: async () => { await transfer(to, amount); form.isConnected && form.reset(); } });
  },
  async drip(_, b) {
    if (!s.vault) { location.hash = '#wallet'; return; }
    const started = performance.now(); b.dataset.busy = 1; b.disabled = true; b.textContent = 'Asking';
    sheet({ title: 'Your test BLEEP', cancel: 'Close, it will carry on' }); step('The faucet is signing a transfer'); const mineTurn = turn;
    try {
      const { tx_id, amount_micro } = await post(`/faucet/${s.vault.address}`);
      if (turn === mineTurn) step('Waiting for a block');
      const receipt = await follow(tx_id);
      if (turn === mineTurn) finish(receipt, tx_id, started, `${bleep(amount_micro)} BLEEP is yours`);
    } catch (e) {
      if (turn === mineTurn) { steps.querySelector('.on')?.classList.replace('on', 'bad'); $('#sh-t').textContent = 'Not this time'; no.textContent = 'Close';
      say(esc(e.data?.code === 'cooldown' ? `This wallet has already had today’s. Ask again in ${span(e.data.retry_after_secs)}.` : e.data?.code === 'ip_limit' ? `Your network has reached today’s limit. Ask again in ${span(e.data.retry_after_secs)}.` : e.message)); }
    }
    delete b.dataset.busy; refresh(); paint();
  },
  showReveal() { const f = $('#reveal'); f.hidden = !f.hidden; if (!f.hidden) $('input', f).focus(); },
  reveal(f, form) { return busy(form, 'Checking', async () => { const { phrase } = await worker('reveal', { vault: s.vault, password: f.pw }); form.reset(); form.hidden = true; sheet({ title: 'Your 24 words', note: `<span class="words small-words">${phrase.split(' ').map((w, i) => `<span><i>${i + 1}</i>${w}</span>`).join('')}</span>`, cancel: 'Hide them' }); }); },
  remove() { sheet({ title: 'Remove this wallet?', note: `<code>${s.vault.address}</code> will be deleted from this device. Only its 24 words can bring it back.`, action: 'Remove it', cancel: 'Keep it', onGo: async () => { await worker('lock'); store.set(VAULT, null); s.vault = s.account = s.history = null; s.open = false; dlg.close(); location.hash = '#wallet'; render(); } }); },
  connect(f, form) { return busy(form, 'Connecting', () => connection.use(f.url.trim() || null)); },
};
view.addEventListener('submit', (e) => { e.preventDefault(); acts[e.target.dataset.do]?.(Object.fromEntries(new FormData(e.target)), e.target); });
view.addEventListener('click', (e) => { const b = e.target.closest('button[data-do]'); if (b) acts[b.dataset.do](null, b); });
addEventListener('hashchange', () => { if (activeRoute === 'wallet' && s.setup && s.vault) s.setup = null; render(); refresh(); view.scrollTop = 0; view.focus({ preventScroll: true }); });

/* lock after 15 quiet minutes */
let touched = Date.now();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = Date.now(); }, { passive: true });
setInterval(() => { if (s.open && !dlg.open && Date.now() - touched > IDLE_MS) lock(); }, 10_000);

render(); start();
