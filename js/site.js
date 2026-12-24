const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;

// header
const top = $('.top'), burger = $('.burger');
const vista = $('.vista'), home = $('.home main'), plain = $('.plain');
const stick = () => {
  const h = top.offsetHeight, end = (e) => e.getBoundingClientRect();
  top.classList.toggle('solid', home ? end(home).bottom < h || (end(plain).top < h && end(plain).bottom > h / 2) : !vista || end(vista).bottom < h * 1.2);
};
addEventListener('scroll', stick, { passive: true }); stick();
const menu = (open) => { root.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); burger.textContent = open ? 'Close' : 'Menu'; };
burger.addEventListener('click', () => menu(!root.classList.contains('open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) { menu(false); burger.focus(); } });
$('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) menu(false); });
matchMedia('(min-width:1081px)').addEventListener('change', () => menu(false));

// copy buttons
$$('.copy').forEach((b) => b.addEventListener('click', async () => {
  const pre = b.closest('.term').querySelector('pre:not([hidden])');
  try { await navigator.clipboard.writeText(pre.dataset.copy || pre.textContent.trim()); b.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren(pre); b.textContent = 'Press Ctrl+C'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 1800);
}));

// tabs (arrow keys move between them)
export function tabs(list, onSelect) {
  const t = $$('[role=tab]', list);
  const pick = (b, focus) => { t.forEach((x) => { x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; }); if (focus) b.focus(); onSelect(b); };
  t.forEach((b, i) => {
    b.addEventListener('click', () => pick(b));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); pick(t[(i + d + t.length) % t.length], true); }
    });
  });
}
$$('.tabs').forEach((l) => tabs(l, (b) => $$('[role=tab]', l).forEach((x) => { document.getElementById(x.getAttribute('aria-controls')).hidden = x !== b; })));

// section contents
const toc = $('.toc');
if (toc) {
  const as = $$('a', toc), secs = as.map((a) => $(a.getAttribute('href')));
  const mark = () => { let i = 0; secs.forEach((s, j) => { if (s.getBoundingClientRect().top < innerHeight * .35) i = j; }); as.forEach((a, j) => a.classList.toggle('on', i === j)); };
  addEventListener('scroll', mark, { passive: true }); mark();
}

// technology: the quorum model
const q = $('#quorum');
if (q) {
  const N = 7, off = new Set(), g = $('g', q), out = $('output', q), cols = ['#2F45FF', '#7C8BFF', '#4CC3F2', '#7BEA3C', '#FFD21A', '#FF5A1F', '#CDBBFF'];
  const pt = (a, r) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  for (let i = 0; i < N; i++) {
    const a = (i / N - .25) * 2 * Math.PI + .035, b = ((i + 1) / N - .25) * 2 * Math.PI - .035;
    g.insertAdjacentHTML('beforeend', `<g class="seat" role="button" tabindex="0" aria-pressed="false" aria-label="Validator ${i + 1}, online"><path fill="${cols[i]}" d="M${pt(a, 98)}A98 98 0 0 1 ${pt(b, 98)}L${pt(b, 56)}A56 56 0 0 0 ${pt(a, 56)}Z"/></g>`);
  }
  const show = () => {
    const on = N - off.size, pct = (on / N * 100).toFixed(1), ok = on * 3 > N * 2;
    $('.q-n', q).textContent = `${on}/${N}`;
    out.innerHTML = ok
      ? `<b>${off.size ? 'Blocks still finalise.' : 'Every validator is voting.'}</b>${pct}% of stake can precommit. More than 66.67% is needed, so this block becomes irreversible.`
      : `<b>Nothing finalises.</b>${pct}% of stake is below the 66.67% line. The chain waits rather than commit a block it might have to undo.`;
  };
  const flip = (s) => { const i = [...g.children].indexOf(s); off.has(i) ? off.delete(i) : off.add(i); s.setAttribute('aria-pressed', off.has(i)); s.setAttribute('aria-label', `Validator ${i + 1}, ${off.has(i) ? 'offline' : 'online'}`); show(); };
  g.addEventListener('click', (e) => { const s = e.target.closest('.seat'); if (s) flip(s); });
  g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(e.target.closest('.seat')); } });
  show();
}

// economics: fee split. 1 BLEEP = 100,000,000 base units (8 decimals)
const fee = $('#fee');
if (fee) {
  const inp = $('input', fee), fmt = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
  const show = () => {
    const f = Math.round(1000 * 1.125 ** +inp.value);
    $('output', fee).textContent = `${fmt.format(f)} units`;
    [.25, .5, .25].forEach((p, i) => { $$('.fee-split b', fee)[i].textContent = fmt.format(f * p); });
    inp.setAttribute('aria-valuetext', `${fmt.format(f)} base units`);
  };
  inp.addEventListener('input', show); show();
}

// developers: endpoint filter
const rf = $('.rpc-filter');
if (rf) {
  const rows = $$('.rpc tbody tr'), none = $('#rpc-none');
  rf.addEventListener('input', () => { const v = rf.value.trim().toLowerCase(); let n = 0; rows.forEach((r) => { r.hidden = !r.textContent.toLowerCase().includes(v); n += !r.hidden; }); none.hidden = n > 0; });
}

// technology: one router, several engines
const wants = $('.wants');
if (wants) tabs(wants, (b) => $$('.route').forEach((r) => { r.hidden = r.id !== b.getAttribute('aria-controls'); }));
