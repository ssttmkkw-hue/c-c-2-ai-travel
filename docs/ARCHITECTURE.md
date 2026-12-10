# 架构

```
src/
├── main.ts              入口：组装 Engine / World / Player / UI
├── core/                🔒 引擎层
│   ├── Engine.ts        渲染器、主循环、像素化（低分辨率画布 + CSS pixelated 放大）
│   ├── Input.ts         键鼠输入、pointer lock
│   ├── events.ts        全局事件总线 bus（类型安全）
│   ├── ui.ts            弹窗栈 modals + 按键路由 keys.bind（UI 快捷键唯一入口）
│   └── settings.ts      玩家设置（像素大小、描边、灵敏度、音量），持久化
├── render/              🔒 风格层
│   ├── toon.ts          卡通材质（3 阶硬阴影，额外输出发光通道）
│   ├── PostFX.ts        后期管线：深度/法线墨线描边、雾中淡出、发光泛光、特效层
│   ├── Sky.ts           渐变天空 + 太阳
│   └── palette.ts       调色板类型
├── game/                🔒 玩法核心（不含界面）
│   ├── save.ts          存档：各地图进度、已解锁服装、照片
│   └── goals.ts         旅行目标：监听事件 → 记进度 → 发奖励 → 盖章
├── art/
│   ├── kit.ts           🔒 基础件：box / cylinder / cone / ball / prism / group / place
│   ├── colors.ts        🎨 材质固有色
│   └── props/           🎨 道具库
├── world/
│   ├── MapCard.ts       🔒 地图卡契约（MapCardDef / MapBuildContext）
│   ├── World.ts         🔒 地图加载卸载、调色板 → 灯光雾天空、碰撞盒、互动物/收集品/区域
│   ├── registry.ts      地图卡注册表
│   └── rng.ts           可复现随机数
├── maps/<id>/           🎨 每张地图卡：index.ts + palette.ts（+ 自己的局部模块）
├── player/              🔒 玩家移动、碰撞、相机（第一/第三人称）
├── avatar/              角色：types.ts 🔒，其余 🎨
├── npc/                 NPC：types.ts 🔒，spawn.ts 生成
├── ui/                  🎨 界面（可只读 import game/save、game/goals）
├── fx/                  🎨 特效（放特效层：kit.fx）
└── audio/               🎨 音效与音乐（T17）
```

## 数据流

```
UI ──bus.emit('map:request')──▶ World.load()
                                  ├─ emit 'map:loading'  （过场动画开始）
                                  ├─ 应用调色板（天空/雾/灯光/描边色）
                                  ├─ card.build(ctx)     （地图卡往场景里加东西）
                                  ├─ spawnNpcs()
                                  └─ emit 'map:loaded'   → Player 传送到出生点、UI 更新
Player ──每帧──▶ 移动/碰撞 → CameraRig（平滑跟随、遇墙拉近）
                 → 找最近的 NPC / 互动物 → emit 'interact:nearby'；按 E → 'npc:interact' 或 'interact:used'
World  ──每帧──▶ 区域进出 → 'zone:enter'；收集品拾取 → 'collect:picked'
goals  ◀─ 监听以上事件 ─▶ 'goal:progress' → 'outfit:unlocked' → 'card:stamped'（并写入 save）
UI     ◀─ 监听 goal / toast / stamped，显示追踪条、提示、盖章、手帐
```

## 渲染管线（每帧）

```
① 场景(0 层) → 颜色 + 发光 + 深度      ② 同一场景用法线材质再画一遍
③ 合成：深度边缘 → 墨线；法线折角 → 亮线；远处随雾淡出
④ 特效层(kit.fx) 画在合成结果上（带深度遮挡，无描边）
⑤ 发光通道模糊 → 泛光叠加 → 输出到低分辨率画布 → CSS 放大成像素风
```

所以：**0 层的物体必须用 `toonMaterial`**（kit 自动保证）；其他材质的东西走 `kit.fx`。

## 事件一览（`src/core/events.ts`）

| 事件 | 发出方 | 用途 |
|---|---|---|
| `map:request {id}` | UI | 请求切换地图卡 |
| `map:loading {from,to}` | World | 开始加载（过场动画） |
| `map:loaded {card}` | World | 加载完成 |
| `settings:changed` | settings | 设置变化 |
| `camera:mode {mode}` | CameraRig | 视角切换 |
| `npc:nearby {npcId}` | Player | 附近可交互 NPC 变化 |
| `npc:interact {npcId}` | Player | 按 E 交互 |
| `outfit:equip {outfitId}` | 衣柜 UI | 换装 |
| `ui:modal {id, open}` | 任意弹窗 UI | 打开时冻结玩家输入、释放鼠标 |
| `interact:nearby {id, kind, prompt}` | Player | 附近可互动对象变化（HUD 显示「按 E + prompt」） |
| `interact:used {id}` | Player | 用了一个互动物 |
| `zone:enter {id}` | World | 走进一个区域 |
| `collect:picked {cardId,id,group,x,y,z}` | World | 拾取收集品 |
| `goal:progress {cardId,goalId,value,target,done}` | goals | 目标进度变化 |
| `card:stamped {cardId}` | goals | 一张卡的目标全部完成 |
| `outfit:unlocked {outfitId}` | goals | 解锁服装 |
| `photo:taken {zones}` | 拍照 UI | 拍了一张照（zones = 当时所在区域） |
| `ui:toast {text, icon?}` | 任意 | 请求显示一条提示 |
| `dialogue:play {speaker, lines}` | 任意 | 请求对话框播放一段话 |
| `save:changed` | save | 存档变化（UI 刷新） |

`map:loading` 带 `waitFor(promise)`：过场动画用它让 World 等遮罩盖满后再切场景。

需要新事件？在任务卡完成记录里提出，由 Claude 添加。

## 关键约束

- **像素化**：画布分辨率 = 窗口 / pixelSize。所有 UI 都是 HTML 叠在 `#ui` 上，不受像素化影响。
  如果想让 UI 也有像素感，用像素字体 + 无抗锯齿的 CSS（`image-rendering: pixelated`）。
- **碰撞**：只有 XZ 平面的轴对齐盒（AABB）。地面固定 y=0。旋转过的物体会用其包围盒，
  所以斜放的大物体请手动 `ctx.addCollider()` 更贴合的盒子。
- **材质**：`toonMaterial()` 全局按颜色缓存，卸载地图时不释放材质，只释放几何体。
- **性能目标**：普通笔记本 60fps。场景会画两遍（颜色 + 法线），单张地图建议 < 1200 个 mesh。
  大量重复物体（草、花瓣）用 `InstancedMesh`，在 `src/fx/` 中实现。
