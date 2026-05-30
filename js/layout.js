/* ═══════════════════════════════════════════════════
   BLEEP v3 — LAYOUT INJECTION
   Nav + Footer rendered once, injected everywhere
═══════════════════════════════════════════════════ */

(function () {
  const path = window.location.pathname.split('/').pop() || 'index.html';

  const NAV_LINKS = [
    { href: 'technology.html',  label: 'Technology' },
    { href: 'developers.html',  label: 'Developers' },
    { href: 'bridge.html',      label: 'Bridge' },
    { href: 'ecosystem.html',   label: 'Ecosystem' },
    { href: 'team.html',        label: 'Team' },
    { href: 'blog.html',        label: 'Research' },
  ];

  /* ── NAV ─────────────────────────────────────────── */
  const navLinksHTML = NAV_LINKS.map(l =>
    `<li><a href="${l.href}" class="${path === l.href ? 'active' : ''}">${l.label}</a></li>`
  ).join('');

  const navEl = document.getElementById('nav-inject');
  if (navEl) {
    navEl.innerHTML = `
      <div id="cursor-dot"></div>
      <div id="cursor-ring"></div>
      <canvas id="qc"></canvas>

      <nav id="main-nav">
        <a href="index.html" class="nav-logo">
          <img src="assets/bleep_logo.jpeg" alt="BLEEP" class="nav-logo-img"/>
          <span class="nav-logo-wordmark"><em>BLEEP</em></span>
        </a>

        <ul class="nav-links">${navLinksHTML}</ul>

        <div class="nav-right">
          <div class="nav-status">
            <span class="nav-status-dot"></span>
            Protocol v5 · Pre-Testnet
          </div>
          <a href="https://github.com/BleepEcosystem/BLEEP-v1"
             target="_blank"
             class="btn-nav btn-outline"
             style="font-family:var(--f-mono);font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;padding:9px 18px;border-radius:8px;border:1px solid var(--q-border2);color:var(--q);transition:all .2s;text-decoration:none;cursor:none">
            GitHub →
          </a>
          <button class="nav-hamburger" id="hamburger" aria-label="Menu">
            <span></span><span></span><span></span>
          </button>
        </div>
      </nav>

      <div class="mobile-menu" id="mobile-menu">
        ${NAV_LINKS.map(l =>
          `<a href="${l.href}" class="${path === l.href ? 'active' : ''}">${l.label}</a>`
        ).join('')}
        <a href="https://github.com/BleepEcosystem/BLEEP-v1" target="_blank" style="color:var(--q)">GitHub Repository →</a>
        <a href="https://discord.gg/bleepecosystem" target="_blank">Discord Community</a>
        <a href="https://drive.google.com/file/d/1Uu4pGVgU3CxtcZViEPpWF8UKeBt1I5tb/view" target="_blank">Read Whitepaper</a>
      </div>
    `;

    /* scroll effect */
    window.addEventListener('scroll', () => {
      document.getElementById('main-nav')
        ?.classList.toggle('scrolled', window.scrollY > 40);
    }, { passive: true });

    /* hamburger */
    document.getElementById('hamburger')?.addEventListener('click', () => {
      document.getElementById('mobile-menu')?.classList.toggle('open');
    });
  }

  /* ── FOOTER ──────────────────────────────────────── */
  const footerEl = document.getElementById('footer-inject');
  if (footerEl) {
    footerEl.innerHTML = `
      <footer>
        <div class="wrap">
          <div class="footer-grid">
            <div>
              <a href="index.html" class="nav-logo" style="margin-bottom:0">
                <img src="assets/bleep_logo.jpeg" alt="BLEEP" class="nav-logo-img"/>
                <span class="nav-logo-wordmark"><em>BLEEP</em></span>
              </a>
              <p class="footer-brand-desc">
                Quantum Trust Network · Protocol Version 5<br/>
                Proven Execution. Quantum Foundation. Intent Native.<br/><br/>
                SPHINCS+-SHAKE-256f-simple (FIPS 205) · Kyber-1024/ML-KEM-1024 (FIPS 203) ·
                Winterfell STARK proofs. No classical fallback. No trusted setup. No migration needed.
              </p>
              <div class="footer-badges" style="margin-top:20px;flex-wrap:wrap;gap:8px">
                <span class="badge badge-q">FIPS 203</span>
                <span class="badge badge-q">FIPS 205</span>
                <span class="badge badge-em">0 Critical Open</span>
                <span class="badge badge-am">Pre-Testnet</span>
              </div>
            </div>

            <div class="footer-col">
              <h5>Protocol</h5>
              <ul>
                <li><a href="technology.html">Architecture</a></li>
                <li><a href="technology.html#audit">Security Audit</a></li>
                <li><a href="bridge.html">BLEEP Connect</a></li>
                <li><a href="ecosystem.html">Tokenomics</a></li>
                <li><a href="https://drive.google.com/file/d/1Uu4pGVgU3CxtcZViEPpWF8UKeBt1I5tb/view" target="_blank">Whitepaper v5</a></li>
              </ul>
            </div>

            <div class="footer-col">
              <h5>Builders</h5>
              <ul>
                <li><a href="developers.html">Developer Docs</a></li>
                <li><a href="https://github.com/BleepEcosystem/BLEEP-v1/blob/main/BUILDING.md" target="_blank">Build Guide</a></li>
                <li><a href="https://github.com/BleepEcosystem/BLEEP-v1/blob/main/CONTRIBUTING.md" target="_blank">Contributing</a></li>
                <li><a href="https://github.com/BleepEcosystem/BLEEP-v1" target="_blank">GitHub</a></li>
                <li><a href="mailto:security@bleepecosystem.com">Report a Bug</a></li>
              </ul>
            </div>

            <div class="footer-col">
              <h5>Community</h5>
              <ul>
                <li><a href="https://discord.gg/bleepecosystem" target="_blank">Discord</a></li>
                <li><a href="https://t.me/bleepecosystem" target="_blank">Telegram</a></li>
                <li><a href="https://twitter.com/BleepEcosystem" target="_blank">Twitter / X</a></li>
                <li><a href="https://zealy.io/c/bleepecosystem" target="_blank">Zealy</a></li>
                <li><a href="team.html">Team</a></li>
              </ul>
            </div>
          </div>

          <div class="footer-bottom">
            <div class="footer-copy">
              © 2026 Muhammad Attahir · BLEEP Quantum Trust Network · Protocol Version 5 ·
              Apache 2.0 (core) · BSL-1.1 (bleep-vm → Apache 2028) · MIT (bleep-ai) ·
              This is not financial advice. Pre-testnet software.
            </div>
            <div class="footer-badges">
              <span class="badge badge-q">v5</span>
              <span class="badge badge-em badge-live">Pre-Testnet</span>
            </div>
          </div>
        </div>
      </footer>
    `;
  }

})();
