/**
 * 卡通材质 + 描边。所有可见模型都应通过这里创建材质，保证全局风格一致。
 *
 * - toonMaterial(color)：3 阶硬阴影的 MeshToonMaterial，按颜色缓存复用（不要手动 dispose）
 * - 材质会额外输出“自发光”到第 2 个渲染目标，供泛光使用（见 PostFX.ts）。
 *   所以 0 层的物体必须用这里的材质；其他材质放到 FX 层（kit.fx）
 * - 描边由后期统一绘制，不需要也不能逐物体开关
 */
import * as THREE from 'three';

const STEPS = 3;
const gradientMap = (() => {
  const data = new Uint8Array(STEPS * 4);
  // 暗部 → 中间 → 亮部。调整这几个值可以改变整体“动漫感”
  const levels = [90, 170, 255];
  for (let i = 0; i < STEPS; i++) data.set([levels[i], levels[i], levels[i], 255], i * 4);
  const tex = new THREE.DataTexture(data, STEPS, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

const matCache = new Map<string, THREE.MeshToonMaterial>();

/** 给片元着色器加额外输出：视图空间法线（描边用）和自发光（受雾衰减；不发光的不透明物体写黑色，正好遮住后面的光） */
function writeEmissiveOutput(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'layout(location = 1) out highp vec4 gEmissive;\nlayout(location = 2) out highp vec4 gNormal;\nvoid main() {')
    .replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      gEmissive = vec4(totalEmissiveRadiance, gl_FragColor.a);
      gNormal = vec4(normalize(normal) * 0.5 + 0.5, 1.0);
      #ifdef USE_FOG
        gEmissive.rgb *= 1.0 - fogFactor;
      #endif`,
    );
}

export interface ToonOptions {
  emissive?: string; // 自发光（霓虹灯、灯笼）
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
}

export function toonMaterial(color: THREE.ColorRepresentation, opts: ToonOptions = {}): THREE.MeshToonMaterial {
  const key = `${new THREE.Color(color).getHexString()}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color,
      gradientMap,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
    });
    m.onBeforeCompile = writeEmissiveOutput;
    matCache.set(key, m);
  }
  return m;
}

// ---------- 描边 ----------
// 描边现在由后期管线（PostFX）按深度/法线边缘统一绘制，不再给每个 mesh 套外壳。
// 下面三个函数保留是为了兼容旧代码，都是空操作。

/** @deprecated 描边颜色由 World 通过 PostFX.setStyle 设置 */
export function setOutlineColor(_color: THREE.ColorRepresentation): void {}

/** @deprecated 描边开关由设置项 outline 控制（Engine 监听） */
export function setOutlineVisible(_visible: boolean): void {}

/** @deprecated 不再需要，原样返回 mesh */
export function addOutline(mesh: THREE.Mesh, _thickness = 0.04): THREE.Mesh {
  return mesh;
}
