/**
 * 后期管线（🔒 Claude 保留区）。全部在低分辨率下完成，最后由 CSS 放大成像素块。
 *
 * 每帧 5 步：
 *   1. 场景 → rtScene（颜色 + 自发光 + 深度）。自发光是第 2 个输出，由 toonMaterial 写入
 *   2. 场景（法线覆盖材质）→ rtNormal
 *   3. 描边合成 → rtComp：深度不连续 = 轮廓线（墨线），法线不连续 = 棱线（提亮）
 *      然后在 rtComp 上叠加 FX 层（粒子、云等不需要描边的物体）
 *   4. 自发光 → 半分辨率模糊 = 泛光（霓虹、灯笼、太阳的光晕）
 *   5. 合成 + 泛光 → 屏幕
 *
 * 约定：
 * - 0 层（默认）的物体必须用 toonMaterial（它会写自发光输出）。其他材质请放到 FX 层：`kit.fx(obj)`
 * - FX 层物体没有描边、不参与泛光，但有正确的深度遮挡
 */
import * as THREE from 'three';

/** 不描边的特效层（粒子、云、水面高光...） */
export const FX_LAYER = 2;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform sampler2D tNormal;
  uniform vec2 texel;
  uniform vec3 inkColor;
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  uniform float camNear;
  uniform float camFar;
  uniform float inkStrength;
  uniform float creaseStrength;
  varying vec2 vUv;

  float viewZ(float d) {
    float z = d * 2.0 - 1.0;
    return 2.0 * camNear * camFar / (camFar + camNear - z * (camFar - camNear));
  }

  void main() {
    vec4 col = texture2D(tColor, vUv);
    float dc = texture2D(tDepth, vUv).r;
    gl_FragDepth = dc;
    if (dc >= 0.999999 || inkStrength <= 0.0) { gl_FragColor = col; return; }

    vec2 ox = vec2(texel.x, 0.0);
    vec2 oy = vec2(0.0, texel.y);
    float dl = texture2D(tDepth, vUv - ox).r;
    float dr = texture2D(tDepth, vUv + ox).r;
    float dd = texture2D(tDepth, vUv - oy).r;
    float du = texture2D(tDepth, vUv + oy).r;

    // 透视下平面的深度缓冲值在屏幕空间是线性的，二阶差分为 0；
    // 只取正值 = 只在“较近的物体”一侧画线，得到 1 像素宽的轮廓。
    float lap = max(0.0, dl + dr - 2.0 * dc) + max(0.0, dd + du - 2.0 * dc);
    // (1-d) + n/(f-n) 正比于 1/z，所以 rel 是“相对距离差”，远近一致
    float invZ = (1.0 - dc) + camNear / (camFar - camNear);
    float rel = lap / invZ;
    float depthEdge = smoothstep(0.012, 0.03, rel);

    // 棱线：相邻像素法线差异大，且邻居不比自己近（否则归轮廓线管）
    vec3 nc = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
    float crease = 0.0;
    float tol = 0.01 * invZ;
    vec3 bias = vec3(1.0, 0.85, 0.7);
    vec3 n;
    n = texture2D(tNormal, vUv - ox).xyz * 2.0 - 1.0;
    crease += (1.0 - dot(nc, n)) * step(0.0, dot(nc - n, bias)) * step(dc - tol, dl);
    n = texture2D(tNormal, vUv + ox).xyz * 2.0 - 1.0;
    crease += (1.0 - dot(nc, n)) * step(0.0, dot(nc - n, bias)) * step(dc - tol, dr);
    n = texture2D(tNormal, vUv - oy).xyz * 2.0 - 1.0;
    crease += (1.0 - dot(nc, n)) * step(0.0, dot(nc - n, bias)) * step(dc - tol, dd);
    n = texture2D(tNormal, vUv + oy).xyz * 2.0 - 1.0;
    crease += (1.0 - dot(nc, n)) * step(0.0, dot(nc - n, bias)) * step(dc - tol, du);
    float creaseEdge = smoothstep(0.3, 0.6, crease) * (1.0 - depthEdge);

    float fog = smoothstep(fogNear, fogFar, viewZ(dc));
    vec3 ink = mix(inkColor, fogColor, fog);
    // 远处的线条随雾淡出（空气透视），远景更柔和，也不会满屏碎线
    float fade = 1.0 - smoothstep(0.15, 0.75, fog);
    col.rgb = mix(col.rgb, ink, depthEdge * inkStrength * fade);
    col.rgb *= 1.0 + creaseEdge * creaseStrength * fade;
    gl_FragColor = col;
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 dir;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb * 0.227;
    c += (texture2D(tMap, vUv + dir * 1.385).rgb + texture2D(tMap, vUv - dir * 1.385).rgb) * 0.316;
    c += (texture2D(tMap, vUv + dir * 3.231).rgb + texture2D(tMap, vUv - dir * 3.231).rgb) * 0.070;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const FINAL_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tBloom;
  uniform float bloomStrength;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tColor, vUv).rgb + texture2D(tBloom, vUv).rgb * bloomStrength;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
}

export interface PostFXStyle {
  ink: THREE.ColorRepresentation;
  fog: THREE.ColorRepresentation;
  fogNear: number;
  fogFar: number;
}

export class PostFX {
  /** 轮廓线强度 0~1（设置里的“描边”开关控制它） */
  inkStrength = 1;
  /** 棱线提亮强度 */
  creaseStrength = 0.22;
  /** 泛光强度 */
  bloomStrength = 0.9;

