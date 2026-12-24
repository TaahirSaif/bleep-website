// The opening view on each inner page: the same wall, showing something else.
import { stage } from './stage.js';
const VIEWS = {
  chain: { scene: 'chain', pal: 'cobalt', t: [26, 0], w: 216, az: -26, el: 12, x: .04, o: [62, 4, 46], tall: { x: 0, t: [40, 0], w: 150, y: .2 } },
  bridge: { scene: 'bridge', pal: 'green', t: [22, 0], w: 230, az: 24, el: 12, o: [44, 8, 58], a: [0], tall: { t: [44, 4], w: 176, y: .2 } },
  pools: { scene: 'bars', pal: 'pools', t: [34, 0], w: 220, az: -28, el: 18, x: .08, o: [76, 14, 1.12], a: [-1], tall: { x: 0, t: [76, 14], w: 140, y: .22 } },
  code: { scene: 'word', pal: 'night', t: [34, 0], w: 214, az: -26, el: 14, x: .06, o: [0, 0, 40], text: '{ }', at: { x: 72, y: 4, max: 104, tallest: 100 }, tall: { x: 0, t: [72, 2], w: 140, y: .22 } },
  book: { scene: 'book', pal: 'yellow', t: [34, 0], w: 214, az: -24, el: 16, x: .06, o: [74, 6, 46], tall: { x: 0, t: [74, 6], w: 130, y: .22 } },
  heads: { scene: 'heads', pal: 'coral', t: [34, 0], w: 222, az: -16, el: 8, x: .055, o: [72, 14, 37], tall: { x: 0, t: [72, 12], w: 160, y: .22 } },
  phone: { scene: 'phone', pal: 'lilac', t: [34, 0], w: 220, az: -26, el: 10, x: .07, o: [74, -4, 56], tall: { x: 0, t: [74, -4], w: 178, y: .29 } },
  lost: { scene: 'word', pal: 'night', t: [32, 0], w: 214, az: -28, el: 16, x: .06, o: [0, 0, 36], text: '404', at: { x: 74, y: 8, max: 124, tallest: 80 }, tall: { x: 0, t: [74, 6], w: 150, y: .22 } },
};
const root = document.documentElement, el = document.querySelector('.vista'), head = el.querySelector('.page-head'), shot = VIEWS[el.dataset.view];
let drive = 0;
addEventListener('scroll', () => { head.style.opacity = Math.max(0, 1 - scrollY / el.offsetHeight * 1.7); }, { passive: true });
stage(el.querySelector('canvas'), { shots: [shot], area: el, quiet: () => head, onFrame(w, dt) { drive += dt; if (shot.scene === 'bridge') w.uA[0][0] = drive * 1.6; } }).then((w) => {
  if (shot.text) w.write(shot.text, shot.at); w.set(0, true); w.start();
}).catch((e) => { console.info('The 3D wall is unavailable:', e.message); root.classList.add('no-gl'); });
