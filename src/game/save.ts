/**
 * 存档（🔒 Claude 保留区）。保存在 localStorage，读写失败时静默回退到空存档。
 * 其他模块只通过这里读写进度；改动后调用 save.commit() 落盘并广播 'save:changed'。
 */
import { bus } from '@/core/events';

export interface CardSave {
  /** 到过这张地图 */
  visited: boolean;
  /** 目标进度：goalId → 当前数值 */
  goals: Record<string, number>;
  /** 已拾取的收集品 id */
  collected: string[];
  /** 是否已盖章（所有目标完成） */
  stamped: boolean;
}

export interface SaveData {
  v: 1;
  cards: Record<string, CardSave>;
  /** 已解锁的服装 id */
  outfits: string[];
  /** 当前穿着 */
  equipped: string;
  /** 相册：照片 data URL（最多 MAX_PHOTOS 张，新的在前） */
  photos: { cardId: string; url: string; at: number }[];
}

const KEY = 'ai-travel:save';
export const MAX_PHOTOS = 12;

function empty(): SaveData {
  return { v: 1, cards: {}, outfits: ['default'], equipped: 'default', photos: [] };
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.v === 1) return { ...empty(), ...d };
    }
  } catch {
    /* ignore */
  }
  return empty();
}

let data = load();

export const save = {
  get data(): Readonly<SaveData> {
    return data;
  },

  /** 取某张地图卡的存档（不存在则创建） */
  card(id: string): CardSave {
    return (data.cards[id] ??= { visited: false, goals: {}, collected: [], stamped: false });
  },

  isOutfitUnlocked(id: string): boolean {
    return data.outfits.includes(id);
  },

  /** 解锁服装。已解锁返回 false */
  unlockOutfit(id: string): boolean {
    if (data.outfits.includes(id)) return false;
    data.outfits.push(id);
    this.commit();
    bus.emit('outfit:unlocked', { outfitId: id });
    return true;
  },

  setEquipped(id: string): void {
    if (data.equipped === id) return;
    data.equipped = id;
    this.commit();
  },

  addPhoto(cardId: string, url: string): void {
    data.photos.unshift({ cardId, url, at: Date.now() });
    data.photos.length = Math.min(data.photos.length, MAX_PHOTOS);
    this.commit();
  },

  /** 盖章总数（护照、解锁新地图用） */
  stampCount(): number {
    return Object.values(data.cards).filter((c) => c.stamped).length;
  },

  commit(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* 存储满了（多半是照片）：丢掉最旧的照片再试一次 */
      data.photos.pop();
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
      } catch {
        /* ignore */
      }
    }
    bus.emit('save:changed', {});
  },

  /** 清空存档（设置面板里的“重新开始”） */
  reset(): void {
    data = empty();
    this.commit();
  },
};
