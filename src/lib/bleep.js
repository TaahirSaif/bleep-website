// BLEEP account and transaction primitives, shared by the browser worker and the gateway.
// Mirrors BLEEP-v1: bleep-crypto/src/{bip39,derivation,tx_signer}.rs and bleep-state/src/state_merkle.rs.
import { slh_dsa_shake_256f as slh } from '@noble/post-quantum/slh-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { blake3 } from '@noble/hashes/blake3.js';
import { bytesToHex, hexToBytes, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

export { bytesToHex, hexToBytes, utf8ToBytes };
export const PUBLIC_KEY_BYTES = 64;
export const SIGNATURE_BYTES = 49_856;
export const MIN_FEE = 1n;

const TX_KEY_LABEL = 'bleep/tx/slh-dsa-shake-256f/v2';
const u64 = (value) => {
  const n = BigInt(value);
  if (n < 0n || n > 0xffff_ffff_ffff_ffffn) throw new RangeError(`${value} does not fit in a u64`);
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, n, true);
  return out;
};
const field = (text) => { const b = utf8ToBytes(text); return concatBytes(u64(b.length), b); };

export const normalisePhrase = (phrase) => phrase.normalize('NFKD').trim().toLowerCase().split(/\s+/).join(' ');
export const newPhrase = () => generateMnemonic(wordlist, 256);
export const phraseIsValid = (phrase) => validateMnemonic(normalisePhrase(phrase), wordlist);

/** 24 words -> BIP-39 seed -> first 32 bytes -> HKDF-SHA256 -> SLH-DSA key pair. Same result as `bleep-cli wallet import`. */
export function walletFromPhrase(phrase) {
  const clean = normalisePhrase(phrase);
  if (!validateMnemonic(clean, wordlist)) throw new Error('That is not a valid recovery phrase.');
  return walletFromSeed(mnemonicToSeedSync(clean).slice(0, 32));
}

export function walletFromSeed(seed32) {
  const prk = extract(sha256, seed32, undefined);
  const part = (name) => expand(sha256, prk, utf8ToBytes(`${TX_KEY_LABEL}/${name}`), 32);
  const { publicKey, secretKey } = slh.keygen(concatBytes(part('sk-seed'), part('sk-prf'), part('pk-seed')));
  return { publicKey, secretKey, address: addressOf(publicKey) };
}

export function addressOf(publicKey) {
  const inner = sha256(concatBytes(utf8ToBytes('BLEEP:ACCOUNT:ADDRESS:V2\0'), u64(publicKey.length), publicKey));
  return `BLEEP2${bytesToHex(sha256(inner).subarray(0, 20))}`;
}

/** The 32-byte V2 payload. It is what gets signed, and its hex is the transaction ID. */
export function txPayload({ chain_id, sender, receiver, amount, fee, timestamp, nonce }) {
  return sha3_256(concatBytes(
    utf8ToBytes('BLEEP:TRANSACTION:V2\0'), new Uint8Array([2, 0]),
    field(chain_id), field(sender), field(receiver),
    u64(amount), u64(fee), u64(timestamp), u64(nonce),
  ));
}

/** Returns the request body for POST /rpc/tx plus its ID. `signature` is public key || detached signature. */
export function signTransaction(tx, wallet) {
  const payload = txPayload(tx);
  const signature = concatBytes(wallet.publicKey, slh.sign(payload, wallet.secretKey));
  return { id: bytesToHex(payload), signature };
}

export function verifyTransaction(tx, signature) {
  if (signature.length !== PUBLIC_KEY_BYTES + SIGNATURE_BYTES) return false;
  const publicKey = signature.subarray(0, PUBLIC_KEY_BYTES);
  return addressOf(publicKey) === tx.sender && slh.verify(signature.subarray(PUBLIC_KEY_BYTES), txPayload(tx), publicKey);
}

/** Recomputes the state root from GET /rpc/proof/{address}, starting from the balance and nonce the node claims. */
export function verifyAccountProof({ address, balance, nonce }, proof) {
  const EMPTY = new Uint8Array(32);
  const same = (a, b) => a.every((x, i) => x === b[i]);
  if (proof.siblings?.length !== 256) return { ok: false, root: '' };
  const balance16 = new Uint8Array(16);
  const view = new DataView(balance16.buffer);
  view.setBigUint64(0, BigInt(balance) & 0xffff_ffff_ffff_ffffn, true);
  view.setBigUint64(8, BigInt(balance) >> 64n, true);
  const path = blake3(utf8ToBytes(address));
  let current = proof.exists ? blake3(concatBytes(utf8ToBytes(address), balance16, u64(nonce))) : EMPTY;
  proof.siblings.forEach((hex, i) => {
    const depth = 255 - i;
    const sibling = hexToBytes(hex);
    if (same(current, EMPTY) && same(sibling, EMPTY)) return;
    const right = (path[depth >> 3] >> (7 - (depth % 8))) & 1;
    current = blake3(right ? concatBytes(sibling, current) : concatBytes(current, sibling));
  });
  const root = bytesToHex(current);
  return { ok: root === proof.root, root };
}
