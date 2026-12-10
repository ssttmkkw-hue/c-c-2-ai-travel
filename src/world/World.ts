/**
 * World：负责地图卡的加载/卸载、灯光与调色板应用、碰撞数据。
 * 监听 'map:request'，加载后广播 'map:loaded'。
 */
import * as THREE from 'three';
import type { Engine } from '@/core/Engine';
import { bus } from '@/core/events';
import type { MapCardDef, MapBuildContext, InteractableDef } from './MapCard';
import { save } from '@/game/save';
import type { Palette } from '@/render/palette';
import { Sky } from '@/render/Sky';
import { toonMaterial } from '@/render/toon';

/** 阴影只覆盖玩家周围这么大的范围（米）。范围越小阴影越精细 */
const SHADOW_RANGE = 34;
/** 收集品拾取距离（米） */
const PICKUP_RADIUS = 1.1;
import { getCard } from './registry';
import { createRng } from './rng';
import { spawnNpcs } from '@/npc/spawn';

export class World {
  current: MapCardDef | null = null;
  /** 当前地图所有碰撞盒（世界坐标） */
  colliders: THREE.Box3[] = [];
  /** 当前地图的 NPC 根节点（供交互检测） */
  npcs: { id: string; object: THREE.Object3D }[] = [];
  /** 当前地图的可互动物体（Player 读取，做“按 E”检测） */
  interactables: { def: InteractableDef; position: THREE.Vector3 }[] = [];
  private collectibles: { obj: THREE.Object3D; key: string; group: string; baseY: number; phase: number }[] = [];
  private zones: { id: string; x: number; z: number; r2: number; inside: boolean }[] = [];
  /** 玩家位置（由 Player 每帧写入），供地图卡 ctx.getPlayerPosition() 读取 */
  readonly playerPosition = new THREE.Vector3();