  private rtScene: THREE.WebGLRenderTarget;
  private rtNormal: THREE.WebGLRenderTarget;
  private rtComp: THREE.WebGLRenderTarget;
  private rtBloomA: THREE.WebGLRenderTarget;
  private rtBloomB: THREE.WebGLRenderTarget;

  private normalMat = new THREE.MeshNormalMaterial();
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.Camera();
  private quad: THREE.Mesh;
  private compMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;
  private black = new THREE.Color(0, 0, 0);

  constructor(private renderer: THREE.WebGLRenderer) {
    const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.rtScene = new THREE.WebGLRenderTarget(1, 1, { ...nearest, count: 2, type: THREE.HalfFloatType });
    this.rtScene.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.rtScene.textures[1].minFilter = this.rtScene.textures[1].magFilter = THREE.LinearFilter;
    this.rtNormal = new THREE.WebGLRenderTarget(1, 1, nearest);
    this.rtComp = new THREE.WebGLRenderTarget(1, 1, { ...nearest, type: THREE.HalfFloatType });
    const linear = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, depthBuffer: false };
    this.rtBloomA = new THREE.WebGLRenderTarget(1, 1, linear);
    this.rtBloomB = new THREE.WebGLRenderTarget(1, 1, linear);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(geo);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.compMat = pass(
      COMPOSITE_FRAG,
      {
        tColor: { value: this.rtScene.textures[0] },
        tDepth: { value: this.rtScene.depthTexture },
        tNormal: { value: this.rtNormal.texture },
        texel: { value: new THREE.Vector2() },
        inkColor: { value: new THREE.Color(0x1a1020) },
        fogColor: { value: new THREE.Color(0xffffff) },
        fogNear: { value: 40 },
        fogFar: { value: 120 },
        camNear: { value: 0.1 },
        camFar: { value: 400 },
        inkStrength: { value: 1 },
        creaseStrength: { value: 0.22 },
      },
      // 把场景深度写回 rtComp，后面的 FX 层才能被正确遮挡
      { depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true },
    );
    this.blurMat = pass(BLUR_FRAG, { tMap: { value: null }, dir: { value: new THREE.Vector2() } });
    this.finalMat = pass(FINAL_FRAG, {
      tColor: { value: this.rtComp.texture },
      tBloom: { value: this.rtBloomA.texture },
      bloomStrength: { value: 1 },
    });
  }

  setSize(w: number, h: number): void {
    this.rtScene.setSize(w, h);
    this.rtNormal.setSize(w, h);
    this.rtComp.setSize(w, h);
    const bw = Math.max(1, w >> 1);
    const bh = Math.max(1, h >> 1);
    this.rtBloomA.setSize(bw, bh);
    this.rtBloomB.setSize(bw, bh);
    this.compMat.uniforms.texel.value.set(1 / w, 1 / h);
  }

  /** 地图卡切换时由 World 调用 */
  setStyle(s: PostFXStyle): void {
    const u = this.compMat.uniforms;
    u.inkColor.value.set(s.ink);
    u.fogColor.value.set(s.fog);
    u.fogNear.value = s.fogNear;
    u.fogFar.value = s.fogFar;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const r = this.renderer;
    const u = this.compMat.uniforms;
    u.camNear.value = camera.near;
    u.camFar.value = camera.far;
    u.inkStrength.value = this.inkStrength;
    u.creaseStrength.value = this.creaseStrength;
    this.finalMat.uniforms.bloomStrength.value = this.bloomStrength;

    r.info.reset();
    r.shadowMap.needsUpdate = true; // 阴影每帧只渲染一次（autoUpdate 已关）
    r.setClearColor(this.black, 1);

    // 1. 颜色 + 自发光 + 深度
    camera.layers.set(0);
    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);

    // 2. 法线
    scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.rtNormal);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;

    // 3. 描边合成，再叠 FX 层
    r.setRenderTarget(this.rtComp);
    r.clear();
    this.draw(this.compMat);
    camera.layers.set(FX_LAYER);
    r.autoClear = false;
    r.render(scene, camera);
    r.autoClear = true;
    camera.layers.set(0);

    // 4. 泛光：自发光 → 半分辨率，横竖各模糊两遍
    const bx = 1 / this.rtBloomA.width;
    const by = 1 / this.rtBloomA.height;
    this.blur(this.rtScene.textures[1], this.rtBloomA, bx, 0);
    this.blur(this.rtBloomA.texture, this.rtBloomB, 0, by);
    this.blur(this.rtBloomB.texture, this.rtBloomA, bx * 2, 0);
    this.blur(this.rtBloomA.texture, this.rtBloomB, 0, by * 2);
    this.blur(this.rtBloomB.texture, this.rtBloomA, 0, 0);

    // 5. 输出
    r.setRenderTarget(null);
    this.draw(this.finalMat);
  }

  private blur(src: THREE.Texture, dst: THREE.WebGLRenderTarget, dx: number, dy: number): void {
    this.blurMat.uniforms.tMap.value = src;
    this.blurMat.uniforms.dir.value.set(dx, dy);
    this.renderer.setRenderTarget(dst);
    this.draw(this.blurMat);
  }

  private draw(mat: THREE.ShaderMaterial): void {
    this.quad.material = mat;
    this.renderer.render(this.quadScene, this.quadCam);
  }
}
