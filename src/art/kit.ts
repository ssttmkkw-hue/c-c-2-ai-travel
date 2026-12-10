/**
 * 美术基础件（Art Kit）。所有道具 / 建筑 / 角色都用这些函数拼出来。
 *
 *   import * as kit from '@/art/kit';
 *   const house = kit.group(
 *     kit.box(4, 3, 4, p.primary[0], { y: 1.5 }),
 *     kit.cone(3.2, 1.6, 4, p.accent[0], { y: 3.8, ry: Math.PI / 4 }),
 *   );
 *
 * 约定：
 * - 单位 = 米。角色身高约 1.2m（Q 版）。
 * - 物体原点在“底部中心”（放在地面上 y=0 即可）。kit 函数的 y 参数是**部件中心**的高度。
 * - 道具/建筑的“正面”（门、窗、招牌）朝 **+Z**，这样 `obj.lookAt(目标点)` 就能让正面对着目标。
 *   （角色例外：Avatar 面朝 -Z，由 Player 处理，地图卡不用管）
 * - 颜色一律传入调色板里的颜色。
 */
import * as THREE from 'three';
import { toonMaterial, type ToonOptions } from '@/render/toon';
import { FX_LAYER } from '@/render/PostFX';

export interface PartOpts extends ToonOptions {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** 是否描边，默认 true */
  outline?: boolean;
  /** 是否投射阴影，默认 true */
  shadow?: boolean;
}

function finish(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: PartOpts): THREE.Mesh {
  const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, outline = true, shadow = true, ...mat } = o;
  const mesh = new THREE.Mesh(geo, toonMaterial(color, mat));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  void outline; // 描边改由后期统一绘制，参数保留以兼容旧代码
  return mesh;
}

export function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: PartOpts = {}): THREE.Mesh {
  return finish(new THREE.BoxGeometry(w, h, d), color, o);
}

/** 圆柱。segments 越少越 low-poly（默认 8） */
export function cylinder(rTop: number, rBottom: number, h: number, color: THREE.ColorRepresentation, o: PartOpts & { segments?: number } = {}): THREE.Mesh {
  return finish(new THREE.CylinderGeometry(rTop, rBottom, h, o.segments ?? 8), color, o);
}

/** 圆锥 / 棱锥。segments=4 就是金字塔，6~8 是树冠 */
export function cone(r: number, h: number, segments: number, color: THREE.ColorRepresentation, o: PartOpts = {}): THREE.Mesh {
  return finish(new THREE.ConeGeometry(r, h, segments), color, o);
}

/** 低模球（detail 0 = 二十面体，很 low-poly） */
export function ball(r: number, color: THREE.ColorRepresentation, o: PartOpts & { detail?: number } = {}): THREE.Mesh {
  return finish(new THREE.IcosahedronGeometry(r, o.detail ?? 0), color, o);
}

/**
 * 三棱柱（人字屋顶 / 屋脊 / 帐篷）。屋脊沿 X 轴，宽 w；底边沿 Z 轴，深 d；高 h。
 * 几何中心在包围盒中心（y 参数 = 屋顶中心高度，屋顶底面在 y - h/2）。
 */
export function prism(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: PartOpts = {}): THREE.Mesh {
  return finish(prismGeometry(w, h, d), color, o);
}

function prismGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2;
  const A = [-x, -y, z], B = [x, -y, z], C = [x, y, 0], D = [-x, y, 0], E = [-x, -y, -z], F = [x, -y, -z];
  // 每个三角形逆时针（从外侧看），非索引 → 平直法线
  const tris = [A, B, C, A, C, D, F, E, D, F, D, C, A, E, F, A, F, B, A, D, E, B, F, C];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

/** 把多个部件组合成一个物体，可整体设置位置/旋转 */
export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  children.forEach((c) => g.add(c));
  return g;
}

/**
 * 把物体（及其子节点）放到特效层：不描边、不参与泛光，但有正确的遮挡。
 * 粒子、云、水面等用了非 toonMaterial 的东西**必须**走这里。
 */
export function fx<T extends THREE.Object3D>(obj: T): T {
  obj.traverse((o) => o.layers.set(FX_LAYER));
  return obj;
}

/** 放置物体的小工具：kit.place(obj, x, z, rotY) */
export function place<T extends THREE.Object3D>(obj: T, x: number, z: number, ry = 0, y = 0): T {
  obj.position.set(x, y, z);
  obj.rotation.y = ry;
  return obj;
}
