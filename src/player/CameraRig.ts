/**
 * 相机控制：第三人称（默认）/ 第一人称，按 V 切换。
 * 鼠标（pointer lock 后）或方向键 ←→↑↓ 转视角，滚轮调第三人称距离。
 */
import * as THREE from 'three';
import type { Engine } from '@/core/Engine';
import { bus } from '@/core/events';
import { getSettings } from '@/core/settings';

export type CameraMode = 'third' | 'first';

const EYE_HEIGHT = 1.0;
const PIVOT_HEIGHT = 0.9;

/** 相机与墙保持的距离 */
const WALL_MARGIN = 0.35;

export class CameraRig {
  mode: CameraMode = 'third';
  /** 水平角，0 = 看向 -Z */
  yaw = 0;
  pitch = -0.25;
  /** 玩家想要的距离（滚轮调节） */
  distance = 6;
  /** 实际距离：被墙挡住时会缩短，离开后慢慢恢复 */
  private actual = 6;
  private pivot = new THREE.Vector3();
  private ray = new THREE.Ray();
  private hit = new THREE.Vector3();
  private firstFrame = true;

  constructor(private engine: Engine, private getColliders: () => THREE.Box3[] = () => []) {}

  setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'first') this.pitch = 0;
    bus.emit('camera:mode', { mode });
  }

  /** 传送后调用：相机立刻到位，不做平滑 */
  snap(): void {
    this.firstFrame = true;
  }

  /** frozen = UI 弹窗打开中：只跟随目标，不响应输入 */
  update(dt: number, target: THREE.Vector3, frozen = false): void {
    const { input, camera } = this.engine;
    const { dx, dy } = input.consumeMouseDelta();
    const wheel = input.consumeWheel();
    const realDt = dt;
    if (frozen) dt = 0;
    else if (input.wasPressed('KeyV')) this.setMode(this.mode === 'third' ? 'first' : 'third');

    const sens = frozen ? 0 : 0.0025 * getSettings().mouseSensitivity;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    const keyTurn = 2.2 * dt;
    if (input.isDown('ArrowLeft')) this.yaw += keyTurn;
    if (input.isDown('ArrowRight')) this.yaw -= keyTurn;
    if (input.isDown('ArrowUp')) this.pitch += keyTurn * 0.6;
    if (input.isDown('ArrowDown')) this.pitch -= keyTurn * 0.6;
    this.distance = THREE.MathUtils.clamp(this.distance + (frozen ? 0 : wheel) * 0.8, 3, 14);

    if (this.mode === 'first') {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.3, 1.3);
      camera.position.set(target.x, target.y + EYE_HEIGHT, target.z);
      camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      this.firstFrame = true; // 切回第三人称时直接到位
      return;
    }

    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.2, 0.35);
    // 跟随点平滑追上玩家（竖直方向更软，跳跃时镜头不会跟着猛抖）
    const goal = this.hit.set(target.x, target.y + PIVOT_HEIGHT, target.z);
    if (this.firstFrame) this.pivot.copy(goal);
    else {
      const kxz = 1 - Math.exp(-18 * realDt);
      const ky = 1 - Math.exp(-7 * realDt);
      this.pivot.x += (goal.x - this.pivot.x) * kxz;
      this.pivot.z += (goal.z - this.pivot.z) * kxz;
      this.pivot.y += (goal.y - this.pivot.y) * ky;
    }

    const cp = Math.cos(this.pitch);
    const dir = this.ray.direction.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();
    this.ray.origin.copy(this.pivot);

    // 防穿墙：从跟随点向后打射线，被高的碰撞体挡住就把相机拉近
    let free = this.distance;
    for (const b of this.getColliders()) {
      if (b.max.y < 2.2 || b.containsPoint(this.pivot)) continue; // 矮的东西（NPC、灯笼）不挡镜头
      if (this.ray.intersectBox(b, this.hit)) {
        free = Math.min(free, this.hit.distanceTo(this.pivot) - WALL_MARGIN);
      }
    }
    free = Math.max(free, 0.8);
    // 被挡住时立刻拉近，恢复时慢慢拉远
    if (this.firstFrame || free < this.actual) this.actual = free;
    else this.actual += (free - this.actual) * (1 - Math.exp(-4 * realDt));
    this.firstFrame = false;

    camera.position.copy(this.pivot).addScaledVector(dir, this.actual);
    camera.position.y = Math.max(camera.position.y, 0.3);
    camera.lookAt(this.pivot);
  }
}
