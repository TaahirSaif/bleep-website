import { onNet, start as watch, num } from './net.js';
import { stage, soundButton, beep, wrap } from './stage.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const N = 49856, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), root = document.documentElement;

/* ── what the wall shows, and where you stand ──────────────────────
   t = point looked at, w = wall units across the screen, az/el = angle,
   o = where the shape sits and how big, tall = phones */
const shots = [
  { scene: 'mark', pal: 'paper', t: [26, 0], w: 206, az: -22, el: 8, x: .045, o: [72, -4, 16], a: [1, 1], tall: { t: [74, -6], w: 124, y: .2, az: -18, x: 0 } },
  { scene: 'bytes', pal: 'iris', t: [46, 0], w: 150, az: -34, el: 16, x: .06, o: [64, 4, 1], a: [0, 0], tall: { t: [66, 4], w: 92, y: .22 } },
  { scene: 'bytes', pal: 'paper', t: [20, 0], w: 236, az: -32, el: 20, o: [64, 4, 1], a: [1, 0], tall: { t: [30, 0], w: 150, y: .16 } },
  { scene: 'word', pal: 'sky', t: [36, 0], w: 220, az: -24, el: 14, x: .06, o: [0, 0, 30], a: [0, 0, 0, 60], tall: { x: 0, t: [0, 0], w: 150, y: .22, az: -18 } },
  { scene: 'sig', pal: 'paper', t: [30, 0], w: 236, az: -30, el: 18, a: [1, -1], tall: { t: [0, 0], w: 150, y: .22 } },
  { scene: 'cave', pal: 'mint', t: [32, 0], w: 216, az: -20, el: -14, x: .05, o: [72, 6, 46], a: [0], tall: { x: 0, t: [72, 0], w: 140, y: .2, az: -12, el: 8 } },
  { scene: 'blocks', pal: 'iris', t: [30, 0], w: 226, az: -22, el: 13, x: .05, o: [68, -4, 37], a: [0], tall: { x: 0, t: [64, 0], w: 150, y: .2 } },
  { scene: 'bridge', pal: 'sky', t: [30, 4], w: 240, az: -26, el: 15, x: .05, o: [76, 14, 50], a: [0], tall: { x: 0, t: [70, 10], w: 150, y: .2 } },
  { scene: 'word', pal: 'paper', t: [1, 0], w: 314, az: -20, el: 20, o: [0, 24, 44], a: [0, 0, 0, 70], tall: { o: [0, 14, 44], t: [0, 10], w: 176, y: .16, az: -16 } },
];
const chapters = $$('.ch').map((el) => ({ el, in: $('.in', el), txt: $('.txt', el), k: +el.dataset.k }));
let at = 0, now = 0, signed = false, w = null, hold1 = 0;
const kOf = (c) => (c.k === 3 && signed ? 4 : c.k);
function locate() {
  const vh = innerHeight; let k = 0; now = 0;
  chapters.forEach((c, i) => {
    const r = c.el.getBoundingClientRect(), hold = Math.max(1, r.height - vh), n = chapters[i + 1];
    if (r.top <= 0) {
      k = kOf(c); if (i === 1) hold1 = clamp(-r.top / hold);
      if (n && -r.top > hold) { const t = clamp((-r.top - hold) / vh); k = kOf(c) + (kOf(n) - kOf(c)) * t * t * (3 - 2 * t); }
    }
    if (r.top < vh * .55) now = i;
    const o = Math.min(i ? clamp(1.3 - r.top / vh * 2) : 1, n ? clamp(1 - (-r.top - hold) / vh * 2.4) : 1);
    c.in.style.setProperty('--o', o.toFixed(3)); c.in.style.pointerEvents = o < .3 ? 'none' : '';
  });
  at = k; w?.set(k); spell();
}

/* ── lettering: the visitor's words, then the name at the end ─────── */
const input = $('#words'); let spelt = '';
function spell(force) {
  if (!w) return; const end = at > 6.5, tall = innerWidth / innerHeight < .85, text = end ? 'BLEEP' : input.value.trim() || 'YOUR WORDS', key = `${end}${tall}${text}`; if (key === spelt && !force) return; spelt = key;
  if (end) w.write('BLEEP', { y: tall ? 14 : 24, max: tall ? 158 : 262, tallest: 78 });
  else w.write(wrap(text), { x: tall ? 0 : 78, y: tall ? 0 : -2, max: tall ? 112 : 108, tallest: 50 });
}
input.addEventListener('input', () => { if (signed) { signed = false; sig = null; cut = -1; verdict.hidden = after.hidden = true; locate(); } spell(); });

/* ── per frame ───────────────────────────────────────────────────── */
let blocks = 0, blockGoal = 0, quietFor = 0, drive = 0;
function onFrame(a, dt) {
  drive += dt; a.uA[7][0] = drive * 1.6; a.uA[5][0] = drive / 6.5; a.uA[1][1] = clamp(hold1 * 2.2 - .9);
  if (!height && (quietFor += dt) > 3) { quietFor = 0; blockGoal++; } // no node: an unhurried illustration
  if (blockGoal > blocks) { const d = Math.min(blockGoal - blocks, dt * 1.7); blocks += d; if (blockGoal - blocks < .001) blocks = blockGoal; } a.uA[6][0] = blocks;
}
addEventListener('scroll', locate, { passive: true }); addEventListener('resize', locate); locate();
stage($('.world canvas'), { shots, area: $('main'), quiet: () => chapters[now].txt, onFrame }).then((x) => {
  w = x; spell(true); w.set(at, true); w.start(); soundButton($('.snd')); reading();
}).catch((e) => { console.info('The 3D wall is unavailable:', e.message); root.classList.add('no-gl'); });

