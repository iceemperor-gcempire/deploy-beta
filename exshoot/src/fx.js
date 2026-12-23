// 교전 연출 (#392) — 총구 화염·예광탄·탄피·착탄·폭발·먼지. 파티클 전부를 인스턴스 메시 **하나**(드로콜 1, 셰이더 1)로 그린다.
// 광원·재질을 레이드 중에 만들지 않는다(셰이더 재컴파일 방지 — docs/graphics-overhaul.md #387).
import * as THREE from 'three';

const MAX = 900, TILE = { smoke: 0, glow: 4, flash: 5, star: 6, streak: 7, chip: 8, shell: 9, leaf: 10, ring: 11, fire: 12 };
const rand = (a, b) => a + Math.random() * (b - a);

function makeAtlas() { // 4×4 칸. RGB = 음영, A = 모양
  const T = 128, N = T * 4, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), D = img.data;
  const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h); return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v; };
  const fbm = (x, y, s) => noise(x, y, s) * 0.5 + noise(x * 2.1, y * 2.1, s + 1) * 0.27 + noise(x * 4.3, y * 4.3, s + 2) * 0.15 + noise(x * 8.7, y * 8.7, s + 3) * 0.08;
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let t = 0; t < 16; t++) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const u = (x + 0.5) / T * 2 - 1, v = 1 - (y + 0.5) / T * 2, r = Math.hypot(u, v), an = Math.atan2(v, u); let s = 1, a = 0;
    if (t < 4) { const n = fbm(u * 2.2 + 7, v * 2.2 + 3, t * 11); a = ss(1.0, 0.25, r + (n - 0.5) * 0.95) * ss(0.12, 0.62, n + 0.22); s = 0.62 + 0.38 * ss(-0.7, 0.8, v * 0.6 + (fbm(u * 3 + 2, v * 3 + 9, t * 5 + 1) - 0.5) * 1.8); }
    else if (t === TILE.glow) a = Math.pow(Math.max(0, 1 - r), 2.2);
    else if (t === TILE.flash) { const n = fbm(u * 3, v * 5, 41), w = 0.42 * Math.sin(Math.min(1, Math.max(0, (u + 1) / 2)) * Math.PI) * (0.6 + 0.8 * n); a = ss(w, w * 0.15, Math.abs(v)) * ss(1.0, 0.4, u) * ss(-1.0, -0.85, u); s = 0.7 + 0.3 * (1 - (u + 1) / 2); } // 총구 옆모습: 왼쪽 = 총구
    else if (t === TILE.star) { const n = fbm(Math.cos(an) * 2.4 + 5, Math.sin(an) * 2.4 + 5, 23), k = 0.34 + 0.75 * Math.pow(n, 1.6); a = Math.pow(ss(k, 0, r), 1.5); } // 불규칙한 불꽃 뭉치 — 뾰족한 별은 만화처럼 보인다
    else if (t === TILE.streak) a = Math.pow(Math.max(0, 1 - Math.abs(v)), 2.4) * ss(-1, -0.1, u) * ss(1.0, 0.86, u);
    else if (t === TILE.chip) { a = ss(0.62, 0.5, r + (noise(an * 1.6 + 9, 1, 5) - 0.5) * 0.5); s = 0.55 + 0.45 * ss(-0.5, 0.5, v + u * 0.4); }
    else if (t === TILE.shell) { a = Math.abs(u) < 0.8 && Math.abs(v) < 0.3 ? 1 : 0; s = 0.55 + 0.45 * ss(-0.3, 0.12, v) - (u < -0.62 ? 0.25 : 0); }
    else if (t === TILE.leaf) { const w = 0.42 * Math.sqrt(Math.max(0, 1 - u * u)); a = ss(w, w * 0.8, Math.abs(v)); s = 0.75 + 0.25 * ss(0, 0.1, Math.abs(v)); }
    else if (t === TILE.ring) a = ss(0.6, 0.86, r) * ss(1.0, 0.9, r);
    else { const n = fbm(u * 2.6 + t, v * 2.6, t * 7); a = ss(1.0, 0.2, r + (n - 0.5) * 1.1); s = 0.45 + 0.75 * n; }
    const p = ((Math.floor(t / 4) * T + y) * N + (t % 4) * T + x) * 4, edge = (x < 2 || y < 2 || x > T - 3 || y > T - 3) ? 0 : 1; D[p] = D[p + 1] = D[p + 2] = Math.min(255, s * 255); D[p + 3] = Math.max(0, Math.min(1, a)) * 255 * edge;
  }
  const tex = new THREE.DataTexture(new Uint8Array(D.buffer), N, N); tex.flipY = false; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 2; tex.needsUpdate = true; return tex;
}

