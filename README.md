# bleep-website

The public site for [BLEEP](https://github.com/BleepEcosystem/BLEEP-v1). The pages are plain static files. The Haven wallet and the BLEEPscan explorer also need a BLEEP node, reached through the small gateway in `gateway/`. BLEEPscan keeps its own index of the chain, built by `explorer/`.

## Editing

The HTML files in the root are generated, so edit the sources instead.

| To change | Edit |
|---|---|
| A page | `src/pages/*.html` |
| Header, footer, meta tags | `src/layout.mjs` |
| Blocks shared by pages, and the RPC table | `src/partials.mjs` |
| Styles | `css/site.css`, and `css/wall.css` for text over the 3D wall |
| The 3D pin wall itself | `js/wall.js`: the shapes, the springs, the light, the camera. Plain WebGL2, nothing to build |
| Wall colours, pointer, sound | `js/stage.js` |
| The home page story: what the wall shows at each stop, signing | `js/home.js` |
| The view that opens each inner page | `js/vista.js`, chosen by `"view"` in the page’s front matter |
| The Haven wallet | `haven-app.html`, `js/haven.js`, `css/haven.css` (not generated) |
| BLEEPscan | `src/pages/bleepscan.html`, `js/scan.js`, `css/scan.css` |
| What Haven may say about a transfer, and on what evidence | `js/passport.js` |
| Node calls shared by both | `js/net.js` |
| Keys, addresses, signing, proofs | `src/lib/bleep.js`, then `npm run bundle` |
| The gateway and faucet | `gateway/` |
| BLEEPscan’s indexers and API | `explorer/`. The statuses of interchain messages are in `explorer/lifecycle.mjs` |
| BLEEP Connect in BLEEPscan and Haven | `js/connect.js`. One set of facts (routes, networks, executor tiers) that both render, so they can’t disagree |

You need Node 22.13 or newer.

```bash
npm install
npm start            # site and gateway on http://localhost:8080
npm run site         # rebuild the pages
npm run check        # fail on stale pages, broken local links or anchors
npm run bundle       # rebuild js/*.worker.js after a change in src/lib/
npm test             # keys, amounts, the gateway, the explorer and Haven's evidence rules, against stand-in chains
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

## BLEEPscan's index

`npm start` also runs the indexers and serves the API at `/api`, with its documentation at `/api/docs`. The index starts from the first block, picks up where it stopped, notices replaced blocks, and lists any the node couldn't supply. It only ever reads from the node.

```bash
npm run explorer -- index            # indexers alone. Add bleep, sepolia or interchain to pick
npm run explorer -- api              # the API alone, on port 8090
npm run explorer -- reset            # empty the index, for example after the chain was started over
npm run test:postgres                # needs: npm install --no-save embedded-postgres
```

An interchain message is only `completed` when its delivery was seen succeeding on Sepolia and BLEEP reports it settled. That needs `SEPOLIA_RPC_URL` and `BLEEP_CONNECT_CONTRACT`. Without them BLEEPscan says it can't confirm deliveries.

## In public

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) shows how to put it on a single Oracle Cloud VM, or any other Linux server. For either:

- Put HTTPS in front of the gateway and set `BLEEP_TRUST_PROXY=true`, so the faucet and rate limits see real visitor addresses. Leave it off if nothing is in front, or visitors can fake them.
- Keep port 8545 private. The gateway passes on only the read routes listed in `gateway/server.mjs`, plus `POST /rpc/tx`.
- If the pages stay on static hosting, run the gateway on its own domain, put that address in `js/config.js`, and list the site's origin in `BLEEP_ALLOWED_ORIGINS`.
- Back up `gateway/data/`. It holds the faucet key, the gateway's login and the faucet's cooldowns.
- The browser and gateway clocks can differ, but the gateway and node must agree to within a few seconds. Nodes refuse transactions dated more than 30 seconds off.

`assets/signature.bin` is a real SLH-DSA-SHAKE-256f signature of the word "BLEEP". The wall has 304 × 164 pins, one for each of its 49,856 bytes. Every shape on it is a small shader in `js/wall.js` that returns a height for each pin. To add one, write it there and name it in `js/home.js` or `js/vista.js`. Pins always lie flat behind the words on screen, so text stays readable over any shape.

The wall is always light, and its shapes use the logo’s colours: `tint()` picks a point on the logo’s gradient and `20` is its navy. The shapes are the BLEEP mark in interference waves, a lattice, a hash tree, a zero-knowledge proof (someone opening a locked door inside a ring) and a network. After changing the opening shape, take new pictures for `assets/wall.jpg` and `assets/og.png`.

The wall lowers its resolution on slow devices, holds still when the visitor prefers reduced motion, and falls back to `assets/wall.jpg` without WebGL2. Fonts are Special Gothic and Geist Mono (SIL Open Font License).
