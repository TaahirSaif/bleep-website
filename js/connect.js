// BLEEP Connect, as the bleep-interop crate in BLEEP-v1 describes it. Pure data, no I/O:
// BLEEPscan (js/scan.js) and Haven (js/haven.js) both render their Connect section from this, so the
// two can’t drift apart. Every number here is a constant in crates/bleep-interop (bleep-connect-types)
// or in an adapter; test/connect.test.mjs pins the important ones.
//
// Status words are deliberate. “Live” is reserved for the one destination with a delivery contract
// BLEEPscan actually reads (Ethereum Sepolia). An adapter registered in the code is not a live
// bridge, so everything else is “Coming soon”, however far the code has got.

/** The four routes, fastest to slowest. Names and statuses match bridge.html. */
export const ROUTES = [
  {
    id: 'instant', name: 'Instant', kind: 'Tier 4 · optimistic',
    time: 'Designed for 200 ms – 1 s',
    detail: 'You sign an intent and lock the BLEEP in escrow. Executors race in a 15-second auction; the winner pays on the destination chain from their own funds, and BLEEP settles with them within 120 seconds.',
    trust: 'an executor’s bond being worth more than cheating — a missed deadline slashes 30% of it, and the protocol fee is 0.1%',
    status: 'Prototype on Ethereum Sepolia',
  },
  {
    id: 'zk', name: 'ZK proof', kind: 'Tier 3 · cryptographic',
    time: '10–30 seconds once batched',
    detail: 'The transfer is proven with a Winterfell STARK bound to a SPHINCS+ signature, batched under one Merkle root, and anchored to BLEEP. A permanent list of spent transfers (the nullifier store) stops any of them being used twice.',
    trust: 'hash-collision resistance and the proof itself — no trusted setup, no multisig ceremony',
    status: 'Prototype on Ethereum Sepolia',
  },
  {
    id: 'fullnode', name: 'Full-node verification', kind: 'Tier 2 · high value',
    time: 'About 60 seconds',
    detail: 'For transfers over the $100M threshold. At least three independent verifier nodes, running different chain clients, check the source chain’s state, and at least 90% must agree. Verifiers can add a trusted-execution attestation (Intel SGX, AMD SEV or ARM).',
    trust: 'independent full nodes, running different software, not all being wrong at once',
    status: 'Planned for mainnet',
  },
  {
    id: 'social', name: 'Social governance', kind: 'Tier 1 · disaster recovery',
    time: '7 days, or 24 hours in an emergency',
    detail: 'If something catastrophic happens — a reorg, a contract bug, a quantum scare — stakeholders vote on-chain, with published evidence, to pause the bridge, roll back, settle a dispute, upgrade the protocol, or change a parameter. Two-thirds carries a normal vote; an emergency needs 80%.',
    trust: 'a stakeholder vote held in the open, evidence attached',
    status: 'Planned for mainnet',
  },
];

/**
 * Networks, in the order the adapters are registered in bleep-connect-adapters.
 * finality/decimals come from each adapter. Only Ethereum Sepolia is live:
 * it is the one chain with a deployed-contract shape (BleepFulfill) to read.
 */