// 착탄 재질별 모양: [먼지색, 먼지 개수, 파편색, 파편 개수, 불꽃 개수]
const SURF = {
  concrete: [[0.60, 0.57, 0.53], 5, [0.42, 0.40, 0.38], 7, 3], dirt: [[0.40, 0.31, 0.22], 6, [0.24, 0.18, 0.12], 9, 0], metal: [[0.42, 0.42, 0.44], 2, [0.3, 0.3, 0.32], 2, 12],
  wood: [[0.50, 0.40, 0.28], 3, [0.46, 0.32, 0.18], 9, 0], leaf: [[0.30, 0.34, 0.20], 1, [0.24, 0.36, 0.12], 7, 0], cloth: [[0.55, 0.50, 0.48], 3, [0.42, 0.10, 0.10], 6, 0], armor: [[0.45, 0.45, 0.46], 2, [0.2, 0.2, 0.2], 3, 9],
};

export function createFX(scene, camera, { groundH, mobile = false }) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const mk = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const aPos = mk('iPos', 3), aAxis = mk('iAxis', 3), aDat = mk('iDat', 4), aCol = mk('iCol', 4); // iDat = 크기, 회전, 칸, 늘임(>0 이면 축 방향 길이) / iCol = rgb(미리 곱함), 가림
  const U = { tAtlas: { value: makeAtlas() }, fogCol: { value: new THREE.Color() }, fogNF: { value: new THREE.Vector2(60, 260) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `
      attribute vec3 iPos, iAxis; attribute vec4 iDat, iCol; varying vec2 vUv; varying vec4 vCol; varying float vD;
      void main() {
        vec4 mv = viewMatrix * vec4(iPos, 1.0); vec2 p = position.xy;
        if (iDat.w > 0.0) {                                                         // 축을 따라 늘인 판(예광탄·화염·탄피): 화면을 향하되 축은 지킨다
          vec3 ax = (viewMatrix * vec4(iAxis, 0.0)).xyz; vec3 sd = cross(ax, normalize(mv.xyz)); float sl = length(sd); sd = sl > 1e-3 ? sd / sl : vec3(1.0, 0.0, 0.0);
          mv.xyz += ax * p.x * iDat.w + sd * p.y * iDat.x;
        } else { float c = cos(iDat.y), s = sin(iDat.y); mv.xy += vec2(p.x * c - p.y * s, p.x * s + p.y * c) * iDat.x; }
        vD = -mv.z; vCol = iCol; float t = floor(iDat.z + 0.5);
        vUv = (vec2(mod(t, 4.0), floor(t / 4.0)) + vec2(uv.x, 1.0 - uv.y)) / 4.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D tAtlas; uniform vec3 fogCol; uniform vec2 fogNF; varying vec2 vUv; varying vec4 vCol; varying float vD;
      void main() {
        vec4 t = texture2D(tAtlas, vUv); float a = t.a * smoothstep(0.15, 0.9, vD); if (a < 0.004) discard;
        float f = smoothstep(fogNF.x, fogNF.y, vD);
        gl_FragColor = vec4(mix(vCol.rgb * t.rgb, fogCol * vCol.a, f) * a, vCol.a * a);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.raycast = () => {}; mesh.name = 'fx'; g.instanceCount = 1; scene.add(mesh);
  const P = [], v = new THREE.Vector3(), dirV = new THREE.Vector3(), cp = new THREE.Vector3();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let trauma = 0, shakeT = 0, light = 1, sunTint = [1, 1, 1], dustAcc = 0; const stats = { spawned: 0, peak: 0, dropped: 0 };
  // p: 위치, vel, life, s0→s1 크기, col, a 불투명도, add 가산 비율(1 = 빛), tile, grav, drag, rot, spin, len(축 길이), bounce, lag(지연)
  function add(o) {
    if (P.length >= MAX) { stats.dropped++; return null; }
    const q = Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 0.1, s1: 0.1, r: 1, g: 1, b: 1, a: 1, add: 0, tile: 0, grav: 0, drag: 0, rot: rand(0, 6.28), spin: 0, len: 0, ax: null, bounce: false, fin: 0.06, lag: 0, lit: true }, o);
    P.push(q); stats.spawned++; if (P.length > stats.peak) stats.peak = P.length; return q;
  }
  const at = (p) => ({ x: p.x, y: p.y, z: p.z });
  const cone = (d, spread, sp) => ({ vx: (d.x + rand(-spread, spread)) * sp, vy: (d.y + rand(-spread, spread)) * sp, vz: (d.z + rand(-spread, spread)) * sp });
  const fx = {
    mesh, stats, get count() { return P.length; }, get trauma() { return trauma; },
    setLook(sunColor, sunI, fogColor, near, far) { U.fogCol.value.copy(fogColor); U.fogNF.value.set(near, far); light = 0.30 + sunI * 0.17; sunTint = [sunColor.r * 0.5 + 0.5, sunColor.g * 0.5 + 0.5, sunColor.b * 0.5 + 0.5]; },
    shake(a) { if (!still) trauma = Math.min(1, trauma + a); },
    shakeFrom(p, a, r) { fx.shake(a * Math.max(0, 1 - camera.position.distanceTo(p) / r)); },
    applyShake(dt) { // 카메라를 정한 뒤 부른다. 회전만 흔든다 — 위치를 흔들면 벽을 뚫는다
      if (trauma <= 0) return; trauma = Math.max(0, trauma - dt * 1.5); shakeT += dt; const k = trauma * trauma, s = shakeT;
      camera.rotation.x += k * 0.035 * Math.sin(s * 47 + 1.3) * Math.cos(s * 31); camera.rotation.y += k * 0.03 * Math.sin(s * 41 + 4.1) * Math.cos(s * 23 + 2); camera.rotation.z += k * 0.05 * Math.sin(s * 37);
    },
    muzzle(p, d, { silenced = false, big = 1 } = {}) {
      dirV.copy(d).normalize(); const ax = dirV.clone();
      if (!silenced) {
        const L = rand(0.42, 0.62) * big;
        add({ ...at(v.copy(p).addScaledVector(ax, L * 0.46)), ax, len: L, s0: 0.26 * big, s1: 0.34 * big, life: 0.05, tile: TILE.flash, r: 9, g: 5.2, b: 1.9, add: 1, fin: 0, lit: false });
        add({ ...at(v.copy(p).addScaledVector(ax, 0.06)), s0: rand(0.26, 0.36) * big, s1: 0.42 * big, life: 0.045, tile: TILE.star, r: 9, g: 5.8, b: 2.4, add: 1, fin: 0, lit: false });
        add({ ...at(p), s0: 0.9 * big, s1: 0.7, life: 0.06, tile: TILE.glow, r: 1.5, g: 0.75, b: 0.25, a: 0.5, add: 1, fin: 0, lit: false });
        for (let i = 0; i < 2; i++) add({ ...at(p), ...cone(ax, 0.22, rand(7, 14)), life: rand(0.06, 0.14), s0: 0.012, s1: 0.006, len: 0.14, tile: TILE.streak, r: 8, g: 4, b: 1.2, add: 1, fin: 0, lit: false });
      }
      for (let i = 0; i < 2; i++) add({ ...at(v.copy(p).addScaledVector(ax, 0.1 + i * 0.12)), ...cone(ax, 0.12, rand(0.7, 1.6)), life: rand(0.45, 0.8), s0: 0.08, s1: rand(0.4, 0.6), tile: i, r: 0.7, g: 0.7, b: 0.72, a: silenced ? 0.10 : 0.16, drag: 3, grav: -0.5, spin: rand(-1, 1) });
    },
    shell(p, right) { add({ ...at(p), vx: right.x * rand(1.6, 2.6), vy: rand(1.7, 2.6), vz: right.z * rand(1.6, 2.6), ax: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), len: 0.045, s0: 0.017, s1: 0.017, life: 1.6, tile: TILE.shell, r: 0.95, g: 0.66, b: 0.25, grav: 11, spin: 16, bounce: true, fin: 0 }); },
    tracer(a, b, enemy) { const L = Math.min(16, a.distanceTo(b)); if (L < 0.3) return; const ax = v.copy(b).sub(a).normalize().clone(); v.copy(b).addScaledVector(ax, -L / 2); add({ ...at(v), ax, len: L, s0: 0.05, s1: 0.03, life: 0.07, tile: TILE.streak, r: enemy ? 6 : 5, g: enemy ? 2.5 : 4, b: enemy ? 0.8 : 2, a: 0.9, add: 1, fin: 0, lit: false }); },
    impact(p, n, kind = 'concrete') {
      const S = SURF[kind] || SURF.concrete, d = camera.position.distanceTo(p); if (d > 110) return; const k = d > 45 ? 0.5 : 1, [dc, dn, cc, cn, sn] = S;
      for (let i = 0; i < Math.ceil(dn * k); i++) { const f = i / dn; add({ ...at(p), ...cone(n, 0.45, rand(0.5, 2.6) * (1 - f * 0.5)), life: rand(0.5, 1.15), s0: 0.07, s1: rand(0.35, 0.75), tile: i % 4, r: dc[0], g: dc[1], b: dc[2], a: 0.5, drag: 4.2, grav: 0.25, spin: rand(-1.2, 1.2), fin: 0.02 }); }
      for (let i = 0; i < Math.ceil(cn * k); i++) add({ ...at(p), ...cone(n, 0.7, rand(1.5, 5)), life: rand(0.45, 0.95), s0: rand(0.015, 0.045), s1: 0.012, tile: kind === 'leaf' ? TILE.leaf : TILE.chip, r: cc[0], g: cc[1], b: cc[2], grav: kind === 'leaf' ? 2.5 : 12, drag: kind === 'leaf' ? 3 : 0.4, spin: rand(-14, 14), bounce: true, fin: 0 });
      for (let i = 0; i < Math.ceil(sn * k); i++) add({ ...at(p), ...cone(n, 0.75, rand(3, 9)), life: rand(0.10, 0.32), s0: 0.016, s1: 0.006, len: 0.16, tile: TILE.streak, r: 9, g: 5, b: 1.6, add: 1, grav: 10, fin: 0, bounce: true, lit: false });
      if (sn) add({ ...at(v.copy(p).addScaledVector(n, 0.03)), s0: 0.32, s1: 0.1, life: 0.05, tile: TILE.glow, r: 5, g: 3, b: 1.2, add: 1, fin: 0, lit: false });
    },
    explosion(p, scale = 1) {
      const gy = groundH(p.x, p.z), y = Math.max(p.y, gy + 0.3), o = { x: p.x, y, z: p.z }, K = scale;
      add({ ...o, y: y + 0.5, s0: 3.5 * K, s1: 9 * K, life: 0.13, tile: TILE.glow, r: 9, g: 6, b: 3, add: 1, fin: 0, lit: false });
      add({ ...o, y: y + 0.4, s0: 1.0, s1: 9 * K, life: 0.16, tile: TILE.ring, r: 0.8, g: 0.75, b: 0.65, a: 0.09, add: 1, fin: 0, lit: false });
      for (let i = 0; i < 22; i++) { const a = rand(0, 6.28), e = rand(0.05, 1.4), sp = rand(3, 15) * K; add({ ...o, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp, vz: Math.sin(a) * Math.cos(e) * sp, life: rand(0.32, 0.62), s0: rand(0.9, 1.5) * K, s1: rand(2.6, 4.2) * K, tile: TILE.fire + (i % 4), r: 7, g: 3.4, b: 0.7, add: 0.75, drag: 5, spin: rand(-2, 2), fin: 0, fire: true, lit: false }); }
      for (let i = 0; i < 32; i++) { const a = rand(0, 6.28), e = rand(0.25, 1.5), sp = rand(2, 11) * K; add({ ...o, y: y + 0.2, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp, vz: Math.sin(a) * Math.cos(e) * sp, life: rand(2.2, 5.0), s0: rand(1.2, 1.9) * K, s1: rand(4.0, 7.0) * K, tile: i % 4, r: 0.17, g: 0.16, b: 0.155, a: 0.85, drag: 2.6, grav: -0.55, spin: rand(-0.6, 0.6), lag: rand(0.03, 0.18), fin: 0.12 }); }
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + rand(-0.1, 0.1), sp = rand(6, 11) * K; add({ x: p.x, y: gy + 0.25, z: p.z, vx: Math.cos(a) * sp, vy: rand(0.2, 1.1), vz: Math.sin(a) * sp, life: rand(0.9, 1.9), s0: 0.8, s1: rand(2.6, 4.0) * K, tile: i % 4, r: 0.46, g: 0.40, b: 0.33, a: 0.55, drag: 4.4, spin: rand(-1, 1), fin: 0.05 }); }
      for (let i = 0; i < 26; i++) { const a = rand(0, 6.28), e = rand(0.25, 1.4), sp = rand(6, 17) * K; const c = { ...o, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp, vz: Math.sin(a) * Math.cos(e) * sp, fin: 0, bounce: true }; if (i < 14) add({ ...c, life: rand(0.35, 1.0), s0: 0.05, s1: 0.015, len: 0.42, tile: TILE.streak, r: 9, g: 4.2, b: 1.1, add: 1, grav: 13, lit: false }); else add({ ...c, life: rand(0.9, 1.7), s0: rand(0.05, 0.14), s1: 0.05, tile: TILE.chip, r: 0.16, g: 0.14, b: 0.12, grav: 16, spin: rand(-14, 14) }); }
      fx.shakeFrom(p, 1.0, 42 * K);
    },
    signal(p, col, dt, st) { // 탈출 지점 신호탄 연기 — 가까이 있을 때만
      const d = Math.hypot(camera.position.x - p.x, camera.position.z - p.z); if (d > 130) return; st.t = (st.t || 0) + dt; const step = d > 60 ? 0.42 : 0.24;
      while (st.t > step) { st.t -= step; add({ x: p.x + rand(-0.08, 0.08), y: p.y + 0.15, z: p.z, vx: 0.55 + rand(-0.2, 0.2), vy: rand(1.5, 2.1), vz: 0.25 + rand(-0.2, 0.2), life: rand(3.6, 5), s0: 0.25, s1: rand(2.2, 3.2), tile: Math.floor(rand(0, 4)), r: col.r * 0.8 + 0.08, g: col.g * 0.8 + 0.08, b: col.b * 0.8 + 0.08, a: 0.36, drag: 0.12, spin: rand(-0.5, 0.5), fin: 0.25 }); }
      add({ x: p.x, y: p.y + 0.12, z: p.z, s0: rand(0.35, 0.6), s1: 0.3, life: 0.03, tile: TILE.star, r: col.r * 6 + 1, g: col.g * 6 + 1, b: col.b * 6 + 1, add: 1, fin: 0, lit: false });
    },
    motes(dt) { // 햇빛에 떠다니는 먼지 — 화면이 멈춰 보이지 않게
      if (mobile) return; dustAcc += dt * 9; camera.getWorldDirection(dirV);
      while (dustAcc > 1) { dustAcc -= 1; const r = rand(2, 13), a = Math.atan2(dirV.x, dirV.z) + rand(-0.9, 0.9), x = camera.position.x + Math.sin(a) * r, z = camera.position.z + Math.cos(a) * r, y = Math.max(groundH(x, z) + 0.2, camera.position.y + rand(-1.4, 1.6)); add({ x, y, z, vx: rand(0, 0.25), vy: rand(-0.06, 0.05), vz: rand(-0.05, 0.15), life: rand(3, 6), s0: rand(0.012, 0.024), s1: 0.016, tile: TILE.glow, r: 0.9, g: 0.85, b: 0.72, a: 0.5, add: 0.8, fin: 1.0 }); }
    },
    clear() { P.length = 0; trauma = 0; g.instanceCount = 1; aPos.array.fill(0); aDat.array.fill(0); aPos.needsUpdate = aDat.needsUpdate = true; },
    update(dt) {
      cp.copy(camera.position);
      for (let i = P.length - 1; i >= 0; i--) {
        const q = P[i]; if (q.lag > 0) { q.lag -= dt; q.d = 0; continue; }
        q.t += dt; if (q.t >= q.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
        q.vy -= q.grav * dt; if (q.drag) { const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy *= k; q.vz *= k; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.spin * dt;
        if (q.bounce && q.vy < 0) { const gy = groundH(q.x, q.z) + 0.02; if (q.y < gy && q.y > gy - 0.6) { q.y = gy; q.vy *= -0.32; q.vx *= 0.5; q.vz *= 0.5; q.spin *= 0.4; if (Math.abs(q.vy) < 0.4) { q.vy = 0; q.spin = 0; } } }
        q.d = (q.x - cp.x) ** 2 + (q.y - cp.y) ** 2 + (q.z - cp.z) ** 2;
      }
      P.sort((a, b) => b.d - a.d); // 먼 것부터
      let n = 0;
      for (const q of P) {
        if (q.lag > 0) continue; const k = q.t / q.life, e = 1 - (1 - k) * (1 - k), s = q.s0 + (q.s1 - q.s0) * e, i3 = n * 3, i4 = n * 4;
        aPos.array[i3] = q.x; aPos.array[i3 + 1] = q.y; aPos.array[i3 + 2] = q.z;
        if (q.len) { let x, y, z; if (q.ax && !q.spin) { x = q.ax.x; y = q.ax.y; z = q.ax.z; } else if (q.ax) { const c = Math.cos(q.rot), w = Math.sin(q.rot); x = q.ax.x * c - q.ax.y * w; y = q.ax.x * w + q.ax.y * c; z = q.ax.z; } else { const l = Math.hypot(q.vx, q.vy, q.vz) || 1; x = q.vx / l; y = q.vy / l; z = q.vz / l; } aAxis.array[i3] = x; aAxis.array[i3 + 1] = y; aAxis.array[i3 + 2] = z; }
        aDat.array[i4] = s; aDat.array[i4 + 1] = q.rot; aDat.array[i4 + 2] = q.tile; aDat.array[i4 + 3] = q.len || 0;
        const fade = Math.min(1, q.fin ? q.t / q.fin : 1) * (q.add >= 1 && q.life < 0.1 ? 1 - k * 0.6 : Math.min(1, (1 - k) * 1.7)), a = q.a * fade; let r = q.r, gg = q.g, b = q.b;
        if (q.fire) { const c = Math.max(0, 1 - k * 1.25); r = 0.12 + r * c * c; gg = 0.09 + gg * c * c * (0.45 + 0.55 * c); b = 0.07 + b * c * c * c; }
        if (q.lit) { r *= light * sunTint[0]; gg *= light * sunTint[1]; b *= light * sunTint[2]; }
        aCol.array[i4] = r * a; aCol.array[i4 + 1] = gg * a; aCol.array[i4 + 2] = b * a; aCol.array[i4 + 3] = a * (1 - q.add); n++;
      }
      if (!n) { aDat.array[0] = 0; aDat.array[3] = 0; n = 1; }
      g.instanceCount = n;
      for (const [A, w] of [[aPos, 3], [aAxis, 3], [aDat, 4], [aCol, 4]]) { A.clearUpdateRanges(); A.addUpdateRange(0, n * w); A.needsUpdate = true; }
    },
  };
  return fx;
}
