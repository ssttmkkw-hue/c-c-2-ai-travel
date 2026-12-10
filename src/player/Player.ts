/**
 * 玩家：移动、跳跃、碰撞、NPC 交互检测。
 * WASD 移动（相对相机方向），Shift 跑，Space 跳，E 交互。
 */
import * as THREE from 'three';
import type { Engine } from '@/core/Engine';
import { bus } from '@/core/events';
import { modals } from '@/core/ui';
import { save } from '@/game/save';
import type { World } from '@/world/World';
import { createAvatar } from '@/avatar';
import type { AvatarRig } from '@/avatar/types';
import { CameraRig } from './CameraRig';

const WALK = 4;
const RUN = 7.5;
const JUMP = 6.5;
const GRAVITY = 20;
const RADIUS = 0.35;
const HEIGHT = 1.2;
const INTERACT_RANGE = 2.2;

export class Player {
  readonly position = new THREE.Vector3();
  readonly cam: CameraRig;
  avatar: AvatarRig;
  private velY = 0;
  private facing = 0;
  private nearbyNpc: string | null = null;
  private nearbyId: string | null = null;

  constructor(private engine: Engine, private world: World) {
    this.cam = new CameraRig(engine, () => world.colliders);
    this.avatar = createAvatar(save.data.equipped);
    engine.scene.add(this.avatar.root);
    bus.on('map:loaded', ({ card }) => this.teleport(card.spawn.x, card.spawn.z, card.spawn.yaw));
    bus.on('camera:mode', ({ mode }) => (this.avatar.root.visible = mode === 'third'));
    bus.on('outfit:equip', ({ outfitId }) => {
      this.avatar.setOutfit(outfitId);
      save.setEquipped(outfitId);
    });
    engine.onUpdate((dt) => this.update(dt));
  }

  teleport(x: number, z: number, yaw: number): void {
    this.position.set(x, 0, z);
    this.velY = 0;
    this.facing = this.cam.yaw = yaw;
    this.cam.snap();
  }

  /** 是否有 UI 弹窗打开（此时冻结玩家输入） */
  get inputBlocked(): boolean {
    return modals.any();
  }

  private update(dt: number): void {
    const { input } = this.engine;
    const blocked = this.inputBlocked;
    const down = (code: string) => !blocked && input.isDown(code);

    // ---- 水平移动（相对相机朝向） ----
    const f = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0);
    const s = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
    const move = new THREE.Vector3();
    if (f || s) {
      const yaw = this.cam.yaw;
      move.set(-Math.sin(yaw) * f + Math.cos(yaw) * s, 0, -Math.cos(yaw) * f - Math.sin(yaw) * s);
      move.normalize().multiplyScalar(down('ShiftLeft') || down('ShiftRight') ? RUN : WALK);
      this.facing = dampAngle(this.facing, Math.atan2(-move.x, -move.z), 12 * dt);
    }
    this.position.addScaledVector(move, dt);

    // ---- 跳跃 / 重力（地面固定 y=0） ----
    const onGround = this.position.y <= 0.0001;
    if (onGround && !blocked && input.wasPressed('Space')) this.velY = JUMP;
    this.velY -= GRAVITY * dt;
    this.position.y = Math.max(0, this.position.y + this.velY * dt);
    if (this.position.y === 0) this.velY = Math.max(this.velY, 0);

    this.resolveCollisions();

    // ---- 相机 & 角色 ----
    this.cam.update(dt, this.position, blocked);
    if (this.cam.mode === 'first') this.facing = this.cam.yaw;
    this.avatar.root.position.copy(this.position);
    this.avatar.root.rotation.y = this.facing;
    this.avatar.animate(dt, move.length(), this.position.y > 0.01);
    this.world.playerPosition.copy(this.position);

    this.checkInteract(!blocked && input.wasPressed('KeyE'));
  }

  /** 圆柱(玩家) vs 轴对齐盒(建筑) 的 XZ 平面推出 */
  private resolveCollisions(): void {
    const p = this.position;
    for (const b of this.world.colliders) {
      if (b.max.y < p.y + 0.2 || b.min.y > p.y + HEIGHT) continue;
      const cx = THREE.MathUtils.clamp(p.x, b.min.x, b.max.x);
      const cz = THREE.MathUtils.clamp(p.z, b.min.z, b.max.z);
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > RADIUS * RADIUS) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * RADIUS;
        p.z = cz + (dz / d) * RADIUS;
      } else {
        // 中心已经在盒子内部：沿最短方向推出
        const pushes = [b.min.x - RADIUS - p.x, b.max.x + RADIUS - p.x, b.min.z - RADIUS - p.z, b.max.z + RADIUS - p.z];
        const i = pushes.reduce((best, v, idx) => (Math.abs(v) < Math.abs(pushes[best]) ? idx : best), 0);
        if (i < 2) p.x += pushes[i];
        else p.z += pushes[i];
      }
    }
    const half = this.world.current?.halfSize ?? 50;
    p.x = THREE.MathUtils.clamp(p.x, -half, half);
    p.z = THREE.MathUtils.clamp(p.z, -half, half);
  }

  /** 找最近的可互动对象（NPC 或物体），广播提示，按 E 时触发 */
  private checkInteract(pressed: boolean): void {
    type Hit = { id: string; kind: 'npc' | 'object'; prompt: string; use: () => void };
    let best: Hit | null = null;
    let bestD = Infinity;
    for (const n of this.world.npcs) {
      const d = n.object.position.distanceTo(this.position);
      if (d < INTERACT_RANGE && d < bestD) {
        bestD = d;
        best = { id: n.id, kind: 'npc', prompt: '交谈', use: () => bus.emit('npc:interact', { npcId: n.id }) };
      }
    }
    for (const it of this.world.interactables) {
      const d = Math.hypot(it.position.x - this.position.x, it.position.z - this.position.z);
      if (d < (it.def.radius ?? INTERACT_RANGE) && d < bestD) {
        bestD = d;
        best = {
          id: it.def.id,
          kind: 'object',
          prompt: it.def.prompt,
          use: () => {
            if (it.def.once) this.world.interactables.splice(this.world.interactables.indexOf(it), 1);
            it.def.onUse?.();
            bus.emit('interact:used', { id: it.def.id });
          },
        };
      }
    }
    const id = best?.id ?? null;
    if (id !== this.nearbyId) {
      this.nearbyId = id;
      bus.emit('interact:nearby', best ? { id: best.id, kind: best.kind, prompt: best.prompt } : { id: null });
      // 兼容旧事件：只在 NPC 变化时通知
      const npcId = best?.kind === 'npc' ? best.id : null;
      if (npcId !== this.nearbyNpc) {
        this.nearbyNpc = npcId;
        bus.emit('npc:nearby', { npcId });
      }
    }
    if (pressed && best) best.use();
  }
}

function dampAngle(from: number, to: number, t: number): number {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return from + d * Math.min(1, t);
}
