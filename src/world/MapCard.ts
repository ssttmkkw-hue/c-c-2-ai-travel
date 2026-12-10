/**
 * 地图卡定义 —— 整个项目最重要的契约。
 * 一张地图卡 = 一个城市/景点的小场景（约 100m × 100m）。
 * 新增地图卡：复制 src/maps/_template/，在 src/world/registry.ts 注册。规范见 docs/MAP_CARD_SPEC.md
 */
import type * as THREE from 'three';
import type { Palette } from '@/render/palette';
import type { NpcDef } from '@/npc/types';
import type { GoalDef } from '@/game/goals';

export interface MapCardDef {
  /** 唯一 id，小写英文，如 'tokyo' */
  id: string;
  /** 中文名，如 '东京' */
  name: string;
  /** 当地语言名，如 '東京' */
  nameLocal: string;
  /** 国家/地区 */
  country: string;
  /** 一句话介绍（显示在地图卡片上） */
  tagline: string;
  /** 调色板 */
  palette: Palette;
  /** 出生点：位置 [x, z] + 朝向（弧度，0 = 朝 -Z 方向） */
  spawn: { x: number; z: number; yaw: number };
  /** 可行走范围：以原点为中心的正方形半边长（米） */
  halfSize: number;
  /** 场景中的 NPC */
  npcs?: NpcDef[];
  /** 旅行目标：全部完成后这张卡盖章。详见 src/game/goals.ts */
  goals?: GoalDef[];
  /** 开发用地图（如道具馆）：不在护照里显示，仍可用数字键进入 */
  devOnly?: boolean;
  /** 构建场景。只能通过 ctx 往场景里加东西，卸载时会自动清理 */
  build(ctx: MapBuildContext): void | Promise<void>;
}

export interface InteractableDef {
  id: string;
  /** 位置：一个场景物体（取它的世界坐标），或直接给坐标 */
  at: THREE.Object3D | { x: number; z: number };
  /** 提示动词，显示为「按 E + prompt」 */
  prompt: string;
  /** 触发距离（米），默认 2.2 */
  radius?: number;
  /** true = 只能用一次，用过后本次游玩不再出现提示（如点灯）。多个物体可以共用同一个 id 来给一个目标计数 */
  once?: boolean;
  onUse?: () => void;
}

export interface MapBuildContext {
  /** 本地图的根节点（不要直接用 ctx.root.add，用 ctx.add 以便处理碰撞） */
  readonly root: THREE.Group;
  readonly palette: Palette;
  /**
   * 往场景里加物体。
   * collide: true 时按物体包围盒生成碰撞体（玩家走不进去）。大物体（房子、墙）开 collide，小装饰别开。
   */
  add<T extends THREE.Object3D>(obj: T, opts?: { collide?: boolean }): T;
  /** 手动添加碰撞盒（世界坐标） */
  addCollider(box: THREE.Box3): void;
  /** 注册每帧动画（飘落的花瓣、旋转的风车...），卸载地图时自动注销 */
  onUpdate(fn: (dt: number, time: number) => void): void;
  /** 可复现的随机数 [0,1)，同一张卡每次生成一样的布局 */
  rand(): number;
  /**
   * 添加可互动物体：玩家走近后 HUD 显示「按 E + prompt」，按 E 触发 onUse 并广播 'interact:used'。
   * 例：ctx.addInteractable({ id: 'bell', at: bellObj, prompt: '摇铃', onUse: () => ring() })
   */
  addInteractable(def: InteractableDef): void;
  /**
   * 添加收集品：自动上下浮动 + 旋转，玩家碰到就拾取（广播 'collect:picked'）并永久记入存档。
   * 已经拾取过的不会再生成，此时返回 null。id 在 group 内唯一。
   * 例：ctx.addCollectible(cat, { group: 'cat', id: 'roof' })  // 存档里记为 'cat:roof'
   */
  addCollectible<T extends THREE.Object3D>(obj: T, def: { group: string; id: string }): T | null;
  /** 添加圆形区域：玩家走进去时广播 'zone:enter'（用于“到达某地”类目标和拍照点） */
  addZone(def: { id: string; x: number; z: number; radius: number }): void;
  /** 玩家当前位置（只读，每帧更新）。特效跟随玩家时使用 */
  getPlayerPosition(): Readonly<THREE.Vector3>;
}
