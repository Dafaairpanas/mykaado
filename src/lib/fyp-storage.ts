import { db } from '@/lib/db';

export interface FypBookmarkItem {
  id: string;
  type: 'context' | 'quiz' | 'kanji_decomp' | 'surprise';
  jp: string;
  meaning: string;
  note: string;
  level: string;
  savedAt: number;
  sourceCardId?: string;
}

const BOOKMARKS_KEY = 'mykaado_fyp_bookmarks_v1';
const SWIPES_KEY = 'mykaado_fyp_swipes_v1';

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadFypBookmarks(): FypBookmarkItem[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function toggleFypBookmark(item: Omit<FypBookmarkItem, 'savedAt'>): Promise<FypBookmarkItem[]> {
  const current = loadFypBookmarks();
  const exists = current.some((b) => b.id === item.id);
  const next = exists
    ? current.filter((b) => b.id !== item.id)
    : [{ ...item, savedAt: Date.now() }, ...current];

  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }

  // Also sync into MyKaado's IndexedDB flashcard progress table as unmastered if added
  if (item.sourceCardId) {
    try {
      if (!exists) {
        const existingProgress = await db.progress.get(item.sourceCardId);
        if (!existingProgress) {
          await db.progress.put({
            card_id: item.sourceCardId,
            type: item.type === 'kanji_decomp' ? 'kanji' : 'kotoba',
            state: 0,
            due: new Date(),
            stability: 0,
            difficulty: 0,
            elapsed_days: 0,
            scheduled_days: 0,
            reps: 0,
            lapses: 0,
            last_review: null,
            unmastered: true,
          });
        } else {
          await db.progress.update(item.sourceCardId, { unmastered: true });
        }
      }
    } catch {
      // Non-fatal if IndexedDB is unavailable
    }
  }

  return next;
}

export function removeFypBookmark(id: string): FypBookmarkItem[] {
  const next = loadFypBookmarks().filter((b) => b.id !== id);
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadTodaySwipeCount(): number {
  try {
    const raw = localStorage.getItem(SWIPES_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (parsed?.dayKey === getTodayKey() && typeof parsed.count === 'number') {
      return parsed.count;
    }
    return 0;
  } catch {
    return 0;
  }
}

export function saveTodaySwipeCount(count: number): void {
  try {
    localStorage.setItem(SWIPES_KEY, JSON.stringify({ dayKey: getTodayKey(), count }));
  } catch {
    // Ignore
  }
}
