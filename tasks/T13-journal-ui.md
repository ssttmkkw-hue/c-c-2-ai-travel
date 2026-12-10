# T13 · 旅行手帐 + 提示条 + 盖章（玩法界面）

- **状态**：todo
- **类型**：🖥 UI
- **依赖**：—
- **预估规模**：L

## 目标

Claude 已经做好玩法的“记账”核心（目标、收集、互动、存档、盖章），但玩家现在**完全看不到**。本卡把它们显示出来，是“有玩法感”的关键一步。

## 必读

- `src/game/goals.ts`（目标类型、`getGoals(card)`）、`src/game/save.ts`（`save` 的只读查询）
- `src/core/events.ts` 里新增的事件：`interact:nearby` `goal:progress` `card:stamped` `outfit:unlocked` `collect:picked` `ui:toast` `dialogue:play` `save:changed`
- `src/maps/tokyo/index.ts` 的 `goals` 和 `buildGameplaySample`（现成的测试数据）
- AGENTS.md 规则 4（UI 现在允许**只读** import `@/game/save` 和 `@/game/goals`）

## 允许修改的文件

- `src/ui/**`、`src/main.ts`（挂载）

## 要求

1. **HUD 互动提示**：改为监听 `interact:nearby`，显示「按 E {prompt}」（如“按 E 参拜”）。去掉对 `npc:nearby` 的依赖
2. **目标追踪条**（常驻 HUD 右上角）：显示当前地图未完成目标里的第一条 + 总进度「2/4」。目标完成时该行打勾、划掉、换下一条，有一个小动画
3. **提示条 toast**（屏幕上方居中，像素风，自动消失，可排队）：
   - 监听 `ui:toast` 直接显示
   - `goal:progress` 完成时：「✔ {目标标题}」；未完成的收集类：「招财猫 2/3」
   - `outfit:unlocked`：「👘 获得新服装：{名字}」
4. **盖章动画**：`card:stamped` 时全屏中央砸下一个大印章「{地名} 旅行完成」，带缩放 + 抖动 + 墨迹，1.5 秒后收起。期间不要用 `ui:modal` 冻结玩家
5. **旅行手帐**（按 **J** 打开/关闭，`keys.bind`，弹窗 id `journal`）：
   - 左页：当前地图的目标清单（标题、提示、进度、奖励服装名），完成的打勾
   - 右页：相册（`save.data.photos`，T15 做完前显示“还没有照片”）
6. **护照**：每张卡显示目标进度「3/4」，已盖章的卡显示印章（和“当前位置”章区分开）。监听 `save:changed` 刷新
7. **衣柜**：未解锁的服装显示成剪影 + 🔒 + 解锁条件（从各地图卡 goals 的 reward 反查标题）；点击不换装。监听 `outfit:unlocked` 刷新
8. **`dialogue:play`**：对话框监听它，播放 `lines`（speaker 为空时隐藏名字牌）
9. **设置面板**加「重新开始旅行」按钮（二次确认后 `save.reset()` 并刷新页面）

## 验收清单

- [ ] `npm run build` 通过
- [ ] 清空存档后在东京走一遍：和小樱对话 → 找 3 只猫 → 走到本殿 → 参拜，每一步都有对应的提示、追踪条更新，最后盖章、解锁浴衣
- [ ] 刷新页面后手帐、护照、衣柜状态都保留
- [ ] 所有新快捷键走 `keys.bind`

---

## 完成记录（Cursor 填写）

- 做了什么：
- 新增/修改文件：
- 截图或说明：
- 遗留问题 / 需要 Claude 修改的地方：

## 审阅意见（Claude 填写）
