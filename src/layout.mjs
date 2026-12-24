const REPO = 'https://github.com/BleepEcosystem/BLEEP-v1';
const SITE = 'https://bleepecosystem.com';
const NAV = [
  ['technology.html', 'Technology'], ['bridge.html', 'Bridge'], ['ecosystem.html', 'Economics'],
  ['developers.html', 'Developers'], ['blog.html', 'Research'], ['bleepscan.html', 'BLEEPscan'],
];
const FOOT = {
  Protocol: [['technology.html', 'Technology'], ['bridge.html', 'BLEEP Connect'], ['ecosystem.html', 'Economics'], ['ecosystem.html#governance', 'Governance'], ['technology.html#security', 'Security']],
  Use: [['haven-app.html', 'Haven wallet'], ['haven-app.html#faucet', 'Test faucet'], ['bleepscan.html', 'BLEEPscan']],
  Build: [['developers.html', 'Run a node'], ['developers.html#rpc', 'RPC reference'], ['developers.html#contracts', 'Contracts'], [REPO, 'Source code'], [`${REPO}/blob/main/CONTRIBUTING.md`, 'Contributing']],
  Read: [[`${REPO}/blob/main/WHITEPAPER.md`, 'Whitepaper'], ['blog.html', 'Research'], [`${REPO}/blob/main/ROADMAP.md`, 'Roadmap'], [`${REPO}/blob/main/benchmark.md`, 'Benchmarks'], [`${REPO}/blob/main/docs/THREAT_MODEL.md`, 'Threat model']],
  Community: [['https://discord.gg/bleepecosystem', 'Discord'], ['https://t.me/bleepecosystem', 'Telegram'], ['https://x.com/bleepecosystem', 'X'], ['https://zealy.io/c/bleepecosystem', 'Zealy'], ['team.html', 'Team']],
};
const ext = (u) => (/^https/.test(u) ? ' rel="noopener"' : '');
const links = (list, cur, r = '') => list.map(([u, t]) => `<a href="${/^https/.test(u) ? u : r + u}"${ext(u)}${u === cur ? ' aria-current="page"' : ''}>${t}</a>`).join('');

export function page({ file, title, desc, body, scripts = [], styles = [], cls = '', noindex, view }) {
  if (view) { // open with the pin wall
    body = body.replace(/<header class="wrap page-head"[^>]*>[\s\S]*?<\/header>/, (h) => `<section class="vista" data-view="${view}"><canvas aria-hidden="true"></canvas>${h.replace(/ style="[^"]*"/, '')}</section>`);
    scripts = [...scripts, 'js/vista.js']; styles = [...styles, 'css/wall.css'];
  }
  const r = file === '404.html' ? '/' : ''; // 404 is served from any depth
  const url = `${SITE}/${file === 'index.html' ? '' : file}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${view || cls === 'home' ? '#2F45FF' : '#14121C'}">
<link rel="icon" type="image/svg+xml" href="${r}assets/favicon.svg">
<link rel="preload" href="${r}assets/fonts/special-gothic-wide.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${r}assets/fonts/special-gothic.woff2" as="font" type="font/woff2" crossorigin>
${['css/site.css', ...styles].map((s) => `<link rel="stylesheet" href="${r}${s}">`).join('\n')}
<script>document.documentElement.classList.add('js')</script>
<script type="module" src="${r}js/site.js"></script>
${scripts.map((s) => `<script type="module" src="${r}${s}"></script>`).join('\n')}
</head>
<body class="${cls}">
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="top-in">
    <a class="brand" href="${r || './'}" aria-label="BLEEP home"><i class="mark"></i>BLEEP</a>
    <nav class="nav" id="nav" aria-label="Main">${links(NAV, file, r)}<a class="nav-gh" href="${REPO}" rel="noopener">GitHub</a></nav>
    <a class="btn btn-s" href="${r}haven-app.html">Open Haven</a>
    <button class="burger" aria-expanded="false" aria-controls="nav">Menu</button>
  </div>
</header>
<main id="main">
${body.trim()}
</main>
<footer class="foot">
  <div class="wrap">
    <div class="foot-top">
      <div class="foot-lead">
        <img src="${r}assets/mark-light.svg" width="54" height="96" alt="">
        <p>BLEEP is an open-source, post-quantum Layer 1. It is pre-testnet software, and no token is on sale.</p>
      </div>
      ${Object.entries(FOOT).map(([h, l]) => `<nav aria-label="${h}"><h2>${h}</h2>${links(l, file, r)}</nav>`).join('\n      ')}
    </div>
    <div class="foot-end">
      <p>© 2026 BLEEP Project. Core protocol MIT or Apache 2.0. <code>bleep-vm</code> is BSL 1.1 until 13 July 2028.</p>
      <p>Found a vulnerability? <a href="mailto:security@bleepecosystem.com">security@bleepecosystem.com</a></p>
    </div>
  </div>
</footer>
</body>
</html>
`;
}
