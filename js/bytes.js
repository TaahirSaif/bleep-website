// The signature, drawn. 49,856 cubes, one per byte of assets/signature.bin.
// Four arrangements of the same bytes, blended on the GPU:
//   0 mark    the BLEEP mark, 12 cubes deep
//   1 sheet   304 x 164, every byte in order
//   2 tree    the anatomy of SPHINCS+-SHAKE-256f: 35 FORS trees, 17 hypertree layers
//   3 digest  32 cubes: the hash that stands in for the signature
export const N = 49856;
export const W = 304, H = 164;
const DEPTH = 13;

const GREEN = [92, 229, 42], LEAF = [96, 206, 110], SKY = [112, 190, 222], BLUE = [94, 146, 232], INDIGO = [70, 74, 226], NAVY = [30, 22, 98];
const RAMP = [GREEN, LEAF, SKY, BLUE, INDIGO];
const ramp = (t) => {
  t = Math.min(.9999, Math.max(0, t)) * 4; const i = t | 0, f = t - i;
  return RAMP[i].map((c, k) => c + (RAMP[i + 1][k] - c) * f);
};
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_v;            // corner.xyz, face
layout(location=1) in vec4 a_p0; layout(location=2) in vec4 a_p1;
layout(location=3) in vec4 a_p2; layout(location=4) in vec4 a_p3;
layout(location=5) in vec4 a_c0; layout(location=6) in vec4 a_c1;
layout(location=7) in vec4 a_c2; layout(location=8) in vec4 a_c3;
layout(location=9) in vec4 a_r;            // rand, rand, rand, byte
uniform mat4 u_vp; uniform vec3 u_eye; uniform float u_s, u_time, u_intro; uniform vec4 u_ptr;
out vec3 v_col;
const vec4 STRETCH = vec4(3.2, 7.0, 0.0, 0.0);
void main(){
  float seg = min(floor(u_s), 2.0), t = u_s - seg;
  t = clamp((t * 1.55 - a_r.x * .55), 0.0, 1.0); t = t * t * (3.0 - 2.0 * t);
  vec4 A = seg < .5 ? a_p0 : seg < 1.5 ? a_p1 : a_p2, B = seg < .5 ? a_p1 : seg < 1.5 ? a_p2 : a_p3;
  vec4 C = seg < .5 ? a_c0 : seg < 1.5 ? a_c1 : a_c2, D = seg < .5 ? a_c1 : seg < 1.5 ? a_c2 : a_c3;
  float sa = seg < .5 ? STRETCH.x : seg < 1.5 ? STRETCH.y : STRETCH.z, sb = seg < .5 ? STRETCH.y : seg < 1.5 ? STRETCH.z : STRETCH.w;
  vec4 p = mix(A, B, t); vec3 col = mix(C.rgb, D.rgb, t);
  float fly = sin(3.14159 * t);
  vec3 dir = a_r.xyz * 2.0 - 1.0;
  p.xyz += dir * fly * 26.0 * vec3(1.0, .7, 1.3);
  float loose = mix(C.a, D.a, t);
  p.xyz += loose * vec3(sin(u_time * .5 + a_r.x * 40.0), cos(u_time * .4 + a_r.y * 40.0), sin(u_time * .3 + a_r.z * 40.0)) * 2.4;
  float in_ = clamp(u_intro * 1.7 - a_r.y * .7, 0.0, 1.0); in_ = 1.0 - pow(1.0 - in_, 3.0);
  p.xyz += dir * (1.0 - in_) * 90.0; p.w *= in_;
  float stretch = mix(sa, sb, t) * (1.0 - fly) * a_r.w;
  float d2 = dot(p.xy - u_ptr.xy, p.xy - u_ptr.xy);
  float push = u_ptr.w * exp(-d2 / 170.0);
  p.xyz += push * (vec3(normalize(p.xy - u_ptr.xy + .001), 0.0) * 3.0 + vec3(0, 0, sign(p.z + .01) * (4.0 + 9.0 * a_r.x)));
  // only the three faces that point at the eye are drawn
  vec3 s = sign(u_eye - p.xyz);
  vec3 v = a_v.xyz * s * p.w * .5; v.z *= 1.0 + stretch;
  int f = int(a_v.w);
  float lit = f == 1 ? (s.y > 0.0 ? 1.14 : .62) : f == 0 ? (s.x > 0.0 ? .74 : .86) : 1.0;
  v_col = col * lit * (.84 + .22 * a_r.w) + (f == 1 && s.y > 0.0 ? .05 : 0.0) + push * .10;
  gl_Position = u_vp * vec4(p.xyz + v, 1.0);
}`;
const FS = `#version 300 es
precision mediump float; in vec3 v_col; out vec4 o; void main(){ o = vec4(v_col, 1.0); }`;

async function layout(bytes) {
  const rand = rng(7), pos = [0, 1, 2, 3].map(() => new Float32Array(N * 4)), col = [0, 1, 2, 3].map(() => new Uint8Array(N * 4));
  const put = (s, i, x, y, z, w, c, loose = 0) => {
    pos[s].set([x, y, z, w], i * 4);
    col[s].set([c[0], c[1], c[2], loose * 255], i * 4);
  };

  // 0 — mark
  const img = new Image(); img.src = 'assets/mark.svg'; await img.decode();
  let cells, gw, gh = 138;
  for (; gh > 60; gh--) {
    gw = Math.round(gh * 392 / 696);
    const c = document.createElement('canvas'); c.width = gw * 4; c.height = gh * 4;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, gw * 4, gh * 4);
    const d = x.getImageData(0, 0, gw * 4, gh * 4).data; cells = [];
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = ((j * 4 + 2) * gw * 4 + i * 4 + 2) * 4;
      if (d[k + 3] > 128) cells.push([i, j, d[k], d[k + 1], d[k + 2]]);
    }
    if (cells.length * DEPTH <= N * .985) break;
  }
  const slots = cells.length * DEPTH, free = N - slots;
  // spread the loose bytes evenly through the signature
  let used = 0;
  for (let i = 0; i < N; i++) {
    const isFree = Math.floor((i + 1) * free / N) > Math.floor(i * free / N);
    if (isFree || used >= slots) {
      // peeling off the right-hand edge of the bowl and drifting away
      const a = (rand() - .5) * 2.7, far = Math.pow(rand(), 2.6) * 46, y = Math.sin(a) * (47 + far * .5);
      put(0, i, -5 + Math.cos(a) * 43 + far, y + (rand() - .5) * far * .5, (rand() - .5) * (13 + far), .95 - far * .009, ramp(.5 - y / 130), Math.min(1, far / 30));
    } else {
      const c = cells[(used / DEPTH) | 0], z = used % DEPTH; used++;
      put(0, i, c[0] - gw / 2 + .5, gh / 2 - c[1] - .5, z - DEPTH / 2 + .5, .9, [c[2], c[3], c[4]]);
    }
  }
  // 1 — sheet
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i / W) | 0, ec = x < 8 && y < 8, b = bytes[i] / 255;
    const base = ramp(.44 + .4 * (y / H) + b * .3).map((v) => v * (.86 + b * .2));
    const c = ec ? [70, 205, 20] : base;
    put(1, i, x - W / 2 + .5, H / 2 - y - .5, ec ? 9 : 0, ec ? 1 : .86, c);
  }
  // 2 — hypertree. R (32) | FORS (35 x 320) | 17 layers of 67 x 32 WOTS+ and 4 x 32 path
  let i = 0; const GAP = 9.2, y0 = -66;
  for (; i < 32; i++) put(2, i, (i % 4) * 2.2 - 3.3, y0 + 17 * GAP + 8 + (i >> 3) * 2.2, ((i >> 2) & 1) * 2.2 - 1.1, 1.9, GREEN);
  for (let f = 0; f < 35; f++) for (let k = 0; k < 320; k++, i++) {
    const a = f / 35 * 6.2832, r = 68, u = (k & 3) - 1.5, v = ((k >> 2) & 3) - 1.5, y = k >> 4;
    const ca = Math.cos(a), sa = Math.sin(a);
    put(2, i, ca * (r + u * 1.15) - sa * v * 1.15, y0 - 8 - y * 1.2, sa * (r + u * 1.15) + ca * v * 1.15, 1.05, ramp(.93 + y * .003).map((c) => c * (1 - y * .012)));
  }
  for (let l = 0; l < 17; l++) {
    const y = y0 + l * GAP, inner = 40 - l * 2.15, t = 1 - l / 16;
    for (let c = 0; c < 67; c++) for (let k = 0; k < 32; k++, i++) {
      const a = (c + l * .5) / 67 * 6.2832, r = inner + k * (1.02 - l * .008);
      put(2, i, Math.cos(a) * r, y + Math.sin(k / 31 * 3.1416) * 1.2, Math.sin(a) * r, .62 + .85 * (r / 74), ramp(.08 + t * .82).map((v) => v * (.82 + .2 * k / 31)));
    }
    for (let c = 0; c < 4; c++) for (let k = 0; k < 32; k++, i++) {
      const a = c / 4 * 6.2832 + l * .39, r = inner + 1;
      put(2, i, Math.cos(a) * r, y + (k + 1) * GAP / 33, Math.sin(a) * r, .8, NAVY);
    }
  }
  // 3 — digest
  for (let i = 0; i < N; i++) {
    const hero = i % 1558 === 0 ? i / 1558 : -1;
    if (hero >= 0 && hero < 32) {
      const x = hero % 4, y = (hero >> 2) & 3, z = hero >> 4;
      put(3, i, (x - 1.5) * 11, (1.5 - y) * 11, (z - .5) * 11, 9.6, ramp((y + x * .28 + z * .3) / 4));
    } else {
      const u = Math.pow(rand(), .7), a = rand() * 6.2832 + u * 5, r = 46 + u * 150, y = (rand() - .5) * (3 + u * 26);
      put(3, i, Math.cos(a) * r, y - 6, Math.sin(a) * r, .25 + .55 * rand() * (1 - u * .4), ramp(.25 + u * .7).map((c) => c * (1 - u * .45)), .5);
    }
  }
  const r = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) r.set([rand(), rand(), rand(), bytes[i] / 255], i * 4);
  return { pos, col, r };
}

const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param shots camera stops: {s, yaw, pitch, w, h, x, y, z}. s selects the arrangement,
 *   w/h is the world size that must fit the region, xyz the point looked at.
 * @param region () => {x, y, w, h} in 0..1 of the canvas: where the object should sit.
 */
export async function createBytes(canvas, { shots, region, onFrame }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('webgl2 unavailable');
  const bytes = new Uint8Array(await (await fetch('assets/signature.bin')).arrayBuffer());
  if (bytes.length !== N) throw new Error('signature.bin has the wrong length');
  const L = await layout(bytes);

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const U = Object.fromEntries(['u_vp', 'u_eye', 'u_s', 'u_time', 'u_intro', 'u_ptr'].map((n) => [n, gl.getUniformLocation(pr, n)]));
  const attr = (loc, data, type, norm, div) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, type, norm, 0, 0); gl.vertexAttribDivisor(loc, div); };
  attr(0, new Float32Array([1, -1, -1, 0, 1, 1, -1, 0, 1, 1, 1, 0, 1, -1, 1, 0, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1, 1, 1, -1, 1, 1, 1, -1, -1, 1, 2, 1, -1, 1, 2, 1, 1, 1, 2, -1, 1, 1, 2]), gl.FLOAT, false, 0);
  for (let s = 0; s < 4; s++) { attr(1 + s, L.pos[s], gl.FLOAT, false, 1); attr(5 + s, L.col[s], gl.UNSIGNED_BYTE, true, 1); }
  attr(9, L.r, gl.FLOAT, false, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]), gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FOV = 26 * Math.PI / 180, tan = Math.tan(FOV / 2);
  let k = 0, target = 0, intro = still ? 1 : 0, running = false, last = 0, time = 0;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
  let size = [0, 0];
  // Adaptive quality. tier 0 full, 1 one pixel per CSS pixel, 2 draw only when something changes.
  let tier = 0, slow = 0, idle = 0, fence = null, drawnAt = 0;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, tier ? 1 : innerWidth < 800 ? 1.75 : 2);
    size = [canvas.clientWidth, canvas.clientHeight];
    canvas.width = Math.round(size[0] * dpr); canvas.height = Math.round(size[1] * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  function draw() {
    const i = Math.min(shots.length - 2, Math.max(0, Math.floor(k))), f = Math.min(1, Math.max(0, k - i)), a = shots[i], b = shots[i + 1];
    const g = (n) => lerp(a[n], b[n], f);
    const s = g('s'), R = region(), asp = size[0] / size[1];
    const dist = Math.max(g('h') / R.h, g('w') / (R.w * asp)) / 2 / tan;
    const sway = still ? 0 : 1, yaw = g('yaw') + sway * (Math.sin(time * .22) * .13 + ptr.x * .14), pitch = g('pitch') + sway * (Math.sin(time * .17) * .03 - ptr.y * .07);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), T = [g('x'), g('y'), g('z')];
    // view = T(0,0,-dist) Rx(pitch) Ry(yaw) T(-target)
    const Rm = [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];
    const tr = [0, 1, 2].map((r) => -(Rm[r] * T[0] + Rm[3 + r] * T[1] + Rm[6 + r] * T[2])); tr[2] -= dist;
    const V = new Float32Array([Rm[0], Rm[1], Rm[2], 0, Rm[3], Rm[4], Rm[5], 0, Rm[6], Rm[7], Rm[8], 0, tr[0], tr[1], tr[2], 1]);
    const eye = [0, 1, 2].map((c) => T[c] + dist * Rm[c * 3 + 2]);
    const near = Math.max(1, dist - 260), far = dist + 420;
    const ox = (R.x + R.w / 2) * 2 - 1, oy = 1 - (R.y + R.h / 2) * 2;
    const P = new Float32Array([1 / (tan * asp), 0, 0, 0, 0, 1 / tan, 0, 0, -ox, -oy, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]);
    const vp = mul(P, V);
    // pointer ray against the z=0 plane of the arrangement
    let px = 999, py = 999;
    if (ptr.on > .01) {
      const nx = (ptr.x - ox) * tan * asp, ny = (-ptr.y - oy) * tan, d = [0, 1, 2].map((c) => Rm[c * 3] * nx + Rm[c * 3 + 1] * ny - Rm[c * 3 + 2]);
      const t = -eye[2] / d[2]; if (t > 0) { px = eye[0] + d[0] * t; py = eye[1] + d[1] * t; }
    }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.u_vp, false, vp); gl.uniform3fv(U.u_eye, eye);
    gl.uniform1f(U.u_s, s); gl.uniform1f(U.u_time, time); gl.uniform1f(U.u_intro, intro);
    gl.uniform4f(U.u_ptr, px, py, 0, s < 1.4 ? ptr.on * Math.max(0, 1 - Math.abs(s - Math.round(s)) * 6) : 0);
    gl.drawElementsInstanced(gl.TRIANGLES, 18, gl.UNSIGNED_BYTE, 0, N);
    onFrame?.({ k, s, project: ([x, y, z]) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * .5 + .5) * size[0], (.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * .5) * size[1]]; } });
  }
  function frame(now) {
    if (!running) return;
    // rAF keeps ticking when the GPU falls behind, so wait on a fence and time that instead
    if (fence) {
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) { requestAnimationFrame(frame); return; }
      gl.deleteSync(fence); fence = null;
      const cost = performance.now() - drawnAt;
      if (tier < 2) {
        slow = cost > 45 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 14 || cost > 400) { tier = cost > 160 ? 2 : tier + 1; slow = 0; resize(); if (tier === 2) intro = 1; }
      }
    }
    const raw = now - last, dt = Math.min(.05, Math.max(0, raw / 1000)); last = now;
    if (tier < 2) time += dt;
    if (canvas.clientWidth !== size[0] || canvas.clientHeight !== size[1]) { resize(); idle = 0; }
    const moving = Math.abs(k - target) > .0015 || intro < 1;
    if (tier === 2 || still) {
      if (tier === 2) ptr.ton = 0;
      idle = moving ? 0 : idle + 1;
      if (idle > 2) { requestAnimationFrame(frame); return; }
      if (tier === 2 && moving) k = Math.abs(k - target) < .02 ? target : lerp(k, target, .5);
    }
    const e = 1 - Math.exp(-dt * 7);
    k = still ? target : lerp(k, target, e); intro = Math.min(1, intro + dt / 1.9);
    ptr.x = lerp(ptr.x, ptr.tx, e); ptr.y = lerp(ptr.y, ptr.ty, e); ptr.on = lerp(ptr.on, ptr.ton, e);
    draw(); drawnAt = performance.now(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    requestAnimationFrame(frame);
  }
  if (!still && matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); ptr.tx = (e.clientX - r.left) / r.width * 2 - 1; ptr.ty = (e.clientY - r.top) / r.height * 2 - 1; ptr.ton = 1; }, { passive: true });
    document.addEventListener('pointerleave', () => { ptr.ton = 0; });
  }
  resize();
  return {
    set(v, jump) { target = Math.min(shots.length - 1, Math.max(0, v)); if (jump) k = target; },
    start() { if (!running) { running = true; idle = 0; last = performance.now(); requestAnimationFrame(frame); } },
    stop() { running = false; },
    finishIntro() { intro = 1; },
  };
}
