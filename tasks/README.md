# 任务看板

状态：`todo` 待做 · `todo（小修）` 审阅后小改，改完直接 `done` · `doing` 进行中 · `review` 待 Claude 审阅 · `done` 完成 · `blocked` 卡住（写明原因）

**Cursor**：挑 `todo` 且「依赖」都已 `done` 的卡（依赖为 `review` 也可以先开工）。改状态时**同时更新本表和任务卡头部**。
**Claude**：审阅 `review` 的卡，通过 → `done`，不通过 → 在卡底部写审阅意见，状态回 `todo`。

| ID | 任务 | 类型 | 依赖 | 状态 |
|---|---|---|---|---|
| [T01](T01-props-library.md) | 通用道具库 | 🎨 美术 | — | done |
| [T02](T02-map-tokyo.md) | 东京地图卡完整版 | 🎨 美术 | T01 | done |
| [T03](T03-avatar-model.md) | Q 版角色模型 + 程序动画 | 🎨 美术 | — | done |
| [T04](T04-outfits.md) | 服装系统 + 当地服装 | 🎨 美术 | T03 | done |
| [T05](T05-ui-passport.md) | 护照选卡界面 | 🖥 UI | — | done |
| [T06](T06-ui-settings-hud.md) | 设置面板 + 正式 HUD | 🖥 UI | — | done |
| [T07](T07-travel-transition.md) | 地图切换过场动画 | 🖥 UI | T05 | done |
| [T08](T08-map-giza.md) | 吉萨地图卡完整版 | 🎨 美术 | T01 | done |
| [T09](T09-map-paris.md) | 巴黎地图卡（新） | 🎨 美术 | T01 | done |
| [T10](T10-npc-dialogue.md) | NPC 对话框 | 🖥 UI | — | done |
| [T11](T11-ambient-fx.md) | 环境特效（花瓣/沙尘/云） | ✨ 特效 | — | todo |
| [T12](T12-ui-key-routing.md) | UI 迁移到按键路由 + 收尾 | 🖥 UI | T05, T06, T10 | done |
| [T13](T13-journal-ui.md) | 旅行手帐 + 提示条 + 盖章（玩法界面） | 🖥 UI | — | todo |
| [T14](T14-tokyo-gameplay.md) | 东京玩法内容 | 🎨 美术 + 内容 | — | todo |
| [T15](T15-photo-mode.md) | 拍照模式 + 相册 | 🖥 UI | T13 | todo |
| [T16](T16-juice.md) | 手感与动效 | ✨ 特效 | — | todo |
| [T17](T17-audio.md) | 音效与音乐（程序合成） | 🔊 音频 | — | todo |
| [T18](T18-ground-detail.md) | 地面与环境细节（东京） | 🎨 美术 | — | todo |
| [T19](T19-giza-paris-gameplay.md) | 吉萨、巴黎：补玩法 + 地面细节 + 边界 | 🎨 美术 + 内容 | T14, T18 | todo |

建议顺序（当前）：**先把东京做成“样板间”**，再铺到其他地图。

1. T13（玩法界面）+ T14（东京玩法）+ T18（东京地面细节）—— 可并行，优先级最高
2. T16（手感）+ T17（声音）—— 可并行
3. T15（拍照）
4. T19（把吉萨、巴黎补到样板间的标准）+ T11（环境特效）

## Claude 保留任务（Cursor 不做）

- AI 导游：接入大模型，根据 `NpcDef.guide` 实时讲解（等人类确认后开始）
- 相机“自由取景”开关（T15 拍照模式需要）
- 碰撞升级（可以站到物体上、斜坡）
- 调色板量化 / 抖动（可选的更强像素风）

已完成的核心：后期管线（墨线描边 + 泛光）、渐变天空、跟随阴影、相机避墙、存档、旅行目标系统。

新任务卡模板：[_TEMPLATE.md](_TEMPLATE.md)
