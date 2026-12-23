// Runs off the main thread. Real SLH-DSA-SHAKE-256f (FIPS 205) from
// @noble/post-quantum, the standardised form of the SPHINCS+-SHAKE-256f
// parameter set used by BLEEP. Nothing here touches the network.
import { slh_dsa_shake_256f as slh } from '@noble/post-quantum/slh-dsa.js';

let keys = null;
const ms = (t) => Math.round(performance.now() - t);

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'sign') {
      let t = performance.now();
      const fresh = !keys;
      keys ??= slh.keygen();
      const keygenMs = fresh ? ms(t) : 0;
      const message = new TextEncoder().encode(data.message);
      t = performance.now();
      const signature = slh.sign(message, keys.secretKey);
      const signMs = ms(t);
      t = performance.now();
      const ok = slh.verify(signature, message, keys.publicKey);
      self.postMessage({ type: 'signed', id: data.id, signature, publicKey: keys.publicKey, ok, keygenMs, signMs, verifyMs: ms(t) });
    } else if (data.type === 'verify') {
      const t = performance.now();
      const message = new TextEncoder().encode(data.message);
      const ok = slh.verify(data.signature, message, keys.publicKey);
      self.postMessage({ type: 'verified', id: data.id, ok, verifyMs: ms(t) });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
  }
};
