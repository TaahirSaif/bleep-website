// Signing takes seconds of CPU, so it runs off the request thread.
import { parentPort, workerData } from 'node:worker_threads';
import { signTransaction, walletFromPhrase } from '../src/lib/bleep.js';

const wallet = walletFromPhrase(workerData.phrase);
parentPort.postMessage({ address: wallet.address });
parentPort.on('message', ({ id, tx }) => {
  const signed = signTransaction(tx, wallet);
  parentPort.postMessage({ id, tx: signed.id, signature: Buffer.from(signed.signature).toString('base64') });
});
