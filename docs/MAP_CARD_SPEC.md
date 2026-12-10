# 地图卡制作规范

一张地图卡 = 一个城市/景点的**小场景**（约 90m × 90m），重点是“一眼认出来是哪里”。

## 文件结构

```
src/maps/<id>/
├── index.ts      MapCardDef（基本信息 + npcs + goals + build）
├── palette.ts    调色板
├── gameplay.ts   目标用到的互动物、收集品、区域
└── *.ts          （可选）本地图专属模型，如 landmark.ts、layout.ts
```

从 `src/maps/_template/` 复制开始，完成后在 `src/world/registry.ts` 注册。

## 场景构成（每张卡都要有）

1. **地标**（1 个，必须）：最能代表这个地方的东西，放在出生点正前方远处，出生时就能看到
2. **街景 / 环境**（主体）：2~3 种建筑或自然元素重复 + 变化，营造“当地感”
3. **路径**：一条从出生点通往地标的路，引导玩家走过去
4. **点缀**：当地特色小物（自动售货机、咖啡桌、骆驼、船…）
5. **NPC**（≥ 1）：至少一个导游 NPC，站在出生点附近，`lines` 写 2~4 句欢迎和介绍
6. **边界**：地图边缘用建筑 / 山 / 树林 / 水自然围住，配合雾让玩家看不到“世界尽头”
7. **当地服装**：在 `src/avatar/outfits.ts` 加至少 1 套，`origin` = 地图 id
8. **玩法**（必须）：4~6 个旅行目标，逛完整张地图正好做完（见下方「玩法」）

## 布局建议

```
            [ 边界：建筑/山/树 ]
     ┌──────────────────────────────┐
     │            ★ 地标             │  z = -30 附近
     │             ║                │
     │   建筑      ║ 路径     建筑   │
     │   点缀      ║          点缀   │
     │             ║  NPC           │
     │             ● 出生点          │  z = +20 附近，yaw 0 朝 -Z 看向地标
     └──────────────────────────────┘
```

## 代码约定

- 用 `ctx.add(obj, { collide: true })` 添加大物体（建筑、墙、地标），玩家走不进去
- 小装饰（< 1m）不加碰撞
- 随机布局只用 `ctx.rand()`（可复现），不要用 `Math.random()`
- 动画（旋转、飘动）用 `ctx.onUpdate((dt, t) => ...)`，卸载时自动清理
- 不要往 `engine.scene` 直接加东西，不要持有地图外的引用

## 玩法：旅行目标

每张卡在 `goals` 里声明目标，核心（`src/game/goals.ts`）自动记进度、存档；全部完成 → 护照盖章。
目标可以带奖励服装（`reward: { outfit }`），没有被任何目标奖励的服装默认就能穿。

| kind | 含义 | target | 场景里要放什么 |
|---|---|---|---|
| `talk` | 和 NPC 对话 | npc id | `npcs` 里的 NPC |
| `visit` | 走到某处 | zone id | `ctx.addZone({ id, x, z, radius })` |
| `interact` | 用某个东西 | interactable id | `ctx.addInteractable({ id, at, prompt, onUse })` |
| `collect` | 收集一组东西 | group | `ctx.addCollectible(obj, { group, id })` × N，`count: N` |
| `photo` | 在某处拍照 | zone id | `ctx.addZone(...)`（拍照模式 T15） |

```ts
goals: [
  { id: 'pray', title: '在本殿参拜', hint: '穿过鸟居一直走', kind: 'interact', target: 'offering', reward: { outfit: 'tokyo-yukata' } },
  { id: 'cats', title: '找到 3 只招财猫', kind: 'collect', target: 'cat', count: 3 },
],
```

设计要点：

- 第一个目标永远是“和出生点的导游说话”，由导游的台词把后面的目标带出来
- 目标要**把玩家带到地图的每个角落**：地标一个、街区一个、角落里藏收集品
- 互动要有**看得见的反馈**：`onUse` 里让东西动起来（`ctx.onUpdate`）、亮起来（emissive）、或说句话
  （`bus.emit('dialogue:play', { speaker, lines })` / `bus.emit('ui:toast', { text })`）
- 收集品做成当地特色（东京招财猫、吉萨圣甲虫、巴黎马卡龙），藏在“绕一下就能看到”的位置
- 多个 interactable 可以共用一个 id + `once: true` 来做“点亮 3 盏灯”这类计数
- 现成例子：`src/maps/tokyo/`

## 当前地图卡

| id | 名称 | 时间/氛围 | 地标 | 状态 |
|---|---|---|---|---|
| tokyo | 东京 | 黄昏 · 樱花粉 + 霓虹紫 | 鸟居 + 神社 | 场景完成；玩法 T14、细节 T18 |
| egypt | 吉萨 | 正午 · 沙金 + 天蓝 | 金字塔 + 狮身人面像 | 场景完成；玩法与细节 T19 |
| paris | 巴黎 | 清晨 · 奶油白 + 灰蓝 | 埃菲尔铁塔 | 场景完成；玩法与细节 T19 |
