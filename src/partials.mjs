// Blocks used on more than one page.
const pct = (s) => ((Math.log10(s) + .7) / (Math.log10(604800) + .7) * 100).toFixed(2); // log scale, 0.2 s to 7 days
const rung = (name, time, a, b, c, text, todo) => `<div class="rung${todo ? ' todo' : ''}" style="--from:${pct(a)}%;--to:${pct(b)}%;--c:${c}"><h3>${name}</h3><div class="rung-track"><div class="rung-bar"></div><p class="small"><span class="time">${time}.</span> ${text}</p></div></div>`;
const ALLOC = [['30%', 'Validator rewards', 30, 'indigo'], ['25%', 'Ecosystem fund', 25, 'blue'], ['15%', 'Community incentives', 15, 'sky'], ['15%', 'Foundation treasury', 15, 'green'], ['10%', 'Contributors', 10, 'peach'], ['5%', 'Reserve', 5, 'coral']];

const RPC = [
  ['GET', '/explorer', 'Block explorer you can open in a browser'],
  ['GET', '/rpc/health', 'Status, latest block, peers and mempool use'],
  ['GET', '/metrics', 'Prometheus metrics'],
  ['GET', '/rpc/state/{address}', 'Balance and nonce'],
  ['GET', '/rpc/proof/{address}', 'Merkle inclusion proof for an account'],
  ['POST', '/rpc/tx', 'Submit a signed transaction'],
  ['GET', '/rpc/tx/status/{hash}', 'Pending, finalised or not found'],
  ['GET', '/rpc/tx/receipt/{hash}', 'Receipt for a finalised transaction'],
  ['GET', '/rpc/tx/history', 'IDs of pending transactions'],
  ['GET', '/rpc/explorer/blocks', 'Blocks, newest first, up to 100 at a time'],
  ['GET', '/rpc/explorer/block/{height-or-hash}', 'One block and its transactions'],
  ['GET', '/rpc/explorer/transactions', 'Finalised transactions, filtered by address if you like'],
  ['GET', '/rpc/validator/list', 'Active validators'],
  ['GET', '/rpc/validator/status/{id}', 'One validator and its slashing history'],
  ['POST', '/rpc/validator/stake', 'Queue a signed stake transaction'],
  ['POST', '/rpc/validator/evidence', 'Report a validator for misbehaving'],
  ['GET', '/rpc/economics/supply', 'Circulating, minted and burned supply'],
  ['GET', '/rpc/economics/fee', 'Current base fee'],
  ['GET', '/rpc/economics/epoch/{epoch}', 'Emission and burn for one epoch'],
  ['GET', '/rpc/oracle/price/{asset}', 'Latest aggregated price'],
  ['POST', '/rpc/connect/intent', 'Submit a cross-chain intent'],
  ['GET', '/rpc/connect/intent/{id}', 'Status of a cross-chain intent'],
  ['GET', '/rpc/connect/intents/pending', 'Intents waiting for an executor'],
  ['POST', '/rpc/pat/mint', 'Mint a programmable asset token'],
  ['GET', '/rpc/pat/balance/{address}', 'Token balance'],
];

export const partials = {
  RPC: RPC.map(([m, u, t]) => `<tr data-m="${m}"><td>${m}</td><td>${u}</td><td>${t}</td></tr>`).join('\n'),
  LADDER: `<div class="ladder">
    <div class="ladder-axis" aria-hidden="true">${[[1, '1 second'], [60, '1 minute'], [3600, '1 hour'], [86400, '1 day']].map(([s, t]) => `<span style="left:${pct(s)}%">${t}</span>`).join('')}</div>
    ${rung('Instant', '200 ms to 1 s', .2, 1, 'var(--green)', 'An executor pays out first and settles after. It loses 30% of its bond if it’s late.')}
    ${rung('ZK proof', '10 to 30 s', 10, 30, 'var(--leaf)', 'Up to 32 transfers share one STARK-based proof bound to a SPHINCS+ signature.')}
    ${rung('Full node', 'Hours', 3600, 28800, 'var(--sky)', 'At least three independent nodes check the transfer, and 90% must agree. Planned for mainnet.', 1)}
    ${rung('Social', '7 days', 260000, 604800, 'var(--blue)', 'Stakeholders vote. The last resort for disputes and failures. Planned for mainnet.', 1)}
  </div>`,
  SUPPLY: `<div class="supply">
    <div class="supply-bar" aria-hidden="true">${ALLOC.map(([, , w, c]) => `<i style="--w:${w};--c:var(--${c})"></i>`).join('')}</div>
    <ul class="supply-key">${ALLOC.map(([p, n, w, c]) => `<li style="--w:${w};--c:var(--${c})"><b>${p}</b>${n}</li>`).join('')}</ul>
  </div>`,
  TERM: `<div class="term"><div class="term-bar"><span>Terminal</span><button class="copy" type="button">Copy</button></div>
<pre tabindex="0">git clone https://github.com/BleepEcosystem/BLEEP-v1
cd BLEEP-v1

<i># local-only network, one validator</i>
export BLEEP_NETWORK_MODE=dev
export BLEEP_SINGLE_NODE_DEV_MODE=true
export BLEEP_P2P_LISTEN_ADDR=127.0.0.1:7700
export BLEEP_JWT_SECRET="$(openssl rand -base64 32)"

cargo run --release --bin bleep</pre></div>`,
  ANATOMY: `<div><div class="anat" aria-hidden="true"><i style="--w:32;--c:var(--green)"></i><i style="--w:11200;--c:var(--leaf)"></i>${Array.from({ length: 17 }, (_, i) => `<i style="--w:2272;--c:color-mix(in oklab,var(--sky) ${100 - i * 6}%,var(--indigo))"></i>`).join('')}</div>
    <ul class="anat-key"><li style="--c:var(--green)"><b>32 bytes</b>A randomiser, so signing the same message twice gives no pattern away.</li><li style="--c:var(--leaf)"><b>11,200 bytes</b>FORS: 35 small trees that sign the message itself.</li><li style="--c:var(--indigo)"><b>38,624 bytes</b>A hypertree: 17 layers of 2,272 bytes, linking FORS to your public key.</li></ul></div>`,
};
