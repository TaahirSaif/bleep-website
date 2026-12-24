// The opening view on each inner page: the same wall, showing something else.
import { stage } from './stage.js';
const VIEWS = {
  lattice: { scene: 'lattice', pal: 'paper', t: [28, 0], w: 214, az: -24, el: 10, x: .05, o: [80, -8, 38], tall: { x: 0, t: [80, -6], w: 134, y: .22 } },
  bridge: { scene: 'bridge', pal: 'sky', t: [22, 0], w: 230, az: 24, el: 12, o: [44, 8, 58], a: [0], tall: { t: [44, 4], w: 176, y: .2 } },
  pools: { scene: 'bars', pal: 'pools', t: [34, 0], w: 220, az: -28, el: 18, x: .08, o: [76, 14, 1.12], a: [-1], tall: { x: 0, t: [76, 14], w: 140, y: .22 } },
  code: { scene: 'word', pal: 'mint', t: [34, 0], w: 214, az: -26, el: 14, x: .06, o: [0, 4, 40], a: [0, 0, 0, 90], text: '{ }', at: { x: 80, y: 0, max: 92, tallest: 92 }, tall: { x: 0, t: [72, 2], w: 140, y: .22 } },
  tree: { scene: 'tree', pal: 'iris', t: [34, 0], w: 216, az: -22, el: 14, x: .05, o: [84, -2, 39], a: [0], tall: { x: 0, t: [84, 0], w: 138, y: .22 } },
  net: { scene: 'net', pal: 'mint', t: [34, 0], w: 220, az: -22, el: 10, x: .055, o: [74, 2, 52], tall: { x: 0, t: [74, 2], w: 150, y: .22 } },
  phone: { scene: 'phone', pal: 'paper', t: [34, 0], w: 220, az: -26, el: 10, x: .07, o: [78, -8, 50], tall: { x: 0, t: [78, -8], w: 184, y: .29 } },
  lost: { scene: 'word', pal: 'paper', t: [32, 0], w: 214, az: -28, el: 16, x: .06, o: [0, 8, 36], a: [0, 0, 0, 70], text: '404', at: { x: 74, y: 8, max: 124, tallest: 80 }, tall: { x: 0, t: [74, 6], w: 150, y: .22 } },
};
const root = document.documentElement, el = document.querySelector('.vista'), head = el.querySelector('.page-head'), shot = VIEWS[el.dataset.view];
let drive = 0;
addEventListener('scroll', () => { head.style.opacity = Math.max(0, 1 - scrollY / el.offsetHeight * 1.7); }, { passive: true });
stage(el.querySelector('canvas'), { shots: [shot], area: el, quiet: () => head, onFrame(w, dt) { drive += dt; if (shot.scene === 'bridge') w.uA[0][0] = drive * 1.6; if (shot.scene === 'tree') w.uA[0][0] = drive / 5; } }).then((w) => {
  if (shot.text) w.write(shot.text, shot.at); w.set(0, true); w.start();
}).catch((e) => { console.info('The 3D wall is unavailable:', e.message); root.classList.add('no-gl'); });
