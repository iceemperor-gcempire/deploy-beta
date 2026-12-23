// 장면 패스 (#392) — RenderPass + GTAOPass 를 하나로. 전엔 AO 가 장면 전체를 법선용으로 한 번 더 그렸고(드로콜 약 +1000),
// 후처리 버퍼 두 장이 모두 4배 MSAA 라 전체 화면 패스마다 불필요한 리졸브가 붙었다.
//  - 장면은 MSAA 타깃 한 장에만 그리고, 거기서 리졸브된 깊이로 AO 를 계산한다(법선은 깊이에서 복원).
//  - 실제 깊이를 쓰므로 잎 카드·머리카락 같은 알파 컷아웃도 제 모양대로 AO 에 들어간다(카드 사각형이 찍히던 문제 없음).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export class ScenePass extends Pass {
  constructor(scene, camera, gtao, samples) {
    super();
    this.scene = scene; this.camera = camera; this.gtao = gtao; this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    this.rt.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    if (gtao) gtao.setGBuffer(this.rt.depthTexture, undefined);
    this.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tScene: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, tAO: { value: null }, uAO: { value: 0 }, uNF: { value: new THREE.Vector2() }, uFog: { value: new THREE.Vector2(60, 260) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tScene, tDepth, tAO; uniform float uAO; uniform vec2 uNF, uFog; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tScene, vUv);
          if (uAO > 0.0) {
            float d = texture2D(tDepth, vUv).x, z = uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x));
            float k = uAO * (1.0 - smoothstep(uFog.x * 0.35, uFog.y * 0.55, z));     // 안개 낀 원경엔 AO 를 얹지 않는다
            float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
            k *= 1.0 - 0.55 * smoothstep(0.7, 2.0, lum);                             // 햇빛을 바로 받는 면은 덜 어둡게
            c.rgb *= mix(1.0, texture2D(tAO, vUv).r, k);
          }
          gl_FragColor = c;
        }`,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { this.rt.setSize(w, h); if (this.gtao) this.gtao.setSize(w, h); }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.dispose(); }
  render(renderer, writeBuffer, readBuffer) {
    const U = this.mat.uniforms, cam = this.camera, g = this.gtao && this.gtao.enabled ? this.gtao : null, auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, cam);
    if (g) {
      const m = g.gtaoMaterial.uniforms;
      m.cameraNear.value = cam.near; m.cameraFar.value = cam.far; m.cameraProjectionMatrix.value.copy(cam.projectionMatrix); m.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse); m.cameraWorldMatrix.value.copy(cam.matrixWorld);
      g.renderPass(renderer, g.gtaoMaterial, g.gtaoRenderTarget, 0xffffff, 1.0);
      g.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
      g.renderPass(renderer, g.pdMaterial, g.pdRenderTarget, 0xffffff, 1.0);
      U.tAO.value = g.pdRenderTarget.texture; U.uNF.value.set(cam.near, cam.far);
      if (this.scene.fog) U.uFog.value.set(this.scene.fog.near, this.scene.fog.far);
    }
    U.uAO.value = g ? g.blendIntensity : 0;
    renderer.setRenderTarget(readBuffer); this.quad.render(renderer);
    renderer.autoClear = auto;
  }
}
