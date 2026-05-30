/* ═══════════════════════════════════════════════════
   BLEEP v3 — GLOBAL JAVASCRIPT
   Quantum Trust Network · Protocol Version 5
═══════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {

  /* ─── CUSTOM CURSOR ────────────────────────────── */
  const dot  = document.getElementById('cursor-dot');
  const ring = document.getElementById('cursor-ring');
  if (dot && ring) {
    let mx = 0, my = 0, rx = 0, ry = 0;
    document.addEventListener('mousemove', e => { mx = e.clientX; my = e.clientY; });
    (function tick() {
      rx += (mx - rx) * .12; ry += (my - ry) * .12;
      dot.style.left  = mx + 'px'; dot.style.top  = my + 'px';
      ring.style.left = rx + 'px'; ring.style.top = ry + 'px';
      requestAnimationFrame(tick);
    })();
    const hoverEls = 'a, button, .card, .btn, [data-hover], .pillar-card, .tier-card, .crate-chip, .adv-row, .stack-row, .metric-card, .proof-row';
    document.addEventListener('mouseover', e => {
      if (e.target.closest(hoverEls)) { dot.classList.add('active'); ring.classList.add('active'); }
    });
    document.addEventListener('mouseout', e => {
      if (e.target.closest(hoverEls)) { dot.classList.remove('active'); ring.classList.remove('active'); }
    });
  }

  /* ─── QUANTUM CANVAS ───────────────────────────── */
  const canvas = document.getElementById('qc');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let W, H;
    const NODES = 60;
    const nodes = [];

    function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
    resize();
    window.addEventListener('resize', resize, { passive: true });

    for (let i = 0; i < NODES; i++) {
      const side = Math.random() > .45;
      nodes.push({
        x: side ? Math.random() * .55 * 1920 : Math.random() * .45 * 1920 + .55 * 1920,
        y: Math.random() * 1080,
        vx: (Math.random() - .5) * .2, vy: (Math.random() - .5) * .2,
        r: Math.random() * 1.4 + .3,
        a: Math.random() * .35 + .05,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() > .88 ? 'amber' : Math.random() > .92 ? 'emerald' : 'cyan',
      });
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const LINK = 180;
      nodes.forEach(n => {
        n.x += n.vx; n.y += n.vy; n.phase += .013;
        if (n.x < 0 || n.x > W) n.vx *= -1;
        if (n.y < 0 || n.y > H) n.vy *= -1;
        const alpha = n.a * (.55 + .45 * Math.sin(n.phase));
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        if (n.color === 'amber')   ctx.fillStyle = `rgba(255,184,0,${alpha})`;
        else if (n.color === 'emerald') ctx.fillStyle = `rgba(0,255,157,${alpha * .7})`;
        else                       ctx.fillStyle = `rgba(0,229,255,${alpha})`;
        ctx.fill();
      });
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK) {
            const alpha = (.08 * (1 - d / LINK));
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(0,229,255,${alpha})`; ctx.lineWidth = .5; ctx.stroke();
          }
        }
      }
      requestAnimationFrame(draw);
    }
    draw();
  }

  /* ─── SCROLL REVEAL ────────────────────────────── */
  const revealEls = document.querySelectorAll('.reveal');
  if (revealEls.length) {
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); } });
    }, { threshold: .1, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(el => obs.observe(el));
  }

  /* ─── COUNT-UP NUMBERS ─────────────────────────── */
  document.querySelectorAll('[data-count]').forEach(el => {
    const target = parseInt(el.dataset.count), dur = 1400;
    let started = false, startTs = null;
    const obs = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting || started) return;
      started = true; obs.disconnect();
      function step(ts) {
        if (!startTs) startTs = ts;
        const p = Math.min((ts - startTs) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(ease * target);
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }, { threshold: .3 });
    obs.observe(el);
  });

  /* ─── PROOF STREAM LIVE FEED ───────────────────── */
  const streamBody = document.getElementById('proof-stream-body');
  if (streamBody) {
    let blockNum = 1847 + Math.floor(Math.random() * 200);
    const hashes = [
      'a3f7b219d4e8c1f0...b5c6d7e9',
      'f0e1c2b3a4957681...2a9b0c3d',
      '8c7d6e5f4a3b2c1d...9e8f7a6b',
      '12ab34cd56ef7890...abcdef12',
      'd4e5f6a7b8c9d0e1...f2a3b4c5',
      '9f8e7d6c5b4a3921...0d1e2f3a',
    ];
    let hi = 0;

    function formatMs(base) {
      return (base + Math.floor(Math.random() * 120 - 60)) + 'ms';
    }

    function addRow() {
      blockNum++;
      const row = document.createElement('div');
      row.className = 'proof-row new';
      row.innerHTML = `
        <div class="proof-cell block-num">#${blockNum.toLocaleString()}</div>
        <div class="proof-cell proof-hash">${hashes[hi++ % hashes.length]}</div>
        <div class="proof-cell proof-ms">${formatMs(847)}</div>
        <div class="proof-cell proof-status">Verified</div>
      `;
      streamBody.insertBefore(row, streamBody.firstChild);
      if (streamBody.children.length > 6) streamBody.removeChild(streamBody.lastChild);
    }

    // seed rows
    for (let i = 0; i < 5; i++) addRow();
    setInterval(addRow, 3000 + Math.random() * 800);
  }

  /* ─── ARCHIVE COUNTER ──────────────────────────── */
  const archiveEl = document.getElementById('archive-count');
  if (archiveEl) {
    const start = Date.now();
    const TPS = 185;
    function tick() { archiveEl.textContent = Math.floor((Date.now() - start) / 1000 * TPS).toLocaleString(); requestAnimationFrame(tick); }
    tick();
  }

  /* ─── STARK BENCH COUNTER ──────────────────────── */
  const proofsEl = document.getElementById('proofs-total');
  if (proofsEl) {
    let count = 1847 + Math.floor(Math.random() * 300);
    proofsEl.textContent = count.toLocaleString();
    setInterval(() => { count++; proofsEl.textContent = count.toLocaleString(); }, 3000);
  }

});
