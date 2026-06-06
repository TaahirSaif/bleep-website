/* ═══════════════════════════════════════════════════
   BLEEP v2 — SHARED LAYOUT  (updated with Haven App)
═══════════════════════════════════════════════════ */

const NAV_HTML = `
<div id="cursor-dot"></div>
<div id="cursor-ring"></div>
<canvas id="qc"></canvas>

<nav id="main-nav">
  <a href="index.html" class="nav-logo">
    <img src="assets/bleep_logo.jpeg" alt="BLEEP" class="nav-logo-img" />
    <span class="nav-logo-wordmark">BLEEP<em>.</em></span>
  </a>

  <ul class="nav-links">
    <li><a href="index.html">Home</a></li>
    <li><a href="technology.html">Technology</a></li>
    <li><a href="bridge.html">Bridge</a></li>
    <li><a href="ecosystem.html">Ecosystem</a></li>
    <li><a href="developers.html">Developers</a></li>
    <li><a href="https://github.com/BleepEcosystem/BLEEP-v1/blob/main/RESEARCH.md" target="_blank" style="color:var(--amber)">Research ↗</a></li>
    <li><a href="team.html">Team</a></li>
    <li><a href="blog.html">Blog</a></li>
  </ul>

  <div class="nav-right">
    <div class="nav-status">
      <span class="nav-status-dot"></span>
      Pre-Testnet
    </div>
    <a href="superapp.html" class="btn-nav" style="background:linear-gradient(135deg,#00e5ff,#00b8d9);">
      Haven App
    </a>
    <a href="whitepaper.pdf"
       target="_blank" class="btn-nav" style="background:transparent;color:#00e5ff;border:1px solid rgba(0,229,255,0.3);">
      Whitepaper
    </a>
  </div>

  <button class="nav-hamburger" aria-label="Menu">
    <span></span><span></span><span></span>
  </button>
</nav>

<div class="mobile-menu">
  <a href="index.html">Home</a>
  <a href="technology.html">Technology</a>
  <a href="bridge.html">Bridge</a>
  <a href="ecosystem.html">Ecosystem</a>
  <a href="developers.html">Developers</a>
  <a href="https://github.com/BleepEcosystem/BLEEP-v1/blob/main/RESEARCH.md" target="_blank">Research ↗</a>
  <a href="team.html">Team</a>
  <a href="blog.html">Blog</a>
  <a href="superapp.html" style="color:#00e5ff;font-weight:500;">Haven App</a>
  <a href="whitepaper.pdf" target="_blank">Whitepaper ↗</a>
</div>
`;

const FOOTER_HTML = `
<footer>
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <a href="index.html" class="nav-logo">
          <img src="assets/bleep_logo.jpeg" alt="BLEEP" class="nav-logo-img"/>
          <span class="nav-logo-wordmark">BLEEP<em>.</em></span>
        </a>
        <p class="footer-brand-desc">
          A distributed execution environment investigating STARK-based block validity proofs and NIST-finalized post-quantum cryptography from genesis. Every block proven before broadcast. No migration required — by design.
          SPHINCS+ · Kyber-1024 · Winterfell STARK · FIPS 203 · FIPS 205.
        </p>
        <div class="flex gap-3 mt-6" style="flex-wrap:wrap">
          <span class="badge badge-q">FIPS 203 · 205</span>
          <span class="badge badge-am">Security Level 5</span>
          <span class="badge badge-em">Internal Audit Done</span>
        </div>
        <div style="margin-top:20px">
          <a href="superapp.html"
             style="display:inline-flex;align-items:center;gap:8px;background:transparent;color:#00e5ff;
                    border:1px solid rgba(0,229,255,0.3);padding:11px 22px;border-radius:8px;
                    font-family:inherit;font-size:10px;
                    font-weight:500;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;
                    transition:all .2s;">
            Haven App · Coming Soon
          </a>
        </div>
      </div>
      <div class="footer-col">
        <h5>Protocol</h5>
        <ul>
          <li><a href="whitepaper.pdf" target="_blank">Whitepaper</a></li>
          <li><a href="technology.html">Architecture</a></li>
          <li><a href="bridge.html">BLEEP Connect</a></li>
          <li><a href="ecosystem.html">Tokenomics</a></li>
          <li><a href="technology.html#audit">Security Audit</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h5>Product</h5>
        <ul>
          <li><a href="superapp.html">Haven App · Coming Soon</a></li>
          <li><a href="superapp.html">About Haven</a></li>
          <li><a href="superapp.html#modules">6 Modules</a></li>
          <li><a href="superapp.html#roadmap">Roadmap</a></li>
          <li><a href="developers.html">Developers</a></li>
          <li><a href="blog.html">Blog</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h5>Community</h5>
        <ul>
          <li><a href="https://discord.gg/bleepecosystem" target="_blank">Discord</a></li>
          <li><a href="https://t.me/bleepecosystem" target="_blank">Telegram</a></li>
          <li><a href="https://x.com/bleepecosystem" target="_blank">Twitter / X</a></li>
          <li><a href="https://mirror.xyz/bleepecosystem" target="_blank">Mirror</a></li>
          <li><a href="https://github.com/BleepEcosystem/BLEEP-v1" target="_blank">GitHub</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <div class="footer-copy">© 2026 BLEEP Project · Apache 2.0 · Protocol Version 5 · Quantum Trust Network</div>
      <div class="footer-badges">
        <span class="badge badge-q">99.4% Rust</span>
        <span class="badge badge-em">Pre-Testnet Active</span>
        <span class="badge badge-q">Haven: Coming Soon</span>
      </div>
    </div>
  </div>
</footer>
`;

document.addEventListener('DOMContentLoaded', () => {
  // Inject layout
  const navTarget = document.getElementById('nav-inject');
  if (navTarget) navTarget.innerHTML = NAV_HTML;
  const ftTarget = document.getElementById('footer-inject');
  if (ftTarget) ftTarget.innerHTML = FOOTER_HTML;

  // Active nav highlight
  setTimeout(() => {
    const path = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-links a, .mobile-menu a').forEach(a => {
      const href = a.getAttribute('href');
      if (href === path || (path === '' && href === 'index.html')) {
        a.classList.add('active');
      }
    });
  }, 10);

  // Nav scroll shadow
  const mainNav = document.getElementById('main-nav');
  if (mainNav) {
    window.addEventListener('scroll', () => {
      mainNav.classList.toggle('scrolled', window.scrollY > 40);
    }, { passive: true });
  }

  // Mobile menu toggle
  setTimeout(() => {
    const ham = document.querySelector('.nav-hamburger');
    const mob = document.querySelector('.mobile-menu');
    if (ham && mob) {
      ham.addEventListener('click', () => mob.classList.toggle('open'));
    }
  }, 20);
});
