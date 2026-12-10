/**
 * 引擎：渲染器、主循环、更新回调。
 *
 * 像素化原理：WebGL 画布按 (窗口尺寸 / pixelSize) 的低分辨率渲染，
 * 再用 CSS 拉伸到全屏 + `image-rendering: pixelated`，得到清晰的像素块。
 * 描边、泛光等后期效果在同样的低分辨率下由 PostFX 完成（见 src/render/PostFX.ts）。
 */
import * as THREE from 'three';
import { Input } from './Input';
import { bus } from './events';
import { getSettings } from './settings';
import { PostFX } from '@/render/PostFX';

export type Updater = (dt: number, time: number) => void;

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  readonly input: Input;
  readonly post: PostFX;
  private updaters = new Set<Updater>();
  private clock = new THREE.Clock();
  private time = 0;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap; // 硬阴影更贴合像素风
    this.renderer.shadowMap.autoUpdate = false; // 由 PostFX 每帧触发一次
    this.renderer.info.autoReset = false; // 一帧多次 render，统计由 PostFX 每帧重置
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.post = new PostFX(this.renderer);
    const canvas = this.renderer.domElement;
    canvas.classList.add('game-canvas');
    container.appendChild(canvas);

    this.input = new Input(canvas);
    window.addEventListener('resize', () => this.resize());
    bus.on('settings:changed', (s) => {
      this.post.inkStrength = s.outline ? 1 : 0;
      this.resize();
    });
    this.post.inkStrength = getSettings().outline ? 1 : 0;
    this.resize();
  }

  /** 注册每帧回调，返回取消函数 */
  onUpdate(fn: Updater): () => void {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const ps = Math.max(1, Math.round(getSettings().pixelSize));
    const rw = Math.ceil(w / ps);
    const rh = Math.ceil(h / ps);
    this.renderer.setSize(rw, rh, false);
    this.post.setSize(rw, rh);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * 截取当前画面（拍照模式用）。立即渲染一帧并返回 PNG 的 data URL，分辨率 = 低分辨率画布。
   */
  capture(): string {
    this.post.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  start(): void {
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(this.clock.getDelta(), 1 / 20); // 防止切后台回来时 dt 爆炸
      this.time += dt;
      this.updaters.forEach((fn) => fn(dt, this.time));
      this.post.render(this.scene, this.camera);
      this.input.endFrame();
    });
  }
}
