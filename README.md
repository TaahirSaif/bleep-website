# bleep-website

The public site for [BLEEP](https://github.com/BleepEcosystem/BLEEP-v1). The pages are plain static files. The Haven wallet and the BLEEPscan explorer also need a BLEEP node, reached through the small gateway in `gateway/`.

## Editing

The HTML files in the root are generated, so edit the sources instead.

| To change | Edit |
|---|---|
| A page | `src/pages/*.html` |
| Header, footer, meta tags | `src/layout.mjs` |
| Blocks shared by pages, and the RPC table | `src/partials.mjs` |
| Styles | `css/site.css` |
| The 3D signature on the home page | `js/bytes.js`, `js/home.js` |
| The Haven wallet | `haven-app.html`, `js/haven.js`, `css/haven.css` (not generated) |
| BLEEPscan | `src/pages/bleepscan.html`, `js/scan.js`, `css/scan.css` |
| Node calls shared by both | `js/net.js` |
| Keys, addresses, signing, proofs | `src/lib/bleep.js`, then `npm run bundle` |
| The gateway and faucet | `gateway/` |

```bash
npm install
npm start            # site and gateway on http://localhost:8080
npm run site         # rebuild the pages
npm run check        # fail on stale pages, broken local links or anchors
npm run bundle       # rebuild js/*.worker.js after a change in src/lib/
npm test             # keys, amounts, and the gateway against a stand-in node
npm run test:node    # create, fund, send and prove against a running gateway
```

## Connecting to a node

```
browser ── same origin ──> gateway (npm start) ──> BLEEP node :8545
  signs transactions          session, faucet
```

The node has no CORS, and `POST /rpc/tx` needs a logged-in session as well as the sender's signature. The gateway supplies both. It passes on signed transactions unchanged and never sees a user's key.

1. **Make a faucet account**, before the chain's first start: `npm run faucet:key`. It writes `gateway/data/faucet.phrase` (secret) and `gateway/data/genesis-prefund.json`. Nodes accept a genesis file only on a chain's first start, in dev or test mode. On a network that is already running, send BLEEP to the printed address instead.
2. **Make an admin key** with BLEEP-v1's `bleep-validator-keygen <dir>`.
3. **Start the node** with `BLEEP_GENESIS_PREFUND_FILE` pointing at the file from step 1 and `BLEEP_GENESIS_ADMIN_PUBKEY` set to the contents of `<dir>/keys/sphincs.public`. Every node of a network needs the same two values.
4. **Configure and start the gateway**: `cp .env.example .env`, fill it in, `npm start`.

The gateway uses the admin key only to register itself as a dapp that can submit transactions, and repeats that when the node restarts. To keep the admin key off the server, register the dapp elsewhere (`POST /rpc/auth/register/dapp`) and set `BLEEP_GATEWAY_ID` and `BLEEP_GATEWAY_PASSWORD`. You then have to register again after each node restart, because nodes keep identities in memory.

### In public

- Put HTTPS in front of the gateway and set `BLEEP_TRUST_PROXY=true`, so the faucet and rate limits see real visitor addresses. Leave it off if nothing is in front, or visitors can fake them.
- Keep port 8545 private. The gateway passes on only the read routes listed in `gateway/server.mjs`, plus `POST /rpc/tx`.
- If the pages stay on static hosting, run the gateway on its own domain, put that address in `js/config.js`, and list the site's origin in `BLEEP_ALLOWED_ORIGINS`.
- Back up `gateway/data/`. It holds the faucet key, the gateway's login and the faucet's cooldowns.
- The browser and gateway clocks can differ, but the gateway and node must agree to within a few seconds. Nodes refuse transactions dated more than 30 seconds off.

`assets/signature.bin` is a real SLH-DSA-SHAKE-256f signature of the word "BLEEP". The home page draws one cube for each of its 49,856 bytes.