export const CHAINS = [
  { id: 'bleep', name: 'BLEEP', status: 'source', statusText: 'This network', note: 'Every transfer starts here, locked in escrow. BLEEPscan indexes this chain.', finality: '1 block', decimals: 8 },
  { id: 'ethereum-sepolia', name: 'Ethereum Sepolia', status: 'live', statusText: 'Prototype · testnet', note: 'EVM adapter plus the BleepFulfill relay contract. The only destination whose deliveries BLEEPscan reads and checks.', finality: '12 blocks', decimals: 18 },
  { id: 'ethereum', name: 'Ethereum', status: 'soon', statusText: 'Coming soon', note: 'The same EVM adapter as Sepolia. It follows mainnet and an outside audit.', finality: '12 blocks', decimals: 18 },
  { id: 'polygon', name: 'Polygon', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered. Polygon’s finality rule asks for 128 blocks.', finality: '128 blocks', decimals: 18 },
  { id: 'arbitrum', name: 'Arbitrum', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered, with its one-block finality rule.', finality: '1 block', decimals: 18 },
  { id: 'optimism', name: 'Optimism', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered, with its one-block finality rule.', finality: '1 block', decimals: 18 },
  { id: 'base', name: 'Base', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered, with its one-block finality rule.', finality: '1 block', decimals: 18 },
  { id: 'avalanche', name: 'Avalanche', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered, with its one-block finality rule.', finality: '1 block', decimals: 18 },
  { id: 'zksync', name: 'zkSync', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered, with its one-block finality rule.', finality: '1 block', decimals: 18 },
  { id: 'bsc', name: 'BNB Chain', status: 'soon', statusText: 'Coming soon', note: 'EVM adapter registered under BSC, with a 15-block finality rule.', finality: '15 blocks', decimals: 18 },
  { id: 'bitcoin', name: 'Bitcoin', status: 'soon', statusText: 'Coming soon', note: 'HTLC script adapter in the code — a simplified proof of the encoding, not a live bridge.', finality: '6 blocks', decimals: 8 },
  { id: 'solana', name: 'Solana', status: 'soon', statusText: 'Coming soon', note: 'Instruction-data adapter in the code, with simplified address encoding.', finality: '32 blocks', decimals: 9 },
  { id: 'cosmos', name: 'Cosmos', status: 'soon', statusText: 'Coming soon', note: 'IBC-style contract-message encoding in the code.', finality: '1 block', decimals: 6 },
  { id: 'polkadot', name: 'Polkadot', status: 'soon', statusText: 'Coming soon', note: 'SCALE-style encoding only. Checking that a delivery happened is not implemented yet, so nothing routes this way.', finality: '2 blocks', decimals: 10 },
];

/** ChainIds the protocol types name but no adapter implements yet. */
export const FUTURE_CHAINS = ['NEAR', 'StarkNet', 'Filecoin', 'Celestia', 'Sui', 'Aptos'];

/** Executor tiers: bond ratio, transfer cap, track record needed, failure limit. */
export const EXECUTOR_TIERS = [
  { name: 'Bootstrap', bond: '200%', cap: '$100K', successes: '0', failure: 'at most 1%' },
  { name: 'Standard', bond: '110%', cap: '$1M', successes: '1,000', failure: 'at most 0.5%' },
  { name: 'Premium', bond: '50%', cap: '$10M', successes: '10,000', failure: 'at most 0.1%' },
  { name: 'Institutional', bond: '10%', cap: '$100M', successes: '100,000', failure: 'at most 0.01%' },
];

/** The economics, from bleep-connect-types::constants. */
export const ECONOMICS = {
  auctionSecs: 15, timeoutSecs: 120, intentExpirySecs: 300, feeBps: 10, slashBps: 3000, minStake: '100 BLEEP',
};

/** What the protocol can do, underneath the four routes. [title, text] */
export const CAPABILITIES = [
  ['An intent, not a transaction', 'You sign what is being sent, where it should arrive, the least you will accept, and how much an executor may earn. The intent’s ID is a hash of all of it, so it can’t be quietly edited, and it expires after five minutes.'],
  ['Escrow first', 'The BLEEP is locked before an intent can enter the auction, and the node checks the escrow proof before accepting it. No lock, no transfer.'],
  ['A 15-second auction', 'Executors bid with a reward in basis points and an estimated time. The cheapest serious bid wins, posts its bond, and has 120 seconds to deliver.'],
  ['Bonded executors, tiered by trust', 'New executors post 200% of the transfer value and graduate as they succeed: 110%, then 50%, then 10%. Nobody executes below the 100 BLEEP minimum stake.'],
  ['STARK proofs in batches', 'Five kinds of proof — escrow locked, execution completed, state transition, atomic swap, and a whole batch aggregated under one Merkle root — each signed with SPHINCS+. No trusted setup.'],
  ['A permanent nullifier list', 'Every spent transfer is recorded once, in a store written synchronously, so the same proof can never settle twice.'],
  ['A commitment chain', 'A small BFT chain anchors a hash of every layer’s state, block by block, signed by at least two-thirds of validator stake. The latest root is embedded in BLEEP block headers, so any BLEEP node can check cross-chain state without running other chains.'],
  ['Post-quantum cryptography throughout', 'SPHINCS+ signatures sign intents, bids and proofs. ML-KEM-1024 handles key encapsulation, AES-256-GCM the encryption, with SHA-256, SHA-3 and BLAKE2b underneath.'],
  ['One address shape per chain', 'A universal address pairs the chain with the address on it, so “send to Ethereum” can’t be misread as a BLEEP address. Asset types cover native coins, ERC-20, ERC-721, ERC-1155, Solana SPL and Cosmos IBC tokens.'],
  ['A relay contract that keeps its promises', 'On Sepolia, BleepFulfill only runs on chain 11155111, only the executor calls it, each intent can be fulfilled once, the amount and deadline are enforced, and every delivery emits an event BLEEPscan reads.'],
  ['Native deliveries first', 'The intent types already describe token assets, but the Sepolia relay builds native-ETH deliveries today. Token delivery follows once it can be checked the same way.'],
  ['No permanently privileged operator', 'There is no admin key that can move everyone’s money and no trusted multisig to compromise. Disasters are handled by a stakeholder vote with evidence, not by one party’s say-so.'],
];

/** The node’s Connect endpoints (crates/bleep-rpc). Submitting needs a logged-in session. */
export const ENDPOINTS = [
  ['POST', '/rpc/connect/intent', 'Submit a signed intent, with its escrow proof'],
  ['GET', '/rpc/connect/intent/{id}', 'One transfer’s status and detail'],
  ['GET', '/rpc/connect/intents/pending', 'Intents waiting for an executor'],
  ['GET', '/rpc/connect/intent/{id}/relay_tx', 'The Sepolia fulfilment transaction for an Ethereum-bound intent'],
];

/** The words BLEEPscan uses for a message’s status (explorer/lifecycle.mjs STATUSES). */
export const MESSAGE_LABELS = {
  submitted: 'Submitted', pending: 'Pending', confirmed: 'Confirmed on BLEEP', verified: 'Proof accepted by BLEEP',
  relayed: 'Relayed', completed: 'Completed', failed: 'Failed', expired: 'Expired', refunded: 'Refunded',
};

/** The transfer’s journey on BLEEP, in order. Failed, expired and refunded are the exits. */
export const TRANSFER_FLOW = ['Created', 'EscrowLocked', 'AuctionOpen', 'BidAccepted', 'ExecutionStarted', 'ExecutionCompleted', 'ZKProofPending', 'ZKProofVerified', 'Settled'];
