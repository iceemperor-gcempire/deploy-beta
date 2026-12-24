// 적 길 찾기 (#378) — 충돌체(OBB)와 지형에서 층이 있는 보행 격자를 만들고, 프레임 예산 안에서 A* 를 나눠 돌린다.
// 규칙은 게임의 이동 규칙(main.js resolveHorizontal: 스텝업 0.55 m, 몸통 0.1~1.7 m)과 같아야 한다.
// 한 칸(CELL)에 바닥이 여러 개일 수 있다(1층·2층·옥상). 이웃 칸과의 높이 차가 STEP 이하일 때만 이으므로 그래프는 무방향이고, 뛰어내리는 길은 없다.
export const NAV = { CELL: 0.25, R: 0.4, STEP: 0.55, LOW: 0.1, H: 1.7 };
const BUCKET = 2; // 충돌체를 나눠 담는 칸 (m)

export function buildNav(colliders, terrainH, half) {
  const t0 = performance.now(), { CELL, R, STEP, LOW, H } = NAV;
  const W = half - 2, N = Math.floor(W * 2 / CELL) + 1, NB = Math.ceil((W * 2 + CELL) / BUCKET), per = Math.round(BUCKET / CELL);
  const buckets = Array.from({ length: NB * NB }, () => null);
  const bi = (v) => Math.floor((v + W) / BUCKET);
  for (const b of colliders) {
    const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz + R, ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz + R;
    for (let i = Math.max(0, bi(b.cx - ex)); i <= Math.min(NB - 1, bi(b.cx + ex)); i++) for (let j = Math.max(0, bi(b.cz - ez)); j <= Math.min(NB - 1, bi(b.cz + ez)); j++) (buckets[i * NB + j] || (buckets[i * NB + j] = [])).push(b);
  }
  const inside = (b, x, z) => { const dx = x - b.cx, dz = z - b.cz; return Math.abs(b.c * dx - b.s * dz) < b.hx + R && Math.abs(b.s * dx + b.c * dz) < b.hz + R; };

  // ── 바닥 후보: 지형 또는 충돌체 윗면. 그 높이에 섰을 때 몸이 걸리거나 더 올라서지는 것이 없으면 설 수 있는 자리다.
  const start = new Int32Array(N * N + 1);
  let ys = new Float32Array(N * N * 2), n = 0;
  const ground = new Float32Array(N * N), hit = [], cand = [];
  for (let ix = 0; ix < N; ix++) {
    const x = ix * CELL - W, bx = Math.min(NB - 1, Math.floor(ix / per)) * NB;
    for (let iz = 0; iz < N; iz++) {
      const z = iz * CELL - W, col = ix * N + iz, gy = ground[col] = terrainH(x, z), list = buckets[bx + Math.min(NB - 1, Math.floor(iz / per))];
      start[col] = n; hit.length = cand.length = 0;
      if (list) for (const b of list) if (b.maxY > gy && inside(b, x, z)) { hit.push(b); cand.push(b.maxY); }
      cand.push(gy); if (cand.length > 1) cand.sort((p, q) => p - q);
      if (n + cand.length > ys.length) { const t = new Float32Array(ys.length * 2); t.set(ys); ys = t; }
      for (let k = 0; k < cand.length; k++) {
        const y = cand[k]; if (k && y - cand[k - 1] < 1e-4) continue;
        let ok = true; for (const b of hit) if (b.maxY > y + 1e-3 && b.maxY >= y + LOW && b.minY <= y + H) { ok = false; break; }
        if (!ok) continue;
        if (n > start[col] && y - ys[n - 1] < LOW) ys[n - 1] = y; else ys[n++] = y; // 거의 같은 높이의 겹판은 위의 것 하나로
      }
    }
  }
  start[N * N] = n; ys = ys.slice(0, n);
  const colOf = new Int32Array(n); for (let c = 0; c < N * N; c++) for (let k = start[c]; k < start[c + 1]; k++) colOf[k] = c;
  const nx = (k) => Math.floor(colOf[k] / N) * CELL - W, nz = (k) => (colOf[k] % N) * CELL - W;
  const nodeNear = (c, y) => { let best = -1, bd = STEP; for (let k = start[c]; k < start[c + 1]; k++) { const d = Math.abs(ys[k] - y); if (d <= bd) { bd = d; best = k; } } return best; };

  // ── 이웃 8방향. 대각선은 양옆이 모두 열려 있고 그 높이와도 이어질 때만(벽 모서리나 단 모서리를 가로지르지 않게)
  const diag = (p, q, c, y) => { if (p < 0 || q < 0) return -1; const m = nodeNear(c, y); return m >= 0 && Math.abs(ys[m] - ys[p]) <= STEP && Math.abs(ys[m] - ys[q]) <= STEP ? m : -1; };
  const nb = new Int32Array(8);
  const neighbors = (k) => { // 순서: +x, -x, +z, -z, 대각 4 — 없으면 -1
    const c = colOf[k], ix = Math.floor(c / N), iz = c % N, y = ys[k];
    nb[0] = ix < N - 1 ? nodeNear(c + N, y) : -1; nb[1] = ix > 0 ? nodeNear(c - N, y) : -1; nb[2] = iz < N - 1 ? nodeNear(c + 1, y) : -1; nb[3] = iz > 0 ? nodeNear(c - 1, y) : -1;
    nb[4] = diag(nb[0], nb[2], c + N + 1, y); nb[5] = diag(nb[0], nb[3], c + N - 1, y); nb[6] = diag(nb[1], nb[2], c - N + 1, y); nb[7] = diag(nb[1], nb[3], c - N - 1, y);
  };

  // ── 이어진 덩어리. 가장 큰 덩어리(바깥 땅)만 쓴다 — 목표가 늘 닿을 수 있는 자리라 A* 가 헛되이 전체를 훑지 않는다
  const comp = new Int32Array(n).fill(-1), stack = new Int32Array(n); let main = -1, mainSize = 0, comps = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue;
    let sp = 0, size = 0; stack[sp++] = s; comp[s] = comps;
    while (sp) { const k = stack[--sp]; size++; neighbors(k); for (let d = 0; d < 4; d++) { const m = nb[d]; if (m >= 0 && comp[m] < 0) { comp[m] = comps; stack[sp++] = m; } } }
    if (size > mainSize) { mainSize = size; main = comps; } comps++;
  }
  const upper = []; for (let k = 0; k < n; k++) if (comp[k] === main && ys[k] > ground[colOf[k]] + 2) { neighbors(k); if (nb.every((m) => m >= 0)) upper.push(k); } // 난간·계단 끝에 걸친 칸은 목적지로 쓰지 않는다
  const blocked = new Uint8Array(n); let blockedList = [];
  const penal = new Uint8Array(n); // 적이 실제로 끼인 자리의 가산 비용 (맵을 다시 만들 때까지 남는다)
  const usable = (k) => k >= 0 && comp[k] === main && !blocked[k];

  // (x, y, z) 에서 가장 가까운 닿을 수 있는 칸. 높이 차는 무겁게 봐서 아래층으로 잡히지 않게 한다
  function snap(x, y, z, maxR = 4) {
    const ix = Math.round((x + W) / CELL), iz = Math.round((z + W) / CELL), max = Math.ceil(maxR / CELL); let best = -1, bs = Infinity;
    for (let r = 0; r <= max && r * CELL < bs; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += (Math.abs(i) === r ? 1 : 2 * r || 1)) {
      const a = ix + i, b = iz + j; if (a < 0 || b < 0 || a >= N || b >= N) continue; const c = a * N + b;
      for (let k = start[c]; k < start[c + 1]; k++) { if (!usable(k)) continue; const s = Math.hypot(i, j) * CELL + Math.abs(ys[k] - y) * 3; if (s < bs) { bs = s; best = k; } }
    }
    return best;
  }
  // 칸 a → b 직선으로 걸어갈 수 있나 (높이를 이어 가며)
  function lineClear(a, b) {
    const ca = colOf[a], cb = colOf[b], x0 = Math.floor(ca / N), z0 = ca % N, dx = Math.floor(cb / N) - x0, dz = cb % N - z0, steps = Math.max(Math.abs(dx), Math.abs(dz)) * 2; let k = a, pc = ca;
    for (let i = 1; i <= steps; i++) {
      const c = Math.round(x0 + dx * i / steps) * N + Math.round(z0 + dz * i / steps); if (c === pc) continue; pc = c;
      k = nodeNear(c, ys[k]); if (!usable(k)) return false;
    }
    return Math.abs(ys[k] - ys[b]) < STEP && walkWide(nx(a), ys[a], nz(a), nx(b), ys[b], nz(b));
  }
  function walkWide(x0, y0, z0, x1, y1, z1) { // 가운데와 좌우 8 cm — 모서리를 아슬아슬하게 스치는 직선은 조금만 어긋나도 막힌다
    const d = Math.hypot(x1 - x0, z1 - z0) || 1, ox = (z1 - z0) / d * 0.08, oz = (x0 - x1) / d * 0.08;
    return walkExact(x0, y0, z0, x1, y1, z1) && walkExact(x0 + ox, y0, z0 + oz, x1 + ox, y1, z1 + oz) && walkExact(x0 - ox, y0, z0 - oz, x1 - ox, y1, z1 - oz);
  }
  // 격자 판정은 반 칸까지 어긋난다 — 계단·단 모서리를 자르지 않게 충돌체로 0.1 m 마다 실제로 걸어 본다
  function walkExact(x0, y0, z0, x1, y1, z1) {
    const m = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1); let y = y0;
    for (let i = 1; i <= m; i++) {
      const x = x0 + (x1 - x0) * i / m, z = z0 + (z1 - z0) * i / m; let py = Math.max(y, terrainH(x, z)); if (py - y > STEP) return false;
      for (let k = 0; k < 3; k++) { const u = support(x, z, py, STEP); if (u <= py + 1e-3) break; py = u; }
      const list = buckets[bi(x) * NB + bi(z)]; if (list) for (const b of list) if (b.maxY >= py + LOW && b.minY <= py + H && inside(b, x, z)) return false;
      const s = support(x, z, py); if (s < y - STEP) return false; y = s;
    }
    return Math.abs(y - y1) < LOW + 0.05;
  }

  // ── A* (한 번에 하나, 제너레이터로 나눠 실행)
  const g = new Float32Array(n), par = new Int32Array(n), stamp = new Uint32Array(n), done = new Uint32Array(n); let run = 0;
  let hk = new Int32Array(4096), hf = new Float32Array(4096), hn = 0;
  const push = (k, f) => {
    if (hn === hk.length) { const a = new Int32Array(hn * 2), b = new Float32Array(hn * 2); a.set(hk); b.set(hf); hk = a; hf = b; }
    let i = hn++; while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hk[i] = hk[p]; hf[i] = hf[p]; i = p; } hk[i] = k; hf[i] = f;
  };
  const pop = () => {
    const top = hk[0], k = hk[--hn], f = hf[hn]; let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; hk[i] = hk[c]; hf[i] = hf[c]; i = c; }
    hk[i] = k; hf[i] = f; return top;
  };
  function* search(a, b) {
    const id = ++run, tx = Math.floor(colOf[b] / N), tz = colOf[b] % N, ty = ys[b]; hn = 0;
    const h = (k) => { const c = colOf[k], p = Math.abs(Math.floor(c / N) - tx), q = Math.abs(c % N - tz); return (Math.max(p, q) + 0.414 * Math.min(p, q) + Math.abs(ys[k] - ty) * 2) * 1.25; }; // 조금 욕심내어 넓은 마당에서 덜 훑는다
    g[a] = 0; par[a] = -1; stamp[a] = id; push(a, h(a)); let count = 0, found = false;
    while (hn) {
      const k = pop(); if (done[k] === id) continue; done[k] = id; if (k === b) { found = true; break; }
      if ((++count & 127) === 0) yield;
      neighbors(k); let miss = 0; for (let d = 0; d < 8; d++) if (nb[d] < 0) miss++;
      const wall = miss ? 1.35 : 1; // 벽에 붙는 칸은 조금 비싸게 — 모서리를 스치지 않고 문 가운데로
      for (let d = 0; d < 8; d++) {
        const m = nb[d]; if (m < 0 || blocked[m] || done[m] === id) continue;
        const ng = g[k] + (d < 4 ? 1 : 1.414) * wall + penal[m]; if (stamp[m] === id && ng >= g[m]) continue;
        stamp[m] = id; g[m] = ng; par[m] = k; push(m, ng + h(m));
      }
    }
    stats.expanded += count; if (!found) return null;
    const raw = []; for (let k = b; k >= 0; k = par[k]) raw.push(k); raw.reverse();
    const pts = [{ x: nx(a), y: ys[a], z: nz(a) }]; let i = 0; // 시작 칸도 넣는다: 실제 위치와 최대 반 칸 어긋나 있어 빼면 벽 모서리에 걸린다
    // 줄 당기기: 곧게 갈 수 있는 가장 먼 칸으로 건너뛴다
    while (i < raw.length - 1) {
      let j = i + 1, s = 8; while (s >= 1) { yield; const q = Math.min(raw.length - 1, j + s); if (q > j && q - i < 100 && lineClear(raw[i], raw[q])) { j = q; if (s < 32) s *= 2; } else s >>= 1; }
      pts.push({ x: nx(raw[j]), y: ys[raw[j]], z: nz(raw[j]) }); i = j;
    }
    return pts;
  }

  const queue = []; let cur = null;
  const stats = { nodes: n, reach: mainSize, upper: upper.length, comps, ms: 0, requests: 0, found: 0, failed: 0, expanded: 0, maxTickMs: 0, maxWait: 0, avoided: 0 };
  // 요청: { done, pts } 를 돌려준다. pts 가 null 이면 길이 없다. cancel 을 켜면 버린다
  function request(from, to) {
    const job = { done: false, pts: null, cancel: false, t: performance.now(), it: null, from: { x: from.x, y: from.y, z: from.z }, to: { x: to.x, y: to.y, z: to.z } };
    stats.requests++; queue.push(job); return job;
  }
  function tick(budgetMs) {
    const t1 = performance.now();
    while (cur || queue.length) {
      if (!cur) {
        cur = queue.shift(); if (cur.cancel) { cur = null; continue; }
        const a = snap(cur.from.x, cur.from.y, cur.from.z, 2.5), b = snap(cur.to.x, cur.to.y, cur.to.z, 14); // 담으로 막힌 마당처럼 못 가는 곳이면 가장 가까운 자리까지
        if (a < 0 || b < 0) { cur.done = true; stats.failed++; cur = null; continue; }
        cur.it = a === b ? null : search(a, b); if (!cur.it) { cur.pts = [{ x: nx(b), y: ys[b], z: nz(b) }]; cur.done = true; stats.found++; cur = null; continue; }
      }
      const r = cur.cancel ? { done: true, value: null } : cur.it.next();
      if (r.done) { cur.pts = r.value; cur.done = true; if (!cur.cancel) { if (cur.pts) stats.found++; else stats.failed++; stats.maxWait = Math.max(stats.maxWait, performance.now() - cur.t); } cur = null; }
      if (performance.now() - t1 >= budgetMs) break;
    }
    stats.maxTickMs = Math.max(stats.maxTickMs, performance.now() - t1);
  }

  // 발밑 받침: 높이 y + up 이하의 가장 높은 바닥 (칸이 아니라 충돌체로 정확히 잰다)
  function support(x, z, y, up = LOW) {
    let s = terrainH(x, z); const i = bi(x), j = bi(z), list = i >= 0 && j >= 0 && i < NB && j < NB ? buckets[i * NB + j] : null;
    if (list) for (const b of list) if (b.maxY <= y + up && b.maxY > s && inside(b, x, z)) s = b.maxY;
    return s;
  }
  // 움직이는 물체(드럼통)는 레이드마다 다르므로 격자를 다시 만들지 않고 덮인 칸만 막는다
  function setBlockers(list) {
    for (const k of blockedList) blocked[k] = 0; blockedList = [];
    for (const b of list) { const r = Math.hypot(b.hx, b.hz) + R, i0 = Math.max(0, Math.ceil((b.cx - r + W) / CELL)), i1 = Math.min(N - 1, Math.floor((b.cx + r + W) / CELL)), j0 = Math.max(0, Math.ceil((b.cz - r + W) / CELL)), j1 = Math.min(N - 1, Math.floor((b.cz + r + W) / CELL));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (inside(b, i * CELL - W, j * CELL - W)) for (let k = start[i * N + j]; k < start[i * N + j + 1]; k++) if (ys[k] < b.maxY && ys[k] + H > b.minY && !blocked[k]) { blocked[k] = 1; blockedList.push(k); } }
  }
  // 끼인 자리 둘레를 비싸게 — 막지는 않으므로 길이 끊기지 않고, 다른 길이 있으면 다음부터 돌아간다
  function avoid(x, y, z) {
    const ix = Math.round((x + W) / CELL), iz = Math.round((z + W) / CELL); stats.avoided++;
    for (let i = ix - 2; i <= ix + 2; i++) for (let j = iz - 2; j <= iz + 2; j++) if (i >= 0 && j >= 0 && i < N && j < N) for (let k = start[i * N + j]; k < start[i * N + j + 1]; k++) if (Math.abs(ys[k] - y) < 0.8) penal[k] = Math.min(200, penal[k] + 40);
  }
  const at = (k) => (k < 0 ? null : { x: nx(k), y: ys[k], z: nz(k) });
  stats.ms = Math.round(performance.now() - t0);
  return {
    stats, request, tick, support, setBlockers, avoid,
    snap: (x, y, z, r) => at(snap(x, y, z, r)),
    reset() { queue.length = 0; cur = null; },
    lineClear(a, b) { const p = snap(a.x, a.y, a.z, 0.6), q = snap(b.x, b.y, b.z, 0.6); return p >= 0 && q >= 0 && lineClear(p, q); },
    randomUpper() { return upper.length ? at(upper[Math.floor(Math.random() * upper.length)]) : null; },
  };
}