  private root: THREE.Group | null = null;
  private disposers: (() => void)[] = [];
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private loading = false;
  private sky = new Sky();
  private sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
  private farGround = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), toonMaterial('#888888'));

  constructor(private engine: Engine) {
    const s = this.sun;
    s.position.set(30, 50, 20);
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    const c = s.shadow.camera;
    c.left = c.bottom = -SHADOW_RANGE;
    c.right = c.top = SHADOW_RANGE;
    c.near = 1;
    c.far = 160;
    s.shadow.bias = -0.0015;
    s.shadow.normalBias = 0.09;
    // 灯光对所有层生效（FX 层的物体也能被照亮）
    s.layers.enableAll();
    this.hemi.layers.enableAll();
    engine.scene.add(s, s.target, this.hemi, this.sky.mesh);
    // 兜底地面：比任何地图都大，远处完全融进雾里，避免看到“地面尽头”
    this.farGround.rotation.x = -Math.PI / 2;
    this.farGround.position.y = -0.01; // 略低于地图自带的地面，颜色相同，接缝看不出来
    this.farGround.receiveShadow = true;
    engine.scene.add(this.farGround);
    engine.onUpdate((dt, time) => {
      this.sky.follow(engine.camera.position);
      this.followShadow();
      this.updateGameplay(dt, time);
    });
    bus.on('map:request', ({ id }) => void this.load(id));
  }

  async load(id: string): Promise<void> {
    const card = getCard(id);
    if (!card || this.loading || card === this.current) return;
    this.loading = true;
    try {
      const waits: Promise<unknown>[] = [];
      bus.emit('map:loading', { from: this.current, to: card, waitFor: (p) => waits.push(p) });
      if (waits.length) await Promise.race([Promise.allSettled(waits), new Promise((r) => setTimeout(r, 3000))]);
      this.unload();
      await this.build(card);
    } catch (err) {
      console.error(`[World] 地图卡 ${id} 加载失败`, err);
    } finally {
      this.loading = false;
    }
  }

  private async build(card: MapCardDef): Promise<void> {
    const root = new THREE.Group();
    root.name = `map:${card.id}`;
    const rand = createRng(card.id);
    const ctx: MapBuildContext = {
      root,
      palette: card.palette,
      add: (obj, opts) => {
        root.add(obj);
        if (opts?.collide) {
          obj.updateMatrixWorld(true);
          this.colliders.push(new THREE.Box3().setFromObject(obj));
        }
        return obj;
      },
      addCollider: (box) => this.colliders.push(box.clone()),
      onUpdate: (fn) => this.disposers.push(this.engine.onUpdate(fn)),
      rand,
      getPlayerPosition: () => this.playerPosition,
      addInteractable: (def) => {
        const position = new THREE.Vector3();
        if ('isObject3D' in def.at) {
          root.updateMatrixWorld(true);
          def.at.getWorldPosition(position);
        } else position.set(def.at.x, 0, def.at.z);
        this.interactables.push({ def, position });
      },
      addCollectible: (obj, def) => {
        const key = `${def.group}:${def.id}`;
        if (save.card(card.id).collected.includes(key)) return null;
        root.add(obj);
        this.collectibles.push({ obj, key, group: def.group, baseY: obj.position.y, phase: rand() * 6.28 });
        return obj;
      },
      addZone: (z) => this.zones.push({ id: z.id, x: z.x, z: z.z, r2: z.radius * z.radius, inside: false }),
    };
    this.applyPalette(card.palette);
    await card.build(ctx);
    this.npcs = spawnNpcs(ctx, card.npcs ?? []);
    this.engine.scene.add(root);
    this.root = root;
    this.current = card;
    bus.emit('map:loaded', { card });
  }

  private unload(): void {
    this.disposers.forEach((d) => d());
    this.disposers = [];
    this.colliders = [];
    this.npcs = [];
    this.interactables = [];
    this.collectibles = [];
    this.zones = [];
    if (!this.root) return;
    this.engine.scene.remove(this.root);
    // 材质是全局缓存的（toonMaterial），只释放几何体
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name !== '__outline') (o as THREE.Mesh).geometry.dispose();
    });
    this.root = null;
  }

  /** 当前玩家所在的区域 id（拍照模式用） */
  zonesAtPlayer(): string[] {
    return this.zones.filter((z) => z.inside).map((z) => z.id);
  }

  /** 收集品动画与拾取、区域进入检测 */
  private updateGameplay(dt: number, time: number): void {
    const card = this.current;
    if (!card || this.loading) return;
    const p = this.playerPosition;

    for (const z of this.zones) {
      const dx = p.x - z.x;
      const dz = p.z - z.z;
      const inside = dx * dx + dz * dz <= z.r2;
      if (inside && !z.inside) bus.emit('zone:enter', { id: z.id });
      z.inside = inside;
    }

    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const c = this.collectibles[i];
      c.obj.rotation.y += dt * 1.8;
      c.obj.position.y = c.baseY + Math.sin(time * 2.4 + c.phase) * 0.12;
      const dx = p.x - c.obj.position.x;
      const dz = p.z - c.obj.position.z;
      if (dx * dx + dz * dz > PICKUP_RADIUS * PICKUP_RADIUS || Math.abs(p.y - c.baseY) > 2) continue;
      this.collectibles.splice(i, 1);
      const at = c.obj.getWorldPosition(new THREE.Vector3());
      c.obj.removeFromParent();
      save.card(card.id).collected.push(c.key);
      save.commit();
      bus.emit('collect:picked', { cardId: card.id, id: c.key, group: c.group, x: at.x, y: at.y, z: at.z });
    }
  }

  /** 阴影相机跟随玩家，并对齐到阴影贴图的像素网格（否则走动时阴影边缘会抖） */
  private followShadow(): void {
    const texel = (SHADOW_RANGE * 2) / this.sun.shadow.mapSize.x;
    const t = this.sun.target.position;
    t.set(Math.round(this.playerPosition.x / texel) * texel, 0, Math.round(this.playerPosition.z / texel) * texel);
    this.sun.position.copy(t).addScaledVector(this.sunDir, 80);
    this.sun.target.updateMatrixWorld();
  }

  private applyPalette(p: Palette): void {
    const scene = this.engine.scene;
    scene.background = null; // 天空由 Sky 穹顶绘制
    scene.fog = new THREE.Fog(p.fog, p.fogNear, p.fogFar);
    const dir = new THREE.Vector3(...(p.sunDir ?? [0.5, 0.8, 0.3])).normalize();
    this.sunDir.copy(dir);
    this.farGround.material = toonMaterial(p.ground);
    this.followShadow();
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.set(p.skyLight);
    this.hemi.groundColor.set(p.groundLight);
    this.hemi.intensity = p.ambientIntensity;
    this.sky.set(p.sky, p.fog, p.sun, dir);
    this.engine.post.setStyle({ ink: p.outline, fog: p.fog, fogNear: p.fogNear, fogFar: p.fogFar });
  }
}
