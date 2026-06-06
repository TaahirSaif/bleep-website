/**
 * BLEEP Architectural Diagrams — v1.0
 * Renders: arch-stack | stark-pipeline | vm-router | bridge-arch | consensus-flow
 */

(function () {
  'use strict';

  const C = {
    q:      '#00e5ff',
    em:     '#00ff9d',
    am:     '#ffb800',
    cr:     '#ff3355',
    vi:     '#a855f7',
    ink:    '#f0f6ff',
    ink45:  'rgba(240,246,255,0.45)',
    ink20:  'rgba(240,246,255,0.20)',
    ink08:  'rgba(240,246,255,0.08)',
    depth:  '#040c18',
    panel:  '#061524',
    qb:     'rgba(0,229,255,0.12)',
    qg:     'rgba(0,229,255,0.06)',
  };

  /* ── UTILITIES ─────────────────────────────────────────────────────────── */
  function svg(tag, attrs, children) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    (children || []).forEach(c => typeof c === 'string' ? el.innerHTML += c : el.appendChild(c));
    return el;
  }
  function div(cls, html) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    if (html) d.innerHTML = html;
    return d;
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ── 1. SYSTEM ARCHITECTURE STACK ─────────────────────────────────────── */
  function renderArchStack(container) {
    const layers = [
      { name: 'Interoperability', sub: 'BLEEP Connect', color: C.vi, crates: ['bleep-interop','bleep-connect-core','bleep-connect-adapters','bleep-connect-executor','bleep-connect-layer3-zkproof'], feat: '4-Tier Bridge · ETH · BSC · SOL · COSMOS · DOT · ZK Proof Relay' },
      { name: 'Economics & Governance', sub: 'Protocol Rules', color: C.am, crates: ['bleep-economics','bleep-governance','bleep-tokenomics'], feat: 'Fee Market · ZK Voting · Constitutional Guards · Forkless Upgrades' },
      { name: 'Network & Auth', sub: 'Communication Layer', color: C.q, crates: ['bleep-p2p','bleep-rpc','bleep-auth','bleep-telemetry'], feat: 'Kademlia DHT · Plumtree Gossip · Onion Routing · JWT · Audit Log' },
      { name: 'Execution', sub: 'Intent Resolution', color: '#ff8c42', crates: ['bleep-vm','bleep-pat','bleep-ai','bleep-scheduler'], feat: '7-Tier VM Router · PAT Engine · Deterministic AI Advisory · 20 Tasks' },
      { name: 'Consensus', sub: 'PoS-BFT + STARK', color: C.cr, crates: ['bleep-consensus','bleep-scheduler','bleep-testnet'], feat: 'PoS-BFT · Slashing · Epoch Management · STARK Proof Pipeline' },
      { name: 'State & Storage', sub: 'Persistence Layer', color: C.em, crates: ['bleep-state','bleep-indexer','bleep-genesis'], feat: 'Sparse Merkle Trie (256-level) · RocksDB · Cross-Shard 2PC · Self-Healing' },
      { name: 'Cryptographic Foundation', sub: 'Root of Trust', color: C.q, crates: ['bleep-crypto','bleep-zkp','bleep-wallet-core','bleep-core'], feat: 'SPHINCS+ (FIPS 205) · Kyber-1024 (FIPS 203) · Winterfell STARK · AES-256-GCM' },
    ];

    container.innerHTML = `
      <style>
        .arch-outer{position:relative;border:1px solid ${C.qb};border-radius:20px;overflow:hidden;background:${C.depth}}
        .arch-endpoints{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid ${C.qb}}
        .arch-ep{padding:18px 28px;font-family:'DM Mono',monospace;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:${C.ink20};display:flex;align-items:center;gap:8px}
        .arch-ep:last-child{border-left:1px solid ${C.qb};justify-content:flex-end}
        .arch-ep-dot{width:7px;height:7px;border-radius:50%;background:${C.q};box-shadow:0 0 8px ${C.q};animation:arch-pulse 2s ease-in-out infinite}
        @keyframes arch-pulse{0%,100%{opacity:.5;transform:scale(1)}50%{opacity:1;transform:scale(1.3)}}
        .arch-layer-wrap{position:relative;display:flex;border-top:1px solid ${C.qb};cursor:pointer;transition:background .25s}
        .arch-layer-wrap:hover{background:rgba(255,255,255,.018)}
        .arch-layer-accent{width:4px;flex-shrink:0;transition:width .25s}
        .arch-layer-wrap:hover .arch-layer-accent{width:6px}
        .arch-layer-body{flex:1;padding:22px 28px;display:grid;grid-template-columns:220px 1fr auto;gap:20px;align-items:center}
        .arch-layer-name{font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:.04em;line-height:1.1}
        .arch-layer-sub{font-family:'DM Mono',monospace;font-size:9px;letter-spacing:.12em;text-transform:uppercase;margin-top:3px;opacity:.5}
        .arch-layer-crates{display:flex;flex-wrap:wrap;gap:6px}
        .arch-crate{font-family:'DM Mono',monospace;font-size:9px;padding:3px 8px;border-radius:4px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);color:${C.ink45};transition:background .2s}
        .arch-layer-wrap:hover .arch-crate{background:rgba(255,255,255,.07)}
        .arch-layer-feat{font-size:11.5px;color:${C.ink20};line-height:1.5;text-align:right;max-width:300px}
        .arch-flow-track{position:absolute;left:3px;top:0;bottom:0;width:2px;pointer-events:none;overflow:visible}
        @media(max-width:900px){.arch-layer-body{grid-template-columns:1fr;gap:8px}.arch-layer-feat{text-align:left;display:none}}
      </style>
      <div class="arch-outer">
        <div class="arch-endpoints">
          <div class="arch-ep"><div class="arch-ep-dot"></div>Users / Agents</div>
          <div class="arch-ep">External Chains<div class="arch-ep-dot" style="animation-delay:.8s"></div></div>
        </div>
        ${layers.map((l, i) => `
          <div class="arch-layer-wrap" data-idx="${i}">
            <div class="arch-layer-accent" style="background:${l.color}22;border-right:2px solid ${l.color}60"></div>
            <div class="arch-layer-body">
              <div>
                <div class="arch-layer-name" style="color:${l.color}">${l.name}</div>
                <div class="arch-layer-sub">${l.sub}</div>
              </div>
              <div class="arch-layer-crates">${l.crates.map(c => `<span class="arch-crate" style="border-color:${l.color}22;color:${l.color}99">${c}</span>`).join('')}</div>
              <div class="arch-layer-feat">${l.feat}</div>
            </div>
          </div>
        `).join('')}
      </div>`;

    /* Animated particle travelling down the accent column */
    const wrapper = container.querySelector('.arch-outer');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = `position:absolute;left:0;top:0;width:4px;pointer-events:none;z-index:2`;
    canvas.width = 4;
    wrapper.style.position = 'relative';
    wrapper.appendChild(canvas);

    let pY = 0, animId;
    function animArch() {
      const h = wrapper.offsetHeight;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 4, h);
      pY = (pY + 0.8) % h;
      const grad = ctx.createLinearGradient(0, pY - 40, 0, pY + 40);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(.5, C.q + 'cc');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(1, pY - 40, 2, 80);
      animId = requestAnimationFrame(animArch);
    }

    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => { e.isIntersecting ? animArch() : cancelAnimationFrame(animId); });
    }, { threshold: 0.1 });
    obs.observe(container);
  }

  /* ── 2. STARK PIPELINE ─────────────────────────────────────────────────── */
  function renderStarkPipeline(container) {
    const nodes = [
      { id: 'submit',   label: 'Submit',         sub: 'POST /rpc/tx',         col: C.ink45,  row: 0, pos: 0 },
      { id: 'validate', label: 'Validate',        sub: 'SPHINCS+ verify · nonce · balance', col: C.q,    row: 0, pos: 1 },
      { id: 'select',   label: 'Select Txs',      sub: 'fee-desc · max 4,096', col: C.q,    row: 0, pos: 2 },
      { id: 'smt',      label: 'SMT Root',        sub: 'SHA3-256 Merkle',      col: C.am,   row: 0, pos: 3 },
      { id: 'sign',     label: 'SPHINCS+ Sign',   sub: '49,856-byte block sig', col: C.am,  row: 0, pos: 4 },
      { id: 'prove',    label: 'STARK Prove',     sub: '~850ms · 48-col trace', col: C.em,  row: 1, pos: 4, highlight: true },
      { id: 'broadcast',label: 'Broadcast',        sub: 'P2P gossip · fanout=8', col: C.em, row: 1, pos: 3 },
      { id: 'verify',   label: 'Verify',          sub: 'STARK ~12ms · SPHINCS+',col: C.q,   row: 1, pos: 2 },
      { id: 'vote',     label: 'BFT Vote',        sub: 'prevote → precommit',   col: C.vi,  row: 1, pos: 1 },
      { id: 'final',    label: 'FINALISED',       sub: 'Irreversible · StateDiff committed', col: C.em, row: 1, pos: 0, final: true },
    ];

    container.innerHTML = `
      <style>
        .stark-wrap{position:relative;width:100%;overflow:hidden}
        .stark-canvas{display:block;width:100%;height:300px}
        .stark-nodes{position:absolute;top:0;left:0;right:0;height:300px;pointer-events:none}
        .stark-node{position:absolute;transform:translate(-50%,-50%);text-align:center;pointer-events:auto;cursor:default}
        .stark-node-box{background:${C.panel};border:1px solid ${C.qb};border-radius:10px;padding:12px 16px;transition:all .25s;min-width:110px}
        .stark-node-box:hover{transform:scale(1.06)}
        .stark-node-label{font-family:'DM Mono',monospace;font-size:11px;font-weight:500;letter-spacing:.04em}
        .stark-node-sub{font-size:9.5px;color:${C.ink20};margin-top:4px;line-height:1.4}
        .stark-highlight{border-color:${C.em}55!important;background:rgba(0,255,157,.06)!important;box-shadow:0 0 30px rgba(0,255,157,.12)}
        .stark-final{border-color:${C.em}88!important;background:rgba(0,255,157,.1)!important;box-shadow:0 0 40px rgba(0,255,157,.2)}
        .stark-slot{display:flex;align-items:center;gap:8px;margin-top:16px;padding:10px 20px;background:rgba(0,229,255,.04);border:1px solid ${C.qb};border-radius:8px;justify-content:center}
        .stark-slot-text{font-family:'DM Mono',monospace;font-size:10px;color:${C.q};letter-spacing:.08em}
        @media(max-width:768px){.stark-canvas,.stark-nodes{height:420px}}
      </style>
      <div class="stark-wrap">
        <canvas class="stark-canvas" id="stark-cvs-${Math.random().toString(36).slice(2)}"></canvas>
        <div class="stark-nodes" id="stark-nd-${Math.random().toString(36).slice(2)}"></div>
      </div>
      <div class="stark-slot">
        <div style="width:8px;height:8px;border-radius:50%;background:${C.em};box-shadow:0 0 8px ${C.em};animation:arch-pulse 1.5s infinite"></div>
        <span class="stark-slot-text">3,000 ms slot budget · STARK proof generation (~850ms avg) · ~2,150ms margin remaining</span>
      </div>`;

    const canvas  = container.querySelector('canvas');
    const nodeWrap = container.querySelector('.stark-nodes');
    const W_COLS  = 5;
    let nodeEls = [], animId2, t = 0;

    function layout() {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      canvas.width = W; canvas.height = H;
      const colW = W / W_COLS, rowH = H / 2;
      return nodes.map(n => ({
        ...n,
        x: (n.pos + 0.5) * colW,
        y: (n.row + 0.5) * rowH,
      }));
    }

    function buildNodes(lnodes) {
      nodeWrap.innerHTML = '';
      nodeEls = [];
      lnodes.forEach(n => {
        const el = div('stark-node');
        el.style.left = n.x + 'px';
        el.style.top  = n.y + 'px';
        let boxCls = 'stark-node-box';
        if (n.highlight) boxCls += ' stark-highlight';
        if (n.final)     boxCls += ' stark-final';
        el.innerHTML = `<div class="${boxCls}">
          <div class="stark-node-label" style="color:${n.col}">${n.label}</div>
          <div class="stark-node-sub">${n.sub}</div>
        </div>`;
        nodeWrap.appendChild(el);
        nodeEls.push({ el, ...n });
      });
    }

    /* Connection path: row0 left→right, then down, row1 right→left */
    function getPath(lnodes) {
      const order = [0,1,2,3,4,5,6,7,8,9];
      return order.map(i => lnodes[i]);
    }

    function drawFrame() {
      const lnodes = layout();
      buildNodes(lnodes);
      const ctx = canvas.getContext('2d');
      const path = getPath(lnodes);
      t += 0.004;

      /* Draw connections */
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        /* Elbow connector between rows */
        if (a.row !== b.row) {
          const midX = canvas.width / 2 + 55;
          ctx.lineTo(midX, a.y);
          ctx.lineTo(midX, b.y);
          ctx.lineTo(b.x, b.y);
        } else {
          ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = C.qb;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      /* Animated particle */
      const segCount = path.length - 1;
      const totalT = t % 1;
      const seg = Math.floor(totalT * segCount);
      const segT = (totalT * segCount) % 1;
      if (seg < segCount) {
        const a = path[seg], b = path[seg + 1];
        let px, py;
        if (a.row !== b.row) {
          const midX = canvas.width / 2 + 55;
          const points = [[a.x,a.y],[midX,a.y],[midX,b.y],[b.x,b.y]];
          const tt = segT * 3;
          const si = Math.min(Math.floor(tt), 2);
          const st = tt - si;
          px = lerp(points[si][0], points[si+1][0], st);
          py = lerp(points[si][1], points[si+1][1], st);
        } else {
          px = lerp(a.x, b.x, segT);
          py = lerp(a.y, b.y, segT);
        }
        /* Glow */
        const nodeColor = seg >= 5 ? C.em : (seg >= 3 ? C.am : C.q);
        const grd = ctx.createRadialGradient(px, py, 0, px, py, 20);
        grd.addColorStop(0, nodeColor + 'aa');
        grd.addColorStop(1, 'transparent');
        ctx.fillStyle = grd;
        ctx.fillRect(px - 20, py - 20, 40, 40);
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fillStyle = nodeColor;
        ctx.shadowColor = nodeColor;
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      animId2 = requestAnimationFrame(drawFrame);
    }

    const obs2 = new IntersectionObserver(entries => {
      entries.forEach(e => { e.isIntersecting ? drawFrame() : cancelAnimationFrame(animId2); });
    }, { threshold: 0.15 });
    obs2.observe(container);
  }

  /* ── 3. VM ROUTER ──────────────────────────────────────────────────────── */
  function renderVMRouter(container) {
    const tiers = [
      { n: 'T1', name: 'Native',        scope: 'Transfer · Stake · Unstake · Governance Vote', gas: 'No gas',           color: C.q  },
      { n: 'T2', name: 'Router',        scope: 'Intent parsing · Engine selection · Circuit breakers', gas: 'Validation only', color: C.ink, router: true },
      { n: 'T3', name: 'EVM (revm)',    scope: 'Ethereum-compatible Solidity contracts',         gas: 'Ethereum gas semantics', color: '#627eea' },
      { n: 'T4', name: 'WASM (Wasmer)', scope: 'WASM contracts · Cranelift backend',             gas: 'Configurable fuel metering', color: C.am },
      { n: 'T5', name: 'STARK',         scope: 'ZK execution · Public input verification',        gas: 'Fixed cost per verifier op', color: C.em },
      { n: 'T6', name: 'AI-Advised',    scope: 'Constraint validation · Advisory · Off-chain only', gas: 'Deterministic; no gas', color: C.vi },
      { n: 'T7', name: 'Cross-Chain',   scope: 'BLEEP Connect Tier 4 instant intent dispatch',   gas: 'Protocol fee in bps', color: '#ff8c42' },
    ];

    container.innerHTML = `
      <style>
        .vmr-wrap{display:grid;grid-template-columns:80px 1fr;gap:0;border:1px solid ${C.qb};border-radius:16px;overflow:hidden}
        .vmr-intent{background:${C.qg};border-right:1px solid ${C.qb};display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px 12px;gap:0}
        .vmr-intent-label{font-family:'DM Mono',monospace;font-size:8px;letter-spacing:.18em;text-transform:uppercase;color:${C.q};writing-mode:vertical-rl;transform:rotate(180deg)}
        .vmr-arrow-down{width:1px;height:24px;background:linear-gradient(to bottom,${C.q}88,${C.q}22);margin:8px 0}
        .vmr-tiers{display:flex;flex-direction:column}
        .vmr-tier{display:grid;grid-template-columns:56px 1fr auto;border-bottom:1px solid ${C.ink08};transition:background .2s;cursor:default}
        .vmr-tier:last-child{border-bottom:none}
        .vmr-tier:hover{background:rgba(255,255,255,.018)}
        .vmr-tier.router-tier{background:${C.qg};border-top:1px solid ${C.qb};border-bottom:1px solid ${C.qb}}
        .vmr-tier-n{font-family:'DM Mono',monospace;font-size:10px;font-weight:600;color:${C.ink20};display:flex;align-items:center;justify-content:center;border-right:1px solid ${C.ink08};padding:18px 0}
        .vmr-tier.router-tier .vmr-tier-n{color:${C.q}}
        .vmr-tier-body{padding:18px 20px}
        .vmr-tier-name{font-size:14px;font-weight:500;margin-bottom:3px}
        .vmr-tier-scope{font-size:11.5px;color:${C.ink45};line-height:1.5}
        .vmr-tier-gas{font-family:'DM Mono',monospace;font-size:9px;color:${C.ink20};padding:18px 20px;display:flex;align-items:center;border-left:1px solid ${C.ink08};white-space:nowrap}
        @media(max-width:700px){.vmr-tier{grid-template-columns:48px 1fr}.vmr-tier-gas{display:none}.vmr-wrap{grid-template-columns:40px 1fr}}
      </style>
      <div class="vmr-wrap">
        <div class="vmr-intent">
          <div class="vmr-arrow-down"></div>
          <div class="vmr-intent-label">Intent</div>
          <div class="vmr-arrow-down"></div>
        </div>
        <div class="vmr-tiers">
          ${tiers.map(t => `
            <div class="vmr-tier${t.router ? ' router-tier' : ''}">
              <div class="vmr-tier-n">${t.n}</div>
              <div class="vmr-tier-body">
                <div class="vmr-tier-name" style="color:${t.color}">${t.name}</div>
                <div class="vmr-tier-scope">${t.scope}</div>
              </div>
              <div class="vmr-tier-gas">${t.gas}</div>
            </div>
          `).join('')}
        </div>
      </div>`;
  }

  /* ── 4. BRIDGE ARCHITECTURE ────────────────────────────────────────────── */
  function renderBridgeArch(container) {
    const tiers = [
      { n: 4, name: 'Instant',   proto: 'Executor auction + escrow', lat: '200ms – 1s', sec: 'Economic: 30% bond slash on timeout', color: C.em,  status: 'Live (Sepolia)' },
      { n: 3, name: 'ZK Proof',  proto: 'SPHINCS+-bound STARK commitment', lat: '10 – 30s', sec: 'Cryptographic: PQ-secure, zero trusted operators', color: C.q,   status: 'Live (Sepolia)' },
      { n: 2, name: 'Full-Node', proto: 'Multi-client verification (≥3 nodes)', lat: 'Hours',    sec: '90% consensus across independent nodes', color: C.am,  status: 'Mainnet target' },
      { n: 1, name: 'Social',    proto: 'Stakeholder governance',    lat: '7 days',  sec: 'Full governance consensus',   color: C.vi,  status: 'Mainnet target' },
    ];
    const chains = ['ETH','BSC','SOL','COSMOS','DOT'];

    container.innerHTML = `
      <style>
        .bridge-diagram{display:flex;flex-direction:column;gap:3px;border:1px solid ${C.qb};border-radius:16px;overflow:hidden}
        .bridge-top{background:${C.qg};border-bottom:1px solid ${C.qb};padding:22px 32px;display:flex;align-items:center;justify-content:space-between}
        .bridge-top-label{font-family:'Bebas Neue',sans-serif;font-size:22px;color:${C.q};letter-spacing:.06em}
        .bridge-top-badges{display:flex;gap:8px;flex-wrap:wrap}
        .bridge-chain-badge{font-family:'DM Mono',monospace;font-size:9px;padding:4px 10px;border-radius:4px;background:${C.qg};border:1px solid ${C.qb};color:${C.q}}
        .bridge-tiers-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;background:${C.ink08}}
        .bridge-tier-card{background:${C.depth};padding:28px 24px;position:relative;overflow:hidden}
        .bridge-tier-card::before{content:'';position:absolute;top:0;left:0;right:0;height:2px}
        .bridge-tier-n{font-family:'Bebas Neue',sans-serif;font-size:36px;line-height:1;margin-bottom:4px}
        .bridge-tier-name{font-size:14px;font-weight:500;margin-bottom:10px}
        .bridge-tier-proto{font-size:12px;color:${C.ink45};line-height:1.5;margin-bottom:12px}
        .bridge-tier-lat{font-family:'DM Mono',monospace;font-size:10px;color:${C.ink20};margin-bottom:6px}
        .bridge-tier-sec{font-size:11px;color:${C.ink20};line-height:1.4;margin-bottom:12px}
        .bridge-tier-badge{display:inline-flex;align-items:center;gap:6px;font-family:'DM Mono',monospace;font-size:8.5px;letter-spacing:.1em;padding:3px 10px;border-radius:4px}
        .bridge-bottom{background:${C.panel};border-top:1px solid ${C.qb};padding:20px 32px;display:flex;align-items:center;gap:12px}
        .bridge-bottom-label{font-family:'DM Mono',monospace;font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:${C.ink20}}
        @media(max-width:900px){.bridge-tiers-grid{grid-template-columns:1fr 1fr}}
        @media(max-width:600px){.bridge-tiers-grid{grid-template-columns:1fr}}
      </style>
      <div class="bridge-diagram">
        <div class="bridge-top">
          <div>
            <div class="bridge-top-label">BLEEP Chain</div>
            <div style="font-family:'DM Mono',monospace;font-size:9px;color:${C.ink20};letter-spacing:.1em;margin-top:2px">SPHINCS+-SHAKE-256f-simple · Kyber-1024 · Winterfell STARK</div>
          </div>
          <div style="font-family:'DM Mono',monospace;font-size:9px;color:${C.em};letter-spacing:.08em;display:flex;align-items:center;gap:6px">
            <div style="width:6px;height:6px;border-radius:50%;background:${C.em};box-shadow:0 0 6px ${C.em};animation:arch-pulse 1.8s infinite"></div>
            29 crates · acyclic dependency graph
          </div>
        </div>
        <div class="bridge-tiers-grid">
          ${tiers.map(t => {
            const live = t.status.includes('Live');
            const sbadge = live
              ? `background:rgba(0,255,157,.08);border:1px solid rgba(0,255,157,.25);color:${C.em}`
              : `background:rgba(255,184,0,.05);border:1px solid rgba(255,184,0,.15);color:${C.am}`;
            return `
              <div class="bridge-tier-card">
                <div style="position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,${t.color}88,transparent)"></div>
                <div class="bridge-tier-n" style="color:${t.color}">${t.n}</div>
                <div class="bridge-tier-name" style="color:${t.color}">${t.name}</div>
                <div class="bridge-tier-proto">${t.proto}</div>
                <div class="bridge-tier-lat">Latency: ${t.lat}</div>
                <div class="bridge-tier-sec">${t.sec}</div>
                <div class="bridge-tier-badge" style="${sbadge}">
                  ${live ? '● ' : '○ '}${t.status}
                </div>
              </div>`;
          }).join('')}
        </div>
        <div class="bridge-bottom">
          <div class="bridge-bottom-label">External Chains</div>
          ${chains.map(c => `<div class="bridge-chain-badge">${c}</div>`).join('')}
          <div style="font-family:'DM Mono',monospace;font-size:9px;color:${C.ink20};margin-left:auto">+ via governance vote</div>
        </div>
      </div>`;
  }

  /* ── 5. CONSENSUS FLOW ─────────────────────────────────────────────────── */
  function renderConsensusFlow(container) {
    const phases = [
      { phase: 'PRODUCE', color: C.q,  steps: ['Stake-prop. proposer selection','Select ≤4,096 txs (fee-desc.)','Compute SMT Root (SHA3-256)','SPHINCS+ block sign (49,856B)'] },
      { phase: 'PROVE',   color: C.em, steps: ['Winterfell STARK prover','BlockValidityAir · 48 columns','~850ms avg · p99 ~1,200ms','Proof deterministic byte-identical'], highlight: true },
      { phase: 'VERIFY',  color: C.am, steps: ['Broadcast via P2P gossip (fanout=8)','Validators: SPHINCS+ sig check','Validators: STARK verify (~12ms)','SMT root transition check'] },
      { phase: 'FINALISE',color: C.em, steps: ['BFT prevote (SPHINCS+-signed)','BFT precommit (>6,667 bps stake)','StateDiff committed atomically','Irreversible — no reorg possible'], final: true },
    ];

    container.innerHTML = `
      <style>
        .cons-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;border:1px solid ${C.qb};border-radius:16px;overflow:hidden}
        .cons-phase{padding:32px 24px;background:${C.depth};position:relative;overflow:hidden}
        .cons-phase.highlight-phase{background:rgba(0,255,157,.03)}
        .cons-phase.final-phase{background:rgba(0,255,157,.05)}
        .cons-phase::before{content:'';position:absolute;top:0;left:0;right:0;height:2px}
        .cons-phase-label{font-family:'DM Mono',monospace;font-size:8px;letter-spacing:.2em;text-transform:uppercase;margin-bottom:16px;opacity:.6}
        .cons-phase-name{font-family:'Bebas Neue',sans-serif;font-size:26px;letter-spacing:.04em;margin-bottom:20px;line-height:1}
        .cons-step{display:flex;gap:10px;margin-bottom:10px;font-size:12px;color:${C.ink45};line-height:1.5;align-items:flex-start}
        .cons-step-dot{width:5px;height:5px;border-radius:50%;flex-shrink:0;margin-top:5px}
        .cons-slot{background:rgba(0,229,255,.04);border:1px solid ${C.qb};border-radius:8px;padding:8px 12px;margin-top:16px;font-family:'DM Mono',monospace;font-size:9px;color:${C.q};letter-spacing:.06em}
        @media(max-width:900px){.cons-grid{grid-template-columns:1fr 1fr}}
        @media(max-width:600px){.cons-grid{grid-template-columns:1fr}}
      </style>
      <div class="cons-grid">
        ${phases.map((p, i) => `
          <div class="cons-phase${p.highlight ? ' highlight-phase' : ''}${p.final ? ' final-phase' : ''}">
            <div style="position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,${p.color}88,transparent)"></div>
            <div class="cons-phase-label">Phase ${i + 1}</div>
            <div class="cons-phase-name" style="color:${p.color}">${p.phase}</div>
            ${p.steps.map(s => `
              <div class="cons-step">
                <div class="cons-step-dot" style="background:${p.color};box-shadow:0 0 4px ${p.color}"></div>
                <span>${s}</span>
              </div>`).join('')}
            ${p.highlight ? `<div class="cons-slot">Slot budget: 3,000 ms · avg margin: 2,150 ms</div>` : ''}
            ${p.final ? `<div class="cons-slot" style="color:${C.em};border-color:rgba(0,255,157,.25)">f &lt; S/3 → BFT safety unconditional</div>` : ''}
          </div>
        `).join('')}
      </div>`;
  }

  /* ── 6. PQ BOUNDARY VISUAL ─────────────────────────────────────────────── */
  function renderPQBoundary(container) {
    const secured = [
      { icon: '✍', name: 'Transaction Signing', detail: 'SPHINCS+-SHAKE-256f-simple · FIPS 205 · SL5 · 49,856-byte sig' },
      { icon: '📦', name: 'Block Signing',       detail: 'SPHINCS+ block signature required pre-broadcast alongside STARK proof' },
      { icon: '📡', name: 'P2P Authentication', detail: 'All inter-node messages SPHINCS+-signed; unsigned dropped' },
      { icon: '🔑', name: 'Key Encapsulation',  detail: 'Kyber-1024 · FIPS 203 · SL5 · all validator binding + peer channels' },
      { icon: '🔍', name: 'Block Validity Proofs', detail: 'Winterfell STARK (FRI) · transparent · no trusted setup · ~12ms verify' },
      { icon: '⛓', name: 'Cross-Chain Bridge', detail: 'SPHINCS+-bound STARK proof transcripts · GlobalNullifierSet' },
      { icon: '🗄', name: 'Audit Log',           detail: 'SHA3-256 Merkle-chained · RocksDB sync=true · restart-persistent' },
    ];
    const absent = [
      { name: 'RSA',       reason: 'Integer factorisation — broken by Shor\'s' },
      { name: 'ECDSA',     reason: 'Elliptic curve discrete log — broken by Shor\'s' },
      { name: 'x25519/ECDH', reason: 'Elliptic curve Diffie-Hellman — broken by Shor\'s' },
      { name: 'BLS Signatures', reason: 'Pairing-based, ECC-dependent — broken by Shor\'s' },
      { name: 'Groth16 / PLONK', reason: 'Pairing-based ZK proofs — trusted setup required' },
      { name: 'Trusted SRS', reason: 'Structured reference string — not required anywhere in BLEEP' },
    ];

    container.innerHTML = `
      <style>
        .pqb-grid{display:grid;grid-template-columns:1fr 1fr;gap:3px;border:1px solid ${C.qb};border-radius:16px;overflow:hidden}
        .pqb-panel{padding:40px}
        .pqb-secured{background:rgba(0,255,157,.03)}
        .pqb-absent{background:rgba(255,51,85,.02)}
        .pqb-header{font-family:'DM Mono',monospace;font-size:9px;letter-spacing:.2em;text-transform:uppercase;padding:6px 14px;border-radius:6px;display:inline-block;margin-bottom:24px}
        .pqb-sec-header{color:${C.em};background:rgba(0,255,157,.08);border:1px solid rgba(0,255,157,.2)}
        .pqb-abs-header{color:${C.cr};background:rgba(255,51,85,.08);border:1px solid rgba(255,51,85,.2)}
        .pqb-item{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid ${C.ink08};align-items:flex-start}
        .pqb-item:last-child{border-bottom:none}
        .pqb-icon{font-size:16px;flex-shrink:0;margin-top:1px}
        .pqb-item-name{font-size:13px;font-weight:500;margin-bottom:3px}
        .pqb-item-detail{font-size:11.5px;color:${C.ink20};line-height:1.5}
        .pqb-abs-name{text-decoration:line-through;color:${C.ink20}}
        .pqb-abs-reason{font-size:11px;color:rgba(255,51,85,.55);margin-top:3px}
        .pqb-cross{color:${C.cr};font-size:14px;flex-shrink:0;margin-top:2px}
        @media(max-width:768px){.pqb-grid{grid-template-columns:1fr}.pqb-panel{padding:28px 24px}}
      </style>
      <div class="pqb-grid">
        <div class="pqb-panel pqb-secured">
          <div class="pqb-header pqb-sec-header">✓ Secured · Post-Quantum</div>
          ${secured.map(s => `
            <div class="pqb-item">
              <div class="pqb-icon">${s.icon}</div>
              <div>
                <div class="pqb-item-name" style="color:${C.em}">${s.name}</div>
                <div class="pqb-item-detail">${s.detail}</div>
              </div>
            </div>`).join('')}
        </div>
        <div class="pqb-panel pqb-absent" style="border-left:1px solid ${C.qb}">
          <div class="pqb-header pqb-abs-header">✗ Absent · Not Present</div>
          ${absent.map(a => `
            <div class="pqb-item">
              <div class="pqb-cross">✗</div>
              <div>
                <div class="pqb-item-name pqb-abs-name">${a.name}</div>
                <div class="pqb-abs-reason">${a.reason}</div>
              </div>
            </div>`).join('')}
        </div>
      </div>`;
  }

  /* ── INIT ──────────────────────────────────────────────────────────────── */
  const registry = {
    'arch-stack':       renderArchStack,
    'stark-pipeline':   renderStarkPipeline,
    'vm-router':        renderVMRouter,
    'bridge-arch':      renderBridgeArch,
    'consensus-flow':   renderConsensusFlow,
    'pq-boundary':      renderPQBoundary,
  };

  function init() {
    document.querySelectorAll('[data-diagram]').forEach(el => {
      const type = el.dataset.diagram;
      if (registry[type]) registry[type](el);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
