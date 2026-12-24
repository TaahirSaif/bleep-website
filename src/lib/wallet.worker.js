// Holds the wallet keys off the main thread. Keys never leave this worker unencrypted.
import { bytesToHex, newPhrase, normalisePhrase, signTransaction, txPayload, verifyAccountProof, walletFromPhrase } from './bleep.js';

const KDF_ROUNDS = 600_000;
let wallet = null, phrase = '';
const text = new TextEncoder();
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(password, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function open(vault, password) {
  const key = await aesKey(password, unb64(vault.salt), vault.rounds);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(vault.iv), additionalData: text.encode(vault.address) }, key, unb64(vault.data)).catch(() => { throw new Error('That password doesn’t match.'); });
  return new TextDecoder().decode(plain);
}

const jobs = {
  create() { phrase = newPhrase(); wallet = walletFromPhrase(phrase); return { phrase, address: wallet.address }; },
  restore({ words }) { wallet = walletFromPhrase(words); phrase = normalisePhrase(words); return { address: wallet.address }; },
  async seal({ password }) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await aesKey(password, salt, KDF_ROUNDS);
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(wallet.address) }, key, text.encode(phrase)));
    phrase = '';
    return { vault: { v: 1, address: wallet.address, rounds: KDF_ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(data) } };
  },
  async unlock({ vault, password }) { wallet = walletFromPhrase(await open(vault, password)); return { address: wallet.address }; },
  async reveal({ vault, password }) { return { phrase: await open(vault, password) }; },
  lock() { wallet?.secretKey.fill(0); wallet = null; phrase = ''; return {}; },
  sign({ tx }) {
    if (!wallet) throw new Error('The wallet is locked.');
    const start = performance.now(), signed = signTransaction(tx, wallet);
    return { id: signed.id, signature: signed.signature, signMs: Math.round(performance.now() - start) };
  },
  /** Does hashing these details give this ID? */
  txid({ tx, expect }) { return { ok: bytesToHex(txPayload(tx)) === expect }; },
  proof({ account, proof }) { return verifyAccountProof(account, proof); },
};

self.onmessage = async ({ data: { job, id, ...input } }) => {
  try { self.postMessage({ id, ok: true, result: await jobs[job](input) }); }
  catch (error) { self.postMessage({ id, ok: false, error: String(error?.message || error) }); }
};
