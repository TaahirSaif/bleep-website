import { createBytes, W, H, N } from './bytes.js';
import { tabs, stick } from './site.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ── the signature story ─────────────────────────────────────────── */
const story = $('.story'), stage = $('.stage'), steps = $$('.step'), tags = $$('.tag');
const narrow = () => innerWidth <= 960;
const shots = [
  { s: 0, yaw: -.5, pitch: .14, w: 100, h: 146, x: 5, y: 0, z: 0 },
  { s: 1, yaw: -.42, pitch: .5, w: 46, h: 28, x: -139, y: 73, z: 4 },
  { s: 1, yaw: -.3, pitch: .5, w: 344, h: 190, x: -8, y: 0, z: 0 },
  { s: 2, yaw: .35, pitch: .4, w: 176, h: 232, x: 0, y: 0, z: 0 },
  { s: 3, yaw: .62, pitch: .34, w: 84, h: 74, x: 0, y: 0, z: 0 },
];
const region = () => (narrow() ? { x: .06, y: .095, w: .88, h: .345 } : { x: .45, y: .11, w: .53, h: .83 });
const anchors = [
  { k: 1, at: [-147, 84, 8], d: 'u' }, { k: 2, at: [-148, 84, 8], d: 'u' },
  { k: 3, at: [5, 99, 0] }, { k: 3, at: [46, 24, 0] }, { k: 3, at: [-72, -86, 0], d: 'l' },
];
tags.forEach((t, i) => anchors[i].d && t.classList.add(anchors[i].d));
let position = 0;
function locate() {
  // continuous step index: 0 when step 0 is centred, 1 when step 1 is centred...
  const mid = innerHeight * (narrow() ? .8 : .5), c = steps.map((s) => { const r = s.getBoundingClientRect(); return narrow() ? r.bottom - innerHeight * .2 : r.top + r.height / 2; });
  let k = 0;
  if (scrollY < 4) k = 0;
  else if (c[c.length - 1] <= mid) k = c.length - 1;
  else for (let i = 0; i < c.length - 1; i++) if (c[i] <= mid && c[i + 1] > mid) { const f = clamp(((mid - c[i]) / (c[i + 1] - c[i]) - .2) / .6); k = i + f * f * (3 - 2 * f); }
  position = k;
  story.style.setProperty('--dark', clamp((k - 3.45) / .35).toFixed(3));
  steps.forEach((s, i) => { if (i) { const o = clamp(1.5 - Math.abs(k - i) * 2.6); s.firstElementChild.style.opacity = o; s.firstElementChild.style.visibility = o ? '' : 'hidden'; } });
  stick();
  return k;
}
addEventListener('scroll', locate, { passive: true }); addEventListener('resize', locate); locate();

createBytes($('canvas', stage), {
  shots, region,
  onFrame({ k, project }) {
    if (narrow()) return;
    tags.forEach((t, i) => {
      const o = clamp(1 - Math.abs(k - anchors[i].k) * 5);
      t.style.opacity = o;
      if (o) { const [x, y] = project(anchors[i].at), d = anchors[i].d; t.style.transform = `translate(${(d === 'l' ? x - t.offsetWidth - 6 : d === 'u' ? x : x + 6).toFixed(1)}px,${(d === 'u' ? y - t.offsetHeight : y - 14).toFixed(1)}px)`; }
    });
  },
}).then((b) => {
  b.set(position, true); if (position > .2) b.finishIntro();
  addEventListener('scroll', () => b.set(position), { passive: true });
  new IntersectionObserver(([e]) => (e.isIntersecting ? b.start() : b.stop())).observe(stage);
  document.addEventListener('visibilitychange', () => (document.hidden ? b.stop() : stage.getBoundingClientRect().bottom > 0 && b.start()));
}).catch((e) => { console.info('Signature artwork unavailable:', e.message); story.classList.add('no-gl'); });

