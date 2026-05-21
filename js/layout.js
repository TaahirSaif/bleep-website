/* ═══════════════════════════════════════════════════
   BLEEP — SHARED LAYOUT COMPONENTS
═══════════════════════════════════════════════════ */

const BLEEP_NAV = `
<div class="cursor" id="cursor"></div>
<div class="cursor-ring" id="cursor-ring"></div>
<canvas id="qc"></canvas>

<nav>
  <a href="index.html" class="nav-logo">
    <svg class="nav-logo-icon" viewBox="0 0 34 34" fill="none">
      <polygon points="17,1 33,9 33,25 17,33 1,25 1,9"
        fill="none" stroke="#00d4ff" stroke-width="1.4" opacity=".65"/>
      <polygon points="17,7 27,12.5 27,21.5 17,27 7,21.5 7,12.5"
        fill="none" stroke="#00d4ff" stroke-width=".9" opacity=".35"/>
      <circle cx="17" cy="17" r="3.5" fill="#00d4ff"/>
      <line x1="17" y1="1"  x2="17" y2="7"   stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
      <line x1="17" y1="27" x2="17" y2="33"  stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
      <line x1="33" y1="9"  x2="27" y2="12.5" stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
      <line x1="1"  y1="9"  x2="7"  y2="12.5" stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
      <line x1="33" y1="25" x2="27" y2="21.5" stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
      <line x1="1"  y1="25" x2="7"  y2="21.5" stroke="#00d4ff" stroke-width=".9" opacity=".4"/>
    </svg>
    <span class="nav-logo-text">BLEEP<span>.</span></span>
  </a>

  <ul class="nav-links">
    <li><a href="index.html">Home</a></li>
    <li><a href="technology.html">Technology</a></li>
    <li><a href="superapp.html">Super App</a></li>
    <li><a href="bridge.html">Bridge</a></li>
    <li><a href="ecosystem.html">Ecosystem</a></li>
    <li><a href="developers.html">Developers</a></li>
    <li><a href="team.html">Team</a></li>
    <li><a href="blog.html">Blog</a></li>
  </ul>

  <div class="nav-right">
    <div class="nav-pill">TESTNET LIVE</div>
    <a href="https://drive.google.com/file/d/1Uu4pGVgU3CxtcZViEPpWF8UKeBt1I5tb/view"
       target="_blank" class="nav-wp">Whitepaper</a>
  </div>

  <button class="nav-hamburger" aria-label="Menu">
    <span></span><span></span><span></span>
  </button>
</nav>

<div class="mobile-menu">
  <a href="index.html">Home</a>
  <a href="technology.html">Technology</a>
  <a href="superapp.html">Super App</a>
  <a href="bridge.html">Bridge</a>
  <a href="ecosystem.html">Ecosystem</a>
  <a href="developers.html">Developers</a>
  <a href="team.html">Team</a>
  <a href="blog.html">Blog</a>
  <a href="https://drive.google.com/file/d/1Uu4pGVgU3CxtcZViEPpWF8UKeBt1I5tb/view" target="_blank">Whitepaper ↗</a>
</div>
`;

const BLEEP_FOOTER = `
<footer>
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="index.html" class="nav-logo">
          <svg class="nav-logo-icon" viewBox="0 0 34 34" fill="none">
            <polygon points="17,1 33,9 33,25 17,33 1,25 1,9"
              fill="none" stroke="#00d4ff" stroke-width="1.4" opacity=".65"/>
            <circle cx="17" cy="17" r="3.5" fill="#00d4ff"/>
          </svg>
          <span class="nav-logo-text">BLEEP<span>.</span></span>
        </a>
        <p>A Post-Quantum Cryptographic Foundation for Secure Decentralized Execution. SPHINCS+ · Kyber-1024 · Winterfell STARK · FIPS 203 · FIPS 205.</p>
      </div>
      <div class="footer-col">
        <h5>Protocol</h5>
        <ul>
          <li><a href="https://drive.google.com/file/d/1Uu4pGVgU3CxtcZViEPpWF8UKeBt1I5tb/view" target="_blank">Whitepaper</a></li>
          <li><a href="technology.html">Architecture</a></li>
          <li><a href="bridge.html">BLEEP Connect</a></li>
          <li><a href="ecosystem.html">Tokenomics</a></li>
          <li><a href="technology.html#audit">Security Audit</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h5>Product</h5>
        <ul>
          <li><a href="superapp.html">Super App</a></li>
          <li><a href="superapp.html#modules">6 Modules</a></li>
          <li><a href="superapp.html#segments">User Segments</a></li>
          <li><a href="superapp.html#roadmap">Roadmap</a></li>
          <li><a href="developers.html">Developers</a></li>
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
      <div class="footer-copy">© 2026 BLEEP Project · Apache 2.0 Licence · Protocol Version 4 · Pre-Testnet</div>
      <div class="footer-badges">
        <span class="badge badge-cyan">FIPS 203 · FIPS 205</span>
        <span class="badge badge-gold">SECURITY LEVEL 5</span>
        <span class="badge badge-green">AUDIT COMPLETE</span>
        <span class="badge badge-cyan">99.4% RUST</span>
      </div>
    </div>
  </div>
</footer>
`;

// Auto-inject layout
document.addEventListener('DOMContentLoaded', () => {
  const navTarget = document.getElementById('nav-inject');
  if(navTarget) navTarget.innerHTML = BLEEP_NAV;
  const footTarget = document.getElementById('footer-inject');
  if(footTarget) footTarget.innerHTML = BLEEP_FOOTER;
});
