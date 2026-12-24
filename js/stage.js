// Puts the pin wall on a page: colours, pointer, sound, and when to run or rest.
import { createWall, W, H } from './wall.js';
const root = document.documentElement;
const INK = '#16104A';
// The wall is always light. Shapes and the sides of the pins carry the logo's colours (see brand() in wall.js).
const LIGHT = { hot: '#5CE52A', mid: '#62A6E4', deep: '#3A3FD8', shade: '#A3AFDD', marks: ['#E5311D'] };
export const PALETTES = {
  paper: { ...LIGHT, cap: '#F5F7FC' }, mint: { ...LIGHT, cap: '#EDF8EE', shade: '#9CC4B4' }, sky: { ...LIGHT, cap: '#E9F4FB', shade: '#9BBBD9' }, iris: { ...LIGHT, cap: '#EEEFFD', shade: '#A6A9E4' },
  pools: { ...LIGHT, cap: '#F5F7FC', marks: ['#4146E0', '#5F8FE8', '#73C0DA', '#62CE68', '#5CE52A', '#16104A'] },
};
const hex = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

// The box around the visible words inside an element, in canvas pixels. Measured a few times a second, then moved with the page.
const seen = new WeakMap();
function words(el, canvas) {
  const o = el.getBoundingClientRect(), c = canvas.getBoundingClientRect(), t = performance.now(); let m = seen.get(el);
  if (!m || t - m.t > 300 || m.w !== o.width) {
    let l = 1e9, tp = 1e9, r = -1e9, b = -1e9; const add = (q) => { if (q.width) { l = Math.min(l, q.left); tp = Math.min(tp, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } };
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange(); while (walk.nextNode()) if (walk.currentNode.data.trim()) { range.selectNodeContents(walk.currentNode); for (const q of range.getClientRects()) add(q); }
    for (const q of el.querySelectorAll('.btn,input')) add(q.getBoundingClientRect());
    m = { t, w: o.width, l: l - o.left, tp: tp - o.top, r: r - o.left, b: b - o.top }; seen.set(el, m);
  }
  return [o.left - c.left + m.l, o.top - c.top + m.tp, o.left - c.left + m.r, o.top - c.top + m.b];
}

export async function stage(canvas, { shots, area, quiet, onFrame }) {
  const [buf] = await Promise.all([
    fetch(new URL('../assets/signature.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error('signature.bin is missing'); return r.arrayBuffer(); }),
    document.fonts?.load('700 60px "Special Gothic Wide"').catch(() => {}),
  ]);
  let wall = '';
  const w = await createWall(canvas, {
    shots, palettes: PALETTES, bytes: new Uint8Array(buf), still: matchMedia('(prefers-reduced-motion:reduce)').matches, maxDpr: innerWidth < 700 ? 1.75 : 2,
    onFrame(api, dt) {
      api.hush(quiet && !api.bare ? words(quiet(), canvas) : null); onFrame?.(api, dt);
      if (api.cap) { const c = hex(api.cap); if (c !== wall) { wall = c; const [r, g, b] = api.cap; area.style.setProperty('--wall', c); root.style.setProperty('--wall', c); const fg = r * .299 + g * .587 + b * .114 > .52 ? INK : '#FFFFFF'; area.style.setProperty('--fg', fg); root.style.setProperty('--fg', fg); } }
    },
  });
  const mouse = matchMedia('(hover:hover)').matches, busy = (e) => e.target.closest?.('a,button,input,label,.top,.keep');
  if (mouse) { addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); w.point(e.clientX - r.left, e.clientY - r.top, busy(e) || e.clientY > r.bottom ? 0 : 1); }, { passive: true }); document.addEventListener('pointerleave', w.leave); }
  area.addEventListener('click', (e) => { if (busy(e)) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, i = w.pick(x, y); w.ring(...w.under(x, y, 4)); beep(i < 0 ? 0 : w.bytes[i]); });
  let on = true; const go = () => (on && !document.hidden ? w.start() : w.stop());
  new IntersectionObserver(([e]) => { on = e.isIntersecting; go(); }).observe(area); document.addEventListener('visibilitychange', go);
  window.bleepWall = w; root.classList.add('live'); return w;
}

/* A short tone, pitched by the byte you touched. Off until asked for. */
let ac = null, loud = false;
const NOTES = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];
export function beep(byte = 128) {
  if (!loud || !ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.value = 220 * 2 ** (NOTES[Math.floor(byte / 256 * NOTES.length)] / 12);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + .42); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .45);
}
export function soundButton(b) { b.hidden = false; b.addEventListener('click', () => { loud = !loud; ac ||= new AudioContext(); ac.resume(); b.setAttribute('aria-pressed', loud); b.textContent = loud ? 'Sound on' : 'Sound off'; beep(180); }); }
export const wrap = (text, per = 9, most = 4) => { const out = []; for (const word of text.trim().split(/\s+/)) { const l = out.at(-1); if (l != null && (l + ' ' + word).length <= per) out[out.length - 1] = `${l} ${word}`; else out.push(word); } if (out.length > most) { const n = Math.ceil(text.length / most) + 2; return n > 60 ? out.slice(0, most) : wrap(text, Math.max(per + 2, Math.min(n, per + 6)), most + 1); } return out; };
export { W, H };
