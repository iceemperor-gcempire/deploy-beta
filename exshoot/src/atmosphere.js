// 대기·실내 조명 (#392) — 모든 조명 재질이 공유하는 두 가지를 three.js 셰이더 조각에 얹는다. **재질이 하나라도 컴파일되기 전에** import 해야 한다.
//  1) 하늘 가림 볼륨: 맵을 위에서 한 번 내려 찍은 높이로 "이 자리에서 하늘이 얼마나 보이나"를 3D 텍스처에 구워 둔다.
//     주변광(반구광·환경맵)과 그림자 없는 보조광에 곱한다 → 지붕 밑은 어둡고 문·창가로 갈수록 밝아진다. 픽셀당 텍스처 1회.
//  2) 안개: 태양 쪽은 햇빛색으로 물들고, 낮은 곳에 옅은 연무가 깔린다. 추가 패스 없음.
import * as THREE from 'three';

const VOL = { n: 176, ny: 15, y0: -3.5, dy: 1.45 };
const blank = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
blank.format = THREE.RedFormat; blank.minFilter = blank.magFilter = THREE.LinearFilter; blank.unpackAlignment = 1; blank.needsUpdate = true;
export const ATMO = {
  uSkyVol: { value: blank },
  uSkyBox: { value: new THREE.Vector4(1, VOL.y0, VOL.dy * VOL.ny, 0) }, // 반폭, 바닥 높이, 전체 높이, 세기(0 = 끔)
  uSkyMin: { value: 0.52 }, // 하늘이 전혀 안 보이는 곳에 남기는 주변광 — 너무 낮추면 적이 안 보인다
  uFogSun: { value: new THREE.Color(0, 0, 0) },
  uFogSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uHaze: { value: new THREE.Vector2(0, 0.16) },                          // 낮은 연무의 세기, 높이 감쇠
};

const C = THREE.ShaderChunk;
function patch(name, from, to) {
  if (!C[name].includes(from)) throw new Error(`[atmosphere] three.js 셰이더 조각이 바뀌었다: ${name}`); // 판올림하면 조용히 효과가 빠지지 않게
  C[name] = C[name].replace(from, to);
}
C.lights_pars_begin += `
uniform highp sampler3D uSkyVol; uniform vec4 uSkyBox; uniform float uSkyMin;
float skyVisibility(vec3 viewPos, vec3 viewN) {
  if (uSkyBox.w <= 0.0) return 1.0;
  mat3 toWorld = mat3(viewMatrix);                                       // v * M = 전치(역회전) 곱
  vec3 w = cameraPosition + viewPos * toWorld + (viewN * toWorld) * 1.0; // 면에서 1 m 떨어져 읽는다 — 벽·지붕 속 칸을 피한다
  vec3 t = vec3((w.x + uSkyBox.x) / (2.0 * uSkyBox.x), (w.z + uSkyBox.x) / (2.0 * uSkyBox.x), (w.y - uSkyBox.y) / uSkyBox.z);
  if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0 || t.z > 1.0) return 1.0;
  return mix(1.0, mix(uSkyMin, 1.0, texture(uSkyVol, t).r), uSkyBox.w);
}
`;
patch('lights_fragment_begin', 'IncidentLight directLight;', 'IncidentLight directLight;\nfloat skyV = skyVisibility(geometryPosition, geometryNormal);');
{ // 그림자를 드리우지 않는 방향광(보조광)은 벽을 뚫으므로 하늘 가림을 곱한다
  const s = C.lights_fragment_begin, a = s.indexOf('getShadow( directionalShadowMap'), b = s.indexOf('#endif', a);
  if (a < 0 || b < 0) throw new Error('[atmosphere] 방향광 그림자 조각을 못 찾았다');
  C.lights_fragment_begin = s.slice(0, b) + '#else\n\t\tdirectLight.color *= skyV;\n\t\t' + s.slice(b);
}
C.lights_fragment_maps += `
#if defined( RE_IndirectDiffuse )
  irradiance *= skyV; iblIrradiance *= skyV;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= skyV; clearcoatRadiance *= skyV;
#endif
`;
patch('fog_pars_vertex', 'varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogRay;');
patch('fog_vertex', 'vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogRay = mvPosition.xyz;');
patch('fog_pars_fragment', 'varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogRay;\n\tuniform vec3 uFogSun, uFogSunDir; uniform vec2 uHaze;');
patch('fog_fragment', 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `
	vec3 fogW = vFogRay * mat3( viewMatrix ); float fogD = length( fogW ); vec3 fogDir = fogW / max( fogD, 1e-3 );
	float hz = uHaze.x * ( 1.0 - exp( - fogD * 0.012 ) ) * exp( - max( cameraPosition.y + fogW.y, 0.0 ) * uHaze.y );
	fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - hz );
	float fogS = pow( max( dot( fogDir, uFogSunDir ), 0.0 ), 5.0 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + uFogSun * fogS, fogFactor );`);