/* ── read a pin, or change one ───────────────────────────────────── */
const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`, tip = $('#tip');
const inSign = () => signed && Math.abs(at - 4) < .1;
function reading() {
  let queued = 0, ev; const hide = () => { tip.style.opacity = 0; root.classList.remove('cutting'); };
  const look = () => {
    queued = 0; const bytes = Math.abs(at - 2) < .1 ? w.bytes : inSign() ? sig : null, i = bytes && !ev.target.closest('.txt,.top') ? w.pick(ev.clientX, ev.clientY) : -1;
    if (i < 0) return hide(); root.classList.toggle('cutting', inSign() && cut < 0);
    tip.style.opacity = 1; tip.innerHTML = `<b>Byte ${num(i + 1)}</b>${hex(bytes[i])}`; tip.style.transform = `translate(${Math.min(ev.clientX + 20, innerWidth - 170)}px,${Math.max(ev.clientY - 66, 84)}px)`;
  };
  if (matchMedia('(hover:hover)').matches) addEventListener('pointermove', (e) => { ev = e; queued ||= requestAnimationFrame(look); }, { passive: true });
  addEventListener('scroll', hide, { passive: true });
  $('#sign').addEventListener('click', (e) => { if (e.target.closest('.txt') || !inSign() || cut >= 0 || pending) return; const i = w.pick(e.clientX, e.clientY); if (i >= 0) change(i); });
}

/* ── sign your own ───────────────────────────────────────────────── */
const form = $('.sign'), verdict = $('.verdict'), title = $('strong', verdict), text = $('p', verdict), after = $('.after'), cutBtn = $('#cut');
let worker, sig, message, cut = -1, was = 0, job = 0, pending = false;
const say = (t, p) => { verdict.hidden = false; title.textContent = t; text.textContent = p; };
const busy = (b, label = 'Signing') => { pending = b; const s = $('button', form); s.disabled = b; s.textContent = b ? label : 'Sign it'; $$('button', after).forEach((x) => { x.disabled = b; }); };
function boot() {
  worker = new Worker('js/slh.worker.js');
  worker.onerror = () => { busy(false); say('That didn’t work', 'This browser blocked the signing code. Try a current version of Chrome, Firefox or Safari.'); };
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return; busy(false);
    if (data.type === 'signed') {
      if (!data.ok) return say('That didn’t work', 'The signature failed its own check. Try again.');
      sig = data.signature; cut = -1; signed = true; cutBtn.textContent = 'Change one byte'; after.hidden = false; $('#save').hidden = !w;
      if (w) { w.sign(sig); w.uA[4][0] = 1; w.uA[4][1] = -1; w.ring(66, 0); } beep(200); locate();
      say('That’s your signature', `Signed in ${(data.signMs / 1000).toFixed(1)} seconds. It fits your exact words and nothing else. Now change a single byte and see what happens.`);
    } else if (data.type === 'verified') {
      if (w) w.uA[4][0] = data.ok ? 1 : 0;
      if (data.ok) say('Whole again', `All ${num(N)} bytes match your words.`);
      else { beep(10); say('Refused', `Byte ${num(cut + 1)} went from ${hex(was)} to ${hex(sig[cut])}. One wrong byte out of ${num(N)}, and the whole signature is worthless.`); }
    } else say('That didn’t work', data.message);
  };
}
form.addEventListener('submit', (e) => {
  e.preventDefault(); if (pending) return; if (!worker) boot(); signed = false; locate();
  message = input.value.trim() || 'YOUR WORDS'; job++; busy(true); input.blur(); after.hidden = true; w?.ring(66, 0);
  say('Signing', `Your browser is hashing “${message}” thousands of times. Give it a few seconds.`);
  worker.postMessage({ type: 'sign', id: job, message });
});
const check = () => { busy(true, 'Checking'); worker.postMessage({ type: 'verify', id: ++job, message, signature: sig }); };
function change(i) { cut = i; was = sig[i]; sig[i] ^= 0xff; if (w) w.uA[4][1] = i; cutBtn.textContent = 'Put it back'; root.classList.remove('cutting'); check(); }
cutBtn.addEventListener('click', () => {
  if (pending) return;
  if (cut >= 0) { sig[cut] = was; cut = -1; if (w) w.uA[4][1] = -1; cutBtn.textContent = 'Change one byte'; check(); }
  else { const c = (innerWidth / innerHeight < .85 ? 120 : 205) + Math.floor(Math.random() * 55), r = 50 + Math.floor(Math.random() * 60); change(r * 304 + c); } // somewhere in plain sight
});
$('#save').addEventListener('click', () => {
  if (!w) return; w.bare = true; w.settle(); w.bare = false; // the whole wall, with no gap for the words
  $('.world canvas').toBlob((b) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: 'my-bleep-signature.png' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
});

/* ── live numbers, only when a node answers ──────────────────────── */
let height = 0;
onNet(({ online, health }) => {
  $('#live').hidden = $('#now').hidden = !online; if (!online) { height = 0; return; }
  const h = Number(health.height); if (h === height) return; if (height && h > height) blockGoal++; height = h;
  $('#now').textContent = `Test chain running. Block ${num(h)}`; $('#l-h').textContent = num(h); $('#l-r').textContent = Math.round(Number(health.blocks_per_min_5m) || 0) || 'Starting';
});
watch();
