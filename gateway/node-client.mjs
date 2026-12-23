// Talks to one BLEEP node. Holds the session token that POST /rpc/tx requires.
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const RENEW_BEFORE_MS = 5 * 60_000;
const RETRY_AFTER_MS = 15_000;

export class NodeUnreachable extends Error {}

export function createNodeClient({ nodeUrl, session, dataDir }) {
  const credentialFile = join(dataDir, 'session.json');
  let token = null, expires = 0, pending = null, failedAt = 0, failure = '';

  async function request(path, { method = 'GET', body, headers = {}, timeout = 15_000 } = {}) {
    let response;
    try {
      response = await fetch(nodeUrl + path, { method, body, headers, signal: AbortSignal.timeout(timeout) });
    } catch (error) {
      throw new NodeUnreachable(error.cause?.code || error.name);
    }
    return { status: response.status, text: await response.text(), retryAfter: response.headers.get('retry-after') };
  }
  const post = async (path, data, auth) => {
    const r = await request(path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', ...(auth && { authorization: `Bearer ${auth}` }) } });
    let json = {};
    try { json = JSON.parse(r.text); } catch { /* not JSON */ }
    return { ...r, json };
  };
  const use = ({ token: t, expires_at }) => { token = t; expires = Date.parse(expires_at); return token; };

  function credentials() {
    if (session.id) return { id: session.id, password: session.password };
    try { return JSON.parse(readFileSync(credentialFile, 'utf8')); } catch { /* first run */ }
    const handle = `haven-gateway-${randomBytes(4).toString('hex')}`;
    const made = { handle, id: createHash('sha3-256').update(`dapp${handle}`).digest('hex'), password: randomBytes(32).toString('base64url') };
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    writeFileSync(credentialFile, JSON.stringify(made), { mode: 0o600 });
    return made;
  }

  // The admin key is used for one thing: registering a DappDeveloper identity that can submit
  // transactions. Nodes keep identities in memory, so this repeats after a node restart.
  // Admin keys use the round-3 SPHINCS+ encoding, so BLEEP-v1's own bleep-admin-sign does the signing.
  async function register(account) {
    const publicKeyHex = session.adminPublicKey || readFileSync(join(session.adminDir, 'keys', 'sphincs.public'), 'utf8').trim();
    const { status, json } = await post('/rpc/auth/admin/challenge', { public_key_hex: publicKeyHex });
    if (status !== 200) throw new Error(`admin challenge refused (${status}): ${json.error || ''}`);
    const { stdout } = await run(session.adminSignBin, [session.adminDir, json.signing_payload_hex], { timeout: 30_000, env: {}, maxBuffer: 1 << 20 });
    const admin = await post('/rpc/auth/login', { public_key_hex: publicKeyHex, challenge: json.challenge, signature_hex: stdout.trim() });
    if (!admin.json.token) throw new Error(`admin login refused (${admin.status}): ${admin.json.error || ''}`);
    const made = await post('/rpc/auth/register/dapp', { developer_handle: account.handle, display_name: 'Haven gateway', password: account.password }, admin.json.token);
    await post('/rpc/auth/logout', {}, admin.json.token);
    if (!made.json.token) throw new Error(`could not register the gateway (${made.status}): ${made.json.error || ''}`);
    return made.json;
  }

  async function connect() {
    const account = credentials();
    const login = await post('/rpc/auth/login', { identity_id: account.id, password: account.password });
    if (login.json.token) return use(login.json);
    if (session.id) throw new Error(`login refused (${login.status}): ${login.json.error || ''}`);
    return use(await register(account));
  }

  const configured = Boolean(session.id || (session.adminDir && session.adminSignBin));
  async function getToken(refresh = false) {
    if (!configured) throw new Error('no node credentials configured');
    if (!refresh && token && Date.now() < expires - RENEW_BEFORE_MS) return token;
    if (Date.now() - failedAt < RETRY_AFTER_MS) throw new Error(failure);
    pending ??= connect()
      .catch((error) => { if (!(error instanceof NodeUnreachable)) { failedAt = Date.now(); failure = error.message; } throw error; })
      .finally(() => { pending = null; });
    return pending;
  }

  /** Forwards a transaction body unchanged, so 64-bit amounts are never rounded. */
  async function submit(body) {
    const send = async (auth) => request('/rpc/tx', { method: 'POST', body, headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}` }, timeout: 30_000 });
    const first = await send(await getToken());
    // 403 also carries the node's own verdict on a transaction ("ai_advisory_rejected"), which a new session won't change.
    return first.status === 401 || (first.status === 403 && !first.text.includes('ai_advisory')) ? send(await getToken(true)) : first;
  }

  return { request, submit, getToken, configured, get ready() { return Boolean(token) && Date.now() < expires; } };
}