// 공유 유니폼 연결: 재질마다 onBeforeCompile 을 따로 둔 곳(지형·풀·캐릭터…)이 있어, 기본 메서드가 아니라 접근자로 감싸 두 가지를 함께 부른다.
const OBC = Symbol('onBeforeCompile'), WRAP = Symbol('wrapped');
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get() {
    if (!this[WRAP]) { const m = this; this[WRAP] = function (sh, r) { if (!m.isShaderMaterial) Object.assign(sh.uniforms, ATMO); if (m[OBC]) m[OBC].call(m, sh, r); }; }
    return this[WRAP];
  },
  set(f) { this[OBC] = f && f.inner ? f.inner : f; this[WRAP] = null; const w = this.onBeforeCompile; w.inner = this[OBC]; }, // 복제본에 감싼 함수를 넘겨도 안쪽 것만 옮긴다
});
THREE.Material.prototype.customProgramCacheKey = function () { return this[OBC] ? this[OBC].toString() : ''; };

// 맵이 다 놓인 뒤 한 번: 위에서 높이를 찍고 → 칸마다 하늘이 보이는 정도를 계산해 3D 텍스처로 올린다.
export function buildSkyVolume(renderer, scene, half) {
  const t0 = performance.now(), R = 512, H = half + 10;
  const rt = new THREE.WebGLRenderTarget(R, R, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.OrthographicCamera(-H, H, H, -H, 1, 400); cam.position.set(0, 300, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vY; void main(){ vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n vec4 w = modelMatrix * p; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }' });
  const hidden = [], saved = [];
  scene.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.visible) return;
    const m = o.material, skip = !o.isMesh || o.isSkinnedMesh || Array.isArray(m) || m.alphaTest > 0 || m.transparent || m.isShaderMaterial || m.depthWrite === false || (o.geometry.isInstancedBufferGeometry); // 잎·유리·하늘·풀은 하늘을 가리지 않는 것으로 본다
    if (skip) { hidden.push(o); o.visible = false; } else { saved.push([o, m]); o.material = mat; }
  });
  const prev = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, bg = scene.background, fg = scene.fog, cc = renderer.getClearColor(new THREE.Color()).clone(), ca = renderer.getClearAlpha();
  const h = new Float32Array(R * R * 4);
  try {
    renderer.shadowMap.autoUpdate = false; scene.background = null; scene.fog = null;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, R, R, h);
  } finally {
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = au; scene.background = bg; scene.fog = fg;
    for (const [o, m] of saved) o.material = m; for (const o of hidden) o.visible = true;
    rt.dispose(); mat.dispose();
  }
  const { n, ny, y0, dy } = VOL, out = new Uint8Array(n * n * ny), px = (2 * H) / R;
  const hAt = (ix, iz) => (ix < 0 || iz < 0 || ix >= R || iz >= R) ? -99 : h[((R - 1 - iz) * R + ix) * 4]; // 화면 위쪽 = −z, readPixels 는 아래부터
  const dirs = [], RAD = [1.0, 2.2, 4.0, 6.5, 10];
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.2; dirs.push(RAD.map((r) => [Math.round(Math.cos(a) * r / px), Math.round(Math.sin(a) * r / px)])); }
  let covered = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = Math.floor((i + 0.5) / n * R), cz = Math.floor((j + 0.5) / n * R), hc = hAt(cx, cz);
    const S = dirs.map((d) => d.map(([a, b]) => hAt(cx + a, cz + b)));
    for (let k = 0; k < ny; k++) {
      const y = y0 + (k + 0.5) * dy; let v = 0;
      if (hc > y + 0.4) { // 지붕 밑: 각 방향으로 하늘이 열리는 데까지의 거리만큼만 빛이 들어온다
        if (k === 3) covered++;
        for (const s of S) for (let q = 0; q < RAD.length; q++) if (s[q] < y + 0.6) { const f = 1 - RAD[q] / 11; v += f * f * 0.75; break; }
      } else for (const s of S) { let m = 0; for (let q = 0; q < RAD.length; q++) m = Math.max(m, (s[q] - y) / RAD[q]); v += 1 / (1 + m * m); } // 트인 곳: 둘레 건물이 가리는 각도(cos² 가중)
      out[(k * n + j) * n + i] = Math.round(v / 8 * 255);
    }
  }
  const tex = new THREE.Data3DTexture(out, n, n, ny);
  tex.format = THREE.RedFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  if (ATMO.uSkyVol.value !== blank) ATMO.uSkyVol.value.dispose();
  ATMO.uSkyVol.value = tex; ATMO.uSkyBox.value.set(H, y0, dy * ny, 1);
  const info = { ms: Math.round(performance.now() - t0), coveredPct: +(covered / (n * n) * 100).toFixed(1), casters: saved.length };
  console.info(`[sky] 하늘 가림 볼륨 ${n}×${n}×${ny} · 지붕 밑 ${info.coveredPct}% · ${info.ms}ms`); // 0% 여도 남긴다
  return info;
}