/* ── sign it yourself ────────────────────────────────────────────── */
const form = $('.sign-form'), sheet = $('.sheet'), cv = $('canvas', sheet), verdict = $('.verdict'), vTitle = $('strong', verdict), vText = $('p', verdict), undo = $('#undo');
const ctx = cv.getContext('2d'); let worker, sig, message, flipped = -1, was = 0, job = 0;
const STOPS = [[30, 24, 92], [70, 74, 226], [94, 146, 232], [112, 190, 222], [96, 206, 110], [150, 244, 104]];
const lut = Array.from({ length: 256 }, (_, v) => { const t = v / 255 * 4.999, i = t | 0; return STOPS[i].map((c, k) => c + (STOPS[i + 1][k] - c) * (t - i)); });
const px = ctx.createImageData(W, H);
const byteAt = (i) => {
  if (i < 32) return 'the randomiser';
  if (i < 11232) return `FORS tree ${((i - 32) / 320 | 0) + 1} of 35`;
  const o = i - 11232, l = (o / 2272 | 0) + 1;
  return `hypertree layer ${l} of 17, ${o % 2272 < 2144 ? 'hash chains' : 'authentication path'}`;
};
const hex = (v) => '0x' + v.toString(16).toUpperCase().padStart(2, '0');
function paint(upto = N) {
  for (let i = 0; i < N; i++) { const c = i < upto ? lut[sig[i]] : [30, 23, 87]; px.data.set([c[0], c[1], c[2], 255], i * 4); }
  ctx.putImageData(px, 0, 0);
  if (flipped >= 0) { const x = flipped % W, y = flipped / W | 0; ctx.fillStyle = '#FF6B7A'; ctx.fillRect(x - 4, y, 9, 1); ctx.fillRect(x, y - 4, 1, 9); ctx.fillStyle = '#fff'; ctx.fillRect(x, y, 1, 1); }
}
function reveal() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return paint();
  const t0 = performance.now(), d = 900, id = job;
  const f = (t) => { if (id !== job) return; const p = clamp((t - t0) / d); paint(Math.floor(N * (1 - (1 - p) ** 2))); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
const say = (ok, title, text) => { verdict.dataset.ok = ok; vTitle.textContent = title; vText.textContent = text; };
const busy = (b) => { $('button', form).disabled = b; $('button', form).textContent = b ? 'Signing' : 'Sign it'; };
function boot() {
  worker = new Worker('js/slh.worker.js');
  worker.onerror = () => { busy(false); say('no', 'Could not sign', 'This browser blocked the signing worker. Try a current version of Chrome, Firefox or Safari.'); };
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return;
    if (data.type === 'signed') {
      sig = data.signature; flipped = -1; undo.hidden = true; busy(false); sheet.classList.add('live'); reveal();
      say(data.ok ? 'yes' : 'no', data.ok ? 'Valid' : 'Invalid', `Signed in ${data.signMs} ms, verified in ${data.verifyMs} ms, on your device. Now click any byte to change it.`);
    } else if (data.type === 'verified') {
      if (data.ok) say('yes', 'Valid', `Restored. All ${N.toLocaleString('en')} bytes match again.`);
      else say('no', 'Rejected', `Byte ${flipped.toLocaleString('en')}, in ${byteAt(flipped)}, went from ${hex(was)} to ${hex(sig[flipped])}. One wrong byte breaks the whole signature.`);
    } else { busy(false); say('no', 'Could not sign', data.message); }
  };
}
form.addEventListener('submit', (e) => {
  e.preventDefault(); if (!worker) boot();
  message = $('input', form).value.trim() || $('input', form).placeholder; job++; busy(true);
  say('', 'Signing', 'Building 35 small trees and 17 large ones.');
  worker.postMessage({ type: 'sign', id: job, message });
});
const recheck = () => { paint(); worker.postMessage({ type: 'verify', id: ++job, message, signature: sig }); };
cv.addEventListener('click', (e) => {
  if (!sig) return;
  if (flipped >= 0) sig[flipped] = was;
  const r = cv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width * W | 0, 0, W - 1), y = clamp((e.clientY - r.top) / r.height * H | 0, 0, H - 1);
  flipped = y * W + x; was = sig[flipped]; sig[flipped] ^= 0xff; undo.hidden = false; recheck();
});
undo.addEventListener('click', () => { sig[flipped] = was; flipped = -1; undo.hidden = true; recheck(); $('input', form).focus({ preventScroll: true }); });

/* ── intents ─────────────────────────────────────────────────────── */
tabs($('.wants'), (b) => $$('.route').forEach((r) => { r.hidden = r.id !== b.getAttribute('aria-controls'); }));
