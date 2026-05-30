/* ═══════════════════════════════════════════════════
   BLEEP v2 — GLOBAL JAVASCRIPT
═══════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {

  /* ─── CURSOR ─────────────────────────────────── */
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
    const hoverEls = 'a, button, .card, .btn, [data-hover]';
    document.addEventListener('mouseover', e => {
      if (e.target.closest(hoverEls)) {
        dot.classList.add('active'); ring.classList.add('active');
      }
    });
    document.addEventListener('mouseout', e => {
      if (e.target.closest(hoverEls)) {
        dot.classList.remove('active'); ring.classList.remove('active');
      }
    });
  }

  /* ─── QUANTUM CANVAS ─────────────────────────── */
  const canvas = document.getElementById('qc');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let W, H;
    const NODES = 55;
    const nodes = [];

    function resize() {
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize, { passive: true });

    // Cluster nodes in upper-left and right quadrants for asymmetry
    for (let i = 0; i < NODES; i++) {
      const side = Math.random() > .45;
      nodes.push({
        x:  side ? (Math.random() * .55 * 1920) : (Math.random() * .45 * 1920 + .55 * 1920),
        y:  Math.random() * 1080,
        vx: (Math.random() - .5) * .22,
        vy: (Math.random() - .5) * .22,
        r:  Math.random() * 1.3 + .3,
        a:  Math.random() * .4 + .05,
        phase: Math.random() * Math.PI * 2,
        // some nodes are amber
        color: Math.random() > .85 ? 'amber' : 'cyan',
      });
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      nodes.forEach(n => {
        n.x += n.vx; n.y += n.vy; n.phase += .015;
        if (n.x < 0 || n.x > W) n.vx *= -1;
        if (n.y < 0 || n.y > H) n.vy *= -1;
        const alpha = n.a * (.6 + .4 * Math.sin(n.phase));
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        if (n.color === 'amber') {
          ctx.fillStyle = `rgba(255,184,0,${alpha})`;
        } else {
          ctx.fillStyle = `rgba(0,229,255,${alpha})`;
        }
        ctx.fill();
      });

      // Connections
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const d  = Math.sqrt(dx * dx + dy * dy);
          if (d < 120) {
            const alpha = (1 - d / 120) * .09;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.strokeStyle = `rgba(0,229,255,${alpha})`;
            ctx.lineWidth = .5;
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(draw);
    }
    draw();
  }

  /* ─── SCROLL REVEAL ──────────────────────────── */
  const revealObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        revealObs.unobserve(e.target);
      }
    });
  }, { threshold: .06, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach(el => revealObs.observe(el));

  /* ─── COUNTER ANIMATION ──────────────────────── */
  function animCount(el, target, duration = 1800, fmt = v => v.toLocaleString()) {
    let start = null;
    function step(ts) {
      if (!start) start = ts;
      const p = Math.min((ts - start) / duration, 1);
      const ease = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(Math.floor(ease * target));
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = fmt(target);
    }
    requestAnimationFrame(step);
  }
  window.animCount = animCount;

  const counterObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        const el = e.target;
        const target = parseInt(el.dataset.count);
        if (!isNaN(target)) animCount(el, target);
        counterObs.unobserve(el);
      }
    });
  }, { threshold: .3 });
  document.querySelectorAll('[data-count]').forEach(el => counterObs.observe(el));

  /* ─── BLOCK HEIGHT TICKER ────────────────────── */
  const blockEls = document.querySelectorAll('[data-block]');
  if (blockEls.length) {
    let h = 21440 + Math.floor(Math.random() * 500);
    blockEls.forEach(el => el.textContent = h.toLocaleString());
    setInterval(() => {
      if (Math.random() > .55) {
        h++;
        blockEls.forEach(el => el.textContent = h.toLocaleString());
      }
    }, 3000);
  }

  /* ─── ARCHIVE COUNTER ────────────────────────── */
  const archiveEl = document.getElementById('archive-count');
  if (archiveEl) {
    // Start from a realistic base representing ongoing archival activity
    let n = Math.floor(Date.now() / 1000 % 10000);
    setInterval(() => {
      n += Math.floor(Math.random() * 9 + 4);
      archiveEl.textContent = n.toLocaleString();
    }, 160);
  }

  /* ─── BAR FILL ANIMATION ─────────────────────── */
  const barObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.querySelectorAll('.bar-fill').forEach(b => {
          b.style.width = b.dataset.w + '%';
        });
        barObs.unobserve(e.target);
      }
    });
  }, { threshold: .2 });
  document.querySelectorAll('.bar-group').forEach(el => barObs.observe(el));

  /* ─── SMOOTH SCROLL ──────────────────────────── */
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const t = document.querySelector(a.getAttribute('href'));
      if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
  });

});
