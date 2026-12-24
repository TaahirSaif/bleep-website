// Talks to a BLEEP node through the gateway. Shared by BLEEPscan and Haven.
import { API } from './config.js';
import { bleep, decimal, toUnits } from './units.js';

export { bleep, decimal, toUnits };

export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const ADDRESS = /^BLEEP[12][0-9a-f]{40}$/;
export const HASH = /^[0-9a-f]{64}$/i;

/* storage can be blocked (private windows, embedded frames) */
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};

/* connection */
const KEY = 'bleep.api';
const clean = (u) => u.trim().replace(/\/+$/, '');
let base = clean(store.get(KEY) ?? API), skew = 0;
export const connection = {
  get base() { return base; },
  get custom() { return store.get(KEY) !== null; },
  /** Checks that a BLEEP node answers at `url` before switching to it. Pass null to go back to the default. */
  async use(url) {
    const next = url === null ? clean(API) : clean(url);
    if (url !== null) {
      if (!/^https?:\/\//.test(next)) throw new Error('Start the address with http:// or https://.');
      const health = await call(next, '/rpc/health').catch((e) => { throw new Error(e.status ? 'Something answered there, but it isn’t a BLEEP gateway.' : 'Nothing answered there. Check the address, and that the gateway allows this site.'); });
      if (!health.chain_id) throw new Error('Something answered there, but it isn’t a BLEEP gateway.');
    }
    store.set(KEY, url === null ? null : next);
    location.reload();
  },
};

export class ApiError extends Error {
  constructor(message, status = 0, data = {}) { super(message); this.status = status; this.data = data; }
}
// Amounts are 64-bit. JSON.parse would round them, so long integers become strings.
const parse = (text) => JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m) => (/^\d{16,}$/.test(m) ? `"${m}"` : m)));

async function call(origin, path, init = {}) {
  let response, data;
  try { response = await fetch(origin + path, { signal: AbortSignal.timeout(init.method ? 45_000 : 12_000), ...init }); }
  catch { throw new ApiError('No answer from the network.'); }
  const date = Date.parse(response.headers.get('date'));
  if (date) skew = date - Date.now();
  try { data = parse(await response.text()); } catch { throw new ApiError('No BLEEP gateway at this address.'); }
  if (!response.ok) throw new ApiError(data.error?.message || data.error || data.status || `The node answered ${response.status}.`, response.status, data);
  return data;
}
export const get = (path) => call(base, path);
export const post = (path, body) => call(base, path, { method: 'POST', body, ...(body && { headers: { 'content-type': 'application/json' } }) });
/** Opens the explorer's live feed. `heard` gets each message; `up` is told when the feed starts and stops. */
export function live(heard, up) {
  let wait = 1000;
  (function open() {
    const socket = new WebSocket(new URL(`${base}/api/live`, location.href).href.replace(/^http/, 'ws'));
    socket.onopen = () => { wait = 1000; up(true); };
    socket.onmessage = (e) => heard(JSON.parse(e.data));
    socket.onclose = () => { up(false); setTimeout(open, wait); wait = Math.min(wait * 2, 30_000); };
  })();
}
/** Unix seconds by the gateway's clock, because the node rejects timestamps more than 30 seconds off. */
export const chainNow = () => Math.floor((Date.now() + skew) / 1000);

/* live status: one poll shared by the whole page */
export const net = { online: null, health: null, gateway: null };
const listeners = new Set();
export function onNet(fn) { listeners.add(fn); if (net.online !== null) fn(net, true); return () => listeners.delete(fn); }
let timer = 0;
async function poll() {
  clearTimeout(timer);
  const before = net.health?.height, was = net.online;
  try {
    net.health = await get('/rpc/health');
    net.gateway ??= await get('/gateway/status').catch(() => ({}));
    net.online = true;
  } catch { net.online = false; }
  const changed = was !== net.online || before !== net.health?.height;
  for (const fn of listeners) fn(net, changed);
  timer = setTimeout(poll, document.hidden ? 15_000 : net.online ? 1000 : 4000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
export const start = poll;

/* formatting */
export const num = (v) => Number(v).toLocaleString('en');
export const short = (s, a = 10, b = 6) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
export function ago(seconds) {
  if (!seconds) return 'At launch';
  const s = Math.max(0, chainNow() - seconds);
  if (s < 2) return 'Just now';
  for (const [size, unit] of [[86400, 'day'], [3600, 'hour'], [60, 'minute'], [1, 'second']]) if (s >= size) { const n = Math.floor(s / size); return `${n} ${unit}${n > 1 ? 's' : ''} ago`; }
}
export const when = (t) => `<time data-t="${t}">${ago(t)}</time>`;
setInterval(() => { if (!document.hidden) document.querySelectorAll('time[data-t]').forEach((e) => { const s = ago(+e.dataset.t); if (e.textContent !== s) e.textContent = s; }); }, 1000);

/** Updates a list in place, so focus, selection and scroll survive a live refresh. */
export function keyed(parent, items, key, html) {
  const old = new Map([...parent.children].map((e) => [e.dataset.key, e]));
  const fresh = old.size > 0;
  items.forEach((item, i) => {
    const k = String(key(item));
    let el = old.get(k);
    if (!el) { const t = document.createElement('template'); t.innerHTML = html(item).trim(); el = t.content.firstElementChild; el.dataset.key = k; if (fresh) el.classList.add('new'); }
    old.delete(k);
    if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] || null);
  });
  old.forEach((e) => e.remove());
}
export async function copy(button, text) {
  const label = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch { button.textContent = 'Couldn’t copy'; }
  setTimeout(() => { button.textContent = label; }, 1600);
}

/* worker with promises */
export function createWorker() {
  const worker = new Worker('js/wallet.worker.js'), waiting = new Map(); let id = 0;
  worker.onmessage = ({ data }) => { const [yes, no] = waiting.get(data.id); waiting.delete(data.id); data.ok ? yes(data.result) : no(new Error(data.error)); };
  worker.onerror = () => { waiting.forEach(([, no]) => no(new Error('The signing code didn’t load. Refresh the page.'))); waiting.clear(); };
  return (job, input = {}) => new Promise((yes, no) => { waiting.set(++id, [yes, no]); worker.postMessage({ job, id, ...input }); });
}

/** Fetches a balance and its proof from the same block and lets the browser check one against the other. */
export async function checkBalance(worker, address) {
  const path = encodeURIComponent(address);
  for (let i = 0; i < 5; i++) {
    const [state, proof] = await Promise.all([get(`/rpc/state/${path}`), get(`/rpc/proof/${path}`)]);
    if (state.state_root === proof.root) return { state, proof, ...(await worker('proof', { account: state, proof })) };
  }
  throw new Error('The chain moved while checking.');
}
