// Produces assets/signature.bin: the real 49,856-byte signature drawn on the home page.
import { slh_dsa_shake_256f as slh } from '@noble/post-quantum/slh-dsa.js';
import { writeFileSync } from 'node:fs';

const message = 'BLEEP';
const { publicKey, secretKey } = slh.keygen();
const signature = slh.sign(new TextEncoder().encode(message), secretKey);
if (signature.length !== 49856 || !slh.verify(signature, new TextEncoder().encode(message), publicKey)) throw new Error('bad signature');
writeFileSync('assets/signature.bin', signature);
writeFileSync('assets/signature.json', JSON.stringify({
  scheme: 'SLH-DSA-SHAKE-256f', message, bytes: signature.length,
  publicKey: Buffer.from(publicKey).toString('hex'),
}, null, 2) + '\n');
