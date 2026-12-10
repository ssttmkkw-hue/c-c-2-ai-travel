/**
 * 旅行目标（🔒 Claude 保留区）。每张地图卡在 MapCardDef.goals 里声明 3~6 个小目标，
 * 全部完成 = 这张卡在护照上盖章。本模块只负责“记账”：监听事件 → 更新存档 → 广播进度。
 * 界面（手帐、提示条、盖章动画）由 UI 监听 'goal:progress' / 'card:stamped' 实现。
 *
 * 目标类型（kind）与触发方式：
 *   talk      和 npc 对话                 target = NpcDef.id
 *   visit     走进某个区域                 target = ctx.addZone 的 id
 *   collect   收集一组物品                 target = ctx.addCollectible 的 group，count = 需要的数量
 *   interact  使用某个可互动物体           target = ctx.addInteractable 的 id，count = 需要的次数（默认 1）
 *   photo     站在某个区域里拍照           target = 区域 id（'*' = 任意位置）
 */
import { bus } from '@/core/events';
import type { MapCardDef } from '@/world/MapCard';
import { save } from './save';

export interface GoalDef {
  id: string;
  /** 显示在手帐里的标题，如「在本殿前摇铃祈福」 */
  title: string;
  /** 可选提示，如「沿参道一直走到尽头」 */
  hint?: string;
  kind: 'talk' | 'visit' | 'collect' | 'interact' | 'photo';
  target: string;
  /** 需要的数量，默认 1 */
  count?: number;
  /** 完成奖励 */
  reward?: { outfit?: string };
}

export interface GoalState {
  goal: GoalDef;
  value: number;
  target: number;
  done: boolean;
}

let current: MapCardDef | null = null;

/** 查询某张卡的全部目标进度（手帐界面用） */
export function getGoals(card: MapCardDef): GoalState[] {
  const s = save.card(card.id);
  return (card.goals ?? []).map((goal) => {
    const target = goal.count ?? 1;
    const value = Math.min(s.goals[goal.id] ?? 0, target);
    return { goal, value, target, done: value >= target };
  });
}

function advance(match: (g: GoalDef) => boolean, setTo?: (g: GoalDef) => number): void {
  const card = current;
  if (!card) return;
  const s = save.card(card.id);
  let changed = false;
  for (const goal of card.goals ?? []) {
    if (!match(goal)) continue;
    const target = goal.count ?? 1;
    const before = s.goals[goal.id] ?? 0;
    if (before >= target) continue;
    const value = Math.min(target, setTo ? setTo(goal) : before + 1);
    if (value <= before) continue;
    s.goals[goal.id] = value;
    changed = true;
    const done = value >= target;
    bus.emit('goal:progress', { cardId: card.id, goalId: goal.id, value, target, done });
    if (done && goal.reward?.outfit) save.unlockOutfit(goal.reward.outfit);
  }
  if (!changed) return;
  if (!s.stamped && getGoals(card).every((g) => g.done)) {
    s.stamped = true;
    save.commit();
    bus.emit('card:stamped', { cardId: card.id });
  } else save.commit();
}

/** 在 main.ts 中调用一次 */
export function initGoals(): void {
  bus.on('map:loaded', ({ card }) => {
    current = card;
    const s = save.card(card.id);
    if (!s.visited) {
      s.visited = true;
      save.commit();
    }
  });
  bus.on('npc:interact', ({ npcId }) => advance((g) => g.kind === 'talk' && g.target === npcId));
  bus.on('zone:enter', ({ id }) => advance((g) => g.kind === 'visit' && g.target === id));
  bus.on('interact:used', ({ id }) => advance((g) => g.kind === 'interact' && g.target === id));
  bus.on('collect:picked', ({ cardId, group }) => {
    const prefix = `${group}:`;
    const have = save.card(cardId).collected.filter((c) => c.startsWith(prefix)).length;
    advance((g) => g.kind === 'collect' && g.target === group, () => have);
  });
  bus.on('photo:taken', ({ zones }) =>
    advance((g) => g.kind === 'photo' && (g.target === '*' || zones.includes(g.target))),
  );
}
