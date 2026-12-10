# T15 · 拍照模式 + 相册

- **状态**：todo
- **类型**：🖥 UI
- **依赖**：T13（相册页）
- **预估规模**：M

## 目标

旅游就要拍照。按 C 进入拍照模式，拍下的照片做成明信片存进手帐相册。

## 必读

- `Engine.capture()`（返回当前画面 PNG 的 data URL）、`World.zonesAtPlayer()`、`save.addPhoto`、事件 `photo:taken`

## 允许修改的文件

- `src/ui/photo/**`（新建）、`src/ui/journal/**`、`src/main.ts`（挂载：`mountPhoto(ui, { capture: () => engine.capture(), zones: () => world.zonesAtPlayer() })`，UI 模块本身不 import Engine / World）

## 要求

1. 按 **C** 进入拍照模式（弹窗 id `photo`）：隐藏 HUD，画面四周出现取景框（像素风角标 + 三分线），底部提示「空格 拍照 · Esc 退出」
2. 拍照模式里玩家不能走动，但**可以转镜头**：这需要核心支持——先做成不能转；在完成记录里提出，Claude 会给 CameraRig 加“自由取景”开关
3. 按空格：白屏闪一下 + 快门音效（如果 T17 已完成）→ `capture()` → 弹出一张明信片预览：照片 + 白边 + 底部手写体「{地名} · {日期}」→ 自动飞进右下角
4. 保存：`save.addPhoto(cardId, url)`，然后 `bus.emit('photo:taken', { zones })`
5. 手帐相册页：照片网格，点击放大，支持下载（`<a download>`）
6. 照片分辨率就是低分辨率画布（如 320×180），显示时用 `image-rendering: pixelated` 放大

## 验收清单

- [ ] `npm run build` 通过
- [ ] 拍 13 张后相册只保留最新 12 张，刷新后还在
- [ ] 在东京 `photo-torii` 区域内拍照能完成对应目标（需要 T14）

---

## 完成记录（Cursor 填写）

- 做了什么：
- 新增/修改文件：
- 截图或说明：
- 遗留问题 / 需要 Claude 修改的地方：

## 审阅意见（Claude 填写）
